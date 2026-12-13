/**
 * Kelik Studio — Header Builder + Footer Builder model (pure,
 * browser-safe).
 *
 * The owner designs their own header and footer: drag logo, menu,
 * search, cart, social links, buttons, text and images into
 * columns, choose sticky/transparent, colours and spacing, and
 * set how the mobile hamburger behaves. The design is written
 * into the shared layout (layouts/main.kelik) so it appears on
 * every page automatically. A theme's header/footer is only the
 * starting point — once edited here, the owner's design wins.
 */
export type ChromeItemKind = "logo" | "menu" | "search" | "cart" | "social" | "button" | "text" | "image" | "heading" | "link" | "phone" | "email" | "divider" | "spacer" | "copyright";
export interface ChromeItem {
    id: string;
    kind: ChromeItemKind;
    /** Visible label / text. */
    text: string;
    /** Link target (logo, button, cart, social). */
    url: string;
    /** Image source (logo/image). */
    src: string;
    alt: string;
    /** Advanced: owner's own CSS class(es), space separated. */
    className?: string;
    /** Advanced: owner's own element id. */
    htmlId?: string;
    /** Advanced: declarations for the item's class, e.g. "color: #123456; padding: 8px". */
    customCss?: string;
}
export interface ChromeColumn {
    id: string;
    items: ChromeItem[];
    /** Advanced: owner's own CSS class(es) for the column, space separated. */
    className?: string;
    /** Advanced: owner's own element id for the column. */
    htmlId?: string;
    /** Advanced: declarations for the column's class. */
    customCss?: string;
}
export interface HeaderDesign {
    columns: ChromeColumn[];
    sticky: boolean;
    transparent: boolean;
    background: string;
    color: string;
    padding: string;
    /** Mobile hamburger: breakpoint px, panel side, label. */
    hamburgerBreakpoint: number;
    hamburgerSide: "left" | "right";
    hamburgerLabel: string;
}
export interface FooterDesign {
    columns: ChromeColumn[];
    background: string;
    color: string;
    padding: string;
    bottomText: string;
}
export interface HeaderFooterDesign {
    version: 1;
    header: HeaderDesign;
    footer: FooterDesign;
}
export declare const CHROME_ITEMS: {
    kind: ChromeItemKind;
    label: string;
    hint: string;
}[];
export declare function newChromeItem(kind: ChromeItemKind, siteName?: string): ChromeItem;
export declare function defaultHeaderFooterDesign(siteName?: string): HeaderFooterDesign;
/** Starting point from a theme: theme colours/shape, owner edits after. */
export declare function designFromTheme(theme: {
    headerBackground?: string;
    headerColor?: string;
    footerBackground?: string;
    footerColor?: string;
    sticky?: boolean;
}, siteName?: string): HeaderFooterDesign;
export declare function chromeItemClasses(item: {
    className?: string;
}): string[];
export declare const chromeColumnClasses: typeof chromeItemClasses;
/** STYLES definitions for every owner class used in the design. */
export declare function chromeStylesLines(design: HeaderFooterDesign, indent?: string): string[];
export declare function headerLines(design: HeaderFooterDesign, indent?: string): string[];
export declare function footerLines(design: HeaderFooterDesign, indent?: string): string[];
/**
 * Write the owner's header/footer design into the shared layout
 * source. Everything else in the layout (head, styles, slot,
 * call bar) is preserved. Every page using the layout shows the
 * new header/footer automatically.
 */
export declare function applyHeaderFooterDesign(layoutSource: string, design: HeaderFooterDesign): string;
/** A fresh shared layout carrying the owner's design. */
export declare function layoutFromDesign(design: HeaderFooterDesign, siteName?: string, layoutName?: string): string;
export declare function validateHeaderFooterDesign(design: HeaderFooterDesign): string[];
/** Header/footer library: each named design is a named layout
 * (layouts/<name>.kelik); "main" is the default every page uses
 * unless assigned another design with LAYOUT "<name>". */
export declare function headerFooterSlug(name: string): string;
export declare function layoutNameFromSource(source: string): string | null;
/** The design a page uses: its LAYOUT name, or null for the default. */
export declare function pageLayoutAssignment(source: string): string | null;
/** Assign a page to a named design (null = back to the default). */
export declare function assignLayoutToPage(source: string, layoutName: string | null): string;
