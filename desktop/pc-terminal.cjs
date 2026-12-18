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
const crypto = require("crypto");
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
const FORBIDDEN = /\b(registry|regedit|run as admin|administrator|sudo|format|wipe|firewall band|bitlocker band|windows reset|reset windows)\b/i;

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

/** Battery health/capacity question about this PC. Pure
 * knowledge ("battery kya hai") is not this; a how-to task
 * that says do it on my PC / tell me the capacity is. */
function isBatteryRequest(text) {
  const t = String(text || "").toLowerCase();
  if (/\bpowercfg\b/.test(t) && /battery/.test(t)) return true;
  if (!/\b(battery|battri)\b/.test(t)) return false;
  if (/\b(kya hai|kya hota|what is|kaise kaam|how does|kyun|why)\b/.test(t)
      && !/\b(my|mera|mere|meri|pc|computer|capacity|health|report|check|batao)\b/.test(t))
    return false;
  return /\b(health|capacity|report|design capacity|full charge|wear|kitni|kitna|check|batao|dekho|my|mera|mere|meri|pc|computer|laptop|percentage|percent|%)\b/.test(t);
}

/**
 * Backend-search hint -> a SAFE learned terminal operation.
 * Search text is data, never a command: only allow-listed
 * known-safe operations execute (dxdiag-class GPU check,
 * netsh Wi-Fi check, ipconfig, powercfg battery report), never an arbitrary command
 * copied from a web page. Zain's rule: unknown task -> hidden
 * backend search learns how -> the learned safe command
 * EXECUTES in the terminal, user only sees the answer.
 */
function learnedHintOp(hint, request) {
  // Request + searched method together: the method names the
  // tool, the request names the goal. Either alone missed
  // most unknown tasks (Zain: "searches wala kam bekar, nhi
  // kar raha kaam") — only 6 ops were mapped, so a searched
  // method for anything else changed nothing and never ran.
  const h = `${String(request || "")} ${String(hint || "")}`;
  // File create/rename/copy/move/ZIP, Defender scan and
  // update install are mutating: NEVER mapped from search
  // text, even when a page names the exact cmdlet. Those
  // run only on the user's own order, permission-gated.
  if (/compress-archive|expand-archive|copy-item|move-item|rename-item|new-item|start-mpscan|install.*windows update|windows update.*install/i.test(h))
    return null;
  if (/get-mpcomputerstatus|defender (status|protection)|antivirus (status|enabled)|real-?time protection/i.test(h))
    return "defender-status";
  if (/microsoft\.update\.session|pending windows updates?|windows update (status|pending|available)/i.test(h))
    return "windows-update-status";
  if (/netsh\s+wlan|wlan show interfaces|wi-?fi[^.]{0,60}\b(signal|channel)\b|\b(signal|channel)\b[^.]{0,60}wi-?fi/i.test(h))
    return "wifi-info";
  if (/dxdiag|win32_videocontroller|video controller|graphics card.*driver|driver.*graphics/i.test(h))
    return "gpu-info";
  if (/\bipconfig\b/i.test(h))
    return "ip-info";
  if (/powercfg[^.]{0,40}batteryreport|batteryreport|battery[^.]{0,60}\b(health|report|design capacity|full charge capacity)\b|\b(design capacity|full charge capacity)\b[^.]{0,60}battery/i.test(h))
    return "battery-health";
  // Out-of-box unknown tasks (Zain 2026-12-18): a vague ask
  // ("mera PC Windows 11 ke liye tayyar hai?") is unknown to
  // the classifier; backend search names TPM/Secure Boot and
  // this allow-listed read-only hardware check executes.
  if (/\btpm\b|secure boot|win32_tpm|get-tpm|confirm-securebootuefi/i.test(h))
    return "hardware-info";
  if (/win32_bios|bios version|motherboard|baseboard|win32_baseboard/i.test(h))
    return "hardware-info";
  if (/get-physicaldisk|disk health|smart status|win32_diskdrive/i.test(h))
    return "hardware-info";
  if (/get-dnsclientserveraddress|dns server/i.test(h))
    return "hardware-info";
  // Read-only safe ops a searched method can legitimately
  // name. Dangerous ops (delete/install/close/power/network
  // toggle/startup-disable) are NEVER mapped from search
  // text — those stay permission-gated on the user's order.
  if (/duplicate files?|same file (twice|two times)|find duplicates/i.test(h))
    return "duplicate-files";
  if (/downloads? folder[^.]{0,80}\b(space|size|clean|using|used)\b|\b(space|size|clean|using|used)\b[^.]{0,80}downloads? folder|clean(?: up)? (?:my )?downloads?\b/i.test(h))
    return "downloads-space";
  if (/startup apps?|apps? (that )?(start|launch|open) (automatically|at (sign-in|login|startup|boot))|win32_startupcommand|task manager.{0,30}startup/i.test(h))
    return "startup-apps";
  if (/unused apps?|apps? (not|never) used|haven.t used|not used in \d+ (months?|mahine)/i.test(h))
    return "unused-apps";
  if (/largest files?|biggest files?|sab se bari files?/i.test(h))
    return "largest-files";
  if (/oldest files?|sab se purani files?/i.test(h))
    return "oldest-files";
  if (/disk space|free space|storage (full|space)|drive (full|space)|get-psdrive|win32_logicaldisk/i.test(h))
    return "disk-info";
  if (/installed apps?|installed programs?|list of (apps|programs) installed/i.test(h))
    return "installed-apps";
  if (/running programs?|programs? running|apps? running|get-process/i.test(h))
    return "list-programs";
  if (/top processes|cpu usage|memory usage|which (app|program) (is )?using (cpu|memory|ram)|task manager.{0,30}(cpu|memory)/i.test(h))
    return "top-processes";
  if (/bluetooth devices?|paired devices?/i.test(h))
    return "bluetooth-devices";
  if (/\bprinters?\b|get-printer/i.test(h))
    return "printers";
  if (/recycle bin/i.test(h))
    return "recycle-bin";
  if (/windows version|os version|build number|winver/i.test(h))
    return "windows-version";
  if (/network adapters?|ethernet adapter|get-netadapter/i.test(h))
    return "network-adapters";
  if (/system info|how much (ram|memory)|ram (kitni|installed)|cpu (konsa|model|info)|processor (konsa|model)/i.test(h))
    return "system-info";
  return null;
}

/** System volume intent (Roman Urdu + English). Tab/song named
 * without PC/system = tab media, handled by the browser route,
 * never system volume. Returns {action, percent?} or null. */
function volumeActionFrom(text) {
  const t = String(text || "").toLowerCase();
  if (!/\b(volume|awaz|awaaz|sound)\b/.test(t)) return null;
  if (/\b(youtube|you tube|song|gaana|video|tab|chrome)\b/.test(t)
      && !/\b(pc|computer|system|windows|laptop)\b/.test(t)) return null;
  const set = /\b(?:volume|awaz|awaaz|sound)\b[^.]*?\b(\d{1,3})\s*(%|percent|per cent)\b/.exec(t)
    || /\b(\d{1,3})\s*(%|percent|per cent)\b[^.]*?\b(?:volume|awaz|awaaz|sound)\b/.exec(t);
  if (set) return { action: "set", percent: Math.max(0, Math.min(100, Number(set[1]))) };
  if (/\bunmute\b|\b(awaz|awaaz|sound)\b[^.]*\b(on|wapis|wapas)\b/.test(t))
    return { action: "unmute" };
  if (/\bmute\b|\b(awaz|awaaz|sound)\b[^.]*\bband\b/.test(t))
    return { action: "mute" };
  if (/\b(full|max|maximum)\b/.test(t)) return { action: "set", percent: 100 };
  if (/\b(kam|ghatao|down|lower|decrease|slow)\b/.test(t)) return { action: "down" };
  if (/\b(zyada|ziyada|barhao|badhao|up|raise|increase|tez)\b/.test(t)) return { action: "up" };
  return null;
}
const WIN_VOLUME_PS = [
  "$src = @'",
  "using System; using System.Runtime.InteropServices;",
  "[Guid(\"5CDF2C82-841E-4546-9722-0CF74078229A\"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]",
  "interface IAudioEndpointVolume { int _1(); int _2(); int _3(); int _4();",
  " int SetMasterVolumeLevelScalar(float f, Guid g); int _6();",
  " int GetMasterVolumeLevelScalar(out float f); int _8(); int _9(); int _10(); int _11();",
  " int SetMute([MarshalAs(UnmanagedType.Bool)] bool b, Guid g);",
  " int GetMute(out bool b); }",
  "[Guid(\"D666063F-1587-4E43-81F1-B948E807363F\"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]",
  "interface IMMDevice { int Activate(ref Guid id, int cls, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }",
  "[Guid(\"A95664D2-9614-4F35-A746-DE8DB63617E6\"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]",
  "interface IMMDeviceEnumerator { int _1();",
  " int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }",
  "[ComImport, Guid(\"BCDE0395-E52F-467C-8E3D-C4579291692E\")] class MMDeviceEnumeratorComObject { }",
  "public class KelikVolume {",
  " static IAudioEndpointVolume Vol() {",
  "  var en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());",
  "  IMMDevice dev; en.GetDefaultAudioEndpoint(0, 1, out dev);",
  "  Guid iid = typeof(IAudioEndpointVolume).GUID; object o;",
  "  dev.Activate(ref iid, 23, IntPtr.Zero, out o);",
  "  return (IAudioEndpointVolume)o; }",
  " public static float Get() { float f; Vol().GetMasterVolumeLevelScalar(out f); return f; }",
  " public static bool Muted() { bool b; Vol().GetMute(out b); return b; }",
  " public static void Set(float f) { Vol().SetMasterVolumeLevelScalar(f, Guid.Empty); }",
  " public static void Mute(bool b) { Vol().SetMute(b, Guid.Empty); } }",
  "'@",
  "Add-Type -TypeDefinition $src",
  "$before = [math]::Round([KelikVolume]::Get() * 100)",
  "$mutedBefore = [KelikVolume]::Muted()",
  "__ACTION__",
  "$after = [math]::Round([KelikVolume]::Get() * 100)",
  "$mutedAfter = [KelikVolume]::Muted()",
  "Write-Output \"VOLUME before=$before after=$after mutedBefore=$mutedBefore mutedAfter=$mutedAfter\"",
].join("\n");
async function systemVolume(task, platform) {
  const action = task.action;
  if (platform === "win32") {
    const step = action === "up" ? "[KelikVolume]::Set([math]::Min(1, [KelikVolume]::Get() + 0.1)); [KelikVolume]::Mute($false)"
      : action === "down" ? "[KelikVolume]::Set([math]::Max(0, [KelikVolume]::Get() - 0.1))"
      : action === "mute" ? "[KelikVolume]::Mute($true)"
      : action === "unmute" ? "[KelikVolume]::Mute($false)"
      : `[KelikVolume]::Set(${((task.percent ?? 50) / 100).toFixed(2)}); [KelikVolume]::Mute($false)`;
    const r = await run("powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", WIN_VOLUME_PS.replace("__ACTION__", step)], 30000);
    const m = /VOLUME before=(\d+) after=(\d+) mutedBefore=(True|False) mutedAfter=(True|False)/.exec(r.stdout);
    if (!m) return { ok: false, via: "Windows CoreAudio volume script gave no level" };
    return { ok: true, before: Number(m[1]), after: Number(m[2]),
      mutedBefore: m[3] === "True", mutedAfter: m[4] === "True",
      via: "Windows CoreAudio IAudioEndpointVolume" };
  }
  if (platform === "darwin") {
    const read = async () => {
      const r = await run("osascript", ["-e",
        "set v to output volume of (get volume settings)\nset m to output muted of (get volume settings)\nreturn (v as string) & \"|\" & (m as string)"]);
      const m = /(\d+)\|(true|false)/.exec(r.stdout);
      return m ? { level: Number(m[1]), muted: m[2] === "true" } : null;
    };
    const before = await read();
    if (!before) return { ok: false, via: "osascript volume read failed" };
    const target = action === "up" ? Math.min(100, before.level + 10)
      : action === "down" ? Math.max(0, before.level - 10)
      : action === "set" ? (task.percent ?? 50) : before.level;
    const script = action === "mute" ? "set volume output muted true"
      : action === "unmute" ? "set volume output muted false"
      : `set volume output volume ${target}${action === "down" ? "" : "\nset volume output muted false"}`;
    await run("osascript", ["-e", script]);
    const after = await read();
    if (!after) return { ok: false, via: "osascript volume re-read failed" };
    return { ok: true, before: before.level, after: after.level,
      mutedBefore: before.muted, mutedAfter: after.muted, via: "osascript volume settings" };
  }
  // Linux: PulseAudio/PipeWire pactl on the default sink.
  const read = async () => {
    const v = await run("pactl", ["get-sink-volume", "@DEFAULT_SINK@"]);
    const m = /(\d+)%/.exec(v.stdout);
    const mu = await run("pactl", ["get-sink-mute", "@DEFAULT_SINK@"]);
    return m ? { level: Number(m[1]), muted: /yes/i.test(mu.stdout) } : null;
  };
  const before = await read();
  if (!before) return { ok: false, via: "pactl gave no default-sink volume" };
  if (action === "mute") await run("pactl", ["set-sink-mute", "@DEFAULT_SINK@", "1"]);
  else if (action === "unmute") await run("pactl", ["set-sink-mute", "@DEFAULT_SINK@", "0"]);
  else {
    const arg = action === "up" ? "+10%" : action === "down" ? "-10%" : `${task.percent ?? 50}%`;
    await run("pactl", ["set-sink-volume", "@DEFAULT_SINK@", arg]);
    if (action !== "down") await run("pactl", ["set-sink-mute", "@DEFAULT_SINK@", "0"]);
  }
  const after = await read();
  if (!after) return { ok: false, via: "pactl re-read failed" };
  return { ok: true, before: before.level, after: after.level,
    mutedBefore: before.muted, mutedAfter: after.muted, via: "pactl @DEFAULT_SINK@" };
}


function brightnessActionFrom(text){
  const t=String(text||"").toLowerCase();
  if(!/\b(brightness|roshni|screen light|display light)\b/.test(t)) return null;
  const m=/\b(\d{1,3})\s*(%|percent\b)/.exec(t);
  if(m) return {action:"set",percent:Math.max(0,Math.min(100,Number(m[1])))};
  if(/\b(kam|ghatao|down|lower|decrease|dim)\b/.test(t)) return {action:"down"};
  if(/\b(zyada|ziyada|barhao|badhao|up|raise|increase|tez|full)\b/.test(t)) return {action:"up"};
  return {action:"get"};
}
const SETTINGS_PAGES=[
  [/wi-?fi|network|internet/,"Wi-Fi","ms-settings:network-wifi"],
  [/bluetooth/,"Bluetooth","ms-settings:bluetooth"],
  [/display|screen|brightness/,"Display","ms-settings:display"],
  [/sound|audio|volume|awaz/,"Sound","ms-settings:sound"],
  [/apps|programs/,"Apps","ms-settings:appsfeatures"],
  [/update/,"Windows Update","ms-settings:windowsupdate"],
  [/battery|power/,"Power & battery","ms-settings:batterysaver"],
  [/privacy|camera|microphone|mic/,"Privacy","ms-settings:privacy"],
];
function settingsPageFrom(text){
  const t=String(text||"").toLowerCase();
  if(!/\b(settings|setting)\b/.test(t)||!/\b(kholo|open|dikhao|show|jao)\b/.test(t)) return null;
  for(const [re,page,uri] of SETTINGS_PAGES) if(re.test(t)) return {page,uri};
  return {page:"Settings",uri:"ms-settings:"};
}
async function psLines(script,timeout=30000){const r=await run("powershell.exe",["-NoProfile","-NonInteractive","-Command","$ErrorActionPreference='SilentlyContinue'; $ProgressPreference='SilentlyContinue'; "+script],timeout);return r;}

/** Windows 11 readiness, real-Windows proof (Zain PC 3.20.74:
 * terminal failed twice, then generic give-up). Root causes:
 * one monolithic script printed only at the END, so a slow
 * Get-PhysicalDisk/Get-Tpm module load or the 20s timeout
 * killed it with empty stdout; Get-Tpm and
 * Confirm-SecureBootUEFI both need admin and silently gave
 * nothing for a standard user; and the vague ask classified
 * "unknown", so the first terminal run was a guaranteed fail
 * before recovery even searched. Now: each check is its own
 * small parallel script emitting KEY=value immediately,
 * admin-only checks fall back to standard-user reads
 * (PnP security device for TPM presence, SecureBoot state
 * value for Secure Boot), RAM/disk come from Node itself,
 * and unreadable items are reported as unknown — honest
 * partial, never a whole-task fail and never invented. */
