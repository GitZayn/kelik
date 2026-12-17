import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-vercel-status-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-vercel-status-proof";
fs.mkdirSync(outDir, { recursive: true });
// Actual Kelik app page + chat; the Chrome/Vercel page layer
// is simulated (no Zain login here). Zain PC proof owed.
let onProject = false; const opened = []; const clicks = [];
const deps = { stepSettleMs: 0,
  openExternal: async (url) => { opened.push(url); },
  browserPage: {
    ensureOpen: async () => ({}),
    snapshot: async () => onProject
      ? { url: "https://vercel.com/team/kelik", title: "kelik",
          text: "kelik Production Deployment Ready kelik.vercel.app" }
      : { url: "https://vercel.com/team", title: "Overview", text: "kelik kelik-studio" },
    clickText: async (label) => { clicks.push(label);
      if (label === "kelik") onProject = true;
      return { clicked: true, verified: true, found: true }; },
  } };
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
await input.fill("Open Vercel, open the kelik project, and tell me the latest deployment status");
await page.keyboard.press("Enter");
await page.waitForFunction(
  () => document.body.innerText.includes("Latest deployment status"), null, { timeout: 60000 });
await page.waitForTimeout(1000);
await page.screenshot({ path: outDir + "/01-vercel-deployment-status.png" });
const body = await page.evaluate(() => document.body.innerText);
console.log("opened:", opened, "clicks:", clicks);
console.log("status reply:", body.includes("Latest deployment status: Ready"));
console.log("page errors:", errors);
await browser.close(); server.close();
