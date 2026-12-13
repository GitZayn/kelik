/** Menus save success screenshots (Home2 / builder-page links):
 * editor Studio (shared MAK-style layout) + hosted Studio.
 * Run after `npm run build && node scripts/build-studio.mjs`.
 * Throwaway site in /tmp; shots in studio/screenshots/menus-fix/. */
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { join, extname } from "node:path";
import * as pw from "playwright-core";
import { startStudioServer } from "./dist/editor/server.js";
import { totpCode } from "./dist/editor/totp.js";

const out = "/home/hatch/workspace/kelik/studio/screenshots/menus-fix";
mkdirSync(out, { recursive: true });

const LAYOUT = `LAYOUT "main"
HEAD
    TITLE "MAK"
END HEAD
BODY
    HEADER
        DIV
            NAV
                LINK
                    TEXT "Call us"
                    URL "tel:+441234567890"
                END
            END
        END
        DIV
            TEXT "MAK Driving"
            NAV
                PAGES
            END NAV
            NAV
                LINK
                    TEXT "facebook"
                    URL "https://facebook.com/"
                END
            END
        END
    END HEADER
    SLOT
    FOOTER
        NAV
            LINK
                TEXT "Privacy"
                URL "privacy.html"
            END
        END
        TEXT "Copyright MAK"
    END FOOTER
END BODY
END LAYOUT
`;
const pageSrc = (t) => `PAGE "${t}"
HEAD
    TITLE "${t}"
    DESCRIPTION "${t} page"
END HEAD
LAYOUT "main"
BODY
    MAIN
        SECTION
            H1 "${t}"
            P "Welcome to ${t}."
        END SECTION
    END MAIN
END BODY
END PAGE
`;
const PAGES = [
  { file: "src/index.kelik", path: "index.html", label: "Home" },
  { file: "src/home2.kelik", path: "home2.html", label: "Home2" },
  { file: "src/builder-page.kelik", path: "builder-page.html", label: "Builder Page" },
  { file: "src/privacy.kelik", path: "privacy.html", label: "Privacy" },
];

const root = "/tmp/menus-fix-audit";
rmSync(root, { recursive: true, force: true });
mkdirSync(join(root, "mak", "src"), { recursive: true });
mkdirSync(join(root, "mak", "layouts"), { recursive: true });
writeFileSync(join(root, "mak", "kelik.json"), JSON.stringify({
  name: "mak", entry: "src/index.kelik", database: { backend: "local" },
  layouts: { main: "layouts/main.kelik" }, pages: PAGES,
}, null, 2));
writeFileSync(join(root, "mak", "layouts", "main.kelik"), LAYOUT);
for (const p of PAGES) writeFileSync(join(root, "mak", p.file), pageSrc(p.label));

const server = await startStudioServer(root, { port: 0 });
const base = server.url.replace(/\/$/, "");
let res = await fetch(`${base}/api/auth/setup`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ username: "zain", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }),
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

