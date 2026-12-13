#!/usr/bin/env node
/**
 * Screenshot-verify the Studio growth screens (SEO, Booking,
 * Forms, API, Site health) at desktop + 390px. Seeds local-mode
 * booking/form/health data (harness data, as an owner using this
 * browser would save it), walks every tab, asserts the key copy
 * is present, and fails on horizontal overflow or page errors.
 *
 *   npm run build && node scripts/build-studio.mjs
 *   node studio/growth-screenshot.mjs
 */
import http from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import * as pw from "playwright-core";

const dist = resolve("/home/hatch/workspace/kelik/studio/dist");
const shots = resolve("/home/hatch/workspace/kelik/studio/screenshots");
await mkdir(shots, { recursive: true });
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

const TABS = [
  ["seo", ["SEO — score", "Site address", "sitemap.xml"]],
  ["booking", ["Bookings", "Wedding consultation", "never asks for card details", "local mode"]],
  ["forms", ["Form builder", "Wedding enquiry", "Insert on current page"]],
  ["api", ["Content API", "API keys", "Authorization: Bearer"]],
  ["health", ["Site health", "Alerts", "unknown"]],
];

let failed = false;
for (const vp of [{ id: "desktop", width: 1440, height: 900 }, { id: "mobile", width: 390, height: 844 }]) {
  const context = await browser.newContext({ viewport: vp });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/ERR_TUNNEL|ERR_FAILED|Failed to load resource/.test(m.text())) return;
    errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.addInitScript(() => {
    localStorage.setItem("kelik-seo-origin", JSON.stringify("https://bloom.example.co.uk"));
    localStorage.setItem("kelik-booking-settings", JSON.stringify({
      businessName: "Bloom & Co. Florist",
      services: [{ id: "consult", name: "Wedding consultation", durationMinutes: 60, bufferMinutes: 15, priceLabel: "£45", capacity: 1, description: "", active: true }],
      windows: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "17:00" })),
      blackoutDates: ["2026-12-25"], minNoticeHours: 2, maxAdvanceDays: 60, timezone: "Europe/London",
    }));
    localStorage.setItem("kelik-form-def", JSON.stringify({
      title: "Wedding enquiry", action: "https://bloom.example.co.uk/api/enquiries",
      fields: [
        { name: "Name", type: "text", required: true, step: "About you" },
        { name: "Email", type: "email", required: true, step: "About you" },
        { name: "Event type", type: "select", required: true, options: ["Wedding", "Party"], step: "Your event" },
        { name: "Venue", type: "text", required: true, step: "Your event", showIf: { field: "Event type", operator: "EQUALS", value: "Wedding" } },
      ],
    }));
    localStorage.setItem("kelik-health-facts", JSON.stringify({
      domain: "bloom.example.co.uk", httpsOk: true, sslExpiresAt: "2027-06-01",
      wwwRedirectOk: true, lastBackupAt: new Date().toISOString(),
    }));
  });
  await page.goto(base, { waitUntil: "load", timeout: 30000 });
  await page.waitForSelector(".section-card", { timeout: 15000, state: "attached" });
  if (vp.id === "mobile") {
    await page.locator('.view-btn[data-view="source"]').click();
    await page.waitForTimeout(300);
  }
  for (const [tab, needles] of TABS) {
    await page.locator(`.tab-btn[data-tab="${tab}"]`).click();
    await page.waitForSelector(`#tab-${tab} h3`, { timeout: 10000 });
    await page.waitForTimeout(250);
    const text = await page.locator(`#tab-${tab}`).innerText();
    for (const needle of needles) {
      if (!text.includes(needle)) { failed = true; console.error(`${vp.id}/${tab}: missing "${needle}"`); }
    }
    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) { failed = true; console.error(`${vp.id}/${tab}: horizontal overflow ${overflow}px`); }
    await page.screenshot({ path: join(shots, `growth-${tab}-${vp.id}.png`) });
    console.log(`${vp.id}/${tab}: ok, overflow ${overflow}px`);
  }
  if (errors.length) { failed = true; console.error(`${vp.id} page errors:`, errors); }
  await context.close();
}
await browser.close();
server.close();
console.log(failed ? "FAILED" : "All growth screens verified (desktop + 390).");
process.exit(failed ? 1 : 0);
