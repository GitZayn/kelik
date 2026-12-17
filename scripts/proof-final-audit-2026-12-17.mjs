import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-final-proof-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-final-audit-proof";
fs.mkdirSync(outDir, { recursive: true });
const server = createKelikDesktopServer(voice, "proof", (plan) => executePlan(plan, {}), {});
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 950 } });
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1000);
// Games menu on separate screen, click-only
await page.evaluate(() => window.kelikOpenGames());
await page.waitForTimeout(700);
console.log("menu start buttons:", await page.locator("#gameBoard [data-move^='start:']").count());
console.log("gameScreen open:", await page.locator("#gameScreen.open").count());
await page.screenshot({ path: outDir + "/01-games-menu.png" });
// Chess: level click + piece click shows legal dots, then move click
await page.locator("[data-move='start:chess']").click();
await page.waitForTimeout(600);
await page.locator("[data-move='level:hard']").click();
await page.waitForTimeout(600);
await page.locator("[data-move='e2']").click();
await page.waitForTimeout(600);
console.log("chess status:", (await page.locator("#gameStatus").innerText()).slice(0, 120));
console.log("legal-move squares:", await page.locator("#gameBoard [aria-label*='legal move']").count());
await page.screenshot({ path: outDir + "/02-chess-hard-legal-dots.png" });
await page.locator("[data-move='e4']").click();
await page.waitForTimeout(2500);
console.log("after e4 click:", (await page.locator("#gameStatus").innerText()).slice(0, 140));
await page.screenshot({ path: outDir + "/03-chess-after-click-move.png" });
// 3D scene car+road+school via chat API on same server
const scene = await page.evaluate(async () => {
  const r = await fetch("/api/voice", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "3d car in road near school banao" }) });
  return r.json();
});
console.log("scene reply:", String(scene.reply).slice(0, 140), "| template:", scene.scene && scene.scene.template);
await page.evaluate((s) => {
  document.getElementById("gameScreen").classList.remove("open");
  const ss = document.getElementById("sceneScreen"); ss.classList.add("open");
  document.getElementById("sceneTitle").textContent = s.title;
  document.getElementById("sceneFrame").srcdoc = s.html;
}, scene.scene);
await page.waitForTimeout(3500);
const frame = page.frames().find((f) => f !== page.mainFrame());
const reg = frame ? await frame.evaluate(() => ({ ready: window.__kelikSceneReady, verified: window.__kelikSceneVerified, objects: window.__kelikSceneObjects })) : null;
console.log("scene runtime registry:", JSON.stringify(reg));
await page.screenshot({ path: outDir + "/04-scene-car-road-school.png" });
console.log("page errors:", errors);
await browser.close();
server.close();
