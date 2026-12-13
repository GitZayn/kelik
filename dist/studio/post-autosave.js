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
import { isVisiblePost, visiblePosts } from "./blog.js";
import { sha256Hex } from "./content-api.js";
/* ------------------------------------------------------------------ */
/* Post formats                                                        */
/* ------------------------------------------------------------------ */
export const POST_FORMATS = [
    "standard", "aside", "gallery", "link", "image",
    "quote", "status", "video", "audio", "chat",
];
export const POST_FORMAT_INFO = [
    { id: "standard", label: "Standard", hint: "A normal post with title and body." },
    { id: "aside", label: "Aside", hint: "A short note, usually without a title emphasis." },
    { id: "gallery", label: "Gallery", hint: "A set of images with a short introduction." },
    { id: "link", label: "Link", hint: "Points readers to another page; the first link is the headline." },
    { id: "image", label: "Image", hint: "One main image with a caption." },
    { id: "quote", label: "Quote", hint: "A quotation with its source." },
    { id: "status", label: "Status", hint: "A one-line update, like a social post." },
    { id: "video", label: "Video", hint: "A video embed/link with a short introduction." },
    { id: "audio", label: "Audio", hint: "An audio file or episode with notes." },
    { id: "chat", label: "Chat", hint: "A conversation transcript, one speaker per line." },
];
export function normalisePostFormat(value) {
    return typeof value === "string" && POST_FORMATS.includes(value)
        ? value
        : "standard";
}
export function setPostFormat(posts, slug, format) {
    if (!posts.some((p) => p.slug === slug))
        throw new Error(`Post "${slug}" was not found.`);
    return posts.map((p) => (p.slug === slug ? { ...p, format } : p));
}
/** Plain-English format guidance problems (warnings, not blockers). */
export function postFormatProblems(post) {
    const format = normalisePostFormat(post.format);
    const problems = [];
    const imageCount = (post.body.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length;
    switch (format) {
        case "link":
            if (!/\[[^\]]+\]\((https?:\/\/[^)]+)\)/.test(post.body))
                problems.push("A link post needs a link in the body — add one like [Read the article](https://example.co.uk).");
            break;
        case "gallery":
            if (imageCount < 2)
                problems.push("A gallery post needs at least two images in the body.");
            break;
        case "image":
            if (imageCount === 0 && post.cover === "")
                problems.push("An image post needs a cover image or an image in the body.");
            break;
        case "quote":
            if (!/^>\s+/m.test(post.body))
                problems.push("A quote post should put the quotation in a > quote block, with the source after it.");
            break;
        case "status":
            if (post.body.trim().length > 280)
                problems.push("A status post is a one-line update (280 characters) — this body is longer. Consider the standard format.");
            break;
        case "video":
            if (!/(youtube\.com|youtu\.be|vimeo\.com|\.mp4\b)/i.test(post.body))
                problems.push("A video post needs a video link (YouTube, Vimeo or an .mp4) in the body.");
            break;
        case "audio":
            if (!/(\.mp3\b|\.m4a\b|\.ogg\b|soundcloud\.com|spotify\.com)/i.test(post.body))
                problems.push("An audio post needs an audio link (.mp3/.m4a or a streaming page) in the body.");
            break;
        case "chat":
            if (!/^[A-Za-z][\w ]{0,30}:\s+/m.test(post.body))
                problems.push("A chat post reads as a transcript — one speaker per line, like \"Sam: Hello\".");
            break;
        default:
            break;
    }
    return problems;
}
/* ------------------------------------------------------------------ */
/* Sticky posts                                                        */
/* ------------------------------------------------------------------ */
export function setSticky(posts, slug, sticky) {
    const post = posts.find((p) => p.slug === slug);
    if (!post)
        throw new Error(`Post "${slug}" was not found.`);
    return posts.map((p) => (p.slug === slug ? { ...p, sticky } : p));
}
/**
 * Archive order with stickies first. Only visible posts are
 * returned (draft/scheduled stickies pin nothing and leak
 * nothing); within each group the normal blog order applies.
 */
export function stickyFirstOrder(posts, now) {
    const visible = visiblePosts(posts, now);
    return [...visible.filter((p) => p.sticky), ...visible.filter((p) => !p.sticky)];
}
export function stickyPosts(posts, now) {
    return posts.filter((p) => p.sticky && isVisiblePost(p, now));
}
/* ------------------------------------------------------------------ */
/* Autosave                                                            */
/* ------------------------------------------------------------------ */
/** Writing fields an autosave captures — never slug/status/schedule. */
export const AUTOSAVE_FIELDS = [
    "title", "body", "excerpt", "cover", "coverAlt",
    "categories", "tags", "author", "seoTitle", "seoDescription",
];
export const AUTOSAVE_INTERVAL_MS = 60_000;
export const AUTOSAVE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
function snapshotOf(post) {
    return {
        title: post.title,
        body: post.body,
        excerpt: post.excerpt,
        cover: post.cover,
        coverAlt: post.coverAlt,
        categories: [...post.categories],
        tags: [...post.tags],
        author: post.author,
        seoTitle: post.seoTitle,
        seoDescription: post.seoDescription,
        format: normalisePostFormat(post.format),
        sticky: post.sticky === true,
    };
}
export function autosaveHash(post) {
    return sha256Hex(JSON.stringify(snapshotOf(post)));
}
/**
 * Capture an autosave. Returns null when nothing changed since
 * `previous` (same slug/author/hash) so the editor does not
 * churn storage every interval.
 */
