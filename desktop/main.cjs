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
const { app, BrowserWindow, Menu, Notification, Tray, desktopCapturer, dialog, globalShortcut, nativeImage, session, shell } = require("electron");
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
function loadSettings() { try { return JSON.parse(readFileSync(settingsFile(), "utf8")); } catch { return {}; } }
function saveSettings(next) { try { mkdirSync(app.getPath("userData"), { recursive: true }); writeFileSync(settingsFile(), JSON.stringify(next, null, 2)); } catch {} }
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
async function runApprovedPlan(plan) {
  // Only runs after the permission card was allowed. Real
  // execution on this computer; honest failure messages.
  try {
    const result = await executePlan(plan, {
      openExternal: (url) => shell.openExternal(url),
      trashItem: (file) => shell.trashItem(file),
      showMessage: (title, message, detail) =>
        dialog.showMessageBox(mainWindow || undefined, { type: "info", title, message, detail }),
      captureScreen,
      listNetworkDevices,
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
    },
  });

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
      const brainMod = await loadAgentModule("brain.js");
      const normalize = settingsMod ? settingsMod.normalizeSettings : (x) => x;
      const loadNorm = () => normalize(loadSettings());
      server = createKelikDesktopServer(voice, kelikVersion(), runApprovedPlan, {
        settingsHtml: settingsPage ? settingsPage.settingsHtml : undefined,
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
        speak: speakMod ? (text) => speakMod.speakOnce(text) : undefined,
        // Real agent: model brain + screen + mouse/keyboard.
        // No model configured -> handled:false -> shortcuts +
        // an honest note on how to add a free Gemini/Groq key.
        runAgent: brainMod ? async (goal) => {
          const host = createAgentHost({
            captureScreen: captureScreenForAgent,
            openExternal: (url) => shell.openExternal(url),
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
