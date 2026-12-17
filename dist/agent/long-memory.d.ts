/**
 * Kelik long-term memory: user-approved preferences and projects,
 * stored only on the user's PC. Consent is OFF by default; nothing
 * is remembered unless the user turns it on AND approves each item.
 * The user can view, edit and delete everything at any time.
 *
 * Memory is stored and retrieved separately from the knowledge
 * base (knowledge.ts); the two are combined only in the explicit
 * context builder in knowledge-routing.ts.
 *
 * Retention: episodic memories ("what happened") expire after a
 * configurable number of days (default 90; 0 = keep forever).
 * Semantic / procedural / project / preference / fact memories do
 * not expire. Expired episodic items are excluded from the context
 * pack and removed by pruneLongMemory.
 */
export interface LongMemoryItem {
    id: string;
    kind: "episodic" | "semantic" | "procedural" | "project" | "preference" | "fact";
    text: string;
    at: number; /** Stable slot (name/business/preference:...) — a correction replaces the old value. */
    key?: string;
}
export interface LongMemoryState {
    consent: boolean;
    items: LongMemoryItem[];
    /** Days before an episodic memory expires. 0 = never expire. */
    retentionDays?: number;
}
export declare const DEFAULT_EPISODIC_RETENTION_DAYS = 90;
export declare const defaultLongMemory: () => LongMemoryState;
export declare function normalizeLongMemory(input: unknown): LongMemoryState;
/** Remember only with consent on and explicit user approval. */
export declare function rememberLong(state: LongMemoryState, item: {
    kind: LongMemoryItem["kind"];
    text: string;
}, opts: {
    approved: boolean;
    at?: number;
}): {
    state: LongMemoryState;
    saved: boolean;
    reason?: string;
};
/**
 * Edit one remembered item in place (same id). Text and/or kind may
 * change; empty text, an unknown id, an invalid kind, or a text
 * that duplicates another item are refused with a reason and the
 * state is returned unchanged. `at` refreshes the timestamp when
 * supplied (the Settings edit path does), which also restarts the
 * episodic retention clock for that item.
 */
export declare function editLongMemoryItem(state: LongMemoryState, id: string, patch: {
    text?: string;
    kind?: LongMemoryItem["kind"];
}, opts?: {
    at?: number;
}): {
    state: LongMemoryState;
    edited: boolean;
    reason?: string;
};
/** True when an episodic item is past its retention window. */
export declare function isExpiredLongMemoryItem(item: LongMemoryItem, now?: number, retentionDays?: number): boolean;
/**
 * Remove expired episodic memories. `retentionDays` overrides the
 * state's configured value for this call. Returns the new state
 * plus exactly what was removed, so callers can report it.
 */
export declare function pruneLongMemory(state: LongMemoryState, opts?: {
    now?: number;
    retentionDays?: number;
}): {
    state: LongMemoryState;
    removed: LongMemoryItem[];
};
/** Alias naming the expiry behaviour explicitly. */
export declare const pruneExpiredLongMemory: typeof pruneLongMemory;
/** Set the episodic retention window (days; 0 = keep forever). */
export declare const setLongMemoryRetention: (state: LongMemoryState, retentionDays: number) => LongMemoryState;
export declare const forgetLong: (state: LongMemoryState, id: string) => LongMemoryState;
export declare const clearLongMemory: (state: LongMemoryState) => LongMemoryState;
/** Turning consent off keeps items viewable/deletable but stops saving and use. */
export declare const setLongMemoryConsent: (state: LongMemoryState, consent: boolean) => LongMemoryState;
/**
 * Context pack for replies — empty unless consent is on, and
 * expired episodic items are never included (even before a prune
 * has physically removed them).
 */
export declare function longMemoryContext(state: LongMemoryState, now?: number): string;
/** Four memory categories, kept separate from the knowledge base:
 * episodic = what happened, semantic = facts/preferences,
 * procedural = how the user likes things done, project = project state. */
export declare const MEMORY_CATEGORIES: readonly ["episodic", "semantic", "procedural", "project"];
export declare const memoryByCategory: (state: LongMemoryState, kind: LongMemoryItem["kind"]) => LongMemoryItem[];
/** Secrets are never remembered, even if the user asks. */
export declare function isSecretLike(text: string): boolean;
export interface DurableFact {
    key: string;
    kind: LongMemoryItem["kind"];
    text: string;
    value: string;
}
/**
 * Durable facts the user states about themselves: name, business,
 * preferences, decisions. Deterministic patterns (English + Roman
 * Urdu); questions and secrets never extract. Stating one of these
 * to Kelik is the approval to keep it on this PC (see
 * applyDurableFacts) — it is shown in Settings and deletable.
 */
export declare function extractDurableFacts(raw: string): DurableFact[];
/**
 * Save stated durable facts locally. A correction (same key, new
 * value) replaces the old item instead of piling up. Stating the
 * fact turns long-memory consent on for these items; the caller
 * tells the user and Settings can view/edit/delete everything.
 */
export declare function applyDurableFacts(state: LongMemoryState, raw: string, at?: number): {
    state: LongMemoryState;
    facts: DurableFact[];
    changed: boolean;
};
/** Deterministic recall/forget replies from long memory, or null. */
export declare function recallDurableMemory(state: LongMemoryState, raw: string): {
    reply: string;
    nextState?: LongMemoryState;
} | null;
