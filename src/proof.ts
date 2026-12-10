/**
 * Kelik proof records and page-weight budgets (spec 1.2, §7.5/§7.6).
 *
 * Every compiled document embeds a machine-verifiable proof record:
 * the same compact JSON appears in an HTML comment
 * (`<!--kelik-proof:{...}-->`) and in a `<meta name="kelik-proof">`.
 * The proof claims the output's byte size, gzip size, a deterministic
 * build hash, mirror-equivalence hashes (visible text vs semantic
 * mirror text), accessibility checks (image ALT coverage, heading
 * order, WCAG contrast ratios), the external-request count, budget
 * compliance and badge presence. `kelik verify` (src/verify.ts)
 * recomputes every claim from the emitted file itself.
 *
 * Determinism: the proof contains no timestamps or randomness, so
 * the same source always produces byte-identical proof bytes.
 *
 * Build-hash normalisation (normative): take the emitted document,
 * replace the proof JSON payload in BOTH the comment and the meta
 * with the canonical proof JSON in which `bytes` and `gzip` are 0
 * and `build` is 64 zero characters (canonical = JSON with object
 * keys sorted, no insignificant whitespace), then SHA-256 the
 * UTF-8 bytes of the result. Because the volatile fields are
 * zeroed, the hash covers every other byte of the document AND
 * every other proof field: flipping any content byte, or tampering
 * with any proof field, breaks the build-hash claim.
 *
 * Budget units are DECIMAL: 1KB = 1000 bytes, 1MB = 1000KB.
 * The binary units KiB (1024) and MiB (1024KiB) are also accepted.
 */

import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

import { getProp, type ProgramNode } from "./ast.js";
import { COMPILER_VERSION, SPEC_VERSION } from "./grammar.js";
import type { ProofFormsClaim } from "./forms.js";
import type { ProofIntegrationsClaim } from "./integrations.js";

export type { ProofFormsClaim, ProofIntegrationsClaim };

/* ------------------------------------------------------------------ */
/* Basics                                                              */
/* ------------------------------------------------------------------ */

const encoder = new TextEncoder();

/** UTF-8 byte length of a string. */
export function byteLen(text: string): number {
  return encoder.encode(text).length;
}

/** SHA-256 hex digest of a string's UTF-8 bytes. */
export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** gzip byte size of a string's UTF-8 bytes (node zlib). */
export function gzipLen(text: string): number {
  return gzipSync(text).length;
}

/** Canonical JSON: object keys sorted recursively, no whitespace. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

/* ------------------------------------------------------------------ */
/* Budgets                                                             */
/* ------------------------------------------------------------------ */

/**
 * Parse a BUDGET size string to bytes. Accepted forms: a number
 * (integer or decimal) followed by B, KB, MB (decimal: 1000-based)
 * or KiB, MiB (binary: 1024-based); a bare number means bytes.
 * Case-insensitive; surrounding whitespace allowed. Returns null
 * for anything else (including zero and negative sizes).
 */
export function parseBudget(raw: string): number | null {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(B|KB|MB|KIB|MIB)?\s*$/i.exec(raw);
  if (match === null) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = (match[2] ?? "B").toUpperCase();
  const factor =
    unit === "KB" ? 1000 :
    unit === "MB" ? 1000 * 1000 :
    unit === "KIB" ? 1024 :
    unit === "MIB" ? 1024 * 1024 :
    1;
  return Math.round(amount * factor);
}

/** Human byte count for diagnostics, e.g. "12,507 bytes". */
export function formatBytes(bytes: number): string {
  return `${bytes.toLocaleString("en-US")} bytes`;
}

/** Compact size for the badge, e.g. "356 B", "1.9 KB", "12.5 KB". */
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1000 * 1000) return `${(bytes / 1000).toFixed(1)} KB`;
  return `${(bytes / (1000 * 1000)).toFixed(1)} MB`;
}

/** The page's own BUDGET in bytes, or null when absent/invalid. */
export function pageBudgetBytes(ast: ProgramNode): number | null {
  const prop = ast.page?.head ? getProp(ast.page.head.props, "BUDGET") : undefined;
  if (prop === undefined || typeof prop.value !== "string") return null;
  return parseBudget(prop.value);
}

/** True when the page asks for the footer badge (HEAD BADGE TRUE). */
export function pageBadge(ast: ProgramNode): boolean {
  const prop = ast.page?.head ? getProp(ast.page.head.props, "BADGE") : undefined;
  if (prop === undefined) return false;
  if (prop.value === true) return true;
  return typeof prop.value === "string" && prop.value.trim().toUpperCase() === "TRUE";
}

