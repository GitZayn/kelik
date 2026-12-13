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
 *     password + optional owner seal key. Sign-in is transactional:
 *     the token, repository visibility and the password (stored
 *     verifier or decrypt-probe) are all verified before anything
 *     is stored or unlocked; a wrong password never encrypts new
 *     data. Failed attempts back off exponentially; the session
 *     auto-locks after 15 minutes idle. The token is stored only
 *     in localStorage, encrypted under an HKDF-separated token key
 *     (format v2; v1 blobs migrate on sign-in); it is sent only to
 *     the GitHub API. The seal private key is kept in memory only.
 *   - PRIVATE fields are AES-GCM encrypted in the browser before
 *     any direct write (format v2: PBKDF2-600k, AAD-bound to
 *     repo/table/record/field, padded; v1 values decrypt and are
 *     upgraded on sign-in). Repository visibility is re-checked
 *     before every write, not just at sign-in.
 *   - Records carry a monotonic `rev`; merges order by
 *     (rev, updated, content hash) and surface same-rev conflicts.
 *     Deletes write tombstones. Offline writes queue locally
 *     (already encrypted) and replay through the same merge.
 *   - Repository JSON is sanitized on load (inert ids, schema
 *     fields only, size caps); malformed files fail closed.
 *   - SUBMIT "pr" seals PRIVATE fields to the owner's X25519
 *     public key (schema.json `sealKey`, fetched at submission
 *     time; a compiled-in SEALKEY pin outranks it) with an
 *     ephemeral keypair + HKDF-SHA256 + AES-GCM, so a submission
 *     branch never carries plaintext. When WebCrypto X25519 is
 *     unavailable (feature-detected), anonymous PR submission of
 *     PRIVATE fields is refused with an honest warning — sign-in/
 *     direct mode or a newer browser is required; there is no
 *     plaintext fallback.
 *   - Owner sign-in with the seal key unseals sealed values and
 *     re-encrypts them under the password key, then commits.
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
 *   unlock(password, token, sealKey?) — sealKey is the owner's
 *   base64 seal private key (optional; unseals pending submissions).
 */

import type { PageNode } from "../ast.js";
import { getProp } from "../ast.js";
import {
  extractActions,
  extractApis,
  extractDataSchema,
  extractFunctions,
  extractPayments,
  extractSchedules,
  extractTriggers,
  type ActionSchema,
  type ApiSchema,
  type DataTableSchema,
  type FunctionSchema,
  type PaymentSchema,
  type ScheduleSchema,
  type TriggerSchema,
} from "./schema.js";

export interface DataConfig {
  v: 1;
  account: boolean;
  /** ACCOUNT LOGIN value ("github" | "supabase"), null without ACCOUNT. */
  login: string | null;
  tables: DataTableSchema[];
  actions: ActionSchema[];
  payments: PaymentSchema[];
  /** FUNCTION declarations (spec 3.8) — carried for verify/docs. */
  functions?: FunctionSchema[];
  /** Trigger declarations (spec 3.8). */
  triggers?: TriggerSchema[];
  /** SCHEDULE declarations (spec 3.8). */
  schedules?: ScheduleSchema[];
  /** API declarations (spec 3.8). */
  apis?: ApiSchema[];
}

export function dataConfigFromAst(page: PageNode): DataConfig | null {
  if (
    page.data.length === 0 &&
    page.actions.length === 0 &&
    page.payments.length === 0 &&
    page.functions.length === 0 &&
    page.triggers.length === 0 &&
    page.schedules.length === 0 &&
    page.apis.length === 0
  )
    return null;
  const login = page.account ? getProp(page.account.props, "LOGIN") : undefined;
  const functions = extractFunctions(page);
  const triggers = extractTriggers(page);
  const schedules = extractSchedules(page);
  const apis = extractApis(page);
  return {
    v: 1,
    account: page.account !== null,
    login: typeof login?.value === "string" ? login.value.trim().toLowerCase() : null,
    tables: extractDataSchema(page),
    actions: extractActions(page),
    payments: extractPayments(page),
    ...(functions.length > 0 ? { functions } : {}),
    ...(triggers.length > 0 ? { triggers } : {}),
    ...(schedules.length > 0 ? { schedules } : {}),
    ...(apis.length > 0 ? { apis } : {}),
  };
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
.kd-tools{margin:0 0 10px}
.kd-search input{width:100%;max-width:320px}
.kd-pager{display:flex;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap}
.kd-page-note{font-size:.9em;opacity:.85}
.kd-form select,.kd-editor select{padding:8px 10px;border:1px solid rgba(127,127,127,.5);border-radius:8px;background:transparent;color:inherit;font:inherit}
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
.kd-tools{margin:8px 0}.kd-search input{padding:8px 10px;border:1px solid rgba(127,127,127,.5);border-radius:8px;background:transparent;color:inherit;font:inherit;min-width:min(320px,100%)}
.kd-pager{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0}.kd-page-note{font-size:.9em;opacity:.8}
.kd-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:10px 0}
.kd-stat{border:1px solid rgba(127,127,127,.35);border-radius:10px;padding:12px 14px;background:rgba(127,127,127,.08)}
.kd-stat-label{display:block;font-size:.85em;opacity:.75;margin-bottom:4px}
.kd-stat-value{display:block;font-size:1.5em;font-weight:700;line-height:1.2;overflow-wrap:anywhere}
.kd-editor .kd-field{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}
@media (max-width:640px){.kd-table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch}.kd-table th,.kd-table td{padding:6px 8px;font-size:.92em;white-space:nowrap}.kelik-data{padding:14px}}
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
var API = "https://api.github.com";
/* Test hook only: a KELIK_DATA_API override is honoured solely for
   loopback mocks or api.github.com itself, so page scripts cannot
   redirect the token to another origin. */
(function () {
  var override = typeof window !== "undefined" && window.KELIK_DATA_API;
  if (typeof override !== "string" || override === "") return;
  try {
    var u = new URL(override);
    var loopback = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]" || u.hostname === "::1";
    if (u.origin === "https://api.github.com" || loopback) API = override.replace(/\\/+$/, "");
  } catch (e) {}
})();
var TABLES = {};
(CFG.tables || []).forEach(function (t) {
  if (t && typeof t.name === "string" && typeof t.repo === "string" && /^[A-Za-z0-9_.-]+\\/[A-Za-z0-9_.-]+$/.test(t.repo) && Array.isArray(t.fields)) {
    TABLES[t.name] = t;
  }
});
var S = { token: null, keys: {}, repos: {}, data: {}, panels: [], signedIn: false, sealKeys: {}, sealPriv: {}, x25519: null, passwordOk: {}, readOnly: {}, conflicts: {}, lockTimer: null };
Object.keys(TABLES).forEach(function (name) {
  S.data[name] = { records: [], loaded: false, offline: false, error: null, needsSignIn: false, dropped: 0, queued: 0 };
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
  return v !== null && typeof v === "object" && v.k === "aes-gcm" && (v.v === undefined || v.v === 2) && typeof v.iv === "string" && v.iv.length === 16 && typeof v.ct === "string" && v.ct.length >= 24;
}
function isSealed(v) {
  return v !== null && typeof v === "object" && v.k === "sealed" && (v.v === undefined || v.v === 2) && isValidSealKey(v.epk) && typeof v.iv === "string" && v.iv.length === 16 && typeof v.ct === "string" && v.ct.length >= 24;
}
function isProtected(v) { return isEncrypted(v) || isSealed(v); }
function isMalformedProtected(v) {
  return v !== null && typeof v === "object" && (v.k === "aes-gcm" || v.k === "sealed") && !isProtected(v);
}
function isValidSealKey(text) {
  return typeof text === "string" && /^[A-Za-z0-9+/]{43}=$/.test(text.trim());
}
function splitRepo(repo) {
  var at = repo.indexOf("/");
  return { owner: repo.slice(0, at), name: repo.slice(at + 1) };
}

/* ---------------- crypto ---------------- */
/* Format v1 (legacy, decrypt-only): PBKDF2 210000 → AES-GCM key.
   Format v2: PBKDF2 600000 → HKDF-separated field/token keys,
   AES-GCM with AAD binding repo/table/record/field, padded
   plaintext. Mirrors src/data/crypto.ts exactly. */
function deriveKey(password, repo) {
  var passwordBytes = typeof password === "string" ? new TextEncoder().encode(password) : password;
  return crypto.subtle.importKey("raw", passwordBytes, "PBKDF2", false, ["deriveKey"]).then(function (material) {
    passwordBytes.fill(0);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: new TextEncoder().encode("kelik-data:" + repo), iterations: 210000, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  });
}
function deriveKeys(password, repo) {
  var passwordBytes = new TextEncoder().encode(password);
  return crypto.subtle.importKey("raw", passwordBytes, "PBKDF2", false, ["deriveBits"]).then(function (material) {
    return crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: new TextEncoder().encode("kelik-data:" + repo), iterations: 600000, hash: "SHA-256" },
      material,
      256
    );
  }).then(function (masterBits) {
    return crypto.subtle.importKey("raw", masterBits, "HKDF", false, ["deriveKey"]).then(function (hkdfMaterial) {
      new Uint8Array(masterBits).fill(0);
      return hkdfMaterial;
    });
  }).then(function (hkdfMaterial) {
    function derive(info) {
      return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("kelik-keys:" + repo), info: new TextEncoder().encode(info) },
        hkdfMaterial,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      );
    }
    return Promise.all([derive("kelik-field-v2"), derive("kelik-token-v2")]).then(function (pair) {
      var legacy = null;
      var disposed = false;
      return {
        repo: repo,
        fieldKey: pair[0],
        tokenKey: pair[1],
        legacyKey: function () {
          if (!legacy) {
            if (disposed) return Promise.reject(new Error("data keys disposed (locked)"));
            legacy = deriveKey(passwordBytes, repo);
          }
          return legacy;
        },
        dispose: function () {
          disposed = true;
          passwordBytes.fill(0);
        }
      };
    });
  });
}
function fieldAad(repo, tableName, recordId, fieldName) {
  return new TextEncoder().encode("kelik-v2\\n" + repo + "\\n" + tableName + "\\n" + recordId + "\\n" + fieldName);
}
function padPlaintext(text) {
  var data = new TextEncoder().encode(text);
  var total = Math.max(32, Math.ceil((data.length + 4) / 32) * 32);
  var out = new Uint8Array(total);
  new DataView(out.buffer).setUint32(0, data.length, false);
  out.set(data, 4);
  return out;
}
function unpadPlaintext(bytes) {
  if (bytes.length < 4) throw new Error("padded plaintext too short");
  var len = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false);
  if (len > bytes.length - 4) throw new Error("padded plaintext length out of range");
  return new TextDecoder().decode(bytes.slice(4, 4 + len));
}
function encryptValue(key, text) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, new TextEncoder().encode(text)).then(function (ct) {
    return { k: "aes-gcm", iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
  });
}
function encryptValueV2(keys, table, recordId, fieldName, text) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: fieldAad(table.repo, table.name, recordId, fieldName) }, keys.fieldKey, padPlaintext(text)).then(function (ct) {
    return { k: "aes-gcm", v: 2, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
  });
}
function decryptValue(key, value) {
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(value.iv) }, key, b64ToBytes(value.ct)).then(function (plain) {
    return new TextDecoder().decode(plain);
  });
}
function decryptValueAny(keys, table, recordId, fieldName, value) {
  if (value.v === 2) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(value.iv), additionalData: fieldAad(table.repo, table.name, recordId, fieldName) }, keys.fieldKey, b64ToBytes(value.ct)).then(function (plain) {
      return unpadPlaintext(new Uint8Array(plain));
    });
  }
  return keys.legacyKey().then(function (legacy) { return decryptValue(legacy, value); });
}
function makeVerifier(keys) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode("kelik-verifier\\n" + keys.repo) }, keys.fieldKey, padPlaintext("kelik-verifier-v2")).then(function (ct) {
    return { k: "aes-gcm", v: 2, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
  });
}
function checkVerifier(keys, verifier) {
  if (!verifier || verifier.v !== 2) return Promise.resolve(false);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(verifier.iv), additionalData: new TextEncoder().encode("kelik-verifier\\n" + keys.repo) }, keys.fieldKey, b64ToBytes(verifier.ct)).then(function (plain) {
    return unpadPlaintext(new Uint8Array(plain)) === "kelik-verifier-v2";
  }).catch(function () { return false; });
}
function passwordPolicyError(password) {
  if (typeof password !== "string" || password.length < 10) return "Use a password of at least 10 characters — it protects every PRIVATE field.";
  if (/^(.)\\1+$/.test(password)) return "That password is one repeated character; choose something less guessable.";
  var common = { "password123": 1, "1234567890": 1, "qwerty1234": 1, "letmein123": 1, "admin12345": 1, "iloveyou12": 1, "football12": 1, "sunshine12": 1, "princess12": 1, "welcome123": 1 };
  if (common[password.toLowerCase()]) return "That password is on common-password lists; choose something less guessable.";
  return null;
}

