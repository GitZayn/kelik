"use strict";
/** Persistent recovery checkpoints (Zain: "kuch nhi kar pata to
 * har man leta hai"). A failed task keeps what was already tried
 * locally, so resume continues from the next safe strategy —
 * never from step one, never repeating a done/irreversible step.
 * Local only, secrets/private identifiers redacted, 7-day TTL. */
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
function keyFor(request, plan) {
  const base = `${(plan && plan.kind) || "unknown"}::${redact(request).toLowerCase().replace(/\s+/g, " ").trim()}`;
  return crypto.createHash("sha256").update(base).digest("hex").slice(0, 32);
}
function defaultFile() {
  const home = process.env.KELIK_HOME || path.join(os.homedir(), ".kelik");
  return path.join(home, "recovery-checkpoints.json");
}
function createStore(opts = {}) {
  const file = opts.file === null ? null : (opts.file || defaultFile());
  const now = opts.now || (() => Date.now());
  const ttlMs = opts.ttlMs || 7 * 24 * 3600 * 1000;
  let memory = opts.memory || {};
  function loadAll() {
    if (!file) return memory;
    try { return JSON.parse(fs.readFileSync(file, "utf8")) || {}; } catch { return {}; }
  }
  function saveAll(all) {
    // Prune expired + cap size.
    const entries = Object.entries(all)
      .filter(([, v]) => v && now() - (v.updatedAt || 0) < ttlMs)
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0)).slice(0, 50);
    const pruned = Object.fromEntries(entries);
    if (!file) { memory = pruned; return pruned; }
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(pruned, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch {}
    return pruned;
  }
  return {
    file,
    get(request, plan) {
      const all = loadAll(); const key = keyFor(request, plan);
      const cp = all[key];
      if (!cp || now() - (cp.updatedAt || 0) >= ttlMs) return null;
      return { ...cp, key };
    },
    save(request, plan, patch = {}) {
      const all = loadAll(); const key = keyFor(request, plan);
      const prev = all[key] || {};
      const cp = {
        request: redact(request), kind: (plan && plan.kind) || "unknown",
        target: redact(plan && plan.target),
        tried: [...new Set([...(prev.tried || []), ...(patch.tried || [])])].slice(-30),
        findings: [...new Set([...(prev.findings || []), ...(patch.findings || [])].map((f) => redact(f).slice(0, 900)))].slice(-8),
        queries: [...new Set([...(prev.queries || []), ...(patch.queries || [])])].slice(-20),
        failures: [...(prev.failures || []), ...(patch.failures || []).map(redact)].slice(-12),
        completedSteps: [...new Set([...(prev.completedSteps || []), ...(patch.completedSteps || [])])].slice(-20),
        lastStrategy: patch.lastStrategy || prev.lastStrategy || "",
        updatedAt: now(),
      };
      all[key] = cp; saveAll(all);
      return { ...cp, key };
    },
    clear(request, plan) {
      const all = loadAll(); delete all[keyFor(request, plan)]; saveAll(all);
    },
  };
}
module.exports = { createStore, keyFor, redact, defaultFile };
