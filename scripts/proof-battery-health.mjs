import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-battery-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } =
  require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-battery-proof";
fs.mkdirSync(outDir, { recursive: true });
// Actual Kelik app page + chat + executor. Windows layer and
// backend search are simulated (this computer is Linux, no
// battery): WMI returns design 50Wh / full 42Wh, hidden
// search returns the powercfg method. Nothing may be typed
// into Windows search (no SendKeys/keybd_event). Second run
// must reuse the learned method with no second search.
// Zain PC Electron proof still owed after next installer.
const PROMPT = "Find how to check my Windows battery health report, do it on my PC, and tell me the battery capacity";
const ran = [];
let searches = 0;
const deps = {
  platform: "win32",
  execFile: (f, a, _o, cb) => {
    ran.push(`${f} ${a.join(" ")}`);
    cb(null, f === "powershell.exe" ? "50000|42000|87\n" : "", "");
  },
  webSearch: async () => {
    searches++;
    return { ok: true, answer: "Run powercfg /batteryreport and read Design Capacity and Full Charge Capacity." };
  },
};
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.72",
  (plan) => executePlan(plan, deps),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } },
    webAnswer: deps.webSearch });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const ask = async (nth) => {
  const input = page.locator("#typeBox").first();
  await input.click();
  await input.fill(PROMPT);
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    (n) => (document.body.innerText.match(/Battery health is 84%/g) || []).length >= n,
    nth, { timeout: 60000 });
  await page.waitForTimeout(800);
};
await ask(1);
await page.screenshot({ path: outDir + "/01-battery-health.png" });
const searchesAfterFirst = searches;
await ask(2);
await page.screenshot({ path: outDir + "/02-battery-learned-reuse.png" });
const body = await page.evaluate(() => document.body.innerText);
console.log("health answered x2:", (body.match(/Battery health is 84%/g) || []).length);
console.log("searches first/second:", searchesAfterFirst, searches);
console.log("typed into windows search:", ran.some((c) => /SendKeys|keybd_event/.test(c)));
console.log("errors:", errors);
await browser.close(); server.close();
if (searchesAfterFirst !== 1 || searches !== 1 || errors
  || ran.some((c) => /SendKeys|keybd_event/.test(c))) process.exit(1);
