/**
 * Machine-applicable diagnostic fixes.
 *
 * Diagnostics may carry a `fix` (see diagnostics.ts): a plain-language
 * description plus TextEdits an agent can apply to the source, then
 * recompile. This module applies those edits. Positions are 1-based
 * line/column with an exclusive end, matching SourceSpan.
 */

import type { Diagnostic, TextEdit } from "./diagnostics.js";

/** Byte offset of the start of each line (index 0 = line 1). */
function lineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    const ch = source.charAt(i);
    if (ch === "\n") {
      starts.push(i + 1);
    } else if (ch === "\r") {
      if (source.charAt(i + 1) === "\n") i += 1;
      starts.push(i + 1);
    }
  }
  return starts;
}

/** Length of a line's content, excluding its line ending. */
function lineLength(source: string, starts: number[], line: number): number {
  const start = starts[line - 1] as number;
  const nextStart = starts[line];
  const rawEnd = nextStart === undefined ? source.length : nextStart;
  let end = rawEnd;
  // Strip the line ending (\n, \r\n or \r) from the measured length.
  if (end > start && source.charAt(end - 1) === "\n") end -= 1;
  if (end > start && source.charAt(end - 1) === "\r") end -= 1;
  return end - start;
}

/**
 * Convert a 1-based line/column to a byte offset, or null when the
 * position is outside the source. Column may point one past the last
 * character of a line (an insertion point at end of line). A position
 * on the virtual line after a trailing newline is also valid.
 */
function offsetAt(source: string, starts: number[], line: number, column: number): number | null {
  if (!Number.isInteger(line) || !Number.isInteger(column) || line < 1 || column < 1) {
    return null;
  }
  if (line > starts.length) return null;
  const maxColumn = lineLength(source, starts, line) + 1;
  if (column > maxColumn) return null;
  return (starts[line - 1] as number) + column - 1;
}

/**
 * Apply text edits to `source`, returning the new source.
 *
 * Edits are applied in reverse document order so earlier edits never
 * shift the positions of later ones. Edits whose range is invalid or
 * out of bounds are ignored. Overlapping edits are not expected from
 * compiler fixes; when they occur, the later edit in document order
 * wins because it is applied first.
 */
export function applyEdits(source: string, edits: TextEdit[]): string {
  const starts = lineStarts(source);
  const resolved: { start: number; end: number; newText: string }[] = [];

  for (const edit of edits) {
    const start = offsetAt(source, starts, edit.line, edit.column);
    const end = offsetAt(source, starts, edit.endLine, edit.endColumn);
    if (start === null || end === null || end < start) continue;
    resolved.push({ start, end, newText: edit.newText });
  }

  resolved.sort((a, b) => b.start - a.start || b.end - a.end);

  let result = source;
  for (const edit of resolved) {
    result = result.slice(0, edit.start) + edit.newText + result.slice(edit.end);
  }
  return result;
}

/**
 * Apply a diagnostic's fix, returning the repaired source. When the
 * diagnostic carries no fix, the source is returned unchanged.
 */
export function applyFix(source: string, diagnostic: Diagnostic): string {
  if (diagnostic.fix === undefined) return source;
  return applyEdits(source, diagnostic.fix.edits);
}

/** Levenshtein edit distance between two strings. */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  let prev: number[] = Array.from({ length: cols }, (_, j) => j);
  for (let i = 1; i < rows; i += 1) {
    const curr: number[] = [i];
    for (let j = 1; j < cols; j += 1) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      curr.push(
        Math.min(
          (prev[j] as number) + 1, // deletion
          (curr[j - 1] as number) + 1, // insertion
          (prev[j - 1] as number) + cost, // substitution
        ),
      );
    }
    prev = curr;
  }
  return prev[cols - 1] as number;
}

/**
 * The closest candidate to `value` by edit distance, or null when no
 * candidate is within `maxDistance` (default 3). Comparison is
 * case-insensitive; the candidate is returned in its canonical form.
 */
export function closestMatch(
  value: string,
  candidates: readonly string[],
  maxDistance = 3,
): string | null {
  const needle = value.trim().toUpperCase();
  let best: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const distance = editDistance(needle, candidate.toUpperCase());
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  return best !== null && bestDistance <= maxDistance ? best : null;
}