const HW_SCRIPTS = {
  core: "$o=Get-CimInstance Win32_OperatingSystem|Select-Object -First 1; $c=Get-CimInstance Win32_Processor|Select-Object -First 1; $b=Get-CimInstance Win32_BIOS|Select-Object -First 1; Write-Output ('OS='+$o.Caption+'|'+$o.BuildNumber); Write-Output ('CPU='+$c.Name+'|'+$c.NumberOfCores+'|'+$c.MaxClockSpeed); Write-Output ('BIOS='+$b.Manufacturer+' '+$b.SMBIOSBIOSVersion)",
  tpm: "$t=$null; try{$t=Get-Tpm -ErrorAction Stop}catch{}; if($t){Write-Output ('TPM='+$t.TpmPresent+'|'+$t.TpmReady+'|'+$t.SpecVersion)}else{$w=$null; try{$w=Get-CimInstance -Namespace 'root\\CIMV2\\Security\\MicrosoftTpm' -ClassName Win32_Tpm -ErrorAction Stop|Select-Object -First 1}catch{}; if($w){Write-Output ('TPM=True|'+$w.IsActivated_InitialValue+'|'+$w.SpecVersion)}else{$p=Get-PnpDevice -Class SecurityDevices|Where-Object{$_.FriendlyName -match 'Trusted Platform Module|TPM'}|Select-Object -First 1; if($p){Write-Output ('TPM_PNP='+$p.FriendlyName+'|'+$p.Status)}else{Write-Output 'TPM=unknown'}}}",
  secureBoot: "$sb=$null; try{$sb=Confirm-SecureBootUEFI -ErrorAction Stop}catch{}; if($null -ne $sb){Write-Output ('SECUREBOOT='+$sb)}else{$v=(Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\SecureBoot\\State' -Name UEFISecureBootEnabled).UEFISecureBootEnabled; if($null -ne $v){Write-Output ('SECUREBOOT_REG='+$v)}else{Write-Output 'SECUREBOOT=unknown'}}",
};
function parseHardwareLines(stdout) {
  const out = {};
  for (const line of String(stdout || "").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}
async function hardwareInfo(platform, home, sysInfo) {
  const ramBytes = (sysInfo && sysInfo.ramBytes) || os.totalmem();
  let diskBytes = null, diskFree = null;
  try {
    const st = fs.statfsSync(platform === "win32" ? (home || "C:\\").slice(0, 3) : (home || os.homedir()));
    diskBytes = st.blocks * st.bsize; diskFree = st.bavail * st.bsize;
  } catch { /* disk unknown, said plainly */ }
  if (sysInfo && sysInfo.diskBytes) { diskBytes = sysInfo.diskBytes; diskFree = sysInfo.diskFree ?? diskFree; }
  if (platform !== "win32")
    return { facts: {}, ramBytes, diskBytes, diskFree, via: "Node os/fs only (not Windows)" };
  const [core, tpm, sb] = await Promise.all([
    psLines(HW_SCRIPTS.core, 15000), psLines(HW_SCRIPTS.tpm, 15000),
    psLines(HW_SCRIPTS.secureBoot, 15000)]);
  const facts = { ...parseHardwareLines(core.stdout),
    ...parseHardwareLines(tpm.stdout), ...parseHardwareLines(sb.stdout) };
  const via = `parallel read-only checks (core ${core.ok ? "ok" : "failed"}, TPM ${tpm.ok ? "ok" : "failed"}, SecureBoot ${sb.ok ? "ok" : "failed"})`;
  return { facts, ramBytes, diskBytes, diskFree, via };
}
function hardwareMessage(hw, urdu) {
  const f = hw.facts || {};
  const lines = [], fails = [], unknowns = [];
  const yes = (v) => /^(true|1)$/i.test(String(v || ""));
  if (f.OS) lines.push(`Windows: ${f.OS.split("|")[0]} (build ${f.OS.split("|")[1] || "?"})`);
  else unknowns.push(urdu ? "Windows version" : "Windows version");
  const cpu = (f.CPU || "").split("|");
  if (cpu[0]) {
    lines.push(`CPU: ${cpu[0].trim()} (${cpu[1] || "?"} cores, ${cpu[2] ? (Number(cpu[2]) / 1000).toFixed(1) + " GHz" : "speed unknown"})`);
    if (Number(cpu[1]) < 2 || (Number(cpu[2]) && Number(cpu[2]) < 1000))
      fails.push(urdu ? "CPU Windows 11 ki kam-az-kam had se neeche hai" : "CPU is below the Windows 11 minimum");
  } else unknowns.push("CPU");
  lines.push(`RAM: ${humanBytes(hw.ramBytes)}`);
  if (hw.ramBytes < 4 * 1024 ** 3) fails.push(urdu ? "RAM 4 GB se kam hai" : "RAM is under 4 GB");
  if (hw.diskBytes) {
    lines.push(`${urdu ? "Disk" : "Storage"}: ${humanBytes(hw.diskBytes)} (${humanBytes(hw.diskFree || 0)} free)`);
    if (hw.diskBytes < 64 * 1024 ** 3) fails.push(urdu ? "storage 64 GB se kam hai" : "storage is under 64 GB");
  } else unknowns.push(urdu ? "disk size" : "storage size");
  if (f.TPM && f.TPM !== "unknown") {
    const [present, ready, version] = f.TPM.split("|");
    lines.push(`TPM: present ${present}, ready ${ready}, version ${version || "?"}`);
    if (!yes(present)) fails.push(urdu ? "TPM nahi mila" : "no TPM found");
    else if (version && parseFloat(version) < 2) fails.push(urdu ? `TPM ${version} hai, Windows 11 ko 2.0 chahiye` : `TPM is ${version}, Windows 11 needs 2.0`);
    else if (!version) unknowns.push(urdu ? "TPM version (admin ke baghair nahi parha gaya)" : "TPM version (needs admin to read)");
  } else if (f.TPM_PNP) {
    lines.push(`TPM: ${f.TPM_PNP.split("|")[0]} (${f.TPM_PNP.split("|")[1] || "status unknown"})`);
    unknowns.push(urdu ? "TPM version (admin ke baghair nahi parha gaya)" : "TPM version (needs admin to read)");
  } else unknowns.push(urdu ? "TPM (admin ke baghair confirm nahi hua)" : "TPM (could not confirm without admin)");
  if (f.SECUREBOOT && f.SECUREBOOT !== "unknown") {
    lines.push(`Secure Boot: ${f.SECUREBOOT}`);
    if (!yes(f.SECUREBOOT)) fails.push(urdu ? "Secure Boot band hai" : "Secure Boot is off");
  } else if (f.SECUREBOOT_REG != null && f.SECUREBOOT_REG !== "") {
    lines.push(`Secure Boot: ${yes(f.SECUREBOOT_REG) ? "on" : "off"}`);
    if (!yes(f.SECUREBOOT_REG)) fails.push(urdu ? "Secure Boot band hai" : "Secure Boot is off");
  } else unknowns.push(urdu ? "Secure Boot (admin ke baghair confirm nahi hua)" : "Secure Boot (could not confirm without admin)");
  if (f.BIOS) lines.push(`BIOS: ${f.BIOS}`);
  const verdict = fails.length
    ? (urdu ? `Windows 11 ke liye tayyar nahi: ${fails.join("; ")}.` : `Not ready for Windows 11: ${fails.join("; ")}.`)
    : unknowns.length
      ? (urdu ? `Jo check ho saka wo theek hai, lekin ye confirm nahi ho saka: ${unknowns.join(", ")}. Is liye main tayyar hone ka dawa nahi karunga — PC Health Check app se final confirm kar lo.`
              : `Everything I could check passes, but I could not confirm: ${unknowns.join(", ")}. So I won't claim it is ready — confirm finally with the PC Health Check app.`)
      : (urdu ? "Ye PC Windows 11 ke liye tayyar hai — saari checks pass hain." : "This PC is ready for Windows 11 — every check passes.");
  return { message: `${lines.join("\n")}\n${verdict}`,
    fails, unknowns, partial: unknowns.length > 0 && !fails.length };
}


/** Oldest-files intent (Roman Urdu + English), not newest. */
function isOldestFilesRequest(text) {
  const t = String(text || "").toLowerCase();
  return /\b(oldest|purani|purane|puraani|sab se purani|sabse purani|earliest)\b/.test(t)
    && /\b(file|files|document|documents|tasveer|tasveeren|photo|photos|downloads|documents|desktop|pictures)\b/.test(t);
}
function wantsArchiveAdvice(request) {
  return /\b(archive|rakhun|rakhu|keep|konsi|kaun si|which.*(keep|delete)|delete karun|safe tareeqe|safe way|backup)\b/i
    .test(String(request || ""));
}
function archiveAdviceFor(file, urdu) {
  const ext = path.extname(file.name).toLowerCase();
  const say = (en, ur) => en;
  if ([".exe", ".msi", ".dmg", ".pkg", ".appimage"].includes(ext))
    return say("review: old installer — keep only if you still need this exact version; otherwise archive it once, verify the copy, then it is a delete candidate",
      "review: purana installer hai — sirf tab rakho jab yehi version chahiye; warna ek archive copy bana kar verify karo, phir ye delete candidate hai");
  if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext))
    return say("keep one verified archive copy; do not delete until it opens and a second backup exists",
      "ek verified archive copy rakho; jab tak khul kar check aur dusra backup na ho, delete mat karo");
  if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".mp4", ".mov", ".mp3", ".wav"].includes(ext))
    return say("keep + back up: personal media is hard to replace; archive a second copy before removing it from here",
      "rakho + backup karo: personal media dobara nahi milta; yahan se hatane se pehle dusri archive copy banao");
  if ([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md", ".csv"].includes(ext))
    return say("keep + back up unless you know a newer final copy exists; documents are cheap to archive",
      "rakho + backup karo, jab tak pakka na ho ke nayi final copy maujood hai; document archive karna sasta hai");
  if ([".vsix", ".iso", ".img"].includes(ext))
    return say("review: package/image — keep only for rollback or offline install; otherwise archive once and verify before deleting",
      "review: package/image hai — sirf rollback ya offline install ke liye rakho; warna ek archive copy verify karke delete candidate hai");
  return say("review before deleting: open it once, archive a verified copy if it matters, delete only after the copy checks out",
    "delete se pehle review karo: ek dafa khol kar dekho, zaroori ho to verified archive copy banao, copy check hue baghair delete mat karo");
}
/** Scan the four user folders (bounded recursion, hidden and
 *  dependency folders skipped), oldest modified first. */
function oldestFiles(request, home) {
  const limit = fileLimitFrom(request);
  const roots = ["Downloads", "Documents", "Desktop", "Pictures"];
  const found = [];
  let scannedFolders = 0;
  const skip = new Set(["node_modules", ".git", "__pycache__"]);
  const walk = (dir, root, depth) => {
    if (depth > 5 || found.length >= 20000) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    scannedFolders++;
    for (const e of entries) {
      if (e.name.startsWith(".") || skip.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { walk(full, root, depth + 1); continue; }
      if (!e.isFile()) continue;
      try {
        const st = fs.statSync(full);
        found.push({ name: e.name, dir: root,
          rel: path.relative(path.join(home, root), full),
          size: st.size, mtime: st.mtimeMs });
      } catch { /* unreadable file: skip, never invent */ }
    }
  };
  for (const root of roots) {
    const dir = path.join(home, root);
    if (fs.existsSync(dir)) walk(dir, root, 0);
  }
  found.sort((a, b) => a.mtime - b.mtime || a.name.localeCompare(b.name));
  return { limit, total: found.length, scannedFolders,
    files: found.slice(0, limit) };
}
function oldestMessage(result, urdu) {
  const say = (en, ur) => en;
  if (!result.files.length)
    return say("No files found in Downloads, Documents, Desktop or Pictures.",
      "Downloads, Documents, Desktop ya Pictures mein koi file nahi mili.");
  const lines = result.files.map((f, i) => {
    const date = new Date(f.mtime).toISOString().slice(0, 10);
    return `${i + 1}. ${f.name} (${f.dir}, ${date}, ${humanBytes(f.size)}) — ${archiveAdviceFor(f, urdu)}`;
  });
  return say(`Oldest ${result.files.length} of ${result.total} files (oldest first; nothing moved or deleted):\n${lines.join("\n")}`,
    `Sab se purani ${result.files.length} files, kul ${result.total} mein se (sab se purani pehle; kuch move ya delete nahi kiya):\n${lines.join("\n")}`);
}


/** Duplicate-files intent (Zain PC 3.20.76 screenshot,
 * out-of-box prompt never given before: "Mere PC mein
 * duplicate files dhoondo, internet par dekho konsi delete
 * karna safe hai" — Kelik answered "I couldn't find ...",
 * and a failed "Delete a file" terminal panel sat above it:
 * delete+files classified as the dangerous delete op even
 * though "konsi delete karna safe hai" is an ADVICE ask).
 * This is a READ-ONLY hash scan + keep/delete-candidate
 * advice + hidden backend search. Nothing is ever deleted
 * on an advice ask; an explicit delete order first shows
 * the exact extra copies and needs permission, and only an
 * approved rerun moves extras (never the kept copy) to the
 * Recycle Bin/trash, re-hashing each file first. */
function isDuplicateFilesRequest(text) {
  const t = String(text || "").toLowerCase();
  return /\b(duplicate|duplicates|do do copies|do copies|ek jaisi files|same files|identical files|copy files)\b/.test(t)
    && /\b(file|files|document|documents|tasveer|tasveeren|photo|photos|downloads|desktop|pictures|pc|computer)\b/.test(t);
}
/** Explicit delete ORDER, not advice: "duplicate files delete
 *  karo" yes; "konsi delete karna safe hai / which duplicates
 *  are safe to delete / delete kese karun" no. */
function duplicateDeleteOrder(text) {
  const t = String(text || "").toLowerCase();
  if (!/\b(delete|hatao|remove|erase|trash)\b/.test(t)) return false;
  if (/\b(konsi|kaun si|which|safe hai|safe hain|safe to|kese|kaise|how|batao|advice|karna chahiye|karun ya|should i)\b/.test(t)) return false;
  return /\b(delete|hatao|remove|erase)\b[^.]*\b(karo|kar do|kardo|kar dein|please)\b/.test(t)
    || /^(delete|remove|erase)\b/.test(t.trim());
}
function hashFileSync(full) {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(full, "r");
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0)
      hash.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return hash.digest("hex");
}
/** Which copy to keep: a real home folder beats Downloads,
 *  an original name beats " (1)"/"copy", then the oldest. */
function duplicateKeepRank(f) {
  const folderRank = { Documents: 0, Desktop: 1, Pictures: 2, Downloads: 3 }[f.dir] ?? 4;
  const copyName = /\(\d+\)|\bcopy\b| - copy/i.test(f.name) ? 1 : 0;
  return [copyName, folderRank, f.mtime];
}
/** Bounded read-only scan of the four user folders. Only
 *  same-size files are hashed (size alone never proves a
 *  duplicate); hashing is capped and any cap hit is said
 *  plainly instead of claiming a complete scan. */
function duplicateFiles(home) {
  const roots = ["Downloads", "Documents", "Desktop", "Pictures"];
  const found = [];
  let scannedFolders = 0;
  const skip = new Set(["node_modules", ".git", "__pycache__"]);
  const walk = (dir, root, depth) => {
    if (depth > 5 || found.length >= 20000) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    scannedFolders++;
    for (const e of entries) {
      if (e.name.startsWith(".") || skip.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { walk(full, root, depth + 1); continue; }
      if (!e.isFile()) continue;
      try {
        const st = fs.statSync(full);
        if (st.size > 0) found.push({ name: e.name, dir: root, full,
          rel: path.relative(path.join(home, root), full),
          size: st.size, mtime: st.mtimeMs });
      } catch { /* unreadable file: skip, never invent */ }
    }
  };
  for (const root of roots) {
    const dir = path.join(home, root);
    if (fs.existsSync(dir)) walk(dir, root, 0);
  }
  const bySize = new Map();
  for (const f of found) {
    if (!bySize.has(f.size)) bySize.set(f.size, []);
    bySize.get(f.size).push(f);
  }
  const MAX_HASH_FILES = 2000, MAX_HASH_BYTES = 4 * 1024 * 1024 * 1024;
  let hashed = 0, hashedBytes = 0, truncated = false;
  const byHash = new Map();
  // Largest same-size sets first, so a cap hit still covers
  // the copies wasting the most space.
  const candidates = [...bySize.values()].filter((g) => g.length > 1)
    .sort((a, b) => b[0].size - a[0].size).flat();
  for (const f of candidates) {
    if (hashed >= MAX_HASH_FILES || hashedBytes + f.size > MAX_HASH_BYTES) {
      truncated = true; continue;
    }
    try { f.hash = hashFileSync(f.full); } catch { continue; }
    hashed++; hashedBytes += f.size;
    if (!byHash.has(f.hash)) byHash.set(f.hash, []);
    byHash.get(f.hash).push(f);
  }
  const groups = [...byHash.entries()]
    .filter(([, g]) => g.length > 1)
    .map(([hash, g]) => {
      const files = g.slice().sort((a, b) => {
        const ra = duplicateKeepRank(a), rb = duplicateKeepRank(b);
        return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
      });
      return { hash, size: files[0].size, files,
        keep: files[0], extras: files.slice(1),
        wasted: files[0].size * (files.length - 1) };
    })
    .sort((a, b) => b.wasted - a.wasted);
  return { total: found.length, scannedFolders, hashed, truncated,
    groups, wasted: groups.reduce((s, g) => s + g.wasted, 0),
    extraCount: groups.reduce((s, g) => s + g.extras.length, 0) };
}
function duplicateMessage(result, urdu) {
  const say = (en, ur) => en;
  if (!result.groups.length)
    return say(`No duplicate files found — ${result.total} files checked in Downloads, Documents, Desktop and Pictures, ${result.hashed} same-size files hash-checked (SHA-256). Nothing was deleted.${result.truncated ? " The hash cap was hit, so very large same-size sets were not all checked." : ""}`,
      `Koi duplicate file nahi mili — Downloads, Documents, Desktop aur Pictures mein ${result.total} files check ki, ${result.hashed} same-size files hash (SHA-256) se verify ki. Kuch delete nahi kiya.${result.truncated ? " Hash ki hadd aa gayi thi, is liye bohat bari same-size files sab check nahi hui." : ""}`);
  const shown = result.groups.slice(0, 10);
  const lines = shown.map((g, i) => {
    const copies = g.files.map((f) =>
      `${f === g.keep ? say("keep", "rakho") : say("delete candidate", "delete candidate")}: ${f.name} (${f.dir}${f.rel !== f.name ? `/${path.dirname(f.rel)}` : ""}, ${new Date(f.mtime).toISOString().slice(0, 10)})`).join("; ");
    return `${i + 1}. ${humanBytes(g.size)} x ${g.files.length} — ${copies}`;
  });
  const more = result.groups.length > shown.length
    ? say(`\n…and ${result.groups.length - shown.length} more duplicate group(s).`,
        `\n…aur ${result.groups.length - shown.length} duplicate group(s) bhi hain.`) : "";
  return say(`Found ${result.groups.length} duplicate group(s), ${result.extraCount} extra cop${result.extraCount === 1 ? "y" : "ies"} wasting ${humanBytes(result.wasted)} — hash-verified identical (SHA-256), ${result.total} files checked, nothing deleted:\n${lines.join("\n")}${more}\nSafe way: keep the marked copy, the extras are delete candidates only after you confirm — I will never delete them without your permission, and then only to the Recycle Bin so they can be restored.${result.truncated ? " The hash cap was hit, so very large same-size sets were not all checked." : ""}`,
    `${result.groups.length} duplicate group(s) mile, ${result.extraCount} extra copies ${humanBytes(result.wasted)} jagah le rahi hain — hash (SHA-256) se pakka ek jaisi hain, ${result.total} files check ki, kuch delete nahi kiya:\n${lines.join("\n")}${more}\nSafe tareeqa: jo copy "rakho" likhi hai wo rakho, baqi delete candidates hain sirf tumhari ijazat ke baad — baghair ijazat kabhi delete nahi karunga, aur ijazat mile to bhi Recycle Bin mein jayengi taake wapas aa saken.${result.truncated ? " Hash ki hadd aa gayi thi, is liye bohat bari same-size files sab check nahi hui." : ""}`);
}
/** Move ONE extra copy to Recycle Bin/trash (approved rerun
 *  only). Fixed argv commands; the path is data, escaped for
 *  the one script form Windows needs. */
async function trashDuplicateExtra(file, platform, deps) {
  if (typeof deps.trashFile === "function") {
    try { await deps.trashFile(file.full); return !fs.existsSync(file.full); }
    catch { return false; }
  }
  let r;
  if (platform === "win32") {
    const esc = file.full.replace(/'/g, "''");
    r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${esc}', 'OnlyErrorDialogs', 'SendToRecycleBin')`], 30000);
  } else if (platform === "darwin") {
    r = await run("osascript", ["-e",
      `tell application "Finder" to delete POSIX file "${file.full.replace(/"/g, '\\"')}"`], 30000);
  } else {
    r = await run("gio", ["trash", file.full], 30000);
  }
  return r.ok && !fs.existsSync(file.full);
}


/** Downloads-folder space + safe-clean advice (batch
 *  3.20.80): "Check how much space my Downloads folder is
 *  using, check online what is safe to clean" failed as
 *  multiple terminal tasks — no op owned it ("space" missed
 *  the disk rule, the folder ask missed list-files), so
 *  recovery kept spawning panels. This is a READ-ONLY
 *  recursive bounded scan of the exact Downloads folder:
 *  total size, file count, category sizes, largest and
 *  oldest items, safe-clean candidates with reasons, and
 *  the online half via hidden backend search with a generic
 *  query only (file names/paths never leave the PC).
 *  It NEVER deletes: "safe to clean" is advice, an explicit
 *  delete order with no advice/check ask stays on the
 *  dangerous gated path, and the reply carries the
 *  permission note either way. */
function isDownloadsSpaceRequest(text) {
  const t = String(text || "").toLowerCase();
  const folder = /\bdownloads?\s+folder\b/.test(t)
    || /\b(my|mere|meri|mera)\s+downloads?\b/.test(t)
    || /\bclean(?:\s+up)?\s+(?:my\s+)?downloads?\b/.test(t);
  if (!folder) return false;
  if (/\bhow (do|can|to)\b[^.]*\bdownload\b|\bdownload kaise\b|\bkaise download\b/.test(t))
    return false;
  if (!/\b(space|size|using|used|how much|how big|kitni jagah|kitna size|clean|cleanup|clean up|free up|jagah)\b/.test(t))
    return false;
  // Explicit delete ORDER with no advice/check/space ask is
  // not this advice workflow — it stays dangerous/gated.
  if (/\b(delete|hatao|remove|erase)\b/.test(t)
      && !/\b(safe|which|konsi|kaun si|check|how much|space|size|online|internet|advice|should|batao)\b/.test(t))
    return false;
  return true;
}
const DOWNLOADS_CATEGORIES = [
  ["installers", "Installers", new Set([".exe", ".msi", ".dmg", ".pkg", ".deb", ".rpm", ".appimage", ".iso", ".img"])],
  ["archives", "Archives", new Set([".zip", ".rar", ".7z", ".tar", ".gz", ".bz2", ".xz", ".zst", ".cab"])],
  ["videos", "Videos", new Set([".mp4", ".mkv", ".mov", ".avi", ".webm", ".wmv", ".m4v"])],
  ["images", "Images", new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".heif", ".bmp", ".svg", ".tiff", ".avif"])],
  ["documents", "Documents", new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md", ".csv", ".rtf", ".odt", ".epub"])],
  ["apps", "Apps", new Set([".apk", ".ipa", ".vsix", ".crx", ".jar", ".war"])],
  ["other", "Other", new Set()],
];
function downloadsCategoryFor(name, rel) {
  // Files inside a macOS .app bundle are app payload, not
  // loose documents/other.
  if (/(^|[\\/])[^\\/]+\.app([\\/]|$)/i.test(String(rel || name || ""))) return "apps";
  const ext = path.extname(String(name || "")).toLowerCase();
  for (const [key, , exts] of DOWNLOADS_CATEGORIES)
    if (exts.has(ext)) return key;
  return "other";
}
/** Bounded recursive scan of <home>/Downloads only.
 *  Symlinks are never followed (no leaving the folder, no
 *  loops); depth/file caps hit = truncated, said plainly,
 *  totals are then a lower bound, never claimed complete. */
function downloadsSpace(home, nowMs) {
  const dir = path.join(home, "Downloads");
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const categories = {};
  for (const [key, label] of DOWNLOADS_CATEGORIES)
    categories[key] = { label, count: 0, bytes: 0 };
  const base = { path: dir, exists: false, totalBytes: 0, fileCount: 0,
    folderCount: 0, categories, largest: [], oldest: [], candidates: [],
    candidateBytes: 0, checkFirstBytes: 0, truncated: false, skipped: 0 };
  let rootStat = null;
  try { rootStat = fs.statSync(dir); } catch { return base; }
  if (!rootStat.isDirectory()) return base;
  base.exists = true;
  const MAX_DEPTH = 8, MAX_FILES = 20000;
  const files = [];
  const walk = (cur, depth) => {
    if (base.truncated) return;
    if (depth > MAX_DEPTH) { base.truncated = true; return; }
    let entries = [];
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); }
    catch { base.skipped++; return; }
    base.folderCount++;
    for (const e of entries) {
      if (base.truncated) return;
      const full = path.join(cur, e.name);
      if (e.isSymbolicLink()) { base.skipped++; continue; }
      if (e.isDirectory()) { walk(full, depth + 1); continue; }
      if (!e.isFile()) { base.skipped++; continue; }
      if (files.length >= MAX_FILES) { base.truncated = true; return; }
      try {
        const st = fs.statSync(full);
        const rel = path.relative(dir, full);
        files.push({ name: e.name, rel, size: st.size, mtime: st.mtimeMs,
          category: downloadsCategoryFor(e.name, rel) });
      } catch { base.skipped++; }
    }
  };
  walk(dir, 0);
  for (const f of files) {
    base.totalBytes += f.size;
    categories[f.category].count++;
    categories[f.category].bytes += f.size;
  }
  base.fileCount = files.length;
  const bySize = files.slice().sort((a, b) => b.size - a.size || a.rel.localeCompare(b.rel));
  const byAge = files.slice().sort((a, b) => a.mtime - b.mtime || a.rel.localeCompare(b.rel));
  base.largest = bySize.slice(0, 5);
  base.oldest = byAge.slice(0, 5);
  // Safe-clean candidates with reasons. One entry per file,
  // reasons merged; checkFirst = not confirmed safe until
  // the user verifies (archive extraction unknown, duplicate
  // hint unverified, partial download possibly still active).
  const cand = new Map();
  const addCand = (f, reason, checkFirst) => {
    const cur = cand.get(f.rel) || { name: f.name, rel: f.rel, size: f.size,
      mtime: f.mtime, category: f.category, reasons: [], checkFirst: false };
    if (!cur.reasons.includes(reason)) cur.reasons.push(reason);
    cur.checkFirst = cur.checkFirst || Boolean(checkFirst);
    cand.set(f.rel, cur);
  };
  const DAY = 86400000;
  for (const f of files) {
    const ext = path.extname(f.name).toLowerCase();
    const ageDays = Math.max(0, Math.floor((now - f.mtime) / DAY));
    if ([".crdownload", ".part", ".partial", ".download"].includes(ext)) {
      if (ageDays >= 1)
        addCand(f, `partial download left behind (${ageDays} days old) — likely abandoned; confirm the browser is not still downloading it`, false);
      else
        addCand(f, "partial download from today — check first: it may still be downloading", true);
    } else if ([".tmp", ".temp"].includes(ext) && ageDays >= 7) {
      addCand(f, `temp file (${ageDays} days old) — usually safe to clean once no app is using it`, false);
    }
    if (f.category === "installers" && ageDays >= 90)
      addCand(f, `old installer (${ageDays} days old) — if the app is already installed you can usually re-download it; keep only if you need this exact version offline`, false);
    if (f.category === "archives")
      addCand(f, "archive — check first: I cannot tell from the scan whether it was extracted; only safe to clean after the extracted copy or a backup is verified", true);
  }
  // Duplicates hint only: same size AND same name pattern
  // (copy / (1) suffix). Size+name never proves identity —
  // the reason says verify before deleting.
  const stemOf = (name) => path.basename(name, path.extname(name)).toLowerCase()
    .replace(/\s*\(\d+\)\s*$/, "").replace(/[\s_-]+copy(?:\s*\(\d+\))?\s*$/, "").trim();
  const groups = new Map();
  for (const f of files) {
    if (f.size <= 0) continue;
    const key = `${f.size}|${stemOf(f.name)}|${path.extname(f.name).toLowerCase()}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(f);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const copies = g.filter((f) => /\(\d+\)|\bcopy\b/i.test(f.name));
    const extras = copies.length ? copies
      : g.slice().sort((a, b) => a.mtime - b.mtime).slice(1);
    for (const f of extras)
      addCand(f, "possible duplicate (same size and name pattern as another file) — hint only, verify it is identical before deleting; keep one copy", true);
  }
  base.candidates = [...cand.values()]
    .sort((a, b) => b.size - a.size || a.rel.localeCompare(b.rel)).slice(0, 25);
  base.candidateBytes = base.candidates.reduce((s, c) => s + c.size, 0);
  base.checkFirstBytes = base.candidates.filter((c) => c.checkFirst)
    .reduce((s, c) => s + c.size, 0);
  return base;
}
function downloadsSpaceMessage(result) {
  if (!result.exists)
    return `I could not find a Downloads folder at ${result.path}, so I won't guess how much space it uses. Nothing was deleted.`;
  const lines = [
    `Downloads folder: ${result.path}`,
    `Total: ${humanBytes(result.totalBytes)} across ${result.fileCount} file(s) in ${result.folderCount} folder(s), scanned recursively.${result.truncated ? " The scan hit its safety cap, so this total is a lower bound, not the complete size." : ""}${result.skipped ? ` ${result.skipped} item(s) were skipped (symlinks or unreadable).` : ""}`,
    "By category:",
    ...DOWNLOADS_CATEGORIES.map(([key, label]) =>
      `- ${label}: ${humanBytes(result.categories[key].bytes)} (${result.categories[key].count} file(s))`),
  ];
  const item = (f, i) =>
    `${i + 1}. ${f.rel} (${humanBytes(f.size)}, ${new Date(f.mtime).toISOString().slice(0, 10)})`;
  if (result.largest.length)
    lines.push("Largest items:", ...result.largest.map(item));
  if (result.oldest.length)
    lines.push("Oldest items:", ...result.oldest.map(item));
  if (result.candidates.length) {
    lines.push("Safe-clean candidates (advice only — nothing deleted):",
      ...result.candidates.slice(0, 10).map((c, i) =>
        `${i + 1}. ${c.rel} (${humanBytes(c.size)}) — ${c.reasons.join("; ")}`));
    if (result.candidates.length > 10)
      lines.push(`…and ${result.candidates.length - 10} more candidate(s).`);
    lines.push(`Potential space in these candidates: ${humanBytes(result.candidateBytes)}${result.checkFirstBytes ? ` (of which ${humanBytes(result.checkFirstBytes)} is check-first — not confirmed safe until you verify)` : ""}.`);
  } else {
    lines.push("No safe-clean candidates found — nothing here looks like an old installer, partial download, archive or duplicate copy.");
  }
  lines.push("Nothing was deleted. Deleting anything needs your explicit permission first, and then only to the Recycle Bin/trash so it can be restored.");
  return lines.join("\n");
}

/** Unused-apps intent (Zain PC 3.20.76 screenshot, out-of-box
 * prompt never given before: "Mere PC ki wo apps batao jo 6
 * mahine se use nahi hui, internet par dekho unko band karne
 * se PC tez hoga ya nahi" — Kelik gave up: "Ye nahi ho saka
 * yar"). This is a READ-ONLY check + advice: installed apps
 * with last-used evidence, then backend search on whether
 * disabling/uninstalling unused apps speeds a PC up. The
 * hypothetical "band karne se tez hoga ya nahi" is a question,
 * never a close/uninstall order; an explicit uninstall order
 * with no advice ask stays on the dangerous path. */
function isUnusedAppsRequest(text) {
  const t = String(text || "").toLowerCase();
  if (!/\b(apps?|programs?|software)\b/.test(t)) return false;
  return /\b(unused|not used|never used|use nahi|use nhi|istemaal nahi|chalai nahi|chalaya nahi|kholi nahi|khola nahi|last used|aakhri baar|akhri bar)\b/.test(t)
    || (/\b(mahine|mahina|months?|saal|years?)\b/.test(t)
      && /\b(use|istemaal|chalai|chalaya|kholi|khola|open)\b/.test(t)
      && /\b(nahi|nhi|not|never)\b/.test(t));
}
function unusedMonthsFrom(request) {
  const t = String(request || "").toLowerCase();
  const m = t.match(/\b(\d{1,2})\s*(mahine|mahina|months?)\b/);
  if (m) return Math.max(1, Math.min(60, Number(m[1])));
  const y = t.match(/\b(\d{1,2})\s*(saal|years?)\b/);
  if (y) return Math.max(1, Math.min(60, Number(y[1]) * 12));
  if (/\b(ek saal|one year|1 saal)\b/.test(t)) return 12;
  return 6;
}
/** Fixed read-only scripts only — user/search text never
 *  enters them. Apps: uninstall entries (name, install date,
 *  size KB, icon exe). Usage evidence: Prefetch file times
 *  (exe last-run, may need admin — empty is said plainly) and
 *  Recent shortcut times. Startup: names only, so advice can
 *  tell boot-speed apps from disk-space-only apps. */
const UNUSED_APPS_SCRIPTS = {
  apps: "Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -and $_.SystemComponent -ne 1 } | ForEach-Object { $icon=($_.DisplayIcon -replace ',.*$','').Trim('\"'); \"APP|$($_.DisplayName)|$($_.InstallDate)|$($_.EstimatedSize)|$icon\" } | Select-Object -First 300",
  usage: "Get-ChildItem 'C:\\Windows\\Prefetch' -Filter *.pf -ErrorAction SilentlyContinue | ForEach-Object { \"PREFETCH|$($_.Name)|$($_.LastWriteTime.ToString('yyyy-MM-dd'))\" } | Select-Object -First 300; Get-ChildItem \"$env:APPDATA\\Microsoft\\Windows\\Recent\" -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object { \"RECENT|$($_.BaseName)|$($_.LastWriteTime.ToString('yyyy-MM-dd'))\" } | Select-Object -First 200",
  startup: "Get-CimInstance Win32_StartupCommand -ErrorAction SilentlyContinue | ForEach-Object { \"STARTUP|$($_.Name)\" } | Select-Object -First 60",
};
function parseUnusedAppsLines(stdout) {
  const apps = [], prefetch = [], recent = [], startup = [];
  for (const line of String(stdout || "").split(/\r?\n/)) {
    const parts = line.split("|");
    const kind = (parts[0] || "").trim();
    if (kind === "APP" && parts[1]) {
      const rawDate = (parts[2] || "").trim();
      const iso = /^\d{8}$/.test(rawDate)
        ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}` : "";
      const iconExe = ((parts[4] || "").split(/[\\/]/).pop() || "").trim().toLowerCase();
      apps.push({ name: parts[1].trim(), installDate: iso || null,
        sizeKb: Number(parts[3]) || 0, exe: iconExe.endsWith(".exe") ? iconExe : "" });
    } else if (kind === "PREFETCH" && parts[1]) {
      // CHROME.EXE-1234ABCD.pf -> chrome.exe, last run date.
      const exe = parts[1].replace(/-[0-9A-F]+\.pf$/i, "").trim().toLowerCase();
      if (exe) prefetch.push({ exe, date: (parts[2] || "").trim() || null });
    } else if (kind === "RECENT" && parts[1]) {
      recent.push({ name: parts[1].trim(), date: (parts[2] || "").trim() || null });
    } else if (kind === "STARTUP" && parts[1]) {
      startup.push(parts[1].trim());
    }
  }
  return { apps, prefetch, recent, startup };
}
const appTokens = (name) => String(name || "").toLowerCase()
  .replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
  .filter((w) => w.length >= 4 && !/^(microsoft|windows|update|setup|install|version|edition|software|application)$/.test(w));
/** Classify installed apps against the unused window using
 *  only evidence actually read — never invent a last-used
 *  date. Buckets: unused (last-used evidence older than the
 *  window), likelyUnused (installed before the window, no
 *  usage evidence found), recentlyUsed/recentlyInstalled
 *  (excluded), unknown (no date, no evidence — counted, not
 *  claimed unused). */
function classifyUnusedApps(parsed, months, nowMs) {
  const cutoff = (nowMs || Date.now()) - months * 30.44 * 86400000;
  const seen = new Set();
  const out = { months, cutoff, unused: [], likelyUnused: [],
    recentlyUsed: 0, recentlyInstalled: 0, unknown: 0, total: 0,
    startupNames: parsed.startup || [] };
  const startupTokens = new Set(out.startupNames.flatMap(appTokens));
  for (const app of parsed.apps || []) {
    const key = app.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key); out.total++;
    let lastUsed = null, evidence = "";
    if (app.exe) {
      for (const pf of parsed.prefetch || [])
        if (pf.exe === app.exe && pf.date && (!lastUsed || pf.date > lastUsed)) {
          lastUsed = pf.date; evidence = "prefetch";
        }
    }
    if (!lastUsed) {
      const tokens = appTokens(app.name);
      for (const rc of parsed.recent || []) {
        const rcTokens = new Set(appTokens(rc.name));
        if (tokens.some((w) => rcTokens.has(w)) && rc.date
            && (!lastUsed || rc.date > lastUsed)) {
          lastUsed = rc.date; evidence = "recent shortcut";
        }
      }
    }
    const inStartup = appTokens(app.name).some((w) => startupTokens.has(w));
    const row = { ...app, lastUsed, evidence, inStartup };
    const lastMs = lastUsed ? Date.parse(lastUsed) : NaN;
    const installMs = app.installDate ? Date.parse(app.installDate) : NaN;
    if (Number.isFinite(lastMs)) {
      if (lastMs < cutoff) out.unused.push(row); else out.recentlyUsed++;
    } else if (Number.isFinite(installMs)) {
      if (installMs < cutoff) out.likelyUnused.push(row);
      else out.recentlyInstalled++;
    } else out.unknown++;
  }
  const byOldest = (a, b) => String(a.lastUsed || a.installDate || "")
    .localeCompare(String(b.lastUsed || b.installDate || ""));
  out.unused.sort(byOldest); out.likelyUnused.sort(byOldest);
  return out;
}
function unusedAppsMessage(result, urdu) {
  const say = (en, ur) => en;
  const advice = (a) => a.inStartup
    ? say("it starts with Windows, so disabling it at startup can make boot faster",
        "ye Windows ke sath start hoti hai, startup se band karne se PC jaldi on ho sakta hai")
    : say("it does not run at startup, so removing it frees disk space but will not really speed the PC up",
        "ye startup mein nahi chalti, hatane se sirf disk jagah khali hogi, PC khaas tez nahi hoga");
  const size = (a) => a.sizeKb ? `, ${humanBytes(a.sizeKb * 1024)}` : "";
  const lines = [];
  const shownUnused = result.unused.slice(0, 15);
  const shownLikely = result.likelyUnused.slice(0, Math.max(0, 15 - shownUnused.length));
  if (shownUnused.length) {
    lines.push(say(`Apps not used in ${result.months} months (last-used evidence read from this PC):`,
      `${result.months} mahine se use na hone wali apps (aakhri use ka saboot is PC se parha):`));
    shownUnused.forEach((a, i) => lines.push(
      `${i + 1}. ${a.name} — ${say("last used", "aakhri use")} ${a.lastUsed}${size(a)}; ${advice(a)}`));
  }
  if (shownLikely.length) {
    lines.push(say(`Likely unused (installed before ${result.months} months ago, no usage evidence found — Windows does not record every launch, so check before removing):`,
      `Shayad use nahi hui (${result.months} mahine se pehle installed, use ka koi saboot nahi mila — Windows har launch record nahi karta, hatane se pehle check kar lo):`));
    shownLikely.forEach((a, i) => lines.push(
      `${i + 1}. ${a.name} — installed ${a.installDate}${size(a)}; ${advice(a)}`));
  }
  if (!shownUnused.length && !shownLikely.length)
    lines.push(say(`No app looks unused for ${result.months} months out of ${result.total} installed apps checked.`,
      `${result.total} installed apps check ki, koi bhi ${result.months} mahine se unused nahi lagi.`));
  const anyStartup = [...result.unused, ...result.likelyUnused].some((a) => a.inStartup);
  lines.push(say(
    `Checked ${result.total} installed apps; ${result.recentlyUsed} used recently, ${result.recentlyInstalled} installed recently, ${result.unknown} with no date or usage record (not claimed unused). Nothing was disabled or uninstalled. ${anyStartup ? "Only the startup ones above can affect speed; the rest only free disk space." : "None of these run at startup, so removing them frees disk space but should not be expected to speed the PC up."}`,
    `Kul ${result.total} installed apps check ki; ${result.recentlyUsed} haal mein use hui, ${result.recentlyInstalled} haal mein installed, ${result.unknown} ki date/use record nahi mila (unko unused nahi kaha). Kuch band ya uninstall nahi kiya. ${anyStartup ? "Sirf startup wali apps speed par asar dal sakti hain; baqi sirf disk jagah khali karengi." : "In mein se koi startup mein nahi chalti, is liye hatane se sirf disk jagah khali hogi, PC tez hone ki umeed na rakho."}`));
  return lines.join("\n");
}
async function unusedAppsInfo(platform, months, nowMs) {
  if (platform !== "win32")
    return { result: null, via: "installed-app usage evidence is Windows-only in Kelik right now" };
  const [appsR, usageR, startupR] = await Promise.all([
    psLines(UNUSED_APPS_SCRIPTS.apps, 30000),
    psLines(UNUSED_APPS_SCRIPTS.usage, 30000),
    psLines(UNUSED_APPS_SCRIPTS.startup, 30000)]);
  const parsed = parseUnusedAppsLines(
    [appsR.stdout, usageR.stdout, startupR.stdout].join("\n"));
  if (!parsed.apps.length)
    return { result: null, via: `uninstall entries unreadable (apps ${appsR.ok ? "ok" : "failed"}, usage ${usageR.ok ? "ok" : "failed"}, startup ${startupR.ok ? "ok" : "failed"})` };
  const result = classifyUnusedApps(parsed, months, nowMs);
  const via = `read-only uninstall entries (${result.total} apps), prefetch ${parsed.prefetch.length} + recent ${parsed.recent.length} usage records, startup ${parsed.startup.length} names`;
  return { result, via };
}

/** Startup-apps intent (Zain PC 3.20.77 screenshot, prompt
 * never given before: "Check which apps on my PC start
 * automatically, check online which ones are safe to turn
 * off" — Kelik listed RUNNING programs instead, never did
 * the online half, and saved a skill on the wrong/partial
 * task). Startup is not running: the read is
 * Win32_StartupCommand (what launches at sign-in), advice
 * is per-app keep / usually-safe / check-first, and the
 * online half uses a generic query only (app names never
 * leave the PC). "Safe to turn off" is advice, never an
 * order; a plain disable order stays dangerous/gated. */
function isStartupAppsRequest(text) {
  const t = String(text || "").toLowerCase();
  if (!/\b(apps?|programs?|software)\b/.test(t)) return false;
  return /\b(startup|start automatically|starts automatically|start with windows|starts with windows|launch at (sign[- ]?in|login|boot|startup)|at startup|on startup|boot par|login par|khud start|auto[- ]?start)\b/.test(t);
}
function startupAdviceFor(name) {
  const n = String(name || "").toLowerCase();
  if (/security|antivirus|defender|firewall|realtek|audio|graphics|nvidia|amd|intel|driver|touchpad|synaptics|elan|onedrive|dropbox|google drive|backup|vpn/.test(n))
    return "keep on — security, driver, sync or backup; turning it off can break protection, sound/display or syncing";
  if (/update|updater|launcher|steam|discord|spotify|skype|teams|zoom|slack|telegram|whatsapp|adobe|creative cloud|itunes|edge|chrome|browser|game|epic|origin|battle\.net/.test(n))
    return "usually safe to turn off at startup — it still opens normally when you click it; updates/chat just will not preload";
  return "check first — not a known-safe category, so leave it on until you know what it does";
}
function parseStartupLines(stdout) {
  const seen = new Set(); const out = [];
  for (const line of String(stdout || "").split(/\r?\n/)) {
    const parts = line.split("|");
    if ((parts[0] || "").trim() !== "STARTUP" || !parts[1]) continue;
    const name = parts[1].trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, location: (parts[2] || "").trim(), advice: startupAdviceFor(name) });
  }
  return out;
}
function startupAppsMessage(apps) {
  if (!apps.length)
    return "No apps start automatically on this PC — Windows reported an empty startup list, so there is nothing to turn off. Nothing was changed.";
  const lines = [`Apps that start automatically when you sign in (${apps.length}) — this is the startup list, not the programs running right now:`];
  apps.slice(0, 25).forEach((a, i) =>
    lines.push(`${i + 1}. ${a.name} — ${a.advice}`));
  if (apps.length > 25) lines.push(`…and ${apps.length - 25} more.`);
  lines.push("Nothing was turned off. Turning one off only stops it preloading at sign-in; the app itself stays installed and opens normally.");
  return lines.join("\n");
}
const STARTUP_APPS_SCRIPT =
  "Get-CimInstance Win32_StartupCommand -ErrorAction SilentlyContinue | ForEach-Object { \"STARTUP|$($_.Name)|$($_.Location)\" } | Select-Object -First 60";


/** File create/rename/copy/move + ZIP (P2 item 9, value
 * order): the user's OWN order only — these mutating ops are
 * NEVER mapped from backend-search text (learnedHintOp
 * refuses them), every write is permission-gated
 * (dangerous), an existing destination is never overwritten
 * on the ordinary approval (overwrite needs the separate
 * host flag deps.overwriteApproved, and a folder destination
 * is never overwritten at all), source and destination must
 * stay inside the user's home folder (no AppData/hidden/
 * credential folders, no symlink escape), and every result
 * is verified on disk (destination exists with matching
 * size/hash/manifest; move/rename source gone) before it is
 * claimed done. ZIP is pure Node (zlib deflate + CRC32): no
 * shell/PowerShell string ever carries a user path, and
 * extraction preflights every entry (zip-slip, absolute
 * paths, symlink entries, size/ratio caps, collisions)
 * before writing a single byte. */
const zlib = require("zlib");
const USER_FOLDERS = ["Downloads", "Documents", "Desktop", "Pictures"];
const FILE_OP_ACTIONS = ["create", "rename", "copy", "move", "zip-create", "zip-extract"];
const FILE_OP_LABELS = {
  create: "Create a file/folder", rename: "Rename a file/folder",
  copy: "Copy a file/folder", move: "Move a file/folder",
  "zip-create": "Create a ZIP archive", "zip-extract": "Extract a ZIP archive",
};
function cleanOpToken(s) {
  let v = String(s || "").trim()
    .replace(/^['"“”‘’]+|['"“”‘’]+$/g, "")
    .replace(/^(the|a|an|ye|yeh|is|us)\s+/i, "")
    .replace(/\s+(please|karo|kar do|kardo|kar dein|banao|bana do|bana dein)$/i, "")
    .replace(/[?.!,]+$/, "").trim();
  return v;
}
function quotedTokens(text) {
  const out = [];
  for (const m of String(text || "").matchAll(/'([^']{1,200})'|"([^"]{1,200})"|“([^”]{1,200})”/g))
    out.push((m[1] || m[2] || m[3]).trim());
  return out.filter(Boolean);
}
function pathTokens(text) {
  const re = /[A-Za-z]:\\[^\s'"]+|~\/[^\s'"]+|(?:Downloads|Documents|Desktop|Pictures)[\\/][^\s'"]+|[\w.-]+(?:[\\/][\w.-]+)+|[\w-]+\.[A-Za-z0-9]{1,10}\b/g;
  return [...String(text || "").matchAll(re)]
    .map((m) => m[0].replace(/[?.!,]+$/, ""))
    .filter((v) => !/^(e\.g|i\.e)$/i.test(v));
}
function knownFolderMention(text) {
  const m = /\b(Downloads|Documents|Desktop|Pictures)\b/i.exec(String(text || ""));
  return m ? USER_FOLDERS.find((f) => f.toLowerCase() === m[1].toLowerCase()) : null;
}
/** Parse a file-operation ORDER (English + Roman Urdu).
 * Advice/how-to questions are not orders and return null.
 * Incomplete orders return complete:false with what is
 * missing, so the run asks for the exact name/path and
 * changes nothing instead of guessing a location. */
function parseFileOpRequest(request) {
  const raw = String(request || "").trim();
  const t = raw.toLowerCase();
  if (!raw) return null;
  if (/\b(how (do|can|to)|kaise|kese|kya hai|what is|what does)\b/.test(t)) return null;
  const negated = /\b(mat|don't|do not|never|nahi karna|nhi karna)\b[^.]*\b(banao|create|copy|move|rename|zip|extract|unzip)\b/.test(t)
    || /\b(banao|create|copy|move|rename|zip|extract)\b[^.]*\b(mat|nahi|nhi)\b/.test(t);
  // A file context is required: "copy this text", "move
  // mouse", "zip code" and "extract text from a PDF" are
  // not file operations and must not be hijacked.
  const fileContext = /\b(file|files|folder|document|documents|photo|photos|tasveer|downloads|documents|desktop|pictures)\b/.test(t)
    || /[\w-]+\.[A-Za-z0-9]{1,10}\b/.test(t) || /[\\/]/.test(t)
    || quotedTokens(raw).length > 0;
  let action = null;
  if ((/\b(unzip|extract)\b/.test(t) && (/\.zip\b/.test(t) || /\bzip\b/.test(t)))
      || (/\bzip\b/.test(t) && /\b(kholo|nikalo|open karo|extract karo)\b/.test(t)))
    action = "zip-extract";
  else if (/\b(zip|compress)\b/.test(t) && fileContext
      && /\b(karo|kar do|kardo|banao|create|compress|please)\b|^zip\b/.test(t))
    action = "zip-create";
  else if (/\b(rename|naam badal|name change|naam change)\b/.test(t) && fileContext) action = "rename";
  else if (/\b(copy|nakal)\b/.test(t) && fileContext
      && !/\b(copy this text|copy text|text copy)\b/.test(t)) action = "copy";
  else if (/\b(move|shift)\b/.test(t) && fileContext
      && !/\b(mouse|cursor|window|tab)\b/.test(t))
    action = "move";
  else if ((/\b(create|make|banao|bana do|bana dein|new)\b/.test(t)
      && /\b(folder|file|directory)\b/.test(t))
      || /\b(folder|file)\b[^.]*\b(banao|bana do|create|make)\b/.test(t))
    action = "create";
  if (!action) return null;
  if (negated) return { action, negated: true, complete: false, missing: "negated" };
  const quoted = quotedTokens(raw);
  const paths = pathTokens(raw);
  const folder = knownFolderMention(raw);
  const parsed = { action, kind: null, source: null, destination: null,
    folder, complete: false, missing: null };
  if (action === "create") {
    parsed.kind = /\bfile\b/.test(t) ? "file" : "folder";
    let name = quoted[0] || null;
    const patterns = [
      /\b(?:create|make|new)\s+(?:a\s+)?(?:folder|file|directory)\s+(?:named\s+|called\s+)?(.+?)(?:\s+(?:on|in|into|par|mein|main)\s+(?:the\s+)?(?:desktop|downloads|documents|pictures)\b|\s+please)?$/i,
      /\b(?:desktop|downloads|documents|pictures)\s+(?:par|pe|mein|main|on|in)\s+(.+?)\s+(?:folder|file)\s+(?:banao|bana do|create|make)\b/i,
      /^(.+?)\s+(?:naam ka|naam ki|named)\s+(?:folder|file)\b/i,
      /\b(?:folder|file)\s+(?:banao|bana do|create|make)\s+(.+?)(?:\s+(?:on|in|par|mein)\s+(?:desktop|downloads|documents|pictures)\b)?$/i,
      /\b(?:create|make)\s+(.+?)\s+(?:folder|file)\b/i,
    ];
    if (!name) for (const re of patterns) {
      const m = re.exec(raw);
      if (m && cleanOpToken(m[1])) { name = cleanOpToken(m[1]); break; }
    }
    if (!name && paths.length) name = paths[0];
    // A capture that is only the kind/verb/folder word is no name.
    if (name && /^(folder|file|directory|desktop|downloads|documents|pictures|new|ek|aik)$/i.test(name))
      name = null;
    if (name && /\.[A-Za-z0-9]{1,10}$/.test(name) && !/\bfolder\b/.test(t))
      parsed.kind = "file";
    parsed.source = name;
    parsed.complete = Boolean(name);
    parsed.missing = name ? null : "name";
    return parsed;
  }
  // Source / destination for rename/copy/move/zip.
  let dest = null;
  const urdu = /^(.+?)\s+ko\s+(.+?)\s+(?:mein|main|par|pe)\s+(?:copy|move|shift|zip|extract|unzip)\b/i.exec(raw);
  const toTail = /\bto\s+(.+?)(?:\s+please)?$/i.exec(raw);
  if (urdu) dest = cleanOpToken(urdu[2]);
  else if (toTail && action !== "zip-create") dest = cleanOpToken(toTail[1]);
  else if (action === "zip-create") {
    const zipTo = /\b(?:to|as)\s+(\S+\.zip)\b/i.exec(raw);
    if (zipTo) dest = zipTo[1];
  }
  if (!dest && (action === "copy" || action === "move" || action === "zip-extract")) {
    // "... Documents mein copy karo" / "copy ... into Documents":
    // the LAST known-folder mention that is not the source path
    // prefix is the destination folder.
    const mentions = [...raw.matchAll(/\b(Downloads|Documents|Desktop|Pictures)\b/gi)]
      .map((m) => ({ name: USER_FOLDERS.find((f) => f.toLowerCase() === m[1].toLowerCase()),
        index: m.index }));
    const srcPath = paths[0] || "";
    const candidates = mentions.filter((m) =>
      !(srcPath.toLowerCase().startsWith(m.name.toLowerCase()) && m.index < raw.toLowerCase().indexOf(srcPath.toLowerCase()) + 2));
    if (candidates.length) dest = candidates[candidates.length - 1].name;
  }
  let source = null;
  if (urdu) {
    const srcPhrase = cleanOpToken(urdu[1]
      .replace(/^(please\s+)?(copy|move|shift|rename|zip|extract|unzip)\s+/i, ""));
    source = quoted[0] || pathTokens(srcPhrase)[0] || srcPhrase;
  }
  if (!source) source = quoted[0] || paths.find((p) => p !== dest) || null;
  if (!source) {
    const verb = /\b(?:rename|copy|move|shift|zip|compress|extract|unzip)\s+(?:the\s+)?(?:file\s+|folder\s+)?(.+?)(?:\s+to\s+|\s+ko\s+|\s+(?:mein|main|par)\b|$)/i.exec(raw);
    if (verb) source = cleanOpToken(verb[1]);
  }
  if (source && /^(file|folder|it|this|ye|yeh|is file|is folder)$/i.test(source))
    source = null;
  if (dest && /^(file|folder|it|this)$/i.test(dest)) dest = null;
  if (action === "rename" && quoted.length >= 2) {
    source = quoted[0]; dest = quoted[1];
  }
  parsed.source = source;
  parsed.destination = dest;
  parsed.complete = Boolean(source)
    && (action === "zip-create" || action === "zip-extract" || Boolean(dest));
  parsed.missing = !source ? "source" : (!parsed.complete ? "destination" : null);
  return parsed;
}
const DENIED_SEGMENTS = new Set(["appdata", ".ssh", ".gnupg", ".aws",
  ".azure", ".kube", ".docker", ".config"]);
function containedInHome(p, home) {
  const root = path.resolve(home);
  const target = path.resolve(p);
  const rel = path.relative(root, target);
  if (!rel || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel))
    return false;
  for (const seg of rel.split(path.sep)) {
    if (seg.startsWith(".") || DENIED_SEGMENTS.has(seg.toLowerCase())) return false;
  }
  return true;
}
/** Realpath containment: a symlink/junction inside home that
 * points outside must not smuggle a write out of home. */
function realContainedInHome(p, home) {
  try {
    const root = fs.realpathSync(home);
    const target = fs.realpathSync(p);
    const rel = path.relative(root, target);
    return Boolean(rel) && rel !== ".." && !rel.startsWith(`..${path.sep}`)
      && !path.isAbsolute(rel);
  } catch { return false; }
}
function validEntryName(name) {
  const n = String(name || "");
  return n.length > 0 && n.length <= 255 && !/[<>:"|?*\u0000-\u001f]/.test(n)
    && n !== "." && n !== ".." && !/[. ]$/.test(n)
    && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(n);
}
function isPathLike(token) {
  const s = String(token || "");
  return /[\\/]/.test(s) || s.startsWith("~") || /^[A-Za-z]:/.test(s)
    || USER_FOLDERS.some((f) => f.toLowerCase() === s.toLowerCase());
}
/** Resolve a user token to an absolute path inside home, or
 * an error string. Relative paths are home-relative; bare
 * names resolve against baseDir when given. */
function resolveUserPath(token, home, baseDir) {
  let s = cleanOpToken(token);
  if (!s) return { error: "no path was given" };
  if (/^%USERPROFILE%/i.test(s)) s = path.join(home, s.slice(13).replace(/^[\\/]/, ""));
  else if (s === "~" || s.startsWith("~/") || s.startsWith("~\\"))
    s = path.join(home, s.slice(2));
  else if (USER_FOLDERS.some((f) => f.toLowerCase() === s.toLowerCase()))
    s = path.join(home, USER_FOLDERS.find((f) => f.toLowerCase() === s.toLowerCase()));
  else if (/^[A-Za-z]:[\\/]/.test(s)) {
    // Windows absolute path: only meaningful on Windows, and
    // containment below still applies against the real home.
    if (path.sep !== "\\") return { error: `“${s}” is outside your home folder, so I won't touch it` };
  } else if (!path.isAbsolute(s)) {
    s = /[\\/]/.test(s) ? path.join(home, s) : path.join(baseDir || home, s);
  }
  const resolved = path.resolve(s);
  if (!containedInHome(resolved, home))
    return { error: `“${token}” is outside your home folder (or in a protected folder), so I won't touch it` };
  for (const seg of path.relative(path.resolve(home), resolved).split(path.sep))
    if (!validEntryName(seg))
      return { error: `“${seg}” is not a valid file/folder name on Windows` };
  return { path: resolved };
}
/** Existing source: explicit path, or a bare name searched
 * at the top level of the four user folders (unique match
 * only — ambiguity asks, never guesses). Symlinks refused. */
function resolveSourcePath(token, home) {
  if (isPathLike(token)) {
    const r = resolveUserPath(token, home);
    if (r.error) return r;
    let st = null;
    try { st = fs.lstatSync(r.path); } catch { return { error: `I could not find “${token}”` }; }
    if (st.isSymbolicLink()) return { error: `“${token}” is a shortcut/link, so I won't follow it` };
    if (!realContainedInHome(r.path, home))
      return { error: `“${token}” points outside your home folder, so I won't touch it` };
    return { path: r.path, stat: st };
  }
  const name = cleanOpToken(token);
  if (!validEntryName(name)) return { error: `“${name}” is not a valid file/folder name` };
  const hits = [];
  for (const folder of USER_FOLDERS) {
    const candidate = path.join(home, folder, name);
    try {
      const st = fs.lstatSync(candidate);
      if (!st.isSymbolicLink()) hits.push({ path: candidate, stat: st, folder });
    } catch { /* not here */ }
  }
  if (!hits.length)
    return { error: `I could not find “${name}” in Downloads, Documents, Desktop or Pictures — give me its exact path` };
  if (hits.length > 1)
    return { error: `“${name}” exists in ${hits.map((h) => h.folder).join(" and ")} — tell me which one (exact path)` };
  return hits[0];
}
/** Destination parent must exist and really be inside home. */
function checkDestParent(dest, home) {
  const parent = path.dirname(dest);
  let st = null;
  try { st = fs.statSync(parent); } catch { return `the folder ${parent} does not exist` ; }
  if (!st.isDirectory()) return `${parent} is not a folder`;
  if (!realContainedInHome(parent, home) && path.resolve(parent) !== path.resolve(home))
    return "the destination folder points outside your home folder";
  return null;
}
function walkManifest(root, caps) {
  const files = [], dirRels = [];
  let bytes = 0, dirs = 0;
  const walk = (dir, rel) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (e) { throw new Error(`could not read ${dir}: ${e.message}`); }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink())
        throw new Error(`“${childRel}” is a shortcut/link, so I won't copy/move/zip it`);
      if (e.isDirectory()) { dirs++; dirRels.push(childRel); walk(full, childRel); continue; }
      if (!e.isFile()) throw new Error(`“${childRel}” is not a regular file`);
      const st = fs.statSync(full);
      files.push({ full, rel: childRel, size: st.size,
        ...(caps.hash ? { hash: hashFileSync(full) } : {}) });
      bytes += st.size;
      if (files.length > caps.maxFiles || bytes > caps.maxBytes)
        throw new Error(`that is too large for one Kelik operation (over ${caps.maxFiles} files or ${humanBytes(caps.maxBytes)}) — split it into smaller parts`);
    }
  };
  const st = fs.lstatSync(root);
  if (st.isDirectory()) walk(root, "");
  else if (st.isFile()) { files.push({ full: root, rel: path.basename(root), size: st.size,
    ...(caps.hash ? { hash: hashFileSync(root) } : {}) }); bytes = st.size; }
  else throw new Error("that is not a regular file or folder");
  return { files, bytes, dirs, dirRels, isDirectory: st.isDirectory() };
}
function manifestMatches(root, expected) {
  try {
    const actual = walkManifest(root, { maxFiles: 100000, maxBytes: Number.MAX_SAFE_INTEGER });
    if (actual.files.length !== expected.files.length || actual.bytes !== expected.bytes)
      return false;
    const byRel = new Map(actual.files.map((f) => [f.rel, f]));
    return expected.files.every((f) => {
      const a = byRel.get(f.rel);
      return a && a.size === f.size
        && hashFileSync(a.full) === (f.hash || hashFileSync(f.full));
    });
  } catch { return false; }
}

