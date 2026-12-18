"use strict";
/**
 * Real PC mouse/keyboard (Zain 2026-12-17 20:58): the task he
 * asked for is done with his PC mouse — visible eased glide,
 * real click/type on his screen, Skydive style. Internet
 * search/learning stays hidden in the backend (never the
 * Windows search bar, never a visible search); only the
 * learned step executes here, with the mouse or the terminal.
 *
 * Safety, in code: permission-gated by the caller (pc.mouse /
 * pc.keyboard are high-risk scopes), user takeover pauses
 * (cursor moved by the user mid-glide = abort + release),
 * Stop kills the running script immediately, password/OTP/
 * card text is never typed, guarded labels (pay/delete/send)
 * need the exact-action approval the harness already issued.
 * Open window/file is read first and reused — no duplicate
 * open, bring-to-front by titlebar click only, never resize.
 *
 * Round 2 (Claude critique): har click se pehle CODE element
 * ka naam/qism parhega (Windows UI Automation FromPoint, ya
 * caller ka diya hua element). Khatarnak ya na-pehchana
 * element = ijazat pehle; model faisla nahi karega. Enter,
 * shortcuts aur terminal commands bhi usi gate se (keyGate /
 * commandGate yahan local copy, canonical workflow.cjs mein).
 * Ijazat andhi nahi: approval card par recipient/text/amount/
 * file/element dikhega, kuch badle to dobara poochho.
 * Zain faisla 2026-12-17 21:10 PKT: sirf parhne wali
 * (read-only) terminal command baghair ijazat, baqi har
 * command par ijazat (sakht allow-list); OK/Yes/Continue/
 * icon-only naam se
 * harmless kabhi nahi, dialog/page text code parhega; click
 * se theek pehle recheck wahi element wahi jagah (popup race
 * par click abort). Voice approval canonical workflow mein.
 */
const { execFile: defaultExecFile } = require("node:child_process");

const SECRET_RE = /\b(password|passwd|otp|one[- ]time code|verification code|card number|cvv|pin code|secret key|api key)\b/i;
const GUARDED_LABEL_RE = /\b(pay|payment|buy|checkout|delete|remove|send|post|publish|submit|confirm order|transfer|overwrite|replace|move|rename|apply settings|save changes|discard)\b/i;
const RECOGNIZED_CONTROL_TYPES = new Set(["button", "link", "hyperlink",
  "textbox", "edit", "combobox", "checkbox", "radiobutton", "tab",
  "tabitem", "menuitem", "listitem", "treeitem", "titlebar", "window",
  "document", "text", "image", "slider", "scrollbar", "toolbar",
  "statusbar", "group", "pane", "splitbutton", "togglebutton"]);

/** Element gate (local copy; canonical in workflow.cjs):
 *  naam/qism code parhega, khatarnak ya na-pehchana = ijazat. */
const GENERIC_CONFIRM_RE = /^(ok|okay|yes|continue|allow|confirm|proceed|accept|haan|ji)$/i;
const BENIGN_DIALOG_RE = /\b(download complete|download finished|saved successfully|file saved|copy complete|copied|update complete|installation complete|done successfully|task complete|export complete)\b/i;
const DANGEROUS_CONTEXT_RE = /\b(delete|remove|erase|permanently|pay|payment|buy|checkout|send|post|publish|submit|upload|download|install|overwrite|replace|move|rename|transfer|settings|discard|format|mita|hatao|bhejo)\b/i;
function elementGate(element = {}) {
  const name = String(element.name || element.label || "").trim();
  const type = String(element.controlType || element.type || element.role || "")
    .toLowerCase().replace(/controltype\./, "").replace(/[\s_-]/g, "");
  const contextText = String(element.dialogText || element.pageText
    || element.contextText || element.windowName || "").trim();
  const base = { name, type, contextText };
  if (element.iconOnly === true || (!name && element.iconOnly !== false && type))
    return { required: true, category: "icon-only-element", ...base,
      reason: "Icon-only button with no name — never harmless by name, permission first." };
  if (!name || !type || element.recognized === false
      || !RECOGNIZED_CONTROL_TYPES.has(type))
    return { required: true, category: "unrecognized-element", ...base,
      reason: "The element was not identified — no click without permission." };
  if (GUARDED_LABEL_RE.test(name))
    return { required: true, category: "dangerous-element", ...base,
      reason: `Element "${name}" (${type}) khatarnak hai — exact ijazat pehle.` };
  if (GENERIC_CONFIRM_RE.test(name)) {
    if (contextText && BENIGN_DIALOG_RE.test(contextText)
        && !/\b(delete|erase|pay|payment|send|submit|overwrite|format|permanently)\b/i.test(contextText))
      return { required: false, category: "ordinary", ...base,
        reason: `"${name}" was judged by the dialog text, not the name: "${contextText.slice(0, 80)}" — benign.` };
    if (contextText && DANGEROUS_CONTEXT_RE.test(contextText))
      return { required: true, category: "dangerous-dialog", ...base,
        reason: `"${name}" but the dialog text is dangerous ("${contextText.slice(0, 80)}") — permission first.` };
    if (contextText && BENIGN_DIALOG_RE.test(contextText))
      return { required: false, category: "ordinary", ...base,
        reason: `"${name}" was judged by the dialog text, not the name — benign.` };
    return { required: true, category: "generic-confirm", ...base,
      reason: `"${name}" is not harmless by name and not clear from the dialog text — permission first.` };
  }
  if (element.inDialog && contextText && DANGEROUS_CONTEXT_RE.test(contextText))
    return { required: true, category: "dangerous-dialog", ...base,
      reason: "The dialog text is dangerous — permission first for this dialog's button." };
  return { required: false, category: "ordinary", ...base };
}
/** Click se theek pehle recheck (local copy, canonical workflow). */
function justBeforeClickRecheck(before = {}, after = {}, { tolerancePx = 4 } = {}) {
  const norm = (raw) => { const e = raw || {}; return { name: String(e.name || e.label || "").trim().toLowerCase(),
    type: String(e.controlType || e.type || e.role || "").toLowerCase()
      .replace(/controltype\./, "").replace(/[\s_-]/g, ""),
    contextText: String(e.dialogText || e.pageText || e.contextText || e.windowName || "").trim(),
    cx: e.center ? e.center.x : (e.x != null ? e.x : (e.bounds ? e.bounds.x + (e.bounds.w || e.bounds.width || 0) / 2 : null)),
    cy: e.center ? e.center.y : (e.y != null ? e.y : (e.bounds ? e.bounds.y + (e.bounds.h || e.bounds.height || 0) / 2 : null)) }; };
  const b = norm(before), a = norm(after);
  const fail = (reason) => ({ ok: false, action: "abort-click-reread", reason,
    rule: "stop the click, read the screen again, new gate; old permission does not cover this element" });
  if (!a.name || !a.type) return fail("The element was not identified before the click (a popup?) — no click will happen.");
  if (!(a.name === b.name || (b.name && (a.name.includes(b.name) || b.name.includes(a.name)))))
    return fail(`Element badal gaya: "${b.name}" ki jagah "${a.name}" (popup-before-click) — ghalat click roka.`);
  if (b.type && a.type !== b.type) return fail(`Qism badal gayi: ${b.type} -> ${a.type} — click roka.`);
  if (b.contextText && a.contextText && a.contextText !== b.contextText)
    return fail("Dialog/page text badal gaya — click roka, dobara parho.");
  if (b.cx != null && a.cx != null
      && (Math.abs(a.cx - b.cx) > tolerancePx || Math.abs(a.cy - b.cy) > tolerancePx))
    return fail("Element jagah se hil gaya — click roka.");
  return { ok: true, action: "click", reason: "Wahi element, wahi jagah." };
}
/** Terminal command bhi usi gate se: del likh kar bypass nahi.
 *  Zain faisla (2026-12-17 21:10 PKT): sirf parhne wali
 *  (read-only) command baghair ijazat chalegi; baqi har
 *  terminal command par exact ijazat pehle. Read-only
 *  allow-list SAKHT hai: ipconfig (/all, /displaydns),
 *  netsh wlan show, dxdiag /t, dir/ls, whoami/hostname/
 *  systeminfo/tasklist/ver/vol, Get-* read-only cmdlets
 *  (disk/Wi-Fi/GPU sawal: Get-PSDrive, Get-Volume,
 *  Get-NetAdapter, Get-CimInstance Win32_VideoController),
 *  fsutil volume diskfree, wmic ... get, ping/nslookup,
 *  git status/log/diff, type/cat. Shell chaining, redirect,
 *  substitution (; & | > < ` $( ${ ^ { }) ho, badalne wala
 *  lafz/flag ho (del, Remove-Item, Set-*, ipconfig /release,
 *  netsh ... set, key=clear, -OutFile, Get-Credential), ya
 *  command pehchani na jaye — to ijazat pehle, hamesha. */
