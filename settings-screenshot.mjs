import * as pw from "playwright-core";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { createKelikDesktopServer, listenLocal } = require("./desktop/server.cjs");
const voice = await import("./dist/agent/voice-interface.js");
const { settingsHtml } = await import("./dist/agent/settings-page.js");
const { normalizeSettings } = await import("./dist/agent/settings.js");
let stored = normalizeSettings(null);
const server = createKelikDesktopServer(voice, "3.20.35", undefined, {
  settingsHtml,
  settings: { load: () => stored, save: (n) => { stored = normalizeSettings(n); return stored; } },
  listen: async () => ({ ok: false, unavailable: true, engine: "unavailable", error: "Native listening is Windows-only for now." }),
});
const base = await listenLocal(server);
const browser = await pw.chromium.launch({ args: ["--no-sandbox"] });
let failures = 0;
for (const [device, width, height] of [["desktop", 1280, 900], ["mobile-390", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(base + "settings", { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const text = await page.evaluate(() => document.body.textContent || "");
  for (const w of ["Kelik Settings", "Voice", "Model", "Kelik Mini (free, offline, built in)", "Save settings"]) {
    const ok = text.includes(w); console.log(device, w, ok ? "OK" : "FAIL"); if (!ok) failures++;
  }
  // Change model + theme, save, reload: values must persist.
  await page.selectOption("#modelProvider", "anthropic");
  await page.fill("#modelName", "claude-test");
  await page.click("#saveBtn");
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const provider = await page.evaluate(() => document.getElementById("modelProvider").value);
  console.log(device, "model saved", provider === "anthropic" ? "OK" : "FAIL " + provider);
  if (provider !== "anthropic") failures++;
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(device, "overflow", overflow); if (overflow > 0) failures++;
  console.log(device, "console errors", errors.length, errors.join("|").slice(0, 200));
  if (errors.length) failures++;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: `/home/hatch/workspace/your_files/kelik-interface-2026-12-14/kelik-settings-${device}.png` });
  await page.close();
}
await browser.close(); server.close();
console.log(failures ? failures + " FAILURES" : "ALL OK");
process.exit(failures ? 1 : 0);
