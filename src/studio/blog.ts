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

import type { KelikProject, ProjectBlog, ProjectPageEntry } from "../project.js";
import type { FileProvider } from "../editor/model.js";
import { buildSiteModel, overlayProvider } from "../editor/model.js";
import { EditorError } from "../editor/edits.js";
import type { LiveRow } from "../live/model.js";
import { THEME_PRESETS, resolveThemePalette } from "./themes.js";
import { themeClassSpecs, themeStylesBlockText } from "./theme-apply.js";
import { COMMENTS_FILE, parseCommentsFile, publicComments, type PublicComment } from "./comments.js";
import { globalCssLines } from "../global-css.js";
import { cleanAbsoluteUrl, cleanPagePath } from "../urls.js";

export const POSTS_FILE = "blog/posts.json";
export const BLOG_INDEX_FILE = "src/blog.kelik";
export const BLOG_PLACEHOLDER = "assets/blog-placeholder.svg";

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

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugifyPost(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug === "" ? "post" : slug;
}

function isIsoDateTime(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.test(value) &&
    !Number.isNaN(Date.parse(value));
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of value) {
    if (typeof v !== "string") continue;
    const item = v.trim().replace(/\s+/g, " ");
    const key = item.toLowerCase();
    if (item === "" || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Normalise one raw post object into a Post (no validation). */
function normalisePost(raw: Record<string, unknown>): Post {
  const publishAt = typeof raw.publishAt === "string" && raw.publishAt.trim() !== "" ? raw.publishAt.trim() : null;
  const trashedAt = typeof raw.trashedAt === "string" && raw.trashedAt.trim() !== "" ? raw.trashedAt.trim() : null;
  const post: Post = {
    slug: asString(raw.slug).trim(),
    title: asString(raw.title).trim(),
    body: asString(raw.body),
    excerpt: asString(raw.excerpt).trim(),
    cover: asString(raw.cover).trim(),
    coverAlt: asString(raw.coverAlt).trim(),
    categories: asStringList(raw.categories),
    tags: asStringList(raw.tags),
    author: asString(raw.author).trim(),
    status: raw.status === "published" ? "published" : raw.status === "trash" ? "trash" : "draft",
    publishAt,
    seoTitle: asString(raw.seoTitle).trim(),
    seoDescription: asString(raw.seoDescription).trim(),
    updatedAt: asString(raw.updatedAt).trim(),
    featured: raw.featured === true,
  };
  // trashedAt only rides along on trashed posts, so older
  // stores round-trip without gaining a new field everywhere.
  if (post.status === "trash" && trashedAt !== null) post.trashedAt = trashedAt;
  return post;
}

const POST_FIELDS = new Set([
  "slug", "title", "body", "excerpt", "cover", "coverAlt", "categories",
  "tags", "author", "status", "publishAt", "seoTitle", "seoDescription", "updatedAt", "featured",
  "trashedAt",
]);

/**
 * Parse + validate the post store. Invalid published posts are
 * errors (they would reach the site); incomplete drafts are
 * warnings. Unknown fields are errors — the store is typed.
 */
export function parsePostsFile(raw: string | null): { posts: Post[]; problems: BlogProblem[] } {
  const problems: BlogProblem[] = [];
  if (raw === null || raw.trim() === "") return { posts: [], problems };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      posts: [],
      problems: [{ code: "KL3132", severity: "error", plain: "The blog post store (blog/posts.json) is not valid JSON. Restore it from history or fix the file." }],
    };
  }
  const list =
    parsed !== null && typeof parsed === "object" && Array.isArray((parsed as { posts?: unknown }).posts)
      ? ((parsed as { posts: unknown[] }).posts)
      : null;
  if (list === null) {
    return {
      posts: [],
      problems: [{ code: "KL3132", severity: "error", plain: "The blog post store (blog/posts.json) must be an object with a \"posts\" list." }],
    };
  }

  const posts: Post[] = [];
  const seenSlugs = new Set<string>();
  for (const entry of list) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      problems.push({ code: "KL3132", severity: "error", plain: "A blog post entry is not an object and was skipped." });
      continue;
    }
    const record = entry as Record<string, unknown>;
    const unknown = Object.keys(record).filter((k) => !POST_FIELDS.has(k));
    const post = normalisePost(record);
    const label = post.title !== "" ? `"${post.title}"` : post.slug !== "" ? `"${post.slug}"` : "(untitled post)";
    const severity: "error" | "warning" = post.status === "published" ? "error" : "warning";
    if (unknown.length > 0) {
      problems.push({
        code: "KL3132", severity: "error", slug: post.slug || undefined,
        plain: `Post ${label} has unknown field(s) ${unknown.join(", ")} — the post store is typed; remove them.`,
      });
    }
    if (record.status !== undefined && record.status !== "draft" && record.status !== "published" && record.status !== "trash") {
      problems.push({
        code: "KL3132", severity: "warning", slug: post.slug || undefined,
        plain: `Post ${label} has an unknown status "${String(record.status)}" — it is treated as a private draft. Use draft, published or trash.`,
      });
    }
    if (post.trashedAt !== undefined && !isIsoDateTime(post.trashedAt)) {
      problems.push({
        code: "KL3132", severity: "warning", slug: post.slug || undefined,
        plain: `Post ${label} has an invalid trashed date "${post.trashedAt}".`,
      });
    }
    if (post.title === "") {
      problems.push({ code: "KL3132", severity, slug: post.slug || undefined, plain: `Post ${label} has no title.` });
    }
    if (post.title.length > 200) {
      problems.push({ code: "KL3132", severity, slug: post.slug || undefined, plain: `Post ${label} has a title over 200 characters.` });
    }
    if (!SLUG_PATTERN.test(post.slug)) {
      problems.push({
        code: "KL3132", severity, slug: post.slug || undefined,
        plain: `Post ${label} has an invalid web address "${post.slug}" — use lowercase letters, numbers and hyphens.`,
      });
    } else if (seenSlugs.has(post.slug)) {
      problems.push({
        code: "KL3132", severity: "error", slug: post.slug,
        plain: `Two posts share the web address "${post.slug}" — give one of them a different address.`,
      });
    } else {
      seenSlugs.add(post.slug);
    }
    if (post.publishAt !== null && !isIsoDateTime(post.publishAt)) {
      problems.push({
        code: "KL3132", severity, slug: post.slug || undefined,
        plain: `Post ${label} has an invalid publish date "${post.publishAt}".`,
      });
    }
    if (post.cover !== "" && post.coverAlt === "") {
      problems.push({
        code: "KL3133", severity, slug: post.slug || undefined,
        plain: `Post ${label} has a cover photo with no description — add alt text so screen readers and search engines can read it.`,
      });
    }
    if (post.cover !== "" && !/^(assets|images)\//.test(post.cover) && !/^https:\/\//.test(post.cover)) {
      problems.push({
        code: "KL3132", severity, slug: post.slug || undefined,
        plain: `Post ${label} has a cover photo path "${post.cover}" outside the media library (assets/ or images/).`,
      });
    }
    if (post.body.length > 50000) {
      problems.push({ code: "KL3132", severity, slug: post.slug || undefined, plain: `Post ${label} is over 50,000 characters — split it into two posts.` });
    }
    posts.push(post);
  }
  return { posts, problems };
}

