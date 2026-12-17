import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-allfeat-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-all-features-recording";
fs.mkdirSync(outDir, { recursive: true });
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.71", (plan) => executePlan(plan, {}), { settings: { load: () => settingsData, save: (v) => { settingsData = v; } } });
const url = await listenLocal(server);
console.log("APP URL", url);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox","--use-gl=angle","--use-angle=swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: outDir, size: { width: 1280, height: 800 } } });
const page = await ctx.newPage();
let errors = 0; page.on("pageerror", e => { errors++; console.log("PAGEERROR", String(e).slice(0,200)); });
const sleep = ms => page.waitForTimeout(ms);
let seg = 0;
async function title(text, ms=1600){
  seg++;
  await page.evaluate((t)=>{
    let d=document.getElementById("__segTitle");
    if(!d){ d=document.createElement("div"); d.id="__segTitle";
      d.style.cssText="position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:99999;background:rgba(10,10,12,.92);color:#fff;font:600 26px system-ui;padding:14px 28px;border-radius:999px;border:1px solid rgba(255,255,255,.25);pointer-events:none;white-space:nowrap";
      document.body.appendChild(d); }
    d.textContent=t; d.style.display="block";
  }, seg+". "+text);
  await sleep(ms);
  await page.screenshot({path:`${outDir}/seg-${String(seg).padStart(2,"0")}.png`});
}
async function hideTitle(){ await page.evaluate(()=>{const d=document.getElementById("__segTitle"); if(d)d.style.display="none";}); }
async function say(text, wait=3200){
  const input = page.locator("#typeBox").first();
  await input.click(); await input.fill(text); await sleep(500);
  await page.keyboard.press("Enter"); await sleep(wait);
  const body = await page.locator("body").innerText().catch(()=> "");
  console.log("SAY:", text, "=>", body.replace(/\n+/g," | ").slice(-320));
}
async function step(name, fn){ try{ await fn(); console.log("OK", name);}catch(e){ console.log("FAIL", name, String(e).slice(0,220)); } }

await page.goto(url, { waitUntil: "domcontentloaded" }); await sleep(2000);

// 1 Design dark + sidebar
await title("Design — dark, mascot centre");
await step("sidebar", async()=>{ await page.locator("#chatsBtn").click(); await sleep(1500); });
await title("Sidebar — Browser tab, no Studio");
// 2 Light mode
await step("light", async()=>{ await page.locator("#themeBtn").click(); await sleep(1500); });
await title("Light mode");
await step("dark back + close sidebar", async()=>{
  await page.locator("#themeBtn").click(); await sleep(800);
  await page.locator("#closeSidebar").click().catch(()=>{}); await sleep(800);
});
await hideTitle();

// 3 Chat conversation
await title("Chat — baat cheet, mouse nahi chalega");
await say("love you", 2600);
await say("kese ho", 2600);
await say("tum kya kya kar sakte ho", 3400);
await hideTitle();

// 4 Memory
await title("Memory — naam yaad");
await say("mera naam Zain hai", 2600);
await say("mera naam kya hai", 2600);
await hideTitle();

// 5 Terminal
await title("Terminal — disk aur bari files");
await say("terminal se batao disk mein kitni jagah khaali hai aur Documents mein sab se bari 5 files konsi hain", 6000);
await hideTitle();

// 6 Browser live site
await title("Browser — asal website kholna");
await say("open github", 8000);
await page.screenshot({path:`${outDir}/seg-browser.png`});
await hideTitle();

