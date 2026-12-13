/**
 * Kelik Studio — source block scanner (shared, browser-safe).
 *
 * The site-tools screens (patterns, synced blocks, menus, widget
 * areas, global styles) edit Kelik source as text: they need to
 * find one block (a COMPONENT declaration, a NAV, a widget area)
 * and replace exactly that span, leaving every other line of the
 * owner's source byte-for-byte intact. This module is that
 * scanner: it walks lines, counts block openers against END
 * lines, and reports line ranges. It never rewrites anything by
 * itself — callers validate the result through the compiler /
 * build gate before anything is saved.
 */

/** Quote a value as a Kelik string literal. */
export function quoteKelik(value: string): string {
  return `"${value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")}"`;
}

/** Indent every non-empty line of a fragment by `pad`. */
export function indentFragment(fragment: string, pad: string): string {
  return fragment
    .replace(/\s+$/, "")
    .split("\n")
    .map((line) => (line.trim() === "" ? line : pad + line))
    .join("\n");
}

/** Remove the common leading indentation from a fragment. */
export function dedentFragment(fragment: string): string {
  const lines = fragment.replace(/\s+$/, "").split("\n");
  const indents = lines
    .filter((l) => l.trim() !== "")
    .map((l) => (/^ */.exec(l)?.[0].length ?? 0));
  const min = indents.length > 0 ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(min)).join("\n").trim();
}

/**
 * Keywords that open a block closed by END when they stand alone
 * on a line (containers, landmarks, prop blocks in block form).
 */
const BARE_OPENERS = new Set([
  "PAGE", "LAYOUT", "HEAD", "STYLE", "STYLES", "BODY", "SCRIPT",
  "HEADER", "NAV", "MAIN", "SECTION", "FOOTER", "DIV", "LIST",
  "TABLE", "SIDEBAR", "ROW", "COLUMNS", "CAROUSEL", "CALLBAR",
  "FORM", "LINK", "BUTTON", "IMAGE", "VIDEO", "INPUT", "SLIDE",
  "ACCORDION", "TABS", "SHOP", "DATA", "ACCOUNT", "BUSINESS",
  "H1", "H2", "H3", "HOVER", "ACTIVE", "FOCUS", "MOBILE", "TABLET",
  "PAGES", "SLOT",
]);

/**
 * Keywords that open a block when followed by a quoted name/title
 * (COMPONENT "Name", USE "Name", CLASS "card", ITEM "Question?",
 * TAB "Label", FONT "Inter", …). ITEM/TAB only open inside
 * ACCORDION/TABS; a LIST ITEM "text" is a leaf — callers scanning
 * fragments that contain lists must not rely on ITEM depth, so
 * ITEM is only counted when the scanner is already inside an
 * ACCORDION (tracked via the opener stack).
 */
const NAMED_OPENERS = new Set([
  "COMPONENT", "USE", "CLASS", "TAB", "FONT", "ACTION", "FUNCTION",
  "PRODUCT", "DISCOUNT", "VARIATION", "FIELD", "OPTION",
]);

export interface BlockRange {
  /** 0-based first line (the opener). */
  start: number;
  /** 0-based last line (the matching END), inclusive. */
  end: number;
  /** Opener keyword, upper-case. */
  keyword: string;
  /** Quoted name after the keyword, when present. */
  name: string | null;
  /** Leading whitespace of the opener line. */
  indent: string;
}

const OPENER_RE = /^(\s*)([A-Z][A-Z0-9]*)\b(?:\s+"((?:[^"\\]|\\.)*)")?\s*(?:\/\/.*)?$/;
const END_RE = /^\s*END(?:\s+[A-Z][A-Z0-9]*)?\s*(?:\/\/.*)?$/;

