/**
 * Click-to-Edit (spec 2.1, §7.1.9): source-span model and the
 * span-replacement logic shared by the compiler, its tests, and the
 * JavaScript edit runtime emitted into edit-mode pages.
 *
 * An edit page embeds the original `.kelik` source plus a span map:
 * one entry per editable text element, pointing at the string
 * literal in the source that produced the element's text. Editing
 * text in the browser replaces that literal (with proper Kelik
 * escaping) and shifts the spans after it, so the downloaded
 * `.kelik` file is always a valid, recompilable program. Editing is
 * text-only: blocks cannot be added, removed, or reordered.
 */
import { type ProgramNode } from "./ast.js";
import type { SourceSpan } from "./diagnostics.js";
/** One editable text element's pointer into the original source. */
export interface EditSpan {
    /** Box id: index in document (reading) order; `#edit=<id>` opens it. */
    id: number;
    /** Element kind: "H1" | "H2" | "H3" | "P" | "TEXT" | "ITEM" | "CODE" | "CELL" | "LINK" | "BUTTON". */
    kind: string;
    /** Offset of the string literal's opening quote in the source. */
    start: number;
    /** Offset just past the string literal's closing quote. */
    end: number;
    /** 1-based line/column of the opening quote. */
    line: number;
    column: number;
    /** 1-based line/column just past the closing quote. */
    endLine: number;
    endColumn: number;
    /** The element's current text (the literal's unescaped value). */
    text: string;
}
/** True when the page enables edit mode with `HEAD EDIT TRUE`. */
export declare function pageEditEnabled(ast: ProgramNode | null): boolean;
/**
 * Character offsets of the start of each 1-based line, matching the
 * lexer's position model: a leading BOM is skipped (line 1 starts
 * after it), and `\n`, `\r\n`, and lone `\r` each end a line.
 */
export declare function lineStartOffsets(source: string): number[];
/** Convert a line/column SourceSpan to start/end character offsets. */
export declare function spanOffsets(source: string, span: SourceSpan): {
    start: number;
    end: number;
};
/** Build an EditSpan from a string literal's SourceSpan. */
export declare function makeEditSpan(id: number, kind: string, source: string, literalSpan: SourceSpan, text: string): EditSpan;
/**
 * Escape text for inclusion inside a quoted Kelik string. Mirrors
 * the lexer's three escapes (`\"`, `\\`, `\n`); CR/CRLF from text
 * editors normalise to `\n` first.
 */
export declare function escapeKelikString(text: string): string;
/** The full quoted Kelik string literal for `text`. */
export declare function kelikLiteral(text: string): string;
/**
 * Unescape a Kelik string literal (including its quotes) back to
 * its text value, matching the lexer: `\"`, `\\`, `\n` are escapes;
 * any other `\x` is the literal character `x` (KL1003 behaviour).
 */
export declare function unescapeKelikLiteral(literal: string): string;
export interface SpanEditResult {
    /** The source with the span's literal replaced. */
    source: string;
    /** Length change of the replaced literal (new minus old). */
    delta: number;
    /** Offset just past the new literal. */
    newEnd: number;
}
/**
 * Replace the string literal at `span` in `source` with a literal
 * for `newText`. This is the exact operation the emitted edit
 * runtime performs in the browser (see EDIT_JS_HELPERS).
 */
export declare function applySpanEdit(source: string, span: Pick<EditSpan, "start" | "end">, newText: string): SpanEditResult;
/**
 * Shift spans after an edit: spans starting after the edited span
 * move by `delta`; the edited span's own `end`/`text` update.
 * Returns new span objects (inputs are not mutated). Line/column
 * fields are left as compiled — the runtime only needs offsets,
 * and a recompile regenerates exact positions.
 */
export declare function shiftSpansAfterEdit(spans: readonly EditSpan[], editedId: number, newText: string, result: SpanEditResult): EditSpan[];
/**
 * One secret-shaped string found in source that an edit page would
 * embed verbatim. Carries only the kind and position — the matched
 * value is never copied into a diagnostic, log or report.
 */
export interface EmbeddedSecretFinding {
    /** Human-readable kind, e.g. "a Stripe-style secret key". */
    kind: string;
    /** Character offset of the match in the source. */
    index: number;
    /** Match length in characters (PEM blocks span the whole block). */
    length: number;
    /** 1-based line/column of the match start. */
    line: number;
    column: number;
}
/**
 * Secret-shaped strings anywhere in `source` — comments included.
 *
 * Why this exists: KL3166 scans SHOP prop values and KL3030 scans
 * AST string values, but neither sees comments. A normal compile
 * drops comments, so a key in a comment stays private; an edit
 * page (`--edit` / `HEAD EDIT TRUE`) embeds the WHOLE source
 * verbatim, comment included, publishing that key to every
 * visitor. The compiler therefore refuses edit mode when this
 * scan finds anything (KL3030), and codegen redacts as a second
 * line of defence for direct generate calls.
 */
export declare function embeddedSecretFindings(source: string): EmbeddedSecretFinding[];
/**
 * `source` with every secret-shaped string replaced by same-length
 * `*`s (newlines preserved), so edit spans keep pointing at the
 * right literals. Defence in depth for the embedded copy only —
 * the compiler refuses edit mode outright when findings exist, so
 * a redacted page should never be the one a user ships.
 */
export declare function redactEmbeddedSecrets(source: string): string;
/**
 * The JavaScript twins of escapeKelikString/applySpanEdit, emitted
 * verbatim into edit-mode pages. Keeping the runtime helpers in
 * this module (and asserting their presence in tests) keeps the
 * browser behaviour and the tested TS behaviour from drifting.
 */
export declare const EDIT_JS_HELPERS = "function kEsc(s){return String(s).replace(/\\r\\n?/g,'\\n').replace(/\\\\/g,'\\\\\\\\').replace(/\"/g,'\\\\\"').replace(/\\n/g,'\\\\n')}\nfunction kApply(src,sp,txt){var lit='\"'+kEsc(txt)+'\"';return [src.slice(0,sp.start)+lit+src.slice(sp.end),lit.length-(sp.end-sp.start),sp.start+lit.length]}";
