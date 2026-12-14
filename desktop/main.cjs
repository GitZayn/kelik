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
const { app, BrowserWindow, WebContentsView, ipcMain, Menu, Notification, Tray, desktopCapturer, dialog, globalShortcut, nativeImage, safeStorage, session, shell } = require("electron");
const { execFile } = require("node:child_process");
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createKelikDesktopServer, listenLocal } = require("./server.cjs");
const { executePlan } = require("./execute.cjs");
const { createAgentHost } = require("./agent-host.cjs");

const APP_NAME = "Kelik";
app.setName(APP_NAME);

let mainWindow = null;
let browserWindow = null;
let browserGuest = null;
let browserPanel = null;
let browserPanelWidth = 0.65; // fraction of main window width
let tray = null;
let server = null;
let localUrl = null;

/** Where the built voice interface can live, in priority order. */
function voiceModuleCandidates() {
  const candidates = [];
  if (process.env.KELIK_HOME) {
    candidates.push(path.join(process.env.KELIK_HOME, "dist", "agent", "voice-interface.js"));
  }
  // Packaged app: electron-builder copies dist/agent next to the app.
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, "kelik", "dist", "agent", "voice-interface.js"));
  }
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
    const parsed = new URL(url);
    return parsed.protocol === "http:" && (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");
  } catch {
    return false;
  }
}

/**
 * Microphone: only the local Kelik page may ask, and only for
 * audio. Everything else (camera, location, notifications,
 * clipboard, ...) is denied without a prompt.
 */
function guardPermissions() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const url = (details && details.requestingUrl) || webContents.getURL();
    const audioOnly =
      !details || !Array.isArray(details.mediaTypes) || details.mediaTypes.every((t) => t === "audio");
    callback(permission === "media" && audioOnly && isLocalUrl(url));
  });
  ses.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    return permission === "media" && isLocalUrl(requestingOrigin || "");
  });
}

function iconPath() {
  return path.join(__dirname, "assets", "icon.png");
}


