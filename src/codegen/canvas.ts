/**
 * Canvas code generation (the opt-in "canvas" target; "html" is the
 * default since spec 2.0).
 *
 * Output is a minimal HTML shell whose visible body elements are a
 * <canvas> and a small "Reader view" button; the entire page is
 * drawn by generated JavaScript. There are no HTML/CSS content
 * elements and no content styling in canvas mode: the only CSS in
 * the shell is (a) a body/canvas sizing reset, (b) the
 * visually-hidden utility for the text mirror below, and (c) the
 * Reader-view styles that render that same mirror visibly when the
 * visitor asks for it. All three are shell mechanics, not content
 * presentation.
 *
 * SEO / accessibility hybrid: alongside the canvas, the shell
 * carries a semantic text mirror (<div class="kelik-mirror">) that
 * contains EXACTLY the same strings, in the same order, as the
 * canvas draws — headings, paragraphs, links, image alt text,
 * form labels, button text — structured with native landmarks
 * (header/nav/main/footer/aside). It exists so crawlers and
 * assistive technology can read the page, which makes canvas pages
 * indexable; ranking equivalence with the HTML target is NOT
 * claimed (see SPEC §7.1.3). It adds no keywords and no bot-only
 * text (anti-cloaking): visible canvas content and mirror content
 * are identical by construction, because both are generated from
 * the same scene tree. The Reader view renders this one mirror
 * visibly (single source — no divergent copy); a <noscript> style
 * un-hides it so the page still reads correctly with JS off.
 *
 * Keyboard model: interactive scene nodes carry a focus-order
 * index (`fo`) assigned in document (reading) order; the runtime
 * sorts hit regions by it, so Tab/Shift-Tab traverse links,
 * buttons, inputs and videos in reading order with a drawn focus
 * outline, Enter/Space activate, and Tab past either end moves to
 * the Reader view button.
 *
 * All strings embedded in the generated JS go through
 * JSON.stringify (with <, >, & and line-separator escaping), so
 * user text can never break out of a string literal or the
 * <script> element. No eval/Function is emitted. SCRIPT blocks
 * are ignored in v1.0.
 */

import type {
  BodyNode,
  ProgramNode,
  Prop,
  PropBlockNode,
} from "../ast.js";
import { escapeAttr, escapeHtml, pluginCommand, pluginHelpers } from "./html.js";
import type { CanvasOp, PluginRegistry } from "../plugins.js";
import {
  BADGE_URL,
  assembleWithProof,
  byteLen,
  contrastPairsCanvas,
  extractResourceUrls,
  extractTokens,
  pageBadge,
  pageBudgetBytes,
  proofCommentTag,
  proofMetaTag,
  type AssembledDocument,
  type ContrastFlags,
} from "../proof.js";
import { EDIT_JS_HELPERS, makeEditSpan, type EditSpan } from "../edit.js";
import type { SourceSpan } from "../diagnostics.js";

/* ------------------------------------------------------------------ */
/* Small helpers (mirroring html.ts semantics)                         */
/* ------------------------------------------------------------------ */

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

/** Accept only plain CSS colours; anything else falls back. */
function safeColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const v = value.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v;
  if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(v)) return v;
  if (/^[a-zA-Z]+$/.test(v)) return v;
  return fallback;
}

