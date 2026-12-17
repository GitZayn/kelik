import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const game = require('../desktop/game-words.cjs');
const proofDir = process.env.HOME + '/workspace/your_files/kelik-words-of-wonders-proof';
fs.mkdirSync(proofDir, { recursive: true });
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 900, height: 900 }, recordVideo: { dir: proofDir, size: { width: 900, height: 900 } } });
const page = await ctx.newPage();
await page.goto('file:///tmp/wow/fixture.html');
await page.waitForTimeout(500);
const detect = await page.evaluate(game.DETECT_SCRIPT);
console.log('DETECT confidence', detect.confidence, 'letters', detect.letters.map(l=>l.ch).join(''));
await page.screenshot({ path: proofDir + '/fixture-01-start.png' });
const adapter = {
  async readState() {
    const d = await page.evaluate(game.DETECT_SCRIPT);
    const s = await page.evaluate(() => window.__wowState());
    return { letters: d.letters, ...s };
  },
  async drag(points) {
    await page.mouse.move(points[0].x, points[0].y, { steps: 8 });
    await page.mouse.down();
    for (const p of points.slice(1)) { await page.mouse.move(p.x, p.y, { steps: 8 }); await page.waitForTimeout(50); }
    await page.waitForTimeout(120);
    await page.mouse.up();
  },
  narrate: (m) => console.log('KELIK:', m),
};
const result = await game.playWordsStepByStep(adapter, { moveDelayMs: 350, maxAttempts: 40 });
console.log('RESULT ok', result.ok, 'levelComplete', !!result.levelComplete, 'attempts', result.attempts);
console.log('ACCEPTED', result.accepted.join(','));
console.log('REJECTED', result.rejected.join(','));
console.log(result.message);
await page.waitForTimeout(700);
await page.screenshot({ path: proofDir + '/fixture-02-after.png' });
fs.writeFileSync(proofDir + '/fixture-result.json', JSON.stringify({ detect, result }, null, 2));
await ctx.close();
await browser.close();
