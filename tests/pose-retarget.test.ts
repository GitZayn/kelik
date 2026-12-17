/**
 * Pose retargeting (2026-12-17): avatar bones must follow the source
 * video person — bending, turning (full 360), falling — not staged
 * animation. Fixtures are hand-written MediaPipe 33-point landmarks.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createRetargeter } = require("../desktop/pose-retarget.cjs");

type P = { x: number; y: number; z: number; visibility: number };
const pt = (x: number, y: number, z = 0, v = 0.95): P => ({ x, y, z, visibility: v });

function person(over: Record<number, P> = {}): P[] {
  const lm: P[] = Array.from({ length: 33 }, () => pt(0.5, 0.5, 0, 0.1));
  lm[0] = pt(0.5, 0.2); lm[7] = pt(0.46, 0.21); lm[8] = pt(0.54, 0.21);
  lm[11] = pt(0.58, 0.32); lm[12] = pt(0.42, 0.32);
  lm[13] = pt(0.62, 0.48); lm[14] = pt(0.38, 0.48);
  lm[15] = pt(0.63, 0.64); lm[16] = pt(0.37, 0.64);
  lm[19] = pt(0.63, 0.7); lm[20] = pt(0.37, 0.7);
  lm[23] = pt(0.55, 0.56); lm[24] = pt(0.45, 0.56);
  lm[25] = pt(0.55, 0.76); lm[26] = pt(0.45, 0.76);
  lm[27] = pt(0.55, 0.95); lm[28] = pt(0.45, 0.95);
  lm[31] = pt(0.55, 0.98, -0.05); lm[32] = pt(0.45, 0.98, -0.05);
  for (const [i, p] of Object.entries(over)) lm[Number(i)] = p;
  return lm;
}
const run = (r: any, lm: P[], n = 6) => {
  let out: any;
  for (let i = 0; i < n; i++) out = r.update(lm, { aspect: 1.78, now: 1000 + i * 66 });
  return out;
};

describe("pose retarget", () => {
  it("arms down: upper arm dirs point down, spine up, yaw ~0", () => {
    const out = run(createRetargeter({}), person());
    expect(out.active).toBe(true);
    expect(out.dirs.upperArmL.y).toBeLessThan(-0.8);
    expect(out.dirs.spine.y).toBeGreaterThan(0.9);
    expect(Math.abs(out.root.yaw)).toBeLessThan(0.2);
    expect(out.root.drop).toBeLessThan(0.1);
  });

  it("raised left arm in video = raised arm bone direction", () => {
    const out = run(createRetargeter({}),
      person({ 13: pt(0.66, 0.2), 15: pt(0.68, 0.06), 19: pt(0.68, 0.02) }));
    expect(out.dirs.upperArmL.y).toBeGreaterThan(0.6);
    expect(out.dirs.forearmL.y).toBeGreaterThan(0.8);
    expect(out.dirs.upperArmR.y).toBeLessThan(-0.8);
  });

  it("bent elbow: forearm direction differs from upper arm", () => {
    const out = run(createRetargeter({}),
      person({ 15: pt(0.48, 0.47), 19: pt(0.42, 0.47) }));
    expect(out.dirs.upperArmL.y).toBeLessThan(-0.7);
    expect(out.dirs.forearmL.x).toBeLessThan(-0.8);
  });

  it("falling/lying: spine horizontal, root drops, lying flag", () => {
    const r = createRetargeter({});
    run(r, person());
    const lying = person({
      0: pt(0.82, 0.78), 7: pt(0.8, 0.76), 8: pt(0.84, 0.8),
      11: pt(0.72, 0.8), 12: pt(0.74, 0.86),
      13: pt(0.62, 0.72), 14: pt(0.64, 0.92),
      15: pt(0.52, 0.68), 16: pt(0.56, 0.95),
      19: pt(0.48, 0.66), 20: pt(0.52, 0.97),
      23: pt(0.48, 0.84), 24: pt(0.5, 0.9),
      25: pt(0.34, 0.82), 26: pt(0.36, 0.92),
      27: pt(0.2, 0.84), 28: pt(0.22, 0.94),
      31: pt(0.16, 0.86), 32: pt(0.18, 0.96),
    });
    const out = run(r, lying, 10);
    expect(Math.abs(out.dirs.spine.y)).toBeLessThan(0.45);
    expect(out.lying).toBe(true);
    expect(out.root.drop).toBeGreaterThan(0.25);
  });

  it("full 360 turn: side profile yaw ~90deg, back to camera ~180deg", () => {
    // Person turned to their left: left shoulder closer to camera
    // (z negative), shoulders nearly overlapping in x.
    const side = person({
      11: pt(0.52, 0.32, -0.18), 12: pt(0.47, 0.32, 0.1),
      23: pt(0.51, 0.56, -0.1), 24: pt(0.48, 0.56, 0.06),
    });
    const outSide = run(createRetargeter({}), side);
    expect(Math.abs(outSide.root.yaw)).toBeGreaterThan(0.9);
    // Back to camera: left shoulder now on screen left.
    const back = person({
      11: pt(0.42, 0.32, 0.05), 12: pt(0.58, 0.32, 0.05),
      13: pt(0.38, 0.48), 14: pt(0.62, 0.48),
      15: pt(0.37, 0.64), 16: pt(0.63, 0.64),
      23: pt(0.45, 0.56), 24: pt(0.55, 0.56),
      25: pt(0.45, 0.76), 26: pt(0.55, 0.76),
      27: pt(0.45, 0.95), 28: pt(0.55, 0.95),
    });
    const outBack = run(createRetargeter({}), back);
    expect(Math.abs(outBack.root.yaw)).toBeGreaterThan(2.6);
  });

  it("mirror swaps sides and flips x", () => {
    const raised = person({ 13: pt(0.66, 0.2), 15: pt(0.68, 0.06), 19: pt(0.68, 0.02) });
    const out = run(createRetargeter({ mirror: true }), raised);
    expect(out.dirs.upperArmR.y).toBeGreaterThan(0.6);
    expect(out.dirs.upperArmL.y).toBeLessThan(-0.8);
  });

  it("low visibility core joints = inactive, never guessed", () => {
    const low = person();
    for (const i of [11, 12, 13, 14, 23, 24]) low[i] = { ...low[i], visibility: 0.1 };
    const out = run(createRetargeter({}), low, 2);
    expect(out.active).toBe(false);
  });

  it("no landmarks = inactive", () => {
    expect(createRetargeter({}).update(null, {}).active).toBe(false);
  });
});
