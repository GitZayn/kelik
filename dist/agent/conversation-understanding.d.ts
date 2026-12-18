/**
 * Conversational understanding (Zain 2026-12-18: "jese tum aise
 * meri normal baton sy samjhty ho main chahta hun Kelik bhi
 * samjhy"). Kelik must read a normal message the way a person
 * does — what the user MEANS, not only the words:
 *
 * - an example is an example ("CapCut ka nam samjhanay k leay
 *   diya", "suppose kaho...") — never literalised into a task
 *   about that named thing;
 * - a correction replaces the earlier reading ("nahi mera
 *   matlab...", "wo nahi, ye wala");
 * - teasing/jokes ("belt treatment", "saza milegi", "ummah")
 *   get a warm laugh back, never an action or a lecture;
 * - venting/disappointment ("kuch nhi kar pata", broken-heart
 *   emoji) gets empathy + owning the gap, not a status report;
 * - terse follow-ups ("or?", "kese?", "kitny?", "phir?") are
 *   expanded from the thread topic instead of answered blank;
 * - pronouns (usko/esko/wo/ye/it/that) resolve to the thing
 *   last talked about in THIS thread;
 * - Roman Urdu slang/spelling variants (sy/se, nhi/nahi,
 *   mtlb, sb, tm, esko, karna/kro) normalise before matching;
 * - when two readings are genuinely plausible, ONE short
 *   clarifying question naming the options — never a guessed
 *   action, never a menu.
 *
 * Deterministic and offline; a configured brain also receives
 * this reading as guidance so its reply matches the meaning.
 */
import type { ChatTurn } from "./chat-history.js";
import { type Mood } from "./emotion.js";
export type SpeechAct = "example" | "correction" | "teasing" | "venting" | "approval" | "follow-up" | "question" | "command" | "statement";
export interface UnderstoodMessage {
    act: SpeechAct;
    /** "ur" Roman Urdu / Urdu script, "en" English, "mix" both. */
    language: "ur" | "en" | "mix";
    mood: Mood;
    /** Slang-normalised text used for matching (original kept). */
    normalized: string;
    /** Thread thing a pronoun/ellipsis points at, when found. */
    referent: string | null;
    /** Message expanded with thread context (ellipsis resolved). */
    resolvedText: string;
    /** 0..1 — low confidence on an action means ask, not guess. */
    confidence: number;
    /** One short clarifying question when genuinely ambiguous. */
    clarify: string | null;
    /** Guidance block for a configured brain. */
    guidance: string;
}
export declare function normalizeSlang(text: string): string;
export declare function messageLanguage(text: string): "ur" | "en" | "mix";
/** Things named in the thread a pronoun could point at. */
export declare function threadEntities(turns: ChatTurn[] | undefined): string[];
export declare function understandMessage(text: string, turns?: ChatTurn[]): UnderstoodMessage;
/** Brain guidance block (server injects like transferGuidance). */
export declare function conversationUnderstandingGuidance(text: string, turns?: ChatTurn[]): string;
/**
 * Warm deterministic reply for the non-action acts, in the
 * user's language mix, thread-aware. Returns null when the
 * message is a real question/command for the normal routes.
 */
export declare function understoodReply(text: string, turns?: ChatTurn[]): string | null;