/** Serialise the post store deterministically (sorted by slug). */
export function serialisePosts(posts: Post[]): string {
  const sorted = [...posts].sort((a, b) => a.slug.localeCompare(b.slug));
  return `${JSON.stringify({ posts: sorted }, null, 2)}\n`;
}

/**
 * Validate one post submitted through the Studio API. Throws
 * EditorError with a plain message on the first problem.
 */
export function validatePostForSave(input: Record<string, unknown>, existing: Post[], now: Date): Post {
  const post = normalisePost(input);
  if (post.title === "") throw new EditorError("KE-BLOG", "Give the post a title first.");
  if (post.title.length > 200) throw new EditorError("KE-BLOG", "The title is over 200 characters — shorten it.");
  if (post.slug === "") post.slug = slugifyPost(post.title);
  if (!SLUG_PATTERN.test(post.slug)) {
    throw new EditorError("KE-BLOG", `The web address "${post.slug}" can only use lowercase letters, numbers and hyphens.`);
  }
  const clash = existing.find((p) => p.slug === post.slug && p.slug !== asString(input.originalSlug).trim());
  if (clash) throw new EditorError("KE-BLOG", `Another post ("${clash.title}") already uses the web address "${post.slug}".`);
  if (post.body.length > 50000) throw new EditorError("KE-BLOG", "The post is over 50,000 characters — split it into two posts.");
  if (post.excerpt.length > 500) throw new EditorError("KE-BLOG", "The summary is over 500 characters — shorten it.");
  if (post.seoTitle.length > 200) throw new EditorError("KE-BLOG", "The search title is over 200 characters.");
  if (post.seoDescription.length > 500) throw new EditorError("KE-BLOG", "The search description is over 500 characters.");
  if (post.categories.length > 10 || post.tags.length > 10) {
    throw new EditorError("KE-BLOG", "Use at most 10 categories and 10 tags per post.");
  }
  if (post.cover !== "" && !/^(assets|images)\//.test(post.cover) && !/^https:\/\//.test(post.cover)) {
    throw new EditorError("KE-BLOG", "Pick the cover photo from the media library.");
  }
  if (post.status === "published") {
    if (post.publishAt !== null && !isIsoDateTime(post.publishAt)) {
      throw new EditorError("KE-BLOG", "The publish date is not a valid date.");
    }
    if (post.cover !== "" && post.coverAlt === "") {
      throw new EditorError("KE-BLOG", "Describe the cover photo (alt text) before publishing — screen readers and search engines need it.");
    }
  }
  if (post.status === "trash") {
    // Keep the original trash date on re-save; stamp it on entry.
    if (post.trashedAt === undefined || !isIsoDateTime(post.trashedAt)) {
      post.trashedAt = now.toISOString();
    }
  } else {
    delete post.trashedAt;
  }
  post.updatedAt = now.toISOString();
  return post;
}

/* ------------------------------------------------------------------ */
/* Visibility — the single scheduling gate                             */
/* ------------------------------------------------------------------ */

export function isVisiblePost(post: Post, now: Date): boolean {
  if (post.status !== "published") return false;
  if (post.publishAt === null) return true;
  const at = Date.parse(post.publishAt);
  return !Number.isNaN(at) && at <= now.getTime();
}

export type DisplayStatus = "draft" | "scheduled" | "live" | "trash";

export function displayStatus(post: Post, now: Date): DisplayStatus {
  if (post.status === "trash") return "trash";
  if (post.status !== "published") return "draft";
  return isVisiblePost(post, now) ? "live" : "scheduled";
}

/** Counts per display status (trash counted separately, never as drafts). */
export function postDisplayCounts(
  posts: Post[],
  now: Date,
): Record<DisplayStatus | "all", number> {
  const counts: Record<DisplayStatus | "all", number> = {
    all: 0, live: 0, scheduled: 0, draft: 0, trash: 0,
  };
  for (const post of posts) {
    const display = displayStatus(post, now);
    counts[display] += 1;
    if (display !== "trash") counts.all += 1;
  }
  return counts;
}