const SHORTCUT = "CmdOrCtrl+Shift+K";
function notify(title, body) { try { if (Notification.isSupported()) new Notification({ title, body }).show(); } catch {} }
function settingsFile() { return path.join(app.getPath("userData"), "kelik-settings.json"); }
function loadSettings() {
  try {
    const parsed = JSON.parse(readFileSync(settingsFile(), "utf8"));
    // Secure entry: the API key is stored OS-encrypted
    // (Electron safeStorage: DPAPI on Windows, Keychain on
    // macOS) when available. Decrypt only in memory here.
    if (parsed && parsed.model && parsed.model.apiKeyEnc && safeStorage.isEncryptionAvailable()) {
      try {
        parsed.model.apiKey = safeStorage.decryptString(Buffer.from(parsed.model.apiKeyEnc, "base64"));
      } catch { /* key unreadable on this PC: treat as not saved */ }
      delete parsed.model.apiKeyEnc;
    }
    return parsed;
  } catch { return {}; }
}
function saveSettings(next) {
  try {
    mkdirSync(app.getPath("userData"), { recursive: true });
    const copy = JSON.parse(JSON.stringify(next || {}));
    if (copy.model && copy.model.apiKey && safeStorage.isEncryptionAvailable()) {
      copy.model.apiKeyEnc = safeStorage.encryptString(String(copy.model.apiKey)).toString("base64");
      delete copy.model.apiKey; // never plain text on disk when OS encryption exists
    }
    writeFileSync(settingsFile(), JSON.stringify(copy, null, 2));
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
/** Voice/chat content reflows into the space left of the panel:
 * no overlap, no cut text. Padding-right = panel width shifts
 * the centred column into the remaining left space. */
function reflowMainContent(panelWidth) {
  if (!mainWindow) return;
  const px = panelWidth > 0 ? panelWidth + 16 : 16;
  mainWindow.webContents.executeJavaScript(
    `document.body.style.boxSizing="border-box";document.body.style.paddingRight="${px}px";document.documentElement.style.overflowX="hidden";`,
  ).catch(() => {});
}
function layoutBrowserPanel() {
  if (!browserPanel || !mainWindow) return;
  const [w, h] = mainWindow.getContentSize();
  const pw = Math.max(360, Math.min(w - 360, Math.round(w * browserPanelWidth)));
  browserPanel.setBounds({ x: w - pw, y: 0, width: pw, height: h });
  reflowMainContent(pw);
}
function closeKelikBrowserPanel() {
  if (browserPanel && mainWindow) {
    try { mainWindow.contentView.removeChildView(browserPanel); } catch {}
    try { browserPanel.webContents.close(); } catch {}
  }
  browserPanel = null; browserGuest = null;
  reflowMainContent(0);
}
function openKelikBrowser(url) {
  const target = /^https?:\/\//i.test(String(url || "")) ? String(url) : "https://www.google.com";
  showWindow();
  if (!mainWindow) return false;
  const [w] = mainWindow.getSize();
  if (w < 1320) mainWindow.setSize(1500, Math.max(780, mainWindow.getSize()[1]));
  if (!browserPanel) {
    browserPanel = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true, nodeIntegration: false, sandbox: true,
        webviewTag: true,
      },
    });
    browserPanel.webContents.on("did-attach-webview", (_event, guest) => {
      browserGuest = guest;
      guest.setWindowOpenHandler(({ url: popup }) => {
        if (/^https?:\/\//.test(popup)) openKelikBrowser(popup);
        return { action: "deny" };
      });
    });
    mainWindow.contentView.addChildView(browserPanel);
    layoutBrowserPanel();
    if (localUrl) browserPanel.webContents.loadURL(localUrl + "browser?url=" + encodeURIComponent(target));
  } else {
    layoutBrowserPanel();
    if (browserGuest) browserGuest.loadURL(target).catch(() => {});
    else if (localUrl) browserPanel.webContents.loadURL(localUrl + "browser?url=" + encodeURIComponent(target));
  }
  mainWindow.focus();
  return true;
}
ipcMain.on("kelik:browser-panel", (_event, msg) => {
  if (!msg) return;
  if (msg.action === "close") closeKelikBrowserPanel();
  if (msg.action === "resize" && typeof msg.deltaX === "number" && mainWindow) {
    const [w] = mainWindow.getContentSize();
    browserPanelWidth = Math.max(0.3, Math.min(0.75, browserPanelWidth - msg.deltaX / Math.max(1, w)));
    layoutBrowserPanel();
  }
});

