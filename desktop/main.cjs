"use strict";
/**
 * Kelik desktop app (3.20.30).
 *
 * One window, named Kelik, showing the Kelik Voice interface:
 * tap the microphone, speak English, Kelik answers out loud and
 * asks permission (Allow once / This session / Always / Deny)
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
const { app, BrowserWindow, Menu, Tray, dialog, nativeImage, session, shell } = require("electron");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createKelikDesktopServer, listenLocal } = require("./server.cjs");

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

function buildMenu() {
  const template = [
    {
      label: APP_NAME,
      submenu: [
        { label: "Open Kelik Voice", click: showWindow },
        { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => mainWindow && mainWindow.reload() },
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
      server = createKelikDesktopServer(voice, kelikVersion());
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
    app.on("activate", showWindow);
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => {
    if (server) server.close();
  });
}
