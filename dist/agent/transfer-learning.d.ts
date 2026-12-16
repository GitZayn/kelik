export declare const TRANSFER_LIMITS: string[];
export type TransferDomain = "physics" | "software" | "business" | "design" | "website" | "marketing" | "finance" | "health" | "education" | "cooking" | "sport" | "biology" | "engineering" | "everyday" | "unknown";
export declare const TRANSFER_DOMAINS: TransferDomain[];
/** Domains where an analogy must never become direct advice. */
export declare const HIGH_STAKES_DOMAINS: TransferDomain[];
export type TransferPattern = "bottleneck" | "feedback-loop" | "compounding" | "caching-reuse" | "modularity" | "queue-backpressure" | "load-balancing" | "experimentation" | "inertia" | "entropy" | "leverage" | "redundancy" | "hierarchy" | "funnel" | "selection" | "progressive-overload" | "preparation" | "damping" | "resonance-timing" | "supply-demand" | "reversibility" | "isolation" | "pruning";
export interface TransferMappingHint {
    source: string;
    targetRole: string;
}
export interface TransferPrinciple {
    id: string;
    name: string;
    sourceDomain: TransferDomain;
    pattern: TransferPattern;
    /** The abstract structure, domain nouns stripped. */
    principle: string;
    /** How it looked where it was learned. */
    sourceExample: string;
    /** Problem-side words that signal this structure (EN + Roman Urdu). */
    cues: string[];
    mappingHints: TransferMappingHint[];
    /** Where this analogy stops being true. Always non-empty. */
    breaksWhen: string[];
    builtIn: boolean;
    at: number;
}
/**
 * Curated seed library. Labelled built-in knowledge — Kelik did
 * not "learn" these from experience and must not claim it did.
 * User-taught principles join the same store shape.
 */
export declare const BUILT_IN_TRANSFER_PRINCIPLES: TransferPrinciple[];
export interface TransferDomainGuess {
    domain: TransferDomain;
    confidence: number;
    matched: string[];
}
/** Word-boundary cue match: "karun" must not match sport cue "run". */
export declare function cueMatches(lowText: string, cue: string): boolean;
export declare function detectTransferDomain(text: string): TransferDomainGuess;
export interface TransferPatternHit {
    pattern: TransferPattern;
    cues: string[];
}
/** Which abstract structures does this problem show? Cue-based, inspectable. */
export declare function detectTransferPatterns(text: string, principles?: TransferPrinciple[]): TransferPatternHit[];
export interface TransferAbstraction {
    pattern: TransferPattern | null;
    abstractPrinciple: string;
    /** Domain nouns stripped — what remains is structure. */
    stripped: string[];
    honestNote: string;
}
/**
 * Abstract an observation from one field into a portable
 * structure. Deterministic: classify the pattern by cues, name
 * the domain words that were stripped, never invent a pattern
 * when no structure is recognised.
 */
export declare function abstractTransferPrinciple(observation: string, sourceDomain: TransferDomain): TransferAbstraction;
export interface TransferStore {
    consent: boolean;
    principles: TransferPrinciple[];
}
export declare const MAX_TRANSFER_PRINCIPLES = 200;
export declare const defaultTransferStore: () => TransferStore;
export declare function normalizeTransferStore(input: unknown): TransferStore;
/** Teach Kelik a principle from any field. Consent + approval, exactly like skills. */
export declare function learnTransferPrinciple(store: TransferStore, input: {
    name: string;
    sourceDomain: TransferDomain;
    observation: string;
    cues?: string[];
}, opts: {
    approved: boolean;
    at?: number;
}): {
    store: TransferStore;
    learned: boolean;
    reason?: string;
    principle?: TransferPrinciple;
};
export interface TransferSuggestion {
    principle: TransferPrinciple;
    targetDomain: TransferDomain;
    /** True only when source and target fields actually differ. */
    isTransfer: boolean;
    /** 0..1 structural match strength. Word-only matches stay low. */
    score: number;
    matchedCues: string[];
    why: string;
}
export declare function findTransferPrinciples(problem: string, opts?: {
    store?: TransferStore;
    targetDomain?: TransferDomain;
    limit?: number;
}): TransferSuggestion[];
export type TransferVerdict = "try" | "try-with-care" | "questions-only";
export interface TransferPlan {
    problem: string;
    suggestion: TransferSuggestion;
    mapping: {
        source: string;
        playsRoleOf: string;
    }[];
    adaptedSteps: string[];
    breaksWhere: string[];
    confidence: number;
    verdict: TransferVerdict;
    verify: string;
}
export declare function buildTransferPlan(problem: string, suggestion: TransferSuggestion): TransferPlan;
/** One-call: problem in, best cross-domain plan out (or honest none). */
export declare function transferForProblem(problem: string, opts?: {
    store?: TransferStore;
    targetDomain?: TransferDomain;
}): {
    plan: TransferPlan | null;
    alternatives: TransferSuggestion[];
    honestNote: string;
};
export declare function describeTransferPlan(plan: TransferPlan, lang?: "en" | "roman-urdu"): string;
export declare function isTransferLearningAsk(text: string): boolean;
/**
 * Local transfer reply for the chat route: principle, mapping,
 * adapted steps and where the analogy breaks — answered here,
 * never sent to the model brain to improvise (Zain PC: the
 * brain answered "I could not work out a safe next step").
 * Null when this is not a transfer/problem ask.
 */
export declare function transferReply(text: string, store?: TransferStore): string | null;
export declare const TRANSFER_LEARNING_GUIDANCE: string;
/** Guidance block for the brain goal; "" when transfer does not apply. */
export declare function transferGuidance(text: string, store?: TransferStore): string;
