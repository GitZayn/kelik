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
import { extractSubresourceUrls } from "./budget.js";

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

/** Parse a REQUESTS value to a count (whole number ≥ 0), or null when invalid (spec 3.10). */
export function parseRequestBudget(raw: string): number | null {
  const match = /^\s*(\d+)\s*$/.exec(raw);
  if (match === null) return null;
  const n = Number(match[1]);
  return Number.isSafeInteger(n) ? n : null;
}

/** The page's own REQUESTS budget, or null when absent/invalid (spec 3.10). */
export function pageRequestBudget(ast: ProgramNode): number | null {
  const prop = ast.page?.head ? getProp(ast.page.head.props, "REQUESTS") : undefined;
  if (prop === undefined || typeof prop.value !== "string") return null;
  return parseRequestBudget(prop.value);
}

/**
 * Budget relaxation reasons declared on the page (spec 3.10):
 * the non-empty RELAXED reason of the BUDGET / REQUESTS prop, or
 * undefined when that budget is enforced normally. A BUDGET
 * RELAXED with no cap of its own relaxes the project default.
 */
export function pageBudgetRelaxed(ast: ProgramNode): { bytes?: string; requests?: string } {
  const head = ast.page?.head;
  if (!head) return {};
  const reasonOf = (name: string): string | undefined => {
    const prop = getProp(head.props, name);
    if (prop === undefined || prop.relaxed === undefined) return undefined;
    const reason = prop.relaxed.trim();
    return reason === "" ? undefined : reason;
  };
  const bytes = reasonOf("BUDGET");
  const requests = reasonOf("REQUESTS");
  return {
    ...(bytes !== undefined ? { bytes } : {}),
    ...(requests !== undefined ? { requests } : {}),
  };
}

/** True when the page asks for the footer badge (HEAD BADGE TRUE). */
export function pageBadge(ast: ProgramNode): boolean {
  const prop = ast.page?.head ? getProp(ast.page.head.props, "BADGE") : undefined;
  if (prop === undefined) return false;
  if (prop.value === true) return true;
  return typeof prop.value === "string" && prop.value.trim().toUpperCase() === "TRUE";
}

export const BADGE_URL = "https://kelik.zee-developers.co.uk/commands.html";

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

/**
 * CSS named colours (the full CSS Color 4 keyword list, spec
 * 3.10: semantic colour validation accepts exactly these names,
 * so the validator and the contrast maths share one table).
 */
