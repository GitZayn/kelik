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

// Visibility mirrors blog.ts's single gate (kept local so this
// module stays browser-safe; blog.ts itself is server-side).
function isVisiblePost(post: Post, now: Date): boolean {
  if (post.status !== "published") return false;
  if (post.publishAt === null) return true;
  const at = Date.parse(post.publishAt);
  return !Number.isNaN(at) && at <= now.getTime();
}

function displayStatus(post: Post, now: Date): "draft" | "scheduled" | "live" | "trash" {
  if (post.status === "trash") return "trash";
  if (post.status !== "published") return "draft";
  return isVisiblePost(post, now) ? "live" : "scheduled";
}

export const REVISIONS_FILE = "blog/revisions.json";
export const MAX_REVISIONS_PER_POST = 25;

/* ------------------------------------------------------------------ */
/* Taxonomy (categories + tags)                                        */
/* ------------------------------------------------------------------ */

export interface TaxonomyTerm {
  name: string;
  slug: string;
  count: number;
  /** Slugs of posts using the term. */
  posts: string[];
}

export function termSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "term";
}

function taxonomy(posts: Post[], field: "categories" | "tags"): TaxonomyTerm[] {
  const byKey = new Map<string, TaxonomyTerm>();
  for (const post of posts) {
    // Trashed posts do not count towards a term (rename/delete
    // below still apply to them, so a restore stays consistent).
    if (post.status === "trash") continue;
    for (const name of post[field]) {
      const key = name.toLowerCase();
      const term = byKey.get(key) ?? { name, slug: termSlug(name), count: 0, posts: [] };
      term.count += 1;
      term.posts.push(post.slug);
      byKey.set(key, term);
    }
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function listCategories(posts: Post[]): TaxonomyTerm[] {
  return taxonomy(posts, "categories");
}

export function listTags(posts: Post[]): TaxonomyTerm[] {
  return taxonomy(posts, "tags");
}

/** Rename a category/tag everywhere; merges if the target exists. */
export function renameTerm(
  posts: Post[],
  field: "categories" | "tags",
  from: string,
  to: string,
): { posts: Post[]; changed: number } {
  const target = to.trim().replace(/\s+/g, " ");
  if (target === "" || target.length > 60) throw new Error("Give the new name (up to 60 characters).");
  let changed = 0;
  const next = posts.map((post) => {
    if (!post[field].some((t) => t.toLowerCase() === from.trim().toLowerCase())) return post;
    changed += 1;
    const seen = new Set<string>();
    const terms: string[] = [];
    for (const term of post[field]) {
      const value = term.toLowerCase() === from.trim().toLowerCase() ? target : term;
      const key = value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      terms.push(value);
    }
    return { ...post, [field]: terms };
  });
  if (changed === 0) throw new Error(`No post uses "${from}" — nothing to rename.`);
  return { posts: next, changed };
}

/** Remove a category/tag from every post (posts themselves stay). */
export function deleteTerm(
  posts: Post[],
  field: "categories" | "tags",
  name: string,
): { posts: Post[]; changed: number } {
  let changed = 0;
  const next = posts.map((post) => {
    const terms = post[field].filter((t) => t.toLowerCase() !== name.trim().toLowerCase());
    if (terms.length === post[field].length) return post;
    changed += 1;
    return { ...post, [field]: terms };
  });
  if (changed === 0) throw new Error(`No post uses "${name}" — nothing to remove.`);
  return { posts: next, changed };
}

export function postsInTerm(posts: Post[], field: "categories" | "tags", name: string, now: Date): Post[] {
  return posts.filter(
    (p) => isVisiblePost(p, now) && p[field].some((t) => t.toLowerCase() === name.trim().toLowerCase()),
  );
}

/* ------------------------------------------------------------------ */
/* Featured + scheduling                                               */
/* ------------------------------------------------------------------ */

export function featuredPosts(posts: Post[], now: Date): Post[] {
  return posts.filter((p) => p.featured && isVisiblePost(p, now));
}

export function setFeatured(posts: Post[], slug: string, featured: boolean): Post[] {
  const target = posts.find((p) => p.slug === slug);
  if (!target) throw new Error("That post was not found.");
  return posts.map((p) => (p.slug === slug ? { ...p, featured } : p));
}

export interface ScheduleReport {
  live: number;
  drafts: number;
  /** Posts in Trash (never counted as drafts or scheduled). */
  trashed: number;
  scheduled: { slug: string; title: string; publishAt: string }[];
  /** Soonest future publish time, or null. */
  nextPublishAt: string | null;
}

export function scheduleReport(posts: Post[], now: Date): ScheduleReport {
  const scheduled = posts
    .filter((p) => displayStatus(p, now) === "scheduled" && p.publishAt !== null)
    .map((p) => ({ slug: p.slug, title: p.title, publishAt: p.publishAt as string }))
    .sort((a, b) => a.publishAt.localeCompare(b.publishAt));
  return {
    live: posts.filter((p) => displayStatus(p, now) === "live").length,
    drafts: posts.filter((p) => displayStatus(p, now) === "draft").length,
    trashed: posts.filter((p) => displayStatus(p, now) === "trash").length,
    scheduled,
    nextPublishAt: scheduled[0]?.publishAt ?? null,
  };
}

/** Schedule (or unschedule) a post; publishing state is kept. */
export function schedulePost(posts: Post[], slug: string, publishAt: string | null): Post[] {
  const target = posts.find((p) => p.slug === slug);
  if (!target) throw new Error("That post was not found.");
  if (target.status === "trash") {
    throw new Error("That post is in Trash. Restore it to Drafts first, then schedule it.");
  }
  if (publishAt !== null && Number.isNaN(Date.parse(publishAt))) {
    throw new Error("That publish date is not a valid date.");
  }
  return posts.map((p) =>
    p.slug === slug
      ? { ...p, publishAt, status: publishAt !== null ? ("published" as const) : p.status }
      : p,
  );
}

/* ------------------------------------------------------------------ */
/* Revisions                                                           */
/* ------------------------------------------------------------------ */

export interface PostRevision {
  id: string;
  slug: string;
  savedAt: string;
  savedBy: string;
  /** Full post snapshot at save time. */
  post: Post;
}

export function parseRevisionsFile(raw: string | null): { revisions: PostRevision[]; problems: string[] } {
  if (raw === null || raw.trim() === "") return { revisions: [], problems: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { revisions: [], problems: ["The post revision store (blog/revisions.json) is not valid JSON."] };
  }
  const list = parsed !== null && typeof parsed === "object" && Array.isArray((parsed as { revisions?: unknown }).revisions)
    ? ((parsed as { revisions: unknown[] }).revisions)
    : null;
  if (list === null) {
    return { revisions: [], problems: ["The post revision store (blog/revisions.json) must be an object with a \"revisions\" list."] };
  }
  const revisions: PostRevision[] = [];
  for (const entry of list) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) continue;
    const r = entry as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.slug !== "string" || r.post === null || typeof r.post !== "object") continue;
    revisions.push({
      id: r.id,
      slug: r.slug,
      savedAt: typeof r.savedAt === "string" ? r.savedAt : "",
      savedBy: typeof r.savedBy === "string" ? r.savedBy : "",
      post: r.post as Post,
    });
  }
  return { revisions, problems: [] };
}

