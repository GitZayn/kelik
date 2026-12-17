import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
const voice = require("../dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs");
const { executePlan } = require("../desktop/execute.cjs");

const outDir = process.env.HOME + "/workspace/your_files/kelik-pc-terminal-proof";
fs.mkdirSync(outDir, { recursive: true });
const server = createKelikDesktopServer(voice, "proof",
  (plan) => executePlan(plan, {}),
  { webAnswer: async () => ({ answer: "click the search icon first, then type" }) });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 900 } } });
const page = await ctx.newPage();
page.on("console", (m) => console.log("PAGE", m.type(), m.text().slice(0,200)));
page.on("pageerror", (e) => console.log("PAGEERROR", String(e).slice(0,300)));
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);

async function ask(text, shot) {
  const box = page.locator("#typeBox");
  await box.fill(text);
  await page.locator("#typeForm button[type=submit]").click();
  await page.waitForTimeout(4500);
  await page.screenshot({ path: `${outDir}/${shot}` });
}

await ask("disk space kitna hai", "01-terminal-disk.png");
await ask("ram kitni hai", "02-terminal-ram.png");
await ask("meri tasveeren dhundo", "03-terminal-files.png");
await ask("transfer learning kya hai", "04-chat-no-browser.png");
const termCount = await page.locator(".termPanel").count();
const termText = termCount ? await page.locator(".termPanel").first().innerText() : "";
console.log(JSON.stringify({ url, termCount, termText: termText.slice(0, 400) }));
await ctx.close();
await browser.close();
server.close();
const vids = fs.readdirSync(outDir).filter((f) => f.endsWith(".webm"));
if (vids.length) fs.renameSync(`${outDir}/${vids[0]}`, `${outDir}/kelik-pc-terminal-proof.webm`);
console.log("done", fs.readdirSync(outDir));
