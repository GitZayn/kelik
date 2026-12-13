/**
 * Global custom CSS (site-wide, one place): the owner's own CSS
 * for the whole website — utility classes like `.flex-row` /
 * `.flex-col`, element rules, media queries — edited in Studio
 * under Appearance → Customizer / Global Styles and stored in
 * the project state (`siteTools.globalStyles.customCss`).
 *
 * Applying stamps the CSS into source as repeatable HEAD
 * `GLOBALCSS` lines (one CSS line per prop, so the source stays
 * readable and diffable): into the shared layout HEAD when the
 * site has a layout (every page inherits it), otherwise into
 * every page HEAD. Compilation then emits it verbatim in a
 * `<style data-kelik-global-css>` block AFTER Kelik's generated
 * CSS on every compiled page — which is also what the Builder
 * canvas preview loads, so preview and published page match.
 *
 * Raw CSS is the owner's, so Kelik does not pretend to verify
 * what it does to contrast or layout: the proof record claims
 * it as unverified (byte count + hash, recomputed by
 * `kelik verify` from the emitted style block). What IS refused,
 * in plain language, is anything that loads code/styles from
 * elsewhere or can break out of the style block: @import,
 * external url()s, javascript:/vbscript:/data:text/html URLs,
 * expression()/behavior/-moz-binding, `</style>`/markup, and
 * secret-key shapes (shipped CSS is published CSS).
 */
import { forbiddenCustomCode } from "./custom.js";
/** Size cap for the site-wide CSS (characters). */
export const GLOBAL_CSS_MAX = 20000;
/**
 * The default global CSS every site ships with (shown in Studio
 * above the owner's CSS box). The compiler emits only the
 * classes a page actually uses — container/flex/col utilities
 * via utility-classes.ts, with these widths and Kelik's
 * breakpoints (mobile ≤760px, tablet 761–1024px, desktop
 * >1024px) — and the owner's global CSS is emitted after it,
 * so any rule below can be overridden from the CSS box, e.g.
 * `.container { max-width: 900px; }`.
 */
export const DEFAULT_GLOBAL_CSS = `/* Default global CSS (shipped with every site; only the
   classes a page uses are emitted). Your CSS below overrides
   any of it. Breakpoints: mobile up to 760px, tablet
   761-1024px, desktop over 1024px. */
.container {
  width: 100%;
  max-width: 1140px; /* desktop */
  margin-left: auto;
  margin-right: auto;
  padding-left: 24px;
  padding-right: 24px;
}
@media (min-width: 761px) and (max-width: 1024px) {
  .container { max-width: 720px; } /* tablet */
}
@media (max-width: 760px) {
  .container {
    max-width: 100%; /* mobile */
    padding-left: 16px;
    padding-right: 16px;
  }
}
.container-fluid {
  width: 100%;
  margin-left: auto;
  margin-right: auto;
  padding-left: 24px;
  padding-right: 24px;
}
@media (max-width: 760px) {
  .container-fluid { padding-left: 16px; padding-right: 16px; }
}
.flex-row { display: flex; flex-direction: row; flex-wrap: wrap; }
.flex-col { display: flex; flex-direction: column; }
.row { display: flex; flex-wrap: wrap; }
/* Columns: .col-1 ... .col-12 are N/12 of the row (desktop),
   .col-md-N applies at tablet widths, .col-sm-N at mobile.
   Example: class="col-8 col-md-6 col-sm-12" */`;
