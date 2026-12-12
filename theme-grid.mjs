/** Theme grid: same Savaira content, every layout theme, desktop+390. */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import * as pw from "playwright-core";
import { startStudioServer } from "./dist/editor/server.js";
import { totpCode } from "./dist/editor/totp.js";

const root = "/tmp/theme-grid";
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });
cpSync("/home/hatch/workspace/kelik-savaira-test/site", `${root}/savaira`, { recursive: true });
rmSync(`${root}/savaira/dist`, { recursive: true, force: true });
rmSync(`${root}/savaira/qa`, { recursive: true, force: true });
const server = await startStudioServer(root, { port: 0 });
const base = server.url.replace(/\/$/, "");
let res = await fetch(`${base}/api/auth/setup`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ username: "zain", password: "velvet compass harvest 42" }),
});
let data = await res.json();
res = await fetch(`${base}/api/auth/setup/confirm`, {
  method: "POST", headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ code: totpCode(data.totpSecret) }),
});
const cookie = res.headers.get("set-cookie").split(";")[0];
const themes = ["editorial", "bold-commerce", "minimal-portfolio", "warm-local", "dark-studio", "classic-corporate"];
mkdirSync("/home/hatch/workspace/kelik/studio/screenshots/themes", { recursive: true });
const browser = await pw.chromium.launch();
for (const [device, width, height] of [["desktop", 1280, 900], ["mobile", 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const [name, value] = cookie.split("=");
  await ctx.addCookies([{ name, value, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();
  for (const theme of themes) {
    await page.goto(`${base}/api/site/savaira/themes/preview/${theme}`);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `/home/hatch/workspace/kelik/studio/screenshots/themes/${theme}-${device}.png` });
    console.log(device, theme, "shot");
  }
  await ctx.close();
}
await browser.close();
await server.close();
