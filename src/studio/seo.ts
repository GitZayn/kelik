/**
 * Kelik Studio — SEO screen model: per-page titles, meta
 * descriptions, canonical/OG tags, robots directives, business
 * schema, sitemap.xml + robots.txt generation, and plain-English
 * checks. Pure and browser-safe.
 *
 * Everything lives in Kelik source (HEAD TITLE/DESCRIPTION/
 * CANONICAL/OGIMAGE/AUTHOR/PUBLISHED, META "name:robots", and the
 * BUSINESS schema block), so the compiler already emits the tags
 * in both targets and the proof record claims them. This module
 * is the editing/checking layer over that source — it never
 * invents facts: a missing phone stays missing and is reported.
 */

import { getProp, walkBody } from "../ast.js";
import { headExtras } from "../head-extras.js";
import { parse } from "../parser.js";
import { cleanAbsoluteHref, cleanAbsoluteUrl } from "../urls.js";

export interface SeoPageInput {
  name: string;
  /** Output path, e.g. "index.html" or "services.html". */
  path: string;
  source: string;
}

export interface PageSeo {
  page: string;
  path: string;
  title: string;
  description: string;
  canonical: string;
  ogImage: string;
  author: string;
  published: string;
  /** robots meta content, e.g. "index,follow" ("" = not set). */
  robots: string;
  /** True when the page opts out of indexing (noindex). */
  noindex: boolean;
  h1Count: number;
  h1Text: string;
  imageCount: number;
  imagesMissingAlt: number;
  schema: { type: string; name: string } | null;
  parseOk: boolean;
}

export interface SeoCheck {
  id: string;
  page: string;
  level: "pass" | "warn" | "fail";
  /** Plain-English finding. */
  message: string;
  /** What to do about it ("" when passing). */
  fix: string;
}

export interface SeoReport {
  pages: PageSeo[];
  checks: SeoCheck[];
  score: number; // 0-100, pass=1 warn=0.5 fail=0
  counts: { pass: number; warn: number; fail: number };
}

function headText(source: string, prop: string): string {
  const { ast } = parse(source);
  const head = ast?.page?.head;
  if (!head) return "";
  const found = getProp(head.props, prop);
  return found && typeof found.value === "string" ? found.value : "";
}

/** Read the SEO fields of one page from its Kelik source. */
export function pageSeo(input: SeoPageInput): PageSeo {
  const { ast } = parse(input.source);
  const page = ast?.page ?? null;
  let robots = "";
  if (ast) {
    const meta = headExtras(ast).meta.find(
      (m) => m.kind === "name" && m.key.toLowerCase() === "robots",
    );
    robots = meta?.content ?? "";
  }
  let h1Count = 0;
  let h1Text = "";
  let imageCount = 0;
  let imagesMissingAlt = 0;
  walkBody(page?.body?.children ?? [], (node) => {
    if (node.kind === "Leaf" && node.tag === "H1") {
      h1Count += 1;
      if (h1Text === "") h1Text = node.text;
    }
    if (node.kind === "Image") {
      imageCount += 1;
      const alt = getProp(node.props, "ALT");
      if (!alt || typeof alt.value !== "string") imagesMissingAlt += 1;
    }
  });
  let schema: PageSeo["schema"] = null;
  if (page?.business) {
    const name = getProp(page.business.props, "NAME");
    const type = getProp(page.business.props, "TYPE");
    if (name && typeof name.value === "string" && name.value.trim() !== "") {
      schema = {
        name: name.value.trim(),
        type: type && typeof type.value === "string" ? type.value : "LocalBusiness",
      };
    }
  }
  return {
    page: input.name,
    path: input.path,
    title: headText(input.source, "TITLE"),
    description: headText(input.source, "DESCRIPTION"),
    canonical: headText(input.source, "CANONICAL"),
    ogImage: headText(input.source, "OGIMAGE"),
    author: headText(input.source, "AUTHOR"),
    published: headText(input.source, "PUBLISHED"),
    robots,
    noindex: /noindex/i.test(robots),
    h1Count,
    h1Text,
    imageCount,
    imagesMissingAlt,
    schema,
    parseOk: page !== null,
  };
}