const NAMED_COLORS: Record<string, string> = {
  aliceblue: "#f0f8ff", antiquewhite: "#faebd7", aqua: "#00ffff",
  aquamarine: "#7fffd4", azure: "#f0ffff", beige: "#f5f5dc",
  bisque: "#ffe4c4", black: "#000000", blanchedalmond: "#ffebcd",
  blue: "#0000ff", blueviolet: "#8a2be2", brown: "#a52a2a",
  burlywood: "#deb887", cadetblue: "#5f9ea0", chartreuse: "#7fff00",
  chocolate: "#d2691e", coral: "#ff7f50", cornflowerblue: "#6495ed",
  cornsilk: "#fff8dc", crimson: "#dc143c", cyan: "#00ffff",
  darkblue: "#00008b", darkcyan: "#008b8b", darkgoldenrod: "#b8860b",
  darkgray: "#a9a9a9", darkgreen: "#006400", darkgrey: "#a9a9a9",
  darkkhaki: "#bdb76b", darkmagenta: "#8b008b", darkolivegreen: "#556b2f",
  darkorange: "#ff8c00", darkorchid: "#9932cc", darkred: "#8b0000",
  darksalmon: "#e9967a", darkseagreen: "#8fbc8f", darkslateblue: "#483d8b",
  darkslategray: "#2f4f4f", darkslategrey: "#2f4f4f", darkturquoise: "#00ced1",
  darkviolet: "#9400d3", deeppink: "#ff1493", deepskyblue: "#00bfff",
  dimgray: "#696969", dimgrey: "#696969", dodgerblue: "#1e90ff",
  firebrick: "#b22222", floralwhite: "#fffaf0", forestgreen: "#228b22",
  fuchsia: "#ff00ff", gainsboro: "#dcdcdc", ghostwhite: "#f8f8ff",
  gold: "#ffd700", goldenrod: "#daa520", gray: "#808080",
  green: "#008000", greenyellow: "#adff2f", grey: "#808080",
  honeydew: "#f0fff0", hotpink: "#ff69b4", indianred: "#cd5c5c",
  indigo: "#4b0082", ivory: "#fffff0", khaki: "#f0e68c",
  lavender: "#e6e6fa", lavenderblush: "#fff0f5", lawngreen: "#7cfc00",
  lemonchiffon: "#fffacd", lightblue: "#add8e6", lightcoral: "#f08080",
  lightcyan: "#e0ffff", lightgoldenrodyellow: "#fafad2", lightgray: "#d3d3d3",
  lightgreen: "#90ee90", lightgrey: "#d3d3d3", lightpink: "#ffb6c1",
  lightsalmon: "#ffa07a", lightseagreen: "#20b2aa", lightskyblue: "#87cefa",
  lightslategray: "#778899", lightslategrey: "#778899", lightsteelblue: "#b0c4de",
  lightyellow: "#ffffe0", lime: "#00ff00", limegreen: "#32cd32",
  linen: "#faf0e6", magenta: "#ff00ff", maroon: "#800000",
  mediumaquamarine: "#66cdaa", mediumblue: "#0000cd", mediumorchid: "#ba55d3",
  mediumpurple: "#9370db", mediumseagreen: "#3cb371", mediumslateblue: "#7b68ee",
  mediumspringgreen: "#00fa9a", mediumturquoise: "#48d1cc", mediumvioletred: "#c71585",
  midnightblue: "#191970", mintcream: "#f5fffa", mistyrose: "#ffe4e1",
  moccasin: "#ffe4b5", navajowhite: "#ffdead", navy: "#000080",
  oldlace: "#fdf5e6", olive: "#808000", olivedrab: "#6b8e23",
  orange: "#ffa500", orangered: "#ff4500", orchid: "#da70d6",
  palegoldenrod: "#eee8aa", palegreen: "#98fb98", paleturquoise: "#afeeee",
  palevioletred: "#db7093", papayawhip: "#ffefd5", peachpuff: "#ffdab9",
  peru: "#cd853f", pink: "#ffc0cb", plum: "#dda0dd",
  powderblue: "#b0e0e6", purple: "#800080", rebeccapurple: "#663399",
  red: "#ff0000", rosybrown: "#bc8f8f", royalblue: "#4169e1",
  saddlebrown: "#8b4513", salmon: "#fa8072", sandybrown: "#f4a460",
  seagreen: "#2e8b57", seashell: "#fff5ee", sienna: "#a0522d",
  silver: "#c0c0c0", skyblue: "#87ceeb", slateblue: "#6a5acd",
  slategray: "#708090", slategrey: "#708090", snow: "#fffafa",
  springgreen: "#00ff7f", steelblue: "#4682b4", tan: "#d2b48c",
  teal: "#008080", thistle: "#d8bfd8", tomato: "#ff6347",
  turquoise: "#40e0d0", violet: "#ee82ee", wheat: "#f5deb3",
  white: "#ffffff", whitesmoke: "#f5f5f5", yellow: "#ffff00",
  yellowgreen: "#9acd32", transparent: "#00000000",
};

/** The CSS named colours Kelik accepts (spec 3.10), lowercase. */
export const NAMED_COLOR_NAMES: readonly string[] = Object.keys(NAMED_COLORS).sort();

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
  /** Footer band colours (spec 3.10.1); absent in pre-3.10.1 themes. */
  ftrBg?: string;
  ftrFg?: string;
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
  /** Footer band present (spec 3.10.1); absent in pre-3.10.1 flags. */
  footerBand?: boolean;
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
  // Footer links inherit the band text colour (spec 3.10.1), so
  // the footer pair is band text on band background. Gated on the
  // theme carrying footer colours so pre-3.10.1 documents (whose
  // themes lack them) recompute to their recorded pairs.
  if (flags.footerBand && theme.ftrBg) {
    pairs.push(contrastPair("footer", theme.ftrFg ?? theme.fg, theme.ftrBg));
  }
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
  // Footer band (spec 3.10.1): footer links inherit the band text
  // colour (`footer a{color:inherit}`), so the pair is the footer
  // link colour resolved against the footer background. Gated on
  // the `footer a` colour declaration so pre-3.10.1 documents
  // recompute to their recorded pairs under verify.
  const footerBg = get("footer", "background");
  const footerLinkColor = get("footer a", "color");
  if (
    footerBg !== undefined &&
    footerLinkColor !== undefined &&
    /<footer(?![^>]*kelik-badge)[\s>]/.test(bodyHtml)
  ) {
    const footerFg =
      footerLinkColor.trim().toLowerCase() === "inherit"
        ? (get("footer", "color") ?? bodyFg)
        : footerLinkColor;
    pairs.push(contrastPair("footer", footerFg, footerBg));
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
      if (tag === "span" && !closing && (piece.includes("font-size:inherit") || /class="tk-/.test(piece) || /class="k-word"/.test(piece))) {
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

/* ------------------------------------------------------------------ */
/* Accessibility proof derivations (spec 3.10)                         */
/* ------------------------------------------------------------------ */

/** Attribute value of an HTML tag string (double-quoted), or undefined. */
function attrOf(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}="([^"]*)"`, "i").exec(tag);
  return match === null ? undefined : decodeEntities(match[1] as string);
}

