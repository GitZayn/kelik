// Redesign C screenshots: every screen, desktop + 390.
import { _electron, chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const out = "/home/hatch/workspace/your_files/kelik-redesign-c-screens";
mkdirSync(out, { recursive: true });
const app = await _electron.launch({
  executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, HOME: "/tmp/kelik-home-redesignc" },
  timeout: 60000,
});
const win = await app.firstWindow({ timeout: 60000 });
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1400, 900); w.show(); });
await win.waitForTimeout(2500);
const shot = async (n) => { await win.screenshot({ path: `${out}/${n}.png` }); console.log(n); };
// chat empty state + bubbles injected for visual check
await win.evaluate(() => {
  const log = document.getElementById("log");
  log.innerHTML = '<div class="bubble user"><span class="who">You</span>Open Facebook and add this email in the login box</div><div class="bubble agent"><span class="who">Kelik</span>Done, email filled. Add your password in the secure card.</div>';
});
await shot("01-chat-desktop");
await win.evaluate(() => document.getElementById("chatsBtn").click());
await win.waitForTimeout(600); await shot("02-sidebar");
await win.evaluate(() => { document.body.classList.remove("sidebar-open"); const c = document.getElementById("secureCard"); c.style.display = "block"; document.body.classList.add("card-open"); });
await win.waitForTimeout(400); await shot("03-secure-card");
await win.evaluate(() => { document.getElementById("secureCard").style.display = "none"; document.getElementById("card").style.display = "block"; document.getElementById("cardText").textContent = "Kelik wants to use your browser to open facebook.com"; });
await win.waitForTimeout(400); await shot("04-permission-card");
await win.evaluate(() => { document.getElementById("card").style.display = "none"; document.body.classList.remove("card-open"); document.getElementById("mascot").dataset.state = "listening"; document.getElementById("mic").classList.add("listening"); });
await shot("05-call-listening");
// browser pane
await win.evaluate(() => document.getElementById("openBrowser").click()).catch(() => {});
await win.waitForTimeout(3500); await shot("06-browser-pane");
// settings + login (same origin)
const base = await win.evaluate(() => location.origin);
await win.goto(base + "/settings").catch(() => {});
await win.waitForTimeout(1500); await shot("07-settings");
for (const p of ["/login", "/account", "/accounts"]) {
  const r = await win.goto(base + p).catch(() => null);
  if (r && r.ok()) { await win.waitForTimeout(1200); await shot("08-login"); break; }
}
// mobile 390 chat
await win.goto(base + "/").catch(() => {});
await win.evaluate(() => { document.documentElement.style.setProperty("--kelik-panel-w","0px"); document.body.classList.remove("sidebar-open","card-open"); });
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(390, 844));
await win.waitForTimeout(1500); await shot("09-chat-mobile-390");
await app.close();
// web agent
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto("file:///home/hatch/workspace/zarvik/site-v2/dist/agent.html").catch(() => {});
await page.waitForTimeout(2000);
await page.screenshot({ path: `${out}/10-web-agent.png` }); console.log("10-web-agent");
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/11-web-agent-390.png` }); console.log("11-web-agent-390");
await browser.close();
