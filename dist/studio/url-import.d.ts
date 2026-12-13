/**
 * Kelik Studio — simple-start page fill (server-only).
 *
 * Two ways a beginner fills a page without writing Kelik source:
 *
 *  1. Import from URL: fetch one public web page, extract what is
 *     actually on it (title, headings, paragraphs, links, images,
 *     nav, footer text) and turn that — and only that — into Kelik
 *     page sections: header / hero / text / image / button /
 *     footer. Nothing is invented: no prices, reviews, claims or
 *     alt text that the source page did not carry. Images stay as
 *     source URLs with their extracted alt text.
 *  2. Describe: one plain sentence about the business becomes
 *     hero / services / about / contact sections built from the
 *     owner's own words only. Facts the sentence does not state
 *     (prices, reviews, opening hours, …) are never made up; what
 *     could not be found is reported as a warning instead.
 *
 * Header/footer rule (same as the shared layout, expand.ts): a
 * page never carries a second header/footer. When the website's
 * shared layout already provides one, or the page already has its
 * own top-level HEADER/FOOTER, the existing chrome is kept and
 * only the content between it is filled. Imported/described
 * header/footer sections are used only when neither exists.
 * Existing SHOP and FORM blocks survive a fill untouched.
 *
 * SSRF guard for the URL fetch (the address is owner-supplied,
 * but a hosted Studio must not be aimable at internal services):
 *  - http/https only, no embedded credentials, standard ports
 *    only (80 for http, 443 for https).
 *  - localhost, *.localhost/.local/.internal/.home/.lan/.intranet,
 *    single-label hostnames and cloud metadata hostnames refused.
 *  - IP literals checked against private/reserved ranges
 *    (IPv4 + IPv6, including ::ffff: mapped and 6to4/NAT64
 *    embedded IPv4).
 *  - Hostnames are DNS-resolved first; if ANY answer is
 *    private/reserved the fetch is refused, and the connection
 *    is pinned to a validated address (custom lookup) so a
 *    rebinding second resolution cannot swap in a private IP.
 *    TLS still uses the real hostname for SNI/certificate checks.
 *  - Every redirect hop is re-validated and re-resolved the same
 *    way; redirects are capped. Total time and body size are
 *    capped; only HTML responses are read; no cookies or auth
 *    headers are ever sent.
 *
 * This module imports Node http/https/dns: it runs in the Studio
 * backend / hosted API only, never in the browser UI.
 */
export declare class UrlImportError extends Error {
    readonly code = "KE-IMPORT";
    constructor(message: string);
}
export declare const MAX_IMPORT_BYTES: number;
export declare const MAX_IMPORT_REDIRECTS = 5;
export declare const IMPORT_TIMEOUT_MS = 10000;
/** True for private, loopback, link-local, CGNAT, documentation, multicast and reserved IPv4. */
export declare function isPrivateOrReservedIpv4(ip: string): boolean;
/** True for loopback/ULA/link-local/multicast/documentation IPv6 and embedded private IPv4. */
export declare function isPrivateOrReservedIp(ip: string): boolean;
/** True when a hostname names a local/internal target, before any DNS lookup. */
export declare function isBlockedImportHost(hostname: string): boolean;
/**
 * Validate an owner-supplied import address. A bare domain gets
 * https:// added. Throws UrlImportError with a plain-English
 * reason; returns the parsed URL when the address is a public
 * http/https page address on a standard port.
 */
export declare function validateImportUrl(raw: string): URL;
export interface ImportFetchOptions {
    /**
     * Injectable transport for tests. When a custom fetch is given
     * it is trusted as the transport (tests use fixtures, no
     * network) and DNS pinning is skipped unless resolveHost is
     * also given. Production passes neither and gets the pinned,
     * DNS-validated Node transport below.
     */
    fetchFn?: typeof fetch;
    /** Injectable DNS resolver for tests: hostname → IP addresses. */
    resolveHost?: (hostname: string) => Promise<string[]>;
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
}
export interface FetchedPage {
    /** Final URL after redirects. */
    url: string;
    html: string;
    contentType: string;
    redirects: number;
}
/**
 * Fetch one public page for import. Redirects (max 5 by default)
 * are followed manually so every hop passes the SSRF guard; the
 * whole chain shares one deadline (10s) and the final body is
 * capped (2 MB) and must be HTML.
 */
