import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-more-games-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("../dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs");
const { executePlan } = require("../desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-more-games-proof";
fs.mkdirSync(outDir, { recursive: true });
const server = createKelikDesktopServer(voice, "proof", (plan) => executePlan(plan, {}), {});
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
let errors=0; page.on("pageerror", e=>{errors++;console.log("PAGEERROR",String(e).slice(0,200))});
await page.goto(url,{waitUntil:"domcontentloaded"}); await page.waitForTimeout(1200);
async function openMenu(){ await page.evaluate(()=>window.kelikOpenGames()); await page.waitForTimeout(700); }
async function start(type,shot,click){
  await openMenu();
  await page.locator(`[data-move='start:${type}']`).click(); await page.waitForTimeout(700);
  if(click){ await page.locator(click).first().click(); await page.waitForTimeout(900); }
  const title=await page.locator("#gameTitle").innerText();
  const status=await page.locator("#gameStatus").innerText();
  await page.screenshot({path:`${outDir}/${shot}`});
  console.log(type,"|",title,"|",status.slice(0,110));
}
await openMenu(); await page.screenshot({path:`${outDir}/01-menu-desktop.png`});
console.log("menu buttons", await page.locator("#gameBoard [data-move^='start:']").count());
await start("ludo","02-ludo-desktop.png","[data-move='ludo:roll']");
await start("connect4","03-connect4-desktop.png","[data-move='c4:3']");
await start("word","04-word-desktop.png","[data-move='word:E']");
await start("memory","05-memory-desktop.png","[data-move='memory:0']");
await start("snake","06-snake-desktop.png",null); await page.waitForTimeout(1600); await page.screenshot({path:`${outDir}/06-snake-desktop.png`});
await start("car","07-car-desktop.png","[data-move='car:left']"); await page.waitForTimeout(1200); await page.screenshot({path:`${outDir}/07-car-desktop.png`});
await start("quiz","08-quiz-desktop.png",null);
await start("rps","09-rps-desktop.png","[data-move='rps:rock']");
// mobile web
const web=await browser.newPage({viewport:{width:390,height:844}});
web.on("pageerror",e=>{errors++;console.log("WEB PAGEERROR",String(e).slice(0,200))});
await web.goto("file://"+process.env.HOME+"/workspace/zarvik/site-v2/dist/agent/index.html",{waitUntil:"domcontentloaded"});
await web.waitForTimeout(1200);
await web.evaluate(()=>window.kelikOpenGames()); await web.waitForTimeout(600);
console.log("web menu buttons",await web.locator("#gameBoard [data-move^='start:']").count());
await web.screenshot({path:`${outDir}/10-menu-web-390.png`});
await web.locator("[data-move='start:ludo']").click(); await web.waitForTimeout(600);
await web.locator("[data-move='ludo:roll']").click(); await web.waitForTimeout(600);
console.log("web ludo",await web.locator("#gameTitle").innerText(),(await web.locator("#gameStatus").innerText()).slice(0,100));
await web.screenshot({path:`${outDir}/11-ludo-web-390.png`});
const overflow=await web.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
console.log("overflow390",overflow,"errors",errors);
await browser.close(); server.close();
console.log("done",fs.readdirSync(outDir));