/* ---- Editor Studio ---- */
{
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const [name, value] = cookie.split("=");
  await ctx.addCookies([{ name, value, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("404")) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", async (d) => { await d.accept("Main"); });
  await page.goto(base + "/");
  await page.waitForTimeout(1000);
  const siteBtn = page.getByRole("button", { name: /mak/i }).first();
  if (await siteBtn.count()) { await siteBtn.click().catch(() => {}); await page.waitForTimeout(600); }
  // Appearance > Menus (single entry per screen).
  await page.evaluate(() => {
    const el = [...document.querySelectorAll("button,a")].find((e) => /^(Appearance|Menus)$/.test((e.textContent || "").trim()));
    el?.click();
  });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const el = [...document.querySelectorAll("button,a")].find((e) => /^Menus$/.test((e.textContent || "").trim()));
    el?.click();
  });
  await page.waitForTimeout(900);
  check(await page.evaluate(() => document.body.innerText.includes("Named menus")), "editor menus screen open");
  await page.getByRole("button", { name: "New menu" }).first().click();
  await page.waitForTimeout(400);
  for (const [label, url] of [["Home2", "Home2"], ["Builder", "builder-page"]]) {
    const inputs = page.locator("input[type='text'], input:not([type])");
    // New item label + Address are the last two text inputs on the card.
    const count = await inputs.count();
    await inputs.nth(count - 2).fill(label);
    await inputs.nth(count - 1).fill(url);
    await page.getByRole("button", { name: "Add item" }).first().click();
    await page.waitForTimeout(300);
  }
  // Assign Header location to the new menu (first location select).
  await page.evaluate(() => {
    const selects = [...document.querySelectorAll("select")];
    const header = selects[selects.length - 4];
    if (header && header.options.length > 1) {
      header.value = header.options[1].value;
      header.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Apply menus" }).first().click();
  await page.waitForTimeout(1500);
  const text = await page.evaluate(() => document.body.innerText);
  check(/Menus applied/.test(text), "editor menus applied message");
  check(!/refused/.test(text), "editor no safety refusal");
  await page.screenshot({ path: `${out}/editor-menus-applied-desktop.png`, fullPage: true });
  const layout = readFileSync(join(root, "mak", "layouts", "main.kelik"), "utf8");
  check(layout.includes('URL "home2.html"') && layout.includes('URL "builder-page.html"'), "editor layout links canonical");
  check(layout.includes("tel:+441234567890") && layout.includes("facebook.com") && layout.includes("privacy.html"), "editor layout navs preserved");
  check(!layout.includes("STYLE"), "editor layout no default STYLE injected");
  console.log("editor errors", errors.length, errors.slice(0, 3));
  if (errors.length) failures += 1;
  await ctx.close();
}

/* ---- Hosted Studio ---- */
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
  page.on("dialog", async (d) => { await d.accept("Main"); });
  await page.goto(hosted, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  // Seed Home2 + builder-page pages into the demo project.
  await page.evaluate(() => {
    const s = window.__kelikBridge.getState();
    const home = s.pages[0];
    s.pages.push(
      { ...home, name: "Home2", file: "src/home2.kelik", path: "home2.html" },
      { ...home, name: "Builder Page", file: "src/builder-page.kelik", path: "builder-page.html" },
    );
    window.__kelikBridge.save();
  });
  await page.evaluate(() => {
    if (!window.__kelikBridge.openTab("sitemenus")) {
      document.querySelector('.tab-btn[data-tab="sitemenus"]')?.click();
    }
  });
  await page.waitForTimeout(500);
  check(await page.evaluate(() => document.querySelector("#tab-sitemenus")?.innerText.includes("Menus")), "hosted menus screen open");
  await page.click("#menuCreate");
  await page.waitForTimeout(400);
  for (const [label, url] of [["Home2", "Home2"], ["Builder", "builder-page"]]) {
    await page.fill("#menuItemLabel", label);
    await page.fill("#menuItemUrl", url);
    await page.click("#menuItemAdd");
    await page.waitForTimeout(300);
  }
  await page.evaluate(() => {
    const sel = document.querySelector('[data-menu-location="header"]');
    if (sel && sel.options.length > 1) {
      sel.value = sel.options[1].value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  await page.waitForTimeout(300);
  await page.click("#menusApply");
  await page.waitForTimeout(900);
  const text = await page.evaluate(() => document.body.innerText);
  check(/Menus applied/.test(text), "hosted menus applied toast");
  const sources = await page.evaluate(() => window.__kelikBridge.getState().pages.map((p) => p.source).join("\n"));
  check(sources.includes('URL "home2.html"') && sources.includes('URL "builder-page.html"'), "hosted page links canonical");
  check(!sources.includes('URL "Home2"'), "hosted no label-spelling link saved");
  await page.screenshot({ path: `${out}/hosted-menus-applied-desktop.png`, fullPage: true });
  console.log("hosted errors", errors.length, errors.slice(0, 3));
  if (errors.length) failures += 1;
  http.close();
}

await browser.close();
await server.close?.();
console.log(failures ? `FAILURES ${failures}` : "ALL OK");
process.exit(failures ? 1 : 0);
