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
const os = require("node:os");
const path = require("node:path");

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
  q = q
    .replace(/\b(in|on|inside)\s+(your|the|kelik)\s+browser\b/gi, " ")
    .replace(/\b(apne|apnay|tumhare|kelik ke)\s+browser\s+(mein|main|me)\b/gi, " ")
    .replace(/\bbrowser\s+(mein|main|me)\b/gi, " ")
    .replace(/\b(in|on|inside)\s+(youtube|you tube|spotify|chrome|google)\b/gi, " ")
    .replace(/\b(youtube|you tube|spotify|chrome)\s+(par|mein|main|me)\b/gi, " ")
    .replace(/\b(in|on|inside)\s+(the\s+)?(windows\s+|taskbar\s+)?search\s+(bar|box)\b/gi, " ")
    .replace(/\b(windows\s+|taskbar\s+)?search\s+(bar|box)\s+(mein|main|me)\b/gi, " ")
    .replace(/\b(windows|taskbar)\s+search\s+(mein|main|me|par)\b/gi, " ");
  for (let i = 0; i < 4; i++) {
    const before = q;
    q = q.replace(/^(kelik[, ]*)?(please\s+)?(search|google|find online|find|look up|look for|show me|suggest|recommend|open|play|watch|put on|listen to|chalao|lagao|kholo)(\s+(song|music|gaana|web|online))?(\s+for|\s+karo|\s+kar do|\s+me)?\s+/i, "")
      .replace(/^(for|about)\s+/i, "").trim();
    if (q === before) break;
  }
  return q.replace(/\s+(search karo|search kar do|chalao|lagao|sunao|kholo)\s*$/i, "")
    .replace(/\s+(song|music|gaana)\s*$/i, "").replace(/\s+/g, " ").trim();
}

