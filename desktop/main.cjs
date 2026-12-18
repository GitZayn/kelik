"use strict";
/**
 * Kelik desktop app (3.20.30).
 *
 * One window, named Kelik, showing the Kelik Voice interface:
 * tap the microphone, speak English, Kelik answers out loud and
 * asks permission (Allow once / Deny, once only)
 * before using your PC. The interface and session logic are the
 * same modules `kelik voice-app` serves — loaded from the Kelik
 * build (dist/agent/voice-interface.js), never copied here, so
 * the desktop app and the CLI cannot drift.
 *
 * Safety shape:
 * - The page is served on 127.0.0.1 only, on a free port.
 * - Microphone permission is granted only to that local page;
 *   every other permission request is denied.
 * - The renderer has no Node access (context isolation, sandbox).
 * - An approved PC action is handed back as a plan for the host.
 *   This app never pretends a PC action ran.
 * - Nothing is sent to any Kelik server. Your voice session,
 *   permissions and data stay on your computer.
 */
const { app, BrowserWindow, screen, WebContentsView, ipcMain, Menu, Notification, Tray, desktopCapturer, dialog, globalShortcut, nativeImage, nativeTheme, net, safeStorage, session, shell } = require("electron");
const { execFile } = require("node:child_process");
const { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, copyFileSync, statSync } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createKelikDesktopServer, listenLocal } = require("./server.cjs");
const { createAutoUpdater } = require("./auto-update.cjs");
const { executePlan } = require("./execute.cjs");
const { cleanUserAgent } = require("./browser-ua.cjs");
const { createAgentHost } = require("./agent-host.cjs");
const { createBrowserControl, PAUSED_MESSAGE } = require("./browser-control.cjs");
const { createOverlay } = require("./overlay.cjs");
const { createTaskManager } = require("./task-manager.cjs");
const { createPcSession } = require("./pc-session.cjs");
const { createExtensionBridge } = require("./extension-bridge.cjs");
const googleRouting = require("./google-routing.cjs");
const { createErrorLog, cleanUserError } = require("./error-log.cjs");
const { createTaskLog } = require("./task-log.cjs");
const { buildClickScript, buildVideoClickScript, buildCursorTestScript, buildGenericClickScript, buildCursorOverlayScript, buildTypeInSearchScript, buildSnapshotScript, buildClickByIdScript, buildTypeByIdScript, mergeSnapshots, buildScrollScript } = require("./click-finder.cjs");
const { buildFillFormScript } = require("./form-filler.cjs");
const { buildSecurePasswordScript, secureCards } = require("./secure-password.cjs");
const stepBrowser = require("./step-browser.cjs");
const game2048 = require("./game-2048.cjs");
const gameWords = require("./game-words.cjs");
const wordAdapter = require("./game-words-adapter.cjs");
const skydive = require("./skydive.cjs");
// Vision reader for canvas games, set at startup once the
// image module + settings exist: (pngBuffer, w, h, question?) -> text.
let wordGameVisionReader = null;
// 2048 canvas board centre (CSS px) from the last vision read,
// clicked once to focus the game before arrow keys.
let game2048BoardCenter = null;
let game2048Focused = false;
const { buildCaptchaScript } = require("./captcha.cjs");

const APP_NAME = "Kelik";
app.setName(APP_NAME);

// Error log file (userData/kelik-errors.log): internal
// errors go here, redacted; users see a clean message only.
let errorLog = null;
function getErrorLog() {
  if (!errorLog) {
    try { errorLog = createErrorLog(path.join(app.getPath("userData"), "kelik-errors.log"), kelikVersion()); }
    catch { errorLog = { log: () => null }; }
  }
  return errorLog;
}
// Task outcome/step log (userData/kelik-tasks.log): every
// browser task's ok/fail + step reasons, redacted. Local
// always; central copy only with sharing consent + login
// (flushed from noteCommand/onError where the token lives).
let taskLog = null;
const pendingTaskEvents = [];
function getTaskLog() {
  if (!taskLog) {
    try { taskLog = createTaskLog(path.join(app.getPath("userData"), "kelik-tasks.log"), kelikVersion()); }
    catch { taskLog = { log: () => null }; }
  }
  return taskLog;
}
function recordTaskOutcome(plan, result, surface, narratedSteps, startedAt) {
  try {
    const event = getTaskLog().log({
      kind: (plan && plan.kind) || "unknown",
      surface,
      target: plan && (plan.target || plan.url || ""),
      result: result || { ok: false, message: "no result" },
      narratedSteps,
      durationMs: Date.now() - startedAt,
    });
    if (event) {
      pendingTaskEvents.push(event);
      if (pendingTaskEvents.length > 50) pendingTaskEvents.splice(0, pendingTaskEvents.length - 50);
    }
  } catch { /* logging must never break Kelik */ }
  return result;
}
process.on("uncaughtException", (e) => { getErrorLog().log("desktop", "uncaught_exception", e); });
process.on("unhandledRejection", (e) => { getErrorLog().log("desktop", "unhandled_rejection", e); });

let mainWindow = null;
let browserWindow = null;
let browserGuest = null;
let pendingBrowserTarget = "";
let browserPanel = null;
let browserPanelWidth = 0.65; // fraction of main window width
let tray = null;
let server = null;
let localUrl = null;
// Chrome extension bridge: paired extension in the user's own
// Chrome (127.0.0.1 only). Started with the app; browser plans
// route there when connected, else Kelik Browser as before.
let extensionBridge = null;
/** Extension folder: shipped in installer (extraResources),
 * copied to a STABLE userData path on every start so Chrome's
 * Load-unpacked folder always gets the new version; user only
 * presses Reload in chrome://extensions once. Before this the
 * extension was not in the installer at all — Chrome kept an
 * old folder forever and the cursor never arrived. */
function syncExtensionFolder() {
  const dest = path.join(app.getPath("userData"), "kelik-extension");
  try {
    // Installer layout: extraResources ships ../extension as
    // resources/kelik-extension (manifest.json inside it). The
    // Load-unpacked folder is that kelik-extension folder — never
    // the parent resources folder, which has no manifest.
    const src = [path.join(process.resourcesPath || "", "kelik-extension"),
      path.join(__dirname, "..", "extension")].find((d) => existsSync(path.join(d, "manifest.json")));
    if (!src) return existsSync(path.join(dest, "manifest.json")) ? dest : "";
    const copy = (from, to) => {
      mkdirSync(to, { recursive: true });
      for (const name of readdirSync(from)) {
        const a = path.join(from, name), b = path.join(to, name);
        if (statSync(a).isDirectory()) copy(a, b); else copyFileSync(a, b);
      }
    };
    copy(src, dest);
    return dest;
  } catch { return existsSync(path.join(dest, "manifest.json")) ? dest : ""; }
}
let extensionFolder = "";
function getExtensionBridge() {
  if (!extensionFolder) extensionFolder = syncExtensionFolder();
  if (!extensionBridge) {
    try {
      let bundledExtensionVersion = "";
      try {
        bundledExtensionVersion = JSON.parse(readFileSync(
          path.join(extensionFolder, "manifest.json"), "utf8")).version || "";
      } catch {}
      extensionBridge = createExtensionBridge({
        storePath: path.join(app.getPath("userData"), "kelik-extension-pairing.json"),
        bundledExtensionVersion,
        // Canvas word game in paired Chrome: bridge screenshots
        // the Kelik tab, this reader (Kelik vision route) reads
        // the wheel; drags go back through the extension cursor.
        wordGameVisionReader: (...args) => wordGameVisionReader
          ? wordGameVisionReader(...args) : Promise.resolve(null),
      });
      extensionBridge.listen().catch(() => {});
    } catch { extensionBridge = null; }
  }
  return extensionBridge;
}

/** Where the built voice interface can live, in priority order. */
function voiceModuleCandidates() {
  const candidates = [];
  if (process.env.KELIK_HOME) {
    candidates.push(path.join(process.env.KELIK_HOME, "dist", "agent", "voice-interface.js"));
  }
  // Packaged app: the agent build ships INSIDE app.asar (see
  // "files" in desktop/package.json), never as plain readable
  // files in resources/ — casual copying of the install folder
  // must not hand over the whole agent. __dirname is
  // .../resources/app.asar when packaged; in dev this path does
  // not exist and the repo candidates below win.
  candidates.push(path.join(__dirname, "kelik", "dist", "agent", "voice-interface.js"));
  // Running from the Kelik repo / npm package: desktop/ sits beside dist/.
  candidates.push(path.join(__dirname, "..", "dist", "agent", "voice-interface.js"));
  candidates.push(path.join(__dirname, "dist", "agent", "voice-interface.js"));
  return candidates;
}

function kelikVersion() {
  for (const file of [path.join(__dirname, "..", "package.json"), path.join(__dirname, "package.json")]) {
    try {
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      if (pkg && typeof pkg.version === "string") return pkg.version;
    } catch {
      /* try the next candidate */
    }
  }
  return "";
}

async function loadAgentModule(name) {
  for (const candidate of voiceModuleCandidates()) {
    const file = candidate.replace(/voice-interface\.js$/, name);
    if (existsSync(file)) return import(pathToFileURL(file).href);
  }
  return null;
}

async function loadVoiceModule() {
  for (const candidate of voiceModuleCandidates()) {
    if (existsSync(candidate)) {
      return import(pathToFileURL(candidate).href);
    }
  }
  throw new Error(
    "Kelik could not find its voice interface build (dist/agent/voice-interface.js). " +
      "If you are running from source, run npm run build in the Kelik folder, then start Kelik again.",
  );
}

function isLocalUrl(url) {
  try {
    // Exact Kelik origin incl. port: any other localhost port is
    // another app/page — no media grant, no main-window
    // navigation (preload + token cookie would ride along).
    if (!localUrl) return false;
    return new URL(url).origin === new URL(localUrl).origin;
  } catch {
    return false;
  }
}
function guardWebviewAttach(contents) {
  if (!contents) return;
  contents.on("will-attach-webview", (_event, webPreferences) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
  });
}

/**
 * Microphone + camera: only the local Kelik page may ask, and
 * only for audio (call) or video (camera mode, user taps the
 * camera button first — never auto-started). Everything else
 * (location, notifications, clipboard, ...) is denied, and
 * any website in Kelik Browser gets no media permission.
 */
function guardPermissions() {
  // Kelik Browser guest runs in its own partition session;
  // guard it too, not only the default session.
  for (const ses of [session.defaultSession,
      session.fromPartition("persist:kelik-browser")]) {
    ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
      const url = (details && details.requestingUrl) || webContents.getURL();
      const mediaOnly =
        !details || !Array.isArray(details.mediaTypes) ||
        details.mediaTypes.every((t) => t === "audio" || t === "video");
      callback(permission === "media" && mediaOnly && isLocalUrl(url));
    });
    ses.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
      return permission === "media" && isLocalUrl(requestingOrigin || "");
    });
  }
}

function iconPath() {
  return path.join(__dirname, "assets", "icon.png");
}

/** Packaged build: no DevTools (casual-inspection hardening;
 * dev runs keep them). The menu has no DevTools item either. */
function guardDevTools(webContents) {
  if (!app.isPackaged || !webContents) return;
  webContents.on("devtools-opened", () => webContents.closeDevTools());
}


const SHORTCUT = "CmdOrCtrl+Shift+K";
function notify(title, body) { try { if (Notification.isSupported()) new Notification({ title, body }).show(); } catch {} }
/** Top-center floating pill (Zain 2026-12-17): while Kelik is
 * using the PC, a dark pill floats at the top-center of the
 * primary display — mascot + Listening/Working/Paused + Stop.
 * Hidden when idle/done. Stop cancels ONLY the task the pill
 * names (clientTaskId/taskId via the shared task manager the
 * local server also uses), never another parallel task.
 * Clicking the pill body opens/focuses the Kelik window. */
const overlayTasks = createTaskManager();
// Persistent PC session (Zain 2026-12-18: "ek kam kar k access
// chor deta hai pc ka"): finishing a task returns to Ready with
// the pill up and Type usable — access is held across tasks,
// pill commands queue in order, a dropped Chrome connection
// reconnects with the queue held. See pc-session.cjs.
const pcSession = createPcSession({
  check: async () => {
    const b = getExtensionBridge();
    if (!b || !b.status) return true;
    const st = b.status();
    return !st.paired || st.connected;
  },
  onStatus: (_status, pill) => {
    if (pill.mode !== "idle") overlayShow(pill);
  },
});
let overlayPill = null;
function stopOverlayTask({ taskId, clientTaskId } = {}) {
  let stopped = null;
  try {
    // Per-task only: a named id that is already gone stops
    // nothing — it must never fall back to another task.
    stopped = clientTaskId
      ? overlayTasks.cancelByClientId(clientTaskId, "stop")
      : taskId != null
        ? overlayTasks.cancel(taskId, "stop")
        : overlayTasks.cancelCurrent("stop");
  } catch {}
  try { pcSession.stopTask({ taskId, clientTaskId }); } catch {}
  if (stopped && extensionBridge && typeof extensionBridge.cancelTask === "function") {
    try { extensionBridge.cancelTask(stopped.id); } catch {}
  }
  overlayRefreshAfterTask(stopped ? stopped.id : taskId);
}
function getOverlayPill() {
  if (!overlayPill) {
    // Kelik icon (mascot head) is inline SVG in overlay.cjs —
    // no avatar/robot image file (Zain 2026-12-18).
    overlayPill = createOverlay({
      BrowserWindow, screen,
      onOpen: () => showWindow(),
      onStop: stopOverlayTask,
      // Text bar in the pill (Zain 2026-12-18): a command typed
      // mid-task goes through the same /api/voice path as chat,
      // as its own parallel task with its own Stop. The pill
      // shows Working, then Done / Needs approval in Kelik.
      onSend: (text) => { sendPillCommand(text); },
    });
  }
  return overlayPill;
}
async function sendPillCommand(text) {
  const command = String(text || "").trim();
  if (!command || !localUrl) return;
  const clientTaskId = "pill-" + Date.now().toString(36);
  // Chrome dropped? Reconnect in the background; the command
  // queues in the session and runs when access is back.
  try {
    const b = getExtensionBridge();
    const st = b && b.status ? b.status() : null;
    if (st && st.paired && !st.connected) pcSession.connectionLost("Chrome disconnected");
  } catch {}
  // Queued in the persistent session: one PC task at a time,
  // in order; after it finishes the pill shows Ready, not gone.
  return pcSession.enqueue("Working on it", async () => {
    overlayShow({ mode: "working", step: "Working on it", clientTaskId });
    try {
      const res = await fetch(localUrl + "api/voice", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: command, clientTaskId }),
      });
      const data = await res.json().catch(() => ({}));
      if (data && data.needsPermission) {
        overlayShow({ mode: "paused", step: "Needs approval in Kelik", clientTaskId });
        return data;
      }
      overlayShow({ mode: "working", step: "Done", clientTaskId });
      setTimeout(() => overlayRefreshAfterTask(null), 2500);
      return data;
    } catch {
      overlayShow({ mode: "paused", step: "Could not send", clientTaskId });
      return { ok: false };
    }
  }, { clientTaskId });
}
function overlayShow(state) { try { getOverlayPill().show(state); } catch {} }
function overlayUpdate(state) { try { getOverlayPill().update(state); } catch {} }
/** After a task ends/stops: pill moves to the latest other
 * running task, else Ready while the PC session is held. */
function overlayRefreshAfterTask(finishedTaskId) {
  try {
    const active = overlayTasks.status()
      .filter((t) => !t.cancelled && t.id !== finishedTaskId);
    if (active.length) {
      const latest = active[active.length - 1];
      overlayShow({ mode: browserControl.userHasControl() ? "paused" : "working",
        step: browserControl.userHasControl() ? "You have control" : "",
        taskId: latest.id, clientTaskId: latest.clientId });
    } else if (pcSession.state() !== "off") {
      // Access held between tasks: Ready pill stays (Type bar
      // usable for the next command), never dropped after one.
      overlayShow(pcSession.pillState());
    } else if (overlayPill) overlayPill.hide();
  } catch {}
}
/** Pill step text is English only: narration in Roman Urdu (or
 * any non-English line) keeps the previous English step. */
