/**
 * Kelik Studio — Header Builder + Footer Builder model (pure,
 * browser-safe).
 *
 * The owner designs their own header and footer: drag logo, menu,
 * search, cart, social links, buttons, text and images into
 * columns, choose sticky/transparent, colours and spacing, and
 * set how the mobile hamburger behaves. The design is written
 * into the shared layout (layouts/main.kelik) so it appears on
 * every page automatically. A theme's header/footer is only the
 * starting point — once edited here, the owner's design wins.
 */

export type ChromeItemKind =
  | "logo" | "menu" | "search" | "cart" | "social" | "button" | "text" | "image"
  | "heading" | "link" | "phone" | "email" | "divider" | "spacer" | "copyright";

export interface ChromeItem {
  id: string;
  kind: ChromeItemKind;
  /** Visible label / text. */
  text: string;
  /** Link target (logo, button, cart, social). */
  url: string;
  /** Image source (logo/image). */
  src: string;
  alt: string;
  /** Advanced: owner's own CSS class(es), space separated. */
  className?: string;
  /** Advanced: owner's own element id. */
  htmlId?: string;
  /** Advanced: declarations for the item's class, e.g. "color: #123456; padding: 8px". */
  customCss?: string;
}

export interface ChromeColumn {
  id: string;
  items: ChromeItem[];
  /** Advanced: owner's own CSS class(es) for the column, space separated. */
  className?: string;
  /** Advanced: owner's own element id for the column. */
  htmlId?: string;
  /** Advanced: declarations for the column's class. */
  customCss?: string;
}

export interface HeaderDesign {
  columns: ChromeColumn[];
  sticky: boolean;
  transparent: boolean;
  background: string;
  color: string;
  padding: string;
  /** Mobile hamburger: breakpoint px, panel side, label. */
  hamburgerBreakpoint: number;
  hamburgerSide: "left" | "right";
  hamburgerLabel: string;
}

export interface FooterDesign {
  columns: ChromeColumn[];
  background: string;
  color: string;
  padding: string;
  bottomText: string;
}

export interface HeaderFooterDesign {
  version: 1;
  header: HeaderDesign;
  footer: FooterDesign;
}

export const CHROME_ITEMS: { kind: ChromeItemKind; label: string; hint: string }[] = [
  { kind: "logo", label: "Logo", hint: "Your logo or business name, linking home." },
  { kind: "menu", label: "Menu", hint: "Links to your pages." },
  { kind: "search", label: "Search", hint: "A search box for your site." },
  { kind: "cart", label: "Cart", hint: "Link to your shop basket." },
  { kind: "social", label: "Social links", hint: "Facebook, Instagram and more." },
  { kind: "button", label: "Button", hint: "A call-to-action button." },
  { kind: "text", label: "Text", hint: "Any words — phone, opening hours…" },
  { kind: "image", label: "Image", hint: "A picture in the header or footer." },
  { kind: "heading", label: "Heading", hint: "A column heading, e.g. Quick links." },
  { kind: "link", label: "Link", hint: "One plain link to a page." },
  { kind: "phone", label: "Phone", hint: "A tap-to-call phone number." },
  { kind: "email", label: "Email", hint: "A tap-to-email address." },
  { kind: "divider", label: "Divider", hint: "A ruled line between items." },
  { kind: "spacer", label: "Spacer", hint: "Breathing room between items." },
  { kind: "copyright", label: "Copyright", hint: "Your copyright line." },
];

