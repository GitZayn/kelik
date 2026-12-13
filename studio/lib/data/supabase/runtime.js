/**
 * Kelik Data Supabase runtime (spec 3.7, full-stack 3.8) — the browser half of
 * the Supabase backend. A small fetch-based client (no SDK):
 * PostgREST for CRUD/RPC, GoTrue for email/password + magic-link
 * auth, and the Realtime websocket (Phoenix protocol) for LIVE
 * tables with a polling fallback. Mounts into the same
 * [data-kelik-table] panels as the GitHub runtime; the two
 * runtimes coexist on mixed-backend pages, each handling only
 * its own tables.
 *
 * Security model: the anon key in the config is public by
 * design — row-level security (generated SQL) decides what it
 * may do. Sessions live in localStorage (Supabase's own model);
 * ENCRYPTED fields are AES-GCM-encrypted with a key derived
 * from the sign-in password, held in memory only.
 *
 * Test hook: window.KELIK_SUPABASE_API may point at a loopback
 * mock (same rule as the GitHub runtime's KELIK_DATA_API), and
 * window.KELIK_SB_POLL_MS shortens the LIVE polling fallback.
 * Neither can redirect credentials to a third-party origin.
 */
export function buildSupabaseRuntime() {
    return SUPABASE_RUNTIME_JS;
}
const SUPABASE_RUNTIME_JS = `(function () {
"use strict";
var cfgEl = document.getElementById("kelik-data-config");
if (!cfgEl) return;
var CFG;
try { CFG = JSON.parse(cfgEl.textContent || "{}"); } catch (e) { return; }
var TABLES = {};
(CFG.tables || []).forEach(function (t) {
  if (t && t.backend === "supabase" && typeof t.name === "string" && t.supabase && typeof t.supabase.url === "string" && Array.isArray(t.fields)) {
    TABLES[t.name] = t;
  }
});
var ACTIONS = {};
(CFG.actions || []).forEach(function (a) { if (a && a.name) ACTIONS[a.name] = a; });
var PAYMENTS = CFG.payments || [];
var hasPay = document.querySelector("[data-kelik-pay]") !== null;
if (Object.keys(TABLES).length === 0 && !hasPay) return;

/* Loopback-only API override for tests/mocks. */
var API_OVERRIDE = null;
(function () {
  var override = typeof window !== "undefined" && window.KELIK_SUPABASE_API;
  if (typeof override !== "string" || override === "") return;
  try {
    var u = new URL(override);
    var loopback = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1" || u.hostname === "[::1]";
    if (loopback) API_OVERRIDE = override.replace(/\\/+$/, "");
  } catch (e) {}
})();
var POLL_MS = 5000;
(function () {
  var v = typeof window !== "undefined" && window.KELIK_SB_POLL_MS;
  if (typeof v === "number" && v >= 250 && v <= 60000) POLL_MS = v;
})();

function baseOf(table) { return API_OVERRIDE || String(table.supabase.url || "").replace(/\\/+$/, ""); }
function pgName(name) { return String(name).replace(/-/g, "_"); }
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

/* ---------------- session + auth ---------------- */
var SESSION_KEY = "kelik-sb-session";
var session = null;
var role = null;
var encKey = null; /* AES-GCM key from the sign-in password (memory only) */
var encKeyUser = null; /* per-user key for PERUSER fields (spec 3.8) */
try {
  var raw = localStorage.getItem(SESSION_KEY);
  if (raw) session = JSON.parse(raw);
} catch (e) {}
function saveSession() {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch (e) {}
}
function authHeaders(table) {
  var token = session && session.access_token ? session.access_token : table.supabase.anonKey;
  return {
    apikey: table.supabase.anonKey,
    Authorization: "Bearer " + token,
    "Content-Type": "application/json",
  };
}
function anyTable() {
  var names = Object.keys(TABLES);
  return names.length ? TABLES[names[0]] : null;
}
function deriveKey(password, url, userId) {
  /* Format v2 (matches the GitHub backend): PBKDF2 600000 ->
     HKDF-separated field key, AES-GCM with AAD binding. PERUSER
     fields (spec 3.8) derive with the user id in the salt, so
     each user's key differs even for the same password — one
     user's ciphertext cannot be opened with another's key. */
  var saltText = userId ? "kelik-data:" + url + ":user:" + userId : "kelik-data:" + url;
  var enc = new TextEncoder();
  return crypto.subtle
    .importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"])
    .then(function (material) {
      return crypto.subtle.deriveBits(
        { name: "PBKDF2", salt: enc.encode(saltText), iterations: 600000, hash: "SHA-256" },
        material,
        256,
      );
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
function encryptValue(plain, aad, perUser) {
  var key = perUser ? encKeyUser : encKey;
  if (!key) return Promise.reject(new Error("locked"));
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle
    .encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(String(plain)))
    .then(function (ct) { return JSON.stringify({ k: "aes-gcm", iv: b64(iv), ct: b64(new Uint8Array(ct)) }); });
}
function decryptValue(stored, aad, perUser) {
  var key = perUser ? encKeyUser : encKey;
  if (!key) return Promise.resolve(null);
  var parsed;
  try { parsed = JSON.parse(stored); } catch (e) { return Promise.resolve(null); }
  if (!parsed || parsed.k !== "aes-gcm") return Promise.resolve(null);
  return crypto.subtle
    .decrypt({ name: "AES-GCM", iv: unb64(parsed.iv), additionalData: new TextEncoder().encode(aad) }, key, unb64(parsed.ct))
    .then(function (pt) { return new TextDecoder().decode(pt); })
    .catch(function () { return null; });
}

/* Sealed submissions (spec 3.7): public submitters cannot encrypt
   to the owner's password, so ENCRYPTED fields on queue tables
   seal to the owner's X25519 public key (SEALKEY in the DATA
   block). The owner imports the private half once
   (KelikSupabase.importSealKey); it is kept in memory only for
   this page session and never stored — a plaintext private key
   in localStorage would be readable by any script on the origin
   and would survive sign-out on a shared device. (Older versions
   stored it; that copy is purged on load.) Same construction as
   the GitHub backend's sealed PR fields. */
var sealPrivate = null;
try { localStorage.removeItem("kelik-sb-sealkey"); } catch (e) {}
var x25519Ok = null;
function x25519AvailableSb() {
  if (!x25519Ok) {
    x25519Ok = crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]).then(function () { return true; }).catch(function () { return false; });
  }
  return x25519Ok;
}
var SEAL_UNAVAILABLE_SB = "This browser cannot seal private fields (WebCrypto X25519 is unavailable), so this submission was not sent — private details are never sent unsealed. Sign in and submit directly, or use a newer browser.";
function importSealPublicSb(b64text) {
  return crypto.subtle.importKey("raw", unb64(b64text.trim()), { name: "X25519" }, false, []);
}
function importSealPrivateSb(b64text) {
  var prefix = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];
  var raw = unb64(b64text.trim());
  var der = new Uint8Array(prefix.length + raw.length);
  der.set(prefix, 0);
  der.set(raw, prefix.length);
  return crypto.subtle.importKey("pkcs8", der, { name: "X25519" }, false, ["deriveBits"]);
}
function sealAesKeySb(shared, table) {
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
function sealValueSb(table, aad, plain) {
  return x25519AvailableSb().then(function (ok) {
    if (!ok) throw new Error(SEAL_UNAVAILABLE_SB);
    return importSealPublicSb(table.sealKey);
  }).then(function (ownerPublic) {
    return crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]).then(function (ephemeral) {
      return crypto.subtle.deriveBits({ name: "X25519", public: ownerPublic }, ephemeral.privateKey, 256).then(function (shared) {
        return sealAesKeySb(shared, table).then(function (key) {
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
function unsealValueSb(table, aad, parsed) {
  if (!sealPrivate) return Promise.resolve(null);
  return importSealPrivateSb(sealPrivate)
    .then(function (privateKey) {
      return importSealPublicSb(parsed.epk).then(function (ephemeralPublic) {
        return crypto.subtle.deriveBits({ name: "X25519", public: ephemeralPublic }, privateKey, 256);
      });
    })
    .then(function (shared) { return sealAesKeySb(shared, table); })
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
function importSealKey(b64text) {
  var candidate = String(b64text || "").trim();
  var raw;
  try { raw = unb64(candidate); } catch (e) { return Promise.reject(new Error("seal key must be base64")); }
  if (raw.length !== 32) return Promise.reject(new Error("seal key must be base64 encoding 32 bytes"));
  return x25519AvailableSb().then(function (ok) {
    if (!ok) throw new Error("This browser cannot unseal submissions (WebCrypto X25519 is unavailable). Use a newer browser.");
    // Derive the public half and refuse a key that matches no
    // table's SEALKEY, instead of silently leaving every sealed
    // value Locked with no explanation.
    var basePoint = new Uint8Array(32);
    basePoint[0] = 9;
    return importSealPrivateSb(candidate).then(function (privateKey) {
      return importSealPublicSb(b64(basePoint)).then(function (baseKey) {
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

function fetchRole() {
  var table = anyTable();
  if (!table || !session || !session.user || !session.user.id) { role = null; return Promise.resolve(null); }
  return fetch(baseOf(table) + "/rest/v1/profiles?id=eq." + encodeURIComponent(session.user.id) + "&select=role", {
    headers: authHeaders(table),
  })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (rows) {
      role = rows && rows[0] && rows[0].role ? rows[0].role : null;
      return role;
    })
    .catch(function () { role = null; return null; });
}

function signIn(email, password) {
  var table = anyTable();
  if (!table) return Promise.reject(new Error("no Supabase table on this page"));
  return fetch(baseOf(table) + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: table.supabase.anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, password: password }),
  })
    .then(function (r) {
      return r.json().then(function (body) {
        if (!r.ok) throw new Error((body && (body.error_description || body.msg || body.message)) || "Sign-in failed");
        return body;
      });
    })
    .then(function (body) {
      session = { access_token: body.access_token, refresh_token: body.refresh_token, user: body.user };
      saveSession();
      return deriveKey(password, baseOf(table)).then(function (key) {
        encKey = key;
        var userId = body.user && body.user.id ? body.user.id : null;
        if (!userId) return fetchRole();
        return deriveKey(password, baseOf(table), userId).then(function (userKey) {
          encKeyUser = userKey;
          return fetchRole();
        });
      });
    })
    .then(function () { return refreshAll(); })
    .then(function () { renderAll(); return state(); });
}
function magicLink(email) {
  var table = anyTable();
  if (!table) return Promise.reject(new Error("no Supabase table on this page"));
  return fetch(baseOf(table) + "/auth/v1/otp", {
    method: "POST",
    headers: { apikey: table.supabase.anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, create_user: false }),
  }).then(function (r) {
    if (!r.ok) throw new Error("Could not send the sign-in link");
    return true;
  });
}
function signOut() {
  var table = anyTable();
  var done = function () {
    session = null; role = null; encKey = null; encKeyUser = null; sealPrivate = null; saveSession();
    return refreshAll().then(function () { renderAll(); });
  };
  if (!table || !session) { done(); return Promise.resolve(); }
  return fetch(baseOf(table) + "/auth/v1/logout", { method: "POST", headers: authHeaders(table) })
    .then(done, done);
}
function state() {
  return {
    signedIn: !!(session && session.access_token),
    role: role,
    email: session && session.user ? session.user.email : null,
  };
}

/* ---------------- REST ---------------- */
var RECORDS = {};
var OFFLINE = {};
function cacheKey(name) { return "kelik-sb-cache:" + name; }
function loadCache(name) {
  try {
    var raw = localStorage.getItem(cacheKey(name));
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function saveCache(name, rows) {
  try { localStorage.setItem(cacheKey(name), JSON.stringify(rows)); } catch (e) {}
}
function rest(table, path, options) {
  options = options || {};
  var headers = authHeaders(table);
  if (options.prefer) headers.Prefer = options.prefer;
  return fetch(baseOf(table) + "/rest/v1/" + path, {
    method: options.method || "GET",
    headers: headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  }).then(function (r) {
    return r.text().then(function (text) {
      var body = null;
      try { body = text ? JSON.parse(text) : null; } catch (e) {}
      if (!r.ok) {
        var msg = (body && (body.message || body.hint || body.details)) || ("Request failed (" + r.status + ")");
        throw new Error(msg);
      }
      return body;
    });
  });
}
function listRecords(name) {
  var table = TABLES[name];
  if (!table) return Promise.reject(new Error("unknown table " + name));
  return rest(table, pgName(name) + "?select=*&order=created_at.asc")
    .then(function (rows) {
      rows = Array.isArray(rows) ? rows : [];
      return decryptRows(table, rows).then(function (decrypted) {
        RECORDS[name] = decrypted;
        OFFLINE[name] = false;
        saveCache(name, rows);
        return decrypted;
      });
    })
    .catch(function (err) {
      var cached = loadCache(name);
      if (cached) {
        OFFLINE[name] = true;
        return decryptRows(table, cached).then(function (decrypted) {
          RECORDS[name] = decrypted;
          return decrypted;
        });
      }
      throw err;
    });
}

/* ---------------- view queries (spec 3.8) ----------------
   DATATABLE JOIN / PAGE / SEARCH / SORT / FILTER compile to one
   PostgREST request per panel: embedded relations in select=,
   eq/ilike filters, order=, and limit/offset with an exact
   count — the browser never downloads a whole table to render
   one screen. */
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
    pageSize: pageAttr >= 1 && pageAttr <= 500 ? pageAttr : 0,
    searchFields: searchAttr.split(",").map(function (s) { return s.trim(); }).filter(Boolean),
    sort: sort,
    filter: panel.getAttribute("data-kelik-filter") || "",
  };
}
function joinHeader(pair) {
  var tableLabel = labelFor(String(pair.table).replace(/s$/, ""));
  return tableLabel + " " + String(pair.field).toLowerCase();
}
function textLike(field) {
  return ["TEXT", "EMAIL", "TEL", "CHOICE", "URL", "PASSWORD"].indexOf(field.type) >= 0;
}
function queryPanel(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return Promise.resolve([]);
  var q = panelQuery(panel);
  var byTable = {};
  q.joins.forEach(function (j) {
    if (!byTable[j.table]) byTable[j.table] = [];
    byTable[j.table].push(pgName(j.field));
  });
  var select = "*";
  Object.keys(byTable).forEach(function (t) {
    select += "," + pgName(t) + "(" + byTable[t].join(",") + ")";
  });
  var params = ["select=" + encodeURIComponent(select)];
  if (q.filter) {
    var eq = q.filter.indexOf("=");
    if (eq > 0) {
      var fField = q.filter.slice(0, eq).trim();
      var fValue = q.filter.slice(eq + 1).trim();
      params.push((fField === "status" ? "status" : pgName(fField)) + "=eq." + encodeURIComponent(fValue));
    }
  }
  var searchText = (panel._search || "").trim().replace(/[,()*]/g, " ");
  if (searchText && q.searchFields.length) {
    var clauses = [];
    q.searchFields.forEach(function (fieldName) {
      var f = table.fields.filter(function (x) { return x.name === fieldName; })[0];
      if (f && textLike(f)) clauses.push(pgName(fieldName) + ".ilike.*" + encodeURIComponent(searchText) + "*");
    });
    if (clauses.length) params.push("or=(" + clauses.join(",") + ")");
  }
  params.push("order=" + (q.sort ? (q.sort.field === "created" ? "created_at" : pgName(q.sort.field)) + "." + q.sort.dir : "created_at.asc"));
  var page = panel._page || 0;
  if (q.pageSize) {
    params.push("limit=" + q.pageSize);
    params.push("offset=" + page * q.pageSize);
  }
  var headers = authHeaders(table);
  if (q.pageSize) headers.Prefer = "count=exact";
  return fetch(baseOf(table) + "/rest/v1/" + pgName(name) + "?" + params.join("&"), { headers: headers })
    .then(function (r) {
      return r.text().then(function (text) {
        var body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) {}
        if (!r.ok) {
          var msg = (body && (body.message || body.hint || body.details)) || ("Request failed (" + r.status + ")");
          throw new Error(msg);
        }
        var range = r.headers.get("content-range") || "";
        var total = /\\/(\\d+)$/.exec(range);
        panel._total = total ? Number(total[1]) : (Array.isArray(body) ? body.length : 0);
        return Array.isArray(body) ? body : [];
      });
    })
    .then(function (rows) {
      return decryptRows(table, rows).then(function (decrypted) {
        panel._rows = decrypted;
        panel._query = q;
        OFFLINE[name] = false;
        return decrypted;
      });
    })
    .catch(function (err) {
      if (!panel._rows) {
        var cached = loadCache(name);
        if (cached) {
          OFFLINE[name] = true;
          return decryptRows(table, cached).then(function (decrypted) {
            panel._rows = decrypted;
            panel._query = q;
            panel._total = decrypted.length;
            return decrypted;
          });
        }
      }
      throw err;
    });
}

/* ---------------- relation labels + pickers (spec 3.8) ---------------- */
var RELCACHE = {};
function relationLabelFieldOf(table) {
  var label = table.fields.filter(function (f) { return ["TEXT", "EMAIL", "TEL"].indexOf(f.type) >= 0; })[0];
  return label ? label.name : "id";
}
function loadRelationOptions(relName) {
  if (RELCACHE[relName]) return Promise.resolve(RELCACHE[relName]);
  var relTable = TABLES[relName];
  if (!relTable) return Promise.resolve([]);
  var labelField = relationLabelFieldOf(relTable);
  var select = labelField === "id" ? "id" : "id," + pgName(labelField);
  return rest(relTable, pgName(relName) + "?select=" + select + "&order=" + pgName(labelField) + ".asc&limit=500")
    .then(function (rows) {
      var options = (Array.isArray(rows) ? rows : []).map(function (row) {
        return { id: row.id, label: labelField === "id" ? String(row.id).slice(0, 8) : String(row[pgName(labelField)] === null || row[pgName(labelField)] === undefined ? String(row.id).slice(0, 8) : row[pgName(labelField)]) };
      });
      /* Only cache a non-empty answer: an anonymous first load of
         a staff-only table returns [] and must not poison the
         picker after sign-in. */
      if (options.length > 0) RELCACHE[relName] = options;
      return options;
    })
    .catch(function () { return []; });
}
function relationLabel(relName, id) {
  var options = RELCACHE[relName];
  if (options) {
    for (var i = 0; i < options.length; i++) if (options[i].id === id) return options[i].label;
  }
  return String(id).slice(0, 8);
}
function fillRelationSelect(select, relName, value) {
  return loadRelationOptions(relName).then(function (options) {
    select.textContent = "";
    var placeholder = el("option", null, "Choose…");
    placeholder.value = "";
    select.appendChild(placeholder);
    options.forEach(function (opt) {
      var option = el("option", null, opt.label);
      option.value = opt.id;
      if (String(value) === String(opt.id)) option.selected = true;
      select.appendChild(option);
    });
  });
}
function decryptRows(table, rows) {
  var encFields = table.fields.filter(function (f) { return f.encrypted; });
  if (!encFields.length) return Promise.resolve(rows);
  return Promise.all(rows.map(function (row) {
    var copy = {};
    Object.keys(row).forEach(function (k) { copy[k] = row[k]; });
    return Promise.all(encFields.map(function (f) {
      var value = row[pgName(f.name)];
      if (typeof value !== "string" || value === "") return Promise.resolve();
      var aad = table.name + "/" + f.name + "/" + row.id;
      var parsed = null;
      try { parsed = JSON.parse(value); } catch (e) {}
      var job = parsed && parsed.k === "sealed" ? unsealValueSb(table, aad, parsed) : decryptValue(value, aad, f.perUser === true);
      return job.then(function (plain) {
        copy[pgName(f.name)] = plain === null ? null : plain;
      });
    })).then(function () { return copy; });
  }));
}
function prepareFields(table, values, rowId) {
  var out = {};
  var jobs = [];
  table.fields.forEach(function (f) {
    var key = pgName(f.name);
    var value = values[f.name];
    if (value === undefined) return;
    /* OWNER columns fill from auth.uid() via the column default. */
    if (f.owner) return;
    if (f.type === "NUMBER" || f.type === "MONEY") value = value === "" ? null : Number(value);
    if (f.type === "BOOL") value = value === true || value === "true" || value === "on";
    if (f.relation && value === "") value = null;
    if (f.encrypted && value !== null && value !== "") {
      var aad = table.name + "/" + f.name + "/" + (rowId || "new");
      if (f.perUser) {
        if (encKeyUser) {
          jobs.push(encryptValue(value, aad, true).then(function (ct) { out[key] = ct; }));
        } else {
          jobs.push(Promise.reject(new Error("locked: sign in with your password to write PERUSER fields (they encrypt to your personal key)")));
        }
      } else if (encKey) {
        jobs.push(encryptValue(value, aad).then(function (ct) { out[key] = ct; }));
      } else if (table.sealKey) {
        jobs.push(sealValueSb(table, aad, value).then(function (ct) { out[key] = ct; }));
      } else {
        jobs.push(Promise.reject(new Error("locked: sign in with your password to write ENCRYPTED fields, or add SEALKEY to the DATA block so public submissions can be sealed to the owner")));
      }
    } else {
      out[key] = value;
    }
  });
  return Promise.all(jobs).then(function () { return out; });
}
function insertRecord(name, values) {
  var table = TABLES[name];
  /* The client mints the record id so ENCRYPTED fields can bind
     their AAD to the real id in the first write — anonymous
     submitters cannot PATCH afterwards (RLS forbids it), so a
     reseal-after-insert design would strand sealed values. */
  var clientId = crypto.randomUUID ? crypto.randomUUID() : null;
  return prepareFields(table, values, clientId).then(function (body) {
    if (clientId) body.id = clientId;
    return rest(table, pgName(name), { method: "POST", body: body, prefer: "return=representation" });
  }).then(function (rows) {
    var row = Array.isArray(rows) ? rows[0] : rows;
    if (row && row.id) {
      try { sessionStorage.setItem("kelik-sb-last:" + name, row.id); } catch (e) {}
    }
    return listRecords(name).then(function () { return row; });
  });
}
function updateRecord(name, id, values) {
  var table = TABLES[name];
  return prepareFields(table, values, id).then(function (body) {
    return rest(table, pgName(name) + "?id=eq." + encodeURIComponent(id), { method: "PATCH", body: body, prefer: "return=representation" });
  }).then(function () { return listRecords(name); });
}
function deleteRecord(name, id) {
  var table = TABLES[name];
  return rest(table, pgName(name) + "?id=eq." + encodeURIComponent(id), { method: "DELETE" })
    .then(function () { return listRecords(name); });
}
function setStatus(name, id, status) {
  var table = TABLES[name];
  return rest(table, pgName(name) + "?id=eq." + encodeURIComponent(id), {
    method: "PATCH", body: { status: status }, prefer: "return=representation",
  }).then(function () { return listRecords(name); });
}
function rpc(actionName, params) {
  var action = ACTIONS[actionName];
  var table = action ? TABLES[action.table] : anyTable();
  if (!table) return Promise.reject(new Error("unknown action " + actionName));
  var body = {};
  Object.keys(params || {}).forEach(function (k) { body["p_" + pgName(k)] = params[k]; });
  return rest(table, "rpc/kelik_" + pgName(actionName), { method: "POST", body: body });
}

/* ---------------- rendering ---------------- */
var PANELS = [];
function panelsFor(name) {
  return PANELS.filter(function (p) { return p.getAttribute("data-kelik-table") === name; });
}
function setStatusText(panel, text, isError) {
  var status = panel.querySelector(".kd-status");
  if (!status) return;
  status.textContent = text || "";
  status.className = "kd-status" + (isError ? " kd-error" : "");
}
function cellText(table, field, row) {
  var value = row[pgName(field.name)];
  if (value === null || value === undefined || value === "") {
    return field.encrypted ? "Locked" : "—";
  }
  if (field.type === "BOOL") return value ? "Yes" : "No";
  if (field.relation) return relationLabel(field.relation, value);
  if (field.owner) {
    var me = session && session.user ? session.user.id : null;
    return me && String(value) === String(me) ? "You" : String(value).slice(0, 8);
  }
  return String(value);
}
function joinCellText(pair, row) {
  var related = row[pgName(pair.table)];
  if (Array.isArray(related)) related = related[0];
  if (!related || typeof related !== "object") return "—";
  var value = related[pgName(pair.field)];
  if (value === null || value === undefined || value === "") return "—";
  if (value === true) return "Yes";
  if (value === false) return "No";
  return String(value);
}
function rowMatchesFilter(panel, row) {
  var filter = panel.getAttribute("data-kelik-filter");
  if (!filter) return true;
  var eq = filter.indexOf("=");
  if (eq < 0) return true;
  var field = filter.slice(0, eq).trim();
  var want = filter.slice(eq + 1).trim();
  var actual = field === "status" ? row.status : row[pgName(field)];
  return String(actual === undefined || actual === null ? "" : actual) === want;
}
function renderTable(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  var q = panel._query || panelQuery(panel);
  var serverQueried = panel._rows !== undefined;
  var rows = serverQueried
    ? panel._rows
    : (RECORDS[name] || []).filter(function (row) { return rowMatchesFilter(panel, row); });
  /* Search box lives outside the mount so re-renders keep focus. */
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
  if (OFFLINE[name]) mount.appendChild(el("span", "kd-offline", "Offline — showing last synced records."));
  var editable = panel.getAttribute("data-kelik-editable") === "true" && state().signedIn;
  var rowcall = panel.getAttribute("data-kelik-rowcall");
  var rowcallLabel = panel.getAttribute("data-kelik-rowcall-label") || (rowcall ? labelFor(rowcall) : "");
  var hasStatus = table.submit === "queue" || rows.some(function (r) { return r.status !== undefined; });
  var tableEl = el("table", "kd-table");
  var thead = el("thead");
  var headRow = el("tr");
  table.fields.forEach(function (f) { headRow.appendChild(el("th", null, labelFor(f.name))); });
  q.joins.forEach(function (pair) { headRow.appendChild(el("th", null, joinHeader(pair))); });
  if (hasStatus) headRow.appendChild(el("th", null, "Status"));
  if (editable || (rowcall && state().signedIn)) headRow.appendChild(el("th", null, ""));
  thead.appendChild(headRow);
  tableEl.appendChild(thead);
  var tbody = el("tbody");
  if (rows.length === 0) {
    var emptyRow = el("tr");
    var cell = el("td", null, state().signedIn || table.public ? "No records yet." : "Sign in to view these records.");
    cell.colSpan = table.fields.length + q.joins.length + 2;
    emptyRow.appendChild(cell);
    tbody.appendChild(emptyRow);
  }
  rows.forEach(function (row) {
    var tr = el("tr");
    table.fields.forEach(function (f) {
      var td = el("td", null, cellText(table, f, row));
      if (f.encrypted && row[pgName(f.name)] === null) td.className = "kd-locked";
      tr.appendChild(td);
    });
    q.joins.forEach(function (pair) {
      tr.appendChild(el("td", null, joinCellText(pair, row)));
    });
    if (hasStatus) tr.appendChild(el("td", null, row.status ? labelFor(row.status) : "—"));
    if (editable || (rowcall && state().signedIn)) {
      var actions = el("td", "kd-row-actions");
      if (rowcall && state().signedIn) {
        var callBtn = el("button", "kd-btn kd-small kd-primary", rowcallLabel);
        callBtn.type = "button";
        callBtn.addEventListener("click", function () {
          callBtn.disabled = true;
          rpc(rowcall, { id: row.id, qty: 1 })
            .then(function () {
              setStatusText(panel, "Done.");
              return refreshAll();
            })
            .catch(function (err) { setStatusText(panel, err.message, true); })
            .then(function () { callBtn.disabled = false; });
        });
        actions.appendChild(callBtn);
      }
      if (editable && hasStatus && row.status === "pending") {
        var approve = el("button", "kd-btn kd-small", "Approve");
        approve.type = "button";
        approve.addEventListener("click", function () {
          setStatus(name, row.id, "approved").then(function () { renderAll(); }, function (err) { setStatusText(panel, err.message, true); });
        });
        actions.appendChild(approve);
        var reject = el("button", "kd-btn kd-small kd-danger", "Reject");
        reject.type = "button";
        reject.addEventListener("click", function () {
          setStatus(name, row.id, "rejected").then(function () { renderAll(); }, function (err) { setStatusText(panel, err.message, true); });
        });
        actions.appendChild(reject);
      }
      if (editable) {
        var editBtn = el("button", "kd-btn kd-small", "Edit");
        editBtn.type = "button";
        editBtn.addEventListener("click", function () { openEditor(panel, table, row); });
        actions.appendChild(editBtn);
        var delBtn = el("button", "kd-btn kd-small kd-danger", "Delete");
        delBtn.type = "button";
        delBtn.addEventListener("click", function () {
          deleteRecord(name, row.id).then(function () { renderAll(); }, function (err) { setStatusText(panel, err.message, true); });
        });
        actions.appendChild(delBtn);
      }
      tr.appendChild(actions);
    }
    tbody.appendChild(tr);
  });
  tableEl.appendChild(tbody);
  mount.appendChild(tableEl);
  if (q.pageSize && serverQueried) {
    var total = panel._total || 0;
    var pages = Math.max(1, Math.ceil(total / q.pageSize));
    var page = Math.min(panel._page || 0, pages - 1);
    var pager = el("div", "kd-pager");
    var prev = el("button", "kd-btn kd-small", "Previous");
    prev.type = "button";
    prev.disabled = page <= 0;
    prev.addEventListener("click", function () {
      panel._page = Math.max(0, page - 1);
      queryPanel(panel).then(function () { renderTable(panel); }, function (err) { setStatusText(panel, err.message, true); });
    });
    pager.appendChild(prev);
    pager.appendChild(el("span", "kd-page-note", "Page " + (page + 1) + " of " + pages + " (" + total + " records)"));
    var next = el("button", "kd-btn kd-small", "Next");
    next.type = "button";
    next.disabled = page >= pages - 1;
    next.addEventListener("click", function () {
      panel._page = Math.min(pages - 1, page + 1);
      queryPanel(panel).then(function () { renderTable(panel); }, function (err) { setStatusText(panel, err.message, true); });
    });
    pager.appendChild(next);
    mount.appendChild(pager);
  }
  if (editable) {
    var bar = el("div", "kd-actions");
    var add = el("button", "kd-btn kd-primary", "Add record");
    add.type = "button";
    add.addEventListener("click", function () { openEditor(panel, table, null); });
    bar.appendChild(add);
    mount.appendChild(bar);
  }
  setStatusText(panel, "");
}
function openEditor(panel, table, row) {
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  var existing = mount.querySelector(".kd-editor");
  if (existing) existing.remove();
  var form = el("form", "kd-editor");
  table.fields.forEach(function (f) {
    if (f.owner) return; /* OWNER fills from auth.uid() */
    var wrap = el("div", "kd-field");
    wrap.appendChild(el("label", null, labelFor(f.name)));
    var input = fieldInput(f, row ? row[pgName(f.name)] : "");
    wrap.appendChild(input);
    form.appendChild(wrap);
  });
  var save = el("button", "kd-btn kd-primary", row ? "Save changes" : "Add record");
  save.type = "submit";
  form.appendChild(save);
  var cancel = el("button", "kd-btn", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", function () { form.remove(); });
  form.appendChild(cancel);
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var values = readFormValues(form, table);
    var job = row ? updateRecord(table.name, row.id, values) : insertRecord(table.name, values);
    job.then(function () { renderAll(); }, function (err) { setStatusText(panel, err.message, true); });
  });
  mount.appendChild(form);
}
function fieldInput(field, value) {
  var input;
  if (field.relation) {
    input = el("select");
    input.setAttribute("data-kelik-relation", field.relation);
    var placeholder = el("option", null, "Choose…");
    placeholder.value = "";
    input.appendChild(placeholder);
    fillRelationSelect(input, field.relation, value);
  } else if (field.type === "CHOICE" && field.choices) {
    input = el("select");
    field.choices.forEach(function (choice) {
      var opt = el("option", null, choice);
      opt.value = choice;
      if (String(value) === choice) opt.selected = true;
      input.appendChild(opt);
    });
  } else if (field.type === "BOOL") {
    input = el("input");
    input.type = "checkbox";
    input.checked = value === true;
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
function readFormValues(form, table) {
  var values = {};
  table.fields.forEach(function (f) {
    var input = form.querySelector('[data-field="' + f.name + '"]');
    if (!input) return;
    values[f.name] = f.type === "BOOL" ? input.checked : input.value;
  });
  return values;
}
function wireForm(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var form = panel.querySelector(".kd-form");
  if (!form || form.getAttribute("data-kelik-wired")) return;
  form.setAttribute("data-kelik-wired", "1");
  /* Upgrade CHOICE/BOOL inputs the static skeleton rendered as text. */
  table.fields.forEach(function (f) {
    if (f.relation) {
      var select = form.querySelector('[data-field="' + f.name + '"]');
      if (select) fillRelationSelect(select, f.relation, "");
      return;
    }
    if (f.type !== "CHOICE" && f.type !== "BOOL") return;
    var old = form.querySelector('[data-field="' + f.name + '"]');
    if (!old) return;
    var replacement = fieldInput(f, "");
    replacement.id = old.id;
    old.parentNode.replaceChild(replacement, old);
  });
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var values = readFormValues(form, table);
    setStatusText(panel, "Sending…");
    insertRecord(name, values)
      .then(function () {
        setStatusText(panel, table.submit === "queue" ? "Thank you — your entry was received and is awaiting review." : "Thank you — your entry was received.");
        form.reset();
        renderAll();
      })
      .catch(function (err) { setStatusText(panel, err.message, true); });
  });
}

/* ---------------- sign-in bar ---------------- */
var signInBar = null;
function renderSignIn() {
  if (CFG.login !== "supabase") return;
  if (!signInBar) {
    signInBar = el("section", "kd-signin");
    signInBar.setAttribute("data-kelik-signin", "supabase");
    var first = PANELS[0];
    if (first && first.parentNode) first.parentNode.insertBefore(signInBar, first);
    else document.body.appendChild(signInBar);
  }
  signInBar.textContent = "";
  var st = state();
  if (st.signedIn) {
    signInBar.appendChild(el("p", "kd-signin-note", "Signed in" + (st.email ? " as " + st.email : "") + (st.role ? " (" + st.role + ")" : "") + "."));
    var out = el("button", "kd-btn", "Sign out");
    out.type = "button";
    out.addEventListener("click", function () { signOut(); });
    signInBar.appendChild(out);
    return;
  }
  var emailWrap = el("div", "kd-field");
  emailWrap.appendChild(el("label", null, "Email"));
  var email = el("input");
  email.type = "email";
  email.autocomplete = "email";
  emailWrap.appendChild(email);
  signInBar.appendChild(emailWrap);
  var passWrap = el("div", "kd-field");
  passWrap.appendChild(el("label", null, "Password"));
  var pass = el("input");
  pass.type = "password";
  pass.autocomplete = "current-password";
  passWrap.appendChild(pass);
  signInBar.appendChild(passWrap);
  var signInBtn = el("button", "kd-btn kd-primary", "Sign in");
  signInBtn.type = "button";
  var status = el("p", "kd-signin-note", "Staff sign-in. Your session stays in this browser; row-level security decides what your role may see and change.");
  signInBtn.addEventListener("click", function () {
    signInBtn.disabled = true;
    signIn(email.value, pass.value)
      .then(function () { status.textContent = "Signed in."; })
      .catch(function (err) { status.textContent = err.message; })
      .then(function () { signInBtn.disabled = false; });
  });
  signInBar.appendChild(signInBtn);
  var magic = el("button", "kd-btn", "Email me a sign-in link");
  magic.type = "button";
  magic.addEventListener("click", function () {
    magic.disabled = true;
    magicLink(email.value)
      .then(function () { status.textContent = "Check your email for the sign-in link."; })
      .catch(function (err) { status.textContent = err.message; })
      .then(function () { magic.disabled = false; });
  });
  signInBar.appendChild(magic);
  signInBar.appendChild(status);
}

/* ---------------- CALL + PAYBUTTON ---------------- */
function wireCalls() {
  document.querySelectorAll("[data-kelik-call]").forEach(function (btn) {
    if (btn.getAttribute("data-kelik-wired")) return;
    btn.setAttribute("data-kelik-wired", "1");
    btn.addEventListener("click", function () {
      var actionName = btn.getAttribute("data-kelik-call");
      var params = {};
      Array.prototype.forEach.call(btn.attributes, function (attr) {
        if (attr.name.indexOf("data-param-") === 0) {
          var key = attr.name.slice("data-param-".length);
          params[key] = /^\\d+$/.test(attr.value) ? Number(attr.value) : attr.value;
        }
      });
      var status = btn.parentNode ? btn.parentNode.querySelector(".kd-status") : null;
      btn.disabled = true;
      rpc(actionName, params)
        .then(function () {
          if (status) { status.textContent = "Done."; status.className = "kd-status"; }
          return refreshAll();
        })
        .catch(function (err) {
          if (status) { status.textContent = err.message; status.className = "kd-status kd-error"; }
        })
        .then(function () { btn.disabled = false; });
    });
  });
}
function lastRecordId(tableName) {
  try { return sessionStorage.getItem("kelik-sb-last:" + tableName); } catch (e) { return null; }
}
function payHref(anchor) {
  var direct = anchor.getAttribute("data-kelik-pay-link");
  if (direct) return withRef(direct, anchor);
  var payment = PAYMENTS[0];
  if (!payment || !payment.links || !payment.links.length) return null;
  var amountField = anchor.getAttribute("data-kelik-pay-amount");
  var orderTable = anchor.getAttribute("data-kelik-pay-order");
  var chosen = null;
  if (amountField && orderTable && RECORDS[orderTable]) {
    var id = lastRecordId(orderTable);
    var row = RECORDS[orderTable].filter(function (r) { return r.id === id; })[0] || RECORDS[orderTable][RECORDS[orderTable].length - 1];
    if (row) {
      var amount = Number(row[pgName(amountField)]);
      chosen = payment.links.filter(function (l) { return l.amount !== "" && Number(l.amount) === amount; })[0] || null;
    }
  }
  if (!chosen) chosen = payment.links.filter(function (l) { return l.amount === ""; })[0] || payment.links[0];
  return chosen ? withRef(chosen.url, anchor) : null;
}
function withRef(url, anchor) {
  var orderTable = anchor.getAttribute("data-kelik-pay-order");
  if (!orderTable) return url;
  var id = lastRecordId(orderTable);
  if (!id) return url;
  return url + (url.indexOf("?") >= 0 ? "&" : "?") + "client_reference_id=" + encodeURIComponent(id);
}
function wirePay() {
  document.querySelectorAll("[data-kelik-pay]").forEach(function (anchor) {
    var href = payHref(anchor);
    if (href) anchor.setAttribute("href", href);
  });
  /* Paid return: ?kelik_paid=<order-id> marks the order paid when
     RLS allows; otherwise say so honestly (webhook confirms). */
  try {
    var params = new URLSearchParams(location.search);
    var paidId = params.get("kelik_paid");
    if (paidId) {
      var anchor = document.querySelector("[data-kelik-pay-order]");
      var orderTable = anchor ? anchor.getAttribute("data-kelik-pay-order") : null;
      var statusEls = document.querySelectorAll("[data-kelik-pay-status]");
      var announce = function (text) {
        statusEls.forEach(function (s) { s.textContent = text; });
      };
      if (orderTable && TABLES[orderTable]) {
        setStatus(orderTable, paidId, "paid")
          .then(function () { announce("Payment received — thank you!"); renderAll(); })
          .catch(function () { announce("Payment received — thank you! The owner will confirm your order shortly."); });
      } else {
        announce("Payment received — thank you!");
      }
    }
  } catch (e) {}
}

/* ---------------- realtime + refresh ---------------- */
var sockets = [];
function subscribeLive(name) {
  var table = TABLES[name];
  var base = baseOf(table);
  var wsBase = base.replace(/^http/, "ws");
  var url = wsBase + "/realtime/v1/websocket?apikey=" + encodeURIComponent(table.supabase.anonKey) + "&vsn=1.0.0";
  var socket;
  try { socket = new WebSocket(url); } catch (e) { return; }
  sockets.push(socket);
  var ref = 0;
  var heartbeat = null;
  socket.addEventListener("open", function () {
    ref += 1;
    socket.send(JSON.stringify({
      topic: "realtime:public:" + pgName(name),
      event: "phx_join",
      payload: { config: { postgres_changes: [{ event: "*", schema: "public", table: pgName(name) }] } },
      ref: String(ref),
    }));
    heartbeat = setInterval(function () {
      ref += 1;
      try { socket.send(JSON.stringify({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(ref) })); } catch (e) {}
    }, 25000);
  });
  socket.addEventListener("message", function (event) {
    try {
      var msg = JSON.parse(event.data);
      if (msg.event === "postgres_changes") {
        refreshAll().catch(function () {});
      }
    } catch (e) {}
  });
  socket.addEventListener("close", function () {
    if (heartbeat) clearInterval(heartbeat);
    setTimeout(function () { subscribeLive(name); }, 5000);
  });
  /* Polling fallback keeps LIVE honest even if the socket drops. */
  setInterval(function () {
    refreshAll().catch(function () {});
  }, POLL_MS);
}
function refillRelationSelects() {
  document.querySelectorAll("select[data-kelik-relation]").forEach(function (select) {
    var relName = select.getAttribute("data-kelik-relation");
    if (!relName) return;
    var current = select.value;
    fillRelationSelect(select, relName, current);
  });
}
function refreshAll() {
  var jobs = Object.keys(TABLES).map(function (name) {
    return listRecords(name).catch(function (err) {
      panelsFor(name).forEach(function (p) { setStatusText(p, err.message, true); });
    });
  });
  PANELS.forEach(function (panel) {
    if (panel.getAttribute("data-kelik-view") !== "table") return;
    jobs.push(queryPanel(panel).catch(function (err) { setStatusText(panel, err.message, true); }));
  });
  return Promise.all(jobs).then(function () { refillRelationSelects(); renderAll(); });
}
function renderStats(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var rows = RECORDS[name] || [];
  panel.querySelectorAll("[data-kelik-stat-value]").forEach(function (node) {
    var key = node.getAttribute("data-kelik-stat-value");
    if (key === "count") {
      node.textContent = String(rows.length);
    } else if (key === "recent") {
      var latest = "";
      rows.forEach(function (r) {
        var created = r.created_at || r.created || "";
        if (created && created > latest) latest = created;
      });
      node.textContent = latest ? String(latest).slice(0, 10) : "—";
    } else if (key.indexOf("sum:") === 0) {
      var fieldName = key.slice(4);
      var field = null;
      table.fields.forEach(function (f) { if (f.name === fieldName) field = f; });
      if (!field) { node.textContent = "—"; return; }
      if (field.encrypted && !encKey && !encKeyUser) {
        node.textContent = "";
        node.appendChild(el("span", "kd-locked", "Locked"));
        return;
      }
      var total = 0;
      var locked = false;
      rows.forEach(function (r) {
        var value = r[pgName(fieldName)];
        if (value === null || value === undefined || value === "") {
          if (field.encrypted) locked = true;
          return;
        }
        var n = Number(value);
        if (Number.isFinite(n)) total += n;
      });
      if (locked) {
        node.textContent = "";
        node.appendChild(el("span", "kd-locked", "Locked"));
      } else {
        node.textContent = field.type === "MONEY" ? total.toFixed(2) : String(total);
      }
    }
  });
  setStatusText(panel, rows.length + (rows.length === 1 ? " record" : " records") + (OFFLINE[name] ? " (offline copy)" : ""));
}
function renderAll() {
  renderSignIn();
  PANELS.forEach(function (panel) {
    var view = panel.getAttribute("data-kelik-view");
    if (view === "table") renderTable(panel);
    else if (view === "stats") renderStats(panel);
    else wireForm(panel);
  });
  wireCalls();
  wirePay();
}

/* ---------------- boot ---------------- */
PANELS = Array.prototype.slice.call(document.querySelectorAll("[data-kelik-table]")).filter(function (p) {
  return !!TABLES[p.getAttribute("data-kelik-table")];
});
var ready = fetchRole()
  .then(function () {
    /* Preload relation labels so RELATION cells render names. */
    var rels = {};
    Object.keys(TABLES).forEach(function (name) {
      TABLES[name].fields.forEach(function (f) { if (f.relation) rels[f.relation] = true; });
    });
    return Promise.all(Object.keys(rels).map(function (rel) { return loadRelationOptions(rel); }));
  })
  .then(function () { return refreshAll(); })
  .then(function () {
    Object.keys(TABLES).forEach(function (name) {
      if (TABLES[name].live) subscribeLive(name);
    });
    return state();
  });
window.KelikSupabase = {
  ready: ready,
  signIn: signIn,
  signOut: signOut,
  magicLink: magicLink,
  getRecords: function (name) { return RECORDS[name] || []; },
  listRecords: listRecords,
  insertRecord: insertRecord,
  updateRecord: updateRecord,
  deleteRecord: deleteRecord,
  setStatus: setStatus,
  rpc: rpc,
  importSealKey: importSealKey,
  refresh: refreshAll,
  state: state,
};
})();
`;
//# sourceMappingURL=runtime.js.map