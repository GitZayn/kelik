/**
 * Kelik Studio — Site tools store layer (editor Studio).
 *
 * Reads/writes the shared site-tools state in kelik.json
 * (`siteTools`) and applies it to the site's pages (and shared
 * layout, when there is one) behind the build gate: a refused
 * build restores every touched file, kelik.json included.
 * Hosted Studio uses the same pure model (site-tools.ts) over
 * its in-browser project state.
 */

import type { EditorStore } from "../editor/store.js";
import { EditorError } from "../editor/edits.js";
import { buildSite } from "../editor/publish.js";
import { dedupePlainReasons } from "../editor/plain.js";
import { STARTER_PATTERNS, insertPattern, saveSectionAsPattern } from "./patterns.js";
import { applyGlobalCssToSource, globalCssFromSource } from "../global-css.js";
import { renamePagePermalink } from "./permalinks.js";
import {
  applyHomepageChoice,
  applySiteToolsToPages,
  parseSiteTools,
  siteToolsFromConfig,
  siteToolsIntoConfig,
  siteToolsSummary,
  validateSiteTools,
  type SiteToolsPage,
  type SiteToolsState,
} from "./site-tools.js";
import {
  convertSectionToSynced,
  deleteSyncedBlock,
  insertSyncedBlock,
  syncedUsage,
} from "./synced-blocks.js";

export interface SiteToolsView {
  state: SiteToolsState;
  pages: { file: string; path: string; label: string }[];
  starterPatterns: typeof STARTER_PATTERNS;
  summary: ReturnType<typeof siteToolsSummary>;
  syncedUsage: { blockId: string; placements: number; pages: { file: string; placements: number }[] }[];
  layoutFile: string | null;
}

export type SiteToolsAction =
  | { kind: "insert-pattern"; patternId: string; file: string; atIndex: number }
  | { kind: "save-section-pattern"; file: string; sectionIndex: number; name: string }
  | { kind: "insert-synced"; blockId: string; file: string; atIndex: number }
  | { kind: "convert-section-synced"; file: string; sectionIndex: number; name: string }
  | { kind: "delete-synced"; blockId: string; mode: "detach" | "remove" }
  | { kind: "rename-page"; file: string; slug: string }
  | { kind: "apply" };

function readConfig(store: EditorStore): { raw: string; config: Record<string, unknown> } {
  const raw = store.files().read("kelik.json");
  if (raw === null) throw new EditorError("KE-PROJECT", "kelik.json not found.");
  return { raw, config: JSON.parse(raw) as Record<string, unknown> };
}

function pageList(store: EditorStore): SiteToolsPage[] {
  const project = store.project();
  const entries =
    project.pages.length > 0
      ? project.pages
      : [{ file: project.entry, path: "index.html", label: "Home" }];
  return entries
    .filter((p) => p.file !== "src/blog.kelik" && !p.file.startsWith("src/blog/"))
    .map((p) => {
      const source = store.files().read(p.file);
      if (source === null) throw new EditorError("KE-SITETOOLS", `Could not read ${p.file}.`);
      return { file: p.file, path: p.path, label: p.label, source };
    });
}

function layoutFile(store: EditorStore): string | null {
  const layouts = Object.values(store.project().layouts);
  if (layouts.length > 0) return layouts[0] as string;
  const fallback = (store.files().list?.("layouts") ?? []).find((f) => f.endsWith(".kelik"));
  return fallback ?? null;
}

export function getSiteTools(store: EditorStore): SiteToolsView {
  const { config } = readConfig(store);
  const state = siteToolsFromConfig(config);
  const pages = pageList(store);
  // Adopt hand-written GLOBALCSS lines into the CSS box when
  // the project state has none yet, so the next save (even a
  // menu-only one) re-stamps the same CSS instead of clearing
  // CSS the owner wrote in source.
  if ((state.globalStyles.customCss ?? "").trim() === "") {
    const layout = layoutFile(store);
    const layoutSource = layout ? store.files().read(layout) : null;
    const adopted =
      (layoutSource ? globalCssFromSource(layoutSource) : "") ||
      pages.map((page) => globalCssFromSource(page.source)).find((css) => css !== "") ||
      "";
    if (adopted !== "") state.globalStyles = { ...state.globalStyles, customCss: adopted };
  }
  return {
    state,
    pages: pages.map(({ file, path, label }) => ({ file, path, label })),
    starterPatterns: STARTER_PATTERNS,
    summary: siteToolsSummary(state),
    syncedUsage: state.synced.map((block) => syncedUsage(pages, block)),
    layoutFile: layoutFile(store),
  };
}

/**
 * Save site-tools state and apply it (plus one optional action:
 * insert a pattern/synced block, save/convert a section, rename
 * a page address) behind the build gate.
 */
