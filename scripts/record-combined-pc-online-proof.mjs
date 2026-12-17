import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-combined-record-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { answerFromWeb } = require("/home/hatch/workspace/kelik/dist/agent/web-answer.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-combined-pc-online-proof";
fs.mkdirSync(outDir, { recursive: true });
// Zain PC values from his screenshot (channel 1, signal 91%);
// netsh is mocked because this sandbox has no Windows Wi-Fi —
// the Kelik app, chat, executor and internet search are real.
const NETSH = "    Name : Wi-Fi\n    State : connected\n    SSID : You can't see me\n    BSSID : c0:3e:50:86:ce:c8\n    Channel : 1\n    Signal : 91%\n";
const NETWORKS = "SSID 1 : You can't see me\n Channel : 1\nSSID 2 : NeighbourOne\n Channel : 1\nSSID 3 : NeighbourTwo\n Channel : 3\nSSID 4 : FarAway\n Channel : 11\n";
const queries = [];
const execFile = (file, args, _o, cb) => {
  if (file === "netsh.exe" && args.includes("interfaces")) cb(null, NETSH, "");
  else if (file === "netsh.exe" && args.includes("networks")) cb(null, NETWORKS, "");
  else cb(new Error("mock"), "", "");
  return {};
};
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.72",
  (plan) => executePlan(plan, { platform: "win32", execFile,
    webSearch: async (q) => { queries.push(q); return answerFromWeb(q); } }),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } } });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 }, recordVideo: { dir: outDir, size: { width: 1100, height: 850 } } });
const page = await ctx.newPage();
let errors = 0; page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
await page.screenshot({ path: outDir + "/01-kelik-home.png" });
const input = page.locator("#typeBox").first();
await input.click();
await input.fill("Check my Wi-Fi channel on my PC, search online, and tell me if this channel is crowded or clear.");
await page.keyboard.press("Enter");
await page.waitForFunction(() => document.body.innerText.includes("Online check:"), null, { timeout: 90000 });
await page.waitForTimeout(2000);
const body = await page.evaluate(() => document.body.innerText);
console.log("REPLY SNIPPET:", body.slice(body.indexOf("Your Wi-Fi"), body.indexOf("Your Wi-Fi") + 700));
console.log("QUERIES SENT ONLINE:", JSON.stringify(queries));
console.log("SSID IN QUERY:", queries.some((q) => q.includes("can't see") || q.includes("c0:3e")));
console.log("errors:", errors);
await page.screenshot({ path: outDir + "/02-combined-answer.png" });
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter((f) => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[vids.length - 1], outDir + "/kelik-combined-pc-online-real.webm");
console.log("videos:", vids);
