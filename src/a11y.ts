/**
 * Kelik accessibility analysis.
 *
 * A static pass over the AST (no rendering needed) that reports
 * accessibility problems as ordinary Diagnostics with structured
 * fixes, so the agent repair loop can apply them like any other
 * compile fix:
 *
 *   KL3014  IMAGE/SLIDE without ALT text (error)
 *   KL3050  heading order: first heading is not H1, a level is
 *           skipped (H1 -> H3), or the page has several H1s
 *   KL3051  WCAG AA contrast: text/background colour pairs below
 *           4.5:1 (3:1 for large text), with a computed
 *           replacement colour that reaches the threshold
 *   KL3052  tap targets under 44px tall (WCAG 2.5.8), estimated
 *           from explicit HEIGHT/PADDING/SIZE props only
 *   KL3053  landmarks: no MAIN, several unlabelled NAVs, or
 *           duplicated top-level HEADER/FOOTER
 *   KL3054  LINK/BUTTON accessible names: missing, or
 *           non-descriptive link text ("click here")
 *   KL3084  form labels: an INPUT whose NAME is present but
 *           unusable as a label (empty, blank, or symbol-only);
 *           a wholly missing NAME stays KL3002
 *
 * Contrast maths reuses proof.ts (parseColor/contrastRatio), so
 * the ratios reported here are exactly the ones the proof record
 * claims. Colour pairs are only checked when the author set at
 * least one side explicitly; the other side falls back to the
 * target defaults (page text black on white, button white on
 * #0b57d0, link #0b57d0 — see codegen/css.ts).
 */

import type {
  BodyNode,
  ContainerNode,
  LeafNode,
  PageNode,
  ProgramNode,
  Prop,
  PropBlockNode,
} from "./ast.js";
import { error, warning } from "./diagnostics.js";
import type { Diagnostic, FixSuggestion, SourceSpan } from "./diagnostics.js";
import { colorHex, contrastRatio, parseColor } from "./proof.js";
import type { Rgba } from "./proof.js";

/** An accessibility issue is an ordinary compiler Diagnostic. */
export type A11yIssue = Diagnostic;

export interface A11yReport {
  issues: Diagnostic[];
  summary: {
    errors: number;
    warnings: number;
    /** Names of the checks that ran, in run order. */
    checks: string[];
  };
}

const CHECKS: readonly string[] = [
  "image-alt (KL3014)",
  "heading-order (KL3050)",
  "contrast (KL3051)",
  "tap-target (KL3052)",
  "landmarks (KL3053)",
  "accessible-name (KL3054)",
  "form-labels (KL3084)",
];

/* ------------------------------------------------------------------ */
/* Colour helpers                                                      */
/* ------------------------------------------------------------------ */

/** Composite a translucent colour over an opaque one. */
function compositeOver(fg: Rgba, bg: Rgba): Rgba {
  if (fg.a >= 1) return fg;
  return {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  };
}

/** Scale a colour toward black (t=1 is black). */
function towardBlack(c: Rgba, t: number): Rgba {
  return { r: c.r * (1 - t), g: c.g * (1 - t), b: c.b * (1 - t), a: 1 };
}

/** Scale a colour toward white (t=1 is white). */
function towardWhite(c: Rgba, t: number): Rgba {
  return {
    r: c.r + (255 - c.r) * t,
    g: c.g + (255 - c.g) * t,
    b: c.b + (255 - c.b) * t,
    a: 1,
  };
}

/**
 * Find the nearest variant of `fg` (darkened toward black or
 * lightened toward white, whichever needs the smaller move) whose
 * contrast against `bg` reaches `target` (default WCAG AA 4.5).
 * Returns a "#rrggbb" string, the normalised `fg` itself when it
 * already passes, or null when either colour is unparseable or no
 * variant can reach the target (possible only above ~4.58, where
 * neither black nor white suffices against a mid-tone background).
 */
export function suggestContrastFix(fg: string, bg: string, target = 4.5): string | null {
  const fgParsed = parseColor(fg);
  const bgParsed = parseColor(bg);
  if (fgParsed === null || bgParsed === null) return null;
  const bgOpaque = bgParsed.a < 1 ? compositeOver(bgParsed, { r: 255, g: 255, b: 255, a: 1 }) : bgParsed;
  const fgOpaque = compositeOver(fgParsed, bgOpaque);

  const passes = (hex: string): boolean => {
    const ratio = contrastRatio(hex, bg);
    return ratio !== null && ratio >= target;
  };
  const baseHex = colorHex(fgOpaque);
  if (passes(baseHex)) return baseHex;

  const search = (scale: (c: Rgba, t: number) => Rgba): { t: number; hex: string } | null => {
    if (!passes(colorHex(scale(fgOpaque, 1)))) return null;
    // Invariant: scale(hi) passes, scale(lo) does not.
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 48; i += 1) {
      const mid = (lo + hi) / 2;
      if (passes(colorHex(scale(fgOpaque, mid)))) hi = mid;
      else lo = mid;
    }
    return { t: hi, hex: colorHex(scale(fgOpaque, hi)) };
  };

  const dark = search(towardBlack);
  const light = search(towardWhite);
  if (dark === null) return light?.hex ?? null;
  if (light === null) return dark.hex;
  return dark.t <= light.t ? dark.hex : light.hex;
}

/**
 * A replacement for `fg` that reaches `target` against every
 * background in `bgs` (a heading colour that must work on the page
 * background and inside a dark section, say). Null when no single
 * colour can satisfy all of them.
 */
