/**
 * Kelik leads research — desktop search + live-check wiring.
 *
 * The decision core (leads-research.ts) injects search/liveCheck;
 * this module supplies them for the desktop app using the same
 * no-key routes web answers already use (DuckDuckGo Lite, Bing
 * RSS) plus a direct live fetch of each candidate's own page.
 *
 * Conservative by design — a claim is only made when the live
 * page itself proves it today:
 * - Candidates come only from a business's OWN site or OWN
 *   social page. Directory/aggregator results are dropped:
 *   their phone/WhatsApp badge is provisional and identity is
 *   not proven, so they never become a draft.
 * - WhatsApp evidence counts only when the business's own
 *   social page (fetched live) says WhatsApp AND shows the
 *   mobile. A login wall or blocked page proves nothing.
 * - Flaws claimed from a fetch: placeholder/fake details on
 *   the page, no working HTTPS (https fails, http serves),
 *   missing phone+prices across home + linked contact/prices
 *   page while the site asks visitors to call/book.
 * - NOT claimed here (a text fetch cannot prove them):
 *   broken mobile, missing booking/ordering (JS widgets are
 *   invisible to a fetch), dead contact route, "site down"
 *   from a failed/blocked fetch. Those need the visible
 *   browser check; until then the lead is excluded, never
 *   guessed.
 * - Identity: the business name must appear on its own live
 *   page, else identityMatches=false and the core holds it.
 *
 * Nothing sends from here. Approval marks one exact lead
 * approved in the PC-only memory and hands the user the draft
 * + tap-to-send link; sending stays the user's tap.
 */
import { type DraftOptions, type LeadCandidate, type LeadsRequest } from "./leads-research.js";
export type LeadsFetch = (url: string, init?: {
    headers?: Record<string, string>;
    signal?: AbortSignal;
}) => Promise<{
    ok: boolean;
    status: number;
    url?: string;
    text(): Promise<string>;
}>;
export interface LeadsSearchOptions {
    fetchImpl?: LeadsFetch;
    timeoutMs?: number;
    /** Cap candidates live-checked per run (default 12). */
    maxCandidates?: number;
    now?: () => number;
    /** Stop button: aborting ends search/live-checks promptly. */
    signal?: AbortSignal;
}
export type HostClass = "social" | "builder" | "directory" | "own-site";
export declare function classifyLeadHost(url: string): HostClass;
/** UK phone numbers in page text (mobile or landline). */
export declare function extractUkPhones(text: string): string[];
/** Business name from a search-result title, suffixes trimmed. */
export declare function leadNameFromTitle(title: string, area: string): string;
/**
 * Search candidates: own sites + own social pages only.
 * A social candidate whose name also surfaced as an own site
 * is dropped — it has a website, so it is never a
 * "no website" WhatsApp lead.
 */
export declare function searchLeadCandidates(req: LeadsRequest, opts?: LeadsSearchOptions): Promise<LeadCandidate[]>;
/** Live-check one candidate against its own page, today. */
export declare function liveCheckLead(c: LeadCandidate, opts?: LeadsSearchOptions): Promise<LeadCandidate>;
export interface LeadsHandlerOptions extends LeadsSearchOptions {
    /** PC-only memory file (given/rejected/replied/dnc). */
    memoryPath: string;
    draftOpts?: DraftOptions;
}
/**
 * One handler for the desktop voice route: a leads ask runs
 * search → live-check → gates → report; "approve lead 1" /
 * "reject lead 2" / "do not contact lead 3" act on the last
 * list shown. Returns null for anything else. Never sends:
 * approval only unlocks the draft + tap-to-send link.
 */
export declare function createLeadsHandler(opts: LeadsHandlerOptions): (raw: string, signal?: AbortSignal) => Promise<string | null>;
