/** Studio audit: real editor server on a Savaira copy, every sidebar screen. */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import * as pw from "playwright-core";
import { startStudioServer } from "./dist/editor/server.js";
import { totpCode } from "./dist/editor/totp.js";

const root = "/tmp/studio-audit";
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });
cpSync("/home/hatch/workspace/kelik-savaira-test/site", `${root}/savaira`, { recursive: true });
rmSync(`${root}/savaira/dist`, { recursive: true, force: true });
rmSync(`${root}/savaira/qa`, { recursive: true, force: true });

const server = await startStudioServer(root, { port: 0 });
const base = server.url.replace(/\/$/, "");
console.log("server", base);

// auth setup via API
let res = await fetch(`${base}/api/auth/setup`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ username: "zain", password: "velvet compass harvest 42" }),
});
let data = await res.json();
const secret = data.totpSecret;
res = await fetch(`${base}/api/auth/setup/confirm`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ code: totpCode(secret) }),
});
data = await res.json();
const cookie = res.headers.get("set-cookie").split(";")[0];
console.log("auth ok", data.ok);

const screens = ["My Sites", "Create Website", "Edit", "Builder", "Themes", "Posts", "Media", "Shop", "Extensions", "Pages", "Database", "Admin", "Publish", "Settings"];
mkdirSync("/home/hatch/workspace/kelik/studio/screenshots/audit", { recursive: true });
const browser = await pw.chromium.launch();
const results = [];
for (const [device, width, height] of [["desktop", 1400, 1000], ["mobile", 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const [name, value] = cookie.split("=");
  await ctx.addCookies([{ name, value, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(r.status() + " " + r.url()); });
  page.on("requestfailed", (r) => errors.push("FAILED " + r.url()));
  await page.goto(base + "/");
  await page.waitForTimeout(900);
  for (const screen of screens) {
    errors.length = 0;
    try {
      const btn = page.locator("button:visible", { hasText: device === "mobile" && screen === "Create Website" ? "Create" : screen }).first();
      await btn.scrollIntoViewIfNeeded();
      await btn.click({ timeout: 5000 });
      await page.waitForTimeout(1100);
      const heading = await page.locator(".main h1").first().textContent().catch(() => "(no h1)");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const alerts = await page.locator(".main .alert-bad").allTextContents();
      const slug = screen.toLowerCase().replace(/[^a-z]+/g, "-");
      await page.screenshot({ path: `/home/hatch/workspace/kelik/studio/screenshots/audit/${slug}-${device}.png` });
      results.push({ device, screen, heading: heading?.trim(), overflow, alerts, errors: [...errors] });
      console.log(device, screen, "|", heading?.trim(), "| overflow", overflow, "| alerts", JSON.stringify(alerts), "| errors", errors.length);
    } catch (e) {
      results.push({ device, screen, error: String(e).slice(0, 200) });
      console.log(device, screen, "FAILED", String(e).slice(0, 160));
    }
  }
  // Database risk flow via UI: install local, open disconnect warning
  try {
    await page.locator("button:visible", { hasText: "Database" }).first().click();
    await page.waitForTimeout(900);
    const disconnect = page.locator("button:visible", { hasText: "Disconnect database" }).first();
    if (await disconnect.count() === 0) {
      await page.locator("button:visible", { hasText: "Local" }).first().click();
      await page.waitForTimeout(500);
      await page.locator("button:visible", { hasText: "Use local storage" }).first().click();
      await page.waitForTimeout(800);
      const pwInput = page.locator('.modal-box input[type="password"]').first();
      if (await pwInput.count() > 0) {
        await pwInput.fill("velvet compass harvest 42");
        await page.locator(".modal-box input").nth(1).fill(totpCode(secret));
        await page.locator(".modal-box button:visible", { hasText: /confirm|continue|verify/i }).first().click();
        await page.waitForTimeout(1200);
      }
    }
    await page.locator("button:visible", { hasText: "Disconnect database" }).first().scrollIntoViewIfNeeded();
    await page.locator("button:visible", { hasText: "Disconnect database" }).first().click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `/home/hatch/workspace/kelik/studio/screenshots/audit/database-risk-warning-${device}.png` });
    console.log(device, "database risk modal screenshot done");
    await page.locator("button:visible", { hasText: "Cancel" }).first().click();
  } catch (e) {
    console.log(device, "database risk flow FAILED", String(e).slice(0, 200));
  }
  await ctx.close();
}
await browser.close();
await server.close();
console.log(JSON.stringify(results, null, 1));