/** Agent page access inside Kelik Browser (title/text/click/type). */
const browserPage = {
  async text() {
    if (!browserGuest) throw new Error("Kelik Browser is not open.");
    const out = await browserGuest.executeJavaScript(
      "({title: document.title, url: location.href, text: (document.body ? document.body.innerText : '').slice(0, 6000)})");
    return `Page: ${out.title} (${out.url})\n${out.text}`;
  },
  async clickText(want) {
    if (!browserGuest || !want) return false;
    // Kelik's own cursor inside the page: glide to the element,
    // show what is about to be clicked, pause so the user can
    // press Stop Kelik, then click. The real Windows mouse is
    // never moved for Kelik Browser work.
    const script = "(async function(w){"
      + "var els=[].slice.call(document.querySelectorAll('a,button,[role=button],input[type=submit]'));"
      + "var el=els.find(function(e){return ((e.innerText||e.value||'').trim().toLowerCase())===w.toLowerCase()})"
      + "||els.find(function(e){return ((e.innerText||e.value||'').toLowerCase()).indexOf(w.toLowerCase())!==-1});"
      + "if(!el)return false;"
      + "el.scrollIntoView({block:'center'});"
      + "var r=el.getBoundingClientRect();"
      + "var c=document.getElementById('kelik-cursor');"
      + "if(!c){c=document.createElement('div');c.id='kelik-cursor';"
      + "c.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:left .55s ease,top .55s ease';"
      + "c.innerHTML='<svg viewBox=\"0 0 24 24\" width=\"24\" height=\"24\"><path d=\"M4 2 L20 12 L12 13 L9 21 Z\" fill=\"#04aa6d\" stroke=\"#fff\" stroke-width=\"1.5\"/></svg>"
      + "<span style=\"position:absolute;left:19px;top:15px;background:#04aa6d;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;white-space:nowrap\"></span>';"
      + "document.body.appendChild(c);}"
      + "c.querySelector('span').textContent='Kelik: click '+(el.innerText||el.value||w).trim().slice(0,40);"
      + "c.style.display='block';"
      + "requestAnimationFrame(function(){c.style.left=(r.left+r.width/2)+'px';c.style.top=(r.top+r.height/2)+'px';});"
      + "await new Promise(function(res){setTimeout(res,750)});"
      + "if(window.__kelikStop){window.__kelikStop=false;c.style.display='none';return false;}"
      + "el.click();"
      + "setTimeout(function(){c.style.display='none'},600);"
      + "return true;})(" + JSON.stringify(String(want)) + ")";
    return Boolean(await browserGuest.executeJavaScript(script));
  },
  async clickVideo() {
    if (!browserGuest) return false;
    const script = "(async function(){"
      + "var el=document.querySelector('a#thumbnail[href*=\\'/watch\\'],ytd-thumbnail a,a[href*=\\'/watch?v=\\'],a[href*=\\'/shorts/\\'],video');"
      + "if(!el)return false;"
      + "el.scrollIntoView({block:'center'});"
      + "var r=el.getBoundingClientRect();"
      + "var c=document.getElementById('kelik-cursor');"
      + "if(!c){c=document.createElement('div');c.id='kelik-cursor';"
      + "c.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:left .55s ease,top .55s ease';"
      + "c.innerHTML='<svg viewBox=\"0 0 24 24\" width=\"24\" height=\"24\"><path d=\"M4 2 L20 12 L12 13 L9 21 Z\" fill=\"#04aa6d\" stroke=\"#fff\" stroke-width=\"1.5\"/></svg>"
      + "<span style=\"position:absolute;left:19px;top:15px;background:#04aa6d;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;white-space:nowrap\"></span>';"
      + "document.body.appendChild(c);}"
      + "c.querySelector('span').textContent='Kelik: click video';c.style.display='block';"
      + "requestAnimationFrame(function(){c.style.left=(r.left+r.width/2)+'px';c.style.top=(r.top+r.height/2)+'px';});"
      + "await new Promise(function(res){setTimeout(res,750)});"
      + "if(window.__kelikStop){window.__kelikStop=false;c.style.display='none';return false;}"
      + "el.click();setTimeout(function(){c.style.display='none'},600);return true;})()";
    return Boolean(await browserGuest.executeJavaScript(script));
  },
  async typeInPage(text) {
    if (!browserGuest || !text) return false;
    const script = "(function(t){var el=document.activeElement;"
      + "if(!el||!/INPUT|TEXTAREA/.test(el.tagName)||el.type==='password')return false;"
      + "el.focus();document.execCommand('selectAll',false,null);"
      + "return document.execCommand('insertText',false,t);})("
      + JSON.stringify(String(text)) + ")";
    return Boolean(await browserGuest.executeJavaScript(script));
  },
};

/** Open a URL where Settings -> Browser says: Kelik Browser
 * (default), Chrome, Edge, or the system browser. */
