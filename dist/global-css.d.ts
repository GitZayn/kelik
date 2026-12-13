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
import type { ProgramNode } from "./ast.js";
/** Size cap for the site-wide CSS (characters). */
export declare const GLOBAL_CSS_MAX = 20000;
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
export declare const DEFAULT_GLOBAL_CSS = "/* Default global CSS (shipped with every site; only the\n   classes a page uses are emitted). Your CSS below overrides\n   any of it. Breakpoints: mobile up to 760px, tablet\n   761-1024px, desktop over 1024px. */\n.container {\n  width: 100%;\n  max-width: 1140px; /* desktop */\n  margin-left: auto;\n  margin-right: auto;\n  padding-left: 24px;\n  padding-right: 24px;\n}\n@media (min-width: 761px) and (max-width: 1024px) {\n  .container { max-width: 720px; } /* tablet */\n}\n@media (max-width: 760px) {\n  .container {\n    max-width: 100%; /* mobile */\n    padding-left: 16px;\n    padding-right: 16px;\n  }\n}\n.container-fluid {\n  width: 100%;\n  margin-left: auto;\n  margin-right: auto;\n  padding-left: 24px;\n  padding-right: 24px;\n}\n@media (max-width: 760px) {\n  .container-fluid { padding-left: 16px; padding-right: 16px; }\n}\n.flex-row { display: flex; flex-direction: row; flex-wrap: wrap; }\n.flex-col { display: flex; flex-direction: column; }\n.row { display: flex; flex-wrap: wrap; }\n/* Columns: .col-1 ... .col-12 are N/12 of the row (desktop),\n   .col-md-N applies at tablet widths, .col-sm-N at mobile.\n   Example: class=\"col-8 col-md-6 col-sm-12\" */";
/** The site-wide CSS declared in HEAD, or "" when none. */
export declare function globalCssFromAst(ast: ProgramNode): string;
/** The site-wide CSS from a kelik.json text ("" when absent). */
export declare function globalCssFromConfigJson(raw: string | null): string;
/** HEAD lines for a CSS text (one GLOBALCSS prop per CSS line). */
export declare function globalCssLines(css: string, indent?: string): string[];
/**
 * Stamp (or, with empty CSS, remove) the site-wide CSS in one
 * page/layout source. Existing GLOBALCSS lines are replaced;
 * a HEAD block is created after PAGE/LAYOUT when missing and
 * there is CSS to stamp. Everything else is preserved.
 */
export declare function applyGlobalCssToSource(source: string, css: string): string;
/** Read the stamped CSS back out of a page/layout source. */
export declare function globalCssFromSource(source: string): string;
/**
 * Plain-language validation. Empty array = safe to save/ship.
 * The same rules run in Studio (before saving), in the compiler
 * (KL3183, for hand-written GLOBALCSS lines) and therefore on
 * every publish.
 */
export declare function validateGlobalCss(css: string): string[];
/** FNV-1a hash (hex) — stable across Node and browser builds. */
export declare function globalCssHash(css: string): string;
export interface GlobalCssClaim {
    /** UTF-8 byte size of the emitted CSS. */
    bytes: number;
    /** FNV-1a hash of the emitted CSS text. */
    hash: string;
    /** Raw owner CSS: Kelik claims its presence, not its effect. */
    unverified: true;
}
export declare function globalCssClaim(ast: ProgramNode): GlobalCssClaim | undefined;
/** The emitted style block (empty string when no global CSS). */
export declare function globalCssStyleTag(ast: ProgramNode): string;
