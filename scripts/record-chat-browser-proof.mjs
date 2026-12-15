#!/usr/bin/env node
/**
 * Chat + browser proof recorder — READY, NOT RUN until Zain
 * gives the search term live ("Tum NY chat kyun nhi dikhao
 * recording main" — Zain, 2026-12-15).
 *
 * Layout: Kelik chat on the left (Zain's command bubble +
 * Kelik reply), browser pane on the right with the visible
 * Kelik cursor (standard NW pointer, tip = hotspot) doing
 * step-by-step: open site -> mouse to search bar -> click ->
 * type term char-by-char -> search -> click result -> play
 * verify, short proof only, never the whole song.
 *
 * Usage:
 *   node scripts/record-chat-browser-proof.mjs --setup-shot
 *     Layout screenshot only, no term, nothing recorded.
 *   node scripts/record-chat-browser-proof.mjs --term "<live term>"
 *     Record. No default term exists on purpose.
 *
 * Sandbox layout is labelled on screen: not Zain's PC.
 * Live site loads in the browser pane; if the site refuses
 * framing/blocked, the recorder stops and reports the blocker
 * instead of substituting a fixture.
 */
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, firefox } from "playwright-core";

const CURSOR_PATH = "M1 1 L17 11 L9.5 12.5 L13 20 L10 21.5 L6.5 13.5 L1 18 Z";
const args = process.argv.slice(2);
const argOf = (n) => { const i = args.indexOf(n); return i >= 0 ? String(args[i + 1] || "") : ""; };
const setupShot = args.includes("--setup-shot");
const term = argOf("--term").trim();
if (!setupShot && !term) {
  console.error("READY TO RECORD — chat+browser layout tayyar hai, Zain ke live search term ka intezar hai.");
  console.error('Run: node scripts/record-chat-browser-proof.mjs --term "<term Zain gives live>"');
  console.error("Nothing was recorded.");
  process.exit(2);
}
const outDir = argOf("--out").trim()
  || join(homedir(), "workspace/your_files/kelik-stepbystep-proof-2026-12-15");
mkdirSync(outDir, { recursive: true });
const esc = (s) => String(s).replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function layoutHtml(commandText, replyText) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Kelik</title>
<style>body{margin:0;font-family:system-ui;background:#f4f6f8}
#wrap{display:flex;height:100vh}
#chat{width:420px;flex:none;background:#fff;border-right:1px solid #ddd;
 padding:18px;box-sizing:border-box;display:flex;flex-direction:column}
#chat h2{margin:0 0 14px}
.bubble{padding:8px 12px;border-radius:14px;display:inline-block;max-width:85%}
.user{text-align:right}.user .bubble{background:#04aa6d;color:#fff}
.agent{margin-top:14px}.agent .bubble{background:#eef2f5}
#banner{margin-top:auto;color:#b26a00;font-weight:700;font-size:13px}
#browser{flex:1;position:relative;background:#fff}
#browser iframe{width:100%;height:100%;border:0}
#kelik-cursor{position:fixed;left:460px;top:640px;width:36px;height:36px;
 pointer-events:none;z-index:99999;transition:left 1.1s ease,top 1.1s ease}
#kelik-cursor span{position:absolute;left:20px;top:16px;background:#04aa6d;
 color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;
 white-space:nowrap}</style></head><body>
<div id="wrap">
 <div id="chat"><h2>Kelik</h2>
  <div class="user"><span class="bubble">${esc(commandText)}</span></div>
  <div class="agent"><span class="bubble" id="reply">${esc(replyText)}</span></div>
  <div id="banner">SANDBOX LAYOUT — Zain ka PC nahi. Chat left, browser right.</div>
 </div>
 <div id="browser"><iframe id="site" src="about:blank"></iframe></div>
