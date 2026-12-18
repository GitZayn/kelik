import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-oldest-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
// Seeded user folders on this computer (labelled sandbox home);
// actual Kelik app page + chat + parser + executor + pc-terminal.
// Backend search layer simulated with a sourced answer — Zain PC
// proof owed after next bundle.
const home = "/tmp/kelik-oldest-userhome";
fs.rmSync(home, { recursive: true, force: true });
const seed = (name, dir, iso) => {
  const full = path.join(home, dir, name);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, "x".repeat(2048));
  const d = new Date(iso);
  fs.utimesSync(full, d, d);
};
seed("Kelik-Setup-3.20.73.exe", "Downloads", "2026-12-18T00:00:00Z");
seed("photo-family.jpg", "Pictures", "2019-05-01T00:00:00Z");
seed("old-setup.exe", "Downloads", "2020-01-02T00:00:00Z");
seed("notes.pdf", "Documents", "2021-03-04T00:00:00Z");
seed("backup.zip", "Desktop", "2022-06-07T00:00:00Z");
seed("random.bin", "Downloads", "2023-08-09T00:00:00Z");
seed("recent.txt", "Documents", "2026-12-17T00:00:00Z");
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } =
  require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-oldest-files-proof";
fs.mkdirSync(outDir, { recursive: true });
const queries = [];
const deps = {
  home,
  webSearch: async (q) => {
    queries.push(q);
    return { ok: true,
      answer: "Keep at least two backup copies on different media, verify the archive opens before deleting originals, and keep one copy off-site (3-2-1 rule).",
      sourceName: "example.com",
      sourceUrl: "https://example.com/archive-safely" };
  },
};
let settingsData = { longMemory: { consent: true, items: [] } };
const server = createKelikDesktopServer(voice, "3.20.73",
  async (plan) => executePlan(plan, deps),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } } });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 },
  recordVideo: { dir: outDir, size: { width: 1100, height: 900 } } });
const page = await ctx.newPage();
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const prompt = "Mere PC ki sab se purani 5 files dhoondo, internet par dekho unko safe tareeqe se archive kese karte hain, phir mujhe batao konsi rakhun konsi nahi";
const input = page.locator("#typeBox").first();
await input.click();
await input.fill(prompt);
await page.keyboard.press("Enter");
await page.waitForFunction(
  () => /Sab se purani 5 files/.test(document.body.innerText)
    && /example\.com/.test(document.body.innerText),
  null, { timeout: 60000 });
await page.waitForTimeout(900);
const text = await page.evaluate(() => document.body.innerText);
const order = ["photo-family.jpg", "old-setup.exe", "notes.pdf", "backup.zip", "random.bin"]
  .map((n) => text.indexOf(n));
console.log("order:", JSON.stringify(order));
console.log("queries:", JSON.stringify(queries));
console.log("newest shown:", text.includes("Kelik-Setup-3.20.73.exe"));
await page.screenshot({ path: outDir + "/01-oldest-files-verified.png" });
console.log("errors:", errors);
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter((f) => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[vids.length - 1],
  outDir + "/kelik-oldest-files-real.webm");
const sorted = order.every((v, i) => v >= 0 && (i === 0 || order[i - 1] < v));
if (errors || !sorted || text.includes("Kelik-Setup-3.20.73.exe")
    || queries.length !== 1 || queries[0].includes("photo-family")) process.exit(1);
console.log("done");
