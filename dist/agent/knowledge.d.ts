/**
 * Kelik knowledge search (RAG-lite): a lightweight local inverted index
 * (FTS-style, no native dependency so it ships in the desktop app and
 * browser alike) over Kelik's own docs/SPEC/examples plus coding
 * snippets we own.
 *
 * Adopted retrieval rules:
 * - Automatic relevant retrieval only: callers get the top chunks,
 *   never whole docs, and context text is capped in characters.
 * - Official Kelik knowledge outranks generic model knowledge:
 *   SPEC / AGENTS / AGENT-LOOP rank above other docs, which rank
 *   above README, which ranks above generic coding snippets.
 * - Every grounded answer cites source doc + section + corpus
 *   version. When nothing relevant is found the answer says so
 *   and offers the internet instead of guessing — no fabricated
 *   fallback, ever.
 * - Knowledge (this module) and long-term memory (long-memory.ts)
 *   are stored and retrieved separately; they are combined only
 *   in the explicit context builder in knowledge-routing.ts.
 * - Retrieval is version-pinned to the current corpus version:
 *   when old and new docs are both present, the current version
 *   wins and stale (or unversioned, when a current version exists)
 *   docs are excluded from the index and flagged on it, so old and
 *   new text can never mix into contradictory answers.
 */
export interface KnowledgeDoc {
    source: string;
    title: string;
    text: string;
    version?: string;
    updatedAt?: number;
}
export interface KnowledgeSourceMeta {
    source: string;
    version: string;
    hash: string;
    updatedAt: number;
    chunks: number;
}
export declare function knowledgeSourceMeta(docs: KnowledgeDoc[]): KnowledgeSourceMeta[];
/** Outdated = source text changed since index was built, or version differs. */
export declare function outdatedKnowledgeSources(indexed: KnowledgeSourceMeta[], current: KnowledgeDoc[]): string[];
export interface KnowledgeChunk {
    source: string;
    title: string;
    heading: string;
    text: string;
    version?: string;
}
export interface KnowledgeHit {
    source: string;
    title: string;
    heading: string;
    snippet: string;
    score: number;
    /** Corpus/package version the chunk was built from. */
    version?: string;
    /** Distinct query concepts (original tokens) matched in this chunk. */
    matchedTerms: string[];
}
export interface KnowledgeStaleSource {
    source: string;
    version: string;
}
export interface KnowledgeIndex {
    chunks: KnowledgeChunk[];
    postings: Map<string, Map<number, number>>;
    docFreq: Map<string, number>;
    /** Corpus version retrieval is pinned to (undefined = unversioned corpus). */
    version?: string;
    /** Docs excluded as stale / superseded, flagged outdated. */
    staleSources: KnowledgeStaleSource[];
    /** Every version present in the input docs, newest first. */
    versionsPresent: string[];
}
/** Numeric dotted-version compare: "3.20.48" > "3.20.9" > "3.9". */
export declare function compareKnowledgeVersions(a: string, b: string): number;
/**
 * The current version among docs: an explicit pin wins, otherwise
 * the newest version present. Undefined only when no doc is
 * versioned at all.
 */
export declare function currentKnowledgeVersion(docs: KnowledgeDoc[], pinned?: string): string | undefined;
/** Hard cap for knowledge context handed to a model / shown as an answer. */
export declare const MAX_KNOWLEDGE_CONTEXT_CHARS = 2400;
/** Top chunks only — never whole docs into context. */
export declare const MAX_KNOWLEDGE_CHUNKS = 3;
export declare const knowledgeTokens: (s: string) => string[];
/**
 * Semantic + keyword bridge: English and Roman Urdu words for the
 * same concept expand to the vocabulary the docs actually use, so
 * "tasveer ghaib hai, galti thek karo" retrieves the IMAGE SOURCE
 * missing-required-prop fix instead of falling into conversation.
 */
