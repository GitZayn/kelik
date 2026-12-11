/**
 * Kelik formatter (spec 3.10): deterministic canonical formatting.
 *
 * `kelik fmt` rewrites a .kelik file into canonical form:
 *
 *   - 4-space indentation per nesting level (PAGE and LAYOUT are
 *     transparent: their direct children sit at column 0, matching
 *     every file in examples/),
 *   - one space between tokens on a line, keywords in UPPERCASE,
 *   - named END lines (`END HEAD`, `END SECTION`, …; plugin blocks
 *     keep the bare `END` the parser expects for them),
 *   - property lines reordered into the canonical order of their
 *     block (the grammar-table order — see canonicalPropOrder),
 *   - blank lines collapsed to at most one, no trailing whitespace,
 *     exactly one trailing newline, LF line endings.
 *
 * Comments are preserved: a comment line directly above a property
 * line moves with that property when properties are reordered, and
 * trailing `//` comments stay on their line. SCRIPT block contents
 * are re-indented but otherwise untouched. Block order, string
 * contents, and blank-line placement (beyond collapsing runs) are
 * never changed: the formatter canonicalises presentation, not
 * structure.
 *
 * Idempotence is contractual: fmt(fmt(x)) === fmt(x). The printer
 * (printer.ts) remains the AST → source renderer for generated
 * code; the formatter works line-by-line over the author's source
 * so comments and layout survive. Structure (nesting depth, END
 * labels, property groups) comes from the parsed AST when the file
 * parses cleanly; for files with parse errors a tolerant line
 * scanner (scanBlocks, shared with the LSP server) supplies the
 * structure on a best-effort basis.
 */
import type { Diagnostic } from "./diagnostics.js";
export interface FormatOptions {
    /** Spaces per nesting level (default 4, the canonical Kelik indent). */
    indentSize?: number;
}
export interface FormatResult {
    /** The formatted source. */
    output: string;
    /** True when the output differs from the input. */
    changed: boolean;
    /** Parse diagnostics of the input (formatting never fails on them). */
    diagnostics: Diagnostic[];
}
export interface LineToken {
    text: string;
    isString: boolean;
    /** 0-based character offset of the token start within the line. */
    start: number;
    /** 0-based character offset just past the token end. */
    end: number;
}
export interface ScannedLineText {
    /** Code tokens on the line (empty for blank/comment lines). */
    tokens: LineToken[];
    /** Trailing or whole-line comment (`//…`), when present. */
    comment: string | null;
    /** True when the line holds characters outside the Kelik lexicon. */
    weird: boolean;
    /** Leading-whitespace width of the original line. */
    originalIndent: number;
}
/**
 * Split one physical line into code tokens and an optional comment.
 * String literals are kept verbatim (escapes included); `//` inside
 * a string is not a comment. Lines with characters the lexer would
 * reject (KL1002) are flagged `weird` and preserved as-is.
 */
export declare function scanLineText(raw: string): ScannedLineText;
export interface ScannedLine {
    /** 1-based line number. */
    line: number;
    kind: "blank" | "comment" | "code";
    /** First code word, uppercased (null for blank/comment lines). */
    firstWord: string | null;
    /** Canonical nesting depth of this line. */
    depth: number;
    /** Enclosing block names, outermost first (PAGE/LAYOUT included). */
    blockStack: string[];
    /** True when this line is an END line. */
    isEnd: boolean;
    /** Block name this line opens, when it opens one. */
    opensBlock: string | null;
    text: ScannedLineText;
}
/**
 * Scan source line by line, tracking block nesting tolerantly.
 * Never throws and never requires the file to parse: block openers
 * are recognised from the grammar tables, with the next line's
 * shape (and, as a last resort, its original indentation) breaking
 * ties for commands that have both inline and block forms. The
 * formatter uses this for files with parse errors; the LSP server
 * uses it for hover/completion context while code is being typed.
 */
export declare function scanBlocks(source: string): ScannedLine[];
/**
 * The canonical property order of a block: the order its properties
 * are declared in the grammar tables (grammar.ts). HEAD uses
 * HEAD_PROPS order, BUSINESS uses BUSINESS_PROPS, FORM uses
 * FORM_PROPS followed by STYLE_PROPS (its instance style props),
 * style contexts (STYLE, element rules, CLASS blocks and variants,
 * container instance props, heading block props) use STYLE_PROPS,
 * and every other prop block uses its command's prop table.
 * Properties absent from the table keep their relative order after
 * the known ones. Blocks whose props have no table (plugins, USE
 * values, COMPONENT PROP declarations) are not reordered.
 */
export declare function canonicalPropOrder(kind: string): string[] | null;
/**
 * Format Kelik source into canonical form. Never throws: files
 * with parse errors are formatted best-effort (structure from the
 * tolerant scanner, property order from whatever AST was recovered)
 * and the parse diagnostics are returned alongside.
 */
export declare function formatSource(source: string, options?: FormatOptions): FormatResult;
export interface FormatCheckResult {
    formatted: boolean;
    /** Human summary of what formatting would change ("" when formatted). */
    summary: string;
}
/**
 * The `kelik fmt --check` verdict: whether the source is already in
 * canonical form, plus a compact summary of the first differences.
 */
export declare function checkFormatted(source: string, options?: FormatOptions): FormatCheckResult;
