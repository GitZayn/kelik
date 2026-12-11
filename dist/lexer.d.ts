/**
 * Kelik lexer: source text → token stream.
 *
 * Kelik is line-oriented, so the lexer preserves line structure instead of
 * discarding it: every line end produces exactly one `Newline` token, blank
 * lines produce a lone `Newline`, and `//` comments are stripped. The parser
 * consumes one logical line at a time from this stream.
 *
 * Guarantees:
 * - Never throws. Lexical problems are reported as diagnostics and scanning
 *   continues, so one bad character does not hide later errors.
 * - The token stream always ends with a single `EOF` token.
 * - If the source does not end with a newline, a synthetic zero-width
 *   `Newline` is emitted before `EOF`, so the final line is terminated the
 *   same way as every other line and the parser needs no EOF special case.
 * - Positions are 1-based (line, column). A tab counts as one column.
 *   `\n`, `\r\n`, and a lone `\r` all count as one line end. A leading
 *   UTF-8 BOM is skipped.
 *
 * Diagnostics (see docs/SPEC.md §9):
 * - KL1001 (error): unterminated string. A `String` token with the content
 *   gathered so far is still emitted so parsing can continue.
 * - KL1002 (error): unexpected character. The character (or a digit-led run
 *   such as `16px`, which must be written as a quoted string) is skipped.
 * - KL1003 (warning): invalid escape sequence in a string. The escaped
 *   character is treated literally.
 */
import type { Diagnostic } from "./diagnostics.js";
import type { Token } from "./tokens.js";
export interface LexResult {
    tokens: Token[];
    diagnostics: Diagnostic[];
}
export declare function tokenize(source: string): LexResult;
