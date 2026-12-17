import { createRequire } from "node:module";
import fs from "node:fs";
import { EventEmitter } from "node:events";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-open-type-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } =
  require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-open-type-proof";
fs.mkdirSync(outDir, { recursive: true });
// Actual Kelik app page + chat. The Windows PC layer is
// simulated (this computer is Linux): spawn/tasklist/SendKeys
// are mocked, window text read-back returns the exact text.
// Zain PC Electron proof still owed after next installer.
const decode = (a) => {
  const i = a.indexOf("-EncodedCommand");
  return i >= 0 && a[i + 1]
    ? Buffer.from(a[i + 1], "base64").toString("utf16le") : a.join(" ");
};
const typedScripts = [];
const deps = {
  platform: "win32", typeDelayMs: 0,
  spawn: () => {
    const c = new EventEmitter(); c.unref = () => {};
    queueMicrotask(() => c.emit("spawn")); return c;
  },
  execFile: (f, a, _o, cb) => {
    const script = decode(a);
    if (script.includes("SendKeys")) typedScripts.push(script);
    cb(null, script.includes("SendKeys") ? "KELIK_TYPED"
      : (f + " " + a.join(" ")).includes("tasklist")
        ? "notepad.exe 1234 Console 1 14,348 K" : "", "");
  },
  readWindowText: async () => "Kelik is working",
};
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.72",
  (plan) => executePlan(plan, deps),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } } });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const input = page.locator("#typeBox").first();
await input.click();
await input.fill("Open Notepad on my PC and type: Kelik is working");
await page.keyboard.press("Enter");
await page.waitForFunction(
  () => document.body.innerText.includes("typed that in"), null, { timeout: 60000 });
await page.waitForTimeout(1000);
await page.screenshot({ path: outDir + "/01-open-and-type-exact.png" });
const body = await page.evaluate(() => document.body.innerText);
console.log("reply typed:", body.includes("typed that in"));
console.log("typed script exact:", typedScripts.some((s) => s.includes("Kelik is working")));
console.log("typed script hello:", typedScripts.some((s) => s.includes("'hello'")));
console.log("errors:", errors);
await browser.close(); server.close();
if (!typedScripts.some((s) => s.includes("Kelik is working")) || errors) process.exit(1);
