/**
 * Kelik Studio — Permalinks & redirects manager (shared, browser-safe).
 *
 * Renaming a page address must never break a shared link: when a
 * page moves, Studio records a redirect from the old address to
 * the new one and rewrites internal links. Redirects are
 * validated (no loops, no chains left unflattened, no shadowing
 * a live page, safe targets only) and published as static
 * redirect pages — a small HTML file at the old address with a
 * canonical link and instant refresh — plus a plain `_redirects`
 * list and `redirects.json` for hosts/tools that read them.
 * Static redirect pages work on any static hosting, which is
 * the honest Kelik way: no server rules required.
 */

import { cleanPagePath } from "../urls.js";

export type RedirectStatus = 301 | 302 | 307 | 308;

export interface Redirect {
  id: string;
  /** Old site path, e.g. "old-page.html" (no leading slash). */
  from: string;
  /** New site path or full https address. */
  to: string;
  status: RedirectStatus;
  /** Why it exists, e.g. "Page renamed in Studio". */
  note: string;
  createdAt: string;
}

export const REDIRECT_STATUSES: { id: RedirectStatus; label: string; hint: string }[] = [
  { id: 301, label: "301 — moved permanently", hint: "Search engines pass ranking to the new address. Use for renames." },
  { id: 302, label: "302 — moved temporarily", hint: "The old address will come back." },
  { id: 307, label: "307 — temporary, keep method", hint: "Temporary move that preserves the request method." },
  { id: 308, label: "308 — permanent, keep method", hint: "Permanent move that preserves the request method." },
];

