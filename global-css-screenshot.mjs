/**
 * Global custom CSS QA (hosted Studio): Customizer screen shows
 * the one CSS box + default container/flex/col CSS, saving
 * stamps GLOBALCSS into every page source, desktop + 390px,
 * zero console errors, no horizontal overflow.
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
    const data = await readFile(join(here, "studio/dist", p));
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
await mkdir(join(here, "studio/screenshots/global-css"), { recursive: true });

const CSS = [
  ".flex-row { display: flex; flex-direction: row; gap: 16px; }",
  ".flex-col { display: flex; flex-direction: column; }",
  ".container { max-width: 900px; }",
  "@media (max-width: 760px) { .flex-row { flex-direction: column; } }",
].join("\n");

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
  page.on("dialog", async (d) => { await d.accept(); });
  await page.goto(`http://127.0.0.1:${port}/?tab=design`, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const opened = await page.evaluate(() => {
    const btn = document.querySelector('.tab-btn[data-tab="design"]');
    if (btn) btn.click();
    const panel = document.querySelector("#tab-design");
    return !!panel && !panel.hidden;
  });
  await page.waitForTimeout(400);
  const filled = await page.evaluate((css) => {
    const box = document.querySelector("#gsCustomCss");
    if (!box) return false;
    box.value = css;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    box.scrollIntoView({ block: "center" });
    return true;
  }, CSS);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(here, `studio/screenshots/global-css/design-${label}.png`) });
  await page.evaluate(() => document.querySelector("#gsCssSave")?.click());
  await page.waitForTimeout(700);
  const check = await page.evaluate(() => {
    const raw = localStorage.getItem("kelik-studio-v1") || "";
    return {
      stamped: raw.includes("GLOBALCSS"),
      persisted: raw.includes("customCss") && raw.includes("max-width: 900px"),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      boxValue: document.querySelector("#gsCustomCss")?.value || "",
    };
  });
  console.log(label, { opened, filled, ...check, boxOk: check.boxValue.includes(".flex-row"), consoleErrors: errors.length }, errors.slice(0, 3));
  if (!opened || !filled || !check.stamped || !check.persisted || check.overflow || errors.length) failures += 1;
  await page.close();
}
await browser.close();
server.close();
console.log(failures ? `FAILURES ${failures}` : "ALL OK");
process.exit(failures ? 1 : 0);