const VOID_TAGS: ReadonlySet<string> = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr",
]);

/**
 * Form-label coverage of an HTML fragment (spec 3.10):
 * [fields, labelledFields, ok]. A field is an input/select/
 * textarea that a visitor can fill: hidden inputs, the honeypot
 * (name="botcheck", aria-hidden) and the nav/sidebar toggle
 * checkboxes (class k-tgl) are not fields. A field is labelled
 * when it carries a non-empty aria-label/aria-labelledby, an id
 * referenced by a <label for>, or sits inside a <label> element.
 */
export function extractFormLabels(fragment: string): [number, number, boolean] {
  const labelledIds = new Set<string>();
  for (const match of fragment.matchAll(/<label\b[^>]*\bfor="([^"]*)"/gi)) {
    labelledIds.add(decodeEntities(match[1] as string));
  }
  let fields = 0;
  let labelled = 0;
  const stack: string[] = [];
  const pattern = /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(fragment)) !== null) {
    const piece = match[0];
    const tagMatch = /^<\s*(\/)?\s*([a-zA-Z][\w:-]*)/.exec(piece);
    if (tagMatch === null) continue;
    const tag = (tagMatch[2] as string).toLowerCase();
    const closing = tagMatch[1] === "/";
    if (closing) {
      const index = stack.lastIndexOf(tag);
      if (index >= 0) stack.length = index;
      continue;
    }
    if (tag === "input" || tag === "select" || tag === "textarea") {
      const type = (attrOf(piece, "type") ?? "").toLowerCase();
      const classes = (attrOf(piece, "class") ?? "").split(/\s+/);
      const skipped =
        type === "hidden" ||
        attrOf(piece, "name") === "botcheck" ||
        classes.includes("k-tgl") ||
        (attrOf(piece, "aria-hidden") ?? "").toLowerCase() === "true";
      if (!skipped) {
        fields += 1;
        const id = attrOf(piece, "id");
        const ariaLabel = attrOf(piece, "aria-label");
        const ariaLabelledby = attrOf(piece, "aria-labelledby");
        const isLabelled =
          (ariaLabel !== undefined && ariaLabel.trim() !== "") ||
          (ariaLabelledby !== undefined && ariaLabelledby.trim() !== "") ||
          (id !== undefined && labelledIds.has(id)) ||
          stack.includes("label");
        if (isLabelled) labelled += 1;
      }
    }
    if (!VOID_TAGS.has(tag) && !/\/\s*>$/.test(piece)) stack.push(tag);
  }
  return [fields, labelled, fields === labelled];
}

