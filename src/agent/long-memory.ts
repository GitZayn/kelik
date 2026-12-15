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
export interface LongMemoryItem { id: string; kind: "episodic" | "semantic" | "procedural" | "project" | "preference" | "fact"; text: string; at: number }
export interface LongMemoryState {
  consent: boolean;
  items: LongMemoryItem[];
  /** Days before an episodic memory expires. 0 = never expire. */
  retentionDays?: number;
}

export const DEFAULT_EPISODIC_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const KINDS = ["episodic", "semantic", "procedural", "project", "preference", "fact"] as const;

export const defaultLongMemory = (): LongMemoryState => ({
  consent: false,
  items: [],
  retentionDays: DEFAULT_EPISODIC_RETENTION_DAYS,
});

const normalizeRetentionDays = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_EPISODIC_RETENTION_DAYS;
  return Math.min(3650, Math.max(0, Math.floor(value)));
};

export function normalizeLongMemory(input: unknown): LongMemoryState {
  const s = (input ?? {}) as Record<string, any>;
  return {
    consent: s.consent === true,
    retentionDays: normalizeRetentionDays(s.retentionDays),
    items: Array.isArray(s.items)
      ? s.items
          .filter((i: any) => i && typeof i.text === "string" && i.text.trim())
          .slice(0, 500)
          .map((i: any) => ({
            id: typeof i.id === "string" ? i.id.slice(0, 64) : `mem-${Math.abs(hash(i.text))}`,
            kind: KINDS.includes(i.kind) ? i.kind : "fact",
            text: String(i.text).slice(0, 500),
            at: Number(i.at) || 0,
          }))
      : [],
  };
}
const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };

/** Remember only with consent on and explicit user approval. */
export function rememberLong(
  state: LongMemoryState,
  item: { kind: LongMemoryItem["kind"]; text: string },
  opts: { approved: boolean; at?: number },
): { state: LongMemoryState; saved: boolean; reason?: string } {
  if (!state.consent) return { state, saved: false, reason: "Long-term memory is off. Turn it on in Settings first." };
  if (!opts.approved) return { state, saved: false, reason: "Not saved — you didn't approve remembering this." };
  const text = item.text.trim().slice(0, 500);
  if (!text) return { state, saved: false, reason: "Nothing to remember." };
  if (state.items.some((i) => i.text.toLowerCase() === text.toLowerCase())) return { state, saved: false, reason: "Already remembered." };
  const next: LongMemoryState = {
    ...state,
    consent: true,
    retentionDays: normalizeRetentionDays(state.retentionDays),
    items: [...state.items, { id: `mem-${Math.abs(hash(text))}-${state.items.length}`, kind: item.kind, text, at: opts.at ?? 0 }],
  };
  return { state: next, saved: true };
}

/**
 * Edit one remembered item in place (same id). Text and/or kind may
 * change; empty text, an unknown id, an invalid kind, or a text
 * that duplicates another item are refused with a reason and the
 * state is returned unchanged. `at` refreshes the timestamp when
 * supplied (the Settings edit path does), which also restarts the
 * episodic retention clock for that item.
 */
export function editLongMemoryItem(
  state: LongMemoryState,
  id: string,
  patch: { text?: string; kind?: LongMemoryItem["kind"] },
  opts: { at?: number } = {},
): { state: LongMemoryState; edited: boolean; reason?: string } {
  const existing = state.items.find((i) => i.id === id);
  if (!existing) return { state, edited: false, reason: "That memory no longer exists." };
  const text = patch.text === undefined ? existing.text : patch.text.trim().slice(0, 500);
  if (!text) return { state, edited: false, reason: "A memory cannot be empty — delete it instead." };
  const kind = patch.kind === undefined ? existing.kind : patch.kind;
  if (!KINDS.includes(kind)) return { state, edited: false, reason: "That memory kind is not valid." };
  if (state.items.some((i) => i.id !== id && i.text.toLowerCase() === text.toLowerCase())) {
    return { state, edited: false, reason: "Another memory already says that." };
  }
  const items = state.items.map((i) =>
    i.id === id ? { ...i, text, kind, at: opts.at ?? i.at } : i,
  );
  return {
    state: { ...state, retentionDays: normalizeRetentionDays(state.retentionDays), items },
    edited: true,
  };
}

/** True when an episodic item is past its retention window. */
export function isExpiredLongMemoryItem(
  item: LongMemoryItem,
  now: number = Date.now(),
  retentionDays: number = DEFAULT_EPISODIC_RETENTION_DAYS,
): boolean {
  if (item.kind !== "episodic") return false;
  const days = normalizeRetentionDays(retentionDays);
  if (days === 0) return false; // keep forever
  if (!item.at || item.at <= 0) return false; // unknown age: never silently drop
  return now - item.at > days * DAY_MS;
}

/**
 * Remove expired episodic memories. `retentionDays` overrides the
 * state's configured value for this call. Returns the new state
 * plus exactly what was removed, so callers can report it.
 */
export function pruneLongMemory(
  state: LongMemoryState,
  opts: { now?: number; retentionDays?: number } = {},
): { state: LongMemoryState; removed: LongMemoryItem[] } {
  const now = opts.now ?? Date.now();
  const retentionDays = normalizeRetentionDays(opts.retentionDays ?? state.retentionDays);
  const removed = state.items.filter((i) => isExpiredLongMemoryItem(i, now, retentionDays));
  if (!removed.length) {
    return { state: { ...state, retentionDays }, removed: [] };
  }
  const removedIds = new Set(removed.map((i) => i.id));
  return {
    state: { ...state, retentionDays, items: state.items.filter((i) => !removedIds.has(i.id)) },
    removed,
  };
}

/** Alias naming the expiry behaviour explicitly. */
export const pruneExpiredLongMemory = pruneLongMemory;

/** Set the episodic retention window (days; 0 = keep forever). */
export const setLongMemoryRetention = (state: LongMemoryState, retentionDays: number): LongMemoryState =>
  ({ ...state, retentionDays: normalizeRetentionDays(retentionDays) });

export const forgetLong = (state: LongMemoryState, id: string): LongMemoryState =>
  ({ ...state, retentionDays: normalizeRetentionDays(state.retentionDays), items: state.items.filter((i) => i.id !== id) });

export const clearLongMemory = (state: LongMemoryState): LongMemoryState =>
  ({ ...state, retentionDays: normalizeRetentionDays(state.retentionDays), items: [] });

/** Turning consent off keeps items viewable/deletable but stops saving and use. */
export const setLongMemoryConsent = (state: LongMemoryState, consent: boolean): LongMemoryState =>
  ({ ...state, consent, retentionDays: normalizeRetentionDays(state.retentionDays) });

/**
 * Context pack for replies — empty unless consent is on, and
 * expired episodic items are never included (even before a prune
 * has physically removed them).
 */
export function longMemoryContext(state: LongMemoryState, now: number = Date.now()): string {
  if (!state.consent || !state.items.length) return "";
  const retentionDays = normalizeRetentionDays(state.retentionDays);
  return state.items
    .filter((i) => !isExpiredLongMemoryItem(i, now, retentionDays))
    .map((i) => `- (${i.kind}) ${i.text}`)
    .join("\n");
}

/** Four memory categories, kept separate from the knowledge base:
 * episodic = what happened, semantic = facts/preferences,
 * procedural = how the user likes things done, project = project state. */
export const MEMORY_CATEGORIES = ["episodic","semantic","procedural","project"] as const;
export const memoryByCategory = (state: LongMemoryState, kind: LongMemoryItem["kind"]) => state.items.filter(i=>i.kind===kind);
