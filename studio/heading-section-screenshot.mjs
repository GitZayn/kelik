#!/usr/bin/env node
/** Hosted Studio Builder: Section/Container first + element Delete. */
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";
const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "dist");
const out = resolve(here, "screenshots/heading-section-container");
await mkdir(out, { recursive: true });
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const server = http.createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    if (path.endsWith("/")) path += "index.html";
    const data = await readFile(join(dist, path));
    res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404); res.end("nf"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(base, { waitUntil: "load", timeout: 30000 });
await page.waitForSelector(".section-card", { timeout: 15000, state: "attached" });
// Open Builder view if a nav button exists
const builderBtn = page.locator("button", { hasText: "Builder" }).first();
if (await builderBtn.count()) { try { await builderBtn.click({ timeout: 3000 }); } catch {} }
await page.waitForTimeout(800);
const palette = await page.locator("[data-block]").evaluateAll((els) => els.slice(0, 4).map((e) => e.dataset.block));
const delCount = await page.locator("[data-nav-del]").count();
console.log("palette first:", palette.join(","), "nav-delete buttons:", delCount, "errors:", errors.length, errors.slice(0,3));
await page.screenshot({ path: join(out, "hosted-builder-desktop.png") });
await browser.close(); server.close();
if (palette[0] !== "section" || palette[1] !== "container") process.exit(2);
