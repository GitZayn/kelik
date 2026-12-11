/**
 * Kelik source printer: AST → canonical Kelik source.
 *
 * Canonical form: a `// kelik: 2.0` header line, uppercase keywords,
 * one command per line, 2-space indentation per nesting level, named
 * END lines (`END HEAD`, `END SECTION`, ...), and escaped strings.
 *
 * ROUND-TRIP CONTRACT: `parse(print(ast))` yields an AST equal to
 * `ast` after both sides pass through `canonicalize()` (which strips
 * spans and normalizes the two representation choices that have more
 * than one source spelling):
 *
 *  1. Button/plugin text. `BUTTON "Label"` (inline, `text` set, no
 *     props) and the block form with a `TEXT "Label"` prop mean the
 *     same thing but parse to different shapes. The printer emits the
 *     inline form when `text` is set and there are no props, and the
 *     block form (TEXT prop first) when both text and props exist.
 *     `canonicalize()` folds a TEXT prop back into `text` for Button
 *     nodes, so both spellings compare equal. Plugin text follows
 *     the same idea, except it prints as a leading TEXT leaf child
 *     (plugin props cannot be named TEXT) and an empty plugin text
 *     folds to null.
 *  2. Declared version. The printer always emits the `// kelik: 2.0`
 *     header, so a reparse reports `declaredVersion: "1.2"` even when
 *     the original source declared nothing. `canonicalize()` sets
 *     `declaredVersion` to the spec version on both sides.
 */
import type { ProgramNode } from "./ast.js";
/** Render an AST as canonical Kelik source. */
export declare function print(ast: ProgramNode): string;
/**
 * Normalize an AST for round-trip comparison: returns a deep clone
 * with spans stripped, Button/Plugin TEXT props folded into `text`,
 * and `declaredVersion` set to the spec version (the printer always
 * emits the version header). `parse(print(ast))` canonicalized
 * deep-equals `canonicalize(ast)`.
 */
export declare function canonicalize(ast: ProgramNode): unknown;
