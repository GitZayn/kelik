/**
 * Kelik Studio — full theme apply (pure, browser-safe).
 *
 * Applying a theme is a restructure, not a recolour:
 *  - the homepage's existing sections are reordered into the
 *    theme's homepage section order (hero first, then the theme's
 *    services/gallery/reviews/… slots, call-to-action last).
 *    Every section and every word is kept exactly once — sections
 *    are matched to theme slots by what they already contain
 *    (headings, accordion, prices, reviews…), never rewritten,
 *    and unmatched sections keep their relative order.
 *  - sections/header/footer/shop/blog blocks are given the theme's
 *    classes (hero, section/section-alt, cta-band, site-header,
 *    site-footer, shop-grid/product-card/product-price,
 *    blog-grid/post-card/post-meta, shop-theme) and the inline
 *    background/colour/padding/alignment props that would fight
 *    the theme are removed from those blocks, so the theme CSS
 *    actually wins in the compiled page.
 *  - the theme class library (themeClassSpecs) is the single
 *    source for both the editor Studio (themes.ts turns specs
 *    into ClassDefNodes for the styles file/layout) and the
 *    hosted Studio (which installs the referenced classes into
 *    each page's STYLES block as text). It includes the shop and
 *    blog hook classes (k-shop-grid/k-shop-card/k-shop-price/
 *    k-shop-photo/k-shop-badge, k-bind-rows) whose built-in
 *    defaults are :where() rules, so these theme rules override
 *    them in the compiled CSS.
 *
 * No Node, no DOM: the same module runs in tests, the editor
 * backend and the hosted browser Studio.
 */
export interface ThemeApplyPalette {
    brand: string;
    accent: string;
    paper: string;
    ink: string;
    surface: string;
    muted: string;
    onBrand: string;
}
export interface ThemeApplyStructure {
    hero: {
        type: string;
        composition: string;
        align: "left" | "center";
    };
    header: {
        style: string;
        align: "left" | "center";
    };
    footer: {
        style: string;
        align: "left" | "center";
    };
    homepageSections: string[];
    image: {
        treatment: string;
        aspect: string;
        gradientAngle: number;
        pattern: "none" | "rules" | "dots" | "diagonal" | "grid" | "checks";
    };
    typography: {
        headingTransform: "none" | "uppercase";
        headingStyle: "normal" | "italic";
        bodyLineHeight: string;
    };
    shop: {
        layout: string;
        columns: number;
        cardStyle: string;
        priceStyle: string;
    };
    blog: {
        layout: string;
        columns: number;
        cardStyle: string;
        metaStyle: string;
    };
}
export interface ThemeApplyPreset {
    id: string;
    name: string;
    palette: Omit<ThemeApplyPalette, "onBrand">;
    fonts: {
        heading: string;
        body: string;
    };
    radius: string;
    buttonRadius: string;
    shadow: "soft" | "card" | "none";
    sectionPadding: string;
    headingTracking: string;
    dark?: boolean;
    layout: {
        containerWidth: string;
        baseSize: string;
        h1Size: string;
        h2Size: string;
        h3Size: string;
        headingAlign: "left" | "center";
        headingWeight: string;
        navSize: string;
        header: "plain" | "brand" | "dark" | "border";
        cardPadding: string;
        eyebrowTracking: string;
    };
    structure?: ThemeApplyStructure;
}
/** Structure for any preset; legacy/imported presets get a derived one. */
export declare function themeStructureOf(preset: ThemeApplyPreset): ThemeApplyStructure;
/** Header/footer colours per structure style (all contrast-safe pairs). */
export declare function themeChromeColoursOf(preset: ThemeApplyPreset, palette: ThemeApplyPalette): {
    headerBg: string;
    headerFg: string;
    headerBorder: string;
    footerBg: string;
    footerFg: string;
    footerBorder: string;
};
/** Human label for a homepage section slug — internal ids such as
 * "lead-story" are build data and must never reach the screen. */
export declare function themeSectionLabel(slug: string): string;
/** Presets with bundled artwork in studio/themes/ (hero + detail). */
export declare const THEME_ARTWORK_IDS: ReadonlySet<string>;
/** CSS-generated media asset (gradient + pattern), never a hotlink/photo. */
export declare function themeMediaBackgroundOf(preset: ThemeApplyPreset, palette: ThemeApplyPalette): string;
export interface ThemeClassProp {
    name: string;
    value: string;
    /** Design-token name the editor styles file references instead of the literal. */
    token?: string;
}
export interface ThemeClassSpec {
    name: string;
    extends?: string;
    props: ThemeClassProp[];
    mobile?: ThemeClassProp[];
    hover?: ThemeClassProp[];
}
/**
 * The class library a theme installs. Every class is derived from
 * the preset's structure, so the six themes install visibly
 * different hero/media/card/shop/blog styling — including the
 * k-shop and k-bind-rows hook classes the compiled shop grid and
 * blog post rows actually use.
 */
export declare function themeClassSpecs(preset: ThemeApplyPreset, palette: ThemeApplyPalette): ThemeClassSpec[];
/** Class names a theme apply manages (replaced on every apply). */
export declare const THEME_MANAGED_CLASSES: ReadonlySet<string>;
/** Emit a STYLES block (text) from class specs, at the given indent. */
export declare function themeStylesBlockText(specs: ThemeClassSpec[], indent?: string): string;
export type ThemePageKind = "home" | "shop" | "blog" | "page";
export interface ApplyThemeStructureOptions {
    /** Restructure section order (homepage only). */
    isHomepage?: boolean;
    pageKind?: ThemePageKind;
    /**
     * Install the referenced theme classes into the page STYLES
     * block (hosted Studio). Editor Studio installs classes into
     * the shared styles file/layout instead and passes false.
     */
    installStyles?: boolean;
}
/**
 * Restructure + theme one page source. Content text is preserved
 * exactly; only section order (homepage), theme classes and the
 * inline props/classes a previous theme apply managed change.
 */
export declare function applyThemeStructureToSource(source: string, preset: ThemeApplyPreset, palette: ThemeApplyPalette, options?: ApplyThemeStructureOptions): string;
/**
 * The Customizer / Global Styles values a theme apply installs,
 * so the customizer and the applied theme can never disagree:
 * without this, the previous theme's colours/fonts stayed in
 * global styles and the next customizer save stamped them back
 * over the new theme (the overlap Zain reported). The owner's
 * identity, custom CSS and uploaded fonts are preserved.
 */
export declare function themeGlobalStyles<T = Record<string, unknown>>(preset: ThemeApplyPreset, palette: ThemeApplyPalette, previous?: unknown): T;
/**
 * Install the theme classes this page actually uses into its
 * STYLES block (hosted Studio): referenced classes + the shop/
 * blog hook classes + EXTENDS bases. The owner's own classes are
 * kept verbatim; classes a previous theme apply managed are
 * replaced, so re-applying never duplicates or leaves stale CSS.
 */
export declare function installThemeStyles(source: string, preset: ThemeApplyPreset, palette: ThemeApplyPalette): string;
