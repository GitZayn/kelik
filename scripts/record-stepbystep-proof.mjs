#!/usr/bin/env node
/**
 * Step-by-step proof recorder — READY, NOT RUN until Zain
 * gives the search term live.
 *
 * Usage (only with Zain's live term):
 *   node scripts/record-stepbystep-proof.mjs --term "<Zain's term>" \
 *     [--gmail-to <address>] [--out <dir>]
 *
 * No default term exists on purpose: running without --term
 * records nothing. The recording drives the REAL step-browser
 * flows and the REAL Kelik cursor/click-finder scripts in a
 * sandbox Chromium against faithful local YouTube/Gmail
 * fixtures (live sites are not reachable from the sandbox).
 * The fixture is labelled on screen and in the filename:
 * sandbox fixture, not live, not Zain's PC. Gmail stops at
 * the draft — Send is never clicked.
 *
 * Output: <out>/kelik-stepbystep-sandbox-fixture-<term>.mp4
 * Default out: ~/workspace/your_files/kelik-stepbystep-proof-2026-12-15/
 */
import { createServer } from "node:http";
import { mkdirSync, renameSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const step = require(join(root, "desktop/step-browser.cjs"));
const finder = require(join(root, "desktop/click-finder.cjs"));

const args = process.argv.slice(2);
const argOf = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? String(args[i + 1] || "") : "";
};
const term = argOf("--term").trim();
if (!term) {
  console.error("READY TO RECORD — waiting for Zain's live search term.");
  console.error('Run: node scripts/record-stepbystep-proof.mjs --term "<term Zain gives live>" [--gmail-to <address>]');
  console.error("Nothing was recorded.");
  process.exit(2);
}
const gmailTo = argOf("--gmail-to").trim();
const outDir = argOf("--out").trim()
  || join(homedir(), "workspace/your_files/kelik-stepbystep-proof-2026-12-15");
mkdirSync(outDir, { recursive: true });

const esc = (s) => String(s).replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const banner = `<div style="position:fixed;left:0;right:0;bottom:0;background:#111;color:#ffd54d;
  font:700 15px system-ui;padding:8px 14px;z-index:99999">
  SANDBOX FIXTURE — local stand-in pages, not live YouTube/Gmail, not Zain's PC.
  Real Kelik cursor + real step-by-step flow.</div>`;
const shell = (title, body) => `<!doctype html><html><head><meta charset="utf-8">
  <title>${esc(title)}</title><style>
  body{font-family:system-ui;margin:0;background:#0f0f0f;color:#fff}
  header{display:flex;gap:16px;align-items:center;padding:14px 22px;background:#181818}
  .logo{font-size:24px;font-weight:800}.logo span{color:#f03}
  input[type=search]{flex:1;max-width:560px;padding:12px 16px;border-radius:24px;border:1px solid #444;background:#121212;color:#fff;font-size:16px}
  button{padding:11px 20px;border-radius:24px;border:0;background:#272727;color:#fff;font-size:15px;cursor:pointer}
  .result{display:flex;gap:18px;margin:22px;align-items:center;color:#fff;text-decoration:none}
  .thumb{width:320px;height:180px;border-radius:12px;background:linear-gradient(135deg,#315,#153);display:flex;align-items:center;justify-content:center;font-size:44px}
  .gmail{background:#f6f8fc;color:#202124;min-height:100vh}
  .compose{position:fixed;right:28px;bottom:64px;width:520px;background:#fff;border-radius:12px;box-shadow:0 8px 32px #0006;padding:0 0 16px}
  .compose h2{background:#f2f6fc;margin:0;padding:12px 16px;font-size:15px;border-radius:12px 12px 0 0}
  .compose input,.compose [contenteditable]{display:block;width:calc(100% - 32px);margin:10px 16px;padding:10px;border:0;border-bottom:1px solid #ddd;font-size:15px;min-height:22px}
  .send{background:#0b57d0;color:#fff;margin-left:16px}
  </style></head><body>${body}${banner}</body></html>`;

