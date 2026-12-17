import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const step = require("../desktop/step-browser.cjs");
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const LONG = "Open Chrome, go to YouTube, search Pasoori, play the first video, skip the ad if it comes, then tell me the video title";

describe("Zain PC 2026-12-18 long task / ad skip / avatar", () => {
  it("search clause only: Pasoori, never the whole command", () => {
    expect(step.extractMediaQuery(LONG)).toBe("Pasoori");
    expect(step.cleanSongQuery(LONG)).toBe("Pasoori");
    expect(step.extractMediaQuery("Open YouTube and play Pasoori")).toBe("Pasoori");
  });
  it("real song beats news-about-the-song result", () => {
    const news = step.titleScore("Pasoori Makes History! First Pakistani Video Hits 1B Views", "Pasoori");
    const song = step.titleScore("Pasoori | Ali Sethi x Shae Gill | Coke Studio Season 14", "Pasoori");
    expect(song).toBeGreaterThan(news);
    const best = step.bestVideoElement({ elements: [
      { id: "e1", role: "link", name: "Pasoori Makes History! First Pakistani Video Hits 1B Views", href: "https://youtube.com/watch?v=news" },
      { id: "e2", role: "link", name: "Pasoori | Ali Sethi x Shae Gill | Coke Studio", href: "https://youtube.com/watch?v=song" },
    ] }, "Pasoori");
    expect(best.id).toBe("e2");
  });
  it("Skip button (text just 'Skip') is found by label in both browsers", () => {
    for (const p of ["../extension/content.js", "../desktop/click-finder.cjs"]) {
      const s = read(p);
      expect(s).toContain('"skip ad": ["skip ad", "skip ads", "skip"]');
      expect(s).toContain(".ytp-skip-ad-button");
      expect(s).toMatch(/skip\( ad\| ads\)/);
    }
  });
  it("Kelik icon (mascot head, not robot/man) in pill + header, asar-safe", () => {
    const overlay = read("../desktop/overlay.cjs");
    expect(overlay).toContain("kelikIconSvg");
    expect(overlay).not.toContain("avatar/head.png");
    expect(read("../desktop/main.cjs")).not.toContain("avatar/head.png");
    for (const p of ["../src/agent/voice-interface.ts", "../desktop/voice-interface.js"]) {
      const s = read(p);
      expect(s).not.toContain('id="kelikAvatar"');
      expect(s).toContain('id="mascot"');
    }
    expect(read("../desktop/robot-server.cjs")).toContain("model/gltf-binary");
  });
});
