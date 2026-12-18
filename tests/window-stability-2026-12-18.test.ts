import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const overlay = require("../desktop/overlay.cjs");
const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");

const area = { x: 0, y: 0, width: 1920, height: 1040 };

// Zain 2026-12-18: "kam karty waqt kelik khud ki screen choti
// bari karty rehta hai" — during work the window/pill kept
// shrinking and growing. Three causes: pill width followed the
// step label, opening Kelik Browser/Studio grew the main
// window to 1500px, and Chrome docking shrank it to 420x560
// then undocking grew it back, every task.
describe("window stability during work", () => {
  it("pill width is one stable width whatever the step/mode", () => {
    const states = [
      { mode: "working", step: "" },
      { mode: "working", step: "Opening Notepad" },
      { mode: "working", step: "Searching the web for a very long method name here" },
      { mode: "paused", step: "Needs approval in Kelik" },
      { mode: "ready", step: "Type a command" },
      { mode: "listening" },
    ];
    const widths = states.map((s) => overlay.overlayBounds(area, s).width);
    expect(new Set(widths).size).toBe(1);
    expect(widths[0]).toBe(overlay.PILL_STABLE_WIDTH);
    // Same x too: no sideways jump between steps.
    const xs = states.map((s) => overlay.overlayBounds(area, s).x);
    expect(new Set(xs).size).toBe(1);
  });

  it("only the user's Type click widens the pill, close restores it", () => {
    expect(overlay.pillWidth({ mode: "working", inputOpen: true })).toBe(620);
    expect(overlay.pillWidth({ mode: "working", inputOpen: false }))
      .toBe(overlay.PILL_STABLE_WIDTH);
  });

  it("pill setBounds only when bounds actually change", () => {
    const src = readFileSync(new URL("../desktop/overlay.cjs", import.meta.url), "utf8");
    expect(src).toContain("if (key === lastBoundsKey) return;");
    expect(src).not.toContain("win.setBounds(overlayBounds");
  });

  it("main window is never resized/moved programmatically during work", () => {
    expect(main).not.toContain("mainWindow.setSize(");
    expect(main).not.toContain("mainWindow.setBounds(");
    expect(main).not.toContain("dockedBounds");
    // Chrome dock yields foreground only.
    expect(main).toContain("mainWindow.setAlwaysOnTop(false)");
    expect(main).toContain("let chromeDocked = false;");
  });

  it("browser/studio panel docks inside the window as left, constant fraction", () => {
    expect(main).toContain("Math.min(browserPanelWidth, 0.58)");
    expect(main).not.toContain("0.42)");
    expect(main).toContain("if (key === lastPanelLayoutKey) return;");
    // Panel bounds still applied (inside current window size).
    expect(main).toContain("browserPanel.setBounds({ x: w - pw");
  });
});
