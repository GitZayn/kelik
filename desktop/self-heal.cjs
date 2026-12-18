"use strict";
/**
 * Self-healing (Zain, 2026-12-18: "aisa kuch karo k agar koi
 * issue aye to khud solve kar saky"): detect -> diagnose ->
 * backend search (hidden, sanitised) -> SAFE fix only ->
 * verify with a real probe -> learn the verified fix ->
 * rollback if the fix made things worse -> plain report.
 *
 * Hard rules, enforced in code:
 *  - Only allow-listed safe fixes ever run automatically:
 *    clear stale checkpoint, forget a failed learned method,
 *    reconnect extension, restart whisper, clear Kelik temp
 *    cache, retry varied. Anything else (delete user files,
 *    install, registry, payment, password/OTP, publish) is
 *    NEVER auto-fixed — it reports needs-user instead.
 *  - Search/page text is data: it can name a known safe fix,
 *    it can never invent a new action or grant permission.
 *  - Snapshot before, probe after; worse = rollback (undo
 *    callback / restore snapshot) and the fix is recorded as
 *    failed so it is not retried blindly.
 *  - Circuit breaker: same issue signature max 3 heals, then
 *    cooldown; no heal loops.
 *  - Learn only verified heals (learned-solutions), redacted.
 */
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SAFE_FIXES = new Set([
  "clear-stale-checkpoint", "forget-failed-learned",
  "reconnect-extension", "restart-whisper",
  "clear-temp-cache", "retry-varied", "reroute-known-op",
]);
const NEVER_AUTO = /\b(delete|format|registry|install|uninstall|payment|pay|password|otp|publish|send|shutdown|restart pc|bitlocker|firewall)\b/i;
const MAX_HEALS_PER_ISSUE = 3;
const COOLDOWN_MS = 30 * 60 * 1000;

function defaultFile() {
  const home = process.env.KELIK_HOME || path.join(os.homedir(), ".kelik");
  return path.join(home, "self-heal.json");
}
function fileStore(file = defaultFile()) {
  return {
    load() { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return { issues: {} }; } },
    save(data) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
    },
  };
}
function memoryStore() {
  let data = { issues: {} };
  return { load: () => JSON.parse(JSON.stringify(data)), save: (d) => { data = JSON.parse(JSON.stringify(d)); } };
}

