/**
 * Diagnostics shared by every compiler phase.
 * All phases report problems as Diagnostic values instead of throwing,
 * so the CLI (and later the editor) can render them uniformly.
 */
export interface SourceSpan {
    /** 1-based line of the first character. */
    line: number;
    /** 1-based column of the first character. */
    column: number;
    /** 1-based line of the last character (inclusive). */
    endLine: number;
    /** 1-based column just past the last character. */
    endColumn: number;
    /**
     * Source file this span points into (spec 3.5): set on nodes that
     * came from an INCLUDE partial or a LAYOUT file, so diagnostics
     * name the right file. Absent for the main source file.
     */
    file?: string;
}
export type DiagnosticSeverity = "error" | "warning";
/** A machine-applicable text edit (1-based line/column, end exclusive). */
export interface TextEdit {
    line: number;
    column: number;
    endLine: number;
    endColumn: number;
    newText: string;
}
/** A structured fix an agent can apply automatically, then recompile. */
export interface FixSuggestion {
    description: string;
    edits: TextEdit[];
}
export interface Diagnostic {
    severity: DiagnosticSeverity;
    /** Stable machine-readable code, e.g. "KL2002". */
    code: string;
    message: string;
    span: SourceSpan;
    /** Optional structured fix (agent improvement loop). */
    fix?: FixSuggestion;
    /**
     * Locale the message was localised into (spec 2.2, §13.1).
     * Absent for the default English locale, so English output is
     * unchanged from spec 2.1.
     */
    lang?: string;
    /**
     * True when `lang` has no translation for this code and the
     * English message was kept (spec 2.2). Present only with `lang`.
     */
    fallback?: boolean;
}
export declare function spanAt(line: number, column: number, length?: number): SourceSpan;
export declare function error(code: string, message: string, span: SourceSpan): Diagnostic;
export declare function warning(code: string, message: string, span: SourceSpan): Diagnostic;
export declare function hasErrors(diagnostics: Diagnostic[]): boolean;
/**
 * Render diagnostics in the classic compiler format:
 *
 *   input.kelik:4:5: error KL2001: Expected a string after H1, found end of line
 *       H1
 *          ^
 */
export declare function formatDiagnostics(diagnostics: Diagnostic[], source: string, fileName?: string): string;