function englishStep(text) {
  let step = String(text || "").replace(/\s+/g, " ").trim()
    .replace(/^(still\s+)?working in:\s*/i, "");
  if (!step || /[^\x00-\x7F]/.test(step.replace(/[—–…·]/g, ""))) return "";
  if (/\b(kar|karo|raha|rahi|hai|hain|gaya|gayi|mein|mera|meri|abhi|nahi|chal|khul|likha|bola|diya|liya|wala|wali)\b/i.test(step)) return "";
  return step.slice(0, 44);
}
/** First English step label for a plan ("Opening Notepad"). */
function planStepLabel(plan) {
  const kind = String((plan && plan.kind) || "");
  const target = String((plan && (plan.target || plan.url)) || "")
    .replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0].trim();
  const named = target && /^[\x20-\x7E]+$/.test(target) ? target.slice(0, 32) : "";
  if (kind === "open-website" || kind === "open-app") return named ? `Opening ${named}` : "Opening a website";
  if (kind === "play-song") return named ? `Playing ${named}` : "Playing a song";
  if (kind === "search-web") return "Searching the web";
  if (kind === "fill-form") return "Filling the form";
  if (kind === "game" || kind === "play-game") return "Playing the game";
  if (kind === "create-website") return "Creating your website";
  if (kind === "pc-terminal") return "Working in the terminal";
  if (kind === "mouse" || kind === "click") return named ? `Opening ${named}` : "Using the mouse";
  if (kind === "email" || kind === "gmail-compose") return "Writing the email";
  return named || "On your PC";
}

function settingsFile() { return path.join(app.getPath("userData"), "kelik-settings.json"); }
function loadSettings() {
  try {
    const parsed = JSON.parse(readFileSync(settingsFile(), "utf8"));
    // Secure entry: the API key is stored OS-encrypted
    // (Electron safeStorage: DPAPI on Windows, Keychain on
    // macOS) when available. Decrypt only in memory here.
    // Every secret in this file gets the same treatment:
    // model key, Azure Speech key, connector OAuth tokens.
    const dec = (obj, plain, enc) => {
      if (!obj || !obj[enc]) return;
      if (safeStorage.isEncryptionAvailable()) {
        try { obj[plain] = safeStorage.decryptString(Buffer.from(obj[enc], "base64")); }
        catch { /* unreadable on this PC: treat as not saved */ }
      }
      delete obj[enc];
    };
    if (parsed) {
      dec(parsed.model, "apiKey", "apiKeyEnc");
      dec(parsed.voice, "azureKey", "azureKeyEnc");
      for (const c of Object.values(parsed.connectors || {})) {
        dec(c, "accessToken", "accessTokenEnc");
        dec(c, "refreshToken", "refreshTokenEnc");
      }
    }
    return parsed;
  } catch { return {}; }
}
function saveSettings(next) {
  try {
    mkdirSync(app.getPath("userData"), { recursive: true });
    const copy = JSON.parse(JSON.stringify(next || {}));
    // lastBrowserUrl lives in this file but outside the
    // normalized settings shape: a settings save must not wipe it.
    if (!copy.lastBrowserUrl) {
      try { const prev = JSON.parse(readFileSync(settingsFile(), "utf8")); if (prev && prev.lastBrowserUrl) copy.lastBrowserUrl = prev.lastBrowserUrl; } catch {}
    }
    if (safeStorage.isEncryptionAvailable()) {
      const enc = (obj, plain, encName) => {
        if (obj && obj[plain]) {
          obj[encName] = safeStorage.encryptString(String(obj[plain])).toString("base64");
          delete obj[plain]; // never plain text on disk when OS encryption exists
        }
      };
      enc(copy.model, "apiKey", "apiKeyEnc");
      enc(copy.voice, "azureKey", "azureKeyEnc");
      for (const c of Object.values(copy.connectors || {})) {
        enc(c, "accessToken", "accessTokenEnc");
        enc(c, "refreshToken", "refreshTokenEnc");
      }
    }
    writeFileSync(settingsFile(), JSON.stringify(copy, null, 2), { mode: 0o600 });
  } catch {}
}
async function checkForUpdates(manual) {
  try {
    const res = await fetch("https://registry.npmjs.org/kelik/latest");
    const data = await res.json();
    const latest = String(data.version || "");
    const current = kelikVersion();
    const newer = latest && latest !== current && latest.split(".").map(Number).join(".") > current.split(".").map(Number).join(".");
    if (newer) { notify("Kelik update available", `Kelik ${latest} is available (you have ${current}). Kelik never updates itself without you.`); }
    else if (manual) dialog.showMessageBox(mainWindow || undefined, { type: "info", title: "Kelik updates", message: `Kelik ${current} is up to date.` });
  } catch { if (manual) dialog.showMessageBox(mainWindow || undefined, { type: "info", title: "Kelik updates", message: "Could not check for updates. Check your internet and try again." }); }
}
async function captureScreen() {
  const answer = await dialog.showMessageBox(mainWindow || undefined, { type: "question", buttons: ["Allow once", "Deny"], defaultId: 1, title: "Kelik screen capture", message: "Allow Kelik to take one screenshot of your screen?", detail: "One picture only. Kelik does not watch your screen continuously." });
  if (answer.response !== 0) return;
  const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1600, height: 1000 } });
  const shot = sources[0] && sources[0].thumbnail;
  if (!shot || shot.isEmpty()) { notify("Kelik", "Screen capture was not available."); return; }
  const file = path.join(app.getPath("pictures"), `kelik-screen-${Date.now()}.png`);
  writeFileSync(file, shot.toPNG());
  notify("Kelik finished", `Screenshot saved: ${file}`);
}
async function captureScreenForAgent() {
  const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1280, height: 800 } });
  const shot = sources[0] && sources[0].thumbnail;
  if (!shot || shot.isEmpty()) return null;
  const size = shot.getSize();
  return { base64: shot.toPNG().toString("base64"), mimeType: "image/png", width: size.width, height: size.height };
}
function listNetworkDevices() {
  execFile("arp", ["-a"], { timeout: 8000 }, (err, stdout) => {
    const text = err ? "" : String(stdout || "");
    const ips = [...new Set([...text.matchAll(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/g)].map((m) => m[1]))];
    dialog.showMessageBox(mainWindow || undefined, { type: "info", title: "Devices on your network", message: ips.length ? `${ips.length} device(s) on your network` : "No devices found yet", detail: ips.length ? ips.join("\n") + "\n\nKelik can see name/IP/online only — never inside other devices." : "Connect to your Wi-Fi and try again." });
  });
}

/** Kelik Browser: Kelik's own browser window (one window;
 * tabs next). Login stays the user's; no passwords stored. */
/** Browser control handover: while the user owns Kelik Browser,
 * Kelik does nothing in it (no read/click/type/navigate); giving
 * control back resumes waiting actions on the same page/state,
 * with no reload. See browser-control.cjs. */
const browserControl = createBrowserControl();
async function browserSnapshot() {
  if (!browserGuest) return null;
  let url = "", title = "";
  try { url = browserGuest.getURL(); } catch {}
  try { title = browserGuest.getTitle(); } catch {}
  let scroll = {};
  try {
    scroll = await browserGuest.executeJavaScript(
      "({scrollX: Math.round(window.scrollX||0), scrollY: Math.round(window.scrollY||0)})");
  } catch {}
  return { url: url || lastBrowserUrl, title, ...scroll };
}
function pushBrowserControlState() {
  if (!browserPanel) return;
  const state = JSON.stringify(browserControl.state());
  browserPanel.webContents.executeJavaScript(
    `window.__kelikBrowserControl && window.__kelikBrowserControl(${state})`).catch(() => {});
}
async function setBrowserOwner(owner) {
  const snapshot = await browserSnapshot();
  const state = owner === "user"
    ? browserControl.takeControl(snapshot)
    : browserControl.giveControl(snapshot);
  if (browserGuest) {
    const flag = owner === "user"
      ? "window.__kelikUserControl=true;window.__kelikStop=true;var c=document.getElementById('kelik-cursor');if(c)c.remove();"
      : "window.__kelikUserControl=false;window.__kelikStop=false;";
    browserGuest.executeJavaScript(flag).catch(() => {});
    try { browserGuest.focus(); } catch {}
  }
  pushBrowserControlState();
  if (overlayPill && overlayPill.isVisible()) {
    const cur = overlayPill.currentState();
    overlayUpdate({ mode: owner === "user" ? "paused" : "working",
      step: owner === "user" ? "You have control"
        : (cur.step === "You have control" ? "" : cur.step),
      taskId: cur.taskId, clientTaskId: cur.clientTaskId });
  }
  try { const b = getExtensionBridge(); if (b && b.setUserControl) b.setUserControl(owner === "user"); } catch {}
  try { if (owner === "user") pcSession.takeover(); else pcSession.giveBack(); } catch {}
  notify("Kelik Browser", owner === "user"
    ? "You have control. Kelik is paused in the browser."
    : "Kelik has control again — continuing from the same page.");
  return state;
}

/** Voice/chat content reflows into the space left of the panel:
 * no overlap, no cut text. Padding-right = panel width shifts
 * the centred column into the remaining left space. */
let lastPanelLayoutKey = "";
function reflowMainContent(panelWidth) {
  if (!mainWindow) return;
  const px = panelWidth > 0 ? panelWidth + 16 : 16;
  mainWindow.webContents.executeJavaScript(
    `document.body.style.boxSizing="border-box";document.body.style.paddingRight="${px}px";document.documentElement.style.setProperty("--kelik-panel-w","${panelWidth}px");document.documentElement.style.overflowX="hidden";`,
  ).catch(() => {});
}
function layoutBrowserPanel() {
  if (!browserPanel || !mainWindow) return;
  const [w, h] = mainWindow.getContentSize();
  // Settings/chat must stay fully usable: the panel docks in
  // the right portion only and never covers the main content.
  // On the Settings page it docks narrower still.
  // Stable size (Zain 2026-12-18): one fraction on every page
  // (Settings used to shrink the panel, chat grew it back) and
  // bounds/reflow applied only when they actually change, so
  // navigation and status ticks never make the screen jump.
  const frac = Math.min(browserPanelWidth, 0.58);
  const pw = w >= 700
    ? Math.max(300, Math.min(w - 360, Math.round(w * frac)))
    : Math.round(w * 0.55);
  const key = `${w}x${h}:${pw}`;
  if (key === lastPanelLayoutKey) return;
  lastPanelLayoutKey = key;
  browserPanel.setBounds({ x: w - pw, y: 0, width: pw, height: h });
  reflowMainContent(pw);
}
function closeKelikBrowserPanel() {
  if (browserPanel && mainWindow) {
    try { mainWindow.contentView.removeChildView(browserPanel); } catch {}
    try { browserPanel.webContents.close(); } catch {}
  }
  browserPanel = null; browserGuest = null; lastPanelLayoutKey = "";
  browserControl.giveControl(null);
  if (overlayPill && overlayPill.isVisible()
      && overlayPill.currentState().mode === "paused") {
    const cur = overlayPill.currentState();
    overlayUpdate({ mode: "working", step: "", taskId: cur.taskId, clientTaskId: cur.clientTaskId });
  }
  reflowMainContent(0);
}
let lastBrowserUrl = "";
function rememberBrowserUrl(u) {
  if (!/^https?:\/\//i.test(String(u || ""))) return;
  lastBrowserUrl = String(u);
  try { const s = loadSettings(); s.lastBrowserUrl = lastBrowserUrl; saveSettings(s); } catch {}
}
let lastCursorPos = null;
/** Navigation wipes the page (and cursor) — re-inject and show
 * it again at its last spot so Zain can see Kelik's mouse. */
function injectCursorOverlay(guest) {
  if (!guest || browserControl.userHasControl()) return;
  try {
    guest.executeJavaScript(buildCursorOverlayScript(lastCursorPos, "Kelik")
      + ";(function(){if(document.getElementById('kelik-working-host'))return;"
      + "var h=document.createElement('div');h.id='kelik-working-host';"
      + "h.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:2147483646;border:4px solid #ff7a59;box-shadow:inset 0 0 24px rgba(255,122,89,.55);border-radius:10px;box-sizing:border-box';"
      + "var p=document.createElement('div');p.textContent='● Kelik is working here — Take control to pause';"
      + "p.style.cssText='position:absolute;top:10px;left:50%;transform:translateX(-50%);background:#17352b;color:#fff;font:700 13px system-ui,sans-serif;padding:7px 14px;border-radius:999px';"
      + "h.appendChild(p);(document.body||document.documentElement).appendChild(h);})()")
      .then((r) => { if (r && r.visible && !lastCursorPos) lastCursorPos = { x: 40, y: 40 }; })
      .catch(() => {});
  } catch {}
}
function openKelikBrowser(url) {
  // User has control: Kelik must not navigate/reload the page
  // out from under them. The command layer reports the pause.
  if (browserControl.userHasControl()) return false;
  // Callers enforce the step-by-step rule (named site home
  // only); this opener also serves user-clicked connector
  // sign-in pages from Settings, which are the user's choice.
  const target = /^https?:\/\//i.test(String(url || "")) ? String(url) : "https://www.google.com";
  // Named game pages carry a path the browser shell strips to
  // the site home on first open; navigate the guest to the
  // exact target once it attaches.
  pendingBrowserTarget = target;
  rememberBrowserUrl(target);
  showWindow();
  if (!mainWindow) return false;
  // Stable size: the panel docks inside the window as the user
  // left it — opening Kelik Browser/Studio never resizes it.
  if (!browserPanel) {
    browserPanel = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true, nodeIntegration: false, sandbox: true,
        webviewTag: true,
      },
    });
    guardDevTools(browserPanel.webContents); guardWebviewAttach(browserPanel.webContents);
    browserPanel.webContents.on("did-attach-webview", (_event, guest) => {
      browserGuest = guest;
      const pending = pendingBrowserTarget;
      if (pending) {
        let pathName = "/";
        try { pathName = new URL(pending).pathname; } catch {}
        if (pathName && pathName !== "/")
          setTimeout(() => { try { guest.loadURL(pending).catch(() => {}); } catch {} }, 400);
      }
      // Plain Chrome UA: Electron tokens make YouTube etc.
      // serve degraded pages (blank thumbnails).
      try { guest.setUserAgent(cleanUserAgent(guest.getUserAgent())); } catch {}
      guardDevTools(guest);
      // Input lock (Zain): while Kelik has control, user
      // mouse/keyboard in the guest is blocked; Take control
      // unlocks, Give control re-locks and Kelik resumes.
      guest.on("before-input-event", (event) => {
        if (!browserControl.userHasControl()) event.preventDefault();
      });
      guest.on("did-navigate", (_e, u) => { rememberBrowserUrl(u); injectCursorOverlay(guest); });
      guest.on("did-navigate-in-page", (_e, u) => { rememberBrowserUrl(u); injectCursorOverlay(guest); });
      guest.on("did-finish-load", () => injectCursorOverlay(guest));
      guest.on("dom-ready", () => injectCursorOverlay(guest));
      guest.setWindowOpenHandler(({ url: popup }) => {
        if (/^https?:\/\//.test(popup)) openKelikBrowser(popup);
        return { action: "deny" };
      });
    });
    browserPanel.webContents.on("did-finish-load", pushBrowserControlState);
    mainWindow.contentView.addChildView(browserPanel);
    layoutBrowserPanel();
    if (localUrl) browserPanel.webContents.loadURL(localUrl + "browser?url=" + encodeURIComponent(target));
  } else {
    layoutBrowserPanel();
    let current = "";
    try { current = browserGuest ? browserGuest.getURL() : ""; } catch {}
    // Same open, max once: already on this page -> reuse it,
    // never reload/reopen in a loop (fill-form on current page).
    // Reuse only the exact page; same host, different path
    // (site home -> named game page) must navigate.
    if (browserGuest && current && current === target) { /* current tab: no reload/navigation */ }
    else if (browserGuest) browserGuest.loadURL(target).catch(() => {});
    else if (localUrl) browserPanel.webContents.loadURL(localUrl + "browser?url=" + encodeURIComponent(target));
  }
  mainWindow.focus();
  return true;
}
/** Kelik Studio Create Website inside Kelik (Zain): side
 * panel with brief form + live preview. Never browser/search. */
