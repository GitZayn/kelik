"use strict";
/**
 * Kelik agent hands + eyes (3.20.41).
 *
 * The model brain (src/agent/brain.ts) decides; this host does:
 * screenshot the real screen, glide the real mouse to a 0-1000
 * relative point and click/drag/scroll, type on the real
 * keyboard, press keys. Apps/websites/songs/files/commands go
 * through the same executor the voice shortcuts use
 * (execute.cjs) so nothing drifts.
 *
 * Windows is the full path (PowerShell + user32). macOS/Linux
 * screenshot + keyboard/mouse use the tools those systems ship
 * (screencapture/cliclick if present, gnome-screenshot/xdotool
 * if present) and say plainly when a tool is missing — Kelik
 * never pretends it clicked.
 */
const { execFile: defaultExecFile } = require("node:child_process");
const fsDefault = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { executePlan } = require("./execute.cjs");

function run(execFile, file, args, timeout = 20000, maxBuffer = 32 * 1024 * 1024) {
  return new Promise((resolve) => {
    try {
      execFile(file, args, { timeout, windowsHide: true, maxBuffer }, (error, stdout, stderr) => {
        resolve({ ok: !error, stdout: String(stdout || ""), stderr: String(stderr || ""), error: error ? error.message : "" });
      });
    } catch (error) {
      resolve({ ok: false, stdout: "", stderr: "", error: String((error && error.message) || error) });
    }
  });
}

const psEncoded = (script) => Buffer.from(script, "utf16le").toString("base64");

/**
 * Screenshot the primary screen, scaled to max 1280 wide so the
 * model can read it without a huge upload. Returns
 * { base64, mimeType, width, height } or null.
 */
async function captureScreenImage(deps = {}) {
  const platform = deps.platform || process.platform;
  const execFile = deps.execFile || defaultExecFile;
  const fs = deps.fs || fsDefault;
  if (typeof deps.captureScreen === "function") {
    // Electron host: desktopCapturer, no files, no shell.
    const shot = await deps.captureScreen();
    return shot && shot.base64 ? shot : null;
  }
  if (platform === "win32") {
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms,System.Drawing",
      "$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds",
      "$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)",
      "$g = [System.Drawing.Graphics]::FromImage($bmp)",
      "$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)",
      "$scale = [Math]::Min(1.0, 1280.0 / $b.Width)",
      "$w = [int]($b.Width * $scale); $h = [int]($b.Height * $scale)",
      "$small = New-Object System.Drawing.Bitmap($bmp, $w, $h)",
      "$ms = New-Object System.IO.MemoryStream",
      "$small.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)",
      "[Console]::Out.Write([Convert]::ToBase64String($ms.ToArray()))",
      "[Console]::Error.Write(\"$w $h\")",
    ].join("; ");
    const r = await run(execFile, "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-EncodedCommand", psEncoded(script)], 20000);
    const base64 = r.stdout.trim();
    if (!r.ok || base64.length < 100) return null;
    const [w, h] = r.stderr.trim().split(/\s+/).map(Number);
    return { base64, mimeType: "image/png", width: w || 1280, height: h || 720 };
  }
  const file = path.join(os.tmpdir(), `kelik-agent-screen-${process.pid}.png`);
  try {
    let r;
    if (platform === "darwin") r = await run(execFile, "screencapture", ["-x", "-t", "png", file]);
    else r = await run(execFile, "gnome-screenshot", ["-f", file]);
    if (!r.ok && platform !== "darwin") r = await run(execFile, "scrot", [file]);
    if (!r.ok || !fs.existsSync(file)) return null;
    const buf = fs.readFileSync(file);
    // PNG IHDR width/height at bytes 16..24.
    const width = buf.length > 24 ? buf.readUInt32BE(16) : 1280;
    const height = buf.length > 24 ? buf.readUInt32BE(20) : 720;
    return { base64: buf.toString("base64"), mimeType: "image/png", width, height };
  } catch {
    return null;
  } finally {
    try { fs.unlinkSync(file); } catch {}
  }
}

