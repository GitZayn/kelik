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
import { type Diagnostic } from "./diagnostics.js";
/** Most removed (or added) lines shown per diff before eliding. */
export declare const MAX_DIFF_LINES = 6;
/** Lines longer than this are truncated in diff output. */
export declare const MAX_DIFF_LINE_LENGTH = 100;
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
/**
 * Compute the line diff between `source` and `source` with the
 * diagnostic's fix applied. Returns null when the diagnostic has no
 * fix, when the fix changes nothing (invalid edits), or when the
 * diagnostic points into another file (INCLUDE partial / LAYOUT —
 * the excerpt would show the wrong source).
 */
export declare function fixDiff(source: string, diagnostic: Diagnostic, fileName?: string): FixDiff | null;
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
export declare function renderFixDiff(source: string, diagnostic: Diagnostic, indent?: string, fileName?: string): string | null;
/**
 * formatDiagnostics plus a "yours → fixed" block under every
 * diagnostic that carries a fix. This is what the CLI prints for
 * check/compile; the plain formatDiagnostics stays unchanged for
 * callers that render kelik.json diagnostics or embed the output.
 */
export declare function formatDiagnosticsWithDiffs(diagnostics: Diagnostic[], source: string, fileName?: string): string;