const SHELL_META_RE = /[;&|<>`^{}\r\n()$"'@]|\$\(|\$\{|%[a-z_][a-z0-9_]*%/i;
const MUTATING_COMMAND_RE = /(?:^|\s)(del|erase|rm|rmdir|rd|remove-item|move|mv|move-item|ren|rename|rename-item|format|diskpart|shutdown|restart-computer|stop-computer|install|msiexec|winget|choco|curl|wget|invoke-webrequest|invoke-expression|iex|send-mailmessage|set-[a-z]+|new-item|copy|cp|copy-item|out-file|tee-object|add-content|set-content|clear-content|start-process|stop-process|taskkill|get-credential|reg\s+(add|delete)|sc\s+(config|create|delete|start|stop)|net\s+(user|start|stop)|netsh\s+.*\b(set|add|delete|reset)\b|ipconfig\s+\/(release|renew|flushdns|registerdns|setclassid)|powercfg\s+\/(change|setactive|hibernate)|--output|-outfile|-credential|key\s*=\s*clear)\b/i;
const READONLY_COMMAND_RES = [
  /^ipconfig(\s+\/(all|displaydns))?$/i,
  /^netsh\s+wlan\s+show\s+(interfaces|networks|drivers|capabilities)(\s+[\w=.:-]+)*$/i,
  /^netsh\s+interface\s+show\s+interface$/i,
  // dxdiag /t writes a report: bare .txt name only, no path.
  /^dxdiag\s+\/t\s+[\w][\w.-]*\.txt$/i,
  // No switches/recursion/wildcards: one plain path at most.
  /^(dir|ls)(\s+(-[la]{1,2}\s+)?[\w.:\\/-]+)?$/i,
  /^(pwd|whoami|hostname|systeminfo|ver)$/i,
  /^tasklist(\s+\/nh)?$/i,
  /^vol(\s+[a-z]:)?$/i,
  // Named read-only cmdlets only. Any-Get-* allowed
  // Get-Content/Get-Clipboard/Get-ChildItem -Recurse etc.
  /^get-(date|psdrive|volume|netadapter|computerinfo|physicaldisk|dnsclientserveraddress|netipconfiguration|tpm)$/i,
  /^get-ciminstance\s+(-classname\s+)?win32_(videocontroller|operatingsystem|processor|bios|computersystem|physicalmemory|diskdrive|baseboard)$/i,
  /^fsutil\s+volume\s+diskfree(\s+[a-z]:\\)?$/i,
  /^ping(\s+-[nc]\s+\d{1,2})?\s+[\w.-]+$/i,
  /^nslookup\s+[\w.-]+(\s+[\w.-]+)?$/i,
  /^git\s+status(\s+(-s|-b|--short|--porcelain|--branch))*$/i,
  /^git\s+log(\s+(--oneline|--stat|-n\s+\d{1,3}|-\d{1,3}))*$/i,
  /^git\s+diff(\s+(--stat|--name-only|--cached|--staged))*$/i,
  // No type/cat (arbitrary file read), no wmic (command lines).
  /^echo(\s+[\w.,:!?\\/-]+)*$/i,
];
function isReadOnlyCommand(command = "") {
  const cmd = String(command).trim().replace(/\s+/g, " ");
  if (!cmd || SHELL_META_RE.test(cmd) || MUTATING_COMMAND_RE.test(cmd))
    return false;
  return READONLY_COMMAND_RES.some((re) => re.test(cmd));
}
function commandGate(command = "") {
  const cmd = String(command).trim();
  if (!cmd) return { required: true, category: "unrecognized-command",
    reason: "Empty command — nothing will run." };
  if (isReadOnlyCommand(cmd))
    return { required: false, category: "read-only-command", command: cmd,
      readOnly: true,
      reason: "Read-only command — runs without permission." };
  if (MUTATING_COMMAND_RE.test(cmd) || SHELL_META_RE.test(cmd))
    return { required: true, category: "dangerous-command", command: cmd,
      reason: "This command can change files/settings or uses shell chaining — exact permission first, no bypass." };
  return { required: true, category: "terminal-command", command: cmd,
    reason: "The command is not on the read-only allow-list — permission first, shown on the card." };
}
function keyGate(key = "", context = {}) {
  const k = String(key).trim().toLowerCase().replace(/\s+/g, "");
  if (k === "enter" || k === "return") {
    const ctx = String(context.kind || "").toLowerCase();
    if (["terminal", "terminal-readonly", "powershell", "cmd"].includes(ctx)) {
      if (context.command) return { ...commandGate(context.command), key: k };
      return { required: true, category: "terminal-command", key: k,
        reason: "Enter runs a command in the terminal and the command is unknown — permission first." };
    }
    if (["search", "address-bar", "editor", "text-editor"].includes(ctx))
      return { required: false, category: "ordinary", key: k };
    return { required: true, key: k,
      category: ["form", "message", "compose", "chat-send", "submit"].includes(ctx)
        ? "submit" : "unrecognized-enter",
      reason: "Enter here could submit/send, or the context is unknown — permission first." };
  }
  const dangerous = { delete: "delete", "shift+delete": "delete",
    "ctrl+x": "move", "ctrl+s": "overwrite", "ctrl+enter": "send",
    "alt+f4": "close-unsaved", "ctrl+w": "close-unsaved", f2: "rename" };
  if (dangerous[k]) return { required: true, category: dangerous[k], key: k,
    reason: `Shortcut ${k} guarded hai — ijazat pehle.` };
  if (["tab", "escape", "esc", "arrowup", "arrowdown", "arrowleft",
    "arrowright", "home", "end", "ctrl+c", "ctrl+a", "ctrl+f", "ctrl+z"].includes(k))
    return { required: false, category: "ordinary", key: k };
  if (/^(ctrl|alt|win|meta)\+/.test(k))
    return { required: true, category: "unrecognized-shortcut", key: k,
      reason: `Shortcut ${k} was not recognised — permission first.` };
  return { required: false, category: "ordinary", key: k };
}

function psEncoded(script) {
  return Buffer.from(String(script), "utf16le").toString("base64");
}
const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** Per-task Stop: AbortSignal, or host isStopped(clientTaskId)
 *  polled while a script runs — Stop kills only this task. */
function depsStopped(deps) {
  if (!deps) return false;
  if (deps.signal && deps.signal.aborted) return true;
  if (deps.task && typeof deps.task.cancelled === "function") {
    try { if (deps.task.cancelled()) return true; } catch {}
  }
  const s = deps.isStopped;
  if (s === true) return true;
  if (typeof s === "function") {
    try { return Boolean(s(deps.clientTaskId)); } catch { return false; }
  }
  return false;
}

/** Run PowerShell; Stop (AbortSignal/isStopped) kills it at once. */
function runPs(deps, script, timeout = 20000) {
  const execFile = (deps && deps.execFile) || defaultExecFile;
  const signal = deps && deps.signal;
  return new Promise((resolve) => {
    if (depsStopped(deps))
      return resolve({ ok: false, stopped: true, stdout: "", stderr: "", error: "stopped" });
    let child = null;
    let settled = false;
    let poll = null;
    const done = (r) => { if (!settled) { settled = true;
      if (poll) clearInterval(poll); resolve(r); } };
    const onAbort = () => {
      try { if (child && child.kill) child.kill(); } catch {}
      done({ ok: false, stopped: true, stdout: "", stderr: "", error: "stopped" });
    };
    if (signal && signal.addEventListener) signal.addEventListener("abort", onAbort, { once: true });
    if (deps && (typeof deps.isStopped === "function"
        || (deps.task && typeof deps.task.cancelled === "function")))
      poll = setInterval(() => { if (depsStopped(deps)) onAbort(); }, 100);
    try {
      child = execFile("powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", psEncoded(script)],
        { timeout, windowsHide: true },
        (error, stdout, stderr) => {
          if (signal && signal.removeEventListener) signal.removeEventListener("abort", onAbort);
          done({ ok: !error, stdout: String(stdout || ""), stderr: String(stderr || ""),
            error: error ? String(error.message || error) : "" });
        });
    } catch (e) {
      done({ ok: false, stdout: "", stderr: "", error: String((e && e.message) || e) });
    }
  });
}

const MOUSE_TYPE = "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class KelikMouse { [DllImport(\"user32.dll\")] public static extern void mouse_event(uint flags, int dx, int dy, uint data, IntPtr extra); [DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x, int y); [DllImport(\"user32.dll\")] public static extern bool GetCursorPos(out KelikPoint p); [DllImport(\"user32.dll\")] public static extern int GetSystemMetrics(int n); [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint procId); } [StructLayout(LayoutKind.Sequential)] public struct KelikPoint { public int X; public int Y; }'";

/**
 * Eased glide with takeover check: before every step the real
 * cursor must still be where Kelik last put it. If the user
 * grabbed the mouse, abort, release every button, report
 * KELIK_USER_TAKEOVER — Kelik never fights the user.
 */
function glideFunction() {
  return [
    "function Release-KelikButtons { [KelikMouse]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero); [KelikMouse]::mouse_event(0x0010,0,0,0,[IntPtr]::Zero) }",
    "function Move-KelikMouse([int]$tx,[int]$ty) { $p = New-Object KelikPoint; [KelikMouse]::GetCursorPos([ref]$p) | Out-Null; $sx = $p.X; $sy = $p.Y; $ex = $sx; $ey = $sy; $steps = 45; for ($i = 1; $i -le $steps; $i++) { $c = New-Object KelikPoint; [KelikMouse]::GetCursorPos([ref]$c) | Out-Null; if ([Math]::Abs($c.X - $ex) -gt 10 -or [Math]::Abs($c.Y - $ey) -gt 10) { Release-KelikButtons; Write-Output 'KELIK_USER_TAKEOVER'; exit 3 }; $k = $i / $steps; $e = 1 - [Math]::Pow(1 - $k, 3); $ex = [int]($sx + ($tx - $sx) * $e); $ey = [int]($sy + ($ty - $sy) * $e); [KelikMouse]::SetCursorPos($ex, $ey) | Out-Null; Start-Sleep -Milliseconds 24 } }",
    "function Click-KelikMouse([bool]$right,[int]$times) { $d = if ($right) { 0x0008 } else { 0x0002 }; $u = if ($right) { 0x0010 } else { 0x0004 }; for ($n = 0; $n -lt $times; $n++) { [KelikMouse]::mouse_event($d,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 70; [KelikMouse]::mouse_event($u,0,0,0,[IntPtr]::Zero); if ($n -lt $times - 1) { Start-Sleep -Milliseconds 110 } } }",
  ].join("; ");
}

function mouseScript(lines) {
  return [MOUSE_TYPE, glideFunction(), ...lines].join("; ");
}

/** Glide to a point (or screen fraction) and act there. */
function glideScript({ x, y, fx, fy, click = 0, right = false, dragTo = null, scroll = 0 } = {}) {
  const tx = fx != null ? `([int]([KelikMouse]::GetSystemMetrics(0) * ${Number(fx)}))` : String(Math.round(x || 0));
  const ty = fy != null ? `([int]([KelikMouse]::GetSystemMetrics(1) * ${Number(fy)}))` : String(Math.round(y || 0));
  const lines = [];
  if (dragTo) lines.push("[KelikMouse]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 120");
  if (fx != null || x != null) lines.push(`Move-KelikMouse ${tx} ${ty}`);
  if (dragTo) lines.push("Start-Sleep -Milliseconds 120; Release-KelikButtons");
  if (scroll) {
    const data = scroll > 0 ? "4294967176" : "120";
    for (let i = 0; i < 3; i++)
      lines.push(`[KelikMouse]::mouse_event(0x0800,0,0,${data},[IntPtr]::Zero); Start-Sleep -Milliseconds 90`);
  }
  if (click) lines.push(`Start-Sleep -Milliseconds 120; Click-KelikMouse ${right ? "$true" : "$false"} ${click}`);
  lines.push("Write-Output 'KELIK_MOUSE_DONE'");
  return mouseScript(lines);
}

function testMouseScript() {
  return mouseScript([
    "$start = New-Object KelikPoint; [KelikMouse]::GetCursorPos([ref]$start) | Out-Null",
    "Move-KelikMouse ([int]([KelikMouse]::GetSystemMetrics(0) * 0.5)) ([int]([KelikMouse]::GetSystemMetrics(1) * 0.5))",
    "Start-Sleep -Milliseconds 500",
    "Move-KelikMouse ([int]([KelikMouse]::GetSystemMetrics(0) * 0.85)) ([int]([KelikMouse]::GetSystemMetrics(1) * 0.5))",
    "Start-Sleep -Milliseconds 400",
    "Move-KelikMouse $start.X $start.Y",
    "Write-Output 'KELIK_MOUSE_DONE'",
  ]);
}

/** UIA: read open top-level windows first (reuse, never duplicate). */
function findWindowScript(names) {
  const list = (names || []).map(psQuote).join(",");
  return [
    "Add-Type -AssemblyName UIAutomationClient; Add-Type -AssemblyName UIAutomationTypes",
    `$names = @(${list})`,
    "$root = [System.Windows.Automation.AutomationElement]::RootElement",
    "$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)",
    "foreach ($w in $wins) { $n = $w.Current.Name; if (-not $n) { continue }; foreach ($want in $names) { if ($n.ToLower().Contains($want.ToLower())) { $r = $w.Current.BoundingRectangle; if ($r.Width -gt 0 -and $r.Height -gt 0) { Write-Output ('KELIK_WINDOW|' + $n + '|' + [int]$r.X + '|' + [int]$r.Y + '|' + [int]$r.Width + '|' + [int]$r.Height); exit 0 } } } }",
    "Write-Output 'KELIK_WINDOW_NONE'",
  ].join("; ");
}
function listWindowsScript() {
  return [
    "Add-Type -AssemblyName UIAutomationClient; Add-Type -AssemblyName UIAutomationTypes",
    "$root = [System.Windows.Automation.AutomationElement]::RootElement",
    "$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)",
    "foreach ($w in $wins) { $n = $w.Current.Name; if ($n) { $r = $w.Current.BoundingRectangle; Write-Output ('KELIK_WINDOW|' + $n + '|' + [int]$r.X + '|' + [int]$r.Y + '|' + [int]$r.Width + '|' + [int]$r.Height) } }",
  ].join("; ");
}
function foregroundScript() {
  return mouseScript([
    "$h = [KelikMouse]::GetForegroundWindow(); $sb = New-Object System.Text.StringBuilder 512; [KelikMouse]::GetWindowText($h, $sb, 512) | Out-Null; Write-Output ('KELIK_FOREGROUND|' + $sb.ToString()); $procId = [uint32]0; [KelikMouse]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null; $procName = ''; try { $procName = (Get-Process -Id $procId -ErrorAction Stop).ProcessName } catch {}; Write-Output ('KELIK_FOREGROUND_PROCESS|' + $procName)",
  ]);
}
/** UIA: taskbar button / desktop icon by name — mouse opens it. */
function findIconScript(names) {
  const list = (names || []).map(psQuote).join(",");
  return [
    "Add-Type -AssemblyName UIAutomationClient; Add-Type -AssemblyName UIAutomationTypes",
    `$names = @(${list})`,
    "$root = [System.Windows.Automation.AutomationElement]::RootElement",
    "$hosts = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)",
    "foreach ($hostEl in $hosts) { $cls = $hostEl.Current.ClassName; $src = if ($cls -eq 'Shell_TrayWnd') { 'taskbar' } elseif ($cls -eq 'Progman' -or $cls -eq 'WorkerW') { 'desktop' } else { $null }; if (-not $src) { continue }; $els = $hostEl.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition); foreach ($el in $els) { $n = $el.Current.Name; if (-not $n) { continue }; foreach ($want in $names) { if ($n.ToLower().Contains($want.ToLower())) { $r = $el.Current.BoundingRectangle; if ($r.Width -gt 0 -and $r.Width -lt 400 -and $r.Height -gt 0 -and $r.Height -lt 200) { Write-Output ('KELIK_ICON|' + $src + '|' + $n + '|' + [int]($r.X + $r.Width / 2) + '|' + [int]($r.Y + $r.Height / 2)); exit 0 } } } } }",
    "Write-Output 'KELIK_ICON_NONE'",
  ].join("; ");
}

/** UIA: click se pehle us point ka element naam/qism parho.
 *  Code faisla karega khatarnak hai ya nahi, model nahi. */
function elementAtPointScript(x, y) {
  return [
    "Add-Type -AssemblyName UIAutomationClient; Add-Type -AssemblyName UIAutomationTypes",
    `$pt = New-Object System.Windows.Point(${Math.round(x)}, ${Math.round(y)})`,
    "$el = [System.Windows.Automation.AutomationElement]::FromPoint($pt)",
    "if ($el) { $n = $el.Current.Name; $t = $el.Current.ControlType.ProgrammaticName; $c = $el.Current.ClassName; $r = $el.Current.BoundingRectangle; $w = $el; $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker; for ($i = 0; $i -lt 12; $i++) { $par = $walker.GetParent($w); if (-not $par) { break }; $w = $par; if ($w.Current.ControlType.ProgrammaticName -eq 'ControlType.Window') { break } }; $dlg = ($w.Current.Name -replace '[|\r\n]', ' '); Write-Output ('KELIK_ELEMENT|' + $n + '|' + $t + '|' + $c + '|' + [int]$r.X + '|' + [int]$r.Y + '|' + [int]$r.Width + '|' + [int]$r.Height + '|' + $dlg) } else { Write-Output 'KELIK_ELEMENT_NONE' }",
  ].join("; ");
}
function parseElement(stdout) {
  const line = String(stdout || "").split(/\r?\n/)
    .find((l) => l.startsWith("KELIK_ELEMENT|"));
  if (!line) return null;
  const p = line.split("|");
  const bounds = p.length > 7 ? { x: +p[4] || 0, y: +p[5] || 0,
    w: +p[6] || 0, h: +p[7] || 0 } : null;
  return { name: p[1] || "", controlType: (p[2] || "").replace(/^ControlType\./, ""),
    className: p[3] || "", source: "uia", bounds,
    center: bounds ? { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 } : null,
    dialogText: p[8] || "", windowName: p[8] || "",
    iconOnly: !(p[1] || "").trim() };
}

function parseWindows(stdout) {
  return String(stdout || "").split(/\r?\n/)
    .filter((l) => l.startsWith("KELIK_WINDOW|"))
    .map((l) => { const p = l.split("|");
      return { title: p[1] || "", x: +p[2] || 0, y: +p[3] || 0, w: +p[4] || 0, h: +p[5] || 0 }; })
    .filter((w) => w.title);
}
function parseIcon(stdout) {
  const line = String(stdout || "").split(/\r?\n/).find((l) => l.startsWith("KELIK_ICON|"));
  if (!line) return null;
  const p = line.split("|");
  return { source: p[1], name: p[2] || "", x: +p[3] || 0, y: +p[4] || 0 };
}
function parseForeground(stdout) {
  const line = String(stdout || "").split(/\r?\n/).find((l) => l.startsWith("KELIK_FOREGROUND|"));
  return line ? line.slice("KELIK_FOREGROUND|".length).trim() : "";
}
function parseForegroundProcess(stdout) {
  const line = String(stdout || "").split(/\r?\n/)
    .find((l) => l.startsWith("KELIK_FOREGROUND_PROCESS|"));
  return line ? line.slice("KELIK_FOREGROUND_PROCESS|".length).trim() : "";
}


/** UIA: read the foreground window's editable text (focused
 *  element + Edit/Document descendants, Value/Text patterns).
 *  Base64 out so pipes/newlines in the text survive. Used to
 *  verify typed text really landed before claiming done. */
function windowTextScript() {
  return [
    "Add-Type -AssemblyName UIAutomationClient; Add-Type -AssemblyName UIAutomationTypes",
    "$texts = New-Object System.Collections.Generic.List[string]",
    "$add = { param($el) if (-not $el) { return }; try { $vp = $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern); if ($vp -and $vp.Current.Value) { $texts.Add([string]$vp.Current.Value) } } catch {}; try { $tp = $el.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern); if ($tp) { $v = $tp.DocumentRange.GetText(8000); if ($v) { $texts.Add([string]$v) } } } catch {} }",
    "try { & $add ([System.Windows.Automation.AutomationElement]::FocusedElement) } catch {}",
    "$root = [System.Windows.Automation.AutomationElement]::RootElement",
    "$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)",
    "foreach ($w in $wins) { try { if (-not $w.Current.HasKeyboardFocus -and $texts.Count -gt 0) { continue } } catch {}; $els = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition); foreach ($el in $els) { $ct = $el.Current.ControlType.ProgrammaticName; if ($ct -eq 'ControlType.Edit' -or $ct -eq 'ControlType.Document') { & $add $el } }; if ($texts.Count -gt 0) { break } }",
    "$joined = ($texts -join \"`n\")",
    "$b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($joined))",
    "Write-Output ('KELIK_WINDOW_TEXT|' + $b64)",
  ].join("; ");
}
function parseWindowText(stdout) {
  const line = String(stdout || "").split(/\r?\n/)
    .find((l) => l.startsWith("KELIK_WINDOW_TEXT|"));
  if (!line) return null;
  try {
    return Buffer.from(line.slice("KELIK_WINDOW_TEXT|".length).trim(), "base64")
      .toString("utf8");
  } catch { return null; }
}
async function readForegroundText(deps) {
  const r = await runPs(deps, windowTextScript());
  if (r.stopped) return null;
  return parseWindowText(r.stdout);
}

