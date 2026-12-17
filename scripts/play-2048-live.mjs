#!/usr/bin/env node
/**
 * Live 2048 proof: real Chromium, real site, real arrow keys.
 * Usage: node scripts/play-2048-live.mjs [url] [maxMoves] [outDir]
 * Reads the board from the page DOM each turn, expectimax
 * move, keyboard.press, verifies board changed. Saves
 * before/after screenshots, a video recording and a JSON log.
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const g = require("../desktop/game-2048.cjs");
const { chromium } = require("playwright-core");

const url = process.argv[2] || "https://play2048.com/";
const maxMoves = Number(process.argv[3] || 400);
const outDir = process.argv[4] || join(process.env.HOME, "workspace/your_files/kelik-2048-proof");
mkdirSync(outDir, { recursive: true });
const tag = (new URL(url).hostname || url.split("/").pop().replace(/\.html?$/, "")).replace(/[^a-z0-9]+/gi, "-");

const proxyUrl = process.env.https_proxy || process.env.HTTPS_PROXY || "";
let proxy;
if (proxyUrl) { const u = new URL(proxyUrl);
  proxy = { server: `${u.protocol}//${u.hostname}:${u.port}`,
    username: decodeURIComponent(u.username), password: decodeURIComponent(u.password) }; }
const browser = await chromium.launch({ headless: true, proxy });
const context = await browser.newContext({
  viewport: { width: 900, height: 1100 },
  recordVideo: { dir: outDir, size: { width: 900, height: 1100 } },
});
const page = await context.newPage();
const log = { url, startedAt: new Date().toISOString(), moves: [] };
let result;
try {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(3500);
  // Dismiss cookie/consent if present (reject/accept game only).
  for (const label of ["Reject all", "Accept all", "Accept", "Got it", "OK"]) {
    const btn = page.getByRole("button", { name: label, exact: false }).first();
    if (await btn.isVisible().catch(() => false)) { await btn.click().catch(() => {}); break; }
  }
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(outDir, `${tag}-before.png`) });
  const firstRead = await page.evaluate(g.READ_BOARD_SCRIPT).catch(() => null);
  log.firstRead = firstRead;
  log.detection = g.scoreBoardDetection(firstRead || {});
  console.log("detection", log.detection, "tiles", firstRead?.tiles?.length, "score", firstRead?.score);
  // Focus the game (click board area, not a button/link).
  await page.mouse.click(450, 550).catch(() => {});
  result = await g.play2048StepByStep({
    readBoard: () => page.evaluate(g.READ_BOARD_SCRIPT),
    pressKey: async (key) => { await page.keyboard.press(key); },
    swipe: async (dir) => {
      const cx = 450, cy = 550, d = 160;
      const end = { up: [cx, cy - d], down: [cx, cy + d], left: [cx - d, cy], right: [cx + d, cy] }[dir];
      await page.mouse.move(cx, cy); await page.mouse.down();
      await page.mouse.move(end[0], end[1], { steps: 12 }); await page.mouse.up();
    },
    narrate: (t) => console.log(t),
  }, {
    maxMoves,
    moveDelayMs: 160,
    sleep: (ms) => page.waitForTimeout(ms),
  });
  log.result = { ok: result.ok, moves: result.moves, score: result.score,
    maxTile: result.maxTile, won: Boolean(result.won), gameOver: Boolean(result.gameOver),
    message: result.message };
  log.steps = result.steps;
  const finalRead = await page.evaluate(g.READ_BOARD_SCRIPT).catch(() => null);
  log.finalRead = finalRead;
  log.finalBoard = finalRead ? g.boardFromTiles(finalRead.tiles || []) : null;
  await page.screenshot({ path: join(outDir, `${tag}-after.png`) });
  console.log(JSON.stringify(log.result, null, 2));
} catch (err) {
  log.error = String(err && err.message || err);
  console.error("FAILED", log.error);
  await page.screenshot({ path: join(outDir, `${tag}-error.png`) }).catch(() => {});
} finally {
  log.finishedAt = new Date().toISOString();
  writeFileSync(join(outDir, `${tag}-log.json`), JSON.stringify(log, null, 2) + "\n");
  await context.close(); // flushes video
  await browser.close();
}
