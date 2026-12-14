/** Plus-button proof: hosted Studio, desktop + 390.
 * Click "+ Add inside this section" -> Container lands inside;
 * then plus again -> search "3 columns" -> row inside. */
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import * as pw from "playwright-core";

const out = "/home/hatch/workspace/your_files/kelik-interface-2026-12-14";
mkdirSync(out, { recursive: true });
let failures = 0;
const check = (label, ok, extra = "") => {
  console.log(label, ok ? "OK" : "FAIL", extra);
  if (!ok) failures += 1;
};
const browser = await pw.chromium.launch({ args: ["--no-sandbox"] });
const distDir = "/home/hatch/workspace/kelik/studio/dist";
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const http = createServer((req, res) => {
  let path = req.url.split("?")[0];
  if (path === "/") path = "/index.html";
  try {
    const body = readFileSync(join(distDir, path));
    res.writeHead(200, { "content-type": mime[extname(path)] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end("nf"); }
});
await new Promise((r) => http.listen(0, r));
const port = http.address().port;

for (const [device, width, height] of [["desktop", 1440, 1000], ["mobile-390", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", async (d) => { await d.dismiss(); });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: /Builder/ }).first().click().catch(() => {});
  await page.waitForTimeout(900);
  await page.evaluate(() => document.querySelector('.view-btn[data-view="sections"]')?.click());
  await page.waitForTimeout(400);
  const paletteCount = await page.evaluate(() => document.querySelectorAll("[data-block]").length);
  check(`${device} palette 101`, paletteCount === 101, String(paletteCount));
  const plusBars = await page.evaluate(() => document.querySelectorAll("[data-add-inside]").length);
  check(`${device} plus bar under sections`, plusBars > 0, String(plusBars));
  const navPlus = await page.evaluate(() => document.querySelectorAll("[data-nav-plus]").length);
  check(`${device} element plus buttons`, navPlus > 0, String(navPlus));
  const cardsBefore = await page.evaluate(() => document.querySelectorAll(".section-card").length);
  // Open the plus menu on the first section and screenshot it.
  await page.evaluate(() => document.querySelector("[data-add-inside]")?.scrollIntoView({ block: "center" }));
  await page.locator("[data-add-inside]").first().click();
  await page.waitForTimeout(400);
  const menuText = await page.evaluate(() => document.querySelector("[data-add-inside-menu]")?.textContent || "");
  check(`${device} menu heading`, menuText.includes("Add inside this section"));
  check(`${device} menu Container first`, await page.evaluate(() =>
    document.querySelector("[data-add-inside-block]")?.dataset.addInsideBlock === "container"));
  await page.evaluate(() => document.querySelector("[data-add-inside-menu]")?.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/kelik-plus-inside-${device}.png` });
  // Click Container: it must land INSIDE (card count unchanged).
  await page.locator('[data-add-inside-block="container"]').first().click();
  await page.waitForTimeout(600);
  const cardsAfter = await page.evaluate(() => document.querySelectorAll(".section-card").length);
  check(`${device} container inside, no new section`, cardsAfter === cardsBefore, `${cardsBefore}->${cardsAfter}`);
  const bodyText = await page.evaluate(() => document.body.textContent || "");
  check(`${device} container added message`, bodyText.includes("Container added inside"));
  // Plus again, search 3 columns, add it inside too.
  await page.evaluate(() => document.querySelector('.view-btn[data-view="sections"]')?.click());
  await page.waitForTimeout(400);
  await page.locator("[data-add-inside]").first().click();
  await page.waitForTimeout(300);
  await page.locator("[data-add-inside-search]").first().fill("3 columns");
  await page.waitForTimeout(200);
  await page.locator('[data-add-inside-block="columns-3"]').first().click();
  await page.waitForTimeout(600);
  const cardsFinal = await page.evaluate(() => document.querySelectorAll(".section-card").length);
  check(`${device} 3 columns inside, no new section`, cardsFinal === cardsBefore, `${cardsBefore}->${cardsFinal}`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`${device} no horizontal overflow`, overflow <= 0, String(overflow));
  check(`${device} zero console errors`, errors.length === 0, errors.join(" | ").slice(0, 300));
  await page.close();
}
await browser.close();
http.close();
console.log(failures ? `${failures} FAILURES` : "ALL OK");
process.exit(failures ? 1 : 0);
