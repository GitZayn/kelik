/**
 * Goal decomposition, hypothesis testing and plan adjustment.
 *
 * Zain, 2026-12-16: "Breaking vague, multi-step goals into concrete
 * sub-tasks, testing hypotheses, and adjusting plans when something
 * fails."
 *
 * Honest scope: this is structured planning, not human understanding.
 * A vague goal ("grow my business", "website bana do", "fix this")
 * becomes concrete sub-tasks. Every sub-task carries:
 *   - an action (what Kelik actually does),
 *   - a verify check (what must be OBSERVED on screen/in output
 *     before the step counts as done — never assumed),
 *   - a hypothesis (a prediction made BEFORE acting, the check that
 *     would confirm/refute it, and what to do if it is wrong).
 * When a step fails, adjustPlan() keeps every done step done
 * (checkpoint rule: never restart from step one), swaps the failed
 * step for a different strategy chosen by failure kind, and after
 * repeated failures escalates to asking the user instead of looping.
 *
 * Pure and deterministic: no model call, no I/O. Callers execute the
 * steps (browser, Studio, chat) and report outcomes back here.
 */
export type GoalDomain = "browser" | "website" | "business-app" | "research" | "fix" | "leads" | "content" | "general";
export type FailureKind = "not-found" | "network" | "login" | "permission" | "captcha" | "timeout" | "wrong-result" | "blocked" | "unknown";
export type SubTaskStatus = "pending" | "ready" | "done" | "failed" | "blocked" | "skipped";
export type HypothesisVerdict = "untested" | "confirmed" | "refuted" | "inconclusive";
export interface Hypothesis {
    /** Prediction made before acting, e.g. "A search box is visible". */
    prediction: string;
    /** Observable check that settles it. */
    check: string;
    /** What changes if the prediction is wrong. */
    ifWrong: string;
    verdict: HypothesisVerdict;
    /** What was actually observed when tested. */
    observed?: string;
}
export interface SubTask {
    id: string;
    title: string;
    /** Concrete action Kelik performs. */
    action: string;
    /** Observable proof required before this step is done. */
    verify: string;
    hypothesis: Hypothesis;
    dependsOn: string[];
    status: SubTaskStatus;
    attempts: number;
    /** True when a human must approve before this step runs. */
    needsApproval?: boolean;
    /** Strategy label; changes when the plan is adjusted. */
    strategy: string;
}
export interface GoalPlan {
    goal: string;
    domain: GoalDomain;
    /** 0 = fully concrete, 1 = very vague. */
    vagueness: number;
    /** Missing facts that would change the plan; ask, don't guess. */
    unknowns: string[];
    subTasks: SubTask[];
    /** How many times the plan has been adjusted after failure. */
    revisions: number;
    /** Set when Kelik must stop and ask the user. */
    escalate?: string;
}
export declare function isRomanUrduGoal(text: string): boolean;
/** Split a compound goal into clauses: "X and then Y, phir Z". */
export declare function splitClauses(goal: string): string[];
/**
 * Break a vague, multi-step goal into concrete sub-tasks, each with
 * an observable verify check and a testable hypothesis. Compound
 * goals ("open X and then Y") keep their clauses in order after the
 * domain steps, so nothing the user said is dropped.
 */
export declare function decomposeGoal(goal: string): GoalPlan;
/** Next sub-task that can run now, or null. */
export declare function nextSubTask(plan: GoalPlan): SubTask | null;
/**
 * Test a sub-task's hypothesis against what was actually observed.
 * `observed` is evidence, not a feeling: pass what the screen/output
 * showed. Verdict is stored on the plan so later steps (and the
 * user) can see which predictions held.
 */
export declare function testHypothesis(plan: GoalPlan, id: string, observed: string, verdict: Exclude<HypothesisVerdict, "untested">): GoalPlan;
/** Mark a sub-task done — only with observed proof, never assumed. */
export declare function completeSubTask(plan: GoalPlan, id: string, proof: string): GoalPlan;
export declare const MAX_STEP_ATTEMPTS = 3;
/**
 * Adjust the plan after a failure. Done steps stay done (never
 * restart from step one). The failed step is replaced by a
 * different strategy chosen by failure kind, its hypothesis is
 * marked refuted with the observed failure, and dependents wait.
 * After MAX_STEP_ATTEMPTS on one step, the plan escalates to the
 * user with the exact step and reason instead of looping.
 */
export declare function adjustPlan(plan: GoalPlan, id: string, kind: FailureKind, observed: string): GoalPlan;
export interface GoalProgress {
    total: number;
    done: number;
    failed: number;
    blocked: number;
    ready: number;
    pending: number;
    complete: boolean;
    hypotheses: {
        confirmed: number;
        refuted: number;
        untested: number;
    };
    next: string | null;
    escalate?: string;
}
export declare function goalProgress(plan: GoalPlan): GoalProgress;
/** Short human summary of the plan, English or Roman Urdu. */
export declare function describePlan(plan: GoalPlan): string;