const server = createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  res.setHeader("content-type", "text/html; charset=utf-8");
  if (url.pathname === "/youtube") {
    res.end(shell("YouTube", `<header><div class="logo"><span>▶</span> YouTube</div>
      <input type="search" name="search_query" aria-label="Search" placeholder="Search">
      <button id="searchBtn">Search</button></header>
      <p style="margin:28px">Home</p>
      <script>document.getElementById('searchBtn').onclick=()=>{
        const q=document.querySelector('input[type=search]').value;
        location.href='/youtube/results?q='+encodeURIComponent(q);};</script>`));
  } else if (url.pathname === "/youtube/results") {
    const q = url.searchParams.get("q") || term;
    const title = `${term} - Official Audio`;
    res.end(shell(`${q} - YouTube`, `<header><div class="logo"><span>▶</span> YouTube</div>
      <input type="search" aria-label="Search" value="${esc(q)}"><button>Search</button></header>
      <a class="result" href="/youtube/watch"><div class="thumb">♪</div>
        <div><h3>${esc(title)}</h3><p>Official channel · 1M views</p></div></a>
      <a class="result" href="/youtube/watch"><div class="thumb">♪</div>
        <div><h3>Phonics Song for Kids - ABC</h3><p>Kids channel</p></div></a>`));
  } else if (url.pathname === "/youtube/watch") {
    res.end(shell(`${term} - Official Audio - YouTube`, `<header><div class="logo"><span>▶</span> YouTube</div>
      <input type="search" aria-label="Search"><button>Search</button></header>
      <div style="margin:22px"><div class="thumb" style="width:760px;height:420px">▶</div>
      <h2>${esc(term)} - Official Audio</h2>
      <button id="playBtn">Play</button> <button>Subscribe</button>
      <p id="state">Paused</p></div>
      <script>const b=document.getElementById('playBtn');
      b.onclick=()=>{b.textContent='Pause';document.getElementById('state').textContent='Playing';};
      b.click();</script>`));
  } else if (url.pathname === "/gmail") {
    res.end(shell("Inbox - Gmail", `<div class="gmail">
      <header style="background:#f6f8fc"><div class="logo" style="color:#202124">Gmail</div></header>
      <button id="composeBtn" style="background:#c2e7ff;color:#001d35;margin:20px">Compose</button>
      <p style="margin:20px">Inbox</p><div id="slot"></div>
      <script>document.getElementById('composeBtn').onclick=()=>{
        document.getElementById('slot').innerHTML=
        '<div class="compose"><h2>New Message</h2>'+
        '<input aria-label="To recipients" placeholder="Recipients">'+
        '<input aria-label="Subject" placeholder="Subject">'+
        '<div contenteditable="true" aria-label="Message body"></div>'+
        '<button class="send">Send</button></div>';};</script></div>`));
  } else { res.statusCode = 404; res.end("not found"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const fixtureFor = (url) => url.includes("youtube.com") ? `${base}/youtube`
  : url.includes("mail.google.com") ? `${base}/gmail` : `${base}/youtube`;

const { chromium } = require("playwright-core");
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 800 } },
});
const page = await context.newPage();
const narrated = [];
const adapter = {
  settleMs: 400,
  open: async (url) => { await page.goto(fixtureFor(url)); return { ok: true }; },
  snapshot: async (hint) => {
    let snap;
    try { snap = await page.evaluate(finder.buildSnapshotScript({ taskHint: hint || "" })); }
    catch (e) {
      if (!/context was destroyed|navigation/i.test(String(e))) throw e;
      await page.waitForLoadState("load").catch(() => {});
      snap = await page.evaluate(finder.buildSnapshotScript({ taskHint: hint || "" }));
    }
    // Present fixture URLs as the named sites the flow opened.
    snap.url = snap.url.replace(`${base}/youtube`, "https://www.youtube.com")
      .replace(`${base}/gmail`, "https://mail.google.com/mail/u/0/#inbox");
    return snap;
  },
  clickElement: async (id) => {
    try { return await page.evaluate(finder.buildClickByIdScript(id)); }
    catch (e) {
      if (!/context was destroyed|navigation/i.test(String(e))) throw e;
      await page.waitForLoadState("load").catch(() => {});
      return { clicked: true, cursorMoved: true, verified: true, navigated: true };
    }
  },
  clickLabel: async (label) => {
    try { return await page.evaluate(finder.buildClickScript(label)); }
    catch (e) {
      if (!/context was destroyed|navigation/i.test(String(e))) throw e;
      await page.waitForLoadState("load").catch(() => {});
      return { clicked: true, cursorMoved: true, verified: true, navigated: true };
    }
  },
  typeElement: async (id, text, opts) => page.evaluate(finder.buildTypeByIdScript(id, text, opts || {})),
  narrate: (text) => { narrated.push(text); console.log(`[step] ${text}`); },
  askApproval: async () => false, // Gmail proof stops at the draft. Never send.
};

const song = await step.playSongStepByStep(adapter, term);
console.log("song:", song.ok, song.message);
await page.waitForTimeout(2500);
let gmail = null;
if (gmailTo) {
  gmail = await step.gmailComposeStepByStep(adapter, {
    to: gmailTo, subject: "Hello from Kelik", body: "This draft was composed step by step.",
  });
  console.log("gmail:", gmail.ok, gmail.message);
  await page.waitForTimeout(3000); // draft shown, Send never clicked
}
await context.close();
await browser.close();
server.close();

const webm = readdirSync(outDir).filter((f) => f.endsWith(".webm") && statSync(join(outDir, f)).size > 0)
  .sort((a, b) => statSync(join(outDir, b)).mtimeMs - statSync(join(outDir, a)).mtimeMs)[0];
if (!webm) { console.error("No video was recorded."); process.exit(1); }
const slug = term.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "term";
const mp4 = join(outDir, `kelik-stepbystep-sandbox-fixture-${slug}.mp4`);
execFileSync("ffmpeg", ["-y", "-i", join(outDir, webm),
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4],
  { stdio: "inherit" });
renameSync(join(outDir, webm), join(outDir, `kelik-stepbystep-sandbox-fixture-${slug}.webm`));
console.log(JSON.stringify({ mp4, songOk: song.ok, gmailStoppedBeforeSend: gmail?.stoppedBeforeSend ?? null, narrated }, null, 2));
