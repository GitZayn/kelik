/**
 * "Yours → fixed" visual diffs for fixable diagnostics (spec 3.10).
 *
 * A diagnostic with a machine-applicable fix (see fixes.ts) can be
 * shown as the offending lines next to the corrected lines, so a
 * human (or an agent reading CLI / MCP output) sees exactly what the
 * fix does without applying it. This module is the shared helper:
 * the CLI's human diagnostics (formatDiagnosticsWithDiffs) and the
 * explain report (ExplainDiagnostic.diff, surfaced by MCP
 * kelik_explain) both render through it.
 *
 * The diff is deliberately compact: common leading/trailing lines
 * between the original and the fixed source are trimmed, at most
 * MAX_DIFF_LINES removed/added lines are shown, and long lines are
 * truncated. Fixes are local by construction, so a prefix/suffix
 * line diff is exact for every fix the compiler emits.
 */

import { formatDiagnostics, type Diagnostic } from "./diagnostics.js";
import { applyFix } from "./fixes.js";

/** Most removed (or added) lines shown per diff before eliding. */
export const MAX_DIFF_LINES = 6;
/** Lines longer than this are truncated in diff output. */
export const MAX_DIFF_LINE_LENGTH = 100;

export interface FixDiffLine {
  /** 1-based line number in the text the line comes from. */
  line: number;
  text: string;
}

export interface FixDiff {
  /** The fix's plain-language description. */
  description: string;
  /** Lines the fix removes or replaces (from the original source). */
  yours: FixDiffLine[];
  /** Lines the fix produces (from the fixed source). */
  fixed: FixDiffLine[];
  /** Removed lines hidden by the MAX_DIFF_LINES cap. */
  yoursElided: number;
  /** Added lines hidden by the MAX_DIFF_LINES cap. */
  fixedElided: number;
}

function splitLines(source: string): string[] {
  return source.split(/\r\n|\r|\n/);
}

function truncate(text: string): string {
  return text.length <= MAX_DIFF_LINE_LENGTH
    ? text
    : `${text.slice(0, MAX_DIFF_LINE_LENGTH - 1)}…`;
}

/**
 * Compute the line diff between `source` and `source` with the
 * diagnostic's fix applied. Returns null when the diagnostic has no
 * fix, when the fix changes nothing (invalid edits), or when the
 * diagnostic points into another file (INCLUDE partial / LAYOUT —
 * the excerpt would show the wrong source).
 */
export function fixDiff(
  source: string,
  diagnostic: Diagnostic,
  fileName?: string,
): FixDiff | null {
  if (diagnostic.fix === undefined) return null;
  if (
    diagnostic.span.file !== undefined &&
    fileName !== undefined &&
    diagnostic.span.file !== fileName
  ) {
    return null;
  }
  const fixedSource = applyFix(source, diagnostic);
  if (fixedSource === source) return null;

  const before = splitLines(source);
  const after = splitLines(fixedSource);

  // Trim the common prefix and suffix; what remains is the change.
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) {
    start += 1;
  }
  let beforeEnd = before.length;
  let afterEnd = after.length;
  while (
    beforeEnd > start &&
    afterEnd > start &&
    before[beforeEnd - 1] === after[afterEnd - 1]
  ) {
    beforeEnd -= 1;
    afterEnd -= 1;
  }

  const yoursAll = before.slice(start, beforeEnd);
  const fixedAll = after.slice(start, afterEnd);
  return {
    description: diagnostic.fix.description,
    yours: yoursAll
      .slice(0, MAX_DIFF_LINES)
      .map((text, i) => ({ line: start + i + 1, text: truncate(text) })),
    fixed: fixedAll
      .slice(0, MAX_DIFF_LINES)
      .map((text, i) => ({ line: start + i + 1, text: truncate(text) })),
    yoursElided: Math.max(0, yoursAll.length - MAX_DIFF_LINES),
    fixedElided: Math.max(0, fixedAll.length - MAX_DIFF_LINES),
  };
}

/**
 * Render a fix diff as compact text:
 *
 *     yours → fixed (Change TARGET to "canvas"):
 *       -     TARGET "canvs"
 *       +     TARGET "canvas"
 *
 * `indent` prefixes every line (the CLI indents under the caret
 * excerpt; explain indents under the diagnostic bullet). Returns
 * null when there is nothing to show (see fixDiff).
 */
export function renderFixDiff(
  source: string,
  diagnostic: Diagnostic,
  indent = "    ",
  fileName?: string,
): string | null {
  const diff = fixDiff(source, diagnostic, fileName);
  if (diff === null) return null;
  const out: string[] = [`${indent}yours → fixed (${diff.description}):`];
  for (const line of diff.yours) out.push(`${indent}  - ${line.text}`);
  if (diff.yoursElided > 0) out.push(`${indent}  - … (${diff.yoursElided} more line${diff.yoursElided === 1 ? "" : "s"})`);
  for (const line of diff.fixed) out.push(`${indent}  + ${line.text}`);
  if (diff.fixedElided > 0) out.push(`${indent}  + … (${diff.fixedElided} more line${diff.fixedElided === 1 ? "" : "s"})`);
  return out.join("\n");
}

/**
 * formatDiagnostics plus a "yours → fixed" block under every
 * diagnostic that carries a fix. This is what the CLI prints for
 * check/compile; the plain formatDiagnostics stays unchanged for
 * callers that render kelik.json diagnostics or embed the output.
 */
export function formatDiagnosticsWithDiffs(
  diagnostics: Diagnostic[],
  source: string,
  fileName = "<input>",
): string {
  const out: string[] = [];
  for (const diagnostic of diagnostics) {
    out.push(formatDiagnostics([diagnostic], source, fileName));
    // A span into another file (INCLUDE partial / LAYOUT) has no
    // excerpt in this source; its fix edits that other file too.
    if ((diagnostic.span.file ?? fileName) !== fileName) continue;
    const rendered = renderFixDiff(source, diagnostic, "    ", fileName);
    if (rendered !== null) out.push(rendered);
  }
  return out.join("\n");
}
