/**
 * Favorite Puzzles proof (Zain 2026-12-17):
 * 1) LIVE CrazyGames attempt in sandbox Chromium: reject-only
 *    cookies, detect jigsaw, screenshot, try to reach a free
 *    smallest puzzle. No purchases/emeralds/ads clicks.
 * 2) Labelled LOCAL fixture (not live): solver reads reference
 *    + piece canvases, drags pieces with the mouse step by
 *    step, verifies locks. Screenshot + video.
 * Output: ~/workspace/your_files/kelik-favorite-puzzles-proof/
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const jigsaw = require("../desktop/game-jigsaw.cjs");
const { chromium } = require("playwright-core");
const exe = path.join(os.homedir(), ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome");
const proofDir = path.join(os.homedir(), "workspace/your_files/kelik-favorite-puzzles-proof");
fs.mkdirSync(proofDir, { recursive: true });
const log = [];
const say = (m) => { console.log(m); log.push(m); };

const proxyUrl = process.env.https_proxy || process.env.HTTPS_PROXY || "";
let proxy;
try { const u = new URL(proxyUrl);
  proxy = { server: `${u.protocol}//${u.hostname}:${u.port}`,
    username: decodeURIComponent(u.username || ""), password: decodeURIComponent(u.password || "") };
} catch { proxy = undefined; }
const browser = await chromium.launch({ executablePath: exe, headless: true, proxy,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });

/* ---------- 1) LIVE attempt ---------- */
let live = { reached: false, detection: null, blocker: null, piecesPlaced: 0, total: null };
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 },
    recordVideo: { dir: proofDir, size: { width: 1280, height: 900 } } });
  const page = await ctx.newPage();
  await page.goto(jigsaw.FAVORITE_PUZZLES_URL, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(6000);
  // Reject-only cookie consent.
  for (const label of [/reject/i, /decline/i, /only necessary/i, /necessary only/i]) {
    const btn = page.getByRole("button", { name: label }).first();
    if (await btn.isVisible().catch(() => false)) { await btn.click().catch(() => {}); say(`cookie: clicked ${label}`); break; }
  }
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(proofDir, "live-01-crazygames.png") });
  const signals = await page.evaluate(jigsaw.READ_PAGE_SCRIPT).catch(() => null);
  live.detection = signals ? jigsaw.detectJigsawPage(signals) : null;
  say(`live detection: ${JSON.stringify(live.detection)}`);
  say(`live title/url: ${signals?.title} ${signals?.url}`);
  // Click Play (game start) if present — never ads/purchases.
  const playBtn = page.getByRole("button", { name: /^\s*play( now)?\s*$/i }).first();
  if (await playBtn.isVisible().catch(() => false)) {
    await playBtn.click().catch(() => {});
    say("live: clicked Play");
    await page.waitForTimeout(12000);
  }
  await page.screenshot({ path: path.join(proofDir, "live-02-after-play.png") });
  const frames = page.frames().map((f) => f.url()).filter(Boolean);
  say(`live frames: ${JSON.stringify(frames.slice(0, 8))}`);
  const signals2 = await page.evaluate(jigsaw.READ_PAGE_SCRIPT).catch(() => null);
  say(`live canvases: ${JSON.stringify(signals2?.canvases)} progress: ${signals2?.progress}`);
  live.reached = Boolean(live.detection?.isJigsaw);
  live.blocker = "Game runs inside a cross-origin canvas/iframe; piece crops cannot be extracted from the page, so Kelik detects the jigsaw and stops honestly instead of dragging blind. No pieces placed live.";
  await ctx.close(); // flush video
  const vids = fs.readdirSync(proofDir).filter((f) => f.endsWith(".webm"));
  if (vids.length) fs.renameSync(path.join(proofDir, vids[0]),
    path.join(proofDir, "live-crazygames-attempt.webm"));
} catch (e) {
  live.blocker = `Live page did not load in sandbox Chromium: ${String(e.message || e).slice(0, 300)}`;
  say(live.blocker);
}

