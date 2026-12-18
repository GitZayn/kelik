/**
 * Web answers (3.20.43): when Kelik has no answer or does not
 * understand a clear question, it searches the internet and
 * answers in simple words with the source — instead of
 * "I don't know". No API key needed: DuckDuckGo Lite HTML
 * first, Wikipedia summary as fallback. If nothing is found,
 * Kelik says so honestly. Unclear speech still gets a
 * clarification first (voice-interface); this is only for
 * clear questions Kelik lacks knowledge for. Kelik Mini
 * routes; an external model, when configured, already answers
 * through the agent path before this is reached.
 */
export interface WebAnswer {
    ok: boolean;
    answer: string;
    sourceName?: string;
    sourceUrl?: string;
    /** Highest agreement % across Exa/Tavily/Brave/Serper
     * when the server compared their answers. */
    agreement?: number;
    providersAgreed?: string[];
}
/** Server-side compared search (Zain 2026-12-18: sab add
 * karo, answers compare kar k decision; highest percentage
 * agreement wins). Exa + Tavily + Brave + Serper run on
 * Kelik's server with server-env keys only — the user
 * connects nothing, no MCP needed. Null when the server
 * has no provider configured/answering (caller falls back
 * to the free routes below, honestly). */
/** Mask recognisable secrets/PII before a question leaves
 * this PC for any search provider. */
export declare function maskSearchQuery(raw: string): string;
export declare function serverCompareSearch(rawQ: string, fetchImpl?: FetchImpl): Promise<WebAnswer | null>;
type FetchImpl = (url: string, init?: {
    headers?: Record<string, string>;
}) => Promise<{
    ok: boolean;
    status: number;
    text(): Promise<string>;
    json(): Promise<unknown>;
}>;
/** Is this a clear knowledge question (not a PC command)? */
export declare function isKnowledgeQuestion(raw: string): boolean;
/** Clean a spoken question into a search query (keep the topic). */
export declare function cleanWebQuery(raw: string): string;
/** Parse DuckDuckGo Lite results: first title/snippet/link. */
export declare function parseDuckResults(html: string): {
    title: string;
    snippet: string;
    url: string;
}[];
/** Bare first name is ambiguous: ask which one, never guess. */
export declare function ambiguousNameQuestion(raw: string): string | null;
export declare function personName(raw: string): string | null;
/** "Who is owner of X" / "who owns X" / "X ka owner kon hai":
 * the entity whose owner is asked. A headline about X is not
 * an answer ("who is owner of youtube" answered with news).
 * Mirrors the web worker. */
export declare function ownerQuestion(raw: string): string | null;
/** Extract the owner from a source text about the entity:
 * "owned by Y", "subsidiary of Y", "parent company is Y",
 * "owner is Y", "Y owns X". Null when the text does not say. */
export declare function extractOwner(text: string, entity: string): string | null;
/** Direct owner answer. Google-owned means Alphabet/Google:
 * the extract usually says "owned by Google" while the owner
 * of record is Alphabet Inc. — state both, never one alone. */
export declare function composeOwnerAnswer(entity: string, owner: string, text: string, urdu: boolean): string;
export declare function parseNewsRss(xml: string): {
    title: string;
    snippet: string;
    url: string;
    source: string;
    date: string;
}[];
export declare function localTimeAnswer(raw: string, now?: Date): string | null;
/** Search the web (no key) and answer in simple words + source. */
export declare function answerFromWeb(query: string, options?: {
    fetchImpl?: FetchImpl;
    timeoutMs?: number;
    /** Approved Exa MCP search (Zain: Exa, not Google). When it
     * returns an answer it wins over every other web route;
     * null = not configured, normal routes below. */
    mcpSearch?: (q: string) => Promise<WebAnswer | null>;
    /** Compared Exa/Tavily/Brave/Serper server search first
     * (highest agreement %); no user connection needed. */
    compareSearch?: boolean;
}): Promise<WebAnswer>;
export declare function entityAnswer(message: string, historyText?: string): string | null;
export {};