/** Parse a CSS length to px (px/rem/em/ch/vw/vh at 16px root, % unknown → null). */
function cssLengthPx(value: string | undefined): number | null {
  if (value === undefined) return null;
  const v = value.trim().toLowerCase();
  if (v === "0") return 0;
  const clamp = /^clamp\(\s*([0-9.]+)(px|rem|em)/.exec(v);
  if (clamp !== null) {
    const n = Number(clamp[1]);
    return clamp[2] === "px" ? n : n * 16;
  }
  const match = /^(-?[0-9.]+)(px|rem|em|ch|vw|vh|%)$/.exec(v);
  if (match === null) return null;
  const n = Number(match[1]);
  if (!Number.isFinite(n)) return null;
  switch (match[2]) {
    case "px":
      return n;
    case "rem":
    case "em":
    case "ch":
      return n * 16;
    case "vw":
    case "vh":
      return (n / 100) * 1280;
    default:
      return null;
  }
}

/** Vertical padding (top+bottom px) from a decls map. */
function verticalPaddingPx(decls: Map<string, string>): number {
  let top: number | null = null;
  let bottom: number | null = null;
  const shorthand = decls.get("padding");
  if (shorthand !== undefined) {
    const parts = shorthand.trim().split(/\s+/).map((p) => cssLengthPx(p));
    if (parts.length >= 1 && parts.length <= 4 && parts.every((p) => p !== null)) {
      const [a, b, c] = parts as number[];
      top = a;
      bottom = parts.length >= 3 ? (c as number) : a;
      void b;
    }
  }
  const topDecl = cssLengthPx(decls.get("padding-top"));
  const bottomDecl = cssLengthPx(decls.get("padding-bottom"));
  if (topDecl !== null) top = topDecl;
  if (bottomDecl !== null) bottom = bottomDecl;
  return (top ?? 0) + (bottom ?? 0);
}

/** Total vertical border width (top+bottom px) from a decls map. */
function verticalBorderPx(decls: Map<string, string>): number {
  const widthOf = (value: string | undefined): number => {
    if (value === undefined) return 0;
    const v = value.trim().toLowerCase();
    if (v === "0" || v === "none") return 0;
    const px = cssLengthPx(v);
    if (px !== null) return px;
    const token = /(-?[0-9.]+)px/.exec(v);
    return token === null ? 0 : Number(token[1]);
  };
  let top = widthOf(decls.get("border-top-width") ?? decls.get("border-top") ?? decls.get("border-width") ?? decls.get("border"));
  let bottom = widthOf(decls.get("border-bottom-width") ?? decls.get("border-bottom") ?? decls.get("border-width") ?? decls.get("border"));
  if (decls.has("border-top") || decls.has("border-top-width")) top = widthOf(decls.get("border-top-width") ?? decls.get("border-top"));
  if (decls.has("border-bottom") || decls.has("border-bottom-width")) bottom = widthOf(decls.get("border-bottom-width") ?? decls.get("border-bottom"));
  return top + bottom;
}

interface HtmlElementInfo {
  tag: string;
  classes: string[];
}

/** One compound selector (tag + classes); null when it uses unsupported syntax. */
function parseCompound(text: string): HtmlElementInfo | null {
  if (/[:[\]>+~*]/.test(text)) return null;
  const parts = text.split(".");
  const tag = (parts[0] as string).toLowerCase();
  const classes = parts.slice(1).filter((c) => c !== "");
  if (tag === "" && classes.length === 0) return null;
  return { tag, classes };
}

function compoundMatches(compound: HtmlElementInfo, element: HtmlElementInfo): boolean {
  if (compound.tag !== "" && compound.tag !== element.tag) return false;
  return compound.classes.every((c) => element.classes.includes(c));
}

/**
 * Effective declarations for an element: matching stylesheet
 * rules in specificity order (class count, then tag count),
 * then the inline style. Descendant selectors match against the
 * ancestor chain; pseudo/attribute/combinator selectors are
 * skipped (the generated stylesheet's sizing rules use none).
 */
function effectiveDecls(
  rules: Map<string, Map<string, string>>,
  element: HtmlElementInfo,
  ancestors: readonly HtmlElementInfo[],
  inlineStyle: string | undefined,
): Map<string, string> {
  const matched: { specificity: [number, number]; order: number; decls: Map<string, string> }[] = [];
  let order = 0;
  for (const [selector, decls] of rules) {
    order += 1;
    const compounds = selector.trim().split(/\s+/).map(parseCompound);
    if (compounds.some((c) => c === null)) continue;
    const list = compounds as HtmlElementInfo[];
    const last = list[list.length - 1] as HtmlElementInfo;
    if (!compoundMatches(last, element)) continue;
    let ai = ancestors.length - 1;
    let ok = true;
    for (let ci = list.length - 2; ci >= 0; ci -= 1) {
      const compound = list[ci] as HtmlElementInfo;
      let found = false;
      while (ai >= 0) {
        if (compoundMatches(compound, ancestors[ai] as HtmlElementInfo)) {
          found = true;
          ai -= 1;
          break;
        }
        ai -= 1;
      }
      if (!found) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const classCount = list.reduce((sum, c) => sum + c.classes.length, 0);
    const tagCount = list.filter((c) => c.tag !== "").length;
    matched.push({ specificity: [classCount, tagCount], order, decls });
  }
  matched.sort((a, b) =>
    a.specificity[0] !== b.specificity[0]
      ? a.specificity[0] - b.specificity[0]
      : a.specificity[1] !== b.specificity[1]
        ? a.specificity[1] - b.specificity[1]
        : a.order - b.order,
  );
  const out = new Map<string, string>();
  for (const m of matched) for (const [k, v] of m.decls) out.set(k, v);
  if (inlineStyle !== undefined) {
    for (const decl of inlineStyle.split(";")) {
      const colon = decl.indexOf(":");
      if (colon === -1) continue;
      out.set(decl.slice(0, colon).trim().toLowerCase(), decl.slice(colon + 1).trim());
    }
  }
  return out;
}

/** Estimated rendered height (px) of a control from its declarations. */
function estimatedHeightPx(decls: Map<string, string>): number {
  const fontSize = cssLengthPx(decls.get("font-size")) ?? 16;
  const lineHeightRaw = decls.get("line-height");
  let content: number;
  const lineHeightPx = cssLengthPx(lineHeightRaw);
  if (lineHeightPx !== null) {
    content = lineHeightPx;
  } else {
    const factor = lineHeightRaw !== undefined && /^[0-9.]+$/.test(lineHeightRaw.trim())
      ? Number(lineHeightRaw.trim())
      : 1.6;
    content = fontSize * factor;
  }
  const boxSizing = (decls.get("box-sizing") ?? "").toLowerCase();
  const padding = verticalPaddingPx(decls);
  const border = verticalBorderPx(decls);
  const height = cssLengthPx(decls.get("height"));
  const minHeight = cssLengthPx(decls.get("min-height"));
  const natural = boxSizing === "border-box" ? content : content + padding + border;
  let total = natural;
  if (height !== null) total = boxSizing === "border-box" ? height : height + padding + border;
  if (minHeight !== null) total = Math.max(total, boxSizing === "border-box" ? minHeight : minHeight + padding + border);
  return total;
}

const TAP_TEXT_BLOCKS: ReadonlySet<string> = new Set([
  "p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "td", "th",
  "blockquote", "figcaption", "summary", "dt", "dd", "caption",
]);

const TAP_CHROME_CLASSES: ReadonlySet<string> = new Set([
  "car-dot", "car-prev", "car-next", "k-modal-close",
]);

/**
 * Tap-target coverage for the HTML target (spec 3.10):
 * [targets, targetsAtLeast44px, ok]. Targets are author
 * controls: buttons (excluding compiler widget chrome —
 * carousel controls, modal close, tab buttons, playground
 * chrome) and links outside text blocks (links inside
 * sentences are exempt from minimum target size under WCAG
 * 2.5.8; the proof badge link is compiler chrome). Heights
 * are estimated from the emitted CSS the same way the
 * verifier recomputes them.
 */
export function tapTargetsHtml(css: string, bodyHtml: string): [number, number, boolean] {
  const rules = parseCss(css);
  let targets = 0;
  let passing = 0;
  const stack: HtmlElementInfo[] = [];
  const pattern = /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(bodyHtml)) !== null) {
    const piece = match[0];
    const tagMatch = /^<\s*(\/)?\s*([a-zA-Z][\w:-]*)/.exec(piece);
    if (tagMatch === null) continue;
    const tag = (tagMatch[2] as string).toLowerCase();
    const closing = tagMatch[1] === "/";
    if (closing) {
      const index = stack.map((e) => e.tag).lastIndexOf(tag);
      if (index >= 0) stack.length = index;
      continue;
    }
    const classes = (attrOf(piece, "class") ?? "").split(/\s+/).filter(Boolean);
    const element: HtmlElementInfo = { tag, classes };
    const inTextBlock = stack.some((e) => TAP_TEXT_BLOCKS.has(e.tag));
    const inBadge = stack.some((e) => e.tag === "footer" && e.classes.includes("kelik-badge"));
    const isChromeButton =
      classes.some((c) => TAP_CHROME_CLASSES.has(c) || c.startsWith("k-pg-")) ||
      (attrOf(piece, "role") ?? "").toLowerCase() === "tab";
    const counted =
      (tag === "button" && !isChromeButton) ||
      (tag === "a" && !inTextBlock && !inBadge);
    if (counted) {
      targets += 1;
      const decls = effectiveDecls(rules, element, stack, attrOf(piece, "style"));
      if (estimatedHeightPx(decls) >= 43.95) passing += 1;
    }
    if (!VOID_TAGS.has(tag) && !/\/\s*>$/.test(piece)) stack.push(element);
  }
  return [targets, passing, targets === passing];
}

