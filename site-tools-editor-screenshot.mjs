/** Site tools screenshots: editor Studio, desktop + 390.
 * Run after `npm run build`. Creates a throwaway site in /tmp. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as pw from "playwright-core";
import { startStudioServer } from "./dist/editor/server.js";
import { totpCode } from "./dist/editor/totp.js";

const out = "/home/hatch/workspace/kelik/studio/screenshots/site-tools";
mkdirSync(out, { recursive: true });

const root = "/tmp/site-tools-audit";
rmSync(root, { recursive: true, force: true });
mkdirSync(join(root, "acme", "src"), { recursive: true });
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
  pages: [
    { file: "src/index.kelik", path: "index.html", label: "Home" },
    { file: "src/about.kelik", path: "about.html", label: "About" },
  ],
}, null, 2));
writeFileSync(join(root, "acme", "src", "index.kelik"), page("Home", "Welcome"));
writeFileSync(join(root, "acme", "src", "about.kelik"), page("About", "About us"));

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

let browser;
try { browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] }); }
catch { browser = await pw.chromium.launch({ args: ["--no-sandbox"] }); }

let failures = 0;
for (const [device, width, height] of [["desktop", 1400, 1000], ["mobile-390", 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const [name, value] = cookie.split("=");
  await ctx.addCookies([{ name, value, domain: "localhost", path: "/" }]);
  const page2 = await ctx.newPage();
  const errors = [];
  page2.on("console", (m) => { if (m.type() === "error" && !m.text().includes("404")) errors.push(m.text()); }); // config.json 404 is the normal no-config boot path
  page2.on("pageerror", (e) => errors.push(String(e)));
  page2.on("dialog", async (d) => { await d.dismiss(); });
  await page2.goto(base + "/");
  await page2.waitForTimeout(1000);
  // Pick the site if the shell opens on My Sites.
  const siteBtn = page2.getByRole("button", { name: /acme/i }).first();
  if (await siteBtn.count()) { await siteBtn.click().catch(() => {}); await page2.waitForTimeout(600); }
  await page2.getByRole("button", { name: /Site tools/ }).first().click();
  await page2.waitForTimeout(900);
  for (const tab of ["Library", "Design", "Menus", "Widgets", "Site settings", "Links"]) {
    const btn = page2.getByRole("button", { name: tab, exact: true }).first();
    if (!(await btn.count())) { console.log("MISSING", device, tab); failures += 1; continue; }
    await btn.click();
    await page2.waitForTimeout(400);
    const overflow = await page2.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) { console.log("OVERFLOW", device, tab, overflow); failures += 1; }
    await page2.screenshot({
      path: `${out}/editor-${tab.toLowerCase().replace(/\s+/g, "-")}-${device}.png`,
      fullPage: device === "desktop",
    });
  }
  console.log("editor", device, "errors", errors.length, errors.slice(0, 3));
  if (errors.length) failures += 1;
  await ctx.close();
}
await browser.close();
await server.close?.();
console.log(failures ? `FAILURES ${failures}` : "ALL OK");
process.exit(failures ? 1 : 0);
