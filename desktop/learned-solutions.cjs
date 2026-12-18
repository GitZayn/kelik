"use strict";
/**
 * Learned-solution library (Zain, 2026-12-17): whatever Kelik
 * learns from backend internet search, it keeps training
 * itself, so next time — same user or another user — the same
 * task is no problem.
 *
 * Rules locked here:
 *  - VERIFIED method only: steps / element names / completion
 *    proof / site-or-app context. Unverified never saves as
 *    trusted; a method from another user / the central dataset
 *    enters as a CANDIDATE and is not the default until it is
 *    tested and verified locally (candidate -> verify ->
 *    promote; a failed learned method is removed, a correction
 *    replaces it).
 *  - NO personal data ever: no user name, file names/content,
 *    message text, account, email, phone, paths with a
 *    username, tokens/secrets. Input is allowlist-extracted
 *    (unknown fields such as request/message/userName are
 *    dropped, never stored); secret/token/name-intro text is
 *    REJECTED, email/phone/path/filename text is REDACTED, and
 *    a redacted entry is never contributed centrally.
 *  - Local save always (user PC, ~/.kelik/learned-solutions
 *    .json) through an injectable store for tests.
 *  - Central contribution ONLY with learning consent ON and
 *    login (the existing learning-sync requirement); consent
 *    OFF = local only, never upload. buildContribution()
 *    returns null unless both hold, and the payload is
 *    anonymised (hashed signature, host-only site, no
 *    timestamps, no user/account fields).
 *  - Reuse: lookup by task signature before backend search,
 *    returns method + proof; success/failure counts recorded
 *    (a removed method leaves only a count tombstone).
 *
 * Compatible with workflow.cjs learn/forgetIfFailed/
 * correctLearned semantics (verified-only, forget on failure,
 * correction replaces) without depending on its internals.
 */
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const FORMAT_VERSION = 1;

/* ---------------- privacy guards ---------------- */