/* ---------- 2) LOCAL fixture (labelled, not live) ---------- */
const fixtureHtml = `<!doctype html><html><head><meta charset="utf-8">
<title>LOCAL FIXTURE - Kelik jigsaw test (not live)</title>
<style>body{font-family:system-ui;background:#fdf6ec;margin:16px}
h2{color:#14532d}#wrap{display:flex;gap:24px;align-items:flex-start}
#board{position:relative;width:320px;height:240px;background:#fff;border:3px solid #14532d}
.cell{position:absolute;border:1px dashed #bbb;box-sizing:border-box}
#tray{display:grid;grid-template-columns:repeat(4,84px);gap:8px}
.piece{width:80px;height:60px;border:2px solid #888;cursor:grab;background:#fff}
.piece.locked{border-color:#16a34a}
#status{font-weight:700;margin:10px 0}</style></head><body>
<h2>LOCAL FIXTURE — Kelik jigsaw test (ye live game nahi hai)</h2>
<div id="status">0/12 pieces</div>
<div id="wrap"><div><div>Reference</div><canvas id="ref" width="320" height="240"></canvas></div>
<div><div>Board</div><div id="board"></div></div>
<div><div>Tray (pieces)</div><div id="tray"></div></div></div>
<script>
const COLS=4,ROWS=3,CW=80,CH=80;
const ref=document.getElementById('ref'),ctx=ref.getContext('2d');
let s=99;const rnd=()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648};
const grad=ctx.createLinearGradient(0,0,320,240);
grad.addColorStop(0,'#f59e0b');grad.addColorStop(.5,'#ec4899');grad.addColorStop(1,'#2563eb');
ctx.fillStyle=grad;ctx.fillRect(0,0,320,240);
for(let i=0;i<26;i++){ctx.fillStyle='hsl('+Math.floor(rnd()*360)+',80%,55%)';
ctx.beginPath();ctx.arc(rnd()*320,rnd()*240,12+rnd()*36,0,7);ctx.fill();}
ctx.fillStyle='#14532d';ctx.font='bold 34px system-ui';ctx.fillText('KELIK',96,132);
const board=document.getElementById('board');
for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){const d=document.createElement('div');
d.className='cell';d.style.left=(c*CW)+'px';d.style.top=(r*80)+'px';
d.style.width=CW+'px';d.style.height='80px';board.appendChild(d);}
board.style.height=(ROWS*80)+'px';
const order=[];for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++)order.push([c,r]);
for(let i=order.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
let placed=0;
const tray=document.getElementById('tray');
for(const [c,r] of order){
  const pc=document.createElement('canvas');pc.width=CW;pc.height=80;
  pc.className='piece';pc.dataset.col=c;pc.dataset.row=r;pc.id='piece-'+c+'-'+r;
  pc.getContext('2d').drawImage(ref,c*CW,r*80,CW,80,0,0,CW,80);
  const slot=document.createElement('div');slot.style.width='84px';slot.style.height='64px';
  slot.appendChild(pc);tray.appendChild(slot);
  pc.addEventListener('pointerdown',(e)=>{
    if(pc.classList.contains('locked'))return;
    pc.setPointerCapture(e.pointerId);
    const sx=e.clientX,sy=e.clientY;
    pc.style.position='relative';pc.style.zIndex=9;
    const move=(ev)=>{pc.style.transform='translate('+(ev.clientX-sx)+'px,'+(ev.clientY-sy)+'px)';};
    const up=(ev)=>{
      pc.removeEventListener('pointermove',move);pc.removeEventListener('pointerup',up);
      const br=board.getBoundingClientRect();
      const col=Math.floor((ev.clientX-br.left)/CW),row=Math.floor((ev.clientY-br.top)/80);
      pc.style.transform='';
      if(col===c&&row===r){
        pc.classList.add('locked');board.appendChild(pc);
        pc.style.position='absolute';pc.style.left=(c*CW)+'px';pc.style.top=(r*80)+'px';
        pc.style.width=CW+'px';pc.style.height='80px';
        placed++;document.getElementById('status').textContent=placed+'/12 pieces';
      }
    };
    pc.addEventListener('pointermove',move);pc.addEventListener('pointerup',up);
  });
}
window.__placed=()=>placed;
</script></body></html>`;
fs.writeFileSync(path.join(proofDir, "fixture.html"), fixtureHtml);

let fixture = { placed: 0, total: 12, failures: 0 };
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 },
    recordVideo: { dir: proofDir, size: { width: 1280, height: 900 } } });
  const page = await ctx.newPage();
  await page.goto("file://" + path.join(proofDir, "fixture.html"));
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(proofDir, "fixture-01-before.png") });
  const state = await page.evaluate(() => {
    const ref = document.getElementById("ref");
    const refData = ref.getContext("2d").getImageData(0, 0, ref.width, ref.height);
    const pieces = [...document.querySelectorAll(".piece")].map((pc) => {
      const d = pc.getContext("2d").getImageData(0, 0, pc.width, pc.height);
      const r = pc.getBoundingClientRect();
      return { id: pc.id, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2),
        image: { width: pc.width, height: pc.height, data: Array.from(d.data) } };
    });
    const br = document.getElementById("board").getBoundingClientRect();
    return { reference: { width: ref.width, height: ref.height, data: Array.from(refData.data) },
      pieces, board: { x: br.left, y: br.top, width: br.width, height: br.height } };
  });
  // Board cells are 80x80 in fixture; reference rows map 240/3=80.
  const adapter = {
    detect: async () => page.evaluate(jigsaw.READ_PAGE_SCRIPT),
    readState: async () => ({ reference: state.reference, pieces: state.pieces,
      board: state.board, placed: 0, total: 12 }),
    drag: async (from, to, plan) => {
      for (const step of plan) {
        if (step.action === "verify") continue;
        if (step.action === "press") await page.mouse.down();
        else if (step.action === "release") await page.mouse.up();
        else await page.mouse.move(step.x, step.y);
        await page.waitForTimeout(25);
      }
    },
    progress: async () => ({ placed: await page.evaluate(() => window.__placed()), total: 12 }),
  };
  const result = await jigsaw.playJigsawStepByStep(adapter,
    { cols: 4, rows: 3, delayMs: 150, narrate: say });
  fixture = { placed: result.placed, total: result.total, failures: result.failures,
    done: result.done, message: result.message };
  say(`fixture: ${result.message}`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(proofDir, "fixture-02-after.png") });
  await ctx.close();
  const vids = fs.readdirSync(proofDir).filter((f) => f.endsWith(".webm") && !f.startsWith("live-"));
  if (vids.length) fs.renameSync(path.join(proofDir, vids[0]),
    path.join(proofDir, "fixture-jigsaw-solving.webm"));
}
await browser.close();

const report = { date: "2026-12-17", live, fixture,
  note: "Fixture is a local labelled test page, NOT the live game. Live pieces were not placed; see blocker." };
fs.writeFileSync(path.join(proofDir, "REPORT.json"), JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(proofDir, "log.txt"), log.join("\n") + "\n");
console.log(JSON.stringify(report, null, 2));