let counter = 0;
function uid(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function newChromeItem(kind: ChromeItemKind, siteName = "Your site"): ChromeItem {
  const base: ChromeItem = { id: uid(kind), kind, text: "", url: "", src: "", alt: "" };
  switch (kind) {
    case "logo": return { ...base, text: siteName, url: "index.html", alt: siteName };
    case "menu": return { ...base, text: "Menu" };
    case "search": return { ...base, text: "Search", url: "search.html" };
    case "cart": return { ...base, text: "Basket", url: "shop.html" };
    case "social": return { ...base, text: "Facebook", url: "https://facebook.com/" };
    case "button": return { ...base, text: "Get in touch", url: "contact.html" };
    case "text": return { ...base, text: "Your text here" };
    case "image": return { ...base, src: "", alt: "Image" };
    case "heading": return { ...base, text: "Quick links" };
    case "link": return { ...base, text: "About us", url: "about.html" };
    case "phone": return { ...base, text: "Call 07000 000000", url: "tel:+447000000000" };
    case "email": return { ...base, text: "hello@example.com", url: "mailto:hello@example.com" };
    case "divider": return { ...base, text: "Divider" };
    case "spacer": return { ...base, text: "Spacer" };
    case "copyright": return { ...base, text: `© ${siteName}. All rights reserved.` };
  }
}

export function defaultHeaderFooterDesign(siteName = "Your site"): HeaderFooterDesign {
  return {
    version: 1,
    header: {
      columns: [
        { id: uid("col"), items: [newChromeItem("logo", siteName)] },
        { id: uid("col"), items: [newChromeItem("menu", siteName)] },
        { id: uid("col"), items: [newChromeItem("button", siteName)] },
      ],
      sticky: true,
      transparent: false,
      background: "#14213D",
      color: "#FFFFFF",
      padding: "16px 24px",
      hamburgerBreakpoint: 760,
      hamburgerSide: "right",
      hamburgerLabel: "Menu",
    },
    footer: {
      columns: [
        { id: uid("col"), items: [
          { ...newChromeItem("logo", siteName) },
          { ...newChromeItem("text", siteName), text: "A short line about your business." },
        ] },
        { id: uid("col"), items: [newChromeItem("menu", siteName)] },
        { id: uid("col"), items: [
          { ...newChromeItem("text", siteName), text: "Contact details here" },
          newChromeItem("social", siteName),
        ] },
      ],
      background: "#14213D",
      color: "#FFFFFF",
      padding: "40px 24px",
      bottomText: `© ${siteName}. All rights reserved.`,
    },
  };
}

/** Starting point from a theme: theme colours/shape, owner edits after. */
export function designFromTheme(
  theme: { headerBackground?: string; headerColor?: string; footerBackground?: string; footerColor?: string; sticky?: boolean },
  siteName = "Your site",
): HeaderFooterDesign {
  const design = defaultHeaderFooterDesign(siteName);
  if (theme.headerBackground) design.header.background = theme.headerBackground;
  if (theme.headerColor) design.header.color = theme.headerColor;
  if (theme.footerBackground) design.footer.background = theme.footerBackground;
  if (theme.footerColor) design.footer.color = theme.footerColor;
  if (typeof theme.sticky === "boolean") design.header.sticky = theme.sticky;
  return design;
}

function q(value: string): string {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
}

// Mirrors the Builder's scoped-CSS prop map (src/builder/studio-core.ts,
// not exported; importing it would pull the parser into this pure,
// browser-safe module). Keep the two in step: a property the Builder
// accepts must not be silently dropped here.
const CSS_PROP_MAP: Record<string, string> = {
  color: "COLOR", background: "BACKGROUND", "background-color": "BACKGROUND",
  padding: "PADDING", margin: "MARGIN", "margin-top": "MARGINTOP",
  "margin-bottom": "MARGINBOTTOM", "margin-left": "MARGINLEFT", "margin-right": "MARGINRIGHT",
  "font-family": "FONT", "font-size": "SIZE", "font-weight": "WEIGHT", "font-style": "FONTSTYLE",
  "text-align": "ALIGN", "text-transform": "TRANSFORM", "border-radius": "RADIUS", border: "BORDER",
  "border-top": "BORDERTOP", "border-bottom": "BORDERBOTTOM",
  "border-left": "BORDERLEFT", "border-right": "BORDERRIGHT",
  width: "WIDTH", height: "HEIGHT", "max-width": "MAXWIDTH", "min-height": "MINHEIGHT",
  "min-width": "MINWIDTH", "line-height": "LINEHEIGHT",
  "letter-spacing": "LETTERSPACING", opacity: "OPACITY", display: "DISPLAY",
  gap: "GAP", "box-shadow": "SHADOW", overflow: "OVERFLOW", "z-index": "ZINDEX",
  "padding-top": "PADDINGTOP", "padding-right": "PADDINGRIGHT",
  "padding-bottom": "PADDINGBOTTOM", "padding-left": "PADDINGLEFT",
  "flex-direction": "DIRECTION", "justify-content": "JUSTIFY",
  "align-items": "ALIGNITEMS", "flex-wrap": "WRAP",
  "align-self": "ALIGNSELF", order: "ORDER",
  "flex-grow": "FLEXGROW", "flex-shrink": "FLEXSHRINK", "flex-basis": "FLEXBASIS",
  "mask-image": "MASK", "-webkit-mask-image": "MASK", "clip-path": "CLIPPATH",
  "background-size": "BGSIZE", "background-position": "BGPOSITION",
  transition: "TRANSITION", cursor: "CURSOR", position: "PLACEMENT",
  top: "OFFSETOP", left: "OFFSETLEFT", right: "OFFSETRIGHT", bottom: "OFFSETBOTTOM",
};

/** Parse "color: red; padding: 8px" into declarations (raw prop kept). */
function parseCustomCss(css: string): { prop: string; value: string }[] {
  const decls: { prop: string; value: string }[] = [];
  for (const decl of css.split(";")) {
    if (!decl.trim()) continue;
    const eq = decl.indexOf(":");
    decls.push(eq === -1
      ? { prop: decl.trim().toLowerCase(), value: "" }
      : { prop: decl.slice(0, eq).trim().toLowerCase(), value: decl.slice(eq + 1).trim() });
  }
  return decls;
}

export function chromeItemClasses(item: { className?: string }): string[] {
  return (item.className ?? "").split(/\s+/).filter((c) => /^[A-Za-z][A-Za-z0-9_-]*$/.test(c));
}

export const chromeColumnClasses = chromeItemClasses;

/** STYLES definitions for every owner class used in the design. */
export function chromeStylesLines(design: HeaderFooterDesign, indent = ""): string[] {
  const defs = new Map<string, string[]>();
  const collect = (columns: ChromeColumn[]) => {
    for (const col of columns) for (const item of [col, ...col.items]) {
      for (const cls of chromeItemClasses(item)) {
        // Default row/col utilities need no STYLES definition.
        if (/^(row|col-(md-|sm-)?([1-9]|1[0-2]))$/.test(cls) && !item.customCss) continue;
        if (!defs.has(cls)) defs.set(cls, []);
      }
      const classes = chromeItemClasses(item);
      if (classes.length > 0 && item.customCss) {
        const props: string[] = [];
        for (const { prop, value } of parseCustomCss(item.customCss)) {
          const mapped = CSS_PROP_MAP[prop];
          if (mapped && value && !/[<>]|!important|url\s*\(|expression\s*\(/i.test(value)) {
            props.push(`${indent}        ${mapped} ${q(value)}`);
          }
        }
        if (props.length > 0) defs.set(classes[0] as string, props);
      }
    }
  };
  collect(design.header.columns);
  collect(design.footer.columns);
  if (defs.size === 0) return [];
  const lines = [`${indent}STYLES`];
  for (const [cls, props] of defs) {
    lines.push(`${indent}    CLASS ${q(cls)}`, ...props, `${indent}    END`);
  }
  lines.push(`${indent}END STYLES`);
  return lines;
}

// Inline style props itemLines itself writes; an owner's class/custom
// CSS must visibly win over these (an inline style beats a class rule,
// and a class on a wrapper DIV loses to the anchor's inline colours
// and to global LINK rules), so conflicting ones are dropped.
const INLINE_STYLE_PROPS = ["BACKGROUND", "COLOR", "PADDING", "RADIUS", "SIZE", "WEIGHT", "HEIGHT"];

function itemLines(item: ChromeItem, indent: string, forceDrop?: ReadonlySet<string>): string[] {
  const classes = chromeItemClasses(item);
  const htmlId = (item.htmlId ?? "").trim();
  const overridden = new Set(
    parseCustomCss(item.customCss ?? "")
      .map((d) => CSS_PROP_MAP[d.prop])
      .filter((m): m is string => Boolean(m)),
  );
  // A class with no custom CSS here is defined elsewhere on the site;
  // its declarations are unknown, so drop every inline style prop and
  // let that class style the item fully.
  const drop = forceDrop ?? (classes.length > 0 && !item.customCss?.trim()
    ? new Set(INLINE_STYLE_PROPS)
    : overridden);
  const classId = [
    ...(classes.length > 0 ? [`${indent}    CLASS ${q(classes.join(" "))}`] : []),
    ...(htmlId ? [`${indent}    ID ${q(htmlId)}`] : []),
  ];
  // LINK/IMAGE carry CLASS/ID themselves, so the class lands on the
  // element the owner sees. NAV drops them in codegen and P is a leaf,
  // so menu/text (and a logo image+link pair) keep a wrapper DIV.
  const wrapped = item.kind === "menu" || item.kind === "text"
    || item.kind === "heading" || item.kind === "copyright"
    || (item.kind === "logo" && Boolean(item.src));
  if (wrapped && (classes.length > 0 || htmlId)) {
    const inner = itemLines(
      { ...item, className: "", htmlId: "", customCss: item.customCss },
      `${indent}    `,
      drop,
    );
    return [
      `${indent}DIV`,
      ...classId,
      ...inner,
      `${indent}END`,
    ];
  }
  const lines: string[] = [];
  switch (item.kind) {
    case "logo":
      if (item.src) {
        lines.push(`${indent}IMAGE`, `${indent}    SOURCE ${q(item.src)}`,
          `${indent}    ALT ${q(item.alt || item.text)}`, `${indent}    HEIGHT "48px"`,
          `${indent}END`,
          `${indent}LINK`, `${indent}    TEXT ${q(item.text)}`,
          `${indent}    URL ${q(item.url || "index.html")}`, `${indent}    SIZE "20px"`,
          `${indent}    WEIGHT "800"`, `${indent}END`);
      } else {
        lines.push(`${indent}LINK`, `${indent}    TEXT ${q(item.text)}`,
          `${indent}    URL ${q(item.url || "index.html")}`, ...classId,
          `${indent}    SIZE "20px"`, `${indent}    WEIGHT "800"`, `${indent}END`);
      }
      break;
    case "menu":
      lines.push(`${indent}NAV`, `${indent}    ARIA ${q(item.text || "Menu")}`,
        `${indent}    PAGES`, `${indent}END`);
      break;
    case "search":
      // A search link to the site's search page (the generated
      // search template carries the actual search box).
      lines.push(`${indent}LINK`, `${indent}    TEXT ${q(item.text || "Search")}`,
        `${indent}    URL ${q(item.url || "search.html")}`, ...classId, `${indent}END`);
      break;
    case "cart":
      lines.push(`${indent}LINK`, `${indent}    TEXT ${q(item.text || "Basket")}`,
        `${indent}    URL ${q(item.url || "shop.html")}`, ...classId, `${indent}END`);
      break;
    case "social":
      lines.push(`${indent}LINK`, `${indent}    TEXT ${q(item.text)}`,
        `${indent}    URL ${q(item.url)}`, ...classId, `${indent}END`);
      break;
    case "button":
      lines.push(`${indent}LINK`, `${indent}    TEXT ${q(item.text)}`,
        `${indent}    URL ${q(item.url || "contact.html")}`, ...classId,
        `${indent}    BACKGROUND "#0B6E4F"`, `${indent}    COLOR "#FFFFFF"`,
        `${indent}    PADDING "12px 22px"`, `${indent}    RADIUS "10px"`, `${indent}END`);
      break;
    case "text":
      lines.push(`${indent}P ${q(item.text)}`);
      break;
    case "heading":
      lines.push(`${indent}H3 ${q(item.text)}`);
      break;
    case "copyright":
      lines.push(`${indent}P ${q(item.text)}`);
      break;
    case "link":
    case "phone":
    case "email":
      lines.push(`${indent}LINK`, `${indent}    TEXT ${q(item.text)}`,
        `${indent}    URL ${q(item.url)}`, ...classId, `${indent}END`);
      break;
    case "divider":
      lines.push(`${indent}DIV`, ...classId,
        `${indent}    BORDERTOP "1px solid #D9E2EC"`,
        `${indent}    MARGIN "16px 0"`, `${indent}END`);
      break;
    case "spacer":
      lines.push(`${indent}DIV`, ...classId,
        `${indent}    HEIGHT "24px"`, `${indent}END`);
      break;
    case "image":
      if (item.src) {
        lines.push(`${indent}IMAGE`, `${indent}    SOURCE ${q(item.src)}`,
          `${indent}    ALT ${q(item.alt || "Image")}`, ...classId, `${indent}END`);
      }
      break;
  }
  if (drop.size === 0) return lines;
  return lines.filter((line) => {
    const m = /^\s*([A-Z]+) /.exec(line);
    return !(m && drop.has(m[1] as string));
  });
}

function columnClassIdLines(column: ChromeColumn, indent: string): string[] {
  const classes = chromeColumnClasses(column);
  const htmlId = (column.htmlId ?? "").trim();
  return [
    ...(classes.length > 0 ? [`${indent}    CLASS ${q(classes.join(" "))}`] : []),
    ...(htmlId ? [`${indent}    ID ${q(htmlId)}`] : []),
  ];
}

function columnsLines(columns: ChromeColumn[], indent: string): string[] {
  // A styled empty column is still emitted: its class/id/CSS must
  // not silently vanish just because it holds no items yet.
  const usable = columns.filter(
    (c) => c.items.length > 0 || chromeColumnClasses(c).length > 0 || (c.htmlId ?? "").trim(),
  );
  if (usable.length === 0) return [];
  if (usable.length === 1) {
    const only = usable[0] as ChromeColumn;
    const classId = columnClassIdLines(only, indent);
    if (classId.length === 0) {
      return only.items.flatMap((item) => itemLines(item, indent));
    }
    // One column, but styled: wrap it so class/id/CSS land on a DIV.
    return [
      `${indent}DIV`,
      ...classId,
      ...only.items.flatMap((item) => itemLines(item, `${indent}    `)),
      `${indent}END`,
    ];
  }
  // Columns carrying col-N utilities lay out as a flex row so the
  // percentages are of the header/footer width, not of a grid cell.
  const usesColUtility = usable.some((c) =>
    chromeColumnClasses(c).some((n) => /^col-(md-|sm-)?([1-9]|1[0-2])$/.test(n)));
  if (usesColUtility) {
    const lines = [`${indent}DIV`, `${indent}    CLASS "row"`];
    for (const column of usable.slice(0, 4)) {
      lines.push(`${indent}    DIV`);
      lines.push(...columnClassIdLines(column, `${indent}    `));
      for (const item of column.items) lines.push(...itemLines(item, `${indent}        `));
      lines.push(`${indent}    END`);
    }
    lines.push(`${indent}END`);
    return lines;
  }
  const lines = [`${indent}COLUMNS`];
  for (const column of usable.slice(0, 4)) {
    lines.push(`${indent}    DIV`);
    lines.push(...columnClassIdLines(column, `${indent}    `));
    for (const item of column.items) lines.push(...itemLines(item, `${indent}        `));
    lines.push(`${indent}    END`);
  }
  lines.push(`${indent}END`);
  return lines;
}

export function headerLines(design: HeaderFooterDesign, indent = "    "): string[] {
  const h = design.header;
  const lines = [`${indent}HEADER`];
  if (!h.transparent && h.background) lines.push(`${indent}    BACKGROUND ${q(h.background)}`);
  if (h.transparent) lines.push(`${indent}    BACKGROUND "transparent"`);
  if (h.color) lines.push(`${indent}    COLOR ${q(h.color)}`);
  if (h.padding) lines.push(`${indent}    PADDING ${q(h.padding)}`);
  if (h.sticky) lines.push(`${indent}    STICKY "true"`);
  lines.push(...columnsLines(h.columns, `${indent}    `));
  lines.push(`${indent}END`);
  return lines;
}

export function footerLines(design: HeaderFooterDesign, indent = "    "): string[] {
  const f = design.footer;
  const lines = [`${indent}FOOTER`];
  if (f.background) lines.push(`${indent}    BACKGROUND ${q(f.background)}`);
  if (f.color) lines.push(`${indent}    COLOR ${q(f.color)}`);
  if (f.padding) lines.push(`${indent}    PADDING ${q(f.padding)}`);
  lines.push(...columnsLines(f.columns, `${indent}    `));
  if (f.bottomText) lines.push(`${indent}    P ${q(f.bottomText)}`);
  lines.push(`${indent}END`);
  return lines;
}

// END-terminated constructs that can nest inside a header/footer.
// Optional-block one-liners (COUNTDOWN, CALL, BIND, EFFECT...) are
// deliberately absent: counting one would over-count depth and the
// real END would never be reached. CLASS/STYLES are absent too:
// inside a header/footer, CLASS "x" is a prop line, not a block.
// A missed nested opener is still caught by the indentation guard
// in replaceBlock.
const BLOCK_OPEN = /^\s*(HEADER|FOOTER|MAIN|SECTION|DIV|COLUMNS|NAV|FORM|LINK|IMAGE|INPUT|BUTTON|CALLBAR|CAROUSEL|TABLE|ROW|SHOP|PRODUCT|DATA|ACCOUNT|BUSINESS|HEAD|STYLE|BODY|PAGE|LAYOUT|LIST|SIDEBAR|VIDEO|SLIDE|AUDIO|TABS|TAB|ACCORDION|MODAL|STEPS|STEP|MOSAIC|CUSTOM|CONSENT|OPENHOURS|DATATABLE|DATAFORM|DATASTATS|TEMPLATE|COMPONENT|PAYMENT|RECORD|PLAYGROUND|PRESET|SCRIPT)\b/;

function replaceBlock(source: string, name: "HEADER" | "FOOTER", replacement: string[]): string {
  const lines = source.split("\n");
  // Generated/template layouts carry bare HEADER/FOOTER style rules
  // inside STYLE before BODY. Only a HEADER/FOOTER inside BODY is the
  // page chrome — searching from the top spliced the design into
  // STYLE and the whole layout then failed to parse.
  const bodyAt = lines.findIndex((l) => /^\s*BODY\s*$/.test(l));
  const searchFrom = bodyAt === -1 ? 0 : bodyAt + 1;
  const endBody = bodyAt === -1
    ? -1
    : lines.findIndex((l, i) => i > bodyAt && /^\s*END BODY\s*$/.test(l));
  const searchTo = endBody === -1 ? lines.length : endBody;
  let start = -1;
  for (let i = searchFrom; i < searchTo; i += 1) {
    if (new RegExp(`^\\s*${name}\\s*$`).test(lines[i] as string)) { start = i; break; }
  }
  if (start === -1) {
    // Insert into BODY: header first, footer after MAIN/SLOT.
    if (bodyAt === -1) return source;
    if (name === "HEADER") {
      lines.splice(bodyAt + 1, 0, ...replacement);
    } else {
      lines.splice(endBody === -1 ? lines.length : endBody, 0, ...replacement);
    }
    return lines.join("\n");
  }
  const openerIndent = (/^\s*/.exec(lines[start] as string)?.[0] ?? "").length;
  let depth = 0;
  let end = -1;
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i] as string;
    if (/^\s*END\b/.test(line)) {
      depth -= 1;
      if (depth === 0) {
        // An END deeper than the opener closes a nested block whose
        // opener BLOCK_OPEN does not know (e.g. accordion ITEM) —
        // it is not this block's end.
        const indent = (/^\s*/.exec(line)?.[0] ?? "").length;
        if (indent > openerIndent) { depth = 1; continue; }
        end = i;
        break;
      }
      if (depth < 0) break;
    } else if (BLOCK_OPEN.test(line)) {
      depth += 1;
    }
  }
  if (end === -1) return source;
  lines.splice(start, end - start + 1, ...replacement);
  return lines.join("\n");
}

/**
 * Write the owner's header/footer design into the shared layout
 * source. Everything else in the layout (head, styles, slot,
 * call bar) is preserved. Every page using the layout shows the
 * new header/footer automatically.
 */
export function applyHeaderFooterDesign(layoutSource: string, design: HeaderFooterDesign): string {
  let out = replaceBlock(layoutSource, "HEADER", headerLines(design));
  out = replaceBlock(out, "FOOTER", footerLines(design));
  const styles = chromeStylesLines(design);
  if (styles.length > 0 && !/^\s*STYLES\s*$/m.test(out)) {
    const bodyAt = out.split("\n").findIndex((l) => /^\s*BODY\s*$/.test(l));
    if (bodyAt !== -1) {
      const lines = out.split("\n");
      lines.splice(bodyAt, 0, ...styles, "");
      out = lines.join("\n");
    }
  } else if (styles.length > 0) {
    // Merge into the existing STYLES block: add missing class
    // definitions and refresh ones this design redefines, so edited
    // custom CSS replaces the previous save instead of the stale
    // definition silently winning. (Searching the whole source for
    // CLASS "x" also matched the item's own CLASS line in BODY, so
    // definitions were never added to a layout that already had
    // STYLES.)
    const lines = out.split("\n");
    const inner = styles.slice(1, -1);
    for (let i = 0; i < inner.length; i += 1) {
      const m = /^\s*CLASS "([^"]+)"/.exec(inner[i] as string);
      if (!m) continue;
      let j = i;
      while (j < inner.length && !/^\s*END\s*$/.test(inner[j] as string)) j += 1;
      const def = inner.slice(i, j + 1);
      i = j;
      const stylesAt = lines.findIndex((l) => /^\s*STYLES\s*$/.test(l));
      const endStyles = lines.findIndex((l) => /^\s*END STYLES\s*$/.test(l));
      if (stylesAt === -1 || endStyles === -1) break;
      let existingAt = -1;
      for (let k = stylesAt + 1; k < endStyles; k += 1) {
        if (new RegExp(`^\\s*CLASS "${m[1]}"\\s*$`).test(lines[k] as string)) { existingAt = k; break; }
      }
      if (existingAt === -1) {
        lines.splice(endStyles, 0, ...def);
      } else if (def.length > 2) {
        // Only replace when the design carries declarations; a
        // class-only item must not wipe a definition kept elsewhere.
        let existingEnd = existingAt;
        while (existingEnd < endStyles && !/^\s*END\s*$/.test(lines[existingEnd] as string)) existingEnd += 1;
        lines.splice(existingAt, existingEnd - existingAt + 1, ...def);
      }
    }
    out = lines.join("\n");
  }
  return out;
}