function parsePx(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function safeFont(value: string | undefined): string {
  const fallback = "system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  if (!value) return fallback;
  const v = value.replace(/[^a-zA-Z0-9 ,'"-]/g, "").trim();
  return v || fallback;
}

function safeAlign(value: string | undefined): "left" | "center" | "right" {
  const v = (value ?? "").trim().toLowerCase();
  return v === "center" || v === "right" ? v : "left";
}

/** JSON for embedding in <script>: string literals stay inert. */
function embedJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/* ------------------------------------------------------------------ */
/* Scene tree: the single source both the canvas and mirror render    */
/* ------------------------------------------------------------------ */

export type SceneNode =
  | { t: "h"; l: number; x: string; e?: number }
  | { t: "p"; x: string; e?: number }
  | { t: "li"; x: string; e?: number }
  | { t: "code"; x: string; e?: number }
  | { t: "table"; rows: string[][]; er?: number[][] }
  | {
      t: "box";
      k: "stack" | "nav" | "list" | "header" | "section" | "footer" | "main" | "sidebar";
      c: SceneNode[];
    }
  | { t: "a"; href: string; x: string; act?: number; fo?: number; e?: number }
  | { t: "btn"; x: string; act: string; sub?: number; dark?: number; fo?: number; e?: number }
  | { t: "img"; src: string; alt: string; w: number; h: number }
  | { t: "in"; name: string; type: string; ph: string; req: number; fo?: number }
  | { t: "form"; title: string; c: SceneNode[] }
  | { t: "vid"; src: string; fo?: number }
  | { t: "quote"; x: string; attr: string }
  | { t: "spacer"; h: number }
  | { t: "plugin"; html: string; ops: SceneNode[]; c: SceneNode[] };

/**
 * Click-to-Edit scene-building context (spec 2.1): while building
 * an edit-mode scene, every text-bearing node registers the source
 * span of its string literal and carries the span's id as `e`.
 * Absent in normal compiles, so non-edit scenes are unchanged.
 */
interface EditCtx {
  source: string;
  spans: EditSpan[];
}

/** Register an editable literal; returns its box id (undefined when not editable). */
function regSpan(
  ec: EditCtx | undefined,
  kind: string,
  literalSpan: SourceSpan | undefined,
  text: string,
): number | undefined {
  if (!ec || !literalSpan) return undefined;
  const id = ec.spans.length;
  ec.spans.push(makeEditSpan(id, kind, ec.source, literalSpan, text));
  return id;
}

function scenePropBlock(node: PropBlockNode, inForm: boolean, ec?: EditCtx): SceneNode {
  const props = node.props;
  switch (node.kind) {
    case "Image":
      return {
        t: "img",
        src: safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? ""),
        alt: propString(props, "ALT") ?? "",
        w: parsePx(propString(props, "WIDTH"), 0),
        h: parsePx(propString(props, "HEIGHT"), 0),
      };
    case "Link": {
      const textProp = props.find((p) => p.name.toUpperCase() === "TEXT");
      const link: SceneNode = {
        t: "a",
        href: safeUrl(propString(props, "URL") ?? "#"),
        x: propString(props, "TEXT") ?? node.text ?? propString(props, "URL") ?? "Link",
      };
      if (propTruthy(props, "ACTIVE")) link.act = 1;
      // Editable only when the visible text comes from a TEXT literal
      // (a link defaulting to its URL has no text literal to rewrite).
      if (textProp && typeof textProp.value === "string") {
        const e = regSpan(ec, "LINK", textProp.valueSpan, link.x);
        if (e !== undefined) link.e = e;
      }
      return link;
    }
    case "Button": {
      const act = (propString(props, "ACTION") ?? "").trim().toUpperCase();
      const btn: SceneNode = {
        t: "btn",
        x: propString(props, "TEXT") ?? node.text ?? "Button",
        act,
      };
      if (inForm && act === "SUBMIT_FORM") btn.sub = 1;
      if ((propString(props, "VARIANT") ?? "").trim().toLowerCase() === "dark") btn.dark = 1;
      const textProp = props.find((p) => p.name.toUpperCase() === "TEXT");
      const e =
        textProp && typeof textProp.value === "string"
          ? regSpan(ec, "BUTTON", textProp.valueSpan, btn.x)
          : regSpan(ec, "BUTTON", node.textSpan, btn.x);
      if (e !== undefined) btn.e = e;
      return btn;
    }
    case "Input":
      return {
        t: "in",
        name: propString(props, "NAME") ?? "field",
        type: (propString(props, "TYPE") ?? "TEXT").trim().toUpperCase(),
        ph: propString(props, "PLACEHOLDER") ?? "",
        req: propTruthy(props, "REQUIRED") ? 1 : 0,
      };
    case "Video":
      return { t: "vid", src: safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "") };
  }
}

/** Convert one plugin CanvasOp into a scene node for the layout engine. */
function opToScene(op: CanvasOp): SceneNode {
  switch (op.op) {
    case "heading":
      return { t: "h", l: op.level, x: op.text };
    case "text":
      return { t: "p", x: op.text };
    case "quote":
      return { t: "quote", x: op.text, attr: op.attribution ?? "" };
    case "button":
      return { t: "btn", x: op.text, act: (op.action ?? "").trim().toUpperCase() };
    case "image":
      return { t: "img", src: safeUrl(op.src), alt: op.alt, w: 0, h: 0 };
    case "spacer":
      return { t: "spacer", h: Math.max(0, op.height) };
    default:
      return { t: "spacer", h: 0 };
  }
}

function sceneNode(
  node: BodyNode,
  inForm: boolean,
  registry?: PluginRegistry,
  ec?: EditCtx,
): SceneNode {
  switch (node.kind) {
    case "Plugin": {
      const command = pluginCommand(registry, node);
      // Unknown plugin command: render nothing (semantic reports
      // KL3015 upstream).
      if (!command) return { t: "spacer", h: 0 };
      return {
        t: "plugin",
        html: command.renderHtml(node, pluginHelpers),
        ops: command.renderCanvas(node, pluginHelpers).map(opToScene),
        c: node.children.map((c) => sceneNode(c, inForm, registry, ec)),
      };
    }
    case "Leaf": {
      const e = regSpan(ec, node.tag, node.textSpan, node.text);
      if (node.tag === "H1") return { t: "h", l: 1, x: node.text, ...(e !== undefined ? { e } : {}) };
      if (node.tag === "H2") return { t: "h", l: 2, x: node.text, ...(e !== undefined ? { e } : {}) };
      if (node.tag === "H3") return { t: "h", l: 3, x: node.text, ...(e !== undefined ? { e } : {}) };
      if (node.tag === "ITEM") return { t: "li", x: node.text, ...(e !== undefined ? { e } : {}) };
      if (node.tag === "CODE") return { t: "code", x: node.text, ...(e !== undefined ? { e } : {}) };
      // CELL outside a table ROW (KL3020 upstream) falls back to text.
      return { t: "p", x: node.text, ...(e !== undefined ? { e } : {}) };
    }
    case "Container": {
      if (node.tag === "TABLE") {
        const rowNodes = node.children.filter(
          (c) => c.kind === "Container" && c.tag === "ROW",
        );
        if (rowNodes.length > 0) {
          const rows = rowNodes.map((row) =>
            row.kind === "Container"
              ? row.children
                  .filter((c) => c.kind === "Leaf")
                  .map((c) => (c.kind === "Leaf" ? c.text : ""))
              : [],
          );
          const table: SceneNode = { t: "table", rows };
          if (ec) {
            table.er = rowNodes.map((row) =>
              row.kind === "Container"
                ? row.children
                    .filter((c) => c.kind === "Leaf")
                    .map((c) =>
                      c.kind === "Leaf"
                        ? (regSpan(ec, "CELL", c.textSpan, c.text) ?? -1)
                        : -1,
                    )
                : [],
            );
          }
          return table;
        }
        // Legacy v1.0 table without ROW children: stacked content.
        return { t: "box", k: "stack", c: node.children.map((c) => sceneNode(c, inForm, registry, ec)) };
      }
      const k =
        node.tag === "NAV"
          ? "nav"
          : node.tag === "LIST"
            ? "list"
            : node.tag === "HEADER"
              ? "header"
              : node.tag === "SECTION"
                ? "section"
                : node.tag === "FOOTER"
                  ? "footer"
                  : node.tag === "MAIN"
                    ? "main"
                    : node.tag === "SIDEBAR"
                      ? "sidebar"
                      : "stack";
      return { t: "box", k, c: node.children.map((c) => sceneNode(c, inForm, registry, ec)) };
    }
    case "Form":
      return {
        t: "form",
        title: node.title ?? "",
        c: node.children.map((c) => sceneNode(c, true, registry, ec)),
      };
    default:
      return scenePropBlock(node, inForm, ec);
  }
}

/* ------------------------------------------------------------------ */
/* Theme from STYLE                                                    */
/* ------------------------------------------------------------------ */

export interface Theme {
  bg: string;
  fg: string;
  font: string;
  base: number;
  align: string;
  btnBg: string;
  btnFg: string;
  btnR: number;
  btnDark: string;
  link: string;
  h1: { s: number; c: string; a: string };
  h2: { s: number; c: string; a: string };
  h3: { s: number; c: string; a: string };
  p: { s: number; c: string; a: string };
  /** CODE box: monospace family, size, background, text colour. */
  mono: string;
  codeS: number;
  codeBg: string;
  codeFg: string;
  /** SECTION band (empty string = no band). */
  secBg: string;
  secFg: string;
  secR: number;
  /** HEADER band (empty string = no band). */
  hdrBg: string;
  hdrFg: string;
  /** SIDEBAR column. */
  sbBg: string;
  sbFg: string;
  sbW: number;
}

function buildTheme(ast: ProgramNode): Theme {
  const style = ast.page?.style;
  const global = style?.props ?? [];
  const rules = new Map<string, Prop[]>();
  for (const rule of style?.rules ?? []) {
    rules.set(rule.selector.toUpperCase(), rule.props);
  }
  const ruleProp = (selector: string, name: string): string | undefined => {
    const props = rules.get(selector);
    return props ? propString(props, name) : undefined;
  };

  const fg = safeColor(propString(global, "COLOR"), "#111111");
  const base = parsePx(propString(global, "SIZE"), 16);
  const align = safeAlign(propString(global, "ALIGN"));

  const heading = (level: number, scale: number) => ({
    s: parsePx(ruleProp(`H${level}`, "SIZE"), Math.round(base * scale)),
    c: safeColor(ruleProp(`H${level}`, "COLOR"), fg),
    a: safeAlign(ruleProp(`H${level}`, "ALIGN") ?? align),
  });

  return {
    bg: safeColor(propString(global, "BACKGROUND"), "#ffffff"),
    fg,
    font: safeFont(propString(global, "FONT")),
    base,
    align,
    btnBg: safeColor(ruleProp("BUTTON", "BACKGROUND"), "#0b57d0"),
    btnFg: safeColor(ruleProp("BUTTON", "COLOR"), "#ffffff"),
    btnR: parsePx(ruleProp("BUTTON", "RADIUS"), 8),
    btnDark: "#282A35",
    link: safeColor(ruleProp("LINK", "COLOR"), "#0b57d0"),
    h1: heading(1, 2.2),
    h2: heading(2, 1.7),
    h3: heading(3, 1.35),
    p: {
      s: parsePx(ruleProp("P", "SIZE"), base),
      c: safeColor(ruleProp("P", "COLOR"), fg),
      a: safeAlign(ruleProp("P", "ALIGN") ?? align),
    },
    mono: safeFont(ruleProp("CODE", "FONT") ?? "Consolas,'Courier New',monospace"),
    codeS: parsePx(ruleProp("CODE", "SIZE"), Math.max(13, base - 1)),
    codeBg: safeColor(ruleProp("CODE", "BACKGROUND"), "#ffffff"),
    codeFg: safeColor(ruleProp("CODE", "COLOR"), "#1d2a32"),
    secBg: ruleProp("SECTION", "BACKGROUND") ? safeColor(ruleProp("SECTION", "BACKGROUND"), "") : "",
    secFg: ruleProp("SECTION", "COLOR") ? safeColor(ruleProp("SECTION", "COLOR"), "") : "",
    secR: parsePx(ruleProp("SECTION", "RADIUS"), 6),
    hdrBg: ruleProp("HEADER", "BACKGROUND") ? safeColor(ruleProp("HEADER", "BACKGROUND"), "") : "",
    hdrFg: safeColor(ruleProp("HEADER", "COLOR"), "#ffffff"),
    sbBg: safeColor(ruleProp("SIDEBAR", "BACKGROUND"), "#E7E9EB"),
    sbFg: safeColor(ruleProp("SIDEBAR", "COLOR"), fg),
    sbW: Math.min(420, Math.max(160, parsePx(ruleProp("SIDEBAR", "WIDTH"), 250))),
  };
}

/* ------------------------------------------------------------------ */
/* Semantic text mirror (identical strings, same order)                */
/* ------------------------------------------------------------------ */

interface MirrorContext {
  /** Deterministic counter for mirror form-field ids. */
  field: number;
}

function mirrorNode(node: SceneNode, ctx: MirrorContext): string {
  switch (node.t) {
    case "h":
      return `<h${node.l}>${escapeHtml(node.x)}</h${node.l}>`;
    case "p":
      return `<p>${escapeHtml(node.x)}</p>`;
    case "li":
      return `<li>${escapeHtml(node.x)}</li>`;
    case "a":
      return node.act
        ? `<a href="${escapeAttr(node.href)}" aria-current="page">${escapeHtml(node.x)}</a>`
        : `<a href="${escapeAttr(node.href)}">${escapeHtml(node.x)}</a>`;
    case "code":
      return `<pre>${escapeHtml(node.x)}</pre>`;
    case "table": {
      const rows = node.rows
        .map((cells, ri) => {
          const tag = ri === 0 ? "th" : "td";
          return `<tr>${cells.map((c) => `<${tag}>${escapeHtml(c)}</${tag}>`).join("")}</tr>`;
        })
        .join("");
      return `<table>${rows}</table>`;
    }
    case "btn":
      return `<button type="${node.sub ? "submit" : "button"}">${escapeHtml(node.x)}</button>`;
    case "img": {
      let html = `<img src="${escapeAttr(node.src)}" alt="${escapeAttr(node.alt)}"`;
      if (node.w) html += ` width="${node.w}"`;
      if (node.h) html += ` height="${node.h}"`;
      return html + ">";
    }
    case "in": {
      ctx.field += 1;
      const id = `kelik-f-${ctx.field}`;
      let html = `<label for="${id}">${escapeHtml(node.name)}</label><input id="${id}" type="${escapeAttr(node.type.toLowerCase())}"`;
      if (node.ph) html += ` placeholder="${escapeAttr(node.ph)}"`;
      if (node.req) html += " required";
      return html + ">";
    }
    case "vid":
      return `<p><a href="${escapeAttr(node.src)}">Video</a></p>`;
    case "quote": {
      const attr = node.attr ? `<p>${escapeHtml(node.attr)}</p>` : "";
      return `<blockquote><p>${escapeHtml(node.x)}</p>${attr}</blockquote>`;
    }
    case "spacer":
      return "";
    case "plugin":
      // The mirror uses the plugin's own HTML rendering (the same
      // strings its canvas ops draw), plus any child content.
      return node.html + node.c.map((c) => mirrorNode(c, ctx)).join("");
    case "form": {
      const title = node.title ? `<h2>${escapeHtml(node.title)}</h2>` : "";
      return `<form>${title}${node.c.map((c) => mirrorNode(c, ctx)).join("")}</form>`;
    }
    case "box": {
      if (node.k === "list") {
        const items = node.c
          .map((c) => (c.t === "li" ? mirrorNode(c, ctx) : `<li>${mirrorNode(c, ctx)}</li>`))
          .join("");
        return `<ul>${items}</ul>`;
      }
      const inner = node.c.map((c) => mirrorNode(c, ctx)).join("");
      if (node.k === "nav") return `<nav>${inner}</nav>`;
      if (node.k === "header") return `<header>${inner}</header>`;
      if (node.k === "section") return `<section>${inner}</section>`;
      if (node.k === "footer") return `<footer>${inner}</footer>`;
      if (node.k === "main") return `<main>${inner}</main>`;
      if (node.k === "sidebar") return `<aside aria-label="Sidebar">${inner}</aside>`;
      return inner;
    }
  }
}

/**
 * The mirror document: same strings, same order as the canvas, with
 * native landmarks. Top-level HEADER/FOOTER boxes stay outside the
 * main landmark; when the page has no top-level MAIN, the remaining
 * content is wrapped in one so the mirror always exposes header /
 * main / footer landmarks (spec 2.0 §7.1.5).
 */
function buildMirror(scene: SceneNode[]): string {
  const ctx: MirrorContext = { field: 0 };
  const pieces = scene.map((node) => ({ node, html: mirrorNode(node, ctx) }));
  const hasMain = scene.some((n) => n.t === "box" && n.k === "main");
  if (hasMain) return pieces.map((p) => p.html).join("");
  let out = "";
  let mainOpen = false;
  for (const piece of pieces) {
    const isLandmarkEdge =
      piece.node.t === "box" && (piece.node.k === "header" || piece.node.k === "footer");
    if (isLandmarkEdge) {
      if (mainOpen) {
        out += "</main>";
        mainOpen = false;
      }
      out += piece.html;
    } else {
      if (!mainOpen) {
        out += "<main>";
        mainOpen = true;
      }
      out += piece.html;
    }
  }
  if (mainOpen) out += "</main>";
  return out;
}

function firstHeading(nodes: SceneNode[]): string | undefined {
  for (const node of nodes) {
    if (node.t === "h") return node.x;
    if (node.t === "box" || node.t === "form") {
      const found = firstHeading(node.c);
      if (found) return found;
    }
    if (node.t === "plugin") {
      const found = firstHeading(node.ops) ?? firstHeading(node.c);
      if (found) return found;
    }
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Canvas runtime (generated JS). Fixed compiler-owned code; the      */
/* only embedded data is the JSON scene + theme above it.             */
/* ------------------------------------------------------------------ */

interface RuntimeFeatures {
  sidebar: boolean;
  table: boolean;
  code: boolean;
  headerBand: boolean;
  sectionBand: boolean;
}

/** Which optional runtime chunks this page's scene actually needs. */
function runtimeFeatures(scene: SceneNode[], theme: Theme): RuntimeFeatures {
  const feat: RuntimeFeatures = {
    sidebar: false,
    table: false,
    code: false,
    headerBand: theme.hdrBg !== "",
    sectionBand: theme.secBg !== "",
  };
  const walk = (nodes: SceneNode[]): void => {
    for (const n of nodes) {
      if (n.t === "code") feat.code = true;
      if (n.t === "table") feat.table = true;
      if (n.t === "box") {
        if (n.k === "sidebar") feat.sidebar = true;
        walk(n.c);
      }
      if (n.t === "form") walk(n.c);
      if (n.t === "plugin") {
        walk(n.ops);
        walk(n.c);
      }
    }
  };
  walk(scene);
  return feat;
}

const RT_LAYOUT_PLAIN = `var y=24;var x=colX(),w=colW();for(var c=0;c<S.length;c++){y=lay(S[c],x,w,y)}contentH=y+24;`;
const RT_LAYOUT_SB = `var sb=-1;for(var i=0;i<S.length;i++){if(S[i].t==='box'&&S[i].k==='sidebar'){sb=i;break}}
 var y=S.length&&S[0].t==='box'&&S[0].k==='header'&&T.hdrBg?4:24;
 if(sb>=0&&W>=760){
  for(var a=0;a<sb;a++){y=lay(S[a],24,W-48,y)}
  var top=y,sbw=T.sbW;
  var sy=laySidebar(S[sb],0,sbw,top);
  var mx=sbw+28,mw=Math.min(W-mx-24,920),my=top;
  for(var b=sb+1;b<S.length;b++){my=lay(S[b],mx,mw,my)}
  var bot=Math.max(sy,my);
  items.unshift({k:'sbbg',x:0,y:top,w:sbw,h:bot-top+24});
  contentH=bot+24;
 }else{
  var x=colX(),w=colW();
  for(var c=0;c<S.length;c++){y=lay(S[c],x,w,y)}
  contentH=y+24;
 }`;

function buildRuntime(feat: RuntimeFeatures, edit = false): string {
  // With edit=false every conditional below is empty, so the
  // emitted runtime is byte-identical to the spec-2.0 runtime
  // (golden-tested in tests/edit-mode.test.ts). The edit variant
  // tags drawn items with their edit box id (`e`), rebuilds edit
  // regions after each layout, and routes clicks/Enter on text to
  // the editor (EDIT_JS) instead of activating links/buttons.
  return `
var cv=document.getElementById('z'),cx=cv.getContext('2d');
var W=0,H=0,DPR=1,items=[],hits=[],contentH=0,scrollY=0,focusIdx=-1,hoverIdx=-1,caretOn=true,formY=-1,firstInput=-1,FG=null,HDR=0;
var imgs={},vids={};
function font(s,b){return (b?'bold ':'')+s+'px '+T.font}
function setup(){DPR=window.devicePixelRatio||1;W=document.documentElement.clientWidth;H=document.documentElement.clientHeight;cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);cv.style.width=W+'px';cv.style.height=H+'px'}
function colW(){return Math.min(W-48,860)}
function colX(){return (W-colW())/2}
function wrap(txt,f,mw){cx.font=f;var words=String(txt).split(/\\s+/).filter(Boolean);if(!words.length)return[''];var lines=[],cur=words[0];for(var i=1;i<words.length;i++){var t=cur+' '+words[i];if(cx.measureText(t).width<=mw){cur=t}else{lines.push(cur);cur=words[i]}}lines.push(cur);return lines}
function alignX(a,x,w,lw){return a==='center'?x+(w-lw)/2:a==='right'?x+w-lw:x}
function addText(txt,style,x,w,y,mb${edit ? ",e" : ""}){var f=font(style.s,style.b),lh=Math.round(style.s*1.5),lines=wrap(txt,f,w),out=[];cx.font=f;for(var i=0;i<lines.length;i++){var lw=cx.measureText(lines[i]).width;out.push({s:lines[i],x:alignX(style.a,x,w,lw),y:y+i*lh})}items.push({k:'tx',lines:out,font:f,color:style.c${edit ? ",e:(e===undefined?-1:e)" : ""}});return y+lines.length*lh+mb}
function rr(x,y,w,h,r){r=Math.min(r,w/2,h/2);cx.beginPath();cx.moveTo(x+r,y);cx.arcTo(x+w,y,x+w,y+h,r);cx.arcTo(x+w,y+h,x,y+h,r);cx.arcTo(x,y+h,x,y,r);cx.arcTo(x,y,x+w,y,r);cx.closePath()}
function imgFor(src){if(!imgs[src]){var im=new Image();im.onload=function(){layout();draw()};im.src=src;imgs[src]=im}return imgs[src]}
function vidFor(src){if(!vids[src]){var v=document.createElement('video');v.src=src;v.preload='metadata';vids[src]=v}return vids[src]}
function layout(){items=[];hits=[];formY=-1;firstInput=-1;FG=null;HDR=0;
${feat.sidebar ? RT_LAYOUT_SB : RT_LAYOUT_PLAIN}
 hits.sort(function(a,b){return (a.n.fo||0)-(b.n.fo||0)});firstInput=-1;for(var fi=0;fi<hits.length;fi++){if(hits[fi].kind==='in'){firstInput=fi;break}}${edit ? "buildEdit();" : ""}
 var ms=Math.max(0,contentH-H);if(scrollY>ms)scrollY=ms;if(scrollY<0)scrollY=0}
${feat.sidebar ? `function laySidebar(n,x,w,y){
 var sy=y+14,sv=FG;FG=T.sbFg;
 for(var i=0;i<n.c.length;i++){var c=n.c[i];
  if(c.t==='h'){sy=addText(c.x,{s:T.h3.s,b:1,c:T.sbFg,a:'left'},x+20,w-40,sy+8,8${edit ? ",c.e" : ""})}
  else if(c.t==='a'){var lh=T.base+16;items.push({k:'slink',x:x,y:sy,w:w,h:lh,txt:c.x,act:c.act?1:0,font:font(T.base-1,c.act?1:0)${edit ? ",e:(c.e===undefined?-1:c.e)" : ""}});hits.push({x:x,y:sy,w:w,h:lh,kind:'a',n:c});sy+=lh}
  else{sy=lay(c,x+20,w-40,sy)}
 }
 FG=sv;return sy+10}
function laySidebarRow(n,x,w,y){
 var mark=items.length,ry=y+10,nx=x+4,rowH=T.base+14;
 for(var i=0;i<n.c.length;i++){var c=n.c[i];
  if(c.t==='a'){var f=font(T.base-1,c.act?1:0);cx.font=f;var tw=cx.measureText(c.x).width+20;if(nx+tw>x+w&&nx>x+4){nx=x+4;ry+=rowH+4}items.push({k:'slink',x:nx,y:ry,w:tw,h:rowH,txt:c.x,act:c.act?1:0,font:f${edit ? ",e:(c.e===undefined?-1:c.e)" : ""}});hits.push({x:nx,y:ry,w:tw,h:rowH,kind:'a',n:c});nx+=tw+6}
  else if(c.t==='h'){if(nx>x+4){ry+=rowH+4;nx=x+4}ry=addText(c.x,{s:T.h3.s,b:1,c:T.sbFg,a:'left'},x+4,w-8,ry+4,6${edit ? ",c.e" : ""})}
  else{if(nx>x+4){ry+=rowH+4;nx=x+4}ry=lay(c,x,w,ry)}
 }
 ry+=rowH+6;items.splice(mark,0,{k:'band',x:x,y:y,w:w,h:ry-y,bg:T.sbBg,r:6});return ry+10}` : ""}
function lay(n,x,w,y){
 if(n.t==='h'){var st=HDR&&n.l===1?T.h3:n.l===1?T.h1:n.l===2?T.h2:T.h3;var hm=n.l===1?16:n.l===2?30:20;return addText(n.x,{s:st.s,b:1,c:FG||st.c,a:st.a},x,w,y+hm,12${edit ? ",n.e" : ""})}
 if(n.t==='p'){return addText(n.x,{s:T.p.s,b:0,c:FG||T.p.c,a:T.p.a},x,w,y,14${edit ? ",n.e" : ""})}
 if(n.t==='li'){var f=font(T.p.s,0),lh=Math.round(T.p.s*1.35),lines=wrap(n.x,f,w-20),out=[];for(var i=0;i<lines.length;i++)out.push({s:lines[i],x:x+20,y:y+i*lh});items.push({k:'tx',lines:[{s:'\\u2022',x:x,y:y}],font:f,color:FG||T.link});items.push({k:'tx',lines:out,font:f,color:FG||T.p.c${edit ? ",e:(n.e===undefined?-1:n.e)" : ""}});return y+lines.length*lh+9}
${feat.code ? ` if(n.t==='code'){var cf=T.codeS+'px '+T.mono,clh=Math.round(T.codeS*1.6),cls=String(n.x).split('\\n');var ch=cls.length*clh+28;items.push({k:'code',x:x,y:y,w:w,h:ch,lines:cls,font:cf,lh:clh${edit ? ",e:(n.e===undefined?-1:n.e)" : ""}});return y+ch+16}
` : ""}${feat.table ? ` if(n.t==='table'){return layTable(n,x,w,y)}
` : ""}
 if(n.t==='a'){var f2=font(T.p.s,n.act?1:0);cx.font=f2;var tw=cx.measureText(n.x).width,ax=alignX(T.p.a,x,w,tw);items.push({k:'a',x:ax,y:y,w:tw,h:T.p.s+4,txt:n.x,font:f2,color:FG||T.link${edit ? ",e:(n.e===undefined?-1:n.e)" : ""}});hits.push({x:ax,y:y,w:tw,h:T.p.s+4,kind:'a',n:n});return y+T.p.s+16}
 if(n.t==='btn'){var f3=font(T.base,1);cx.font=f3;var bw=Math.max(140,cx.measureText(n.x).width+56),bh=T.base+30,bx=alignX(T.align,x,w,bw);items.push({k:'btn',x:bx,y:y,w:bw,h:bh,txt:n.x,font:f3,dark:n.dark?1:0${edit ? ",e:(n.e===undefined?-1:n.e)" : ""}});hits.push({x:bx,y:y,w:bw,h:bh,kind:'btn',n:n});return y+bh+18}
 if(n.t==='img'){var im=imgFor(n.src),iw,ih;if(n.w){iw=Math.min(n.w,w)}else if(im.naturalWidth){iw=Math.min(im.naturalWidth,w)}else{iw=Math.min(w,640)}if(n.h){ih=n.h*(iw/(n.w||iw))}else if(im.naturalWidth){ih=iw*im.naturalHeight/im.naturalWidth}else{ih=Math.min(360,iw*0.5625)}items.push({k:'img',x:alignX(T.align,x,w,iw),y:y,w:iw,h:ih,im:im,alt:n.alt});return y+ih+14}
 if(n.t==='vid'){var vw=Math.min(w,800),vh=vw*0.5625;items.push({k:'vid',x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,n:n});hits.push({x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,kind:'vid',n:n});return y+vh+14}
 if(n.t==='in'){var iw2=Math.min(420,w);items.push({k:'tx',lines:[{s:n.name,x:x,y:y}],font:font(T.base-2,1),color:T.fg});y+=T.base+2;items.push({k:'in',x:x,y:y,w:iw2,h:40,n:n});var hi=hits.length;hits.push({x:x,y:y,w:iw2,h:40,kind:'in',n:n});if(firstInput<0)firstInput=hi;return y+52}
 if(n.t==='form'){if(formY<0)formY=y;var fy=y;if(n.title)fy=addText(n.title,{s:T.h2.s,b:1,c:T.h2.c,a:T.h2.a},x,w,fy+8,10);for(var i2=0;i2<n.c.length;i2++)fy=lay(n.c[i2],x,w,fy);if(n.done)fy=addText('Thank you! Your message has been received.',{s:T.p.s,b:1,c:'#137333',a:'left'},x,w,fy,12);return fy+10}
 if(n.t==='quote'){var qf='italic '+font(T.p.s,0),qlh=Math.round(T.p.s*1.4),qlines=wrap(n.x,qf,w-20),qout=[];for(var qi=0;qi<qlines.length;qi++)qout.push({s:qlines[qi],x:x+16,y:y+qi*qlh});var qh=qlines.length*qlh;items.push({k:'bar',x:x,y:y,w:4,h:qh});items.push({k:'tx',lines:qout,font:qf,color:T.p.c});var qy=y+qh+4;if(n.attr)qy=addText('\\u2014 '+n.attr,{s:T.base-2,b:0,c:T.p.c,a:'left'},x+16,w-16,qy,8);return qy+10}
 if(n.t==='spacer'){return y+n.h}
 if(n.t==='plugin'){var py=y;for(var pi=0;pi<n.ops.length;pi++)py=lay(n.ops[pi],x,w,py);for(var pj=0;pj<n.c.length;pj++)py=lay(n.c[pj],x,w,py);return py}
 if(n.t==='box'){
${feat.sidebar ? `  if(n.k==='sidebar'){return laySidebarRow(n,x,w,y)}
` : ""}
  if(n.k==='nav'){var f4=font(T.base,0);cx.font=f4;var tot=0;for(var q=0;q<n.c.length;q++){if(n.c[q].t==='a')tot+=cx.measureText(n.c[q].x).width+22}var nx=HDR?x+Math.max(0,w-(tot-22)):x+Math.max(0,(w-(tot-22))/2),ny=y+6;for(var i3=0;i3<n.c.length;i3++){var c=n.c[i3];if(c.t==='a'){var tw2=cx.measureText(c.x).width;if(nx+tw2>x+w&&nx>x){nx=x;ny+=T.base+16}items.push({k:'a',x:nx,y:ny,w:tw2,h:T.base+4,txt:c.x,font:f4,color:FG||T.link${edit ? ",e:(c.e===undefined?-1:c.e)" : ""}});hits.push({x:nx,y:ny,w:tw2,h:T.base+4,kind:'a',n:c});nx+=tw2+22}else{ny=lay(c,x,w,ny);nx=x}}return ny+T.base+22}
${feat.headerBand ? `  if(n.k==='header'&&T.hdrBg){var hm2=items.length,sv2=FG;FG=T.hdrFg;HDR=1;var hy=y+10,headY=-1,headW=0;for(var hi=0;hi<n.c.length;hi++){var hc=n.c[hi];if(hc.t==='box'&&hc.k==='nav'&&headY>=0){cx.font=font(T.base,0);var nw=0;for(var ni=0;ni<hc.c.length;ni++){if(hc.c[ni].t==='a')nw+=cx.measureText(hc.c[ni].x).width+22}if(headW+nw+40<=w){var nb=lay(hc,x,w,headY+22);if(nb>hy)hy=nb}else{hy=lay(hc,x,w,hy)}headY=-1}else{var before=hy;hy=lay(hc,x,w,hy);if(hc.t==='h'){headY=before;cx.font=font(T.h3.s,1);headW=cx.measureText(hc.x).width}}}HDR=0;FG=sv2;var full=w>=W-60;items.splice(hm2,0,{k:'band',x:full?0:x,y:y,w:full?W:w,h:hy-y+6,bg:T.hdrBg,r:0});return hy+14}` : ""}
${feat.sectionBand ? `  if(n.k==='section'&&T.secBg){var sm=items.length,sv3=FG;if(T.secFg)FG=T.secFg;var sy2=y+18;for(var si=0;si<n.c.length;si++)sy2=lay(n.c[si],x+20,w-40,sy2);FG=sv3;items.splice(sm,0,{k:'band',x:x,y:y,w:w,h:sy2-y+8,bg:T.secBg,r:T.secR});return sy2+18}` : ""}
  var by=y;if(n.k==='section'||n.k==='footer'){items.push({k:'div',x:x,y:by+14,w:w});by+=34}for(var i4=0;i4<n.c.length;i4++)by=lay(n.c[i4],x,w,by);return by+10}
 return y}
${feat.table ? `function layTable(n,x,w,y){
 var rows=n.rows,cols=0;for(var r=0;r<rows.length;r++)cols=Math.max(cols,rows[r].length);
 if(!cols)return y;
 var fs=T.base-1,lh=Math.round(fs*1.4),pad=14;
 var nat=[];for(var c0=0;c0<cols;c0++)nat.push(60);
 for(var r2=0;r2<rows.length;r2++){cx.font=font(fs,r2===0?1:0);for(var c1=0;c1<rows[r2].length;c1++){var mw2=cx.measureText(rows[r2][c1]).width+pad*2;if(mw2>nat[c1])nat[c1]=mw2}}
 var tot=0;for(var c2=0;c2<cols;c2++)tot+=nat[c2];
 var widths=[];for(var c3=0;c3<cols;c3++)widths.push(Math.max(50,Math.floor(nat[c3]/tot*w)));
 var ty=y+8;
 for(var r3=0;r3<rows.length;r3++){
  var cells=[],maxL=1,cx2=x;
  for(var c4=0;c4<cols;c4++){
   var txt=rows[r3][c4]||'',lines=wrap(txt,font(fs,r3===0?1:0),widths[c4]-pad*2);
   if(lines.length>maxL)maxL=lines.length;
   cells.push({lines:lines,x:cx2,w:widths[c4]${edit ? ",e:(n.er&&n.er[r3]?n.er[r3][c4]:-1)" : ""}});cx2+=widths[c4];
  }
  var rh=maxL*lh+20;
  items.push({k:'trow',x:x,y:ty,w:w,h:rh,head:r3===0?1:0,zebra:r3>0&&r3%2===0?1:0,cells:cells,font:font(fs,r3===0?1:0),lh:lh,pad:pad});
  ty+=rh;
 }
 return ty+16}` : ""}
function draw(){cx.setTransform(1,0,0,1,0,0);cx.fillStyle=T.bg;cx.fillRect(0,0,cv.width,cv.height);cx.setTransform(DPR,0,0,DPR,0,-scrollY*DPR);cx.textBaseline='top';cx.fillStyle=T.btnBg;cx.fillRect(0,0,W,4);
 for(var i=0;i<items.length;i++){var it=items[i];
  if(it.k==='tx'){cx.font=it.font;cx.fillStyle=it.color;for(var j=0;j<it.lines.length;j++)cx.fillText(it.lines[j].s,it.lines[j].x,it.lines[j].y)}
  else if(it.k==='bar'){cx.fillStyle=T.link;cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='div'){cx.globalAlpha=0.25;cx.fillStyle=T.link;cx.fillRect(it.x,it.y,it.w,1);cx.globalAlpha=1}
${feat.sidebar || feat.headerBand || feat.sectionBand ? `  else if(it.k==='band'){rr(it.x,it.y,it.w,it.h,it.r||0);cx.fillStyle=it.bg;cx.fill()}
` : ""}${feat.sidebar ? `  else if(it.k==='sbbg'){cx.fillStyle=T.sbBg;cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='slink'){if(it.act){cx.fillStyle=T.btnBg;cx.fillRect(it.x,it.y,it.w,it.h)}cx.font=it.font;cx.fillStyle=it.act?'#ffffff':T.sbFg;cx.fillText(it.txt,it.x+20,it.y+(it.h-T.base)/2)}
` : ""}${feat.code ? `  else if(it.k==='code'){rr(it.x,it.y,it.w,it.h,6);cx.fillStyle=T.codeBg;cx.fill();cx.lineWidth=1;cx.strokeStyle='#dddddd';cx.stroke();cx.fillStyle=T.link;cx.fillRect(it.x,it.y,5,it.h);cx.save();cx.beginPath();cx.rect(it.x,it.y,it.w,it.h);cx.clip();cx.font=it.font;cx.fillStyle=T.codeFg;for(var ci=0;ci<it.lines.length;ci++)cx.fillText(it.lines[ci],it.x+18,it.y+14+ci*it.lh);cx.restore()}
` : ""}
${feat.table ? `  else if(it.k==='trow'){if(it.head){cx.fillStyle=T.btnBg;cx.fillRect(it.x,it.y,it.w,it.h)}else if(it.zebra){cx.globalAlpha=0.06;cx.fillStyle=T.fg;cx.fillRect(it.x,it.y,it.w,it.h);cx.globalAlpha=1}cx.font=it.font;cx.fillStyle=it.head?'#ffffff':T.p.c;for(var tc=0;tc<it.cells.length;tc++){var cell=it.cells[tc];for(var tl=0;tl<cell.lines.length;tl++)cx.fillText(cell.lines[tl],cell.x+it.pad,it.y+10+tl*it.lh)}cx.globalAlpha=0.2;cx.fillStyle=T.fg;cx.fillRect(it.x,it.y+it.h-1,it.w,1);cx.globalAlpha=1}
` : ""}
  else if(it.k==='a'){cx.font=it.font;cx.fillStyle=it.color||T.link;cx.fillText(it.txt,it.x,it.y);cx.fillRect(it.x,it.y+it.h-2,it.w,1)}
  else if(it.k==='btn'){rr(it.x,it.y,it.w,it.h,T.btnR);cx.fillStyle=it.dark?T.btnDark:T.btnBg;cx.fill();cx.font=it.font;cx.fillStyle=T.btnFg;var tw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-tw)/2,it.y+(it.h-T.base)/2)}
  else if(it.k==='img'){if(it.im.naturalWidth){cx.drawImage(it.im,it.x,it.y,it.w,it.h)}else{cx.fillStyle='#dddddd';cx.fillRect(it.x,it.y,it.w,it.h);cx.font=font(T.base-2,0);cx.fillStyle='#555555';cx.fillText(it.alt,it.x+8,it.y+8)}}
  else if(it.k==='vid'){var v=vidFor(it.n.src);cx.fillStyle='#000000';cx.fillRect(it.x,it.y,it.w,it.h);if(v.readyState>=2){cx.drawImage(v,it.x,it.y,it.w,it.h)}if(v.paused){cx.fillStyle='#ffffff';cx.beginPath();var px=it.x+it.w/2,py=it.y+it.h/2;cx.moveTo(px-14,py-18);cx.lineTo(px+18,py);cx.lineTo(px-14,py+18);cx.closePath();cx.fill();cx.font=font(T.base-2,0);cx.fillText('Video',it.x+8,it.y+8)}}
  else if(it.k==='in'){var foc=focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].n===it.n;rr(it.x,it.y,it.w,it.h,6);cx.fillStyle='#ffffff';cx.fill();cx.lineWidth=foc?2:1;cx.strokeStyle=it.n.inv?'#d93025':foc?'#1a73e8':'#999999';cx.stroke();cx.font=font(T.base,0);var val=it.n.type==='PASSWORD'?String(it.n.v||'').replace(/./g,'\\u2022'):(it.n.v||'');if(val){cx.fillStyle='#111111';cx.fillText(val,it.x+10,it.y+11)}else if(it.n.ph){cx.fillStyle='#888888';cx.fillText(it.n.ph,it.x+10,it.y+11)}if(foc&&caretOn){cx.fillStyle='#111111';var cw2=cx.measureText(val).width;cx.fillRect(it.x+11+cw2,it.y+10,1,20)}}
 }
 if(focusIdx>=0&&hits[focusIdx]){var fh=hits[focusIdx];cx.lineWidth=2;cx.strokeStyle='#111111';cx.strokeRect(fh.x-6,fh.y-6,fh.w+12,fh.h+12);cx.lineWidth=3;cx.strokeStyle='#ffffff';cx.strokeRect(fh.x-4,fh.y-4,fh.w+8,fh.h+8);cx.lineWidth=2;cx.strokeStyle='#0b57d0';cx.strokeRect(fh.x-2,fh.y-2,fh.w+4,fh.h+4)}${edit ? "drawEditFocus();" : ""}}
function hitAt(px,py){var y=py+scrollY;for(var i=hits.length-1;i>=0;i--){var h=hits[i];if(px>=h.x&&px<=h.x+h.w&&y>=h.y&&y<=h.y+h.h)return i}return -1}
function scrollToY(y){var ms=Math.max(0,contentH-H);scrollY=Math.max(0,Math.min(y,ms));draw()}
function ensureVisible(h){if(h.y<scrollY)scrollToY(h.y-10);else if(h.y+h.h>scrollY+H)scrollToY(h.y+h.h-H+10);else draw()}
function findForm(n){if(n.t==='form')return n;if(n.c){for(var i=0;i<n.c.length;i++){var f=findForm(n.c[i]);if(f)return f}}return null}
function submitForm(f){var ok=true;for(var i=0;i<f.c.length;i++){var c=f.c[i];if(c.t==='in'){c.inv=c.req&&!String(c.v||'').trim()?1:0;if(c.inv)ok=false}}if(ok){f.done=1;for(var j=0;j<f.c.length;j++){if(f.c[j].t==='in')f.c[j].v=''}layout()}draw()}
function activate(h){if(!h)return;var n=h.n;
 if(h.kind==='a'){location.assign(n.href);return}
 if(h.kind==='vid'){var v=vidFor(n.src);if(v.paused){v.play();(function loop(){draw();if(!v.paused)requestAnimationFrame(loop)})()}else{v.pause();draw()}return}
 if(h.kind==='btn'){if(n.sub){var f=findForm({c:S});if(f)submitForm(f);return}
  if(n.act==='OPEN_CONTACT'){var f2=findForm({c:S});if(f2&&formY>=0){scrollToY(formY-20);if(firstInput>=0){focusIdx=firstInput;ensureVisible(hits[focusIdx])}}else{location.assign('mailto:info@zee-developers.co.uk')}return}
  if(n.act==='SUBMIT_FORM'){var f3=findForm({c:S});if(f3)submitForm(f3)}}}
${edit ? `cv.addEventListener('click',function(e){var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;var reg=eregAt(px,py);if(reg){openEditor(reg);return}var i=hitAt(px,py);focusIdx=i;syncEF();if(i>=0)activate(hits[i]);draw()});
cv.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;if(eregAt(px,py)){cv.style.cursor='text';return}var i=hitAt(px,py);if(i!==hoverIdx){hoverIdx=i;cv.style.cursor=i>=0?'pointer':'default'}});` : `cv.addEventListener('click',function(e){var r=cv.getBoundingClientRect();var i=hitAt(e.clientX-r.left,e.clientY-r.top);focusIdx=i;if(i>=0)activate(hits[i]);draw()});
cv.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();var i=hitAt(e.clientX-r.left,e.clientY-r.top);if(i!==hoverIdx){hoverIdx=i;cv.style.cursor=i>=0?'pointer':'default'}});`}
cv.addEventListener('wheel',function(e){e.preventDefault();scrollToY(scrollY+e.deltaY)},{passive:false});
var touchY=null;cv.addEventListener('touchstart',function(e){touchY=e.touches[0].clientY},{passive:true});
cv.addEventListener('touchmove',function(e){if(touchY===null)return;var y=e.touches[0].clientY;scrollToY(scrollY+(touchY-y));touchY=y;e.preventDefault()},{passive:false});
${edit ? `cv.addEventListener('keydown',function(e){
 if(editing>=0)return;
 if(e.key==='Tab'){e.preventDefault();if(!foc.length)return;if(e.shiftKey){if(efIdx<=0){efIdx=-1;focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}efIdx-=1}else{if(efIdx>=foc.length-1){efIdx=-1;focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}efIdx+=1}focusFoc();return}
 var h=focusIdx>=0?hits[focusIdx]:null;
 if(e.key==='Enter'){var fe=efIdx>=0?foc[efIdx]:null;if(fe&&fe.e>=0){openEditor(regById(fe.e));return}if(h&&h.kind==='in'){var f=findForm({c:S});if(f)submitForm(f)}else if(h){activate(h)}return}
 if(e.key===' '||e.key==='Spacebar'){e.preventDefault();var fe2=efIdx>=0?foc[efIdx]:null;if(fe2&&fe2.e>=0){openEditor(regById(fe2.e));return}if(h&&h.kind==='in'){h.n.v=String(h.n.v||'')+' ';h.n.inv=0;draw()}else if(h){activate(h)}else{scrollToY(scrollY+H*0.9)}return}
 if(h&&h.kind==='in'){if(e.key==='Backspace'){h.n.v=String(h.n.v||'').slice(0,-1);h.n.inv=0;e.preventDefault();draw()}else if(e.key.length===1){h.n.v=String(h.n.v||'')+e.key;h.n.inv=0;draw()}return}
 if(e.key==='PageDown'||e.key==='ArrowDown'){scrollToY(scrollY+H*0.9)}else if(e.key==='PageUp'||e.key==='ArrowUp'){scrollToY(scrollY-H*0.9)}});` : `cv.addEventListener('keydown',function(e){
 if(e.key==='Tab'){e.preventDefault();if(!hits.length)return;if(e.shiftKey){if(focusIdx<=0){focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}focusIdx-=1}else{if(focusIdx>=hits.length-1){focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}focusIdx+=1}ensureVisible(hits[focusIdx]);return}
 var h=focusIdx>=0?hits[focusIdx]:null;
 if(e.key==='Enter'){if(h&&h.kind==='in'){var f=findForm({c:S});if(f)submitForm(f)}else if(h){activate(h)}return}
 if(e.key===' '||e.key==='Spacebar'){e.preventDefault();if(h&&h.kind==='in'){h.n.v=String(h.n.v||'')+' ';h.n.inv=0;draw()}else if(h){activate(h)}else{scrollToY(scrollY+H*0.9)}return}
 if(h&&h.kind==='in'){if(e.key==='Backspace'){h.n.v=String(h.n.v||'').slice(0,-1);h.n.inv=0;e.preventDefault();draw()}else if(e.key.length===1){h.n.v=String(h.n.v||'')+e.key;h.n.inv=0;draw()}return}
 if(e.key==='PageDown'||e.key==='ArrowDown'){scrollToY(scrollY+H*0.9)}else if(e.key==='PageUp'||e.key==='ArrowUp'){scrollToY(scrollY-H*0.9)}});`}
setInterval(function(){caretOn=!caretOn;if(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].kind==='in')draw()},530);
window.addEventListener('resize',function(){setup();layout();draw()});
setup();layout();draw();
`;
}

