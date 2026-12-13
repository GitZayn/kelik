/**
 * Kelik Studio — Themes (spec 3.13, Studio Power Pack).
 *
 * The WordPress-themes analogue, Kelik-style: a theme is a
 * curated design preset (palette + font pairing + radius/shadow/
 * spacing personality) applied by rewriting the site's design
 * tokens, its class library and its layout fonts — never by
 * injecting runtime CSS. Applying a theme is a source edit like
 * any other: it lands as a draft, publishes through the same
 * build + proof gate, and rolls back through history.
 *
 * Contrast guarantee: every text/background pair the theme
 * controls is measured before applying. A pair below WCAG AA
 * 4.5:1 is auto-adjusted by the smallest deterministic move
 * (the same nearest-variant search the compiler uses for
 * KL3051 fixes) and the adjustment is reported in plain
 * language — a theme can never silently make text unreadable.
 * If no adjustment can satisfy every pair, the apply is
 * refused (KL3135) and nothing changes.
 */
import type { ClassDefNode } from "../ast.js";
import type { KelikProject } from "../project.js";
import type { FileProvider } from "../editor/model.js";
import { themeSectionLabel } from "./theme-apply.js";
export interface ThemePalette {
    /** Primary brand colour (buttons, bands, eyebrows). */
    brand: string;
    /** Secondary accent (highlights, chips). */
    accent: string;
    /** Page background. */
    paper: string;
    /** Main text colour. */
    ink: string;
    /** Soft band / card-tint background. */
    surface: string;
    /** Secondary text colour. */
    muted: string;
    /** Text colour on brand backgrounds (derived, contrast-checked). */
    onBrand: string;
}
/**
 * Complete theme structure (2026-12-13, Zain: "har theme ki apni
 * theme — sab kuch theme ka alag layout images etc."). A theme is
 * not a recolour: hero composition, header, footer, homepage
 * section order, image treatment, typography personality and
 * shop/blog template styling all differ per preset.
 *
 * `homepageSections` is the order a full theme apply restructures
 * the existing homepage into (theme-apply.ts): the owner's own
 * sections are matched to theme slots and reordered, every word
 * kept exactly once; other pages keep their order and are
 * restyled with the theme's classes (shop/blog included).
 * Image assets are CSS-generated gradients/patterns from the
 * palette — no external hotlinks, no invented photos.
 */