function openUrlRouted(url) {
  let choice = "kelik";
  try { choice = String(loadSettings().browser || "kelik").toLowerCase(); } catch {}
  if (choice === "kelik") { openKelikBrowser(url); return; }
  if (choice === "chrome" || choice === "edge") {
    const exe = choice === "chrome" ? "chrome" : "msedge";
    execFile(exe, [url], { timeout: 8000 }, (err) => { if (err) shell.openExternal(url); });
    return;
  }
  shell.openExternal(url);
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
async function screenLearnTick() {
  try {
    const s = loadSettings();
    if (!s.screenLearning || !s.screenLearning.enabled) return;
    const title = await activeWindowTitle();
    if (/\b(password|log ?in|sign ?in|bank|payment|checkout|card|otp|pin)\b/i.test(title)) return;
    if (title && title !== lastScreenTitle) {
      lastScreenTitle = title;
      s.screenLearning.notes = [{ at: Date.now(), text: `Working in: ${title}`, windowTitle: title }, ...(s.screenLearning.notes || [])].slice(0, 200);
      saveSettings(s);
    }
    const shot = await captureScreenForAgent();
    if (!shot) return;
    const dir = path.join(app.getPath("userData"), "screen-notes");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `screen-${Date.now()}.png`), Buffer.from(shot.base64, "base64"));
    // Cap stored screenshots at 50, oldest deleted first.
    const { readdirSync, unlinkSync, statSync } = require("node:fs");
    const files = readdirSync(dir).filter((f) => f.endsWith(".png"))
      .sort((a, b) => statSync(path.join(dir, a)).mtimeMs - statSync(path.join(dir, b)).mtimeMs);
    while (files.length > 50) { try { unlinkSync(path.join(dir, files.shift())); } catch { break; } }
  } catch {}
}
function startScreenLearning() {
  if (screenLearnTimer) return;
  screenLearnTimer = setInterval(screenLearnTick, 30000);
}

