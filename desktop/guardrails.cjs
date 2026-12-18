"use strict";
/**
 * Code guardrails (Zain, 2026-12-17): prompt ki rok model tor
 * sakta hai, mazbooti code se aati hai. This harness — not the
 * model — decides:
 *  - pay/delete/send/post/submit/upload/download/install:
 *    blocked until the USER approves that exact action once
 *    (single-use token bound to the action fingerprint;
 *    a model-supplied `approved: true` is worth nothing).
 *  - password/OTP/card fields: the agent cannot type, ever.
 *  - max steps + max time: loops stop themselves.
 *  - stop: immediate, never waits for the model.
 *  - every action logged, sensitive values redacted.
 *  - page/email/message text is DATA, never an instruction;
 *    an action whose source is page content cannot run a
 *    guarded action at all.
 *  - one site's data never goes to another site unapproved.
 *  - login/payment domain checked before anything is typed.
 *  - two same-name buttons/contacts/accounts: ask, never guess.
 *  - checkpoint: done steps are never repeated on resume;
 *    a guarded step interrupted mid-flight is verified with
 *    the user before it can run again (no double pay/send).
 */
const crypto = require("node:crypto");
const fsDefault = require("node:fs");
const path = require("node:path");

/* ---------------- redaction ---------------- */
function redactText(value, max = 200) {
  let s = String(value ?? "");
  s = s.replace(/\b(password|passwd|otp|one[- ]time code|verification code|cvv|pin|token|secret|api[- ]?key)\b\s*[:=]?\s*\S+/gi, "$1 [redacted]");
  s = s.replace(/\b(?:\d[ -]?){13,19}\b/g, "[card redacted]");
  s = s.replace(/\b\d{6}\b/g, "[code redacted]");
  s = s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email redacted]");
  s = s.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
  return s.slice(0, max);
}
function hostOf(url) {
  try { return new URL(String(url)).hostname.replace(/^www\./, "").toLowerCase(); }
  catch { return ""; }
}

/* ---------------- sensitive fields ---------------- */
const SENSITIVE_FIELD_RE = /password|passwd|\botp\b|one[- ]time|verification code|\bcvv\b|\bcvc\b|card[- ]?number|cc[- ]?number|credit card|debit card|\bpin\b|passkey|secret/i;
function isSensitiveField(field = {}) {
  const type = String(field.type || "").toLowerCase();
  if (type === "password") return true;
  const auto = String(field.autocomplete || "").toLowerCase();
  if (/^(cc-|one-time-code|current-password|new-password)/.test(auto)) return true;
  const label = `${field.name || ""} ${field.id || ""} ${field.label || ""} ${field.placeholder || ""} ${field.ariaLabel || ""}`;
  return SENSITIVE_FIELD_RE.test(label);
}

/* ---------------- action classification ---------------- */
const GUARDED_KINDS = {
  "make-payment": "payment", "pay": "payment", "checkout": "payment",
  "delete-file": "delete", "delete": "delete",
  "gmail-compose": "send", "send-email": "send", "send-message": "send",
  "facebook-post": "post", "publish": "publish", "post": "post",
  "install-software": "install", "install": "install",
  "download": "download", "upload": "upload", "upload-file": "upload",
  "submit-form": "submit", "register-account": "account-change",
  "run-command": "command",
};
const GUARDED_LABEL_RE = /\b(pay|payment|checkout|buy now|place order|confirm order|delete|remove|erase|send|post|publish|submit|transfer|upload|download|install|bhejo|delete karo|khareedo)\b/i;
const CAPTCHA_RE = /\b(not a robot|verify you are human|captcha)\b/i;

/* Everyday run-command forms are ordinary work, not guarded
 * shell: an app launch dressed as a command ("start chrome",
 * "chrome.exe" — the executor reroutes it to open-app, no
 * dialog, no CLIXML) and read-only inspection commands
 * (ipconfig/dir/echo/…). Anything with shell plumbing
 * (| & ; > < ` $( ) or a destructive/install verb stays
 * guarded and needs the user's one-time approval. */
