/** Same header/footer screenshots: compiled pages + hosted Studio Head & Footer. */
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";
import * as pw from "playwright-core";

const out = "/home/hatch/workspace/kelik/studio/screenshots/site-chrome";
mkdirSync(out, { recursive: true });
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
function serve(dir) {
  const http = createServer((req, res) => {
    let path = req.url.split("?")[0];
    if (path === "/") path = "/index.html";
    const file = join(dir, path);
    if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": mime[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((r) => http.listen(0, () => r({ http, base: `http://localhost:${http.address().port}` })));
}
const demo = await serve("/tmp/chrome-demo/dist");
const studio = await serve("/home/hatch/workspace/kelik/studio/dist");
const browser = await pw.chromium.launch();
for (const [device, width, height] of [["desktop", 1400, 900], ["mobile-390", 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  const chromes = [];
  for (const name of ["index", "about", "shop"]) {
    await page.goto(`${demo.base}/${name}.html`);
    await page.waitForTimeout(300);
    chromes.push(await page.evaluate(() => ({
      header: document.querySelector("header")?.innerText ?? "",
      footer: document.querySelector("footer")?.innerText ?? "",
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    })));
    await page.screenshot({ path: `${out}/${name}-${device}.png` });
  }
  console.log(device, "chrome identical:", JSON.stringify(chromes[0]) === JSON.stringify(chromes[1]) && JSON.stringify(chromes[1]) === JSON.stringify(chromes[2]), chromes);
  await page.goto(studio.base + "/");
  await page.waitForTimeout(1200);
  await page.evaluate(() => { document.querySelector('[data-tab="appearance"]')?.click(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => { const el=[...document.querySelectorAll('button,a')].find(e=>/Head & Footer/.test(e.textContent||'')); el?.click(); });
  await page.waitForTimeout(600);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: `${out}/studio-head-footer-${device}.png` });
  console.log(device, "studio errors", errors.length, errors.slice(0, 3), "overflow", overflow);
  await ctx.close();
}
await browser.close();
demo.http.close(); studio.http.close();
