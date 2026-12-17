// Real Live Mode proof: actual Kelik desktop app, chat commands,
// REAL live website (Wikipedia) in Kelik Browser side panel,
// annotation on real target, cursor click/type, verification,
// Take control pause + Give control resume. No fixture/local page.
// Sandbox note: launch flag --ignore-certificate-errors is only
// for the sandbox egress proxy CA, not shipped app behaviour.
import { _electron } from "playwright-core";
import { mkdirSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
const outDir = "/home/hatch/workspace/your_files/kelik-skydive-proof";
mkdirSync(outDir, { recursive: true });
const app = await _electron.launch({
  executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "--ignore-certificate-errors", "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, DISPLAY: ":99", HOME: "/tmp/kelik-home-record2" },
  timeout: 60000,
});
const win = await app.firstWindow({ timeout: 60000 });
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  w.setSize(1600, 1000); w.setPosition(0, 0); w.show(); w.focus();
});
await win.waitForTimeout(3000);
console.log("ready", await win.title());
const video = `${outDir}/kelik-live-mode-real-wikipedia.mkv`;
const ff = spawn("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1600x1000",
  "-framerate", "12", "-i", ":99", "-c:v", "libx264", "-pix_fmt", "yuv420p",
  "-preset", "veryfast", video], { stdio: ["pipe", "ignore", "ignore"] });
function xshot(label) {
  try { execFileSync("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1600x1000",
    "-i", ":99", "-frames:v", "1", `${outDir}/real-${label}.png`], { stdio: "ignore" }); }
  catch { console.log("xshot fail", label); }
}
async function guestInfo() {
  return app.evaluate(({ webContents }) =>
    webContents.getAllWebContents().map((c) => ({ type: c.getType(), url: c.getURL(), title: c.getTitle(), loading: c.isLoading() })));
}
async function chat(cmd) {
  console.log("CMD", cmd);
  await win.fill("#typeBox", cmd);
  await win.waitForTimeout(700);
  await win.press("#typeBox", "Enter");
}
async function allowIfAsked() {
  await win.waitForTimeout(2500);
  const btn = win.locator("button.act[data-answer='once']:visible").first();
  if (await btn.count()) { console.log("Allow once"); await btn.click(); await win.waitForTimeout(1500); }
}
async function tail() {
  const t = await win.evaluate(() => document.body.innerText.slice(-500));
  console.log("TAIL:", t.replace(/\n+/g, " | "));
  return t;
}
async function panelButton(text) {
  const ok = await app.evaluate(async ({ webContents }, label) => {
    const panel = webContents.getAllWebContents().find(c => c.getURL().includes("/browser"));
    if (!panel) return false;
    return panel.executeJavaScript(
      "(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===" +
      JSON.stringify(label) + "); if(!b) return false; b.click(); return true; })()");
  }, text);
  console.log("panel button", text, ok);
  await win.waitForTimeout(2000);
  return ok;
}
await win.waitForTimeout(1500);
await chat("live mode chalao"); await allowIfAsked(); await tail();
await chat("open en.wikipedia.org"); await allowIfAsked();
for (let i = 0; i < 20; i++) {
  await win.waitForTimeout(3000);
  const g = await guestInfo();
  console.log(`open t+${(i+1)*3}`, JSON.stringify(g.filter(x => x.type === "webview")));
  if (g.some(x => x.type === "webview" && /wikipedia/i.test(x.title) && !x.loading)) break;
}
await win.waitForTimeout(2500); xshot("wikipedia-open"); await tail();
await chat("type Pakistan in the search box"); await allowIfAsked();
for (let i = 0; i < 25; i++) {
  await win.waitForTimeout(3000);
  const g = await guestInfo();
  console.log(`search t+${(i+1)*3}`, JSON.stringify(g.filter(x => x.type === "webview")));
  const t = await tail();
  if (/Results are on screen/.test(t)) break;
}
await win.waitForTimeout(3000); xshot("pakistan-article");
await panelButton("Take control");
xshot("take-control");
await chat("type Lahore in the search box"); await allowIfAsked();
await win.waitForTimeout(5000); await tail(); xshot("paused");
await panelButton("Give control to Kelik");
await chat("open en.wikipedia.org"); await allowIfAsked();
for (let i = 0; i < 15; i++) {
  await win.waitForTimeout(3000);
  const g = await guestInfo();
  if (g.some(x => x.type === "webview" && x.title === "Wikipedia" && !x.loading)) break;
}
await win.waitForTimeout(2000);
await chat("type Karachi in the search box"); await allowIfAsked();
for (let i = 0; i < 25; i++) {
  await win.waitForTimeout(3000);
  const g = await guestInfo();
  console.log(`lahore t+${(i+1)*3}`, JSON.stringify(g.filter(x => x.type === "webview")));
  const t = await tail();
  if ((g.some(x => /Karachi/i.test(x.url)) && /Results are on screen/.test(t)) || /did not work/.test(t)) break;
}
await win.waitForTimeout(3000); xshot("lahore-article");
await chat("live mode band karo"); await allowIfAsked(); await tail();
await win.waitForTimeout(2500);
ff.stdin.write("q");
await new Promise((r) => ff.on("exit", r));
console.log("VIDEO", video);
await app.close().catch(() => {});
console.log("DONE");