/* ------------------------------------------------------------------ */
/* Document assembly                                                   */
/* ------------------------------------------------------------------ */

// Shell-only CSS: canvas sizing reset + the visually-hidden mirror
// utility + Reader-view chrome. In canvas mode no content is styled
// by CSS; the .kelik-reader rules style the mirror only while the
// visitor has switched to Reader view (spec 2.0 §7.1.5).
const READER_CSS =
  "#kelik-reader{position:fixed;top:8px;right:8px;z-index:10;font:14px system-ui,sans-serif;padding:6px 12px;border:1px solid #888;border-radius:6px;background:#fff;color:#111;cursor:pointer}" +
  "#kelik-reader:focus-visible{outline:3px solid #0b57d0;outline-offset:2px}" +
  "body.kelik-reader{overflow:auto}body.kelik-reader canvas{display:none}" +
  "body.kelik-reader .kelik-mirror{position:static;width:auto;height:auto;overflow:visible;clip:auto;clip-path:none;white-space:normal;max-width:760px;margin:0 auto;padding:24px 20px 48px;font:16px/1.6 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#111;background:#fff}" +
  "body.kelik-reader .kelik-mirror h1{font-size:2em;line-height:1.2}body.kelik-reader .kelik-mirror h2{font-size:1.5em;line-height:1.25}body.kelik-reader .kelik-mirror h3{font-size:1.17em}" +
  "body.kelik-reader .kelik-mirror a{color:#0b57d0}body.kelik-reader .kelik-mirror nav a{margin-right:14px}body.kelik-reader .kelik-mirror aside a{display:block;padding:4px 0}body.kelik-reader .kelik-mirror img{max-width:100%;height:auto}" +
  "body.kelik-reader .kelik-mirror input{display:block;margin:4px 0 14px;padding:8px;font:inherit;width:100%;max-width:420px;box-sizing:border-box}" +
  "body.kelik-reader .kelik-mirror button{padding:8px 16px;font:inherit;cursor:pointer}" +
  "body.kelik-reader .kelik-mirror table{border-collapse:collapse}body.kelik-reader .kelik-mirror th,body.kelik-reader .kelik-mirror td{border:1px solid #ccc;padding:6px 10px;text-align:left}" +
  "body.kelik-reader .kelik-mirror pre{overflow:auto;background:#f4f4f4;padding:12px}";

