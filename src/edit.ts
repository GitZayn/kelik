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

import { getProp, type ProgramNode } from "./ast.js";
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
export function pageEditEnabled(ast: ProgramNode | null): boolean {
  const prop = ast?.page?.head ? getProp(ast.page.head.props, "EDIT") : undefined;
  return prop?.value === true;
}

/**
 * Character offsets of the start of each 1-based line, matching the
 * lexer's position model: a leading BOM is skipped (line 1 starts
 * after it), and `\n`, `\r\n`, and lone `\r` each end a line.
 */
export function lineStartOffsets(source: string): number[] {
  const starts: number[] = [source.charCodeAt(0) === 0xfeff ? 1 : 0];
  for (let i = starts[0] as number; i < source.length; i += 1) {
    const ch = source.charAt(i);
    if (ch === "\r") {
      if (source.charAt(i + 1) === "\n") i += 1;
      starts.push(i + 1);
    } else if (ch === "\n") {
      starts.push(i + 1);
    }
  }
  return starts;
}

/** Convert a line/column SourceSpan to start/end character offsets. */
export function spanOffsets(
  source: string,
  span: SourceSpan,
): { start: number; end: number } {
  const starts = lineStartOffsets(source);
  const at = (line: number, column: number): number => {
    const lineStart = starts[Math.min(Math.max(line - 1, 0), starts.length - 1)] ?? 0;
    return lineStart + Math.max(0, column - 1);
  };
  return { start: at(span.line, span.column), end: at(span.endLine, span.endColumn) };
}

/** Build an EditSpan from a string literal's SourceSpan. */
export function makeEditSpan(
  id: number,
  kind: string,
  source: string,
  literalSpan: SourceSpan,
  text: string,
): EditSpan {
  const { start, end } = spanOffsets(source, literalSpan);
  return {
    id,
    kind,
    start,
    end,
    line: literalSpan.line,
    column: literalSpan.column,
    endLine: literalSpan.endLine,
    endColumn: literalSpan.endColumn,
    text,
  };
}

/**
 * Escape text for inclusion inside a quoted Kelik string. Mirrors
 * the lexer's three escapes (`\"`, `\\`, `\n`); CR/CRLF from text
 * editors normalise to `\n` first.
 */
export function escapeKelikString(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n");
}

/** The full quoted Kelik string literal for `text`. */
export function kelikLiteral(text: string): string {
  return `"${escapeKelikString(text)}"`;
}

/**
 * Unescape a Kelik string literal (including its quotes) back to
 * its text value, matching the lexer: `\"`, `\\`, `\n` are escapes;
 * any other `\x` is the literal character `x` (KL1003 behaviour).
 */
export function unescapeKelikLiteral(literal: string): string {
  const inner =
    literal.length >= 2 && literal.startsWith('"') && literal.endsWith('"')
      ? literal.slice(1, -1)
      : literal;
  let out = "";
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner.charAt(i);
    if (ch === "\\" && i + 1 < inner.length) {
      const next = inner.charAt(i + 1);
      out += next === "n" ? "\n" : next;
      i += 1;
    } else {
      out += ch;
    }
  }
  return out;
}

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
export function applySpanEdit(
  source: string,
  span: Pick<EditSpan, "start" | "end">,
  newText: string,
): SpanEditResult {
  const literal = kelikLiteral(newText);
  const next = source.slice(0, span.start) + literal + source.slice(span.end);
  return {
    source: next,
    delta: literal.length - (span.end - span.start),
    newEnd: span.start + literal.length,
  };
}

/**
 * Shift spans after an edit: spans starting after the edited span
 * move by `delta`; the edited span's own `end`/`text` update.
 * Returns new span objects (inputs are not mutated). Line/column
 * fields are left as compiled — the runtime only needs offsets,
 * and a recompile regenerates exact positions.
 */
export function shiftSpansAfterEdit(
  spans: readonly EditSpan[],
  editedId: number,
  newText: string,
  result: SpanEditResult,
): EditSpan[] {
  const edited = spans.find((s) => s.id === editedId);
  if (!edited) return spans.map((s) => ({ ...s }));
  return spans.map((s) => {
    if (s.id === editedId) return { ...s, end: result.newEnd, text: newText };
    if (s.start > edited.start) {
      return { ...s, start: s.start + result.delta, end: s.end + result.delta };
    }
    return { ...s };
  });
}

