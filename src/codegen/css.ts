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
  SIDEBAR: "aside",
  ROW: "tr",
  CELL: "td",
  CODE: "pre",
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

  // Style-rule lookup (for theme values the base rules depend on).
  const styleRules = new Map<string, Prop[]>();
  for (const rule of page?.style?.rules ?? []) {
    styleRules.set(rule.selector.toUpperCase(), rule.props);
  }
  const ruleValue = (selector: string, name: string): string | undefined => {
    const prop = styleRules
      .get(selector)
      ?.find((p) => p.name.toUpperCase() === name);
    return prop && typeof prop.value === "string" ? prop.value : undefined;
  };
  const btnBg = ruleValue("BUTTON", "BACKGROUND") ?? "#0b57d0";
  const linkColor = ruleValue("LINK", "COLOR") ?? "#0b57d0";

  // Which elements does this page actually use?
  const used = new Set<string>();
  let darkButton = false;
  walkBody(bodyChildren, (node) => {
    if (node.kind === "Container") used.add(node.tag);
    else if (node.kind === "Form") used.add("FORM");
    else if (node.kind === "Leaf") used.add(node.tag);
    else used.add(node.kind.toUpperCase()); // Image/Link/Button/Input/Video
    if (node.kind === "Button") {
      const variant = node.props.find((p) => p.name.toUpperCase() === "VARIANT");
      if (
        variant &&
        typeof variant.value === "string" &&
        variant.value.trim().toLowerCase() === "dark"
      ) {
        darkButton = true;
      }
    }
  });

  // Selector -> declarations, in emission order.
  const rules = new Map<string, Decls>();
  /** Complete CSS fragments (media queries) appended after the rules. */
  const rawRules: string[] = [];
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
    if (darkButton) {
      const dark = rule("button.dark");
      addDecl(dark, "background", "#282A35");
      addDecl(dark, "color", "#fff");
    }
  }
  if (used.has("SIDEBAR")) {
    const sbWidth = ruleValue("SIDEBAR", "WIDTH") ?? "250px";
    const aside = rule("aside");
    addDecl(aside, "width", sbWidth);
    addDecl(aside, "float", "left");
    addDecl(aside, "background", ruleValue("SIDEBAR", "BACKGROUND") ?? "#E7E9EB");
    addDecl(aside, "padding", "18px 0");
    const asideH3 = rule("aside h3");
    addDecl(asideH3, "padding", "8px 20px");
    addDecl(asideH3, "margin", "0");
    const asideA = rule("aside a");
    addDecl(asideA, "display", "block");
    addDecl(asideA, "padding", "7px 20px");
    addDecl(asideA, "text-decoration", "none");
    addDecl(asideA, "color", "inherit");
    const asideActive = rule("aside a.active");
    addDecl(asideActive, "background", btnBg);
    addDecl(asideActive, "color", "#fff");
    if (used.has("MAIN")) {
      const main = rule("main");
      const px = parseFloat(sbWidth);
      addDecl(main, "margin-left", Number.isFinite(px) ? `${px + 20}px` : "270px");
    }
    // Media queries need nested braces, so they are emitted raw.
    rawRules.push(
      `@media(max-width:760px){aside{width:100%;float:none}main{margin-left:0}}`,
    );
  }
  if (used.has("CODE")) {
    const pre = rule("pre");
    addDecl(pre, "background", ruleValue("CODE", "BACKGROUND") ?? "#fff");
    addDecl(pre, "border-left", `5px solid ${linkColor}`);
    addDecl(pre, "padding", "16px 18px");
    addDecl(pre, "overflow-x", "auto");
    addDecl(pre, "font-family", "Consolas,'Courier New',monospace");
    addDecl(pre, "line-height", "1.6");
  }
  if (used.has("TABLE")) {
    const table = rule("table");
    addDecl(table, "border-collapse", "collapse");
    addDecl(table, "width", "100%");
    const th = rule("th");
    addDecl(th, "background", btnBg);
    addDecl(th, "color", "#fff");
    addDecl(th, "text-align", "left");
    addDecl(th, "padding", "10px 14px");
    const td = rule("td");
    addDecl(td, "padding", "10px 14px");
    addDecl(td, "border-bottom", "1px solid #ddd");
    const zebra = rule("tr:nth-child(even) td");
    addDecl(zebra, "background", "#F1F1F1");
  }
  if (used.has("SECTION") && ruleValue("SECTION", "BACKGROUND")) {
    const section = rule("section");
    addDecl(section, "padding", "16px 20px");
    addDecl(section, "border-radius", ruleValue("SECTION", "RADIUS") ?? "6px");
    addDecl(section, "margin", "16px 0");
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

  // Proof badge (HEAD BADGE TRUE): one small footer rule, emitted
  // only when the badge is rendered — zero cost otherwise.
  const badgeProp = page?.head?.props.find((p) => p.name.toUpperCase() === "BADGE");
  const badgeOn =
    badgeProp !== undefined &&
    (badgeProp.value === true ||
      (typeof badgeProp.value === "string" && badgeProp.value.trim().toUpperCase() === "TRUE"));
  if (badgeOn) {
    const badge = rule(".kelik-badge");
    addDecl(badge, "text-align", "center");
    addDecl(badge, "padding", "18px");
    addDecl(badge, "font-size", "13px");
    const badgeLink = rule(".kelik-badge a");
    addDecl(badgeLink, "color", "inherit");
  }

  // User styles: global props land on body, rules merge into the
  // matching base rule when one exists (fewer bytes than repeating
  // the selector), otherwise they open a new rule.
  const style = page?.style;
  if (style) {
    applyProps(bodyDecls, style.props);
    // A HEADER with a BACKGROUND is a full-width band: drop the
    // centred-column constraint from the layout rule for <header>.
    if (ruleValue("HEADER", "BACKGROUND")) {
      const header = rule("header");
      addDecl(header, "max-width", "none");
      addDecl(header, "margin", "0");
      addDecl(header, "display", "flex");
      addDecl(header, "align-items", "center");
      addDecl(header, "flex-wrap", "wrap");
      addDecl(header, "gap", "8px 26px");
      const headerH1 = rule("header h1");
      addDecl(headerH1, "font-size", "28px");
      addDecl(headerH1, "margin", "0");
      const headerNav = rule("header nav");
      addDecl(headerNav, "margin-left", "auto");
      const headerA = rule("header a");
      addDecl(headerA, "color", "inherit");
      addDecl(headerA, "text-decoration", "none");
    }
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
  for (const raw of rawRules) css += raw;
  return css;
}