const SHELL_CSS =
  "html,body{margin:0;padding:0;overflow:hidden}canvas{display:block}" +
  ".kelik-mirror{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}" +
  READER_CSS;

const NOSCRIPT_CSS =
  "html,body{overflow:auto}#kelik-reader{display:none}.kelik-mirror{position:static;width:auto;height:auto;overflow:visible;clip:auto;clip-path:none;white-space:normal}";

// Reader-view toggle (canvas target only). Swaps the canvas for the
// same .kelik-mirror node rendered visibly — one content source, so
// reader text can never diverge from canvas text. #reader in the URL
// opens in Reader view; #focus=N pre-focuses focus region N (used by
// screenshots and keyboard testing).
const READER_JS = `
var rb=document.getElementById('kelik-reader');
function setReader(on){document.body.classList.toggle('kelik-reader',on);rb.setAttribute('aria-pressed',on?'true':'false');rb.textContent=on?'Canvas view':'Reader view';if(!on){setup();layout();draw()}}
rb.addEventListener('click',function(){setReader(!document.body.classList.contains('kelik-reader'))});
if(location.hash.indexOf('reader')>=0)setReader(true);
var fm=/focus=([0-9]+)/.exec(location.hash);if(fm&&hits.length){focusIdx=Math.min(parseInt(fm[1],10),hits.length-1);ensureVisible(hits[focusIdx])}
window.__kelik={focusOrder:function(){return hits.map(function(h){return h.kind})},reader:function(){return document.body.classList.contains('kelik-reader')}};
`;

