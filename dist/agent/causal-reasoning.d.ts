/**
 * Causal logic + common-sense reasoning for Kelik.
 *
 * This is deliberately not "pattern matching with a confident
 * voice". It is a small explicit reasoning layer used before an
 * answer or action is trusted:
 *
 *   observed facts -> possible causes -> mechanism -> counterfactual
 *   -> confounders/alternatives -> observable check -> conclusion
 *
 * Correlation and sequence are evidence to investigate, never proof
 * of causation by themselves. The deterministic parts below handle
 * causal chains, basic valid/invalid logic, evidence assessment and
 * everyday physical/social constraints locally; the guidance text is
 * also given to a configured model brain so open-ended work uses the
 * same checks instead of guessing from surface similarity.
 */
export type CausalVerdict = "supported" | "plausible" | "insufficient" | "unsupported" | "contradicted";
export interface CausalEvidence {
    /** Cause happened before the effect. False is decisive against it. */
    temporalOrder?: boolean;
    /** How the cause could produce the effect, in plain words. */
    mechanism?: string;
    /** What would be expected if the cause were removed/changed. */
    counterfactual?: string;
    /** The cause was deliberately changed and the effect followed. */
    intervention?: boolean;
    /** The relationship was seen repeatedly, not once. */
    repeated?: boolean;
    /** Third factors that could produce both cause and effect. */
    confounders?: string[];
    /** Other explanations that also fit the observations. */
    alternatives?: string[];
    /** Observations that point against the claim. */
    contradictory?: string[];
    /** The only evidence is that the two things move together. */
    correlationOnly?: boolean;
}
export interface CausalAssessment {
    cause: string;
    effect: string;
    verdict: CausalVerdict;
    /** Transparent evidence strength, 0..1. Not a calibrated probability. */
    strength: number;
    reasons: string[];
    missing: string[];
    nextCheck: string;
}
/**
 * Assess one "X causes Y" claim from explicit evidence.
 *
 * The score is intentionally inspectable: temporal order, mechanism,
 * counterfactual/intervention and repetition add strength; named
 * confounders, alternatives and contradictory observations subtract
 * it. A claim supported only by correlation can never rise above
 * "insufficient" here.
 */
export declare function assessCausalClaim(causeIn: string, effectIn: string, evidence?: CausalEvidence): CausalAssessment;
export declare function formatCausalAssessment(a: CausalAssessment): string;
export interface CausalEdge {
    from: string;
    to: string;
    mechanism?: string;
}
/** Shortest directed causal path, cycle-safe. Null means no path. */
export declare function causalPath(edges: CausalEdge[], fromIn: string, toIn: string): string[] | null;
/**
 * Parse a small stated causal chain:
 * "Rain causes wet roads. Wet roads cause slippery driving.
 *  Does rain cause slippery driving?"
 * The answer is indirect causation, with the path shown.
 */
export declare function inferCausalChain(textIn: string): string | null;
export interface LogicAssessment {
    valid: boolean;
    conclusion: string;
    explanation: string;
}
/**
 * Basic deductive logic: valid forms are separated from the two
 * classic look-alikes (affirming the consequent and denying the
 * antecedent), plus simple class/syllogism reasoning.
 */
export declare function evaluateLogicArgument(textIn: string): LogicAssessment | null;
/**
 * Everyday common-sense constraints. Each answer names the mechanism
 * and the condition that could change it, instead of a flat yes/no.
 */
export declare function commonSenseScenario(textIn: string): string | null;
/** True when the user is asking for causal/logic reasoning itself. */
export declare function isCausalReasoningQuestion(textIn: string): boolean;
/**
 * Deterministic local answer for reasoning questions Kelik can settle
 * from stated premises or everyday constraints. Returns null for
 * open factual questions, which still go to sources/model reasoning
 * under CAUSAL_REASONING_GUIDANCE instead of a guessed local answer.
 */
export declare function causalReasoningReply(textIn: string): string | null;
export interface CausalActionCheck {
    ready: boolean;
    action: string;
    expectedEffect: string;
    checks: string[];
    blockers: string[];
    verify: string;
}
/**
 * Before Kelik acts, the action must have a causal story: what will
 * change, what must already be true, what could go wrong, and what
 * observable result will prove the effect happened. Missing expected
 * effect or verification means "not ready", never claim done.
 */
export declare function assessCausalAction(input: {
    action: string;
    expectedEffect?: string;
    preconditions?: string[];
    risks?: string[];
    verification?: string;
}): CausalActionCheck;
/**
 * Guidance given to a configured model brain (and reasoning goals),
 * so open-ended answers/actions use cause-and-effect checks rather
 * than statistical surface matching alone.
 */
export declare const CAUSAL_REASONING_GUIDANCE: string;