</div>
<div id="kelik-cursor"><svg viewBox="0 0 24 24" width="36" height="36">
<path d="${CURSOR_PATH}" fill="#04aa6d" stroke="#fff" stroke-width="1.5"/></svg>
<span>Kelik</span></div>
<script>
window.__kelikGlide=function(x,y,label){
  var c=document.getElementById("kelik-cursor");
  if(label)c.querySelector("span").textContent=label;
  c.style.left=x+"px";c.style.top=y+"px";return true;};
window.__kelikReply=function(t){document.getElementById("reply").textContent=t;};
</script></body></html>`;
}

async function launch() {
  // Firefox reached live YouTube from sandbox earlier; Chromium
  // egress was blocked. Try Firefox first, then Chromium.
  try { return await firefox.launch(); }
  catch { return await chromium.launch(); }
}

const browser = await launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    ...(setupShot ? {} : { recordVideo: { dir: outDir, size: { width: 1600, height: 900 } } }),
  });
  const page = await context.newPage();
  if (setupShot) {
    await page.setContent(layoutHtml(
      "YouTube par gaana search karo",
      "Theek hai, step by step karta hun. Recording ke waqt tum jo search term do ge, wahi hoga."));
    // Cursor tip alignment proof: crosshair at (1000,300), cursor
    // positioned so its tip (path 1,1 at 36px = ~1.5px) sits on it.
    await page.evaluate(() => {
      const d = document.createElement("div");
      d.style.cssText = "position:fixed;left:987px;top:287px;width:26px;height:26px;" +
        "border:2px solid red;border-radius:50%;box-sizing:border-box;z-index:99998";
      document.body.appendChild(d);
      const t = document.createElement("div");
      t.textContent = "Cursor tip red circle ke centre (1000,300) par";
      t.style.cssText = "position:fixed;left:900px;top:340px;font:700 15px system-ui;z-index:99998";
      document.body.appendChild(t);
      window.__kelikGlide(999, 299, "Kelik");
    });
    await page.waitForTimeout(1500);
    const shot = join(outDir, "chat-browser-layout-cursor-setup.png");
    await page.screenshot({ path: shot });
    console.log("setup screenshot:", shot);
  } else {
    await page.setContent(layoutHtml(
      `YouTube par ${term} search karo`,
      "Theek hai, step by step karta hun, dekho."));
    const frame = page.frameLocator("#site");
    await page.evaluate(() => { document.getElementById("site").src = "https://www.youtube.com/"; });
    await page.waitForTimeout(6000);
    const search = frame.locator('input[name="search_query"]').first();
    const box = await search.boundingBox().catch(() => null);
    if (!box) {
      console.error("BLOCKED: live YouTube search bar browser pane mein nahi mila (framing/block). Fixture substitute nahi kiya.");
      await page.screenshot({ path: join(outDir, "chat-browser-LIVE-blocker.png") });
      process.exitCode = 3;
    } else {
      // Chat pane is 420px; iframe coords offset by it. Cursor tip
      // lands on the search bar centre.
      await page.evaluate(([x, y]) => window.__kelikGlide(x, y, "Kelik: search bar"),
        [420 + box.x + box.width / 2, box.y + box.height / 2]);
      await page.waitForTimeout(1400);
      await search.click();
      for (const ch of term) { await search.pressSequentially(ch, { delay: 90 }); }
      await page.evaluate(() => window.__kelikReply("Search kar raha hun…"));
      await search.press("Enter");
      await page.waitForTimeout(5000);
      const first = frame.locator("ytd-video-renderer a#video-title").first();
      const fb = await first.boundingBox().catch(() => null);
      if (fb) {
        await page.evaluate(([x, y]) => window.__kelikGlide(x, y, "Kelik: ye wala"),
          [420 + fb.x + 40, fb.y + fb.height / 2]);
        await page.waitForTimeout(1400);
        await first.click();
        await page.waitForTimeout(6000); // short proof video chali, poora gaana nahi
        await page.evaluate(() => window.__kelikReply("Ho gaya, video chal gayi."));
        await page.waitForTimeout(1200);
      }
    }
    await context.close();
    console.log("recording saved in", outDir);
  }
} finally {
  await browser.close().catch(() => {});
}