const READER_BUTTON = `<button id="kelik-reader" type="button" aria-pressed="false">Reader view</button>`;

/* ------------------------------------------------------------------ */
/* Click-to-Edit runtime (spec 2.1 §7.1.9, edit mode only)            */
/* ------------------------------------------------------------------ */

// Edit-mode chrome: a fixed toolbar (Save .kelik / Copy source /
// Reset + dirty indicator) and the inline editor textarea. Emitted
// ONLY in edit mode; normal canvas output is byte-identical to
// spec 2.0 (golden-tested). The toolbar/editor are shell chrome,
// not page content: excluded from the mirror, the scene, and the
// proof's visible-text hash, like the Reader view button.
const EDIT_CSS =
  "#kelik-editbar{position:fixed;top:48px;right:8px;z-index:10;display:flex;gap:6px;align-items:center;font:14px system-ui,sans-serif;background:#fff;color:#111;border:1px solid #888;border-radius:6px;padding:6px 8px}" +
  "#kelik-editbar button{font:inherit;padding:4px 10px;border:1px solid #888;border-radius:6px;background:#fff;color:#111;cursor:pointer}" +
  "#kelik-editbar button:focus-visible{outline:3px solid #0b57d0;outline-offset:2px}" +
  "#kelik-edit-state{color:#555;font-size:13px}" +
  "#kelik-editor{position:fixed;z-index:20;display:none;box-sizing:border-box;padding:6px 8px;border:2px solid #0b57d0;border-radius:6px;background:#fff;color:#111;resize:both}" +
  "body.kelik-reader #kelik-editbar,body.kelik-reader #kelik-editor{display:none!important}";