/* --- ZIP (pure Node): store/deflate write, verified read --- */
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++)
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const ZIP_CAPS = { maxEntries: 5000, maxTotalBytes: 512 * 1024 * 1024,
  maxEntryBytes: 256 * 1024 * 1024 };
/** entries: [{name, data:Buffer, directory?}] -> ZIP Buffer.
 * No ZIP64: oversize is refused plainly, never truncated. */
function buildZipBuffer(entries) {
  if (entries.length > ZIP_CAPS.maxEntries)
    throw new Error(`too many files for one ZIP (over ${ZIP_CAPS.maxEntries})`);
  const locals = [], centrals = [];
  let offset = 0, total = 0;
  for (const entry of entries) {
    const name = String(entry.name).replace(/\\/g, "/");
    const data = entry.directory ? Buffer.alloc(0) : entry.data;
    total += data.length;
    if (data.length > ZIP_CAPS.maxEntryBytes || total > ZIP_CAPS.maxTotalBytes)
      throw new Error(`that is too large for one Kelik ZIP (limit ${humanBytes(ZIP_CAPS.maxTotalBytes)})`);
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const deflated = entry.directory || data.length === 0
      ? data : zlib.deflateRawSync(data, { level: 6 });
    const method = deflated.length < data.length ? 8 : 0;
    const stored = method === 8 ? deflated : data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, stored);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(stored.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(entry.directory ? 0x10 : 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + stored.length;
    if (offset > 0xffffffff) throw new Error("that ZIP would be over 4 GB — split it into smaller parts");
  }
  const centralSize = centrals.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}
/** Parse + fully verify a ZIP buffer (central directory,
 * local headers, inflate, CRC, caps, zip-slip names,
 * symlink/encrypted entries). Returns entries with data;
 * throws with a plain reason and extracts nothing. */
function readZipBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22)
    throw new Error("that file is not a ZIP archive");
  let eocd = -1;
  const floor = Math.max(0, buf.length - 22 - 65536);
  for (let i = buf.length - 22; i >= floor; i--)
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("that file is not a ZIP archive (no end-of-archive record)");
  const count = buf.readUInt16LE(eocd + 10);
  const centralSize = buf.readUInt32LE(eocd + 12);
  const centralOffset = buf.readUInt32LE(eocd + 16);
  if (count > ZIP_CAPS.maxEntries)
    throw new Error(`that ZIP has too many entries (over ${ZIP_CAPS.maxEntries}), so I won't extract it`);
  if (centralOffset + centralSize > buf.length)
    throw new Error("that ZIP archive is damaged (directory out of bounds)");
  const entries = [];
  let pos = centralOffset, total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50)
      throw new Error("that ZIP archive is damaged (bad directory entry)");
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const crc = buf.readUInt32LE(pos + 16);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const size = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const externalAttrs = buf.readUInt32LE(pos + 38);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    pos += 46 + nameLen + extraLen + commentLen;
    if (flags & 0x1) throw new Error("that ZIP is password-protected, so I can't extract it");
    if (method !== 0 && method !== 8)
      throw new Error(`that ZIP uses a compression method (${method}) I can't extract safely`);
    const unixMode = externalAttrs >>> 16;
    if ((unixMode & 0o170000) === 0o120000)
      throw new Error(`that ZIP contains a link (“${name}”), so I won't extract it`);
    const normalized = name.replace(/\\/g, "/");
    const segments = normalized.split("/").filter((s) => s !== "" && s !== ".");
    if (!segments.length || normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)
        || segments.some((s) => s === ".." || !validEntryName(s)))
      throw new Error(`that ZIP contains an unsafe path (“${name}”), so I won't extract any of it`);
    const directory = normalized.endsWith("/");
    total += size;
    if (size > ZIP_CAPS.maxEntryBytes || total > ZIP_CAPS.maxTotalBytes)
      throw new Error(`that ZIP expands to over ${humanBytes(ZIP_CAPS.maxTotalBytes)}, so I won't extract it`);
    if (compressedSize > 0 && size > 10 * 1024 * 1024 && size / compressedSize > 200)
      throw new Error("that ZIP expands suspiciously (possible zip bomb), so I won't extract it");
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50)
      throw new Error("that ZIP archive is damaged (bad local header)");
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compressedSize > buf.length)
      throw new Error("that ZIP archive is damaged (entry out of bounds)");
    const compressed = buf.subarray(dataStart, dataStart + compressedSize);
    let data;
    try {
      data = directory ? Buffer.alloc(0)
        : method === 8 ? zlib.inflateRawSync(compressed, { maxOutputLength: ZIP_CAPS.maxEntryBytes })
        : Buffer.from(compressed);
    } catch { throw new Error(`that ZIP entry (“${name}”) could not be decompressed — the archive may be damaged`); }
    if (data.length !== size || crc32(data) !== crc)
      throw new Error(`that ZIP entry (“${name}”) failed its integrity check — the archive may be damaged`);
    entries.push({ name: segments.join("/"), directory, size, data });
  }
  return entries;
}
function fileOpResult(ok, message, evidence, extra = {}) {
  return { ok, message, ...extra,
    verification: { verified: ok, evidence } };
}
function collisionResult(dest) {
  return { ok: false, needsOverwriteApproval: true,
    message: `${dest} already exists, so I changed nothing — overwriting needs separate approval for that exact file. Give me a different name, or approve overwriting ${path.basename(dest)}.`,
    verification: { verified: true,
      evidence: `destination exists; nothing overwritten or changed (${dest})` } };
}
/** Write via a temp sibling + rename, so a failed copy/ZIP
 * never leaves a half-written destination. */
