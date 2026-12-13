import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { chromium } from "playwright-core";
const root = process.argv[2] || "/home/hatch/workspace/mak-kelik-studio-test/dist-reviews-test";
const out = process.argv[3] || "/home/hatch/workspace/kelik/docs/screenshots";
mkdirSync(out, { recursive: true });
const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".jpg": "image/jpeg", ".png": "image/png", ".avif": "image/avif", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json" };
const srv = createServer(async (req, res) => { try { let p = decodeURIComponent(req.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const d = await readFile(join(root, p)); res.writeHead(200, { "content-type": mime[extname(p)] || "application/octet-stream" }); res.end(d); } catch { res.writeHead(404); res.end("nf"); } });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const port = srv.address().port;
const browser = await chromium.launch({ executablePath: "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome", args: ["--no-sandbox"] });
for (const [name, w, h, mobile] of [["desktop", 1440, 1000, false], ["mobile", 390, 844, true]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForTimeout(500);
  const info = await page.evaluate(() => {
    const heads = [...document.querySelectorAll("h2")];
    const h2 = heads.find((e) => e.textContent.trim() === "Customer Reviews");
    const section = h2?.closest("section");
    section?.scrollIntoView();
    const car = section?.querySelector("[data-car]");
    return {
      found: !!section,
      slides: section?.querySelectorAll(".car-slide").length ?? 0,
      dots: section?.querySelectorAll(".car-dot").length ?? 0,
      gLogos: section?.querySelectorAll('svg[viewBox="0 0 48 48"]').length ?? 0,
      basedOn: section?.textContent.includes("Based on 814 reviews") ?? false,
      excellent: section?.textContent.includes("EXCELLENT") ?? false,
      overflowX: document.documentElement.scrollWidth - innerWidth,
      trackScroll: car?.querySelector(".car-track")?.scrollLeft ?? -1,
    };
  });
  await page.waitForTimeout(400);
  console.log(name, JSON.stringify({ ...info, consoleErrors: errors }));
  const section = page.locator("section", { has: page.locator("h2", { hasText: "Customer Reviews" }) }).last();
  await section.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await section.screenshot({ path: `${out}/google-reviews-mak-${name}.png` });
  await page.screenshot({ path: `${out}/google-reviews-mak-${name}-viewport.png` });
  // Click next arrow inside reviews carousel, confirm track moves.
  const moved = await page.evaluate(async () => {
    const h2 = [...document.querySelectorAll("h2")].find((e) => e.textContent.trim() === "Customer Reviews");
    const car = h2?.closest("section")?.querySelector("[data-car]");
    const track = car?.querySelector(".car-track");
    const before = track?.scrollLeft ?? 0;
    car?.querySelector(".car-next")?.click();
    await new Promise((r) => setTimeout(r, 700));
    return { before, after: track?.scrollLeft ?? 0 };
  });
  console.log(name, "moved", JSON.stringify(moved));
  await ctx.close();
}
await browser.close(); srv.close();
