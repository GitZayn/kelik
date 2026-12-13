/**
 * Kelik Studio — font library model (shared, browser-safe).
 *
 * A curated catalog the Studio font picker renders: system fonts
 * (no download, no FONT declaration), Google fonts (opt-in FONT
 * declaration; the visitor's browser fetches from Google), and
 * self-hosted templates (FONT declaration pointing at a font file
 * the owner ships with the site). Applying a font writes ordinary
 * Kelik source — a FONT block plus STYLE FONT — so the Builder,
 * proofs and rollback already understand the result. Nothing is
 * fetched at compile time; this module only edits source text.
 */

import { parse, parseLayoutFile } from "../parser.js";
import { escapeKelikString } from "../edit.js";
import type { FontNode, Prop, StyleNode } from "../ast.js";
import { quoteKelik } from "./source-blocks.js";

export type FontCategory = "sans" | "serif" | "display" | "mono" | "handwriting";
export type FontSourceKind = "system" | "google" | "self-hosted";

export type FontSource =
  | { kind: "system" }
  | { kind: "google" }
  | { kind: "self-hosted"; path: string };

export interface FontLibraryEntry {
  family: string;
  category: FontCategory;
  /** Weights offered, e.g. [400, 700]. */
  weights: number[];
  source: FontSource;
  /** CSS font-family stack written to STYLE FONT. */
  stack: string;
  /** Plain-language note for the picker (download cost, file needed…). */
  note?: string;
}

const GOOGLE_NOTE = "Loads from Google Fonts — one external request per page.";
const SELF_HOSTED_NOTE = "Self-hosted: the font file must ship with the site at this path.";

function entry(
  family: string,
  category: FontCategory,
  weights: number[],
  source: FontSource,
  stack: string,
  note?: string,
): FontLibraryEntry {
  return {
    family, category, weights, source, stack,
    ...(note !== undefined ? { note }
      : source.kind === "google" ? { note: GOOGLE_NOTE }
      : source.kind === "self-hosted" ? { note: SELF_HOSTED_NOTE }
      : {}),
  };
}

