import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-ignore CJS desktop module
import ve from "../desktop/video-editing.cjs";
// @ts-ignore CJS desktop module
import outcome from "../desktop/outcome-planner.cjs";
const { parseEditIntent, analyzeScenes, detectBeats, matchEffects,
  buildEditPlan, nextEditorStep, verifyPreview, explainPlan } = ve as any;

const frame = (t: number, over: any = {}) => ({ t, brightness: 0.6, saturation: 0.4,
  motion: 0.2, sharpness: 0.8, faces: 0, speech: 0, audioEnergy: 0.3, ...over });

describe("video editing decisions: scene -> effect matching", () => {
  it("intent: reel/capcut/captions/aspect parsed EN+Roman Urdu", () => {
    const i = parseEditIntent("CapCut mein reel edit karo effects lagao");
    expect(i.editor).toBe("capcut"); expect(i.aspect).toBe("9:16"); expect(i.effects).toBe(true);
    expect(parseEditIntent("simple cut, no effects").effects).toBe(false);
  });
  it("scenes classified from frame signals", () => {
    const scenes = analyzeScenes([
      frame(0, { faces: 1, speech: 0.8 }), frame(2, { faces: 1, speech: 0.9 }),
      frame(4, { brightness: 0.95, saturation: 0.9, motion: 0.9 }), frame(6, { brightness: 0.95, saturation: 0.9, motion: 0.95 }),
      frame(8, { brightness: 0.05 }), frame(10, { brightness: 0.06 }),
    ]);
    expect(scenes.map((s: any) => s.type)).toEqual(["talking-head", "action", "dark"]);
  });
  it("effects match scene with reasons; wrong effect scored low", () => {
    const talk = matchEffects({ type: "talking-head" }, parseEditIntent("reel edit"), {});
    expect(talk[0].effect).toBe("captions"); expect(talk[0].reason).toMatch(/speech/);
    expect(talk.find((e: any) => e.effect === "shake").score).toBeLessThan(55);
    const dark = matchEffects({ type: "dark" }, parseEditIntent("video edit"), {});
    expect(dark[0].effect).toBe("brightness-lift");
    const plain = matchEffects({ type: "action" }, parseEditIntent("simple cut no effects"), {});
    expect(plain).toEqual([{ effect: "plain-cut", score: 100, reason: expect.any(String) }]);
  });
  it("beats detected from audio energy; cuts snap to beat", () => {
    const samples = [];
    for (let t = 0; t < 8; t += 0.1) samples.push({ t: +t.toFixed(1), energy: t % 0.5 < 0.1 ? 0.95 : 0.1 });
    const beats = detectBeats(samples);
    expect(beats.beats.length).toBeGreaterThan(4); expect(beats.bpm).toBeGreaterThan(90);
    const plan = buildEditPlan({ goal: "CapCut reel edit karo music beat par",
      frames: [frame(0, { faces: 1, speech: 0.8 }), frame(3.05, { brightness: 0.95, saturation: 0.9, motion: 0.9 }),
        frame(6, { brightness: 0.95, saturation: 0.9, motion: 0.9 })],
      audioSamples: samples, duration: 8 });
    expect(plan.timeline[1].cutSnappedToBeat).toBe(true);
    expect(plan.captions).toBe(true);
    expect(plan.audio.duckMusicUnderSpeech).toBe(true);
    expect(explainPlan(plan)).toMatch(/Scene 1 \(talking-head\)/);
  });
  it("dead air trimmed, emotional style softens transitions", () => {
    const plan = buildEditPlan({ goal: "sad emotional video edit karo",
      frames: [frame(0, { motion: 0.02, audioEnergy: 0.02 }), frame(4, { motion: 0.02, audioEnergy: 0.02 }),
        frame(6, { faces: 1, speech: 0.7 })], duration: 8 });
    expect(plan.timeline[0].trim).toBe(true);
    expect(plan.timeline[1].transitionIn).toMatch(/fade/);
  });
  it("CapCut/generic editor stages: label match only, export guarded", () => {
    expect(nextEditorStep({ editor: "capcut", stageIndex: 0, buttons: ["New project", "Templates"] }).click).toBe("New project");
    expect(nextEditorStep({ editor: "generic", stageIndex: 4, buttons: ["Effects", "Audio"] }).stage).toBe("effects");
    const noMatch = nextEditorStep({ editor: "capcut", stageIndex: 1, buttons: ["Settings"] });
    expect(noMatch.action).toBe("ask"); expect(noMatch.reason).toMatch(/never blind-click/);
    expect(nextEditorStep({ editor: "capcut", stageIndex: 8, buttons: ["Export"] }).action).toBe("ask");
    expect(nextEditorStep({ editor: "capcut", stageIndex: 8, buttons: ["Export"], approved: true }).click).toBe("Export");
  });
  it("preview verify: pass, specific fixes, missing preview unverified", () => {
    const plan = buildEditPlan({ goal: "reel edit karo",
      frames: [frame(0, { faces: 1, speech: 0.8 }), frame(4, { faces: 1, speech: 0.8 })], duration: 6 });
    expect(verifyPreview(plan, null).verified).toBe(false);
    const bad = verifyPreview(plan, { duration: 20, aspect: "16:9", blackFramePct: 20,
      silencePct: 30, loudnessLufs: -30, captionsVisible: false, effectsApplied: 0 });
    expect(bad.pass).toBe(false); expect(bad.fixes.length).toBeGreaterThanOrEqual(5);
    const good = verifyPreview(plan, { duration: 6, aspect: "9:16", blackFramePct: 0,
      silencePct: 0, loudnessLufs: -14, captionsVisible: true, effectsApplied: 99 });
    expect(good.pass).toBe(true);
  });
  it("outcome planner: edit goal needs effects + preview criteria", () => {
    const a = (outcome as any).analyzeGoal("CapCut mein video edit karo effects lagao aur export karo");
    expect(a.criteria.map((c: any) => c.id)).toContain("effects");
    expect(a.criteria.map((c: any) => c.id)).toContain("preview");
  });
  it("wired: server route + packaged file", () => {
    const server = readFileSync(new URL("../desktop/server.cjs", import.meta.url), "utf8");
    expect(server).toContain("/api/video-editing/plan");
    const pkg = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"));
    expect(pkg.build.files).toContain("video-editing.cjs");
  });
});
