/**
 * Zain: "seekhta nahi kaheen se" + "internet se bhi nahi
 * seekh raha peeche se". Prove the whole loop end to end:
 * unknown task -> hidden backend search -> method applied ->
 * verified -> saved -> SECOND run needs no search, uses the
 * learned method, avoids the first failure, and says so.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const requireHere = createRequire(import.meta.url);
const { createKelikDesktopServer } = requireHere("../desktop/server.cjs") as any;
const learned = requireHere("../desktop/learned-solutions.cjs") as any;
const skillsModule = requireHere("../desktop/skills.cjs") as any;
const recovery = requireHere("../desktop/error-recovery.cjs") as any;

const METHOD =
  "On Windows run dxdiag or query Win32_VideoController to read the " +
  "graphics card name, driver version and driver date, then report them.";

async function withServer(
  onApproved: (plan: any) => Promise<any>,
  options: Record<string, unknown>,
  run: (post: (text: string) => Promise<Record<string, any>>) => Promise<void>,
) {
  const voice = await import("../src/agent/voice-interface.js");
  const server = createKelikDesktopServer(voice, "test", onApproved, options);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  try {
    await run(async (text: string) =>
      (await (await fetch(`http://127.0.0.1:${port}/api/voice`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      })).json()) as Record<string, any>);
  } finally { server.close(); }
}

function freshStores() {
  const library = learned.createLibrary({ store: learned.memoryStore() });
  const skills = skillsModule.createSkills({
    store: skillsModule.memoryStore(), library,
  });
  return { library, skills };
}

describe("backend-search learning loop, end to end", () => {
  it("unknown task: search -> apply -> verify -> save; second run no search, learned method, says so", async () => {
    const { library, skills } = freshStores();
    let searches = 0;
    const calls: any[] = [];
    await withServer(
      async (plan) => {
        calls.push({ kind: plan.kind, hint: plan.recoveryHint || "" });
        // The first failure shape: without the learned method
        // this executor cannot do it at all.
        if (plan.kind === "pc-terminal" && /dxdiag/i.test(plan.recoveryHint || ""))
          return { ok: true, message: "Graphics card checked, driver verified on screen.",
            verification: { verified: true, evidence: "driver version read back" } };
        return { ok: false, message: "unknown task, no route" };
      },
      {
        skills, learnedLibrary: library,
        webAnswer: async () => { searches += 1; return { answer: METHOD }; },
      },
      async (post) => {
        const first = await post("gpu check karo batao");
        expect(searches).toBeGreaterThan(0); // hidden backend search happened
        expect(first.execution.ok).toBe(true);
        expect(calls.some((c) => c.kind === "pc-terminal" && /dxdiag/i.test(c.hint))).toBe(true);
        // Saved: learned solution carries the searched method,
        // NOT generic skill steps overwriting it.
        const entries = library.list().filter((e: any) => e.status === "verified");
        expect(entries.length).toBeGreaterThan(0);
        expect(entries.some((e: any) => /dxdiag/i.test(e.method))).toBe(true);
        expect(skills.list().length).toBe(1);
        expect(skills.list()[0].method).toMatch(/dxdiag/i);

        const searchesAfterFirst = searches;
        calls.length = 0;
        const second = await post("gpu check karo batao");
        expect(second.execution.ok).toBe(true);
        expect(searches).toBe(searchesAfterFirst); // no search needed
        expect(calls).toHaveLength(1); // first failure never repeated
        expect(calls[0].kind).toBe("pc-terminal");
        expect(calls[0].hint).toMatch(/dxdiag/i);
        expect(second.reply).toContain("I used the method I learned last time");
        const after = library.list().find((e: any) => /dxdiag/i.test(e.method));
        expect(after.successCount).toBeGreaterThanOrEqual(2);
      },
    );
  }, 90000);

  it("known plan: lookup BEFORE task changes steps, avoids first failure, counts success", async () => {
    const { library, skills } = freshStores();
    const request = "mera graphics card konsa hai batao";
    library.saveVerified({
      verified: true, request,
      plan: { kind: "pc-terminal", target: request },
      method: METHOD, proof: "driver version read back", source: "recovery",
    });
    let searches = 0;
    const calls: any[] = [];
    await withServer(
      async (plan) => {
        calls.push({ kind: plan.kind, hint: plan.recoveryHint || "" });
        if (/dxdiag/i.test(plan.recoveryHint || ""))
          return { ok: true, message: "Graphics card checked.",
            verification: { verified: true, evidence: "driver version read back" } };
        return { ok: false, message: "typed into windows search, stuck" };
      },
      {
        skills, learnedLibrary: library,
        webAnswer: async () => { searches += 1; return { answer: METHOD }; },
      },
      async (post) => {
        const r = await post(request);
        expect(r.execution.ok).toBe(true);
        expect(calls).toHaveLength(1); // learned first, no failed first attempt
        expect(calls[0].hint).toMatch(/dxdiag/i);
        expect(searches).toBe(0);
        expect(r.reply).toContain("I used the method I learned last time");
        expect(library.list()[0].successCount).toBeGreaterThanOrEqual(2);
      },
    );
  }, 90000);

  it("learned method that now fails is removed, recovery searches and saves the correction", async () => {
    const { library, skills } = freshStores();
    const request = "mera graphics card konsa hai batao";
    library.saveVerified({
      verified: true, request,
      plan: { kind: "pc-terminal", target: request },
      method: "Use dxdiag old broken way for the graphics card driver.",
      proof: "old proof", source: "recovery",
    });
    let searches = 0;
    await withServer(
      async (plan) => {
        if (/Win32_VideoController/i.test(plan.recoveryHint || ""))
          return { ok: true, message: "Graphics card checked the new way.",
            verification: { verified: true, evidence: "driver version read back" } };
        return { ok: false, message: "dxdiag window did not open" };
      },
      {
        skills, learnedLibrary: library,
        webAnswer: async () => { searches += 1; return { answer: METHOD }; },
      },
      async (post) => {
        const r = await post(request);
        expect(r.execution.ok).toBe(true);
        expect(searches).toBeGreaterThan(0); // fresh search after learned failed
        const verified = library.list().filter((e: any) => e.status === "verified");
        expect(verified.some((e: any) => /Win32_VideoController/i.test(e.method))).toBe(true);
        expect(verified.some((e: any) => /old broken way/i.test(e.method))).toBe(false);
      },
    );
  }, 90000);

  it("skill save never overwrites a learned backend-search method with generic steps", () => {
    const { library, skills } = freshStores();
    library.saveVerified({
      verified: true, request: "gpu batao",
      plan: { kind: "windows-search", target: "gpu" },
      method: METHOD, proof: "driver version read back", source: "recovery",
    });
    const r = skills.saveFromVerifiedTask({
      request: "gpu batao",
      plan: { kind: "pc-terminal", target: "gpu batao" },
      execution: { ok: true, verified: true, message: "GPU verified" },
    });
    expect(r.saved).toBe(true);
    expect(r.skill.method).toMatch(/dxdiag/i);
    expect(library.list()[0].method).toMatch(/dxdiag/i);
    // Skill run itself uses the method: steps change to pc-terminal.
    const run = skills.runPlan(r.skill.name);
    expect(run.plan.kind).toBe("pc-terminal");
    expect(run.plan.recoveryHint).toMatch(/dxdiag/i);
  });

  it("backend search query is searchable English, not raw Roman Urdu", () => {
    const q = recovery.buildSearchQueries("gpu check karo batao", { kind: "unknown" }, null);
    expect(q[0]).toMatch(/dxdiag/);
    expect(q.join(" ")).not.toMatch(/karo|batao/);
  });

  it("planWithLearnedMethod only claims use when steps really change", () => {
    expect(recovery.planWithLearnedMethod(
      { kind: "greeting" }, METHOD, "gpu batao")).toBeNull();
    const applied = recovery.planWithLearnedMethod(
      { kind: "windows-search", request: "gpu batao" }, METHOD, "gpu batao");
    expect(applied.changed).toBe(true);
    expect(applied.plan.kind).toBe("pc-terminal");
    expect(applied.op).toBe("gpu-info");
  });
});
