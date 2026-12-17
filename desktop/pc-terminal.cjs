"use strict";
/**
 * Terminal-backed PC agent (Zain 2026-12-17): UI in front,
 * terminal behind (hidden). Kelik runs SAFE commands only —
 * argv spawn, never a shell string built from user text.
 * Dangerous work (delete, kill/close program, install,
 * registry, admin) needs a permission card first; password /
 * OTP / registry editing / admin elevation are refused here.
 * Every action verifies its result; command log kept for the
 * UI "show log" view. Plain-language summary for chat/voice.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile, spawn } = require("child_process");
const { AsyncLocalStorage } = require("node:async_hooks");

const LOG = [];
const EVENTS = [];
let eventSeq = 0;
const listeners = new Set();
function log(entry) {
  LOG.push({ at: Date.now(), ...entry });
  if (LOG.length > 200) LOG.splice(0, LOG.length - 200);
}
function commandLog() { return LOG.slice(); }
/** Visible terminal activity (Zain: like Claude, not hidden).
 * Events: {seq, id, type:start|output|done|failed, label,
 * command, line, at}. UI polls /api/terminal/events. */
function emit(ev) {
  const e = { seq: ++eventSeq, at: Date.now(), ...ev };
  EVENTS.push(e);
  if (EVENTS.length > 500) EVENTS.splice(0, EVENTS.length - 500);
  for (const fn of listeners) { try { fn(e); } catch {} }
  return e;
}
function terminalEvents(since = 0) { return EVENTS.filter((e) => e.seq > since); }
function onTerminalEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// Per-run context (parallel tasks): a module-global currentRun/
// execFileImpl let one task's terminal events and injected
// execFile bleed into another task running at the same time.
const runContext = new AsyncLocalStorage();
function run(file, args, timeout = 20000) {
  const ctx = runContext.getStore() || {};
  const currentRun = ctx.currentRun || null;
  const execFileImpl = ctx.execFileImpl || execFile;
  return new Promise((resolve) => {
    const cmdLine = [file, ...args].join(" ");
    if (currentRun) emit({ id: currentRun.id, type: "output", label: currentRun.label, command: cmdLine, line: `$ ${cmdLine}` });
    try {
      const child = execFileImpl(file, args, { timeout, windowsHide: true, maxBuffer: 1024 * 1024 },
        (error, stdout, stderr) => resolve({
          ok: !error, stdout: String(stdout || ""), stderr: String(stderr || ""),
          error: error ? String(error.message || error) : "",
          timedOut: Boolean(error && error.killed),
        }));
      if (currentRun && child.stdout) child.stdout.on("data", (d) => {
        for (const line of String(d).split(/\r?\n/).filter(Boolean).slice(0, 20))
          emit({ id: currentRun.id, type: "output", label: currentRun.label, line: line.slice(0, 300) });
      });
      if (currentRun && child.stderr) child.stderr.on("data", (d) => {
        for (const line of String(d).split(/\r?\n/).filter(Boolean).slice(0, 10))
          emit({ id: currentRun.id, type: "output", label: currentRun.label, line: line.slice(0, 300) });
      });
    } catch (e) { resolve({ ok: false, stdout: "", stderr: "", error: String(e.message || e), timedOut: false }); }
  });
}

const SECRET = /\b(password|passwd|otp|pin code|cvv|card number|secret key|api key)\b/i;
const FORBIDDEN = /\b(registry|regedit|run as admin|administrator|sudo|format (the )?(disk|drive|c:)|wipe)\b/i;

/** Graphics card / driver question about this PC. */
function isGpuRequest(text) {
  const t = String(text || "").toLowerCase();
  if (/\bdxdiag\b/.test(t)) return true;
  if (/\b(graphics card|gpu|display adapter|video controller)\b/.test(t)
      && /\b(driver|konsa|kaun sa|which|mera|mere|meri|my|pc|computer|installed|purana|old|version|date|kitna|hai)\b/.test(t)) return true;
  return /\bdriver\b/.test(t) && /\b(graphics|gpu|purana|old|version|date|kitna)\b/.test(t);
}

/** Wi-Fi signal/channel question about this PC (Zain PC:
 * "Mere Wi-Fi ka signal kitna strong hai aur konsay channel
 * par hai, batao" died generic — it never reached the
 * terminal). Knowledge/toggle/settings asks are not this. */
function isWifiRequest(text) {
  const t = String(text || "").toLowerCase();
  if (/\bnetsh\b/.test(t)) return true;
  if (!/\b(wi-?fi|wireless|wlan)\b/.test(t)) return false;
  if (/\b(band karo|band kar do|turn off|turn on|on karo|off karo|connect karo|disconnect|kholo|open karo|settings|password|bhool|forgot|reset|change karo|badal do)\b/.test(t))
    return false;
  // Pure knowledge ("wifi kya hai") stays chat; "what is my
  // wifi signal" names this PC's signal, so it still runs.
  if (/\b(kya hai|kya hota|what is|kaise kaam|kese kaam|how does|how do|kyun|why)\b/.test(t)
      && !/\b(signal|channel|ssid|strength|mera|mere|meri|my)\b/.test(t))
    return false;
  return /\b(signal|channel|ssid|strength|connected|connection|kitna|kitni|konsa|konsay|kaun sa|mera|mere|meri|my|batao|check|dekho|strong|weak|kamzor|hai)\b/.test(t);
}