/** Unsaved changes: title marker or a save dialog on screen. */
function unsavedFromTitle(title) {
  const t = String(title || "");
  return /(\*\s*$|•\s*$|\(unsaved\)|unsaved changes|do you want to save|save changes)/i.test(t);
}
function findOpenWindow(windows, names) {
  const wants = (names || []).map((n) => String(n).toLowerCase()).filter(Boolean);
  return (windows || []).find((w) =>
    wants.some((want) => w.title.toLowerCase().includes(want))) || null;
}

const wait = (ms, signalOrDeps) => new Promise((resolve) => {
  if (!ms) return resolve();
  const deps = signalOrDeps && typeof signalOrDeps === "object"
    && ("isStopped" in signalOrDeps || "clientTaskId" in signalOrDeps
      || "task" in signalOrDeps) ? signalOrDeps : null;
  const signal = deps ? deps.signal : signalOrDeps;
  let poll = null;
  const finish = () => { clearTimeout(t); if (poll) clearInterval(poll); resolve(); };
  const t = setTimeout(finish, ms);
  if (signal && signal.addEventListener)
    signal.addEventListener("abort", finish, { once: true });
  if (deps) poll = setInterval(() => { if (depsStopped(deps)) finish(); }, 100);
});

function takeoverResult(urdu) {
  return { ok: false, takeover: true, paused: true,
    message: urdu
      ? "You took the mouse, so I stopped there. When you say so, I will read the screen again and continue from there."
      : "You took the mouse, so I paused right there. Say the word and I'll re-read the screen and continue from that step.",
    verification: { verified: false, evidence: "user takeover detected mid-glide; buttons released, nothing clicked after" } };
}
function stoppedResult() {
  return { ok: false, stopped: true, cancelled: true,
    message: "Stopped — the mouse stopped there, nothing more was done.",
    verification: { verified: false, evidence: "Stop killed the mouse script immediately" } };
}

