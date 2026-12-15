// Zain 2026-12-16: Google Sign in, email, dummy wrong password
// via secure card, sign-in attempt. Real Electron app, live
// google.com via proxy. Dummy password never logged/printed.
import { _electron } from "playwright-core";
import { mkdirSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
const outDir = "/home/hatch/workspace/your_files/kelik-google-signin-proof-2026-12-16";
mkdirSync(outDir, { recursive: true });
const app = await _electron.launch({
  executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "--ignore-certificate-errors",
    "--proxy-server=http://hatch-egress-proxy:3128",
    "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, HOME: "/tmp/kelik-home-googlesignin" },
  timeout: 60000,
});
const win = await app.firstWindow({ timeout: 60000 });
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  w.setSize(1600, 1000); w.setPosition(0, 0); w.show(); w.focus();
});
await win.waitForTimeout(3000);
console.log("app ready", await win.title());
const video = `${outDir}/kelik-app-google-signin-proof.mp4`;
const ff = spawn("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1600x1000",
  "-framerate", "10", "-i", process.env.DISPLAY || ":99",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", video],
  { stdio: ["pipe", "ignore", "ignore"] });
function xshot(label) {
  try {
    execFileSync("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1600x1000",
      "-i", process.env.DISPLAY || ":99", "-frames:v", "1",
      `${outDir}/kelik-app-google-signin-${label}-x11.png`], { stdio: "ignore" });
  } catch (e) { console.log("xshot fail", e.message); }
}
async function bodyText() {
  return win.evaluate(() => document.body.innerText).catch(() => "");
}
async function guestState() {
  return app.evaluate(async ({ webContents }) => {
    const out = [];
    for (const wc of webContents.getAllWebContents()) {
      try {
        const v = await wc.executeJavaScript(
          "(()=>{const e=document.querySelector('input[type=email]');"
          + "const p=document.querySelector('input[type=password]');"
          + "return {url:location.href,title:document.title,"
          + "email:e?e.value:null,pwLen:p?p.value.length:null,"
          + "text:(document.body?document.body.innerText:'').slice(0,600)}})()");
        if (v && /google|accounts/.test(v.url)) out.push(v);
      } catch {}
    }
    return out;
  }).catch(() => []);
}

const cmd = "open Google sign in add email misterali164@gmail.com";
console.log("CMD", cmd);
await win.fill("#typeBox", cmd);
await win.press("#typeBox", "Enter");

// Wait for secure card or a finished reply without card.
const start = Date.now();
let cardSeen = false;
while (Date.now() - start < 180000) {
  await win.waitForTimeout(2000);
  const body = await bodyText();
  cardSeen = await win.evaluate(() =>
    document.getElementById("secureCard").style.display === "block")
    .catch(() => false);
  if (cardSeen) break;
  if (!/Working\.\.\./.test(body) && Date.now() - start > 20000) {
    await win.waitForTimeout(3000);
    const b2 = await bodyText();
    cardSeen = await win.evaluate(() =>
      document.getElementById("secureCard").style.display === "block")
      .catch(() => false);
    if (cardSeen || !/Working\.\.\./.test(b2)) break;
  }
}
console.log("CARD_SEEN", cardSeen);
console.log("GUEST_BEFORE_PW", JSON.stringify(await guestState()));
xshot("card");
let finalBody = await bodyText();
if (cardSeen) {
  const dummy = "wrong-dummy-" + Math.random().toString(36).slice(2, 8);
  await win.fill("#secureInput", dummy);
  await win.click("#secureBrowser");
  const s2 = Date.now();
  while (Date.now() - s2 < 90000) {
    await win.waitForTimeout(2000);
    finalBody = await bodyText();
    if (!/Working\.\.\./.test(finalBody)
        && /sign in try|bhar diya|nahi mila|nahi bhar/.test(finalBody)) break;
  }
  await win.waitForTimeout(6000); // site verdict (wrong pw / captcha)
  console.log("CHAT_HAS_DUMMY", finalBody.includes(dummy));
}
xshot("result");
await win.screenshot({ path: `${outDir}/kelik-app-google-signin-result.png` })
  .catch(() => {});
console.log("GUEST_AFTER", JSON.stringify(await guestState()));
console.log("FINAL_TAIL",
  (await bodyText()).slice(-1200).replace(/\n+/g, " | "));
ff.stdin.write("q");
await new Promise((r) => ff.on("exit", r));
console.log("VIDEO", video);
await app.close().catch(() => {});
process.exit(0);
