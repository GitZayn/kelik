"use strict";
/**
 * Real execution of approved Kelik Voice plans (3.20.36).
 *
 * This runs ONLY after the permission card was allowed (deny by
 * default in the voice session). Every kind either really runs
 * on this computer or says plainly why it cannot — Kelik never
 * pretends an action ran. Passwords and payments are never
 * entered by Kelik, even with permission.
 */
const { execFile: defaultExecFile, spawn: defaultSpawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const fsDefault = require("node:fs");
const { cleanUserMessage } = require("./error-log.cjs");
const stepBrowser = require("./step-browser.cjs");
const googleRouting = require("./google-routing.cjs");
const businessApp = require("./business-app.cjs");
const game2048 = require("./game-2048.cjs");
const gameWords = require("./game-words.cjs");
const gameJigsaw = require("./game-jigsaw.cjs");
const skydive = require("./skydive.cjs");
const pcTerminal = require("./pc-terminal.cjs");
const guardrails = require("./guardrails.cjs");
// Expert PC workflow, Phase 1 thin path (Zain approved
// 2026-12-17 "karo lets try"): workflow.cjs decides gates/
// proofs/limits, pc-mouse.cjs is the real mouse/keyboard.
// Read-only terminal queries (disk/largest/GPU/Wi-Fi) need
// NO approval (Zain decision); every other terminal command,
// guarded element and guarded key needs exact approval first.
const workflow = require("./workflow.cjs");
const pcMouse = require("./pc-mouse.cjs");
const taskRecord = require("./task-record.cjs");
const agentContract = require("./agent-contract.cjs");
const verifyInterface = require("./verify-interface.cjs");
const planner = require("./planner.cjs");
const outcomePlanner = require("./outcome-planner.cjs");
const recoveryCheckpoint = require("./recovery-checkpoint.cjs");
const reelsWatch = require("./reels-watch.cjs");
const clickFinder = require("./click-finder.cjs");
let liveModeOn = false;
const liveOverride = skydive.createOverride();
const os = require("node:os");
const path = require("node:path");

/* ---- expert workflow wiring helpers (Phase 1) ---- */

/** Per-task Stop: signal, task.cancelled(), or host
 *  isStopped(clientTaskId). Stopping one task never stops
 *  another — the id is passed through untouched. */
function stoppedNow(plan, deps = {}) {
  const task = (plan && plan.__task) || deps.task || null;
  if (deps.signal && deps.signal.aborted) return true;
  if (task && task.signal && task.signal.aborted) return true;
  if (task && typeof task.cancelled === "function") {
    try { if (task.cancelled()) return true; } catch {}
  }
  const clientTaskId = deps.clientTaskId || (plan && plan.clientTaskId)
    || (task && (task.clientTaskId || task.id)) || undefined;
  if (deps.isStopped === true) return true;
  if (typeof deps.isStopped === "function") {
    try { return Boolean(deps.isStopped(clientTaskId)); } catch { return false; }
  }
  return false;
}
function stoppedResultFor(plan, deps = {}) {
  const task = (plan && plan.__task) || deps.task || null;
  return { ok: false, stopped: true, cancelled: true,
    clientTaskId: deps.clientTaskId || (plan && plan.clientTaskId) || undefined,
    taskId: task ? task.id : undefined,
    message: isRomanUrduText(plan && plan.request)
      ? "Rok diya — ye kaam wahin band, aage kuch nahi kiya. Doosra kaam apni jagah chalta rahega."
      : "Stopped — that task ended right there and nothing more was done. Other tasks keep running.",
    verification: { verified: false, evidence: "per-task Stop honoured before acting", attempts: 0 } };
}
/** Deps handed to pc-mouse: Stop + approval + language travel
 *  with every mouse/keyboard step. deps.approved is host-flow
 *  only (permission card / guardrails exact approval); a
 *  model-supplied plan.approved is never read here. */
function pcDepsFor(plan, deps = {}) {
  const task = (plan && plan.__task) || deps.task || null;
  return {
    execFile: deps.execFile,
    signal: deps.signal || (task && task.signal) || undefined,
    isStopped: deps.isStopped,
    clientTaskId: deps.clientTaskId || (plan && plan.clientTaskId)
      || (task && (task.clientTaskId || task.id)) || undefined,
    task: task || undefined,
    approved: Boolean(deps.approved),
    urdu: isRomanUrduText(plan && plan.request),
    probeElement: deps.probeElement,
    readElement: deps.readElement,
  };
}
/** User grabbed mouse/keyboard: pause, never fight. Resume
 *  re-reads the screen; a changed window/tab means re-plan. */
function takeoverPause(plan, deps = {}) {
  if (!deps.inputEvent) return null;
  const cls = pcMouse.classifyInputEvent(deps.inputEvent, deps.expectedInput || {});
  if (!cls.takeover) return null;
  const resume = pcMouse.resumeContext(
    deps.resumeBefore || { windowTitle: plan.windowTitle || "", url: plan.url || "" },
    deps.resumeAfter || { windowTitle: deps.currentWindowTitle || "", url: deps.currentUrl || "" });
  return { ok: false, takeover: true, paused: true, resume,
    clientTaskId: deps.clientTaskId || plan.clientTaskId || undefined,
    message: isRomanUrduText(plan.request)
      ? "Tum ne control le liya, main wahin ruk gaya. Jab kaho ge, screen dobara parh kar wahin se aage karunga."
      : "You took control, so I paused right there. Say the word and I'll re-read the screen and continue from that step.",
    verification: { verified: false,
      evidence: `user input classified as takeover (${cls.reason || cls.who}); resume=${resume.action}, screen re-read required` } };
}
function enrichTakeover(result, plan, deps = {}) {
  if (!result || !(result.takeover || result.paused)) return result;
  if (!result.resume) {
    result.resume = pcMouse.resumeContext(
      deps.resumeBefore || { windowTitle: plan.windowTitle || "", url: plan.url || "" },
      deps.resumeAfter || { windowTitle: deps.currentWindowTitle || "", url: deps.currentUrl || "" });
  }
  if (deps.clientTaskId || plan.clientTaskId)
    result.clientTaskId = deps.clientTaskId || plan.clientTaskId;
  return result;
}
function permissionResult(gate, message, approvalCard) {
  return { ok: false, needsPermission: true, askUser: true, gate,
    approvalCard: approvalCard || workflow.approvalCard(
      { command: gate.command, key: gate.key,
        elementName: gate.name, elementType: gate.type }).card,
    message,
    verification: { verified: false, attempts: 0,
      evidence: `workflow gate blocked before acting: ${gate.category} — ${gate.reason || ""}` } };
}
/** Window-title aliases for reuse-first open (substring match
 *  against real open-window titles, longest first). */
function appAliases(name) {
  const table = {
    "google chrome": ["google chrome", "chrome"],
    chrome: ["chrome"],
    "file explorer": ["file explorer", "explorer"],
    explorer: ["file explorer", "explorer"],
    files: ["file explorer", "explorer"],
    vscode: ["visual studio code", "vscode"],
    "visual studio code": ["visual studio code", "vscode"],
    code: ["visual studio code"],
    calculator: ["calculator"], calc: ["calculator"],
    paint: ["paint"], "microsoft paint": ["paint"], "paint 3d": ["paint"],
    word: ["microsoft word", "word"], excel: ["microsoft excel", "excel"],
    powerpoint: ["microsoft powerpoint", "powerpoint"],
    settings: ["settings"], notepad: ["notepad"],
    terminal: ["windows terminal", "terminal"],
    powershell: ["powershell", "windows powershell"],
    cmd: ["command prompt", "cmd"],
    edge: ["microsoft edge", "edge"], firefox: ["firefox"],
    spotify: ["spotify"], whatsapp: ["whatsapp"],
  };
  return table[name] || [name];
}
function normalizeKeyName(raw) {
  return String(raw || "").trim().toLowerCase()
    .replace(/\bcontrol\b/g, "ctrl").replace(/\s*\+\s*/g, "+")
    .replace(/^(ctrl|alt|shift|win|meta)\s+(?=[a-z0-9]|f\d)/, "$1+")
    .replace(/\s+/g, "");
}
/** Enter means different things in different places; the
 *  context comes from the plan when it carries one, else from
 *  explicit words in the request. Unknown stays unknown —
 *  the gate then asks, it never guesses. */
function keyContextFor(plan) {
  const carried = plan.context || plan.keyContext || {};
  const kind = String(carried.kind || carried.elementKind
    || plan.elementKind || plan.fieldKind || "").toLowerCase();
  const command = carried.command || plan.command || "";
  if (kind) return { kind, command };
  const req = String(plan.request || "").toLowerCase();
  if (/\b(terminal|powershell|command prompt|cmd)\b/.test(req))
    return { kind: "terminal", command };
  if (/\b(send|message|compose|chat)\b/.test(req)) return { kind: "message", command };
  if (/\b(form|submit)\b/.test(req)) return { kind: "form", command };
  if (/\b(search|address bar)\b/.test(req)) return { kind: "search", command };
  if (/\b(notepad|editor|document|likho|write)\b/.test(req)) return { kind: "editor", command };
  return { kind: "", command };
}

const APPS = {
  win32: {
    chrome: ["cmd.exe", ["/c", "start", "", "chrome"]],
    "google chrome": ["cmd.exe", ["/c", "start", "", "chrome"]],
    edge: ["cmd.exe", ["/c", "start", "", "msedge"]],
    firefox: ["cmd.exe", ["/c", "start", "", "firefox"]],
    // Shell-start these: on Windows 11 Notepad/Paint/Calculator
    // are Store/UWP apps and spawning the bare .exe name fails
    // with ENOENT (Zain's PC: "open paint" -> spawn mspaint.exe
    // ENOENT). `cmd /c start` resolves them like the Start menu.
    notepad: ["cmd.exe", ["/c", "start", "", "notepad"]],
    calculator: ["cmd.exe", ["/c", "start", "", "calculator:"]],
    calc: ["cmd.exe", ["/c", "start", "", "calculator:"]],
    explorer: ["cmd.exe", ["/c", "start", "", "explorer"]],
    "file explorer": ["cmd.exe", ["/c", "start", "", "explorer"]],
    files: ["cmd.exe", ["/c", "start", "", "explorer"]],
    vscode: ["cmd.exe", ["/c", "start", "", "code"]],
    "visual studio code": ["cmd.exe", ["/c", "start", "", "code"]],
    code: ["cmd.exe", ["/c", "start", "", "code"]],
    word: ["cmd.exe", ["/c", "start", "", "winword"]],
    excel: ["cmd.exe", ["/c", "start", "", "excel"]],
    powerpoint: ["cmd.exe", ["/c", "start", "", "powerpnt"]],
    paint: ["cmd.exe", ["/c", "start", "", "ms-paint:"]],
    "paint 3d": ["cmd.exe", ["/c", "start", "", "ms-paint:"]],
    "microsoft paint": ["cmd.exe", ["/c", "start", "", "ms-paint:"]],
    settings: ["cmd.exe", ["/c", "start", "", "ms-settings:"]],
    terminal: ["cmd.exe", ["/c", "start", "", "wt"]],
    powershell: ["cmd.exe", ["/c", "start", "", "powershell"]],
    cmd: ["cmd.exe", ["/c", "start", "", "cmd"]],
    spotify: ["cmd.exe", ["/c", "start", "", "spotify:"]],
    whatsapp: ["cmd.exe", ["/c", "start", "", "whatsapp:"]],
  },
  darwin: {
    chrome: ["open", ["-a", "Google Chrome"]],
    "google chrome": ["open", ["-a", "Google Chrome"]],
    safari: ["open", ["-a", "Safari"]],
    firefox: ["open", ["-a", "Firefox"]],
    calculator: ["open", ["-a", "Calculator"]],
    finder: ["open", ["-a", "Finder"]],
    files: ["open", ["-a", "Finder"]],
    vscode: ["open", ["-a", "Visual Studio Code"]],
    code: ["open", ["-a", "Visual Studio Code"]],
    terminal: ["open", ["-a", "Terminal"]],
    spotify: ["open", ["-a", "Spotify"]],
    whatsapp: ["open", ["-a", "WhatsApp"]],
    settings: ["open", ["-a", "System Settings"]],
  },
  linux: {
    chrome: ["google-chrome", []],
    "google chrome": ["google-chrome", []],
    firefox: ["firefox", []],
    calculator: ["gnome-calculator", []],
    files: ["xdg-open", [os.homedir()]],
    explorer: ["xdg-open", [os.homedir()]],
    vscode: ["code", []],
    code: ["code", []],
    terminal: ["xterm", []],
    spotify: ["spotify", []],
  },
};

/** Process / app names for "close <app>" (graceful, never force). */
const CLOSE_NAMES = {
  win32: {
    chrome: "chrome.exe", "google chrome": "chrome.exe", edge: "msedge.exe",
    firefox: "firefox.exe", notepad: "notepad.exe", calculator: "calc.exe",
    calc: "calc.exe", paint: "mspaint.exe", word: "winword.exe",
    excel: "excel.exe", powerpoint: "powerpnt.exe", spotify: "spotify.exe",
    whatsapp: "whatsapp.exe", terminal: "windowsterminal.exe",
    powershell: "powershell.exe", cmd: "cmd.exe", vscode: "code.exe",
    "visual studio code": "code.exe", code: "code.exe",
    explorer: "explorer.exe", "file explorer": "explorer.exe",
    youtube: "chrome.exe", song: "chrome.exe", music: "chrome.exe",
  },
  darwin: {
    chrome: "Google Chrome", "google chrome": "Google Chrome", safari: "Safari",
    firefox: "Firefox", calculator: "Calculator", spotify: "Spotify",
    whatsapp: "WhatsApp", terminal: "Terminal", vscode: "Visual Studio Code",
    code: "Visual Studio Code", settings: "System Settings",
    youtube: "Google Chrome", song: "Google Chrome", music: "Google Chrome",
  },
  linux: {
    chrome: "chrome", "google chrome": "chrome", firefox: "firefox",
    calculator: "gnome-calculator", spotify: "spotify", code: "code",
    vscode: "code", youtube: "chrome", song: "chrome", music: "chrome",
  },
};


/**
 * Zain's rule: search ONLY what he said to search, never his
 * whole prompt. Strip instruction + destination words here too
 * (executor is the last gate, whatever route produced target).
 */
function cleanQuery(text) {
  let q = String(text || "").trim().replace(/[.?!]+$/, "");
  // Destination first (Zain PC 3.20.55 fragment leak).
  q = q
    .replace(/\b(in|on|inside)\s+((your|the|my)\s+)?(kelik\s+)?browser\b/gi, " ")
    .replace(/\b(in|on|inside)\s+(the\s+|your\s+|my\s+)?kelik\b/gi, " ")
    .replace(/\bkelik(\s+browser)?\s+(mein|main|me|par|pe)\b/gi, " ")
    .replace(/\b(apne|apnay|tumhare|kelik ke)\s+browser\s+(mein|main|me)\b/gi, " ")
    .replace(/\bbrowser\s+(mein|main|me)\b/gi, " ")
    .replace(/\b(in|on|inside)\s+(my\s+|the\s+)?(youtube|you tube|spotify|facebook|chrome|google)\b/gi, " ")
    .replace(/\b(mere|meri|my)\s+(google\s+)?chrome\s+(pe|par|mein|main|me)?\b/gi, " ")
    .replace(/\b(youtube|you tube|spotify|facebook|chrome)\s+(par|pe|mein|main|me)\b/gi, " ")
    .replace(/\b(in|on|inside)\s+(the\s+)?(windows\s+|taskbar\s+)?search\s+(bar|box)\b/gi, " ")
    .replace(/\b(windows\s+|taskbar\s+)?search\s+(bar|box)\s+(mein|main|me)\b/gi, " ")
    .replace(/\b(windows|taskbar)\s+search\s+(mein|main|me|par)\b/gi, " ")
    .replace(/\s+/g, " ").trim();
  q = q
    .replace(/^(kelik[, ]*)?(please\s+)?(open|kholo|khol do|launch|go to)\s+(youtube|you tube|spotify|google|facebook|gmail|instagram|tiktok|twitter|linkedin|netflix|whatsapp)\s+(and|aur|phir|then)\s+/i, "")
    .replace(/^(kelik[, ]*)?(please\s+)?(youtube|you tube|spotify|google|facebook|gmail|instagram|tiktok|twitter|linkedin|netflix|whatsapp)\s+(kholo|khol do|open karo|open)?\s*(aur|and|phir|then)\s+/i, "")
    .replace(/^(kelik[, ]*)?(please\s+)?(youtube|you tube|spotify)\s+(par|pe|mein|main|me)\s+/i, "");
  for (let i = 0; i < 4; i++) {
    const before = q;
    q = q.replace(/^(kelik[, ]*)?(please\s+)?(search|google|find online|find|look up|look for|show me|suggest|recommend|open|play|watch|put on|listen to|chalao|lagao|kholo)(\s+(song|music|gaana|web|online))?(\s+for|\s+karo|\s+kar do|\s+me)?\s+/i, "")
      .replace(/^(for|about)\s+/i, "").trim();
    if (q === before) break;
  }
  return q.replace(/\s+(search karo|search kar do|chalao|lagao|sunao|kholo)\s*$/i, "")
    .replace(/\s+(song|music|gaana)\s*$/i, "").replace(/\s+/g, " ").trim();
}

/** Combined open+play/search ("Open YouTube and play Odnogo
 * song"): executor last gate — an open-only plan carrying a
 * play clause runs the full step-by-step play flow instead of
 * opening the page and falsely claiming done. */
function combinedPlayQuery(request) {
  const t = String(request || "").trim();
  if (!/\b(youtube|you tube|spotify|facebook|instagram|tiktok|google|gmail)\b/i.test(t)) return null;
  if (/\b(kaise|kese|how (do|to|can)|kyun|why|kya hota)\b/i.test(t)) return null;
  const play = /\b(play|put on|listen to|watch|chalao|chala do|lagao|laga do|sunao|suna do)\b/i.test(t);
  const searchSong = /\b(search|searh|dhundo|dhund)\b/i.test(t)
    && /\b(song|music|gaana|gana)\b/i.test(t);
  if (!play && !searchSong) return null;
  if (!/\b(open|kholo|khol do|khol kar|khol ke|launch|go to)\b/i.test(t)) return null;
  const clause = stepBrowser.extractMediaQuery ? stepBrowser.extractMediaQuery(t) : "";
  return cleanQuery(clause || t).replace(/^(youtube|you tube|spotify|facebook)\s+/i, "").trim()
    || "Pasoori Ali Sethi Shae Gill";
}


const NAMED_SITES = [
  [/\bchatgpt\b/i, "https://chatgpt.com/"],
  [/\bclaude\b/i, "https://claude.ai/"],
  [/\bcanva\b/i, "https://www.canva.com/"],
  [/\bvercel\b/i, "https://vercel.com/"],
  [/\bgithub\b/i, "https://github.com/"],
  [/\bgitlab\b/i, "https://gitlab.com/"],
  [/\bnpm\b/i, "https://www.npmjs.com/"],
  [/\byoutube|you tube\b/i, "https://www.youtube.com/"],
  [/\bfacebook\b/i, "https://www.facebook.com/"],
  [/\bgmail\b/i, "https://mail.google.com/"],
  [/\bgoogle drive\b/i, "https://drive.google.com/"],
  [/\bgoogle calendar\b/i, "https://calendar.google.com/"],
  [/\bgoogle\b/i, "https://www.google.com/"],
  [/\binstagram\b/i, "https://www.instagram.com/"],
  [/\btiktok\b/i, "https://www.tiktok.com/"],
  [/\btwitter\b/i, "https://x.com/"],
  [/\blinkedin\b/i, "https://www.linkedin.com/"],
  [/\bnetflix\b/i, "https://www.netflix.com/"],
  [/\bspotify\b/i, "https://open.spotify.com/"],
  [/\bwhatsapp\b/i, "https://web.whatsapp.com/"],
];
/** Combined site+action: direct navigation ONLY opens the
 * named site home; the action then happens step by step. */
function namedSiteFromRequest(request) {
  // Strip email addresses first: "add email x@gmail.com" must
  // not turn a Google command into a Gmail open.
  const t = String(request || "").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ");
  const openClause =
    /\b(open|kholo|khol do|khol kar|khol ke|launch|go to)\b/i.test(t);
  if (!openClause) return null;
  for (const [re, url] of NAMED_SITES) if (re.test(t)) return url;
  return null;
}
/** Same registrable host (mail.google.com -> accounts.google.com
 * login redirect still counts; facebook.com -> youtube.com not). */
function sameSiteHost(a, b) {
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const ha = host(a); const hb = host(b);
  if (!ha || !hb) return false;
  const reg = (h) => guardrails.registrable(h); // co.uk-safe
  return ha === hb || reg(ha) === reg(hb);
}
async function waitForSiteHost(deps, url) {
  const page = (deps && deps.browserPage) || {};
  if (typeof page.snapshot !== "function") return true;
  for (let i = 0; i < 6; i++) {
    const snap = await page.snapshot().catch(() => null);
    if (snap && sameSiteHost(snap.url, url)) return true;
    if (i < 5) await new Promise((r) => setTimeout(r, deps.stepSettleMs ?? 500));
  }
  return false;
}
async function openSiteFirst(plan, openExternal, deps = {}) {
  const url = namedSiteFromRequest(plan.request);
  if (!url) return null;
  const opened = await openUrl(openExternal, url);
  if (!opened.ok) return false;
  // Open "succeeded" but tab still on the old site = failed
  // open: caller must NOT act on the old page.
  return (await waitForSiteHost(deps, url)) ? url : false;
}
const SITE_OPEN_FAILED = "That site didn't open, so I didn't click, type or scroll on the previous page.";
/** General last gate: an open-only plan whose request carries
 * a second action runs THAT action step by step — never
 * open-only partial done, any site, any task. */
function combinedActionPlan(plan) {
  const req = String(plan.request || "");
  const googleNeed = googleRouting.detectGoogleSignInNeed(plan);
  // Signup is checked BEFORE sign-in: "open gmail and sign up"
  // is registration in Chrome, never the sign-in flow.
  if (googleNeed && googleNeed.reason === "sign-up") {
    return { ...plan, kind: "register-account", destination: "chrome",
      target: JSON.stringify({ siteName: googleNeed.service.name,
        siteUrl: "https://www.google.com/" }) };
  }
  if (googleNeed && ["sign-in","plan-target"].includes(googleNeed.reason)) {
    return { ...plan, kind: "fill-form", destination: "chrome",
      target: JSON.stringify({ googleSignIn: true, service: googleNeed.service.id,
        email: googleNeed.email || "", submit: googleNeed.submit === true }) };
  }
  // Site login ("open facebook and log in", "log in to
  // facebook"): the login flow, not open-only and not signup.
  const siteMatch = NAMED_SITES.find(([re]) => re.test(req.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ")));
  if (siteMatch && googleRouting.isSignInRequest(req)
      && !/\bclick\b/i.test(req)) {
    const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(req);
    const name = (req.match(/facebook|instagram|twitter|linkedin|youtube|tiktok|spotify|netflix|whatsapp/i) || ["the site"])[0];
    return { ...plan, kind: "fill-form",
      target: JSON.stringify({ loginSite: name, siteUrl: siteMatch[1],
        email: email ? email[0] : "",
        submit: !/\b(dont|do not|mat)\b[^.,;]*\b(submit|press|click)\b|\b(just|only|sirf)\b[^.,;]*\b(fill|type|bhar)\b/i.test(req) }) };
  }
  if (!namedSiteFromRequest(req)) return null;
  const combined = combinedPlayQuery(req);
  if (combined) return { ...plan, kind: "play-song", target: combined };
  if (/\bfacebook\b/i.test(req) && /\b(post|publish|share)\b/i.test(req)
      && !/\b(sign ?in|log ?in|login|sign ?up|register)\b/i.test(req)) {
    const quoted = /["\u201c]([^"\u201d]{1,2000})["\u201d]/.exec(req) || /'([^']{1,2000})'/.exec(req);
    return { ...plan, kind: "facebook-post",
      target: JSON.stringify({ text: quoted ? quoted[1].trim() : "" }) };
  }
  if (/\b(gmail|email|mail)\b/i.test(req)
    && /\b(compose|send|write|bhejo|bhej do|likho|email karo|mail karo)\b/i.test(req)
    && !/\b(account|sign ?up|register)\b/i.test(req)) {
    const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(req);
    return { ...plan, kind: "gmail-compose",
      target: JSON.stringify({ to: email ? email[0] : "", subject: "", body: "" }) };
  }
  if (/\b(register|sign ?up|registration|account banao|account bana do)\b/i.test(req)) {
    const site = NAMED_SITES.find(([re]) => re.test(req));
    const name = (req.match(/facebook|gmail|google|instagram|twitter|linkedin|youtube|tiktok|spotify|netflix|whatsapp/i) || ["the site"])[0];
    return { ...plan, kind: "register-account",
      target: JSON.stringify({ siteName: name, siteUrl: site ? site[1] : "" }) };
  }
  if ((/\b(form|details?|login box|email box|username box)\b/i.test(req)
      && /\b(add|fill|bhar|likh|write|type|enter)\b/i.test(req))
    || /\badd this email\b/i.test(req)
    || /\b(add|fill|type|enter|put|likho)\b[^.]*\bemail\b[^.]*@[\w-]+\./i.test(req)) {
    const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(req);
    return { ...plan, kind: "fill-form",
      target: JSON.stringify(email ? { email: email[0] } : {}) };
  }
  const typeSearch = /\btype\s+(.+?)\s+in(?:to)?\s+(?:the\s+)?search/i.exec(req)
    || /\bsearch\s+(?:box|bar\s+)?(?:mein|main|me)\s+(.+?)\s+(?:likho|likh do|type karo)/i.exec(req);
  if (typeSearch) return { ...plan, kind: "search-web",
    target: cleanQuery(typeSearch[1]) || typeSearch[1].trim() };
  if (reelsWatch.isReelsWatchRequest(req)) {
    const site = reelsWatch.reelsSiteFromRequest(req);
    return { ...plan, kind: "mouse",
      target: site ? `reels-watch ${site}` : "reels-watch" };
  }
  if (/\bsubscribe\b/i.test(req) && !/\bunsubscribe\b|don\'t|do not|mat\b/i.test(req))
    return { ...plan, kind: "mouse", target: "click subscribe" };
  const findItem = /\b(?:find|dhundo|dhund|look for)\s+(?:the\s+)?(.+?)\s+(?:project|repo|repository|item|card)\b/i.exec(req)
    || /\b(.+?)\s+(?:project|repo|repository)\s+(?:dhundo|dhund|find)\b/i.exec(req)
    // "Vercel kholo aur kelik project kholo" (Zain PC): second
    // kholo is the project click — never open-only already-on.
    || /(?:\b(?:aur|and|phir|then)\s+|,\s*)(.+?)\s+(?:project|repo|repository)\s+(?:kholo|khol do|open karo|open)\b/i.exec(req)
    || /(?:\b(?:aur|and|phir|then)\s+|,\s*)(?:open|kholo)\s+(?:the\s+)?(.+?)\s+(?:project|repo|repository)\b/i.exec(req);
  if (findItem) {
    const name = findItem[1].trim().toLowerCase()
      .replace(/^(open|kholo|khol do|launch|go to)\s+\S+\s+(and|aur|phir|then)\s+/, "")
      .replace(/^\S+\s+(kholo|khol do|open karo|open)\s+(aur|and|phir|then)\s+/, "").trim();
    if (name) return { ...plan, kind: "mouse", target: `click ${name}` };
  }
  if (/\bclick\b/i.test(req))
    return { ...plan, kind: "mouse", target: req };
  if (/\bscroll\b/i.test(req))
    return { ...plan, kind: "mouse", target: req };
  if (/\b(search|dhundo|dhund)\b/i.test(req))
    return { ...plan, kind: "search-web", target: cleanQuery(req) };
  return null;
}

function cleanTarget(plan) {
  return String(plan.target || plan.request || "").trim();
}

/** Normalise click results: legacy boolean true = clicked+verified
 * (test doubles), object = finder verdict. Clicked-but-unverified
 * is never reported done (Zain: verify before claiming). */
/** "tell me the latest deployment status" (Zain PC 3.20.72:
 * answered page links, project never opened): the status
 * must be read from the opened project page itself. */
function wantsDeploymentStatus(req) {
  return /\b(deployment|deploy)\b[^.]*\b(status|state|ready|batao|tell|check|dekho)\b|\b(status|state)\b[^.]*\b(deployment|deploy)\b|latest deployment/i.test(String(req || ""));
}
function extractDeploymentStatus(page) {
  const text = String((page && (page.text || page.title)) || "").replace(/\s+/g, " ");
  const m = /(?:production deployment|latest deployment|deployment|production)[^.]{0,160}?\b(Ready|Building|Error|Queued|Canceled|Cancelled|Initializing|Deploying|Failed)\b/i.exec(text)
    || /\b(Ready|Building|Error|Queued|Canceled|Cancelled|Initializing|Deploying|Failed)\b[^.]{0,80}?(?:deployment|production)/i.exec(text);
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : "";
}
function projectPageVerified(page, label) {
  if (!page) return false;
  const slug = String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const url = String(page.url || "").toLowerCase();
  const text = `${page.title || ""} ${page.text || ""}`.toLowerCase();
  return (slug && url.includes("/" + slug)) || (text.includes(String(label || "").toLowerCase()) && /deployment/.test(text));
}

/** "open the latest release, tell me version + files attached"
 * (Zain PC 2026-12-18: answered GitHub homepage text, repo and
 * release never opened, skill saved wrongly): every step must
 * verify — repo page, releases page, version + asset names
 * read from the release page itself. Incomplete = not done. */
function wantsLatestRelease(req) {
  return /\blatest release\b|\brelease\b[^.]*\b(version|files?|assets?|attached)\b|\b(version|files? attached|assets?)\b[^.]*\brelease\b/i.test(String(req || ""));
}
function extractReleaseInfo(page) {
  const text = String((page && (page.text || page.title)) || "").replace(/\s+/g, " ");
  const url = String((page && page.url) || "");
  const vm = /\/releases\/tag\/(v?\d+\.\d+\.\d+[\w.-]*)/i.exec(url)
    || /\b(?:latest|release)\b[^.]{0,80}?\b(v\d+\.\d+\.\d+[\w.-]*)\b/i.exec(text)
    || /\b(v\d+\.\d+\.\d+)\b/.exec(text);
  const assets = [];
  const re = /\b([\w][\w.-]*\.(?:exe|dmg|vsix|zip|msi|pkg|deb|rpm|appimage|tar\.gz|tgz))\b/gi;
  let m; while ((m = re.exec(text))) { if (!assets.includes(m[1])) assets.push(m[1]); }
  if (/source code \(zip\)/i.test(text) && !assets.some((a) => /source/i.test(a))) assets.push("Source code (zip)");
  if (/source code \(tar\.gz\)/i.test(text)) assets.push("Source code (tar.gz)");
  return { version: vm ? vm[1] : "", assets };
}
function repoPageVerified(page, label) {
  if (!page) return false;
  const slug = String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const url = String(page.url || "").toLowerCase();
  if (new RegExp("github\\.com/[^/]+/" + slug + "(/|$)").test(url)) return true;
  const text = `${page.title || ""} ${page.text || ""}`.toLowerCase();
  return text.includes(String(label || "").toLowerCase()) && /\breleases?\b/.test(text) && /\bcode\b/.test(text);
}
function releasePageVerified(page, label) {
  if (!page) return false;
  const url = String(page.url || "").toLowerCase();
  const info = extractReleaseInfo(page);
  return /\/releases(\/|$)/.test(url) && Boolean(info.version) && info.assets.length > 0
    && repoPageVerified({ ...page, url: url.replace(/\/releases.*$/, "") }, label);
}

function clickOutcome(v) {
  if (v === true) return { clicked: true, verified: true, found: true };
  if (v && typeof v === "object") return { clicked: Boolean(v.clicked), verified: Boolean(v.verified), found: v.found !== false, label: v.label || "" };
  return { clicked: false, verified: false, found: false };
}
/**
 * Zain: a Chrome mention is the destination, not the action.
 * This executor is the Kelik Browser path (the Chrome
 * extension route in main.cjs runs first when paired), so a
 * plan that named Chrome gets an honest note here instead of
 * silently pretending it happened in his Chrome.
 */
function chromeFallbackNote(plan) {
  const req = String((plan && plan.request) || "");
  const named = (plan && plan.destination === "chrome")
    || (/\bchrome\b/i.test(req) && !/^(open|launch|start|close|quit|shut)\s+(google\s+)?chrome$/i.test(req.trim())
      && !/^(google\s+)?chrome\s+(kholo|band karo)$/i.test(req.trim()));
  if (!named) return "";
  // Extension off/unpaired (3.20.51 scope lock): the work happens
  // in Kelik Browser and Kelik says so — it never launches the
  // external Chrome as a fallback.
  return false && /\b(karo|mein|mere|meri|bhar|chalao|kholo)\b/i.test(req)
    ? " Ye Kelik Browser mein kiya hai, tumhare Chrome mein nahi — Chrome extension off ya pair nahi hai, is liye bahar wala Chrome nahi khola. Chrome mein karne ke liye Settings se Kelik Chrome extension pair kar lo."
    : " I did this in Kelik Browser, not your Chrome — the Chrome extension is off or not paired, so I did not launch external Chrome. Pair the Kelik Chrome extension in Settings to do it in your Chrome.";
}

/**
 * SCOPE LOCK (Zain, 3.20.51): Kelik stays inside the Kelik app
 * and Chrome/Kelik Browser. Installed-app/PC commands —
 * Notepad/notebook, other PC apps, files outside the browser,
 * shell commands, Windows search, PC keyboard — do not run in
 * this version; they come in the next update. Honest reply in
 * the user's language, never a fake-open, never a shell spawn.
 * Chrome itself (explicit open/close) and web destinations
 * (Kelik Browser, YouTube, Gmail pages) still work.
 */
function isRomanUrduText(text) { return false; }
function nextUpdateReply(request) {
  return isRomanUrduText(request)
    ? "Sorry yar, ye abhi nahi chalega, next update mein ayega. Is version mein main sirf Kelik app aur Chrome/Kelik Browser ke andar kaam karta hun — PC apps, notebook aur shell abhi nahi kholta. Kuch aur bolo, browser mein kar deta hun."
    : "That won't work yet — it will come in the next update. In this version I only work inside the Kelik app and Chrome/Kelik Browser, so I don't open PC apps, Notepad or a shell yet. Ask me for something in the browser and I'll do it.";
}
const WEB_OPEN_TARGETS = new Set(["chrome", "google chrome", "browser", "kelik browser", "youtube", "gmail"]);
function pcScopeBlockedReply(plan, platform = process.platform) {
  // Zain lifted the 3.20.51 scope lock 2026-12-17: terminal-
  // backed PC agent. Safety = pc-terminal.cjs safe ops +
  // permission card for dangerous work, not a scope block.
  void plan; void platform;
  return null;
}

/**
 * Chrome launch guard (Zain live bug, 3.20.51): fill-form /
 * Chrome-related commands opened Chrome unlimited times, even
 * with the extension off. Root causes: every open-app Chrome
 * spawned `cmd /c start chrome` with no state check, and the
 * verify wrapper retried an unverified open — a second launch
 * per command. Now: at most one launch per session, concurrent
 * opens share one launch, repeats reuse the same window, and
 * state is verified (deps.chromeRunning, from main.cjs) before
 * any reopen. Closing Chrome clears the guard.
 */
const defaultChromeGuard = { launchedAt: 0, inFlight: null };
function chromeGuardOf(deps) {
  return (deps && deps.chromeGuard) || defaultChromeGuard;
}
function clickResult(outcome, label, plan) {
  if (outcome.clicked && outcome.verified)
    return { ok: true, message: `Kelik's cursor glided to the ${label} in Kelik Browser and clicked it.${chromeFallbackNote(plan)}`, verification: { verified: true, evidence: "page/control state changed after click" } };
  if (outcome.clicked)
    return { ok: false, message: `I clicked the ${label}, but the page did not change, so I couldn't confirm it worked. Nothing else was clicked.`, verification: { verified: false, evidence: "no DOM/state change after click" } };
  return null;
}

function run(execFile, file, args, timeout = 30000) {
  return new Promise((resolve) => {
    try {
      execFile(file, args, { timeout, windowsHide: true }, (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout || ""),
          stderr: String(stderr || ""),
          error: error ? error.message : "",
        });
      });
    } catch (error) {
      resolve({ ok: false, stdout: "", stderr: "", error: String(error && error.message || error) });
    }
  });
}

/**
 * PowerShell scripts go as -EncodedCommand (UTF-16LE base64),
 * never as a plain -Command argument: Windows command-line
 * quoting mangles embedded quotes/$variables and the script
 * silently never runs — that is why the mouse did not move on
 * Zain's PC (3.20.42) while the agent host, which already
 * encoded, worked.
 */
function psEncoded(script) {
  return Buffer.from(String(script), "utf16le").toString("base64");
}
function runPowerShell(execFile, script, timeout = 15000) {
  return run(execFile, "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", psEncoded(script)],
    timeout);
}
function psDetail(r) {
  const detail = cleanCommandOutput((r && (r.stderr || r.error)) || "")
    .split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0] || "";
  return detail ? ` (Windows said: ${detail.slice(0, 180)})` : "";
}