/** The site-wide CSS declared in HEAD, or "" when none. */
export function globalCssFromAst(ast) {
    const props = ast.page?.head?.props ?? [];
    return props
        .filter((p) => p.name === "GLOBALCSS" && typeof p.value === "string")
        .map((p) => p.value)
        .join("\n")
        .trim();
}
/** The site-wide CSS from a kelik.json text ("" when absent). */
export function globalCssFromConfigJson(raw) {
    if (!raw)
        return "";
    try {
        const config = JSON.parse(raw);
        const siteTools = config.siteTools;
        const globalStyles = siteTools?.globalStyles;
        return typeof globalStyles?.customCss === "string" ? globalStyles.customCss : "";
    }
    catch {
        return "";
    }
}
/** HEAD lines for a CSS text (one GLOBALCSS prop per CSS line). */
export function globalCssLines(css, indent = "    ") {
    const text = css.replace(/\r\n?/g, "\n").trim();
    if (text === "")
        return [];
    return text
        .split("\n")
        .map((line) => `${indent}GLOBALCSS "${line.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`);
}
const GLOBAL_CSS_LINE = /^\s*GLOBALCSS\s+"/;
/**
 * Stamp (or, with empty CSS, remove) the site-wide CSS in one
 * page/layout source. Existing GLOBALCSS lines are replaced;
 * a HEAD block is created after PAGE/LAYOUT when missing and
 * there is CSS to stamp. Everything else is preserved.
 */
export function applyGlobalCssToSource(source, css) {
    const kept = source.split("\n").filter((l) => !GLOBAL_CSS_LINE.test(l));
    const extra = globalCssLines(css);
    if (extra.length === 0)
        return kept.join("\n");
    const headStart = kept.findIndex((l) => /^\s*HEAD\s*$/.test(l));
    if (headStart === -1) {
        const opener = kept.findIndex((l) => /^\s*(PAGE|LAYOUT)\b/.test(l));
        kept.splice(opener === -1 ? 0 : opener + 1, 0, "  HEAD", ...extra, "  END");
        return kept.join("\n");
    }
    let depth = 0;
    let end = -1;
    for (let i = headStart; i < kept.length; i += 1) {
        const line = kept[i];
        if (/^\s*(HEAD|STYLE|BODY|PAGE|LAYOUT|SECTION|HEADER|FOOTER|MAIN|DIV|FORM|SHOP|DATA|ACCOUNT|BUSINESS|STYLES|COMPONENT)\b/.test(line) && !/^\s*END\b/.test(line))
            depth += 1;
        if (/^\s*END\b/.test(line)) {
            depth -= 1;
            if (depth === 0) {
                end = i;
                break;
            }
        }
    }
    kept.splice(end === -1 ? kept.length : end, 0, ...extra);
    return kept.join("\n");
}
/** Read the stamped CSS back out of a page/layout source. */
export function globalCssFromSource(source) {
    const out = [];
    for (const line of source.split("\n")) {
        const m = /^\s*GLOBALCSS\s+"((?:\\.|[^"\\])*)"\s*$/.exec(line);
        if (!m)
            continue;
        out.push(m[1].replace(/\\(.)/g, "$1"));
    }
    return out.join("\n").trim();
}
/**
 * Detection copy: comments removed and CSS escapes decoded, so
 * `@\69mport` or `url(\6a avascript:…)` cannot slip past the
 * checks below. Strings are kept (a url() inside a string is
 * still refused — plain and predictable beats clever).
 */
function detectionCopy(css) {
    let out = "";
    let i = 0;
    while (i < css.length) {
        if (css.startsWith("/*", i)) {
            const end = css.indexOf("*/", i + 2);
            i = end === -1 ? css.length : end + 2;
            out += " ";
            continue;
        }
        out += css[i];
        i += 1;
    }
    return out
        .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex) => String.fromCodePoint(Math.min(0x10ffff, parseInt(hex, 16))))
        .replace(/\\(.)/g, "$1")
        .toLowerCase();
}
/** Brace/paren/quote/comment balance, with the line it breaks on. */
function balanceProblem(css) {
    let depth = 0;
    let parens = 0;
    let quote = "";
    let line = 1;
    for (let i = 0; i < css.length; i += 1) {
        const ch = css[i];
        if (ch === "\n")
            line += 1;
        if (quote !== "") {
            if (ch === "\\")
                i += 1;
            else if (ch === quote)
                quote = "";
            continue;
        }
        if (css.startsWith("/*", i)) {
            const end = css.indexOf("*/", i + 2);
            if (end === -1)
                return `A comment starting on line ${line} is never closed — add */ to close it.`;
            line += css.slice(i, end).split("\n").length - 1;
            i = end + 1;
            continue;
        }
        if (ch === '"' || ch === "'")
            quote = ch;
        else if (ch === "{")
            depth += 1;
        else if (ch === "}") {
            depth -= 1;
            if (depth < 0)
                return `There is a closing } on line ${line} with no opening { before it — remove it or add the missing rule.`;
        }
        else if (ch === "(")
            parens += 1;
        else if (ch === ")")
            parens = Math.max(0, parens - 1);
    }
    if (quote !== "")
        return `A quote is never closed — check for a missing ${quote} in your CSS.`;
    if (depth > 0)
        return "A rule is never closed — every { needs a matching }.";
    if (parens > 0)
        return "A bracket is never closed — every ( needs a matching ).";
    return null;
}
/**
 * Plain-language validation. Empty array = safe to save/ship.
 * The same rules run in Studio (before saving), in the compiler
 * (KL3183, for hand-written GLOBALCSS lines) and therefore on
 * every publish.
 */
