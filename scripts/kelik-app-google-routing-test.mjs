// Google routing + Chrome pairing persistence proof.
// Real Electron app, fresh HOME (unpaired): Google sign-in
// command must show pairing card, never open Kelik Browser
// Google. Then Settings Chrome section + Repair, pairing
// code, and extension popup (file) screenshots.
import { _electron, chromium } from "playwright-core";
import { mkdirSync, rmSync } from "node:fs";
const out = "/home/hatch/workspace/your_files/kelik-google-routing-2026-12-16";
mkdirSync(out, { recursive: true });
rmSync("/tmp/kelik-home-googlerouting", { recursive: true, force: true });
const app = await _electron.launch({
  executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, HOME: "/tmp/kelik-home-googlerouting" },
  timeout: 60000,
});
const win = await app.firstWindow({ timeout: 60000 });
await win.waitForLoadState("domcontentloaded");
await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  w.setSize(1400, 900); w.setPosition(0, 0); w.show(); w.focus();
});
await win.waitForTimeout(3000);
console.log("app ready", await win.title());
const cmd = "open Google sign in add email misterali164@gmail.com";
await win.fill("#typeBox", cmd);
await win.press("#typeBox", "Enter");
let body = "";
for (let i = 0; i < 60; i++) {
  await win.waitForTimeout(1500);
  body = await win.evaluate(() => document.body.innerText).catch(() => "");
  if (/Make pairing code|pairing/i.test(body) && !/Working\.\.\./.test(body)) break;
  // Permission card may appear first: allow it.
  const allow = await win.evaluate(() => {
    const b = [...document.querySelectorAll("button")]
      .find((x) => /^(allow|approve|yes|ok)/i.test(x.innerText.trim())
        && x.offsetParent !== null);
    if (b) { b.click(); return b.innerText; }
    return "";
  }).catch(() => "");
  if (allow) console.log("permission allowed:", allow);
}
console.log("PAIRING_CARD", /Make pairing code/.test(body));
console.log("SECURE_CARD_OPEN", await win.evaluate(() =>
  document.getElementById("secureCard").style.display === "block").catch(() => false));
console.log("TAIL", body.slice(-900).replace(/\n+/g, " | "));
await win.screenshot({ path: `${out}/01-google-pairing-card.png` });
console.log("01-google-pairing-card");

// Settings: Chrome extension status + Repair + pairing code.
const base = await win.evaluate(() => location.origin);
await win.goto(base + "/settings").catch(() => {});
await win.waitForTimeout(2000);
await win.evaluate(() => {
  const h = [...document.querySelectorAll("h2")]
    .find((x) => /Chrome extension/.test(x.innerText));
  if (h) h.scrollIntoView({ block: "start" });
});
await win.waitForTimeout(600);
console.log("EXT_STATUS", await win.evaluate(() =>
  document.getElementById("extensionStatus")?.innerText || ""));
await win.screenshot({ path: `${out}/02-settings-chrome-extension.png` });
console.log("02-settings-chrome-extension");
await win.evaluate(() => document.getElementById("extensionRepairBtn")?.click());
await win.waitForTimeout(1500);
console.log("REPAIR", await win.evaluate(() =>
  document.getElementById("extensionPairCode")?.innerText || ""));
await win.evaluate(() => document.getElementById("extensionPairBtn")?.click());
await win.waitForTimeout(1500);
const pairText = await win.evaluate(() =>
  document.getElementById("extensionPairCode")?.innerText || "");
console.log("PAIR_CODE_SHOWN", /Pairing code: \d{6}/.test(pairText));
await win.screenshot({ path: `${out}/03-settings-pairing-code-repair.png` });
console.log("03-settings-pairing-code-repair");
await app.close().catch(() => {});

// Extension popup (static file; chrome.* stubbed for visual).
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 340, height: 560 } });
await page.addInitScript(() => {
  window.chrome = { runtime: { sendMessage: async (msg) => {
    if (msg.type === "kelik-status")
      return { paired: true, connected: true, paused: false, needsRepair: false, state: "connected" };
    if (msg.type === "kelik-reconnect") return { ok: true, connected: true };
    return { ok: true };
  } } };
});
await page.goto("file:///home/hatch/workspace/kelik/extension/popup.html");
await page.waitForTimeout(800);
console.log("POPUP_STATUS", await page.evaluate(() =>
  document.getElementById("status").innerText));
await page.screenshot({ path: `${out}/04-extension-popup-connected.png` });
console.log("04-extension-popup-connected");
await browser.close();
process.exit(0);