/**
 * PowerShell serialises its progress/error streams as CLIXML
 * when stderr is redirected ("#< CLIXML <Objs …><Obj
 * S=\"progress\">…"). That XML is shell plumbing, never user
 * text: Zain's PC showed a wall of it in the "Command finished"
 * dialog for `start chrome`. Strip the CLIXML envelope and
 * progress objects, keep only real error/output text (decoded
 * from <S S=\"Error\">…</S>), plus ANSI codes and progress lines.
 */
function cleanCommandOutput(raw) {
  let text = String(raw || "").replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
  if (/#<\s*CLIXML|<Objs\b/i.test(text)) {
    const errors = [];
    const re = /<S\s+S="(?:Error|Warning)"[^>]*>([\s\S]*?)<\/S>/gi;
    let m;
    while ((m = re.exec(text))) {
      errors.push(m[1]
        .replace(/_x000D__x000A_/g, "\n").replace(/_x000A_/g, "\n")
        .replace(/_x000D_/g, "\n").replace(/_x0009_/g, "\t")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&"));
    }
    // Anything outside the CLIXML block is real output; keep it.
    const outside = text
      .replace(/#<\s*CLIXML[\s\S]*?<\/Objs>/gi, " ")
      .replace(/<Objs\b[\s\S]*?<\/Objs>/gi, " ")
      .replace(/#<\s*CLIXML[\s\S]*$/i, " ");
    text = [outside, ...errors].join("\n");
  }
  return text
    .replace(/<[^>]+>/g, (tag) => (/^<\/?(Objs|Obj|S|TN|T|MS|I64|PR|AV|AI|PI|PC|SR|SD)\b/i.test(tag) ? "" : tag))
    .split(/\r?\n/)
    .filter((line) => !/^\s*(Preparing modules for first use|Loading personal and system profiles)/i.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * App-launch commands ("start chrome", "Start-Process chrome",
 * "chrome.exe", "open notepad") are not terminal work: Kelik
 * opens the app through the normal open-app route and replies
 * like a person ("Chrome khul gaya"), with NO command dialog
 * and NO raw shell output ever shown. Returns the app name, a
 * URL to open, or null for a real command (ipconfig, dir…).
 */
function appLaunchFromCommand(command, platform = process.platform) {
  const cmd = String(command || "").trim().replace(/;+$/, "").trim();
  if (!cmd || /[|&<>]/.test(cmd)) return null;
  const known = new Set([
    ...Object.keys(APPS[platform] || {}),
    ...Object.keys(APPS.win32), "msedge", "winword", "powerpnt", "mspaint",
  ]);
  const normalise = (raw) => String(raw || "").trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\.exe$/i, "")
    .replace(/^(google\s+)?chrome$/i, "chrome")
    .toLowerCase();
  const asApp = (raw) => {
    const name = normalise(raw);
    if (!name) return null;
    if (/^https?:\/\//i.test(raw.trim())) return { url: raw.trim() };
    if (known.has(name)) return { app: name === "msedge" ? "edge" : name };
    return null;
  };
  // start / start "" / Start-Process [-FilePath] <app>
  let m = /^(?:start|start-process)\s+(?:-filepath\s+)?(?:""\s+|''\s+)?(.+)$/i.exec(cmd);
  if (m) {
    const hit = asApp(m[1]);
    if (hit) return hit;
    // `start <one-word>` is an app launch even if we don't know
    // the app yet (open-app searches the PC); never a dialog.
    if (/^[a-z0-9][a-z0-9._-]*$/i.test(m[1].trim())) return { app: normalise(m[1]) };
    return null;
  }
  m = /^(?:open|launch)\s+(.+)$/i.exec(cmd);
  if (m) return asApp(m[1]);
  // Bare known app name / .exe typed as a "command".
  return asApp(cmd);
}

/**
 * Launch a GUI program detached and confirm it started. Waiting
 * for a GUI app to exit (execFile) hangs until the timeout kills
 * it — that is why Notepad/Calculator "never opened".
 */
function launchGui(spawn, file, args) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok, error = "") => { if (!settled) { settled = true; resolve({ ok, error }); } };
    try {
      const child = spawn(file, args, { detached: true, stdio: "ignore", windowsHide: false });
      child.once("error", (e) => done(false, e.message));
      child.once("spawn", () => { try { child.unref(); } catch {} setTimeout(() => done(true), 250); });
      setTimeout(() => done(true), 1500);
    } catch (error) {
      done(false, String((error && error.message) || error));
    }
  });
}

/** Open a URL/file in the system browser; never throw. */
async function openUrl(openExternal, url) {
  try {
    const r = await openExternal(url);
    if (r === false || (r && r.ok === false))
      return { ok: false, error: (r && r.error) || "the browser did not open that site" };
    return { ok: true, error: "" };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error || "the browser did not open") };
  }
}

/** Find a named file in home / Documents / Desktop (one level). */
function findFile(fs, home, name) {
  const base = path.basename(String(name || "").trim());
  if (!base) return null;
  const dirs = [home, path.join(home, "Documents"), path.join(home, "Desktop"), path.join(home, "Downloads")];
  for (const dir of dirs) {
    const direct = path.join(dir, base);
    try { if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct; } catch {}
  }
  for (const dir of dirs) {
    try {
      for (const entry of fs.readdirSync(dir)) {
        if (entry.toLowerCase() === base.toLowerCase()) {
          const full = path.join(dir, entry);
          if (fs.statSync(full).isFile()) return full;
        }
      }
    } catch {}
  }
  return null;
}


function slug(text) {
  return String(text || "my-website").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "my-website";
}

/**
 * Path containment for create-website writes. The site folder,
 * every generated source path and every compiled page path must
 * resolve INSIDE ~/Documents/Kelik Websites/<site> — a brief,
 * business name or generated file map carrying "../", an
 * absolute path or a drive letter must never write elsewhere on
 * the PC. Returns the absolute path, or null when it escapes.
 * Lexical check here; callers re-check the realpath of the site
 * folder after creating it, so a pre-planted symlink named like
 * the site cannot redirect writes outside either.
 */
function containedWebsitePath(root, rel) {
  const rootAbs = path.resolve(String(root || ""));
  const relText = String(rel ?? "");
  if (!relText || relText.includes("\0")) return null;
  const normalized = relText.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) return null;
  const parts = [];
  for (const part of normalized.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") return null;
    parts.push(part);
  }
  if (!parts.length) return null;
  const abs = path.resolve(rootAbs, ...parts);
  const relToRoot = path.relative(rootAbs, abs);
  if (!relToRoot || relToRoot.startsWith("..") || path.isAbsolute(relToRoot)) return null;
  return abs;
}

/**
 * Step-by-step adapter over Kelik Browser (Zain rule): direct
 * navigation only opens the named site's home page; after that
 * the visible cursor clicks/types one verified step at a time
 * through the unified snapshot eIDs / click finder.
 */
function kelikBrowserAdapter(deps, openExternal) {
  const page = deps.browserPage || {};
  return {
    signal: deps.signal || (deps.task ? deps.task.signal : undefined),
    settleMs: deps.stepSettleMs,
    open: async (url) => {
      const root = stepBrowser.namedSiteUrl(url);
      if (!root) return { ok: false, error: "not a named website" };
      const r = await openUrl(openExternal, root);
      if (!r.ok) return r;
      if (typeof page.ensureOpen === "function")
        await page.ensureOpen().catch((e) => { if (e && e.code === "KELIK_BROWSER_PAUSED") throw e; });
      if (!(await waitForSiteHost(deps, root)))
        return { ok: false, error: `site didn't open (tab still on the previous page)` };
      return r;
    },
    snapshot: async (hint) => {
      if (typeof page.snapshot !== "function") return null;
      return page.snapshot({ taskHint: hint || "" }).catch(() => null);
    },
    clickElement: async (id, label, el) => {
      if (typeof page.clickElement !== "function") return null;
      // Live Mode: circle the REAL target before the cursor
      // clicks it, so the user sees what Kelik is about to do.
      if (liveModeOn && el && typeof el.x === "number" && typeof page.annotateTarget === "function") {
        await page.annotateTarget({ x: el.x, y: el.y, w: 150, h: 64,
          label: `ye dabaa raha hun: ${String(label || el.name || "").slice(0, 40)}`,
          secret: el.type === "password" }).catch(() => {});
        await new Promise((r) => setTimeout(r, 1100));
      }
      const r = await page.clickElement(id, label, el).catch(() => null);
      return r ? { ...r, clicked: Boolean(r.clicked), label: r.label || label } : null;
    },
    clickLabel: async (label) => {
      if (typeof page.clickText !== "function") return null;
      const r = await page.clickText(label).catch(() => null);
      const o = clickOutcome(r);
      return { ...o, label, cursorMoved: o.clicked };
    },
    typeElement: async (id, text, opts, el) => {
      if (typeof page.typeElement !== "function") return null;
      if (liveModeOn && el && typeof el.x === "number" && typeof page.annotateTarget === "function") {
        await page.annotateTarget({ x: el.x, y: el.y, w: 220, h: 64,
          label: `yahan likh raha hun: ${String(el.name || "search box").slice(0, 40)}`,
          secret: el.type === "password" || Boolean(opts && opts.secret) }).catch(() => {});
        await new Promise((r) => setTimeout(r, 1100));
      }
      return page.typeElement(id, text, opts || {}, el).catch(() => null);
    },
    typeLabel: async (label, text, opts) => {
      // Fallback finder path for the search box only.
      if (/search/i.test(label) && typeof page.typeInSearch === "function" && text)
        return page.typeInSearch(text).catch(() => null);
      return null;
    },
    tryCaptchaCheckbox: async () =>
      typeof page.tryCaptchaCheckbox === "function"
        ? page.tryCaptchaCheckbox().catch(() => null) : null,
    fillForm: async (details) =>
      typeof page.fillForm === "function"
        ? page.fillForm(details || {}).catch(() => null) : null,
    reload: async () => typeof page.reload === "function"
      ? page.reload().catch(() => null) : null,
    back: async () => typeof page.goBack === "function"
      ? page.goBack().catch(() => null) : null,
    scroll: async (dir) => typeof page.scroll === "function"
      ? page.scroll(dir).catch(() => null) : null,
    narrate: deps.narrate || deps.onNarration,
    askApproval: deps.askApproval || deps.confirmDraft,
  };
}
function stepResult(result, plan) {
  const wantSteps = /\b(step by step|steps|detail|details|explain|batao kya kiya)\b/i.test(String((plan && plan.request) || ""));
  const ticks = wantSteps ? ((result && result.steps) || [])
    .filter((s) => s.verified && ["open", "type", "cursor+click", "verify"].includes(s.action))
    .map((s) => `✓ ${s.narration || s.action}`) : [];
  const tickText = ticks.length ? `\n${[...new Set(ticks)].slice(-6).join("\n")}` : "";
  return { ...result, message: `${result.message}${result.ok ? chromeFallbackNote(plan) : ""}${tickText}` };
}