/* ------------------------------------------------------------------ */
/* Trash: move to trash, restore, delete for good                      */
/* ------------------------------------------------------------------ */

function findPostOrThrow(posts: Post[], slug: string): Post {
  const post = posts.find((p) => p.slug === slug);
  if (!post) throw new EditorError("KE-NOTFOUND", "That post was not found.");
  return post;
}

/**
 * Move a post to Trash. It stops showing on the site at once
 * (the visibility gate never passes trash) but stays in the
 * store, schedule date included, until restored or deleted.
 * Trashing an already-trashed post is a no-op.
 */
export function movePostToTrash(posts: Post[], slug: string, now: Date): Post[] {
  const target = findPostOrThrow(posts, slug);
  if (target.status === "trash") return posts;
  const stamp = now.toISOString();
  return posts.map((p) =>
    p.slug === slug ? { ...p, status: "trash" as const, trashedAt: stamp, updatedAt: stamp } : p,
  );
}

/**
 * Restore a trashed post to Drafts. It stays private until
 * published again — restoring never puts a post straight back
 * live, even if it was published when trashed.
 */
export function restoreTrashedPost(posts: Post[], slug: string, now: Date): Post[] {
  const target = findPostOrThrow(posts, slug);
  if (target.status !== "trash") {
    throw new EditorError("KE-BLOG", `Post "${target.title}" is not in Trash, so there is nothing to restore.`);
  }
  return posts.map((p) => {
    if (p.slug !== slug) return p;
    const restored: Post = { ...p, status: "draft", updatedAt: now.toISOString() };
    delete restored.trashedAt;
    return restored;
  });
}

/**
 * Delete a post for good. Two-step, like comments: only a
 * post already in Trash can be deleted permanently.
 */
export function deleteTrashedPost(posts: Post[], slug: string): Post[] {
  const target = findPostOrThrow(posts, slug);
  if (target.status !== "trash") {
    throw new EditorError(
      "KE-BLOG",
      `Move "${target.title}" to Trash first, then delete it for good from Trash. Nothing was deleted.`,
    );
  }
  return posts.filter((p) => p.slug !== slug);
}

/** Delete every trashed post for good; returns how many went. */
export function emptyPostTrash(posts: Post[]): { posts: Post[]; removed: number } {
  const next = posts.filter((p) => p.status !== "trash");
  return { posts: next, removed: posts.length - next.length };
}

export function visiblePosts(posts: Post[], now: Date): Post[] {
  return posts
    .filter((p) => isVisiblePost(p, now))
    .sort((a, b) => {
      if (!!a.featured !== !!b.featured) return a.featured ? -1 : 1;
      const at = Date.parse(a.publishAt ?? a.updatedAt) || 0;
      const bt = Date.parse(b.publishAt ?? b.updatedAt) || 0;
      return bt - at || a.slug.localeCompare(b.slug);
    });
}

/** The public path of a post page, e.g. "blog/my-post.html". */
export function postPath(post: Post): string {
  return `blog/${post.slug}.html`;
}

