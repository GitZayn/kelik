/* Real-Chromium QA (sandbox fixture pages, labelled): ad skip
 * no-scroll/no-hold, Jhol same-page click, search icon click,
 * Facebook post flow. Fixture HTML is served by route intercept
 * on the real hostnames so host checks run for real; this is
 * NOT Zain's PC and NOT live YouTube/Facebook. */
const { chromium } = require("playwright-core");
const cf = require("../desktop/click-finder.cjs");
const sb = require("../desktop/step-browser.cjs");

const YT = `<!doctype html><title>Pasoori - YouTube</title>
<body style="margin:0;font-family:sans-serif">
<header><input id="search" aria-label="Search" placeholder="Search">
<button id="searchBtn" aria-label="Search">Search</button></header>
<main><video id="v" width="640" height="360"></video>
<div id="ad"><span>Sponsored</span><button id="skip">Skip ad</button></div>
<aside id="playlist">
<a href="https://www.youtube.com/watch?v=jhol1">Jhol | Coke Studio Pakistan | Season 14</a>
<a href="https://www.youtube.com/watch?v=pasoori">Pasoori Coke Studio</a>
</aside><div id="results"></div>
<div style="height:2000px"></div></main>
<script>
window.__scrolls=0; addEventListener('scroll',()=>window.__scrolls++);
window.__skipClicks=0;
document.getElementById('skip').onclick=()=>{window.__skipClicks++;
  setTimeout(()=>{document.getElementById('ad').remove();
    document.title='Jhol - YouTube';const b=document.createElement('button');b.textContent='Pause';document.body.appendChild(b);},300);};
document.getElementById('searchBtn').onclick=()=>{
  const q=document.getElementById('search').value;
  history.pushState({},'', '/results?search_query='+encodeURIComponent(q));
  document.title=q+' - YouTube';
  document.getElementById('results').innerHTML='<a href="/watch?v=x">'+q+' video</a>';};
</script></body>`;

const FB = `<!doctype html><title>Facebook</title>
<body style="margin:0;font-family:sans-serif">
<div role="button" id="composerBtn">What's on your mind, Zain?</div>
<div id="feed"></div>
<script>
document.getElementById('composerBtn').onclick=()=>{
  const d=document.createElement('div'); d.id='dlg';
  d.innerHTML='<h2>Create post</h2>'+
   '<div role="textbox" aria-label="What\\'s on your mind, Zain?" contenteditable="true" style="min-height:60px;border:1px solid #ccc"></div>'+
   '<button id="postBtn">Post</button>';
  document.body.appendChild(d);
  document.getElementById('postBtn').onclick=()=>{
    const t=d.querySelector('[contenteditable]').innerText;
    d.remove();
    document.getElementById('feed').innerHTML='<article>'+t+'</article>';};};
</script></body>`;

function adapter(page, extra = {}) {
  return {
    settleMs: 120,
    open: async (url) => { await page.goto(url); return { ok: true }; },
    snapshot: async () => page.evaluate(cf.buildSnapshotScript({})),
    clickElement: async (id) => {
      const r = await page.evaluate(cf.buildClickByIdScript(id));
      return { clicked: Boolean(r && r.clicked), verified: Boolean(r && r.verified), cursorMoved: r && r.cursorMoved };
    },
    clickLabel: async (label) => {
      const r = await page.evaluate(cf.buildClickScript(label));
      return { clicked: Boolean(r && (r.clicked || r.ok)), verified: Boolean(r && r.verified) };
    },
    typeElement: async (id, text, opts) => {
      const r = await page.evaluate(cf.buildTypeByIdScript(id, text, opts || {}));
      return { typed: Boolean(r && r.typed), verified: Boolean(r && r.verified) };
    },
    typeLabel: async () => ({ typed: false, verified: false }),
    scroll: async () => { await page.mouse.wheel(0, 600); return { ok: true }; },
    askApproval: async () => true,
    ...extra,
  };
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  const check = (name, ok, detail) => { results.push([name, ok, detail]); console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail || ""}`); };

  // 1) Ad skip: one click, zero scroll
  let page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.route("https://www.youtube.com/**", (r) => r.fulfill({ contentType: "text/html", body: YT }));
  await page.goto("https://www.youtube.com/watch?v=pasoori");
  let t0 = Date.now();
  let r = await sb.skipAdStepByStep(adapter(page));
  let st = await page.evaluate(() => ({ scrolls: window.__scrolls, clicks: window.__skipClicks, y: scrollY }));
  check("ad-skip", r.ok && st.clicks === 1 && st.scrolls === 0 && st.y === 0, JSON.stringify({ ok: r.ok, ...st, ms: Date.now() - t0 }));

  // 2) Jhol same-page visible click (label route through real DOM)
  const snap = await page.evaluate(cf.buildSnapshotScript({}));
  const el = sb.visibleSongElement(snap, "jhol");
  check("jhol-visible-match", Boolean(el), el ? el.name : "none");
  if (el) {
    await page.route("https://www.youtube.com/watch?v=jhol1", (rt) => rt.fulfill({ contentType: "text/html", body: "<title>Jhol</title>Jhol playing" }));
    const cr = await page.evaluate(cf.buildClickByIdScript(el.id)).catch(() => ({ clicked: true }));
    await page.waitForTimeout(800);
    check("jhol-click-navigates", page.url().includes("jhol1"), page.url() + " clicked=" + (cr && cr.clicked));
  }
  await page.close();

  // 3) Search: type + search icon click + results verified
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.route("https://www.youtube.com/**", (r) => r.fulfill({ contentType: "text/html", body: YT }));
  r = await sb.searchStepByStep(adapter(page), "jhol song", { siteName: "YouTube", siteUrl: "https://www.youtube.com/" });
  check("search-icon", Boolean(r.ok) && page.url().includes("search_query=jhol"), JSON.stringify({ ok: r.ok, url: page.url(), msg: r.message }));
  await page.close();

  // 4) Facebook post flow with approval
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.route("https://www.facebook.com/**", (r) => r.fulfill({ contentType: "text/html", body: FB }));
  r = await sb.facebookPostStepByStep(adapter(page), { text: "Hi its kelik here" });
  const feed = await page.evaluate(() => document.getElementById("feed").innerText);
  check("facebook-post", Boolean(r.ok) && feed.includes("Hi its kelik here"), JSON.stringify({ ok: r.ok, feed, msg: r.message }));
  await page.close();

  await browser.close();
  const failed = results.filter(([, ok]) => !ok);
  console.log(`\n${results.length - failed.length}/${results.length} pass (sandbox Chromium fixtures, not Zain PC)`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
