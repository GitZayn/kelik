import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { makeFakeStepPage } from "./helpers/step-page.js";

const require = createRequire(import.meta.url);
// @ts-ignore CJS desktop module
const exec = require("../desktop/execute.cjs") as any;
const { executePlan, buttonsFromObservation, parseUiaControls, uiaControlsScript } = exec;

const GOAL = "CapCut open karo, project edit karo, videos folder se video lagao";
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

function baseDeps(extra: Record<string, unknown> = {}) {
  return {
    platform: "win32",
    home: mkdtempSync(join(tmpdir(), "kelik-obs-")),
    stepSettleMs: 0,
    verifyDelayMs: 0,
    openExternal: async () => {},
    showMessage: () => {},
    execFile: (_f: string, _a: string[], _o: unknown,
      cb: (e: Error | null, out: string, err: string) => void) => cb(null, "done-output", ""),
    ...extra,
  };
}

describe("P0-4: obs.buttons reach the outcome planner in production wiring", () => {
  it("normalises snapshot elements: buttons/links in, password/text/disabled/dupes out", () => {
    const buttons = buttonsFromObservation(
      { elements: [
        { tag: "button", role: "button", name: "New project", state: {} },
        { tag: "a", role: "link", name: "Templates", state: {} },
        { tag: "input", role: "textbox", name: "Password", type: "password", state: {} },
        { tag: "input", role: "searchbox", name: "Search", type: "text", state: {} },
        { tag: "button", role: "button", name: "Export", state: { disabled: true } },
        { tag: "button", role: "button", name: "new project", state: {} },
        { tag: "button", role: "button", name: "", state: {} },
      ] },
      { buttons: [{ label: "Import video" }, "Recent projects"] });
    expect(buttons.map((b: any) => b.label))
      .toEqual(["New project", "Templates", "Import video", "Recent projects"]);
    expect(buttons[0]).toMatchObject({ role: "button", source: "browser" });
    // Cap: a huge page cannot flood the planner.
    const many = buttonsFromObservation({ elements: Array.from({ length: 200 },
      (_, i) => ({ tag: "button", role: "button", name: `Button ${i}`, state: {} })) }, null);
    expect(many.length).toBe(60);
  });

  it("UIA script reads foreground-window controls; parser survives pipes in labels", () => {
    const script = uiaControlsScript();
    expect(script).toContain("UIAutomationClient");
    expect(script).toContain("GetForegroundWindow");
    expect(script).toContain("IsEnabled");
    expect(script).toContain("IsOffscreen");
    const parsed = parseUiaControls(
      `KELIK_CONTROL|${b64("New project")}|Button\n`
      + `KELIK_CONTROL|${b64("Save | draft")}|MenuItem\n`
      + "noise line\nKELIK_CONTROLS_NONE\n");
    expect(parsed.map((b: any) => b.label)).toEqual(["New project", "Save | draft"]);
    expect(parsed[0]).toMatchObject({ role: "button", source: "uia" });
  });

  it("WIRING (browser): snapshot elements drive the next mouse step — fails if buttons stop flowing", async () => {
    const browserPage = {
      snapshot: async () => ({ url: "about:blank", title: "CapCut",
        text: "CapCut home New project Templates",
        elements: [
          { id: "e1", tag: "button", role: "button", name: "New project", text: "New project", state: {} },
          { id: "e2", tag: "button", role: "button", name: "Templates", text: "Templates", state: {} },
        ] }),
      clickText: async () => ({ clicked: true, verified: true }),
      ensureOpen: async () => ({}),
    };
    const r = await executePlan(
      { kind: "open-app", request: GOAL, target: "CapCut" },
      baseDeps({ browserPage }));
    // The planner can only choose this step from obs.buttons:
    // no clause in the goal names a click target.
    expect(r.outcomeSteps.map((s: any) => `${s.kind}:${s.target}`))
      .toContain("mouse:click New project");
  });

  it("WIRING (UIA): no browser page -> foreground window controls drive the next step, trail checkpointed", async () => {
    const scripts: string[] = [];
    const d = baseDeps({
      execFile: (_f: string, args: string[], _o: unknown,
        cb: (e: Error | null, out: string, err: string) => void) => {
        const i = args.indexOf("-EncodedCommand");
        const script = i >= 0
          ? Buffer.from(args[i + 1] as string, "base64").toString("utf16le") : "";
        scripts.push(script);
        if (script.includes("KELIK_CONTROL"))
          return cb(null,
            `KELIK_CONTROL|${b64("New project")}|Button\n`
            + `KELIK_CONTROL|${b64("Templates")}|Button\n`, "");
        cb(null, "done-output", "");
      },
    });
    const r = await executePlan(
      { kind: "open-app", request: GOAL, target: "CapCut" }, d);
    expect(scripts.some((s) => s.includes("KELIK_CONTROL")
      && s.includes("UIAutomationClient"))).toBe(true);
    expect(r.outcomeSteps.map((s: any) => `${s.kind}:${s.target}`))
      .toContain("mouse:click New project");
    // Outcome trail persisted via the existing checkpoint store.
    expect(r.checkpointSaved).toBe(true);
    const file = join(d.home as string, ".kelik", "recovery-checkpoints.json");
    expect(existsSync(file)).toBe(true);
    const entries = Object.values(JSON.parse(readFileSync(file, "utf8"))) as any[];
    expect(entries.length).toBe(1);
    expect(entries[0].findings.join(" ")).toContain("open-app:CapCut");
    expect(entries[0].findings.join(" ")).toContain("mouse:click New project");
  });

  it("checkpoint trail is redacted before save (labels can carry emails)", async () => {
    const saves: any[] = [];
    const checkpointStore = {
      save: (_req: string, _plan: unknown, patch: any) => { saves.push(patch); return {}; },
      clear: () => {},
      get: () => null,
    };
    const browserPage = {
      snapshot: async () => ({ url: "about:blank", title: "CapCut",
        text: "CapCut home",
        elements: [{ id: "e1", tag: "button", role: "button",
          name: "New project user@example.com", text: "New project", state: {} }] }),
      clickText: async () => ({ clicked: true, verified: true }),
      ensureOpen: async () => ({}),
    };
    await executePlan({ kind: "open-app", request: GOAL, target: "CapCut" },
      baseDeps({ browserPage, checkpointStore }));
    expect(saves.length).toBeGreaterThanOrEqual(2); // saved per step, not only at the end
    const all = JSON.stringify(saves);
    expect(all).not.toContain("user@example.com");
    expect(all).toContain("[email]");
  });

  it("verified-complete outcome clears its checkpoint instead of leaving a stale resume", async () => {
    const fake = makeFakeStepPage();
    let videoTime = 0;
    const saves: any[] = [];
    let cleared = 0;
    const checkpointStore = {
      save: (_req: string, _plan: unknown, patch: any) => { saves.push(patch); return {}; },
      clear: () => { cleared++; },
      get: () => null,
    };
    const d = baseDeps({
      // Real unified snapshots carry video {paused,currentTime};
      // the fake page omits it, so add that shape on watch pages.
      browserPage: { ...fake.browserPage,
        snapshot: async (...a: unknown[]) => {
          const snap = await fake.browserPage.snapshot(...a);
          videoTime += 2; // playing = time advancing between reads
          return snap && /\/watch/.test(snap.url || "")
            ? { ...snap, video: { paused: false, currentTime: videoTime } } : snap;
        } },
      checkpointStore,
      chromeGuard: {},
      openExternal: async (url: string) => { await fake.openExternal(url); },
    });
    const r = await executePlan(
      { kind: "open-website", request: "Open YouTube and play Pasoori", target: "youtube.com" }, d);
    expect(r.outcomeComplete).toBe(true);
    expect(saves.length).toBeGreaterThanOrEqual(1);
    expect(cleared).toBe(1);
    expect(r.checkpointCleared).toBe(true);
    expect(r.checkpointSaved).toBe(false);
  });
});
