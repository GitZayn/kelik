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
export interface SiteIdentity {
    title: string;
    tagline: string;
    /** Logo image path/URL, e.g. "assets/logo.png". Empty = text brand. */
    logo: string;
    logoAlt: string;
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
}
export declare const GLOBAL_STYLES_DEFAULTS: GlobalStyles;
/** Font choices offered in the customizer. `google` fonts get a
 * FONT declaration when applied; system fonts need none. */
export declare const FONT_CHOICES: {
    name: string;
    kind: "system" | "google";
    stack: string;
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
