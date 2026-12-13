/**
 * Kelik Studio — site editor model (pure, browser-safe):
 * templates and template parts.
 *
 * A mature CMS lets the owner edit the templates behind the
 * site — home, single post, archive, page, 404, search — and
 * the parts they share (header, footer, sidebar), assign a
 * template to a page or a whole post/content type, and revert
 * to the shipped default. This module is that model over
 * Kelik source fragments.
 *
 * It reuses builder-remaining.ts listTemplates to discover the
 * header/footer/sidebar partials and layouts already in a
 * project, so the site editor and the Builder agree on what a
 * template part is. Seeded defaults are starter fragments the
 * owner edits, clearly marked `seeded` — this module never
 * claims a seeded fragment is already wired into publishing;
 * applying edited templates goes through the normal draft →
 * build → proof gate in the caller.
 */

import {
  listTemplates,
  templateEditWarning,
  type ProjectFiles,
  type TemplateInfo,
} from "./builder-remaining.js";

export type SiteTemplateKind =
  | "home" | "single" | "archive" | "page" | "404" | "search" | "index";

export const SITE_TEMPLATE_KINDS: { kind: SiteTemplateKind; label: string; hint: string }[] = [
  { kind: "home", label: "Home", hint: "The front page of the site." },
  { kind: "single", label: "Single post", hint: "One post or entry, shown in full." },
  { kind: "archive", label: "Archive", hint: "A listing of posts or entries." },
  { kind: "page", label: "Page", hint: "A normal page." },
  { kind: "404", label: "Not found (404)", hint: "Shown when an address does not exist." },
  { kind: "search", label: "Search results", hint: "Results of the site search." },
  { kind: "index", label: "Default (index)", hint: "Fallback for anything without its own template." },
];

export type TemplatePartKind = "header" | "footer" | "sidebar" | "partial";

export interface SiteTemplate {
  id: string;
  kind: SiteTemplateKind;
  name: string;
  /** Kelik source fragment for the template body. */
  source: string;
  /** True while this is still the untouched starter fragment. */
  seeded: boolean;
  updatedAt: string;
}

export interface SiteTemplatePart {
  id: string;
  kind: TemplatePartKind;
  name: string;
  source: string;
  /** Project file it came from, when discovered in the project. */
  file?: string;
  seeded: boolean;
  updatedAt: string;
}

/**
 * Where a template assignment applies. Resolution order is
 * most specific first: one page, then a post/content type,
 * then the template kind, then the index fallback.
 */
export type TemplateTarget =
  | { kind: "page"; page: string }
  | { kind: "postType"; postType: string }
  | { kind: "templateKind"; templateKind: SiteTemplateKind };

export interface SiteEditorState {
  version: 1;
  templates: SiteTemplate[];
  parts: SiteTemplatePart[];
  /** target key (see assignmentKey) → template id. */
  assignments: Record<string, string>;
}

const SEEDED_AT = "1970-01-01T00:00:00.000Z";

function seededSource(kind: SiteTemplateKind): string {
  const lines: Record<SiteTemplateKind, string[]> = {
    home: ["SECTION", '    H1 "Welcome"', '    P "Edit this home template in the site editor."', "END SECTION"],
    single: ["SECTION", '    H1 "Post title"', '    P "The full post appears here."', "END SECTION"],
    archive: ["SECTION", '    H1 "Latest posts"', '    P "A list of posts appears here."', "END SECTION"],
    page: ["SECTION", '    H1 "Page title"', '    P "The page content appears here."', "END SECTION"],
    "404": ["SECTION", '    H1 "Page not found"', '    P "That address does not exist. Try the home page."', "END SECTION"],
    search: ["SECTION", '    H1 "Search results"', '    P "Matching pages and posts appear here."', "END SECTION"],
    index: ["SECTION", '    H1 "Welcome"', '    P "Edit this default template in the site editor."', "END SECTION"],
  };
  return `${lines[kind].join("\n")}\n`;
}

function seededPartSource(kind: TemplatePartKind): string {
  const lines: Record<TemplatePartKind, string[]> = {
    header: ["HEADER", '    H2 "Your site"', "END HEADER"],
    footer: ["FOOTER", '    P "© Your site"', "END FOOTER"],
    sidebar: ["SIDEBAR", '    H3 "More"', "END SIDEBAR"],
    partial: ["SECTION", '    P "Shared section"', "END SECTION"],
  };
  return `${lines[kind].join("\n")}\n`;
}

