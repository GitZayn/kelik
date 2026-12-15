import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { kelikBrowserHtml } from "../src/agent/browser-page.js";

const require = createRequire(import.meta.url);
const { createBrowserControl, PAUSED_MESSAGE } = require("../desktop/browser-control.cjs");
const { executePlan } = require("../desktop/execute.cjs");
const { createAgentHost } = require("../desktop/agent-host.cjs");

const snap = { url: "https://example.com/form", title: "Form", scrollX: 0, scrollY: 420 };

describe("browser control handover", () => {
  it("user control pauses Kelik; give-back resumes the waiting action on the same page", async () => {
    const control = createBrowserControl();
    control.takeControl(snap);
    expect(control.userHasControl()).toBe(true);
    expect(control.state().pausedSnapshot).toEqual(snap);

    let ran = 0;
    const pending = control.run(async () => { ran += 1; return "clicked"; }, 5000);
    await new Promise((r) => setTimeout(r, 30));
    expect(ran).toBe(0); // browser kuch nahi karega

    const state = control.giveControl(snap);
    expect(state.samePage).toBe(true);
    await expect(pending).resolves.toBe("clicked");
    expect(ran).toBe(1); // waheen se wapas shuru
  });

  it("control taken mid-action aborts that attempt and retries once after give-back", async () => {
    const control = createBrowserControl();
    let attempts = 0;
    const pending = control.run(async () => {
      attempts += 1;
      if (attempts === 1) { control.takeControl(snap); return false; }
      return true;
    }, 5000);
    await new Promise((r) => setTimeout(r, 30));
    expect(attempts).toBe(1);
    control.giveControl({ ...snap, scrollY: 500 });
    await expect(pending).resolves.toBe(true);
    expect(attempts).toBe(2);
    expect(control.state().samePage).toBe(true);
  });

  it("keeping control past the wait stops honestly, never acts later", async () => {
    const control = createBrowserControl();
    control.takeControl(snap);
    let ran = 0;
    await expect(control.run(async () => { ran += 1; return true; }, 20))
      .rejects.toMatchObject({ code: "KELIK_BROWSER_PAUSED", message: PAUSED_MESSAGE });
    control.giveControl(snap);
    await new Promise((r) => setTimeout(r, 30));
    expect(ran).toBe(0);
  });

  it("open/search commands open nothing while the user has control", async () => {
    const control = createBrowserControl();
    control.takeControl(snap);
    let opened = 0;
    const deps = { browserControl: control, openExternal: async () => { opened += 1; } };
    for (const plan of [
      { kind: "open-website", request: "open facebook.com", target: "facebook.com" },
      { kind: "search-web", request: "search hotels", target: "hotels" },
      { kind: "open-browser", request: "open browser", target: "" },
    ]) {
      const r = await executePlan(plan, deps);
      expect(r.ok).toBe(false);
      expect(r.message).toContain("You have control of the browser");
      expect(r.message).toContain("Give control to Kelik");
    }
    expect(opened).toBe(0);
  });

  it("agent host pauses screenshot + actions, then resumes after give-back", async () => {
    const control = createBrowserControl();
    let clicks = 0;
    const host = createAgentHost({
      browserControl: control,
      browserPage: { clickText: async () => { clicks += 1; return true; } },
      captureScreen: async () => ({ base64: "x", mimeType: "image/png", width: 1, height: 1 }),
    });
    control.takeControl(snap);
    const pending = host.act({ tool: "click_text", text: "Sign in" });
    await new Promise((r) => setTimeout(r, 30));
    expect(clicks).toBe(0);
    control.giveControl(snap);
    await expect(pending).resolves.toMatchObject({ ok: true });
    expect(clicks).toBe(1);
  });

  it("browser bar has a clear Take/Give control button and paused banner", () => {
    const html = kelikBrowserHtml("3.20.46", "example.com");
    for (const t of [
      'id="controlToggle"', "Take control", "Give control to Kelik",
      'id="controlBanner"', "You have control — Kelik is paused",
      "will not click, type or navigate",
      "continues from this same page",
      'action:taking?"take-control":"give-control"',
      "__kelikBrowserControl", "__kelikUserControl",
    ]) expect(html).toContain(t);
    expect(html).not.toContain("Stop Kelik");
  });

  it("host wiring: IPC toggle, no navigation under user control, packaged file", () => {
    const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
    for (const t of [
      "createBrowserControl", '"take-control"', '"give-control"',
      "browserControl.userHasControl()", "browserControl.run(",
      "__kelikUserControl||window.__kelikStop", "browserSnapshot",
    ]) expect(main).toContain(t);
    const pkg = readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8");
    expect(pkg).toContain("browser-control.cjs");
  });
});
