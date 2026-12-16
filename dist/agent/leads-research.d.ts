export interface LeadsRequest {
    /** Trade/niche words, e.g. "driving schools". */
    trade: string;
    /** Town/city/area words, "" when not named. */
    area: string;
    /** How many leads the user asked for (default 4, cap 10). */
    count: number;
    /** "whatsapp" = no-website businesses; "flaws" = major-flaw sites. */
    lane: "whatsapp" | "flaws" | "either";
    language: "en" | "roman-urdu";
}
/**
 * Parse a leads ask in English or Roman Urdu. Returns null when
 * the text is not a leads-research ask.
 *  "find me 4 driving school leads in Leeds with no website"
 *  "Leeds mein driving schools ke leads dhundo, website na ho"
 *  "research cafes in York whose websites are broken"
 */
export declare function parseLeadsCommand(raw: string): LeadsRequest | null;
/** The visible plan Kelik states before searching. */
export declare function leadsPlan(req: LeadsRequest): string[];
export type WebsiteClass = "none" | "booking-or-builder" | "placeholder" | "real";
export type WhatsAppEvidence = "own-site" | "own-social" | "prior-chat" | "directory-badge" | "none";
export type MajorFlaw = "broken-or-insecure" | "dead-contact-route" | "missing-booking-or-ordering" | "missing-phone-or-prices" | "broken-mobile" | "placeholder-or-fake-details";
export interface LeadCandidate {
    name: string;
    town?: string;
    phone?: string;
    email?: string;
    websiteUrl?: string;
    websiteClass: WebsiteClass;
    whatsappEvidence: WhatsAppEvidence;
    /** Flaws seen on the live site; empty when none/not checked. */
    flaws?: MajorFlaw[];
    /** Minor/cosmetic problems only — never qualifies a lead. */
    minorOnly?: boolean;
    /** Epoch ms of the live check; flaw claims need same-day. */
    liveCheckedAt?: number;
    /** False when contact/flaw may belong to a different business. */
    identityMatches?: boolean;
    /** Sells web design itself — competitor, always skipped. */
    isCompetitor?: boolean;
    /** One specific true detail for the draft opener. */
    detail?: string;
    sourceUrl?: string;
}
export type LeadStatus = "given" | "approved" | "sent" | "rejected" | "replied" | "do-not-contact";
export interface LeadRecord {
    id: string;
    keys: string[];
    name: string;
    phone?: string;
    status: LeadStatus;
    reason: string;
    updatedAt: number;
}
export interface LeadsMemory {
    records: LeadRecord[];
}
export declare const emptyLeadsMemory: () => LeadsMemory;
/** Normalise a phone to digits with country code kept simple. */
export declare function phoneKey(phone: string | undefined): string | null;
export declare function domainKey(url: string | undefined): string | null;
export declare function candidateKeys(c: LeadCandidate): string[];
/** True when this business was already given/rejected/replied/etc. */
export declare function alreadyKnown(memory: LeadsMemory, c: LeadCandidate): LeadRecord | null;
export type ExclusionReason = "already-known" | "landline-or-non-mobile" | "whatsapp-unverified" | "has-website" | "no-major-flaw" | "flaw-not-live-checked-today" | "identity-mismatch" | "competitor" | "no-contact-route";
export interface QualifiedLead {
    candidate: LeadCandidate;
    lane: "whatsapp" | "flaws";
    reason: string;
    draft: string;
    /** Tap-to-check link only — never proof of WhatsApp. */
    waLink?: string;
}
export interface DraftOptions {
    senderName?: string;
    senderBusiness?: string;
    portfolioUrl?: string;
    /** WhatsApp drafts may carry a from-price; email drafts never do. */
    fromPrice?: string;
}
/** Short draft: one detail, one point, one link. Never long. */
export declare function draftMessage(lead: {
    candidate: LeadCandidate;
    lane: "whatsapp" | "flaws";
}, opts?: DraftOptions): string;
export declare function waMeLink(phone: string, message: string): string | null;
/**
 * Apply every gate to one candidate. Returns the qualified lead
 * or the exact exclusion reason — counts stay honest.
 */
export declare function qualifyLead(c: LeadCandidate, req: LeadsRequest, memory: LeadsMemory, now?: number, draftOpts?: DraftOptions): {
    lead: QualifiedLead;
} | {
    excluded: ExclusionReason;
};
export interface LeadsDeps {
    /** Search businesses for the request (browser layer). */
    search: (req: LeadsRequest, signal?: AbortSignal) => Promise<LeadCandidate[]>;
    /** Open each candidate live and fill website/flaw/evidence facts. */
    liveCheck: (c: LeadCandidate, signal?: AbortSignal) => Promise<LeadCandidate>;
}
export interface LeadsReport {
    request: LeadsRequest;
    plan: string[];
    researched: number;
    excluded: Partial<Record<ExclusionReason, number>>;
    leads: QualifiedLead[];
    shortfall: number;
    /** True when the user stopped the run: nothing was recorded. */
    cancelled?: boolean;
}
/**
 * Plan → search → live-check each candidate → gates → short list.
 * Qualified leads are recorded as "given" so they never repeat,
 * even before the user decides on them.
 */
export declare function runLeadsResearch(req: LeadsRequest, memory: LeadsMemory, deps: LeadsDeps, now?: number, draftOpts?: DraftOptions, signal?: AbortSignal): Promise<{
    report: LeadsReport;
    memory: LeadsMemory;
}>;
export declare function recordLead(memory: LeadsMemory, lead: QualifiedLead, status: LeadStatus, now?: number): LeadsMemory;
export declare function setLeadStatus(memory: LeadsMemory, idOrName: string, status: LeadStatus, now?: number): LeadsMemory;
/**
 * The approval gate: a lead is sendable ONLY when the user has
 * approved that exact lead. "given" is not approval, and this
 * module never sends — it only answers whether sending is allowed.
 */
export declare function canSend(memory: LeadsMemory, lead: QualifiedLead): boolean;
/** PC-only JSON store, same pattern as work memory. */
export declare function loadLeadsMemory(path: string): LeadsMemory;
export declare function saveLeadsMemory(path: string, memory: LeadsMemory): void;
export declare function formatLeadsReport(report: LeadsReport): string;