export function createAutosave(post, author, previous = null, now = new Date()) {
    if (author.trim() === "")
        throw new Error("An autosave needs the editor's name.");
    const hash = autosaveHash(post);
    if (previous && previous.slug === post.slug && previous.author === author && previous.hash === hash)
        return null;
    return {
        slug: post.slug,
        author,
        savedAt: now.toISOString(),
        baseUpdatedAt: post.updatedAt,
        snapshot: snapshotOf(post),
        hash,
    };
}
/** Is an autosave due? Dirty + interval elapsed (or never saved). */
export function autosaveDue(lastSavedAt, dirty, now = new Date(), intervalMs = AUTOSAVE_INTERVAL_MS) {
    if (!dirty)
        return false;
    if (lastSavedAt === null)
        return true;
    const last = Date.parse(lastSavedAt);
    return Number.isNaN(last) || now.getTime() - last >= intervalMs;
}
/**
 * A conflict means the saved post moved on after the autosave's
 * base and differs from the snapshot — restoring would undo
 * someone's saved work, so the owner must choose.
 */
export function autosaveConflict(post, autosave) {
    if (post.slug !== autosave.slug)
        return { conflict: true, message: "This autosave belongs to a different post." };
    const movedOn = Date.parse(post.updatedAt) > Date.parse(autosave.baseUpdatedAt);
    if (movedOn && autosaveHash(post) !== autosave.hash)
        return {
            conflict: true,
            message: "This post was saved again after the autosave started, and the saved version differs. " +
                "Restoring the autosave would undo that saved work — compare before you choose.",
        };
    return { conflict: false, message: "" };
}
/**
 * Restore an autosave onto the post. Writing fields only: slug,
 * status and publishAt always come from the saved post, so an
 * autosave can never publish or reschedule anything.
 */
export function restoreAutosave(post, autosave, options = {}) {
    if (post.slug !== autosave.slug)
        throw new Error("This autosave belongs to a different post.");
    const conflict = autosaveConflict(post, autosave);
    if (conflict.conflict && !options.force)
        throw new Error(conflict.message);
    const s = autosave.snapshot;
    return {
        ...post,
        title: s.title ?? post.title,
        body: s.body ?? post.body,
        excerpt: s.excerpt ?? post.excerpt,
        cover: s.cover ?? post.cover,
        coverAlt: s.coverAlt ?? post.coverAlt,
        categories: s.categories ? [...s.categories] : post.categories,
        tags: s.tags ? [...s.tags] : post.tags,
        author: s.author ?? post.author,
        seoTitle: s.seoTitle ?? post.seoTitle,
        seoDescription: s.seoDescription ?? post.seoDescription,
        format: s.format ?? post.format,
        sticky: s.sticky ?? post.sticky,
        slug: post.slug,
        status: post.status,
        publishAt: post.publishAt,
        updatedAt: (options.now ?? new Date()).toISOString(),
    };
}
/** Keep the newest autosave per slug+author; drop stale ones. */
export function pruneAutosaves(records, now = new Date(), maxAgeMs = AUTOSAVE_MAX_AGE_MS) {
    const newest = new Map();
    for (const record of records) {
        const at = Date.parse(record.savedAt);
        if (Number.isNaN(at) || now.getTime() - at > maxAgeMs)
            continue;
        const key = `${record.slug}\u0000${record.author}`;
        const existing = newest.get(key);
        if (!existing || Date.parse(record.savedAt) > Date.parse(existing.savedAt))
            newest.set(key, record);
    }
    return [...newest.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}
/** Latest autosave for a post (optionally one author's), or null. */
export function latestAutosave(records, slug, author) {
    const matches = records
        .filter((r) => r.slug === slug && (author === undefined || r.author === author))
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    return matches[0] ?? null;
}
/** Tolerant read of persisted autosaves. */
export function parseAutosaves(value) {
    if (!Array.isArray(value))
        return [];
    const out = [];
    for (const row of value) {
        if (row === null || typeof row !== "object" || Array.isArray(row))
            continue;
        const r = row;
        if (typeof r.slug !== "string" || typeof r.author !== "string" || typeof r.savedAt !== "string")
            continue;
        if (r.snapshot === null || typeof r.snapshot !== "object" || Array.isArray(r.snapshot))
            continue;
        // Strip anything outside the autosave field set — a tampered
        // record must not smuggle status/slug changes into a restore.
        const raw = r.snapshot;
        const snapshot = {};
        for (const field of AUTOSAVE_FIELDS) {
            if (raw[field] !== undefined)
                snapshot[field] = raw[field];
        }
        if (raw.format !== undefined)
            snapshot.format = normalisePostFormat(raw.format);
        if (typeof raw.sticky === "boolean")
            snapshot.sticky = raw.sticky;
        out.push({
            slug: r.slug,
            author: r.author,
            savedAt: r.savedAt,
            baseUpdatedAt: typeof r.baseUpdatedAt === "string" ? r.baseUpdatedAt : "",
            snapshot,
            hash: typeof r.hash === "string" ? r.hash : "",
        });
    }
    return out;
}
//# sourceMappingURL=post-autosave.js.map