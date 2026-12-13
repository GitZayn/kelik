/** Appearance + Posts screenshots: both Studios, desktop + 390.
 * Hosted serves studio/ directly (app.js + site-tools.js + lib);
 * editor uses the built server in ../dist (run `npm run build`
 * first for server changes — UI files are served live). */
import http from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "screenshots/appearance-posts");
await mkdir(out, { recursive: true });
let failures = 0;
const check = (label, ok) => { console.log(label, ok ? "OK" : "FAIL"); if (!ok) failures += 1; };

/* ---- hosted Studio (static) ---- */
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/") p = "/index.html";
    const data = await readFile(join(here, p));
    res.writeHead(200, { "content-type": MIME[extname(p)] || "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404); res.end("nf"); }
});
await new Promise((r) => server.listen(0, r));
const hostedBase = `http://127.0.0.1:${server.address().port}`;

/* ---- editor Studio (built server, throwaway site) ---- */
const { startStudioServer } = await import("../dist/editor/server.js");
const { totpCode } = await import("../dist/editor/totp.js");
const root = "/tmp/appearance-posts-audit";
rmSync(root, { recursive: true, force: true });
mkdirSync(join(root, "acme", "src"), { recursive: true });
mkdirSync(join(root, "acme", "blog"), { recursive: true });
const page = (title, heading) => [
  `PAGE "${title}"`, "HEAD", `    TITLE "${title}"`, `    DESCRIPTION "${title} page"`,
  '    LANGUAGE "English"', "END HEAD", "BODY", "    HEADER", '        TEXT "Acme"',
  "        NAV", "            LINK", '                TEXT "Home"', '                URL "index.html"',
  "            END", "        END", "    END", "    MAIN", `        H1 "${heading}"`,
  '        P "Welcome to Acme."', "    END", "    FOOTER", '        TEXT "Copyright Acme"',
  "    END", "END BODY", "END PAGE", "",
].join("\n");
writeFileSync(join(root, "acme", "kelik.json"), JSON.stringify({
  name: "acme", entry: "src/index.kelik", database: { backend: "local" },
  blog: { title: "Acme news", path: "blog.html", author: "Zain" },
  pages: [
    { file: "src/index.kelik", path: "index.html", label: "Home" },
    { file: "src/about.kelik", path: "about.html", label: "About" },
  ],
}, null, 2));
writeFileSync(join(root, "acme", "src", "index.kelik"), page("Home", "Welcome"));
writeFileSync(join(root, "acme", "src", "about.kelik"), page("About", "About us"));
const post = (patch) => ({
  slug: "post", title: "Post", body: "Body text.", excerpt: "", cover: "", coverAlt: "",
  categories: [], tags: [], author: "Zain", status: "draft", publishAt: null,
  seoTitle: "", seoDescription: "", updatedAt: "2026-12-01T09:00:00.000Z", featured: false, ...patch,
});
writeFileSync(join(root, "acme", "blog", "posts.json"), JSON.stringify({ posts: [
  post({ slug: "spring-tips", title: "Spring tips", status: "published", categories: ["Guides"], tags: ["driving"], featured: true }),
  post({ slug: "winter-checks", title: "Winter checks", status: "published", publishAt: "2027-01-05T09:00:00.000Z", categories: ["Guides"], author: "Amina" }),
  post({ slug: "draft-idea", title: "Draft idea", categories: ["News"] }),
] }, null, 2));

const editor = await startStudioServer(root, { port: 0 });
const editorBase = editor.url.replace(/\/$/, "");
let res = await fetch(`${editorBase}/api/auth/setup`, {
  method: "POST", headers: { "content-type": "application/json", origin: editorBase },
  body: JSON.stringify({ username: "zain", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }),
});
const secret = (await res.json()).totpSecret;
res = await fetch(`${editorBase}/api/auth/setup/confirm`, {
  method: "POST", headers: { "content-type": "application/json", origin: editorBase },
  body: JSON.stringify({ code: totpCode(secret) }),
});
const cookie = res.headers.get("set-cookie").split(";")[0];

let browser;
try { browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] }); }
catch { browser = await pw.chromium.launch({ args: ["--no-sandbox"] }); }

