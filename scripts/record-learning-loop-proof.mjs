import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-learning-loop-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { answerFromWeb } = require("/home/hatch/workspace/kelik/dist/agent/web-answer.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const learned = require("/home/hatch/workspace/kelik/desktop/learned-solutions.cjs");
const skillsModule = require("/home/hatch/workspace/kelik/desktop/skills.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-learning-loop-proof";
fs.mkdirSync(outDir, { recursive: true });
// Real Kelik app + chat + executor + REAL backend internet
// search. Only the Windows GPU layer is mocked (this sandbox
// is Linux): PowerShell Win32_VideoController returns one card.
const library = learned.createLibrary({ store: learned.memoryStore() });
const skills = skillsModule.createSkills({ store: skillsModule.memoryStore(), library });
let searches = 0;
const execFile = (file, args, _o, cb) => {
  if (file === "powershell.exe")
    cb(null, "NVIDIA GeForce GTX 1650|32.0.15.6094|2024-08-14\n", "");
  else cb(new Error("mock"), "", "");
  return {};
};
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.72",
  (plan) => executePlan(plan, { platform: "win32", execFile }),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } },
    skills, learnedLibrary: library,
    webAnswer: async (q) => { searches += 1; return answerFromWeb(q); } });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 },
  recordVideo: { dir: outDir, size: { width: 1100, height: 850 } } });
const page = await ctx.newPage();
let errors = 0; page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
const ask = async (text, needle) => {
  const input = page.locator("#typeBox").first();
  await input.click(); await input.fill(text);
  await page.keyboard.press("Enter");
  const before = await page.evaluate(
    (n) => document.body.innerText.split(n).length - 1, needle);
  await page.waitForFunction(
    ([n, b]) => document.body.innerText.split(n).length - 1 >= b + 1,
    [needle, before], { timeout: 120000 }).catch(async () => {
      console.log("WAIT FAILED for", needle);
      console.log((await page.evaluate(() => document.body.innerText)).slice(-1500));
      throw new Error("wait failed: " + needle);
    });
  await page.waitForTimeout(1500);
};
await ask("gpu check karo batao", "GTX 1650");
const searchesAfterFirst = searches;
console.log("first run searches:", searchesAfterFirst);
console.log("learned entries:", JSON.stringify(library.list().map(
  (e) => ({ status: e.status, method: e.method.slice(0, 120), ok: e.successCount }))));
await page.screenshot({ path: outDir + "/01-first-search-learned.png" });
await ask("gpu check karo batao", "Seekha hua tareeqa use kiya");
console.log("second run searches:", searches, "(must equal first:", searchesAfterFirst, ")");
const body = await page.evaluate(() => document.body.innerText);
console.log("seekha line:", body.includes("Seekha hua tareeqa use kiya"));
console.log("skill:", JSON.stringify(skills.list().map(
  (s) => ({ name: s.name, method: (s.method || "").slice(0, 100), ok: s.successCount }))));
console.log("errors:", errors);
await page.screenshot({ path: outDir + "/02-second-run-learned.png" });
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter((f) => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[vids.length - 1],
  outDir + "/kelik-learning-loop-real.webm");
console.log("videos:", vids);
if (searches !== searchesAfterFirst || searchesAfterFirst === 0 || errors
    || !body.includes("Seekha hua tareeqa use kiya")) process.exit(1);
