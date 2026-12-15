/**
 * Learning must change behaviour, not just fill a list:
 *  1. a failed command retries an alternate route automatically
 *     once, and the route that worked is used first next time;
 *  2. "no, I meant..." corrections apply next time the same
 *     phrase is said (filler words and longer commands too);
 *  3. "do what I did yesterday / kal wala kaam dohrao" repeats
 *     yesterday's successful noted workflow, in order.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  addCommandNote, addScreenNote, alternatePlanFor, applyLearned,
  applyLearnedRoute, isReplayRequest, learnCorrection,
  runWithAlternateRetry, shouldRetryAlternate, workflowToRepeat,
  type CommandNote, type LearnedCorrection, type ScreenNote,
} from "../src/agent/learning.js";
import { buildOutcomeSignal } from "../src/agent/learning-loop.js";
import { normalizeSettings } from "../src/agent/settings.js";
import {
  createVoiceSession, handleVoiceUtterance, isEverydayCommand,
} from "../src/agent/voice-interface.js";

const requireHere = createRequire(import.meta.url);
const { createKelikDesktopServer } = requireHere("../desktop/server.cjs") as {
  createKelikDesktopServer: (...args: unknown[]) => import("node:http").Server;
};

async function withServer(
  onApproved: (plan: { kind: string; target?: string }) => Promise<{ ok: boolean; message: string }>,
  options: Record<string, unknown>,
  run: (post: (text: string) => Promise<Record<string, any>>) => Promise<void>,
) {
  const voice = await import("../src/agent/voice-interface.js");
  const server = createKelikDesktopServer(voice, "test", onApproved, options);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  try {
    await run(async (text: string) => (await (await fetch(`http://127.0.0.1:${port}/api/voice`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    })).json()) as Record<string, any>);
  } finally { server.close(); }
}

describe("failed command -> alternate route, automatically once", () => {
  it("open-website failure succeeds via web search; exactly two attempts", async () => {
    const calls: string[] = [];
    const outcome = await runWithAlternateRetry(
      { kind: "open-website", request: "open nolan.com", target: "https://nolan.com", summary: "" },
      async (plan) => {
        calls.push(plan.kind);
        return plan.kind === "open-website"
          ? { ok: false, message: "could not open that site" }
          : { ok: true, message: "Searching the web for nolan.com instead." };
      },
    );
    expect(calls).toEqual(["open-website", "search-web"]);
    expect(outcome.retried).toBe(true);
    expect(outcome.result.ok).toBe(true);
    expect(outcome.alternatePlan?.kind).toBe("search-web");
    // Scope lock: a PC app has no Windows-search alternate any more.
    expect(alternatePlanFor({ kind: "open-app", request: "open nolan", target: "nolan", summary: "" })).toBeNull();
  });

  it("both routes failing stops after one retry, honestly not done", async () => {
    let calls = 0;
    const outcome = await runWithAlternateRetry(
      { kind: "open-website", request: "open example.com", target: "https://example.com", summary: "" },
      async () => { calls += 1; return { ok: false, message: "could not open" }; },
    );
    expect(calls).toBe(2);
    expect(outcome.result.ok).toBe(false);
  });

  it("risky kinds and safety refusals never auto-retry", async () => {
    for (const kind of ["delete-file", "run-command", "install-software", "publish", "use-login", "make-payment", "keyboard", "mouse", "fill-form"]) {
      expect(alternatePlanFor({ kind, request: "x", target: "x", summary: "" })).toBeNull();
    }
    const paused = { kind: "search-web", request: "search x", target: "x", summary: "" };
    expect(shouldRetryAlternate(paused, { ok: false, message: "You have control of the browser, so Kelik is paused." })).toBe(false);
    expect(shouldRetryAlternate(paused, { ok: false, message: "Kelik never types passwords." })).toBe(false);
    expect(shouldRetryAlternate(paused, { ok: true, message: "done" })).toBe(false);
  });

  it("server: fail -> alternate success, noted, and next time skips the failing route", async () => {
    const calls: string[] = [];
    const history: CommandNote[] = [];
    let brainCalls = 0;
    await withServer(
      async (plan) => {
        calls.push(plan.kind);
        return plan.kind === "open-website"
          ? { ok: false, message: "could not open that site" }
          : { ok: true, message: `Searching the web for ${plan.target} instead.` };
      },
      {
        runAgent: async () => { brainCalls += 1; return { handled: true, ok: true, message: "brain", steps: [] }; },
        learnedRoute: (plan: never, heard: string) => applyLearnedRoute(plan, heard, history),
        noteCommand: (note: Omit<CommandNote, "at">) => {
          history.splice(0, history.length, ...addCommandNote(history, note));
        },
      },
      async (post) => {
        const first = await post("open nolan.com");
        expect(calls).toEqual(["open-website", "search-web"]);
        expect(first.execution.ok).toBe(true);
        expect(first.retried).toBe(true);
        expect(first.reply).toContain("another way");
        expect(history[0]).toMatchObject({ heard: "open nolan.com", understood: "search-web", ok: true, firstKind: "open-website", alternate: "search-web" });

        calls.length = 0;
        const second = await post("open nolan.com");
        // Learned: the failing route is not tried again.
        expect(calls).toEqual(["search-web"]);
        expect(second.execution.ok).toBe(true);
        expect(brainCalls).toBe(0);
      },
    );
  });
});

describe("corrections apply next time the same phrase is said", () => {
  it("applyLearned: filler words and inside a longer command", () => {
    const list = learnCorrection([], "open nolan", "open notepad");
    expect(applyLearned("open nolan", list)).toBe("open notepad");
    expect(applyLearned("Kelik, please open nolan zara", list)).toBe("open notepad");
    expect(applyLearned("open nolan and type hello", list)).toBe("open notepad and type hello");
    expect(applyLearned("open calculator", list)).toBe("open calculator");
  });

  it("voice session: correct once, same phrase then does the corrected thing", () => {
    let session = createVoiceSession();
    let turn = handleVoiceUtterance(session, "open diary");
    session = turn.session;
    expect(turn.plan.kind).toBe("open-app");
    expect(turn.plan.target?.toLowerCase()).toContain("diary");
    turn = handleVoiceUtterance(session, "no, I meant open notepad");
    session = turn.session;
    expect(turn.learnedCorrection).toEqual({ heard: "open diary", meant: "open notepad" });
    expect(turn.plan.target?.toLowerCase()).toContain("notepad");
    turn = handleVoiceUtterance(session, "kelik please open diary");
    expect(turn.plan.kind).toBe("open-app");
    expect(turn.plan.target?.toLowerCase()).toContain("notepad");
    // Scope lock 3.20.51: correction learned, but Notepad is
    // next update — honest reply, nothing runs.
    expect(turn.readyToRun).toBe(false);
    expect(turn.reply).toMatch(/next update/i);
  });

  it("server: correction is learned (brain never swallows it) and applied after", async () => {
    let corrections: LearnedCorrection[] = [];
    const targets: (string | undefined)[] = [];
    let brainCalls = 0;
    await withServer(
      async (plan) => { targets.push(plan.target); return { ok: true, message: `Opening ${plan.target}.` }; },
      {
        runAgent: async () => { brainCalls += 1; return { handled: true, ok: true, message: "brain", steps: [] }; },
        applyLearned: (text: string) => applyLearned(text, corrections),
        learn: (c: { heard: string; meant: string }) => { corrections = learnCorrection(corrections, c.heard, c.meant); },
      },
      async (post) => {
        await post("open diary");
        const corrected = await post("no, I meant open notepad");
        expect(corrected.reply).toContain("learned");
        expect(corrections).toHaveLength(1);
        const again = await post("kelik please open diary zara");
        // Correction applied (plan target learned), but scope
        // lock: Notepad does not execute in 3.20.51.
        expect(again.reply).toMatch(/next update/i);
        expect(targets).toEqual([]); // diary/notepad are PC apps: scope-locked, never executed
        expect(brainCalls).toBe(0);
      },
    );
  });

  it("corrections and replay are local routes, never the model brain", () => {
    expect(isEverydayCommand("no, I meant open notepad")).toBe(true);
    expect(isEverydayCommand("nahi, mera matlab notepad kholo")).toBe(true);
    expect(isEverydayCommand("kal wala kaam dohrao")).toBe(true);
    expect(isEverydayCommand("do what I did yesterday")).toBe(true);
  });
});

describe("yesterday repeat from screen notes", () => {
  const at = (daysAgo: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, 0, 0, 0);
    return d.getTime();
  };

  it("isReplayRequest covers English and Roman Urdu forms", () => {
    for (const t of ["do what I did yesterday", "kal wala kaam dohrao", "jo kal kiya tha wahi karo",
      "kal wala kaam phir karo", "repeat yesterday", "Kelik, kal wala kaam dohrao please"]) {
      expect(isReplayRequest(t)).toBe(true);
    }
    expect(isReplayRequest("open chrome")).toBe(false);
  });

  it("workflow = yesterday's successful commands in order; today/failed/dupes excluded", () => {
    let notes: ScreenNote[] = [];
    const add = (text: string, when: number, ok: boolean) => {
      notes = addScreenNote(notes, text, "YouTube - Google Chrome", when,
        { action: "open-app", result: ok ? "done" : "not done", ok });
    };
    add("open chrome", at(2, 9), true); // day before yesterday: not yesterday
    add("open notepad", at(1, 9), true);
    add("play pasoori", at(1, 10), true);
    add("open notepad", at(1, 11), true); // duplicate
    add("open nolan", at(1, 12), false); // not done: never replayed
    add("search cricket", at(0, 9), true); // today: not yesterday
    expect(workflowToRepeat(notes, [], Date.now())).toEqual(["open notepad", "play pasoori"]);
  });

  it("command history is the fallback when screen learning was off", () => {
    const history: CommandNote[] = [
      { at: at(1, 9), heard: "open chrome", understood: "open-app", result: "done", ok: true },
      { at: at(1, 10), heard: "hello kelik", understood: "greeting", result: "hi", ok: true },
      { at: at(1, 11), heard: "open nolan", understood: "open-app", result: "not done", ok: false },
    ];
    expect(workflowToRepeat([], history, Date.now())).toEqual(["open chrome"]);
  });

  it("repeating actually executes the noted workflow in order", async () => {
    let notes: ScreenNote[] = [];
    notes = addScreenNote(notes, "open chrome", "", at(1, 9), { action: "open-app", ok: true });
    notes = addScreenNote(notes, "search cricket score", "", at(1, 10), { action: "search-web", ok: true });
    const commands = workflowToRepeat(notes, [], Date.now());
    const ran: string[] = [];
    for (const cmd of commands) {
      const turn = handleVoiceUtterance(createVoiceSession(), cmd);
      expect(turn.readyToRun).toBe(true);
      const outcome = await runWithAlternateRetry(turn.plan, async (plan) => {
        ran.push(`${plan.kind}:${plan.target}`);
        return { ok: true, message: "done" };
      });
      expect(outcome.result.ok).toBe(true);
    }
    expect(ran.map((r) => r.toLowerCase())).toEqual(["open-app:chrome", "search-web:cricket score"]);
  });

  it("server: replay phrase reaches the replay route, brain untouched", async () => {
    let brainCalls = 0;
    await withServer(
      async () => ({ ok: true, message: "done" }),
      {
        runAgent: async () => { brainCalls += 1; return { handled: true, ok: true, message: "brain", steps: [] }; },
        replay: async (text: string) => isReplayRequest(text)
          ? { reply: "Doing what you did yesterday: open notepad. open notepad: done",
              execution: { ok: true, message: "open notepad: done" },
              needsPermission: false, readyToRun: false,
              plan: { kind: "status", request: text, summary: "Replayed learned workflow." }, card: null }
          : null,
      },
      async (post) => {
        const turn = await post("kal wala kaam dohrao");
        expect(turn.reply).toContain("yesterday");
        expect(turn.execution.ok).toBe(true);
        expect(brainCalls).toBe(0);
      },
    );
  });
});

describe("learning records survive settings round-trip", () => {
  it("alternate-route note fields are kept by normalizeSettings", () => {
    const s = normalizeSettings({
      learning: { enabled: true, corrections: [], history: [{
        at: 1, heard: "open nolan", understood: "windows-search", result: "done",
        ok: true, firstKind: "open-app", alternate: "windows-search",
      }] },
    });
    expect(s.learning.history[0]).toMatchObject({ firstKind: "open-app", alternate: "windows-search" });
  });

  it("voice plan kinds map to learning signals (install-software / see-screen)", () => {
    expect(buildOutcomeSignal("install vlc app", "install-software", true, true)?.intent).toBe("install_app");
    expect(buildOutcomeSignal("take a screenshot", "see-screen", true, true)?.intent).toBe("take_screenshot");
  });
});
