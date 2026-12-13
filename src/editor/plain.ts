/**
 * Kelik Client Editor — plain-language diagnostics (spec 3.11).
 *
 * Compiler diagnostics are precise but technical. The client panel
 * shows one friendly sentence per problem plus, when the compiler
 * offers a structured fix, a one-tap "Fix it for me" button that
 * applies the fix edits to the source and recompiles.
 */

import type { Diagnostic, TextEdit } from "../diagnostics.js";
import { lineStartOffsets } from "../edit.js";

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

/** Client-friendly phrasings for the codes a content edit can trigger. */
const PLAIN: Record<string, string> = {
  KL3093: "One of the colours is not a real colour. Pick a colour with the colour picker.",
  KL3094: "A link points to a page that does not exist on this site.",
  KL3095: "A link points to a page that may not exist on this site.",
  KL3026: "A size or spacing value is written in a way the site cannot use.",
  KL3040: "A colour name is used that the site does not know.",
  KL3041: "The contact form is not connected yet, so enquiries cannot be delivered. Ask your web designer to connect it.",
  KL3052: "Some buttons are a little small for comfortable tapping on phones. One tap on “Fix it for me” makes them bigger.",
  KL3053: "The page structure needs a small fix from your web designer.",
  KL3032: "A list on this site is not connected to its storage yet. Ask your web designer to connect it (kelik db create).",
  KL3077: "One of the list fields is set up incorrectly. Ask your web designer to check it.",
  KL3078: "One of the list fields is set up incorrectly. Ask your web designer to check it.",
  KL3079: "One of the list fields is set up incorrectly. Ask your web designer to check it.",
  KL3080: "A list on this site has no field types yet, so values cannot be checked automatically.",
  KL3081: "A value in a list does not match its field type (for example, text where a number belongs).",
  KL3082: "A list row is missing a value that is required.",
  KL3083: "A list row uses a field that does not exist.",
  KL3085: "The page is heavier than its size budget allows. Smaller images usually fix this.",
  KL3089: "The contact form's destination is not set up safely. Ask your web designer to check it.",
  KL3090: "The contact form's destination is not set up safely. Ask your web designer to check it.",
  KL3091: "The contact form's destination is not set up safely. Ask your web designer to check it.",
  KL3092: "The contact form's destination is not set up safely. Ask your web designer to check it.",
  KL2001: "Something on this page is written in a way the site cannot read. Your last edit may have caused it — undo it or ask your web designer.",
  KL2002: "Something on this page is written in a way the site cannot read. Your last edit may have caused it — undo it or ask your web designer.",
  KL2005: "Something on this page is written in a way the site cannot read. Your last edit may have caused it — undo it or ask your web designer.",
};

export function plainDiagnostic(d: Diagnostic, file?: string): PlainDiagnostic {
  const plain =
    PLAIN[d.code] ??
    (d.severity === "error"
      ? "Something needs fixing before this can go live. The details below explain it for your web designer."
      : "A small improvement is available for this page.");
  return {
    code: d.code,
    severity: d.severity === "error" ? "error" : "warning",
    plain,
    technical: d.message,
    ...(file ? { file } : {}),
    ...(d.fix ? { fixLabel: d.fix.description, fixEdits: d.fix.edits } : {}),
  };
}

export function plainDiagnostics(diagnostics: Diagnostic[], file?: string): PlainDiagnostic[] {
  const seen = new Set<string>();
  const out: PlainDiagnostic[] = [];
  for (const d of diagnostics) {
    if (d.severity !== "error" && d.severity !== "warning") continue;
    // One entry per distinct problem: repeated identical warnings
    // (e.g. the same tap-target note on every nav link) collapse
    // into a single card the client can act on.
    const key = `${d.code}|${d.message}|${file ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(plainDiagnostic(d, file));
  }
  return out;
}

/**
 * Apply structured fix edits (line/column spans) to a source string.
 * Edits are applied from the end of the file backwards so earlier
 * offsets stay valid.
 */
export function applyFixEdits(source: string, edits: TextEdit[]): string {
  const starts = lineStartOffsets(source);
  const offset = (line: number, column: number): number => {
    const lineStart = starts[Math.min(Math.max(line - 1, 0), starts.length - 1)] ?? 0;
    return lineStart + Math.max(0, column - 1);
  };
  const sorted = [...edits].sort((a, b) => offset(b.line, b.column) - offset(a.line, a.column));
  let out = source;
  for (const edit of sorted) {
    const start = offset(edit.line, edit.column);
    const end = offset(edit.endLine, edit.endColumn);
    out = out.slice(0, start) + edit.newText + out.slice(end);
  }
  return out;
}

/** Unique plain reasons for refusal messages — never repeat the
 * same sentence (Zain saw it three times: the same generic plain
 * text for every page/code). Each distinct problem appears once,
 * with its file and the technical detail that makes it specific
 * (which link, which page) instead of an unreadable repeat. */
export function dedupePlainReasons(problems: PlainDiagnostic[], limit = 3): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of problems) {
    if (p.severity !== "error") continue;
    if (seen.has(p.plain)) continue;
    seen.add(p.plain);
    const detail = p.technical && p.technical !== p.plain ? p.technical : "";
    const where = p.file ? `${p.file}: ` : "";
    out.push(detail ? `${p.plain} (${where}${detail})` : `${p.plain}${p.file ? ` (${p.file})` : ""}`);
    if (out.length >= limit) break;
  }
  return out;
}
