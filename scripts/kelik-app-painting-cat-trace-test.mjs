import { _electron } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
// Real Kelik Electron app, "paint a cat": the generation
// transport is stubbed with a genuinely AI-generated cat
// painting because the sandbox has no login/key and the live
// accounts worker still returns 401 for anonymous image
// generation (anonymous allowance coded, not deployed yet).
// Trace painting, brush cursor, Stop and Download are the
// real app. Runs on its own Xvfb display (:98).
const outDir = "/home/hatch/workspace/your_files/kelik-painting-cat-trace-proof-2026-12-16";
mkdirSync(outDir, { recursive: true });
const catB64 = readFileSync("/tmp/kelik-paint-cat-proof/cat-generated.png").toString("base64");
const xvfb = spawn("Xvfb", [":98", "-screen", "0", "1280x950x24"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const app = await _electron.launch({
  executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, DISPLAY: ":98", HOME: "/tmp/kelik-home-painting-cat-trace" },
  timeout: 60000,
});
const win = await app.firstWindow({ timeout: 60000 });
await win.waitForLoadState("domcontentloaded");
await win.route("**/api/paint-image", (route) => route.fulfill({
  contentType: "application/json",
  body: JSON.stringify({ ok: true, route: "test-stub-generated-image", imageDataUrl: `data:image/png;base64,${catB64}` }),
}));
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  w.setSize(1280, 950); w.setPosition(0, 0); w.show(); w.focus();
});
await win.waitForTimeout(3000);
console.log("app ready", await win.title(), win.url());
const video = `${outDir}/kelik-app-painting-cat-trace-proof.mp4`;
const ff = spawn("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1280x950",
  "-framerate", "12", "-i", ":98", "-c:v", "libx264", "-pix_fmt", "yuv420p",
  "-preset", "veryfast", video], { stdio: ["pipe", "ignore", "ignore"] });
function xshot(label) {
  try {
    execFileSync("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1280x950",
      "-i", ":98", "-frames:v", "1", `${outDir}/kelik-app-painting-cat-${label}-x11.png`],
      { stdio: "ignore" });
  } catch (e) { console.log("xshot fail", e.message); }
}
await win.fill("#typeBox", "paint a cat");
await win.press("#typeBox", "Enter");
await win.waitForSelector(".paintCard", { timeout: 15000 });
await win.waitForTimeout(6000);
xshot("mid");
const meta = await win.evaluate(() => {
  const c = document.querySelector(".paintCard");
  return { state: c.getAttribute("data-painting-state"),
    scene: c.getAttribute("data-painting-scene"),
    strokes: c.getAttribute("data-painting-strokes") };
});
console.log("PAINT CARD", JSON.stringify(meta));
const start = Date.now(); let state = "";
while (Date.now() - start < 120000) {
  state = await win.evaluate(() =>
    document.querySelector(".paintCard")?.getAttribute("data-painting-state") || "");
  if (state === "done") break;
  await win.waitForTimeout(1000);
}
console.log("FINAL STATE", state, "after", Date.now() - start, "ms");
await win.waitForTimeout(1200);
xshot("finished");
await win.screenshot({ path: `${outDir}/kelik-app-painting-cat-finished.png` }).catch(() => {});
const tail = await win.evaluate(() => document.body.innerText.slice(-600));
console.log("CHAT TAIL", tail.replace(/\n+/g, " | "));
ff.stdin.write("q");
await new Promise((r) => ff.on("close", r));
await app.close().catch(() => {});
xvfb.kill();
console.log("DONE", video);
process.exit(state === "done" && meta.scene === "generated" ? 0 : 1);
