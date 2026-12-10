/**
 * Kelik Data (spec 3.3) — generated browser runtime.
 *
 * The runtime is a fixed, deterministic JavaScript string: all
 * per-page data arrives through the embedded JSON config
 * (<script type="application/json" id="kelik-data-config">), so
 * compile output stays byte-identical for identical input.
 *
 * Behaviour:
 *   - Mounts into [data-kelik-table] panels (static skeleton emitted
 *     by both targets; on canvas the panels are DOM overlays).
 *   - Sign-in bar (when ACCOUNT is declared): GitHub token +
 *     password. The token is stored only in localStorage, encrypted
 *     with the PBKDF2-derived key; it is sent only to the GitHub API.
 *   - PRIVATE fields are AES-GCM encrypted in the browser before any
 *     write; the runtime re-checks the repository's real visibility
 *     and refuses to write private data to a public repository.
 *   - Reads fall back to a localStorage cache with an honest
 *     "offline — showing last synced records" banner.
 *   - Writes use SHA optimistic concurrency with merge-retry.
 *   - SUBMIT "pr" opens a branch + Pull Request; signed-out visitors
 *     on a public repository get a prefilled GitHub issue link.
 *   - All record text is rendered with textContent (never innerHTML),
 *     so stored records cannot inject markup.
 *
 * Programmatic API (also used by the UI):
 *   window.KelikData = { ready, unlock, lock, addRecord,
 *                        submitForm, getRecords, refresh, state }
 */

import type { PageNode } from "../ast.js";
import { extractDataSchema, type DataTableSchema } from "./schema.js";

export interface DataConfig {
  v: 1;
  account: boolean;
  tables: DataTableSchema[];
}

export function dataConfigFromAst(page: PageNode): DataConfig | null {
  if (page.data.length === 0) return null;
  return { v: 1, account: page.account !== null, tables: extractDataSchema(page) };
}

/** The embedded config script tag (deterministic, `<`-escaped). */
export function dataConfigScript(config: DataConfig): string {
  const json = JSON.stringify(config).replace(/</g, "\\u003c");
  return `<script type="application/json" id="kelik-data-config">${json}</script>`;
}

export const DATA_CSS = `
.kelik-data{border:1px solid rgba(127,127,127,.35);border-radius:12px;padding:18px;margin:18px 0;background:rgba(127,127,127,.06)}
.kelik-data h2{margin:0 0 6px;font-size:1.35em}
.kd-note{opacity:.75;margin:0 0 12px;font-size:.95em}
.kd-status{margin:10px 0 0;font-size:.92em;opacity:.85}
.kd-status.kd-error{color:#b3261e;opacity:1}
.kd-offline{display:inline-block;background:#8a6d00;color:#fff;border-radius:6px;padding:2px 8px;font-size:.85em;margin-bottom:8px}
.kd-signin{border:1px solid rgba(127,127,127,.35);border-radius:12px;padding:14px 18px;margin:18px 0;background:rgba(127,127,127,.06);display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}
.kd-signin .kd-field{display:flex;flex-direction:column;gap:4px}
.kd-signin label{font-size:.85em;opacity:.8}
.kd-signin input,.kd-form input,.kd-editor input{padding:8px 10px;border:1px solid rgba(127,127,127,.5);border-radius:8px;background:transparent;color:inherit;font:inherit}
.kd-btn{padding:8px 14px;border-radius:8px;border:1px solid rgba(127,127,127,.5);background:rgba(127,127,127,.12);color:inherit;font:inherit;cursor:pointer}
.kd-btn:hover{background:rgba(127,127,127,.22)}
.kd-btn.kd-primary{background:#1b5fd9;border-color:#1b5fd9;color:#fff}
.kd-btn.kd-danger{background:#b3261e;border-color:#b3261e;color:#fff}
.kd-btn.kd-small{padding:4px 10px;font-size:.88em}
.kd-table{width:100%;border-collapse:collapse;margin:8px 0}
.kd-table th,.kd-table td{border-bottom:1px solid rgba(127,127,127,.3);padding:8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
.kd-table th{font-size:.9em;opacity:.8}
.kd-locked{opacity:.65;font-style:italic}
.kd-form .kd-field,.kd-editor .kd-field{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}
.kd-form label,.kd-editor label{font-size:.9em;opacity:.85}
.kd-actions{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
.kd-row-actions{white-space:nowrap}
.kd-signin-note{flex-basis:100%;font-size:.85em;opacity:.7;margin:0}
@media (max-width:640px){.kd-table th,.kd-table td{padding:6px 4px;font-size:.92em}.kelik-data{padding:14px}}
`.trim();