async function runMouse(deps, script, timeout) {
  const r = await runPs(deps, script, timeout);
  if (r.stopped) return { ...r, result: stoppedResult() };
  if (/KELIK_USER_TAKEOVER/.test(r.stdout))
    return { ...r, result: takeoverResult(deps && deps.urdu) };
  return r;
}

/** Glide + click a point. Click se pehle CODE element ka
 *  naam/qism parhega (diya hua element, warna UIA FromPoint
 *  usi point par). Khatarnak ya na-pehchana element = exact
 *  ijazat pehle. Approval card par element dikhega; manzoori
 *  ke baad element badle to dobara poochho (deps.approvedCard
 *  workflow approvalStillValid se check hota hai apply par). */
async function glideAndClick(deps, { x, y, fx, fy, click = 1, right = false, label = "", element = null } = {}) {
  const probeAt = async () => {
    if (deps && typeof deps.probeElement === "function")
      return deps.probeElement(x, y);
    const probe = await runPs(deps, elementAtPointScript(x, y));
    if (probe.stopped) return { stopped: true };
    return parseElement(probe.stdout);
  };
  let el = element || (label ? { name: label, controlType: "Button", source: "caller" } : null);
  if (!el && x != null && y != null && deps && deps.readElement !== false) {
    el = await probeAt();
    if (el && el.stopped) return stoppedResult();
  }
  const gate = elementGate(el || {});
  if (gate.required && !(deps && deps.approved))
    return { ok: false, needsPermission: true, askUser: true, gate,
      approvalCard: { elementName: gate.name || label || "(na-pehchana element)",
        elementType: gate.type || "unknown", dialogText: gate.contextText || "" },
      message: gate.category === "dangerous-element" || gate.category === "dangerous-dialog"
        ? `"${gate.name}" (${gate.type}) par click karne se pehle tumhari ijazat chahiye — ye sirf isi ek click ke liye hogi.`
        : "The element at this spot was not identified, so I need your permission before clicking. I will not click blind.",
      verification: { verified: false,
        evidence: `element gate blocked click: ${gate.category} name="${gate.name}" type="${gate.type}" dialog="${gate.contextText || ""}"` } };
  // Glide pehle baghair click, phir click se THEEK pehle recheck:
  // wahi element wahi jagah hai ya popup a gaya. Badla ho to
  // click abort — ijazat mili hui ho tab bhi.
  const glide = await runMouse(deps, glideScript({ x, y, fx, fy, click: 0, right }));
  if (glide.result) return glide.result;
  if (!(glide.ok && /KELIK_MOUSE_DONE/.test(glide.stdout)))
    return { ok: false, message: "The mouse did not move, nothing was clicked.",
      verification: { verified: false, evidence: (glide.stderr || glide.error || "mouse script failed").slice(0, 160) } };
  if (click && x != null && y != null && deps && deps.readElement !== false) {
    const after = await probeAt();
    if (after && after.stopped) return stoppedResult();
    const recheck = justBeforeClickRecheck(
      { ...(el || {}), x, y }, { ...(after || {}), x: after && after.center ? after.center.x : x,
        y: after && after.center ? after.center.y : y });
    if (!recheck.ok)
      return { ok: false, abortedBeforeClick: true, recheck,
        message: "The screen changed before the click, so I stopped it — no wrong-button click. I will read the screen again and tell you.",
        verification: { verified: false, evidence: `just-before-click recheck aborted: ${recheck.reason}` } };
    const afterGate = elementGate(after || {});
    if (afterGate.required && !(deps && deps.approved))
      return { ok: false, needsPermission: true, askUser: true, gate: afterGate,
        approvalCard: { elementName: afterGate.name || "(na-pehchana element)",
          elementType: afterGate.type || "unknown", dialogText: afterGate.contextText || "" },
        message: "The element that appeared before the click needs permission — the click was stopped.",
        verification: { verified: false, evidence: `recheck element gate: ${afterGate.category}` } };
  }
  if (!click) return { ok: true, verification: { verified: true,
    evidence: "real PC mouse glided (eased, visible), no click asked" } };
  const r = await runMouse(deps, glideScript({ click, right }));
  if (r.result) return r.result;
  return r.ok && /KELIK_MOUSE_DONE/.test(r.stdout)
    ? { ok: true, verification: { verified: true, evidence: "real PC mouse glided, just-before-click recheck same element same place, clicked" } }
    : { ok: false, message: "The mouse did not move, nothing was clicked.",
        verification: { verified: false, evidence: (r.stderr || r.error || "mouse script failed").slice(0, 160) } };
}

