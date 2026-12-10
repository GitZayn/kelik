/**
 * CSS generation.
 *
 * Lightweight rule (locked): the stylesheet contains ONLY rules for
 * elements actually present on the page, user declarations are merged
 * into the matching base rule instead of repeating selectors, and the
 * output is minified (no whitespace beyond what CSS requires).
 */

import type { ProgramNode, Prop } from "../ast.js";
import { walkBody } from "../ast.js";

/** Kelik STYLE property name -> CSS property name. */
const STYLE_PROPS: Record<string, string> = {
  BACKGROUND: "background",
  COLOR: "color",
  FONT: "font-family",
  SIZE: "font-size",
  RADIUS: "border-radius",
  PADDING: "padding",
  MARGIN: "margin",
  WIDTH: "width",
  HEIGHT: "height",
  ALIGN: "text-align",
  WEIGHT: "font-weight",
  BORDER: "border",
  DISPLAY: "display",
  GAP: "gap",
  LINEHEIGHT: "line-height",
};

/** Kelik element keyword -> CSS selector. */
const SELECTORS: Record<string, string> = {
  BUTTON: "button",
  LINK: "a",
  IMAGE: "img",
  INPUT: "input",
  FORM: "form",
  LIST: "ul",
  ITEM: "li",
  TEXT: "span",
  HEADER: "header",
  NAV: "nav",
  MAIN: "main",
  SECTION: "section",
  FOOTER: "footer",
  DIV: "div",
  TABLE: "table",
  VIDEO: "video",
  BODY: "body",
  H1: "h1",
  H2: "h2",
  H3: "h3",
  P: "p",
};

const FONT_STACK = "system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

/**
 * Reject CSS values that could break out of a declaration or smuggle
 * in behaviour. The semantic phase warns about these separately;
 * codegen drops them regardless so output is always safe.
 */
function isSafeValue(value: string): boolean {
  if (/[{};<>\n\r]/.test(value)) return false;
  const lower = value.toLowerCase();
  if (lower.includes("url(") || lower.includes("expression(")) return false;
  return true;
}

/** Collapse whitespace and remove spaces CSS does not need. */
function minifyValue(value: string): string {
  return value.trim().replace(/\s+/g, " ").replace(/\s*,\s*/g, ",");
}

/** Ordered map of CSS property -> value for one selector. */
type Decls = Map<string, string>;

function addDecl(decls: Decls, prop: string, value: string): void {
  // Map.set keeps the original position for existing keys, so a user
  // override replaces the base value without reordering the rule.
  decls.set(prop, value);
}

function applyProps(decls: Decls, props: Prop[]): void {
  for (const prop of props) {
    const cssProp = STYLE_PROPS[prop.name.toUpperCase()];
    if (!cssProp) continue;
    if (typeof prop.value !== "string") continue;
    const value = minifyValue(prop.value);
    if (!value || !isSafeValue(value)) continue;
    addDecl(decls, cssProp, value);
  }
}

function selectorFor(keyword: string): string | null {
  const mapped = SELECTORS[keyword.toUpperCase()];
  if (mapped) return mapped;
  const lower = keyword.toLowerCase();
  // Only plain tag-like selectors survive; anything else is dropped.
  return /^[a-z][a-z0-9]*$/.test(lower) ? lower : null;
}

export function generateCss(ast: ProgramNode): string {
  const page = ast.page;
  const bodyChildren = page?.body?.children ?? [];

  // Which elements does this page actually use?
  const used = new Set<string>();
  walkBody(bodyChildren, (node) => {
    if (node.kind === "Container") used.add(node.tag);
    else if (node.kind === "Form") used.add("FORM");
    else if (node.kind === "Leaf") used.add(node.tag);
    else used.add(node.kind.toUpperCase()); // Image/Link/Button/Input/Video
  });

  // Selector -> declarations, in emission order.
  const rules = new Map<string, Decls>();
  const rule = (selector: string): Decls => {
    let decls = rules.get(selector);
    if (!decls) {
      decls = new Map();
      rules.set(selector, decls);
    }
    return decls;
  };

  // Base rules — only for elements present (box-sizing + body always).
  addDecl(rule("*"), "box-sizing", "border-box");

  const bodyDecls = rule("body");
  addDecl(bodyDecls, "margin", "0");
  addDecl(bodyDecls, "font-family", FONT_STACK);
  addDecl(bodyDecls, "line-height", "1.6");

  if (used.has("HEADER") || used.has("MAIN") || used.has("FOOTER")) {
    const layout = rule("header,main,footer");
    addDecl(layout, "max-width", "1100px");
    addDecl(layout, "margin", "0 auto");
    addDecl(layout, "padding", "20px");
  }
  if (used.has("NAV") || used.has("LINK")) {
    const nav = rule("nav a");
    addDecl(nav, "margin-right", "16px");
    addDecl(nav, "text-decoration", "none");
  }
  if (used.has("BUTTON")) {
    const button = rule("button");
    addDecl(button, "border", "0");
    addDecl(button, "padding", "12px 22px");
    addDecl(button, "cursor", "pointer");
    addDecl(button, "font-size", "16px");
  }
  if (used.has("IMAGE")) {
    const img = rule("img");
    addDecl(img, "max-width", "100%");
    addDecl(img, "height", "auto");
  }
  if (used.has("FORM") || used.has("INPUT")) {
    const label = rule("form label");
    addDecl(label, "display", "block");
    addDecl(label, "margin", "12px 0 4px");
    const input = rule("form input");
    addDecl(input, "width", "100%");
    addDecl(input, "max-width", "420px");
    addDecl(input, "padding", "10px");
    addDecl(input, "border", "1px solid #ccc");
    addDecl(input, "border-radius", "6px");
  }

  // User styles: global props land on body, rules merge into the
  // matching base rule when one exists (fewer bytes than repeating
  // the selector), otherwise they open a new rule.
  const style = page?.style;
  if (style) {
    applyProps(bodyDecls, style.props);
    for (const styleRule of style.rules) {
      const selector = selectorFor(styleRule.selector);
      if (!selector) continue;
      applyProps(rule(selector), styleRule.props);
    }
  }

  let css = "";
  for (const [selector, decls] of rules) {
    if (decls.size === 0) continue;
    css += `${selector}{`;
    let first = true;
    for (const [prop, value] of decls) {
      css += `${first ? "" : ";"}${prop}:${value}`;
      first = false;
    }
    css += "}";
  }
  return css;
}
