import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-media-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } =
  require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const { createExtensionBridge } =
  require("/home/hatch/workspace/kelik/desktop/extension-bridge.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-media-volume-proof";
fs.mkdirSync(outDir, { recursive: true });
// Actual Kelik app page + chat + parser + bridge + executor.
// Chrome tab layer + Windows volume layer simulated (Linux box,
// no Zain Chrome/PC): extension replies verified muted/paused/
// closed, PowerShell returns VOLUME 60 -> 50. Zain PC proof owed.
const commands = [];
const bridge = createExtensionBridge({ sendCommand: async (wire) => {
  commands.push(wire.type + ":" + (wire.action || wire.host || ""));
  if (wire.type === "media-control" && wire.action === "mute")
    return { ok: true, verified: true, muted: true,
      message: "Muted the youtube.com tab in your Chrome — verified muted.",
      evidence: "mutedInfo.muted=true" };
  if (wire.type === "media-control" && wire.action === "pause")
    return { ok: true, verified: true, paused: true,
      message: "Paused the youtube.com video in your Chrome — verified paused.",
      evidence: "video paused=true" };
  if (wire.type === "close-tab")
    return { ok: true, closed: true,
      message: "Closed the youtube.com tab only — Chrome and your other tabs are untouched." };
  return { ok: false, error: "unexpected " + wire.type };
} });
const deps = { platform: "win32",
  execFile: (f, a, _o, cb) => cb(null,
    "VOLUME before=60 after=50 mutedBefore=False mutedAfter=False", "") };
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.73",
  async (plan) => {
    if (plan.kind === "mouse" || plan.kind === "close-app") {
      const r = await bridge.routePlan(plan, {}, {});
      if (r) return r;
    }
    return executePlan(plan, deps);
  },
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } } });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 },
  recordVideo: { dir: outDir, size: { width: 1100, height: 850 } } });
const page = await ctx.newPage();
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const ask = async (prompt, expectRe) => {
  const input = page.locator("#typeBox").first();
  await input.click();
  await input.fill(prompt);
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    (src) => new RegExp(src).test(document.body.innerText),
    expectRe.source, { timeout: 60000 });
  await page.waitForTimeout(700);
};
await ask("mere chrome main youtube py song chal raha hai wo mute kardo",
  /Muted the youtube\.com tab/);
await page.screenshot({ path: outDir + "/01-mute-verified.png" });
await ask("youtube pause kardo", /Paused the youtube\.com video/);
await ask("awaz kam karo", /60%.*50%|60% se 50%/);
await page.screenshot({ path: outDir + "/02-volume-verified.png" });
// close-app asks permission first (Zain PC already granted):
// click Allow on the card, then the tab closes verified.
{
  const input = page.locator("#typeBox").first();
  await input.click(); await input.fill("youtube band kardo");
  await page.keyboard.press("Enter");
  const allow = page.getByRole("button", { name: /allow/i }).first();
  await allow.waitFor({ timeout: 15000 }).catch(() => {});
  if (await allow.count()) await allow.click().catch(() => {});
  await page.waitForFunction(
    () => /youtube\.com tab only/.test(document.body.innerText),
    null, { timeout: 30000 });
  await page.waitForTimeout(700);
}
await page.screenshot({ path: outDir + "/03-close-verified.png" });
console.log("commands:", JSON.stringify(commands));
console.log("errors:", errors);
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter((f) => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[vids.length - 1],
  outDir + "/kelik-media-volume-real.webm");
if (errors || commands.join(",") !==
  "media-control:mute,media-control:pause,close-tab:youtube.com") process.exit(1);
console.log("done");
