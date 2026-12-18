"use strict";
/**
 * Kelik desktop local server.
 *
 * Serves the exact Kelik Voice interface the CLI serves
 * (`kelik voice-app`): the page and the session logic come from
 * dist/agent/voice-interface.js, injected by main.cjs. This file
 * only owns the HTTP shell, bound to 127.0.0.1, so the desktop
 * window and the browser page can never drift apart.
 *
 * Routes: `/` voice page, `/settings` graphical Settings page
 * (inside Kelik — never the raw JSON file in an external editor),
 * `POST /api/voice`, `GET|POST /api/settings`,
 * `POST /api/listen` (Windows' built-in speech recognizer; 501
 * elsewhere so the page falls back to browser speech).
 *
 * Honest contract, same as the CLI: an approved PC action is
 * returned as a plan for the host. Nothing here runs PC actions
 * and nothing pretends one ran. Permission decisions stay in the
 * voice session (deny by default, Allow once / Deny, once only).
 */
const { createServer } = require("node:http");
const { cleanUserError, cleanUserMessage } = require("./error-log.cjs");
const { createTaskManager } = require("./task-manager.cjs");
const { secureCards: defaultSecureCards } = require("./secure-password.cjs");
const { createRobotHandler } = require("./robot-server.cjs");
const pcTerminal = require("./pc-terminal.cjs");
const errorRecovery = require("./error-recovery.cjs");
const selfHeal = require("./self-heal.cjs");
const workTabs = require("./work-tabs.cjs");
const reelsWatch = require("./reels-watch.cjs");
const videoEditing = require("./video-editing.cjs");
const autoUpdate = require("./auto-update.cjs");
const guardrails = require("./guardrails.cjs");
// Secret-word workflow functions (set/change/evaluate) live
// in workflow.cjs; require defensively so an older workflow
// build still works through the local fallback below, which
// mirrors the same rules. Either way plain secret words are
// never stored, logged, shown, or put in chat history.
let workflow = null;
try { workflow = require("./workflow.cjs"); } catch { workflow = null; }
const nodeCrypto = require("node:crypto");
const assistant = require("./assistant-features.cjs");
const discovery = require("./discovery-engine.cjs");
const skillsModule = require("./skills.cjs");
const apiKeys = require("./api-keys.cjs");
const learnedSolutions = require("./learned-solutions.cjs");
const twoPlayer = require("./two-player-games.cjs");
const scene3d = require("./scene3d.cjs");
let lastScenePrompt = null; // follow-ups: "classroom", "banao"
let gameState = twoPlayer.freshState();
try { const fs2=require("node:fs"); const gf=require("node:path").join(process.env.KELIK_HOME||require("node:path").join(require("node:os").homedir(),".kelik"),"games.json"); const saved=JSON.parse(fs2.readFileSync(gf,"utf8")); if(saved&&saved.score) gameState=saved; } catch {}
function saveGames(){ try { const fs2=require("node:fs"); const dir=process.env.KELIK_HOME||require("node:path").join(require("node:os").homedir(),".kelik"); fs2.mkdirSync(dir,{recursive:true}); fs2.writeFileSync(require("node:path").join(dir,"games.json"), JSON.stringify(gameState)); } catch {} }
// Scheduled tasks/reminders tick while Kelik is open. Due items
// are DELIVERED: pending queue for the chat UI (poll + ack),
// plus host callback (Electron notification + sound). A due
// reminder sitting unread in a file is not delivered (Zain PC:
// 2-minute reminder never arrived).
const reminderListeners = new Set();
function tickReminders() {
  try {
    const due = assistant.dueSchedules();
    for (const s of due) {
      const note = { id: `due-${s.id}-${s.nextAt || Date.now()}`,
        text: s.kind === "reminder" ? `Reminder: ${s.task}` : `Scheduled task due: ${s.task}`,
        task: s.task, kind: s.kind, at: Date.now(),
        overdue: Boolean(s.nextAt && Date.now() - s.nextAt > 90000) };
      for (const fn of reminderListeners) { try { fn(note); } catch {} }
    }
    return due;
  } catch { return []; }
}
setInterval(tickReminders, 5000).unref?.();
const os = require("node:os");
const path = require("node:path");

function withTimeout(promise, ms, label) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error(label + " timed out after " + Math.round(ms/1000) + " seconds.");
      e.timedOut = true; // caller must NOT retry/fall through:
      reject(e);          // the work may still act in background
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
const isTimeout = (e) => Boolean(e && (e.timedOut || /timed out/.test(String(e.message || ""))));
function readBody(req, done, limit = 262144) {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > limit) req.destroy();
  });
  req.on("end", () => done(body));
}


/* ---------- Secret words for guarded voice/chat approval ----------
 * Zain approved 2026-12-17. Set/change only in Settings;
 * stored HASHED locally only (scrypt + salt). When set, a
 * normal spoken/typed yes cannot approve a guarded (pending
 * permission) plan: Kelik repeats the exact action and waits
 * for the secret yes-word. Wrong word / silence / unclear =
 * no, max 3 attempts, then it stops. Delete/payment also
 * need the file name / amount repeated. The on-screen Allow
 * once / Deny buttons are unchanged. Not set = the existing
 * approval flow is unchanged. */
const SECRET_WORD_MAX_ATTEMPTS = 3;
const SECRET_YES_RE = /\b(haan|han|yes|yeah|yep|approve|approved|allow|ok|okay|sure|ji|kar do|kardo|go ahead)\b/i;
const SECRET_NO_RE = /\b(nahi|nahin|na|no|nope|deny|mat karo|ruk|ruko|stop|cancel|band karo|naa)\b/i;
const wfFn = (name) => (workflow && typeof workflow[name] === "function" ? workflow[name] : null);

function secretHashShape(h) {
  return Boolean(h && typeof h === "object" && h.algo === "scrypt"
    && typeof h.salt === "string" && /^[0-9a-f]{16,64}$/i.test(h.salt)
    && typeof h.hash === "string" && /^[0-9a-f]{64}$/i.test(h.hash));
}
function storedSecretWords(settings) {
  const sw = settings && settings.secretWords;
  return sw && secretHashShape(sw.yes) && secretHashShape(sw.no)
    ? { yes: sw.yes, no: sw.no } : null;
}
function hashSecretWordLocal(word, salt = nodeCrypto.randomBytes(16).toString("hex")) {
  const clean = String(word || "").trim().toLowerCase();
  if (clean.length < 3) throw new Error("secret word too short");
  return { algo: "scrypt", salt, hash: nodeCrypto.scryptSync(clean, salt, 32).toString("hex") };
}
function verifySecretWordLocal(word, stored) {
  if (!secretHashShape(stored)) return false;
  try {
    const got = nodeCrypto.scryptSync(String(word || "").trim().toLowerCase(), stored.salt, 32);
    const want = Buffer.from(stored.hash, "hex");
    return got.length === want.length && nodeCrypto.timingSafeEqual(got, want);
  } catch { return false; }
}
function verifySecretWord(word, stored) {
  const fn = wfFn("verifySecretWord");
  return fn ? Boolean(fn(word, stored)) : verifySecretWordLocal(word, stored);
}
// Workflow reasons are Roman Urdu; Settings UI is English.
const SECRET_REASON_EN = {
  "Secret words sirf Settings mein set honge, chat/voice se kabhi nahi.":
    "Secret words can only be set in Settings, never by chat or voice.",
  "Secret word sirf Settings mein badlega, chat/voice se kabhi nahi.":
    "Secret words can only be changed in Settings, never by chat or voice.",
  "Dono secret words kam se kam 3 harf ke hon.":
    "Both secret words must be at least 3 characters.",
  "Yes-word aur no-word ek nahi ho sakte.":
    "The secret yes-word and no-word cannot be the same.",
  "Secret word aam haan/na nahi ho sakta — koi apna khaas lafz rakho.":
    "A secret word cannot be a normal yes/no — choose your own special word.",
  "Pehle current secret word ya secure card se tasdeeq karo.":
    "Enter one of your current secret words first to change them.",
};
function secretResultEn(result) {
  if (!result || result.ok) return result;
  return { ...result, reason: SECRET_REASON_EN[result.reason]
    || "Those secret words could not be saved. Check them and try again." };
}
function setSecretWordsLocal({ yesWord = "", noWord = "", via = "" } = {}) {
  if (via !== "settings")
    return { ok: false, reason: "Secret words can only be set in Settings, never by chat or voice." };
  const yes = String(yesWord).trim().toLowerCase();
  const no = String(noWord).trim().toLowerCase();
  if (yes.length < 3 || no.length < 3)
    return { ok: false, reason: "Both secret words must be at least 3 characters." };
  if (yes === no)
    return { ok: false, reason: "The secret yes-word and no-word cannot be the same." };
  if (SECRET_YES_RE.test(yes) || SECRET_NO_RE.test(no)
      || SECRET_NO_RE.test(yes) || SECRET_YES_RE.test(no))
    return { ok: false, reason: "A secret word cannot be a normal yes/no — choose your own special word." };
  const hash = wfFn("hashSecretWord") || hashSecretWordLocal;
  return { ok: true, stored: { yes: hash(yes), no: hash(no) } };
}
function setSecretWords(args) {
  const fn = wfFn("setSecretWords");
  return secretResultEn(fn ? fn(args) : setSecretWordsLocal(args));
}
function changeSecretWords(args) {
  const fn = wfFn("changeSecretWords");
  if (fn) return secretResultEn(fn(args));
  if (!args || args.via !== "settings")
    return { ok: false, reason: "Secret words can only be changed in Settings, never by chat or voice." };
  const currentOk = args.stored
    && (verifySecretWord(args.currentWord || "", args.stored.yes)
      || verifySecretWord(args.currentWord || "", args.stored.no));
  if (!currentOk && !args.secureCardVerified)
    return { ok: false, reason: "Enter one of your current secret words first to change them." };
  return setSecretWordsLocal({ yesWord: args.newYesWord, noWord: args.newNoWord, via: "settings" });
}
function secretWordsInTranscript(transcript, stored) {
  const words = String(transcript || "").toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return {
    words,
    yes: Boolean(stored) && words.some((w) => verifySecretWord(w, stored.yes)),
    no: Boolean(stored) && words.some((w) => verifySecretWord(w, stored.no)),
    redacted: words.map((w) => (stored
      && (verifySecretWord(w, stored.yes) || verifySecretWord(w, stored.no)))
      ? "[secret]" : w).join(" "),
  };
}
/** Exact-action fields for the workflow approval functions. */
function planSecretAction(plan) {
  const kind = String((plan && plan.kind) || "");
  const hay = `${(plan && plan.target) || ""} ${(plan && plan.request) || ""}`;
  // Exact action = what the user actually asked (plan
  // summaries can be generic, e.g. "Got it, doing that now.").
  const action = { kind, text: String((plan && (plan.request || plan.summary)) || hay).slice(0, 300) };
  if (/delete/.test(kind)) {
    const file = hay.match(/([A-Za-z0-9][\w-]*\.[a-z0-9]{2,5})\b/i);
    action.file = file ? file[1] : String((plan && (plan.target || plan.request)) || "").trim();
  }
  if (/payment|pay|checkout/.test(kind)) {
    const withCurrency = hay.match(/(?:£|\$|€|rs\.?|pkr)\s*(\d[\d,]*(?:\.\d+)?)/i)
      || hay.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:£|\$|€|rs\.?|pkr|rupees?|pounds?|dollars?)/i);
    const numbers = hay.match(/\d[\d,]*(?:\.\d+)?/g) || [];
    if (withCurrency) action.amount = withCurrency[1];
    else if (numbers.length) action.amount = numbers[numbers.length - 1];
    const currency = hay.match(/£|\$|€|\brs\.?\b|\bpkr\b/i);
    if (currency) action.currency = currency[0];
  }
  return action;
}
function secretApprovalPrompt(plan, attemptsLeft) {
  const action = planSecretAction(plan);
  const urdu = false; // English-only replies
  const repeat = /delete/.test(action.kind) && action.file
    ? (urdu ? ` Sath mein file ka naam "${action.file}" bhi dohrao.`
            : ` Also repeat the file name "${action.file}".`)
    : (/payment|pay|checkout/.test(action.kind) && action.amount
      ? (urdu ? ` Sath mein raqam "${action.amount}" bhi dohrao.`
              : ` Also repeat the amount "${action.amount}".`)
      : "");
  const tries = typeof attemptsLeft === "number"
    ? (urdu ? ` ${attemptsLeft} koshish baqi hai.` : ` ${attemptsLeft} ${attemptsLeft === 1 ? "try" : "tries"} left.`)
    : "";
  return urdu
    ? `Ijazat chahiye: ${action.text} Aam haan kaafi nahi — apna secret yes-word kaho, ya secret no-word kaho. Ghalat lafz ya khamoshi = na.${repeat}${tries}`
    : `Approval needed: ${action.text} A normal yes is not enough — say your secret yes-word, or your secret no-word. A wrong word or silence counts as no.${repeat}${tries}`;
}
function evaluateSecretApprovalLocal({ action = {}, transcript = "", confidence = null,
    stored = null, attemptsUsed = 0 } = {}) {
  const maxAttempts = SECRET_WORD_MAX_ATTEMPTS;
  const attemptsLeft = Math.max(0, maxAttempts - attemptsUsed - 1);
  const seen = secretWordsInTranscript(transcript, stored);
  const finish = (approved, reason, extra = {}) => ({ approved,
    decision: approved ? "yes" : "no", reason, attemptsLeft,
    stopped: !approved && attemptsLeft === 0,
    logEntry: { kind: "voice-approval", transcript: seen.redacted,
      decision: approved ? "yes" : "no", reason,
      secretWordUsed: approved || seen.redacted.includes("[secret]") },
    ...extra });
  if (!stored) return finish(false, "Secret words are not set in Settings.");
  if (attemptsUsed >= maxAttempts)
    return { approved: false, decision: "no", stopped: true, attemptsLeft: 0,
      reason: "Secret word tries are finished — stopped, nothing will happen.",
      logEntry: { kind: "voice-approval", transcript: seen.redacted,
        decision: "no", reason: "attempts exhausted" } };
  if (!String(transcript || "").trim()) return finish(false, "Silence counts as no.");
  if (confidence != null && Number(confidence) < 0.7)
    return finish(false, "That was not clear enough — unclear counts as no.");
  if (seen.no) return finish(false, "Secret no-word heard — nothing will happen.");
  if (!seen.yes)
    return finish(false, "A normal yes/no is not enough — the secret yes-word is needed. Wrong or missing word counts as no.");
  const kind = String(action.kind || "").toLowerCase();
  if (/delete|payment|pay|checkout/.test(kind) || action.amount) {
    const norm = (x) => String(x).toLowerCase().replace(/[,\s]+/g, " ").trim();
    const t = norm(seen.redacted);
    const fileStem = action.file ? norm(action.file).replace(/\.[a-z0-9]+$/, "") : "";
    const amountDigits = action.amount ? String(action.amount).replace(/[^0-9]/g, "") : "";
    const repeated = (fileStem && t.includes(fileStem))
      || (amountDigits && t.replace(/[^0-9]/g, " ").split(" ").includes(amountDigits));
    if (!repeated)
      return finish(false, /delete/.test(kind)
        ? "Secret word heard, but for delete also repeat the file name."
        : "Secret word heard, but for payment also repeat the amount.",
        { needsRepeat: true });
  }
  return finish(true, "Approved with the secret yes-word, for this exact action only.");
}
function evaluateSecretApproval(args) {
  const fn = wfFn("evaluateSecretVoiceApproval");
  return fn ? fn(args) : evaluateSecretApprovalLocal(args);
}
/**
 * Is this reply an approval attempt for the pending guarded
 * plan, or a fresh command that supersedes it? Stop/cancel
 * always passes through. A fresh longer command passes
 * through (existing behaviour); anything yes/no-like, any
 * reply containing a secret word, silence, or a short reply
 * is an approval attempt and is judged by the secret word.
 */