/* ------------------------------------------------------------------ */
/* Embedded-source secret scan                                         */
/* ------------------------------------------------------------------ */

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

const EMBEDDED_SECRET_PATTERNS: { re: RegExp; kind: string }[] = [
  { re: /\b(?:sk_live|sk_test|rk_live|rk_test|whsec)_[A-Za-z0-9]{8,}\b/g, kind: "a Stripe-style secret key (sk_live/sk_test/rk_/whsec_)" },
  { re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, kind: "a GitHub token" },
  { re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, kind: "a GitHub token" },
  { re: /\bsb_secret_[A-Za-z0-9_-]{10,}\b/g, kind: "a Supabase secret key" },
  { re: /\bAKIA[0-9A-Z]{16}\b/g, kind: "an AWS access key id" },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, kind: "a Slack token" },
  { re: /\bAIza[0-9A-Za-z_-]{20,}\b/g, kind: "a Google API key" },
];

const PEM_BLOCK_RE =
  /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----|$)/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;

/** True when a JWT's payload claims the Supabase service_role. */
function isServiceRoleJwt(token: string): boolean {
  try {
    const payload = token.split(".")[1] as string;
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="))
        .split("")
        .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`)
        .join(""),
    );
    return (JSON.parse(json) as { role?: unknown }).role === "service_role";
  } catch {
    return false;
  }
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
export function embeddedSecretFindings(source: string): EmbeddedSecretFinding[] {
  const starts = lineStartOffsets(source);
  const at = (index: number): { line: number; column: number } => {
    let line = 1;
    for (let i = 0; i < starts.length; i += 1) {
      if ((starts[i] as number) <= index) line = i + 1;
      else break;
    }
    return { line, column: index - (starts[line - 1] as number) + 1 };
  };
  const findings: EmbeddedSecretFinding[] = [];
  const push = (kind: string, index: number, length: number): void => {
    findings.push({ kind, index, length, ...at(index) });
  };
  for (const { re, kind } of EMBEDDED_SECRET_PATTERNS) {
    for (const m of source.matchAll(re)) push(kind, m.index, m[0].length);
  }
  for (const m of source.matchAll(PEM_BLOCK_RE)) push("a private key", m.index, m[0].length);
  for (const m of source.matchAll(JWT_RE)) {
    if (isServiceRoleJwt(m[0])) push("a Supabase service-role key", m.index, m[0].length);
  }
  return findings.sort((a, b) => a.index - b.index);
}

/**
 * `source` with every secret-shaped string replaced by same-length
 * `*`s (newlines preserved), so edit spans keep pointing at the
 * right literals. Defence in depth for the embedded copy only —
 * the compiler refuses edit mode outright when findings exist, so
 * a redacted page should never be the one a user ships.
 */
export function redactEmbeddedSecrets(source: string): string {
  const findings = embeddedSecretFindings(source);
  if (findings.length === 0) return source;
  const chars = source.split("");
  for (const f of findings) {
    for (let i = f.index; i < f.index + f.length && i < chars.length; i += 1) {
      if (chars[i] !== "\n" && chars[i] !== "\r") chars[i] = "*";
    }
  }
  return chars.join("");
}

/**
 * The JavaScript twins of escapeKelikString/applySpanEdit, emitted
 * verbatim into edit-mode pages. Keeping the runtime helpers in
 * this module (and asserting their presence in tests) keeps the
 * browser behaviour and the tested TS behaviour from drifting.
 */
export const EDIT_JS_HELPERS = `function kEsc(s){return String(s).replace(/\\r\\n?/g,'\\n').replace(/\\\\/g,'\\\\\\\\').replace(/"/g,'\\\\"').replace(/\\n/g,'\\\\n')}
function kApply(src,sp,txt){var lit='"'+kEsc(txt)+'"';return [src.slice(0,sp.start)+lit+src.slice(sp.end),lit.length-(sp.end-sp.start),sp.start+lit.length]}`;
