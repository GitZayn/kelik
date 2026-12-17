import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-avatar-proof-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const { buildOverlayHtml } = require("/home/hatch/workspace/kelik/desktop/overlay.cjs");
const step = require("/home/hatch/workspace/kelik/desktop/step-browser.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-avatar-adskip-proof";
fs.mkdirSync(outDir, { recursive: true });
let settingsData = {};
const server = createKelikDesktopServer(voice, "3.20.72", (plan) => executePlan(plan, {}),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } } });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 }, recordVideo: { dir: outDir, size: { width: 1100, height: 850 } } });
const page = await ctx.newPage();
let errors = 0; page.on("pageerror", e => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1800);
const avatar = await page.evaluate(() => {
  const img = document.getElementById("kelikAvatar");
  return img ? { naturalWidth: img.naturalWidth, display: getComputedStyle(img).display, src: img.getAttribute("src") } : null;
});
console.log("avatar in app header:", JSON.stringify(avatar));
await page.screenshot({ path: outDir + "/01-avatar-in-app.png" });
// Pill exactly as packaged main.cjs builds it: data URI avatar
const dataUri = "data:image/png;base64," + fs.readFileSync("/home/hatch/workspace/kelik/desktop/assets/avatar/head.png").toString("base64");
const pillHtml = buildOverlayHtml({ mode: "working", step: "Checking what changed" }, { mascotUrl: dataUri });
await page.setContent(`<body style="background:#222;display:flex;justify-content:center;padding-top:30px">${pillHtml.match(/<body>([\s\S]*)<\/body>/)[1]}<style>${pillHtml.match(/<style>([\s\S]*)<\/style>/)[1]}</style></body>`);
await page.waitForTimeout(900);
const pillImg = await page.evaluate(() => { const i = document.querySelector("img.mascot"); return i ? i.naturalWidth : 0; });
console.log("pill avatar naturalWidth:", pillImg);
await page.screenshot({ path: outDir + "/02-pill-avatar.png" });
// GLB mime from real server
const glb = await fetch(url.replace(/\/$/, "") + "/assets/avatar/3d/kelik-man.glb").catch(() => null);
console.log("glb status/type:", glb && glb.status, glb && glb.headers.get("content-type"));
console.log("long task query:", step.extractMediaQuery("Open Chrome, go to YouTube, search Pasoori, play the first video, skip the ad if it comes, then tell me the video title"));
console.log("news vs song score:", step.titleScore("Pasoori Makes History! First Pakistani Video Hits 1B Views", "Pasoori"),
  step.titleScore("Pasoori | Ali Sethi x Shae Gill | Coke Studio", "Pasoori"));
console.log("errors:", errors);
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter(f => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[vids.length - 1], outDir + "/kelik-avatar-real.webm");
console.log("done");