export function defaultSiteTemplate(kind: SiteTemplateKind): SiteTemplate {
  const label = SITE_TEMPLATE_KINDS.find((k) => k.kind === kind)?.label ?? kind;
  return {
    id: `template-${kind}`,
    kind,
    name: label,
    source: seededSource(kind),
    seeded: true,
    updatedAt: SEEDED_AT,
  };
}

export function defaultTemplatePart(kind: TemplatePartKind): SiteTemplatePart {
  const label = kind.charAt(0).toUpperCase() + kind.slice(1);
  return {
    id: `part-${kind}`,
    kind,
    name: label,
    source: seededPartSource(kind),
    seeded: true,
    updatedAt: SEEDED_AT,
  };
}

/** A fresh site-editor state: every template kind + core parts, seeded. */
export function emptySiteEditorState(): SiteEditorState {
  return {
    version: 1,
    templates: SITE_TEMPLATE_KINDS.map((k) => defaultSiteTemplate(k.kind)),
    parts: (["header", "footer", "sidebar"] as TemplatePartKind[]).map(defaultTemplatePart),
    assignments: {},
  };
}

function cloneState(state: SiteEditorState): SiteEditorState {
  return JSON.parse(JSON.stringify(state)) as SiteEditorState;
}

/**
 * Build the site-editor state for a project: seeded defaults,
 * with header/footer/sidebar/other partials replaced by (or
 * added from) the real partials listTemplates finds in the
 * project files, and layouts noted as the index template's
 * starting point when one exists. Discovered parts keep their
 * file path so saving writes back to the same file.
 */
