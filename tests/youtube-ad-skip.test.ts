import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { skipAdStepByStep, youtubeAdState, unexpectedScreenDecision } =
  require("../desktop/step-browser.cjs");
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const watch = "https://www.youtube.com/watch?v=x";

describe("YouTube ad state detection", () => {
  it("semantic blocker: showing + countdown + muted", () => {
    const ad = youtubeAdState({ url: watch, title: "Song", text: "Song",
      elements: [{ id: "e1", role: "button", name: "Mute (m)" }],
      video: { paused: false, muted: false },
      blockers: { ad: { showing: true, skipAvailable: false, skipInSeconds: 4, muted: false } } });
    expect(ad.showing).toBe(true);
    expect(ad.countdownSeconds).toBe(4);
    expect(ad.skipAvailable).toBe(false);
    expect(ad.mute?.id).toBe("e1");
  });
  it("visible Skip button variants count, countdown element does not", () => {
    for (const name of ["Skip ad", "Skip Ads", "Skip"]) {
      const ad = youtubeAdState({ url: watch, title: "Ad", text: "Sponsored",
        elements: [{ id: "e1", role: "button", name }], video: { paused: false } });
      expect(ad.showing).toBe(true);
      expect(ad.skipAvailable).toBe(true);
    }
    const cd = youtubeAdState({ url: watch, title: "Ad", text: "",
      elements: [{ id: "e1", role: "button", name: "Skip in 5" }], video: { paused: false } });
    expect(cd.showing).toBe(true);
    expect(cd.countdownSeconds).toBe(5);
    expect(cd.skipAvailable).toBe(false);
  });
  it("Sponsored listing on results is not a playing ad", () => {
    const snap = { url: "https://www.youtube.com/results?search_query=pasoori",
      title: "pasoori - YouTube", text: "Sponsored Pasoori song",
      elements: [{ id: "e1", role: "link", name: "Pasoori song" }] };
    expect(youtubeAdState(snap).showing).toBe(false);
    expect(unexpectedScreenDecision(snap, {})).toBeNull();
  });
  it("snapshot carries semantic ad state in both browsers", () => {
    for (const p of ["../desktop/click-finder.cjs", "../extension/content.js"]) {
      const s = read(p);
      expect(s).toContain("ad-(showing|interrupting)");
      expect(s).toContain(".ytp-skip-ad-button");
      expect(s).toContain(".ytp-ad-overlay-close-button");
      expect(s).toContain("skipInSeconds");
      expect(s).toContain('"Close ad"');
    }
  });
});

describe("skip ad flow (Zain: ad skip nh kar sakta)", () => {
  it("countdown: mute, wait, click Skip, unmute, verify playing", async () => {
    let stage = 0, snapsInStage = 0, scrolls = 0;
    const clicks: string[] = [];
    const snapFor = () => {
      if (stage === 0) return { url: watch, title: "Song - YouTube", text: "Sponsored Skip in 3",
        elements: [{ id: "e1", role: "button", name: "Mute (m)" },
          { id: "e2", role: "button", name: "Pause" }],
        video: { paused: false, muted: false },
        blockers: { ad: { showing: true, skipAvailable: false, skipInSeconds: 3, muted: false } } };
      if (stage === 1) return { url: watch, title: "Song - YouTube", text: "Sponsored Skip in 1",
        elements: [{ id: "e1", role: "button", name: "Unmute (m)" },
          { id: "e2", role: "button", name: "Pause" }],
        video: { paused: false, muted: true },
        blockers: { ad: { showing: true, skipAvailable: false, skipInSeconds: 1, muted: true } } };
      if (stage === 2) return { url: watch, title: "Song - YouTube", text: "Sponsored Skip ad",
        elements: [{ id: "e1", role: "button", name: "Skip ad" },
          { id: "e2", role: "button", name: "Unmute (m)" }],
        video: { paused: false, muted: true },
        blockers: { ad: { showing: true, skipAvailable: true, muted: true } } };
      if (stage === 3) return { url: watch, title: "Song - YouTube", text: "Song",
        elements: [{ id: "e1", role: "button", name: "Unmute (m)" },
          { id: "e2", role: "button", name: "Pause" }],
        video: { paused: false, muted: true } };
      return { url: watch, title: "Song - YouTube", text: "Song",
        elements: [{ id: "e2", role: "button", name: "Pause" }],
        video: { paused: false, muted: false } };
    };
    const adapter = { settleMs: 1,
      scroll: async () => { scrolls++; return { ok: true }; },
      snapshot: async () => {
        if (stage === 1 && ++snapsInStage > 3) { stage = 2; snapsInStage = 0; }
        return snapFor();
      },
      clickElement: async (_id: string, label: string) => {
        clicks.push(label); stage++; snapsInStage = 0;
        return { clicked: true, verified: true };
      },
      clickLabel: async (label: string) => {
        clicks.push(label); stage++; snapsInStage = 0;
        return { clicked: true, verified: true };
      } };
    const r = await skipAdStepByStep(adapter);
    expect(r.ok).toBe(true);
    expect(clicks).toEqual(["Mute", "Skip ad", "Unmute"]);
    expect(scrolls).toBe(0);
    expect(r.message).toMatch(/playing/i);
  });

  it("overlay ad is closed, then playing verified", async () => {
    let stage = 0; const clicks: string[] = [];
    const adapter = { settleMs: 1,
      snapshot: async () => stage === 0
        ? { url: watch, title: "Song - YouTube", text: "Song",
            elements: [{ id: "e1", role: "button", name: "Close ad" },
              { id: "e2", role: "button", name: "Pause" }],
            video: { paused: false, muted: false },
            blockers: { ad: { showing: false, overlay: true, overlayClose: true } } }
        : { url: watch, title: "Song - YouTube", text: "Song",
            elements: [{ id: "e2", role: "button", name: "Pause" }],
            video: { paused: false, muted: false } },
      clickElement: async (_id: string, label: string) => {
        clicks.push(label); stage = 1; return { clicked: true, verified: true };
      },
      clickLabel: async (label: string) => {
        clicks.push(label); stage = 1; return { clicked: true, verified: true };
      } };
    const r = await skipAdStepByStep(adapter);
    expect(r.ok).toBe(true);
    expect(clicks).toEqual(["Close ad"]);
  });

  it("ad playing with Pause button is never claimed as video", async () => {
    const adapter = { settleMs: 1,
      snapshot: async () => ({ url: watch, title: "Song - YouTube",
        text: "Sponsored", elements: [{ id: "e1", role: "button", name: "Pause" }],
        video: { paused: false, muted: true },
        blockers: { ad: { showing: true, skipAvailable: false, muted: true, remainingSeconds: 30 } } }),
      clickElement: async () => ({ clicked: true, verified: true }),
      clickLabel: async () => ({ clicked: true, verified: true }) };
    const r = await skipAdStepByStep(adapter);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/ad is still playing/i);
  });
});
