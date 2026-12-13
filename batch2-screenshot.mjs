/** Head & Footer screenshots: editor Studio + hosted, desktop + 390. */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import * as pw from "playwright-core";
import { startStudioServer } from "./dist/editor/server.js";
import { totpCode } from "./dist/editor/totp.js";

const out = "/home/hatch/workspace/kelik/studio/screenshots/batch2";
mkdirSync(out, { recursive: true });

// --- editor Studio on a Savaira copy ---
const root = "/tmp/batch2-audit";
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });
cpSync("/home/hatch/workspace/kelik-savaira-test/site", `${root}/savaira`, { recursive: true });
rmSync(`${root}/savaira/dist`, { recursive: true, force: true });
rmSync(`${root}/savaira/qa`, { recursive: true, force: true });
const server = await startStudioServer(root, { port: 0 });
const base = server.url.replace(/\/$/, "");
let res = await fetch(`${base}/api/auth/setup`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ username: "zain", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }),
});
let data = await res.json();
const secret = data.totpSecret;
res = await fetch(`${base}/api/auth/setup/confirm`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ code: totpCode(secret) }),
});
const cookie = res.headers.get("set-cookie").split(";")[0];

const browser = await pw.chromium.launch();
for (const [device, width, height] of [["desktop", 1400, 1000], ["mobile", 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const [name, value] = cookie.split("=");
  await ctx.addCookies([{ name, value, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base + "/");
  await page.waitForTimeout(900);
  await page.evaluate(async () => {
    const st = await (await fetch("/api/auth/state")).json();
    const sites = await (await fetch("/api/sites")).json();
    const id = sites.sites[0].id;
    await fetch(`/api/site/${id}/database/install`, { method: "POST", headers: { "content-type": "application/json", "x-kelik-csrf": st.csrf }, body: JSON.stringify({ backend: "local", riskConfirmed: true }) });
  });
  await page.reload();
  await page.waitForTimeout(900);
  await page.evaluate(() => { const b=[...document.querySelectorAll("button")].find(e=>e.textContent.trim().endsWith("Builder")); b?.click(); });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { document.querySelector(".builder-block")?.click(); });
  await page.waitForTimeout(600);
  await page.evaluate(() => { document.querySelector(".nav-pick")?.click(); });
  await page.waitForTimeout(600);
  const badgeText = await page.locator("text=Background image").count();
  const spacing = await page.locator(".spacing-grid").count();
  const eyes = await page.locator(".nav-eye").count();
  console.log("editor batch2 bg-panel", badgeText, "spacing-grids", spacing, "eyes", eyes);
  await page.evaluate(() => { const el=[...document.querySelectorAll("h3")].find(e=>e.textContent==="CSS"); el?.scrollIntoView(); });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const wide = await page.evaluate(() => [...document.querySelectorAll("*")]
    .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
    .slice(0, 6).map((el) => el.tagName + "." + el.className + " right=" + Math.round(el.getBoundingClientRect().right)));
  console.log("editor wide elements", wide);
  await page.screenshot({ path: `${out}/editor-batch2-${device}.png`, fullPage: device === "desktop" });
  console.log("editor", device, "errors", errors.length, errors.slice(0, 3), "overflow", overflow);
  await ctx.close();
}
await server.close?.();

// --- hosted Studio static ---
const distDir = "/home/hatch/workspace/kelik/studio/dist";
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const http = createServer((req, res2) => {
  let path = req.url.split("?")[0];
  if (path === "/") path = "/index.html";
  const file = join(distDir, path);
  if (!existsSync(file) || !statSync(file).isFile()) { res2.writeHead(404); res2.end(); return; }
  res2.writeHead(200, { "content-type": mime[extname(file)] ?? "application/octet-stream" });
  res2.end(readFileSync(file));
});
await new Promise((r) => http.listen(0, r));
const hosted = `http://localhost:${http.address().port}`;
for (const [device, width, height] of [["desktop", 1400, 1000], ["mobile", 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(hosted + "/");
  await page.waitForTimeout(1200);
  await page.evaluate(() => { document.querySelector(".section-card")?.click(); });
  await page.waitForTimeout(600);
  await page.evaluate(() => { document.querySelector("[data-nav-path]")?.click(); });
  await page.waitForTimeout(600);
  const cssCount = await page.locator("text=Background image").count();
  const spacing = await page.locator(".spacing-grid").count();
  const eyes = await page.locator(".nav-eye").count();
  const ratios = await page.locator(".ratio-btn").count();
  console.log("hosted batch2 bg-panel", cssCount, "spacing-grids", spacing, "eyes", eyes, "ratio-presets", ratios);
  await page.evaluate(() => { const el=[...document.querySelectorAll("h3")].find(e=>e.textContent==="CSS"); el?.scrollIntoView(); });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: `${out}/hosted-batch2-${device}.png`, fullPage: device === "desktop" });
  console.log("hosted", device, "errors", errors.length, errors.slice(0, 3), "overflow", overflow);
  await ctx.close();
}
http.close();
await browser.close();
console.log("done");