const EDIT_TOOLBAR =
  `<div id="kelik-editbar" role="toolbar" aria-label="Edit mode" title="Edit mode: click any text to edit it. Text-only editing — blocks cannot be added or removed.">` +
  `<span id="kelik-edit-state">No changes</span>` +
  `<button id="kelik-edit-save" type="button">Save .kelik</button>` +
  `<button id="kelik-edit-copy" type="button">Copy source</button>` +
  `<button id="kelik-edit-reset" type="button">Reset</button></div>`;

// The edit runtime. ED (emitted before the main runtime) carries
// the original source and the span map. Clicking a text region
// opens an inline editor over the canvas; committing patches the
// scene node, replaces the span's string literal in the embedded
// source (kApply — the JS twin of src/edit.ts applySpanEdit),
// shifts later spans, re-runs layout, and redraws. Tab traverses
// the combined focus list (interactive regions + editable text, in
// reading order); Enter/Space on a text region opens its editor.
// `#edit=<boxid>` opens that box's editor on load (screenshots and
// keyboard testing, like #reader/#focus).
const EDIT_JS = `
${EDIT_JS_HELPERS}
var esrc=ED.src,espans=[],ereg=[],foc=[],efIdx=-1,editing=-1,enodes={},eta=null;
function cloneSpans(){espans=ED.spans.map(function(s){return {id:s.id,kind:s.kind,start:s.start,end:s.end,line:s.line,column:s.column,endLine:s.endLine,endColumn:s.endColumn,text:s.text}})}
cloneSpans();
function regById(id){for(var i=0;i<ereg.length;i++)if(ereg[i].e===id)return ereg[i];return null}
function hitIndexOf(n){for(var i=0;i<hits.length;i++)if(hits[i].n===n)return i;return -1}
function collectNodes(nodes){for(var i=0;i<nodes.length;i++){var n=nodes[i];if((n.t==='h'||n.t==='p'||n.t==='li'||n.t==='code'||n.t==='a'||n.t==='btn')&&n.e!==undefined&&n.e>=0)enodes[n.e]={n:n};if(n.t==='table'&&n.er){for(var r=0;r<n.er.length;r++)for(var c=0;c<n.er[r].length;c++)if(n.er[r][c]>=0)enodes[n.er[r][c]]={n:n,r:r,c:c}}if(n.c)collectNodes(n.c);if(n.ops)collectNodes(n.ops)}}
function buildFoc(nodes){for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='a'||n.t==='btn'){foc.push({e:(n.e===undefined?-1:n.e),hit:hitIndexOf(n)})}else if(n.t==='h'||n.t==='p'||n.t==='li'||n.t==='code'){if(n.e!==undefined&&n.e>=0)foc.push({e:n.e,hit:-1})}else if(n.t==='in'||n.t==='vid'){foc.push({e:-1,hit:hitIndexOf(n)})}else if(n.t==='table'){if(n.er)for(var r=0;r<n.er.length;r++)for(var c=0;c<n.er[r].length;c++)if(n.er[r][c]>=0)foc.push({e:n.er[r][c],hit:-1})}else if(n.t==='box'||n.t==='form'){buildFoc(n.c)}else if(n.t==='plugin'){buildFoc(n.ops);buildFoc(n.c)}}}
function fsOf(f){var m=/([0-9.]+)px/.exec(f||'');return m?parseFloat(m[1]):16}
function buildEdit(){ereg=[];foc=[];enodes={};collectNodes(S);for(var i=0;i<items.length;i++){var it=items[i];if(it.k==='tx'&&it.e>=0&&it.lines.length){cx.font=it.font;var mn=1e9,mx=-1e9;for(var j=0;j<it.lines.length;j++){var ln=it.lines[j];if(ln.x<mn)mn=ln.x;var w2=ln.x+cx.measureText(ln.s).width;if(w2>mx)mx=w2}var lh=it.lines.length>1?it.lines[1].y-it.lines[0].y:fsOf(it.font)*1.5;ereg.push({e:it.e,x:mn-4,y:it.lines[0].y-2,w:mx-mn+8,h:lh*it.lines.length+4,font:it.font})}else if((it.k==='a'||it.k==='btn'||it.k==='slink'||it.k==='code')&&it.e>=0){ereg.push({e:it.e,x:it.x,y:it.y,w:it.w,h:it.h,font:it.font})}else if(it.k==='trow'){for(var tc=0;tc<it.cells.length;tc++){var cell=it.cells[tc];if(cell.e>=0)ereg.push({e:cell.e,x:cell.x,y:it.y,w:cell.w,h:it.h,font:it.font})}}}buildFoc(S)}
function eregAt(px,py){var y=py+scrollY;for(var i=ereg.length-1;i>=0;i--){var r=ereg[i];if(px>=r.x&&px<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)return r}return null}
function drawEditFocus(){if(typeof efIdx==='undefined'||efIdx<0||!foc)return;var f=foc[efIdx];if(!f||f.hit>=0||f.e<0)return;var r=regById(f.e);if(!r)return;cx.lineWidth=2;cx.strokeStyle='#111111';cx.strokeRect(r.x-6,r.y-6,r.w+12,r.h+12);cx.lineWidth=3;cx.strokeStyle='#ffffff';cx.strokeRect(r.x-4,r.y-4,r.w+8,r.h+8);cx.lineWidth=2;cx.strokeStyle='#0b57d0';cx.strokeRect(r.x-2,r.y-2,r.w+4,r.h+4)}
function ensureReg(r){if(r.y<scrollY)scrollToY(r.y-10);else if(r.y+r.h>scrollY+H)scrollToY(r.y+r.h-H+10);else draw()}
function focusFoc(){var f=foc[efIdx];if(!f)return;focusIdx=f.hit;if(f.hit>=0&&hits[f.hit])ensureVisible(hits[f.hit]);else{var r=regById(f.e);if(r)ensureReg(r);else draw()}}
function syncEF(){efIdx=-1;for(var i=0;i<foc.length;i++)if(focusIdx>=0&&foc[i].hit===focusIdx){efIdx=i;break}}
function nodeText(e){var en=enodes[e];if(!en)return '';return en.n.t==='table'?en.n.rows[en.r][en.c]:en.n.x}
function setNodeText(e,txt){var en=enodes[e];if(!en)return;if(en.n.t==='table')en.n.rows[en.r][en.c]=txt;else en.n.x=txt}
function setDirty(){var el=document.getElementById('kelik-edit-state');if(el)el.textContent=esrc!==ED.src?'\\u25cf Unsaved changes':'No changes'}
function openEditor(reg){if(!reg)return;if(editing>=0)commitEditor();ensureReg(reg);reg=regById(reg.e)||reg;if(!eta){eta=document.createElement('textarea');eta.id='kelik-editor';eta.setAttribute('aria-label','Edit text');document.body.appendChild(eta);eta.addEventListener('keydown',function(ev){if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();commitEditor()}else if(ev.key==='Escape'){ev.preventDefault();cancelEditor()}else if(ev.key==='Tab'){ev.preventDefault();commitEditor();if(efIdx<foc.length-1){efIdx+=1;focusFoc()}}});eta.addEventListener('blur',function(){if(editing>=0)commitEditor()})}editing=reg.e;efIdx=-1;for(var i=0;i<foc.length;i++)if(foc[i].e===reg.e){efIdx=i;break}var cr=cv.getBoundingClientRect();eta.value=nodeText(reg.e);var ew=Math.max(240,Math.min(reg.w+32,W-reg.x-12));var ex=reg.x;if(ex+ew>W-8)ex=Math.max(8,W-ew-8);eta.style.display='block';eta.style.left=(cr.left+ex)+'px';eta.style.top=(cr.top+reg.y-scrollY)+'px';eta.style.width=ew+'px';eta.style.height=Math.max(40,reg.h+22)+'px';eta.style.font=reg.font;eta.style.lineHeight='1.3';eta.focus();eta.setSelectionRange(eta.value.length,eta.value.length)}
function hideEditor(){if(eta)eta.style.display='none'}
function commitEditor(){if(editing<0)return;var e=editing;editing=-1;var txt=eta?eta.value:nodeText(e);hideEditor();var sp=espans[e];if(sp&&txt!==sp.text){var oldStart=sp.start;var r=kApply(esrc,sp,txt);esrc=r[0];var delta=r[1];for(var i=0;i<espans.length;i++){if(espans[i].id===e){espans[i].end=r[2];espans[i].text=txt}else if(espans[i].start>oldStart){espans[i].start+=delta;espans[i].end+=delta}}setNodeText(e,txt)}setDirty();layout();draw();cv.focus()}
function cancelEditor(){editing=-1;hideEditor();draw();cv.focus()}
function saveSource(){if(editing>=0)commitEditor();var blob=new Blob([esrc],{type:'text/plain;charset=utf-8'});var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=ED.file||'page.kelik';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},2000)}
function copySource(){if(editing>=0)commitEditor();var done=function(){var el=document.getElementById('kelik-edit-state');if(el)el.textContent='Source copied'};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(esrc).then(done,function(){})}else{var t=document.createElement('textarea');t.value=esrc;document.body.appendChild(t);t.select();try{document.execCommand('copy')}catch(err){}t.remove();done()}}
function resetSource(){if(editing>=0){editing=-1;hideEditor()}esrc=ED.src;cloneSpans();for(var i=0;i<espans.length;i++)setNodeText(espans[i].id,espans[i].text);setDirty();layout();draw();cv.focus()}
document.getElementById('kelik-edit-save').addEventListener('click',saveSource);
document.getElementById('kelik-edit-copy').addEventListener('click',copySource);
document.getElementById('kelik-edit-reset').addEventListener('click',resetSource);
buildEdit();setDirty();draw();
var em=/edit=([0-9]+)/.exec(location.hash);if(em){var er0=regById(parseInt(em[1],10));if(er0)openEditor(er0)}
window.__kelikEdit={open:function(id){var r=regById(id);if(r)openEditor(r)},regions:function(){return ereg},focus:function(){return foc},source:function(){return esrc},dirty:function(){return esrc!==ED.src},commit:function(){commitEditor()}};
`;

