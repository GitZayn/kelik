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
import { error, spanAt, warning } from "./diagnostics.js";
import { KEYWORDS } from "./tokens.js";
function isLetterCode(code) {
    return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}
function isDigitCode(code) {
    return code >= 48 && code <= 57;
}
export function tokenize(source) {
    const tokens = [];
    const diagnostics = [];
    const length = source.length;
    let i = 0;
    let line = 1;
    let lineStart = 0;
    // Skip a leading UTF-8 BOM; columns count from the first real character.
    if (source.charCodeAt(0) === 0xfeff) {
        i = 1;
        lineStart = 1;
    }
    const column = () => i - lineStart + 1;
    const pushNewline = (rawLength) => {
        tokens.push({
            kind: "Newline",
            value: "\n",
            span: spanAt(line, column(), rawLength),
        });
        i += rawLength;
        line += 1;
        lineStart = i;
    };
    const scanString = () => {
        const startColumn = column();
        i += 1; // opening quote
        let value = "";
        let terminated = false;
        while (i < length) {
            const ch = source.charAt(i);
            if (ch === '"') {
                i += 1;
                terminated = true;
                break;
            }
            if (ch === "\n" || ch === "\r") {
                break; // strings cannot span lines; the newline is lexed next
            }
            if (ch === "\\") {
                const next = source.charAt(i + 1);
                if (next === "" || next === "\n" || next === "\r") {
                    value += "\\";
                    i += 1;
                    break; // backslash at end of line: string is unterminated
                }
                if (next === '"') {
                    value += '"';
                }
                else if (next === "\\") {
                    value += "\\";
                }
                else if (next === "n") {
                    value += "\n";
                }
                else {
                    diagnostics.push(warning("KL1003", `Invalid escape sequence "\\${next}": treated as "${next}"`, spanAt(line, column(), 2)));
                    value += next;
                }
                i += 2;
                continue;
            }
            value += ch;
            i += 1;
        }
        const span = {
            line,
            column: startColumn,
            endLine: line,
            endColumn: column(),
        };
        if (!terminated) {
            diagnostics.push(error("KL1001", "Unterminated string: missing closing quote", span));
        }
        tokens.push({ kind: "String", value, span });
    };
    const scanWord = () => {
        const startColumn = column();
        const start = i;
        while (i < length) {
            const code = source.charCodeAt(i);
            if (!isLetterCode(code) && !isDigitCode(code))
                break;
            i += 1;
        }
        // Namespaced plugin commands: `plugin:NAME` lexes as ONE
        // Identifier token. The pattern is
        // [A-Za-z][A-Za-z0-9]*(:[A-Za-z][A-Za-z0-9]*)? — a colon only
        // joins the word when a letter follows it; a lone ':' stays an
        // unexpected character (KL1002) in the main loop.
        if (source.charAt(i) === ":" &&
            i + 1 < length &&
            isLetterCode(source.charCodeAt(i + 1))) {
            i += 1; // the colon
            while (i < length) {
                const code = source.charCodeAt(i);
                if (!isLetterCode(code) && !isDigitCode(code))
                    break;
                i += 1;
            }
            const text = source.slice(start, i);
            tokens.push({
                kind: "Identifier",
                value: text,
                span: spanAt(line, startColumn, text.length),
            });
            return;
        }
        const text = source.slice(start, i);
        const upper = text.toUpperCase();
        const span = spanAt(line, startColumn, text.length);
        if (upper === "TRUE" || upper === "FALSE") {
            tokens.push({ kind: "Boolean", value: upper, span });
        }
        else if (KEYWORDS.has(upper)) {
            tokens.push({ kind: "Keyword", value: upper, span });
        }
        else {
            tokens.push({ kind: "Identifier", value: text, span });
        }
    };
    const scanDigitRun = () => {
        const startColumn = column();
        const start = i;
        while (i < length) {
            const code = source.charCodeAt(i);
            if (!isLetterCode(code) && !isDigitCode(code))
                break;
            i += 1;
        }
        const text = source.slice(start, i);
        diagnostics.push(error("KL1002", `Unexpected "${text}": numbers must be written as quoted strings, e.g. "16px"`, spanAt(line, startColumn, text.length)));
    };
    while (i < length) {
        const ch = source.charAt(i);
        const code = source.charCodeAt(i);
        if (ch === " " || ch === "\t") {
            i += 1;
        }
        else if (ch === "\n") {
            pushNewline(1);
        }
        else if (ch === "\r") {
            pushNewline(source.charAt(i + 1) === "\n" ? 2 : 1);
        }
        else if (ch === "/" && source.charAt(i + 1) === "/") {
            // Line comment: strip up to (not including) the line end.
            while (i < length && source.charAt(i) !== "\n" && source.charAt(i) !== "\r") {
                i += 1;
            }
        }
        else if (ch === '"') {
            scanString();
        }
        else if (isLetterCode(code)) {
            scanWord();
        }
        else if (isDigitCode(code)) {
            scanDigitRun();
        }
        else {
            diagnostics.push(error("KL1002", `Unexpected character "${ch}"`, spanAt(line, column(), 1)));
            i += 1;
        }
    }
    // Terminate a final line that has no trailing newline in the source.
    const last = tokens[tokens.length - 1];
    if (last !== undefined && last.kind !== "Newline") {
        tokens.push({
            kind: "Newline",
            value: "\n",
            span: { line, column: column(), endLine: line, endColumn: column() },
        });
    }
    tokens.push({
        kind: "EOF",
        value: "",
        span: { line, column: column(), endLine: line, endColumn: column() },
    });
    return { tokens, diagnostics };
}
//# sourceMappingURL=lexer.js.map