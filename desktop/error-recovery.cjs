"use strict";
/**
 * Error recovery + unknown-task learning (Zain 2026-12-17):
 * "on error Kelik finds solution itself; unknown task ->
 * search internet in backend (user doesn't see search), read,
 * come back and do it. Must not say no or show raw error."
 *
 * Loop: diagnose -> backend web search (hidden) -> apply fix
 * -> retry with a varied strategy -> verify. User sees only
 * plain progress + result; raw errors are logged, not shown.
 * Hard stops ONLY: user stop, permission for dangerous /
 * send / pay / delete, password/OTP secure card, hard
 * captcha, payment approval. Learned solutions are saved so
 * the same problem is fixed instantly next time.
 */
const fs = require("fs");
const path = require("path");

const HARD_STOP = /\b(permission|allow once|secure card|password|otp|two-factor|passkey|captcha|payment|pay now|card details|approve|ijazat)\b/i;
const RISKY_KINDS = new Set(["delete-file", "install-software", "make-payment", "publish", "use-login", "register-account"]);

function isHardStop(result, plan) {
  if (!result) return false;
  if (result.needsPermission || result.secureCardRequest || result.cancelled) return true;
  if (plan && RISKY_KINDS.has(plan.kind)) return true;
  return HARD_STOP.test(String(result.message || ""));
}

/** Plain words for the user — never a raw error/stack. */
function plainProgress(step, urdu) {
  const lines = {
    diagnose: ["One moment — checking what went wrong.", "Ek minute — dekh raha hun masla kya hai."],
    search: ["Looking up a fix.", "Hal dhund raha hun."],
    retry: ["Trying another way.", "Dusre tareeke se try kar raha hun."],
    learned: ["Found a fix that worked — saved it for next time.", "Hal mil gaya aur save kar liya, agli dafa foran hoga."],
    giveup: ["I tried a few ways and it still isn't working. Tell me the exact name/screen and I'll continue from there.",
             "Kai tareeke try kiye, abhi nahi hua. Sahi naam ya screen bata do, wahin se aage karunga."],
  };
  const pair = lines[step] || lines.retry;
  return urdu ? pair[1] : pair[0];
}

function loadLearned(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; }
}
function saveLearned(file, data) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 1));
  } catch { /* learning is best-effort, never blocks the task */ }
}
function problemKey(request, plan, errorText) {
  const kind = (plan && plan.kind) || "unknown";
  const sig = String(errorText || "").toLowerCase()
    .replace(/[0-9a-f]{8,}/g, "#").replace(/\d+/g, "#").slice(0, 80);
  return `${kind}::${sig}`;
}

/**
 * recover({request, plan, firstResult, attempt, search,
 *          learnedFile, onProgress, log, maxAttempts})
 * attempt(strategy, hint) -> result {ok, message, ...}
 * search(query) -> {answer} hidden backend web search.
 */
async function recover(opts) {
  const { request, plan, firstResult, attempt, search, learnedFile, onProgress, log } = opts;
  const maxAttempts = opts.maxAttempts || 3;
  const urdu = /\b(karo|kholo|nahi|mera|meri|hai|chalao)\b/i.test(request || "");
  const progress = [];
  const say = (step) => {
    const line = plainProgress(step, urdu);
    progress.push(line);
    if (typeof onProgress === "function") { try { onProgress(line, step); } catch {} }
  };
  const rawLog = (msg) => { if (typeof log === "function") { try { log(msg); } catch {} } };

  if (firstResult && firstResult.ok) return { result: firstResult, recovered: false, progress };
  if (isHardStop(firstResult, plan))
    return { result: firstResult, recovered: false, hardStop: true, progress };

  const learned = learnedFile ? loadLearned(learnedFile) : {};
  const key = problemKey(request, plan, firstResult && firstResult.message);
  rawLog(`recovery start key=${key} raw=${String(firstResult && firstResult.message || "").slice(0, 300)}`);

  // Known fix from last time: apply first, no search needed.
  const strategies = [];
  if (learned[key]) strategies.push({ name: "learned", hint: learned[key].hint });
  strategies.push({ name: "retry" });
  strategies.push({ name: "alternate" });

  say("diagnose");
  let hint = learned[key] ? learned[key].hint : "";
  let searched = false;
  let last = firstResult;

  for (let i = 0; i < Math.min(maxAttempts, strategies.length + 1); i++) {
    const strategy = strategies[i] || { name: "searched-fix", hint };
    // Before the last attempt, search the backend (hidden).
    if (!searched && i >= 1 && typeof search === "function") {
      searched = true;
      say("search");
      try {
        const q = `how to fix: ${String(request || "").slice(0, 120)} ${(plan && plan.kind) || ""} ${String(last && last.message || "").slice(0, 120)}`;
        const found = await search(q);
        if (found && found.answer) {
          hint = String(found.answer).slice(0, 600);
          rawLog(`recovery search hint=${hint.slice(0, 200)}`);
        }
      } catch (e) { rawLog(`recovery search failed ${String(e.message || e)}`); }
    }
    say("retry");
    try {
      last = await attempt(strategy.name, strategy.hint || hint);
    } catch (e) {
      rawLog(`recovery attempt ${strategy.name} threw ${String(e.message || e)}`);
      last = { ok: false, message: String(e.message || e) };
    }
    if (last && last.ok) {
      if (learnedFile) {
        learned[key] = { hint: strategy.hint || hint || strategy.name, strategy: strategy.name,
          request: String(request || "").slice(0, 160), at: Date.now() };
        saveLearned(learnedFile, learned);
      }
      say("learned");
      return { result: last, recovered: true, strategy: strategy.name, progress };
    }
    if (isHardStop(last, plan))
      return { result: last, recovered: false, hardStop: true, progress };
  }

  // Honest give-up in plain words; raw error stays in the log.
  rawLog(`recovery gave up key=${key} raw=${String(last && last.message || "").slice(0, 300)}`);
  return {
    result: { ok: false, message: plainProgress("giveup", urdu),
      verification: { verified: false, evidence: "recovery loop exhausted; raw error logged, not shown" } },
    recovered: false, progress,
  };
}

/** Unknown task: search backend first, then attempt with hint. */
async function learnUnknown(opts) {
  const { request, search, attempt, onProgress } = opts;
  const urdu = /\b(karo|kholo|nahi|mera|meri|hai)\b/i.test(request || "");
  if (typeof onProgress === "function") {
    try { onProgress(plainProgress("search", urdu), "search"); } catch {}
  }
  let hint = "";
  if (typeof search === "function") {
    try {
      const found = await search(`how to: ${String(request || "").slice(0, 160)}`);
      if (found && found.answer) hint = String(found.answer).slice(0, 600);
    } catch { /* attempt without hint */ }
  }
  return attempt("unknown-learned", hint);
}

module.exports = { recover, learnUnknown, isHardStop, plainProgress, problemKey };