/** Structural view of a canvas scene node for tap-target derivation. */
export interface SceneLike {
  t: string;
  k?: string;
  href?: string;
  bg?: string;
  pad?: [number, number, number, number];
  sz?: number;
  lh?: number;
  minh?: number;
  bd?: string;
  ic?: string;
  minw?: number;
  c?: SceneLike[];
  ops?: SceneLike[];
  tabs?: { c: SceneLike[] }[];
  items?: { c: SceneLike[] }[];
}

/**
 * Tap-target coverage for the canvas target (spec 3.10):
 * [targets, targetsAtLeast44px, ok]. Heights mirror the
 * canvas runtime's own metrics (btnMetrics/pillMetrics in
 * codegen/canvas.ts): buttons and pill links from their scene
 * metrics; plain links from their layout context (header nav
 * hit height, sidebar rows, otherwise the 48px flow hit
 * height). Widget chrome (tabs, accordion headers, carousel
 * controls, modal close) and data-panel DOM controls are not
 * counted — they are sized by the compiler, not the author.
 */
export function tapTargetsCanvas(scene: readonly SceneLike[], baseFontPx: number): [number, number, boolean] {
  let targets = 0;
  let passing = 0;
  const borderWidth = (bd: string | undefined): number => {
    if (bd === undefined) return 0;
    const m = /([0-9.]+)px/.exec(bd);
    return m === null ? 0 : Number(m[1]);
  };
  const metricsHeight = (node: SceneLike, lineFactor: number): number => {
    const fs = node.sz ?? baseFontPx;
    if (node.pad || node.sz || node.ic || node.minw) {
      const pad = node.pad ?? [14, 26, 14, 26];
      const h = fs * (node.lh ?? lineFactor) + pad[0] + pad[2] + 2 * borderWidth(node.bd);
      return node.minh !== undefined ? Math.max(h, node.minh) : h;
    }
    return Math.max(48, baseFontPx + 30, node.minh ?? 0);
  };
  const walk = (nodes: readonly SceneLike[], inHeader: boolean, inSidebar: boolean): void => {
    for (const node of nodes) {
      if (node.t === "btn") {
        targets += 1;
        if (metricsHeight(node, 1.6) >= 43.95) passing += 1;
      } else if (node.t === "a") {
        if (node.href !== BADGE_URL) {
          targets += 1;
          const height = node.bg
            ? metricsHeight(node, 1.6)
            : inHeader
              ? baseFontPx + 4
              : inSidebar
                ? 44
                : 48;
          if (height >= 43.95) passing += 1;
        }
      }
      const header = inHeader || node.k === "header";
      const sidebar = inSidebar || node.k === "sidebar";
      if (node.c) walk(node.c, header, sidebar);
      if (node.ops) walk(node.ops, header, sidebar);
      if (node.tabs) for (const tab of node.tabs) walk(tab.c, header, sidebar);
      if (node.items) for (const item of node.items) walk(item.c, header, sidebar);
    }
  };
  walk(scene, false, false);
  return [targets, passing, targets === passing];
}

