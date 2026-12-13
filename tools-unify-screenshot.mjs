/** Hosted-born screens unified in editor Studio: walk Forms, SEO,
 * Data tables, Site health, Diagnostics, QA, Deploy plan, Source in
 * the editor (desktop + 390) and confirm the same labels in hosted.
 * Run after `npm run build && node scripts/build-studio.mjs`. */
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { join, extname } from "node:path";
import * as pw from "playwright-core";
import { startStudioServer } from "./dist/editor/server.js";
import { totpCode } from "./dist/editor/totp.js";

const out = "/home/hatch/workspace/kelik/studio/screenshots/tools-unify";
mkdirSync(out, { recursive: true });
const root = "/tmp/tools-unify-audit";
rmSync(root, { recursive: true, force: true });
mkdirSync(join(root, "mak", "src"), { recursive: true });
mkdirSync(join(root, "mak", "layouts"), { recursive: true });
writeFileSync(join(root, "mak", "kelik.json"), JSON.stringify({
  name: "mak", entry: "src/index.kelik", database: { backend: "local" },
  layouts: { main: "layouts/main.kelik" },
  pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
}, null, 2));
writeFileSync(join(root, "mak", "layouts", "main.kelik"),
  `LAYOUT "main"\nHEAD\n    TITLE "MAK"\nEND HEAD\nBODY\n    HEADER\n        TEXT "MAK Driving"\n    END HEADER\n    SLOT\n    FOOTER\n        TEXT "Copyright MAK"\n    END FOOTER\nEND BODY\nEND LAYOUT\n`);
writeFileSync(join(root, "mak", "src", "index.kelik"),
  `PAGE "Home"\nHEAD\n    TITLE "MAK — Home"\n    DESCRIPTION "Driving lessons."\nEND HEAD\nLAYOUT "main"\nBODY\n    MAIN\n        SECTION\n            H1 "Learn to drive"\n            P "Welcome."\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n`);

const server = await startStudioServer(root, { port: 0 });
const base = server.url.replace(/\/$/, "");
let res = await fetch(`${base}/api/auth/setup`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ username: "admin", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }),
});
const secret = (await res.json()).totpSecret;
res = await fetch(`${base}/api/auth/setup/confirm`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ code: totpCode(secret) }),
});
const cookie = res.headers.get("set-cookie").split(";")[0];

let browser;
try { browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] }); }
catch { browser = await pw.chromium.launch({ args: ["--no-sandbox"] }); }
let failures = 0;
const check = (ok, label) => { console.log(ok ? "OK " : "FAIL ", label); if (!ok) failures += 1; };

const SCREENS = [
  ["Forms", "Form builder"],
  ["SEO", "Fill missing canonical URLs"],
  ["Data tables", "No DATA tables"],
  ["Site health", "Confirm live facts"],
  ["Diagnostics", "compiles clean"],
  ["QA", "Static QA"],
  ["Deploy plan", "Add deploy files to project"],
  ["Source", "Save source"],
];

async function walk(viewport, tag, shotLabels) {
  const ctx = await browser.newContext({ viewport });
  const [name, value] = cookie.split("=");
  await ctx.addCookies([{ name, value, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("404")) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", async (d) => { await d.accept(); });
  await page.goto(base + "/");
  await page.waitForTimeout(1000);
  const siteBtn = page.getByRole("button", { name: /mak/i }).first();
  if (await siteBtn.count()) { await siteBtn.click().catch(() => {}); await page.waitForTimeout(600); }
  for (const [label, expectText] of SCREENS) {
    const clicked = await page.evaluate((wanted) => {
      const el = [...document.querySelectorAll("button,a")]
        .find((e) => (e.textContent || "").trim() === wanted && e.offsetParent !== null);
      if (!el) return false;
      el.click();
      return true;
    }, label);
    await page.waitForTimeout(900);
    const text = await page.evaluate(() => document.body.innerText);
    check(clicked && text.includes(expectText), `editor ${tag} ${label} screen real`);
    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overflow <= 1, `editor ${tag} ${label} no horizontal overflow (${overflow}px)`);
    if (shotLabels.includes(label)) {
      await page.screenshot({ path: `${out}/editor-${label.toLowerCase().replace(/[^a-z]+/g, "-")}-${tag}.png`, fullPage: true });
    }
  }
  console.log(`editor ${tag} errors`, errors.length, errors.slice(0, 3));
  if (errors.length) failures += 1;
  await ctx.close();
}

await walk({ width: 1400, height: 1000 }, "desktop", ["Forms", "SEO", "Site health", "Source"]);
await walk({ width: 390, height: 844 }, "mobile", ["Site health", "Forms"]);

/* Hosted: same 8 labels in the sidebar, Forms tab opens. */
{
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
  const http = createServer((req, res2) => {
    let p = req.url.split("?")[0];
    if (p === "/") p = "/index.html";
    const file = join("/home/hatch/workspace/kelik/studio/dist", p);
    if (!existsSync(file) || !statSync(file).isFile()) { res2.writeHead(404); res2.end(); return; }
    res2.writeHead(200, { "content-type": mime[extname(file)] ?? "application/octet-stream" });
    res2.end(readFileSync(file));
  });
  await new Promise((r) => http.listen(0, r));
  const hosted = `http://127.0.0.1:${http.address().port}/`;
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !/ERR_|Failed to load/.test(m.text())) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(hosted, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const labels = await page.evaluate(() =>
    [...document.querySelectorAll(".tab-btn")].map((e) => (e.textContent || "").trim()));
  for (const [label] of SCREENS) {
    check(labels.some((l) => l.includes(label)), `hosted sidebar has ${label}`);
  }
  await page.evaluate(() => {
    if (!window.__kelikBridge?.openTab("forms")) {
      document.querySelector('.tab-btn[data-tab="forms"]')?.click();
    }
  });
  await page.waitForTimeout(700);
  check(await page.evaluate(() => document.body.innerText.includes("Form builder")), "hosted Forms screen open");
  await page.screenshot({ path: `${out}/hosted-forms-desktop.png`, fullPage: true });
  console.log("hosted errors", errors.length, errors.slice(0, 3));
  if (errors.length) failures += 1;
  http.close();
}

await browser.close();
await server.close?.();
console.log(failures === 0 ? "ALL OK" : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
