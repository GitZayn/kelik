import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildClickScript, buildVideoClickScript, buildCursorTestScript } = require("../desktop/click-finder.cjs");
const { executePlan } = require("../desktop/execute.cjs");

// YouTube-like watch page: logo link (aria-label only, SVG inside),
// Sign in link, Subscribe as custom element wrapping a button whose
// aria-label is "Subscribe to X" with a nested span, a hidden
// duplicate, and a big card merely mentioning Subscribe.
const FIXTURE = `<!doctype html><html><head><title>Watch</title><style>
  body{font-family:system-ui} header{display:flex;justify-content:space-between;padding:12px}
  #logo{display:inline-block;width:120px;height:32px}
  .signin{padding:8px 14px}
  main{padding:20px} .card{width:90%;height:220px;border:1px solid #ccc}
  yt-subscribe-button-view-model{display:inline-block}
  .sub{background:#000;color:#fff;border-radius:999px;padding:10px 18px;border:0}
</style></head><body>
<header>
  <a id="logo" href="https://www.youtube.com/" aria-label="YouTube Home" onclick="window.__clicked='logo';document.title='YouTube Home';return false">
    <svg width="110" height="28"><title>YouTube</title><rect width="110" height="28" fill="red"/></svg>
  </a>
  <a class="signin" href="/signin" onclick="window.__clicked='signin';document.title='Sign in';return false"><span>Sign in</span></a>
</header>
<main>
  <h1>Desi Call Center</h1>
  <div class="card" onclick="window.__clicked='card'">Subscribe to our channel for more videos like this one, subscribe now</div>
  <yt-subscribe-button-view-model>
    <yt-button-shape>
      <button class="sub" aria-label="Subscribe to Take A Break." onclick="window.__clicked='subscribe';this.querySelector('span').textContent='Subscribed'">
        <span>Subscribe</span>
      </button>
    </yt-button-shape>
  </yt-subscribe-button-view-model>
  <button style="display:none" onclick="window.__clicked='hidden'">Subscribe</button>
  <ytd-compact-video-renderer><a id="thumbnail" style="display:block;width:168px;height:94px" href="/watch?v=next123" onclick="window.__clicked='video';document.title='Next video';return false">
    <img alt="" width="168" height="94"></a>
    <a id="video-title" href="/watch?v=next123" onclick="window.__clicked='video-title';return false">Next video</a>
  </ytd-compact-video-renderer>
</main>
</body></html>`;

async function withPage(fn: (page: any) => Promise<void>) {
  let chromium: any;
  try {
    ({ chromium } = require("playwright-core"));
  } catch { return false; }
  let browser: any;
  try {
    browser = await chromium.launch({ headless: true });
  } catch { return false; } // no browser in this environment: skip
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
    await page.setContent(FIXTURE);
    await fn(page);
    return true;
  } finally {
    await browser.close();
  }
}

describe("Kelik Browser click finder on YouTube-like DOM (Zain 2026-12-15)", () => {
  it("click subscribe finds the custom-element Subscribe button", async () => {
    const ran = await withPage(async (page) => {
      const ok = await page.evaluate(buildClickScript("subscribe"));
      expect(ok.clicked).toBe(true);
      expect(ok.verified).toBe(true);
      expect(await page.evaluate("window.__clicked")).toBe("subscribe");
    });
    if (!ran) return; // browser unavailable here
  }, 30000);

  it("click youtube finds the logo (aria-label YouTube Home)", async () => {
    const ran = await withPage(async (page) => {
      const ok = await page.evaluate(buildClickScript("youtube"));
      expect(ok.clicked).toBe(true);
      expect(ok.verified).toBe(true);
      expect(await page.evaluate("window.__clicked")).toBe("logo");
    });
    if (!ran) return;
  }, 30000);

  it("click sign in finds the Sign in link", async () => {
    const ran = await withPage(async (page) => {
      const ok = await page.evaluate(buildClickScript("sign in"));
      expect(ok.clicked).toBe(true);
      expect(ok.verified).toBe(true);
      expect(await page.evaluate("window.__clicked")).toBe("signin");
    });
    if (!ran) return;
  }, 30000);

  it("missing label stays honest false", async () => {
    const ran = await withPage(async (page) => {
      const ok = await page.evaluate(buildClickScript("banana"));
      expect(ok.clicked).toBe(false);
      expect(ok.verified).toBe(false);
      expect(await page.evaluate("window.__clicked")).toBeUndefined();
    });
    if (!ran) return;
  }, 30000);

  it("any video clicks first visible thumbnail, not a link named video", async () => {
    const ran = await withPage(async (page) => {
      const ok = await page.evaluate(buildVideoClickScript());
      expect(ok.clicked).toBe(true);
      expect(ok.verified).toBe(true);
      expect(await page.evaluate("window.__clicked")).toBe("video");
    });
    if (!ran) return;
  }, 30000);

  it("cursor test overlay is actually visible and moved", async () => {
    const ran = await withPage(async (page) => {
      const proof = await page.evaluate(buildCursorTestScript());
      expect(proof.visible).toBe(true);
      expect(proof.moved).toBe(true);
      const seen = await page.evaluate(`(() => { const c = document.getElementById('kelik-cursor');
        const r = c.getBoundingClientRect(); const st = getComputedStyle(c);
        return st.display !== 'none' && r.width > 0 && r.left < innerWidth && r.top < innerHeight; })()`);
      expect(seen).toBe(true);
    });
    if (!ran) return;
  }, 30000);

  it("execute routes click any video + show mouse generically", async () => {
    const seen: string[] = [];
    const deps = {
      platform: "linux", home: "/tmp",
      browserPage: {
        ensureOpen: async () => ({ open: true, url: "https://www.youtube.com/watch?v=x" }),
        clickText: async (t: string) => { seen.push("text:" + t); return false; },
        clickVideo: async () => { seen.push("video"); return true; },
        clickFirstResult: async () => false,
        cursorTest: async () => ({ visible: true, moved: true }),
        snapshot: (() => { let n = 0; return async () => ({ url: "https://www.youtube.com/watch?v=x", title: "Watch",
          domFingerprint: "fp" + (n += 1),
          cursor: n % 2 === 1 ? { x: 40, y: 700, visible: true } : { x: 800, y: 400, visible: true } }); })(),
      },
    };
    const v = await executePlan({ kind: "mouse", request: "click any video", target: "click any video" }, deps);
    expect(v.ok).toBe(true);
    expect(seen).toEqual(["video"]);
    const m = await executePlan({ kind: "mouse", request: "show mouse", target: "show mouse" }, deps);
    expect(m.ok).toBe(true);
    expect(m.message).toContain("cursor");
  });

  it("not-found reply is short, natural, no raw URL", async () => {
    const r = await executePlan(
      { kind: "mouse", request: "click subscribe", target: "click subscribe" },
      {
        platform: "linux", home: "/tmp",
        browserPage: {
          ensureOpen: async () => ({ open: true, url: "https://www.youtube.com/watch?v=BfL6vf3BXcU" }),
          clickText: async () => false,
          clickVideo: async () => false,
          clickFirstResult: async () => false,
        },
      },
    );
    expect(r.ok).toBe(false);
    expect(r.message).not.toContain("http");
    expect(r.message).not.toContain("youtube.com/watch");
    expect(r.message).toContain("Nothing was clicked");
    expect(r.message.length).toBeLessThan(180);
  });
});
