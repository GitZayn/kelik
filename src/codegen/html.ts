/**
 * HTML generation: one self-contained, minified document.
 *
 * Every piece of user text passes through escapeHtml / escapeAttr —
 * raw user text is never emitted. SCRIPT blocks are ignored in v1.0
 * (their lines are reserved for a future release; see ast.ts).
 */

import type {
  BodyNode,
  ContainerNode,
  DataViewNode,
  LeafNode,
  ContainerTag,
  LeafTag,
  PluginNode,
  ProgramNode,
  Prop,
  PropBlockNode,
} from "../ast.js";
import { getProp } from "../ast.js";
import {
  DATA_STRINGS,
  dataFormButton,
  dataSchemaByName,
  dataViewEditable,
  dataViewLabels,
  dataViewTitle,
  effectiveSubmitMode,
  extractDataSchema,
  labelFor,
  proofDataClaim,
  type DataTableSchema,
} from "../data/schema.js";
import { dataConfigFromAst, dataConfigScript } from "../data/runtime.js";
import type { PluginRegistry } from "../plugins.js";
import {
  BADGE_URL,
  assembleWithProof,
  byteLen,
  contrastPairsHtml,
  extractResourceUrls,
  extractTokens,
  pageBadge,
  pageBudgetBytes,
  proofCommentTag,
  proofMetaTag,
  type AssembledDocument,
} from "../proof.js";

/** Helpers handed to plugin renderers. */
export interface PluginHelpers {
  escapeHtml: (text: string) => string;
  escapeAttr: (text: string) => string;
  getProp: typeof getProp;
}

export const pluginHelpers: PluginHelpers = { escapeHtml, escapeAttr, getProp };

/** Resolve a plugin command by its full or bare name. */
export function pluginCommand(registry: PluginRegistry | undefined, node: PluginNode) {
  if (!registry) return undefined;
  return registry.get(node.name) ?? registry.get(node.name.replace(/^plugin:/i, ""));
}

