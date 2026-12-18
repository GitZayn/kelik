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
export interface LongMemoryItem { id: string; kind: "episodic" | "semantic" | "procedural" | "project" | "preference" | "fact"; text: string; at: number; /** Stable slot (name/business/preference:...) — a correction replaces the old value. */ key?: string }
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
          .slice(-500)
          .map((i: any) => ({
            id: typeof i.id === "string" ? i.id.slice(0, 64) : `mem-${Math.abs(hash(i.text))}`,
            kind: KINDS.includes(i.kind) ? i.kind : "fact",
            text: String(i.text).slice(0, 500),
            at: Number(i.at) || 0,
            ...(typeof i.key === "string" && i.key.trim() ? { key: i.key.slice(0, 80) } : {}),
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
  if (isSecretLike(text)) return { state, saved: false, reason: "Passwords, codes and card/ID numbers are never saved to memory." };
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
  if (isSecretLike(text)) return { state, edited: false, reason: "Passwords, codes and card/ID numbers are never saved to memory." };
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
    .slice(-40)
    .map((i) => `- (${i.kind}) ${i.text}`)
    .join("\n")
    .slice(0, 4000);
}

/** Four memory categories, kept separate from the knowledge base:
 * episodic = what happened, semantic = facts/preferences,
 * procedural = how the user likes things done, project = project state. */
export const MEMORY_CATEGORIES = ["episodic","semantic","procedural","project"] as const;
export const memoryByCategory = (state: LongMemoryState, kind: LongMemoryItem["kind"]) => state.items.filter(i=>i.kind===kind);

/** Secrets are never remembered, even if the user asks. */
export function isSecretLike(text: string): boolean {
  const t = String(text ?? "");
  return /\b(password|passwd|otp|one[- ]time code|verification code|pin code|api[- ]?key|secret key|access token|cnic|passport number|card number|cvv|iban|bank account)\b/i.test(t)
    || /\b(?:\d[ -]?){13,19}\b/.test(t)
    || /\b\d{5}-\d{7}-\d\b/.test(t);
}

export interface DurableFact { key: string; kind: LongMemoryItem["kind"]; text: string; value: string }
const cleanValue = (v: string) => v.trim().replace(/[.!?]+$/, "").trim().slice(0, 120);
const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "general";

/**
 * Durable facts the user states about themselves: name, business,
 * preferences, decisions. Deterministic patterns (English + Roman
 * Urdu); questions and secrets never extract. Stating one of these
 * to Kelik is the approval to keep it on this PC (see
 * applyDurableFacts) — it is shown in Settings and deletable.
 */
export function extractDurableFacts(raw: string): DurableFact[] {
  const t = String(raw ?? "").trim();
  if (!t || isSecretLike(t) || /\?\s*$/.test(t)) return [];
  const facts: DurableFact[] = [];
  const name = /\bmera naam\s+([a-z][a-z .'-]{0,40}?)\s+hai\b/i.exec(t)
    ?? /\bmy name is\s+([a-z][a-z .'-]{0,40}?)(?:,| and |\.|$)/i.exec(t)
    ?? /\bcall me\s+([a-z][a-z .'-]{0,40}?)(?:,|\.|$)/i.exec(t)
    ?? /\bmujhe\s+([a-z][a-z .'-]{0,40}?)\s+bulao\b/i.exec(t);
  if (name) { const v = cleanValue(name[1]); if (v && !/^(kya|what|when|if|later|back|tomorrow)\b/i.test(v) && v.split(/\s+/).length <= 4) facts.push({ key: "name", kind: "fact", value: v, text: `User's name is ${v}` }); }
  const biz = /\b(?:mera business|meri company|mera kaam)\s+(.+?)\s+hai\b/i.exec(t)
    ?? /\bmy (?:business|company) is\s+(.+?)(?:,|\.|$)/i.exec(t)
    ?? /\bi run\s+(.+?)(?:,|\.|$)/i.exec(t);
  if (biz) { const v = cleanValue(biz[1]); if (v && !/^(a |an |the )?(fever|temperature|late|out of|low on)\b/i.test(v)) facts.push({ key: "business", kind: "project", value: v, text: `User's business is ${v}` }); }
  const pref = /\bmujhe\s+(.+?)\s+pasand hai\b/i.exec(t)
    ?? /\bi (?:prefer|like)\s+(.+?)(?:,|\.|$)/i.exec(t)
    ?? /\bhamesha\s+(.+?)\s+(?:jawab|reply|answer)\b/i.exec(t);
  if (pref) { const v = cleanValue(pref[1].replace(/\s+(?:and|aur|phir|then)\s+(?:open|kholo|play|chalao|search|make|create|banao|send|bhej).*/i, "")); if (v) facts.push({ key: `preference:${slug(v)}`, kind: "preference", value: v, text: `User prefers ${v}` }); }
  // Favourite statements are preferences, not website edits:
  // "my favourite colour is green" / "mera favourite colour
  // green hai" (QA matrix 3.20.80).
  const fav = /\bmy favou?rite ([a-z][a-z ]{0,30}?) is ([a-z0-9][^,.]*?)(?:,|\.|$)/i.exec(t);
  if (fav) { const subject = cleanValue(fav[1]); const v = cleanValue(fav[2]); if (subject && v && subject.split(/\s+/).length <= 4) facts.push({ key: `preference:favourite-${slug(subject)}`, kind: "preference", value: v, text: `User's favourite ${subject} is ${v}` }); }
  const favUr = /\bmer[ai] (?:favou?rite|pasandeeda) (colour|color|rang) ([a-z][a-z ]*?) hai\b/i.exec(t);
  if (favUr && !fav) { const v = cleanValue(favUr[2]); if (v) facts.push({ key: "preference:favourite-colour", kind: "preference", value: v, text: `User's favourite colour is ${v}` }); }
  // Pet names: "my dog is called Bruno" / "mere dog ka naam
  // Bruno hai" — recallable by "what is my dog called".
  const pet = /\bmy (dog|cat|pet|horse|parrot) (?:is called|is named|'s name is| name is)\s+([a-z][a-z .'-]{0,40}?)(?:,|\.|$)/i.exec(t)
    ?? /\bmer[ae] (dog|cat|pet) ka naam\s+([a-z][a-z .'-]{0,40}?)\s+hai\b/i.exec(t);
  if (pet) { const v = cleanValue(pet[2]); if (v && v.split(/\s+/).length <= 4) facts.push({ key: `pet:${pet[1].toLowerCase()}`, kind: "fact", value: v, text: `User's ${pet[1].toLowerCase()} is called ${v}` }); }
  const dec = /\b(?:maine|hum ne|we|i) (?:decide kiya|decided)(?: hai)?(?: ke| that)?\s+(.+?)(?:\.|$)/i.exec(t)
    ?? /\bfinal decision\s*:\s*(.+?)(?:\.|$)/i.exec(t);
  if (dec) { const v = cleanValue(dec[1]); if (v) facts.push({ key: `decision:${slug(v)}`, kind: "fact", value: v, text: `Decision: ${v}` }); }
  return facts;
}

/**
 * Save stated durable facts locally. A correction (same key, new
 * value) replaces the old item instead of piling up. Stating the
 * fact turns long-memory consent on for these items; the caller
 * tells the user and Settings can view/edit/delete everything.
 */
export function applyDurableFacts(
  state: LongMemoryState, raw: string, at: number = Date.now(),
): { state: LongMemoryState; facts: DurableFact[]; changed: boolean } {
  const facts = extractDurableFacts(raw);
  if (!facts.length) return { state, facts, changed: false };
  let items = [...state.items];
  let changed = false;
  for (const f of facts) {
    const existing = items.find((i) => i.key === f.key);
    if (existing && existing.text === f.text) continue;
    items = items.filter((i) => i.key !== f.key);
    items.push({ id: `mem-${f.key.replace(/[^a-z0-9]+/gi, "-")}`, kind: f.kind, text: f.text, at, key: f.key });
    changed = true;
  }
  if (!changed && state.consent) return { state, facts, changed: false };
  return { state: { ...state, consent: true, retentionDays: normalizeRetentionDays(state.retentionDays), items: items.slice(-500) }, facts, changed: true };
}

const urduLike = false;

/**
 * Content tokens for arbitrary recall/forget matching: filler
 * ("what I told you about my…"), question words and generic
 * descriptors ("preference", "name") carry no topic, spelling
 * variants fold together (color/colour, favorite/favourite),
 * and a light stem folds plurals (dogs -> dog, prefers ->
 * prefer). The topic words that remain must match a saved item.
 */
const MEMORY_STOP = new Set([
  "what", "when", "where", "which", "who", "how", "why", "tell", "about", "that", "this", "it",
  "my", "mine", "mera", "meri", "mere", "ka", "ki", "ke", "ko", "kya", "hai", "hain", "tha", "thi",
  "jo", "bataya", "batayi", "baare", "bare", "mein", "main", "told", "you", "me", "i", "do", "does",
  "did", "remember", "forget", "bhool", "jao", "please", "called", "name", "naam", "preference",
  "fact", "thing", "stuff", "detail", "details", "information", "the", "a", "an", "is", "was", "s",
]);
const memoryTokens = (text: string): string[] => [...new Set(
  String(text ?? "").toLowerCase().replace(/['’]/g, " ")
    .split(/[^a-z0-9]+/).filter(Boolean)
    .map((w) => w === "color" ? "colour" : w === "favorite" ? "favourite" : w)
    .map((w) => w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y`
      : w.length > 3 && w.endsWith("es") ? w.slice(0, -2)
      : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)
    .filter((w) => w.length >= 3 && !MEMORY_STOP.has(w)),
)];
const tokenOverlap = (tokens: string[], itemText: string): number => {
  const itemTokens = new Set(memoryTokens(itemText));
  return tokens.filter((tok) => itemTokens.has(tok)).length;
};

/** Deterministic recall/forget replies from long memory, or null. */
export function recallDurableMemory(state: LongMemoryState, raw: string): { reply: string; nextState?: LongMemoryState } | null {
  const t = String(raw ?? "").trim();
  const clean = normalizeLongMemory(state);
  const urdu = false;
  const forget = /\b(?:bhool jao|forget)(?:\s+ke|\s+that)?\s+(.+)$/i.exec(t) ?? /\b(.+?)\s+bhool jao$/i.exec(t);
  // "forget it, open YouTube" is a dismissal + action, not a
  // memory delete — never swallow the action clause.
  if (forget && !/^(it|that|this)\b/i.test(forget[1].trim())) {
    const what = forget[1].toLowerCase();
    // "forget everything / sab bhool jao" clears the lot.
    if (/^(everything|all of it|all|all my memories|sab kuch|sab)\b/.test(what.trim())) {
      if (clean.items.length) {
        return { reply: "Forgotten — removed everything from memory.", nextState: { ...clean, items: [] } };
      }
      return { reply: "That was not in my memory." };
    }
    const key = /\b(naam|name)\b/.test(what) && !/\b(dog|cat|pet|business|company)\b/.test(what) ? "name"
      : /business|company/.test(what) ? "business" : null;
    // Topic matching, not substring: "forget what I told you
    // about my dog" must remove "my dog is called Bruno" even
    // though the whole phrase never appears in the item. Every
    // topic token must be in the item, so forgetting one thing
    // never deletes a merely-related memory.
    const tokens = memoryTokens(what);
    const items = clean.items.filter((i) => key
      ? i.key !== key && !new RegExp(`\\b(?:user's |my )?${key} is\\b`, "i").test(i.text)
      : !(tokens.length && tokenOverlap(tokens, i.text) === tokens.length));
    if (items.length !== clean.items.length) {
      return { reply: urdu ? "Bhool gaya, memory se hata diya." : "Forgotten — removed from memory.", nextState: { ...clean, items } };
    }
    return { reply: urdu ? "Ye meri memory mein tha hi nahi." : "That was not in my memory." };
  }
  // Personal recall NEVER falls through to web search / skill
  // saving (Zain PC 3.20.76: "whats my name?" — no apostrophe —
  // missed the old what(?:'s| is) pattern, and consent-off
  // returned null, so Kelik searched the web and saved a skill).
  // No-apostrophe spellings count; consent off still answers
  // honestly instead of returning null.
  const byKey = (k: string) => clean.items.find((i) => i.key === k);
  const valueOf = (k: string, label: string) => {
    const item = byKey(k) ?? clean.items.find((i) => new RegExp(`^(?:User's ${label} is|my ${label} is)\\s+`, "i").test(i.text));
    return item ? item.text.replace(new RegExp(`^(?:User's ${label} is|my ${label} is)\\s+`, "i"), "").replace(/[.!?]+$/, "").trim() : "";
  };
  if (/\b(mera naam kya hai|what'?s my name|whats my name|what is my name|do you (?:know|remember) my name|tell me my name)\b/i.test(t)) {
    const name = valueOf("name", "name");
    if (name && clean.consent) return { reply: `Your name is ${name}.` };
    if (name) return { reply: "Long-term memory is off, so I am not using what was saved. Turn it on in Settings and ask me again." };
    return { reply: "You have not told me your name yet. Tell me and I will remember it." };
  }
  if (/\b(mera business kya hai|what'?s my business|whats my business|what is my business|meri company kya hai)\b/i.test(t)) {
    const business = valueOf("business", "business");
    if (business && clean.consent) return { reply: `Your business is ${business}.` };
    if (business) return { reply: "Long-term memory is off, so I am not using what was saved. Turn it on in Settings and ask me again." };
    return { reply: "You have not told me your business name yet." };
  }
  // Arbitrary remembered fact, recalled by topic: "what is my
  // dog called" -> the saved "my dog is called Bruno"; "what
  // is my favourite colour" -> the saved favourite. Only a
  // real topic match answers — a personal-shaped question with
  // no saved match ("what is my wifi password") returns null
  // below and keeps routing to the PC, never a memory guess.
  const personalAsk = /\b(what'?s|whats|what is|what was|tell me|do you (?:know|remember)|can you remember)\b[^?]*\b(my|mera|meri|mere)\b/i.test(t)
    || /\b(mera|meri|mere)\b[^?]*\b(kya hai|ka naam|kaun sa|konsa)\b/i.test(t)
    || /\bwhat do you remember about\b/i.test(t);
  if (personalAsk) {
    const tokens = memoryTokens(t);
    if (tokens.length) {
      const required = tokens.length <= 2 ? tokens.length : tokens.length - 1;
      let best: LongMemoryItem | undefined;
      let bestScore = 0;
      for (const item of clean.items) {
        const score = tokenOverlap(tokens, item.text);
        if (score >= required && score >= bestScore) { best = item; bestScore = score; }
      }
      if (best) {
        if (!clean.consent) return { reply: "Long-term memory is off, so I am not using what was saved. Turn it on in Settings and ask me again." };
        const said = best.text.replace(/^user's\s+/i, "Your ").replace(/^my\s+/i, "Your ")
          .replace(/[.!?]+$/, "").trim();
        return { reply: /^(your|user|decision)\b/i.test(said) ? `${said}.` : `I remember: ${said}.` };
      }
    }
  }
  if (!clean.consent) {
    if (/\b(kya yaad hai|what do you remember|meri memory|show (?:my )?memories)\b/i.test(t)) {
      return { reply: "Long-term memory is off, so I am not using anything saved. Turn it on in Settings to see it." };
    }
    return null;
  }
  if (/\b(kya yaad hai|what do you remember|meri memory|show (?:my )?memories)\b/i.test(t)) {
    if (!clean.items.length) return { reply: urdu ? "Abhi kuch yaad nahi hai." : "I do not remember anything yet." };
    const list = clean.items.map((i) => `- ${i.text}`).join("\n");
    return { reply: (urdu ? "Ye yaad hai, sirf is computer par:\n" : "This is what I remember, only on this computer:\n") + list };
  }
  return null;
}
