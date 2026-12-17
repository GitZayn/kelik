// Real 2048 proof: actual Kelik desktop app, chat command
// "2048 game khelo", REAL play2048.com in Kelik Browser,
// Kelik reads board + plays with real arrow keys, verified
// board changes, then stop command. No fixture/local page.
// Sandbox note: --ignore-certificate-errors only for the
// sandbox egress proxy CA in this test harness, not shipped.
import { _electron } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
const outDir = "/home/hatch/workspace/your_files/kelik-2048-live-proof";
mkdirSync(outDir, { recursive: true });
const log = { startedAt: new Date().toISOString(), events: [] };
const note = (s) => { console.log(s); log.events.push(s); };
const app = await _electron.launch({
  executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "--ignore-certificate-errors", "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, DISPLAY: ":99", HOME: "/tmp/kelik-home-2048-" + Date.now() },
  timeout: 60000,
});
const win = await app.firstWindow({ timeout: 60000 });
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  w.setSize(1600, 1000); w.setPosition(0, 0); w.show(); w.focus();
});
await win.waitForTimeout(3000);
note("ready " + await win.title());
const video = `${outDir}/kelik-2048-real.mkv`;
const ff = spawn("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1600x1000",
  "-framerate", "12", "-i", ":99", "-c:v", "libx264", "-pix_fmt", "yuv420p",
  "-preset", "veryfast", video], { stdio: ["pipe", "ignore", "ignore"] });
function xshot(label) {
  try { execFileSync("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1600x1000",
    "-i", ":99", "-frames:v", "1", `${outDir}/${label}.png`], { stdio: "ignore" }); }
  catch { note("xshot fail " + label); }
}
async function guestInfo() {
  try {
    return await app.evaluate(({ webContents }) =>
      webContents.getAllWebContents().map((c) => ({ type: c.getType(), url: c.getURL(), title: c.getTitle(), loading: c.isLoading() })));
  } catch { return []; }
}
async function chat(cmd) {
  note("CMD " + cmd);
  await win.fill("#typeBox", cmd);
  await win.waitForTimeout(700);
  await win.press("#typeBox", "Enter");
}
async function allowIfAsked() {
  await win.waitForTimeout(2500);
  const btn = win.locator("button.act[data-answer='once']:visible").first();
  if (await btn.count()) { note("Allow once"); await btn.click(); await win.waitForTimeout(1500); }
}
async function tail() {
  const t = await win.evaluate(() => document.body.innerText.slice(-600));
  note("TAIL: " + t.replace(/\n+/g, " | "));
  return t;
}
await win.waitForTimeout(1500);
await chat("2048 game khelo"); await allowIfAsked();
// Wait for real site + board, screenshot stages, let it play.
let sawGame = false, sawPlay = false;
for (let i = 0; i < 70; i++) {
  await win.waitForTimeout(3000);
  const g = await guestInfo();
  const web = g.filter(x => x.type === "webview");
  note(`t+${(i+1)*3}s ` + JSON.stringify(web));
  const t = await tail();
  if (web.some(x => /play2048|nite\.games/.test(x.url)) && !sawGame) { sawGame = true; xshot("01-game-open"); }
  if (/chaal|score/i.test(t)) sawPlay = true;
  if (/nahi khuli|board nahi mila|pakka nahi parh|nahi badla|did not work twice/.test(t)) { note("HONEST FAIL in chat"); break; }
  if (i === 16) xshot("02-playing");
  if (i === 34) xshot("03-playing-later");
  if (/chaal chali|Jeet gaya|Game khatam/.test(t)) { note("PLAY DONE in chat"); break; }
  if (i >= 55 && sawGame) break; // ~165s max, then stop command
}
xshot("04-before-stop");
await chat("2048 game band karo"); await allowIfAsked();
await win.waitForTimeout(6000);
await tail();
xshot("05-stopped");
await win.waitForTimeout(2000);
ff.stdin.write("q");
await new Promise((r) => ff.on("exit", r));
log.sawGame = sawGame; log.sawPlay = sawPlay;
log.finishedAt = new Date().toISOString();
writeFileSync(`${outDir}/proof-log.json`, JSON.stringify(log, null, 2));
note("VIDEO " + video);
await app.close().catch(() => {});
note("DONE");
