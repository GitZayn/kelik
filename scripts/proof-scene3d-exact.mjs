import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-scene3d-proof-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-scene3d-proof";
fs.mkdirSync(outDir, { recursive: true });
// Actual Kelik desktop server + chat. Zain screenshot prompts:
// blue car must be blue; orange cycle must be a cycle, no car.
let settingsData = {};
const server = createKelikDesktopServer(voice, "3.20.72",
  (plan) => executePlan(plan, {}),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } } });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const ask = async (prompt, file) => {
  const input = page.locator("#typeBox").first();
  await input.click(); await input.fill(prompt);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() =>
    document.getElementById("sceneScreen").classList.contains("open") &&
    /verified:/.test(document.getElementById("sceneTitle").textContent),
    null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  const state = await page.evaluate(() => {
    const w = document.getElementById("sceneFrame").contentWindow;
    return { title: document.getElementById("sceneTitle").textContent,
      verified: w.__kelikSceneVerified, objects: w.__kelikSceneObjects, colors: w.__kelikSceneColors };
  });
  console.log(prompt, JSON.stringify(state));
  await page.screenshot({ path: outDir + "/" + file });
  await page.locator("#sceneBack").click();
  await page.waitForTimeout(600);
  return state;
};
const blue = await ask("Neelay rang ki car, sadak, darakht aur ghar ki 3D duniya banao", "01-blue-car.png");
const cycle = await ask("Orange rang cycle, sadak, darakht aur ghar ki 3D duniya banao", "02-orange-cycle.png");
console.log("errors:", errors);
await browser.close(); server.close();
const ok = blue.verified && (blue.colors.car || []).every((c) => c === 0x2878ff) &&
  cycle.verified && cycle.objects.cycle >= 1 && !cycle.objects.car &&
  (cycle.colors.cycle || []).every((c) => c === 0xff8500) && !errors;
if (!ok) process.exit(1);