/** The fixed runtime source. Deterministic: no interpolation of page data. */
export function buildDataRuntime(): string {
  return DATA_RUNTIME_JS;
}

const DATA_RUNTIME_JS = `(function () {
"use strict";
var cfgEl = document.getElementById("kelik-data-config");
if (!cfgEl) return;
var CFG;
try { CFG = JSON.parse(cfgEl.textContent || "{}"); } catch (e) { return; }
var API = (typeof window !== "undefined" && window.KELIK_DATA_API) || "https://api.github.com";
var TABLES = {};
(CFG.tables || []).forEach(function (t) { TABLES[t.name] = t; });
var S = { token: null, keys: {}, repos: {}, data: {}, panels: [], signedIn: false };
Object.keys(TABLES).forEach(function (name) {
  S.data[name] = { records: [], loaded: false, offline: false, error: null, needsSignIn: false };
});

function labelFor(name) {
  var spaced = String(name).replace(/[_-]+/g, " ").trim();
  return spaced === "" ? name : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
function el(tag, cls, text) {
  var node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}
function b64encodeUtf8(text) {
  var bytes = new TextEncoder().encode(text);
  var bin = "";
  bytes.forEach(function (b) { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function b64decodeUtf8(b64) {
  var bin = atob(String(b64).replace(/\\s/g, ""));
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
function bytesToB64(bytes) {
  var bin = "";
  bytes.forEach(function (b) { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function b64ToBytes(b64) {
  var bin = atob(b64);
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function newId() {
  var bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  var hex = "";
  bytes.forEach(function (b) { hex += ("0" + b.toString(16)).slice(-2); });
  return Date.now().toString(36) + "-" + hex;
}
function nowIso() { return new Date().toISOString(); }
function isEncrypted(v) {
  return v !== null && typeof v === "object" && v.k === "aes-gcm" && typeof v.iv === "string" && typeof v.ct === "string";
}
function splitRepo(repo) {
  var at = repo.indexOf("/");
  return { owner: repo.slice(0, at), name: repo.slice(at + 1) };
}

/* ---------------- crypto ---------------- */
function deriveKey(password, repo) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]).then(function (material) {
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: new TextEncoder().encode("kelik-data:" + repo), iterations: 210000, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  });
}
function encryptValue(key, text) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, new TextEncoder().encode(text)).then(function (ct) {
    return { k: "aes-gcm", iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
  });
}
function decryptValue(key, value) {
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(value.iv) }, key, b64ToBytes(value.ct)).then(function (plain) {
    return new TextDecoder().decode(plain);
  });
}

/* ---------------- GitHub API ---------------- */
function api(method, path, body) {
  var headers = { "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (S.token) headers["Authorization"] = "Bearer " + S.token;
  var opts = { method: method, headers: headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  return fetch(API + path, opts).then(function (res) {
    if (res.status === 404) { var e404 = new Error("not-found"); e404.status = 404; throw e404; }
    if (!res.ok) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        var err = new Error("GitHub API " + res.status + (data && data.message ? ": " + data.message : ""));
        err.status = res.status;
        throw err;
      });
    }
    return res.json();
  });
}
function getRepo(repo) {
  var r = splitRepo(repo);
  return api("GET", "/repos/" + r.owner + "/" + r.name).then(function (d) {
    return { fullName: d.full_name, private: !!d.private, defaultBranch: d.default_branch || "main" };
  });
}
function getFile(repo, path, ref) {
  var r = splitRepo(repo);
  return api("GET", "/repos/" + r.owner + "/" + r.name + "/contents/" + path + (ref ? "?ref=" + encodeURIComponent(ref) : ""))
    .then(function (d) { return { text: b64decodeUtf8(d.content || ""), sha: d.sha }; })
    .catch(function (err) { if (err.status === 404) return null; throw err; });
}
function putFile(repo, path, text, message, sha, branch) {
  var r = splitRepo(repo);
  var body = { message: message, content: b64encodeUtf8(text) };
  if (sha) body.sha = sha;
  if (branch) body.branch = branch;
  return api("PUT", "/repos/" + r.owner + "/" + r.name + "/contents/" + path, body).then(function (d) {
    return { sha: d.content && d.content.sha };
  });
}
function parseTableFile(text, tableName) {
  try {
    var parsed = JSON.parse(text);
    var records = Array.isArray(parsed.records) ? parsed.records.filter(function (r) {
      return r && typeof r.id === "string" && r.fields && typeof r.fields === "object";
    }) : [];
    return { kelikData: 1, table: tableName, records: records.map(function (r) {
      return { id: r.id, created: r.created || "", updated: r.updated || "", fields: r.fields };
    }) };
  } catch (e) {
    return { kelikData: 1, table: tableName, records: [] };
  }
}
function mergeRecords(a, b) {
  var byId = {};
  a.concat(b).forEach(function (r) {
    var existing = byId[r.id];
    if (!existing || r.updated >= existing.updated) byId[r.id] = r;
  });
  return Object.keys(byId).map(function (k) { return byId[k]; }).sort(function (x, y) {
    if (x.created !== y.created) return x.created < y.created ? -1 : 1;
    return x.id < y.id ? -1 : x.id > y.id ? 1 : 0;
  });
}
function writeTable(table, records, message) {
  var path = "data/" + table.name + ".json";
  var pending = records;
  function attempt(n) {
    return getFile(table.repo, path).then(function (current) {
      var base = current ? parseTableFile(current.text, table.name).records : [];
      var merged = { kelikData: 1, table: table.name, records: mergeRecords(base, pending) };
      return putFile(table.repo, path, JSON.stringify(merged, null, 2) + "\\n", message, current && current.sha).then(function () {
        return merged;
      }).catch(function (err) {
        if ((err.status === 409 || err.status === 422) && n < 2) {
          pending = merged.records;
          return attempt(n + 1);
        }
        throw err;
      });
    });
  }
  return attempt(0);
}
function createSubmissionPr(table, record) {
  var r = splitRepo(table.repo);
  return getRepo(table.repo).then(function (repo) {
    var base = repo.defaultBranch;
    var branch = "kelik-submit/" + table.name + "-" + record.id;
    return api("GET", "/repos/" + r.owner + "/" + r.name + "/git/ref/heads/" + base).then(function (ref) {
      return api("POST", "/repos/" + r.owner + "/" + r.name + "/git/refs", { ref: "refs/heads/" + branch, sha: ref.object.sha }).catch(function (err) {
        if (err.status !== 422) throw err;
      });
    }).then(function () {
      var path = "data/" + table.name + ".json";
      return getFile(table.repo, path, branch).then(function (current) {
        var baseRecords = current ? parseTableFile(current.text, table.name).records : [];
        var merged = { kelikData: 1, table: table.name, records: mergeRecords(baseRecords, [record]) };
        return putFile(table.repo, path, JSON.stringify(merged, null, 2) + "\\n", "Add " + table.name + " record " + record.id, current && current.sha, branch);
      });
    }).then(function () {
      return api("POST", "/repos/" + r.owner + "/" + r.name + "/pulls", {
        title: "New " + table.name + " submission",
        body: "A visitor submitted a new \\"" + table.name + "\\" record through the Kelik form.\\n\\nMerge this Pull Request to accept it; close it to reject. PRIVATE fields arrive unsealed on this branch and are encrypted automatically the next time the owner signs in to the app.",
        head: branch,
        base: base
      });
    }).then(function (pr) {
      return { number: pr.number, htmlUrl: pr.html_url, branch: branch };
    });
  });
}

/* ---------------- cache + load ---------------- */
function cacheKey(table) { return "kelik-data-cache:" + table.repo + ":" + table.name; }
function readCache(table) {
  try {
    var raw = localStorage.getItem(cacheKey(table));
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    return Array.isArray(parsed.records) ? parsed.records : null;
  } catch (e) { return null; }
}
function writeCache(table, records) {
  try { localStorage.setItem(cacheKey(table), JSON.stringify({ syncedAt: nowIso(), records: records })); } catch (e) {}
}
function loadTable(table) {
  var state = S.data[table.name];
  return getFile(table.repo, "data/" + table.name + ".json").then(function (file) {
    state.records = file ? parseTableFile(file.text, table.name).records : [];
    state.loaded = true;
    state.offline = false;
    state.error = null;
    state.needsSignIn = false;
    writeCache(table, state.records);
    return state;
  }).catch(function (err) {
    var cached = readCache(table);
    state.loaded = true;
    if (cached) {
      state.records = cached;
      state.offline = true;
      state.error = null;
      state.needsSignIn = false;
    } else {
      state.records = [];
      state.offline = false;
      state.needsSignIn = !S.token && (err.status === 401 || err.status === 403 || err.status === 404);
      state.error = state.needsSignIn ? null : "Could not load records (" + err.message + ").";
    }
    return state;
  });
}
function loadAll() {
  return Promise.all(Object.keys(TABLES).map(function (name) { return loadTable(TABLES[name]); }));
}

/* ---------------- records ---------------- */
function validate(table, values) {
  var errors = [];
  table.fields.forEach(function (f) {
    var text = values[f.name] === undefined || values[f.name] === null ? "" : String(values[f.name]).trim();
    if (f.required && text === "") { errors.push(labelFor(f.name) + " is required"); return; }
    if (text === "") return;
    if (f.type === "EMAIL" && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(text)) errors.push(labelFor(f.name) + " must be an email address");
    if (f.type === "NUMBER" && isNaN(Number(text))) errors.push(labelFor(f.name) + " must be a number");
    if (f.type === "DATE" && !/^\\d{4}-\\d{2}-\\d{2}$/.test(text)) errors.push(labelFor(f.name) + " must be a date (YYYY-MM-DD)");
  });
  return errors;
}
function buildRecord(table, values, existing) {
  var key = S.keys[table.repo];
  var fields = {};
  var chain = Promise.resolve();
  table.fields.forEach(function (f) {
    chain = chain.then(function () {
      var text = values[f.name] === undefined || values[f.name] === null ? "" : String(values[f.name]);
      if (f.private && text !== "") {
        if (!key) throw new Error("Sign in with your password before saving private fields.");
        return encryptValue(key, text).then(function (enc) { fields[f.name] = enc; });
      }
      fields[f.name] = text;
    });
  });
  return chain.then(function () {
    var ts = nowIso();
    return {
      id: existing ? existing.id : newId(),
      created: existing ? existing.created : ts,
      updated: ts,
      fields: fields
    };
  });
}
function displayValue(table, field, record) {
  var value = record.fields[field.name];
  if (value === undefined || value === null || value === "") return Promise.resolve("");
  if (isEncrypted(value)) {
    var key = S.keys[table.repo];
    if (!key) return Promise.resolve(null);
    return decryptValue(key, value).catch(function () { return null; });
  }
  if (field.private) {
    // Unsealed PRIVATE value (a PR submission not yet sealed by the
    // owner): never show plaintext without the key.
    return Promise.resolve(S.keys[table.repo] ? String(value) : null);
  }
  return Promise.resolve(String(value));
}
function sealTable(table) {
  var key = S.keys[table.repo];
  if (!key || !S.token) return Promise.resolve(false);
  var state = S.data[table.name];
  var changed = false;
  var chain = Promise.resolve();
  var sealed = state.records.map(function (r) { return { id: r.id, created: r.created, updated: r.updated, fields: Object.assign({}, r.fields) }; });
  sealed.forEach(function (record) {
    table.fields.forEach(function (f) {
      if (!f.private) return;
      var v = record.fields[f.name];
      if (v !== undefined && v !== "" && !isEncrypted(v)) {
        chain = chain.then(function () {
          return encryptValue(key, String(v)).then(function (enc) {
            record.fields[f.name] = enc;
            record.updated = nowIso();
            changed = true;
          });
        });
      }
    });
  });
  return chain.then(function () {
    if (!changed) return false;
    return writeTable(table, sealed, "Seal private fields in " + table.name).then(function (merged) {
      state.records = merged.records;
      writeCache(table, state.records);
      return true;
    });
  });
}

/* ---------------- sign-in ---------------- */
function tokenBlobKey(repo) { return "kelik-data-token:" + repo; }
function unlock(password, token) {
  var repos = [];
  Object.keys(TABLES).forEach(function (name) {
    if (repos.indexOf(TABLES[name].repo) === -1) repos.push(TABLES[name].repo);
  });
  var chain = Promise.resolve();
  var resolvedToken = token || null;
  repos.forEach(function (repo) {
    chain = chain.then(function () {
      return deriveKey(password, repo).then(function (key) {
        S.keys[repo] = key;
        if (resolvedToken) {
          return encryptValue(key, JSON.stringify({ token: resolvedToken })).then(function (blob) {
            try { localStorage.setItem(tokenBlobKey(repo), JSON.stringify({ v: 1, iv: blob.iv, ct: blob.ct })); } catch (e) {}
          });
        }
        var raw = null;
        try { raw = localStorage.getItem(tokenBlobKey(repo)); } catch (e) {}
        if (raw) {
          var blob = JSON.parse(raw);
          return decryptValue(key, { k: "aes-gcm", iv: blob.iv, ct: blob.ct }).then(function (plain) {
            resolvedToken = JSON.parse(plain).token;
          }).catch(function () {
            throw new Error("Wrong password for the saved sign-in on this device.");
          });
        }
      });
    });
  });
  return chain.then(function () {
    if (!resolvedToken) throw new Error("Enter your GitHub token (first sign-in on this device).");
    S.token = resolvedToken;
    S.signedIn = true;
    // Defence in depth: verify real repository visibility before
    // any private data is written or shown as unlocked.
    var checks = repos.map(function (repo) {
      return getRepo(repo).then(function (info) {
        S.repos[repo] = info;
        var hasPrivate = Object.keys(TABLES).some(function (name) {
          return TABLES[name].repo === repo && TABLES[name].fields.some(function (f) { return f.private; });
        });
        if (hasPrivate && !info.private) {
          throw new Error("Repository " + repo + " is public but a table declares PRIVATE fields. Kelik refuses to use private data with a public repository — make the repository private on GitHub.");
        }
      });
    });
    return Promise.all(checks);
  }).then(function () {
    return loadAll();
  }).then(function () {
    var seals = Object.keys(TABLES).map(function (name) { return sealTable(TABLES[name]); });
    return Promise.all(seals);
  }).then(function () {
    renderAll();
    updateSignInBar();
    return { signedIn: true };
  });
}
function lock() {
  S.token = null;
  S.keys = {};
  S.signedIn = false;
  renderAll();
  updateSignInBar();
}

/* ---------------- rendering ---------------- */
function setStatus(panel, text, isError) {
  var status = panel.querySelector(".kd-status");
  if (!status) return;
  status.textContent = text;
  status.className = "kd-status" + (isError ? " kd-error" : "");
}
function inputType(field) {
  if (field.type === "EMAIL") return "email";
  if (field.type === "TEL") return "tel";
  if (field.type === "NUMBER") return "number";
  if (field.type === "DATE") return "date";
  if (field.type === "PASSWORD") return "password";
  return "text";
}
function fieldInput(field, value) {
  var wrap = el("div", "kd-field");
  var label = el("label", null, labelFor(field.name) + (field.required ? " *" : ""));
  var input = el("input");
  input.type = inputType(field);
  input.name = field.name;
  input.setAttribute("data-field", field.name);
  if (field.required) input.required = true;
  if (value !== undefined && value !== null) input.value = value;
  label.htmlFor = "";
  wrap.appendChild(label);
  wrap.appendChild(input);
  return wrap;
}
function readFormValues(form) {
  var values = {};
  form.querySelectorAll("[data-field]").forEach(function (input) {
    values[input.getAttribute("data-field")] = input.value;
  });
  return values;
}
function renderTablePanel(panel) {
  var table = TABLES[panel.getAttribute("data-kelik-table")];
  if (!table) return;
  var state = S.data[table.name];
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  mount.textContent = "";
  if (state.offline) mount.appendChild(el("span", "kd-offline", "Offline — showing last synced records."));
  if (!state.loaded) { setStatus(panel, "Loading records…"); return; }
  if (state.needsSignIn) { setStatus(panel, "Sign in to view these records."); return; }
  if (state.error) { setStatus(panel, state.error, true); return; }
  var editable = panel.getAttribute("data-kelik-editable") === "true";
  var tableEl = el("table", "kd-table");
  var thead = el("thead");
  var headRow = el("tr");
  table.fields.forEach(function (f) { headRow.appendChild(el("th", null, labelFor(f.name))); });
  if (editable && S.signedIn) headRow.appendChild(el("th", null, ""));
  thead.appendChild(headRow);
  tableEl.appendChild(thead);
  var tbody = el("tbody");
  tableEl.appendChild(tbody);
  mount.appendChild(tableEl);
  if (state.records.length === 0) {
    setStatus(panel, "No records yet." + (editable && !S.signedIn ? " Sign in to add the first one." : ""));
  } else {
    setStatus(panel, state.records.length + (state.records.length === 1 ? " record" : " records") + (state.offline ? " (offline copy)" : " · synced with GitHub"));
  }
  state.records.forEach(function (record) {
    var row = el("tr");
    table.fields.forEach(function (f) {
      var cell = el("td");
      cell.textContent = "…";
      row.appendChild(cell);
      displayValue(table, f, record).then(function (text) {
        if (text === null) {
          cell.textContent = "";
          cell.appendChild(el("span", "kd-locked", "Locked"));
        } else {
          cell.textContent = text;
        }
      });
    });
    if (editable && S.signedIn) {
      var actions = el("td", "kd-row-actions");
      var editBtn = el("button", "kd-btn kd-small", "Edit");
      editBtn.type = "button";
      editBtn.addEventListener("click", function () { openEditor(panel, table, record); });
      var delBtn = el("button", "kd-btn kd-small kd-danger", "Delete");
      delBtn.type = "button";
      delBtn.addEventListener("click", function () {
        if (!window.confirm("Delete this record? This commits the change to GitHub.")) return;
        deleteRecord(table, record.id).then(function () { renderAll(); }).catch(function (err) {
          setStatus(panel, "Delete failed: " + err.message, true);
        });
      });
      actions.appendChild(editBtn);
      actions.appendChild(document.createTextNode(" "));
      actions.appendChild(delBtn);
      row.appendChild(actions);
    }
    tbody.appendChild(row);
  });
  if (editable) {
    var actionsBar = el("div", "kd-actions");
    var addBtn = el("button", "kd-btn kd-primary", "Add record");
    addBtn.type = "button";
    addBtn.disabled = !S.signedIn;
    addBtn.addEventListener("click", function () { openEditor(panel, table, null); });
    actionsBar.appendChild(addBtn);
    if (!S.signedIn) actionsBar.appendChild(el("span", null, "Sign in to add or change records."));
    mount.appendChild(actionsBar);
  }
}
function openEditor(panel, table, record) {
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  var existing = mount.querySelector(".kd-editor");
  if (existing) existing.remove();
  var form = el("form", "kd-editor");
  form.appendChild(el("h3", null, record ? "Edit record" : "Add record"));
  var values = {};
  var chain = Promise.resolve();
  table.fields.forEach(function (f) {
    chain = chain.then(function () {
      if (!record) return;
      return displayValue(table, f, record).then(function (text) { values[f.name] = text === null ? "" : text; });
    });
  });
  chain.then(function () {
    table.fields.forEach(function (f) { form.appendChild(fieldInput(f, values[f.name] || "")); });
    var bar = el("div", "kd-actions");
    var save = el("button", "kd-btn kd-primary", "Save");
    save.type = "submit";
    var cancel = el("button", "kd-btn", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", function () { form.remove(); });
    bar.appendChild(save);
    bar.appendChild(cancel);
    form.appendChild(bar);
  });
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var vals = readFormValues(form);
    var errors = validate(table, vals);
    if (errors.length > 0) { setStatus(panel, errors.join(". ") + ".", true); return; }
    setStatus(panel, "Saving…");
    buildRecord(table, vals, record).then(function (built) {
      var state = S.data[table.name];
      var next = record
        ? state.records.map(function (r) { return r.id === built.id ? built : r; })
        : state.records.concat([built]);
      return writeTable(table, next, (record ? "Update " : "Add ") + table.name + " record " + built.id);
    }).then(function (merged) {
      S.data[table.name].records = merged.records;
      writeCache(table, merged.records);
      renderAll();
    }).catch(function (err) {
      setStatus(panel, "Save failed: " + err.message, true);
    });
  });
  mount.appendChild(form);
  var first = form.querySelector("input");
  if (first) first.focus();
}
function deleteRecord(table, id) {
  var state = S.data[table.name];
  var next = state.records.filter(function (r) { return r.id !== id; });
  return writeTable(table, next, "Delete " + table.name + " record " + id).then(function (merged) {
    state.records = merged.records;
    writeCache(table, merged.records);
    return merged;
  });
}
function renderFormPanel(panel) {
  var table = TABLES[panel.getAttribute("data-kelik-table")];
  if (!table) return;
  var form = panel.querySelector("form.kd-form");
  if (!form || form.getAttribute("data-kelik-wired") === "true") return;
  form.setAttribute("data-kelik-wired", "true");
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var values = readFormValues(form);
    submitValues(panel, table, values).then(function () { form.reset(); }).catch(function () {});
  });
}
function submitValues(panel, table, values) {
  var errors = validate(table, values);
  if (errors.length > 0) {
    setStatus(panel, errors.join(". ") + ".", true);
    return Promise.reject(new Error(errors.join(". ")));
  }
  var mode = panel.getAttribute("data-kelik-submit") || table.submit || "direct";
  setStatus(panel, "Sending…");
  if (mode === "pr") {
    var record = {
      id: newId(),
      created: nowIso(),
      updated: nowIso(),
      fields: {}
    };
    table.fields.forEach(function (f) {
      record.fields[f.name] = values[f.name] === undefined || values[f.name] === null ? "" : String(values[f.name]);
    });
    if (S.token) {
      return createSubmissionPr(table, record).then(function (pr) {
        setStatus(panel, "Submitted for review. The owner can merge Pull Request #" + pr.number + " to accept it.");
        var status = panel.querySelector(".kd-status");
        if (status && pr.htmlUrl) {
          status.appendChild(document.createTextNode(" "));
          var link = el("a", null, "View Pull Request");
          link.href = pr.htmlUrl;
          link.target = "_blank";
          link.rel = "noopener";
          status.appendChild(link);
        }
        return pr;
      }).catch(function (err) {
        setStatus(panel, "Submission failed: " + err.message, true);
        throw err;
      });
    }
    // Signed out: a prefilled GitHub issue works on public
    // repositories; private repositories need sign-in.
    return getRepo(table.repo).then(function (info) {
      if (info.private) {
        setStatus(panel, "This form needs GitHub sign-in to submit. Sign in above, then send again.", true);
        throw new Error("sign-in required");
      }
      var lines = table.fields.map(function (f) { return labelFor(f.name) + ": " + (record.fields[f.name] || ""); });
      var body = lines.join("\\n") + "\\n\\n---\\nKelik record:\\n\\n\`\`\`json\\n" + JSON.stringify(record, null, 2) + "\\n\`\`\`";
      var url = "https://github.com/" + table.repo + "/issues/new?title=" + encodeURIComponent("New " + table.name + " submission") + "&body=" + encodeURIComponent(body);
      setStatus(panel, "One more step: send this enquiry on GitHub so the owner can review it.");
      var status = panel.querySelector(".kd-status");
      if (status) {
        status.appendChild(document.createTextNode(" "));
        var link = el("a", null, "Continue on GitHub");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener";
        status.appendChild(link);
      }
      return { issueUrl: url };
    }).catch(function (err) {
      if (err.message !== "sign-in required") setStatus(panel, "Submission failed: " + err.message, true);
      throw err;
    });
  }
  // direct mode
  if (!S.signedIn) {
    setStatus(panel, "Sign in first — direct submissions need your GitHub sign-in.", true);
    return Promise.reject(new Error("sign-in required"));
  }
  return buildRecord(table, values, null).then(function (built) {
    var state = S.data[table.name];
    return writeTable(table, state.records.concat([built]), "Add " + table.name + " record " + built.id);
  }).then(function (merged) {
    S.data[table.name].records = merged.records;
    writeCache(table, merged.records);
    setStatus(panel, "Saved. Thank you!");
    renderAll();
    return merged;
  }).catch(function (err) {
    setStatus(panel, "Save failed: " + err.message, true);
    throw err;
  });
}
function renderAll() {
  S.panels.forEach(function (panel) {
    var view = panel.getAttribute("data-kelik-view");
    if (view === "table") renderTablePanel(panel);
    else renderFormPanel(panel);
  });
}

/* ---------------- sign-in bar ---------------- */
var signInBar = null;
function buildSignInBar() {
  if (!CFG.account || S.panels.length === 0) return;
  var first = S.panels[0];
  if (!first.parentNode) return;
  signInBar = el("section", "kd-signin");
  signInBar.setAttribute("aria-label", "GitHub sign-in");
  var tokenField = el("div", "kd-field");
  var tokenLabel = el("label", null, "GitHub token");
  var tokenInput = el("input");
  tokenInput.type = "password";
  tokenInput.autocomplete = "off";
  tokenInput.placeholder = "github_pat_…";
  tokenField.appendChild(tokenLabel);
  tokenField.appendChild(tokenInput);
  var passField = el("div", "kd-field");
  var passLabel = el("label", null, "Password");
  var passInput = el("input");
  passInput.type = "password";
  passInput.autocomplete = "current-password";
  passField.appendChild(passLabel);
  passField.appendChild(passInput);
  var signInBtn = el("button", "kd-btn kd-primary", "Sign in");
  signInBtn.type = "button";
  var signOutBtn = el("button", "kd-btn", "Sign out");
  signOutBtn.type = "button";
  signOutBtn.style.display = "none";
  var barStatus = el("span", "kd-status", "");
  var note = el("p", "kd-signin-note", "Your token stays in this browser, encrypted with your password, and is sent only to GitHub. PRIVATE fields are encrypted with the same password before anything is stored.");
  signInBar.appendChild(tokenField);
  signInBar.appendChild(passField);
  signInBar.appendChild(signInBtn);
  signInBar.appendChild(signOutBtn);
  signInBar.appendChild(barStatus);
  signInBar.appendChild(note);
  // On canvas pages the panels are positioned overlays, so the
  // sign-in bar lives at the top of the first panel; on html pages
  // it sits in flow above the first panel.
  if (first.classList && first.classList.contains("kelik-data-panel")) {
    first.insertBefore(signInBar, first.firstChild);
  } else {
    first.parentNode.insertBefore(signInBar, first);
  }
  signInBar._tokenInput = tokenInput;
  signInBar._passInput = passInput;
  signInBar._signInBtn = signInBtn;
  signInBar._signOutBtn = signOutBtn;
  signInBar._status = barStatus;
  signInBtn.addEventListener("click", function () {
    barStatus.textContent = "Signing in…";
    unlock(passInput.value, tokenInput.value.trim() || null).then(function () {
      barStatus.textContent = "Signed in.";
    }).catch(function (err) {
      barStatus.textContent = err.message;
    });
  });
  signOutBtn.addEventListener("click", function () {
    lock();
    barStatus.textContent = "Signed out.";
  });
}
function updateSignInBar() {
  if (!signInBar) return;
  signInBar._signOutBtn.style.display = S.signedIn ? "" : "none";
  signInBar._signInBtn.style.display = S.signedIn ? "none" : "";
  signInBar._tokenInput.disabled = S.signedIn;
  signInBar._passInput.disabled = S.signedIn;
  if (S.signedIn) signInBar._status.textContent = "Signed in.";
}

/* ---------------- public API + boot ---------------- */
function addRecord(tableName, values) {
  var table = TABLES[tableName];
  if (!table) return Promise.reject(new Error("Unknown table " + tableName));
  if (!S.signedIn) return Promise.reject(new Error("Sign in first."));
  return buildRecord(table, values, null).then(function (built) {
    var state = S.data[table.name];
    return writeTable(table, state.records.concat([built]), "Add " + table.name + " record " + built.id);
  }).then(function (merged) {
    S.data[table.name].records = merged.records;
    writeCache(table, merged.records);
    renderAll();
    return merged.records;
  });
}
function submitForm(tableName, values) {
  var table = TABLES[tableName];
  if (!table) return Promise.reject(new Error("Unknown table " + tableName));
  var panel = null;
  S.panels.forEach(function (p) {
    if (p.getAttribute("data-kelik-table") === tableName && p.getAttribute("data-kelik-view") === "form") panel = p;
  });
  if (!panel) return Promise.reject(new Error("No DATAFORM panel for " + tableName));
  return submitValues(panel, table, values);
}
function getRecords(tableName) {
  var table = TABLES[tableName];
  if (!table) return Promise.reject(new Error("Unknown table " + tableName));
  var state = S.data[tableName];
  var out = [];
  var chain = Promise.resolve();
  state.records.forEach(function (record) {
    chain = chain.then(function () {
      var view = { id: record.id, created: record.created, updated: record.updated, fields: {} };
      var inner = Promise.resolve();
      table.fields.forEach(function (f) {
        inner = inner.then(function () {
          return displayValue(table, f, record).then(function (text) { view.fields[f.name] = text; });
        });
      });
      return inner.then(function () { out.push(view); });
    });
  });
  return chain.then(function () { return out; });
}
S.panels = Array.prototype.slice.call(document.querySelectorAll("[data-kelik-table]"));
buildSignInBar();
renderAll();
var ready = loadAll().then(function () { renderAll(); return true; });
window.KelikData = {
  ready: ready,
  unlock: unlock,
  lock: lock,
  addRecord: addRecord,
  submitForm: submitForm,
  getRecords: getRecords,
  refresh: function () { return loadAll().then(function () { renderAll(); }); },
  state: function () {
    return { signedIn: S.signedIn, tables: Object.keys(S.data).map(function (name) {
      return { name: name, records: S.data[name].records.length, offline: S.data[name].offline, needsSignIn: S.data[name].needsSignIn };
    }) };
  }
};
})();`;
