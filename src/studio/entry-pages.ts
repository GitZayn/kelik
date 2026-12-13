/**
 * Kelik Studio — build-time rendering for custom content types.
 *
 * Entries become real Kelik pages at build/publish time, the
 * same way blog posts do (blog.ts `prepareBlog`): one archive
 * page per type that has one (`/<base>/`), one single page per
 * published entry (`/<base>/<slug>/`), and one archive per
 * taxonomy term in use (`/<taxonomy>/<term>/`). Sources are
 * plain Kelik, so they compile, proof-verify and inherit the
 * site layout like every other page. Entry content is data,
 * never HTML — a field value cannot inject markup.
 *
 * Visibility gate: only `published` entries are generated,
 * listed, linked or named. Drafts never appear in a generated
 * source; a relationship pointing at a draft (or a deleted
 * entry) renders without that link and is reported as a
 * problem instead of leaking or breaking the build.
 */

import type { KelikProject, ProjectPageEntry } from "../project.js";
import { overlayProvider, type FileProvider } from "../editor/model.js";
import { bodyToKelikLines, dateLabel, excerptFromBody, relFrom } from "./blog.js";
import { globalCssFromConfigJson, globalCssLines } from "../global-css.js";
import {
  archivePermalink,
  entryPermalink,
  getContentType,
  getTaxonomy,
  listEntries,
  resolveRelationship,
  termAndDescendants,
  type ContentEntry,
  type ContentProblem,
  type ContentStore,
  type ContentTypeDef,
  type CustomFieldDef,
  type FieldValue,
  type FieldValueObject,
  type TaxonomyDef,
} from "./content-types.js";

export interface EntryPage {
  kind: "archive" | "single" | "term";
  typeSlug: string;
  /** Entry slug (single pages) or term slug (term pages). */
  slug?: string;
  /** Generated Kelik source file, e.g. "src/properties/rose.kelik". */
  file: string;
  /** Published path, e.g. "properties/rose/index.html" (= /properties/rose/). */
  path: string;
  label: string;
  /** Archive pages join site navigation; singles/terms do not. */
  nav: boolean;
  source: string;
}

export interface EntryPagesOptions {
  siteName?: string;
  /** Layout name to wrap generated pages in (project's main layout). */
  layout?: string | null;
  /** Absolute site origin for canonical / OG URLs, e.g. https://example.co.uk */
  siteUrl?: string;
  /** Site-wide custom CSS stamped into generated pages' HEAD. */
  globalCss?: string;
}

export interface GeneratedEntryPages {
  pages: EntryPage[];
  problems: ContentProblem[];
}

/** Published entries of a type, newest first — the visibility gate. */
export function visibleEntries(store: ContentStore, typeSlug: string): ContentEntry[] {
  return listEntries(store, typeSlug, { status: "published", sort: "newest" });
}

export function archivePagePath(type: ContentTypeDef): string {
  return `${type.permalinkBase}/index.html`;
}

export function entryPagePath(type: ContentTypeDef, entry: ContentEntry): string {
  return `${type.permalinkBase}/${entry.slug}/index.html`;
}

export function termPagePath(tax: TaxonomyDef, termSlug: string): string {
  return `${tax.slug}/${termSlug}/index.html`;
}

/* ------------------------------------------------------------------ */
/* Kelik source helpers (same shapes as blog.ts page generation)      */
/* ------------------------------------------------------------------ */

function q(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
}

function indentLines(lines: string[], levels: number): string[] {
  const pad = "    ".repeat(levels);
  return lines.map((l) => (l === "" ? l : pad + l));
}

function block(keyword: string, arg: string | null, children: string[]): string[] {
  const head = arg === null ? keyword : `${keyword} ${q(arg)}`;
  return [head, ...indentLines(children, 1), "END"];
}

function linkLines(text: string, url: string): string[] {
  return block("LINK", null, [`TEXT ${q(text)}`, `URL ${q(url)}`]);
}

/** Page-relative href to a directory permalink ("/base/slug/"). */
function hrefTo(fromPath: string, permalink: string): string {
  const target = `${permalink.replace(/^\/+/, "")}index.html`;
  const rel = relFrom(fromPath, target);
  return rel.replace(/index\.html$/, "") || "./";
}