for (const [device, width, height] of [["desktop", 1440, 1000], ["mobile-390", 390, 844]]) {
  /* hosted */
  const hpage = await browser.newPage({ viewport: { width, height } });
  const herr = [];
  hpage.on("console", (m) => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) herr.push(m.text()); });
  hpage.on("pageerror", (e) => herr.push(String(e)));
  hpage.on("dialog", async (d) => { await d.dismiss(); });
  await hpage.goto(hostedBase + "/", { waitUntil: "networkidle" });
  await hpage.evaluate(() => localStorage.clear());
  await hpage.reload({ waitUntil: "networkidle" });
  await hpage.waitForTimeout(700);
  if (width < 800) { await hpage.evaluate(() => document.querySelector('.view-btn[data-view="source"]').click()); await hpage.waitForTimeout(300); }
  for (const tab of ["appearance", "posts"]) {
    await hpage.evaluate((t) => document.querySelector(`.tab-btn[data-tab="${t}"]`).click(), tab);
    await hpage.waitForTimeout(400);
    const overflow = await hpage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`hosted ${device} ${tab} no-overflow`, overflow <= 1);
    await hpage.screenshot({ path: join(out, `hosted-${tab}-${device}.png`) });
  }
  const hostedPosts = await hpage.evaluate(() => document.querySelectorAll("#tab-posts tbody tr").length);
  check(`hosted ${device} posts rows`, hostedPosts >= 3);
  const appearanceCards = await hpage.evaluate(() => {
    document.querySelector('.tab-btn[data-tab="appearance"]').click();
    return document.querySelectorAll("[data-appearance-open]").length;
  });
  check(`hosted ${device} appearance cards`, appearanceCards === 9);
  // every Appearance card opens a real, visible screen
  for (const target of ["themes", "design", "sitemenus", "widgets", "headfooter"]) {
    const visible = await hpage.evaluate((t) => {
      document.querySelector('.tab-btn[data-tab="appearance"]').click();
      document.querySelector(`[data-appearance-open="${t}"]`).click();
      const panel = document.querySelector(`#tab-${t}`);
      return !!panel && !panel.hidden && panel.textContent.trim().length > 20;
    }, target);
    check(`hosted ${device} appearance->${target}`, visible);
    await hpage.waitForTimeout(150);
  }
  console.log("hosted", device, "consoleErrors", herr.length, herr.slice(0, 3));
  check(`hosted ${device} console clean`, herr.length === 0);
  await hpage.close();

  /* editor */
  const ctx = await browser.newContext({ viewport: { width, height } });
  const [name, value] = cookie.split("=");
  await ctx.addCookies([{ name, value, domain: "localhost", path: "/" }]);
  const epage = await ctx.newPage();
  const eerr = [];
  epage.on("console", (m) => { if (m.type() === "error" && !m.text().includes("404")) eerr.push(m.text()); });
  epage.on("pageerror", (e) => eerr.push(String(e)));
  epage.on("dialog", async (d) => { await d.dismiss(); });
  await epage.goto(editorBase + "/");
  await epage.waitForTimeout(1000);
  const siteBtn = epage.getByRole("button", { name: /acme/i }).first();
  if (await siteBtn.count()) { await siteBtn.click().catch(() => {}); await epage.waitForTimeout(600); }
  const hasAppearance = await epage.evaluate(() =>
    [...document.querySelectorAll(".nav-group-heading")].some((el) => el.textContent.trim() === "Appearance"));
  check(`editor ${device} Appearance group heading`, hasAppearance);
  await epage.getByRole("button", { name: /Posts/ }).first().click();
  await epage.waitForTimeout(900);
  const editorRows = await epage.evaluate(() => document.querySelectorAll("tbody tr").length);
  check(`editor ${device} posts rows`, editorRows >= 3);
  const overflow = await epage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`editor ${device} posts no-overflow`, overflow <= 1);
  await epage.screenshot({ path: join(out, `editor-posts-${device}.png`), fullPage: device === "desktop" });
  for (const [label, shot] of [["Customizer / Global Styles", "customizer"], ["Menus", "menus"], ["Widgets", "widgets"], ["Theme presets", "themes"], ["Head & Footer", "headfooter"]]) {
    const btn = epage.locator(".sidebar .nav-btn", { hasText: label }).first();
    if (!(await btn.count())) { check(`editor ${device} appearance ${label} present`, false); continue; }
    // On phones the sidebar is hidden and the same items live in
    // the bottom tab bar — click through the DOM there.
    await btn.click({ timeout: 3000 }).catch(() => epage.evaluate((label) => {
      const el = [...document.querySelectorAll(".bottom-tabs button, .sidebar .nav-btn")]
        .find((b) => b.textContent.includes(label));
      if (el) el.click();
    }, label));
    await epage.waitForTimeout(700);
    const text = await epage.evaluate(() => document.querySelector("#main")?.textContent.trim().length || 0);
    check(`editor ${device} appearance ${label} renders`, text > 40);
    await epage.screenshot({ path: join(out, `editor-appearance-${shot}-${device}.png`) });
  }
  console.log("editor", device, "consoleErrors", eerr.length, eerr.slice(0, 3));
  check(`editor ${device} console clean`, eerr.length === 0);
  await ctx.close();
}

await browser.close();
server.close();
await editor.close?.();
console.log(failures ? `FAILURES ${failures}` : "ALL OK");
process.exit(failures ? 1 : 0);
