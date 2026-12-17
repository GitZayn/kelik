// Real proof: load the actual Kelik extension in Chromium,
// set a known window size/position, run the extension's own
// focusChromeWindow (extracted verbatim from background.js)
// in the service worker, and verify bounds/state unchanged.
import { chromium } from "playwright-core";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const extPath = join(process.cwd(), "extension");
const bg = readFileSync(join(extPath, "background.js"), "utf8");
const start = bg.indexOf("async function focusChromeWindow");
const src = bg.slice(start, bg.indexOf("\n}\n", start) + 3);

const ctx = await chromium.launchPersistentContext(
  mkdtempSync(join(tmpdir(), "kelik-ext-")),
  {
    headless: false,
    args: [
      `--disable-extensions-except=${extPath}`,
      `--load-extension=${extPath}`,
      "--window-size=900,650",
      "--window-position=120,80",
      "--no-first-run",
    ],
  },
);
let [worker] = ctx.serviceWorkers();
if (!worker) worker = await ctx.waitForEvent("serviceworker", { timeout: 15000 });
const page = ctx.pages()[0] || (await ctx.newPage());
await page.goto("about:blank");

const result = await worker.evaluate(async (fnSrc) => {
  const focusChromeWindow = eval(`(${fnSrc.replace("async function focusChromeWindow", "async function")})`);
  const win = await chrome.windows.getCurrent();
  const before = { left: win.left, top: win.top, width: win.width, height: win.height, state: win.state };
  await focusChromeWindow(win.id);
  await new Promise((r) => setTimeout(r, 600));
  const afterWin = await chrome.windows.get(win.id);
  const after = { left: afterWin.left, top: afterWin.top, width: afterWin.width, height: afterWin.height, state: afterWin.state };
  return { before, after, same: JSON.stringify(before) === JSON.stringify(after) };
}, src);
console.log(JSON.stringify(result, null, 2));
await ctx.close();
if (!result.same) { console.error("FAIL: window bounds/state changed"); process.exit(1); }
console.log("PASS: Chrome window size/position/state unchanged after focus");