/** Escape text-node content: & < > */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Escape a double-quoted attribute value: escapeHtml plus " and '. */
export function escapeAttr(text: string): string {
  return escapeHtml(text)
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Case-insensitive property lookup returning a string value. */
function propString(props: Prop[], name: string): string | undefined {
  const prop = props.find((p) => p.name.toUpperCase() === name);
  if (!prop) return undefined;
  return typeof prop.value === "string" ? prop.value : undefined;
}

function propTruthy(props: Prop[], name: string): boolean {
  const prop = props.find((p) => p.name.toUpperCase() === name);
  if (!prop) return false;
  if (prop.value === true) return true;
  return typeof prop.value === "string" && prop.value.trim().toUpperCase() === "TRUE";
}

/**
 * Block URL schemes that execute script. Everything else (http,
 * https, mailto, tel, fragments, relative paths, data:image) passes
 * through and is attribute-escaped at emission.
 */
function safeUrl(url: string): string {
  const trimmed = url.trim();
  if (/^(javascript|vbscript)\s*:/i.test(trimmed)) return "#";
  if (/^data\s*:\s*text\/html/i.test(trimmed)) return "#";
  return trimmed;
}

const LANGUAGES: Record<string, string> = {
  english: "en",
  urdu: "ur",
  arabic: "ar",
  german: "de",
  spanish: "es",
  french: "fr",
};

function langCode(language: string | undefined): string {
  if (!language) return "en";
  const value = language.trim().toLowerCase();
  const mapped = LANGUAGES[value];
  if (mapped) return mapped;
  if (/^[a-z]{2}$/.test(value)) return value;
  return "en";
}

const LEAF_TAGS: Record<LeafTag, string> = {
  H1: "h1",
  H2: "h2",
  H3: "h3",
  P: "p",
  TEXT: "span",
  ITEM: "li",
  CODE: "pre",
  CELL: "span",
};

const CONTAINER_TAGS: Record<ContainerTag, string> = {
  HEADER: "header",
  NAV: "nav",
  MAIN: "main",
  SECTION: "section",
  FOOTER: "footer",
  DIV: "div",
  LIST: "ul",
  TABLE: "table",
  SIDEBAR: "aside",
  ROW: "tr",
  COLUMNS: "div",
  CAROUSEL: "div",
  CALLBAR: "nav",
};

/** Kelik STYLE property -> CSS property for instance styles (spec 3.0). */
const INSTANCE_CSS: Record<string, string> = {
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

const SHADOW_CSS: Record<string, string> = {
  card: "0 12px 34px rgba(0,0,0,0.35)",
  soft: "0 6px 18px rgba(0,0,0,0.18)",
};

function isSafeCssValue(value: string): boolean {
  if (/[{};<>\n\r]/.test(value)) return false;
  const lower = value.toLowerCase();
  return !lower.includes("url(") && !lower.includes("expression(");
}

/**
 * Inline style for a container's instance props (spec 3.0).
 * BACKGROUNDIMAGE/OVERLAY/BGALT/VISIBLE are structural (handled by
 * the renderer), STICKY becomes position:sticky on HEADER.
 */
function instanceStyle(props: Prop[], tag: string): string {
  const decls: string[] = [];
  for (const prop of props) {
    if (typeof prop.value !== "string") continue;
    const name = prop.name.toUpperCase();
    const value = prop.value.trim().replace(/\s+/g, " ");
    if (!value || !isSafeCssValue(value)) continue;
    if (name === "SHADOW") {
      const shadow = SHADOW_CSS[value.toLowerCase()];
      if (shadow) decls.push(`box-shadow:${shadow}`);
      continue;
    }
    if (name === "STICKY") {
      if (tag === "HEADER" && value.toLowerCase() === "true") {
        decls.push("position:sticky", "top:0", "z-index:50");
      }
      continue;
    }
    const cssProp = INSTANCE_CSS[name];
    if (cssProp) decls.push(`${cssProp}:${value}`);
    // A negative top margin is a deliberate overlap (e.g. a card pulled
    // over a photo). Position the element so its background paints above
    // the overlapped content instead of behind it.
    if (name === "MARGINTOP" && value.startsWith("-")) decls.push("position:relative");
  }
  return decls.length > 0 ? ` style="${escapeAttr(decls.join(";"))}"` : "";
}

/** OVERLAY preset/colour -> CSS colour (spec 3.0). */
function overlayCss(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const v = value.trim().toLowerCase();
  if (v === "dark") return "rgba(0,0,0,0.45)";
  if (v === "light") return "rgba(255,255,255,0.55)";
  return isSafeCssValue(value.trim()) ? value.trim() : undefined;
}

const INPUT_TYPES: Record<string, string> = {
  TEXT: "text",
  EMAIL: "email",
  PASSWORD: "password",
  NUMBER: "number",
  TEL: "tel",
  DATE: "date",
  URL: "url",
  SEARCH: "search",
};

interface RenderContext {
  /** Counter for unique mobile-toggle checkbox ids (spec 3.1). */
  toggle?: number;
  /** Input ids already used, so duplicates get a numeric suffix. */
  usedIds: Set<string>;
  registry?: PluginRegistry;
  /** STYLE rules by selector (for BACKGROUNDIMAGE/BGALT resolution). */
  rules: Map<string, Prop[]>;
  /** Kelik Data tables by name (spec 3.3), for DATATABLE/DATAFORM. */
  data: Map<string, DataTableSchema>;
}

function ruleProp(ctx: RenderContext, tag: string, name: string): string | undefined {
  return propString(ctx.rules.get(tag) ?? [], name);
}

/** Effective background-image props for a container (instance wins over rule). */
function bgImageProps(
  ctx: RenderContext,
  tag: string,
  props: Prop[],
): { src: string; overlay?: string; alt: string } | null {
  const src = propString(props, "BACKGROUNDIMAGE") ?? ruleProp(ctx, tag, "BACKGROUNDIMAGE");
  if (!src) return null;
  return {
    src: safeUrl(src),
    overlay: overlayCss(propString(props, "OVERLAY") ?? ruleProp(ctx, tag, "OVERLAY")),
    alt: propString(props, "BGALT") ?? ruleProp(ctx, tag, "BGALT") ?? "",
  };
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "field";
}

function uniqueId(ctx: RenderContext, base: string): string {
  let id = base;
  let n = 2;
  while (ctx.usedIds.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  ctx.usedIds.add(id);
  return id;
}

function dimension(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const cleaned = value.trim().replace(/px$/i, "");
  return cleaned === "" ? undefined : cleaned;
}

function renderPropBlock(node: PropBlockNode, inForm: boolean, ctx: RenderContext): string {
  const props = node.props;
  switch (node.kind) {
    case "Image": {
      const src = safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "");
      const alt = propString(props, "ALT") ?? "";
      const heightRaw = propString(props, "HEIGHT");
      // Cover-height images are hero/card lead images: load eagerly so
      // they paint with the page instead of waiting on lazy heuristics.
      const eager = heightRaw !== undefined && heightRaw.trim().toLowerCase() !== "auto";
      let html = `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="${eager ? "eager" : "lazy"}" decoding="${eager ? "sync" : "async"}"`;
      const width = dimension(propString(props, "WIDTH"));
      if (width) html += ` width="${escapeAttr(width)}"`;
      const height = dimension(heightRaw);
      if (height) html += ` height="${escapeAttr(height)}"`;
      // Spec 3.0: RADIUS rounds the corners; HEIGHT (not "auto")
      // cover-crops to the box. Without HEIGHT the stylesheet's
      // max-width:100%/height:auto preserves the aspect ratio.
      const decls: string[] = [];
      const radius = propString(props, "RADIUS");
      if (radius && isSafeCssValue(radius)) decls.push(`border-radius:${radius.trim()}`);
      if (heightRaw && heightRaw.trim().toLowerCase() !== "auto") {
        // display:block keeps the image in block painting order, so a
        // following negative-margin card paints over it instead of the
        // image covering the card's background.
        decls.push(`height:${heightRaw.trim()}`, "object-fit:cover", "display:block");
        const pos = (propString(props, "POSITION") ?? "center").trim().toLowerCase();
        decls.push(`object-position:${pos === "top" ? "50% 0%" : pos === "bottom" ? "50% 100%" : "50% 50%"}`);
        decls.push(width ? `width:${width}px` : "width:100%");
      }
      if (decls.length > 0) html += ` style="${escapeAttr(decls.join(";"))}"`;
      return html + ">";
    }
    case "Slide": {
      // A SLIDE outside CAROUSEL (KL3025) falls back to image + caption.
      const src = safeUrl(propString(props, "SOURCE") ?? "");
      const alt = propString(props, "ALT") ?? "";
      const caption = propString(props, "CAPTION") ?? "";
      const di = caption.indexOf(" — ");
      const figcaption = caption
        ? di >= 0
          ? `<figcaption><strong>${escapeHtml(caption.slice(0, di))}</strong>${escapeHtml(caption.slice(di))}</figcaption>`
          : `<figcaption>${escapeHtml(caption)}</figcaption>`
        : "";
      return `<figure><img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="lazy" decoding="async">${figcaption}</figure>`;
    }
    case "Link": {
      const url = safeUrl(propString(props, "URL") ?? "#");
      const text = propString(props, "TEXT") ?? node.text ?? propString(props, "URL") ?? "Link";
      const bg = propString(props, "BACKGROUND");
      if (bg && isSafeCssValue(bg)) {
        // Pill CTA link (spec 3.0).
        const decls = [`background:${bg.trim()}`];
        const color = propString(props, "COLOR");
        decls.push(`color:${color && isSafeCssValue(color) ? color.trim() : "#ffffff"}`);
        const radius = propString(props, "RADIUS");
        if (radius && isSafeCssValue(radius)) decls.push(`border-radius:${radius.trim()}`);
        const border = propString(props, "BORDER");
        if (border && isSafeCssValue(border)) decls.push(`border:${border.trim()}`);
        const width = (propString(props, "WIDTH") ?? "").trim().toLowerCase();
        if (width === "full") decls.push("width:100%");
        else if (width && isSafeCssValue(width)) decls.push(`width:${width}`);
        const active = propTruthy(props, "ACTIVE") ? ` aria-current="page"` : "";
        return `<a href="${escapeAttr(url)}" class="pill"${active} style="${escapeAttr(decls.join(";"))}">${escapeHtml(text)}</a>`;
      }
      const active = propTruthy(props, "ACTIVE") ? ` class="active" aria-current="page"` : "";
      const color = propString(props, "COLOR");
      const style =
        color && isSafeCssValue(color) ? ` style="color:${escapeAttr(color.trim())}"` : "";
      return `<a href="${escapeAttr(url)}"${active}${style}>${escapeHtml(text)}</a>`;
    }
    case "Button": {
      const action = (propString(props, "ACTION") ?? "").trim().toUpperCase();
      const type = inForm && action === "SUBMIT_FORM" ? "submit" : "button";
      const actionAttr = action ? ` data-kelik-action="${escapeAttr(action)}"` : "";
      const variant = (propString(props, "VARIANT") ?? "").trim().toLowerCase();
      const variantClass =
        variant === "dark" || variant === "outline" || variant === "pill"
          ? ` class="${variant}"`
          : "";
      const decls: string[] = [];
      const bg = propString(props, "BACKGROUND");
      const color = propString(props, "COLOR");
      if (variant === "outline") {
        if (bg && isSafeCssValue(bg)) decls.push(`border-color:${bg.trim()}`, `color:${bg.trim()}`);
        if (color && isSafeCssValue(color)) decls.push(`color:${color.trim()}`);
      } else {
        if (bg && isSafeCssValue(bg)) decls.push(`background:${bg.trim()}`);
        if (color && isSafeCssValue(color)) decls.push(`color:${color.trim()}`);
      }
      const width = (propString(props, "WIDTH") ?? "").trim().toLowerCase();
      if (width === "full") decls.push("width:100%");
      else if (width && isSafeCssValue(width)) decls.push(`width:${width}`);
      const style = decls.length > 0 ? ` style="${escapeAttr(decls.join(";"))}"` : "";
      const text = propString(props, "TEXT") ?? node.text ?? "Button";
      return `<button type="${type}"${variantClass}${actionAttr}${style}>${escapeHtml(text)}</button>`;
    }
    case "Input": {
      const name = propString(props, "NAME") ?? "field";
      const id = uniqueId(ctx, `f-${slugify(name)}`);
      const type = INPUT_TYPES[(propString(props, "TYPE") ?? "TEXT").trim().toUpperCase()] ?? "text";
      const placeholder = propString(props, "PLACEHOLDER");
      let html = `<label for="${escapeAttr(id)}">${escapeHtml(name)}</label>`;
      html += `<input id="${escapeAttr(id)}" type="${type}" name="${escapeAttr(name)}"`;
      if (placeholder) html += ` placeholder="${escapeAttr(placeholder)}"`;
      if (propTruthy(props, "REQUIRED")) html += " required";
      return html + ">";
    }
    case "Video": {
      const src = safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "");
      return `<video controls src="${escapeAttr(src)}"></video>`;
    }
  }
}

/**
 * Render page-flow children (BODY children, or MAIN children — MAIN
 * is transparent, spec 3.0): HEADER/SECTION/FOOTER/MAIN render as
 * full-width elements carrying their own inner `.wrap`; runs of
 * other nodes are grouped into a `.wrap` column div.
 */
/**
 * Kelik Data panel (spec 3.3): the static skeleton the runtime
 * mounts into. The visible text is exactly dataViewLabels() —
 * heading, note, field labels, then the submit button (form) or the
 * loading line (table) — so the AST/mirror token streams agree and
 * dynamic records are never claimed as static content.
 */
function renderDataView(node: DataViewNode, ctx: RenderContext): string {
  const table = ctx.data.get(node.table);
  const title = dataViewTitle(node);
  const labels = dataViewLabels(node, table);
  const note = labels[1] as string;
  if (node.kind === "DataTable") {
    const editable = dataViewEditable(node) ? "true" : "false";
    const head = (table?.fields ?? [])
      .map((f) => `<th>${escapeHtml(labelFor(f.name))}</th>`)
      .join("");
    return (
      `<section class="kelik-data" data-kelik-table="${escapeAttr(node.table)}" data-kelik-view="table" data-kelik-editable="${editable}">` +
      `<h2>${escapeHtml(title)}</h2>` +
      `<p class="kd-note">${escapeHtml(note)}</p>` +
      `<div class="kd-mount"><table class="kd-table"><thead><tr>${head}</tr></thead><tbody></tbody></table></div>` +
      `<p class="kd-status" role="status">${escapeHtml(DATA_STRINGS.loading)}</p>` +
      `</section>`
    );
  }
  const submit = effectiveSubmitMode(node, table);
  const fields = (table?.fields ?? [])
    .map((f) => {
      const id = uniqueId(ctx, `kd-${slugify(node.table)}-${slugify(f.name)}`);
      const type =
        f.type === "EMAIL"
          ? "email"
          : f.type === "TEL"
            ? "tel"
            : f.type === "NUMBER"
              ? "number"
              : f.type === "DATE"
                ? "date"
                : f.type === "PASSWORD"
                  ? "password"
                  : "text";
      const required = f.required ? " required" : "";
      return (
        `<div class="kd-field"><label for="${escapeAttr(id)}">${escapeHtml(labelFor(f.name))}</label>` +
        `<input id="${escapeAttr(id)}" name="${escapeAttr(f.name)}" data-field="${escapeAttr(f.name)}" type="${type}"${required}></div>`
      );
    })
    .join("");
  return (
    `<section class="kelik-data" data-kelik-table="${escapeAttr(node.table)}" data-kelik-view="form" data-kelik-submit="${submit}">` +
    `<h2>${escapeHtml(title)}</h2>` +
    `<p class="kd-note">${escapeHtml(note)}</p>` +
    `<form class="kd-form">${fields}<button type="submit" class="kd-btn kd-primary">${escapeHtml(dataFormButton(node))}</button></form>` +
    `<p class="kd-status" role="status"></p>` +
    `</section>`
  );
}

function renderFlow(children: BodyNode[], inForm: boolean, ctx: RenderContext): string {
  let out = "";
  let buffer: BodyNode[] = [];
  const flush = (): void => {
    if (buffer.length === 0) return;
    out += `<div class="wrap">${buffer.map((c) => renderNode(c, inForm, ctx, false)).join("")}</div>`;
    buffer = [];
  };
  for (const child of children) {
    if (
      child.kind === "Container" &&
      (child.tag === "HEADER" || child.tag === "SECTION" || child.tag === "FOOTER" || child.tag === "MAIN")
    ) {
      flush();
      out += renderNode(child, inForm, ctx, true);
    } else {
      buffer.push(child);
    }
  }
  flush();
  return out;
}

/**
 * Heading text with spec 3.1 ACCENT segments wrapped in coloured
 * spans. Segments are matched sequentially (semantic analysis
 * guarantees they occur in order); the concatenated text is
 * identical to the plain heading, so proof tokens are unchanged.
 */
function accentHtml(node: LeafNode): string {
  if (!node.accents || node.accents.length === 0) return escapeHtml(node.text);
  let out = "";
  let cursor = 0;
  for (const accent of node.accents) {
    const at = node.text.indexOf(accent.text, cursor);
    if (at < 0) continue;
    out += escapeHtml(node.text.slice(cursor, at));
    const color = accent.color.trim();
    const safe = /^#[0-9a-fA-F]{3,8}$/.test(color) || /^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(color) || /^[a-zA-Z]+$/.test(color);
    out += safe
      ? `<span style="color:${escapeAttr(color)};font-size:inherit;font-weight:inherit;line-height:inherit">${escapeHtml(accent.text)}</span>`
      : escapeHtml(accent.text);
    cursor = at + accent.text.length;
  }
  out += escapeHtml(node.text.slice(cursor));
  return out;
}

const BURGER_SVG =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';

/**
 * Header children with the spec 3.1 mobile menu: when the header
 * holds a NAV, a checkbox + hamburger label precede it. Desktop
 * CSS always shows the nav; mobile CSS hides it until the box is
 * checked. The pill CTA stays in the header row beside the button.
 */
function renderHeaderChildren(node: ContainerNode, inForm: boolean, ctx: RenderContext): string {
  const hasNav = node.children.some((c) => c.kind === "Container" && c.tag === "NAV");
  if (!hasNav) return node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
  ctx.toggle = (ctx.toggle ?? 0) + 1;
  const id = `k-mnav-${ctx.toggle}`;
  return node.children
    .map((c) => {
      if (c.kind === "Container" && c.tag === "NAV") {
        const navStyle = instanceStyle(c.props ?? [], c.tag);
        const links = c.children.map((x) => renderNode(x, inForm, ctx, false)).join("");
        return `<input type="checkbox" id="${id}" class="k-tgl"><label for="${id}" class="k-mnav-b" aria-label="Menu">${BURGER_SVG}</label><nav class="k-mnav"${navStyle}>${links}</nav>`;
      }
      return renderNode(c, inForm, ctx, false);
    })
    .join("");
}

const KELIK_KEYWORDS: ReadonlySet<string> = new Set([
  "PAGE", "HEAD", "STYLE", "BODY", "SCRIPT", "H1", "H2", "H3", "P", "TEXT", "ITEM",
  "CODE", "CELL", "HEADER", "NAV", "MAIN", "SECTION", "FOOTER", "DIV", "LIST",
  "TABLE", "SIDEBAR", "ROW", "COLUMNS", "CAROUSEL", "CALLBAR", "IMAGE", "LINK",
  "BUTTON", "INPUT", "VIDEO", "FORM", "SLIDE", "END", "ACCENT", "TITLE",
  "HIGHLIGHT", "TRUE", "FALSE",
]);

/**
 * Deterministic Kelik syntax colouring (spec 3.1): comments,
 * strings, keywords and numbers wrapped in spans. Tokenisation
 * mirrors the canvas highlighter; all text is escaped first.
 */
function highlightKelik(text: string): string {
  const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*")|\b([A-Z][A-Z0-9]*)\b|(\b[0-9]+(?:\.[0-9]+)?\b)/gm;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out += escapeHtml(text.slice(last, m.index));
    const cls = m[1] ? "tk-c" : m[2] ? "tk-s" : m[3] ? (KELIK_KEYWORDS.has(m[3]) ? "tk-k" : "") : "tk-n";
    out += cls ? `<span class="${cls}">${escapeHtml(m[0])}</span>` : escapeHtml(m[0]);
    last = m.index + m[0].length;
  }
  out += escapeHtml(text.slice(last));
  return out;
}