export function postFile(post: Post): string {
  return `src/blog/${post.slug}.kelik`;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function dateLabel(iso: string | null, fallbackIso: string): string {
  const ms = Date.parse(iso ?? fallbackIso);
  if (Number.isNaN(ms)) return "";
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Display row for the DATA mirror / live payload (visible posts
 * only). Cover and URL are relative to the blog index page,
 * where the cards render.
 */
export function postDisplayRow(post: Post, blog?: ProjectBlog): LiveRow {
  const from = blog?.path ?? "blog.html";
  const cover = post.cover !== "" ? post.cover : BLOG_PLACEHOLDER;
  return {
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt !== "" ? post.excerpt : excerptFromBody(post.body),
    cover: /^https:\/\//.test(cover) ? cover : relFrom(from, cover),
    cover_alt: post.cover !== "" ? post.coverAlt : "",
    date: post.publishAt ?? post.updatedAt,
    date_label: dateLabel(post.publishAt, post.updatedAt),
    url: relFrom(from, postPath(post)),
    categories: post.categories.join(", "),
    tags: post.tags.join(", "),
    author: post.author,
    featured: post.featured ? "Featured" : "",
  };
}

export function excerptFromBody(body: string): string {
  const first = body
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find((block) => block !== "" && !block.startsWith("#") && !block.startsWith("```"));
  if (!first) return "";
  const text = first
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 160 ? `${text.slice(0, 157).trimEnd()}…` : text;
}

/**
 * KL3136 guard: a publish payload (live rows / RSS items) must
 * contain visible posts only. Throws EditorError when a draft
 * or future-scheduled slug is present.
 */
export function assertNoUnpublishedLeak(slugs: string[], posts: Post[], now: Date): void {
  const visible = new Set(visiblePosts(posts, now).map((p) => p.slug));
  for (const slug of slugs) {
    if (!visible.has(slug)) {
      throw new EditorError(
        "KE-BLOG",
        `Safety check stopped the publish: post "${slug}" is not live yet but appeared in the publish payload (KL3136). Your live site is unchanged.`,
      );
    }
  }
}

/* ------------------------------------------------------------------ */
/* Body formatting → Kelik source lines                                */
/* ------------------------------------------------------------------ */

function q(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
}

/**
 * Site-wide custom CSS for generated blog pages: read from the
 * project state (kelik.json siteTools.globalStyles.customCss)
 * so blog index/post pages carry the same global CSS as every
 * other page, layout or not. Invalid CSS is left for the
 * compiler's KL3183 to refuse at build, never silently dropped.
 */
function globalCssHeadProps(files: FileProvider): string[] {
  try {
    const raw = files.read("kelik.json");
    if (!raw) return [];
    const config = JSON.parse(raw) as Record<string, unknown>;
    const siteTools = config.siteTools as Record<string, unknown> | undefined;
    const globalStyles = siteTools?.globalStyles as Record<string, unknown> | undefined;
    const css = globalStyles?.customCss;
    return typeof css === "string" ? globalCssLines(css, "") : [];
  } catch {
    return [];
  }
}

function indentLines(lines: string[], levels: number): string[] {
  const pad = "    ".repeat(levels);
  return lines.map((l) => (l === "" ? l : pad + l));
}

function block(keyword: string, arg: string | null, children: string[]): string[] {
  const head = arg === null ? keyword : `${keyword} ${q(arg)}`;
  return [head, ...indentLines(children, 1), "END"];
}

function classedLeaf(tag: string, text: string, className: string): string[] {
  return block(tag, null, [`TEXT ${q(text)}`, `CLASS ${q(className)}`]);
}

/** Strip inline emphasis markers (Kelik leaves are plain text). */
function plainInline(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const IMAGE_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;

function safeLinkUrl(url: string): string | null {
  const trimmed = url.trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed;
  if (/^[a-z0-9\-._~!$&'()*+,;=:@%/]+$/i.test(trimmed) && !trimmed.includes(":")) return trimmed;
  return null;
}

/** Page-relative path from one site path to another. */
export function relFrom(fromPath: string, toPath: string): string {
  const fromDir = fromPath.split("/").slice(0, -1).filter((s) => s !== "");
  const toParts = toPath.replace(/^\/+/, "").split("/").filter((s) => s !== "");
  let common = 0;
  while (common < fromDir.length && common < toParts.length - 1 && fromDir[common] === toParts[common]) {
    common += 1;
  }
  const ups = fromDir.length - common;
  return [...Array.from({ length: ups }, () => ".."), ...toParts.slice(common)].join("/");
}

/**
 * Resolve a body link/image target for a page at `pagePath`:
 * external, mailto/tel and #anchor targets pass through;
 * site-relative targets are rewritten page-relative so links
 * written site-root-style work from nested post pages.
 */
function resolveBodyTarget(url: string, pagePath: string): string {
  if (/^(https?:\/\/|mailto:|tel:|#|\/\/)/i.test(url)) return url;
  return relFrom(pagePath, url);
}

function paragraphLines(text: string, pagePath: string): string[] {
  const lines: string[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  LINK_RE.lastIndex = 0;
  let sawLink = false;
  while ((match = LINK_RE.exec(text)) !== null) {
    sawLink = true;
    const before = plainInline(text.slice(last, match.index));
    if (before !== "") lines.push(`P ${q(before)}`);
    const url = safeLinkUrl(match[2] as string);
    const label = plainInline(match[1] as string);
    if (url !== null && label !== "") {
      lines.push(...block("LINK", null, [`TEXT ${q(label)}`, `URL ${q(resolveBodyTarget(url, pagePath))}`]));
    } else if (label !== "") {
      lines.push(`P ${q(label)}`);
    }
    last = match.index + match[0].length;
  }
  const rest = plainInline(text.slice(last));
  if (rest !== "" || !sawLink) lines.push(`P ${q(rest)}`);
  return lines;
}

/**
 * Convert a post body (safe formatting subset) into Kelik body
 * lines. Supported: paragraphs, ## / ### headings, - lists,
 * > quotes, [links](url), ![alt](src) images, ``` code fences.
 * Everything else is literal text.
 */
export function bodyToKelikLines(body: string, pagePath = "index.html"): string[] {
  const lines: string[] = [];
  const blocks = body.replace(/\r\n/g, "\n").split(/\n\s*\n/);
  for (const rawBlock of blocks) {
    const blockText = rawBlock.trim();
    if (blockText === "") continue;
    if (blockText.startsWith("```")) {
      const code = blockText.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "");
      lines.push(`CODE ${q(code)}`);
      continue;
    }
    const blockLines = blockText.split("\n").map((l) => l.trim()).filter((l) => l !== "");
    const first = blockLines[0] as string;
    if (blockLines.length === 1 && first.startsWith("### ")) {
      lines.push(`H3 ${q(plainInline(first.slice(4)))}`);
      continue;
    }
    if (blockLines.length === 1 && first.startsWith("## ")) {
      lines.push(`H2 ${q(plainInline(first.slice(3)))}`);
      continue;
    }
    if (blockLines.length === 1 && first.startsWith("# ")) {
      lines.push(`H2 ${q(plainInline(first.slice(2)))}`);
      continue;
    }
    if (blockLines.every((l) => l.startsWith("- ") || l.startsWith("* "))) {
      lines.push(
        ...block("LIST", null, blockLines.map((l) => `ITEM ${q(plainInline(l.slice(2)))}`)),
      );
      continue;
    }
    if (blockLines.every((l) => l.startsWith("> "))) {
      const quote = plainInline(blockLines.map((l) => l.slice(2)).join(" "));
      lines.push(...classedLeaf("P", quote, "post-quote"));
      continue;
    }
    if (blockLines.length === 1) {
      const image = IMAGE_RE.exec(first);
      if (image) {
        const src = safeLinkUrl(image[2] as string);
        if (src !== null) {
          lines.push(
            ...block("IMAGE", null, [
              `SOURCE ${q(resolveBodyTarget(src, pagePath))}`,
              `ALT ${q(plainInline(image[1] as string))}`,
            ]),
          );
          continue;
        }
      }
    }
    lines.push(...paragraphLines(blockLines.join(" "), pagePath));
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* Page generation                                                     */
/* ------------------------------------------------------------------ */

interface BlogStyleColours {
  brand: string;
  ink: string;
  paper: string;
  muted: string;
  surface: string;
  onBrand: string;
}

function blogColours(project: KelikProject): BlogStyleColours {
  const t = project.tokens;
  const brand = t.brand ?? t.primary ?? "#1D3A8F";
  const ink = t.ink ?? "#16233F";
  const paper = t.paper ?? t.background ?? "#FFFFFF";
  const accent = t.accent ?? brand;
  try {
    const resolved = resolveThemePalette({
      brand,
      accent,
      paper,
      ink,
      surface: t.surface ?? paper,
      muted: t.muted ?? ink,
    });
    const p = resolved.palette;
    return { brand: p.brand, ink: p.ink, paper: p.paper, muted: p.muted, surface: p.surface, onBrand: p.onBrand };
  } catch {
    return { brand: "#1D3A8F", ink: "#16233F", paper: "#FFFFFF", muted: "#5A6B8C", surface: "#EEF1F8", onBrand: "#FFFFFF" };
  }
}

function blogStylesBlock(colours: BlogStyleColours, project?: KelikProject): string[] {
  // Full theme apply: when the site has an active theme preset,
  // generated blog pages carry that theme's blog classes — grid
  // columns (blog-grid + the k-bind-rows hook the compiled post
  // rows use), card, meta, tag and body styling — not fixed CSS.
  const preset = project?.theme?.id
    ? THEME_PRESETS.find((entry) => entry.id === project.theme?.id)
    : undefined;
  if (preset) {
    const wanted = new Set([
      "card", "blog-grid", "k-bind-rows", "post-card", "post-meta", "tag-chip", "post-body",
    ]);
    const specs = themeClassSpecs(preset, {
      brand: colours.brand, accent: colours.brand, paper: colours.paper,
      ink: colours.ink, surface: colours.surface, muted: colours.muted,
      onBrand: colours.onBrand,
    }).filter((spec) => wanted.has(spec.name));
    specs.push(
      {
        name: "post-quote",
        props: [
          { name: "COLOR", value: colours.muted },
          { name: "SIZE", value: "19px" },
          { name: "LINEHEIGHT", value: preset.structure?.typography.bodyLineHeight ?? "1.6" },
          { name: "BORDER", value: `3px solid ${colours.brand}` },
          { name: "PADDING", value: "6px 0 6px 16px" },
        ],
      },
      {
        name: "post-cover",
        props: [
          { name: "RADIUS", value: preset.radius },
          { name: "SHADOW", value: preset.shadow },
          { name: "ASPECT", value: preset.structure?.image.aspect ?? "4/3" },
        ],
      },
      {
        name: "post-comment",
        props: [
          { name: "BORDER", value: "1px solid #E3E7EF" },
          { name: "RADIUS", value: preset.radius },
          { name: "PADDING", value: preset.layout.cardPadding },
          { name: "MARGINBOTTOM", value: "14px" },
        ],
      },
    );
    return themeStylesBlockText(specs).split("\n");
  }
  return block("STYLES", null, [
    ...block("CLASS", "blog-grid", [
      `DISPLAY "grid"`, `GAP "24px"`, `RATIOS "1fr,1fr,1fr"`,
    ]),
    ...block("CLASS", "k-bind-rows", [
      `DISPLAY "grid"`, `GAP "24px"`, `RATIOS "1fr,1fr,1fr"`,
    ]),
    ...block("CLASS", "post-card", [
      `BACKGROUND ${q(colours.paper)}`,
      `BORDER ${q("1px solid #E3E7EF")}`,
      `RADIUS "18px"`,
      `PADDING "26px"`,
      `SHADOW "soft"`,
      `MARGINBOTTOM "20px"`,
    ]),
    ...block("CLASS", "post-meta", [
      `COLOR ${q(colours.muted)}`,
      `SIZE "14px"`,
      `LETTERSPACING "0.02em"`,
    ]),
    ...block("CLASS", "tag-chip", [
      `BACKGROUND ${q(colours.surface)}`,
      `COLOR ${q(colours.ink)}`,
      `RADIUS "999px"`,
      `PADDING "4px 12px"`,
      `SIZE "13px"`,
      `WEIGHT "600"`,
    ]),
    ...block("CLASS", "post-body", [`SIZE "18px"`, `LINEHEIGHT "1.7"`]),
    ...block("CLASS", "post-quote", [
      `COLOR ${q(colours.muted)}`,
      `SIZE "19px"`,
      `LINEHEIGHT "1.6"`,
      `BORDER ${q(`3px solid ${colours.brand}`)}`,
      `PADDING "6px 0 6px 16px"`,
    ]),
    ...block("CLASS", "post-cover", [`RADIUS "18px"`, `SHADOW "soft"`]),
    ...block("CLASS", "post-comment", [
      `BORDER ${q("1px solid #E3E7EF")}`,
      `RADIUS "14px"`,
      `PADDING "16px 20px"`,
      `MARGINBOTTOM "14px"`,
    ]),
  ]);
}

function layoutName(project: KelikProject, files?: FileProvider): string | null {
  if (project.layouts["main"]) return "main";
  const names = Object.keys(project.layouts);
  if (names.length > 0) return names[0] as string;
  // layouts/main.kelik on disk is the shared header/footer even
  // without a kelik.json entry — posts carry it like every page.
  return files && files.read("layouts/main.kelik") !== null ? "main" : null;
}

function businessLines(project: KelikProject, files: FileProvider): string[] {
  const model = buildSiteModel(project, files);
  const props = model.business.props;
  if (Object.keys(props).length === 0) return [];
  const order = ["TYPE", "NAME", "PHONE", "EMAIL", "URL", "AREA", "HOURS", "PRICE"];
  const lines = order
    .filter((name) => props[name] !== undefined)
    .map((name) => `${name} ${q(props[name] as string)}`);
  return lines.length > 0 ? block("BUSINESS", null, lines) : [];
}

function siteName(project: KelikProject, files: FileProvider): string {
  const model = buildSiteModel(project, files);
  return model.business.props.NAME ?? project.name;
}

function absoluteUrl(blog: ProjectBlog, relPath: string): string | null {
  if (!blog.siteUrl) return null;
  return /\.html?$/i.test(relPath) ? cleanAbsoluteUrl(blog.siteUrl, relPath) : `${blog.siteUrl}/${relPath.replace(/^\/+/, "")}`;
}

function dataDeclaration(project: KelikProject, rows: LiveRow[]): string[] {
  const live = project.live;
  let header: string;
  const extraProps: string[] = [];
  if (live?.backend === "github" && live.repo) {
    header = `DATA "posts" GITHUB ${q(live.repo)} LIVE`;
    extraProps.push(`REPO "public"`);
  } else if (live?.backend === "supabase" && (live.url ?? project.supabase?.url)) {
    header = `DATA "posts" SUPABASE ${q(live.url ?? (project.supabase?.url as string))} LIVE`;
    extraProps.push(`PUBLIC TRUE`);
    const anon = live.anonKey ?? project.supabase?.anonKey;
    if (anon) extraProps.push(`ANONKEY ${q(anon)}`);
  } else if (project.data?.repo) {
    header = `DATA "posts" GITHUB ${q(project.data.repo)}`;
  } else {
    header = `DATA "posts" LOCAL`;
  }
  const fields: [string, string, boolean][] = [
    ["slug", "TEXT", true],
    ["title", "TEXT", true],
    ["excerpt", "TEXT", false],
    ["cover", "TEXT", false],
    ["cover_alt", "TEXT", false],
    ["date", "TEXT", false],
    ["date_label", "TEXT", false],
    ["url", "TEXT", true],
    ["categories", "TEXT", false],
    ["tags", "TEXT", false],
    ["author", "TEXT", false],
    ["featured", "TEXT", false],
  ];
  const children: string[] = [
    ...extraProps,
    ...fields.map(([name, type, required]) => `FIELD ${q(name)} ${type}${required ? " REQUIRED" : ""}`),
  ];
  for (const row of rows) {
    children.push(
      ...block(
        "RECORD",
        null,
        fields
          .filter(([name]) => (row[name] ?? "") !== "")
          .map(([name]) => `${q(name)} ${q(row[name] as string)}`),
      ),
    );
  }
  return [header, ...indentLines(children, 1), "END DATA"];
}

function blogIndexSource(
  project: KelikProject,
  files: FileProvider,
  blog: ProjectBlog,
  rows: LiveRow[],
): string {
  const colours = blogColours(project);
  const layout = layoutName(project, files);
  const name = siteName(project, files);
  const title = `${blog.title} — ${name}`;
  const canonical = absoluteUrl(blog, blog.path);
  const live = project.live !== null && (project.live.backend === "github" ? !!project.live.repo : true);
  const rssPath = blog.path.replace(/\.html$/, ".xml");

  const headProps = [
    `TITLE ${q(title)}`,
    ...(blog.description ? [`DESCRIPTION ${q(blog.description)}`] : []),
    ...(canonical ? [`CANONICAL ${q(canonical)}`] : []),
    ...globalCssHeadProps(files),
  ];

  const cardTemplate = block("DIV", null, [
    `CLASS "post-card"`,
    ...block("IMAGE", null, [`SOURCE "{cover}"`, `ALT "{cover_alt}"`, `CLASS "post-cover"`]),
    `H2 "{title}"`,
    ...classedLeaf("P", "{date_label}", "post-meta"),
    `P "{excerpt}"`,
    ...block("LINK", null, [`TEXT "Read more"`, `URL "{url}"`, `BACKGROUND TOKEN "brand"`, `COLOR "#FFFFFF"`]),
  ]);

  const bindLines = [
    `BIND "posts"${live ? " LIVE" : ""}`,
    ...indentLines(
      [
        `CLASS "blog-grid"`,
        `EMPTY "No posts yet — check back soon."`,
        ...block("TEMPLATE", null, cardTemplate),
      ],
      1,
    ),
    "END BIND",
  ];

  const sectionChildren = [
    `H1 ${q(blog.title)}`,
    ...(blog.description ? [`P ${q(blog.description)}`] : []),
    ...bindLines,
    ...block("LINK", null, [`TEXT "Subscribe via RSS"`, `URL ${q(rssPath)}`]),
  ];

  const page = [
    `// kelik: 3.13`,
    `// Generated by Kelik Studio's blog (spec 3.13) from blog/posts.json.`,
    `// Edit posts in Studio → Posts; this file is regenerated on every build.`,
    `PAGE ${q(blog.title)}`,
    ...block("HEAD", null, headProps),
    ...(layout ? [`LAYOUT ${q(layout)}`] : []),
    ...businessLines(project, files),
    ...dataDeclaration(project, rows),
    ...blogStylesBlock(colours, project),
    ...block("BODY", null, [
      ...block("MAIN", null, block("SECTION", null, sectionChildren)),
    ]),
    "END PAGE",
    "",
  ];
  return page.join("\n");
}

function commentLines(comments: PublicComment[], depth = 0): string[] {
  const lines: string[] = [];
  for (const comment of comments) {
    lines.push(
      ...block("DIV", null, [
        `CLASS "post-comment"`,
        ...classedLeaf("P", `${comment.author} · ${dateLabel(comment.createdAt, comment.createdAt)}`, "post-meta"),
        `P ${q(comment.body)}`,
        ...(depth < 3 ? commentLines(comment.replies, depth + 1) : []),
      ]),
    );
  }
  return lines;
}

function postPageSource(
  project: KelikProject,
  files: FileProvider,
  blog: ProjectBlog,
  post: Post,
  neighbours: { newer: Post | null; older: Post | null },
  comments: PublicComment[] = [],
): string {
  const colours = blogColours(project);
  const layout = layoutName(project, files);
  const name = siteName(project, files);
  const excerpt = post.excerpt !== "" ? post.excerpt : excerptFromBody(post.body);
  const title = post.seoTitle !== "" ? post.seoTitle : `${post.title} — ${name}`;
  const description = post.seoDescription !== "" ? post.seoDescription : excerpt;
  const canonical = absoluteUrl(blog, postPath(post));
  const published = post.publishAt ?? post.updatedAt;
  const author = post.author !== "" ? post.author : (blog.author ?? "");
  const ogImage =
    post.cover !== "" && blog.siteUrl
      ? post.cover.startsWith("https://")
        ? post.cover
        : `${blog.siteUrl}/${post.cover}`
      : null;

  const headProps = [
    `TITLE ${q(title)}`,
    ...(description ? [`DESCRIPTION ${q(description)}`] : []),
    ...(author ? [`AUTHOR ${q(author)}`] : []),
    ...(published && isIsoDateTime(published) ? [`PUBLISHED ${q(published)}`] : []),
    ...(canonical ? [`CANONICAL ${q(canonical)}`] : []),
    ...(ogImage ? [`OGIMAGE ${q(ogImage)}`] : []),
    ...globalCssHeadProps(files),
  ];

  const metaBits = [dateLabel(post.publishAt, post.updatedAt)];
  if (author) metaBits.push(`by ${author}`);
  if (post.categories.length > 0) metaBits.push(post.categories.join(", "));

  const children: string[] = [
    `H1 ${q(post.title)}`,
    ...classedLeaf("P", metaBits.join(" · "), "post-meta"),
  ];
  if (post.cover !== "") {
    children.push(
      ...block("IMAGE", null, [
        `SOURCE ${q(resolveBodyTarget(post.cover, postPath(post)))}`,
        `ALT ${q(post.coverAlt)}`,
        `CLASS "post-cover"`,
      ]),
    );
  }
  children.push(...bodyToKelikLines(post.body, postPath(post)));
  if (post.tags.length > 0) {
    children.push(
      ...block(
        "DIV",
        null,
        post.tags.flatMap((tag) => classedLeaf("P", tag, "tag-chip")),
      ),
    );
  }
  const navLines: string[] = [];
  if (neighbours.older) {
    navLines.push(
      ...block("LINK", null, [
        `TEXT ${q(`← Older: ${neighbours.older.title}`)}`,
        `URL ${q(relFrom(postPath(post), postPath(neighbours.older)))}`,
      ]),
    );
  }
  if (neighbours.newer) {
    navLines.push(
      ...block("LINK", null, [
        `TEXT ${q(`Newer: ${neighbours.newer.title} →`)}`,
        `URL ${q(relFrom(postPath(post), postPath(neighbours.newer)))}`,
      ]),
    );
  }
  navLines.push(
    ...block("LINK", null, [
      `TEXT ${q(`Back to ${blog.title}`)}`,
      `URL ${q(relFrom(postPath(post), blog.path))}`,
    ]),
  );
  if (comments.length > 0) {
    children.push(`H2 "Comments"`, ...commentLines(comments));
  }
  children.push(...navLines);

  const page = [
    `// kelik: 3.13`,
    `// Generated by Kelik Studio's blog (spec 3.13) from blog/posts.json.`,
    `PAGE ${q(post.title)}`,
    ...block("HEAD", null, headProps),
    ...(layout ? [`LAYOUT ${q(layout)}`] : []),
    ...businessLines(project, files),
    ...blogStylesBlock(colours, project),
    ...block("BODY", null, [
      ...block("MAIN", null, [
        ...block("SECTION", null, block("DIV", null, [`CLASS "post-body"`, ...children])),
      ]),
    ]),
    "END PAGE",
    "",
  ];
  return page.join("\n");
}

/* ------------------------------------------------------------------ */
/* RSS                                                                 */
/* ------------------------------------------------------------------ */

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function rfc822(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? "" : new Date(ms).toUTCString();
}

export function renderRss(project: KelikProject, files: FileProvider, blog: ProjectBlog, visible: Post[]): string {
  const name = siteName(project, files);
  const channelLink = blog.siteUrl ? cleanAbsoluteUrl(blog.siteUrl, blog.path) : cleanPagePath(blog.path);
  const lastBuild = visible.length > 0 ? rfc822((visible[0] as Post).publishAt ?? (visible[0] as Post).updatedAt) : "";
  const items = visible.map((post) => {
    const link = blog.siteUrl ? cleanAbsoluteUrl(blog.siteUrl, postPath(post)) : cleanPagePath(postPath(post));
    const excerpt = post.excerpt !== "" ? post.excerpt : excerptFromBody(post.body);
    const categories = post.categories.map((c) => `      <category>${xmlEscape(c)}</category>`).join("\n");
    return [
      "    <item>",
      `      <title>${xmlEscape(post.title)}</title>`,
      `      <link>${xmlEscape(link)}</link>`,
      `      <guid isPermaLink="${blog.siteUrl ? "true" : "false"}">${xmlEscape(link)}</guid>`,
      `      <pubDate>${rfc822(post.publishAt ?? post.updatedAt)}</pubDate>`,
      ...(excerpt ? [`      <description>${xmlEscape(excerpt)}</description>`] : []),
      ...(post.author ? [`      <dc:creator>${xmlEscape(post.author)}</dc:creator>`] : []),
      ...(categories ? [categories] : []),
      "    </item>",
    ].join("\n");
  });
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">`,
    "  <channel>",
    `    <title>${xmlEscape(`${blog.title} — ${name}`)}</title>`,
    `    <link>${xmlEscape(channelLink)}</link>`,
    `    <description>${xmlEscape(blog.description ?? `Latest posts from ${name}`)}</description>`,
    `    <language>en-gb</language>`,
    ...(lastBuild ? [`    <lastBuildDate>${lastBuild}</lastBuildDate>`] : []),
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}

/** Branded placeholder cover (SVG) for posts without a photo. */
export function blogPlaceholderSvg(siteName: string, brand: string, ink: string): string {
  const initials = siteName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
  const label = xmlEscape(siteName.length > 40 ? `${siteName.slice(0, 37)}…` : siteName);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">`,
    `  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`,
    `    <stop offset="0" stop-color="${brand}"/><stop offset="1" stop-color="${ink}"/>`,
    `  </linearGradient></defs>`,
    `  <rect width="1200" height="675" fill="url(#g)"/>`,
    `  <text x="600" y="330" font-family="Georgia, serif" font-size="120" fill="#ffffff" text-anchor="middle">${xmlEscape(initials)}</text>`,
    `  <text x="600" y="400" font-family="Arial, sans-serif" font-size="34" fill="#ffffff" text-anchor="middle">${label}</text>`,
    `</svg>`,
    "",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* prepareBlog: the build/publish integration                          */
/* ------------------------------------------------------------------ */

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

function regeneratedSitemap(project: KelikProject, files: FileProvider, blog: ProjectBlog): string | null {
  const existing = files.read("sitemap.xml");
  if (existing === null) return null;
  const originMatch = /<loc>(https:\/\/[^/<]+)/.exec(existing);
  const origin = blog.siteUrl ?? originMatch?.[1];
  if (!origin) return null;
  const seen = new Set<string>();
  const urls = project.pages
    .filter((p) => !/^404\.html?$/i.test(p.path))
    .map((p) => cleanAbsoluteUrl(origin, p.path))
    .filter((url) => (seen.has(url) ? false : (seen.add(url), true)))
    .map((url) => `  <url><loc>${xmlEscape(url)}</loc></url>`);
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls,
    `</urlset>`,
    "",
  ].join("\n");
}

/**
 * Prepare the blog for a build/publish: validate posts, generate
 * the index + post pages for visible posts only, and return the
 * augmented project + overlay files + extra dist files. Returns
 * null when the blog is not enabled.
 */
export function prepareBlog(project: KelikProject, files: FileProvider, now: Date): PreparedBlog | null {
  const blog = project.blog;
  if (blog === null) return null;

  const { posts, problems } = parsePostsFile(files.read(POSTS_FILE));
  const visible = visiblePosts(posts, now);
  const rows = visible.map((p) => postDisplayRow(p, blog));
  assertNoUnpublishedLeak(rows.map((r) => r.slug as string), posts, now);

  const overlay: Record<string, string> = {};
  overlay[BLOG_INDEX_FILE] = blogIndexSource(project, files, blog, rows);
  const commentStore = parseCommentsFile(files.read(COMMENTS_FILE)).store;
  visible.forEach((post, i) => {
    overlay[postFile(post)] = postPageSource(project, files, blog, post, {
      newer: i > 0 ? (visible[i - 1] as Post) : null,
      older: i < visible.length - 1 ? (visible[i + 1] as Post) : null,
    }, publicComments(commentStore, post.slug));
  });

  const basePages: ProjectPageEntry[] =
    project.pages.length > 0
      ? project.pages
      : [{ file: project.entry, path: "index.html", label: "Home" }];
  const withoutBlog = basePages.filter(
    (p) => p.file !== BLOG_INDEX_FILE && !p.file.startsWith("src/blog/") && p.path !== blog.path,
  );
  const blogPages: ProjectPageEntry[] = [
    { file: BLOG_INDEX_FILE, path: blog.path, label: blog.title },
    ...visible.map((post) => ({
      file: postFile(post),
      path: postPath(post),
      label: post.title,
      nav: false,
    })),
  ];
  const augmented: KelikProject = { ...project, pages: [...withoutBlog, ...blogPages] };

  const rssPath = blog.path.replace(/\.html$/, ".xml");
  const extraFiles: Record<string, string> = {
    [rssPath]: renderRss(project, files, blog, visible),
    [BLOG_PLACEHOLDER]: blogPlaceholderSvg(
      siteName(project, files),
      blogColours(project).brand,
      blogColours(project).ink,
    ),
  };
  const sitemap = regeneratedSitemap(augmented, files, blog);
  if (sitemap !== null) extraFiles["sitemap.xml"] = sitemap;

  return {
    project: augmented,
    files: overlayProvider(files, overlay),
    extraFiles,
    problems,
    posts,
    visible,
    liveRows: rows,
    rssPath,
  };
}
