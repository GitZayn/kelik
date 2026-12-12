#!/usr/bin/env node
/**
 * Screenshot-verify the Studio "Inbox & versions" tab (3.20) at
 * desktop + 390px: seeds one local enquiry (harness data, as a
 * published site in this browser would save it), publishes a
 * snapshot through the verify gate, marks the enquiry replied,
 * and fails on horizontal overflow or page errors. The Studio
 * update check fetches the npm registry on load; a blocked
 * network there is a warning, not a failure.
 *
 *   npm run build && node scripts/build-studio.mjs
 *   node studio/inbox-screenshot.mjs
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import * as pw from "playwright-core";

const dist = resolve("/home/hatch/workspace/kelik/studio/dist");
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    if (path.endsWith("/")) path += "index.html";
    const file = join(dist, path);
    if (!file.startsWith(dist)) { res.writeHead(403); return res.end(); }
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    return res.end(data);
  } catch { res.writeHead(404); return res.end("not found"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;

let browser;
try { browser = await pw.chromium.launch(); }
catch (err) { console.error("Chromium unavailable:", err.message.split("\n")[0]); server.close(); process.exit(1); }

let failed = false;
for (const vp of [{ id: "desktop", width: 1440, height: 900 }, { id: "mobile", width: 390, height: 844 }]) {
  const context = await browser.newContext({ viewport: vp });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    // Pre-existing update check (fetchLatestVersion → npm registry):
    // a sandbox-blocked network is not an inbox failure.
    if (/ERR_TUNNEL|ERR_FAILED|Failed to load resource/.test(m.text())) {
      console.log(`${vp.id}: warning (network): ${m.text()}`);
      return;
    }
    errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  // Harness-only seed: one local enquiry, as a published site in
  // this browser would have saved it. Not shipped demo data.
  await page.addInitScript(() => {
    localStorage.setItem("kelik-enquiries-demo", JSON.stringify([{
      id: "seed-1", createdAt: "2026-12-12T09:15:00.000Z",
      name: "Priya Shah", email: "priya.shah.wedding.enquiry@example.co.uk",
      phone: "+44 7123 456789",
      message: "Hello, we are getting married in June and would love a quote for bouquets and table flowers for 80 guests.",
      form: "Contact", status: "new",
    }]));
  });
  await page.goto(base, { waitUntil: "load", timeout: 30000 });
  await page.waitForSelector(".section-card", { timeout: 15000, state: "attached" });
  if (vp.id === "mobile") {
    await page.locator('.view-btn[data-view="source"]').click();
    await page.waitForTimeout(300);
  }
  await page.locator('.tab-btn[data-tab="inbox"]').click();
  await page.waitForSelector("#tab-inbox h3", { timeout: 10000 });
  const inboxText = await page.locator("#tab-inbox").innerText();
  for (const needle of ["Form inbox (1)", "Priya Shah", "Local mode", "Version history (0)"]) {
    if (!inboxText.includes(needle)) { failed = true; console.error(`${vp.id}: missing "${needle}"`); }
  }
  // Publish & snapshot (verify gate), then mark enquiry replied.
  await page.locator('#publishSnapshotForm input[name="summary"]').fill("Screenshot publish");
  await page.locator('#publishSnapshotForm button[type="submit"]').click();
  await page.waitForFunction(() => document.querySelector("#tab-inbox")?.textContent?.includes("Version history (1)"), null, { timeout: 15000 });
  await page.locator('[data-enquiry-status="seed-1"][data-status="replied"]').click();
  await page.waitForFunction(() => document.querySelector("#tab-inbox")?.textContent?.includes("1 replied"), null, { timeout: 10000 });
  const after = await page.locator("#tab-inbox").innerText();
  if (!after.includes("verify")) { failed = true; console.error(`${vp.id}: no verify label in history`); }
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  console.log(`${vp.id}: overflow check`, JSON.stringify(overflow));
  if (overflow.scrollWidth > overflow.innerWidth || overflow.bodyScrollWidth > overflow.innerWidth) {
    failed = true; console.error(`${vp.id}: HORIZONTAL OVERFLOW`);
  }
  if (errors.length) { failed = true; console.error(`${vp.id}: console errors:\n  ${errors.slice(0, 5).join("\n  ")}`); }
  await page.evaluate(() => {
    document.querySelector("#tab-inbox")?.scrollIntoView();
    window.scrollTo(0, document.body.scrollHeight);
  });
  await page.waitForTimeout(400);
  const out = `/home/hatch/workspace/kelik/studio/screenshots/inbox-versions-${vp.id}.png`;
  await page.screenshot({ path: out });
  console.log(`${vp.id}: wrote ${out}`);
  await context.close();
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
