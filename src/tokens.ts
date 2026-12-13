/**
 * Token definitions for the Kelik lexer.
 *
 * Kelik is a line-oriented language, so the token stream preserves line
 * structure: every line end produces a `Newline` token and the stream always
 * ends with a single `EOF` token. See docs/SPEC.md §3 for the full lexical
 * specification.
 */

import type { SourceSpan } from "./diagnostics.js";

export type TokenKind =
  | "Keyword"
  | "String"
  | "Boolean"
  | "Identifier"
  | "Newline"
  | "EOF";

export interface Token {
  kind: TokenKind;
  /**
   * Token text, normalized per kind:
   * - `Keyword`: the uppercase keyword, e.g. `"PAGE"` (input is
   *   case-insensitive; the canonical form is UPPERCASE).
   * - `Boolean`: `"TRUE"` or `"FALSE"`.
   * - `String`: the unescaped string content — surrounding quotes removed
   *   and `\"`, `\\`, `\n` escapes resolved.
   * - `Identifier`: the original source text, case preserved. The parser
   *   uppercases identifiers when comparing against commands, so an unknown
   *   word can be reported as an unknown command (KL3001) with its original
   *   spelling intact.
   * - `Newline`: `"\n"`.
   * - `EOF`: `""`.
   */
  value: string;
  span: SourceSpan;
}

/**
 * Every reserved word in Kelik v1.0, in canonical UPPERCASE form.
 *
 * A word whose uppercase form is in this set lexes as a `Keyword` token
 * (except `TRUE`/`FALSE`, which lex as `Boolean`); any other word lexes as
 * an `Identifier`. Keywords are reserved: they cannot be used as identifiers,
 * but the same keyword may serve different roles in different contexts
 * (e.g. `TEXT` is both a leaf command and a property name inside `LINK` and
 * `BUTTON` blocks; `WIDTH` is both an `IMAGE` property and a `STYLE`
 * property). Context, not the lexer, decides the role.
 */
export const KEYWORDS: ReadonlySet<string> = new Set([
  // Document structure
  "PAGE",
  "HEAD",
  "BODY",
  "STYLE",
  "SCRIPT",
  "END",
  // HEAD properties
  "TITLE",
  "DESCRIPTION",
  "LANGUAGE",
  "AUTHOR",
  "BUDGET",
  "BADGE",
  "TARGET",
  "EDIT",
  // Leaf text commands
  "H1",
  "H2",
  "H3",
  "P",
  "TEXT",
  "ITEM",
  "CODE",
  "CELL",
  // Container commands
  "HEADER",
  "NAV",
  "MAIN",
  "SECTION",
  "FOOTER",
  "DIV",
  "LIST",
  "TABLE",
  "SIDEBAR",
  "ROW",
  "COLUMNS",
  "CAROUSEL",
  // Effects (spec 3.11)
  "EFFECT",
  // FitLab interactions pack (spec 3.11)
  "COUNTER",
  "STEP",
  "STEPS",
  "MOSAIC",
  "SHOP",
  "LIVECONTENT",
  "PRODUCT",
  "ATTRIBUTE",
  "VARIATION",
  "SHIPPING",
  "TAX",
  "CHECKOUTFIELD",
  "FXRATE",
  "DISCOUNT",
  "CONSENT",
  "BACKTOTOP",
  "PEEK",
  "FULLBLEED",
  "CONTROLS",
  "MEGA",
  "SPLIT",
  "WORDS",
  "LIGHTBOX",
  "ONVIEW",
  "POSTER",
  "VIDEOBG",
  "VIDEOPOSTER",
  "VIDEOBYTES",
  "VIDEOBGALT",
  "AUTO",
  "PILLS",
  "HOVERREVEAL",
  "CARDOVERLAY",
  "FEATURED",
  "NEXTLABEL",
  "PREVLABEL",
  "PRIVACYURL",
  "PREFIX",
  "SUFFIX",
  "DURATION",
  "DECIMALS",
  "BYTES",
  // Property blocks and forms
  "IMAGE",
  "LINK",
  "BUTTON",
  "INPUT",
  "VIDEO",
  "FORM",
  "SLIDE",
  "CAPTION",
  "POSITION",
  // Property names (IMAGE / LINK / BUTTON / INPUT / VIDEO)
  "SOURCE",
  "ALT",
  "WIDTH",
  "HEIGHT",
  "URL",
  "ACTION",
  "TYPE",
  "NAME",
  "PLACEHOLDER",
  "REQUIRED",
  "ACTIVE",
  "VARIANT",
  // STYLE properties
  "BACKGROUND",
  "COLOR",
  "FONT",
  "SIZE",
  "RADIUS",
  "PADDING",
  "MARGIN",
  "ALIGN",
  "WEIGHT",
  "BORDER",
  "DISPLAY",
  "GAP",
  "LINEHEIGHT",
  "STICKY",
  "SHADOW",
  "LETTERSPACING",
  "TRANSFORM",
  "BACKGROUNDIMAGE",
  "OVERLAY",
  "BGALT",
  "MARGINTOP",
  "MARGINBOTTOM",
  "VISIBLE",
  // Kelik Data (spec 3.3): GitHub-backed tables, login, bound views
  "ACCOUNT",
  "LOGIN",
  "DATA",
  "GITHUB",
  "REPO",
  "FIELD",
  "PRIVATE",
  "SUBMIT",
  "DATATABLE",
  "DATAFORM",
  "DATASTATS",
  "EDITABLE",
  // Components + SQL backends (spec 3.8)
  "COMPONENT",
  "USE",
  "PROP",
  "MYSQL",
  "POSTGRES",
  // Local typed collections (spec 3.13)
  "LOCAL",
  // Booleans (lexed as Boolean tokens, listed here as reserved words)
  "TRUE",
  "FALSE",
]);
