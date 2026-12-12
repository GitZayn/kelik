/**
 * Kelik CMS/Studio — Form inbox (3.20): site form enquiries with
 * reply status (new / replied / done), role-gated like the orders
 * inbox. Pure and browser-safe, like src/studio/shop.ts.
 *
 * Where enquiries come from — honestly, never faked:
 * - "local": rows the published site saved in this browser
 *   (kelik-enquiries-*), the same local-mode pattern as orders.
 *   They exist only on this device.
 * - "backend": rows fetched from the owner's own backend (the
 *   form endpoint / DATA table API the site already posts to).
 *   Kelik stores no enquiry or customer data centrally; a
 *   Web3Forms form delivers to the owner's email inbox and
 *   cannot be read back into Studio, and the UI says so.
 *
 * Role checks use TEAM_PERMISSIONS (src/shop.ts): managing the
 * inbox needs the dedicated "manage-enquiries" action (owner +
 * editor; viewer is read-only).
 * With a backend connected the same matrix is enforced
 * server-side; local mode only hides what a server would refuse.
 */
import { type TeamMember } from "../shop.js";
export type EnquiryStatus = "new" | "replied" | "done";
export declare const ENQUIRY_STATUSES: EnquiryStatus[];
export type EnquirySource = "local" | "backend";
export interface FormEnquiry {
    id: string;
    /** ISO timestamp the enquiry was received. */
    createdAt: string;
    name: string;
    email: string;
    phone: string;
    message: string;
    /** Every submitted field, verbatim (name → value). */
    fields: Record<string, string>;
    /** Page path / form name the enquiry came from, when known. */
    form: string;
    status: EnquiryStatus;
    source: EnquirySource;
    /** ISO timestamp the status last changed, when known. */
    statusAt?: string;
    statusBy?: string;
}
/**
 * Normalise one raw row (local storage entry, backend JSON row or
 * DATA-table record) into a FormEnquiry. Field names are matched
 * case-insensitively for name/email/phone/message; every field is
 * kept verbatim in `fields`. Unknown statuses become "new" —
 * never silently "done".
 */
export declare function normaliseEnquiry(raw: unknown, source: EnquirySource): FormEnquiry;
/** Inbox rows, newest first, optionally filtered. */
export declare function formInbox(enquiries: FormEnquiry[], filter?: {
    status?: EnquiryStatus;
    query?: string;
}): FormEnquiry[];
export declare function enquiryCounts(enquiries: FormEnquiry[]): Record<EnquiryStatus, number>;
/**
 * Change one enquiry's reply status. Viewer is refused (the same
 * throw the orders inbox uses); owner/editor succeed. Returns a
 * new list; the input is never mutated.
 */
export declare function setEnquiryStatus(enquiries: FormEnquiry[], actor: TeamMember, enquiryId: string, status: EnquiryStatus, now?: string): FormEnquiry[];
/** Honest label for where the rows on screen actually live. */
export declare function enquirySourceLabel(source: EnquirySource, count: number): string;
export interface SiteFormInfo {
    page: string;
    kind: "form" | "dataform";
    /** Endpoint host the form POSTs to, or null when not connected. */
    host: string | null;
    web3forms: boolean;
    configured: boolean;
    /** DATA table name for DATAFORMs. */
    table?: string;
    /** Plain-language delivery note for the inbox screen. */
    note: string;
}
/**
 * Inventory the forms declared across the site's pages, from the
 * same form model the compiler uses (src/forms.ts), so the inbox
 * can say exactly where live enquiries go — including the honest
 * "Web3Forms delivers to email; Studio cannot read it back".
 */
export declare function siteForms(pages: {
    name: string;
    source: string;
}[]): SiteFormInfo[];
export type EnquiryFetch = (url: string, init?: {
    headers?: Record<string, string>;
}) => Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<unknown>;
}>;
/**
 * Fetch enquiries from the owner's backend endpoint (GET, JSON
 * array or { enquiries: [...] }). Only https (or localhost) is
 * accepted, matching the form-endpoint rule; failures throw a
 * plain message and return nothing — never invented rows.
 */
export declare function fetchEnquiries(endpoint: string, fetchFn: EnquiryFetch): Promise<FormEnquiry[]>;