/* Sealed-box crypto (PR submissions): X25519 ephemeral keypair +
   HKDF-SHA256 (salt "kelik-seal:<repo>", info "kelik-sealed-field")
   + AES-GCM-256, mirroring src/data/crypto.ts exactly. */
function x25519Available() {
  if (S.x25519) return S.x25519;
  S.x25519 = crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]).then(function () {
    return true;
  }).catch(function () {
    return false;
  });
  return S.x25519;
}
function importSealPublic(b64) {
  return crypto.subtle.importKey("raw", b64ToBytes(b64.trim()), { name: "X25519" }, false, []);
}
function importSealPrivate(b64) {
  // WebCrypto imports X25519 private keys via PKCS#8; the DER
  // prefix is fixed, the raw 32-byte scalar follows it.
  var prefix = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];
  var raw = b64ToBytes(b64.trim());
  var der = new Uint8Array(prefix.length + raw.length);
  der.set(prefix, 0);
  der.set(raw, prefix.length);
  return crypto.subtle.importKey("pkcs8", der, { name: "X25519" }, false, ["deriveBits"]);
}
function deriveSealPublicB64(privateB64) {
  // X25519(private, base point u=9) is the public key.
  var basePoint = new Uint8Array(32);
  basePoint[0] = 9;
  return importSealPrivate(privateB64).then(function (privateKey) {
    return importSealPublic(bytesToB64(basePoint)).then(function (baseKey) {
      return crypto.subtle.deriveBits({ name: "X25519", public: baseKey }, privateKey, 256);
    });
  }).then(function (bits) {
    return bytesToB64(new Uint8Array(bits));
  });
}
function sealAesKey(shared, repo, v2) {
  return crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]).then(function (material) {
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("kelik-seal:" + repo), info: new TextEncoder().encode(v2 ? "kelik-sealed-field-v2" : "kelik-sealed-field") },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  });
}
function sealValue(sealKeyB64, table, recordId, fieldName, text) {
  return importSealPublic(sealKeyB64).then(function (ownerPublic) {
    return crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]).then(function (ephemeral) {
      return crypto.subtle.deriveBits({ name: "X25519", public: ownerPublic }, ephemeral.privateKey, 256).then(function (shared) {
        return sealAesKey(shared, table.repo, true).then(function (key) {
          var iv = crypto.getRandomValues(new Uint8Array(12));
          return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: fieldAad(table.repo, table.name, recordId, fieldName) }, key, padPlaintext(text)).then(function (ct) {
            return crypto.subtle.exportKey("raw", ephemeral.publicKey).then(function (epk) {
              return { k: "sealed", v: 2, epk: bytesToB64(new Uint8Array(epk)), iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
            });
          });
        });
      });
    });
  });
}
function unsealValue(privateB64, table, recordId, fieldName, value) {
  return importSealPrivate(privateB64).then(function (privateKey) {
    return importSealPublic(value.epk).then(function (ephemeralPublic) {
      return crypto.subtle.deriveBits({ name: "X25519", public: ephemeralPublic }, privateKey, 256);
    });
  }).then(function (shared) {
    return sealAesKey(shared, table.repo, value.v === 2);
  }).then(function (key) {
    var params = value.v === 2
      ? { name: "AES-GCM", iv: b64ToBytes(value.iv), additionalData: fieldAad(table.repo, table.name, recordId, fieldName) }
      : { name: "AES-GCM", iv: b64ToBytes(value.iv) };
    return crypto.subtle.decrypt(params, key, b64ToBytes(value.ct));
  }).then(function (plain) {
    return value.v === 2 ? unpadPlaintext(new Uint8Array(plain)) : new TextDecoder().decode(plain);
  });
}
function fetchSealKey(table) {
  // A SEALKEY pin compiled into the page outranks schema.json: if
  // the published key differs from the pin, sealing is refused
  // (someone with repo write access may have swapped the key).
  var pin = isValidSealKey(table.sealKey) ? table.sealKey.trim() : null;
  if (S.sealKeys[table.repo]) return Promise.resolve(S.sealKeys[table.repo]);
  return getFile(table.repo, "schema.json").then(function (file) {
    var published = null;
    if (file) {
      try {
        var parsed = JSON.parse(file.text);
        if (isValidSealKey(parsed.sealKey)) published = parsed.sealKey.trim();
      } catch (e) {}
    }
    if (pin && published && published !== pin) {
      throw new Error("The seal key published for " + table.repo + " does not match the seal key pinned in this page. Refusing to seal — the owner should check schema.json for tampering.");
    }
    var chosen = pin || published;
    if (chosen) S.sealKeys[table.repo] = chosen;
    return chosen;
  }).catch(function (err) {
    if (err && /does not match the seal key pinned/.test(err.message)) throw err;
    return pin;
  });
}
var SEAL_UNAVAILABLE = "This browser cannot seal private fields (WebCrypto X25519 is unavailable), so this submission was not sent — private details are never sent unsealed. Sign in and submit directly, or use a newer browser.";
function buildSealedRecord(table, values) {
  var needsSeal = table.fields.some(function (f) {
    var v = values[f.name];
    return f.private && v !== undefined && v !== null && String(v) !== "";
  });
  var sealKeyPromise = needsSeal
    ? x25519Available().then(function (ok) {
        if (!ok) throw new Error(SEAL_UNAVAILABLE);
        return fetchSealKey(table);
      }).then(function (sealKey) {
        if (!sealKey) {
          throw new Error("This form cannot accept private fields yet: the database has no published seal key. The owner can add one with kelik db create or kelik db sealkey --regen. Nothing was sent.");
        }
        return sealKey;
      })
    : Promise.resolve(null);
  return sealKeyPromise.then(function (sealKey) {
    var fields = {};
    var chain = Promise.resolve();
    var id = newId();
    table.fields.forEach(function (f) {
      chain = chain.then(function () {
        var text = values[f.name] === undefined || values[f.name] === null ? "" : String(values[f.name]);
        if (f.private && text !== "") {
          return sealValue(sealKey, table, id, f.name, text).then(function (sealed) { fields[f.name] = sealed; });
        }
        fields[f.name] = text;
      });
    });
    return chain.then(function () {
      var ts = nowIso();
      return { id: id, created: ts, updated: ts, rev: 1, fields: fields };
    });
  });
}
function countSealedPending(table, records) {
  var names = table.fields.filter(function (f) { return f.private; }).map(function (f) { return f.name; });
  if (names.length === 0) return 0;
  return records.filter(function (r) {
    return names.some(function (name) { return isSealed(r.fields[name]); });
  }).length;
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
        var remaining = res.headers.get("x-ratelimit-remaining");
        var retryAfter = res.headers.get("retry-after");
        var reset = res.headers.get("x-ratelimit-reset");
        var rateLimited = res.status === 429 || (res.status === 403 && (remaining === "0" || retryAfter !== null));
        var retryAfterSec = null;
        if (retryAfter !== null && /^\\d+$/.test(retryAfter)) retryAfterSec = Number(retryAfter);
        else if (rateLimited && reset !== null && /^\\d+$/.test(reset)) retryAfterSec = Math.max(0, Number(reset) - Math.floor(Date.now() / 1000));
        var err = new Error(rateLimited
          ? "GitHub rate limit reached" + (retryAfterSec !== null ? " — try again in about " + retryAfterSec + "s" : "")
          : "GitHub API " + res.status + (data && data.message ? ": " + data.message : ""));
        err.status = res.status;
        err.rateLimited = rateLimited;
        err.retryAfterSec = retryAfterSec;
        throw err;
      });
    }
    return res.json();
  }, function (networkErr) {
    var err = new Error("Network error — you appear to be offline.");
    err.status = 0;
    err.network = true;
    throw err;
  });
}
function getRepo(repo) {
  var r = splitRepo(repo);
  return api("GET", "/repos/" + r.owner + "/" + r.name).then(function (d) {
    return {
      fullName: d.full_name,
      private: !!d.private,
      defaultBranch: d.default_branch || "main",
      permissions: d.permissions ? { push: d.permissions.push === true, pull: d.permissions.pull === true } : null
    };
  });
}
function getFile(repo, path, ref) {
  var r = splitRepo(repo);
  return api("GET", "/repos/" + r.owner + "/" + r.name + "/contents/" + path + (ref ? "?ref=" + encodeURIComponent(ref) : ""))
    .then(function (d) {
      if (d.encoding !== undefined && d.encoding !== "base64") {
        var tooBig = new Error(path + " is too large for the GitHub Contents API; refusing to treat it as empty");
        tooBig.status = 413;
        throw tooBig;
      }
      if ((!d.content) && (d.size || 0) > 0) {
        var empty = new Error(path + " returned no content but reports " + d.size + " bytes; refusing to treat it as empty");
        empty.status = 413;
        throw empty;
      }
      return { text: b64decodeUtf8(d.content || ""), sha: d.sha };
    })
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
/* Hardened parsing: repository JSON is attacker-controlled in the
   PR flow. Records are sanitized (inert ids, schema fields only,
   scalar-or-ciphertext values, size caps) and malformed files fail
   closed instead of reading as empty. Mirrors schema.ts. */
var RECORD_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
function sanitizeRecord(raw, table) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (typeof raw.id !== "string" || !RECORD_ID_RE.test(raw.id)) return null;
  if (!raw.fields || typeof raw.fields !== "object" || Array.isArray(raw.fields)) return null;
  var known = {};
  table.fields.forEach(function (f) { known[f.name] = f; });
  var fields = {};
  var keys = Object.keys(raw.fields);
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    var field = known[key];
    if (!field) continue;
    var value = raw.fields[key];
    if (value === null || value === undefined) { fields[key] = ""; continue; }
    if (typeof value === "string") { fields[key] = value.slice(0, 10000); continue; }
    if (typeof value === "number" || typeof value === "boolean") { fields[key] = String(value); continue; }
    if (isProtected(value)) {
      if (!field.private) return null;
      fields[key] = value;
      continue;
    }
    return null;
  }
  var rev = typeof raw.rev === "number" && isFinite(raw.rev) && raw.rev >= 0 ? Math.floor(raw.rev) : 0;
  var record = {
    id: raw.id,
    created: typeof raw.created === "string" ? raw.created.slice(0, 40) : "",
    updated: typeof raw.updated === "string" ? raw.updated.slice(0, 40) : "",
    rev: rev,
    fields: raw.deleted === true ? {} : fields
  };
  if (raw.deleted === true) record.deleted = true;
  return record;
}
function parseTableFile(text, table) {
  if (text.length > 4000000) throw new Error("data/" + table.name + ".json is too large; refusing to load it");
  var parsed;
  try { parsed = JSON.parse(text); } catch (e) {
    throw new Error("data/" + table.name + ".json is not valid JSON; refusing to treat it as empty");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("data/" + table.name + ".json is not a Kelik table file");
  if (parsed.kelikData !== undefined && parsed.kelikData !== 1) throw new Error("data/" + table.name + ".json has an unsupported format version");
  var rawRecords = Array.isArray(parsed.records) ? parsed.records : [];
  if (rawRecords.length > 5000) throw new Error("data/" + table.name + ".json holds too many records");
  var records = [];
  var dropped = 0;
  var byId = Object.create(null);
  rawRecords.forEach(function (raw) {
    var record = sanitizeRecord(raw, table);
    if (!record) { dropped += 1; return; }
    if (byId[record.id]) {
      var existing = byId[record.id];
      byId[record.id] = compareRecords(existing, record) >= 0 ? existing : record;
      return;
    }
    byId[record.id] = record;
    records.push(record);
  });
  records = records.map(function (r) { return byId[r.id]; });
  return { kelikData: 1, table: table.name, records: records, dropped: dropped };
}
function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value !== null && typeof value === "object") {
    var keys = Object.keys(value).filter(function (k) { return value[k] !== undefined; }).sort();
    return "{" + keys.map(function (k) { return JSON.stringify(k) + ":" + canonicalJson(value[k]); }).join(",") + "}";
  }
  var s = JSON.stringify(value);
  return s === undefined ? "null" : s;
}
function recordContentHash(record) {
  var canonical = canonicalJson({ created: record.created, deleted: record.deleted === true, fields: record.fields });
  var hash = 0x811c9dc5;
  for (var i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ("0000000" + (hash >>> 0).toString(16)).slice(-8);
}
function compareRecords(a, b) {
  var revA = a.rev || 0;
  var revB = b.rev || 0;
  if (revA !== revB) return revA - revB;
  if (a.updated !== b.updated) return a.updated < b.updated ? -1 : 1;
  var hashA = recordContentHash(a);
  var hashB = recordContentHash(b);
  return hashA === hashB ? 0 : hashA < hashB ? -1 : 1;
}
function mergeRecords(a, b) {
  var byId = Object.create(null);
  var conflicts = [];
  a.concat(b).forEach(function (r) {
    var existing = byId[r.id];
    if (!existing) { byId[r.id] = r; return; }
    var cmp = compareRecords(existing, r);
    if (cmp === 0) return;
    var kept = cmp > 0 ? existing : r;
    var droppedRec = cmp > 0 ? r : existing;
    if ((kept.rev || 0) === (droppedRec.rev || 0) && recordContentHash(kept) !== recordContentHash(droppedRec)) {
      conflicts.push({ id: r.id, kept: kept, dropped: droppedRec });
    }
    byId[r.id] = kept;
  });
  var records = Object.keys(byId).map(function (k) { return byId[k]; }).sort(function (x, y) {
    if (x.created !== y.created) return x.created < y.created ? -1 : 1;
    return x.id < y.id ? -1 : x.id > y.id ? 1 : 0;
  });
  records._conflicts = conflicts;
  return records;
}
function assertWriteAllowed(table) {
  var hasPrivate = table.fields.some(function (f) { return f.private; });
  if (!hasPrivate) return Promise.resolve();
  return getRepo(table.repo).then(function (info) {
    S.repos[table.repo] = info;
    if (!info.private) {
      throw new Error("Repository " + table.repo + " is public but table \\"" + table.name + "\\" declares PRIVATE fields. Refusing to write — make the repository private on GitHub.");
    }
    if (info.permissions && info.permissions.push === false) {
      S.readOnly[table.repo] = true;
      throw new Error("Your GitHub token has read-only access to " + table.repo + ", so changes cannot be saved.");
    }
  });
}
function writeTable(table, records, message) {
  var path = "data/" + table.name + ".json";
  var pending = records;
  function attempt(n) {
    return getFile(table.repo, path).then(function (current) {
      var base = current ? parseTableFile(current.text, table).records : [];
      var mergedRecords = mergeRecords(base, pending);
      var conflicts = mergedRecords._conflicts || [];
      var merged = { kelikData: 1, table: table.name, records: mergedRecords };
      return putFile(table.repo, path, JSON.stringify(merged, null, 2) + "\\n", message, current && current.sha).then(function () {
        merged._conflicts = conflicts;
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
  return assertWriteAllowed(table).then(function () { return attempt(0); });
}
function createSubmissionPr(table, record) {
  var r = splitRepo(table.repo);
  return getRepo(table.repo).then(function (repo) {
    if (!repo.private && table.fields.some(function (f) { return f.private; })) {
      throw new Error("Repository " + table.repo + " is public but table \\"" + table.name + "\\" declares PRIVATE fields. Refusing to open a submission branch — make the repository private on GitHub.");
    }
    var base = repo.defaultBranch;
    var branch = "kelik-submit/" + table.name + "-" + record.id;
    return api("GET", "/repos/" + r.owner + "/" + r.name + "/git/ref/heads/" + base).then(function (ref) {
      return api("POST", "/repos/" + r.owner + "/" + r.name + "/git/refs", { ref: "refs/heads/" + branch, sha: ref.object.sha }).catch(function (err) {
        if (err.status !== 422) throw err;
      });
    }).then(function () {
      var path = "data/" + table.name + ".json";
      return getFile(table.repo, path, branch).then(function (current) {
        var baseRecords = current ? parseTableFile(current.text, table).records : [];
        var collision = null;
        baseRecords.forEach(function (r) { if (r.id === record.id) collision = r; });
        if (collision && (collision.deleted || recordContentHash(collision) !== recordContentHash(record) || (collision.rev || 0) !== (record.rev || 0))) {
          throw new Error("Refusing to submit: record id " + record.id + " already exists in " + table.name + " with different content. Submissions must use a fresh id.");
        }
        var merged = { kelikData: 1, table: table.name, records: mergeRecords(baseRecords, [record]) };
        return putFile(table.repo, path, JSON.stringify(merged, null, 2) + "\\n", "Add " + table.name + " record " + record.id, current && current.sha, branch);
      });
    }).then(function () {
      return api("POST", "/repos/" + r.owner + "/" + r.name + "/pulls", {
        title: "New " + table.name + " submission",
        body: "A visitor submitted a new \\"" + table.name + "\\" record through the Kelik form.\\n\\nMerge this Pull Request to accept it; close it to reject. PRIVATE fields are sealed to the owner's seal key (X25519) — this branch carries only ciphertext. They become readable when the owner signs in with the seal key or runs kelik db unseal.",
        head: branch,
        base: base
      }).catch(function (err) {
        if (err.status !== 422) throw err;
        return api("GET", "/repos/" + r.owner + "/" + r.name + "/pulls?head=" + encodeURIComponent(r.owner + ":" + branch) + "&state=open").then(function (list) {
          if (Array.isArray(list) && list[0]) return list[0];
          throw err;
        });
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
    if (!Array.isArray(parsed.records)) return null;
    var records = [];
    parsed.records.forEach(function (r) {
      var clean = sanitizeRecord(r, table);
      if (clean) records.push(clean);
    });
    return records;
  } catch (e) { return null; }
}
function writeCache(table, records) {
  try { localStorage.setItem(cacheKey(table), JSON.stringify({ syncedAt: nowIso(), records: records })); } catch (e) {}
}
function clearPrivateCaches() {
  Object.keys(TABLES).forEach(function (name) {
    var table = TABLES[name];
    if (table.fields.some(function (f) { return f.private; })) {
      try { localStorage.removeItem(cacheKey(table)); } catch (e) {}
    }
  });
}
/* Offline write queue: built records (PRIVATE values already
   encrypted) and tombstones waiting for connectivity. Replayed
   through the normal merge on the next successful load. */
function queueKey(table) { return "kelik-data-queue:" + table.repo + ":" + table.name; }
function readQueue(table) {
  try {
    var raw = localStorage.getItem(queueKey(table));
    if (!raw) return [];
    var parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    var out = [];
    parsed.forEach(function (r) {
      var clean = sanitizeRecord(r, table);
      if (clean) out.push(clean);
    });
    return out;
  } catch (e) { return []; }
}
function writeQueue(table, records) {
  try {
    if (records.length === 0) localStorage.removeItem(queueKey(table));
    else localStorage.setItem(queueKey(table), JSON.stringify(records.slice(0, 100)));
  } catch (e) {}
  S.data[table.name].queued = records.length;
}
function enqueueRecords(table, records) {
  var merged = mergeRecords(readQueue(table), records);
  writeQueue(table, merged);
  var state = S.data[table.name];
  state.records = mergeRecords(state.records, records);
  writeCache(table, state.records);
}
function replayQueue(table) {
  var queued = readQueue(table);
  S.data[table.name].queued = queued.length;
  if (queued.length === 0 || !S.signedIn) return Promise.resolve();
  return writeTable(table, queued, "Sync queued " + table.name + " changes").then(function (merged) {
    noteConflicts(table, merged);
    writeQueue(table, []);
    S.data[table.name].records = merged.records;
    writeCache(table, merged.records);
  }).catch(function () {
    /* still offline or refused: keep the queue for the next try */
  });
}
function loadTable(table) {
  var state = S.data[table.name];
  return getFile(table.repo, "data/" + table.name + ".json").then(function (file) {
    var parsed = file ? parseTableFile(file.text, table) : { records: [], dropped: 0 };
    state.records = mergeRecords(parsed.records, readQueue(table));
    state.dropped = parsed.dropped || 0;
    state.loaded = true;
    state.offline = false;
    state.error = null;
    state.needsSignIn = false;
    writeCache(table, state.records);
    return replayQueue(table).then(function () { return state; });
  }).catch(function (err) {
    var cached = readCache(table);
    state.loaded = true;
    state.dropped = 0;
    if (err.rateLimited) {
      state.records = cached || [];
      state.offline = !!cached;
      state.needsSignIn = false;
      state.error = err.message + (cached ? " Showing the last synced copy." : "");
    } else if (cached) {
      state.records = mergeRecords(cached, readQueue(table));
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
    if (f.type === "NUMBER" && !/^[+-]?(\\d+(\\.\\d+)?|\\.\\d+)([eE][+-]?\\d+)?$/.test(text)) errors.push(labelFor(f.name) + " must be a number");
    if (f.type === "DATE" && !/^\\d{4}-\\d{2}-\\d{2}$/.test(text)) errors.push(labelFor(f.name) + " must be a date (YYYY-MM-DD)");
    if (f.type === "TEL" && !/^\\+?[0-9][0-9\\s().-]{5,19}$/.test(text)) errors.push(labelFor(f.name) + " must be a phone number");
    if (f.type === "MONEY" && !/^[£$€]?\\d+(\\.\\d{1,2})?$/.test(text)) errors.push(labelFor(f.name) + " must be an amount like 4.50");
    if (f.type === "BOOL" && !/^(true|false)$/i.test(text)) errors.push(labelFor(f.name) + " must be true or false");
    if ((f.type === "CHOICE" || f.type === "ENUM") && f.choices && f.choices.length > 0 && f.choices.indexOf(text) < 0) errors.push(labelFor(f.name) + " must be one of: " + f.choices.join(", "));
    if (f.type === "URL" && (/\\s/.test(text) || (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:\\/\\//i.test(text)))) errors.push(labelFor(f.name) + " must be a URL or path without spaces");
    if (f.type === "IMAGE" && (/\\s/.test(text) || !/\\.(png|jpe?g|gif|webp|svg|avif)([?#]|$)/i.test(text))) errors.push(labelFor(f.name) + " must be an image URL or path (.png, .jpg, .jpeg, .gif, .webp, .svg, .avif)");
    if (f.relation && !relatedRecord(f.relation, text)) errors.push(labelFor(f.name) + " must choose an existing " + f.relation + " record");
  });
  return errors;
}
function buildRecord(table, values, existing) {
  var keys = S.keys[table.repo];
  var id = existing ? existing.id : newId();
  var fields = {};
  var chain = Promise.resolve();
  table.fields.forEach(function (f) {
    chain = chain.then(function () {
      var text = values[f.name] === undefined || values[f.name] === null ? "" : String(values[f.name]);
      if (f.private && text !== "") {
        if (!keys) throw new Error("Sign in with your password before saving private fields.");
        if (!S.passwordOk[table.repo]) throw new Error("This password does not open the existing private data, so saving is blocked. Sign in with the correct password.");
        return encryptValueV2(keys, table, id, f.name, text).then(function (enc) { fields[f.name] = enc; });
      }
      fields[f.name] = text;
    });
  });
  return chain.then(function () {
    var ts = nowIso();
    return {
      id: id,
      created: existing ? existing.created : ts,
      updated: ts,
      rev: (existing && existing.rev ? existing.rev : 0) + 1,
      fields: fields
    };
  });
}
function displayValue(table, field, record) {
  var value = record.fields[field.name];
  if (value === undefined || value === null || value === "") return Promise.resolve("");
  if (isEncrypted(value)) {
    var keys = S.keys[table.repo];
    if (!keys) return Promise.resolve(null);
    return decryptValueAny(keys, table, record.id, field.name, value).catch(function () { return null; });
  }
  if (isSealed(value)) {
    // Sealed PR submission: readable only with the owner's seal
    // private key (normally unsealed + re-encrypted at sign-in;
    // this covers display when that commit has not happened yet).
    var sealPriv = S.sealPriv[table.repo];
    if (!sealPriv) return Promise.resolve(null);
    return unsealValue(sealPriv, table, record.id, field.name, value).catch(function () { return null; });
  }
  if (isMalformedProtected(value)) return Promise.resolve(null);
  if (field.private) {
    // Legacy plaintext PRIVATE value (pre-sealing data): show it
    // only when the sign-in password has been verified.
    return Promise.resolve(S.passwordOk[table.repo] ? String(value) : null);
  }
  return Promise.resolve(String(value));
}
function sealTable(table) {
  var keys = S.keys[table.repo];
  if (!keys || !S.token || !S.passwordOk[table.repo]) return Promise.resolve({ changed: false, sealedPending: 0 });
  var state = S.data[table.name];
  var sealPriv = S.sealPriv[table.repo];
  var changed = false;
  var failed = false;
  var chain = Promise.resolve();
  var converted = state.records.map(function (r) {
    var copy = { id: r.id, created: r.created, updated: r.updated, rev: r.rev || 0, fields: Object.assign({}, r.fields) };
    if (r.deleted) copy.deleted = true;
    return copy;
  });
  converted.forEach(function (record) {
    if (record.deleted) return;
    table.fields.forEach(function (f) {
      if (!f.private) return;
      var v = record.fields[f.name];
      if (v === undefined || v === "") return;
      if (isMalformedProtected(v)) { failed = true; return; }
      if (isSealed(v)) {
        if (!sealPriv) return;
        chain = chain.then(function () {
          return unsealValue(sealPriv, table, record.id, f.name, v).then(function (plain) {
            return encryptValueV2(keys, table, record.id, f.name, plain);
          }).then(function (enc) {
            record.fields[f.name] = enc;
            record.updated = nowIso();
            record.rev = (record.rev || 0) + 1;
            changed = true;
          }).catch(function () {
            // Wrong seal key or tampered value: fail closed — the
            // sealed value stays untouched and nothing is written
            // for this table.
            failed = true;
          });
        });
      } else if (isEncrypted(v) && v.v !== 2) {
        // Legacy v1 ciphertext: upgrade to v2 (AAD + 600k keys).
        chain = chain.then(function () {
          return decryptValueAny(keys, table, record.id, f.name, v).then(function (plain) {
            return encryptValueV2(keys, table, record.id, f.name, plain);
          }).then(function (enc) {
            record.fields[f.name] = enc;
            record.updated = nowIso();
            record.rev = (record.rev || 0) + 1;
            changed = true;
          }).catch(function () { failed = true; });
        });
      } else if (!isEncrypted(v) && typeof v === "string") {
        // Legacy plaintext PRIVATE value: encrypt it now.
        chain = chain.then(function () {
          return encryptValueV2(keys, table, record.id, f.name, v).then(function (enc) {
            record.fields[f.name] = enc;
            record.updated = nowIso();
            record.rev = (record.rev || 0) + 1;
            changed = true;
          });
        });
      }
    });
  });
  return chain.then(function () {
    if (failed || !changed) {
      return { changed: false, sealedPending: countSealedPending(table, state.records), failed: failed };
    }
    return writeTable(table, converted, "Unseal private fields in " + table.name).then(function (merged) {
      noteConflicts(table, merged);
      state.records = merged.records;
      writeCache(table, state.records);
      return { changed: true, sealedPending: countSealedPending(table, state.records), failed: false };
    }).catch(function (err) {
      if (err.network) {
        enqueueRecords(table, converted);
        return { changed: false, sealedPending: countSealedPending(table, state.records), failed: false, queued: true };
      }
      throw err;
    });
  });
}

/* ---------------- sign-in ---------------- */
function tokenBlobKey(repo) { return "kelik-data-token:" + repo; }
function lockoutKey(repo) { return "kelik-data-lockout:" + repo; }
function readLockout(repo) {
  try {
    var raw = localStorage.getItem(lockoutKey(repo));
    if (!raw) return { fails: 0, until: 0 };
    var parsed = JSON.parse(raw);
    return { fails: parsed.fails || 0, until: parsed.until || 0 };
  } catch (e) { return { fails: 0, until: 0 }; }
}
function recordUnlockFailure(repo) {
  var state = readLockout(repo);
  state.fails += 1;
  if (state.fails >= 3) {
    var delaySec = Math.min(Math.pow(2, state.fails - 3), 30);
    state.until = Date.now() + delaySec * 1000;
  }
  try { localStorage.setItem(lockoutKey(repo), JSON.stringify(state)); } catch (e) {}
  return state;
}
function clearLockout(repo) {
  try { localStorage.removeItem(lockoutKey(repo)); } catch (e) {}
}
function storeTokenBlob(keys, token) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode("kelik-token-v2\\n" + keys.repo) }, keys.tokenKey, padPlaintext(JSON.stringify({ token: token }))).then(function (ct) {
    try { localStorage.setItem(tokenBlobKey(keys.repo), JSON.stringify({ v: 2, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) })); } catch (e) {}
  });
}
function readTokenBlob(keys) {
  var raw = null;
  try { raw = localStorage.getItem(tokenBlobKey(keys.repo)); } catch (e) {}
  if (!raw) return Promise.resolve(null);
  var blob;
  try { blob = JSON.parse(raw); } catch (e) { return Promise.reject(new Error("Saved sign-in on this device is damaged. Enter your GitHub token again.")); }
  if (blob.v === 2) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(blob.iv), additionalData: new TextEncoder().encode("kelik-token-v2\\n" + keys.repo) }, keys.tokenKey, b64ToBytes(blob.ct)).then(function (plain) {
      return JSON.parse(unpadPlaintext(new Uint8Array(plain))).token;
    }).catch(function () {
      throw new Error("Wrong password for the saved sign-in on this device.");
    });
  }
  // Legacy v1 blob: decrypt with the v1 key; the caller migrates
  // it to v2 after the sign-in is fully verified.
  return keys.legacyKey().then(function (legacy) {
    return decryptValue(legacy, { k: "aes-gcm", iv: blob.iv, ct: blob.ct });
  }).then(function (plain) {
    return JSON.parse(plain).token;
  }).catch(function () {
    throw new Error("Wrong password for the saved sign-in on this device.");
  });
}
function fetchSchema(repo) {
  return getFile(repo, "schema.json").then(function (file) {
    if (!file) return { text: null, sha: null, verifier: null };
    var verifier = null;
    try {
      var parsed = JSON.parse(file.text);
      if (parsed && isEncrypted(parsed.verifier)) verifier = parsed.verifier;
    } catch (e) {}
    return { text: file.text, sha: file.sha, verifier: verifier };
  });
  // No catch-all: a failed schema fetch must not read as "no
  // verifier", or a wrong password would verify as "unknown",
  // overwrite the saved token blob and encrypt new PRIVATE data
  // under the wrong key. getFile already maps 404 to null.
}
/* Prove the password opens this repo's private data: the stored
   verifier when present, else a decrypt-probe of an existing
   ciphertext. Resolves true/false; "unknown" when there is
   nothing to probe (fresh database — this password defines it). */
function verifyPassword(repo, keys, verifier) {
  if (verifier) return checkVerifier(keys, verifier);
  var probe = null;
  Object.keys(TABLES).forEach(function (name) {
    var table = TABLES[name];
    if (table.repo !== repo || probe) return;
    S.data[name].records.forEach(function (record) {
      if (probe || record.deleted) return;
      table.fields.forEach(function (f) {
        if (!probe && f.private && isEncrypted(record.fields[f.name])) {
          probe = { table: table, record: record, field: f.name, value: record.fields[f.name] };
        }
      });
    });
  });
  if (!probe) {
    // "Unknown" is only safe when the tables really loaded and
    // hold no ciphertext (fresh database). A load error with no
    // cache also yields zero records — that must fail closed.
    var loadFailed = Object.keys(TABLES).some(function (name) {
      return TABLES[name].repo === repo && S.data[name].error;
    });
    if (loadFailed) {
      return Promise.reject(new Error("Could not load the private data in " + repo + " to verify the password. Nothing was changed — check the connection and sign in again."));
    }
    return Promise.resolve("unknown");
  }
  return decryptValueAny(keys, probe.table, probe.record.id, probe.field, probe.value).then(function () {
    return true;
  }).catch(function () { return false; });
}
function ensureVerifier(repo, keys) {
  return fetchSchema(repo).then(function (schema) {
    if (schema.verifier || schema.text === null) return null;
    return makeVerifier(keys).then(function (verifier) {
      var parsed;
      try { parsed = JSON.parse(schema.text); } catch (e) { return null; }
      parsed.verifier = verifier;
      return putFile(repo, "schema.json", JSON.stringify(parsed, null, 2) + "\\n", "Add Kelik Data password verifier", schema.sha).catch(function () { return null; });
    });
  }).catch(function () { return null; });
}
function unlock(password, token, sealKey) {
  var repos = [];
  Object.keys(TABLES).forEach(function (name) {
    if (repos.indexOf(TABLES[name].repo) === -1) repos.push(TABLES[name].repo);
  });
  if (typeof password !== "string" || password === "") return Promise.reject(new Error("Enter your password."));
  var staged = { keys: {}, token: token || null, repos: {}, passwordOk: {}, weakPassword: false, sealPriv: {} };
  var chain = Promise.resolve();
  repos.forEach(function (repo) {
    chain = chain.then(function () {
      var lockout = readLockout(repo);
      if (lockout.until > Date.now()) {
        var waitSec = Math.ceil((lockout.until - Date.now()) / 1000);
        throw new Error("Too many failed sign-in attempts. Wait about " + waitSec + "s and try again.");
      }
      return deriveKeys(password, repo).then(function (keys) {
        staged.keys[repo] = keys;
        if (staged.token) return null;
        return readTokenBlob(keys).then(function (saved) {
          if (saved) staged.token = saved;
        });
      });
    });
  });
  return chain.then(function () {
    if (!staged.token) throw new Error("Enter your GitHub token (first sign-in on this device).");
    // Password policy gates NEW saved sign-ins; a legacy saved
    // sign-in with a weak password still opens (with a warning)
    // rather than locking the owner out of their own data.
    var policyError = passwordPolicyError(password);
    var hasSaved = repos.some(function (repo) {
      try { return !!localStorage.getItem(tokenBlobKey(repo)); } catch (e) { return false; }
    });
    if (policyError && !hasSaved) throw new Error(policyError);
    if (policyError) staged.weakPassword = true;
    S.token = staged.token;
    var checks = repos.map(function (repo) {
      return getRepo(repo).then(function (info) {
        staged.repos[repo] = info;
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
    var verifications = repos.map(function (repo) {
      return fetchSchema(repo).then(function (schema) {
        return verifyPassword(repo, staged.keys[repo], schema.verifier).then(function (result) {
          if (result === false) {
            throw new Error("This password does not open the private data in " + repo + ". Nothing was changed — check the password and sign in again.");
          }
          staged.passwordOk[repo] = true;
        });
      });
    });
    return Promise.all(verifications);
  }).then(function () {
    // Verify the seal key BEFORE committing anything: a wrong
    // seal key must leave no session and no overwritten token
    // blob behind (sign-in is transactional).
    var provided = typeof sealKey === "string" ? sealKey.trim() : "";
    if (provided === "") return null;
    if (!isValidSealKey(provided)) {
      throw new Error("Seal key must be base64 encoding 32 bytes (see kelik db sealkey --export).");
    }
    return x25519Available().then(function (ok) {
      if (!ok) {
        throw new Error("This browser cannot unseal submissions (WebCrypto X25519 is unavailable). Use kelik db unseal or a newer browser.");
      }
      return deriveSealPublicB64(provided);
    }).then(function (derivedPublic) {
      var checks = repos.map(function (repo) {
        var table = null;
        Object.keys(TABLES).forEach(function (name) { if (TABLES[name].repo === repo) table = TABLES[name]; });
        return fetchSealKey(table).then(function (published) {
          if (published && published !== derivedPublic) {
            throw new Error("Seal key does not match the seal key published for " + repo + ". Nothing was unsealed.");
          }
          return repo;
        });
      });
      return Promise.all(checks).then(function (verified) {
        verified.forEach(function (repo) { staged.sealPriv[repo] = provided; });
      });
    });
  }).then(function () {
    // Everything verified: commit the staged sign-in.
    S.keys = staged.keys;
    S.repos = staged.repos;
    S.passwordOk = staged.passwordOk;
    S.sealPriv = staged.sealPriv;
    repos.forEach(function (repo) {
      clearLockout(repo);
      var info = staged.repos[repo];
      S.readOnly[repo] = !!(info && info.permissions && info.permissions.push === false);
    });
    S.signedIn = true;
    var stores = repos.map(function (repo) { return storeTokenBlob(staged.keys[repo], staged.token); });
    return Promise.all(stores);
  }).then(function () {
    var replays = Object.keys(TABLES).map(function (name) { return replayQueue(TABLES[name]); });
    return Promise.all(replays);
  }).then(function () {
    var seals = Object.keys(TABLES).map(function (name) { return sealTable(TABLES[name]); });
    return Promise.all(seals);
  }).then(function (results) {
    var sealedPending = 0;
    var unsealFailed = false;
    results.forEach(function (r) {
      sealedPending += r.sealedPending || 0;
      if (r.failed) unsealFailed = true;
    });
    var verifiers = repos.map(function (repo) { return ensureVerifier(repo, S.keys[repo]); });
    return Promise.all(verifiers).then(function () {
      armAutoLock();
      renderAll();
      updateSignInBar();
      if (signInBar) {
        if (unsealFailed) {
          signInBar._status.textContent = "Signed in. Some sealed submissions could not be opened (wrong seal key or damaged data) and were left untouched.";
        } else if (sealedPending > 0) {
          signInBar._status.textContent = "Signed in. " + sealedPending + " sealed submission(s) are waiting for the owner seal key (sign in with it, or run kelik db unseal).";
        } else if (staged.weakPassword) {
          signInBar._status.textContent = "Signed in. This password is weak by current policy — change it with kelik db rotate-password.";
        }
      }
      return { signedIn: true, sealedPending: sealedPending, unsealFailed: unsealFailed, weakPassword: staged.weakPassword };
    });
  }).catch(function (err) {
    // Failed sign-in: count credential failures toward the backoff
    // (network/rate-limit failures are not the user's fault) and
    // leave no partial session behind.
    if (!err.network && !err.rateLimited) {
      repos.forEach(function (repo) { recordUnlockFailure(repo); });
    }
    Object.keys(staged.keys).forEach(function (repo) { if (staged.keys[repo].dispose) staged.keys[repo].dispose(); });
    S.token = null;
    S.keys = {};
    S.passwordOk = {};
    S.sealPriv = {};
    S.signedIn = false;
    throw err;
  });
}
var AUTO_LOCK_MS = 15 * 60 * 1000;
function armAutoLock() {
  if (S.lockTimer) clearTimeout(S.lockTimer);
  if (!S.signedIn) return;
  S.lockTimer = setTimeout(function () {
    lock();
    if (signInBar) signInBar._status.textContent = "Signed out automatically after 15 minutes idle.";
  }, AUTO_LOCK_MS);
}
function lock() {
  Object.keys(S.keys).forEach(function (repo) { if (S.keys[repo].dispose) S.keys[repo].dispose(); });
  S.token = null;
  S.keys = {};
  S.sealPriv = {};
  S.passwordOk = {};
  S.signedIn = false;
  if (S.lockTimer) { clearTimeout(S.lockTimer); S.lockTimer = null; }
  clearPrivateCaches();
  renderAll();
  updateSignInBar();
}
function forgetSavedSignIn() {
  Object.keys(TABLES).forEach(function (name) {
    var repo = TABLES[name].repo;
    try { localStorage.removeItem(tokenBlobKey(repo)); } catch (e) {}
    clearLockout(repo);
  });
  lock();
}
function changePassword(oldPassword, newPassword) {
  if (!S.signedIn) return Promise.reject(new Error("Sign in first."));
  var policyError = passwordPolicyError(newPassword);
  if (policyError) return Promise.reject(new Error(policyError));
  var repos = Object.keys(S.keys);
  var chain = Promise.resolve();
  repos.forEach(function (repo) {
    chain = chain.then(function () {
      return deriveKeys(oldPassword, repo).then(function (oldKeys) {
        return fetchSchema(repo).then(function (schema) {
          return verifyPassword(repo, oldKeys, schema.verifier).then(function (ok) {
            if (ok === false) throw new Error("The current password does not open the private data in " + repo + ".");
            return deriveKeys(newPassword, repo);
          }).then(function (newKeys) {
            var tables = Object.keys(TABLES).filter(function (name) { return TABLES[name].repo === repo; });
            var tableChain = Promise.resolve();
            tables.forEach(function (name) {
              tableChain = tableChain.then(function () {
                var table = TABLES[name];
                var state = S.data[name];
                var converted = [];
                var recChain = Promise.resolve();
                state.records.forEach(function (record) {
                  recChain = recChain.then(function () {
                    if (record.deleted) { converted.push(record); return; }
                    var fields = Object.assign({}, record.fields);
                    var changed = false;
                    var fieldChain = Promise.resolve();
                    table.fields.forEach(function (f) {
                      if (!f.private) return;
                      var v = fields[f.name];
                      if (v === undefined || v === "" || isSealed(v)) return;
                      fieldChain = fieldChain.then(function () {
                        if (isEncrypted(v)) {
                          return decryptValueAny(oldKeys, table, record.id, f.name, v).then(function (plain) {
                            return encryptValueV2(newKeys, table, record.id, f.name, plain);
                          }).then(function (enc) { fields[f.name] = enc; changed = true; });
                        }
                        if (typeof v === "string") {
                          return encryptValueV2(newKeys, table, record.id, f.name, v).then(function (enc) { fields[f.name] = enc; changed = true; });
                        }
                        throw new Error("PRIVATE field \\"" + f.name + "\\" of record " + record.id + " is damaged; password change aborted, nothing was written.");
                      });
                    });
                    return fieldChain.then(function () {
                      // Only records actually re-encrypted get a
                      // rev bump; bumping sealed/unchanged records
                      // manufactures merge conflicts with other
                      // devices for no content change.
                      converted.push(changed
                        ? { id: record.id, created: record.created, updated: nowIso(), rev: (record.rev || 0) + 1, fields: fields }
                        : record);
                    });
                  });
                });
                return recChain.then(function () {
                  return writeTable(table, converted, "Rotate data password in " + table.name).then(function (merged) {
                    state.records = merged.records;
                    writeCache(table, merged.records);
                  });
                });
              });
            });
            return tableChain.then(function () {
              if (S.keys[repo] && S.keys[repo].dispose) S.keys[repo].dispose();
              if (oldKeys.dispose) oldKeys.dispose();
              S.keys[repo] = newKeys;
              return storeTokenBlob(newKeys, S.token).then(function () {
                // Tables already carry the new password; the
                // verifier must land too or the next sign-in
                // rejects the new password. Retry once on a
                // SHA conflict with a fresh schema read.
                function writeVerifier(attempt) {
                  return fetchSchema(repo).then(function (fresh) {
                    if (fresh.text === null) return null;
                    return makeVerifier(newKeys).then(function (verifier) {
                      var parsed = JSON.parse(fresh.text);
                      parsed.verifier = verifier;
                      return putFile(repo, "schema.json", JSON.stringify(parsed, null, 2) + "\\n", "Rotate Kelik Data password verifier", fresh.sha);
                    });
                  }).catch(function (err) {
                    if (attempt < 1 && (err.status === 409 || err.status === 422)) return writeVerifier(attempt + 1);
                    throw new Error("Records were re-encrypted with the new password, but the password verifier could not be updated (" + err.message + "). Sign in with the new password and run kelik db rotate-password again to finish.");
                  });
                }
                return writeVerifier(0);
              });
            });
          });
        });
      });
    });
  });
  return chain.then(function () {
    renderAll();
    return { changed: true };
  });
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
  var input;
  if (field.relation) {
    /* Relation picker (spec 3.8): options are the related
       table's records, labelled by their first text field. */
    input = el("select");
    input.setAttribute("data-kelik-relation", field.relation);
    var placeholder = el("option", null, "Choose…");
    placeholder.value = "";
    input.appendChild(placeholder);
    var relTable = TABLES[field.relation];
    var relState = relTable ? S.data[field.relation] : null;
    if (relTable && relState && relState.records) {
      var labelField = relationLabelFieldOf(relTable);
      relState.records.filter(function (r) { return !r.deleted; }).forEach(function (relRecord) {
        var opt = el("option", null, String(relRecord.id).slice(0, 8));
        opt.value = relRecord.id;
        if (String(value) === String(relRecord.id)) opt.selected = true;
        input.appendChild(opt);
        if (labelField) {
          displayValue(relTable, labelField, relRecord).then(function (text) {
            if (text) opt.textContent = text;
          });
        }
      });
    }
  } else {
    input = el("input");
    input.type = inputType(field);
    if (value !== undefined && value !== null) input.value = value;
  }
  input.name = field.name;
  input.setAttribute("data-field", field.name);
  if (field.required) input.required = true;
  label.htmlFor = "";
  wrap.appendChild(label);
  wrap.appendChild(input);
  return wrap;
}
function relationLabelFieldOf(table) {
  var label = table.fields.filter(function (f) { return ["TEXT", "EMAIL", "TEL"].indexOf(f.type) >= 0; })[0];
  return label || null;
}
function relatedRecord(relName, id) {
  var relState = S.data[relName];
  if (!relState || !relState.records) return null;
  for (var i = 0; i < relState.records.length; i++) {
    if (String(relState.records[i].id) === String(id) && !relState.records[i].deleted) return relState.records[i];
  }
  return null;
}
/* View query (spec 3.8) on the GitHub backend: FILTER, SEARCH,
   SORT and PAGE apply client-side over the loaded records (the
   whole table is already in memory — that is the GitHub
   backend's honest scaling limit; Supabase runs them server-side). */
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
function applyPanelQuery(panel, table, records) {
  var q = panelQuery(panel);
  var rows = records.slice();
  if (q.filter) {
    var eq = q.filter.indexOf("=");
    if (eq > 0) {
      var fField = q.filter.slice(0, eq).trim();
      var fValue = q.filter.slice(eq + 1).trim();
      rows = rows.filter(function (r) {
        var actual = fField === "status" ? r.status : r.fields[fField];
        return String(actual === undefined || actual === null ? "" : actual) === fValue;
      });
    }
  }
  var searchText = (panel._search || "").trim().toLowerCase();
  if (searchText && q.searchFields.length) {
    rows = rows.filter(function (r) {
      return q.searchFields.some(function (fieldName) {
        var f = table.fields.filter(function (x) { return x.name === fieldName; })[0];
        if (!f || f.encrypted) return false;
        var value = r.fields[fieldName];
        return value !== undefined && value !== null && String(value).toLowerCase().indexOf(searchText) >= 0;
      });
    });
  }
  if (q.sort) {
    var sortField = q.sort.field;
    var dir = q.sort.dir === "desc" ? -1 : 1;
    rows.sort(function (a, b) {
      var av = sortField === "created" ? a.created : a.fields[sortField];
      var bv = sortField === "created" ? b.created : b.fields[sortField];
      if (av === bv) return 0;
      if (av === undefined || av === null) return 1;
      if (bv === undefined || bv === null) return -1;
      return (av < bv ? -1 : 1) * dir;
    });
  }
  panel._total = rows.length;
  if (q.pageSize) {
    var page = Math.min(panel._page || 0, Math.max(0, Math.ceil(rows.length / q.pageSize) - 1));
    panel._page = page;
    rows = rows.slice(page * q.pageSize, page * q.pageSize + q.pageSize);
  }
  panel._query = q;
  return rows;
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
  var readOnly = !!S.readOnly[table.repo];
  var canEdit = editable && S.signedIn && !readOnly;
  var q = panelQuery(panel);
  var visible = applyPanelQuery(panel, table, state.records.filter(function (r) { return !r.deleted; }));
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
        renderTablePanel(panel);
      }, 300);
    });
    searchWrap.appendChild(searchInput);
    tools.appendChild(searchWrap);
    mount.parentNode.insertBefore(tools, mount);
  }
  var tableEl = el("table", "kd-table");
  var thead = el("thead");
  var headRow = el("tr");
  table.fields.forEach(function (f) { headRow.appendChild(el("th", null, labelFor(f.name))); });
  q.joins.forEach(function (pair) {
    headRow.appendChild(el("th", null, labelFor(String(pair.table).replace(/s$/, "")) + " " + String(pair.field).toLowerCase()));
  });
  if (canEdit) headRow.appendChild(el("th", null, ""));
  thead.appendChild(headRow);
  tableEl.appendChild(thead);
  var tbody = el("tbody");
  tableEl.appendChild(tbody);
  mount.appendChild(tableEl);
  if (q.pageSize) {
    var total = panel._total || 0;
    var pages = Math.max(1, Math.ceil(total / q.pageSize));
    var page = panel._page || 0;
    var pager = el("div", "kd-pager");
    var prev = el("button", "kd-btn kd-small", "Previous");
    prev.type = "button";
    prev.disabled = page <= 0;
    prev.addEventListener("click", function () { panel._page = Math.max(0, page - 1); renderTablePanel(panel); });
    pager.appendChild(prev);
    pager.appendChild(el("span", "kd-page-note", "Page " + (page + 1) + " of " + pages + " (" + total + " records)"));
    var next = el("button", "kd-btn kd-small", "Next");
    next.type = "button";
    next.disabled = page >= pages - 1;
    next.addEventListener("click", function () { panel._page = Math.min(pages - 1, page + 1); renderTablePanel(panel); });
    pager.appendChild(next);
    mount.appendChild(pager);
  }
  var statusText;
  var totalVisible = panel._total !== undefined ? panel._total : visible.length;
  if (totalVisible === 0) {
    statusText = "No records yet." + (editable && !S.signedIn ? " Sign in to add the first one." : "");
  } else {
    statusText = totalVisible + (totalVisible === 1 ? " record" : " records") + (state.offline ? " (offline copy)" : " · synced with GitHub");
  }
  if (state.queued > 0) statusText += " · " + state.queued + " change(s) queued to sync";
  if (state.dropped > 0) statusText += " · " + state.dropped + " damaged record(s) in the data file were ignored";
  if (S.conflicts[table.name]) statusText += " · " + S.conflicts[table.name];
  setStatus(panel, statusText);
  visible.forEach(function (record) {
    var row = el("tr");
    table.fields.forEach(function (f) {
      var cell = el("td");
      cell.textContent = "…";
      row.appendChild(cell);
      if (f.relation) {
        /* Relation cells show the related record's label. */
        var relId = record.fields[f.name];
        var relTable = TABLES[f.relation];
        var relRecord = relId ? relatedRecord(f.relation, relId) : null;
        if (!relRecord || !relTable) {
          cell.textContent = relId ? String(relId).slice(0, 8) : "";
        } else {
          var labelField = relationLabelFieldOf(relTable);
          if (labelField) {
            displayValue(relTable, labelField, relRecord).then(function (text) {
              cell.textContent = text === null ? String(relId).slice(0, 8) : text;
            });
          } else {
            cell.textContent = String(relId).slice(0, 8);
          }
        }
        return;
      }
      displayValue(table, f, record).then(function (text) {
        if (text === null) {
          cell.textContent = "";
          cell.appendChild(el("span", "kd-locked", "Locked"));
          return;
        }
        // Spec 3.10 typed rendering: IMAGE cells show the image,
        // URL cells link. Only http(s) and relative paths are
        // honoured, whatever a hand-edited record contains.
        // A leading "/" must not be "//" or "/\" — protocol-relative
        // forms resolve cross-origin; backslashes/controls rejected.
        var safe = !/[\\s\\\\\\u0000-\\u001f\\u007f]/.test(text) && (/^https?:\\/\\/[^/@\\s]+(\\/|$)/i.test(text) || /^\\/(?![\\/\\\\])/.test(text) || /^\\.\\.?\\//.test(text) || /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(text));
        if (f.type === "IMAGE" && text !== "" && safe && /\\.(png|jpe?g|gif|webp|svg|avif)([?#]|$)/i.test(text)) {
          cell.textContent = "";
          var img = el("img", "kd-img");
          img.src = text;
          img.alt = labelFor(f.name);
          img.loading = "lazy";
          cell.appendChild(img);
        } else if (f.type === "URL" && text !== "" && safe) {
          cell.textContent = "";
          var link = el("a", null, text);
          link.href = text;
          cell.appendChild(link);
        } else {
          cell.textContent = text;
        }
      });
    });
    q.joins.forEach(function (pair) {
      var joinCell = el("td");
      joinCell.textContent = "…";
      row.appendChild(joinCell);
      var relField = table.fields.filter(function (f) { return f.relation === pair.table; })[0];
      var relTable2 = TABLES[pair.table];
      var relRecord2 = relField ? relatedRecord(pair.table, record.fields[relField.name]) : null;
      var joinField = relTable2 ? relTable2.fields.filter(function (f) { return f.name === pair.field; })[0] : null;
      if (!relRecord2 || !relTable2 || !joinField) {
        joinCell.textContent = "—";
      } else {
        displayValue(relTable2, joinField, relRecord2).then(function (text) {
          joinCell.textContent = text === null ? "Locked" : text === "" ? "—" : text;
        });
      }
    });
    if (canEdit) {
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
    addBtn.disabled = !canEdit;
    addBtn.addEventListener("click", function () { openEditor(panel, table, null); });
    actionsBar.appendChild(addBtn);
    if (!S.signedIn) actionsBar.appendChild(el("span", null, "Sign in to add or change records."));
    else if (readOnly) actionsBar.appendChild(el("span", null, "Read-only sign-in: your token cannot write to this repository."));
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
  var lockedFields = {};
  var chain = Promise.resolve();
  table.fields.forEach(function (f) {
    chain = chain.then(function () {
      if (!record) return;
      return displayValue(table, f, record).then(function (text) {
        if (text === null) {
          // Undecryptable PRIVATE value: never let a blank input
          // silently overwrite the ciphertext on save.
          lockedFields[f.name] = true;
          values[f.name] = "";
        } else {
          values[f.name] = text;
        }
      });
    });
  });
  chain.then(function () {
    table.fields.forEach(function (f) {
      var wrap = fieldInput(f, values[f.name] || "");
      if (lockedFields[f.name]) {
        var input = wrap.querySelector("input");
        input.setAttribute("data-locked", "true");
        input.placeholder = "Locked — leave blank to keep the stored value";
        wrap.appendChild(el("span", "kd-locked", "This value could not be opened with the current sign-in. Leaving it blank keeps the stored value unchanged."));
      }
      form.appendChild(wrap);
    });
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
    // A locked field left blank keeps its stored ciphertext, so it
    // must not trip the required check.
    errors = errors.filter(function (msg) {
      return !table.fields.some(function (f) { return lockedFields[f.name] && msg.indexOf(labelFor(f.name)) === 0; });
    });
    if (errors.length > 0) { setStatus(panel, errors.join(". ") + ".", true); return; }
    setStatus(panel, "Saving…");
    buildRecord(table, vals, record).then(function (built) {
      table.fields.forEach(function (f) {
        if (lockedFields[f.name] && vals[f.name] === "" && record) {
          built.fields[f.name] = record.fields[f.name];
        }
      });
      var state = S.data[table.name];
      var next = record
        ? state.records.map(function (r) { return r.id === built.id ? built : r; })
        : state.records.concat([built]);
      return writeTable(table, next, (record ? "Update " : "Add ") + table.name + " record " + built.id).then(function (merged) {
        noteConflicts(table, merged);
        return merged;
      }).catch(function (err) {
        if (err.network) {
          enqueueRecords(table, [built]);
          setStatus(panel, "You are offline — this change is queued and will sync when you reconnect.");
          renderAll();
          return null;
        }
        throw err;
      });
    }).then(function (merged) {
      if (!merged) return;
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
function noteConflicts(table, merged) {
  var conflicts = (merged && merged._conflicts) || [];
  if (conflicts.length > 0) {
    S.conflicts[table.name] = conflicts.length + " conflicting edit(s) were resolved by revision order — check the affected record(s).";
  }
}
function deleteRecord(table, id) {
  var state = S.data[table.name];
  var existing = null;
  state.records.forEach(function (r) { if (r.id === id) existing = r; });
  if (!existing) return Promise.reject(new Error("Record not found."));
  var tombstone = {
    id: existing.id,
    created: existing.created,
    updated: nowIso(),
    rev: (existing.rev || 0) + 1,
    deleted: true,
    fields: {}
  };
  var next = state.records.map(function (r) { return r.id === id ? tombstone : r; });
  return writeTable(table, next, "Delete " + table.name + " record " + id).then(function (merged) {
    noteConflicts(table, merged);
    state.records = merged.records;
    writeCache(table, merged.records);
    return merged;
  }).catch(function (err) {
    if (err.network) {
      enqueueRecords(table, [tombstone]);
      renderAll();
      return { records: state.records, queued: true };
    }
    throw err;
  });
}
function renderFormPanel(panel) {
  var table = TABLES[panel.getAttribute("data-kelik-table")];
  if (!table) return;
  var form = panel.querySelector("form.kd-form");
  if (!form || form.getAttribute("data-kelik-wired") === "true") return;
  form.setAttribute("data-kelik-wired", "true");
  /* Populate relation pickers from the related table's records. */
  table.fields.forEach(function (f) {
    if (!f.relation) return;
    var select = form.querySelector('[data-field="' + f.name + '"]');
    if (!select) return;
    var relTable = TABLES[f.relation];
    var relState = S.data[f.relation];
    if (!relTable || !relState || !relState.records) return;
    var labelField = relationLabelFieldOf(relTable);
    relState.records.filter(function (r) { return !r.deleted; }).forEach(function (relRecord) {
      var opt = el("option", null, String(relRecord.id).slice(0, 8));
      opt.value = relRecord.id;
      select.appendChild(opt);
      if (labelField) {
        displayValue(relTable, labelField, relRecord).then(function (text) {
          if (text) opt.textContent = text;
        });
      }
    });
  });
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
    // PRIVATE values are sealed to the owner's seal key before
    // anything leaves the browser; buildSealedRecord refuses
    // (honest error, nothing sent) when sealing is impossible.
    // Signed-out visitors first learn whether sign-in is needed
    // at all, so a private repository says "sign in" rather than
    // reporting a missing seal key it cannot read anonymously.
    var ready = S.token
      ? Promise.resolve()
      : getRepo(table.repo).then(function (info) {
          if (info.private) {
            setStatus(panel, "This form needs GitHub sign-in to submit. Sign in above, then send again.", true);
            throw new Error("sign-in required");
          }
        }).catch(function (err) {
          if (err.message === "sign-in required") throw err;
          if (err.status === 404) {
            setStatus(panel, "This form needs GitHub sign-in to submit. Sign in above, then send again.", true);
            throw new Error("sign-in required");
          }
          throw err;
        });
    return ready.then(function () {
      return buildSealedRecord(table, values);
    }).then(function (record) {
    if (S.token) {
      return createSubmissionPr(table, record).then(function (pr) {
        setStatus(panel, "Submitted for review. The owner can merge Pull Request #" + pr.number + " to accept it.");
        var status = panel.querySelector(".kd-status");
        if (status && pr.htmlUrl && /^https:\\/\\/github\\.com\\//.test(pr.htmlUrl)) {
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
    // Signed out on a public repository (checked above): a
    // prefilled GitHub issue carries the sealed record.
    return Promise.resolve().then(function () {
      var lines = table.fields.map(function (f) {
        var v = record.fields[f.name];
        // Sealed PRIVATE values are never spelled out in the
        // issue text; the JSON below carries only ciphertext.
        return labelFor(f.name) + ": " + (isSealed(v) ? "(sealed)" : (v || ""));
      });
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
    }).catch(function (err) {
      setStatus(panel, err.message, true);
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
    return writeTable(table, state.records.concat([built]), "Add " + table.name + " record " + built.id).then(function (merged) {
      noteConflicts(table, merged);
      return merged;
    }).catch(function (err) {
      if (err.network) {
        enqueueRecords(table, [built]);
        setStatus(panel, "You are offline — your entry is queued and will sync when you reconnect.");
        renderAll();
        return null;
      }
      throw err;
    });
  }).then(function (merged) {
    if (!merged) return { queued: true };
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
function renderStatsPanel(panel) {
  var table = TABLES[panel.getAttribute("data-kelik-table")];
  if (!table) return;
  var state = S.data[table.name];
  if (!state.loaded) { setStatus(panel, "Loading totals…"); return; }
  if (state.needsSignIn) { setStatus(panel, "Sign in to view these totals."); return; }
  if (state.error) { setStatus(panel, state.error, true); return; }
  var records = state.records.filter(function (r) { return !r.deleted; });
  var jobs = [];
  panel.querySelectorAll("[data-kelik-stat-value]").forEach(function (node) {
    var key = node.getAttribute("data-kelik-stat-value");
    if (key === "count") {
      node.textContent = String(records.length);
    } else if (key === "recent") {
      var latest = "";
      records.forEach(function (r) { if (r.created && r.created > latest) latest = r.created; });
      node.textContent = latest ? latest.slice(0, 10) : "—";
    } else if (key.indexOf("sum:") === 0) {
      var fieldName = key.slice(4);
      var field = null;
      table.fields.forEach(function (f) { if (f.name === fieldName) field = f; });
      if (!field) { node.textContent = "—"; return; }
      node.textContent = "…";
      jobs.push(Promise.all(records.map(function (r) { return displayValue(table, field, r); })).then(function (texts) {
        if (texts.some(function (t) { return t === null; })) {
          node.textContent = "";
          node.appendChild(el("span", "kd-locked", "Locked"));
          return;
        }
        var total = 0;
        texts.forEach(function (t) { var n = Number(t); if (Number.isFinite(n)) total += n; });
        node.textContent = field.type === "MONEY" ? total.toFixed(2) : String(total);
      }));
    }
  });
  Promise.all(jobs).then(function () {
    setStatus(panel, records.length + (records.length === 1 ? " record" : " records") + (state.offline ? " (offline copy)" : ""));
  });
}
function renderAll() {
  S.panels.forEach(function (panel) {
    var view = panel.getAttribute("data-kelik-view");
    if (view === "table") renderTablePanel(panel);
    else if (view === "stats") renderStatsPanel(panel);
    else renderFormPanel(panel);
  });
}

/* ---------------- sign-in bar ---------------- */
var signInBar = null;
function buildSignInBar() {
  if (!CFG.account || S.panels.length === 0) return;
  if (CFG.login && CFG.login !== "github") return;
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
  var sealField = el("div", "kd-field");
  var sealLabel = el("label", null, "Seal key (owner, optional)");
  var sealInput = el("input");
  sealInput.type = "password";
  sealInput.autocomplete = "off";
  sealInput.placeholder = "base64 seal private key";
  sealField.appendChild(sealLabel);
  sealField.appendChild(sealInput);
  var signInBtn = el("button", "kd-btn kd-primary", "Sign in");
  signInBtn.type = "button";
  var signOutBtn = el("button", "kd-btn", "Sign out");
  signOutBtn.type = "button";
  signOutBtn.style.display = "none";
  var forgetBtn = el("button", "kd-btn", "Forget saved sign-in");
  forgetBtn.type = "button";
  var barStatus = el("span", "kd-status", "");
  var note = el("p", "kd-signin-note", "Your token stays in this browser, encrypted with your password, and is sent only to GitHub. Use a fine-grained token limited to this one repository (Contents and Pull requests). PRIVATE fields are encrypted with the same password before anything is stored. The seal key (owner only) opens sealed submissions and is kept in memory only — never stored. Sign-in locks itself after 15 minutes idle.");
  signInBar.appendChild(tokenField);
  signInBar.appendChild(passField);
  signInBar.appendChild(sealField);
  signInBar.appendChild(signInBtn);
  signInBar.appendChild(signOutBtn);
  signInBar.appendChild(forgetBtn);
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
  signInBar._sealInput = sealInput;
  signInBar._signInBtn = signInBtn;
  signInBar._signOutBtn = signOutBtn;
  signInBar._status = barStatus;
  signInBtn.addEventListener("click", function () {
    barStatus.textContent = "Signing in…";
    unlock(passInput.value, tokenInput.value.trim() || null, sealInput.value.trim() || null).then(function (result) {
      tokenInput.value = "";
      passInput.value = "";
      sealInput.value = "";
      if (!result.unsealFailed && result.sealedPending === 0 && !result.weakPassword) barStatus.textContent = "Signed in.";
    }).catch(function (err) {
      barStatus.textContent = err.message;
    });
  });
  signOutBtn.addEventListener("click", function () {
    lock();
    barStatus.textContent = "Signed out.";
  });
  forgetBtn.addEventListener("click", function () {
    forgetSavedSignIn();
    tokenInput.value = "";
    passInput.value = "";
    sealInput.value = "";
    barStatus.textContent = "Saved sign-in removed from this device. Revoke the token on GitHub too if the device is shared.";
  });
}
function updateSignInBar() {
  if (!signInBar) return;
  signInBar._signOutBtn.style.display = S.signedIn ? "" : "none";
  signInBar._signInBtn.style.display = S.signedIn ? "none" : "";
  signInBar._tokenInput.disabled = S.signedIn;
  signInBar._passInput.disabled = S.signedIn;
  if (signInBar._sealInput) signInBar._sealInput.disabled = S.signedIn;
  if (S.signedIn) signInBar._status.textContent = "Signed in.";
}

/* ---------------- public API + boot ---------------- */
function addRecord(tableName, values) {
  var table = TABLES[tableName];
  if (!table) return Promise.reject(new Error("Unknown table " + tableName));
  if (!S.signedIn) return Promise.reject(new Error("Sign in first."));
  return buildRecord(table, values, null).then(function (built) {
    var state = S.data[table.name];
    return writeTable(table, state.records.concat([built]), "Add " + table.name + " record " + built.id).then(function (merged) {
      noteConflicts(table, merged);
      return merged;
    }).catch(function (err) {
      if (err.network) {
        enqueueRecords(table, [built]);
        renderAll();
        return { records: S.data[table.name].records, queued: true };
      }
      throw err;
    });
  }).then(function (merged) {
    S.data[table.name].records = merged.records;
    writeCache(table, merged.records);
    renderAll();
    return merged.records.filter(function (r) { return !r.deleted; });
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
  state.records.filter(function (r) { return !r.deleted; }).forEach(function (record) {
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
S.panels = Array.prototype.slice.call(document.querySelectorAll("[data-kelik-table]")).filter(function (p) {
  return !!TABLES[p.getAttribute("data-kelik-table")];
});
buildSignInBar();
renderAll();
["pointerdown", "keydown"].forEach(function (eventName) {
  if (document.addEventListener) document.addEventListener(eventName, function () { if (S.signedIn) armAutoLock(); }, { passive: true });
});
if (window.addEventListener) window.addEventListener("online", function () {
  loadAll().then(function () { renderAll(); });
});
var ready = loadAll().then(function () { renderAll(); return true; });
window.KelikData = {
  ready: ready,
  unlock: unlock,
  lock: lock,
  changePassword: changePassword,
  forgetSavedSignIn: forgetSavedSignIn,
  addRecord: addRecord,
  submitForm: submitForm,
  getRecords: getRecords,
  refresh: function () { return loadAll().then(function () { renderAll(); }); },
  state: function () {
    return { signedIn: S.signedIn, tables: Object.keys(S.data).map(function (name) {
      return { name: name, records: S.data[name].records.filter(function (r) { return !r.deleted; }).length, offline: S.data[name].offline, needsSignIn: S.data[name].needsSignIn, sealedPending: countSealedPending(TABLES[name], S.data[name].records), queued: S.data[name].queued || 0, dropped: S.data[name].dropped || 0, readOnly: !!S.readOnly[TABLES[name].repo] };
    }) };
  }
};
})();`;
