/** Parity depth screenshots: editor Studio (Comments/Users/Export-Import/Posts/Media) + hosted Manage, desktop + 390. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, extname } from "node:path";
import * as pw from "playwright-core";
import { startStudioServer } from "./dist/editor/server.js";
import { totpCode } from "./dist/editor/totp.js";

const out = "/home/hatch/workspace/kelik/studio/screenshots/parity-depth";
mkdirSync(out, { recursive: true });

// --- editor Studio on a fresh demo site ---
const root = "/tmp/parity-depth-audit";
rmSync(root, { recursive: true, force: true });
mkdirSync(join(root, "demo", "src"), { recursive: true });
mkdirSync(join(root, "demo", "assets"), { recursive: true });
writeFileSync(join(root, "demo", "kelik.json"), JSON.stringify({
  name: "demo", entry: "src/index.kelik", outDir: "dist", target: "html",
  pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
  blog: { title: "News", path: "blog.html" },
}, null, 2));
writeFileSync(join(root, "demo", "src", "index.kelik"),
  "PAGE \"Home\"\nHEAD\n    TITLE \"Demo — Home\"\n    DESCRIPTION \"Demo site.\"\nEND HEAD\nBODY\n    MAIN\n        SECTION\n            H1 \"Demo\"\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n");
mkdirSync(join(root, "demo", "blog"), { recursive: true });
writeFileSync(join(root, "demo", "blog", "posts.json"), JSON.stringify({ posts: [{
  slug: "hello", title: "Hello world", body: "First post.", excerpt: "", cover: "", coverAlt: "",
  categories: ["News"], tags: ["tips"], author: "Sam", status: "published", publishAt: null,
  seoTitle: "", seoDescription: "", updatedAt: "2026-12-01T09:00:00.000Z", featured: true,
}] }, null, 2));
writeFileSync(join(root, "demo", "blog", "comments.json"), JSON.stringify({
  settings: { holdAll: true, maxLinks: 2, blockedWords: [], closeAfterDays: 0 },
  comments: [{
    id: "c-1", postSlug: "hello", parentId: "", author: "Jo", email: "jo@example.co.uk",
    body: "Lovely post, thanks!", status: "pending", createdAt: "2026-12-12T09:00:00.000Z", spamReason: "",
  }],
}, null, 2));
writeFileSync(join(root, "demo", "assets", "van.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));

const server = await startStudioServer(root, { port: 0 });
const base = server.url.replace(/\/$/, "");
let res = await fetch(`${base}/api/auth/setup`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({
    username: "owner", password: "velvet compass harvest 42",
    database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true },
  }),
});
let data = await res.json();
res = await fetch(`${base}/api/auth/setup/confirm`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ code: totpCode(data.totpSecret) }),
});
data = await res.json();
const cookie = res.headers.get("set-cookie").split(";")[0];
const csrf = data.csrf;
// Record the local database choice + invite a user so Users has content.
await fetch(`${base}/api/site/demo/database/install`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: base, cookie, "x-kelik-csrf": csrf },
  body: JSON.stringify({ backend: "local" }),
});
await fetch(`${base}/api/site/demo/users/invite`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: base, cookie, "x-kelik-csrf": csrf },
  body: JSON.stringify({ username: "editor1", email: "e@example.co.uk", role: "editor", localOnlyConfirmed: true }),
});

const browser = await pw.chromium.launch({ args: ["--no-sandbox"] });
let failures = 0;
for (const [device, width, height] of [["desktop", 1400, 1000], ["mobile-390", 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const [name, value] = cookie.split("=");
  await ctx.addCookies([{ name, value, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !(m.location()?.url || "").endsWith("/config.json")) errors.push(m.text() + " @ " + (m.location()?.url || "")); });
  page.on("response", (r) => { if (r.status() === 404) console.log("404", r.url()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", async (d) => { await d.dismiss(); });
  await page.goto(base + "/");
  await page.waitForTimeout(900);
  for (const screen of ["Posts", "Comments", "Media", "Users", "Export / Import"]) {
    await page.getByRole("button", { name: new RegExp(screen.replace("/", "\\/")) }).first().click();
    await page.waitForTimeout(700);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const file = `editor-${screen.toLowerCase().replace(/[^a-z]+/g, "-")}-${device}.png`;
    await page.screenshot({ path: `${out}/${file}` });
    console.log("editor", device, screen, "overflow", overflow);
    if (overflow > 1) failures += 1;
  }
  console.log("editor", device, "consoleErrors", errors.length, errors.slice(0, 3));
  if (errors.length) failures += 1;
  await ctx.close();
}
await server.close?.();

// --- hosted Studio Manage tab ---
const distDir = "/home/hatch/workspace/kelik/studio/dist";
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const http = createServer((req, res2) => {
  let path = req.url.split("?")[0];
  if (path === "/") path = "/index.html";
  try {
    const body = readFileSync(join(distDir, path));
    res2.writeHead(200, { "content-type": mime[extname(path)] || "application/octet-stream" });
    res2.end(body);
  } catch {
    res2.writeHead(404);
    res2.end("nf");
  }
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
  await page.waitForTimeout(800);
  if (width < 800) {
    await page.evaluate(() => document.querySelector('.view-btn[data-view="source"]')?.click());
    await page.waitForTimeout(300);
  }
  await page.evaluate(() => document.querySelector('.tab-btn[data-tab="manage"]').click());
  await page.waitForTimeout(500);
  const text = await page.evaluate(() => document.querySelector("#tab-manage").textContent);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: `${out}/hosted-manage-${device}.png` });
  console.log("hosted", device, "manageVisible", text.includes("Users & roles") && text.includes("Export / Import"), "overflow", overflow, "consoleErrors", errors.length, errors.slice(0, 3));
  if (overflow > 1 || errors.length || !text.includes("Users & roles")) failures += 1;
  await page.close();
}
await browser.close();
http.close();
console.log(failures ? `FAILURES ${failures}` : "ALL OK");
process.exit(failures ? 1 : 0);