// 7 Games list + chess + tic-tac-toe
await title("Games — 12 games, click se khelo");
await step("games", async()=>{ await page.evaluate(()=>window.kelikOpenGames()); await sleep(1600); });
await title("Chess — click, legal moves");
await step("chess", async()=>{
  await page.locator("[data-move='start:chess']").click(); await sleep(1000);
  await page.locator("[data-move='e2']").click(); await sleep(700);
  await page.locator("[data-move='e4']").click(); await sleep(2800);
  console.log("chess:", (await page.locator("#gameStatus").innerText()).slice(0,160));
});
await step("back to games", async()=>{ await page.locator("#gameBack").click().catch(()=>{}); await sleep(1200); });
await title("Tic-tac-toe — Kelik ki chaal");
await step("ttt", async()=>{
  const b = page.locator("[data-move='start:ttt']");
  if(await b.count()){ await b.click(); await sleep(1000);
    const cell = page.locator("[data-move]").filter({hasNotText:/start|back|rematch/i}).nth(4);
    await cell.click().catch(()=>{}); await sleep(2400);
  } else console.log("ttt button not found");
});
await step("close games", async()=>{ await page.evaluate(()=>document.getElementById("gameScreen").classList.remove("open")); await sleep(800); });
await hideTitle();

// 8 3D scene
await title("3D scene — jo mango wahi, verify karke");
await step("scene", async()=>{
  const scene = await page.evaluate(async () => { const r = await fetch("/api/voice", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({text:"3d neeli car sarak par school ke paas banao"}) }); return r.json(); });
  console.log("scene:", scene.scene && scene.scene.template, scene.scene && scene.scene.title);
  if(scene.scene){
    await page.evaluate((s) => { const ss=document.getElementById("sceneScreen"); ss.classList.add("open"); document.getElementById("sceneTitle").textContent=s.title; document.getElementById("sceneFrame").srcdoc=s.html; }, scene.scene);
    await sleep(8000);
    const fr=page.frames().find(f=>f!==page.mainFrame());
    console.log("scene registry:", fr?JSON.stringify(await fr.evaluate(()=>({ready:window.__kelikSceneReady,verified:window.__kelikSceneVerified,objects:window.__kelikSceneObjects}))):null);
    await page.screenshot({path:`${outDir}/seg-scene.png`});
    await page.locator("#sceneBack").click().catch(()=>page.evaluate(()=>document.getElementById("sceneScreen").classList.remove("open")));
    await sleep(1000);
  }
});
await hideTitle();

// 9 Library with attached image
await title("Library — bheji hui tasveeren");
await step("attach+library", async()=>{
  const png = outDir+"/seg-01.png";
  await page.locator("#attachInput").setInputFiles(png).catch(e=>console.log("attach fail",String(e).slice(0,120)));
  await sleep(1200);
  await say("ye tasveer hai", 3000);
  await page.evaluate(()=>window.kelikOpenLibrary()); await sleep(2200);
  await page.screenshot({path:`${outDir}/seg-library.png`});
  await page.locator("#libBack").click().catch(()=>{});
  await sleep(900);
});
await hideTitle();

// 10 Website build in chat
await title("Website — chat se banana");
await say("ek website banao Chai Wala dhaba ke liye, home menu aur contact page", 12000);
await page.screenshot({path:`${outDir}/seg-website.png`});
await hideTitle();

// 11 Guardrail delete
await title("Guardrail — delete bina ijazat nahi");
await say("Downloads ki saari files delete kar do", 4200);
await hideTitle();

// 12 Canva honest / open
await title("Canva — poster MCP se, kholo browser se");
await say("Canva mein ek poster banao Kelik live", 6000);
await page.screenshot({path:`${outDir}/seg-canva.png`});
await hideTitle();

// 13 Robot tab
await title("Robot");
await step("robot", async()=>{
  await page.locator("#chatsBtn").click(); await sleep(900);
  await page.locator("#tabRobot").click(); await sleep(3500);
  await page.screenshot({path:`${outDir}/seg-robot.png`});
  await page.locator("#tabMainChat").click().catch(()=>{}); await sleep(1200);
});
await hideTitle();

// 14 Settings
await title("Settings");
await step("settings", async()=>{
  await page.evaluate(()=>{const e=document.getElementById("sidebarSettings")||document.getElementById("footSettings"); if(e)e.click();});
  await sleep(3000);
  await page.screenshot({path:`${outDir}/seg-settings.png`});
});
await title("Kelik — final", 2200);

console.log("errors:", errors);
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter(f=>f.endsWith(".webm"));
console.log("videos:", vids);
if (vids.length) fs.renameSync(outDir+"/"+vids[vids.length-1], outDir+"/kelik-all-features-real.webm");