/**
 * Execute one approved plan. deps are injected for tests:
 * { platform, home, fs, execFile, openExternal, trashItem,
 *   showMessage(title, message, detail), captureScreen,
 *   listNetworkDevices }
 * Returns { ok, message } — message is shown to the user.
 */

/** Exact text after type:/likho: (or "<text> likho"), or null.
 *  Executor-side guard so a stale/default plan target can never
 *  replace what the user actually asked to type. */
function extractExactTypeText(request) {
  const t = String(request || "").trim();
  const clean = (v) => {
    let s = String(v || "").trim();
    const q = /^"([\s\S]*)"$/.exec(s) || /^'([\s\S]*)'$/.exec(s);
    if (q) s = q[1].trim();
    return s ? s.slice(0, 500) : null;
  };
  let m = /\b(?:type|likho|likh\s+do)\s*[:\-]\s*(.+)$/i.exec(t);
  if (m) return clean(m[1]);
  m = /\b(?:open|launch|start|kholo)\s+(?:the\s+)?.+?\s+(?:and\s+|aur\s+)?(?:type|likho|likh\s+do)\s+(.+)$/i.exec(t);
  if (m) return clean(m[1]);
  m = /^[a-z][a-z ]*?\s+(?:kholo|khol\s+kar|khol\s+ke|kholkr)\s+(?:aur\s+)?(.+?)\s+(?:likho|likh\s+do)\s*$/i.exec(t);
  if (m) return clean(m[1]);
  return null;
}

