/**
 * Kelik Studio — SEO screen model: per-page titles, meta
 * descriptions, canonical/OG tags, robots directives, business
 * schema, sitemap.xml + robots.txt generation, and plain-English
 * checks. Pure and browser-safe.
 *
 * Everything lives in Kelik source (HEAD TITLE/DESCRIPTION/
 * CANONICAL/OGIMAGE/AUTHOR/PUBLISHED, META "name:robots", and the
 * BUSINESS schema block), so the compiler already emits the tags
 * in both targets and the proof record claims them. This module
 * is the editing/checking layer over that source — it never
 * invents facts: a missing phone stays missing and is reported.
 */
export interface SeoPageInput {
    name: string;
    /** Output path, e.g. "index.html" or "services.html". */
    path: string;
    source: string;
}
export interface PageSeo {
    page: string;
    path: string;
    title: string;
    description: string;
    canonical: string;
    ogImage: string;
    author: string;
    published: string;
    /** robots meta content, e.g. "index,follow" ("" = not set). */
    robots: string;
    /** True when the page opts out of indexing (noindex). */
    noindex: boolean;
    h1Count: number;
    h1Text: string;
    imageCount: number;
    imagesMissingAlt: number;
    schema: {
        type: string;
        name: string;
    } | null;
    parseOk: boolean;
}
export interface SeoCheck {
    id: string;
    page: string;
    level: "pass" | "warn" | "fail";
    /** Plain-English finding. */
    message: string;
    /** What to do about it ("" when passing). */
    fix: string;
}
export interface SeoReport {
    pages: PageSeo[];
    checks: SeoCheck[];
    score: number;
    counts: {
        pass: number;
        warn: number;
        fail: number;
    };
}
/** Read the SEO fields of one page from its Kelik source. */
export declare function pageSeo(input: SeoPageInput): PageSeo;
/**
 * Run the SEO checks for a whole site. `origin` is the site's
 * public https origin when known (canonical/sitemap checks use
 * it; without it those checks say what is missing instead of
 * guessing a domain).
 */
export declare function seoReport(pages: SeoPageInput[], origin?: string): SeoReport;
export interface SeoEdit {
    title?: string;
    description?: string;
    canonical?: string;
    ogImage?: string;
    author?: string;
    /** robots content; "" removes the directive. */
    robots?: string;
}
/**
 * Apply SEO edits to one page's HEAD. Only the named HEAD lines
 * change; an empty value removes that line. A HEAD block is
 * created when missing. Throws with a plain message on values
 * the compiler would refuse (non-https canonical/OG image).
 */
export declare function applySeoToSource(source: string, edit: SeoEdit): string;
/** Fill missing canonicals from the site origin (never overwrites). */
export declare function fillCanonicals(pages: SeoPageInput[], origin: string): SeoPageInput[];
/**
 * sitemap.xml for the site: every indexable page, canonical URL
 * when set, otherwise origin + path. noindex pages are left out.
 * Throws when no usable origin/canonical exists — a sitemap with
 * invented addresses is worse than none.
 */
export declare function buildSitemap(pages: SeoPageInput[], origin?: string): string;
/** robots.txt pointing at the sitemap, with any extra disallows. */
export declare function buildRobotsTxt(origin: string, disallow?: string[]): string;
/** Both files as a publish-ready map. */
export declare function seoFiles(pages: SeoPageInput[], origin: string): Record<string, string>;