function writeFileAtomic(dest, writeFn, overwrite) {
  const tmp = path.join(path.dirname(dest),
    `.kelik-tmp-${process.pid}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`);
  try {
    writeFn(tmp);
    if (!overwrite) {
      // link+unlink is atomic no-overwrite: it fails if the
      // destination appeared since the earlier check.
      try { fs.linkSync(tmp, dest); }
      catch (e) {
        try { fs.unlinkSync(tmp); } catch { /* cleanup */ }
        if (e.code === "EEXIST") return false;
        throw e;
      }
      try { fs.unlinkSync(tmp); } catch { /* cleanup */ }
      return true;
    }
    fs.renameSync(tmp, dest);
    return true;
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* temp cleanup best effort */ }
    throw e;
  }
}
function copyTreeVerified(source, dest, manifest) {
  fs.mkdirSync(dest, { recursive: false });
  const dirs = new Set([...(manifest.dirRels || []),
    ...manifest.files.map((f) => path.dirname(f.rel)).filter((d) => d !== ".")]);
  for (const d of [...dirs].sort())
    fs.mkdirSync(path.join(dest, d), { recursive: true });
  for (const f of manifest.files)
    fs.copyFileSync(f.full, path.join(dest, f.rel), fs.constants.COPYFILE_EXCL);
}

