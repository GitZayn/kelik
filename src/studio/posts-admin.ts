/**
 * Kelik Studio — Posts admin depth: the mature-CMS list table
 * behaviour (search, status/category filters, bulk actions,
 * quick edit, permalink preview, editor validation) as one pure,
 * browser-safe model shared by both Studios.
 *
 * Built on the existing post shape (blog.ts): the stored status
 * is "draft" | "published" | "trash" (a future publishAt means
 * scheduled), in the server store and hosted Studio alike, so
 * both Studios offer the same real trash can.
 */

import type { Post, PostStatus } from "./blog.js";

export type AdminPostStatus = PostStatus;
export type AdminPost = Omit<Post, "status"> & { status: AdminPostStatus };
export type PostDisplayStatus = "live" | "scheduled" | "draft" | "trash";
export type BulkPostAction = "publish" | "draft" | "trash" | "restore" | "delete";

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function postDisplayStatus(post: AdminPost, now: Date): PostDisplayStatus {
  if (post.status === "trash") return "trash";
  if (post.status !== "published") return "draft";
  if (post.publishAt === null) return "live";
  const at = Date.parse(post.publishAt);
  return !Number.isNaN(at) && at <= now.getTime() ? "live" : "scheduled";
}

export const DISPLAY_STATUS_LABELS: Record<PostDisplayStatus, string> = {
  live: "Live",
  scheduled: "Scheduled",
  draft: "Draft",
  trash: "Trash",
};

/* ------------------------------------------------------------------ */
/* Search + filter (list table)                                        */
/* ------------------------------------------------------------------ */

