/**
 * CSS generation.
 *
 * Lightweight rule (locked): the stylesheet contains ONLY rules for
 * elements actually present on the page, user declarations are merged
 * into the matching base rule instead of repeating selectors, and the
 * output is minified (no whitespace beyond what CSS requires).
 */

import type { BodyNode, ProgramNode, Prop } from "../ast.js";
import { walkBody } from "../ast.js";
import { DATA_CSS } from "../data/runtime.js";

/** Kelik STYLE property name -> CSS property name. */
const STYLE_PROPS: Record<string, string> = {
  BACKGROUND: "background",
  COLOR: "color",
  FONT: "font-family",
  SIZE: "font-size",
  RADIUS: "border-radius",
  PADDING: "padding",
  MARGIN: "margin",
  MARGINTOP: "margin-top",
  MARGINBOTTOM: "margin-bottom",
  WIDTH: "width",
  HEIGHT: "height",
  ALIGN: "text-align",
  WEIGHT: "font-weight",
  BORDER: "border",
  DISPLAY: "display",
  GAP: "gap",
  LINEHEIGHT: "line-height",
  LETTERSPACING: "letter-spacing",
  TRANSFORM: "text-transform",
};

/** SHADOW preset -> box-shadow value (spec 3.0). */
const SHADOW_CSS: Record<string, string> = {
  card: "0 12px 34px rgba(0,0,0,0.35)",
  soft: "0 6px 18px rgba(0,0,0,0.18)",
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
  COLUMNS: ".cols",
  CAROUSEL: ".car",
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

function applyProps(decls: Decls, props: Prop[], opts: { global?: boolean; selector?: string } = {}): void {
  for (const prop of props) {
    const name = prop.name.toUpperCase();
    if (typeof prop.value !== "string") continue;
    const value = minifyValue(prop.value);
    if (!value || !isSafeValue(value)) continue;
    // Page-level WIDTH is the content column, not a body width (3.0).
    if (opts.global && name === "WIDTH") continue;
    if (name === "SHADOW") {
      const shadow = SHADOW_CSS[value.toLowerCase()];
      if (shadow) addDecl(decls, "box-shadow", shadow);
      continue;
    }
    if (name === "STICKY") {
      if (opts.selector === "HEADER" && value.toLowerCase() === "true") {
        addDecl(decls, "position", "sticky");
        addDecl(decls, "top", "0");
        addDecl(decls, "z-index", "50");
      }
      continue;
    }
    const cssProp = STYLE_PROPS[name];
    if (!cssProp) continue;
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
  let outlineButton = false;
  let pillButton = false;
  let pillLink = false;
  let headerBand = ruleValue("HEADER", "BACKGROUND") !== undefined;
  let headerSticky = (ruleValue("HEADER", "STICKY") ?? "").trim().toLowerCase() === "true";
  let bgImage = false;
  let bandSection = false;
  walkBody(bodyChildren, (node) => {
    if (node.kind === "Container") {
      used.add(node.tag);
      const props = node.props ?? [];
      const has = (name: string): boolean =>
        props.some((p) => p.name.toUpperCase() === name);
      if (node.tag === "HEADER" && has("BACKGROUND")) headerBand = true;
      if (
        node.tag === "HEADER" &&
        props.some(
          (p) =>
            p.name.toUpperCase() === "STICKY" &&
            typeof p.value === "string" &&
            p.value.trim().toLowerCase() === "true",
        )
      ) {
        headerSticky = true;
      }
      if (has("BACKGROUNDIMAGE")) bgImage = true;
      if (node.tag === "SECTION" && has("BACKGROUND")) bandSection = true;
    } else if (node.kind === "Form") used.add("FORM");
    else if (node.kind === "Leaf") used.add(node.tag);
    else used.add(node.kind.toUpperCase()); // Image/Link/Button/Input/Video/Slide
    if (node.kind === "Button") {
      const variant = node.props.find((p) => p.name.toUpperCase() === "VARIANT");
      if (variant && typeof variant.value === "string") {
        const v = variant.value.trim().toLowerCase();
        if (v === "dark") darkButton = true;
        if (v === "outline") outlineButton = true;
        if (v === "pill") pillButton = true;
      }
    }
    if (node.kind === "Link") {
      if (node.props.some((p) => p.name.toUpperCase() === "BACKGROUND")) pillLink = true;
    }
  });
  for (const rule of page?.style?.rules ?? []) {
    if (rule.props.some((p) => p.name.toUpperCase() === "BACKGROUNDIMAGE")) bgImage = true;
  }
  if (ruleValue("SECTION", "BACKGROUND")) bandSection = true;

  // Content column width (spec 3.0): page-level STYLE WIDTH, 860 default.
  const globalWidth = page?.style?.props.find((p) => p.name.toUpperCase() === "WIDTH");
  const cwParsed =
    globalWidth && typeof globalWidth.value === "string" ? parseFloat(globalWidth.value) : NaN;
  const contentWidth =
    Number.isFinite(cwParsed) && cwParsed >= 480 && cwParsed <= 1600 ? Math.round(cwParsed) : 860;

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

  // Content column (spec 3.0): bands span the viewport; their
  // content (and loose page content) sits in a centred .wrap.
  if (bodyChildren.length > 0) {
    const wrap = rule(".wrap");
    addDecl(wrap, "max-width", `${contentWidth}px`);
    addDecl(wrap, "margin", "0 auto");
    addDecl(wrap, "padding", "0 20px");
  }
  if (used.has("COLUMNS")) {
    const cols = rule(".cols");
    addDecl(cols, "display", "grid");
    rawRules.push(
      `@media(max-width:759px){.cols{grid-template-columns:1fr!important}.cols-2m{grid-template-columns:1fr 1fr!important}.cols-flow{display:flex;flex-wrap:wrap}.cols-flow>*{flex:0 1 auto;max-width:100%}}`,
    );
  }
  // Spec 3.1 mobile chrome: hamburger menu, sidebar Chapters
  // toggle, call bar, scrollable nav strips. Toggles are
  // visually-hidden checkboxes (keyboard-focusable) with styled
  // labels; desktop always shows the nav/sidebar links.
  if (used.has("HEADER") || used.has("SIDEBAR")) {
    const tgl = rule(".k-tgl");
    addDecl(tgl, "position", "absolute");
    addDecl(tgl, "opacity", "0");
    addDecl(tgl, "width", "1px");
    addDecl(tgl, "height", "1px");
    addDecl(tgl, "overflow", "hidden");
  }
  if (used.has("HEADER")) {
    const mnavB = rule(".k-mnav-b");
    addDecl(mnavB, "display", "none");
    rawRules.push(
      `@media(max-width:759px){.k-mnav-b{display:inline-flex;align-items:center;justify-content:center;width:46px;height:46px;border:1px solid rgba(127,127,127,.45);border-radius:12px;cursor:pointer;order:3;margin-left:auto;flex:none}.k-tgl:focus-visible+.k-mnav-b{outline:3px solid #0b57d0;outline-offset:2px}header .wrap{flex-wrap:wrap;gap:6px 14px}header h1{font-size:clamp(16px,4.6vw,28px)!important;min-width:0;flex:0 1 auto;letter-spacing:0}header .wrap>div{order:4;flex-basis:100%}header .wrap>img{order:1}header .wrap>h1{order:2}header a.pill{order:2;padding:8px 14px;min-height:40px;font-size:14px}header nav.k-mnav{display:none;order:4;flex-basis:100%;flex-direction:column;align-items:stretch;margin:6px 0 4px}header nav.k-mnav a{display:block;padding:12px 10px;margin:0;border-top:1px solid rgba(127,127,127,.25)}header .k-tgl:checked~nav.k-mnav{display:flex}}`,
    );
    // Non-header nav strips scroll horizontally on mobile
    // instead of wrapping raggedly (spec 3.1).
    rawRules.push(
      `@media(max-width:759px){nav:not(.k-mnav):not(.callbar){display:flex;flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}nav:not(.k-mnav):not(.callbar) a{flex:none}}`,
    );
  }
  if (used.has("CALLBAR")) {
    const cb = rule(".callbar");
    addDecl(cb, "display", "none");
    rawRules.push(
      `@media(max-width:759px){.callbar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:60;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:rgba(4,12,32,.96)}.callbar a,.callbar button{flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:50px;border-radius:14px;font-weight:700;text-decoration:none}body{padding-bottom:86px}}`,
    );
  }
  if (used.has("CAROUSEL")) {
    const carTrack = rule(".car-track");
    addDecl(carTrack, "display", "flex");
    addDecl(carTrack, "gap", "18px");
    addDecl(carTrack, "overflow-x", "auto");
    addDecl(carTrack, "scroll-snap-type", "x mandatory");
    addDecl(carTrack, "scrollbar-width", "none");
    addDecl(carTrack, "padding-bottom", "14px");
    const carFigure = rule(".car figure");
    addDecl(carFigure, "flex", "0 0 calc((100% - (var(--pv,1) - 1)*18px)/var(--pv,1))");
    addDecl(carFigure, "scroll-snap-align", "start");
    addDecl(carFigure, "margin", "0");
    addDecl(carFigure, "min-width", "0");
    const carImg = rule(".car figure img");
    addDecl(carImg, "border-radius", "14px");
    const carCap = rule(".car figcaption");
    addDecl(carCap, "padding", "12px 4px 0");
    const carCtl = rule(".car-ctl");
    addDecl(carCtl, "display", "flex");
    addDecl(carCtl, "align-items", "center");
    addDecl(carCtl, "gap", "14px");
    addDecl(carCtl, "margin-top", "6px");
    const carBtn = rule(".car-prev,.car-next");
    addDecl(carBtn, "width", "48px");
    addDecl(carBtn, "height", "48px");
    addDecl(carBtn, "border-radius", "50%");
    addDecl(carBtn, "border", "1px solid #999");
    addDecl(carBtn, "background", "transparent");
    addDecl(carBtn, "color", "inherit");
    addDecl(carBtn, "font-size", "22px");
    addDecl(carBtn, "cursor", "pointer");
    const carDots = rule(".car-dots");
    addDecl(carDots, "display", "flex");
    addDecl(carDots, "gap", "8px");
    addDecl(carDots, "flex", "1");
    addDecl(carDots, "justify-content", "center");
    const carDot = rule(".car-dot");
    addDecl(carDot, "width", "12px");
    addDecl(carDot, "height", "12px");
    addDecl(carDot, "border-radius", "50%");
    addDecl(carDot, "border", "0");
    addDecl(carDot, "padding", "0");
    addDecl(carDot, "background", "#999");
    addDecl(carDot, "cursor", "pointer");
    const carDotActive = rule(".car-dot.active");
    addDecl(carDotActive, "background", btnBg);
    rawRules.push(`@media(max-width:759px){.car figure{flex-basis:100%}}`);
  }
  if (pillLink) {
    const pill = rule("a.pill");
    addDecl(pill, "display", "inline-flex");
    addDecl(pill, "align-items", "center");
    addDecl(pill, "justify-content", "center");
    addDecl(pill, "padding", "12px 22px");
    addDecl(pill, "border-radius", "999px");
    addDecl(pill, "text-decoration", "none");
    addDecl(pill, "font-weight", "700");
    addDecl(pill, "min-height", "48px");
    addDecl(pill, "text-align", "center");
  }
  if (bgImage) {
    const bgsec = rule(".k-bgsec");
    addDecl(bgsec, "position", "relative");
    addDecl(bgsec, "overflow", "hidden");
    const kbg = rule(".k-bg");
    addDecl(kbg, "position", "absolute");
    addDecl(kbg, "inset", "0");
    addDecl(kbg, "width", "100%");
    addDecl(kbg, "height", "100%");
    addDecl(kbg, "object-fit", "cover");
    const kov = rule(".k-ov");
    addDecl(kov, "position", "absolute");
    addDecl(kov, "inset", "0");
    const bgWrap = rule(".k-bgsec>.wrap");
    addDecl(bgWrap, "position", "relative");
  }
  // Responsive heading scale (spec 3.0): large display headings
  // shrink on narrow screens, matching the canvas target.
  {
    const scaled: string[] = [];
    for (const [sel, tag] of [["h1", "H1"], ["h2", "H2"]] as const) {
      const size = ruleValue(tag, "SIZE");
      const px = size ? parseFloat(size) : NaN;
      if (Number.isFinite(px) && px > 40) {
        scaled.push(`${sel}{font-size:${Math.max(20, Math.round(px * 0.55))}px}`);
      }
    }
    if (scaled.length > 0) rawRules.push(`@media(max-width:759px){${scaled.join("")}}`);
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
    addDecl(button, "min-height", "48px");
    addDecl(button, "cursor", "pointer");
    addDecl(button, "font-size", "16px");
    if (darkButton) {
      const dark = rule("button.dark");
      addDecl(dark, "background", "#282A35");
      addDecl(dark, "color", "#fff");
    }
    if (outlineButton) {
      const outline = rule("button.outline");
      addDecl(outline, "background", "transparent");
      addDecl(outline, "border", `2px solid ${btnBg}`);
      addDecl(outline, "color", btnBg);
    }
    if (pillButton) {
      const pill = rule("button.pill");
      addDecl(pill, "border-radius", "999px");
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
    const sbB = rule(".k-sb-b");
    addDecl(sbB, "display", "none");
    rawRules.push(
      `@media(max-width:759px){aside{width:100%;float:none;padding:0}main{margin-left:0}.k-sb-b{display:flex;align-items:center;justify-content:space-between;padding:14px 20px;font-weight:700;cursor:pointer}.k-tgl:focus-visible+.k-sb-b{outline:3px solid #0b57d0;outline-offset:-3px}aside .sb-links{display:none;padding-bottom:10px}aside .k-tgl:checked~.sb-links{display:block}}`,
    );
  }
  if (used.has("CODE")) {
    const pre = rule("pre");
    addDecl(pre, "background", ruleValue("CODE", "BACKGROUND") ?? "#fff");
    addDecl(pre, "border-left", `5px solid ${linkColor}`);
    addDecl(pre, "padding", "16px 18px");
    addDecl(pre, "overflow-x", "auto");
    addDecl(pre, "max-width", "100%");
    const codeBg = ruleValue("CODE", "BACKGROUND") ?? "#fff";
    const codeChrome = (() => {
      let found = false;
      const walkC = (nodes: readonly BodyNode[]): void => {
        for (const n of nodes) {
          if (n.kind === "Leaf" && n.tag === "CODE" && (n.codeTitle !== undefined || n.highlight)) found = true;
          if (n.kind === "Container") walkC(n.children);
        }
      };
      walkC(ast.page?.body?.children ?? []);
      return found;
    })();
    if (codeChrome) {
    const codeDark = (() => {
      const m = /^#([0-9a-fA-F]{6})$/.exec(codeBg.trim());
      if (!m) return false;
      const v = parseInt(m[1], 16);
      return (0.299 * (v >> 16 & 255) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)) / 255 < 0.45;
    })();
    const codewin = rule(".codewin");
    addDecl(codewin, "border", "1px solid #dddddd");
    addDecl(codewin, "border-radius", "8px");
    addDecl(codewin, "overflow", "hidden");
    addDecl(codewin, "margin", "0 0 16px");
    const codebar = rule(".codebar");
    addDecl(codebar, "display", "flex");
    addDecl(codebar, "align-items", "center");
    addDecl(codebar, "gap", "7px");
    addDecl(codebar, "padding", "9px 12px");
    addDecl(codebar, "background", codeDark ? "rgba(255,255,255,0.08)" : "rgba(127,127,127,0.12)");
    addDecl(codebar, "font-size", "13px");
    addDecl(codebar, "font-weight", "700");
    const cdot = rule(".cdot");
    addDecl(cdot, "width", "11px");
    addDecl(cdot, "height", "11px");
    addDecl(cdot, "border-radius", "50%");
    addDecl(cdot, "background", "#e8262f");
    addDecl(rule(".cdot:nth-child(2)"), "background", "#f5a623");
    addDecl(rule(".cdot:nth-child(3)"), "background", "#1faa55");
    addDecl(rule(".codetitle"), "margin-left", "6px");
    addDecl(rule(".codewin pre"), "margin", "0");
    addDecl(rule(".codewin pre"), "border-left", "none");
    addDecl(rule(".codewin pre"), "border-radius", "0");
    addDecl(rule(".tk-k"), "color", codeDark ? "#ff7b72" : "#cf222e");
    addDecl(rule(".tk-s"), "color", codeDark ? "#a5d6ff" : "#0a3069");
    addDecl(rule(".tk-c"), "color", codeDark ? "#8b949e" : "#6e7781");
    addDecl(rule(".tk-n"), "color", codeDark ? "#79c0ff" : "#0550ae");
    }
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
    addDecl(td, "border-bottom", "1px solid rgba(127,127,127,0.25)");
    const zebra = rule("tr:nth-child(even) td");
    addDecl(zebra, "background", "rgba(127,127,127,0.07)");
  }
  if (used.has("SECTION") && ruleValue("SECTION", "BACKGROUND")) {
    const section = rule("section");
    addDecl(section, "padding", "16px 20px");
    addDecl(section, "border-radius", ruleValue("SECTION", "RADIUS") ?? "6px");
    addDecl(section, "margin", "16px 0");
  }
  if (bandSection) {
    // Full-bleed band sections (spec 3.0): square corners, no
    // outer margin; vertical padding comes from the section rule
    // or the instance style.
    const band = rule("section.band");
    addDecl(band, "border-radius", "0");
    addDecl(band, "margin", "0");
    addDecl(band, "padding-left", "0");
    addDecl(band, "padding-right", "0");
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
    applyProps(bodyDecls, style.props, { global: true });
  }
  {
    // A HEADER with a BACKGROUND is a full-bleed band (spec 3.0):
    // the header spans the viewport and its .wrap lays the brand
    // and nav out on one row.
    if (headerBand) {
      const headerWrap = rule("header .wrap");
      addDecl(headerWrap, "display", "flex");
      addDecl(headerWrap, "align-items", "center");
      addDecl(headerWrap, "flex-wrap", "wrap");
      addDecl(headerWrap, "gap", "8px 26px");
      addDecl(headerWrap, "padding-top", "10px");
      addDecl(headerWrap, "padding-bottom", "10px");
      const headerH1 = rule("header h1");
      addDecl(headerH1, "font-size", "28px");
      addDecl(headerH1, "margin", "0");
      const headerNav = rule("header nav");
      addDecl(headerNav, "margin-left", "auto");
      const headerA = rule("header a");
      addDecl(headerA, "color", "inherit");
      addDecl(headerA, "text-decoration", "none");
      const headerActive = rule("header nav a.active");
      addDecl(headerActive, "background", "rgba(43,127,255,0.18)");
      addDecl(headerActive, "border-radius", "10px");
      addDecl(headerActive, "padding", "10px 12px");
    }
    if (headerSticky) {
      const header = rule("header");
      addDecl(header, "position", "sticky");
      addDecl(header, "top", "0");
      addDecl(header, "z-index", "50");
    }
    for (const styleRule of style?.rules ?? []) {
      const selector = selectorFor(styleRule.selector);
      if (!selector) continue;
      applyProps(rule(selector), styleRule.props, { selector: styleRule.selector.toUpperCase() });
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
  // Kelik Data panels (spec 3.3): appended only when the page
  // declares DATA tables, so non-data pages stay byte-identical.
  if ((page?.data.length ?? 0) > 0) css += DATA_CSS;
  return css;
}