/** This PC's own IP address question (public IP is a web ask). */
function isIpRequest(text) {
  const t = String(text || "").toLowerCase();
  if (/\bpublic ip\b/.test(t)) return false;
  if (/\bipconfig\b/.test(t)) return true;
  if (/\b(kya hota|what is|kaise kaam|how does)\b/.test(t)) return false;
  return /\b(ip address|mera ip|my ip|ip konsa|ip kya hai)\b/.test(t);
}

/**
 * Backend-search hint -> a SAFE learned terminal operation.
 * Search text is data, never a command: only allow-listed
 * known-safe operations execute (dxdiag-class GPU check,
 * netsh Wi-Fi check, ipconfig), never an arbitrary command
 * copied from a web page. Zain's rule: unknown task -> hidden
 * backend search learns how -> the learned safe command
 * EXECUTES in the terminal, user only sees the answer.
 */
function learnedHintOp(hint) {
  const h = String(hint || "");
  if (/netsh\s+wlan|wlan show interfaces|wi-?fi[^.]{0,60}\b(signal|channel)\b|\b(signal|channel)\b[^.]{0,60}wi-?fi/i.test(h))
    return "wifi-info";
  if (/dxdiag|win32_videocontroller|video controller|graphics card.*driver|driver.*graphics/i.test(h))
    return "gpu-info";
  if (/\bipconfig\b/i.test(h))
    return "ip-info";
  return null;
}

/** Classify a PC request into a safe operation. */
function classifyPcTask(request) {
  const t = String(request || "").toLowerCase();
  if (SECRET.test(t)) return { op: "refuse", reason: "Kelik never reads or types passwords/codes in the terminal." };
  if (FORBIDDEN.test(t)) return { op: "refuse", reason: "Registry/admin/disk-format work is not done by Kelik — too risky." };
  if (/\b(delete|hatao|remove|erase)\b/.test(t) && /\b(file|folder|photo|tasveer|document)\b/.test(t))
    return { op: "delete-file", dangerous: true, label: "Delete a file (Recycle Bin/trash, restorable)" };
  if (/\b(install|uninstall)\b/.test(t)) return { op: "install", dangerous: true, label: "Install/uninstall a program" };
  if (/\b(band karo|close|kill|stop)\b/.test(t) && /\b(program|app|chrome|notepad|calculator|paint|word|excel|spotify)\b/.test(t))
    return { op: "close-app", dangerous: true, label: "Close a running program" };
  const wantsLargest = /\b(largest|biggest|sab se bari|sabse bari|bari files|badi files)\b/.test(t);
  const wantsDisk = /\b(disk|storage|free space|kitni jagah|space kitna|hard disk)\b/.test(t);
  if (wantsDisk && (wantsLargest || /\bdownloads\b/.test(t)))
    return { op: "disk-and-largest-files", label: "Check disk and largest Downloads files" };
  if (wantsLargest && /\b(file|files|downloads|documents|desktop|pictures)\b/.test(t))
    return { op: "largest-files", label: "List largest files" };
  if (wantsDisk) return { op: "disk-info", label: "Check disk space" };
  if (isGpuRequest(t)) return { op: "gpu-info", label: "Check graphics card and driver" };
  if (isWifiRequest(t)) return { op: "wifi-info", label: "Check Wi-Fi signal and channel" };
  if (isIpRequest(t)) return { op: "ip-info", label: "Check this PC's IP address" };
  if (/\b(ram|memory|cpu|processor|battery|system info|computer slow|pc slow)\b/.test(t)) return { op: "system-info", label: "Check system info" };
  if (/\b(konse|kaun se|which|running|chal rahe)\b.*\b(program|apps?|process)\b/.test(t)) return { op: "list-programs", label: "List running programs" };
  if (/\b(dhundo|dhund|find|search)\b/.test(t) && /\b(file|files|tasveer|tasveeren|photo|photos|document|folder)\b/.test(t))
    return { op: "find-files", label: "Find files on this PC" };
  if (/\b(list|dikhao|show|kitni|kitne|konsi|kaun si|which)\b/.test(t) && /\b(file|files|folder|tasveer|tasveeren|photo|photos|document|downloads)\b/.test(t))
    return { op: "list-files", label: "List files" };
  const site = /\b(canva|vercel|chatgpt|claude|github|gitlab|youtube|gmail|facebook|instagram)\b/.exec(t);
  if (site && /\b(chrome|browser)\b/.test(t)) {
    const urls = { canva: "https://www.canva.com/", vercel: "https://vercel.com/",
      chatgpt: "https://chatgpt.com/", claude: "https://claude.ai/",
      github: "https://github.com/", gitlab: "https://gitlab.com/",
      youtube: "https://www.youtube.com/", gmail: "https://mail.google.com/",
      facebook: "https://www.facebook.com/", instagram: "https://www.instagram.com/" };
    return { op: "open-website", label: `Open ${site[1]} in Chrome`, url: urls[site[1]] };
  }
  if (/\b(kholo|open|launch|start|chalao)\b/.test(t)) return { op: "open-app", label: "Open a PC program" };
  if (/\b(settings)\b/.test(t)) return { op: "open-app", label: "Open Settings" };
  return { op: "unknown", label: "PC task" };
}

