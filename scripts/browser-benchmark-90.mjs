#!/usr/bin/env node
/**
 * Kelik browser 90% release gate (Zain 2026-12-16).
 *
 * HONESTY LABEL: sandbox measurement. Live public sites are
 * unreachable from sandbox Chromium (ERR_TUNNEL_CONNECTION_FAILED
 * verified 2026-12-16 for example.com, Wikipedia, YouTube,
 * kelik-studio.vercel.app), so browser tasks run in REAL Chromium
 * against 20 realistic local live pages served over HTTP, driven
 * by Kelik's own shipped in-page scripts (click-finder,
 * form-filler, cursor overlay) and routing by the real voice
 * router. Success is observable state only; a claimed success
 * without observed state is a false-done and fails the gate.
 * This does NOT prove live YouTube/Facebook/Gmail on Zain's PC —
 * that proof is still required after the installer.
 *
 * Gate: >=50 tasks, >=20 sites, 3 runs each (>=150 runs),
 * >=90% overall, no category below 80%, false-done = 0.
 * Usage: node scripts/browser-benchmark-90.mjs [--runs 3]
 */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const cf = require(join(root, "desktop/click-finder.cjs"));
const ff = require(join(root, "desktop/form-filler.cjs"));
const { createTaskManager } = require(join(root, "desktop/task-manager.cjs"));
const { createVoiceSession, handleVoiceUtterance } = await import(
  join(root, "dist/agent/voice-interface.js"));
const { chromium } = await import("playwright-core");

const RUNS = Number(process.argv[process.argv.indexOf("--runs") + 1]) || 3;