const MOUSE_TYPE = [
  "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class KelikMouse { [DllImport(\"user32.dll\")] public static extern void mouse_event(uint flags, int dx, int dy, uint data, IntPtr extra); [DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x, int y); [DllImport(\"user32.dll\")] public static extern bool GetCursorPos(out KelikPoint p); [DllImport(\"user32.dll\")] public static extern int GetSystemMetrics(int n); } [StructLayout(LayoutKind.Sequential)] public struct KelikPoint { public int X; public int Y; }'",
  // Agent-style glide: eased steps, visible, like a person.
  "function Move-KelikMouse([int]$tx, [int]$ty) { $p = New-Object KelikPoint; [KelikMouse]::GetCursorPos([ref]$p) | Out-Null; $sx = $p.X; $sy = $p.Y; $steps = 45; for ($i = 1; $i -le $steps; $i++) { $k = $i / $steps; $e = 1 - [Math]::Pow(1 - $k, 3); [KelikMouse]::SetCursorPos([int]($sx + ($tx - $sx) * $e), [int]($sy + ($ty - $sy) * $e)) | Out-Null; Start-Sleep -Milliseconds 24 } }",
  "function KelikX([double]$f) { return [int]([KelikMouse]::GetSystemMetrics(0) * $f / 1000) }",
  "function KelikY([double]$f) { return [int]([KelikMouse]::GetSystemMetrics(1) * $f / 1000) }",
];

const KEY_MAP = {
  enter: "{ENTER}", return: "{ENTER}", tab: "{TAB}", escape: "{ESC}", esc: "{ESC}",
  space: " ", backspace: "{BACKSPACE}", delete: "{DELETE}", home: "{HOME}",
  end: "{END}", pageup: "{PGUP}", pagedown: "{PGDN}",
  up: "{UP}", down: "{DOWN}", left: "{LEFT}", right: "{RIGHT}",
  f1: "{F1}", f2: "{F2}", f3: "{F3}", f4: "{F4}", f5: "{F5}", f6: "{F6}",
  f7: "{F7}", f8: "{F8}", f9: "{F9}", f10: "{F10}", f11: "{F11}", f12: "{F12}",
};

/** "ctrl+l" -> "^l", "alt+tab" -> "%{TAB}", "enter" -> "{ENTER}". */
function sendKeysFor(combo) {
  const parts = String(combo || "").toLowerCase().split("+").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const key = parts[parts.length - 1];
  const mods = parts.slice(0, -1);
  let prefix = "";
  for (const m of mods) {
    if (m === "ctrl" || m === "control") prefix += "^";
    else if (m === "alt") prefix += "%";
    else if (m === "shift") prefix += "+";
    else if (m === "win" || m === "windows" || m === "meta" || m === "cmd") return null; // SendKeys cannot
    else return null;
  }
  const body = KEY_MAP[key] || (/^[a-z0-9]$/.test(key) ? key : null);
  return body ? prefix + body : null;
}

function escapeSendKeys(text) {
  return String(text).replace(/([+^%~(){}[\]])/g, "{$1}").replace(/\n/g, "{ENTER}");
}

/**
 * Execute ONE agent action on this PC.
 * deps: { platform, execFile, spawn, fs, home, openExternal,
 *         trashItem, showMessage, fetchImpl }
 */
