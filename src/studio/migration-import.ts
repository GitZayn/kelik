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

import { slugifyPost, type Post } from "./blog.js";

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
  redirects: { from: string; to: string }[];
  skipped: { title: string; reason: string }[];
  problems: string[];
}

export const MAX_IMPORT_ITEMS = 2000;
export const MAX_IMPORT_BYTES = 32 * 1024 * 1024;

/* ------------------------------------------------------------------ */
/* Text helpers                                                        */
/* ------------------------------------------------------------------ */

export function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function safeCodePoint(code: number): string {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
}

function unwrapCdata(text: string): string {
  return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

function tagText(block: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, "i").exec(block);
  return match ? decodeEntities(unwrapCdata(match[1] as string)).trim() : "";
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/**
 * Convert HTML to the safe body subset. Links keep only
 * http/https/mailto/tel/relative targets; images become
 * ![alt](src) and are also reported as media references.
 */
export function htmlToBody(html: string, mediaRefs?: ImportedMediaRef[], usedIn = ""): string {
  let work = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|form|noscript|svg|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n");

  work = work.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
    const src = /\bsrc\s*=\s*"([^"]*)"|\bsrc\s*=\s*'([^']*)'/i.exec(attrs);
    const alt = /\balt\s*=\s*"([^"]*)"|\balt\s*=\s*'([^']*)'/i.exec(attrs);
    const url = decodeEntities(src?.[1] ?? src?.[2] ?? "").trim();
    const altText = decodeEntities(alt?.[1] ?? alt?.[2] ?? "").trim();
    if (url === "" || /^(javascript|data):/i.test(url)) return "";
    mediaRefs?.push({ url, alt: altText, usedIn });
    return `\n\n![${altText.replace(/[[\]]/g, "")}](${url})\n\n`;
  });

  work = work.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_m, attrs: string, inner: string) => {
    const href = /\bhref\s*=\s*"([^"]*)"|\bhref\s*=\s*'([^']*)'/i.exec(attrs);
    const url = decodeEntities(href?.[1] ?? href?.[2] ?? "").trim();
    const label = stripTags(inner);
    if (label === "") return "";
    if (url === "" || /^(javascript|data|vbscript):/i.test(url)) return label;
    return `[${label.replace(/[[\]]/g, "")}](${url.replace(/[()\s]/g, "")})`;
  });

  work = work
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, (_m, inner: string) => `\n\n## ${stripTags(inner)}\n\n`)
    .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, (_m, inner: string) => `\n\n## ${stripTags(inner)}\n\n`)
    .replace(/<h[3-6]\b[^>]*>([\s\S]*?)<\/h[3-6]>/gi, (_m, inner: string) => `\n\n### ${stripTags(inner)}\n\n`)
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner: string) => `\n- ${stripTags(inner)}`)
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => `\n\n> ${stripTags(inner)}\n\n`)
    .replace(/<\/(p|div|section|article|ul|ol|table|tr)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");

  return decodeEntities(work)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function uniqueSlug(base: string, taken: Set<string>): string {
  let slug = base === "" ? "post" : base;
  if (!taken.has(slug)) { taken.add(slug); return slug; }
  for (let n = 2; ; n += 1) {
    const candidate = `${slug}-${n}`;
    if (!taken.has(candidate)) { taken.add(candidate); return candidate; }
  }
}

function parseWpDate(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.startsWith("0000")) return null;
  const iso = trimmed.includes("T") ? trimmed : `${trimmed.replace(" ", "T")}Z`;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/* ------------------------------------------------------------------ */
/* WXR (WordPress export)                                              */
/* ------------------------------------------------------------------ */

export function parseWxr(xml: string, options: { existingSlugs?: string[]; now?: Date } = {}): MigrationImport {
  const now = options.now ?? new Date();
  const result: MigrationImport = {
    source: "wxr", posts: [], pages: [], mediaRefs: [], redirects: [], skipped: [], problems: [],
  };
  if (xml.length > MAX_IMPORT_BYTES) {
    result.problems.push("That export file is over 32 MB — split it or export a smaller date range.");
    return result;
  }
  if (!/<rss[\s>]/i.test(xml) || !/wp:wxr_version|wordpress/i.test(xml.slice(0, 4000)))
    result.problems.push("This does not look like a WordPress WXR export (no WXR header found). Items were still read where possible.");

  const taken = new Set(options.existingSlugs ?? []);
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
  if (items.length === 0)
    result.problems.push("No items were found in that file. Export again with \"All content\" selected.");
  if (items.length > MAX_IMPORT_ITEMS)
    result.problems.push(`The export has ${items.length} items; only the first ${MAX_IMPORT_ITEMS} were read.`);

  for (const item of items.slice(0, MAX_IMPORT_ITEMS)) {
    const title = tagText(item, "title") || "Untitled";
    const postType = tagText(item, "wp:post_type") || "post";
    const statusRaw = tagText(item, "wp:status") || "draft";
    const link = tagText(item, "link");
    const slugBase = slugifyPost(tagText(item, "wp:post_name") || title);

    if (postType === "attachment") {
      const url = tagText(item, "wp:attachment_url") || link;
      if (url) result.mediaRefs.push({ url, alt: title === "Untitled" ? "" : title, usedIn: "" });
      continue;
    }
    if (postType === "nav_menu_item" || postType === "revision" || postType === "customize_changeset") {
      result.skipped.push({ title, reason: `"${postType}" entries are site internals, not content.` });
      continue;
    }
    if (statusRaw === "trash" || statusRaw === "auto-draft" || statusRaw === "inherit") {
      result.skipped.push({ title, reason: `Status "${statusRaw}" is not imported.` });
      continue;
    }

    const slug = uniqueSlug(slugBase, taken);
    const refs: ImportedMediaRef[] = [];
    const body = htmlToBody(tagText(item, "content:encoded"), refs, slug);
    for (const ref of refs) result.mediaRefs.push(ref);
    const excerpt = stripTags(tagText(item, "excerpt:encoded"));
    const published = statusRaw === "publish" || statusRaw === "future";
    const postDate = parseWpDate(tagText(item, "wp:post_date_gmt") || tagText(item, "wp:post_date"));
    const publishAt =
      statusRaw === "future" && postDate && Date.parse(postDate) > now.getTime() ? postDate : null;

    if (postType === "page") {
      result.pages.push({ slug, title, body, status: published ? "published" : "draft" });
    } else {
      const categories: string[] = [];
      const tags: string[] = [];
      for (const match of item.matchAll(/<category\s+domain="([^"]+)"[^>]*>([\s\S]*?)<\/category>/gi)) {
        const name = decodeEntities(unwrapCdata(match[2] as string)).trim();
        if (name === "") continue;
        if (match[1] === "post_tag") tags.push(name);
        else if (match[1] === "category") categories.push(name);
      }
      result.posts.push({
        slug,
        title,
        body,
        excerpt,
        cover: "",
        coverAlt: "",
        categories: [...new Set(categories)],
        tags: [...new Set(tags)],
        author: tagText(item, "dc:creator"),
        status: published ? "published" : "draft",
        publishAt,
        seoTitle: "",
        seoDescription: "",
        updatedAt: postDate ?? now.toISOString(),
      });
      if (statusRaw === "private")
        result.problems.push(`"${title}" was private on the old site — it was imported as a draft, not published.`);
    }

    if (link) {
      try {
        const from = new URL(link).pathname;
        const to = postType === "page" ? `/${slug}.html` : `/blog/${slug}.html`;
        if (from !== to && from !== "/") result.redirects.push({ from, to });
      } catch {
        /* unparseable old link — no redirect suggestion */
      }
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Generic HTML pages                                                  */
/* ------------------------------------------------------------------ */

export function parseHtmlPages(
  files: { filename: string; html: string }[],
  options: { existingSlugs?: string[]; asPosts?: boolean; now?: Date } = {},
): MigrationImport {
  const now = options.now ?? new Date();
  const result: MigrationImport = {
    source: "html", posts: [], pages: [], mediaRefs: [], redirects: [], skipped: [], problems: [],
  };
  const taken = new Set(options.existingSlugs ?? []);
  if (files.length > MAX_IMPORT_ITEMS)
    result.problems.push(`Only the first ${MAX_IMPORT_ITEMS} files were read.`);

  for (const file of files.slice(0, MAX_IMPORT_ITEMS)) {
    if (file.html.length > MAX_IMPORT_BYTES) {
      result.skipped.push({ title: file.filename, reason: "File is over 32 MB." });
      continue;
    }
    const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(file.html)?.[1] ?? "";
    const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(file.html)?.[1] ?? "";
    const title = stripTags(h1) || stripTags(titleTag) ||
      file.filename.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ");
    const slugBase = slugifyPost(
      file.filename.split("/").pop()?.replace(/\.[a-z0-9]+$/i, "") || title,
    );
    if (slugBase === "index") {
      result.skipped.push({
        title,
        reason: "That looks like the old home page — rebuild the home page in the Builder instead of importing it.",
      });
      continue;
    }
    const slug = uniqueSlug(slugBase, taken);
    // Prefer the main/article region when the page marks one.
    const main =
      /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(file.html)?.[1] ??
      /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(file.html)?.[1] ??
      /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(file.html)?.[1] ??
      file.html;
    const refs: ImportedMediaRef[] = [];
    let body = htmlToBody(main, refs, slug);
    // The H1 became the title; drop its duplicate heading line.
    body = body.replace(new RegExp(`^## ${escapeRegExp(title)}\\n+`), "");
    for (const ref of refs) result.mediaRefs.push(ref);
    if (body.trim() === "") {
      result.skipped.push({ title, reason: "No readable text was found in that page." });
      taken.delete(slug);
      continue;
    }
    if (options.asPosts) {
      result.posts.push({
        slug, title, body, excerpt: "", cover: "", coverAlt: "",
        categories: [], tags: [], author: "",
        // Imported HTML has no trustworthy publish state: draft first.
        status: "draft", publishAt: null, seoTitle: "", seoDescription: "",
        updatedAt: now.toISOString(),
      });
    } else {
      result.pages.push({ slug, title, body, status: "draft" });
    }
    const from = `/${file.filename.replace(/^\.\//, "")}`;
    const to = options.asPosts ? `/blog/${slug}.html` : `/${slug}.html`;
    if (from !== to) result.redirects.push({ from, to });
  }
  if (result.posts.length + result.pages.length > 0)
    result.problems.push("Imported HTML arrives as drafts — review each one, then publish. Nothing goes live automatically.");
  return result;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ------------------------------------------------------------------ */
/* Plan summary                                                        */
/* ------------------------------------------------------------------ */

export interface MigrationPlanSummary {
  counts: { posts: number; pages: number; mediaRefs: number; redirects: number; skipped: number };
  riskLines: string[];
  summary: string;
}

export function migrationPlanSummary(imported: MigrationImport): MigrationPlanSummary {
  const counts = {
    posts: imported.posts.length,
    pages: imported.pages.length,
    mediaRefs: imported.mediaRefs.length,
    redirects: imported.redirects.length,
    skipped: imported.skipped.length,
  };
  const riskLines: string[] = [
    "Importing adds new content; it does not delete or overwrite anything already on this site. Slug clashes were renamed with a -2 suffix.",
  ];
  if (counts.mediaRefs > 0)
    riskLines.push(
      `${counts.mediaRefs} image${counts.mediaRefs === 1 ? "" : "s"} still point at the old site. Re-upload them to the media library and update the links, or they will break when the old site closes.`,
    );
  if (counts.redirects > 0)
    riskLines.push(
      `${counts.redirects} old address${counts.redirects === 1 ? "" : "es"} changed. Add the suggested redirects so search engines and bookmarks keep working.`,
    );
  const drafts =
    imported.posts.filter((p) => p.status === "draft").length +
    imported.pages.filter((p) => p.status === "draft").length;
  if (drafts > 0)
    riskLines.push(`${drafts} item${drafts === 1 ? "" : "s"} arrive as drafts and need a review before publishing.`);
  if (counts.skipped > 0)
    riskLines.push(`${counts.skipped} item${counts.skipped === 1 ? " was" : "s were"} skipped — see the list for reasons.`);
  return {
    counts,
    riskLines,
    summary:
      `Ready to import ${counts.posts} post${counts.posts === 1 ? "" : "s"} and ` +
      `${counts.pages} page${counts.pages === 1 ? "" : "s"} from ${imported.source === "wxr" ? "the WordPress export" : "the HTML files"}.`,
  };
}