function renderNode(node: BodyNode, inForm: boolean, ctx: RenderContext, flow = false): string {
  switch (node.kind) {
    case "Leaf": {
      if (node.tag === "CODE") {
        const body = node.highlight ? highlightKelik(node.text) : escapeHtml(node.text);
        if (node.codeTitle !== undefined) {
          return `<div class="codewin"><div class="codebar"><span class="cdot" aria-hidden="true"></span><span class="cdot" aria-hidden="true"></span><span class="cdot" aria-hidden="true"></span><span class="codetitle">${escapeHtml(node.codeTitle)}</span></div><pre><code>${body}</code></pre></div>`;
        }
        return `<pre><code>${body}</code></pre>`;
      }
      const tag = LEAF_TAGS[node.tag];
      return `<${tag}>${accentHtml(node)}</${tag}>`;
    }
    case "Container": {
      const props = node.props ?? [];
      const style = instanceStyle(props, node.tag);
      if (node.tag === "TABLE") {
        const rowNodes = node.children.filter(
          (c) => c.kind === "Container" && c.tag === "ROW",
        );
        if (rowNodes.length > 0) {
          const rows = rowNodes
            .map((row, ri) => {
              const cellTag = ri === 0 ? "th" : "td";
              const cells =
                row.kind === "Container"
                  ? row.children
                      .filter((c) => c.kind === "Leaf")
                      .map(
                        (c) =>
                          `<${cellTag}>${escapeHtml(c.kind === "Leaf" ? c.text : "")}</${cellTag}>`,
                      )
                      .join("")
                  : "";
              return `<tr>${cells}</tr>`;
            })
            .join("");
          return `<table${style}>${rows}</table>`;
        }
      }
      if (node.tag === "COLUMNS") {
        const n = Math.max(1, node.children.length);
        const gap = propString(props, "GAP") ?? ruleProp(ctx, "COLUMNS", "GAP") ?? "24px";
        const gridStyle = `grid-template-columns:repeat(${n},1fr);gap:${isSafeCssValue(gap) ? gap.trim() : "24px"}`;
        const extra = style ? style.slice(8, -1) : "";
        const combined = ` style="${escapeAttr(extra ? `${gridStyle};${extra}` : gridStyle)}"`;
        const inner = node.children
          .map((c) =>
            c.kind === "Container" && (c.tag === "DIV" || c.tag === "SECTION")
              ? renderNode(c, inForm, ctx, false)
              : `<div>${renderNode(c, inForm, ctx, false)}</div>`,
          )
          .join("");
        // Spec 3.1 mobile columns: fixed-width children flow into
        // wrapped rows; four plain children form a 2x2 grid.
        const childStyled = (c: BodyNode): boolean =>
          c.kind === "Container" &&
          (c.props ?? []).some((p) =>
            ["BACKGROUND", "BORDER", "SHADOW", "BACKGROUNDIMAGE"].includes(p.name.toUpperCase()),
          );
        const childFixed = (c: BodyNode): boolean =>
          c.kind === "Container" &&
          (c.props ?? []).some(
            (p) => p.name.toUpperCase() === "WIDTH" && typeof p.value === "string" && /px$/.test(p.value.trim()),
          );
        const colsClass =
          node.children.length >= 2 && node.children.every(childFixed)
            ? "cols cols-flow"
            : node.children.length === 4 && !node.children.some(childStyled)
              ? "cols cols-2m"
              : "cols";
        return `<div class="${colsClass}"${combined}>${inner}</div>`;
      }
      if (node.tag === "CAROUSEL") {
        const slides = node.children.filter((c) => c.kind === "Slide") as PropBlockNode[];
        const heightRaw =
          propString(props, "HEIGHT") ?? ruleProp(ctx, "CAROUSEL", "HEIGHT") ?? "380px";
        const height = isSafeCssValue(heightRaw) ? heightRaw.trim() : "380px";
        const pvRaw = propString(props, "VISIBLE") ?? ruleProp(ctx, "CAROUSEL", "VISIBLE") ?? "1";
        const pv = Math.min(4, Math.max(1, parseInt(pvRaw, 10) || 1));
        const figures = slides
          .map((slide, slideIndex) => {
            const src = safeUrl(propString(slide.props, "SOURCE") ?? "");
            const alt = propString(slide.props, "ALT") ?? "";
            const caption = propString(slide.props, "CAPTION") ?? "";
            const di = caption.indexOf(" — ");
            const captionHtml = caption
              ? di >= 0
                ? `<figcaption><strong>${escapeHtml(caption.slice(0, di))}</strong>${escapeHtml(caption.slice(di))}</figcaption>`
                : `<figcaption>${escapeHtml(caption)}</figcaption>`
              : "";
            return `<figure><img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="${slideIndex < pv ? "eager" : "lazy"}" decoding="${slideIndex < pv ? "sync" : "async"}" style="height:${escapeAttr(height)};object-fit:cover;width:100%">${captionHtml}</figure>`;
          })
          .join("");
        const dots = slides
          .map(
            (_s, i) =>
              `<button type="button" class="car-dot${i === 0 ? " active" : ""}" data-i="${i}" aria-label="Slide ${i + 1}"></button>`,
          )
          .join("");
        const extra = style ? style.slice(8, -1) : "";
        const combined = ` style="--pv:${pv}${extra ? `;${extra}` : ""}"`;
        return `<div class="car" data-car${combined}><div class="car-track">${figures}</div><div class="car-ctl"><button type="button" class="car-prev" aria-label="Previous slides"><span aria-hidden="true">‹</span></button><div class="car-dots">${dots}</div><button type="button" class="car-next" aria-label="Next slides"><span aria-hidden="true">›</span></button></div></div>`;
      }
      if (node.tag === "MAIN") {
        return `<main${style}>${renderFlow(node.children, inForm, ctx)}</main>`;
      }
      if (node.tag === "CALLBAR") {
        const inner = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
        return `<nav class="callbar" aria-label="Quick contact"${style}>${inner}</nav>`;
      }
      if (node.tag === "SIDEBAR") {
        ctx.toggle = (ctx.toggle ?? 0) + 1;
        const id = `k-sb-${ctx.toggle}`;
        const inner = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
        return `<aside${style}><input type="checkbox" id="${id}" class="k-tgl"><label for="${id}" class="k-sb-b" aria-label="Chapters"><span aria-hidden="true">Chapters ▾</span></label><div class="sb-links">${inner}</div></aside>`;
      }
      const tag = CONTAINER_TAGS[node.tag];
      const bg = bgImageProps(ctx, node.tag, props);
      const hasBg =
        bg !== null ||
        propString(props, "BACKGROUND") !== undefined ||
        ruleProp(ctx, node.tag, "BACKGROUND") !== undefined;
      const isBandTag = node.tag === "HEADER" || node.tag === "SECTION" || node.tag === "FOOTER";
      if (flow && isBandTag) {
        // Full-bleed band (spec 3.0): the element spans the
        // viewport; its content sits in the .wrap column.
        const classes = [hasBg ? "band" : "", bg ? "k-bgsec" : ""].filter(Boolean).join(" ");
        const classAttr = classes ? ` class="${classes}"` : "";
        const bgLayer = bg
          ? `<img class="k-bg" src="${escapeAttr(bg.src)}" alt="${escapeAttr(bg.alt)}">${bg.overlay ? `<span class="k-ov" style="background:${escapeAttr(bg.overlay)}"></span>` : ""}`
          : "";
        const inner = renderHeaderChildren(node, inForm, ctx);
        return `<${tag}${classAttr}${style}>${bgLayer}<div class="wrap">${inner}</div></${tag}>`;
      }
      const inner =
        node.tag === "HEADER"
          ? renderHeaderChildren(node, inForm, ctx)
          : node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
      if (bg) {
        const bgLayer = `<img class="k-bg" src="${escapeAttr(bg.src)}" alt="${escapeAttr(bg.alt)}">${bg.overlay ? `<span class="k-ov" style="background:${escapeAttr(bg.overlay)}"></span>` : ""}`;
        return `<${tag} class="k-bgsec"${style}>${bgLayer}<div style="position:relative">${inner}</div></${tag}>`;
      }
      return `<${tag}${style}>${inner}</${tag}>`;
    }
    case "Form": {
      const title = node.title ? `<h2>${escapeHtml(node.title)}</h2>` : "";
      const inner = node.children.map((c) => renderNode(c, true, ctx, false)).join("");
      return `<form class="kelik-form" id="contact">${title}${inner}</form>`;
    }
    case "Plugin": {
      const command = pluginCommand(ctx.registry, node);
      // Unknown plugin command: render nothing (semantic analysis
      // reports KL3015 upstream, so codegen only sees this when
      // called directly without the semantic phase).
      if (!command) return "";
      const rendered = command.renderHtml(node, pluginHelpers);
      const children = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
      return rendered + children;
    }
    case "DataTable":
    case "DataForm":
      return renderDataView(node, ctx);
    default:
      return renderPropBlock(node, inForm, ctx);
  }
}