function suggestForBackgrounds(fg: string, bgs: readonly string[], target: number): string | null {
  const fgParsed = parseColor(fg);
  if (fgParsed === null) return null;
  const passesAll = (hex: string): boolean =>
    bgs.every((bg) => {
      const ratio = contrastRatio(hex, bg);
      return ratio !== null && ratio >= target;
    });
  const single = bgs.length === 1 ? suggestContrastFix(fg, bgs[0] as string, target) : null;
  if (single !== null && passesAll(single)) return single;
  // Scan both directions for the smallest move that satisfies all.
  for (let step = 0; step <= 100; step += 1) {
    const t = step / 100;
    for (const hex of [colorHex(towardBlack(fgParsed, t)), colorHex(towardWhite(fgParsed, t))]) {
      if (passesAll(hex)) return hex;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Prop / style resolution                                             */
/* ------------------------------------------------------------------ */

/** First prop with this name (case-insensitive), or undefined. */
function findProp(props: readonly Prop[] | undefined, name: string): Prop | undefined {
  if (props === undefined) return undefined;
  const upper = name.toUpperCase();
  return props.find((p) => p.name.toUpperCase() === upper);
}

/** String value of a prop, or undefined when absent/non-string. */
function propString(props: readonly Prop[] | undefined, name: string): string | undefined {
  const prop = findProp(props, name);
  return prop !== undefined && typeof prop.value === "string" ? prop.value : undefined;
}

/** First hit for `name` across priority-ordered prop layers. */
function effectiveProp(layers: readonly (readonly Prop[] | undefined)[], name: string): Prop | undefined {
  for (const layer of layers) {
    const prop = findProp(layer, name);
    if (prop !== undefined) return prop;
  }
  return undefined;
}

function effectiveString(
  layers: readonly (readonly Prop[] | undefined)[],
  name: string,
): string | undefined {
  const prop = effectiveProp(layers, name);
  return prop !== undefined && typeof prop.value === "string" ? prop.value : undefined;
}

/**
 * The merged props of the named classes: EXTENDS bases first, then
 * the classes in listed order, later values winning (spec 3.4
 * cascade). Winning Prop objects are kept so diagnostics can point
 * at (and fix) the exact line.
 */
function mergedClassProps(page: PageNode, names: readonly string[]): Prop[] {
  const byName = new Map((page.styles?.classes ?? []).map((c) => [c.name, c]));
  const merged = new Map<string, Prop>();
  const apply = (name: string, seen: Set<string>): void => {
    if (seen.has(name)) return;
    seen.add(name);
    const def = byName.get(name);
    if (def === undefined) return;
    if (def.extends !== undefined) apply(def.extends, seen);
    for (const prop of def.props) merged.set(prop.name.toUpperCase(), prop);
  };
  for (const name of names) apply(name, new Set());
  return [...merged.values()];
}

/** Merged class props for an element's CLASS prop (empty when none). */
function classPropsFor(page: PageNode, props: readonly Prop[] | undefined): Prop[] {
  const classValue = propString(props, "CLASS");
  if (classValue === undefined) return [];
  return mergedClassProps(page, classValue.split(/\s+/).filter(Boolean));
}

/** Props of the STYLE rule for a selector (e.g. "BUTTON"), if any. */
function ruleProps(page: PageNode, selector: string): Prop[] | undefined {
  return page.style?.rules.find((r) => r.selector.toUpperCase() === selector)?.props;
}

/* ------------------------------------------------------------------ */
/* Size / weight helpers                                               */
/* ------------------------------------------------------------------ */

/**
 * Parse a CSS size to px: "16px", "1.5rem"/"1em" (16px root), a
 * bare number (px), or clamp(min, vw, max) (the min, the smallest
 * rendered size). Percentages and anything else return null.
 */
function parsePx(value: string | undefined): number | null {
  if (value === undefined) return null;
  const v = value.trim().toLowerCase();
  const clamp = /^clamp\(\s*([0-9.]+)px/.exec(v);
  if (clamp !== null) return Number(clamp[1]);
  const match = /^([0-9.]+)(px|rem|em)?$/.exec(v);
  if (match === null) return null;
  const n = Number(match[1]);
  if (!Number.isFinite(n)) return null;
  return match[2] === "rem" || match[2] === "em" ? n * 16 : n;
}

/** Parse a PADDING shorthand ("12px", "10px 20px", 3/4-value forms). */
function parsePadding(
  value: string | undefined,
): { top: number; right: number; bottom: number; left: number } | null {
  if (value === undefined) return null;
  const parts = value.trim().split(/\s+/).filter(Boolean).map((p) => parsePx(p));
  if (parts.length === 0 || parts.length > 4 || parts.some((p) => p === null)) return null;
  const [a, b, c, d] = parts as number[];
  switch (parts.length) {
    case 1:
      return { top: a as number, right: a as number, bottom: a as number, left: a as number };
    case 2:
      return { top: a as number, right: b as number, bottom: a as number, left: b as number };
    case 3:
      return { top: a as number, right: b as number, bottom: c as number, left: b as number };
    default:
      return { top: a as number, right: b as number, bottom: c as number, left: d as number };
  }
}

/** Border width in px from a BORDER value ("2px solid #fff"), else 0. */
function parseBorderWidth(value: string | undefined): number {
  if (value === undefined) return 0;
  const match = /([0-9.]+)px/.exec(value);
  return match === null ? 0 : Number(match[1]);
}

function isBoldWeight(value: string | undefined): boolean {
  if (value === undefined) return false;
  const v = value.trim().toLowerCase();
  if (v === "bold" || v === "bolder") return true;
  const n = Number(v);
  return Number.isFinite(n) && n >= 700;
}

/**
 * WCAG AA threshold: 3:1 for large text (>= 24px, or >= 18.66px
 * when bold), else 4.5:1.
 */
function thresholdFor(
  sizePx: number | null,
  weight: string | undefined,
  defaultSize = 16,
  defaultBold = false,
): number {
  const size = sizePx ?? defaultSize;
  const bold = weight !== undefined ? isBoldWeight(weight) : defaultBold;
  return size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
}

const HEADING_DEFAULT_SIZE: Record<string, number> = { H1: 32, H2: 24, H3: 18.72 };

/** Format a px estimate without a trailing ".0". */
function fmtPx(n: number): string {
  return String(Math.round(n * 10) / 10);
}

/* ------------------------------------------------------------------ */
/* Fix builders                                                        */
/* ------------------------------------------------------------------ */

/** Fix replacing a prop's value (valueSpan when known, else the line). */
function replacePropValueFix(prop: Prop, newValue: string, description: string): FixSuggestion {
  const span = prop.valueSpan ?? prop.span;
  return {
    description,
    edits: [
      {
        line: span.line,
        column: span.column,
        endLine: span.endLine,
        endColumn: span.endColumn,
        newText: prop.valueSpan !== undefined ? `"${newValue}"` : `${prop.name} "${newValue}"`,
      },
    ],
  };
}

/** Fix inserting a prop line as the first line inside a block node. */
function insertPropFix(nodeSpan: SourceSpan, propLine: string, description: string): FixSuggestion {
  return {
    description,
    edits: [
      {
        line: nodeSpan.line + 1,
        column: 1,
        endLine: nodeSpan.line + 1,
        endColumn: 1,
        newText: `    ${propLine}\n`,
      },
    ],
  };
}

/** Escape a string for inclusion in a Kelik quoted literal. */
function escapeQuoted(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/* ------------------------------------------------------------------ */
/* Document walk: collect what the checks need                         */
/* ------------------------------------------------------------------ */

interface BgOwner {
  /** Tag for messages, e.g. "SECTION". */
  label: string;
  span: SourceSpan;
  bg: string;
  bgProp: Prop | undefined;
  /** The owner's own COLOR prop (instance/class), when it has one. */
  colorProp: Prop | undefined;
}

interface WalkCtx {
  bgOwner: BgOwner | null;
  /** Effective inherited text colour at this point. */
  fg: string;
  fgProp: Prop | undefined;
  sizePx: number | null;
  weight: string | undefined;
}

interface ContainerCheck {
  owner: BgOwner;
  fg: string;
  fgProp: Prop | undefined;
  /** True when fg comes from the owner's own COLOR (fix edits it). */
  fgLocal: boolean;
  bodyText: boolean;
  headingText: boolean;
  sizePx: number | null;
  weight: string | undefined;
}

interface Collected {
  images: PropBlockNode[];
  headings: { node: LeafNode; level: number; bg: string }[];
  buttons: { node: PropBlockNode; bg: string }[];
  links: { node: PropBlockNode; bg: string }[];
  containerChecks: ContainerCheck[];
  /** Backgrounds plain links (no own colours) sit on, for the LINK rule check. */
  plainLinkBgs: Set<string>;
  navs: ContainerNode[];
  mains: ContainerNode[];
  inputs: PropBlockNode[];
}

function collect(page: PageNode, pageBg: string): Collected {
  const collected: Collected = {
    images: [],
    headings: [],
    buttons: [],
    links: [],
    containerChecks: [],
    plainLinkBgs: new Set(),
    navs: [],
    mains: [],
    inputs: [],
  };
  const containerCheckByKey = new Map<string, ContainerCheck>();
  const pageProps = page.style?.props;
  const pRuleColor = findProp(ruleProps(page, "P"), "COLOR");

  const registerContainerCheck = (ctx: WalkCtx, kind: "body" | "heading", fg: string, fgProp: Prop | undefined): void => {
    const owner = ctx.bgOwner;
    if (owner === null) return;
    const key = `${owner.span.line}:${owner.span.column}|${fg}|${ctx.sizePx ?? ""}|${ctx.weight ?? ""}`;
    let check = containerCheckByKey.get(key);
    if (check === undefined) {
      check = {
        owner,
        fg,
        fgProp,
        fgLocal: fgProp !== undefined && fgProp === owner.colorProp,
        bodyText: false,
        headingText: false,
        sizePx: ctx.sizePx,
        weight: ctx.weight,
      };
      containerCheckByKey.set(key, check);
      collected.containerChecks.push(check);
    }
    if (kind === "body") check.bodyText = true;
    else check.headingText = true;
  };

  const walk = (nodes: readonly BodyNode[], ctx: WalkCtx): void => {
    for (const node of nodes) {
      switch (node.kind) {
        case "Leaf": {
          if (node.tag === "H1" || node.tag === "H2" || node.tag === "H3") {
            collected.headings.push({ node, level: Number(node.tag[1]), bg: ctx.bgOwner?.bg ?? pageBg });
            const ruleColor = findProp(ruleProps(page, node.tag), "COLOR");
            if (ruleColor === undefined) {
              // No heading colour rule: the heading inherits ctx.fg,
              // which the container check covers at heading size.
              registerContainerCheck(ctx, "heading", ctx.fg, ctx.fgProp);
            }
          } else if (node.tag === "P" || node.tag === "TEXT" || node.tag === "ITEM" || node.tag === "CELL") {
            const fgProp = node.tag === "P" && pRuleColor !== undefined ? pRuleColor : ctx.fgProp;
            const fg = node.tag === "P" && pRuleColor !== undefined && typeof pRuleColor.value === "string"
              ? pRuleColor.value
              : ctx.fg;
            registerContainerCheck(ctx, "body", fg, fgProp);
          }
          break;
        }
        case "Image":
        case "Slide":
          collected.images.push(node);
          break;
        case "Button":
          collected.buttons.push({ node, bg: ctx.bgOwner?.bg ?? pageBg });
          break;
        case "Input":
          collected.inputs.push(node);
          break;
        case "Link": {
          collected.links.push({ node, bg: ctx.bgOwner?.bg ?? pageBg });
          const own = classPropsFor(page, node.props);
          const contributes =
            findProp(node.props, "COLOR") !== undefined ||
            findProp(node.props, "BACKGROUND") !== undefined ||
            findProp(own, "COLOR") !== undefined ||
            findProp(own, "BACKGROUND") !== undefined;
          if (!contributes && ctx.bgOwner !== null) {
            if (ctx.bgOwner.colorProp !== undefined) {
              // Band link inheritance (spec 3.10.1): codegen emits
              // `footer a{color:inherit}` / `header a{color:inherit}`,
              // so a plain link inside a band that sets its own
              // COLOR takes the band text colour — check that pair
              // (the container check covers it, fix edits the band
              // COLOR) instead of blaming the LINK rule colour.
              registerContainerCheck(ctx, "body", ctx.fg, ctx.fgProp);
            } else {
              collected.plainLinkBgs.add(ctx.bgOwner.bg);
            }
          }
          break;
        }
        case "Container": {
          if (node.tag === "NAV") collected.navs.push(node);
          if (node.tag === "MAIN") collected.mains.push(node);
          const classProps = classPropsFor(page, node.props);
          // Spec 3.10.1: element STYLE rules (FOOTER/HEADER/SECTION…)
          // paint real backgrounds — seed the band from them too, or
          // contrast checks measure footer/header text against the
          // page background and "fix" readable colours into grey.
          const layers = [node.props, classProps, ruleProps(page, node.tag)];
          const bgProp = effectiveProp(layers, "BACKGROUND");
          const colorProp = effectiveProp(layers, "COLOR");
          const sizeProp = effectiveProp(layers, "SIZE");
          const weightProp = effectiveProp(layers, "WEIGHT");
          const next: WalkCtx = {
            bgOwner:
              bgProp !== undefined && typeof bgProp.value === "string"
                ? { label: node.tag, span: node.span, bg: bgProp.value, bgProp, colorProp }
                : ctx.bgOwner,
            fg: colorProp !== undefined && typeof colorProp.value === "string" ? colorProp.value : ctx.fg,
            fgProp: colorProp ?? ctx.fgProp,
            sizePx: sizeProp !== undefined ? parsePx(typeof sizeProp.value === "string" ? sizeProp.value : undefined) ?? ctx.sizePx : ctx.sizePx,
            weight: weightProp !== undefined && typeof weightProp.value === "string" ? weightProp.value : ctx.weight,
          };
          walk(node.children, next);
          break;
        }
        case "Form": {
          const props = node.props ?? [];
          const formLayers = [props, ruleProps(page, "FORM")];
          const bgProp = effectiveProp(formLayers, "BACKGROUND");
          const colorProp = effectiveProp(formLayers, "COLOR");
          const next: WalkCtx = {
            bgOwner:
              bgProp !== undefined && typeof bgProp.value === "string"
                ? { label: "FORM", span: node.span, bg: bgProp.value, bgProp, colorProp }
                : ctx.bgOwner,
            fg: colorProp !== undefined && typeof colorProp.value === "string" ? colorProp.value : ctx.fg,
            fgProp: colorProp ?? ctx.fgProp,
            sizePx: ctx.sizePx,
            weight: ctx.weight,
          };
          walk(node.children, next);
          break;
        }
        case "Plugin":
          walk(node.children, ctx);
          break;
        default:
          break;
      }
    }
  };

  const pageColorProp = findProp(pageProps, "COLOR");
  walk(page.body?.children ?? [], {
    bgOwner: null,
    fg: pageColorProp !== undefined && typeof pageColorProp.value === "string" ? pageColorProp.value : "#000000",
    fgProp: pageColorProp,
    sizePx: parsePx(propString(pageProps, "SIZE")),
    weight: propString(pageProps, "WEIGHT"),
  });
  return collected;
}

/* ------------------------------------------------------------------ */
/* KL3014: image ALT text                                              */
/* ------------------------------------------------------------------ */

function checkAlt(collected: Collected, issues: Diagnostic[]): void {
  for (const node of collected.images) {
    if (findProp(node.props, "ALT") !== undefined) continue;
    const word = node.kind === "Image" ? "IMAGE" : "SLIDE";
    let fix: FixSuggestion;
    if (node.text !== null && node.props.length === 0) {
      // Inline form (`IMAGE "src"`): rewrite as a block with ALT.
      const indent = " ".repeat(Math.max(0, node.span.column - 1));
      fix = {
        description: `Rewrite as a block and add ALT "…" describing the image (ALT "" only if purely decorative)`,
        edits: [
          {
            line: node.span.line,
            column: node.span.column,
            endLine: node.span.endLine,
            endColumn: node.span.endColumn,
            newText: `${word}\n${indent}    SOURCE "${escapeQuoted(node.text)}"\n${indent}    ALT ""\n${indent}END`,
          },
        ],
      };
    } else {
      fix = insertPropFix(
        node.span,
        'ALT ""',
        `Add ALT "…" describing the image (ALT "" only if purely decorative)`,
      );
    }
    const diagnostic = error(
      "KL3014",
      `${word} missing ALT text: add ALT describing the image for screen-reader users (ALT "" only if purely decorative)`,
      node.span,
    );
    diagnostic.fix = fix;
    issues.push(diagnostic);
  }
}

/* ------------------------------------------------------------------ */
/* KL3050: heading order                                               */
/* ------------------------------------------------------------------ */

function checkHeadings(collected: Collected, issues: Diagnostic[]): void {
  const headings = collected.headings;
  if (headings.length === 0) return;

  const retagFix = (node: LeafNode, newTag: string, description: string): FixSuggestion => ({
    description,
    edits: [
      {
        line: node.span.line,
        column: node.span.column,
        endLine: node.span.line,
        endColumn: node.span.column + 2,
        newText: newTag,
      },
    ],
  });
  const warn = (message: string, node: LeafNode, fix: FixSuggestion): void => {
    const diagnostic = warning("KL3050", message, node.span);
    diagnostic.fix = fix;
    issues.push(diagnostic);
  };

  let seenH1 = false;
  let prevLevel = 0;
  // A brand H2 in the header before the page H1 is a legitimate
  // outline (site title, then document title); only warn about a
  // non-H1 first heading when the page has no H1 at all.
  const hasH1 = headings.some((h) => h.level === 1);
  headings.forEach(({ node, level }, index) => {
    if (index === 0 && level !== 1 && !hasH1) {
      warn(
        `First heading is H${level}: a page should start with an H1 so assistive technology gets the document title first`,
        node,
        retagFix(node, "H1", "Change this heading to H1"),
      );
    } else if (level === 1 && seenH1) {
      warn(
        "Multiple H1 headings: a page should have one H1 (the document title); demote this one to H2",
        node,
        retagFix(node, "H2", "Change this heading to H2"),
      );
    } else if (index > 0 && level > prevLevel + 1) {
      warn(
        `Heading level skips from H${prevLevel} to H${level}: use H${prevLevel + 1} next so the outline has no gaps`,
        node,
        retagFix(node, `H${prevLevel + 1}`, `Change this heading to H${prevLevel + 1}`),
      );
    }
    if (level === 1) seenH1 = true;
    prevLevel = level;
  });
}

/* ------------------------------------------------------------------ */
/* KL3051: contrast                                                    */
/* ------------------------------------------------------------------ */

interface ContrastInput {
  label: string;
  fg: string;
  bg: string;
  /** Opaque colour behind a translucent bg (defaults to white). */
  backdrop?: string;
  threshold: number;
  span: SourceSpan;
  /** Prop holding fg (the usual fix target). */
  fgProp?: Prop;
  /** Prop holding bg (fix target when fg is a default). */
  bgProp?: Prop;
  /** Extra backgrounds the fix must also satisfy (rule colours). */
  alsoBgs?: readonly string[];
  /** Custom fix (container checks insert a COLOR line instead). */
  fixFor?: (suggestion: string) => FixSuggestion;
  /** Overrides the default dedupe key (fg/bg/threshold/fix target). */
  dedupeKey?: string;
}

/** Composite a translucent bg over its backdrop (page background). */
function effectiveBg(bg: string, backdrop: string | undefined): string {
  const parsed = parseColor(bg);
  if (parsed === null || parsed.a >= 1) return bg;
  const back = parseColor(backdrop ?? "#ffffff") ?? { r: 255, g: 255, b: 255, a: 1 };
  return colorHex(compositeOver(parsed, back.a < 1 ? compositeOver(back, { r: 255, g: 255, b: 255, a: 1 }) : back));
}

function contrastDiagnostic(input: ContrastInput): Diagnostic | null {
  const bg = effectiveBg(input.bg, input.backdrop);
  const ratio = contrastRatio(input.fg, bg);
  if (ratio === null || ratio >= input.threshold) return null;

  const bgs = [bg, ...(input.alsoBgs ?? []).map((b) => effectiveBg(b, input.backdrop))];
  let fix: FixSuggestion | undefined;
  let suggestionSentence = "Choose colours with a higher contrast ratio.";
  const suggestion = suggestForBackgrounds(input.fg, bgs, input.threshold);
  if (suggestion !== null) {
    const newRatio = contrastRatio(suggestion, bg);
    const ratioText = newRatio === null ? "" : ` (${newRatio.toFixed(2)}:1)`;
    if (input.fixFor !== undefined) {
      fix = input.fixFor(suggestion);
      suggestionSentence = `${fix.description}${ratioText}.`;
    } else if (input.fgProp !== undefined) {
      fix = replacePropValueFix(
        input.fgProp,
        suggestion,
        `Change the text colour to ${suggestion}${ratioText}`,
      );
      suggestionSentence = `Change the text colour to ${suggestion}${ratioText} or choose another colour that reaches ${input.threshold.toFixed(1)}:1.`;
    } else if (input.bgProp !== undefined) {
      const bgSuggestion = suggestContrastFix(bg, input.fg, input.threshold);
      if (bgSuggestion !== null) {
        const bgRatio = contrastRatio(input.fg, bgSuggestion);
        const bgRatioText = bgRatio === null ? "" : ` (${bgRatio.toFixed(2)}:1)`;
        fix = replacePropValueFix(
          input.bgProp,
          bgSuggestion,
          `Change the background colour to ${bgSuggestion}${bgRatioText}`,
        );
        suggestionSentence = `Change the background colour to ${bgSuggestion}${bgRatioText} or choose another colour that reaches ${input.threshold.toFixed(1)}:1.`;
      }
    } else {
      suggestionSentence = `Use ${suggestion} for the text${ratioText} or choose another colour that reaches ${input.threshold.toFixed(1)}:1.`;
    }
  }

  const large = input.threshold <= 3;
  const diagnostic = warning(
    "KL3051",
    `Contrast ${ratio.toFixed(2)}:1 for ${input.label} (${input.fg} on ${bg === input.bg ? input.bg : `${input.bg} over ${input.backdrop ?? "#ffffff"} (${bg})`}) is below WCAG AA ${input.threshold.toFixed(1)}:1 for ${large ? "large" : "normal"} text. ${suggestionSentence}`,
    input.span,
  );
  if (fix !== undefined) diagnostic.fix = fix;
  return diagnostic;
}

function checkContrast(page: PageNode, collected: Collected, issues: Diagnostic[]): void {
  const seen = new Set<string>();
  const emit = (input: ContrastInput): void => {
    // Dedupe on the colour pair plus the prop a fix would edit, so
    // the same failing pair found via a class and via a container
    // using that class reports once.
    const fixSpan = input.fgProp?.span ?? input.bgProp?.span ?? input.span;
    const key =
      input.dedupeKey ??
      `${input.fg.toLowerCase()}|${input.bg.toLowerCase()}|${input.threshold}|${fixSpan.line}:${fixSpan.column}`;
    if (seen.has(key)) return;
    seen.add(key);
    const diagnostic = contrastDiagnostic({ backdrop: pageBg, ...input });
    if (diagnostic !== null) issues.push(diagnostic);
  };

  const pageProps = page.style?.props;
  const pageColorProp = findProp(pageProps, "COLOR");
  const pageBgProp = findProp(pageProps, "BACKGROUND");
  const pageFg = pageColorProp !== undefined && typeof pageColorProp.value === "string" ? pageColorProp.value : "#000000";
  const pageBg = pageBgProp !== undefined && typeof pageBgProp.value === "string" ? pageBgProp.value : "#ffffff";
  const pageSize = parsePx(propString(pageProps, "SIZE"));
  const pageWeight = propString(pageProps, "WEIGHT");

  // (a) Page text.
  if (pageColorProp !== undefined || pageBgProp !== undefined) {
    const pSize = parsePx(propString(ruleProps(page, "P"), "SIZE")) ?? pageSize;
    emit({
      label: "page text",
      fg: pageFg,
      bg: pageBg,
      threshold: thresholdFor(pSize, pageWeight),
      span: (pageColorProp ?? pageBgProp)?.span ?? page.span,
      fgProp: pageColorProp,
      bgProp: pageBgProp,
    });
  }

  // (b) Heading rules, against every background their headings sit on.
  for (const tag of ["H1", "H2", "H3"] as const) {
    const rule = ruleProps(page, tag);
    const colorProp = findProp(rule, "COLOR");
    if (colorProp === undefined || typeof colorProp.value !== "string") continue;
    const ruleBg = propString(rule, "BACKGROUND");
    const bgs = ruleBg !== undefined
      ? [ruleBg]
      : [...new Set(collected.headings.filter((h) => h.node.tag === tag).map((h) => h.bg))];
    const effectiveBgs = bgs.length > 0 ? bgs : [pageBg];
    const threshold = thresholdFor(
      parsePx(propString(rule, "SIZE")) ?? pageSize,
      propString(rule, "WEIGHT") ?? pageWeight,
      HEADING_DEFAULT_SIZE[tag],
      true,
    );
    // Report the worst background; the fix must satisfy them all.
    let worstBg = effectiveBgs[0] as string;
    let worstRatio = Number.POSITIVE_INFINITY;
    for (const bg of effectiveBgs) {
      const ratio = contrastRatio(colorProp.value, effectiveBg(bg, pageBg));
      if (ratio !== null && ratio < worstRatio) {
        worstRatio = ratio;
        worstBg = bg;
      }
    }
    emit({
      label: `${tag} heading text`,
      fg: colorProp.value,
      bg: worstBg,
      threshold,
      span: colorProp.span,
      fgProp: colorProp,
      alsoBgs: effectiveBgs.filter((bg) => bg !== worstBg),
    });
  }

  // (c) BUTTON rule and instances.
  const buttonRule = ruleProps(page, "BUTTON");
  const ruleBtnColor = findProp(buttonRule, "COLOR");
  const ruleBtnBg = findProp(buttonRule, "BACKGROUND");
  if (ruleBtnColor !== undefined || ruleBtnBg !== undefined) {
    emit({
      label: "BUTTON text",
      fg: ruleBtnColor !== undefined && typeof ruleBtnColor.value === "string" ? ruleBtnColor.value : "#ffffff",
      bg: ruleBtnBg !== undefined && typeof ruleBtnBg.value === "string" ? ruleBtnBg.value : "#0b57d0",
      threshold: thresholdFor(
        parsePx(propString(buttonRule, "SIZE")) ?? pageSize,
        propString(buttonRule, "WEIGHT") ?? pageWeight,
      ),
      span: (ruleBtnColor ?? ruleBtnBg)?.span ?? page.span,
      fgProp: ruleBtnColor,
      bgProp: ruleBtnBg,
    });
  }
  for (const { node, bg: ancestorBg } of collected.buttons) {
    const classProps = classPropsFor(page, node.props);
    const contributes =
      findProp(node.props, "COLOR") !== undefined ||
      findProp(node.props, "BACKGROUND") !== undefined ||
      findProp(node.props, "VARIANT") !== undefined ||
      findProp(classProps, "COLOR") !== undefined ||
      findProp(classProps, "BACKGROUND") !== undefined;
    if (!contributes) continue;
    const layers = [node.props, classProps, buttonRule];
    const fgProp = effectiveProp(layers, "COLOR");
    const bgProp = effectiveProp(layers, "BACKGROUND");
    const variant = (propString(node.props, "VARIANT") ?? "").trim().toLowerCase();
    const fg = fgProp !== undefined && typeof fgProp.value === "string"
      ? fgProp.value
      : variant === "outline"
        ? ruleBtnBg !== undefined && typeof ruleBtnBg.value === "string" ? ruleBtnBg.value : "#0b57d0"
        : "#ffffff";
    const bg = bgProp !== undefined && typeof bgProp.value === "string"
      ? bgProp.value
      : variant === "dark"
        ? "#282A35"
        : variant === "outline"
          ? ancestorBg
          : "#0b57d0";
    const text = node.text ?? propString(node.props, "TEXT") ?? "";
    emit({
      label: text !== "" ? `BUTTON "${text.length > 24 ? `${text.slice(0, 24)}…` : text}" text` : "BUTTON text",
      fg,
      bg,
      threshold: thresholdFor(
        parsePx(effectiveString(layers, "SIZE")) ?? pageSize,
        effectiveString(layers, "WEIGHT") ?? pageWeight,
      ),
      span: (fgProp ?? bgProp)?.span ?? node.span,
      fgProp,
      bgProp,
    });
  }

  // (d) LINK rule (against page and section backgrounds) and instances.
  const linkRule = ruleProps(page, "LINK");
  const ruleLinkColor = findProp(linkRule, "COLOR");
  if (ruleLinkColor !== undefined && typeof ruleLinkColor.value === "string") {
    const ruleBg = propString(linkRule, "BACKGROUND");
    const bgs = ruleBg !== undefined ? [ruleBg] : [pageBg, ...collected.plainLinkBgs];
    let worstBg = bgs[0] as string;
    let worstRatio = Number.POSITIVE_INFINITY;
    for (const bg of bgs) {
      const ratio = contrastRatio(ruleLinkColor.value, effectiveBg(bg, pageBg));
      if (ratio !== null && ratio < worstRatio) {
        worstRatio = ratio;
        worstBg = bg;
      }
    }
    emit({
      label: "LINK text",
      fg: ruleLinkColor.value,
      bg: worstBg,
      threshold: thresholdFor(
        parsePx(propString(linkRule, "SIZE")) ?? pageSize,
        propString(linkRule, "WEIGHT") ?? pageWeight,
      ),
      span: ruleLinkColor.span,
      fgProp: ruleLinkColor,
      alsoBgs: bgs.filter((bg) => bg !== worstBg),
    });
  }
  for (const { node, bg: ancestorBg } of collected.links) {
    const classProps = classPropsFor(page, node.props);
    const contributes =
      findProp(node.props, "COLOR") !== undefined ||
      findProp(node.props, "BACKGROUND") !== undefined ||
      findProp(classProps, "COLOR") !== undefined ||
      findProp(classProps, "BACKGROUND") !== undefined;
    if (!contributes) continue;
    const layers = [node.props, classProps, linkRule];
    const fgProp = effectiveProp(layers, "COLOR");
    const bgProp = effectiveProp(layers, "BACKGROUND");
    const isPill = bgProp !== undefined;
    const fg = fgProp !== undefined && typeof fgProp.value === "string"
      ? fgProp.value
      : isPill ? "#ffffff" : "#0b57d0";
    const bg = bgProp !== undefined && typeof bgProp.value === "string" ? bgProp.value : ancestorBg;
    const text = propString(node.props, "TEXT") ?? "";
    emit({
      label: text !== "" ? `LINK "${text.length > 24 ? `${text.slice(0, 24)}…` : text}" text` : "LINK text",
      fg,
      bg,
      threshold: thresholdFor(
        parsePx(effectiveString(layers, "SIZE")) ?? pageSize,
        effectiveString(layers, "WEIGHT") ?? pageWeight,
      ),
      span: (fgProp ?? bgProp)?.span ?? node.span,
      fgProp,
      bgProp,
    });
  }

  // (e) Containers with an explicit background.
  for (const check of collected.containerChecks) {
    const threshold = check.bodyText
      ? thresholdFor(check.sizePx, check.weight)
      : thresholdFor(check.sizePx, check.weight, 24, true);
    emit({
      label: `${check.owner.label} text`,
      fg: check.fg,
      bg: check.owner.bg,
      threshold,
      span: check.owner.bgProp?.span ?? check.owner.span,
      fgProp: check.fgLocal ? check.fgProp : undefined,
      bgProp: check.owner.bgProp,
      fixFor: check.fgLocal
        ? undefined
        : (suggestion) =>
            insertPropFix(
              check.owner.span,
              `COLOR "${suggestion}"`,
              `Add COLOR "${suggestion}" to the ${check.owner.label} so its text reaches ${threshold.toFixed(1)}:1`,
            ),
      // Insert-fixes are per-container: two sections sharing a
      // class background each need their own COLOR line.
      dedupeKey: check.fgLocal
        ? undefined
        : `container|${check.owner.span.line}:${check.owner.span.column}|${check.fg.toLowerCase()}|${check.owner.bg.toLowerCase()}|${threshold}`,
    });
  }

  // (f) Classes defining both COLOR and BACKGROUND.
  for (const def of page.styles?.classes ?? []) {
    const merged = mergedClassProps(page, [def.name]);
    const colorProp = findProp(merged, "COLOR");
    const bgProp = findProp(merged, "BACKGROUND");
    if (
      colorProp === undefined || bgProp === undefined ||
      typeof colorProp.value !== "string" || typeof bgProp.value !== "string"
    ) {
      continue;
    }
    emit({
      label: `CLASS "${def.name}" text`,
      fg: colorProp.value,
      bg: bgProp.value,
      threshold: thresholdFor(
        parsePx(propString(merged, "SIZE")) ?? pageSize,
        propString(merged, "WEIGHT") ?? pageWeight,
      ),
      span: colorProp.span,
      fgProp: colorProp,
      bgProp,
    });
  }
}

/* ------------------------------------------------------------------ */
/* KL3052: tap targets                                                 */
/* ------------------------------------------------------------------ */

function checkTapTargets(page: PageNode, collected: Collected, issues: Diagnostic[]): void {
  const pageProps = page.style?.props;
  const targets: { node: PropBlockNode; label: string; rule: Prop[] | undefined }[] = [
    ...collected.buttons.map(({ node }) => ({ node, label: "BUTTON", rule: ruleProps(page, "BUTTON") })),
    ...collected.links.map(({ node }) => ({ node, label: "LINK", rule: ruleProps(page, "LINK") })),
  ];

  for (const { node, label, rule } of targets) {
    const classProps = classPropsFor(page, node.props);
    const layers = [node.props, classProps, rule, pageProps];
    const heightProp = effectiveProp(layers, "HEIGHT");
    const paddingProp = effectiveProp(layers, "PADDING");
    // Only warn when explicit props make the height computable;
    // the defaults (12px vertical padding, 48px min-height in
    // codegen/css.ts) already clear 44px.
    if (heightProp === undefined && paddingProp === undefined) continue;

    const size = parsePx(effectiveString(layers, "SIZE")) ?? 16;
    const border = parseBorderWidth(effectiveString(layers, "BORDER"));
    let base: number | null;
    let padding: { top: number; right: number; bottom: number; left: number } | null = null;
    if (heightProp !== undefined) {
      base = parsePx(typeof heightProp.value === "string" ? heightProp.value : undefined);
    } else {
      padding = parsePadding(paddingProp !== undefined && typeof paddingProp.value === "string" ? paddingProp.value : undefined);
      base = padding === null ? null : size * 1.2 + padding.top + padding.bottom + 2 * border;
    }
    if (base === null) continue;
    const minHeight = parsePx(effectiveString(layers, "MINHEIGHT"));
    const height = Math.max(base, minHeight ?? 0);
    if (height >= 44) continue;

    let fix: FixSuggestion | undefined;
    if (heightProp !== undefined) {
      fix = replacePropValueFix(heightProp, "44px", 'Increase HEIGHT to "44px"');
    } else if (paddingProp !== undefined && padding !== null) {
      const perSide = Math.max(0, Math.ceil((44 - size * 1.2 - 2 * border) / 2));
      const horizontal = padding.left === padding.right
        ? `${fmtPx(padding.right)}px`
        : `${fmtPx(padding.right)}px ${perSide}px ${fmtPx(padding.left)}px`;
      const newPadding = padding.left === padding.right
        ? `${perSide}px ${horizontal}`
        : `${perSide}px ${horizontal}`;
      fix = replacePropValueFix(paddingProp, newPadding, `Increase PADDING to "${newPadding}"`);
    }
    const diagnostic = warning(
      "KL3052",
      `${label} tap target is about ${fmtPx(height)}px tall, below the 44px minimum for comfortable tapping (WCAG 2.5.8): increase PADDING or set HEIGHT "44px"`,
      node.span,
    );
    if (fix !== undefined) diagnostic.fix = fix;
    issues.push(diagnostic);
  }
}

/* ------------------------------------------------------------------ */
/* KL3053: landmarks                                                   */
/* ------------------------------------------------------------------ */

function checkLandmarks(page: PageNode, collected: Collected, issues: Diagnostic[]): void {
  const body = page.body;
  if (body === null) return;

  if (collected.mains.length === 0) {
    issues.push(
      warning(
        "KL3053",
        "Page has no MAIN landmark: wrap the main content in MAIN so assistive technology can jump straight to it",
        body.span,
      ),
    );
  }
  for (const extra of collected.mains.slice(1)) {
    issues.push(
      warning(
        "KL3053",
        "Multiple MAIN landmarks: a page should have one MAIN; use SECTION or DIV for the others",
        extra.span,
      ),
    );
  }

  if (collected.navs.length > 1) {
    for (const nav of collected.navs) {
      const aria = propString(nav.props, "ARIA");
      if (aria === undefined || aria.trim() === "") {
        issues.push(
          warning(
            "KL3053",
            'Multiple NAV landmarks: give each NAV an ARIA label (e.g. ARIA "Primary", ARIA "Footer") so screen-reader users can tell them apart',
            nav.span,
          ),
        );
      }
    }
  }

  for (const tag of ["HEADER", "FOOTER"] as const) {
    const topLevel = body.children.filter(
      (n): n is ContainerNode => n.kind === "Container" && n.tag === tag,
    );
    for (const extra of topLevel.slice(1)) {
      issues.push(
        warning(
          "KL3053",
          `Multiple top-level ${tag} landmarks: a page should have one ${tag}; nest or rename the others (SECTION/DIV)`,
          extra.span,
        ),
      );
    }
  }
}

/* ------------------------------------------------------------------ */
/* KL3054: accessible names                                            */
/* ------------------------------------------------------------------ */

const NON_DESCRIPTIVE_LINK_TEXT: ReadonlySet<string> = new Set([
  "click here",
  "here",
  "link",
  "this link",
  "this",
  "click",
  "tap here",
]);

/** Human-readable text derived from a URL's last path segment. */
function textFromUrl(url: string | undefined): string | null {
  if (url === undefined) return null;
  const u = url.trim();
  if (u === "" || u === "#") return null;
  if (/^mailto:/i.test(u)) return "Email us";
  if (/^tel:/i.test(u)) return "Call us";
  const path = u.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const parts = path.split(/[/?#]/).filter(Boolean);
  const last = parts[parts.length - 1];
  if (last === undefined) return null;
  if (parts.length === 1 && last.includes(".")) return null; // bare host
  let segment = last.replace(/\.[a-z0-9]+$/i, "");
  try {
    segment = decodeURIComponent(segment);
  } catch {
    // Keep the raw segment.
  }
  const words = segment.replace(/[-_+]+/g, " ").trim();
  if (words === "" || NON_DESCRIPTIVE_LINK_TEXT.has(words.toLowerCase())) return null;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function checkNames(collected: Collected, issues: Diagnostic[]): void {
  const nodes: { node: PropBlockNode; label: "BUTTON" | "LINK" }[] = [
    ...collected.buttons.map(({ node }) => ({ node, label: "BUTTON" as const })),
    ...collected.links.map(({ node }) => ({ node, label: "LINK" as const })),
  ];

  for (const { node, label } of nodes) {
    const aria = propString(node.props, "ARIA");
    const hasAria = aria !== undefined && aria.trim() !== "";
    const textProp = findProp(node.props, "TEXT");
    const text = node.text ?? (textProp !== undefined && typeof textProp.value === "string" ? textProp.value : "");

    if (!hasAria && text.trim() === "") {
      const placeholder = label === "LINK" ? textFromUrl(propString(node.props, "URL")) ?? "Link" : "Button";
      let fix: FixSuggestion;
      if (node.text !== null) {
        const span = node.textSpan ?? node.span;
        fix = {
          description: `Add the label "${placeholder}" (replace it with the real ${label === "LINK" ? "destination" : "action"})`,
          edits: [
            {
              line: span.line,
              column: span.column,
              endLine: span.endLine,
              endColumn: span.endColumn,
              newText: `"${placeholder}"`,
            },
          ],
        };
      } else if (textProp !== undefined) {
        fix = replacePropValueFix(
          textProp,
          placeholder,
          `Set TEXT to "${placeholder}" (replace it with the real ${label === "LINK" ? "destination" : "action"})`,
        );
      } else {
        fix = insertPropFix(
          node.span,
          `TEXT "${placeholder}"`,
          `Add TEXT "${placeholder}" (replace it with the real ${label === "LINK" ? "destination" : "action"})`,
        );
      }
      const diagnostic = warning(
        "KL3054",
        `${label} has no accessible name: add TEXT "…"${label === "LINK" ? " naming its destination" : " naming its action"} (or an ARIA label) so screen readers can announce it`,
        node.span,
      );
      diagnostic.fix = fix;
      issues.push(diagnostic);
      continue;
    }

    if (label === "LINK" && !hasAria) {
      const normalized = text.trim().toLowerCase().replace(/[.!…]+$/, "");
      if (NON_DESCRIPTIVE_LINK_TEXT.has(normalized)) {
        const derived = textFromUrl(propString(node.props, "URL"));
        let fix: FixSuggestion | undefined;
        if (derived !== null) {
          if (node.text !== null && node.textSpan !== undefined) {
            fix = {
              description: `Change the link text to "${derived}"`,
              edits: [
                {
                  line: node.textSpan.line,
                  column: node.textSpan.column,
                  endLine: node.textSpan.endLine,
                  endColumn: node.textSpan.endColumn,
                  newText: `"${derived}"`,
                },
              ],
            };
          } else if (textProp !== undefined) {
            fix = replacePropValueFix(textProp, derived, `Change the link text to "${derived}"`);
          }
        }
        const diagnostic = warning(
          "KL3054",
          `Link text "${text.trim()}" does not describe its destination: use text that names the target page or action so the link makes sense out of context`,
          textProp?.span ?? node.span,
        );
        if (fix !== undefined) diagnostic.fix = fix;
        issues.push(diagnostic);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* KL3084: form labels                                                 */
/* ------------------------------------------------------------------ */

/**
 * An INPUT renders its NAME as the visible <label>, so a NAME
 * that is empty, blank, or symbol-only leaves the field without
 * an accessible label (the proof's form-labels check counts it
 * unlabelled too). A wholly missing NAME is KL3002 (required
 * prop) and is not duplicated here.
 */
function checkFormLabels(collected: Collected, issues: Diagnostic[]): void {
  const typeLabels: Record<string, string> = {
    EMAIL: "Email",
    TEL: "Phone",
    TEXTAREA: "Message",
    SELECT: "Choose an option",
    DATE: "Date",
    NUMBER: "Number",
    PASSWORD: "Password",
    URL: "Website",
  };
  for (const node of collected.inputs) {
    const nameProp = findProp(node.props, "NAME");
    if (nameProp === undefined) continue;
    const name = typeof nameProp.value === "string" ? nameProp.value : "";
    if (name.trim() !== "" && /[a-zA-Z0-9]/.test(name)) continue;
    const type = (propString(node.props, "TYPE") ?? "TEXT").trim().toUpperCase();
    const suggestion = typeLabels[type] ?? "Field";
    const diagnostic = warning(
      "KL3084",
      `INPUT NAME ${name.trim() === "" ? "is empty" : `"${name}" contains no letters or digits`}: NAME becomes the field's visible label, so this field has no accessible label. Give it a descriptive NAME such as "${suggestion}"`,
      nameProp.span,
    );
    diagnostic.fix = replacePropValueFix(
      nameProp,
      suggestion,
      `Set NAME to "${suggestion}" (replace it with the field's real label)`,
    );
    issues.push(diagnostic);
  }
}

/* ------------------------------------------------------------------ */
/* Entry points                                                        */
/* ------------------------------------------------------------------ */

/**
 * Run every accessibility check over a parsed program and return
 * the issues as Diagnostics (KL3014 errors, KL3050–KL3054 and
 * KL3084 warnings), in check order.
 */
export function a11yIssues(ast: ProgramNode): Diagnostic[] {
  const page = ast.page;
  if (page === null) return [];
  const pageBgProp = findProp(page.style?.props, "BACKGROUND");
  const pageBg = pageBgProp !== undefined && typeof pageBgProp.value === "string" ? pageBgProp.value : "#ffffff";
  const collected = collect(page, pageBg);

  const issues: Diagnostic[] = [];
  checkAlt(collected, issues);
  checkHeadings(collected, issues);
  checkContrast(page, collected, issues);
  checkTapTargets(page, collected, issues);
  checkLandmarks(page, collected, issues);
  checkNames(collected, issues);
  checkFormLabels(collected, issues);
  return issues;
}

/** Accessibility issues plus a summary (counts + checks run). */
export function a11yReport(ast: ProgramNode): A11yReport {
  const issues = a11yIssues(ast);
  return {
    issues,
    summary: {
      errors: issues.filter((i) => i.severity === "error").length,
      warnings: issues.filter((i) => i.severity === "warning").length,
      checks: [...CHECKS],
    },
  };
}
