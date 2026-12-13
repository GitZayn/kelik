/**
 * Kelik Studio — Menus screen model (shared, browser-safe).
 *
 * Multiple named menus, each assignable to a location (header,
 * footer, sidebar, mobile), with nested items and custom links
 * alongside page links. This sits above the older page-list menu
 * (studio/menus.ts, which orders pages for PAGES navigation):
 * a menu here is an explicit link tree the owner controls.
 *
 * Applying a menu writes a plain NAV block stamped with
 * `ID "kelik-menu-<location>"` into each page, so the next save
 * replaces exactly that block. Nested items render as a DIV
 * group under their parent link. Unassigning a location removes
 * its stamped block and nothing else.
 */
export type MenuLocation = "header" | "footer" | "sidebar" | "mobile";
export declare const MENU_LOCATIONS: {
    id: MenuLocation;
    label: string;
    hint: string;
}[];
export interface SiteMenuItem {
    id: string;
    label: string;
    /** Page path ("about.html") or custom address. */
    url: string;
    kind: "page" | "custom";
    children: SiteMenuItem[];
}
export interface SiteMenu {
    id: string;
    name: string;
    items: SiteMenuItem[];
}
export interface SiteMenusState {
    menus: SiteMenu[];
    /** Location → menu id (null = nothing assigned). */
    locations: Record<MenuLocation, string | null>;
}
export declare const SITE_MENUS_EMPTY: SiteMenusState;
export declare const MENU_MAX_DEPTH = 3;
export declare function menuItemId(): string;
export declare function validateMenuUrl(url: string): string | null;
export declare function validateSiteMenus(state: SiteMenusState): string[];
export declare function createMenu(state: SiteMenusState, name: string): SiteMenusState;
export declare function renameMenu(state: SiteMenusState, menuId: string, name: string): SiteMenusState;
export declare function deleteMenu(state: SiteMenusState, menuId: string): SiteMenusState;
export declare function assignMenu(state: SiteMenusState, location: MenuLocation, menuId: string | null): SiteMenusState;
/** Build a menu from the site's page list (the PAGES order). */
export declare function menuFromPages(name: string, pages: {
    label: string;
    path: string;
    inMenu?: boolean;
}[]): SiteMenu;
export declare function addMenuItem(state: SiteMenusState, menuId: string, input: {
    label: string;
    url: string;
    kind?: "page" | "custom";
    parentId?: string | null;
}): SiteMenusState;
export declare function updateMenuItem(state: SiteMenusState, menuId: string, itemId: string, patch: {
    label?: string;
    url?: string;
}): SiteMenusState;
export declare function removeMenuItem(state: SiteMenusState, menuId: string, itemId: string): SiteMenusState;
/** Move an item up/down among its siblings, or indent/outdent it. */
export declare function moveMenuItem(state: SiteMenusState, menuId: string, itemId: string, direction: "up" | "down" | "indent" | "outdent"): SiteMenusState;
/** Flatten a menu for display: item + depth, in order. */
export declare function flattenMenu(menu: SiteMenu): {
    item: SiteMenuItem;
    depth: number;
}[];
/** The NAV block a location assignment writes into a page. */
export declare function renderMenuBlock(menu: SiteMenu, location: MenuLocation, indent?: string, marker?: string): string;
/**
 * Apply one location assignment to a page source. `menu` null
 * removes the stamped block. Returns notes for anything skipped
 * (for example a header menu on a page with no header).
 */
export declare function applyMenuToSource(source: string, location: MenuLocation, menu: SiteMenu | null): {
    source: string;
    notes: string[];
};
/** Apply every location assignment to one page source. */
export declare function applyMenusToSource(source: string, state: SiteMenusState): {
    source: string;
    notes: string[];
};
/** Coerce untrusted JSON into menus state. */
export declare function parseSiteMenus(value: unknown): SiteMenusState;