async function executePlanInner(plan, deps = {}) {
  const platform = deps.platform || process.platform;
  const home = deps.home || os.homedir();
  const fs = deps.fs || fsDefault;
  const execFile = deps.execFile || defaultExecFile;
  const spawn = deps.spawn || defaultSpawn;
  const openExternal = deps.openExternal || (async () => {});
  const showMessage = deps.showMessage || (() => {});
  const target = cleanTarget(plan);
  const done = (message) => ({ ok: true, message });
  const fail = (message) => ({ ok: false, message });

  // Scope lock first: PC-app/file/shell plans never spawn
  // anything in 3.20.51 (see pcScopeBlockedReply).
  const scopeBlocked = pcScopeBlockedReply(plan, platform);
  if (scopeBlocked) return fail(scopeBlocked);

  // Browser control handover: while the user owns the browser,
  // Kelik opens/navigates nothing in it. Named in-page clicks go
  // through browserPage, which pauses and resumes on give-back;
  // a fresh open/search command stops honestly instead of
  // replaying a stale navigation over the user's page.
  const browserKinds = ["open-browser", "open-website", "search-web", "play-song", "play-game", "publish", "fill-form", "gmail-compose", "register-account", "facebook-post", "read-page"];
  if (browserKinds.includes(plan.kind) && deps.browserControl
      && typeof deps.browserControl.userHasControl === "function"
      && deps.browserControl.userHasControl()) {
    return fail("You have control of the browser, so Kelik is paused and opened nothing. Press \"Give control to Kelik\" in the browser bar, then ask again — Kelik continues from the same page.");
  }

  // Google services last gate: Gmail/Drive/Calendar/Google
  // login never opens in Kelik Browser when Chrome extension
  // is not connected — pairing card instead (main routes
  // connected Chrome first).
  const googleGateNeed = googleRouting.detectGoogleSignInNeed(plan);
  // Google sign-in/sign-up/service NEVER runs in Kelik Browser:
  // not when unpaired, and not when the user named Kelik
  // Browser (the bridge returns those plans here — running
  // them would contradict the Chrome-only rule).
  if (googleGateNeed
      && ["gmail-compose", "open-website", "open-browser", "open-app",
        "fill-form", "register-account", "mouse"].includes(plan.kind)
      && (!deps.extensionConnected || plan.destination === "kelik-browser")) {
    const urduG = false;
    return { ok: false, askUser: true, pairingCard: true,
      googleService: googleGateNeed.service.id,
      message: googleRouting.pairingCardMessage(googleGateNeed.service,
        { urdu: urduG, paired: Boolean(deps.extensionPaired) }) };
  }

  try {
  switch (plan.kind) {
    case "play-song": {
      // Step-by-step (Zain): open YouTube home only, then the
      // cursor clicks the search bar, types, clicks Search,
      // title-matches a result, clicks it, verifies playing.
      // Never a results/watch URL, never a hidden fetch.
      const song = cleanQuery(plan.request && /\b(youtube|spotify|facebook|chalao|play|open|search)\b/i.test(plan.request) ? plan.request : target) || cleanQuery(target) || "Pasoori Ali Sethi Shae Gill";
      // Named site wins: Spotify/Facebook play never becomes YouTube.
      const site = stepBrowser.playSiteFromRequest(plan.request || "");
      const result = await stepBrowser.playSongStepByStep(
        kelikBrowserAdapter(deps, openExternal), song,
        { site: site ? site.key : undefined, request: plan.request || "" });
      return stepResult(result, plan);
    }
    case "play-game": {
      // 2048 / Words of Wonders plans carry {game:...} in
      // target; jigsaw is the other play-game skill. Route,
      // never collide.
      try { const g = JSON.parse(target || "{}").game;
        if (g === "2048") return executePlanInner({ ...plan, kind: "play-game-2048" }, deps);
        if (g === "words-of-wonders") return executePlanInner({ ...plan, kind: "play-game-words" }, deps);
      } catch {}
      // Jigsaw (Favorite Puzzles / any jigsaw on the page):
      // play the puzzle already open if one is detected, else
      // open the named game. Pieces are dragged with the
      // visible mouse and progress is verified after each
      // drag; purchases/ads are never touched. If pieces live
      // inside a canvas Kelik cannot read, it says so honestly
      // instead of dragging blind.
      const page = deps.browserPage || {};
      const readSignals = async () => {
        if (typeof page.evaluate === "function") {
          const sig = await page.evaluate(gameJigsaw.READ_PAGE_SCRIPT).catch(() => null);
          if (sig) return sig;
        }
        const snap = typeof page.snapshot === "function"
          ? await page.snapshot({ taskHint: "jigsaw puzzle" }).catch(() => null) : null;
        return snap ? { title: snap.title || "", url: snap.url || "",
          text: snap.text || snap.visibleText || "", buttons: [], canvases: [] } : {};
      };
      let signals = await readSignals();
      if (!gameJigsaw.detectJigsawPage(signals).isJigsaw) {
        const opened = await openUrl(openExternal, gameJigsaw.FAVORITE_PUZZLES_URL);
        if (!opened.ok) return fail(`Favorite Puzzles nahi khul saka (${opened.error}).`);
        if (typeof page.ensureOpen === "function")
          await page.ensureOpen().catch((e) => { if (e && e.code === "KELIK_BROWSER_PAUSED") throw e; });
        await new Promise((r) => setTimeout(r, deps.stepSettleMs ?? 2500));
        signals = await readSignals();
      }
      const adapter = {
        detect: async () => signals,
        // Canvas piece extraction is not wired in the desktop
        // shell yet: readState returns no pieces and the player
        // stops honestly after detection (never blind drags).
        readState: async () => ({ reference: null, pieces: [], placed: 0, total: 0 }),
        drag: async (from, to, plan) => {
          if (typeof page.dragMouse === "function") return page.dragMouse(from, to, plan);
          throw new Error("drag not available");
        },
        progress: async () => ({ placed: 0, total: 0 }),
      };
      const result = await gameJigsaw.playJigsawStepByStep(adapter,
        { cols: 4, rows: 4, narrate: deps.narrate || deps.onNarration,
          shouldStop: () => Boolean(deps.signal && deps.signal.aborted) });
      return result.ok ? done(result.message) : fail(result.message);
    }
    case "play-game-2048": {
      // 2048 wherever it is seen (Zain 2026-12-17): open the
      // named site (default play2048.com) in Kelik's own tab,
      // read the board from the DOM, expectimax move, real
      // arrow key, verify the board changed, repeat. Stop
      // signal ends it; low detection confidence = honest
      // stop, never guessed keys on an unrelated page.
      let info = {};
      try { info = JSON.parse(target || "{}"); } catch {}
      const page = deps.browserPage || {};
      if (!info.currentPage) {
        const url = stepBrowser.namedSiteUrl(info.url || "https://play2048.com/") || "https://play2048.com/";
        const opened = await openUrl(openExternal, url);
        if (!opened.ok) return fail(`The 2048 site did not open (${opened.error}).`);
        if (typeof page.ensureOpen === "function")
          await page.ensureOpen().catch((e) => { if (e && e.code === "KELIK_BROWSER_PAUSED") throw e; });
        await new Promise((r) => setTimeout(r, deps.stepSettleMs ?? 1800));
      }
      if (typeof page.readGameBoard !== "function" || typeof page.pressGameKey !== "function")
        return fail("I opened 2048, but in this version the part that reads the board and makes moves is not connected to the browser yet.");
      const signal = deps.signal || (deps.task ? deps.task.signal : undefined);
      // Real sites (play2048.com -> nite.games) show a splash
      // first; board appears seconds later, sometimes after a
      // Play click. Poll for tiles up to ~25s instead of
      // failing on the first empty read (2026-12-17 proof run:
      // board read at 1.8s, splash only, honest-fail too early).
      {
        const waitMs = deps.gameLoadWaitMs ?? 60000;
        const t0 = Date.now();
        let clickedPlay = false;
        while (Date.now() - t0 < waitMs) {
          if (signal && signal.aborted) break;
          const read = await page.readGameBoard().catch(() => null);
          if (read && Array.isArray(read.tiles) && read.tiles.length) break;
          // Precise Play only (exact label near top / vision
          // point) — generic clickText("Play") matched the
          // FAQ "keep playing" heading and scrolled away.
          if (!clickedPlay && Date.now() - t0 > 3000) {
            clickedPlay = true;
            if (read && read.playButton && typeof page.clickGamePoint === "function")
              await page.clickGamePoint(read.playButton, "Play").catch(() => {});
            else if (typeof page.clickGamePlay === "function")
              await page.clickGamePlay().catch(() => {});
          }
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
      // Vision reads are slow: the after-move read is reused
      // as the next turn's read (cache cleared by each key).
      let cachedRead = null;
      const result = await game2048.play2048StepByStep({
        readBoard: async () => {
          if (cachedRead) return cachedRead;
          cachedRead = await page.readGameBoard();
          return cachedRead;
        },
        pressKey: async (key) => { cachedRead = null; return page.pressGameKey(key); },
        pressControl: typeof page.clickText === "function"
          ? async (dir) => { cachedRead = null; return page.clickText(dir); } : undefined,
        swipe: typeof page.swipeGame === "function"
          ? async (dir) => { cachedRead = null; return page.swipeGame(dir); } : undefined,
        narrate: deps.narrate || deps.onNarration,
      }, {
        shouldStop: () => Boolean(signal && signal.aborted),
        narrate: deps.narrate || deps.onNarration,
        maxMoves: info.maxMoves ?? 60,
      });
      return stepResult(result, plan);
    }
    case "play-game-words": {
      // Words of Wonders wherever it is seen (Zain 2026-12-17):
      // open the named site (default CrazyGames) in Kelik's own
      // tab, read the letter wheel, constraint-solve words,
      // drag through letters with the visible mouse, verify
      // accepted/rejected, never retry a rejected word, never
      // buy hints/gems, never click ads. Canvas wheel that
      // cannot be read = honest stop, never blind drags.
      let info = {};
      try { info = JSON.parse(target || "{}"); } catch {}
      const page = deps.browserPage || {};
      if (!info.currentPage) {
        // The named game page itself (user asked for this game);
        // namedSiteUrl would strip the path to the site home.
        const url = /^https:\/\/[\w.-]+(\/\S*)?$/.test(String(info.url || ""))
          ? String(info.url)
          : "https://www.crazygames.com/game/words-of-wonders";
        const opened = await openUrl(openExternal, url);
        if (!opened.ok) return fail(`The word game site did not open (${opened.error}).`);
        if (typeof page.ensureOpen === "function")
          await page.ensureOpen().catch((e) => { if (e && e.code === "KELIK_BROWSER_PAUSED") throw e; });
        await new Promise((r) => setTimeout(r, deps.stepSettleMs ?? 4000));
      }
      if (typeof page.readWordGameState !== "function" || typeof page.dragWordPath !== "function")
        return fail("I opened the word game, but in this version the part that reads the letter wheel and drags is not connected to the browser yet. Keep the level open; I will not drag by guessing.");
      const signal = deps.signal || (deps.task ? deps.task.signal : undefined);
      const result = await gameWords.playWordsStepByStep({
        readState: () => page.readWordGameState(),
        drag: (points) => page.dragWordPath(points),
        narrate: deps.narrate || deps.onNarration,
      }, {
        shouldStop: () => Boolean(signal && signal.aborted),
        narrate: deps.narrate || deps.onNarration,
        maxAttempts: info.maxAttempts,
      });
      return stepResult(result, plan);
    }
    case "live-mode": {
      // Skydive wali cheezen: fast screen loop + annotation +
      // user override. Start arms the loop for following tasks;
      // stop clears annotation and pauses immediately.
      const page = deps.browserPage || {};
      if (target === "stop") {
        liveModeOn = false; liveOverride.stop();
        if (typeof page.clearAnnotation === "function") await page.clearAnnotation().catch(() => {});
        return done("Live mode is off. Kelik has stopped.");
      }
      liveModeOn = true; liveOverride.reset();
      if (typeof page.annotateTarget === "function") {
        await page.annotateTarget({ x: 160, y: 90, w: 220, h: 60,
          label: "Live mode on — take the mouse and I will stop" }).catch(() => {});
      }
      return done("Live mode is on. I will watch the screen, mark the target, do the task and check it. Take the mouse or press Take control and I will stop right there.");
    }
    case "gmail-compose": {
      // Gmail home -> Compose click -> To/Subject/body typed
      // step by step -> STOP for draft approval -> Send click.
      let draft = {};
      try { draft = JSON.parse(target || "{}"); } catch {}
      const result = await stepBrowser.gmailComposeStepByStep(
        kelikBrowserAdapter(deps, openExternal), draft);
      return stepResult(result, plan);
    }
    case "facebook-post": {
      let post = {};
      try { post = JSON.parse(target || "{}"); } catch {}
      if (!post.text) {
        const quoted = /["\u201c]([^"\u201d]{1,2000})["\u201d]/.exec(plan.request || "");
        post.text = quoted ? quoted[1].trim() : "";
      }
      const result = await stepBrowser.facebookPostStepByStep(
        kelikBrowserAdapter(deps, openExternal), post);
      return stepResult(result, plan);
    }
    case "chrome-downloads": {
      // Reached only when the Chrome extension route did not
      // run (not connected/paired). Honest stop — the real
      // list lives in the user's Chrome, and a web lookup is
      // never a substitute (Zain PC 3.20.78 screenshot).
      return { ok: false, noRetry: true,
        message: "I cannot read your Chrome downloads yet — the Kelik Chrome extension is not connected. Open your Chrome (extension 1.6.14, Reload at chrome://extensions if needed), then ask again. I did not search the web instead.",
        verification: { verified: false, evidence: "extension not connected; downloads list not read, no web lookup substituted" } };
    }
    case "read-page": {
      const result = await stepBrowser.readPageStepByStep(
        kelikBrowserAdapter(deps, openExternal));
      return stepResult(result, plan);
    }
    case "register-account": {
      let info = {};
      try { info = JSON.parse(target || "{}"); } catch {}
      const details = { ...(deps.formDetails || {}), ...(info.details || {}) };
      const result = await stepBrowser.registrationStepByStep(
        kelikBrowserAdapter(deps, openExternal),
        { siteName: info.siteName || info.site || "the site",
          siteUrl: info.siteUrl || info.url || "", details,
          resume: plan.resumeState || undefined,
          destination: "kelik-browser" });
      return stepResult(result, plan);
    }
    case "open-browser": {
      const url = stepBrowser.namedSiteUrl(target) || "https://www.google.com/";
      const opened = await openUrl(openExternal, url);
      if (!opened.ok) return fail(`I could not open Kelik Browser (${opened.error}).`);
      return done(/^open\s+(it\s+|this\s+)?in\s+(the\s+|your\s+)?kelik browser$/i.test(String(plan.request || "").trim())
        ? "Kelik Browser is open. What should I open in it?"
        : "Opening Kelik Browser.");
    }
    case "open-website": {
      const combinedPlan = combinedActionPlan(plan);
      if (combinedPlan) return executePlanInner(combinedPlan, deps);
      // Direct navigation ONLY to the named website's home
      // page; deeper pages are reached by clicking.
      const url = stepBrowser.namedSiteUrl(target);
      if (!url) return fail(`I could not tell which website \u201c${target}\u201d is. Say the full address, like youtube.com.`);
      const opened = await openUrl(openExternal, url);
      return opened.ok ? { ...done(`Opening ${url} in ${plan.destination === "chrome" ? "Kelik Browser" : "your browser"}.${chromeFallbackNote(plan)}`), url } : fail(`I could not open ${url} (${opened.error}).`);
    }
    case "search-web": {
      const searchOpen = /^search\s+(vercel|github|gitlab|chatgpt|claude|canva|youtube|facebook|instagram|gmail|tiktok|netflix|linkedin)\s+(?:and|aur)\s+(?:open|kholo)\s+\1\b/i.exec(String(plan.request || ""));
      if (searchOpen) {
        const siteUrl = namedSiteFromRequest(`open ${searchOpen[1]}`);
        if (siteUrl) {
          const opened2 = await openUrl(openExternal, siteUrl);
          return opened2.ok ? { ...done(`Opening ${searchOpen[1]}.`), url: siteUrl } : fail(`I could not open ${searchOpen[1]} (${opened2.error}).`);
        }
      }
      // Step-by-step search: named site home (Google, or
      // YouTube when asked), cursor to its search bar, type
      // char-by-char, click Search, verify results. "Type X
      // in search" uses the search bar on the current page.
      const cleaned = cleanQuery(target) || cleanQuery(plan.request);
      if (!cleaned) return fail(/\b(karo|kya|batao|dhundo)\b/i.test(plan.request||"") ? "Kya search karun? Bas naam bata do." : "What should I search for? Just tell me the name.");
      const typeInPage = /\bsearch\s+(box|bar)\b/i.test(String(plan.request || ""))
        || /^type\s+.+\s+in(to)?\s+(the\s+)?search/i.test(String(plan.request || ""));
      const onYouTube = /\byoutube\b/i.test(String(plan.request || ""))
        && !typeInPage;
      if (typeInPage && typeof (deps.browserPage || {}).ensureOpen === "function")
        await deps.browserPage.ensureOpen().catch((e) => { if (e && e.code === "KELIK_BROWSER_PAUSED") throw e; });
      const result = await stepBrowser.searchStepByStep(
        kelikBrowserAdapter(deps, openExternal), cleaned,
        typeInPage
          ? { currentPage: true, siteName: "this page", where: "Kelik Browser" }
          : onYouTube
            ? { siteName: "YouTube", siteUrl: "https://www.youtube.com/", where: "Kelik Browser" }
            : { siteName: "Google", siteUrl: "https://www.google.com/", where: "Kelik Browser" });
      return stepResult(result, plan);
    }
    case "windows-search": {
      // dxdiag / graphics-driver work is terminal work, never
      // typed into the Windows search bar (Zain PC: dxdiag was
      // searched there and nothing ran). Backend search stays
      // hidden; the learned command executes in the terminal.
      const learnedOp = pcTerminal.learnedHintOp(plan.recoveryHint, plan.request || target);
      if (/\b(dxdiag|graphics card|gpu|display adapter|netsh|wi-?fi|ipconfig|battery|powercfg)\b/i.test(`${target} ${plan.request || ""}`)
          || learnedOp) {
        const fallback = { "gpu-info": "graphics card konsa hai aur driver kitna purana hai",
          "wifi-info": "mere Wi-Fi ka signal kitna strong hai aur konsay channel par hai, batao",
          "ip-info": "mera IP address konsa hai",
          "battery-health": "meri battery ki health aur capacity batao",
          "hardware-info": "mera PC Windows 11 ke liye tayyar hai check karo" }[learnedOp]
          || (/battery|powercfg/i.test(`${target} ${plan.request || ""}`)
            ? (plan.request || "meri battery ki health aur capacity batao")
            : /wi-?fi|netsh/i.test(`${target} ${plan.request || ""}`)
            ? "mere Wi-Fi ka signal kitna strong hai aur konsay channel par hai, batao"
            : "graphics card konsa hai aur driver kitna purana hai");
        return executePlanInner({ ...plan, kind: "pc-terminal",
          request: plan.request || fallback,
          target: plan.request || fallback }, deps);
      }
      // "search windows in search bar" = Windows taskbar search,
      // never Google in the browser. Win+S opens it, then type
      // only the query (no Enter — Zain picks the result).
      if (platform !== "win32") return fail(/\b(mein|karo|dhundo)\b/i.test(plan.request||"") ? "Windows search sirf Windows PC par hota hai. Browser mein search karun?" : "Windows search only works on a Windows PC. Shall I search in the browser instead?");
      const query = cleanQuery(target) || cleanQuery(plan.request);
      if (!query) return fail(/\b(mein|dhundo|batao)\b/i.test(plan.request||"") ? "Windows search mein kya dhundun? Naam bata do." : "What should I look for in Windows search? Tell me the name.");
      if (/\b(password|card number|cvv|otp|pin code)\b/i.test(query)) return fail(/\b(karo|nahi|dhundo)\b/i.test(plan.request||"") ? "Kelik passwords ya codes search nahi karta." : "Kelik does not search for passwords or codes.");
      const esc = query.replace(/([+^%~(){}[\]])/g, "{$1}").replace(/'/g, "''");
      const script = [
        "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class KelikKeys { [DllImport(\"user32.dll\")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra); }'",
        // Win (0x5B) + S (0x53): open Windows taskbar search.
        "[KelikKeys]::keybd_event(0x5B, 0, 0, [IntPtr]::Zero); [KelikKeys]::keybd_event(0x53, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 80; [KelikKeys]::keybd_event(0x53, 0, 2, [IntPtr]::Zero); [KelikKeys]::keybd_event(0x5B, 0, 2, [IntPtr]::Zero)",
        "Start-Sleep -Milliseconds 700",
        "Add-Type -AssemblyName System.Windows.Forms",
        `[System.Windows.Forms.SendKeys]::SendWait('${esc}')`,
      ].join("; ");
      const r = await runPowerShell(execFile, script, 15000);
      return r.ok
        ? done(`Searching for ${query} in Windows search.`)
        : fail((/\b(mein|karo|dhundo)\b/i.test(plan.request||"") ? "Windows search nahi khul saka." : "Windows search could not open.") + psDetail(r));
    }
    case "library": {
      return { ok: true,
        message: "Opening Library — your sent and received images are here.",
        verification: { verified: true, evidence: "in-app Library tab; chat page opens the gallery, no Chrome/website" } };
    }
    case "open-app": {
      const name = target.toLowerCase().replace(/^the\s+/, "").trim();
      // Library is Kelik's own in-app tab (sent + received
      // images), never a PC program / Chrome website. The chat
      // page opens it from the kind:"library" plan; this gate
      // stops a legacy open-app plan reaching terminal/recovery.
      if (name === "library" || /^\s*(library\s+(kholo|khol do|open karo|open)|open\s+(the\s+)?library)\s*[.!?]*$/i.test(String(plan.request || ""))) {
        return { ok: true,
          message: "Opening Library — your sent and received images are here.",
          verification: { verified: true, evidence: "in-app Library tab plan; no Chrome, website or PC program opened" } };
      }
      // "open chrome and use chatgpt" arriving as open-app:
      // open the named site in Chrome, never terminal-launch
      // a program called "chrome and use chatgpt".
      const chromeSiteUrl = /\bchrome\b/i.test(String(plan.request || name))
        ? namedSiteFromRequest(`open ${plan.request || name}`) : null;
      if (chromeSiteUrl && !/google\.com\/$/.test(chromeSiteUrl)) {
        const o = await openUrl(openExternal, chromeSiteUrl);
        return o.ok ? done(`Opening ${chromeSiteUrl} in your Chrome.`)
          : fail(`I could not open ${chromeSiteUrl} in Chrome (${o.error}).`);
      }
      // Last gate for Zain's rule: a plan that says open Chrome
      // but whose request carries another action ("mere chrome
      // pe form fill karo", "play a song in my chrome") runs
      // THAT action — Chrome is only the destination. Only an
      // explicit whole command opens Chrome itself.
      if ((name === "chrome" || name === "google chrome") && plan.request) {
        const req = String(plan.request).trim().toLowerCase();
        const explicitWhole = /^(open|launch|start)\s+(google\s+)?chrome$/.test(req)
          || /^(google\s+)?chrome\s+(kholo|khol do|open karo)$/.test(req);
        if (!explicitWhole) {
          if (/\b(form|details?)\b/.test(req) && /\b(fill|bhar|likh|write|type|enter)\b/.test(req))
            return executePlanInner({ ...plan, kind: "fill-form", target: "{}" }, deps);
          if (/\b(play|chalao|lagao|song|gaana|music)\b/.test(req))
            return executePlanInner({ ...plan, kind: "play-song", target: cleanQuery(req) }, deps);
          if (/\bclick\b/.test(req))
            return executePlanInner({ ...plan, kind: "mouse", target: req }, deps);
          if (/\b(search|google)\b/.test(req))
            return executePlanInner({ ...plan, kind: "search-web", target: cleanQuery(req) }, deps);
          if (/\b(kaise|kese|how|kyun|why|kya|what|slow|problem|history)\b/.test(req) || /\?$/.test(req))
            return fail(/\b(karo|mein|mere|kya|kaise)\b/.test(req)
              ? "Ye Chrome ke bare mein sawal hai, is liye main ne Chrome nahi khola. Sawal phir se bolo, jawab deta hun."
              : "That was a question about Chrome, so I did not open Chrome. Ask it again and I'll answer it.");
        }
      }
      if (/\bbrowser\b/.test(name)) { const o = await openUrl(openExternal, "https://www.google.com/"); return o.ok ? done("Opening Kelik Browser.") : fail(`I could not open Kelik Browser (${o.error}).`); }
      if (name === "youtube") {
        const combinedPlan = combinedActionPlan(plan);
        if (combinedPlan) return executePlanInner(combinedPlan, deps);
        const o = await openUrl(openExternal, "https://www.youtube.com/"); return o.ok ? done("Opening YouTube in your browser.") : fail(`I could not open your browser (${o.error}).`);
      }
      if (name === "gmail") { const o = await openUrl(openExternal, "https://mail.google.com/"); return o.ok ? done("Opening Gmail in your browser.") : fail(`I could not open your browser (${o.error}).`); }
      // Existing launch route (fallback + backend launch step):
      // PC apps via the hidden terminal, Chrome via its launch
      // guard. Phase 1 wraps this reuse-first with the real
      // mouse on Windows below — open window first, then
      // taskbar/desktop icon, then this launch + mouse focus.
      // Window size/place is never changed (titlebar focus only).
      const launchExisting = async () => {
      if (name !== "chrome" && name !== "google chrome") {
        // Launch by APP NAME only (Zain PC 3.20.77 poem: the
        // whole request "Write a poem about rain in Notepad"
        // was handed to the terminal classifier, which called
        // it unknown "PC task" and failed — panel after panel
        // as recovery retried). "open notepad" classifies as
        // the open-app op it really is.
        const r = await pcTerminal.runPcTask(`open ${name}`,
          { platform, home, spawn: deps.spawn, execFile: deps.execFile, recoveryHint: plan.recoveryHint || "", approved: Boolean(deps.approved) /* host permission flow only; plan.approved ignored */,
            webSearch: typeof deps.webSearch === "function" ? deps.webSearch : undefined });
        return r.ok ? { ok: true, message: r.message, verification: r.verification,
            terminalId: r.terminalId, terminalLabel: r.terminalLabel }
          : { ok: false, message: r.message, verification: r.verification,
              terminalId: r.terminalId, terminalLabel: r.terminalLabel,
              needsPermission: Boolean(r.needsPermission), askUser: Boolean(r.needsPermission) };
      }
      const table = APPS[platform] || {};
      const known = table[name];
      if (!known) return fail("I could not open Chrome. It may not be installed on this PC.");
      const guard = chromeGuardOf(deps);
      const reuse = () => ({ ok: true,
        message: isRomanUrduText(plan.request)
          ? "Chrome is already open — I am using that window, not opening another."
          : "Chrome is already open — I'm reusing the same window, not opening another one.",
        verification: { verified: true, evidence: "chrome launch guard: already launched this session, reused" } });
      if (guard.inFlight) { await guard.inFlight.catch(() => {}); if (guard.launchedAt) return reuse(); }
      if (guard.launchedAt) {
        // Verify state before any reopen: only relaunch when a
        // real check says Chrome is no longer running.
        let running = true;
        if (typeof deps.chromeRunning === "function") {
          try { running = Boolean(await deps.chromeRunning()); } catch { running = true; }
        }
        if (running) return reuse();
        guard.launchedAt = 0;
      }
      const launch = (async () => {
        // cmd.exe/open hand off and exit; a direct GUI .exe must be
        // launched detached, never waited on.
        if (known[0] === "cmd.exe" || known[0] === "open") {
          const r = await run(execFile, known[0], known[1], 15000);
          const bad = /cannot find|not recognized|no such|unable/i.test(cleanCommandOutput(r.stderr || ""));
          return r.ok && !bad;
        }
        const r = await launchGui(spawn, known[0], known[1]);
        return r.ok;
      })();
      guard.inFlight = launch;
      let launched = false;
      try { launched = await launch; } finally { if (guard.inFlight === launch) guard.inFlight = null; }
      if (!launched) return fail("I could not open Chrome. It may not be installed on this PC.");
      guard.launchedAt = Date.now();
      return { ok: true, message: "Opening Chrome.",
        verification: { verified: true, evidence: "chrome launch command succeeded once (launch guard)" } };
      };
      if (stoppedNow(plan, deps)) return stoppedResultFor(plan, deps);
      const pausedOpen = takeoverPause(plan, deps);
      if (pausedOpen) return pausedOpen;
      if (platform === "win32" && deps.pcMouse !== false) {
        let launchAttempted = false;
        const launchOnce = async () => { launchAttempted = true; return launchExisting(); };
        try {
          const aliases = appAliases(name);
          const r = await pcMouse.openAppWithMouse(pcDepsFor(plan, deps), {
            name: aliases[0] === name ? target.replace(/^the\s+/i, "").trim() || name : aliases[0],
            aliases: aliases.slice(1),
            launch: launchOnce,
            waitMs: deps.pcMouseWaitMs ?? 1200,
          });
          // Fallback to the existing route only when the mouse
          // route could not even try (script machinery failed)
          // and nothing was launched/clicked yet. Takeover,
          // Stop, permission and popup-abort never fall through
          // to a blind second launch.
          if (!r.ok && !launchAttempted && !r.takeover && !r.stopped
              && !r.needsPermission && !r.abortedBeforeClick
              && !r.reused && !r.via) {
            const fb = await launchExisting();
            return fb.ok ? { ...fb, verification: fb.verification
              || { verified: true, evidence: "existing launch route after pc-mouse route could not run" } } : fb;
          }
          return enrichTakeover(r, plan, deps);
        } catch (error) {
          if (launchAttempted) throw error;
          return launchExisting();
        }
      }
      return launchExisting();
    }
    case "close-app": {
      // "Kelik, close Chrome" — graceful close (taskkill without
      // /F sends the normal close message, so unsaved work gets
      // its usual save prompt; Kelik never force-kills).
      const name = target.toLowerCase()
        .replace(/^(close|quit|shut( down)?|exit|stop)\s+(the\s+)?/, "")
        .replace(/\s+(tab\s+)?(band karo|band kar do|band kardo|band kro)$/, "")
        .trim();
      if (["youtube", "you tube", "youtube tab", "you tube tab", "song", "music"].includes(name)) {
        // Close ONLY the YouTube tab — never taskkill Chrome
        // (that closed every tab/window the user had open).
        const closer = deps.closeBrowserTab
          || (deps.browserPage && deps.browserPage.closeTab);
        if (typeof closer === "function") {
          const r = await closer.call(deps.browserPage || deps, "youtube.com").catch(() => null);
          if (r && r.closed) return { ok: true,
            message: "Closed the YouTube tab only — Chrome and your other tabs are untouched.",
            verification: { verified: true, evidence: "only the youtube.com tab was closed; Chrome process untouched" } };
          if (r && r.notOpen) return { ok: true,
            message: "No YouTube tab is open here, so there was nothing to close. Chrome itself was not touched.",
            verification: { verified: true, evidence: "no youtube.com tab found; nothing closed" } };
        }
        return fail("I won't close all of Chrome just to stop YouTube — that would close your other tabs too. Close the YouTube tab yourself, or pair the Kelik Chrome extension and I'll close just that tab.");
      }
      const table = CLOSE_NAMES[platform] || {};
      const proc = table[name];
      const label = target.replace(/^(close|quit|shut( down)?|exit|stop)\s+(the\s+)?/i, "").trim() || name;
      const closedDone = (message) => { chromeGuardOf(deps).launchedAt = 0; return done(message); };
      if (stoppedNow(plan, deps)) return stoppedResultFor(plan, deps);
      // Unsaved guard (expert workflow): before closing, read
      // the window title / save dialog. Unsaved work = ask the
      // user, never force-close, never click Save/Don't Save
      // ourselves. Host deps.approved means the user already
      // answered; the close below is still graceful (no /F).
      if (!deps.approved) {
        const suppliedTitles = [
          plan.windowTitle, deps.foregroundTitle, deps.currentWindowTitle,
          ...(Array.isArray(deps.openWindows) ? deps.openWindows : []),
        ].map((t) => String((t && t.title) || t || "")).filter(Boolean);
        for (const title of suppliedTitles) {
          const guard = workflow.unsavedGuard(title, "close");
          if (!guard.allowed && (title.toLowerCase().includes(name)
              || /save/i.test(title)))
            return { ok: false, askUser: true, needsPermission: true,
              unsaved: true, message: guard.message,
              verification: { verified: false, attempts: 0,
                evidence: `unsaved guard held close of ${label}: title "${title}"` } };
        }
        const documentApps = ["notepad", "word", "excel", "powerpoint",
          "paint", "vscode", "visual studio code", "code", "wordpad"];
        if (platform === "win32" && deps.pcMouse !== false
            && documentApps.includes(name)) {
          const state = await pcMouse.unsavedState(pcDepsFor(plan, deps),
            appAliases(name)).catch(() => null);
          if (stoppedNow(plan, deps)) return stoppedResultFor(plan, deps);
          if (state && state.unsaved) {
            const title = (state.saveDialog && state.saveDialog.title)
              || (state.window && state.window.title) || label;
            const guard = workflow.unsavedGuard(
              /save|unsaved|\*\s*$|•\s*$/i.test(title) ? title : `${title} (unsaved)`,
              "close");
            return { ok: false, askUser: true, needsPermission: true,
              unsaved: true, message: guard.message,
              verification: { verified: false, attempts: 0,
                evidence: `unsaved guard held close of ${label}: "${title}" on screen, nothing closed` } };
          }
        }
      }
      if (platform === "win32") {
        const image = proc || (/^[a-z0-9][a-z0-9 ._-]*$/i.test(name) ? `${name.replace(/\s+/g, "")}.exe` : null);
        if (!image) return fail("That app name has characters Kelik will not pass to Windows. Say the plain app name.");
        if (image === "explorer.exe") return fail("Kelik will not close File Explorer — Windows needs it for the desktop and taskbar.");
        const r = await run(execFile, "taskkill", ["/IM", image], 15000);
        if (r.ok) return closedDone(`Closed ${label}.`);
        if (/not found|no running|not running/i.test(r.stderr + r.stdout + r.error)) {
          return closedDone(`${label} was not running, so there was nothing to close.`);
        }
        return fail(`I could not close ${label}. It may be asking to save something — check its window.`);
      }
      if (platform === "darwin") {
        const app = proc || target.replace(/^(close|quit|shut( down)?|exit|stop)\s+(the\s+)?/i, "").trim();
        if (/["\\]/.test(app)) return fail("That app name has characters Kelik will not pass to macOS. Say the plain app name.");
        const r = await run(execFile, "osascript", ["-e", `tell application "${app}" to quit`], 15000);
        return r.ok ? closedDone(`Closed ${label}.`) : fail(`I could not close ${label}. It may not be running, or it is asking to save something.`);
      }
      const procName = proc || name.split(/\s+/)[0];
      if (!/^[a-z0-9._-]+$/i.test(procName)) return fail("That app name has characters Kelik will not pass to the system. Say the plain app name.");
      const r = await run(execFile, "pkill", ["-x", procName], 15000);
      return r.ok ? closedDone(`Closed ${label}.`) : closedDone(`${label} was not running, so there was nothing to close.`);
    }
    case "read-file": {
      const file = findFile(fs, home, target);
      if (!file) return fail(`I could not find “${target}” in your home, Documents, Desktop or Downloads.`);
      const text = fs.readFileSync(file, "utf8").slice(0, 4000);
      await showMessage(path.basename(file), file, text || "(the file is empty)");
      return done(`Opened ${path.basename(file)} for you.`);
    }
    case "write-file": {
      const name = /\.[a-z0-9]+$/i.test(target) ? path.basename(target) : "kelik-note.txt";
      const dir = path.join(home, "Documents");
      fs.mkdirSync(dir, { recursive: true });
      let file = path.join(dir, name);
      let n = 1;
      while (fs.existsSync(file)) {
        const ext = path.extname(name);
        file = path.join(dir, `${name.slice(0, name.length - ext.length)}-${n}${ext}`);
        n += 1;
      }
      fs.writeFileSync(file, `Created by Kelik Voice\n\nYou asked: ${plan.request}\n`);
      return done(`Saved ${file}. Kelik never overwrites your files.`);
    }
    case "delete-file": {
      const file = findFile(fs, home, target);
      if (!file) return fail(`I could not find “${target}”, so nothing was deleted.`);
      try {
        if (typeof deps.trashItem === "function") await deps.trashItem(file);
        else if (platform === "win32") {
          const esc = file.replace(/'/g, "''");
          const r = await runPowerShell(execFile, `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${esc}', 'OnlyErrorDialogs', 'SendToRecycleBin')`, 30000);
          if (!r.ok) return fail(`Windows would not move ${path.basename(file)} to the Recycle Bin, so nothing was deleted.`);
        } else if (platform === "darwin") {
          const r = await run(execFile, "osascript", ["-e", `tell application "Finder" to delete POSIX file "${file.replace(/"/g, '\\"')}"`], 30000);
          if (!r.ok) return fail(`Finder would not move ${path.basename(file)} to the Trash, so nothing was deleted.`);
        } else {
          const r = await run(execFile, "gio", ["trash", file], 30000);
          if (!r.ok) return fail(`Kelik could not move ${path.basename(file)} to the trash, so nothing was deleted.`);
        }
      } catch (error) {
        return fail(`I could not move ${path.basename(file)} to the Recycle Bin (${String((error && error.message) || error)}), so nothing was deleted.`);
      }
      return done(`Moved ${path.basename(file)} to the Recycle Bin. You can restore it from there.`);
    }
    case "pc-terminal": {
      if (stoppedNow(plan, deps)) return stoppedResultFor(plan, deps);
      // Read-only PC facts (disk space, largest files, GPU/
      // driver, Wi-Fi signal, IP) run with NO approval — Zain
      // decision 2026-12-17. Dangerous terminal work (delete/
      // install/close) still needs the host permission flow:
      // pc-terminal returns needsPermission and runs nothing
      // until deps.approved (host only) is set.
      const r = await pcTerminal.runPcTask(plan.request || target,
        { platform, home, spawn: deps.spawn, execFile: deps.execFile, recoveryHint: plan.recoveryHint || "", approved: Boolean(deps.approved) /* host permission flow only; plan.approved ignored */,
          // Separate overwrite approval (batch 3.20.81): the
          // ordinary approval never overwrites an existing
          // destination; only the host's distinct overwrite
          // card sets deps.overwriteApproved (plan flag ignored).
          overwriteApproved: Boolean(deps.overwriteApproved),
          // Combined PC + online tasks: host backend search
          // (hidden) answers the online half with a source.
          webSearch: typeof deps.webSearch === "function" ? deps.webSearch
            : typeof deps.webAnswer === "function" ? deps.webAnswer : undefined });
      if (r.handoff === "delete-file")
        return executePlanInner({ ...plan, kind: "delete-file" }, deps);
      if (r.handoff === "install")
        return executePlanInner({ ...plan, kind: "install-software" }, deps);
      if (r.handoff === "open-website" && r.url)
        return executePlanInner({ ...plan, kind: "open-website", target: r.url, destination: "chrome" }, deps);
      return { ok: r.ok, message: r.message, verification: r.verification,
        // Partial (e.g. online half missing) must survive to
        // the skill gate — partial never becomes a skill.
        ...(r.partial ? { partial: true } : {}), ...(r.noRetry ? { noRetry: true } : {}),
        needsPermission: Boolean(r.needsPermission),
        ...(r.needsOverwriteApproval
          ? { needsOverwriteApproval: true, askUser: true } : {}),
        ...(r.askUser ? { askUser: true } : {}),
        ...(r.learnedMethod ? { learnedMethod: r.learnedMethod } : {}),
        ...(r.usedLearned ? { usedLearned: true } : {}) };
    }
    case "run-command": {
      const command = target.replace(/^(run|execute)\s+(the\s+)?(command\s+)?/i, "").trim();
      if (!command) return fail("Tell me the exact command to run.");
      // App launch dressed as a command ("start chrome"): open
      // the app normally, reply naturally via reply-style
      // ("Chrome khul gaya hai, dekho." / "Chrome is open."),
      // and never pop a dialog with raw shell/CLIXML output.
      // Known-safe learned commands answer in chat from the
      // terminal (dxdiag GUI / netsh Wi-Fi), never a raw dialog.
      if (/^dxdiag(\.exe)?$/i.test(command)
          || (pcTerminal.learnedHintOp(command) === "gpu-info" && /dxdiag|videocontroller/i.test(command))
          || /^netsh(\.exe)?\s+wlan\s+show\s+interfaces$/i.test(command)
          || /^powercfg(\.exe)?\s+\/batteryreport$/i.test(command)) {
        const wifi = /netsh/i.test(command);
        const ask = /powercfg/i.test(command)
          ? "meri battery ki health aur capacity batao"
          : wifi
          ? "mere Wi-Fi ka signal kitna strong hai aur konsay channel par hai, batao"
          : "graphics card konsa hai aur driver kitna purana hai";
        return executePlanInner({ ...plan, kind: "pc-terminal",
          request: ask, target: ask, recoveryHint: command }, deps);
      }
      const launch = appLaunchFromCommand(command, platform);
      if (launch && launch.url) {
        const root = stepBrowser.namedSiteUrl(launch.url);
        if (!root) return fail("That is not a named website Kelik can open directly. Nothing was opened.");
        const opened = await openUrl(openExternal, root);
        return opened.ok ? done(`Opening ${root}.`)
          : fail(`I could not open ${root} (${cleanCommandOutput(opened.error)}).`);
      }
      if (launch && launch.app) {
        const label = launch.app.replace(/\b\w/g, (c) => c.toUpperCase());
        return executePlanInner(
          { kind: "open-app", request: plan.request, target: label }, deps);
      }
      if (stoppedNow(plan, deps)) return stoppedResultFor(plan, deps);
      // One gate for every terminal command (expert workflow):
      // strict read-only allow-list runs with NO approval
      // (Zain decision — disk/largest/GPU/Wi-Fi class queries);
      // anything else — mutating, chained, or unrecognized —
      // needs exact approval first and NEVER runs unapproved.
      // deps.approved is the host permission flow (card yes /
      // guardrails exact-action approval); plan.approved, a
      // model-supplied flag, counts for nothing.
      const cmdGate = workflow.inputGate(
        { kind: "run-command", command });
      if (cmdGate.required && !deps.approved) {
        return permissionResult(cmdGate,
          isRomanUrduText(plan.request)
            ? `Ye command chalane se pehle tumhari ijazat chahiye: ${command} — card par Allow karo to chala dunga. Abhi kuch nahi chalaya.`
            : `This command needs your permission first: ${command} — allow it on the card and I'll run it. Nothing has run yet.`,
          workflow.approvalCard({ kind: "run-command",
            category: cmdGate.category, command }).card);
      }
      const shellFile = platform === "win32" ? "powershell.exe" : "/bin/sh";
      const args = platform === "win32" ? ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", psEncoded(command)] : ["-c", command];
      const r = await run(execFile, shellFile, args, 60000);
      // Dialog shows cleaned output only — CLIXML/progress XML
      // and ANSI plumbing are stripped before anything is shown.
      const out = cleanCommandOutput(`${r.stdout}\n${r.stderr}`).slice(0, 4000);
      const detail = out || (r.ok ? "(no output)"
        : cleanCommandOutput(r.error) || "That command failed, with no message from Windows.");
      await showMessage("Command finished", command, detail);
      return r.ok
        ? { ok: true, message: "Command finished. I showed you the output.",
            verification: { verified: true,
              evidence: cmdGate.readOnly
                ? `read-only allow-list command ran without approval (Zain decision): ${command}`
                : `approved terminal command ran after exact approval: ${command}` } }
        : fail("That command failed. I showed you the error.");
    }
    case "install-software": {
      if (platform === "win32") {
        const r = await run(execFile, "winget", ["install", "--name", target, "-e", "--accept-source-agreements", "--accept-package-agreements"], 300000);
        return r.ok ? done(`Installed ${target}.`) : fail(`Windows could not install “${target}”. Check the exact app name and try again.`);
      }
      if (platform === "darwin") {
        const r = await run(execFile, "brew", ["install", target.toLowerCase().replace(/\s+/g, "-")], 300000);
        return r.ok ? done(`Installed ${target}.`) : fail(`Homebrew could not install “${target}”.`);
      }
      return fail("Kelik cannot install software on this system yet. Nothing was installed.");
    }
    case "create-website": {
      // Zain 2026-12-16: NO Studio open. Details are collected
      // and reported in chat; the site is generated as real
      // .kelik source with the trained design rules and compiled
      // to HTML with proof/budget/a11y checks — never a generic
      // placeholder preview, never a browser/search.
      const spec = String(plan.request || target || "");
      const isApp = /\b(web ?app|dashboard|management|crm|system|invoices?|crud|database)\b/i.test(spec);
      const urdu = false;
      if (target === "__brief_form__" || target === "__brief_chat__"
          || (!isApp && spec.replace(/\b(create|make|build|design|website|site|page|for me|please|a|an|the|my)\b/gi, " ").trim().length < 8)) {
        return { ok: true, askUser: true, message: urdu
          ? "Zaroor bana deta hun, Studio nahi khulega — details yahin chat mein do: 1) Business/website ka naam? 2) Kis cheez ki website hai? 3) Kya kya chahiye — prices, booking, contact form? 4) Style/rang ya phone number? Ek message mein bata do, main bana kar details yahin dunga."
          : "Of course — no Studio will open; give me the details here in chat: 1) Business/website name? 2) What is it for? 3) What should it include — prices, booking, contact form? 4) Any style/colours or a phone number? Answer in one message and I will build it and report the details here." };
      }
      let briefModEarly = null;
      if (!isApp) {
        for (const base of ["../dist", "./kelik/dist"]) {
          try { briefModEarly = await import(pathToFileURL(path.join(__dirname, base, "agent/website-brief.js")).href); break; } catch {}
        }
      }
      const earlyBrief = briefModEarly ? briefModEarly.parseChatWebsiteBrief(spec, target) : null;
      const name = isApp ? businessApp.parseBusinessSpec(spec).slug + "-app"
        : slug((earlyBrief && earlyBrief.name) || "my-website");
      const websitesRoot = path.join(home, "Documents", "Kelik Websites");
      const dir = containedWebsitePath(websitesRoot, name);
      if (!dir)
        return fail("Kelik could not use that website name safely, so nothing was built. Nothing was written outside the Kelik Websites folder.");
      fs.mkdirSync(dir, { recursive: true });
      // Symlink guard: a pre-existing link with the site's name
      // must not redirect the build outside Kelik Websites.
      try {
        if (typeof fs.realpathSync === "function") {
          const realRoot = fs.realpathSync(websitesRoot);
          const realDir = fs.realpathSync(dir);
          const relReal = path.relative(realRoot, realDir);
          if (!relReal || relReal.startsWith("..") || path.isAbsolute(relReal))
            return fail("That website folder points outside the Kelik Websites folder, so Kelik wrote nothing there. Rename or remove that link and ask again.");
        }
      } catch { /* realpath unavailable: lexical containment above still applies */ }
      const file = path.join(dir, "index.html");
      if (isApp) {
        fs.writeFileSync(file, businessApp.buildBusinessAppHtml(spec));
        fs.writeFileSync(path.join(dir, "SPEC.md"), spec);
        const built = fs.readFileSync(file, "utf8");
        const qaReport = businessApp.qaBusinessApp(spec, built);
        const qa = qaReport.checks.filter((c) => c.ok).map((c) => c.name);
        fs.writeFileSync(path.join(dir, "QA.md"),
          `# QA report\n\nTested: ${qaReport.checks.length} checks. Passed: ${qaReport.passed}. Failed: ${qaReport.failed.length}.\n\n`
          + qaReport.checks.map((c) => `- ${c.ok ? "PASS" : "FAIL"} ${c.name}`).join("\n")
          + "\n\nNot tested here: live browser clicking on this PC.\n");
        return done(`Your business app is built: ${file}\nQA ✓ ${qaReport.passed}/${qaReport.checks.length} checks passed (see QA.md): ${qa.join(", ")} (demo logins on the login screen, local database, CRUD add/edit/delete). No real payment was made. Studio nahi khula — koi change chahiye to yahin chat mein bata do.`);
      }
      // Real Kelik language build: chat brief -> engine brief ->
      // .kelik source (trained style/palette/page rules) ->
      // compile every page to HTML with proof/budget/a11y.
      let engine = null, briefMod = null;
      for (const base of ["../dist", "./kelik/dist"]) {
        try {
          engine = await import(pathToFileURL(path.join(__dirname, base, "engine/index.js")).href);
          briefMod = await import(pathToFileURL(path.join(__dirname, base, "agent/website-brief.js")).href);
          break;
        } catch { engine = null; briefMod = null; }
      }
      if (!engine || !briefMod)
        return fail("Kelik could not load its website engine, so nothing was built. Nothing was faked as done.");
      const brief = earlyBrief || briefMod.parseChatWebsiteBrief(spec, target);
      const progress = (msg) => { try { if (deps.narrate) deps.narrate(msg); } catch {} };
      progress(`Brief understood: ${brief.name}, ${(brief.pages || []).length || "standard"} pages, ${(brief.services || []).length} services. Building the website...`);
      const generated = engine.generateSite(brief);
      if (!generated.ok)
        return fail("Kelik could not generate the website from those details: "
          + generated.diagnostics.map((d) => d.message).join("; "));
      // Validate EVERY generated path before writing any of
      // them: one escaping path refuses the whole build.
      const generatedWrites = [];
      for (const [rel, content] of Object.entries(generated.files)) {
        const out = containedWebsitePath(dir, rel);
        if (!out)
          return fail("Kelik refused to build this website: a generated file path pointed outside the website folder, so nothing from it was written.");
        generatedWrites.push([out, content]);
      }
      for (const [out, content] of generatedWrites) {
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, content);
      }
      fs.writeFileSync(path.join(dir, "BRIEF.md"), spec);
      progress("Pages are ready, now compiling and checking every page...");
      const build = engine.buildProject(generated.files);
      const pageLines = [];
      let proofOk = 0, budgetOk = 0, a11yOk = 0;
      for (const page of build.pages) {
        if (!containedWebsitePath(dir, page.path))
          return fail("Kelik refused to write a compiled page whose path pointed outside the website folder.");
      }
      for (const page of build.pages) {
        const r = page.result;
        if (r.html) {
          const out = containedWebsitePath(dir, page.path);
          fs.mkdirSync(path.dirname(out), { recursive: true });
          fs.writeFileSync(out, r.html);
        }
        const errors = r.diagnostics.filter((d) => d.severity === "error");
        const proof = r.proof;
        const budget = proof && proof.budget ? proof.budget[1] : null;
        const contrastFail = proof ? proof.a11y.contrast.filter((c) => c[4] === false).length : -1;
        if (proof) proofOk += 1;
        if (budget === true) budgetOk += 1;
        if (contrastFail === 0) a11yOk += 1;
        pageLines.push(`${page.path}: ${errors.length ? errors.length + " error(s)" : "compiled"}`
          + `, ${r.bytes} bytes, proof ${proof ? "yes" : "no"}`
          + `, budget ${budget === null ? "none set" : budget ? "within" : "OVER"}`
          + `, a11y contrast ${contrastFail < 0 ? "n/a" : contrastFail === 0 ? "pass" : contrastFail + " failing"}`);
      }
      const design = generated.design || {};
      const todos = (generated.todos || []).filter((t) => t.severity === "needed")
        .map((t) => t.message);
      const pageNames = build.pages.filter((pg) => !/404/.test(pg.path))
        .map((pg) => pg.path.replace(/\.html$/, "")).join(", ");
      // Verify brief facts actually landed on the pages.
      const allHtml = build.pages.map((pg) => { try { const p = containedWebsitePath(dir, pg.path); return p ? fs.readFileSync(p, "utf8") : ""; } catch { return ""; } }).join("\n");
      const factChecks = [
        ["business name", allHtml.includes(brief.name)],
        ...((brief.pricingPlans || []).slice(0, 3).map((pl) => [`price ${pl.price}`, allHtml.includes(pl.price.replace(/^From\s*/i, ""))])),
        ...((brief.brand && brief.brand.primary) ? [["brand colour", allHtml.toUpperCase().includes(String(brief.brand.primary).toUpperCase())]] : []),
      ];
      const factsOk = factChecks.filter(([, ok]) => ok).length;
      const details = [
        urdu ? `Ho gaya Zain — ${brief.name} ki website ban gayi, Studio nahi khula.`
          : `Done — the ${brief.name} website is built, no Studio opened.`,
        `Design: ${design.layoutArchetypeLabel || design.archetype || "custom"}`
          + (design.requestedPalette ? `, ${design.requestedPalette}` : "")
          + (brief.location && brief.location.city ? `, ${brief.location.city}` : ""),
        ...((() => { try { const opts = engine.designOptions ? engine.designOptions(brief) : [];
          return opts.length > 1 ? [`Design options: ${opts.map((o, i) => `${i + 1}) ${o.label}`).join(" · ")} — dusra chahiye to bolo "design 2" ya "design 3".`] : [];
        } catch { return []; } })()),
        `Pages: ${pageNames}`,
        `Checks: compiled ${build.pages.length}/${build.pages.length}, proof ${proofOk}/${build.pages.length}, budget ${budgetOk ? budgetOk + "/" + build.pages.length + " within" : "not set"}, a11y contrast ${a11yOk}/${build.pages.length}, brief facts on pages ${factsOk}/${factChecks.length}.`,
        `Location: ${file}`,
        ...(todos.some((t) => /phone|email|contact/i.test(t))
          ? [urdu ? "Bas ek cheez baqi hai: phone/email bata do to contact par laga dunga. Prices bhi bata do to membership prices asal wale ho jayenge."
            : "One thing left: give me a phone/email for the contact page, and real membership prices when ready."] : []),
      ].join("\n");
      // Self-verification: the compiled index.html is on disk
      // with real bytes. Record it so the outer snapshot check
      // (which walks all of Documents and can miss the new
      // folder on a busy/OneDrive PC) cannot downgrade a real
      // build to "couldn't confirm" (Zain PC 2026-12-17).
      let indexBytes = 0;
      try { indexBytes = fs.statSync(file).size; } catch {}
      if (build.ok && indexBytes > 0)
        return { ok: true, message: details, created: true, file,
          qa: { pages: build.pages.length,
            compiled: build.pages.filter((pg) => pg.result && pg.result.html).length,
            proof: build.pages.filter((pg) => pg.result && pg.result.proof).length },
          verification: { verified: true, evidence: `index.html on disk (${indexBytes} bytes), ${build.pages.length} pages compiled with proof`, attempts: 1 } };
      return fail(details + "\n" + pageLines.join("\n"));
    }
    case "publish": {
      const opened = await openUrl(openExternal, "https://kelik-studio.vercel.app/");
      return opened.ok
        ? done("Publishing needs your website and hosting login, so Kelik opened Studio for you. Kelik never publishes without you seeing it first.")
        : fail(`I could not open Kelik Studio (${opened.error}). Nothing was published.`);
    }
    case "fill-form": {
      // Google sign-in never in Kelik Browser (embedded block):
      // main routes paired Chrome first; here is the last gate.
      const googleNeed = googleRouting.detectGoogleSignInNeed(plan);
      if (googleNeed) {
        // Reached here only if the Chrome route did not run it:
        // Google auth still never runs in Kelik Browser.
        const urduG = false;
        return { ok: false, askUser: true, pairingCard: true,
          googleService: googleNeed.service.id,
          message: googleRouting.pairingCardMessage(googleNeed.service,
            { urdu: urduG, paired: Boolean(deps.extensionPaired) }) };
      }
      // Fill name/email/phone Kelik legitimately has; password/
      // OTP/card always the user's step. Done only for fields
      // verified in the DOM by the filler. A Chrome mention
      // ("mere chrome pe form fill karo", "Chrome mein jao aur
      // form bhar do") is a form-fill action, never just
      // "open Chrome": go to the browser, then fill the form
      // that is there (user's Chrome via extension bridge in
      // main.cjs, else Kelik Browser here).
      let dictated = {};
      try { dictated = JSON.parse(target || "{}"); } catch {}
      // Executor gate: only non-sensitive details ever leave
      // here, whatever a plan/brain put in the target.
      const details = {};
      for (const k of ["name", "email", "phone", "username", "address", "city", "company", "message", "country", "language", "gender"]) {
        const v = dictated[k] ?? (deps.formDetails || {})[k];
        if (typeof v === "string" && v.trim()) details[k] = v.trim().slice(0, 200);
      }
      const urdu = false;
      const chromeNamed = /\bchrome\b/i.test(String(plan.request || ""));
      if (!deps.browserPage || typeof deps.browserPage.fillForm !== "function")
        return fail(urdu
          ? "Browser yahan available nahi hai, is liye form nahi bhar saka. Kuch type nahi kiya."
          : "Kelik Browser is not available here, so I cannot fill that form. Nothing was typed.");
      // Named-site login / captcha-passkey-2FA resume: the
      // step flow reads the actual screen (chooser, passkey,
      // 2FA, captcha, signup-vs-login) and resumes the same
      // page instead of reopening home or retyping.
      const resume = plan.resumeState || null;
      if (dictated.loginSite || (resume && resume.flow === "login")) {
        const result = await stepBrowser.loginStepByStep(
          kelikBrowserAdapter(deps, openExternal), {
            siteName: dictated.loginSite || (resume && resume.siteName) || "the site",
            siteUrl: dictated.siteUrl || (resume && resume.siteUrl) || "",
            email: details.email || (resume && resume.email) || "",
            details, submit: dictated.submit === true
              || Boolean(resume && resume.submit),
            resume: resume || undefined, destination: "kelik-browser",
          });
        return stepResult(result, plan);
      }
      // Combined "open facebook and add this email in login
      // box": open the named site direct first, then fill.
      if (!resume) if ((await openSiteFirst(plan, openExternal, deps)) === false) return fail(SITE_OPEN_FAILED);
      let asked = false;
      if (typeof deps.browserPage.ensureOpen === "function") {
        const state = await deps.browserPage.ensureOpen().catch((e) => {
          if (e && e.code === "KELIK_BROWSER_PAUSED") throw e;
          return null;
        });
        asked = Boolean(state && state.asked);
      }
      // Even when the browser was just opened fresh, try the
      // fill on the page in front of us instead of stopping at
      // "browser open" — the request was to fill, not to open.
      // Sign-in intent (Zain 2026-12-16 Google): homepage has no
      // email field — click Sign in step by step first, fill
      // email, click Next to reach the password page, then the
      // secure card asks for the password. Never direct URLs
      // past the site home.
      const signInIntent = googleRouting.isSignInRequest(String(plan.request || ""));
      const waitStep = (ms) => new Promise((res) => setTimeout(res, ms));
      let r = await deps.browserPage.fillForm(details).catch(() => null);
      if (signInIntent && (!r || !r.fieldsFound)
          && typeof deps.browserPage.clickText === "function") {
        const c = await deps.browserPage.clickText("sign in").catch(() => null);
        if (c && c.clicked) {
          await waitStep(3000);
          r = await deps.browserPage.fillForm(details).catch(() => null);
        }
      }
      if (signInIntent && r && r.filled && r.filled.length
          && !(r.sensitive && r.sensitive.length)
          && typeof deps.browserPage.clickText === "function") {
        const c = await deps.browserPage.clickText("next").catch(() => null);
        if (c && c.clicked) {
          await waitStep(3000);
          const r2 = await deps.browserPage.fillForm({}).catch(() => null);
          if (r2 && r2.sensitive && r2.sensitive.length)
            r = { ...r, sensitive: r2.sensitive, authForm: r2.authForm,
              origin: r2.origin, secureCard: r2.secureCard };
          else if (r2 && r2.fieldsFound && !(r2.filled && r2.filled.length)
              && r2.authForm !== "signup")
            r = { ...r, sensitive: ["password"], authForm: r2.authForm,
              origin: r2.origin, secureCard: true };
        }
      }
      // After Next with no password page: read the screen.
      // Captcha -> tick simple checkbox (user watching), puzzle
      // asks user. Site rejection (Google "browser may not be
      // secure") is reported honestly, never "email filled" only.
      if (signInIntent && r && r.filled && r.filled.length
          && !(r.sensitive && r.sensitive.length)
          && typeof deps.browserPage.snapshot === "function") {
        const snap = await deps.browserPage.snapshot().catch(() => null);
        const screen = `${(snap && snap.title) || ""} ${(snap && snap.text) || ""} ${(snap && snap.url) || ""}`;
        const cls = snap ? stepBrowser.classifyAuthScreen(snap) : { kind: "unknown" };
        if (["passkey", "two-factor", "chooser", "signup"].includes(cls.kind)) {
          const resumeState = { flow: "login", type: cls.kind, stage: cls.kind,
            origin: cls.origin, email: details.email || "",
            submit: signInIntent, destination: "kelik-browser" };
          const messages = {
            passkey: "I filled your email and clicked Next, then a passkey screen appeared — that step is yours (fingerprint/Windows Hello), so no password was asked. Complete the passkey yourself or press Try another way, then say continue and I will resume from there.",
            "two-factor": "I filled your email and clicked Next, then two-factor verification appeared — type the code yourself or tap Yes on your phone; I never type codes. When it is done, say continue and I will resume from there.",
            chooser: `An account chooser appeared${cls.accounts.length ? ` (${cls.accounts.join(", ")})` : ""} — which account should I use? Tell me the email and I will click only that one, never guess.`,
            signup: "This is a sign-up form, not a login form — so I did not ask for a password through the secure card. Say sign up to create an account, or open the login form and say continue.",
          };
          return { ok: false, askUser: true, resumeState,
            message: messages[cls.kind],
            verification: { verified: false, evidence: `${cls.kind} screen detected after Next; resume state saved` } };
        }
        if ((snap && snap.blockers && snap.blockers.captcha)
            || /verify you are human|not a robot|complete the captcha/i.test(screen)) {
          const cap = typeof deps.browserPage.tryCaptchaCheckbox === "function"
            ? await deps.browserPage.tryCaptchaCheckbox().catch(() => null) : null;
          if (cap && cap.solved) {
            await waitStep(2000);
            const r3 = await deps.browserPage.fillForm({}).catch(() => null);
            if (r3 && r3.sensitive && r3.sensitive.length)
              r = { ...r, sensitive: r3.sensitive, authForm: r3.authForm,
                origin: r3.origin, secureCard: r3.secureCard };
          } else {
            return { ok: false, askUser: true,
              resumeState: { flow: "login", type: "captcha", stage: "captcha",
                origin: stepBrowser.originOf(snap && snap.url),
                email: details.email || "", submit: signInIntent,
                destination: "kelik-browser", captchaTried: true },
              message: urdu
                ? "Email bhar kar Next daba diya, phir captcha aa gaya. Checkbox tick karne ki koshish ki, lekin puzzle hal nahi hua — captcha tum khud solve karo, phir continue kehna, main wahin page se resume karunga, email dobara nahi likhunga."
                : "I filled your email and clicked Next, then a captcha appeared. I tried ticking the checkbox, but it needs a puzzle solved — please solve it yourself, then say continue and I'll resume from this same page without retyping your email.",
              verification: { verified: false, evidence: "captcha puzzle is the user's step; resume state saved" } };
          }
        } else if (/couldn.t sign you in|browser or app may not be secure|signin\/rejected/i.test(screen)) {
          return fail(urdu
            ? "Email bhar kar Next daba diya, lekin Google ne sign in rok diya — kaha ye browser secure nahi lagta. Password wala page aya hi nahi, is liye password nahi manga. Ye Kelik Browser par Google ki rok hai, tumhare PC ke Chrome mein sign in chal sakta hai."
            : "I filled your email and clicked Next, but Google blocked the sign-in — it said this browser may not be secure. The password page never appeared, so no password was asked. This is Google blocking Kelik Browser; signing in your own Chrome may work.");
        } else if (/wrong password|incorrect password|couldn.t find your google account/i.test(screen)) {
          return fail("I filled your email and clicked Next, but the site did not accept the account/password — that is what the screen says. The password step did not go ahead.");
        }
      }
      if (!r || !r.fieldsFound)
        return fail((urdu
          ? (asked || chromeNamed
            ? "There is no form on this Kelik Browser page. Open a website with a form and ask again — I will move the cursor there and fill it. Nothing was typed."
            : "Is page par form nahi mila. Form wali website kholo, phir kehna. Kuch type nahi kiya.")
          : "I looked at this page in Kelik Browser but couldn't find a form to fill. Open the form page, then ask again. Nothing was typed.")
          + chromeFallbackNote(plan));
      const filled = Array.isArray(r.filled) ? r.filled : [];
      const missing = Array.isArray(r.missing) ? r.missing : [];
      const sensitive = Array.isArray(r.sensitive) ? r.sensitive : [];
      if (r.stopped)
        return fail(urdu
          ? "You took control of the browser, so I paused there. Give control back and I will fill the form from that step."
          : "You took control of the browser, so I stopped there. Give control back and I'll continue filling from the same page.");
      if (!filled.length && missing.length)
        return fail(urdu
          ? `Form mil gaya, lekin mujhe tumhara ${missing[0]} nahi pata. Wo bata do, main bhar dunga. Password tum khud likhoge.`
          : `I found the form, but I don't have your ${missing[0]}. Tell me that one detail and I'll fill it in. The password stays yours to type.`);
      const secureEligible = r.secureCard === true
        || (r.authForm !== "signup" && sensitive.includes("password"));
      const secureFields = secureEligible ? {
        secureCard: true, sensitive,
        secureOrigin: r.origin || "", secureDestination: "kelik-browser",
        secureSubmit: signInIntent, authForm: r.authForm || "unknown",
      } : {};
      if (!filled.length && sensitive.length && r.authForm === "signup")
        return { ok: true, askUser: true, authForm: "signup",
          message: urdu
            ? "Ye sign-up form hai — naya password tum khud site par likhoge (confirm wala bhi), secure card se nahi ayega. Field highlight kar diya hai."
            : "This is a sign-up form — type your new password yourself on the site (and confirm it if asked); a new password never goes through the secure card. I highlighted the field.",
          verification: { verified: true, evidence: "signup form distinguished; secure card not offered" } };
      if (!filled.length)
        return sensitive.length && secureEligible
          ? { ok: false, askUser: true, ...secureFields,
              message: urdu
                ? `Sirf ${sensitive[0]} reh gaya hai, aur wo tum khud likhoge — field highlight kar diya hai. Neeche secure card mein password likh kar OK dabao, main field mein bhar dunga — store kabhi nahi karunga.`
                : `Only the ${sensitive[0]} is left, and that is yours to type — I highlighted it for you. Type your password in the secure card below and press OK — I will fill it in and never store it.` }
          : fail(sensitive.length
            ? (urdu
              ? `Sirf ${sensitive[0]} reh gaya hai, aur wo tum khud likhoge — field highlight kar diya hai.`
              : `Only the ${sensitive[0]} is left, and that is yours to type — I highlighted it for you.`)
            : (urdu ? "Form mil gaya lekin bharne ke liye kuch nahi tha. Kuch type nahi kiya."
              : "I found the form but there was nothing I could fill. Nothing was typed."));
      let message = urdu
        ? `Form bhar diya hai — ${filled.join(", ")} likh kar check bhi kar liya hai.`
        : `Filled your ${filled.join(", ")} — checked in the form.`;
      if (missing.length) message += urdu
        ? ` Tumhara ${missing[0]} abhi chahiye — bata do, wo bhi bhar dunga.`
        : ` I still need your ${missing[0]} — tell me and I'll add it.`;
      if (sensitive.length && r.authForm === "signup") message += urdu
        ? " Ab naya password tum khud site par likhoge (confirm wala bhi) — secure card se nahi ayega."
        : " Now type your new password yourself on the site (and confirm it if asked) — it never goes through the secure card.";
      else if (sensitive.length && secureEligible) message += urdu
        ? ` Ab ${sensitive[0]} neeche secure card mein likh kar OK dabao — main highlight wale field mein bhar dunga, store kabhi nahi karunga.`
        : ` Now type your ${sensitive[0]} in the secure card below and press OK — I will fill the highlighted field and never store it.`;
      else if (sensitive.length) message += urdu
        ? ` Ab ${sensitive[0]} tum khud likhoge — field highlight kar diya hai.`
        : ` Now the ${sensitive[0]} is yours to type — I highlighted it.`;
      return { ok: true, ...secureFields, authForm: r.authForm || "unknown",
        filledFields: filled,
        message: message + chromeFallbackNote(plan), verification: { verified: true,
        evidence: `field values verified in DOM: ${filled.join(", ")}${r.cursorVisible ? "; cursor glided field to field" : ""}` } };
    }
    case "use-login": {
      // A named-site login reroutes to the real login flow
      // (email typed step by step, password via secure card);
      // a bare credential request with no site asks which site.
      const combined = combinedActionPlan({ ...plan, kind: "open-website" });
      if (combined && combined.kind === "fill-form")
        return executePlanInner(combined, deps);
      return { ok: false, askUser: true,
        message: "Which website should I sign in to? Tell me the site (like Facebook or Gmail) and I'll open it step by step — email I type, password comes from the secure card, never stored." };
    }
    case "make-payment":
      return fail("Kelik never makes payments or checks out for you. Your money stays under your control.");
    case "see-screen":
      if (typeof deps.captureScreen === "function") { await deps.captureScreen(); return done("Taking one screenshot, as you allowed."); }
      return fail("Screen capture is not available here.");
    case "network-devices":
      if (typeof deps.listNetworkDevices === "function") { await deps.listNetworkDevices(); return done("Listing the devices on your network."); }
      return fail("Network device listing is not available here.");
    case "mouse": {
      // Named side-browser clicks work on every platform (Kelik's
      // own cursor inside Kelik Browser); only physical mouse
      // control below is Windows-only.
      // Agent-style mouse: the pointer glides smoothly (eased, step by
      // step, like a person moving it) instead of teleporting, pauses
      // briefly, then clicks. "click", "double click", "right click",
      // "scroll down/up", "move the mouse to the centre / top left /
      // bottom right", "drag to the centre".
      const want = `${plan.request || ""} ${target}`.toLowerCase();
      // Continuous reels watch (Zain PC 3.20.76 TikTok):
      // "show me reels until i stop you scroll after one video
      // ends" must run the watch loop, never a pointer click.
      // Kelik Browser here; Chrome route is extension-bridge.
      if (/^reels-watch\b/.test(String(target || "").toLowerCase())
        || reelsWatch.isReelsWatchRequest(plan.request)) {
        if (!deps.browserPage || typeof deps.browserPage.evaluate !== "function")
          return { ok: false, noRetry: true,
            message: "Kelik Browser is not available here, so I cannot show reels. Nothing was clicked.",
            verification: { verified: false, evidence: "no browser page for reels watch loop" } };
        if ((await openSiteFirst(plan, openExternal, deps)) === false)
          return { ok: false, noRetry: true, message: SITE_OPEN_FAILED,
            verification: { verified: false, evidence: "named site did not open; reels loop not started on previous page" } };
        // Named site but no open clause ("tiktok reels dikhao
        // jab tak main na rokun") and the tab is elsewhere:
        // open that site's home first, then the loop clicks
        // into the feed. Already on the site = never reload.
        const siteKey = reelsWatch.reelsSiteFromRequest(plan.request)
          || (String(target || "").match(/reels-watch\s+(\w+)/) || [])[1] || null;
        if (siteKey && reelsWatch.REELS_SITES[siteKey]
          && typeof deps.browserPage.snapshot === "function") {
          const snap = await deps.browserPage.snapshot().catch(() => null);
          if (!snap || !sameSiteHost(snap.url, reelsWatch.REELS_SITES[siteKey])) {
            const opened = await openUrl(openExternal, reelsWatch.REELS_SITES[siteKey]);
            if (!opened.ok || !(await waitForSiteHost(deps, reelsWatch.REELS_SITES[siteKey])))
              return { ok: false, noRetry: true, message: SITE_OPEN_FAILED,
                verification: { verified: false, evidence: `${siteKey} did not open; reels loop not started` } };
          }
        }
        if (typeof deps.browserPage.ensureOpen === "function") {
          const state = await deps.browserPage.ensureOpen().catch((e) => {
            if (e && e.code === "KELIK_BROWSER_PAUSED") throw e;
            return null;
          });
          if (state && state.asked && !siteKey)
            return { ok: false, noRetry: true, askUser: true,
              message: "I opened Kelik Browser on the side. Which site's reels should I show — TikTok, Instagram, or YouTube Shorts?",
              verification: { verified: false, evidence: "no site named and no page open; asked instead of guessing" } };
        }
        const evalScript = (script) => deps.browserPage.evaluate(
          clickFinder.withCursorHelpers(script)).catch(() => null);
        const result = await reelsWatch.runReelsWatchLoop({
          getState: () => evalScript(reelsWatch.buildReelsStateScript()),
          openFeed: () => evalScript(reelsWatch.buildReelsOpenScript()),
          next: (attempt) => evalScript(reelsWatch.buildReelsNextScript(attempt)),
          play: () => evalScript(reelsWatch.buildReelsPlayScript()),
          isStopped: () => stoppedNow(plan, deps),
          sleep: deps.reelsSleep, pollMs: deps.reelsPollMs,
          maxVideos: deps.reelsMaxVideos, maxMs: deps.reelsMaxMs,
          onProgress: deps.onNarration
            ? ({ watched }) => deps.onNarration(
              `Reel ${watched} finished — scrolling to the next. Press Stop any time.`)
            : undefined,
        });
        return { ...result,
          clientTaskId: deps.clientTaskId || plan.clientTaskId || undefined };
      }
      // Media control (Zain PC 2026-12-18): mute/unmute/pause
      // the playing video in Kelik Browser, verify the state.
      // Chrome route is extension-bridge; here is Kelik Browser.
      const mediaAction = /\bunmute\b|awaz (wapis|wapas|on)/.test(want) ? "unmute"
        : /\bmute\b|(awaz|awaaz|sound) band/.test(want) ? "mute"
        : /\bpause\b|rok ?do|roko/.test(want) && /(song|gaana|video|youtube|music)/.test(want) ? "pause" : null;
      if (mediaAction && deps.browserPage
        && typeof deps.browserPage.evaluate === "function") {
        const script = `(() => { const v = document.querySelector('video');`
          + ` if (!v) return { found: false, url: location.href };`
          + ` const a = ${JSON.stringify("ACTION")};`
          + ` if (a === 'mute') v.muted = true;`
          + ` if (a === 'unmute') v.muted = false;`
          + ` if (a === 'pause') v.pause();`
          + ` return { found: true, muted: Boolean(v.muted), paused: Boolean(v.paused), url: location.href, title: document.title }; })()`;
        const r = await deps.browserPage.evaluate(script.replace("ACTION", mediaAction)).catch(() => null);
        const verified = Boolean(r && r.found && (mediaAction === "mute" ? r.muted
          : mediaAction === "unmute" ? !r.muted : r.paused));
        if (verified) return { ok: true,
          message: mediaAction === "pause" ? "Paused the video — verified paused."
            : mediaAction === "mute" ? "Muted the video — verified muted." : "Unmuted the video — verified.",
          verification: { verified: true, evidence: `video ${mediaAction} verified (${r.url}) muted=${r.muted} paused=${r.paused}` } };
        return { ok: false,
          message: r && !r.found ? "No playing video found here to " + mediaAction + ". Nothing was changed."
            : "I could not verify the video was " + mediaAction + "d, so I am not claiming it done.",
          verification: { verified: false, evidence: `media ${mediaAction} not verified` } };
      }
      if (mediaAction) return { ok: false,
        message: "I could not reach the playing tab to " + mediaAction + " it. Pair the Kelik Chrome extension, then ask again — nothing was changed.",
        verification: { verified: false, evidence: "no browser page for media control" } };
      if (/(skip\s+(ad|ads|add)|ad\s+(ko\s+)?skip)/.test(want) && deps.browserPage
        && typeof deps.browserPage.snapshot === "function") {
        if (typeof deps.browserPage.ensureOpen === "function")
          await deps.browserPage.ensureOpen().catch((e) => {
            if (e && e.code === "KELIK_BROWSER_PAUSED") throw e; });
        const result = await stepBrowser.skipAdStepByStep(
          kelikBrowserAdapter(deps, openExternal));
        return stepResult(result, plan);
      }
      // "search icon py click karo": Search click on current
      // tab + results-load verify (Enter fallback in flow).
      if (/search\s+(icon|button)/.test(want) && deps.browserPage
        && typeof deps.browserPage.snapshot === "function") {
        if (typeof deps.browserPage.ensureOpen === "function")
          await deps.browserPage.ensureOpen().catch((e) => {
            if (e && e.code === "KELIK_BROWSER_PAUSED") throw e; });
        const result = await stepBrowser.clickSearchStepByStep(
          kelikBrowserAdapter(deps, openExternal));
        return stepResult(result, plan);
      }
      // Change/next song: current page only, never a search
      // for the word "change" (Zain PC 2026-12-16).
      if (/\b(next song|change (the )?song|song change|gaana badlo|dusra gaana)\b/.test(want) && deps.browserPage
        && typeof deps.browserPage.snapshot === "function") {
        if (typeof deps.browserPage.ensureOpen === "function")
          await deps.browserPage.ensureOpen().catch((e) => {
            if (e && e.code === "KELIK_BROWSER_PAUSED") throw e; });
        const result = await stepBrowser.nextSongStepByStep(
          kelikBrowserAdapter(deps, openExternal));
        return stepResult(result, plan);
      }
      // Subscribe step-by-step on the current page: snapshot,
      // cursor glide to Subscribe, click, verify subscribed.
      if (/\bsubscribe\b/.test(want) && !/\bunsubscribe\b/.test(want) && deps.browserPage
        && typeof deps.browserPage.snapshot === "function") {
        if ((await openSiteFirst(plan, openExternal, deps)) === false) return fail(SITE_OPEN_FAILED);
        if (typeof deps.browserPage.ensureOpen === "function") {
          const state = await deps.browserPage.ensureOpen().catch((e) => {
            if (e && e.code === "KELIK_BROWSER_PAUSED") throw e;
            return null;
          });
          if (state && state.asked)
            return done("I opened Kelik Browser on the side. Which website should I subscribe on?");
        }
        const result = await stepBrowser.subscribeStepByStep(
          kelikBrowserAdapter(deps, openExternal));
        return stepResult(result, plan);
      }
      // Mouse test / "show mouse": visible labelled cursor gliding
      // in Kelik Browser first (Zain: claim without cursor seen).
      // Only claim when the overlay reports visible + moved.
      if (/\b(test (the )?mouse|mouse test|show (the )?mouse)\b/.test(want)
        && deps.browserPage && typeof deps.browserPage.cursorTest === "function") {
        if (typeof deps.browserPage.ensureOpen === "function")
          await deps.browserPage.ensureOpen().catch((e) => {
            if (e && e.code === "KELIK_BROWSER_PAUSED") throw e;
          });
        const proof = await deps.browserPage.cursorTest().catch(() => null);
        if (proof && proof.visible && proof.moved)
          return done("See the green Kelik cursor? It glided across Kelik Browser — that's my mouse.");
        return fail("I tried to show my cursor in Kelik Browser but couldn't confirm it was visible. Nothing was clicked.");
      }
      // Generic targets: "click any video" / "first video" means
      // the first visible thumbnail/title, never a link named
      // "video". Same for any/first link or button.
      const generic = /\bclick\s+(?:on\s+)?(?:any|first|a|the)\s+(video|thumbnail|link|button)\b/.exec(want)
        || /^\s*(any|first)\s+(video|thumbnail|link|button)\s*$/.exec(String(target || "").toLowerCase());
      if (generic && deps.browserPage) {
        if ((await openSiteFirst(plan, openExternal, deps)) === false) return fail(SITE_OPEN_FAILED);
        if (typeof deps.browserPage.ensureOpen === "function") {
          const state = await deps.browserPage.ensureOpen().catch((e) => {
            if (e && e.code === "KELIK_BROWSER_PAUSED") throw e;
            return null;
          });
          if (state && state.asked)
            return done(`I opened Kelik Browser on the side. Which website should I click a ${generic[1]} on?`);
        }
        let clicked = false;
        if ((generic[1] === "video" || generic[1] === "thumbnail")
          && typeof deps.browserPage.clickVideo === "function")
          clicked = await deps.browserPage.clickVideo().catch(() => false);
        else if (typeof deps.browserPage.clickGeneric === "function")
          clicked = await deps.browserPage.clickGeneric(generic[1]).catch(() => false);
        else if (generic[1] === "link" && typeof deps.browserPage.clickFirstResult === "function")
          clicked = await deps.browserPage.clickFirstResult(0).catch(() => false);
        const outcome = clickOutcome(clicked);
        const res = clickResult(outcome, `first ${generic[1]}`, plan);
        if (res) return res;
        return fail(`I looked on this page but couldn't find a ${generic[1]} to click. Nothing was clicked.`);
      }
      // Named target ("click any video", "click the login button"):
      // find the real element in Kelik Browser and glide Kelik's
      // cursor to it. Never claim a pointer-position click.
      // Label first: "click sign in button" -> "sign in" (the old
      // regex captured the word "button" itself, so Google's real
      // Sign in link was never searched for).
      const namedMatch =
        // Roman Urdu verb-last first: "chrome mein sign in click
        // karo" (the generic click regex would capture "karo").
        /^(.+?)\s+(?:(?:par|py|pe)\s+)?click\s+(?:karo|kar do)$/.exec(String(plan.request || target).toLowerCase())
        || /\bclick\s+(?:on\s+)?(?:the\s+|any\s+|a\s+)?(.+?)(?:\s+(?:button|link))?\s*$/.exec(String(plan.request || target).toLowerCase())
        || /\bclick\s+(?:on\s+)?(?:the\s+|any\s+|a\s+)?(.+?)(?:\s+(?:button|link))?\s*$/.exec(want);
      // Strip location/type suffixes: "click sign in button in
      // kelik browser" -> "sign in"; "click sign in in my
      // chrome" -> "sign in" (Chrome is the destination, never
      // part of the label); "click in kelik browser" has no
      // target at all (location only) -> ask, click nothing.
      const cleanLabel = (raw) => String(raw || "").toLowerCase()
        .replace(/^(open|kholo|khol do|launch|go to)\s+(youtube|you tube|facebook|gmail|google|instagram|tiktok|twitter|linkedin|netflix|spotify|whatsapp|vercel|github|gitlab|chatgpt|claude|canva)\s+(and|aur|phir|then)\s+/, "")
        .replace(/^(youtube|you tube|facebook|gmail|google|instagram|tiktok|twitter|linkedin|netflix|spotify|whatsapp|vercel|github|gitlab|chatgpt|claude|canva)\s+(kholo|khol do|open karo)\s+(aur|and|phir|then)\s+/, "")
        .replace(/[\\/|]+$/g, " ").replace(/\s+/g, " ").trim()
        .replace(/\b(mere|meri|my)\s+(google\s+)?chrome\s+(pe|par|mein|main|me)\b/g, " ")
        .replace(/\bchrome\s+(pe|par|mein|main|me)\b/g, " ")
        .replace(/\s+(in|on|inside)\s+(my\s+|the\s+|your\s+)?(google\s+)?chrome$/, "")
        .replace(/^(in|on|inside)\s+(my\s+|the\s+|your\s+)?(google\s+)?chrome$/, "")
        .replace(/\s+(in|on|inside)\s+(the\s+|your\s+)?(kelik browser|browser|this page|the page|page)$/, "")
        .replace(/^(in|on|inside)\s+(the\s+|your\s+)?(kelik browser|browser|this page|the page|page)$/, "")
        .replace(/\s+(button|link)$/, "").replace(/^(button|link)\s+/, "")
        .replace(/\s+(in|on|inside)\s+(the\s+|your\s+)?(kelik browser|browser|this page|the page|page)$/, "")
        .replace(/\s+/g, " ").trim();
      const namedLabel = namedMatch ? cleanLabel(namedMatch[1]) : "";
      const named = namedLabel && !/^(button|link)$/.test(namedLabel) ? namedMatch : null;
      const bareClick = /^\s*(use (the )?mouse and )?((double |right )?click\s*)+$/.test(want.trim())
        || /\bclick (here|there)\b/.test(want);
      if (!named && /\bclick\b/.test(want) && /\b(kelik browser|in the browser|on this page)\b/.test(want)) {
        return fail("What should I click in Kelik Browser? Tell me the button or link name, like \"click sign in\". Nothing was clicked.");
      }
      if (named && !bareClick && !/\b(centre|center|middle|top left|top right|bottom left|bottom right)\b/.test(want)) {
        const label = namedLabel;
        // Named PC click (expert workflow Phase 1): taskbar/
        // desktop icon or PC window — real mouse via pc-mouse,
        // element gate before the click and a just-before-click
        // recheck inside glideAndClick (popup race aborts, even
        // with approval). Browser-named clicks stay below.
        const pcLabel = label
          .replace(/\s+(icon|button|window)$/, "")
          .replace(/\s+(on|in)\s+(the\s+)?(desktop|taskbar|pc|computer|start menu)$/, "")
          .replace(/^(desktop|taskbar|pc|computer)\s+(par|pe|on)\s+/, "")
          .replace(/\s+(par|pe)$/, "")
          .replace(/\s+(icon|button|window)$/, "").trim() || label;
        if (plan.destination === "pc" || deps.pcClick
            || pcMouse.isPcClickRequest(plan.request, label)) {
          if (platform !== "win32")
            return fail("PC mouse clicks work on Windows for now. Nothing was clicked.");
          if (stoppedNow(plan, deps)) return stoppedResultFor(plan, deps);
          const pausedPc = takeoverPause(plan, deps);
          if (pausedPc) return pausedPc;
          const labelGate = workflow.inputGate({ kind: "click",
            element: { name: pcLabel, controlType: "Button" } });
          if (labelGate.required && !deps.approved)
            return permissionResult(labelGate,
              `I need your permission before clicking "${pcLabel}" — it will cover only this one click. Nothing has been clicked yet.`,
              workflow.approvalCard({ kind: "click",
                category: labelGate.category,
                elementName: pcLabel, elementType: "Button" }).card);
          const clickedPc = await pcMouse.clickNamedOnPc(
            pcDepsFor(plan, deps), pcLabel);
          return enrichTakeover(clickedPc, plan, deps);
        }
        if (deps.browserPage && typeof deps.browserPage.clickText === "function") {
          if ((await openSiteFirst(plan, openExternal, deps)) === false) return fail(SITE_OPEN_FAILED);
          // Never dead-end: open the side browser if closed; reopen
          // the last site if known; otherwise ask which website.
          let state = null;
          if (typeof deps.browserPage.ensureOpen === "function") {
            state = await deps.browserPage.ensureOpen().catch((e) => {
              if (e && e.code === "KELIK_BROWSER_PAUSED") throw e;
              return null;
            });
            if (state && state.asked) {
              return done(`I opened Kelik Browser on the side. Which website's ${label} should I click? Say "open YouTube" or the site name, and I will click ${label} there.`);
            }
          }
          const variants = /^(sign[ -]?in|log[ -]?in)$/.test(label)
            ? ["sign in", "sign-in", "login", "log in", "log-in"]
            : [label];
          let clicked = false;
          // "click first hotel result" / "click the first result":
          // ordinal result, not a link literally named that.
          const ordinal = /^(first|second|third|1st|2nd|3rd)\b.*\b(result|hotel|link|one)\b/.exec(label)
            || /^(first|second|third|1st|2nd|3rd)\s+(result|hotel|link|one)$/.exec(label);
          if (ordinal && typeof deps.browserPage.clickFirstResult === "function") {
            const nth = { first: 0, "1st": 0, second: 1, "2nd": 1, third: 2, "3rd": 2 }[ordinal[1]] || 0;
            clicked = await deps.browserPage.clickFirstResult(nth).catch(() => false);
            const oRes = clickResult(clickOutcome(clicked), `${ordinal[1]} result`, plan);
            if (oRes) return oRes;
            return fail(`I looked in Kelik Browser but could not find a ${ordinal[1]} result to click. Nothing was clicked.`);
          }
          if (/^(any\s+|first\s+)?(video|thumbnail)$/.test(label)) {
            clicked = await deps.browserPage.clickVideo().catch(() => false);
          } else {
            for (const v of variants) {
              clicked = await deps.browserPage.clickText(v).catch(() => false);
              if (clickOutcome(clicked).clicked) break;
            }
          }

          // Latest-release tail: repo -> Releases -> version +
          // attached files, all read from the pages themselves.
          if (wantsLatestRelease(plan.request)) {
            const snapOf = async () => typeof deps.browserPage.snapshot === "function"
              ? await deps.browserPage.snapshot().catch(() => null) : null;
            let snap = await snapOf();
            if (!repoPageVerified(snap, label)) {
              // Repo not on the homepage: use the site's own
              // search box visibly, then click the repo result.
              await deps.browserPage.clickText("Search or jump to").catch(() => null);
              if (typeof deps.browserPage.typeInSearch === "function")
                await deps.browserPage.typeInSearch(label).catch(() => null);
              else if (typeof deps.browserPage.typeInPage === "function")
                await deps.browserPage.typeInPage(label).catch(() => null);
              await new Promise((r) => setTimeout(r, deps.stepSettleMs ?? 600));
              clicked = await deps.browserPage.clickText(label).catch(() => false);
              snap = await snapOf();
            }
            if (repoPageVerified(snap, label)) {
              let info = extractReleaseInfo(snap);
              if (!releasePageVerified(snap, label)) {
                await deps.browserPage.clickText("Releases").catch(() => null);
                snap = await snapOf(); info = extractReleaseInfo(snap);
              }
              if (!releasePageVerified(snap, label) && info.version) {
                await deps.browserPage.clickText(info.version).catch(() => null);
                snap = await snapOf(); info = extractReleaseInfo(snap);
              }
              if (!releasePageVerified(snap, label)) {
                await deps.browserPage.clickText("Assets").catch(() => null);
                snap = await snapOf(); info = extractReleaseInfo(snap);
              }
              if (releasePageVerified(snap, label))
                return { ok: true,
                  message: `Opened the ${label} repository and its latest release ${info.version}. Attached files: ${info.assets.join(", ")}.`,
                  verification: { verified: true,
                    evidence: `repo+release pages verified (${snap.url}); version ${info.version}; assets ${info.assets.join(", ")}` } };
            }
            return { ok: false,
              message: `I could not open the ${label} repository's latest release and read its version and attached files, so I am not claiming it done.`,
              verification: { verified: false, evidence: "latest release version/assets not verified on release page" } };
          }
          // Multi-step tail: "...and tell me the latest
          // deployment status" is only done when the project
          // page is verified open AND the status is read from
          // it. No status read = honest not-done, no skill.
          if (wantsDeploymentStatus(plan.request) && clickOutcome(clicked).clicked) {
            let snap = typeof deps.browserPage.snapshot === "function"
              ? await deps.browserPage.snapshot().catch(() => null) : null;
            let status = extractDeploymentStatus(snap);
            if (!status) {
              await deps.browserPage.clickText("Deployments").catch(() => null);
              snap = typeof deps.browserPage.snapshot === "function"
                ? await deps.browserPage.snapshot().catch(() => null) : snap;
              status = extractDeploymentStatus(snap);
            }
            if (status && projectPageVerified(snap, label))
              return { ok: true,
                message: `Opened the ${label} project. Latest deployment status: ${status}.`,
                verification: { verified: true,
                  evidence: `project page verified (${snap.url || label}); deployment status read from page: ${status}` } };
            return { ok: false,
              message: `I opened ${label}, but I could not read the latest deployment status from the project page, so I am not claiming it done.`,
              verification: { verified: false, evidence: "deployment status not found on project page" } };
          }
          const res = clickResult(clickOutcome(clicked), label, plan);
          if (res) return res;
          // Never show the raw page URL; short, natural, honest.
          return fail(`I looked on this page but couldn't find a "${label}" button. Nothing was clicked. Tell me the website name and I'll open it there.`);
        }
        return fail(`Kelik Browser is not available here, so I cannot click the ${label}. Nothing was clicked.`);
      }
      // Nonsense mouse words ("Shift mouse, hack", "Next mouse")
      // must not fake done or click wherever the pointer sits:
      // only a clear click/scroll/drag/move/test/show acts.
      if (!/\b(click|scroll|drag|move|test|show)\b/.test(want))
        return fail("I didn't catch what to do with the mouse. Say \"click subscribe\", \"scroll down\" or \"show mouse\". Nothing was clicked.");
      // Scroll inside Kelik Browser (current page, no reopen).
      const scrollDir = /\bscroll\s+(down|up)\b/.exec(want);
      if (scrollDir && deps.browserPage && typeof deps.browserPage.scroll === "function") {
        if ((await openSiteFirst(plan, openExternal, deps)) === false) return fail(SITE_OPEN_FAILED);
        if (typeof deps.browserPage.ensureOpen === "function")
          await deps.browserPage.ensureOpen().catch((e) => {
            if (e && e.code === "KELIK_BROWSER_PAUSED") throw e;
          });
        const r = await deps.browserPage.scroll(scrollDir[1]).catch(() => null);
        if (r && r.verified)
          return { ok: true, message: `Scrolled ${scrollDir[1]} in Kelik Browser.${chromeFallbackNote(plan)}`,
            verification: { verified: true, evidence: "scrollY changed in Kelik Browser" } };
        return fail(`The page did not scroll ${scrollDir[1]} — it may already be at the end. Nothing else was clicked.`);
      }
      // PC mouse allowed (Zain 2026-12-17).
      const lines = [
        "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class KelikMouse { [DllImport(\"user32.dll\")] public static extern void mouse_event(uint flags, int dx, int dy, uint data, IntPtr extra); [DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x, int y); [DllImport(\"user32.dll\")] public static extern bool GetCursorPos(out KelikPoint p); [DllImport(\"user32.dll\")] public static extern int GetSystemMetrics(int n); } [StructLayout(LayoutKind.Sequential)] public struct KelikPoint { public int X; public int Y; }'",
        // Smooth agent-style glide: ease-out steps from wherever the
        // pointer is now to the target, ~0.45s, so you can watch it move.
        "function Move-KelikMouse([int]$tx, [int]$ty) { $p = New-Object KelikPoint; [KelikMouse]::GetCursorPos([ref]$p) | Out-Null; $sx = $p.X; $sy = $p.Y; $steps = 45; for ($i = 1; $i -le $steps; $i++) { $k = $i / $steps; $e = 1 - [Math]::Pow(1 - $k, 3); $x = [int]($sx + ($tx - $sx) * $e); $y = [int]($sy + ($ty - $sy) * $e); [KelikMouse]::SetCursorPos($x, $y) | Out-Null; Start-Sleep -Milliseconds 24 } }",
      ];
      let message = "Clicked where your mouse pointer is.";
      if (/test (the )?mouse/.test(want)) {
        // One tap proves the mouse: glide to the centre, pause,
        // glide back to exactly where the pointer started.
        lines.push("$start = New-Object KelikPoint; [KelikMouse]::GetCursorPos([ref]$start) | Out-Null");
        lines.push("Move-KelikMouse ([int]([KelikMouse]::GetSystemMetrics(0) * 0.5)) ([int]([KelikMouse]::GetSystemMetrics(1) * 0.5))");
        lines.push("Start-Sleep -Milliseconds 500");
        lines.push("Move-KelikMouse ([int]([KelikMouse]::GetSystemMetrics(0) * 0.85)) ([int]([KelikMouse]::GetSystemMetrics(1) * 0.5))");
        lines.push("Start-Sleep -Milliseconds 400");
        lines.push("Move-KelikMouse $start.X $start.Y");
        const r = await runPowerShell(execFile, lines.join("; "), 15000);
        return r.ok
          ? done("Mouse test done: the pointer glided to the centre, then right, then back.")
          : fail(`Mouse test failed — the pointer did not move.${psDetail(r)}`);
      }
      const place = /(centre|center|middle|top left|top right|bottom left|bottom right)/.exec(want);
      const dragging = /\bdrag\b/.test(want);
      if ((/\bmove\b/.test(want) || dragging) && place) {
        const frac = { centre: [0.5, 0.5], center: [0.5, 0.5], middle: [0.5, 0.5],
          "top left": [0.05, 0.05], "top right": [0.95, 0.05],
          "bottom left": [0.05, 0.95], "bottom right": [0.95, 0.95] }[place[1]];
        if (dragging) lines.push("[KelikMouse]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 120");
        lines.push(`Move-KelikMouse ([int]([KelikMouse]::GetSystemMetrics(0) * ${frac[0]})) ([int]([KelikMouse]::GetSystemMetrics(1) * ${frac[1]}))`);
        if (dragging) {
          lines.push("Start-Sleep -Milliseconds 120; [KelikMouse]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)");
          const r = await runPowerShell(execFile, lines.join("; "), 15000);
          return r.ok ? done(`Dragged to the ${place[1]} of the screen.`) : fail(`Kelik could not drag. Nothing was dragged.${psDetail(r)}`);
        }
        message = `Moved the mouse to the ${place[1]} of the screen.`;
        if (!/click/.test(want)) {
          const r = await runPowerShell(execFile, lines.join("; "), 15000);
          return r.ok ? done(message) : fail(`Kelik could not move the mouse. Nothing was moved.${psDetail(r)}`);
        }
        lines.push("Start-Sleep -Milliseconds 150");
        message = `Moved the mouse to the ${place[1]} and clicked.`;
      }
      if (/scroll (down|up)/.test(want)) {
        const down = /scroll down/.test(want);
        // Agent-style scroll: three small notches instead of one jump.
        for (let i = 0; i < 3; i++) {
          lines.push(`[KelikMouse]::mouse_event(0x0800, 0, 0, ${down ? "4294967176" : "120"}, [IntPtr]::Zero); Start-Sleep -Milliseconds 90`);
        }
        const r = await runPowerShell(execFile, lines.join("; "), 15000);
        return r.ok ? done(down ? "Scrolled down." : "Scrolled up.") : fail(`Kelik could not scroll. Nothing was scrolled.${psDetail(r)}`);
      }
      const clicks = /double click/.test(want) ? 2 : 1;
      const downFlag = /right click/.test(want) ? "0x0008" : "0x0002";
      const upFlag = /right click/.test(want) ? "0x0010" : "0x0004";
      for (let i = 0; i < clicks; i++) {
        lines.push(`[KelikMouse]::mouse_event(${downFlag}, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 70; [KelikMouse]::mouse_event(${upFlag}, 0, 0, 0, [IntPtr]::Zero)`);
        if (clicks === 2 && i === 0) lines.push("Start-Sleep -Milliseconds 110");
      }
      if (clicks === 2 && !place) message = "Double-clicked where your mouse pointer is.";
      if (/right click/.test(want) && !place) message = "Right-clicked where your mouse pointer is.";
      const r = await runPowerShell(execFile, lines.join("; "), 15000);
      return r.ok ? done(message) : fail(`Kelik could not click. Nothing was clicked.${psDetail(r)}`);
    }
    case "open-and-type": {
      // "Open Notepad on my PC and type: Kelik is working"
      // (Zain PC 3.20.72 typed "hello"): the exact requested
      // text wins over any stale/default target, never a
      // default word, and done only after the window text
      // itself shows the exact text.
      const parts = target.split("|");
      const app = (parts[0] || "notepad").trim();
      const exact = extractExactTypeText(plan.request);
      const words = (exact || parts.slice(1).join("|") || "").trim();
      if (/\b(password|card number|cvv|otp|pin)\b/i.test(words)) return fail("Kelik never types passwords or codes. Nothing was typed.");
      if (!words) return fail(`Tell me exactly what to type in ${app}. Nothing was typed.`);
      const opened = await executePlan({ kind: "open-app", target: app, request: `open ${app}` }, { ...deps, outcomeLoop: false });
      // noRetry on every open-and-type failure (Zain PC
      // 3.20.77: eight failed terminal panels for one poem):
      // recovery/self-heal rerunning this plan only respawns
      // the same panel — and a retry after partial typing
      // would type the poem twice. One attempt, one panel,
      // honest message; the user asks again if they want.
      if (!opened.ok) return { ...opened, noRetry: true };
      await new Promise((r) => setTimeout(r, deps.typeDelayMs ?? 900));
      // Focus-verify BEFORE typing (Zain PC 3.20.76 poem in
      // Notepad typed into Kelik): the foreground window must
      // really be the target app, never Kelik itself. If it
      // cannot be verified, type NOTHING — text landing in
      // Kelik's composer submits line by line as tasks.
      const aliases = appAliases(app.toLowerCase());
      let focus = null;
      if (platform === "win32") {
        focus = typeof deps.focusApp === "function"
          ? await deps.focusApp(app, aliases)
          : await pcMouse.ensureAppForeground(pcDepsFor(plan, deps), aliases);
        if (!focus || !focus.ok || !focus.verified && !(focus.verification && focus.verification.verified)) {
          if (focus && (focus.takeover || focus.stopped)) return enrichTakeover(focus, plan, deps);
          const fg = focus && focus.foregroundTitle ? ` (focused window: "${focus.foregroundTitle}")` : "";
          return { ok: false, noRetry: true,
            message: `Opened ${app}, but I could not verify ${app} is the focused window${fg}. Nothing was typed, so it cannot land in Kelik. Click ${app} once and ask again.`,
            verification: { verified: false,
              evidence: (focus && focus.verification && focus.verification.evidence)
                || `foreground window not verified as ${app}; typing refused` } };
        }
      }
      const typed = await executePlan({ kind: "keyboard", target: words, request: plan.request,
        expectForeground: aliases, focusVerified: platform === "win32" },
        { ...deps, outcomeLoop: false });
      if (!typed.ok) return { ok: false, noRetry: true,
        message: `Opened ${app}, but typing failed: ${typed.message}`,
        verification: typed.verification || { verified: false, evidence: "typing step failed; not retried, so no double-typed text" } };
      let windowText = null;
      try {
        windowText = typeof deps.readWindowText === "function"
          ? await deps.readWindowText()
          : await pcMouse.readForegroundText(pcDepsFor(plan, deps));
      } catch { windowText = null; }
      const seen = typeof windowText === "string" ? windowText
        : windowText && typeof windowText.text === "string" ? windowText.text : null;
      const squash = (v) => String(v || "").replace(/\s+/g, " ").trim();
      if (seen !== null && (seen.includes(words) || squash(seen).includes(squash(words)))) {
        const longText = words.includes("\n") || words.length > 80;
        const firstLine = words.split("\n").find((l) => l.trim()) || words;
        return { ok: true,
          message: longText
            ? `Opened ${app} and wrote it there, starting with "${firstLine}".`
            : `Opened ${app} and typed that in: "${words}".`,
          verification: { verified: true,
            evidence: longText
              ? `foreground ${app} focus-verified before typing; window text read back via UIA contains the written text starting "${firstLine}"`
              : `window text read back via UIA contains exact typed text "${words}"` } };
      }
      return { ok: false, noRetry: true,
        message: seen === null
          ? `Opened ${app} and typed, but I could not read the window text back to verify "${words}" landed. Not claiming done.`
          : `Opened ${app}, but the window text does not show "${words}". Not claiming done.`,
        verification: { verified: false,
          evidence: seen === null ? "window text unreadable after typing"
            : `window text read back without exact text: ${squash(seen).slice(0, 120)}` } };
    }
    case "keyboard": {
      if (platform !== "win32") return fail("Typing for you works on Windows for now. Nothing was typed.");
      if (/\b(password|card number|cvv|otp|pin code)\b/i.test(target)) return fail("Kelik never types passwords or codes. Nothing was typed.");
      if (stoppedNow(plan, deps)) return stoppedResultFor(plan, deps);
      const pausedKeys = takeoverPause(plan, deps);
      if (pausedKeys) return pausedKeys;
      const raw = target.replace(/^type\s+/i, "").trim();
      const context = keyContextFor(plan);
      // Keys the plan carries (plan.key / plan.keys) and
      // "press <key>" all pass the ONE input gate first:
      // Enter in a form/message = submit/send, Delete/Ctrl+X/
      // Ctrl+S/Alt+F4 guarded, unknown shortcut/context asks.
      // Every key is gated before ANY key is pressed.
      const KNOWN_KEYS = new Set(["enter", "return", "tab", "escape", "esc",
        "backspace", "delete", "space", "home", "end", "pageup", "pagedown",
        "arrowup", "arrowdown", "arrowleft", "arrowright",
        "ctrl+c", "ctrl+v", "ctrl+a", "ctrl+l", "ctrl+s", "ctrl+x",
        "ctrl+z", "ctrl+f", "ctrl+enter", "alt+tab", "alt+f4", "f2"]);
      const carried = Array.isArray(plan.keys) ? plan.keys
        : plan.key ? [plan.key] : [];
      const press = /^press\s+(.+)$/i.exec(plan.request || "")
        || /^press\s+(.+)$/i.exec(raw);
      let keys = carried.map(normalizeKeyName).filter(Boolean);
      if (!keys.length && press) {
        const candidate = normalizeKeyName(
          press[1].replace(/\s+(in|on|inside|to)\b.*$/i, ""));
        if (KNOWN_KEYS.has(candidate) || candidate.includes("+")
            || /^f([1-9]|1[0-2])$/.test(candidate)) keys = [candidate];
      }
      if (!keys.length && KNOWN_KEYS.has(normalizeKeyName(raw)))
        keys = [normalizeKeyName(raw)];
      if (keys.length) {
        for (const key of keys) {
          const gate = workflow.inputGate({ kind: "key", key, context });
          if (gate.required && !deps.approved)
            return permissionResult(gate,
              `I need your permission before pressing "${key}" — ${gate.reason} No key has been pressed yet.`,
              workflow.approvalCard({ kind: "key",
                category: gate.category, key }).card);
        }
        for (const key of keys) {
          if (stoppedNow(plan, deps)) return stoppedResultFor(plan, deps);
          const pressed = await pcMouse.pressKey(
            pcDepsFor(plan, deps), key, context);
          if (!pressed.ok) return enrichTakeover(pressed, plan, deps);
        }
        return { ok: true,
          message: keys.length === 1 ? `Pressed ${keys[0]}.`
            : `Pressed ${keys.join(", ")}.`,
          verification: { verified: true,
            evidence: `key(s) ${keys.join(", ")} pressed on the real keyboard after input-gate check (context: ${context.kind || "ordinary"})` } };
      }
      if (!raw) return fail("Tell me exactly what to type.");
      // Last gate (Zain PC 3.20.76): typing meant for a named
      // editor app must focus-verify that app first, whatever
      // route produced this plan (brain included). Kelik as
      // foreground = type nothing, never poem lines into the
      // Kelik composer submitting as tasks.
      let expectForeground = Array.isArray(plan.expectForeground) && plan.expectForeground.length
        ? plan.expectForeground : null;
      if (!expectForeground) {
        const named = /\b(notepad|wordpad|microsoft word|word)\b/i.exec(plan.request || "");
        if (named) expectForeground = appAliases(named[1].toLowerCase());
      }
      if (expectForeground && platform === "win32" && !plan.focusVerified) {
        const focus = typeof deps.focusApp === "function"
          ? await deps.focusApp(expectForeground[0], expectForeground)
          : await pcMouse.ensureAppForeground(pcDepsFor(plan, deps), expectForeground);
        if (!focus || !focus.ok || !(focus.verification && focus.verification.verified)) {
          if (focus && (focus.takeover || focus.stopped)) return enrichTakeover(focus, plan, deps);
          const fg = focus && focus.foregroundTitle ? ` (focused window: "${focus.foregroundTitle}")` : "";
          return { ok: false,
            message: `I could not verify ${expectForeground[0]} is the focused window${fg}. Nothing was typed, so it cannot land in Kelik.`,
            verification: { verified: false,
              evidence: (focus && focus.verification && focus.verification.evidence)
                || "foreground app not verified; typing refused" } };
        }
      }
      // Real keyboard, char by char, visible (pc-mouse).
      // Secret text is refused inside typeText too; takeover
      // pauses mid-type and nothing is re-typed as a fallback.
      const typed = await pcMouse.typeText(pcDepsFor(plan, deps), raw,
        { expectForeground });
      if (!typed.ok) return enrichTakeover(typed, plan, deps);
      return { ok: true, message: "Typed it for you.",
        verification: typed.verification };
    }
    case "edit-website": {
      // Repo layout: ../dist/agent; packaged layout: ./kelik/dist/agent.
      let designEditMod = null;
      for (const rel of ["../dist/agent/design-edit-fs.js", "./kelik/dist/agent/design-edit-fs.js"]) {
        try { designEditMod = await import(pathToFileURL(path.join(__dirname, rel)).href); break; } catch {}
      }
      if (!designEditMod) return fail("Kelik could not load its website editor. Nothing was changed.");
      const { applyDesignEditCommand } = designEditMod;
      const r = applyDesignEditCommand(plan.request, { home });
      return r.ok ? done(r.message) : fail(r.message);
    }
    default:
      return fail("Kelik does not know how to run that yet. Nothing was done.");
  }
  } catch (error) {
    if (error && error.code === "KELIK_BROWSER_PAUSED") return fail(error.message);
    return fail(`That did not work (${String((error && error.message) || error)}). Nothing was faked as done.`);
  }
}

/**
 * Phase 3 verify layer (Zain 2026-12-15 "karo 123"): every
 * done()/claim path above returns through here. When an
 * observable snapshot is available (Kelik Browser page, files,
 * foreground window via deps.actionSnapshot) the claim is checked
 * with runVerified/verifyAction from dist/agent/action-verify.js
 * and downgraded to an honest "couldn't confirm" if nothing
 * changed. Safe open/search kinds retry once. Without an
 * observable snapshot, command-exit/open evidence is recorded in
 * result.verification and the message is still cleaned — never
 * internal model/provider wording to the user.
 */
let verifyModPromise = null;
function loadVerify() {
  if (!verifyModPromise) {
    verifyModPromise = (async () => {
      for (const rel of ["../dist/agent/action-verify.js", "./kelik/dist/agent/action-verify.js"]) {
        try { return await import(pathToFileURL(path.join(__dirname, rel)).href); } catch {}
      }
      return null;
    })();
  }
  return verifyModPromise;
}
// Natural reply style (Zain: "commands ki tarah bat na kary"):
// executor messages are the factual core, spoken like a person.
let replyModPromise = null;
function loadReplyStyle() {
  if (!replyModPromise) {
    replyModPromise = (async () => {
      for (const rel of ["../dist/agent/reply-style.js", "./kelik/dist/agent/reply-style.js"]) {
        try { return await import(pathToFileURL(path.join(__dirname, rel)).href); } catch {}
      }
      return null;
    })();
  }
  return replyModPromise;
}
async function naturalMessage(plan, result) {
  const cleaned = cleanUserMessage(result.message);
  try {
    const mod = await loadReplyStyle();
    if (mod && typeof mod.naturalReply === "function")
      return mod.naturalReply(String(plan.request || ""), Boolean(result.ok), cleaned, plan.kind || "");
  } catch {}
  return cleaned;
}
function expectationFor(plan) {
  const target = cleanTarget(plan);
  switch (plan.kind) {
    case "mouse": return /test (the )?mouse|mouse test|show (the )?mouse/i.test(`${plan.request} ${target}`)
      ? { kind: "mouse-test", target: "mouse test" } : { kind: "click", target: target || "that" };
    case "search-web": case "windows-search": return { kind: "search", target: cleanQuery(target) || target };
    case "write-file": case "create-website": case "read-file":
      // Create-website target is the whole brief prompt; the
      // verify label must stay short or the failure reply reads
      // the entire prompt back as the task name (Zain PC
      // 2026-12-17 gym website prompt).
      return { kind: "create", target: plan.kind === "create-website" ? "website" : target, artifact: plan.kind === "create-website" ? "index.html" : path.basename(target || "kelik-note.txt") };
    case "open-browser": case "open-website": case "open-app": case "play-song": case "publish": case "gmail-compose": case "register-account":
      return { kind: "open", target: plan.kind === "play-song"
        ? ((stepBrowser.playSiteFromRequest(plan.request || "") || {}).key || "youtube") : target };
    default: return { kind: "generic", target: target || plan.kind };
  }
}
async function actionSnapshot(plan, deps) {
  if (typeof deps.actionSnapshot === "function") {
    try { const s = await deps.actionSnapshot(); if (s) return s; } catch {}
  }
  const snap = {};
  let observable = false;
  if (deps.browserPage && typeof deps.browserPage.snapshot === "function") {
    try { const b = await deps.browserPage.snapshot(); if (b) { Object.assign(snap, b); observable = true; } } catch {}
  }
  if (["write-file", "create-website", "delete-file", "read-file"].includes(plan.kind)) {
    const fs = deps.fs || fsDefault; const home = deps.home || os.homedir();
    const artifacts = [];
    const walk = (dir, depth) => {
      if (depth < 0) return;
      try { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isFile()) artifacts.push(full); else if (e.isDirectory()) walk(full, depth - 1);
      } } catch {}
    };
    walk(path.join(home, "Documents"), 3);
    snap.artifacts = artifacts; snap.domFingerprint = artifacts.join("|"); observable = true;
  }
  return observable ? snap : null;
}
async function executePlanGuarded(plan, deps = {}) {
  // Parallel tasks: this plan's own signal; cancelled tasks
  // (Stop/timeout) never act again. Other tasks untouched.
  const task = plan.__task || deps.task || null;
  if (task) deps = { ...deps, task, signal: deps.signal || task.signal };
  // Per-task Stop (signal / task.cancelled / host
  // isStopped(clientTaskId)): this task never acts again,
  // other parallel tasks are untouched.
  if (stoppedNow(plan, deps)) return stoppedResultFor(plan, deps);
  // Scope lock: honest next-update reply, no snapshot, no retry.
  const scopeBlocked = pcScopeBlockedReply(plan, deps.platform || process.platform);
  if (scopeBlocked) {
    return { ok: false, message: scopeBlocked,
      verification: { verified: false, evidence: "scope lock 3.20.51: PC-app/file/shell command not run", attempts: 0 } };
  }
  // Code guardrails (Zain): harness, not prompt/model, decides.
  // Pay/delete/send/install/download/upload/submit and guarded
  // clicks are blocked without the user's one-time approval for
  // that exact action; page-sourced instructions never run them;
  // sensitive fields are never typed. Gmail/Facebook compose
  // keep their draft gate at the Send/Post moment inside.
  const actionLog = deps.actionLog === false ? null
    : (deps.actionLog || guardrails.createActionLog({
        file: path.join(deps.home || os.homedir(), ".kelik", "action-log.jsonl") }));
  // Hard limits from the expert workflow: max tries/step is
  // enforced in workflow.runStep/error-recovery; here the
  // task time budget (150s, games 600s) bounds nested steps.
  // The budget travels in deps so recursive plans share it;
  // on limit: stop and report, never background-retry.
  if (!deps.budget && deps.budget !== false) {
    deps = { ...deps, budget: guardrails.createBudget({
      // Reels watch runs until the user's Stop by design —
      // no task-time budget cuts it off mid-feed.
      maxMs: /^reels-watch\b/.test(String(plan.target || ""))
          || reelsWatch.isReelsWatchRequest(plan.request)
        ? Infinity
        : String(plan.kind || "").startsWith("play-game")
        ? workflow.HARD_LIMITS.gameTimeoutMs
        : workflow.HARD_LIMITS.taskTimeoutMs }) };
  }
  if (deps.budget) {
    const b = deps.budget.step();
    if (!b.ok) { if (actionLog) actionLog.log(plan, { ok: false, reason: b.reason });
      return { ok: false, budgetExceeded: true, message: b.message,
        verification: { verified: false, evidence: `budget ${b.reason}; hard limits maxTriesPerStep=${workflow.HARD_LIMITS.maxTriesPerStep}, onLimit=${workflow.HARD_LIMITS.onLimit}`, attempts: 0 } }; }
  }
  const draftGated = ["gmail-compose", "facebook-post"].includes(plan.kind)
    && String(plan.source || "user").toLowerCase() === "user";
  // "start chrome" dressed as a command is just opening a known
  // app (executor reroutes it, no shell output) — not a guarded
  // arbitrary command. Unknown/real commands still need approval.
  const appLaunchGated = plan.kind === "run-command"
    && String(plan.source || "user").toLowerCase() === "user"
    && /^(?:start|start-process|open|launch)\s+(?:""\s+|''\s+)?(?:google\s+)?(chrome|notepad|calculator|paint|mspaint|word|winword|excel|powerpoint|powerpnt|edge|msedge|firefox|spotify|whatsapp|settings)(?:\.exe)?$/i
      .test(String(plan.target || "").trim().replace(/^(run|execute)\s+(the\s+)?(command\s+)?/i, ""));
  // Host permission flow: deps.approved (permission card yes
  // in the host) counts as exact approval for the workflow
  // gates inside (terminal/element/key). It never bypasses a
  // hard block — payment and sensitive-field typing stay
  // blocked, and page-sourced guarded work stays blocked.
  // A model-supplied plan.approved is never read.
  const hostApproved = Boolean(deps.approved)
    && String(plan.source || "user").toLowerCase() === "user"
    && ["run-command", "pc-terminal", "keyboard", "mouse",
        "close-app", "open-app", "open-and-type"].includes(plan.kind)
    && guardrails.classifyAction(
        { kind: plan.kind, target: plan.target,
          label: plan.label || plan.target, request: plan.request,
          source: plan.source, field: plan.field }).level !== "block"
    && guardrails.classifyAction(
        { kind: plan.kind, target: plan.target,
          label: plan.label || plan.target, request: plan.request,
          source: plan.source, field: plan.field }).level !== "user-step";
  // Read-only terminal queries need NO approval (Zain
  // decision): the workflow commandGate allow-list decides,
  // so netsh/Get-PSDrive/Get-CimInstance-class commands are
  // not stopped by the broader guardrails command category.
  // dxdiag/netsh forms reroute inside to the GPU/Wi-Fi fact
  // queries, also approval-free. Everything else terminal
  // stays gated here AND at the inner commandGate.
  const runCommandText = plan.kind === "run-command"
    ? String(plan.target || "").trim()
        .replace(/^(run|execute)\s+(the\s+)?(command\s+)?/i, "").trim() : "";
  const readOnlyCommand = Boolean(runCommandText)
    && String(plan.source || "user").toLowerCase() === "user"
    && (workflow.commandGate(runCommandText).required === false
      || /^dxdiag(\.exe)?$/i.test(runCommandText)
      || /^netsh(\.exe)?\s+wlan\s+show\s+interfaces$/i.test(runCommandText));
  if (!draftGated && !appLaunchGated && !hostApproved && !readOnlyCommand) {
    const gate = await guardrails.guardAction(
      { kind: plan.kind, target: plan.target, label: plan.label || plan.target,
        request: plan.request, source: plan.source, field: plan.field,
        submit: plan.submit, url: plan.url, amount: plan.amount,
        recipient: plan.recipient, file: plan.file, body: plan.body,
        message: plan.message, text: plan.text, subject: plan.subject },
      { approvalToken: deps.approvalToken || plan.__approvalToken,
        askApproval: deps.askApproval });
    if (!gate.allowed) {
      if (actionLog) actionLog.log(plan, { allowed: false, reason: gate.category });
      return { ok: false, blocked: true, needsPermission: Boolean(gate.needsPermission),
        askUser: true, guardCategory: gate.category, message: gate.message,
        verification: { verified: false, evidence: `guardrail ${gate.category} blocked before execution`, attempts: 0 } };
    }
    // Exact-action approval just obtained (token consumed or
    // approval dialog yes): the workflow gates inside
    // (command/element/key) count it via deps.approved, so
    // the user is never asked twice for the same action.
    if (gate.approvedOnce) deps = { ...deps, approved: true };
  }
  const expect = expectationFor(plan);
  const before = await actionSnapshot(plan, deps);
  let result = null;
  const attempt = async () => {
    let inner = executePlanInner(plan, deps);
    // Host isStopped(clientTaskId) races the attempt too, not
    // only the AbortSignal: Stop wins immediately for THIS
    // task; pc-mouse scripts are killed by their own poll.
    if (typeof deps.isStopped === "function") {
      inner = Promise.race([inner, new Promise((resolve) => {
        const poll = setInterval(() => {
          if (stoppedNow(plan, deps)) {
            clearInterval(poll);
            resolve({ ok: false, cancelled: true, stopped: true,
              clientTaskId: deps.clientTaskId || plan.clientTaskId || undefined,
              message: "Stopped right away." });
          }
        }, 100);
        inner.then(() => clearInterval(poll), () => clearInterval(poll));
      })]);
    }
    const raced = await guardrails.raceStop(
      inner, deps.signal || (task && task.signal));
    result = raced && raced.cancelled
      ? { ok: false, cancelled: true, stopped: true,
          clientTaskId: deps.clientTaskId || plan.clientTaskId || undefined,
          message: raced.message || "Stopped right away." }
      : raced;
    if (actionLog) actionLog.log(plan, result || {});
  };
  const verify = await loadVerify();
  if (before && verify && typeof verify.runVerified === "function") {
    // Snapshot function must return the pre-action snapshot first,
    // then fresh ones; runVerified calls it before attempt.
    let first = true;
    const snapshot = async () => {
      if (first) { first = false; return before; }
      if (["open-browser", "open-website", "open-app", "play-song", "search-web", "gmail-compose", "register-account"].includes(plan.kind))
        await new Promise((r) => setTimeout(r, deps.verifyDelayMs ?? 700));
      return (await actionSnapshot(plan, deps)) || {};
    };
    const checked = await verify.runVerified({
      expect, snapshot, attempt,
      // NEVER retry an open/search/song attempt: the first
      // attempt may already have launched Chrome/the browser
      // even when the snapshot cannot confirm it, and retrying
      // was a second launch per command (Zain live bug:
      // Chrome opening unlimited times). One command, one open.
      retry: undefined,
      log: typeof deps.verifyLog === "function" ? deps.verifyLog : undefined,
    });
    // Only kinds with a reliable observable enforce the downgrade;
    // physical mouse/keyboard/close have no dependable snapshot
    // here, so their verification is recorded, not faked either way.
    const enforce = ["open-browser", "open-website", "search-web", "play-song", "publish", "gmail-compose", "register-account",
      "write-file", "create-website", "read-file", "delete-file", "open-app"].includes(plan.kind)
      || (plan.kind === "mouse" && deps.browserPage && /click|test (the )?mouse|show (the )?mouse/i.test(String(plan.request || "")));
    if (result && result.ok && !checked.verified && enforce
      && !(result.verification && result.verification.verified)) {
      return { ok: false, message: await naturalMessage(plan, { ok: false, message: checked.userMessage }),
        verification: { verified: false, evidence: checked.evidence, attempts: checked.attempts } };
    }
    return { ...result, message: await naturalMessage(plan, result),
      verification: { verified: Boolean(result && result.ok && (checked.verified || (result.verification && result.verification.verified))),
        evidence: (result.verification && result.verification.evidence) || checked.evidence, attempts: checked.attempts } };
  }
  await attempt();
  return { ...result, message: await naturalMessage(plan, result),
    verification: { verified: Boolean(result.ok && (!result.verification || result.verification.verified)),
      evidence: (result.verification && result.verification.evidence)
        || (result.ok ? "execution evidence (no observable snapshot available)" : "execution failed"), attempts: 1 } };
}


/** Phases 1-4 additive wiring: task record + audit, agent contract,
 * planner decomposition, common verification criteria. Existing
 * features untouched: secret words, pill, skills, Research,
 * read-only terminal, learning all run exactly as before inside
 * executePlanGuarded. Record failure never blocks the task. */
let sharedTaskStore = null;
/** P0 audit item 4 (2026-12-18): the outcome planner's
 * unknown-app UI learning needs obs.buttons, but observe()
 * never supplied them outside tests. Normalise clickable
 * controls from every real source — browser snapshot
 * elements, a result's own buttons/elements, and (desktop
 * steps on Windows) UIA window controls — into
 * [{label, role, source}] for chooseNextStep. Labels only:
 * never element values, never password/text fields (typing
 * targets are not buttons), disabled/offscreen dropped,
 * deduped, capped. Guarded labels (Send/Delete/Pay) stay
 * visible as observation; clicking one still goes through
 * guardrails + the pc-mouse element gate for exact approval. */
const OBS_BUTTON_CAP = 60;
function normalizeObsButtons(list, source, out, seen) {
  for (const el of Array.isArray(list) ? list : []) {
    if (out.length >= OBS_BUTTON_CAP) return;
    const isObj = el && typeof el === "object";
    const label = String(isObj
      ? (el.label || el.name || el.text || el.title || "")
      : (el || "")).replace(/\s+/g, " ").trim().slice(0, 80);
    if (label.length < 2) continue;
    if (isObj) {
      const role = String(el.role || el.controlType || "").toLowerCase();
      const tag = String(el.tag || "").toLowerCase();
      const type = String(el.type || "").toLowerCase();
      if (type === "password" || role === "textbox" || role === "searchbox") continue;
      if (["input", "textarea", "select"].includes(tag)
        && !["button", "submit", "checkbox", "radio"].includes(type)) continue;
      const st = el.state;
      if (el.disabled === true || el.enabled === false || el.isEnabled === false
        || el.offscreen === true || el.isOffscreen === true
        || (st && typeof st === "object" && st.disabled === true)
        || (typeof st === "string" && /\bdisabled\b/i.test(st))) continue;
    }
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const role = isObj ? String(el.role || el.controlType || "").toLowerCase() : "";
    out.push({ label, ...(role ? { role } : {}),
      source: (isObj && el.source) || source });
  }
}
function buttonsFromObservation(snap, result) {
  const out = [], seen = new Set();
  normalizeObsButtons(snap && snap.buttons, "browser", out, seen);
  normalizeObsButtons(snap && snap.elements, "browser", out, seen);
  normalizeObsButtons(result && result.buttons, "result", out, seen);
  normalizeObsButtons(result && result.elements, "result", out, seen);
  normalizeObsButtons(result && result.snapshot && result.snapshot.buttons, "result", out, seen);
  normalizeObsButtons(result && result.snapshot && result.snapshot.elements, "result", out, seen);
  return out;
}
/** UIA: named, enabled, on-screen clickable controls of the
 * foreground window (the app just opened/clicked). Read-only.
 * Names travel base64 so pipes/newlines in a label survive. */
function uiaControlsScript() {
  return [
    "Add-Type -AssemblyName UIAutomationClient; Add-Type -AssemblyName UIAutomationTypes",
    "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class KelikFgWin { [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); }'",
    "$win = $null; try { $win = [System.Windows.Automation.AutomationElement]::FromHandle([KelikFgWin]::GetForegroundWindow()) } catch {}",
    "if (-not $win) { Write-Output 'KELIK_CONTROLS_NONE'; exit 0 }",
    "$want = @('ControlType.Button','ControlType.MenuItem','ControlType.TabItem','ControlType.Hyperlink','ControlType.ListItem','ControlType.CheckBox','ControlType.RadioButton','ControlType.SplitButton')",
    "$count = 0; $els = @(); try { $els = $win.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition) } catch {}",
    `foreach ($el in $els) { if ($count -ge ${OBS_BUTTON_CAP}) { break }; try { $ct = $el.Current.ControlType.ProgrammaticName; if ($want -notcontains $ct) { continue }; $n = [string]$el.Current.Name; if (-not $n -or -not $n.Trim()) { continue }; if (-not $el.Current.IsEnabled -or $el.Current.IsOffscreen) { continue }; $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($n.Trim())); Write-Output ('KELIK_CONTROL|' + $b64 + '|' + $ct.Replace('ControlType.','')); $count++ } catch {} }`,
    "if ($count -eq 0) { Write-Output 'KELIK_CONTROLS_NONE' }",
  ].join("; ");
}
function parseUiaControls(stdout) {
  const raw = [];
  for (const line of String(stdout || "").split(/\r?\n/)) {
    const m = /^KELIK_CONTROL\|([A-Za-z0-9+/=]+)\|([A-Za-z]+)$/.exec(line.trim());
    if (!m) continue;
    try {
      raw.push({ label: Buffer.from(m[1], "base64").toString("utf8"),
        role: m[2].toLowerCase(), source: "uia" });
    } catch {}
  }
  const out = [], seen = new Set();
  normalizeObsButtons(raw, "uia", out, seen);
  return out;
}
/** UIA buttons only when the browser gave none and the step
 * just acted on a desktop app — a web step must not read
 * whatever window happens to be foreground. A host seam
 * (deps.uiaControls / deps.windowControls, or a future
 * pcMouse.listWindowControls) wins over the built-in read. */
async function uiaWindowButtons(stepPlan, deps = {}) {
  const seam = typeof deps.uiaControls === "function" ? deps.uiaControls
    : typeof deps.windowControls === "function" ? deps.windowControls : null;
  if (seam) {
    const raw = await seam(stepPlan).catch(() => null);
    const out = [], seen = new Set();
    normalizeObsButtons(raw, "uia", out, seen);
    return out;
  }
  if (deps.uiaControls === false || deps.pcMouse === false) return [];
  if ((deps.platform || process.platform) !== "win32") return [];
  if (!["open-app", "mouse", "keyboard", "close-app"].includes(stepPlan && stepPlan.kind)) return [];
  if (stoppedNow(stepPlan, deps)) return [];
  if (typeof pcMouse.listWindowControls === "function") {
    const raw = await pcMouse.listWindowControls(pcDepsFor(stepPlan, deps)).catch(() => null);
    const out = [], seen = new Set();
    normalizeObsButtons(raw, "uia", out, seen);
    return out;
  }
  const r = await runPowerShell(deps.execFile || defaultExecFile,
    uiaControlsScript(), deps.uiaTimeoutMs || 5000);
  // Partial stdout on timeout still names real controls.
  return parseUiaControls(r && r.stdout);
}
/** Outcome trail -> recovery checkpoint (audit P1 item 6),
 * existing store API only. Same default file error-recovery
 * reads, so resume sees finished steps and never repeats
 * them. deps.checkpointStore / checkpointFile / home inject
 * the store; deps.checkpoint === false disables. */
function outcomeCheckpointStore(deps = {}) {
  if (deps.checkpoint === false || deps.outcomeCheckpoint === false) return null;
  if (deps.checkpointStore) return deps.checkpointStore;
  try {
    if (deps.checkpointFile !== undefined)
      return recoveryCheckpoint.createStore({ file: deps.checkpointFile });
    if (deps.home)
      return recoveryCheckpoint.createStore({
        file: path.join(deps.home, ".kelik", "recovery-checkpoints.json") });
    return recoveryCheckpoint.createStore({});
  } catch { return null; }
}

/** Outcome loop (Zain: pichly step sy aagy kya karna hai guess
 * nahi kar pata): multi-step goals execute one step, OBSERVE
 * the real state, infer the next step from goal+observation,
 * verify, and continue until the outcome is verified, blocked,
 * needs the user, or the step budget ends. Single-step goals
 * run exactly as before. Guardrails/Stop apply to every step
 * because each step goes through executePlanGuarded. */
async function executeWithOutcome(plan, deps = {}) {
  const goal = plan.request || plan.target || "";
  const analysis = outcomePlanner.analyzeGoal(goal);
  const SELF_CONTAINED = new Set(["pc-terminal","open-and-type","windows-search","terminal","file","assistant","website","research","skills","library","robot","game","reminder"]);
  // The reels watch loop is self-contained and runs until
  // Stop — the outcome loop must never re-plan/repeat it.
  if (/^reels-watch\b/.test(String(plan.target || ""))
    || reelsWatch.isReelsWatchRequest(plan.request))
    return executePlanGuarded(plan, deps);
  if (deps.outcomeLoop === false || !analysis.multiStep || SELF_CONTAINED.has(plan.kind)) return executePlanGuarded(plan, deps);
  // Persist each finished step as it completes (crash-safe:
  // a restart mid-goal resumes after them, never repeats).
  // completedSteps/findings are redacted here too — the store
  // redacts request/target/findings but not completedSteps.
  const store = outcomeCheckpointStore(deps);
  const trail = [];
  let checkpointSaved = false;
  const persistStep = (step, result, threw) => {
    trail.push({ kind: step.kind, target: step.target || "",
      ok: Boolean(result && result.ok), threw: Boolean(threw) });
    if (!store) return;
    try {
      const redact = typeof recoveryCheckpoint.redact === "function"
        ? recoveryCheckpoint.redact : (s) => String(s || "");
      store.save(goal, plan, {
        completedSteps: trail.filter((t) => t.ok)
          .map((t) => redact(`${t.kind}:${t.target}`)),
        findings: [`outcome-loop step ${trail.length}: `
          + `${redact(`${step.kind}:${step.target || ""}`)} `
          + (threw ? "threw" : result && result.ok ? "ok" : "not ok")],
      });
      checkpointSaved = true;
    } catch {}
  };
  const result = await outcomePlanner.runOutcomeLoop({
    goal, initialPlan: plan, maxSteps: deps.outcomeMaxSteps || 6,
    isStopped: () => stoppedNow(plan, deps),
    execute: async (step) => {
      try {
        const r = await executePlanGuarded({ ...step, request: goal, source: plan.source || "user",
          destination: plan.destination, clientTaskId: plan.clientTaskId, __task: plan.__task }, deps);
        persistStep(step, r, false);
        return r;
      } catch (e) { persistStep(step, null, true); throw e; }
    },
    observe: async (result, stepPlan) => {
      let snap = null;
      if (deps.browserPage && typeof deps.browserPage.snapshot === "function")
        snap = await deps.browserPage.snapshot().catch(() => null);
      // P0 item 4: real controls reach the planner — browser
      // snapshot elements first, UIA window controls when the
      // step acted on a desktop app and no DOM buttons exist.
      const buttons = buttonsFromObservation(snap, result);
      if (!buttons.length) {
        try { buttons.push(...await uiaWindowButtons(stepPlan || plan, deps)); }
        catch {}
      }
      return { ok: Boolean(result && result.ok),
        verified: Boolean(result && result.verification && result.verification.verified),
        message: result && result.message,
        evidence: result && result.verification && result.verification.evidence,
        url: (snap && snap.url) || (result && result.url),
        title: (snap && snap.title) || (result && result.title),
        text: (snap && (snap.text || snap.visibleText)) || (result && result.text),
        buttons,
        partial: Boolean(result && result.partial),
        needsPermission: Boolean(result && result.needsPermission),
        blocked: Boolean(result && result.blocked),
        stopped: Boolean(result && result.stopped),
        answer: result && result.answer,
        // Structured evidence passthrough (batch 3.20.81): the
        // outcome planner's typed criteria need the real fields
        // (file/qa/created/filledFields/...), not result prose.
        file: result && result.file, qa: result && result.qa,
        created: result && result.created,
        typedText: result && result.typedText,
        fieldValue: result && result.fieldValue,
        filledFields: result && result.filledFields,
        clicked: result && result.clicked,
        screenChanged: result && result.screenChanged,
        exported: result && result.exported,
        effectsApplied: result && result.effectsApplied,
        previewVerified: result && result.previewVerified,
        app: (snap && snap.app) || (result && result.app),
        windowTitle: (snap && snap.windowTitle) || (result && result.windowTitle),
        sent: result && result.sent,
        confirmation: result && result.confirmation,
        sources: result && result.sources,
        deploymentStatus: result && result.deploymentStatus,
        project: result && result.project,
        currentTime: result && result.currentTime,
        // Snapshot video state is the typed playback evidence;
        // without it a verified play step never reads as playing.
        playing: result && result.playing !== undefined ? result.playing
          : snap && snap.video ? !snap.video.paused : undefined,
        paused: snap && snap.video ? Boolean(snap.video.paused) : undefined };
    },
  });
  // Goal verified complete: the checkpoint has served its
  // purpose — clear it so the same request later starts
  // fresh instead of "resuming" finished steps. Any other
  // exit (partial/blocked/ask/stopped) keeps it for resume.
  if (store && result && result.outcomeComplete) {
    try {
      store.clear(goal, plan);
      return { ...result, checkpointSaved: false, checkpointCleared: true };
    } catch {}
  }
  return { ...result, checkpointSaved };
}
async function executePlan(plan, deps = {}) {
  if (deps.taskRecord === false) return executeWithOutcome(plan, deps);
  let store = deps.taskStore || null, record = null;
  try {
    if (!store) {
      if (!sharedTaskStore) sharedTaskStore = taskRecord.createTaskStore({
        file: path.join(deps.home || os.homedir(), ".kelik", "task-records.json") });
      store = sharedTaskStore;
    }
    const agent = agentContract.agentForKind(plan.kind);
    const subtasks = planner.decompose(plan.request || plan.target || "");
    record = store.create({ request: plan.request || plan.target || "", kind: plan.kind,
      agent, parentId: deps.__parentRecord ? deps.__parentRecord.id : null,
      plan: { kind: plan.kind, target: plan.target },
      completionCriteria: verifyInterface.criteriaFor(plan) });
    store.audit(record, "planned", { subtasks: subtasks.map((x) => x.clause), agent });
    const contractCheck = agentContract.validateRequest(
      { kind: plan.kind, agent, request: plan.request, target: plan.target, source: plan.source });
    store.audit(record, "contract", { ok: contractCheck.ok, errors: contractCheck.errors });
    store.advance(record, "EXECUTING");
  } catch { record = null; }
  const result = await executeWithOutcome(plan,
    record ? { ...deps, __parentRecord: record, taskStore: store } : deps);
  if (record && store) {
    try {
      store.audit(record, "execution", { ok: Boolean(result && result.ok), kind: plan.kind });
      if (result && result.needsPermission) store.permission(record, { kind: plan.kind, needsPermission: true });
      store.advance(record, "VERIFYING");
      const verified = Boolean(result && result.ok && result.verification && result.verification.verified);
      store.evidence(record, { verified, evidence: result && result.verification && result.verification.evidence });
      const final = result && result.stopped ? "STOPPED"
        : result && result.needsPermission ? "NEEDS_USER_ACTION"
        : result && result.blocked ? "BLOCKED"
        : verified ? "COMPLETED"
        : result && result.ok ? "PARTIAL" : "FAILED";
      if (final === "COMPLETED" || final === "PARTIAL" || final === "FAILED") store.transition(record, final);
      else { try { store.transition(record, final); } catch { store.audit(record, "final", { final }); } }
      result.taskId = record.id;
      result.taskState = record.state;
    } catch {}
  }
  return result;
}

module.exports = { executePlan, executePlanGuarded, executeWithOutcome, buttonsFromObservation, parseUiaControls, uiaControlsScript, uiaWindowButtons, taskRecord, agentContract, verifyInterface, planner, outcomePlanner, extractExactTypeText, findFile, APPS, CLOSE_NAMES, psEncoded, cleanQuery, combinedPlayQuery, combinedActionPlan, wantsDeploymentStatus, extractDeploymentStatus, projectPageVerified, wantsLatestRelease, extractReleaseInfo, repoPageVerified, releasePageVerified, namedSiteFromRequest, clickOutcome, cleanCommandOutput, appLaunchFromCommand, chromeFallbackNote, pcScopeBlockedReply, nextUpdateReply, kelikBrowserAdapter, containedWebsitePath, sameSiteHost, openSiteFirst, stoppedNow, pcDepsFor, keyContextFor, appAliases, workflow, pcMouse, reelsWatch };
