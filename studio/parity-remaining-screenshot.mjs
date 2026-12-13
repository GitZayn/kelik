/** Parity-remaining screenshots: both Studios, desktop + 390.
 * Dashboard, Content types, Edit media, Theme library, Site
 * editor, Booking reminders and Builder tools. Hosted serves
 * studio/ directly; editor uses the built server in ../dist
 * (run `npm run build` + `node scripts/build-studio.mjs` first).
 * Fails on console errors or horizontal overflow. */
import http from "node:http";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "screenshots/parity-remaining");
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

/* ---- editor Studio (built server, seeded throwaway site) ---- */
const { startStudioServer } = await import("../dist/editor/server.js");
const { totpCode } = await import("../dist/editor/totp.js");
const models = await import("../dist/index.js");
const root = "/tmp/parity-remaining-audit";
rmSync(root, { recursive: true, force: true });
mkdirSync(join(root, "acme", "src", "partials"), { recursive: true });
mkdirSync(join(root, "acme", "blog"), { recursive: true });
const page = (title, heading) => [
  `PAGE "${title}"`, "HEAD", `    TITLE "${title}"`, `    DESCRIPTION "${title} page"`,
  '    LANGUAGE "English"', "END HEAD", "STYLES", '    CLASS "my-box"',
  '        PADDING "24px"', '        COLOR "#123456"', "    END", "END STYLES",
  "BODY", "    HEADER", '        TEXT "Acme"',
  "        NAV", "            LINK", '                TEXT "Home"', '                URL "index.html"',
  "            END", "        END", "    END", "    MAIN", `        H1 "${heading}"`,
  '        P "Welcome to Acme."', "        SECTION", '            CLASS "my-box"',
  '            H2 "Our services"', '            P "Driving lessons for everyone."',
  "        END", "    END", "    FOOTER", '        TEXT "Copyright Acme"',
  "    END", "END BODY", "END PAGE", "",
].join("\n");

let content = models.emptyContentStore();
content = models.registerContentType(content, {
  slug: "team", label: "Team members", singular: "Team member",
  permalinkBase: "team", hasArchive: true,
  fields: [
    { name: "role", label: "Role", type: "text", required: true },
    { name: "years", label: "Years teaching", type: "number" },
  ],
  taxonomies: [{ slug: "departments", label: "Departments", hierarchical: true, terms: [] }],
});
content = models.addTerm(content, "departments", { slug: "instructors", label: "Instructors" });
content = models.createEntry(content, "team", {
  title: "Amina Khan", slug: "amina-khan", status: "published",
  values: { role: "Senior instructor", years: 9 },
  terms: { departments: ["instructors"] }, author: "zain",
}).store;
const tomorrow = new Date(Date.now() + 12 * 3600 * 1000);
const bookingDate = tomorrow.toISOString().slice(0, 10);
const bookingTime = tomorrow.toISOString().slice(11, 16);
const PARITY_SEED = {
    contentTypes: content,
    quickDrafts: [{
      id: "draft-1", title: "Spring offer", body: "Ten lessons for the price of nine.",
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    }],
    reminderConfig: {
      enabled: true,
      rules: [{ id: "whatsapp-24h", hoursBefore: 24, channel: "whatsapp", enabled: true }],
    },
    bookings: [{
      id: "booking-1", customerName: "Sam Taylor", serviceName: "Driving lesson",
      date: bookingDate, start: bookingTime, end: bookingTime,
      email: "sam@example.com", phone: "+447700900123", status: "confirmed",
      remindersSent: [],
    }],
};
writeFileSync(join(root, "acme", "kelik.json"), JSON.stringify({
  name: "acme", entry: "src/index.kelik", database: { backend: "local" },
  blog: { title: "Acme news", path: "blog.html", author: "Zain" },
  pages: [
    { file: "src/index.kelik", path: "index.html", label: "Home" },
    { file: "src/about.kelik", path: "about.html", label: "About" },
  ],
  parityRemaining: PARITY_SEED,
}, null, 2));
writeFileSync(join(root, "acme", "src", "index.kelik"), page("Home", "Welcome"));
writeFileSync(join(root, "acme", "src", "about.kelik"), page("About", "About us"));
writeFileSync(join(root, "acme", "src", "partials", "header.kelik"), [
  "HEADER", '    TEXT "Acme Driving"', "    NAV", "        LINK",
  '            TEXT "Home"', '            URL "index.html"', "        END",
  "    END", "END", "",
].join("\n"));
writeFileSync(join(root, "acme", "blog", "posts.json"), JSON.stringify({ posts: [{
  slug: "spring-tips", title: "Spring tips", body: "Body text.", excerpt: "", cover: "",
  coverAlt: "", categories: ["Guides"], tags: [], author: "Zain", status: "published",
  publishAt: null, seoTitle: "", seoDescription: "", featured: false,
  updatedAt: "2026-12-01T09:00:00.000Z",
}] }, null, 2));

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
// First-run setup may rewrite kelik.json; restore the seed.
{
  const configPath = join(root, "acme", "kelik.json");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  config.parityRemaining = PARITY_SEED;
  writeFileSync(configPath, JSON.stringify(config, null, 2));
}

let browser;
try { browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] }); }
catch { browser = await pw.chromium.launch({ args: ["--no-sandbox"] }); }

