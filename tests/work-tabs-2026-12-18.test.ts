import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  WORK_TABS, HEALING_BY_TAB, HEALING_HARD_STOPS,
  tabForPlan, tabForRequest,
} from "../src/agent/work-tabs.js";

// Zain 2026-12-18: separate tabs Chat / Tasks / Browser / Code /
// Chrome, same update, healing in all, no feature broken.
// His actual prompts must land in the right room.
describe("separate work tabs", () => {
  it("Zain prompts land in the right tab", () => {
    expect(tabForRequest("whats my name?")).toBe("chat");
    expect(tabForRequest("how are you?")).toBe("chat");
    expect(tabForRequest("Find the duplicate files on my PC, check online which ones are safe to delete")).toBe("tasks");
    expect(tabForRequest("write a poem in notepad")).toBe("tasks");
    expect(tabForRequest("Check if my PC is ready for Windows 11")).toBe("tasks");
    expect(tabForRequest("now show me reels until i stop you scroll after one video ends")).toBe("browser");
    expect(tabForRequest("open tiktok")).toBe("browser");
    expect(tabForRequest("skip the ad")).toBe("browser");
    expect(tabForRequest("create a website for my bakery")).toBe("code");
    expect(tabForRequest("open chrome")).toBe("chrome");
    expect(tabForRequest("open youtube in chrome")).toBe("chrome");
  });

  it("plan kinds map to rooms, Chrome named wins", () => {
    expect(tabForPlan({ kind: "pc-terminal" }, "duplicate files")).toBe("tasks");
    expect(tabForPlan({ kind: "mouse", target: "skip ad" }, "skip the ad")).toBe("browser");
    expect(tabForPlan({ kind: "website-build" }, "website banao")).toBe("code");
    expect(tabForPlan({ kind: "conversation" }, "how are you?")).toBe("chat");
    expect(tabForPlan({ kind: "mouse" }, "open youtube in chrome")).toBe("chrome");
  });

  it("healing is on in every tab, hard stops never heal", () => {
    for (const tab of WORK_TABS) expect(HEALING_BY_TAB[tab]).toBeTruthy();
    expect(HEALING_HARD_STOPS).toContain("permission");
    expect(HEALING_HARD_STOPS).toContain("payment");
  });

  it("UI has all five tabs, panel, and notes work into its tab", () => {
    const voice = readFileSync("src/agent/voice-interface.ts", "utf8");
    for (const id of ["tabMainChat", "tabTasks", "tabBrowser", "tabCode", "tabChrome",
      "navChat", "navTasks", "navBrowser", "navCode", "navChrome",
      "workTabScreen", "workTabInput", "workTabSend"])
      expect(voice).toContain(`id="${id}"`);
    expect(voice).toContain("kelikOpenWorkTab");
    expect(voice).toContain("kelikNoteWorkTab");
    expect(voice).toContain("Self-healing is on in every tab");
    // Existing rooms untouched (additive).
    for (const id of ["tabGames", "tabRobot", "tabLibrary", "tabResearch", "tabSkills"])
      expect(voice).toContain(`id="${id}"`);
    const desktop = readFileSync("desktop/voice-interface.js", "utf8");
    expect(desktop).toBe(voice);
  });

  it("server tags workTab and healing knows the tab", async () => {
    const server = readFileSync("desktop/server.cjs", "utf8");
    expect(server).toContain("workTab: workTabs.tabForPlan");
    expect(server).toContain("tab: workTabs.tabForPlan");
    const pkg = readFileSync("desktop/package.json", "utf8");
    expect(pkg).toContain('"work-tabs.cjs"');
    // @ts-expect-error desktop cjs
    const heal = await import("../desktop/self-heal.cjs");
    const store = heal.memoryStore();
    const r = await heal.heal({
      signal: { message: "element not found", kind: "mouse", request: "skip the ad", tab: "browser" },
      store,
      fixes: { "retry-varied": async () => ({ result: { ok: true } }) },
    });
    expect(r.outcome).toBe("healed");
    expect(r.tab).toBe("browser");
  });
});