export function serialiseRevisions(revisions: PostRevision[]): string {
  const sorted = [...revisions].sort((a, b) => a.savedAt.localeCompare(b.savedAt) || a.id.localeCompare(b.id));
  return `${JSON.stringify({ revisions: sorted }, null, 2)}\n`;
}

let revisionCounter = 0;

/**
 * Record a revision of the post as saved. Identical consecutive
 * saves are skipped; each post keeps its newest
 * MAX_REVISIONS_PER_POST revisions.
 */
export function addPostRevision(
  revisions: PostRevision[],
  post: Post,
  savedBy: string,
  now = new Date(),
): PostRevision[] {
  const mine = revisions.filter((r) => r.slug === post.slug);
  const latest = mine[mine.length - 1];
  if (latest && JSON.stringify(latest.post) === JSON.stringify(post)) return revisions;
  revisionCounter += 1;
  const revision: PostRevision = {
    id: `r-${now.getTime().toString(36)}-${revisionCounter.toString(36)}`,
    slug: post.slug,
    savedAt: now.toISOString(),
    savedBy,
    post: { ...post, categories: [...post.categories], tags: [...post.tags] },
  };
  const next = [...revisions, revision];
  const mineNext = next.filter((r) => r.slug === post.slug);
  if (mineNext.length <= MAX_REVISIONS_PER_POST) return next;
  const drop = new Set(mineNext.slice(0, mineNext.length - MAX_REVISIONS_PER_POST).map((r) => r.id));
  return next.filter((r) => !drop.has(r.id));
}

export function listPostRevisions(revisions: PostRevision[], slug: string): PostRevision[] {
  return revisions
    .filter((r) => r.slug === slug)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt) || b.id.localeCompare(a.id));
}

/**
 * Restore a revision into the post list. The restored post
 * keeps its current slug (web address never silently changes)
 * and the restore itself should be recorded via addPostRevision
 * by the caller, so history stays append-only.
 */
export function restorePostRevision(
  posts: Post[],
  revisions: PostRevision[],
  revisionId: string,
  now = new Date(),
): { posts: Post[]; restored: Post } {
  const revision = revisions.find((r) => r.id === revisionId);
  if (!revision) throw new Error("That revision was not found.");
  const current = posts.find((p) => p.slug === revision.slug);
  if (!current) throw new Error("That post no longer exists, so its revision cannot be restored.");
  const restored: Post = {
    ...revision.post,
    slug: current.slug,
    categories: [...(revision.post.categories ?? [])],
    tags: [...(revision.post.tags ?? [])],
    updatedAt: now.toISOString(),
  };
  // Trash is sticky across a revision restore: restoring an old
  // version never resurrects a trashed post live, and restoring
  // a snapshot taken in Trash never trashes a live post. Moving
  // in/out of Trash is its own explicit action.
  if (current.status === "trash" || revision.post.status === "trash") {
    restored.status = current.status;
    if (current.status === "trash") {
      if (current.trashedAt !== undefined) restored.trashedAt = current.trashedAt;
      else delete restored.trashedAt;
    } else {
      delete restored.trashedAt;
    }
  }
  return { posts: posts.map((p) => (p.slug === current.slug ? restored : p)), restored };
}

/** Plain-English diff summary between two post versions. */
export function revisionDiffSummary(before: Post, after: Post): string[] {
  const changes: string[] = [];
  const fields: [keyof Post, string][] = [
    ["title", "Title"], ["body", "Text"], ["excerpt", "Summary"],
    ["cover", "Cover photo"], ["coverAlt", "Cover description"],
    ["author", "Author"], ["status", "Status"], ["publishAt", "Publish date"],
    ["seoTitle", "Search title"], ["seoDescription", "Search description"],
    ["featured", "Featured"],
  ];
  for (const [field, label] of fields) {
    if (String(before[field] ?? "") !== String(after[field] ?? "")) changes.push(`${label} changed`);
  }
  if (before.categories.join(",") !== after.categories.join(",")) changes.push("Categories changed");
  if (before.tags.join(",") !== after.tags.join(",")) changes.push("Tags changed");
  return changes.length > 0 ? changes : ["No visible changes"];
}
