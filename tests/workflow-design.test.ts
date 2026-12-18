import { describe, it, expect } from "vitest";
// @ts-ignore
import wf from "../desktop/workflow.cjs";
// @ts-ignore
import rec from "../desktop/error-recovery.cjs";

describe("Zain workflow design", () => {
  it("completion condition upfront, song time advances", () => {
    const p = wf.planWorkflow("gaana chalao", { kind: "play-media" });
    expect(p.condition.id).toBe("media-playing");
    expect(wf.verifyCondition(p.condition,
      { video: { currentTime: 5, paused: false } },
      { video: { currentTime: 5, paused: false } }).verified).toBe(false);
    expect(wf.verifyCondition(p.condition,
      { video: { currentTime: 5, paused: false } },
      { video: { currentTime: 8, paused: false } }).verified).toBe(true);
  });
  it("gates: approval vs user-step", () => {
    expect(wf.classifyGate("email bhejo ali ko").gate).toBe("approval");
    expect(wf.classifyGate("delete karo file").gate).toBe("approval");
    expect(wf.classifyGate("password dalo").gate).toBe("user-step");
    expect(wf.classifyGate("captcha solve karo").gate).toBe("user-step");
  });
  it("max 3 tries, no blind click, stop honoured", async () => {
    let n = 0;
    const fail = (name: string) => ({ name, run: async () => { n++; return { ok: false }; } });
    const r = await wf.runStep("click", [fail("a"), fail("b"), fail("c"), fail("d")]);
    expect(n).toBe(3); expect(r.ok).toBe(false);
    const blind = await wf.runStep("click", [{ name: "blind", blind: true, run: async () => ({ ok: true }) }]);
    expect(blind.ok).toBe(false);
    const stopped = await wf.runStep("click", [fail("a")], { isStopped: () => true });
    expect(stopped.stopped).toBe(true);
  });
  it("submit dobara nahi, learned verified only", () => {
    expect(wf.maySubmitAgain(null, { text: "Message sent" }).allowed).toBe(false);
    const store: any = {};
    expect(wf.learn(store, "youtube.com", "skip", "click skip", false).saved).toBe(false);
    expect(wf.learn(store, "youtube.com", "skip", "click skip", true).saved).toBe(true);
    expect(wf.learn(store, "x.com", "password", "type password", true).saved).toBe(false);
    wf.forgetIfFailed(store, "youtube.com", "skip");
    expect(store["youtube.com::skip"]).toBeUndefined();
  });
  it("30 test tasks with conditions", () => {
    expect(wf.TEST_TASKS).toHaveLength(30);
    for (const t of wf.TEST_TASKS) expect(t.condition.length).toBeGreaterThan(5);
  });
  it("recovery capped at 8 distinct safe strategies, then asks", async () => {
    let n = 0;
    const r = await rec.recover({ request: "open thing", plan: { kind: "open-website" },
      firstResult: { ok: false, message: "not found" },
      attempt: async () => { n++; return { ok: false, message: "fail " + n }; },
      search: async () => ({ answer: "x".repeat(60) }), checkpointFile: null, checkpointMemory: {} });
    expect(n).toBeGreaterThan(3);
    expect(n).toBeLessThanOrEqual(8);
    expect(r.exhausted).toBe(true);
    expect(r.recovered).toBe(false);
  });
});
