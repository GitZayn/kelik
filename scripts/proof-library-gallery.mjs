import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-library-proof-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("../dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs");
const { executePlan } = require("../desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-library-proof";
fs.mkdirSync(outDir, { recursive: true });
const server = createKelikDesktopServer(voice, "proof", (plan) => executePlan(plan, {}), {});
const url = await listenLocal(server);
// static web agent
const dist = process.env.HOME + "/workspace/zarvik/site-v2/dist";
const web = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(dist, p);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); return res.end("nf"); }
    res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html" : "application/octet-stream" });
    res.end(d);
  });
});
await new Promise((r) => web.listen(0, "127.0.0.1", r));
const webUrl = "http://127.0.0.1:" + web.address().port + "/agent.html";

const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const errors = [];
async function seed(page) {
  await page.evaluate(() => {
    const mk = (c1, c2, label) => {
      const c = document.createElement("canvas"); c.width = 480; c.height = 320;
      const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 480, 320);
      g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, 480, 320);
      x.fillStyle = "#fff"; x.font = "bold 42px sans-serif"; x.fillText(label, 40, 170);
      return c.toDataURL("image/jpeg", 0.85);
    };
    window.kelikLibraryAdd(mk("#c2410c", "#f59e0b", "MY PHOTO"), "sent", "my-photo.jpg", "photo I sent", Date.now() - 86400000);
    window.kelikLibraryAdd(mk("#14532d", "#22c55e", "KELIK ART"), "received", "kelik-art.jpg", "bakery image Kelik made", Date.now());
    window.kelikLibraryAdd(mk("#1e3a8a", "#38bdf8", "RECEIPT"), "sent", "receipt.jpg", "receipt", Date.now());
  });
  await page.waitForTimeout(700);
}
async function exercise(page, tag) {
  await seed(page);
  await page.evaluate(() => window.kelikOpenLibrary());
  await page.waitForTimeout(900);
  const cards = await page.locator("#libGrid .libCard").count();
  const badges = await page.locator("#libGrid .libBadge").allInnerTexts();
  await page.screenshot({ path: `${outDir}/${tag}-library.png` });
  // search
  await page.locator("#libSearch").fill("bakery");
  await page.waitForTimeout(300);
  const searchCards = await page.locator("#libGrid .libCard").count();
  await page.locator("#libSearch").fill("");
  // sent filter
  await page.locator('[data-libfilter="sent"]').click();
  await page.waitForTimeout(300);
  const sentCards = await page.locator("#libGrid .libCard").count();
  await page.locator('[data-libfilter="all"]').click();
  // date filter (today)
  const today = new Date(); const key = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
  await page.locator("#libDate").fill(key);
  await page.waitForTimeout(300);
  const dateCards = await page.locator("#libGrid .libCard").count();
  await page.locator("#libDate").fill("");
  await page.waitForTimeout(200);
  // click card -> viewer + download
  await page.locator("#libGrid .libCard").first().click();
  await page.waitForTimeout(400);
  const viewOpen = await page.locator("#kelikLibView.open").count();
  const dl = await page.locator("#libDownload").getAttribute("download");
  await page.screenshot({ path: `${outDir}/${tag}-viewer.png` });
  await page.locator("#libViewClose").click();
  // persistence after reload
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.kelikOpenLibrary());
  await page.waitForTimeout(900);
  const afterReload = await page.locator("#libGrid .libCard").count();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(tag, JSON.stringify({ cards, badges, searchCards, sentCards, dateCards, viewOpen, dl, afterReload, overflow }));
  return { cards, searchCards, sentCards, dateCards, viewOpen, afterReload, overflow };
}

const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("pageerror", (e) => errors.push("desktop: " + String(e).slice(0, 200)));
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
const desktop = await exercise(page, "desktop-1280");
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(600);
await page.screenshot({ path: `${outDir}/desktop-390-library.png` });
const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
await page.close();

const wp = await browser.newPage({ viewport: { width: 390, height: 844 } });
wp.on("pageerror", (e) => errors.push("web: " + String(e).slice(0, 200)));
await wp.goto(webUrl, { waitUntil: "domcontentloaded" });
await wp.waitForTimeout(1800);
const webRes = await exercise(wp, "web-390");
await wp.close();

console.log("mobileOverflow", mobileOverflow);
console.log("errors", JSON.stringify(errors));
const ok = desktop.cards >= 3 && desktop.searchCards === 1 && desktop.sentCards === 2 && desktop.dateCards === 2
  && desktop.viewOpen === 1 && desktop.afterReload >= 3 && webRes.cards >= 3 && webRes.afterReload >= 3
  && mobileOverflow <= 0 && errors.length === 0;
console.log(ok ? "LIBRARY PROOF PASS" : "LIBRARY PROOF FAIL");
await browser.close(); server.close(); web.close();
process.exit(ok ? 0 : 1);
