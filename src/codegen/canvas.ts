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
import {
  DATA_STRINGS,
  dataFormButton,
  dataSchemaByName,
  dataViewEditable,
  dataViewTitle,
  effectiveSubmitMode,
  extractDataSchema,
  labelFor,
  proofDataClaim,
  type DataTableSchema,
} from "../data/schema.js";
import { DATA_CSS, buildDataRuntime, dataConfigFromAst, dataConfigScript } from "../data/runtime.js";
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

/**
 * Background values may also be a CSS linear-gradient (spec 3.0):
 * the runtime's bgFill parses the angle and colour stops. Only a
 * tight character set survives, so a gradient can never smuggle
 * anything else into the drawing code.
 */
function safeBackground(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const v = value.trim();
  if (/^linear-gradient\([0-9a-zA-Z#.,%\s()/-]+\)$/.test(v)) return v;
  return safeColor(v, fallback);
}

function parsePx(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Signed px (margins may be negative for overlaps, spec 3.0). */
function parsePxSigned(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Letter-spacing to px (em resolves against the font size at draw time via a stored em flag). */
function parseSpacing(value: string | undefined): number {
  if (!value) return 0;
  const v = value.trim().toLowerCase();
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return 0;
  return v.endsWith("em") || v.endsWith("rem") ? Math.round(n * 16) : Math.round(n);
}

/** Line-height multiplier: a bare number, or px resolved against the font size later (stored raw). */
function parseLineHeight(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = parseFloat(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return value.trim().toLowerCase().endsWith("px") ? n / 16 : n;
}

/** TRANSFORM code: 0 none, 1 uppercase, 2 lowercase, 3 capitalize. */
function transformCode(value: string | undefined): number {
  const v = (value ?? "").trim().toLowerCase();
  return v === "uppercase" ? 1 : v === "lowercase" ? 2 : v === "capitalize" ? 3 : 0;
}

/** Font weight for the runtime font() helper: 1 = bold, >1 = numeric weight. */
function weightCode(value: string | undefined, boldDefault: boolean): number {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "bold") return 1;
  if (v === "normal") return 0;
  const n = parseInt(v, 10);
  if (Number.isFinite(n) && n >= 100 && n <= 900) return n;
  return boldDefault ? 1 : 0;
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

/**
 * Resolved per-box style (spec 3.0): the element's STYLE rule merged
 * with the container's instance props. Only set fields are emitted.
 * Keys are short because the scene ships as JSON data.
 */
export interface BoxStyle {
  /** Background colour or linear-gradient string. */
  bg?: string;
  /** Text colour inherited by descendants. */
  fg?: string;
  /** Padding: top, right, bottom, left (px). */
  pt?: number;
  pr?: number;
  pb?: number;
  pl?: number;
  /** Corner radius (px). */
  rad?: number;
  /** Border CSS ("1px solid #…"). */
  bd?: string;
  /** Shadow preset: 1 = card, 2 = soft. */
  sh?: number;
  /** Margins (px, may be negative). */
  mt?: number;
  mb?: number;
  /** Hero background image URL + overlay colour + accessible description. */
  img?: string;
  ov?: string;
  bgalt?: string;
  /** Sticky header band. */
  stk?: number;
  /** Columns/carousel gap (px). */
  gap?: number;
  /** Text alignment inherited by descendants. */
  al?: string;
  /** Font size (px) inherited by descendant text. */
  sz?: number;
  /** Letter spacing (px) inherited by descendant text. */
  ls?: number;
  /** Text transform code inherited by descendant text. */
  tr?: number;
  /** Fixed box width / height (px). */
  wpx?: number;
  hpx?: number;
}

export interface SlideScene {
  src: string;
  alt: string;
  cap: string;
  e?: number;
}

export type SceneNode =
  | { t: "h"; l: number; x: string; e?: number; ac?: { s: string; c: string }[] }
  | { t: "p"; x: string; e?: number; tx?: number }
  | { t: "li"; x: string; e?: number }
  | { t: "code"; x: string; e?: number; title?: string; hl?: number }
  | { t: "table"; rows: string[][]; er?: number[][] }
  | {
      t: "box";
      k: "stack" | "nav" | "list" | "header" | "section" | "footer" | "main" | "sidebar" | "columns" | "callbar";
      c: SceneNode[];
      st?: BoxStyle;
    }
  | {
      t: "car";
      slides: SlideScene[];
      /** Uniform slide-image height (px); 0 = default. */
      h: number;
      /** Slides visible at once on wide screens. */
      pv: number;
      st?: BoxStyle;
      fo?: number;
    }
  | {
      t: "a";
      href: string;
      x: string;
      act?: number;
      fo?: number;
      e?: number;
      /** Pill-link styling (spec 3.0). */
      bg?: string;
      fg?: string;
      rad?: number;
      bd?: string;
      full?: number;
      wpx?: number;
      inl?: number;
    }
  | {
      t: "btn";
      x: string;
      act: string;
      sub?: number;
      dark?: number;
      fo?: number;
      e?: number;
      bg?: string;
      fg?: string;
      out?: number;
      pill?: number;
      full?: number;
      wpx?: number;
      inl?: number;
    }
  | { t: "img"; src: string; alt: string; w: number; h: number; r?: number; fit?: number; pos?: number }
  | { t: "in"; name: string; type: string; ph: string; req: number; fo?: number }
  | { t: "form"; title: string; c: SceneNode[] }
  | { t: "vid"; src: string; fo?: number }
  | { t: "quote"; x: string; attr: string }
  | { t: "spacer"; h: number }
  | { t: "plugin"; html: string; ops: SceneNode[]; c: SceneNode[] }
  | {
      /** Kelik Data panel (spec 3.3): reserves layout space; a DOM
       * panel overlays the region and the data runtime mounts in it. */
      t: "data";
      table: string;
      view: "table" | "form";
      title: string;
      note: string;
      /** Field labels in schema order (static text). */
      labels: string[];
      /** Form fields for the panel skeleton (form view only). */
      fields: { n: string; ty: string; rq: number }[];
      /** Submit button text (form) or loading line (table). */
      tail: string;
      ed?: 1;
      sub?: string;
      /** Reserved height (px). */
      h: number;
    };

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

/* ------------------------------------------------------------------ */
/* Style resolution for scene boxes (spec 3.0)                         */
/* ------------------------------------------------------------------ */

interface StyleCtx {
  rules: Map<string, Prop[]>;
}

function buildStyleCtx(ast: ProgramNode): StyleCtx {
  const rules = new Map<string, Prop[]>();
  for (const rule of ast.page?.style?.rules ?? []) {
    rules.set(rule.selector.toUpperCase(), rule.props);
  }
  return { rules };
}

/** Parse a PADDING value ("12px", "16px 20px", "10px 20px 30px 40px") into [t, r, b, l]. */
function parsePadding(value: string | undefined): [number, number, number, number] | undefined {
  if (!value) return undefined;
  const parts = value.trim().split(/\s+/).map((p) => parsePxSigned(p, NaN));
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  if (parts.length === 1) return [parts[0]!, parts[0]!, parts[0]!, parts[0]!];
  if (parts.length === 2) return [parts[0]!, parts[1]!, parts[0]!, parts[1]!];
  if (parts.length === 3) return [parts[0]!, parts[1]!, parts[2]!, parts[1]!];
  if (parts.length >= 4) return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
  return undefined;
}

/** OVERLAY preset/colour → CSS colour for the wash over a hero image. */
function overlayColor(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const v = value.trim().toLowerCase();
  if (v === "dark") return "rgba(0,0,0,0.45)";
  if (v === "light") return "rgba(255,255,255,0.55)";
  const c = safeColor(value, "");
  return c || undefined;
}

/**
 * Resolve a container's BoxStyle: STYLE rule props for its tag,
 * overridden by its instance props. Returns undefined when nothing
 * is set, so unstyled boxes keep the pre-3.0 scene shape.
 */
function boxStyle(tag: string, instanceProps: Prop[], sc: StyleCtx): BoxStyle | undefined {
  const merged = new Map<string, string>();
  for (const prop of sc.rules.get(tag) ?? []) {
    if (typeof prop.value === "string") merged.set(prop.name.toUpperCase(), prop.value);
  }
  for (const prop of instanceProps) {
    if (typeof prop.value === "string") merged.set(prop.name.toUpperCase(), prop.value);
  }
  if (merged.size === 0) return undefined;
  const get = (name: string): string | undefined => merged.get(name);
  const st: BoxStyle = {};
  const bg = safeBackground(get("BACKGROUND"), "");
  if (bg) st.bg = bg;
  const fg = safeColor(get("COLOR"), "");
  if (fg) st.fg = fg;
  const pad = parsePadding(get("PADDING"));
  if (pad) {
    st.pt = pad[0];
    st.pr = pad[1];
    st.pb = pad[2];
    st.pl = pad[3];
  }
  const rad = get("RADIUS");
  if (rad !== undefined) st.rad = parsePx(rad, 0);
  const bd = get("BORDER");
  if (bd && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(bd.trim())) st.bd = bd.trim();
  const shadow = (get("SHADOW") ?? "").trim().toLowerCase();
  if (shadow === "card") st.sh = 1;
  else if (shadow === "soft") st.sh = 2;
  const margin = parsePadding(get("MARGIN"));
  const mt = get("MARGINTOP") !== undefined ? parsePxSigned(get("MARGINTOP"), 0) : margin?.[0];
  const mb = get("MARGINBOTTOM") !== undefined ? parsePxSigned(get("MARGINBOTTOM"), 0) : margin?.[2];
  if (mt !== undefined && mt !== 0) st.mt = mt;
  if (mb !== undefined && mb !== 0) st.mb = mb;
  const img = get("BACKGROUNDIMAGE");
  if (img) {
    st.img = safeUrl(img);
    const ov = overlayColor(get("OVERLAY"));
    if (ov) st.ov = ov;
    const bgalt = get("BGALT");
    if (bgalt !== undefined) st.bgalt = bgalt;
  }
  if ((get("STICKY") ?? "").trim().toLowerCase() === "true") st.stk = 1;
  const gap = get("GAP");
  if (gap !== undefined) st.gap = parsePx(gap, 24);
  const align = get("ALIGN");
  if (align !== undefined) st.al = safeAlign(align);
  const size = get("SIZE");
  if (size !== undefined) st.sz = parsePx(size, 0) || undefined;
  const ls = parseSpacing(get("LETTERSPACING"));
  if (ls !== 0) st.ls = ls;
  const tr = transformCode(get("TRANSFORM"));
  if (tr !== 0) st.tr = tr;
  const width = get("WIDTH");
  if (width !== undefined && /px$/i.test(width.trim())) st.wpx = parsePx(width, 0) || undefined;
  const height = get("HEIGHT");
  if (height !== undefined && /px$/i.test(height.trim())) st.hpx = parsePx(height, 0) || undefined;
  return Object.keys(st).length > 0 ? st : undefined;
}

function scenePropBlock(node: PropBlockNode, inForm: boolean, ec?: EditCtx): SceneNode {
  const props = node.props;
  switch (node.kind) {
    case "Image": {
      const heightRaw = propString(props, "HEIGHT");
      const img: SceneNode = {
        t: "img",
        src: safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? ""),
        alt: propString(props, "ALT") ?? "",
        w: parsePx(propString(props, "WIDTH"), 0),
        h: parsePx(heightRaw, 0),
      };
      const radius = parsePx(propString(props, "RADIUS"), 0);
      if (radius > 0) img.r = radius;
      // HEIGHT (other than "auto") means cover-crop to the box (spec 3.0).
      if (heightRaw !== undefined && heightRaw.trim().toLowerCase() !== "auto" && img.h > 0) {
        img.fit = 1;
        const pos = (propString(props, "POSITION") ?? "center").trim().toLowerCase();
        img.pos = pos === "top" ? 0 : pos === "bottom" ? 2 : 1;
      }
      return img;
    }
    case "Slide": {
      // A SLIDE outside CAROUSEL (KL3025) falls back to image + caption.
      const img: SceneNode = {
        t: "img",
        src: safeUrl(propString(props, "SOURCE") ?? ""),
        alt: propString(props, "ALT") ?? "",
        w: 0,
        h: 0,
      };
      const caption = propString(props, "CAPTION") ?? "";
      if (!caption) return img;
      const capProp = props.find((p) => p.name.toUpperCase() === "CAPTION");
      const e =
        capProp && typeof capProp.value === "string"
          ? regSpan(ec, "SLIDE", capProp.valueSpan, caption)
          : undefined;
      return {
        t: "box",
        k: "stack",
        c: [img, { t: "p", x: caption, ...(e !== undefined ? { e } : {}) }],
      };
    }
    case "Link": {
      const textProp = props.find((p) => p.name.toUpperCase() === "TEXT");
      const link: SceneNode = {
        t: "a",
        href: safeUrl(propString(props, "URL") ?? "#"),
        x: propString(props, "TEXT") ?? node.text ?? propString(props, "URL") ?? "Link",
      };
      if (propTruthy(props, "ACTIVE")) link.act = 1;
      const bg = safeBackground(propString(props, "BACKGROUND"), "");
      if (bg) link.bg = bg;
      const fg = safeColor(propString(props, "COLOR"), "");
      if (fg) link.fg = fg;
      const rad = propString(props, "RADIUS");
      if (rad !== undefined) link.rad = parsePx(rad, 999);
      const bd = propString(props, "BORDER");
      if (bd && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(bd.trim())) link.bd = bd.trim();
      if (propTruthy(props, "INLINE")) link.inl = 1;
      const width = (propString(props, "WIDTH") ?? "").trim().toLowerCase();
      if (width === "full") link.full = 1;
      else if (width) link.wpx = parsePx(width, 0) || undefined;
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
      const variant = (propString(props, "VARIANT") ?? "").trim().toLowerCase();
      if (variant === "dark") btn.dark = 1;
      else if (variant === "outline") btn.out = 1;
      else if (variant === "pill") btn.pill = 1;
      const bg = safeBackground(propString(props, "BACKGROUND"), "");
      if (bg) btn.bg = bg;
      const fg = safeColor(propString(props, "COLOR"), "");
      if (fg) btn.fg = fg;
      if (propTruthy(props, "INLINE")) btn.inl = 1;
      const width = (propString(props, "WIDTH") ?? "").trim().toLowerCase();
      if (width === "full") btn.full = 1;
      else if (width) btn.wpx = parsePx(width, 0) || undefined;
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
  sc: StyleCtx = { rules: new Map() },
  dc: Map<string, DataTableSchema> = new Map(),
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
        c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc)),
      };
    }
    case "Leaf": {
      const e = regSpan(ec, node.tag, node.textSpan, node.text);
      const ac =
        node.accents && node.accents.length > 0
          ? node.accents.map((a) => ({ s: a.text, c: safeColor(a.color, "") })).filter((a) => a.c !== "")
          : undefined;
      if (node.tag === "H1") return { t: "h", l: 1, x: node.text, ...(ac ? { ac } : {}), ...(e !== undefined ? { e } : {}) };
      if (node.tag === "H2") return { t: "h", l: 2, x: node.text, ...(ac ? { ac } : {}), ...(e !== undefined ? { e } : {}) };
      if (node.tag === "H3") return { t: "h", l: 3, x: node.text, ...(ac ? { ac } : {}), ...(e !== undefined ? { e } : {}) };
      if (node.tag === "ITEM") return { t: "li", x: node.text, ...(e !== undefined ? { e } : {}) };
      if (node.tag === "CODE") return { t: "code", x: node.text, ...(node.codeTitle ? { title: node.codeTitle } : {}), ...(node.highlight ? { hl: 1 } : {}), ...(e !== undefined ? { e } : {}) };
      if (node.tag === "TEXT") return { t: "p", x: node.text, tx: 1, ...(e !== undefined ? { e } : {}) };
      // CELL outside a table ROW (KL3020 upstream) falls back to text.
      return { t: "p", x: node.text, ...(e !== undefined ? { e } : {}) };
    }
    case "Container": {
      if (node.tag === "CAROUSEL") {
        const st = boxStyle("CAROUSEL", node.props ?? [], sc);
        const slides: SlideScene[] = node.children
          .filter((c) => c.kind === "Slide")
          .map((c) => {
            const slide = c as PropBlockNode;
            const caption = propString(slide.props, "CAPTION") ?? "";
            const out: SlideScene = {
              src: safeUrl(propString(slide.props, "SOURCE") ?? ""),
              alt: propString(slide.props, "ALT") ?? "",
              cap: caption,
            };
            const capProp = slide.props.find((p) => p.name.toUpperCase() === "CAPTION");
            if (capProp && typeof capProp.value === "string") {
              const e = regSpan(ec, "SLIDE", capProp.valueSpan, caption);
              if (e !== undefined) out.e = e;
            }
            return out;
          });
        const visibleRaw =
          propString(node.props ?? [], "VISIBLE") ??
          propString(sc.rules.get("CAROUSEL") ?? [], "VISIBLE");
        const pv = Math.min(4, Math.max(1, parseInt(visibleRaw ?? "1", 10) || 1));
        return {
          t: "car",
          slides,
          h: st?.hpx ?? 0,
          pv,
          ...(st ? { st } : {}),
        };
      }
      if (node.tag === "COLUMNS") {
        const st = boxStyle("COLUMNS", node.props ?? [], sc);
        return {
          t: "box",
          k: "columns",
          c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc)),
          ...(st ? { st } : {}),
        };
      }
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
        return { t: "box", k: "stack", c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc)) };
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
                      : node.tag === "CALLBAR"
                        ? "callbar"
                        : "stack";
      const st = boxStyle(node.tag, node.props ?? [], sc);
      return {
        t: "box",
        k,
        c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc)),
        ...(st ? { st } : {}),
      };
    }
    case "Form":
      return {
        t: "form",
        title: node.title ?? "",
        c: node.children.map((c) => sceneNode(c, true, registry, ec, sc, dc)),
      };
    case "DataTable":
    case "DataForm": {
      const table = dc.get(node.table);
      const fields = table?.fields ?? [];
      const isForm = node.kind === "DataForm";
      const submit = isForm ? effectiveSubmitMode(node, table) : undefined;
      return {
        t: "data",
        table: node.table,
        view: isForm ? "form" : "table",
        title: dataViewTitle(node),
        note: isForm
          ? submit === "pr"
            ? DATA_STRINGS.noteFormPr
            : DATA_STRINGS.noteFormDirect
          : DATA_STRINGS.noteTable,
        labels: fields.map((f) => labelFor(f.name)),
        fields: fields.map((f) => ({ n: f.name, ty: f.type, rq: f.required ? 1 : 0 })),
        tail: isForm ? dataFormButton(node) : DATA_STRINGS.loading,
        ...(!isForm && dataViewEditable(node) ? { ed: 1 as const } : {}),
        ...(submit ? { sub: submit } : {}),
        h: isForm ? 210 + fields.length * 88 : 560,
      };
    }
    default:
      return scenePropBlock(node, inForm, ec);
  }
}

