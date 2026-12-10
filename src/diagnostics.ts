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

export function spanAt(line: number, column: number, length = 1): SourceSpan {
  return { line, column, endLine: line, endColumn: column + length };
}

export function error(code: string, message: string, span: SourceSpan): Diagnostic {
  return { severity: "error", code, message, span };
}

export function warning(code: string, message: string, span: SourceSpan): Diagnostic {
  return { severity: "warning", code, message, span };
}

export function hasErrors(diagnostics: Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === "error");
}

/**
 * Render diagnostics in the classic compiler format:
 *
 *   input.kelik:4:5: error KL2001: Expected a string after H1, found end of line
 *       H1
 *          ^
 */
export function formatDiagnostics(
  diagnostics: Diagnostic[],
  source: string,
  fileName = "<input>",
): string {
  const lines = source.split(/\r?\n/);
  const out: string[] = [];
  for (const d of diagnostics) {
    const diagFile = d.span.file ?? fileName;
    out.push(
      `${diagFile}:${d.span.line}:${d.span.column}: ${d.severity} ${d.code}: ${d.message}`,
    );
    // Spans from INCLUDE partials / LAYOUT files point into another
    // source text; the excerpt below would show the wrong line.
    const text = diagFile === fileName ? lines[d.span.line - 1] : undefined;
    if (text !== undefined) {
      out.push(`    ${text}`);
      const caretLen = Math.max(1, Math.min(d.span.endColumn - d.span.column, text.length - d.span.column + 1));
      out.push(`    ${" ".repeat(Math.max(0, d.span.column - 1))}${"^".repeat(Math.max(1, caretLen))}`);
    }
  }
  return out.join("\n");
}