function cleanTarget(plan) {
  return String(plan.target || plan.request || "").trim();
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
  const detail = String((r && (r.stderr || r.error)) || "").trim().split(/\r?\n/)[0].slice(0, 180);
  return detail ? ` (Windows said: ${detail})` : "";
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
    await openExternal(url);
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
 * Execute one approved plan. deps are injected for tests:
 * { platform, home, fs, execFile, openExternal, trashItem,
 *   showMessage(title, message, detail), captureScreen,
 *   listNetworkDevices }
 * Returns { ok, message } — message is shown to the user.
 */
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

  // Browser control handover: while the user owns the browser,
  // Kelik opens/navigates nothing in it. Named in-page clicks go
  // through browserPage, which pauses and resumes on give-back;
  // a fresh open/search command stops honestly instead of
  // replaying a stale navigation over the user's page.
  const browserKinds = ["open-browser", "open-website", "search-web", "play-song", "publish"];
  if (browserKinds.includes(plan.kind) && deps.browserControl
      && typeof deps.browserControl.userHasControl === "function"
      && deps.browserControl.userHasControl()) {
    return fail("You have control of the browser, so Kelik is paused and opened nothing. Press \"Give control to Kelik\" in the browser bar, then ask again — Kelik continues from the same page.");
  }

  try {
  switch (plan.kind) {
    case "play-song": {
      // Play the song, do not just show search results: find the
      // first YouTube video for the request and open it with
      // autoplay. Only if that lookup fails do we open search,
      // and then we say so plainly.
      const song = cleanQuery(plan.request && /\b(youtube|spotify|chalao|play|open|search)\b/i.test(plan.request) ? plan.request : target) || cleanQuery(target) || "Pakistani song";
      const direct = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/.exec(song);
      let videoId = direct ? direct[1] : null; let videoTitle = "";
      if (!videoId) {
        try {
          const fetchImpl = deps.fetchImpl || globalThis.fetch;
          const res = await fetchImpl(`https://www.youtube.com/results?search_query=${encodeURIComponent(song)}`, {
            headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36", "accept-language": "en-US,en;q=0.9" },
          });
          const html = await res.text();
          const pick = pickSongVideo(html, song);
          if (pick) { videoId = pick.id; videoTitle = pick.title; }
        } catch { /* fall through to search */ }
      }
      if (videoId) {
        const opened = await openUrl(openExternal, `https://www.youtube.com/watch?v=${videoId}&autoplay=1`);
        return opened.ok
          ? done(`Playing ${videoTitle || song} on YouTube now.`)
          : fail(`I found ${song} but could not open your browser (${opened.error}). Nothing was played.`);
      }
      const opened = await openUrl(openExternal, `https://www.youtube.com/results?search_query=${encodeURIComponent(song)}`);
      return opened.ok
        ? done(`I could not start ${song} automatically, so I opened YouTube search for it. Tap the song to play it.`)
        : fail(`I could not open your browser (${opened.error}). Nothing was played.`);
    }
    case "open-browser": {
      const url = /^https?:\/\//i.test(target) ? target : "https://www.google.com";
      const opened = await openUrl(openExternal, url);
      return opened.ok ? done("Opening Kelik Browser.") : fail(`I could not open Kelik Browser (${opened.error}).`);
    }
    case "open-website": {
      const url = /^https?:\/\//i.test(target) ? target : `https://${target.replace(/^www\./i, "www.")}`;
      if (!/\./.test(url)) return fail(`I could not tell which website “${target}” is. Say the full address, like youtube.com.`);
      const opened = await openUrl(openExternal, url);
      return opened.ok ? done(`Opening ${url} in your browser.`) : fail(`I could not open ${url} (${opened.error}).`);
    }
    case "search-web": {
      // Target is the query already ("best hotel near me");
      // cleanQuery still strips a whole-prompt target.
      const cleaned = cleanQuery(target) || cleanQuery(plan.request);
      if (!cleaned) return fail(/\b(karo|kya|batao|dhundo)\b/i.test(plan.request||"") ? "Kya search karun? Bas naam bata do." : "What should I search for? Just tell me the name.");
      const q = encodeURIComponent(cleaned);
      const opened = await openUrl(openExternal, `https://www.google.com/search?q=${q}`);
      return opened.ok ? done(`Searching for ${cleaned} in Kelik Browser.`) : fail(`I could not open your browser (${opened.error}).`);
    }
    case "windows-search": {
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
    case "open-app": {
      const name = target.toLowerCase().replace(/^the\s+/, "").trim();
      if (/\bbrowser\b/.test(name)) { const o = await openUrl(openExternal, "https://www.google.com"); return o.ok ? done("Opening Kelik Browser.") : fail(`I could not open Kelik Browser (${o.error}).`); }
      if (name === "youtube") { const o = await openUrl(openExternal, "https://www.youtube.com"); return o.ok ? done("Opening YouTube in your browser.") : fail(`I could not open your browser (${o.error}).`); }
      if (name === "gmail") { const o = await openUrl(openExternal, "https://mail.google.com"); return o.ok ? done("Opening Gmail in your browser.") : fail(`I could not open your browser (${o.error}).`); }
      const table = APPS[platform] || {};
      const known = table[name];
      if (known) {
        // cmd.exe/open hand off and exit; a direct GUI .exe must be
        // launched detached, never waited on.
        if (known[0] === "cmd.exe" || known[0] === "open") {
          const r = await run(execFile, known[0], known[1], 15000);
          const bad = /cannot find|not recognized|no such|unable/i.test(r.stderr || "");
          return r.ok && !bad ? done(`Opening ${target}.`) : fail(`I could not open ${target}. It may not be installed on this PC.`);
        }
        const r = await launchGui(spawn, known[0], known[1]);
        return r.ok ? done(`Opening ${target}.`) : fail(`I could not open ${target} (${r.error}). It may not be installed on this PC.`);
      }
      if (platform === "win32") {
        if (/[&|<>^%"\r\n]/.test(target)) return fail("That app name has characters Kelik will not pass to Windows. Say the plain app name.");
        // Windows 10 + 11: search installed Start-menu apps first
        // (Get-StartApps exists on both), launch by AppID so Store
        // apps open too; only then fall back to shell start.
        const escName = target.replace(/'/g, "''");
        const findScript = `$n='${escName}'; $a=Get-StartApps | Where-Object { $_.Name -eq $n } | Select-Object -First 1; if(-not $a){ $a=Get-StartApps | Where-Object { $_.Name -like ('*'+$n+'*') } | Select-Object -First 1 }; if($a){ Start-Process ('shell:AppsFolder\'+$a.AppID); Write-Output $a.Name } else { exit 3 }`;
        const found = await runPowerShell(execFile, findScript, 20000);
        if (found.ok && found.stdout.trim()) return done(`Opening ${found.stdout.trim().split(/\r?\n/)[0]}.`);
        const r = await run(execFile, "cmd.exe", ["/c", "start", "", target], 15000);
        const bad = /cannot find|not recognized|no such|unable/i.test(r.stderr || "");
        return r.ok && !bad ? done(`Opening ${target}.`) : fail(`I searched this PC but could not find an app called ${target}. Check the exact name in Windows search.`);
      }
      if (platform === "darwin") {
        const r = await run(execFile, "open", ["-a", target], 15000);
        return r.ok ? done(`Opening ${target}.`) : fail(`I could not find an app called ${target} on this Mac.`);
      }
      const r = await launchGui(spawn, target.split(/\s+/)[0], []);
      return r.ok ? done(`Opening ${target}.`) : fail(`I could not find an app called ${target} on this computer.`);
    }
    case "close-app": {
      // "Kelik, close Chrome" — graceful close (taskkill without
      // /F sends the normal close message, so unsaved work gets
      // its usual save prompt; Kelik never force-kills).
      const name = target.toLowerCase()
        .replace(/^(close|quit|shut( down)?|exit|stop)\s+(the\s+)?/, "")
        .replace(/\s+(band karo|band kar do|band kro)$/, "")
        .trim();
      const table = CLOSE_NAMES[platform] || {};
      const proc = table[name];
      const label = name === "song" || name === "music" || name === "youtube" ? "Chrome" : target.replace(/^(close|quit|shut( down)?|exit|stop)\s+(the\s+)?/i, "").trim() || name;
      if (platform === "win32") {
        const image = proc || (/^[a-z0-9][a-z0-9 ._-]*$/i.test(name) ? `${name.replace(/\s+/g, "")}.exe` : null);
        if (!image) return fail("That app name has characters Kelik will not pass to Windows. Say the plain app name.");
        if (image === "explorer.exe") return fail("Kelik will not close File Explorer — Windows needs it for the desktop and taskbar.");
        const r = await run(execFile, "taskkill", ["/IM", image], 15000);
        if (r.ok) return done(`Closed ${label}.`);
        if (/not found|no running|not running/i.test(r.stderr + r.stdout + r.error)) {
          return done(`${label} was not running, so there was nothing to close.`);
        }
        return fail(`I could not close ${label}. It may be asking to save something — check its window.`);
      }
      if (platform === "darwin") {
        const app = proc || target.replace(/^(close|quit|shut( down)?|exit|stop)\s+(the\s+)?/i, "").trim();
        if (/["\\]/.test(app)) return fail("That app name has characters Kelik will not pass to macOS. Say the plain app name.");
        const r = await run(execFile, "osascript", ["-e", `tell application "${app}" to quit`], 15000);
        return r.ok ? done(`Closed ${label}.`) : fail(`I could not close ${label}. It may not be running, or it is asking to save something.`);
      }
      const procName = proc || name.split(/\s+/)[0];
      if (!/^[a-z0-9._-]+$/i.test(procName)) return fail("That app name has characters Kelik will not pass to the system. Say the plain app name.");
      const r = await run(execFile, "pkill", ["-x", procName], 15000);
      return r.ok ? done(`Closed ${label}.`) : done(`${label} was not running, so there was nothing to close.`);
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
    case "run-command": {
      const command = target.replace(/^(run|execute)\s+(the\s+)?(command\s+)?/i, "").trim();
      if (!command) return fail("Tell me the exact command to run.");
      const shellFile = platform === "win32" ? "powershell.exe" : "/bin/sh";
      const args = platform === "win32" ? ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", psEncoded(command)] : ["-c", command];
      const r = await run(execFile, shellFile, args, 60000);
      const out = (r.stdout + r.stderr).trim().slice(0, 4000);
      await showMessage("Command finished", command, out || (r.ok ? "(no output)" : r.error));
      return r.ok ? done("Command finished. I showed you the output.") : fail("That command failed. I showed you the error.");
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
      const name = slug(target.replace(/^(a\s+)?(website|site)\s+(for\s+)?/i, "") || "my-website");
      const dir = path.join(home, "Documents", "Kelik Websites", name);
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, "index.html");
      if (!fs.existsSync(file)) {
        const title = name.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        fs.writeFileSync(file, `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head>\n<body>\n<h1>${title}</h1>\n<p>Welcome. This website was started by Kelik Voice. Open Kelik Studio to design it properly, then publish when you are happy.</p>\n</body>\n</html>\n`);
      }
      const opened = await openUrl(openExternal, pathToFileURL(file).href);
      return done(opened.ok
        ? `Your website starter is ready at ${file} and open in your browser. Open Kelik Studio to design and publish it.`
        : `Your website starter is ready at ${file}. I could not open it in your browser (${opened.error}) — open that file yourself. Open Kelik Studio to design and publish it.`);
    }
    case "publish": {
      const opened = await openUrl(openExternal, "https://kelik-studio.vercel.app/");
      return opened.ok
        ? done("Publishing needs your website and hosting login, so Kelik opened Studio for you. Kelik never publishes without you seeing it first.")
        : fail(`I could not open Kelik Studio (${opened.error}). Nothing was published.`);
    }
    case "use-login":
      return fail("Kelik never types your passwords or logs in as you. Open the site and sign in yourself — Kelik can open it for you if you ask.");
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
        if (clicked) return done(`Kelik's cursor glided to the first ${generic[1]} in Kelik Browser and clicked it.`);
        return fail(`I looked on this page but couldn't find a ${generic[1]} to click. Nothing was clicked.`);
      }
      // Named target ("click any video", "click the login button"):
      // find the real element in Kelik Browser and glide Kelik's
      // cursor to it. Never claim a pointer-position click.
      // Label first: "click sign in button" -> "sign in" (the old
      // regex captured the word "button" itself, so Google's real
      // Sign in link was never searched for).
      const namedMatch = /\bclick\s+(?:on\s+)?(?:the\s+|any\s+|a\s+)?(.+?)(?:\s+(?:button|link))?\s*$/.exec(String(plan.request || target).toLowerCase())
        || /\bclick\s+(?:on\s+)?(?:the\s+|any\s+|a\s+)?(.+?)(?:\s+(?:button|link))?\s*$/.exec(want);
      // Strip location/type suffixes: "click sign in button in
      // kelik browser" -> "sign in"; "click in kelik browser"
      // has no target at all (location only) -> ask, click nothing.
      const cleanLabel = (raw) => String(raw || "").toLowerCase()
        .replace(/[\\/|]+$/g, " ").replace(/\s+/g, " ").trim()
        .replace(/\s+(in|on|inside)\s+(the\s+|your\s+)?(kelik browser|browser|this page|the page|page)$/, "")
        .replace(/^(in|on|inside)\s+(the\s+|your\s+)?(kelik browser|browser|this page|the page|page)$/, "")
        .replace(/\s+(button|link)$/, "").replace(/^(button|link)\s+/, "")
        .replace(/\s+(in|on|inside)\s+(the\s+|your\s+)?(kelik browser|browser|this page|the page|page)$/, "")
        .trim();
      const namedLabel = namedMatch ? cleanLabel(namedMatch[1]) : "";
      const named = namedLabel && !/^(button|link)$/.test(namedLabel) ? namedMatch : null;
      const bareClick = /^\s*(use (the )?mouse and )?((double |right )?click\s*)+$/.test(want.trim())
        || /\bclick (here|there)\b/.test(want);
      if (!named && /\bclick\b/.test(want) && /\b(kelik browser|in the browser|on this page)\b/.test(want)) {
        return fail("What should I click in Kelik Browser? Tell me the button or link name, like \"click sign in\". Nothing was clicked.");
      }
      if (named && !bareClick && !/\b(centre|center|middle|top left|top right|bottom left|bottom right)\b/.test(want)) {
        const label = namedLabel;
        if (deps.browserPage && typeof deps.browserPage.clickText === "function") {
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
            if (clicked) return done(`Kelik's cursor glided to the ${ordinal[1]} result in Kelik Browser and clicked it.`);
            return fail(`I looked in Kelik Browser but could not find a ${ordinal[1]} result to click. Nothing was clicked.`);
          }
          if (/^(any\s+|first\s+)?(video|thumbnail)$/.test(label)) {
            clicked = await deps.browserPage.clickVideo().catch(() => false);
          } else {
            for (const v of variants) {
              clicked = await deps.browserPage.clickText(v).catch(() => false);
              if (clicked) break;
            }
          }
          if (clicked) return done(`Kelik's cursor glided to the ${label} in Kelik Browser and clicked it.`);
          // Never show the raw page URL; short, natural, honest.
          return fail(`I looked on this page but couldn't find a "${label}" button. Nothing was clicked. Tell me the website name and I'll open it there.`);
        }
        return fail(`Kelik Browser is not available here, so I cannot click the ${label}. Nothing was clicked.`);
      }
      if (platform !== "win32") return fail("Mouse control works on Windows for now. Nothing was clicked.");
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
      // "Open Notepad and type hello" — one everyday command,
      // no model key: open the app, wait for focus, type.
      const parts = target.split("|");
      const app = (parts[0] || "notepad").trim();
      const words = (parts[1] || "").trim();
      if (/\b(password|card number|cvv|otp|pin)\b/i.test(words)) return fail("Kelik never types passwords or codes. Nothing was typed.");
      const opened = await executePlan({ kind: "open-app", target: app, request: plan.request }, deps);
      if (!opened.ok) return opened;
      await new Promise((r) => setTimeout(r, deps.typeDelayMs ?? 900));
      if (!words) return done(`Opened ${app}.`);
      const typed = await executePlan({ kind: "keyboard", target: words, request: plan.request }, deps);
      return typed.ok ? done(`Opened ${app} and typed "${words}".`) : fail(`Opened ${app}, but typing failed: ${typed.message}`);
    }
    case "keyboard": {
      if (platform !== "win32") return fail("Typing for you works on Windows for now. Nothing was typed.");
      if (/\b(password|card number|cvv|otp|pin code)\b/i.test(target)) return fail("Kelik never types passwords or codes. Nothing was typed.");
      const raw = target.replace(/^type\s+/i, "").trim();
      if (!raw) return fail("Tell me exactly what to type.");
      // "press enter" must press Enter, not type the word enter.
      const KEYS = { enter: "{ENTER}", tab: "{TAB}", escape: "{ESC}", esc: "{ESC}",
        backspace: "{BACKSPACE}", delete: "{DELETE}", space: " ",
        "ctrl+c": "^c", "ctrl+v": "^v", "ctrl+a": "^a", "ctrl+l": "^l", "alt+tab": "%{TAB}" };
      const press = /^press\s+(.+)$/i.exec(plan.request || "") || /^press\s+(.+)$/i.exec(raw);
      const keyName = press ? press[1].trim().toLowerCase() : (KEYS[raw.toLowerCase()] ? raw.toLowerCase() : "");
      const text = keyName && KEYS[keyName]
        ? KEYS[keyName]
        : raw.replace(/([+^%~(){}[\]])/g, "{$1}").replace(/'/g, "''");
      const script = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${text}')`;
      const r = await runPowerShell(execFile, script, 15000);
      return r.ok
        ? done(keyName && KEYS[keyName] ? `Pressed ${keyName}.` : "Typed it for you.")
        : fail(`Kelik could not type that. Nothing was typed.${psDetail(r)}`);
    }
    case "edit-website": {
      const { applyDesignEditCommand } = await import(
        pathToFileURL(path.join(__dirname, "..", "dist", "agent", "design-edit-fs.js")).href);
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
      return { kind: "create", target, artifact: plan.kind === "create-website" ? "index.html" : path.basename(target || "kelik-note.txt") };
    case "open-browser": case "open-website": case "open-app": case "play-song": case "publish":
      return { kind: "open", target: plan.kind === "play-song" ? "youtube" : target };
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
async function executePlan(plan, deps = {}) {
  const expect = expectationFor(plan);
  const before = await actionSnapshot(plan, deps);
  let result = null;
  const attempt = async () => { result = await executePlanInner(plan, deps); };
  const verify = await loadVerify();
  if (before && verify && typeof verify.runVerified === "function") {
    // Snapshot function must return the pre-action snapshot first,
    // then fresh ones; runVerified calls it before attempt.
    let first = true;
    const snapshot = async () => {
      if (first) { first = false; return before; }
      if (["open-browser", "open-website", "open-app", "play-song", "search-web"].includes(plan.kind))
        await new Promise((r) => setTimeout(r, deps.verifyDelayMs ?? 700));
      return (await actionSnapshot(plan, deps)) || {};
    };
    const safeRetry = ["open-browser", "open-website", "search-web", "open-app"].includes(plan.kind);
    const checked = await verify.runVerified({
      expect, snapshot, attempt,
      retry: safeRetry ? attempt : undefined,
      log: typeof deps.verifyLog === "function" ? deps.verifyLog : undefined,
    });
    // Only kinds with a reliable observable enforce the downgrade;
    // physical mouse/keyboard/close have no dependable snapshot
    // here, so their verification is recorded, not faked either way.
    const enforce = ["open-browser", "open-website", "search-web", "play-song", "publish",
      "write-file", "create-website", "read-file", "delete-file", "open-app"].includes(plan.kind)
      || (plan.kind === "mouse" && deps.browserPage && /click|test (the )?mouse|show (the )?mouse/i.test(String(plan.request || "")));
    if (result && result.ok && !checked.verified && enforce) {
      return { ok: false, message: await naturalMessage(plan, { ok: false, message: checked.userMessage }),
        verification: { verified: false, evidence: checked.evidence, attempts: checked.attempts } };
    }
    return { ...result, message: await naturalMessage(plan, result),
      verification: { verified: Boolean(result && result.ok && checked.verified), evidence: checked.evidence, attempts: checked.attempts } };
  }
  await attempt();
  return { ...result, message: await naturalMessage(plan, result),
    verification: { verified: Boolean(result.ok), evidence: result.ok ? "execution evidence (no observable snapshot available)" : "execution failed", attempts: 1 } };
}


/** Pick the YouTube result whose TITLE matches the request.
 * First videoId in the page can be an ad/kids/recommended
 * video (Zain: kids phonics played instead of his song). */
function pickSongVideo(html, song) {
  const want = String(song || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const kidsWanted = /\b(kids|children|nursery|rhyme|phonics|baby)\b/i.test(song);
  const seen = new Set(); let best = null;
  const re = /"videoId":"([\w-]{6,})"[\s\S]{0,400}?"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(String(html || ""))) && seen.size < 30) {
    const id = m[1]; if (seen.has(id)) continue; seen.add(id);
    let title = m[2];
    try { title = JSON.parse(`"${title}"`); } catch {}
    const t = title.toLowerCase();
    let score = want.filter((w) => t.includes(w)).length;
    if (!kidsWanted && /\b(kids|nursery|rhyme|phonics|abc song|baby shark|children)\b/.test(t)) score -= 3;
    if (/\b(official|audio|video|song)\b/.test(t)) score += 0.5;
    if (!best || score > best.score) best = { id, title, score };
  }
  // Require at least one requested word in the title.
  return best && best.score >= 1 ? best : null;
}

module.exports = { executePlan, findFile, APPS, CLOSE_NAMES, psEncoded, cleanQuery, pickSongVideo };