export const BADGE_URL = "https://kelik-theta.vercel.app/commands.html";

/** The badge's visible text for a document of `bytes` bytes. */
export function badgeTextFor(bytes: number): string {
  return `Built with Kelik · ${formatSize(bytes)} · verified`;
}

/* ------------------------------------------------------------------ */
/* Colour parsing and WCAG contrast                                    */
/* ------------------------------------------------------------------ */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** CSS named colours (basic + common extended). */
const NAMED_COLORS: Record<string, string> = {
  black: "#000000", silver: "#c0c0c0", gray: "#808080", grey: "#808080",
  white: "#ffffff", maroon: "#800000", red: "#ff0000", purple: "#800080",
  fuchsia: "#ff00ff", green: "#008000", lime: "#00ff00", olive: "#808000",
  yellow: "#ffff00", navy: "#000080", blue: "#0000ff", teal: "#008080",
  aqua: "#00ffff", orange: "#ffa500", pink: "#ffc0cb", brown: "#a52a2a",
  gold: "#ffd700", coral: "#ff7f50", crimson: "#dc143c", indigo: "#4b0082",
  ivory: "#fffff0", khaki: "#f0e68c", lavender: "#e6e6fa", magenta: "#ff00ff",
  salmon: "#fa8072", skyblue: "#87ceeb", slateblue: "#6a5acd",
  slategray: "#708090", slategrey: "#708090", steelblue: "#4682b4",
  tomato: "#ff6347", turquoise: "#40e0d0", violet: "#ee82ee",
  darkblue: "#00008b", darkgray: "#a9a9a9", darkgrey: "#a9a9a9",
  darkgreen: "#006400", darkred: "#8b0000", lightblue: "#add8e6",
  lightgray: "#d3d3d3", lightgrey: "#d3d3d3", lightgreen: "#90ee90",
  midnightblue: "#191970", royalblue: "#4169e1", seagreen: "#2e8b57",
  forestgreen: "#228b22", hotpink: "#ff69b4", deeppink: "#ff1493",
  mediumblue: "#0000cd", rebeccapurple: "#663399", transparent: "#00000000",
};

function hexToRgba(hex: string): Rgba | null {
  const h = hex.slice(1);
  if (/^[0-9a-f]{3}$/i.test(h)) {
    return {
      r: parseInt(h[0]! + h[0]!, 16),
      g: parseInt(h[1]! + h[1]!, 16),
      b: parseInt(h[2]! + h[2]!, 16),
      a: 1,
    };
  }
  if (/^[0-9a-f]{4}$/i.test(h)) {
    return {
      r: parseInt(h[0]! + h[0]!, 16),
      g: parseInt(h[1]! + h[1]!, 16),
      b: parseInt(h[2]! + h[2]!, 16),
      a: parseInt(h[3]! + h[3]!, 16) / 255,
    };
  }
  if (/^[0-9a-f]{6}$/i.test(h)) {
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: 1,
    };
  }
  if (/^[0-9a-f]{8}$/i.test(h)) {
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: parseInt(h.slice(6, 8), 16) / 255,
    };
  }
  return null;
}

function hslToRgba(hDeg: number, sPct: number, lPct: number, a: number): Rgba {
  const h = ((hDeg % 360) + 360) % 360 / 360;
  const s = Math.min(100, Math.max(0, sPct)) / 100;
  const l = Math.min(100, Math.max(0, lPct)) / 100;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: Math.round(channel(h + 1 / 3) * 255),
    g: Math.round(channel(h) * 255),
    b: Math.round(channel(h - 1 / 3) * 255),
    a,
  };
}

/**
 * Parse a CSS colour: #rgb/#rgba/#rrggbb/#rrggbbaa, rgb()/rgba()
 * (comma or space syntax, percentages allowed), hsl()/hsla(), or a
 * named colour. Returns null when the value is not a plain colour
 * (e.g. a gradient) — contrast is then reported as unknown.
 */