function openStudioPanel(brief) {
  showWindow();
  if (!mainWindow) return false;
  // Stable size: the panel docks inside the window as the user
  // left it — opening Kelik Browser/Studio never resizes it.
  const url = localUrl + "studio-create?panel=1&brief=" + encodeURIComponent(String(brief || "").slice(0, 1500));
  if (!browserPanel) {
    browserPanel = new WebContentsView({
      webPreferences: { preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: true },
    });
    guardDevTools(browserPanel.webContents); guardWebviewAttach(browserPanel.webContents);
    browserPanel.webContents.on("did-attach-webview", (_event, guest) => { browserGuest = guest; });
    mainWindow.contentView.addChildView(browserPanel);
  }
  layoutBrowserPanel();
  if (localUrl) browserPanel.webContents.loadURL(url);
  mainWindow.focus();
  return true;
}
// Window border/frame follows the in-app dark/light view, and
// the title bar always carries the version (Zain final audit).
const ipcFromKelikPage = (event) => Boolean(event && event.senderFrame
  && isLocalUrl(event.senderFrame.url || ""));
ipcMain.on("kelik:theme", (event, theme) => {
  if (!ipcFromKelikPage(event)) return;
  const light = theme === "light";
  try { nativeTheme.themeSource = light ? "light" : "dark"; } catch {}
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.setBackgroundColor(light ? "#fff6ea" : "#000000"); } catch {}
    try { mainWindow.setTitle(`Kelik ${kelikVersion()}`); } catch {}
  }
});
ipcMain.on("kelik:browser-panel", (event, msg) => {
  if (!ipcFromKelikPage(event) || !msg) return;
  if (msg.action === "close") closeKelikBrowserPanel();
  // Sidebar Studio opens as a closable side panel over chat,
  // never replacing the chat window (Zain: band nahi hota tha).
  if (msg.action === "open-studio") openStudioPanel(msg.brief || "");
  if (msg.action === "take-control") setBrowserOwner("user").catch(() => {});
  if (msg.action === "give-control") setBrowserOwner("kelik").catch(() => {});
  if (msg.action === "control-state") pushBrowserControlState();
  if (msg.action === "resize" && typeof msg.deltaX === "number" && mainWindow) {
    const [w] = mainWindow.getContentSize();
    browserPanelWidth = Math.max(0.3, Math.min(0.75, browserPanelWidth - msg.deltaX / Math.max(1, w)));
    layoutBrowserPanel();
  }
});

/** Guest frames: framesInSubtree is a property array in
 * Electron (calling it threw, silently killing iframe merge). */
function guestFrames() {
  try {
    const f = browserGuest && browserGuest.mainFrame
      ? browserGuest.mainFrame.framesInSubtree : null;
    return Array.isArray(f) ? f : [];
  } catch { return []; }
}
/** Frame targets from the latest snapshot, aligned with the
 * merged elements' frameIndex (0 = main guest). */
let lastSnapshotFrames = [];
function raceTimeout(promise, ms) {
  return Promise.race([promise,
    new Promise((resolve) => setTimeout(() => resolve(null), ms))]);
}
function frameTargetFor(el) {
  const idx = el && typeof el.frameIndex === "number" ? el.frameIndex : 0;
  return (idx > 0 && lastSnapshotFrames[idx]) || browserGuest;
}