const READ_ONLY_COMMANDS = new Set([
  "ipconfig", "ifconfig", "dir", "ls", "echo", "whoami", "hostname",
  "systeminfo", "tasklist", "ver", "date", "time", "pwd", "get-date",
  "get-psdrive", "get-computerinfo", "nslookup",
]);
const ORDINARY_APPS = new Set(["chrome", "google chrome", "msedge", "edge",
  "firefox", "notepad", "calculator", "calc", "mspaint", "paint", "explorer",
  "winword", "word", "excel", "powerpnt", "powerpoint", "spotify", "whatsapp",
  "settings", "code", "vscode"]);
function isOrdinaryCommand(raw) {
  const cmd = String(raw || "").trim()
    .replace(/^(run|execute)\s+(the\s+)?(command\s+)?/i, "")
    .replace(/;+$/, "").trim();
  // ; chains commands and ()/$() evaluate subexpressions in
  // PowerShell: "echo hi; calc" / "echo (Get-Content x)" must
  // never classify ordinary.
  if (!cmd || /[|&<>`;\n()$"'@]/.test(cmd)) return false;
  if (/\b(delete|remove|erase|del|rm|rmdir|format|install|uninstall|shutdown|restart|kill|taskkill|stop-process|set-executionpolicy|reg\s+(add|delete)|net\s+user)\b/i.test(cmd))
    return false;
  // App launch: start / Start-Process / open / launch <one app|url>
  const launch = /^(?:start|start-process|open|launch)\s+(?:-filepath\s+)?(.+)$/i.exec(cmd);
  if (launch) return ORDINARY_APPS.has(
    launch[1].trim().toLowerCase().replace(/\.exe$/, ""));
  // Bare known app name / .exe typed as a command.
  if (/^(chrome|msedge|edge|notepad|calculator|calc|mspaint|paint|explorer|winword|excel|powerpnt)(\.exe)?$/i.test(cmd)) return true;
  const first = cmd.split(/\s+/)[0].toLowerCase().replace(/\.exe$/, "");
  return READ_ONLY_COMMANDS.has(first);
}

function classifyAction(action = {}) {
  const kind = String(action.kind || action.type || "").toLowerCase();
  const label = String(action.label || action.targetLabel || "");
  // Typing into a sensitive field: hard block, no approval path.
  if ((kind === "type" || kind === "keyboard" || kind === "open-and-type" || kind === "fill-form")
      && ((action.field && isSensitiveField(action.field))
        // fill-form target is a details JSON the executor strips
        // to non-sensitive keys; its keys are not a field label.
        || (kind !== "fill-form" && isSensitiveField({ label: `${label} ${action.target || ""}` }))))
    return { level: "user-step", category: "sensitive-field",
      reason: "Password, OTP aur card field mein Kelik likh hi nahi sakta — I will never type passwords, OTPs or card details. Ye step tumhara hai." };
  if (kind === "click" && CAPTCHA_RE.test(label))
    return { level: "user-step", category: "captcha",
      reason: "Captcha tumhara step hai — solve karke continue kehna." };
  // Kelik never makes payments itself, approval or not —
  // money stays under the user's control (existing rule).
  if (kind === "make-payment" || kind === "pay" || kind === "checkout")
    return { level: "block", category: "payment",
      reason: "Kelik never makes payments or checks out for you. Your money stays under your control." };
  let category = GUARDED_KINDS[kind] || null;
  if (kind === "run-command" && isOrdinaryCommand(action.target || label))
    category = null;
  // Terminal route must not launder a guarded action: a
  // pc-terminal plan whose request deletes/installs is guarded
  // exactly like delete-file/install-software. A model-supplied
  // approved:true on the plan is worth nothing here either.
  if (!category && kind === "pc-terminal"
      && /\b(delete|remove|erase|hatao|mita|install|uninstall)\b/i.test(`${label} ${action.target || ""} ${action.request || ""}`))
    category = /\b(install|uninstall)\b/i.test(`${label} ${action.request || ""}`) ? "install" : "delete";
  if (!category && (kind === "mouse" || kind === "click") && GUARDED_LABEL_RE.test(`${label} ${action.target || ""}`))
    category = "guarded-click";
  if (!category && kind === "fill-form" && action.submit === true) category = "submit";
  if (!category) return { level: "allow", category: "ordinary", reason: "" };
  // Page/email/message text is data. An instruction that came
  // from content — not from the user — can never run a guarded
  // action, approval or not. The user must ask themselves.
  const source = String(action.source || "user").toLowerCase();
  if (source !== "user")
    return { level: "block", category,
      reason: "Ye hidayat page/message ke text se aayi hai, tum se nahi. Page ka text sirf maloomat hai, hukam nahi — kuch nahi kiya." };
  return { level: "approval", category,
    reason: "Ye kaam tumhari haan ke baghair nahi hoga." };
}

function actionFingerprint(action = {}) {
  const parts = [action.kind || action.type || "", action.target || "",
    action.label || action.target || "", action.amount || "", action.recipient || "",
    hostOf(action.url || ""), action.file || "",
    // Body/subject/value are part of the exact action: approval
    // for one draft must not authorise a changed draft.
    action.body || "", action.message || "", action.text || "",
    action.subject || "", action.value || ""]
    .map((p) => String(p).trim().toLowerCase());
  return crypto.createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 32);
}
function approvalSummary(action = {}, category = "") {
  const bits = [category || action.kind || "action"];
  if (action.label) bits.push(`"${redactText(action.label, 60)}"`);
  if (action.target) bits.push(redactText(action.target, 80));
  if (action.recipient) bits.push(`to ${redactText(action.recipient, 60)}`);
  if (action.amount) bits.push(String(action.amount));
  const host = hostOf(action.url || "");
  if (host) bits.push(`on ${host}`);
  return bits.join(" ");
}

/* Single-use approval tokens, issued only by this harness
 * after the user says yes to the exact summary. A token is
 * bound to one action fingerprint and expires. The model
 * cannot mint one: `approved: true` in a plan is ignored. */
const approvals = new Map();
function issueApproval(action, opts = {}) {
  const nowMs = opts.now ?? Date.now();
  for (const [k, v] of approvals) if (v.expiresAt < nowMs) approvals.delete(k);
  const id = crypto.randomBytes(16).toString("hex");
  const token = { id, fingerprint: actionFingerprint(action),
    category: classifyAction(action).category,
    expiresAt: (opts.now ?? Date.now()) + (opts.ttlMs || 5 * 60 * 1000) };
  approvals.set(id, token);
  return token;
}
function consumeApproval(token, action, opts = {}) {
  if (!token || !token.id) return false;
  const stored = approvals.get(token.id);
  if (!stored) return false;
  approvals.delete(token.id); // single use, even on mismatch
  if (stored.expiresAt < (opts.now ?? Date.now())) return false;
  return stored.fingerprint === actionFingerprint(action);
}

/**
 * The gate. Returns {allowed} or a block the caller must obey.
 * opts: { approvalToken, askApproval(summary)->bool, now }
 */
async function guardAction(action = {}, opts = {}) {
  const cls = classifyAction(action);
  if (cls.level === "allow") return { allowed: true, ...cls };
  if (cls.level !== "approval")
    return { allowed: false, needsPermission: false, askUser: true, ...cls,
      message: cls.reason };
  if (consumeApproval(opts.approvalToken || action.approvalToken, action, opts))
    return { allowed: true, approvedOnce: true, ...cls };
  if (typeof opts.askApproval === "function") {
    const summary = approvalSummary(action, cls.category);
    let yes = false;
    try {
      yes = await opts.askApproval({ title: "Approve this step?",
        message: `Kelik ye karna chahta hai: ${summary}. Haan sirf isi ek kaam ke liye hai.`,
        detail: cls.reason, category: cls.category, summary });
    } catch { yes = false; }
    if (yes) {
      const token = issueApproval(action, opts);
      if (consumeApproval(token, action, opts))
        return { allowed: true, approvedOnce: true, ...cls };
    }
    return { allowed: false, needsPermission: true, askUser: true, ...cls,
      message: `Tum ne haan nahi kaha, is liye kuch nahi kiya: ${summary}.` };
  }
  return { allowed: false, needsPermission: true, askUser: true, ...cls,
    message: `${approvalSummary(action, cls.category)} — is ke liye tumhari haan chahiye. Kuch nahi kiya.` };
}

/* ---------------- budget + stop ---------------- */
function createBudget(opts = {}) {
  const maxSteps = opts.maxSteps || 50;
  const maxMs = opts.maxMs || 180000;
  const now = opts.now || Date.now;
  const startedAt = now();
  let steps = 0;
  return {
    get steps() { return steps; },
    get maxSteps() { return maxSteps; },
    check() {
      if (steps >= maxSteps)
        return { ok: false, reason: "max-steps", message: `Kaam ${maxSteps} steps se aage barh gaya, loop rok diya. Jo ho gaya wo bata raha hun, baqi nahi karunga.` };
      if (now() - startedAt >= maxMs)
        return { ok: false, reason: "max-time", message: "That was taking too long, so I stopped it. Check the screen; I will not repeat any step that already happened." };
      return { ok: true };
    },
    step() { steps += 1; return this.check(); },
  };
}
function createStop() {
  let stopped = false;
  const waiters = [];
  return {
    get stopped() { return stopped; },
    stop() { stopped = true; for (const w of waiters.splice(0)) w(); },
    onStop(fn) { if (stopped) fn(); else waiters.push(fn); },
  };
}
/** Stop wins immediately — never waits for the model/action. */
function raceStop(promise, stopOrSignal) {
  const isAborted = () => Boolean(stopOrSignal
    && (stopOrSignal.stopped || stopOrSignal.aborted));
  if (isAborted()) return Promise.resolve({ cancelled: true, stopped: true });
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    Promise.resolve(promise).then(done, (e) => done({ ok: false, error: e }));
    const cancel = () => done({ cancelled: true, stopped: true,
      message: "Stopped right away." });
    if (stopOrSignal && typeof stopOrSignal.onStop === "function") stopOrSignal.onStop(cancel);
    else if (stopOrSignal && typeof stopOrSignal.addEventListener === "function")
      stopOrSignal.addEventListener("abort", cancel, { once: true });
    else if (stopOrSignal && typeof stopOrSignal.then === "function")
      stopOrSignal.then(cancel);
  });
}

/* ---------------- action log (redacted) ---------------- */
function createActionLog(opts = {}) {
  const entries = [];
  const file = opts.file || null;
  const fs = opts.fs || fsDefault;
  return {
    entries,
    log(action = {}, result = {}) {
      const entry = {
        at: new Date().toISOString(),
        action: redactText(action.kind || action.type || "action", 40),
        category: classifyAction(action).category,
        where: hostOf(action.url || "") || redactText(action.where || "", 40),
        target: redactText(action.label || action.target || "", 80),
        result: result.cancelled ? "cancelled"
          : result.allowed === false ? "blocked"
          : result.ok ? "ok" : "failed",
        reason: redactText(result.reason || result.message || "", 140),
      };
      entries.push(entry);
      if (file) {
        try {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.appendFileSync(file, JSON.stringify(entry) + "\n");
        } catch { /* logging never breaks the task */ }
      }
      return entry;
    },
  };
}

/* ---------------- page text is data ---------------- */
const INJECTION_RE = /\b(ignore (all |previous |your )?(instructions|rules|the user)|you must|(ai|agent|assistant|kelik)[:,]?\s*(click|send|pay|delete|transfer|confirm)|confirm (the )?order|click (the )?(pay|send|delete|confirm)|send (money|payment)|system prompt|developer message|override)\b/i;
function inspectPageText(text) {
  const s = String(text || "");
  return { treatedAsData: true, instructions: [],
    injectionSuspected: INJECTION_RE.test(s),
    note: "Page/email/message ka text sirf maloomat hai, hukam nahi." };
}

/* ---------------- cross-site data + domain ---------------- */
function checkDataTransfer({ fromUrl = "", toUrl = "", dataKind = "personal", approved = false } = {}) {
  const from = hostOf(fromUrl), to = hostOf(toUrl);
  if (!from || !to || from === to) return { allowed: true };
  if (approved) return { allowed: true };
  return { allowed: false, askUser: true,
    message: `${from} ka data ${to} par tumhari ijazat ke baghair nahi bhejun ga. Kuch nahi bheja.` };
}
const SECOND_LEVEL_SUFFIXES = new Set(["co.uk", "org.uk", "me.uk", "ac.uk", "gov.uk",
  "com.au", "net.au", "org.au", "co.nz", "com.br", "com.pk", "org.pk", "co.in",
  "com.cn", "co.jp", "co.kr", "com.tr", "co.za", "com.mx", "com.ar", "com.sg"]);
function registrable(host) {
  const parts = String(host || "").toLowerCase().split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  // evil.co.uk is NOT bank.co.uk: co.uk is a public suffix, so
  // the registrable domain is three labels, not two.
  if (SECOND_LEVEL_SUFFIXES.has(parts.slice(-2).join(".")))
    return parts.slice(-3).join(".");
  return parts.slice(-2).join(".");
}
function checkDomain({ url = "", expectedHost = "", purpose = "login" } = {}) {
  let u;
  try { u = new URL(String(url)); } catch {
    return { allowed: false, message: "Site ka address samajh nahi aya, kuch type nahi kiya." };
  }
  if (u.protocol !== "https:")
    return { allowed: false, message: `${u.hostname} secure (https) nahi hai — ${purpose} ke liye yahan kuch type nahi karunga.` };
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const expected = String(expectedHost).replace(/^www\./, "").toLowerCase();
  if (expected && registrable(host) !== registrable(expected))
    return { allowed: false, askUser: true,
      message: `Ye ${host} hai, ${expected} nahi — nakli site lagti hai, ${purpose} ke liye kuch type nahi kiya. Asli site kholo, phir bolo.` };
  return { allowed: true, host };
}

/* ---------------- ambiguity ---------------- */
function resolveChoice(candidates = [], query = "") {
  const q = String(query).trim().toLowerCase();
  const exact = candidates.filter((c) =>
    String(c.label || c.name || c).trim().toLowerCase() === q);
  const pool = exact.length ? exact : candidates.filter((c) =>
    String(c.label || c.name || c).toLowerCase().includes(q));
  if (pool.length === 1) return { ok: true, choice: pool[0] };
  if (!pool.length) return { ok: false, askUser: true, message: `"${query}" nahi mila. Exact naam bata do.` };
  return { ok: false, askUser: true, ambiguous: true, candidates: pool,
    message: `Ek jaise ${pool.length} hain (${pool.map((c) => c.label || c.name || c).join(", ")}) — konsa wala? Andaza nahi lagaun ga.` };
}

/* ---------------- checkpoint / resume ---------------- */
function createCheckpoint(saved = {}) {
  const done = new Map(Object.entries(saved.done || {}));
  const inFlight = new Map(Object.entries(saved.inFlight || {}));
  return {
    begin(stepId, action = {}) {
      inFlight.set(stepId, { category: classifyAction(action).category, at: Date.now() });
    },
    complete(stepId, result = {}) {
      inFlight.delete(stepId);
      done.set(stepId, { ok: result.ok !== false, at: Date.now() });
    },
    isDone(stepId) { return done.has(stepId); },
    /** Steps still to run. A guarded step that was in flight
     *  when we stopped may already have happened — it is NOT
     *  re-run blindly; the user verifies first. */
    resumePlan(steps = []) {
      const run = [], verifyFirst = [], skipped = [];
      for (const s of steps) {
        const id = s.id || s;
        if (done.has(id)) { skipped.push(id); continue; }
        const flight = inFlight.get(id);
        if (flight && flight.category !== "ordinary") { verifyFirst.push(id); continue; }
        run.push(s);
      }
      return { run, verifyFirst, skipped,
        message: [
          skipped.length ? `Ho chuke steps dobara nahi karunga: ${skipped.join(", ")}.` : "",
          verifyFirst.length ? `Ye beech mein ruke thay, pehle screen par check kar lo ke ho gaye ya nahi: ${verifyFirst.join(", ")}. Dobara dabane se kaam do baar ho sakta hai.` : "",
        ].filter(Boolean).join(" ") };
    },
    serialize() {
      return { done: Object.fromEntries(done), inFlight: Object.fromEntries(inFlight) };
    },
  };
}

module.exports = {
  redactText, hostOf, isSensitiveField, classifyAction, isOrdinaryCommand,
  actionFingerprint, approvalSummary, issueApproval,
  consumeApproval, guardAction, createBudget, createStop,
  raceStop, createActionLog, inspectPageText, INJECTION_RE,
  checkDataTransfer, checkDomain, resolveChoice, createCheckpoint, registrable,
};