function openerOf(line: string, stack: string[]): { keyword: string; name: string | null; indent: string } | null {
  const m = OPENER_RE.exec(line);
  if (!m) return null;
  const keyword = m[2] as string;
  const name = m[3] ?? null;
  if (keyword === "ITEM") {
    // Accordion item (block) vs list item (leaf).
    return stack.includes("ACCORDION") ? { keyword, name, indent: m[1] as string } : null;
  }
  if (name === null && BARE_OPENERS.has(keyword)) {
    // PAGES / SLOT are leaves despite standing alone.
    if (keyword === "PAGES" || keyword === "SLOT") return null;
    return { keyword, name, indent: m[1] as string };
  }
  if (name !== null && NAMED_OPENERS.has(keyword)) {
    return { keyword, name, indent: m[1] as string };
  }
  // PAGE "Title" / LAYOUT "name" / FORM "Title" open with a name too.
  if (name !== null && (keyword === "PAGE" || keyword === "LAYOUT" || keyword === "FORM" || keyword === "SHOP" || keyword === "DATA")) {
    return { keyword, name, indent: m[1] as string };
  }
  return null;
}

/**
 * Find the matching END line for the block opening at `start`
 * (0-based). Returns -1 when the block never closes.
 */
export function blockEndLine(lines: string[], start: number): number {
  const stack: string[] = [];
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i] as string;
    if (END_RE.test(line)) {
      stack.pop();
      if (stack.length === 0) return i;
      continue;
    }
    const opener = openerOf(line, stack);
    if (opener) stack.push(opener.keyword);
  }
  return -1;
}

/**
 * List every block whose opener matches `keyword` (and `name`
 * when given), at any depth, in source order. Nested matches
 * inside a returned block are also returned.
 */
export function findBlocks(source: string, keyword: string, name?: string): BlockRange[] {
  const lines = source.split("\n");
  const out: BlockRange[] = [];
  const stack: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] as string;
    if (END_RE.test(line)) {
      stack.pop();
      continue;
    }
    const opener = openerOf(line, stack);
    if (!opener) continue;
    if (opener.keyword === keyword && (name === undefined || opener.name === name)) {
      const end = blockEndLine(lines, i);
      if (end !== -1) out.push({ start: i, end, keyword, name: opener.name, indent: opener.indent });
    }
    stack.push(opener.keyword);
  }
  return out;
}

/** The source text of a block range, dedented to column 0. */
export function blockText(source: string, range: BlockRange): string {
  const lines = source.split("\n").slice(range.start, range.end + 1);
  return dedentFragment(lines.join("\n"));
}

/** Replace a block range with new text (already indented). */
export function replaceBlock(source: string, range: BlockRange, replacement: string): string {
  const lines = source.split("\n");
  lines.splice(range.start, range.end - range.start + 1, ...replacement.replace(/\s+$/, "").split("\n"));
  return lines.join("\n");
}

/** Remove a block range (and one following blank line, if any). */
export function removeBlock(source: string, range: BlockRange): string {
  const lines = source.split("\n");
  let count = range.end - range.start + 1;
  if ((lines[range.end + 1] ?? "").trim() === "") count += 1;
  lines.splice(range.start, count);
  return lines.join("\n");
}

/**
 * Find a generated block by its marker ID prop: the block whose
 * second line (first prop line) is `ID "<marker>"`. Returns the
 * range or null. Menus and widget areas stamp this marker so a
 * later save replaces exactly the block Studio generated, never
 * a hand-written lookalike.
 */
export function findMarkedBlock(source: string, marker: string): BlockRange | null {
  const lines = source.split("\n");
  const idLine = new RegExp(`^\\s*ID\\s+"${marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*$`);
  for (let i = 1; i < lines.length; i += 1) {
    if (!idLine.test(lines[i] as string)) continue;
    // Walk up to the opener: the nearest previous non-empty line
    // that opens a block and whose range covers this ID line.
    for (let j = i - 1; j >= Math.max(0, i - 3); j -= 1) {
      if ((lines[j] as string).trim() === "") continue;
      const opener = openerOf(lines[j] as string, []);
      if (!opener) break;
      const end = blockEndLine(lines, j);
      if (end >= i) return { start: j, end, keyword: opener.keyword, name: opener.name, indent: opener.indent };
      break;
    }
  }
  return null;
}

/** True when the source contains a line matching `re`. */
export function hasLine(source: string, re: RegExp): boolean {
  return source.split("\n").some((l) => re.test(l));
}