/**
 * Bring an open window to front with the mouse: titlebar click
 * only. Never SetWindowPos/ShowWindow/maximize — size and
 * place stay exactly as the user left them.
 */
async function focusWindow(deps, win) {
  const x = Math.round(win.x + win.w / 2);
  const y = Math.round(win.y + 14);
  const clicked = await glideAndClick(deps, { x, y, click: 1,
    element: { name: win.title, controlType: "TitleBar", source: "uia-window" } });
  if (!clicked.ok) return clicked;
  const fg = await runPs(deps, foregroundScript());
  const title = parseForeground(fg.stdout);
  const verified = Boolean(title) && (title.toLowerCase().includes(win.title.toLowerCase().slice(0, 24))
    || win.title.toLowerCase().includes(title.toLowerCase().slice(0, 24)));
  return { ok: true, foregroundTitle: title,
    verification: { verified, evidence: verified
      ? `foreground window title "${title}" after titlebar click; window not resized`
      : `titlebar clicked; foreground title read as "${title || "unknown"}"` } };
}

/** Foreground title really is the target app — and never
 *  Kelik itself (Zain PC 3.20.76: poem typed into Kelik's
 *  composer because Kelik was the foreground window). */
function foregroundMatchesApp(title, names, processName) {
  const t = String(title || "").trim().toLowerCase();
  const proc = String(processName || "").trim().toLowerCase()
    .replace(/\.exe$/, "").replace(/\s+/g, "");
  const wants = (names || []).map((n) => String(n).toLowerCase()).filter(Boolean);
  if (!wants.length) return false;
  // Kelik itself is never the typing target (title OR process).
  if ((/\bkelik\b/.test(t) || proc === "kelik") && !wants.includes("kelik"))
    return false;
  if (t && wants.some((want) => t.includes(want))) return true;
  // Process proof (batch 78): Windows 11 Notepad's window can
  // be titled just "Untitled" — the process name still proves
  // which app is focused when the title does not.
  if (!proc) return false;
  const procAliases = { word: "winword", "microsoft word": "winword",
    excel: "excel", "microsoft excel": "excel",
    powerpoint: "powerpnt", "microsoft powerpoint": "powerpnt" };
  return wants.some((want) => {
    const flat = want.replace(/\s+/g, "");
    return proc === flat || proc === procAliases[want]
      || proc.includes(flat);
  });
}
async function readForeground(deps) {
  const fg = await runPs(deps, foregroundScript());
  if (fg.stopped) return null;
  return { title: parseForeground(fg.stdout),
    process: parseForegroundProcess(fg.stdout) };
}
async function readForegroundTitle(deps) {
  const fg = await readForeground(deps);
  return fg === null ? null : fg.title;
}
/**
 * Focus-verify before typing: read the foreground window; if
 * it is not the target app (Kelik included), find the app
 * window, titlebar-click it to the front, and re-read the
 * foreground. Verified ONLY when the foreground title really
 * is the app — otherwise ok:false and the caller types
 * nothing, so text can never land in Kelik's composer and
 * submit line by line as tasks.
 */
