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
// Kelik Studio browser shim: pure-JS SHA-256 behind the
// createHash("sha256").update(text, "utf8").digest("hex") shape, so
// proof build hashes match the Node build byte for byte.
const __kelikSha256Hex = (() => {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  return (text) => {
    const bytes = new TextEncoder().encode(text);
    const bitLength = bytes.length * 8;
    const paddedLength = (((bytes.length + 9 + 63) >> 6) << 6);
    const padded = new Uint8Array(paddedLength);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(paddedLength - 4, bitLength >>> 0);
    view.setUint32(paddedLength - 8, Math.floor(bitLength / 2 ** 32));
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);
    for (let offset = 0; offset < paddedLength; offset += 64) {
      for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
      for (let i = 16; i < 64; i += 1) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i += 1) {
        const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + s1 + ch + K[i] + w[i]) >>> 0;
        const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (s0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map((word) => word.toString(16).padStart(8, "0"))
      .join("");
  };
})();
function createHash(algorithm) {
  if (algorithm !== "sha256") {
    throw new Error("Kelik Studio browser build: only sha256 is available");
  }
  let text = "";
  return {
    update(data) {
      text += typeof data === "string" ? data : new TextDecoder().decode(data);
      return this;
    },
    digest() {
      return __kelikSha256Hex(text);
    },
  };
}
// Kelik Studio browser shim: gzipSync is used only for size
// estimation, so the browser build reports the uncompressed size.
const gzipSync = (input) =>
  typeof input === "string" ? new TextEncoder().encode(input) : input;
