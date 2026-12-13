/**
 * Kelik Data MySQL/PostgreSQL runtime (spec 3.8) — the browser
 * half of the SQL backends. Talks HTTPS JSON to the generated
 * API (see api-template.ts); it never sees database credentials.
 * Mounts into the same [data-kelik-table] panels as the other
 * runtimes; each runtime handles only its own tables.
 *
 * Security model: the API enforces the PERMIT matrix and strips
 * PRIVATE fields for callers who may not see them. Sessions are
 * bearer tokens kept in sessionStorage; ENCRYPTED fields are
 * AES-GCM-encrypted with a key derived from the sign-in password
 * (memory only), and public queue submissions seal ENCRYPTED
 * fields to the owner's X25519 key (SEALKEY) exactly like the
 * Supabase backend.
 *
 * Test hook: window.KELIK_SQL_API may point at a loopback mock.
 */
export function buildSqlRuntime() {
    return SQL_RUNTIME_JS;
}
const SQL_RUNTIME_JS = `(function () {
"use strict";
var cfgEl = document.getElementById("kelik-data-config");
if (!cfgEl) return;
var CFG;
try { CFG = JSON.parse(cfgEl.textContent || "{}"); } catch (e) { return; }
var TABLES = {};
(CFG.tables || []).forEach(function (t) {
  if (t && (t.backend === "mysql" || t.backend === "postgres") && typeof t.name === "string" && t.sql && typeof t.sql.apiUrl === "string" && Array.isArray(t.fields)) {
    TABLES[t.name] = t;
  }
});
if (Object.keys(TABLES).length === 0) return;

var API_OVERRIDE = null;
(function () {
  var override = typeof window !== "undefined" && window.KELIK_SQL_API;
  if (typeof override !== "string" || override === "") return;
  try {
    var u = new URL(override);
    var loopback = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1" || u.hostname === "[::1]";
    if (loopback) API_OVERRIDE = override.replace(/\\/+$/, "");
  } catch (e) {}
})();

function baseOf(table) { return API_OVERRIDE || String(table.sql.apiUrl || "").replace(/\\/+$/, ""); }
function el(tag, cls, text) {
  var node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}
function labelFor(name) {
  var spaced = String(name).replace(/[_-]+/g, " ").trim();
  return spaced === "" ? name : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
function fieldOf(table, name) {
  for (var i = 0; i < table.fields.length; i++) if (table.fields[i].name === name) return table.fields[i];
  return null;
}

/* ---------------- session + keys ---------------- */
var SESSION_KEY = "kelik-sql-session";
var TOKENS = {}; /* base -> {token, user} */
var KEYS = {}; /* base -> AES-GCM key from the sign-in password */
var KEYS_USER = {}; /* base -> per-user key for PERUSER fields */
try {
  var raw = sessionStorage.getItem(SESSION_KEY);
  if (raw) TOKENS = JSON.parse(raw) || {};
} catch (e) {}
function saveSession() {
  try {
    if (Object.keys(TOKENS).length) sessionStorage.setItem(SESSION_KEY, JSON.stringify(TOKENS));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch (e) {}
}
function userFor(table) {
  var entry = TOKENS[baseOf(table)];
  return entry ? entry.user : null;
}
function anyUser() {
  var bases = Object.keys(TOKENS);
  return bases.length ? TOKENS[bases[0]].user : null;
}
function deriveKey(password, base, userId) {
  var saltText = userId ? "kelik-data:" + base + ":user:" + userId : "kelik-data:" + base;
  var enc = new TextEncoder();
  return crypto.subtle
    .importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"])
    .then(function (material) {
      return crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(saltText), iterations: 600000, hash: "SHA-256" }, material, 256);
    })
    .then(function (bits) {
      return crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]).then(function (hkdfKey) {
        new Uint8Array(bits).fill(0);
        return hkdfKey;
      });
    })
    .then(function (hkdfKey) {
      return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: enc.encode(saltText), info: enc.encode(userId ? "kelik-field-v2-peruser" : "kelik-field-v2") },
        hkdfKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
    });
}
function b64(bytes) {
  var s = "";
  bytes.forEach(function (b) { s += String.fromCharCode(b); });
  return btoa(s);
}
function unb64(text) {
  var s = atob(text);
  var out = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function encryptValue(table, plain, aad, perUser) {
  var key = perUser ? KEYS_USER[baseOf(table)] : KEYS[baseOf(table)];
  if (!key) return Promise.reject(new Error("locked"));
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle
    .encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(String(plain)))
    .then(function (ct) { return JSON.stringify({ k: "aes-gcm", iv: b64(iv), ct: b64(new Uint8Array(ct)) }); });
}
function decryptValue(table, stored, aad, perUser) {
  var key = perUser ? KEYS_USER[baseOf(table)] : KEYS[baseOf(table)];
  if (!key) return Promise.resolve(null);
  var parsed;
  try { parsed = JSON.parse(stored); } catch (e) { return Promise.resolve(null); }
  if (!parsed || parsed.k !== "aes-gcm") return Promise.resolve(null);
  return crypto.subtle
    .decrypt({ name: "AES-GCM", iv: unb64(parsed.iv), additionalData: new TextEncoder().encode(aad) }, key, unb64(parsed.ct))
    .then(function (pt) { return new TextDecoder().decode(pt); })
    .catch(function () { return null; });
}

/* Sealed queue submissions (same construction as the Supabase
   backend): ENCRYPTED fields seal to the owner's X25519 public
   key; the owner imports the private half per page session. It
   is kept in memory only — never localStorage, where any script
   on the origin could read it and it would survive sign-out.
   (Older versions stored it; that copy is purged on load.) */
var sealPrivate = null;
try { localStorage.removeItem("kelik-sql-sealkey"); } catch (e) {}
var x25519Ok = null;
function x25519AvailableSql() {
  if (!x25519Ok) {
    x25519Ok = crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]).then(function () { return true; }).catch(function () { return false; });
  }
  return x25519Ok;
}
var SEAL_UNAVAILABLE_SQL = "This browser cannot seal private fields (WebCrypto X25519 is unavailable), so this submission was not sent — private details are never sent unsealed. Sign in and submit directly, or use a newer browser.";
function importSealKeySql(b64text) {
  var candidate = String(b64text || "").trim();
  var raw;
  try { raw = unb64(candidate); } catch (e) { return Promise.reject(new Error("seal key must be base64")); }
  if (raw.length !== 32) return Promise.reject(new Error("seal key must be base64 encoding 32 bytes"));
  return x25519AvailableSql().then(function (ok) {
    if (!ok) throw new Error("This browser cannot unseal submissions (WebCrypto X25519 is unavailable). Use a newer browser.");
    var basePoint = new Uint8Array(32);
    basePoint[0] = 9;
    return importSealPrivate(candidate).then(function (privateKey) {
      return importSealPublic(b64(basePoint)).then(function (baseKey) {
        return crypto.subtle.deriveBits({ name: "X25519", public: baseKey }, privateKey, 256);
      });
    }).then(function (bits) {
      var derivedPublic = b64(new Uint8Array(bits));
      var published = Object.keys(TABLES).map(function (n) { return TABLES[n].sealKey; }).filter(Boolean);
      if (published.length > 0 && published.indexOf(derivedPublic) === -1) {
        throw new Error("That seal key does not match the SEALKEY published for this site. Nothing was imported.");
      }
      sealPrivate = candidate;
      return refreshAll().then(function () { return state(); });
    });
  });
}
function importSealPublic(b64text) {
  return crypto.subtle.importKey("raw", unb64(b64text.trim()), { name: "X25519" }, false, []);
}
function importSealPrivate(b64text) {
  var prefix = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];
  var rawBytes = unb64(b64text.trim());
  var der = new Uint8Array(prefix.length + rawBytes.length);
  der.set(prefix, 0);
  der.set(rawBytes, prefix.length);
  return crypto.subtle.importKey("pkcs8", der, { name: "X25519" }, false, ["deriveBits"]);
}
function sealAesKey(shared, table) {
  return crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]).then(function (material) {
    new Uint8Array(shared).fill(0);
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("kelik-seal:" + baseOf(table)), info: new TextEncoder().encode("kelik-sealed-field-v2") },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  });
}
function sealValue(table, aad, plain) {
  return x25519AvailableSql().then(function (ok) {
    if (!ok) throw new Error(SEAL_UNAVAILABLE_SQL);
    return importSealPublic(table.sealKey);
  }).then(function (ownerPublic) {
    return crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]).then(function (ephemeral) {
      return crypto.subtle.deriveBits({ name: "X25519", public: ownerPublic }, ephemeral.privateKey, 256).then(function (shared) {
        return sealAesKey(shared, table).then(function (key) {
          var iv = crypto.getRandomValues(new Uint8Array(12));
          return crypto.subtle
            .encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(String(plain)))
            .then(function (ct) {
              return crypto.subtle.exportKey("raw", ephemeral.publicKey).then(function (epk) {
                return JSON.stringify({ k: "sealed", v: 2, epk: b64(new Uint8Array(epk)), iv: b64(iv), ct: b64(new Uint8Array(ct)) });
              });
            });
        });
      });
    });
  });
}
function unsealValue(table, aad, parsed) {
  if (!sealPrivate) return Promise.resolve(null);
  return importSealPrivate(sealPrivate)
    .then(function (privateKey) {
      return importSealPublic(parsed.epk).then(function (ephemeralPublic) {
        return crypto.subtle.deriveBits({ name: "X25519", public: ephemeralPublic }, privateKey, 256);
      });
    })
    .then(function (shared) { return sealAesKey(shared, table); })
    .then(function (key) {
      return crypto.subtle.decrypt(
        { name: "AES-GCM", iv: unb64(parsed.iv), additionalData: new TextEncoder().encode(aad) },
        key,
        unb64(parsed.ct),
      );
    })
    .then(function (pt) { return new TextDecoder().decode(pt); })
    .catch(function () { return null; });
}

/* ---------------- API client ---------------- */
function apiFetch(table, path, options) {
  options = options || {};
  var headers = { "Content-Type": "application/json" };
  var entry = TOKENS[baseOf(table)];
  if (entry && entry.token) headers.Authorization = "Bearer " + entry.token;
  return fetch(baseOf(table) + path, {
    method: options.method || "GET",
    headers: headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  }).then(function (r) {
    return r.text().then(function (text) {
      var body = null;
      try { body = text ? JSON.parse(text) : null; } catch (e) {}
      if (!r.ok) {
        var msg = (body && body.error && body.error.message) || ("Request failed (" + r.status + ")");
        var err = new Error(msg);
        err.status = r.status;
        throw err;
      }
      return body;
    });
  });
}
function uniqueBases() {
  var seen = {};
  var out = [];
  Object.keys(TABLES).forEach(function (name) {
    var base = baseOf(TABLES[name]);
    if (!seen[base]) { seen[base] = true; out.push(base); }
  });
  return out;
}
function signIn(email, password) {
  var bases = uniqueBases();
  var jobs = bases.map(function (base) {
    var table = null;
    Object.keys(TABLES).forEach(function (name) { if (baseOf(TABLES[name]) === base) table = TABLES[name]; });
    return apiFetch(table, "/auth/login", { method: "POST", body: { email: email, password: password } }).then(function (body) {
      TOKENS[base] = { token: body.token, user: body.user };
      return Promise.all([
        deriveKey(password, base, null).then(function (key) { KEYS[base] = key; }),
        deriveKey(password, base, body.user.id).then(function (key) { KEYS_USER[base] = key; }),
      ]);
    });
  });
  return Promise.all(jobs).then(function () {
    saveSession();
    return refreshAll().then(function () { return state(); });
  });
}
function signOut() {
  TOKENS = {};
  KEYS = {};
  KEYS_USER = {};
  sealPrivate = null;
  saveSession();
  return refreshAll().then(function () { return state(); });
}
function state() {
  var user = anyUser();
  return { signedIn: !!user, user: user };
}

/* ---------------- records ---------------- */
var RECORDS = {};
function decryptRows(table, rows) {
  var encFields = table.fields.filter(function (f) { return f.encrypted; });
  if (!encFields.length) return Promise.resolve(rows);
  return Promise.all(rows.map(function (row) {
    var copy = {};
    Object.keys(row).forEach(function (k) { copy[k] = row[k]; });
    return Promise.all(encFields.map(function (f) {
      var value = row[f.name];
      if (typeof value !== "string" || value === "") return Promise.resolve();
      var aad = table.name + "/" + f.name + "/" + row.id;
      var parsed = null;
      try { parsed = JSON.parse(value); } catch (e) {}
      var job = parsed && parsed.k === "sealed" ? unsealValue(table, aad, parsed) : decryptValue(table, value, aad, f.perUser === true);
      return job.then(function (plain) { copy[f.name] = plain; });
    })).then(function () { return copy; });
  }));
}
function listRecords(name) {
  var table = TABLES[name];
  if (!table) return Promise.reject(new Error("unknown table " + name));
  return apiFetch(table, "/tables/" + encodeURIComponent(name) + "?limit=500&sort=created_at:asc").then(function (body) {
    var rows = body && Array.isArray(body.records) ? body.records : [];
    return decryptRows(table, rows).then(function (decrypted) {
      RECORDS[name] = decrypted;
      return decrypted;
    });
  });
}
function panelQuery(panel) {
  var joins = [];
  var joinAttr = panel.getAttribute("data-kelik-join");
  if (joinAttr) {
    joinAttr.split(",").forEach(function (pair) {
      var dot = pair.indexOf(".");
      if (dot > 0) joins.push({ table: pair.slice(0, dot).trim(), field: pair.slice(dot + 1).trim() });
    });
  }
  var pageAttr = parseInt(panel.getAttribute("data-kelik-page") || "", 10);
  var searchAttr = panel.getAttribute("data-kelik-search") || "";
  var sortAttr = panel.getAttribute("data-kelik-sort") || "";
  var sort = null;
  if (sortAttr.trim()) {
    var parts = sortAttr.trim().split(/\\s+/);
    sort = { field: parts[0], dir: (parts[1] || "asc").toLowerCase() === "desc" ? "desc" : "asc" };
  }
  return {
    joins: joins,
    pageSize: Number.isInteger(pageAttr) && pageAttr > 0 ? pageAttr : null,
    searchFields: searchAttr.split(",").map(function (s) { return s.trim(); }).filter(function (s) { return s !== ""; }),
    sort: sort,
    filter: panel.getAttribute("data-kelik-filter") || null,
  };
}
function queryPanel(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  var q = panelQuery(panel);
  var params = new URLSearchParams();
  params.set("limit", String(q.pageSize || 500));
  params.set("offset", String((panel._page || 0) * (q.pageSize || 500)));
  if (q.filter) params.set("filter", q.filter);
  if (panel._search && q.searchFields.length) {
    params.set("search", panel._search);
    params.set("searchFields", q.searchFields.join(","));
  }
  if (q.sort) params.set("sort", q.sort.field + ":" + q.sort.dir);
  return apiFetch(table, "/tables/" + encodeURIComponent(name) + "?" + params.toString()).then(function (body) {
    var rows = body && Array.isArray(body.records) ? body.records : [];
    panel._total = body && typeof body.total === "number" ? body.total : rows.length;
    return decryptRows(table, rows).then(function (decrypted) {
      panel._rows = decrypted;
      return decrypted;
    });
  });
}
function prepareFields(table, values, rowId) {
  var out = {};
  var jobs = [];
  table.fields.forEach(function (f) {
    var value = values[f.name];
    if (value === undefined) return;
    if (f.owner) return;
    if (f.type === "NUMBER" || f.type === "MONEY") value = value === "" ? null : Number(value);
    if (f.type === "BOOL") value = value === true || value === "true" || value === "on";
    if (f.relation && value === "") value = null;
    if (f.encrypted && value !== null && value !== "") {
      var aad = table.name + "/" + f.name + "/" + (rowId || "new");
      if (f.perUser) {
        if (KEYS_USER[baseOf(table)]) jobs.push(encryptValue(table, value, aad, true).then(function (ct) { out[f.name] = ct; }));
        else jobs.push(Promise.reject(new Error("locked: sign in with your password to write PERUSER fields")));
      } else if (KEYS[baseOf(table)]) {
        jobs.push(encryptValue(table, value, aad, false).then(function (ct) { out[f.name] = ct; }));
      } else if (table.sealKey) {
        jobs.push(sealValue(table, aad, value).then(function (ct) { out[f.name] = ct; }));
      } else {
        jobs.push(Promise.reject(new Error("locked: sign in with your password to write ENCRYPTED fields, or add SEALKEY to the DATA block")));
      }
    } else {
      out[f.name] = value;
    }
  });
  return Promise.all(jobs).then(function () { return out; });
}
function createRecord(name, values, mode) {
  var table = TABLES[name];
  var clientId = crypto.randomUUID ? crypto.randomUUID() : null;
  return prepareFields(table, values, clientId).then(function (fields) {
    var body = { fields: fields };
    if (clientId) body.id = clientId;
    if (mode) body.mode = mode;
    return apiFetch(table, "/tables/" + encodeURIComponent(name), { method: "POST", body: body });
  }).then(function (body) {
    return listRecords(name).then(function () { return body && body.record ? body.record : null; });
  });
}
function updateRecord(name, id, values) {
  var table = TABLES[name];
  return prepareFields(table, values, id).then(function (fields) {
    return apiFetch(table, "/tables/" + encodeURIComponent(name) + "/" + encodeURIComponent(id), { method: "PATCH", body: { fields: fields } });
  }).then(function () { return listRecords(name); });
}
function deleteRecord(name, id) {
  var table = TABLES[name];
  return apiFetch(table, "/tables/" + encodeURIComponent(name) + "/" + encodeURIComponent(id), { method: "DELETE" })
    .then(function () { return listRecords(name); });
}
function setStatus(name, id, status) {
  var table = TABLES[name];
  return apiFetch(table, "/tables/" + encodeURIComponent(name) + "/" + encodeURIComponent(id), { method: "PATCH", body: { status: status } })
    .then(function () { return listRecords(name); });
}
function fetchStats(name, sumFields) {
  var table = TABLES[name];
  var path = "/tables/" + encodeURIComponent(name) + "/stats";
  if (sumFields && sumFields.length) path += "?sum=" + encodeURIComponent(sumFields.join(","));
  return apiFetch(table, path);
}

/* ---------------- rendering ---------------- */
var PANELS = [];
function setStatusText(panel, text, isError) {
  var status = panel.querySelector(".kd-status");
  if (!status) return;
  status.textContent = text || "";
  status.className = "kd-status" + (isError ? " kd-error" : "");
}
function labelFieldFor(targetName) {
  var target = TABLES[targetName];
  if (!target) return "id";
  for (var i = 0; i < target.fields.length; i++) {
    if (target.fields[i].name === "name" && !target.fields[i].private) return "name";
  }
  for (var j = 0; j < target.fields.length; j++) {
    var f = target.fields[j];
    if (!f.private && !f.owner && !f.relation) return f.name;
  }
  return "id";
}
function relationLabel(targetName, id) {
  var rows = RECORDS[targetName] || [];
  var field = labelFieldFor(targetName);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === String(id)) {
      var value = rows[i][field];
      return value === null || value === undefined || value === "" ? String(id).slice(0, 8) : String(value);
    }
  }
  return String(id).slice(0, 8);
}
function cellText(table, field, row) {
  var value = row[field.name];
  if (value === null || value === undefined || value === "") return field.encrypted ? "Locked" : "—";
  if (field.type === "BOOL") return value ? "Yes" : "No";
  if (field.relation) return relationLabel(field.relation, value);
  if (field.owner) {
    var user = userFor(table);
    return user && String(value) === String(user.id) ? "You" : String(value).slice(0, 8);
  }
  return String(value);
}
function rowMatchesFilter(panel, row) {
  var filter = panel.getAttribute("data-kelik-filter");
  if (!filter) return true;
  var eq = filter.indexOf("=");
  if (eq < 0) return true;
  var field = filter.slice(0, eq).trim();
  var want = filter.slice(eq + 1).trim();
  var actual = field === "status" ? row.status : row[field];
  return String(actual === undefined || actual === null ? "" : actual) === want;
}
function renderTable(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  var q = panelQuery(panel);
  var rows = panel._rows !== undefined ? panel._rows : (RECORDS[name] || []).filter(function (row) { return rowMatchesFilter(panel, row); });
  var tools = panel.querySelector(".kd-tools");
  if (q.searchFields.length && !tools) {
    tools = el("div", "kd-tools");
    var searchWrap = el("div", "kd-field kd-search");
    var searchInput = el("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search…";
    searchInput.setAttribute("aria-label", "Search records");
    searchInput.value = panel._search || "";
    var debounce = null;
    searchInput.addEventListener("input", function () {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(function () {
        panel._search = searchInput.value;
        panel._page = 0;
        queryPanel(panel).then(function () { renderTable(panel); }, function (err) { setStatusText(panel, err.message, true); });
      }, 300);
    });
    searchWrap.appendChild(searchInput);
    tools.appendChild(searchWrap);
    mount.parentNode.insertBefore(tools, mount);
  }
  mount.textContent = "";
  var editable = panel.getAttribute("data-kelik-editable") === "true";
  var signedIn = !!userFor(table);
  var canEdit = editable && signedIn;
  var hasStatus = table.submit === "queue" || rows.some(function (r) { return r.status !== undefined; });
  var tableEl = el("table", "kd-table");
  var thead = el("thead");
  var headRow = el("tr");
  table.fields.forEach(function (f) { headRow.appendChild(el("th", null, labelFor(f.name))); });
  q.joins.forEach(function (pair) {
    headRow.appendChild(el("th", null, labelFor(String(pair.table).replace(/s$/, "")) + " " + String(pair.field).toLowerCase()));
  });
  if (hasStatus) headRow.appendChild(el("th", null, "Status"));
  if (canEdit) headRow.appendChild(el("th", null, ""));
  thead.appendChild(headRow);
  tableEl.appendChild(thead);
  var tbody = el("tbody");
  tableEl.appendChild(tbody);
  mount.appendChild(tableEl);
  rows.forEach(function (row) {
    var tr = el("tr");
    table.fields.forEach(function (f) {
      var td = el("td", null, cellText(table, f, row));
      tr.appendChild(td);
    });
    q.joins.forEach(function (pair) {
      var td = el("td");
      var relField = null;
      table.fields.forEach(function (f) { if (f.relation === pair.table) relField = f; });
      var targetId = relField ? row[relField.name] : null;
      var targetRows = RECORDS[pair.table] || [];
      var found = null;
      targetRows.forEach(function (r) { if (String(r.id) === String(targetId)) found = r; });
      td.textContent = found && found[pair.field] !== null && found[pair.field] !== undefined ? String(found[pair.field]) : "—";
      tr.appendChild(td);
    });
    if (hasStatus) {
      var statusTd = el("td");
      statusTd.appendChild(el("span", null, row.status || ""));
      if (canEdit && row.status === "pending") {
        var approve = el("button", "kd-btn kd-small kd-primary", "Approve");
        approve.type = "button";
        approve.addEventListener("click", function () {
          setStatus(name, row.id, "approved").then(function () { return refreshAll(); }).catch(function (err) { setStatusText(panel, err.message, true); });
        });
        var reject = el("button", "kd-btn kd-small kd-danger", "Reject");
        reject.type = "button";
        reject.addEventListener("click", function () {
          setStatus(name, row.id, "rejected").then(function () { return refreshAll(); }).catch(function (err) { setStatusText(panel, err.message, true); });
        });
        statusTd.appendChild(document.createTextNode(" "));
        statusTd.appendChild(approve);
        statusTd.appendChild(document.createTextNode(" "));
        statusTd.appendChild(reject);
      }
      tr.appendChild(statusTd);
    }
    if (canEdit) {
      var actions = el("td", "kd-row-actions");
      var editBtn = el("button", "kd-btn kd-small", "Edit");
      editBtn.type = "button";
      editBtn.addEventListener("click", function () { openEditor(panel, table, row); });
      var delBtn = el("button", "kd-btn kd-small kd-danger", "Delete");
      delBtn.type = "button";
      delBtn.addEventListener("click", function () {
        if (!window.confirm("Delete this record?")) return;
        deleteRecord(name, row.id).then(function () { return refreshAll(); }).catch(function (err) { setStatusText(panel, err.message, true); });
      });
      actions.appendChild(editBtn);
      actions.appendChild(document.createTextNode(" "));
      actions.appendChild(delBtn);
      tr.appendChild(actions);
    }
    tbody.appendChild(tr);
  });
  if (q.pageSize) {
    var total = panel._total || rows.length;
    var pages = Math.max(1, Math.ceil(total / q.pageSize));
    var page = panel._page || 0;
    var pager = el("div", "kd-pager");
    var prev = el("button", "kd-btn kd-small", "Previous");
    prev.type = "button";
    prev.disabled = page <= 0;
    prev.addEventListener("click", function () { panel._page = Math.max(0, page - 1); queryPanel(panel).then(function () { renderTable(panel); }); });
    pager.appendChild(prev);
    pager.appendChild(el("span", "kd-page-note", "Page " + (page + 1) + " of " + pages + " (" + total + " records)"));
    var next = el("button", "kd-btn kd-small", "Next");
    next.type = "button";
    next.disabled = page >= pages - 1;
    next.addEventListener("click", function () { panel._page = Math.min(pages - 1, page + 1); queryPanel(panel).then(function () { renderTable(panel); }); });
    pager.appendChild(next);
    mount.appendChild(pager);
  }
  if (editable) {
    var bar = el("div", "kd-actions");
    var addBtn = el("button", "kd-btn kd-primary", "Add record");
    addBtn.type = "button";
    addBtn.disabled = !canEdit;
    addBtn.addEventListener("click", function () { openEditor(panel, table, null); });
    bar.appendChild(addBtn);
    if (!signedIn) bar.appendChild(el("span", null, "Sign in to add or change records."));
    mount.appendChild(bar);
  }
  setStatusText(panel, rows.length === 0 ? "No records yet." : rows.length + (rows.length === 1 ? " record" : " records"));
}
function fieldInput(table, field, value) {
  var input;
  if (field.relation) {
    input = el("select");
    var empty = el("option", null, "Choose…");
    empty.value = "";
    input.appendChild(empty);
    (RECORDS[field.relation] || []).forEach(function (row) {
      var option = el("option", null, relationLabel(field.relation, row.id));
      option.value = row.id;
      if (String(value) === String(row.id)) option.selected = true;
      input.appendChild(option);
    });
  } else if (field.type === "CHOICE" && field.choices) {
    input = el("select");
    field.choices.forEach(function (choice) {
      var option = el("option", null, choice);
      option.value = choice;
      if (String(value) === choice) option.selected = true;
      input.appendChild(option);
    });
  } else if (field.type === "BOOL") {
    input = el("input");
    input.type = "checkbox";
    input.checked = value === true || value === "true" || value === 1;
  } else {
    input = el("input");
    input.type = field.type === "EMAIL" ? "email" : field.type === "TEL" ? "tel" : field.type === "NUMBER" || field.type === "MONEY" ? "number" : field.type === "DATE" ? "date" : field.type === "PASSWORD" ? "password" : "text";
    if (field.type === "MONEY") input.step = "0.01";
    input.value = value === null || value === undefined ? "" : String(value);
  }
  input.name = field.name;
  input.setAttribute("data-field", field.name);
  if (field.required) input.required = true;
  return input;
}
function openEditor(panel, table, record) {
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  mount.textContent = "";
  var form = el("form", "kd-editor");
  table.fields.forEach(function (f) {
    if (f.owner) return;
    var wrap = el("div", "kd-field");
    wrap.appendChild(el("label", null, labelFor(f.name)));
    wrap.appendChild(fieldInput(table, f, record ? record[f.name] : ""));
    form.appendChild(wrap);
  });
  var save = el("button", "kd-btn kd-primary", record ? "Save changes" : "Add record");
  save.type = "submit";
  form.appendChild(save);
  var cancel = el("button", "kd-btn", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", function () { renderTable(panel); });
  form.appendChild(document.createTextNode(" "));
  form.appendChild(cancel);
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var values = gatherValues(form);
    var job = record ? updateRecord(table.name, record.id, values) : createRecord(table.name, values, "direct");
    job.then(function () { return refreshAll(); }).catch(function (err) { setStatusText(panel, err.message, true); });
  });
  mount.appendChild(form);
}
function gatherValues(form) {
  var values = {};
  form.querySelectorAll("[data-field]").forEach(function (input) {
    values[input.getAttribute("data-field")] = input.type === "checkbox" ? input.checked : input.value;
  });
  return values;
}
function populateRelations(panel) {
  panel.querySelectorAll("select[data-kelik-relation]").forEach(function (select) {
    var target = select.getAttribute("data-kelik-relation");
    var current = select.value;
    select.textContent = "";
    var empty = el("option", null, "Choose…");
    empty.value = "";
    select.appendChild(empty);
    (RECORDS[target] || []).forEach(function (row) {
      var option = el("option", null, relationLabel(target, row.id));
      option.value = row.id;
      select.appendChild(option);
    });
    select.value = current;
  });
}
function wireForm(panel) {
  populateRelations(panel);
  if (panel._wired) return;
  panel._wired = true;
  var form = panel.querySelector("form");
  if (!form) return;
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var name = panel.getAttribute("data-kelik-table");
    var table = TABLES[name];
    var mode = panel.getAttribute("data-kelik-submit") || "direct";
    if (mode === "direct" && !userFor(table)) {
      setStatusText(panel, "Sign in first — direct submissions need your sign-in.", true);
      return;
    }
    var values = gatherValues(form);
    setStatusText(panel, "Sending…");
    createRecord(name, values, mode).then(function () {
      form.reset();
      setStatusText(panel, mode === "queue" ? "Sent — the owner will review it." : "Saved. Thank you!");
      return refreshAll();
    }).catch(function (err) { setStatusText(panel, "Save failed: " + err.message, true); });
  });
}
function renderStats(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var sumAttr = panel.getAttribute("data-kelik-sum") || "";
  var sumFields = sumAttr.split(",").map(function (s) { return s.trim(); }).filter(function (s) { return s !== ""; });
  fetchStats(name, sumFields).then(function (body) {
    panel.querySelectorAll("[data-kelik-stat-value]").forEach(function (node) {
      var key = node.getAttribute("data-kelik-stat-value");
      if (key === "count") node.textContent = String(body.count);
      else if (key === "recent") node.textContent = body.latest ? String(body.latest).slice(0, 10) : "—";
      else if (key.indexOf("sum:") === 0) {
        var fieldName = key.slice(4);
        var field = fieldOf(table, fieldName);
        var value = body.sums ? body.sums[fieldName] : 0;
        node.textContent = field && field.type === "MONEY" ? Number(value || 0).toFixed(2) : String(value === undefined ? 0 : value);
      }
    });
    setStatusText(panel, "");
  }).catch(function (err) {
    setStatusText(panel, err.status === 401 || err.status === 403 ? "Sign in to view these totals." : err.message, true);
  });
}

/* ---------------- sign-in bar ---------------- */
var signInBar = null;
function renderSignIn() {
  if (!PANELS.length) return;
  if (CFG.login && CFG.login !== "api") return;
  var first = PANELS[0];
  if (!first.parentNode) return;
  if (!signInBar) {
    signInBar = el("section", "kd-signin");
    signInBar.setAttribute("aria-label", "Sign in");
    var emailField = el("div", "kd-field");
    emailField.appendChild(el("label", null, "Email"));
    var emailInput = el("input");
    emailInput.type = "email";
    emailInput.autocomplete = "email";
    emailField.appendChild(emailInput);
    var passField = el("div", "kd-field");
    passField.appendChild(el("label", null, "Password"));
    var passInput = el("input");
    passInput.type = "password";
    passInput.autocomplete = "current-password";
    passField.appendChild(passInput);
    var signInBtn = el("button", "kd-btn kd-primary", "Sign in");
    signInBtn.type = "button";
    var signOutBtn = el("button", "kd-btn", "Sign out");
    signOutBtn.type = "button";
    var barStatus = el("span", "kd-status", "");
    var note = el("p", "kd-signin-note", "Your password is checked by your site's own API and never leaves this browser except to that API. ENCRYPTED fields are unlocked with the same password in this browser only.");
    signInBar.appendChild(emailField);
    signInBar.appendChild(passField);
    signInBar.appendChild(signInBtn);
    signInBar.appendChild(signOutBtn);
    signInBar.appendChild(barStatus);
    signInBar.appendChild(note);
    signInBtn.addEventListener("click", function () {
      barStatus.textContent = "Signing in…";
      signIn(emailInput.value.trim(), passInput.value).then(function () {
        barStatus.textContent = "";
        renderSignIn();
      }).catch(function (err) {
        barStatus.textContent = err.message;
        barStatus.className = "kd-status kd-error";
      });
    });
    signOutBtn.addEventListener("click", function () { signOut().then(function () { renderSignIn(); }); });
    signInBar._email = emailInput;
    signInBar._pass = passInput;
    signInBar._in = signInBtn;
    signInBar._out = signOutBtn;
    signInBar._status = barStatus;
    if (first.classList && first.classList.contains("kelik-data-panel")) first.insertBefore(signInBar, first.firstChild);
    else first.parentNode.insertBefore(signInBar, first);
  }
  var user = anyUser();
  signInBar._in.style.display = user ? "none" : "";
  signInBar._out.style.display = user ? "" : "none";
  signInBar._email.disabled = !!user;
  signInBar._pass.disabled = !!user;
  if (user && !signInBar._status.textContent) signInBar._status.textContent = "Signed in as " + user.email + " (" + user.role + ")";
  if (!user && signInBar._status.textContent.indexOf("Signed in") === 0) signInBar._status.textContent = "";
}

function refreshAll() {
  var jobs = Object.keys(TABLES).map(function (name) {
    return listRecords(name).then(function () {
      // A successful load clears any stale sign-in error a form
      // panel picked up while signed out.
      PANELS.forEach(function (p) {
        if (p.getAttribute("data-kelik-table") === name && p.getAttribute("data-kelik-view") === "form") {
          var status = p.querySelector(".kd-status");
          if (status && status.className.indexOf("kd-error") !== -1) setStatusText(p, "");
        }
      });
    }).catch(function (err) {
      PANELS.forEach(function (p) {
        if (p.getAttribute("data-kelik-table") === name) setStatusText(p, err.message, true);
      });
    });
  });
  return Promise.all(jobs).then(function () {
    var queries = [];
    PANELS.forEach(function (panel) {
      if (panel.getAttribute("data-kelik-view") === "table") {
        queries.push(queryPanel(panel).catch(function (err) { setStatusText(panel, err.message, true); }));
      }
    });
    return Promise.all(queries);
  }).then(function () { renderAll(); });
}
function renderAll() {
  renderSignIn();
  PANELS.forEach(function (panel) {
    var view = panel.getAttribute("data-kelik-view");
    if (view === "table") renderTable(panel);
    else if (view === "stats") renderStats(panel);
    else wireForm(panel);
  });
}

/* ---------------- boot ---------------- */
PANELS = Array.prototype.slice.call(document.querySelectorAll("[data-kelik-table]")).filter(function (p) {
  return !!TABLES[p.getAttribute("data-kelik-table")];
});
var ready = refreshAll().then(function () { return state(); });
window.KelikSql = {
  ready: ready,
  signIn: signIn,
  signOut: signOut,
  state: state,
  getRecords: function (name) { return RECORDS[name] || []; },
  listRecords: listRecords,
  createRecord: createRecord,
  updateRecord: updateRecord,
  deleteRecord: deleteRecord,
  setStatus: setStatus,
  stats: fetchStats,
  refresh: refreshAll,
  importSealKey: importSealKeySql,
};
})();`;
//# sourceMappingURL=runtime.js.map