/** Agent page access inside Kelik Browser (title/text/click/type). */
const browserPage = {
  control: browserControl,
  async snapshot(opts = {}) {
    if (!browserGuest) return null;
    try {
      // Unified snapshot (3.20.51): role+name+state+eID list,
      // viewport/task slice, settle wait, shadow + same-origin
      // iframe traversal, blockers, hidden text for the guard.
      // Cross-origin frames are snapshotted per-frame here and
      // merged into the same format (extension: all-frames).
      const main = await raceTimeout(browserGuest.executeJavaScript(buildSnapshotScript(opts)), 8000);
      if (!main) return null;
      let merged = main;
      try {
        const frames = guestFrames();
        const frameSnaps = [];
        const frameTargets = [browserGuest];
        for (const frame of frames.slice(1, 9)) {
          try {
            const fs = await raceTimeout(frame.executeJavaScript(buildSnapshotScript({ cap: 40 })), 2000);
            if (fs && fs.elements && fs.elements.length) {
              frameSnaps.push(fs); frameTargets.push(frame);
            }
          } catch { /* frame gone / not ready */ }
        }
        lastSnapshotFrames = frameTargets;
        if (frameSnaps.length) merged = mergeSnapshots([main, ...frameSnaps], opts.cap || 80);
      } catch { /* main snapshot still valid */ }
      const text = String(merged.text || "");
      let cursor;
      try {
        cursor = await browserGuest.executeJavaScript(
          "(() => { const c = document.getElementById('kelik-cursor'); if (!c || c.style.display === 'none') return null; const r = c.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), visible: true }; })()");
      } catch { cursor = null; }
      // Legacy fields kept for execute.cjs verification.
      return { ...merged, visibleText: text.slice(0, 1000),
        domFingerprint: merged.fingerprint, cursor: cursor || undefined,
        resultsCount: /google\.|bing\./.test(String(merged.url)) ? (text.length > 200 ? 1 : 0) : undefined };
    } catch { return null; }
  },
  /** Internal script read (game detection etc.). Only Kelik's
   * own fixed scripts run here; user text is never evaluated. */
  async evaluate(script) {
    return browserControl.run(async () => {
      if (!browserGuest || typeof script !== "string") return null;
      try { return await raceTimeout(browserGuest.executeJavaScript(script), 6000); }
      catch { return null; }
    });
  },
  /** Visible-mouse drag (jigsaw pieces, cards): real input
   * events along the eased plan, cursor overlay follows. */
  async dragMouse(from, to, plan) {
    return browserControl.run(async () => {
      if (!browserGuest || !from || !to) return { dragged: false };
      const steps = Array.isArray(plan) && plan.length ? plan
        : [{ action: "move", ...from }, { action: "press", ...from },
           { action: "move", ...to, dragging: true }, { action: "release", ...to }];
      let pressed = false; let lastX = Math.round(from.x), lastY = Math.round(from.y);
      try {
        for (const step of steps) {
          if (step.action === "verify") continue;
          const x = Math.round(step.x), y = Math.round(step.y);
          // Move the visible Kelik cursor with the real pointer.
          browserGuest.executeJavaScript(
            "(() => { const c = document.getElementById('kelik-cursor');" +
            "if (c) { c.style.display='block'; c.style.transition='none';" +
            `c.style.left='${x}px'; c.style.top='${y}px'; } })()`).catch(() => {});
          lastX = x; lastY = y;
          if (step.action === "press") {
            browserGuest.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 });
            pressed = true;
          } else if (step.action === "release") {
            browserGuest.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 });
            pressed = false;
          }
          else
            browserGuest.sendInputEvent(step.dragging
              ? { type: "mouseMove", x, y, button: "left" }
              : { type: "mouseMove", x, y });
          await new Promise((r) => setTimeout(r, 30));
        }
        return { dragged: true };
      } catch { return { dragged: false }; }
      finally {
        // Plan without a release step, or an error mid-drag:
        // the button is never left held.
        if (pressed) { try { browserGuest.sendInputEvent(
          { type: "mouseUp", x: lastX, y: lastY, button: "left", clickCount: 1 }); } catch {} }
      }
    });
  },
  /** Live Mode annotation: circle + label on the target,
   * pointer-events none, auto-clears, secrets refused. */
  async annotateTarget(target) {
    if (!browserGuest || !target) return { annotated: false };
    try {
      return await browserGuest.executeJavaScript(skydive.annotationScript(target));
    } catch { return { annotated: false }; }
  },
  async clearAnnotation() {
    if (!browserGuest) return { cleared: false };
    try { return await browserGuest.executeJavaScript(skydive.CLEAR_ANNOTATION_SCRIPT); }
    catch { return { cleared: false }; }
  },
  /** Layer-1 click by snapshot eID (e12). Stale id = honest fail. */
  async clickElement(id, label, el) {
    return browserControl.run(async () => {
      if (!browserGuest || !id) return { clicked: false, verified: false, found: false, layer: "structure" };
      let urlBefore = "";
      try { urlBefore = browserGuest.getURL(); } catch {}
      try {
        const r = await frameTargetFor(el).executeJavaScript(buildClickByIdScript((el && el.sourceId) || id));
        return { layer: "structure", ...r };
      } catch {
        let urlAfter = "";
        try { urlAfter = browserGuest.getURL(); } catch {}
        if (urlAfter && urlAfter !== urlBefore)
          return { clicked: true, verified: true, found: true, layer: "structure", label: id };
        return { clicked: false, verified: false, found: false, layer: "structure", label: id };
      }
    });
  },
  /** Step-by-step typing by snapshot eID: cursor glide, click,
   * type character by character, verify (click-finder). */
  async typeElement(id, text, opts = {}, el) {
    return browserControl.run(async () => {
      if (!browserGuest || !id) return { typed: false, verified: false, found: false };
      try {
        return await frameTargetFor(el).executeJavaScript(buildTypeByIdScript((el && el.sourceId) || id, text, opts));
      } catch {
        // Submit navigated and killed the script context: a
        // changed URL is the verification.
        let urlAfter = "";
        try { urlAfter = browserGuest.getURL(); } catch {}
        return urlAfter
          ? { typed: true, verified: true, found: true, cursorMoved: true, charByChar: true, url: urlAfter }
          : { typed: false, verified: false, found: false };
      }
    });
  },
  async text() {
    return browserControl.run(async () => {
    if (!browserGuest) throw new Error("Kelik Browser is not open.");
    const out = await browserGuest.executeJavaScript(
      "({title: document.title, url: location.href, text: (document.body ? document.body.innerText : '').slice(0, 6000)})");
    return `Page: ${out.title} (${out.url})\n${out.text}`;
    });
  },
  async ensureOpen() {
    // Paused while the user has control; resumes on same page.
    if (!(await browserControl.waitForKelik())) {
      const err = new Error(PAUSED_MESSAGE); err.code = "KELIK_BROWSER_PAUSED"; throw err;
    }
    // Never dead-end a click: already open -> use it; closed with a
    // last site -> reopen it; closed, no last site -> open the side
    // browser and let the caller ask which website.
    if (browserGuest && browserPanel) {
      let url = "";
      try { url = browserGuest.getURL(); } catch {}
      return { open: true, url: url || lastBrowserUrl, lastUrl: lastBrowserUrl };
    }
    const last = lastBrowserUrl || (() => { try { return String(loadSettings().lastBrowserUrl || ""); } catch { return ""; } })();
    if (last) {
      openKelikBrowser(last);
      await new Promise((r) => setTimeout(r, 2500));
      return { open: true, url: last, lastUrl: last, reopened: true };
    }
    openKelikBrowser("https://www.google.com");
    return { open: true, url: "", lastUrl: "", asked: true };
  },
  async clickText(want) {
    return browserControl.run(() => this._clickText(want));
  },
  async _clickText(want) {
    if (!browserGuest || !want) return { clicked: false, verified: false, found: false };
    // Shared finder (desktop/click-finder.cjs): every name a
    // control answers to (aria-label, title, nested-span text,
    // logo alt), YouTube custom elements, shadow DOM, tolerant
    // visibility, scroll into view, cursor glide, real click.
    const script = buildClickScript(want);
    let urlBefore = "";
    try { urlBefore = browserGuest.getURL(); } catch {}
    try {
      const r = await browserGuest.executeJavaScript(script);
      if (r && r.clicked) { lastCursorPos = null; return { layer: "structure", ...r }; }
      if (r && r.found) return r;
    } catch {
      // Click navigated the page and killed the script context:
      // a changed URL is the verification.
      let urlAfter = "";
      try { urlAfter = browserGuest.getURL(); } catch {}
      if (urlAfter && urlAfter !== urlBefore)
        return { clicked: true, verified: true, found: true, label: want };
    }
    // Iframes: try every frame in the subtree.
    try {
      const frames = guestFrames();
      for (const frame of frames) {
        try {
          const r = await frame.executeJavaScript(script);
          if (r && r.clicked) return r;
        } catch {}
      }
    } catch {}
    return { clicked: false, verified: false, found: false, layer: "structure", label: want };
  },
  async clickVideo() {
    return browserControl.run(() => this._clickVideo());
  },
  async _clickVideo() {
    if (!browserGuest) return { clicked: false, verified: false, found: false };
    // First visible thumbnail/title link (shared finder); skips
    // the video already playing. "click any video" lands here.
    let urlBefore = "";
    try { urlBefore = browserGuest.getURL(); } catch {}
    try { return await browserGuest.executeJavaScript(buildVideoClickScript()); }
    catch {
      let urlAfter = "";
      try { urlAfter = browserGuest.getURL(); } catch {}
      if (urlAfter && urlAfter !== urlBefore) return { clicked: true, verified: true, found: true, label: "video" };
      return { clicked: false, verified: false, found: false };
    }
  },
  async cursorTest() {
    return browserControl.run(() => this._cursorTest());
  },
  async _cursorTest() {
    if (!browserGuest) return null;
    try { return await browserGuest.executeJavaScript(buildCursorTestScript()); }
    catch { return null; }
  },
  async clickGeneric(kind) {
    return browserControl.run(async () => {
      if (!browserGuest) return { clicked: false, verified: false, found: false };
      try { return await browserGuest.executeJavaScript(buildGenericClickScript(kind)); }
      catch { return { clicked: false, verified: false, found: false }; }
    });
  },
  async clickFirstResult(nth = 0) {
    return browserControl.run(() => this._clickFirstResult(nth));
  },
  async _clickFirstResult(nth = 0) {
    if (!browserGuest) return false;
    // First organic result: heading links first (Google/Bing),
    // then visible external links; skip Google's own chrome.
    const script = "(async function(n){"
      + "var seen={},out=[];"
      + "var push=function(a){if(!a||!a.href)return;var h=a.href;"
      + "if(!/^https?:/.test(h))return;"
      + "try{var u=new URL(h);if(/google\\.|gstatic|youtube\\.com\\/redirect/.test(u.hostname)&&!/\\/url\\?/.test(u.pathname))return;}catch(e){return;}"
      + "var r=a.getBoundingClientRect();if(r.width<40||r.height<10)return;"
      + "var key=h.split('#')[0];if(seen[key])return;seen[key]=1;out.push(a);};"
      + "var hs=document.querySelectorAll('a h3, h3 a, #search a[href] h3, #rso a[href] h3');"
      + "for(var i=0;i<hs.length;i++)push(hs[i].closest?hs[i].closest('a'):hs[i]);"
      + "if(out.length<=n){var ls=document.querySelectorAll('#search a[href], #rso a[href], main a[href]');"
      + "for(var j=0;j<ls.length;j++)push(ls[j]);}"
      + "var el=out[n];if(!el)return false;"
      + "el.scrollIntoView({block:'center'});"
      + "await new Promise(function(r){setTimeout(r,350)});"
      + "var r=el.getBoundingClientRect();"
      + "var c=document.getElementById('kelik-cursor');"
      + "if(!c){c=document.createElement('div');c.id='kelik-cursor';"
      + "c.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:left 1.1s ease,top 1.1s ease';"
      + "var svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','34');svg.setAttribute('height','34');"
      + "var path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M1 1 L17 11 L9.5 12.5 L13 20 L10 21.5 L6.5 13.5 L1 18 Z');path.setAttribute('fill','#ff7a59');path.setAttribute('stroke','#fff');path.setAttribute('stroke-width','1.5');svg.appendChild(path);c.appendChild(svg);"
      + "var tag=document.createElement('span');tag.style.cssText='position:absolute;left:19px;top:15px;background:#ff7a59;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;white-space:nowrap';c.appendChild(tag);"
      + "document.body.appendChild(c);}"
      + "c.querySelector('span').textContent='Kelik: click result '+((el.innerText||'').trim().slice(0,40));"
      + "c.style.display='block';c.style.left='40px';c.style.top='40px';"
      + "requestAnimationFrame(function(){c.style.left=(r.left+Math.min(120,r.width/2))+'px';c.style.top=(r.top+r.height/2)+'px';});"
      + "await new Promise(function(res){setTimeout(res,1400)});"
      + "if(window.__kelikUserControl||window.__kelikStop){window.__kelikStop=false;c.style.display='none';return false;}"
      + "el.focus&&el.focus();el.click();"
      + "setTimeout(function(){c.style.display='none'},600);return true;})(" + Number(nth || 0) + ")";
    try { return Boolean(await browserGuest.executeJavaScript(script)); } catch { return false; }
  },
  async typeInPage(text) {
    return browserControl.run(() => this._typeInPage(text));
  },
  async _typeInPage(text) {
    if (!browserGuest || !text) return false;
    const script = "(async function(t){var el=document.activeElement;"
      + "if(!el||(!/INPUT|TEXTAREA/.test(el.tagName)&&!el.isContentEditable)||el.type==='password')return false;"
      + "el.focus();document.execCommand('selectAll',false,null);"
      + "for(var i=0;i<t.length;i++){if(!document.execCommand('insertText',false,t[i]))return false;"
      + "if(i%3===2)await new Promise(function(r){setTimeout(r,45)});}return true;})("
      + JSON.stringify(String(text)) + ")";
    return Boolean(await browserGuest.executeJavaScript(script));
  },
  async typeInSearch(query) {
    return browserControl.run(async () => {
      if (!browserGuest || !query) return { typed: false, verified: false, found: false };
      let urlBefore = "";
      try { urlBefore = browserGuest.getURL(); } catch {}
      try { return await browserGuest.executeJavaScript(buildTypeInSearchScript(query)); }
      catch {
        // Submit navigated: changed URL with the query = verified.
        let urlAfter = "";
        try { urlAfter = browserGuest.getURL(); } catch {}
        if (urlAfter && urlAfter !== urlBefore
          && decodeURIComponent(urlAfter).toLowerCase().includes(String(query).toLowerCase()))
          return { typed: true, verified: true, found: true, submitted: true, url: urlAfter };
        return { typed: false, verified: false, found: false };
      }
    });
  },
  async reload() {
    return browserControl.run(async () => {
      if (!browserGuest) return { ok: false };
      try { browserGuest.reload(); } catch { return { ok: false }; }
      await new Promise((r) => setTimeout(r, 1800));
      injectCursorOverlay(browserGuest);
      return { ok: true, reloaded: true };
    });
  },
  async scroll(direction) {
    return browserControl.run(async () => {
      if (!browserGuest) return { ok: false, verified: false };
      try {
        // Nested scrollers included (app-shell pages where
        // window.scrollY never moves): click-finder helper.
        return await browserGuest.executeJavaScript(buildScrollScript(direction));
      } catch { return { ok: false, verified: false }; }
    });
  },
  /** 2048 (Zain 2026-12-17): read the board from the page
   * DOM wherever the game is seen; real arrow keys via
   * sendInputEvent; caller verifies the board changed. */
  async readGameBoard() {
    if (!browserGuest) return null;
    try {
      // Keep the game at the top; arrows must not scroll the
      // page to the FAQ (2026-12-17 nite.games proof run).
      await browserGuest.executeJavaScript(game2048.LOCK_GAME_SCROLL_SCRIPT).catch(() => null);
      const main = await browserGuest.executeJavaScript(game2048.READ_BOARD_SCRIPT);
      if (main && main.tiles && main.tiles.length) return main;
      let domScore = (main && typeof main.score === "number") ? main.score : null;
      for (const frame of guestFrames()) {
        try {
          const fr = await frame.executeJavaScript(game2048.READ_BOARD_SCRIPT);
          if (fr && typeof fr.score === "number" && fr.score <= 999999) domScore = fr.score;
          if (fr && fr.tiles && fr.tiles.length) return fr;
        } catch {}
      }
      // Canvas/iframe board (nite.games): screenshot Kelik's
      // own guest + vision-read the 4x4 grid, confidence-gated.
      if (wordGameVisionReader) {
        try {
          const size = await browserGuest.executeJavaScript(
            "({w: innerWidth, h: innerHeight})").catch(() => null);
          const image = await browserGuest.capturePage();
          const dims = image.getSize();
          const text = await wordGameVisionReader(image.toPNG(),
            dims.width, dims.height, game2048.VISION_QUESTION);
          if (text) {
            const read = game2048.parseVisionBoard(text,
              (size && size.w) || dims.width, (size && size.h) || dims.height);
            read.url = main && main.url ? main.url : "";
            if (typeof read.score !== "number" && domScore !== null) read.score = domScore;
            if (read.boardCenter) game2048BoardCenter = read.boardCenter;
            if (process.env.KELIK_DEBUG_2048)
              console.log("[2048] vision", JSON.stringify(read.tiles), "score", read.score,
                "conf", read.visionConfidence, "center", read.boardCenter, "play", read.playButton);
            if (read.tiles.length || read.playButton) return read;
            return { ...(main || {}), ...read, tiles: [] };
          }
        } catch {}
      }
      return main;
    } catch { return null; }
  },
  /** Precise Play/Start click for game splash screens: exact
   * label near the top only, visible cursor glide, real mouse.
   * Never FAQ/menu/other-game links. */
  async clickGamePlay() {
    if (!browserGuest) return { clicked: false };
    try {
      // Top frame only: subframe coords are frame-relative and
      // clicking them in guest coordinates hits the wrong place.
      const point = await browserGuest.executeJavaScript(game2048.FIND_PLAY_SCRIPT).catch(() => null);
      if (!point) return { clicked: false, found: false };
      await this._clickGuestPoint(point, "Play");
      game2048Focused = false;
      return { clicked: true, found: true, label: point.label };
    } catch { return { clicked: false }; }
  },
  async clickGamePoint(point, label) {
    if (!browserGuest || !point) return { clicked: false };
    await this._clickGuestPoint(point, label || "Play");
    game2048Focused = false;
    return { clicked: true };
  },
  async pressGameKey(key) {
    return browserControl.run(async () => {
      if (!browserGuest) return { ok: false };
      const code = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
        w: "W", a: "A", s: "S", d: "D" }[key] || key;
      try {
        browserGuest.focus();
        // Focus the canvas board once (visible cursor click)
        // so arrow keys reach the game, not the page scroll.
        if (!game2048Focused && game2048BoardCenter) {
          game2048Focused = true;
          await this._clickGuestPoint(game2048BoardCenter, "2048 board");
          browserGuest.focus();
        }
        browserGuest.sendInputEvent({ type: "keyDown", keyCode: code });
        browserGuest.sendInputEvent({ type: "keyUp", keyCode: code });
        // Iframe games may not hold keyboard focus after the
        // board click; also deliver the key to every frame's
        // document (the game listens for keydown there).
        const keyName = key.startsWith("Arrow") ? key : key;
        const keyCodeNum = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39,
          w: 87, a: 65, s: 83, d: 68 }[key] || 0;
        const script = `(() => { const e = new KeyboardEvent('keydown',
          { key: ${JSON.stringify(keyName)}, code: ${JSON.stringify(keyName)},
            keyCode: ${keyCodeNum}, which: ${keyCodeNum}, bubbles: true, cancelable: true });
          document.dispatchEvent(e); window.dispatchEvent(e); return true; })()`;
        for (const frame of guestFrames()) {
          try { await frame.executeJavaScript(script); } catch {}
        }
        if (process.env.KELIK_DEBUG_2048) console.log("[2048] key", key, "center", game2048BoardCenter);
        return { ok: true, key };
      } catch { return { ok: false }; }
    });
  },
  async swipeGame(dir) {
    if (!browserGuest) return { ok: false };
    try {
      let center = game2048BoardCenter;
      if (!center) {
        center = await browserGuest.executeJavaScript(`(() => {
          const el = document.querySelector('iframe[src*="game"], iframe, canvas, .game-container, [class*="board"]');
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
        })()`).catch(() => null);
      }
      if (!center) return { ok: false };
      const d = 180;
      const end = { up: [center.x, center.y - d], down: [center.x, center.y + d],
        left: [center.x - d, center.y], right: [center.x + d, center.y] }[dir];
      if (!end) return { ok: false };
      // Real pointer drag with Kelik cursor visible (dragMouse).
      const plan = [{ action: "move", x: center.x, y: center.y },
        { action: "press", x: center.x, y: center.y }];
      for (let i = 1; i <= 12; i++)
        plan.push({ action: "move", dragging: true,
          x: Math.round(center.x + (end[0] - center.x) * i / 12),
          y: Math.round(center.y + (end[1] - center.y) * i / 12) });
      plan.push({ action: "release", x: end[0], y: end[1] });
      const r = await this.dragMouse(center, { x: end[0], y: end[1] }, plan);
      return { ok: Boolean(r && r.dragged) };
    } catch { return { ok: false }; }
  },
  /** Words of Wonders in Kelik Browser (Zain 2026-12-17):
   * Kelik itself plays, with Kelik's visible cursor. DOM wheel
   * first; canvas wheel via screenshot + Kelik vision route.
   * Cookie banner: reject-only. Menu: Play button from vision.
   * Low confidence = letters [] and the caller stops honestly. */
  async _wordGameDomState() {
    if (!browserGuest) return null;
    const targets = [browserGuest, ...guestFrames()];
    for (const target of targets) {
      try {
        const dom = await raceTimeout(
          target.executeJavaScript(gameWords.DETECT_SCRIPT), 4000);
        if (dom && dom.isWordGame && dom.letters && dom.letters.length >= 3) {
          // Frame-relative coords need the frame offset; the
          // screenshot/vision path below is authoritative for
          // canvas games, DOM is trusted only in the top frame.
          if (target === browserGuest) return dom;
        }
      } catch {}
    }
    return null;
  },
  async _wordGameScreenshotState() {
    if (!browserGuest || !wordGameVisionReader) return null;
    try {
      const size = await browserGuest.executeJavaScript(
        "({w: innerWidth, h: innerHeight})").catch(() => null);
      const image = await browserGuest.capturePage();
      const png = image.toPNG();
      const dims = image.getSize();
      const text = await wordGameVisionReader(png, dims.width, dims.height);
      if (!text) return null;
      // Vision coords are fractions of the screenshot; map to
      // CSS pixels the guest input events use.
      const state = wordAdapter.parseVisionState(
        text, (size && size.w) || dims.width, (size && size.h) || dims.height);
      state.screenshotBytes = png.length;
      return state;
    } catch { return null; }
  },
  async _rejectCookies() {
    if (!browserGuest) return false;
    for (const target of [browserGuest, ...guestFrames()]) {
      try {
        const r = await raceTimeout(
          target.executeJavaScript(wordAdapter.COOKIE_REJECT_SCRIPT), 3000);
        if (r && r.rejected) return true;
      } catch {}
    }
    return false;
  },
  async _clickGuestPoint(point, label) {
    if (!browserGuest || !point) return false;
    injectCursorOverlay(browserGuest);
    const x = Math.round(point.x), y = Math.round(point.y);
    await browserGuest.executeJavaScript(
      "(() => { const c = document.getElementById('kelik-cursor');" +
      "if (c) { c.style.display='block'; c.style.transition='left .6s ease, top .6s ease';" +
      `c.style.left='${x}px'; c.style.top='${y}px';` +
      `const s=c.querySelector('span'); if(s) s.textContent=${JSON.stringify("Kelik: " + (label || "click"))}; } })()`
    ).catch(() => {});
    await new Promise((r) => setTimeout(r, 650));
    browserGuest.focus();
    browserGuest.sendInputEvent({ type: "mouseMove", x, y });
    browserGuest.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 });
    try { await new Promise((r) => setTimeout(r, 90)); }
    finally {
      browserGuest.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 });
    }
    return true;
  },
  async readWordGameState() {
    return browserControl.run(async () => {
      if (!browserGuest) return { letters: [], confidence: 0, source: "none" };
      await this._rejectCookies();
      // DOM wheel first (fast, exact); vision for canvas games.
      const domFirst = await this._wordGameDomState();
      if (domFirst) return { letters: domFirst.letters,
        confidence: domFirst.confidence, filledCells: 0, totalCells: 0,
        slots: [], acceptedWords: [], level: null,
        levelComplete: false, blocker: "", source: "dom" };
      let state = await this._wordGameScreenshotState();
      // Menu / cookie / level intro: click Play (never hints,
      // gems or ads) and re-read, up to three screens.
      for (let i = 0; i < 5 && (!state || state.letters.length < 3); i++) {
        const urlNow = (() => { try { return browserGuest.getURL(); } catch { return ""; } })();
        const onGamePage = /\/game\/|words|word-game/i.test(urlNow);
        let target = state && (state.cookieReject
          || (onGamePage ? state.playButton : null));
        if (!target && onGamePage && i === 2) {
          // Splash screen with no readable Play button: click
          // the centre of the game frame itself (never an ad
          // slot — largest iframe/canvas only).
          target = await browserGuest.executeJavaScript(
            "(() => { const els=[...document.querySelectorAll('iframe,canvas')]" +
            ".map(e=>e.getBoundingClientRect())" +
            ".filter(r=>r.width>300&&r.height>200)" +
            ".sort((a,b)=>b.width*b.height-a.width*a.height);" +
            "return els.length?{x:els[0].left+els[0].width/2,y:els[0].top+els[0].height/2}:null; })()"
          ).catch(() => null);
        }
        if (!target) {
          // Page/game still loading: wait and re-read, never
          // click a Play button on a site home page.
          await new Promise((r) => setTimeout(r, 3500));
          await this._rejectCookies();
          state = await this._wordGameScreenshotState();
          continue;
        }
        await this._clickGuestPoint(target,
          state.cookieReject ? "reject cookies" : "play");
        await new Promise((r) => setTimeout(r, 3500));
        await this._rejectCookies();
        state = await this._wordGameScreenshotState();
      }
      if (state && state.letters.length >= 3) return state;
      const dom = await this._wordGameDomState();
      if (dom) {
        return { letters: dom.letters, confidence: dom.confidence,
          filledCells: state ? state.filledCells : 0,
          totalCells: state ? state.totalCells : 0,
          slots: state ? state.slots : [],
          acceptedWords: state ? state.acceptedWords : [],
          level: state ? state.level : null,
          levelComplete: Boolean(state && state.levelComplete),
          blocker: state ? state.blocker : "", source: "dom+vision" };
      }
      return state || { letters: [], confidence: 0, source: "vision-unavailable",
        blocker: wordGameVisionReader ? "" : "vision route not ready" };
    });
  },
  /** Drag Kelik's visible cursor through the wheel letters:
   * glide to the first letter, press, move letter to letter
   * (real guest mouse events), release, cursor ack verified. */
  async dragWordPath(points) {
    return browserControl.run(async () => {
      if (!browserGuest || !Array.isArray(points) || points.length < 2)
        return { dragged: false, cursorVisible: false };
      injectCursorOverlay(browserGuest);
      const path = wordAdapter.interpolatePath(points, 24);
      const moveCursor = (x, y, label) => browserGuest.executeJavaScript(
        "(() => { const c = document.getElementById('kelik-cursor');" +
        "if (c) { c.style.display='block'; c.style.transition='none';" +
        `c.style.left='${Math.round(x)}px'; c.style.top='${Math.round(y)}px';` +
        (label ? `const s=c.querySelector('span'); if(s) s.textContent=${JSON.stringify(label)};` : "") +
        "} })()").catch(() => {});
      let pressed = false; let lastX = 0, lastY = 0;
      try {
        const first = path[0];
        // Visible glide to the first letter before pressing.
        await browserGuest.executeJavaScript(
          "(() => { const c = document.getElementById('kelik-cursor');" +
          "if (c) { c.style.display='block'; c.style.transition='left .7s ease, top .7s ease';" +
          `c.style.left='${Math.round(first.x)}px'; c.style.top='${Math.round(first.y)}px';` +
          "const s=c.querySelector('span'); if(s) s.textContent='Kelik: " +
          String(first.ch || "").toUpperCase() + "'; } })()").catch(() => {});
        await new Promise((r) => setTimeout(r, 750));
        browserGuest.focus();
        browserGuest.sendInputEvent({ type: "mouseMove",
          x: Math.round(first.x), y: Math.round(first.y) });
        browserGuest.sendInputEvent({ type: "mouseDown",
          x: Math.round(first.x), y: Math.round(first.y),
          button: "left", clickCount: 1 });
        pressed = true; lastX = Math.round(first.x); lastY = Math.round(first.y);
        for (const p of path.slice(1)) {
          const x = Math.round(p.x), y = Math.round(p.y);
          lastX = x; lastY = y;
          moveCursor(x, y, p.ch ? `Kelik: ${String(p.ch).toUpperCase()}` : null);
          browserGuest.sendInputEvent({ type: "mouseMove", x, y });
          await new Promise((r) => setTimeout(r, p.ch ? 260 : 45));
        }
        const last = path[path.length - 1];
        await new Promise((r) => setTimeout(r, 220));
        browserGuest.sendInputEvent({ type: "mouseUp",
          x: Math.round(last.x), y: Math.round(last.y),
          button: "left", clickCount: 1 });
        pressed = false;
        lastCursorPos = { x: Math.round(last.x), y: Math.round(last.y) };
        let cursorVisible = false;
        try {
          cursorVisible = Boolean(await browserGuest.executeJavaScript(
            "(() => { const c = document.getElementById('kelik-cursor');" +
            "return Boolean(c && c.style.display !== 'none'); })()"));
        } catch {}
        return { dragged: true, cursorVisible, points: path.length };
      } catch { return { dragged: false, cursorVisible: false }; }
      finally {
        if (pressed) { try { browserGuest.sendInputEvent(
          { type: "mouseUp", x: lastX, y: lastY, button: "left", clickCount: 1 }); } catch {} }
      }
    });
  },
  /** Close only the named site's tab/panel (e.g. YouTube) —
   * never the whole browser/app. Kelik Browser is one guest
   * page: closing it when it shows that host is tab-only. */
  async closeTab(host) {
    const want = String(host || "").replace(/^www\./, "");
    if (!browserGuest || !want) return { closed: false, notOpen: true };
    let url = "";
    try { url = browserGuest.getURL(); } catch {}
    let matches = false;
    try {
      const h = new URL(url).hostname.replace(/^www\./, "");
      matches = h === want || h.endsWith(`.${want}`);
    } catch {}
    if (!matches) return { closed: false, notOpen: true, url };
    closeKelikBrowserPanel();
    return { closed: true, url };
  },
  async fillForm(details) {
    return browserControl.run(async () => {
      if (!browserGuest) return null;
      injectCursorOverlay(browserGuest);
      const script = buildFillFormScript(details || {});
      try {
        const r = await browserGuest.executeJavaScript(script);
        if (r && r.fieldsFound) return r;
        // Form may live in an iframe (embedded login/checkout):
        // try every frame, same visible-cursor filler.
        try {
          const frames = guestFrames();
          for (const frame of frames) {
            try {
              const fr = await frame.executeJavaScript(script);
              if (fr && fr.fieldsFound) return fr;
            } catch {}
          }
        } catch {}
        return r;
      } catch { return null; }
    });
  },
  // Simple captcha checkbox (Zain: user watches Kelik work):
  // tick it with visible cursor, verify checked/token; puzzle
  // or unverified -> caller asks the user, never claims solved.
  async tryCaptchaCheckbox() {
    return browserControl.run(async () => {
      if (!browserGuest) return null;
      injectCursorOverlay(browserGuest);
      const script = buildCaptchaScript();
      try {
        const r = await browserGuest.executeJavaScript(script);
        if (r && (r.solved || r.puzzle || r.attempted)) return r;
        try {
          for (const frame of guestFrames()) {
            try {
              const fr = await frame.executeJavaScript(script);
              if (fr && (fr.solved || fr.puzzle || fr.attempted)) return fr;
            } catch {}
          }
        } catch {}
        return r;
      } catch { return null; }
    });
  },
  // Secure-card password: user typed it in Kelik's card; put it
  // into the highlighted password field. Never stored/logged.
  async fillSecurePassword(password, binding) {
    const b = binding && typeof binding === "object" ? binding
      : { submit: Boolean(binding) };
    const result = await browserControl.run(async () => {
      if (!browserGuest || !password) return null;
      injectCursorOverlay(browserGuest);
      const script = buildSecurePasswordScript(password, b.submit === true,
        b.origin || "");
      try {
        const r = await browserGuest.executeJavaScript(script);
        if (r && r.found) return r;
        try {
          for (const frame of guestFrames()) {
            try {
              const fr = await frame.executeJavaScript(script);
              // Only a frame on the bound origin may fill; an
              // origin mismatch there is expected, keep looking.
              if (fr && fr.found) return fr;
            } catch {}
          }
        } catch {}
        return r;
      } catch { return null; }
    });
    if (result && result.filled && result.submitted) {
      await new Promise((r) => setTimeout(r, 1200));
      const snap = await browserPage.snapshot().catch(() => null);
      const cls = snap ? stepBrowser.classifyAuthScreen(snap) : { kind: "unknown" };
      if (["two-factor", "passkey", "captcha", "chooser"].includes(cls.kind)) {
        result.nextStep = cls.kind;
        result.resumeState = { flow: "login", type: cls.kind, stage: cls.kind,
          origin: cls.origin, destination: "kelik-browser", submit: true };
        result.askUser = true;
      } else if (cls.kind === "password") result.nextStep = "password-again";
      else if (snap && !stepBrowser.looksLikeLogin(snap)) result.nextStep = "signed-in";
    }
    return result;
  },
};