/** A fresh shared layout carrying the owner's design. */
export function layoutFromDesign(
  design: HeaderFooterDesign,
  siteName = "Your site",
  layoutName = "main",
): string {
  return [
    `LAYOUT ${q(layoutName)}`,
    ``,
    `HEAD`,
    `    LANGUAGE "English"`,
    `    AUTHOR ${q(siteName)}`,
    `END HEAD`,
    ...chromeStylesLines(design),
    ``,
    `BODY`,
    ...headerLines(design),
    `    MAIN`,
    `        SLOT "content"`,
    `    END`,
    ...footerLines(design),
    `END BODY`,
    ``,
    `END LAYOUT`,
    ``,
  ].join("\n");
}

export function validateHeaderFooterDesign(design: HeaderFooterDesign): string[] {
  const problems: string[] = [];
  const checkAdvanced = (
    owner: { className?: string; htmlId?: string; customCss?: string },
    where: string,
    what: string,
  ) => {
    if (owner.className && chromeItemClasses(owner).length !== owner.className.trim().split(/\s+/).filter(Boolean).length) {
      problems.push(`A class name on ${what} in the ${where.toLowerCase()} is not valid — use letters, numbers, - and _, starting with a letter.`);
    }
    if (owner.htmlId && !/^[A-Za-z][A-Za-z0-9_-]*$/.test(owner.htmlId.trim())) {
      problems.push(`An id on ${what} in the ${where.toLowerCase()} is not valid — use letters, numbers, - and _, starting with a letter.`);
    }
    if (owner.customCss && /!important|@import|url\s*\(|expression\s*\(|javascript:|<|>/i.test(owner.customCss)) {
      problems.push(`Custom CSS on ${what} in the ${where.toLowerCase()} contains something refused (!important, imports, url(), or angle brackets).`);
    }
    if (owner.customCss) {
      // Never silently drop a declaration: name what cannot be
      // applied so the owner can fix or remove it.
      for (const { prop, value } of parseCustomCss(owner.customCss)) {
        if (!value) {
          problems.push(`Custom CSS on ${what} in the ${where.toLowerCase()} has a line Kelik could not read: "${prop}" — write it as "${prop}: value;", for example "color: #123456;".`);
        } else if (!CSS_PROP_MAP[prop]) {
          problems.push(`Custom CSS on ${what} in the ${where.toLowerCase()} uses "${prop}", which Kelik does not support yet — remove it, or use one of: ${Object.keys(CSS_PROP_MAP).join(", ")}.`);
        }
      }
    }
    if (owner.customCss && chromeItemClasses(owner).length === 0) {
      problems.push(`Custom CSS on ${what} in the ${where.toLowerCase()} needs a class name first — the CSS applies to that class.`);
    }
  };
  const check = (columns: ChromeColumn[], where: string) => {
    if (columns.length > 4) problems.push(`${where} can have at most 4 columns.`);
    columns.forEach((column, ci) => {
      checkAdvanced(column, where, `column ${ci + 1}`);
      for (const item of column.items) {
        if ((item.kind === "button" || item.kind === "social" || item.kind === "cart"
          || item.kind === "link" || item.kind === "phone" || item.kind === "email") && !item.url.trim()) {
          problems.push(`A ${item.kind} in the ${where.toLowerCase()} needs a link address.`);
        }
        if (item.kind === "image" && !item.src.trim()) {
          problems.push(`An image in the ${where.toLowerCase()} needs a picture.`);
        }
        checkAdvanced(item, where, `an item`);
        if (item.url && /^\s*javascript:/i.test(item.url)) {
          problems.push(`A link in the ${where.toLowerCase()} uses an unsafe address.`);
        }
      }
    });
  };
  check(design.header.columns, "Header");
  check(design.footer.columns, "Footer");
  if (design.header.hamburgerBreakpoint < 320 || design.header.hamburgerBreakpoint > 1600) {
    problems.push("The mobile menu breakpoint must be between 320 and 1600 pixels.");
  }
  return problems;
}

/** Header/footer library: each named design is a named layout
 * (layouts/<name>.kelik); "main" is the default every page uses
 * unless assigned another design with LAYOUT "<name>". */
export function headerFooterSlug(name: string): string {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "main";
}

export function layoutNameFromSource(source: string): string | null {
  const m = /^\s*LAYOUT\s+"([^"]+)"/m.exec(source);
  return m ? (m[1] as string) : null;
}

/** The design a page uses: its LAYOUT name, or null for the default. */
export function pageLayoutAssignment(source: string): string | null {
  const name = layoutNameFromSource(source);
  return name && name !== "main" ? name : null;
}

/** Assign a page to a named design (null = back to the default). */
export function assignLayoutToPage(source: string, layoutName: string | null): string {
  const lines = source.split("\n");
  const at = lines.findIndex((l) => /^\s*LAYOUT\s+"[^"]+"\s*$/.test(l));
  if (!layoutName || layoutName === "main") {
    if (at !== -1) lines.splice(at, 1);
    return lines.join("\n");
  }
  const line = `LAYOUT "${headerFooterSlug(layoutName)}"`;
  if (at !== -1) {
    lines[at] = line;
    return lines.join("\n");
  }
  const bodyAt = lines.findIndex((l) => /^\s*BODY\s*$/.test(l));
  lines.splice(bodyAt === -1 ? lines.length : bodyAt, 0, line);
  return lines.join("\n");
}
