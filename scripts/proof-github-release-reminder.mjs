import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-gh-rem-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-github-reminder-proof";
fs.mkdirSync(outDir, { recursive: true });
// Actual Kelik app page + chat + server tick/API/UI poll.
// GitHub page layer simulated (no Zain login here); reminder
// delivery itself is real (server tick -> API -> chat bubble).
let stage = "home"; const clicks = []; const hostNotes = [];
const RELEASE = { url: "https://github.com/GitZayn/kelik/releases/tag/v3.20.72",
  title: "Release Kelik 3.20.72",
  text: "GitZayn kelik Code Releases Latest v3.20.72 Assets Kelik-Setup-3.20.72.exe kelik-3.20.72.vsix Source code (zip)" };
const deps = { stepSettleMs: 0, openExternal: async () => {},
  browserPage: { ensureOpen: async () => ({}),
    snapshot: async () => stage === "release" ? RELEASE
      : stage === "repo" ? { url: "https://github.com/GitZayn/kelik", title: "GitZayn/kelik", text: "kelik Code Releases v3.20.72" }
      : { url: "https://github.com", title: "GitHub", text: "Change is constant kelik" },
    clickText: async (label) => { clicks.push(label);
      if (label === "kelik") stage = "repo";
      if (label === "Releases") stage = "release";
      return { clicked: true, verified: true, found: true }; } } };
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.72",
  (plan) => executePlan(plan, deps),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } },
    onReminder: (n) => hostNotes.push(n) });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 },
  recordVideo: { dir: outDir, size: { width: 1100, height: 850 } } });
const page = await ctx.newPage();
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const input = page.locator("#typeBox").first();
await input.click();
await input.fill("Open GitHub, open the kelik repository, open the latest release, and tell me the version and what files are attached");
await page.keyboard.press("Enter");
await page.waitForFunction(() => document.body.innerText.includes("Attached files"), null, { timeout: 60000 });
await page.screenshot({ path: outDir + "/01-github-release.png" });
await input.click();
await input.fill("5 second baad yaad dilao ke paani peena hai");
await page.keyboard.press("Enter");
await page.waitForFunction(() => document.body.innerText.includes("Reminder: paani peena hai"), null, { timeout: 40000 });
await page.waitForTimeout(800);
await page.screenshot({ path: outDir + "/02-reminder-delivered.png" });
const body = await page.evaluate(() => document.body.innerText);
console.log("clicks:", clicks);
console.log("release reply:", body.includes("v3.20.72") && body.includes("Kelik-Setup-3.20.72.exe"));
console.log("reminder bubble:", body.includes("Reminder: paani peena hai"));
console.log("host onReminder notes:", hostNotes.length);
console.log("page errors:", errors);
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter((f) => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[0], outDir + "/kelik-github-reminder-real.webm");
console.log("video:", fs.readdirSync(outDir));
