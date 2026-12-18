import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const rec = require("../desktop/error-recovery.cjs");
const pc = require("../desktop/pc-terminal.cjs");
const learned = require("../desktop/learned-solutions.cjs");

// Zain 2026-12-18: "searches wala kam bekar / nhi kar raha kaam"
// + "internet sy sekh bhi nhi raha". Root causes: (1) the
// unknown-task gate allowed only check/open/run/karo verbs, so
// most unknown tasks never searched; (2) a searched method
// mapped to only 6 ops, everything else became a hint-only
// plan no executor consumes — search looked like learning
// while nothing performed.
describe("backend search learning: unknown -> hidden search -> perform -> verify -> save", () => {
  it("gate: unknown tasks search, questions/small talk do not", () => {
    for (const t of [
      "make my PC faster",
      "clean my downloads folder",
      "how to turn off bluetooth",
      "how do I check my disk space",
      "free up space on my computer",
      "mera PC slow hai theek karo",
      "check which apps start automatically",
    ]) expect(rec.isUnknownTaskRequest(t), t).toBe(true);
    for (const t of [
      "what is the capital of Pakistan",
      "who is Quaid e Azam",
      "whats my name?",
      "how are you",
      "hello",
      "why is the sky blue",
    ]) expect(rec.isUnknownTaskRequest(t), t).toBe(false);
  });

  it("searched method maps to safe read-only ops, never dangerous ones", () => {
    expect(pc.learnedHintOp("Open Task Manager Startup tab to see startup apps", "apps that start automatically"))
      .toBe("startup-apps");
    expect(pc.learnedHintOp("Use Settings Storage to see disk space", "free up space"))
      .toBe("disk-info");
    expect(pc.learnedHintOp("Find duplicate files with a hash scan", "same files twice"))
      .toBe("duplicate-files");
    expect(pc.learnedHintOp("Check installed programs list", "which apps are installed"))
      .toBe("installed-apps");
    // Search text can never authorise a dangerous op.
    expect(pc.learnedHintOp("delete the files and format the drive", "clean everything"))
      .toBeNull();
    expect(pc.learnedHintOp("run rm -rf /", "make pc faster")).toBeNull();
  });

  it("hint-only plan is not a fake change", () => {
    expect(rec.planWithLearnedMethod(
      { kind: "unknown", request: "frobnicate widget" },
      "Some general advice with no runnable method at all here.",
      "frobnicate widget")).toBeNull();
    const applied = rec.planWithLearnedMethod(
      { kind: "unknown", request: "free up space on my pc" },
      "Check disk space in Settings Storage first.",
      "free up space on my pc");
    expect(applied.plan.kind).toBe("pc-terminal");
    expect(applied.op).toBe("disk-info");
  });

  it("unknown task: hidden search, immediately performs, verified, saved, reused without search", async () => {
    const library = learned.createLibrary({ store: learned.memoryStore() });
    const queries: string[] = [];
    const performed: string[] = [];
    const attempt = async (_s: string, hint: string) => {
      const applied = rec.planWithLearnedMethod(
        { kind: "unknown", request: "free up space on my pc" }, hint,
        "free up space on my pc");
      if (!applied) return { ok: false, message: "no actionable method" };
      performed.push(applied.op);
      return { ok: true, message: "Disk C: 40 GB free of 256 GB.",
        verification: { verified: true, evidence: "disk-info read back" } };
    };
    const result = await rec.learnUnknown({
      request: "free up space on my pc", plan: { kind: "unknown" },
      library, checkpointFile: null, checkpointMemory: {},
      search: async (q: string) => {
        queries.push(q);
        return { answer: "On Windows, check disk space first: Settings, System, Storage shows free space per drive." };
      },
      attempt,
    });
    expect(queries.length).toBeGreaterThan(0);
    expect(queries[0]).toMatch(/on Windows/);
    expect(performed).toEqual(["disk-info"]);
    expect(result.ok).toBe(true);
    expect(result.learnedSaved).toBe(true);
    // Second run: learned method first, zero searches.
    let searched = 0;
    const again = await rec.learnUnknown({
      request: "free up space on my pc", plan: { kind: "unknown" },
      library, checkpointFile: null, checkpointMemory: {},
      search: async () => { searched++; return { answer: "x".repeat(60) }; },
      attempt,
    });
    expect(again.ok).toBe(true);
    expect(again.usedLearned).toBe(true);
    expect(searched).toBe(0);
  });

  it("search finds nothing runnable: honest fail, nothing saved as learned", async () => {
    const library = learned.createLibrary({ store: learned.memoryStore() });
    const result = await rec.learnUnknown({
      request: "frobnicate the widget", plan: { kind: "unknown" },
      library, checkpointFile: null, checkpointMemory: {},
      search: async () => ({ answer: "General background about widgets and their long history in factories." }),
      attempt: async (_s: string, hint: string) => {
        const applied = rec.planWithLearnedMethod(
          { kind: "unknown", request: "frobnicate the widget" }, hint,
          "frobnicate the widget");
        return applied
          ? { ok: true, message: "done", verification: { verified: true } }
          : { ok: false, message: "no actionable method" };
      },
    });
    expect(result.ok).toBe(false);
    expect(result.learnedSaved).toBeFalsy();
    expect(result.askUser).toBe(true);
  });
});