async function ensureAppForeground(deps, names) {
  const wants = (names || []).filter(Boolean);
  let fg = await readForeground(deps);
  if (fg === null) return stoppedResult();
  let title = fg.title;
  if (foregroundMatchesApp(title, wants, fg.process))
    return { ok: true, foregroundTitle: title,
      verification: { verified: true,
        evidence: `foreground window "${title}"${fg.process ? ` (process ${fg.process})` : ""} is the target app before typing` } };
  for (let attempt = 0; attempt < 2; attempt++) {
    const listed = await runPs(deps, listWindowsScript());
    if (listed.stopped) return stoppedResult();
    const win = findOpenWindow(parseWindows(listed.stdout), wants);
    if (!win) break;
    const focused = await focusWindow(deps, win);
    if (focused.takeover || focused.stopped) return focused;
    await wait(300, deps);
    fg = await readForeground(deps);
    if (fg === null) return stoppedResult();
    title = fg.title;
    if (foregroundMatchesApp(title, wants, fg.process))
      return { ok: true, foregroundTitle: title,
        verification: { verified: true,
          evidence: `focused "${win.title}" with the mouse; foreground window "${title}"${fg.process ? ` (process ${fg.process})` : ""} verified before typing` } };
  }
  return { ok: false, foregroundTitle: title,
    message: `The focused window is "${title || "unknown"}", not the app to type in. Nothing was typed.`,
    verification: { verified: false,
      evidence: `foreground window "${title || "unknown"}" is not ${wants.join("/") || "the target app"} after focus attempts; typing refused` } };
}

/**\n * Open an app/file the Skydive way:
 * 1. read open windows — already open? reuse, focus, no duplicate.
 * 2. taskbar/desktop icon visible? mouse glides and clicks it.
 * 3. else backend launch (hidden, no Windows search bar), then
 *    mouse glides to the new window and focuses it.
 * Proof = window title on screen, not the click.
 */