function isSecretApprovalAttempt(text, stored) {
  const t = String(text == null ? "" : text).trim();
  if (!t) return true; // silence = no
  if (/^(stop|cancel|band karo|rehne do|ruko|ruk jao)\b/i.test(t)) return false;
  const seen = secretWordsInTranscript(t, stored);
  if (seen.yes || seen.no) return true;
  if (/^(yes|yeah|yep|allow|approve|approved|okay|ok|sure|go ahead|do it|haan|han|ji|theek hai|kar do|karo|allow karo|no|nope|deny|don'?t|do not|not now|never|nahi|nahin|na|mat karo)\b/i.test(t))
    return true;
  const words = t.split(/\s+/).filter(Boolean);
  const commandVerb = /^(open|kholo|khol|play|chalao|lagao|search|dhundo|delete|close|band|download|install|type|likho|scroll|subscribe|create|banao|publish|send|bhej|call|message|go|show|tell|batao|check|read|write|make|build|start|launch)$/i;
  return words.length <= 3 && !commandVerb.test(words[0] || "");
}

/**
 * The saved model API key lives only in the local settings
 * file. The settings API never returns it — only whether one
 * is saved and its last 4 characters.
 */
function redactSettings(settings) {
  const copy = JSON.parse(JSON.stringify(settings || {}));
  const key = copy.model && copy.model.apiKey;
  if (copy.model) {
    delete copy.model.apiKey;
    copy.model.apiKeySaved = Boolean(key);
    if (key) copy.model.apiKeyHint = "••••" + String(key).slice(-4);
  }
  if (copy.connectors) for (const c of Object.values(copy.connectors)) { if (c) { delete c.accessToken; delete c.refreshToken; } }
  // Secret words: only set / not set — never plain, never hash.
  copy.voiceApproval = { wordsSet: Boolean(storedSecretWords(copy)) };
  delete copy.secretWords;
  const azureKey = copy.voice && copy.voice.azureKey;
  if (copy.voice) {
    delete copy.voice.azureKey;
    copy.voice.azureKeySaved = Boolean(azureKey);
    if (azureKey) copy.voice.azureKeyHint = "••••" + String(azureKey).slice(-4);
  }
  return copy;
}

/**
 * Merge a settings save with what is stored (mirror of
 * mergeSettingsSave in src/agent/settings.ts): only fields the
 * save carries change — an absent field keeps its stored value,
 * so a partial/page save can never wipe account.accountsUrl,
 * history, learning, long memory or any other field back to
 * defaults. Blank secret-key fields keep the saved key,
 * "__REMOVE__" deletes it. Connector state is server-owned:
 * a save never resurrects a disconnected connector or drops
 * a stored token.
 */
function mergeApiKey(current, incoming) {
  const stored = current && typeof current === "object" ? JSON.parse(JSON.stringify(current)) : {};
  if (!incoming || typeof incoming !== "object") return stored;
  const sections = ["voice", "permissions", "model", "privacy", "account", "learning", "screenLearning", "longMemory"];
  const next = { ...stored };
  for (const [key, value] of Object.entries(incoming)) {
    if (value === undefined || key === "connectors") continue;
    if (sections.includes(key) && value && typeof value === "object" && !Array.isArray(value)) {
      const section = { ...(stored[key] && typeof stored[key] === "object" ? stored[key] : {}) };
      for (const [field, fieldValue] of Object.entries(value)) {
        if (fieldValue !== undefined) section[field] = fieldValue;
      }
      next[key] = section;
    } else {
      next[key] = value;
    }
  }
  next.connectors = stored.connectors || {};
  next.model = next.model && typeof next.model === "object" ? next.model : {};
  if (incoming.model && incoming.model.apiKey === "__REMOVE__") delete next.model.apiKey;
  else if (!next.model.apiKey && stored.model && stored.model.apiKey) next.model.apiKey = stored.model.apiKey;
  next.voice = next.voice && typeof next.voice === "object" ? next.voice : {};
  if (incoming.voice && incoming.voice.azureKey === "__REMOVE__") delete next.voice.azureKey;
  else if (!next.voice.azureKey && stored.voice && stored.voice.azureKey) next.voice.azureKey = stored.voice.azureKey;
  // Secret words are server-owned: new plain words typed in
  // Settings are hashed here before storing (change needs a
  // current word); blank keeps stored hashes; hash objects
  // or the redacted { set } shape from a page/backup are
  // ignored, so a save cannot plant or wipe them. Plain
  // words never survive into the stored settings.
  next.secretWords = storedSecretWords(stored) || undefined;
  const sw = incoming.secretWords && typeof incoming.secretWords === "object"
    ? incoming.secretWords : null;
  const newYes = sw && typeof sw.yesWord === "string" ? sw.yesWord.trim() : "";
  const newNo = sw && typeof sw.noWord === "string" ? sw.noWord.trim() : "";
  if (newYes || newNo) {
    const fail = (reason) => { const e = new Error(reason); e.secretWordError = true; throw e; };
    if (!newYes || !newNo)
      fail("Enter both secret words — a secret yes-word and a secret no-word.");
    const result = next.secretWords
      ? changeSecretWords({ via: "settings", stored: next.secretWords,
          currentWord: typeof sw.currentWord === "string" ? sw.currentWord : "",
          newYesWord: newYes, newNoWord: newNo })
      : setSecretWords({ via: "settings", yesWord: newYes, noWord: newNo });
    if (!result.ok) fail(result.reason);
    next.secretWords = result.stored;
  }
  if (!next.secretWords) delete next.secretWords;
  return next;
}

/**
 * Local API guard. The server binds 127.0.0.1, but any website
 * the user visits can still POST at it (simple-request CSRF)
 * and a rebinding domain can read it as same-origin. So:
 * - Host must be a loopback name (kills DNS rebinding).
 * - Origin/Referer, when a browser sends them, must be this
 *   same loopback origin; Sec-Fetch-Site cross-site is refused.
 * - Mutating /api/* calls from a browser must carry the
 *   per-server local token cookie, set (HttpOnly, SameSite=
 *   Strict) when Kelik serves one of its own pages. A foreign
 *   site cannot read that cookie and Strict keeps it off
 *   cross-site POSTs. Non-browser local clients (no Origin /
 *   Referer / Sec-Fetch headers at all) are already local
 *   processes on the user's PC — the trust boundary here.
 */
function isLoopbackHost(host) {
  const h = String(host || "").trim().toLowerCase();
  return /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/.test(h);
}
function isLoopbackOrigin(value, host) {
  try {
    const u = new URL(String(value));
    // Exact origin, port included: cookies ignore ports and
    // 127.0.0.1:<other-port> is same-site, so any-loopback-port
    // would let another local page CSRF with Kelik's cookie.
    return u.protocol === "http:" && isLoopbackHost(u.host)
      && (!host || u.host.toLowerCase() === String(host).trim().toLowerCase());
  } catch { return false; }
}
function localApiGuard(req, token) {
  if (!isLoopbackHost(req.headers.host)) return { ok: false, status: 403, error: "Kelik only answers on this computer." };
  const origin = req.headers.origin;
  const referer = req.headers.referer || req.headers.referrer;
  const fetchSite = String(req.headers["sec-fetch-site"] || "").toLowerCase();
  if (origin && !isLoopbackOrigin(origin, req.headers.host)) return { ok: false, status: 403, error: "Blocked: that request did not come from Kelik on this computer." };
  if (referer && !isLoopbackOrigin(referer, req.headers.host)) return { ok: false, status: 403, error: "Blocked: that request did not come from Kelik on this computer." };
  // same-site = another port on this host, not Kelik's page.
  if (fetchSite === "cross-site" || fetchSite === "same-site") return { ok: false, status: 403, error: "Blocked: that request did not come from Kelik on this computer." };
  const mutating = !["GET", "HEAD", "OPTIONS"].includes(req.method || "GET");
  const fromBrowser = Boolean(origin || referer || fetchSite);
  if (mutating && fromBrowser && String(req.url || "").startsWith("/api/")) {
    const cookie = String(req.headers.cookie || "").match(/kelik_local_token=([^;]+)/);
    const header = req.headers["x-kelik-token"];
    const presented = header ? String(header) : (cookie ? decodeURIComponent(cookie[1]) : "");
    const a = Buffer.from(String(presented)), b = Buffer.from(String(token || ""));
    if (!token || a.length !== b.length || !nodeCrypto.timingSafeEqual(a, b)) return { ok: false, status: 403, error: "Blocked: reload Kelik on this computer and try again." };
  }
  return { ok: true };
}
/**
 * Knowledge + memory context for the brain goal, assembled ONLY by
 * the voice module's context builder: official knowledge (top
 * retrieved chunks, capped, cited, version-pinned) and the
 * consent-gated long-memory pack stay separately labelled.
 * Knowledge is included only when relevant retrieval found it;
 * memory only when consent is on. The inline fallback below keeps
 * older voice builds honest (memory only, retention-aware).
 * Neither ever goes into web search queries — only the brain goal.
 */
function chatContextPack(text, settings, voice) {
  try {
    if (voice && typeof voice.buildChatContext === "function") {
      return voice.buildChatContext(text, settings, { includeNotFoundKnowledge: false }).text || "";
    }
  } catch {}
  return longMemoryPack(settings, voice);
}
function longMemoryPack(settings, voice) {
  try {
    if (voice && typeof voice.longMemoryContextPack === "function") {
      return voice.longMemoryContextPack(settings) || "";
    }
  } catch {}
  const lm = settings && settings.longMemory;
  if (!lm || lm.consent !== true || !Array.isArray(lm.items) || !lm.items.length) return "";
  const retentionDays = typeof lm.retentionDays === "number" ? lm.retentionDays : 90;
  const lines = lm.items
    .filter((i) => i && typeof i.text === "string" && i.text.trim())
    .filter((i) => !(i.kind === "episodic" && retentionDays > 0 && i.at > 0 && Date.now() - i.at > retentionDays * 86400000))
    .slice(0, 50)
    .map((i) => `- (${i.kind || "fact"}) ${String(i.text).slice(0, 500)}`);
  return lines.length
    ? "Long-term memory (saved by the user on this computer; use only when relevant, never mention it unprompted):\n" + lines.join("\n")
    : "";
}

/** Fallback remember-command parser (voice module normally owns it). */
function parseRememberFallback(text) {
  const t = String(text || "").trim().replace(/^(hey |hi |hello )?(kelik)[, ]*/i, "");
  const m = /^remember(?:\s+that)?\s+(.+)$/i.exec(t)
    || /^(?:yaad rakho|yaad rakhna|yaad kar lo)(?:\s+ke|\s+ki)?\s+(.+)$/i.exec(t)
    || /^(.+?)\s+yaad rakho$/i.exec(t);
  if (!m) return null;
  const item = (m[1] || "").trim().replace(/[.!]+$/, "").trim();
  return item.length >= 3 && !/^(me|that|this|it)$/i.test(item) ? item.slice(0, 500) : null;
}

function json(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

/**
 * options: { settings: { load(), save(next) }, settingsHtml,
 *            listen(language) -> Promise<ListenResult> }
 */
function createKelikDesktopServer(voice, version, onApproved, options = {}) {
  if (!voice || typeof voice.voiceInterfaceHtml !== "function") {
    throw new Error("Kelik desktop: voice interface module is missing. Run npm run build in the Kelik folder first.");
  }
  // Per-chat sessions: pending permission, clarification and
  // task context belong to ONE chat. A single global session
  // leaked them across chats (answer in chat B approved the
  // action asked in chat A) and parallel chats overwrote
  // each other's state.
  const sessions = new Map(); // chatId -> voice session (LRU, capped)
  // Secret-word approval tries per chat, bound to the exact
  // pending plan; reset on approve/deny/stop/new plan.
  const secretAttempts = new Map(); // chatId -> { planKey, used }
  const loadStoredSecretWords = () => {
    try { return options.settings ? storedSecretWords(options.settings.load()) : null; }
    catch { return null; }
  };
  let lastChatId = null;
  function sessionFor(chatId) {
    const key = chatId || "default";
    if (sessions.has(key)) {
      const existing = sessions.get(key);
      sessions.delete(key); sessions.set(key, existing);
      return existing;
    }
    if (sessions.size >= 50) sessions.delete(sessions.keys().next().value);
    const fresh = voice.createVoiceSession();
    sessions.set(key, fresh);
    return fresh;
  }
  function saveSession(chatId, next) { sessions.set(chatId || "default", next); }
  // Resolve the chat a turn belongs to. No chatId = a NEW
  // chat (never silently the most recent one — that merged
  // new chats into old history). A stale/deleted chatId also
  // starts fresh instead of resurrecting its context.
  // Permission answers without a chatId continue the last chat.
  // Privacy toggle, enforced: "Save voice history" OFF means
  // no chat turn (text or image preview) is written to disk.
  const saveHistoryOn = () => {
    try {
      const st = options.settings ? options.settings.load() : null;
      return !(st && st.privacy && st.privacy.saveHistory === false);
    } catch { return true; }
  };
  const appendChat = (id, ...args) => {
    if (!options.chats || !saveHistoryOn()) return { id: id || null };
    return options.chats.append(id, ...args);
  };
  function resolveChatId(given, isAnswer) {
    if (!options.chats || !saveHistoryOn()) return given || (isAnswer ? lastChatId : null);
    if (given && options.chats.get(given)) return given;
    if (!given && isAnswer && lastChatId && options.chats.get(lastChatId)) return lastChatId;
    try { return options.chats.create().id; } catch { return given || null; }
  }
  // Parallel tasks, separate tabs (Zain loop fix): each command
  // is its own task in its own fresh Kelik tab; cancelling one
  // never touches the other. No shared-tab interleaving.
  const tasks = options.tasks || createTaskManager();
  // Reminder delivery: host (Electron) gets a callback for a
  // visible OS notification + sound; chat UI polls the API.
  // Startup tick delivers overdue reminders on reopen.
  if (typeof options.onReminder === "function") reminderListeners.add(options.onReminder);
  tickReminders();
  // Skill Learning (3.20.72): verified task -> named skill,
  // learned-solutions library integration, consent-only share.
  const skillLibrary = learnedSolutions.createLibrary({});
  const skills = options.skills || skillsModule.createSkills({ library: skillLibrary });
  let pendingSkillApproval = null; // {cmd, text} rename/delete yes/no
  // Hearing engine (Whisper) install state for progress polling.
  const engineState = { installing: false, percent: 0, error: "" };
  // Error log: real error to the log file (options.onError),
  // clean message to the user — never internal detail.
  const logError = (code, e, route, token) => {
    try { if (typeof options.onError === "function") options.onError(code, e, route, token || null); } catch {}
  };
  const localToken = require("node:crypto").randomBytes(24).toString("hex");
  const tokenCookie = `kelik_local_token=${localToken}; Path=/; HttpOnly; SameSite=Strict`;
  const server = createServer((req, res) => {
    const guard = localApiGuard(req, localToken);
    if (!guard.ok) { json(res, guard.status, { error: guard.error }); return; }
    // Local login: profile lives only on this PC (options.login).
    // Gate only when the user created a profile and turned lock on.
    const login = options.login;
    const cookieToken = () => { const m = String(req.headers.cookie || "").match(/kelik_local_session=([^;]+)/); return m ? decodeURIComponent(m[1]) : null; };
    const setSession = (token) => ({ "set-cookie": `kelik_local_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${12*60*60}` });
    if (login && req.method === "GET" && req.url === "/login") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": tokenCookie });
      res.end(login.html(version || "")); return;
    }
    if (login && req.url.startsWith("/api/login")) {
      if (req.method === "GET" && req.url === "/api/login/status") { json(res, 200, login.store.status()); return; }
      readBody(req, async (body) => {
        try {
          const d = JSON.parse(body || "{}");
          if (req.url === "/api/login/create") { const r = login.store.create(d); res.writeHead(200, { "content-type": "application/json", ...setSession(r.token) }); res.end(JSON.stringify({ ok: true, recoveryCode: r.recoveryCode, status: r.status })); return; }
          if (req.url === "/api/login/recover") { const r = login.store.recover(d.username || "", d.recoveryCode || "", d.newPassword || ""); res.writeHead(200, { "content-type": "application/json", ...setSession(r.token) }); res.end(JSON.stringify({ ok: true, recoveryCode: r.recoveryCode, status: r.status })); return; }
          if (req.url === "/api/login/logout") { login.store.sessions.destroy(cookieToken()); res.writeHead(200, { "content-type": "application/json", "set-cookie": "kelik_local_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" }); res.end(JSON.stringify({ ok: true })); return; }
          if (req.url === "/api/login/lock") {
            // Changing the lock needs a signed-in local session:
            // without this, anything that can POST here could
            // switch the lock off and walk past the login gate.
            const st = login.store.status();
            if (st.hasProfile && !login.store.sessions.get(cookieToken())) {
              json(res, 401, { error: "Log in to Kelik on this PC first.", login: "/login" }); return;
            }
            json(res, 200, login.store.setLock(Boolean(d.enabled))); return;
          }
          if (req.url !== "/api/login" && req.url !== "/api/login/login") {
            json(res, 404, { error: "Unknown login route." }); return;
          }
          const r = login.store.login(d.username || "", d.password || "");
          res.writeHead(200, { "content-type": "application/json", ...setSession(r.token) }); res.end(JSON.stringify({ ok: true, status: r.status }));
        } catch (e) { logError("local_login_failed", e, req.url); json(res, 400, { error: cleanUserError(e) }); }
      });
      return;
    }
    // Kelik account (central): options.account proxies to the
    // accounts endpoint; the session token stays in an HttpOnly
    // cookie on this PC and is never exposed to the page.
    const account = options.account;
    const accountToken = () => { const m = String(req.headers.cookie || "").match(/kelik_account_session=([^;]+)/); return m ? decodeURIComponent(m[1]) : null; };
    if (account && req.url.startsWith("/api/account")) {
      if (req.method === "GET" && req.url === "/api/account/status") {
        const token = accountToken();
        if (!token) { json(res, 200, { user: null, email: account.email ? account.email() : "" }); return; }
        Promise.resolve(account.me(token)).then(
          (r) => json(res, 200, { user: r.user || null, email: r.user ? r.user.email : "" }),
          () => json(res, 200, { user: null, email: account.email ? account.email() : "" }));
        return;
      }
      readBody(req, async (body) => {
        try {
          const d = JSON.parse(body || "{}");
          if (req.url === "/api/account/logout") {
            const token = accountToken();
            if (token) await account.logout(token).catch(() => {});
            res.writeHead(200, { "content-type": "application/json", "set-cookie": "kelik_account_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" });
            res.end(JSON.stringify({ ok: true })); return;
          }
          if (req.url === "/api/account/forgot") {
            const r = await account.forgot(d.email || "");
            json(res, 200, { ok: true, message: r.message }); return;
          }
          if (req.url === "/api/account/reset") {
            const r = await account.reset(d.email || "", d.code || "", d.newPassword || "");
            json(res, 200, { ok: true, message: r.message }); return;
          }
          if (req.url === "/api/account/verify/resend") {
            const r = await account.resendVerification(d.email || "");
            json(res, 200, { ok: true, message: r.message }); return;
          }
          const r = req.url === "/api/account/signup"
            ? await account.signup(d.email || "", d.password || "", d.displayName || "")
            : req.url === "/api/account/verify"
              ? await account.verify(d.email || "", d.code || "")
              : await account.login(d.email || "", d.password || "");
          if (r.verificationRequired) { // register: emailed code still to enter, no session yet
            json(res, 200, { ok: true, verificationRequired: true, email: r.email, message: r.message }); return;
          }
          if (account.remember && r.user) account.remember(r.user);
          res.writeHead(200, { "content-type": "application/json", "set-cookie": `kelik_account_session=${encodeURIComponent(r.token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${30*24*60*60}` });
          res.end(JSON.stringify({ ok: true, user: r.user }));
        } catch (e) {
          logError("account_failed", e, req.url, accountToken());
          if (e && e.data && e.data.verificationRequired)
            json(res, 403, { error: cleanUserError(e), verificationRequired: true, email: e.data.email });
          else json(res, 400, { error: cleanUserError(e) });
        }
      });
      return;
    }
    if (login && login.store.needsLogin(cookieToken())) {
      if (req.method === "GET") { res.writeHead(302, { location: "/login" }); res.end(); }
      else json(res, 401, { error: "Log in to Kelik on this PC first.", login: "/login" });
      return;
    }
    if (req.method === "GET" && ["/", "/voice", "/index.html", "/home"].includes(req.url.split("?")[0])) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": tokenCookie });
      res.end(voice.voiceInterfaceHtml(version || ""));
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/browser") && typeof options.browserHtml === "function") {
      const q = new URL(req.url, "http://127.0.0.1").searchParams.get("url") || "";
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": tokenCookie });
      res.end(options.browserHtml(version || "", q));
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/studio-create") && typeof options.studioCreateHtml === "function") {
      const brief = new URL(req.url, "http://127.0.0.1").searchParams.get("brief") || "";
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": tokenCookie });
      res.end(options.studioCreateHtml(version || "", brief));
      return;
    }
    if (req.url.startsWith("/api/notifications")) {
      tickReminders();
      if (req.method === "GET") { json(res, 200, { notifications: assistant.pendingNotifications() }); return; }
      if (req.method === "POST") {
        readBody(req, (body) => {
          let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
          json(res, 200, { ok: true, acked: assistant.ackNotifications(d.ids || []) });
        });
        return;
      }
      json(res, 404, { error: "unknown notifications route" }); return;
    }
    if (req.method === "POST" && req.url === "/api/video-editing/plan") {
      readBody(req, (body) => {
        try {
          const d = JSON.parse(body || "{}");
          const plan = videoEditing.buildEditPlan({ goal: d.goal || "", frames: d.frames || [],
            audioSamples: d.audioSamples || [], duration: d.duration ?? null });
          json(res, 200, { ok: true, plan, explanation: videoEditing.explainPlan(plan),
            nextStep: videoEditing.nextEditorStep({ editor: plan.intent.editor,
              stageIndex: d.stageIndex || 0, buttons: d.buttons || [], approved: d.approved === true }),
            preview: d.preview ? videoEditing.verifyPreview(plan, d.preview) : null });
        } catch (e) { json(res, 400, { error: String(e && e.message || e) }); }
      }, 1048576);
      return;
    }
    if (req.url.startsWith("/api/update")) {
      // In-app auto-update + force update: check GitHub,
      // background download, notice + 24h grace, then Kelik
      // installs by itself internally (the API route below
      // still needs explicit approved:true; data never touched).
      const updater = options.autoUpdater ||
        (options.autoUpdater = autoUpdate.createAutoUpdater({ currentVersion: version || "0.0.0" }));
      if (req.method === "GET" && req.url === "/api/update/status") {
        json(res, 200, { ok: true, update: updater.status() }); return;
      }
      if (req.method === "POST") {
        readBody(req, async (body) => {
          let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
          try {
            if (req.url === "/api/update/check") { json(res, 200, { ok: true, update: await updater.check() }); return; }
            if (req.url === "/api/update/download") { json(res, 200, { ok: true, update: await updater.download() }); return; }
            if (req.url === "/api/update/install") {
              const r = await updater.install(d.approved === true);
              json(res, 200, { ...r, update: updater.status() }); return;
            }
            json(res, 404, { error: "unknown update route" });
          } catch (e) { json(res, 400, { ok: false, error: cleanUserError(e) }); }
        });
        return;
      }
      json(res, 404, { error: "unknown update route" }); return;
    }
    if (req.method === "GET" && req.url === "/api/self-heal/status") {
      try { json(res, 200, { ok: true, issues: selfHeal.fileStore().load().issues }); }
      catch { json(res, 200, { ok: true, issues: {} }); }
      return;
    }
    if (req.url.startsWith("/api/skills")) {
      try {
        if (req.method === "GET" && req.url === "/api/skills") { json(res, 200, { skills: skills.list() }); return; }
        if (req.method === "POST") {
          readBody(req, async (body) => {
            try {
              const d = JSON.parse(body || "{}");
              if (req.url === "/api/skills/rename") { json(res, 200, skills.rename(d.name, d.newName, { approved: d.approved === true })); return; }
              if (req.url === "/api/skills/delete") { json(res, 200, skills.remove(d.name, { approved: d.approved === true })); return; }
              if (req.url === "/api/skills/run") {
                const r = skills.runPlan(d.name || d.id || "");
                if (!r) { json(res, 404, { ok: false, error: "Skill not found." }); return; }
                if (r.needsPermission && d.approved !== true) { json(res, 200, { ok: false, needsPermission: true, skill: r.skill }); return; }
                if (typeof onApproved !== "function") { json(res, 200, { ok: false, error: "Kelik desktop app is needed to run a skill." }); return; }
                const plan = r.plan;
                if (plan.scope) { try { plan.__approvalToken = guardrails.issueApproval(plan); } catch {} }
                const execution = await Promise.resolve().then(() => onApproved(plan)).catch((e) => ({ ok: false, message: cleanUserError(e) }));
                const rec = skills.recordRun(r.skill.id, { ok: Boolean(execution && execution.ok), verified: Boolean(execution && execution.ok) });
                json(res, 200, { ok: Boolean(execution && execution.ok), execution, skill: rec.skill || r.skill }); return;
              }
              json(res, 404, { error: "unknown skills route" });
            } catch (e) { json(res, 400, { error: String(e && e.message || e) }); }
          });
          return;
        }
        json(res, 404, { error: "unknown skills route" }); return;
      } catch (e) { json(res, 400, { error: String(e && e.message || e) }); return; }
    }
    if (req.url.startsWith("/api/research")) {
      try {
        if (req.method === "GET" && req.url === "/api/research/stats") { json(res, 200, discovery.stats()); return; }
        if (req.method === "GET" && req.url === "/api/research/patterns") { json(res, 200, { patterns: discovery.patterns() }); return; }
        if (req.method === "GET" && req.url === "/api/research/hypotheses") { json(res, 200, { hypotheses: discovery.hypotheses() }); return; }
        if (req.method === "GET" && req.url === "/api/research/graph") { json(res, 200, discovery.graph()); return; }
        if (req.method === "GET" && req.url.startsWith("/api/research/search")) {
          const q = new URL(req.url, "http://127.0.0.1").searchParams.get("q") || "";
          json(res, 200, { query: q, results: discovery.search(q) }); return;
        }
        if (req.method === "POST") {
          readBody(req, (body) => {
            try {
              const d = JSON.parse(body || "{}");
              if (req.url === "/api/research/import") { json(res, 200, discovery.importFile(d.filename || "pasted.txt", d.content || "", d.collection)); return; }
              if (req.url === "/api/research/experiment") { json(res, 200, discovery.experiment(d.kind, d)); return; }
              if (req.url === "/api/research/report") { json(res, 200, discovery.report(d.question)); return; }
              json(res, 404, { error: "unknown research route" });
            } catch (e) { json(res, 400, { error: String(e && e.message || e) }); }
          }, 10 * 1024 * 1024);
          return;
        }
        json(res, 404, { error: "unknown research route" }); return;
      } catch (e) { json(res, 400, { error: String(e && e.message || e) }); return; }
    }
    if (req.method === "POST" && req.url === "/api/studio/save") {
      readBody(req, async (body) => { let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        if (typeof options.studioSave !== "function") { json(res, 200, { ok: false, error: "Studio save is not available in this build." }); return; }
        const r = await options.studioSave(d).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
        json(res, 200, r || { ok: false }); }, 2000000);
      return;
    }
    if (req.method === "GET" && req.url.split("?")[0] === "/settings" && typeof options.settingsHtml === "function") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": tokenCookie });
      res.end(options.settingsHtml(version || ""));
      return;
    }
    // Robot Simulator (/robot): local offline pose detection,
    // simulated humanoid, opt-in learning sync for robot
    // lessons. Watch & Learn / video search are NOT here.
    if (req.url === "/robot" || req.url.startsWith("/robot?") || req.url.startsWith("/vendor/") || req.url.startsWith("/assets/avatar/") ||
        req.url === "/pose-action.cjs" || req.url === "/pose-retarget.cjs" || req.url === "/music-beat.cjs" || req.url === "/motion-curves.json" ||
        req.url.startsWith("/api/robot/")) {
      if (!options._robotHandler) {
        options._robotHandler = createRobotHandler({
          robotDataPath: options.robotDataPath,
          settings: options.settings,
          onSettingsSaved: options.onSettingsSaved,
          describeImage: options.describeImage,
          miniPredict: options.miniPredict,
        });
      }
      options._robotHandler.handle(req, res, {
        accountToken: accountToken(), readBody, json, tokenCookie,
      }).catch((e) => { logError("robot_failed", e, req.url); json(res, 500, { ok: false, error: cleanUserError(e) }); });
      return;
    }
    // Connectors (Gmail/Calendar/Drive/YouTube/Facebook): status,
    // connect start (OAuth auth URL or honest not-configured +
    // browser fallback), disconnect. Tokens never leave this PC.
    if (req.url.startsWith("/api/connectors")) {
      const conn = options.connectors;
      if (!conn) { json(res, 200, { connectors: [] }); return; }
      if (req.method === "GET" && req.url === "/api/connectors") { json(res, 200, { connectors: conn.statuses() }); return; }
      const m = req.url.match(/^\/api\/connectors\/([a-z]+)\/(connect|disconnect)$/);
      if (req.method === "POST" && m) {
        readBody(req, async () => {
        try {
          const r = await (m[2] === "connect" ? conn.connect(m[1]) : conn.disconnect(m[1]));
          json(res, 200, r);
        } catch (e) { logError("connector_failed", e, req.url); json(res, 400, { ok: false, reason: cleanUserError(e) }); }
        });
        return;
      }
      json(res, 404, { ok: false, reason: "Unknown connector route." }); return;
    }
    // Chrome extension pairing (options.extensionBridge): status,
    // one-time code for Settings to show, disconnect, test command.
    // The pairing token itself never passes through this API.
    if (req.url.startsWith("/api/extension")) {
      const bridge = options.extensionBridge;
      if (!bridge) { json(res, 200, { paired: false, connected: false, available: false }); return; }
      if (req.method === "GET" && req.url === "/api/extension/status") { json(res, 200, { ...bridge.status(), available: true, extensionFolder: options.extensionFolder || "" }); return; }
      if (req.method === "POST" && req.url === "/api/extension/pair-code") { readBody(req, () => json(res, 200, { ok: true, ...bridge.startPairing() })); return; }
      if (req.method === "POST" && req.url === "/api/extension/disconnect") { readBody(req, () => json(res, 200, { ok: true, ...bridge.disconnect() })); return; }
      if (req.method === "POST" && req.url === "/api/extension/repair") {
        readBody(req, async () => {
          const r = typeof bridge.repair === "function"
            ? await bridge.repair().catch(() => null) : null;
          json(res, 200, r || { ok: false, ...bridge.status(),
            message: "Repair is not available in this build." });
        });
        return;
      }
      if (req.method === "POST" && req.url === "/api/extension/test") {
        readBody(req, async () => {
          const r = await bridge.act({ type: "cursor-test" }).catch(() => null);
          json(res, 200, r && r.ok
            ? { ok: true, message: "Cursor moved in your Chrome — you should have seen the green Kelik cursor." }
            : { ok: false, message: (r && (r.message || r.error)) || "Chrome extension did not answer. Is Chrome open and paired?" });
        });
        return;
      }
      if (req.method === "GET" && req.url === "/api/extension/mirror") {
        json(res, 200, typeof bridge.getMirror === "function" ? bridge.getMirror() : { ok: false }); return; }
      if (req.method === "POST" && req.url === "/api/extension/mirror-wanted") {
        readBody(req, (body) => { let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
          json(res, 200, bridge.setMirrorWanted ? bridge.setMirrorWanted(d.wanted) : { ok: false }); }); return; }
      if (req.method === "GET" && req.url === "/api/extension/mirror-ticket") {
        json(res, 200, bridge.mirrorTicket ? bridge.mirrorTicket() : { ok: false }); return; }
      if (req.method === "POST" && req.url === "/api/extension/mirror-select") {
        readBody(req, async (body) => { let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
          const r = bridge.mirrorSelect ? await bridge.mirrorSelect(d.tabId).catch(() => null) : null;
          json(res, 200, r || { ok: false }); }); return; }
      if (req.method === "POST" && req.url === "/api/extension/mirror-control") {
        readBody(req, (body) => { let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
          json(res, 200, bridge.setUserControl ? bridge.setUserControl(d.userControl) : { ok: false }); }); return; }
      if (req.method === "POST" && req.url === "/api/extension/mirror-input") {
        readBody(req, async (body) => { let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
          const r = bridge.mirrorInput ? await bridge.mirrorInput(d.input || {}).catch(() => null) : null;
          json(res, 200, r || { ok: false }); }); return; }
      if (req.method === "POST" && req.url === "/api/extension/mirror-click") {
        readBody(req, async (body) => { let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
          const r = bridge.mirrorClick ? await bridge.mirrorClick(Number(d.x), Number(d.y)).catch(() => null) : null;
          json(res, 200, r || { ok: false }); }); return; }
      json(res, 404, { ok: false, error: "Unknown extension route." }); return;
    }
    if (req.url.startsWith("/api/mcp")) {
      const fsx = require("node:fs");
      const storePath = options.mcpStorePath;
      const load = () => { try { return JSON.parse(fsx.readFileSync(storePath, "utf8")); } catch { return []; } };
      const save = (list) => { fsx.mkdirSync(require("node:path").dirname(storePath), { recursive: true });
        fsx.writeFileSync(storePath, JSON.stringify(list), { mode: 0o600 }); };
      const pub = (c) => { const { secrets, oauth, ...r } = c; return { ...r, hasSecrets: Boolean(secrets && Object.keys(secrets).length), signedIn: Boolean(oauth && oauth.accessToken) }; };
      const mcpOpts = (cfg) => ({ openUrl: options.openExternalUrl,
        onOAuthTokens: (tokens) => { const l = load(); const c = l.find((x) => x.id === cfg.id);
          if (c) { c.oauth = tokens; save(l); } } });
      if (!storePath || !options.mcpClient) { json(res, 200, { available: false, servers: [] }); return; }
      if (req.method === "GET" && req.url === "/api/mcp/servers") { json(res, 200, { available: true, servers: load().map(pub) }); return; }
      readBody(req, async (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        const list = load();
        try {
          if (req.url === "/api/mcp/add") {
            const cfg = { id: String(d.id || Date.now()), name: String(d.name || "MCP server"),
              url: d.url ? String(d.url) : undefined, command: d.command ? String(d.command) : undefined,
              args: Array.isArray(d.args) ? d.args.map(String) : undefined,
              secrets: d.secrets && typeof d.secrets === "object" ? d.secrets : undefined,
              approvedTools: [], enabled: true };
            if (!cfg.url && !cfg.command) throw new Error("Give a remote URL or a local command.");
            list.push(cfg); save(list); json(res, 200, { ok: true, server: pub(cfg) });
          } else if (req.url === "/api/mcp/discover") {
            const cfg = list.find((c) => c.id === d.id); if (!cfg) throw new Error("Server not found.");
            json(res, 200, { ok: true, tools: await options.mcpClient.discoverMcpTools(cfg, mcpOpts(cfg)),
              approvedTools: cfg.approvedTools || [], server: pub(cfg) });
          } else if (req.url === "/api/mcp/approve") {
            const cfg = list.find((c) => c.id === d.id); if (!cfg) throw new Error("Server not found.");
            cfg.approvedTools = [...new Set([...(cfg.approvedTools || []), String(d.tool)])]; save(list);
            json(res, 200, { ok: true, server: pub(cfg) });
          } else if (req.url === "/api/mcp/call") {
            const cfg = list.find((c) => c.id === d.id); if (!cfg) throw new Error("Server not found.");
            json(res, 200, { ok: true, result: await options.mcpClient.callMcpTool(cfg, String(d.tool), d.args || {}, mcpOpts(cfg)) });
          } else if (req.url === "/api/mcp/remove") {
            save(list.filter((c) => c.id !== d.id)); json(res, 200, { ok: true });
          } else json(res, 404, { ok: false, error: "Unknown MCP route." });
        } catch (e) { json(res, 200, { ok: false, error: String((e && e.message) || e) }); }
      });
      return;
    }
    // Kelik API keys (Settings generate/revoke; plain shown once,
    // hashed locally). Local guard above already restricts these
    // management routes to Kelik on this computer.
    if (req.url.startsWith("/api/keys")) {
      if (req.method === "GET" && req.url === "/api/keys") { json(res, 200, { keys: apiKeys.list() }); return; }
      readBody(req, (body) => {
        try {
          const d = JSON.parse(body || "{}");
          if (req.method === "POST" && req.url === "/api/keys") { json(res, 201, { ok: true, ...apiKeys.create(d) }); return; }
          if (req.method === "POST" && req.url === "/api/keys/revoke") { json(res, 200, apiKeys.revoke(d.id)); return; }
          json(res, 404, { ok: false, error: "Unknown key route." });
        } catch (e) { json(res, 400, { ok: false, error: String((e && e.message) || e) }); }
      });
      return;
    }
    // Public Kelik API (Bearer key). Same permission flow as chat:
    // guarded actions return needsPermission and an API key can
    // never approve them (no answer field is forwarded).
    if (req.method === "POST" && (req.url === "/v1/chat" || req.url === "/v1/tasks")) {
      const scope = req.url === "/v1/tasks" ? "tasks" : "chat";
      const auth = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      const key = apiKeys.verify(auth, scope);
      if (!key) { json(res, 401, { ok: false, error: "Invalid or revoked Kelik API key, or missing " + scope + " access." }); return; }
      readBody(req, (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        const text = String(d.text || d.message || d.task || "").trim();
        if (!text) { json(res, 400, { ok: false, error: "Send text." }); return; }
        const addr = server.address();
        const payload = JSON.stringify({ text, chatId: d.chatId || undefined, apiKeyScope: scope });
        const inner = require("node:http").request({
          host: "127.0.0.1", port: addr && addr.port, path: "/api/voice", method: "POST",
          headers: { "content-type": "application/json", "content-length": Buffer.byteLength(payload),
            host: `127.0.0.1:${addr && addr.port}`, "x-kelik-token": localToken },
        }, (r) => { let out = ""; r.on("data", (c) => out += c); r.on("end", () => {
          let parsed = {}; try { parsed = JSON.parse(out || "{}"); } catch {}
          json(res, r.statusCode || 200, { ok: true, scope, reply: parsed.reply || "",
            chatId: parsed.chatId || null, needsPermission: Boolean(parsed.needsPermission),
            permission: parsed.needsPermission ? (parsed.permissionCard || parsed.card || null) : null,
            verified: parsed.verified ?? null });
        }); });
        inner.on("error", () => json(res, 502, { ok: false, error: "Kelik could not run that." }));
        inner.end(payload);
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/settings" && options.settings) {
      json(res, 200, redactSettings(options.settings.load()));
      return;
    }
    if (req.method === "POST" && req.url === "/api/settings" && options.settings) {
      readBody(req, async (body) => {
        try {
          const saved = options.settings.save(mergeApiKey(options.settings.load(), JSON.parse(body || "{}")));
          if (typeof options.onSettingsSaved === "function") {
            const m = String(req.headers.cookie || "").match(/kelik_account_session=([^;]+)/);
            try { options.onSettingsSaved(saved, m ? decodeURIComponent(m[1]) : null); } catch {}
          }
          json(res, 200, redactSettings(saved));
        } catch (e) {
          json(res, 400, { error: e && e.secretWordError
            ? String(e.message) : "Settings could not be saved." });
        }
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/settings/test-api") {
      if (typeof options.testApi !== "function") { json(res, 501, { ok: false, status: "error", message: "API test is not available here." }); return; }
      readBody(req, async () => {
        try { json(res, 200, await options.testApi()); }
        catch (e) { logError("api_test_failed", e, req.url); json(res, 200, { ok: false, status: "error", provider: "", model: "", keySaved: false, ms: 0, message: cleanUserError(e) }); }
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/engine") {
      if (!options.engine) { json(res, 501, { available: false, installed: false }); return; }
      json(res, 200, { ...options.engine.status(), installing: engineState.installing, percent: engineState.percent, error: engineState.error ? cleanUserError(engineState.error) : "" });
      return;
    }
    if (req.method === "POST" && req.url === "/api/engine/install") {
      if (!options.engine) { json(res, 501, { available: false, installed: false }); return; }
      readBody(req, async () => {
        if (!engineState.installing && !options.engine.status().installed) {
          engineState.installing = true; engineState.percent = 0; engineState.error = "";
          options.engine.install((p) => { engineState.percent = p.percent || 0; })
            .then(() => { engineState.percent = 100; })
            .catch((e) => { engineState.error = String((e && e.message) || e || "download failed"); logError("engine_install_failed", e, req.url); })
            .finally(() => { engineState.installing = false; });
        }
        json(res, 200, { ...options.engine.status(), installing: engineState.installing, percent: engineState.percent, error: engineState.error ? cleanUserError(engineState.error) : "" });
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/transcribe") {
      if (!options.engine) { json(res, 501, { ok: false, unavailable: true, error: "Hearing engine is not available here." }); return; }
      // One spoken sentence as base64 WAV: allow up to ~3 MB.
      readBody(req, async (body) => {
        let task = null;
        try {
          const data = JSON.parse(body || "{}");
          const wav = Buffer.from(String(data.wavBase64 || ""), "base64");
          const result = await withTimeout(options.engine.transcribe(wav, { partial: !!data.partial }), 45000, "Transcription");
          json(res, result.unavailable ? 501 : 200, result);
        } catch {
          json(res, 200, { ok: false, error: "Kelik could not transcribe that. Speak again." });
        }
      }, 3145728);
      return;
    }
    if (req.method === "POST" && req.url === "/api/listen") {
      if (typeof options.listen !== "function") {
        json(res, 501, { unavailable: true, error: "Native listening is not available here." });
        return;
      }
      readBody(req, async () => {
        try {
          const language = options.settings ? options.settings.load().voice.language : undefined;
          const result = await options.listen(language);
          json(res, result.unavailable ? 501 : 200, result);
        } catch {
          json(res, 200, { ok: false, error: "Kelik could not listen on this PC. Check the microphone, or type below." });
        }
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/task/stop") {
      readBody(req, async (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        // Independent cancel: {taskId} stops only that task;
        // {chatId} stops that chat's latest task; neither
        // stops the most recent one. Others keep running.
        // Stop also silences speech and drops the task's
        // queued/in-flight Chrome extension commands, so it
        // cannot act after the user said stop.
        const stopped = typeof d.taskId === "number"
          ? tasks.cancel(d.taskId, "stop")
          : d.clientTaskId && typeof tasks.cancelByClientId === "function"
            ? tasks.cancelByClientId(String(d.clientTaskId), "stop")
            : tasks.cancelCurrent("stop", d.chatId || null);
        if (stopped && options.extensionBridge
            && typeof options.extensionBridge.cancelTask === "function") {
          try { options.extensionBridge.cancelTask(stopped.id); } catch {}
        }
        let speechStopped = false;
        if (typeof options.stopSpeak === "function") {
          try { speechStopped = Boolean(options.stopSpeak()); } catch {}
        }
        json(res, 200, { ok: true, stopped: Boolean(stopped) || speechStopped,
          taskId: stopped ? stopped.id : null, speechStopped,
          tasks: tasks.status(),
          reply: stopped ? "Stopped that task — other tasks keep running in their own tab."
            : speechStopped ? "Stopped speaking." : "Nothing was running." });
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/task/status") {
      json(res, 200, { ok: true, tasks: tasks.status() });
      return;
    }
    if (req.method === "POST" && req.url === "/api/speak/stop") {
      readBody(req, async () => {
        const stopped = typeof options.stopSpeak === "function" ? Boolean(options.stopSpeak()) : false;
        json(res, 200, { ok: true, stopped });
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/voices") {
      if (typeof options.listVoices !== "function") { json(res, 200, { voices: [] }); return; }
      Promise.resolve(options.listVoices()).then(
        (voices) => json(res, 200, { voices: Array.isArray(voices) ? voices : [] }),
        () => json(res, 200, { voices: [] }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/speak") {
      // Windows SAPI reply voice: Electron speechSynthesis often
      // has no voices, so Kelik must still answer out loud.
      readBody(req, async (body) => {
        let task = null;
        try {
          const data = JSON.parse(body || "{}");
          if (typeof options.speak !== "function") { json(res, 501, { ok: false, unavailable: true }); return; }
          let speakDone = false;
          res.on("close", () => {
            if (!speakDone && typeof options.stopSpeak === "function") {
              try { options.stopSpeak(); } catch {}
            }
          });
          // Timeout scales with reply length: a fixed 20s cut
          // long replies off mid-speech (Zain: bolte bolte ruk jata hai).
          const speakText = String(data.text || "");
          const result = await withTimeout(options.speak(speakText, data.preview && typeof data.preview === "object" ? data.preview : undefined),
            Math.min(600000, Math.max(30000, speakText.length * 220 + 20000)), "Windows voice");
          speakDone = true;
          if (!result.ok && typeof options.onError === "function") {
            try { options.onError("speak-failed", new Error(result.error || "Windows voice could not speak"), "/api/speak"); } catch {}
          }
          json(res, result.unavailable ? 501 : 200, result);
        } catch (e) {
          if (typeof options.onError === "function") { try { options.onError("speak-failed", e, "/api/speak"); } catch {} }
          json(res, 200, { ok: false, error: "Windows voice could not speak: " + String((e && e.message) || e || "unknown error").slice(0, 200) });
        }
      });
      return;
    }
    // Central chat learning (consent toggle in Settings):
    // status + delete-pending for the Settings page. The host
    // (main.cjs) owns consent, masking, queue and upload; this
    // shell only passes the account token from the HttpOnly
    // cookie. Nothing here uploads chat text.
    if (req.url.startsWith("/api/learning-chats/")) {
      const lc = options.learningChats;
      if (!lc) { json(res, 200, { available: false }); return; }
      if (req.method === "GET" && req.url === "/api/learning-chats/status") {
        Promise.resolve(lc.status(accountToken()))
          .then((r) => json(res, 200, { available: true, ...r }))
          .catch(() => json(res, 200, { available: true, loggedIn: false }));
        return;
      }
      if (req.method === "POST" && req.url === "/api/learning-chats/delete") {
        readBody(req, async () => {
          try { json(res, 200, await lc.deletePending(accountToken())); }
          catch { json(res, 200, { ok: false }); }
        });
        return;
      }
      json(res, 404, { ok: false, error: "Unknown learning route." }); return;
    }
    // Chat history: stored on this PC only (options.chats).
    if (options.chats && req.url.startsWith("/api/chats")) {
      const chatId = decodeURIComponent(req.url.replace(/^\/api\/chats\/?/, "").split("?")[0] || "");
      if (req.method === "GET" && !chatId) { json(res, 200, { chats: options.chats.list() }); return; }
      if (req.method === "GET" && chatId) { const c = options.chats.get(chatId); json(res, c ? 200 : 404, c ? { chat: c } : { error: "Chat not found on this PC." }); return; }
      if (req.method === "DELETE" && chatId) { sessions.delete(chatId); if (lastChatId === chatId) lastChatId = null; json(res, 200, { ok: options.chats.delete(chatId) }); return; }
      if (req.method === "POST" && !chatId) { readBody(req, () => json(res, 200, { chat: options.chats.create() })); return; }
      json(res, 404, { error: "Not found" }); return;
    }
    // Secure-card password fill (Zain 2026-12-16): password
    // comes only from the secure card, bound by a one-time
    // nonce to one origin + destination + submit decision
    // (minted when the card was issued). The client sends
    // {password, nonce} only — any submit/service it sends is
    // ignored. No nonce, expired or replayed nonce fills
    // nothing. Never stored, logged or recorded in chat.
    if (req.method === "POST" && req.url === "/api/secure-password/cancel") {
      readBody(req, (body) => {
        let data = {}; try { data = JSON.parse(body || "{}"); } catch {}
        const registry = options.secureCards || defaultSecureCards;
        json(res, 200, { ok: registry.cancel(data.nonce) });
      }, 65536);
      return;
    }
    if (req.method === "POST" && req.url === "/api/secure-password") {
      readBody(req, async (body) => {
        let password = "";
        try {
          const data = JSON.parse(body || "{}");
          password = typeof data.password === "string" ? data.password : "";
          if (!password) { json(res, 200, { ok: false, reply: "Type your password in the secure card first." }); return; }
          const registry = options.secureCards || defaultSecureCards;
          const binding = registry.consume(data.nonce);
          if (!binding) {
            password = "";
            json(res, 200, { ok: false, filled: false,
              reply: "That secure card expired or was already used, so no password was filled anywhere. Keep the login page open and ask again for a new card." });
            return;
          }
          if (typeof options.fillSecurePassword !== "function") {
            password = "";
            json(res, 200, { ok: false, reply: "Open the login page first, then send the password again." }); return;
          }
          const r = await withTimeout(options.fillSecurePassword(password, binding), 60000, "Password fill");
          password = "";
          const nextReplies = {
            "two-factor": "I filled your password and signed in — now there is two-factor verification. Type the code yourself or tap Yes on your phone, then say continue and I will resume from there.",
            passkey: "I filled your password and signed in — now there is a passkey screen, and that step is yours. Complete it, then say continue.",
            captcha: "I filled your password and signed in — now there is a captcha. Solve the puzzle yourself, then say continue and I will resume from that page.",
            chooser: "I filled your password and signed in — now there is an account chooser. Tell me which account to use.",
            "password-again": "I filled your password and tried to sign in, but the password page came back — the site seems not to have accepted it. Check the screen, then ask again.",
            "signed-in": "I filled your password and signed in — the login page is gone, so you look signed in.",
          };
          if (r && r.filled && r.submitted) {
            json(res, 200, { ok: true, filled: true, submitted: true,
              nextStep: r.nextStep || undefined, resumeState: r.resumeState || undefined,
              reply: (r.message && r.nextStep ? r.message : null)
                || nextReplies[r.nextStep]
                || "I filled your password and tried to sign in — check the result on screen; the site will say if the password was wrong." });
          } else if (r && r.filled) {
            json(res, 200, { ok: true, filled: true, submitted: false, reply: "I filled the password field. I did not press Login — I will do that when you say so." });
          } else {
            json(res, 200, { ok: false, filled: false,
              originMismatch: Boolean(r && r.originMismatch),
              reply: (r && r.message)
                || "I could not find the password field. Keep the login page open and send it again." });
          }
        } catch {
          password = "";
          json(res, 200, { ok: false, reply: "I could not fill the password. Please try again." });
        }
      }, 65536);
      return;
    }
    // Image understanding: attached image -> brain vision or
    // Cloudflare Workers AI (options.describeImage). The image
    // is read once; only a small preview stays in the PC chat.
    if (req.method === "POST" && req.url === "/api/image") {
      if (typeof options.describeImage !== "function") {
        json(res, 501, { ok: false, reply: "Image reading is not available in this Kelik build." });
        return;
      }
      readBody(req, async (body) => {
        let task = null;
        try {
          const data = JSON.parse(body || "{}");
          const question = String(data.text || "").slice(0, 500);
          const token = accountToken();
          data.chatId = resolveChatId(data.chatId || null, false);
          task = tasks.begin("image: " + question, data.chatId, "", data.clientTaskId || null);
          const result = await withTimeout(
            options.describeImage(data.image || {}, question, token, task.signal), 90000, "Image reading");
          if (task.cancelled()) {
            json(res, 200, { ok: false, cancelled: true, reply: "Rok diya — image nahi parhi.", chatId: data.chatId, plan: { kind: "image", request: question, summary: "Stopped." } });
            tasks.finish(task); return;
          }
          let chatId = data.chatId || null;
          if (options.chats) {
            try {
              const img = data.image || {};
              const preview = typeof img.previewDataUrl === "string" && img.previewDataUrl.length <= 400000
                ? { name: String(img.name || "image"), mimeType: String(img.mimeType || "image/jpeg"), dataUrl: img.previewDataUrl }
                : undefined;
              chatId = appendChat(chatId,
                question || `[Image: ${String(img.name || "attached image")}]`,
                String(result.answer || ""), Date.now(), preview).id;
            } catch {}
          }
          json(res, 200, {
            ok: Boolean(result.ok), reply: result.answer, route: result.route, point: result.point || null,
            model: result.model || "", chatId,
            plan: { kind: "image", request: question, summary: result.answer },
          });
          if (task) tasks.finish(task);
        } catch (e) {
          if (task) tasks.finish(task);
          json(res, 400, { ok: false, reply: String((e && e.message) || "That image could not be read.") });
        }
      }, 9437184);
      return;
    }
    // Realtime painting: generate the picture first (user key /
    // Kelik account / anonymous allowance via options.paintImage),
    // the chat canvas then paints it stroke by stroke. No route
    // -> ok:false and the page falls back to offline scenes,
    // honestly labelled.
    if (req.method === "POST" && req.url === "/api/paint-image") {
      if (typeof options.paintImage !== "function") {
        json(res, 200, { ok: false, reply: "Painting image route is not available in this build." });
        return;
      }
      readBody(req, async (body) => {
        let task = null;
        try {
          const data = JSON.parse(body || "{}");
          const prompt = String(data.prompt || "").trim().slice(0, 300);
          if (prompt.length < 3) { json(res, 200, { ok: false, reply: "Tell me what to paint." }); return; }
          task = tasks.begin("paint: " + prompt, data.chatId || null, "", data.clientTaskId || null);
          const made = await withTimeout(
            options.paintImage(prompt, accountToken(), task.signal), 150000, "Painting image");
          if (task.cancelled()) {
            json(res, 200, { ok: false, cancelled: true, reply: "Painting rok di." });
            tasks.finish(task); return;
          }
          tasks.finish(task);
          if (made && made.ok && made.base64) {
            json(res, 200, { ok: true, route: made.route,
              imageDataUrl: `data:${made.mimeType || "image/png"};base64,${made.base64}` });
          } else {
            json(res, 200, { ok: false, reply: (made && made.reply) || "No painting image right now." });
          }
        } catch (e) {
          if (task) tasks.finish(task);
          logError("paint_image_failed", e, "/api/paint-image");
          json(res, 200, { ok: false, reply: "Painting image could not be made just now." });
        }
      }, 65536);
      return;
    }
    // File summary (kaam yaad): PDF/text summarised locally on
    // this PC by the voice module; content is never stored.
    if (req.method === "POST" && req.url === "/api/file-summary") {
      readBody(req, (body) => {
        try {
          const data = JSON.parse(body || "{}");
          const name = String(data.name || "file").slice(0, 160);
          let reply;
          if (/\.pdf$/i.test(name) && typeof voice.summarizePdf === "function") {
            reply = voice.summarizePdf(name, Buffer.from(String(data.base64 || ""), "base64"));
          } else if (typeof voice.summarizeFileText === "function") {
            reply = voice.summarizeFileText(name, String(data.text || ""));
          } else {
            reply = "File summary is not available in this Kelik build.";
          }
          let chatId = resolveChatId(data.chatId || null, false);
          if (options.chats) {
            try { chatId = appendChat(chatId, "Summarise " + name, reply).id; } catch {}
          }
          json(res, 200, { ok: true, reply, chatId, plan: { kind: "file-summary", request: name, summary: reply } });
        } catch (e) {
          logError("file_summary_failed", e, "/api/file-summary");
          json(res, 200, { ok: false, reply: "That file could not be read. Nothing was saved." });
        }
      }, 12582912);
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/api/terminal/events")) {
      const since = Number(new URL(req.url, "http://127.0.0.1").searchParams.get("since") || 0);
      json(res, 200, { events: pcTerminal.terminalEvents(since) });
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/api/scene3d/download")) {
      try {
        const prompt = new URL(req.url, "http://127.0.0.1").searchParams.get("prompt") || "3d nature scene";
        const threeSource = require("node:fs").readFileSync(path.join(__dirname, "vendor", "three.min.js"), "utf8");
        const html = scene3d.buildSceneHtml(prompt, { threeSource });
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-disposition": "attachment; filename=\"kelik-3d-scene.html\"", "cache-control": "no-store" });
        res.end(html);
      } catch (e) { logError("scene3d_download_failed", e, "/api/scene3d/download"); json(res, 500, { ok: false }); }
      return;
    }
    if (req.method === "POST" && req.url === "/api/game-move") {
      // Tap move: board updates in place, NO chat message recorded.
      readBody(req, (body) => {
        try {
          const data = JSON.parse(body || "{}");
          const gr = twoPlayer.handleCommand(String(data.move || "").trim(), gameState);
          if (!gr || !gr.reply) { json(res, 200, { reply: "", boardHtml: "" }); return; }
          gameState = gr.state; saveGames();
          json(res, 200, { reply: gr.reply, boardHtml: gr.boardHtml || "" });
        } catch (e) { logError("game_move_failed", e, "/api/game-move"); json(res, 500, { reply: "", boardHtml: "" }); }
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/voice") {
      readBody(req, async (body) => {
        let task = null;
        try {
          const data = JSON.parse(body || "{}");
          const isAnswer = typeof data.answer === "string" && data.answer;
          // Per-chat: this turn's history, session and task all
          // belong to its own chat. No chatId starts a new
          // chat; it never inherits the most recent chat.
          data.chatId = resolveChatId(data.chatId || null, isAnswer);
          if (data.chatId) lastChatId = data.chatId;
          const session = sessionFor(data.chatId);
          // An API key can never approve: guarded work it starts
          // waits for the user in Kelik. Without this, sending
          // text "yes" in the same chat self-approved it.
          if (data.apiKeyScope && (data.answer || session.pending
              || session.pendingClarification || pendingSkillApproval)) {
            json(res, 200, { reply: "This needs your approval in Kelik itself — an API key cannot approve it. Nothing was done.",
              chatId: data.chatId, execution: null, needsPermission: true,
              readyToRun: false, plan: { kind: "api-key-approval", request: "", summary: "Approval needed in Kelik" },
              card: typeof voice.pendingPermissionCard === "function"
                ? voice.pendingPermissionCard(session) : null, tasks: tasks.status() });
            return;
          }
          // Secret-word gate (guarded voice/chat approval):
          // intercept BEFORE anything records, notes, learns
          // from, or sends this text anywhere, so a spoken
          // secret word never reaches chat history, learning,
          // screen notes, or a model. Only when secret words
          // are set and a guarded plan is pending; otherwise
          // (and for the Allow/Deny buttons) flow is unchanged.
          const pendingPlan = session && session.pending && session.pending.scope
            ? session.pending : null;
          const storedSecrets = !data.answer
            && typeof data.text === "string" ? loadStoredSecretWords() : null;
          // A secret word spoken with nothing pending (or in
          // a stop/fresh command) is still a secret: redact
          // it before recording, notes, learning or search.
          if (storedSecrets && !(pendingPlan
              && isSecretApprovalAttempt(data.text, storedSecrets))) {
            const seen = secretWordsInTranscript(data.text, storedSecrets);
            if (seen.yes || seen.no) {
              data.text = seen.redacted;
              data.originalText = seen.redacted;
            }
          }
          if (pendingPlan && storedSecrets) {
            const planKey = `${pendingPlan.kind}|${pendingPlan.target || ""}|${pendingPlan.request || ""}`;
            if (isSecretApprovalAttempt(data.text, storedSecrets)) {
              const prior = secretAttempts.get(data.chatId || "default");
              const attemptsUsed = prior && prior.planKey === planKey ? prior.used : 0;
              const verdict = evaluateSecretApproval({
                action: planSecretAction(pendingPlan),
                transcript: data.text,
                confidence: typeof data.confidence === "number" ? data.confidence : null,
                stored: storedSecrets, attemptsUsed,
              });
              const redactedSaid = (verdict.logEntry && verdict.logEntry.transcript)
                || secretWordsInTranscript(data.text, storedSecrets).redacted || "[secret]";
              if (verdict.approved) {
                secretAttempts.delete(data.chatId || "default");
                // Approve through the normal permission path;
                // only the redacted transcript is ever recorded.
                data.answer = "once";
                data.originalText = redactedSaid;
                data.text = undefined;
              } else {
                const seen = secretWordsInTranscript(data.text, storedSecrets);
                let reply; let needsPermission = true; let card = null;
                if (seen.no) {
                  secretAttempts.delete(data.chatId || "default");
                  const denied = voice.answerVoicePermission(
                    session, "deny", "once", Date.now(), "[secret]");
                  saveSession(data.chatId, denied.session);
                  reply = denied.reply; needsPermission = false;
                } else if (verdict.stopped || verdict.attemptsLeft === 0) {
                  secretAttempts.delete(data.chatId || "default");
                  session.pending = undefined;
                  saveSession(data.chatId, session);
                  reply = `That was not the secret word, and the tries are finished — I have stopped and will not do it. Nothing was done. The action was: ${pendingPlan.summary}`;
                  needsPermission = false;
                } else {
                  secretAttempts.set(data.chatId || "default",
                    { planKey, used: attemptsUsed + 1 });
                  reply = (verdict.needsRepeat
                    ? (/delete/.test(pendingPlan.kind)
                      ? "Secret word heard, but for delete also repeat the file name. "
                      : "Secret word heard, but for payment also repeat the amount. ")
                    : "")
                    + secretApprovalPrompt(pendingPlan, verdict.attemptsLeft);
                  card = typeof voice.pendingPermissionCard === "function"
                    ? voice.pendingPermissionCard(session) : null;
                  if (card) card += "\nVoice/chat approval needs your secret yes-word.";
                }
                let chatId = data.chatId || null;
                if (options.chats) {
                  try { chatId = appendChat(chatId, redactedSaid, reply).id; } catch {}
                }
                json(res, 200, {
                  reply, chatId, execution: null,
                  needsPermission, readyToRun: false,
                  plan: { kind: pendingPlan.kind, request: "[secret approval]",
                    summary: pendingPlan.summary },
                  card, tasks: tasks.status(),
                  secretApproval: { approved: false,
                    attemptsLeft: verdict.attemptsLeft,
                    stopped: !needsPermission,
                    needsRepeat: Boolean(verdict.needsRepeat) },
                });
                return;
              }
            } else {
              // Fresh command supersedes the pending plan
              // (existing behaviour); its tries do not carry.
              secretAttempts.delete(data.chatId || "default");
            }
          }

          // Duplicate guard: same command already running in
          // this chat (including timed-out but still settling
          // in the background) is not started a second time.
          const dupKey = !isAnswer && typeof data.text === "string"
            ? data.text.trim().toLowerCase().replace(/\s+/g, " ") : "";
          const isStopText = /^(stop|cancel|rok do|roko|band karo|rehne do)$/.test(dupKey);
          if (dupKey && !isStopText && typeof tasks.findRunning === "function") {
            const running = tasks.findRunning(data.chatId, dupKey);
            if (running) {
              json(res, 200, {
                reply: "That task is already running — I will not start a duplicate. Let it finish, or press Stop.",
                chatId: data.chatId, duplicate: true, taskId: running.id,
                execution: null, needsPermission: false, readyToRun: false,
                plan: { kind: "status", request: data.text, summary: "Already running." },
                card: null, tasks: tasks.status(),
              });
              return;
            }
          }
          // New command = NEW parallel task, fresh tab/context.
          // Previous tasks keep running in their own tabs.
          // Permission answers continue THIS chat's task.
          task = isAnswer ? (tasks.current(data.chatId) || tasks.begin("permission-answer", data.chatId))
            : tasks.begin(typeof data.text === "string" ? data.text : "command", data.chatId, dupKey, data.clientTaskId || null);
          data.__task = task;
          // Conversation context: THIS chat's turns only.
          let chatTurns = [];
          try {
            const existing = options.chats && data.chatId ? options.chats.get(data.chatId) : null;
            if (existing && Array.isArray(existing.turns)) chatTurns = existing.turns.slice(-12);
          } catch {}
          const contextText = chatTurns.map((t) => (t.role === "user" ? "User: " : "Kelik: ") + String(t.text || "").slice(0, 300)).join("\n");
          // Knowledge + long-term memory join the goal only via
          // the context builder (separately labelled, capped):
          // relevant official knowledge when found, memory only
          // with consent on. Consent off = no memory injected.
          const goalWithContext = (text) => {
            let goal = text;
            if (contextText) goal += "\n\nEarlier in this same conversation (continue it, do not start over; resolve follow-ups like usko/wo/it/that from here):\n" + contextText;
            let pack = "";
            try { pack = chatContextPack(text, options.settings ? options.settings.load() : undefined, voice); } catch {}
            if (pack) goal += "\n\n" + pack;
            // Transfer-learning guidance joins the brain goal
            // too (local route answers plain problem asks;
            // brain-bound variants still get the structure).
            try {
              const tg = typeof voice.transferGuidance === "function" ? voice.transferGuidance(text) : "";
              if (tg) goal += "\n\n" + tg;
            } catch {}
            // Conversational understanding: example/correction/
            // teasing/venting/ellipsis read from this thread, so
            // the brain answers the meaning, not just the words.
            try {
              const ug = typeof voice.conversationUnderstandingGuidance === "function"
                ? voice.conversationUnderstandingGuidance(text, chatTurns) : "";
              if (ug) goal += "\n\n" + ug;
            } catch {}
            return goal;
          };
          const recordChat = (reply, intent, outcome, kelikPreview) => {
            const said = typeof data.originalText === "string" && data.originalText ? data.originalText : data.text;
            if (typeof said !== "string" || !said.trim()) return data.chatId || null;
            let chatId = data.chatId || null;
            if (options.chats) {
              try { chatId = appendChat(data.chatId || null, said.trim(), String(reply || ""), Date.now(), undefined, kelikPreview).id; } catch {}
            }
            // Central chat learning: the host queues/uploads
            // ONLY with the Settings consent toggle on + login,
            // masked first, fire-and-forget so chat never waits.
            // Attached-file turns carry file content in the text
            // — those are never offered for upload.
            if (typeof options.onChatTurn === "function"
                && !/\[Attached file: [^\]]+\]/.test(said)) {
              try {
                options.onChatTurn(said.trim(), String(reply || ""), accountToken(),
                  intent || "", outcome || "replied");
              } catch {}
            }
            return chatId;
          };
          // Real agent first: when a model brain is configured,
          // the goal goes to the brain (screenshot -> think ->
          // mouse/keyboard -> check), not the shortcut parser.
          // handled:false (no model / greeting) falls through to
          // the voice session below, honestly.
          if (typeof data.text === "string" && /\b(what (have|did) you learn|what you have learned|kya seekha|seekha hai|learning list|things learned)\b/i.test(data.text)) {
            // Zain 2026-12-16: learning details live only in
            // Settings — chat just points there, no list/counts.
            const reply = /\b(kya seekha|seekha hai)\b/i.test(data.text)
              ? "Learning details are in Settings — open the Learning section there."
              : "Learning details live in Settings — open the Learning section there.";
            json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "greeting", request: data.text, summary: reply }, card: null });
            if (task) tasks.finish(task); return;
          }
          // 3D scene maker: describe -> diorama preview + download.
          if (typeof data.text === "string" && data.text.trim()) {
            try {
              const sr = scene3d.handleCommand(data.text.trim(), { threeUrl: "/vendor/three.min.js", lastScenePrompt });
              if (sr && sr.scene) lastScenePrompt = sr.scene.prompt;
              // Verification failure is answered honestly here,
              // never falls through to a substitute image/scene.
              if (sr && !sr.scene) {
                json(res, 200, { reply: sr.reply, scene: null, chatId: recordChat(sr.reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "scene3d-error", request: data.text.trim(), summary: sr.reply }, card: null });
                if (task) tasks.finish(task); return;
              }
              if (sr && sr.scene) {
                json(res, 200, { reply: sr.reply, scene: sr.scene, chatId: recordChat(sr.reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "scene3d", request: data.text.trim(), summary: sr.reply }, card: null });
                if (task) tasks.finish(task); return;
              }
            } catch (e) { logError("scene3d_failed", e, "/api/voice"); }
          }
          // Two-player games (Kelik vs user): tic-tac-toe,
          // chess, dice race, number guessing. Chat+voice.
          if (typeof data.text === "string" && data.text.trim()) {
            try {
              const gr = twoPlayer.handleCommand(data.text.trim(), gameState);
              if (gr && gr.reply) { gameState = gr.state; saveGames();
                json(res, 200, { reply: gr.reply, boardHtml: gr.boardHtml || "", chatId: recordChat(gr.reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "game", request: data.text.trim(), summary: gr.reply }, card: null });
                if (task) tasks.finish(task); return;
              }
            } catch (e) { logError("game_failed", e, "/api/voice"); }
          }
          // Skill Learning: list/run/rename/delete skills.
          // Rename/delete ask first; a plain yes approves only
          // that exact pending skill action.
          if (typeof data.text === "string" && data.text.trim()) {
            try {
              const txt = data.text.trim();
              if (pendingSkillApproval && /^(yes|haan|ha|ok|theek hai|kar do|kardo)\b/i.test(txt)) {
                const pend = pendingSkillApproval; pendingSkillApproval = null;
                const rr = skillsModule.handleSkillCommand(skills, pend.text, { approved: true });
                const reply = (rr && rr.reply) || "Done.";
                json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "skills", action: rr && rr.action, request: txt, summary: reply }, card: null });
                if (task) tasks.finish(task); return;
              }
              if (pendingSkillApproval && /^(no|nahi|na|mat karo|rehne do)\b/i.test(txt)) {
                pendingSkillApproval = null;
                const reply = "Okay, I did not do it.";
                json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "skills", request: txt, summary: reply }, card: null });
                if (task) tasks.finish(task); return;
              }
              const sr2 = skillsModule.handleSkillCommand(skills, txt);
              if (sr2 && sr2.action === "run" && data.apiKeyScope === "chat") {
                const reply = "A chat-only API key cannot run skills or PC actions. Use a tasks key, or run it in Kelik.";
                json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: true, readyToRun: false, plan: { kind: "skills", action: "run", request: txt, summary: reply }, card: reply });
                if (task) tasks.finish(task); return;
              }
              if (sr2 && sr2.action === "run") {
                if (sr2.needsPermission) {
                  const reply = `Skill "${sr2.skill.name}" has a risky step, so it needs approval first. Run it from the Skills tab and confirm.`;
                  json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: true, readyToRun: false, plan: { kind: "skills", action: "run-approval", request: txt, summary: reply }, card: reply });
                  if (task) tasks.finish(task); return;
                }
                if (typeof onApproved !== "function") {
                  const reply = "Running a skill needs the Kelik desktop app.";
                  json(res, 200, { reply, chatId: recordChat(reply), execution: { ok: false, message: reply }, needsPermission: false, readyToRun: false, plan: { kind: "skills", action: "run", request: txt, summary: reply }, card: null });
                  if (task) tasks.finish(task); return;
                }
                const plan = sr2.plan; plan.__task = task;
                const execution = await withTimeout(Promise.resolve().then(() => onApproved(plan)), 150000, "Skill")
                  .catch((e) => ({ ok: false, message: cleanUserError(e) }));
                const rec = skills.recordRun(sr2.skill.id, { ok: Boolean(execution && execution.ok), verified: Boolean(execution && execution.ok) });
                const urdu = false;
                const reply = execution && execution.ok
                  ? (urdu ? `Skill "${sr2.skill.name}" chal gayi aur saboot se check bhi ho gayi. ${execution.message || ""}`.trim()
                          : `Skill "${sr2.skill.name}" ran and was verified. ${execution.message || ""}`.trim())
                  : (urdu ? `Skill "${sr2.skill.name}" nahi chali, fail mark kar di hai. Agli dafa ye kaam ho jaye to Kelik dobara seekh lega. ${execution && execution.message || ""}`.trim()
                          : `Skill "${sr2.skill.name}" failed and is marked failed. Kelik will relearn it from the next verified run. ${execution && execution.message || ""}`.trim());
                json(res, 200, { reply, chatId: recordChat(reply), execution, skill: rec.skill || sr2.skill, needsPermission: false, readyToRun: false, plan: { kind: "skills", action: "run", request: txt, summary: reply }, card: null });
                if (task) tasks.finish(task); return;
              }
              if (sr2 && sr2.reply) {
                if (sr2.needsApproval) pendingSkillApproval = { cmd: sr2.cmd, text: txt };
                json(res, 200, { reply: sr2.reply, chatId: recordChat(sr2.reply), execution: null, needsPermission: Boolean(sr2.needsApproval), readyToRun: false, plan: { kind: "skills", action: sr2.action, request: txt, summary: sr2.reply }, card: sr2.needsApproval ? sr2.reply : null });
                if (task) tasks.finish(task); return;
              }
            } catch (e) { logError("skills_failed", e, "/api/voice"); }
          }
          // Mini Discovery Engine (Research): import/search/
          // patterns/hypotheses/report from chat, sources always.
          if (typeof data.text === "string" && data.text.trim()) {
            try {
              const rr = discovery.handleResearchCommand(data.text.trim());
              if (rr && rr.reply) {
                json(res, 200, { reply: rr.reply, chatId: recordChat(rr.reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "research", action: rr.action, request: data.text.trim(), summary: rr.reply }, card: null });
                if (task) tasks.finish(task); return;
              }
            } catch (e) { logError("research_failed", e, "/api/voice"); }
          }
          // Muse-like assistant features: schedules/reminders,
          // email+calendar (connected token or honest draft/.ics),
          // file creation, background jobs, video. Self-checked.
          if (typeof data.text === "string" && data.text.trim()) {
            try {
              const st = options.settings ? (options.settings.load() || {}) : {};
              const conn = st.connectors || {};
              const r = await assistant.handleCommand(data.text.trim(), {
                gmailToken: conn.gmail && conn.gmail.accessToken,
                calendarToken: conn.calendar && conn.calendar.accessToken,
              });
              if (r && r.reply) {
                json(res, 200, { reply: r.reply, fileDownload: r.download || null, chatId: recordChat(r.reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: r.kind || "assistant", request: data.text.trim(), summary: r.reply }, card: null });
                if (task) tasks.finish(task); return;
              }
            } catch (e) { logError("assistant_failed", e, "/api/voice"); }
          }
          // Leads research (options.leads): search + live-check
          // each business, WhatsApp-evidence / major-flaw gates,
          // dedupe memory on this PC, draft for approval.
          // "approve lead 1" etc. act on the last list. The
          // handler returns null for non-leads text and NEVER
          // sends — approval only unlocks the tap-to-send link.
          if (typeof options.leads === "function"
            && typeof data.text === "string" && data.text.trim()
            && ((typeof voice.parseLeadsCommand === "function" && voice.parseLeadsCommand(data.text.trim()))
              || /\blead\s*(?:number\s*)?\d{1,2}\b/i.test(data.text))) {
            try {
              const reply = await withTimeout(options.leads(data.text.trim(), task ? task.signal : undefined), 150000, "Leads research")
                .catch((e) => { if (task && isTimeout(e)) tasks.cancel(task.id, "timeout"); throw e; });
              if (task.cancelled()) {
                const stopped = "Stopped — leads research is off, nothing was sent.";
                json(res, 200, { reply: stopped, chatId: recordChat(stopped), cancelled: true, execution: null, needsPermission: false, readyToRun: false, plan: { kind: "leads-research", request: data.text.trim(), summary: stopped }, card: null });
                if (task) tasks.finish(task); return;
              }
              if (reply) {
                json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "leads-research", request: data.text.trim(), summary: reply }, card: null });
                if (task) tasks.finish(task); return;
              }
            } catch (e) {
              logError("leads_research_failed", e, "/api/voice");
              const reply = "Leads research could not finish just now — nothing was sent and no lead was marked. Check your internet connection and ask again.";
              json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "leads-research", request: data.text.trim(), summary: reply }, card: null });
              if (task) tasks.finish(task); return;
            }
          }
          // Kaam yaad rakhna: reminders + project resume, run
          // against the PC-only work store (options.work). The
          // explicit ask is the consent for that item; nothing
          // leaves this computer. Attached text files are
          // summarised locally here too (never stored).
          if (typeof data.text === "string" && data.text.trim()) {
            const attached = /^([\s\S]*?)\n\n\[Attached file: ([^\]]+)\]\n([\s\S]*)$/.exec(data.text.trim());
            if (attached && typeof voice.summarizeFileText === "function"
              && /\b(summary|summarise|summarize|read|parho|parh kar|batao|what does|kya likha)\b/i.test(attached[1] + " read")) {
              const reply = voice.summarizeFileText(attached[2].trim(), attached[3]);
              json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "file-summary", request: attached[2].trim(), summary: reply }, card: null });
              if (task) tasks.finish(task); return;
            }
            if (options.work && typeof voice.parseWorkCommand === "function"
              && typeof voice.runWorkCommand === "function") {
              const cmd = voice.parseWorkCommand(data.text.trim());
              if (cmd) {
                const reply = voice.runWorkCommand(options.work, cmd);
                json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "work-memory", request: data.text.trim(), summary: reply }, card: null });
                if (task) tasks.finish(task); return;
              }
            }
          }
          // Long-term memory: stated durable facts (mera naam X
          // hai / business / preference / decision) are kept on
          // this PC only, corrections replace old values, recall
          // ("mera naam kya hai") works in a brand-new chat, and
          // "bhool jao X" deletes. Secrets never save. A fact
          // inside a longer task saves quietly, routing continues.
          if (typeof data.text === "string" && data.text.trim()
            && typeof voice.durableMemoryReply === "function" && options.settings) {
            try {
              const settings = options.settings.load() || {};
              const state = settings.longMemory || { consent: false, items: [] };
              const r = voice.durableMemoryReply(state, data.text.trim());
              if (r && r.nextState) options.settings.save({ ...settings, longMemory: r.nextState });
              if (r && r.reply) {
                json(res, 200, { reply: r.reply, chatId: recordChat(r.reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "greeting", request: data.text, summary: r.reply }, card: null });
                if (task) tasks.finish(task); return;
              }
            } catch { /* memory must never break chat */ }
          }
          // Remember-that: "remember that X" / "yaad rakho X".
          // The command approves this one item, but saving still
          // needs long-memory consent on; consent off saves
          // nothing and explains Settings. Persisted through the
          // existing settings save path (options.settings.save).
          const rememberText = typeof data.text === "string" && data.text.trim()
            ? (typeof voice.parseRememberCommand === "function"
                ? voice.parseRememberCommand(data.text.trim())
                : parseRememberFallback(data.text))
            : null;
          if (rememberText) {
            let reply = "I could not save that memory just now. Nothing was saved.";
            try {
              const settings = options.settings ? options.settings.load() : {};
              const state = (settings && settings.longMemory) || { consent: false, items: [] };
              if (typeof voice.rememberCommandReply === "function") {
                const r = voice.rememberCommandReply(state, rememberText);
                reply = r.reply;
                if (r.saved && r.nextState && options.settings) {
                  options.settings.save({ ...settings, longMemory: r.nextState });
                }
              } else if (state.consent === true && options.settings) {
                const items = Array.isArray(state.items) ? state.items : [];
                if (items.some((i) => i && String(i.text).toLowerCase() === rememberText.toLowerCase())) {
                  reply = "Already remembered.";
                } else {
                  options.settings.save({ ...settings, longMemory: { consent: true, items: [...items, { id: `mem-${Date.now()}`, kind: "fact", text: rememberText, at: Date.now() }] } });
                  reply = `Saved to long-term memory on this computer: "${rememberText}". You can view or delete it anytime in Settings.`;
                }
              } else {
                reply = "I can remember that, but long-term memory is off. Turn on \"Remember my preferences and projects\" in Settings, then tell me again — nothing is saved while it is off.";
              }
            } catch { /* reply stays the honest not-saved line */ }
            json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "greeting", request: data.text, summary: reply }, card: null });
            if (task) tasks.finish(task); return;
          }
          // Canva design work BEFORE image generation/agent:
          // "Canva mein poster banao" must use the approved
          // Canva MCP create-design tool and return the edit
          // link — never a random local image (Zain PC
          // 2026-12-17). Not connected / tool not approved is
          // said plainly, with no substitute image.
          // Open-only ("Canva poster kholo") and explicit
          // Chrome/browser asks are browser work, not MCP.
          const canvaCreate = typeof data.text === "string"
            && /\b(banao|bana do|banado|create|make|generate|design karo|chahiye)\b/i.test(data.text);
          const canvaBrowserAsk = typeof data.text === "string"
            && /\b(khol\w*|open|launch)\b/i.test(data.text)
            && (!canvaCreate || /\b(chrome|browser)\b/i.test(data.text));
          if (typeof data.text === "string" && /\bcanva\b/i.test(data.text) && !canvaBrowserAsk
              && /\b(poster|design|banner|flyer|presentation|slides?|social post|instagram post|logo|thumbnail|cover)\b/i.test(data.text)
              && /\b(banao|bana do|create|make|generate|mein|main|par|pe|design karo|chahiye)\b/i.test(data.text)) {
            let reply;
            let canvaOk = false;
            let canvaImage = null; // poster preview shown IN this chat
            let canvaPreview = undefined;
            try {
              if (!options.mcpStorePath || !options.mcpClient
                  || typeof options.mcpClient.canvaDesignAnswer !== "function") {
                reply = "Canva is not available in this app, so no poster was made — and no random image either.";
              } else {
                const fsx = require("node:fs");
                let servers = [];
                try { servers = JSON.parse(fsx.readFileSync(options.mcpStorePath, "utf8")); } catch {}
                if (!Array.isArray(servers)) servers = [];
                const made = await withTimeout(options.mcpClient.canvaDesignAnswer(
                  servers, data.text.trim(), {
                    openUrl: options.openExternalUrl,
                    onOAuthTokens: (tokens) => {
                      try {
                        const list = JSON.parse(fsx.readFileSync(options.mcpStorePath, "utf8"));
                        const cfg = Array.isArray(list) && list.find((c) => c && /\bcanva\b/i.test(c.name || ""));
                        if (cfg) { cfg.oauth = tokens;
                          fsx.writeFileSync(options.mcpStorePath, JSON.stringify(list), { mode: 0o600 }); }
                      } catch {}
                    },
                  }), 360000, "Canva design");
                reply = made.reply;
                canvaOk = Boolean(made.ok);
                // Show the poster here, in chat (Zain: "canva
                // thori kholna hai, edr chat main chayea"): the
                // signed thumbnail expires in minutes, so fetch
                // the bytes now and hand the bubble a data URL;
                // a small copy is saved with the chat/Library.
                if (made.ok && made.thumbnailUrl) {
                  canvaImage = made.thumbnailUrl;
                  try {
                    const ctl = new AbortController();
                    const timer = setTimeout(() => ctl.abort(), 20000);
                    const imgRes = await fetch(made.thumbnailUrl,
                      { signal: ctl.signal, redirect: "follow" });
                    clearTimeout(timer);
                    const mime = String(imgRes.headers.get("content-type") || "")
                      .split(";")[0].trim().toLowerCase();
                    if (imgRes.ok && /^image\/(png|jpeg|webp|gif)$/.test(mime)) {
                      const buf = Buffer.from(await imgRes.arrayBuffer());
                      if (buf.length && buf.length <= 3000000) {
                        canvaImage = `data:${mime};base64,${buf.toString("base64")}`;
                        if (canvaImage.length <= 400000)
                          canvaPreview = { name: "canva-poster", mimeType: mime, dataUrl: canvaImage };
                      }
                    }
                  } catch { /* signed URL still renders in the bubble */ }
                }
              }
            } catch (e) {
              reply = "The Canva poster could not be made: " + cleanUserMessage(String((e && e.message) || e)) +
                " Random tasveer nahi banai.";
            }
            if (task.cancelled()) reply = "Rok diya — Canva poster nahi banaya.";
            json(res, 200, { reply, chatId: recordChat(reply, "canva-design", canvaOk ? "done" : "failed", canvaPreview),
              imageDataUrl: canvaImage,
              execution: { ok: canvaOk, message: reply }, needsPermission: false,
              readyToRun: canvaOk, cancelled: Boolean(task.cancelled()),
              plan: { kind: "canva-design", request: data.text.trim(), summary: reply }, card: null });
            if (task) tasks.finish(task); return;
          }
          // Image generation: "tasveer banao ..." -> user's own
          // API key or Cloudflare Workers AI (options.generateImage
          // returns null for non-image chat). Image is shown in
          // chat and saved on this PC by the host.
          if (typeof options.generateImage === "function" && typeof data.text === "string" && data.text.trim()) {
            try {
              const made = await withTimeout(
                options.generateImage(data.text.trim(), accountToken(), task.signal), 150000, "Image generation");
              if (task.cancelled()) {
                const reply = "Rok diya — tasveer nahi banai.";
                json(res, 200, { reply, chatId: recordChat(reply), cancelled: true, execution: null, needsPermission: false, readyToRun: false, plan: { kind: "image-generate", request: data.text.trim(), summary: reply }, card: null });
                if (task) tasks.finish(task); return;
              }
              if (made) {
                const dataUrl = made.ok && made.base64
                  ? `data:${made.mimeType || "image/png"};base64,${made.base64}` : null;
                let chatId = data.chatId || null;
                if (options.chats) {
                  try {
                    const preview = dataUrl && dataUrl.length <= 400000
                      ? { name: "generated-image", mimeType: made.mimeType || "image/png", dataUrl }
                      : undefined;
                    chatId = appendChat(data.chatId || null, data.text.trim(),
                      String(made.reply || ""), Date.now(), undefined, preview).id;
                  } catch {}
                }
                json(res, 200, {
                  reply: made.reply, chatId, execution: null, needsPermission: false,
                  readyToRun: Boolean(made.ok), imageDataUrl: dataUrl,
                  route: made.route, model: made.model || "",
                  plan: { kind: "image-generate", request: data.text.trim(), summary: made.reply },
                  card: null,
                });
                if (task) tasks.finish(task); return;
              }
            } catch (e) {
              if (task.cancelled() || isTimeout(e)) {
                // Timed out / stopped: generation may still
                // finish in the background. Falling through to
                // chat could start the same work a second time.
                if (isTimeout(e)) tasks.cancel(task.id, "timeout");
                const reply = task.cancelReason === "timeout"
                  ? "The image was taking too long, so I stopped it. Wait a little before asking again — the first one may still finish."
                  : "Rok diya — tasveer nahi banai.";
                json(res, 200, { reply, chatId: recordChat(reply), cancelled: true, timedOut: isTimeout(e), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "image-generate", request: data.text.trim(), summary: reply }, card: null });
                if (task) tasks.finish(task); return;
              }
              /* other errors fall through to normal chat */
            }
          }
          // Learning routes BEFORE the model brain: a correction
          // ("no, I meant..."), a yesterday-replay and a phrase the
          // user already corrected are local learning, and the
          // brain cannot persist corrections or read screen notes.
          // Sending them to the brain first meant learning was
          // listed in Settings but never changed behaviour.
          // A secret-approved turn arrives with text cleared
          // and originalText already redacted ("[secret] …"):
          // keep that, never resurrect the plain secret word.
          const originalText = typeof data.originalText === "string" && data.originalText
            ? data.originalText
            : (typeof data.text === "string" ? data.text : "");
          data.originalText = originalText;
          if (typeof data.text === "string" && typeof options.screenNote === "function") {
            try { options.screenNote(data.text); } catch {}
          }
          if (typeof data.text === "string" && typeof options.replay === "function") {
            const replayed = await options.replay(data.text).catch(() => null);
            if (replayed && task.cancelled()) {
              const reply = "Stopped — I did not repeat the old task.";
              json(res, 200, { reply, chatId: recordChat(reply), cancelled: true, execution: null, needsPermission: false, readyToRun: false, plan: { kind: "status", request: data.text, summary: reply }, card: null });
              if (task) tasks.finish(task); return;
            }
            if (replayed) { json(res, 200, { ...replayed, chatId: recordChat(replayed.reply) }); if (task) tasks.finish(task); return; }
          }
          if (typeof data.text === "string" && typeof options.applyLearned === "function") {
            try { data.text = options.applyLearned(data.text); } catch {}
          }
          // Bare song name after a song / "which song?" is a
          // local play-song follow-up, never the model brain
          // (Zain PC: brain asked which song, then ignored the
          // name-only answer and asked again).
          const songFollowUp = typeof data.text === "string" && data.text.trim()
            && typeof voice.songNameFollowUp === "function"
            ? voice.songNameFollowUp(session, data.text.trim(), chatTurns) : null;
          if (data.apiKeyScope !== "chat" && typeof options.runAgent === "function" && typeof data.text === "string" && data.text.trim() && !songFollowUp && !(typeof voice.isEverydayCommand === "function" && voice.isEverydayCommand(data.text.trim()))) {
            const agentPromise = Promise.resolve().then(() => options.runAgent(goalWithContext(data.text.trim()), task));
            try {
              const agent = await withTimeout(agentPromise, 75000, "Agent brain");
              if (agent && agent.handled) {
                if (agent.brain) logError("agent_brain_route", new Error(String(agent.brain)), req.url);
                json(res, 200, {
                  reply: cleanUserMessage(agent.message),
                  execution: { ok: agent.ok, message: cleanUserMessage(agent.message) },
                  needsPermission: false, readyToRun: agent.ok,
                  plan: { kind: "agent", request: data.text.trim(), summary: cleanUserMessage(agent.message) },
                  steps: agent.steps || [], card: null, chatId: recordChat(cleanUserMessage(agent.message), "agent", agent.ok ? "done" : "failed"),
                });
                if (task) tasks.finish(task); return;
              }
              if (agent && agent.cancelled) {
                const reply = cleanUserMessage(agent.message) || "Stopped — I cancelled that task.";
                json(res, 200, { reply, chatId: recordChat(reply, "agent", "failed"), cancelled: true, execution: { ok: false, cancelled: true, message: reply }, needsPermission: false, readyToRun: false, plan: { kind: "agent", request: data.text.trim(), summary: reply }, steps: agent.steps || [], card: null });
                if (task) tasks.finish(task); return;
              }
              if (agent && agent.reason === "no-model" && agent.message) {
                // Still try shortcuts for simple things; the
                // no-model note is appended when they cannot help.
                data.noModelMessage = agent.message;
              }
            } catch (e) {
              // Timeout, Stop, or a brain error after it may
              // already have acted: NEVER fall through to the
              // shortcut executor — that ran the same command
              // a second time. Only an explicit handled:false
              // (no model / talk) falls through, above.
              const timedOut = isTimeout(e);
              if (timedOut) {
                tasks.cancel(task.id, "timeout");
                if (options.extensionBridge && typeof options.extensionBridge.cancelTask === "function") {
                  try { options.extensionBridge.cancelTask(task.id); } catch {}
                }
                // Stay registered until the background agent
                // actually settles, so the duplicate guard
                // blocks a repeat in the meantime.
                agentPromise.then(() => tasks.finish(task), () => tasks.finish(task));
              }
              logError("agent_brain_failed", e, "/api/voice");
              const reply = timedOut
                ? "That was taking too long, so I stopped it. Check what already happened on screen before asking again — I will not duplicate it."
                : task.cancelled()
                  ? "Stopped — I cancelled that task."
                  : "That could not be done yet. Check the screen and tell me again — I will not retry blindly.";
              json(res, 200, { reply, chatId: recordChat(reply, "agent", "failed"), cancelled: Boolean(task.cancelled()), timedOut, execution: { ok: false, cancelled: Boolean(task.cancelled()), timedOut, message: reply }, needsPermission: false, readyToRun: false, plan: { kind: "agent", request: data.text.trim(), summary: reply }, card: null });
              if (!timedOut && task) tasks.finish(task);
              return;
            }
          }
          const turn =
            typeof data.answer === "string" && data.answer
              ? voice.answerVoicePermission(
                  session,
                  data.answer === "deny" ? "deny" : "allow",
                  data.answer === "session" ? "session" : data.answer === "always" ? "always" : "once",
                )
              : voice.handleVoiceUtterance(session, String(data.text ?? ""), Date.now(), chatTurns);
          saveSession(data.chatId, turn.session);
          if (turn.plan && turn.plan.kind === "stop") {
            // Spoken/typed stop cancels the running work, not
            // just the pending permission in this chat.
            const others = typeof tasks.cancelOthers === "function"
              ? tasks.cancelOthers(task.id, "stop") : [];
            for (const other of others) {
              if (options.extensionBridge && typeof options.extensionBridge.cancelTask === "function") {
                try { options.extensionBridge.cancelTask(other.id); } catch {}
              }
            }
            if (typeof options.stopSpeak === "function") {
              try { options.stopSpeak(); } catch {}
            }
          }
          if (turn.learnedCorrection && typeof options.learn === "function") {
            try { const m = String(req.headers.cookie || "").match(/kelik_account_session=([^;]+)/);
                options.learn(turn.learnedCorrection, m ? decodeURIComponent(m[1]) : null); } catch {}
          }
          // Really run the approved action and wait for the result.
          // The page must never say "I will do it now" and then go
          // silent: the reply below is what actually happened.
          let execution = null;
          let reply = turn.reply;
          let retryInfo = null;
          let executedPlan = turn.plan;
          let usedLearnedHit = null; // pre-task learned method actually applied
          if (turn.readyToRun && turn.plan && data.apiKeyScope === "chat") {
            execution = { ok: false, message: "A chat-only API key cannot run PC or browser actions." };
            reply = "A chat-only API key cannot run PC or browser actions. Use a tasks key, or ask in Kelik itself. Nothing was done.";
          } else if (turn.readyToRun && turn.plan) {
            if (typeof onApproved === "function") {
              // Learned route first: if this phrase failed on its
              // first route before and the alternate worked, skip
              // straight to the alternate (not-done list teaching).
              let planToRun = turn.plan;
              // Not-done twice (kinds with no safe alternate, e.g.
              // mouse/fill-form): ask / different route instead of
              // repeating the same failure a third time blindly.
              const repeatAdvice = typeof options.repeatedFailure === "function"
                ? options.repeatedFailure(originalText, turn.plan) : null;
              if (repeatAdvice) {
                execution = { ok: false, message: repeatAdvice };
              } else if (typeof options.learnedRoute === "function") {
                try { planToRun = options.learnedRoute(turn.plan, originalText) || turn.plan; } catch {}
              }
              // Learned method BEFORE the task (Zain: "seekhta
              // nahi kaheen se"): lookup first, change the steps,
              // never repeat the first failure. Only applied when
              // the method really changes this plan.
              if (!execution && typeof errorRecovery.lookupBeforeTask === "function") {
                try {
                  const hit = errorRecovery.lookupBeforeTask({
                    request: originalText, plan: planToRun,
                    library: options.learnedLibrary || skillLibrary,
                  });
                  if (hit) { usedLearnedHit = hit; planToRun = hit.plan; }
                } catch {}
              }
              if (!execution) {
              const runOnce = async (plan) => {
                if (task.cancelled()) return task.result();
                plan.__task = task;
                if (data.tabChoice === "same" || data.tabChoice === "new") plan.__tabChoice = data.tabChoice;
                // Harness approval token: issued here, in code,
                // only because the voice permission flow already
                // got the user's yes for this scoped plan (readyToRun
                // + scope + not an everyday kind). The model cannot
                // mint it; executePlan consumes it once.
                if (plan === turn.plan && plan.scope
                    && !(voice.NO_PERMISSION_KINDS && voice.NO_PERMISSION_KINDS.has(plan.kind))
                    && !plan.__approvalToken) {
                  try { plan.__approvalToken = guardrails.issueApproval(plan); } catch {}
                }
                const actionPromise = Promise.resolve().then(() => onApproved(plan));
                try {
                  // Game sessions legitimately run minutes
                  // (read wheel, drag, verify per word); stop
                  // still cancels instantly.
                  // Reels watch runs until the user's Stop by
                  // design — the 150s action timeout must not
                  // cut the feed loop off mid-watch.
                  const isReelsWatch = /^reels-watch\b/.test(String(plan.target || ""))
                    || reelsWatch.isReelsWatchRequest(plan.request);
                  const r = isReelsWatch
                    ? await actionPromise
                    : await withTimeout(actionPromise,
                      plan.kind === "play-game" ? 600000 : 150000, "Action");
                  // Superseded while running: never report the
                  // old task's result as if it still matters.
                  if (task.cancelled() && !(r && r.ok)) return task.result();
                  return r;
                } catch (error) {
                  // Timeout must STOP the background task, not
                  // leave it retrying in the tab (loop cause),
                  // and must never alternate-retry: the first
                  // attempt may still act. The task stays
                  // registered until it truly settles, so the
                  // duplicate guard blocks a repeat meanwhile.
                  if (isTimeout(error)) {
                    tasks.cancel(task.id, "timeout");
                    if (options.extensionBridge && typeof options.extensionBridge.cancelTask === "function") {
                      try { options.extensionBridge.cancelTask(task.id); } catch {}
                    }
                    actionPromise.then(() => tasks.finish(task), () => tasks.finish(task));
                    return { ok: false, cancelled: true, timedOut: true, taskId: task.id,
                      message: "That was taking too long, so I stopped only this task — the other task keeps running in its tab. Check the screen; I will not repeat finished steps." };
                  }
                  if (task.cancelled()) return task.result();
                  logError("action_failed", error, "/api/voice");
                  return { ok: false, message: cleanUserError(error) };
                }
              };
              // Failed command -> alternate route automatically,
              // exactly once (learning.ts runWithAlternateRetry;
              // risky kinds and safety refusals never retry).
              if (typeof voice.runWithAlternateRetry === "function") {
                const outcome = await voice.runWithAlternateRetry(planToRun, runOnce);
                execution = outcome.result;
                if (outcome.retried) {
                  retryInfo = outcome;
                  executedPlan = outcome.alternatePlan;
                } else {
                  executedPlan = planToRun;
                }
              } else {
                execution = await runOnce(planToRun);
                executedPlan = planToRun;
              }
              // Learned-method outcome: success counts up; a
              // failed/retried learned method is removed BEFORE
              // recovery so recovery searches fresh and saves the
              // correction (never the same dead method twice).
              if (usedLearnedHit && execution) {
                const learnedWorked = execution.ok && !(retryInfo && retryInfo.retried);
                errorRecovery.recordLearnedOutcome(usedLearnedHit,
                  learnedWorked ? execution : { ok: false, message: execution.message },
                  executedPlan);
                if (learnedWorked) execution = { ...execution, usedLearned: true,
                  learnedMethod: usedLearnedHit.entry.method };
                else usedLearnedHit = null;
              }
              // Error recovery (Zain): diagnose -> hidden backend
              // search -> varied retry -> verify. User sees plain
              // progress + result only; raw errors logged.
              if (execution && !execution.ok && !execution.cancelled && !execution.timedOut
                  && !execution.noRetry
                  // open-and-type is never recovery-retried
                  // (Zain PC 3.20.77: one poem, eight failed
                  // terminal panels): no strategy varies it,
                  // and a retry after partial typing would
                  // type the text twice. One attempt, one panel.
                  && executedPlan.kind !== "open-and-type"
                  && !errorRecovery.isHardStop(execution, executedPlan)) {
                const recovery = await errorRecovery.recover({
                  // Persistent recovery: distinct safe strategies
                  // (searched methods, alternate, observe-replan,
                  // keyboard-find, official route, subtask), each
                  // checkpointed; ask only after exhausting them.
                  maxAttempts: errorRecovery.MAX_RECOVERY_STRATEGIES,
                  request: originalText, plan: executedPlan, firstResult: execution,
                  library: options.learnedLibrary || skillLibrary,
                  // Learned solutions: local reuse always; central
                  // contribution only with learning consent ON
                  // (shareSignals) + login, via host hook when the
                  // central endpoint exists. No hook = never upload.
                  learningConsent: (() => { try { const st = options.settings ? options.settings.load() : null; return Boolean(st && st.learning && st.learning.shareSignals === true); } catch { return false; } })(),
                  loggedIn: (() => { try { const st = options.settings ? options.settings.load() : null; return Boolean(st && st.account && (st.account.email || st.account.loggedIn)); } catch { return false; } })(),
                  contribute: typeof options.contributeSolution === "function" ? options.contributeSolution : undefined,
                  log: (m) => logError("recovery", new Error(m), "/api/voice"),
                  search: typeof options.webAnswer === "function"
                    ? (q) => options.webAnswer(q, task.signal) : null,
                  attempt: async (strategy, hint, context) => {
                    let p = executedPlan;
                    // Apply backend-search information: if the
                    // findings name an official URL and the task
                    // is opening/clicking something, go straight
                    // to that site instead of repeating the fail.
                    // Search-then-execute (Zain: dxdiag was typed
                    // into the Windows search bar and stopped):
                    // backend search stays hidden, and a hint
                    // naming a known safe terminal command
                    // (dxdiag / netsh wlan / ipconfig) EXECUTES
                    // in the terminal — never Windows search,
                    // never an arbitrary command from a page.
                    if (hint && pcTerminal.learnedHintOp(hint)
                        && ["pc-terminal", "unknown", "question", "windows-search", "mouse", "keyboard"].includes(executedPlan.kind)) {
                      p = { ...executedPlan, kind: "pc-terminal",
                        request: originalText, target: originalText, recoveryHint: hint };
                    }
                    const foundUrl = hint && (String(hint).match(/https?:\/\/[^\s)]+/) || [])[0];
                    if (foundUrl && ["open-app", "mouse", "search-web", "unknown"].includes(executedPlan.kind)
                        && /open|kholo|use|chalao|website|site/i.test(originalText)) {
                      p = { ...executedPlan, kind: "open-website", target: foundUrl.replace(/[.,;]+$/, ""), destination: "chrome" };
                    }
                    if (strategy === "alternate" && typeof voice.alternatePlanFor === "function") {
                      p = voice.alternatePlanFor(executedPlan) || executedPlan;
                    }
                    // Varied recovery routes are genuinely different
                    // plans, not the same attempt renamed.
                    if (strategy === "observe-replan"
                        && ["mouse", "open-app", "open-website", "play-song", "search-web"].includes(executedPlan.kind)) {
                      p = { ...executedPlan, kind: "mouse",
                        target: `scroll and search page then ${originalText}`,
                        request: originalText };
                    } else if (strategy === "keyboard-find"
                        && ["mouse", "open-website", "play-song", "search-web"].includes(executedPlan.kind)) {
                      p = { ...executedPlan, kind: "keyboard",
                        target: originalText, request: originalText };
                    } else if (strategy === "official-route"
                        && ["open-app", "mouse", "unknown"].includes(executedPlan.kind)) {
                      p = { ...executedPlan, kind: "search-web",
                        target: originalText, request: originalText };
                    } else if (strategy === "subtask" && executedPlan.kind === "pc-terminal") {
                      p = { ...executedPlan,
                        request: originalText.split(/,|\band then\b|\bphir\b/i)[0].trim() || originalText,
                        target: originalText.split(/,|\band then\b|\bphir\b/i)[0].trim() || originalText };
                    }
                    // Varied, never identical: a failed PC-terminal
                    // compound retries as its concrete sub-task;
                    // a failed open-app naming a site retries as
                    // open-website in Chrome. Same plan again only
                    // produced repeated failed terminal panels.
                    if (p === executedPlan && executedPlan.kind === "pc-terminal"
                        && /downloads/i.test(originalText) && /bari|largest|biggest/i.test(originalText)) {
                      p = { ...executedPlan, request: "Downloads mein sab se bari 5 files konsi hain", target: "Downloads mein sab se bari 5 files konsi hain" };
                    } else if (p === executedPlan && executedPlan.kind === "open-app"
                        && /chatgpt|claude|vercel|github/i.test(originalText)) {
                      const site = (originalText.match(/chatgpt|claude|vercel|github/i) || ["chatgpt"])[0].toLowerCase();
                      const urls = { chatgpt: "https://chatgpt.com", claude: "https://claude.ai", vercel: "https://vercel.com", github: "https://github.com" };
                      p = { ...executedPlan, kind: "open-website", target: urls[site], destination: "chrome" };
                    }
                    if (hint) p = { ...p, recoveryHint: hint };
                    // Never rerun the IDENTICAL plan (Zain PC
                    // 3.20.77: repeated failed terminal panels
                    // for one task): a strategy that could not
                    // vary the plan returns the first failure
                    // without spawning another panel; the next
                    // genuinely different strategy still runs.
                    if (p === executedPlan) return execution;
                    executedPlan = p;
                    return runOnce(p);
                  },
                }).catch(() => null);
                if (recovery && recovery.result
                    && !(/\b(deployment|latest release)\b/i.test(originalText)
                      && !(recovery.result.verification && recovery.result.verification.verified))) {
                  execution = recovery.result;
                  if (recovery.progress && recovery.progress.length)
                    execution = { ...execution, recoveryProgress: recovery.progress };
                  if (recovery.usedLearned) execution = { ...execution, usedLearned: true };
                  if (recovery.learnedMethod)
                    execution = { ...execution, learnedMethod: recovery.learnedMethod };
                }
              }
              // Self-healing auto-invoke (Zain 2026-12-18:
              // "self healing pehle perfect karo" — it existed
              // but never ran on a failure): still failed after
              // recovery -> diagnose from the request, hidden
              // backend search, allow-listed safe fix only
              // (reroute to the known op / retry the exact step /
              // reconnect extension / forget a failed learned
              // method), verify the real task result, learn the
              // verified heal. Hard stops never heal.
              if (execution && !execution.ok && !execution.cancelled && !execution.timedOut
                  && !execution.noRetry
                  && executedPlan.kind !== "open-and-type"
                  && !execution.partial && !execution.needsPermission
                  && !errorRecovery.isHardStop(execution, executedPlan)) {
                const healLibrary = options.learnedLibrary || skillLibrary;
                const healed = await selfHeal.heal({
                  signal: { message: execution.message || "", kind: executedPlan.kind, request: originalText, tab: workTabs.tabForPlan(executedPlan, originalText) },
                  library: healLibrary,
                  search: typeof options.webAnswer === "function"
                    ? (q) => options.webAnswer(q, task.signal) : null,
                  fixes: {
                    "reroute-known-op": async () => {
                      const cls = pcTerminal.classifyPcTask(originalText);
                      if (!cls || cls.op === "unknown" || cls.op === "refuse")
                        throw new Error("no known safe op");
                      const p = { ...executedPlan, kind: "pc-terminal",
                        request: originalText, target: originalText, __selfHeal: true };
                      executedPlan = p;
                      return { result: await runOnce(p) };
                    },
                    "retry-varied": async () => {
                      const adSkip = /skip.*\bad\b|\bad\b.*skip/i.test(originalText);
                      const p = adSkip
                        ? { ...executedPlan, kind: executedPlan.kind === "keyboard" ? "keyboard" : "mouse",
                            target: "skip ad", request: "skip ad", __selfHealRetry: true }
                        : { ...executedPlan, __selfHealRetry: true };
                      executedPlan = p;
                      return { result: await runOnce(p) };
                    },
                    "reconnect-extension": async () => {
                      if (options.extensionBridge && typeof options.extensionBridge.repair === "function")
                        await options.extensionBridge.repair().catch(() => null);
                      return { result: await runOnce(executedPlan) };
                    },
                    "forget-failed-learned": async () => {
                      try { if (healLibrary && healLibrary.forget) healLibrary.forget(originalText); } catch {}
                      return { result: await runOnce(executedPlan) };
                    },
                  },
                }).catch(() => null);
                if (healed && healed.outcome === "healed" && healed.result && healed.result.ok) {
                  execution = { ...healed.result, selfHealed: true,
                    learnedMethod: healed.learned ? `reroute-known-op:${healed.issue}` : execution.learnedMethod };
                } else if (healed) {
                  execution = { ...execution, selfHeal: { issue: healed.issue, outcome: healed.outcome } };
                }
              }
              }
            } else {
              execution = { ok: false, message: "Kelik cannot use your PC from this page alone. Start the Kelik desktop app, or kelik voice-app, on this computer." };
            }
            if (execution && typeof execution.message === "string") {
              reply = typeof voice.conversationalReply === "function"
                ? voice.conversationalReply(String(data.text || turn.plan.request || ""), execution.ok, execution.message, executedPlan.kind)
                : (execution.ok ? execution.message : "That didn't work — " + execution.message + " Tell me the exact name and I'll try again.");
              if (turn.learnedCorrection) {
                const urduLearned = false;
                reply = (urduLearned ? "Samajh gaya — seekh liya hai, agli baar yahi karunga. " : "Got it — I learned that, and I'll do it this way next time. ") + reply;
              }
              if (execution.ok && execution.usedLearned) {
                const urduL = false;
                reply = (urduL ? "Seekha hua tareeqa use kiya. "
                  : "I used the method I learned last time. ") + reply;
              }
              if (retryInfo) {
                const urdu = false;
                reply = (execution.ok
                  ? (urdu ? "Pehla tareeqa nahi chala, to dusre tareeqe se kar diya. " : "The first way didn't work, so I did it another way. ")
                  : (urdu ? "Pehla tareeqa nahi chala, dusra tareeqa bhi try kiya. " : "The first way didn't work, so I also tried another way. ")) + reply;
              }
            }
            if (turn.plan && turn.plan.kind === "unknown" && data.noModelMessage) {
              reply = `${reply} For open-ended tasks I need a free model key in Settings; everyday commands work without one.`;
            }
          }
          // Unknown TASK (not a question): hidden backend search
          // -> apply method -> verify -> save learned solution,
          // so the second run needs no search (Zain: "internet
          // se bhi nahi seekh raha peeche se"). Only an
          // actionable allow-listed method executes; otherwise
          // fall through to the plain web answer below.
          if (turn.plan && turn.plan.kind === "unknown" && !execution
              && typeof onApproved === "function"
              && typeof options.webAnswer === "function"
              && typeof data.text === "string"
              && /\b(check|batao|kholo|open|run|karo|dikhao|find|dhundo|chalao|lagao|fix|theek karo)\b/i.test(data.text)
              && !/^\s*(what|who|why|when|where|kya|kaun|kyun)\b/i.test(data.text)) {
            try {
              const learnedRun = await errorRecovery.learnUnknown({
                request: originalText, plan: turn.plan,
                library: options.learnedLibrary || skillLibrary,
                search: (q) => options.webAnswer(q, task.signal),
                attempt: async (strategy, hint) => {
                  const applied = errorRecovery.planWithLearnedMethod(
                    turn.plan, hint, originalText);
                  if (!applied) return { ok: false, message: "no actionable method" };
                  const p = { ...applied.plan, __task: task };
                  executedPlan = p;
                  return onApproved(p);
                },
              });
              if (learnedRun && learnedRun.ok) {
                execution = learnedRun;
                const urduU = false;
                reply = (learnedRun.usedLearned
                  ? (urduU ? "Seekha hua tareeqa use kiya. " : "I used the method I learned last time. ")
                  : "") + (learnedRun.message || reply);
              } else {
                // Self-heal the unknown: if the request is really
                // a known safe PC op (duplicate files, unused
                // apps), diagnose + hidden search + reroute +
                // verify + learn instead of giving up.
                const healed = await selfHeal.heal({
                  signal: { message: "unknown task", kind: "unknown", request: originalText, tab: workTabs.tabForRequest(originalText) },
                  library: options.learnedLibrary || skillLibrary,
                  search: (q) => options.webAnswer(q, task.signal),
                  fixes: {
                    "reroute-known-op": async () => {
                      const cls = pcTerminal.classifyPcTask(originalText);
                      if (!cls || cls.op === "unknown" || cls.op === "refuse")
                        throw new Error("no known safe op");
                      const p = { ...turn.plan, kind: "pc-terminal",
                        request: originalText, target: originalText,
                        __task: task, __selfHeal: true };
                      executedPlan = p;
                      return { result: await onApproved(p) };
                    },
                  },
                }).catch(() => null);
                if (healed && healed.outcome === "healed" && healed.result && healed.result.ok) {
                  execution = { ...healed.result, selfHealed: true };
                  reply = healed.result.message || reply;
                }
              }
            } catch (e) { logError("learn_unknown_failed", e, "/api/voice"); }
          }
          // Clear question Kelik cannot answer -> search the
          // internet and answer with the source (no key needed).
          if (!execution && turn.plan && (turn.plan.kind === "unknown" || turn.plan.kind === "question") && typeof options.webAnswer === "function" && typeof data.text === "string") {
            try {
              const lastUserTurn = [...chatTurns].reverse().find((t) => t.role === "user");
              // Only a real follow-up ("uski price?", "aur wo?") inherits
              // the previous topic; a fresh short question stands alone.
              const isFollow = /^(uski|uske|uska|wo|woh|wahi|aur|phir|iska|iski|it|that|same|again)\b/i.test(data.text.trim());
              const webQuery = lastUserTurn && isFollow ? lastUserTurn.text + " " + data.text : data.text;
              const web = await withTimeout(
                Promise.resolve().then(() => options.webAnswer(webQuery, task.signal)), 60000, "Web answer");
              if (task.cancelled()) reply = "Rok diya — jawab nahi dhunda.";
              else if (web && web.answer) reply = web.answer;
            } catch {}
          }
          // Skill Learning: a verified completed task becomes
          // a named skill (no personal data). Reply says so.
          if (execution && execution.ok && !execution.partial && !execution.cancelled
            && !/^reels-watch\b/.test(String((executedPlan && executedPlan.target) || ""))
            && executedPlan && !executedPlan.__skillId
            && !(/\b(deployment|latest release)\b/i.test(originalText)
              && !(execution.verification && execution.verification.verified))
            && !(execution.verification && execution.verification.verified === false)) {
            try {
              const sv = skills.saveFromVerifiedTask({
                request: originalText, plan: executedPlan,
                method: execution.learnedMethod || executedPlan.__learnedMethod || "",
                execution: { ok: true, verified: true, message: execution.message || reply },
              });
              if (sv.saved) {
                const urdu = false;
                reply += urdu
                  ? ` Ye kaam skill "${sv.skill.name}" ke naam se save kar liya hai — agli dafa bolo: skill chalao ${sv.skill.name}.`
                  : ` Saved as skill "${sv.skill.name}" — next time say: run skill ${sv.skill.name}.`;
              }
            } catch (e) { logError("skill_save_failed", e, "/api/voice"); }
          }
          if (typeof options.noteCommand === "function" && originalText.trim()) {
            try { const m = String(req.headers.cookie || "").match(/kelik_account_session=([^;]+)/);
              // Heard = what the user actually said (before learned
              // corrections); understood = the route that finally
              // ran, with first/alternate kinds so the next attempt
              // can skip a route that already failed once.
              options.noteCommand({
                heard: originalText.trim(),
                understood: executedPlan ? executedPlan.kind : "unknown",
                result: reply, ok: execution ? execution.ok : !turn.needsPermission,
                ...(retryInfo ? { firstKind: turn.plan.kind, alternate: retryInfo.alternatePlan.kind } : {}),
              }, m ? decodeURIComponent(m[1]) : null); } catch {}
          }
          // Secure card: only a nonce-bound request shows the
          // card in the UI. A bare "give secure card" turn mints
          // one only if exactly one login page is showing.
          let secureCardRequest = execution && execution.secureCardRequest
            ? execution.secureCardRequest : null;
          if (!secureCardRequest && /secure card/i.test(reply)
              && typeof options.issueSecureCardForCurrentPage === "function") {
            secureCardRequest = await options.issueSecureCardForCurrentPage()
              .catch(() => null);
            if (!secureCardRequest)
              reply += " The password field on the login page was not confirmed, so no card was shown yet — open the login page and ask again.";
          }
          let shownReply = cleanUserMessage(reply);
          let shownCard = voice.pendingPermissionCard(sessionFor(data.chatId));
          if (turn.needsPermission && turn.plan && loadStoredSecretWords()) {
            shownReply = shownReply
              .replace(/\s*Say yes to allow[^.]*\./g, "")
              .replace(/\s*Say yes[^.]*\./g, "")
              + " " + secretApprovalPrompt(turn.plan);
            if (shownCard) shownCard += "\nVoice/chat approval needs your secret yes-word.";
          }
          json(res, 200, {
            secureCardRequest,
            reply: shownReply,
            chatId: recordChat(shownReply, executedPlan ? executedPlan.kind : "", execution ? (execution.ok ? "done" : "failed") : "replied"),
            execution,
            needsPermission: turn.needsPermission,
            readyToRun: turn.readyToRun,
            plan: executedPlan ? { ...executedPlan, __task: undefined } : executedPlan,
            ...(retryInfo ? { retried: true, firstPlanKind: turn.plan.kind } : {}),
            workTab: workTabs.tabForPlan(executedPlan, originalText),
            taskId: task.id, cancelled: Boolean(execution && execution.cancelled),
            timedOut: Boolean(execution && execution.timedOut),
            tasks: tasks.status(),
            card: shownCard,
          });
          // Timed-out action: finish only when the background
          // work settles (scheduled in runOnce), keeping the
          // duplicate guard armed until then.
          if (task && !(execution && execution.timedOut)) tasks.finish(task);
        } catch (e) {
          if (task) tasks.finish(task);
          logError("voice_turn_failed", e, "/api/voice");
          json(res, 400, { reply: "Sorry, I could not understand that. Please try again." });
        }
      });
      return;
    }
    // Never blank (Zain PC 2026-12-16): an unknown page route
    // (e.g. a form submit landing on "/?" when a script failed,
    // or an old bookmark) falls back to the Kelik home page.
    // Unknown API routes stay JSON 404.
    if (req.method === "GET" && !req.url.startsWith("/api/")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": tokenCookie });
      res.end(voice.voiceInterfaceHtml(version || ""));
      return;
    }
    json(res, 404, { error: "Not found" });
  });
  return server;
}

/** Listen on an OS-chosen free port on 127.0.0.1 only. */
function listenLocal(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${address.port}/`);
    });
  });
}

module.exports = { createKelikDesktopServer, tickReminders, listenLocal, redactSettings, mergeApiKey, mergeSettingsSave: mergeApiKey, localApiGuard, isLoopbackHost,
  storedSecretWords, setSecretWords, changeSecretWords, verifySecretWord,
  evaluateSecretApproval, secretApprovalPrompt, planSecretAction,
  isSecretApprovalAttempt, SECRET_WORD_MAX_ATTEMPTS };
