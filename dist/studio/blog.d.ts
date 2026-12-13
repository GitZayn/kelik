/**
 * Kelik Studio — Blog CMS (spec 3.13, Studio Power Pack).
 *
 * Posts, Kelik-style: posts are a typed
 * collection (`blog/posts.json`, validated against the post
 * schema below — the same discipline as DATA FIELDs), and the
 * build generates real Kelik pages from them: a blog index
 * (DATA + BIND over the visible posts) and one page per visible
 * post, each compiled and proof-verified like every other page.
 * An RSS feed is generated from the same visible set.
 *
 * Scheduling is enforced by construction: draft and
 * future-scheduled posts are never written into generated
 * sources, the RSS feed or the live-data payload. The single
 * visibility gate is `isVisiblePost`; every output path goes
 * through it, and `assertNoUnpublishedLeak` re-checks publish
 * payloads (KL3136) so a future refactor cannot silently leak.
 *
 * Post bodies use a small, safe formatting subset (paragraphs,
 * ## headings, - lists, > quotes, links, images, code fences).
 * Everything renders through Kelik text nodes — post content is
 * data, never HTML — so a post cannot inject markup.
 */
import type { KelikProject, ProjectBlog } from "../project.js";
import type { FileProvider } from "../editor/model.js";
import type { LiveRow } from "../live/model.js";
export declare const POSTS_FILE = "blog/posts.json";
export declare const BLOG_INDEX_FILE = "src/blog.kelik";
export declare const BLOG_PLACEHOLDER = "assets/blog-placeholder.svg";
/**
 * Stored post status. "trash" is a real server-side status:
 * trashed posts stay in the store (recoverable via restore)
 * but are never visible, scheduled or counted as drafts.
 * Older stores without "trash" load unchanged.
 */
export type PostStatus = "draft" | "published" | "trash";
export interface Post {
    slug: string;
    title: string;
    /** Body in the safe formatting subset (see bodyToKelikLines). */
    body: string;
    excerpt: string;
    /** Media-library path (assets/…) or "" for the placeholder. */
    cover: string;
    coverAlt: string;
    categories: string[];
    tags: string[];
    author: string;
    status: PostStatus;
    /** ISO datetime the post goes live; null = immediately when published. */
    publishAt: string | null;
    seoTitle: string;
    seoDescription: string;
    updatedAt: string;
    /** Featured posts sort first on the blog index and in feeds. */
    featured?: boolean;
    /** ISO datetime the post entered Trash; absent unless trashed. */
    trashedAt?: string;
}
export interface BlogProblem {
    code: "KL3132" | "KL3133";
    severity: "error" | "warning";
    plain: string;
    slug?: string;
}
export declare const SLUG_PATTERN: RegExp;
export declare function slugifyPost(title: string): string;
/**
 * Parse + validate the post store. Invalid published posts are
 * errors (they would reach the site); incomplete drafts are
 * warnings. Unknown fields are errors — the store is typed.
 */
export declare function parsePostsFile(raw: string | null): {
    posts: Post[];
    problems: BlogProblem[];
};
/** Serialise the post store deterministically (sorted by slug). */
export declare function serialisePosts(posts: Post[]): string;
/**
 * Validate one post submitted through the Studio API. Throws
 * EditorError with a plain message on the first problem.
 */
export declare function validatePostForSave(input: Record<string, unknown>, existing: Post[], now: Date): Post;
export declare function isVisiblePost(post: Post, now: Date): boolean;
export type DisplayStatus = "draft" | "scheduled" | "live" | "trash";
export declare function displayStatus(post: Post, now: Date): DisplayStatus;
/** Counts per display status (trash counted separately, never as drafts). */
export declare function postDisplayCounts(posts: Post[], now: Date): Record<DisplayStatus | "all", number>;
/**
 * Move a post to Trash. It stops showing on the site at once
 * (the visibility gate never passes trash) but stays in the
 * store, schedule date included, until restored or deleted.
 * Trashing an already-trashed post is a no-op.
 */
export declare function movePostToTrash(posts: Post[], slug: string, now: Date): Post[];
/**
 * Restore a trashed post to Drafts. It stays private until
 * published again — restoring never puts a post straight back
 * live, even if it was published when trashed.
 */
export declare function restoreTrashedPost(posts: Post[], slug: string, now: Date): Post[];
/**
 * Delete a post for good. Two-step, like comments: only a
 * post already in Trash can be deleted permanently.
 */
export declare function deleteTrashedPost(posts: Post[], slug: string): Post[];
/** Delete every trashed post for good; returns how many went. */
export declare function emptyPostTrash(posts: Post[]): {
    posts: Post[];
    removed: number;
};
export declare function visiblePosts(posts: Post[], now: Date): Post[];
/** The public path of a post page, e.g. "blog/my-post.html". */
export declare function postPath(post: Post): string;
export declare function postFile(post: Post): string;
export declare function dateLabel(iso: string | null, fallbackIso: string): string;
/**
 * Display row for the DATA mirror / live payload (visible posts
 * only). Cover and URL are relative to the blog index page,
 * where the cards render.
 */
export declare function postDisplayRow(post: Post, blog?: ProjectBlog): LiveRow;
export declare function excerptFromBody(body: string): string;
/**
 * KL3136 guard: a publish payload (live rows / RSS items) must
 * contain visible posts only. Throws EditorError when a draft
 * or future-scheduled slug is present.
 */
export declare function assertNoUnpublishedLeak(slugs: string[], posts: Post[], now: Date): void;
/** Page-relative path from one site path to another. */
export declare function relFrom(fromPath: string, toPath: string): string;
/**
 * Convert a post body (safe formatting subset) into Kelik body
 * lines. Supported: paragraphs, ## / ### headings, - lists,
 * > quotes, [links](url), ![alt](src) images, ``` code fences.
 * Everything else is literal text.
 */
export declare function bodyToKelikLines(body: string, pagePath?: string): string[];
export declare function renderRss(project: KelikProject, files: FileProvider, blog: ProjectBlog, visible: Post[]): string;
/** Branded placeholder cover (SVG) for posts without a photo. */
export declare function blogPlaceholderSvg(siteName: string, brand: string, ink: string): string;
export interface PreparedBlog {
    /** Project with blog pages added (index nav-visible, posts hidden). */
    project: KelikProject;
    /** Overlay provider serving generated blog sources. */
    files: FileProvider;
    /** Extra dist files (RSS, placeholder, regenerated sitemap). */
    extraFiles: Record<string, string>;
    problems: BlogProblem[];
    posts: Post[];
    visible: Post[];
    /** Visible display rows for the live-data payload. */
    liveRows: LiveRow[];
    rssPath: string;
}
/**
 * Prepare the blog for a build/publish: validate posts, generate
 * the index + post pages for visible posts only, and return the
 * augmented project + overlay files + extra dist files. Returns
 * null when the blog is not enabled.
 */
export declare function prepareBlog(project: KelikProject, files: FileProvider, now: Date): PreparedBlog | null;