export function siteEditorFromProject(files: ProjectFiles): SiteEditorState {
  const state = emptySiteEditorState();
  const discovered = listTemplates(files);
  for (const found of discovered) {
    if (found.kind === "layout") {
      const index = state.templates.find((t) => t.kind === "index") as SiteTemplate;
      if (index.seeded) {
        index.source = found.source;
        index.name = `Default (${found.name} layout)`;
        index.seeded = false;
      }
      continue;
    }
    const part: SiteTemplatePart = {
      id: `part-${found.kind}-${found.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      kind: found.kind,
      name: found.name,
      source: found.source,
      file: found.file,
      seeded: false,
      updatedAt: SEEDED_AT,
    };
    const seededIndex = state.parts.findIndex((p) => p.kind === found.kind && p.seeded);
    if (seededIndex >= 0) state.parts[seededIndex] = part;
    else state.parts.push(part);
  }
  return state;
}

/* ------------------------------------------------------------------ */
/* Listing                                                             */
/* ------------------------------------------------------------------ */

const KIND_ORDER = new Map(SITE_TEMPLATE_KINDS.map((k, i) => [k.kind, i]));
const PART_ORDER: Record<TemplatePartKind, number> = {
  header: 0, footer: 1, sidebar: 2, partial: 3,
};

export function listSiteTemplates(state: SiteEditorState): SiteTemplate[] {
  return [...state.templates].sort(
    (a, b) =>
      (KIND_ORDER.get(a.kind) ?? 99) - (KIND_ORDER.get(b.kind) ?? 99) ||
      a.name.localeCompare(b.name),
  );
}

export function listTemplateParts(state: SiteEditorState): SiteTemplatePart[] {
  return [...state.parts].sort(
    (a, b) => PART_ORDER[a.kind] - PART_ORDER[b.kind] || a.name.localeCompare(b.name),
  );
}

export function getSiteTemplate(state: SiteEditorState, id: string): SiteTemplate | null {
  return state.templates.find((t) => t.id === id) ?? null;
}

export function getTemplatePart(state: SiteEditorState, id: string): SiteTemplatePart | null {
  return state.parts.find((p) => p.id === id) ?? null;
}

/* ------------------------------------------------------------------ */
/* Editing                                                             */
/* ------------------------------------------------------------------ */

function checkSource(source: string, what: string): void {
  if (source.trim() === "") {
    throw new Error(`The ${what} is empty. An empty ${what} would leave that part of the site blank.`);
  }
  if (/<\s*script/i.test(source)) {
    throw new Error(`The ${what} contains a script tag. Templates are Kelik source — scripts are refused.`);
  }
}

/** English risk warning for editing a part used across the site. */
export function partEditWarning(part: SiteTemplatePart): string {
  if (part.kind === "header" || part.kind === "footer") {
    return (
      `Editing the ${part.kind} changes it on every page of the site at once. ` +
      `Check a few pages after saving — a mistake here appears site-wide. ` +
      `You can revert to the default ${part.kind} from the site editor.`
    );
  }
  if (part.kind === "sidebar") {
    return "Editing the sidebar changes it everywhere the sidebar appears. Check those pages after saving.";
  }
  return `Editing "${part.name}" changes it everywhere this part is used.`;
}

export function editTemplatePart(
  state: SiteEditorState,
  partId: string,
  source: string,
  now: Date = new Date(),
): { state: SiteEditorState; part: SiteTemplatePart; warning: string } {
  const part = getTemplatePart(state, partId);
  if (!part) throw new Error(`Template part "${partId}" does not exist.`);
  checkSource(source, `${part.kind} part`);
  const next = cloneState(state);
  const target = next.parts.find((p) => p.id === partId) as SiteTemplatePart;
  target.source = source;
  target.seeded = false;
  target.updatedAt = now.toISOString();
  return { state: next, part: target, warning: partEditWarning(part) };
}

export function editSiteTemplate(
  state: SiteEditorState,
  templateId: string,
  source: string,
  now: Date = new Date(),
): { state: SiteEditorState; template: SiteTemplate; warning: string } {
  const template = getSiteTemplate(state, templateId);
  if (!template) throw new Error(`Template "${templateId}" does not exist.`);
  checkSource(source, `${template.kind} template`);
  const next = cloneState(state);
  const target = next.templates.find((t) => t.id === templateId) as SiteTemplate;
  target.source = source;
  target.seeded = false;
  target.updatedAt = now.toISOString();
  const used = Object.values(state.assignments).filter((id) => id === templateId).length;
  const warning =
    `Editing the ${template.name} template changes every page that uses it` +
    (used > 0 ? ` (${used} assignment${used === 1 ? "" : "s"} point at it)` : "") +
    `. It saves as a draft and only goes live when you publish.`;
  return { state: next, template: target, warning };
}

/** Add a custom template (e.g. a second archive layout). */
export function createSiteTemplate(
  state: SiteEditorState,
  input: { kind: SiteTemplateKind; name: string; source?: string },
  now: Date = new Date(),
): { state: SiteEditorState; template: SiteTemplate } {
  const name = input.name.trim();
  if (!name) throw new Error("Give the template a name.");
  if (!SITE_TEMPLATE_KINDS.some((k) => k.kind === input.kind)) {
    throw new Error(`"${String(input.kind)}" is not a template kind Kelik knows.`);
  }
  const source = input.source ?? seededSource(input.kind);
  checkSource(source, "template");
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom";
  const taken = new Set(state.templates.map((t) => t.id));
  let id = `template-${input.kind}-${slug}`;
  if (taken.has(id)) {
    for (let n = 2; ; n += 1) {
      const candidate = `${id}-${n}`;
      if (!taken.has(candidate)) {
        id = candidate;
        break;
      }
    }
  }
  const template: SiteTemplate = {
    id, kind: input.kind, name, source, seeded: false, updatedAt: now.toISOString(),
  };
  const next = cloneState(state);
  next.templates.push(template);
  return { state: next, template };
}

/* ------------------------------------------------------------------ */
/* Assignment + resolution                                             */
/* ------------------------------------------------------------------ */

export function assignmentKey(target: TemplateTarget): string {
  switch (target.kind) {
    case "page": return `page:${target.page}`;
    case "postType": return `postType:${target.postType}`;
    case "templateKind": return `kind:${target.templateKind}`;
  }
}

export function assignTemplate(
  state: SiteEditorState,
  target: TemplateTarget,
  templateId: string,
): SiteEditorState {
  if (!getSiteTemplate(state, templateId)) {
    throw new Error(`Template "${templateId}" does not exist, so it cannot be assigned.`);
  }
  const next = cloneState(state);
  next.assignments[assignmentKey(target)] = templateId;
  return next;
}

export function clearTemplateAssignment(
  state: SiteEditorState,
  target: TemplateTarget,
): SiteEditorState {
  const next = cloneState(state);
  delete next.assignments[assignmentKey(target)];
  return next;
}

export interface TemplateResolution {
  template: SiteTemplate;
  /** Which level decided: page, post type, kind, or the fallback. */
  via: "page" | "postType" | "templateKind" | "index-fallback";
}

/**
 * Which template renders a request, most specific first:
 * page assignment → post/content-type assignment → kind
 * assignment → the kind's own template → index fallback.
 */
export function resolveTemplate(
  state: SiteEditorState,
  request: { page?: string; postType?: string; kind?: SiteTemplateKind },
): TemplateResolution {
  const assigned = (target: TemplateTarget): SiteTemplate | null => {
    const id = state.assignments[assignmentKey(target)];
    return id ? getSiteTemplate(state, id) : null;
  };
  if (request.page) {
    const hit = assigned({ kind: "page", page: request.page });
    if (hit) return { template: hit, via: "page" };
  }
  if (request.postType) {
    const hit = assigned({ kind: "postType", postType: request.postType });
    if (hit) return { template: hit, via: "postType" };
  }
  const kind = request.kind ?? "index";
  const kindHit = assigned({ kind: "templateKind", templateKind: kind });
  if (kindHit) return { template: kindHit, via: "templateKind" };
  const own = state.templates.find((t) => t.id === `template-${kind}`);
  if (own && kind !== "index") return { template: own, via: "templateKind" };
  const index = state.templates.find((t) => t.id === "template-index") ??
    state.templates.find((t) => t.kind === "index");
  if (!index) throw new Error("This site has no default (index) template to fall back to.");
  return { template: index, via: "index-fallback" };
}

/* ------------------------------------------------------------------ */
/* Revert                                                              */
/* ------------------------------------------------------------------ */

/** Restore a template to its shipped starter fragment. */
export function revertSiteTemplate(
  state: SiteEditorState,
  templateId: string,
): { state: SiteEditorState; warning: string } {
  const template = getSiteTemplate(state, templateId);
  if (!template) throw new Error(`Template "${templateId}" does not exist.`);
  const next = cloneState(state);
  const fresh = defaultSiteTemplate(template.kind);
  next.templates = next.templates.map((t) =>
    t.id === templateId ? { ...fresh, id: t.id, name: t.name } : t,
  );
  return {
    state: next,
    warning:
      `Reverting "${template.name}" replaces your edited template with the starter version. ` +
      `Assignments pointing at it stay in place. This saves as a draft until you publish.`,
  };
}

/** Restore a part to its shipped starter fragment. */
export function revertTemplatePart(
  state: SiteEditorState,
  partId: string,
): { state: SiteEditorState; warning: string } {
  const part = getTemplatePart(state, partId);
  if (!part) throw new Error(`Template part "${partId}" does not exist.`);
  const next = cloneState(state);
  const fresh = defaultTemplatePart(part.kind);
  next.parts = next.parts.map((p) =>
    p.id === partId ? { ...fresh, id: p.id, name: p.name, file: p.file } : p,
  );
  return {
    state: next,
    warning:
      `Reverting the ${part.kind} replaces your edited version with the starter ${part.kind}. ` +
      `It changes on every page that uses it once you publish.`,
  };
}

/**
 * Warning text for a discovered project template, re-exported
 * shape so the site editor and Builder warn identically.
 */
export function discoveredTemplateWarning(template: TemplateInfo): string {
  return templateEditWarning(template);
}

/** Read the persisted site-editor shape tolerantly. */
export function parseSiteEditorState(value: unknown): SiteEditorState {
  const fallback = emptySiteEditorState();
  if (value === null || typeof value !== "object" || Array.isArray(value)) return fallback;
  const raw = value as Record<string, unknown>;
  const templates = Array.isArray(raw.templates)
    ? (raw.templates as SiteTemplate[]).filter(
        (t) => t && typeof t.id === "string" && typeof t.source === "string",
      )
    : [];
  const parts = Array.isArray(raw.parts)
    ? (raw.parts as SiteTemplatePart[]).filter(
        (p) => p && typeof p.id === "string" && typeof p.source === "string",
      )
    : [];
  // Missing kinds/parts come back seeded rather than vanishing.
  for (const kind of SITE_TEMPLATE_KINDS) {
    if (!templates.some((t) => t.id === `template-${kind.kind}`)) {
      templates.push(defaultSiteTemplate(kind.kind));
    }
  }
  for (const kind of ["header", "footer", "sidebar"] as TemplatePartKind[]) {
    if (!parts.some((p) => p.kind === kind)) parts.push(defaultTemplatePart(kind));
  }
  const assignments: Record<string, string> = {};
  if (raw.assignments && typeof raw.assignments === "object" && !Array.isArray(raw.assignments)) {
    for (const [key, id] of Object.entries(raw.assignments as Record<string, unknown>)) {
      if (typeof id === "string" && templates.some((t) => t.id === id)) {
        assignments[key] = id;
      }
    }
  }
  return { version: 1, templates, parts, assignments };
}