async function openAppWithMouse(deps, { name, aliases = [], launch, waitMs = 1200 } = {}) {
  const names = [name, ...aliases].filter(Boolean);
  const urdu = false;
  const say = (en, ur) => en;

  const listed = await runPs(deps, listWindowsScript());
  if (listed.stopped) return stoppedResult();
  const open = findOpenWindow(parseWindows(listed.stdout), names);
  if (open) {
    const focused = await focusWindow(deps, open);
    if (!focused.ok) return { ...focused, reused: true, via: "reuse-focus" };
    return { ok: true, reused: true,
      message: say(`${name} was already open — reusing the same window, I brought it to the front with the mouse, no second copy, size unchanged.`,
        `${name} was already open — I brought that window to the front with the mouse, opened no second copy, and did not change its size.`),
      verification: { verified: focused.verification.verified,
        evidence: `reused open window "${open.title}"; ${focused.verification.evidence}` } };
  }

  const iconRun = await runPs(deps, findIconScript(names));
  if (iconRun.stopped) return stoppedResult();
  const icon = parseIcon(iconRun.stdout);
  if (icon) {
    const clicked = await glideAndClick(deps,
      { x: icon.x, y: icon.y, click: icon.source === "desktop" ? 2 : 1,
        element: { name: icon.name, controlType: "Button", source: "uia-icon" } });
    if (!clicked.ok) return { ...clicked, via: `${icon.source}-icon` };
    await wait(waitMs, deps);
    const after = await runPs(deps, findWindowScript(names));
    const win = parseWindows(after.stdout)[0] || null;
    return { ok: true, via: `${icon.source}-icon`,
      message: say(`Opened ${name} — mouse glided to its ${icon.source} icon and clicked it.`,
        `${name} khol diya — mouse ${icon.source === "taskbar" ? "taskbar" : "desktop"} icon par gaya aur click kiya.`),
      verification: { verified: Boolean(win),
        evidence: win ? `window "${win.title}" on screen after icon click`
          : "icon clicked; window title not read back yet" } };
  }

  if (typeof launch !== "function")
    return { ok: false,
      message: say(`I could not find ${name} open, on the taskbar, or on the desktop. Nothing was opened.`,
        `${name} na khula mila, na taskbar/desktop par. Kuch nahi khola.`),
      verification: { verified: false, evidence: "no open window, no icon, no backend launch route" } };
  const launched = await launch();
  if (!launched || !launched.ok) return launched || { ok: false, message: `${name} nahi khul saka.` };
  await wait(waitMs, deps);
  if (depsStopped(deps)) return stoppedResult();
  const after = await runPs(deps, findWindowScript(names));
  const win = parseWindows(after.stdout)[0] || null;
  if (win) {
    const focused = await focusWindow(deps, win);
    if (focused.takeover || focused.stopped) return focused;
    return { ok: true, via: "backend-launch+mouse-focus",
      message: say(`Opened ${name} and brought its window to the front with the mouse.`,
        `${name} khol diya aur mouse se uski window samne le aya.`),
      verification: { verified: focused.verification.verified,
        evidence: `window "${win.title}" on screen; ${focused.verification.evidence}` } };
  }
  return { ok: true, via: "backend-launch",
    message: launched.message || say(`Opened ${name}.`, `${name} khul gaya.`),
    verification: launched.verification
      || { verified: false, evidence: "launched; window title not read back" } };
}

/** Type with the real keyboard, char by char, visible.
 *  With expectNames, the foreground window is checked before
 *  the first key and before every character: if focus is not
 *  the target app (Kelik's own window included), typing stops
 *  at once — poem lines can never land in Kelik's composer
 *  and submit as tasks (Zain PC 3.20.76). Newlines press
 *  Enter in the app, tabs press Tab. */
function typeScript(text, expectNames) {
  const esc = String(text).replace(/([+^%~(){}[\]])/g, "{$1}").replace(/'/g, "''");
  const wants = (expectNames || []).map((n) => String(n).toLowerCase())
    .filter((n) => /^[a-z0-9 ]+$/.test(n));
  const lines = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "$start = New-Object KelikPoint; [KelikMouse]::GetCursorPos([ref]$start) | Out-Null",
    `$text = '${esc}'`,
    "$typed = 0",
  ];
  if (wants.length) {
    lines.push(`$expect = @(${wants.map(psQuote).join(",")})`);
    lines.push("function Test-KelikFocus { $h = [KelikMouse]::GetForegroundWindow(); $sb = New-Object System.Text.StringBuilder 512; [KelikMouse]::GetWindowText($h, $sb, 512) | Out-Null; $t = $sb.ToString().ToLower(); $procId = [uint32]0; [KelikMouse]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null; $proc = ''; try { $proc = (Get-Process -Id $procId -ErrorAction Stop).ProcessName.ToLower() } catch {}; if ($t -match '\\bkelik\\b' -or $proc -eq 'kelik') { return $sb.ToString() }; foreach ($w in $expect) { if ($t.Contains($w)) { return $null }; $flat = $w.Replace(' ',''); if ($proc -and ($proc -eq $flat -or $proc.Contains($flat))) { return $null } }; return $sb.ToString() }");
  }
  lines.push("foreach ($ch in $text.ToCharArray()) { $c = New-Object KelikPoint; [KelikMouse]::GetCursorPos([ref]$c) | Out-Null; if ([Math]::Abs($c.X - $start.X) -gt 14 -or [Math]::Abs($c.Y - $start.Y) -gt 14) { Release-KelikButtons; Write-Output 'KELIK_USER_TAKEOVER'; exit 3 }; "
    + (wants.length ? "$wrong = Test-KelikFocus; if ($null -ne $wrong) { Write-Output ('KELIK_WRONG_FOCUS|' + $wrong + '|' + $typed); exit 4 }; " : "")
    + "if ($ch -eq \"`n\") { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') } elseif ($ch -eq \"`r\") { } elseif ($ch -eq \"`t\") { [System.Windows.Forms.SendKeys]::SendWait('{TAB}') } else { [System.Windows.Forms.SendKeys]::SendWait([string]$ch) }; $typed++; Start-Sleep -Milliseconds 40 }");
  lines.push("Write-Output 'KELIK_TYPED'");
  return mouseScript(lines);
}
async function typeText(deps, text, opts = {}) {
  if (SECRET_RE.test(String(text || "")))
    return { ok: false,
      message: "Kelik never types passwords or codes — those stay yours, on the secure card. Nothing was typed.",
      verification: { verified: false, evidence: "secret text refused before typing" } };
  const expect = opts.expectForeground || (deps && deps.expectForeground) || null;
  const r = await runMouse(deps, typeScript(text, expect), 60000);
  if (r.result) return r.result;
  const wrong = /KELIK_WRONG_FOCUS\|([^|]*)\|(\d+)/.exec(r.stdout || "");
  if (wrong) {
    const typedCount = Number(wrong[2]) || 0;
    return { ok: false, wrongFocus: true, foregroundTitle: wrong[1] || "",
      message: typedCount === 0
        ? `Typing did not start: the focused window is "${wrong[1] || "unknown"}", not the app to type in. Nothing was typed, so it cannot land in Kelik.`
        : `Typing stopped: focus moved to "${wrong[1] || "unknown"}". The rest was not typed, so it cannot land in Kelik.`,
      verification: { verified: false,
        evidence: `foreground guard stopped typing at ${typedCount} chars; foreground "${wrong[1] || "unknown"}" is not the target app` } };
  }
  return r.ok && /KELIK_TYPED/.test(r.stdout)
    ? { ok: true, verification: { verified: true,
        evidence: expect && expect.length
          ? "typed char by char on the real keyboard with foreground app verified before every character"
          : "typed char by char on the real keyboard" } }
    : { ok: false, message: "Typing did not happen, nothing was written.",
        verification: { verified: false, evidence: (r.stderr || r.error || "type script failed").slice(0, 160) } };
}

/** Key name -> SendKeys syntax. A shortcut must press that
 *  shortcut, never type its name ("ctrl+s" as text). */