/** Resolve a media/site path for a page at `pagePath`. */
function resolveAsset(value: string, pagePath: string): string {
  if (/^(https?:\/\/|\/\/|data:)/i.test(value)) return value;
  return relFrom(pagePath, value);
}

function pageSource(
  title: string,
  headProps: string[],
  options: EntryPagesOptions,
  sectionChildren: string[],
  generatedNote: string,
): string {
  const page = [
    `// kelik: 3.13`,
    `// ${generatedNote}`,
    `PAGE ${q(title)}`,
    ...block("HEAD", null, [...headProps, ...globalCssLines(options.globalCss ?? "", "")]),
    ...(options.layout ? [`LAYOUT ${q(options.layout)}`] : []),
    ...block("BODY", null, [
      ...block("MAIN", null, block("SECTION", null, sectionChildren)),
    ]),
    "END PAGE",
    "",
  ];
  return page.join("\n");
}

function canonical(options: EntryPagesOptions, path: string): string | null {
  if (!options.siteUrl) return null;
  return `${options.siteUrl.replace(/\/+$/, "")}/${path.replace(/index\.html$/, "")}`;
}

function entryExcerpt(entry: ContentEntry): string {
  if (entry.excerpt) return entry.excerpt;
  return entry.body ? excerptFromBody(entry.body) : "";
}

function termLabels(store: ContentStore, type: ContentTypeDef, entry: ContentEntry): string[] {
  const labels: string[] = [];
  for (const taxSlug of type.taxonomies) {
    const tax = getTaxonomy(store, taxSlug);
    if (!tax) continue;
    for (const slug of entry.terms[taxSlug] ?? []) {
      const term = tax.terms.find((t) => t.slug === slug);
      if (term) labels.push(term.label);
    }
  }
  return labels;
}

/* ------------------------------------------------------------------ */
/* Field rendering                                                     */
/* ------------------------------------------------------------------ */

function scalarText(field: CustomFieldDef, value: FieldValue): string {
  if (field.type === "bool") return value === true ? "Yes" : "No";
  if (field.type === "date" && typeof value === "string") return dateLabel(value, value);
  return String(value);
}

/**
 * Render one field value as Kelik lines. Groups and repeaters
 * recurse; relationships link to the related published entries.
 */
