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
}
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
/** Search the web (no key) and answer in simple words + source. */
export declare function answerFromWeb(query: string, options?: {
    fetchImpl?: FetchImpl;
    timeoutMs?: number;
}): Promise<WebAnswer>;
export declare function entityAnswer(message: string, historyText?: string): string | null;
export {};
