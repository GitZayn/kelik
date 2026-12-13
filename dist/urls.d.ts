/**
 * Clean public URLs (Zain, 2026-12-13): visitors never see a
 * file extension. A page authored/project-listed as
 * "about.html" is published at "/about/" (output file
 * "about/index.html"); "blog/post.html" -> "/blog/post/".
 * Home stays "/" ("index.html"). Internal .html links are
 * rewritten to the clean form and relative references are
 * rebased one folder deeper, because the published page now
 * lives inside its own folder. External URLs, assets with
 * other extensions, anchors, mailto:/tel:/data: are untouched
 * apart from that depth rebase for relative references.
 * One exception: the host error document stays "404.html" at the
 * site root (static hosts look for exactly that file and serve it
 * with a 404 status); publishing it as "404/index.html" plus a
 * redirect page at "404.html" would turn every missing URL into a
 * 200 refresh to /404/.
 */
export declare function cleanPagePath(pagePath: string): string;
/** Output file for a page path: "about.html" -> "about/index.html". */
export declare function pageOutputPath(pagePath: string): string;
/** Public href (site-relative, no leading slash) for a page. */
export declare function cleanPageHref(pagePath: string): string;
/** Absolute clean URL for sitemap/canonical/RSS. */
export declare function cleanAbsoluteUrl(origin: string, pagePath: string): string;
/** Old .html address for a page, for a static redirect page. */
export declare function legacyPagePath(pagePath: string): string | null;
/**
 * Rewrite one authored reference for the clean published page.
 * `depth` is how many folders deeper the published page sits
 * than its authored .html location (1 for a normal page, 0 for
 * home). Relative references gain that many "../" so assets and
 * links keep resolving; .html page targets become clean.
 */
export declare function rewriteReference(url: string, depth: number): string;
/**
 * Rewrite a generated document for clean URLs. Runs inside
 * codegen assembly (before the proof is sealed) so byte counts
 * and the proof describe the exact published document.
 * `pagePath` is the authored/project path ("about.html",
 * "blog/post.html", "index.html"); unknown/home = depth 0,
 * links still cleaned.
 */
export declare function rewriteCleanUrls(html: string, pagePath?: string | null): string;
export declare function cleanAbsoluteHref(url: string): string;
/** Static redirect page for an old .html address -> clean URL. */
export declare function legacyRedirectHtml(pagePath: string): string | null;