/** One keyboard-focusable region, in reading order. */
export interface FocusEntry {
  kind: "link" | "button" | "input" | "video";
  label: string;
}

/**
 * The page's keyboard focus order: every interactive scene node
 * (link, button, input, video) in document (reading) order. The
 * runtime sorts its hit regions by the `fo` index assigned here, so
 * Tab traversal follows this sequence regardless of layout quirks
 * (sidebar columns, header bands).
 */
export function focusOrder(scene: readonly SceneNode[]): FocusEntry[] {
  const entries: FocusEntry[] = [];
  const walk = (node: SceneNode): void => {
    switch (node.t) {
      case "a":
        entries.push({ kind: "link", label: node.x });
        return;
      case "btn":
        entries.push({ kind: "button", label: node.x });
        return;
      case "in":
        entries.push({ kind: "input", label: node.name });
        return;
      case "vid":
        entries.push({ kind: "video", label: "Video" });
        return;
      case "box":
      case "form":
        for (const child of node.c) walk(child);
        return;
      case "plugin":
        for (const op of node.ops) walk(op);
        for (const child of node.c) walk(child);
        return;
      default:
        return;
    }
  };
  for (const node of scene) walk(node);
  return entries;
}

/** Assign `fo` (focus-order index) to interactive nodes in reading order. */
function assignFocusOrder(scene: SceneNode[]): void {
  let next = 0;
  const walk = (node: SceneNode): void => {
    switch (node.t) {
      case "a":
      case "btn":
      case "in":
      case "vid":
        node.fo = next;
        next += 1;
        return;
      case "box":
      case "form":
        for (const child of node.c) walk(child);
        return;
      case "plugin":
        for (const op of node.ops) walk(op);
        for (const child of node.c) walk(child);
        return;
      default:
        return;
    }
  };
  for (const node of scene) walk(node);
}