export function parseColor(raw: string | undefined): Rgba | null {
  if (raw === undefined) return null;
  const value = raw.trim().toLowerCase();
  if (value === "") return null;
  if (value.startsWith("#")) return hexToRgba(value);
  const named = NAMED_COLORS[value];
  if (named !== undefined) return hexToRgba(named);
  const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(value);
  if (fn === null) return null;
  const parts = (fn[2] as string).split(/[\s,/]+/).filter((p) => p !== "");
  if (parts.length < 3) return null;
  const alpha = parts.length >= 4 ? Number((parts[3] as string).replace("%", "")) / ((parts[3] as string).endsWith("%") ? 100 : 1) : 1;
  if (!Number.isFinite(alpha)) return null;
  if ((fn[1] as string).startsWith("rgb")) {
    const channel = (p: string): number => {
      const n = Number(p.replace("%", ""));
      return p.endsWith("%") ? Math.round((n / 100) * 255) : Math.round(n);
    };
    const [r, g, b] = [channel(parts[0]!), channel(parts[1]!), channel(parts[2]!)];
    if ([r, g, b].some((n) => !Number.isFinite(n))) return null;
    return { r, g, b, a: Math.min(1, Math.max(0, alpha)) };
  }
  const h = Number((parts[0] as string).replace("deg", ""));
  const s = Number((parts[1] as string).replace("%", ""));
  const l = Number((parts[2] as string).replace("%", ""));
  if ([h, s, l].some((n) => !Number.isFinite(n))) return null;
  return hslToRgba(h, s, l, Math.min(1, Math.max(0, alpha)));
}

/** Normalised "#rrggbb" for a parsed colour (alpha composited away by callers). */
export function colorHex(color: Rgba): string {
  const part = (n: number): string => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0");
  return `#${part(color.r)}${part(color.g)}${part(color.b)}`;
}

function relativeLuminance(color: Rgba): number {
  const linear = (n: number): number => {
    const c = n / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

/** Composite a translucent foreground over an opaque background. */
function compositeOver(fg: Rgba, bg: Rgba): Rgba {
  if (fg.a >= 1) return fg;
  return {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  };
}

/**
 * WCAG 2.x contrast ratio between two CSS colours, rounded to two
 * decimals (black on white = 21). Returns null when either colour
 * cannot be parsed as a plain colour.
 */
export function contrastRatio(fgRaw: string, bgRaw: string): number | null {
  const fgParsed = parseColor(fgRaw);
  const bgParsed = parseColor(bgRaw);
  if (fgParsed === null || bgParsed === null) return null;
  const bg = bgParsed.a < 1 ? compositeOver(bgParsed, { r: 255, g: 255, b: 255, a: 1 }) : bgParsed;
  const fg = compositeOver(fgParsed, bg);
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return Math.round(ratio * 100) / 100;
}

/** One contrast claim: [pair, fgHex, bgHex, ratio|null, ok|null]. */
export type ContrastPair = [string, string, string, number | null, boolean | null];

export function contrastPair(name: string, fgRaw: string, bgRaw: string): ContrastPair {
  const fgParsed = parseColor(fgRaw);
  const bgParsed = parseColor(bgRaw);
  const ratio = contrastRatio(fgRaw, bgRaw);
  const fgHex = fgParsed !== null && bgParsed !== null
    ? colorHex(compositeOver(fgParsed, bgParsed.a < 1 ? compositeOver(bgParsed, { r: 255, g: 255, b: 255, a: 1 }) : bgParsed))
    : fgRaw.trim().toLowerCase();
  const bgHex = bgParsed !== null ? colorHex(bgParsed) : bgRaw.trim().toLowerCase();
  return [name, fgHex, bgHex, ratio, ratio === null ? null : ratio >= 4.5];
}

/** Structural view of the canvas theme (see codegen/canvas.ts). */
export interface CanvasThemeLike {
  bg: string;
  fg: string;
  btnBg: string;
  btnFg: string;
  btnDark: string;
  link: string;
  h1: { c: string };
  codeBg: string;
  codeFg: string;
  hdrBg: string;
  hdrFg: string;
  sbBg: string;
  sbFg: string;
}

export interface ContrastFlags {
  heading: boolean;
  link: boolean;
  button: boolean;
  darkButton: boolean;
  code: boolean;
  headerBand: boolean;
  sidebar: boolean;
}

/** Contrast pairs for the canvas target, from its theme + scene flags. */
export function contrastPairsCanvas(theme: CanvasThemeLike, flags: ContrastFlags): ContrastPair[] {
  const pairs: ContrastPair[] = [contrastPair("text", theme.fg, theme.bg)];
  if (flags.heading) pairs.push(contrastPair("heading", theme.h1.c, theme.bg));
  if (flags.link) pairs.push(contrastPair("link", theme.link, theme.bg));
  if (flags.button) pairs.push(contrastPair("button", theme.btnFg, theme.btnBg));
  if (flags.darkButton) pairs.push(contrastPair("button-dark", "#ffffff", theme.btnDark));
  if (flags.code) pairs.push(contrastPair("code", theme.codeFg, theme.codeBg));
  if (flags.headerBand) pairs.push(contrastPair("header", theme.hdrFg, theme.hdrBg));
  if (flags.sidebar) pairs.push(contrastPair("sidebar", theme.sbFg, theme.sbBg));
  return pairs;
}

/** Parse a stylesheet into selector -> property -> value (top level only). */
export function parseCss(css: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open === -1) break;
    const selector = css.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === "{") depth += 1;
      else if (css[j] === "}") depth -= 1;
      j += 1;
    }
    const body = css.slice(open + 1, j - 1);
    if (selector !== "" && !selector.startsWith("@")) {
      const decls = new Map<string, string>();
      for (const decl of body.split(";")) {
        const colon = decl.indexOf(":");
        if (colon === -1) continue;
        decls.set(decl.slice(0, colon).trim().toLowerCase(), decl.slice(colon + 1).trim());
      }
      for (const sel of selector.split(",")) {
        const key = sel.trim();
        const existing = rules.get(key);
        if (existing) for (const [k, v] of decls) existing.set(k, v);
        else rules.set(key, new Map(decls));
      }
    }
    i = j;
  }
  return rules;
}