export declare const KNOWLEDGE_SYNONYMS: Record<string, string[]>;
/**
 * Light morphological variants (connector/connectors,
 * language/languages, publish/publishing, happen/happens) so a
 * singular question matches the plural docs wording and vice
 * versa. Variants only steer matching; the original term is what
 * matchedTerms reports.
 */
export declare function knowledgeTermVariants(term: string): string[];
/** Query concepts: each original token plus synonyms + variants. */
export declare function knowledgeConcepts(query: string): {
    term: string;
    expanded: string[];
}[];
/** Flat expanded term list for retrieval. */
export declare const expandKnowledgeTerms: (query: string) => string[];
export declare const expandKnowledgeQuery: (query: string) => string;
/**
 * Official-source priority: the SPEC and the agent/diagnostics docs
 * are the authority on Kelik; generic coding snippets are the last
 * resort and never outrank them on a Kelik question.
 */
export declare function knowledgeSourcePriority(source: string, query?: string): number;
/** Exact citation: source doc + section + corpus version. */
export declare function knowledgeCitation(hit: {
    source: string;
    heading: string;
    version?: string;
}): string;
/** Split a markdown/text doc into heading-scoped chunks (~1200 chars). */
export declare function chunkKnowledgeDoc(doc: KnowledgeDoc): KnowledgeChunk[];
export declare function buildKnowledgeIndex(docs: KnowledgeDoc[], opts?: {
    version?: string;
}): KnowledgeIndex;
export declare function searchKnowledge(index: KnowledgeIndex, query: string, limit?: number, opts?: {
    extraTerms?: string[];
}): KnowledgeHit[];
/**
 * No-guess gate: questions the corpus cannot honestly answer,
 * whatever generic Kelik words they share with real docs.
 * Returns a short reason, or null when the question may be
 * answered from the corpus.
 *
 * - Personal data / secret values (someone's home address,
 *   private phone, a master/secret password, hacking a password)
 *   are never in the docs and never guessed. Policy questions
 *   ("does Kelik ever ask for my password", "what private data
 *   is never sent") are not value requests and pass.
 * - Future predictions and outcome guarantees (stock price next
 *   year, users in 2030, guaranteed first place on Google) are
 *   not documented facts.
 * - Academic-dishonesty automation (write my exam answers).
 * - Unknown distinctive terms: a long, specific word (or an
 *   ALL-CAPS block name, or a named plan/feature) that appears
 *   nowhere in the corpus — HOLOGRAM/BLOCKCHAIN/ASTROLOGY
 *   blocks, teleport, time-travel, an invented plan — means the
 *   thing asked about is not a documented Kelik thing, so
 *   generic block/studio matches must not fabricate an answer.
 *   Morphological variants and hyphen parts count as known
 *   (connector~connectors, case-sensitive~case), as do the
 *   synonym bridges, so ordinary wording still answers.
 */
export declare function knowledgeRefusalReason(index: KnowledgeIndex, query: string): string | null;
/**
 * Grounded answer: only what the retrieved top chunks say, with
 * exact citations, capped in length. Relevance bar: a hit must
 * match at least two distinct query concepts, or one distinctive
 * term (an error code, a rare specific word) — a single common
 * word ("best", "score") never grounds a hotel/cricket answer.
 * Below the bar it refuses to guess and offers the internet.
 */
export declare function groundedKnowledgeAnswer(index: KnowledgeIndex, query: string, opts?: {
    extraTerms?: string[];
}): {
    found: boolean;
    answer: string;
    sources: string[];
};
export interface KnowledgeContext {
    found: boolean;
    hits: KnowledgeHit[];
    sources: string[];
    /** Prompt-ready, capped, top-chunks-only official knowledge text. */
    text: string;
}
/**
 * Automatic relevant retrieval for a model prompt: top chunks only,
 * capped characters, framed so official Kelik docs outrank generic
 * model knowledge and a miss means "say so", never invent.
 */
export declare function buildKnowledgeContext(index: KnowledgeIndex, query: string, opts?: {
    limit?: number;
    maxChars?: number;
    extraTerms?: string[];
}): KnowledgeContext;