export function fieldValueLines(
  store: ContentStore,
  field: CustomFieldDef,
  value: FieldValue | undefined,
  pagePath: string,
  problems: ContentProblem[],
  depth = 0,
): string[] {
  if (value === undefined) return [];
  const heading = "H3"; // Kelik leaves stop at H3; nested scalars render inline below.
  switch (field.type) {
    case "group": {
      const object = value as FieldValueObject;
      const children = (field.subFields ?? []).flatMap((sub) =>
        fieldValueLines(store, sub, object[sub.name], pagePath, problems, depth + 1),
      );
      return children.length > 0 ? [`${heading} ${q(field.label)}`, ...children] : [];
    }
    case "repeater": {
      const rows = value as FieldValueObject[];
      if (!Array.isArray(rows) || rows.length === 0) return [];
      const lines: string[] = [`${heading} ${q(field.label)}`];
      for (const row of rows) {
        const children = (field.subFields ?? []).flatMap((sub) =>
          fieldValueLines(store, sub, row[sub.name], pagePath, problems, depth + 1),
        );
        if (children.length > 0) lines.push(...block("DIV", null, children));
      }
      return lines;
    }
    case "relationship": {
      const targets = resolveRelationship(store, field, value, { publishedOnly: true });
      const refs = Array.isArray(value) ? value : [value];
      if (targets.length < refs.length) {
        problems.push({
          where: field.name,
          message: `"${field.label}" links to an entry that is not published (or no longer exists), so that link was left off the page. Publish the linked entry to show it.`,
        });
      }
      if (targets.length === 0) return [];
      const targetType = field.relatedType ? getContentType(store, field.relatedType) : null;
      const lines: string[] = [`${heading} ${q(field.label)}`];
      for (const target of targets) {
        const href = targetType
          ? hrefTo(pagePath, entryPermalink(targetType, target))
          : "#";
        lines.push(...linkLines(target.title || target.slug, href));
      }
      return lines;
    }
    case "url": {
      const url = String(value);
      const href = /^(https?:\/\/|mailto:|tel:|#)/i.test(url)
        ? url
        : relFrom(pagePath, url);
      return depth === 0
        ? [`${heading} ${q(field.label)}`, ...linkLines(url, href)]
        : linkLines(`${field.label}: ${url}`, href);
    }
    case "media": {
      const image = block("IMAGE", null, [
        `SOURCE ${q(resolveAsset(String(value), pagePath))}`,
        `ALT ${q(field.label)}`,
      ]);
      return depth === 0 ? [`${heading} ${q(field.label)}`, ...image] : image;
    }
    default:
      return depth === 0
        ? [`${heading} ${q(field.label)}`, `P ${q(scalarText(field, value))}`]
        : [`P ${q(`${field.label}: ${scalarText(field, value)}`)}`];
  }
}

/** One-line field summary for archive cards (scalar fields only). */
function cardSummary(type: ContentTypeDef, entry: ContentEntry): string {
  const bits: string[] = [];
  for (const field of type.fields) {
    const value = entry.values[field.name];
    if (value === undefined || typeof value === "object") continue;
    bits.push(`${field.label}: ${scalarText(field, value)}`);
    if (bits.length >= 3) break;
  }
  return bits.join(" · ");
}

function entryCardLines(
  store: ContentStore,
  type: ContentTypeDef,
  entry: ContentEntry,
  fromPath: string,
): string[] {
  const children: string[] = [];
  if (entry.cover) {
    children.push(
      ...block("IMAGE", null, [
        `SOURCE ${q(resolveAsset(entry.cover, fromPath))}`,
        `ALT ${q(entry.coverAlt ?? entry.title)}`,
      ]),
    );
  }
  children.push(`H2 ${q(entry.title || entry.slug)}`);
  const meta = [dateLabel(entry.createdAt, entry.createdAt), ...termLabels(store, type, entry)]
    .filter(Boolean)
    .join(" · ");
  if (meta) children.push(`P ${q(meta)}`);
  const excerpt = entryExcerpt(entry);
  if (excerpt) children.push(`P ${q(excerpt)}`);
  const summary = cardSummary(type, entry);
  if (summary) children.push(`P ${q(summary)}`);
  children.push(...linkLines("Read more", hrefTo(fromPath, entryPermalink(type, entry))));
  return block("DIV", null, children);
}

/* ------------------------------------------------------------------ */
/* Page generation                                                     */
/* ------------------------------------------------------------------ */

function archiveSource(
  store: ContentStore,
  type: ContentTypeDef,
  entries: ContentEntry[],
  options: EntryPagesOptions,
): string {
  const path = archivePagePath(type);
  const title = options.siteName ? `${type.label} — ${options.siteName}` : type.label;
  const canon = canonical(options, path);
  const children: string[] = [`H1 ${q(type.label)}`];
  if (entries.length === 0) {
    children.push(`P ${q(`No ${type.label.toLowerCase()} yet — check back soon.`)}`);
  }
  for (const entry of entries) children.push(...entryCardLines(store, type, entry, path));
  return pageSource(
    type.label,
    [
      `TITLE ${q(title)}`,
      `DESCRIPTION ${q(`Browse ${type.label.toLowerCase()}${options.siteName ? ` from ${options.siteName}` : ""}.`)}`,
      ...(canon ? [`CANONICAL ${q(canon)}`] : []),
    ],
    options,
    children,
    `Generated by Kelik Studio from the "${type.label}" content type. Edit entries in Studio; this file is regenerated on every build.`,
  );
}

function singleSource(
  store: ContentStore,
  type: ContentTypeDef,
  entry: ContentEntry,
  neighbours: { newer: ContentEntry | null; older: ContentEntry | null },
  options: EntryPagesOptions,
  problems: ContentProblem[],
): string {
  const path = entryPagePath(type, entry);
  const title = options.siteName ? `${entry.title} — ${options.siteName}` : entry.title;
  const excerpt = entryExcerpt(entry);
  const canon = canonical(options, path);
  const ogImage =
    entry.cover && options.siteUrl
      ? entry.cover.startsWith("https://")
        ? entry.cover
        : `${options.siteUrl.replace(/\/+$/, "")}/${entry.cover.replace(/^\/+/, "")}`
      : null;

  const children: string[] = [`H1 ${q(entry.title || entry.slug)}`];
  const metaBits = [dateLabel(entry.createdAt, entry.createdAt)];
  if (entry.author) metaBits.push(`by ${entry.author}`);
  metaBits.push(...termLabels(store, type, entry));
  const meta = metaBits.filter(Boolean).join(" · ");
  if (meta) children.push(`P ${q(meta)}`);
  if (entry.cover) {
    children.push(
      ...block("IMAGE", null, [
        `SOURCE ${q(resolveAsset(entry.cover, path))}`,
        `ALT ${q(entry.coverAlt ?? entry.title)}`,
      ]),
    );
  }
  if (entry.body) children.push(...bodyToKelikLines(entry.body, path));
  else if (excerpt) children.push(`P ${q(excerpt)}`);
  for (const field of type.fields) {
    children.push(
      ...fieldValueLines(store, field, entry.values[field.name], path, problems),
    );
  }
  if (neighbours.older) {
    const olderType = type;
    children.push(
      ...linkLines(
        `← Older: ${neighbours.older.title}`,
        hrefTo(path, entryPermalink(olderType, neighbours.older)),
      ),
    );
  }
  if (neighbours.newer) {
    children.push(
      ...linkLines(
        `Newer: ${neighbours.newer.title} →`,
        hrefTo(path, entryPermalink(type, neighbours.newer)),
      ),
    );
  }
  const archive = archivePermalink(type);
  if (archive) {
    children.push(...linkLines(`Back to ${type.label}`, hrefTo(path, archive)));
  }

  return pageSource(
    entry.title || entry.slug,
    [
      `TITLE ${q(title)}`,
      ...(excerpt ? [`DESCRIPTION ${q(excerpt)}`] : []),
      ...(entry.author ? [`AUTHOR ${q(entry.author)}`] : []),
      ...(canon ? [`CANONICAL ${q(canon)}`] : []),
      ...(ogImage ? [`OGIMAGE ${q(ogImage)}`] : []),
    ],
    options,
    children,
    `Generated by Kelik Studio from the "${type.label}" content type. Edit entries in Studio; this file is regenerated on every build.`,
  );
}

function termSource(
  store: ContentStore,
  tax: TaxonomyDef,
  termSlug: string,
  matches: { type: ContentTypeDef; entry: ContentEntry }[],
  options: EntryPagesOptions,
): string {
  const term = tax.terms.find((t) => t.slug === termSlug);
  const label = term?.label ?? termSlug;
  const path = termPagePath(tax, termSlug);
  const title = options.siteName ? `${label} — ${options.siteName}` : label;
  const canon = canonical(options, path);
  const children: string[] = [`H1 ${q(label)}`, `P ${q(tax.label)}`];
  for (const { type, entry } of matches) {
    children.push(...entryCardLines(store, type, entry, path));
  }
  return pageSource(
    label,
    [
      `TITLE ${q(title)}`,
      `DESCRIPTION ${q(`${label} — ${tax.label.toLowerCase()}${options.siteName ? ` from ${options.siteName}` : ""}.`)}`,
      ...(canon ? [`CANONICAL ${q(canon)}`] : []),
    ],
    options,
    children,
    `Generated by Kelik Studio from the "${tax.label}" taxonomy. Edit entries in Studio; this file is regenerated on every build.`,
  );
}

/**
 * Generate archive + single (+ term) Kelik pages for every
 * content type in the store. Published entries only. Path
 * collisions (e.g. a taxonomy slug equal to a type's permalink
 * base) keep the first page and report the clash.
 */
export function generateEntryPages(
  store: ContentStore,
  options: EntryPagesOptions = {},
): GeneratedEntryPages {
  const pages: EntryPage[] = [];
  const problems: ContentProblem[] = [];
  const usedPaths = new Set<string>();
  const add = (page: EntryPage) => {
    if (usedPaths.has(page.path)) {
      problems.push({
        where: page.path,
        message: `Two generated pages want the address "/${page.path.replace(/index\.html$/, "")}" — the first was kept. Rename the clashing content type or taxonomy.`,
      });
      return;
    }
    usedPaths.add(page.path);
    pages.push(page);
  };

  for (const type of store.types) {
    const entries = visibleEntries(store, type.slug);
    if (type.hasArchive) {
      add({
        kind: "archive",
        typeSlug: type.slug,
        file: `src/${type.permalinkBase}.kelik`,
        path: archivePagePath(type),
        label: type.label,
        nav: true,
        source: archiveSource(store, type, entries, options),
      });
    }
    entries.forEach((entry, i) => {
      add({
        kind: "single",
        typeSlug: type.slug,
        slug: entry.slug,
        file: `src/${type.permalinkBase}/${entry.slug}.kelik`,
        path: entryPagePath(type, entry),
        label: entry.title || entry.slug,
        nav: false,
        source: singleSource(
          store,
          type,
          entry,
          {
            newer: i > 0 ? (entries[i - 1] as ContentEntry) : null,
            older: i < entries.length - 1 ? (entries[i + 1] as ContentEntry) : null,
          },
          options,
          problems,
        ),
      });
    });
  }

  // Term archives: only terms with at least one published entry.
  for (const tax of store.taxonomies) {
    const attachedTypes = store.types.filter((t) => t.taxonomies.includes(tax.slug));
    if (attachedTypes.length === 0) continue;
    for (const term of tax.terms) {
      const slugs = new Set(
        tax.hierarchical ? termAndDescendants(tax, term.slug) : [term.slug],
      );
      const matches: { type: ContentTypeDef; entry: ContentEntry }[] = [];
      for (const type of attachedTypes) {
        for (const entry of visibleEntries(store, type.slug)) {
          if ((entry.terms[tax.slug] ?? []).some((s) => slugs.has(s))) {
            matches.push({ type, entry });
          }
        }
      }
      if (matches.length === 0) continue;
      matches.sort((a, b) => b.entry.createdAt.localeCompare(a.entry.createdAt));
      add({
        kind: "term",
        typeSlug: attachedTypes[0]?.slug ?? "",
        slug: term.slug,
        file: `src/${tax.slug}/${term.slug}.kelik`,
        path: termPagePath(tax, term.slug),
        label: term.label,
        nav: false,
        source: termSource(store, tax, term.slug, matches, options),
      });
    }
  }

  return { pages, problems };
}

/* ------------------------------------------------------------------ */
/* prepareEntryPages: the build/publish integration                    */
/* ------------------------------------------------------------------ */

export interface PreparedEntryPages {
  /** Project with generated entry pages added (archives nav-visible). */
  project: KelikProject;
  /** Overlay provider serving the generated sources. */
  files: FileProvider;
  pages: EntryPage[];
  problems: ContentProblem[];
}

/**
 * Prepare content-type pages for a build/publish, mirroring
 * `prepareBlog`: returns the augmented project + overlay files
 * so the caller compiles them like every other page. Existing
 * project pages under a generated path are replaced (the
 * generated page wins); returns null when no types exist.
 */
export function prepareEntryPages(
  project: KelikProject,
  files: FileProvider,
  store: ContentStore,
  options: EntryPagesOptions = {},
): PreparedEntryPages | null {
  if (store.types.length === 0) return null;
  const layout =
    options.layout ??
    (project.layouts["main"]
      ? "main"
      : (Object.keys(project.layouts)[0] ??
        (files.read("layouts/main.kelik") !== null ? "main" : null)));
  const { pages, problems } = generateEntryPages(store, {
    siteName: options.siteName ?? project.name,
    siteUrl: options.siteUrl,
    layout,
    globalCss: options.globalCss ?? globalCssFromConfigJson(files.read("kelik.json")),
  });
  const overlay: Record<string, string> = {};
  for (const page of pages) overlay[page.file] = page.source;
  const generatedPaths = new Set(pages.map((p) => p.path));
  const generatedFiles = new Set(pages.map((p) => p.file));
  const basePages: ProjectPageEntry[] =
    project.pages.length > 0
      ? project.pages
      : [{ file: project.entry, path: project.entry.replace(/\.kelik$/i, ".html"), label: "Home" }];
  const kept = basePages.filter(
    (p) => !generatedPaths.has(p.path) && !generatedFiles.has(p.file),
  );
  const added: ProjectPageEntry[] = pages.map((p) => ({
    file: p.file,
    path: p.path,
    label: p.label,
    ...(p.nav ? {} : { nav: false }),
  }));
  return {
    project: { ...project, pages: [...kept, ...added] },
    files: overlayProvider(files, overlay),
    pages,
    problems,
  };
}