/** The per-check a11y summary recorded in the proof (spec 3.10). */
export function a11yChecks(
  alt: [number, number, boolean],
  headings: [number[], boolean],
  contrast: readonly ContrastPair[],
  tapTargets: [number, number, boolean],
  formLabels: [number, number, boolean],
): { name: string; ok: boolean }[] {
  return [
    { name: "alt", ok: alt[2] },
    { name: "headings", ok: headings[1] },
    { name: "contrast", ok: contrast.every((pair) => pair[4] !== false) },
    { name: "tap-targets", ok: tapTargets[2] },
    { name: "form-labels", ok: formLabels[2] },
  ];
}

/**
 * The proof's compact checks encoding (spec 3.10): a name→ok map
 * present only when at least one check fails. Absence is the
 * canonical "all five checks pass" claim — verify recomputes the
 * checks from the document and compares, and the build hash
 * covers the field either way, so the omission cannot hide a
 * failure. (The proof is embedded twice per document; the
 * omission keeps all-pass pages at their pre-3.10 size.)
 */
export function a11yChecksClaim(
  checks: { name: string; ok: boolean }[],
): Record<string, boolean> | undefined {
  if (checks.every((c) => c.ok)) return undefined;
  return Object.fromEntries(checks.map((c) => [c.name, c.ok]));
}