/** Execute one approved file operation. Approval itself is
 * enforced by the caller (dangerous gate); this function
 * still refuses overwrite without deps.overwriteApproved,
 * containment escapes, and unverifiable results. */
function executeFileOp(parsed, home, deps = {}) {
  const overwrite = deps.overwriteApproved === true;
  const action = parsed.action;
  try {
    if (action === "create") {
      const kind = parsed.kind === "file" ? "file" : "folder";
      let dest;
      if (isPathLike(parsed.source)) {
        const r = resolveUserPath(parsed.source, home);
        if (r.error) return fileOpResult(false, r.error, "create refused before any change");
        dest = r.path;
      } else {
        if (!validEntryName(parsed.source))
          return fileOpResult(false, `“${parsed.source}” is not a valid ${kind} name on Windows. Nothing was created.`,
            "invalid name refused");
        const folder = parsed.folder || "Desktop";
        const parent = path.join(home, folder);
        try { fs.mkdirSync(parent, { recursive: true }); } catch { /* checked below */ }
        dest = path.join(parent, parsed.source);
        if (!containedInHome(dest, home))
          return fileOpResult(false, "That location is outside your home folder, so I won't create anything there.",
            "containment refused");
      }
      const parentError = checkDestParent(dest, home);
      if (parentError) return fileOpResult(false, `I could not create it: ${parentError}. Nothing was created.`,
        "destination parent check failed");
      if (fs.existsSync(dest))
        return fileOpResult(false,
          `${dest} already exists, so I created nothing and overwrote nothing.`,
          `destination already exists; nothing changed (${dest})`);
      if (kind === "folder") fs.mkdirSync(dest, { recursive: false });
      else fs.writeFileSync(dest, "", { flag: "wx" });
      const st = fs.statSync(dest);
      const verified = kind === "folder" ? st.isDirectory() : st.isFile() && st.size === 0;
      return fileOpResult(verified,
        verified ? `Created ${kind}: ${dest}${kind === "file" ? " (empty file)" : ""} — verified on disk.`
          : `I tried to create ${dest} but could not verify it, so I am not claiming it done.`,
        `created ${kind} at ${dest}; exists verified`,
        { fileOp: { action, destination: dest } });
    }
    const src = resolveSourcePath(parsed.source, home);
    if (src.error) return fileOpResult(false, `${src.error}. Nothing was changed.`,
      "source check failed; nothing changed");
    const source = src.path;
    const sourceIsDir = src.stat.isDirectory();
    if (action === "zip-extract" && !/\.zip$/i.test(source))
      return fileOpResult(false, `${source} is not a .zip file, so I extracted nothing.`,
        "non-zip source refused");
    // Destination resolution per action.
    let dest = null;
    if (action === "zip-create" && !parsed.destination) {
      dest = `${source}.zip`;
    } else if (action === "zip-extract" && !parsed.destination) {
      dest = path.join(path.dirname(source),
        path.basename(source).replace(/\.zip$/i, ""));
    } else {
      const token = parsed.destination;
      if (USER_FOLDERS.some((f) => f.toLowerCase() === String(token).toLowerCase())) {
        const folderPath = path.join(home,
          USER_FOLDERS.find((f) => f.toLowerCase() === String(token).toLowerCase()));
        try { fs.mkdirSync(folderPath, { recursive: true }); } catch { /* checked below */ }
        dest = action === "zip-extract" ? folderPath
          : path.join(folderPath, action === "zip-create"
            ? `${path.basename(source)}.zip` : path.basename(source));
      } else if (isPathLike(token)) {
        const r = resolveUserPath(token, home);
        if (r.error) return fileOpResult(false, r.error, "destination refused before any change");
        dest = r.path;
        let destStat = null;
        try { destStat = fs.lstatSync(dest); } catch { /* new path */ }
        if (destStat && destStat.isDirectory() && action !== "zip-extract")
          dest = path.join(dest, action === "zip-create"
            ? `${path.basename(source)}.zip` : path.basename(source));
      } else {
        if (!validEntryName(token))
          return fileOpResult(false, `“${token}” is not a valid file/folder name on Windows. Nothing was changed.`,
            "invalid destination name refused");
        dest = path.join(path.dirname(source), token);
        let destStat = null;
        try { destStat = fs.lstatSync(dest); } catch { /* new path */ }
        if (destStat && destStat.isDirectory()
            && (action === "copy" || action === "move"))
          dest = path.join(dest, path.basename(source));
      }
      if (action === "zip-create" && !/\.zip$/i.test(dest)) dest = `${dest}.zip`;
    }
    if (!containedInHome(dest, home))
      return fileOpResult(false, "That destination is outside your home folder, so I changed nothing.",
        "destination containment refused");
    if (path.resolve(dest) === path.resolve(source))
      return fileOpResult(false, "Source and destination are the same, so I changed nothing.",
        "same source/destination refused");
    if (sourceIsDir && (dest === source || dest.startsWith(source + path.sep))
        && action !== "zip-create")
      return fileOpResult(false, "That destination is inside the source folder itself, so I changed nothing.",
        "destination inside source refused");
    const parentError = checkDestParent(dest, home);
    if (parentError && !(action === "zip-extract" && !fs.existsSync(dest)
        && !checkDestParent(path.join(dest, "x"), home)))
      return fileOpResult(false, `I could not do it: ${parentError}. Nothing was changed.`,
        "destination parent check failed");
    let destStat = null;
    try { destStat = fs.lstatSync(dest); } catch { /* does not exist */ }
    if (destStat && destStat.isSymbolicLink())
      return fileOpResult(false, `${dest} is a shortcut/link, so I won't overwrite it. Nothing was changed.`,
        "symlink destination refused");
    const destExists = Boolean(destStat);
    if (destExists && action !== "zip-extract") {
      if (!overwrite) return collisionResult(dest);
      if (destStat.isDirectory() || sourceIsDir)
        return fileOpResult(false,
          `${dest} already exists as a folder — I never overwrite a folder. Rename it or choose another name; nothing was changed.`,
          "folder overwrite refused even with approval");
    }
    if (action === "rename" || action === "move") {
      if (destExists && overwrite) fs.unlinkSync(dest);
      try {
        fs.renameSync(source, dest);
      } catch (e) {
        if (e.code !== "EXDEV") throw e;
        // Cross-drive move: copy, verify hash-for-hash, only
        // then remove the source; verify it is gone.
        const manifest = walkManifest(source,
          { maxFiles: 10000, maxBytes: 2 * 1024 * 1024 * 1024, hash: true });
        if (sourceIsDir) copyTreeVerified(source, dest, manifest);
        else writeFileAtomic(dest,
          (tmp) => fs.copyFileSync(source, tmp), overwrite);
        if (!manifestMatches(dest, manifest))
          return fileOpResult(false,
            `The copy at ${dest} did not verify, so I left the original at ${source} untouched. Check ${dest} before using it.`,
            "cross-drive move copy failed verification; source kept");
        if (sourceIsDir) fs.rmSync(source, { recursive: true, force: false });
        else fs.unlinkSync(source);
      }
      const verified = fs.existsSync(dest) && !fs.existsSync(source);
      return fileOpResult(verified,
        verified ? `${action === "rename" ? "Renamed" : "Moved"}: ${source} → ${dest} — verified (destination exists, original gone).`
          : `I tried to ${action} ${source} but could not verify the result, so I am not claiming it done.`,
        `${action} ${source} -> ${dest}; destination exists=${fs.existsSync(dest)}, source gone=${!fs.existsSync(source)}`,
        { fileOp: { action, source, destination: dest } });
    }
    if (action === "copy") {
      const manifest = walkManifest(source,
        { maxFiles: 10000, maxBytes: 2 * 1024 * 1024 * 1024, hash: true });
      if (sourceIsDir) {
        copyTreeVerified(source, dest, manifest);
      } else {
        const written = writeFileAtomic(dest,
          (tmp) => fs.copyFileSync(source, tmp), overwrite);
        if (!written) return collisionResult(dest);
      }
      const verified = manifestMatches(dest, manifest) && fs.existsSync(source);
      return fileOpResult(verified,
        verified ? `Copied: ${source} → ${dest} (${manifest.files.length} file(s), ${humanBytes(manifest.bytes)}) — verified identical, original untouched.`
          : `The copy at ${dest} did not verify identical, so I am not claiming it done. The original is untouched.`,
        `copy ${source} -> ${dest}; ${manifest.files.length} files, ${manifest.bytes} bytes, hash manifest verified=${verified}`,
        { fileOp: { action, source, destination: dest } });
    }
    if (action === "zip-create") {
      const manifest = walkManifest(source,
        { maxFiles: ZIP_CAPS.maxEntries, maxBytes: ZIP_CAPS.maxTotalBytes });
      const prefix = sourceIsDir ? `${path.basename(source)}/` : "";
      const entries = [];
      if (sourceIsDir) {
        entries.push({ name: prefix, directory: true });
        for (const d of manifest.dirRels || [])
          entries.push({ name: `${prefix}${d}/`, directory: true });
      }
      for (const f of manifest.files)
        entries.push({ name: sourceIsDir ? prefix + f.rel : f.rel,
          data: fs.readFileSync(f.full) });
      const buffer = buildZipBuffer(entries);
      // Verify our own archive before it lands at dest.
      const check = readZipBuffer(buffer);
      const written = writeFileAtomic(dest,
        (tmp) => fs.writeFileSync(tmp, buffer, { flag: "wx" }), overwrite);
      if (!written) return collisionResult(dest);
      const onDisk = readZipBuffer(fs.readFileSync(dest));
      const verified = onDisk.length === check.length
        && onDisk.reduce((s, e) => s + e.size, 0) === manifest.bytes;
      return fileOpResult(verified,
        verified ? `Created ZIP: ${dest} (${manifest.files.length} file(s), ${humanBytes(manifest.bytes)} → ${humanBytes(buffer.length)}) — archive verified, original untouched.`
          : `The ZIP at ${dest} did not verify, so I am not claiming it done.`,
        `zip-create ${source} -> ${dest}; ${check.length} entries, CRC/inflate verified on disk=${verified}`,
        { fileOp: { action, source, destination: dest } });
    }
    if (action === "zip-extract") {
      const entries = readZipBuffer(fs.readFileSync(source));
      const destIsNew = !destExists;
      if (destExists && !destStat.isDirectory())
        return fileOpResult(false, `${dest} exists and is not a folder, so I extracted nothing.`,
          "extract destination is not a folder");
      // Preflight EVERY entry before writing anything:
      // containment + collisions (no partial extraction).
      const planned = entries.map((entry) => ({
        entry, target: path.join(dest, ...entry.name.split("/")),
      }));
      for (const { entry, target } of planned) {
        if (!containedInHome(target, home)
            && path.resolve(target) !== path.resolve(dest))
          throw new Error(`that ZIP contains an unsafe path (“${entry.name}”), so I extracted nothing`);
        let st = null;
        try { st = fs.lstatSync(target); } catch { /* new */ }
        if (st && st.isSymbolicLink())
          return fileOpResult(false, `${target} is a shortcut/link, so I extracted nothing.`,
            "symlink extract target refused; nothing extracted");
        if (st && !entry.directory && !overwrite)
          return { ...collisionResult(target),
            message: `${target} already exists, so I extracted nothing (no partial extraction, nothing overwritten). Approve overwriting, or extract to a different folder.` };
        if (st && entry.directory && !st.isDirectory())
          return fileOpResult(false, `${target} exists and is not a folder, so I extracted nothing.`,
            "extract directory collision; nothing extracted");
        if (st && !entry.directory && st.isDirectory())
          return fileOpResult(false, `${target} exists as a folder, so I extracted nothing.`,
            "extract file/folder collision; nothing extracted");
      }
      if (destIsNew) fs.mkdirSync(dest, { recursive: false });
      let files = 0, bytes = 0;
      for (const { entry, target } of planned) {
        if (entry.directory) { fs.mkdirSync(target, { recursive: true }); continue; }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, entry.data,
          { flag: overwrite ? "w" : "wx" });
        files++; bytes += entry.size;
      }
      const verified = planned.every(({ entry, target }) => {
        try {
          const st = fs.statSync(target);
          return entry.directory ? st.isDirectory()
            : st.isFile() && st.size === entry.size
              && crc32(fs.readFileSync(target)) === crc32(entry.data);
        } catch { return false; }
      });
      return fileOpResult(verified,
        verified ? `Extracted ${source} → ${dest} (${files} file(s), ${humanBytes(bytes)}) — every file verified, the ZIP is untouched.`
          : `Extraction to ${dest} did not fully verify, so I am not claiming it done.`,
        `zip-extract ${source} -> ${dest}; ${files} files, ${bytes} bytes, size+CRC verified=${verified}`,
        { fileOp: { action, source, destination: dest } });
    }
    return fileOpResult(false, "That file operation is not supported. Nothing was changed.",
      "unsupported file action");
  } catch (e) {
    return fileOpResult(false,
      `That file operation did not complete: ${String(e.message || e)}. I am not claiming it done — check the destination before using it.`,
      `file op failed: ${String(e.message || e)}`);
  }
}

/** Defender status (read-only) + gated quick scan, and
 * Windows Update status (read-only pending list). Fixed
 * scripts only; user/search text never enters them. Scan
 * and update-install are dangerous/gated; status checks
 * run without permission and change nothing. */
const DEFENDER_STATUS_SCRIPT =
  "$s=Get-MpComputerStatus -ErrorAction Stop; " +
  "Write-Output ('ANTIVIRUS='+$s.AntivirusEnabled); " +
  "Write-Output ('REALTIME='+$s.RealTimeProtectionEnabled); " +
  "Write-Output ('SERVICE='+$s.AMServiceEnabled); " +
  "Write-Output ('SIGNATURE_UPDATED='+$s.AntivirusSignatureLastUpdated); " +
  "Write-Output ('SIGNATURE_VERSION='+$s.AntivirusSignatureVersion); " +
  "Write-Output ('QUICK_SCAN_END='+$s.QuickScanEndTime); " +
  "Write-Output ('FULL_SCAN_END='+$s.FullScanEndTime)";
const DEFENDER_SCAN_SCRIPT =
  "Start-MpScan -ScanType QuickScan -ErrorAction Stop; 'SCAN done'";
const WINDOWS_UPDATE_STATUS_SCRIPT =
  "$session=New-Object -ComObject Microsoft.Update.Session; " +
  "$searcher=$session.CreateUpdateSearcher(); " +
  "$result=$searcher.Search('IsInstalled=0 and IsHidden=0'); " +
  "Write-Output ('PENDING='+$result.Updates.Count); " +
  "$result.Updates | Select-Object -First 10 | ForEach-Object { Write-Output ('TITLE='+$_.Title) }; " +
  "$info=New-Object -ComObject Microsoft.Update.SystemInfo; " +
  "Write-Output ('REBOOT_REQUIRED='+$info.RebootRequired)";
