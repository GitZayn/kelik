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
const { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createKelikDesktopServer, listenLocal } = require("./server.cjs");
const { executePlan } = require("./execute.cjs");
const { createAgentHost } = require("./agent-host.cjs");
const { createBrowserControl, PAUSED_MESSAGE } = require("./browser-control.cjs");
const { createErrorLog, cleanUserError } = require("./error-log.cjs");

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
process.on("uncaughtException", (e) => { getErrorLog().log("desktop", "uncaught_exception", e); });
process.on("unhandledRejection", (e) => { getErrorLog().log("desktop", "unhandled_rejection", e); });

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
    const parsed = new URL(url);
    return parsed.protocol === "http:" && (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");
  } catch {
    return false;
  }
}

/**
 * Microphone + camera: only the local Kelik page may ask, and
 * only for audio (call) or video (camera mode, user taps the
 * camera button first — never auto-started). Everything else
 * (location, notifications, clipboard, ...) is denied, and
 * any website in Kelik Browser gets no media permission.
 */
function guardPermissions() {
  const ses = session.defaultSession;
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
  notify("Kelik Browser", owner === "user"
    ? "You have control. Kelik is paused in the browser."
    : "Kelik has control again — continuing from the same page.");
  return state;
}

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
  browserControl.giveControl(null);
  reflowMainContent(0);
}
let lastBrowserUrl = "";
function rememberBrowserUrl(u) {
  if (!/^https?:\/\//i.test(String(u || ""))) return;
  lastBrowserUrl = String(u);
  try { const s = loadSettings(); s.lastBrowserUrl = lastBrowserUrl; saveSettings(s); } catch {}
}
function openKelikBrowser(url) {
  // User has control: Kelik must not navigate/reload the page
  // out from under them. The command layer reports the pause.
  if (browserControl.userHasControl()) return false;
  const target = /^https?:\/\//i.test(String(url || "")) ? String(url) : "https://www.google.com";
  rememberBrowserUrl(target);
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
    guardDevTools(browserPanel.webContents);
    browserPanel.webContents.on("did-attach-webview", (_event, guest) => {
      browserGuest = guest;
      guardDevTools(guest);
      guest.on("did-navigate", (_e, u) => rememberBrowserUrl(u));
      guest.on("did-navigate-in-page", (_e, u) => rememberBrowserUrl(u));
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
    if (browserGuest) browserGuest.loadURL(target).catch(() => {});
    else if (localUrl) browserPanel.webContents.loadURL(localUrl + "browser?url=" + encodeURIComponent(target));
  }
  mainWindow.focus();
  return true;
}
ipcMain.on("kelik:browser-panel", (_event, msg) => {
  if (!msg) return;
  if (msg.action === "close") closeKelikBrowserPanel();
  if (msg.action === "take-control") setBrowserOwner("user").catch(() => {});
  if (msg.action === "give-control") setBrowserOwner("kelik").catch(() => {});
  if (msg.action === "control-state") pushBrowserControlState();
  if (msg.action === "resize" && typeof msg.deltaX === "number" && mainWindow) {
    const [w] = mainWindow.getContentSize();
    browserPanelWidth = Math.max(0.3, Math.min(0.75, browserPanelWidth - msg.deltaX / Math.max(1, w)));
    layoutBrowserPanel();
  }
});

/** Agent page access inside Kelik Browser (title/text/click/type). */
const browserPage = {
  control: browserControl,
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
    if (!browserGuest || !want) return false;
    // Find by visible text, aria-label, title or value across
    // links/buttons/roles, shadow DOM and iframes; scroll to it;
    // glide Kelik's cursor; click. Google's "Sign in" is a plain
    // <a> — text matching must catch it.
    const script = "(async function(w){"
      + "var norm=function(s){return String(s||'').toLowerCase().replace(/[-_]+/g,' ').replace(/\\s+/g,' ').trim()};"
      + "var W=norm(w);"
      + "var collect=function(root,out){try{var els=root.querySelectorAll('a,button,[role=button],[role=link],input[type=submit],input[type=button],[onclick]');"
      + "for(var i=0;i<els.length;i++)out.push(els[i]);"
      + "var all=root.querySelectorAll('*');for(var j=0;j<all.length;j++){if(all[j].shadowRoot)collect(all[j].shadowRoot,out);}}catch(e){}return out;};"
      + "var nameOf=function(e){return norm(e.innerText||e.textContent||e.value||e.getAttribute('aria-label')||e.title||e.placeholder||'');};"
      + "var ariaOf=function(e){return norm(e.getAttribute('aria-label')||e.title||'');};"
      + "var visible=function(e){try{var r=e.getBoundingClientRect();var st=getComputedStyle(e);"
      + "return r.width>0&&r.height>0&&st.display!=='none'&&st.visibility!=='hidden'&&st.opacity!=='0';}catch(x){return false;}};"
      + "var find=function(){var els=collect(document,[]);var best=null,bestScore=-1;"
      + "for(var i=0;i<els.length;i++){var e=els[i];var n=nameOf(e),a=ariaOf(e);var score=-1;"
      + "if(n===W||a===W)score=100;else if(n.indexOf(W)===0||a.indexOf(W)===0)score=80;"
      + "else if(n.indexOf(W)!==-1||a.indexOf(W)!==-1)score=60;"
      + "if(score<0)continue;if(visible(e))score+=10;"
      + "if(score>bestScore){bestScore=score;best=e;}}return best;};"
      + "var el=find();"
      + "if(!el){window.scrollTo(0,0);await new Promise(function(r){setTimeout(r,350)});el=find();}"
      + "if(!el){for(var k=0;k<3&&!el;k++){window.scrollBy(0,Math.round(innerHeight*0.8));"
      + "await new Promise(function(r){setTimeout(r,350)});el=find();}}"
      + "if(!el)return false;"
      + "el.scrollIntoView({block:'center'});"
      + "await new Promise(function(r){setTimeout(r,300)});"
      + "var r=el.getBoundingClientRect();"
      + "var c=document.getElementById('kelik-cursor');"
      + "if(!c){c=document.createElement('div');c.id='kelik-cursor';"
      + "c.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:left .55s ease,top .55s ease';"
      + "c.innerHTML='<svg viewBox=\"0 0 24 24\" width=\"24\" height=\"24\"><path d=\"M4 2 L20 12 L12 13 L9 21 Z\" fill=\"#04aa6d\" stroke=\"#fff\" stroke-width=\"1.5\"/></svg>"
      + "<span style=\"position:absolute;left:19px;top:15px;background:#04aa6d;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;white-space:nowrap\"></span>';"
      + "document.body.appendChild(c);}"
      + "c.querySelector('span').textContent='Kelik: click '+((el.innerText||el.value||w)+'').trim().slice(0,40);"
      + "c.style.display='block';"
      + "requestAnimationFrame(function(){c.style.left=(r.left+r.width/2)+'px';c.style.top=(r.top+r.height/2)+'px';});"
      + "await new Promise(function(res){setTimeout(res,750)});"
      + "if(window.__kelikUserControl||window.__kelikStop){window.__kelikStop=false;c.style.display='none';return false;}"
      + "el.focus&&el.focus();el.click();"
      + "setTimeout(function(){c.style.display='none'},600);"
      + "return true;})(" + JSON.stringify(String(want)) + ")";
    try {
      if (await browserGuest.executeJavaScript(script)) return true;
    } catch {}
    // Iframes: try every frame in the subtree.
    try {
      const frames = browserGuest.mainFrame && browserGuest.mainFrame.framesInSubtree
        ? browserGuest.mainFrame.framesInSubtree() : [];
      for (const frame of frames) {
        try { if (await frame.executeJavaScript(script)) return true; } catch {}
      }
    } catch {}
    return false;
  },
  async clickVideo() {
    return browserControl.run(() => this._clickVideo());
  },
  async _clickVideo() {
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
      + "if(window.__kelikUserControl||window.__kelikStop){window.__kelikStop=false;c.style.display='none';return false;}"
      + "el.click();setTimeout(function(){c.style.display='none'},600);return true;})()";
    return Boolean(await browserGuest.executeJavaScript(script));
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
      + "c.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:left .55s ease,top .55s ease';"
      + "c.innerHTML='<svg viewBox=\"0 0 24 24\" width=\"24\" height=\"24\"><path d=\"M4 2 L20 12 L12 13 L9 21 Z\" fill=\"#04aa6d\" stroke=\"#fff\" stroke-width=\"1.5\"/></svg>"
      + "<span style=\"position:absolute;left:19px;top:15px;background:#04aa6d;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;white-space:nowrap\"></span>';"
      + "document.body.appendChild(c);}"
      + "c.querySelector('span').textContent='Kelik: click result '+((el.innerText||'').trim().slice(0,40));"
      + "c.style.display='block';c.style.left='40px';c.style.top='40px';"
      + "requestAnimationFrame(function(){c.style.left=(r.left+Math.min(120,r.width/2))+'px';c.style.top=(r.top+r.height/2)+'px';});"
      + "await new Promise(function(res){setTimeout(res,900)});"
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
      browserControl,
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
  guardDevTools(mainWindow.webContents);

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
      const loginMod = await loadAgentModule("local-login.js");
      const accountMod = await loadAgentModule("cloud-account.js");
      const chatsMod = await loadAgentModule("chat-history.js");
      const learningLoopMod = await loadAgentModule("learning-loop.js");
      const imageMod = await loadAgentModule("image-understanding.js");
      const imageGenMod = await loadAgentModule("image-generation.js");
      const miniMod = await loadAgentModule("kelik-mini.js");
      const connectorsMod = await loadAgentModule("connectors.js");
      const errorLogMod = await loadAgentModule("error-log.js");
      // Settings helpers first: the online-Mini check below reads
      // the account URL through loadNorm() during startup, so it
      // must exist before that block runs (TDZ crash fixed here).
      const normalize = settingsMod ? settingsMod.normalizeSettings : (x) => x;
      const loadNorm = () => normalize(loadSettings());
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
      const hearingDir = path.join(app.getPath("userData"), "hearing-engine");
      const brainMod = await loadAgentModule("brain.js");
      startScreenLearning();
      server = createKelikDesktopServer(voice, kelikVersion(), runApprovedPlan, {
        // Local log always; central copy only with sharing
        // consent + login (server re-checks both).
        onError: (code, e, route, token) => {
          const entry = getErrorLog().log("desktop", code, e, route);
          const s = loadNorm();
          if (entry && errorLogMod && token && s.learning && s.learning.shareSignals) {
            errorLogMod.reportErrorCentral(entry, token, true, process.env,
              (s.account || {}).accountsUrl || "").catch(() => {});
          }
        },
        chats: chatsMod ? new chatsMod.ChatHistoryStore(path.join(app.getPath("userData"), "kelik-chats.json")) : undefined,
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
          connect: (id) => connectorsMod.startConnect(id, { env: process.env, redirectUri: "http://127.0.0.1/api/connectors/callback", state: require("node:crypto").randomBytes(16).toString("hex") }),
          disconnect: (id) => { const s = loadNorm(); if (s.connectors) delete s.connectors[id]; saveSettings(s); return { ok: true }; },
        } : undefined,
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
        onSettingsSaved: learningLoopMod ? (saved, token) => {
          if (!token) return;
          learningLoopMod.setLearningConsent(Boolean(saved.learning && saved.learning.shareSignals),
            token, process.env, (saved.account || {}).accountsUrl || "").catch(() => {});
        } : undefined,
        listen: listenMod ? (language) => listenMod.listenOnce({ language }) : undefined,
        testApi: brainMod && brainMod.testModelApi ? () => brainMod.testModelApi(loadNorm()) : undefined,
        webAnswer: webAnswerMod ? async (text) => webAnswerMod.isKnowledgeQuestion(text) ? webAnswerMod.answerFromWeb(text) : null : undefined,
        // Attached image: configured brain vision first, then
        // Kelik Accounts vision on Cloudflare (login token from
        // the HttpOnly cookie). Honest offline limit inside.
        describeImage: imageMod ? async (image, question, token) => {
          const parsed = imageMod.parseAttachedImage(image);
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
        noteCommand: learningMod ? (note, token) => {
          const s = loadNorm();
          if (!s.learning || !s.learning.enabled) return;
          s.learning.history = learningMod.addCommandNote(s.learning.history || [], note);
          saveSettings(s);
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
            onStep: (step) => notify("Kelik agent", `Step ${step.n}: ${step.message}`.slice(0, 180)),
          });
          const result = await brainMod.runKelikAgent(goal, loadNorm(), host);
          if (result.handled) notify(result.ok ? "Kelik finished" : "Kelik agent", result.message.slice(0, 180));
          return result;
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
    if (server) server.close();
  });
}
