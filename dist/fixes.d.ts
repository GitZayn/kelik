/**
 * Machine-applicable diagnostic fixes.
 *
 * Diagnostics may carry a `fix` (see diagnostics.ts): a plain-language
 * description plus TextEdits an agent can apply to the source, then
 * recompile. This module applies those edits. Positions are 1-based
 * line/column with an exclusive end, matching SourceSpan.
 */
import type { Diagnostic, TextEdit } from "./diagnostics.js";
/**
 * Apply text edits to `source`, returning the new source.
 *
 * Edits are applied in reverse document order so earlier edits never
 * shift the positions of later ones. Edits whose range is invalid or
 * out of bounds are ignored. Overlapping edits are not expected from
 * compiler fixes; when they occur, the later edit in document order
 * wins because it is applied first.
 */
export declare function applyEdits(source: string, edits: TextEdit[]): string;
/**
 * Apply a diagnostic's fix, returning the repaired source. When the
 * diagnostic carries no fix, the source is returned unchanged.
 */
export declare function applyFix(source: string, diagnostic: Diagnostic): string;
/** Levenshtein edit distance between two strings. */
export declare function editDistance(a: string, b: string): number;
/**
 * The closest candidate to `value` by edit distance, or null when no
 * candidate is within `maxDistance` (default 3). Comparison is
 * case-insensitive; the candidate is returned in its canonical form.
 */
export declare function closestMatch(value: string, candidates: readonly string[], maxDistance?: number): string | null;