/**
 * Contrast pairs for the HTML target, computed from the emitted CSS
 * plus which elements the body actually contains. Missing colours
 * fall back to browser defaults (black text on white, #0000ee
 * links, #efefef button background) — the same defaults `kelik
 * verify` uses when recomputing from the file.
 */
export function contrastPairsHtml(css: string, bodyHtml: string): ContrastPair[] {
  const rules = parseCss(css);
  const get = (selector: string, prop: string): string | undefined => rules.get(selector)?.get(prop);
  const bodyBg = get("body", "background") ?? get("body", "background-color") ?? "#ffffff";
  const bodyFg = get("body", "color") ?? "#000000";

  const pairs: ContrastPair[] = [contrastPair("text", bodyFg, bodyBg)];
  if (/<h[123][\s>]/.test(bodyHtml)) {
    pairs.push(contrastPair("heading", get("h1", "color") ?? bodyFg, bodyBg));
  }
  if (/<a[\s>]/.test(bodyHtml)) {
    pairs.push(contrastPair("link", get("a", "color") ?? get("nav a", "color") ?? "#0000ee", bodyBg));
  }
  if (/<button[\s>]/.test(bodyHtml)) {
    pairs.push(contrastPair("button", get("button", "color") ?? "#000000", get("button", "background") ?? "#efefef"));
    if (/class="[^"]*\bdark\b/.test(bodyHtml)) {
      pairs.push(contrastPair("button-dark", get("button.dark", "color") ?? "#ffffff", get("button.dark", "background") ?? "#282A35"));
    }
  }
  if (/<pre[\s>]/.test(bodyHtml)) {
    pairs.push(contrastPair("code", get("pre", "color") ?? bodyFg, get("pre", "background") ?? "#ffffff"));
  }
  const headerBg = get("header", "background");
  if (headerBg !== undefined && /<header[\s>]/.test(bodyHtml)) {
    pairs.push(contrastPair("header", get("header", "color") ?? bodyFg, headerBg));
  }
  if (/<aside[\s>]/.test(bodyHtml)) {
    pairs.push(contrastPair("sidebar", get("aside", "color") ?? bodyFg, get("aside", "background") ?? "#E7E9EB"));
  }
  return pairs;
}

/* ------------------------------------------------------------------ */
/* Visible-text extraction and normalisation                           */
/* ------------------------------------------------------------------ */

export function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

/**
 * Text tokens of an HTML fragment in document order: text nodes
 * plus `<img alt>` values (the text alternative of an image).
 * Script and style contents are skipped.
 */
const INLINE_TAGS: ReadonlySet<string> = new Set([
  "abbr", "b", "bdi", "bdo", "cite", "code", "data", "dfn", "em",
  "i", "kbd", "mark", "q", "s", "samp", "small",
  "strong", "sub", "sup", "time", "u", "var", "wbr",
]);

/**
 * Text blocks: inside one, an <a> is part of the block's single
 * scene text token (a rich paragraph carries its link text inline),
 * so the anchor joins instead of splitting. Outside a text block
 * (nav, footer link rows) each <a> is its own token, matching the
 * per-link scene tokens.
 */
const TEXT_BLOCK_TAGS: ReadonlySet<string> = new Set([
  "p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "td", "th",
  "blockquote", "figcaption", "summary", "dt", "dd", "caption",
]);