/** Every whitespace-separated term must match somewhere (AND). */
export function searchPosts<T extends AdminPost>(posts: T[], query: string): T[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...posts];
  return posts.filter((post) => {
    const haystack = [
      post.title, post.slug, post.author, post.excerpt, post.body,
      post.categories.join(" "), post.tags.join(" "),
    ].join("\n").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export interface PostFilter {
  query?: string;
  /** Display status, or "all". Trash is hidden unless asked for. */
  status?: PostDisplayStatus | "all";
  category?: string;
  tag?: string;
  author?: string;
}

export function filterPosts<T extends AdminPost>(
  posts: T[],
  filter: PostFilter = {},
  now: Date = new Date(),
): T[] {
  const status = filter.status ?? "all";
  let shown = searchPosts(posts, filter.query ?? "");
  shown = shown.filter((post) => {
    const display = postDisplayStatus(post, now);
    if (status === "all") return display !== "trash";
    return display === status;
  });
  if (filter.category) {
    const wanted = filter.category.trim().toLowerCase();
    shown = shown.filter((p) => p.categories.some((c) => c.toLowerCase() === wanted));
  }
  if (filter.tag) {
    const wanted = filter.tag.trim().toLowerCase();
    shown = shown.filter((p) => p.tags.some((t) => t.toLowerCase() === wanted));
  }
  if (filter.author) {
    const wanted = filter.author.trim().toLowerCase();
    shown = shown.filter((p) => p.author.trim().toLowerCase() === wanted);
  }
  return shown;
}

/** Counts per display status, for the list-table filter links. */
export function postStatusCounts(
  posts: AdminPost[],
  now: Date = new Date(),
): Record<PostDisplayStatus | "all", number> {
  const counts: Record<PostDisplayStatus | "all", number> = {
    all: 0, live: 0, scheduled: 0, draft: 0, trash: 0,
  };
  for (const post of posts) {
    const display = postDisplayStatus(post, now);
    counts[display] += 1;
    if (display !== "trash") counts.all += 1;
  }
  return counts;
}

/* ------------------------------------------------------------------ */
/* Bulk actions                                                        */
/* ------------------------------------------------------------------ */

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
export function bulkPostAction<T extends AdminPost>(
  posts: T[],
  slugs: string[],
  action: BulkPostAction,
  now: Date = new Date(),
): BulkResult<T> {
  const selected = [...new Set(slugs.map((s) => s.trim()).filter(Boolean))];
  if (selected.length === 0) throw new Error("Tick at least one post first.");
  const known = new Set(posts.map((p) => p.slug));
  const missing = selected.filter((slug) => !known.has(slug));
  const wanted = new Set(selected.filter((slug) => known.has(slug)));
  const changed: string[] = [];
  const stamp = now.toISOString();

  if (action === "delete") {
    const next = posts.filter((post) => {
      if (!wanted.has(post.slug)) return true;
      changed.push(post.slug);
      return false;
    });
    return { posts: next, changed, missing };
  }

  const next = posts.map((post) => {
    if (!wanted.has(post.slug)) return post;
    changed.push(post.slug);
    const untrashed = (patch: Partial<AdminPost>): T => {
      const nextPost: T = { ...post, ...patch, updatedAt: stamp };
      delete nextPost.trashedAt;
      return nextPost;
    };
    switch (action) {
      case "publish":
        return untrashed({ status: "published", publishAt: null });
      case "draft":
        return untrashed({ status: "draft" });
      case "trash":
        return {
          ...post, status: "trash" as const,
          trashedAt: post.status === "trash" && post.trashedAt ? post.trashedAt : stamp,
          updatedAt: stamp,
        };
      case "restore":
        return untrashed({ status: "draft" });
    }
  });
  return { posts: next, changed, missing };
}

/** Plain-English risk lines for the bulk confirm dialog. */
export function bulkActionRiskLines(action: BulkPostAction, count: number): string[] {
  const noun = count === 1 ? "post" : "posts";
  switch (action) {
    case "publish":
      return [
        `${count} ${noun} will go live straight away (any future schedule is cleared).`,
        "Visitors and search engines can see them once you publish the site.",
      ];
    case "draft":
      return [
        `${count} ${noun} will become private drafts.`,
        "Once you publish the site, visitors following old links will get a not-found page.",
      ];
    case "trash":
      return [
        `${count} ${noun} will move to Trash and stop showing on the site.`,
        "You can restore them from Trash until you delete them for good.",
      ];
    case "restore":
      return [`${count} ${noun} will move back to Drafts. They stay private until you publish them.`];
    case "delete":
      return [
        `${count} ${noun} will be deleted for good. This cannot be undone.`,
        "Visitors following old links will get a not-found page.",
      ];
  }
}

/* ------------------------------------------------------------------ */
/* Quick edit                                                          */
/* ------------------------------------------------------------------ */

export interface QuickEditPatch {
  title?: string;
  slug?: string;
  status?: AdminPostStatus;
  categories?: string[];
  tags?: string[];
}

function cleanTerms(terms: string[] | undefined, label: string): string[] | undefined {
  if (terms === undefined) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of terms) {
    const term = String(raw).trim().replace(/\s+/g, " ");
    const key = term.toLowerCase();
    if (term === "" || seen.has(key)) continue;
    seen.add(key);
    out.push(term);
  }
  if (out.length > 10) throw new Error(`Use at most 10 ${label} per post.`);
  return out;
}

/** Row-level quick edit: title, slug, status, categories, tags. */
export function quickEditPost<T extends AdminPost>(
  posts: T[],
  slug: string,
  patch: QuickEditPatch,
  now: Date = new Date(),
): { posts: T[]; post: T } {
  const current = posts.find((p) => p.slug === slug);
  if (!current) throw new Error("That post was not found.");
  const title = patch.title === undefined ? current.title : patch.title.trim();
  if (title === "") throw new Error("Give the post a title first.");
  if (title.length > 200) throw new Error("The title is over 200 characters — shorten it.");
  const nextSlug = patch.slug === undefined ? current.slug : patch.slug.trim().toLowerCase();
  if (!SLUG_PATTERN.test(nextSlug)) {
    throw new Error(`The web address "${nextSlug}" can only use lowercase letters, numbers and hyphens.`);
  }
  const clash = posts.find((p) => p.slug === nextSlug && p.slug !== slug);
  if (clash) throw new Error(`Another post ("${clash.title}") already uses the web address "${nextSlug}".`);
  const status = patch.status ?? current.status;
  if (status !== "draft" && status !== "published" && status !== "trash") {
    throw new Error("That status was not understood.");
  }
  const post: T = {
    ...current,
    title,
    slug: nextSlug,
    status,
    categories: cleanTerms(patch.categories, "categories") ?? current.categories,
    tags: cleanTerms(patch.tags, "tags") ?? current.tags,
    updatedAt: now.toISOString(),
  };
  if (status === "trash") {
    if (current.status !== "trash" || !current.trashedAt) post.trashedAt = now.toISOString();
  } else {
    delete post.trashedAt;
  }
  return { posts: posts.map((p) => (p.slug === slug ? post : p)), post };
}

/* ------------------------------------------------------------------ */
/* Permalink preview                                                   */
/* ------------------------------------------------------------------ */

export type PermalinkStructureId = "postname" | "date-postname" | "plain";

/**
 * The address a post will live at. Mirrors blog.ts postPath for
 * the default structure; date-postname carries the publish (or
 * last-updated) year/month. siteUrl, when given, makes it full.
 */
export function postPermalink(
  post: Pick<AdminPost, "slug" | "publishAt" | "updatedAt">,
  options: { siteUrl?: string; structure?: PermalinkStructureId } = {},
): string {
  const slug = post.slug.trim() || "post";
  let path: string;
  if (options.structure === "date-postname") {
    const when = new Date(post.publishAt ?? post.updatedAt ?? "");
    const valid = !Number.isNaN(when.getTime());
    const year = valid ? when.getUTCFullYear() : new Date().getUTCFullYear();
    const month = String(valid ? when.getUTCMonth() + 1 : new Date().getUTCMonth() + 1).padStart(2, "0");
    path = `blog/${year}/${month}/${slug}.html`;
  } else if (options.structure === "plain") {
    path = `blog/${slug}.html`;
  } else {
    path = `blog/${slug}.html`;
  }
  const base = (options.siteUrl ?? "").trim().replace(/\/+$/, "");
  return base === "" ? path : `${base}/${path}`;
}

/* ------------------------------------------------------------------ */
/* Full editor validation                                              */
/* ------------------------------------------------------------------ */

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
export function validatePostEditor(
  input: PostEditorInput,
  existing: AdminPost[] = [],
  originalSlug = "",
): PostEditorProblem[] {
  const problems: PostEditorProblem[] = [];
  const title = (input.title ?? "").trim();
  if (title === "") problems.push({ field: "title", plain: "Give the post a title first." });
  if (title.length > 200) {
    problems.push({ field: "title", plain: "The title is over 200 characters — shorten it." });
  }
  const slug = (input.slug ?? "").trim();
  if (slug !== "" && !SLUG_PATTERN.test(slug)) {
    problems.push({
      field: "slug",
      plain: `The web address "${slug}" can only use lowercase letters, numbers and hyphens.`,
    });
  }
  if (slug !== "") {
    const clash = existing.find((p) => p.slug === slug && p.slug !== originalSlug);
    if (clash) {
      problems.push({
        field: "slug",
        plain: `Another post ("${clash.title}") already uses the web address "${slug}".`,
      });
    }
  }
  if ((input.body ?? "").length > 50000) {
    problems.push({ field: "body", plain: "The post is over 50,000 characters — split it into two posts." });
  }
  if ((input.excerpt ?? "").trim().length > 500) {
    problems.push({ field: "excerpt", plain: "The summary is over 500 characters — shorten it." });
  }
  if ((input.categories ?? []).length > 10) {
    problems.push({ field: "categories", plain: "Use at most 10 categories per post." });
  }
  if ((input.tags ?? []).length > 10) {
    problems.push({ field: "tags", plain: "Use at most 10 tags per post." });
  }
  const cover = (input.cover ?? "").trim();
  if (cover !== "" && !/^(assets|images)\//.test(cover) && !/^https:\/\//.test(cover)) {
    problems.push({ field: "cover", plain: "Pick the featured image from the media library." });
  }
  if (input.status !== "draft" && input.status !== "published" && input.status !== "trash") {
    problems.push({ field: "status", plain: "That status was not understood." });
  }
  const publishAt = input.publishAt ?? null;
  if (publishAt !== null && publishAt !== "" && Number.isNaN(Date.parse(publishAt))) {
    problems.push({ field: "publishAt", plain: "The publish date is not a valid date." });
  }
  if (input.status === "published" && cover !== "" && (input.coverAlt ?? "").trim() === "") {
    problems.push({
      field: "coverAlt",
      plain: "Describe the featured image (alt text) before publishing — screen readers and search engines need it.",
    });
  }
  if ((input.seoTitle ?? "").length > 200) {
    problems.push({ field: "seoTitle", plain: "The search title is over 200 characters." });
  }
  if ((input.seoDescription ?? "").length > 500) {
    problems.push({ field: "seoDescription", plain: "The search description is over 500 characters." });
  }
  return problems;
}
