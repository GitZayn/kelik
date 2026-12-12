/**
 * Kelik Studio — Menus editor (spec 3.13, Studio Power Pack).
 *
 * The WordPress-menus analogue, Kelik-style: the site menu is
 * the kelik.json page list. PAGES blocks in layouts expand it
 * (in order, honouring each page's nav flag), so reordering
 * pages or toggling their menu visibility here changes every
 * menu on the site — header, footer and sidebar alike — with
 * the build gate re-checking links and proofs afterwards.
 *
 * Generated blog entries are managed by the blog itself and are
 * excluded here; the blog index appears in menus through the
 * same page list once the blog is enabled.
 */
import type { EditorStore } from "../editor/store.js";
export interface MenuItem {
    file: string;
    path: string;
    label: string;
    /** True when the page appears in menus (nav !== false). */
    inMenu: boolean;
    isHome: boolean;
}
export declare function getMenus(store: EditorStore): MenuItem[];
export interface MenuUpdate {
    file: string;
    label: string;
    inMenu: boolean;
}
/**
 * Apply a menu arrangement: the given order becomes the page
 * order, labels and menu visibility are updated, and the site
 * must still build + verify (link checks catch broken menus).
 */
export declare function applyMenus(store: EditorStore, items: MenuUpdate[]): Promise<MenuItem[]>;
export declare function slugifyPageTitle(title: string): string;
export interface AddPageInput {
    title: string;
    slug?: string;
    /** Duplicate this page file instead of starting blank. */
    duplicateOf?: string;
    inMenu?: boolean;
}
export declare function addPage(store: EditorStore, input: AddPageInput): Promise<MenuItem[]>;
export declare function deletePage(store: EditorStore, file: string): Promise<MenuItem[]>;