const isHttps = (value: string): boolean => /^https:\/\/[^\s"<>]+$/i.test(value.trim());

/**
 * Run the SEO checks for a whole site. `origin` is the site's
 * public https origin when known (canonical/sitemap checks use
 * it; without it those checks say what is missing instead of
 * guessing a domain).
 */
export function seoReport(pages: SeoPageInput[], origin = ""): SeoReport {
  const infos = pages.map(pageSeo);
  const checks: SeoCheck[] = [];
  const add = (id: string, page: string, level: SeoCheck["level"], message: string, fix = "") =>
    checks.push({ id, page, level, message, fix });

  const titles = new Map<string, string[]>();
  const descriptions = new Map<string, string[]>();
  for (const info of infos) {
    if (info.title.trim()) titles.set(info.title.trim().toLowerCase(), [...(titles.get(info.title.trim().toLowerCase()) ?? []), info.page]);
    if (info.description.trim()) descriptions.set(info.description.trim().toLowerCase(), [...(descriptions.get(info.description.trim().toLowerCase()) ?? []), info.page]);
  }

  for (const info of infos) {
    const p = info.page;
    if (!info.parseOk) {
      add("parse", p, "fail", `${p}: the page source could not be read, so its search tags cannot be checked.`, "Fix the page errors shown in Diagnostics first.");
      continue;
    }
    // Title
    const titleLen = info.title.trim().length;
    if (titleLen === 0) add("title", p, "fail", `${p} has no page title — search results would show the file name.`, "Add a clear title (about 30–60 characters) in the SEO screen.");
    else if (titleLen < 15) add("title", p, "warn", `${p} title is very short (${titleLen} characters): “${info.title}”.`, "Say what the page offers and where, e.g. “Driving lessons in Leeds | Your School”.");
    else if (titleLen > 65) add("title", p, "warn", `${p} title is ${titleLen} characters and will likely be cut off in search results.`, "Shorten it to about 60 characters, keeping the main words first.");
    else add("title", p, "pass", `${p} title looks good (${titleLen} characters).`);
    const dupTitle = titles.get(info.title.trim().toLowerCase()) ?? [];
    if (titleLen > 0 && dupTitle.length > 1)
      add("title-duplicate", p, "warn", `${p} shares its title with ${dupTitle.filter((n) => n !== p).join(", ")}.`, "Give every page its own title so search engines can tell them apart.");

    // Description
    const descLen = info.description.trim().length;
    if (descLen === 0) add("description", p, "fail", `${p} has no meta description — search engines will invent the snippet.`, "Write 120–160 characters that sell the page and include a reason to click.");
    else if (descLen < 70) add("description", p, "warn", `${p} meta description is short (${descLen} characters).`, "Aim for 120–160 characters: what you offer, where, and a call to action.");
    else if (descLen > 170) add("description", p, "warn", `${p} meta description is ${descLen} characters and will likely be cut off.`, "Trim it to about 155 characters.");
    else add("description", p, "pass", `${p} meta description looks good (${descLen} characters).`);
    const dupDesc = descriptions.get(info.description.trim().toLowerCase()) ?? [];
    if (descLen > 0 && dupDesc.length > 1)
      add("description-duplicate", p, "warn", `${p} shares its meta description with ${dupDesc.filter((n) => n !== p).join(", ")}.`, "Write a different description for each page.");

    // Canonical + OG (compiler emits OG/Twitter from canonical+title+description)
    if (info.canonical.trim() === "")
      add("canonical", p, "warn", `${p} has no canonical URL, so social-share (Open Graph) tags are not emitted either.`, origin ? `Set the canonical to ${cleanAbsoluteUrl(origin, info.path)}.` : "Add your site address above, then set each page's canonical URL.");
    else if (!isHttps(info.canonical))
      add("canonical", p, "fail", `${p} canonical is not an absolute https address: “${info.canonical}”.`, "Use the full https address of this page.");
    else if (origin && !info.canonical.startsWith(origin.replace(/\/$/, "") + "/") && info.canonical !== origin.replace(/\/$/, ""))
      add("canonical", p, "warn", `${p} canonical points to a different site address than ${origin}.`, "Check the domain — a wrong canonical tells search engines the real page lives elsewhere.");
    else add("canonical", p, "pass", `${p} canonical and social-share tags are set.`);

    if (info.canonical.trim() !== "" && info.ogImage.trim() === "")
      add("og-image", p, "warn", `${p} has no social-share image, so shared links show no picture.`, "Add an https image address (1200×630 works well) as the share image.");
    else if (info.ogImage.trim() !== "" && !isHttps(info.ogImage))
      add("og-image", p, "fail", `${p} share image is not an absolute https address.`, "Use the full https address of the image.");
    else if (info.ogImage.trim() !== "")
      add("og-image", p, "pass", `${p} social-share image is set.`);

    // Indexing
    if (info.noindex)
      add("robots", p, "warn", `${p} is set to noindex — search engines are told to leave it out.`, "Only keep noindex on pages you truly want hidden (thank-you pages, drafts).");
    else add("robots", p, "pass", `${p} can be indexed.`);

    // Heading + images
    if (info.h1Count === 0) add("h1", p, "fail", `${p} has no main heading (H1).`, "Add one H1 that says what the page is about.");
    else if (info.h1Count > 1) add("h1", p, "warn", `${p} has ${info.h1Count} main headings (H1); one clear H1 works best.`, "Demote the others to H2.");
    else add("h1", p, "pass", `${p} has one main heading.`);
    if (info.imagesMissingAlt > 0)
      add("alt", p, "warn", `${p} has ${info.imagesMissingAlt} image(s) without alt text.`, "Describe each image in its ALT text (or ALT \"\" for decoration).");
    else if (info.imageCount > 0) add("alt", p, "pass", `${p} images all carry alt text.`);

    // Schema
    if (info.schema) add("schema", p, "pass", `${p} carries ${info.schema.type} structured data for “${info.schema.name}”.`);
  }

  const anySchema = infos.some((i) => i.schema !== null);
  if (!anySchema && infos.length > 0)
    add("schema", "Site", "warn", "No page carries business structured data (schema), so search engines get no machine-readable name/phone/hours.", "Add a BUSINESS block with your real name, phone, area and hours — usually on the home page. Never invent facts.");

  const counts = { pass: 0, warn: 0, fail: 0 };
  for (const check of checks) counts[check.level] += 1;
  const score = checks.length === 0 ? 100 : Math.round(((counts.pass + counts.warn * 0.5) / checks.length) * 100);
  return { pages: infos, checks, score, counts };
}

/* ---------------- Editing page SEO in source ---------------- */

export interface SeoEdit {
  title?: string;
  description?: string;
  canonical?: string;
  ogImage?: string;
  author?: string;
  /** robots content; "" removes the directive. */
  robots?: string;
}

function quoted(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ")}"`;
}

const EDITABLE: { key: keyof SeoEdit; prop: string }[] = [
  { key: "title", prop: "TITLE" },
  { key: "description", prop: "DESCRIPTION" },
  { key: "canonical", prop: "CANONICAL" },
  { key: "ogImage", prop: "OGIMAGE" },
  { key: "author", prop: "AUTHOR" },
];

/**
 * Apply SEO edits to one page's HEAD. Only the named HEAD lines
 * change; an empty value removes that line. A HEAD block is
 * created when missing. Throws with a plain message on values
 * the compiler would refuse (non-https canonical/OG image).
 */
export function applySeoToSource(source: string, edit: SeoEdit): string {
  for (const [label, value] of [["Canonical URL", edit.canonical], ["Share image", edit.ogImage]] as const) {
    if (value !== undefined && value.trim() !== "" && !isHttps(value))
      throw new Error(`${label} must be a full https address, for example https://example.co.uk/page/`);
  }
  let lines = source.split("\n");
  const headStart = lines.findIndex((l) => /^\s*HEAD\s*$/.test(l));
  if (headStart === -1) {
    const opener = lines.findIndex((l) => /^\s*(PAGE|LAYOUT)\b/.test(l));
    const insertAt = opener === -1 ? 0 : opener + 1;
    lines.splice(insertAt, 0, "  HEAD", "  END HEAD");
  }
  const start = lines.findIndex((l) => /^\s*HEAD\s*$/.test(l));
  let end = -1;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\s*END\b/.test(lines[i] as string)) { end = i; break; }
  }
  if (end === -1) end = lines.length;

  const setLine = (pattern: RegExp, replacement: string | null): void => {
    const idx = lines.findIndex((l, i) => i > start && i < end && pattern.test(l));
    if (replacement === null) {
      if (idx !== -1) { lines.splice(idx, 1); end -= 1; }
      return;
    }
    if (idx !== -1) lines[idx] = replacement;
    else { lines.splice(end, 0, replacement); end += 1; }
  };

  for (const { key, prop } of EDITABLE) {
    const value = edit[key];
    if (value === undefined) continue;
    setLine(new RegExp(`^\\s*${prop}\\s+"`), value.trim() === "" ? null : `    ${prop} ${quoted(value.trim())}`);
  }
  if (edit.robots !== undefined) {
    const robots = edit.robots.trim().toLowerCase();
    if (robots !== "" && !/^(index|noindex)(,(follow|nofollow))?$/.test(robots))
      throw new Error('Robots must be "index,follow", "noindex,follow" or "noindex,nofollow" (or empty for the default).');
    setLine(/^\s*META\s+"name:robots"/, robots === "" ? null : `    META "name:robots" ${quoted(robots)}`);
  }
  return lines.join("\n");
}