/* ------------------------------------------------------------------ */
/* Theme from STYLE                                                    */
/* ------------------------------------------------------------------ */

/** One text style: size, colour, align, line-height ×, letter-spacing px, transform code, weight code, margins. */
export interface TextStyle {
  s: number;
  c: string;
  a: string;
  lh: number;
  ls: number;
  tr: number;
  w: number;
  mt: number;
  mb: number;
}

export interface Theme {
  bg: string;
  fg: string;
  font: string;
  base: number;
  align: string;
  /** Content column max-width (STYLE WIDTH, spec 3.0; default 860). */
  cw: number;
  btnBg: string;
  btnFg: string;
  btnR: number;
  btnDark: string;
  link: string;
  h1: TextStyle;
  h2: TextStyle;
  h3: TextStyle;
  p: TextStyle;
  /** TEXT leaf style (falls back to the paragraph style). */
  tx: TextStyle;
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
  const globalLh = parseLineHeight(propString(global, "LINEHEIGHT"), 1.5);
  const globalLs = parseSpacing(propString(global, "LETTERSPACING"));
  const globalTr = transformCode(propString(global, "TRANSFORM"));

  const textStyle = (
    selector: string,
    size: number,
    bold: boolean,
    mt: number,
    mb: number,
  ): TextStyle => ({
    s: parsePx(ruleProp(selector, "SIZE"), size),
    c: safeColor(ruleProp(selector, "COLOR"), fg),
    a: safeAlign(ruleProp(selector, "ALIGN") ?? align),
    lh: parseLineHeight(ruleProp(selector, "LINEHEIGHT"), globalLh),
    ls: ruleProp(selector, "LETTERSPACING") !== undefined
      ? parseSpacing(ruleProp(selector, "LETTERSPACING"))
      : globalLs,
    tr: ruleProp(selector, "TRANSFORM") !== undefined
      ? transformCode(ruleProp(selector, "TRANSFORM"))
      : globalTr,
    w: weightCode(ruleProp(selector, "WEIGHT"), bold),
    mt: ruleProp(selector, "MARGINTOP") !== undefined
      ? parsePxSigned(ruleProp(selector, "MARGINTOP"), mt)
      : mt,
    mb: ruleProp(selector, "MARGINBOTTOM") !== undefined
      ? parsePxSigned(ruleProp(selector, "MARGINBOTTOM"), mb)
      : mb,
  });

  const pStyle = textStyle("P", base, false, 0, 14);
  const cwRaw = propString(global, "WIDTH");
  const cwParsed = cwRaw !== undefined ? parseFloat(cwRaw) : NaN;

