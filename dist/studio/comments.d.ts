/**
 * Kelik Studio — comments with moderation (parity depth).
 *
 * One shared, browser-safe model for both Studios. Comments are
 * a typed store (`blog/comments.json`, beside the post store)
 * so they travel with export/import and history snapshots.
 * Nothing a visitor writes is ever rendered as HTML by this
 * module — bodies are plain text, links are counted for spam
 * scoring, and only "approved" comments are public. The single
 * public gate is `publicComments`; drafts of moderation
 * (pending/spam/trash) never leak through it.
 */
export declare const COMMENTS_FILE = "blog/comments.json";
export type CommentStatus = "pending" | "approved" | "spam" | "trash";
export interface SiteComment {
    id: string;
    /** Post slug the comment belongs to. */
    postSlug: string;
    /** Parent comment id for replies, "" for top-level. */
    parentId: string;
    author: string;
    email: string;
    body: string;
    status: CommentStatus;
    createdAt: string;
    /** Why the spam check held it ("" when clean). */
    spamReason: string;
}
export interface CommentSettings {
    /** Hold every new comment for approval. */
    holdAll: boolean;
    /** Hold comments with more than this many links. */
    maxLinks: number;
    /** Words that send a comment straight to spam (lowercase). */
    blockedWords: string[];
    /** Close comments on posts older than this many days (0 = never). */
    closeAfterDays: number;
}
export declare const COMMENT_SETTINGS_DEFAULTS: CommentSettings;
export interface CommentStore {
    settings: CommentSettings;
    comments: SiteComment[];
}
export declare function emptyCommentStore(): CommentStore;
export declare function parseCommentsFile(raw: string | null): {
    store: CommentStore;
    problems: string[];
};
export declare function serialiseComments(store: CommentStore): string;
export declare function countLinks(body: string): number;
/**
 * Plain, explainable spam scoring — every hold names its reason
 * so moderation is never a black box. Returns "" when clean.
 */
export declare function spamReasonFor(input: {
    author: string;
    email: string;
    body: string;
}, settings: CommentSettings, existing: SiteComment[]): string;
export declare function newCommentId(now: Date): string;
export declare function submitComment(store: CommentStore, input: {
    postSlug: string;
    parentId?: string;
    author: string;
    email: string;
    body: string;
    /** Honeypot field: humans leave it empty. */
    website?: string;
    postPublishedAt?: string | null;
}, now?: Date): SiteComment;
export type ModerationAction = "approve" | "hold" | "spam" | "trash" | "restore" | "delete";
/** Moderate one comment. Delete only works from trash (two-step). */
export declare function moderateComment(store: CommentStore, id: string, action: ModerationAction): SiteComment | null;
/** Bulk moderation; returns how many comments actually changed. */
export declare function moderateComments(store: CommentStore, ids: string[], action: ModerationAction): number;
/** Empty the trash for good. */
export declare function emptyCommentTrash(store: CommentStore): number;
export declare function commentCounts(store: CommentStore): Record<CommentStatus, number>;
export declare function listComments(store: CommentStore, filter?: {
    status?: CommentStatus | "all";
    postSlug?: string;
    query?: string;
}): SiteComment[];
/**
 * The public gate: approved comments for one post, threaded
 * (replies nested under their parent), emails never included.
 */
export interface PublicComment {
    id: string;
    author: string;
    body: string;
    createdAt: string;
    replies: PublicComment[];
}
export declare function publicComments(store: CommentStore, postSlug: string): PublicComment[];
export declare function updateCommentSettings(store: CommentStore, patch: Partial<CommentSettings>): CommentSettings;
