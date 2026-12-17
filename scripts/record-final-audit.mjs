import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-final-record-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-final-audit-2026-12-17";
fs.mkdirSync(outDir, { recursive: true });
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.71", (plan) => executePlan(plan, {}), { settings: { load: () => settingsData, save: (v) => { settingsData = v; } } });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox","--use-gl=angle","--use-angle=swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 }, recordVideo: { dir: outDir, size: { width: 1100, height: 850 } } });
const page = await ctx.newPage();
let errors = 0; page.on("pageerror", e => { errors++; console.log("PAGEERROR", String(e).slice(0,200)); });
await page.goto(url, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
// chat: love you must be conversation, no mouse
const input = page.locator("#typeBox").first();
await input.click(); await input.fill("love you"); await page.keyboard.press("Enter"); await page.waitForTimeout(2500);
console.log("chat text:", (await page.locator("body").innerText()).slice(-600));
// memory
await input.fill("mera naam Zain hai"); await page.keyboard.press("Enter"); await page.waitForTimeout(2000);
await input.fill("mera naam kya hai"); await page.keyboard.press("Enter"); await page.waitForTimeout(2000);
// games chess click
await page.evaluate(() => window.kelikOpenGames()); await page.waitForTimeout(800);
await page.locator("[data-move='start:chess']").click(); await page.waitForTimeout(800);
await page.locator("[data-move='e2']").click(); await page.waitForTimeout(600);
await page.locator("[data-move='e4']").click(); await page.waitForTimeout(2500);
console.log("chess:", (await page.locator("#gameStatus").innerText()).slice(0,140));
await page.evaluate(() => document.getElementById("gameScreen").classList.remove("open"));
// 3d scene via chat API then show
const scene = await page.evaluate(async () => { const r = await fetch("/api/voice", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({text:"3d car in road near school banao"}) }); return r.json(); });
console.log("scene:", scene.scene && scene.scene.template);
await page.evaluate((s) => { const ss=document.getElementById("sceneScreen"); ss.classList.add("open"); document.getElementById("sceneTitle").textContent=s.title; document.getElementById("sceneFrame").srcdoc=s.html; }, scene.scene);
await page.waitForTimeout(7000); const fr=page.frames().find(f=>f!==page.mainFrame()); console.log("scene registry:", fr?JSON.stringify(await fr.evaluate(()=>({ready:window.__kelikSceneReady,verified:window.__kelikSceneVerified,objects:window.__kelikSceneObjects}))):null);
console.log("errors:", errors);
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter(f=>f.endsWith(".webm"));
console.log("videos:", vids);
if (vids.length) fs.renameSync(outDir+"/"+vids[vids.length-1], outDir+"/kelik-final-real.webm");
