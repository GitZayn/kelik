/**
 * Kelik Studio — font library model (shared, browser-safe).
 *
 * A curated catalog the Studio font picker renders: system fonts
 * (no download, no FONT declaration), Google fonts (opt-in FONT
 * declaration; the visitor's browser fetches from Google), and
 * self-hosted templates (FONT declaration pointing at a font file
 * the owner ships with the site). Applying a font writes ordinary
 * Kelik source — a FONT block plus STYLE FONT — so the Builder,
 * proofs and rollback already understand the result. Nothing is
 * fetched at compile time; this module only edits source text.
 */
export type FontCategory = "sans" | "serif" | "display" | "mono" | "handwriting";
export type FontSourceKind = "system" | "google" | "self-hosted";
export type FontSource = {
    kind: "system";
} | {
    kind: "google";
} | {
    kind: "self-hosted";
    path: string;
};
export interface FontLibraryEntry {
    family: string;
    category: FontCategory;
    /** Weights offered, e.g. [400, 700]. */
    weights: number[];
    source: FontSource;
    /** CSS font-family stack written to STYLE FONT. */
    stack: string;
    /** Plain-language note for the picker (download cost, file needed…). */
    note?: string;
}
/** The curated catalog, in picker order (system, then Google, then self-hosted). */
export declare const FONT_LIBRARY: FontLibraryEntry[];
export interface FontSearchFilters {
    category?: FontCategory;
    /** Source kind: "system" | "google" | "self-hosted". */
    source?: FontSourceKind;
    /** Only entries offering this weight. */
    weight?: number;
}
/** Search/filter the catalog. Query matches family or category text. */
export declare function searchFonts(query?: string, filters?: FontSearchFilters): FontLibraryEntry[];
/**
 * Find a catalog entry by family. With no source kind, the first
 * catalog match wins (system before Google before self-hosted),
 * so pass the picker's entry/kind when the distinction matters.
 */
export declare function findFont(family: string, source?: FontSourceKind): FontLibraryEntry | undefined;
/** Plain-language validation. Empty array = safe to apply. */
export declare function validateFontLibraryEntry(font: FontLibraryEntry): string[];
/** Build a validated self-hosted entry for a font file the owner ships. */
export declare function selfHostedFontEntry(family: string, path: string, weights?: number[], category?: FontCategory): FontLibraryEntry;
export interface ApplyFontOptions {
    /** "body" (default) sets STYLE FONT; "heading" sets H1/H2/H3 rules; "both" does both. */
    target?: "body" | "heading" | "both";
    /** Weights to load (subset of the entry's weights; default all). */
    weights?: number[];
}
/**
 * Apply a library font to one page/layout source: writes the
 * FONT declaration (Google/self-hosted; removed for system
 * fonts) and STYLE FONT (body and/or heading rules), creating
 * the STYLE block when the page has none. Idempotent: applying
 * the same entry twice returns the same source. Throws with a
 * plain-language message on an unknown family or invalid entry.
 */
export declare function applyFontToSource(source: string, family: string, fontEntry?: FontLibraryEntry, options?: ApplyFontOptions): {
    source: string;
    notes: string[];
};
