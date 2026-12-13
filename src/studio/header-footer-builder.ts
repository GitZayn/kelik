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
  | "logo" | "menu" | "search" | "cart" | "social" | "button" | "text" | "image";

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
}

export interface ChromeColumn {
  id: string;
  items: ChromeItem[];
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

function itemLines(item: ChromeItem, indent: string): string[] {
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
          `${indent}    URL ${q(item.url || "index.html")}`, `${indent}    SIZE "20px"`,
          `${indent}    WEIGHT "800"`, `${indent}END`);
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
        `${indent}    URL ${q(item.url || "search.html")}`, `${indent}END`);
      break;
    case "cart":
      lines.push(`${indent}LINK`, `${indent}    TEXT ${q(item.text || "Basket")}`,
        `${indent}    URL ${q(item.url || "shop.html")}`, `${indent}END`);
      break;
    case "social":
      lines.push(`${indent}LINK`, `${indent}    TEXT ${q(item.text)}`,
        `${indent}    URL ${q(item.url)}`, `${indent}END`);
      break;
    case "button":
      lines.push(`${indent}LINK`, `${indent}    TEXT ${q(item.text)}`,
        `${indent}    URL ${q(item.url || "contact.html")}`,
        `${indent}    BACKGROUND "#0B6E4F"`, `${indent}    COLOR "#FFFFFF"`,
        `${indent}    PADDING "12px 22px"`, `${indent}    RADIUS "10px"`, `${indent}END`);
      break;
    case "text":
      lines.push(`${indent}P ${q(item.text)}`);
      break;
    case "image":
      if (item.src) {
        lines.push(`${indent}IMAGE`, `${indent}    SOURCE ${q(item.src)}`,
          `${indent}    ALT ${q(item.alt || "Image")}`, `${indent}END`);
      }
      break;
  }
  return lines;
}

function columnsLines(columns: ChromeColumn[], indent: string): string[] {
  const usable = columns.filter((c) => c.items.length > 0);
  if (usable.length === 0) return [];
  if (usable.length === 1) {
    return (usable[0] as ChromeColumn).items.flatMap((item) => itemLines(item, indent));
  }
  const lines = [`${indent}COLUMNS`];
  for (const column of usable.slice(0, 4)) {
    lines.push(`${indent}    DIV`);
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

const BLOCK_OPEN = /^\s*(HEADER|FOOTER|MAIN|SECTION|DIV|COLUMNS|NAV|FORM|LINK|IMAGE|INPUT|BUTTON|CALLBAR|CAROUSEL|TABLE|ROW|SHOP|DATA|ACCOUNT|BUSINESS|HEAD|STYLE|BODY|PAGE|LAYOUT)\b/;

function replaceBlock(source: string, name: "HEADER" | "FOOTER", replacement: string[]): string {
  const lines = source.split("\n");
  const start = lines.findIndex((l) => new RegExp(`^\\s*${name}\\s*$`).test(l));
  if (start === -1) {
    // Insert into BODY: header first, footer after MAIN/SLOT.
    const bodyAt = lines.findIndex((l) => /^\s*BODY\s*$/.test(l));
    if (bodyAt === -1) return source;
    if (name === "HEADER") {
      lines.splice(bodyAt + 1, 0, ...replacement);
    } else {
      const endBody = lines.findIndex((l, i) => i > bodyAt && /^\s*END BODY\s*$/.test(l));
      lines.splice(endBody === -1 ? lines.length : endBody, 0, ...replacement);
    }
    return lines.join("\n");
  }
  let depth = 0;
  let end = -1;
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i] as string;
    if (BLOCK_OPEN.test(line) && !/^\s*END\b/.test(line)) depth += 1;
    if (/^\s*END\b/.test(line)) {
      depth -= 1;
      if (depth === 0) { end = i; break; }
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
  return out;
}

/** A fresh shared layout carrying the owner's design. */
export function layoutFromDesign(design: HeaderFooterDesign, siteName = "Your site"): string {
  return [
    `LAYOUT "main"`,
    ``,
    `HEAD`,
    `    LANGUAGE "English"`,
    `    AUTHOR ${q(siteName)}`,
    `END HEAD`,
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
  const check = (columns: ChromeColumn[], where: string) => {
    if (columns.length > 4) problems.push(`${where} can have at most 4 columns.`);
    for (const column of columns) {
      for (const item of column.items) {
        if ((item.kind === "button" || item.kind === "social" || item.kind === "cart") && !item.url.trim()) {
          problems.push(`A ${item.kind} in the ${where.toLowerCase()} needs a link address.`);
        }
        if (item.kind === "image" && !item.src.trim()) {
          problems.push(`An image in the ${where.toLowerCase()} needs a picture.`);
        }
        if (item.url && /^\s*javascript:/i.test(item.url)) {
          problems.push(`A link in the ${where.toLowerCase()} uses an unsafe address.`);
        }
      }
    }
  };
  check(design.header.columns, "Header");
  check(design.footer.columns, "Footer");
  if (design.header.hamburgerBreakpoint < 320 || design.header.hamburgerBreakpoint > 1600) {
    problems.push("The mobile menu breakpoint must be between 320 and 1600 pixels.");
  }
  return problems;
}