export function extractTokens(fragment: string): string[] {
  const tokens: string[] = [];
  const pattern = /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>|[^<]+/gi;
  const hiddenStack: string[] = [];
  // Inline markup (accent spans, emphasis) does not split a text
  // token: scene tokens are whole strings, so body text must join
  // across inline tags and split only at block boundaries.
  let pending = "";
  let fragDepth = 0;
  const textBlockStack: string[] = [];
  const flush = (): void => {
    if (pending !== "") tokens.push(decodeEntities(pending));
    pending = "";
  };
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(fragment)) !== null) {
    const piece = match[0];
    if (piece.startsWith("<")) {
      const tagMatch = /^<\s*(\/)?\s*([a-zA-Z][\w:-]*)/.exec(piece);
      const tag = tagMatch?.[2]?.toLowerCase() ?? "";
      const closing = tagMatch?.[1] === "/";
      const selfClosing =
        /\/\s*>$/.test(piece) ||
        ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"].includes(tag);
      if (hiddenStack.length > 0) {
        if (closing) {
          const index = hiddenStack.lastIndexOf(tag);
          if (index >= 0) hiddenStack.length = index;
        } else if (!selfClosing && tag !== "") {
          hiddenStack.push(tag);
        }
        continue;
      }
      if (!closing && !selfClosing && /\baria-hidden\s*=\s*(?:"true"|'true'|true\b)/i.test(piece)) {
        hiddenStack.push(tag);
        continue;
      }
      if (/^<img[\s>]/i.test(piece)) {
        flush();
        const alt = /\balt="([^"]*)"/i.exec(piece);
        if (alt !== null) tokens.push(decodeEntities(alt[1] as string));
        continue;
      }
      // Fragment spans — heading accents (marked font-size:inherit)
      // and CODE highlight spans (class tk-*) — are pieces of one
      // text node and join on open and close; every other tag —
      // including TEXT-element spans, which are whole text nodes —
      // splits.
      if (tag === "span" && !closing && (piece.includes("font-size:inherit") || /class="tk-/.test(piece))) {
        fragDepth++;
        continue;
      }
      if (tag === "span" && closing && fragDepth > 0) {
        fragDepth--;
        continue;
      }
      if (tag === "br") {
        // A line break inside a text block is part of the block's
        // single scene token (a heading drawn over three lines is
        // still one heading string); outside a block it separates.
        if (textBlockStack.length > 0) pending += " ";
        else flush();
        continue;
      }
      if (TEXT_BLOCK_TAGS.has(tag)) {
        flush();
        if (!closing && !selfClosing) textBlockStack.push(tag);
        else if (closing) {
          const index = textBlockStack.lastIndexOf(tag);
          if (index >= 0) textBlockStack.length = index;
        }
        continue;
      }
      if (tag === "a" && textBlockStack.length > 0) continue;
      // A <br> is a line break inside one text node (rich headings
      // break lines at accent boundaries): join with a space so
      // the token matches the scene's whole-string token.
      if (tag === "br") {
        pending += " ";
        continue;
      }
      if (!INLINE_TAGS.has(tag)) flush();
      continue;
    }
    if (hiddenStack.length > 0) continue;
    pending += piece;
  }
  flush();
  return tokens;
}

/**
 * Normalise text tokens for mirror-equivalence hashing: decorative
 * curly quotes are removed, a leading em/en-dash attribution marker
 * is stripped, whitespace runs collapse to one space, empty tokens
 * drop out, and the rest join with newlines. The same normalisation
 * is applied to both sides, so it reconciles purely decorative
 * framing (e.g. a plugin's curly-quoted testimonial) without ever
 * hiding a content difference.
 */
export function normaliseTokens(tokens: readonly string[]): string {
  return tokens
    .map((token) =>
      token
        .replace(/[“”‘’]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^[—–-]\s+/, ""),
    )
    .filter((token) => token !== "")
    .join("\n");
}

/** SHA-256 of the normalised token stream. */
export function hashTokens(tokens: readonly string[]): string {
  return sha256(normaliseTokens(tokens));
}

/** Heading levels (1-3) of an HTML fragment, in document order. */
export function extractHeadings(fragment: string): number[] {
  const levels: number[] = [];
  for (const match of fragment.matchAll(/<h([123])[\s>]/gi)) {
    levels.push(Number(match[1]));
  }
  return levels;
}

/** Sane heading order: first heading is H1 and levels never skip. */
export function headingsOk(levels: readonly number[]): boolean {
  if (levels.length === 0) return true;
  if (levels[0] !== 1) return false;
  for (let i = 1; i < levels.length; i += 1) {
    if ((levels[i] as number) > (levels[i - 1] as number) + 1) return false;
  }
  return true;
}

