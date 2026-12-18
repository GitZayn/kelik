"use strict";
/** Persistent recovery checkpoints (Zain: "kuch nhi kar pata to
 * har man leta hai"). A failed task keeps what was already tried
 * locally, so resume continues from the next safe strategy —
 * never from step one, never repeating a done/irreversible step.
 * Local only, secrets/private identifiers redacted in EVERY
 * stored field (tried/queries/completedSteps/lastStrategy too —
 * audit 2026-12-18 P0.2), 7-day TTL.
 * Store hardening (P0.3): corrupt file is quarantined aside,
 * never silently overwritten with all checkpoints lost; save
 * failures surface as checkpointSaved:false; each save writes a
 * unique tmp file; the key hashes the UNREDACTED request, so
 * requests differing only in an email/number/path do not collide
 * onto one checkpoint (the hash itself reveals nothing). */
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

function redact(text) {
  return String(text || "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .replace(/\b(?:[a-z]:\\|\/home\/|\/users\/)[^\s"']+/gi, "[path]")
    .replace(/\b\d[\d -]{6,}\d\b/g, "[number]")
    .replace(/\b(?:password|otp|token|secret|api[_ -]?key)\s*[:=]?\s*\S+/gi, "$1 [redacted]")
    .replace(/\b[a-z0-9_-]{32,}\b/gi, "[token]")
    .slice(0, 500);
}
function normalize(text) {
  return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
}
function keyFor(request, plan) {
  const base = `${(plan && plan.kind) || "unknown"}::${normalize(request)}`;
  return crypto.createHash("sha256").update(base).digest("hex").slice(0, 32);
}
/** Pre-P0.3 key: built from the redacted request, so distinct
 * requests collided. Read/migrated once so an in-flight resume
 * is not lost; new saves land under keyFor and drop the old key. */
function legacyKeyFor(request, plan) {
  const base = `${(plan && plan.kind) || "unknown"}::${normalize(redact(request))}`;
  return crypto.createHash("sha256").update(base).digest("hex").slice(0, 32);
}
function defaultFile() {
  const home = process.env.KELIK_HOME || path.join(os.homedir(), ".kelik");
  return path.join(home, "recovery-checkpoints.json");
}
const list = (v) => (Array.isArray(v) ? v : []);
/** Redacted copy of a stored checkpoint — also scrubs legacy
 * entries written before tried/queries/etc. were redacted, so
 * raw secrets never leave the store through get(). */
function sanitize(cp) {
  if (!cp || typeof cp !== "object") return cp;
  return {
    ...cp,
    request: redact(cp.request),
    target: redact(cp.target),
    tried: list(cp.tried).map((s) => redact(s)),
    findings: list(cp.findings).map((f) => redact(f).slice(0, 900)),
    queries: list(cp.queries).map((q) => redact(q)),
    failures: list(cp.failures).map((f) => redact(f)),
    completedSteps: list(cp.completedSteps).map((s) => redact(s)),
    lastStrategy: redact(cp.lastStrategy),
    attempts: Number.isFinite(cp.attempts) ? cp.attempts : 0,
    exhausted: cp.exhausted === true,
  };
}
function createStore(opts = {}) {
  const file = opts.file === null ? null : (opts.file || defaultFile());
  const now = opts.now || (() => Date.now());
  const ttlMs = opts.ttlMs || 7 * 24 * 3600 * 1000;
  let memory = opts.memory || {};
  // Set when the on-disk file exists but could not be read or
  // quarantined: saves then refuse (checkpointSaved:false)
  // instead of overwriting data we never managed to read.
  let loadBlocked = false;
  function quarantine() {
    const aside = `${file}.corrupt-${now()}-${crypto.randomBytes(4).toString("hex")}`;
    try { fs.renameSync(file, aside); return aside; } catch { return null; }
  }
  function loadAll() {
    if (!file) return memory;
    let raw;
    try { raw = fs.readFileSync(file, "utf8"); }
    catch (e) {
      if (e && e.code === "ENOENT") { loadBlocked = false; return {}; }
      loadBlocked = true; return {};
    }
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch { parsed = null; }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      // Corrupt: move it aside intact for inspection/recovery,
      // start clean — never let the next save destroy it.
      loadBlocked = !quarantine();
      return {};
    }
    loadBlocked = false;
    return parsed;
  }
  function saveAll(all) {
    // Prune expired + cap size.
    const entries = Object.entries(all)
      .filter(([, v]) => v && now() - (v.updatedAt || 0) < ttlMs)
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0)).slice(0, 50);
    const pruned = Object.fromEntries(entries);
    if (!file) { memory = pruned; return { pruned, saved: true }; }
    if (loadBlocked) return { pruned, saved: false, error: "checkpoint file unreadable; refusing to overwrite it" };
    // Unique tmp per save: concurrent saves cannot clobber
    // each other's tmp file mid-write.
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(pruned, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, file);
      return { pruned, saved: true };
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch {}
      return { pruned, saved: false, error: String((e && e.code) || (e && e.message) || e) };
    }
  }
  function lookup(all, request, plan) {
    const key = keyFor(request, plan);
    if (all[key]) return { key, cp: all[key] };
    const legacy = legacyKeyFor(request, plan);
    if (legacy !== key && all[legacy]) return { key, legacyKey: legacy, cp: all[legacy] };
    return { key, cp: null };
  }
  return {
    file,
    get(request, plan) {
      const all = loadAll();
      const { key, cp } = lookup(all, request, plan);
      if (!cp || now() - (cp.updatedAt || 0) >= ttlMs) return null;
      return { ...sanitize(cp), key };
    },
    save(request, plan, patch = {}) {
      const all = loadAll();
      const { key, legacyKey, cp: found } = lookup(all, request, plan);
      const prev = sanitize(found || {});
      const merge = (oldList, newList, cap) =>
        [...new Set([...list(oldList), ...list(newList)].map((s) => redact(s)))].slice(-cap);
      const cp = {
        request: redact(request), kind: (plan && plan.kind) || "unknown",
        target: redact(plan && plan.target),
        tried: merge(prev.tried, patch.tried, 30),
        findings: [...new Set([...list(prev.findings), ...list(patch.findings)]
          .map((f) => redact(f).slice(0, 900)))].slice(-8),
        queries: merge(prev.queries, patch.queries, 20),
        failures: [...list(prev.failures), ...list(patch.failures).map(redact)].slice(-12),
        completedSteps: merge(prev.completedSteps, patch.completedSteps, 20),
        lastStrategy: redact(patch.lastStrategy || prev.lastStrategy || ""),
        attempts: (prev.attempts || 0) + (patch.attempt ? 1 : 0),
        exhausted: patch.exhausted !== undefined ? patch.exhausted === true
          : patch.attempt ? false : prev.exhausted === true,
        createdAt: prev.createdAt || now(),
        updatedAt: now(),
      };
      all[key] = cp;
      if (legacyKey) delete all[legacyKey];
      const { saved, error } = saveAll(all);
      return { ...cp, key, checkpointSaved: saved,
        ...(saved ? {} : { checkpointError: error || "save failed" }) };
    },
    clear(request, plan) {
      const all = loadAll();
      delete all[keyFor(request, plan)];
      delete all[legacyKeyFor(request, plan)];
      const { saved, error } = saveAll(all);
      return { checkpointSaved: saved, ...(saved ? {} : { checkpointError: error || "save failed" }) };
    },
  };
}
module.exports = { createStore, keyFor, legacyKeyFor, redact, sanitize, defaultFile };
