#!/usr/bin/env node
import http from "node:http";
import { readFile, stat, mkdir } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";
const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "dist");
const shots = resolve(here, "screenshots/completion-3.20.12");
await mkdir(shots, { recursive: true });
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/") p = "/index.html";
    const file = join(dist, p);
    await stat(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end("not found"); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const browser = await pw.chromium.launch();
const errors = [];
for (const [name, width, height] of [["desktop", 1400, 900], ["mobile-390", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: join(shots, `studio-${name}.png`) });
  const db = page.locator('[data-tab="database"]');
  if (await db.count()) { await db.first().click(); await page.waitForTimeout(800); }
  await page.screenshot({ path: join(shots, `database-connect-${name}.png`), fullPage: name === "desktop" });
  console.log(name, "overflow", overflow);
  await page.close();
}
await browser.close();
server.close();
console.log("console errors:", errors.filter((e) => !/favicon/.test(e)).length, errors.slice(0, 5));
