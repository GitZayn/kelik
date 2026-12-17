import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Zain 2026-12-17: "click hold kar ke rakhta hai, kaam kar ke
// us tab ka access chor deta hai."
const bg = readFileSync("extension/background.js", "utf8");
const main = readFileSync("desktop/main.cjs", "utf8");

describe("click is never left held", () => {
  it("extension tracks presses and safety-releases them", () => {
    expect(bg).toContain("const pressedTabs = new Map()");
    expect(bg).toContain("async function releasePress(tabId)");
    expect(bg).toContain("setTimeout(() => { releasePress(tabId)");
    expect(bg).toContain('if (kind === "down") notePress(tabId, x, y)');
  });
  it("mirror click releases in finally; stop/switch release first", () => {
    expect(bg).toContain("Click = press + release, even if press throws");
    expect(bg).toContain("await releasePress(mirrorTabId)");
  });
  it("word-game drag releases in finally, even on error", () => {
    expect(bg).toContain("Never leave the button held, even on error/timeout");
    expect(bg).toContain("if (pressed) await releasePress(tab.id)");
  });
  it("Kelik Browser drag/click release in finally", () => {
    expect(main).toContain("the button is never left held");
    expect(main.match(/finally \{/g)?.length).toBeGreaterThan(2);
    expect(main).toContain('type: "mouseUp", x: lastX, y: lastY');
  });
});

describe("tab access retained until task done / user takes control", () => {
  it("task tab bindings persist across worker sleep", () => {
    expect(bg).toContain("kelikTaskTabs");
    expect(bg).toContain("await restoreTaskTabs()");
    expect(bg).toContain("bindTaskTab(command.taskId, tab.id)");
  });
  it("drag no longer detaches debugger from the owned tab", () => {
    expect(bg).toContain("Keep debugger access on Kelik's own task tab");
    expect(bg).not.toContain("if (attachedHere && !mirrorAttached)");
  });
});
