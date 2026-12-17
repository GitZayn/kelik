import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-icon-proof-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const { buildOverlayHtml } = require("/home/hatch/workspace/kelik/desktop/overlay.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-icon-proof";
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
const header = await page.evaluate(() => {
  const m = document.getElementById("mascot");
  const r = m ? m.getBoundingClientRect() : null;
  return { avatarImg: !!document.getElementById("kelikAvatar"),
    mascot: !!m, w: r && Math.round(r.width), cx: r && Math.round(r.x + r.width / 2),
    vw: innerWidth, state: m && m.getAttribute("data-state") };
});
console.log("header:", JSON.stringify(header));
await page.screenshot({ path: outDir + "/01-icon-in-app.png" });
// Call state: same mascot icon, listening rings (setState is what call uses)
await page.evaluate(() => { if (typeof setState === "function") setState("Listening"); });
await page.waitForTimeout(1200);
console.log("call state:", await page.evaluate(() => document.getElementById("mascot").getAttribute("data-state")));
await page.screenshot({ path: outDir + "/02-icon-call-listening.png" });
// Floating pill exactly as packaged overlay builds it (inline SVG, no file)
for (const [name, state] of [["03-pill-working", { mode: "working", step: "Checking what changed", taskId: 1 }],
                             ["04-pill-listening", { mode: "listening" }]]) {
  const pillHtml = buildOverlayHtml(state);
  await page.setContent(`<body style="background:#222;display:flex;justify-content:center;padding-top:30px">${pillHtml.match(/<body>([\s\S]*)<\/body>/)[1]}<style>${pillHtml.match(/<style>([\s\S]*)<\/style>/)[1]}</style></body>`);
  await page.waitForTimeout(900);
  console.log(name, await page.evaluate(() => {
    const i = document.querySelector("svg.mascot");
    return i ? { w: Math.round(i.getBoundingClientRect().width), label: i.getAttribute("aria-label") } : null;
  }));
  await page.screenshot({ path: outDir + "/" + name + ".png" });
}
console.log("errors:", errors);
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter(f => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[vids.length - 1], outDir + "/kelik-icon-real.webm");
console.log("done");
