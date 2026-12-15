/**
 * Decision loop (Zain: "screen parhy apny browser ki" — apna
 * mind use kare ke ye hogaya, ab is ke baad kya karna chahiye).
 * Not a fixed script: read screen, decide, act, verify change.
 * Ad handling: Sponsored/Skip/countdown, click Skip, wait
 * unskippable, verify requested song before done.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { makeFakeStepPage } from "./helpers/step-page.js";

const require = createRequire(import.meta.url);
const step = require("../desktop/step-browser.cjs");

function adapter(fake: ReturnType<typeof makeFakeStepPage>) {
  return {
    settleMs: 0,
    open: async (url: string) => { await fake.openExternal(url); return { ok: true }; },
    snapshot: async () => fake.page,
    clickElement: async (id: string) => fake.browserPage.clickElement(id),
    clickLabel: async (label: string) => fake.browserPage.clickText(label),
    typeElement: async (id: string, text: string, o: any) =>
      fake.browserPage.typeElement(id, text, o),
    scroll: async () => ({ ok: true, verified: true }),
  };
}

describe("decision loop song flow", () => {
  it("reads screen each step, decisions recorded with reasons", async () => {
    const fake = makeFakeStepPage();
    const r = await step.playSongStepByStep(adapter(fake), "Odnogo");
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Odnogo");
    expect(r.decisions.length).toBeGreaterThanOrEqual(4);
    for (const d of r.decisions) {
      expect(d.screen.url).toBeTruthy();
      expect(d.reason.length).toBeGreaterThan(10);
    }
    const actions = r.decisions.map((d: any) => d.action);
    expect(actions).toContain("type");
    expect(actions).toContain("click");
    expect(actions[actions.length - 1]).toBe("done");
  });

  it("ad first: detects Sponsored, clicks Skip, then verifies song", async () => {
    const fake = makeFakeStepPage({ adFirst: true });
    const r = await step.playSongStepByStep(adapter(fake), "Odnogo");
    expect(r.ok).toBe(true);
    const skip = r.decisions.find((d: any) => d.label === "Skip ad");
    expect(skip).toBeTruthy();
    expect(skip.reason).toMatch(/ad/i);
    expect(skip.screen.title).toMatch(/Sponsored/);
  });

  it("cookie banner: rejects, never accepts, then continues", async () => {
    const fake = makeFakeStepPage({ cookieFirst: true });
    const r = await step.playSongStepByStep(adapter(fake), "Pasoori");
    expect(r.ok).toBe(true);
    expect(r.decisions[0].label).toBe("Reject all");
    expect(JSON.stringify(fake.commands)).not.toContain("Accept all");
  });

  it("unskippable ad: waits, never claims song playing", async () => {
    const snap = { url: "https://www.youtube.com/watch", title: "Ad",
      text: "Sponsored Ad ends in 15", fingerprint: "ad",
      elements: [{ id: "e1", role: "button", tag: "button",
        name: "Skip in 15", text: "Skip in 15", state: {} }] };
    const d = step.unexpectedScreenDecision(snap, { adWaits: 0 });
    expect(d.type).toBe("wait");
    expect(d.ad).toBe(true);
    const d2 = step.unexpectedScreenDecision(snap, { adWaits: 99 });
    expect(d2.type).toBe("fail");
  });

  it("load error page: honest fail, not search-bar claim", () => {
    const d = step.unexpectedScreenDecision(
      { url: "chrome-error://chromewebdata/", title: "youtube.com",
        text: "ERR_CONNECTION_RESET", elements: [] }, { adWaits: 0 });
    expect(d.type).toBe("fail");
    expect(d.message).toContain("didn't load");
  });

  it("google search loop verifies results on screen", async () => {
    const fake = makeFakeStepPage();
    const r = await step.searchStepByStep(adapter(fake), "best hotel",
      { siteName: "Google", siteUrl: "https://www.google.com/" });
    expect(r.ok).toBe(true);
    expect(r.decisions.at(-1).action).toBe("done");
    expect(r.decisions.at(-1).screen.title).toContain("best hotel");
  });
});