export interface ThemeStructure {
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
    /** Template section order for a new homepage / preview sample. */
    homepageSections: string[];
    image: {
        treatment: string;
        aspect: string;
        /** CSS gradient angle for the generated media asset. */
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
export interface ThemePreset {
    id: string;
    name: string;
    description: string;
    palette: Omit<ThemePalette, "onBrand">;
    fonts: {
        heading: string;
        body: string;
    };
    /** Card/hero corner radius, e.g. "18px". */
    radius: string;
    /** Button radius, e.g. "999px" (pill) or "10px". */
    buttonRadius: string;
    shadow: "soft" | "card" | "none";
    /** Section vertical padding, e.g. "56px 0". */
    sectionPadding: string;
    /** Heading letter spacing personality. */
    headingTracking: string;
    /** Dark themes render on a dark paper colour. */
    dark?: boolean;
    /**
     * Layout personality (spec 3.20.1): themes differ in structure,
     * not only colour — container width, type scale, heading
     * alignment, header treatment, card rhythm.
     */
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
    /** Complete distinct structure; built-ins always define it. */
    structure?: ThemeStructure;
}
export declare const THEME_PRESETS: ThemePreset[];
/** Retired recolor-only themes (pre-3.20.1) map to the closest layout theme. */
export declare const RETIRED_THEME_MAP: Record<string, string>;
export declare function resolveThemePreset(id: string): {
    preset: ThemePreset;
    migratedFrom: string | null;
} | null;
export declare function themePreset(id: string): ThemePreset | null;
/** Structure for any preset; legacy/imported presets get a derived one. */
export declare function themeStructure(preset: ThemePreset): ThemeStructure;
export { themeSectionLabel };
/** English risk warning + preview facts, exposed for preview-before-apply UI.
 * Plain words only; internal style ids never reach the screen. */
export declare function themeRiskWarning(preset: ThemePreset): string;
export interface ThemePreviewData {
    presetId: string;
    presetName: string;
    /** Applying keeps every word/photo/post/product; the homepage is restructured. */
    preservesContent: true;
    restructuresHomepage: true;
    applyMode: "restructure-homepage";
    structure: ThemeStructure;
    riskWarning: string;
    requiresRiskConfirm: true;
    previewBeforeApply: true;
}
export declare function themePreviewData(preset: ThemePreset): ThemePreviewData;
/** Header/footer colours per structure style (all contrast-safe pairs). */
export declare function themeChromeColours(preset: ThemePreset, palette: ThemePalette): {
    headerBg: string;
    headerFg: string;
    headerBorder: string;
    footerBg: string;
    footerFg: string;
    footerBorder: string;
};
/** CSS-generated media asset (gradient + pattern), never a hotlink/photo.
 * Only linear/radial gradients — the compiler's BACKGROUND grammar. */
export declare function themeMediaBackground(preset: ThemePreset, palette: ThemePalette): string;
export interface ContrastPairResult {
    label: string;
    fg: string;
    bg: string;
    /** Measured ratio after any adjustment (2dp). */
    ratio: number;
    target: number;
    ok: boolean;
    /** Original colour before adjustment, when adjusted. */
    adjustedFrom?: string;
}
export interface ResolvedPalette {
    palette: ThemePalette;
    pairs: ContrastPairResult[];
    /** Plain-language notes for every automatic adjustment. */
    notes: string[];
}
export declare function isHexColour(value: string): boolean;
/**
 * Resolve a palette input into a guaranteed-readable palette.
 * Deterministic: brand is darkened until white text passes
 * (the engine's resolvePalette rule), ink is nudged until it
 * passes on paper and surface, muted is nudged to 4.5 on paper,
 * accent to 4.5 on paper (it is used for small bold eyebrows
 * and chips). Throws EditorError KL3135 when a pair cannot be
 * satisfied at all.
 */
export declare function resolveThemePalette(input: {
    brand: string;
    accent: string;
    paper: string;
    ink: string;
    surface?: string;
    muted?: string;
}): ResolvedPalette;
export interface ThemePlan {
    /** The preset being applied (global-styles sync on apply). */
    preset: ThemePreset;
    presetId: string;
    presetName: string;
    palette: ThemePalette;
    pairs: ContrastPairResult[];
    notes: string[];
    /** kelik.json token superset to merge. */
    tokens: Record<string, string>;
    /**
     * Styles file path + merged content. Null when the theme
     * classes were merged into layout STYLES blocks instead (the
     * site keeps its class library in its layout).
     */
    stylesPath: string;
    stylesSource: string | null;
    /** True when kelik.json must gain "styles": stylesPath. */
    setStylesPath: boolean;
    /** Layout file → rewritten source, when layouts exist. */
    layoutSources: Record<string, string>;
    /** Page file → rewritten source (STYLE layout personality). */
    pageSources: Record<string, string>;
    fonts: {
        heading: string;
        body: string;
    };
    /** Distinct structure being applied (hero/header/footer/sections/media/shop/blog). */
    structure: ThemeStructure;
    /** Preview-before-apply + risk-confirm data for the UI/API. */
    preview: ThemePreviewData;
}
/** The class library a theme installs (engine class names + blog/shop
 * classes + compiled shop/blog hook classes). Single source:
 * themeClassSpecs in theme-apply.ts, shared with hosted Studio. */
export declare function themeClasses(preset: ThemePreset, palette: ThemePalette): ClassDefNode[];
/** Emit a STYLES block (no file header) from class definitions. */
export declare function printStylesBlock(classes: ClassDefNode[], indent?: string): string;
/** Emit a styles file (STYLES block) from class definitions. */
export declare function printStylesFile(classes: ClassDefNode[], headerNote: string): string;
/** Merge theme classes into an existing styles file (same-named classes replaced). */
export declare function mergeThemeStyles(existingSource: string | null, theme: ClassDefNode[]): string;
export declare function themedStyleSource(source: string, preset: ThemePreset, palette: ThemePalette, themeClassDefs?: ClassDefNode[]): string | null;
/** Back-compat wrapper: theme a layout file. */
export declare function themedLayoutSource(source: string, fonts: {
    heading: string;
    body: string;
}, themeClassDefs?: ClassDefNode[]): string | null;
/**
 * Build the full theme plan for a project: resolved palette,
 * token superset (including role remaps for layout STYLE token
 * references), merged styles, and themed layout sources.
 */
export declare function planTheme(project: KelikProject, files: FileProvider, preset: ThemePreset, customPalette?: {
    brand: string;
    accent: string;
    paper: string;
    ink: string;
}): ThemePlan;
/**
 * The candidate project + files a theme plan would produce,
 * without writing anything (spec 3.13): Studio compiles the
 * candidate for live previews, and the apply route writes the
 * same changes through the store behind the build gate.
 */
export declare function themeCandidate(project: KelikProject, files: FileProvider, plan: ThemePlan): {
    project: KelikProject;
    files: FileProvider;
};
export interface ThemeManifest {
    kelikTheme: 1;
    name: string;
    description?: string;
    palette: {
        brand: string;
        accent: string;
        paper: string;
        ink: string;
        surface: string;
        muted: string;
    };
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
    layout: ThemePreset["layout"];
    structure?: ThemeStructure;
}
/** Validate an imported theme manifest. Unsafe content is rejected, never sanitised silently. */
export declare function validateThemeManifest(input: unknown): ThemePreset;
export declare function themeManifest(preset: ThemePreset): ThemeManifest;
/**
 * Read kelik-theme.json from a theme .zip (stored or deflated
 * entries). Any executable entry refuses the whole import.
 */
export declare function themeManifestFromZip(bytes: Buffer): unknown;
