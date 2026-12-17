import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { parseLiveModeCommand, partialIntentSafe } from "../src/agent/skydive.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sky = require("../desktop/skydive.cjs");

describe("live mode commands", () => {
  it("starts/stops in English and Roman Urdu", () => {
    expect(parseLiveModeCommand("live mode chalao")).toEqual({ action: "start" });
    expect(parseLiveModeCommand("start skydive")).toEqual({ action: "start" });
    expect(parseLiveModeCommand("live mode band karo")).toEqual({ action: "stop" });
    expect(parseLiveModeCommand("youtube kholo")).toBeNull();
    expect(parseVoiceIntent("live mode chalao").kind).toBe("live-mode");
    expect(parseVoiceIntent("live mode band karo").target).toBe("stop");
  });
});

describe("partial intent", () => {
  it("prepares only clear reversible opens", () => {
    expect(sky.partialIntent("youtube kholo aur").action).toBe("prepare");
    expect(sky.partialIntent("youtube kholo aur pasoori").url).toContain("youtube");
    expect(partialIntentSafe("google kholo")).toBe(true);
  });
  it("never prepares risky or corrected speech", () => {
    expect(sky.partialIntent("email bhej do").action).toBe("wait");
    expect(sky.partialIntent("payment kar do").action).toBe("wait");
    expect(sky.partialIntent("nahi youtube nahi").action).toBe("cancel");
    expect(sky.partialIntent("kuch").action).toBe("wait");
  });
});

describe("annotation lifecycle", () => {
  it("is click-through, auto-clears, refuses secrets", () => {
    const s = sky.annotationScript({ x: 100, y: 80, label: "ye button dabaa raha hun" });
    expect(s).toContain("pointer-events:none");
    expect(s).toContain("kelik-annotation");
    expect(s).toContain("setTimeout");
    expect(sky.annotationScript({ x: 1, y: 1, secret: true })).toContain("annotated:false");
    expect(sky.CLEAR_ANNOTATION_SCRIPT).toContain("remove");
  });
});

describe("user override", () => {
  it("pauses on user activity, Esc twice, resumes same step", () => {
    const o = sky.createOverride();
    o.userActivity("click-search");
    expect(o.state()).toBe("paused");
    expect(o.giveControl()).toEqual({ state: "kelik", resumeStep: "click-search" });
    o.escape("type", 1000);
    expect(o.state()).toBe("kelik");
    o.escape("type", 1300);
    expect(o.state()).toBe("paused");
    o.stop();
    expect(o.state()).toBe("stopped");
  });
});

describe("live loop", () => {
  it("verifies each step, zero false-done, metrics recorded", async () => {
    let n = 0;
    const result = await sky.runLiveLoop({
      readState: async () => ({ url: "https://example.test/", title: "t", elements: [n] }),
      decide: async () => (n < 3 ? { kind: "click", x: 10, y: 10 } : null),
      annotate: async () => ({ annotated: true }),
      act: async () => { n++; return true; },
      verify: async (_s: unknown, before: { elements: number[] }, after: { elements: number[] }) =>
        after.elements[0] > before.elements[0] - 1,
    });
    expect(result.done).toBe(true);
    expect(result.metrics.steps).toHaveLength(3);
    expect(result.metrics.falseDone).toBe(0);
    expect(result.metrics.medianStepMs).toBeGreaterThanOrEqual(0);
  });
  it("failed verify is not done and recovery is attempted", async () => {
    let recovered = false;
    const result = await sky.runLiveLoop({
      readState: async () => ({ url: "u", title: "t", elements: [] }),
      decide: async () => ({ kind: "click" }),
      act: async () => true,
      verify: async () => false,
      recover: async () => { recovered = true; return false; },
    }, { maxSteps: 5 });
    expect(result.done).toBe(false);
    expect(recovered).toBe(true);
  });
  it("paused override stops the loop honestly", async () => {
    const override = sky.createOverride();
    override.takeControl("step-2");
    const result = await sky.runLiveLoop({
      override,
      readState: async () => ({}),
      decide: async () => ({ kind: "click" }),
      act: async () => true,
      verify: async () => true,
    });
    expect(result.paused).toBe(true);
    expect(result.resumeStep).toBe("step-2");
  });
  it("snapshot cache hits within TTL", () => {
    const c = sky.createSnapshotCache(1000);
    c.set("k", { v: 1 }, 100);
    expect(c.get("k", 500)).toEqual({ v: 1 });
    expect(c.get("k", 2000)).toBeNull();
  });
});
