#!/usr/bin/env node
/**
 * Screenshot Kelik Studio (studio/dist) at desktop and mobile widths
 * with the built-in demo project loaded and a section selected.
 *
 *   node studio/screenshot.mjs
 *
 * Serves studio/dist on a local port, drives Chromium through
 * playwright-core (same launch pattern as tests/browsers/run.mjs),
 * and writes studio/screenshots/studio-desktop.png +
 * studio-mobile.png. Exits non-zero if the page logs console errors
 * or the preview never renders the demo hero.
 */

import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "dist");
const shotsDir = resolve(here, "screenshots");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

async function exists(path) {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

if (!(await exists(dist))) {
  console.error("studio/dist is missing — run: npm run build && node scripts/build-studio.mjs");
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    if (path.endsWith("/")) path += "index.html";
    const file = join(dist, path);
    if (!file.startsWith(dist)) {
      res.writeHead(403);
      return res.end("forbidden");
    }
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    return res.end(data);
  } catch {
    res.writeHead(404);
    return res.end("not found");
  }
});

await new Promise((res) => server.listen(0, "127.0.0.1", res));
const { port } = server.address();
const base = `http://127.0.0.1:${port}/index.html`;

const VIEWPORTS = [
  { id: "desktop", width: 1440, height: 900 },
  { id: "mobile", width: 390, height: 844 },
];

let browser;
try {
  browser = await pw.chromium.launch();
} catch (err) {
  console.error(`Chromium unavailable: ${err instanceof Error ? err.message.split("\n")[0] : err}`);
  server.close();
  process.exit(1);
}

let failed = false;
try {
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

    await page.goto(base, { waitUntil: "load", timeout: 30000 });
    await page.waitForSelector(".section-card", { timeout: 15000, state: "attached" });

    // Select the hero section so the property panel is populated.
    // Keyboard selection (focus + Enter) is used because on narrow
    // viewports the stacked panels can intercept pointer clicks.
    // On phones the sections live behind the bottom switcher:
    // open the Sections view first (selecting then jumps to Edit).
    if (viewport.id === "mobile") {
      await page.locator('.view-btn[data-view="sections"]').click();
      await page.waitForTimeout(300);
    }
    const cards = page.locator(".section-card");
    const count = await cards.count();
    if (count < 2) throw new Error(`expected the demo project sections, found ${count}`);
    await cards.nth(1).focus();
    await page.keyboard.press("Enter");
    if (viewport.id === "mobile") {
      await page.locator('.seg-btn[data-bp="mobile"]').click();
    }
    await page.waitForSelector("#propPanel .text-field", { timeout: 10000 });

    // Selecting a section jumps phones to the Edit view; return
    // to Preview so the iframe is visible for the hero check.
    if (viewport.id === "mobile") {
      await page.locator('.view-btn[data-view="preview"]').click();
      await page.waitForTimeout(300);
    }

    // The preview iframe must render the compiled demo hero.
    const frame = page.frameLocator("#preview");
    await frame.getByText("Flowers that say it properly").waitFor({ timeout: 15000 });
    await page.waitForTimeout(600);

    const status = await page.locator("#compileStatus").textContent();
    console.log(`${viewport.id}: ${count} sections, compile status "${status}"`);
    if (errors.length > 0) {
      failed = true;
      console.error(`${viewport.id}: console errors:\n  ${errors.slice(0, 5).join("\n  ")}`);
    }

    // Return to the top so the screenshot shows the preview first.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);

    const out = join(shotsDir, `studio-${viewport.id}.png`);
    await page.screenshot({ path: out });
    console.log(`${viewport.id}: wrote ${out}`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

process.exit(failed ? 1 : 0);
