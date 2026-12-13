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

export const COMMENTS_FILE = "blog/comments.json";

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

export const COMMENT_SETTINGS_DEFAULTS: CommentSettings = {
  holdAll: true,
  maxLinks: 2,
  blockedWords: [],
  closeAfterDays: 0,
};

export interface CommentStore {
  settings: CommentSettings;
  comments: SiteComment[];
}

export function emptyCommentStore(): CommentStore {
  return { settings: { ...COMMENT_SETTINGS_DEFAULTS, blockedWords: [] }, comments: [] };
}

function asString(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function normaliseSettings(raw: unknown): CommentSettings {
  const r = raw !== null && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
  return {
    holdAll: r.holdAll !== false,
    maxLinks: typeof r.maxLinks === "number" && r.maxLinks >= 0 && r.maxLinks <= 20
      ? Math.floor(r.maxLinks)
      : COMMENT_SETTINGS_DEFAULTS.maxLinks,
    blockedWords: Array.isArray(r.blockedWords)
      ? r.blockedWords.filter((w): w is string => typeof w === "string").map((w) => w.trim().toLowerCase()).filter(Boolean).slice(0, 200)
      : [],
    closeAfterDays: typeof r.closeAfterDays === "number" && r.closeAfterDays >= 0 && r.closeAfterDays <= 3650
      ? Math.floor(r.closeAfterDays)
      : 0,
  };
}

const STATUSES: CommentStatus[] = ["pending", "approved", "spam", "trash"];

export function parseCommentsFile(raw: string | null): { store: CommentStore; problems: string[] } {
  if (raw === null || raw.trim() === "") return { store: emptyCommentStore(), problems: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { store: emptyCommentStore(), problems: ["The comment store (blog/comments.json) is not valid JSON. Restore it from history or fix the file."] };
  }
  const record = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : null;
  if (!record || !Array.isArray(record.comments)) {
    return { store: emptyCommentStore(), problems: ["The comment store (blog/comments.json) must be an object with a \"comments\" list."] };
  }
  const problems: string[] = [];
  const comments: SiteComment[] = [];
  const seen = new Set<string>();
  for (const entry of record.comments) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      problems.push("A comment entry is not an object and was skipped.");
      continue;
    }
    const r = entry as Record<string, unknown>;
    const comment: SiteComment = {
      id: asString(r.id).trim(),
      postSlug: asString(r.postSlug).trim(),
      parentId: asString(r.parentId).trim(),
      author: asString(r.author).trim(),
      email: asString(r.email).trim(),
      body: asString(r.body),
      status: STATUSES.includes(r.status as CommentStatus) ? (r.status as CommentStatus) : "pending",
      createdAt: asString(r.createdAt).trim(),
      spamReason: asString(r.spamReason).trim(),
    };
    if (comment.id === "" || seen.has(comment.id)) {
      problems.push("A comment has a missing or duplicate id and was skipped.");
      continue;
    }
    seen.add(comment.id);
    comments.push(comment);
  }
  return { store: { settings: normaliseSettings(record.settings), comments }, problems };
}

export function serialiseComments(store: CommentStore): string {
  const comments = [...store.comments].sort((a, b) =>
    a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt.localeCompare(b.createdAt));
  return `${JSON.stringify({ settings: store.settings, comments }, null, 2)}\n`;
}

/* ------------------------------------------------------------------ */
/* Spam check                                                          */
/* ------------------------------------------------------------------ */

export function countLinks(body: string): number {
  return (body.match(/https?:\/\/|www\./gi) ?? []).length;
}

/**
 * Plain, explainable spam scoring — every hold names its reason
 * so moderation is never a black box. Returns "" when clean.
 */