/**
 * Scope lock (3.20.51): a command's URL opens in Kelik Browser
 * whenever the Chrome extension is off/unpaired — NEVER by
 * launching external Chrome/Edge/the system browser. That
 * unconditional external launch (plus a verify retry) was the
 * "Chrome opens unlimited times" bug. The user's own Chrome is
 * reached only through the paired extension, or an explicit
 * "open Chrome" command (launch-guarded in execute.cjs).
 */
function openInKelikBrowser(url) { return openKelikBrowser(url); }
/**
 * The ONLY route to the OS shell opener: https URLs only.
 * shell.openExternal hands the string to the operating system,
 * so file:, smb:, ms-*:, custom protocol handlers and plain
 * http must never reach it from a page, a connector or an MCP
 * server. Parse (not prefix-match) and open the normalised URL.
 * Returns a promise resolving false when refused.
 */
function openExternalHttps(url) {
  let parsed = null;
  try { parsed = new URL(String(url || "")); } catch {}
  if (!parsed || parsed.protocol !== "https:") return Promise.resolve(false);
  return shell.openExternal(parsed.href);
}
/** User-clicked connector sign-in pages only: Settings choice. */
function openUrlRouted(url) {
  let parsed = null;
  try { parsed = new URL(String(url || "")); } catch {}
  if (!parsed || parsed.protocol !== "https:") return;
  const safeUrl = parsed.href;
  let choice = "kelik";
  try { choice = String(loadSettings().browser || "kelik").toLowerCase(); } catch {}
  if (choice === "kelik") { openKelikBrowser(safeUrl); return; }
  if (choice === "chrome" || choice === "edge") {
    const exe = choice === "chrome" ? "chrome" : "msedge";
    execFile(exe, [safeUrl], { timeout: 8000 }, (err) => { if (err) openExternalHttps(safeUrl); });
    return;
  }
  openExternalHttps(safeUrl);
}
/** Is the user's Chrome already running? Verify-before-reopen
 * for the execute.cjs launch guard; cached, read-only. */
let chromeRunningCache = { at: 0, value: false };
function chromeRunning() {
  const now = Date.now();
  if (now - chromeRunningCache.at < 1500) return Promise.resolve(chromeRunningCache.value);
  const [file, args] = process.platform === "win32"
    ? ["tasklist", ["/FI", "IMAGENAME eq chrome.exe", "/NH"]]
    : process.platform === "darwin"
      ? ["pgrep", ["-x", "Google Chrome"]]
      : ["pgrep", ["-x", "chrome"]];
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 3000, windowsHide: true }, (err, stdout) => {
      const value = process.platform === "win32"
        ? /chrome\.exe/i.test(String(stdout || ""))
        : !err && String(stdout || "").trim().length > 0;
      chromeRunningCache = { at: Date.now(), value };
      resolve(value);
    });
  });
}


/** Learn-from-my-screen (opt-in, OFF by default): periodic
 * screenshot + notes, this PC only, sensitive pages skipped. */
let screenLearnTimer = null;
function activeWindowTitle() {
  // Whole-desktop learning: name the app/site in front, any app.
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve(browserGuest ? browserGuest.getTitle() : "");
    const script = "Add-Type @'\nusing System;using System.Runtime.InteropServices;using System.Text;public class K{[DllImport(\"user32.dll\")]public static extern IntPtr GetForegroundWindow();[DllImport(\"user32.dll\")]public static extern int GetWindowText(IntPtr h,StringBuilder t,int n);}\n'@;$h=[K]::GetForegroundWindow();$t=New-Object Text.StringBuilder 512;[void][K]::GetWindowText($h,$t,512);$t.ToString()";
    const enc = Buffer.from(script, "utf16le").toString("base64");
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", enc], { timeout: 8000, windowsHide: true },
      (err, stdout) => resolve(err ? "" : String(stdout || "").trim().slice(0, 120)));
  });
}
let lastScreenTitle = "";
let lastScreenNoteAt = 0;
async function screenLearnTick() {
  try {
    const s = loadSettings();
    if (!s.screenLearning || !s.screenLearning.enabled) return;
    const title = await activeWindowTitle();
    if (/\b(password|log ?in|sign ?in|bank|payment|checkout|card|otp|pin)\b/i.test(title)) return;
    // Screenshot first so the note can honestly say one was saved
    // (before, screenshots were saved silently and notes showed
    // only thin "Working in:" lines — Zain could not see learning).
    let screenshotSaved = false;
    const shot = await captureScreenForAgent().catch(() => null);
    if (shot) {
      const dir = path.join(app.getPath("userData"), "screen-notes");
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, `screen-${Date.now()}.png`), Buffer.from(shot.base64, "base64"));
      screenshotSaved = true;
      const { readdirSync, unlinkSync, statSync } = require("node:fs");
      const files = readdirSync(dir).filter((f) => f.endsWith(".png"))
        .sort((a, b) => statSync(path.join(dir, a)).mtimeMs - statSync(path.join(dir, b)).mtimeMs);
      while (files.length > 50) { try { unlinkSync(path.join(dir, files.shift())); } catch { break; } }
    }
    const now = Date.now();
    const changed = Boolean(title) && title !== lastScreenTitle;
    const heartbeat = now - lastScreenNoteAt >= 5 * 60 * 1000;
    if (title && (changed || heartbeat)) {
      lastScreenTitle = title;
      lastScreenNoteAt = now;
      const learningMod = await loadAgentModule("learning.js").catch(() => null);
      const text = changed ? `Working in: ${title}` : `Still working in: ${title}`;
      s.screenLearning.notes = learningMod && learningMod.addScreenNote
        ? learningMod.addScreenNote(s.screenLearning.notes || [], text, title, now, { screenshot: screenshotSaved })
        : [{ at: now, text, windowTitle: title, screenshot: screenshotSaved || undefined }, ...(s.screenLearning.notes || [])].slice(0, 200);
      saveSettings(s);
    }
  } catch {}
}
function startScreenLearning() {
  if (screenLearnTimer) return;
  screenLearnTimer = setInterval(screenLearnTick, 30000);
}

/** Chrome-front docking (Zain: "Kelik upar rehta hai, Chrome
 * dab jata hai"): while Kelik works in user's Chrome, Chrome
 * is focused by the extension and Kelik yields the front
 * WITHOUT resizing or moving (stable size, no jump). Bring
 * Kelik front again on ask/fail; on playing video stay back
 * so the tab stays visible. */
let chromeDocked = false;
function dockForChrome() {
  if (!mainWindow || chromeDocked) return;
  chromeDocked = true;
  // Stable size (Zain 2026-12-18: "kam karty waqt kelik khud
  // ki screen choti bari karty rehta hai"): docking used to
  // shrink Kelik to 420x560 and undocking grew it back, every
  // task. Now size AND position never change during work —
  // Kelik simply stops staying on top so Chrome comes to the
  // front; the pill shows Working/Stop meanwhile.
  try { mainWindow.setAlwaysOnTop(false); } catch {}
}
function undock(focus = true) {
  if (!mainWindow || !chromeDocked) return;
  chromeDocked = false;
  if (focus) { mainWindow.show(); mainWindow.focus(); }
}
// Captcha/passkey/2FA resume state: when a flow stops at a
// user step, the next "continue" (or repeating the same login
// request) resumes that page/flow instead of restarting.
// 15-minute expiry; cleared on success or secure-card issue.
let pendingAuthResume = null;
function resumeForPlan(plan) {
  if (!pendingAuthResume) return null;
  if (pendingAuthResume.expiresAt <= Date.now()) { pendingAuthResume = null; return null; }
  const req = String((plan && plan.request) || "").trim();
  const cont = /^(continue|kar do|karo|ho gaya|done|ok|okay|yes|haan|aage|resume)( please)?$/i.test(req)
    || /\b(continue|resume|wahin se|wahi se)\b/i.test(req);
  const googleNeed = googleRouting.detectGoogleSignInNeed(plan);
  const sameFlow = (pendingAuthResume.flow === "google-sign-in"
      && googleNeed && googleNeed.reason === "sign-in")
    || (pendingAuthResume.flow === "login"
      && (googleRouting.isSignInRequest(req) || plan.kind === "fill-form"))
    || (pendingAuthResume.flow === "register-account"
      && (plan.kind === "register-account" || googleRouting.isSignupRequest(req)));
  return cont || sameFlow ? pendingAuthResume : null;
}
function noteAuthOutcome(result) {
  if (result && result.resumeState) {
    pendingAuthResume = { ...result.resumeState,
      expiresAt: Date.now() + 15 * 60 * 1000 };
  } else if (result && (result.ok || result.secureCard)) {
    pendingAuthResume = null;
  }
  return result;
}
/** Mint the one-time nonce AFTER task logging, so the nonce
 * itself never lands in the task log or chat record. */
function attachSecureCard(result, surface) {
  if (!result || !result.secureCard) return result;
  const issued = secureCards.issue({
    origin: result.secureOrigin,
    destination: result.secureDestination || surface,
    submit: result.secureSubmit === true,
    service: result.secureService || "",
    authForm: result.authForm,
  });
  if (!issued) return { ...result, secureCard: false,
    message: `${result.message} I could not show the secure card because the page site was not confirmed — keep the login page open and ask again; no password was filled anywhere.` };
  return { ...result, secureCardRequest: issued };
}

/** MCP servers store (Settings -> MCP Servers), local only. */
function mcpStoreFile() { return path.join(app.getPath("userData"), "kelik-mcp-servers.json"); }
function loadMcpServers() {
  try { const v = JSON.parse(readFileSync(mcpStoreFile(), "utf8")); return Array.isArray(v) ? v : []; }
  catch { return []; }
}
/** Approved Exa MCP search (Zain: Exa, not Google). Returns
 * null when no approved Exa tool is configured; throws a
 * clear error when Exa is configured but fails. */
async function exaMcpSearch(query) {
  const mcpClient = await loadAgentModule("mcp-client.js").catch(() => null);
  if (!mcpClient || !mcpClient.exaSearchAnswer) return null;
  const servers = loadMcpServers();
  if (!mcpClient.findApprovedExaSearch(servers)) return null;
  return mcpClient.exaSearchAnswer(servers, query, {
    openUrl: (url) => openExternalHttps(url),
    onOAuthTokens: (tokens) => {
      const list = loadMcpServers();
      const cfg = list.find((c) => mcpClient.findApprovedExaSearch([c]));
      if (cfg) { cfg.oauth = tokens;
        writeFileSync(mcpStoreFile(), JSON.stringify(list), { mode: 0o600 }); }
    },
  });
}