async function executeAgentAction(action, deps = {}) {
  const platform = deps.platform || process.platform;
  const execFile = deps.execFile || defaultExecFile;
  const done = (message) => ({ ok: true, message });
  const fail = (message) => ({ ok: false, message });
  const tool = action && action.tool;

  // Kelik Browser page tools (read/click/type inside Kelik's
  // own browser window). Passwords are refused in brain.ts.
  if (["read_page", "click_text", "type_in_page"].includes(tool)) {
    const page = deps.browserPage;
    if (!page) return fail("Kelik Browser is not open. Open a website first, or set Settings -> Browser to Kelik Browser. Nothing was done.");
    try {
      if (tool === "read_page") return done(await page.text());
      if (tool === "click_text") {
        const r = await page.clickText(String(action.text || action.target || ""));
        const clicked = r === true || Boolean(r && r.clicked);
        const verified = r === true || Boolean(r && r.verified);
        if (clicked && verified) return done(`Clicked "${action.text || action.target}" in Kelik Browser.`);
        if (clicked) return fail(`Clicked "${action.text || action.target}" but the page did not change, so it is not confirmed.`);
        return fail(`No link or button saying "${action.text || action.target}" on this page. Nothing was clicked.`);
      }
      return (await page.typeInPage(String(action.text || "")))
        ? done("Typed in Kelik Browser.")
        : fail("No focused text field in Kelik Browser. Click the field first. Nothing was typed.");
    } catch (e) {
      return fail(`Kelik Browser page action failed: ${String((e && e.message) || e)}`);
    }
  }

  // App / web / file / command tools reuse the voice executor.
  const planKinds = {
    open_app: "open-app", close_app: "close-app", open_url: "open-website",
    search_web: "search-web", play_song: "play-song", read_file: "read-file",
    write_file: "write-file", run_command: "run-command",
    delete_file: "delete-file", install: "install-software",
  };
  if (planKinds[tool]) {
    const target = action.target || action.text || "";
    const request = tool === "write_file" && action.text
      ? `write ${target}` : `${tool.replace(/_/g, " ")} ${target}`.trim();
    const result = await executePlan(
      { kind: planKinds[tool], request, target },
      { ...deps, platform },
    );
    if (tool === "write_file" && result.ok && action.text) {
      // executePlan creates a non-overwriting note; put the real
      // content in the file it just made.
      const m = /Saved (.+)\./.exec(result.message);
      if (m) {
        try { (deps.fs || fsDefault).writeFileSync(m[1], action.text); }
        catch { return fail(`Created ${m[1]} but could not write the content into it.`); }
      }
    }
    return result;
  }

  // Scope lock 3.20.51: the physical PC mouse/keyboard outside
  // the browser does not run yet (it could open PC apps from
  // the taskbar/desktop). Browser work uses read_page /
  // click_text / type_in_page in Kelik Browser, or the Chrome
  // extension in the user's Chrome. No shell spawn here.
  if (["click", "double_click", "right_click", "move", "drag", "scroll", "type", "key"].includes(tool)) {
    return fail("That won't work yet — it will come in the next update. In this version Kelik only works inside the Kelik app and Chrome/Kelik Browser, so the physical PC mouse and keyboard are not used. Nothing was clicked or typed.");
  }

  if (platform !== "win32" && ["click", "double_click", "right_click", "move", "drag", "scroll", "type", "key"].includes(tool)) {
    // xdotool path (Linux) when present; honest otherwise.
    if (platform === "linux") {
      const shot = deps.screenSize || { width: 1920, height: 1080 };
      const px = (v, total) => String(Math.round((v / 1000) * total));
      let args = null;
      if (tool === "click" || tool === "double_click" || tool === "right_click" || tool === "move") {
        args = ["mousemove", px(action.x, shot.width), px(action.y, shot.height)];
        if (tool !== "move") args.push("click", tool === "right_click" ? "3" : "1");
        if (tool === "double_click") args.push("click", "1");
      } else if (tool === "type") args = ["type", "--delay", "12", String(action.text || "")];
      else if (tool === "key") args = ["key", String(action.text || "").replace(/ctrl/g, "ctrl").replace(/enter/g, "Return")];
      else if (tool === "scroll") args = ["click", action.direction === "up" ? "4" : "5"];
      if (args) {
        const r = await run(execFile, "xdotool", args);
        return r.ok ? done(`Did ${tool.replace(/_/g, " ")}.`) : fail("Mouse/keyboard control needs xdotool on Linux (sudo apt install xdotool). Nothing was clicked.");
      }
    }
    return fail(`Mouse and keyboard control is Windows-first for now; on this system Kelik can open apps and websites but not click. Nothing was clicked.`);
  }

  const lines = [...MOUSE_TYPE];
  const glide = (x, y) => `Move-KelikMouse (KelikX ${x}) (KelikY ${y})`;
  switch (tool) {
    case "move": {
      lines.push(glide(action.x, action.y));
      const r = await run(execFile, "powershell.exe", ["-NoProfile", "-EncodedCommand", psEncoded(lines.join("; "))]);
      return r.ok ? done(`Moved the mouse to ${action.x},${action.y}.`) : fail("Kelik could not move the mouse.");
    }
    case "click": case "double_click": case "right_click": {
      lines.push(glide(action.x, action.y), "Start-Sleep -Milliseconds 150");
      const down = tool === "right_click" ? "0x0008" : "0x0002";
      const up = tool === "right_click" ? "0x0010" : "0x0004";
      const clicks = tool === "double_click" ? 2 : 1;
      for (let i = 0; i < clicks; i++) {
        lines.push(`[KelikMouse]::mouse_event(${down}, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 70; [KelikMouse]::mouse_event(${up}, 0, 0, 0, [IntPtr]::Zero)`);
        if (clicks === 2 && i === 0) lines.push("Start-Sleep -Milliseconds 110");
      }
      const r = await run(execFile, "powershell.exe", ["-NoProfile", "-EncodedCommand", psEncoded(lines.join("; "))]);
      return r.ok ? done(`${tool.replace(/_/g, " ")} at ${action.x},${action.y}.`) : fail("Kelik could not click. Nothing was clicked.");
    }
    case "drag": {
      lines.push(
        glide(action.x, action.y),
        "[KelikMouse]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 150",
        glide(action.x2 ?? action.x, action.y2 ?? action.y),
        "Start-Sleep -Milliseconds 150; [KelikMouse]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)",
      );
      const r = await run(execFile, "powershell.exe", ["-NoProfile", "-EncodedCommand", psEncoded(lines.join("; "))]);
      return r.ok ? done(`Dragged from ${action.x},${action.y} to ${action.x2},${action.y2}.`) : fail("Kelik could not drag.");
    }
    case "scroll": {
      if (action.x !== undefined && action.y !== undefined) lines.push(glide(action.x, action.y));
      const notches = Math.min(20, Math.max(1, action.amount || 3));
      for (let i = 0; i < notches; i++) {
        lines.push(`[KelikMouse]::mouse_event(0x0800, 0, 0, ${action.direction === "up" ? "120" : "4294967176"}, [IntPtr]::Zero); Start-Sleep -Milliseconds 80`);
      }
      const r = await run(execFile, "powershell.exe", ["-NoProfile", "-EncodedCommand", psEncoded(lines.join("; "))]);
      return r.ok ? done(`Scrolled ${action.direction || "down"}.`) : fail("Kelik could not scroll.");
    }
    case "type": {
      const text = String(action.text || "");
      if (!text) return fail("Nothing to type.");
      // Unicode / long text: clipboard paste is exact. Plain
      // ASCII: SendKeys, clipboard untouched.
      const script = /[^\x20-\x7e\n]/.test(text) || text.length > 300
        ? `Set-Clipboard -Value ${JSON.stringify(text)}; Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^v')`
        : `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${escapeSendKeys(text).replace(/'/g, "''")}')`;
      const r = await run(execFile, "powershell.exe", ["-NoProfile", "-EncodedCommand", psEncoded(script)]);
      return r.ok ? done(`Typed ${text.length} characters.`) : fail("Kelik could not type that.");
    }
    case "key": {
      const keys = sendKeysFor(action.text);
      if (!keys) return fail(`Kelik cannot press "${action.text}" yet (Windows key combos are not supported).`);
      const script = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${keys}')`;
      const r = await run(execFile, "powershell.exe", ["-NoProfile", "-EncodedCommand", psEncoded(script)]);
      return r.ok ? done(`Pressed ${action.text}.`) : fail(`Kelik could not press ${action.text}.`);
    }
    default:
      return fail(`Kelik does not know the tool "${tool}". Nothing was done.`);
  }
}

/** Host object for runKelikAgent (brain.ts). */
function createAgentHost(deps = {}) {
  const control = deps.browserControl;
  const gated = async (fn) => {
    // User has browser control: the agent pauses (no screenshot,
    // click, type or navigation) and resumes from the same page
    // when control is given back. Past the wait limit it stops
    // honestly instead of acting later without warning.
    if (control && typeof control.waitForKelik === "function"
        && !(await control.waitForKelik())) {
      return { ok: false, message: "You have control of the browser, so Kelik paused and did nothing. Press \"Give control to Kelik\" and ask me to continue from the same page." };
    }
    return fn();
  };
  return {
    screenshot: async () => {
      if (control && typeof control.waitForKelik === "function"
          && !(await control.waitForKelik())) return null;
      return captureScreenImage(deps);
    },
    act: (action) => gated(() => executeAgentAction(action, deps)),
    confirmRisky: deps.confirmRisky,
    onStep: deps.onStep,
  };
}

module.exports = { captureScreenImage, executeAgentAction, createAgentHost, sendKeysFor, escapeSendKeys };