/** Expand a proof a11y section's checks claim to the named list. */
export function expandA11yChecks(
  claim: Record<string, boolean> | undefined,
): { name: string; ok: boolean }[] {
  return ["alt", "headings", "contrast", "tap-targets", "form-labels"].map((name) => ({
    name,
    ok: claim === undefined ? true : claim[name] === true,
  }));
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
  /** [limitRequests, withinBudget]; absent when no request budget applies (spec 3.10). */
  requestBudget?: [number, boolean];
  /** RELAXED reason for the byte budget, when the page declared one (spec 3.10). */
  budgetRelaxed?: string;
  /** RELAXED reason for the request budget, when the page declared one (spec 3.10). */
  requestBudgetRelaxed?: string;
  /**
   * Total page-weight claim (3.20), present when the build measured
   * the page's local subresource files: their byte total, the full
   * page weight (document + local + manifest typical-variant
   * bytes, which is what BUDGET caps), and the total distinct
   * subresource request count (local + external). `kelik verify`
   * recomputes the request count and the arithmetic from the
   * document; the local byte total itself is build-measured (the
   * files are not in the document) and is covered by the build hash.
   */
  weight?: ProofWeightClaim;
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
    /**
     * [targets, targetsAtLeast44px, ok] (spec 3.10). Absent only
     * when the recomputed value is [0, 0, true] (no tap targets).
     */
    tapTargets?: [number, number, boolean];
    /**
     * [fields, labelledFields, ok] (spec 3.10). Absent only when
     * the recomputed value is [0, 0, true] (no form fields).
     */
    formLabels?: [number, number, boolean];
    /**
     * Per-check summary (spec 3.10): name→ok for alt, headings,
     * contrast, tap-targets, form-labels. Present only when a
     * check fails; absence claims all five pass (see
     * a11yChecksClaim).
     */
    checks?: Record<string, boolean>;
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
   * Effects claims (spec 3.11), present when the page uses
   * EFFECT lines: the sorted effect kinds, the EFFECT instance
   * count, particle budget usage [total, largest] and any
   * RELAXED reasons. `kelik verify` re-derives kinds/count/
   * particle usage from the document's effect markers and
   * checks the budget (over-budget usage must carry reasons).
   */
  effects?: ProofEffectsClaim;
  /**
   * Asset claims (spec 3.6), present when the page was compiled
   * with an asset manifest: how many images carry responsive
   * variants and their typical-variant byte total, which counts
   * toward the BUDGET contract.
   */
  assets?: ProofAssetsClaim;
  /**
   * Live-Data claims (spec 3.12), present when the page carries
   * BIND content bindings: per binding, the table, live flag,
   * backend, snapshot row count, the SHA-256 of the canonical
   * snapshot rows and the public field names. `kelik verify`
   * recomputes the snapshot hash from the embedded live config,
   * validates snapshot rows against the field specs, and checks
   * the live runtime is present exactly when a live binding
   * exists. Runtime-fetched rows are never part of the proof.
   */
  live?: ProofLiveClaim;
  /**
   * CUSTOM custom-code claims, present only when the page carries
   * CUSTOM blocks: the block count and names, explicitly marked
   * unverified. Kelik guarantees cover the rest of the page, not
   * these blocks. `kelik verify` re-derives count/names from the
   * document's data-kelik-custom markers and checks each block's
   * sandbox contract (allow-scripts only, never allow-same-origin,
   * on the HTML target; a labelled placeholder on canvas).
   */
  custom?: ProofCustomClaim;
}

export interface ProofWeightClaim {
  /** Measured bytes of referenced local files (images, fonts, media). */
  local: number;
  /** Document + local + manifest typical-variant bytes. */
  total: number;
  /** Distinct subresource requests, local + external (document excluded). */
  requests: number;
}

export interface ProofLiveClaim {
  bindings: {
    id: string;
    table: string;
    live: boolean;
    backend: string;
    /** Snapshot rows baked into the document. */
    rows: number;
    /** SHA-256 of the canonical snapshot rows. */
    snapshot: string;
    /** Public field names the binding may render. */
    fields: string[];
  }[];
  /** Whether the live runtime ships (true iff a live binding exists). */
  runtime: boolean;
}