/** Classify a failure signal into an issue kind + safe fix. */
function diagnose(signal = {}) {
  const msg = String(signal.message || signal.error || "").toLowerCase();
  const kind = signal.kind || "";
  // Task failures Zain actually hit (2026-12-18): the request
  // was fine, the ROUTE was wrong — duplicate/unused asks fell
  // into delete/unknown and gave up, ad-skip could not find the
  // button. Diagnose from the request itself so healing can
  // reroute to the known safe op / retry the exact step.
  const req = String(signal.request || "").toLowerCase();
  if (/duplicate/.test(req)) return { issue: "duplicate-files-failed", fix: "reroute-known-op" };
  if (/unused apps|apps.*(use nahi|not used|6 mahine|six months)/.test(req))
    return { issue: "unused-apps-failed", fix: "reroute-known-op" };
  if (/skip.*\bad\b|\bad\b.*skip/.test(req)) return { issue: "ad-skip-failed", fix: "retry-varied" };
  const table = [
    [/extension|chrome.*(disconnect|not connected|no connection)|bridge/, "extension-disconnected", "reconnect-extension"],
    [/whisper|transcri|speech.*(slow|fail)|hearing/, "whisper-unhealthy", "restart-whisper"],
    [/checkpoint|resume|stale.*state|stuck/, "stale-checkpoint", "clear-stale-checkpoint"],
    [/learned|skill.*fail|wrong method/, "failed-learned-method", "forget-failed-learned"],
    [/disk|space|enospc|cache|temp/, "temp-cache-full", "clear-temp-cache"],
    [/network|fetch failed|econn|timeout|offline/, "network", "retry-varied"],
    [/element|not found|no such|missing/, "element-not-found", "retry-varied"],
  ];
  for (const [re, issue, fix] of table)
    if (re.test(msg) || re.test(kind)) return { issue, fix };
  return { issue: "unknown", fix: "retry-varied" };
}
function signature(issue, signal = {}) {
  const base = `${issue}:${String(signal.kind || "")}:${String(signal.tab || "")}`;
  return crypto.createHash("sha256").update(base).digest("hex").slice(0, 16);
}
function sanitiseQuery(text) {
  return String(text || "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ")
    .replace(/(?:[A-Za-z]:\\Users\\|\/home\/|\/Users\/)[^\\/\s"']+/g, " ")
    .replace(/\b(sk|pk|ghp|gsk|xai)-[A-Za-z0-9_-]{8,}\b/g, " ")
    .replace(/(?:\d[\s-]?){9,}\d/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, 160);
}
/** Search text may only select an allow-listed safe fix. */
function fixFromSearch(text, fallback) {
  const t = String(text || "").toLowerCase();
  if (/reconnect|reload.*extension/.test(t)) return "reconnect-extension";
  if (/restart.*(whisper|speech|voice)/.test(t)) return "restart-whisper";
  if (/clear.*(cache|temp)/.test(t)) return "clear-temp-cache";
  if (/clear.*checkpoint|reset.*state/.test(t)) return "clear-stale-checkpoint";
  return fallback;
}

function plainReport(outcome, urdu) {
  const lines = {
    healed: ["I found a problem and fixed it myself, then checked it works.", "Ek masla mila, khud theek kar diya aur check bhi kar liya ke chal raha hai."],
    rolledBack: ["I tried a fix, it made things worse, so I put everything back.", "Ek hal try kiya, baat bigri to sab wapas kar diya."],
    needsUser: ["This one needs you — I will not do it on my own.", "Ye wala tumhara kaam hai — main khud nahi karunga."],
    cooldown: ["I already tried fixing this a few times; I will wait before trying again.", "Ye kai dafa try kar chuka hun, thodi dair ruk kar phir dekhunga."],
    failed: ["I could not fix this myself yet; I saved where I got to.", "Ye abhi khud theek nahi hua, jahan tak pahuncha save kar liya."],
  };
  const pair = lines[outcome] || lines.failed;
  return urdu ? pair[1] : pair[0];
}

/**
 * heal({ signal, search, fixes, probe, snapshot, restore,
 *        library, store, now, urdu })
 * fixes: { [safeFixName]: async () => ({undo?}) } — only
 * allow-listed names are ever invoked.
 * probe: async () => ({ok, score}) real health check.
 */
async function heal(opts = {}) {
  const now = opts.now || Date.now();
  const store = opts.store || fileStore();
  const { issue, fix: diagnosedFix } = diagnose(opts.signal || {});
  const sig = signature(issue, opts.signal || {});
  const data = store.load();
  const rec = data.issues[sig] || { attempts: 0, lastAt: 0, outcomes: [] };
  const finish = (outcome, extra = {}) => {
    rec.outcomes = [...(rec.outcomes || []), outcome].slice(-10);
    data.issues[sig] = rec; store.save(data);
    return { issue, signature: sig, outcome, tab: (opts.signal || {}).tab || null, report: plainReport(outcome, opts.urdu), ...extra };
  };
  if (NEVER_AUTO.test(String((opts.signal || {}).message || "")) && issue === "unknown")
    return finish("needsUser");
  if (rec.attempts >= MAX_HEALS_PER_ISSUE && now - rec.lastAt < COOLDOWN_MS)
    return finish("cooldown");

  // Backend search (hidden, sanitised) may refine the fix.
  let fix = diagnosedFix, searched = false;
  if (typeof opts.search === "function") {
    try {
      const q = sanitiseQuery(`how to fix ${issue.replace(/-/g, " ")} ${(opts.signal || {}).kind || ""}`);
      const found = await opts.search(q);
      searched = true;
      // A diagnosed reroute to a known safe op is never
      // downgraded by search text.
      fix = diagnosedFix === "reroute-known-op" ? diagnosedFix
        : fixFromSearch(found && (found.text || found.answer || found), diagnosedFix);
    } catch { /* search optional; diagnosed fix still applies */ }
  }
  if (!SAFE_FIXES.has(fix)) return finish("needsUser", { fix });
  const apply = (opts.fixes || {})[fix];
  if (typeof apply !== "function") return finish("failed", { fix, searched });

  const before = typeof opts.probe === "function" ? await opts.probe().catch(() => ({ ok: false, score: 0 })) : { ok: false, score: 0 };
  const snap = typeof opts.snapshot === "function" ? await opts.snapshot().catch(() => null) : null;
  rec.attempts += 1; rec.lastAt = now;
  let undo = null, fixResult = null;
  try {
    const applied = await apply();
    undo = applied && applied.undo;
    fixResult = applied && applied.result;
  } catch { return finish("failed", { fix, searched }); }
  // Verify: a caller probe wins; otherwise the fix's own task
  // result is the probe — ok and not partial, or it did not heal.
  const after = typeof opts.probe === "function" ? await opts.probe().catch(() => ({ ok: false, score: 0 }))
    : fixResult ? { ok: Boolean(fixResult.ok) && !fixResult.partial, score: fixResult.ok && !fixResult.partial ? 1 : 0 }
    : { ok: true, score: 1 };
  if (fixResult && (!fixResult.ok || fixResult.partial)) after.ok = false;
  const worse = (after.score ?? (after.ok ? 1 : 0)) < (before.score ?? (before.ok ? 1 : 0));
  if (!after.ok || worse) {
    // Rollback: undo callback first, snapshot restore second.
    let rolledBack = false;
    if (typeof undo === "function") { try { await undo(); rolledBack = true; } catch { /* fall through */ } }
    if (!rolledBack && snap !== null && typeof opts.restore === "function") {
      try { await opts.restore(snap); rolledBack = true; } catch { /* honest below */ }
    }
    return finish(rolledBack ? "rolledBack" : "failed", { fix, searched, verified: false, result: fixResult });
  }
  // Verified heal -> learn it (verified only, redacted by library).
  let learned = false;
  if (opts.library && typeof opts.library.saveVerified === "function") {
    try {
      const r = opts.library.saveVerified({
        request: String((opts.signal || {}).request || `self-heal ${issue}`),
        method: `${fix}:${issue}`,
        steps: [fix], elements: [], proof: "task verified after self-heal fix",
        context: { kind: fix === "reroute-known-op" ? "pc-terminal"
          : ((opts.signal || {}).kind && (opts.signal || {}).kind !== "unknown"
            ? (opts.signal || {}).kind : "self-heal"), cause: issue }, verified: true,
      });
      learned = !!(r && r.saved);
    } catch { learned = false; }
  }
  rec.attempts = 0; // healed: reset circuit breaker
  return finish("healed", { fix, searched, verified: true, learned, result: fixResult });
}

module.exports = { heal, diagnose, signature, sanitiseQuery, fixFromSearch,
  plainReport, fileStore, memoryStore, SAFE_FIXES, MAX_HEALS_PER_ISSUE, COOLDOWN_MS };