function sendKeysForKey(key) {
  const named = { enter: "{ENTER}", return: "{ENTER}", tab: "{TAB}",
    escape: "{ESC}", esc: "{ESC}", delete: "{DELETE}",
    backspace: "{BACKSPACE}", space: " ", home: "{HOME}", end: "{END}",
    pageup: "{PGUP}", pagedown: "{PGDN}", arrowup: "{UP}",
    arrowdown: "{DOWN}", arrowleft: "{LEFT}", arrowright: "{RIGHT}",
    up: "{UP}", down: "{DOWN}", left: "{LEFT}", right: "{RIGHT}" };
  const parts = String(key || "").trim().toLowerCase()
    .replace(/\s+/g, "").split("+").filter(Boolean);
  if (!parts.length) return "";
  const main = parts[parts.length - 1];
  const mods = parts.slice(0, -1);
  let body = named[main]
    || (/^f([1-9]|1[0-2])$/.test(main) ? `{${main.toUpperCase()}}`
      : main.replace(/([+^%~(){}[\]])/g, "{$1}"));
  let prefix = "";
  for (const m of mods) {
    if (m === "ctrl" || m === "control") prefix += "^";
    else if (m === "alt") prefix += "%";
    else if (m === "shift") prefix += "+";
    else if (m === "win" || m === "meta") return ""; // SendKeys has no Windows key — never fake it
  }
  // Modifier + named key needs grouping: ^({ENTER}) style is
  // invalid; SendKeys wants ^ + {ENTER} directly, and a single
  // char needs no braces. Multi-char main without braces only
  // happens for unknown names — brace them so nothing types.
  if (prefix && !body.startsWith("{") && body.length > 1) body = `{${body}}`;
  return prefix + body;
}

/** Enter/shortcut bhi usi gate se: guarded ya na-pehchana
 *  key exact ijazat ke baghair nahi dabega. */
async function pressKey(deps, key, context = {}) {
  const gate = keyGate(key, context);
  if (gate.required && !(deps && deps.approved))
    return { ok: false, needsPermission: true, askUser: true, gate,
      approvalCard: { key: gate.key, category: gate.category },
      message: `"${key}" dabane se pehle tumhari ijazat chahiye — ${gate.reason}`,
      verification: { verified: false, evidence: `key gate blocked ${key}: ${gate.category}` } };
  const sendKeys = sendKeysForKey(key);
  if (!sendKeys)
    return { ok: false,
      message: `"${key}" is a Windows-key shortcut — I cannot press that key reliably, so nothing was pressed.`,
      verification: { verified: false, evidence: "Windows-key shortcut has no SendKeys form; nothing pressed" } };
  const script = mouseScript([
    "Add-Type -AssemblyName System.Windows.Forms",
    `[System.Windows.Forms.SendKeys]::SendWait('${sendKeys.replace(/'/g, "''")}')`,
    "Write-Output 'KELIK_KEY_DONE'",
  ]);
  const r = await runMouse(deps, script);
  if (r.result) return r.result;
  return r.ok && /KELIK_KEY_DONE/.test(r.stdout)
    ? { ok: true, verification: { verified: true, evidence: `key ${key} pressed after gate check` } }
    : { ok: false, message: "The key was not pressed.", verification: { verified: false, evidence: "key script failed" } };
}

/** Is this click a PC task (not Chrome/Kelik Browser)? */
function isPcClickRequest(request, label) {
  const t = `${request || ""} ${label || ""}`.toLowerCase();
  if (/\b(chrome|browser|youtube|website|web page|this page|kelik browser)\b/.test(t)) return false;
  return /\b(pc|desktop|taskbar|start menu|file explorer|notepad|calculator|paint|word|excel|settings|folder|icon|window)\b/.test(t);
}

/** Click a named thing on the PC screen (taskbar/desktop/window). */
async function clickNamedOnPc(deps, label) {
  const iconRun = await runPs(deps, findIconScript([label]));
  if (iconRun.stopped) return stoppedResult();
  const icon = parseIcon(iconRun.stdout);
  if (icon) {
    const clicked = await glideAndClick(deps,
      { x: icon.x, y: icon.y, click: icon.source === "desktop" ? 2 : 1, label,
        element: { name: icon.name, controlType: "Button", source: "uia-icon" } });
    if (!clicked.ok) return clicked;
    return { ok: true,
      message: `Mouse gaya aur "${icon.name}" par click kiya.`,
      verification: { verified: true, evidence: `${icon.source} element "${icon.name}" found on screen, mouse glided and clicked` } };
  }
  const winRun = await runPs(deps, findWindowScript([label]));
  const win = parseWindows(winRun.stdout)[0] || null;
  if (win) {
    const focused = await focusWindow(deps, win);
    if (!focused.ok) return focused;
    return { ok: true, message: `"${win.title}" window mouse se samne le aya.`,
      verification: focused.verification };
  }
  return { ok: false,
    message: `"${label}" was not found on screen, so nothing was clicked. Tell me the exact name or open that window.`,
    verification: { verified: false, evidence: "named PC element not found on screen; no blind click" } };
}

/** Unsaved guard before close/overwrite: ask, never lose work. */
async function unsavedState(deps, names) {
  const listed = await runPs(deps, listWindowsScript());
  const windows = parseWindows(listed.stdout);
  const win = findOpenWindow(windows, names);
  const saveDialog = windows.find((w) => unsavedFromTitle(w.title)
    && /save/i.test(w.title));
  return { window: win, unsaved: Boolean((win && unsavedFromTitle(win.title)) || saveDialog),
    saveDialog: saveDialog || null };
}

/** Pure input attribution (see header): injected = Kelik;
 *  expected key/cursor window = Kelik; anything else = user
 *  takeover, keyboard included. */
function classifyInputEvent(event = {}, expected = {}) {
  if (event.injected === true) return { who: "kelik", takeover: false };
  if (event.type === "key") {
    const mine = (expected.keys || []).some((k) =>
      k.key === event.key && Math.abs((event.at || 0) - k.at) <= 250);
    return mine ? { who: "kelik", takeover: false }
      : { who: "user", takeover: true, reason: "user keyboard — pause" };
  }
  if (event.type === "mouse") {
    const dx = Math.abs((event.x || 0) - (expected.x || 0));
    const dy = Math.abs((event.y || 0) - (expected.y || 0));
    return (dx <= 10 && dy <= 10) ? { who: "kelik", takeover: false }
      : { who: "user", takeover: true, reason: "user mouse — pause, release buttons" };
  }
  return { who: "unknown", takeover: true, reason: "unknown input — pause (safe side)" };
}

/** Resume context: same foreground window/tab -> resume the
 *  step after re-reading; changed -> re-plan from scratch. */
function resumeContext(before = {}, after = {}) {
  const same = (!before.windowTitle || !after.windowTitle
      || before.windowTitle === after.windowTitle)
    && (!before.url || !after.url || before.url === after.url);
  return same
    ? { action: "resume-step", rereadScreen: true }
    : { action: "re-plan", rereadScreen: true,
        reason: "foreground window/tab changed while paused" };
}

module.exports = {
  SECRET_RE, GUARDED_LABEL_RE, psEncoded, runPs, glideScript,
  testMouseScript, findWindowScript, listWindowsScript,
  foregroundScript, findIconScript, parseWindows, parseIcon,
  parseForeground, parseForegroundProcess, unsavedFromTitle, findOpenWindow,
  glideAndClick, focusWindow, ensureAppForeground,
  readForegroundTitle, foregroundMatchesApp,
  openAppWithMouse, typeScript,
  typeText, isPcClickRequest, clickNamedOnPc, unsavedState,
  takeoverResult, stoppedResult, classifyInputEvent, resumeContext,
  RECOGNIZED_CONTROL_TYPES, elementGate, isReadOnlyCommand,
  commandGate, keyGate,
  elementAtPointScript, parseElement, pressKey,
  windowTextScript, parseWindowText, readForegroundText,
  GENERIC_CONFIRM_RE, justBeforeClickRecheck, depsStopped, sendKeysForKey,
};
