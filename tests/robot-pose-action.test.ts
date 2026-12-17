/**
 * Robot pose-action regression (2026-12-17). Zain's PC: left hand
 * clearly raised beside his head, local detection said "stand 62%".
 * Fixtures are hand-written landmark coordinates (MediaPipe 33-point
 * layout), NOT Zain's image. Raised hand must beat stand, static
 * raised = raise_hand, side-to-side wrist = wave, stand only arms down.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { classifyPose } = require("../desktop/pose-action.cjs");

type P = { x: number; y: number; visibility: number };
const pt = (x: number, y: number, v = 0.95): P => ({ x, y, visibility: v });

/** Upright person, arms down. Indices: 0 nose, 11/12 shoulders,
 * 13/14 elbows, 15/16 wrists, 23/24 hips, 25/26 knees, 27/28 ankles. */
function person(over: Record<number, P> = {}): P[] {
  const lm: P[] = Array.from({ length: 33 }, () => pt(0.5, 0.5, 0.1));
  lm[0] = pt(0.5, 0.22);
  lm[11] = pt(0.42, 0.34); lm[12] = pt(0.58, 0.34);
  lm[13] = pt(0.38, 0.5); lm[14] = pt(0.62, 0.5);
  lm[15] = pt(0.37, 0.66); lm[16] = pt(0.63, 0.66);
  lm[23] = pt(0.45, 0.58); lm[24] = pt(0.55, 0.58);
  lm[25] = pt(0.45, 0.78); lm[26] = pt(0.55, 0.78);
  lm[27] = pt(0.45, 0.96); lm[28] = pt(0.55, 0.96);
  for (const [i, p] of Object.entries(over)) lm[Number(i)] = p;
  return lm;
}

describe("robot pose action", () => {
  it("arms down upright = stand", () => {
    expect(classifyPose(person(), []).action).toBe("stand");
  });

  it("left hand beside head (Zain bug) = raise_hand, never stand", () => {
    const lm = person({ 13: pt(0.34, 0.36), 15: pt(0.36, 0.2) });
    const r = classifyPose(lm, []);
    expect(r.action).toBe("raise_hand");
    expect(r.confidence).toBeGreaterThan(0.6);
  });

  it("hand beside head with low elbow visibility still raise_hand", () => {
    const lm = person({ 13: pt(0.34, 0.36, 0.3), 15: pt(0.37, 0.24, 0.6) });
    expect(classifyPose(lm, []).action).toBe("raise_hand");
  });

  it("upper-body only, hand beside head = raise_hand", () => {
    const lm = person({ 13: pt(0.34, 0.36), 15: pt(0.36, 0.2),
      23: pt(0.45, 0.9, 0.1), 24: pt(0.55, 0.9, 0.1),
      25: pt(0.45, 0.95, 0.1), 26: pt(0.55, 0.95, 0.1) });
    expect(classifyPose(lm, []).action).toBe("raise_hand");
  });

  it("raised wrist moving side-to-side = wave", () => {
    const hist = [0.3, 0.4, 0.3, 0.41, 0.31].map((x, i) => ({
      t: i * 0.25,
      landmarks: person({ 13: pt(0.34, 0.36), 15: pt(x, 0.2) }),
    }));
    const lm = person({ 13: pt(0.34, 0.36), 15: pt(0.36, 0.2) });
    expect(classifyPose(lm, hist).action).toBe("wave");
  });

  it("static raised hand with still history = raise_hand not wave", () => {
    const hist = [0, 1, 2, 3, 4].map((i) => ({
      t: i * 0.25,
      landmarks: person({ 13: pt(0.34, 0.36), 15: pt(0.36, 0.2) }),
    }));
    expect(classifyPose(person({ 13: pt(0.34, 0.36), 15: pt(0.36, 0.2) }), hist).action)
      .toBe("raise_hand");
  });

  it("right hand straight up = raise_hand", () => {
    const lm = person({ 14: pt(0.62, 0.2), 16: pt(0.63, 0.05) });
    expect(classifyPose(lm, []).action).toBe("raise_hand");
  });

  it("wrist slightly above elbow but below shoulder is not raised", () => {
    const lm = person({ 13: pt(0.38, 0.52), 15: pt(0.4, 0.44) });
    expect(classifyPose(lm, []).action).toBe("stand");
  });
});

