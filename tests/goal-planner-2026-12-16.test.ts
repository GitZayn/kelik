import { describe, expect, it } from "vitest";
import {
  adjustPlan, completeSubTask, decomposeGoal, describePlan,
  goalProgress, nextSubTask, splitClauses, testHypothesis,
} from "../src/agent/goal-planner.js";

describe("goal decomposition", () => {
  it("vague website goal becomes concrete steps with verify + hypothesis each", () => {
    const plan = decomposeGoal("mujhe ek achi website bana do");
    expect(plan.domain).toBe("website");
    expect(plan.vagueness).toBeGreaterThan(0.4);
    expect(plan.unknowns.length).toBeGreaterThan(0);
    expect(plan.subTasks.length).toBeGreaterThanOrEqual(4);
    for (const s of plan.subTasks) {
      expect(s.action.length).toBeGreaterThan(5);
      expect(s.verify.length).toBeGreaterThan(5);
      expect(s.hypothesis.prediction.length).toBeGreaterThan(5);
      expect(s.hypothesis.check.length).toBeGreaterThan(5);
      expect(s.hypothesis.ifWrong.length).toBeGreaterThan(5);
    }
    expect(plan.subTasks[0].status).toBe("ready");
    expect(plan.subTasks[1].dependsOn).toEqual(["s1"]);
  });

  it("compound goal keeps every clause, in order", () => {
    expect(splitClauses("open youtube and then play jhol, phir facebook kholo").length).toBe(3);
    const plan = decomposeGoal("open youtube and then play jhol song");
    expect(plan.subTasks.some((s) => /jhol/i.test(s.title))).toBe(true);
  });

  it("fix goal starts with reproduce, never guess-fix", () => {
    const plan = decomposeGoal("fix the broken search button");
    expect(plan.domain).toBe("fix");
    expect(plan.subTasks[0].title).toMatch(/reproduce/i);
  });

  it("approval steps are marked (post/send)", () => {
    const plan = decomposeGoal("write and post on facebook");
    expect(plan.subTasks.some((s) => s.needsApproval)).toBe(true);
  });
});

describe("hypothesis testing", () => {
  it("done requires observed proof; proof confirms the hypothesis", () => {
    const plan = decomposeGoal("open youtube and play a song");
    expect(() => completeSubTask(plan, "s1", "")).toThrow(/proof/);
    completeSubTask(plan, "s1", "YouTube home title on screen");
    expect(plan.subTasks[0].status).toBe("done");
    expect(plan.subTasks[0].hypothesis.verdict).toBe("confirmed");
    expect(nextSubTask(plan)?.id).toBe("s2");
  });

  it("a refuted hypothesis is recorded with what was observed", () => {
    const plan = decomposeGoal("research the best laptop");
    testHypothesis(plan, "s1", "No budget given", "refuted");
    expect(goalProgress(plan).hypotheses.refuted).toBe(1);
    expect(plan.subTasks[0].hypothesis.observed).toBe("No budget given");
  });
});

describe("plan adjustment on failure", () => {
  it("failed step gets a different strategy; done steps stay done", () => {
    const plan = decomposeGoal("open youtube and play jhol song");
    completeSubTask(plan, "s1", "YouTube loaded");
    adjustPlan(plan, "s2", "not-found", "No search box in snapshot");
    const s2 = plan.subTasks.find((s) => s.id === "s2")!;
    expect(plan.subTasks[0].status).toBe("done"); // never restart from step one
    expect(s2.strategy).toBe("search-and-scroll");
    expect(s2.status).toBe("ready");
    expect(s2.hypothesis.verdict).toBe("untested"); // new prediction to test
    expect(plan.revisions).toBe(1);
  });

  it("login failure pauses for secure card, permission asks once", () => {
    const plan = decomposeGoal("open gmail and check mail");
    adjustPlan(plan, "s1", "login", "Sign-in wall");
    expect(plan.subTasks[0].strategy).toBe("secure-card-pause");
    expect(plan.subTasks[0].action).toMatch(/never goes in chat/);
  });

  it("repeated failure escalates to the user instead of looping", () => {
    const plan = decomposeGoal("open youtube and play jhol song");
    adjustPlan(plan, "s1", "network", "timeout");
    adjustPlan(plan, "s1", "network", "timeout again");
    adjustPlan(plan, "s1", "network", "still down");
    expect(plan.subTasks[0].status).toBe("blocked");
    expect(plan.escalate).toMatch(/failed 3 times/);
    expect(goalProgress(plan).complete).toBe(false);
  });

  it("describePlan speaks Roman Urdu for Roman Urdu goals", () => {
    const plan = decomposeGoal("mujhe website bana do");
    expect(describePlan(plan)).toMatch(/Plan tayyar hai/);
  });
});
