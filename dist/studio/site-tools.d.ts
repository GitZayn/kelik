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
import { type GlobalStyles } from "./global-styles.js";
import { type Redirect } from "./permalinks.js";
import { type SavedPattern } from "./patterns.js";
import { type SiteMenusState } from "./site-menus.js";
import { type SiteSettings } from "./site-settings.js";
import { type SyncedBlock } from "./synced-blocks.js";
import { type WidgetAreasState } from "./widgets.js";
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
export declare const SITE_TOOLS_EMPTY: SiteToolsState;
export interface SiteToolsPage {
    file: string;
    path: string;
    label: string;
    source: string;
}
/** Read site-tools state from a kelik.json record (or any JSON). */
export declare function siteToolsFromConfig(config: Record<string, unknown> | null | undefined): SiteToolsState;
/** Coerce untrusted JSON into site-tools state. */
export declare function parseSiteTools(value: unknown): SiteToolsState;
/** Write state back into a kelik.json record (returns a copy). */
export declare function siteToolsIntoConfig(config: Record<string, unknown>, state: SiteToolsState): Record<string, unknown>;
/** Every validation problem across all screens, plain language. */
export declare function validateSiteTools(state: SiteToolsState): string[];
export declare function siteToolsSummary(state: SiteToolsState): {
    patterns: number;
    synced: number;
    menus: number;
    menuLocationsAssigned: number;
    widgets: number;
    redirects: number;
    /** Characters of site-wide custom CSS (0 = none). */
    globalCssChars: number;
    contrastWarnings: string[];
};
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
/**
 * Apply the site-wide screens to every page source. Synced
 * blocks propagate their current declaration; global styles,
 * menus, widgets and settings rewrite their stamped parts.
 * Returns updated pages plus plain-language notes (skipped
 * placements, font loading, contrast warnings).
 */
export declare function applySiteToolsToPages(pages: SiteToolsPage[], state: SiteToolsState, options?: ApplySiteToolsOptions): {
    pages: SiteToolsPage[];
    notes: string[];
};
/**
 * Make a chosen page the homepage: it takes index.html, the old
 * homepage moves to home.html, internal links to the chosen
 * page are rewritten, and its old address redirects to
 * index.html so shared links keep working.
 */
export declare function applyHomepageChoice(pages: SiteToolsPage[], redirects: Redirect[], homepageFile: string, now?: string): {
    pages: SiteToolsPage[];
    redirects: Redirect[];
    changed: boolean;
};