/**
 * Visible-text tokens of the page from the AST side, mirroring
 * renderNode's semantics exactly (same fallbacks, same table
 * handling), for the proof record's mirror-equivalence hash.
 */
export function astVisibleTokens(
  ast: ProgramNode,
  registry?: PluginRegistry,
  badgeText?: string | null,
): string[] {
  const tokens: string[] = [];
  const rules = new Map<string, Prop[]>();
  for (const rule of ast.page?.style?.rules ?? []) {
    rules.set(rule.selector.toUpperCase(), rule.props);
  }
  const walk = (node: BodyNode): void => {
    switch (node.kind) {
      case "Leaf":
        if (node.tag === "CODE" && node.codeTitle) tokens.push(node.codeTitle);
        tokens.push(node.text);
        return;
      case "Container": {
        // Hero background image alt (spec 3.0), matching the
        // renderer's <img class="k-bg" alt="…"> token.
        const props = node.props ?? [];
        const bgSrc =
          propString(props, "BACKGROUNDIMAGE") ??
          propString(rules.get(node.tag) ?? [], "BACKGROUNDIMAGE");
        if (bgSrc) {
          tokens.push(
            propString(props, "BGALT") ?? propString(rules.get(node.tag) ?? [], "BGALT") ?? "",
          );
        }
        if (node.tag === "TABLE") {
          const rows = node.children.filter(
            (c) => c.kind === "Container" && c.tag === "ROW",
          );
          if (rows.length > 0) {
            for (const row of rows) {
              if (row.kind !== "Container") continue;
              for (const cell of row.children) {
                if (cell.kind === "Leaf") tokens.push(cell.text);
              }
            }
            return;
          }
        }
        for (const child of node.children) walk(child);
        return;
      }
      case "Form":
        if (node.title) tokens.push(node.title);
        for (const child of node.children) walk(child);
        return;
      case "Plugin": {
        const command = pluginCommand(registry, node);
        if (command) tokens.push(...extractTokens(command.renderHtml(node, pluginHelpers)));
        for (const child of node.children) walk(child);
        return;
      }
      case "Image":
        tokens.push(propString(node.props, "ALT") ?? "");
        return;
      case "Slide": {
        tokens.push(propString(node.props, "ALT") ?? "");
        const caption = propString(node.props, "CAPTION");
        if (caption) {
          // One token: the renderer's <strong> name split is inline
          // markup, which extractTokens joins back into one token.
          tokens.push(caption);
        }
        return;
      }
      case "Link":
        tokens.push(
          propString(node.props, "TEXT") ?? node.text ?? propString(node.props, "URL") ?? "Link",
        );
        return;
      case "Button":
        tokens.push(propString(node.props, "TEXT") ?? node.text ?? "Button");
        return;
      case "Input":
        tokens.push(propString(node.props, "NAME") ?? "field");
        return;
      case "Video":
        return;
      case "DataTable":
      case "DataForm": {
        const tables = dataSchemaByName(ast.page ? extractDataSchema(ast.page) : []);
        tokens.push(...dataViewLabels(node, tables.get(node.table)));
        return;
      }
    }
  };
  for (const child of ast.page?.body?.children ?? []) walk(child);
  if (badgeText) tokens.push(badgeText);
  return tokens;
}