const APPS = {
  win32: { notepad: "notepad.exe", calculator: "calc.exe", paint: "mspaint.exe", settings: "ms-settings:", "file explorer": "explorer.exe", "task manager": "taskmgr.exe", word: "winword.exe", excel: "excel.exe", chrome: "chrome.exe" },
  darwin: { notepad: "TextEdit", calculator: "Calculator", paint: "Preview", settings: "System Settings", "file explorer": "Finder", word: "Microsoft Word", excel: "Microsoft Excel", chrome: "Google Chrome" },
  linux: { notepad: "gedit", calculator: "gnome-calculator", paint: "gimp", settings: "gnome-control-center", "file explorer": "nautilus", chrome: "google-chrome" },
};
function appNameFrom(request) {
  const t = String(request || "").toLowerCase();
  for (const name of ["file explorer", "task manager", "notepad", "calculator", "settings", "paint", "word", "excel", "chrome"])
    if (t.includes(name)) return name;
  const m = t.match(/\b(?:open|launch|start|kholo)\s+(?:the\s+)?([a-z0-9 ._-]{2,30}?)(?:\s+(?:kholo|open karo|please))?$/);
  return m ? m[1].trim() : "";
}

function humanBytes(n) {
  if (!Number.isFinite(n)) return "?";
  const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n >= 100 ? 0 : 1)} ${u[i]}`;
}

function fileLimitFrom(request, fallback = 5) {
  const m = String(request || "").match(/\b(\d{1,2})\s*(?:files|file)\b/i)
    || String(request || "").match(/\btop\s*(\d{1,2})\b/i);
  const n = m ? Number(m[1]) : fallback;
  return Math.max(1, Math.min(25, Number.isFinite(n) ? n : fallback));
}
function folderFrom(request) {
  const t = String(request || "").toLowerCase();
  for (const d of ["Downloads", "Documents", "Desktop", "Pictures"])
    if (t.includes(d.toLowerCase())) return d;
  return "Downloads";
}
async function largestFiles(request, platform, home) {
  const folder = folderFrom(request);
  const limit = fileLimitFrom(request);
  const dir = path.join(home, folder);
  if (platform === "win32") {
    // PowerShell does the listing on Windows (Zain PC): one
    // safe argv command, fixed script, folder/limit are from
    // allow-lists above — never raw user text in the script.
    const psDir = dir.replace(/'/g, "''");
    const script = `Get-ChildItem -LiteralPath '${psDir}' -File -ErrorAction SilentlyContinue | Sort-Object Length -Descending | Select-Object -First ${limit} | ForEach-Object { "$($_.Name)|$($_.Length)" }`;
    const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], 30000);
    if (r.ok) {
      const files = r.stdout.split(/\r?\n/).filter(Boolean).map((line) => {
        const i = line.lastIndexOf("|");
        return i > 0 ? { name: line.slice(0, i), size: Number(line.slice(i + 1)) || 0, dir: folder } : null;
      }).filter(Boolean);
      return { folder, limit, files, via: "PowerShell Get-ChildItem" };
    }
    // Varied recovery: fall through to the local fs scan
    // instead of repeating the same failed command/panel.
  }
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { entries = []; }
  const files = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    try { files.push({ name: e.name, size: fs.statSync(path.join(dir, e.name)).size, dir: folder }); } catch {}
  }
  files.sort((a, b) => b.size - a.size);
  return { folder, limit, files: files.slice(0, limit), via: platform === "win32" ? "local folder scan after PowerShell failed" : "local folder scan" };
}
function largestMessage(result, urdu) {
  if (!result.files.length)
    return urdu ? `${result.folder} mein koi file nahi mili.` : `No files found in ${result.folder}.`;
  const list = result.files.map((f, i) => `${i + 1}. ${f.name} (${humanBytes(f.size)})`).join("; ");
  return urdu
    ? `${result.folder} ki sab se bari ${result.files.length} files: ${list}`
    : `Largest ${result.files.length} files in ${result.folder}: ${list}`;
}

async function diskInfo(platform) {
  if (platform === "win32") {
    const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "Get-PSDrive -PSProvider FileSystem | ForEach-Object { \"$($_.Name): free=$([math]::Round($_.Free/1GB,1))GB used=$([math]::Round($_.Used/1GB,1))GB\" }"]);
    return r.ok && r.stdout.trim() ? r.stdout.trim() : null;
  }
  const r = await run("df", ["-h", os.homedir()]);
  const line = r.stdout.trim().split("\n")[1] || "";
  const p = line.split(/\s+/);
  return p.length >= 5 ? `Disk: ${p[3]} free of ${p[1]} (${p[4]} used)` : null;
}

function driverAgeText(dateText, nowMs, urdu) {
  const d = Date.parse(dateText || "");
  if (!Number.isFinite(d)) return "";
  const days = Math.max(0, Math.floor(((nowMs || Date.now()) - d) / 86400000));
  const iso = new Date(d).toISOString().slice(0, 10);
  if (days < 30) return urdu ? `driver ${iso} ka hai (${days} din purana)` : `driver dated ${iso} (${days} days old)`;
  const months = Math.floor(days / 30.44);
  const years = Math.floor(months / 12), rest = months % 12;
  const age = years
    ? (urdu ? `${years} saal${rest ? ` ${rest} mahine` : ""}` : `${years} year${years > 1 ? "s" : ""}${rest ? ` ${rest} month${rest > 1 ? "s" : ""}` : ""}`)
    : (urdu ? `${months} mahine` : `${months} month${months > 1 ? "s" : ""}`);
  return urdu ? `driver ${iso} ka hai (${age} purana)` : `driver dated ${iso} (${age} old)`;
}
function gpuMessage(gpus, urdu, nowMs) {
  const parts = gpus.map((g) => {
    const bits = [g.name];
    if (g.driverVersion) bits.push(urdu ? `driver version ${g.driverVersion}` : `driver version ${g.driverVersion}`);
    const age = driverAgeText(g.driverDate, nowMs, urdu);
    if (age) bits.push(age);
    return bits.join(", ");
  });
  return urdu
    ? `Tumhare PC ka graphics card: ${parts.join("; ")}.`
    : `Graphics card in this PC: ${parts.join("; ")}.`;
}
function parseGpuLines(stdout) {
  return String(stdout || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const bits = line.split("|");
    if (bits.length < 2) return null;
    return { name: bits.slice(0, -2).join("|").trim() || bits[0].trim(),
      driverVersion: (bits[bits.length - 2] || "").trim(),
      driverDate: (bits[bits.length - 1] || "").trim() };
  }).filter((g) => g && g.name);
}
function parseDxdiagReport(text) {
  const gpus = [];
  let cur = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    const card = /^\s*Card name:\s*(.+)$/i.exec(line);
    if (card) { cur = { name: card[1].trim(), driverVersion: "", driverDate: "" }; gpus.push(cur); continue; }
    if (!cur) continue;
    const ver = /^\s*Driver Version:\s*(.+)$/i.exec(line);
    if (ver) cur.driverVersion = ver[1].trim();
    const date = /^\s*Driver Date\/?(?:Size)?:\s*([0-9]{1,2}\/[0-9]{1,2}\/[0-9]{4})/i.exec(line);
    if (date) cur.driverDate = date[1];
  }
  return gpus.filter((g) => g.name);
}

/**
 * Graphics card + driver age, executed in the terminal.
 * Windows: fixed PowerShell Win32_VideoController query first;
 * varied recovery = the learned dxdiag command writing its
 * report to a temp file, parsed — never typed into Windows
 * search, never a GUI left for the user to read.
 */
async function gpuInfo(platform, deps = {}) {
  if (platform === "win32") {
    const script = "Get-CimInstance Win32_VideoController | ForEach-Object { $d = if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { '' }; \"$($_.Name)|$($_.DriverVersion)|$d\" }";
    const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], 30000);
    const gpus = r.ok ? parseGpuLines(r.stdout) : [];
    if (gpus.length) return { gpus, via: "PowerShell Win32_VideoController" };
    const file = path.join(os.tmpdir(), `kelik-dxdiag-${process.pid}-${Date.now()}.txt`);
    const d = await run("dxdiag.exe", ["/whql:off", "/t", file], 60000);
    let text = "";
    try { text = fs.readFileSync(file, "utf8"); } catch { text = ""; }
    try { fs.unlinkSync(file); } catch { /* own temp report */ }
    const fromDxdiag = parseDxdiagReport(text);
    if (fromDxdiag.length) return { gpus: fromDxdiag, via: "dxdiag report" };
    return { gpus: [], via: d.ok ? "dxdiag report unreadable" : "PowerShell and dxdiag both failed" };
  }
  if (platform === "darwin") {
    const r = await run("system_profiler", ["SPDisplaysDataType"], 30000);
    const names = [...String(r.stdout || "").matchAll(/Chipset Model:\s*(.+)/g)].map((m) => m[1].trim());
    return { gpus: names.map((name) => ({ name, driverVersion: "", driverDate: "" })), via: "system_profiler SPDisplaysDataType" };
  }
  const r = await run("lspci", [], 20000);
  const names = String(r.stdout || "").split(/\r?\n/)
    .filter((l) => /VGA compatible controller|3D controller|Display controller/i.test(l))
    .map((l) => l.replace(/^\S+\s+[^:]+:\s*/, "").trim()).filter(Boolean);
  return { gpus: names.map((name) => ({ name, driverVersion: "", driverDate: "" })), via: "lspci" };
}

function signalLabel(signal, urdu) {
  if (signal >= 75) return urdu ? "strong hai" : "strong";
  if (signal >= 50) return urdu ? "theek hai" : "okay";
  if (signal >= 30) return urdu ? "kamzor hai" : "weak";
  return urdu ? "bohot kamzor hai" : "very weak";
}
function wifiMessage(wifi, urdu) {
  const name = wifi.ssid ? `"${wifi.ssid}"` : (urdu ? "Wi-Fi" : "Wi-Fi");
  if (wifi.signal == null)
    return urdu
      ? `Wi-Fi ${name} se connected hai, lekin signal aur channel nahi parh saka.`
      : `Connected to Wi-Fi ${name}, but I could not read its signal or channel.`;
  const channel = wifi.channel != null
    ? (urdu ? `, channel ${wifi.channel} par hai` : `, on channel ${wifi.channel}`) : "";
  return urdu
    ? `Tumhara Wi-Fi ${name} hai, signal ${wifi.signal}% (${signalLabel(wifi.signal, true)})${channel}.`
    : `Your Wi-Fi is ${name}, signal ${wifi.signal}% (${signalLabel(wifi.signal, false)})${channel}.`;
}
/** Parse `netsh wlan show interfaces` output. */
function parseNetshInterfaces(stdout) {
  const ifaces = [];
  let cur = null;
  for (const line of String(stdout || "").split(/\r?\n/)) {
    const field = /^\s*([A-Za-z][A-Za-z ]*?)\s*:\s*(.*)$/.exec(line);
    if (!field) continue;
    const key = field[1].trim().toLowerCase(), value = field[2].trim();
    if (key === "name") { cur = { ssid: "", signal: null, channel: null, state: "" }; ifaces.push(cur); continue; }
    if (!cur) { cur = { ssid: "", signal: null, channel: null, state: "" }; ifaces.push(cur); }
    if (key === "ssid") cur.ssid = value;
    else if (key === "state") cur.state = value.toLowerCase();
    else if (key === "signal") { const n = parseInt(value, 10); if (Number.isFinite(n)) cur.signal = Math.max(0, Math.min(100, n)); }
    else if (key === "channel") { const n = parseInt(value, 10); if (Number.isFinite(n)) cur.channel = n; }
  }
  return ifaces.filter((i) => i.ssid || i.signal != null || i.state);
}

/**
 * Wi-Fi SSID + signal + channel, executed in the terminal.
 * Windows: the learned netsh command first; varied recovery =
 * PowerShell connection profile (network name only, said
 * plainly). Never typed into Windows search, never a GUI.
 */
async function wifiInfo(platform) {
  if (platform === "win32") {
    const r = await run("netsh.exe", ["wlan", "show", "interfaces"], 30000);
    const ifaces = r.ok ? parseNetshInterfaces(r.stdout) : [];
    const connected = ifaces.find((i) => i.signal != null) || ifaces.find((i) => i.ssid);
    if (connected) return { wifi: connected, via: "netsh wlan show interfaces" };
    if (r.ok && /no wireless interface|not connected|disconnected/i.test(r.stdout))
      return { wifi: null, disconnected: true, via: "netsh wlan show interfaces" };
    const ps = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "Get-NetConnectionProfile | Select-Object -First 1 | ForEach-Object { \"$($_.Name)|$($_.InterfaceAlias)\" }"], 30000);
    const name = ps.ok ? String(ps.stdout || "").split(/\r?\n/).filter(Boolean)[0] : "";
    if (name) return { wifi: { ssid: name.split("|")[0].trim(), signal: null, channel: null },
      via: "PowerShell Get-NetConnectionProfile after netsh failed" };
    return { wifi: null, via: "netsh and PowerShell both failed" };
  }
  if (platform === "darwin") {
    const r = await run("/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport", ["-I"], 30000);
    const out = String(r.stdout || "");
    const ssid = (/^\s*SSID:\s*(.+)$/m.exec(out) || [])[1];
    const rssi = Number((/agrCtlRSSI:\s*(-?\d+)/.exec(out) || [])[1]);
    const channel = parseInt((/^\s*channel:\s*(\d+)/m.exec(out) || [])[1], 10);
    if (ssid) return { wifi: { ssid: ssid.trim(),
      signal: Number.isFinite(rssi) ? Math.max(0, Math.min(100, 2 * (rssi + 100))) : null,
      channel: Number.isFinite(channel) ? channel : null }, via: "airport -I" };
    return { wifi: null, via: "airport -I gave no network" };
  }
  const nm = await run("nmcli", ["-t", "-f", "active,ssid,signal,chan", "dev", "wifi"], 30000);
  for (const line of String(nm.stdout || "").split(/\r?\n/)) {
    const parts = line.split(":");
    if (parts[0] === "yes" && parts[1])
      return { wifi: { ssid: parts[1], signal: Number(parts[2]) || null,
        channel: Number(parts[3]) || null }, via: "nmcli dev wifi" };
  }
  const iw = await run("iwconfig", [], 20000);
  const out = String(iw.stdout || "");
  const ssid = (/ESSID:"([^"]+)"/.exec(out) || [])[1];
  const dbm = Number((/Signal level=(-?\d+)\s*dBm/.exec(out) || [])[1]);
  const freq = Number((/Frequency:([\d.]+)\s*GHz/.exec(out) || [])[1]);
  if (ssid) return { wifi: { ssid,
    signal: Number.isFinite(dbm) ? Math.max(0, Math.min(100, 2 * (dbm + 100))) : null,
    channel: Number.isFinite(freq) && freq > 2 && freq < 3 ? Math.round((freq - 2.412) / 0.005) + 1 : null },
    via: "iwconfig after nmcli" };
  return { wifi: null, via: "nmcli and iwconfig both failed" };
}

/** This PC's own IPv4 address (learned ipconfig-class check). */
async function ipInfo(platform) {
  const pick = (text) => {
    const all = [...String(text || "").matchAll(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/g)].map((m) => m[1]);
    return all.find((ip) => !ip.startsWith("127.") && !ip.startsWith("169.254.") && ip !== "0.0.0.0") || null;
  };
  if (platform === "win32") {
    const r = await run("ipconfig.exe", [], 30000);
    const ip = pick(r.stdout);
    return ip ? { ip, via: "ipconfig" } : { ip: null, via: "ipconfig gave no IPv4 address" };
  }
  if (platform === "darwin") {
    for (const dev of ["en0", "en1"]) {
      const r = await run("ipconfig", ["getifaddr", dev], 20000);
      const ip = pick(r.stdout);
      if (ip) return { ip, via: `ipconfig getifaddr ${dev}` };
    }
    return { ip: null, via: "ipconfig getifaddr gave no address" };
  }
  const r = await run("hostname", ["-I"], 20000);
  const ip = pick(r.stdout);
  return ip ? { ip, via: "hostname -I" } : { ip: null, via: "hostname -I gave no address" };
}

async function processRunning(name, platform) {
  if (!name) return false;
  if (platform === "win32") {
    const r = await run("tasklist", ["/FI", `IMAGENAME eq ${name}`, "/NH"]);
    return r.stdout.toLowerCase().includes(name.toLowerCase().replace(/\.exe$/, ""));
  }
  const r = await run("pgrep", ["-f", name]);
  return r.ok && r.stdout.trim().length > 0;
}

/**
 * Run one PC task. deps: {platform, home, approved, execFile?}
 * Returns {ok, message, needsPermission?, verification, log}
 */
async function runPcTask(request, deps = {}) {
  const task0 = classifyPcTask(request);
  const id = `term-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const learnedLabel = task0.op === "unknown"
    ? { "gpu-info": "Check graphics card and driver",
        "wifi-info": "Check Wi-Fi signal and channel",
        "ip-info": "Check this PC's IP address" }[learnedHintOp(deps.recoveryHint)] : null;
  const label = learnedLabel || task0.label || "PC task";
  emit({ id, type: "start", label, command: label });
  if (typeof deps.onEvent === "function") { /* host may mirror */ }
  const ctx = { currentRun: { id, label },
    execFileImpl: typeof deps.execFile === "function" ? deps.execFile : execFile };
  const r = await runContext.run(ctx, () => runPcTaskInner(request, deps));
  emit({ id, type: r.ok ? "done" : "failed", label,
    line: r.ok ? "Done" : (r.needsPermission ? "Waiting for your permission" : "Failed") });
  return { ...r, terminalId: id, terminalLabel: label };
}
async function runPcTaskInner(request, deps = {}) {
  const platform = deps.platform || process.platform;
  const home = deps.home || os.homedir();
  let task = classifyPcTask(request);
  // Search-then-execute (general): a backend-search hint
  // naming a known safe command (dxdiag, netsh wlan,
  // ipconfig) EXECUTES that allow-listed operation in the
  // terminal instead of stopping at the search (Zain PC:
  // dxdiag searched in the Windows search bar, nothing ran;
  // Wi-Fi signal question died generic). Search text itself
  // is data — an arbitrary page command never runs.
  const learnedOp = learnedHintOp(deps.recoveryHint);
  if (task.op === "unknown" && learnedOp)
    task = { op: learnedOp, learned: true,
      label: { "gpu-info": "Check graphics card and driver",
        "wifi-info": "Check Wi-Fi signal and channel",
        "ip-info": "Check this PC's IP address" }[learnedOp] || "PC task" };
  const urdu = /\b(karo|kholo|dhundo|dikhao|kitni|kitna|konsa|purana|mera|mere|meri|hai)\b/i.test(request);
  const say = (en, ur) => (urdu ? ur : en);
  if (task.op === "refuse") return { ok: false, message: task.reason, verification: { verified: true, evidence: "refused before any command ran" } };
  if (task.dangerous && !deps.approved) {
    log({ request, op: task.op, result: "permission-asked" });
    return { ok: false, needsPermission: true, dangerous: true, label: task.label,
      message: say(`This needs your permission first: ${task.label}. Allow it on the card and I'll do it.`,
        `Is ke liye pehle tumhari ijazat chahiye: ${task.label}. Card par Allow karo, phir kar dunga.`),
      verification: { verified: true, evidence: "dangerous op held for permission, nothing ran" } };
  }
  let result;
  try {
    switch (task.op) {
      case "largest-files": {
        const found = await largestFiles(request, platform, home);
        result = { ok: true, message: largestMessage(found, urdu),
          verification: { verified: true, evidence: `${found.via}; ${found.files.length} files in ${found.folder}` } };
        break;
      }
      case "disk-and-largest-files": {
        // One terminal run answers BOTH parts (Zain screenshot:
        // disk answered, Downloads part fell into repeated
        // "Open a PC program" failures).
        const [info, found] = await Promise.all([diskInfo(platform), largestFiles(request, platform, home)]);
        const parts = [];
        if (info) parts.push(say(info, `Disk ki halat: ${info}`));
        parts.push(largestMessage(found, urdu));
        result = { ok: Boolean(info || found.files.length), message: parts.join(" "),
          verification: { verified: Boolean(info), evidence: `disk read; ${found.via}; ${found.files.length} files in ${found.folder}` } };
        break;
      }
      case "disk-info": {
        const info = await diskInfo(platform);
        result = info
          ? { ok: true, message: say(info, `Disk ki halat: ${info}`), verification: { verified: true, evidence: "read from the system" } }
          : { ok: false, message: say("I could not read the disk space.", "Disk ki jagah nahi parh saka."), verification: { verified: false, evidence: "disk command gave no usable output" } };
        break;
      }
      case "gpu-info": {
        const found = await gpuInfo(platform, deps);
        result = found.gpus.length
          ? { ok: true, message: gpuMessage(found.gpus, urdu, deps.now),
              verification: { verified: true, evidence: `${found.via}; ${found.gpus.length} graphics adapter(s) read from the system` } }
          : { ok: false, message: say("I could not read the graphics card from this PC.", "Is PC ka graphics card nahi parh saka."),
              verification: { verified: false, evidence: found.via } };
        break;
      }
      case "wifi-info": {
        const found = await wifiInfo(platform);
        result = found.wifi
          ? { ok: true, message: wifiMessage(found.wifi, urdu),
              verification: { verified: found.wifi.signal != null,
                evidence: `${found.via}; SSID ${found.wifi.ssid || "?"} signal ${found.wifi.signal == null ? "unread" : found.wifi.signal + "%"} channel ${found.wifi.channel == null ? "unread" : found.wifi.channel}` } }
          : { ok: false,
              message: found.disconnected
                ? say("Wi-Fi is not connected on this PC right now, so there is no signal to read.", "Is PC par Wi-Fi abhi connected nahi hai, is liye signal nahi parh sakta.")
                : say("I could not read the Wi-Fi signal from this PC.", "Is PC ka Wi-Fi signal nahi parh saka."),
              verification: { verified: false, evidence: found.via } };
        break;
      }
      case "ip-info": {
        const found = await ipInfo(platform);
        result = found.ip
          ? { ok: true, message: say(`This PC's IP address is ${found.ip}.`, `Is PC ka IP address ${found.ip} hai.`),
              verification: { verified: true, evidence: `${found.via}; IPv4 read from the system` } }
          : { ok: false, message: say("I could not read this PC's IP address.", "Is PC ka IP address nahi parh saka."),
              verification: { verified: false, evidence: found.via } };
        break;
      }
      case "system-info": {
        const total = os.totalmem(), free = os.freemem();
        const cpus = os.cpus();
        const msg = `RAM ${humanBytes(total - free)} used of ${humanBytes(total)} (${humanBytes(free)} free). CPU: ${cpus[0] ? cpus[0].model.trim() : "?"} × ${cpus.length}. System: ${os.type()} ${os.release()}.`;
        result = { ok: true, message: msg, verification: { verified: true, evidence: "read from the system" } };
        break;
      }
      case "list-programs": {
        const r = platform === "win32"
          ? await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
              "Get-Process | Where-Object MainWindowTitle | Select-Object -ExpandProperty ProcessName -Unique"])
          : await run("ps", ["-eo", "comm="]);
        const names = [...new Set(r.stdout.split(/\r?\n/).map((s) => path.basename(s.trim())).filter(Boolean))].slice(0, 25);
        result = names.length
          ? { ok: true, message: say(`Running programs: ${names.join(", ")}`, `Chal rahe program: ${names.join(", ")}`), verification: { verified: true, evidence: "process list read from the system" } }
          : { ok: false, message: say("I could not list running programs.", "Chal rahe program nahi dekh saka."), verification: { verified: false, evidence: "empty process list" } };
        break;
      }
      case "list-files":
      case "find-files": {
        const dirs = ["Downloads", "Documents", "Desktop", "Pictures"].map((d) => path.join(home, d)).filter((d) => fs.existsSync(d));
        const wantPhoto = /\b(tasveer|photo|picture|image)\b/i.test(request);
        const exts = wantPhoto ? /\.(jpe?g|png|gif|webp)$/i : null;
        const found = [];
        for (const dir of dirs) {
          let entries = [];
          try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
          for (const e of entries) {
            if (!e.isFile()) continue;
            if (exts && !exts.test(e.name)) continue;
            let size = 0, mtime = 0;
            try { const s = fs.statSync(path.join(dir, e.name)); size = s.size; mtime = s.mtimeMs; } catch { /* keep */ }
            found.push({ name: e.name, dir: path.basename(dir), size, mtime });
          }
        }
        found.sort((a, b) => b.mtime - a.mtime);
        const top = found.slice(0, 12);
        result = found.length
          ? { ok: true,
              message: say(`Found ${found.length} ${wantPhoto ? "photos" : "files"}. Newest: ${top.map((f) => `${f.name} (${f.dir}, ${humanBytes(f.size)})`).join("; ")}`,
                `${found.length} ${wantPhoto ? "tasveeren" : "files"} mili. Sab se nayi: ${top.map((f) => `${f.name} (${f.dir}, ${humanBytes(f.size)})`).join("; ")}`),
              verification: { verified: true, evidence: `scanned ${dirs.length} folders, ${found.length} files` } }
          : { ok: true, message: say("No matching files in Downloads, Documents, Desktop or Pictures.", "Downloads, Documents, Desktop ya Pictures mein aisi file nahi mili."),
              verification: { verified: true, evidence: `scanned ${dirs.length} folders, none matched` } };
        break;
      }
      case "open-website":
        result = { ok: false, handoff: "open-website", url: task.url,
          message: say("That is a website — opening it in Chrome, not the terminal.", "Ye website hai — Chrome mein khol raha hun, terminal mein nahi."),
          verification: { verified: false, evidence: "named site handed to Chrome route" } };
        break;
      case "open-app": {
        const name = appNameFrom(request);
        const table = APPS[platform] || APPS.linux;
        const target = table[name];
        if (!target) {
          result = { ok: false, message: say(`I don't know how to open “${name || request}” safely. Tell me the exact program name, or open it with the mouse.`,
            `“${name || request}” kholna mujhe mehfooz tareeke se nahi ata. Sahi program ka naam batao.`),
            verification: { verified: false, evidence: "app not in the safe launch table, nothing spawned" } };
          break;
        }
        if (platform === "win32" && target.endsWith(":")) {
          const r = await run("cmd.exe", ["/c", "start", "", target]);
          result = { ok: r.ok, message: r.ok ? say(`Opened ${name}.`, `${name} khul gaya.`) : say(`I could not open ${name}.`, `${name} nahi khul saka.`),
            verification: { verified: r.ok, evidence: "settings URI launch result" } };
          break;
        }
        // Win11 Notepad/Paint/Calculator are Store apps: bare
        // .exe spawn ENOENTs; cmd start resolves like Start menu.
        const winStore = platform === "win32" && ["notepad", "calculator", "paint"].includes(name);
        const cmd = platform === "darwin" ? "open" : winStore ? "cmd.exe" : target;
        const args = platform === "darwin" ? ["-a", target]
          : winStore ? ["/c", "start", "", name === "calculator" ? "calculator:" : name] : [];
        const child = (deps.spawn || spawn)(cmd, args, { detached: true, stdio: "ignore", windowsHide: false });
        let spawnError = "";
        child.on("error", (e) => { spawnError = String(e.message || e); });
        child.unref();
        await new Promise((r) => setTimeout(r, 900));
        // Win11 Store apps run under different image names.
        const variants = { calculator: ["CalculatorApp.exe", "calc.exe"],
          paint: ["mspaint.exe", "PaintStudio.View.exe"], notepad: ["notepad.exe"] }[name]
          || [path.basename(target)];
        let running = false;
        if (!spawnError) for (const v of variants) {
          if (await processRunning(v, platform).catch(() => false)) { running = true; break; }
        }
        result = spawnError
          ? { ok: false, message: say(`I could not open ${name} (${spawnError}). It may not be installed.`, `${name} nahi khul saka, shayad installed nahi hai.`),
              verification: { verified: false, evidence: spawnError } }
          : running
            ? { ok: true, message: say(`Opened ${name}.`, `${name} khul gaya.`),
                verification: { verified: true, evidence: "process is running after launch" } }
            : { ok: false, message: say(`I tried to open ${name} but couldn't confirm it opened. Check the screen — I won't claim it's open.`, `${name} kholne ki try ki lekin confirm nahi hua ke khula hai. Screen check karo.`),
                verification: { verified: false, evidence: "launch spawned; process not seen running" } };
        break;
      }
      case "close-app": {
        const name = appNameFrom(request) || "chrome";
        const table = APPS[platform] || APPS.linux;
        const target = table[name] || name;
        const r = platform === "win32"
          ? await run("taskkill", ["/IM", target.endsWith(".exe") ? target : `${target}.exe`])
          : platform === "darwin"
            ? await run("osascript", ["-e", `tell application "${target}" to quit`])
            : await run("pkill", ["-x", target]);
        const still = await processRunning(path.basename(target), platform).catch(() => false);
        result = { ok: r.ok || !still,
          message: !still ? say(`Closed ${name}.`, `${name} band ho gaya.`)
            : say(`${name} is still open — it may be asking to save something. Check its window.`, `${name} abhi khula hai, shayad save pooch raha hai.`),
          verification: { verified: !still, evidence: still ? "process still running after close" : "process gone after close" } };
        break;
      }
      case "delete-file":
      case "install":
        // Approved dangerous work is handed to the existing
        // executor cases (trash / winget) — never a raw shell.
        result = { ok: false, handoff: task.op,
          message: say("Permission noted — handing this to the safe delete/install route.", "Ijazat mil gayi — mehfooz tareeke se kar raha hun."),
          verification: { verified: false, evidence: "handoff to executor safe route" } };
        break;
      default:
        result = { ok: false,
          message: say("I could not work out a safe PC command for that. Tell me the file or program name, and I'll do it — or I can try with the mouse.",
            "Is kaam ka mehfooz PC tareeka samajh nahi aya. File ya program ka naam bata do, kar dunga."),
          verification: { verified: false, evidence: "no safe operation matched, nothing ran" } };
    }
  } catch (e) {
    result = { ok: false, message: say(`That PC task failed: ${String(e.message || e)}`, `PC wala kaam nahi hua: ${String(e.message || e)}`),
      verification: { verified: false, evidence: String(e.message || e) } };
  }
  log({ request, op: task.op, result: result.ok ? "ok" : "failed", evidence: result.verification && result.verification.evidence });
  return { ...result, op: task.op, log: commandLog().slice(-5) };
}

module.exports = { classifyPcTask, runPcTask, commandLog, appNameFrom, humanBytes, terminalEvents, onTerminalEvent, largestFiles, fileLimitFrom, isGpuRequest, isWifiRequest, isIpRequest, learnedHintOp, parseDxdiagReport, gpuMessage, parseNetshInterfaces, wifiMessage };
