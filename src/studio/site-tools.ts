/**
 * Kelik Studio — Site tools state (shared by both Studios).
 *
 * One JSON shape carries everything the parity screens manage:
 * the sections/patterns library, synced blocks, global styles,
 * menus, widget areas, site settings and redirects. Editor
 * Studio stores it in kelik.json under `siteTools`; hosted
 * Studio stores the same shape in its project state. Applying
 * is a pure source transform over the page list — each screen's
 * module does its own part — and the caller runs the build gate
 * before anything is saved or published.
 */

import {
  GLOBAL_STYLES_DEFAULTS,
  applyGlobalCssToSource,
  applyGlobalStylesToSource,
  globalStylesContrastWarnings,
  parseGlobalStyles,
  validateGlobalStyles,
  type GlobalStyles,
} from "./global-styles.js";
import {
  addRedirect,
  normaliseSitePath,
  parseRedirects,
  type Redirect,
} from "./permalinks.js";
import { parsePatternLibrary, type SavedPattern } from "./patterns.js";
import {
  SITE_MENUS_EMPTY,
  applyMenusToSource,
  parseSiteMenus,
  validateSiteMenus,
  type SiteMenusState,
} from "./site-menus.js";
import {
  SITE_SETTINGS_DEFAULTS,
  applySiteSettingsToSource,
  parseSiteSettings,
  validateSiteSettings,
  type SiteSettings,
} from "./site-settings.js";
import {
  parseSyncedLibrary,
  propagateSyncedBlock,
  type SyncedBlock,
} from "./synced-blocks.js";
import {
  WIDGET_AREAS_EMPTY,
  applyWidgetsToSource,
  parseWidgetAreas,
  validateWidgets,
  type WidgetAreasState,
} from "./widgets.js";

export interface SiteToolsState {
  version: 1;
  patterns: SavedPattern[];
  synced: SyncedBlock[];
  globalStyles: GlobalStyles;
  menus: SiteMenusState;
  widgets: WidgetAreasState;
  settings: SiteSettings;
  redirects: Redirect[];
}

export const SITE_TOOLS_EMPTY: SiteToolsState = {
  version: 1,
  patterns: [],
  synced: [],
  globalStyles: GLOBAL_STYLES_DEFAULTS,
  menus: SITE_MENUS_EMPTY,
  widgets: WIDGET_AREAS_EMPTY,
  settings: SITE_SETTINGS_DEFAULTS,
  redirects: [],
};

export interface SiteToolsPage {
  file: string;
  path: string;
  label: string;
  source: string;
}

/** Read site-tools state from a kelik.json record (or any JSON). */
export function siteToolsFromConfig(config: Record<string, unknown> | null | undefined): SiteToolsState {
  return parseSiteTools(config?.siteTools);
}

/** Coerce untrusted JSON into site-tools state. */
export function parseSiteTools(value: unknown): SiteToolsState {
  if (value === null || typeof value !== "object") {
    return JSON.parse(JSON.stringify(SITE_TOOLS_EMPTY)) as SiteToolsState;
  }
  const r = value as Record<string, unknown>;
  return {
    version: 1,
    patterns: parsePatternLibrary(r.patterns),
    synced: parseSyncedLibrary(r.synced),
    globalStyles: parseGlobalStyles(r.globalStyles),
    menus: parseSiteMenus(r.menus),
    widgets: parseWidgetAreas(r.widgets),
    settings: parseSiteSettings(r.settings),
    redirects: parseRedirects(r.redirects),
  };
}

/** Write state back into a kelik.json record (returns a copy). */
export function siteToolsIntoConfig(
  config: Record<string, unknown>,
  state: SiteToolsState,
): Record<string, unknown> {
  return { ...config, siteTools: state };
}

/** Every validation problem across all screens, plain language. */
export function validateSiteTools(state: SiteToolsState): string[] {
  return [
    ...validateGlobalStyles(state.globalStyles),
    ...validateSiteMenus(state.menus),
    ...validateWidgets(state.widgets, state.menus),
    ...validateSiteSettings(state.settings),
  ];
}

export function siteToolsSummary(state: SiteToolsState): {
  patterns: number;
  synced: number;
  menus: number;
  menuLocationsAssigned: number;
  widgets: number;
  redirects: number;
  /** Characters of site-wide custom CSS (0 = none). */
  globalCssChars: number;
  contrastWarnings: string[];
} {
  return {
    patterns: state.patterns.length,
    synced: state.synced.length,
    menus: state.menus.menus.length,
    menuLocationsAssigned: Object.values(state.menus.locations).filter(Boolean).length,
    widgets: Object.values(state.widgets).reduce((sum, list) => sum + list.length, 0),
    redirects: state.redirects.length,
    globalCssChars: (state.globalStyles.customCss ?? "").trim().length,
    contrastWarnings: globalStylesContrastWarnings(state.globalStyles),
  };
}

export interface ApplySiteToolsOptions {
  globalStyles?: boolean;
  /** Stamp/clear the site-wide custom CSS. Defaults to the
   *  globalStyles setting; the editor store sets it explicitly
   *  (layout carries the CSS, pages inherit it). */
  globalCss?: boolean;
  menus?: boolean;
  widgets?: boolean;
  settings?: boolean;
  synced?: boolean;
  /** Published paths of every page, for resolving menu links
   *  typed as "Home2" / "src/builder-page.kelik" to the real
   *  address. Defaults to the paths of `pages` being applied. */
  knownPagePaths?: readonly string[];
}

function isUntouchedDefaults(value: unknown, defaults: unknown): boolean {
  return JSON.stringify(value) === JSON.stringify(defaults);
}

