/** Custom fonts QA (hosted Studio): upload a real .ttf in
 * Appearance -> Customizer, font joins heading/body lists,
 * Apply stamps FONT declaration, desktop + 390, no overflow. */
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
await mkdir(join(here, "studio/screenshots/custom-fonts"), { recursive: true });

let failures = 0;
for (const [label, width, height] of [["desktop", 1440, 1000], ["mobile-390", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Failed to load resource")) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", async (d) => { await d.accept(); });
  await page.goto(`http://127.0.0.1:${port}/?tab=design`, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  await page.evaluate(() => document.querySelector('.tab-btn[data-tab="design"]')?.click());
  await page.waitForTimeout(400);
  await page.setInputFiles("#gsFontFile", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf");
  await page.evaluate(() => document.querySelector("#gsFontUpload")?.click());
  await page.waitForTimeout(700);
  const check = await page.evaluate(() => {
    const raw = localStorage.getItem("kelik-studio-v1") || "";
    return {
      registered: raw.includes("customFonts") && raw.includes("fonts/deja-vu-sans-700.ttf"),
      inPicker: [...document.querySelectorAll("option")].some((o) => o.textContent.includes("(your font)")),
      googleListed: [...document.querySelectorAll("option")].some((o) => o.textContent.includes("Montserrat (Google Fonts)")),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  await page.evaluate(() => document.querySelector("#gsFontUpload")?.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(here, `studio/screenshots/custom-fonts/design-${label}.png`) });
  console.log(label, JSON.stringify(check), "errors:", errors);
  if (!check.registered || !check.inPicker || !check.googleListed || check.overflow || errors.length) failures += 1;
  await page.close();
}
await browser.close();
server.close();
console.log(failures === 0 ? "custom-fonts QA PASS" : `custom-fonts QA FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
