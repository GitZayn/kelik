import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-phases-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
fs.mkdirSync(process.env.KELIK_HOME, { recursive: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-workflow-phases-proof";
fs.mkdirSync(outDir, { recursive: true });
// Actual Kelik app page + chat + executor with task-record wiring.
// Task records persist under KELIK_HOME/.kelik/task-records.json.
// Sandbox (Linux): Zain PC Electron proof after next installer.
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.72",
  (plan) => executePlan(plan, { home: process.env.KELIK_HOME }),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } } });
const url = await listenLocal(server);
const { chromium } = await import("playwright-core");
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 },
  recordVideo: { dir: outDir, size: { width: 1100, height: 850 } } });
const page = await ctx.newPage();
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const input = page.locator("#typeBox").first();
await input.click();
await input.fill("meri disk mein kitni jagah khali hai");
await page.keyboard.press("Enter");
await page.waitForTimeout(6000);
await page.screenshot({ path: outDir + "/01-task-recorded.png" });
const recordsFile = process.env.KELIK_HOME + "/.kelik/task-records.json";
const records = fs.existsSync(recordsFile) ? JSON.parse(fs.readFileSync(recordsFile, "utf8")) : [];
console.log("records:", records.length,
  records.map((r) => `${r.kind}:${r.state}:audit=${r.audit.length}`).join(" | "));
console.log("page errors:", errors);
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter((f) => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[0], outDir + "/kelik-workflow-phases-real.webm");
console.log(records.length && errors === 0 ? "PASS" : "FAIL");