const overflowOf = (page) => page.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);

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
  if (width < 800) {
    await hpage.evaluate(() => document.querySelector('.view-btn[data-view="source"]')?.click());
    await hpage.waitForTimeout(300);
  }
  for (const tab of ["dashboard", "content-types", "media-edit", "theme-library", "site-editor", "booking"]) {
    await hpage.evaluate((t) => {
      const btn = document.querySelector(`.tab-btn[data-tab="${t}"]`);
      if (btn) { btn.click(); return; }
      // Appearance-hub-only screens: open via the hub card.
      document.querySelector('.tab-btn[data-tab="appearance"]')?.click();
      document.querySelector(`[data-appearance-open="${t}"]`)?.click();
    }, tab);
    await hpage.waitForTimeout(450);
    const panel = await hpage.evaluate((t) => {
      const el = document.querySelector(`#tab-${t}`);
      return { visible: !!el && !el.hidden, text: el ? el.textContent.trim().length : 0 };
    }, tab);
    check(`hosted ${device} ${tab} renders`, panel.visible && panel.text > 60);
    check(`hosted ${device} ${tab} no-overflow`, (await overflowOf(hpage)) <= 1);
    await hpage.evaluate((t) => document.querySelector(`#tab-${t}`)?.scrollIntoView(), tab);
    await hpage.waitForTimeout(200);
    await hpage.screenshot({ path: join(out, `hosted-${tab}-${device}.png`) });
  }
  // Command palette
  await hpage.keyboard.press("Control+k");
  await hpage.waitForTimeout(300);
  const palette = await hpage.evaluate(() =>
    document.body.textContent.includes("Search Studio"));
  check(`hosted ${device} command palette`, palette);
  await hpage.screenshot({ path: join(out, `hosted-command-palette-${device}.png`) });
  await hpage.keyboard.press("Escape");
  // Builder tools (main panels; select a block for the prop panel)
  await hpage.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector("#sectionList .block-card")?.click();
  });
  await hpage.waitForTimeout(700);
  const builderText = await hpage.evaluate(() =>
    (document.querySelector("#sectionList")?.textContent || "") +
    (document.querySelector("#propPanel")?.textContent || "") +
    (document.querySelector("#palette")?.textContent || ""));
  check(`hosted ${device} builder tools`, /Session steps|Classes|Font/.test(builderText));
  check(`hosted ${device} builder no-overflow`, (await overflowOf(hpage)) <= 1);
  await hpage.screenshot({ path: join(out, `hosted-builder-${device}.png`) });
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
  const clickNav = async (label) => {
    const ok = await epage.evaluate((label) => {
      const el = [...document.querySelectorAll(".sidebar .nav-btn, .bottom-tabs button")]
        .find((b) => b.textContent.trim().includes(label));
      if (!el) return false;
      el.click();
      return true;
    }, label);
    await epage.waitForTimeout(800);
    return ok;
  };
  for (const [label, shot, needle] of [
    ["Dashboard", "dashboard", "At a glance"],
    ["Content types", "content-types", "Team members"],
    ["Media", "media-edit", "Choose an image"],
    ["Installed themes", "theme-library", "Install a theme"],
    ["Site editor", "site-editor", "Templates"],
    ["Booking", "booking", "Reminder rules"],
  ]) {
    check(`editor ${device} ${shot} nav`, await clickNav(label));
    if (shot === "media-edit") {
      await epage.waitForTimeout(800);
      await epage.evaluate(() => [...document.querySelectorAll("#main button")]
        .find((b) => b.textContent.includes("Edit media"))?.click());
    }
    await epage.waitForFunction((n) =>
      (document.querySelector("#main")?.textContent || "").includes(n),
      needle, { timeout: 5000 }).catch(() => {});
    const text = await epage.evaluate(() => document.querySelector("#main")?.textContent || "");
    check(`editor ${device} ${shot} renders`, text.includes(needle));
    check(`editor ${device} ${shot} no-overflow`, (await overflowOf(epage)) <= 1);
    await epage.screenshot({ path: join(out, `editor-${shot}-${device}.png`) });
  }
  await epage.keyboard.press("Control+k");
  await epage.waitForTimeout(300);
  const ePalette = await epage.evaluate(() => document.body.textContent.includes("Search Studio"));
  check(`editor ${device} command palette`, ePalette);
  await epage.screenshot({ path: join(out, `editor-command-palette-${device}.png`) });
  await epage.keyboard.press("Escape");
  check(`editor ${device} builder nav`, await clickNav("Builder"));
  await epage.waitForTimeout(900);
  const eBuilder = await epage.evaluate(() => document.querySelector("#main")?.textContent || "");
  check(`editor ${device} builder tools`,
    eBuilder.includes("Session steps") && eBuilder.includes("Classes") &&
    eBuilder.includes("Font library") && eBuilder.includes("Latest posts (query loop)"));
  check(`editor ${device} builder no-overflow`, (await overflowOf(epage)) <= 1);
  await epage.screenshot({ path: join(out, `editor-builder-${device}.png`) });
  console.log("editor", device, "consoleErrors", eerr.length, eerr.slice(0, 3));
  check(`editor ${device} console clean`, eerr.length === 0);
  await ctx.close();
}

await browser.close();
server.close();
await editor.close?.();
console.log(failures ? `FAILURES ${failures}` : "ALL OK");
process.exit(failures ? 1 : 0);
