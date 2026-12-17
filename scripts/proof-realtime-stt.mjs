import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-stt-proof-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const { executePlan } = require("/home/hatch/workspace/kelik/desktop/execute.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-realtime-stt-proof";
fs.mkdirSync(outDir, { recursive: true });
let settingsData = {};
let partialCalls = 0, finalCalls = 0;
// Engine seam: partial grows with audio length, like Whisper partials.
// Audio is a loud/pause/loud pattern (no TTS on this PC) — the app,
// capture, VAD endpoint, partial display and auto-send are real.
const engine = {
  status: () => ({ available: true, installed: true }),
  install: async () => {},
  transcribe: async (wav, opts) => {
    const secs = Math.max(0, (wav.length - 44) / 32000);
    if (opts && opts.partial) {
      partialCalls++;
      const text = secs < 1.8 ? "open Vercel" : "open Vercel and open the kelik project";
      return { ok: true, text, ms: 120 };
    }
    finalCalls++;
    return { ok: true, text: "open Vercel and open the kelik project", ms: 180 };
  },
};
const server = createKelikDesktopServer(voice, "3.20.72", (plan) => executePlan(plan, {}),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } }, engine });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: [
  "--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
  "--use-file-for-fake-audio-capture=/tmp/kelik-stt-speech.wav",
]});
const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 }, recordVideo: { dir: outDir, size: { width: 1100, height: 850 } } });
await ctx.grantPermissions(["microphone"], { origin: url });
const page = await ctx.newPage();
let errors = 0; page.on("pageerror", e => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
const t0 = Date.now();
await page.evaluate(() => { const m = document.getElementById("mic"); if (m) m.click(); });
// Watch heard line: partial must appear while speaking, survive the
// 0.6s mid-sentence pause (no cut), then auto-send after silence.
let sawPartial = "", sentAt = 0, cutEarly = false;
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(400);
  const state = await page.evaluate(() => ({
    heard: (document.getElementById("heard") || {}).textContent || "",
    status: (document.getElementById("status") || {}).textContent || "",
    bubbles: [...document.querySelectorAll(".bubble,.msg,[class*=bubble]")].map(e => e.textContent).join(" | ").slice(0, 300),
  }));
  console.log(((Date.now() - t0) / 1000).toFixed(1) + "s", JSON.stringify(state));
  if (state.heard.includes("Hearing:")) sawPartial = state.heard;
  if (i === 6) await page.screenshot({ path: outDir + "/01-live-partial.png" });
  if (state.heard.startsWith("You said:")) { sentAt = Date.now() - t0; break; }
}
await page.screenshot({ path: outDir + "/02-auto-sent.png" });
console.log(JSON.stringify({ sawPartial, sentMs: sentAt, partialCalls, finalCalls, errors }));
await ctx.close(); await browser.close(); server.close();
const vids = fs.readdirSync(outDir).filter(f => f.endsWith(".webm"));
if (vids.length) fs.renameSync(outDir + "/" + vids[vids.length - 1], outDir + "/kelik-realtime-stt-real.webm");
console.log("done");