/** [image count, images carrying an alt attribute, all covered]. */
export function extractAlt(fragment: string): [number, number, boolean] {
  let images = 0;
  let withAlt = 0;
  for (const match of fragment.matchAll(/<img\b[^>]*>/gi)) {
    images += 1;
    if (/\balt="/i.test(match[0])) withAlt += 1;
  }
  return [images, withAlt, images === withAlt];
}

/** src URLs of resource-loading elements (img, video) in a fragment. */
export function extractResourceUrls(fragment: string): string[] {
  const urls: string[] = [];
  for (const match of fragment.matchAll(/<(?:img|video)\b[^>]*\bsrc="([^"]*)"/gi)) {
    urls.push(decodeEntities(match[1] as string));
  }
  return urls;
}

/**
 * External-request count: the number of DISTINCT absolute http(s)
 * URLs in resource-loading positions (img/video src) — the requests
 * a browser makes to other origins when the page loads. Anchor
 * hrefs are navigation, not requests, and never count; relative
 * resources are same-origin and do not count as external. Kelik
 * output makes zero external requests by construction unless the
 * author references an external image or video.
 */
export function externalRequestCount(urls: readonly string[]): number {
  return new Set(urls.filter((url) => /^https?:\/\//i.test(url.trim()))).size;
}

/* ------------------------------------------------------------------ */
/* The proof record                                                    */
/* ------------------------------------------------------------------ */

export interface ProofRecord {
  /** Proof format version. */
  v: 1;
  /** Compiler version that emitted the document. */
  kelik: string;
  /** Language spec version. */
  spec: string;
  target: "canvas" | "html";
  /** UTF-8 byte size of the whole document. */
  bytes: number;
  /** gzip byte size of the whole document. */
  gzip: number;
  /** Deterministic build hash (see normalisation note above). */
  build: string;
  /** SHA-256 of normalised visible text. */
  visible: string;
  /** SHA-256 of normalised mirror text. */
  mirror: string;
  /** visible === mirror. */
  mirrorOk: boolean;
  /** External requests on load (see externalRequestCount). */
  requests: number;
  /** [limitBytes, withinBudget] or null when no budget applies. */
  budget: [number, boolean] | null;
  /** Whether the footer badge is rendered. */
  badge: boolean;
  /**
   * Convergence padding (a run of "0"s), present only when the
   * size/gzip fixed point needed it. Covered by the build hash
   * like every other field; verifiers ignore its content.
   */
  pad?: string;
  a11y: {
    /** [images, imagesWithAlt, ok] */
    alt: [number, number, boolean];
    /** [headingLevels, ok] */
    headings: [number[], boolean];
    contrast: ContrastPair[];
  };
  /**
   * Kelik Data claims (spec 3.3), present only when the page
   * declares DATA tables: per table, the repository, the SHA-256
   * of its canonical schema, the PRIVATE-field count and the
   * submit mode. `kelik verify` recomputes the schema hash from
   * the embedded config and checks the encryption markers.
   * Dynamic records are never part of the proof.
   */
  data?: ProofDataClaim;
  /**
   * Form delivery claims (spec 3.5), present when the page has a
   * FORM: endpoint hosts, how many forms can actually send, and
   * the honeypot field name. `kelik verify` checks the document
   * carries the endpoints, the honeypot and the POST runtime.
   */
  forms?: ProofFormsClaim;
  /**
   * Integration claims (spec 3.5): GA4 measurement ID and the
   * BUSINESS schema.org type/name, when declared.
   */
  integrations?: ProofIntegrationsClaim;
  /**
   * Safe Interactions claims (spec 3.6), present when the page
   * uses interactions: the sorted interaction kinds and the total
   * interactive element count. `kelik verify` re-derives both
   * from the document's interaction markers.
   */
  interactions?: ProofInteractionsClaim;
  /**
   * Asset claims (spec 3.6), present when the page was compiled
   * with an asset manifest: how many images carry responsive
   * variants and their typical-variant byte total, which counts
   * toward the BUDGET contract.
   */
  assets?: ProofAssetsClaim;
}

export interface ProofInteractionsClaim {
  /** Sorted unique kinds: accordion, copy, countdown, modal, openhours, reveal, share, showif, tabs, toggle. */
  kinds: string[];
  /** Interactive elements: controllers (ONCLICK buttons) + widgets. */
  count: number;
}

export interface ProofAssetsClaim {
  /** Images emitted with a srcset of responsive variants. */
  images: number;
  /** Typical-variant byte total of referenced assets (counts toward BUDGET). */
  bytes: number;
}

export interface ProofDataClaim {
  tables: {
    name: string;
    repo: string;
    /** SHA-256 of the canonical table schema. */
    schema: string;
    /** Number of PRIVATE (encrypted) fields. */
    priv: number;
    submit: "direct" | "pr" | "queue";
    /** Storage backend when not GitHub (spec 3.7). */
    backend?: "supabase" | "mysql" | "postgres";
  }[];
  /** ACTION names compiled to Supabase RPCs (spec 3.7). */
  actions?: string[];
  /** Stripe Payment Link URLs claimed by PAYMENT blocks (spec 3.7). */
  payments?: { links: string[] };
  /** FUNCTION names (spec 3.8): generated Edge Functions. */
  functions?: string[];
  /** ON triggers as "EVENT table call" (spec 3.8). */
  triggers?: string[];
  /** SCHEDULEs as "name cron" (spec 3.8): pg_cron jobs. */
  schedules?: string[];
  /** APIs as "table:access" (spec 3.8). */
  apis?: string[];
}

/** Escape a JSON payload for an HTML comment (no `-->` breakouts). */
export function proofCommentPayload(json: string): string {
  return json.replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

/**
 * Escape a JSON payload for a single-quoted attribute value.
 * Single quotes keep the payload compact: JSON's many double
 * quotes need no escaping (a `&quot;` per quote would add ~5
 * bytes each). Only &, <, > and ' itself are escaped.
 */
export function proofMetaPayload(json: string): string {
  return json
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/'/g, "&#39;");
}

export function proofCommentTag(json: string): string {
  return `<!--kelik-proof:${proofCommentPayload(json)}-->`;
}

export function proofMetaTag(json: string): string {
  return `<meta name="kelik-proof" content='${proofMetaPayload(json)}'>`;
}

/** Canonical proof JSON (sorted keys, compact). */
export function canonicalProofJson(proof: ProofRecord): string {
  return stableStringify(proof);
}

/** The canonical proof JSON with volatile fields zeroed (build-hash input). */
export function zeroedProofJson(proof: ProofRecord): string {
  return stableStringify({ ...proof, bytes: 0, gzip: 0, build: "0".repeat(64) });
}

/**
 * Normalise a document for build-hash computation: replace both
 * proof payloads with the zeroed canonical proof JSON.
 */
export function normaliseDocument(doc: string, proof: ProofRecord): string {
  const zeroed = zeroedProofJson(proof);
  return doc
    .replace(/<!--kelik-proof:[\s\S]*?-->/, () => proofCommentTag(zeroed))
    .replace(/<meta name="kelik-proof" content='[^']*'>/, () => proofMetaTag(zeroed));
}

/** Deterministic build hash of a document carrying `proof`. */
export function buildHashOf(doc: string, proof: ProofRecord): string {
  return sha256(normaliseDocument(doc, proof));
}

export interface ExtractedProof {
  /** Parsed proof from the HTML comment (null when absent/invalid). */
  fromComment: ProofRecord | null;
  /** Parsed proof from the meta tag (null when absent/invalid). */
  fromMeta: ProofRecord | null;
  /** Raw comment payload text (null when absent). */
  commentPayload: string | null;
  /** Raw meta payload text, entity-decoded (null when absent). */
  metaPayload: string | null;
}

function parseProofJson(text: string | null): ProofRecord | null {
  if (text === null) return null;
  try {
    const parsed = JSON.parse(text) as ProofRecord;
    if (parsed === null || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Extract the proof record(s) embedded in an emitted document. */
export function extractProof(doc: string): ExtractedProof {
  const comment = /<!--kelik-proof:([\s\S]*?)-->/.exec(doc);
  const meta = /<meta name="kelik-proof" content='([^']*)'>/.exec(doc);
  const commentPayload = comment !== null ? (comment[1] as string) : null;
  const metaPayload = meta !== null ? decodeEntities(meta[1] as string) : null;
  return {
    fromComment: parseProofJson(commentPayload),
    fromMeta: parseProofJson(metaPayload),
    commentPayload,
    metaPayload,
  };
}

/* ------------------------------------------------------------------ */
/* Fixed-point assembly                                                */
/* ------------------------------------------------------------------ */

export interface ProofBuild {
  /** The full document (proof payloads inserted from the given JSON). */
  doc: string;
  /** Visible-text tokens (scene / AST side). */
  visibleTokens: string[];
  /** Mirror-text tokens (mirror / body side). */
  mirrorTokens: string[];
  contrast: ContrastPair[];
  /** HTML fragment the alt/heading/request claims are computed from. */
  a11yFragment: string;
  /** Resource URLs (img/video srcs) for the request count. */
  resourceUrls: string[];
  /** Named byte contributors, excluding the proof block itself. */
  parts: Record<string, number>;
  /** Kelik Data claims (spec 3.3), when the page declares DATA tables. */
  data?: ProofDataClaim;
  /** Form delivery claims (spec 3.5), when the page has a FORM. */
  forms?: ProofFormsClaim;
  /** Integration claims (spec 3.5), when ANALYTICS/BUSINESS declared. */
  integrations?: ProofIntegrationsClaim;
  /** Safe Interactions claims (spec 3.6), when the page uses interactions. */
  interactions?: ProofInteractionsClaim;
  /** Asset claims (spec 3.6), when compiled with an asset manifest. */
  assets?: ProofAssetsClaim;
}

export interface AssembledDocument {
  doc: string;
  proof: ProofRecord;
  /** Byte contributors including `proof`; sums to the document size. */
  parts: Record<string, number>;
  /** Byte cost of the proof block (comment + meta). */
  proofBytes: number;
}

/**
 * Assemble a document with its proof record. The proof claims the
 * document's own size and gzip size, and the badge prints the size,
 * so assembly iterates to a fixed point: build with the current
 * proof/badge text, recompute both from the built document, and
 * repeat until neither changes. Hash fields have fixed length, so
 * this converges in a few iterations; the result is deterministic.
 */
export function assembleWithProof(options: {
  target: "canvas" | "html";
  budgetBytes: number | null;
  badge: boolean;
  build: (badgeText: string | null, proofJson: string) => ProofBuild;
}): AssembledDocument {
  let proofJson = "";
  let badgeText: string | null = options.badge ? badgeTextFor(0) : null;
  let assembled: AssembledDocument | null = null;
  // The gzip claim is a fixed point of the compressed size, which
  // depends (weakly) on the claim's own digits; in rare cases the
  // iteration cycles between two neighbouring sizes. A `pad`
  // field of "0"s breaks such cycles deterministically: each
  // detected cycle lengthens the pad by one and restarts.
  let padLen = 0;
  const seenStates = new Set<string>();

  for (let iteration = 0; iteration < 300; iteration += 1) {
    const built = options.build(badgeText, proofJson);
    const bytes = byteLen(built.doc);
    const visible = hashTokens(built.visibleTokens);
    const mirror = hashTokens(built.mirrorTokens);
    const levels = extractHeadings(built.a11yFragment);
    const proof: ProofRecord = {
      v: 1,
      kelik: COMPILER_VERSION,
      spec: SPEC_VERSION,
      target: options.target,
      bytes,
      gzip: gzipLen(built.doc),
      build: "0".repeat(64),
      visible,
      mirror,
      mirrorOk: visible === mirror,
      requests: externalRequestCount(built.resourceUrls),
      budget:
        options.budgetBytes === null
          ? null
          : [options.budgetBytes, bytes + (built.assets?.bytes ?? 0) <= options.budgetBytes],
      badge: options.badge,
      ...(padLen > 0 ? { pad: "0".repeat(padLen) } : {}),
      a11y: {
        alt: extractAlt(built.a11yFragment),
        headings: [levels, headingsOk(levels)],
        contrast: built.contrast,
      },
      ...(built.data ? { data: built.data } : {}),
      ...(built.forms ? { forms: built.forms } : {}),
      ...(built.integrations ? { integrations: built.integrations } : {}),
      ...(built.interactions ? { interactions: built.interactions } : {}),
      ...(built.assets ? { assets: built.assets } : {}),
    };
    proof.build = buildHashOf(built.doc, proof);

    const proofBytes =
      byteLen(proofCommentTag(proofJson)) + byteLen(proofMetaTag(proofJson));
    const parts: Record<string, number> = { ...built.parts, proof: proofBytes };
    const accounted = Object.values(parts).reduce((sum, n) => sum + n, 0);
    parts.shell = (parts.shell ?? 0) + (bytes - accounted);

    assembled = { doc: built.doc, proof, parts, proofBytes };

    const nextProofJson = canonicalProofJson(proof);
    const nextBadgeText = options.badge ? badgeTextFor(bytes) : null;
    if (nextProofJson === proofJson && nextBadgeText === badgeText) {
      return assembled;
    }
    const stateKey = `${proof.bytes}|${proof.gzip}|${padLen}|${nextBadgeText ?? ""}`;
    if (seenStates.has(stateKey)) {
      padLen += 1;
      seenStates.clear();
    } else {
      seenStates.add(stateKey);
    }
    proofJson = nextProofJson;
    badgeText = nextBadgeText;
  }

  // The fixed point is reached in a few iterations for every real
  // document (hash lengths are constant; only digit counts move).
  // If it ever failed to converge, the last assembly's proof would
  // be stale — fail loudly in development rather than ship it.
  throw new Error("kelik: proof assembly did not converge");
}