export function spamReasonFor(
  input: { author: string; email: string; body: string },
  settings: CommentSettings,
  existing: SiteComment[],
): string {
  const body = input.body.toLowerCase();
  for (const word of settings.blockedWords) {
    if (word !== "" && body.includes(word)) return `Contains a blocked word ("${word}").`;
  }
  const links = countLinks(input.body);
  if (links > settings.maxLinks) return `Has ${links} links (limit ${settings.maxLinks}).`;
  if (/(.)\1{9,}/.test(input.body)) return "Looks like repeated-character spam.";
  const duplicate = existing.some(
    (c) => c.email.toLowerCase() === input.email.toLowerCase() &&
      c.body.trim().toLowerCase() === input.body.trim().toLowerCase() &&
      c.status !== "trash",
  );
  if (duplicate) return "Same comment already submitted.";
  if (/\[url=|<a\s/i.test(input.body)) return "Contains markup links.";
  return "";
}

/* ------------------------------------------------------------------ */
/* Submit + moderate                                                   */
/* ------------------------------------------------------------------ */

let fallbackCounter = 0;
export function newCommentId(now: Date): string {
  fallbackCounter += 1;
  return `c-${now.getTime().toString(36)}-${fallbackCounter.toString(36)}`;
}

export function submitComment(
  store: CommentStore,
  input: {
    postSlug: string;
    parentId?: string;
    author: string;
    email: string;
    body: string;
    /** Honeypot field: humans leave it empty. */
    website?: string;
    postPublishedAt?: string | null;
  },
  now = new Date(),
): SiteComment {
  const author = input.author.trim();
  const email = input.email.trim();
  const body = input.body.trim();
  if (author === "" || author.length > 80) throw new Error("Please give your name (up to 80 characters).");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Please give a valid email address — it is never shown publicly.");
  if (body === "" || body.length > 5000) throw new Error("Please write a comment (up to 5,000 characters).");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.postSlug)) throw new Error("That post was not found.");
  const parentId = (input.parentId ?? "").trim();
  if (parentId !== "") {
    const parent = store.comments.find((c) => c.id === parentId);
    if (!parent || parent.postSlug !== input.postSlug || parent.status !== "approved") {
      throw new Error("That comment can no longer be replied to.");
    }
  }
  if (store.settings.closeAfterDays > 0 && input.postPublishedAt) {
    const ageMs = now.getTime() - Date.parse(input.postPublishedAt);
    if (!Number.isNaN(ageMs) && ageMs > store.settings.closeAfterDays * 24 * 60 * 60 * 1000) {
      throw new Error("Comments are closed on this post.");
    }
  }
  // Honeypot filled = bot. Accept silently into spam so the bot
  // learns nothing, exactly like a held comment looks.
  const honeypot = (input.website ?? "").trim() !== "";
  const reason = honeypot ? "Honeypot field was filled (bot)." : spamReasonFor({ author, email, body }, store.settings, store.comments);
  const comment: SiteComment = {
    id: newCommentId(now),
    postSlug: input.postSlug,
    parentId,
    author,
    email,
    body,
    status: reason !== "" ? "spam" : store.settings.holdAll ? "pending" : "approved",
    createdAt: now.toISOString(),
    spamReason: reason,
  };
  store.comments.push(comment);
  return comment;
}

export type ModerationAction = "approve" | "hold" | "spam" | "trash" | "restore" | "delete";

const ACTION_STATUS: Record<Exclude<ModerationAction, "delete">, CommentStatus> = {
  approve: "approved",
  hold: "pending",
  spam: "spam",
  trash: "trash",
  restore: "pending",
};

/** Moderate one comment. Delete only works from trash (two-step). */
export function moderateComment(store: CommentStore, id: string, action: ModerationAction): SiteComment | null {
  const index = store.comments.findIndex((c) => c.id === id);
  if (index === -1) throw new Error("That comment was not found.");
  const comment = store.comments[index] as SiteComment;
  if (action === "delete") {
    if (comment.status !== "trash") {
      throw new Error("Move the comment to trash first, then delete it for good.");
    }
    store.comments.splice(index, 1);
    return null;
  }
  comment.status = ACTION_STATUS[action];
  if (action === "approve") comment.spamReason = "";
  return comment;
}

/** Bulk moderation; returns how many comments actually changed. */
export function moderateComments(store: CommentStore, ids: string[], action: ModerationAction): number {
  let changed = 0;
  for (const id of [...new Set(ids)].slice(0, 500)) {
    try {
      moderateComment(store, id, action);
      changed += 1;
    } catch {
      /* unknown id / delete-not-in-trash: skip, count honestly */
    }
  }
  return changed;
}

/** Empty the trash for good. */
export function emptyCommentTrash(store: CommentStore): number {
  const before = store.comments.length;
  store.comments = store.comments.filter((c) => c.status !== "trash");
  return before - store.comments.length;
}

export function commentCounts(store: CommentStore): Record<CommentStatus, number> {
  const counts: Record<CommentStatus, number> = { pending: 0, approved: 0, spam: 0, trash: 0 };
  for (const c of store.comments) counts[c.status] += 1;
  return counts;
}

export function listComments(
  store: CommentStore,
  filter: { status?: CommentStatus | "all"; postSlug?: string; query?: string } = {},
): SiteComment[] {
  const query = (filter.query ?? "").trim().toLowerCase();
  return store.comments
    .filter((c) => !filter.status || filter.status === "all" || c.status === filter.status)
    .filter((c) => !filter.postSlug || c.postSlug === filter.postSlug)
    .filter((c) => query === "" || `${c.author} ${c.email} ${c.body} ${c.postSlug}`.toLowerCase().includes(query))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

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

export function publicComments(store: CommentStore, postSlug: string): PublicComment[] {
  const approved = store.comments
    .filter((c) => c.postSlug === postSlug && c.status === "approved")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const byId = new Map<string, PublicComment>();
  for (const c of approved) {
    byId.set(c.id, { id: c.id, author: c.author, body: c.body, createdAt: c.createdAt, replies: [] });
  }
  const roots: PublicComment[] = [];
  for (const c of approved) {
    const node = byId.get(c.id) as PublicComment;
    const parent = c.parentId ? byId.get(c.parentId) : undefined;
    if (parent) parent.replies.push(node);
    else roots.push(node);
  }
  return roots;
}

export function updateCommentSettings(store: CommentStore, patch: Partial<CommentSettings>): CommentSettings {
  store.settings = normaliseSettings({ ...store.settings, ...patch });
  return store.settings;
}
