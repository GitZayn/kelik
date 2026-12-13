/**
 * Kelik Studio — theme style variations (parity depth).
 * Pure and browser-safe.
 *
 * A variation is a named, partial override of the global
 * styles (colours, fonts, button, spacing, heading sizes) that
 * sits on top of whatever theme is active — the owner can try
 * "Midnight" or "Warm paper" without changing theme, layout or
 * content, and revert by clearing the variation. Identity
 * (site title/logo) is never part of a variation: a look must
 * not rename the site.
 *
 * Applying a variation produces ordinary GlobalStyles, so the
 * existing apply-to-source path, contrast warnings and publish
 * proofs all judge the result exactly as a manual customizer
 * edit. This module never writes source itself.
 */
import { type GlobalStyles } from "./global-styles.js";
/** Partial override; every section and field optional. */
export interface ThemeVariationOverrides {
    colours?: Partial<GlobalStyles["colours"]>;
    fonts?: Partial<GlobalStyles["fonts"]>;
    baseSize?: string;
    headingSizes?: Partial<GlobalStyles["headingSizes"]>;
    headingWeight?: string;
    button?: Partial<GlobalStyles["button"]>;
    spacing?: Partial<GlobalStyles["spacing"]>;
}
export interface ThemeVariation {
    id: string;
    name: string;
    description: string;
    /** Theme id this variation ships with; "" = works on any theme. */
    themeId: string;
    overrides: ThemeVariationOverrides;
    builtIn: boolean;
}
/**
 * Built-in variations. Colours are chosen to pass the same
 * WCAG AA pairs the customizer warns about (checked in tests).
 */
export declare const BUILT_IN_VARIATIONS: ThemeVariation[];
/** Variations offered for a theme: its own plus the any-theme set. */
export declare function variationsForTheme(themeId: string, custom?: ThemeVariation[]): ThemeVariation[];
/** Problems with a variation definition itself (before applying). */
export declare function validateVariation(variation: ThemeVariation): string[];
export interface AppliedVariation {
    styles: GlobalStyles;
    /** Hard problems (invalid values) — do not apply when non-empty. */
    problems: string[];
    /** Contrast warnings on the result, plain English. */
    warnings: string[];
    /** What actually changed vs the base, e.g. "Brand colour #0B3D66 → #14532D". */
    changes: string[];
}
/** Diff two style sets into plain-English change lines. */
export declare function styleChangeLines(before: GlobalStyles, after: GlobalStyles): string[];
/**
 * Apply a variation over the current styles. Never mutates the
 * base; invalid results come back with problems, not applied
 * silently.
 */
export declare function applyThemeVariation(base: GlobalStyles, variation: ThemeVariation): AppliedVariation;
/**
 * Capture the owner's current look as a reusable variation:
 * only fields that differ from `base` are stored, so the
 * variation stays a delta, not a frozen copy.
 */
export declare function variationFromStyles(input: {
    id: string;
    name: string;
    description?: string;
    themeId?: string;
    base: GlobalStyles;
    current: GlobalStyles;
}): ThemeVariation;
/** Tolerant read of persisted custom variations. */
export declare function parseThemeVariations(value: unknown): ThemeVariation[];
