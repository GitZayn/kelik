// Mechanics-only app test (NOT final proof, no website chosen):
// local fixture login page + dummy password + mock accounts
// vision server. Final proof waits for Zain's live website.
import { _electron } from "playwright-core";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import http from "node:http";

const outDir = "/home/hatch/workspace/your_files/kelik-secure-image-mechanics-2026-12-16";
mkdirSync(outDir, { recursive: true });

const fixture = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html" });
  res.end(`<html><body style="font-family:sans-serif;padding:40px">
    <h1>Log in</h1>
    <label>Email <input type="email" name="email" placeholder="Email address" style="display:block;width:320px;height:36px;margin:8px 0"></label>
    <label>Password <input type="password" name="password" placeholder="Password" style="display:block;width:320px;height:36px;margin:8px 0"></label>
    <button type="submit" style="width:320px;height:40px">Log in</button></body></html>`);
});
await new Promise((r) => fixture.listen(0, "127.0.0.1", r));
const fixtureUrl = `http://127.0.0.1:${fixture.address().port}/login`;

const vision = http.createServer((req, res) => {
  let b = "";
  req.on("data", (c) => { b += c; });
  req.on("end", () => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, model: "Kelik",
      answer: "A white sign with a black border. Text in the image: KELIK TEST 123" }));
  });
});
await new Promise((r) => vision.listen(0, "127.0.0.1", r));
const visionUrl = `http://127.0.0.1:${vision.address().port}`;

const app = await _electron.launch({
  executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "--ignore-certificate-errors", "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, HOME: "/tmp/kelik-home-securemech", KELIK_ACCOUNTS_URL: visionUrl },
  timeout: 60000,
});
const win = await app.firstWindow({ timeout: 60000 });
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  w.setSize(1600, 1000); w.setPosition(0, 0); w.show(); w.focus();
});
await win.waitForTimeout(3000);
function xshot(name) {
  try { execFileSync("ffmpeg", ["-y", "-f", "x11grab", "-video_size", "1600x1000",
    "-i", process.env.DISPLAY || ":99", "-frames:v", "1", `${outDir}/${name}`], { stdio: "ignore" }); }
  catch (e) { console.log("xshot fail", e.message); }
}
async function waitChat(substr, ms = 90000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const body = await win.evaluate(() => document.body.innerText).catch(() => "");
    if (body.includes(substr)) return body;
    await win.waitForTimeout(1500);
  }
  return await win.evaluate(() => document.body.innerText).catch(() => "");
}

// 1) Image attach -> vision route answer.
await win.setInputFiles("#attachInput", `${outDir}/test-image.png`);
await win.waitForTimeout(1000);
await win.fill("#typeBox", "what is written in this image");
await win.press("#typeBox", "Enter");
let body = await waitChat("KELIK TEST 123");
console.log("IMAGE_OK", body.includes("KELIK TEST 123"));
xshot("kelik-app-image-read.png");

// 2) Local fixture login: fill email, secure card, dummy password.
await win.click("#openBrowser").catch(() => {});
await win.waitForTimeout(4000);
await app.evaluate(async ({ webContents }, url) => {
  for (const wc of webContents.getAllWebContents()) {
    if (/google\.com/.test(wc.getURL())) { await wc.loadURL(url); return wc.getURL(); }
  }
  return "";
}, fixtureUrl);
await win.waitForTimeout(3000);
const cmd = "add this email in login box dont add password test@example.com";
await win.fill("#typeBox", cmd);
await win.press("#typeBox", "Enter");
body = await waitChat("secure card", 120000);
console.log("CARD_REPLY", /secure card/.test(body));
await win.waitForTimeout(2500);
const cardVisible = await win.evaluate(() =>
  document.getElementById("secureCard").style.display === "block");
console.log("CARD_VISIBLE", cardVisible);
xshot("kelik-app-secure-card-bottom-left.png");
await win.fill("#secureInput", "dummy-pass-123");
await win.click("#secureBrowser");
body = await waitChat("Password field mein bhar diya", 60000);
console.log("PASSWORD_FILLED_REPLY", body.includes("Password field mein bhar diya"));
await win.waitForTimeout(1500);
xshot("kelik-app-password-filled-masked.png");
const guest = await app.evaluate(async ({ webContents }) => {
  const out = [];
  for (const wc of webContents.getAllWebContents()) {
    try {
      const v = await wc.executeJavaScript(
        "(()=>{const e=document.querySelector('input[type=email]');const p=document.querySelector('input[type=password]');return e&&p?{email:e.value,pwLen:p.value.length,pwType:p.type}:null})()");
      if (v) out.push(v);
    } catch {}
  }
  return out;
});
console.log("GUEST_STATE", JSON.stringify(guest));
console.log("CHAT_HAS_PASSWORD", body.includes("dummy-pass-123"));
await app.close().catch(() => {});
fixture.close(); vision.close();
process.exit(0);
