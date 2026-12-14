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
  BindNode,
  BodyNode,
  ClassDefNode,
  ContainerNode,
  ProgramNode,
  Prop,
  PropBlockNode,
} from "../ast.js";
import {
  DATA_STRINGS,
  dataFormButton,
  dataSchemaByName,
  dataViewEditable,
  dataViewLabels,
  dataViewNote,
  dataViewTitle,
  effectiveSubmitMode,
  extractActions,
  extractApis,
  extractDataSchema,
  extractFunctions,
  extractPayments,
  extractSchedules,
  extractTriggers,
  joinHeaderLabel,
  labelFor,
  callLabel,
  payLabel,
  proofDataClaim,
  rowCallLabel,
  type DataTableSchema,
  type PaymentSchema,
} from "../data/schema.js";
import { DATA_CSS, buildDataRuntime, dataConfigFromAst, dataConfigScript } from "../data/runtime.js";
import {
  proofLiveClaim,
  substituteTemplate,
  type LiveBinding,
  type LiveFieldSpec,
  type LiveProjectConfig,
  type LiveRow,
} from "../live/model.js";
import { buildSupabaseRuntime } from "../data/supabase/runtime.js";
import { buildSqlRuntime } from "../data/sql/runtime.js";
import { HONEYPOT_FIELD, formConfig, proofFormsClaim } from "../forms.js";
import { SHOP_CSS, SHOP_RUNTIME_JS, renderShopHtml, shopConfigFromNode, shopVisibleTokens } from "../shop.js";
import { rewriteCleanUrls } from "../urls.js";
import { liveApiScript } from "../live/api-runtime.js";
import { analyticsId, analyticsScript, articleJsonLd, articleTags, businessJsonLd, canonicalTags, proofIntegrationsClaim } from "../integrations.js";
import { footerExtrasHtml, headExtrasTags } from "../head-extras.js";
import { globalCssStyleTag } from "../global-css.js";
import { escapeAttr, escapeHtml, fontDefsFromAst, pluginCommand, pluginHelpers, proofAssetsClaim } from "./html.js";
import { queryBindings } from "./query.js";
import { customFallbackLabel, customHeightPx, customTitle, proofCustomClaim } from "../custom.js";
import { agentTaskFromProps, agentVisibleLabel } from "../agent-task.js";
import type { CanvasOp, PluginRegistry } from "../plugins.js";
import {
  REVEAL_KINDS,
  autoWidgetId,
  clickActionAttr,
  counterDecimals,
  counterFinalText,
  countdownFallbackDate,
  fieldSlug,
  interactionInventory,
  isValidId,
  parseClickAction,
  parseCountdownTarget,
  parseShowIf,
  proofInteractionsClaim,
  type InteractionInventory,
} from "../interactions/model.js";
import { fontFaceCss, fontPreloads, googleFontsUrl } from "../assets/fonts.js";
import {
  displayAttrValue,
  parseDisplayCondition,
  popupAttrValue,
} from "../display/model.js";
import {
  EFFECT_HOST_TAGS,
  PARTICLE_SPEEDS,
  containerEffects,
  effectsInventory,
  proofEffectsClaim,
  revealTargets,
} from "../effects/model.js";
import type { AssetManifest } from "../assets/manifest.js";
import {
  BADGE_URL,
  assembleWithProof,
  byteLen,
  contrastPairsCanvas,
  extractResourceUrls,
  extractTokens,
  pageBadge,
  pageBudgetBytes,
  pageBudgetRelaxed,
  pageRequestBudget,
  tapTargetsCanvas,
  type SceneLike,
  proofCommentTag,
  proofMetaTag,
  type AssembledDocument,
  type ContrastFlags,
} from "../proof.js";
import { safeUrl } from "../safety.js";
import { UTILITY_CLASS_NAMES, withUtilityClasses } from "../utility-classes.js";
import { EDIT_JS_HELPERS, makeEditSpan, redactEmbeddedSecrets, type EditSpan } from "../edit.js";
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
  // Spec 3.4: layered backgrounds (radial + linear, as CSS allows).
  // Same tight character set, balanced parentheses, gradient-led.
  if (/^(linear|radial)-gradient\(/.test(v) && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(v)) {
    let depth = 0;
    let balanced = true;
    for (const ch of v) {
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      if (depth < 0) balanced = false;
    }
    if (balanced && depth === 0) return v;
  }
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

/** Letter-spacing split: px value, or em factor (spec 3.4 — em scales with the font size, like CSS). */
function parseSpacingParts(value: string | undefined): { px: number; em: number } {
  if (!value) return { px: 0, em: 0 };
  const v = value.trim().toLowerCase();
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return { px: 0, em: 0 };
  if (v.endsWith("rem")) return { px: n * 16, em: 0 };
  if (v.endsWith("em")) return { px: 0, em: n };
  return { px: n, em: 0 };
}

/** Fluid size clamp(minpx,vw,maxpx) → [min, vw, max] (spec 3.4). */
function parseClamp(value: string | undefined): [number, number, number] | undefined {
  if (!value) return undefined;
  const m = /^clamp\(\s*([0-9.]+)px\s*,\s*([0-9.]+)vw\s*,\s*([0-9.]+)px\s*\)$/i.exec(value.trim());
  if (!m) return undefined;
  return [parseFloat(m[1]!), parseFloat(m[2]!), parseFloat(m[3]!)];
}

/** Explicit shadow "x y blur colour" (spec 3.4) → runtime string, or undefined. */
function parseShadowExplicit(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const v = value.trim();
  if (
    /^-?[0-9.]+(px)?\s+-?[0-9.]+(px)?\s+[0-9.]+(px)?(\s+-?[0-9.]+(px)?)?\s+(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s/]+\)|hsla?\([0-9.,%\s/]+\)|[a-zA-Z]+)$/.test(v)
  ) {
    return v;
  }
  return undefined;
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
  /** Width as a percentage of the parent (WIDTH "50%" / col-N). */
  wpc?: number;
  hpx?: number;
  /** Spec 3.4: width in ch units (zero-glyph widths of the box font). */
  wch?: number;
  /** Spec 3.4: shrink-to-fit width. */
  wfit?: number;
  /** Spec 3.4: line-height multiplier override for descendant text. */
  lh?: number;
  /** Spec 3.4: letter-spacing em factor for descendant text. */
  lse?: number;
  /** Spec 3.4: font family override for descendant text. */
  f?: string;
  /** Spec 3.4: font weight override for descendant text. */
  wt?: number;
  /** Spec 3.4: outline-only text stroke ("2px #0b4fc0") for descendants. */
  tstk?: string;
  /** Spec 3.4: explicit box shadow string (overrides the sh preset). */
  shx?: string;
  /** Spec 3.4 COLUMNS: "1.05fr,0.95fr" / "700px,412px" / "auto,auto". */
  ratios?: string;
  /** Spec 3.4 COLUMNS vertical alignment: "center" | "bottom". */
  va?: string;
  /** Spec 3.4 COLUMNS justify: "space-between". */
  jus?: string;
  /** Spec 3.4: overlay anchored to the previous sibling's bottom edge. */
  anch?: string;
  anchOff?: number;
  anchIn?: number;
  /** Spec 3.4: radial glow colour clipped to the card's top-right. */
  glow?: string;
  /** Spec 3.4: single-side borders (CSS strings). */
  bdl?: string;
  bdr?: string;
  bdt?: string;
  bdb?: string;
  /** Spec 3.4: backdrop blur radius (px) for translucent bands. */
  blur?: number;
  /** Spec 3.4: inline wrapping flow for children. */
  wrap?: number;
  /** Spec 3.4 LIST marker: "check" | "traffic". */
  marker?: string;
  /** Spec 3.4 CAROUSEL props carried on the box style. */
  sw?: number;
  asp?: string;
  aspM?: string;
  aspS?: string;
  posx?: number;
  posy?: number;
  nowrap?: number;
  dotC?: string;
  dotA?: string;
  btnBg?: string;
  btnBd?: string;
  padT?: number;
  /** Spec 3.4 class variants: state + breakpoint partial styles. */
  hov?: BoxStyle;
  act?: BoxStyle;
  foc?: BoxStyle;
  mob?: BoxStyle;
  tab?: BoxStyle;
  /** Spec 3.4: vertical lift (px) while this style applies. */
  lift?: number;
  /** Spec 3.4 coverage props. */
  ml?: number;
  mr?: number;
  it?: number;
  nwr?: number;
  ell?: number;
  ovf?: number;
  minh?: number;
  dis?: number;
  hide?: string;
  padS?: [number, number, number, number];
  szS?: number;
  wS?: number;
  bgsz?: string;
  bgpx?: number;
  bgpy?: number;
  focC?: string;
  focA?: number;
  r4?: [number, number, number, number];
  /** Spec 3.4 structured-caption colours. */
  resC?: string;
  metaC?: string;
  tagBg?: string;
  tagBd?: string;
  tagC?: string;
  /** Spec 3.6 responsive background variants: [src, width] pairs. */
  vars?: [string, number][];
  nw?: number;
  nh?: number;
  /** Spec 3.11 FitLab pack. */
  vidbg?: string;
  vidposter?: string;
  mega?: 1;
  split?: 1;
  hovR?: 1;
  ovl?: 1;
  feat?: 1;
  peek?: 1;
  /** FULLBLEED "true" section: spans the viewport width. */
  fb?: 1;
  /** CAROUSEL CONTROLS: "overlay" (arrows/dots over the slides). */
  ctl?: string;
}

export interface SlideScene {
  src: string;
  alt: string;
  cap: string;
  e?: number;
  /** Spec 3.4 structured caption lines. */
  nm?: string;
  rs?: string;
  dt?: string;
  tg?: string;
  /** Spec 3.6 responsive variants: [src, width] pairs + intrinsic size. */
  vars?: [string, number][];
  nw?: number;
  nh?: number;
}

/** Class state variant for interactive elements (spec 3.4). */
export interface StateStyle {
  bg?: string;
  fg?: string;
  bd?: string;
  shx?: string;
  lift?: number;
  /** WIDTH "full" in a breakpoint variant (spec 3.4): stretch to column width. */
  full?: number;
}

/** Accent segment: colour, optional weight code and link target (spec 3.4). */
export interface AcSeg {
  s: string;
  c: string;
  w?: number;
  href?: string;
}

/** Spec 3.6 interaction fields carried by scene nodes. */
export interface IxFields {
  /** Author element id (ONCLICK target / anchor target). */
  id?: string;
  /** Focus-order index (spec 3.11: boxes/forms can be controllers). */
  fo?: number;
  /** Starts hidden until a SHOW/TOGGLE controller opens it. */
  hid?: 1;
  /** Scroll-reveal animation name (fade|slide|zoom). */
  rev?: string;
  /** Spec 3.11 EFFECT REVEAL stagger offset in px (scroll-based stagger). */
  rvd?: number;
  /** Spec 3.11: reveal came from EFFECT REVEAL (verify marker). */
  fxr?: 1;
  /** SHOWIF condition: [field slug, operator, value]. */
  sif?: [string, string, string];
  /** Accessible name override (ARIA prop). */
  aria?: string;
  /** Display-condition payload (SHOWWHEN/HIDEWHEN runtime remainder), JSON. */
  dsp?: string;
  /** Popup trigger/rules payload (MODAL only), JSON. */
  pop?: string;
}

/** Spec 3.11 effects carried by a box scene node. */
export interface FxScene {
  /** Particles: count, colour, speed factor, linked flag. */
  p?: { n: number; c: string; s: number; l?: 1 };
  /** Gradient: from/to colours + angle degrees. */
  g?: { a: string; b: string; ang: number };
  /** Parallax depth 0..1. */
  px?: number;
  /** Reveal stagger ms (children carry rev/rvd/fxr). */
  rv?: number;
}

export type SceneNode =
  | { t: "h"; l: number; x: string; e?: number; ac?: AcSeg[]; sz?: number; szS?: number; wt?: number; fg?: string; al?: string; mt?: number; mb?: number; fnt?: string; rev?: string; rvd?: number; fxr?: 1; wr?: 1; wrd?: number }
  | { t: "p"; x: string; e?: number; tx?: number; ac?: AcSeg[]; rev?: string; rvd?: number; fxr?: 1; wr?: 1; wrd?: number }
  | { t: "li"; x: string; e?: number; ac?: AcSeg[]; rev?: string; rvd?: number; fxr?: 1; wr?: 1; wrd?: number }
  | { t: "code"; x: string; e?: number; title?: string; hl?: number; sz?: number; szS?: number; rev?: string; rvd?: number; fxr?: 1 }
  | ({ t: "table"; rows: string[][]; er?: number[][] } & IxFields)
  | ({
      t: "box";
      k: "stack" | "nav" | "list" | "header" | "section" | "footer" | "main" | "sidebar" | "columns" | "callbar";
      c: SceneNode[];
      st?: BoxStyle;
      /** Spec 3.11 decorative effects for this box. */
      fx?: FxScene;
      /** Spec 3.11 card click action, serialized like btn ix. */
      ix?: string;
      /** CUSTOM placeholder: the block name (mirror data-kelik-custom). */
      custom?: string;
    } & IxFields)
  | ({
      t: "car";
      slides: SlideScene[];
      focA?: number;
      /** Uniform slide-image height (px); 0 = default. */
      h: number;
      /** Slides visible at once on wide screens. */
      pv: number;
      st?: BoxStyle;
      fo?: number;
      /** Spec 3.11 peek carousel (finite). */
      peek?: 1;
    } & IxFields)
  | ({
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
      /** Spec 3.4 class state variants. */
      hov?: StateStyle;
      act2?: StateStyle;
      foc?: StateStyle;
      mob?: StateStyle;
      tab?: StateStyle;
      /** Spec 3.4 exact pill/link metrics. */
      sz?: number;
      wt?: number;
      f?: string;
      szS?: number;
      icg?: number;
      pad?: [number, number, number, number];
      ic?: string;
      ics?: number;
      minw?: number;
      shx?: string;
      lh?: number;
      mb?: number;
      mt?: number;
      lse?: number;
      ls?: number;
      ul?: number;
      dis?: number;
      focC?: string;
      focA?: number;
      hide?: string;
    } & IxFields)
  | ({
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
      /** Spec 3.4 class state variants. */
      hov?: StateStyle;
      act2?: StateStyle;
      foc?: StateStyle;
      mob?: StateStyle;
      tab?: StateStyle;
      /** Spec 3.4 exact button metrics. */
      sz?: number;
      wt?: number;
      f?: string;
      szS?: number;
      icg?: number;
      pad?: [number, number, number, number];
      ic?: string;
      ics?: number;
      minw?: number;
      shx?: string;
      lh?: number;
      minh?: number;
      rad?: number;
      bd?: string;
      mt?: number;
      mb?: number;
      dis?: number;
      focC?: string;
      focA?: number;
      hide?: string;
      /** Spec 3.6 ONCLICK action, serialized "TOGGLE:details" / "COPY:text" / "SHARE". */
      ix?: string;
    } & IxFields)
  | ({
      t: "img";
      src: string;
      alt: string;
      w: number;
      h: number;
      r?: number;
      fit?: number;
      pos?: number;
      /** Spec 3.4: aspect ratios, object-position fractions, border, shadow. */
      asp?: string;
      aspM?: string;
      aspS?: string;
      posx?: number;
      posy?: number;
      posMx?: number;
      posMy?: number;
      posSx?: number;
      posSy?: number;
      wS?: number;
      hS?: number;
      bd?: string;
      shx?: string;
      r4?: [number, number, number, number];
      hide?: string;
      hov?: StateStyle;
      act2?: StateStyle;
      foc?: StateStyle;
      mob?: StateStyle;
      tab?: StateStyle;
      /** Spec 3.6 responsive variants: [src, width] pairs + intrinsic size. */
      vars?: [string, number][];
      nw?: number;
      nh?: number;
    } & IxFields)
  | ({
      t: "in";
      name: string;
      /** Visible label (LABEL prop / humanised NAME); name is the key. */
      lab?: string;
      type: string;
      ph: string;
      req: number;
      fo?: number;
      /** Spec 3.4 field metrics + SELECT options. */
      hgt?: number;
      pad?: [number, number, number, number];
      rad?: number;
      bg?: string;
      bd?: string;
      sz?: number;
      ls?: number;
      full?: number;
      opts?: string[];
      dis?: number;
      focC?: string;
      focA?: number;
      hide?: string;
      hov?: StateStyle;
      foc?: StateStyle;
      mob?: StateStyle;
      tab?: StateStyle;
    } & IxFields)
  | ({
      t: "form";
      title: string;
      c: SceneNode[];
      cols?: number;
      gap?: number;
      /** Spec 3.5 delivery: endpoint, key, subject, messages, configured flag. */
      act?: string;
      key?: string;
      subj?: string;
      ok?: string;
      err?: string;
      cfg?: 1;
      /** Spec 3.10 routed destinations: name, endpoint, field names, web3forms flag. */
      dst?: { n: string; u: string; f: string[]; w?: 1 }[];
      /** Stable per-page form index; pairs the canvas form with its mirror status line. */
      fid?: number;
      /** Runtime submit state: 1 sending, 2 sent, 3 error (set by the runtime). */
      st?: number;
      msg?: string;
      /** Spec 3.11 wizard: step groups + labels (c holds non-step children). */
      wiz?: 1;
      steps?: { label: string; c: SceneNode[] }[];
      prevL?: string;
      nextL?: string;
    } & IxFields)
  | ({ t: "vid"; src: string; fo?: number; poster?: string; lb?: 1; onview?: 1; title?: string; aud?: 1 } & IxFields)
  | ({
      /**
       * Live-Data content binding (spec 3.12): c carries the
       * snapshot rows as stack boxes (what the mirror and the
       * proof tokens read); tpl carries one template row with
       * {field} placeholders intact, and lv the refresh wiring
       * the runtime uses to rebuild c from fresh rows.
       */
      t: "bind";
      table: string;
      bid: string;
      c: SceneNode[];
      tpl?: SceneNode[];
      rows?: LiveRow[];
      f?: { n: string; ty: string; rq: boolean; ch?: string[] }[];
      lv?: {
        u: string;
        k?: string;
        f: { n: string; ty: string; rq: boolean; ch?: string[] }[];
        rf: number;
        em: string;
      };
    } & IxFields)
  | { t: "quote"; x: string; attr: string }
  | { t: "spacer"; h: number }
  | { t: "plugin"; html: string; ops: SceneNode[]; c: SceneNode[] }
  | ({
      /** TABS (spec 3.6): tab bar + panels; act = initially selected tab (0-based). */
      t: "tabs";
      id: string;
      tabs: { label: string; c: SceneNode[] }[];
      act: number;
      fo?: number;
      /** Spec 3.11 auto-advance interval ms. */
      auto?: number;
    } & IxFields)
  | ({
      /** ACCORDION (spec 3.6): open = initially open item (0-based, -1 = none). */
      t: "acc";
      id: string;
      items: { title: string; c: SceneNode[] }[];
      multi?: 1;
      open: number;
      fo?: number;
    } & IxFields)
  | ({
      /** MODAL (spec 3.6): zero flow height; drawn as an overlay while open. */
      t: "modal";
      id: string;
      title: string;
      close: string;
      c: SceneNode[];
      fo?: number;
      /** Focus-order index of the close button (after content controls). */
      cfo?: number;
    } & IxFields)
  | ({
      /** COUNTDOWN (spec 3.6): fb = static fallback token text. */
      t: "dyn";
      k: "count";
      target: string;
      label: string;
      done: string;
      fb: string;
    } & IxFields)
  | ({
      /** OPENHOURS (spec 3.6): fb = static fallback token text. */
      t: "dyn";
      k: "hours";
      hours: string;
      open: string;
      closed: string;
      fb: string;
    } & IxFields)
  | ({
      /** COUNTER (spec 3.11): fb = final formatted text (mirror token). */
      t: "dyn";
      k: "counter";
      v: number;
      dec: number;
      pre: string;
      suf: string;
      dur: number;
      label: string;
      fb: string;
    } & IxFields)
  | ({
      /** STEPS (spec 3.11): numbered process steps. */
      t: "steps";
      items: { title: string; c: SceneNode[] }[];
      fo?: number;
    } & IxFields)
  | ({
      /** MOSAIC (spec 3.11): asymmetric image grid. */
      t: "mosaic";
      tiles: { src: string; alt: string; cap: string; vars?: [string, number][]; nw?: number; nh?: number }[];
    } & IxFields)
  | ({
      /** CONSENT (spec 3.11): fixed banner overlay. */
      t: "consent";
      text: string;
      accept: string;
      refuse: string;
      privacy?: string;
      c: SceneNode[];
      fo?: number;
    } & IxFields)
  | ({
      /** BACKTOTOP (spec 3.11): fixed button overlay. */
      t: "top";
      label: string;
      fo?: number;
    } & IxFields)
  | {
      /** Kelik Data panel (spec 3.3): reserves layout space; a DOM
       * panel overlays the region and the data runtime mounts in it. */
      t: "data";
      table: string;
      view: "table" | "form" | "stats" | "call" | "pay" | "shop";
      title: string;
      note: string;
      /** Field labels in schema order (static text). */
      labels: string[];
      /** Form fields for the panel skeleton (form view only). */
      fields: { n: string; ty: string; rq: number; rl?: string }[];
      /** Submit button text (form) or loading line (table). */
      tail: string;
      ed?: 1;
      sub?: string;
      /** Supabase realtime (spec 3.7). */
      lv?: 1;
      /** ROWCALL action name + label (spec 3.7). */
      rc?: string;
      rcl?: string;
      /** FILTER "field=value" (spec 3.7). */
      fl?: string;
      /** View query (spec 3.8): JOIN pairs, PAGE size, SEARCH fields, SORT. */
      jn?: string;
      pg?: string;
      sr?: string;
      so?: string;
      /** DATASTATS (spec 3.8): SUM fields, stat keys, backend marker. */
      sm?: string;
      sk?: string[];
      be?: string;
      /** CALL action name + params (spec 3.7, view "call"). */
      act?: string;
      prm?: Record<string, string>;
      /** PAYBUTTON static href + runtime attrs (spec 3.7, view "pay"). */
      href?: string;
      /** SHOP panel HTML (spec 3.17, view "shop"): compiler-rendered. */
      shopHtml?: string;
      pl?: string;
      pa?: string;
      po?: string;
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

/** Scene-building context for Safe Interactions + assets (spec 3.6). */
interface SceneBuildCtx {
  ix: InteractionInventory;
  assets?: AssetManifest;
  tabs: number;
  acc: number;
  /** Live-Data bindings by BIND node (spec 3.12). */
  live: Map<BindNode, LiveBinding>;
}

function makeSceneBuildCtx(
  ast: ProgramNode,
  assets?: AssetManifest,
  live?: { config?: LiveProjectConfig | null; snapshots?: Record<string, LiveRow[]> },
): SceneBuildCtx {
  return {
    ix: interactionInventory(ast),
    assets,
    tabs: 0,
    acc: 0,
    live: new Map(
      (ast.page ? queryBindings(ast.page, extractDataSchema(ast.page), live?.config, live?.snapshots) : []).map(
        (b) => [b.node, b] as const,
      ),
    ),
  };
}

const EMPTY_SCENE_CTX: SceneBuildCtx = {
  ix: {
    ids: [],
    clicks: [],
    hasTabs: false,
    hasAccordion: false,
    hasModal: false,
    hasCountdown: false,
    hasOpenHours: false,
    hasReveal: false,
    hasShowIf: false,
    hasToggle: false,
    hasCopy: false,
    hasShare: false,
    hasCounter: false,
    hasWizard: false,
    hasMega: false,
    hasConsent: false,
    hasBackToTop: false,
    hasSteps: false,
    hasMosaic: false,
    hasShop: false,
    hasHoverReveal: false,
    hasVideoHero: false,
    hasVideoLightbox: false,
    hasAutoTabs: false,
    hasPeek: false,
    hasStickySplit: false,
    hasWordReveal: false,
    hasDisplay: false,
    hasPopup: false,
    initiallyHidden: new Set(),
    kinds: [],
    count: 0,
  },
  tabs: 0,
  acc: 0,
  live: new Map(),
};

/** Attach spec 3.6 interaction fields from an element's props. */
function attachIx(target: IxFields, props: Prop[], xc: SceneBuildCtx): void {
  const id = propString(props, "ID");
  if (id && isValidId(id)) {
    target.id = id;
    if (xc.ix.initiallyHidden.has(id)) target.hid = 1;
  }
  const reveal = propString(props, "REVEAL")?.trim().toLowerCase();
  if (reveal && (REVEAL_KINDS as readonly string[]).includes(reveal)) target.rev = reveal;
  const showif = propString(props, "SHOWIF");
  if (showif) {
    const cond = parseShowIf(showif);
    if (cond) target.sif = [fieldSlug(cond.field), cond.op, cond.value];
  }
  const aria = propString(props, "ARIA");
  if (aria) target.aria = aria;
  const showRaw = propString(props, "SHOWWHEN");
  const hideRaw = propString(props, "HIDEWHEN");
  if (showRaw !== undefined || hideRaw !== undefined) {
    const show = showRaw === undefined ? null : parseDisplayCondition(showRaw);
    const hide = hideRaw === undefined ? null : parseDisplayCondition(hideRaw);
    if ((showRaw === undefined || show !== null) && (hideRaw === undefined || hide !== null)) {
      target.dsp = displayAttrValue(show, hide);
    }
  }
  const pop = popupAttrValue(props);
  if (pop !== null) target.pop = pop;
}

/**
 * Attach spec 3.11 effects to a box scene node: the fx payload
 * for the runtime's decorative-layer drawing, plus EFFECT
 * REVEAL markers on the staggered child scene nodes (rev +
 * fxr + a scroll-offset stagger, rvd).
 */
function attachFx(box: Extract<SceneNode, { t: "box" }>, node: ContainerNode): void {
  if (!EFFECT_HOST_TAGS.has(node.tag)) return;
  const fx = containerEffects(node);
  const out: FxScene = {};
  if (fx.particles) {
    out.p = {
      n: fx.particles.count,
      c: fx.particles.color,
      s: PARTICLE_SPEEDS[fx.particles.speed],
      ...(fx.particles.linked ? { l: 1 as const } : {}),
    };
  }
  if (fx.gradient) out.g = { a: fx.gradient.from, b: fx.gradient.to, ang: fx.gradient.angle };
  if (fx.parallax) out.px = fx.parallax.depth;
  if (fx.reveal) out.rv = fx.reveal.stagger;
  if (Object.keys(out).length > 0) box.fx = out;
  if (fx.reveal) {
    const targets = new Set(revealTargets(node));
    let revealIndex = 0;
    node.children.forEach((child, i) => {
      if (!targets.has(child)) return;
      const sceneChild = box.c[i] as { rev?: string; rvd?: number; fxr?: 1; wr?: 1; wrd?: number } | undefined;
      if (sceneChild === undefined || sceneChild.rev !== undefined) return;
      sceneChild.rev = "slide";
      sceneChild.fxr = 1;
      // Spec 3.11 word reveal: plain-text leaves animate per word.
      if (
        fx.reveal?.words &&
        child.kind === "Leaf" &&
        (child.tag === "H1" || child.tag === "H2" || child.tag === "H3" || child.tag === "P" || child.tag === "TEXT" || child.tag === "ITEM") &&
        (child.accents ?? []).length === 0
      ) {
        sceneChild.wr = 1;
        sceneChild.wrd = fx.reveal.stagger;
      }
      // Canvas reveal is scroll-based: stagger becomes a px
      // offset (4ms of stagger ≈ 1px of scroll lag).
      const offset = Math.round((fx.reveal?.stagger ?? 0) * revealIndex * 0.25);
      if (offset > 0) sceneChild.rvd = offset;
      revealIndex += 1;
    });
  }
}

/** Responsive variants for one image source (webp preferred per width). */
function variantsFor(
  src: string,
  xc: SceneBuildCtx,
): { vars?: [string, number][]; nw?: number; nh?: number } {
  const entry = xc.assets?.assets[src];
  if (!entry) return {};
  const out: { vars?: [string, number][]; nw?: number; nh?: number } = {};
  if (entry.width > 0) out.nw = entry.width;
  if (entry.height > 0) out.nh = entry.height;
  if (entry.variants.length > 0) {
    const byWidth = new Map<number, string>();
    for (const v of entry.variants) {
      const existing = byWidth.get(v.width);
      if (!existing) byWidth.set(v.width, v.src);
    }
    for (const v of entry.variants) {
      if (v.format === "webp") byWidth.set(v.width, v.src);
    }
    out.vars = [...byWidth.entries()].sort((a, b) => a[0] - b[0]).map(([w, s]) => [s, w] as [string, number]);
  }
  return out;
}

function attachAsset(
  target: { vars?: [string, number][]; nw?: number; nh?: number },
  src: string,
  xc: SceneBuildCtx,
): void {
  const v = variantsFor(src, xc);
  if (v.vars) target.vars = v.vars;
  if (v.nw !== undefined) target.nw = v.nw;
  if (v.nh !== undefined) target.nh = v.nh;
}

/** Register an editable literal; returns its box id (undefined when not editable). */
function regSpan(
  ec: EditCtx | undefined,
  kind: string,
  literalSpan: SourceSpan | undefined,
  text: string,
): number | undefined {
  if (!ec || !literalSpan) return undefined;
  // Spec 3.5: text from INCLUDE partials / LAYOUT files lives in
  // another source file; editing it here would corrupt offsets.
  if (literalSpan.file !== undefined) return undefined;
  const id = ec.spans.length;
  ec.spans.push(makeEditSpan(id, kind, ec.source, literalSpan, text));
  return id;
}

/* ------------------------------------------------------------------ */
/* Style resolution for scene boxes (spec 3.0)                         */
/* ------------------------------------------------------------------ */

/** One resolved class (spec 3.4): EXTENDS-flattened base + variant prop maps. */
interface ResolvedClass {
  base: Map<string, string>;
  variants: Partial<Record<"hover" | "active" | "focus" | "mobile" | "tablet", Map<string, string>>>;
}

interface StyleCtx {
  rules: Map<string, Prop[]>;
  classes: Map<string, ResolvedClass>;
}

function propsToMap(props: Prop[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const prop of props) {
    if (typeof prop.value === "string") map.set(prop.name.toUpperCase(), prop.value);
  }
  return map;
}

function buildStyleCtx(ast: ProgramNode): StyleCtx {
  const rules = new Map<string, Prop[]>();
  for (const rule of ast.page?.style?.rules ?? []) {
    rules.set(rule.selector.toUpperCase(), rule.props);
  }
  const defs = new Map<string, ClassDefNode>();
  for (const def of withUtilityClasses(
    ast.page?.styles?.classes ?? [],
    new Set(UTILITY_CLASS_NAMES),
  )) {
    if (!defs.has(def.name)) defs.set(def.name, def);
  }
  const classes = new Map<string, ResolvedClass>();
  const resolve = (name: string, seen: Set<string>): ResolvedClass => {
    const cached = classes.get(name);
    if (cached) return cached;
    const def = defs.get(name);
    if (!def || seen.has(name)) return { base: new Map(), variants: {} };
    seen.add(name);
    const parent: ResolvedClass =
      def.extends !== undefined ? resolve(def.extends, seen) : { base: new Map<string, string>(), variants: {} };
    const base = new Map(parent.base);
    for (const [k, v] of propsToMap(def.props)) base.set(k, v);
    const variants: ResolvedClass["variants"] = {};
    const kinds = ["hover", "active", "focus", "mobile", "tablet"] as const;
    for (const kind of kinds) {
      const merged = new Map(parent.variants[kind] ?? []);
      const own = def.variants[kind];
      if (own) for (const [k, v] of propsToMap(own.props)) merged.set(k, v);
      if (merged.size > 0) variants[kind] = merged;
    }
    const resolved: ResolvedClass = { base, variants };
    classes.set(name, resolved);
    return resolved;
  };
  for (const name of defs.keys()) resolve(name, new Set());
  return { rules, classes };
}

/** Class names from an element's CLASS prop, in listed order. */
function classNamesOf(props: Prop[]): string[] {
  const value = propString(props, "CLASS");
  return value ? value.split(/\s+/).filter(Boolean) : [];
}

/** Merged class base map for an element (later classes win). */
function classBaseMap(props: Prop[], sc: StyleCtx): Map<string, string> {
  const merged = new Map<string, string>();
  for (const name of classNamesOf(props)) {
    const cls = sc.classes.get(name);
    if (cls) for (const [k, v] of cls.base) merged.set(k, v);
  }
  return merged;
}

/** Merged class variant map for an element (later classes win). */
function classVariantMap(
  props: Prop[],
  sc: StyleCtx,
  kind: "hover" | "active" | "focus" | "mobile" | "tablet",
): Map<string, string> {
  const merged = new Map<string, string>();
  for (const name of classNamesOf(props)) {
    const cls = sc.classes.get(name);
    const variant = cls?.variants[kind];
    if (variant) for (const [k, v] of variant) merged.set(k, v);
  }
  return merged;
}

/** StateStyle partial from a variant map (interactive elements). */
function stateStyleOf(map: Map<string, string>): StateStyle | undefined {
  if (map.size === 0) return undefined;
  const get = (n: string): string | undefined => map.get(n);
  const st: StateStyle = {};
  const bg = safeBackground(get("BACKGROUND"), "");
  if (bg) st.bg = bg;
  const fg = safeColor(get("COLOR"), "");
  if (fg) st.fg = fg;
  const bd = get("BORDER");
  if (bd && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(bd.trim())) st.bd = bd.trim();
  const shx = parseShadowExplicit(get("SHADOW"));
  if (shx) st.shx = shx;
  else if ((get("SHADOW") ?? "").trim().toLowerCase() === "card") st.shx = "0 12px 34px rgba(0,0,0,0.35)";
  else if ((get("SHADOW") ?? "").trim().toLowerCase() === "soft") st.shx = "0 6px 18px rgba(0,0,0,0.18)";
  const lift = get("LIFT");
  if (lift !== undefined) st.lift = parsePx(lift, 0) || undefined;
  if ((get("WIDTH") ?? "").trim().toLowerCase() === "full") st.full = 1;
  return Object.keys(st).length > 0 ? st : undefined;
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
  // Cascade (spec 3.4): element-type STYLE rule, then classes in
  // listed order (EXTENDS-flattened), then instance props.
  const merged = new Map<string, string>();
  // Spec 3.11 boolean-valued FitLab style props merge as
  // "true"/"false" strings; other boolean props keep their
  // pre-3.11 scene behaviour (golden-stable).
  const BOOL_STYLE_PROPS = new Set(["PEEK", "MEGA", "FEATURED", "SPLIT", "HOVERREVEAL", "CARDOVERLAY", "FULLBLEED"]);
  for (const prop of sc.rules.get(tag) ?? []) {
    if (typeof prop.value === "string") merged.set(prop.name.toUpperCase(), prop.value);
    else if (typeof prop.value === "boolean" && BOOL_STYLE_PROPS.has(prop.name.toUpperCase())) {
      merged.set(prop.name.toUpperCase(), prop.value ? "true" : "false");
    }
  }
  for (const [k, v] of classBaseMap(instanceProps, sc)) merged.set(k, v);
  for (const prop of instanceProps) {
    if (typeof prop.value === "string" && prop.name.toUpperCase() !== "CLASS") {
      merged.set(prop.name.toUpperCase(), prop.value);
    } else if (typeof prop.value === "boolean" && BOOL_STYLE_PROPS.has(prop.name.toUpperCase())) {
      merged.set(prop.name.toUpperCase(), prop.value ? "true" : "false");
    }
  }
  const st: BoxStyle = {};
  styleFields(st, (name) => merged.get(name));
  // Class variants (spec 3.4): state + breakpoint partial styles.
  const variantFields = (kind: "hover" | "active" | "focus" | "mobile" | "tablet"): BoxStyle | undefined => {
    const map = classVariantMap(instanceProps, sc, kind);
    if (map.size === 0) return undefined;
    const partial: BoxStyle = {};
    styleFields(partial, (name) => map.get(name));
    return Object.keys(partial).length > 0 ? partial : undefined;
  };
  const hov = variantFields("hover");
  if (hov) st.hov = hov;
  const act = variantFields("active");
  if (act) st.act = act;
  const foc = variantFields("focus");
  if (foc) st.foc = foc;
  const mob = variantFields("mobile");
  if (mob) st.mob = mob;
  const tab = variantFields("tablet");
  if (tab) st.tab = tab;
  return Object.keys(st).length > 0 ? st : undefined;
}

/** Fill BoxStyle fields from a prop getter (shared by base styles and class variants). */
function styleFields(st: BoxStyle, get: (name: string) => string | undefined): void {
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
  if (rad !== undefined) {
    const parts = rad.trim().split(/\s+/);
    if (parts.length === 4) {
      const nums = parts.map((p) => parsePx(p, 0));
      st.r4 = [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
      st.rad = nums[0];
    } else {
      st.rad = parsePx(rad, 0);
    }
  }
  const bd = get("BORDER");
  if (bd && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(bd.trim())) st.bd = bd.trim();
  const shadow = (get("SHADOW") ?? "").trim().toLowerCase();
  if (shadow === "card") st.sh = 1;
  else if (shadow === "soft") st.sh = 2;
  const shx = parseShadowExplicit(get("SHADOW"));
  if (shx) st.shx = shx;
  const margin = parsePadding(get("MARGIN"));
  const mt = get("MARGINTOP") !== undefined ? parsePxSigned(get("MARGINTOP"), 0) : margin?.[0];
  const mb = get("MARGINBOTTOM") !== undefined ? parsePxSigned(get("MARGINBOTTOM"), 0) : margin?.[2];
  if (mt !== undefined) st.mt = mt;
  if (mb !== undefined) st.mb = mb;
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
  if (gap !== undefined) st.gap = Math.max(0, parsePxSigned(gap, 24));
  const align = get("ALIGN");
  if (align !== undefined) st.al = safeAlign(align);
  const size = get("SIZE");
  if (size !== undefined) st.sz = parsePx(size, 0) || undefined;
  const lsParts = parseSpacingParts(get("LETTERSPACING"));
  if (lsParts.px !== 0) st.ls = lsParts.px;
  if (lsParts.em !== 0) st.lse = lsParts.em;
  const tr = transformCode(get("TRANSFORM"));
  if (tr !== 0) st.tr = tr;
  const width = get("WIDTH");
  if (width !== undefined) {
    const wv = width.trim().toLowerCase();
    if (wv === "fit") st.wfit = 1;
    else if (wv === "full") st.wpc = 100;
    else if (/^[0-9.]+%$/.test(wv)) st.wpc = parseFloat(wv) || undefined;
    else if (/^[0-9.]+ch$/.test(wv)) st.wch = parseFloat(wv) || undefined;
    else if (/px$/i.test(wv)) st.wpx = parsePx(wv, 0) || undefined;
  }
  const height = get("HEIGHT");
  if (height !== undefined && /px$/i.test(height.trim())) st.hpx = parsePx(height, 0) || undefined;
  // Spec 3.4 pixel-parity props.
  const lh = get("LINEHEIGHT");
  if (lh !== undefined) st.lh = parseLineHeight(lh, 0) || undefined;
  const font = get("FONT");
  if (font) st.f = safeFont(font);
  const wt = get("WEIGHT");
  if (wt !== undefined) st.wt = weightCode(wt, false);
  const stk = get("STROKE");
  if (stk && /^[0-9.]+px\s+(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s/]+\)|[a-zA-Z]+)$/.test(stk.trim())) st.tstk = stk.trim();
  const ratios = get("RATIOS");
  if (ratios && /^[0-9a-zA-Z.,\s]+$/.test(ratios.trim())) st.ratios = ratios.trim();
  const va = (get("VALIGN") ?? "").trim().toLowerCase();
  if (va === "center" || va === "bottom") st.va = va;
  const jus = (get("JUSTIFY") ?? "").trim().toLowerCase();
  if (jus === "space-between") st.jus = jus;
  const anch = (get("ANCHOR") ?? "").trim().toLowerCase();
  if (anch === "bottom" || anch === "top") {
    st.anch = anch;
    st.anchOff = parsePxSigned(get("ANCHOROFFSET"), 16);
    st.anchIn = parsePxSigned(get("INSET"), 16);
  }
  const glow = safeColor(get("GLOW"), "");
  if (glow) st.glow = glow;
  const side = (name: string): string | undefined => {
    const v = get(name);
    return v && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(v.trim()) ? v.trim() : undefined;
  };
  const bdl = side("BORDERLEFT");
  if (bdl) st.bdl = bdl;
  const bdr = side("BORDERRIGHT");
  if (bdr) st.bdr = bdr;
  const bdt = side("BORDERTOP");
  if (bdt) st.bdt = bdt;
  const bdb = side("BORDERBOTTOM");
  if (bdb) st.bdb = bdb;
  const blur = get("BLUR");
  if (blur !== undefined) st.blur = Math.max(0, parsePxSigned(blur, 0)) || undefined;
  if ((get("WRAP") ?? "").trim().toLowerCase() === "true") st.wrap = 1;
  const basis = (get("FLEXBASIS") ?? "").trim().toLowerCase();
  if (/^[0-9.]+%$/.test(basis) && st.wpc === undefined) st.wpc = parseFloat(basis) || undefined;
  const marker = (get("MARKER") ?? "").trim().toLowerCase();
  if (marker === "check" || marker === "traffic") st.marker = marker;
  const sw = get("SLIDEWIDTH");
  if (sw !== undefined) st.sw = parsePx(sw, 0) || undefined;
  const asp = get("ASPECT");
  if (asp && /^[0-9.]+\s*\/\s*[0-9.]+$/.test(asp.trim())) st.asp = asp.trim();
  const aspM = get("ASPECTMID");
  if (aspM && /^[0-9.]+\s*\/\s*[0-9.]+$/.test(aspM.trim())) st.aspM = aspM.trim();
  const aspS = get("ASPECTSMALL");
  if (aspS && /^[0-9.]+\s*\/\s*[0-9.]+$/.test(aspS.trim())) st.aspS = aspS.trim();
  const pos = (get("POSITION") ?? "").trim().toLowerCase();
  const posM = /^([0-9.]+)%\s+([0-9.]+)%$/.exec(pos);
  if (posM) {
    st.posx = parseFloat(posM[1]!) / 100;
    st.posy = parseFloat(posM[2]!) / 100;
  }
  if ((get("WRAP") ?? "").trim().toLowerCase() === "false") st.nowrap = 1;
  const dotC = safeColor(get("DOTCOLOR"), "");
  if (dotC) st.dotC = dotC;
  const dotA = safeColor(get("DOTACTIVECOLOR"), "");
  if (dotA) st.dotA = dotA;
  const btnBg = safeColor(get("BTNBACKGROUND"), "");
  if (btnBg) st.btnBg = btnBg;
  const btnBd = side("BTNBORDER");
  if (btnBd) st.btnBd = btnBd;
  const padT = get("TRACKPAD");
  if (padT !== undefined) st.padT = Math.max(0, parsePxSigned(padT, 0));
  const resC = safeColor(get("RESULTCOLOR"), "");
  if (resC) st.resC = resC;
  const metaC = safeColor(get("METACOLOR"), "");
  if (metaC) st.metaC = metaC;
  const tagBg = safeColor(get("TAGBACKGROUND"), "");
  if (tagBg) st.tagBg = tagBg;
  const tagBd = side("TAGBORDER");
  if (tagBd) st.tagBd = tagBd;
  const tagC = safeColor(get("TAGCOLOR"), "");
  if (tagC) st.tagC = tagC;
  const lift = get("LIFT");
  if (lift !== undefined) st.lift = parsePx(lift, 0) || undefined;
  // Spec 3.4 coverage props.
  const ml = get("MARGINLEFT") !== undefined ? parsePxSigned(get("MARGINLEFT"), 0) : margin?.[3];
  const mr = get("MARGINRIGHT") !== undefined ? parsePxSigned(get("MARGINRIGHT"), 0) : margin?.[1];
  if (ml !== undefined && ml !== 0) st.ml = ml;
  if (mr !== undefined && mr !== 0) st.mr = mr;
  if ((get("FONTSTYLE") ?? "").trim().toLowerCase() === "italic") st.it = 1;
  if ((get("NOWRAP") ?? "").trim().toLowerCase() === "true") st.nwr = 1;
  if ((get("ELLIPSIS") ?? "").trim().toLowerCase() === "true") st.ell = 1;
  if ((get("OVERFLOW") ?? "").trim().toLowerCase() === "hidden") st.ovf = 1;
  const minh = get("MINHEIGHT");
  if (minh !== undefined) st.minh = parsePx(minh, 0) || undefined;
  if ((get("DISABLED") ?? "").trim().toLowerCase() === "true") st.dis = 1;
  const hide = (get("HIDE") ?? "").trim().toLowerCase();
  if (hide === "small" || hide === "mid") st.hide = hide;
  const padS = parsePadding(get("PADDINGSMALL"));
  if (padS) st.padS = padS;
  const szS = get("SIZESMALL");
  if (szS !== undefined) st.szS = parsePx(szS, 0) || undefined;
  const wS = get("WIDTHSMALL");
  if (wS !== undefined) st.wS = parsePx(wS, 0) || undefined;
  const bgsz = (get("BGSIZE") ?? "").trim().toLowerCase();
  if (bgsz === "contain" || bgsz === "cover") st.bgsz = bgsz;
  const bgpos = (get("BGPOSITION") ?? "").trim().toLowerCase();
  const bgposM = /^([0-9.]+)%\s+([0-9.]+)%$/.exec(bgpos);
  if (bgposM) {
    st.bgpx = parseFloat(bgposM[1]!) / 100;
    st.bgpy = parseFloat(bgposM[2]!) / 100;
  } else if (bgpos === "top") st.bgpy = 0;
  else if (bgpos === "bottom") st.bgpy = 1;
  const focC = safeColor(get("FOCUSCOLOR"), "");
  if (focC) st.focC = focC;
  // Spec 3.11 FitLab pack style fields. The video hero draws its
  // poster through the bgimg path (canvas cannot play video).
  const truthy = (name: string): boolean => (get(name) ?? "").trim().toLowerCase() === "true";
  const vidbg = get("VIDEOBG");
  if (vidbg) {
    st.vidbg = safeUrl(vidbg);
    const poster = get("VIDEOPOSTER");
    if (poster) {
      st.vidposter = safeUrl(poster);
      st.img = safeUrl(poster);
      const ov = overlayColor(get("OVERLAY"));
      if (ov) st.ov = ov;
      const alt = get("VIDEOBGALT");
      if (alt !== undefined) st.bgalt = alt;
    }
  }
  if (truthy("MEGA")) st.mega = 1;
  if (truthy("SPLIT") || (get("STICKY") ?? "").trim().toLowerCase() === "split") st.split = 1;
  if (truthy("HOVERREVEAL")) st.hovR = 1;
  if (truthy("CARDOVERLAY")) st.ovl = 1;
  if (truthy("FEATURED")) st.feat = 1;
  if (truthy("PEEK")) st.peek = 1;
  if (truthy("FULLBLEED")) st.fb = 1;
  if ((get("CONTROLS") ?? "").trim().toLowerCase() === "overlay") st.ctl = "overlay";
}

function scenePropBlock(node: PropBlockNode, inForm: boolean, ec?: EditCtx, sc: StyleCtx = { rules: new Map(), classes: new Map() }, xc: SceneBuildCtx = EMPTY_SCENE_CTX): SceneNode {
  // Class cascade (spec 3.4): instance props first (first match
  // wins in propString), then class base props in listed order.
  const classBase = classBaseMap(node.props, sc);
  const props: Prop[] =
    classBase.size > 0
      ? [
          ...node.props,
          ...[...classBase.entries()].map(([name, value]) => ({
            name,
            value,
            span: node.span,
          })),
        ]
      : node.props;
  const attachCoverage = (target: { dis?: number; focC?: string; focA?: number; hide?: string }): void => {
    if ((propString(props, "DISABLED") ?? "").trim().toLowerCase() === "true") target.dis = 1;
    const focC = safeColor(propString(props, "FOCUSCOLOR"), "");
    if (focC) target.focC = focC;
    if ((propString(props, "FOCUSRING") ?? "").trim().toLowerCase() === "always") target.focA = 1;
    const hide = (propString(props, "HIDE") ?? "").trim().toLowerCase();
    if (hide === "small" || hide === "mid") target.hide = hide;
  };
  const attachStates = (target: { hov?: StateStyle; act2?: StateStyle; foc?: StateStyle; mob?: StateStyle; tab?: StateStyle }): void => {
    const hov = stateStyleOf(classVariantMap(node.props, sc, "hover"));
    if (hov) target.hov = hov;
    const act = stateStyleOf(classVariantMap(node.props, sc, "active"));
    if (act) target.act2 = act;
    const foc = stateStyleOf(classVariantMap(node.props, sc, "focus"));
    if (foc) target.foc = foc;
    const mob = stateStyleOf(classVariantMap(node.props, sc, "mobile"));
    if (mob) target.mob = mob;
    const tab = stateStyleOf(classVariantMap(node.props, sc, "tablet"));
    if (tab) target.tab = tab;
  };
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
      const radiusRaw = propString(props, "RADIUS") ?? "";
      const radiusParts = radiusRaw.trim().split(/\s+/);
      if (radiusParts.length === 4) {
        const nums = radiusParts.map((p) => parsePx(p, 0));
        img.r4 = [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
        img.r = nums[0];
      } else {
        const radius = parsePx(radiusRaw, 0);
        if (radius > 0) img.r = radius;
      }
      // HEIGHT (other than "auto") means cover-crop to the box (spec 3.0).
      if (heightRaw !== undefined && heightRaw.trim().toLowerCase() !== "auto" && img.h > 0) {
        img.fit = 1;
        const pos = (propString(props, "POSITION") ?? "center").trim().toLowerCase();
        img.pos = pos === "top" ? 0 : pos === "bottom" ? 2 : 1;
      }
      // Spec 3.4: aspect-ratio cover crops + exact object-position.
      const asp = propString(props, "ASPECT");
      if (asp && /^[0-9.]+\s*\/\s*[0-9.]+$/.test(asp.trim())) {
        img.asp = asp.trim();
        img.fit = 1;
      }
      const aspM = propString(props, "ASPECTMID");
      if (aspM && /^[0-9.]+\s*\/\s*[0-9.]+$/.test(aspM.trim())) img.aspM = aspM.trim();
      const aspS = propString(props, "ASPECTSMALL");
      if (aspS && /^[0-9.]+\s*\/\s*[0-9.]+$/.test(aspS.trim())) img.aspS = aspS.trim();
      const posPct = /^([0-9.]+)%\s+([0-9.]+)%$/.exec((propString(props, "POSITION") ?? "").trim());
      if (posPct) {
        img.posx = parseFloat(posPct[1]!) / 100;
        img.posy = parseFloat(posPct[2]!) / 100;
        img.fit = 1;
      }
      const posMid = /^([0-9.]+)%\s+([0-9.]+)%$/.exec((propString(props, "POSITIONMID") ?? "").trim());
      if (posMid) {
        img.posMx = parseFloat(posMid[1]!) / 100;
        img.posMy = parseFloat(posMid[2]!) / 100;
      }
      const posSmall = /^([0-9.]+)%\s+([0-9.]+)%$/.exec((propString(props, "POSITIONSMALL") ?? "").trim());
      if (posSmall) {
        img.posSx = parseFloat(posSmall[1]!) / 100;
        img.posSy = parseFloat(posSmall[2]!) / 100;
      }
      const iwS = propString(props, "WIDTHSMALL");
      if (iwS) img.wS = parsePx(iwS, 0) || undefined;
      const ihS = propString(props, "HEIGHTSMALL");
      if (ihS) img.hS = parsePx(ihS, 0) || undefined;
      const ibd = propString(props, "BORDER");
      if (ibd && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(ibd.trim())) img.bd = ibd.trim();
      const ishx = parseShadowExplicit(propString(props, "SHADOW"));
      if (ishx) img.shx = ishx;
      else if ((propString(props, "SHADOW") ?? "").trim().toLowerCase() === "card") img.shx = "0 12px 34px rgba(0,0,0,0.35)";
      else if ((propString(props, "SHADOW") ?? "").trim().toLowerCase() === "soft") img.shx = "0 6px 18px rgba(0,0,0,0.18)";
      attachStates(img);
      attachCoverage(img);
      attachIx(img, props, xc);
      attachAsset(img, img.src, xc);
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
      attachAsset(img, img.src, xc);
      const caption = propString(props, "CAPTION") ?? "";
      if (!caption) {
        attachIx(img, props, xc);
        return img;
      }
      const capProp = props.find((p) => p.name.toUpperCase() === "CAPTION");
      const e =
        capProp && typeof capProp.value === "string"
          ? regSpan(ec, "SLIDE", capProp.valueSpan, caption)
          : undefined;
      const box: SceneNode = {
        t: "box",
        k: "stack",
        c: [img, { t: "p", x: caption, ...(e !== undefined ? { e } : {}) }],
      };
      attachIx(box, props, xc);
      return box;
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
      // Spec 3.4 exact pill/link metrics.
      const lsz = propString(props, "SIZE");
      if (lsz !== undefined) link.sz = parsePx(lsz, 0) || undefined;
      const lfont = propString(props, "FONT");
      if (lfont) link.f = safeFont(lfont);
      const lszS = propString(props, "SIZESMALL");
      if (lszS) link.szS = parsePx(lszS, 0) || undefined;
      const licg = propString(props, "ICONGAP");
      if (licg) link.icg = parsePx(licg, 0);
      const lwt = propString(props, "WEIGHT");
      if (lwt !== undefined) link.wt = weightCode(lwt, false);
      const lpad = parsePadding(propString(props, "PADDING"));
      if (lpad) link.pad = lpad;
      const lic = propString(props, "ICON");
      if (lic) link.ic = safeUrl(lic);
      const lics = propString(props, "ICONSIZE");
      if (lics !== undefined) link.ics = parsePx(lics, 0) || undefined;
      const lminw = propString(props, "MINWIDTH");
      if (lminw !== undefined) link.minw = parsePx(lminw, 0) || undefined;
      const lshx = parseShadowExplicit(propString(props, "SHADOW"));
      if (lshx) link.shx = lshx;
      const llh = propString(props, "LINEHEIGHT");
      if (llh !== undefined) link.lh = parseLineHeight(llh, 0) || undefined;
      const lmb = propString(props, "MARGINBOTTOM");
      if (lmb !== undefined) link.mb = parsePxSigned(lmb, 0);
      const lmt = propString(props, "MARGINTOP");
      if (lmt !== undefined) link.mt = parsePxSigned(lmt, 0);
      const lls = parseSpacingParts(propString(props, "LETTERSPACING"));
      if (lls.em) link.lse = lls.em;
      else if (lls.px) link.ls = lls.px;
      const lul = (propString(props, "UNDERLINE") ?? "").trim().toLowerCase();
      if (lul === "false") link.ul = 0;
      else if (lul === "true") link.ul = 1;
      // Editable only when the visible text comes from a TEXT literal
      // (a link defaulting to its URL has no text literal to rewrite).
      if (textProp && typeof textProp.value === "string") {
        const e = regSpan(ec, "LINK", textProp.valueSpan, link.x);
        if (e !== undefined) link.e = e;
      }
      attachStates(link);
      attachCoverage(link);
      attachIx(link, props, xc);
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
      // Spec 3.4 exact button metrics.
      const bsz = propString(props, "SIZE");
      if (bsz !== undefined) btn.sz = parsePx(bsz, 0) || undefined;
      const bwt = propString(props, "WEIGHT");
      if (bwt !== undefined) btn.wt = weightCode(bwt, false);
      const bfont = propString(props, "FONT");
      if (bfont) btn.f = safeFont(bfont);
      const bszS = propString(props, "SIZESMALL");
      if (bszS) btn.szS = parsePx(bszS, 0) || undefined;
      const bicg = propString(props, "ICONGAP");
      if (bicg) btn.icg = parsePx(bicg, 0);
      const blh = propString(props, "LINEHEIGHT");
      if (blh) { const v = parseFloat(blh); if (Number.isFinite(v) && v > 0) btn.lh = v; }
      const bminh = propString(props, "MINHEIGHT");
      if (bminh) btn.minh = Math.max(0, parsePxSigned(bminh, 0)) || undefined;
      const bpad = parsePadding(propString(props, "PADDING"));
      if (bpad) btn.pad = bpad;
      const bic = propString(props, "ICON");
      if (bic) btn.ic = safeUrl(bic);
      const bics = propString(props, "ICONSIZE");
      if (bics !== undefined) btn.ics = parsePx(bics, 0) || undefined;
      const bminw = propString(props, "MINWIDTH");
      if (bminw !== undefined) btn.minw = parsePx(bminw, 0) || undefined;
      const bshx = parseShadowExplicit(propString(props, "SHADOW"));
      if (bshx) btn.shx = bshx;
      const brad = propString(props, "RADIUS");
      if (brad !== undefined) btn.rad = parsePx(brad, 0);
      const bbd = propString(props, "BORDER");
      if (bbd && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(bbd.trim())) btn.bd = bbd.trim();
      const bmt = propString(props, "MARGINTOP");
      if (bmt !== undefined) btn.mt = parsePxSigned(bmt, 0);
      const bmb = propString(props, "MARGINBOTTOM");
      if (bmb !== undefined) btn.mb = parsePxSigned(bmb, 0);
      const textProp = props.find((p) => p.name.toUpperCase() === "TEXT");
      const e =
        textProp && typeof textProp.value === "string"
          ? regSpan(ec, "BUTTON", textProp.valueSpan, btn.x)
          : regSpan(ec, "BUTTON", node.textSpan, btn.x);
      if (e !== undefined) btn.e = e;
      const onclick = propString(props, "ONCLICK");
      if (onclick) {
        const action = parseClickAction(onclick);
        if (action) btn.ix = clickActionAttr(action);
      }
      attachStates(btn);
      attachCoverage(btn);
      attachIx(btn, props, xc);
      return btn;
    }
    case "Input": {
      const type = (propString(props, "TYPE") ?? "TEXT").trim().toUpperCase();
      const input: SceneNode = {
        t: "in",
        name: propString(props, "NAME") ?? "field",
        lab:
          propString(props, "LABEL") ??
          (propString(props, "NAME") ?? "field").replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase()),
        type,
        ph: propString(props, "PLACEHOLDER") ?? "",
        req: propTruthy(props, "REQUIRED") ? 1 : 0,
      };
      // Spec 3.4 field metrics.
      const ihgt = propString(props, "HEIGHT");
      if (ihgt !== undefined) input.hgt = parsePx(ihgt, 0) || undefined;
      const ipad = parsePadding(propString(props, "PADDING"));
      if (ipad) input.pad = ipad;
      const irad = propString(props, "RADIUS");
      if (irad !== undefined) input.rad = parsePx(irad, 0);
      const ibg = safeColor(propString(props, "BACKGROUND"), "");
      if (ibg) input.bg = ibg;
      const ibd2 = propString(props, "BORDER");
      if (ibd2 && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(ibd2.trim())) input.bd = ibd2.trim();
      const isz = propString(props, "SIZE");
      if (isz !== undefined) input.sz = parsePx(isz, 0) || undefined;
      const ils = propString(props, "LABELSIZE");
      if (ils !== undefined) input.ls = parsePx(ils, 0) || undefined;
      if ((propString(props, "FULL") ?? "").trim().toLowerCase() === "true") input.full = 1;
      if (type === "SELECT" || type === "PILLS") {
        const opts = (propString(props, "OPTIONS") ?? "").split("|").map((o) => o.trim()).filter(Boolean);
        if (opts.length > 0) input.opts = opts;
      }
      attachStates(input);
      attachCoverage(input);
      attachIx(input, props, xc);
      return input;
    }
    case "Video": {
      const poster = propString(props, "POSTER");
      const vid: SceneNode = {
        t: "vid",
        src: safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? ""),
        ...(poster ? { poster: safeUrl(poster) } : {}),
        ...(propTruthy(props, "LIGHTBOX") ? { lb: 1 as const } : {}),
        ...(propTruthy(props, "ONVIEW") ? { onview: 1 as const } : {}),
        ...(propString(props, "TITLE") ? { title: propString(props, "TITLE") as string } : {}),
      };
      attachIx(vid, props, xc);
      return vid;
    }
    case "Audio": {
      // Audio rides the vid scene shape with aud set: a short
      // play/pause bar instead of a 16:9 frame; the mirror carries
      // a play link to the file.
      const aud: SceneNode = {
        t: "vid",
        aud: 1,
        src: safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? ""),
        ...(propString(props, "TITLE") ? { title: propString(props, "TITLE") as string } : {}),
      };
      attachIx(aud, props, xc);
      return aud;
    }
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
  sc: StyleCtx = { rules: new Map(), classes: new Map() },
  dc: Map<string, DataTableSchema> = new Map(),
  pc: PaymentSchema[] = [],
  xc: SceneBuildCtx = EMPTY_SCENE_CTX,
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
        c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
      };
    }
    case "Leaf": {
      const e = regSpan(ec, node.tag, node.textSpan, node.text);
      const ac: AcSeg[] | undefined =
        node.accents && node.accents.length > 0
          ? node.accents
              .map((a) => {
                const seg: AcSeg = { s: a.text, c: safeColor(a.color, "") };
                if (a.weight !== undefined) seg.w = weightCode(a.weight, false);
                if (a.link !== undefined) seg.href = safeUrl(a.link);
                return seg;
              })
              .filter((a) => a.c !== "" || a.href)
          : undefined;
      if (node.tag === "H1" || node.tag === "H2" || node.tag === "H3") {
        // Spec 3.7 heading style overrides (CLASS + SIZE/WEIGHT/…):
        // class base props first, the heading's own props win.
        const level = node.tag === "H1" ? 1 : node.tag === "H2" ? 2 : 3;
        const hProps = node.props ?? [];
        const merged = classBaseMap(hProps, sc);
        for (const p of hProps) {
          if (typeof p.value === "string" && p.name.toUpperCase() !== "CLASS") merged.set(p.name.toUpperCase(), p.value);
        }
        const ov: { sz?: number; szS?: number; wt?: number; fg?: string; al?: string; mt?: number; mb?: number; fnt?: string } = {};
        const size = merged.get("SIZE");
        if (size) {
          const clamp = parseClamp(size);
          if (clamp) { ov.sz = clamp[2]; ov.szS = clamp[0]; }
          else if (/^-?\d+(?:\.\d+)?px$/.test(size.trim())) ov.sz = parsePx(size, 0);
        }
        const weight = merged.get("WEIGHT");
        if (weight) ov.wt = weightCode(weight, true);
        const color = merged.get("COLOR");
        if (color) { const c = safeColor(color, ""); if (c) ov.fg = c; }
        const align = merged.get("ALIGN");
        if (align) ov.al = align.trim().toLowerCase();
        const mt = merged.get("MARGINTOP");
        if (mt && /^-?\d+(?:\.\d+)?px$/.test(mt.trim())) ov.mt = parsePx(mt, 0);
        const mb = merged.get("MARGINBOTTOM");
        if (mb && /^-?\d+(?:\.\d+)?px$/.test(mb.trim())) ov.mb = parsePx(mb, 0);
        const font = merged.get("FONT");
        if (font) ov.fnt = font;
        return { t: "h", l: level, x: node.text, ...(ac ? { ac } : {}), ...(e !== undefined ? { e } : {}), ...ov };
      }
      if (node.tag === "ITEM") return { t: "li", x: node.text, ...(ac ? { ac } : {}), ...(e !== undefined ? { e } : {}) };
      if (node.tag === "CODE") {
        // CODE style overrides: class base SIZE, MOBILE variant
        // SIZE (szS), own SIZE prop wins; clamp min feeds szS.
        const cProps = node.props ?? [];
        const cMerged = classBaseMap(cProps, sc);
        for (const p of cProps) {
          if (typeof p.value === "string" && p.name.toUpperCase() !== "CLASS") cMerged.set(p.name.toUpperCase(), p.value);
        }
        const cov: { sz?: number; szS?: number } = {};
        const cSize = cMerged.get("SIZE");
        if (cSize) {
          const clamp = parseClamp(cSize);
          if (clamp) { cov.sz = clamp[2]; cov.szS = clamp[0]; }
          else if (/^-?\d+(?:\.\d+)?px$/.test(cSize.trim())) cov.sz = parsePx(cSize, 0);
        }
        const mobSize = classVariantMap(cProps, sc, "mobile").get("SIZE");
        if (mobSize && /^-?\d+(?:\.\d+)?px$/.test(mobSize.trim())) cov.szS = parsePx(mobSize, 0);
        return { t: "code", x: node.text, ...(node.codeTitle ? { title: node.codeTitle } : {}), ...(node.highlight ? { hl: 1 } : {}), ...(e !== undefined ? { e } : {}), ...cov };
      }
      if (node.tag === "TEXT") return { t: "p", x: node.text, tx: 1, ...(ac ? { ac } : {}), ...(e !== undefined ? { e } : {}) };
      // CELL outside a table ROW (KL3020 upstream) falls back to text.
      return { t: "p", x: node.text, ...(ac ? { ac } : {}), ...(e !== undefined ? { e } : {}) };
    }
    case "Container": {
      if (node.tag === "CAROUSEL") {
        // Content slides (DIV/SECTION) and BIND rows (reviews
        // carousel) have no canvas slide scene: render them as a
        // stacked box so the content, mirror and live-binding
        // proof all survive on the canvas target. Arrows/dots are
        // an html-target feature; canvas shows every card.
        if (node.children.some((c) => c.kind !== "Slide")) {
          const st = boxStyle("CAROUSEL", node.props ?? [], sc);
          const box: SceneNode = {
            t: "box",
            k: "stack",
            c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
            ...(st ? { st } : {}),
          };
          attachIx(box, node.props ?? [], xc);
          return box;
        }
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
            const nm = propString(slide.props, "NAME");
            if (nm) out.nm = nm;
            const rs = propString(slide.props, "RESULT");
            if (rs) out.rs = rs;
            const dt = propString(slide.props, "DATE");
            if (dt) out.dt = dt;
            const tg = propString(slide.props, "TAG");
            if (tg) out.tg = tg;
            const capProp = slide.props.find((p) => p.name.toUpperCase() === "CAPTION");
            if (capProp && typeof capProp.value === "string") {
              const e = regSpan(ec, "SLIDE", capProp.valueSpan, caption);
              if (e !== undefined) out.e = e;
            }
            attachAsset(out, out.src, xc);
            return out;
          });
        const visibleRaw =
          propString(node.props ?? [], "VISIBLE") ??
          propString(sc.rules.get("CAROUSEL") ?? [], "VISIBLE");
        const pv = Math.min(4, Math.max(1, parseInt(visibleRaw ?? "1", 10) || 1));
        if (st?.img) attachAsset(st, st.img, xc);
        // Peek lives on the car node (verify marker); drop it from
        // the style copy so the scene carries it exactly once.
        const carSt = st ? { ...st } : undefined;
        if (carSt) delete carSt.peek;
        const car: SceneNode = {
          t: "car",
          slides,
          ...((propString(node.props ?? [], "FOCUSRING") ?? "").trim().toLowerCase() === "always" ? { focA: 1 } : {}),
          h: st?.hpx ?? 0,
          pv,
          ...(carSt && Object.keys(carSt).length > 0 ? { st: carSt } : {}),
          ...(st?.peek ? { peek: 1 as const } : {}),
        };
        attachIx(car, node.props ?? [], xc);
        return car;
      }
      if (node.tag === "COLUMNS") {
        const st = boxStyle("COLUMNS", node.props ?? [], sc);
        if (st?.img) attachAsset(st, st.img, xc);
        const box: SceneNode = {
          t: "box",
          k: "columns",
          c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
          ...(st ? { st } : {}),
        };
        attachIx(box, node.props ?? [], xc);
        return box;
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
          attachIx(table, node.props ?? [], xc);
          return table;
        }
        // Legacy v1.0 table without ROW children: stacked content.
        const legacy: SceneNode = { t: "box", k: "stack", c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)) };
        attachIx(legacy, node.props ?? [], xc);
        return legacy;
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
      if (st?.img) attachAsset(st, st.img, xc);
      const box: SceneNode = {
        t: "box",
        k,
        c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
        ...(st ? { st } : {}),
      };
      attachIx(box, node.props ?? [], xc);
      if (box.t === "box") {
        attachFx(box, node);
        // Spec 3.11 card click: DIV ONCLICK rides the box scene.
        const onclick = propString(node.props ?? [], "ONCLICK");
        if (onclick && node.tag === "DIV") {
          const action = parseClickAction(onclick);
          if (action) box.ix = clickActionAttr(action);
        }
      }
      return box;
    }
    case "Effect": {
      // Spec 3.11: effects ride their host box's fx payload
      // (attachFx); the node itself occupies no layout space.
      return { t: "spacer", h: 0 };
    }
    case "Form": {
      const formClass = classBaseMap(node.props ?? [], sc);
      const colsRaw = propString(node.props ?? [], "COLUMNS") ?? formClass.get("COLUMNS");
      const gapRaw = propString(node.props ?? [], "GAP") ?? formClass.get("GAP");
      const config = formConfig(node);
      const wizard = propTruthy(node.props ?? [], "STEPS");
      const form: SceneNode = {
        t: "form",
        title: node.title ?? "",
        c: (wizard
          ? node.children.filter((c) => c.kind !== "FormStep")
          : node.children
        ).map((c) => sceneNode(c, true, registry, ec, sc, dc, pc, xc)),
        ...(wizard
          ? {
              wiz: 1 as const,
              steps: node.children
                .filter((c) => c.kind === "FormStep")
                .map((c) => ({
                  label: c.kind === "FormStep" ? c.label : "",
                  c: c.kind === "FormStep"
                    ? c.children.map((x) => sceneNode(x, true, registry, ec, sc, dc, pc, xc))
                    : [],
                })),
              prevL: propString(node.props ?? [], "PREVLABEL") ?? "Previous",
              nextL: propString(node.props ?? [], "NEXTLABEL") ?? "Next",
            }
          : {}),
        ...(colsRaw !== undefined ? { cols: Math.min(2, Math.max(1, parseInt(colsRaw, 10) || 1)) } : {}),
        ...(gapRaw !== undefined ? { gap: parsePx(gapRaw, 16) } : {}),
        ...((config.endpoint ?? config.destinations[0]?.endpoint)
          ? {
              act: config.endpoint ?? (config.destinations[0]?.endpoint as string),
              ...(config.key ? { key: config.key } : {}),
              ...(config.subject ? { subj: config.subject } : {}),
              ok: config.success,
              err: config.error,
              ...(config.configured ? { cfg: 1 as const } : {}),
              ...(config.taintMode && config.destinations.length > 0
                ? {
                    dst: config.destinations.map((d) => ({
                      n: d.name,
                      u: d.endpoint,
                      f: d.fields,
                      ...(d.web3forms ? { w: 1 as const } : {}),
                    })),
                  }
                : {}),
            }
          : {}),
      };
      attachIx(form, node.props ?? [], xc);
      return form;
    }
    case "Bind": {
      // Live-Data binding (spec 3.12): snapshot rows become
      // stack boxes (mirror/tokens/layout read them); the
      // template row rides along for the runtime rebuild.
      const binding = xc.live.get(node);
      const buildRow = (children: BodyNode[]): SceneNode => ({
        t: "box",
        k: "stack",
        c: children.map((c) => sceneNode(c, false, registry, ec, sc, dc, pc, xc)),
      });
      const snapshot = binding?.snapshot ?? [];
      const bind: Extract<SceneNode, { t: "bind" }> = {
        t: "bind",
        table: node.table,
        bid: binding?.id ?? `bind-${node.table}`,
        c:
          snapshot.length > 0
            ? snapshot.map((row) => buildRow(substituteTemplate(node.template, row)))
            : node.fallback !== undefined && node.fallback.length > 0
              ? [buildRow(node.fallback)]
              : [{ t: "p", x: binding?.emptyText ?? "" }],
      };
      if (binding !== undefined) {
        bind.rows = snapshot;
        bind.f = binding.fields.map((f: LiveFieldSpec) => ({
          n: f.name,
          ty: f.type,
          rq: f.required,
          ...(f.choices ? { ch: f.choices } : {}),
        }));
      }
      if (binding?.live) {
        bind.tpl = node.template.map((c) => sceneNode(c, false, registry, undefined, sc, dc, pc, xc));
        bind.lv = {
          u: binding.readUrl ?? "",
          ...(binding.anonKey ? { k: binding.anonKey } : {}),
          f: binding.fields.map((f: LiveFieldSpec) => ({
            n: f.name,
            ty: f.type,
            rq: f.required,
            ...(f.choices ? { ch: f.choices } : {}),
          })),
          rf: binding.refreshSec,
          em: binding.emptyText,
        };
      }
      attachIx(bind, node.props, xc);
      return bind;
    }
    case "DataTable":
    case "DataForm":
    case "DataStats": {
      const table = dc.get(node.table);
      const fields = table?.fields ?? [];
      const isForm = node.kind === "DataForm";
      const submit = isForm ? effectiveSubmitMode(node, table) : undefined;
      const liveProp = node.props.find((p) => p.name === "LIVE");
      const live =
        liveProp !== undefined &&
        (liveProp.value === true ||
          (typeof liveProp.value === "string" && liveProp.value.trim().toUpperCase() === "TRUE"));
      const rowcall = node.props.find((p) => p.name === "ROWCALL");
      const filter = node.props.find((p) => p.name === "FILTER");
      // Spec 3.8 view query props.
      const join = node.props.find((p) => p.name === "JOIN");
      const pageProp = node.props.find((p) => p.name === "PAGE");
      const searchProp = node.props.find((p) => p.name === "SEARCH");
      const sortProp = node.props.find((p) => p.name === "SORT");
      const joinPairs =
        join && typeof join.value === "string"
          ? join.value.split(",").map((s) => s.trim()).filter((s) => s !== "")
          : [];
      const formFields = isForm ? fields.filter((f) => !f.owner) : fields;
      // DATASTATS (spec 3.8): stat labels/keys mirror dataViewLabels.
      const isStats = node.kind === "DataStats";
      const truthyProp = (name: string): boolean => {
        const p = node.props.find((prop) => prop.name === name);
        return p !== undefined && (p.value === true || (typeof p.value === "string" && p.value.trim().toUpperCase() === "TRUE"));
      };
      const sumProp = node.props.find((p) => p.name === "SUM");
      const sumFields =
        sumProp && typeof sumProp.value === "string"
          ? sumProp.value.split(",").map((s) => s.trim()).filter((s) => s !== "")
          : [];
      const statKeys: string[] = [
        ...(truthyProp("COUNT") ? ["count"] : []),
        ...sumFields.map((f) => `sum:${f}`),
        ...(truthyProp("RECENT") ? ["recent"] : []),
      ];
      const statLabels = dataViewLabels(node, table).slice(2, -1);
      const backendMark =
        table?.backend === "supabase" ? "supabase" : table?.backend === "mysql" || table?.backend === "postgres" ? "sql" : undefined;
      return {
        t: "data",
        table: node.table,
        view: isStats ? "stats" : isForm ? "form" : "table",
        title: dataViewTitle(node),
        note: dataViewNote(node, table),
        labels: isStats
          ? statLabels
          : [
              ...formFields.map((f) => labelFor(f.name)),
              ...(isForm ? [] : joinPairs.map((pair) => joinHeaderLabel(pair))),
            ],
        fields: isStats
          ? []
          : formFields.map((f) => ({
              n: f.name,
              ty: f.type,
              rq: f.required ? 1 : 0,
              ...(f.relation !== undefined ? { rl: f.relation } : {}),
            })),
        tail: isStats ? DATA_STRINGS.loadingStats : isForm ? dataFormButton(node) : DATA_STRINGS.loading,
        ...(backendMark ? { be: backendMark } : {}),
        ...(isStats && sumFields.length > 0 ? { sm: sumFields.join(",") } : {}),
        ...(isStats ? { sk: statKeys } : {}),
        ...(!isForm && dataViewEditable(node) ? { ed: 1 as const } : {}),
        ...(submit ? { sub: submit } : {}),
        ...(live ? { lv: 1 as const } : {}),
        ...(rowcall && typeof rowcall.value === "string"
          ? { rc: rowcall.value, rcl: rowCallLabel(node) }
          : {}),
        ...(filter && typeof filter.value === "string" ? { fl: filter.value } : {}),
        ...(joinPairs.length > 0 ? { jn: joinPairs.join(",") } : {}),
        ...(pageProp && typeof pageProp.value === "string" && pageProp.value.trim() !== ""
          ? { pg: pageProp.value.trim() }
          : {}),
        ...(searchProp && typeof searchProp.value === "string" && searchProp.value.trim() !== ""
          ? { sr: searchProp.value }
          : {}),
        ...(sortProp && typeof sortProp.value === "string" && sortProp.value.trim() !== ""
          ? { so: sortProp.value }
          : {}),
        h: isStats ? 300 : isForm ? 210 + formFields.length * 88 : 560,
      };
    }
    case "Call": {
      const prm: Record<string, string> = {};
      for (const p of node.props) prm[p.name.toLowerCase()] = String(p.value);
      return {
        t: "data",
        table: "",
        view: "call",
        title: "",
        note: "",
        labels: [],
        fields: [],
        tail: callLabel(node),
        act: node.action,
        ...(Object.keys(prm).length > 0 ? { prm } : {}),
        h: 64,
      };
    }
    case "PayButton": {
      const linkProp = node.props.find((p) => p.name === "LINK");
      const amountProp = node.props.find((p) => p.name === "AMOUNT");
      const orderProp = node.props.find((p) => p.name === "ORDER");
      const payments = pc;
      const fallback =
        typeof linkProp?.value === "string" && linkProp.value !== ""
          ? linkProp.value
          : (payments[0]?.links.find((l) => l.amount === "")?.url ?? payments[0]?.links[0]?.url ?? "#");
      return {
        t: "data",
        table: "",
        view: "pay",
        title: "",
        note: "",
        labels: [],
        fields: [],
        tail: payLabel(node),
        href: fallback,
        ...(typeof linkProp?.value === "string" && linkProp.value !== "" ? { pl: linkProp.value } : {}),
        ...(typeof amountProp?.value === "string" ? { pa: amountProp.value } : {}),
        ...(typeof orderProp?.value === "string" ? { po: orderProp.value } : {}),
        h: 64,
      };
    }
    case "Shop": {
      const config = shopConfigFromNode(node);
      const rows = Math.max(1, Math.ceil(config.products.length / 3));
      return {
        t: "data",
        table: "",
        view: "shop",
        title: "",
        note: "",
        labels: shopVisibleTokens(config),
        fields: [],
        tail: "",
        shopHtml: renderShopHtml(config),
        h: 240 + rows * 360 + 720,
      };
    }
    case "Custom": {
      // CUSTOM code never executes on canvas: a labelled
      // placeholder box reserving the block's height. The label is
      // the same visible/mirror token as the HTML iframe fallback.
      const box: SceneNode = {
        t: "box",
        k: "stack",
        custom: node.name,
        aria: customTitle(node),
        st: { bg: "#F3F4F6", bd: "1px dashed #9CA3AF", rad: 8, pt: 16, pr: 16, pb: 16, pl: 16 },
        c: [
          { t: "p", x: customFallbackLabel(node) },
          { t: "spacer", h: Math.max(0, customHeightPx(node) - 64) },
        ],
      };
      return box;
    }
    case "Agent": {
      // AGENT never acts on canvas: the same labelled card as HTML.
      const task = agentTaskFromProps(node.name, node.props);
      const box: SceneNode = {
        t: "box", k: "stack", aria: task.label,
        st: { bg: "#F3F4F6", bd: "1px solid #D0D7E3", rad: 12, pt: 16, pr: 16, pb: 16, pl: 16 },
        c: [{ t: "p", x: agentVisibleLabel(task) }],
      };
      return box;
    }
    case "Tabs": {
      xc.tabs += 1;
      const id = propString(node.props, "ID") ?? autoWidgetId("tabs", xc.tabs);
      const activeRaw = parseInt(propString(node.props, "ACTIVE") ?? "1", 10);
      const act = Number.isInteger(activeRaw)
        ? Math.min(node.tabs.length, Math.max(1, activeRaw)) - 1
        : 0;
      const autoRaw = propString(node.props, "AUTO");
      const autoMs = autoRaw !== undefined && /^\d+$/.test(autoRaw.trim()) ? Number(autoRaw.trim()) : undefined;
      const tabs: SceneNode = {
        t: "tabs",
        id,
        tabs: node.tabs.map((tab) => ({
          label: tab.label,
          c: tab.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
        })),
        act: Math.max(0, act),
        ...(autoMs !== undefined ? { auto: autoMs } : {}),
      };
      attachIx(tabs, node.props.filter((p) => p.name.toUpperCase() !== "ID"), xc);
      if (xc.ix.initiallyHidden.has(id)) tabs.hid = 1;
      return tabs;
    }
    case "Playground": {
      // Spec 3.9 canvas fallback: the interactive editor is an HTML
      // feature; canvas shows the presets as code samples with a
      // note. Scene and mirror carry identical text.
      const children: SceneNode[] = [
        { t: "p", x: "Live playground: edit the Kelik source and the compiled page updates as you type. The interactive editor runs on the HTML target; the presets are below." },
        ...node.presets.map((p): SceneNode => ({ t: "code", x: p.code, title: p.label, hl: 1 })),
      ];
      const box: SceneNode = { t: "box", k: "stack", c: children };
      attachIx(box, node.props.filter((p) => p.name.toUpperCase() !== "ID"), xc);
      return box;
    }
    case "Accordion": {
      xc.acc += 1;
      const id = propString(node.props, "ID") ?? autoWidgetId("accordion", xc.acc);
      const openRaw = parseInt(propString(node.props, "OPEN") ?? "0", 10);
      const open = Number.isInteger(openRaw) && openRaw >= 1
        ? Math.min(node.items.length, openRaw) - 1
        : -1;
      const acc: SceneNode = {
        t: "acc",
        id,
        items: node.items.map((item) => ({
          title: item.title,
          c: item.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
        })),
        ...(propTruthy(node.props, "MULTI") ? { multi: 1 as const } : {}),
        open,
      };
      attachIx(acc, node.props.filter((p) => p.name.toUpperCase() !== "ID"), xc);
      if (xc.ix.initiallyHidden.has(id)) acc.hid = 1;
      return acc;
    }
    case "Modal": {
      const modal: SceneNode = {
        t: "modal",
        id: node.id,
        title: propString(node.props, "TITLE") ?? node.id,
        close: propString(node.props, "CLOSE") ?? "Close",
        c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
      };
      attachIx(modal, node.props, xc);
      return modal;
    }
    case "Countdown": {
      const label = propString(node.props, "LABEL") ?? "";
      const ms = parseCountdownTarget(node.target);
      const fallback = ms === null ? node.target : countdownFallbackDate(ms);
      const dyn: SceneNode = {
        t: "dyn",
        k: "count",
        target: node.target,
        label,
        done: propString(node.props, "DONE") ?? "Countdown finished",
        fb: label ? `${label} ${fallback}` : fallback,
      };
      attachIx(dyn, node.props, xc);
      return dyn;
    }
    case "OpenHours": {
      const hours = propString(node.props, "HOURS") ?? "";
      const dyn: SceneNode = {
        t: "dyn",
        k: "hours",
        hours,
        open: propString(node.props, "OPEN") ?? "Open now",
        closed: propString(node.props, "CLOSED") ?? "Closed",
        fb: `Opening hours: ${hours}`,
      };
      attachIx(dyn, node.props, xc);
      return dyn;
    }
    case "LiveContent": {
      // Canvas draws the static snapshot; the live fetch fills
      // the HTML target's article (canvas has no DOM hook).
      const title = propString(node.props, "TITLE") ?? "";
      const excerpt = propString(node.props, "EXCERPT") ?? "";
      const bodyText = propString(node.props, "BODY") ?? "";
      const photo = propString(node.props, "PHOTO") ?? "";
      const children: SceneNode[] = [{ t: "h", l: 2, x: title }];
      if (excerpt) children.push({ t: "p", x: excerpt });
      if (bodyText) children.push({ t: "p", x: bodyText });
      if (photo) {
        children.push({
          t: "img", src: photo,
          alt: propString(node.props, "ALT") ?? title, w: 1200, h: 675,
        });
      }
      const box: SceneNode = { t: "box", k: "section", c: children };
      attachIx(box, node.props, xc);
      return box;
    }
    case "Counter": {
      const decimals = counterDecimals(node);
      const prefix = propString(node.props, "PREFIX") ?? "";
      const suffix = propString(node.props, "SUFFIX") ?? "";
      const durRaw = propString(node.props, "DURATION");
      const dyn: SceneNode = {
        t: "dyn",
        k: "counter",
        v: Number(node.value) || 0,
        dec: decimals,
        pre: prefix,
        suf: suffix,
        dur: durRaw !== undefined && /^\d+$/.test(durRaw.trim()) ? Number(durRaw.trim()) : 1600,
        label: propString(node.props, "LABEL") ?? "",
        fb: `${prefix}${counterFinalText(node.value, decimals)}${suffix}`,
      };
      attachIx(dyn, node.props, xc);
      return dyn;
    }
    case "Steps": {
      const steps: SceneNode = {
        t: "steps",
        items: node.items.map((item) => ({
          title: item.title,
          c: item.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
        })),
      };
      attachIx(steps, node.props, xc);
      return steps;
    }
    case "Mosaic": {
      const mosaic: SceneNode = {
        t: "mosaic",
        tiles: node.tiles.map((tile) => {
          const out: {
            src: string;
            alt: string;
            cap: string;
            vars?: [string, number][];
            nw?: number;
            nh?: number;
          } = {
            src: safeUrl(propString(tile.props, "SOURCE") ?? propString(tile.props, "SRC") ?? ""),
            alt: propString(tile.props, "ALT") ?? "",
            cap: propString(tile.props, "CAPTION") ?? "",
          };
          attachAsset(out, out.src, xc);
          return out;
        }),
      };
      attachIx(mosaic, node.props, xc);
      return mosaic;
    }
    case "Consent": {
      const privacy = propString(node.props, "PRIVACYURL");
      const consent: SceneNode = {
        t: "consent",
        text:
          propString(node.props, "TEXT") ??
          "We use cookies to improve this website and measure visits. You can accept or refuse analytics cookies.",
        accept: propString(node.props, "ACCEPT") ?? "Accept",
        refuse: propString(node.props, "REFUSE") ?? "Refuse",
        ...(privacy ? { privacy: safeUrl(privacy) } : {}),
        c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
      };
      attachIx(consent, node.props, xc);
      return consent;
    }
    case "BackToTop": {
      const top: SceneNode = {
        t: "top",
        label: propString(node.props, "LABEL") ?? "Back to top",
      };
      attachIx(top, node.props, xc);
      return top;
    }
    case "FormStep": {
      // Outside a wizard form (semantic KL3113 upstream): stack
      // the children so codegen never drops content.
      const box: SceneNode = {
        t: "box",
        k: "stack",
        c: node.children.map((c) => sceneNode(c, inForm, registry, ec, sc, dc, pc, xc)),
      };
      return box;
    }
    case "Include":
    case "Slot":
    case "Pages":
      // Expansion removes these before codegen; render nothing if
      // one survives (semantic analysis reports KL3038/KL3039).
      return { t: "spacer", h: 0 };
    default:
      // Prop blocks (Image/Link/Button/Input/Video/Slide) render here.
      if (
        node.kind === "Image" ||
        node.kind === "Link" ||
        node.kind === "Button" ||
        node.kind === "Input" ||
        node.kind === "Video" ||
        node.kind === "Slide" ||
        node.kind === "Audio"
      ) {
        return scenePropBlock(node, inForm, ec, sc, xc);
      }
      return { t: "spacer", h: 0 };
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
  /** Spec 3.4: font family override (e.g. a display face for headings). */
  f?: string;
  /** Spec 3.4: fluid size clamp [minPx, vw, maxPx]. */
  cl?: [number, number, number];
  /** Spec 3.4: letter-spacing em factor (scales with size). */
  lse?: number;
  /** Spec 3.4: outline-only text stroke ("2px #0b4fc0"). */
  stk?: string;
  /** Spec 3.4 coverage: italic, small-size override, nowrap, ellipsis. */
  it?: number;
  szS?: number;
  nwr?: number;
  ell?: number;
  hide?: string;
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
  /** FOOTER band (spec 3.10.1); absent when no FOOTER rule paints one. */
  ftrBg?: string;
  ftrFg?: string;
  /** SIDEBAR column. */
  sbBg: string;
  sbFg: string;
  sbW: number;
  /** Spec 3.4: content-column side gutter (px; default 24). */
  gut: number;
  /** Spec 3.4: trailing box spacing (px); -1 = legacy rhythm. */
  spc: number;
  /** Spec 3.4 LINK rule metrics (nav links + plain link rows). */
  linkS: number;
  linkW: number;
  linkLh: number;
  linkMb: number;
  /** Spec 3.4 LINK UNDERLINE: 1 = underline plain links (legacy), 0 = none. */
  linkU: number;
  navAct: string;
  /** Spec 3.4 HEADER rule: fixed band height (0 = auto), bottom border, backdrop blur. */
  hdrH: number;
  hdrBd: string;
  hdrBlur: number;
  /** Spec 3.4 brand wordmark style from the HEADER rule. */
  brand: { s: number; lh: number; ls: number; lse: number; w: number; f: string };
  /** Spec 3.4 CALLBAR metrics. */
  cbR: number;
  cbS: number;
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
  const globalTr = transformCode(propString(global, "TRANSFORM"));

  const textStyle = (
    selector: string,
    size: number,
    bold: boolean,
    mt: number,
    mb: number,
  ): TextStyle => {
    const lsParts =
      ruleProp(selector, "LETTERSPACING") !== undefined
        ? parseSpacingParts(ruleProp(selector, "LETTERSPACING"))
        : parseSpacingParts(propString(global, "LETTERSPACING"));
    const cl = parseClamp(ruleProp(selector, "SIZE"));
    const font = ruleProp(selector, "FONT");
    const stk = ruleProp(selector, "STROKE");
    return {
      s: cl ? cl[2] : parsePx(ruleProp(selector, "SIZE"), size),
      c: safeColor(ruleProp(selector, "COLOR"), fg),
      a: safeAlign(ruleProp(selector, "ALIGN") ?? align),
      lh: parseLineHeight(ruleProp(selector, "LINEHEIGHT"), globalLh),
      ls: lsParts.px,
      ...(lsParts.em !== 0 ? { lse: lsParts.em } : {}),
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
      ...(font ? { f: safeFont(font) } : {}),
      ...(cl ? { cl } : {}),
      ...(stk && /^[0-9.]+px\s+(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s/]+\)|[a-zA-Z]+)$/.test(stk.trim())
        ? { stk: stk.trim() }
        : {}),
      ...((ruleProp(selector, "FONTSTYLE") ?? "").trim().toLowerCase() === "italic" ? { it: 1 } : {}),
      ...(ruleProp(selector, "SIZESMALL") !== undefined
        ? { szS: parsePx(ruleProp(selector, "SIZESMALL"), 0) || undefined }
        : {}),
      ...((ruleProp(selector, "NOWRAP") ?? "").trim().toLowerCase() === "true" ? { nwr: 1 } : {}),
      ...((ruleProp(selector, "ELLIPSIS") ?? "").trim().toLowerCase() === "true" ? { ell: 1 } : {}),
      ...(["small", "mid"].includes((ruleProp(selector, "HIDE") ?? "").trim().toLowerCase())
        ? { hide: (ruleProp(selector, "HIDE") ?? "").trim().toLowerCase() }
        : {}),
    };
  };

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
    // Footer band colours ride in the theme only when a FOOTER
    // rule paints one — zero byte cost otherwise (spec 3.10.1).
    ...(ruleProp("FOOTER", "BACKGROUND")
      ? {
          ftrBg: safeBackground(ruleProp("FOOTER", "BACKGROUND"), ""),
          ftrFg: safeColor(ruleProp("FOOTER", "COLOR"), fg),
        }
      : {}),
    sbBg: safeColor(ruleProp("SIDEBAR", "BACKGROUND"), "#E7E9EB"),
    sbFg: safeColor(ruleProp("SIDEBAR", "COLOR"), fg),
    sbW: Math.min(420, Math.max(160, parsePx(ruleProp("SIDEBAR", "WIDTH"), 250))),
    gut: propString(global, "GUTTER") !== undefined
      ? Math.min(80, Math.max(0, parsePxSigned(propString(global, "GUTTER"), 24)))
      : 24,
    spc: propString(global, "SPACING") !== undefined
      ? Math.max(0, parsePx(propString(global, "SPACING"), 0))
      : -1,
    linkS: parsePx(ruleProp("LINK", "SIZE"), base),
    linkW: weightCode(ruleProp("LINK", "WEIGHT"), false),
    linkLh: parseLineHeight(ruleProp("LINK", "LINEHEIGHT"), globalLh),
    linkMb: ruleProp("LINK", "MARGINBOTTOM") !== undefined
      ? parsePxSigned(ruleProp("LINK", "MARGINBOTTOM"), 0)
      : -1,
    linkU: (ruleProp("LINK", "UNDERLINE") ?? "").trim().toLowerCase() === "false" ? 0 : 1,
    navAct: safeColor(ruleProp("LINK", "ACTIVEBACKGROUND"), ""),
    hdrH: parsePx(ruleProp("HEADER", "HEIGHT"), 0),
    hdrBd: (() => {
      const bd = ruleProp("HEADER", "BORDERBOTTOM") ?? ruleProp("HEADER", "BORDER");
      return bd && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(bd.trim()) ? bd.trim() : "";
    })(),
    hdrBlur: parsePx(ruleProp("HEADER", "BLUR"), 0),
    brand: (() => {
      const lsParts = parseSpacingParts(ruleProp("HEADER", "LETTERSPACING"));
      return {
        s: parsePx(ruleProp("HEADER", "SIZE"), Math.round(base * 1.3)),
        lh: parseLineHeight(ruleProp("HEADER", "LINEHEIGHT"), 1.15),
        ls: lsParts.px,
        lse: lsParts.em,
        w: weightCode(ruleProp("HEADER", "WEIGHT"), true),
        f: ruleProp("HEADER", "FONT") ? safeFont(ruleProp("HEADER", "FONT")) : "",
      };
    })(),
    cbR: parsePx(ruleProp("CALLBAR", "RADIUS"), 14),
    cbS: parsePx(ruleProp("CALLBAR", "SIZE"), base),
  };
}

/* ------------------------------------------------------------------ */
/* Semantic text mirror (identical strings, same order)                */
/* ------------------------------------------------------------------ */

interface MirrorContext {
  /** Deterministic counter for mirror form-field ids. */
  field: number;
  /** Image counter: first mirror image loads eagerly (spec 3.6). */
  img: number;
  /** Element ids that start hidden (for toggle aria-expanded). */
  hidden: Set<string>;
}

/** Spec 3.6 interaction attributes for mirror elements. */
function mirrorIx(node: IxFields, includeId = true): string {
  let out = "";
  if (includeId && node.id) out += ` id="${escapeAttr(node.id)}"`;
  if (node.rev) out += ` data-reveal="${escapeAttr(node.rev)}"`;
  if (node.sif) {
    const json = JSON.stringify({ field: node.sif[0], op: node.sif[1], value: node.sif[2] });
    out += ` data-showif="${escapeAttr(json)}"`;
  }
  if (node.aria) out += ` aria-label="${escapeAttr(node.aria)}"`;
  return out;
}

function mirrorSrcset(vars: [string, number][] | undefined): string {
  if (!vars || vars.length === 0) return "";
  const srcset = vars.map(([src, w]) => `${src} ${w}w`).join(", ");
  return ` srcset="${escapeAttr(srcset)}" sizes="(max-width: 760px) 100vw, (max-width: 1200px) 80vw, 1140px"`;
}

/** Mirror text with accent links/weights (spec 3.4); colour-only accents stay plain. */
function mirrorRich(text: string, ac: AcSeg[] | undefined): string {
  if (!ac || ac.length === 0) return escapeHtml(text).replace(/\n/g, "<br>");
  let out = "";
  let cursor = 0;
  for (const seg of ac) {
    const at = text.indexOf(seg.s, cursor);
    if (at < 0) continue;
    out += escapeHtml(text.slice(cursor, at));
    let inner = escapeHtml(seg.s);
    if (seg.w !== undefined && seg.w !== 0) inner = `<strong>${inner}</strong>`;
    if (seg.href) inner = `<a href="${escapeAttr(seg.href)}">${inner}</a>`;
    out += inner;
    cursor = at + seg.s.length;
  }
  out += escapeHtml(text.slice(cursor));
  return out.replace(/\n/g, "<br>");
}

function mirrorNode(node: SceneNode, ctx: MirrorContext): string {
  switch (node.t) {
    case "bind":
      // Live-Data (spec 3.12): the mirror carries the snapshot
      // rows — the freshness contract's static side.
      return `<div>${node.c.map((c) => mirrorNode(c, ctx)).join("")}</div>`;
    case "h":
      return `<h${node.l}>${mirrorRich(node.x, node.ac)}</h${node.l}>`;
    case "p":
      return `<p>${mirrorRich(node.x, node.ac)}</p>`;
    case "li":
      return `<li>${mirrorRich(node.x, node.ac)}</li>`;
    case "a":
      return node.act
        ? `<a href="${escapeAttr(node.href)}" aria-current="page"${mirrorIx(node)}>${escapeHtml(node.x)}</a>`
        : `<a href="${escapeAttr(node.href)}"${mirrorIx(node)}>${escapeHtml(node.x)}</a>`;
    case "code":
      return `${node.title ? `<p>${escapeHtml(node.title)}</p>` : ""}<pre>${escapeHtml(node.x)}</pre>`;
    case "table": {
      const rows = node.rows
        .map((cells, ri) => {
          const tag = ri === 0 ? "th" : "td";
          return `<tr>${cells.map((c) => `<${tag}>${escapeHtml(c)}</${tag}>`).join("")}</tr>`;
        })
        .join("");
      return `<table${mirrorIx(node)}>${rows}</table>`;
    }
    case "btn": {
      let attrs = mirrorIx(node);
      if (node.ix) {
        attrs += ` data-kelik-onclick="${escapeAttr(node.ix)}"`;
        const colon = node.ix.indexOf(":");
        const verb = colon < 0 ? node.ix : node.ix.slice(0, colon);
        const arg = colon < 0 ? "" : node.ix.slice(colon + 1);
        if (arg && (verb === "TOGGLE" || verb === "SHOW" || verb === "HIDE" || verb === "CLOSE")) {
          attrs += ` aria-controls="${escapeAttr(arg)}"`;
        }
        if (verb === "TOGGLE" || verb === "SHOW") attrs += ` aria-expanded="${ctx.hidden.has(arg) ? "false" : "true"}"`;
        if (verb === "HIDE") attrs += ` aria-expanded="true"`;
        if (verb === "OPEN" && arg) attrs += ` aria-haspopup="dialog" aria-controls="${escapeAttr(arg)}"`;
      }
      return `<button type="${node.sub ? "submit" : "button"}"${attrs}>${escapeHtml(node.x)}</button>`;
    }
    case "img": {
      ctx.img += 1;
      let html = `<img src="${escapeAttr(node.src)}" alt="${escapeAttr(node.alt)}"${mirrorIx(node)}${mirrorSrcset(node.vars)}`;
      const mw = node.w || node.nw;
      const mh = node.h || node.nh;
      if (mw) html += ` width="${mw}"`;
      if (mh) html += ` height="${mh}"`;
      html += ctx.img === 1 ? ` loading="eager"` : ` loading="lazy"`;
      return html + ">";
    }
    case "in": {
      ctx.field += 1;
      const id = node.id ?? `kelik-f-${ctx.field}`;
      const label = `<label for="${escapeAttr(id)}">${escapeHtml(node.lab ?? node.name)}</label>`;
      const fieldAttr = ` data-kelik-field="${escapeAttr(fieldSlug(node.name))}"`;
      const wrap = (inner: string): string =>
        node.sif ? `<div${mirrorIx(node, false)}>${inner}</div>` : inner;
      if (node.type === "PILLS") {
        const pills = (node.opts ?? [])
          .map(
            (o) =>
              `<label><input type="checkbox" name="${escapeAttr(fieldSlug(node.name))}" value="${escapeAttr(o)}"${fieldAttr}${node.req ? ` data-required="1"` : ""}>${escapeHtml(o)}</label>`,
          )
          .join("");
        return wrap(`<fieldset${node.req ? ` data-required="1"` : ""}><legend>${escapeHtml(node.lab ?? node.name)}</legend>${pills}</fieldset>`);
      }
      if (node.type === "SELECT") {
        const opts = (node.opts ?? [])
          .map((o) => `<option>${escapeHtml(o)}</option>`)
          .join("");
        const prompt = node.ph ? `<option value="">${escapeHtml(node.ph)}</option>` : "";
        return wrap(`${label}<select id="${escapeAttr(id)}"${fieldAttr}${node.req ? " required" : ""}>${prompt}${opts}</select>`);
      }
      if (node.type === "TEXTAREA") {
        return wrap(`${label}<textarea id="${escapeAttr(id)}"${fieldAttr}${node.ph ? ` placeholder="${escapeAttr(node.ph)}"` : ""}${node.req ? " required" : ""}></textarea>`);
      }
      let html = `${label}<input id="${escapeAttr(id)}" type="${escapeAttr(node.type.toLowerCase())}"${fieldAttr}`;
      if (node.ph) html += ` placeholder="${escapeAttr(node.ph)}"`;
      if (node.req) html += " required";
      return wrap(html + ">");
    }
    case "vid": {
      if (node.aud) {
        return `<p${mirrorIx(node)}><a href="${escapeAttr(node.src)}">Play audio: ${escapeHtml(node.title ?? "Audio")}</a></p>`;
      }
      if (node.lb) {
        const poster = node.poster
          ? `<img src="${escapeAttr(node.poster)}" alt="">`
          : "";
        return `<p${mirrorIx(node)}><a href="${escapeAttr(node.src)}">${poster}Play video: ${escapeHtml(node.title ?? "Video")}</a></p><p><button type="button">Close</button></p>`;
      }
      return `<p${mirrorIx(node)}><a href="${escapeAttr(node.src)}">Video</a></p>`;
    }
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
      // Spec 3.5: the mirror form carries the real endpoint so
      // Reader-view and no-JS submissions deliver too.
      // Always carry the delivery state: an unconfigured form must
      // say so in the mirror too (data-configured="0"), never look
      // submittable. Endpoint attrs appear when an endpoint exists.
      const dstAttr = node.dst ? ` data-destinations="${escapeAttr(JSON.stringify(node.dst))}"` : "";
      const action = node.act
        ? ` method="post" action="${escapeAttr(node.act)}" data-kelik-form data-kelik-form-id="${node.fid ?? 0}" data-endpoint="${escapeAttr(node.act)}" data-configured="${node.cfg ? "1" : "0"}"${node.key ? ` data-key="${escapeAttr(node.key)}"` : ""}${node.subj ? ` data-subject="${escapeAttr(node.subj)}"` : ""} data-success="${escapeAttr(node.ok ?? "")}" data-error="${escapeAttr(node.err ?? "")}"${dstAttr}`
        : ` data-kelik-form data-kelik-form-id="${node.fid ?? 0}" data-configured="0" data-success="${escapeAttr(node.ok ?? "")}" data-error="${escapeAttr(node.err ?? "")}"`;
      const honeypot = `<input type="checkbox" name="${HONEYPOT_FIELD}" tabindex="-1" autocomplete="off" aria-hidden="true" style="display:none">`;
      const status = `<p class="kelik-form-status" role="status" aria-live="polite" data-kelik-form-status="${node.fid ?? 0}"></p>`;
      if (node.wiz && node.steps && node.steps.length > 0) {
        const progress = `<p>Step 1 of ${node.steps.length}</p>`;
        const fieldsets = node.steps
          .map(
            (step) =>
              `<fieldset><legend>${escapeHtml(step.label)}</legend>${step.c.map((c) => mirrorNode(c, ctx)).join("")}</fieldset>`,
          )
          .join("");
        const rest = node.c.map((c) => mirrorNode(c, ctx)).join("");
        const nav = `<p><button type="button">${escapeHtml(node.prevL ?? "Previous")}</button><button type="button">${escapeHtml(node.nextL ?? "Next")}</button></p>`;
        return `<form${action}${mirrorIx(node)}>${title}${progress}${fieldsets}${rest}${nav}${honeypot}${status}</form>`;
      }
      return `<form${action}${mirrorIx(node)}>${title}${node.c.map((c) => mirrorNode(c, ctx)).join("")}${honeypot}${status}</form>`;
    }
    case "data": {
      // Kelik Data mirror (spec 3.3): the panel's static text —
      // heading, note, field labels, then the submit button (form)
      // or the loading line (table). Live records are dynamic and
      // never appear here; the note says they load from GitHub.
      if (node.view === "call") {
        return `<section><p><button type="button">${escapeHtml(node.tail)}</button></p></section>`;
      }
      if (node.view === "pay") {
        return `<section><p><a href="${escapeAttr(node.href ?? "#")}">${escapeHtml(node.tail)}</a></p></section>`;
      }
      if (node.view === "shop") {
        // Shop mirror (spec 3.17): identical compiler-rendered HTML.
        return node.shopHtml ?? "";
      }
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
                      : f.ty === "URL" || f.ty === "IMAGE"
                        ? "url"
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
          ctx.img += 1;
          const structured = [slide.nm, slide.rs, slide.dt, slide.tg].filter(Boolean);
          const caption = structured.length > 0
            ? `<figcaption>${structured.map((part) => `<p>${escapeHtml(part as string)}</p>`).join("")}</figcaption>`
            : slide.cap
              ? `<figcaption>${escapeHtml(slide.cap)}</figcaption>`
              : "";
          const dims = `${slide.nw ? ` width="${slide.nw}"` : ""}${slide.nh ? ` height="${slide.nh}"` : ""}`;
          return `<figure><img src="${escapeAttr(slide.src)}" alt="${escapeAttr(slide.alt)}"${mirrorSrcset(slide.vars)}${dims} loading="${ctx.img === 1 ? "eager" : "lazy"}">${caption}</figure>`;
        })
        .join("");
      return `<ul${mirrorIx(node)}>${figures}</ul>`;
    }
    case "tabs": {
      // WAI-ARIA tabs in the mirror: every label first (tablist),
      // then every panel — the same order sceneVisibleTokens emits.
      // Panels carry no `hidden`: Reader view shows all content.
      const labels = node.tabs
        .map((tab, i) => {
          const on = i === node.act;
          return `<button type="button" role="tab" id="${escapeAttr(node.id)}-tab-${i}" aria-selected="${on ? "true" : "false"}" aria-controls="${escapeAttr(node.id)}-panel-${i}" tabindex="${on ? "0" : "-1"}">${escapeHtml(tab.label)}</button>`;
        })
        .join("");
      const panels = node.tabs
        .map((tab, i) => {
          const panel = tab.c.map((c) => mirrorNode(c, ctx)).join("");
          return `<section role="tabpanel" id="${escapeAttr(node.id)}-panel-${i}" aria-labelledby="${escapeAttr(node.id)}-tab-${i}" tabindex="0">${panel}</section>`;
        })
        .join("");
      return `<div data-kelik-tabs id="${escapeAttr(node.id)}"${mirrorIx(node, false)}><div role="tablist">${labels}</div>${panels}</div>`;
    }
    case "acc": {
      // Native disclosure in the mirror: Reader view can expand
      // every item; token order is title, then panel content.
      const items = node.items
        .map((item, i) => {
          const open = i === node.open;
          const panel = item.c.map((c) => mirrorNode(c, ctx)).join("");
          return `<details${open ? " open" : ""}><summary>${escapeHtml(item.title)}</summary><div>${panel}</div></details>`;
        })
        .join("");
      return `<div data-kelik-acc data-multi="${node.multi ? "1" : "0"}" id="${escapeAttr(node.id)}"${mirrorIx(node, false)}>${items}</div>`;
    }
    case "modal": {
      const inner = node.c.map((c) => mirrorNode(c, ctx)).join("");
      return `<section role="dialog" aria-label="${escapeAttr(node.title)}" id="${escapeAttr(node.id)}"${mirrorIx(node, false)}><h2>${escapeHtml(node.title)}</h2>${inner}<p><button type="button" data-kelik-onclick="CLOSE:${escapeAttr(node.id)}">${escapeHtml(node.close)}</button></p></section>`;
    }
    case "dyn": {
      if (node.k === "counter") {
        const label = node.label ? `<p>${escapeHtml(node.label)}</p>` : "";
        return `<p${mirrorIx(node)}>${escapeHtml(node.fb)}</p>${label}`;
      }
      if (node.k === "count") {
        return `<p data-countdown="${escapeAttr(node.target)}" data-label="${escapeAttr(node.label)}" data-done="${escapeAttr(node.done)}" role="timer"${mirrorIx(node)}>${escapeHtml(node.fb)}</p>`;
      }
      return `<p><span data-hours="${escapeAttr(node.hours)}" data-open="${escapeAttr(node.open)}" data-closed="${escapeAttr(node.closed)}"${mirrorIx(node)}>${escapeHtml(node.fb)}</span></p>`;
    }
    case "steps": {
      const items = node.items
        .map(
          (item) =>
            `<li><h3>${escapeHtml(item.title)}</h3>${item.c.map((c) => mirrorNode(c, ctx)).join("")}</li>`,
        )
        .join("");
      return `<ol${mirrorIx(node)}>${items}</ol>`;
    }
    case "mosaic": {
      const tiles = node.tiles
        .map((tile) => {
          ctx.img += 1;
          const dims = `${tile.nw ? ` width="${tile.nw}"` : ""}${tile.nh ? ` height="${tile.nh}"` : ""}`;
          const cap = tile.cap ? `<figcaption>${escapeHtml(tile.cap)}</figcaption>` : "";
          return `<figure><img src="${escapeAttr(tile.src)}" alt="${escapeAttr(tile.alt)}"${mirrorSrcset(tile.vars)}${dims} loading="${ctx.img === 1 ? "eager" : "lazy"}">${cap}</figure>`;
        })
        .join("");
      return `<div${mirrorIx(node)}>${tiles}</div>`;
    }
    case "consent": {
      const inner = node.c.map((c) => mirrorNode(c, ctx)).join("");
      const privacy = node.privacy
        ? `<a href="${escapeAttr(node.privacy)}">Privacy policy</a>`
        : "";
      return `<aside role="region" aria-label="Cookie consent"${mirrorIx(node)}><p>${escapeHtml(node.text)}</p>${inner}<p><button type="button">${escapeHtml(node.accept)}</button><button type="button">${escapeHtml(node.refuse)}</button>${privacy}</p></aside>`;
    }
    case "top":
      return `<p><a href="#top"${mirrorIx(node)}>${escapeHtml(node.label)}</a></p>`;
    case "box": {
      // Hero background image (spec 3.0): the mirror carries it as
      // a real image with its BGALT text alternative.
      let bgImg = "";
      if (node.st?.img) {
        ctx.img += 1;
        const dims = `${node.st.nw ? ` width="${node.st.nw}"` : ""}${node.st.nh ? ` height="${node.st.nh}"` : ""}`;
        bgImg = `<img src="${escapeAttr(node.st.img)}" alt="${escapeAttr(node.st.bgalt ?? "")}"${mirrorSrcset(node.st.vars)}${dims} loading="${ctx.img === 1 ? "eager" : "lazy"}">`;
      }
      let ix = mirrorIx(node);
      if (node.ix) {
        ix += ` data-kelik-onclick="${escapeAttr(node.ix)}" role="button" tabindex="0"`;
        const colon = node.ix.indexOf(":");
        const verb = colon < 0 ? node.ix : node.ix.slice(0, colon);
        const arg = colon < 0 ? "" : node.ix.slice(colon + 1);
        if (verb === "OPEN" && arg) ix += ` aria-haspopup="dialog" aria-controls="${escapeAttr(arg)}"`;
        if (arg && (verb === "TOGGLE" || verb === "SHOW" || verb === "HIDE" || verb === "CLOSE")) {
          ix += ` aria-controls="${escapeAttr(arg)}"`;
        }
        if (verb === "TOGGLE" || verb === "SHOW") ix += ` aria-expanded="${ctx.hidden.has(arg) ? "false" : "true"}"`;
        if (verb === "HIDE") ix += ` aria-expanded="true"`;
      }
      if (node.k === "nav" && node.st?.mega) {
        const inner = bgImg + node.c.map((c) => mirrorNode(c, ctx)).join("");
        return `<nav${ix}><button type="button">Menu</button><button type="button">Close menu</button>${inner}</nav>`;
      }
      if (node.k === "list") {
        const items = node.c
          .map((c) => (c.t === "li" ? mirrorNode(c, ctx) : `<li>${mirrorNode(c, ctx)}</li>`))
          .join("");
        return `<ul${ix}>${items}</ul>`;
      }
      const inner = bgImg + node.c.map((c) => mirrorNode(c, ctx)).join("");
      if (node.custom !== undefined) {
        // CUSTOM placeholder mirror: same marker the HTML iframe
        // carries, so verify re-derives the claim on both targets.
        return `<div data-kelik-custom="${escapeAttr(node.custom)}"${ix}>${inner}</div>`;
      }
      if (node.k === "nav") return `<nav${ix}>${inner}</nav>`;
      if (node.k === "header") return `<header${ix}>${inner}</header>`;
      if (node.k === "section") return `<section${ix}>${inner}</section>`;
      if (node.k === "footer") return `<footer${ix}>${inner}</footer>`;
      if (node.k === "main") return `<main${ix}>${inner}</main>`;
      if (node.k === "sidebar") return `<aside aria-label="Sidebar"${ix}>${inner}</aside>`;
      if (node.k === "callbar") return `<nav aria-label="Quick contact"${ix}>${inner}</nav>`;
      // stack / columns: reading order is column order, so the
      // columns simply concatenate (landmarks come from the
      // DIV/SECTION children themselves). A stack carrying
      // interaction fields gets a wrapper so its id/state survives.
      return ix ? `<div${ix}>${inner}</div>` : inner;
    }
    default:
      return "";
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
  const hidden = new Set<string>();
  const collectHidden = (value: unknown): void => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const child of value) collectHidden(child);
      return;
    }
    const rec = value as Record<string, unknown>;
    if (rec.hid === 1 && typeof rec.id === "string") hidden.add(rec.id);
    for (const child of Object.values(rec)) collectHidden(child);
  };
  collectHidden(scene);
  const ctx: MirrorContext = { field: 0, img: 0, hidden };
  const pieces = scene.map((node) => ({ node, html: mirrorNode(node, ctx) }));
  // Spec 3.6: skip-to-content is the mirror's first element (and
  // the first visible token), pointing at the mirror landmark.
  const skip = `<a href="#kelik-text">Skip to content</a>`;
  const hasMain = scene.some((n) => n.t === "box" && n.k === "main");
  if (hasMain) return skip + pieces.map((p) => p.html).join("");
  let out = skip;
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
  /** Any live BIND exists (spec 3.12): gates the live refresh runtime. */
  live: boolean;
  /** Any BIND exists (spec 3.12): gates bind layout code. */
  bind: boolean;
  /** Any FORM exists (spec 3.5): gates the submit runtime. */
  form: boolean;
  routed: boolean;
  /** Any Safe Interaction exists (spec 3.6). */
  ix: boolean;
  tabs: boolean;
  acc: boolean;
  modal: boolean;
  dyn: boolean;
  countdown: boolean;
  reveal: boolean;
  showif: boolean;
  toggle: boolean;
  copy: boolean;
  share: boolean;
  /** FONT declarations exist (spec 3.6): gate first paint on font load. */
  fonts: boolean;
  /** Fixed-height header band (HEADER HEIGHT): gates brand-fit code. */
  hdrExact: boolean;
  /** Any responsive image variants exist (spec 3.6). */
  assets: boolean;
  /** Any EFFECT exists (spec 3.11): gates the fxband draw + animation loop. */
  fx: boolean;
  fxP: boolean;
  fxG: boolean;
  fxPx: boolean;
  /** FitLab pack (spec 3.11). */
  counter: boolean;
  steps: boolean;
  mosaic: boolean;
  shop: boolean;
  consent: boolean;
  top: boolean;
  wizard: boolean;
  pills: boolean;
  autotabs: boolean;
  peek: boolean;
  mega: boolean;
  split: boolean;
  hover: boolean;
  words: boolean;
  vlight: boolean;
  card: boolean;
  display: boolean;
  popup: boolean;
  traffic: boolean;
  colw: boolean;
}

/** Which optional runtime chunks this page's scene actually needs. */
function runtimeFeatures(scene: SceneNode[], theme: Theme, hasFonts = false): RuntimeFeatures {
  let chipCount = 0;
  const feat: RuntimeFeatures = {
    sidebar: false,
    table: false,
    code: false,
    headerBand: theme.hdrBg !== "",
    hdrExact: theme.hdrH > 0,
    sectionBand: theme.secBg !== "",
    columns: false,
    carousel: false,
    sticky: false,
    bgimg: false,
    pill: false,
    boxst: false,
    grad: theme.bg.includes("gradient(") || theme.btnBg.includes("gradient("),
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
    live: false,
    bind: false,
    form: false,
    routed: false,
    ix: false,
    tabs: false,
    acc: false,
    modal: false,
    dyn: false,
    countdown: false,
    reveal: false,
    showif: false,
    toggle: false,
    copy: false,
    share: false,
    fonts: hasFonts,
    assets: false,
    fx: false,
    fxP: false,
    fxG: false,
    fxPx: false,
    counter: false,
    steps: false,
    mosaic: false,
    shop: false,
    consent: false,
    top: false,
    wizard: false,
    pills: false,
    autotabs: false,
    peek: false,
    mega: false,
    split: false,
    hover: false,
    words: false,
    vlight: false,
    card: false,
    display: false,
    popup: false,
    traffic: false,
    colw: false,
  };
  const walk = (nodes: SceneNode[]): void => {
    for (const n of nodes) {
      if (n.t === "code") feat.code = true;
      if (n.t === "data") { feat.data = true; if (n.view === "shop") feat.shop = true; }
      if ((n.t === "h" || n.t === "p" || n.t === "li") && n.ac) {
        feat.accent = true;
        // Spec 3.9: gradient ACCENT text needs the gradient runtime.
        if (n.ac.some((a) => a.c?.includes("gradient("))) feat.grad = true;
      }
      if (n.t === "a" && (n.ic || n.pad || n.shx)) feat.pill = true;
      if (n.t === "btn" && (n.ic || n.pad || n.shx || n.bd)) feat.pill = true;
      if (n.t === "img" && (n.asp || n.bd || n.shx || n.posx !== undefined || n.r4)) feat.imgx = true;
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
        if (n.st?.bg?.includes("gradient(")) feat.grad = true;
      }
      if (n.t === "img") feat.img = true;
      if (n.t === "img" && (n.r || n.fit)) feat.imgx = true;
      if (n.t === "a" && n.bg) {
        feat.pill = true;
        if (n.bd) feat.bd = true;
        if (n.bg.includes("gradient(")) feat.grad = true;
      }
      if (n.t === "btn" && (n.bg || n.out || n.pill || n.full)) {
        feat.pill = true;
        if (n.bg?.includes("gradient(")) feat.grad = true;
      }
      if (n.t === "box" && n.fx) {
        feat.fx = true;
        feat.boxst = true;
        feat.band = true;
        if (n.fx.p) feat.fxP = true;
        if (n.fx.g) feat.fxG = true;
        if (n.fx.px !== undefined) feat.fxPx = true;
        if (n.fx.rv !== undefined) {
          feat.ix = true;
          feat.reveal = true;
        }
      }
      if (n.t === "box") {
        if (n.k === "sidebar") feat.sidebar = true;
        if (n.k === "callbar") feat.callbar = true;
        if (n.k === "header" && n.c.some((c) => c.t === "box" && c.k === "nav")) feat.menu = true;
        if (n.k === "columns") feat.columns = true;
        if (n.st) feat.boxst = true;
        if (n.k === "header" && (n.st?.bg || n.st?.img)) feat.headerBand = true;
        if (n.st?.bg || n.st?.img || n.st?.bd || n.st?.sh || n.st?.shx || n.st?.glow || n.st?.bdl || n.st?.bdr || n.st?.bdt || n.st?.bdb) {
          feat.sectionBand = true;
          feat.band = true;
        }
        if (n.st?.bd || n.st?.bdl || n.st?.bdr || n.st?.bdt || n.st?.bdb || n.st?.btnBd) feat.bd = true;
        if (n.st?.bg?.includes("gradient(")) feat.grad = true;
        if (n.st?.wrap) feat.chips = true;
        if (n.st?.marker) feat.band = true;
        if (n.st?.marker === "traffic") feat.traffic = true;
        if (n.st?.wpc !== undefined || n.st?.mob?.wpc !== undefined || n.st?.tab?.wpc !== undefined) feat.colw = true;
        if (n.st?.fb) feat.band = true;
        if (n.st?.stk) feat.sticky = true;
        if (n.st?.img) feat.bgimg = true;
        walk(n.c);
      }
      if (n.t === "form") {
        feat.form = true;
        if (n.dst && n.dst.length > 0) feat.routed = true;
        walk(n.c);
      }
      if (n.t === "bind") {
        feat.boxes = true;
        feat.bind = true;
        if (n.lv) feat.live = true;
        walk(n.c);
        if (n.tpl) walk(n.tpl);
      }
      if (n.t === "plugin") {
        walk(n.ops);
        walk(n.c);
      }
      // Safe Interactions + assets (spec 3.6).
      const ixf = n as IxFields;
      if (ixf.id || ixf.hid || ixf.rev || ixf.sif || ixf.dsp || ixf.pop) feat.ix = true;
      if (ixf.dsp) feat.display = true;
      if (ixf.pop) { feat.popup = true; feat.modal = true; }
      if (ixf.rev) feat.reveal = true;
      if (ixf.sif) feat.showif = true;
      if (n.t === "btn" && n.ix) {
        feat.ix = true;
        const verb = n.ix.split(":")[0];
        if (verb === "TOGGLE" || verb === "SHOW" || verb === "HIDE") feat.toggle = true;
        if (verb === "COPY") feat.copy = true;
        if (verb === "SHARE") feat.share = true;
        if (verb === "OPEN" || verb === "CLOSE") feat.modal = true;
      }
      if (n.t === "tabs") {
        feat.ix = true;
        feat.tabs = true;
        for (const tab of n.tabs) walk(tab.c);
      }
      if (n.t === "acc") {
        feat.ix = true;
        feat.acc = true;
        for (const item of n.items) walk(item.c);
      }
      if (n.t === "modal") {
        feat.ix = true;
        feat.modal = true;
        walk(n.c);
      }
      if (n.t === "dyn") {
        feat.ix = true;
        feat.dyn = true;
        if (n.k === "count") feat.countdown = true;
        if (n.k === "counter") feat.counter = true;
      }
      // FitLab pack (spec 3.11).
      if ((n.t === "h" || n.t === "p" || n.t === "li") && n.wr) {
        feat.words = true;
        feat.ix = true;
        feat.reveal = true;
      }
      if (n.t === "steps") {
        feat.steps = true;
        for (const item of n.items) walk(item.c);
      }
      if (n.t === "mosaic") {
        feat.mosaic = true;
        feat.img = true;
        feat.imgx = true;
        if (n.tiles.some((t) => t.vars)) feat.assets = true;
      }
      if (n.t === "consent") {
        feat.consent = true;
        feat.ix = true;
        walk(n.c);
      }
      if (n.t === "top") {
        feat.top = true;
        feat.ix = true;
      }
      if (n.t === "form" && n.wiz) {
        feat.wizard = true;
        feat.ix = true;
        for (const step of n.steps ?? []) walk(step.c);
      }
      if (n.t === "in" && n.type === "PILLS") feat.pills = true;
      if (n.t === "tabs" && n.auto !== undefined) feat.autotabs = true;
      if (n.t === "car" && n.peek) feat.peek = true;
      if (n.t === "vid" && n.lb) feat.vlight = true;
      if (n.t === "box") {
        if (n.st?.mega) {
          feat.mega = true;
          feat.ix = true;
        }
        if (n.st?.split) feat.split = true;
        if (n.st?.hovR) feat.hover = true;
        if (n.st?.vidbg) feat.bgimg = true;
        if (n.ix) {
          feat.card = true;
          feat.ix = true;
          const verb = n.ix.split(":")[0];
          if (verb === "OPEN" || verb === "CLOSE") feat.modal = true;
          if (verb === "TOGGLE" || verb === "SHOW" || verb === "HIDE") feat.toggle = true;
          if (verb === "COPY") feat.copy = true;
          if (verb === "SHARE") feat.share = true;
        }
      }
      if (n.t === "img" && n.vars) feat.assets = true;
      if (n.t === "car" && n.slides.some((s) => s.vars)) feat.assets = true;
      if (n.t === "box" && n.st?.vars) feat.assets = true;
    }
  };
  walk(scene);
  if (chipCount >= 2) feat.chips = true;
  return feat;
}

const RT_LAYOUT_PLAIN = `var y=S.length&&S[0].t==='box'&&S[0].st&&S[0].st.stk?0:(T.spc>=0?0:24);BL=1;var x=colX(),w=colW();for(var c=0;c<S.length;c++){y=lay(S[c],x,w,y)}contentH=T.spc>=0?y:y+24;`;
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

/**
 * Canvas display-condition + popup runtime. Mirrors the HTML
 * runtime's evaluator (same payloads, same storage keys) over
 * the scene: dspMatch gates layout, popInit arms the automatic
 * triggers. Device uses the layout width W so it agrees with
 * the drawn breakpoints.
 */
const CANVAS_DISPLAY_JS = `
function dspSlug(v){return String(v||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')}
function dspNormPath(p){return String(p||'').trim().toLowerCase().replace(/^\\/+/, '').replace(/\\.html?$/,'').replace(/\\/index$/,'').replace(/\\/$/,'')}
function dspPageType(p){var s=dspNormPath(p);if(s===''||s==='index')return 'home';if(s==='404')return '404';if(s==='search')return 'search';if(s==='blog'||s==='archive'||s.slice(-8)==='/archive')return 'archive';if(s.indexOf('blog/')===0)return 'post';if(s==='shop'||s==='store')return 'shop';if(s.indexOf('shop/')===0||s.indexOf('product/')===0||s.indexOf('products/')===0)return 'product';return 'page'}
function dspDevice(){var w=W||window.innerWidth||1024;return w<=760?'mobile':w<=1024?'tablet':'desktop'}
function dspRoles(){var roles=[];try{var raw=localStorage.getItem('kelik-user');if(raw)roles=roles.concat(raw.split(/[\\s,]+/))}catch(e){}
 if(!roles.length){var m=/(?:^|;\\s*)kelik-user=([^;]*)/.exec(document.cookie||'');if(m)roles=roles.concat(decodeURIComponent(m[1]).split(/[\\s,]+/))}
 try{if(localStorage.getItem('kelik-sb-session')||sessionStorage.getItem('kelik-sql-session'))roles.push('signed-in')}catch(e){}
 roles=roles.map(dspSlug).filter(Boolean);
 if(roles.length&&roles.indexOf('signed-in')<0&&roles.indexOf('signed-out')<0)roles.push('signed-in');
 if(!roles.length)roles.push('signed-out');
 return roles}
function dspClause(c){var key=c[0],vals=c[1]||[],i,v;
 if(key==='page'){var type=dspPageType(location.pathname),slug=dspNormPath(location.pathname);
  for(i=0;i<vals.length;i++){v=vals[i];if(v===type||(v==='single'&&type==='post')||(v==='post'&&type==='single')||v===slug||v===slug.split('/').pop())return true}return false}
 if(key==='path'){var s2=dspNormPath(location.pathname);
  for(i=0;i<vals.length;i++){var want=dspNormPath(vals[i]);if(want.slice(-2)==='/*'?s2.indexOf(want.slice(0,-1))===0:s2===want)return true}return false}
 if(key==='author'){var meta=document.querySelector('meta[name="author"]');var author=meta?meta.getAttribute('content')||'':'';
  for(i=0;i<vals.length;i++)if(dspSlug(vals[i])===dspSlug(author)&&author)return true;return false}
 if(key==='user'){var roles=dspRoles();for(i=0;i<vals.length;i++)if(roles.indexOf(dspSlug(vals[i]))>=0)return true;return false}
 if(key==='device')return vals.indexOf(dspDevice())>=0;
 if(key==='referrer'){var ref=(document.referrer||'').toLowerCase();
  for(i=0;i<vals.length;i++){if(vals[i]==='direct'?ref==='':ref.indexOf(vals[i])>=0)return true}return false}
 if(key==='campaign'){var camp='';try{camp=new URLSearchParams(location.search).get('utm_campaign')||''}catch(e){}
  for(i=0;i<vals.length;i++)if(dspSlug(vals[i])===dspSlug(camp)&&camp)return true;return false}
 if(key==='after'||key==='before'||key==='date'){var now=Date.now();
  for(i=0;i<vals.length;i++){v=vals[i];
   if(key==='after'&&now>=Date.parse(v.replace(' ','T')))return true;
   if(key==='before'&&now<Date.parse(v.replace(' ','T')))return true;
   if(key==='date'){var r=v.split('..');var from=Date.parse(r[0].replace(' ','T'));var toRaw=r[1]||r[0];
    var to=Date.parse(toRaw.replace(' ','T'))+(/^\\d{4}-\\d{2}-\\d{2}$/.test(toRaw)?86400000:0);
    if(now>=from&&now<to)return true}}
  return false}
 return false}
function dspMatch(n){if(!n||!n.dsp)return true;var cond;
 try{cond=JSON.parse(n.dsp)}catch(e){return true}
 if(cond.never)return false;
 var s=cond.s||[],h=cond.h||[],i;
 for(i=0;i<s.length;i++)if(!dspClause(s[i]))return false;
 for(i=0;i<h.length;i++)if(dspClause(h[i]))return false;
 return true}
function popRules(n){try{return JSON.parse(n.pop||'null')}catch(e){return null}}
function popOpens(id){try{return JSON.parse(localStorage.getItem('kelik-popup:'+id)||'[]')}catch(e){return []}}
function popFrequencyAllows(n,rules){var f=rules.f||['always'],kind=f[0];
 if(kind==='always')return true;
 if(kind==='session'){try{return !sessionStorage.getItem('kelik-popup:'+n.id)}catch(e){return true}}
 var opens=popOpens(n.id),now=Date.now();
 if(kind==='once')return opens.length===0;
 if(kind==='cap'){var cap=f[1]||1,days=f[2];
  var recent=days?opens.filter(function(t){return now-t<days*86400000}):opens;
  return recent.length<cap}
 return true}
function popRecord(n,rules){var kind=(rules.f||['always'])[0];
 try{if(kind==='session')sessionStorage.setItem('kelik-popup:'+n.id,'1');
  else if(kind!=='always'){var opens=popOpens(n.id);opens.push(Date.now());
   localStorage.setItem('kelik-popup:'+n.id,JSON.stringify(opens.slice(-100)))}}catch(e){}}
function popRulesAllow(n,rules){
 if(rules.d&&rules.d.length&&rules.d.indexOf(dspDevice())<0)return false;
 if(rules.r&&rules.r.length){var ref=(document.referrer||'').toLowerCase(),ok=false;
  for(var i=0;i<rules.r.length;i++){if(rules.r[i]==='direct'?ref==='':ref.indexOf(rules.r[i])>=0)ok=true}
  if(!ok)return false}
 var now=Date.now();
 if(rules.from&&now<Date.parse(String(rules.from).replace(' ','T')))return false;
 if(rules.to){var to=Date.parse(String(rules.to).replace(' ','T'))+(/^\\d{4}-\\d{2}-\\d{2}$/.test(rules.to)?86400000:0);
  if(now>=to)return false}
 return dspMatch(n)}
function popTryOpen(n,rules){if(MODAL===n)return false;
 if(!popRulesAllow(n,rules))return false;
 if(!popFrequencyAllows(n,rules))return false;
 popRecord(n,rules);ixOpenModal(n.id,null);return true}
function popInit(){ixWalk(S,function(n){if(n.t!=='modal'||!n.pop)return;var rules=popRules(n);if(!rules)return;
 (rules.t||[]).forEach(function(trigger){var kind=trigger[0],value=trigger[1];
  if(kind==='load'){setTimeout(function(){popTryOpen(n,rules)},Math.max(0,(value||0)*1000))}
  else if(kind==='scroll'){var onScroll=function(){var max=Math.max(0,contentH-H);
     var depth=max<=0?100:((window.scrollY||0)/max)*100;
     if(depth>=value){window.removeEventListener('scroll',onScroll);popTryOpen(n,rules)}};
    window.addEventListener('scroll',onScroll,{passive:true});setTimeout(onScroll,50)}
  else if(kind==='element'){var check=function(){var pos=IX.pos[String(value)];
      if(pos===undefined)return false;
      var top=window.scrollY||0;
      if(pos>=top&&pos<top+H){popTryOpen(n,rules);return true}return false};
    var onScroll2=function(){if(check())window.removeEventListener('scroll',onScroll2)};
    window.addEventListener('scroll',onScroll2,{passive:true});setTimeout(check,50)}
  else if(kind==='idle'){var timer=null;var arm=function(){clearTimeout(timer);
      timer=setTimeout(function(){popTryOpen(n,rules)},Math.max(1,value||30)*1000)};
    ['pointerdown','keydown','scroll','touchstart'].forEach(function(ev){
      window.addEventListener(ev,arm,{passive:true})});arm()}
  else if(kind==='exit'){var onLeave=function(e){if(e.clientY<=0){
      document.removeEventListener('mouseleave',onLeave);popTryOpen(n,rules)}};
    document.addEventListener('mouseleave',onLeave)}})})}
function popFormSuccess(f){if(!MODAL||!MODAL.pop)return;var rules=popRules(MODAL);
 if(!rules||!rules.close)return;var inside=false;
 ixWalk(MODAL.c||[],function(n){if(n===f)inside=true});
 if(inside)setTimeout(function(){ixCloseModal()},1200)}
`;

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
${feat.sticky || feat.callbar || feat.modal ? `var zo=document.getElementById('zo'),zoc=zo&&zo.getContext?zo.getContext('2d'):null;` : `var zo=null,zoc=null;`}
var performance=window.performance||{now:Date.now};
var W=0,H=0,DPR=1,items=[],hits=[],contentH=0,SY=0,focusIdx=-1,FVMOD=0,hoverIdx=-1,caretOn=true,formY=-1,firstInput=-1,FG=null,HDR=0,AL=null,SZ=0,LS=0,LSE=0,TR=0,BL=1,cars=[],CBAR=0,INCOL=0,HDRH=0,rafP=0,OVT=0,PD=null,CDRAG=null,LHOV=0,FNT=null,WTOV=-1,STK=null,SELN=null,MARK=null,MARKI=0,HOVSET={},ACTSET={},PX=-1,PY=-1,ITG=0,NWRG=0,ELLG=0;
var STATS={draws:0,scrollDraws:0,mainItems:0,overlayItems:0};
var imgs={},vids={};
${feat.ix ? `var IX={open:{},pos:{},f:{}};var MODAL=null,MODALRETN=null;var IXRM=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);` : ""}
function font(s,b,f,it){return (it?'italic ':'')+(b===1?'bold ':b>1?b+' ':'')+s+'px '+(f||T.font)}
function hideMatch(h){return h==='small'?W<=760:h==='mid'?W<=1024:false}
function rr4(x,y,w,h,r4){var tl=Math.min(r4[0],w/2,h/2),tr=Math.min(r4[1],w/2,h/2),br=Math.min(r4[2],w/2,h/2),bl=Math.min(r4[3],w/2,h/2);cx.beginPath();cx.moveTo(x+tl,y);cx.lineTo(x+w-tr,y);cx.arcTo(x+w,y,x+w,y+tr,tr);cx.lineTo(x+w,y+h-br);cx.arcTo(x+w,y+h,x+w-br,y+h,br);cx.lineTo(x+bl,y+h);cx.arcTo(x,y+h,x,y+h-bl,bl);cx.lineTo(x,y+tl);cx.arcTo(x,y,x+tl,y,tl);cx.closePath()}
function dprCap(d){return Math.min(3,Math.max(1,d||1))}
function setup(){DPR=dprCap(window.devicePixelRatio);W=document.documentElement.clientWidth;H=window.innerHeight||document.documentElement.clientHeight;cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);cv.style.width=W+'px';cv.style.height=H+'px';${feat.sticky || feat.callbar || feat.modal ? `if(zo&&zo.style){zo.width=cv.width;zo.height=cv.height;zo.style.width=W+'px';zo.style.height=H+'px'}` : ""}if(document.body.style&&T.bg&&T.bg.indexOf('gradient')<0)document.body.style.background=T.bg}
function colW(){return Math.min(W-2*(T.gut||24),T.cw)}
function colX(){return (W-colW())/2}
function xf(txt,tr){txt=String(txt);if(tr===1)return txt.toUpperCase();if(tr===2)return txt.toLowerCase();if(tr===3)return txt.replace(/\\b\\w/g,function(m){return m.toUpperCase()});return txt}
function wrap(txt,f,mw,ls){cx.font=f;cx.letterSpacing=(ls||0)+'px';var segs=String(txt).split('\\n');if(segs.length>1){var out=[];for(var si=0;si<segs.length;si++){var part=wrap(segs[si],f,mw,ls);for(var sj=0;sj<part.length;sj++)out.push(part[sj])}return out}var words=String(txt).split(/\\s+/).filter(Boolean);if(!words.length)return[''];var toks=[];for(var wi=0;wi<words.length;wi++){var parts=words[wi].split(/(?<=-)/);for(var pi=0;pi<parts.length;pi++)toks.push({s:parts[pi],sp:pi===0&&toks.length>0})}var lines=[],cur='';function pushTok(tk){if(cx.measureText(tk.s).width<=mw){cur=tk.s;return}var chunk='';for(var ci=0;ci<tk.s.length;ci++){var t2=chunk+tk.s[ci];if(chunk&&cx.measureText(t2).width>mw){lines.push(chunk);chunk=tk.s[ci]}else chunk=t2}cur=chunk}for(var i=0;i<toks.length;i++){if(!cur){pushTok(toks[i]);continue}var t=cur+(toks[i].sp?' ':'')+toks[i].s;if(cx.measureText(t).width<=mw){cur=t}else{lines.push(cur);pushTok(toks[i])}}if(cur)lines.push(cur);return lines.length?lines:['']}
function alignX(a,x,w,lw){return a==='center'?x+(w-lw)/2:a==='right'?x+w-lw:x}
function sizeOf(style){var s2=style.s;if(W<=760&&style.szS){s2=style.szS}else if(style.cl){s2=Math.max(style.cl[0],Math.min(style.cl[2],W*style.cl[1]/100))}else if(style.hd&&W<760){s2=Math.max(20,Math.round(s2*0.55))}if(SZ)s2=SZ;return s2}
function lsOf(style,s2){if(LSE)return s2*LSE;if(LS)return LS;if(style.lse)return s2*style.lse;return style.ls||0}
function addText(txt,style,x,w,y,mb${E}){var s2=sizeOf(style);var f=font(s2,WTOV>=0?WTOV:style.b,FNT||style.f,style.it||ITG),lh=s2*(LHOV||style.lh||1.5),ls=lsOf(style,s2),tr=TR||style.tr||0;var nwr=style.nwr||NWRG,ell=style.ell||ELLG;var lines;if(nwr){var t1=xf(txt,tr);cx.font=f;cx.letterSpacing=ls+'px';if(ell&&cx.measureText(t1).width>w){while(t1.length>1&&cx.measureText(t1+'\u2026').width>w)t1=t1.slice(0,-1);t1+='\u2026'}lines=[t1]}else lines=wrap(xf(txt,tr),f,w,ls);var out=[],dy=(lh-s2*1.117)/2;cx.font=f;cx.letterSpacing=ls+'px';for(var i=0;i<lines.length;i++){var lw=cx.measureText(lines[i]).width;out.push({s:lines[i],x:alignX(style.a,x,w,lw),y:y+i*lh+dy})}var it={k:'tx',lines:out,font:f,color:style.c,ls:ls${EV}};var stk=STK||style.stk;if(typeof stk==='string'&&stk)it.stk=stk;items.push(it);return y+lines.length*lh+mb}
${feat.accent ? `function addRichText(txt,ac,style,x,w,y,mb${E}){var s2=sizeOf(style);var lh=s2*(LHOV||style.lh||1.5),ls=lsOf(style,s2),tr=TR||style.tr||0,dy=(lh-s2*1.117)/2;var full=xf(txt,tr);var cols=[],wgts=[],hrefs=[];for(var ci=0;ci<full.length;ci++){cols.push(style.c);wgts.push(WTOV>=0?WTOV:style.b);hrefs.push(null)}var cur=0;for(var ai=0;ai<ac.length;ai++){var seg=xf(ac[ai].s,tr);var at=full.indexOf(seg,cur);if(at<0)continue;for(var cj=at;cj<at+seg.length;cj++){if(ac[ai].c)cols[cj]=ac[ai].c;if(ac[ai].w!==undefined)wgts[cj]=ac[ai].w;if(ac[ai].href)hrefs[cj]=ac[ai].href}cur=at+seg.length}var words=[];var re=/\\S+/g,m,prevEnd=0;while((m=re.exec(full))!==null){words.push({s:m[0],c:cols[m.index],b:wgts[m.index],href:hrefs[m.index],br:full.slice(prevEnd,m.index).indexOf('\\n')>=0?1:0});prevEnd=m.index+m[0].length}if(!words.length)words.push({s:'',c:style.c,b:style.b,href:null});var fam=FNT||style.f;var rit=style.it||ITG;function wf(b){return font(s2,b,fam,rit)}cx.font=wf(style.b);cx.letterSpacing=ls+'px';var spw=cx.measureText(' ').width;var lines=[],line=[],lw=0;var nwr=style.nwr||NWRG,ell=style.ell||ELLG;for(var wi=0;wi<words.length;wi++){if(words[wi].br&&line.length){lines.push(line);line=[];lw=0}cx.font=wf(words[wi].b);var ww=cx.measureText(words[wi].s).width;var add=(line.length?spw:0)+ww;if(!nwr&&line.length&&lw+add>w){lines.push(line);line=[];lw=0;add=ww}line.push({s:words[wi].s,c:words[wi].c,b:words[wi].b,href:words[wi].href,w:ww});lw+=add}if(line.length)lines.push(line);if(nwr&&ell&&lines.length===1){var tot0=0;for(var ei=0;ei<lines[0].length;ei++)tot0+=lines[0][ei].w+(ei?spw:0);if(tot0>w){cx.font=wf(style.b);var ew=cx.measureText('\u2026').width;while(lines[0].length&&tot0+ew>w){var last=lines[0][lines[0].length-1];if(last.s.length>1){cx.font=wf(last.b);var ow=last.w;last.s=last.s.slice(0,-1);last.w=cx.measureText(last.s).width;tot0-=ow-last.w}else{tot0-=last.w+spw;lines[0].pop()}}if(lines[0].length){lines[0][lines[0].length-1].s+='\u2026';cx.font=wf(lines[0][lines[0].length-1].b);lines[0][lines[0].length-1].w=cx.measureText(lines[0][lines[0].length-1].s).width}}}var out=[];for(var li=0;li<lines.length;li++){var L=lines[li],tot=0;for(var lj=0;lj<L.length;lj++)tot+=L[lj].w+(lj?spw:0);var rx=alignX(style.a,x,w,tot),runs=[];for(var lk=0;lk<L.length;lk++){if(lk)rx+=spw;runs.push({s:L[lk].s,x:rx,c:L[lk].c,b:L[lk].b,href:L[lk].href,w:L[lk].w});if(L[lk].href)hits.push({x:rx,y:y+li*lh,w:L[lk].w,h:lh,kind:'a',n:{t:'a',href:L[lk].href,x:L[lk].s}});rx+=L[lk].w}out.push({runs:runs,y:y+li*lh+dy})}var it={k:'txr',lines:out,font:wf(style.b),fs:s2,fam:fam||'',it:rit,ls:ls${EV}};var stk=STK||style.stk;if(typeof stk==='string'&&stk)it.stk=stk;items.push(it);return y+lines.length*lh+mb}` : ""}
function rr(x,y,w,h,r){r=Math.min(r,w/2,h/2);cx.beginPath();cx.moveTo(x+r,y);cx.arcTo(x+w,y,x+w,y+h,r);cx.arcTo(x+w,y+h,x,y+h,r);cx.arcTo(x,y+h,x,y,r);cx.arcTo(x,y,x+w,y,r);cx.closePath()}
${feat.grad ? `function splitTop(str){var parts=[],depth=0,cur='';for(var i=0;i<str.length;i++){var ch=str[i];if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&depth===0){parts.push(cur);cur=''}else cur+=ch}parts.push(cur);return parts}
function stopParse(parts,si){var stops=[];for(var j=si;j<parts.length;j++){var p=parts[j].trim(),pm=/^(rgba?\\([^)]+\\)|hsla?\\([^)]+\\)|#[0-9a-fA-F]+|[a-zA-Z]+)(\\s+(-?[0-9.]+)%)?$/.exec(p);if(pm)stops.push([pm[1]==='transparent'?'rgba(0,0,0,0)':pm[1],pm[3]!==undefined?parseFloat(pm[3])/100:null])}for(var k=0;k<stops.length;k++){if(stops[k][1]===null)stops[k][1]=stops.length===1?0:k/(stops.length-1)}return stops}
function bgLayer(layer,x,y,w,h){layer=layer.trim();var li=layer.indexOf('linear-gradient('),ri=layer.indexOf('radial-gradient(');if(li===0){var inner=layer.slice(16,-1),parts=splitTop(inner);var ang=180,si=0;var m0=/(-?[0-9.]+)deg/.exec(parts[0]);if(m0){ang=parseFloat(m0[1]);si=1}else if(/to /.test(parts[0])){ang=parts[0].indexOf('right')>=0?90:parts[0].indexOf('left')>=0?270:parts[0].indexOf('top')>=0?0:180;si=1}var rad=(ang-90)*Math.PI/180,dx=Math.cos(rad),dy=Math.sin(rad),cxm=x+w/2,cym=y+h/2,L=Math.abs(w*dx)+Math.abs(h*dy);var g=cx.createLinearGradient(cxm-dx*L/2,cym-dy*L/2,cxm+dx*L/2,cym+dy*L/2);var stops=stopParse(parts,si);for(var k=0;k<stops.length;k++)g.addColorStop(Math.max(0,Math.min(1,stops[k][1])),stops[k][0]);cx.fillStyle=g;cx.fillRect(x,y,w,h);return}if(ri===0){var inner2=layer.slice(16,-1),parts2=splitTop(inner2);var head=parts2[0].trim(),si2=0,rx=w/2,ry=h/2,px=x+w/2,py=y+h/2;var sm=/([0-9.]+)px\\s+([0-9.]+)px/.exec(head);if(sm){rx=parseFloat(sm[1])/2;ry=parseFloat(sm[2])/2;si2=1}else if(/^circle/.test(head)){var cm=/([0-9.]+)px/.exec(head);rx=ry=cm?parseFloat(cm[1]):Math.max(w,h)/2;si2=1}var am=/at\\s+(-?[0-9.]+)%\\s+(-?[0-9.]+)%/.exec(head);if(am){px=x+w*parseFloat(am[1])/100;py=y+h*parseFloat(am[2])/100;si2=1}var stops2=stopParse(parts2,si2);cx.save();cx.translate(px,py);cx.scale(rx,ry);var g2=cx.createRadialGradient(0,0,0,0,0,1);for(var k2=0;k2<stops2.length;k2++)g2.addColorStop(Math.max(0,Math.min(1,stops2[k2][1])),stops2[k2][0]);cx.fillStyle=g2;cx.beginPath();cx.arc(0,0,1,0,6.3);cx.fill();cx.restore();return}cx.fillStyle=layer;cx.fillRect(x,y,w,h)}
function bgFill(bg,x,y,w,h){if(bg&&bg.indexOf('gradient(')>=0){var layers=splitTop(bg);for(var li2=layers.length-1;li2>=0;li2--)bgLayer(layers[li2],x,y,w,h)}else{cx.fillStyle=bg||T.bg;cx.fillRect(x,y,w,h)}}
function gradText(c,x,w){if(c&&c.indexOf('linear-gradient(')===0){var parts=splitTop(c.slice(16,-1));var si=/deg|to /.test(parts[0])?1:0;var st=stopParse(parts,si);if(st.length){var g=cx.createLinearGradient(x,0,x+Math.max(w,1),0);for(var k=0;k<st.length;k++)g.addColorStop(Math.max(0,Math.min(1,st[k][1])),st[k][0]);return g}}return c}` : `function bgFill(bg,x,y,w,h){cx.fillStyle=bg||T.bg;cx.fillRect(x,y,w,h)}
function gradText(c){return c}`}
${feat.bd || feat.pill || feat.band ? `function bdParse(bd){var w=/([0-9.]+)px/.exec(bd||'');var c=/(rgba?\\([^)]+\\)|#[0-9a-fA-F]+|[a-zA-Z]+)\\s*$/.exec((bd||'').trim());var bs=(bd||'').toLowerCase();return{w:w?parseFloat(w[1]):1,c:c?c[1]:'#999999',dash:bs.indexOf('dashed')>=0?[6,4]:bs.indexOf('dotted')>=0?[2,3]:null}}` : ""}
${feat.band ? `function shParse(sh){var m=/^(-?[0-9.]+)(?:px)?\\s+(-?[0-9.]+)(?:px)?\\s+([0-9.]+)(?:px)?(?:\\s+(-?[0-9.]+)(?:px)?)?\\s+(.+)$/.exec(sh||'');if(!m)return null;return{x:parseFloat(m[1]),y:parseFloat(m[2]),b:parseFloat(m[3]),sp:m[4]?parseFloat(m[4]):0,c:m[5]}}
function applyShadow(it){var sh=it.shx?shParse(it.shx):null;if(sh){cx.shadowColor=sh.c;cx.shadowBlur=sh.b;cx.shadowOffsetX=sh.x;cx.shadowOffsetY=sh.y;return sh}if(it.sh){cx.shadowColor='rgba(0,0,0,'+(it.sh===1?'0.35':'0.18')+')';cx.shadowBlur=it.sh===1?34:18;cx.shadowOffsetY=it.sh===1?12:6;return{sp:0}}return 0}
function clearShadow(){cx.shadowColor='transparent';cx.shadowBlur=0;cx.shadowOffsetX=0;cx.shadowOffsetY=0}
function sideLine(bd,x1,y1,x2,y2){if(!bd)return;var b=bdParse(bd);cx.lineWidth=b.w;cx.strokeStyle=b.c;cx.beginPath();cx.moveTo(x1,y1);cx.lineTo(x2,y2);cx.stroke()}
// Backdrop blur via a quarter-resolution offscreen: downscaling
// does most of the blur work, so scroll frames stay cheap even
// with software rasterisation (full-res filter blur per frame
// was the dominant scroll cost on glass headers/cards).
var BLOC=null;
function blurDraw(sx,sy,sw,sh,dx,dy,dw,dh,r){var q=0.25;if(!BLOC)BLOC=document.createElement('canvas');var bw=Math.max(1,Math.round(sw*q)),bh=Math.max(1,Math.round(sh*q));if(BLOC.width<bw)BLOC.width=bw;if(BLOC.height<bh)BLOC.height=bh;var bx=BLOC.getContext('2d');bx.setTransform(1,0,0,1,0,0);bx.clearRect(0,0,bw,bh);bx.drawImage(cv,sx,sy,sw,sh,0,0,bw,bh);try{cx.filter='blur('+Math.max(1,Math.round(r*q))+'px)';cx.drawImage(BLOC,0,0,bw,bh,dx,dy,dw,dh);cx.filter='none'}catch(_){cx.drawImage(BLOC,0,0,bw,bh,dx,dy,dw,dh)}}
function fillBandRaw(it,stp){if(stp){it=Object.assign({},it);if(stp.bg)it.bg=stp.bg;if(stp.bd)it.bd=stp.bd;if(stp.shx)it.shx=stp.shx;if(stp.sh)it.sh=stp.sh}var hasSh=applyShadow(it);var sp3=hasSh?hasSh.sp||0:0;if(it.r4)rr4(it.x-sp3,it.y-sp3,it.w+2*sp3,it.h+2*sp3,it.r4.map(function(v){return v+sp3}));else rr(it.x-sp3,it.y-sp3,it.w+2*sp3,it.h+2*sp3,(it.r||0)+sp3);if(hasSh&&it.bg){cx.fillStyle=it.bg.indexOf('gradient(')<0?it.bg:'rgba(0,0,0,1)';cx.fill();clearShadow()}cx.save();if(it.r4)rr4(it.x,it.y,it.w,it.h,it.r4);else rr(it.x,it.y,it.w,it.h,it.r||0);cx.clip();if(it.blur){try{blurDraw(it.x*DPR,(it.y-SY)*DPR,it.w*DPR,it.h*DPR,it.x,it.y,it.w,it.h,it.blur*DPR)}catch(_){}}if(it.bg)bgFill(it.bg,it.x,it.y,it.w,it.h);if(it.glow){var gx=it.x+it.w-30,gy=it.y+30;var gg=cx.createRadialGradient(gx,gy,0,gx,gy,60);gg.addColorStop(0,it.glow);gg.addColorStop(0.7,'rgba(0,0,0,0)');gg.addColorStop(1,'rgba(0,0,0,0)');cx.fillStyle=gg;cx.beginPath();cx.arc(gx,gy,60,0,6.3);cx.fill()}cx.restore();if(it.bd){var b=bdParse(it.bd);if(it.r4)rr4(it.x,it.y,it.w,it.h,it.r4);else rr(it.x,it.y,it.w,it.h,it.r||0);cx.lineWidth=b.w;cx.strokeStyle=b.c;(cx.setLineDash&&cx.setLineDash(b.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]))}sideLine(it.bdl,it.x,it.y,it.x,it.y+it.h);sideLine(it.bdr,it.x+it.w,it.y,it.x+it.w,it.y+it.h);sideLine(it.bdt,it.x,it.y,it.x+it.w,it.y);sideLine(it.bdb,it.x,it.y+it.h,it.x+it.w,it.y+it.h)}
function fillBand(it,stp){if(it.blur||it._i===undefined||!document.createElement){fillBandRaw(it,stp);return}var key=it._i+'|'+(stp?(stp.bg||'')+(stp.bd||'')+(stp.shx||'')+(stp.sh||''):'')+'|'+Math.round(it.w)+'x'+Math.round(it.h)+'|'+DPR;var sp=SPRITES[key];if(!sp){var shx2=stp&&stp.shx?stp.shx:it.shx,pad=2;if(shx2){var sh2=shParse(shx2);if(sh2)pad=Math.ceil(sh2.b+Math.max(Math.abs(sh2.x),Math.abs(sh2.y))+(sh2.sp||0))+2}var oc=document.createElement('canvas');oc.width=Math.max(1,Math.round((it.w+2*pad)*DPR));oc.height=Math.max(1,Math.round((it.h+2*pad)*DPR));var ocx=oc.getContext('2d');var sv2=cx;cx=ocx;cx.setTransform(DPR,0,0,DPR,(pad-it.x)*DPR,(pad-it.y)*DPR);fillBandRaw(it,stp);cx=sv2;sp={c:oc,pad:pad};SPRITES[key]=sp}cx.drawImage(sp.c,it.x-sp.pad,it.y-sp.pad,it.w+2*sp.pad,it.h+2*sp.pad)}` : ""}
${feat.img || feat.bgimg ? `function imgFor(src){if(!imgs[src]){var im=new Image();im.onload=function(){if(im.decode)im.decode().catch(function(){});if(!im._kw&&im.naturalWidth){im._kw=im.naturalWidth;im._kh=im.naturalHeight;if(/\\.svg(\\?|#|$)/i.test(src)&&window.fetch&&URL.createObjectURL){fetch(src).then(function(r){return r.text()}).then(function(t){if(t.indexOf('<svg')<0)return;var t2=t.replace(/\\swidth=(["'])[^"']*\\1/,' width="512"');if(/viewBox\\s*=/.test(t)){t2=t2.replace(/\\sheight=(["'])[^"']*\\1/,'')}else{t2=t2.replace(/\\sheight=(["'])[^"']*\\1/,' height="'+Math.max(1,Math.round(512*(im._kh||im._kw)/im._kw))+'"')}if(!/\\swidth=/.test(t2))t2=t2.replace('<svg','<svg width="512"');var u=URL.createObjectURL(new Blob([t2],{type:'image/svg+xml'}));var im2=new Image();im2.onload=function(){im2._kw=im._kw;im2._kh=im._kh;imgs[src]=im2;layout();draw()};im2.src=u}).catch(function(){})}}layout();draw()};im.src=src;imgs[src]=im}return imgs[src]}` : `function imgFor(src){if(!imgs[src]){var im=new Image();im.onload=function(){if(im.decode)im.decode().catch(function(){});layout();draw()};im.src=src;imgs[src]=im}return imgs[src]}`}
${feat.assets ? `function pickSrc(vars,src,need){if(!vars||!vars.length)return src;for(var i=0;i<vars.length;i++){if(vars[i][1]>=need)return vars[i][0]}return vars[vars.length-1][0]}` : `function pickSrc(vars,src,need){return src}`}
${feat.ix ? `function ixSlug(s){return String(s).trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')}
function ixWalk(nodes,fn){for(var i=0;i<nodes.length;i++){var n=nodes[i];fn(n);if(n.c)ixWalk(n.c,fn);if(n.ops)ixWalk(n.ops,fn);if(n.t==='tabs'){for(var ti=0;ti<n.tabs.length;ti++)ixWalk(n.tabs[ti].c,fn)}if(n.t==='acc'){for(var ai=0;ai<n.items.length;ai++)ixWalk(n.items[ai].c,fn)}${feat.steps ? "if(n.t==='steps'){for(var si=0;si<n.items.length;si++)ixWalk(n.items[si].c,fn)}" : ""}${feat.wizard ? "if(n.t==='form'&&n.steps){for(var wi=0;wi<n.steps.length;wi++)ixWalk(n.steps[wi].c,fn)}" : ""}}}
function ixInit(){ixWalk(S,function(n){if(n.id&&n.t!=='modal')IX.open[n.id]=n.hid?0:1})}
${feat.display || feat.popup ? CANVAS_DISPLAY_JS : ""}
function ixFields(){IX.f={};ixWalk(S,function(n){if(n.t==='in')IX.f[ixSlug(n.name)]=String(n.v||'')})}
function sifMatch(sif){var v=String(IX.f[sif[0]]||'').trim(),op=sif[1],val=String(sif[2]||'');if(op==='EQUALS')return v.toLowerCase()===val.trim().toLowerCase();if(op==='NOTEQUALS')return v.toLowerCase()!==val.trim().toLowerCase();if(op==='EMPTY')return v==='';return v!==''}
function ixHidden(n){return !!(n.id&&IX.open[n.id]===0)}
function ixFindModal(id){var found=null;ixWalk(S,function(n){if(!found&&n.t==='modal'&&n.id===id)found=n});return found}
function ixFocusNode(node,kind,act){for(var i=0;i<hits.length;i++){var h=hits[i];if(h.n===node&&(!kind||h.kind===kind)&&(act===undefined||h.act===act)){focusIdx=i;return}}if(focusIdx>=hits.length)focusIdx=hits.length-1}
function ixShift(mark,hmark,dx,dy){for(var i=mark;i<items.length;i++){var it=items[i];if(it.x!==undefined)it.x+=dx;if(it.y!==undefined)it.y+=dy;if(it.lines){for(var j=0;j<it.lines.length;j++){var L=it.lines[j];if(L.x!==undefined)L.x+=dx;if(L.y!==undefined)L.y+=dy;if(L.runs){for(var r=0;r<L.runs.length;r++)L.runs[r].x+=dx}}}if(it.cells){for(var c=0;c<it.cells.length;c++)it.cells[c].x+=dx}}for(var h=hmark;h<hits.length;h++){hits[h].x+=dx;hits[h].y+=dy}}
function ixAnnounce(msg){var el=document.getElementById('kelik-live');if(el){el.textContent='';setTimeout(function(){el.textContent=msg},30)}}
function ixCopyText(txt,msg){function done(){ixAnnounce(msg||'Copied')}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(txt).then(done,function(){ixCopyFallback(txt,done)})}else ixCopyFallback(txt,done)}
function ixCopyFallback(txt,done){var t=document.createElement('textarea');t.value=txt;t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();try{document.execCommand('copy');done()}catch(e){}t.remove()}
function ixOpenModal(id,opener){var m=ixFindModal(id);if(!m)return;${feat.display || feat.popup ? "if(m.dsp&&!dspMatch(m))return;" : ""}MODAL=m;MODALRETN=opener||null;layout();focusIdx=hits.length?0:-1;draw()}
function ixCloseModal(){if(!MODAL)return;var ret=MODALRETN;MODAL=null;MODALRETN=null;layout();if(ret)ixFocusNode(ret,'btn');draw()}
function ixAnchor(id){if(IX.open[id]===0){IX.open[id]=1;layout()}if(IX.pos[id]!==undefined){scrollToY(IX.pos[id]-(HDRH||0)-8)}else{var el=document.getElementById(id);if(el&&el.scrollIntoView)el.scrollIntoView()}}
function ixActivate(n){var raw=n.ix||'';var ci=raw.indexOf(':');var verb=ci<0?raw:raw.slice(0,ci),arg=ci<0?'':raw.slice(ci+1);if(verb==='TOGGLE'){IX.open[arg]=IX.open[arg]===0?1:0;layout();ixFocusNode(n,'btn');draw();return}if(verb==='SHOW'){IX.open[arg]=1;layout();ixFocusNode(n,'btn');draw();return}if(verb==='HIDE'){IX.open[arg]=0;layout();ixFocusNode(n,'btn');draw();return}if(verb==='OPEN'){ixOpenModal(arg,n);return}if(verb==='CLOSE'){ixCloseModal();return}if(verb==='COPY'){ixCopyText(arg,'Copied');return}if(verb==='SHARE'){var data={title:arg||document.title,url:location.href};if(navigator.share){navigator.share(data).catch(function(){})}else ixCopyText(location.href,'Link copied');return}}
` : ""}
${feat.tabs ? `function layTabs(n,x,w,y){var act=n._act===undefined?n.act:n._act;if(act<0||act>=n.tabs.length)act=0;n._act=act;cx.font=font(T.base,1);cx.letterSpacing='0px';var tx=x,ty=y,rowH=48;for(var i=0;i<n.tabs.length;i++){var tw=Math.min(w,cx.measureText(n.tabs[i].label).width+36);if(tx+tw>x+w&&tx>x){tx=x;ty+=rowH+6}items.push({k:'tab',x:tx,y:ty,w:tw,h:rowH,txt:n.tabs[i].label,font:font(T.base,1),on:i===act?1:0});hits.push({x:tx,y:ty,w:tw,h:rowH,kind:'tab',n:n,act:i,fo:(n.fo||0)+i});tx+=tw+6}var py=ty+rowH+14;${feat.autotabs ? `if(n.auto){items.push({k:'tabprog',x:x,y:ty+rowH+4,w:w,h:3,n:n});py+=8}` : ""}var tab=n.tabs[act];var by=py;if(tab){for(var j=0;j<tab.c.length;j++)by=lay(tab.c[j],x,w,by)}return by+8}
` : ""}
${feat.acc ? `function layAcc(n,x,w,y){if(!n._open){n._open={};if(n.open>=0)n._open[n.open]=1}var cy=y;for(var i=0;i<n.items.length;i++){var open=n._open[i]?1:0;items.push({k:'acch',x:x,y:cy,w:w,h:52,txt:n.items[i].title,font:font(T.base,1),open:open});hits.push({x:x,y:cy,w:w,h:52,kind:'acc',n:n,act:i,fo:(n.fo||0)+i});cy+=52;if(open){var by=cy+8;for(var j=0;j<n.items[i].c.length;j++)by=lay(n.items[i].c[j],x+16,w-32,by);cy=by+4}cy+=8}return cy+4}
` : ""}
${feat.dyn ? `function ixPad(v){return (v<10?'0':'')+v}
function dynCountText(n){var t=Date.parse(String(n.target).replace(' ','T'));if(isNaN(t))return n.fb;var diff=t-Date.now();if(diff<=0)return n.done;var ts=Math.floor(diff/1000),d=Math.floor(ts/86400),h=Math.floor((ts%86400)/3600),m=Math.floor((ts%3600)/60),s=ts%60;var core=ixPad(h)+'h '+ixPad(m)+'m '+ixPad(s)+'s';if(d>0)core=d+'d '+core;return n.label?n.label+' '+core:core}
function ixParseHours(raw){var DI={su:0,mo:1,tu:2,we:3,th:4,fr:5,sa:6};function pt(s){var m=/^(\\d{1,2}):(\\d{2})$/.exec(s.trim());if(!m)return null;var h=+m[1],mi=+m[2];if(h>24||mi>59||(h===24&&mi!==0))return null;return h*60+mi}function pd(s){var out=[];var parts=s.split(',');for(var i=0;i<parts.length;i++){var p=parts[i].trim().toLowerCase();var r=/^([a-z]{2})-([a-z]{2})$/.exec(p);if(r){var a=DI[r[1]],b=DI[r[2]];if(a===undefined||b===undefined)return null;var d=a;for(var k=0;k<7;k++){out.push(d);if(d===b)break;d=(d+1)%7}}else{if(DI[p]===undefined)return null;out.push(DI[p])}}return out}var week=[[],[],[],[],[],[],[]];var segs=String(raw).split(';');for(var si=0;si<segs.length;si++){var seg=segs[si].trim();if(!seg)continue;var m=/^([A-Za-z,-]+)\\s+(.+)$/.exec(seg);if(!m)return null;var days=pd(m[1]);if(!days)return null;var rest=m[2].trim();if(/^closed$/i.test(rest))continue;var ranges=rest.split(',');for(var ri=0;ri<ranges.length;ri++){var rm=/^(\\d{1,2}:\\d{2})-(\\d{1,2}:\\d{2})$/.exec(ranges[ri].trim());if(!rm)return null;var o=pt(rm[1]),c=pt(rm[2]);if(o===null||c===null)return null;if(c<=o)c+=1440;for(var di=0;di<days.length;di++)week[days[di]].push({o:o,c:c})}}for(var wi=0;wi<7;wi++)week[wi].sort(function(a,b){return a.o-b.o});return week}
function ixMinutesLabel(mins){var m=((mins%1440)+1440)%1440;return ixPad(Math.floor(m/60))+':'+ixPad(m%60)}
function dynHoursText(n){var week=ixParseHours(n.hours);if(!week)return n.fb;var now=new Date(),day=now.getDay(),mins=now.getHours()*60+now.getMinutes();var DN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];var status=null;var yest=week[(day+6)%7];for(var i=0;i<yest.length;i++){if(yest[i].c>1440&&mins<yest[i].c-1440){status={open:true,closes:ixMinutesLabel(yest[i].c)};break}}if(!status){var today=week[day];for(var j=0;j<today.length;j++){if(mins>=today[j].o&&mins<today[j].c){status={open:true,closes:ixMinutesLabel(today[j].c)};break}}}if(!status){status={open:false,next:''};for(var ahead=0;ahead<8&&!status.next;ahead++){var d=(day+ahead)%7;for(var k=0;k<week[d].length;k++){var until=ahead*1440+week[d][k].o-mins;if(until>0){status.next=(ahead===0?'today':ahead===1?'tomorrow':DN[d])+' '+ixMinutesLabel(week[d][k].o);break}}}}var tpl=status.open?n.open:n.closed;return tpl.split('{next}').join(status.next||'').split('{closes}').join(status.closes||'').split('{hours}').join(n.hours).replace(/\\s+/g,' ').trim()}
function dynHoursOpen(n){var week=ixParseHours(n.hours);if(!week)return 0;var now=new Date(),day=now.getDay(),mins=now.getHours()*60+now.getMinutes();var yest=week[(day+6)%7];for(var i=0;i<yest.length;i++){if(yest[i].c>1440&&mins<yest[i].c-1440)return 1}var today=week[day];for(var j=0;j<today.length;j++){if(mins>=today[j].o&&mins<today[j].c)return 1}return 0}
function layDyn(n,x,w,y){${feat.counter ? `if(n.k==='counter'){var numH=Math.round(T.base*2.6);items.push({k:'counter',x:x,y:y,w:w,h:numH,n:n});var cy=y+numH+4;if(n.label)cy=addText(n.label,{s:T.base,b:0,c:FG||T.p.c,a:'center',lh:1.4,ls:0,tr:0},x,w,cy,10);return cy+6}` : ""}var txt=n.k==='count'?dynCountText(n):dynHoursText(n);if(n.k==='count'){return addText(txt,{s:Math.round(T.base*1.7),b:1,c:FG||T.fg,a:AL||T.align,lh:1.3,ls:0,tr:0},x,w,y,12)}cx.font=font(T.base,1);cx.letterSpacing='0px';var tw=Math.min(w,cx.measureText(txt).width+36);var bx=alignX(AL||T.align,x,w,tw);items.push({k:'hours',x:bx,y:y,w:tw,h:44,txt:txt,font:font(T.base,1),open:dynHoursOpen(n)});return y+56}
` : ""}
${feat.steps ? `function laySteps(n,x,w,y){var cy=y;for(var i=0;i<n.items.length;i++){items.push({k:'stepbadge',x:x,y:cy,w:52,h:52,num:i+1});var ty=addText(n.items[i].title,{s:T.h3.s,b:T.h3.w,c:FG||T.h3.c,a:'left',lh:T.h3.lh,ls:T.h3.ls,tr:T.h3.tr,hd:1},x+68,w-68,cy+8,6);for(var j=0;j<n.items[i].c.length;j++)ty=lay(n.items[i].c[j],x+68,w-68,ty);cy=Math.max(ty,cy+52)+18}return cy+4}
` : ""}${feat.mosaic ? `function layMosaic(n,x,w,y){var cols=W<700?2:4,gap=12,rowH=W<700?130:150,cw=(w-gap*(cols-1))/cols;var occupied={},cy=y,row=0;function free(r,c,cs,rs){for(var rr=r;rr<r+rs;rr++)for(var cc=c;cc<c+cs;cc++){if(cc>=cols||occupied[rr+':'+cc])return false}return true}function mark(r,c,cs,rs){for(var rr=r;rr<r+rs;rr++)for(var cc=c;cc<c+cs;cc++)occupied[rr+':'+cc]=1}for(var i=0;i<n.tiles.length;i++){var cs=1,rs=1;if(i===0){cs=Math.min(2,cols);rs=2}else if(i%4===3){cs=Math.min(2,cols)}var placed=false;for(var r=row;r<row+40&&!placed;r++){for(var c=0;c<cols;c++){if(free(r,c,cs,rs)){mark(r,c,cs,rs);var t=n.tiles[i];items.push({k:'tile',x:x+c*(cw+gap),y:y+r*(rowH+gap),w:cw*cs+gap*(cs-1),h:rowH*rs+gap*(rs-1),im:imgFor(pickSrc(t.vars,t.src,(cw*cs)*DPR)),cap:t.cap||''});placed=true;break}}if(!placed){var t2=n.tiles[i];items.push({k:'tile',x:x,y:y+row*(rowH+gap),w:cw,h:rowH,im:imgFor(pickSrc(t2.vars,t2.src,cw*DPR)),cap:t2.cap||''});mark(row,0,1,1)}}var maxR=0;for(var k in occupied){var rr2=parseInt(k.split(':')[0],10);if(rr2>maxR)maxR=rr2}return y+(maxR+1)*(rowH+gap)+6}
` : ""}${feat.words ? `function addWordText(txt,style,x,w,y,mb,wrd${E}){var s2=sizeOf(style);var f=font(s2,WTOV>=0?WTOV:style.b,FNT||style.f,style.it||ITG),lh=s2*(LHOV||style.lh||1.5),ls=lsOf(style,s2),tr=TR||style.tr||0;var words=xf(txt,tr).split(/\\s+/).filter(Boolean);cx.font=f;cx.letterSpacing=ls+'px';var spw=cx.measureText(' ').width;var lines=[],line=[],lw=0;for(var wi=0;wi<words.length;wi++){var ww=cx.measureText(words[wi]).width;var add=(line.length?spw:0)+ww;if(line.length&&lw+add>w){lines.push(line);line=[];lw=0;add=ww}line.push({s:words[wi],w:ww});lw+=add}if(line.length)lines.push(line);var out=[],dy=(lh-s2*1.117)/2,idx=0;for(var li=0;li<lines.length;li++){var L=lines[li],tot=0;for(var lj=0;lj<L.length;lj++)tot+=L[lj].w+(lj?spw:0);var rx=alignX(style.a,x,w,tot),runs=[];for(var lk=0;lk<L.length;lk++){if(lk)rx+=spw;runs.push({s:L[lk].s,x:rx,w:L[lk].w,i:idx});idx++;rx+=L[lk].w}out.push({runs:runs,y:y+li*lh+dy})}items.push({k:'txw',lines:out,font:f,color:style.c,ls:ls,wrd:wrd||0,total:idx,rvY:y${EV}});return y+lines.length*lh+mb}
` : ""}${feat.consent ? `var CONSENTDONE=0;try{CONSENTDONE=localStorage.getItem('kelik-consent')?1:0}catch(e){}
function layConsentOverlay(){var n=null;ixWalk(S,function(m){if(!n&&m.t==='consent')n=m});if(!n||CONSENTDONE)return;var mark=items.length,hmark=hits.length;var cardW=Math.min(640,W-32),mx=(W-cardW)/2;var cy=18;cy=addText(n.text,{s:T.base,b:0,c:'#ffffff',a:'left',lh:1.5,ls:0,tr:0},mx+18,cardW-36,cy,10);for(var i=0;i<n.c.length;i++)cy=lay(n.c[i],mx+18,cardW-36,cy);var bx=mx+18,by=cy+6;var accM=btnMetrics({x:n.accept}),refM=btnMetrics({x:n.refuse});var accW=Math.max(120,accM.w),refW=Math.max(120,refM.w);items.push({k:'cbtn2',x:bx,y:by,w:accW,h:48,txt:n.accept,primary:1,st:3});hits.push({x:bx,y:by,w:accW,h:48,kind:'consent-acc',n:n,st:1,fo:n.fo||0});items.push({k:'cbtn2',x:bx+accW+10,y:by,w:refW,h:48,txt:n.refuse,st:3});hits.push({x:bx+accW+10,y:by,w:refW,h:48,kind:'consent-ref',n:n,st:1,fo:(n.fo||0)+1});if(n.privacy){var px2=bx+accW+refW+26;cx.font=font(T.base,1);cx.letterSpacing='0px';var ptw=cx.measureText('Privacy policy').width;items.push({k:'a',x:px2,y:by+14,w:ptw,h:T.base+4,txt:'Privacy policy',font:font(T.base,1),color:'#ffffff',st:3});hits.push({x:px2,y:by,w:ptw,h:48,kind:'a',n:{t:'a',href:n.privacy,x:'Privacy policy'},st:1,fo:(n.fo||0)+2})}var cardH=by+48+18;var my=H-cardH-16;items.splice(mark,0,{k:'ccard2',x:mx,y:my,w:cardW,h:cardH,st:3});ixShift(mark+1,hmark,0,my);for(var ii=mark+1;ii<items.length;ii++)items[ii].st=3}
` : ""}${feat.top ? `var TOPVIS=0;
function layTopOverlay(){var n=null;ixWalk(S,function(m){if(!n&&m.t==='top')n=m});if(!n||!TOPVIS)return;cx.font=font(T.base,1);cx.letterSpacing='0px';var tw=cx.measureText(n.label).width+36,bw=Math.max(120,tw),bx=W-bw-16,by=H-64;items.push({k:'topbtn',x:bx,y:by,w:bw,h:48,txt:n.label,st:3});hits.push({x:bx,y:by,w:bw,h:48,kind:'top',n:n,st:1,fo:n.fo||0})}
` : ""}${feat.mega ? `var MEGAOPEN=null,MEGARETN=null;
function layMegaOverlay(){var n=MEGAOPEN;if(!n)return;var mark=items.length,hmark=hits.length;items.push({k:'mdim',x:0,y:0,w:W,h:H,st:3});hits.push({x:0,y:0,w:W,h:H,kind:'megaback',n:n,st:1,modal:1,fo:n.fo||0});items.push({k:'band',x:0,y:0,w:W,h:H,bg:T.bg,r:0,st:3});var mx=28,my=24;cx.font=font(T.base,1);cx.letterSpacing='0px';var ctw=cx.measureText('Close menu').width+28;items.push({k:'cbtn2',x:mx,y:my,w:ctw,h:48,txt:'Close menu',st:3});hits.push({x:mx,y:my,w:ctw,h:48,kind:'megaclose',n:n,st:1,modal:1,fo:(n.fo||0)+1});var cols=[];var loose=[];for(var i=0;i<n.c.length;i++){var c=n.c[i];if(c.t==='box'&&c.k==='stack')cols.push(c);else loose.push(c)}if(loose.length)cols.unshift({t:'box',k:'stack',c:loose});var colW2=W<760?W-56:Math.min(320,(W-56-20*(cols.length-1))/Math.max(1,cols.length));var cy=my+72;for(var ci=0;ci<cols.length;ci++){var colX2=W<760?mx:mx+ci*(colW2+20);var colY=W<760?cy:my+72;var cmark=items.length;colY=lay(cols[ci],colX2,colW2,colY);if(W<760)cy=colY+16}for(var ii=mark;ii<items.length;ii++){if(items[ii].k!=='mdim')items[ii].st=3}for(var hh=hmark;hh<hits.length;hh++){hits[hh].st=1;hits[hh].modal=1}}
` : ""}${feat.vlight ? `var VLIGHT=null;
function layVlightOverlay(){var n=VLIGHT;if(!n)return;var mark=items.length,hmark=hits.length;items.push({k:'mdim',x:0,y:0,w:W,h:H,st:3});hits.push({x:0,y:0,w:W,h:H,kind:'vback',n:n,st:1,modal:1,fo:n.fo||0});var cardW=Math.min(880,W-32),mx=(W-cardW)/2,vidH=cardW*0.5625;var cardH=vidH+96;var my=Math.max(16,(H-cardH)/2);items.push({k:'mcard',x:mx,y:my,w:cardW,h:cardH,st:3});items.push({k:'vposter',x:mx+16,y:my+16,w:cardW-32,h:vidH,im:n.poster?imgFor(n.poster):null,st:3});var watchTxt='Watch video';cx.font=font(T.base,1);cx.letterSpacing='0px';var ww2=Math.max(160,cx.measureText(watchTxt).width+44);items.push({k:'cbtn2',x:mx+16,y:my+16+vidH+14,w:ww2,h:48,txt:watchTxt,primary:1,st:3});hits.push({x:mx+16,y:my+16+vidH+14,w:ww2,h:48,kind:'a',n:{t:'a',href:n.src,x:watchTxt},st:1,modal:1,fo:(n.fo||0)+1});items.push({k:'cbtn2',x:mx+cardW-16-120,y:my+16+vidH+14,w:120,h:48,txt:'Close',st:3});hits.push({x:mx+cardW-16-120,y:my+16+vidH+14,w:120,h:48,kind:'vclose',n:n,st:1,modal:1,fo:(n.fo||0)+2})}
` : ""}${feat.modal ? `function layModalOverlay(){var n=MODAL;if(!n)return;var mark=items.length,hmark=hits.length;items.push({k:'mdim',x:0,y:0,w:W,h:H,st:3});hits.push({x:0,y:0,w:W,h:H,kind:'mback',n:n,st:1,modal:1,fo:n.fo||0});var cardW=Math.min(560,W-32),mx=(W-cardW)/2;var innerW=cardW-48;var titleY=24;var cy=titleY+44;var titleMark=items.length;addText(n.title,{s:T.h2.s,b:T.h2.w,c:T.h2.c,a:'left',lh:T.h2.lh,ls:T.h2.ls,tr:T.h2.tr,hd:1},mx+24,innerW,cy-44,0);for(var ti=titleMark;ti<items.length;ti++)items[ti].st=3;for(var i=0;i<n.c.length;i++)cy=lay(n.c[i],mx+24,innerW,cy);var closeY=cy+10;var bm=btnMetrics({x:n.close});var bw=Math.min(innerW,Math.max(140,bm.w));var bx=mx+cardW-24-bw;var bit=btnItem({t:'btn',x:n.close,act:'',fo:n.cfo||0},bx,closeY,bw,48,bm,3);items.push(bit);hits.push({x:bx,y:closeY,w:bw,h:48,kind:'mclose',n:n,st:1,modal:1,fo:n.cfo||0});var cardH=closeY+48+24;var my=Math.max(16,(H-cardH)/2);items.splice(mark+1,0,{k:'mcard',x:mx,y:my,w:cardW,h:cardH,st:3});hits.splice(hmark+1,0,{x:mx,y:my,w:cardW,h:cardH,kind:'mcard',n:n,st:1,modal:1,fo:(n.fo||0)+0.5});ixShift(mark+2,hmark+2,0,my);for(var ii=mark;ii<items.length;ii++){if(items[ii].k!=='mdim'&&items[ii].k!=='mcard')items[ii].st=3}for(var hh=hmark;hh<hits.length;hh++){hits[hh].st=1;hits[hh].modal=1}}
` : ""}
function layout(){if(W!==LW){SPRITES={};IMGS3={};LW=W}items=[];hits=[];cars=[];formY=-1;firstInput=-1;FG=null;HDR=0;AL=null;SZ=0;LS=0;LSE=0;TR=0;BL=1;CBAR=0;INCOL=0;LHOV=0;FNT=null;WTOV=-1;STK=null;MARK=null;MARKI=0;ITG=0;NWRG=0;ELLG=0;${feat.ix ? "IX.pos={};ixFields();" : ""}
${feat.sidebar ? RT_LAYOUT_SB : RT_LAYOUT_PLAIN}
 if(CBAR)contentH+=T.spc>=0?86:84;
${feat.modal ? ` if(MODAL)layModalOverlay();
` : ""}${feat.consent ? ` layConsentOverlay();
` : ""}${feat.top ? ` layTopOverlay();
` : ""}${feat.mega ? ` if(MEGAOPEN)layMegaOverlay();
` : ""}${feat.vlight ? ` if(VLIGHT)layVlightOverlay();
` : ""} ${feat.split || feat.top ? "LAYSY=window.scrollY||0;" : ""}hits=hits.filter(function(h){return !(h.n&&h.n.dis)});hits.sort(function(a,b){return (a.fo!==undefined?a.fo:(a.n.fo||0))-(b.fo!==undefined?b.fo:(b.n.fo||0))});${feat.modal || feat.mega || feat.vlight ? `if(${[feat.modal ? "MODAL" : "", feat.mega ? "MEGAOPEN" : "", feat.vlight ? "VLIGHT" : ""].filter(Boolean).join("||")})hits=hits.filter(function(h){return h.modal});` : ""}if(focusIdx>=hits.length)focusIdx=hits.length-1;firstInput=-1;for(var fi=0;fi<hits.length;fi++){if(hits[fi].kind==='in'){firstInput=fi;break}}${edit ? "buildEdit();" : ""}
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
${feat.columns ? `${feat.columns ? `function eqBands(mark,maxY,topY,cx0,cw0){for(var i=mark;i<items.length;i++){var it=items[i];if((it.k==='band'||it.k==='bgimg')&&it.y<=topY+4&&it.y+it.h<maxY&&(cx0===undefined||(Math.abs(it.x-cx0)<0.6&&Math.abs(it.w-cw0)<0.6))){it.h=maxY-it.y;break}}}
` : ""}${feat.columns ? `function layColumns(n,x,w,y,st){var svIC=INCOL;INCOL=1;var r=layColumnsIn(n,x,w,y,st);INCOL=svIC;return r}
function shiftItems(mark,hmark,dx,dy){for(var i=mark;i<items.length;i++){var it=items[i];if(it.x!==undefined)it.x+=dx;if(it.y!==undefined)it.y+=dy;if(it.lines){for(var j=0;j<it.lines.length;j++){var L=it.lines[j];if(L.x!==undefined)L.x+=dx;if(L.y!==undefined)L.y+=dy;if(L.runs){for(var r=0;r<L.runs.length;r++)L.runs[r].x+=dx}}}if(it.cells){for(var c=0;c<it.cells.length;c++)it.cells[c].x+=dx}}for(var h=hmark;h<hits.length;h++){hits[h].x+=dx;hits[h].y+=dy}}
function shiftRange(mark,end,hmark,hend,dx,dy){for(var i=mark;i<end;i++){var it=items[i];if(it.x!==undefined)it.x+=dx;if(it.y!==undefined)it.y+=dy;if(it.lines){for(var j=0;j<it.lines.length;j++){var L=it.lines[j];if(L.x!==undefined)L.x+=dx;if(L.y!==undefined)L.y+=dy;if(L.runs){for(var r=0;r<L.runs.length;r++)L.runs[r].x+=dx}}}if(it.cells){for(var c=0;c<it.cells.length;c++)it.cells[c].x+=dx}}for(var h=hmark;h<hend;h++){hits[h].x+=dx;hits[h].y+=dy}}
function measureRight(mark){var mx=0;for(var i=mark;i<items.length;i++){var it=items[i];if(it.k==='tx'){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';for(var j=0;j<it.lines.length;j++){var r=it.lines[j].x+cx.measureText(it.lines[j].s).width;if(r>mx)mx=r}}else if(it.k==='txr'){for(var j2=0;j2<it.lines.length;j2++){var runs=it.lines[j2].runs;for(var r2=0;r2<runs.length;r2++){var rr2=runs[r2].x+runs[r2].w;if(rr2>mx)mx=rr2}}}else if(it.x!==undefined&&it.w!==undefined){var r3=it.x+it.w;if(r3>mx)mx=r3}}return mx}
function colWidths(n,w,gap,st){var cnt=n.c.length;${feat.colw ? `var hasPc=0;for(var pi=0;pi<cnt;pi++){var pst=n.c[pi].st||{};var pc=pst.wpc;if(W<=760&&pst.mob&&pst.mob.wpc!==undefined)pc=pst.mob.wpc;else if(W>760&&W<=1024&&pst.tab&&pst.tab.wpc!==undefined)pc=pst.tab.wpc;if(pc!==undefined)hasPc=1}if(hasPc){var pws=[];for(var pj=0;pj<cnt;pj++){var qst=n.c[pj].st||{};var qpc=qst.wpc;if(W<=760&&qst.mob&&qst.mob.wpc!==undefined)qpc=qst.mob.wpc;else if(W>760&&W<=1024&&qst.tab&&qst.tab.wpc!==undefined)qpc=qst.tab.wpc;pws.push(qpc!==undefined?w*qpc/100:w/cnt)}return pws}` : ""}var ratios=st&&st.ratios?st.ratios.split(',').map(function(t){return t.trim()}):null;var widths=[],fixed=0,frTot=0,autos=0;for(var i=0;i<cnt;i++){var r=ratios&&ratios[i]?ratios[i]:'1fr';if(/px$/.test(r)){widths.push(parseFloat(r));fixed+=parseFloat(r)}else if(r==='auto'){widths.push(-1);autos++}else{var fv=parseFloat(r)||1;widths.push(fv);frTot+=fv}}var rem=w-gap*(cnt-1)-fixed;for(var j=0;j<cnt;j++){if(widths[j]===-1)widths[j]=autos?rem/autos:rem;else if(ratios&&/fr$/.test(ratios[j]||''))widths[j]=rem*widths[j]/(frTot||1);else if(!ratios)widths[j]=rem/cnt}return widths}
function layColumnsIn(n,x,w,y,st){var gap=(st&&st.gap!==undefined)?st.gap:24,cnt=n.c.length;var ratios=st&&st.ratios?st.ratios.split(',').map(function(t){return t.trim()}):null;var flexRow=0;if(ratios){for(var ri=0;ri<ratios.length;ri++){if(/px$/.test(ratios[ri])||ratios[ri]==='auto')flexRow=1}}
 function stackCols(){var sy=y;for(var si=0;si<cnt;si++){sy=lay(n.c[si],x,w,sy);if(si<cnt-1)sy+=gap}return sy}
 if(flexRow&&ratios&&cnt>=2){var pxSum=0,hasFr=0,hasAutoR=0,smallRow=1;for(var rj2=0;rj2<cnt;rj2++){var rr=ratios[rj2]||'1fr';if(/px$/.test(rr)){pxSum+=parseFloat(rr);if(parseFloat(rr)>80)smallRow=0}else if(rr==='auto'){hasAutoR=1}else{hasFr=1;smallRow=0}}if(!smallRow&&(pxSum+gap*(cnt-1)>w||(W<=760&&hasFr&&hasAutoR)))return stackCols()}
 if(flexRow||W>=760){
  if(W<1024&&!flexRow&&cnt>=2){
   var unequal=0;if(ratios){for(var ui=1;ui<ratios.length;ui++)if(ratios[ui]!==ratios[0])unequal=1}
   if(cnt===2&&unequal){var sy2=y;for(var sj=0;sj<cnt;sj++){sy2=lay(n.c[sj],x,w,sy2);if(sj<cnt-1)sy2+=gap}return sy2}
   if(cnt>=3){var gw2=(w-gap)/2,gy2=y;for(var g2=0;g2<cnt;g2+=2){var gm21=items.length,gb21=lay(n.c[g2],x,gw2,gy2),gm22=items.length,gb22=g2+1<cnt?lay(n.c[g2+1],x+gw2+gap,gw2,gy2):gy2;var gmax2=Math.max(gb21,gb22);eqBands(gm21,gmax2,gy2,x,gw2);eqBands(gm22,gmax2,gy2,x+gw2+gap,gw2);gy2=gmax2;if(g2+2<cnt)gy2+=gap}return gy2}
  }
  var widths=colWidths(n,w,gap,st),maxY=y,marks=[],hmarks=[],ends=[],hends=[],bots=[];
  if(st&&st.jus==='space-between'&&cnt===2){
   var m1=items.length,hm1=hits.length;var b1=lay(n.c[0],x,w,y);var e1=items.length,he1=hits.length;var nat1=measureRight(m1)-x;
   var m2=items.length,hm2=hits.length;var b2=lay(n.c[1],x,w,y);var e2=items.length,he2=hits.length;var nat2=measureRight(m2)-x;
   if(W<=760&&nat1+nat2+gap>w){items.length=m1;hits.length=hm1;return stackCols()}
   shiftRange(m2,e2,hm2,he2,w-nat2,0);
   var va2=st.va;var mY=Math.max(b1,b2);
   if(va2==='center'||va2==='bottom'){var d1=va2==='center'?(mY-b1)/2:(mY-b1),d2=va2==='center'?(mY-b2)/2:(mY-b2);if(d1)shiftRange(m1,e1,hm1,he1,0,d1);if(d2)shiftRange(m2,e2,hm2,he2,0,d2)}
   return mY}
  var autoNat={};
  if(ratios){var hasAuto=0;for(var ai=0;ai<cnt;ai++)if(ratios[ai]==='auto')hasAuto=1;
   if(hasAuto){var fixed2=0,frTot2=0,autoSum=0;
    for(var aj=0;aj<cnt;aj++){var rj=ratios[aj]||'1fr';if(/px$/.test(rj))fixed2+=parseFloat(rj);else if(rj!=='auto')frTot2+=parseFloat(rj)||1}
    for(var ak=0;ak<cnt;ak++){if(ratios[ak]!=='auto')continue;var am=items.length,ahm=hits.length;var avail=frTot2>0?w:Math.max(40,w-fixed2-gap*(cnt-1)-autoSum);var ab=lay(n.c[ak],x,avail,y);var ae=items.length,ahe=hits.length;var anw=Math.min(avail,Math.max(0,measureRight(am)-x));autoNat[ak]={mark:am,hmark:ahm,end:ae,hend:ahe,bot:ab,w:anw};autoSum+=anw}
    var rem2=w-gap*(cnt-1)-fixed2-autoSum;
    for(var al=0;al<cnt;al++){var rl=ratios[al]||'1fr';if(/px$/.test(rl))widths[al]=parseFloat(rl);else if(rl==='auto')widths[al]=autoNat[al].w;else widths[al]=frTot2?rem2*(parseFloat(rl)||1)/frTot2:rem2}}}
  var cxp=x,xs=[];
  for(var i=0;i<cnt;i++){xs.push(cxp);if(autoNat[i]){marks.push(autoNat[i].mark);hmarks.push(autoNat[i].hmark);ends.push(autoNat[i].end);hends.push(autoNat[i].hend);bots.push(autoNat[i].bot);if(autoNat[i].bot>maxY)maxY=autoNat[i].bot;if(cxp>x)shiftRange(autoNat[i].mark,autoNat[i].end,autoNat[i].hmark,autoNat[i].hend,cxp-x,0);cxp+=widths[i]+gap;continue}marks.push(items.length);hmarks.push(hits.length);var cy=lay(n.c[i],cxp,widths[i],y);ends.push(items.length);hends.push(hits.length);bots.push(cy);if(cy>maxY)maxY=cy;cxp+=widths[i]+gap}
  for(var e3=0;e3<cnt;e3++){var cva=(n.c[e3].st&&n.c[e3].st.va)||(st?st.va:null);if(cva==='center'||cva==='bottom'){var dy3=cva==='center'?(maxY-bots[e3])/2:(maxY-bots[e3]);if(dy3)shiftRange(marks[e3],ends[e3],hmarks[e3],hends[e3],0,dy3)}else eqBands(marks[e3],maxY,y,xs[e3],widths[e3])}
  return maxY}
 var allFixed=cnt>=2;for(var f0=0;f0<cnt;f0++){if(!(n.c[f0].st&&n.c[f0].st.wpx))allFixed=0}if(allFixed){var fx=x,fy=y,rowB=y,rowFirst=-1,rowFirstW=0;for(var f1=0;f1<cnt;f1++){var fw=Math.min(n.c[f1].st.wpx,w);if(fx+fw>x+w&&fx>x){if(rowFirst>=0&&f1===rowFirst+1&&fw<=w*0.66&&rowFirstW<=w*0.66){var tot=rowFirstW+fw+gap,sc=(w-gap)/tot;var w1=Math.max(110,Math.floor(rowFirstW*sc)),w2=Math.max(110,w-gap-w1);var fb1=lay(n.c[rowFirst],x,w1,fy);var fb2=lay(n.c[f1],x+w1+gap,w2,fy);rowB=Math.max(fb1,fb2);fx=x+w;rowFirst=-1;continue}fx=x;fy=rowB+gap;rowFirst=-1}if(fx===x){rowFirst=f1;rowFirstW=fw;fx+=fw+gap;continue}var fb=lay(n.c[f1],fx,fw,fy);if(fb>rowB)rowB=fb;fx+=fw+gap;rowFirst=-1}if(rowFirst>=0){var fb3=lay(n.c[rowFirst],x,rowFirstW,fy);if(fb3>rowB)rowB=fb3}return rowB}var plain4=cnt===4;if(plain4){for(var p0=0;p0<cnt;p0++){var pst=n.c[p0].st;if(pst&&(pst.bg||pst.bd||pst.sh||pst.img))plain4=0}}if(plain4){var gw=(w-gap)/2,gy=y;for(var g1=0;g1<cnt;g1+=2){var gm1=items.length,gb1=lay(n.c[g1],x,gw,gy),gm2=items.length,gb2=g1+1<cnt?lay(n.c[g1+1],x+gw+gap,gw,gy):gy;var gmax=Math.max(gb1,gb2);eqBands(gm1,gmax,gy,x,gw);eqBands(gm2,gmax,gy,x+gw+gap,gw);gy=gmax}return gy}var sy=y;for(var j=0;j<cnt;j++){sy=lay(n.c[j],x,w,sy);if(j<cnt-1)sy+=gap}return sy}` : ""}` : ""}
${feat.carousel || feat.img ? `function pickAspect(st){var a=null;if(W<=760&&st.aspS)a=st.aspS;else if(W<=1024&&st.aspM)a=st.aspM;else a=st.asp;if(!a)return null;var parts=a.split('/');var aw=parseFloat(parts[0]),ah=parseFloat(parts[1]);return aw>0&&ah>0?[aw,ah]:null}` : ""}
${feat.carousel ? `function layCar(n,x,w,y){
 var len=n.slides.length;if(!len)return y;
 if(n.st&&hideMatch(n.st.hide))return y;
 var st=n.st||{},gap=st.gap||18,rad=st.rad!==undefined?st.rad:14;
 var structured=!!(n.slides[0]&&n.slides[0].nm);
 var sw;
 if(st.sw){sw=W<760?Math.min(Math.round(W*0.82),st.sw):st.sw}
 else{var pv=W<760?1:Math.min(n.pv||1,len);sw=(w-gap*(pv-1))/pv}
 var step=sw+gap,totalW=len*sw+(len-1)*gap,maxScroll=Math.max(0,totalW-w);
 var pages,off,page=0;
 if(st.nowrap){pages=Math.max(1,Math.round(maxScroll/step)+1);page=Math.min(pages-1,Math.max(0,n.idx||0));n.idx=page;n.pages=pages;off=Math.min(page*step,maxScroll)}
 else{var idx=((n.idx||0)%len+len)%len;n.idx=idx;off=idx*step;pages=len;page=idx}
 var cid=n._cid||(n._cid=++CIDSEQ);n._off=off;var can=CARAN[cid];var shift=0,basePage=page,animDist=1;
 if(can&&can.wrap&&!RM){var cp=Math.min(1,(performance.now()-can.t0)/450);var target=can.dir*can.dist*step;shift=(can.s0||0)+(target-(can.s0||0))*easeOC(cp);basePage=can.from;animDist=can.dist;if(cp>=1)delete CARAN[cid]}
 else if(can&&!can.wrap&&!RM&&st.nowrap){var cp2=Math.min(1,(performance.now()-can.t0)/450);off=can.from+(off-can.from)*easeOC(cp2);if(cp2>=1)delete CARAN[cid]}
 var bw2=st.bd?bdParse(st.bd).w:0;
 var asp=pickAspect(st),ih,capH,cardH;
 if(structured){ih=asp?Math.round((sw-2*bw2)*asp[1]/asp[0]):(n.h||Math.round(sw*0.72));capH=117.2;cardH=ih+capH+2*bw2}
 else{ih=n.h||Math.round(sw*0.72);capH=88;cardH=ih+capH}
 var cardY=y+(st.padT||0);
 var carRec={n:n,x:x,y:y,w:w,h:st.ctl==='overlay'?cardH+(st.padT||0):cardH+76,m0:0,m1:0,off:0};cars.push(carRec);
 items.push({k:'clip',x:x,y:cardY,w:w,h:cardH});carRec.m0=items.length;
 var j0=st.nowrap?0:-len,j1=st.nowrap?len-1:2*len-1;
 for(var j=j0;j<=j1;j++){var si=st.nowrap?j:((basePage+j)%len+len)%len;var s=n.slides[si];var sx=st.nowrap?x+j*step-off:x+j*step-shift;
  if(sx+sw<x-step||sx>x+w+step)continue;
  items.push({k:'ccard',x:sx,y:cardY,w:sw,h:cardH,bg:st.bg||'',r:rad,bd:st.bd||'',sh:st.sh||0,shx:st.shx||'',hov:st.hov||null,act:st.act||null,foc:st.foc||null});
  items.push({k:'img',x:sx+bw2,y:cardY+bw2,w:sw-2*bw2,h:ih,im:imgFor(pickSrc(s.vars,s.src,sw*DPR)),alt:s.alt,r:Math.max(0,rad-bw2),r4:rad>0?[Math.max(0,rad-bw2),Math.max(0,rad-bw2),0,0]:null,fit:1,pos:1,posx:st.posx!==undefined?st.posx:0.5,posy:st.posy!==undefined?st.posy:0.5});
  if(structured){
   var cy2=cardY+bw2+ih+16;
   cy2=addText(s.nm||'',{s:20.8,b:900,c:FG||T.fg,a:'left',lh:1.1,ls:0.624,tr:1,f:T.h3.f},sx+18,sw-36,cy2,3${edit ? ",s.e" : ""});
   if(s.rs)cy2=addText(s.rs,{s:15.2,b:700,c:st.resC||'#9fc2ff',a:'left',lh:1.6},sx+18,sw-36,cy2,6);
   var metaY=cy2;
   if(s.dt)addText(s.dt,{s:14.08,b:0,c:st.metaC||'#8fa3cc',a:'left',lh:1.6},sx+18,sw-36,metaY,0);
   if(s.tg){cx.font=font(12,800);cx.letterSpacing='0px';var ttw=cx.measureText(s.tg).width;var tagW=ttw+22;items.push({k:'tag',x:sx+sw-18-tagW,y:metaY,w:tagW,h:27,txt:s.tg,bg:st.tagBg||'rgba(31,170,85,0.18)',bd:st.tagBd||'rgba(31,170,85,0.45)',fg:st.tagC||'#8ff0b3'})}
  }else{
   var cap=s.cap||'',di=cap.indexOf(' \\u2014 '),nm=di>=0?cap.slice(0,di):cap,rest=di>=0?cap.slice(di+3):'';
   var cy3=cardY+ih+12;
   if(nm)cy3=addText(nm,{s:T.base+2,b:1,c:FG||T.fg,a:'left',lh:1.25},sx+16,sw-32,cy3,2${edit ? ",s.e" : ""});
   if(rest)addText(rest,{s:T.base-2,b:0,c:FG||T.p.c,a:'left',lh:1.35},sx+16,sw-32,cy3,0);
  }
 }
 carRec.m1=items.length;items.push({k:'unclip'});
 var ovl=st.ctl==='overlay';
 var cyy=ovl?cardY+Math.round((cardH-48)/2):structured?cardY+cardH+20:y+cardH+14;
 var prevX=ovl?x+12:x,nextX=ovl?x+w-60:x+w-48,dotY=ovl?cardY+cardH-26:cyy+18;
 items.push({k:'cbtn',x:prevX,y:cyy,w:48,h:48,txt:'\\u2039',dis:st.nowrap&&page<=0?1:0,bg:st.btnBg||'',bd:st.btnBd||''});hits.push({x:prevX,y:cyy,w:48,h:48,kind:'car',n:n,act:'prev'});
 var dx=x+(w-pages*20)/2;
 for(var d=0;d<pages;d++){items.push({k:'cdot',x:dx+d*20+4,y:dotY,w:12,h:12,on:d===page?1:0,dc:st.dotC||'',da:st.dotA||''});hits.push({x:dx+d*20,y:dotY-10,w:20,h:32,kind:'car',n:n,act:d})}
 items.push({k:'cbtn',x:nextX,y:cyy,w:48,h:48,txt:'\\u203a',dis:st.nowrap&&page>=pages-1?1:0,bg:st.btnBg||'',bd:st.btnBd||''});hits.push({x:nextX,y:cyy,w:48,h:48,kind:'car',n:n,act:'next'});
 return ovl?cardY+cardH:structured?cyy+48:cyy+62}
function carAnim(n,from,tgt,dir,dist,s0){n.idx=tgt;if(RM||(from===tgt&&!s0)){layout();draw();return}var cid=n._cid||(n._cid=++CIDSEQ);CARAN[cid]={wrap:1,from:from,dir:dir,dist:dist,s0:s0||0,t0:performance.now()};layout();draw();animKick()}
function carGo(n,d,s0){var len=n.slides.length;if(!len)return;if(n.st&&n.st.nowrap){var pages=n.pages||1;carSet(n,Math.min(pages-1,Math.max(0,(n.idx||0)+d)))}else{var cur=((n.idx||0)%len+len)%len;var tgt=(((cur+d)%len)+len)%len;carAnim(n,cur,tgt,d>0?1:-1,1,s0||0)}}` : ""}
${feat.carousel ? `function carPause(){for(var i=0;i<cars.length;i++){var c=cars[i];c.n.foc=(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].kind==='car'&&hits[focusIdx].n===c.n)?1:0}}` : ""}
function pillMetrics(n){var fs=(W<=760&&n.szS)?n.szS:(n.sz||T.base);var wt=n.wt!==undefined?n.wt:800;cx.font=font(fs,wt,n.f);cx.letterSpacing='0px';var tw=cx.measureText(xf(n.x,TR)).width;var icg=n.icg!==undefined?n.icg:12.4;if(n.pad||n.sz||n.ic||n.minw){var bdw=n.bd?bdParse(n.bd).w:0;var pad=n.pad||[14,26,14,26];var icw=n.ic?(n.ics||17):0;var w2=pad[3]+pad[1]+2*bdw+icw+(n.ic?icg:0)+tw;var h2=fs*1.6+pad[0]+pad[2]+2*bdw;if(n.minw)w2=Math.max(w2,n.minw);return{w:w2,h:h2,fs:fs,tw:tw,icw:icw,icg:icg,wt:wt,f:n.f,pad:pad,bdw:bdw}}return{w:tw+44,h:Math.max(48,T.base+26),fs:T.base,tw:tw,icw:0,icg:icg,wt:wt,f:n.f,pad:[0,22,0,22],bdw:n.bd?bdParse(n.bd).w:0}}
function btnMetrics(n){var fs=(W<=760&&n.szS)?n.szS:(n.sz||T.base);var wt=n.wt!==undefined?n.wt:800;cx.font=font(fs,wt,n.f);cx.letterSpacing='0px';var tw=cx.measureText(n.x).width;var icg=n.icg!==undefined?n.icg:12.4;if(n.pad||n.sz||n.ic||n.minw){var bdw=n.bd?bdParse(n.bd).w:0;var pad=n.pad||[14,26,14,26];var icw=n.ic?(n.ics||17):0;var w2=pad[3]+pad[1]+2*bdw+icw+(n.ic?icg:0)+tw;var h2=fs*(n.lh||1.6)+pad[0]+pad[2]+2*bdw;if(n.minh)h2=Math.max(h2,n.minh);if(n.minw)w2=Math.max(w2,n.minw);return{w:w2,h:h2,fs:fs,tw:tw,icw:icw,icg:icg,wt:wt,f:n.f,pad:pad,bdw:bdw}}return{w:Math.max(140,tw+56),h:Math.max(48,T.base+30,n.minh||0),fs:T.base,tw:tw,icw:0,icg:icg,wt:wt,f:n.f,pad:[0,28,0,28],bdw:0}}
function pillItem(n,px,py,pw,ph,m,st){return{k:'pill',x:px,y:py,w:pw,h:ph,txt:xf(n.x,TR),font:font(m.fs,m.wt||800,m.f),fs:m.fs,bg:n.bg,fg:n.fg||'#ffffff',r:n.rad!==undefined?n.rad:999,bd:n.bd||'',ic:n.ic?imgFor(n.ic):null,icw:m.icw,icg:m.icg!==undefined?m.icg:12.4,tw:m.tw,shx:n.shx||'',st:st||0,e:n.e,n:n,dis:n.dis||0,hov:n.hov||null,act2:n.act2||null,foc:n.foc||null}}
function btnItem(n,bx,by,bw,bh,m,st){return{k:'btn',x:bx,y:by,w:bw,h:bh,txt:n.x,font:font(m.fs,m.wt||800,m.f),fs:m.fs,dark:n.dark?1:0,bg:n.bg||'',fg:n.fg||'',out:n.out?1:0,pill:n.pill?1:0,rad:n.rad!==undefined?n.rad:-1,bd:n.bd||'',ic:n.ic?imgFor(n.ic):null,icw:m.icw,icg:m.icg!==undefined?m.icg:12.4,tw:m.tw,shx:n.shx||'',st:st||0,e:n.e,n:n,dis:n.dis||0,hov:n.hov||null,act2:n.act2||null,foc:n.foc||null}}
${feat.chips ? `function isChip(c){return (c.t==='a'&&!c.full&&(c.bg||c.inl))||(c.t==='btn'&&c.inl&&!c.full)}
function chipW(c){if(c.t==='a'&&c.bg)return pillMetrics(c).w;if(c.t==='btn')return btnMetrics(c).w;cx.font=font(T.base,1);cx.letterSpacing='0px';return cx.measureText(xf(c.x,TR)).width+8}
function layFlow(run,x,w,y,gap){gap=gap||10;var fx=x,fy=y,rowH=0,rowMark=items.length,rowHmark=hits.length,rowW=0;function centerRow(){if((AL||T.align)==='center'&&rowW>0&&rowW<w)shiftItems(rowMark,rowHmark,(w-rowW)/2,0)}for(var i=0;i<run.length;i++){var c=run[i];var m=c.t==='a'&&c.bg?pillMetrics(c):c.t==='btn'?btnMetrics(c):null;var pw=(c.full||(W<=760&&c.mob&&c.mob.full)||(W>760&&W<=1024&&c.tab&&c.tab.full))?w:Math.min(m?m.w:chipW(c),w),ph=m?m.h:Math.max(48,T.base+26);if(fx+pw>x+w&&fx>x){centerRow();fx=x;fy+=rowH+gap;rowH=0;rowW=0;rowMark=items.length;rowHmark=hits.length}if(c.t==='a'&&c.bg){var it=pillItem(c,fx,fy,pw,ph,m,0);items.push(it);hits.push({x:fx,y:fy,w:pw,h:ph,kind:'a',n:c})}else if(c.t==='a'){var lfs=c.sz||T.linkS,lwt=c.wt!==undefined?c.wt:(c.act?1:T.linkW);items.push({k:'a',x:fx+4,y:fy+(ph-lfs*1.117)/2,w:pw-8,h:lfs+4,txt:c.x,font:font(lfs,lwt),color:FG||c.fg||T.link});hits.push({x:fx,y:fy,w:pw,h:ph,kind:'a',n:c})}else{var bit=btnItem(c,fx,fy,pw,ph,m,0);items.push(bit);hits.push({x:fx,y:fy,w:pw,h:ph,kind:'btn',n:c})}if(ph>rowH)rowH=ph;fx+=pw+gap;rowW=fx-x-gap}centerRow();return fy+rowH+(T.spc>=0?T.spc:14)}` : ""}
${feat.boxes ? `function layKids(n,x,w,y){var cy=y,prevB=y,prevTop=y,laidPrev=0;
 if(n.st&&n.st.wrap){var gap=n.st.gap!==undefined?n.st.gap:10,fx=x,fy=y,rowB=y,rowMark=items.length,rowHmark=hits.length,rowW=0;
  var centerRow=function(end,hend){if((AL||T.align)==='center'&&rowW>0&&rowW<w)shiftRange(rowMark,end,rowHmark,hend,(w-rowW)/2,0)};
  for(var wi=0;wi<n.c.length;wi++){var wc=n.c[wi];${feat.colw ? `var wst=wc.st||{};var wpc=wst.wpc;if(W<=760&&wst.mob&&wst.mob.wpc!==undefined)wpc=wst.mob.wpc;else if(W>760&&W<=1024&&wst.tab&&wst.tab.wpc!==undefined)wpc=wst.tab.wpc;
   if(wpc!==undefined){var pcw=w*wpc/100;if(fx>x&&fx+pcw>x+w+1){fy=rowB+gap;fx=x;rowMark=items.length;rowHmark=hits.length;rowW=0}var pwb=lay(wc,fx,pcw,fy);if(pwb>rowB)rowB=pwb;fx+=pcw;rowW=fx-x;continue}
` : ""}   var wmark=items.length,whmark=hits.length;var wb=lay(wc,x,w,fy);var wend=items.length,whend=hits.length;var minL=x;for(var qi=wmark;qi<wend;qi++)if(items[qi].x<minL)minL=items[qi].x;var cw2=measureRight(wmark)-minL;
   if(fx>x&&fx+cw2>x+w){centerRow(wmark,whmark);var dy2=(rowB+gap)-fy;shiftRange(wmark,wend,whmark,whend,x-minL,dy2);fx=x;fy=rowB+gap;wb+=dy2;rowMark=wmark;rowHmark=whmark;rowW=cw2;fx=x+cw2+gap;if(wb>rowB)rowB=wb;continue}
   if(fx!==minL)shiftRange(wmark,wend,whmark,whend,fx-minL,0);
   if(wb>rowB)rowB=wb;fx+=cw2+gap;rowW=fx-x-gap}
  centerRow(items.length,hits.length);return rowB}
 for(var i=0;i<n.c.length;i++){var c=n.c[i];
${feat.chips ? ` if(isChip(c)){var run=[c];while(i+1<n.c.length&&isChip(n.c[i+1])){i++;run.push(n.c[i])}if(run.length>=2){cy=layFlow(run,x,w,cy,(n.st&&n.st.gap)||10);prevB=cy;prevTop=cy;laidPrev=1;continue}cy=lay(c,x,w,cy);prevB=cy;prevTop=cy;laidPrev=1;continue}
` : ""}
 var mark=items.length,hmark=hits.length,top=cy;
 if(c.st&&c.st.anch==='bottom'&&laidPrev){var anchIn=c.st.anchIn!==undefined?c.st.anchIn:16,anchOff=c.st.anchOff!==undefined?c.st.anchOff:16;var nb2=lay(c,x+anchIn,w-2*anchIn,cy);var dy3=(prevB-anchOff)-nb2;if(dy3)shiftItems(mark,hmark,0,dy3);cy=prevB;continue}
 if(c.st&&c.st.anch==='top'&&laidPrev){var anchIn2=c.st.anchIn!==undefined?c.st.anchIn:16,anchOff2=c.st.anchOff!==undefined?c.st.anchOff:16;lay(c,x+anchIn2,w-2*anchIn2,prevTop+anchOff2);cy=prevB;continue}
 var nb=lay(c,x,w,cy);
 if(c.st&&c.st.mt<0&&laidPrev){var anchor=prevB-30;if(nb>anchor){var dy=anchor-nb;var newTop=top+c.st.mt+dy;if(newTop<prevTop+8)dy+=(prevTop+8-newTop);shiftItems(mark,hmark,0,dy);nb+=dy}cy=Math.max(prevB,nb)}
 else{cy=nb}
 prevTop=top;prevB=cy;laidPrev=1;
}return cy}
function navWidthOf(n){var tot=0,cnt=0;for(var i=0;i<n.c.length;i++){var c=n.c[i];if(c.t==='a'){if(c.bg){tot+=pillMetrics(c).w}else{cx.font=font(T.linkS,T.linkW);cx.letterSpacing='0px';tot+=cx.measureText(c.x).width+24}cnt++}}if(cnt>1)tot+=4*(cnt-1);return tot}
function layHeaderExact(n,x,w,y0){
 var H0=T.hdrH,compact=W<=400,mobile=W<900;
 var imgN=null,hN=null,navN=null,pillN=null,others=[];
 for(var i=0;i<n.c.length;i++){var c=n.c[i];if(c.t==='img'&&!imgN)imgN=c;else if(c.t==='box'&&c.k==='nav')navN=c;else if(c.t==='a'&&c.bg)pillN=c;else if(c.t==='h'&&!hN)hN=c;else others.push(c)}
 var imgW=imgN?Math.min(imgN.w||46,80):0;if(compact&&imgW)imgW=40;
 if(imgN)lay(imgN,x,imgW,y0+(H0-imgW)/2);
 var tx=x+(imgW?imgW+12:0);
 var brandS=compact?16.8:T.brand.s,strongLh=brandS*T.brand.lh,smallLh=0;
 for(var o=0;o<others.length;o++){var ost=others[o].st;if(ost&&ost.sz)smallLh=ost.sz*(ost.lh||1.05)}
 var avail=w-(tx-x);if(mobile)avail-=56;
${feat.hdrExact ? ` var hdrText=function(n){var t=n.x||'';if(n.c)for(var ci=0;ci<n.c.length;ci++)t+=hdrText(n.c[ci]);return t};
 var effS=W<760?Math.max(20,Math.round(brandS*0.55)):brandS;
 if(hN){cx.font=font(effS,T.brand.w);cx.letterSpacing=((T.brand.ls||0)+(T.brand.lse||0)*effS)+'px';var bw=cx.measureText(hN.x.toUpperCase()).width;cx.letterSpacing='0px';if(bw>avail&&bw>0)effS=Math.max(12,effS*avail/bw);brandS=effS;strongLh=brandS*T.brand.lh}
 for(var o3=0;o3<others.length;o3++){var on=others[o3],ost2=on.st;if(ost2&&ost2.sz){if(!ost2._sz0)ost2._sz0=ost2.sz;cx.font=font(ost2._sz0,ost2.w||700);cx.letterSpacing=((ost2.ls||0)+(ost2.lse||0)*ost2._sz0)+'px';var ow=cx.measureText(hdrText(on).toUpperCase()).width;cx.letterSpacing='0px';ost2.sz=ow>avail&&ow>0?Math.max(8,ost2._sz0*avail/ow):ost2._sz0;smallLh=ost2.sz*(ost2.lh||1.05)}}
` : ""}
 var by=y0+(H0-(strongLh+smallLh))/2;
 if(hN){var bst={s:brandS,b:T.brand.w,c:FG||T.hdrFg,a:'left',lh:T.brand.lh,ls:T.brand.ls,lse:T.brand.lse,tr:1,f:T.brand.f||T.h3.f,hd:0};var szSave=SZ;SZ=0;${feat.accent ? `by=hN.ac?addRichText(hN.x,hN.ac,bst,tx,avail,by,0):addText(hN.x,bst,tx,avail,by,0);` : `by=addText(hN.x,bst,tx,avail,by,0);`}SZ=szSave}
 for(var o2=0;o2<others.length;o2++)by=lay(others[o2],tx,avail,by);
 var bandH=H0+(T.hdrBd?1:0);
 if(!mobile){
  var pm=pillN?pillMetrics(pillN):null,pillW=pm?(pillN.wpx?Math.min(pillN.wpx,w):pm.w):0,pillX=x+w-pillW;
  if(navN){var navW=navWidthOf(navN),linkH=T.linkS*T.linkLh+24;lay(navN,pillN?pillX-18-navW:x+w-navW,navW,y0+(H0-linkH)/2)}
  if(pillN){items.push(pillItem(pillN,pillX,y0+(H0-pm.h)/2,pillW,pm.h,pm,0));hits.push({x:pillX,y:y0+(H0-pm.h)/2,w:pillW,h:pm.h,kind:'a',n:pillN})}
  return y0+bandH}
 items.push({k:'burger',x:x+w-48,y:y0+(H0-48)/2,w:48,h:48,open:n.open?1:0,fg:FG||T.hdrFg});
 hits.push({x:x+w-48,y:y0+(H0-48)/2,w:48,h:48,kind:'menu',n:n});
 if(!n.open)return y0+bandH;
 var py=y0+bandH;
 items.push({k:'band',x:x,y:py,w:w,h:1,bg:'rgba(255,255,255,0.14)',r:0});
 py+=8;
 var links=navN?navN.c:[];
 for(var li=0;li<links.length;li++){var lc=links[li];if(lc.t!=='a')continue;
  if(lc.bg){var lpm=pillMetrics(lc);items.push(pillItem(lc,x,py,w,lpm.h,lpm,0));hits.push({x:x,y:py,w:w,h:lpm.h,kind:'a',n:lc});py+=lpm.h+10}
  else{items.push({k:'a',x:x+6,y:py+(48-T.base*1.117)/2,w:w-12,h:T.base+4,txt:lc.x,font:font(T.base,700),color:lc.act?'#ffffff':(FG||lc.fg||T.link),nav:1});hits.push({x:x,y:py,w:w,h:48,kind:'a',n:lc});items.push({k:'band',x:x,y:py+47,w:w,h:1,bg:'rgba(255,255,255,0.06)',r:0});py+=48}}
 py+=14;
 return py}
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
` : ""}` : ""}${feat.callbar ? `function layCallbar(n,x,w,y){if(W>=(T.hdrH>0?901:760))return y;CBAR=1;var acts=[];for(var i=0;i<n.c.length;i++){var c=n.c[i];if(c.t==='a'||c.t==='btn')acts.push(c)}var bh=73,by=H-bh;items.push({k:'cbar',x:0,y:by,w:W,h:bh,st:2});var cnt=Math.max(1,acts.length),sw=(W-24-(cnt-1)*10)/cnt;for(var j=0;j<acts.length;j++){var a=acts[j],ax=12+j*(sw+10);if(a.t==='a'){var cm=pillMetrics(a);var cit=pillItem(a,ax,by+11,sw,52,cm,2);cit.r=a.rad!==undefined?a.rad:T.cbR;cit.fs=T.cbS;cit.font=font(T.cbS,800);items.push(cit);hits.push({x:ax,y:by+11,w:sw,h:52,kind:'a',n:a,st:1})}else{var bm2=btnMetrics(a);var bit2=btnItem(a,ax,by+11,sw,52,bm2,2);bit2.rad=T.cbR;bit2.fs=T.cbS;bit2.font=font(T.cbS,800);items.push(bit2);hits.push({x:ax,y:by+11,w:sw,h:52,kind:'btn',n:a,st:1})}}return y}
` : ""}${feat.menu || feat.sidebar ? `function closeMenus(nodes){var closed=0;for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='box'){if(n.open){n.open=0;closed=1}if(closeMenus(n.c))closed=1}if(n.t==='form'&&closeMenus(n.c))closed=1}return closed}
` : ""}
${feat.ix ? `function lay(n,x,w,y){if(ixHidden(n))return y;if(n.sif&&!sifMatch(n.sif))return y;${feat.display || feat.popup ? "if(n.dsp&&n.t!=='modal'&&!dspMatch(n))return y;" : ""}if(n.id)IX.pos[n.id]=y;var m0=items.length;var r=layCore(n,x,w,y);if(n.rev){for(var ri=m0;ri<items.length;ri++){items[ri].rv=n.rev;items[ri].rvY=y;items[ri].rvB=r;items[ri].rvO=n.rvd||0}}return r}
function layCore(n,x,w,y){` : `function lay(n,x,w,y){`}
 if(n.hide&&hideMatch(n.hide))return y;
 if(n.t==='h'){var st=HDR&&n.l===1?T.h3:n.l===1?T.h1:n.l===2?T.h2:T.h3;if(hideMatch(st.hide))return y;var hsz=n.sz!==undefined?(W<=760&&n.szS!==undefined?n.szS:n.sz):st.s;var hst={s:hsz,b:n.wt!==undefined?n.wt:st.w,c:n.fg||FG||st.c,a:n.al||AL||st.a,lh:st.lh,ls:st.ls,lse:st.lse,tr:st.tr,hd:1,f:n.fnt||st.f,cl:n.sz!==undefined?null:st.cl,stk:st.stk,it:st.it,szS:n.sz!==undefined?n.szS:st.szS,nwr:st.nwr,ell:st.ell};${feat.accent ? `if(n.ac)return addRichText(n.x,n.ac,hst,x,w,y+(n.mt!==undefined?n.mt:st.mt),n.mb!==undefined?n.mb:st.mb${EVN});` : ""}${feat.words ? `if(n.wr)return addWordText(n.x,hst,x,w,y+(n.mt!==undefined?n.mt:st.mt),n.mb!==undefined?n.mb:st.mb,n.wrd||0${EVN});` : ""}return addText(n.x,hst,x,w,y+(n.mt!==undefined?n.mt:st.mt),n.mb!==undefined?n.mb:st.mb${EVN})}
 if(n.t==='p'){var ps=n.tx?T.tx:T.p;if(hideMatch(ps.hide))return y;var pst={s:ps.s,b:ps.w,c:FG||ps.c,a:AL||ps.a,lh:ps.lh,ls:ps.ls,lse:ps.lse,tr:ps.tr,f:ps.f,stk:ps.stk,it:ps.it,szS:ps.szS,nwr:ps.nwr,ell:ps.ell};${feat.accent ? `if(n.ac)return addRichText(n.x,n.ac,pst,x,w,y+ps.mt,ps.mb${EVN});` : ""}${feat.words ? `if(n.wr)return addWordText(n.x,pst,x,w,y+ps.mt,ps.mb,n.wrd||0${EVN});` : ""}return addText(n.x,pst,x,w,y+ps.mt,ps.mb${EVN})}
 if(n.t==='li'){var lfs=SZ||T.p.s;${feat.traffic ? `if(MARK==='traffic'){items.push({k:'tdot',x:x,y:y+7,c:['#e8262f','#f5a623','#1faa55'][MARKI%3]});MARKI++;var tst={s:lfs,b:T.p.w,c:FG||T.p.c,a:'left',lh:1.6,ls:LS||T.p.ls,tr:TR||T.p.tr};${feat.accent ? `if(n.ac)return addRichText(n.x,n.ac,tst,x+24,w-24,y,12${EVN});` : ""}return addText(n.x,tst,x+24,w-24,y,12${EVN})}` : ""}if(MARK==='check'){var clh=lfs*1.6;items.push({k:'check',x:x,y:y+1});var cst={s:lfs,b:T.p.w,c:FG||T.p.c,a:'left',lh:1.6,ls:LS||T.p.ls,tr:TR||T.p.tr};${feat.accent ? `if(n.ac)return addRichText(n.x,n.ac,cst,x+38,w-38,y,12${EVN});` : ""}return addText(n.x,cst,x+38,w-38,y,12${EVN})}var f=font(lfs,T.p.w),lh=Math.round(lfs*1.35),lines=wrap(xf(n.x,TR||T.p.tr),f,w-20,LS||T.p.ls),out=[];for(var i=0;i<lines.length;i++)out.push({s:lines[i],x:x+20,y:y+i*lh});items.push({k:'tx',lines:[{s:'\\u2022',x:x,y:y}],font:f,color:FG||T.link,ls:0});${feat.accent ? `if(n.ac){var lst={s:lfs,b:T.p.w,c:FG||T.p.c,a:'left',lh:1.35,ls:LS||T.p.ls,tr:TR||T.p.tr};return addRichText(n.x,n.ac,lst,x+20,w-20,y,9${EVN})}` : ""}items.push({k:'tx',lines:out,font:f,color:FG||T.p.c,ls:LS||T.p.ls${EVN}});return y+lines.length*lh+9}
${feat.code ? ` if(n.t==='code'){var cs=n.sz||T.codeS;if(w<760&&n.szS)cs=n.szS;var cf=cs+'px '+T.mono,clh=Math.round(cs*1.6),cls=String(n.x).split('\\n');cx.font=cf;cx.letterSpacing='0px';var maxw=Math.max(40,w-36),wl=[];for(var ci2=0;ci2<cls.length;ci2++){var ln=cls[ci2];if(cx.measureText(ln).width<=maxw){wl.push(ln);continue}var rest=ln,first=1;while(rest.length){var take=rest.length;while(take>1&&cx.measureText(rest.slice(0,take)).width>maxw)take--;var cut=take;if(take<rest.length){var sp2=rest.lastIndexOf(' ',take);if(sp2>take*0.4)cut=sp2+1}wl.push((first?'':'  ')+rest.slice(0,cut).replace(/\\s+$/,''));rest=rest.slice(cut).replace(/^\\s+/,'');first=0}}var th=n.title?34:0;var ch=wl.length*clh+28+th;items.push({k:'code',x:x,y:y,w:w,h:ch,lines:wl,font:cf,lh:clh,title:n.title||'',hl:n.hl?1:0,th:th${EVN}});return y+ch+16}
` : ""}${feat.table ? ` if(n.t==='table'){var tr2=layTable(n,x,w,y);return tr2}
` : ""}${feat.carousel ? ` if(n.t==='car'){var cr2=layCar(n,x,w,y);return cr2}
` : ""}
 if(n.t==='a'){
${feat.pill ? `  if(n.bg){var m=pillMetrics(n),ef=n.full||(W<=760&&n.mob&&n.mob.full)||(W>760&&W<=1024&&n.tab&&n.tab.full),pw=ef?w:(n.wpx?Math.min(n.wpx,w):m.w),ph=m.h,px=alignX(AL||T.align,x,w,pw);items.push(pillItem(n,px,y,pw,ph,m,0));hits.push({x:px,y:y,w:pw,h:ph,kind:'a',n:n});return y+ph+(T.spc>=0?T.spc:14)}
` : ""}
  y+=(n.mt||0);var lfs=(W<=760&&n.szS)?n.szS:(n.sz||T.linkS),lwt=n.wt!==undefined?n.wt:(n.act?1:T.linkW),llh=n.lh||T.linkLh;var f2=font(lfs,lwt,n.f);var lls=n.lse?n.lse*lfs:(n.ls||0);cx.font=f2;cx.letterSpacing=lls+'px';var tw=cx.measureText(n.x).width,ax=alignX(AL||T.p.a,x,w,tw);var ldy=(lfs*llh-lfs*1.117)/2;items.push({k:'a',x:ax,y:y+ldy,w:tw,h:lfs+4,txt:n.x,font:f2,ls:lls,uline:(n.ul!==undefined?n.ul:T.linkU),color:FG||n.fg||T.link${EVN}});hits.push({x:ax,y:y,w:tw,h:lfs*llh,kind:'a',n:n});if(T.spc>=0||n.mb!==undefined||T.linkMb>=0)return y+lfs*llh+(n.mb!==undefined?n.mb:(T.linkMb>=0?T.linkMb:0));return y+T.p.s+16}
 if(n.t==='btn'){y+=(n.mt||0);var bm=btnMetrics(n),ef2=n.full||(W<=760&&n.mob&&n.mob.full)||(W>760&&W<=1024&&n.tab&&n.tab.full),bw=ef2?w:(n.wpx?Math.min(n.wpx,w):bm.w),bh=bm.h,bx=alignX(AL||T.align,x,w,bw);items.push(btnItem(n,bx,y,bw,bh,bm,0));hits.push({x:bx,y:y,w:bw,h:bh,kind:'btn',n:n});return y+bh+(n.mb!==undefined?n.mb:(T.spc>=0?T.spc:18))}
${feat.img ? ` if(n.t==='img'){var iw,ih,nw0=n.nw||0,nh0=n.nh||0;if(!nw0){var im0=imgFor(n.src);nw0=im0._kw||im0.naturalWidth;nh0=im0._kh||im0.naturalHeight}var asp2=pickAspect(n),ew=(W<=760&&n.wS)?n.wS:n.w,eh=(W<=760&&n.hS)?n.hS:n.h;if(asp2){iw=ew?Math.min(ew,w):w;ih=iw*asp2[1]/asp2[0]}else if(n.fit){iw=ew?Math.min(ew,w):w;ih=eh;if(W<760&&!n.hS)ih=Math.min(ih,Math.round(iw*1.2))}else{if(ew){iw=Math.min(ew,w)}else if(nw0){iw=Math.min(nw0,w)}else{iw=Math.min(w,640)}if(eh){ih=eh*(iw/(ew||iw))}else if(nw0){ih=iw*nh0/nw0}else{ih=Math.min(360,iw*0.5625)}}var im=imgFor(pickSrc(n.vars,n.src,iw*DPR));items.push({k:'img',x:alignX(AL||T.align,x,w,iw),y:y,w:iw,h:ih,im:im,alt:n.alt,r:n.r||0,r4:n.r4||null,fit:n.fit?1:0,pos:n.pos||0,posx:(W<=760&&n.posSx!==undefined)?n.posSx:(W<=1024&&n.posMx!==undefined)?n.posMx:(n.posx!==undefined?n.posx:0.5),posy:(W<=760&&n.posSy!==undefined)?n.posSy:(W<=1024&&n.posMy!==undefined)?n.posMy:(n.posy!==undefined?n.posy:(n.pos===0?0:n.pos===2?1:0.5)),bd:n.bd||'',shx:n.shx||'',hov:n.hov||null,act2:n.act2||null,foc:n.foc||null,n:n});return y+ih+(T.spc>=0?T.spc:14)}` : ""}
${feat.vid ? ` if(n.t==='vid'){var vw=Math.min(w,800),vh=n.aud?64:vw*0.5625;items.push({k:'vid',x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,n:n});hits.push({x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,kind:${feat.vlight ? `n.lb?'vidlb':'vid'` : `'vid'`},n:n});return y+vh+14}
` : ""}
 if(n.t==='in'){${feat.pills ? `if(n.type==='PILLS'){var plfs=n.ls||T.base-2,pllh=plfs*1.6;items.push({k:'tx',lines:[{s:n.lab||n.name,x:x,y:y+(pllh-plfs*1.117)/2}],font:font(plfs,800),color:FG||T.fg,ls:0});var py2=y+pllh+7,px2=x,rowH2=48;var chosen=String(n.v||'').split(',').filter(Boolean);cx.font=font(T.base,1);cx.letterSpacing='0px';for(var poi=0;poi<(n.opts||[]).length;poi++){var opt=n.opts[poi];var ow2=cx.measureText(opt).width+52;if(px2+ow2>x+w&&px2>x){px2=x;py2+=rowH2+10}items.push({k:'pillopt',x:px2,y:py2,w:ow2,h:rowH2,txt:opt,on:chosen.indexOf(opt)>=0?1:0,n:n});hits.push({x:px2,y:py2,w:ow2,h:rowH2,kind:'pill',n:n,val:opt,fo:(n.fo||0)+poi});px2+=ow2+10}return py2+rowH2}` : ""}if(T.spc<0&&!n.hgt&&!n.pad&&!n.sz){var iw2=Math.min(560,w);items.push({k:'tx',lines:[{s:n.lab||n.name,x:x,y:y}],font:font(T.base-2,1),color:T.fg,ls:0});y+=T.base+2;items.push({k:'in',x:x,y:y,w:iw2,h:40,n:n});var hi=hits.length;hits.push({x:x,y:y,w:iw2,h:40,kind:'in',n:n});if(firstInput<0)firstInput=hi;return y+52}var lfs2=n.ls||T.base-2,llh2=lfs2*1.6;items.push({k:'tx',lines:[{s:n.lab||n.name,x:x,y:y+(llh2-lfs2*1.117)/2}],font:font(lfs2,800),color:FG||T.fg,ls:0});var iy=y+llh2+7,ih2=n.hgt||(n.type==='TEXTAREA'?130:52);items.push({k:'in',x:x,y:iy,w:w,h:ih2,n:n});var hi2=hits.length;hits.push({x:x,y:iy,w:w,h:ih2,kind:'in',n:n});if(firstInput<0)firstInput=hi2;if(SELN===n&&n.opts){var oy=iy+ih2+4;for(var oi=0;oi<n.opts.length;oi++){hits.push({x:x,y:oy+oi*40,w:w,h:40,kind:'selopt',n:n,val:n.opts[oi]})}}return iy+ih2}
${feat.bind ? " if(n.t==='bind'){return layKids(n,x,w,y)}\n" : ""} if(n.t==='form'){if(formY<0)formY=y;var fy=y;if(n.title)fy=addText(n.title,{s:T.h2.s,b:T.h2.w,c:T.h2.c,a:T.h2.a,lh:T.h2.lh,ls:T.h2.ls,tr:T.h2.tr,hd:1},x,w,fy+8,10);${feat.wizard ? `if(n.wiz&&n.steps&&n.steps.length){var wcur=n._step||0;if(wcur<0||wcur>=n.steps.length)wcur=0;n._step=wcur;fy=addText('Step '+(wcur+1)+' of '+n.steps.length,{s:T.base,b:1,c:FG||T.fg,a:'left',lh:1.4,ls:0,tr:0},x,w,fy,6);items.push({k:'wizbar',x:x,y:fy,w:w,h:6,frac:(wcur+1)/n.steps.length});fy+=18;fy=addText(n.steps[wcur].label,{s:T.h3.s,b:T.h3.w,c:FG||T.h3.c,a:'left',lh:T.h3.lh,ls:T.h3.ls,tr:T.h3.tr,hd:1},x,w,fy,8);for(var wsi=0;wsi<n.steps[wcur].c.length;wsi++){fy=lay(n.steps[wcur].c[wsi],x,w,fy);if(T.spc>=0&&n.steps[wcur].c[wsi].t==='in')fy+=16}for(var woi=0;woi<n.c.length;woi++)fy=lay(n.c[woi],x,w,fy);var prevTxt=n.prevL||'Previous',nextTxt=n.nextL||'Next';var pm2=btnMetrics({x:prevTxt}),nm2=btnMetrics({x:nextTxt});var pw3=Math.max(120,pm2.w),nw3=Math.max(120,nm2.w);items.push({k:'cbtn2',x:x,y:fy,w:pw3,h:48,txt:prevTxt,dis:wcur===0?1:0});hits.push({x:x,y:fy,w:pw3,h:48,kind:'wizprev',n:n,fo:(n.fo||0)+900});if(wcur<n.steps.length-1){items.push({k:'cbtn2',x:x+pw3+12,y:fy,w:nw3,h:48,txt:nextTxt,primary:1});hits.push({x:x+pw3+12,y:fy,w:nw3,h:48,kind:'wiznext',n:n,fo:(n.fo||0)+901})}fy+=62;if(n.msg)fy=addText(n.msg,{s:T.p.s,b:1,c:n.st===2?'#137333':n.st===3?'#d93025':T.p.c,a:'left',lh:1.5},x,w,fy,12);else if(n.done)fy=addText('Thank you! Your message has been received.',{s:T.p.s,b:1,c:'#137333',a:'left',lh:1.5},x,w,fy,12);return fy+(T.spc>=0?T.spc:10)}` : ""}if(n.cols===2&&W>=760){var fgap=n.gap||16,fcw=(w-fgap)/2,rowY=fy,rowB=fy,col=0;for(var fi3=0;fi3<n.c.length;fi3++){var fc=n.c[fi3];if(fc.t==='in'&&!fc.full){var fx2=x+col*(fcw+fgap);var fb2=lay(fc,fx2,fcw,rowY);if(fb2>rowB)rowB=fb2;col++;if(col>=2){col=0;rowY=rowB+fgap;rowB=rowY}}else{if(col>0){col=0;rowY=rowB+fgap;rowB=rowY}var fb3=lay(fc,x,w,rowY);rowY=fb3+fgap;rowB=rowY}}fy=col>0?rowB:rowY-fgap}else{for(var i2=0;i2<n.c.length;i2++){fy=lay(n.c[i2],x,w,fy);if(T.spc>=0&&n.c[i2].t==='in')fy+=16}}if(n.msg)fy=addText(n.msg,{s:T.p.s,b:1,c:n.st===2?'#137333':n.st===3?'#d93025':T.p.c,a:'left',lh:1.5},x,w,fy,12);else if(n.done)fy=addText('Thank you! Your message has been received.',{s:T.p.s,b:1,c:'#137333',a:'left',lh:1.5},x,w,fy,12);return fy+(T.spc>=0?T.spc:10)}
${feat.quote ? ` if(n.t==='quote'){var qf='italic '+font(T.p.s,0),qlh=Math.round(T.p.s*1.4),qlines=wrap(n.x,qf,w-20,0),qout=[];for(var qi=0;qi<qlines.length;qi++)qout.push({s:qlines[qi],x:x+16,y:y+qi*qlh});var qh=qlines.length*qlh;items.push({k:'bar',x:x,y:y,w:4,h:qh});items.push({k:'tx',lines:qout,font:qf,color:T.p.c,ls:0});var qy=y+qh+4;if(n.attr)qy=addText('\\u2014 '+n.attr,{s:T.base-2,b:0,c:T.p.c,a:'left',lh:1.5},x+16,w-16,qy,8);return qy+10}
` : ""}
${feat.data ? ` if(n.t==='data'){items.push({k:'data',x:x,y:y,w:w,h:n.h});return y+n.h+18}
` : ""}${feat.tabs ? ` if(n.t==='tabs'){return layTabs(n,x,w,y)}
` : ""}${feat.acc ? ` if(n.t==='acc'){return layAcc(n,x,w,y)}
` : ""}${feat.modal ? ` if(n.t==='modal'){return y}
` : ""}${feat.dyn ? ` if(n.t==='dyn'){return layDyn(n,x,w,y)}
` : ""}${feat.steps ? ` if(n.t==='steps'){return laySteps(n,x,w,y)}
` : ""}${feat.mosaic ? ` if(n.t==='mosaic'){return layMosaic(n,x,w,y)}
` : ""}${feat.consent ? ` if(n.t==='consent'){return y}
` : ""}${feat.top ? ` if(n.t==='top'){return y}
` : ""} if(n.t==='spacer'){return y+n.h}
 if(n.t==='plugin'){var py=y;for(var pi=0;pi<n.ops.length;pi++)py=lay(n.ops[pi],x,w,py);for(var pj=0;pj<n.c.length;pj++)py=lay(n.c[pj],x,w,py);return py}
${feat.boxes ? ` if(n.t==='box'){
${feat.mega ? `  if(n.k==='nav'&&n.st&&n.st.mega){cx.font=font(T.base,1);cx.letterSpacing='0px';var mtw=cx.measureText('Menu').width+36;items.push({k:'cbtn2',x:x,y:y,w:mtw,h:48,txt:'Menu'});hits.push({x:x,y:y,w:mtw,h:48,kind:'megaopen',n:n,fo:n.fo||0});return y+56}
` : ""}${feat.callbar ? `  if(n.k==='callbar'){return layCallbar(n,x,w,y)}
` : ""}
${feat.sidebar ? `  if(n.k==='sidebar'){return laySidebarRow(n,x,w,y)}
` : ""}
${feat.nav ? `  if(n.k==='nav'&&W<760&&!HDR){var cxp=x,cyp=y+4,rowH=38;for(var ni2=0;ni2<n.c.length;ni2++){var nc=n.c[ni2];if(nc.t==='a'){cx.font=font(T.base-1,nc.act?1:0);cx.letterSpacing='0px';var ctw=cx.measureText(nc.x).width+28;if(cxp+ctw>x+w&&cxp>x){cxp=x;cyp+=rowH+8}items.push({k:'chip',x:cxp,y:cyp,w:ctw,h:rowH,txt:nc.x,font:font(T.base-1,nc.act?1:0),act:nc.act?1:0,fg:FG||nc.fg||T.link,bg:nc.bg||''${edit?",e:(nc.e===undefined?-1:nc.e)":""}});hits.push({x:cxp,y:cyp,w:ctw,h:rowH,kind:'a',n:nc});cxp+=ctw+8}else{if(cxp>x){cxp=x;cyp+=rowH+8}cyp=lay(nc,x,w,cyp)}}return cyp+rowH+12}
` : ""}  if(n.k==='nav'){
   if(T.spc<0&&!T.hdrH){var f4s=T.base;cx.font=font(f4s,0);cx.letterSpacing='0px';var tot=0;for(var q=0;q<n.c.length;q++){var qc=n.c[q];if(qc.t==='a')tot+=cx.measureText(qc.x).width+(qc.bg?44+22:22)}if(HDR&&tot-22>w&&tot>22){f4s=Math.max(10,T.base*w/(tot-22));cx.font=font(f4s,0);tot=0;for(var q3=0;q3<n.c.length;q3++){var qc3=n.c[q3];if(qc3.t==='a')tot+=cx.measureText(qc3.x).width+(qc3.bg?44+22:22)}}var f4=font(f4s,0);cx.font=f4;cx.letterSpacing='0px';var nx=HDR?x+Math.max(0,w-(tot-22)):x+Math.max(0,(w-(tot-22))/2),ny=y+6;for(var i3=0;i3<n.c.length;i3++){var c=n.c[i3];if(c.t==='a'){var tw2=cx.measureText(c.x).width;if(c.bg){var pw2=tw2+44,ph2=Math.max(44,T.base+22);if(!HDR&&nx+pw2>x+w&&nx>x){nx=x;ny+=ph2+8}items.push({k:'pill',x:nx,y:ny-4,w:pw2,h:ph2,txt:c.x,font:font(T.base,1),bg:c.bg,fg:c.fg||'#ffffff',r:c.rad!==undefined?c.rad:999,bd:c.bd||''${EVC}});hits.push({x:nx,y:ny-4,w:pw2,h:ph2,kind:'a',n:c});nx+=pw2+22}else{if(!HDR&&nx+tw2>x+w&&nx>x){nx=x;ny+=T.base+16}if(c.act&&HDR)items.push({k:'navact',x:nx-8,y:ny-5,w:tw2+16,h:T.base+14});items.push({k:'a',x:nx,y:ny,w:tw2,h:T.base+4,txt:c.x,font:f4,color:FG||c.fg||T.link,nav:1${EVC}});hits.push({x:nx,y:ny,w:tw2,h:T.base+4,kind:'a',n:c});nx+=tw2+22}}else{ny=lay(c,x,w,ny);nx=x}}return ny+T.base+22}
   var nfs=T.linkS,nwt=T.linkW,nlh=T.linkLh;cx.font=font(nfs,nwt);cx.letterSpacing='0px';var ntot=0,ncnt=0;for(var q2=0;q2<n.c.length;q2++){var qc2=n.c[q2];if(qc2.t==='a'&&!qc2.bg){ntot+=cx.measureText(qc2.x).width+24;ncnt++}else if(qc2.t==='a'){ntot+=pillMetrics(qc2).w;ncnt++}}if(ncnt>1)ntot+=4*(ncnt-1);if(HDR&&ntot>w&&ntot>0){nfs=Math.max(10,nfs*w/ntot);cx.font=font(nfs,nwt);cx.letterSpacing='0px';ntot=0;for(var q4=0;q4<n.c.length;q4++){var qc4=n.c[q4];if(qc4.t==='a'&&!qc4.bg)ntot+=cx.measureText(qc4.x).width+24;else if(qc4.t==='a')ntot+=pillMetrics(qc4).w}if(ncnt>1)ntot+=4*(ncnt-1)}var nnx=HDR?x+Math.max(0,w-ntot):x+Math.max(0,(w-ntot)/2),nny=y,nboxH=nfs*nlh+24;for(var i4=0;i4<n.c.length;i4++){var nc2=n.c[i4];if(nc2.t==='a'){if(nc2.bg){var npm=pillMetrics(nc2);items.push(pillItem(nc2,nnx,nny+(nboxH-npm.h)/2,npm.w,npm.h,npm,0));hits.push({x:nnx,y:nny,w:npm.w,h:nboxH,kind:'a',n:nc2});nnx+=npm.w+4}else{cx.font=font(nfs,nwt);cx.letterSpacing='0px';var ntw=cx.measureText(nc2.x).width,nbw=ntw+24;if(nc2.act&&HDR)items.push({k:'navact',x:nnx,y:nny,w:nbw,h:nboxH});items.push({k:'a',x:nnx+12,y:nny+(nboxH-nfs*1.117)/2,w:ntw,h:nfs+4,txt:nc2.x,font:font(nfs,nc2.wt!==undefined?nc2.wt:nwt),color:FG||nc2.fg||T.link,nav:1${EVC}});hits.push({x:nnx,y:nny,w:nbw,h:nboxH,kind:'a',n:nc2});nnx+=nbw+4}}else{nny=lay(nc2,x,w,nny);nnx=x}}return nny+nboxH}
${feat.boxst ? `  var st=n.st||{};
  if(st.mob&&W<=760)st=Object.assign({},st,st.mob);else if(st.tab&&W>760&&W<=1024)st=Object.assign({},st,st.tab);
  if(hideMatch(st.hide))return y;
  var y0=y+(st.mt||0);
  var bx=x,bw=w;
  if(st.wpx){bw=Math.min(st.wpx,w);bx=alignX(st.al||'center',x,w,bw)}
  else if(st.wpc!==undefined&&st.wpc<100){bw=w*st.wpc/100;bx=alignX(st.al||'center',x,w,bw)}
  else if(st.wch){cx.font=font(st.sz||T.p.s,0,st.f);cx.letterSpacing='0px';bw=Math.min(w,st.wch*cx.measureText('0').width);bx=alignX(st.al||'center',x,w,bw)}
  if(W<=760&&st.wS){bw=Math.min(st.wS,w);bx=alignX(st.al||'left',x,w,bw)}
  var fb=n.k==='section'&&st.fb;
  var explicitW=st.wpx||(st.wpc!==undefined&&st.wpc<100)||st.wch;
  var bleed=((BL&&(n.k==='header'||n.k==='section'||n.k==='footer')&&(st.bg||st.img))||fb)&&!explicitW;
  if(!bleed&&(st.ml||st.mr)){bx+=(st.ml||0);bw=Math.max(0,bw-(st.ml||0)-(st.mr||0))}
  var ccx=bx,ccw=bw;
  if(bleed){ccx=colX();ccw=colW()}
  else if(explicitW&&(n.k==='section'||n.k==='header'||n.k==='footer')){ccx=bx+20;ccw=Math.max(0,bw-40)}
  // FULLBLEED + PADDING "0": inner content runs edge-to-edge.
  if(fb&&st.pt===0&&st.pr===0&&st.pb===0&&st.pl===0){ccx=0;ccw=W}
  var pt=st.pt,pr=st.pr,pb=st.pb,pl=st.pl;
  if(pt===undefined){if(n.k==='header'&&st.bg){pt=10;pb=16;pl=0;pr=0}else if(st.bg||st.img){var isBand=n.k==='section'||n.k==='footer';pt=INCOL?16:(isBand?24:20);pb=INCOL?16:(isBand?24:20);pl=20;pr=20}else{pt=0;pb=0;pl=0;pr=0}}
  var mark=items.length,hmark=hits.length;
  var svFG=FG,svAL=AL,svSZ=SZ,svLS=LS,svTR=TR,svBL=BL,svLSE=LSE,svLH=LHOV,svFNT=FNT,svWT=WTOV,svSTK=STK,svMARK=MARK,svMARKI=MARKI,svITG=ITG,svNWRG=NWRG,svELLG=ELLG;
  if(st.fg)FG=st.fg;else if(n.k==='header'&&st.bg)FG=T.hdrFg;else if(n.k==='section'&&st.bg&&T.secFg)FG=T.secFg;
  if(st.al)AL=st.al;if(st.sz)SZ=st.sz;if(st.ls)LS=st.ls;if(st.tr)TR=st.tr;
  if(st.lse)LSE=st.lse;if(st.lh)LHOV=st.lh;if(st.f)FNT=st.f;if(st.wt!==undefined)WTOV=st.wt;if(st.tstk)STK=st.tstk;
  if(st.it)ITG=1;if(st.nwr)NWRG=1;if(st.ell)ELLG=1;
  if(W<=760&&st.szS)SZ=st.szS;
  if(W<=760&&st.padS){pt=st.padS[0];pr=st.padS[1];pb=st.padS[2];pl=st.padS[3]}
  if(n.k==='list'&&st.marker){MARK=st.marker;MARKI=0}
  BL=n.k==='main'?BL:0;
  var bdp=(typeof bdParse!=='undefined')?bdParse:function(){return{w:0}};
  var bdwA=st.bd?bdp(st.bd).w:0;
  var bdlW=st.bdl?bdp(st.bdl).w:bdwA,bdrW=st.bdr?bdp(st.bdr).w:bdwA,bdtW=st.bdt?bdp(st.bdt).w:bdwA,bdbW=st.bdb?bdp(st.bdb).w:bdwA;
  var cix=ccx+pl+bdlW,ciw=Math.max(0,ccw-pl-pr-bdlW-bdrW);
  var hdrExact=0;
  var by=y0+bdtW+pt;
  if(n.k==='header'&&st.bg&&T.hdrH>0){
   HDR=1;hdrExact=1;by=layHeaderExact(n,cix,ciw,y0);HDR=0;pb=0;
  }else if(n.k==='header'&&st.bg){
   HDR=1;
   var hx=cix,hw=ciw,hy=by,headY=-1,headW=0,imgOff=0,pillW=0,imgB=0;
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
${feat.columns ? `   by=layColumns(n,cix,ciw,by,st);
` : `   for(var ci=0;ci<n.c.length;ci++)by=lay(n.c[ci],cix,ciw,by);
`}  }else{
   if((n.k==='section'||n.k==='footer')&&!st.bg&&!st.img&&st.pt===undefined){items.push({k:'div',x:cix,y:by+14,w:ciw});by+=34}
${feat.split ? `   if(st.split&&W>=820&&n.c.length>=2){var sw2=Math.round(ciw*5/12),fw2=ciw-sw2-32;var smark=items.length,shmark=hits.length;var sbot=lay(n.c[0],cix,sw2,by);var fbot=by;for(var sfi=1;sfi<n.c.length;sfi++)fbot=lay(n.c[sfi],cix+sw2+32,fw2,fbot);var totalH2=Math.max(sbot,fbot)-by;var maxShift=Math.max(0,totalH2-(sbot-by));var sdy=Math.max(0,Math.min(maxShift,(SY+96)-by));if(sdy>0)shiftItems(smark,shmark,0,sdy);by+=totalH2;
   }else` : ""}${feat.hover ? ` if(st.hovR){var hovIdx=[];for(var hci=0;hci<n.c.length;hci++){var hcm=items.length;by=lay(n.c[hci],cix,ciw,by);if(n.c[hci].st&&n.c[hci].st.ovl){for(var hii=hcm;hii<items.length;hii++)hovIdx.push(hii)}}n._hovIdx=hovIdx;
   }else` : ""}${feat.boxes ? `   by=layKids(n,cix,ciw,by);` : `   for(var i4=0;i4<n.c.length;i4++)by=lay(n.c[i4],cix,ciw,by);`}
  }
  var bh=(by-y0)+pb+(hdrExact?0:bdbW);
  if(st.minh)bh=Math.max(bh,st.minh);
  if(st.hpx&&!hdrExact){var ct=1e9,cb=-1e9;for(var ci3=mark;ci3<items.length;ci3++){var bb4=itBounds(items[ci3]);if(bb4[0]<ct)ct=bb4[0];if(bb4[1]>cb)cb=bb4[1]}for(var ch3=hmark;ch3<hits.length;ch3++){if(hits[ch3].y<ct)ct=hits[ch3].y;var hb=hits[ch3].y+hits[ch3].h;if(hb>cb)cb=hb}var span=cb>ct?cb-ct:0;if(bh>st.hpx&&span<=st.hpx){var dy=(st.hpx-span)/2-(ct-y0);if(dy>0){for(var ci4=mark;ci4<items.length;ci4++){items[ci4].y+=dy;if(items[ci4].lines){for(var cj3=0;cj3<items[ci4].lines.length;cj3++)items[ci4].lines[cj3].y+=dy}}for(var ch4=hmark;ch4<hits.length;ch4++)hits[ch4].y+=dy}bh=st.hpx}else if(st.hpx>bh)bh=st.hpx}
  if(st.wfit&&!bleed){var fright=measureRight(mark);bw=Math.min(w,(fright-(bx+pl+bdlW))+pl+pr+bdlW+bdrW);var fbx=alignX(st.al||'left',x,w,bw);if(fbx!==bx){shiftItems(mark,hmark,fbx-bx,0);bx=fbx}}
  FG=svFG;AL=svAL;SZ=svSZ;LS=svLS;TR=svTR;BL=svBL;LSE=svLSE;LHOV=svLH;FNT=svFNT;WTOV=svWT;STK=svSTK;MARK=svMARK;MARKI=svMARKI;ITG=svITG;NWRG=svNWRG;ELLG=svELLG;
  var bandIt=null;
  if(st.bg||st.img){bandIt={k:st.img?'bgimg':'band',x:bleed?0:bx,y:y0,w:bleed?W:bw,h:bh,bg:st.bg||T.bg,r:bleed?0:(st.rad||0),r4:bleed?null:(st.r4||null),ovf:st.ovf||0,bgsz:st.bgsz||'',bgpx:st.bgpx,bgpy:st.bgpy,bd:st.bd||'',sh:st.sh||0,shx:st.shx||'',glow:st.glow||'',bdl:st.bdl||'',bdr:st.bdr||'',bdt:st.bdt||'',bdb:(n.k==='header'&&T.hdrBd)?T.hdrBd:(st.bdb||''),blur:st.blur||0,hov:st.hov||null,act:st.act||null,foc:st.foc||null,src:st.img||'',ov:st.ov||'',vars:st.vars||null};items.splice(mark,0,bandIt)}
  else if(fb||st.bd||st.sh||st.shx||st.glow||st.bdl||st.bdr||st.bdt||st.bdb||st.hov||st.act||st.foc||st.ovf){bandIt={k:'band',x:bleed?0:bx,y:y0,w:bleed?W:bw,h:bh,bg:'',r:st.rad||0,r4:st.r4||null,ovf:st.ovf||0,bd:st.bd||'',sh:st.sh||0,shx:st.shx||'',glow:st.glow||'',bdl:st.bdl||'',bdr:st.bdr||'',bdt:st.bdt||'',bdb:st.bdb||'',blur:st.blur||0,hov:st.hov||null,act:st.act||null,foc:st.foc||null};items.splice(mark,0,bandIt)}
${feat.fx ? `  if(n.fx){if(bandIt&&n.fx.px!==undefined&&bandIt.k==='bgimg')bandIt.px=n.fx.px;var fxBleed=(BL&&(n.k==='header'||n.k==='section'||n.k==='footer'))||(n.k==='section'&&st.fb);var fxIt={k:'fxband',x:fxBleed?0:bx,y:y0,w:fxBleed?W:bw,h:bh,r:fxBleed?0:(st.rad||0),fx:n.fx,seed:mark*31+7};items.splice(bandIt?mark+1:mark,0,fxIt)}
` : ""}  if(bandIt)bandIt.rng=[mark,items.length-1];
${feat.hover ? `  if(st.hovR&&n._hovIdx){for(var hxi=0;hxi<n._hovIdx.length;hxi++){items[n._hovIdx[hxi]].hovCard={x:bx,y:y0,w:bw,h:bh}}n._hovIdx=null}
` : ""}${feat.card ? `  if(n.ix){hits.splice(hmark,0,{x:bx,y:y0,w:bw,h:bh,kind:'card',n:n,fo:n.fo||0})}
` : ""}${feat.sticky ? `  if(st.stk){for(var si2=mark;si2<items.length;si2++)items[si2].st=1;for(var sh2=hmark;sh2<hits.length;sh2++)hits[sh2].st=1}
` : ""}  return y0+bh+(st.mb||0)+(T.spc>=0?T.spc:(bleed?0:(INCOL?10:(st.bg||st.img?18:10))))}` : `  var by=y;if(n.k==='section'||n.k==='footer'){items.push({k:'div',x:x,y:by+14,w:w});by+=34}${feat.boxes ? `by=layKids(n,x,w,by);` : `for(var i4=0;i4<n.c.length;i4++)by=lay(n.c[i4],x,w,by);`}return by+10}`}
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
${feat.live ? `/* Live-Data (spec 3.12): refresh bind scenes from the backend.
   Snapshot rows stay until a fetched payload validates whole;
   values are drawn as canvas text (inert by construction) and
   URLs pass the same allowlist as the HTML runtime. */
function liveBindsOf(nodes,out){for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='bind'&&n.lv)out.push(n);if(n.c)liveBindsOf(n.c,out)}return out}
function lvFmt(v){if(typeof v==='number'){if(!isFinite(v))return '';if(v===Math.floor(v))return String(v);return v.toFixed(2).replace(/\\.?0+$/,'')}if(typeof v==='boolean')return v?'true':'false';if(v===null||v===undefined)return '';return String(v)}
function lvSub(s,row){return String(s).replace(/\\{\\{|\\{([a-z][a-z0-9_-]*)\\}/g,function(m,f){return m==='{{'?'{':lvFmt(row[f])})}
function lvUrlOk(u){u=String(u);if(!u||/[\\s\\\\\\u0000-\\u001f\\u007f]/.test(u)||u.indexOf('//')===0)return false;if(/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(u))return /^(https?|mailto|tel):/i.test(u);return true}
function lvCleanHref(v){if(/^[a-z][a-z0-9+.-]*:/i.test(v)||v.indexOf('//')===0||v.charAt(0)==='#')return v;var parts=v.split(/([?#].*)$/);var path=parts[0];var suffix=parts[1]||'';if(/(^|\\/)index\\.html?$/i.test(path))path=path.replace(/index\\.html?$/i,'');else if(/\\.html?$/i.test(path))path=path.replace(/\\.html?$/i,'')+'/';if(path.charAt(0)!=='/'&&location.pathname.length>1&&location.pathname.charAt(location.pathname.length-1)==='/')path='../'+path.replace(/^\\.\\//,'');return path+suffix}
function lvFieldOk(f,v){if(v===undefined||v===null||v==='')return !f.rq;switch(f.ty){case 'TEXT':case 'LONGTEXT':return typeof v==='string';case 'NUMBER':return typeof v==='number'&&isFinite(v);case 'MONEY':return typeof v==='number'&&isFinite(v)&&v>=0;case 'BOOLEAN':return typeof v==='boolean';case 'CHOICE':return typeof v==='string'&&(!f.ch||f.ch.indexOf(v)>=0);case 'DATE':return typeof v==='string'&&/^\\d{4}-\\d{2}-\\d{2}$/.test(v);case 'EMAIL':return typeof v==='string'&&/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(v);case 'PHONE':return typeof v==='string'&&/^[+()\\d\\s.-]{5,}$/.test(v);case 'URL':return typeof v==='string'&&/^https?:\\/\\//i.test(v);default:return false}}
function lvRowsOf(payload){var rows=null;if(Array.isArray(payload))rows=payload;else if(payload&&Array.isArray(payload.rows))rows=payload.rows;else if(payload&&Array.isArray(payload.records))rows=payload.records;if(!rows)return null;var out=[];for(var i=0;i<rows.length;i++){var r=rows[i];if(r&&(r.deleted===true||r._deleted===true))continue;if(r&&r.fields&&typeof r.fields==='object')r=r.fields;out.push(r)}return out}
function lvSubNode(n,row){if(typeof n.x==='string')n.x=lvSub(n.x,row);if(n.ac)for(var i=0;i<n.ac.length;i++)n.ac[i].s=lvSub(n.ac[i].s,row);if(typeof n.href==='string'){var h=lvSub(n.href,row);n.href=lvUrlOk(h)?lvCleanHref(h):'#'}if(typeof n.src==='string'){var s=lvSub(n.src,row);n.src=lvUrlOk(s)?s:''}if(typeof n.alt==='string')n.alt=lvSub(n.alt,row);if(typeof n.attr==='string')n.attr=lvSub(n.attr,row);if(n.c)for(var j=0;j<n.c.length;j++)lvSubNode(n.c[j],row);if(n.slides)for(var k=0;k<n.slides.length;k++){var sl=n.slides[k];if(typeof sl.src==='string'){var ss=lvSub(sl.src,row);sl.src=lvUrlOk(ss)?ss:''}if(typeof sl.alt==='string')sl.alt=lvSub(sl.alt,row);if(typeof sl.cap==='string')sl.cap=lvSub(sl.cap,row)}}
function lvApply(n,rows){if(!rows.length){n.c=[{t:'p',x:n.lv.em}];return}var out=[];for(var i=0;i<rows.length;i++){var c=JSON.parse(JSON.stringify(n.tpl));for(var j=0;j<c.length;j++)lvSubNode(c[j],rows[i]);out.push({t:'box',k:'stack',c:c})}n.c=out}
function lvFetch(n){if(!n.lv||!n.lv.u)return Promise.resolve();var h={Accept:'application/json'};if(n.lv.k){h.apikey=n.lv.k;h.Authorization='Bearer '+n.lv.k}if(n._lvTag)h['If-None-Match']=n._lvTag;return fetch(n.lv.u,{headers:h,cache:'no-store'}).then(function(r){if(r.status===304)return;n._lvTag=r.headers.get('etag')||n._lvTag;if(!r.ok)throw new Error('live fetch');return r.json().then(function(p){var rows=lvRowsOf(p);if(!rows)return;for(var i=0;i<rows.length;i++){var r2=rows[i];if(!r2||typeof r2!=='object'||Array.isArray(r2))return;for(var j=0;j<n.lv.f.length;j++){if(!lvFieldOk(n.lv.f[j],r2[n.lv.f[j].n]))return}}n.rows=rows;lvApply(n,rows);layout();draw()})}).catch(function(){})}
var LVBINDS=liveBindsOf(S,[]);
LVBINDS.forEach(function(n){lvFetch(n);if(n.lv.rf>0)setInterval(function(){lvFetch(n)},n.lv.rf*1000)});
window.KelikLive={refresh:function(){LVBINDS.forEach(function(n){lvFetch(n)})},binds:function(){return LVBINDS.map(function(n){return{table:n.table,rows:(n.rows||[]).length}})}};
` : ""}
${feat.data ? `var DPANELS=null;
function dataNodesOf(nodes,out){for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='data')out.push(n);if(n.t==='box'||n.t==='form'${feat.bind ? "||n.t==='bind'" : ""})dataNodesOf(n.c,out);if(n.t==='plugin'){dataNodesOf(n.ops,out);dataNodesOf(n.c,out)}}return out}
function kdEl(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined&&text!==null)e.textContent=text;return e}
function buildDataPanels(){DPANELS=[];var nodes=dataNodesOf(S,[]);nodes.forEach(function(n){
 var sec=kdEl('section','kelik-data kelik-data-panel');
 sec.setAttribute('data-kelik-table',n.table);sec.setAttribute('data-kelik-view',n.view);if(n.be)sec.setAttribute('data-kelik-backend',n.be);
 if(n.view==='call'){
  var cb=kdEl('button','kd-btn kd-primary',n.tail);cb.type='button';cb.setAttribute('data-kelik-call',n.act||'');
  if(n.prm)Object.keys(n.prm).forEach(function(k){cb.setAttribute('data-param-'+k,n.prm[k])});
  sec.appendChild(cb);var cst=kdEl('p','kd-status','');cst.setAttribute('role','status');sec.appendChild(cst);
  document.body.appendChild(sec);DPANELS.push(sec);return;
 }
 if(n.view==='shop'){
  sec.innerHTML=n.shopHtml||'';
  document.body.appendChild(sec);DPANELS.push(sec);return;
 }
 if(n.view==='pay'){
  var pa=kdEl('a','kd-btn kd-primary',n.tail);pa.setAttribute('data-kelik-pay','');pa.setAttribute('href',n.href||'#');
  if(n.pl)pa.setAttribute('data-kelik-pay-link',n.pl);
  if(n.pa)pa.setAttribute('data-kelik-pay-amount',n.pa);
  if(n.po)pa.setAttribute('data-kelik-pay-order',n.po);
  sec.appendChild(pa);var pst=kdEl('p','kd-status','');pst.setAttribute('role','status');pst.setAttribute('data-kelik-pay-status','');sec.appendChild(pst);
  document.body.appendChild(sec);DPANELS.push(sec);return;
 }
 if(n.view==='table'){sec.setAttribute('data-kelik-editable',n.ed?'true':'false');if(n.lv)sec.setAttribute('data-kelik-live','true');if(n.rc){sec.setAttribute('data-kelik-rowcall',n.rc);sec.setAttribute('data-kelik-rowcall-label',n.rcl||'')}if(n.fl)sec.setAttribute('data-kelik-filter',n.fl);if(n.jn)sec.setAttribute('data-kelik-join',n.jn);if(n.pg)sec.setAttribute('data-kelik-page',n.pg);if(n.sr)sec.setAttribute('data-kelik-search',n.sr);if(n.so)sec.setAttribute('data-kelik-sort',n.so)}else if(n.view==='stats'){sec.setAttribute('data-kelik-sum',n.sm||'');if((n.sk||[]).indexOf('count')>=0)sec.setAttribute('data-kelik-count','true');if((n.sk||[]).indexOf('recent')>=0)sec.setAttribute('data-kelik-recent','true')}else sec.setAttribute('data-kelik-submit',n.sub||'direct');
 sec.appendChild(kdEl('h2',null,n.title));
 sec.appendChild(kdEl('p','kd-note',n.note));
 if(n.view==='stats'){
  var stats=kdEl('div','kd-stats');
  (n.sk||[]).forEach(function(key,i){var card=kdEl('div','kd-stat');card.appendChild(kdEl('span','kd-stat-label',n.labels[i]||key));var val=kdEl('strong','kd-stat-value','');val.setAttribute('data-kelik-stat-value',key);card.appendChild(val);stats.appendChild(card)});
  sec.appendChild(stats);
 }else if(n.view==='table'){
  var mount=kdEl('div','kd-mount');var tbl=kdEl('table','kd-table');var thead=kdEl('thead');var tr=kdEl('tr');
  n.labels.forEach(function(l){tr.appendChild(kdEl('th',null,l))});
  thead.appendChild(tr);tbl.appendChild(thead);tbl.appendChild(kdEl('tbody'));mount.appendChild(tbl);sec.appendChild(mount);
 }else{
  var form=kdEl('form','kd-form');
  n.fields.forEach(function(f,i){
   var wrap=kdEl('div','kd-field');wrap.appendChild(kdEl('label',null,n.labels[i]));
   var inp;
   if(f.rl){inp=kdEl('select');inp.setAttribute('data-kelik-relation',f.rl);var o0=kdEl('option',null,'Choose…');o0.value='';inp.appendChild(o0)}
   else{inp=kdEl('input');inp.type=f.ty==='EMAIL'?'email':f.ty==='TEL'?'tel':f.ty==='NUMBER'?'number':f.ty==='DATE'?'date':f.ty==='PASSWORD'?'password':(f.ty==='URL'||f.ty==='IMAGE')?'url':'text'}
   inp.name=f.n;inp.setAttribute('data-field',f.n);if(f.rq)inp.required=true;
   wrap.appendChild(inp);form.appendChild(wrap);
  });
  var btn=kdEl('button','kd-btn kd-primary',n.tail);btn.type='submit';form.appendChild(btn);sec.appendChild(form);
 }
 var st=kdEl('p','kd-status',(n.view==='table'||n.view==='stats')?n.tail:'');st.setAttribute('role','status');sec.appendChild(st);
 document.body.appendChild(sec);DPANELS.push(sec);
})}
function syncDataPanels(){if(!DPANELS)buildDataPanels();var rects=[];for(var i=0;i<items.length;i++)if(items[i].k==='data')rects.push(items[i]);for(var j=0;j<DPANELS.length;j++){var p=DPANELS[j],r=rects[j];if(!r){p.style.display='none';continue}p.style.display='';p.style.left=r.x+'px';p.style.top=r.y+'px';p.style.width=r.w+'px';p.style.height=r.h+'px'}}
` : ""}${feat.code ? `function lumOf(c){var m=/^#([0-9a-fA-F]{6})$/.exec(c||'');if(!m)return 1;var v=parseInt(m[1],16);return (0.299*(v>>16&255)+0.587*(v>>8&255)+0.114*(v&255))/255}
function drawCodeLine(ln,x,y){var dark=lumOf(T.codeBg)<0.45;var kc=dark?'#ff7b72':'#cf222e',sc=dark?'#a5d6ff':'#0a3069',cc=dark?'#8b949e':'#6e7781',nc=dark?'#79c0ff':'#0550ae';var KW={PAGE:1,HEAD:1,STYLE:1,BODY:1,SCRIPT:1,H1:1,H2:1,H3:1,P:1,TEXT:1,ITEM:1,CODE:1,CELL:1,HEADER:1,NAV:1,MAIN:1,SECTION:1,FOOTER:1,DIV:1,LIST:1,TABLE:1,SIDEBAR:1,ROW:1,COLUMNS:1,CAROUSEL:1,CALLBAR:1,IMAGE:1,LINK:1,BUTTON:1,INPUT:1,VIDEO:1,FORM:1,SLIDE:1,END:1,ACCENT:1,TITLE:1,HIGHLIGHT:1,TRUE:1,FALSE:1};function seg(t,c){if(!t)return;cx.fillStyle=c;cx.fillText(t,x,y);x+=cx.measureText(t).width}var i=0;while(i<ln.length){var ch=ln[i];if(ch==='/'&&ln[i+1]==='/'){seg(ln.slice(i),cc);break}if(ch==='"'){var j=i+1;while(j<ln.length){if(ln.charCodeAt(j)===92){j+=2;continue}if(ln[j]==='"'){j++;break}j++}seg(ln.slice(i,j),sc);i=j;continue}if(ch>='A'&&ch<='Z'){var k=i+1;while(k<ln.length&&((ln[k]>='A'&&ln[k]<='Z')||(ln[k]>='0'&&ln[k]<='9')))k++;var w=ln.slice(i,k);seg(w,KW[w]?kc:T.codeFg);i=k;continue}if(ch>='0'&&ch<='9'){var d=i+1;while(d<ln.length&&((ln[d]>='0'&&ln[d]<='9')||ln[d]==='.'))d++;seg(ln.slice(i,d),nc);i=d;continue}var p=i+1;while(p<ln.length){var pc=ln[p];if(pc==='"'||(pc>='A'&&pc<='Z')||(pc>='0'&&pc<='9')||(pc==='/'&&ln[p+1]==='/'))break;p++}seg(ln.slice(i,p),T.codeFg);i=p}}
` : ""}function itBounds(it){var ls=it.lines;if(ls&&ls.length&&(it.k==='tx'||it.k==='txr'))return[ls[0].y-4,ls[ls.length-1].y+28];var y0=it.y||0;return[y0,y0+(it.h||2)]}
function stkParse(stk){var m=/^([0-9.]+)px\\s+(.+)$/.exec(stk||'');return m?{w:parseFloat(m[1]),c:m[2]}:{w:1,c:'#000000'}}
function stateOf(it){if(ACTSET[it._i]&&(it.act2||it.act))return it.act2||it.act;if(HOVSET[it._i]&&it.hov)return it.hov;if(it.foc&&focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].n===it.n)return it.foc;return null}
${feat.fx ? `var FXNOW=0,FXON=0,FXLOOP=0,FXEMA=16,FXSCALE=1,FXLAST=0,FXSLOW=0;
function fxRand(seed,i,salt){var v=Math.sin(seed*127.1+i*311.7+salt*74.7)*43758.5453;return v-Math.floor(v)}
function fxRgba(hex,a){var m=/^#([0-9a-fA-F]{3,8})$/.exec(hex||'');if(!m)return 'rgba(110,155,255,'+a+')';var h=m[1];if(h.length===3||h.length===4)h=h.split('').map(function(c){return c+c}).join('');return 'rgba('+parseInt(h.slice(0,2),16)+','+parseInt(h.slice(2,4),16)+','+parseInt(h.slice(4,6),16)+','+a+')'}
function drawFx(it){FXON=1;var fx=it.fx;cx.save();rr(it.x,it.y,it.w,it.h,it.r||0);cx.clip();var off=0;if(fx.px!==undefined&&!RM){off=Math.max(-it.h*0.12,Math.min(it.h*0.12,((it.y+it.h/2)-(SY+H/2))*fx.px*0.4))}
${feat.fxG ? `if(fx.g){var ang=(fx.g.ang||135)*Math.PI/180;var dx=Math.sin(ang),dy=-Math.cos(ang);var L=Math.hypot(it.w,it.h)/2;var cxm=it.x+it.w/2,cym=it.y+it.h/2+off;var gr=cx.createLinearGradient(cxm-dx*L,cym-dy*L,cxm+dx*L,cym+dy*L);var ph=RM?0.5:0.5+0.18*Math.sin(FXNOW/2800);gr.addColorStop(0,fx.g.a);gr.addColorStop(ph,fx.g.b);gr.addColorStop(1,fx.g.a);cx.fillStyle=gr;cx.fillRect(it.x,it.y,it.w,it.h)}` : ""}
${feat.fxP ? `if(fx.p&&!RM){var total=fx.p.n;var scale=Math.max(0.35,Math.min(1,it.w/900))*FXSCALE;var active=Math.max(6,Math.round(total*scale));var t=FXNOW/1000;cx.fillStyle=fxRgba(fx.p.c,0.55);var pts=[];for(var i=0;i<active;i++){var bx=fxRand(it.seed,i,1),by=fxRand(it.seed,i,2);var va=fxRand(it.seed,i,3)*6.2832;var vs=(0.25+fxRand(it.seed,i,4)*0.75)*fx.p.s;var px2=(bx+Math.cos(va)*vs*42*t/Math.max(1,it.w))%1;if(px2<0)px2+=1;var py2=(by+Math.sin(va)*vs*42*t/Math.max(1,it.h))%1;if(py2<0)py2+=1;var X=it.x+px2*it.w,Y=it.y+py2*it.h+off*0.5;pts.push([X,Y]);cx.beginPath();cx.arc(X,Y,1.1+fxRand(it.seed,i,5)*1.4,0,6.2832);cx.fill()}if(fx.p.l){cx.strokeStyle=fxRgba(fx.p.c,0.16);cx.lineWidth=1;for(var a=0;a<pts.length;a++){for(var b=a+1;b<pts.length;b++){var ddx=pts[a][0]-pts[b][0],ddy=pts[a][1]-pts[b][1];if(ddx*ddx+ddy*ddy<12100){cx.beginPath();cx.moveTo(pts[a][0],pts[a][1]);cx.lineTo(pts[b][0],pts[b][1]);cx.stroke()}}}}}` : ""}
cx.restore()}
` : ""}function drawSet(stk){var drawn=0,vT=SY-240,vB=SY+H+240;var CLIPS={};for(var ci3=0;ci3<items.length;ci3++){var cit2=items[ci3];if(cit2.ovf&&cit2.rng){for(var cj3=cit2.rng[0]+1;cj3<=cit2.rng[1];cj3++)CLIPS[cj3]={x:cit2.x,y:cit2.y,w:cit2.w,h:cit2.h,r:cit2.r||0,r4:cit2.r4||null}}}var LIFTS={};for(var li=0;li<items.length;li++){var lit=items[li];var lp=ACTSET[li]?(lit.act||lit.act2):(HOVSET[li]?lit.hov:null);var lift=lp&&lp.lift?lp.lift:0;if(lift){if(lit.rng){for(var lj=lit.rng[0];lj<=lit.rng[1];lj++)LIFTS[lj]=-lift}else LIFTS[li]=-lift}}for(var i=0;i<items.length;i++){var it=items[i];it._i=i;var dy=LIFTS[i]||0;if(dy){it=Object.assign({},it);it.y=(it.y||0)+dy;if(it.lines){it.lines=it.lines.map(function(L){var c2=Object.assign({},L);c2.y=L.y+dy;return c2})}}if((it.st||0)!==stk)continue;var clipR=CLIPS[i];if(clipR){cx.save();if(clipR.r4)rr4(clipR.x,clipR.y,clipR.w,clipR.h,clipR.r4);else rr(clipR.x,clipR.y,clipR.w,clipR.h,clipR.r);cx.clip()}if(stk===0${feat.carousel ? `&&it.k!=='clip'&&it.k!=='unclip'` : ""}){var bb=itBounds(it);if(bb[1]<vT||bb[0]>vB){if(clipR)cx.restore();continue}}drawn++;${feat.reveal ? `var rvOn=0;if(it.rv&&stk===0){var rp=IXRM?1:Math.max(0,Math.min(1,(SY+H-((it.rvY||0)+(it.rvO||0)))/Math.max(120,H*0.3)));if(rp<1){cx.save();rvOn=1;if(it.rv==='fade')cx.globalAlpha=rp;else if(it.rv==='slide'){cx.globalAlpha=rp;cx.translate(0,(1-rp)*24)}else{var rb=itBounds(it);var rcx=(it.x||0)+(it.w||0)/2,rcy=(rb[0]+rb[1])/2;cx.globalAlpha=rp;cx.translate(rcx,rcy);var rs=0.92+0.08*rp;cx.scale(rs,rs);cx.translate(-rcx,-rcy)}}}` : ""}${feat.hover ? `var hovOn=0;if(it.hovCard&&stk===0){var hcard=it.hovCard;var hovIn=(PX>=hcard.x&&PX<=hcard.x+hcard.w&&PY+SY>=hcard.y&&PY+SY<=hcard.y+hcard.h)||(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].x>=hcard.x&&hits[focusIdx].x<=hcard.x+hcard.w&&hits[focusIdx].y>=hcard.y&&hits[focusIdx].y<=hcard.y+hcard.h);var touchMode=window.matchMedia&&window.matchMedia('(hover: none)').matches;if(!hovIn&&!touchMode&&!RM){cx.save();hovOn=1;cx.globalAlpha=0;cx.translate(0,10)}else if(!hovIn&&!touchMode&&RM){cx.save();hovOn=1;cx.globalAlpha=0}}` : ""}var pscOn=0;var psc=(it.k==='pill'||it.k==='btn')?pressScale(it):1;if(psc!==1){cx.save();pscOn=1;var pcx=it.x+it.w/2,pcy=it.y+it.h/2;cx.translate(pcx,pcy);cx.scale(psc,psc);cx.translate(-pcx,-pcy);cx.globalAlpha*=0.92}
${feat.carousel ? `  if(it.k==='clip'){cx.save();cx.beginPath();cx.rect(it.x,it.y,it.w,it.h);cx.clip()}
  else if(it.k==='unclip'){cx.restore()}
  else ` : "  "}if(it.k==='tx'){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';if(it.stk){var sp=stkParse(it.stk);cx.lineWidth=sp.w;cx.strokeStyle=sp.c;for(var j=0;j<it.lines.length;j++)cx.strokeText(it.lines[j].s,it.lines[j].x,it.lines[j].y)}else{cx.fillStyle=it.color;for(var j=0;j<it.lines.length;j++)cx.fillText(it.lines[j].s,it.lines[j].x,it.lines[j].y)}}
${feat.accent ? `  else if(it.k==='txr'){cx.letterSpacing=(it.ls||0)+'px';for(var j2=0;j2<it.lines.length;j2++){var runs=it.lines[j2].runs;for(var r2=0;r2<runs.length;r2++){cx.font=font(it.fs||T.base,runs[r2].b!==undefined?runs[r2].b:0,it.fam,it.it);if(it.stk){var sp2=stkParse(it.stk);cx.lineWidth=sp2.w;cx.strokeStyle=sp2.c;cx.strokeText(runs[r2].s,runs[r2].x,it.lines[j2].y)}else{cx.fillStyle=gradText(runs[r2].c,runs[r2].x,runs[r2].w);cx.fillText(runs[r2].s,runs[r2].x,it.lines[j2].y)}}}}
` : ""}
  else if(it.k==='bar'){cx.fillStyle=T.link;cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='check'){cx.beginPath();cx.arc(it.x+13,it.y+13,13,0,6.3);cx.fillStyle='rgba(31,170,85,0.2)';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(31,170,85,0.5)';cx.stroke();var cs=14/24,cox=it.x+6,coy=it.y+6;cx.strokeStyle='#8ff0b3';cx.lineWidth=3*cs;cx.lineCap='round';cx.lineJoin='round';cx.beginPath();cx.moveTo(cox+20*cs,coy+6*cs);cx.lineTo(cox+9*cs,coy+17*cs);cx.lineTo(cox+4*cs,coy+12*cs);cx.stroke()}
${feat.traffic ? `  else if(it.k==='tdot'){cx.beginPath();cx.arc(it.x+6,it.y+6,6,0,6.3);cx.fillStyle=it.c;cx.fill()}
` : ""}${feat.menu ? `  else if(it.k==='burger'){rr(it.x,it.y,it.w,it.h,12);cx.fillStyle='rgba(255,255,255,0.07)';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(255,255,255,0.14)';cx.stroke();cx.fillStyle=it.fg;if(it.open){cx.strokeStyle=it.fg;cx.lineWidth=2;cx.lineCap='round';cx.beginPath();cx.moveTo(it.x+16,it.y+16);cx.lineTo(it.x+32,it.y+32);cx.moveTo(it.x+32,it.y+16);cx.lineTo(it.x+16,it.y+32);cx.stroke()}else{for(var bb=0;bb<3;bb++){rr(it.x+13,it.y+16+bb*7,22,2,1);cx.fill()}}}
` : ""}${feat.chips || feat.nav ? `  else if(it.k==='chip'){rr(it.x,it.y,it.w,it.h,999);if(it.bg){bgFill(it.bg,it.x,it.y,it.w,it.h);cx.fill()}else if(it.act){cx.fillStyle=T.btnBg;cx.fill()}else{cx.fillStyle='rgba(127,127,127,0.14)';cx.fill()}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.bg?'#ffffff':it.act?'#ffffff':it.fg;var ctw2=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-ctw2)/2,it.y+(it.h-T.base+1)/2)}
` : ""}${feat.sidebar ? `  else if(it.k==='sbbar'){cx.font=font(T.base,1);cx.letterSpacing='0px';cx.fillStyle=T.sbFg;cx.fillText(it.txt,it.x+20,it.y+14);cx.strokeStyle=T.sbFg;cx.lineWidth=2.2;cx.lineCap='round';cx.beginPath();if(it.open){cx.moveTo(it.x+it.w-34,it.y+28);cx.lineTo(it.x+it.w-26,it.y+20);cx.lineTo(it.x+it.w-18,it.y+28)}else{cx.moveTo(it.x+it.w-34,it.y+20);cx.lineTo(it.x+it.w-26,it.y+28);cx.lineTo(it.x+it.w-18,it.y+20)}cx.stroke()}
` : ""}${feat.callbar ? `  else if(it.k==='cbar'){cx.fillStyle='rgba(5,15,38,0.96)';cx.fillRect(it.x,it.y,it.w,it.h);cx.fillStyle='rgba(255,255,255,0.14)';cx.fillRect(it.x,it.y,it.w,1)}
` : ""}
  else if(it.k==='div'){cx.globalAlpha=0.25;cx.fillStyle=T.link;cx.fillRect(it.x,it.y,it.w,1);cx.globalAlpha=1}
${feat.counter ? `  else if(it.k==='counter'){var cn=it.n;var cval=cn.v;if(!RM&&cn.dur>0){if(cn._t0===undefined&&it.y<SY+H&&it.y+it.h>SY)cn._t0=FXNOW||performance.now();if(cn._t0!==undefined){var cp=Math.min(1,((FXNOW||performance.now())-cn._t0)/cn.dur);cval=cn.v*(1-Math.pow(1-cp,3));if(cp<1)CTRLOOP=1}}var cnum=cval.toLocaleString('en-GB',{minimumFractionDigits:cn.dec,maximumFractionDigits:cn.dec});cx.font=font(Math.round(T.base*2.2),800);cx.letterSpacing='0px';cx.fillStyle=FG||T.fg;var ctxt=cn.pre+cnum+cn.suf;var ctw2=cx.measureText(ctxt).width;cx.fillText(ctxt,it.x+(it.w-ctw2)/2,it.y+(it.h-Math.round(T.base*2.2)*1.117)/2)}
` : ""}${feat.steps ? `  else if(it.k==='stepbadge'){cx.beginPath();cx.arc(it.x+26,it.y+26,26,0,6.3);cx.fillStyle=T.btnBg;cx.fill();cx.font=font(T.base+2,800);cx.letterSpacing='0px';cx.fillStyle=T.btnFg;var stw=cx.measureText(String(it.num)).width;cx.fillText(String(it.num),it.x+(52-stw)/2,it.y+(52-(T.base+2)*1.117)/2)}
` : ""}${feat.mosaic ? `  else if(it.k==='tile'){cx.save();rr(it.x,it.y,it.w,it.h,14);cx.clip();if(it.im&&it.im.naturalWidth){var tsc=Math.max(it.w/it.im.naturalWidth,it.h/it.im.naturalHeight),tsw=it.w/tsc,tsh=it.h/tsc;cx.drawImage(it.im,(it.im.naturalWidth-tsw)/2,(it.im.naturalHeight-tsh)/2,tsw,tsh,it.x,it.y,it.w,it.h)}else{cx.fillStyle='#dddddd';cx.fillRect(it.x,it.y,it.w,it.h)}if(it.cap){cx.fillStyle='rgba(0,0,0,0.55)';cx.fillRect(it.x,it.y+it.h-44,it.w,44);cx.font=font(T.base,1);cx.letterSpacing='0px';cx.fillStyle='#ffffff';cx.fillText(it.cap,it.x+14,it.y+it.h-44+(44-T.base*1.117)/2)}cx.restore()}
` : ""}${feat.words ? `  else if(it.k==='txw'){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';cx.fillStyle=it.color;var wstart=it.rvY!==undefined?it.rvY:it.lines[0].y;var wel=RM?1e9:(FXNOW||performance.now())-(it._wt0!==undefined?it._wt0:0);if(!RM&&it._wt0===undefined&&wstart<SY+H&&wstart>SY-100)it._wt0=FXNOW||performance.now();var wprog=RM?1:Math.min(1,(it._wt0===undefined?0:wel)/Math.max(1,(it.total*(it.wrd||90))+300));if(wprog<1)CTRLOOP=1;for(var wli=0;wli<it.lines.length;wli++){var wln=it.lines[wli];for(var wrj=0;wrj<wln.runs.length;wrj++){var wrun=wln.runs[wrj];var wdel=wrun.i*(it.wrd||90);var wp=RM?1:Math.max(0,Math.min(1,(wel-wdel)/300));cx.globalAlpha=wp;cx.fillText(wrun.s,wrun.x,wln.y+(1-wp)*8)}}cx.globalAlpha=1}
` : ""}${feat.autotabs ? `  else if(it.k==='tabprog'){cx.fillStyle='rgba(127,127,127,0.25)';cx.fillRect(it.x,it.y,it.w,it.h);var tn=it.n;var tfrac=0;if(!RM&&!tn._pause){if(tn._at0===undefined)tn._at0=FXNOW||performance.now();tfrac=Math.min(1,((FXNOW||performance.now())-tn._at0)/tn.auto)}cx.fillStyle=T.btnBg;cx.fillRect(it.x,it.y,it.w*tfrac,it.h)}
` : ""}${feat.wizard ? `  else if(it.k==='wizbar'){rr(it.x,it.y,it.w,it.h,3);cx.fillStyle='rgba(127,127,127,0.25)';cx.fill();rr(it.x,it.y,it.w*it.frac,it.h,3);cx.fillStyle=T.btnBg;cx.fill()}
` : ""}${feat.pills ? `  else if(it.k==='pillopt'){rr(it.x,it.y,it.w,it.h,999);if(it.on){bgFill(T.btnBg,it.x,it.y,it.w,it.h);cx.fill()}else{cx.fillStyle=T.bg.indexOf('gradient(')<0?T.bg:'#ffffff';cx.fill()}cx.lineWidth=2;cx.strokeStyle=T.btnBg;cx.stroke();cx.font=font(T.base,1);cx.letterSpacing='0px';cx.fillStyle=it.on?T.btnFg:(FG||T.fg);var potw=cx.measureText(it.txt).width;var posx=it.x+(it.w-potw-20)/2;cx.strokeStyle=it.on?T.btnFg:(FG||T.fg);cx.lineWidth=2;cx.strokeRect(posx,it.y+17,14,14);if(it.on){cx.beginPath();cx.moveTo(posx+2,it.y+24);cx.lineTo(posx+5,it.y+28);cx.lineTo(posx+12,it.y+20);cx.stroke()}cx.fillText(it.txt,posx+20,it.y+(it.h-T.base*1.117)/2)}
` : ""}${feat.consent || feat.mega || feat.vlight || feat.wizard ? `  else if(it.k==='cbtn2'){if(it.dis)cx.globalAlpha=0.4;rr(it.x,it.y,it.w,it.h,12);if(it.primary){bgFill(T.btnBg,it.x,it.y,it.w,it.h);cx.fill()}else{cx.fillStyle=T.bg.indexOf('gradient(')<0?T.bg:'#ffffff';cx.fill()}cx.lineWidth=2;cx.strokeStyle=T.btnBg;cx.stroke();cx.font=font(T.base,1);cx.letterSpacing='0px';cx.fillStyle=it.primary?T.btnFg:(FG||T.fg);var cbtw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-cbtw)/2,it.y+(it.h-T.base*1.117)/2);cx.globalAlpha=1}
` : ""}${feat.consent ? `  else if(it.k==='ccard2'){rr(it.x,it.y,it.w,it.h,16);cx.fillStyle='#1b2432';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(255,255,255,0.2)';cx.stroke()}
` : ""}${feat.top ? `  else if(it.k==='topbtn'){rr(it.x,it.y,it.w,it.h,999);bgFill(T.btnBg,it.x,it.y,it.w,it.h);cx.fill();cx.font=font(T.base,1);cx.letterSpacing='0px';cx.fillStyle=T.btnFg;var tbtw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-tbtw)/2,it.y+(it.h-T.base*1.117)/2)}
` : ""}${feat.vlight ? `  else if(it.k==='vposter'){if(it.im&&it.im.naturalWidth){var vsc=Math.max(it.w/it.im.naturalWidth,it.h/it.im.naturalHeight),vsw=it.w/vsc,vsh=it.h/vsc;cx.drawImage(it.im,(it.im.naturalWidth-vsw)/2,(it.im.naturalHeight-vsh)/2,vsw,vsh,it.x,it.y,it.w,it.h)}else{cx.fillStyle='#111111';cx.fillRect(it.x,it.y,it.w,it.h)}cx.fillStyle='rgba(255,255,255,0.9)';cx.beginPath();var vpx=it.x+it.w/2,vpy=it.y+it.h/2;cx.moveTo(vpx-16,vpy-20);cx.lineTo(vpx+20,vpy);cx.lineTo(vpx-16,vpy+20);cx.closePath();cx.fill()}
` : ""}
${feat.tabs ? `  else if(it.k==='tab'){rr(it.x,it.y,it.w,it.h,8);if(it.on){bgFill(T.btnBg,it.x,it.y,it.w,it.h);cx.fill()}else{cx.fillStyle='rgba(127,127,127,0.14)';cx.fill()}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.on?T.btnFg:(FG||T.fg);var ttw3=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-ttw3)/2,it.y+(it.h-T.base*1.117)/2);if(it.on){cx.fillStyle=T.btnFg;cx.fillRect(it.x+10,it.y+it.h-4,it.w-20,2)}}
` : ""}${feat.acc ? `  else if(it.k==='acch'){rr(it.x,it.y,it.w,it.h,8);cx.fillStyle='rgba(127,127,127,0.12)';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(127,127,127,0.35)';cx.stroke();cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=FG||T.fg;cx.fillText(it.txt,it.x+16,it.y+(it.h-T.base*1.117)/2);cx.font=font(T.base+6,1);var gly=it.open?'\\u2212':'+';var gw3=cx.measureText(gly).width;cx.fillText(gly,it.x+it.w-16-gw3,it.y+(it.h-(T.base+6)*1.117)/2)}
` : ""}${feat.dyn ? `  else if(it.k==='hours'){rr(it.x,it.y,it.w,it.h,999);cx.fillStyle=it.open?'rgba(19,115,51,0.14)':'rgba(179,38,30,0.12)';cx.fill();cx.lineWidth=1;cx.strokeStyle=it.open?'rgba(19,115,51,0.5)':'rgba(179,38,30,0.45)';cx.stroke();cx.beginPath();cx.arc(it.x+18,it.y+it.h/2,5,0,6.3);cx.fillStyle=it.open?'#137333':'#b3261e';cx.fill();cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=FG||T.fg;cx.fillText(it.txt,it.x+30,it.y+(it.h-T.base*1.117)/2)}
` : ""}${feat.modal ? `  else if(it.k==='mdim'){cx.fillStyle='rgba(0,0,0,0.55)';cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='mcard'){rr(it.x,it.y,it.w,it.h,16);cx.fillStyle=T.bg.indexOf('gradient(')<0?T.bg:'#ffffff';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(127,127,127,0.4)';cx.stroke()}
` : ""}${feat.fx ? `  else if(it.k==='fxband'){drawFx(it)}
` : ""}${feat.sidebar || feat.headerBand || feat.sectionBand ? `  else if(it.k==='band'){fillBand(it,stateOf(it))}
` : ""}${feat.bgimg ? `  else if(it.k==='bgimg'){bgFill(it.bg,it.x,it.y,it.w,it.h);cx.fillRect(it.x,it.y,it.w,it.h);var bim=imgFor(pickSrc(it.vars,it.src,it.w*DPR));if(bim.naturalWidth){var bpx=it.bgpx!==undefined?it.bgpx:0.5,bpy=it.bgpy!==undefined?it.bgpy:0.5;${feat.fxPx ? `var fxp=it.px!==undefined&&!RM?Math.max(-it.h*0.12,Math.min(it.h*0.12,((it.y+it.h/2)-(SY+H/2))*it.px*0.4)):0;var fph=it.px!==undefined?it.h*1.24:it.h;if(it.px!==undefined){cx.save();cx.beginPath();cx.rect(it.x,it.y,it.w,it.h);cx.clip()}` : ""}if(it.bgsz==='contain'){var cs=Math.min(it.w/bim.naturalWidth,${feat.fxPx ? "fph" : "it.h"}/bim.naturalHeight),cdw=bim.naturalWidth*cs,cdh=bim.naturalHeight*cs;cx.drawImage(bim,it.x+(it.w-cdw)*bpx,it.y+(${feat.fxPx ? "fph" : "it.h"}-cdh)*bpy${feat.fxPx ? "-(fph-it.h)/2+fxp" : ""},cdw,cdh)}else{var bs=Math.max(it.w/bim.naturalWidth,${feat.fxPx ? "fph" : "it.h"}/bim.naturalHeight),bsw=it.w/bs,bsh=${feat.fxPx ? "fph" : "it.h"}/bs;cx.drawImage(bim,(bim.naturalWidth-bsw)*bpx,(bim.naturalHeight-bsh)*bpy,bsw,bsh,it.x,it.y${feat.fxPx ? "-(fph-it.h)/2+fxp" : ""},it.w,${feat.fxPx ? "fph" : "it.h"})}${feat.fxPx ? "if(it.px!==undefined)cx.restore();" : ""}}if(it.ov){cx.fillStyle=it.ov;cx.fillRect(it.x,it.y,it.w,it.h)}}
` : ""}${feat.sidebar ? `  else if(it.k==='sbbg'){cx.fillStyle=T.sbBg;cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='slink'){if(it.act){cx.fillStyle=T.btnBg;cx.fillRect(it.x,it.y,it.w,it.h)}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.act?'#ffffff':T.sbFg;cx.fillText(it.txt,it.x+20,it.y+(it.h-T.base)/2)}
` : ""}${feat.code ? `${feat.code ? `  else if(it.k==='code'){` : ""}rr(it.x,it.y,it.w,it.h,6);cx.fillStyle=T.codeBg;cx.fill();cx.lineWidth=1;cx.strokeStyle='#dddddd';cx.stroke();cx.fillStyle=T.link;cx.fillRect(it.x,it.y,5,it.h);cx.save();cx.beginPath();cx.rect(it.x,it.y,it.w,it.h);cx.clip();if(it.th){cx.fillStyle='rgba(127,127,127,0.14)';cx.fillRect(it.x,it.y,it.w,it.th);cx.fillStyle='rgba(127,127,127,0.35)';cx.fillRect(it.x,it.y+it.th-1,it.w,1);cx.beginPath();cx.arc(it.x+16,it.y+17,5,0,6.3);cx.fillStyle='#e8262f';cx.fill();cx.beginPath();cx.arc(it.x+32,it.y+17,5,0,6.3);cx.fillStyle='#f5a623';cx.fill();cx.beginPath();cx.arc(it.x+48,it.y+17,5,0,6.3);cx.fillStyle='#1faa55';cx.fill();cx.font=font(T.base-3,1);cx.letterSpacing='0px';cx.fillStyle=T.codeFg;cx.fillText(it.title,it.x+64,it.y+9)}cx.font=it.font;cx.letterSpacing='0px';for(var ci=0;ci<it.lines.length;ci++){var ly=it.y+14+(it.th||0)+ci*it.lh;if(it.hl){drawCodeLine(it.lines[ci],it.x+18,ly)}else{cx.fillStyle=T.codeFg;cx.fillText(it.lines[ci],it.x+18,ly)}}cx.restore()}
${feat.code ? "" : ""}
` : ""}
${feat.table ? `  else if(it.k==='trow'){if(it.head){cx.fillStyle=T.btnBg;cx.fillRect(it.x,it.y,it.w,it.h)}else if(it.zebra){cx.globalAlpha=0.06;cx.fillStyle=T.fg;cx.fillRect(it.x,it.y,it.w,it.h);cx.globalAlpha=1}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.head?'#ffffff':T.p.c;for(var tc=0;tc<it.cells.length;tc++){var cell=it.cells[tc];for(var tl=0;tl<cell.lines.length;tl++)cx.fillText(cell.lines[tl],cell.x+it.pad,it.y+10+tl*it.lh)}cx.globalAlpha=0.2;cx.fillStyle=T.fg;cx.fillRect(it.x,it.y+it.h-1,it.w,1);cx.globalAlpha=1}
` : ""}
${feat.headerBand ? `  else if(it.k==='navact'){rr(it.x,it.y,it.w,it.h,10);if(T.navAct){cx.fillStyle=T.navAct;cx.fill()}else{cx.globalAlpha=0.18;cx.fillStyle=T.btnBg;cx.fill();cx.globalAlpha=1}}
` : ""}  else if(it.k==='a'){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';cx.fillStyle=it.color||T.link;cx.fillText(it.txt,it.x,it.y);if(!it.nav&&it.uline)cx.fillRect(it.x,it.y+it.h-2,it.w,1)}
${feat.pill ? `  else if(it.k==='pill'){var pst2=stateOf(it);var pbg=pst2&&pst2.bg?pst2.bg:it.bg,pbd=pst2&&pst2.bd?pst2.bd:it.bd,pfg=pst2&&pst2.fg?pst2.fg:it.fg,pshx=pst2&&pst2.shx?pst2.shx:it.shx;if(it.dis)cx.globalAlpha=0.5;var phs=pshx?applyShadow({shx:pshx}):0;var psp=phs?phs.sp||0:0;rr(it.x-psp,it.y-psp,it.w+2*psp,it.h+2*psp,it.r+psp);if(phs){cx.fillStyle=pbg.indexOf('gradient(')<0?pbg:'rgba(0,0,0,1)';cx.fill();clearShadow()}cx.save();rr(it.x,it.y,it.w,it.h,it.r);cx.clip();bgFill(pbg,it.x,it.y,it.w,it.h);cx.restore();if(pbd){var pb2=bdParse(pbd);rr(it.x,it.y,it.w,it.h,it.r);cx.lineWidth=pb2.w;cx.strokeStyle=pb2.c;(cx.setLineDash&&cx.setLineDash(pb2.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]))}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=pfg;var ptw2=it.tw!==undefined?it.tw:cx.measureText(it.txt).width;var ptot=(it.icw||0)+(it.icw?(it.icg!==undefined?it.icg:12.4):0)+ptw2;var psx=it.x+(it.w-ptot)/2;if(it.icw&&it.ic&&it.ic.naturalWidth)cx.drawImage(it.ic,psx,it.y+(it.h-it.icw)/2,it.icw,it.icw);cx.fillText(it.txt,psx+(it.icw?it.icw+(it.icg!==undefined?it.icg:12.4):0),it.y+(it.h-(it.fs||T.base)*1.117)/2);cx.globalAlpha=1}
  else if(it.k==='btn'){var bst2=stateOf(it);var bbg=bst2&&bst2.bg?bst2.bg:it.bg,bbd2=bst2&&bst2.bd?bst2.bd:it.bd,bfg=bst2&&bst2.fg?bst2.fg:it.fg,bshx=bst2&&bst2.shx?bst2.shx:it.shx;var brad=it.rad>=0?it.rad:(it.pill?it.h/2:T.btnR);if(it.dis)cx.globalAlpha=0.5;var bhs=bshx?applyShadow({shx:bshx}):0;var bsp=bhs?bhs.sp||0:0;rr(it.x-bsp,it.y-bsp,it.w+2*bsp,it.h+2*bsp,brad+bsp);if(bhs){cx.fillStyle=(bbg||T.btnBg).indexOf('gradient(')<0?(bbg||T.btnBg):'rgba(0,0,0,1)';cx.fill();clearShadow()}if(it.out){cx.lineWidth=2;cx.strokeStyle=bbg||T.btnBg;cx.stroke()}else{cx.save();rr(it.x,it.y,it.w,it.h,brad);cx.clip();bgFill(bbg||(it.dark?T.btnDark:T.btnBg),it.x,it.y,it.w,it.h);cx.restore()}if(bbd2){var bb3=bdParse(bbd2);rr(it.x,it.y,it.w,it.h,brad);cx.lineWidth=bb3.w;cx.strokeStyle=bb3.c;(cx.setLineDash&&cx.setLineDash(bb3.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]))}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=bfg||(it.out?(bbg||T.btnBg):T.btnFg);var btw=it.tw!==undefined?it.tw:cx.measureText(it.txt).width;var btot=(it.icw||0)+(it.icw?(it.icg!==undefined?it.icg:12.4):0)+btw;var bsx=it.x+(it.w-btot)/2;if(it.icw&&it.ic&&it.ic.naturalWidth)cx.drawImage(it.ic,bsx,it.y+(it.h-it.icw)/2,it.icw,it.icw);cx.fillText(it.txt,bsx+(it.icw?it.icw+(it.icg!==undefined?it.icg:12.4):0),it.y+(it.h-(it.fs||T.base)*1.117)/2);cx.globalAlpha=1}
` : `  else if(it.k==='btn'){rr(it.x,it.y,it.w,it.h,T.btnR);cx.fillStyle=it.dark?T.btnDark:T.btnBg;cx.fill();cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=T.btnFg;var tw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-tw)/2,it.y+(it.h-T.base)/2)}
`}
${feat.imgx ? `  else if(it.k==='img'){var ist2=stateOf(it);var ibd3=ist2&&ist2.bd?ist2.bd:it.bd,ishx2=ist2&&ist2.shx?ist2.shx:it.shx;function rrTop(x,y,w,h,r){r=Math.min(r,w/2);cx.beginPath();cx.moveTo(x,y+h);cx.lineTo(x,y+r);cx.arcTo(x,y,x+r,y,r);cx.lineTo(x+w-r,y);cx.arcTo(x+w,y,x+w,y+r,r);cx.lineTo(x+w,y+h);cx.closePath()}if(ishx2){var ish3=shParse(ishx2);if(ish3){cx.shadowColor=ish3.c;cx.shadowBlur=ish3.b;cx.shadowOffsetX=ish3.x;cx.shadowOffsetY=ish3.y;var isp=ish3.sp||0;if(it.r4)rr4(it.x-isp,it.y-isp,it.w+2*isp,it.h+2*isp,it.r4.map(function(v){return v+isp}));else rr(it.x-isp,it.y-isp,it.w+2*isp,it.h+2*isp,(it.r||0)+isp);cx.fillStyle='rgba(0,0,0,1)';cx.fill();clearShadow()}}cx.save();if(it.r4)rr4(it.x,it.y,it.w,it.h,it.r4);else if(it.r)rr(it.x,it.y,it.w,it.h,it.r);if(it.r||it.r4)cx.clip();if(it.im.naturalWidth){var ikey=(it.im.src||'')+'|'+Math.round(it.w)+'x'+Math.round(it.h)+'|'+(it.posx!==undefined?it.posx:0.5)+','+(it.posy!==undefined?it.posy:0.5)+'|'+DPR+'|'+(it.fit?1:0);var isp2=IMGS3[ikey];if(!isp2&&document.createElement){var oc2=document.createElement('canvas');oc2.width=Math.max(1,Math.round(it.w*DPR));oc2.height=Math.max(1,Math.round(it.h*DPR));var ox2=oc2.getContext('2d');var nw=it.im.naturalWidth,nh=it.im.naturalHeight;if(it.fit){var sc=Math.max(it.w/nw,it.h/nh),sw3=it.w/sc,sh3=it.h/sc,sx3=(nw-sw3)*(it.posx!==undefined?it.posx:0.5),sy3=(nh-sh3)*(it.posy!==undefined?it.posy:0.5);ox2.drawImage(it.im,sx3,sy3,sw3,sh3,0,0,oc2.width,oc2.height)}else{ox2.drawImage(it.im,0,0,oc2.width,oc2.height)}isp2=oc2;IMGS3[ikey]=isp2}if(isp2)cx.drawImage(isp2,it.x,it.y,it.w,it.h);else cx.drawImage(it.im,it.x,it.y,it.w,it.h)}else{cx.fillStyle='#dddddd';cx.fillRect(it.x,it.y,it.w,it.h);cx.font=font(T.base-2,0);cx.letterSpacing='0px';cx.fillStyle='#555555';cx.fillText(it.alt,it.x+8,it.y+8)}cx.restore();if(ibd3){var ib2=bdParse(ibd3);if(it.r4)rr4(it.x,it.y,it.w,it.h,it.r4);else rr(it.x,it.y,it.w,it.h,it.r||0);cx.lineWidth=ib2.w;cx.strokeStyle=ib2.c;(cx.setLineDash&&cx.setLineDash(ib2.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]))}}
` : `  else if(it.k==='img'){if(it.im.naturalWidth){cx.drawImage(it.im,it.x,it.y,it.w,it.h)}else{cx.fillStyle='#dddddd';cx.fillRect(it.x,it.y,it.w,it.h);cx.font=font(T.base-2,0);cx.letterSpacing='0px';cx.fillStyle='#555555';cx.fillText(it.alt,it.x+8,it.y+8)}}
`}
${feat.carousel ? `  else if(it.k==='ccard'){fillBand(it,stateOf(it))}
  else if(it.k==='cbtn'){if(it.dis)cx.globalAlpha=0.3;cx.beginPath();cx.arc(it.x+24,it.y+24,24,0,6.3);cx.fillStyle=it.bg||'rgba(127,127,127,0.15)';cx.fill();var cbd=it.bd?bdParse(it.bd):{w:1,c:'rgba(127,127,127,0.4)',dash:null};cx.lineWidth=cbd.w;cx.strokeStyle=cbd.c;(cx.setLineDash&&cx.setLineDash(cbd.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]));cx.font=font(21,0);cx.letterSpacing='0px';cx.fillStyle=T.fg;var ctw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(48-ctw)/2,it.y+(48-21*1.117)/2);cx.globalAlpha=1}
  else if(it.k==='cdot'){cx.beginPath();cx.arc(it.x+6,it.y+6,it.on?7.5:6,0,6.3);cx.fillStyle=it.on?(it.da||T.btnBg):(it.dc||'rgba(127,127,127,0.4)');cx.fill()}
  else if(it.k==='tag'){rr(it.x,it.y,it.w,it.h,999);cx.fillStyle=it.bg;cx.fill();var tbd=bdParse(it.bd);cx.lineWidth=tbd.w;cx.strokeStyle=tbd.c;cx.stroke();cx.font=font(12,800);cx.letterSpacing='0px';cx.fillStyle=it.fg;var ttw2=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-ttw2)/2,it.y+(it.h-12*1.117)/2)}
` : ""}
  ${feat.vid ? `  else if(it.k==='vid'){var v=vidFor(it.n.src);cx.fillStyle='#000000';cx.fillRect(it.x,it.y,it.w,it.h);if(v.readyState>=2){cx.drawImage(v,it.x,it.y,it.w,it.h)}
if(v.paused){cx.fillStyle='#ffffff';cx.beginPath();var px=it.x+it.w/2,py=it.y+it.h/2;cx.moveTo(px-14,py-18);cx.lineTo(px+18,py);cx.lineTo(px-14,py+18);cx.closePath();cx.fill();cx.font=font(T.base-2,0);cx.letterSpacing='0px';cx.fillText(it.n.aud?('Audio: '+(it.n.title||'Audio')):'Video',it.x+8,it.y+8)}}
` : ""}
  else if(it.k==='in'){var foc=focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].n===it.n;var nn=it.n;if(nn.dis)cx.globalAlpha=0.6;var fs3=nn.sz||T.base;var pad3=nn.pad||[0,10,0,10];var rad3=nn.rad!==undefined?nn.rad:6;var newStyle=!!(nn.pad||nn.sz||nn.hgt);var bgc=(foc&&nn.foc&&nn.foc.bg)?nn.foc.bg:(nn.bg||T.bg);rr(it.x,it.y,it.w,it.h,rad3);cx.fillStyle=bgc;cx.fill();if((FVMOD||nn.focA)&&foc&&nn.bd){rr(it.x-2,it.y-2,it.w+4,it.h+4,rad3+2);cx.lineWidth=3;cx.strokeStyle=nn.focC||'rgba(43,127,255,0.55)';cx.stroke()}var bdp=nn.bd?bdParse(nn.bd):{w:1,c:'#999999'};cx.lineWidth=nn.bd?bdp.w:(foc?2:1);cx.strokeStyle=nn.inv?'#d93025':(foc?(nn.foc&&nn.foc.bd?bdParse(nn.foc.bd).c:(nn.focC||(nn.bd?'#0b4fc0':'#1a73e8'))):bdp.c);rr(it.x,it.y,it.w,it.h,rad3);cx.stroke();cx.font=font(fs3,0);cx.letterSpacing='0px';var txp=newStyle?it.x+bdp.w+pad3[3]:it.x+10,typ=newStyle?it.y+bdp.w+pad3[0]+(fs3*1.6-fs3*1.117)/2:it.y+11;cx.save();cx.beginPath();cx.rect(it.x+2,it.y+2,it.w-4,it.h-4);cx.clip();if(nn.type==='SELECT'){var sval=nn.v||'';cx.fillStyle=sval?T.fg:T.p.c;cx.fillText(sval||nn.ph||'',txp,typ);cx.strokeStyle=T.p.c;cx.lineWidth=2;cx.lineCap='round';cx.beginPath();var chx=it.x+it.w-22,chy=it.y+it.h/2;cx.moveTo(chx-6,chy-3);cx.lineTo(chx,chy+3);cx.lineTo(chx+6,chy-3);cx.stroke()}else if(nn.type==='TEXTAREA'){var tval=nn.v||'';var tw3=it.w-bdp.w*2-pad3[1]-pad3[3];if(tval){cx.fillStyle=T.fg;var tlines=wrap(tval,font(fs3,0),tw3,0);for(var ti=0;ti<tlines.length;ti++)cx.fillText(tlines[ti],txp,typ+ti*fs3*1.6);if(foc&&caretOn){cx.fillStyle=T.fg;var lastW=cx.measureText(tlines[tlines.length-1]||'').width;cx.fillRect(txp+lastW+1,typ+(tlines.length-1)*fs3*1.6,1,fs3*1.25)}}else if(nn.ph){cx.fillStyle=T.p.c;var plines=wrap(nn.ph,font(fs3,0),tw3,0);for(var pi2=0;pi2<plines.length;pi2++)cx.fillText(plines[pi2],txp,typ+pi2*fs3*1.6);if(foc&&caretOn){cx.fillStyle=T.fg;cx.fillRect(txp,typ,1,fs3*1.25)}}}else{var val=nn.type==='PASSWORD'?String(nn.v||'').replace(/./g,'\\u2022'):(nn.v||'');if(val){cx.fillStyle=T.fg;cx.fillText(val,txp,typ)}else if(nn.ph){cx.fillStyle=T.p.c;cx.fillText(nn.ph,txp,typ)}if(foc&&caretOn){cx.fillStyle=T.fg;var cw2=cx.measureText(val).width;cx.fillRect(txp+cw2+1,newStyle?typ-2:it.y+10,1,newStyle?fs3*1.25:20)}}cx.restore();cx.globalAlpha=1}
 ${feat.reveal ? "if(rvOn)cx.restore();" : ""}${feat.hover ? "if(hovOn)cx.restore();" : ""}if(pscOn)cx.restore();if(clipR)cx.restore()}if(stk===0&&SELN&&SELN.opts){for(var di3=0;di3<items.length;di3++){var dit=items[di3];if(dit.k==='in'&&dit.n===SELN){var dfs=SELN.sz||T.base,dpad=SELN.pad||[0,10,0,10],drad=SELN.rad!==undefined?SELN.rad:6;var dy0=dit.y+dit.h+4,dh=SELN.opts.length*40;rr(dit.x,dy0,dit.w,dh,drad);cx.fillStyle=SELN.bg||T.bg;cx.fill();var dbd=SELN.bd?bdParse(SELN.bd):{w:1,c:'#999999'};cx.lineWidth=dbd.w;cx.strokeStyle=dbd.c;cx.stroke();cx.font=font(dfs,0);cx.letterSpacing='0px';for(var oi2=0;oi2<SELN.opts.length;oi2++){var oy2=dy0+oi2*40;if(PY+SY>=oy2&&PY+SY<oy2+40&&PX>=dit.x&&PX<=dit.x+dit.w){cx.fillStyle='rgba(43,127,255,0.18)';cx.fillRect(dit.x+1,oy2,dit.w-2,40)}cx.fillStyle=T.fg;cx.fillText(SELN.opts[oi2],dit.x+dbd.w+dpad[3],oy2+(40-dfs*1.117)/2)}break}}}if(stk===0)STATS.mainItems=drawn;else STATS.overlayItems=drawn}
function drawFocus(h){var fc=h.n&&h.n.focC?h.n.focC:null;cx.lineWidth=2;cx.strokeStyle='#111111';cx.strokeRect(h.x-6,h.y-6,h.w+12,h.h+12);cx.lineWidth=3;cx.strokeStyle='#ffffff';cx.strokeRect(h.x-4,h.y-4,h.w+8,h.h+8);cx.lineWidth=2;cx.strokeStyle=fc||'#0b57d0';cx.strokeRect(h.x-2,h.y-2,h.w+4,h.h+4)}
function drawMain(){STATS.draws++;${feat.fx || feat.counter || feat.words || feat.autotabs ? "FXNOW=performance.now();" : ""}${feat.fx ? "FXON=0;" : ""}${feat.counter || feat.words || feat.autotabs ? "CTRLOOP=0;" : ""}SY=window.scrollY||0;${feat.split || feat.top ? `var needLay=0;${feat.split ? "if(SY!==LAYSY)needLay=1;" : ""}${feat.top ? "if((SY>600)!==(TOPVIS===1)){TOPVIS=SY>600?1:0;needLay=1}" : ""}if(needLay)layout();` : ""}cx.setTransform(1,0,0,1,0,0);bgFill(T.bg,0,0,cv.width,cv.height);cx.fillRect(0,0,cv.width,cv.height);cx.textBaseline='top';
 cx.setTransform(DPR,0,0,DPR,0,-SY*DPR);var ep=RM?1:Math.min(1,(performance.now()-ENTER0)/250);if(ep<1){cx.globalAlpha=ep;cx.translate(0,(1-ep)*10)}drawSet(0);cx.globalAlpha=1;
 if((FVMOD||(hits[focusIdx]&&hits[focusIdx].n&&hits[focusIdx].n.focA))&&focusIdx>=0&&hits[focusIdx]&&!hits[focusIdx].st){cx.setTransform(DPR,0,0,DPR,0,-SY*DPR);drawFocus(hits[focusIdx])}${edit ? "cx.setTransform(DPR,0,0,DPR,0,-SY*DPR);drawEditFocus();" : ""}${feat.fx ? "if(FXON&&!RM&&!FXLOOP){FXLOOP=1;requestAnimationFrame(animTick)}" : ""}${feat.counter || feat.words || feat.autotabs ? "if(CTRLOOP||AUTOLOOPKICK){AUTOLOOPKICK=0;requestAnimationFrame(animTick)}" : ""}}
${feat.sticky || feat.callbar || feat.modal ? `function drawOverlay(){if(!zoc)return;zoc.setTransform(1,0,0,1,0,0);zoc.clearRect(0,0,zo.width,zo.height);zoc.textBaseline='top';var sv=cx;cx=zoc;
 if(HDRH>0){cx.setTransform(1,0,0,1,0,0);if(T.hdrBlur){try{blurDraw(0,0,zo.width,HDRH*DPR,0,0,zo.width,HDRH*DPR,T.hdrBlur*DPR)}catch(_){bgFill(T.bg,0,0,zo.width,HDRH*DPR);cx.fillRect(0,0,zo.width,HDRH*DPR)}}else{bgFill(T.bg,0,0,zo.width,HDRH*DPR);cx.fillRect(0,0,zo.width,HDRH*DPR)}}
 cx.setTransform(DPR,0,0,DPR,0,0);drawSet(1);
${feat.callbar ? ` cx.setTransform(1,0,0,1,0,0);bgFill(T.bg,0,(H-73)*DPR,zo.width,73*DPR);cx.fillRect(0,(H-73)*DPR,zo.width,73*DPR);cx.setTransform(DPR,0,0,DPR,0,0);drawSet(2);
` : ""}${feat.modal ? ` cx.setTransform(DPR,0,0,DPR,0,0);drawSet(3);
` : ""} if((FVMOD||(hits[focusIdx]&&hits[focusIdx].n&&hits[focusIdx].n.focA))&&focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].st){cx.setTransform(DPR,0,0,DPR,0,0);drawFocus(hits[focusIdx])}cx=sv}` : `function drawOverlay(){}`}
function draw(){drawMain();drawOverlay()}
function scheduleDraw(){if(rafP)return;rafP=1;requestAnimationFrame(function(){rafP=0;STATS.scrollDraws++;drawMain();clearTimeout(OVT);OVT=setTimeout(drawOverlay,120)})}
// Smoothness: carousel 450ms ease-out, page-enter 250ms, press 120ms; instant under reduced motion.
var RM=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
var ENTER0=performance.now(),CARAN={},CIDSEQ=0,PRESSN=null,PRESSUP=0,SPRITES={},IMGS3={},LW=0;${feat.fx || feat.counter || feat.words || feat.autotabs || feat.split || feat.top ? "\nvar FXNOW=0,CTRLOOP=0,LAYSY=-1,AUTOLOOPKICK=1;" : ""}
function easeOC(p){return 1-Math.pow(1-p,3)}
function pressScale(it){if(!PRESSN||it.n!==PRESSN||RM)return 1;if(!PRESSUP)return 0.97;var p=Math.min(1,(performance.now()-PRESSUP)/120);return 0.97+0.03*easeOC(p)}
function animTick(){var now=performance.now(),active=0;for(var k in CARAN){if(now-CARAN[k].t0<460)active=1;else delete CARAN[k]}if(!RM&&now-ENTER0<270)active=1;if(PRESSN&&PRESSUP&&now-PRESSUP<140)active=1;${feat.counter || feat.words ? "if(CTRLOOP)active=1;" : ""}${feat.autotabs ? `if(!RM){var atChanged=0;ixWalk(S,function(m){if(m.t==='tabs'&&m.auto){var paused=0;for(var hi3=0;hi3<hits.length;hi3++){var hh=hits[hi3];if(hh.n===m){if(PX>=hh.x&&PX<=hh.x+hh.w&&PY+SY>=hh.y&&PY+SY<=hh.y+hh.h)paused=1;if(focusIdx===hi3)paused=1}}m._pause=paused;if(!paused){if(m._at0===undefined)m._at0=now;if(now-m._at0>=m.auto){m._act=((m._act===undefined?m.act:m._act)+1)%m.tabs.length;m._at0=now;atChanged=1}}}});if(atChanged){layout()}active=1}` : ""}${feat.fx ? `FXLOOP=1;var fxA=FXON&&!RM;if(FXLAST){var fdt=now-FXLAST;FXEMA=FXEMA*0.92+fdt*0.08;if(FXEMA>26){FXSLOW++;if(FXSLOW>50&&FXSCALE>0.25){FXSCALE=Math.max(0.25,FXSCALE*0.8);FXSLOW=0}}else if(FXEMA<17&&FXSLOW>0)FXSLOW--}FXLAST=now;` : ""}if(active){layout();draw();requestAnimationFrame(animTick)}${feat.fx ? `else if(fxA){draw();requestAnimationFrame(animTick)}else{FXLOOP=0;FXLAST=0;if(PRESSN&&PRESSUP){PRESSN=null;draw()}}` : "else if(PRESSN&&PRESSUP){PRESSN=null;draw()}"}}
function animKick(){requestAnimationFrame(animTick)}
function carSet(n,idx){var from=n._off||0;n.idx=idx;layout();var target=n._off||0;if(RM||from===target){draw();return}CARAN[n._cid]={from:from,t0:performance.now()};layout();draw();animKick()}
function computeHover(px,py){PX=px;PY=py;var ns={};for(var i=0;i<items.length;i++){var it=items[i];if(!it.hov&&!it.act&&!it.act2)continue;var iy=(it.st||0)===0?it.y-SY:it.y;if(px>=it.x&&px<=it.x+it.w&&py>=iy&&py<=iy+it.h)ns[i]=1}var changed=0;for(var k in ns)if(!HOVSET[k])changed=1;for(var k2 in HOVSET)if(!ns[k2])changed=1;HOVSET=ns;if(changed||SELN)draw()}
function hitAt(px,py){for(var i=hits.length-1;i>=0;i--){var h=hits[i];if(h.st&&px>=h.x&&px<=h.x+h.w&&py>=h.y&&py<=h.y+h.h)return i}var y=py+window.scrollY;for(var j=hits.length-1;j>=0;j--){var h2=hits[j];if(!h2.st&&px>=h2.x&&px<=h2.x+h2.w&&y>=h2.y&&y<=h2.y+h2.h)return j}return -1}
function scrollToY(y){if(window.scrollTo)window.scrollTo(0,Math.max(0,y));SY=window.scrollY||0;drawMain()}
function ensureVisible(h){SY=window.scrollY||0;if(h.st){draw();return}var top=HDRH+8,bot=H-(CBAR?84:10);if(h.y<SY+top)scrollToY(h.y-top-2);else if(h.y+h.h>SY+bot)scrollToY(h.y+h.h-bot+2);else draw()}
function findForm(n){if(n.t==='form')return n;if(n.c){for(var i=0;i<n.c.length;i++){var f=findForm(n.c[i]);if(f)return f}}if(n.t==='tabs'){for(var ti=0;ti<n.tabs.length;ti++){var tf=findForm({c:n.tabs[ti].c});if(tf)return tf}}if(n.t==='acc'){for(var ai=0;ai<n.items.length;ai++){var af=findForm({c:n.items[ai].c});if(af)return af}}return null}
${feat.form ? `function collectInputs(nodes,out){for(var i=0;i<nodes.length;i++){var c=nodes[i];if(c.t==='in'${feat.showif ? "&&!(c.sif&&!sifMatch(c.sif))" : ""})out.push(c);if(c.c)collectInputs(c.c,out);if(c.t==='tabs'){for(var ti2=0;ti2<c.tabs.length;ti2++)collectInputs(c.tabs[ti2].c,out)}if(c.t==='acc'){for(var ai2=0;ai2<c.items.length;ai2++)collectInputs(c.items[ai2].c,out)}${feat.wizard ? "if(c.t==='form'&&c.steps){for(var wi2=0;wi2<c.steps.length;wi2++)collectInputs(c.steps[wi2].c,out)}" : ""}}return out}
function syncFormStatus(f){try{var st=document.querySelector('[data-kelik-form-status="'+(f.fid||0)+'"]');if(st){st.textContent=f.msg||'';st.setAttribute('data-kelik-state',f.st===2?'ok':f.st===3?'error':'sending')}}catch(e){}}
function submitForm(f){var ins=collectInputs(${feat.wizard ? "f.steps?[{t:'form',steps:f.steps,c:f.c}]:f.c" : "f.c"},[]);var ok=true;for(var i=0;i<ins.length;i++){var c=ins[i];c.inv=c.req&&!String(c.v||'').trim()?1:0;if(c.inv)ok=false}if(!ok){${feat.wizard ? "if(f.wiz&&f.steps){for(var wj=0;wj<f.steps.length;wj++){var sins=collectInputs(f.steps[wj].c,[]);var sbad=0;for(var wk=0;wk<sins.length;wk++)if(sins[wk].inv)sbad=1;if(sbad){f._step=wj;break}}}" : ""}f.st=3;f.msg='Please complete the highlighted fields.';syncFormStatus(f);layout();draw();return}if(!f.act||!f.cfg){f.st=3;f.msg='This form is not connected to an inbox yet, so your message was not sent.';syncFormStatus(f);layout();draw();return}${feat.routed ? `if(f.st===1)return;f.st=1;f.msg='Sending\\u2026';syncFormStatus(f);layout();draw();var all={};for(var j=0;j<ins.length;j++)all[ins[j].name]=String(ins[j].v||'');function send(u,data){return fetch(u,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)}).then(function(r){return r.text().then(function(t){var j=null;try{j=JSON.parse(t)}catch(x){}return r.ok&&(!j||j.success!==false)})})}var jobs;if(f.dst&&f.dst.length){jobs=f.dst.map(function(d){var data={};for(var a=0;a<d.f.length;a++){var kk=d.f[a];if(kk in all)data[kk]=all[kk]}data.botcheck='';if(d.w){if(f.key)data.access_key=f.key;if(f.subj)data.subject=f.subj}return send(d.u,data)})}else{var data={};for(var k2 in all)data[k2]=all[k2];data.botcheck='';if(f.key)data.access_key=f.key;if(f.subj)data.subject=f.subj;jobs=[send(f.act,data)]}Promise.all(jobs).then(function(oks){if(oks.every(function(o){return o})){f.st=2;${feat.popup ? "popFormSuccess(f);" : ""}f.msg=f.ok||'Thank you! Your message has been received.';for(var k=0;k<ins.length;k++)ins[k].v=''}else{f.st=3;f.msg=f.err||'Sorry \\u2014 your message could not be sent. Please try again or contact us directly.'}syncFormStatus(f);layout();draw()}).catch(function(){f.st=3;f.msg=f.err||'Sorry \\u2014 your message could not be sent. Please try again or contact us directly.';syncFormStatus(f);layout();draw()})}` : `if(f.st===1)return;f.st=1;f.msg='Sending\\u2026';syncFormStatus(f);layout();draw();var data={};for(var j=0;j<ins.length;j++)data[ins[j].name]=String(ins[j].v||'');data.botcheck='';if(f.key)data.access_key=f.key;if(f.subj)data.subject=f.subj;fetch(f.act,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)}).then(function(r){return r.text().then(function(t){var j=null;try{j=JSON.parse(t)}catch(x){}return{ok:r.ok,j:j}})}).then(function(res){if(res.ok&&(!res.j||res.j.success!==false)){f.st=2;${feat.popup ? "popFormSuccess(f);" : ""}f.msg=f.ok||'Thank you! Your message has been received.';for(var k=0;k<ins.length;k++)ins[k].v=''}else{f.st=3;f.msg=f.err||'Sorry \\u2014 your message could not be sent. Please try again or contact us directly.'}syncFormStatus(f);layout();draw()}).catch(function(){f.st=3;f.msg=f.err||'Sorry \\u2014 your message could not be sent. Please try again or contact us directly.';syncFormStatus(f);layout();draw()})}`}
` : `function submitForm(){}\n`}
function activate(h){if(!h){if(SELN){SELN=null;layout();draw()}return}var n=h.n;
 if(h.kind==='selopt'){n.v=h.val;n.inv=0;SELN=null;layout();draw();return}
 if(h.kind==='in'&&n.type==='SELECT'){SELN=SELN===n?null:n;layout();draw();return}
 if(SELN){SELN=null;layout();draw()}
 if(h.kind==='menu'||h.kind==='sbmenu'){n.open=n.open?0:1;layout();focusIdx=-1;for(var mi=0;mi<hits.length;mi++){if(hits[mi].kind===h.kind&&hits[mi].n===n){focusIdx=mi;break}}draw();return}
${feat.tabs ? ` if(h.kind==='tab'){n._act=h.act;layout();ixFocusNode(n,'tab',h.act);draw();return}
` : ""}${feat.acc ? ` if(h.kind==='acc'){if(!n._open)n._open={};if(n.multi){n._open[h.act]=n._open[h.act]?0:1}else{var was=n._open[h.act];n._open={};if(!was)n._open[h.act]=1}layout();ixFocusNode(n,'acc',h.act);draw();return}
` : ""}${feat.modal ? ` if(h.kind==='mclose'||h.kind==='mback'){ixCloseModal();return}
 if(h.kind==='mcard'){return}
` : ""} if(h.kind==='a'){${feat.ix ? "if(n.href&&n.href.charAt(0)==='#'&&n.href.length>1){ixAnchor(n.href.slice(1));return}" : ""}location.assign(n.href);return}
${feat.carousel ? ` if(h.kind==='car'){if(h.act==='prev')carGo(n,-1);else if(h.act==='next')carGo(n,1);else if(n.st&&n.st.nowrap)carSet(n,h.act);else{var clen=n.slides.length,ccur=((n.idx||0)%clen+clen)%clen,ctgt=((h.act%clen)+clen)%clen,cdist=Math.abs(ctgt-ccur);carAnim(n,ccur,ctgt,ctgt>=ccur?1:-1,Math.max(1,cdist),0)}return}
` : ""}${feat.pills ? ` if(h.kind==='pill'){var chosen2=String(n.v||'').split(',').filter(Boolean);var pidx=chosen2.indexOf(h.val);if(pidx>=0)chosen2.splice(pidx,1);else chosen2.push(h.val);n.v=chosen2.join(', ');n.inv=0;layout();ixFocusNode(n,'pill');draw();return}
` : ""}${feat.wizard ? ` if(h.kind==='wizprev'){n._step=Math.max(0,(n._step||0)-1);layout();draw();return}
 if(h.kind==='wiznext'){var curIns=collectInputs(n.steps[n._step||0].c,[]);var wok=true;for(var wii=0;wii<curIns.length;wii++){curIns[wii].inv=curIns[wii].req&&!String(curIns[wii].v||'').trim()?1:0;if(curIns[wii].inv)wok=false}if(!wok){n.st=3;n.msg='Please complete the highlighted fields.';syncFormStatus(n);layout();draw();return}n.msg='';n._step=Math.min(n.steps.length-1,(n._step||0)+1);layout();draw();return}
` : ""}${feat.mega ? ` if(h.kind==='megaopen'){MEGARETN=h;MEGAOPEN=n;layout();focusIdx=0;for(var mfi=0;mfi<hits.length;mfi++){if(hits[mfi].kind==='megaclose'){focusIdx=mfi;break}}draw();return}
 if(h.kind==='megaclose'||h.kind==='megaback'){MEGAOPEN=null;layout();focusIdx=-1;for(var mri=0;mri<hits.length;mri++){if(hits[mri].kind==='megaopen'&&hits[mri].n===n){focusIdx=mri;break}}draw();return}
` : ""}${feat.vlight ? ` if(h.kind==='vidlb'){VLIGHT=n;layout();focusIdx=0;for(var vfi=0;vfi<hits.length;vfi++){if(hits[vfi].kind==='vclose'){focusIdx=vfi;break}}draw();return}
 if(h.kind==='vclose'||h.kind==='vback'){VLIGHT=null;layout();focusIdx=-1;for(var vri=0;vri<hits.length;vri++){if(hits[vri].kind==='vidlb'&&hits[vri].n===n){focusIdx=vri;break}}draw();return}
` : ""}${feat.consent ? ` if(h.kind==='consent-acc'||h.kind==='consent-ref'){var acc2=h.kind==='consent-acc';try{localStorage.setItem('kelik-consent',acc2?'accepted':'refused')}catch(e){}try{document.cookie='kelik-consent='+(acc2?'accepted':'refused')+'; path=/; max-age=31536000; SameSite=Lax'}catch(e){}if(acc2&&typeof window.kelikLoadAnalytics==='function')window.kelikLoadAnalytics();CONSENTDONE=1;layout();draw();return}
` : ""}${feat.top ? ` if(h.kind==='top'){if(RM||!window.scrollTo)scrollToY(0);else window.scrollTo({top:0,behavior:'smooth'});return}
` : ""}${feat.card ? ` if(h.kind==='card'){ixActivate(n);return}
` : ""} if(h.kind==='vid'){var v=vidFor(n.src);if(v.paused){v.play();(function loop(){draw();if(!v.paused)requestAnimationFrame(loop)})()}else{v.pause();draw()}return}
 if(h.kind==='btn'){${feat.ix ? "if(n.ix){ixActivate(n);return}" : ""}if(n.sub){var f=findForm({c:S});if(f)submitForm(f);return}
  if(n.act==='OPEN_CONTACT'){var f2=findForm({c:S});if(f2&&formY>=0){scrollToY(formY-20);if(firstInput>=0){focusIdx=firstInput;ensureVisible(hits[focusIdx])}}else{location.assign('mailto:info@zee-developers.co.uk')}return}
  if(n.act==='SUBMIT_FORM'){var f3=findForm({c:S});if(f3)submitForm(f3)}}}
${edit ? `cv.addEventListener('click',function(e){if(PD&&(PD.moved||window.scrollY!==PD.sy))return;var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;var reg=eregAt(px,py);if(reg){openEditor(reg);return}var i=hitAt(px,py);focusIdx=i;syncEF();if(i>=0)activate(hits[i]);draw()});
cv.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;if(eregAt(px,py)){cv.style.cursor='text';return}computeHover(px,py);var i=hitAt(px,py);if(i!==hoverIdx){hoverIdx=i;cv.style.cursor=i>=0?'pointer':'default'}});` : `cv.addEventListener('click',function(e){if(PD&&(PD.moved||window.scrollY!==PD.sy))return;var r=cv.getBoundingClientRect();var i=hitAt(e.clientX-r.left,e.clientY-r.top);focusIdx=i;if(i>=0)activate(hits[i]);draw()});
cv.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;computeHover(px,py);var i=hitAt(px,py);if(i!==hoverIdx){hoverIdx=i;cv.style.cursor=i>=0?'pointer':'default'}${feat.carousel ? `for(var ci2=0;ci2<cars.length;ci2++){var cc=cars[ci2];cc.n.hov=(px>=cc.x&&px<=cc.x+cc.w&&py+window.scrollY>=cc.y&&py+window.scrollY<=cc.y+cc.h)?1:0}` : ""}});`}
${feat.carousel ? `function dirLock(dx,dy){var ax=Math.abs(dx),ay=Math.abs(dy);if(ax<8&&ay<8)return 0;return ax>ay?1:-1}
` : ""}window.addEventListener('scroll',scheduleDraw,{passive:true});
cv.addEventListener('pointerdown',function(e){FVMOD=0;var pr=cv.getBoundingClientRect();computeHover(e.clientX-pr.left,e.clientY-pr.top);ACTSET={};for(var ak in HOVSET)ACTSET[ak]=1;PRESSN=null;for(var pk in HOVSET){var pit=items[pk];if(pit&&(pit.k==='pill'||pit.k==='btn')){PRESSN=pit.n;PRESSUP=0;break}}draw();PD={x:e.clientX,y:e.clientY,sy:window.scrollY,moved:0${feat.carousel ? `,lock:0,car:null` : ""}};${feat.carousel ? `var py2=e.clientY+window.scrollY;for(var ci4=0;ci4<cars.length;ci4++){var cc4=cars[ci4];if(e.clientX>=cc4.x&&e.clientX<=cc4.x+cc4.w&&py2>=cc4.y&&py2<=cc4.y+cc4.h){PD.car=cc4;break}}` : ""}});
cv.addEventListener('pointermove',function(e){if(!PD)return;var dx=e.clientX-PD.x,dy=e.clientY-PD.y;if(Math.abs(dx)>10||Math.abs(dy)>10)PD.moved=1;${feat.carousel ? `if(PD.car&&!PD.lock){PD.lock=dirLock(dx,dy);if(PD.lock===1){CDRAG=PD.car;try{cv.setPointerCapture(e.pointerId)}catch(_){}}}if(CDRAG){var noff=Math.max(-340,Math.min(340,dx)),dd=noff-CDRAG.off;if(dd){for(var di=CDRAG.m0;di<CDRAG.m1;di++)items[di].x+=dd;CDRAG.off=noff;drawMain()}}` : ""}});
${feat.carousel ? `function endPointer(cancelled){if(CDRAG){var rec=CDRAG,off=rec.off;CDRAG=null;if(off){for(var di2=rec.m0;di2<rec.m1;di2++)items[di2].x-=off;rec.off=0}if(!cancelled&&off<-40){carGo(rec.n,1,-off);rec.n.pauseUntil=Date.now()+9000}else if(!cancelled&&off>40){carGo(rec.n,-1,-off);rec.n.pauseUntil=Date.now()+9000}else if(off&&!(rec.n.st&&rec.n.st.nowrap)){var cl2=rec.n.slides.length,cc2=((rec.n.idx||0)%cl2+cl2)%cl2;carAnim(rec.n,cc2,cc2,1,0,-off)}else drawMain()}}
cv.addEventListener('pointerup',function(){if(Object.keys(ACTSET).length){ACTSET={};draw()}if(PRESSN){PRESSUP=performance.now();animKick()}endPointer(false)});
cv.addEventListener('pointercancel',function(){if(PD)PD.moved=1;endPointer(true)});` : ""}
${edit ? `cv.addEventListener('keydown',function(e){
 if(e.key==='Tab')FVMOD=1;
 if(editing>=0)return;
${feat.modal ? ` if(e.key==='Escape'&&MODAL){ixCloseModal();return}
` : ""}${feat.mega ? ` if(e.key==='Escape'&&MEGAOPEN){MEGAOPEN=null;layout();focusIdx=-1;draw();return}
` : ""}${feat.vlight ? ` if(e.key==='Escape'&&VLIGHT){VLIGHT=null;layout();focusIdx=-1;draw();return}
` : ""}${feat.menu || feat.sidebar ? ` if(e.key==='Escape'){if(closeMenus(S)){layout();focusIdx=-1;draw()}return}
` : ""} if(e.key==='Tab'){e.preventDefault();if(!foc.length)return;if(e.shiftKey){if(efIdx<=0){efIdx=-1;focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}efIdx-=1}else{if(efIdx>=foc.length-1){efIdx=-1;focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}efIdx+=1}focusFoc();return}
 var h=focusIdx>=0?hits[focusIdx]:null;
 if(h&&h.kind==='in'&&h.n.type==='SELECT'){var sn=h.n;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();var sopts=sn.opts||[];var scur=sopts.indexOf(sn.v||'');var snxt=e.key==='ArrowDown'?Math.min(sopts.length-1,scur+1):Math.max(0,scur-1);sn.v=sopts[snxt]||'';sn.inv=0;${feat.showif ? "layout();" : ""}draw();return}if(e.key==='Enter'||e.key===' '){e.preventDefault();SELN=SELN===sn?null:sn;layout();draw();return}if(e.key==='Escape'){SELN=null;layout();draw();return}return}
 if(e.key==='Enter'){var fe=efIdx>=0?foc[efIdx]:null;if(fe&&fe.e>=0){openEditor(regById(fe.e));return}if(h&&h.kind==='in'){var f=findForm({c:S});if(f)submitForm(f)}else if(h){activate(h)}return}
 if(e.key===' '||e.key==='Spacebar'){e.preventDefault();var fe2=efIdx>=0?foc[efIdx]:null;if(fe2&&fe2.e>=0){openEditor(regById(fe2.e));return}if(h&&h.kind==='in'){h.n.v=String(h.n.v||'')+' ';h.n.inv=0;${feat.showif ? "layout();" : ""}draw()}else if(h){activate(h)}else{scrollToY(window.scrollY+H*0.9)}return}
 if(h&&h.kind==='in'){if(e.key==='Backspace'){h.n.v=String(h.n.v||'').slice(0,-1);h.n.inv=0;e.preventDefault();${feat.showif ? "layout();" : ""}draw()}else if(e.key.length===1){h.n.v=String(h.n.v||'')+e.key;h.n.inv=0;${feat.showif ? "layout();" : ""}draw()}return}
 ${feat.carousel ? `if(h&&h.kind==='car'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();carGo(h.n,e.key==='ArrowRight'?1:-1);return}
 ` : ""}if(e.key==='PageDown'||e.key==='ArrowDown'){e.preventDefault();scrollToY(window.scrollY+H*0.9)}else if(e.key==='PageUp'||e.key==='ArrowUp'){e.preventDefault();scrollToY(window.scrollY-H*0.9)}});` : `cv.addEventListener('keydown',function(e){
 if(e.key==='Tab')FVMOD=1;
${feat.modal ? ` if(e.key==='Escape'&&MODAL){ixCloseModal();return}
` : ""}${feat.mega ? ` if(e.key==='Escape'&&MEGAOPEN){MEGAOPEN=null;layout();focusIdx=-1;draw();return}
` : ""}${feat.vlight ? ` if(e.key==='Escape'&&VLIGHT){VLIGHT=null;layout();focusIdx=-1;draw();return}
` : ""}${feat.menu || feat.sidebar ? ` if(e.key==='Escape'){if(closeMenus(S)){layout();focusIdx=-1;draw()}return}
` : ""} if(e.key==='Tab'){e.preventDefault();if(!hits.length)return;if(e.shiftKey){if(focusIdx<=0){${feat.modal || feat.mega || feat.vlight ? `if(${[feat.modal ? "MODAL" : "", feat.mega ? "MEGAOPEN" : "", feat.vlight ? "VLIGHT" : ""].filter(Boolean).join("||")}){focusIdx=hits.length-1;ensureVisible(hits[focusIdx]);return}` : ""}focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}focusIdx-=1}else{if(focusIdx>=hits.length-1){${feat.modal || feat.mega || feat.vlight ? `if(${[feat.modal ? "MODAL" : "", feat.mega ? "MEGAOPEN" : "", feat.vlight ? "VLIGHT" : ""].filter(Boolean).join("||")}){focusIdx=0;ensureVisible(hits[focusIdx]);return}` : ""}focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}focusIdx+=1}${feat.carousel ? "carPause();" : ""}ensureVisible(hits[focusIdx]);return}
 var kh=focusIdx>=0?hits[focusIdx]:null;
${feat.tabs ? ` if(kh&&kh.kind==='tab'&&(e.key==='ArrowRight'||e.key==='ArrowLeft'||e.key==='Home'||e.key==='End')){e.preventDefault();var tn=kh.n,tl=tn.tabs.length,ta=e.key==='Home'?0:e.key==='End'?tl-1:(kh.act+(e.key==='ArrowRight'?1:-1)+tl)%tl;tn._act=ta;layout();ixFocusNode(tn,'tab',ta);draw();return}
` : ""}${feat.acc ? ` if(kh&&kh.kind==='acc'&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();var an=kh.n,ahs=[];for(var ahi=0;ahi<hits.length;ahi++){if(hits[ahi].kind==='acc'&&hits[ahi].n===an)ahs.push(ahi)}var cur=ahs.indexOf(focusIdx);var nx2=e.key==='ArrowDown'?Math.min(ahs.length-1,cur+1):Math.max(0,cur-1);if(ahs[nx2]!==undefined){focusIdx=ahs[nx2];ensureVisible(hits[focusIdx])}return}
` : ""}
 var h=focusIdx>=0?hits[focusIdx]:null;
 if(h&&h.kind==='in'&&h.n.type==='SELECT'){var sn=h.n;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();var sopts=sn.opts||[];var scur=sopts.indexOf(sn.v||'');var snxt=e.key==='ArrowDown'?Math.min(sopts.length-1,scur+1):Math.max(0,scur-1);sn.v=sopts[snxt]||'';sn.inv=0;${feat.showif ? "layout();" : ""}draw();return}if(e.key==='Enter'||e.key===' '){e.preventDefault();SELN=SELN===sn?null:sn;layout();draw();return}if(e.key==='Escape'){SELN=null;layout();draw();return}return}
 if(e.key==='Enter'){if(h&&h.kind==='in'){var f=findForm({c:S});if(f)submitForm(f)}else if(h){activate(h)}return}
 if(e.key===' '||e.key==='Spacebar'){e.preventDefault();if(h&&h.kind==='in'){h.n.v=String(h.n.v||'')+' ';h.n.inv=0;${feat.showif ? "layout();" : ""}draw()}else if(h){activate(h)}else{scrollToY(window.scrollY+H*0.9)}return}
 if(h&&h.kind==='in'){if(e.key==='Backspace'){h.n.v=String(h.n.v||'').slice(0,-1);h.n.inv=0;e.preventDefault();${feat.showif ? "layout();" : ""}draw()}else if(e.key.length===1){h.n.v=String(h.n.v||'')+e.key;h.n.inv=0;${feat.showif ? "layout();" : ""}draw()}return}
 ${feat.carousel ? `if(h&&h.kind==='car'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();carGo(h.n,e.key==='ArrowRight'?1:-1);return}
 ` : ""}if(e.key==='PageDown'||e.key==='ArrowDown'){e.preventDefault();scrollToY(window.scrollY+H*0.9)}else if(e.key==='PageUp'||e.key==='ArrowUp'){e.preventDefault();scrollToY(window.scrollY-H*0.9)}});`}
setInterval(function(){caretOn=!caretOn;if(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].kind==='in')drawMain()},530);
${feat.carousel ? `setInterval(function(){for(var i=0;i<cars.length;i++){var c=cars[i];if(c.n.st&&c.n.st.nowrap)continue;if(!c.n.hov&&!c.n.foc&&!(c.n.pauseUntil&&Date.now()<c.n.pauseUntil)&&c.n.slides.length>1){carGo(c.n,1)}}},5000);
` : ""}window.addEventListener('resize',function(){setup();layout();draw()});
${feat.ix ? "ixInit();\n" : ""}${feat.popup ? "popInit();\n" : ""}${feat.dyn ? `setInterval(function(){layout();draw()},${feat.countdown ? "1000" : "60000"});
` : ""}${feat.fonts ? "setup();layout();var kFontDone=0;function kFontReady(){if(kFontDone)return;kFontDone=1;layout();draw()}try{if(document.fonts&&document.fonts.ready){document.fonts.ready.then(kFontReady);setTimeout(kFontReady,800)}else kFontReady()}catch(_){kFontReady()}" : "setup();layout();draw();animKick();"}
`;
}

/* ------------------------------------------------------------------ */
/* Document assembly                                                   */
/* ------------------------------------------------------------------ */

// Shell-only CSS: canvas sizing reset + the visually-hidden mirror
// utility + Reader-view chrome. In canvas mode no content is styled
// by CSS; the .kelik-reader rules style the mirror only while the
// visitor has switched to Reader view (spec 2.0 §7.1.5).
// The Reader toggle is not a floating button (Zain, 2026-12-10): it
// stays visually hidden like the skip link and only appears when a
// keyboard user tabs to it (:focus-visible) or while Reader view is
// active (so it can be switched back). Pointer users never see it.
const READER_CSS =
  "#kelik-reader{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0;padding:0}" +
  "#kelik-reader:focus-visible,body.kelik-reader #kelik-reader{position:fixed;bottom:14px;right:14px;z-index:10;width:auto;height:auto;clip:auto;clip-path:none;white-space:normal;font:14px system-ui;padding:8px 14px;border:1px solid #888;border-radius:999px;background:#fff;color:#111;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25)}" +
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
  "*{-webkit-tap-highlight-color:transparent}:focus:not(:focus-visible){outline:none}" +
  ".k-skip,.kelik-live,.kelik-mirror{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}" +
  ".k-skip:focus-visible{position:fixed;left:10px;top:10px;width:auto;height:auto;clip:auto;clip-path:none;z-index:11;background:#fff;color:#111;padding:10px 16px;border:2px solid #0b57d0;border-radius:6px;font:14px system-ui,sans-serif}" +
  "@media(max-width:760px){#kelik-reader:focus-visible,body.kelik-reader #kelik-reader{padding:6px 11px}}" +
  READER_CSS;

/** Shell CSS; with a CALLBAR the Reader button floats above it on mobile (spec 3.1). */
function shellCss(callbar: boolean, bg?: string): string {
  // Page background before first paint: no white flash between
  // pages (spec 3.4 smoothness). Plain colours only.
  const bgCss =
    bg && /^#[0-9a-fA-F]{3,8}$/.test(bg.trim()) ? `body{background:${bg.trim()}}` : "";
  return (
    SHELL_CSS_BASE +
    bgCss +
    (callbar ? "@media(max-width:760px){#kelik-reader:focus-visible,body.kelik-reader #kelik-reader{bottom:88px}}" : "")
  );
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
var fm=/focus=([0-9]+)/.exec(location.hash);if(fm&&hits.length){FVMOD=1;focusIdx=Math.min(parseInt(fm[1],10),hits.length-1);ensureVisible(hits[focusIdx]);draw()}
window.__kelik={focusOrder:function(){return hits.map(function(h){return h.kind})},hits:function(){return hits.map(function(h){return {kind:h.kind,x:h.x,y:h.y,w:h.w,h:h.h,act:h.act===undefined?null:h.act,id:(h.n&&h.n.id)||null}})},ix:function(){return {modal:(typeof MODAL!=='undefined')?MODAL:null,open:(typeof IX!=='undefined')?IX.open:{}}},reader:function(){return document.body.classList.contains('kelik-reader')},stats:function(){return {draws:STATS.draws,scrollDraws:STATS.scrollDraws,mainItems:STATS.mainItems,overlayItems:STATS.overlayItems,contentH:contentH,hdrH:HDRH}},items:function(){return items.map(function(it){var o={k:it.k};['x','y','w','h','txt','font','color','bg','fg','r','bd','lines','alt','st','on'].forEach(function(f){if(it[f]!==undefined)o[f]=it[f]});return o})},theme:function(){return T}};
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
function collectNodes(nodes){for(var i=0;i<nodes.length;i++){var n=nodes[i];if((n.t==='h'||n.t==='p'||n.t==='li'||n.t==='code'||n.t==='a'||n.t==='btn')&&n.e!==undefined&&n.e>=0)enodes[n.e]={n:n};if(n.t==='table'&&n.er){for(var r=0;r<n.er.length;r++)for(var c=0;c<n.er[r].length;c++)if(n.er[r][c]>=0)enodes[n.er[r][c]]={n:n,r:r,c:c}}if(n.t==='car'){for(var s=0;s<n.slides.length;s++)if(n.slides[s].e!==undefined&&n.slides[s].e>=0)enodes[n.slides[s].e]={n:n,s:s}}if(n.c)collectNodes(n.c);if(n.ops)collectNodes(n.ops);if(n.t==='tabs'){for(var t2=0;t2<n.tabs.length;t2++)collectNodes(n.tabs[t2].c)}if(n.t==='acc'){for(var a2=0;a2<n.items.length;a2++)collectNodes(n.items[a2].c)}}}
function buildFoc(nodes){for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='a'||n.t==='btn'){foc.push({e:(n.e===undefined?-1:n.e),hit:hitIndexOf(n)})}else if(n.t==='h'||n.t==='p'||n.t==='li'||n.t==='code'){if(n.e!==undefined&&n.e>=0)foc.push({e:n.e,hit:-1})}else if(n.t==='in'||n.t==='vid'){foc.push({e:-1,hit:hitIndexOf(n)})}else if(n.t==='car'){foc.push({e:-1,hit:hitIndexOf(n)});for(var s=0;s<n.slides.length;s++)if(n.slides[s].e!==undefined&&n.slides[s].e>=0)foc.push({e:n.slides[s].e,hit:-1})}else if(n.t==='table'){if(n.er)for(var r=0;r<n.er.length;r++)for(var c=0;c<n.er[r].length;c++)if(n.er[r][c]>=0)foc.push({e:n.er[r][c],hit:-1})}else if(n.t==='box'||n.t==='form'||n.t==='modal'){buildFoc(n.c)}else if(n.t==='plugin'){buildFoc(n.ops);buildFoc(n.c)}else if(n.t==='tabs'){foc.push({e:-1,hit:hitIndexOf(n)});for(var tb=0;tb<n.tabs.length;tb++)buildFoc(n.tabs[tb].c)}else if(n.t==='acc'){foc.push({e:-1,hit:hitIndexOf(n)});for(var ab=0;ab<n.items.length;ab++)buildFoc(n.items[ab].c)}}}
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
        if (node.type === "PILLS") {
          for (const opt of node.opts ?? []) {
            entries.push({ kind: "input", label: opt });
          }
          return;
        }
        entries.push({ kind: "input", label: node.name });
        return;
      case "vid":
        entries.push({
          kind: "video",
          label: node.aud
            ? `Play audio: ${node.title ?? "Audio"}`
            : node.lb ? `Play video: ${node.title ?? "Video"}` : "Video",
        });
        return;
      case "car":
        entries.push({ kind: "button", label: "Previous slide" });
        node.slides.forEach((_slide, i) => {
          entries.push({ kind: "button", label: `Slide ${i + 1}` });
        });
        entries.push({ kind: "button", label: "Next slide" });
        return;
      case "tabs":
        for (const tab of node.tabs) entries.push({ kind: "button", label: tab.label });
        for (const tab of node.tabs) {
          for (const child of tab.c) walk(child);
        }
        return;
      case "acc":
        for (const item of node.items) {
          entries.push({ kind: "button", label: item.title });
          for (const child of item.c) walk(child);
        }
        return;
      case "modal":
        for (const child of node.c) walk(child);
        entries.push({ kind: "button", label: node.close });
        return;
      case "steps":
        for (const item of node.items) {
          for (const child of item.c) walk(child);
        }
        return;
      case "consent":
        for (const child of node.c) walk(child);
        entries.push({ kind: "button", label: node.accept });
        entries.push({ kind: "button", label: node.refuse });
        if (node.privacy) entries.push({ kind: "link", label: "Privacy policy" });
        return;
      case "top":
        entries.push({ kind: "link", label: node.label });
        return;
      case "box": {
        if (node.k === "nav" && node.st?.mega) {
          entries.push({ kind: "button", label: "Menu" });
          entries.push({ kind: "button", label: "Close menu" });
        }
        if (node.ix) {
          const firstText = (nodes: readonly SceneNode[]): string => {
            for (const child of nodes) {
              if (child.t === "h" || child.t === "p") return child.x;
              if (child.t === "box") {
                const found = firstText(child.c);
                if (found) return found;
              }
            }
            return "Card";
          };
          entries.push({ kind: "button", label: firstText(node.c) });
        }
        for (const child of node.c) walk(child);
        return;
      }
      case "form":
        if (node.wiz && node.steps) {
          for (const step of node.steps) {
            for (const child of step.c) walk(child);
          }
          for (const child of node.c) walk(child);
          entries.push({ kind: "button", label: node.prevL ?? "Previous" });
          entries.push({ kind: "button", label: node.nextL ?? "Next" });
          return;
        }
        for (const child of node.c) walk(child);
        return;
      case "bind":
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
      case "tabs":
        node.fo = next;
        next += node.tabs.length;
        for (const tab of node.tabs) {
          for (const child of tab.c) walk(child);
        }
        return;
      case "acc":
        node.fo = next;
        for (const item of node.items) {
          next += 1;
          for (const child of item.c) walk(child);
        }
        return;
      case "modal":
        node.fo = next;
        next += 1;
        for (const child of node.c) walk(child);
        node.cfo = next;
        next += 1;
        return;
      case "steps":
        for (const item of node.items) {
          for (const child of item.c) walk(child);
        }
        return;
      case "consent":
        node.fo = next;
        for (const child of node.c) walk(child);
        next += node.privacy ? 3 : 2;
        return;
      case "top":
        node.fo = next;
        next += 1;
        return;
      case "box":
        if (node.k === "nav" && node.st?.mega) {
          node.fo = next;
          next += 2;
        } else if (node.ix) {
          node.fo = next;
          next += 1;
        }
        for (const child of node.c) walk(child);
        return;
      case "bind":
        for (const child of node.c) walk(child);
        return;
      case "form":
        node.fo = next;
        if (node.wiz && node.steps) {
          for (const step of node.steps) {
            for (const child of step.c) walk(child);
          }
          for (const child of node.c) walk(child);
          next += 2;
          return;
        }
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

/**
 * Pair every canvas form with its mirror form. The mirror carries the
 * same index in data-kelik-form-status so the runtime can announce
 * submit outcomes through the mirror's aria-live status line while
 * the canvas draws the same message.
 */
function assignFormIds(scene: SceneNode[]): void {
  let next = 0;
  const walk = (value: unknown): void => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const child of value) walk(child);
      return;
    }
    const rec = value as Record<string, unknown>;
    if (rec.t === "form") {
      rec.fid = next;
      next += 1;
    }
    for (const child of Object.values(rec)) walk(child);
  };
  walk(scene);
}

/** Build the scene tree, appending the proof badge as a footer link. */
export function buildScene(
  ast: ProgramNode,
  registry?: PluginRegistry,
  badgeText?: string | null,
  assets?: AssetManifest,
): SceneNode[] {
  return buildSceneWithEdit(ast, registry, badgeText, undefined, assets).scene;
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
  assets?: AssetManifest,
  live?: { config?: LiveProjectConfig | null; snapshots?: Record<string, LiveRow[]> },
): { scene: SceneNode[]; spans: EditSpan[] } {
  const ec: EditCtx | undefined =
    source === undefined ? undefined : { source, spans: [] };
  const sc = buildStyleCtx(ast);
  const dc = dataSchemaByName(ast.page ? extractDataSchema(ast.page) : []);
  const pc = ast.page ? extractPayments(ast.page) : [];
  const xc = makeSceneBuildCtx(ast, assets, live);
  const scene = (ast.page?.body?.children ?? []).map((c) =>
    sceneNode(c, false, registry, ec, sc, dc, pc, xc),
  );
  if (badgeText) {
    // Spec 3.10.1: the badge extends the footer band (same
    // background + text colour) instead of sitting on a
    // page-coloured strip below a dark footer.
    let badgeSt: BoxStyle | undefined;
    for (let i = scene.length - 1; i >= 0; i -= 1) {
      const node = scene[i] as SceneNode;
      if (node.t === "box" && node.k === "footer" && node.st?.bg) {
        badgeSt = { bg: node.st.bg, ...(node.st.fg ? { fg: node.st.fg } : {}), pt: 18, pb: 18 };
        break;
      }
    }
    scene.push({
      t: "box",
      k: "footer",
      ...(badgeSt ? { st: badgeSt } : {}),
      c: [{ t: "a", href: BADGE_URL, x: badgeText }],
    });
  }
  assignFormIds(scene);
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
        // Visible label, matching the mirror <label>/legend and the
        // HTML target's astVisibleTokens: LABEL prop, else the
        // humanised NAME (node.lab). The raw NAME is the submission
        // key and never shows — pushing it made visible != mirror
        // for any field whose label differs from its key (e.g.
        // NAME "area" -> label "Area"), failing mirror-equivalent.
        tokens.push(node.lab ?? node.name);
        // A select's placeholder + options are mirror text (the
        // closed control shows the placeholder; the options are
        // its accessible choices), so they are visible tokens too.
        if (node.type === "SELECT") {
          if (node.ph) tokens.push(node.ph);
          for (const opt of node.opts ?? []) tokens.push(opt);
        }
        if (node.type === "PILLS") {
          for (const opt of node.opts ?? []) tokens.push(opt);
        }
        return;
      case "vid":
        if (node.aud) {
          tokens.push(`Play audio: ${node.title ?? "Audio"}`);
        } else if (node.lb) {
          tokens.push(`Play video: ${node.title ?? "Video"}`);
          tokens.push("Close");
        } else {
          tokens.push("Video");
        }
        return;
      case "car":
        for (const slide of node.slides) {
          tokens.push(slide.alt);
          // Structured captions (spec 3.4) replace the plain
          // caption in the mirror, in NAME/RESULT/DATE/TAG order.
          const structured = [slide.nm, slide.rs, slide.dt, slide.tg].filter(Boolean) as string[];
          if (structured.length > 0) tokens.push(...structured);
          else if (slide.cap) tokens.push(slide.cap);
        }
        return;
      case "quote":
        tokens.push(node.x);
        if (node.attr) tokens.push(node.attr);
        return;
      case "form":
        if (node.title) tokens.push(node.title);
        if (node.wiz && node.steps && node.steps.length > 0) {
          tokens.push(`Step 1 of ${node.steps.length}`);
          for (const step of node.steps) {
            tokens.push(step.label);
            for (const child of step.c) walk(child);
          }
          for (const child of node.c) walk(child);
          tokens.push(node.prevL ?? "Previous");
          tokens.push(node.nextL ?? "Next");
          return;
        }
        for (const child of node.c) walk(child);
        return;
      case "data":
        if (node.view === "call" || node.view === "pay") tokens.push(node.tail);
        else if (node.view === "shop") tokens.push(...node.labels);
        else tokens.push(node.title, node.note, ...node.labels, node.tail);
        return;
      case "bind":
        for (const child of node.c) walk(child);
        return;
      case "box":
        if (node.st?.img) tokens.push(node.st.bgalt ?? "");
        if (node.k === "nav" && node.st?.mega) {
          tokens.push("Menu");
          tokens.push("Close menu");
        }
        for (const child of node.c) walk(child);
        return;
      case "tabs":
        for (const tab of node.tabs) tokens.push(tab.label);
        for (const tab of node.tabs) {
          for (const child of tab.c) walk(child);
        }
        return;
      case "acc":
        for (const item of node.items) {
          tokens.push(item.title);
          for (const child of item.c) walk(child);
        }
        return;
      case "modal":
        tokens.push(node.title);
        for (const child of node.c) walk(child);
        tokens.push(node.close);
        return;
      case "dyn":
        tokens.push(node.fb);
        if (node.k === "counter" && node.label) tokens.push(node.label);
        return;
      case "steps":
        for (const item of node.items) {
          tokens.push(item.title);
          for (const child of item.c) walk(child);
        }
        return;
      case "mosaic":
        for (const tile of node.tiles) {
          tokens.push(tile.alt);
          if (tile.cap) tokens.push(tile.cap);
        }
        return;
      case "consent":
        tokens.push(node.text);
        for (const child of node.c) walk(child);
        tokens.push(node.accept);
        tokens.push(node.refuse);
        if (node.privacy) tokens.push("Privacy policy");
        return;
      case "top":
        tokens.push(node.label);
        return;
      case "plugin":
        for (const op of node.ops) walk(op);
        for (const child of node.c) walk(child);
        return;
      case "spacer":
        return;
    }
  };
  tokens.push("Skip to content");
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
    footerBand: (theme.ftrBg ?? "") !== "",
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
        flags.button = true;
        if (node.steps) {
          for (const step of node.steps) {
            for (const child of step.c) walk(child);
          }
        }
        for (const child of node.c) walk(child);
        return;
      case "data":
        flags.heading = true;
        if (node.view === "form") flags.button = true;
        return;
      case "bind":
        for (const child of node.c) walk(child);
        return;
      case "box":
        if (node.k === "sidebar") flags.sidebar = true;
        for (const child of node.c) walk(child);
        return;
      case "tabs":
        flags.button = true;
        for (const tab of node.tabs) {
          for (const child of tab.c) walk(child);
        }
        return;
      case "acc":
        flags.button = true;
        for (const item of node.items) {
          for (const child of item.c) walk(child);
        }
        return;
      case "modal":
        flags.heading = true;
        flags.button = true;
        for (const child of node.c) walk(child);
        return;
      case "dyn":
        flags.heading = true;
        return;
      case "steps":
        flags.heading = true;
        flags.button = true;
        for (const item of node.items) {
          for (const child of item.c) walk(child);
        }
        return;
      case "consent":
        flags.button = true;
        flags.link = true;
        for (const child of node.c) walk(child);
        return;
      case "top":
        flags.button = true;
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
      case "bind":
        for (const child of node.c) walk(child);
        return;
      case "form":
        for (const child of node.c) walk(child);
        return;
      case "tabs":
        for (const tab of node.tabs) {
          for (const child of tab.c) walk(child);
        }
        return;
      case "acc":
        for (const item of node.items) {
          for (const child of item.c) walk(child);
        }
        return;
      case "modal":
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
  /** Asset manifest (spec 3.6): responsive variants for scene images. */
  assets?: AssetManifest;
  /** Live-Data (spec 3.12): project config + build-fetched snapshots. */
  live?: { config?: LiveProjectConfig | null; snapshots?: Record<string, LiveRow[]> };
  pagePath?: string;
  liveApiUrl?: string;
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
    options.assets,
    options.live,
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
  // Canonical + social tags (spec 3.9).
  html += canonicalTags(ast, title, description);
  html += articleTags(ast);
  html += headExtrasTags(ast);
  // Proof record: mirrored in a meta tag and a comment.
  html += proofMetaTag(options.proofJson ?? "");
  html += proofCommentTag(options.proofJson ?? "");
  html += `<script type="application/ld+json">${jsonLd}</script>`;
  // Integrations (spec 3.5): GA4 + LocalBusiness JSON-LD.
  const gaId = analyticsId(ast);
  if (gaId) html += analyticsScript(gaId, interactionInventory(ast).hasConsent);
  const business = businessJsonLd(ast);
  if (business) html += `<script type="application/ld+json">${business.json}</script>`;
  // Article JSON-LD (spec 3.13): BlogPosting when PUBLISHED is set.
  const article = articleJsonLd(ast, title, description);
  if (article) html += `<script type="application/ld+json">${article.json}</script>`;
  // Fonts (spec 3.6): @font-face / Google Fonts + preloads in the
  // shell head; the runtime gates first paint on document.fonts.
  const fontDefs = fontDefsFromAst(ast);
  const fontCss = fontFaceCss(fontDefs);
  const googleUrl = googleFontsUrl(fontDefs);
  let fontHead = "";
  if (googleUrl) {
    fontHead += `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${escapeAttr(googleUrl)}">`;
  }
  for (const preload of fontPreloads(fontDefs)) {
    fontHead += `<link rel="preload" href="${escapeAttr(safeUrl(preload))}" as="font" type="font/woff2" crossorigin>`;
  }
  html += fontHead;
  const feat0 = runtimeFeatures(scene, theme, fontDefs.length > 0);
  // Kelik Data panels (spec 3.3): DOM overlays styled with the page
  // theme so they read as part of the canvas page; hidden in
  // Reader view, where the mirror carries the same static text.
  const dataCss = feat0.data
    ? DATA_CSS +
      `.kelik-data-panel{position:absolute;z-index:1;overflow:auto;box-sizing:border-box;margin:0;color:${theme.fg};background:${theme.bg}}` +
      `#zo{z-index:2}body.kelik-reader .kelik-data-panel{display:none}.kd-signin{color:${theme.fg}}` +
      (feat0.shop ? SHOP_CSS : "")
    : "";
  html += `<style>${fontCss}${options.edit ? shellCss(feat0.callbar, theme.bg) + EDIT_CSS + dataCss : shellCss(feat0.callbar, theme.bg) + dataCss}</style>`;
  html += `<noscript><style>${options.edit ? NOSCRIPT_CSS + "#kelik-editbar{display:none}" : NOSCRIPT_CSS}</style></noscript>`;
  // Site-wide custom CSS (Reader/mirror + shell; the canvas
  // drawing itself is not CSS-styled).
  html += globalCssStyleTag(ast);
  html += "</head><body>";
  html += `<a class="k-skip" href="#kelik-text">Skip to content</a>`;
  html += READER_BUTTON;
  if (options.edit) html += EDIT_TOOLBAR;
  html += `<canvas id="z" role="application" aria-label="${escapeAttr(summary)}" aria-describedby="kelik-text" tabindex="0"></canvas>`;
  if (feat0.sticky || feat0.callbar || feat0.modal) {
    html += `<canvas id="zo" aria-hidden="true"></canvas>`;
  }
  if (feat0.copy || feat0.share) {
    html += `<p id="kelik-live" role="status" aria-live="polite" class="kelik-live"></p>`;
  }
  const mirrorDiv = `<div class="kelik-mirror" id="kelik-text" tabindex="-1">${mirror}</div>`;
  html += mirrorDiv;
  html += footerExtrasHtml(ast);
  const sceneJson = embedJson(scene);
  const themeJson = embedJson(theme);
  const feat = runtimeFeatures(scene, theme, fontDefs.length > 0);
  const runtime = buildRuntime(feat, Boolean(options.edit));
  let editDataJson = "";
  if (options.edit) {
    // ED is emitted before the runtime so the edit-variant layout
    // can build edit regions on its first pass.
    editDataJson = embedJson({
      file: options.edit.file ?? "page.kelik",
      // Defence in depth: compile() refuses edit mode when the
      // source carries a secret-shaped string (KL3030); redact the
      // embedded copy anyway so a direct generate call can never
      // publish one. Same-length, so spans stay exact.
      src: redactEmbeddedSecrets(options.edit.source),
      spans,
    });
    html += `<script>var S=${sceneJson};var T=${themeJson};var ED=${editDataJson};${runtime}${READER_JS}${EDIT_JS}</script>`;
  } else {
    html += `<script>var S=${sceneJson};var T=${themeJson};${runtime}${feat.shop ? SHOP_RUNTIME_JS : ""}${READER_JS}</script>`;
  }
  // Kelik Data (spec 3.3): schema config + the fixed data runtime.
  // The canvas runtime above has already built the DOM panels the
  // data runtime mounts into.
  const dataConfig = page ? dataConfigFromAst(page) : null;
  const dataScripts = dataConfig
    ? dataConfigScript(dataConfig) +
      (dataConfig.tables.some((t) => (t.backend ?? "github") === "github")
        ? `<script>${buildDataRuntime()}</script>`
        : "") +
      (dataConfig.tables.some((t) => t.backend === "supabase") || dataConfig.payments.length > 0
        ? `<script>${buildSupabaseRuntime()}</script>`
        : "") +
      (dataConfig.tables.some((t) => t.backend === "mysql" || t.backend === "postgres")
        ? `<script>${buildSqlRuntime()}</script>`
        : "")
    : "";
  if (dataConfig) {
    html += dataScripts;
  }
  if (options.liveApiUrl && !options.edit) html += liveApiScript(options.liveApiUrl);
  html += "</body></html>";
  const parts: Record<string, number> = {
    runtime: byteLen(runtime),
    scene: byteLen(sceneJson),
    theme: byteLen(themeJson),
    mirror: byteLen(mirrorDiv),
    reader: byteLen(READER_JS) + byteLen(READER_CSS) + byteLen(READER_BUTTON),
  };
  if (dataConfig) {
    parts.data = byteLen(dataScripts) + byteLen(dataCss);
  }
  if (fontDefs.length > 0) {
    parts.fonts = byteLen(fontHead) + byteLen(fontCss);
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
    doc: options.edit ? html : rewriteCleanUrls(html, options.pagePath),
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
  assets?: AssetManifest,
  requestBudgetLimit?: number | null,
  live?: { config?: LiveProjectConfig | null; snapshots?: Record<string, LiveRow[]> },
  localAssetBytes?: number,
  pagePath?: string,
  liveApiUrl?: string,
): AssembledDocument & { spans: EditSpan[] } {
  let spans: EditSpan[] = [];
  const relaxed = pageBudgetRelaxed(ast);
  const assembled = assembleWithProof({
    target: "canvas",
    budgetBytes: budgetBytes !== undefined ? budgetBytes : pageBudgetBytes(ast),
    requestBudgetLimit: requestBudgetLimit !== undefined ? requestBudgetLimit : pageRequestBudget(ast),
    budgetRelaxed: relaxed.bytes,
    requestBudgetRelaxed: relaxed.requests,
    localAssetBytes,
    badge: pageBadge(ast),
    build: (badgeText, proofJson) => {
      const built = assembleCanvas(ast, registry, { badgeText, proofJson, edit, assets, live, pagePath, liveApiUrl });
      spans = built.spans;
      return {
        doc: built.doc,
        visibleTokens: sceneVisibleTokens(built.scene),
        mirrorTokens: extractTokens(built.mirror),
        contrast: contrastPairsCanvas(built.theme, sceneContrastFlags(built.scene, built.theme)),
        tapTargets: tapTargetsCanvas(built.scene as unknown as SceneLike[], built.theme.base),
        a11yFragment: built.mirror,
        resourceUrls: [...sceneResourceUrls(built.scene), ...extractResourceUrls(built.mirror)],
        parts: built.parts,
        data:
          ast.page && (ast.page.data.length > 0 || ast.page.payments.length > 0)
            ? proofDataClaim(extractDataSchema(ast.page), {
                actions: extractActions(ast.page),
                payments: extractPayments(ast.page),
                functions: extractFunctions(ast.page),
                triggers: extractTriggers(ast.page),
                schedules: extractSchedules(ast.page),
                apis: extractApis(ast.page),
              })
            : undefined,
        forms: proofFormsClaim(ast),
        integrations: proofIntegrationsClaim(ast),
        interactions: proofInteractionsClaim(interactionInventory(ast)),
        effects: proofEffectsClaim(effectsInventory(ast)),
        assets: assets ? proofAssetsClaim(ast, assets) : undefined,
        live: ast.page
          ? proofLiveClaim(queryBindings(ast.page, extractDataSchema(ast.page), live?.config, live?.snapshots))
          : undefined,
        custom: proofCustomClaim(ast),
      };
    },
  });
  return { ...assembled, spans };
}

export function generateCanvas(ast: ProgramNode, registry?: PluginRegistry): string {
  return generateCanvasFull(ast, registry).doc;
}