export interface ProofCustomClaim {
  /** CUSTOM blocks on the page. */
  count: number;
  /** Block names in document order. */
  names: string[];
  /** Always true: custom code is sandboxed and NOT verified. */
  unverified: true;
}

export interface ProofEffectsClaim {
  /** Sorted effect kinds: gradient, parallax, particles, reveal. */
  kinds: string[];
  /** EFFECT instances (one per kind per container). */
  count: number;
  /** Particle budget usage: [page total, largest single effect]. */
  particles?: [number, number];
  /** RELAXED reasons recorded when a particle budget is exceeded. */
  particleRelaxed?: string[];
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
    /** Storage backend when not GitHub (spec 3.7; local spec 3.13). */
    backend?: "supabase" | "mysql" | "postgres" | "local";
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
  /** Tap-target coverage [targets, passing, ok] for this target (spec 3.10). */
  tapTargets: [number, number, boolean];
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
  /** Effects claims (spec 3.11), when the page uses EFFECT lines. */
  effects?: ProofEffectsClaim;
  /** Asset claims (spec 3.6), when compiled with an asset manifest. */
  assets?: ProofAssetsClaim;
  /** Live-Data claims (spec 3.12), when the page carries BINDs. */
  live?: ProofLiveClaim;
  /** CUSTOM claims, when the page carries CUSTOM blocks. */
  custom?: ProofCustomClaim;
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
  /** Effective external-request budget (spec 3.10); null/undefined = none. */
  requestBudgetLimit?: number | null;
  /** RELAXED reason recorded for the byte budget (spec 3.10). */
  budgetRelaxed?: string;
  /** RELAXED reason recorded for the request budget (spec 3.10). */
  requestBudgetRelaxed?: string;
  /**
   * Measured bytes of referenced local subresource files (3.20).
   * Undefined = the build did not measure local files (no weight
   * claim, budget caps document + manifest bytes as before).
   */
  localAssetBytes?: number;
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
    const alt = extractAlt(built.a11yFragment);
    const headings: [number[], boolean] = [levels, headingsOk(levels)];
    const formLabels = extractFormLabels(built.a11yFragment);
    const requests = externalRequestCount(built.resourceUrls);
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
      requests,
      budget:
        options.budgetBytes === null
          ? null
          : [
              options.budgetBytes,
              bytes + (built.assets?.bytes ?? 0) + (options.localAssetBytes ?? 0) <= options.budgetBytes,
            ],
      ...(options.requestBudgetLimit === null || options.requestBudgetLimit === undefined
        ? {}
        : {
            requestBudget: [options.requestBudgetLimit, requests <= options.requestBudgetLimit] as [
              number,
              boolean,
            ],
          }),
      ...(options.budgetRelaxed ? { budgetRelaxed: options.budgetRelaxed } : {}),
      ...(options.requestBudgetRelaxed ? { requestBudgetRelaxed: options.requestBudgetRelaxed } : {}),
      ...(options.localAssetBytes === undefined
        ? {}
        : {
            weight: {
              local: options.localAssetBytes,
              total: bytes + (built.assets?.bytes ?? 0) + options.localAssetBytes,
              requests: extractSubresourceUrls(built.doc).length,
            },
          }),
      badge: options.badge,
      ...(padLen > 0 ? { pad: "0".repeat(padLen) } : {}),
      a11y: {
        alt,
        headings,
        contrast: built.contrast,
        // Canonical omissions (spec 3.10): [0, 0, true] tuples and
        // an all-pass checks map are absent; verify recomputes
        // every value, so absence is itself the claim.
        ...(built.tapTargets[0] === 0 ? {} : { tapTargets: built.tapTargets }),
        ...(formLabels[0] === 0 ? {} : { formLabels }),
        ...(() => {
          const claim = a11yChecksClaim(
            a11yChecks(alt, headings, built.contrast, built.tapTargets, formLabels),
          );
          return claim === undefined ? {} : { checks: claim };
        })(),
      },
      ...(built.data ? { data: built.data } : {}),
      ...(built.forms ? { forms: built.forms } : {}),
      ...(built.integrations ? { integrations: built.integrations } : {}),
      ...(built.interactions ? { interactions: built.interactions } : {}),
      ...(built.effects ? { effects: built.effects } : {}),
      ...(built.assets ? { assets: built.assets } : {}),
      ...(built.live ? { live: built.live } : {}),
      ...(built.custom ? { custom: built.custom } : {}),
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