/** The curated catalog, in picker order (system, then Google, then self-hosted). */
export const FONT_LIBRARY: FontLibraryEntry[] = [
  // System — already on the visitor's device, zero download.
  entry("Arial", "sans", [400, 700], { kind: "system" }, "Arial, Helvetica, sans-serif"),
  entry("Helvetica", "sans", [400, 700], { kind: "system" }, "Helvetica, Arial, sans-serif"),
  entry("Verdana", "sans", [400, 700], { kind: "system" }, "Verdana, Geneva, sans-serif"),
  entry("Trebuchet MS", "sans", [400, 700], { kind: "system" }, "'Trebuchet MS', Verdana, sans-serif"),
  entry("Tahoma", "sans", [400, 700], { kind: "system" }, "Tahoma, Verdana, sans-serif"),
  entry("Segoe UI", "sans", [400, 600, 700], { kind: "system" }, "'Segoe UI', Arial, sans-serif"),
  entry("Georgia", "serif", [400, 700], { kind: "system" }, "Georgia, 'Times New Roman', serif"),
  entry("Times New Roman", "serif", [400, 700], { kind: "system" }, "'Times New Roman', Times, serif"),
  entry("Palatino Linotype", "serif", [400, 700], { kind: "system" }, "'Palatino Linotype', Palatino, Georgia, serif"),
  entry("Courier New", "mono", [400, 700], { kind: "system" }, "'Courier New', Courier, monospace"),
  entry("Consolas", "mono", [400, 700], { kind: "system" }, "Consolas, 'Courier New', monospace"),
  // Google — opt-in download via a FONT declaration.
  entry("Inter", "sans", [400, 500, 600, 700, 800], { kind: "google" }, "Inter, Arial, sans-serif"),
  entry("Poppins", "sans", [400, 500, 600, 700], { kind: "google" }, "Poppins, Arial, sans-serif"),
  entry("Montserrat", "sans", [400, 500, 600, 700, 800], { kind: "google" }, "Montserrat, Arial, sans-serif"),
  entry("Open Sans", "sans", [400, 600, 700], { kind: "google" }, "'Open Sans', Arial, sans-serif"),
  entry("Roboto", "sans", [400, 500, 700], { kind: "google" }, "Roboto, Arial, sans-serif"),
  entry("Lato", "sans", [400, 700, 900], { kind: "google" }, "Lato, Arial, sans-serif"),
  entry("Work Sans", "sans", [400, 500, 600, 700], { kind: "google" }, "'Work Sans', Arial, sans-serif"),
  entry("DM Sans", "sans", [400, 500, 700], { kind: "google" }, "'DM Sans', Arial, sans-serif"),
  entry("Lora", "serif", [400, 500, 600, 700], { kind: "google" }, "Lora, Georgia, serif"),
  entry("Playfair Display", "serif", [400, 500, 600, 700, 800], { kind: "google" }, "'Playfair Display', Georgia, serif"),
  entry("Merriweather", "serif", [400, 700, 900], { kind: "google" }, "Merriweather, Georgia, serif"),
  entry("Source Serif 4", "serif", [400, 600, 700], { kind: "google" }, "'Source Serif 4', Georgia, serif"),
  entry("Bebas Neue", "display", [400], { kind: "google" }, "'Bebas Neue', Arial, sans-serif"),
  entry("Oswald", "display", [400, 500, 600, 700], { kind: "google" }, "Oswald, Arial, sans-serif"),
  entry("JetBrains Mono", "mono", [400, 700], { kind: "google" }, "'JetBrains Mono', Consolas, monospace"),
  entry("IBM Plex Mono", "mono", [400, 600], { kind: "google" }, "'IBM Plex Mono', Consolas, monospace"),
  entry("Caveat", "handwriting", [400, 600, 700], { kind: "google" }, "Caveat, cursive"),
  entry("Dancing Script", "handwriting", [400, 600, 700], { kind: "google" }, "'Dancing Script', cursive"),
  // Self-hosted templates — same families, file shipped with the site.
  entry("Inter", "sans", [400, 700], { kind: "self-hosted", path: "fonts/inter.woff2" }, "Inter, Arial, sans-serif"),
  entry("Lora", "serif", [400, 700], { kind: "self-hosted", path: "fonts/lora.woff2" }, "Lora, Georgia, serif"),
];

export interface FontSearchFilters {
  category?: FontCategory;
  /** Source kind: "system" | "google" | "self-hosted". */
  source?: FontSourceKind;
  /** Only entries offering this weight. */
  weight?: number;
}

/** Search/filter the catalog. Query matches family or category text. */
export function searchFonts(query = "", filters: FontSearchFilters = {}): FontLibraryEntry[] {
  const q = query.trim().toLowerCase();
  return FONT_LIBRARY.filter((font) => {
    if (q !== "" && !font.family.toLowerCase().includes(q) && !font.category.includes(q)) return false;
    if (filters.category !== undefined && font.category !== filters.category) return false;
    if (filters.source !== undefined && font.source.kind !== filters.source) return false;
    if (filters.weight !== undefined && !font.weights.includes(filters.weight)) return false;
    return true;
  });
}

/**
 * Find a catalog entry by family. With no source kind, the first
 * catalog match wins (system before Google before self-hosted),
 * so pass the picker's entry/kind when the distinction matters.
 */
export function findFont(family: string, source?: FontSourceKind): FontLibraryEntry | undefined {
  const wanted = family.trim().toLowerCase();
  return FONT_LIBRARY.find(
    (font) => font.family.toLowerCase() === wanted &&
      (source === undefined || font.source.kind === source),
  );
}