export function validateGlobalCss(css) {
    const problems = [];
    const text = css.trim();
    if (text === "")
        return problems;
    if (css.length > GLOBAL_CSS_MAX) {
        problems.push(`The global CSS is too long (${css.length} characters, max ${GLOBAL_CSS_MAX}) — split site-wide rules here and page-specific rules into the Builder's per-page custom CSS.`);
    }
    const detect = detectionCopy(css);
    if (/@import\b/.test(detect)) {
        problems.push("@import is refused — it loads styles from elsewhere, which slows every page and Kelik cannot verify. Paste the rules directly into this box instead.");
    }
    if (/\b(?:javascript|vbscript)\s*:/.test(detect) || /data\s*:\s*text\/html/.test(detect)) {
        problems.push("javascript: (and similar script) URLs are refused in CSS — remove that line; CSS here is for styling only.");
    }
    if (/expression\s*\(|behavior\s*:|-moz-binding/.test(detect)) {
        problems.push("expression(), behavior: and -moz-binding are refused — they run script from CSS. Use plain styling rules instead.");
    }
    if (/<\s*\/?\s*(?:style|script)\b|<!--/.test(detect)) {
        problems.push("HTML tags are refused in the CSS box — write CSS rules only, like .flex-row { display: flex; }.");
    }
    for (const m of detect.matchAll(/url\(\s*['"]?\s*([^)'"\s]+)/g)) {
        const url = m[1];
        if (/^(?:https?:)?\/\//.test(url)) {
            problems.push(`External files in url(${url}) are refused — they slow every page and Kelik cannot verify them. Upload the file to the site and use its local path instead.`);
            break;
        }
        if (url.startsWith("data:") && !/^data:(?:image\/|font\/|application\/(?:font|x-font))/.test(url)) {
            problems.push("Only image/font data: URLs are allowed in CSS — remove that url() line.");
            break;
        }
    }
    const secret = forbiddenCustomCode(css);
    if (secret !== null && !/javascript:|vbscript:|data:text\/html/.test(secret)) {
        problems.push(`The CSS contains ${secret} — shipped CSS is public, so remove it and rotate/revoke it now.`);
    }
    const balance = balanceProblem(css);
    if (balance !== null)
        problems.push(balance);
    return problems;
}
/** FNV-1a hash (hex) — stable across Node and browser builds. */
export function globalCssHash(css) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < css.length; i += 1) {
        hash ^= css.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
}
export function globalCssClaim(ast) {
    const css = globalCssFromAst(ast);
    if (css === "")
        return undefined;
    return {
        bytes: new TextEncoder().encode(css).length,
        hash: globalCssHash(css),
        unverified: true,
    };
}
/** The emitted style block (empty string when no global CSS). */
export function globalCssStyleTag(ast) {
    const css = globalCssFromAst(ast);
    if (css === "")
        return "";
    // Semantic analysis (KL3183) has already refused anything that
    // could break out of the style block; emit verbatim.
    return `<style data-kelik-global-css>${css}</style>`;
}
//# sourceMappingURL=global-css.js.map