/** Backend internet search for combined PC + online tasks
 *  (local check first, then online half with a source —
 *  Zain PC 3.20.72 Wi-Fi channel screenshot). Query carries
 *  non-private facts only (pc-terminal builds it); no
 *  knowledge-question gate, Exa first when approved. */
async function backendWebSearch(query) {
  const webAnswerMod = await loadAgentModule("web-answer.js").catch(() => null);
  if (!webAnswerMod || !webAnswerMod.answerFromWeb) return null;
  return webAnswerMod.answerFromWeb(query, {
    fetchImpl: net && net.fetch ? (url, init) => net.fetch(url, init) : undefined,
    compareSearch: true,
    mcpSearch: (q) => exaMcpSearch(q),
  });
}

async function runApprovedPlan(plan) {
  const task = plan.__task || null;
  if (task && task.cancelled()) return task.result();
  // A plain web search may answer in chat (Exa) without using
  // the PC; its pill appears below only if it reaches a browser.
  if (plan.kind !== "search-web") {
    // First PC task opens the persistent session; later tasks
    // reuse it instead of starting cold after every task.
    pcSession.ensure();
    overlayShow({ mode: "working", step: planStepLabel(plan),
      taskId: task ? task.id : null, clientTaskId: task ? task.clientId : null });
  }
  // Only runs after the permission card was allowed. Real
  // execution on this computer; honest failure messages.
  // Every outcome + step is task-logged (redacted).
  const startedAt = Date.now();
  const narratedSteps = [];
  const narrate = (text) => { if (plan.__task && plan.__task.cancelled()) return;
    narratedSteps.push(String(text || "")); notify("Kelik", text);
    const step = englishStep(text);
    if (step) overlayUpdate({ mode: browserControl.userHasControl() ? "paused" : "working",
      step: browserControl.userHasControl() ? "You have control" : step,
      taskId: task ? task.id : null, clientTaskId: task ? task.clientId : null }); };
  try {
    const resume = resumeForPlan(plan);
    if (resume) plan = { ...plan, resumeState: resume,
      destination: resume.destination || plan.destination };
    // Extension first when paired+connected: work happens in the
    // user's own Chrome (their logins, visible cursor, Stop in
    // the popup). Not connected -> Kelik Browser below, as before.
    // Exa MCP routing (Zain 2026-12-16): a plain web search
    // answers through the approved Exa MCP tool in chat, NOT
    // Google in a browser. Explicit Google/YouTube/browser/
    // Chrome or "type in the search box" keeps the browser
    // route below, exactly as asked.
    if (plan.kind === "search-web"
        && !/\b(google|youtube|browser|chrome)\b/i.test(String(plan.request || ""))
        && !/\bsearch\s+(box|bar)\b/i.test(String(plan.request || ""))) {
      const query = String(plan.target || "").trim();
      if (query) {
        try {
          const exa = await exaMcpSearch(query);
          if (exa) {
            const done = { ok: true, message: exa.answer,
              verification: { verified: true, evidence: "Exa MCP web search answered in chat; Google not opened" } };
            notify("Kelik finished", "Searched with Exa.");
            return recordTaskOutcome(plan, done, "mcp-exa", narratedSteps, startedAt);
          }
        } catch (e) {
          const failed = { ok: false,
            message: String((e && e.message) || e) + " Say \"search on Google\" if you want Google instead." };
          notify("Kelik could not do that", failed.message);
          return recordTaskOutcome(plan, failed, "mcp-exa", narratedSteps, startedAt);
        }
      }
    }
    const bridge = getExtensionBridge();
    // Google sign-in routing (Zain 2026-12-16): Google blocks
    // embedded-browser sign-in, so Gmail/Drive/Calendar/Google
    // login NEVER runs in Kelik Browser. Paired+connected
    // Chrome extension does it there; otherwise a clear
    // pairing card — no spoofing, no Kelik Browser attempt.
    const googleNeed = googleRouting.detectGoogleSignInNeed(plan);
    if (googleNeed && (!(bridge && bridge.status && bridge.status().connected)
        || plan.destination === "kelik-browser")) {
      const urdu = false;
      const paired = Boolean(bridge && bridge.status && bridge.status().paired);
      const message = googleRouting.pairingCardMessage(googleNeed.service, { urdu, paired })
        + googleRouting.connectorHint(googleNeed.service, {
          oauthConfigured: Boolean(String(process.env.KELIK_GOOGLE_CLIENT_ID || "").trim()) });
      notify("Kelik — Chrome pairing needed", message);
      return recordTaskOutcome(plan, { ok: false, askUser: true, pairingCard: true,
        googleService: googleNeed.service.id, message,
        verification: { verified: false, evidence: "Google sign-in needs user Chrome extension; pairing card shown, Kelik Browser not attempted" } },
        "chrome", narratedSteps, startedAt);
    }
    overlayShow({ mode: "working", step: planStepLabel(plan),
      taskId: task ? task.id : null, clientTaskId: task ? task.clientId : null });
    if (bridge && bridge.status && bridge.status().connected) dockForChrome();
    if (bridge) {
      const account = (() => { try { const a = loadSettings().account || {}; return { name: a.name || "", email: a.email || "" }; } catch { return {}; } })();
      const routed = await bridge.routePlan(plan, account, {
        task,
        narrate,
        askApproval: async (info) => {
          const answer = await dialog.showMessageBox(mainWindow || undefined, {
            type: "question", buttons: ["Approve", "Keep draft / stop"], defaultId: 1,
            title: info.title || "Approve this step?",
            message: info.message || "Approve this step?",
            detail: info.detail || "",
          });
          return answer.response === 0;
        },
      }).catch((e) => ({ __routeError: e }));
      if (routed && routed.__routeError) {
        // The Chrome route threw AFTER it may already have
        // acted. Falling through to Kelik Browser would run
        // the same action twice — stop and say so instead.
        undock(true);
        if (task && task.cancelled()) return task.result();
        const failed = { ok: false, message: "Something interrupted the work in Chrome. I will not repeat any step that already happened — check the screen and tell me again." };
        notify("Kelik could not do that", failed.message);
        return recordTaskOutcome(plan, failed, "chrome", narratedSteps, startedAt);
      }
      if (routed) {
        notify(routed.ok ? "Kelik finished" : "Kelik could not do that", routed.message);
        // Video playing / work done in Chrome: stay docked so
        // the tab stays visible. Ask/fail: Kelik front again.
        if (!routed.ok || routed.askUser) undock(true);
        return attachSecureCard(noteAuthOutcome(
          recordTaskOutcome(plan, routed, "chrome", narratedSteps, startedAt)), "chrome");
      }
      undock(false);
    }
    if (task && task.cancelled()) return task.result();
    const result = await executePlan(plan, {
      task,
      webSearch: backendWebSearch,
      approvalToken: plan.__approvalToken,
      // Extension off/unpaired -> Kelik Browser, never external
      // Chrome (scope lock); execute.cjs says so in its reply.
      openExternal: openInKelikBrowser,
      openStudioCreate: (brief) => openStudioPanel(brief),
      extensionConnected: Boolean(bridge && bridge.status && bridge.status().connected),
      extensionPaired: Boolean(bridge && bridge.status && bridge.status().paired),
      chromeRunning,
      trashItem: (file) => shell.trashItem(file),
      showMessage: (title, message, detail) =>
        dialog.showMessageBox(mainWindow || undefined, { type: "info", title, message, detail }),
      captureScreen,
      listNetworkDevices,
      browserPage,
      browserControl,
      narrate,
      askApproval: async (info) => {
        const answer = await dialog.showMessageBox(mainWindow || undefined, {
          type: "question", buttons: ["Approve", "Keep draft / stop"], defaultId: 1,
          title: info.title || "Approve this step?",
          message: info.message || "Approve this step?",
          detail: info.detail || "",
        });
        return answer.response === 0;
      },
      formDetails: (() => { try { const a = loadSettings().account || {}; return { name: a.name || "", email: a.email || "" }; } catch { return {}; } })(),
      actionSnapshot: async () => {
        const snap = (await browserPage.snapshot()) || {};
        const title = await activeWindowTitle().catch(() => "");
        if (title) snap.openWindows = [title];
        return Object.keys(snap).length ? snap : null;
      },
    });
    notify(result.ok ? "Kelik finished" : "Kelik could not do that", result.message);
    try { if (browserGuest) browserGuest.executeJavaScript(
      "var h=document.getElementById('kelik-working-host');if(h)h.remove();").catch(() => {}); } catch {}
    return attachSecureCard(noteAuthOutcome(
      recordTaskOutcome(plan, result, "kelik-browser", narratedSteps, startedAt)),
      "kelik-browser");
  } catch (error) {
    const message = String((error && error.message) || error);
    notify("Kelik could not do that", message);
    getErrorLog().log("desktop", "plan_failed", error, (plan && plan.kind) || "");
    return recordTaskOutcome(plan, { ok: false, message }, "desktop", narratedSteps, startedAt);
  } finally {
    // Done/failed/stopped: pill moves to any other running
    // task, or hides when Kelik is idle again.
    overlayRefreshAfterTask(task ? task.id : null);
  }
}

function createWindow() {
  try { nativeTheme.themeSource = "dark"; } catch {}
  mainWindow = new BrowserWindow({
    width: 980,
    height: 780,
    minWidth: 420,
    minHeight: 560,
    title: `Kelik ${kelikVersion()}`,
    icon: iconPath(),
    // Dark is the default view: frame/background match it from
    // first paint (no cream border flash); light toggle re-syncs
    // via the kelik:theme IPC above.
    backgroundColor: "#000000",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
    },
  });
  mainWindow.on("resize", layoutBrowserPanel);
  mainWindow.webContents.on("did-finish-load", () => layoutBrowserPanel());
  mainWindow.webContents.on("did-navigate-in-page", () => layoutBrowserPanel());
  guardDevTools(mainWindow.webContents); guardWebviewAttach(mainWindow.webContents);

  // The window only ever shows the local Kelik page. Links that
  // point outside open in the system browser, never inside Kelik.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url) && !isLocalUrl(url)) openExternalHttps(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isLocalUrl(url)) {
      event.preventDefault();
      if (/^https:\/\//.test(url)) openExternalHttps(url);
    }
  });

  if (localUrl) mainWindow.loadURL(localUrl);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  return mainWindow;
}

