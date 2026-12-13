/**
 * Kelik Studio — posts depth (parity): categories/tags as a
 * managed taxonomy, featured posts, scheduling helpers and
 * per-post revisions.
 *
 * Shared, browser-safe model for both Studios, built on the
 * existing post store (blog.ts). Revisions live in their own
 * typed store (`blog/revisions.json`) so restoring an old
 * version never rewrites history — a restore is itself saved
 * as a new revision. Scheduling stays enforced by blog.ts's
 * single visibility gate; helpers here only report what is
 * due/next so Studio can show it honestly.
 */
import type { Post } from "./blog.js";
export declare const REVISIONS_FILE = "blog/revisions.json";
export declare const MAX_REVISIONS_PER_POST = 25;
export interface TaxonomyTerm {
    name: string;
    slug: string;
    count: number;
    /** Slugs of posts using the term. */
    posts: string[];
}
export declare function termSlug(name: string): string;
export declare function listCategories(posts: Post[]): TaxonomyTerm[];
export declare function listTags(posts: Post[]): TaxonomyTerm[];
/** Rename a category/tag everywhere; merges if the target exists. */
export declare function renameTerm(posts: Post[], field: "categories" | "tags", from: string, to: string): {
    posts: Post[];
    changed: number;
};
/** Remove a category/tag from every post (posts themselves stay). */
export declare function deleteTerm(posts: Post[], field: "categories" | "tags", name: string): {
    posts: Post[];
    changed: number;
};
export declare function postsInTerm(posts: Post[], field: "categories" | "tags", name: string, now: Date): Post[];
export declare function featuredPosts(posts: Post[], now: Date): Post[];
export declare function setFeatured(posts: Post[], slug: string, featured: boolean): Post[];
export interface ScheduleReport {
    live: number;
    drafts: number;
    /** Posts in Trash (never counted as drafts or scheduled). */
    trashed: number;
    scheduled: {
        slug: string;
        title: string;
        publishAt: string;
    }[];
    /** Soonest future publish time, or null. */
    nextPublishAt: string | null;
}
export declare function scheduleReport(posts: Post[], now: Date): ScheduleReport;
/** Schedule (or unschedule) a post; publishing state is kept. */
export declare function schedulePost(posts: Post[], slug: string, publishAt: string | null): Post[];
export interface PostRevision {
    id: string;
    slug: string;
    savedAt: string;
    savedBy: string;
    /** Full post snapshot at save time. */
    post: Post;
}
export declare function parseRevisionsFile(raw: string | null): {
    revisions: PostRevision[];
    problems: string[];
};
export declare function serialiseRevisions(revisions: PostRevision[]): string;
/**
 * Record a revision of the post as saved. Identical consecutive
 * saves are skipped; each post keeps its newest
 * MAX_REVISIONS_PER_POST revisions.
 */
export declare function addPostRevision(revisions: PostRevision[], post: Post, savedBy: string, now?: Date): PostRevision[];
export declare function listPostRevisions(revisions: PostRevision[], slug: string): PostRevision[];
/**
 * Restore a revision into the post list. The restored post
 * keeps its current slug (web address never silently changes)
 * and the restore itself should be recorded via addPostRevision
 * by the caller, so history stays append-only.
 */
export declare function restorePostRevision(posts: Post[], revisions: PostRevision[], revisionId: string, now?: Date): {
    posts: Post[];
    restored: Post;
};
/** Plain-English diff summary between two post versions. */
export declare function revisionDiffSummary(before: Post, after: Post): string[];
