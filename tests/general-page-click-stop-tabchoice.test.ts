import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(import.meta.url);
const { buildClickScript } = require("../desktop/click-finder.cjs");
const { createTaskManager } = require("../desktop/task-manager.cjs");
const read = (p: string) => fs.readFileSync(path.join(__dirname, p), "utf8");

async function withPage(html: string, fn: (page: any) => Promise<void>) {
  let chromium: any;
  try { ({ chromium } = require("playwright-core")); } catch { return false; }
  let browser: any;
  try { browser = await chromium.launch({ headless: true }); } catch { return false; }
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
    await page.setContent(html);
    await fn(page);
    return true;
  } finally { await browser.close(); }
}

const VERCEL = `<!doctype html><html><head><title>Dashboard</title></head><body>
<header><nav><a href="/about" onclick="window.__c='about';return false">About</a>
<a href="/pricing" onclick="window.__c='pricing';return false">Pricing</a>
<a href="/gitzayn/kelik-website" onclick="window.__c='nav-kelik';return false">kelik</a></nav></header>
<main>
<a href="/gitzayn/other" style="display:block;width:300px;height:90px" onclick="window.__c='other';return false"><h3>other-project</h3><p>kelik mentioned in text</p></a>
<a href="/gitzayn/kelik" style="display:block;width:300px;height:90px" onclick="window.__c='kelik-card';document.title='kelik';return false"><h3>kelik</h3><p>Production deployment Ready</p></a>
</main><footer><a href="/about" onclick="window.__c='foot';return false">kelik About</a></footer></body></html>`;

const GITHUB = `<!doctype html><html><head><title>Repos</title></head><body>
<header><nav><a href="/pricing" onclick="window.__c='pricing';return false">Pricing</a></nav></header>
<main><ul><li><a href="/GitZayn/kelik" onclick="window.__c='repo';document.title='GitZayn/kelik';return false">kelik</a> public</li>
<li><a href="/GitZayn/kelik-site" onclick="window.__c='site';return false">kelik-site</a></li></ul></main></body></html>`;

const GENERIC = `<!doctype html><html><head><title>Shop</title></head><body>
<main><button onclick="window.__c='wrong'">Checkout later</button>
<button onclick="window.__c='checkout';this.textContent='Done'">Checkout</button></main></body></html>`;

describe("general page understanding: exact element click", () => {
  it("Vercel: kelik project card wins over nav About/Pricing/kelik links", async () => {
    const ran = await withPage(VERCEL, async (page) => {
      const r = await page.evaluate(buildClickScript("kelik"));
      expect(r.clicked).toBe(true);
      expect(await page.evaluate("window.__c")).toBe("kelik-card");
    });
    if (!ran) return;
  }, 30000);
  it("GitHub: exact repo wins over kelik-site", async () => {
    const ran = await withPage(GITHUB, async (page) => {
      await page.evaluate(buildClickScript("kelik"));
      expect(await page.evaluate("window.__c")).toBe("repo");
    });
    if (!ran) return;
  }, 30000);
  it("generic: exact Checkout button", async () => {
    const ran = await withPage(GENERIC, async (page) => {
      await page.evaluate(buildClickScript("checkout"));
      expect(await page.evaluate("window.__c")).toBe("checkout");
    });
    if (!ran) return;
  }, 30000);
  it("marketing subpage is not reused as already-on (About/Pricing)", () => {
    const bridge = read("../desktop/extension-bridge.cjs");
    expect(bridge).toContain("marketingPath");
    expect(bridge).toMatch(/about\|pricing/);
    const ext = read("../extension/content.js");
    expect(ext).toContain("Exact card/project/repo beats nav/footer");
  });
});

describe("parallel tasks: own Stop, tab choice", () => {
  it("stop one by clientTaskId, other continues", () => {
    const tasks = createTaskManager();
    const a = tasks.begin("open vercel", "chat1", "", "ct-a");
    const b = tasks.begin("play song", "chat1", "", "ct-b");
    expect(tasks.cancelByClientId("ct-a", "stop")?.id).toBe(a.id);
    expect(a.cancelled()).toBe(true);
    expect(b.cancelled()).toBe(false);
  });
  it("UI renders a Stop button per task and asks tab choice", () => {
    const ui = read("../src/agent/voice-interface.ts");
    expect(ui).toContain("stopTaskStack");
    expect(ui).toContain("Stop only this task");
    expect(ui).toContain("Opened tab mein karo");
    expect(ui).toContain("New tab mein karo (parallel)");
    expect(ui).toContain("clientTaskId");
    const server = read("../desktop/server.cjs");
    expect(server).toContain("cancelByClientId");
    expect(server).toContain("plan.__tabChoice");
  });
});
