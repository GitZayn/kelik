/** Zain PC 2026-12-16: YouTube par naam likha gaya lekin
 * search icon par click nahi hua. searched sirf results
 * dikhne par set hoga; icon click page na badle to fresh
 * snapshot se dobara click, phir Enter fallback, phir verify. */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
const require = createRequire(import.meta.url);
const step = require("../desktop/step-browser.cjs");

function fakeYouTube(iconWorksOnClick: number) {
  let stage = "home"; let typed = ""; let iconClicks = 0; let vt = 5;
  const log: string[] = [];
  const snap = () => stage === "results"
    ? { url: "https://www.youtube.com/results?search_query=pasoori+song",
        title: "pasoori song - YouTube", text: "Pasoori Ali Sethi", fingerprint: "r",
        blockers: {}, elements: [
          { id: "e1", tag: "input", role: "searchbox", name: "Search", text: "Search", state: {}, value: typed },
          { id: "e2", tag: "a", role: "link", name: "Pasoori - Ali Sethi (Official Audio)", text: "Pasoori", state: {} },
        ] }
    : stage === "watch"
    ? { url: "https://www.youtube.com/watch?v=x", title: "Pasoori - Ali Sethi - YouTube",
        text: "Pasoori Pause", fingerprint: "w", blockers: {}, video: { paused: false, currentTime: vt++ },
        elements: [{ id: "e1", tag: "button", role: "button", name: "Pause", text: "Pause", state: {} }] }
    : { url: "https://www.youtube.com/", title: "YouTube", text: "YouTube Search",
        fingerprint: `h-${typed}`, blockers: {}, elements: [
          { id: "e1", tag: "input", role: "searchbox", name: "Search", text: "Search", state: {}, value: typed, x: 500, y: 40 },
          { id: "e2", tag: "button", role: "button", name: "Search", text: "Search", state: {}, x: 820, y: 40 },
          { id: "e3", tag: "button", role: "button", name: "Search with your voice", text: "Search with your voice", state: {} },
        ] };
  const adapter = {
    settleMs: 0, checkpoint: {},
    open: async () => { log.push("open"); return { ok: true }; },
    snapshot: async () => snap(),
    clickElement: async (id: string, label: string) => {
      log.push(`click:${label}`);
      if (label === "Search button") { iconClicks++; if (iconClicks >= iconWorksOnClick) stage = "results"; }
      if (/Pasoori - Ali/.test(label)) stage = "watch";
      return { clicked: true, verified: stage !== "home", cursorMoved: true };
    },
    clickLabel: async (label: string) => { log.push(`clickLabel:${label}`); return { clicked: false }; },
    typeElement: async (_id: string, text: string, opts: any = {}) => {
      if (opts.submit === "enter") { log.push("enter"); stage = "results"; }
      else { typed = text; log.push(`type:${text}`); }
      return { typed: true, verified: true, cursorMoved: true };
    },
    narrate: () => {},
    scroll: async () => {}, reload: async () => {}, back: async () => {},
  };
  return { adapter, log, clicks: () => iconClicks };
}

describe("search icon click (Zain PC)", () => {
  it("icon click ignored once -> clicks again, results verified, plays", async () => {
    const f = fakeYouTube(2);
    const out = await step.playSongStepByStep(f.adapter, "pasoori");
    expect(out.ok).toBe(true);
    expect(f.clicks()).toBe(2);
    expect(f.log.filter((l) => l === "click:Search button")).toHaveLength(2);
    expect(f.log).not.toContain("enter");
  });
  it("icon never works -> Enter fallback after two clicks", async () => {
    const f = fakeYouTube(99);
    const out = await step.playSongStepByStep(f.adapter, "pasoori");
    expect(out.ok).toBe(true);
    expect(f.clicks()).toBe(2);
    expect(f.log.indexOf("enter")).toBeGreaterThan(f.log.lastIndexOf("click:Search button"));
  });
  it("search-web: same icon retry then results verified by URL", async () => {
    const f = fakeYouTube(2);
    const out = await step.searchStepByStep(f.adapter, "pasoori song",
      { siteName: "YouTube", siteUrl: "https://www.youtube.com/" });
    expect(out.ok).toBe(true);
    expect(f.clicks()).toBe(2);
  });
});

describe("visible playlist item (Afusic Pal Pal screenshot)", () => {
  it("partial title in right playlist clicked, no search, playing verified", async () => {
    let stage = "watch-other"; let vt = 3; const log: string[] = [];
    const snap = () => stage === "watch-pal"
      ? { url: "https://www.youtube.com/watch?v=palpal", title: "Pal Pal - Afusic - YouTube",
          text: "Pal Pal Pause", fingerprint: "wp", blockers: {},
          video: { paused: false, currentTime: vt++ },
          elements: [{ id: "e1", tag: "button", role: "button", name: "Pause", text: "Pause", state: {} }] }
      : { url: "https://www.youtube.com/watch?v=other&list=PLx", title: "Some Other Song - YouTube",
          text: "Some Other Song Pal Pal", fingerprint: "wo", blockers: {},
          video: { paused: false, currentTime: vt++ },
          elements: [
            { id: "e1", tag: "input", role: "searchbox", name: "Search", text: "Search", state: {}, value: "" },
            { id: "e2", tag: "button", role: "button", name: "Search", text: "Search", state: {} },
            { id: "e3", tag: "a", role: "link", name: "Pal Pal", text: "Pal Pal", state: {},
              href: "https://www.youtube.com/watch?v=palpal&list=PLx", inViewport: true },
            { id: "e4", tag: "a", role: "link", name: "Some Other Song", text: "Some Other Song", state: {},
              href: "https://www.youtube.com/watch?v=other&list=PLx", inViewport: true },
          ] };
    const adapter = { settleMs: 0, checkpoint: {},
      open: async () => ({ ok: true }), snapshot: async () => snap(),
      clickElement: async (_id: string, label: string) => {
        log.push(`click:${label}`); if (label === "Pal Pal") stage = "watch-pal";
        return { clicked: true, verified: true, cursorMoved: true }; },
      clickLabel: async () => ({ clicked: false }),
      typeElement: async () => { log.push("type"); return { typed: true, verified: true }; },
      narrate: () => {}, scroll: async () => {}, reload: async () => {}, back: async () => {} };
    const out = await step.playSongStepByStep(adapter, "afusic pal pal");
    expect(out.ok).toBe(true);
    expect(log).toContain("click:Pal Pal");
    expect(log).not.toContain("type");
  });
  it("not visible anywhere -> search fallback still plays it", async () => {
    const f = fakeYouTube(1);
    const out = await step.playSongStepByStep(f.adapter, "pasoori");
    expect(out.ok).toBe(true);
    expect(f.log.some((l) => l.startsWith("type:"))).toBe(true);
  });
});
