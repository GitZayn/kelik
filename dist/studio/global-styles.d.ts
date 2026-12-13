/**
 * Kelik Studio — Global styles / customizer (shared, browser-safe).
 *
 * One screen for the whole site's look: colours, fonts, heading
 * sizes, buttons, spacing and identity (site title, tagline,
 * logo). Applying writes plain Kelik STYLE props and element
 * rules into every page (or the shared layout) — the same
 * constructs themes use — so the result is ordinary source the
 * Builder, proofs and rollback already understand. Nothing is
 * injected at runtime.
 *
 * Contrast is checked before saving: a text/background pair
 * below WCAG AA 4.5:1 is reported in plain language so the
 * owner can fix it; the compiler's own contrast guarantee still
 * has the final say at publish.
 */
import { applyGlobalCssToSource, globalCssFromSource } from "../global-css.js";
export { applyGlobalCssToSource, globalCssFromSource };
export interface SiteIdentity {
    title: string;
    tagline: string;
    /** Logo image path/URL, e.g. "assets/logo.png". Empty = text brand. */
    logo: string;
    logoAlt: string;
}
/** One uploaded custom font file shipped with the site. */
export interface CustomFont {
    family: string;
    /** Site-relative path, e.g. "fonts/my-brand-700.woff2". */
    path: string;
    weight: number;
    style: "normal" | "italic";
}
export interface GlobalStyles {
    colours: {
        brand: string;
        accent: string;
        background: string;
        ink: string;
        surface: string;
        muted: string;
        onBrand: string;
    };
    fonts: {
        heading: string;
        body: string;
    };
    /**
     * Uploaded custom fonts (Appearance → Customizer → Fonts).
     * Each gets a FONT declaration on every page, so the family
     * works as heading/body font and in classes/global CSS.
     * The font files themselves ship in fonts/ with the site.
     */
    customFonts: CustomFont[];
    /** Base text size, e.g. "17px". */
    baseSize: string;
    headingSizes: {
        h1: string;
        h2: string;
        h3: string;
    };
    headingWeight: string;
    button: {
        background: string;
        colour: string;
        radius: string;
        padding: string;
    };
    spacing: {
        containerWidth: string;
        sectionPadding: string;
    };
    identity: SiteIdentity;
    /**
     * The owner's site-wide custom CSS (one place for the whole
     * website). Stamped as HEAD GLOBALCSS lines — layout HEAD
     * when the site has a layout, otherwise every page — and
     * emitted after Kelik's generated CSS, overriding the
     * default container/flex/col utilities. "" = none.
     */
    customCss: string;
}
export declare const GLOBAL_STYLES_DEFAULTS: GlobalStyles;
/** Font choices offered in the customizer. `google` fonts get a
 * FONT declaration (with these weights) when applied; system
 * fonts need none. Uploaded custom fonts join the same picker
 * from GlobalStyles.customFonts. */
export declare const FONT_CHOICES: {
    name: string;
    kind: "system" | "google";
    stack: string;
    weights: number[];
}[];
/** Plain-language validation. Empty array = safe to apply. */
export declare function validateGlobalStyles(styles: GlobalStyles): string[];
/** WCAG AA contrast warnings for the pairs the customizer controls. */
export declare function globalStylesContrastWarnings(styles: GlobalStyles): string[];
/** Read the current global styles out of a page/layout source. */
export declare function globalStylesFromSource(source: string, fallback?: GlobalStyles): GlobalStyles;
/**
 * Apply global styles to one page/layout source. Existing STYLE
 * props and rules are updated in place; missing rules are added;
 * a missing STYLE block is created after HEAD. Identity: the
 * logo is placed in the HEADER (replacing the first header
 * image) and the site title replaces the header brand text —
 * each only when that part exists, with a note when skipped.
 */
export declare function applyGlobalStylesToSource(source: string, styles: GlobalStyles): {
    source: string;
    notes: string[];
};
/** Coerce untrusted JSON into GlobalStyles (defaults fill gaps). */
export declare function parseGlobalStyles(value: unknown): GlobalStyles;
