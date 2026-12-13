/**
 * Business integrations (spec 3.5): Google Analytics 4 (HEAD
 * ANALYTICS) and schema.org LocalBusiness JSON-LD (BUSINESS
 * block). Both targets emit the same snippets from these helpers,
 * and the proof record claims them so `kelik verify` can check
 * the emitted document carries what the source declared.
 */
import { type ProgramNode } from "./ast.js";
import { type HeadExtrasClaim } from "./head-extras.js";
import { type GlobalCssClaim } from "./global-css.js";
/**
 * The page's analytics provider: a GA4 measurement ID, "vercel"
 * (Vercel Web Analytics + Speed Insights, first-party scripts
 * served by the hosting platform — no cookies), or null when
 * absent/invalid.
 */
export declare function analyticsId(ast: ProgramNode): string | null;
/**
 * Canonical + social tags (spec 3.9): HEAD CANONICAL emits
 * <link rel="canonical"> and the Open Graph / Twitter tags derived
 * from TITLE, DESCRIPTION and the optional OGIMAGE. Returns "" when
 * CANONICAL is absent or not an absolute https URL (semantic
 * analysis reports KL3042 for a malformed value).
 */
export declare function canonicalTags(ast: ProgramNode, title: string, description?: string): string;
/**
 * Article meta for a PUBLISHED page without CANONICAL (spec 3.13):
 * og:type article + article:published_time. With CANONICAL the
 * canonical/social block above carries them instead.
 */
export declare function articleTags(ast: ProgramNode): string;
/**
 * The standard gtag.js snippet for a measurement ID. When the
 * page carries a CONSENT banner (spec 3.11), analytics is gated:
 * the snippet only defines kelikLoadAnalytics() and loads gtag
 * when a stored "accepted" choice exists — the banner's Accept
 * button calls it. The measurement ID stays in the document so
 * `kelik verify` can still check the integration claim.
 */
export declare function analyticsScript(id: string, gated?: boolean): string;
export interface BusinessLd {
    /** JSON-LD payload (compact, sorted keys, `<` escaped). */
    json: string;
    type: string;
    name: string;
}
/** Build the LocalBusiness JSON-LD from the BUSINESS block, if any. */
export declare function businessJsonLd(ast: ProgramNode): BusinessLd | null;
/**
 * The page's article publication instant (spec 3.13), normalised
 * to a full ISO datetime, or null when HEAD PUBLISHED is absent
 * or malformed (semantic analysis reports KL3131 for malformed).
 */
export declare function publishedIso(ast: ProgramNode): string | null;
export interface ArticleLd {
    /** JSON-LD payload (compact, sorted keys, `<` escaped). */
    json: string;
    headline: string;
    datePublished: string;
}
/**
 * Build the schema.org BlogPosting JSON-LD (spec 3.13) from HEAD
 * PUBLISHED + TITLE/DESCRIPTION/AUTHOR/CANONICAL/OGIMAGE. Returns
 * null when PUBLISHED is absent or invalid — a page only claims
 * to be an article when it declares a real publication date.
 */
export declare function articleJsonLd(ast: ProgramNode, title: string, description?: string): ArticleLd | null;
export interface ProofIntegrationsClaim {
    /** GA4 measurement ID, when declared. */
    analytics?: string;
    /** BUSINESS schema claim, when declared. */
    business?: {
        type: string;
        name: string;
    };
    /** BlogPosting schema claim (spec 3.13), when PUBLISHED is declared. */
    article?: {
        headline: string;
        datePublished: string;
    };
    /** Custom head links/meta + footer extras claim (spec 3.20.4). */
    headExtras?: HeadExtrasClaim;
    /** Site-wide custom CSS claim (unverified owner CSS). */
    globalCss?: GlobalCssClaim;
}
export declare function proofIntegrationsClaim(ast: ProgramNode): ProofIntegrationsClaim | undefined;