/** Build the scene tree, appending the proof badge as a footer link. */
export function buildScene(
  ast: ProgramNode,
  registry?: PluginRegistry,
  badgeText?: string | null,
): SceneNode[] {
  return buildSceneWithEdit(ast, registry, badgeText).scene;
}

/**
 * Build the scene tree for an edit-mode page (spec 2.1): text nodes
 * carry `e` box ids and the returned span map points each id at
 * its string literal in `source`. Without `source`, behaves
 * exactly like buildScene (no `e` fields, empty span map).
 */
export function buildSceneWithEdit(
  ast: ProgramNode,
  registry?: PluginRegistry,
  badgeText?: string | null,
  source?: string,
): { scene: SceneNode[]; spans: EditSpan[] } {
  const ec: EditCtx | undefined =
    source === undefined ? undefined : { source, spans: [] };
  const scene = (ast.page?.body?.children ?? []).map((c) =>
    sceneNode(c, false, registry, ec),
  );
  if (badgeText) {
    scene.push({
      t: "box",
      k: "footer",
      c: [{ t: "a", href: BADGE_URL, x: badgeText }],
    });
  }
  assignFocusOrder(scene);
  return { scene, spans: ec?.spans ?? [] };
}

/** Visible-text tokens of a scene, in drawing order (proof hashing). */
export function sceneVisibleTokens(scene: readonly SceneNode[]): string[] {
  const tokens: string[] = [];
  const walk = (node: SceneNode): void => {
    switch (node.t) {
      case "h":
      case "p":
      case "li":
      case "code":
      case "a":
      case "btn":
        tokens.push(node.x);
        return;
      case "table":
        for (const row of node.rows) tokens.push(...row);
        return;
      case "img":
        tokens.push(node.alt);
        return;
      case "in":
        tokens.push(node.name);
        return;
      case "vid":
        tokens.push("Video");
        return;
      case "quote":
        tokens.push(node.x);
        if (node.attr) tokens.push(node.attr);
        return;
      case "form":
        if (node.title) tokens.push(node.title);
        for (const child of node.c) walk(child);
        return;
      case "box":
        for (const child of node.c) walk(child);
        return;
      case "plugin":
        for (const op of node.ops) walk(op);
        for (const child of node.c) walk(child);
        return;
      case "spacer":
        return;
    }
  };
  for (const node of scene) walk(node);
  return tokens;
}

/** Which contrast pairs a scene needs (proof a11y checks). */
export function sceneContrastFlags(scene: readonly SceneNode[], theme: Theme): ContrastFlags {
  const flags: ContrastFlags = {
    heading: false,
    link: false,
    button: false,
    darkButton: false,
    code: false,
    headerBand: theme.hdrBg !== "",
    sidebar: false,
  };
  const walk = (node: SceneNode): void => {
    switch (node.t) {
      case "h":
        flags.heading = true;
        return;
      case "a":
        flags.link = true;
        return;
      case "btn":
        flags.button = true;
        if (node.dark) flags.darkButton = true;
        return;
      case "code":
        flags.code = true;
        return;
      case "form":
        flags.heading = true;
        for (const child of node.c) walk(child);
        return;
      case "box":
        if (node.k === "sidebar") flags.sidebar = true;
        for (const child of node.c) walk(child);
        return;
      case "plugin":
        for (const op of node.ops) walk(op);
        for (const child of node.c) walk(child);
        return;
      default:
        return;
    }
  };
  for (const node of scene) walk(node);
  return flags;
}

/** Resource URLs referenced by a scene (image/video sources). */
export function sceneResourceUrls(scene: readonly SceneNode[]): string[] {
  const urls: string[] = [];
  const walk = (node: SceneNode): void => {
    switch (node.t) {
      case "img":
      case "vid":
        urls.push(node.src);
        return;
      case "box":
      case "form":
        for (const child of node.c) walk(child);
        return;
      case "plugin":
        for (const op of node.ops) walk(op);
        for (const child of node.c) walk(child);
        return;
      default:
        return;
    }
  };
  for (const node of scene) walk(node);
  return urls;
}

export interface CanvasBuildOptions {
  badgeText?: string | null;
  proofJson?: string;
  /** Click-to-Edit (spec 2.1): embed source + span map + edit runtime. */
  edit?: { source: string; file?: string } | null;
}

/** Assemble the canvas-target document (proof payloads inserted verbatim). */
export function assembleCanvas(
  ast: ProgramNode,
  registry?: PluginRegistry,
  options: CanvasBuildOptions = {},
): {
  doc: string;
  scene: SceneNode[];
  theme: Theme;
  mirror: string;
  parts: Record<string, number>;
  spans: EditSpan[];
} {
  const page = ast.page;
  const headProps = page?.head?.props ?? [];

  const title = propString(headProps, "TITLE") ?? page?.name ?? "Kelik Website";
  const description = propString(headProps, "DESCRIPTION");
  const author = propString(headProps, "AUTHOR");
  const lang = langCode(propString(headProps, "LANGUAGE"));

  const { scene, spans } = buildSceneWithEdit(
    ast,
    registry,
    options.badgeText,
    options.edit?.source,
  );
  const theme = buildTheme(ast);

  // JSON-LD structured data (fields omitted when absent).
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: title,
  };
  if (description) ld.description = description;
  if (author) ld.author = { "@type": "Person", name: author };
  const jsonLd = JSON.stringify(ld).replace(/</g, "\\u003c");

  const heading = firstHeading(scene);
  const summary = heading
    ? `${title}: ${heading}`
    : description
      ? `${title}: ${description}`
      : title;

  const mirror = buildMirror(scene);

  let html = `<!DOCTYPE html><html lang="${lang}"><head>`;
  html += `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">`;
  html += `<title>${escapeHtml(title)}</title>`;
  if (description) html += `<meta name="description" content="${escapeAttr(description)}">`;
  if (author) html += `<meta name="author" content="${escapeAttr(author)}">`;
  // Proof record: mirrored in a meta tag and a comment.
  html += proofMetaTag(options.proofJson ?? "");
  html += proofCommentTag(options.proofJson ?? "");
  html += `<script type="application/ld+json">${jsonLd}</script>`;
  html += `<style>${options.edit ? SHELL_CSS + EDIT_CSS : SHELL_CSS}</style>`;
  html += `<noscript><style>${options.edit ? NOSCRIPT_CSS + "#kelik-editbar{display:none}" : NOSCRIPT_CSS}</style></noscript>`;
  html += "</head><body>";
  html += READER_BUTTON;
  if (options.edit) html += EDIT_TOOLBAR;
  html += `<canvas id="z" role="application" aria-label="${escapeAttr(summary)}" aria-describedby="kelik-text" tabindex="0"></canvas>`;
  const mirrorDiv = `<div class="kelik-mirror" id="kelik-text">${mirror}</div>`;
  html += mirrorDiv;
  const sceneJson = embedJson(scene);
  const themeJson = embedJson(theme);
  const feat = runtimeFeatures(scene, theme);
  const runtime = buildRuntime(feat, Boolean(options.edit));
  let editDataJson = "";
  if (options.edit) {
    // ED is emitted before the runtime so the edit-variant layout
    // can build edit regions on its first pass.
    editDataJson = embedJson({
      file: options.edit.file ?? "page.kelik",
      src: options.edit.source,
      spans,
    });
    html += `<script>var S=${sceneJson};var T=${themeJson};var ED=${editDataJson};${runtime}${READER_JS}${EDIT_JS}</script>`;
  } else {
    html += `<script>var S=${sceneJson};var T=${themeJson};${runtime}${READER_JS}</script>`;
  }
  html += "</body></html>";
  const parts: Record<string, number> = {
    runtime: byteLen(runtime),
    scene: byteLen(sceneJson),
    theme: byteLen(themeJson),
    mirror: byteLen(mirrorDiv),
    reader: byteLen(READER_JS) + byteLen(READER_CSS) + byteLen(READER_BUTTON),
  };
  if (options.edit) {
    // The edit runtime's true cost: its JS + toolbar + styles +
    // embedded source/span map + the edit-variant runtime delta.
    parts["edit-runtime"] =
      byteLen(EDIT_JS) +
      byteLen(EDIT_CSS) +
      byteLen(EDIT_TOOLBAR) +
      byteLen(`var ED=${editDataJson};`) +
      Math.max(0, byteLen(runtime) - byteLen(buildRuntime(feat, false)));
  }
  return {
    doc: html,
    scene,
    theme,
    mirror,
    parts,
    spans,
  };
}

/** Full canvas-target generation: document + proof record + byte parts. */
export function generateCanvasFull(
  ast: ProgramNode,
  registry?: PluginRegistry,
  budgetBytes?: number | null,
  edit?: { source: string; file?: string } | null,
): AssembledDocument & { spans: EditSpan[] } {
  let spans: EditSpan[] = [];
  const assembled = assembleWithProof({
    target: "canvas",
    budgetBytes: budgetBytes !== undefined ? budgetBytes : pageBudgetBytes(ast),
    badge: pageBadge(ast),
    build: (badgeText, proofJson) => {
      const built = assembleCanvas(ast, registry, { badgeText, proofJson, edit });
      spans = built.spans;
      return {
        doc: built.doc,
        visibleTokens: sceneVisibleTokens(built.scene),
        mirrorTokens: extractTokens(built.mirror),
        contrast: contrastPairsCanvas(built.theme, sceneContrastFlags(built.scene, built.theme)),
        a11yFragment: built.mirror,
        resourceUrls: [...sceneResourceUrls(built.scene), ...extractResourceUrls(built.mirror)],
        parts: built.parts,
      };
    },
  });
  return { ...assembled, spans };
}

export function generateCanvas(ast: ProgramNode, registry?: PluginRegistry): string {
  return generateCanvasFull(ast, registry).doc;
}
