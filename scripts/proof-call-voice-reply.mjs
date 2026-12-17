import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
process.env.KELIK_HOME = "/tmp/kelik-call-voice-home";
fs.rmSync(process.env.KELIK_HOME, { recursive: true, force: true });
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { createKelikDesktopServer, listenLocal } =
  require("/home/hatch/workspace/kelik/desktop/server.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-call-voice-proof";
fs.mkdirSync(outDir, { recursive: true });
// Actual Kelik desktop server + app page in Chromium. Windows
// SAPI layer is simulated (Linux here): speak() records every
// chunk it is asked to say, first succeeding, then failing with
// a real reason. Call mode (continuous) with speakReplies OFF in
// Settings must still speak; a TTS failure must stay visible.
const spoken = [];
let failMode = false;
const logged = [];
let settingsData = { voice: { language: "en-GB", rate: 0.96, pitch: 1, speakReplies: false, microphone: true } };
const server = createKelikDesktopServer(voice, "3.20.72",
  async () => ({ ok: true, reply: "Done." }),
  { settings: { load: () => settingsData, save: (v) => { settingsData = v; } },
    onError: (code, e) => logged.push(code + ": " + e.message),
    speak: async (text) => {
      spoken.push(text);
      return failMode
        ? { ok: false, engine: "windows-voice", error: "Windows voice could not speak: No audio device" }
        : { ok: true, engine: "windows-voice", voice: "Microsoft Sonia Online (Natural)" };
    },
    stopSpeak: () => true });
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
let errors = 0;
page.on("response", async (r) => { if (r.url().includes("/api/speak")) console.log("SPEAK RESP", r.status(), (await r.text().catch(()=>"")).slice(0,200)); });
page.on("console", (m) => console.log("PAGE", m.type(), m.text().slice(0,200)));
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.addInitScript(() => { window.kelikDesktop = { desktop: true, platform: "win32" }; });
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
// On a call, even with speakReplies off, the reply is spoken.
console.log("chunks", await page.evaluate(() => splitSpeakText("Hello Zain, I am speaking on the call.")));
console.log("eval1", await page.evaluate(async () => { continuous = true; const g0 = speakGen; const r = speak("Hello Zain, I am speaking on the call."); await new Promise(res=>setTimeout(res,300)); return {g0, gen: speakGen, speaking: kelikSpeaking, status: document.getElementById("status").textContent}; })); await page.waitForTimeout(2000);
await page.waitForTimeout(500);
const status1 = await page.evaluate(() => document.getElementById("status").textContent);
await page.screenshot({ path: outDir + "/01-call-reply-spoken.png" });
console.log("spoken chunks:", JSON.stringify(spoken));
console.log("status after success:", status1);
// Now TTS fails: retry + browser fallback, reason stays visible.
failMode = true;
await page.evaluate(async () => { await speak("This reply cannot be spoken."); });
await page.waitForTimeout(500);
const status2 = await page.evaluate(() => document.getElementById("status").textContent);
await page.screenshot({ path: outDir + "/02-tts-failure-visible.png" });
console.log("status after failure:", status2);
console.log("server logged:", JSON.stringify(logged));
console.log("errors:", errors);
await browser.close(); server.close();
const ok = spoken[0] === "Hello Zain, I am speaking on the call."
  && /Listening/.test(status1)
  && /could not speak out loud/i.test(status2)
  && /No audio device/.test(status2)
  && logged.some((l) => l.startsWith("speak-failed"))
  && errors === 0;
if (!ok) process.exit(1);
console.log("PASS");
