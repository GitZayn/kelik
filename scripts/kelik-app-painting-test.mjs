import { _electron } from "playwright-core";
import { mkdirSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
const outDir = "/home/hatch/workspace/your_files/kelik-painting-proof-2026-12-16";
mkdirSync(outDir, { recursive: true });
const app = await _electron.launch({
  executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, DISPLAY: ":99", HOME: "/tmp/kelik-home-painting" },
  timeout: 60000,
});
const win = await app.firstWindow({ timeout: 60000 });
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  w.setSize(1280, 950); w.setPosition(0, 0); w.show(); w.focus();
});
await win.waitForTimeout(3000);
console.log("app ready", await win.title(), win.url());
const video = `${outDir}/kelik-app-painting-proof.mp4`;
const ff = spawn("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1280x950",
  "-framerate", "12", "-i", ":99", "-c:v", "libx264", "-pix_fmt", "yuv420p",
  "-preset", "veryfast", video], { stdio: ["pipe", "ignore", "ignore"] });
function xshot(label) {
  try {
    execFileSync("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1280x950",
      "-i", ":99", "-frames:v", "1", `${outDir}/kelik-app-painting-${label}-x11.png`],
      { stdio: "ignore" });
  } catch (e) { console.log("xshot fail", e.message); }
}
const cmd = "paint a sunset";
console.log("CMD", cmd);
await win.fill("#typeBox", cmd);
await win.press("#typeBox", "Enter");
await win.waitForSelector(".paintCard", { timeout: 15000 });
const meta = await win.evaluate(() => {
  const c = document.querySelector(".paintCard");
  return {
    state: c.getAttribute("data-painting-state"),
    scene: c.getAttribute("data-painting-scene"),
    strokes: c.getAttribute("data-painting-strokes"),
    buttons: [...c.querySelectorAll("button")].map((b) => b.textContent),
  };
});
console.log("PAINT CARD", JSON.stringify(meta));
await win.waitForTimeout(6000);
xshot("mid");
await win.screenshot({ path: `${outDir}/kelik-app-painting-mid.png` }).catch(() => {});
const start = Date.now();
let state = "";
while (Date.now() - start < 60000) {
  state = await win.evaluate(() =>
    document.querySelector(".paintCard")?.getAttribute("data-painting-state") || "");
  if (state === "done") break;
  await win.waitForTimeout(1000);
}
console.log("FINAL STATE", state, "after", Date.now() - start, "ms");
await win.waitForTimeout(1200);
xshot("finished");
await win.screenshot({ path: `${outDir}/kelik-app-painting-finished.png` }).catch(() => {});
const pixels = await win.evaluate(() => {
  const c = document.querySelector(".paintCanvas");
  const ctx = c.getContext("2d");
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const colours = new Set();
  for (let i = 0; i < d.length; i += 4000) colours.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
  return { distinctSampledColours: colours.size, title: document.querySelector(".paintTitle")?.textContent };
});
console.log("CANVAS", JSON.stringify(pixels));
const tail = await win.evaluate(() => document.body.innerText.slice(-900));
console.log("CHAT TAIL", tail.replace(/\n+/g, " | "));
ff.stdin.write("q");
await new Promise((r) => ff.on("exit", r));
console.log("VIDEO", video);
await app.close().catch(() => {});
process.exit(state === "done" ? 0 : 1);