import { getProp } from "./ast.js";
import { COMPILER_VERSION, SPEC_VERSION } from "./grammar.js";
/* ------------------------------------------------------------------ */
/* Basics                                                              */
/* ------------------------------------------------------------------ */
const encoder = new TextEncoder();
/** UTF-8 byte length of a string. */
export function byteLen(text) {
    return encoder.encode(text).length;
}
/** SHA-256 hex digest of a string's UTF-8 bytes. */
export function sha256(text) {
    return createHash("sha256").update(text, "utf8").digest("hex");
}
/** gzip byte size of a string's UTF-8 bytes (node zlib). */
export function gzipLen(text) {
    return gzipSync(text).length;
}
/** Canonical JSON: object keys sorted recursively, no whitespace. */
export function stableStringify(value) {
    if (value === null || typeof value !== "object")
        return JSON.stringify(value) ?? "null";
    if (Array.isArray(value))
        return `[${value.map(stableStringify).join(",")}]`;
    const entries = Object.entries(value)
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
export function parseBudget(raw) {
    const match = /^\s*(\d+(?:\.\d+)?)\s*(B|KB|MB|KIB|MIB)?\s*$/i.exec(raw);
    if (match === null)
        return null;
    const amount = Number(match[1]);
    if (!Number.isFinite(amount) || amount <= 0)
        return null;
    const unit = (match[2] ?? "B").toUpperCase();
    const factor = unit === "KB" ? 1000 :
        unit === "MB" ? 1000 * 1000 :
            unit === "KIB" ? 1024 :
                unit === "MIB" ? 1024 * 1024 :
                    1;
    return Math.round(amount * factor);
}
/** Human byte count for diagnostics, e.g. "12,507 bytes". */
export function formatBytes(bytes) {
    return `${bytes.toLocaleString("en-US")} bytes`;
}
/** Compact size for the badge, e.g. "356 B", "1.9 KB", "12.5 KB". */
export function formatSize(bytes) {
    if (bytes < 1000)
        return `${bytes} B`;
    if (bytes < 1000 * 1000)
        return `${(bytes / 1000).toFixed(1)} KB`;
    return `${(bytes / (1000 * 1000)).toFixed(1)} MB`;
}
/** The page's own BUDGET in bytes, or null when absent/invalid. */
export function pageBudgetBytes(ast) {
    const prop = ast.page?.head ? getProp(ast.page.head.props, "BUDGET") : undefined;
    if (prop === undefined || typeof prop.value !== "string")
        return null;
    return parseBudget(prop.value);
}
/** True when the page asks for the footer badge (HEAD BADGE TRUE). */
export function pageBadge(ast) {
    const prop = ast.page?.head ? getProp(ast.page.head.props, "BADGE") : undefined;
    if (prop === undefined)
        return false;
    if (prop.value === true)
        return true;
    return typeof prop.value === "string" && prop.value.trim().toUpperCase() === "TRUE";
}
export const BADGE_URL = "https://kelik-theta.vercel.app/commands.html";
/** The badge's visible text for a document of `bytes` bytes. */
export function badgeTextFor(bytes) {
    return `Built with Kelik · ${formatSize(bytes)} · verified`;
}
/** CSS named colours (basic + common extended). */
const NAMED_COLORS = {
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
function hexToRgba(hex) {
    const h = hex.slice(1);
    if (/^[0-9a-f]{3}$/i.test(h)) {
        return {
            r: parseInt(h[0] + h[0], 16),
            g: parseInt(h[1] + h[1], 16),
            b: parseInt(h[2] + h[2], 16),
            a: 1,
        };
    }
    if (/^[0-9a-f]{4}$/i.test(h)) {
        return {
            r: parseInt(h[0] + h[0], 16),
            g: parseInt(h[1] + h[1], 16),
            b: parseInt(h[2] + h[2], 16),
            a: parseInt(h[3] + h[3], 16) / 255,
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
function hslToRgba(hDeg, sPct, lPct, a) {
    const h = ((hDeg % 360) + 360) % 360 / 360;
    const s = Math.min(100, Math.max(0, sPct)) / 100;
    const l = Math.min(100, Math.max(0, lPct)) / 100;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (t) => {
        let tt = t;
        if (tt < 0)
            tt += 1;
        if (tt > 1)
            tt -= 1;
        if (tt < 1 / 6)
            return p + (q - p) * 6 * tt;
        if (tt < 1 / 2)
            return q;
        if (tt < 2 / 3)
            return p + (q - p) * (2 / 3 - tt) * 6;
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
export function parseColor(raw) {
    if (raw === undefined)
        return null;
    const value = raw.trim().toLowerCase();
    if (value === "")
        return null;
    if (value.startsWith("#"))
        return hexToRgba(value);
    const named = NAMED_COLORS[value];
    if (named !== undefined)
        return hexToRgba(named);
    const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(value);
    if (fn === null)
        return null;
    const parts = fn[2].split(/[\s,/]+/).filter((p) => p !== "");
    if (parts.length < 3)
        return null;
    const alpha = parts.length >= 4 ? Number(parts[3].replace("%", "")) / (parts[3].endsWith("%") ? 100 : 1) : 1;
    if (!Number.isFinite(alpha))
        return null;
    if (fn[1].startsWith("rgb")) {
        const channel = (p) => {
            const n = Number(p.replace("%", ""));
            return p.endsWith("%") ? Math.round((n / 100) * 255) : Math.round(n);
        };
        const [r, g, b] = [channel(parts[0]), channel(parts[1]), channel(parts[2])];
        if ([r, g, b].some((n) => !Number.isFinite(n)))
            return null;
        return { r, g, b, a: Math.min(1, Math.max(0, alpha)) };
    }
    const h = Number(parts[0].replace("deg", ""));
    const s = Number(parts[1].replace("%", ""));
    const l = Number(parts[2].replace("%", ""));
    if ([h, s, l].some((n) => !Number.isFinite(n)))
        return null;
    return hslToRgba(h, s, l, Math.min(1, Math.max(0, alpha)));
}
/** Normalised "#rrggbb" for a parsed colour (alpha composited away by callers). */
export function colorHex(color) {
    const part = (n) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0");
    return `#${part(color.r)}${part(color.g)}${part(color.b)}`;
}
function relativeLuminance(color) {
    const linear = (n) => {
        const c = n / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}
/** Composite a translucent foreground over an opaque background. */
function compositeOver(fg, bg) {
    if (fg.a >= 1)
        return fg;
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
export function contrastRatio(fgRaw, bgRaw) {
    const fgParsed = parseColor(fgRaw);
    const bgParsed = parseColor(bgRaw);
    if (fgParsed === null || bgParsed === null)
        return null;
    const bg = bgParsed.a < 1 ? compositeOver(bgParsed, { r: 255, g: 255, b: 255, a: 1 }) : bgParsed;
    const fg = compositeOver(fgParsed, bg);
    const l1 = relativeLuminance(fg);
    const l2 = relativeLuminance(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return Math.round(ratio * 100) / 100;
}
export function contrastPair(name, fgRaw, bgRaw) {
    const fgParsed = parseColor(fgRaw);
    const bgParsed = parseColor(bgRaw);
    const ratio = contrastRatio(fgRaw, bgRaw);
    const fgHex = fgParsed !== null && bgParsed !== null
        ? colorHex(compositeOver(fgParsed, bgParsed.a < 1 ? compositeOver(bgParsed, { r: 255, g: 255, b: 255, a: 1 }) : bgParsed))
        : fgRaw.trim().toLowerCase();
    const bgHex = bgParsed !== null ? colorHex(bgParsed) : bgRaw.trim().toLowerCase();
    return [name, fgHex, bgHex, ratio, ratio === null ? null : ratio >= 4.5];
}
/** Contrast pairs for the canvas target, from its theme + scene flags. */
export function contrastPairsCanvas(theme, flags) {
    const pairs = [contrastPair("text", theme.fg, theme.bg)];
    if (flags.heading)
        pairs.push(contrastPair("heading", theme.h1.c, theme.bg));
    if (flags.link)
        pairs.push(contrastPair("link", theme.link, theme.bg));
    if (flags.button)
        pairs.push(contrastPair("button", theme.btnFg, theme.btnBg));
    if (flags.darkButton)
        pairs.push(contrastPair("button-dark", "#ffffff", theme.btnDark));
    if (flags.code)
        pairs.push(contrastPair("code", theme.codeFg, theme.codeBg));
    if (flags.headerBand)
        pairs.push(contrastPair("header", theme.hdrFg, theme.hdrBg));
    if (flags.sidebar)
        pairs.push(contrastPair("sidebar", theme.sbFg, theme.sbBg));
    return pairs;
}
/** Parse a stylesheet into selector -> property -> value (top level only). */
export function parseCss(css) {
    const rules = new Map();
    let i = 0;
    while (i < css.length) {
        const open = css.indexOf("{", i);
        if (open === -1)
            break;
        const selector = css.slice(i, open).trim();
        let depth = 1;
        let j = open + 1;
        while (j < css.length && depth > 0) {
            if (css[j] === "{")
                depth += 1;
            else if (css[j] === "}")
                depth -= 1;
            j += 1;
        }
        const body = css.slice(open + 1, j - 1);
        if (selector !== "" && !selector.startsWith("@")) {
            const decls = new Map();
            for (const decl of body.split(";")) {
                const colon = decl.indexOf(":");
                if (colon === -1)
                    continue;
                decls.set(decl.slice(0, colon).trim().toLowerCase(), decl.slice(colon + 1).trim());
            }
            for (const sel of selector.split(",")) {
                const key = sel.trim();
                const existing = rules.get(key);
                if (existing)
                    for (const [k, v] of decls)
                        existing.set(k, v);
                else
                    rules.set(key, new Map(decls));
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
export function contrastPairsHtml(css, bodyHtml) {
    const rules = parseCss(css);
    const get = (selector, prop) => rules.get(selector)?.get(prop);
    const bodyBg = get("body", "background") ?? get("body", "background-color") ?? "#ffffff";
    const bodyFg = get("body", "color") ?? "#000000";
    const pairs = [contrastPair("text", bodyFg, bodyBg)];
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
export function decodeEntities(text) {
    return text
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
        .replace(/&amp;/g, "&");
}
/**
 * Text tokens of an HTML fragment in document order: text nodes
 * plus `<img alt>` values (the text alternative of an image).
 * Script and style contents are skipped.
 */
const INLINE_TAGS = new Set([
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
const TEXT_BLOCK_TAGS = new Set([
    "p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "td", "th",
    "blockquote", "figcaption", "summary", "dt", "dd", "caption",
]);
export function extractTokens(fragment) {
    const tokens = [];
    const pattern = /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>|[^<]+/gi;
    const hiddenStack = [];
    // Inline markup (accent spans, emphasis) does not split a text
    // token: scene tokens are whole strings, so body text must join
    // across inline tags and split only at block boundaries.
    let pending = "";
    let fragDepth = 0;
    const textBlockStack = [];
    const flush = () => {
        if (pending !== "")
            tokens.push(decodeEntities(pending));
        pending = "";
    };
    let match;
    while ((match = pattern.exec(fragment)) !== null) {
        const piece = match[0];
        if (piece.startsWith("<")) {
            const tagMatch = /^<\s*(\/)?\s*([a-zA-Z][\w:-]*)/.exec(piece);
            const tag = tagMatch?.[2]?.toLowerCase() ?? "";
            const closing = tagMatch?.[1] === "/";
            const selfClosing = /\/\s*>$/.test(piece) ||
                ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"].includes(tag);
            if (hiddenStack.length > 0) {
                if (closing) {
                    const index = hiddenStack.lastIndexOf(tag);
                    if (index >= 0)
                        hiddenStack.length = index;
                }
                else if (!selfClosing && tag !== "") {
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
                if (alt !== null)
                    tokens.push(decodeEntities(alt[1]));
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
                if (textBlockStack.length > 0)
                    pending += " ";
                else
                    flush();
                continue;
            }
            if (TEXT_BLOCK_TAGS.has(tag)) {
                flush();
                if (!closing && !selfClosing)
                    textBlockStack.push(tag);
                else if (closing) {
                    const index = textBlockStack.lastIndexOf(tag);
                    if (index >= 0)
                        textBlockStack.length = index;
                }
                continue;
            }
            if (tag === "a" && textBlockStack.length > 0)
                continue;
            // A <br> is a line break inside one text node (rich headings
            // break lines at accent boundaries): join with a space so
            // the token matches the scene's whole-string token.
            if (tag === "br") {
                pending += " ";
                continue;
            }
            if (!INLINE_TAGS.has(tag))
                flush();
            continue;
        }
        if (hiddenStack.length > 0)
            continue;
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
export function normaliseTokens(tokens) {
    return tokens
        .map((token) => token
        .replace(/[“”‘’]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^[—–-]\s+/, ""))
        .filter((token) => token !== "")
        .join("\n");
}
/** SHA-256 of the normalised token stream. */
export function hashTokens(tokens) {
    return sha256(normaliseTokens(tokens));
}
/** Heading levels (1-3) of an HTML fragment, in document order. */
export function extractHeadings(fragment) {
    const levels = [];
    for (const match of fragment.matchAll(/<h([123])[\s>]/gi)) {
        levels.push(Number(match[1]));
    }
    return levels;
}
/** Sane heading order: first heading is H1 and levels never skip. */
export function headingsOk(levels) {
    if (levels.length === 0)
        return true;
    if (levels[0] !== 1)
        return false;
    for (let i = 1; i < levels.length; i += 1) {
        if (levels[i] > levels[i - 1] + 1)
            return false;
    }
    return true;
}
/** [image count, images carrying an alt attribute, all covered]. */
export function extractAlt(fragment) {
    let images = 0;
    let withAlt = 0;
    for (const match of fragment.matchAll(/<img\b[^>]*>/gi)) {
        images += 1;
        if (/\balt="/i.test(match[0]))
            withAlt += 1;
    }
    return [images, withAlt, images === withAlt];
}
/** src URLs of resource-loading elements (img, video) in a fragment. */
export function extractResourceUrls(fragment) {
    const urls = [];
    for (const match of fragment.matchAll(/<(?:img|video)\b[^>]*\bsrc="([^"]*)"/gi)) {
        urls.push(decodeEntities(match[1]));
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
export function externalRequestCount(urls) {
    return new Set(urls.filter((url) => /^https?:\/\//i.test(url.trim()))).size;
}
/** Escape a JSON payload for an HTML comment (no `-->` breakouts). */
export function proofCommentPayload(json) {
    return json.replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}
/**
 * Escape a JSON payload for a single-quoted attribute value.
 * Single quotes keep the payload compact: JSON's many double
 * quotes need no escaping (a `&quot;` per quote would add ~5
 * bytes each). Only &, <, > and ' itself are escaped.
 */
export function proofMetaPayload(json) {
    return json
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/'/g, "&#39;");
}
export function proofCommentTag(json) {
    return `<!--kelik-proof:${proofCommentPayload(json)}-->`;
}
export function proofMetaTag(json) {
    return `<meta name="kelik-proof" content='${proofMetaPayload(json)}'>`;
}
/** Canonical proof JSON (sorted keys, compact). */
export function canonicalProofJson(proof) {
    return stableStringify(proof);
}
/** The canonical proof JSON with volatile fields zeroed (build-hash input). */
export function zeroedProofJson(proof) {
    return stableStringify({ ...proof, bytes: 0, gzip: 0, build: "0".repeat(64) });
}
/**
 * Normalise a document for build-hash computation: replace both
 * proof payloads with the zeroed canonical proof JSON.
 */
export function normaliseDocument(doc, proof) {
    const zeroed = zeroedProofJson(proof);
    return doc
        .replace(/<!--kelik-proof:[\s\S]*?-->/, () => proofCommentTag(zeroed))
        .replace(/<meta name="kelik-proof" content='[^']*'>/, () => proofMetaTag(zeroed));
}
/** Deterministic build hash of a document carrying `proof`. */
export function buildHashOf(doc, proof) {
    return sha256(normaliseDocument(doc, proof));
}
function parseProofJson(text) {
    if (text === null)
        return null;
    try {
        const parsed = JSON.parse(text);
        if (parsed === null || typeof parsed !== "object")
            return null;
        return parsed;
    }
    catch {
        return null;
    }
}
/** Extract the proof record(s) embedded in an emitted document. */
export function extractProof(doc) {
    const comment = /<!--kelik-proof:([\s\S]*?)-->/.exec(doc);
    const meta = /<meta name="kelik-proof" content='([^']*)'>/.exec(doc);
    const commentPayload = comment !== null ? comment[1] : null;
    const metaPayload = meta !== null ? decodeEntities(meta[1]) : null;
    return {
        fromComment: parseProofJson(commentPayload),
        fromMeta: parseProofJson(metaPayload),
        commentPayload,
        metaPayload,
    };
}
/**
 * Assemble a document with its proof record. The proof claims the
 * document's own size and gzip size, and the badge prints the size,
 * so assembly iterates to a fixed point: build with the current
 * proof/badge text, recompute both from the built document, and
 * repeat until neither changes. Hash fields have fixed length, so
 * this converges in a few iterations; the result is deterministic.
 */
export function assembleWithProof(options) {
    let proofJson = "";
    let badgeText = options.badge ? badgeTextFor(0) : null;
    let assembled = null;
    // The gzip claim is a fixed point of the compressed size, which
    // depends (weakly) on the claim's own digits; in rare cases the
    // iteration cycles between two neighbouring sizes. A `pad`
    // field of "0"s breaks such cycles deterministically: each
    // detected cycle lengthens the pad by one and restarts.
    let padLen = 0;
    const seenStates = new Set();
    for (let iteration = 0; iteration < 300; iteration += 1) {
        const built = options.build(badgeText, proofJson);
        const bytes = byteLen(built.doc);
        const visible = hashTokens(built.visibleTokens);
        const mirror = hashTokens(built.mirrorTokens);
        const levels = extractHeadings(built.a11yFragment);
        const proof = {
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
            budget: options.budgetBytes === null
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
        const proofBytes = byteLen(proofCommentTag(proofJson)) + byteLen(proofMetaTag(proofJson));
        const parts = { ...built.parts, proof: proofBytes };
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
        }
        else {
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
