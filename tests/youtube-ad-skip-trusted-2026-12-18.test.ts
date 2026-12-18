import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { skipAdStepByStep } = require("../desktop/step-browser.cjs");
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const watch = "https://www.youtube.com/watch?v=x";

describe("YouTube ad skip — trusted click (Zain PC: still not skipping)", () => {
  it("extension waits out countdown, multiple selectors, verifies ad-gone", () => {
    const content = read("../extension/content.js");
    for (const sel of [".ytp-skip-ad-button", ".ytp-ad-skip-button-modern",
      ".ytp-ad-skip-button-slot button", ".videoAdUiSkipButton",
      "button[aria-label='Skip ad' i]"])
      expect(content).toContain(sel);
    expect(content).toContain("skip-ad-locate");
    expect(content).toContain("skip-ad-click");
    expect(content).toContain("skip-ad-focus");
    // Polls instead of one instant try during the countdown.
    expect(content).toMatch(/skipAdLocate[\s\S]{0,2000}setTimeout\(r, 250\)/);
    expect(content).toContain("ad-(showing|interrupting)");
  });

  it("background lands trusted CDP mouse, then synthetic, then keyboard", () => {
    const bg = read("../extension/background.js");
    expect(bg).toContain('command.type === "skip-ad"');
    expect(bg).toContain("Input.dispatchMouseEvent");
    expect(bg).toContain("trusted-mouse");
    expect(bg).toContain("skip-ad-click");
    expect(bg).toContain("Input.dispatchKeyEvent");
    expect(bg).toContain("keyboard-enter");
    expect(bg).toContain("keyboard-space");
    // Verified from player state, honest fail after all routes.
    expect(bg).toContain("ad-showing cleared after attempts");
    expect(bg).toContain("not claiming it skipped");
    // Second ad in the pod gets its own round.
    expect(bg).toMatch(/adRound < 3/);
  });

  it("desktop routes skip-ad with a long timeout; Kelik Browser waits+verifies", () => {
    expect(read("../desktop/extension-bridge.cjs"))
      .toMatch(/skipAd: async \(\) => command\(\{ type: "skip-ad"[\s\S]{0,300}75000\)/);
    const cf = read("../desktop/click-finder.cjs");
    expect(cf).toContain("skipDeadline");
    expect(cf).toContain("keyboard-enter");
    expect(cf).toContain("but the ad is still showing");
    const manifest = JSON.parse(read("../extension/manifest.json"));
    expect(manifest.version).toBe("1.6.13");
    expect(manifest.permissions).toContain("debugger");
  });

  it("verified extension skip + playing video advancing = done", async () => {
    let t = 10;
    const adapter = { settleMs: 1,
      skipAd: async () => ({ ok: true, verified: true, skipped: true,
        attempts: ["trusted-mouse"] }),
      snapshot: async () => ({ url: watch, title: "Song - YouTube", text: "Song",
        elements: [{ id: "e1", role: "button", name: "Pause" }],
        video: { paused: false, muted: false, currentTime: t++ } }),
      clickElement: async () => ({ clicked: true, verified: true }),
      clickLabel: async () => ({ clicked: true, verified: true }) };
    const r = await skipAdStepByStep(adapter);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Ad skipped/i);
    expect(r.verification.verified).toBe(true);
  });

  it("no ad in extension + video playing = honest no-ad, never fake skip", async () => {
    let t = 30;
    const adapter = { settleMs: 1,
      skipAd: async () => ({ ok: false, verified: false, noAd: true }),
      snapshot: async () => ({ url: watch, title: "Song - YouTube", text: "Song",
        elements: [{ id: "e1", role: "button", name: "Pause" }],
        video: { paused: false, muted: false, currentTime: t++ } }),
      clickElement: async () => ({ clicked: true, verified: true }),
      clickLabel: async () => ({ clicked: true, verified: true }) };
    const r = await skipAdStepByStep(adapter);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/No ad was showing/i);
  });
});