/**
 * Apply the site-wide screens to every page source. Synced
 * blocks propagate their current declaration; global styles,
 * menus, widgets and settings rewrite their stamped parts.
 * Returns updated pages plus plain-language notes (skipped
 * placements, font loading, contrast warnings).
 */
export function applySiteToolsToPages(
  pages: SiteToolsPage[],
  state: SiteToolsState,
  options: ApplySiteToolsOptions = {},
): { pages: SiteToolsPage[]; notes: string[] } {
  const problems = validateSiteTools(state);
  if (problems.length > 0) throw new Error(problems[0]);
  const notes: string[] = [...globalStylesContrastWarnings(state.globalStyles)];
  const knownPagePaths =
    options.knownPagePaths ?? pages.map((p) => p.path).filter((p) => p !== "");
  // A menu (or widget/library) save carries the whole state,
  // including never-customised defaults. Writing those defaults
  // into the layout/pages restyled the site (white background,
  // Georgia headings, English language) on a menu-only save —
  // untouched defaults are not an instruction to restyle.
  // A CSS-only save must not restyle the site: the design
  // fields count as "touched" only when they differ from the
  // defaults ignoring customCss, while the CSS itself stamps
  // (or clears) on every apply so one place stays the truth.
  const { customCss: _css, ...designFields } = state.globalStyles;
  const { customCss: _defaultCss, ...defaultDesignFields } = GLOBAL_STYLES_DEFAULTS;
  const applyStyles =
    options.globalStyles !== false &&
    (!isUntouchedDefaults(designFields, defaultDesignFields) ||
      // Removing the last custom font returns design to defaults;
      // still reconcile so stale FONT declarations are cleared.
      pages.some((p) => /SOURCE\s+"fonts\//.test(p.source)));
  const applyCss = options.globalCss ?? options.globalStyles !== false;
  const applySettings =
    options.settings !== false && !isUntouchedDefaults(state.settings, SITE_SETTINGS_DEFAULTS);
  let out = pages.map((p) => ({ ...p }));

  if (options.synced !== false) {
    for (const block of state.synced) {
      const result = propagateSyncedBlock(out, block);
      out = out.map((page, i) => ({ ...page, source: result.pages[i]?.source ?? page.source }));
    }
  }

  out = out.map((page) => {
    let source = page.source;
    if (applyStyles) {
      const result = applyGlobalStylesToSource(source, state.globalStyles);
      source = result.source;
      for (const note of result.notes) if (!notes.includes(note)) notes.push(note);
    } else if (applyCss) {
      source = applyGlobalCssToSource(source, state.globalStyles.customCss ?? "");
    }
    if (options.menus !== false) {
      const result = applyMenusToSource(source, state.menus, knownPagePaths);
      source = result.source;
      for (const note of result.notes) if (!notes.includes(note)) notes.push(note);
    }
    if (options.widgets !== false) {
      const result = applyWidgetsToSource(source, state.widgets, state.menus, knownPagePaths);
      source = result.source;
      for (const note of result.notes) if (!notes.includes(note)) notes.push(note);
    }
    if (applySettings) {
      source = applySiteSettingsToSource(source, state.settings);
    }
    return { ...page, source };
  });

  return { pages: out, notes };
}

/**
 * Make a chosen page the homepage: it takes index.html, the old
 * homepage moves to home.html, internal links to the chosen
 * page are rewritten, and its old address redirects to
 * index.html so shared links keep working.
 */
export function applyHomepageChoice(
  pages: SiteToolsPage[],
  redirects: Redirect[],
  homepageFile: string,
  now?: string,
): { pages: SiteToolsPage[]; redirects: Redirect[]; changed: boolean } {
  if (homepageFile === "") return { pages, redirects, changed: false };
  const chosen = pages.find((p) => p.file === homepageFile);
  if (!chosen) throw new Error("The homepage choice does not match any page — reload and try again.");
  if (normaliseSitePath(chosen.path) === "index.html") return { pages, redirects, changed: false };
  const currentHome = pages.find((p) => normaliseSitePath(p.path) === "index.html");
  if (!currentHome) throw new Error("No page currently lives at index.html, so the homepage cannot be swapped.");
  const chosenOldPath = normaliseSitePath(chosen.path);
  // The old homepage moves to a fresh address (home.html or its
  // label slug); the chosen page's old address redirects to
  // index.html, so shared links to it still land on that page.
  const taken = new Set(pages.map((p) => normaliseSitePath(p.path)));
  let oldHomePath = "home.html";
  for (let n = 2; taken.has(oldHomePath) && oldHomePath !== chosenOldPath; n += 1) {
    oldHomePath = `home-${n}.html`;
  }
  if (oldHomePath === chosenOldPath) oldHomePath = "old-home.html";
  const rewrite = (source: string): string =>
    source
      .split(`"${chosenOldPath}"`).join('"index.html"')
      .split(`"/${chosenOldPath}"`).join('"/index.html"');
  const nextPages = pages.map((p) => ({
    ...p,
    path: p.file === chosen.file ? "index.html" : p.file === currentHome.file ? oldHomePath : p.path,
    source: rewrite(p.source),
  }));
  let nextRedirects = redirects.filter(
    (r) => normaliseSitePath(r.from) !== "index.html" && normaliseSitePath(r.from) !== chosenOldPath,
  );
  nextRedirects = addRedirect(
    nextRedirects,
    { from: chosenOldPath, to: "index.html", status: 301, note: "Homepage changed in Studio", now },
    nextPages.map((p) => p.path),
  );
  return { pages: nextPages, redirects: nextRedirects, changed: true };
}
