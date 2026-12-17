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
  const label = task0.label || "PC task";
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
  const task = classifyPcTask(request);
  const urdu = /\b(karo|kholo|dhundo|dikhao|kitni|mera|meri|hai)\b/i.test(request);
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

module.exports = { classifyPcTask, runPcTask, commandLog, appNameFrom, humanBytes, terminalEvents, onTerminalEvent, largestFiles, fileLimitFrom };