export async function applySiteTools(
  store: EditorStore,
  rawState: unknown,
  action: SiteToolsAction = { kind: "apply" },
): Promise<SiteToolsView & { notes: string[] }> {
  const state = parseSiteTools(rawState);
  const problems = validateSiteTools(state);
  if (problems.length > 0) {
    throw new EditorError("KE-SITETOOLS", `Those settings were refused: ${problems.join(" ")} Nothing was saved.`);
  }
  // Risk gate: hiding the site from search can remove it from
  // results — the caller must have confirmed (checked in the API
  // route, like head/footer robots changes).

  const { raw: rawConfig, config } = readConfig(store);
  const originals = new Map<string, string>();
  const remember = (file: string, source: string) => {
    if (!originals.has(file)) originals.set(file, source);
  };
  remember("kelik.json", rawConfig);

  let pages = pageList(store);
  for (const page of pages) remember(page.file, page.source);
  const layout = layoutFile(store);
  const layoutSource = layout ? store.files().read(layout) : null;
  if (layout && layoutSource !== null) remember(layout, layoutSource);

  const notes: string[] = [];
  let nextState = state;

  try {
    // One-off actions first, on the page list.
    if (action.kind === "insert-pattern" || action.kind === "insert-synced" ||
        action.kind === "save-section-pattern" || action.kind === "convert-section-synced") {
      const target = pages.find((p) => p.file === action.file);
      if (!target) throw new EditorError("KE-SITETOOLS", "That page was not found — reload and try again.");
      if (action.kind === "insert-pattern") {
        target.source = insertPattern(target.source, nextState.patterns, action.patternId, action.atIndex);
      } else if (action.kind === "insert-synced") {
        const block = nextState.synced.find((b) => b.id === action.blockId);
        if (!block) throw new EditorError("KE-SITETOOLS", "That synced block was not found — reload and try again.");
        target.source = insertSyncedBlock(target.source, block, action.atIndex);
      } else if (action.kind === "save-section-pattern") {
        nextState = {
          ...nextState,
          patterns: saveSectionAsPattern(nextState.patterns, target.source, action.sectionIndex, { name: action.name }),
        };
      } else {
        const converted = convertSectionToSynced(nextState.synced, target.source, action.sectionIndex, action.name);
        nextState = { ...nextState, synced: converted.library };
        target.source = converted.pageSource;
      }
    } else if (action.kind === "delete-synced") {
      const deleted = deleteSyncedBlock(pages, nextState.synced, action.blockId, action.mode);
      pages = pages.map((page, i) => ({ ...page, source: deleted.pages[i]?.source ?? page.source }));
      nextState = { ...nextState, synced: deleted.library };
    } else if (action.kind === "rename-page") {
      const renamed = renamePagePermalink(pages, nextState.redirects, action.file, action.slug);
      pages = renamed.pages;
      nextState = { ...nextState, redirects: renamed.redirects };
      notes.push(`${renamed.oldPath} now redirects to ${renamed.newPath}.`);
    }

    // Homepage choice (recorded in settings).
    if (nextState.settings.homepageFile !== "") {
      const home = applyHomepageChoice(pages, nextState.redirects, nextState.settings.homepageFile);
      if (home.changed) {
        pages = home.pages;
        nextState = { ...nextState, redirects: home.redirects };
        notes.push("Homepage changed — the old homepage moved to home.html and shared links redirect.");
      }
    }

    // Site-wide screens. With a shared layout, styles/menus/
    // widgets live there once; settings and synced blocks are
    // per page. Without a layout, everything applies per page.
    if (layout && layoutSource !== null) {
      const layoutPage: SiteToolsPage = { file: layout, path: "", label: "Layout", source: layoutSource };
      const appliedLayout = applySiteToolsToPages([layoutPage], nextState, {
        globalStyles: true, globalCss: true, menus: true, widgets: true, settings: false, synced: false,
        knownPagePaths: pages.map((p) => p.path),
      });
      notes.push(...appliedLayout.notes);
      const appliedPages = applySiteToolsToPages(pages, nextState, {
        globalStyles: false, globalCss: false, menus: false, widgets: false, settings: true, synced: true,
        knownPagePaths: pages.map((p) => p.path),
      });
      // The layout HEAD carries the site-wide CSS; strip any
      // stale per-page stamp so it cannot override the layout.
      appliedPages.pages = appliedPages.pages.map((page) => ({
        ...page,
        source: applyGlobalCssToSource(page.source, ""),
      }));
      pages = appliedPages.pages;
      notes.push(...appliedPages.notes.filter((n) => !notes.includes(n)));
      await store.writeSource(layout, appliedLayout.pages[0]?.source ?? layoutSource);
    } else {
      const applied = applySiteToolsToPages(pages, nextState);
      pages = applied.pages;
      notes.push(...applied.notes);
    }

    for (const page of pages) {
      if (page.source !== originals.get(page.file)) await store.writeSource(page.file, page.source);
    }

    // Persist state + page paths (renames/homepage) in kelik.json.
    const nextConfig = siteToolsIntoConfig(config, nextState);
    const project = store.project();
    if (project.pages.length > 0 || pages.some((p) => p.path !== "index.html")) {
      const byFile = new Map(pages.map((p) => [p.file, p]));
      const existing = Array.isArray(config.pages) ? (config.pages as Record<string, unknown>[]) : [];
      nextConfig.pages = (existing.length > 0 ? existing : pages).map((entry) => {
        const file = (entry as { file: string }).file;
        const page = byFile.get(file);
        return page ? { ...entry, path: page.path, label: page.label } : entry;
      });
    }
    await store.writeSource("kelik.json", `${JSON.stringify(nextConfig, null, 2)}\n`);
  } catch (err) {
    for (const [file, source] of originals) await store.writeSource(file, source).catch(() => undefined);
    if (err instanceof EditorError) throw err;
    throw new EditorError("KE-SITETOOLS", err instanceof Error ? err.message : "That change could not be applied. Nothing was saved.");
  }

  const result = buildSite(store.project(), store.files());
  if (!result.ok) {
    for (const [file, source] of originals) await store.writeSource(file, source).catch(() => undefined);
    const reasons = dedupePlainReasons(result.problems);
    throw new EditorError(
      "KE-SITETOOLS",
      `That change was refused by the safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Nothing was saved.`,
    );
  }
  return { ...getSiteTools(store), notes };
}
