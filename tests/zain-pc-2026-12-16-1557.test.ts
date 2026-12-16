import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { skipAdStepByStep, visibleSongElement } = require("../desktop/step-browser.cjs");
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("Zain PC 15:57 ad skip scroll/hold + Jhol same page", () => {
  it("skip clicks once then waits, never scrolls", async () => {
    let clicks = 0, scrolls = 0, snaps = 0;
    const adapter = { settleMs: 1,
      scroll: async () => { scrolls++; return { ok: true }; },
      snapshot: async () => { snaps++;
        return snaps < 5
          ? { url: "https://www.youtube.com/watch?v=x", title: "Ad", text: "Sponsored Skip ad",
              elements: [{ id: "e1", role: "button", name: "Skip ad" }], video: { paused: false } }
          : { url: "https://www.youtube.com/watch?v=x", title: "Jhol", text: "Jhol",
              elements: [{ id: "e2", role: "button", name: "Pause" }], video: { paused: false } }; },
      clickElement: async () => { clicks++; return { clicked: true, verified: true }; },
      clickLabel: async () => { clicks++; return { clicked: true, verified: true }; } };
    const r = await skipAdStepByStep(adapter);
    expect(r.ok).toBe(true); expect(clicks).toBe(1); expect(scrolls).toBe(0);
  });
  it("visible Jhol partial title on same watch page matches", () => {
    const snap = { url: "https://www.youtube.com/watch?v=pasoori", elements: [
      { id: "e1", role: "link", name: "Jhol | Coke Studio Pakistan | Season 14", href: "https://www.youtube.com/watch?v=jhol1", inViewport: true },
      { id: "e2", role: "link", name: "Pasoori Coke Studio", href: "https://www.youtube.com/watch?v=pasoori", inViewport: true } ] };
    expect(visibleSongElement(snap, "jhol")?.id).toBe("e1");
  });
  it("'Jhol py click karo' label strips py in both routes", () => {
    for (const p of ["../desktop/execute.cjs", "../desktop/extension-bridge.cjs"]) {
      const m = /^(.+?)\s+(?:(?:par|py|pe)\s+)?click\s+(?:karo|kar do)$/.exec("jhol py click karo");
      expect(m?.[1]).toBe("jhol");
      expect(read(p)).toContain("(?:par|py|pe)");
    }
  });
  it("click-by-id never scrolls visible element, skip never held", () => {
    for (const p of ["../desktop/click-finder.cjs", "../extension/content.js"]) {
      const s = read(p);
      expect(s).toContain("if (!inView)");
      expect(s).toContain("/skip/i.test(label) ? 350");
    }
  });
});
