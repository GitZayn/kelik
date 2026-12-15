import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
// Standard NW pointer: tip at top-left (1,1) = hotspot, right wing,
// notch, tail to bottom-right, left edge back up. The old 4-point
// path (M4 2 L20 12 L12 13 L9 21 Z) looked like a mouth/face on the
// right side in proof recordings (Zain, 2026-12-15).
const CURSOR_PATH = "M1 1 L17 11 L9.5 12.5 L13 20 L10 21.5 L6.5 13.5 L1 18 Z";
const OLD_PATH = "M4 2 L20 12 L12 13 L9 21 Z";

const surfaces = [
  "src/agent/browser-page.ts",
  "src/agent/voice-interface.ts",
  "desktop/click-finder.cjs",
  "desktop/main.cjs",
  "extension/content.js",
];

describe("Kelik visible cursor orientation", () => {
  it("every surface uses the standard NW pointer, never the old right-mouth shape", () => {
    for (const f of surfaces) {
      const src = readFileSync(join(root, f), "utf8");
      expect(src, f).toContain(CURSOR_PATH);
      expect(src, f).not.toContain(OLD_PATH);
    }
  });

  it("geometry: tip is top-left hotspot, tail bottom-right, not mirrored", () => {
    const pts = [...CURSOR_PATH.matchAll(/([ML])\s*([\d.]+)\s+([\d.]+)/g)].map(
      (m) => ({ x: Number(m[2]), y: Number(m[3]) }),
    );
    const tip = pts[0];
    // Tip is the extreme top-left point.
    expect(tip.x).toBe(Math.min(...pts.map((p) => p.x)));
    expect(tip.y).toBe(Math.min(...pts.map((p) => p.y)));
    // Right wing is to the right and below the tip.
    expect(pts[1].x).toBeGreaterThan(tip.x + 10);
    expect(pts[1].y).toBeGreaterThan(tip.y);
    // Tail reaches bottom-right quadrant.
    expect(Math.max(...pts.map((p) => p.y))).toBeGreaterThan(19);
    // Left edge returns down the left side (x = tip.x), so the
    // shape is a NW pointer, not flipped to point NE.
    expect(pts[pts.length - 1].x).toBe(tip.x);
  });
});
