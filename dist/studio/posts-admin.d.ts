/**
 * Kelik Studio — Posts admin depth: the mature-CMS list table
 * behaviour (search, status/category filters, bulk actions,
 * quick edit, permalink preview, editor validation) as one pure,
 * browser-safe model shared by both Studios.
 *
 * Built on the existing post shape (blog.ts). The stored status
 * there is only "draft" | "published" (a future publishAt means
 * scheduled); this model adds "trash" as an admin-only status so
 * hosted Studio (local posts state) can offer a real trash can.
 * Editor Studio's server store has no trash status yet — its UI
 * labels that limit and maps trash to draft (recoverable), it
 * never fakes a server-side trash. See the Posts screens.
 */
import type { Post } from "./blog.js";
export type AdminPostStatus = "draft" | "published" | "trash";
export type AdminPost = Omit<Post, "status"> & {
    status: AdminPostStatus;
};
export type PostDisplayStatus = "live" | "scheduled" | "draft" | "trash";
export type BulkPostAction = "publish" | "draft" | "trash" | "restore" | "delete";
export declare const SLUG_PATTERN: RegExp;
export declare function postDisplayStatus(post: AdminPost, now: Date): PostDisplayStatus;
export declare const DISPLAY_STATUS_LABELS: Record<PostDisplayStatus, string>;
/** Every whitespace-separated term must match somewhere (AND). */
export declare function searchPosts<T extends AdminPost>(posts: T[], query: string): T[];
export interface PostFilter {
    query?: string;
    /** Display status, or "all". Trash is hidden unless asked for. */
    status?: PostDisplayStatus | "all";
    category?: string;
    tag?: string;
    author?: string;
}
export declare function filterPosts<T extends AdminPost>(posts: T[], filter?: PostFilter, now?: Date): T[];
/** Counts per display status, for the list-table filter links. */
export declare function postStatusCounts(posts: AdminPost[], now?: Date): Record<PostDisplayStatus | "all", number>;
export interface BulkResult<T extends AdminPost> {
    posts: T[];
    /** Slugs actually changed (or removed, for delete). */
    changed: string[];
    /** Selected slugs that do not exist. */
    missing: string[];
}
/**
 * Apply one bulk action to the selected posts. Publish means
 * publish now (a future schedule is cleared); draft/trash keep
 * the schedule date so restoring does not lose it; restore moves
 * trash back to draft; delete removes the posts for good.
 */
export declare function bulkPostAction<T extends AdminPost>(posts: T[], slugs: string[], action: BulkPostAction, now?: Date): BulkResult<T>;
/** Plain-English risk lines for the bulk confirm dialog. */
export declare function bulkActionRiskLines(action: BulkPostAction, count: number): string[];
export interface QuickEditPatch {
    title?: string;
    slug?: string;
    status?: AdminPostStatus;
    categories?: string[];
    tags?: string[];
}
/** Row-level quick edit: title, slug, status, categories, tags. */
export declare function quickEditPost<T extends AdminPost>(posts: T[], slug: string, patch: QuickEditPatch, now?: Date): {
    posts: T[];
    post: T;
};
export type PermalinkStructureId = "postname" | "date-postname" | "plain";
/**
 * The address a post will live at. Mirrors blog.ts postPath for
 * the default structure; date-postname carries the publish (or
 * last-updated) year/month. siteUrl, when given, makes it full.
 */
export declare function postPermalink(post: Pick<AdminPost, "slug" | "publishAt" | "updatedAt">, options?: {
    siteUrl?: string;
    structure?: PermalinkStructureId;
}): string;
export interface PostEditorInput {
    title: string;
    slug: string;
    body?: string;
    excerpt?: string;
    /** Featured image path (media library) or "". */
    cover?: string;
    coverAlt?: string;
    categories?: string[];
    tags?: string[];
    author?: string;
    status: AdminPostStatus;
    /** ISO datetime, or null/"" for no schedule. */
    publishAt?: string | null;
    seoTitle?: string;
    seoDescription?: string;
}
export interface PostEditorProblem {
    field: string;
    plain: string;
}
/**
 * Validate the full post editor before save. Returns every
 * problem in plain English (empty list = good to save) instead
 * of throwing on the first, so the form can show them together.
 * `existing` + `originalSlug` catch slug clashes on rename.
 */
export declare function validatePostEditor(input: PostEditorInput, existing?: AdminPost[], originalSlug?: string): PostEditorProblem[];