export declare function fetchPublicPage(rawUrl: string, options?: ImportFetchOptions): Promise<FetchedPage>;
export interface ExtractedLink {
    text: string;
    url: string;
}
export interface ExtractedImage {
    src: string;
    alt: string;
}
export type ContentBlock = {
    kind: "heading";
    level: number;
    text: string;
} | {
    kind: "paragraph";
    text: string;
} | {
    kind: "image";
    src: string;
    alt: string;
} | {
    kind: "link";
    text: string;
    url: string;
    button: boolean;
} | {
    kind: "list";
    items: string[];
};
export interface ExtractedPage {
    /** Final page URL the content came from. */
    url: string;
    title: string;
    description: string;
    /** Brand/header lines (text only, in order). */
    headerText: string[];
    navLinks: ExtractedLink[];
    headings: {
        level: number;
        text: string;
    }[];
    paragraphs: string[];
    links: ExtractedLink[];
    images: ExtractedImage[];
    footerText: string[];
    footerLinks: ExtractedLink[];
    /** Main content in document order (header/nav/footer removed). */
    blocks: ContentBlock[];
    warnings: string[];
}
/**
 * Extract the readable content of one HTML page. Scripts, styles,
 * forms and embeds are dropped (never carried over); links and
 * images are resolved to absolute source URLs; unsafe schemes
 * (javascript:/data:/…) are removed. Nothing is rewritten or
 * invented — text is the page's own, whitespace-normalised.
 */
export declare function extractPage(html: string, pageUrl: string): ExtractedPage;
export type FillSectionKind = "hero" | "text" | "image" | "button" | "services" | "about" | "contact";
export interface FillSection {
    kind: FillSectionKind;
    /** Kelik body fragment: exactly one SECTION, unindented. */
    source: string;
}
export interface PageFill {
    kind: "import-url" | "describe-page";
    title: string;
    description: string;
    /** HEADER fragment, or null when the source carried none. */
    header: string | null;
    sections: FillSection[];
    /** FOOTER fragment, or null when the source carried none. */
    footer: string | null;
    warnings: string[];
    /** Counts/facts for the UI summary line. */
    summary: Record<string, number | string>;
}
/**
 * Turn extracted page content into Kelik sections: header, hero
 * (first H1/title + first paragraph + first button link + a
 * leading image), then the remaining blocks in document order
 * grouped under their headings, then footer. Only extracted
 * words, links and image URLs appear — nothing is added.
 */
export declare function importedPageFill(extracted: ExtractedPage): PageFill;
export interface DescribedFacts {
    name: string;
    trade: string;
    location: string;
    services: string[];
    phone: string;
    email: string;
    postcode: string;
}
/** Pull stated facts out of the owner's sentence. Unstated = "". */
export declare function describeFacts(sentence: string, nameHint?: string): DescribedFacts;
/**
 * Build hero/services/about/contact from one plain sentence.
 * Section headings are structure; every body line is the owner's
 * own words or a stated fact (name, trade, place, phone, email).
 * No prices, reviews, hours or claims are invented — missing
 * pieces are omitted and named in warnings.
 */
export declare function describedPageFill(sentence: string, options?: {
    name?: string;
}): PageFill;
export interface FillPageOptions {
    /** Shared layout already provides a HEADER on every page. */
    sharedHeader?: boolean;
    /** Shared layout already provides a FOOTER on every page. */
    sharedFooter?: boolean;
}
export interface FilledPage {
    source: string;
    warnings: string[];
    /** Where the header/footer came from. */
    chrome: "imported" | "kept-existing" | "shared-layout" | "mixed" | "none";
    sectionKinds: FillSectionKind[];
}
/**
 * True when the page body carries real content beyond the blank
 * starter placeholder — the API asks for risk confirmation
 * before a fill replaces it.
 */
export declare function pageHasRealContent(source: string): boolean;
/**
 * Fill a page with a PageFill. With no existing source a complete
 * page is assembled (header / MAIN sections / footer). With an
 * existing page only the BODY content is replaced: the shared
 * layout's chrome wins first, then the page's own HEADER/FOOTER,
 * then the fill's; HEAD, STYLES, DATA, ACCOUNT, BUSINESS and
 * other page-level blocks stay byte-for-byte, and SHOP/FORM
 * blocks inside BODY are carried over after the new sections.
 */
export declare function fillPageSource(existingSource: string | null, fill: PageFill, options?: FillPageOptions): FilledPage;
export interface SimpleStartResult extends FilledPage {
    fill: PageFill;
    extracted: ExtractedPage | null;
}
export declare function importFromUrl(rawUrl: string, options?: ImportFetchOptions & FillPageOptions & {
    existingSource?: string | null;
}): Promise<SimpleStartResult>;
export declare function describePage(sentence: string, options?: FillPageOptions & {
    existingSource?: string | null;
    name?: string;
}): SimpleStartResult;