  return {
    bg: safeBackground(propString(global, "BACKGROUND"), "#ffffff"),
    fg,
    font: safeFont(propString(global, "FONT")),
    base,
    align,
    cw: Number.isFinite(cwParsed) && cwParsed >= 480 && cwParsed <= 1600 ? Math.round(cwParsed) : 860,
    btnBg: safeBackground(ruleProp("BUTTON", "BACKGROUND"), "#0b57d0"),
    btnFg: safeColor(ruleProp("BUTTON", "COLOR"), "#ffffff"),
    btnR: parsePx(ruleProp("BUTTON", "RADIUS"), 8),
    btnDark: "#282A35",
    link: safeColor(ruleProp("LINK", "COLOR"), "#0b57d0"),
    h1: textStyle("H1", Math.round(base * 2.35), true, 16, 12),
    h2: textStyle("H2", Math.round(base * 1.75), true, 30, 12),
    h3: textStyle("H3", Math.round(base * 1.3), true, 20, 10),
    p: pStyle,
    tx: rules.has("TEXT") ? textStyle("TEXT", pStyle.s, false, 0, 14) : pStyle,
    mono: safeFont(ruleProp("CODE", "FONT") ?? "Consolas,'Courier New',monospace"),
    codeS: parsePx(ruleProp("CODE", "SIZE"), Math.max(13, base - 1)),
    codeBg: safeColor(ruleProp("CODE", "BACKGROUND"), "#ffffff"),
    codeFg: safeColor(ruleProp("CODE", "COLOR"), "#1d2a32"),
    secBg: ruleProp("SECTION", "BACKGROUND") ? safeBackground(ruleProp("SECTION", "BACKGROUND"), "") : "",
    secFg: ruleProp("SECTION", "COLOR") ? safeColor(ruleProp("SECTION", "COLOR"), "") : "",
    secR: parsePx(ruleProp("SECTION", "RADIUS"), 6),
    hdrBg: ruleProp("HEADER", "BACKGROUND") ? safeBackground(ruleProp("HEADER", "BACKGROUND"), "") : "",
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
      return `${node.title ? `<p>${escapeHtml(node.title)}</p>` : ""}<pre>${escapeHtml(node.x)}</pre>`;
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
    case "data": {
      // Kelik Data mirror (spec 3.3): the panel's static text —
      // heading, note, field labels, then the submit button (form)
      // or the loading line (table). Live records are dynamic and
      // never appear here; the note says they load from GitHub.
      const head = `<h2>${escapeHtml(node.title)}</h2><p>${escapeHtml(node.note)}</p>`;
      if (node.view === "table") {
        const ths = node.labels.map((l) => `<th>${escapeHtml(l)}</th>`).join("");
        return `<section>${head}<table><tr>${ths}</tr></table><p>${escapeHtml(node.tail)}</p></section>`;
      }
      const fields = node.fields
        .map((f, i) => {
          ctx.field += 1;
          const id = `kelik-f-${ctx.field}`;
          const type =
            f.ty === "EMAIL"
              ? "email"
              : f.ty === "TEL"
                ? "tel"
                : f.ty === "NUMBER"
                  ? "number"
                  : f.ty === "DATE"
                    ? "date"
                    : f.ty === "PASSWORD"
                      ? "password"
                      : "text";
          return `<label for="${id}">${escapeHtml(node.labels[i] as string)}</label><input id="${id}" type="${type}"${f.rq ? " required" : ""}>`;
        })
        .join("");
      return `<section>${head}<form>${fields}<button type="submit">${escapeHtml(node.tail)}</button></form></section>`;
    }
    case "car": {
      // Slides in order: image alt + caption, exactly what the
      // canvas draws under each slide (spec 3.0).
      const figures = node.slides
        .map((slide) => {
          const caption = slide.cap ? `<figcaption>${escapeHtml(slide.cap)}</figcaption>` : "";
          return `<figure><img src="${escapeAttr(slide.src)}" alt="${escapeAttr(slide.alt)}">${caption}</figure>`;
        })
        .join("");
      return `<ul>${figures}</ul>`;
    }
    case "box": {
      // Hero background image (spec 3.0): the mirror carries it as
      // a real image with its BGALT text alternative.
      const bgImg = node.st?.img
        ? `<img src="${escapeAttr(node.st.img)}" alt="${escapeAttr(node.st.bgalt ?? "")}">`
        : "";
      if (node.k === "list") {
        const items = node.c
          .map((c) => (c.t === "li" ? mirrorNode(c, ctx) : `<li>${mirrorNode(c, ctx)}</li>`))
          .join("");
        return `<ul>${items}</ul>`;
      }
      const inner = bgImg + node.c.map((c) => mirrorNode(c, ctx)).join("");
      if (node.k === "nav") return `<nav>${inner}</nav>`;
      if (node.k === "header") return `<header>${inner}</header>`;
      if (node.k === "section") return `<section>${inner}</section>`;
      if (node.k === "footer") return `<footer>${inner}</footer>`;
      if (node.k === "main") return `<main>${inner}</main>`;
      if (node.k === "sidebar") return `<aside aria-label="Sidebar">${inner}</aside>`;
      if (node.k === "callbar") return `<nav aria-label="Quick contact">${inner}</nav>`;
      // stack / columns: reading order is column order, so the
      // columns simply concatenate (landmarks come from the
      // DIV/SECTION children themselves).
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
      piece.node.t === "box" &&
      (piece.node.k === "header" || piece.node.k === "footer" || piece.node.k === "callbar");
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
  columns: boolean;
  carousel: boolean;
  sticky: boolean;
  bgimg: boolean;
  pill: boolean;
  /** Any box carries resolved style (spec 3.0 generic box layout). */
  boxst: boolean;
  /** Any background is a linear-gradient. */
  grad: boolean;
  /** Any border is drawn. */
  bd: boolean;
  /** Any band/card fill is drawn. */
  band: boolean;
  /** Any image uses radius/cover drawing. */
  imgx: boolean;
  /** A header holds a NAV (mobile hamburger, spec 3.1). */
  menu: boolean;
  /** A CALLBAR is present (spec 3.1). */
  callbar: boolean;
  /** A heading carries ACCENT segments (spec 3.1). */
  accent: boolean;
  /** Pill/INLINE chip flow is possible (spec 3.1). */
  chips: boolean;
  /** Any box container exists (gates layKids). */
  boxes: boolean;
  /** Any NAV box exists (gates mobile nav chip flow). */
  nav: boolean;
  /** Any VIDEO node exists. */
  vid: boolean;
  /** Any IMAGE node exists (spec 3.2: gates SVG supersampling). */
  img: boolean;
  /** Any QUOTE node exists. */
  quote: boolean;
  /** Any Kelik Data panel exists (spec 3.3). */
  data: boolean;
}

/** Which optional runtime chunks this page's scene actually needs. */
function runtimeFeatures(scene: SceneNode[], theme: Theme): RuntimeFeatures {
  let chipCount = 0;
  const feat: RuntimeFeatures = {
    sidebar: false,
    table: false,
    code: false,
    headerBand: theme.hdrBg !== "",
    sectionBand: theme.secBg !== "",
    columns: false,
    carousel: false,
    sticky: false,
    bgimg: false,
    pill: false,
    boxst: false,
    grad: theme.bg.includes("linear-gradient") || theme.btnBg.includes("linear-gradient"),
    bd: false,
    band: false,
    imgx: false,
    menu: false,
    callbar: false,
    accent: false,
    chips: false,
    boxes: false,
    nav: false,
    vid: false,
    quote: false,
    img: false,
    data: false,
  };
  const walk = (nodes: SceneNode[]): void => {
    for (const n of nodes) {
      if (n.t === "code") feat.code = true;
      if (n.t === "data") feat.data = true;
      if (n.t === "h" && n.ac) feat.accent = true;
      if (n.t === "vid") feat.vid = true;
      if (n.t === "quote") feat.quote = true;
      if (n.t === "a" && n.inl) feat.chips = true;
      if (n.t === "btn" && n.inl) feat.chips = true;
      if (n.t === "a" && n.bg) chipCount++;
      if (n.t === "box") {
        feat.boxes = true;
        if (n.k === "nav") feat.nav = true;
      }
      if (n.t === "table") feat.table = true;
      if (n.t === "car") {
        feat.carousel = true;
        feat.imgx = true;
        feat.band = true;
        if (n.st?.bd) feat.bd = true;
        if (n.st?.bg?.includes("linear-gradient")) feat.grad = true;
      }
      if (n.t === "img") feat.img = true;
      if (n.t === "img" && (n.r || n.fit)) feat.imgx = true;
      if (n.t === "a" && n.bg) {
        feat.pill = true;
        if (n.bd) feat.bd = true;
        if (n.bg.includes("linear-gradient")) feat.grad = true;
      }
      if (n.t === "btn" && (n.bg || n.out || n.pill || n.full)) {
        feat.pill = true;
        if (n.bg?.includes("linear-gradient")) feat.grad = true;
      }
      if (n.t === "box") {
        if (n.k === "sidebar") feat.sidebar = true;
        if (n.k === "callbar") feat.callbar = true;
        if (n.k === "header" && n.c.some((c) => c.t === "box" && c.k === "nav")) feat.menu = true;
        if (n.k === "columns") feat.columns = true;
        if (n.st) feat.boxst = true;
        if (n.k === "header" && (n.st?.bg || n.st?.img)) feat.headerBand = true;
        if (n.st?.bg || n.st?.img || n.st?.bd || n.st?.sh) {
          feat.sectionBand = true;
          feat.band = true;
        }
        if (n.st?.bd) feat.bd = true;
        if (n.st?.bg?.includes("linear-gradient")) feat.grad = true;
        if (n.st?.stk) feat.sticky = true;
        if (n.st?.img) feat.bgimg = true;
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
  if (chipCount >= 2) feat.chips = true;
  return feat;
}

const RT_LAYOUT_PLAIN = `var y=S.length&&S[0].t==='box'&&S[0].st&&S[0].st.stk?0:24;BL=1;var x=colX(),w=colW();for(var c=0;c<S.length;c++){y=lay(S[c],x,w,y)}contentH=y+24;`;
const RT_LAYOUT_SB = `var sb=-1;for(var i=0;i<S.length;i++){if(S[i].t==='box'&&S[i].k==='sidebar'){sb=i;break}}
 var y=S.length&&S[0].t==='box'&&S[0].k==='header'&&(T.hdrBg||(S[0].st&&(S[0].st.bg||S[0].st.img)))?(S[0].st&&S[0].st.stk?0:4):24;
 if(sb>=0&&W>=760){
  BL=1;for(var a=0;a<sb;a++){y=lay(S[a],24,W-48,y)}
  var top=y,sbw=T.sbW;
  BL=0;var sy=laySidebar(S[sb],0,sbw,top);
  var mx=sbw+28,mw=Math.min(W-mx-24,T.cw),my=top;
  for(var b=sb+1;b<S.length;b++){my=lay(S[b],mx,mw,my)}
  var bot=Math.max(sy,my);
  items.unshift({k:'sbbg',x:0,y:top,w:sbw,h:bot-top+24});
  contentH=bot+24;
 }else{
  BL=1;var x=colX(),w=colW();
  for(var c=0;c<S.length;c++){y=lay(S[c],x,w,y)}
  contentH=y+24;
 }`;

function buildRuntime(feat: RuntimeFeatures, edit = false): string {
  // Spec 3.0 runtime. The edit variant tags drawn items with their
  // edit box id (`e`), rebuilds edit regions after each layout, and
  // routes clicks/Enter on text to the editor (EDIT_JS) instead of
  // activating links/buttons. Optional chunks (sidebar, table,
  // code, columns, carousel, sticky, hero backgrounds, pill links)
  // are emitted only when the scene needs them, so plain pages stay
  // close to their pre-3.0 weight.
  const E = edit ? ",e" : "";
  const EV = edit ? ",e:(e===undefined?-1:e)" : "";
  const EVN = edit ? ",e:(n.e===undefined?-1:n.e)" : "";
  const EVC = edit ? ",e:(c.e===undefined?-1:c.e)" : "";
  return `
var cv=document.getElementById('z'),cx=cv.getContext('2d');
${feat.sticky || feat.callbar ? `var zo=document.getElementById('zo'),zoc=zo&&zo.getContext?zo.getContext('2d'):null;` : `var zo=null,zoc=null;`}
var W=0,H=0,DPR=1,items=[],hits=[],contentH=0,SY=0,focusIdx=-1,hoverIdx=-1,caretOn=true,formY=-1,firstInput=-1,FG=null,HDR=0,AL=null,SZ=0,LS=0,TR=0,BL=1,cars=[],CBAR=0,INCOL=0,HDRH=0,rafP=0,PD=null,CDRAG=null;
var STATS={draws:0,scrollDraws:0,mainItems:0,overlayItems:0};
var imgs={},vids={};
function font(s,b){return (b===1?'bold ':b>1?b+' ':'')+s+'px '+T.font}
function dprCap(d){return Math.min(3,Math.max(1,d||1))}
function setup(){DPR=dprCap(window.devicePixelRatio);W=document.documentElement.clientWidth;H=window.innerHeight||document.documentElement.clientHeight;cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);cv.style.width=W+'px';cv.style.height=H+'px';${feat.sticky || feat.callbar ? `if(zo&&zo.style){zo.width=cv.width;zo.height=cv.height;zo.style.width=W+'px';zo.style.height=H+'px'}` : ""}if(document.body.style&&T.bg&&T.bg.indexOf('gradient')<0)document.body.style.background=T.bg}
function colW(){return Math.min(W-48,T.cw)}
function colX(){return (W-colW())/2}
function xf(txt,tr){txt=String(txt);if(tr===1)return txt.toUpperCase();if(tr===2)return txt.toLowerCase();if(tr===3)return txt.replace(/\\b\\w/g,function(m){return m.toUpperCase()});return txt}
function wrap(txt,f,mw,ls){cx.font=f;cx.letterSpacing=(ls||0)+'px';var words=String(txt).split(/\\s+/).filter(Boolean);if(!words.length)return[''];var lines=[],cur=words[0];for(var i=1;i<words.length;i++){var t=cur+' '+words[i];if(cx.measureText(t).width<=mw){cur=t}else{lines.push(cur);cur=words[i]}}lines.push(cur);return lines}
function alignX(a,x,w,lw){return a==='center'?x+(w-lw)/2:a==='right'?x+w-lw:x}
function addText(txt,style,x,w,y,mb${E}){var s2=style.s;if(style.hd&&W<760)s2=Math.max(20,Math.round(s2*0.55));else if(SZ&&!style.hd)s2=SZ;var f=font(s2,style.b),lh=Math.round(s2*(style.lh||1.5)),ls=LS||style.ls||0,tr=TR||style.tr||0,lines=wrap(xf(txt,tr),f,w,ls),out=[];cx.font=f;cx.letterSpacing=ls+'px';for(var i=0;i<lines.length;i++){var lw=cx.measureText(lines[i]).width;out.push({s:lines[i],x:alignX(style.a,x,w,lw),y:y+i*lh})}items.push({k:'tx',lines:out,font:f,color:style.c,ls:ls${EV}});return y+lines.length*lh+mb}
${feat.accent ? `function addRichText(txt,ac,style,x,w,y,mb${E}){var s2=style.s;if(style.hd&&W<760)s2=Math.max(20,Math.round(s2*0.55));else if(SZ&&!style.hd)s2=SZ;var f=font(s2,style.b),lh=Math.round(s2*(style.lh||1.5)),ls=LS||style.ls||0,tr=TR||style.tr||0;var full=xf(txt,tr);var cols=[];for(var ci=0;ci<full.length;ci++)cols.push(style.c);var cur=0;for(var ai=0;ai<ac.length;ai++){var seg=xf(ac[ai].s,tr);var at=full.indexOf(seg,cur);if(at<0)continue;for(var cj=at;cj<at+seg.length;cj++)cols[cj]=ac[ai].c;cur=at+seg.length}var words=[];var re=/\\S+/g,m;while((m=re.exec(full))!==null)words.push({s:m[0],c:cols[m.index]});if(!words.length)words.push({s:'',c:style.c});cx.font=f;cx.letterSpacing=ls+'px';var spw=cx.measureText(' ').width;var lines=[],line=[],lw=0;for(var wi=0;wi<words.length;wi++){var ww=cx.measureText(words[wi].s).width;var add=(line.length?spw:0)+ww;if(line.length&&lw+add>w){lines.push(line);line=[];lw=0;add=ww}line.push({s:words[wi].s,c:words[wi].c,w:ww});lw+=add}if(line.length)lines.push(line);var out=[];for(var li=0;li<lines.length;li++){var L=lines[li],tot=0;for(var lj=0;lj<L.length;lj++)tot+=L[lj].w+(lj?spw:0);var rx=alignX(style.a,x,w,tot),runs=[];for(var lk=0;lk<L.length;lk++){if(lk)rx+=spw;runs.push({s:L[lk].s,x:rx,c:L[lk].c});rx+=L[lk].w}out.push({runs:runs,y:y+li*lh})}items.push({k:'txr',lines:out,font:f,ls:ls${EV}});return y+lines.length*lh+mb}
` : ""}function rr(x,y,w,h,r){r=Math.min(r,w/2,h/2);cx.beginPath();cx.moveTo(x+r,y);cx.arcTo(x+w,y,x+w,y+h,r);cx.arcTo(x+w,y+h,x,y+h,r);cx.arcTo(x,y+h,x,y,r);cx.arcTo(x,y,x+w,y,r);cx.closePath()}
${feat.grad ? `function bgFill(bg,x,y,w,h){if(bg&&bg.indexOf('linear-gradient(')===0){var inner=bg.slice(16,-1),parts=[],depth=0,cur='';for(var i=0;i<inner.length;i++){var ch=inner[i];if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&depth===0){parts.push(cur);cur=''}else cur+=ch}parts.push(cur);var ang=180,si=0;var m0=/(-?[0-9.]+)deg/.exec(parts[0]);if(m0){ang=parseFloat(m0[1]);si=1}else if(/to /.test(parts[0])){ang=parts[0].indexOf('right')>=0?90:parts[0].indexOf('left')>=0?270:parts[0].indexOf('top')>=0?0:180;si=1}var rad=(ang-90)*Math.PI/180,dx=Math.cos(rad),dy=Math.sin(rad),cxm=x+w/2,cym=y+h/2,L=Math.abs(w*dx)+Math.abs(h*dy);var g=cx.createLinearGradient(cxm-dx*L/2,cym-dy*L/2,cxm+dx*L/2,cym+dy*L/2);var stops=[];for(var j=si;j<parts.length;j++){var p=parts[j].trim(),pm=/^(rgba?\\([^)]+\\)|hsla?\\([^)]+\\)|#[0-9a-fA-F]+|[a-zA-Z]+)(\\s+(-?[0-9.]+)%)?$/.exec(p);if(pm)stops.push([pm[1],pm[3]!==undefined?parseFloat(pm[3])/100:null])}for(var k=0;k<stops.length;k++){var pos=stops[k][1];if(pos===null)pos=stops.length===1?0:k/(stops.length-1);g.addColorStop(Math.max(0,Math.min(1,pos)),stops[k][0])}cx.fillStyle=g}else{cx.fillStyle=bg||T.bg}}` : `function bgFill(bg,x,y,w,h){cx.fillStyle=bg||T.bg}`}
${feat.bd || feat.pill || feat.band ? `function bdParse(bd){var w=/([0-9.]+)px/.exec(bd||'');var c=/(rgba?\\([^)]+\\)|#[0-9a-fA-F]+|[a-zA-Z]+)\\s*$/.exec((bd||'').trim());return{w:w?parseFloat(w[1]):1,c:c?c[1]:'#999999'}}` : ""}
${feat.band ? `function fillBand(it){rr(it.x,it.y,it.w,it.h,it.r||0);if(it.sh){cx.shadowColor='rgba(0,0,0,'+(it.sh===1?'0.35':'0.18')+')';cx.shadowBlur=it.sh===1?34:18;cx.shadowOffsetY=it.sh===1?12:6}if(it.bg){bgFill(it.bg,it.x,it.y,it.w,it.h);cx.fill()}cx.shadowColor='transparent';cx.shadowBlur=0;cx.shadowOffsetY=0;if(it.bd){var b=bdParse(it.bd);cx.lineWidth=b.w;cx.strokeStyle=b.c;cx.stroke()}}` : ""}
${feat.img || feat.bgimg ? `function imgFor(src){if(!imgs[src]){var im=new Image();im.onload=function(){if(!im._kw&&im.naturalWidth){im._kw=im.naturalWidth;im._kh=im.naturalHeight;if(/\\.svg(\\?|#|$)/i.test(src)&&window.fetch&&URL.createObjectURL){fetch(src).then(function(r){return r.text()}).then(function(t){if(t.indexOf('<svg')<0)return;var t2=t.replace(/\swidth=(["'])[^"']*\\1/,' width="512"');if(/viewBox\s*=/.test(t)){t2=t2.replace(/\sheight=(["'])[^"']*\\1/,'')}else{t2=t2.replace(/\sheight=(["'])[^"']*\\1/,' height="'+Math.max(1,Math.round(512*(im._kh||im._kw)/im._kw))+'"')}if(!/\swidth=/.test(t2))t2=t2.replace('<svg','<svg width="512"');var u=URL.createObjectURL(new Blob([t2],{type:'image/svg+xml'}));var im2=new Image();im2.onload=function(){im2._kw=im._kw;im2._kh=im._kh;imgs[src]=im2;layout();draw()};im2.src=u}).catch(function(){})}}layout();draw()};im.src=src;imgs[src]=im}return imgs[src]}` : `function imgFor(src){if(!imgs[src]){var im=new Image();im.onload=function(){layout();draw()};im.src=src;imgs[src]=im}return imgs[src]}`}
function layout(){items=[];hits=[];cars=[];formY=-1;firstInput=-1;FG=null;HDR=0;AL=null;SZ=0;LS=0;TR=0;BL=1;CBAR=0;INCOL=0;
${feat.sidebar ? RT_LAYOUT_SB : RT_LAYOUT_PLAIN}
 if(CBAR)contentH+=84;
 hits.sort(function(a,b){return (a.n.fo||0)-(b.n.fo||0)});firstInput=-1;for(var fi=0;fi<hits.length;fi++){if(hits[fi].kind==='in'){firstInput=fi;break}}${edit ? "buildEdit();" : ""}
${feat.sticky ? ` HDRH=0;for(var hi3=0;hi3<items.length;hi3++){var it3=items[hi3];if(it3.st===1){var bb3=itBounds(it3);if(bb3[1]>HDRH)HDRH=bb3[1]}}` : ""}
 if(document.body.style&&document.body.style.setProperty)document.body.style.setProperty('--kh',contentH+'px');
${feat.data ? ` syncDataPanels();
` : ""} SY=window.scrollY||0}
${feat.sidebar ? `function laySidebar(n,x,w,y){
 var sy=y+14,sv=FG;FG=T.sbFg;
 for(var i=0;i<n.c.length;i++){var c=n.c[i];
  if(c.t==='h'){sy=addText(c.x,{s:T.h3.s,b:T.h3.w,c:T.sbFg,a:'left',lh:T.h3.lh,ls:T.h3.ls,tr:T.h3.tr,hd:1},x+20,w-40,sy+8,8${EVC})}
  else if(c.t==='a'){var lh=T.base+16;items.push({k:'slink',x:x,y:sy,w:w,h:lh,txt:c.x,act:c.act?1:0,font:font(T.base-1,c.act?1:0)${EVC}});hits.push({x:x,y:sy,w:w,h:lh,kind:'a',n:c});sy+=lh}
  else{sy=lay(c,x+20,w-40,sy)}
 }
 FG=sv;return sy+10}
function laySidebarRow(n,x,w,y){
 var mark=items.length;
 items.push({k:'sbbar',x:x,y:y,w:w,h:48,open:n.open?1:0,txt:'Chapters'});
 hits.push({x:x,y:y,w:w,h:48,kind:'sbmenu',n:n});
 var sy=y+48;
 if(n.open){var sv=FG;FG=T.sbFg;sy+=6;
  for(var i=0;i<n.c.length;i++){var c=n.c[i];
   if(c.t==='h'){sy=addText(c.x,{s:T.h3.s,b:T.h3.w,c:T.sbFg,a:'left',lh:T.h3.lh,ls:T.h3.ls,tr:T.h3.tr,hd:1},x+20,w-40,sy+8,8${EVC})}
   else if(c.t==='a'){var lh=T.base+18;items.push({k:'slink',x:x,y:sy,w:w,h:lh,txt:c.x,act:c.act?1:0,font:font(T.base-1,c.act?1:0)${EVC}});hits.push({x:x,y:sy,w:w,h:lh,kind:'a',n:c});sy+=lh}
   else{sy=lay(c,x+20,w-40,sy)}
  }
  FG=sv;sy+=8;
 }
 items.splice(mark,0,{k:'band',x:x,y:y,w:w,h:sy-y,bg:T.sbBg,r:6});
 return sy+10}
` : ""}
${feat.columns ? `${feat.columns ? `function eqBands(mark,maxY,topY){for(var i=mark;i<items.length;i++){var it=items[i];if((it.k==='band'||it.k==='bgimg')&&it.y<=topY+4&&it.y+it.h<maxY){it.h=maxY-it.y;break}}}
` : ""}${feat.columns ? `function layColumns(n,x,w,y,st){var svIC=INCOL;INCOL=1;var r=layColumnsIn(n,x,w,y,st);INCOL=svIC;return r}
function layColumnsIn(n,x,w,y,st){var gap=(st&&st.gap)||24,cnt=n.c.length;if(W>=760&&cnt>=2){var cw2=(w-gap*(cnt-1))/cnt,maxY=y,marks=[];for(var i=0;i<cnt;i++){marks.push(items.length);var cy=lay(n.c[i],x+i*(cw2+gap),cw2,y);if(cy>maxY)maxY=cy}for(var e2=0;e2<marks.length;e2++)eqBands(marks[e2],maxY,y);return maxY}var allFixed=cnt>=2;for(var f0=0;f0<cnt;f0++){if(!(n.c[f0].st&&n.c[f0].st.wpx))allFixed=0}if(allFixed){var fx=x,fy=y,rowB=y,rowFirst=-1,rowFirstW=0;for(var f1=0;f1<cnt;f1++){var fw=Math.min(n.c[f1].st.wpx,w);if(fx+fw>x+w&&fx>x){if(rowFirst>=0&&f1===rowFirst+1&&fw<=w*0.66&&rowFirstW<=w*0.66){var tot=rowFirstW+fw+gap,sc=(w-gap)/tot;var w1=Math.max(110,Math.floor(rowFirstW*sc)),w2=Math.max(110,w-gap-w1);var fb1=lay(n.c[rowFirst],x,w1,fy);var fb2=lay(n.c[f1],x+w1+gap,w2,fy);rowB=Math.max(fb1,fb2);fx=x+w;rowFirst=-1;continue}fx=x;fy=rowB+gap;rowFirst=-1}if(fx===x){rowFirst=f1;rowFirstW=fw;fx+=fw+gap;continue}var fb=lay(n.c[f1],fx,fw,fy);if(fb>rowB)rowB=fb;fx+=fw+gap;rowFirst=-1}if(rowFirst>=0){var fb3=lay(n.c[rowFirst],x,rowFirstW,fy);if(fb3>rowB)rowB=fb3}return rowB}var plain4=cnt===4;if(plain4){for(var p0=0;p0<cnt;p0++){var pst=n.c[p0].st;if(pst&&(pst.bg||pst.bd||pst.sh||pst.img))plain4=0}}if(plain4){var gw=(w-gap)/2,gy=y;for(var g1=0;g1<cnt;g1+=2){var gm1=items.length,gb1=lay(n.c[g1],x,gw,gy),gm2=items.length,gb2=g1+1<cnt?lay(n.c[g1+1],x+gw+gap,gw,gy):gy;var gmax=Math.max(gb1,gb2);eqBands(gm1,gmax,gy);eqBands(gm2,gmax,gy);gy=gmax}return gy}var sy=y;for(var j=0;j<cnt;j++)sy=lay(n.c[j],x,w,sy);return sy}
` : ""}
` : ""}${feat.carousel ? `function layCar(n,x,w,y){
 var len=n.slides.length;if(!len)return y;
 var pv=W<760?1:Math.min(n.pv||1,len),gap=(n.st&&n.st.gap)||18,sw=(w-gap*(pv-1))/pv;
 var ih=n.h||Math.round(sw*0.72),capH=88,cardH=ih+capH;
 var idx=((n.idx||0)%len+len)%len;n.idx=idx;
 var st=n.st||{},rad=st.rad!==undefined?st.rad:14;
 var carRec={n:n,x:x,y:y,w:w,h:cardH+56,m0:0,m1:0,off:0};cars.push(carRec);
 items.push({k:'clip',x:x,y:y,w:w,h:cardH});carRec.m0=items.length;
 for(var j=-1;j<=pv;j++){var s=n.slides[((idx+j)%len+len)%len],cx3=x+j*(sw+gap);
  items.push({k:'ccard',x:cx3,y:y,w:sw,h:cardH,bg:st.bg||'',r:rad,bd:st.bd||'',sh:st.sh||0});
  items.push({k:'img',x:cx3,y:y,w:sw,h:ih,im:imgFor(s.src),alt:s.alt,r:rad,fit:1,pos:1});
  var cap=s.cap||'',di=cap.indexOf(' \\u2014 '),nm=di>=0?cap.slice(0,di):cap,rest=di>=0?cap.slice(di+3):'';
  var cy2=y+ih+12;
  if(nm)cy2=addText(nm,{s:T.base+2,b:1,c:FG||T.fg,a:'left',lh:1.25},cx3+16,sw-32,cy2,2${edit ? ",s.e" : ""});
  if(rest)addText(rest,{s:T.base-2,b:0,c:FG||T.p.c,a:'left',lh:1.35},cx3+16,sw-32,cy2,0);
 }
 carRec.m1=items.length;items.push({k:'unclip'});
 var cyy=y+cardH+14;
 items.push({k:'cbtn',x:x,y:cyy,w:48,h:48,txt:'\\u2039'});hits.push({x:x,y:cyy,w:48,h:48,kind:'car',n:n,act:'prev'});
 var dx=x+(w-len*20)/2;
 for(var d=0;d<len;d++){items.push({k:'cdot',x:dx+d*20+4,y:cyy+18,w:12,h:12,on:d===idx?1:0});hits.push({x:dx+d*20,y:cyy+8,w:20,h:32,kind:'car',n:n,act:d})}
 items.push({k:'cbtn',x:x+w-48,y:cyy,w:48,h:48,txt:'\\u203a'});hits.push({x:x+w-48,y:cyy,w:48,h:48,kind:'car',n:n,act:'next'});
 return cyy+62}
function carGo(n,d){var len=n.slides.length;if(!len)return;n.idx=(((n.idx||0)+d)%len+len)%len;drawMain()}
function carPause(){for(var i=0;i<cars.length;i++){var c=cars[i];c.n.foc=(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].kind==='car'&&hits[focusIdx].n===c.n)?1:0}}
` : ""}${feat.chips ? `function isChip(c){return (c.t==='a'&&!c.full&&(c.bg||c.inl))||(c.t==='btn'&&c.inl&&!c.full)}
function chipW(c){cx.font=font(T.base,1);cx.letterSpacing='0px';var tw=cx.measureText(xf(c.x,TR)).width;if(c.t==='a'&&!c.bg)return tw+8;return c.wpx?c.wpx:tw+44}
function layFlow(run,x,w,y){var fx=x,fy=y,rowH=0;for(var i=0;i<run.length;i++){var c=run[i];var pw=Math.min(chipW(c),w),ph=c.t==='btn'?Math.max(48,T.base+30):Math.max(48,T.base+26);if(fx+pw>x+w&&fx>x){fx=x;fy+=rowH+10;rowH=0}if(c.t==='a'&&c.bg){items.push({k:'pill',x:fx,y:fy,w:pw,h:ph,txt:xf(c.x,TR),font:font(T.base,1),bg:c.bg,fg:c.fg||'#ffffff',r:c.rad!==undefined?c.rad:999,bd:c.bd||''${edit?",e:(c.e===undefined?-1:c.e)":""}});hits.push({x:fx,y:fy,w:pw,h:ph,kind:'a',n:c})}else if(c.t==='a'){items.push({k:'a',x:fx+4,y:fy+(ph-T.base)/2,w:pw-8,h:T.base+4,txt:c.x,font:font(T.base,c.act?1:0),color:FG||c.fg||T.link${edit?",e:(c.e===undefined?-1:c.e)":""}});hits.push({x:fx,y:fy,w:pw,h:ph,kind:'a',n:c})}else{items.push({k:'btn',x:fx,y:fy,w:pw,h:ph,txt:c.x,font:font(T.base,1),dark:c.dark?1:0,bg:c.bg||'',fg:c.fg||'',out:c.out?1:0,pill:c.pill?1:0${edit?",e:(c.e===undefined?-1:c.e)":""}});hits.push({x:fx,y:fy,w:pw,h:ph,kind:'btn',n:c})}if(ph>rowH)rowH=ph;fx+=pw+10}return fy+rowH+14}
` : ""}${feat.boxes ? `function layKids(n,x,w,y){var cy=y,prevB=y,prevTop=y,laidPrev=0;for(var i=0;i<n.c.length;i++){var c=n.c[i];
${feat.chips ? ` if(isChip(c)){var run=[c];while(i+1<n.c.length&&isChip(n.c[i+1])){i++;run.push(n.c[i])}if(run.length>=2){cy=layFlow(run,x,w,cy);prevB=cy;prevTop=cy;laidPrev=1;continue}cy=lay(c,x,w,cy);prevB=cy;prevTop=cy;laidPrev=1;continue}
` : ""}
 var mark=items.length,hmark=hits.length,top=cy;var nb=lay(c,x,w,cy);
 if(c.st&&c.st.mt<0&&laidPrev){var anchor=prevB-30;if(nb>anchor){var dy=anchor-nb;var newTop=top+c.st.mt+dy;if(newTop<prevTop+8)dy+=(prevTop+8-newTop);for(var si=mark;si<items.length;si++){items[si].y+=dy;if(items[si].lines){for(var sj=0;sj<items[si].lines.length;sj++)items[si].lines[sj].y+=dy}}for(var sh=hmark;sh<hits.length;sh++)hits[sh].y+=dy;nb+=dy}cy=Math.max(prevB,nb)}
 else{cy=nb}
 prevTop=top;prevB=cy;laidPrev=1;
}return cy}
` : ""}
${feat.menu ? `function layHeaderMobile(n,x,w,y){
 var imgOff=0,imgB=y,by=y,navC=null;
 for(var i=0;i<n.c.length;i++)if(n.c[i].t==='box'&&n.c[i].k==='nav')navC=n.c[i];
 for(var i2=0;i2<n.c.length;i2++){var c=n.c[i2];
  if(c.t==='img'&&!imgOff){var iw3=Math.min(c.w||46,80);imgB=lay(c,x,iw3,y)-14;imgOff=iw3+12;continue}
  if(c===navC)continue;
  if(c.t==='a'&&c.bg)continue;
  if(c.t==='h'){var avail=w-imgOff-58;cx.font=font(T.h3.s,T.h3.w);cx.letterSpacing=(T.h3.ls||0)+'px';var tw=cx.measureText(xf(c.x,T.h3.tr)).width;var s=T.h3.s;if(tw>avail&&tw>0)s=Math.max(13,Math.floor(s*avail/tw));by=c.ac?addRichText(c.x,c.ac,{s:s,b:T.h3.w,c:FG||T.hdrFg,a:'left',lh:1.15,ls:T.h3.ls,tr:T.h3.tr,hd:1},x+imgOff,avail,by,2${edit?",(c.e===undefined?-1:c.e)":""}):addText(c.x,{s:s,b:T.h3.w,c:FG||T.hdrFg,a:'left',lh:1.15,ls:T.h3.ls,tr:T.h3.tr},x+imgOff,avail,by,2${edit?",(c.e===undefined?-1:c.e)":""});continue}
  by=lay(c,x+imgOff,w-imgOff-58,by);
 }
 var bot=Math.max(by,imgB,y+48);
 items.push({k:'burger',x:x+w-46,y:y+2,w:46,h:46,open:n.open?1:0,fg:FG||T.hdrFg});
 hits.push({x:x+w-46,y:y+2,w:46,h:46,kind:'menu',n:n});
 if(!n.open)return bot;
 var py=bot+12,mark=items.length;
 var nlinks=navC?navC.c:[];
 for(var li=0;li<nlinks.length;li++){var lc=nlinks[li];
  if(lc.t==='a'&&lc.bg){var ph=Math.max(48,T.base+26);items.push({k:'pill',x:x+12,y:py,w:w-24,h:ph,txt:lc.x,font:font(T.base,1),bg:lc.bg,fg:lc.fg||'#ffffff',r:lc.rad!==undefined?lc.rad:999,bd:lc.bd||''${edit?",e:(lc.e===undefined?-1:lc.e)":""}});hits.push({x:x+12,y:py,w:w-24,h:ph,kind:'a',n:lc});py+=ph+10}
  else if(lc.t==='a'){cx.font=font(T.base,lc.act?1:0);cx.letterSpacing='0px';var ltw=cx.measureText(lc.x).width;if(lc.act)items.push({k:'navact',x:x+4,y:py,w:w-8,h:44});items.push({k:'a',x:x+14,y:py+13,w:ltw,h:T.base+4,txt:lc.x,font:font(T.base,lc.act?1:0),color:FG||lc.fg||T.hdrFg,nav:1${edit?",e:(lc.e===undefined?-1:lc.e)":""}});hits.push({x:x,y:py,w:w,h:44,kind:'a',n:lc});items.push({k:'div',x:x+12,y:py+44,w:w-24});py+=46}
  else py=lay(lc,x+12,w-24,py);
 }
 for(var pi=0;pi<n.c.length;pi++){var pc=n.c[pi];if(pc.t==='a'&&pc.bg){var ph2=Math.max(48,T.base+26);items.push({k:'pill',x:x+12,y:py,w:w-24,h:ph2,txt:pc.x,font:font(T.base,1),bg:pc.bg,fg:pc.fg||'#ffffff',r:pc.rad!==undefined?pc.rad:999,bd:pc.bd||''${edit?",e:(pc.e===undefined?-1:pc.e)":""}});hits.push({x:x+12,y:py,w:w-24,h:ph2,kind:'a',n:pc});py+=ph2+10}}
 items.splice(mark,0,{k:'band',x:x,y:bot+6,w:w,h:py-bot-4,bg:'rgba(255,255,255,0.05)',r:12,bd:'1px solid rgba(255,255,255,0.14)'});
 return py+4;
}
` : ""}${feat.callbar ? `function layCallbar(n,x,w,y){if(W>=760)return y;CBAR=1;var acts=[];for(var i=0;i<n.c.length;i++){var c=n.c[i];if(c.t==='a'||c.t==='btn')acts.push(c)}var bh=72,by=H-bh;items.push({k:'cbar',x:0,y:by,w:W,h:bh,st:2});var cnt=Math.max(1,acts.length),sw=(W-24-(cnt-1)*8)/cnt;for(var j=0;j<acts.length;j++){var a=acts[j],ax=12+j*(sw+8);if(a.t==='a'){items.push({k:'pill',x:ax,y:by+10,w:sw,h:52,txt:a.x,font:font(T.base,1),bg:a.bg||T.btnBg,fg:a.fg||'#ffffff',r:a.rad!==undefined?a.rad:14,bd:a.bd||'',st:2${edit?",e:(a.e===undefined?-1:a.e)":""}});hits.push({x:ax,y:by+10,w:sw,h:52,kind:'a',n:a,st:1})}else{items.push({k:'btn',x:ax,y:by+10,w:sw,h:52,txt:a.x,font:font(T.base,1),dark:a.dark?1:0,bg:a.bg||'',fg:a.fg||'',out:a.out?1:0,pill:1,st:2${edit?",e:(a.e===undefined?-1:a.e)":""}});hits.push({x:ax,y:by+10,w:sw,h:52,kind:'btn',n:a,st:1})}}return y}
` : ""}${feat.menu || feat.sidebar ? `function closeMenus(nodes){var closed=0;for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='box'){if(n.open){n.open=0;closed=1}if(closeMenus(n.c))closed=1}if(n.t==='form'&&closeMenus(n.c))closed=1}return closed}
` : ""}
function lay(n,x,w,y){
 if(n.t==='h'){var st=HDR&&n.l===1?T.h3:n.l===1?T.h1:n.l===2?T.h2:T.h3;${feat.accent ? `if(n.ac)return addRichText(n.x,n.ac,{s:st.s,b:st.w,c:FG||st.c,a:AL||st.a,lh:st.lh,ls:st.ls,tr:st.tr,hd:1},x,w,y+st.mt,st.mb${EVN});` : ""}return addText(n.x,{s:st.s,b:st.w,c:FG||st.c,a:AL||st.a,lh:st.lh,ls:st.ls,tr:st.tr,hd:1},x,w,y+st.mt,st.mb${EVN})}
 if(n.t==='p'){var ps=n.tx?T.tx:T.p;return addText(n.x,{s:ps.s,b:ps.w,c:FG||ps.c,a:AL||ps.a,lh:ps.lh,ls:ps.ls,tr:ps.tr},x,w,y+ps.mt,ps.mb${EVN})}
 if(n.t==='li'){var f=font(SZ||T.p.s,T.p.w),lh=Math.round((SZ||T.p.s)*1.35),lines=wrap(xf(n.x,TR||T.p.tr),f,w-20,LS||T.p.ls),out=[];for(var i=0;i<lines.length;i++)out.push({s:lines[i],x:x+20,y:y+i*lh});items.push({k:'tx',lines:[{s:'\\u2022',x:x,y:y}],font:f,color:FG||T.link,ls:0});items.push({k:'tx',lines:out,font:f,color:FG||T.p.c,ls:LS||T.p.ls${EVN}});return y+lines.length*lh+9}
${feat.code ? ` if(n.t==='code'){var cf=T.codeS+'px '+T.mono,clh=Math.round(T.codeS*1.6),cls=String(n.x).split('\\n');cx.font=cf;cx.letterSpacing='0px';var maxw=Math.max(40,w-36),wl=[];for(var ci2=0;ci2<cls.length;ci2++){var ln=cls[ci2];if(cx.measureText(ln).width<=maxw){wl.push(ln);continue}var rest=ln,first=1;while(rest.length){var take=rest.length;while(take>1&&cx.measureText(rest.slice(0,take)).width>maxw)take--;var cut=take;if(take<rest.length){var sp2=rest.lastIndexOf(' ',take);if(sp2>take*0.4)cut=sp2+1}wl.push((first?'':'  ')+rest.slice(0,cut).replace(/\\s+$/,''));rest=rest.slice(cut).replace(/^\\s+/,'');first=0}}var th=n.title?34:0;var ch=wl.length*clh+28+th;items.push({k:'code',x:x,y:y,w:w,h:ch,lines:wl,font:cf,lh:clh,title:n.title||'',hl:n.hl?1:0,th:th${EVN}});return y+ch+16}
` : ""}${feat.table ? ` if(n.t==='table'){var tr2=layTable(n,x,w,y);return tr2}
` : ""}${feat.carousel ? ` if(n.t==='car'){var cr2=layCar(n,x,w,y);return cr2}
` : ""}
 if(n.t==='a'){
${feat.pill ? `  if(n.bg){var pf=font(T.base,1);cx.font=pf;cx.letterSpacing='0px';var ptw=cx.measureText(xf(n.x,TR)).width,pw=n.full?w:(n.wpx?Math.min(n.wpx,w):ptw+44),ph=Math.max(48,T.base+26),px=alignX(AL||T.align,x,w,pw);items.push({k:'pill',x:px,y:y,w:pw,h:ph,txt:xf(n.x,TR),font:pf,bg:n.bg,fg:n.fg||'#ffffff',r:n.rad!==undefined?n.rad:999,bd:n.bd||''${EVN}});hits.push({x:px,y:y,w:pw,h:ph,kind:'a',n:n});return y+ph+14}
` : ""}
  var f2=font(T.p.s,n.act?1:0);cx.font=f2;cx.letterSpacing='0px';var tw=cx.measureText(n.x).width,ax=alignX(AL||T.p.a,x,w,tw);items.push({k:'a',x:ax,y:y,w:tw,h:T.p.s+4,txt:n.x,font:f2,color:FG||n.fg||T.link${EVN}});hits.push({x:ax,y:y,w:tw,h:T.p.s+4,kind:'a',n:n});return y+T.p.s+16}
 if(n.t==='btn'){var f3=font(T.base,1);cx.font=f3;cx.letterSpacing='0px';var bw=n.full?w:(n.wpx?Math.min(n.wpx,w):Math.max(140,cx.measureText(n.x).width+56)),bh=Math.max(48,T.base+30),bx=alignX(AL||T.align,x,w,bw);items.push({k:'btn',x:bx,y:y,w:bw,h:bh,txt:n.x,font:f3,dark:n.dark?1:0,bg:n.bg||'',fg:n.fg||'',out:n.out?1:0,pill:n.pill?1:0${EVN}});hits.push({x:bx,y:y,w:bw,h:bh,kind:'btn',n:n});return y+bh+18}
${feat.img ? ` if(n.t==='img'){var im=imgFor(n.src),iw,ih,nw0=im._kw||im.naturalWidth,nh0=im._kh||im.naturalHeight;if(n.fit){iw=n.w?Math.min(n.w,w):w;ih=n.h;if(W<760)ih=Math.min(ih,Math.round(iw*1.2))}else{if(n.w){iw=Math.min(n.w,w)}else if(nw0){iw=Math.min(nw0,w)}else{iw=Math.min(w,640)}if(n.h){ih=n.h*(iw/(n.w||iw))}else if(nw0){ih=iw*nh0/nw0}else{ih=Math.min(360,iw*0.5625)}}items.push({k:'img',x:alignX(AL||T.align,x,w,iw),y:y,w:iw,h:ih,im:im,alt:n.alt,r:n.r||0,fit:n.fit?1:0,pos:n.pos||0});return y+ih+14}` : ""}
${feat.vid ? ` if(n.t==='vid'){var vw=Math.min(w,800),vh=vw*0.5625;items.push({k:'vid',x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,n:n});hits.push({x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,kind:'vid',n:n});return y+vh+14}
` : ""}
 if(n.t==='in'){var iw2=Math.min(560,w);items.push({k:'tx',lines:[{s:n.name,x:x,y:y}],font:font(T.base-2,1),color:T.fg,ls:0});y+=T.base+2;items.push({k:'in',x:x,y:y,w:iw2,h:40,n:n});var hi=hits.length;hits.push({x:x,y:y,w:iw2,h:40,kind:'in',n:n});if(firstInput<0)firstInput=hi;return y+52}
 if(n.t==='form'){if(formY<0)formY=y;var fy=y;if(n.title)fy=addText(n.title,{s:T.h2.s,b:T.h2.w,c:T.h2.c,a:T.h2.a,lh:T.h2.lh,ls:T.h2.ls,tr:T.h2.tr,hd:1},x,w,fy+8,10);for(var i2=0;i2<n.c.length;i2++)fy=lay(n.c[i2],x,w,fy);if(n.done)fy=addText('Thank you! Your message has been received.',{s:T.p.s,b:1,c:'#137333',a:'left',lh:1.5},x,w,fy,12);return fy+10}
${feat.quote ? ` if(n.t==='quote'){var qf='italic '+font(T.p.s,0),qlh=Math.round(T.p.s*1.4),qlines=wrap(n.x,qf,w-20,0),qout=[];for(var qi=0;qi<qlines.length;qi++)qout.push({s:qlines[qi],x:x+16,y:y+qi*qlh});var qh=qlines.length*qlh;items.push({k:'bar',x:x,y:y,w:4,h:qh});items.push({k:'tx',lines:qout,font:qf,color:T.p.c,ls:0});var qy=y+qh+4;if(n.attr)qy=addText('\\u2014 '+n.attr,{s:T.base-2,b:0,c:T.p.c,a:'left',lh:1.5},x+16,w-16,qy,8);return qy+10}
` : ""}
${feat.data ? ` if(n.t==='data'){items.push({k:'data',x:x,y:y,w:w,h:n.h});return y+n.h+18}
` : ""} if(n.t==='spacer'){return y+n.h}
 if(n.t==='plugin'){var py=y;for(var pi=0;pi<n.ops.length;pi++)py=lay(n.ops[pi],x,w,py);for(var pj=0;pj<n.c.length;pj++)py=lay(n.c[pj],x,w,py);return py}
${feat.boxes ? ` if(n.t==='box'){
${feat.callbar ? `  if(n.k==='callbar'){return layCallbar(n,x,w,y)}
` : ""}
${feat.sidebar ? `  if(n.k==='sidebar'){return laySidebarRow(n,x,w,y)}
` : ""}
${feat.nav ? `  if(n.k==='nav'&&W<760&&!HDR){var cxp=x,cyp=y+4,rowH=38;for(var ni2=0;ni2<n.c.length;ni2++){var nc=n.c[ni2];if(nc.t==='a'){cx.font=font(T.base-1,nc.act?1:0);cx.letterSpacing='0px';var ctw=cx.measureText(nc.x).width+28;if(cxp+ctw>x+w&&cxp>x){cxp=x;cyp+=rowH+8}items.push({k:'chip',x:cxp,y:cyp,w:ctw,h:rowH,txt:nc.x,font:font(T.base-1,nc.act?1:0),act:nc.act?1:0,fg:FG||nc.fg||T.link,bg:nc.bg||''${edit?",e:(nc.e===undefined?-1:nc.e)":""}});hits.push({x:cxp,y:cyp,w:ctw,h:rowH,kind:'a',n:nc});cxp+=ctw+8}else{if(cxp>x){cxp=x;cyp+=rowH+8}cyp=lay(nc,x,w,cyp)}}return cyp+rowH+12}
` : ""}  if(n.k==='nav'){var f4=font(T.base,0);cx.font=f4;cx.letterSpacing='0px';var tot=0;for(var q=0;q<n.c.length;q++){var qc=n.c[q];if(qc.t==='a')tot+=cx.measureText(qc.x).width+(qc.bg?44+22:22)}var nx=HDR?x+Math.max(0,w-(tot-22)):x+Math.max(0,(w-(tot-22))/2),ny=y+6;for(var i3=0;i3<n.c.length;i3++){var c=n.c[i3];if(c.t==='a'){var tw2=cx.measureText(c.x).width;if(c.bg){var pw2=tw2+44,ph2=Math.max(44,T.base+22);if(nx+pw2>x+w&&nx>x){nx=x;ny+=ph2+8}items.push({k:'pill',x:nx,y:ny-4,w:pw2,h:ph2,txt:c.x,font:font(T.base,1),bg:c.bg,fg:c.fg||'#ffffff',r:c.rad!==undefined?c.rad:999,bd:c.bd||''${EVC}});hits.push({x:nx,y:ny-4,w:pw2,h:ph2,kind:'a',n:c});nx+=pw2+22}else{if(nx+tw2>x+w&&nx>x){nx=x;ny+=T.base+16}if(c.act&&HDR)items.push({k:'navact',x:nx-8,y:ny-5,w:tw2+16,h:T.base+14});items.push({k:'a',x:nx,y:ny,w:tw2,h:T.base+4,txt:c.x,font:f4,color:FG||c.fg||T.link,nav:1${EVC}});hits.push({x:nx,y:ny,w:tw2,h:T.base+4,kind:'a',n:c});nx+=tw2+22}}else{ny=lay(c,x,w,ny);nx=x}}return ny+T.base+22}
${feat.boxst ? `  var st=n.st||{};
  var y0=y+(st.mt||0);
  var bx=x,bw=w;
  if(st.wpx){bw=Math.min(st.wpx,w);bx=alignX(st.al||'left',x,w,bw)}
  var bleed=BL&&(n.k==='header'||n.k==='section'||n.k==='footer')&&(st.bg||st.img);
  var ccx=bx,ccw=bw;
  if(bleed){if(w>=W-60){ccx=24;ccw=W-48}else{ccx=colX();ccw=colW()}}
  var pt=st.pt,pr=st.pr,pb=st.pb,pl=st.pl;
  if(pt===undefined){if(n.k==='header'&&st.bg){pt=10;pb=16;pl=0;pr=0}else if(st.bg||st.img){var isBand=n.k==='section'||n.k==='footer';pt=INCOL?16:(isBand?24:20);pb=INCOL?16:(isBand?24:20);pl=20;pr=20}else{pt=0;pb=0;pl=0;pr=0}}
  var mark=items.length,hmark=hits.length;
  var svFG=FG,svAL=AL,svSZ=SZ,svLS=LS,svTR=TR,svBL=BL;
  if(st.fg)FG=st.fg;else if(n.k==='header'&&st.bg)FG=T.hdrFg;else if(n.k==='section'&&st.bg&&T.secFg)FG=T.secFg;
  if(st.al)AL=st.al;if(st.sz)SZ=st.sz;if(st.ls)LS=st.ls;if(st.tr)TR=st.tr;
  BL=n.k==='main'?BL:0;
  var by=y0+pt;
  if(n.k==='header'&&st.bg){
   HDR=1;
   var hx=ccx+pl,hw=ccw-pl-pr,hy=by,headY=-1,headW=0,imgOff=0,pillW=0,imgB=0;
${feat.menu ? `   if(W<760&&n.c.some(function(c){return c.t==='box'&&c.k==='nav'})){hy=layHeaderMobile(n,hx,hw,hy);imgB=0}else{
` : ""}
   cx.font=font(T.base,1);cx.letterSpacing='0px';
   for(var pwq=0;pwq<n.c.length;pwq++){var pqc=n.c[pwq];if(pqc.t==='a'&&pqc.bg)pillW+=cx.measureText(pqc.x).width+44+18}
   for(var hi2=0;hi2<n.c.length;hi2++){var hc=n.c[hi2];
    if(hc.t==='img'&&headY<0){var iw3=Math.min(hc.w||46,80);var iy3=lay(hc,hx,iw3,hy);imgOff=iw3+12;imgB=iy3-14}
    else if(hc.t==='box'&&hc.k==='nav'&&headY>=0){var navW=hw-imgOff-pillW;cx.font=font(T.base,0);cx.letterSpacing='0px';var nw=0;for(var ni=0;ni<hc.c.length;ni++){if(hc.c[ni].t==='a')nw+=cx.measureText(hc.c[ni].x).width+22}if(headW+nw+40<=navW){var nb=lay(hc,hx+imgOff,navW,headY+22);if(nb>hy)hy=nb}else{hy=lay(hc,hx,hw,hy)}}
    else if(hc.t==='a'&&hc.bg&&headY>=0){cx.font=font(T.base,1);cx.letterSpacing='0px';var pw3=cx.measureText(hc.x).width+44,ph3=T.base+22,px3=hx+hw-pw3,py3=headY+14;items.push({k:'pill',x:px3,y:py3,w:pw3,h:ph3,txt:hc.x,font:font(T.base,1),bg:hc.bg,fg:hc.fg||'#ffffff',r:hc.rad!==undefined?hc.rad:999,bd:hc.bd||''${edit ? ",e:(hc.e===undefined?-1:hc.e)" : ""}});hits.push({x:px3,y:py3,w:pw3,h:ph3,kind:'a',n:hc});if(py3+ph3>hy)hy=py3+ph3}
    else{var before=hy;hy=lay(hc,hx+imgOff,hw-imgOff,hy);if(hc.t==='h'){headY=before;cx.font=font(T.h3.s,T.h3.w);cx.letterSpacing=(T.h3.ls||0)+'px';headW=cx.measureText(xf(hc.x,T.h3.tr)).width}}
   }
${feat.menu ? `   }
` : ""}   HDR=0;by=Math.max(hy,imgB);
  }else if(n.k==='columns'){
${feat.columns ? `   by=layColumns(n,ccx+pl,ccw-pl-pr,by,st);
` : `   for(var ci=0;ci<n.c.length;ci++)by=lay(n.c[ci],ccx+pl,ccw-pl-pr,by);
`}  }else{
   if((n.k==='section'||n.k==='footer')&&!st.bg&&!st.img&&st.pt===undefined){items.push({k:'div',x:ccx+pl,y:by+14,w:ccw-pl-pr});by+=34}
${feat.boxes ? `   by=layKids(n,ccx+pl,ccw-pl-pr,by);` : `   for(var i4=0;i4<n.c.length;i4++)by=lay(n.c[i4],ccx+pl,ccw-pl-pr,by);`}
  }
  var bh=(by-y0)+pb;
  if(st.hpx){var ct=1e9,cb=-1e9;for(var ci3=mark;ci3<items.length;ci3++){var bb4=itBounds(items[ci3]);if(bb4[0]<ct)ct=bb4[0];if(bb4[1]>cb)cb=bb4[1]}for(var ch3=hmark;ch3<hits.length;ch3++){if(hits[ch3].y<ct)ct=hits[ch3].y;var hb=hits[ch3].y+hits[ch3].h;if(hb>cb)cb=hb}var span=cb>ct?cb-ct:0;if(bh>st.hpx&&span<=st.hpx){var dy=(st.hpx-span)/2-(ct-y0);if(dy>0){for(var ci4=mark;ci4<items.length;ci4++){items[ci4].y+=dy;if(items[ci4].lines){for(var cj3=0;cj3<items[ci4].lines.length;cj3++)items[ci4].lines[cj3].y+=dy}}for(var ch4=hmark;ch4<hits.length;ch4++)hits[ch4].y+=dy}bh=st.hpx}else if(st.hpx>bh)bh=st.hpx}
  FG=svFG;AL=svAL;SZ=svSZ;LS=svLS;TR=svTR;BL=svBL;
  if(st.bg||st.img){items.splice(mark,0,{k:st.img?'bgimg':'band',x:bleed?0:bx,y:y0,w:bleed?W:bw,h:bh,bg:st.bg||T.bg,r:bleed?0:(st.rad||0),bd:st.bd||'',sh:st.sh||0,src:st.img||'',ov:st.ov||''})}
  else if(st.bd||st.sh){items.splice(mark,0,{k:'band',x:bx,y:y0,w:bw,h:bh,bg:'',r:st.rad||0,bd:st.bd||'',sh:st.sh||0})}
${feat.sticky ? `  if(st.stk){for(var si2=mark;si2<items.length;si2++)items[si2].st=1;for(var sh2=hmark;sh2<hits.length;sh2++)hits[sh2].st=1}
` : ""}  return y0+bh+(st.mb||0)+(bleed?0:(INCOL?10:(st.bg||st.img?18:10)))}` : `  var by=y;if(n.k==='section'||n.k==='footer'){items.push({k:'div',x:x,y:by+14,w:w});by+=34}${feat.boxes ? `by=layKids(n,x,w,by);` : `for(var i4=0;i4<n.c.length;i4++)by=lay(n.c[i4],x,w,by);`}return by+10}`}
` : ""} return y}
${feat.table ? `function layTable(n,x,w,y){
 var rows=n.rows,cols=0;for(var r=0;r<rows.length;r++)cols=Math.max(cols,rows[r].length);
 if(!cols)return y;
 var fs=T.base-1,lh=Math.round(fs*1.4),pad=14;
 var nat=[];for(var c0=0;c0<cols;c0++)nat.push(60);
 for(var r2=0;r2<rows.length;r2++){cx.font=font(fs,r2===0?1:0);cx.letterSpacing='0px';for(var c1=0;c1<rows[r2].length;c1++){var mw2=cx.measureText(rows[r2][c1]).width+pad*2;if(mw2>nat[c1])nat[c1]=mw2}}
 var tot=0;for(var c2=0;c2<cols;c2++)tot+=nat[c2];
 var widths=[];for(var c3=0;c3<cols;c3++)widths.push(Math.max(50,Math.floor(nat[c3]/tot*w)));
 var ty=y+8;
 for(var r3=0;r3<rows.length;r3++){
  var cells=[],maxL=1,cx2=x;
  for(var c4=0;c4<cols;c4++){
   var txt=rows[r3][c4]||'',lines=wrap(txt,font(fs,r3===0?1:0),widths[c4]-pad*2,0);
   if(lines.length>maxL)maxL=lines.length;
   cells.push({lines:lines,x:cx2,w:widths[c4]${edit ? ",e:(n.er&&n.er[r3]?n.er[r3][c4]:-1)" : ""}});cx2+=widths[c4];
  }
  var rh=maxL*lh+20;
  items.push({k:'trow',x:x,y:ty,w:w,h:rh,head:r3===0?1:0,zebra:r3>0&&r3%2===0?1:0,cells:cells,font:font(fs,r3===0?1:0),lh:lh,pad:pad});
  ty+=rh;
 }
 return ty+16}` : ""}
${feat.data ? `var DPANELS=null;
function dataNodesOf(nodes,out){for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='data')out.push(n);if(n.t==='box'||n.t==='form')dataNodesOf(n.c,out);if(n.t==='plugin'){dataNodesOf(n.ops,out);dataNodesOf(n.c,out)}}return out}
function kdEl(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined&&text!==null)e.textContent=text;return e}
function buildDataPanels(){DPANELS=[];var nodes=dataNodesOf(S,[]);nodes.forEach(function(n){
 var sec=kdEl('section','kelik-data kelik-data-panel');
 sec.setAttribute('data-kelik-table',n.table);sec.setAttribute('data-kelik-view',n.view);
 if(n.view==='table')sec.setAttribute('data-kelik-editable',n.ed?'true':'false');else sec.setAttribute('data-kelik-submit',n.sub||'direct');
 sec.appendChild(kdEl('h2',null,n.title));
 sec.appendChild(kdEl('p','kd-note',n.note));
 if(n.view==='table'){
  var mount=kdEl('div','kd-mount');var tbl=kdEl('table','kd-table');var thead=kdEl('thead');var tr=kdEl('tr');
  n.labels.forEach(function(l){tr.appendChild(kdEl('th',null,l))});
  thead.appendChild(tr);tbl.appendChild(thead);tbl.appendChild(kdEl('tbody'));mount.appendChild(tbl);sec.appendChild(mount);
 }else{
  var form=kdEl('form','kd-form');
  n.fields.forEach(function(f,i){
   var wrap=kdEl('div','kd-field');wrap.appendChild(kdEl('label',null,n.labels[i]));
   var inp=kdEl('input');inp.type=f.ty==='EMAIL'?'email':f.ty==='TEL'?'tel':f.ty==='NUMBER'?'number':f.ty==='DATE'?'date':f.ty==='PASSWORD'?'password':'text';
   inp.name=f.n;inp.setAttribute('data-field',f.n);if(f.rq)inp.required=true;
   wrap.appendChild(inp);form.appendChild(wrap);
  });
  var btn=kdEl('button','kd-btn kd-primary',n.tail);btn.type='submit';form.appendChild(btn);sec.appendChild(form);
 }
 var st=kdEl('p','kd-status',n.view==='table'?n.tail:'');st.setAttribute('role','status');sec.appendChild(st);
 document.body.appendChild(sec);DPANELS.push(sec);
})}
function syncDataPanels(){if(!DPANELS)buildDataPanels();var rects=[];for(var i=0;i<items.length;i++)if(items[i].k==='data')rects.push(items[i]);for(var j=0;j<DPANELS.length;j++){var p=DPANELS[j],r=rects[j];if(!r){p.style.display='none';continue}p.style.display='';p.style.left=r.x+'px';p.style.top=r.y+'px';p.style.width=r.w+'px';p.style.height=r.h+'px'}}
` : ""}${feat.code ? `function lumOf(c){var m=/^#([0-9a-fA-F]{6})$/.exec(c||'');if(!m)return 1;var v=parseInt(m[1],16);return (0.299*(v>>16&255)+0.587*(v>>8&255)+0.114*(v&255))/255}
function drawCodeLine(ln,x,y){var dark=lumOf(T.codeBg)<0.45;var kc=dark?'#ff7b72':'#cf222e',sc=dark?'#a5d6ff':'#0a3069',cc=dark?'#8b949e':'#6e7781',nc=dark?'#79c0ff':'#0550ae';var KW={PAGE:1,HEAD:1,STYLE:1,BODY:1,SCRIPT:1,H1:1,H2:1,H3:1,P:1,TEXT:1,ITEM:1,CODE:1,CELL:1,HEADER:1,NAV:1,MAIN:1,SECTION:1,FOOTER:1,DIV:1,LIST:1,TABLE:1,SIDEBAR:1,ROW:1,COLUMNS:1,CAROUSEL:1,CALLBAR:1,IMAGE:1,LINK:1,BUTTON:1,INPUT:1,VIDEO:1,FORM:1,SLIDE:1,END:1,ACCENT:1,TITLE:1,HIGHLIGHT:1,TRUE:1,FALSE:1};function seg(t,c){if(!t)return;cx.fillStyle=c;cx.fillText(t,x,y);x+=cx.measureText(t).width}var i=0;while(i<ln.length){var ch=ln[i];if(ch==='/'&&ln[i+1]==='/'){seg(ln.slice(i),cc);break}if(ch==='"'){var j=i+1;while(j<ln.length){if(ln.charCodeAt(j)===92){j+=2;continue}if(ln[j]==='"'){j++;break}j++}seg(ln.slice(i,j),sc);i=j;continue}if(ch>='A'&&ch<='Z'){var k=i+1;while(k<ln.length&&((ln[k]>='A'&&ln[k]<='Z')||(ln[k]>='0'&&ln[k]<='9')))k++;var w=ln.slice(i,k);seg(w,KW[w]?kc:T.codeFg);i=k;continue}if(ch>='0'&&ch<='9'){var d=i+1;while(d<ln.length&&((ln[d]>='0'&&ln[d]<='9')||ln[d]==='.'))d++;seg(ln.slice(i,d),nc);i=d;continue}var p=i+1;while(p<ln.length){var pc=ln[p];if(pc==='"'||(pc>='A'&&pc<='Z')||(pc>='0'&&pc<='9')||(pc==='/'&&ln[p+1]==='/'))break;p++}seg(ln.slice(i,p),T.codeFg);i=p}}
` : ""}function itBounds(it){var ls=it.lines;if(ls&&ls.length&&(it.k==='tx'||it.k==='txr'))return[ls[0].y-4,ls[ls.length-1].y+28];var y0=it.y||0;return[y0,y0+(it.h||2)]}
function drawSet(stk){var drawn=0,vT=SY-240,vB=SY+H+240;for(var i=0;i<items.length;i++){var it=items[i];if((it.st||0)!==stk)continue;if(stk===0${feat.carousel ? `&&it.k!=='clip'&&it.k!=='unclip'` : ""}){var bb=itBounds(it);if(bb[1]<vT||bb[0]>vB)continue}drawn++;
${feat.carousel ? `  if(it.k==='clip'){cx.save();cx.beginPath();cx.rect(it.x,it.y,it.w,it.h);cx.clip()}
  else if(it.k==='unclip'){cx.restore()}
  else ` : "  "}if(it.k==='tx'){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';cx.fillStyle=it.color;for(var j=0;j<it.lines.length;j++)cx.fillText(it.lines[j].s,it.lines[j].x,it.lines[j].y)}
${feat.accent ? `  else if(it.k==='txr'){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';for(var j2=0;j2<it.lines.length;j2++){var runs=it.lines[j2].runs;for(var r2=0;r2<runs.length;r2++){cx.fillStyle=runs[r2].c;cx.fillText(runs[r2].s,runs[r2].x,it.lines[j2].y)}}}
` : ""}
  else if(it.k==='bar'){cx.fillStyle=T.link;cx.fillRect(it.x,it.y,it.w,it.h)}
${feat.menu ? `  else if(it.k==='burger'){rr(it.x,it.y,it.w,it.h,12);cx.lineWidth=1.5;cx.strokeStyle='rgba(127,127,127,0.55)';cx.stroke();cx.strokeStyle=it.fg;cx.lineWidth=2.4;cx.lineCap='round';cx.beginPath();if(it.open){cx.moveTo(it.x+15,it.y+15);cx.lineTo(it.x+31,it.y+31);cx.moveTo(it.x+31,it.y+15);cx.lineTo(it.x+15,it.y+31)}else{cx.moveTo(it.x+13,it.y+16);cx.lineTo(it.x+33,it.y+16);cx.moveTo(it.x+13,it.y+23);cx.lineTo(it.x+33,it.y+23);cx.moveTo(it.x+13,it.y+30);cx.lineTo(it.x+33,it.y+30)}cx.stroke()}
` : ""}${feat.chips || feat.nav ? `  else if(it.k==='chip'){rr(it.x,it.y,it.w,it.h,999);if(it.bg){bgFill(it.bg,it.x,it.y,it.w,it.h);cx.fill()}else if(it.act){cx.fillStyle=T.btnBg;cx.fill()}else{cx.fillStyle='rgba(127,127,127,0.14)';cx.fill()}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.bg?'#ffffff':it.act?'#ffffff':it.fg;var ctw2=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-ctw2)/2,it.y+(it.h-T.base+1)/2)}
` : ""}${feat.sidebar ? `  else if(it.k==='sbbar'){cx.font=font(T.base,1);cx.letterSpacing='0px';cx.fillStyle=T.sbFg;cx.fillText(it.txt,it.x+20,it.y+14);cx.strokeStyle=T.sbFg;cx.lineWidth=2.2;cx.lineCap='round';cx.beginPath();if(it.open){cx.moveTo(it.x+it.w-34,it.y+28);cx.lineTo(it.x+it.w-26,it.y+20);cx.lineTo(it.x+it.w-18,it.y+28)}else{cx.moveTo(it.x+it.w-34,it.y+20);cx.lineTo(it.x+it.w-26,it.y+28);cx.lineTo(it.x+it.w-18,it.y+20)}cx.stroke()}
` : ""}${feat.callbar ? `  else if(it.k==='cbar'){cx.fillStyle='rgba(4,12,32,0.96)';cx.fillRect(it.x,it.y,it.w,it.h);cx.fillStyle='rgba(255,255,255,0.14)';cx.fillRect(it.x,it.y,it.w,1)}
` : ""}
  else if(it.k==='div'){cx.globalAlpha=0.25;cx.fillStyle=T.link;cx.fillRect(it.x,it.y,it.w,1);cx.globalAlpha=1}
${feat.sidebar || feat.headerBand || feat.sectionBand ? `  else if(it.k==='band'){fillBand(it)}
` : ""}${feat.bgimg ? `  else if(it.k==='bgimg'){bgFill(it.bg,it.x,it.y,it.w,it.h);cx.fillRect(it.x,it.y,it.w,it.h);var bim=imgFor(it.src);if(bim.naturalWidth){var bs=Math.max(it.w/bim.naturalWidth,it.h/bim.naturalHeight),bsw=it.w/bs,bsh=it.h/bs;cx.drawImage(bim,(bim.naturalWidth-bsw)/2,(bim.naturalHeight-bsh)/2,bsw,bsh,it.x,it.y,it.w,it.h)}if(it.ov){cx.fillStyle=it.ov;cx.fillRect(it.x,it.y,it.w,it.h)}}
` : ""}${feat.sidebar ? `  else if(it.k==='sbbg'){cx.fillStyle=T.sbBg;cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='slink'){if(it.act){cx.fillStyle=T.btnBg;cx.fillRect(it.x,it.y,it.w,it.h)}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.act?'#ffffff':T.sbFg;cx.fillText(it.txt,it.x+20,it.y+(it.h-T.base)/2)}
` : ""}${feat.code ? `${feat.code ? `  else if(it.k==='code'){` : ""}rr(it.x,it.y,it.w,it.h,6);cx.fillStyle=T.codeBg;cx.fill();cx.lineWidth=1;cx.strokeStyle='#dddddd';cx.stroke();cx.fillStyle=T.link;cx.fillRect(it.x,it.y,5,it.h);cx.save();cx.beginPath();cx.rect(it.x,it.y,it.w,it.h);cx.clip();if(it.th){cx.fillStyle='rgba(127,127,127,0.14)';cx.fillRect(it.x,it.y,it.w,it.th);cx.fillStyle='rgba(127,127,127,0.35)';cx.fillRect(it.x,it.y+it.th-1,it.w,1);cx.beginPath();cx.arc(it.x+16,it.y+17,5,0,6.3);cx.fillStyle='#e8262f';cx.fill();cx.beginPath();cx.arc(it.x+32,it.y+17,5,0,6.3);cx.fillStyle='#f5a623';cx.fill();cx.beginPath();cx.arc(it.x+48,it.y+17,5,0,6.3);cx.fillStyle='#1faa55';cx.fill();cx.font=font(T.base-3,1);cx.letterSpacing='0px';cx.fillStyle=T.codeFg;cx.fillText(it.title,it.x+64,it.y+9)}cx.font=it.font;cx.letterSpacing='0px';for(var ci=0;ci<it.lines.length;ci++){var ly=it.y+14+(it.th||0)+ci*it.lh;if(it.hl){drawCodeLine(it.lines[ci],it.x+18,ly)}else{cx.fillStyle=T.codeFg;cx.fillText(it.lines[ci],it.x+18,ly)}}cx.restore()}
${feat.code ? "" : ""}
` : ""}
${feat.table ? `  else if(it.k==='trow'){if(it.head){cx.fillStyle=T.btnBg;cx.fillRect(it.x,it.y,it.w,it.h)}else if(it.zebra){cx.globalAlpha=0.06;cx.fillStyle=T.fg;cx.fillRect(it.x,it.y,it.w,it.h);cx.globalAlpha=1}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.head?'#ffffff':T.p.c;for(var tc=0;tc<it.cells.length;tc++){var cell=it.cells[tc];for(var tl=0;tl<cell.lines.length;tl++)cx.fillText(cell.lines[tl],cell.x+it.pad,it.y+10+tl*it.lh)}cx.globalAlpha=0.2;cx.fillStyle=T.fg;cx.fillRect(it.x,it.y+it.h-1,it.w,1);cx.globalAlpha=1}
` : ""}
${feat.headerBand ? `  else if(it.k==='navact'){rr(it.x,it.y,it.w,it.h,10);cx.globalAlpha=0.18;cx.fillStyle=T.btnBg;cx.fill();cx.globalAlpha=1}
` : ""}  else if(it.k==='a'){cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.color||T.link;cx.fillText(it.txt,it.x,it.y);if(!it.nav)cx.fillRect(it.x,it.y+it.h-2,it.w,1)}
${feat.pill ? `  else if(it.k==='pill'){rr(it.x,it.y,it.w,it.h,it.r);bgFill(it.bg,it.x,it.y,it.w,it.h);cx.fill();if(it.bd){var pb2=bdParse(it.bd);cx.lineWidth=pb2.w;cx.strokeStyle=pb2.c;cx.stroke()}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.fg;var ptw2=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-ptw2)/2,it.y+(it.h-T.base)/2)}
  else if(it.k==='btn'){rr(it.x,it.y,it.w,it.h,it.pill?it.h/2:T.btnR);if(it.out){cx.lineWidth=2;cx.strokeStyle=it.bg||T.btnBg;cx.stroke()}else{bgFill(it.bg||(it.dark?T.btnDark:T.btnBg),it.x,it.y,it.w,it.h);cx.fill()}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.fg||(it.out?(it.bg||T.btnBg):T.btnFg);var tw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-tw)/2,it.y+(it.h-T.base)/2)}
` : `  else if(it.k==='btn'){rr(it.x,it.y,it.w,it.h,T.btnR);cx.fillStyle=it.dark?T.btnDark:T.btnBg;cx.fill();cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=T.btnFg;var tw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-tw)/2,it.y+(it.h-T.base)/2)}
`}${feat.imgx ? `  else if(it.k==='img'){cx.save();if(it.r){rr(it.x,it.y,it.w,it.h,it.r);cx.clip()}if(it.im.naturalWidth){if(it.fit){var nw=it.im.naturalWidth,nh=it.im.naturalHeight,sc=Math.max(it.w/nw,it.h/nh),sw3=it.w/sc,sh3=it.h/sc,sx3=(nw-sw3)/2,sy3=it.pos===0?0:it.pos===2?nh-sh3:(nh-sh3)/2;cx.drawImage(it.im,sx3,sy3,sw3,sh3,it.x,it.y,it.w,it.h)}else{cx.drawImage(it.im,it.x,it.y,it.w,it.h)}}else{cx.fillStyle='#dddddd';cx.fillRect(it.x,it.y,it.w,it.h);cx.font=font(T.base-2,0);cx.letterSpacing='0px';cx.fillStyle='#555555';cx.fillText(it.alt,it.x+8,it.y+8)}cx.restore()}
` : `  else if(it.k==='img'){if(it.im.naturalWidth){cx.drawImage(it.im,it.x,it.y,it.w,it.h)}else{cx.fillStyle='#dddddd';cx.fillRect(it.x,it.y,it.w,it.h);cx.font=font(T.base-2,0);cx.letterSpacing='0px';cx.fillStyle='#555555';cx.fillText(it.alt,it.x+8,it.y+8)}}
`}
${feat.carousel ? `  else if(it.k==='ccard'){fillBand(it)}
  else if(it.k==='cbtn'){cx.beginPath();cx.arc(it.x+24,it.y+24,24,0,6.3);cx.fillStyle='rgba(127,127,127,0.15)';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(127,127,127,0.4)';cx.stroke();cx.font=font(22,0);cx.letterSpacing='0px';cx.fillStyle=T.fg;var ctw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(48-ctw)/2,it.y+12)}
  else if(it.k==='cdot'){cx.beginPath();cx.arc(it.x+6,it.y+6,it.on?7:6,0,6.3);cx.fillStyle=it.on?T.btnBg:'rgba(127,127,127,0.4)';cx.fill()}
` : ""}  ${feat.vid ? `  else if(it.k==='vid'){var v=vidFor(it.n.src);cx.fillStyle='#000000';cx.fillRect(it.x,it.y,it.w,it.h);if(v.readyState>=2){cx.drawImage(v,it.x,it.y,it.w,it.h)}
if(v.paused){cx.fillStyle='#ffffff';cx.beginPath();var px=it.x+it.w/2,py=it.y+it.h/2;cx.moveTo(px-14,py-18);cx.lineTo(px+18,py);cx.lineTo(px-14,py+18);cx.closePath();cx.fill();cx.font=font(T.base-2,0);cx.letterSpacing='0px';cx.fillText('Video',it.x+8,it.y+8)}}
` : ""}
  else if(it.k==='in'){var foc=focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].n===it.n;rr(it.x,it.y,it.w,it.h,6);cx.fillStyle=T.bg;cx.fill();cx.lineWidth=foc?2:1;cx.strokeStyle=it.n.inv?'#d93025':foc?'#1a73e8':'#999999';cx.stroke();cx.font=font(T.base,0);cx.letterSpacing='0px';var val=it.n.type==='PASSWORD'?String(it.n.v||'').replace(/./g,'\\u2022'):(it.n.v||'');cx.save();cx.beginPath();cx.rect(it.x+2,it.y+2,it.w-4,it.h-4);cx.clip();if(val){cx.fillStyle=T.fg;cx.fillText(val,it.x+10,it.y+11)}else if(it.n.ph){cx.fillStyle=T.p.c;cx.fillText(it.n.ph,it.x+10,it.y+11)}if(foc&&caretOn){cx.fillStyle=T.fg;var cw2=cx.measureText(val).width;cx.fillRect(it.x+11+cw2,it.y+10,1,20)}cx.restore()}
 }if(stk===0)STATS.mainItems=drawn;else STATS.overlayItems=drawn}
function drawFocus(h){cx.lineWidth=2;cx.strokeStyle='#111111';cx.strokeRect(h.x-6,h.y-6,h.w+12,h.h+12);cx.lineWidth=3;cx.strokeStyle='#ffffff';cx.strokeRect(h.x-4,h.y-4,h.w+8,h.h+8);cx.lineWidth=2;cx.strokeStyle='#0b57d0';cx.strokeRect(h.x-2,h.y-2,h.w+4,h.h+4)}
function drawMain(){STATS.draws++;SY=window.scrollY||0;cx.setTransform(1,0,0,1,0,0);bgFill(T.bg,0,0,cv.width,cv.height);cx.fillRect(0,0,cv.width,cv.height);cx.textBaseline='top';cx.fillStyle=T.btnBg;cx.fillRect(0,0,cv.width,4*DPR);
 cx.setTransform(DPR,0,0,DPR,0,-SY*DPR);drawSet(0);
 if(focusIdx>=0&&hits[focusIdx]&&!hits[focusIdx].st){cx.setTransform(DPR,0,0,DPR,0,-SY*DPR);drawFocus(hits[focusIdx])}${edit ? "cx.setTransform(DPR,0,0,DPR,0,-SY*DPR);drawEditFocus();" : ""}}
${feat.sticky || feat.callbar ? `function drawOverlay(){if(!zoc)return;zoc.setTransform(1,0,0,1,0,0);zoc.clearRect(0,0,zo.width,zo.height);zoc.textBaseline='top';var sv=cx;cx=zoc;
 if(HDRH>0){cx.setTransform(1,0,0,1,0,0);bgFill(T.bg,0,0,zo.width,HDRH*DPR);cx.fillRect(0,0,zo.width,HDRH*DPR)}
 cx.setTransform(DPR,0,0,DPR,0,0);drawSet(1);
${feat.callbar ? ` cx.setTransform(1,0,0,1,0,0);bgFill(T.bg,0,(H-72)*DPR,zo.width,72*DPR);cx.fillRect(0,(H-72)*DPR,zo.width,72*DPR);cx.setTransform(DPR,0,0,DPR,0,0);drawSet(2);
` : ""} if(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].st){cx.setTransform(DPR,0,0,DPR,0,0);drawFocus(hits[focusIdx])}cx=sv}` : `function drawOverlay(){}`}
function draw(){drawMain();drawOverlay()}
function scheduleDraw(){if(rafP)return;rafP=1;requestAnimationFrame(function(){rafP=0;STATS.scrollDraws++;drawMain()})}
function hitAt(px,py){for(var i=hits.length-1;i>=0;i--){var h=hits[i];if(h.st&&px>=h.x&&px<=h.x+h.w&&py>=h.y&&py<=h.y+h.h)return i}var y=py+window.scrollY;for(var j=hits.length-1;j>=0;j--){var h2=hits[j];if(!h2.st&&px>=h2.x&&px<=h2.x+h2.w&&y>=h2.y&&y<=h2.y+h2.h)return j}return -1}
function scrollToY(y){if(window.scrollTo)window.scrollTo(0,Math.max(0,y));SY=window.scrollY||0;drawMain()}
function ensureVisible(h){SY=window.scrollY||0;if(h.st){draw();return}var top=HDRH+8,bot=H-(CBAR?84:10);if(h.y<SY+top)scrollToY(h.y-top-2);else if(h.y+h.h>SY+bot)scrollToY(h.y+h.h-bot+2);else draw()}
function findForm(n){if(n.t==='form')return n;if(n.c){for(var i=0;i<n.c.length;i++){var f=findForm(n.c[i]);if(f)return f}}return null}
function submitForm(f){var ok=true;for(var i=0;i<f.c.length;i++){var c=f.c[i];if(c.t==='in'){c.inv=c.req&&!String(c.v||'').trim()?1:0;if(c.inv)ok=false}}if(ok){f.done=1;for(var j=0;j<f.c.length;j++){if(f.c[j].t==='in')f.c[j].v=''}layout()}draw()}
function activate(h){if(!h)return;var n=h.n;
 if(h.kind==='menu'||h.kind==='sbmenu'){n.open=n.open?0:1;layout();focusIdx=-1;for(var mi=0;mi<hits.length;mi++){if(hits[mi].kind===h.kind&&hits[mi].n===n){focusIdx=mi;break}}draw();return}
 if(h.kind==='a'){location.assign(n.href);return}
${feat.carousel ? ` if(h.kind==='car'){if(h.act==='prev')carGo(n,-1);else if(h.act==='next')carGo(n,1);else{n.idx=h.act;draw()}return}
` : ""} if(h.kind==='vid'){var v=vidFor(n.src);if(v.paused){v.play();(function loop(){draw();if(!v.paused)requestAnimationFrame(loop)})()}else{v.pause();draw()}return}
 if(h.kind==='btn'){if(n.sub){var f=findForm({c:S});if(f)submitForm(f);return}
  if(n.act==='OPEN_CONTACT'){var f2=findForm({c:S});if(f2&&formY>=0){scrollToY(formY-20);if(firstInput>=0){focusIdx=firstInput;ensureVisible(hits[focusIdx])}}else{location.assign('mailto:info@zee-developers.co.uk')}return}
  if(n.act==='SUBMIT_FORM'){var f3=findForm({c:S});if(f3)submitForm(f3)}}}
${edit ? `cv.addEventListener('click',function(e){if(PD&&(PD.moved||window.scrollY!==PD.sy))return;var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;var reg=eregAt(px,py);if(reg){openEditor(reg);return}var i=hitAt(px,py);focusIdx=i;syncEF();if(i>=0)activate(hits[i]);draw()});
cv.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;if(eregAt(px,py)){cv.style.cursor='text';return}var i=hitAt(px,py);if(i!==hoverIdx){hoverIdx=i;cv.style.cursor=i>=0?'pointer':'default'}});` : `cv.addEventListener('click',function(e){if(PD&&(PD.moved||window.scrollY!==PD.sy))return;var r=cv.getBoundingClientRect();var i=hitAt(e.clientX-r.left,e.clientY-r.top);focusIdx=i;if(i>=0)activate(hits[i]);draw()});
cv.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;var i=hitAt(px,py);if(i!==hoverIdx){hoverIdx=i;cv.style.cursor=i>=0?'pointer':'default'}${feat.carousel ? `for(var ci2=0;ci2<cars.length;ci2++){var cc=cars[ci2];cc.n.hov=(px>=cc.x&&px<=cc.x+cc.w&&py+window.scrollY>=cc.y&&py+window.scrollY<=cc.y+cc.h)?1:0}` : ""}});`}
${feat.carousel ? `function dirLock(dx,dy){var ax=Math.abs(dx),ay=Math.abs(dy);if(ax<8&&ay<8)return 0;return ax>ay?1:-1}
` : ""}window.addEventListener('scroll',scheduleDraw,{passive:true});
cv.addEventListener('pointerdown',function(e){PD={x:e.clientX,y:e.clientY,sy:window.scrollY,moved:0${feat.carousel ? `,lock:0,car:null` : ""}};${feat.carousel ? `var py2=e.clientY+window.scrollY;for(var ci4=0;ci4<cars.length;ci4++){var cc4=cars[ci4];if(e.clientX>=cc4.x&&e.clientX<=cc4.x+cc4.w&&py2>=cc4.y&&py2<=cc4.y+cc4.h){PD.car=cc4;break}}` : ""}});
cv.addEventListener('pointermove',function(e){if(!PD)return;var dx=e.clientX-PD.x,dy=e.clientY-PD.y;if(Math.abs(dx)>10||Math.abs(dy)>10)PD.moved=1;${feat.carousel ? `if(PD.car&&!PD.lock){PD.lock=dirLock(dx,dy);if(PD.lock===1){CDRAG=PD.car;try{cv.setPointerCapture(e.pointerId)}catch(_){}}}if(CDRAG){var noff=Math.max(-340,Math.min(340,dx)),dd=noff-CDRAG.off;if(dd){for(var di=CDRAG.m0;di<CDRAG.m1;di++)items[di].x+=dd;CDRAG.off=noff;drawMain()}}` : ""}});
${feat.carousel ? `function endPointer(cancelled){if(CDRAG){var rec=CDRAG,off=rec.off;CDRAG=null;if(off){for(var di2=rec.m0;di2<rec.m1;di2++)items[di2].x-=off;rec.off=0}if(!cancelled&&off<-40){carGo(rec.n,1);rec.n.pauseUntil=Date.now()+9000}else if(!cancelled&&off>40){carGo(rec.n,-1);rec.n.pauseUntil=Date.now()+9000}else drawMain()}}
cv.addEventListener('pointerup',function(){endPointer(false)});
cv.addEventListener('pointercancel',function(){if(PD)PD.moved=1;endPointer(true)});` : ""}
${edit ? `cv.addEventListener('keydown',function(e){
 if(editing>=0)return;
${feat.menu || feat.sidebar ? ` if(e.key==='Escape'){if(closeMenus(S)){layout();focusIdx=-1;draw()}return}
` : ""} if(e.key==='Tab'){e.preventDefault();if(!foc.length)return;if(e.shiftKey){if(efIdx<=0){efIdx=-1;focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}efIdx-=1}else{if(efIdx>=foc.length-1){efIdx=-1;focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}efIdx+=1}focusFoc();return}
 var h=focusIdx>=0?hits[focusIdx]:null;
 if(e.key==='Enter'){var fe=efIdx>=0?foc[efIdx]:null;if(fe&&fe.e>=0){openEditor(regById(fe.e));return}if(h&&h.kind==='in'){var f=findForm({c:S});if(f)submitForm(f)}else if(h){activate(h)}return}
 if(e.key===' '||e.key==='Spacebar'){e.preventDefault();var fe2=efIdx>=0?foc[efIdx]:null;if(fe2&&fe2.e>=0){openEditor(regById(fe2.e));return}if(h&&h.kind==='in'){h.n.v=String(h.n.v||'')+' ';h.n.inv=0;draw()}else if(h){activate(h)}else{scrollToY(window.scrollY+H*0.9)}return}
 if(h&&h.kind==='in'){if(e.key==='Backspace'){h.n.v=String(h.n.v||'').slice(0,-1);h.n.inv=0;e.preventDefault();draw()}else if(e.key.length===1){h.n.v=String(h.n.v||'')+e.key;h.n.inv=0;draw()}return}
 ${feat.carousel ? `if(h&&h.kind==='car'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();carGo(h.n,e.key==='ArrowRight'?1:-1);return}
 ` : ""}if(e.key==='PageDown'||e.key==='ArrowDown'){e.preventDefault();scrollToY(window.scrollY+H*0.9)}else if(e.key==='PageUp'||e.key==='ArrowUp'){e.preventDefault();scrollToY(window.scrollY-H*0.9)}});` : `cv.addEventListener('keydown',function(e){
${feat.menu || feat.sidebar ? ` if(e.key==='Escape'){if(closeMenus(S)){layout();focusIdx=-1;draw()}return}
` : ""} if(e.key==='Tab'){e.preventDefault();if(!hits.length)return;if(e.shiftKey){if(focusIdx<=0){focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}focusIdx-=1}else{if(focusIdx>=hits.length-1){focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}focusIdx+=1}${feat.carousel ? "carPause();" : ""}ensureVisible(hits[focusIdx]);return}
 var h=focusIdx>=0?hits[focusIdx]:null;
 if(e.key==='Enter'){if(h&&h.kind==='in'){var f=findForm({c:S});if(f)submitForm(f)}else if(h){activate(h)}return}
 if(e.key===' '||e.key==='Spacebar'){e.preventDefault();if(h&&h.kind==='in'){h.n.v=String(h.n.v||'')+' ';h.n.inv=0;draw()}else if(h){activate(h)}else{scrollToY(window.scrollY+H*0.9)}return}
 if(h&&h.kind==='in'){if(e.key==='Backspace'){h.n.v=String(h.n.v||'').slice(0,-1);h.n.inv=0;e.preventDefault();draw()}else if(e.key.length===1){h.n.v=String(h.n.v||'')+e.key;h.n.inv=0;draw()}return}
 ${feat.carousel ? `if(h&&h.kind==='car'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();carGo(h.n,e.key==='ArrowRight'?1:-1);return}
 ` : ""}if(e.key==='PageDown'||e.key==='ArrowDown'){e.preventDefault();scrollToY(window.scrollY+H*0.9)}else if(e.key==='PageUp'||e.key==='ArrowUp'){e.preventDefault();scrollToY(window.scrollY-H*0.9)}});`}
setInterval(function(){caretOn=!caretOn;if(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].kind==='in')drawMain()},530);
${feat.carousel ? `setInterval(function(){var ch=0;for(var i=0;i<cars.length;i++){var c=cars[i];if(!c.n.hov&&!c.n.foc&&!(c.n.pauseUntil&&Date.now()<c.n.pauseUntil)&&c.n.slides.length>1){c.n.idx=((c.n.idx||0)+1)%c.n.slides.length;ch=1}}if(ch)drawMain()},5000);
` : ""}window.addEventListener('resize',function(){setup();layout();draw()});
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
  "#kelik-reader{position:fixed;bottom:14px;right:14px;z-index:10;font:14px system-ui,sans-serif;padding:8px 14px;border:1px solid #888;border-radius:999px;background:#fff;color:#111;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,0.25)}" +
  "#kelik-reader:focus-visible{outline:3px solid #0b57d0;outline-offset:2px}" +
  "body.kelik-reader{overflow:auto}body.kelik-reader canvas,body.kelik-reader::after{display:none}" +
  "body.kelik-reader .kelik-mirror{position:static;width:auto;height:auto;overflow:visible;clip:auto;clip-path:none;white-space:normal;max-width:760px;margin:0 auto;padding:24px 20px 48px;font:16px/1.6 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#111;background:#fff}" +
  "body.kelik-reader .kelik-mirror h1{font-size:2em;line-height:1.2}body.kelik-reader .kelik-mirror h2{font-size:1.5em;line-height:1.25}body.kelik-reader .kelik-mirror h3{font-size:1.17em}" +
  "body.kelik-reader .kelik-mirror a{color:#0b57d0}body.kelik-reader .kelik-mirror nav a{margin-right:14px}body.kelik-reader .kelik-mirror aside a{display:block;padding:4px 0}body.kelik-reader .kelik-mirror img{max-width:100%;height:auto}" +
  "body.kelik-reader .kelik-mirror input{display:block;margin:4px 0 14px;padding:8px;font:inherit;width:100%;max-width:420px;box-sizing:border-box}" +
  "body.kelik-reader .kelik-mirror button{padding:8px 16px;font:inherit;cursor:pointer}" +
  "body.kelik-reader .kelik-mirror table{border-collapse:collapse}body.kelik-reader .kelik-mirror th,body.kelik-reader .kelik-mirror td{border:1px solid #ccc;padding:6px 10px;text-align:left}" +
  "body.kelik-reader .kelik-mirror pre{overflow:auto;background:#f4f4f4;padding:12px}";

const SHELL_CSS_BASE =
  "html,body{margin:0;padding:0;overflow-anchor:none}canvas{display:block;position:fixed;left:0;top:0}#z{touch-action:pan-y}#zo{pointer-events:none}body::after{content:'';display:block;height:var(--kh,0)}" +
  "@media(max-width:759px){#kelik-reader{padding:6px 11px}}" +
  ".kelik-mirror{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}" +
  READER_CSS;

/** Shell CSS; with a CALLBAR the Reader button floats above it on mobile (spec 3.1). */
function shellCss(callbar: boolean): string {
  return callbar
    ? SHELL_CSS_BASE + "@media(max-width:759px){#kelik-reader{bottom:88px}}"
    : SHELL_CSS_BASE;
}

const NOSCRIPT_CSS =
  "html,body{overflow:auto}#kelik-reader{display:none}.kelik-mirror{position:static;width:auto;height:auto;overflow:visible;clip:auto;clip-path:none;white-space:normal}";

// Reader-view toggle (canvas target only). Swaps the canvas for the
// same .kelik-mirror node rendered visibly — one content source, so
// reader text can never diverge from canvas text. #reader in the URL
// opens in Reader view; #focus=N pre-focuses focus region N (used by
// screenshots and keyboard testing).
const READER_JS = `
var rb=document.getElementById('kelik-reader');
var savedY=0;
function setReader(on){if(on)savedY=window.scrollY;document.body.classList.toggle('kelik-reader',on);rb.setAttribute('aria-pressed',on?'true':'false');rb.textContent=on?'Canvas view':'Reader view';if(!on){setup();layout();window.scrollTo(0,savedY);draw()}}
rb.addEventListener('click',function(){setReader(!document.body.classList.contains('kelik-reader'))});
if(location.hash.indexOf('reader')>=0)setReader(true);
var fm=/focus=([0-9]+)/.exec(location.hash);if(fm&&hits.length){focusIdx=Math.min(parseInt(fm[1],10),hits.length-1);ensureVisible(hits[focusIdx])}
window.__kelik={focusOrder:function(){return hits.map(function(h){return h.kind})},reader:function(){return document.body.classList.contains('kelik-reader')},stats:function(){return {draws:STATS.draws,scrollDraws:STATS.scrollDraws,mainItems:STATS.mainItems,overlayItems:STATS.overlayItems,contentH:contentH,hdrH:HDRH}}};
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
function collectNodes(nodes){for(var i=0;i<nodes.length;i++){var n=nodes[i];if((n.t==='h'||n.t==='p'||n.t==='li'||n.t==='code'||n.t==='a'||n.t==='btn')&&n.e!==undefined&&n.e>=0)enodes[n.e]={n:n};if(n.t==='table'&&n.er){for(var r=0;r<n.er.length;r++)for(var c=0;c<n.er[r].length;c++)if(n.er[r][c]>=0)enodes[n.er[r][c]]={n:n,r:r,c:c}}if(n.t==='car'){for(var s=0;s<n.slides.length;s++)if(n.slides[s].e!==undefined&&n.slides[s].e>=0)enodes[n.slides[s].e]={n:n,s:s}}if(n.c)collectNodes(n.c);if(n.ops)collectNodes(n.ops)}}
function buildFoc(nodes){for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='a'||n.t==='btn'){foc.push({e:(n.e===undefined?-1:n.e),hit:hitIndexOf(n)})}else if(n.t==='h'||n.t==='p'||n.t==='li'||n.t==='code'){if(n.e!==undefined&&n.e>=0)foc.push({e:n.e,hit:-1})}else if(n.t==='in'||n.t==='vid'){foc.push({e:-1,hit:hitIndexOf(n)})}else if(n.t==='car'){foc.push({e:-1,hit:hitIndexOf(n)});for(var s=0;s<n.slides.length;s++)if(n.slides[s].e!==undefined&&n.slides[s].e>=0)foc.push({e:n.slides[s].e,hit:-1})}else if(n.t==='table'){if(n.er)for(var r=0;r<n.er.length;r++)for(var c=0;c<n.er[r].length;c++)if(n.er[r][c]>=0)foc.push({e:n.er[r][c],hit:-1})}else if(n.t==='box'||n.t==='form'){buildFoc(n.c)}else if(n.t==='plugin'){buildFoc(n.ops);buildFoc(n.c)}}}
function fsOf(f){var m=/([0-9.]+)px/.exec(f||'');return m?parseFloat(m[1]):16}
function buildEdit(){ereg=[];foc=[];enodes={};collectNodes(S);for(var i=0;i<items.length;i++){var it=items[i];if(it.k==='tx'&&it.e>=0&&it.lines.length){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';var mn=1e9,mx=-1e9;for(var j=0;j<it.lines.length;j++){var ln=it.lines[j];if(ln.x<mn)mn=ln.x;var w2=ln.x+cx.measureText(ln.s).width;if(w2>mx)mx=w2}var lh=it.lines.length>1?it.lines[1].y-it.lines[0].y:fsOf(it.font)*1.5;ereg.push({e:it.e,x:mn-4,y:it.lines[0].y-2,w:mx-mn+8,h:lh*it.lines.length+4,font:it.font})}else if((it.k==='a'||it.k==='btn'||it.k==='slink'||it.k==='code'||it.k==='pill')&&it.e>=0){ereg.push({e:it.e,x:it.x,y:it.y,w:it.w,h:it.h,font:it.font})}else if(it.k==='trow'){for(var tc=0;tc<it.cells.length;tc++){var cell=it.cells[tc];if(cell.e>=0)ereg.push({e:cell.e,x:cell.x,y:it.y,w:cell.w,h:it.h,font:it.font})}}}buildFoc(S)}
function eregAt(px,py){var y=py+SY;for(var i=ereg.length-1;i>=0;i--){var r=ereg[i];if(px>=r.x&&px<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)return r}return null}
function drawEditFocus(){if(typeof efIdx==='undefined'||efIdx<0||!foc)return;var f=foc[efIdx];if(!f||f.hit>=0||f.e<0)return;var r=regById(f.e);if(!r)return;cx.lineWidth=2;cx.strokeStyle='#111111';cx.strokeRect(r.x-6,r.y-6,r.w+12,r.h+12);cx.lineWidth=3;cx.strokeStyle='#ffffff';cx.strokeRect(r.x-4,r.y-4,r.w+8,r.h+8);cx.lineWidth=2;cx.strokeStyle='#0b57d0';cx.strokeRect(r.x-2,r.y-2,r.w+4,r.h+4)}
function ensureReg(r){if(r.y<SY)scrollToY(r.y-10);else if(r.y+r.h>SY+H)scrollToY(r.y+r.h-H+10);else draw()}
function focusFoc(){var f=foc[efIdx];if(!f)return;focusIdx=f.hit;if(f.hit>=0&&hits[f.hit])ensureVisible(hits[f.hit]);else{var r=regById(f.e);if(r)ensureReg(r);else draw()}}
function syncEF(){efIdx=-1;for(var i=0;i<foc.length;i++)if(focusIdx>=0&&foc[i].hit===focusIdx){efIdx=i;break}}
function nodeText(e){var en=enodes[e];if(!en)return '';return en.n.t==='table'?en.n.rows[en.r][en.c]:en.n.t==='car'?en.n.slides[en.s].cap:en.n.x}
function setNodeText(e,txt){var en=enodes[e];if(!en)return;if(en.n.t==='table')en.n.rows[en.r][en.c]=txt;else if(en.n.t==='car')en.n.slides[en.s].cap=txt;else en.n.x=txt}
function setDirty(){var el=document.getElementById('kelik-edit-state');if(el)el.textContent=esrc!==ED.src?'\\u25cf Unsaved changes':'No changes'}
function openEditor(reg){if(!reg)return;if(editing>=0)commitEditor();ensureReg(reg);reg=regById(reg.e)||reg;if(!eta){eta=document.createElement('textarea');eta.id='kelik-editor';eta.setAttribute('aria-label','Edit text');document.body.appendChild(eta);eta.addEventListener('keydown',function(ev){if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();commitEditor()}else if(ev.key==='Escape'){ev.preventDefault();cancelEditor()}else if(ev.key==='Tab'){ev.preventDefault();commitEditor();if(efIdx<foc.length-1){efIdx+=1;focusFoc()}}});eta.addEventListener('blur',function(){if(editing>=0)commitEditor()})}editing=reg.e;efIdx=-1;for(var i=0;i<foc.length;i++)if(foc[i].e===reg.e){efIdx=i;break}var cr=cv.getBoundingClientRect();eta.value=nodeText(reg.e);var ew=Math.max(240,Math.min(reg.w+32,W-reg.x-12));var ex=reg.x;if(ex+ew>W-8)ex=Math.max(8,W-ew-8);eta.style.display='block';eta.style.left=(cr.left+ex)+'px';eta.style.top=(cr.top+reg.y-SY)+'px';eta.style.width=ew+'px';eta.style.height=Math.max(40,reg.h+22)+'px';eta.style.font=reg.font;eta.style.lineHeight='1.3';eta.focus();eta.setSelectionRange(eta.value.length,eta.value.length)}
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
      case "car":
        entries.push({ kind: "button", label: "Previous slide" });
        node.slides.forEach((_slide, i) => {
          entries.push({ kind: "button", label: `Slide ${i + 1}` });
        });
        entries.push({ kind: "button", label: "Next slide" });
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
      case "car":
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
  const sc = buildStyleCtx(ast);
  const dc = dataSchemaByName(ast.page ? extractDataSchema(ast.page) : []);
  const scene = (ast.page?.body?.children ?? []).map((c) =>
    sceneNode(c, false, registry, ec, sc, dc),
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
      case "a":
      case "btn":
        tokens.push(node.x);
        return;
      case "code":
        if (node.title) tokens.push(node.title);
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
      case "car":
        for (const slide of node.slides) {
          tokens.push(slide.alt);
          if (slide.cap) tokens.push(slide.cap);
        }
        return;
      case "quote":
        tokens.push(node.x);
        if (node.attr) tokens.push(node.attr);
        return;
      case "form":
        if (node.title) tokens.push(node.title);
        for (const child of node.c) walk(child);
        return;
      case "data":
        tokens.push(node.title, node.note, ...node.labels, node.tail);
        return;
      case "box":
        if (node.st?.img) tokens.push(node.st.bgalt ?? "");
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
      case "data":
        flags.heading = true;
        if (node.view === "form") flags.button = true;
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
      case "car":
        for (const slide of node.slides) urls.push(slide.src);
        return;
      case "box":
        if (node.st?.img) urls.push(node.st.img);
        for (const child of node.c) walk(child);
        return;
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
  const feat0 = runtimeFeatures(scene, theme);
  // Kelik Data panels (spec 3.3): DOM overlays styled with the page
  // theme so they read as part of the canvas page; hidden in
  // Reader view, where the mirror carries the same static text.
  const dataCss = feat0.data
    ? DATA_CSS +
      `.kelik-data-panel{position:absolute;z-index:1;overflow:auto;box-sizing:border-box;margin:0;color:${theme.fg};background:${theme.bg}}` +
      `#zo{z-index:2}body.kelik-reader .kelik-data-panel{display:none}.kd-signin{color:${theme.fg}}`
    : "";
  html += `<style>${options.edit ? shellCss(feat0.callbar) + EDIT_CSS + dataCss : shellCss(feat0.callbar) + dataCss}</style>`;
  html += `<noscript><style>${options.edit ? NOSCRIPT_CSS + "#kelik-editbar{display:none}" : NOSCRIPT_CSS}</style></noscript>`;
  html += "</head><body>";
  html += READER_BUTTON;
  if (options.edit) html += EDIT_TOOLBAR;
  html += `<canvas id="z" role="application" aria-label="${escapeAttr(summary)}" aria-describedby="kelik-text" tabindex="0"></canvas>`;
  if (feat0.sticky || feat0.callbar) {
    html += `<canvas id="zo" aria-hidden="true"></canvas>`;
  }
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
  // Kelik Data (spec 3.3): schema config + the fixed data runtime.
  // The canvas runtime above has already built the DOM panels the
  // data runtime mounts into.
  const dataConfig = page ? dataConfigFromAst(page) : null;
  if (dataConfig) {
    html += dataConfigScript(dataConfig);
    html += `<script>${buildDataRuntime()}</script>`;
  }
  html += "</body></html>";
  const parts: Record<string, number> = {
    runtime: byteLen(runtime),
    scene: byteLen(sceneJson),
    theme: byteLen(themeJson),
    mirror: byteLen(mirrorDiv),
    reader: byteLen(READER_JS) + byteLen(READER_CSS) + byteLen(READER_BUTTON),
  };
  if (dataConfig) {
    parts.data =
      byteLen(dataConfigScript(dataConfig)) +
      byteLen(`<script>${buildDataRuntime()}</script>`) +
      byteLen(dataCss);
  }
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
        data:
          ast.page && ast.page.data.length > 0
            ? proofDataClaim(extractDataSchema(ast.page))
            : undefined,
      };
    },
  });
  return { ...assembled, spans };
}

export function generateCanvas(ast: ProgramNode, registry?: PluginRegistry): string {
  return generateCanvasFull(ast, registry).doc;
}
