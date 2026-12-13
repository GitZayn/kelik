/**
 * Kelik Client Editor — plain-language diagnostics (spec 3.11).
 *
 * Compiler diagnostics are precise but technical. The client panel
 * shows one friendly sentence per problem plus, when the compiler
 * offers a structured fix, a one-tap "Fix it for me" button that
 * applies the fix edits to the source and recompiles.
 */
import type { Diagnostic, TextEdit } from "../diagnostics.js";
export interface PlainDiagnostic {
    code: string;
    severity: "error" | "warning";
    /** One client-friendly sentence. */
    plain: string;
    /** The compiler's technical message (shown under "Details"). */
    technical: string;
    /** Page file the diagnostic belongs to, when known. */
    file?: string;
    /** Fix button label, when a structured fix exists. */
    fixLabel?: string;
    /** The structured fix edits, applied verbatim by the server. */
    fixEdits?: TextEdit[];
}
export declare function plainDiagnostic(d: Diagnostic, file?: string): PlainDiagnostic;
export declare function plainDiagnostics(diagnostics: Diagnostic[], file?: string): PlainDiagnostic[];
/**
 * Apply structured fix edits (line/column spans) to a source string.
 * Edits are applied from the end of the file backwards so earlier
 * offsets stay valid.
 */
export declare function applyFixEdits(source: string, edits: TextEdit[]): string;
/** Unique plain reasons for refusal messages — never repeat the
 * same sentence (Zain saw it three times: the same generic plain
 * text for every page/code). Each distinct problem appears once,
 * with its file and the technical detail that makes it specific
 * (which link, which page) instead of an unreadable repeat. */
export declare function dedupePlainReasons(problems: PlainDiagnostic[], limit?: number): string[];