export interface HtmlBuildOptions {
  badgeText?: string | null;
  proofJson?: string;
}

/** Assemble the HTML-target document (proof payloads inserted verbatim). */
export function assembleHtml(
  ast: ProgramNode,
  css: string,
  js: string,
  registry?: PluginRegistry,
  options: HtmlBuildOptions = {},
): { doc: string; body: string } {
  const page = ast.page;
  const headProps = page?.head?.props ?? [];

  const title = propString(headProps, "TITLE") ?? page?.name ?? "Kelik Website";
  const lang = langCode(propString(headProps, "LANGUAGE"));
  const description = propString(headProps, "DESCRIPTION");
  const author = propString(headProps, "AUTHOR");

  let html = `<!DOCTYPE html><html lang="${lang}"><head>`;
  html += `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">`;
  html += `<title>${escapeHtml(title)}</title>`;
  if (description) html += `<meta name="description" content="${escapeAttr(description)}">`;
  if (author) html += `<meta name="author" content="${escapeAttr(author)}">`;
  // Proof record (spec 1.2): mirrored in a meta tag and a comment.
  html += proofMetaTag(options.proofJson ?? "");
  html += proofCommentTag(options.proofJson ?? "");
  if (css) html += `<style>${css}</style>`;
  html += "</head><body>";

  const rules = new Map<string, Prop[]>();
  for (const rule of page?.style?.rules ?? []) {
    rules.set(rule.selector.toUpperCase(), rule.props);
  }
  const ctx: RenderContext = {
    usedIds: new Set(),
    registry,
    rules,
    data: dataSchemaByName(page ? extractDataSchema(page) : []),
  };
  const children = page?.body?.children ?? [];
  let body = renderFlow(children, false, ctx);
  if (options.badgeText) {
    body += `<footer class="kelik-badge"><a href="${BADGE_URL}">${escapeHtml(options.badgeText)}</a></footer>`;
  }
  html += body;

  // Kelik Data (spec 3.3): the deterministic JSON config the data
  // runtime reads. It carries schema only — never tokens or records.
  const dataConfig = page ? dataConfigFromAst(page) : null;
  if (dataConfig) html += dataConfigScript(dataConfig);

  // The runtime is a fixed compiler-owned string (see js.ts); it
  // never contains user text, so it is emitted verbatim.
  if (js) html += `<script>${js}</script>`;
  html += "</body></html>";
  return { doc: html, body };
}

