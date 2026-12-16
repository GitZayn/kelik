/**
 * Adaptive capabilities for Kelik (Zain, 2026-12-16):
 * continual & few-shot learning, persistent long-term memory
 * recall, metacognition, native multimodality routing, autonomous
 * tool-use planning, and social/emotional comprehension.
 *
 * Honest limits (never claim more than this):
 * - Few-shot here means learning a named skill from a handful of
 *   user-approved examples stored on the user's own PC, recalled by
 *   similarity. It is NOT retraining a neural network live, and it
 *   does not make Kelik generally smarter — only better at that
 *   taught skill. A forgetting guard rejects an update that breaks
 *   previously taught skills (rehearsal probes), so new learning
 *   does not silently wipe old learning.
 * - Long-term memory already exists (long-memory.ts, consent OFF by
 *   default, per-item approval). This module adds relevance-ranked
 *   recall + consolidation on top; it never bypasses consent.
 * - Metacognition is explicit confidence accounting (sources,
 *   memory hits, contradictions, staleness) that chooses between
 *   answering, caveating, searching, using a tool or asking the
 *   user. It is not self-awareness.
 * - Multimodality is routed, not a unified world model: text,
 *   voice in/out, image in (needs a vision-capable brain), image
 *   out and code are real; video understanding/generation and
 *   spatial/3D are NOT supported and are refused honestly with the
 *   nearest real alternative (screenshot frames / still image).
 * - Agency is planned tool use inside Kelik + Chrome/Kelik Browser
 *   with permission gates and a verify step. No robotics, no
 *   installed-PC-app control in this version, risky actions
 *   (send/pay/delete/post/buy) always need approval.
 * - Social/emotional reading builds on emotion.ts (mood) and adds
 *   intent + unspoken constraints (hurry, budget, privacy, "don't
 *   ask", short reply). It reads words, not minds; when unsure it
 *   says so instead of guessing a feeling.
 */
import { type Mood } from "./emotion.js";
import { type LongMemoryItem, type LongMemoryState } from "./long-memory.js";
export declare const CAPABILITY_LIMITS: string[];
export declare function capabilityTokens(text: string): string[];
/** 0..1 similarity: Jaccard blended with containment of the smaller set. */
export declare function textSimilarity(a: string, b: string): number;
export interface SkillExample {
    input: string;
    output: string;
    at: number;
}
export interface LearnedSkill {
    name: string;
    examples: SkillExample[];
    version: number;
    updatedAt: number;
}
export interface SkillStore {
    consent: boolean;
    skills: LearnedSkill[];
}
export declare const MAX_SKILLS = 100;
export declare const MAX_EXAMPLES_PER_SKILL = 50;
export declare const defaultSkillStore: () => SkillStore;
export declare function normalizeSkillStore(input: unknown): SkillStore;
/**
 * Learn (or extend) a skill from a handful of examples. Consent +
 * explicit approval required, exactly like long-term memory.
 * Examples merge and dedupe; older examples are kept (continual),
 * capped per skill with the newest retained.
 */
export declare function learnSkill(store: SkillStore, name: string, examples: {
    input: string;
    output: string;
}[], opts: {
    approved: boolean;
    at?: number;
}): {
    store: SkillStore;
    learned: boolean;
    reason?: string;
    exampleCount?: number;
};
export interface SkillRecall {
    skill: string;
    example: SkillExample;
    score: number;
}
/** Best taught example for a new input, or null below threshold. */
export declare function recallSkill(store: SkillStore, query: string, threshold?: number): SkillRecall | null;
export interface SkillProbe {
    query: string;
    expectSkill: string;
}
export interface ForgettingReport {
    accept: boolean;
    before: number;
    after: number;
    regressions: SkillProbe[];
}
/**
 * Anti-forgetting guard: rehearsal probes for previously taught
 * skills must still recall correctly after an update. Any probe
 * that passed before and fails after rejects the update.
 */
export declare function forgettingGuard(before: SkillStore, after: SkillStore, probes: SkillProbe[]): ForgettingReport;
/** Learn with the forgetting guard: a breaking update is refused whole. */
export declare function learnSkillSafely(store: SkillStore, name: string, examples: {
    input: string;
    output: string;
}[], probes: SkillProbe[], opts: {
    approved: boolean;
    at?: number;
}): {
    store: SkillStore;
    learned: boolean;
    reason?: string;
    guard?: ForgettingReport;
};
export declare const forgetSkill: (store: SkillStore, name: string) => SkillStore;
export interface MemoryRecall {
    item: LongMemoryItem;
    score: number;
}
/**
 * Recall the memories relevant to this message (not the whole
 * store), ranked by wording overlap with a small recency boost.
 * Consent off or expired episodic items are never returned.
 */