const SAFE_FAMILY = /^[A-Za-z0-9][A-Za-z0-9 .'-]*$/;
const CATEGORIES: FontCategory[] = ["sans", "serif", "display", "mono", "handwriting"];

/** Plain-language validation. Empty array = safe to apply. */
export function validateFontLibraryEntry(font: FontLibraryEntry): string[] {
  const problems: string[] = [];
  if (!font || typeof font !== "object") return ["Font entry is missing."];
  if (typeof font.family !== "string" || font.family.trim() === "" ||
      font.family.length > 60 || !SAFE_FAMILY.test(font.family.trim())) {
    problems.push("Font family must be a plain name like Inter or Playfair Display.");
  }
  if (!CATEGORIES.includes(font.category)) {
    problems.push(`Font category must be one of ${CATEGORIES.join(", ")}.`);
  }
  if (!Array.isArray(font.weights) || font.weights.length === 0 ||
      font.weights.some((w) => !Number.isInteger(w) || w < 100 || w > 900 || w % 100 !== 0) ||
      new Set(font.weights).size !== font.weights.length) {
    problems.push("Font weights must be distinct hundreds from 100 to 900, e.g. [400, 700].");
  }
  const kind = font.source?.kind;
  if (kind !== "system" && kind !== "google" && kind !== "self-hosted") {
    problems.push('Font source must be "system", "google" or "self-hosted".');
  } else if (kind === "self-hosted") {
    const path = (font.source as { path?: unknown }).path;
    if (typeof path !== "string" || path.trim() === "" ||
        !/\.(woff2|woff|ttf|otf)$/i.test(path.trim()) ||
        /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(path.trim()) ||
        /^(javascript|data):/i.test(path.trim()) ||
        path.includes("..") || /["'<>\\]/.test(path)) {
      problems.push("Self-hosted font path must be a site-relative .woff2/.woff/.ttf/.otf file, e.g. fonts/inter.woff2.");
    }
  }
  if (typeof font.stack !== "string" || font.stack.trim() === "" || font.stack.length > 160 ||
      /[{};<>]|url\s*\(|javascript:/i.test(font.stack)) {
    problems.push("Font stack must be a plain CSS font-family list.");
  }
  return problems;
}

/** Build a validated self-hosted entry for a font file the owner ships. */
export function selfHostedFontEntry(
  family: string,
  path: string,
  weights: number[] = [400, 700],
  category: FontCategory = "sans",
): FontLibraryEntry {
  const fallback = category === "serif" ? "Georgia, serif"
    : category === "mono" ? "Consolas, monospace"
    : category === "handwriting" ? "cursive"
    : "Arial, sans-serif";
  const quoted = family.includes(" ") ? `'${family}'` : family;
  const font = entry(family, category, weights, { kind: "self-hosted", path }, `${quoted}, ${fallback}`);
  const problems = validateFontLibraryEntry(font);
  if (problems.length > 0) throw new Error(problems[0]);
  return font;
}

/* ------------------------------------------------------------------ */
/* Custom font uploads                                                 */
/* ------------------------------------------------------------------ */

export const CUSTOM_FONT_MAX_BYTES = 5_000_000;
export type CustomFontFormat = "woff2" | "woff" | "ttf" | "otf";

export interface CustomFontUpload {
  family: string;
  /** Site-relative path the file ships at, e.g. fonts/my-brand-700.woff2 */
  path: string;
  weight: number;
  style: "normal" | "italic";
  format: CustomFontFormat;
  bytes: number;
}

const WEIGHT_WORDS: Record<string, number> = {
  thin: 100, extralight: 200, ultralight: 200, light: 300,
  regular: 400, normal: 400, book: 400, medium: 500,
  semibold: 600, demibold: 600, bold: 700, extrabold: 800,
  ultrabold: 800, black: 900, heavy: 900,
};

function fontFormatFromMagic(bytes: Uint8Array): CustomFontFormat | null {
  if (bytes.length < 4) return null;
  const tag = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!);
  if (tag === "wOF2") return "woff2";
  if (tag === "wOFF") return "woff";
  if (tag === "OTTO") return "otf";
  if (tag === "true" || tag === "typ1") return "ttf";
  if (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0) return "ttf";
  return null;
}

/**
 * Validate an uploaded custom font file by its actual bytes
 * (magic signature must match the extension — a renamed image
 * or script is refused), and derive the family, weight, style
 * and site path it will ship at. Family/weight can be given
 * explicitly; otherwise they are read from the file name, e.g.
 * "MyBrand-BoldItalic.woff2" -> family "My Brand", 700, italic.
 * Throws plain-language errors.
 */
export function inspectFontUpload(
  filename: string,
  bytes: Uint8Array,
  options: { family?: string; weight?: number; style?: "normal" | "italic" } = {},
): CustomFontUpload {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const ext = (/\.([a-z0-9]+)$/i.exec(base)?.[1] ?? "").toLowerCase();
  if (!["woff2", "woff", "ttf", "otf"].includes(ext)) {
    throw new Error("Custom fonts must be .woff2, .woff, .ttf or .otf files.");
  }
  if (bytes.length === 0) throw new Error("That font file is empty.");
  if (bytes.length > CUSTOM_FONT_MAX_BYTES) {
    throw new Error(`That font file is too large (${Math.round(bytes.length / 100000) / 10} MB, max 5 MB) — use a .woff2 version if you have one.`);
  }
  const format = fontFormatFromMagic(bytes);
  if (format === null) {
    throw new Error("That file is not a real font — its contents do not match any font format. Upload the original .woff2/.woff/.ttf/.otf file.");
  }
  if (format !== ext) {
    throw new Error(`That file is really a .${format} font but is named .${ext} — rename it to .${format} and upload again.`);
  }
  const stem = base.slice(0, base.length - ext.length - 1);
  const words = stem
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[-_\s]+/)
    .filter(Boolean);
  let weight = options.weight;
  let style = options.style;
  const familyWords: string[] = [];
  for (const word of words) {
    const lower = word.toLowerCase();
    const joined = lower.replace(/italic$/, "");
    if (lower === "italic" || lower === "oblique") { style = style ?? "italic"; continue; }
    if (lower.endsWith("italic") && WEIGHT_WORDS[joined] !== undefined) {
      weight = weight ?? WEIGHT_WORDS[joined];
      style = style ?? "italic";
      continue;
    }
    if (WEIGHT_WORDS[lower] !== undefined) { weight = weight ?? WEIGHT_WORDS[lower]; continue; }
    if (/^[1-9]00$/.test(lower)) { weight = weight ?? Number(lower); continue; }
    if (lower === "variable" || lower === "vf") continue;
    familyWords.push(word.charAt(0).toUpperCase() + word.slice(1));
  }
  const family = (options.family ?? familyWords.join(" ")).trim();
  if (family === "" || family.length > 60 || !SAFE_FAMILY.test(family)) {
    throw new Error("Give the font a plain family name like My Brand (letters, numbers and spaces).");
  }
  weight = weight ?? 400;
  if (!Number.isInteger(weight) || weight < 100 || weight > 900 || weight % 100 !== 0) {
    throw new Error("Font weight must be a hundred from 100 to 900, e.g. 400 or 700.");
  }
  style = style ?? "normal";
  const slug = family.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const path = `fonts/${slug}-${weight}${style === "italic" ? "-italic" : ""}.${format}`;
  return { family, path, weight, style, format, bytes: bytes.length };
}

/** Library entry for an uploaded custom font (self-hosted). */
export function customFontEntry(upload: CustomFontUpload): FontLibraryEntry {
  return selfHostedFontEntry(upload.family, upload.path, [upload.weight]);
}

export interface ApplyFontOptions {
  /** "body" (default) sets STYLE FONT; "heading" sets H1/H2/H3 rules; "both" does both. */
  target?: "body" | "heading" | "both";
  /** Weights to load (subset of the entry's weights; default all). */
  weights?: number[];
}

interface SpanEdit {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  newText: string;
}

function applySpanEdits(source: string, edits: SpanEdit[]): string {
  const lines = source.split("\n");
  const offset = (line: number, column: number): number => {
    let at = 0;
    for (let i = 0; i < line - 1; i += 1) at += (lines[i]?.length ?? 0) + 1;
    return at + column - 1;
  };
  const sorted = [...edits].sort((a, b) => offset(b.line, b.column) - offset(a.line, a.column));
  let out = source;
  for (const edit of sorted) {
    out = out.slice(0, offset(edit.line, edit.column)) + edit.newText +
      out.slice(offset(edit.endLine, edit.endColumn));
  }
  return out;
}

function setFontProp(
  edits: SpanEdit[],
  props: Prop[],
  stack: string,
  insertLine: number,
  indent: string,
): void {
  const existing = props.find((p) => p.name === "FONT");
  if (existing?.valueSpan) {
    edits.push({
      line: existing.valueSpan.line, column: existing.valueSpan.column,
      endLine: existing.valueSpan.endLine, endColumn: existing.valueSpan.endColumn,
      newText: `"${escapeKelikString(stack)}"`,
    });
  } else if (existing) {
    edits.push({
      line: existing.span.line, column: existing.span.column,
      endLine: existing.span.endLine, endColumn: existing.span.endColumn,
      newText: `FONT "${escapeKelikString(stack)}"`,
    });
  } else {
    edits.push({
      line: insertLine, column: 1, endLine: insertLine, endColumn: 1,
      newText: `${indent}FONT ${quoteKelik(stack)}\n`,
    });
  }
}

/**
 * Apply a library font to one page/layout source: writes the
 * FONT declaration (Google/self-hosted; removed for system
 * fonts) and STYLE FONT (body and/or heading rules), creating
 * the STYLE block when the page has none. Idempotent: applying
 * the same entry twice returns the same source. Throws with a
 * plain-language message on an unknown family or invalid entry.
 */
export function applyFontToSource(
  source: string,
  family: string,
  fontEntry?: FontLibraryEntry,
  options: ApplyFontOptions = {},
): { source: string; notes: string[] } {
  const font = fontEntry ?? findFont(family);
  if (!font) {
    throw new Error(`"${family}" is not in the font library — pick a catalog font or pass its entry.`);
  }
  if (font.family.trim().toLowerCase() !== family.trim().toLowerCase()) {
    throw new Error(`Font entry is for "${font.family}", not "${family}".`);
  }
  const problems = validateFontLibraryEntry(font);
  if (problems.length > 0) throw new Error(problems[0]);
  const weights = [...new Set(options.weights ?? font.weights)].sort((a, b) => a - b);
  if (weights.length === 0 || weights.some((w) => !font.weights.includes(w))) {
    throw new Error(`${font.family} does not offer weight(s) ${weights.join(", ")} (offers ${font.weights.join(", ")}).`);
  }
  const target = options.target ?? "body";
  const notes: string[] = [];
  if (font.source.kind === "google") notes.push(`${font.family} loads from Google Fonts — that adds one external request per page.`);
  if (font.source.kind === "self-hosted") {
    notes.push(`${font.family} is self-hosted from ${font.source.path} — make sure that font file ships with the site.`);
  }

  const page = parse(source).ast?.page ?? null;
  const layout = page ? null : parseLayoutFile(source).layout;
  const style: StyleNode | null = page?.style ?? layout?.style ?? null;
  const fonts: FontNode[] = page?.fonts ?? layout?.fonts ?? [];

  let out = source;
  if (!style) {
    const lines = out.split("\n");
    const headEnd = lines.findIndex((l) => /^\s*END HEAD\s*$/.test(l));
    const opener = lines.findIndex((l) => /^\s*(PAGE|LAYOUT)\b/.test(l));
    const at = headEnd !== -1 ? headEnd + 1 : opener + 1;
    const block = ["STYLE"];
    if (target !== "heading") block.push(`    FONT ${quoteKelik(font.stack)}`);
    if (target !== "body") {
      for (const selector of ["H1", "H2", "H3"]) {
        block.push(`    ${selector}`, `        FONT ${quoteKelik(font.stack)}`, "    END");
      }
    }
    block.push("END STYLE", "");
    lines.splice(at, 0, ...block);
    out = lines.join("\n");
  } else {
    const edits: SpanEdit[] = [];
    const inserts: string[] = [];
    if (target !== "heading") {
      setFontProp(edits, style.props, font.stack, style.span.line + 1, "    ");
    }
    if (target !== "body") {
      for (const selector of ["H1", "H2", "H3"]) {
        const rule = style.rules.find((r) => r.selector.toUpperCase() === selector);
        if (rule) setFontProp(edits, rule.props, font.stack, rule.span.line + 1, "        ");
        else inserts.push(`    ${selector}`, `        FONT ${quoteKelik(font.stack)}`, "    END");
      }
    }
    out = applySpanEdits(out, edits);
    if (inserts.length > 0) {
      // Re-parse: span edits may have shifted lines, and the
      // STYLE block may close with a bare END.
      const reparsed = parse(out).ast?.page?.style ?? parseLayoutFile(out).layout?.style ?? null;
      const lines = out.split("\n");
      const endAt = reparsed ? reparsed.span.endLine - 1
        : lines.findIndex((l) => /^\s*END STYLE\s*$/.test(l));
      if (endAt !== -1 && endAt < lines.length) {
        lines.splice(endAt, 0, ...inserts);
        out = lines.join("\n");
      }
    }
  }

  // FONT declaration: replace the family's block, insert a new
  // one before BODY (or the closing END), or remove it entirely
  // for system fonts (nothing to download).
  const existing = fonts.find((f) => f.family.toLowerCase() === font.family.toLowerCase());
  const declaration = font.source.kind === "system"
    ? null
    : [
        `FONT ${quoteKelik(font.family)}`,
        `    SOURCE ${quoteKelik(
          font.source.kind === "google"
            ? `google:${font.family}:${weights.join(",")}`
            : font.source.path,
        )}`,
        ...(font.source.kind === "self-hosted"
          ? [`    WEIGHT ${quoteKelik(String(weights.includes(400) ? 400 : weights[0]))}`]
          : []),
        "END FONT",
      ].join("\n");
  if (existing) {
    const lines = out.split("\n");
    // The declaration may have shifted if a STYLE block was just
    // inserted above it; re-find it by its header line.
    const headerAt = lines.findIndex(
      (l) => new RegExp(`^FONT\\s+"${font.family.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*$`, "i").test(l),
    );
    if (headerAt !== -1) {
      let endAt = headerAt;
      while (endAt < lines.length && !/^\s*END\b/.test(lines[endAt] as string)) endAt += 1;
      if (declaration === null) {
        // Drop the block plus one following blank line.
        const drop = lines[endAt + 1] === "" ? endAt + 2 : endAt + 1;
        lines.splice(headerAt, drop - headerAt);
      } else {
        lines.splice(headerAt, endAt - headerAt + 1, ...declaration.split("\n"));
      }
      out = lines.join("\n");
    }
  } else if (declaration !== null) {
    const lines = out.split("\n");
    const bodyAt = lines.findIndex((l) => /^\s*BODY\s*$/.test(l));
    const endAt = lines.findIndex((l) => /^\s*END (PAGE|LAYOUT)\s*$/.test(l));
    const at = bodyAt !== -1 ? bodyAt : endAt !== -1 ? endAt : lines.length;
    lines.splice(at, 0, ...declaration.split("\n"), "");
    out = lines.join("\n");
  }
  // Drop FONT declarations nothing references any more (e.g. the
  // previous Google font after switching to a system font), so a
  // switch never leaves a stale external request behind. A block
  // whose family still appears in a STYLE FONT stack stays.
  const reparsedPage = parse(out).ast?.page ?? null;
  const reparsedLayout = reparsedPage ? null : parseLayoutFile(out).layout;
  const finalStyle = reparsedPage?.style ?? reparsedLayout?.style ?? null;
  const finalFonts = reparsedPage?.fonts ?? reparsedLayout?.fonts ?? [];
  const stacks: string[] = [];
  const collectStack = (props: Prop[]): void => {
    const prop = props.find((p) => p.name === "FONT");
    if (prop && typeof prop.value === "string") stacks.push(prop.value.toLowerCase());
  };
  if (finalStyle) {
    collectStack(finalStyle.props);
    for (const rule of finalStyle.rules) collectStack(rule.props);
  }
  for (const declared of finalFonts) {
    if (stacks.some((stack) => stack.includes(declared.family.toLowerCase()))) continue;
    const lines = out.split("\n");
    const headerAt = lines.findIndex(
      (l) => new RegExp(`^FONT\\s+"${declared.family.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*$`, "i").test(l),
    );
    if (headerAt === -1) continue;
    let endAt = headerAt;
    while (endAt < lines.length && !/^\s*END\b/.test(lines[endAt] as string)) endAt += 1;
    const drop = lines[endAt + 1] === "" ? endAt + 2 : endAt + 1;
    lines.splice(headerAt, drop - headerAt);
    out = lines.join("\n");
    notes.push(`Removed the unused ${declared.family} font declaration.`);
  }
  return { source: out, notes };
}
