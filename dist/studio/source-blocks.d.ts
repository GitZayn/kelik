/**
 * Kelik Studio — source block scanner (shared, browser-safe).
 *
 * The site-tools screens (patterns, synced blocks, menus, widget
 * areas, global styles) edit Kelik source as text: they need to
 * find one block (a COMPONENT declaration, a NAV, a widget area)
 * and replace exactly that span, leaving every other line of the
 * owner's source byte-for-byte intact. This module is that
 * scanner: it walks lines, counts block openers against END
 * lines, and reports line ranges. It never rewrites anything by
 * itself — callers validate the result through the compiler /
 * build gate before anything is saved.
 */
/** Quote a value as a Kelik string literal. */
export declare function quoteKelik(value: string): string;
/** Indent every non-empty line of a fragment by `pad`. */
export declare function indentFragment(fragment: string, pad: string): string;
/** Remove the common leading indentation from a fragment. */
export declare function dedentFragment(fragment: string): string;
export interface BlockRange {
    /** 0-based first line (the opener). */
    start: number;
    /** 0-based last line (the matching END), inclusive. */
    end: number;
    /** Opener keyword, upper-case. */
    keyword: string;
    /** Quoted name after the keyword, when present. */
    name: string | null;
    /** Leading whitespace of the opener line. */
    indent: string;
}
/**
 * Find the matching END line for the block opening at `start`
 * (0-based). Returns -1 when the block never closes.
 */
export declare function blockEndLine(lines: string[], start: number): number;
/**
 * List every block whose opener matches `keyword` (and `name`
 * when given), at any depth, in source order. Nested matches
 * inside a returned block are also returned.
 */
export declare function findBlocks(source: string, keyword: string, name?: string): BlockRange[];
/** The source text of a block range, dedented to column 0. */
export declare function blockText(source: string, range: BlockRange): string;
/** Replace a block range with new text (already indented). */
export declare function replaceBlock(source: string, range: BlockRange, replacement: string): string;
/** Remove a block range (and one following blank line, if any). */
export declare function removeBlock(source: string, range: BlockRange): string;
/**
 * Find a generated block by its marker ID prop: the block whose
 * second line (first prop line) is `ID "<marker>"`. Returns the
 * range or null. Menus and widget areas stamp this marker so a
 * later save replaces exactly the block Studio generated, never
 * a hand-written lookalike.
 */
export declare function findMarkedBlock(source: string, marker: string): BlockRange | null;
/** True when the source contains a line matching `re`. */
export declare function hasLine(source: string, re: RegExp): boolean;
