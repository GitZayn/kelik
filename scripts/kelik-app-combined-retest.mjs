import { _electron } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

const outDir = "/home/hatch/workspace/your_files/kelik-stepbystep-proof-2026-12-15";
mkdirSync(outDir, { recursive: true });
const video = `${outDir}/kelik-app-combined-retest.mp4`;

const app = await _electron.launch({
  executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, HOME: "/tmp/kelik-home" },
  timeout: 60000,
});
const win = await app.firstWindow({ timeout: 60000 });
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  w.setSize(1600, 1000); w.setPosition(0, 0); w.show(); w.focus();
});
await win.waitForTimeout(3000);
await win.screenshot({ path: `${outDir}/kelik-app-retest-start.png` });
console.log("app ready", await win.title(), win.url());

const ff = spawn("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1600x1000",
  "-framerate", "10", "-i", process.env.DISPLAY || ":99",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", video],
  { stdio: ["pipe", "ignore", "ignore"] });

async function xshot(label) {
  const { execFileSync } = await import("node:child_process");
  try { execFileSync("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1600x1000",
    "-i", process.env.DISPLAY || ":99", "-frames:v", "1",
    `${outDir}/kelik-app-retest-${label}-x11.png`], { stdio: "ignore" }); } catch {}
}
async function command(text, waitRe, label, timeoutMs = 180000) {
  console.log("CMD", text);
  await win.fill("#typeBox", text);
  await win.press("#typeBox", "Enter");
  const start = Date.now();
  let last = "";
  while (Date.now() - start < timeoutMs) {
    await win.waitForTimeout(2000);
    const body = await win.evaluate(() => document.body.innerText).catch(() => "");
    const tail = body.slice(-1200);
    if (tail !== last) { last = tail; console.log(label, "chat tail:", tail.replace(/\n+/g, " | ").slice(-500)); }
    const doneWorking = !/Working\.\.\./.test(body)
      && Date.now() - start > 8000;
    if (doneWorking && waitRe.test(body)) {
      await win.waitForTimeout(3000);
      await xshot(label);
      console.log(label, "DONE", tail.replace(/\n+/g, " | ").slice(-600));
      return true;
    }
    if (doneWorking && Date.now() - start > 20000) {
      await xshot(label);
      console.log(label, "FINISHED-NO-MATCH", tail.replace(/\n+/g, " | ").slice(-600));
      return false;
    }
  }
  await win.screenshot({ path: `${outDir}/kelik-app-retest-${label}-timeout.png` });
  console.log(label, "TIMEOUT");
  return false;
}

const yt = await command("Open YouTube and play Odnogo song",
  /playing|now playing|Odnogo|couldn't|could not|didn't|blocked|sign in/i, "youtube");
// Image attach reading (OCR question) in real app chat.
await win.setInputFiles("#attachInput", `${outDir}/kelik-test-image.png`);
await win.waitForTimeout(1500);
const img = await command("What is in this image? Read the text.",
  /KELIK TEST|123|can't read|could not read|log in|Gemini|offline model/i, "image", 120000);
// Video call removed: camera ask -> honest voice-only reply.
const cam = await command("camera kholo",
  /Video call abhi band hai|voice call/i, "camera", 60000);
const ui = await win.evaluate(() => ({
  cameraBtn: !!document.getElementById("cameraBtn"),
  cameraPanel: !!document.getElementById("cameraPanel"),
  liveTalkBtn: !!document.getElementById("liveTalkBtn"),
  callBtn: !!document.getElementById("mic"),
  attachBtn: !!document.getElementById("attachBtn"),
}));
console.log("UI", JSON.stringify(ui));
// Echo: Kelik's own spoken words must be recognised as echo.
const echo = await win.evaluate(() => {
  lastSpokenText = "Opening YouTube then I will type in its search bar";
  lastSpokenAt = Date.now();
  return {
    exact: isOwnEcho("Opening YouTube then I will type in its search bar"),
    partial: isOwnEcho("type in its search bar"),
    user: isOwnEcho("who is Imran Khan"),
  };
});
console.log("ECHO", JSON.stringify(echo));
const gg = await command("Open Google and search best hotel",
  /hotel|results|searched|couldn't|could not/i, "google", 150000);

await win.waitForTimeout(2000);
ff.stdin.write("q");
await new Promise((r) => ff.on("exit", r));
console.log("RESULT youtube", yt, "google", gg, "image", img, "camera", cam, "video", video);
await app.close().catch(() => {});
process.exit(0);