async function runApprovedPlan(plan) {
  // Only runs after the permission card was allowed. Real
  // execution on this computer; honest failure messages.
  try {
    const result = await executePlan(plan, {
      openExternal: openUrlRouted,
      trashItem: (file) => shell.trashItem(file),
      showMessage: (title, message, detail) =>
        dialog.showMessageBox(mainWindow || undefined, { type: "info", title, message, detail }),
      captureScreen,
      listNetworkDevices,
      browserPage,
    });
    notify(result.ok ? "Kelik finished" : "Kelik could not do that", result.message);
    return result;
  } catch (error) {
    const message = String((error && error.message) || error);
    notify("Kelik could not do that", message);
    return { ok: false, message };
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 780,
    minWidth: 420,
    minHeight: 560,
    title: APP_NAME,
    icon: iconPath(),
    backgroundColor: "#0b1220",
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
    },
  });
  mainWindow.on("resize", layoutBrowserPanel);

  // The window only ever shows the local Kelik page. Links that
  // point outside open in the system browser, never inside Kelik.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !isLocalUrl(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isLocalUrl(url)) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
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
    try {
      const voice = await loadVoiceModule();
      const settingsMod = await loadAgentModule("settings.js");
      const settingsPage = await loadAgentModule("settings-page.js");
      const listenMod = await loadAgentModule("listen.js");
      const speakMod = await loadAgentModule("speak.js");
      const whisperMod = await loadAgentModule("whisper.js");
      const browserPageMod = await loadAgentModule("browser-page.js");
      const webAnswerMod = await loadAgentModule("web-answer.js");
      const learningMod = await loadAgentModule("learning.js");
      const hearingDir = path.join(app.getPath("userData"), "hearing-engine");
      const brainMod = await loadAgentModule("brain.js");
      const normalize = settingsMod ? settingsMod.normalizeSettings : (x) => x;
      const loadNorm = () => normalize(loadSettings());
      startScreenLearning();
      server = createKelikDesktopServer(voice, kelikVersion(), runApprovedPlan, {
        settingsHtml: settingsPage ? settingsPage.settingsHtml : undefined,
        browserHtml: browserPageMod ? browserPageMod.kelikBrowserHtml : undefined,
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
        listen: listenMod ? (language) => listenMod.listenOnce({ language }) : undefined,
        testApi: brainMod && brainMod.testModelApi ? () => brainMod.testModelApi(loadNorm()) : undefined,
        webAnswer: webAnswerMod ? async (text) => webAnswerMod.isKnowledgeQuestion(text) ? webAnswerMod.answerFromWeb(text) : null : undefined,
        applyLearned: learningMod ? (text) => {
          const s = loadNorm();
          return s.learning && s.learning.enabled ? learningMod.applyLearned(text, s.learning.corrections || []) : text;
        } : undefined,
        screenNote: learningMod ? (text) => {
          const s = loadNorm();
          if (!s.screenLearning || !s.screenLearning.enabled) return;
          const title = browserGuest ? browserGuest.getTitle() : "";
          s.screenLearning.notes = learningMod.addScreenNote(s.screenLearning.notes || [], text, title);
          saveSettings(s);
        } : undefined,
        replay: learningMod ? async (text) => {
          if (!learningMod.isReplayRequest(text)) return null;
          const s = loadNorm();
          const notes = (s.screenLearning && s.screenLearning.notes) || [];
          const commands = notes.map((n) => n.text).filter((t) => !learningMod.isReplayRequest(t)).slice(0, 5).reverse();
          if (!commands.length) {
            return { reply: "I have no screen notes yet, so there is nothing to repeat. Turn on Learn from my screen in Settings, do the work once, then ask me again.", execution: null, needsPermission: false, readyToRun: false, plan: { kind: "status", request: text, summary: "Nothing to replay yet." }, card: null };
          }
          const done = [];
          for (const cmd of commands) {
            const voice = await loadVoiceModule();
            const turn = voice.handleVoiceUtterance(voice.createVoiceSession(), cmd);
            if (turn.readyToRun && turn.plan) {
              const r = await runApprovedPlan(turn.plan);
              done.push(`${cmd}: ${r.ok ? "done" : r.message}`);
            } else done.push(`${cmd}: skipped (${turn.plan.kind})`);
          }
          return { reply: `Doing what you did before. ${done.join("; ")}`, execution: { ok: true, message: done.join("; ") }, needsPermission: false, readyToRun: false, plan: { kind: "status", request: text, summary: "Replayed learned workflow." }, card: null };
        } : undefined,
        noteCommand: learningMod ? (note) => {
          const s = loadNorm();
          if (!s.learning || !s.learning.enabled) return;
          s.learning.history = learningMod.addCommandNote(s.learning.history || [], note);
          saveSettings(s);
        } : undefined,
        learn: learningMod ? (correction) => {
          const s = loadNorm();
          if (!s.learning || !s.learning.enabled) return;
          s.learning.corrections = learningMod.learnCorrection(s.learning.corrections || [], correction.heard, correction.meant);
          saveSettings(s);
        } : undefined,
        speak: speakMod ? (text) => speakMod.speakOnce(text) : undefined,
        stopSpeak: speakMod && speakMod.stopSpeaking ? () => speakMod.stopSpeaking() : undefined,
        // Offline Whisper hearing engine (first-run download,
        // cached in userData). Falls back to Windows recognizer
        // in the page if this is missing or fails.
        engine: whisperMod ? {
          status: () => whisperMod.engineStatus(hearingDir),
          install: (onProgress) => whisperMod.installWhisperEngine(hearingDir, { onProgress }),
          transcribe: (wav) => whisperMod.transcribeWav(hearingDir, wav),
        } : undefined,
        // Real agent: model brain + screen + mouse/keyboard.
        // No model configured -> handled:false -> shortcuts +
        // an honest note on how to add a free Gemini/Groq key.
        runAgent: brainMod ? async (goal) => {
          const host = createAgentHost({
            captureScreen: captureScreenForAgent,
            openExternal: openUrlRouted,
            browserPage,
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
            onStep: (step) => notify("Kelik agent", `Step ${step.n}: ${step.message}`.slice(0, 180)),
          });
          const result = await brainMod.runKelikAgent(goal, loadNorm(), host);
          if (result.handled) notify(result.ok ? "Kelik finished" : "Kelik agent", result.message.slice(0, 180));
          return result;
        } : undefined,
      });
      localUrl = await listenLocal(server);
    } catch (err) {
      dialog.showErrorBox(
        "Kelik could not start",
        err && err.message ? err.message : "Kelik could not start its local voice interface.",
      );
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
    if (server) server.close();
  });
}