function showWindow() {
  if (!mainWindow) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** Settings open INSIDE Kelik (graphical page), never as a raw
 * JSON file in VS Code or any external editor. */
function showSettings() {
  showWindow();
  if (localUrl && mainWindow) mainWindow.loadURL(localUrl + "settings");
}

function buildMenu() {
  const template = [
    {
      label: APP_NAME,
      submenu: [
        { label: "Open Kelik Voice", click: showWindow },
        { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => mainWindow && mainWindow.reload() },
        { label: "Check for Updates", click: () => checkForUpdates(true) },
        { label: "Capture Screen (asks first)", click: captureScreen },
        { label: "Devices on My Network", click: listNetworkDevices },
        { label: "Open Kelik Browser", click: () => openKelikBrowser("https://www.google.com") },
        { label: "Settings", click: showSettings },
        { type: "separator" },
        {
          label: "About Kelik",
          click: () => {
            dialog.showMessageBox(mainWindow || undefined, {
              type: "info",
              title: "About Kelik",
              message: `Kelik ${kelikVersion()}`,
              detail:
                "Tap the microphone and speak English. Kelik answers out loud and always asks your " +
                "permission before using your PC. Your voice session and permissions stay on this computer.",
            });
          },
        },
        { type: "separator" },
        { label: "Quit Kelik", accelerator: "CmdOrCtrl+Q", click: () => app.quit() },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function buildTray() {
  try {
    const image = nativeImage.createFromPath(iconPath()).resize({ width: 32, height: 32 });
    tray = new Tray(image);
    tray.setToolTip("Kelik — tap the microphone and speak");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Open Kelik", click: showWindow },
        { label: "Learn from my screen (whole desktop): on/off", click: () => {
          const s = loadSettings();
          s.screenLearning = s.screenLearning || { enabled: false, notes: [] };
          s.screenLearning.enabled = !s.screenLearning.enabled;
          saveSettings(s);
          notify("Kelik learning", s.screenLearning.enabled ? "Learning from your whole screen is ON (this PC only). Tray menu stops it." : "Screen learning is OFF.");
          if (tray) tray.setToolTip(s.screenLearning.enabled ? "Kelik — LEARNING from your screen (this PC only)" : "Kelik — tap the microphone and speak");
        } },
        { label: "Settings", click: showSettings },
        { type: "separator" },
        { label: "Quit Kelik", click: () => app.quit() },
      ]),
    );
    tray.on("click", showWindow);
  } catch {
    // No system tray on this desktop — the window and menu still work.
    tray = null;
  }
}

// One Kelik at a time: a second launch focuses the open window.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", showWindow);

  app.whenReady().then(async () => {
    guardPermissions();
    buildMenu();
    // Honour the system proxy environment in Kelik Browser:
    // without this, Electron ignores https_proxy and external
    // sites fail (ERR_TUNNEL_CONNECTION_FAILED in sandboxed /
    // proxied networks) while other tools work. Localhost (the
    // Kelik UI + extension bridge) always bypasses the proxy.
    try {
      const proxy = wordAdapter.proxyFromEnv(process.env);
      if (proxy) await session.defaultSession.setProxy(proxy);
    } catch {}
    // Block ads/tracking in Kelik Browser: fewer external
    // domains, no ad clicks, no tracker noise (Zain 2026-12-17).
    try {
      const AD_TRACKER = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|google-analytics\.com|googletagmanager\.com|360yield\.com|amazon-adsystem\.com|adnxs\.com|criteo\.com|taboola\.com|outbrain\.com|scorecardresearch\.com|quantserve\.com|facebook\.net|connect\.facebook\.net)$/i;
      session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
        let host = "";
        try { host = new URL(details.url).hostname; } catch {}
        callback({ cancel: AD_TRACKER.test(host) });
      });
    } catch {}
    try {
      const voice = await loadVoiceModule();
      const settingsMod = await loadAgentModule("settings.js");
      const settingsPage = await loadAgentModule("settings-page.js");
      const listenMod = await loadAgentModule("listen.js");
      const speakMod = await loadAgentModule("speak.js");
      const whisperMod = await loadAgentModule("whisper.js");
      const browserPageMod = await loadAgentModule("browser-page.js");
      const studioCreateMod = await loadAgentModule("studio-create-page.js");
      const webAnswerMod = await loadAgentModule("web-answer.js");
      const learningMod = await loadAgentModule("learning.js");
      const loginMod = await loadAgentModule("local-login.js");
      const accountMod = await loadAgentModule("cloud-account.js");
      const chatsMod = await loadAgentModule("chat-history.js");
      const workMod = await loadAgentModule("work-memory.js");
      const leadsMod = await loadAgentModule("leads-search.js");
      const learningLoopMod = await loadAgentModule("learning-loop.js");
      const learningChatsMod = await loadAgentModule("learning-chats.js");
      const imageMod = await loadAgentModule("image-understanding.js");
      const imagePointMod = await loadAgentModule("image-point.js");
      const imageGenMod = await loadAgentModule("image-generation.js");
      const miniMod = await loadAgentModule("kelik-mini.js");
      const connectorsMod = await loadAgentModule("connectors.js");
      const errorLogMod = await loadAgentModule("error-log.js");
      const taskLogMod = await loadAgentModule("task-log.js").catch(() => null);
      // Settings helpers first: the online-Mini check below reads
      // the account URL through loadNorm() during startup, so it
      // must exist before that block runs (TDZ crash fixed here).
      const normalize = settingsMod ? settingsMod.normalizeSettings : (x) => x;
      const loadNorm = () => normalize(loadSettings());
      // Canvas word-game vision: screenshot of Kelik's own
      // browser guest / paired Chrome tab -> Kelik vision route
      // (configured brain first, then Kelik Accounts vision).
      if (imageMod && imageMod.describeImage) {
        wordGameVisionReader = async (png, w, h, question) => {
          const answer = await imageMod.describeImage(loadNorm(),
            { base64: Buffer.from(png).toString("base64"), mimeType: "image/png" },
            question || wordAdapter.VISION_QUESTION, { timeoutMs: 30000 }).catch(() => null);
          return answer && answer.ok ? answer.answer : null;
        };
      }
      // Online Mini: load the newest verified cached artifact,
      // then check Cloudflare for a newer shipped model. Any
      // failure keeps the bundled Mini — never a fake update.
      const modelsDir = path.join(app.getPath("userData"), "models");
      const versionGt = (a, b) => {
        const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number);
        for (let i = 0; i < 3; i += 1) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
        return false;
      };
      if (miniMod && miniMod.setKelikMiniWeights) {
        try {
          const cached = existsSync(modelsDir)
            ? readdirSync(modelsDir).filter((f) => /^kelik-mini-[0-9.]+\.json$/.test(f)).sort() : [];
          for (const file of cached.reverse()) {
            const artifact = JSON.parse(readFileSync(path.join(modelsDir, file), "utf8"));
            if (versionGt(artifact.version, miniMod.kelikMiniActiveVersion())
                && miniMod.setKelikMiniWeights(artifact)) break;
          }
        } catch {}
        if (learningLoopMod && learningLoopMod.fetchLatestModelManifest) {
          learningLoopMod.fetchLatestModelManifest(process.env, (loadNorm().account || {}).accountsUrl || "")
            .then(async (manifest) => {
              if (!manifest || !versionGt(manifest.version, miniMod.kelikMiniActiveVersion())) return;
              const res = await fetch(manifest.url);
              if (!res.ok) return;
              const bytes = Buffer.from(await res.arrayBuffer());
              if (bytes.length !== manifest.bytes) return;
              if (createHash("sha256").update(bytes).digest("hex") !== manifest.sha256.toLowerCase()) return;
              const artifact = JSON.parse(bytes.toString("utf8"));
              if (!miniMod.setKelikMiniWeights(artifact)) return;
              mkdirSync(modelsDir, { recursive: true });
              writeFileSync(path.join(modelsDir, `kelik-mini-${manifest.version}.json`), bytes);
            }).catch(() => {});
        }
      }
      const shareSignal = (signal, token) => {
        // Central dataset, consent only: no token or no consent
        // means nothing leaves this PC. Private chat is never
        // built into a signal (see learning-loop.ts).
        if (!signal || !token || !learningLoopMod) return;
        learningLoopMod.submitLearningSignals([signal], token, process.env,
          (loadNorm().account || {}).accountsUrl || "").catch(() => {});
      };
      // Central task log: consent + login only, same gate as
      // error reports. Pending events flush when a token is
      // seen (noteCommand/onError); no consent = local only.
      const flushTaskEvents = (token) => {
        if (!taskLogMod || !token || !pendingTaskEvents.length) return;
        const s = loadNorm();
        if (!s.learning || !s.learning.shareSignals) return;
        const batch = pendingTaskEvents.splice(0, pendingTaskEvents.length);
        taskLogMod.reportTaskCentral(batch, token, true, process.env,
          (s.account || {}).accountsUrl || "")
          .then((ok) => { if (!ok) pendingTaskEvents.unshift(...batch.slice(-50)); })
          .catch(() => { pendingTaskEvents.unshift(...batch.slice(-50)); });
      };
      // Central chat learning (consent toggle, default OFF):
      // masked chat turns queue in this file only while the
      // toggle is ON and the user is logged in, upload in
      // capped batches to /learning/chats, and retry later on
      // any failure (404 while the backend is built, offline).
      // The queue file only ever holds MASKED text. Toggle off
      // or "Delete my pending chats" clears it. Chat itself
      // never waits on any of this.
      const chatQueueFile = path.join(app.getPath("userData"), "kelik-learning-chat-queue.json");
      const loadChatQueue = () => {
        try {
          const parsed = JSON.parse(readFileSync(chatQueueFile, "utf8"));
          return Array.isArray(parsed) ? parsed.filter((t) => t && typeof t.text === "string") : [];
        } catch { return []; }
      };
      const saveChatQueue = (queue) => {
        try { writeFileSync(chatQueueFile, JSON.stringify(queue), { mode: 0o600 }); } catch {}
      };
      let chatFlushBusy = false;
      // Only PUT chat consent when this device's toggle
      // actually changes, so saving unrelated settings never
      // overrides consent given on another device.
      let lastShareChats = Boolean((loadNorm().learning || {}).shareChats);
      let lastShareSignals = Boolean((loadNorm().learning || {}).shareSignals);
      const flushChatQueue = (token) => {
        if (!learningChatsMod || !token || chatFlushBusy) return;
        const s = loadNorm();
        if (!s.learning || !s.learning.shareChats) return;
        const queue = loadChatQueue();
        if (!queue.length) return;
        chatFlushBusy = true;
        learningChatsMod.flushLearningChatQueue(queue, true, token, process.env,
          (s.account || {}).accountsUrl || "")
          .then((r) => {
            // Keep turns queued while this flush was running.
            const now = loadChatQueue();
            saveChatQueue([...r.remaining, ...now.slice(queue.length)]);
          })
          .catch(() => {})
          .finally(() => { chatFlushBusy = false; });
      };
      const hearingDir = path.join(app.getPath("userData"), "hearing-engine");
      const brainMod = await loadAgentModule("brain.js");
      startScreenLearning();
      // In-app auto-update + FORCE update (Zain 2026-12-18):
      // checks GitHub on start + every 6h, downloads in the
      // background, notice at once, 24h grace, then installs by
      // itself (deferred while a task runs, never mid-task).
      // Data preserved: installer only replaces program files.
      const autoUpdater = createAutoUpdater({
        currentVersion: kelikVersion(),
        quitImpl: () => app.quit(),
        isBusy: () => overlayTasks.status().some((t) => !t.cancelled),
        onNotice: (u) => { try { notify("Kelik update", u.notice || ""); } catch {} },
      });
      autoUpdater.start();
      server = createKelikDesktopServer(voice, kelikVersion(), runApprovedPlan, {
        autoUpdater,
        // Local log always; central copy only with sharing
        // consent + login (server re-checks both).
        onError: (code, e, route, token) => {
          flushTaskEvents(token);
          const entry = getErrorLog().log("desktop", code, e, route);
          const s = loadNorm();
          if (entry && errorLogMod && token && s.learning && s.learning.shareSignals) {
            errorLogMod.reportErrorCentral(entry, token, true, process.env,
              (s.account || {}).accountsUrl || "").catch(() => {});
          }
        },
        // Shared with the floating pill: its Stop cancels by
        // clientTaskId/taskId in this same registry.
        tasks: overlayTasks,
        onReminder: (note) => {
          notify(note.overdue ? "Kelik reminder (overdue)" : "Kelik reminder", note.task || note.text);
          try { shell.beep(); } catch {}
          try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.flashFrame(true); } catch {}
        },
        chats: chatsMod ? new chatsMod.ChatHistoryStore(path.join(app.getPath("userData"), "kelik-chats.json")) : undefined,
        // Kaam yaad rakhna: reminders + project context, PC-only
        // file. Due reminders fire a desktop notification.
        work: (() => {
          if (!workMod) return undefined;
          const store = new workMod.WorkMemoryStore(path.join(app.getPath("userData"), "kelik-work.json"));
          const tick = () => {
            try {
              for (const r of store.dueReminders()) notify("Kelik reminder", r.text);
            } catch {}
          };
          tick();
          setInterval(tick, 30000);
          return store;
        })(),
        login: loginMod ? { store: new loginMod.LocalLoginStore(path.join(app.getPath("userData"), "kelik-local-login.json")), html: loginMod.loginHtml } : undefined,
        account: accountMod ? {
          signup: (email, password, displayName) => accountMod.cloudSignup(email, password, displayName, process.env, (loadNorm().account || {}).accountsUrl || ""),
          login: (email, password) => accountMod.cloudLogin(email, password, process.env, (loadNorm().account || {}).accountsUrl || ""),
          verify: (email, code) => accountMod.cloudVerify(email, code, process.env, (loadNorm().account || {}).accountsUrl || ""),
          resendVerification: (email) => accountMod.cloudResendVerification(email, process.env, (loadNorm().account || {}).accountsUrl || ""),
          forgot: (email) => accountMod.cloudForgot(email, process.env, (loadNorm().account || {}).accountsUrl || ""),
          reset: (email, code, newPassword) => accountMod.cloudReset(email, code, newPassword, process.env, (loadNorm().account || {}).accountsUrl || ""),
          me: (token) => accountMod.cloudMe(token, process.env, (loadNorm().account || {}).accountsUrl || ""),
          logout: (token) => accountMod.cloudLogout(token, process.env, (loadNorm().account || {}).accountsUrl || ""),
          email: () => (loadNorm().account || {}).email || "",
          remember: (user) => { const s = loadNorm(); s.account = { ...s.account, name: user.displayName || s.account.name || "", email: user.email || "" }; saveSettings(s); },
        } : undefined,
        connectors: connectorsMod ? {
          statuses: () => connectorsMod.connectorStatuses(loadNorm().connectors || {}, process.env),
          connect: async (id) => {
            const r = connectorsMod.startConnect(id, { env: process.env, redirectUri: "http://127.0.0.1/api/connectors/callback", state: require("node:crypto").randomBytes(16).toString("hex") });
            if (r && r.ok && r.mode === "browser" && r.openUrl) {
              // Google services: sign-in only in user's Chrome
              // via extension (Google blocks embedded). OAuth
              // not configured is stated honestly in r.reason.
              const svc = googleRouting.serviceFromUrl(r.openUrl);
              if (svc) {
                const bridge = getExtensionBridge();
                if (bridge && bridge.status && bridge.status().connected) {
                  const opened = await bridge.act({ type: "open-url", url: svc.homeUrl }).catch(() => null);
                  if (opened && opened.ok) {
                    const s = loadNorm();
                    s.connectors = connectorsMod.markBrowserConnected(s.connectors || {}, id);
                    saveSettings(s);
                    return { ...r, opened: true,
                      reason: `${r.reason} ${svc.name} is open in your Chrome — sign in there, Kelik helps with the cursor.` };
                  }
                }
                return { ok: false, mode: "pairing", pairingCard: true,
                  reason: googleRouting.pairingCardMessage(svc, {
                    paired: Boolean(bridge && bridge.status && bridge.status().paired) })
                    + googleRouting.connectorHint(svc, { oauthConfigured: false }) };
              }
              const s = loadNorm();
              s.connectors = connectorsMod.markBrowserConnected(s.connectors || {}, id);
              saveSettings(s);
              openUrlRouted(r.openUrl);
              return { ...r, opened: true };
            }
            if (r && r.ok && r.authUrl) { openUrlRouted(r.authUrl); return { ...r, opened: true }; }
            return r;
          },
          disconnect: (id) => { const s = loadNorm(); if (s.connectors) delete s.connectors[id]; saveSettings(s); return { ok: true }; },
        } : undefined,
        settingsHtml: settingsPage ? settingsPage.settingsHtml : undefined,
        extensionBridge: getExtensionBridge() || undefined, extensionFolder,
        mcpStorePath: path.join(app.getPath("userData"), "kelik-mcp-servers.json"),
        mcpClient: await loadAgentModule("mcp-client.js").catch(() => null),
        // MCP OAuth sign-in (user pressed Discover tools): the
        // provider login belongs in the user's own browser.
        openExternalUrl: (url) => openExternalHttps(url),
        browserHtml: browserPageMod ? browserPageMod.kelikBrowserHtml : undefined,
        studioCreateHtml: studioCreateMod ? studioCreateMod.studioCreateHtml : undefined,
        studioSave: async (d) => {
          const name = String((d && d.name) || "my-website").toLowerCase()
            .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "my-website";
          const dir = path.join(app.getPath("documents"), "Kelik Websites", name);
          mkdirSync(dir, { recursive: true });
          const file = path.join(dir, "index.html");
          writeFileSync(file, String((d && d.html) || "").slice(0, 1500000));
          writeFileSync(path.join(dir, "BRIEF.json"), JSON.stringify((d && d.brief) || {}, null, 2));
          return { ok: true, file };
        },
        settings: {
          load: loadNorm,
          save: (next) => {
            const saved = normalize(next);
            saveSettings(saved);
            try {
              globalShortcut.unregisterAll();
              globalShortcut.register(saved.shortcut || SHORTCUT, showWindow);
            } catch {}
            return saved;
          },
        },
        onSettingsSaved: (saved, token) => {
          const accountsUrl = (saved.account || {}).accountsUrl || "";
          const shareSignalsNow = Boolean(saved.learning && saved.learning.shareSignals);
          if (token && learningLoopMod && shareSignalsNow !== lastShareSignals) {
            learningLoopMod.setLearningConsent(shareSignalsNow,
              token, process.env, accountsUrl).catch(() => {});
          }
          lastShareSignals = shareSignalsNow;
          // Chat-sharing consent: turning it off deletes chats
          // still queued on this PC; the server copy is told via
          // PUT /learning/consent {chatEnabled} (server deletes
          // pending on off). No login = nothing sent.
          const shareChats = Boolean(saved.learning && saved.learning.shareChats);
          if (!shareChats) saveChatQueue([]);
          const chatConsentChanged = shareChats !== lastShareChats;
          lastShareChats = shareChats;
          if (token && learningChatsMod && chatConsentChanged) {
            learningChatsMod.setChatLearningConsent(shareChats, token, process.env, accountsUrl)
              .then(() => { if (shareChats) flushChatQueue(token); })
              .catch(() => {});
          } else if (token && shareChats) {
            flushChatQueue(token);
          }
        },
        // Settings page status/delete for pending shared chats.
        learningChats: learningChatsMod ? {
          status: async (token) => {
            const s = loadNorm();
            const consent = Boolean(s.learning && s.learning.shareChats);
            if (consent && token) flushChatQueue(token);
            let pending = loadChatQueue().length;
            let nextDeleteAfter = null;
            if (token) {
              const remote = await learningChatsMod.fetchLearningChatStatus(
                token, process.env, (s.account || {}).accountsUrl || "").catch(() => null);
              if (remote && typeof remote.pendingChats === "number") pending += remote.pendingChats;
              if (remote && remote.nextDeleteAfter) nextDeleteAfter = remote.nextDeleteAfter;
            }
            return { loggedIn: Boolean(token), consent, queued: loadChatQueue().length, pending, nextDeleteAfter };
          },
          deletePending: async (token) => {
            saveChatQueue([]);
            if (!token) {
              return { ok: false, message: "Pending chats on this device were deleted. Log in to your Kelik account, then press Delete my pending chats again to delete the server copy." };
            }
            const s = loadNorm();
            const r = await learningChatsMod.deletePendingLearningChats(
              token, process.env, (s.account || {}).accountsUrl || "");
            return r.ok
              ? { ok: true }
              : { ok: false, message: "Pending chats on this device were deleted, but the server copy could not be reached. Try again when you are online and logged in." };
          },
        } : undefined,
        // One finished chat turn pair from the local server.
        // No consent or no login = nothing queued, nothing sent.
        onChatTurn: learningChatsMod ? (userText, reply, token, intent, outcome) => {
          const s = loadNorm();
          if (!token || !s.learning || !s.learning.shareChats) return;
          const turns = learningChatsMod.buildLearningChatTurns([
            { role: "user", text: userText, intent, outcome: "" },
            { role: "assistant", text: reply, intent, outcome },
          ], true);
          if (!turns.length) return;
          saveChatQueue(learningChatsMod.queueLearningChatTurns(loadChatQueue(), turns));
          flushChatQueue(token);
        } : undefined,
        listen: listenMod ? async (language) => {
          overlayShow({ mode: "listening" });
          try { return await listenMod.listenOnce({ language }); }
          finally { overlayRefreshAfterTask(null); }
        } : undefined,
        testApi: brainMod && brainMod.testModelApi ? () => brainMod.testModelApi(loadNorm()) : undefined,
        // Backend recovery queries (how to/what is/who is) must
        // never be blocked by the knowledge-question gate: a
        // failed task searches the internet in the backend and
        // completes with the information found (Zain rule).
        webAnswer: webAnswerMod ? async (text) => (webAnswerMod.isKnowledgeQuestion(text) || /^(how to|what is|who is)\b/i.test(String(text || "").trim())) ? webAnswerMod.answerFromWeb(text, { fetchImpl: net && net.fetch ? (url, init) => net.fetch(url, init) : undefined, compareSearch: true, mcpSearch: (q) => exaMcpSearch(q) }) : null : undefined,
        // Leads research: desktop search + live-check wiring
        // (leads-search.ts). Memory (given/rejected/replied/
        // do-not-contact) lives only in this PC's userData.
        // Nothing sends without the user approving that exact
        // lead; sending stays the user's own tap.
        leads: leadsMod ? leadsMod.createLeadsHandler({
          memoryPath: path.join(app.getPath("userData"), "kelik-leads.json"),
          fetchImpl: net && net.fetch ? (url, init) => net.fetch(url, init) : undefined,
          draftOpts: { senderName: (loadNorm().account || {}).name || undefined },
        }) : undefined,
        // Attached image: configured brain vision first, then
        // Kelik Accounts vision on Cloudflare (login token from
        // the HttpOnly cookie). Honest offline limit inside.
        // Destination-strict: a card bound to Chrome fills only
        // in Chrome, a Kelik Browser card only there. No
        // cross-browser fallback with a password, ever.
        secureCards,
        fillSecurePassword: async (password, binding) => {
          const bridge = getExtensionBridge();
          if (binding && binding.destination === "chrome") {
            if (bridge && bridge.status && bridge.status().connected
                && typeof bridge.fillSecurePassword === "function") {
              const r = await bridge.fillSecurePassword(password, binding).catch(() => null);
              if (r) noteAuthOutcome(r);
              return r;
            }
            return { filled: false, submitted: false, found: false,
              message: "Chrome is not connected, so no password was filled anywhere. Open Chrome and ask again." };
          }
          const r = await browserPage.fillSecurePassword(password, binding);
          if (r) noteAuthOutcome(r);
          return r;
        },
        // "Give secure card" with no flow result: bind only if
        // exactly one surface shows a login password field.
        issueSecureCardForCurrentPage: async () => {
          const candidates = [];
          const bridge = getExtensionBridge();
          if (bridge && bridge.status && bridge.status().connected
              && typeof bridge.snapshotCurrent === "function") {
            const snap = await bridge.snapshotCurrent().catch(() => null);
            const cls = snap ? stepBrowser.classifyAuthScreen(snap) : null;
            if (cls && cls.kind === "password")
              candidates.push({ origin: cls.origin, destination: "chrome" });
          }
          const guestSnap = await browserPage.snapshot().catch(() => null);
          const guestCls = guestSnap ? stepBrowser.classifyAuthScreen(guestSnap) : null;
          if (guestCls && guestCls.kind === "password")
            candidates.push({ origin: guestCls.origin, destination: "kelik-browser" });
          if (candidates.length !== 1) return null;
          return secureCards.issue({ ...candidates[0],
            submit: Boolean(pendingAuthResume && pendingAuthResume.submit),
            authForm: "login" });
        },
        // Robot Simulator (local pose + opt-in robot learning
        // sync). Lessons/queue live in userData only.
        robotDataPath: path.join(app.getPath("userData"), "kelik-robot.json"),
        miniPredict: miniMod ? (text) => {
          const p = miniMod.predictKelikIntent(text);
          return { model: "Kelik Mini " + (miniMod.kelikMiniActiveVersion
              ? miniMod.kelikMiniActiveVersion() : ""),
            intent: p.intent, confidence: Math.round((p.confidence || 0) * 100),
            slots: p.slots || {}, unknown: Boolean(p.unknown) };
        } : undefined,
        describeImage: imageMod ? async (image, question, token) => {
          const parsed = imageMod.parseAttachedImage(image);
          // "jahan red color hai uder mouse point karo": find the
          // spot, chat shows the image with Kelik's cursor on it.
          const pointAsk = imagePointMod ? imagePointMod.parsePointRequest(question) : null;
          if (pointAsk) {
            let point = null;
            if (pointAsk.colour) {
              point = imagePointMod.colourPointInImage(parsed, pointAsk.colour)
                || imagePointMod.clientColourPoint(image && image.colourPoints && image.colourPoints[pointAsk.colour], pointAsk.colour);
            }
            if (!point) {
              const vision = await imageMod.describeImage(loadNorm(), parsed,
                imagePointMod.POINT_VISION_QUESTION(question), { accountToken: token });
              point = vision.ok ? imagePointMod.parseVisionPoint(vision.answer) : null;
              if (!point) return { ok: false, route: vision.route,
                answer: pointAsk.colour
                  ? `I looked, but I could not find any ${pointAsk.colour} spot in this image to point at.`
                  : "I looked, but I could not find that spot in this image to point at." };
            }
            const urdu = false;
            return { ok: true, route: point.route, point,
              answer: urdu ? "Ye raha, cursor wahi rakh diya hai jahan kaha tha."
                           : "There — my cursor is on the spot you asked for." };
          }
          return imageMod.describeImage(loadNorm(), parsed, question, { accountToken: token });
        } : undefined,
        // "Tasveer banao ...": user's own API key first, then
        // Cloudflare Workers AI (login). Saved on this PC in
        // generated-images, ready to use in a website.
        generateImage: imageGenMod ? async (text, token) =>
          imageGenMod.generateImageFromChat(loadNorm(), text, {
            accountToken: token,
            saveDir: path.join(app.getPath("userData"), "generated-images"),
          }) : undefined,
        // Painting: same image route, direct prompt; the brush
        // then paints the generated picture on the chat canvas.
        paintImage: imageGenMod && imageGenMod.generateImageForPrompt ? async (prompt, token) =>
          imageGenMod.generateImageForPrompt(loadNorm(),
            prompt + ", detailed painting, clear subject, full subject visible, rich colour",
            { accountToken: token }) : undefined,
        applyLearned: learningMod ? (text) => {
          const s = loadNorm();
          return s.learning && s.learning.enabled ? learningMod.applyLearned(text, s.learning.corrections || []) : text;
        } : undefined,
        screenNote: learningMod ? (text) => {
          const s = loadNorm();
          if (!s.screenLearning || !s.screenLearning.enabled) return;
          // Foreground window = what Zain is actually doing in
          // Chrome/desktop, not Kelik Browser's guest title.
          activeWindowTitle().then((title) => {
            const cur = loadNorm();
            if (!cur.screenLearning || !cur.screenLearning.enabled) return;
            cur.screenLearning.notes = learningMod.addScreenNote(cur.screenLearning.notes || [], text, title || "");
            saveSettings(cur);
          }).catch(() => {});
        } : undefined,
        // Not-done list teaching: phrase that failed on its first
        // route and worked via the alternate goes straight there.
        learningSummary: learningMod && learningMod.learningSummary ? () => {
          const s = loadNorm();
          return learningMod.learningSummary({
            corrections: (s.learning && s.learning.corrections) || [],
            history: (s.learning && s.learning.history) || [],
            notes: (s.screenLearning && s.screenLearning.notes) || [],
          });
        } : undefined,
        repeatedFailure: learningMod && learningMod.repeatedFailureAdvice ? (heard, plan) => {
          const s = loadNorm();
          if (!s.learning || !s.learning.enabled || !plan) return null;
          const r = learningMod.repeatedFailureAdvice(s.learning.history || [], heard, plan.kind);
          return r ? r.advice : null;
        } : undefined,
        learnedRoute: learningMod && learningMod.applyLearnedRoute ? (plan, heard) => {
          const s = loadNorm();
          return s.learning && s.learning.enabled
            ? learningMod.applyLearnedRoute(plan, heard, s.learning.history || []) : plan;
        } : undefined,
        replay: learningMod ? async (text) => {
          if (!learningMod.isReplayRequest(text)) return null;
          const s = loadNorm();
          const notes = (s.screenLearning && s.screenLearning.notes) || [];
          // Yesterday's successful noted workflow, in order —
          // screen notes first, command history as fallback.
          // Failed/not-done steps and today's work are excluded.
          const commands = learningMod.workflowToRepeat
            ? learningMod.workflowToRepeat(notes, (s.learning && s.learning.history) || [])
            : [];
          if (!commands.length) {
            return { reply: "I have no noted work from yesterday yet, so there is nothing to repeat. Turn on Learn from my screen in Settings, do the work once, then ask me again tomorrow.", execution: null, needsPermission: false, readyToRun: false, plan: { kind: "status", request: text, summary: "Nothing to replay yet." }, card: null };
          }
          const done = [];
          let allOk = true;
          for (const cmd of commands) {
            const voice = await loadVoiceModule();
            const corrected = s.learning && s.learning.enabled
              ? learningMod.applyLearned(cmd, s.learning.corrections || []) : cmd;
            const turn = voice.handleVoiceUtterance(voice.createVoiceSession(), corrected);
            if (turn.readyToRun && turn.plan) {
              const outcome = learningMod.runWithAlternateRetry
                ? await learningMod.runWithAlternateRetry(turn.plan, runApprovedPlan)
                : { result: await runApprovedPlan(turn.plan), retried: false };
              const r = outcome.result;
              if (!r.ok) allOk = false;
              done.push(`${cmd}: ${r.ok ? (outcome.retried ? "done (another way)" : "done") : r.message}`);
            } else { allOk = false; done.push(`${cmd}: skipped (${turn.plan.kind})`); }
          }
          return { reply: `Doing what you did yesterday: ${commands.join("; ")}. ${done.join("; ")}`, execution: { ok: allOk, message: done.join("; ") }, needsPermission: false, readyToRun: false, plan: { kind: "status", request: text, summary: "Replayed learned workflow." }, card: null };
        } : undefined,
        noteCommand: learningMod ? (note, token) => {
          flushTaskEvents(token);
          const s = loadNorm();
          if (!s.learning || !s.learning.enabled) return;
          s.learning.history = learningMod.addCommandNote(s.learning.history || [], note);
          saveSettings(s);
          if (s.screenLearning && s.screenLearning.enabled) {
            activeWindowTitle().then((title) => {
              const cur = loadNorm();
              if (!cur.screenLearning || !cur.screenLearning.enabled) return;
              cur.screenLearning.notes = learningMod.addScreenNote(
                cur.screenLearning.notes || [], note.heard, title || "", Date.now(),
                { action: note.understood, result: note.result, ok: note.ok });
              saveSettings(cur);
            }).catch(() => {});
          }
          if (learningLoopMod) {
            shareSignal(learningLoopMod.buildOutcomeSignal(
              note.heard, note.understood, note.ok, Boolean(s.learning.shareSignals)), token);
          }
        } : undefined,
        learn: learningMod ? (correction, token) => {
          const s = loadNorm();
          if (!s.learning || !s.learning.enabled) return;
          s.learning.corrections = learningMod.learnCorrection(s.learning.corrections || [], correction.heard, correction.meant);
          saveSettings(s);
          if (learningLoopMod) {
            shareSignal(learningLoopMod.buildCorrectionSignal(
              correction.heard, correction.meant, Boolean(s.learning.shareSignals)), token);
          }
        } : undefined,
        speak: speakMod ? (text, preview) => {
          const v = { ...(loadNorm().voice || {}), ...(preview || {}) };
          // Preview may carry a freshly typed Azure key; a blank
          // one keeps the saved key. Keys never leave this PC
          // except to Azure itself when the user chose Azure.
          if (!v.azureKey || v.azureKey === "__REMOVE__") v.azureKey = (loadNorm().voice || {}).azureKey;
          return speakMod.speakOnce(text, v);
        } : undefined,
        listVoices: speakMod && speakMod.listVoices ? () => speakMod.listVoices({ language: (loadNorm().voice || {}).language }) : undefined,
        stopSpeak: speakMod && speakMod.stopSpeaking ? () => speakMod.stopSpeaking() : undefined,
        // Offline Whisper hearing engine (first-run download,
        // cached in userData). Falls back to Windows recognizer
        // in the page if this is missing or fails.
        engine: whisperMod ? (() => {
          const spec = () => whisperMod.whisperSpec ? whisperMod.whisperSpec((loadNorm().voice || {}).hearing) : undefined;
          return {
            // Status check = voice page loading: warm the persistent
            // whisper-server so the model is loaded before first speech.
            status: () => { if (whisperMod.warmWhisperServer) whisperMod.warmWhisperServer(hearingDir, undefined, spec()).catch(() => {}); return whisperMod.engineStatus(hearingDir, undefined, spec()); },
            install: (onProgress) => whisperMod.installWhisperEngine(hearingDir, { onProgress, spec: spec() }),
            transcribe: (wav, opts) => whisperMod.transcribeWav(hearingDir, wav, { ...(opts || {}), spec: spec() }),
          };
        })() : undefined,
        // Real agent: model brain + screen + mouse/keyboard.
        // No model configured -> handled:false -> shortcuts +
        // an honest note on how to add a free Gemini/Groq key.
        runAgent: brainMod ? async (goal, task) => {
          const host = createAgentHost({
            webSearch: backendWebSearch,
            captureScreen: captureScreenForAgent,
            openExternal: openInKelikBrowser,
            chromeRunning,
            browserPage,
            browserControl,
            trashItem: (file) => shell.trashItem(file),
            showMessage: (title, message, detail) =>
              dialog.showMessageBox(mainWindow || undefined, { type: "info", title, message, detail }),
            confirmRisky: async (action) => {
              const answer = await dialog.showMessageBox(mainWindow || undefined, {
                type: "question", buttons: ["Allow once", "Deny"], defaultId: 1,
                title: "Kelik agent — risky step",
                message: `Allow Kelik to ${String(action.tool).replace(/_/g, " ")}?`,
                detail: String(action.text || action.target || action.say || "This step can change or remove things on your PC. Kelik asks again next time."),
              });
              return answer.response === 0;
            },
            onStep: (step) => { notify("Kelik agent", `Step ${step.n}: ${step.message}`.slice(0, 180));
              overlayUpdate({ mode: browserControl.userHasControl() ? "paused" : "working",
                step: browserControl.userHasControl() ? "You have control"
                  : (englishStep(step.message) || `Step ${step.n}`),
                taskId: task ? task.id : null, clientTaskId: task ? task.clientId : null }); },
          });
          overlayShow({ mode: "working", step: "On your PC",
            taskId: task ? task.id : null, clientTaskId: task ? task.clientId : null });
          try {
            const result = await brainMod.runKelikAgent(goal, loadNorm(), host,
              { signal: task ? task.signal : undefined });
            if (result.handled) notify(result.ok ? "Kelik finished" : "Kelik agent", result.message.slice(0, 180));
            return result;
          } finally { overlayRefreshAfterTask(task ? task.id : null); }
        } : undefined,
      });
      localUrl = await listenLocal(server);
    } catch (err) {
      getErrorLog().log("desktop", "startup_failed", err);
      dialog.showErrorBox("Kelik could not start", cleanUserError(err));
      app.quit();
      return;
    }
    createWindow();
    buildTray();
    try { globalShortcut.register(loadSettings().shortcut || SHORTCUT, showWindow); } catch {}
    try { globalShortcut.register("CommandOrControl+Shift+L", () => {
      const s = loadSettings();
      s.screenLearning = s.screenLearning || { enabled: false, notes: [] };
      s.screenLearning.enabled = !s.screenLearning.enabled;
      saveSettings(s);
      notify("Kelik learning", s.screenLearning.enabled ? "Learning from your whole screen is ON (this PC only). Ctrl+Shift+L stops it." : "Screen learning is OFF.");
    }); } catch {}
    notify("Kelik is ready", `Press ${SHORTCUT} anywhere, then speak English.`);
    checkForUpdates(false);
    app.on("activate", showWindow);
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => { try { globalShortcut.unregisterAll(); } catch {}
    if (overlayPill) overlayPill.destroy();
    if (server) server.close();
  });
}