/** Normalise a site path: no leading slash, .html ending kept as written. */
export function normaliseSitePath(path: string): string {
  let p = path.trim().replace(/^https?:\/\/[^/]+/i, "");
  p = p.replace(/[?#].*$/, "").replace(/^\/+/, "").replace(/\/+$/, "");
  if (p === "" || p === "index" || p === "index.html") return "index.html";
  // Clean public addresses: "about.html" and "about/" are the
  // same page, stored in the internal .html spelling so page
  // identity stays stable; publishing emits /about/.
  if (!p.includes(".")) return `${p}.html`;
  return p;
}

export function slugifyPermalink(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The public path for a page slug under a permalink structure. */
export function permalinkFor(
  slug: string,
  structure: "postname" | "date-postname" | "plain",
  options: { date?: string; index?: number; blog?: boolean } = {},
): string {
  const clean = slugifyPermalink(slug) || "page";
  if (structure === "plain") {
    return options.blog ? `blog/post-${options.index ?? 1}/` : `page-${options.index ?? 1}/`;
  }
  if (structure === "date-postname" && options.blog && options.date) {
    const [year, month] = options.date.split("-");
    if (year && month) return `blog/${year}/${month}/${clean}/`;
  }
  return options.blog ? `blog/${clean}/` : `${clean}/`;
}

function isExternal(to: string): boolean {
  return /^https?:\/\//i.test(to);
}

export function validateRedirect(
  redirect: Pick<Redirect, "from" | "to" | "status">,
  existing: Redirect[],
  livePaths: string[] = [],
): string[] {
  const problems: string[] = [];
  const from = normaliseSitePath(redirect.from);
  const to = isExternal(redirect.to) ? redirect.to.trim() : normaliseSitePath(redirect.to);
  if (!/^[a-z0-9][a-z0-9\-._\/]*$/i.test(from) || from.includes("..")) {
    problems.push("The old address must be a site path like old-page.html.");
  }
  if (/^(javascript|vbscript|data):/i.test(redirect.to.trim())) {
    problems.push("That destination is not allowed.");
  } else if (!isExternal(to) && (!/^[a-z0-9][a-z0-9\-._\/]*$/i.test(to) || to.includes(".."))) {
    problems.push("The new address must be a site path like new-page.html or a full https:// address.");
  }
  if (from === to) problems.push("The old and new addresses are the same — nothing to redirect.");
  if (!REDIRECT_STATUSES.some((s) => s.id === redirect.status)) {
    problems.push("Choose a redirect type (301, 302, 307 or 308).");
  }
  if (livePaths.map(normaliseSitePath).includes(from)) {
    problems.push(`"${from}" is a live page — a redirect there would hide it. Rename the page first, or pick another old address.`);
  }
  if (existing.some((r) => normaliseSitePath(r.from) === from)) {
    problems.push(`There is already a redirect from "${from}". Edit that one instead.`);
  }
  // Loop check: follow the chain from `to` through existing redirects.
  const byFrom = new Map(existing.map((r) => [normaliseSitePath(r.from), r]));
  let cursor = to;
  const seen = new Set<string>([from]);
  for (let hops = 0; hops < 20; hops += 1) {
    if (isExternal(cursor)) break;
    if (seen.has(cursor)) {
      problems.push("That would create a redirect loop — visitors would bounce forever.");
      break;
    }
    seen.add(cursor);
    const next = byFrom.get(cursor);
    if (!next) break;
    cursor = isExternal(next.to) ? next.to : normaliseSitePath(next.to);
  }
  return problems;
}

let redirectCounter = 0;

export function addRedirect(
  redirects: Redirect[],
  input: { from: string; to: string; status?: RedirectStatus; note?: string; now?: string },
  livePaths: string[] = [],
): Redirect[] {
  const candidate = {
    from: normaliseSitePath(input.from),
    to: isExternal(input.to) ? input.to.trim() : normaliseSitePath(input.to),
    status: input.status ?? 301,
  };
  const problems = validateRedirect(candidate, redirects, livePaths);
  if (problems.length > 0) throw new Error(problems[0]);
  redirectCounter += 1;
  // Flatten chains: anything pointing at the old address now
  // points straight at the final destination.
  const flattened = redirects.map((r) =>
    !isExternal(r.to) && normaliseSitePath(r.to) === candidate.from
      ? { ...r, to: candidate.to }
      : r,
  );
  return [
    ...flattened,
    {
      id: `redirect-${Date.now().toString(36)}-${redirectCounter}`,
      ...candidate,
      note: (input.note ?? "").trim().slice(0, 200),
      createdAt: input.now ?? new Date().toISOString(),
    },
  ];
}

export function updateRedirect(
  redirects: Redirect[],
  id: string,
  patch: Partial<Pick<Redirect, "from" | "to" | "status" | "note">>,
  livePaths: string[] = [],
): Redirect[] {
  const current = redirects.find((r) => r.id === id);
  if (!current) throw new Error("That redirect was not found — reload and try again.");
  const next = { ...current, ...patch };
  next.from = normaliseSitePath(next.from);
  next.to = isExternal(next.to) ? next.to.trim() : normaliseSitePath(next.to);
  const problems = validateRedirect(next, redirects.filter((r) => r.id !== id), livePaths);
  if (problems.length > 0) throw new Error(problems[0]);
  return redirects.map((r) => (r.id === id ? next : r));
}

export function deleteRedirect(redirects: Redirect[], id: string): Redirect[] {
  return redirects.filter((r) => r.id !== id);
}

/** Resolve a path through the redirect table (final destination). */
export function resolveRedirect(redirects: Redirect[], path: string): string | null {
  const byFrom = new Map(redirects.map((r) => [normaliseSitePath(r.from), r]));
  let cursor = normaliseSitePath(path);
  const seen = new Set<string>();
  for (let hops = 0; hops < 20; hops += 1) {
    const hit = byFrom.get(cursor);
    if (!hit) return hops === 0 ? null : cursor;
    if (seen.has(cursor)) return null;
    seen.add(cursor);
    if (isExternal(hit.to)) return hit.to;
    cursor = normaliseSitePath(hit.to);
  }
  return null;
}

/* ---------------- Page rename ---------------- */

export interface PermalinkPage {
  file: string;
  path: string;
  label: string;
  source: string;
}

/**
 * Rename a page's public address: update its path, rewrite
 * internal links (`URL "old.html"`, `"/old.html"`) on every
 * page, and record a 301 from old to new. The home page keeps
 * index.html. Returns updated pages + redirects.
 */
export function renamePagePermalink(
  pages: PermalinkPage[],
  redirects: Redirect[],
  file: string,
  newSlug: string,
  now?: string,
): { pages: PermalinkPage[]; redirects: Redirect[]; oldPath: string; newPath: string } {
  const page = pages.find((p) => p.file === file);
  if (!page) throw new Error("That page was not found — reload and try again.");
  const oldPath = normaliseSitePath(page.path);
  if (oldPath === "index.html") {
    throw new Error("The home page always lives at index.html — its address cannot be renamed.");
  }
  const slug = slugifyPermalink(newSlug);
  if (slug === "" || slug === "index") {
    throw new Error("The new address must be lowercase words joined by hyphens, and cannot be \"index\".");
  }
  const dir = oldPath.includes("/") ? oldPath.slice(0, oldPath.lastIndexOf("/") + 1) : "";
  const newPath = `${dir}${slug}.html`;
  if (newPath === oldPath) throw new Error("That is already this page's address.");
  if (pages.some((p) => p.file !== file && normaliseSitePath(p.path) === newPath)) {
    throw new Error(`Another page already lives at ${newPath} — pick another address.`);
  }
  const nextPages = pages.map((p) => {
    const source = p.source
      .split(`"${oldPath}"`).join(`"${newPath}"`)
      .split(`"/${oldPath}"`).join(`"/${newPath}"`);
    return { ...p, path: p.file === file ? newPath : p.path, source };
  });
  // Drop any stale redirect that claimed the new address, then
  // record old → new (addRedirect flattens chains into it).
  const cleaned = redirects.filter((r) => normaliseSitePath(r.from) !== newPath);
  const nextRedirects = addRedirect(
    cleaned,
    { from: oldPath, to: newPath, status: 301, note: `Page renamed in Studio (${page.label})`, now },
    nextPages.map((p) => p.path),
  );
  return { pages: nextPages, redirects: nextRedirects, oldPath, newPath };
}

/* ---------------- Publish output ---------------- */

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Relative href from one site path to another (for redirect pages). */
function relativeHref(fromPath: string, to: string): string {
  if (isExternal(to)) return to;
  if (to === "") {
    const depth = fromPath.split("/").filter(Boolean).length - 1;
    return depth > 0 ? "../".repeat(depth) : "./";
  }
  const fromDir = fromPath.split("/").slice(0, -1).filter(Boolean);
  const toParts = to.split("/").filter(Boolean);
  let common = 0;
  while (common < fromDir.length && common < toParts.length - 1 && fromDir[common] === toParts[common]) common += 1;
  const joined = [...Array.from({ length: fromDir.length - common }, () => ".."), ...toParts.slice(common)].join("/");
  return to.endsWith("/") && !joined.endsWith("/") ? `${joined}/` : joined;
}

/** One static redirect page (canonical + instant refresh + link). */
export function redirectPageHtml(redirect: Redirect): string {
  // cleanPagePath maps index.html -> "" (home) and
  // about/index.html -> "about/"; a plain .html strip would
  // send home redirects to the non-existent /index/.
  const cleanTo = isExternal(redirect.to) ? redirect.to : cleanPagePath(normaliseSitePath(redirect.to));
  const href = escapeHtml(relativeHref(normaliseSitePath(redirect.from), cleanTo));
  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    "<title>Page moved</title>",
    `<link rel="canonical" href="${href}">`,
    `<meta http-equiv="refresh" content="0; url=${href}">`,
    '<meta name="robots" content="noindex">',
    "</head>",
    "<body>",
    `<p>This page has moved to <a href="${href}">${href}</a>.</p>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/**
 * Files to publish for the redirect table: one static page per
 * redirect, a `_redirects` list, and `redirects.json`.
 */
export function redirectOutputFiles(redirects: Redirect[]): Record<string, string> {
  const files: Record<string, string> = {};
  for (const redirect of redirects) {
    files[normaliseSitePath(redirect.from)] = redirectPageHtml(redirect);
  }
  if (redirects.length > 0) {
    files["_redirects"] =
      redirects
        .map((r) => `/${normaliseSitePath(r.from)}  ${isExternal(r.to) ? r.to : `/${cleanPagePath(normaliseSitePath(r.to))}`}  ${r.status}`)
        .join("\n") + "\n";
    files["redirects.json"] = `${JSON.stringify({ redirects }, null, 2)}\n`;
  }
  return files;
}

/** Coerce untrusted JSON into a redirect table. */
export function parseRedirects(value: unknown): Redirect[] {
  if (!Array.isArray(value)) return [];
  const out: Redirect[] = [];
  for (const row of value.slice(0, 500)) {
    if (row === null || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.from !== "string" || typeof r.to !== "string") continue;
    const status = REDIRECT_STATUSES.some((s) => s.id === r.status) ? (r.status as RedirectStatus) : 301;
    const candidate = {
      from: normaliseSitePath(r.from),
      to: isExternal(r.to) ? r.to.trim() : normaliseSitePath(r.to),
      status,
    };
    if (validateRedirect(candidate, out).length > 0) continue;
    out.push({
      id: typeof r.id === "string" ? r.id.slice(0, 80) : `redirect-${out.length + 1}`,
      ...candidate,
      note: typeof r.note === "string" ? r.note.slice(0, 200) : "",
      createdAt: typeof r.createdAt === "string" ? r.createdAt : "",
    });
  }
  return out;
}
