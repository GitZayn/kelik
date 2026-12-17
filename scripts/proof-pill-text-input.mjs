import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
const { buildOverlayHtml, createOverlay } = require("/home/hatch/workspace/kelik/desktop/overlay.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-pill-text-proof";
fs.mkdirSync(outDir, { recursive: true });

// Drive the real overlay state machine (fake window records focus).
const sent = [];
class FakeWin {
  constructor(o) { this.opts = o; this.loaded = []; this.focusable = []; this.focused = 0;
    this.webContents = { on() {}, setWindowOpenHandler() {} }; }
  loadURL(u) { this.loaded.push(u); return Promise.resolve(); }
  setBounds() {} setAlwaysOnTop() {} setVisibleOnAllWorkspaces() {}
  setFocusable(v) { this.focusable.push(v); } focus() { this.focused++; } blur() {}
  showInactive() {} hide() {} on() {} isDestroyed() { return false; }
}
const pill = createOverlay({ BrowserWindow: FakeWin,
  screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
  onSend: (t) => sent.push(t), onStop: () => {}, onOpen: () => {} });
pill.show({ mode: "working", step: "Opening YouTube", taskId: 7, clientTaskId: "yt-1" });

const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 300 },
  recordVideo: { dir: outDir, size: { width: 1100, height: 300 } } });
const page = await ctx.newPage();
let errors = 0; page.on("pageerror", () => errors++);
async function showPill(state) {
  const html = buildOverlayHtml(state);
  await page.setContent(`<body style="background:#1a1a1e;display:flex;justify-content:center;padding-top:24px">`
    + html.match(/<body>([\s\S]*)<\/body>/)[1]
    + `<style>${html.match(/<style>([\s\S]*)<\/style>/)[1]} .pill{width:${state.inputOpen ? 620 : 520}px}</style></body>`);
  await page.waitForTimeout(700);
}
// 1. Closed pill mid-task: icon + Working + Type + Stop
await showPill({ mode: "working", step: "Opening YouTube", taskId: 7, clientTaskId: "yt-1" });
console.log("closed:", await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ")));
await page.screenshot({ path: outDir + "/01-pill-type-button.png" });
// 2. Click Type -> real overlay opens input + takes focus only now
pill.handleUrl("kelik-overlay://type");
await showPill(pill.currentState());
await page.click("#pill-input");
await page.type("#pill-input", "song change kardo", { delay: 60 });
await page.waitForTimeout(500);
await page.screenshot({ path: outDir + "/02-pill-typing.png" });
// 3. Enter sends through the real handleUrl path
pill.handleUrl("kelik-overlay://send?text=" + encodeURIComponent("song change kardo"));
console.log("sent:", JSON.stringify(sent), "inputOpen:", pill.currentState().inputOpen);
await showPill({ mode: "working", step: "Working on it", clientTaskId: "pill-1" });
await page.screenshot({ path: outDir + "/03-pill-working-on-it.png" });
// 4. Esc path: reopen then close-input
pill.handleUrl("kelik-overlay://type");
pill.handleUrl("kelik-overlay://close-input");
console.log("after esc inputOpen:", pill.currentState().inputOpen);
console.log("errors:", errors);
await ctx.close(); await browser.close();
const vids = fs.readdirSync(outDir).filter(f => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[vids.length - 1], outDir + "/kelik-pill-text-real.webm");
console.log("done");
