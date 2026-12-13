/**
 * Site tools screens QA: screenshots + console-error + overflow
 * check for Library / Design / Menus / Widgets / Site settings /
 * Links in hosted Studio, desktop + 390px. Exercises inserting a
 * starter pattern and applying the design.
 * Run after `npm run build && node scripts/build-studio.mjs`.
 */
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/") p = "/index.html";
    const data = await readFile(join(here, "dist", p));
    res.writeHead(200, { "content-type": MIME[extname(p)] || "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404); res.end("nf"); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const exe = process.env.CHROMIUM || "/usr/bin/chromium";
let browser;
try { browser = await pw.chromium.launch({ executablePath: exe, args: ["--no-sandbox"] }); }
catch { browser = await pw.chromium.launch({ args: ["--no-sandbox"] }); }
await mkdir(join(here, "screenshots/site-tools"), { recursive: true });

const tabs = ["library", "design", "sitemenus", "widgets", "sitesettings", "links"];
let failures = 0;
for (const [label, width, height] of [["desktop", 1440, 1000], ["mobile-390", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") {
      const t = m.text();
      if (!t.includes("ERR_TUNNEL") && !t.includes("Failed to load resource")) errors.push(t);
    }
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", async (d) => { await d.dismiss(); });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  if (width < 800) {
    await page.evaluate(() => document.querySelector('.view-btn[data-view="source"]').click());
    await page.waitForTimeout(300);
  }
  for (const tab of tabs) {
    const clicked = await page.evaluate((t) => {
      const btn = document.querySelector(`.tab-btn[data-tab="${t}"]`);
      if (!btn) return false;
      btn.click();
      return true;
    }, tab);
    if (!clicked) { console.log(`MISSING TAB ${label} ${tab}`); failures += 1; continue; }
    await page.waitForTimeout(350);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    if (overflow) { console.log(`OVERFLOW ${label} ${tab}`); failures += 1; }
    const visible = await page.evaluate((t) => {
      const panel = document.querySelector(`#tab-${t}`);
      return !!panel && !panel.hidden && panel.textContent.trim().length > 40;
    }, tab);
    if (!visible) { console.log(`EMPTY PANEL ${label} ${tab}`); failures += 1; }
    await page.screenshot({ path: join(here, `screenshots/site-tools/${tab}-${label}.png`) });
  }
  // Exercise: insert a starter pattern, then apply the design.
  await page.evaluate(() => document.querySelector('.tab-btn[data-tab="library"]').click());
  await page.waitForTimeout(250);
  const inserted = await page.evaluate(() => {
    const btn = document.querySelector('[data-lib-insert="starter-cta-band"]');
    if (!btn) return false;
    btn.click();
    return true;
  });
  await page.waitForTimeout(400);
  const sourceHasCta = await page.evaluate(() => {
    const raw = localStorage.getItem("kelik-studio-v1") || "";
    return raw.includes("Ready when you are");
  });
  await page.evaluate(() => document.querySelector('.tab-btn[data-tab="design"]').click());
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelector("#gsApply").click());
  await page.waitForTimeout(400);
  console.log(label, "inserted", inserted, "ctaInSource", sourceHasCta, "consoleErrors", errors.length, errors.slice(0, 3));
  if (!inserted || !sourceHasCta || errors.length) failures += 1;
  await page.close();
}
await browser.close();
server.close();
console.log(failures ? `FAILURES ${failures}` : "ALL OK");
process.exit(failures ? 1 : 0);