/** Full HTML-target generation: document + proof record + byte parts. */
export function generateHtmlFull(
  ast: ProgramNode,
  css: string,
  js: string,
  registry?: PluginRegistry,
  budgetBytes?: number | null,
): AssembledDocument {
  return assembleWithProof({
    target: "html",
    budgetBytes: budgetBytes !== undefined ? budgetBytes : pageBudgetBytes(ast),
    badge: pageBadge(ast),
    build: (badgeText, proofJson) => {
      const { doc, body } = assembleHtml(ast, css, js, registry, { badgeText, proofJson });
      return {
        doc,
        visibleTokens: astVisibleTokens(ast, registry, badgeText),
        mirrorTokens: extractTokens(body),
        contrast: contrastPairsHtml(css, body),
        a11yFragment: body,
        resourceUrls: extractResourceUrls(body),
        data:
          ast.page && ast.page.data.length > 0
            ? proofDataClaim(extractDataSchema(ast.page))
            : undefined,
        parts: {
          css: css ? byteLen(`<style>${css}</style>`) : 0,
          js: js ? byteLen(`<script>${js}</script>`) : 0,
          body: byteLen(body),
          ...(ast.page && dataConfigFromAst(ast.page)
            ? { data: byteLen(dataConfigScript(dataConfigFromAst(ast.page) as NonNullable<ReturnType<typeof dataConfigFromAst>>)) }
            : {}),
        },
      };
    },
  });
}

export function generateHtml(
  ast: ProgramNode,
  css: string,
  js: string,
  registry?: PluginRegistry,
): string {
  return generateHtmlFull(ast, css, js, registry).doc;
}
