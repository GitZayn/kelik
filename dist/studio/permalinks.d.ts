/**
 * Kelik Studio — Permalinks & redirects manager (shared, browser-safe).
 *
 * Renaming a page address must never break a shared link: when a
 * page moves, Studio records a redirect from the old address to
 * the new one and rewrites internal links. Redirects are
 * validated (no loops, no chains left unflattened, no shadowing
 * a live page, safe targets only) and published as static
 * redirect pages — a small HTML file at the old address with a
 * canonical link and instant refresh — plus a plain `_redirects`
 * list and `redirects.json` for hosts/tools that read them.
 * Static redirect pages work on any static hosting, which is
 * the honest Kelik way: no server rules required.
 */
export type RedirectStatus = 301 | 302 | 307 | 308;
export interface Redirect {
    id: string;
    /** Old site path, e.g. "old-page.html" (no leading slash). */
    from: string;
    /** New site path or full https address. */
    to: string;
    status: RedirectStatus;
    /** Why it exists, e.g. "Page renamed in Studio". */
    note: string;
    createdAt: string;
}
export declare const REDIRECT_STATUSES: {
    id: RedirectStatus;
    label: string;
    hint: string;
}[];
/** Normalise a site path: no leading slash, .html ending kept as written. */
export declare function normaliseSitePath(path: string): string;
export declare function slugifyPermalink(text: string): string;
/** The public path for a page slug under a permalink structure. */
export declare function permalinkFor(slug: string, structure: "postname" | "date-postname" | "plain", options?: {
    date?: string;
    index?: number;
    blog?: boolean;
}): string;
export declare function validateRedirect(redirect: Pick<Redirect, "from" | "to" | "status">, existing: Redirect[], livePaths?: string[]): string[];
export declare function addRedirect(redirects: Redirect[], input: {
    from: string;
    to: string;
    status?: RedirectStatus;
    note?: string;
    now?: string;
}, livePaths?: string[]): Redirect[];
export declare function updateRedirect(redirects: Redirect[], id: string, patch: Partial<Pick<Redirect, "from" | "to" | "status" | "note">>, livePaths?: string[]): Redirect[];
export declare function deleteRedirect(redirects: Redirect[], id: string): Redirect[];
/** Resolve a path through the redirect table (final destination). */
export declare function resolveRedirect(redirects: Redirect[], path: string): string | null;
export interface PermalinkPage {
    file: string;
    path: string;
    label: string;
    source: string;
}
/**
 * Rename a page's public address: update its path, rewrite
 * internal links (`URL "old.html"`, `"/old.html"`) on every
 * page, and record a 301 from old to new. The home page keeps
 * index.html. Returns updated pages + redirects.
 */
export declare function renamePagePermalink(pages: PermalinkPage[], redirects: Redirect[], file: string, newSlug: string, now?: string): {
    pages: PermalinkPage[];
    redirects: Redirect[];
    oldPath: string;
    newPath: string;
};
/** One static redirect page (canonical + instant refresh + link). */
export declare function redirectPageHtml(redirect: Redirect): string;
/**
 * Files to publish for the redirect table: one static page per
 * redirect, a `_redirects` list, and `redirects.json`.
 */
export declare function redirectOutputFiles(redirects: Redirect[]): Record<string, string>;
/** Coerce untrusted JSON into a redirect table. */
export declare function parseRedirects(value: unknown): Redirect[];