describe("robot dance + music beat", () => {
  it("both arms up + body sway history = dance", () => {
    const hist = [0.44, 0.56, 0.44, 0.57, 0.45].map((hx, i) => ({
      t: i * 0.25,
      landmarks: person({ 13: pt(0.3, 0.24), 15: pt(0.26, 0.08),
        14: pt(0.7, 0.24), 16: pt(0.74, 0.08),
        23: pt(hx - 0.05, 0.58), 24: pt(hx + 0.05, 0.58),
        11: pt(hx - 0.08, 0.34), 12: pt(hx + 0.08, 0.34) }),
    }));
    const lm = person({ 13: pt(0.3, 0.24), 15: pt(0.26, 0.08),
      14: pt(0.7, 0.24), 16: pt(0.74, 0.08) });
    expect(classifyPose(lm, hist).action).toBe("dance");
  });

  it("beat tracker finds ~120 BPM from generated tone-energy fixture (logic only)", () => {
    const { createBeatTracker, danceStyle } = require("../desktop/music-beat.cjs");
    const tr = createBeatTracker();
    let beats = 0, bpm = null;
    // synthetic energy: pulse every 0.5s = 120 BPM, labelled logic fixture
    for (let t = 0; t <= 8; t += 0.05) {
      const pulse = Math.abs(t % 0.5) < 0.051 ? 0.9 : 0.08;
      const r = tr.push(t, pulse);
      if (r.beat) beats++;
      if (r.bpm) bpm = r.bpm;
    }
    expect(beats).toBeGreaterThanOrEqual(12);
    expect(bpm).toBeGreaterThanOrEqual(110);
    expect(bpm).toBeLessThanOrEqual(130);
    expect(danceStyle(70, 0.3)).toBe("slow-sway");
    expect(danceStyle(140, 0.6)).toBe("fast-bounce");
  });
});

describe("robot fall detection (simulator only)", () => {
  const fallen = () => person({
    0: pt(0.18, 0.72),
    11: pt(0.3, 0.7), 12: pt(0.34, 0.78),
    13: pt(0.24, 0.82), 14: pt(0.42, 0.86),
    15: pt(0.16, 0.9), 16: pt(0.5, 0.92),
    23: pt(0.58, 0.74), 24: pt(0.62, 0.82),
    25: pt(0.76, 0.78), 26: pt(0.8, 0.86),
    27: pt(0.92, 0.8), 28: pt(0.94, 0.88),
  });
  it("horizontal body on floor = fall / gir gaya", () => {
    const hist = [0,1,2].map(i=>({t:i*0.2,landmarks:person()}));
    const r = classifyPose(fallen(), hist);
    expect(r.action).toBe("fall");
    expect(r.reason).toContain("Fallen");
  });
  it("bending forward with hips high is not fall", () => {
    const lm = person({0:pt(0.62,0.42),11:pt(0.55,0.42),12:pt(0.68,0.44),
      13:pt(0.58,0.62),14:pt(0.72,0.62),15:pt(0.58,0.8),16:pt(0.72,0.8)});
    expect(classifyPose(lm, []).action).not.toBe("fall");
  });
  it("rising after horizontal history = get_up", () => {
    const hist=[{t:0,landmarks:fallen()},{t:0.3,landmarks:fallen()}];
    expect(classifyPose(person(), hist).action).toBe("get_up");
  });
  it("sim plan allows simulator fall but still refuses jump/kick", () => {
    const sim = require("../desktop/robot-sim.cjs");
    expect(sim.buildPlan([{t:1,action:"fall"}]).plan[0].action).toBe("fall");
    expect(sim.buildPlan([{t:1,action:"jump"}]).refused.length).toBe(1);
    expect(sim.classifyAction("banda gir gaya").action).toBe("fall");
  });
});