export declare function recallLongMemory(state: LongMemoryState, query: string, opts?: {
    limit?: number;
    now?: number;
}): MemoryRecall[];
/** Merge near-duplicate memories, keeping the longer/newer wording. */
export declare function consolidateLongMemory(state: LongMemoryState): {
    state: LongMemoryState;
    removed: LongMemoryItem[];
};
export type KnowledgeLevel = "known" | "likely" | "uncertain" | "unknown";
export type KnowledgeAction = "answer" | "answer-with-caveat" | "search" | "use-tool" | "ask-user";
export interface KnowledgeAssessment {
    level: KnowledgeLevel;
    confidence: number;
    action: KnowledgeAction;
    gaps: string[];
    guidance: string;
}
export declare function assessKnowledge(input: {
    topic: string;
    /** Independent sources that agree. */
    agreeingSources?: number;
    /** Sources/memory that disagree with each other. */
    contradictions?: number;
    /** Relevant long-term memory hits. */
    memoryHits?: number;
    /** A tool can check this directly (browser, file, calculator…). */
    checkableByTool?: boolean;
    /** Only the user can know this (their preference, password, plan). */
    onlyUserKnows?: boolean;
    /** Age of the newest evidence, in days. */
    evidenceAgeDays?: number;
    /** Facts that change fast (prices, news, versions, scores). */
    fastChanging?: boolean;
}): KnowledgeAssessment;
export interface MistakeNote {
    what: string;
    cause: string;
    lesson: string;
    at: number;
}
export declare const MAX_MISTAKES = 200;
/** Record a mistake + its lesson so the same failure is not repeated. */
export declare function recordMistake(log: MistakeNote[], note: Omit<MistakeNote, "at">, at?: number): MistakeNote[];
/** The lesson most relevant to a new situation, if one was learned. */
export declare function lessonFor(log: MistakeNote[], situation: string, threshold?: number): MistakeNote | null;
export type Modality = "text" | "voice" | "image" | "code" | "video" | "spatial";
export interface ModalitySupport {
    input: boolean;
    output: boolean;
    note: string;
}
export declare const MODALITY_SUPPORT: Record<Modality, ModalitySupport>;
export interface ModalityRoute {
    plan: string[];
    unsupported: Modality[];
    honestMessage: string;
}
export declare function routeModalities(parts: {
    kind: Modality;
    direction: "input" | "output";
}[]): ModalityRoute;
export interface ToolSpec {
    name: string;
    description: string;
    keywords?: string[];
    risky?: boolean;
}
export interface ToolStep {
    tool: string;
    purpose: string;
    needsApproval: boolean;
    verify: string;
}
export interface ToolPlan {
    steps: ToolStep[];
    gap: string | null;
    guidance: string;
}
/**
 * Plan end-to-end tool use for a goal: match tools by wording,
 * gate risky steps behind approval, and always end with a verify
 * step. No matching tool = an honest gap, never a fake plan.
 * Scope: Kelik + Chrome/Kelik Browser tools only — no robotics,
 * no installed-app control in this version.
 */
export declare function planToolUse(goal: string, tools: ToolSpec[], opts?: {
    maxSteps?: number;
}): ToolPlan;
export type SocialIntent = "request" | "venting" | "complaint" | "joke" | "thanks" | "urgent" | "decision-help" | "chat";
export interface SocialCues {
    intent: SocialIntent;
    mood: Mood;
    constraints: {
        hurry: boolean;
        budget: boolean;
        privacy: boolean;
        noQuestions: boolean;
        shortReply: boolean;
        formal: boolean;
    };
    guidance: string;
}
/** Read intent + unspoken constraints from the user's words (EN + Roman Urdu). */
export declare function readSocialCues(text: string): SocialCues;
/**
 * Guidance pack for the brain: social cues + metacognition when the
 * user signals uncertainty. Empty when nothing special applies, so
 * ordinary commands are unchanged.
 */
export declare function adaptiveGuidance(text: string): string;