/** Fill missing canonicals from the site origin (never overwrites). */
export function fillCanonicals(pages: SeoPageInput[], origin: string): SeoPageInput[] {
  const base = origin.trim().replace(/\/$/, "");
  if (!isHttps(base)) throw new Error("Site address must be a full https address, for example https://example.co.uk");
  return pages.map((page) => {
    const info = pageSeo(page);
    if (info.canonical.trim() !== "") return page;
    const url = cleanAbsoluteUrl(base, page.path);
    return { ...page, source: applySeoToSource(page.source, { canonical: url }) };
  });
}

/* ---------------- sitemap.xml + robots.txt ---------------- */

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * sitemap.xml for the site: every indexable page, canonical URL
 * when set, otherwise origin + path. noindex pages are left out.
 * Throws when no usable origin/canonical exists — a sitemap with
 * invented addresses is worse than none.
 */
export function buildSitemap(pages: SeoPageInput[], origin = ""): string {
  const base = origin.trim().replace(/\/$/, "");
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    const info = pageSeo(page);
    if (info.noindex) continue;
    // The 404 error document is not an indexable page.
    if (/^404\.html?$/i.test(page.path.replace(/^\/+/, ""))) continue;
    let url = cleanAbsoluteHref(info.canonical.trim());
    if (!isHttps(url)) {
      if (!isHttps(base)) continue;
      url = cleanAbsoluteUrl(base, page.path);
    }
    if (seen.has(url)) continue;
    seen.add(url);
    const lastmod = /^\d{4}-\d{2}-\d{2}/.test(info.published) ? `\n    <lastmod>${escapeXml(info.published.slice(0, 10))}</lastmod>` : "";
    urls.push(`  <url>\n    <loc>${escapeXml(url)}</loc>${lastmod}\n  </url>`);
  }
  if (urls.length === 0)
    throw new Error("No sitemap could be built: add your site https address (or canonical URLs) first, and make sure at least one page allows indexing.");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

/** robots.txt pointing at the sitemap, with any extra disallows. */
export function buildRobotsTxt(origin: string, disallow: string[] = []): string {
  const base = origin.trim().replace(/\/$/, "");
  if (!isHttps(base)) throw new Error("Site address must be a full https address, for example https://example.co.uk");
  const lines = ["User-agent: *", "Allow: /"];
  for (const path of disallow) {
    const clean = path.trim();
    if (clean === "") continue;
    lines.push(`Disallow: ${clean.startsWith("/") ? clean : `/${clean}`}`);
  }
  lines.push("", `Sitemap: ${base}/sitemap.xml`, "");
  return lines.join("\n");
}

/** Both files as a publish-ready map. */
export function seoFiles(pages: SeoPageInput[], origin: string): Record<string, string> {
  return {
    "sitemap.xml": buildSitemap(pages, origin),
    "robots.txt": buildRobotsTxt(origin),
  };
}
