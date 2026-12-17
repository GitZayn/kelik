import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Zain 2026-12-17: "Jab chrome use karta hai to chrome ki
// screen ko chota kar deta hai, maximize kar deta hai."
// Cause: freshTaskTab + open-url sent state:"normal" on every
// open, which un-maximizes a maximized Chrome window (shrinks
// it to its old small size). 72 kept one exception (minimized
// restore) and Zain still saw resizing on 2026-12-18, so now:
// focus only, NEVER any state on any path.
const bg = readFileSync("extension/background.js", "utf8");

function loadFocusChromeWindow(winState: string) {
  const start = bg.indexOf("async function focusChromeWindow");
  const end = bg.indexOf("\n}\n", start);
  expect(start).toBeGreaterThan(-1);
  const src = bg.slice(start, end + 3);
  const updates: any[] = [];
  const chrome = {
    windows: {
      get: async () => ({ id: 7, state: winState }),
      update: async (id: number, update: any) => { updates.push({ id, update }); },
    },
  };
  const fn = new Function("chrome", `${src}; return focusChromeWindow;`)(chrome);
  return { fn, updates };
}

describe("Chrome window size is never touched", () => {
  it("maximized window: focus only, stays maximized (no shrink)", async () => {
    const { fn, updates } = loadFocusChromeWindow("maximized");
    await fn(7);
    expect(updates).toEqual([{ id: 7, update: { focused: true } }]);
  });

  it("normal window: focus only, exact size/position kept", async () => {
    const { fn, updates } = loadFocusChromeWindow("normal");
    await fn(7);
    expect(updates).toEqual([{ id: 7, update: { focused: true } }]);
  });

  it("fullscreen window: focus only, stays fullscreen", async () => {
    const { fn, updates } = loadFocusChromeWindow("fullscreen");
    await fn(7);
    expect(updates).toEqual([{ id: 7, update: { focused: true } }]);
  });

  it("minimized window: focus only too, no state ever", async () => {
    const { fn, updates } = loadFocusChromeWindow("minimized");
    await fn(7);
    expect(updates).toEqual([{ id: 7, update: { focused: true } }]);
  });

  it("no unconditional state is sent anywhere; one windows.update site", () => {
    expect(bg).not.toContain('state: "normal"');
    expect(bg).not.toContain('state: "maximized"');
    expect(bg).not.toContain("update.state");
    expect(bg).not.toContain("chrome.windows.create");
    // No bounds either: left/top/width/height never sent.
    expect(bg).not.toMatch(/windows\.update\([^)]*(left|top|width|height)/);
    expect(bg.match(/chrome\.windows\.update/g)).toHaveLength(1);
    // Every bring-to-front goes through the size-safe helper:
    // fresh task tab, mirror start, word game, open-url.
    expect(bg.match(/await focusChromeWindow\(tab\.windowId\)/g)).toHaveLength(4);
  });
});
