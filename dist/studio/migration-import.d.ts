/**
 * Kelik Studio — migration importer from other platforms
 * (parity depth). Pure and browser-safe.
 *
 * site-transfer.ts moves a Kelik site to Kelik. This imports
 * content FROM elsewhere: a WordPress-style WXR export (the
 * XML every WP site can download) and generic HTML pages
 * (saved pages from any builder/CMS). Output is Kelik posts /
 * pages in the safe body subset (paragraphs, ## headings,
 * lists, quotes, links, images) — imported HTML is converted,
 * never carried over raw, so scripts, iframes, event handlers
 * and javascript: URLs cannot ride in.
 *
 * The importer produces a plan first: what will be created,
 * what is skipped and why, slug collisions resolved, media
 * references listed for re-upload (files are never fetched
 * from the old site by this module), and redirect suggestions
 * from old paths. Nothing is written until the owner approves
 * the plan in the caller.
 */
import { type Post } from "./blog.js";
export interface ImportedPage {
    slug: string;
    title: string;
    body: string;
    status: "draft" | "published";
}
export interface ImportedMediaRef {
    /** URL on the old site — re-upload the file, then rewrite. */
    url: string;
    alt: string;
    /** Slug of the post/page that references it ("" = attachment item). */
    usedIn: string;
}
export interface MigrationImport {
    source: "wxr" | "html";
    posts: Post[];
    pages: ImportedPage[];
    mediaRefs: ImportedMediaRef[];
    redirects: {
        from: string;
        to: string;
    }[];
    skipped: {
        title: string;
        reason: string;
    }[];
    problems: string[];
}
export declare const MAX_IMPORT_ITEMS = 2000;
export declare const MAX_IMPORT_BYTES: number;
export declare function decodeEntities(text: string): string;
/**
 * Convert HTML to the safe body subset. Links keep only
 * http/https/mailto/tel/relative targets; images become
 * ![alt](src) and are also reported as media references.
 */
export declare function htmlToBody(html: string, mediaRefs?: ImportedMediaRef[], usedIn?: string): string;
export declare function parseWxr(xml: string, options?: {
    existingSlugs?: string[];
    now?: Date;
}): MigrationImport;
export declare function parseHtmlPages(files: {
    filename: string;
    html: string;
}[], options?: {
    existingSlugs?: string[];
    asPosts?: boolean;
    now?: Date;
}): MigrationImport;
export interface MigrationPlanSummary {
    counts: {
        posts: number;
        pages: number;
        mediaRefs: number;
        redirects: number;
        skipped: number;
    };
    riskLines: string[];
    summary: string;
}
export declare function migrationPlanSummary(imported: MigrationImport): MigrationPlanSummary;