// Reject outright: secrets and self-identifying text must
// never be stored, even redacted (mirrors workflow.cjs
// SECRET_RE and learning-sync validSignalText).
const REJECT_PATTERNS = [
  ["secret", /\b(password|passwd|otp|one[- ]time code|verification code|cvv|api[_ -]?key|secret|token|credit card|card number|bank account|iban|pin code)\b/i],
  ["token", /\bbearer\s+\S+/i],
  ["token", /\b[a-z0-9_-]{32,}\b/i],
  ["personal-name", /\b(my name is|mera naam|i am called|user ?name\s*[:=]|account\s*[:=])\b/i],
];
// Redact: the method may still be useful without the value.
const REDACT_PATTERNS = [
  ["email", /[\w.+-]+@[\w-]+\.[\w.]+/g],
  ["path", /\b[a-z]:\\[^\s"']*/gi],
  ["path", /(?:\/home|\/users)\/[^\s"']*/gi],
  ["path", /~\/[^\s"']*/g],
  ["filename", /\b[\w][\w-]*\.(?:txt|pdf|docx?|xlsx?|pptx?|png|jpe?g|gif|mp4|mp3|wav|zip|csv|json|exe|msi|dmg)\b/gi],
  ["phone", /\+?\d[\d\s-]{6,}\d/g],
];

/** Reasons this text carries personal data ([] = clean). */
function findPersonalData(text) {
  const t = String(text || "");
  const reasons = [];
  for (const [reason, re] of REJECT_PATTERNS) if (re.test(t)) reasons.push(reason);
  for (const [reason, re] of REDACT_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(t)) reasons.push(reason);
  }
  // URL with query/userinfo can carry tokens/session ids.
  if (/https?:\/\/[^\s/]*@|https?:\/\/\S*[?&]\S*=/.test(t)) reasons.push("url-query");
  return [...new Set(reasons)];
}

/** Strip query/userinfo from URLs; redact personal values. */
function redactText(text) {
  let t = String(text || "");
  t = t.replace(/https?:\/\/[^\s"')]+/gi, (u) => {
    try {
      const url = new URL(u);
      return url.origin + url.pathname.replace(/\/$/, "");
    } catch { return "[hidden]"; }
  });
  for (const [, re] of REDACT_PATTERNS) { re.lastIndex = 0; t = t.replace(re, "[hidden]"); }
  return t.replace(/\s+/g, " ").trim();
}

/**
 * Clean one stored text field.
 * -> {ok, text, redacted, reasons}; ok=false means reject.
 */
function cleanField(text, maxLen) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (!raw) return { ok: false, text: "", redacted: false, reasons: ["empty"] };
  const reasons = findPersonalData(raw);
  if (reasons.some((r) => ["secret", "token", "personal-name"].includes(r)))
    return { ok: false, text: "", redacted: false, reasons };
  const cleaned = redactText(raw).slice(0, maxLen || 900);
  if (cleaned.replace(/\[hidden\]/g, "").trim().length < 3)
    return { ok: false, text: "", redacted: true, reasons: [...reasons, "empty-after-redact"] };
  return { ok: true, text: cleaned, redacted: reasons.length > 0, reasons };
}

function cleanList(list, maxItems, maxLen) {
  const out = [];
  let redacted = false;
  for (const item of Array.isArray(list) ? list : []) {
    const c = cleanField(item, maxLen);
    if (!c.ok) return { ok: false, items: [], redacted, reasons: c.reasons };
    redacted = redacted || c.redacted;
    if (!out.includes(c.text)) out.push(c.text);
    if (out.length >= maxItems) break;
  }
  return { ok: true, items: out, redacted, reasons: [] };
}

/* ---------------- task signature ---------------- */

const SYNONYMS = {
  kholo: "open", khol: "open", chalao: "play", chala: "play",
  banao: "create", bana: "create", bhejo: "send", bhej: "send",
  dhundo: "find", dhund: "find", lagao: "play", sunao: "play",
  gaana: "song", gana: "song", band: "close", karo: "do",
};
const STOPWORDS = new Set(("please the a an my me i to on in at for of and or is it this that " +
  "mera meri mujhe mein par ko ka ki ke hai hain do kar karke wala wali " +
  "in chrome browser kelik").split(" "));

function normalizeTaskTokens(text) {
  const t = redactText(String(text || "").toLowerCase())
    .replace(/https?:\/\/([^\s/]+)\S*/g, " $1 ")
    .replace(/[^a-z0-9 ]+/g, " ");
  const tokens = [];
  for (const raw of t.split(/\s+/)) {
    if (!raw || raw.length < 2) continue;
    if (/^\d{5,}$/.test(raw)) continue; // long numbers never identify a task
    const tok = SYNONYMS[raw] || raw;
    if (STOPWORDS.has(tok) || STOPWORDS.has(raw)) continue;
    if (!tokens.includes(tok)) tokens.push(tok);
    if (tokens.length >= 12) break;
  }
  return tokens;
}

function hashSig(parts) {
  return crypto.createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

/** Host-only site context: "https://www.vercel.com/x?q=1" -> "vercel.com". */
function siteOf(value) {
  const v = String(value || "").trim().toLowerCase();
  if (!v) return "";
  try { return new URL(v).hostname.replace(/^www\./, ""); } catch { /* not a URL */ }
  const m = v.match(/\b(?:www\.)?([a-z0-9-]+\.[a-z]{2,}(?:\.[a-z]{2,})?)\b/);
  return m ? m[1] : "";
}

function cleanContext(input) {
  const ctx = (input && input.context) || {};
  const plan = (input && input.plan) || {};
  const token = (v) => {
    const s = String(v || "").trim().toLowerCase();
    return /^[a-z0-9][a-z0-9 _.-]{0,39}$/.test(s) && !findPersonalData(s).length ? s : "";
  };
  return {
    kind: token(ctx.kind || input.kind || plan.kind) || "unknown",
    site: siteOf(ctx.site || input.site || plan.target || plan.destination || ""),
    app: token(ctx.app || input.app || ""),
    cause: token(ctx.cause || input.cause || ""),
  };
}

/**
 * Deterministic, personal-data-free task signature. The
 * request text itself is never stored — only this hash, so
 * the same task from another user matches without carrying
 * their words (or a name inside them) anywhere.
 */
function taskSignature(input) {
  if (!input) return "";
  if (input.signature && /^[a-z0-9][a-z0-9:_-]{7,79}$/i.test(String(input.signature)))
    return String(input.signature).toLowerCase();
  const ctx = cleanContext(input);
  const tokens = normalizeTaskTokens(
    input.request || input.task || (input.plan && (input.plan.target || input.plan.request)) || "");
  if (!tokens.length) return "";
  return `${ctx.kind}:${hashSig([ctx.kind, ctx.site || ctx.app, tokens.join(" ")])}`;
}

/** Extra match keys: target-based + legacy error-recovery key. */
function signatureAliases(input) {
  const aliases = [];
  if (!input) return aliases;
  const ctx = cleanContext(input);
  const target = input.target || (input.plan && input.plan.target) || "";
  const targetTokens = normalizeTaskTokens(target);
  if (targetTokens.length)
    aliases.push(`${ctx.kind}:t:${hashSig([ctx.kind, ctx.site || ctx.app, targetTokens.join(" ")])}`);
  if (input.legacyKey)
    aliases.push(`legacy:${hashSig([String(input.legacyKey)])}`);
  for (const a of Array.isArray(input.aliases) ? input.aliases : [])
    if (/^[a-z0-9][a-z0-9:_-]{7,79}$/i.test(String(a))) aliases.push(String(a).toLowerCase());
  return [...new Set(aliases)];
}

/* ---------------- stores ---------------- */

function defaultFile() {
  return path.join(process.env.KELIK_HOME || path.join(os.homedir(), ".kelik"), "learned-solutions.json");
}
function fileStore(file) {
  const target = file || defaultFile();
  return {
    file: target,
    read() {
      try { return JSON.parse(fs.readFileSync(target, "utf8")); } catch { return null; }
    },
    write(data) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const tmp = target + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
      fs.renameSync(tmp, target);
    },
  };
}
function memoryStore(initial) {
  let data = initial ? JSON.parse(JSON.stringify(initial)) : null;
  return {
    read: () => (data ? JSON.parse(JSON.stringify(data)) : null),
    write(next) { data = JSON.parse(JSON.stringify(next)); },
    dump: () => (data ? JSON.parse(JSON.stringify(data)) : null),
  };
}

/* ---------------- entry building ---------------- */

/**
 * Allowlist-extract a storable entry from caller input.
 * Anything not listed here (request, message, userName,
 * fileName, fileContent, account, email, ...) is dropped.
 * -> {ok, entry fields..., reasons}
 */
function buildEntry(input, status) {
  const method = cleanField(input.method || input.hint || "", 900);
  const stepsIn = Array.isArray(input.steps) && input.steps.length
    ? input.steps : (method.ok ? [method.text] : []);
  const steps = cleanList(stepsIn, 12, 300);
  const elements = cleanList(input.elements || [], 12, 120);
  const proof = cleanField(input.proof || input.completionProof || "", 300);
  if (!method.ok) return { ok: false, reasons: method.reasons };
  if (!steps.ok) return { ok: false, reasons: steps.reasons };
  if (!elements.ok) return { ok: false, reasons: elements.reasons };
  if (!proof.ok) return { ok: false, reasons: proof.reasons.length ? proof.reasons : ["no-proof"] };
  const signature = taskSignature(input);
  if (!signature) return { ok: false, reasons: ["no-signature"] };
  const source = /^[a-z][a-z-]{0,30}$/.test(String(input.source || ""))
    ? String(input.source) : "local";
  return {
    ok: true,
    entry: {
      signature,
      aliases: signatureAliases(input).filter((a) => a !== signature),
      status,
      method: method.text,
      steps: steps.items,
      elements: elements.items,
      proof: proof.text,
      context: cleanContext(input),
      source,
      successCount: 0,
      failureCount: 0,
      redacted: method.redacted || steps.redacted || elements.redacted || proof.redacted,
      createdAt: null,
      updatedAt: null,
      lastVerifiedAt: null,
    },
  };
}

/** Re-validate a stored entry (hand-edited / legacy files). */
function reviveEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.status === "removed") {
    return {
      signature: String(raw.signature || ""), aliases: Array.isArray(raw.aliases) ? raw.aliases : [],
      status: "removed", method: "", steps: [], elements: [], proof: "",
      context: cleanContext(raw), source: "local",
      successCount: Number(raw.successCount) || 0,
      failureCount: Number(raw.failureCount) || 0,
      redacted: false, createdAt: raw.createdAt || null,
      updatedAt: raw.updatedAt || null, lastVerifiedAt: raw.lastVerifiedAt || null,
    };
  }
  const built = buildEntry({ ...raw, signature: raw.signature }, raw.status === "candidate" ? "candidate" : "verified");
  if (!built.ok) return null; // personal/secret content on disk: drop it
  const e = built.entry;
  e.aliases = [...new Set([...(Array.isArray(raw.aliases) ? raw.aliases.filter((a) =>
    /^[a-z0-9][a-z0-9:_-]{7,79}$/i.test(String(a))) : []), ...e.aliases])];
  e.successCount = Number(raw.successCount) || 0;
  e.failureCount = Number(raw.failureCount) || 0;
  e.redacted = e.redacted || !!raw.redacted;
  e.createdAt = raw.createdAt || null;
  e.updatedAt = raw.updatedAt || null;
  e.lastVerifiedAt = raw.lastVerifiedAt || null;
  return e;
}

/** Legacy flat {problemKey: {hint, request, queries}} format. */
function migrateLegacy(data) {
  const entries = {};
  for (const [key, raw] of Object.entries(data || {})) {
    if (!raw || typeof raw !== "object" || !raw.hint) continue;
    const kind = String(key).split("::")[0] || "unknown";
    // request/queries from the legacy file are personal-data
    // risks and are deliberately NOT carried over.
    const built = buildEntry({
      signature: `${kind}:${hashSig([key])}`,
      aliases: [`legacy:${hashSig([key])}`],
      method: raw.hint,
      proof: "verified recovery before library upgrade",
      context: { kind, cause: raw.cause || "" },
      source: "migrated",
    }, "verified");
    if (!built.ok) continue;
    built.entry.successCount = 1;
    entries[built.entry.signature] = built.entry;
  }
  return entries;
}

/* ---------------- library ---------------- */

function createLibrary(opts = {}) {
  const store = opts.store || fileStore(opts.file);
  const now = typeof opts.now === "function" ? opts.now : () => Date.now();

  function load() {
    let data = null;
    try { data = store.read(); } catch { data = null; }
    if (!data || typeof data !== "object") return { version: FORMAT_VERSION, entries: {} };
    if (data.version === FORMAT_VERSION && data.entries && typeof data.entries === "object") {
      const entries = {};
      for (const raw of Object.values(data.entries)) {
        const e = reviveEntry(raw);
        if (e && e.signature) entries[e.signature] = e;
      }
      return { version: FORMAT_VERSION, entries };
    }
    // Legacy file: migrate and persist the cleaned form at
    // once so legacy personal fields leave the disk.
    const migrated = { version: FORMAT_VERSION, entries: migrateLegacy(data) };
    try { store.write(migrated); } catch { /* best effort */ }
    return migrated;
  }
  function persist(data) {
    try { store.write(data); return true; } catch { return false; }
  }
  function findIn(data, query) {
    const sig = typeof query === "string" ? query : taskSignature(query || {});
    const keys = [sig, ...(typeof query === "string" ? [] : signatureAliases(query || {}))]
      .filter(Boolean);
    for (const key of keys) {
      if (data.entries[key]) return { entry: data.entries[key], matchedBy: key };
      for (const e of Object.values(data.entries))
        if (e.aliases.includes(key)) return { entry: e, matchedBy: key };
    }
    return { entry: null, matchedBy: "" };
  }
  const clone = (e) => (e ? JSON.parse(JSON.stringify(e)) : null);

  /** Trusted reuse: verified entries only, never candidates. */
  function lookup(query, lookupOpts = {}) {
    const { entry, matchedBy } = findIn(load(), query);
    if (!entry || entry.status === "removed") return null;
    if (entry.status === "candidate" && !lookupOpts.includeCandidates) return null;
    return { ...clone(entry), matchedBy };
  }
  function lookupCandidate(query) {
    const { entry, matchedBy } = findIn(load(), query);
    return entry && entry.status === "candidate" ? { ...clone(entry), matchedBy } : null;
  }
  function get(signature) {
    const e = load().entries[signature];
    return e ? clone(e) : null;
  }
  function list() { return Object.values(load().entries).map(clone); }
  function stats() {
    const all = list();
    return {
      total: all.length,
      verified: all.filter((e) => e.status === "verified").length,
      candidates: all.filter((e) => e.status === "candidate").length,
      removed: all.filter((e) => e.status === "removed").length,
    };
  }

  /**
   * Save a locally VERIFIED method (the only trusted save).
   * Replaces an existing method for the signature — a
   * correction replaces, a candidate is promoted by proof.
   */
  function saveVerified(input) {
    if (!input || input.verified !== true)
      return { saved: false, reason: "not-verified", reasons: ["not-verified"] };
    const built = buildEntry(input, "verified");
    if (!built.ok) return { saved: false, reason: built.reasons[0], reasons: built.reasons };
    const data = load();
    const { entry: existing } = findIn(data, { signature: built.entry.signature, aliases: built.entry.aliases });
    const e = built.entry;
    const ts = now();
    e.createdAt = existing ? existing.createdAt || ts : ts;
    e.updatedAt = ts;
    e.lastVerifiedAt = ts;
    e.successCount = (existing ? existing.successCount : 0) + 1;
    e.failureCount = existing ? existing.failureCount : 0;
    if (existing && existing.signature !== e.signature) delete data.entries[existing.signature];
    data.entries[e.signature] = e;
    if (!persist(data)) return { saved: false, reason: "store-error", reasons: ["store-error"] };
    return { saved: true, entry: clone(e), replaced: !!existing && existing.status !== "removed" };
  }

  /** Central / other-user method: candidate until local proof. */
  function addCandidate(input) {
    const built = buildEntry({ ...(input || {}), source: (input && input.source) || "central" }, "candidate");
    if (!built.ok) return { saved: false, reason: built.reasons[0], reasons: built.reasons };
    const data = load();
    const { entry: existing } = findIn(data, { signature: built.entry.signature, aliases: built.entry.aliases });
    if (existing && existing.status === "verified")
      return { saved: false, reason: "already-verified", entry: clone(existing) };
    const e = built.entry;
    const ts = now();
    e.createdAt = existing ? existing.createdAt || ts : ts;
    e.updatedAt = ts;
    e.successCount = existing ? existing.successCount : 0;
    e.failureCount = existing ? existing.failureCount : 0;
    if (existing && existing.signature !== e.signature) delete data.entries[existing.signature];
    data.entries[e.signature] = e;
    if (!persist(data)) return { saved: false, reason: "store-error", reasons: ["store-error"] };
    return { saved: true, entry: clone(e) };
  }

  function addAliases(signature, aliases) {
    const data = load();
    const e = data.entries[signature];
    if (!e) return { saved: false, reason: "not-found" };
    e.aliases = [...new Set([...e.aliases,
      ...(aliases || []).filter((a) => /^[a-z0-9][a-z0-9:_-]{7,79}$/i.test(String(a)))])];
    e.updatedAt = now();
    return { saved: persist(data), entry: clone(e) };
  }

  /**
   * Record a reuse outcome. Verified success increments (and
   * promotes a candidate); failure REMOVES the method,
   * leaving only success/failure counts as a tombstone.
   */
  function recordOutcome(query, outcome = {}) {
    const data = load();
    const { entry } = findIn(data, query);
    if (!entry || entry.status === "removed")
      return { recorded: false, reason: "not-found" };
    if (outcome.ok) {
      if (outcome.verified !== true)
        return { recorded: false, reason: "not-verified", entry: clone(entry) };
      entry.successCount += 1;
      entry.status = "verified";
      entry.lastVerifiedAt = now();
      entry.updatedAt = now();
      if (outcome.proof) {
        const p = cleanField(outcome.proof, 300);
        if (p.ok && !p.redacted) entry.proof = p.text;
      }
      persist(data);
      return { recorded: true, promoted: true, entry: clone(entry) };
    }
    entry.failureCount += 1;
    const counts = { successCount: entry.successCount, failureCount: entry.failureCount };
    data.entries[entry.signature] = {
      signature: entry.signature, aliases: entry.aliases, status: "removed",
      method: "", steps: [], elements: [], proof: "",
      context: entry.context, source: entry.source,
      ...counts, redacted: false,
      createdAt: entry.createdAt, updatedAt: now(),
      lastVerifiedAt: entry.lastVerifiedAt,
    };
    persist(data);
    return { recorded: true, removed: true, ...counts };
  }

  /** Candidate -> verified only with local proof; else removed. */
  function promoteCandidate(query, proofOpts = {}) {
    return recordOutcome(query, {
      ok: proofOpts.verified === true,
      verified: proofOpts.verified === true,
      proof: proofOpts.proof,
    });
  }

  /** Correction replaces the learned method (verified only). */
  function correct(input) {
    return saveVerified({ ...(input || {}), verified: true, source: (input && input.source) || "correction" });
  }

  function forget(query) {
    const data = load();
    const { entry } = findIn(data, query);
    if (!entry) return { removed: false };
    delete data.entries[entry.signature];
    persist(data);
    return { removed: true };
  }

  return { lookup, lookupCandidate, get, list, stats, saveVerified,
    addCandidate, addAliases, recordOutcome, promoteCandidate, correct,
    forget, store };
}

/* ---------------- central contribution ---------------- */

/**
 * Anonymised central-dataset payload, or null. Consent OFF or
 * not logged in = local only, never upload (existing
 * learning-sync rule). Candidates, removed and redacted
 * entries never contribute; payload is re-checked clean.
 */
function buildContribution(entry, opts = {}) {
  if (opts.consent !== true) return null;
  if (opts.loggedIn !== true && opts.hasToken !== true) return null;
  if (!entry || entry.status !== "verified" || entry.redacted) return null;
  const payload = {
    type: "learned-solution",
    version: FORMAT_VERSION,
    signature: entry.signature,
    aliases: (entry.aliases || []).filter((a) => !String(a).startsWith("legacy:")),
    context: {
      kind: entry.context.kind || "unknown",
      site: entry.context.site || "",
      app: entry.context.app || "",
      cause: entry.context.cause || "",
    },
    method: entry.method,
    steps: entry.steps,
    elements: entry.elements,
    proof: entry.proof,
    successCount: entry.successCount || 0,
    failureCount: entry.failureCount || 0,
  };
  const text = [payload.method, payload.proof, ...payload.steps, ...payload.elements].join(" ");
  if (findPersonalData(text).length) return null;
  return payload;
}

/* workflow.cjs-compatible names (learn / forgetIfFailed /
   correctLearned), operating on a library instance. */
function learn(library, input) { return library.saveVerified(input); }
function forgetIfFailed(library, query) { return library.recordOutcome(query, { ok: false }); }
function correctLearned(library, input) { return library.correct(input); }

module.exports = {
  FORMAT_VERSION, createLibrary, fileStore, memoryStore, defaultFile,
  taskSignature, signatureAliases, normalizeTaskTokens, siteOf,
  findPersonalData, redactText, cleanField, buildEntry, buildContribution,
  learn, forgetIfFailed, correctLearned,
};