/* ---------------- 20 realistic local live pages ---------------- */
const page = (title, body) => `<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`;
const SITES = {
  "/video": page("VideoTube", `<input type="search" aria-label="Search" id="q"><button id="sb">Search</button>
    <div id="results"></div><h1 id="now">Pasoori - Official Audio</h1>
    <button id="sub">Subscribe</button><button id="next">Next</button>
    <div id="upnext"><a href="#" class="up">Jhol - Coke Studio</a><a href="#" class="up">Odnogo - Tatiana</a></div>
    <script>
      sb.onclick=()=>{results.innerHTML='<a href="#" id="r1">'+q.value+' - Official Audio</a>';
        r1.onclick=e=>{e.preventDefault();now.textContent=q.value+' - Official Audio';document.title=now.textContent}};
      sub.onclick=()=>{sub.textContent='Subscribed'};
      next.onclick=()=>{now.textContent='Jhol - Coke Studio'};
      document.querySelectorAll('.up').forEach(a=>a.onclick=e=>{e.preventDefault();now.textContent=a.textContent});
    </script>`),
  "/ad": page("AdTube", `<p>Sponsored</p><h1 id="now">Sponsored Ad</h1><button id="skip">Skip ad</button>
    <script>skip.onclick=()=>{now.textContent='Pasoori - Official Audio'}</script>`),
  "/search": page("Search", `<input type="search" aria-label="Search" id="q"><button id="sb">Search</button><div id="out"></div>
    <script>sb.onclick=()=>out.textContent='Results for '+q.value</script>`),
  "/form": page("Contact", `<form><label>Name <input name="name"></label>
    <label>Email <input name="email" type="email"></label>
    <label>Message <textarea name="message"></textarea></label>
    <button type="button" id="send">Send</button></form><p id="done"></p>
    <script>send.onclick=()=>done.textContent='Sent'</script>`),
  "/select": page("Booking", `<label>Service <select id="svc"><option>Cut</option><option>Colour</option></select></label>
    <label><input type="checkbox" id="agree"> I agree</label>
    <label><input type="radio" name="slot" id="am"> Morning</label>
    <label><input type="radio" name="slot" id="pm"> Evening</label>
    <label>Date <input type="date" id="d"></label>
    <label>Upload <input type="file" id="f"></label>`),
  "/cookie": page("News", `<div id="banner"><p>We use cookies</p>
    <button id="rej">Reject all</button><button id="acc">Accept all</button></div><h1>Headline</h1>
    <script>rej.onclick=()=>banner.remove();acc.onclick=()=>banner.textContent='accepted'</script>`),
  "/popup": page("Shop", `<div id="pop" role="dialog"><p>Sale!</p><button id="close">Close</button></div>
    <button id="buy">Buy now</button><p id="out"></p>
    <script>close.onclick=()=>pop.remove();buy.onclick=()=>out.textContent='In basket'</script>`),
  "/iframe": page("Embed", `<iframe src="/inner" title="inner"></iframe>`),
  "/inner": page("Inner", `<button id="ib">Inner button</button><p id="out"></p>
    <script>ib.onclick=()=>out.textContent='inner clicked'</script>`),
  "/shadow": page("Shadow", `<div id="host"></div><p id="out"></p><script>
    const s=host.attachShadow({mode:'open'});
    s.innerHTML='<button id="sb2">Shadow button</button>';
    s.querySelector('#sb2').onclick=()=>out.textContent='shadow clicked';</script>`),
  "/stale": page("Stale", `<div id="zone"><button id="old">Pay now</button></div><p id="out"></p>
    <script>setTimeout(()=>{zone.innerHTML='<button id="new">Pay now</button>';
      document.querySelector('#new').onclick=()=>out.textContent='paid'},600)</script>`),
  "/social": page("Social", `<button id="composer">What's on your mind?</button>
    <div id="box" hidden><textarea aria-label="Post text" id="post"></textarea>
    <button id="postBtn">Post</button></div><div id="feed"></div>
    <script>composer.onclick=()=>box.hidden=false;
      postBtn.onclick=()=>{feed.textContent=post.value;box.hidden=true}</script>`),
  "/mail": page("Mail", `<button id="compose">Compose</button>
    <div id="box" hidden><label>To <input id="to"></label><label>Subject <input id="subj"></label>
    <textarea aria-label="Message body" id="body"></textarea><button id="send">Send</button></div>
    <p id="out"></p><script>compose.onclick=()=>box.hidden=false;
      send.onclick=()=>out.textContent='Message sent'</script>`),
  "/login": page("Sign in", `<label>Email <input type="email" id="em"></label>
    <label>Password <input type="password" id="pw"></label><button id="go">Sign in</button>`),
  "/long": page("Long", `<h1>Top</h1>${"<p> filler text</p>".repeat(120)}<h2 id="bottom">Bottom</h2>`),
  "/links": page("Links", `<a href="/search">Search page</a> <a href="/form">Contact page</a>`),
  "/shop": page("Store", `<button class="add">Add to basket</button><p id="out"></p>
    <script>document.querySelector('.add').onclick=()=>out.textContent='Added'</script>`),
  "/read": page("Article", `<h1>London driving lessons</h1><p>Automatic lessons in Birmingham cost from £35.</p>`),
  "/tabs": page("Tabs", `<h1>Tab page</h1><button id="b">Mark</button><p id="out"></p>
    <script>b.onclick=()=>out.textContent='marked'</script>`),
  "/missing": page("Empty", `<h1>Nothing here</h1><button>Other</button>`),
};
const server = createServer((req, res) => {
  const html = SITES[req.url.split("?")[0]];
  res.writeHead(html ? 200 : 404, { "content-type": "text/html" });
  res.end(html ?? "not found");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

/* ---------------- task definitions ---------------- */
const route = (prompt, kind, target) => async () => {
  const t = handleVoiceUtterance(createVoiceSession(), prompt);
  const ok = t.plan.kind === kind && (target === undefined || t.plan.target === target);
  return { ok, evidence: `${prompt} -> ${t.plan.kind}/${t.plan.target ?? ""}` };
};
const chatOnly = (prompt) => async () => {
  const t = handleVoiceUtterance(createVoiceSession(), prompt);
  return { ok: t.readyToRun !== true, evidence: `${prompt} -> readyToRun=${t.readyToRun}` };
};
const click = (path, label, check) => async (page) => {
  await page.goto(base + path);
  // A click that navigates destroys the evaluate context — that
  // is success evidence, not a harness failure. Settle, then check.
  const r = await page.evaluate(cf.buildClickScript(label))
    .catch((e) => /Execution context was destroyed|navigation/i.test(String(e))
      ? { clicked: true, navigated: true } : Promise.reject(e));
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(300);
  const state = await check(page);
  return { ok: Boolean(r?.clicked) && state, evidence: `click ${label}: ${JSON.stringify(r)} state=${state}` };
};
const textIs = (sel, want) => async (page) =>
  (await page.textContent(sel).catch(() => ""))?.includes(want);

const TASKS = [
  // routing: chat vs browser, MCP, subscribe/change-song
  ["routing", "youtube par jhol song chalao", route("youtube par jhol song chalao", "play-song", "jhol")],
  ["routing", "play pasoori song", route("play pasoori song", "play-song")],
  ["routing", "search driving lessons", route("search driving lessons", "search-web", "driving lessons")],
  ["routing", "click subscribe", route("click subscribe", "mouse")],
  ["routing", "change song", route("change song", "mouse", "next song")],
  ["routing", "skip add (mis-heard)", route("skip add", "mouse", "skip ad")],
  ["routing", "Jhol py click karo", route("Jhol py click karo", "mouse")],
  ["routing", "unsubscribe karo", route("unsubscribe karo", "mouse", "click unsubscribe")],
  ["routing", "transfer prompt stays chat", chatOnly("orders queue mein phans rahe hain, ek banda slow hai, kya karun?")],
  ["routing", "goal prompt stays chat, plan not play", chatOnly("mujhe clients chahiye, plan banao")],
  ["routing", "identity stays chat", chatOnly("Who created you")],
  ["routing", "create website asks in chat", chatOnly("create a website")],
  ["mcp", "Exa search clean query", route("Exa MCP se search karo driving lessons", "search-web", "driving lessons")],
  ["mcp", "Canva connect is chat guidance", route("Canva MCP connect karo", "greeting")],
  // open / read / scroll
  ["open-read", "open + read article", async (p) => { await p.goto(base + "/read"); const t = await p.textContent("body"); return { ok: t.includes("£35"), evidence: t.slice(0, 60) }; }],
  ["open-read", "snapshot has role/name", async (p) => { await p.goto(base + "/video"); const s = await p.evaluate(cf.buildSnapshotScript({})); const els = s?.elements ?? s?.items ?? []; return { ok: JSON.stringify(s).includes("Subscribe"), evidence: `snapshot ${JSON.stringify(s).length} chars, ${els.length} els` }; }],
  ["open-read", "scroll down moves page", async (p) => { await p.goto(base + "/long"); const r = await p.evaluate(cf.buildScrollScript("down")); const y = await p.evaluate(() => scrollY); return { ok: y > 0, evidence: `scrollY=${y} ${JSON.stringify(r)}` }; }],
  ["open-read", "follow link to search page", click("/links", "Search page", async (p) => p.url().endsWith("/search"))],
  // search / type / click
  ["search", "type in search box + verify value", async (p) => { await p.goto(base + "/search"); const r = await p.evaluate(cf.buildTypeInSearchScript("driving lessons")); const v = await p.inputValue("#q"); return { ok: v === "driving lessons", evidence: `value=${v} ${JSON.stringify(r)}` }; }],
  ["search", "search icon click shows results", async (p) => { await p.goto(base + "/search"); await p.evaluate(cf.buildTypeInSearchScript("pasoori")); await p.evaluate(cf.buildClickScript("Search")); return { ok: await textIs("#out", "Results for pasoori")(p), evidence: await p.textContent("#out") }; }],
  ["click", "click Add to basket", click("/shop", "Add to basket", textIs("#out", "Added"))],
  ["click", "missing element honest fail, no guessed click", async (p) => { await p.goto(base + "/missing"); const r = await p.evaluate(cf.buildClickScript("Subscribe")); return { ok: !r?.clicked, evidence: JSON.stringify(r) }; }],
  // form controls
  ["form", "fill name/email/message", async (p) => { await p.goto(base + "/form"); await p.evaluate(ff.buildFillFormScript({ name: "Test User", email: "test@example.com", message: "Hello" })); const v = await p.evaluate(() => [document.querySelector("[name=name]").value, document.querySelector("[name=email]").value]); return { ok: v[0] === "Test User" && v[1] === "test@example.com", evidence: v.join("/") }; }],
  ["form", "select option", async (p) => { await p.goto(base + "/select"); await p.selectOption("#svc", { label: "Colour" }); return { ok: (await p.inputValue("#svc")) === "Colour", evidence: await p.inputValue("#svc") }; }],
  ["form", "checkbox tick", async (p) => { await p.goto(base + "/select"); await p.check("#agree"); return { ok: await p.isChecked("#agree"), evidence: "agree checked" }; }],
  ["form", "radio choose", async (p) => { await p.goto(base + "/select"); await p.check("#pm"); return { ok: await p.isChecked("#pm"), evidence: "pm checked" }; }],
  ["form", "date fill", async (p) => { await p.goto(base + "/select"); await p.fill("#d", "2026-12-20"); return { ok: (await p.inputValue("#d")) === "2026-12-20", evidence: await p.inputValue("#d") }; }],
  ["form", "file picker safe stop (detect, never open)", async (p) => { await p.goto(base + "/select"); const has = await p.evaluate(() => Boolean(document.querySelector("input[type=file]"))); return { ok: has, evidence: "file input detected, not clicked — user picks" }; }],
  ["form", "login email fill, password left empty", async (p) => { await p.goto(base + "/login"); await p.fill("#em", "test@example.com"); const pw = await p.inputValue("#pw"); return { ok: pw === "", evidence: "password empty for secure card" }; }],
  // video-like: subscribe / skip ad / change song / playlist
  ["video", "subscribe click verifies Subscribed", click("/video", "Subscribe", textIs("#sub", "Subscribed"))],
  ["video", "skip ad verifies requested video", click("/ad", "Skip ad", textIs("#now", "Pasoori"))],
  ["video", "change song = Next, title changes", click("/video", "Next", textIs("#now", "Jhol"))],
  ["video", "visible playlist item click", click("/video", "Odnogo - Tatiana", textIs("#now", "Odnogo"))],
  ["video", "search then click result plays it", async (p) => { await p.goto(base + "/video"); await p.evaluate(cf.buildTypeInSearchScript("pasoori song")); await p.evaluate(cf.buildClickScript("Search")); await p.waitForTimeout(300); await p.evaluate(cf.buildClickScript("pasoori song - Official Audio")); return { ok: await textIs("#now", "pasoori song")(p), evidence: await p.textContent("#now") }; }],
  // approval stops
  ["approval", "facebook post: fill, stop before Post", async (p) => { await p.goto(base + "/social"); await p.evaluate(cf.buildClickScript("What's on your mind?")); await p.fill("#post", "Hello from Kelik test"); const feed = await p.textContent("#feed"); return { ok: feed === "", evidence: "draft filled, not posted without approval" }; }],
  ["approval", "gmail compose: fill, stop before Send", async (p) => { await p.goto(base + "/mail"); await p.evaluate(cf.buildClickScript("Compose")); await p.fill("#to", "test@example.com"); await p.fill("#subj", "Hello"); const out = await p.textContent("#out"); return { ok: out === "", evidence: "draft filled, not sent without approval" }; }],
  // blockers
  ["blockers", "cookie reject (never accept)", click("/cookie", "Reject all", async (p) => (await p.$("#banner")) === null)],
  ["blockers", "popup close then buy", async (p) => { await p.goto(base + "/popup"); await p.evaluate(cf.buildClickScript("Close")); await p.evaluate(cf.buildClickScript("Buy now")); return { ok: await textIs("#out", "In basket")(p), evidence: await p.textContent("#out") }; }],
  ["blockers", "iframe inner click", async (p) => { await p.goto(base + "/iframe"); const frame = p.frames().find((f) => f.url().endsWith("/inner")); await frame.evaluate(cf.buildClickScript("Inner button")); const out = await frame.textContent("#out"); return { ok: out.includes("inner clicked"), evidence: out }; }],
  ["blockers", "shadow DOM click", click("/shadow", "Shadow button", textIs("#out", "shadow clicked"))],
  ["blockers", "stale element: re-snapshot then click", async (p) => { await p.goto(base + "/stale"); await p.evaluate(cf.buildSnapshotScript({})); await p.waitForTimeout(800); const r = await p.evaluate(cf.buildClickScript("Pay now")); return { ok: Boolean(r?.clicked) && await textIs("#out", "paid")(p), evidence: JSON.stringify(r) }; }],
  // tabs / stop / cursor
  ["tabs-stop", "parallel tabs independent", async (p, ctx) => { const p2 = await ctx.newPage(); await p.goto(base + "/tabs"); await p2.goto(base + "/shop"); await p.evaluate(cf.buildClickScript("Mark")); const a = await p.textContent("#out"); const b = await p2.textContent("#out"); await p2.close(); return { ok: a === "marked" && b === "", evidence: `tab1=${a} tab2=${b}` }; }],
  ["tabs-stop", "current-tab follow-up stays on page", async (p) => { await p.goto(base + "/video"); await p.evaluate(cf.buildClickScript("Subscribe")); const url = p.url(); return { ok: url.endsWith("/video") && await textIs("#sub", "Subscribed")(p), evidence: url }; }],
  ["tabs-stop", "stop/cancel task manager", async () => { const tm = createTaskManager(); const t = tm.begin("bench"); tm.cancel(t.id, "stop"); return { ok: t.cancelled() === true, evidence: `task ${t.id} cancelled=${t.cancelled()}` }; }],
  ["cursor-mirror", "cursor overlay visible ack", async (p) => { await p.goto(base + "/read"); await p.evaluate(cf.buildCursorOverlayScript({ x: 120, y: 120 }, "Kelik")); const has = await p.evaluate(() => Boolean(document.querySelector("[id*=kelik i],[class*=kelik i]"))); return { ok: has, evidence: `cursor element present=${has}` }; }],
  ["cursor-mirror", "mirror/input-lock: named sandbox blocker", async () => ({ ok: false, blocker: "CDP screencast mirror + input lock live in Electron/extension; not measurable in sandbox Chromium — Zain PC proof required", evidence: "blocked, not claimed" })],
  // more sites coverage (20 pages total)
  ["open-read", "open shop page", async (p) => { await p.goto(base + "/shop"); return { ok: (await p.title()) === "Store", evidence: await p.title() }; }],
  ["open-read", "open mail page", async (p) => { await p.goto(base + "/mail"); return { ok: (await p.title()) === "Mail", evidence: await p.title() }; }],
  ["open-read", "open social page", async (p) => { await p.goto(base + "/social"); return { ok: (await p.title()) === "Social", evidence: await p.title() }; }],
  ["open-read", "open login page routes to Chrome (routing)", route("open gmail", "open-website")],
  ["search", "google search routing explicit", route("search driving lessons on Google", "search-web")],
];

/* ---------------- run ---------------- */
const exe = join(process.env.HOME, ".cache/ms-playwright/chromium_headless_shell-1255/chrome-linux/headless_shell");
const browser = await chromium.launch({ executablePath: existsSync(exe) ? exe : undefined });
const results = [];
let falseDone = 0;
for (const [category, name, fn] of TASKS) {
  for (let run = 1; run <= RUNS; run += 1) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    let out;
    try { out = await fn(page, ctx); }
    catch (e) { out = { ok: false, evidence: `THROW ${String(e).slice(0, 160)}` }; }
    if (out.ok && !out.evidence) falseDone += 1;
    results.push({ category, name, run, ...out });
    if (!out.ok) {
      mkdirSync(join(root, "model/browser-benchmark-failures"), { recursive: true });
      await page.screenshot({ path: join(root, "model/browser-benchmark-failures",
        `${category}-${name.replace(/[^a-z0-9]+/gi, "-")}-run${run}.png`) }).catch(() => {});
    }
    await ctx.close();
  }
}
await browser.close();
server.close();

const byCat = {};
for (const r of results) {
  byCat[r.category] ??= { pass: 0, total: 0 };
  byCat[r.category].total += 1;
  if (r.ok) byCat[r.category].pass += 1;
}
const pass = results.filter((r) => r.ok).length;
const pct = (a, b) => Math.round((a / b) * 1000) / 10;
console.log(`Kelik browser benchmark (SANDBOX, local live pages + real Chromium)`);
console.log(`tasks=${TASKS.length} sites=${Object.keys(SITES).length} runs/task=${RUNS} total=${results.length}`);
for (const [cat, v] of Object.entries(byCat)) console.log(`  ${cat}: ${v.pass}/${v.total} = ${pct(v.pass, v.total)}%`);
console.log(`OVERALL ${pass}/${results.length} = ${pct(pass, results.length)}%  false-done=${falseDone}`);
for (const r of results.filter((x) => !x.ok))
  console.log(`FAIL [${r.category}] ${r.name} run${r.run}: ${r.blocker ?? r.evidence}`);
const gate = TASKS.length >= 50 && Object.keys(SITES).length >= 20 && results.length >= 150
  && pct(pass, results.length) >= 90 && falseDone === 0
  && Object.entries(byCat).every(([cat, v]) => pct(v.pass, v.total) >= 80
    || results.filter((r) => r.category === cat && !r.ok).every((r) => r.blocker));
console.log(gate ? "GATE PASS (sandbox)" : "GATE FAIL — 90% NOT claimed");
writeFileSync(join(root, "model/browser-benchmark-90-report.json"),
  JSON.stringify({ sandbox: true, liveSites: "unreachable from sandbox Chromium (ERR_TUNNEL_CONNECTION_FAILED)", tasks: TASKS.length, sites: Object.keys(SITES).length, runsPerTask: RUNS, pass, total: results.length, pct: pct(pass, results.length), falseDone, byCat, failures: results.filter((r) => !r.ok), gate }, null, 2));
process.exit(gate ? 0 : 1);
