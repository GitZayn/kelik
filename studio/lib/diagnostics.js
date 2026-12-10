/**
 * Diagnostics shared by every compiler phase.
 * All phases report problems as Diagnostic values instead of throwing,
 * so the CLI (and later the editor) can render them uniformly.
 */
export function spanAt(line, column, length = 1) {
    return { line, column, endLine: line, endColumn: column + length };
}
export function error(code, message, span) {
    return { severity: "error", code, message, span };
}
export function warning(code, message, span) {
    return { severity: "warning", code, message, span };
}
export function hasErrors(diagnostics) {
    return diagnostics.some((d) => d.severity === "error");
}
/**
 * Render diagnostics in the classic compiler format:
 *
 *   input.kelik:4:5: error KL2001: Expected a string after H1, found end of line
 *       H1
 *          ^
 */
export function formatDiagnostics(diagnostics, source, fileName = "<input>") {
    const lines = source.split(/\r?\n/);
    const out = [];
    for (const d of diagnostics) {
        const diagFile = d.span.file ?? fileName;
        out.push(`${diagFile}:${d.span.line}:${d.span.column}: ${d.severity} ${d.code}: ${d.message}`);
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
//# sourceMappingURL=diagnostics.js.map