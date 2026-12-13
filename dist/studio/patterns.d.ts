/**
 * Kelik Studio — Sections & patterns library (shared, browser-safe).
 *
 * A pattern is a reusable section: a plain Kelik body fragment
 * with a name, category and description. Owners save any section
 * from a page into the library, then insert it on any page;
 * starter packs (hero, pricing, FAQ, call to action, features,
 * testimonials) ship built in. Inserting a pattern copies it —
 * later edits to the copy never touch the library entry (for
 * edit-once-updates-everywhere, see synced-blocks.ts).
 *
 * The library lives in kelik.json under `siteTools.patterns`
 * (editor Studio) and in the hosted Studio project state — the
 * same JSON shape in both, so a library moves between them.
 */
export type PatternCategory = "hero" | "pricing" | "faq" | "cta" | "features" | "testimonials" | "contact" | "custom";
export declare const PATTERN_CATEGORIES: {
    id: PatternCategory;
    label: string;
}[];
export interface SavedPattern {
    id: string;
    name: string;
    category: PatternCategory;
    description: string;
    /** Kelik body fragment (one or more sections). */
    source: string;
    createdAt: string;
    updatedAt: string;
}
export interface StarterPattern extends Omit<SavedPattern, "createdAt" | "updatedAt"> {
    starter: true;
}
/** Built-in starter packs. Every one compiles clean on any page
 * (the test suite inserts each into a page and compiles). */
export declare const STARTER_PATTERNS: StarterPattern[];
/** Validate a pattern fragment. Returns plain-language problems. */
export declare function validatePatternSource(source: string): string[];
export declare function patternId(name: string, taken: ReadonlySet<string>): string;
export interface SavePatternInput {
    name: string;
    category?: PatternCategory;
    description?: string;
    source: string;
    now?: string;
}
/** Save a fragment into the library. Returns the new library. */
export declare function savePattern(library: SavedPattern[], input: SavePatternInput): SavedPattern[];
/** Save the section at `sectionIndex` of a page into the library. */
export declare function saveSectionAsPattern(library: SavedPattern[], pageSource: string, sectionIndex: number, input: Omit<SavePatternInput, "source">): SavedPattern[];
export declare function renamePattern(library: SavedPattern[], id: string, name: string, now?: string): SavedPattern[];
export declare function updatePatternSource(library: SavedPattern[], id: string, source: string, now?: string): SavedPattern[];
export declare function deletePattern(library: SavedPattern[], id: string): SavedPattern[];
export declare function duplicatePattern(library: SavedPattern[], id: string, now?: string): SavedPattern[];
/** Library + starters, filtered by category and/or search text. */
export declare function listPatterns(library: SavedPattern[], filter?: {
    category?: PatternCategory | "all";
    query?: string;
}): (SavedPattern | StarterPattern)[];
export declare function findPattern(library: SavedPattern[], id: string): SavedPattern | StarterPattern | null;
/** Insert a pattern (starter or saved) into a page at a section position. */
export declare function insertPattern(pageSource: string, library: SavedPattern[], id: string, atIndex: number): string;
/** Export the saved library as portable JSON (starters excluded). */
export declare function exportPatterns(library: SavedPattern[]): string;
/** Import a library export, merging with fresh ids on clashes. */
export declare function importPatterns(library: SavedPattern[], json: string, now?: string): SavedPattern[];
/** Coerce untrusted JSON (kelik.json / localStorage) into a library. */
export declare function parsePatternLibrary(value: unknown): SavedPattern[];
