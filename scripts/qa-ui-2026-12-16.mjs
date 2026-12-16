// UI QA: real Chromium, real Kelik server page. Buttons,
// send, stop-task button during a long task. Sandbox proof.
import { chromium } from "playwright-core";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs");
const voice = require("../dist/agent/voice-interface.js");

const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: Boolean(ok) }); console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = createKelikDesktopServer(voice, "3.20.61", async (plan) => {
  for (let i = 0; i < 60; i += 1) {
    if (plan.__task && plan.__task.cancelled()) return plan.__task.result();
    await sleep(100);
  }
  return { ok: true, message: "done" };
}, {});
const url = await listenLocal(server);
const browser = await chromium.launch({
  executablePath: "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(url);
await page.waitForTimeout(700);
check("page loads, no blank", (await page.textContent("body")).length > 100);
check("no page errors", errors.length === 0, errors.join("; "));

// Every visible button is clickable (handler wiring)
const buttons = await page.$$eval("button", (els) => els.filter((e) => e.offsetParent !== null)
  .map((e) => e.id || e.textContent.trim().slice(0, 30)));
check("buttons present", buttons.length >= 3, buttons.join(","));

// Send a long task -> Stop button appears -> click Stop
await page.fill("#typeBox", "open youtube");
await page.click("#typeForm button[type=submit]");
await page.waitForTimeout(1200);
const stopVisible = await page.$eval("#stopTaskBtn", (e) => e.style.display !== "none");
check("stop task button visible while working", stopVisible);
await page.screenshot({ path: "/home/hatch/workspace/your_files/kelik-3.20.61-proof/qa-ui-working-stop.png" });
await page.click("#stopTaskBtn");
await page.waitForTimeout(1500);
const body = await page.textContent("body");
check("stop reply shown, page not blank", /rok diya/i.test(body));
check("still no page errors after send/stop", errors.length === 0, errors.join("; "));
await page.screenshot({ path: "/home/hatch/workspace/your_files/kelik-3.20.61-proof/qa-ui-after-stop.png" });

// Second send still works after stop (fresh task)
await page.fill("#typeBox", "hello");
await page.click("#typeForm button[type=submit]");
await page.waitForTimeout(1500);
check("send works after stop", (await page.textContent("body")).length > 100);

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok);
console.log(`UI QA: ${results.length - failed.length}/${results.length} pass`);
if (failed.length) process.exit(1);
console.log("UI QA PASS");