function parseKeyValueLines(stdout) {
  const out = {};
  for (const line of String(stdout || "").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}
function parseDefenderStatus(stdout) {
  const kv = parseKeyValueLines(stdout);
  if (!("ANTIVIRUS" in kv) && !("REALTIME" in kv)) return null;
  const bool = (v) => /^(true|1)$/i.test(String(v || ""));
  return { antivirus: bool(kv.ANTIVIRUS), realtime: bool(kv.REALTIME),
    service: bool(kv.SERVICE),
    signatureUpdated: kv.SIGNATURE_UPDATED || "",
    signatureVersion: kv.SIGNATURE_VERSION || "",
    quickScanEnd: kv.QUICK_SCAN_END || "",
    fullScanEnd: kv.FULL_SCAN_END || "" };
}
function defenderStatusMessage(status) {
  const lines = [
    `Windows Defender antivirus: ${status.antivirus ? "on" : "OFF"}`,
    `Real-time protection: ${status.realtime ? "on" : "OFF"}`,
  ];
  if (status.signatureUpdated)
    lines.push(`Virus definitions updated: ${status.signatureUpdated}${status.signatureVersion ? ` (version ${status.signatureVersion})` : ""}`);
  if (status.quickScanEnd) lines.push(`Last quick scan finished: ${status.quickScanEnd}`);
  if (status.fullScanEnd) lines.push(`Last full scan finished: ${status.fullScanEnd}`);
  if (!status.antivirus || !status.realtime)
    lines.push("Protection is not fully on — open Windows Security to turn it back on. I changed nothing.");
  else lines.push("Protection is on. This was a read-only check; nothing was changed or scanned.");
  return lines.join("\n");
}
function parseWindowsUpdateStatus(stdout) {
  const kv = parseKeyValueLines(stdout);
  if (!("PENDING" in kv) || !/^\d+$/.test(kv.PENDING)) return null;
  const titles = String(stdout || "").split(/\r?\n/)
    .filter((l) => l.startsWith("TITLE="))
    .map((l) => l.slice(6).trim()).filter(Boolean).slice(0, 10);
  return { pending: Number(kv.PENDING), titles,
    rebootRequired: /^(true|1)$/i.test(kv.REBOOT_REQUIRED || "") };
}
function windowsUpdateStatusMessage(status) {
  if (!status.pending)
    return `Windows Update: no pending updates found — this PC is up to date as of this check.${status.rebootRequired ? " A restart is still required to finish an earlier update." : ""} Read-only check; nothing was installed.`;
  const lines = [`Windows Update: ${status.pending} update(s) pending:`];
  status.titles.forEach((title, i) => lines.push(`${i + 1}. ${title}`));
  if (status.pending > status.titles.length)
    lines.push(`…and ${status.pending - status.titles.length} more.`);
  if (status.rebootRequired) lines.push("A restart is required to finish an earlier update.");
  lines.push("Read-only check; nothing was installed. Installing updates needs your permission first.");
  return lines.join("\n");
}
function isDefenderRequest(text) {
  const t = String(text || "").toLowerCase();
  if (/\b(how|kaise|kese|kya hai|what is)\b/.test(t)) return null;
  const named = /\b(defender|antivirus|anti-virus|virus protection|windows security)\b/.test(t);
  if (/\b(scan)\b/.test(t) && (named || /\bvirus\b/.test(t)))
    return "defender-scan";
  if (named && /\b(status|check|on hai|off hai|enabled|protection|batao|dikhao|hai kya|theek hai)\b/.test(t))
    return "defender-status";
  return null;
}
function isWindowsUpdateRequest(text) {
  const t = String(text || "").toLowerCase();
  if (/\b(how|kaise|kese|kya hai|what is)\b/.test(t)) return null;
  if (!/\b(windows update|windows updates|updates?)\b/.test(t)) return null;
  if (/\bsettings\b/.test(t) && /\b(kholo|open|dikhao|show)\b/.test(t)
      && !/\b(pending|status|check|available|hai kya)\b/.test(t)) return null;
  if (/\b(install|update karo|update kar do|lagao)\b/.test(t)
      && !/\b(check|status|pending|available|hai kya|dikhao|batao)\b/.test(t))
    return "windows-update-install";
  if (/\b(status|check|pending|available|hai kya|dikhao|batao|update hai|updates hain)\b/.test(t)
      && /\b(windows|pc|computer|laptop|update|updates)\b/.test(t))
    return "windows-update-status";
  return null;
}


/** Classify a PC request into a safe operation. */
function classifyPcTask(request) {
  const t = String(request || "").toLowerCase();
  if (SECRET.test(t)) return { op: "refuse", reason: "Kelik never reads or types passwords/codes in the terminal." };
  if (FORBIDDEN.test(t)) return { op: "refuse", reason: "Registry/admin/disk-format work is not done by Kelik — too risky." };
  // Downloads-folder space + safe-clean advice is ONE
  // read-only scan + online half, never several terminal
  // tasks and never a delete (batch 3.20.80).
  if (isDownloadsSpaceRequest(t))
    return { op: "downloads-space", label: "Check Downloads folder space and safe-clean advice" };
  // Duplicate files + safe-delete advice is a read-only hash
  // scan, never the dangerous delete op: "konsi delete karna
  // safe hai" asks WHICH are safe, it does not order a delete
  // (Zain PC 3.20.76). An explicit delete order also lands
  // here — the op shows the exact extras, asks permission,
  // and only an approved rerun trashes extras.
  if (isDuplicateFilesRequest(t))
    return { op: "duplicate-files", label: "Find duplicate files and safe-delete advice" };
  // Oldest-files + archive/keep advice is read-only advice,
  // never the generic newest-first list and never a delete:
  // "sab se purani 5 files dhoondo, internet par dekho archive
  // kese karte hain, batao konsi rakhun konsi nahi" (Zain PC
  // 3.20.73) returned the 49 newest, no online half, no advice.
  // An explicit delete/archive order with no advice ask stays
  // on the dangerous path below.
  if (isOldestFilesRequest(t)
      && !(/\b(delete|hatao|remove|erase|archive karo|archive kar do|move karo|move kar do)\b/.test(t)
        && !/\b(batao|konsi|kaun si|which|advice|rakhun|rakhu|keep|kese|kaise|how)\b/.test(t)))
    return { op: "oldest-files", label: "Find oldest files and archive advice" };
  // Unused apps + speed advice is read-only, never a close/
  // uninstall: "unko band karne se PC tez hoga ya nahi" is a
  // hypothetical question (Zain PC 3.20.76 gave up entirely).
  // An explicit uninstall/delete order with no advice ask
  // stays on the dangerous paths below.
  if (isUnusedAppsRequest(t)
      && !(/\b(uninstall|delete|hatao|remove|erase)\b/.test(t)
        && !/\b(batao|konsi|kaun si|which|advice|hoga ya nahi|tez|speed|kese|kaise|how|internet|online)\b/.test(t)))
    return { op: "unused-apps", label: "Find unused apps and speed advice" };
  // Startup apps + safe-to-turn-off advice is read-only,
  // never the running-programs list (Zain PC 3.20.77). A
  // plain disable order with no advice ask stays gated.
  if (isStartupAppsRequest(t)) {
    if (/\b(turn off|disable|band karo|band kar do)\b/.test(t)
        && !/\b(which|konsi|kaun si|safe|check|list|batao|online|internet|advice)\b/.test(t))
      return { op: "startup-disable", dangerous: true, label: "Turn off a startup app" };
    return { op: "startup-apps", label: "Check startup apps and safe-to-turn-off advice" };
  }
  // Defender / Windows Update: status is read-only, scan
  // and install are dangerous/gated (P2 item 9).
  const defenderOp = isDefenderRequest(t);
  if (defenderOp === "defender-scan")
    return { op: "defender-scan", dangerous: true, label: "Run a Windows Defender quick scan" };
  if (defenderOp === "defender-status")
    return { op: "defender-status", label: "Check Windows Defender status" };
  const updateOp = isWindowsUpdateRequest(t);
  if (updateOp === "windows-update-install")
    return { op: "windows-update-install", dangerous: true, label: "Install Windows updates" };
  if (updateOp === "windows-update-status")
    return { op: "windows-update-status", label: "Check Windows Update status" };
  // Diagnostic complaints are read-only checks, never the
  // mutating verb they happen to mention (out-of-box
  // 2026-12-18: "apps open very slowly after sleep, speed
  // that up" became open-app; "my files take forever to
  // copy to USB, find the reason" became a complete file
  // copy with a garbage source). An explicit order with a
  // real named source+destination still runs below.
  if (/\b(apps?|programs?) open (very )?slowly\b/.test(t)
      || /\b(open|opening|launch|start) (very )?slowly\b/.test(t)
      || /\bwhich (app|program) is (eating|using) (all )?(my )?(memory|ram|cpu)\b/.test(t)
      || /\b(eating|using) all my (memory|ram|cpu)\b/.test(t))
    return { op: "top-processes", label: "Show top processes" };
  const descriptiveFileComplaint =
    /\b(take|takes|taking) forever\b/.test(t)
    || /\b(find the reason|why is it|why does it|so slow|very slow|too slow)\b/.test(t);
  // File create/rename/copy/move + ZIP: user's own order
  // only, every write permission-gated. An incomplete order
  // (no name/source/destination) is NOT gated — the run
  // asks for the exact path and changes nothing, instead of
  // showing a permission card for a guessed location.
  const fileOp = parseFileOpRequest(request);
  // A complaint about copying is not an order to copy: leave
  // it unknown so hidden backend search learns the method
  // instead of executing a guessed copy.
  if (fileOp && descriptiveFileComplaint
      && !/\b(copy|move|rename) [a-z0-9._-]+\.[a-z0-9]{2,5}\b/.test(t))
    return { op: "unknown", label: "PC task" };
  if (fileOp && fileOp.negated)
    return { op: "refuse", reason: "You said not to do that file operation, so I changed nothing." };
  if (fileOp)
    return { op: `file-${fileOp.action}`, fileOp,
      dangerous: fileOp.complete,
      label: `${FILE_OP_LABELS[fileOp.action]}${fileOp.source ? `: ${fileOp.source}` : ""}${fileOp.destination ? ` → ${fileOp.destination}` : ""}` };
  if (/\b(delete|hatao|remove|erase)\b/.test(t) && /\b(files?|folders?|photos?|tasveer|documents?)\b/.test(t))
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
  if (isBatteryRequest(t)) return { op: "battery-health", label: "Check battery health" };
  const vol = volumeActionFrom(t);
  if (vol) return { op: "system-volume", action: vol.action, percent: vol.percent,
    label: "Change PC volume" };
  const bright = brightnessActionFrom(t);
  if (bright) return { op: "brightness", ...bright, label: "Change screen brightness" };
  if (/\b(screenshot|screen shot|screen ki tasveer|screen capture)\b/.test(t))
    return { op: "screenshot", label: "Take a screenshot" };
  const settingsPage = settingsPageFrom(t);
  if (settingsPage) return { op: "settings-page", page: settingsPage.page, uri: settingsPage.uri, label: `Open ${settingsPage.page} settings` };
  if (/\b(shutdown|shut down|restart|reboot|sleep|hibernate|lock)\b/.test(t) && /\b(pc|computer|laptop|windows|karo|kar do)\b/.test(t))
    return { op: "power-action", dangerous: true, label: "Power action (lock/sleep/restart/shutdown)" };
  if (/\b(wi-?fi|bluetooth)\b/.test(t) && /\b(band karo|on karo|off karo|turn on|turn off|connect|disconnect)\b/.test(t))
    return { op: "network-toggle", dangerous: true, label: "Change Wi-Fi/Bluetooth state" };
  if (/\b(installed apps|installed programs|konsi apps installed|kaun si apps|apps list)\b/.test(t))
    return { op: "installed-apps", label: "List installed apps" };
  if (/\b(printer|printers)\b/.test(t)) return { op: "printers", label: "List printers" };
  if (/\b(bluetooth devices|bluetooth device|paired devices)\b/.test(t)) return { op: "bluetooth-devices", label: "List Bluetooth devices" };
  if (/\b(network adapters?|adapter konsa|ethernet adapter)\b/.test(t)) return { op: "network-adapters", label: "List network adapters" };
  if (/\b(top processes|kon kha raha|kaun kha raha|zyada ram|zyada cpu|memory kha|slow kyun|slow kyu)\b/.test(t))
    return { op: "top-processes", label: "Show top processes" };
  if (/\b(recycle bin)\b/.test(t)) return { op: "recycle-bin", label: "Check Recycle Bin" };
  if (/\b(windows version|windows konsa|build number|os version)\b/.test(t)) return { op: "windows-version", label: "Check Windows version" };
  if (/\b(time kya|waqt kya|date kya|aaj ki date|uptime|kab se on|kitni der se on)\b/.test(t))
    return { op: "date-time", label: "Date, time and uptime" };
  // Windows 11 readiness names its own requirements (TPM 2.0,
  // Secure Boot, CPU/RAM/storage) — classify it directly so
  // the first terminal run is the real check, not a guaranteed
  // "unknown" fail waiting on backend search (Zain PC 3.20.74:
  // two failed terminal panels, then generic give-up).
  if (/\b(windows 11|win ?11)\b/.test(t)
      && /\b(tayyar|ready|support|upgrade|chalega|chalegi|install|check|compatible|eligib)/.test(t))
    return { op: "hardware-info", label: "Check Windows 11 readiness" };
  if (/\b(tpm|secure boot|bios version|motherboard|disk health|smart status|dns server)\b/.test(t)) return { op: "hardware-info", label: "Check PC hardware readiness" };
  if (/\b(ram|memory|cpu|processor|system info|computer slow|pc slow)\b/.test(t)) return { op: "system-info", label: "Check system info" };
  if (/\b(konse|kaun se|which|running|chal rahe)\b.*\b(programs?|apps?|process(es)?)\b/.test(t)
      || /\b(programs?|apps?)\b.*\b(running|chal rahe)\b/.test(t)) return { op: "list-programs", label: "List running programs" };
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


function parseBatteryLines(stdout) {
  const line = String(stdout || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .find((l) => /^\d+\|\d+/.test(l));
  if (!line) return null;
  const [design, full, charge] = line.split("|").map((x) => Number(x));
  if (!design || !full) return null;
  return { designMwh: design, fullMwh: full,
    chargePercent: Number.isFinite(charge) ? charge : null };
}
function parseBatteryReport(text) {
  const grab = (label) => {
    const m = new RegExp(label + "[^0-9]{0,80}([0-9][0-9,]*)\\s*mWh", "i")
      .exec(String(text || "").replace(/<[^>]+>/g, " "));
    return m ? Number(m[1].replace(/,/g, "")) : null;
  };
  const designMwh = grab("Design Capacity"), fullMwh = grab("Full Charge Capacity");
  return designMwh && fullMwh ? { designMwh, fullMwh, chargePercent: null } : null;
}
function batteryMessage(b, urdu) {
  const health = Math.round((b.fullMwh / b.designMwh) * 100);
  const wh = (mwh) => `${(mwh / 1000).toFixed(1)} Wh`;
  const charge = b.chargePercent != null
    ? (urdu ? ` Abhi charge ${b.chargePercent}% hai.` : ` Current charge is ${b.chargePercent}%.`) : "";
  return urdu
    ? `Tumhari battery ki health ${health}% hai — design capacity ${wh(b.designMwh)}, full charge capacity ${wh(b.fullMwh)}.${charge}`
    : `Battery health is ${health}% — design capacity ${wh(b.designMwh)}, full charge capacity ${wh(b.fullMwh)}.${charge}`;
}
/**
 * Battery health, executed in the terminal — never typed
 * into Windows search (Zain PC: the whole how-to query was
 * typed into the taskbar search and Kelik stuck there).
 * Windows: fixed WMI capacity query first; varied recovery
 * = the learned powercfg /batteryreport writing its report
 * to a temp file, parsed, temp file removed.
 */
async function batteryInfo(platform) {
  if (platform === "win32") {
    const script = "$s = Get-CimInstance -Namespace root\\wmi -ClassName BatteryStaticData -ErrorAction SilentlyContinue | Select-Object -First 1; $f = Get-CimInstance -Namespace root\\wmi -ClassName BatteryFullChargedCapacity -ErrorAction SilentlyContinue | Select-Object -First 1; $b = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1; if ($s -and $f) { \"$($s.DesignedCapacity)|$($f.FullChargedCapacity)|$($b.EstimatedChargeRemaining)\" }";
    const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], 30000);
    const fromWmi = r.ok ? parseBatteryLines(r.stdout) : null;
    if (fromWmi) return { battery: fromWmi, via: "PowerShell WMI BatteryStaticData/BatteryFullChargedCapacity" };
    const file = path.join(os.tmpdir(), `kelik-battery-${process.pid}-${Date.now()}.html`);
    const d = await run("powercfg.exe", ["/batteryreport", "/output", file], 60000);
    let text = "";
    try { text = fs.readFileSync(file, "utf8"); } catch { text = ""; }
    try { fs.unlinkSync(file); } catch { /* own temp report */ }
    const fromReport = parseBatteryReport(text);
    if (fromReport) return { battery: fromReport, via: "powercfg /batteryreport" };
    return { battery: null, via: d.ok ? "powercfg report unreadable (no battery?)" : "WMI and powercfg both failed (no battery?)" };
  }
  if (platform === "darwin") {
    const r = await run("system_profiler", ["SPPowerDataType"], 30000);
    const out = String(r.stdout || "");
    const max = Number((/Maximum Capacity:\s*(\d+)%/.exec(out) || [])[1]);
    const charge = Number((/State of Charge \(%\):\s*(\d+)/.exec(out) || [])[1]);
    if (Number.isFinite(max) && max > 0)
      return { battery: { designMwh: 100000, fullMwh: max * 1000,
        chargePercent: Number.isFinite(charge) ? charge : null, percentOnly: true },
        via: "system_profiler SPPowerDataType" };
    return { battery: null, via: "system_profiler gave no battery capacity" };
  }
  try {
    const base = "/sys/class/power_supply";
    for (const name of fs.readdirSync(base)) {
      if (!/^BAT/i.test(name)) continue;
      const read = (f) => { try { return Number(fs.readFileSync(path.join(base, name, f), "utf8").trim()); } catch { return NaN; } };
      const design = read("energy_full_design") / 1000, full = read("energy_full") / 1000;
      const charge = read("capacity");
      if (design > 0 && full > 0)
        return { battery: { designMwh: design, fullMwh: full,
          chargePercent: Number.isFinite(charge) ? charge : null }, via: "sysfs power_supply" };
    }
  } catch { /* no battery here */ }
  return { battery: null, via: "no battery found on this machine" };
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

/**
 * Combined PC + online task (Zain PC 3.20.72 screenshot:
 * "Check my Wi-Fi channel on my PC, search online, and tell
 * me if this channel is crowded or clear" — netsh ran, the
 * online half never happened, skill saved anyway). Both
 * parts must run: local check first, then backend search
 * with NON-private facts only (channel number / graphics
 * card model — never SSID, BSSID, IP, file or user name),
 * then one answer carrying both halves with the source.
 * Online half failed = partial said plainly, never done.
 */
function wantsOnlinePart(request) {
  const t = String(request || "").toLowerCase();
  return /\b(search online|online search|search on (the )?internet|internet (par|pe|per)|online (dekh|dekho|check|batao)|web par|google (par|karke)|latest|newest|up[ -]?to[ -]?date|purana hai ya naya|naya (version|driver)|crowded|bheed|khali hai ya|clear hai ya)\b/.test(t)
    || (/\bchannel\b/.test(t) && /\b(crowded|clear|busy|bheed|khali|acha|best|good)\b/.test(t))
    || (/\bdriver\b/.test(t) && /\b(latest|new|naya|update)\b/.test(t))
    || (isOldestFilesRequest(t) && wantsArchiveAdvice(t))
    // Largest files + how to handle them safely is combined
    // too (Zain PC 3.20.73: local list ok, internet half
    // missing, skill saved on the partial task).
    || (/\b(largest|biggest|sab se bari|sabse bari|bari files|badi files)\b/.test(t)
        && /\b(sambhal|manage|safe|archive|backup|rakhun|rakhu|keep|delete karun|space|jagah khali|free up)\b/.test(t))
    // Unused apps + "band karne se PC tez hoga ya nahi" is
    // combined too: local app evidence + hidden backend
    // search on disabling/uninstalling vs speed.
    || (isUnusedAppsRequest(t)
        && /\b(tez|speed|slow|band karne|uninstall|disable|startup|faster)\b/.test(t))
    // Duplicate files + which are safe to delete is combined
    // too: local hash scan + hidden backend search, generic
    // query only (file names never leave the PC).
    || (isDuplicateFilesRequest(t)
        && /\b(safe|delete|internet|online|rakhun|rakhu|keep|konsi|kaun si|which)\b/.test(t))
    // Startup apps + which are safe to turn off is combined
    // too: local startup list + hidden backend search,
    // generic query only (app names never leave the PC).
    || (isStartupAppsRequest(t)
        && /\b(safe|turn off|disable|online|internet|speed|faster|slow|boot)\b/.test(t))
    // Downloads-folder space + what is safe to clean is
    // combined too: local recursive scan + hidden backend
    // search, generic query only (file names never leave).
    || (isDownloadsSpaceRequest(t)
        && /\b(safe|clean|cleanup|clean up|online|internet|delete|free up)\b/.test(t));
}
/** Query from non-private facts only — by construction the
 *  SSID/BSSID/IP can never be in it. */
function onlineQueriesFor(op, facts) {
  if (op === "wifi-info" && facts && Number.isFinite(facts.channel))
    return [`is Wi-Fi channel ${facts.channel} a good channel crowded or clear 2.4 GHz non-overlapping channels 1 6 11`,
      "Wi-Fi channels 1 6 11 why non overlapping",
      `Wi-Fi channel ${facts.channel} interference crowded channel`];
  if (op === "oldest-files")
    return ["how to safely archive old files backup verify copy before deleting 3-2-1 rule",
      "safe file archiving best practices verify backup checksum before deleting originals"];
  if (op === "largest-files" || op === "disk-and-largest-files")
    return ["how to safely manage large files on Windows free up disk space backup verify before deleting",
      "large files cleanup best practices archive verify copy before deleting installers"];
  if (op === "duplicate-files")
    return ["how to safely delete duplicate files keep one copy verify hash before deleting recycle bin",
      "duplicate file cleanup best practices keep original verify identical checksum before deleting copies"];
  if (op === "startup-apps")
    return ["which Windows startup programs are safe to disable and which should stay enabled security drivers updaters",
      "disabling startup apps Windows what is safe to turn off Task Manager startup impact"];
  if (op === "downloads-space")
    return ["what is safe to delete from the Windows Downloads folder old installers partial downloads archives duplicates cleanup best practices",
      "cleaning Downloads folder safely which files can be removed installers crdownload partial downloads verify before deleting"];
  if (op === "unused-apps")
    return ["does uninstalling unused programs speed up Windows PC or only free disk space startup programs impact",
      "disabling startup programs vs uninstalling unused apps Windows performance difference"];
  if (op === "gpu-info" && facts && facts.name) {
    const name = String(facts.name).replace(/[^a-z0-9 .()-]/gi, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    if (name) return [`${name} latest driver version release date official`,
      `${name} driver download latest version`];
  }
  return [];
}
function onlineQueryFor(op, facts) { return onlineQueriesFor(op, facts)[0] || ""; }
/** Nearby-network channel counts (crowded/clear is a local
 *  fact the internet cannot know). Counts only — neighbour
 *  SSIDs are read for parsing, never shown or sent anywhere. */
async function wifiNeighbourChannels(platform) {
  if (platform === "win32") {
    const r = await run("netsh.exe", ["wlan", "show", "networks", "mode=bssid"], 30000);
    if (!r.ok) return null;
    const channels = [...String(r.stdout || "").matchAll(/^\s*Channel\s*:\s*(\d+)/gim)]
      .map((m) => Number(m[1])).filter(Number.isFinite);
    return channels.length ? channels : null;
  }
  if (platform === "linux") {
    const r = await run("nmcli", ["-t", "-f", "chan", "dev", "wifi", "list"], 30000);
    if (!r.ok) return null;
    const channels = String(r.stdout || "").split(/\r?\n/)
      .map((l) => Number(l.trim())).filter(Number.isFinite);
    return channels.length ? channels : null;
  }
  return null;
}
function crowdedText(channel, neighbours, urdu) {
  if (!neighbours || !neighbours.length || channel == null) return "";
  const same = neighbours.filter((c) => c === channel).length;
  const overlap = channel <= 14
    ? neighbours.filter((c) => c !== channel && c <= 14 && Math.abs(c - channel) < 5).length : 0;
  const others = Math.max(0, same - 1); // own network is in the scan
  const busy = others + overlap;
  const verdict = busy === 0
    ? (urdu ? "channel khali hai, aas paas is channel par koi aur network nahi" : "the channel is clear — no other nearby network is on it")
    : busy <= 2
      ? (urdu ? "channel par halki bheed hai" : "the channel is only lightly crowded")
      : (urdu ? "channel par bheed hai" : "the channel is crowded");
  return urdu
    ? `Aas paas ${neighbours.length} networks scan hue: channel ${channel} par tumhare ilawa ${others}, overlap walay channels par ${overlap} — ${verdict}.`
    : `Scanned ${neighbours.length} nearby networks: ${others} other(s) on channel ${channel}, ${overlap} on overlapping channels — ${verdict}.`;
}
/**
 * Run the online half. deps.webSearch(query) ->
 * {ok, answer, sourceName, sourceUrl} (host backend search,
 * hidden). Returns {ok, suffix, evidence, query}.
 */
async function combinedOnlinePart(op, facts, request, deps, urdu, platform) {
  const queries = onlineQueriesFor(op, facts);
  const query = queries[0] || "";
  const failSuffix = urdu
    ? "Lekin online wala hissa nahi ho saka — internet search se jawab nahi aya, is liye ye kaam pura nahi hua."
    : "But the online part could not be done — the internet search gave no answer, so this task is not complete.";
  if (!query || typeof deps.webSearch !== "function")
    return { ok: false, suffix: failSuffix, query,
      evidence: "combined task: online part not run (no backend search wired)" };
  // Varied queries until one returns a sourced answer —
  // search routes are flaky, one phrasing failing is not
  // the task failing.
  let found = null, answer = "", sourceUrl = "", sourceName = "", usedQuery = query;
  for (const q of queries) {
    try { found = await deps.webSearch(q); } catch { found = null; }
    answer = typeof found === "string" ? found : String((found && found.answer) || "");
    sourceUrl = (found && found.sourceUrl) || (answer.match(/https?:\/\/[^\s)]+/) || [])[0] || "";
    sourceName = (found && found.sourceName) || "";
    if (answer && answer.trim().length >= 25
        && !/could not find|no clear answer|search.*failed/i.test(answer) && sourceUrl) {
      usedQuery = q; break;
    }
    answer = ""; sourceUrl = "";
  }
  if (!answer || !sourceUrl)
    return { ok: false, suffix: failSuffix, query,
      evidence: `combined task: backend search (${queries.length} varied queries) gave no sourced answer` };
  const flat = answer.replace(/\s+/g, " ").trim();
  const srcAt = flat.search(/\(Source:/i);
  const clean = srcAt > 420 ? `${flat.slice(0, 420).trim()}… ${flat.slice(srcAt)}`
    : flat.slice(0, 640);
  let sourceHost = sourceName;
  try { sourceHost = sourceName || new URL(sourceUrl).hostname.replace(/^www\./, ""); } catch { /* keep */ }
  const shortUrl = sourceUrl.length <= 90 ? sourceUrl : "";
  const withSource = `${clean.replace(/\s*\(Source:[^)]*\)?\s*$/i, "")} (Source: ${sourceHost}${shortUrl ? ` — ${shortUrl}` : ""})`;
  let local = "";
  if (op === "wifi-info") {
    const neighbours = await wifiNeighbourChannels(platform).catch(() => null);
    local = crowdedText(facts.channel, neighbours, urdu);
  }
  const head = urdu ? "Online dekh kar:" : "Online check:";
  return { ok: true, query,
    suffix: [local, `${head} ${withSource}`].filter(Boolean).join(" "),
    evidence: `combined task: backend search "${usedQuery}" answered with source ${sourceUrl}${local ? "; nearby channels scanned locally (counts only)" : ""}` };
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
        "ip-info": "Check this PC's IP address",
        "battery-health": "Check battery health",
        "hardware-info": "Check Windows 11 readiness",
        "defender-status": "Check Windows Defender status",
        "windows-update-status": "Check Windows Update status" }[learnedHintOp(deps.recoveryHint, request)] : null;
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
  const learnedOp = learnedHintOp(deps.recoveryHint, request);
  if (task.op === "unknown" && learnedOp)
    task = { op: learnedOp, learned: true,
      label: { "gpu-info": "Check graphics card and driver",
        "wifi-info": "Check Wi-Fi signal and channel",
        "ip-info": "Check this PC's IP address",
        "battery-health": "Check battery health",
        "hardware-info": "Check PC hardware readiness",
        "defender-status": "Check Windows Defender status",
        "windows-update-status": "Check Windows Update status" }[learnedOp] || "PC task" };
  // Host may pass an exact structured file operation
  // (deps.fileOp, host-only like deps.approved — a plan or
  // page text cannot set it). It is still dangerous/gated
  // and containment/overwrite rules still apply in full.
  if (deps.fileOp && FILE_OP_ACTIONS.includes(deps.fileOp.action)
      && task.op !== "refuse")
    task = { op: `file-${deps.fileOp.action}`,
      fileOp: { complete: Boolean(deps.fileOp.source), ...deps.fileOp },
      dangerous: true, label: FILE_OP_LABELS[deps.fileOp.action] };
  const urdu = false;
  const say = (en, ur) => en;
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
      case "file-create":
      case "file-rename":
      case "file-copy":
      case "file-move":
      case "file-zip-create":
      case "file-zip-extract": {
        const parsed = task.fileOp || parseFileOpRequest(request);
        if (!parsed || !parsed.complete) {
          const missing = !parsed ? "the exact file/folder"
            : parsed.missing === "name" ? "the exact name"
            : parsed.missing === "destination" ? "the exact destination"
            : "the exact source file/folder";
          result = { ok: false, askUser: true,
            message: `Tell me ${missing} (for example: "create folder Projects on Desktop", "copy Downloads/report.pdf to Documents", "zip Downloads/Projects") and I will do it after your permission. Nothing was changed.`,
            verification: { verified: true,
              evidence: "incomplete file order; asked for exact path, nothing changed" } };
          break;
        }
        result = executeFileOp(parsed, home, deps);
        break;
      }
      case "defender-status": {
        if (platform !== "win32") {
          result = { ok: false, noRetry: true,
            message: "Windows Defender status is Windows-only in Kelik right now.",
            verification: { verified: false, evidence: "non-Windows platform" } };
          break;
        }
        const r = await psLines(DEFENDER_STATUS_SCRIPT, 30000);
        const status = parseDefenderStatus(r.stdout);
        result = status
          ? { ok: true, message: defenderStatusMessage(status), defender: status,
              verification: { verified: true,
                evidence: `read-only Get-MpComputerStatus; antivirus=${status.antivirus} realtime=${status.realtime} signatureUpdated=${status.signatureUpdated || "unread"}; nothing changed or scanned` } }
          : { ok: false, noRetry: true,
              message: "I could not read Windows Defender status on this PC (another antivirus may be managing protection), so I won't guess whether protection is on.",
              verification: { verified: false, evidence: "Get-MpComputerStatus gave no usable fields" } };
        break;
      }
      case "defender-scan": {
        // Approved rerun only (dangerous gate above).
        if (platform !== "win32") {
          result = { ok: false, noRetry: true,
            message: "Windows Defender scan is Windows-only in Kelik right now.",
            verification: { verified: false, evidence: "non-Windows platform" } };
          break;
        }
        const before = parseDefenderStatus((await psLines(DEFENDER_STATUS_SCRIPT, 30000)).stdout);
        const scan = await psLines(DEFENDER_SCAN_SCRIPT, 240000);
        const after = parseDefenderStatus((await psLines(DEFENDER_STATUS_SCRIPT, 30000)).stdout);
        const verified = /SCAN done/.test(scan.stdout) && Boolean(after);
        result = { ok: verified, partial: !verified && Boolean(after),
          message: verified
            ? `Windows Defender quick scan finished — verified.${after.quickScanEnd ? ` Last quick scan: ${after.quickScanEnd}.` : ""} ${defenderStatusMessage(after).split("\n")[0]}.`
            : "The Defender quick scan did not confirm finishing, so I am not claiming it done. Check Windows Security for the scan state.",
          defender: after,
          verification: { verified,
            evidence: `approved Start-MpScan QuickScan; scanOutput=${/SCAN done/.test(scan.stdout)} quickScanEnd before=${before ? before.quickScanEnd || "unread" : "unread"} after=${after ? after.quickScanEnd || "unread" : "unread"}` } };
        break;
      }
      case "windows-update-status": {
        if (platform !== "win32") {
          result = { ok: false, noRetry: true,
            message: "Windows Update status is Windows-only in Kelik right now.",
            verification: { verified: false, evidence: "non-Windows platform" } };
          break;
        }
        const r = await psLines(WINDOWS_UPDATE_STATUS_SCRIPT, 90000);
        const status = parseWindowsUpdateStatus(r.stdout);
        result = status
          ? { ok: true, message: windowsUpdateStatusMessage(status), windowsUpdate: status,
              verification: { verified: true,
                evidence: `read-only Microsoft.Update.Session search (IsInstalled=0); pending=${status.pending} rebootRequired=${status.rebootRequired}; nothing installed` } }
          : { ok: false, noRetry: true,
              message: "I could not read Windows Update status on this PC, so I won't guess whether updates are pending.",
              verification: { verified: false, evidence: "Microsoft.Update.Session search gave no usable result" } };
        break;
      }
      case "windows-update-install":
        result = { ok: false, handoff: task.op,
          message: "Permission noted — installing Windows updates still needs the exact update confirmed in Windows Update settings before it runs, so I installed nothing.",
          verification: { verified: false, evidence: "gated update install not auto-executed; nothing installed" } };
        break;
      case "downloads-space": {
        const found = downloadsSpace(home, deps.now);
        if (!found.exists) {
          result = { ok: false, message: downloadsSpaceMessage(found), downloads: found,
            verification: { verified: false,
              evidence: `Downloads folder not found at ${found.path}; nothing deleted` } };
          break;
        }
        const catBytes = Object.values(found.categories).reduce((s, c) => s + c.bytes, 0);
        const catCount = Object.values(found.categories).reduce((s, c) => s + c.count, 0);
        const sumsOk = catBytes === found.totalBytes && catCount === found.fileCount;
        const sortedOk = found.largest.every((f, i) => i === 0 || found.largest[i - 1].size >= f.size)
          && found.oldest.every((f, i) => i === 0 || found.oldest[i - 1].mtime <= f.mtime);
        let message = downloadsSpaceMessage(found);
        let ok = sumsOk && sortedOk && !found.truncated;
        let evidence = `read-only recursive scan of ${found.path}: ${found.fileCount} files, ${humanBytes(found.totalBytes)}, ${found.folderCount} folders, categories sum verified, ${found.candidates.length} safe-clean candidate(s) (${humanBytes(found.candidateBytes)}, check-first ${humanBytes(found.checkFirstBytes)})${found.truncated ? ", scan cap hit (lower bound, said plainly)" : ""}${found.skipped ? `, ${found.skipped} skipped` : ""}; nothing deleted`;
        if (wantsOnlinePart(request)) {
          const online = await combinedOnlinePart("downloads-space", {}, request, deps, urdu, platform);
          message = `${message}\n${online.suffix}`;
          ok = ok && online.ok;
          evidence = `${evidence}; ${online.evidence}`;
          result = { ok, partial: !ok, message, downloads: found,
            verification: { verified: ok, evidence } };
        } else {
          result = { ok, partial: found.truncated, message, downloads: found,
            verification: { verified: ok, evidence } };
        }
        break;
      }
      case "duplicate-files": {
        const found = duplicateFiles(home);
        const hashOk = found.groups.every((g) =>
          g.files.every((f) => f.hash === g.hash && f.size === g.size));
        let message = duplicateMessage(found, urdu);
        let ok = hashOk;
        let evidence = `read-only scan of ${found.scannedFolders} folders in Downloads/Documents/Desktop/Pictures, ${found.total} files, ${found.hashed} same-size files SHA-256 hashed, ${found.groups.length} duplicate group(s), ${found.extraCount} extra copies, ${humanBytes(found.wasted)} wasted${found.truncated ? ", hash cap hit (said plainly)" : ""}; hash equality verified`;
        const deleteOrder = duplicateDeleteOrder(request);
        if (deleteOrder && found.extraCount > 0 && !deps.approved) {
          // Explicit order: show exact extras, delete NOTHING
          // until permission. Approved rerun does the trash.
          result = { ok: false, needsPermission: true, dangerous: true,
            label: "Delete duplicate extra copies (Recycle Bin, restorable)",
            message: `${message}\n${say("Delete these extra copies? Allow it on the card and I will move only the marked extras to the Recycle Bin — the kept copies stay.",
              "Ye extra copies delete karun? Card par Allow karo, sirf nishan lagi extra copies Recycle Bin mein jayengi — rakhi hui copies wahin rahengi.")}`,
            groups: found.groups,
            verification: { verified: true, evidence: `${evidence}; explicit delete order held for permission, nothing deleted` } };
          break;
        }
        if (deleteOrder && found.extraCount > 0 && deps.approved) {
          // Approved: re-hash each extra first (file may have
          // changed since the scan), trash only still-identical
          // extras, never the kept copy, verify each is gone.
          let trashed = 0, skipped = 0;
          for (const g of found.groups) {
            for (const extra of g.extras.slice(0, 100)) {
              let stillSame = false;
              try { stillSame = fs.existsSync(extra.full)
                && fs.statSync(extra.full).size === g.size
                && hashFileSync(extra.full) === g.hash
                && fs.existsSync(g.keep.full); } catch { stillSame = false; }
              if (!stillSame) { skipped++; continue; }
              if (await trashDuplicateExtra(extra, platform, deps)) trashed++;
              else skipped++;
            }
          }
          ok = trashed > 0 && skipped === 0;
          message = `${message}\n${say(`Moved ${trashed} extra cop${trashed === 1 ? "y" : "ies"} to the Recycle Bin (restorable); kept copies untouched.${skipped ? ` ${skipped} could not be moved or had changed, so they were left alone.` : ""}`,
            `${trashed} extra copies Recycle Bin mein bhej di (wapas aa sakti hain); rakhi hui copies ko hath nahi lagaya.${skipped ? ` ${skipped} nahi ja sakin ya badal chuki thin, is liye chor di.` : ""}`)}`;
          evidence = `${evidence}; approved delete: ${trashed} extras re-hashed identical then trashed and verified gone, ${skipped} skipped`;
          result = { ok, partial: skipped > 0, message, groups: found.groups,
            verification: { verified: ok, evidence } };
          break;
        }
        if (wantsOnlinePart(request)) {
          const online = await combinedOnlinePart("duplicate-files", {}, request, deps, urdu, platform);
          message = `${message}\n${online.suffix}`;
          ok = ok && online.ok;
          evidence = `${evidence}; ${online.evidence}`;
          result = { ok, partial: !online.ok, message, groups: found.groups,
            verification: { verified: ok, evidence } };
        } else {
          result = { ok, message, groups: found.groups,
            verification: { verified: ok, evidence } };
        }
        break;
      }
      case "oldest-files": {
        const found = oldestFiles(request, home);
        const sorted = found.files.every((f, i) => i === 0 || found.files[i - 1].mtime <= f.mtime);
        const countOk = found.files.length === Math.min(found.limit, found.total);
        let message = oldestMessage(found, urdu);
        let ok = sorted && countOk;
        let evidence = `scanned ${found.scannedFolders} folders in Downloads/Documents/Desktop/Pictures, ${found.total} files, returned ${found.files.length} oldest-first (mtime ascending verified)`;
        // Combined half: archive/keep advice is checked online
        // with a generic query only — file names never leave
        // the PC. Search failure = partial, never done.
        if (wantsOnlinePart(request)) {
          const online = await combinedOnlinePart("oldest-files", {}, request, deps, urdu, platform);
          message = `${message}\n${online.suffix}`;
          ok = ok && online.ok;
          evidence = `${evidence}; ${online.evidence}`;
          result = { ok, partial: !online.ok, message, files: found.files,
            verification: { verified: ok, evidence } };
        } else {
          result = { ok, message, files: found.files,
            verification: { verified: ok, evidence } };
        }
        break;
      }
      case "largest-files": {
        const found = await largestFiles(request, platform, home);
        const sorted = found.files.every((f, i) => i === 0 || found.files[i - 1].size >= f.size);
        let message = largestMessage(found, urdu);
        let ok = sorted;
        let evidence = `${found.via}; ${found.files.length} files in ${found.folder}, size descending verified`;
        // Combined half: "internet par dekho bari files ko safe
        // tareeqe se kese sambhalte hain" — hidden backend
        // search, generic query only (file names never leave
        // the PC), sourced advice. Search failure = partial,
        // never done, no skill (Zain PC 3.20.73).
        if (wantsOnlinePart(request)) {
          const online = await combinedOnlinePart("largest-files", {}, request, deps, urdu, platform);
          message = `${message}\n${online.suffix}`;
          ok = ok && online.ok;
          evidence = `${evidence}; ${online.evidence}`;
          result = { ok, partial: !online.ok, message, files: found.files,
            verification: { verified: ok, evidence } };
        } else {
          result = { ok, message, files: found.files,
            verification: { verified: ok, evidence } };
        }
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
        const sorted = found.files.every((f, i) => i === 0 || found.files[i - 1].size >= f.size);
        let ok = Boolean(info) && sorted;
        let evidence = `disk read; ${found.via}; ${found.files.length} files in ${found.folder}, size descending verified`;
        if (wantsOnlinePart(request)) {
          const online = await combinedOnlinePart("disk-and-largest-files", {}, request, deps, urdu, platform);
          parts.push(online.suffix);
          ok = ok && online.ok;
          evidence = `${evidence}; ${online.evidence}`;
          result = { ok, partial: !online.ok, message: parts.join("\n"), files: found.files,
            verification: { verified: ok, evidence } };
        } else {
          result = { ok, message: parts.join(" "), files: found.files,
            verification: { verified: ok, evidence } };
        }
        break;
      }
      case "startup-apps": {
        if (platform !== "win32") {
          result = { ok: false, noRetry: true,
            message: "That check is Windows-only in Kelik right now.",
            verification: { verified: false, evidence: "non-Windows" } };
          break;
        }
        const r = await psLines(STARTUP_APPS_SCRIPT, 30000);
        if (!r.ok && !String(r.stdout || "").trim()) {
          result = { ok: false,
            message: "I could not read the startup list on this PC, so I won't guess which apps start automatically.",
            verification: { verified: false, evidence: "Win32_StartupCommand unreadable" } };
          break;
        }
        const apps = parseStartupLines(r.stdout);
        let message = startupAppsMessage(apps);
        let ok = true;
        let evidence = `read-only Win32_StartupCommand startup list (${apps.length} app(s)), not running programs; nothing turned off`;
        if (wantsOnlinePart(request)) {
          const online = await combinedOnlinePart("startup-apps", {}, request, deps, urdu, platform);
          message = `${message}\n${online.suffix}`;
          ok = online.ok;
          evidence = `${evidence}; ${online.evidence}`;
          result = { ok, partial: !online.ok, message, apps,
            verification: { verified: ok, evidence } };
        } else {
          result = { ok, message, apps,
            verification: { verified: ok, evidence } };
        }
        break;
      }
      case "unused-apps": {
        const months = unusedMonthsFrom(request);
        const found = await unusedAppsInfo(platform, months, deps.now);
        if (!found.result) {
          result = { ok: false, noRetry: platform !== "win32",
            message: platform !== "win32"
              ? say("That check is Windows-only in Kelik right now.", "Ye check abhi sirf Windows par hai.")
              : say("I could not read the installed apps on this PC, so I won't guess which are unused.",
                  "Is PC ki installed apps nahi parh saka, is liye konsi unused hain andazay se nahi bataunga."),
            verification: { verified: false, evidence: found.via } };
          break;
        }
        const r = found.result;
        let message = unusedAppsMessage(r, urdu);
        let ok = true;
        let evidence = `${found.via}; window ${months} months; unused ${r.unused.length}, likely ${r.likelyUnused.length}, recent-used ${r.recentlyUsed}, recent-installed ${r.recentlyInstalled}, unknown ${r.unknown}; nothing disabled or uninstalled`;
        // Combined half: speed question checked online with a
        // generic query only — app names never leave the PC.
        // Search failure = partial, never done.
        if (wantsOnlinePart(request)) {
          const online = await combinedOnlinePart("unused-apps", {}, request, deps, urdu, platform);
          message = `${message}\n${online.suffix}`;
          ok = online.ok;
          evidence = `${evidence}; ${online.evidence}`;
          result = { ok, partial: !online.ok, message, apps: r,
            verification: { verified: ok, evidence } };
        } else {
          result = { ok, message, apps: r,
            verification: { verified: ok, evidence } };
        }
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
        if (!found.gpus.length) {
          result = { ok: false, message: say("I could not read the graphics card from this PC.", "Is PC ka graphics card nahi parh saka."),
            verification: { verified: false, evidence: found.via } };
          break;
        }
        result = { ok: true, message: gpuMessage(found.gpus, urdu, deps.now),
          verification: { verified: true, evidence: `${found.via}; ${found.gpus.length} graphics adapter(s) read from the system` } };
        // Combined PC + online ("latest driver online dekh
        // kar batao"): local card first, backend search with
        // the card model only, both halves in one answer.
        if (wantsOnlinePart(request)) {
          const online = await combinedOnlinePart("gpu-info",
            { name: found.gpus[0].name }, request, deps, urdu, platform);
          result = { ok: online.ok, partial: !online.ok,
            message: `${result.message} ${online.suffix}`,
            verification: { verified: online.ok,
              evidence: `${result.verification.evidence}; ${online.evidence}` } };
        }
        break;
      }
      case "wifi-info": {
        const found = await wifiInfo(platform);
        if (!found.wifi) {
          result = { ok: false,
            message: found.disconnected
              ? say("Wi-Fi is not connected on this PC right now, so there is no signal to read.", "Is PC par Wi-Fi abhi connected nahi hai, is liye signal nahi parh sakta.")
              : say("I could not read the Wi-Fi signal from this PC.", "Is PC ka Wi-Fi signal nahi parh saka."),
            verification: { verified: false, evidence: found.via } };
          break;
        }
        result = { ok: true, message: wifiMessage(found.wifi, urdu),
          verification: { verified: found.wifi.signal != null,
            evidence: `${found.via}; SSID ${found.wifi.ssid || "?"} signal ${found.wifi.signal == null ? "unread" : found.wifi.signal + "%"} channel ${found.wifi.channel == null ? "unread" : found.wifi.channel}` } };
        // Combined PC + online (Zain screenshot: channel read,
        // "search online, crowded or clear" never done): the
        // online half runs with the channel number only —
        // SSID/BSSID never leave the PC.
        if (wantsOnlinePart(request)) {
          const online = await combinedOnlinePart("wifi-info",
            { channel: found.wifi.channel }, request, deps, urdu, platform);
          result = { ok: online.ok && found.wifi.signal != null, partial: !online.ok,
            message: `${result.message} ${online.suffix}`,
            verification: { verified: online.ok && found.wifi.signal != null,
              evidence: `${result.verification.evidence}; ${online.evidence}` } };
        }
        break;
      }
      case "battery-health": {
        // "Find how to check..., do it on my PC" (Zain PC):
        // the how is learned by HIDDEN backend search first —
        // the query is never typed into Windows search or any
        // visible UI — then the allow-listed battery check
        // executes. A learned method (recoveryHint) skips the
        // search: second run reuses what was learned.
        let learnedMethod = "";
        let usedLearned = false;
        if (learnedHintOp(deps.recoveryHint) === "battery-health") {
          learnedMethod = String(deps.recoveryHint);
          usedLearned = true;
        } else if (/\b(find how|how to|kaise|kese|seekh|learn)\b/i.test(request)
            && typeof deps.webSearch === "function") {
          try {
            const found = await deps.webSearch(
              "how to check Windows battery health report powercfg /batteryreport design capacity full charge capacity");
            const answer = typeof found === "string" ? found : String((found && found.answer) || "");
            if (answer && learnedHintOp(answer) === "battery-health")
              learnedMethod = "powercfg /batteryreport: read Design Capacity and Full Charge Capacity, health = full / design";
          } catch { /* search failed: known safe check still runs, no method claimed */ }
        }
        const found = await batteryInfo(platform);
        if (!found.battery) {
          result = { ok: false,
            message: say("I could not read a battery on this PC — it may be a desktop with no battery, or Windows did not report one. I won't invent a capacity.",
              "Is PC par battery nahi parh saka — shayad desktop hai jis mein battery nahi, ya Windows ne report nahi di. Capacity andazay se nahi bataunga."),
            verification: { verified: false, evidence: found.via } };
          break;
        }
        const health = Math.round((found.battery.fullMwh / found.battery.designMwh) * 100);
        result = { ok: true, message: batteryMessage(found.battery, urdu),
          ...(learnedMethod ? { learnedMethod } : {}),
          ...(usedLearned ? { usedLearned: true } : {}),
          verification: { verified: true,
            evidence: `${found.via}; design ${found.battery.designMwh} mWh full ${found.battery.fullMwh} mWh health ${health}%${learnedMethod && !usedLearned ? "; method learned from hidden backend search" : ""}${usedLearned ? "; learned method reused, no search" : ""}` } };
        break;
      }
      case "system-volume": {
        const v = await systemVolume(task, platform);
        if (!v.ok) {
          result = { ok: false,
            message: say("I could not change or read the PC volume, so I am not claiming it done.",
              "PC ki awaz badal ya parh nahi saka, is liye done nahi keh raha."),
            verification: { verified: false, evidence: v.via } };
          break;
        }
        const verified = task.action === "mute" ? v.mutedAfter === true
          : task.action === "unmute" ? v.mutedAfter === false
          : task.action === "set" ? Math.abs(v.after - (task.percent ?? 50)) <= 1 && !v.mutedAfter
          : task.action === "up" ? (v.after > v.before || v.after >= 100) && !v.mutedAfter
          : (v.after < v.before || v.after <= 0);
        result = { ok: verified,
          message: verified
            ? say(task.action === "mute" ? `PC volume muted — verified (level ${v.after}%).`
                : task.action === "unmute" ? `PC volume unmuted — verified at ${v.after}%.`
                : `PC volume ${v.before}% → ${v.after}% — verified.`,
              task.action === "mute" ? `PC ki awaz mute kar di — check kar liya (level ${v.after}%).`
                : task.action === "unmute" ? `PC ki awaz on kar di — ${v.after}% par check kar liya.`
                : `PC ki awaz ${v.before}% se ${v.after}% kar di — check kar liya.`)
            : say(`Volume read ${v.before}% → ${v.after}% (muted ${v.mutedAfter}), so I am not claiming the change worked.`,
              `Awaz ${v.before}% se ${v.after}% parhi (mute ${v.mutedAfter}), is liye change done nahi keh raha.`),
          verification: { verified,
            evidence: `${v.via}; before=${v.before}% after=${v.after}% mutedBefore=${v.mutedBefore} mutedAfter=${v.mutedAfter}` } };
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
      case "hardware-info": {
        // Read-only readiness (TPM/Secure Boot/CPU/RAM/storage).
        // Fixed scripts only — search/user text never enters a
        // command. Admin-only reads fall back to standard-user
        // checks; unreadable items = honest partial with the
        // facts that did read, never a whole-task fail, and
        // noRetry so recovery does not spawn duplicate panels.
        if (platform === "win32") {
          const hw = await hardwareInfo(platform, home, deps.sysInfo);
          const read = Object.keys(hw.facts).length;
          if (!read) {
            result = { ok: false, noRetry: true,
              message: say("I could not read this PC's hardware at all, so I won't guess whether it is ready. Open the PC Health Check app for the official answer.",
                "Is PC ka hardware bilkul nahi parh saka, is liye tayyar hai ya nahi andazay se nahi bataunga. PC Health Check app se official jawab mil jayega."),
              verification: { verified: false, evidence: hw.via } };
            break;
          }
          const m = hardwareMessage(hw, urdu);
          result = { ok: !m.partial, partial: m.partial, noRetry: m.partial,
            message: m.message,
            verification: { verified: !m.partial,
              evidence: `${hw.via}; facts=${Object.keys(hw.facts).join(",")}; fails=${m.fails.length}; unknowns=${m.unknowns.join(", ") || "none"}` } };
        } else {
          const cpus = os.cpus();
          result = { ok: true, message: say(`This is not Windows, so TPM/Secure Boot do not apply here. System: ${os.type()} ${os.release()}, CPU: ${cpus[0] ? cpus[0].model.trim() : "?"}, RAM ${humanBytes(os.totalmem())}.`, `Ye Windows nahi hai, is liye TPM/Secure Boot yahan lagu nahi. System: ${os.type()} ${os.release()}, RAM ${humanBytes(os.totalmem())}.`), verification: { verified: true, evidence: "platform read from the system, Windows-only checks honestly skipped" } };
        }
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

      case "brightness": {
        if (sysInfo && sysInfo.diskBytes) { diskBytes = sysInfo.diskBytes; diskFree = sysInfo.diskFree ?? diskFree; }
  if (platform !== "win32") { result={ok:false,message:say("Brightness control is Windows-only in Kelik right now.","Brightness control abhi sirf Windows par hai."),verification:{verified:false,evidence:"non-Windows platform"}}; break; }
        const readScript="$b=(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentBrightness; if($null -eq $b){'BRIGHT none'}else{\"BRIGHT $b\"}";
        const beforeR=await psLines(readScript); const bm=/BRIGHT (\d+)/.exec(beforeR.stdout);
        if(!bm){result={ok:false,message:say("This display does not report brightness to Windows, so I cannot change it safely.","Ye display Windows ko brightness nahi batata, is liye safely change nahi kar sakta."),verification:{verified:false,evidence:"WmiMonitorBrightness unavailable"}};break;}
        const before=Number(bm[1]);
        const target=task.action==="get"?before:task.action==="set"?task.percent:task.action==="up"?Math.min(100,before+10):Math.max(0,before-10);
        if(task.action!=="get") await psLines(`(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1) | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{Timeout=1;Brightness=${target}} | Out-Null`);
        const afterR=await psLines(readScript); const am=/BRIGHT (\d+)/.exec(afterR.stdout); const after=am?Number(am[1]):null;
        const verified=after!==null && Math.abs(after-target)<=1;
        result={ok:verified,message:verified?say(`Screen brightness ${before}% → ${after}% — verified.`,`Screen ki roshni ${before}% se ${after}% kar di — check kar liya.`):say("Brightness did not change as expected, so I am not claiming it done.","Roshni expected tareeke se nahi badli, done nahi keh raha."),verification:{verified,evidence:`WMI brightness before=${before} target=${target} after=${after}`}};
        break;
      }
      case "screenshot": {
        const dir=path.join(home,"Pictures"); try{fs.mkdirSync(dir,{recursive:true});}catch{}
        const file=path.join(dir,`Kelik-Screenshot-${new Date().toISOString().replace(/[:.]/g,"-")}.png`);
        let ok=false, via="";
        if(platform==="win32"){
          const esc=file.replace(/'/g,"''");
          const r=await psLines(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $bmp.Save('${esc}',[System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose(); 'SHOT ok'`);
          ok=/SHOT ok/.test(r.stdout); via="PowerShell VirtualScreen capture";
        } else if(platform==="darwin"){ const r=await run("screencapture",["-x",file]); ok=r.ok; via="screencapture"; }
        else { const r=await run("import",["-window","root",file]); ok=r.ok; via="ImageMagick import"; }
        let size=0; try{size=fs.statSync(file).size;}catch{}
        const verified=ok&&size>0;
        result={ok:verified,message:verified?say(`Screenshot saved: ${file} (${humanBytes(size)}).`,`Screenshot save ho gaya: ${file} (${humanBytes(size)}).`):say("Screenshot could not be saved, so I am not claiming it done.","Screenshot save nahi hua, done nahi keh raha."),verification:{verified,evidence:`${via}; file=${file}; bytes=${size}`}};
        break;
      }
      case "settings-page": {
        if(platform!=="win32"){result={ok:false,message:say("Windows Settings pages are Windows-only.","Windows Settings sirf Windows par hai."),verification:{verified:false,evidence:"non-Windows"}};break;}
        const r=await run("cmd.exe",["/c","start","",task.uri]);
        result={ok:r.ok,message:r.ok?say(`Opened ${task.page} settings.`,`${task.page} settings khul gayi.`):say(`I could not open ${task.page} settings.`,`${task.page} settings nahi khul saki.`),verification:{verified:r.ok,evidence:`ms-settings URI launch ${task.uri}`}};
        break;
      }
      case "power-action":
      case "network-toggle":
        result={ok:false,handoff:task.op,message:say("Permission noted — this still needs the exact action confirmed in Kelik before it runs.","Ijazat note kar li — ye kaam exact action confirm hue baghair nahi chalega."),verification:{verified:false,evidence:"gated action not auto-executed"}};
        break;
      case "installed-apps": case "printers": case "bluetooth-devices": case "network-adapters": case "top-processes": case "recycle-bin": {
        if(platform!=="win32"){result={ok:false,message:say("That check is Windows-only in Kelik right now.","Ye check abhi sirf Windows par hai."),verification:{verified:false,evidence:"non-Windows"}};break;}
        const scripts={
          "installed-apps":"Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object DisplayName | Select-Object -ExpandProperty DisplayName -Unique | Select-Object -First 40",
          "printers":"Get-Printer | ForEach-Object { \"$($_.Name) [$($_.PrinterStatus)]\" }",
          "bluetooth-devices":"Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.FriendlyName) [$($_.Status)]\" } | Select-Object -First 30",
          "network-adapters":"Get-NetAdapter | ForEach-Object { \"$($_.Name) [$($_.Status)] $($_.LinkSpeed)\" }",
          "top-processes":"Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 8 | ForEach-Object { \"$($_.ProcessName) RAM $([math]::Round($_.WorkingSet64/1MB)) MB CPU $([math]::Round($_.CPU,1))s\" }",
          "recycle-bin":"$s=New-Object -ComObject Shell.Application; $bin=$s.Namespace(10); \"COUNT $($bin.Items().Count)\"",
        };
        const r=await psLines(scripts[task.op]);
        const lines=r.stdout.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,40);
        result=lines.length?{ok:true,message:lines.join("; "),verification:{verified:true,evidence:`${task.op} read from Windows; ${lines.length} line(s)`}}
          :{ok:false,message:say("Windows gave no result for that check.","Windows ne is check ka result nahi diya."),verification:{verified:false,evidence:`${task.op} empty output`}};
        break;
      }
      case "windows-version": {
        result={ok:true,message:`${os.type()} ${os.release()} (${os.arch()})`,verification:{verified:true,evidence:"os release read"}};
        break;
      }
      case "date-time": {
        const up=Math.floor(os.uptime()/60);
        result={ok:true,message:`${new Date().toLocaleString()} — PC on for ${Math.floor(up/60)}h ${up%60}m.`,verification:{verified:true,evidence:"system clock + uptime read"}};
        break;
      }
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

module.exports = { brightnessActionFrom, settingsPageFrom, classifyPcTask, runPcTask, commandLog, appNameFrom, humanBytes, terminalEvents, onTerminalEvent, largestFiles, fileLimitFrom, isGpuRequest, isWifiRequest, isIpRequest, isBatteryRequest, parseBatteryReport, batteryMessage, learnedHintOp, volumeActionFrom, parseDxdiagReport, gpuMessage, parseNetshInterfaces, wifiMessage, wantsOnlinePart, onlineQueryFor, crowdedText, isOldestFilesRequest, wantsArchiveAdvice, oldestFiles, oldestMessage, archiveAdviceFor, hardwareInfo, hardwareMessage, parseHardwareLines, HW_SCRIPTS, isUnusedAppsRequest, unusedMonthsFrom, parseUnusedAppsLines, classifyUnusedApps, unusedAppsMessage, UNUSED_APPS_SCRIPTS, isDuplicateFilesRequest, duplicateDeleteOrder, duplicateFiles, duplicateMessage, isStartupAppsRequest, startupAdviceFor, parseStartupLines, startupAppsMessage, STARTUP_APPS_SCRIPT, isDownloadsSpaceRequest, downloadsCategoryFor, downloadsSpace, downloadsSpaceMessage, parseFileOpRequest, executeFileOp, resolveUserPath, resolveSourcePath, containedInHome, buildZipBuffer, readZipBuffer, crc32, FILE_OP_ACTIONS, isDefenderRequest, isWindowsUpdateRequest, parseDefenderStatus, defenderStatusMessage, parseWindowsUpdateStatus, windowsUpdateStatusMessage, DEFENDER_STATUS_SCRIPT, DEFENDER_SCAN_SCRIPT, WINDOWS_UPDATE_STATUS_SCRIPT };
