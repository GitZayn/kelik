/**
 * Kelik Studio — autosave, post formats and sticky posts
 * (parity depth). Pure and browser-safe.
 *
 * Autosave: while editing, the editor periodically stores a
 * snapshot separate from the saved post. Restoring an autosave
 * applies the writing fields only — it never changes the slug,
 * never publishes, never moves a schedule — and a conflict
 * (someone saved newer work since the autosave's base) is
 * reported instead of silently overwriting.
 *
 * Post formats: the standard format set, with per-format
 * guidance and light validation (a link post needs a link, a
 * gallery needs images). Format is presentation metadata; the
 * body stays the safe formatting subset.
 *
 * Sticky: pinned posts lead the archive while they are live.
 * A sticky draft/scheduled post pins nothing until it is
 * visible — stickiness never leaks unpublished work.
 */
import { type Post } from "./blog.js";
export declare const POST_FORMATS: readonly ["standard", "aside", "gallery", "link", "image", "quote", "status", "video", "audio", "chat"];
export type PostFormat = (typeof POST_FORMATS)[number];
export declare const POST_FORMAT_INFO: {
    id: PostFormat;
    label: string;
    hint: string;
}[];
export declare function normalisePostFormat(value: unknown): PostFormat;
export type PostWithExtras = Post & {
    format?: PostFormat;
    sticky?: boolean;
};
export declare function setPostFormat<T extends PostWithExtras>(posts: T[], slug: string, format: PostFormat): T[];
/** Plain-English format guidance problems (warnings, not blockers). */
export declare function postFormatProblems(post: PostWithExtras): string[];
export declare function setSticky<T extends PostWithExtras>(posts: T[], slug: string, sticky: boolean): T[];
/**
 * Archive order with stickies first. Only visible posts are
 * returned (draft/scheduled stickies pin nothing and leak
 * nothing); within each group the normal blog order applies.
 */
export declare function stickyFirstOrder<T extends PostWithExtras>(posts: T[], now: Date): T[];
export declare function stickyPosts<T extends PostWithExtras>(posts: T[], now: Date): T[];
/** Writing fields an autosave captures — never slug/status/schedule. */
export declare const AUTOSAVE_FIELDS: readonly ["title", "body", "excerpt", "cover", "coverAlt", "categories", "tags", "author", "seoTitle", "seoDescription"];
export type AutosaveField = (typeof AUTOSAVE_FIELDS)[number];
export interface AutosaveRecord {
    slug: string;
    author: string;
    savedAt: string;
    /** Post updatedAt the editor started from (conflict detection). */
    baseUpdatedAt: string;
    snapshot: Partial<Pick<Post, AutosaveField>> & {
        format?: PostFormat;
        sticky?: boolean;
    };
    /** Hash of the snapshot — unchanged content is not re-saved. */
    hash: string;
}
export declare const AUTOSAVE_INTERVAL_MS = 60000;
export declare const AUTOSAVE_MAX_AGE_MS: number;
export declare function autosaveHash(post: PostWithExtras): string;
/**
 * Capture an autosave. Returns null when nothing changed since
 * `previous` (same slug/author/hash) so the editor does not
 * churn storage every interval.
 */
export declare function createAutosave(post: PostWithExtras, author: string, previous?: AutosaveRecord | null, now?: Date): AutosaveRecord | null;
/** Is an autosave due? Dirty + interval elapsed (or never saved). */
export declare function autosaveDue(lastSavedAt: string | null, dirty: boolean, now?: Date, intervalMs?: number): boolean;
export interface AutosaveConflict {
    conflict: boolean;
    message: string;
}
/**
 * A conflict means the saved post moved on after the autosave's
 * base and differs from the snapshot — restoring would undo
 * someone's saved work, so the owner must choose.
 */
export declare function autosaveConflict(post: PostWithExtras, autosave: AutosaveRecord): AutosaveConflict;
/**
 * Restore an autosave onto the post. Writing fields only: slug,
 * status and publishAt always come from the saved post, so an
 * autosave can never publish or reschedule anything.
 */
export declare function restoreAutosave<T extends PostWithExtras>(post: T, autosave: AutosaveRecord, options?: {
    force?: boolean;
    now?: Date;
}): T;
/** Keep the newest autosave per slug+author; drop stale ones. */
export declare function pruneAutosaves(records: AutosaveRecord[], now?: Date, maxAgeMs?: number): AutosaveRecord[];
/** Latest autosave for a post (optionally one author's), or null. */
export declare function latestAutosave(records: AutosaveRecord[], slug: string, author?: string): AutosaveRecord | null;
/** Tolerant read of persisted autosaves. */
export declare function parseAutosaves(value: unknown): AutosaveRecord[];
