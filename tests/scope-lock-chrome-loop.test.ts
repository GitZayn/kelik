/**
 * Scope lock + Chrome-loop regression (Zain live bug, 3.20.51):
 * fill-form/Chrome-related commands opened Chrome unlimited
 * times, even with the extension off. Kelik stays inside the
 * Kelik app + Chrome/Kelik Browser; notebook/installed-app
 * commands are next update, with an honest reply and no spawn.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  createVoiceSession, handleVoiceUtterance, parseVoiceIntent, pcScopeBlockedReply,
} from "../src/agent/voice-interface.js";
import { agentSafetyBlock } from "../src/agent/brain.js";
import { shouldRetryAlternate } from "../src/agent/learning.js";

const requireHere = createRequire(import.meta.url);
const { executePlan } = requireHere("../desktop/execute.cjs") as {
  executePlan: (plan: any, deps: any) => Promise<{ ok: boolean; message: string; verification?: any }>;
};
const { createExtensionBridge } = requireHere("../desktop/extension-bridge.cjs") as {
  createExtensionBridge: (opts: any) => any;
};
const { executeAgentAction } = requireHere("../desktop/agent-host.cjs") as {
  executeAgentAction: (a: any, deps: any) => Promise<{ ok: boolean; message: string }>;
};

function harness(extra: Record<string, unknown> = {}) {
  const ran: string[] = [];
  const opened: string[] = [];
  const spawned: string[] = [];
  return {
    ran, opened, spawned,
    platform: "win32",
    chromeGuard: {},
    execFile: (file: string, args: string[], _o: unknown, cb: any) => {
      ran.push(`${file} ${args.join(" ")}`);
      cb(null, "", "");
    },
    spawn: (file: string) => { spawned.push(file); throw new Error("spawn must not be called"); },
    openExternal: async (url: string) => { opened.push(url); },
    ...extra,
  };
}
const chromeLaunches = (ran: string[]) =>
  ran.filter((l) => /start\s+chrome|chrome\.exe|^chrome\s/.test(l)).length;

describe("scope lock 3.20.51: Chrome loop guard", () => {
  it("fill form x3 = 0 extra Chrome launches (current page, no reopen)", async () => {
    let fills = 0;
    const d = harness({
      extensionConnected: false,
      browserPage: {
        ensureOpen: async () => ({ open: true, url: "https://example.com/form" }),
        fillForm: async () => { fills++; return { fieldsFound: true, filled: ["name"], missing: [], sensitive: [] }; },
      },
    });
    for (let i = 0; i < 3; i++) {
      const r = await executePlan(
        { kind: "fill-form", request: "mere chrome pe form fill karo", target: "{}", destination: "chrome" }, d);
      expect(r.ok).toBe(true);
      expect(r.message).toContain("Kelik Browser");
    }
    expect(fills).toBe(3);
    expect(chromeLaunches(d.ran)).toBe(0);
    expect(d.ran).toEqual([]);
    expect(d.opened).toEqual([]);
    expect(d.spawned).toEqual([]);
  });

  it("extension off + chrome command = Kelik Browser, no external launch", async () => {
    // Bridge with no pairing: routePlan declines, caller falls
    // back to Kelik Browser — it must never launch external Chrome.
    const bridge = createExtensionBridge({});
    expect(bridge.status().connected).toBe(false);
    expect(await bridge.routePlan(
      { kind: "fill-form", request: "mere chrome pe form fill karo", target: "{}", destination: "chrome" }, {},
    )).toBeNull();
    const d = harness({
      extensionConnected: false,
      browserPage: {
        ensureOpen: async () => ({ open: true, url: "https://example.com/form" }),
        fillForm: async () => ({ fieldsFound: true, filled: ["email"], missing: [], sensitive: [] }),
      },
    });
    const r = await executePlan(
      { kind: "fill-form", request: "fill the form in my chrome", target: "{}", destination: "chrome" }, d);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Kelik Browser");
    expect(r.message).toMatch(/extension is off or not paired/);
    expect(d.ran).toEqual([]);
    expect(d.opened).toEqual([]);
    // Main routing: plan/agent URLs go to Kelik Browser only.
    const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
    expect(main).toContain("openExternal: openInKelikBrowser");
    expect(main).not.toContain("openExternal: openUrlRouted");
  });

  it("open chrome twice = one launch, second reuses the same window", async () => {
    const d = harness();
    const first = await executePlan({ kind: "open-app", request: "open Chrome", target: "Chrome" }, d);
    const second = await executePlan({ kind: "open-app", request: "open Chrome", target: "Chrome" }, d);
    const third = await executePlan({ kind: "open-app", request: "chrome kholo", target: "Chrome" }, d);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(second.message).toMatch(/already open.*reusing the same window/);
    expect(third.ok).toBe(true);
    expect(chromeLaunches(d.ran)).toBe(1);
    // Concurrent opens share the single launch too.
    const c = harness();
    const both = await Promise.all([
      executePlan({ kind: "open-app", request: "open Chrome", target: "Chrome" }, c),
      executePlan({ kind: "open-app", request: "open Chrome", target: "Chrome" }, c),
    ]);
    expect(both.every((r) => r.ok)).toBe(true);
    expect(chromeLaunches(c.ran)).toBe(1);
    // State verified before reopen: closed Chrome may relaunch.
    const reopened = await executePlan(
      { kind: "open-app", request: "open Chrome", target: "Chrome" },
      { ...d, chromeRunning: async () => false });
    expect(reopened.ok).toBe(true);
    expect(chromeLaunches(d.ran)).toBe(2);
  });

  it("verify wrapper never retries an open (retry was a second launch)", async () => {
    let opens = 0;
    const r = await executePlan(
      { kind: "open-website", request: "open youtube.com", target: "youtube.com" },
      { platform: "win32", chromeGuard: {}, verifyDelayMs: 0,
        openExternal: async () => { opens++; },
        actionSnapshot: async () => ({ url: "https://www.google.com/", title: "Google" }) });
    expect(opens).toBe(1);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("couldn't confirm");
    // Alternate-route retry also refuses unverified opens + scope refusals.
    expect(shouldRetryAlternate(
      { kind: "open-website", request: "open youtube.com", target: "youtube.com" } as any,
      { ok: false, message: "I couldn't confirm it opened." })).toBe(false);
    expect(shouldRetryAlternate(
      { kind: "open-app", request: "open notepad", target: "notepad" } as any,
      { ok: false, message: "That won't work yet — it will come in the next update." })).toBe(false);
  });

  it("same task reuses its tab; new task gets a fresh tab (parallel rule)", async () => {
    const sent: any[] = [];
    const bridge = createExtensionBridge({
      sendCommand: async (cmd: any) => {
        sent.push(cmd);
        if (cmd.type === "read-page") return { ok: true, page: { url: "https://example.com/", title: "Example", fingerprint: "x" } };
        return { ok: true, cursorShown: true };
      },
    });
    const { createTaskManager } = require("../desktop/task-manager.cjs");
    const tasks = createTaskManager();
    const a = tasks.begin("open example");
    const plan = { kind: "open-website", request: "open example.com in my chrome", target: "https://example.com/", destination: "chrome", __task: a };
    expect((await bridge.routePlan(plan, {})).ok).toBe(true);
    // Same task, same URL again: loop guard reuses, no second open.
    // (freshTabPending is per routePlan call, so simulate the
    // in-task retry through act directly with freshTab off.)
    const again = await bridge.act({ type: "open-url", url: "https://example.com/", taskId: a.id });
    expect(again.ok).toBe(true);
    expect(again.message).toMatch(/reusing the same tab|Already on/);
    // New task: fresh tab, old untouched.
    const b = tasks.begin("open example again");
    expect((await bridge.routePlan({ ...plan, __task: b }, {})).ok).toBe(true);
    const opens = sent.filter((c) => c.type === "open-url");
    expect(opens).toHaveLength(2);
    expect(opens.every((c) => c.freshTab === true)).toBe(true);
    expect(new Set(opens.map((c) => c.taskId))).toEqual(new Set([a.id, b.id]));
  });
});

describe("PC scope opened by Zain 2026-12-17: terminal-backed PC agent", () => {
  it("notepad command routes to PC, no next-update refusal", async () => {
    const plan = parseVoiceIntent("open notepad");
    expect(plan.summary).not.toMatch(/next update/i);
    expect(pcScopeBlockedReply(plan)).toBeNull();
    expect(pcScopeBlockedReply(parseVoiceIntent("open chrome"))).toBeNull();
    const turn = handleVoiceUtterance(createVoiceSession(), "disk space kitna hai");
    expect(turn.plan.kind).toBe("pc-terminal");
    expect(turn.readyToRun).toBe(true);
  });
  it("brain safety gate allows PC apps/commands, still blocks passwords", () => {
    expect(agentSafetyBlock({ tool: "open_app", target: "Notepad" } as any)).toBeNull();
    expect(agentSafetyBlock({ tool: "run_command", text: "ipconfig" } as any)).toBeNull();
    expect(agentSafetyBlock({ tool: "run_command", text: "format c:" } as any)).toMatch(/wipe|shut down/i);
  });
});
