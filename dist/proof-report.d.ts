/**
 * Shareable proof report page (3.20): one self-contained HTML page
 * summarising what `kelik verify` recomputes for every page of a
 * site — "passes N of M guarantees".
 *
 * Honest-claims rule: the report contains ONLY claims verify
 * recomputes from the emitted documents themselves (verifyDocument
 * claims), plus the proof's own recorded measurements labelled as
 * such. A claim that fails is shown as failing; a page whose proof
 * is missing or tampered counts as failing, never silently dropped.
 * Accessibility findings recorded in the proof (contrast pairs,
 * heading order) are reported as recorded — verify proves the
 * record is truthful, it does not certify WCAG perfection, and the
 * report says so. No timestamps: same pages in, same report out.
 * The report makes zero external requests and ships no JavaScript.
 */
import { type VerifyClaim } from "./verify.js";
export interface ProofReportPageInput {
    /** Site-relative path, e.g. "index.html" or "services/index.html". */
    path: string;
    /** The emitted document HTML. */
    html: string;
}
export interface ProofReportPage {
    path: string;
    ok: boolean;
    /** Guarantees (verify claims) that recompute exactly. */
    passed: number;
    /** Guarantees checked. */
    total: number;
    target: string | null;
    bytes: number;
    gzip: number | null;
    /** External image/video requests (proof claim). */
    externalRequests: number | null;
    /** Total subresource requests when the build measured weight. */
    totalRequests: number | null;
    /** Total page weight when measured (document + local + variants). */
    totalBytes: number | null;
    budget: {
        limit: number;
        within: boolean;
        relaxed?: string;
    } | null;
    buildHash: string | null;
    /** CUSTOM blocks on the page, marked unverified (null when none). */
    custom: {
        count: number;
        names: string[];
        unverified: true;
    } | null;
    claims: VerifyClaim[];
    /** Recorded accessibility checks (truthful record, not a WCAG certificate). */
    a11yChecks: {
        name: string;
        ok: boolean;
    }[];
}
export interface ProofReport {
    ok: boolean;
    siteName: string;
    pages: ProofReportPage[];
    /** Site-wide guarantees passed / checked. */
    passed: number;
    total: number;
    /** The shareable report page (self-contained HTML). */
    html: string;
}
/**
 * Site-relative display path for a shareable report. Callers
 * (CLI directory walk, MCP pages) may hand over absolute paths —
 * `/home/<username>/site/dist/index.html`, `C:\Users\<username>\…`
 * — and the report is meant to be shared, so anything absolute,
 * drive/UNC/file:-prefixed or escaping via `..` collapses to its
 * final segment. Genuine site-relative paths pass through.
 */
export declare function reportDisplayPath(raw: string): string;
/**
 * Redact a free-text fragment (claim detail, RELAXED reason)
 * before it enters the shareable report: secret-shaped strings,
 * URL credentials/query strings and absolute home paths must not
 * ride along just because a verifier detail echoed a URL.
 */
export declare function redactReportText(text: string): string;
export declare function buildProofReport(inputs: readonly ProofReportPageInput[], options?: {
    siteName?: string;
}): ProofReport;
