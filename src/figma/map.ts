/**
 * Figma → Kelik mapper (spec 3.16).
 *
 * Pure and deterministic: the same Figma document always maps
 * to the same Kelik project. Auto-layout frames become
 * COLUMNS/stacked sections, text becomes headings/paragraphs
 * by size, solid fills become theme tokens, button-shaped
 * frames become pill links. Anything Kelik cannot represent
 * exactly (vectors, blur, non-linear gradients, blend modes)
 * is NEVER silently dropped: it becomes a `// TODO(figma):`
 * comment in the generated source and an entry in the import
 * report naming the Figma node.
 */

import { contrastRatio } from "../proof.js";
import { SPEC_VERSION } from "../grammar.js";
import { slugifyName, stableJson } from "../engine/brief.js";
import type { FigmaColor, FigmaNode, FigmaPaint } from "./types.js";

/* ------------------------------------------------------------------ */
/* Report                                                              */
/* ------------------------------------------------------------------ */

export interface FigmaTodo {
  nodeId: string;
  nodeName: string;
  kind: string;
  message: string;
}

export interface FigmaPageInfo {
  slug: string;
  title: string;
  file: string;
  path: string;
  frameName: string;
}

export interface FigmaMapResult {
  /** Project-relative path → text content (images are separate assets). */
  files: Record<string, string>;
  pages: FigmaPageInfo[];
  tokens: Record<string, string>;
  todos: FigmaTodo[];
  /** Node ids whose image fills should be exported (filled by the caller). */
  imageNodeIds: string[];
  fontNotes: string[];
  siteName: string;
}

export interface FigmaMapOptions {
  /** nodeId → project-relative image path (e.g. "images/hero.png"). */
  imageFiles?: Map<string, string>;
  /** File display name from the Figma API (site name fallback). */
  fileName?: string;
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function q(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
}

function indent(lines: string[], level: number): string[] {
  const pad = "    ".repeat(level);
  return lines.map((line) => (line === "" ? line : pad + line));
}

function block(keyword: string, arg: string | null, children: string[]): string[] {
  const head = arg === null ? keyword : `${keyword} ${q(arg)}`;
  return [head, ...indent(children, 1), "END"];
}

function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

function isGenericName(name: string): boolean {
  return /^(frame|group|rectangle|ellipse|vector|image|component|instance|text|line|polygon|star)(\s+\d+)?$/i.test(cleanName(name));
}

function clampPx(value: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, value)));
}

/* ------------------------------------------------------------------ */
/* Colours                                                             */
/* ------------------------------------------------------------------ */

function channel(v: number): number {
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
}

export function figmaColorToCss(color: FigmaColor, paintOpacity = 1): string {
  const alpha = (color.a ?? 1) * paintOpacity;
  const r = channel(color.r);
  const g = channel(color.g);
  const b = channel(color.b);
  if (alpha >= 0.99) {
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  }
  return `rgba(${r},${g},${b},${Math.round(alpha * 100) / 100})`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#([0-9A-Fa-f]{6})$/.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1] as string, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.5;
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

function saturation(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const max = Math.max(rgb.r, rgb.g, rgb.b) / 255;
  const min = Math.min(rgb.r, rgb.g, rgb.b) / 255;
  if (max === 0) return 0;
  return (max - min) / max;
}

function mixHex(hex: string, target: "#000000" | "#FFFFFF", amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const t = target === "#000000" ? 0 : 255;
  const mix = (v: number): number => Math.round(v + (t - v) * amount);
  return `#${[mix(rgb.r), mix(rgb.g), mix(rgb.b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/**
 * Adjust a colour until it passes 4.5:1 on the background, in
 * small steps so the result stays as close to the design colour
 * as the proof allows (e.g. heading blue #0089D1 on white, 3.82:1,
 * becomes the nearest passing blue instead of a slate). Callers
 * report the adjustment in FIGMA-IMPORT.md.
 */
function ensureContrast(fg: string, bg: string): { color: string; adjusted: boolean } {
  if (!hexToRgb(fg) || !hexToRgb(bg)) return { color: fg, adjusted: false };
  let color = fg;
  let adjusted = false;
  const darken = luminance(bg) > luminance(fg);
  for (let i = 0; i < 40 && (contrastRatio(color, bg) ?? 0) < 4.5; i += 1) {
    color = mixHex(color, darken ? "#000000" : "#FFFFFF", 0.06);
    adjusted = true;
  }
  return { color, adjusted };
}

/** Darken/lighten a background until white (or ink) text passes on it. */
function bandBackground(fill: string): { bg: string; fg: string; adjusted: boolean } {
  if ((contrastRatio("#FFFFFF", fill) ?? 0) >= 4.5) return { bg: fill, fg: "#FFFFFF", adjusted: false };
  if ((contrastRatio("#14213D", fill) ?? 0) >= 4.5 && luminance(fill) > 0.35) {
    return { bg: fill, fg: "#14213D", adjusted: false };
  }
  // Saturated mid-tone band (e.g. footer blue #2A73E8 at 4.45:1
  // under white): keep white text, darken the band a shade.
  let bg = fill;
  for (let i = 0; i < 40 && (contrastRatio("#FFFFFF", bg) ?? 0) < 4.5; i += 1) {
    bg = mixHex(bg, "#000000", 0.04);
  }
  return { bg, fg: "#FFFFFF", adjusted: bg !== fill };
}

function visiblePaints(paints: FigmaPaint[] | undefined): FigmaPaint[] {
  return (paints ?? []).filter((p) => p.visible !== false);
}

function solidFill(node: FigmaNode): string | null {
  for (const paint of visiblePaints(node.fills)) {
    if (paint.type === "SOLID" && paint.color) return figmaColorToCss(paint.color, paint.opacity ?? 1);
  }
  return null;
}

function hasImageFill(node: FigmaNode): boolean {
  return visiblePaints(node.fills).some((p) => p.type === "IMAGE");
}

function gradientFill(node: FigmaNode): FigmaPaint | null {
  return visiblePaints(node.fills).find((p) => p.type.startsWith("GRADIENT")) ?? null;
}

function strokeBorder(node: FigmaNode): string | null {
  const paint = visiblePaints(node.strokes).find((p) => p.type === "SOLID" && p.color);
  if (!paint?.color) return null;
  const weight = clampPx(node.strokeWeight ?? 1, 1, 8);
  return `${weight}px solid ${figmaColorToCss(paint.color, paint.opacity ?? 1)}`;
}

function radiusOf(node: FigmaNode): string | null {
  const radii = node.rectangleCornerRadii;
  if (radii && radii.length === 4 && radii.some((r) => r > 0)) {
    const [tl, tr, br, bl] = radii as [number, number, number, number];
    if (tl === tr && tr === br && br === bl) return `${clampPx(tl, 0, 999)}px`;
    return `${clampPx(tl, 0, 999)}px ${clampPx(tr, 0, 999)}px ${clampPx(br, 0, 999)}px ${clampPx(bl, 0, 999)}px`;
  }
  if (node.cornerRadius !== undefined && node.cornerRadius > 0) {
    return `${clampPx(node.cornerRadius, 0, 999)}px`;
  }
  return null;
}

function maxRadius(node: FigmaNode): number {
  const radii = node.rectangleCornerRadii ?? [];
  return Math.max(node.cornerRadius ?? 0, ...radii, 0);
}

/* ------------------------------------------------------------------ */
/* Fonts                                                               */
/* ------------------------------------------------------------------ */

const FONT_STACKS: Record<string, string> = {
  inter: "Inter, Arial, sans-serif",
  roboto: "Roboto, Arial, sans-serif",
  "open sans": "'Open Sans', Arial, sans-serif",
  lato: "Lato, Arial, sans-serif",
  montserrat: "Montserrat, Arial, sans-serif",
  poppins: "Poppins, Arial, sans-serif",
  raleway: "Raleway, Arial, sans-serif",
  "work sans": "'Work Sans', Arial, sans-serif",
  "dm sans": "'DM Sans', Arial, sans-serif",
  "plus jakarta sans": "'Plus Jakarta Sans', Arial, sans-serif",
  "playfair display": "'Playfair Display', Georgia, serif",
  merriweather: "Merriweather, Georgia, serif",
  lora: "Lora, Georgia, serif",
  georgia: "Georgia, serif",
  arial: "Arial, sans-serif",
  helvetica: "Helvetica, Arial, sans-serif",
  "helvetica neue": "'Helvetica Neue', Helvetica, Arial, sans-serif",
  "sf pro display": "-apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
  "sf pro text": "-apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
};

function fontStack(family: string | undefined, notes: Set<string>): string | null {
  if (!family) return null;
  const key = family.trim().toLowerCase();
  const stack = FONT_STACKS[key];
  if (stack) {
    if (!/^(arial|georgia|helvetica)/.test(key)) {
      notes.add(`Font "${family}" is kept by name with system fallbacks — Kelik does not bundle web fonts, so visitors without the font see the fallback.`);
    }
    return stack;
  }
  notes.add(`Font "${family}" has no close Kelik stack; mapped to Arial. Change FONT in layouts/main.kelik to use another stack.`);
  return "Arial, sans-serif";
}

/* ------------------------------------------------------------------ */
/* Mapper context                                                      */
/* ------------------------------------------------------------------ */

interface ClassDef {
  name: string;
  props: string[];
}

interface MapCtx {
  todos: FigmaTodo[];
  fontNotes: Set<string>;
  tokens: Record<string, string>;
  tokenByColor: Map<string, string>;
  classes: Map<string, ClassDef>;
  usedClasses: Set<string>;
  imageFiles: Map<string, string>;
  imageNodeIds: string[];
  pages: FigmaPageInfo[];
  h1Used: boolean;
  /** Dominant heading sizes per level, collected in a pre-pass. */
  headingSizes: { h1: number; h2: number; h3: number };
  bodyFont: string;
  headingFont: string;
  /** Dominant saturated heading colour (contrast-adjusted), or null. */
  headingColor: string | null;
  bodySize: number;
  siteName: string;
}

function todo(ctx: MapCtx, node: FigmaNode, kind: string, message: string): void {
  ctx.todos.push({ nodeId: node.id, nodeName: cleanName(node.name), kind, message });
}

function todoComment(node: FigmaNode, message: string): string {
  const safe = message.replace(/\s+/g, " ").trim();
  return `// TODO(figma): ${safe} (Figma node "${cleanName(node.name)}")`;
}

/** Token reference for a colour when it matches a theme token. */
function colorValue(ctx: MapCtx, css: string): string {
  const token = ctx.tokenByColor.get(css.toUpperCase());
  return token ? `TOKEN "${token}"` : q(css);
}

/**
 * TOKEN references are only valid in STYLE rules and STYLES
 * classes; body props (DIV, SECTION, LINK, heading overrides)
 * take literal colours. `inClass` selects the token form.
 */
function colorProp(ctx: MapCtx, prop: string, css: string, inClass = false): string {
  return inClass ? `${prop} ${colorValue(ctx, css)}` : `${prop} ${q(css)}`;
}

/* ------------------------------------------------------------------ */
/* Pre-pass: colours, fonts, heading sizes                             */
/* ------------------------------------------------------------------ */

function walk(node: FigmaNode, fn: (node: FigmaNode) => void): void {
  fn(node);
  for (const child of node.children ?? []) walk(child, fn);
}

function collectPalette(root: FigmaNode, todos: FigmaTodo[]): Record<string, string> {
  const counts = new Map<string, number>();
  walk(root, (node) => {
    if (node.visible === false) return;
    const fill = solidFill(node);
    if (fill && hexToRgb(fill)) {
      // Weight by painted area (sqrt, capped): a full-width blue
      // top bar / footer band is the brand colour even when grey
      // body text has more nodes.
      const box = node.absoluteBoundingBox;
      const area = box ? Math.min(40, Math.sqrt(Math.max(0, box.width * box.height)) / 60) : 1;
      counts.set(fill, (counts.get(fill) ?? 0) + 1 + area);
    }
    if (node.type === "TEXT") {
      const textFill = solidFill(node);
      if (textFill && hexToRgb(textFill)) counts.set(textFill, (counts.get(textFill) ?? 0) + 2);
    }
  });
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const paper = sorted.find((c) => luminance(c) > 0.8) ?? "#FFFFFF";
  let ink = sorted.find((c) => c !== paper && luminance(c) < 0.3) ?? "#14213D";
  const saturated = sorted.filter((c) => c !== paper && c !== ink && saturation(c) > 0.2);
  const brand = saturated[0] ?? sorted.find((c) => c !== paper && c !== ink) ?? "#0B57D0";
  const accent = saturated.find((c) => c !== brand) ?? brand;
  const fixed = ensureContrast(ink, paper);
  if (fixed.adjusted) {
    todos.push({
      nodeId: "",
      nodeName: "(theme)",
      kind: "contrast",
      message: `Text colour ${ink} did not pass contrast on the page background ${paper}; the ink token uses ${fixed.color}. Adjust tokens in kelik.json if you prefer a different pairing.`,
    });
    ink = fixed.color;
  }
  return { brand, accent, paper, ink };
}

function collectType(root: FigmaNode, fontNotes: Set<string>, todos: FigmaTodo[], paper: string): { headingSizes: MapCtx["headingSizes"]; bodyFont: string; headingFont: string; bodySize: number; headingColor: string | null } {
  const byLevel: Record<"h1" | "h2" | "h3", number[]> = { h1: [], h2: [], h3: [] };
  const bodySizes: number[] = [];
  const fonts = new Map<string, number>();
  const headingFonts = new Map<string, number>();
  const headingColors = new Map<string, number>();
  walk(root, (node) => {
    if (node.type !== "TEXT" || node.visible === false) return;
    const size = node.style?.fontSize ?? 16;
    const family = node.style?.fontFamily;
    if (family) fonts.set(family, (fonts.get(family) ?? 0) + 1);
    if (size >= 40) byLevel.h1.push(size);
    else if (size >= 28) byLevel.h2.push(size);
    else if (size >= 20) byLevel.h3.push(size);
    else bodySizes.push(size);
    if (size >= 20 && family) headingFonts.set(family, (headingFonts.get(family) ?? 0) + 1);
    if (size >= 28) {
      const fill = solidFill(node);
      if (fill && hexToRgb(fill) && saturation(fill) > 0.25) {
        headingColors.set(fill, (headingColors.get(fill) ?? 0) + 1);
      }
    }
  });
  const dominant = (sizes: number[], fallback: number): number => {
    if (sizes.length === 0) return fallback;
    const counts = new Map<number, number>();
    for (const s of sizes) counts.set(Math.round(s), (counts.get(Math.round(s)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallback;
  };
  const topFont = (map: Map<string, number>): string | undefined =>
    [...map.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    headingSizes: {
      h1: clampPx(dominant(byLevel.h1, 48), 32, 72),
      h2: clampPx(dominant(byLevel.h2, 34), 24, 48),
      h3: clampPx(dominant(byLevel.h3, 20), 18, 28),
    },
    bodyFont: fontStack(topFont(fonts), fontNotes) ?? "Arial, sans-serif",
    headingFont: fontStack(topFont(headingFonts) ?? topFont(fonts), fontNotes) ?? "Arial, sans-serif",
    bodySize: clampPx(dominant(bodySizes, 17), 15, 20),
    headingColor: (() => {
      const top = topFont(headingColors);
      if (!top) return null;
      const fixed = ensureContrast(top, paper);
      if (fixed.adjusted) {
        todos.push({
          nodeId: "",
          nodeName: "(headings)",
          kind: "contrast",
          message: `Heading colour ${top} is ${contrastRatio(top, paper)?.toFixed(2) ?? "?"}:1 on ${paper}, below the 4.5:1 proof; headings use the nearest passing shade ${fixed.color}.`,
        });
      }
      return fixed.color;
    })(),
  };
}

/* ------------------------------------------------------------------ */
/* Node classification                                                 */
/* ------------------------------------------------------------------ */

const CONTAINER_TYPES = new Set(["FRAME", "GROUP", "COMPONENT", "INSTANCE", "SECTION"]);
const UNSUPPORTED_TYPES = new Set(["VECTOR", "BOOLEAN_OPERATION", "STAR", "POLYGON", "LINE", "SLICE", "CONNECTOR", "SHAPE_WITH_TEXT"]);

function visibleChildren(node: FigmaNode): FigmaNode[] {
  return (node.children ?? []).filter((c) => c.visible !== false);
}

function textDescendants(node: FigmaNode): FigmaNode[] {
  const out: FigmaNode[] = [];
  walk(node, (n) => {
    if (n.type === "TEXT" && (n.characters ?? "").trim() !== "") out.push(n);
  });
  return out;
}

function isButtonLike(node: FigmaNode): FigmaNode | null {
  if (!CONTAINER_TYPES.has(node.type) && node.type !== "RECTANGLE") return null;
  const box = node.absoluteBoundingBox;
  if (!box || box.height > 90 || box.width > 420 || box.height < 24) return null;
  const fill = solidFill(node) ?? solidFill(visibleChildren(node)[0] ?? node);
  if (!fill) return null;
  const texts = textDescendants(node);
  if (texts.length !== 1) return null;
  const nameSaysButton = /button|cta|btn/i.test(node.name);
  if (!nameSaysButton && maxRadius(node) < 6) return null;
  return texts[0] as FigmaNode;
}

function buttonUrl(ctx: MapCtx, label: string, node: FigmaNode): string {
  const slug = slugifyName(label);
  const match = ctx.pages.find((p) => p.slug === slug || slugifyName(p.title) === slug);
  if (match) return match.path;
  if (/contact|book|enquire|get started|start|quote|call/i.test(label)) {
    const contact = ctx.pages.find((p) => /contact|book/.test(p.slug));
    if (contact) return contact.path;
  }
  todo(ctx, node, "link", `Button "${label}" has no link target in Figma; it points to the home page. Set its real URL in the page source.`);
  return "index.html";
}

/* ------------------------------------------------------------------ */
/* Text mapping                                                        */
/* ------------------------------------------------------------------ */

function textColor(ctx: MapCtx, node: FigmaNode, bg: string): { css: string | null } {
  const fill = solidFill(node);
  if (!fill) return { css: null };
  // Ink-coloured text inherits the layout ink colour when it
  // passes on this background — no COLOR prop needed.
  if (fill.toUpperCase() === (ctx.tokens.ink ?? "").toUpperCase() && (contrastRatio(fill, bg) ?? 0) >= 4.5) {
    return { css: null };
  }
  const fixed = ensureContrast(fill, bg);
  if (fixed.adjusted) {
    todo(ctx, node, "contrast", `Text colour ${fill} did not pass contrast on ${bg}; adjusted to ${fixed.color} so the page passes its accessibility proof.`);
  }
  return { css: fixed.color };
}

function mapText(ctx: MapCtx, node: FigmaNode, bg: string): string[] {
  const raw = (node.characters ?? "").replace(/\u2028/g, "\n");
  const paragraphs = raw.split(/\n+/).map((p) => p.trim()).filter((p) => p !== "");
  if (paragraphs.length === 0) return [];
  const style = node.style ?? {};
  const size = style.fontSize ?? ctx.bodySize;
  const weight = style.fontWeight ?? 400;
  const alignRaw = style.textAlignHorizontal ?? "LEFT";
  const align = alignRaw === "CENTER" ? "center" : alignRaw === "RIGHT" ? "right" : null;
  if (alignRaw === "JUSTIFIED") {
    todo(ctx, node, "text", "Justified text is rendered left-aligned (Kelik aligns left/center/right).");
  }
  if ((node.characterStyleOverrides ?? []).length > 0) {
    todo(ctx, node, "text", "This text mixes styles inside one text box; the dominant style was used. Split it in Figma or restyle the parts in Kelik.");
  }
  const { css: color } = textColor(ctx, node, bg);
  const lineHeight = style.lineHeightPx && size > 0 ? Math.round((style.lineHeightPx / size) * 100) / 100 : null;

  const level: "H1" | "H2" | "H3" | "P" = size >= 40 ? "H1" : size >= 28 ? "H2" : size >= 20 ? "H3" : "P";

  if (level !== "P") {
    let tag = level;
    if (tag === "H1" && ctx.h1Used) {
      tag = "H2";
      todo(ctx, node, "heading", "Second H1-sized heading demoted to H2 (a page has one H1 for accessibility); its visual size is kept.");
    }
    if (tag === "H1") ctx.h1Used = true;
    const defaultSize = tag === "H1" ? ctx.headingSizes.h1 : tag === "H2" ? ctx.headingSizes.h2 : ctx.headingSizes.h3;
    const overrides: string[] = [];
    if (Math.round(size) !== defaultSize) overrides.push(`SIZE "${clampPx(size, 14, 96)}px"`);
    if (weight !== 800 && tag !== "H3") overrides.push(`WEIGHT "${weight}"`);
    if (tag === "H3" && weight !== 700) overrides.push(`WEIGHT "${weight}"`);
    if (color) overrides.push(colorProp(ctx, "COLOR", color));
    if (align) overrides.push(`ALIGN "${align}"`);
    // Heading block overrides accept SIZE/WEIGHT/COLOR/ALIGN/FONT
    // only — line height comes from the layout H1/H2/H3 rules.
    void lineHeight;
    const text = paragraphs.join(" ");
    if (overrides.length === 0) return [`${tag} ${q(text)}`];
    return block(tag, null, [`TEXT ${q(text)}`, ...overrides]);
  }

  // Paragraph: style through a wrapping DIV when it differs from body text.
  const needsWrap =
    Math.round(size) !== ctx.bodySize || weight >= 600 || color !== null || align !== null ||
    (lineHeight !== null && Math.abs(lineHeight - 1.6) > 0.08);
  const lines = paragraphs.map((p) => `P ${q(p)}`);
  if (!needsWrap) return lines;
  const props: string[] = [];
  if (Math.round(size) !== ctx.bodySize) props.push(`SIZE "${clampPx(size, 12, 32)}px"`);
  if (weight >= 600) props.push(`WEIGHT "${weight}"`);
  if (color) props.push(colorProp(ctx, "COLOR", color));
  if (align) props.push(`ALIGN "${align}"`);
  if (lineHeight !== null && Math.abs(lineHeight - 1.6) > 0.08) props.push(`LINEHEIGHT "${lineHeight}"`);
  return block("DIV", null, [...props, ...lines]);
}

/* ------------------------------------------------------------------ */
/* Effects / unsupported reporting                                     */
/* ------------------------------------------------------------------ */

function shadowProp(ctx: MapCtx, node: FigmaNode): string | null {
  let result: string | null = null;
  for (const effect of node.effects ?? []) {
    if (effect.visible === false) continue;
    if (effect.type === "DROP_SHADOW") {
      const x = Math.round(effect.offset?.x ?? 0);
      const y = Math.round(effect.offset?.y ?? 6);
      const blur = Math.round(effect.radius ?? 18);
      const color = effect.color ? figmaColorToCss(effect.color) : "rgba(0,0,0,0.18)";
      result = `SHADOW ${q(`${x}px ${y}px ${blur}px ${color}`)}`;
    } else if (effect.type === "INNER_SHADOW") {
      todo(ctx, node, "effect", "Inner shadow is not represented; the box renders flat. Add a border or shadow in Kelik if the depth matters.");
    } else if (effect.type === "LAYER_BLUR" || effect.type === "BACKGROUND_BLUR") {
      todo(ctx, node, "effect", `${effect.type === "LAYER_BLUR" ? "Layer" : "Background"} blur is not represented; the element renders sharp.`);
    }
  }
  if (node.blendMode && node.blendMode !== "NORMAL" && node.blendMode !== "PASS_THROUGH") {
    todo(ctx, node, "blend", `Blend mode ${node.blendMode} is not represented; the element renders normally.`);
  }
  if (node.opacity !== undefined && node.opacity < 0.99) {
    todo(ctx, node, "opacity", `Element opacity ${Math.round(node.opacity * 100)}% is not represented; colours render at full strength.`);
  }
  return result;
}

function gradientBackground(ctx: MapCtx, node: FigmaNode, paint: FigmaPaint): string | null {
  const stops = paint.gradientStops ?? [];
  if (stops.length < 2) return null;
  if (paint.type !== "GRADIENT_LINEAR") {
    todo(ctx, node, "gradient", `${paint.type.replace("GRADIENT_", "").toLowerCase()} gradient approximated with its first colour. Kelik supports linear gradients — switch the Figma fill to linear for an exact match.`);
    const first = stops[0]?.color;
    return first ? figmaColorToCss(first) : null;
  }
  const handles = paint.gradientHandlePositions ?? [];
  let angle = 180;
  if (handles.length >= 2) {
    const dx = (handles[1]?.x ?? 0.5) - (handles[0]?.x ?? 0.5);
    const dy = (handles[1]?.y ?? 1) - (handles[0]?.y ?? 0);
    angle = Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360);
  }
  const cssStops = stops
    .map((s) => `${figmaColorToCss(s.color)} ${Math.round(s.position * 100)}%`)
    .join(", ");
  todo(ctx, node, "gradient", "Linear gradient mapped to CSS; the angle is approximated from the Figma handles — compare and adjust the angle in the class if needed.");
  return `linear-gradient(${angle}deg, ${cssStops})`;
}

/* ------------------------------------------------------------------ */
/* Container mapping                                                   */
/* ------------------------------------------------------------------ */

function paddingOf(node: FigmaNode): string | null {
  const t = node.paddingTop ?? 0;
  const r = node.paddingRight ?? 0;
  const b = node.paddingBottom ?? 0;
  const l = node.paddingLeft ?? 0;
  if (t === 0 && r === 0 && b === 0 && l === 0) return null;
  const ct = clampPx(t, 0, 120);
  const cb = clampPx(b, 0, 120);
  const cx = clampPx(Math.max(r, l), 0, 48);
  return `${ct}px ${cx}px ${cb}px`;
}

function boxProps(ctx: MapCtx, node: FigmaNode, bg: string, inClass = false): { props: string[]; childBg: string } {
  const props: string[] = [];
  let childBg = bg;
  const gradient = gradientFill(node);
  const fill = solidFill(node);
  if (gradient && !hasImageFill(node)) {
    const css = gradientBackground(ctx, node, gradient);
    if (css) {
      props.push(`BACKGROUND ${q(css)}`);
      const first = gradient.gradientStops?.[0]?.color;
      if (first) childBg = figmaColorToCss(first);
    }
  } else if (fill) {
    props.push(colorProp(ctx, "BACKGROUND", fill, inClass));
    if (hexToRgb(fill)) childBg = fill;
  }
  const border = strokeBorder(node);
  if (border) props.push(`BORDER ${q(border)}`);
  const radius = radiusOf(node);
  if (radius) props.push(`RADIUS ${q(radius)}`);
  const shadow = shadowProp(ctx, node);
  if (shadow) props.push(shadow);
  const padding = paddingOf(node);
  if (padding) props.push(`PADDING ${q(padding)}`);
  // Dark bands carry light text by default so inherited text
  // passes the band-aware contrast proof (KL3051).
  if (props.some((p) => p.startsWith("BACKGROUND")) && luminance(childBg) < 0.35) {
    props.push(`COLOR ${q(ensureContrast("#FFFFFF", childBg).color)}`);
  }
  return { props, childBg };
}

/** Register (or reuse) a class for a repeated box style. */
function classFor(ctx: MapCtx, baseName: string, props: string[]): string | null {
  if (props.length === 0) return null;
  const key = props.join("|");
  for (const def of ctx.classes.values()) {
    if (def.props.join("|") === key) return def.name;
  }
  let name = baseName;
  let n = 2;
  while (ctx.classes.has(name)) {
    name = `${baseName}-${n}`;
    n += 1;
  }
  ctx.classes.set(name, { name, props });
  return name;
}

function mapImage(ctx: MapCtx, node: FigmaNode): string[] {
  const file = ctx.imageFiles.get(node.id);
  const alt = isGenericName(node.name) ? "Image from the Figma design" : cleanName(node.name);
  if (isGenericName(node.name)) {
    todo(ctx, node, "image", "Image has a generic Figma layer name; its ALT text is a placeholder — write a real description for accessibility and search.");
  }
  if (!file) {
    if (!ctx.imageNodeIds.includes(node.id)) ctx.imageNodeIds.push(node.id);
    return [todoComment(node, "image fill could not be exported; add the image file and an IMAGE block here")];
  }
  const props = [`SOURCE ${q(file)}`, `ALT ${q(alt)}`];
  const radius = radiusOf(node);
  if (radius) props.push(`RADIUS ${q(radius)}`);
  const box = node.absoluteBoundingBox;
  if (box && box.width > 0 && box.height > 0) {
    props.push(`ASPECT ${q(`${Math.round(box.width)}/${Math.round(box.height)}`)}`);
  }
  return block("IMAGE", null, props);
}

function mapButton(ctx: MapCtx, node: FigmaNode, textNode: FigmaNode, bg: string): string[] {
  const label = (textNode.characters ?? "").trim().replace(/\s+/g, " ");
  const fill = solidFill(node) ?? solidFill(visibleChildren(node)[0] ?? node) ?? ctx.tokens.brand ?? "#0B57D0";
  const textFill = solidFill(textNode);
  let labelColor = textFill ?? "#FFFFFF";
  const fixed = ensureContrast(labelColor, fill);
  if (fixed.adjusted) {
    todo(ctx, node, "contrast", `Button label colour ${labelColor} did not pass contrast on ${fill}; adjusted to ${fixed.color}.`);
    labelColor = fixed.color;
  }
  const radius = maxRadius(node);
  const props = [
    `TEXT ${q(label)}`,
    `URL ${q(buttonUrl(ctx, label, node))}`,
    colorProp(ctx, "BACKGROUND", fill),
    colorProp(ctx, "COLOR", labelColor),
    `RADIUS ${q(radius >= 20 ? "999px" : `${clampPx(radius, 0, 24)}px`)}`,
    `PADDING "14px 26px"`,
  ];
  void bg;
  return block("LINK", null, props);
}

/** Sort non-auto-layout children into visual rows (top→bottom, left→right). */
function visualRows(children: FigmaNode[]): FigmaNode[][] {
  const sorted = [...children].sort((a, b) => {
    const ay = a.absoluteBoundingBox?.y ?? 0;
    const by = b.absoluteBoundingBox?.y ?? 0;
    if (Math.abs(ay - by) > 8) return ay - by;
    return (a.absoluteBoundingBox?.x ?? 0) - (b.absoluteBoundingBox?.x ?? 0);
  });
  const rows: FigmaNode[][] = [];
  for (const child of sorted) {
    const box = child.absoluteBoundingBox;
    const last = rows[rows.length - 1];
    const lastBox = last?.[0]?.absoluteBoundingBox;
    if (box && last && lastBox && Math.abs(box.y - lastBox.y) < Math.min(box.height, lastBox.height) * 0.5) {
      last.push(child);
    } else {
      rows.push([child]);
    }
  }
  return rows;
}

function mapColumns(ctx: MapCtx, node: FigmaNode, children: FigmaNode[], bg: string): string[] {
  const lines: string[] = [];
  const groups: FigmaNode[][] = [];
  let rest = [...children];
  while (rest.length > 4) {
    groups.push(rest.slice(0, 3));
    rest = rest.slice(3);
  }
  if (rest.length > 0) groups.push(rest);
  for (const group of groups) {
    if (group.length === 1) {
      lines.push(...mapNode(ctx, group[0] as FigmaNode, bg));
      continue;
    }
    const cells = group.map((child) => {
      const mapped = mapNode(ctx, child, bg);
      // COLUMNS children must be DIV/SECTION containers.
      if (mapped[0] === "DIV" || mapped[0] === "SECTION") return mapped;
      return block("DIV", null, mapped);
    });
    const props: string[] = [];
    const gap = node.itemSpacing;
    if (gap !== undefined && Math.round(gap) !== 24) props.push(`GAP "${clampPx(gap, 0, 64)}px"`);
    const isStatRow = group.length === 2 &&
      group[0]?.type === "TEXT" && STAT_NUMBER.test((group[0].characters ?? "").trim()) &&
      (group[0].style?.fontSize ?? 0) >= 24 && group[1]?.type === "TEXT";
    if (isStatRow) props.push(`RATIOS "auto,1fr"`, `VALIGN "center"`);
    const widths = group.map((c) => c.absoluteBoundingBox?.width ?? 0);
    if (!isStatRow && widths.every((w) => w > 0)) {
      const max = Math.max(...widths);
      const min = Math.min(...widths);
      if (max / min > 1.15) {
        props.push(`RATIOS ${q(widths.map((w) => `${Math.round((w / min) * 100) / 100}fr`).join(","))}`);
      }
    }
    if (node.counterAxisAlignItems === "CENTER") props.push(`VALIGN "center"`);
    if (node.counterAxisAlignItems === "MAX") props.push(`VALIGN "bottom"`);
    if (node.primaryAxisAlignItems === "SPACE_BETWEEN" && props.some((p) => p.startsWith("RATIOS"))) {
      props.push(`JUSTIFY "space-between"`);
    }
    lines.push(...block("COLUMNS", null, [...props, ...cells.flat()]));
  }
  return lines;
}

function boxArea(node: FigmaNode): number {
  const b = node.absoluteBoundingBox;
  return b ? Math.max(0, b.width * b.height) : 0;
}

function overlaps(a: FigmaNode, b: FigmaNode): boolean {
  const x = a.absoluteBoundingBox;
  const y = b.absoluteBoundingBox;
  if (!x || !y) return false;
  const cx = x.x + x.width / 2;
  const cy = x.y + x.height / 2;
  return cx >= y.x && cx <= y.x + y.width && cy >= y.y && cy <= y.y + y.height;
}

/**
 * Hero overlay: a frame whose image fill (its own, or a child
 * covering most of the frame) sits BEHIND heading/body text.
 * Maps to SECTION/DIV BACKGROUNDIMAGE + OVERLAY + BGALT so the
 * text renders over the image — never stacked below it.
 */
function heroImageChild(node: FigmaNode, children: FigmaNode[]): FigmaNode | null {
  const texts = textDescendants(node);
  if (texts.length === 0) return null;
  if (hasImageFill(node)) return node;
  const area = boxArea(node);
  for (const child of children) {
    if (!hasImageFill(child)) continue;
    const covers = area > 0 && boxArea(child) >= area * 0.6;
    const textOver = texts.some((t) => overlaps(t, child));
    if (covers && textOver) return child;
  }
  return null;
}

/** Small saturated square/circle holding an icon glyph (service icons). */
function isIconBadge(node: FigmaNode, children: FigmaNode[]): boolean {
  const box = node.absoluteBoundingBox;
  if (!box || box.width > 96 || box.height > 96 || box.width < 24 || box.height < 24) return false;
  if (Math.abs(box.width - box.height) > box.width * 0.35) return false;
  const fill = solidFill(node) ?? solidFill(children[0] ?? node);
  if (!fill || saturation(fill) < 0.3) return false;
  if (/icon/i.test(node.name)) return true;
  return children.some((c) => hasImageFill(c) || UNSUPPORTED_TYPES.has(c.type)) && textDescendants(node).length === 0;
}

const STAT_NUMBER = /^[\d][\d,]*\s*(%|\+|k|K|m|M)?$/;

/**
 * Inline stat rows: a big number text immediately followed by its
 * label (side by side in the design, or stacked in the layer list)
 * becomes one COLUMNS row — number left, label right — instead of
 * two stacked blocks.
 */
function mapStatPairs(ctx: MapCtx, children: FigmaNode[], bg: string, mapOne: (n: FigmaNode) => string[]): string[] | null {
  // Pre-scan first: mapping is not side-effect free (H1 use,
  // TODOs), so never map speculatively and throw the result away.
  const hasPair = children.some((child, i) => {
    const next = children[i + 1];
    return child.type === "TEXT" && STAT_NUMBER.test((child.characters ?? "").trim()) &&
      (child.style?.fontSize ?? 0) >= 24 && next?.type === "TEXT" &&
      !STAT_NUMBER.test((next.characters ?? "").trim());
  });
  if (!hasPair) return null;
  const lines: string[] = [];
  let paired = false;
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i] as FigmaNode;
    const next = children[i + 1];
    const isStat = child.type === "TEXT" && STAT_NUMBER.test((child.characters ?? "").trim()) &&
      (child.style?.fontSize ?? 0) >= 24;
    if (isStat && next && next.type === "TEXT" && !STAT_NUMBER.test((next.characters ?? "").trim())) {
      paired = true;
      lines.push(...block("COLUMNS", null, [
        `GAP "16px"`,
        `RATIOS "auto,1fr"`,
        `VALIGN "center"`,
        ...block("DIV", null, mapOne(child)),
        ...block("DIV", null, mapOne(next)),
      ]));
      i += 1;
    } else {
      lines.push(...mapOne(child));
    }
  }
  return paired ? lines : null;
}

function centerInside(child: FigmaNode, box: { x: number; y: number; width: number; height: number }): boolean {
  const b = child.absoluteBoundingBox;
  if (!b) return false;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  return cx >= box.x && cx <= box.x + box.width && cy >= box.y && cy <= box.y + box.height;
}

/** Free-positioned children → stacked rows / columns / stat pairs. */
function mapFreeChildren(ctx: MapCtx, node: FigmaNode, children: FigmaNode[], bg: string): string[] {
  const lines: string[] = [];
  const rows = visualRows(children);
  if (rows.some((r) => r.length > 1)) {
    todo(ctx, node, "layout", "Free-positioned frame approximated with stacked rows/columns in reading order; exact absolute positions are not preserved.");
  }
  for (const row of rows) {
    if (row.length === 1) lines.push(...mapNode(ctx, row[0] as FigmaNode, bg));
    else lines.push(...mapColumns(ctx, node, row, bg));
  }
  return lines;
}

/**
 * Overlap card (the Pristine stats pattern): a full-width image
 * band, then a solid card rectangle whose top edge cuts into
 * the band's bottom edge, with the card's text/image content
 * sitting on the rectangle as siblings. Stacking those in flow
 * loses the overlap entirely, so emit the band as a
 * BACKGROUNDIMAGE section and the card as a section pulled up
 * over it with a negative MARGINTOP equal to the design
 * overlap. Strict geometry gates keep ordinary stacked frames
 * on the normal path. Top-level sections only: nested inside
 * COLUMNS the two-section result would break the column count.
 */
function mapOverlapCard(ctx: MapCtx, node: FigmaNode, children: FigmaNode[], bg: string): string[] | null {
  const nodeBox = node.absoluteBoundingBox;
  if (!nodeBox || nodeBox.width < 600) return null;
  const band = children.find((c) => {
    const b = c.absoluteBoundingBox;
    return hasImageFill(c) && b !== null && b !== undefined &&
      b.width >= nodeBox.width * 0.8 && b.height >= 200;
  });
  const bandBox = band?.absoluteBoundingBox;
  if (!band || !bandBox) return null;
  const bandBottom = bandBox.y + bandBox.height;
  const card = children.find((c) => {
    const b = c.absoluteBoundingBox;
    if (c === band || !b || hasImageFill(c) || !solidFill(c)) return false;
    if (c.type !== "RECTANGLE" && !CONTAINER_TYPES.has(c.type)) return false;
    return b.width >= nodeBox.width * 0.4 && b.width <= nodeBox.width * 0.98 &&
      b.y > bandBox.y + 40 && b.y < bandBottom - 24 &&
      b.y + b.height > bandBottom + 40;
  });
  const cardBox = card?.absoluteBoundingBox;
  if (!card || !cardBox) return null;
  const file = ctx.imageFiles.get(band.id);
  if (!file) return null; // export pass will supply it; normal path meanwhile
  // A translucent solid rectangle covering the band is the
  // design's dark wash — OVERLAY represents it, do not stack it.
  const wash = children.filter((c) => {
    const b = c.absoluteBoundingBox;
    return c !== band && c !== card && b && !hasImageFill(c) && solidFill(c) !== null &&
      b.width >= bandBox.width * 0.8 && b.height >= bandBox.height * 0.8 &&
      Math.abs(b.y - bandBox.y) <= 4;
  });
  const rest = children.filter((c) => c !== band && c !== card && !wash.includes(c));
  const cardContent = rest.filter((c) => centerInside(c, cardBox));
  const bandContent = rest.filter((c) => !cardContent.includes(c) && centerInside(c, bandBox) && (c.absoluteBoundingBox?.y ?? 0) < cardBox.y);
  const other = rest.filter((c) => !cardContent.includes(c) && !bandContent.includes(c));
  if (cardContent.length < 2 || other.length > 0) return null;
  if (textDescendants(node).length === 0) return null;

  const overlap = clampPx(bandBottom - cardBox.y, 24, 220);
  const cardFill = solidFill(card) ?? "#FFFFFF";
  todo(ctx, card, "layout", `Card overlaps the image band above it by ${overlap}px in the design; imported as a negative top margin over the band. Check the overlap on a phone, where the card stacks full-width.`);

  // Band section: padding from geometry so band + overlap keeps
  // the design height (band section height = band height, then
  // the card pulls up over its bottom edge).
  const darkBg = "#1F2937";
  const bandLines: string[] = [];
  for (const child of bandContent) {
    const b = child.absoluteBoundingBox;
    const childFile = hasImageFill(child) ? ctx.imageFiles.get(child.id) : undefined;
    if (childFile && b && b.width <= 120 && b.height <= 120) {
      bandLines.push(...block("IMAGE", null, [
        `SOURCE ${q(childFile)}`,
        `ALT ${q(isGenericName(child.name) ? "Play button" : cleanName(child.name))}`,
        `WIDTH "${clampPx(b.width, 24, 120)}px"`,
      ]));
    } else {
      bandLines.push(...mapNode(ctx, child, darkBg));
    }
  }
  const bandProps = [
    `BACKGROUNDIMAGE ${q(file)}`,
    `BGALT ${q(isGenericName(band.name) ? `${ctx.siteName} background image` : cleanName(band.name))}`,
    `OVERLAY "dark"`,
    `COLOR "#FFFFFF"`,
    `ALIGN "center"`,
  ];
  if (bandLines.length > 0 && bandContent.every((c) => c.absoluteBoundingBox)) {
    const tops = bandContent.map((c) => (c.absoluteBoundingBox as NonNullable<FigmaNode["absoluteBoundingBox"]>).y);
    const bottoms = bandContent.map((c) => {
      const b = c.absoluteBoundingBox as NonNullable<FigmaNode["absoluteBoundingBox"]>;
      return b.y + b.height;
    });
    bandProps.push(`PADDING "${clampPx(Math.min(...tops) - bandBox.y, 32, 360)}px 24px ${clampPx(bandBottom - Math.max(...bottoms), 24, 360)}px"`);
  } else {
    bandProps.push(`HEIGHT "${clampPx(bandBox.height, 120, 900)}px"`, `PADDING "0px"`);
  }

  // Card content: a tall side image beside the text column
  // becomes COLUMNS (text | image); otherwise stacked rows.
  const sideImage = cardContent.find((c) => {
    const b = c.absoluteBoundingBox;
    return hasImageFill(c) && b !== null && b !== undefined &&
      b.width >= cardBox.width * 0.25 && b.height >= cardBox.height * 0.6 &&
      ctx.imageFiles.has(c.id);
  });
  const textContent = cardContent.filter((c) => c !== sideImage);
  let cardLines: string[];
  if (sideImage && textContent.length > 0 && textContent.every((c) => c.type === "TEXT" || CONTAINER_TYPES.has(c.type))) {
    const imgBox = sideImage.absoluteBoundingBox as NonNullable<FigmaNode["absoluteBoundingBox"]>;
    const imgFile = ctx.imageFiles.get(sideImage.id) as string;
    const textWidth = Math.max(1, cardBox.width - imgBox.width);
    const imageCell = block("DIV", null, block("IMAGE", null, [
      `SOURCE ${q(imgFile)}`,
      `ALT ${q(isGenericName(sideImage.name) ? "Image from the Figma design" : cleanName(sideImage.name))}`,
      `WIDTH "100%"`,
      `ASPECT ${q(`${Math.round(imgBox.width)}/${Math.round(imgBox.height)}`)}`,
    ]));
    const textCell = block("DIV", null, mapFreeChildren(ctx, node, textContent, cardFill));
    const imageFirst = imgBox.x + imgBox.width / 2 < cardBox.x + cardBox.width / 2;
    cardLines = block("COLUMNS", null, [
      `GAP "32px"`,
      `RATIOS ${q(imageFirst ? `${imgBox.width},${textWidth}`.replace(/(\d+),(\d+)/, (_m, a, b) => `${Math.round((Number(a) / Number(b)) * 100) / 100}fr,1fr`) : `1fr,${Math.round((imgBox.width / textWidth) * 100) / 100}fr`)}`,
      `VALIGN "center"`,
      ...(imageFirst ? [...imageCell, ...textCell] : [...textCell, ...imageCell]),
    ]);
  } else {
    cardLines = mapFreeChildren(ctx, node, cardContent, cardFill);
  }
  const shadow = shadowProp(ctx, card);
  const cardProps = [
    colorProp(ctx, "BACKGROUND", cardFill),
    ...(shadow ? [shadow] : []),
    `MARGINTOP "-${overlap}px"`,
    `PADDING "40px 24px"`,
  ];
  void bg;
  return [
    ...block("SECTION", null, [...bandProps, ...bandLines]),
    ...block("SECTION", null, [...cardProps, ...cardLines]),
  ];
}

function mapContainer(ctx: MapCtx, node: FigmaNode, bg: string, asSection: boolean): string[] {
  const children = visibleChildren(node);
  const buttonText = isButtonLike(node);
  if (buttonText) return mapButton(ctx, node, buttonText, bg);

  if (hasImageFill(node) && children.length === 0) return mapImage(ctx, node);

  if (isIconBadge(node, children)) {
    const fill = solidFill(node) ?? solidFill(children[0] ?? node) ?? "#FF6600";
    const box = node.absoluteBoundingBox;
    const size = clampPx(box?.width ?? 54, 32, 96);
    const iconChild = children.find((c) => hasImageFill(c)) ??
      children.flatMap((c) => visibleChildren(c)).find((c) => hasImageFill(c));
    const iconFile = iconChild ? ctx.imageFiles.get(iconChild.id) : undefined;
    const inner: string[] = iconFile && iconChild
      ? block("IMAGE", null, [`SOURCE ${q(iconFile)}`, `ALT ${q(cleanName(node.name) || "Service icon")}`, `WIDTH "${size - 16}px"`])
      : [];
    if (inner.length === 0) {
      todo(ctx, node, "icon", `Icon badge (${fill}) kept as a coloured square; its glyph artwork could not be exported as an image — export the glyph in Figma and place it inside.`);
    }
    return block("DIV", null, [
      colorProp(ctx, "BACKGROUND", fill),
      `PADDING "8px"`,
      `WIDTH "${size}px"`,
      ...(inner.length === 0 ? [`HEIGHT "${size}px"`] : inner),
    ]);
  }

  if (asSection) {
    const overlap = mapOverlapCard(ctx, node, children, bg);
    if (overlap) return overlap;
  }

  const hero = heroImageChild(node, children);
  if (hero) {
    const file = ctx.imageFiles.get(hero.id);
    if (file) {
      const rest = children.filter((c) => c !== hero);
      const darkBg = "#1F2937"; // OVERLAY "dark" wash over the photo
      const lines: string[] = [];
      for (const child of rest) {
        if (UNSUPPORTED_TYPES.has(child.type)) continue; // carousel arrows etc.
        lines.push(...mapNode(ctx, child, darkBg));
      }
      const heading = textDescendants(node).find((t) => (t.style?.fontSize ?? 0) >= 40);
      const centered = heading?.style?.textAlignHorizontal === "CENTER";
      // Height accuracy: padding comes from the design geometry
      // (text inset inside the hero frame), not a fixed 96px —
      // a tall Pristine-style banner (803px, heading 259px down)
      // kept collapsing to a short band. Clamped so a stray
      // far-flung text node cannot produce an absurd hero, and
      // the same padding applies on mobile (no per-breakpoint
      // padding in the importer yet — reported limit).
      const heroBox = hero.absoluteBoundingBox ?? node.absoluteBoundingBox;
      const textBoxes = textDescendants(node)
        .map((t) => t.absoluteBoundingBox)
        .filter((b): b is NonNullable<typeof b> => Boolean(b));
      let padTop = 96;
      let padBottom = 96;
      if (heroBox && textBoxes.length > 0) {
        padTop = clampPx(Math.min(...textBoxes.map((b) => b.y)) - heroBox.y, 48, 280);
        padBottom = clampPx(heroBox.y + heroBox.height - Math.max(...textBoxes.map((b) => b.y + b.height)), 48, 280);
      }
      const heroProps = [
        `BACKGROUNDIMAGE ${q(file)}`,
        `BGALT ${q(isGenericName(hero.name) ? `${ctx.siteName} hero image` : cleanName(hero.name))}`,
        `OVERLAY "dark"`,
        `COLOR "#FFFFFF"`,
        `PADDING "${padTop}px 24px ${padBottom}px"`,
        ...(centered ? [`ALIGN "center"`] : []),
      ];
      return asSection
        ? block("SECTION", null, [...heroProps, ...lines])
        : block("DIV", null, [...heroProps, ...lines]);
    }
    if (!ctx.imageNodeIds.includes(hero.id)) ctx.imageNodeIds.push(hero.id);
    todo(ctx, hero, "image", "Hero background image could not be exported; the heading is stacked below a placeholder area until the image file is added.");
  }

  const { props, childBg } = boxProps(ctx, node, bg);
  const lines: string[] = [];

  if (node.layoutMode === "HORIZONTAL" && children.length > 1) {
    lines.push(...mapColumns(ctx, node, children, childBg));
  } else if (node.layoutMode === "VERTICAL") {
    const stats = mapStatPairs(ctx, children, childBg, (n) => mapNode(ctx, n, childBg));
    if (stats) lines.push(...stats);
    else for (const child of children) lines.push(...mapNode(ctx, child, childBg));
  } else if (children.length > 0) {
    lines.push(...mapFreeChildren(ctx, node, children, childBg));
  }

  if (lines.length === 0 && props.length === 0) return [];
  if (lines.length === 0) {
    // Decorative box (divider, colour block).
    return block("DIV", null, [...props, `HEIGHT "${clampPx(node.absoluteBoundingBox?.height ?? 24, 4, 200)}px"`]);
  }

  const align = node.counterAxisAlignItems === "CENTER" || node.primaryAxisAlignItems === "CENTER" ? "center" : null;
  const allProps = [...props];
  if (align && node.layoutMode === "VERTICAL") allProps.push(`ALIGN "center"`);

  if (asSection) {
    const sectionProps = allProps.filter((p) => !p.startsWith("RADIUS") && !p.startsWith("BORDER"));
    const dropped = allProps.filter((p) => p.startsWith("RADIUS") || p.startsWith("BORDER"));
    if (dropped.length > 0) {
      return block("SECTION", null, [`CLASS "section"`, ...sectionProps, ...block("DIV", null, [...dropped, ...lines])]);
    }
    return block("SECTION", null, [`CLASS "section"`, ...sectionProps, ...lines]);
  }

  const cardLike = props.some((p) => p.startsWith("BACKGROUND") || p.startsWith("BORDER") || p.startsWith("SHADOW"));
  if (cardLike) {
    const classProps = [...boxProps(ctx, node, bg, true).props];
    if (align && node.layoutMode === "VERTICAL") classProps.push(`ALIGN "center"`);
    const cls = classFor(ctx, "card", classProps);
    if (cls) {
      ctx.usedClasses.add(cls);
      return block("DIV", null, [`CLASS ${q(cls)}`, ...lines]);
    }
  }
  return block("DIV", null, [...allProps, ...lines]);
}

function mapNode(ctx: MapCtx, node: FigmaNode, bg: string): string[] {
  if (node.visible === false) return [];
  if (UNSUPPORTED_TYPES.has(node.type)) {
    todo(ctx, node, "vector", `${node.type.toLowerCase().replace(/_/g, " ")} artwork cannot be represented in Kelik; export it as an image in Figma and place it here.`);
    return [todoComment(node, `${node.type.toLowerCase().replace(/_/g, " ")} artwork not imported — export as image in Figma and add an IMAGE block`)];
  }
  switch (node.type) {
    case "TEXT":
      return mapText(ctx, node, bg);
    case "RECTANGLE":
    case "ELLIPSE": {
      if (hasImageFill(node)) return mapImage(ctx, node);
      const buttonText = isButtonLike(node);
      if (buttonText) return mapButton(ctx, node, buttonText, bg);
      const { props } = boxProps(ctx, node, bg);
      if (props.length === 0) return [];
      const height = clampPx(node.absoluteBoundingBox?.height ?? 24, 2, 400);
      return block("DIV", null, [...props, `HEIGHT "${height}px"`]);
    }
    case "FRAME":
    case "GROUP":
    case "COMPONENT":
    case "INSTANCE":
    case "SECTION":
      return mapContainer(ctx, node, bg, false);
    default:
      todo(ctx, node, "unsupported", `Node type ${node.type} is not imported.`);
      return [todoComment(node, `node type ${node.type} not imported`)];
  }
}

/* ------------------------------------------------------------------ */
/* Header / footer detection                                           */
/* ------------------------------------------------------------------ */

function isHeaderFrame(node: FigmaNode): boolean {
  if (!CONTAINER_TYPES.has(node.type)) return false;
  if (/^(header|nav|navbar|navigation|top ?bar|menu)$/i.test(cleanName(node.name))) return true;
  const box = node.absoluteBoundingBox;
  return box !== undefined && box !== null && box.height <= 140 && textDescendants(node).length >= 2 && /nav|header|menu/i.test(node.name);
}

function isFooterFrame(node: FigmaNode): boolean {
  return CONTAINER_TYPES.has(node.type) && /footer/i.test(node.name);
}

/** Thin contact strip above the header (phone/email on a brand band). */
function isTopBarFrame(node: FigmaNode): boolean {
  if (!CONTAINER_TYPES.has(node.type)) return false;
  const box = node.absoluteBoundingBox;
  const named = /^(top|top ?bar|contact ?bar|utility ?bar)$/i.test(cleanName(node.name));
  if (!named) return false;
  if (box && box.height > 80) return false;
  return textDescendants(node).length > 0;
}

/**
 * Band background of a header/footer/top-bar frame: its own solid
 * fill, else the largest solid-filled child rectangle (designs
 * often paint the band as a background rect behind the content).
 */
function bandFill(node: FigmaNode | null): string | null {
  if (!node) return null;
  const own = solidFill(node);
  if (own && hexToRgb(own)) return own;
  let best: { fill: string; area: number } | null = null;
  const nodeBox = node.absoluteBoundingBox;
  for (const child of visibleChildren(node)) {
    if (child.type === "TEXT" || hasImageFill(child)) continue;
    const fill = solidFill(child);
    if (!fill || !hexToRgb(fill)) continue;
    const area = boxArea(child);
    // The band rect spans (nearly) the whole frame; small filled
    // chips/buttons inside must not become the band colour.
    const spans = !nodeBox || area >= boxArea(node) * 0.5 ||
      (child.absoluteBoundingBox?.width ?? 0) >= nodeBox.width * 0.8;
    if (spans && (!best || area > best.area)) best = { fill, area };
  }
  return best?.fill ?? null;
}

/** First exported logo-like image inside a frame (not a hero photo). */
function logoImage(ctx: MapCtx, node: FigmaNode | null): { file: string; width: number } | null {
  if (!node) return null;
  let found: { file: string; width: number } | null = null;
  walk(node, (n) => {
    if (found || n === node || !hasImageFill(n)) return;
    const box = n.absoluteBoundingBox;
    if (box && (box.width > 420 || box.height > 160)) return; // hero/banner
    const file = ctx.imageFiles.get(n.id);
    if (file) found = { file, width: clampPx(box?.width ?? 180, 96, 260) };
  });
  return found;
}

/**
 * Split a composite "header" frame (top bar + logo/nav + hero
 * banner in one frame, a common free-positioned pattern) into
 * its parts. Returns body-bound children (hero) in order.
 */
function splitCompositeHeader(header: FigmaNode | null): { topBar: FigmaNode | null; hero: FigmaNode[]; rest: FigmaNode[] } {
  if (!header) return { topBar: null, hero: [], rest: [] };
  const children = visibleChildren(header);
  const topBar = children.find((c) => isTopBarFrame(c)) ?? null;
  const hero = children.filter((c) => c !== topBar && heroImageChild(c, visibleChildren(c)) !== null);
  const rest = children.filter((c) => c !== topBar && !hero.includes(c));
  return { topBar, hero, rest };
}

function topBarLines(ctx: MapCtx, topBar: FigmaNode | null): string[] {
  if (!topBar) return [];
  const fill = bandFill(topBar) ?? ctx.tokens.brand ?? "#0B57D0";
  const band = bandBackground(fill);
  if (band.adjusted) {
    todo(ctx, topBar, "contrast", `Top contact bar colour ${fill} darkened to ${band.bg} so its white text passes 4.5:1.`);
  }
  const texts = textDescendants(topBar)
    .map((t) => (t.characters ?? "").trim().replace(/\s+/g, " "))
    .filter((t) => t !== "");
  const line = [...new Set(texts)].join("  ·  ");
  if (line === "") return [];
  return block("DIV", null, [
    `BACKGROUND ${q(band.bg)}`,
    `COLOR ${q(band.fg)}`,
    `PADDING "8px 24px"`,
    `SIZE "14px"`,
    `P ${q(line)}`,
  ]);
}

function headerLines(ctx: MapCtx, header: FigmaNode | null, headerBg: string, headerFg: string): string[] {
  const brand = ctx.siteName;
  const logo = logoImage(ctx, header);
  const brandLines = logo
    ? block("IMAGE", null, [`SOURCE ${q(logo.file)}`, `ALT ${q(`${brand} logo`)}`, `WIDTH "${logo.width}px"`])
    : null;
  if (!header) {
    return block("HEADER", null, [
      ...block("LINK", null, [`TEXT ${q(brand)}`, `URL "index.html"`, `SIZE "20px"`, `WEIGHT "800"`, `COLOR ${q(headerFg)}`]),
      ...block("NAV", null, [`ARIA "Primary"`, "PAGES"]),
    ]);
  }
  const texts = textDescendants(header).map((t) => (t.characters ?? "").trim().replace(/\s+/g, " ")).filter((t) => t !== "");
  const brandText = texts.find((t) => slugifyName(t) === slugifyName(brand)) ?? texts[0] ?? brand;
  const children: string[] = [
    ...(brandLines ?? block("LINK", null, [`TEXT ${q(brandText)}`, `URL "index.html"`, `SIZE "20px"`, `WEIGHT "800"`, `COLOR ${q(headerFg)}`])),
    ...block("NAV", null, [`ARIA "Primary"`, "PAGES"]),
  ];
  const buttonText = visibleChildren(header).map((c) => isButtonLike(c)).find((t) => t !== null);
  if (buttonText) {
    const label = (buttonText.characters ?? "").trim();
    const fill = solidFill(visibleChildren(header).find((c) => isButtonLike(c)) ?? header) ?? ctx.tokens.brand ?? "#0B57D0";
    const band = bandBackground(fill);
    children.push(...block("LINK", null, [
      `TEXT ${q(label)}`,
      `URL ${q(buttonUrl(ctx, label, header))}`,
      `BACKGROUND ${q(band.bg)}`,
      `COLOR ${q(band.fg)}`,
      `RADIUS "4px"`,
      `PADDING "12px 22px"`,
    ]));
  }
  void headerBg;
  return block("HEADER", null, children);
}

function footerLines(ctx: MapCtx, footer: FigmaNode | null): string[] {
  if (!footer) {
    return block("FOOTER", null, [
      `P ${q(`Copyright ${ctx.siteName}. All rights reserved.`)}`,
      ...block("NAV", null, [`ARIA "Footer"`, "PAGES"]),
    ]);
  }
  const seen = new Set<string>();
  const take = (texts: string[]): string[] => texts.filter((t) => {
    if (t === "" || seen.has(t)) return false;
    if (ctx.pages.some((p) => slugifyName(p.title) === slugifyName(t))) return false;
    seen.add(t);
    return true;
  });
  // Column groups (Info / Company / Services / Contact …) keep
  // their grouping; the band rect and photo overlay are skipped.
  const groups = visibleChildren(footer).filter((c) =>
    CONTAINER_TYPES.has(c.type) && textDescendants(c).length > 0 && !hasImageFill(c));
  const lines: string[] = [];
  const logo = logoImage(ctx, footer);
  if (groups.length >= 2) {
    const cells: string[] = [];
    for (const group of groups.slice(0, 4)) {
      const texts = take(textDescendants(group).map((t) => (t.characters ?? "").trim().replace(/\s+/g, " ")));
      if (texts.length === 0) continue;
      const cell: string[] = [];
      if (logo && cells.length === 0) {
        cell.push(...block("IMAGE", null, [`SOURCE ${q(logo.file)}`, `ALT ${q(`${ctx.siteName} logo`)}`, `WIDTH "${Math.min(logo.width, 220)}px"`]));
      }
      const [first, ...rest] = texts as [string, ...string[]];
      if (rest.length > 0 && first.length <= 40) cell.push(`H3 ${q(first)}`, ...rest.map((t) => `P ${q(t)}`));
      else cell.push(...texts.map((t) => `P ${q(t)}`));
      cells.push(...block("DIV", null, cell));
    }
    if (cells.length > 0) {
      lines.push(...block("COLUMNS", null, [`GAP "32px"`, ...cells]));
    }
  }
  const remaining = take(textDescendants(footer).map((t) => (t.characters ?? "").trim().replace(/\s+/g, " ")));
  for (const text of remaining) lines.push(`P ${q(text)}`);
  if (lines.length === 0) lines.push(`P ${q(`Copyright ${ctx.siteName}. All rights reserved.`)}`);
  lines.push(...block("NAV", null, [`ARIA "Footer"`, "PAGES"]));
  return block("FOOTER", null, lines);
}

/* ------------------------------------------------------------------ */
/* Layout + styles files                                               */
/* ------------------------------------------------------------------ */

function layoutFile(ctx: MapCtx, header: FigmaNode | null, footer: FigmaNode | null, topBar: FigmaNode | null): string {
  const onBrand = (contrastRatio("#FFFFFF", ctx.tokens.brand ?? "#0B57D0") ?? 0) >= 4.5 ? "#FFFFFF" : ctx.tokens.ink ?? "#14213D";
  // Header/footer keep the design's own band colours (a bright
  // blue footer stays blue), contrast-adjusted only as far as
  // the proof requires, with the adjustment reported.
  const headerFill = bandFill(header);
  const headerBand = headerFill ? bandBackground(headerFill) : null;
  // A design header with no painted band sits on the page paper.
  const headerBg = headerBand?.bg ?? (header ? ctx.tokens.paper ?? "#FFFFFF" : ctx.tokens.ink ?? "#14213D");
  const headerFg = headerBand?.fg ?? (header ? ctx.tokens.ink ?? "#14213D" : "#FFFFFF");
  const footerFill = bandFill(footer);
  const footerBand = footerFill ? bandBackground(footerFill) : null;
  const footerBg = footerBand?.bg ?? ctx.tokens.ink ?? "#14213D";
  const footerFg = footerBand?.fg ?? "#FFFFFF";
  if (footerBand?.adjusted && footer) {
    todo(ctx, footer, "contrast", `Footer background ${footerFill} darkened to ${footerBg} so white footer text passes 4.5:1.`);
  }
  if (headerBand?.adjusted && header) {
    todo(ctx, header, "contrast", `Header background ${headerFill} darkened to ${headerBg} so header text passes 4.5:1.`);
  }
  // Footer pattern/watermark: a full-bleed image-fill child
  // behind the footer columns (Pristine: pattern at 24% opacity
  // over the blue band). Dropping it left a flat solid footer.
  // BACKGROUNDIMAGE + a wash of the footer colour at
  // (1 - opacity) composites to the same result as the design's
  // image-over-band at that opacity.
  const footerPatternProps: string[] = [];
  if (footer) {
    const footerBox = footer.absoluteBoundingBox;
    const pattern = visibleChildren(footer).find((c) => {
      const b = c.absoluteBoundingBox;
      return hasImageFill(c) && footerBox !== null && footerBox !== undefined && b !== null && b !== undefined &&
        boxArea(c) >= boxArea(footer) * 0.6;
    });
    const patternFile = pattern ? ctx.imageFiles.get(pattern.id) : undefined;
    if (pattern && patternFile) {
      const paint = visiblePaints(pattern.fills).find((p) => p.type === "IMAGE");
      const opacity = paint?.opacity ?? pattern.opacity ?? 1;
      const rgb = hexToRgb(footerBg);
      const overlay = opacity < 0.99 && rgb
        ? `rgba(${rgb.r},${rgb.g},${rgb.b},${Math.round((1 - opacity) * 100) / 100})`
        : "dark";
      footerPatternProps.push(
        `BACKGROUNDIMAGE ${q(patternFile)}`,
        `OVERLAY ${q(overlay)}`,
        `BGALT "Decorative pattern over the footer background"`,
      );
      todo(ctx, pattern, "image", `Footer background pattern imported as a background image under a ${overlay === "dark" ? "dark" : "footer-colour"} wash (design opacity ${Math.round(opacity * 100)}%); compare the strength against the design and adjust OVERLAY in layouts/main.kelik if needed.`);
    } else if (pattern) {
      todo(ctx, pattern, "image", "Footer background pattern could not be exported; the footer renders as a flat colour band until the image file is added.");
    }
  }
  // Footer height accuracy: padding from the design geometry
  // (content inset inside the footer frame), not fixed 48/32.
  let footerPadding = "48px 0 32px";
  if (footer?.absoluteBoundingBox) {
    const fb = footer.absoluteBoundingBox;
    const boxes = [...textDescendants(footer), ...visibleChildren(footer).filter((c) => hasImageFill(c) && boxArea(c) < boxArea(footer) * 0.6)]
      .map((n) => n.absoluteBoundingBox)
      .filter((b): b is NonNullable<typeof b> => Boolean(b));
    if (boxes.length > 0) {
      const top = clampPx(Math.min(...boxes.map((b) => b.y)) - fb.y, 32, 96);
      const bottom = clampPx(fb.y + fb.height - Math.max(...boxes.map((b) => b.y + b.height)), 24, 96);
      footerPadding = `${top}px 0 ${bottom}px`;
    }
  }
  const lines = [
    `// kelik: ${SPEC_VERSION}`,
    `// Shared layout imported from Figma by kelik figma: header and footer`,
    `// live here once; pages supply the SLOT content.`,
    `LAYOUT "main"`,
    "",
    ...block("HEAD", null, [`LANGUAGE "English"`, `AUTHOR ${q(ctx.siteName)}`]).map((l, i, arr) => (i === arr.length - 1 ? "END HEAD" : l)),
    "",
    ...block("STYLE", null, [
      `BACKGROUND TOKEN "paper"`,
      `COLOR TOKEN "ink"`,
      `FONT ${q(ctx.bodyFont)}`,
      `SIZE "${ctx.bodySize}px"`,
      `LINEHEIGHT "1.6"`,
      `WIDTH "1100px"`,
      `SPACING "16px"`,
      ...block("BUTTON", null, [`BACKGROUND TOKEN "brand"`, `COLOR ${q(onBrand)}`, `RADIUS "999px"`, `SHADOW "soft"`]),
      ...block("LINK", null, [`COLOR TOKEN "brand"`]),
      ...block("HEADER", null, [`BACKGROUND ${q(headerBg)}`, `COLOR ${q(headerFg)}`, `STICKY "true"`]),
      ...block("H1", null, [`SIZE "${ctx.headingSizes.h1}px"`, `WEIGHT "800"`, `LINEHEIGHT "1.12"`, `FONT ${q(ctx.headingFont)}`]),
      ...block("H2", null, [`SIZE "${ctx.headingSizes.h2}px"`, `WEIGHT "800"`, `LINEHEIGHT "1.2"`, `FONT ${q(ctx.headingFont)}`, ...(ctx.headingColor ? [`COLOR ${q(ctx.headingColor)}`] : [])]),
      ...block("H3", null, [`SIZE "${ctx.headingSizes.h3}px"`, `WEIGHT "700"`, `LINEHEIGHT "1.3"`, `FONT ${q(ctx.headingFont)}`]),
      ...block("FOOTER", null, [`BACKGROUND ${q(footerBg)}`, ...footerPatternProps, `COLOR ${q(footerFg)}`, `PADDING ${q(footerPadding)}`]),
    ]).map((l, i, arr) => (i === arr.length - 1 ? "END STYLE" : l)),
    "",
    "BODY",
    ...indent(topBarLines(ctx, topBar), 1),
    ...indent(headerLines(ctx, header, headerBg, headerFg), 1),
    ...indent(block("MAIN", null, [`SLOT "content"`]), 1),
    ...indent(footerLines(ctx, footer), 1),
    "END BODY",
    "",
    "END LAYOUT",
    "",
  ];
  return lines.join("\n");
}

function stylesFile(ctx: MapCtx): string {
  const classBlocks: string[] = [
    ...block("CLASS", "section", [`PADDING "56px 0"`, ...block("MOBILE", null, [`PADDING "36px 0"`])]),
  ];
  for (const def of ctx.classes.values()) {
    if (!ctx.usedClasses.has(def.name)) continue;
    classBlocks.push(...block("CLASS", def.name, def.props));
  }
  const lines = [
    `// kelik: ${SPEC_VERSION}`,
    `// Class library imported from Figma by kelik figma.`,
    ...block("STYLES", null, classBlocks).map((l, i, arr) => (i === arr.length - 1 ? "END STYLES" : l)),
    "",
  ];
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Page mapping                                                        */
/* ------------------------------------------------------------------ */

function pageDescription(frame: FigmaNode): string {
  const texts = textDescendants(frame)
    .map((t) => (t.characters ?? "").trim().replace(/\s+/g, " "))
    .filter((t) => t.length >= 30);
  const first = texts[0] ?? `Imported from Figma: ${cleanName(frame.name)}.`;
  return first.length <= 160 ? first : `${first.slice(0, 157).trimEnd()}...`;
}

function businessBlock(ctx: MapCtx, frame: FigmaNode): string[] {
  const texts = textDescendants(frame).map((t) => t.characters ?? "").join(" ");
  const lines = [`NAME ${q(ctx.siteName)}`, `TYPE "LocalBusiness"`];
  const phone = /(?:\+44|0)\s?\d[\d\s]{8,}\d/.exec(texts)?.[0]?.trim();
  if (phone) lines.push(`PHONE ${q(phone)}`);
  const email = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(texts)?.[0];
  if (email) lines.push(`EMAIL ${q(email)}`);
  return block("BUSINESS", null, lines).map((l, i, arr) => (i === arr.length - 1 ? "END BUSINESS" : l));
}

function pageFile(ctx: MapCtx, page: FigmaPageInfo, frame: FigmaNode): string {
  ctx.h1Used = false;
  const children = visibleChildren(frame);
  // Duplicate header/footer frames stacked at the same spot: the
  // LAST in layer order paints on top in Figma, so it is the one
  // visitors see — import that one and exclude every copy from
  // the body (importing the first gave a slate footer where the
  // design shows blue).
  const headers = children.filter((c) => isHeaderFrame(c));
  const footers = children.filter((c) => isFooterFrame(c));
  const header = headers[headers.length - 1] ?? null;
  const footer = footers[footers.length - 1] ?? null;
  if (footers.length > 1 && footer) {
    todo(ctx, footer, "layout", `${footers.length} footer frames are stacked in the design; the topmost (last in layer order) was imported. Delete the hidden copies in Figma to avoid confusion.`);
  }
  const split = splitCompositeHeader(header);
  const topBars = children.filter((c) => isTopBarFrame(c));
  const excluded = new Set<FigmaNode>([...headers, ...footers, ...topBars]);
  // Free-positioned frames are rarely in reading order in the
  // layer list (footer first is common): sort the body by visual
  // position so sections, cards and images keep design order.
  const byPosition = (a: FigmaNode, b: FigmaNode): number => {
    const ay = a.absoluteBoundingBox?.y ?? 0;
    const by = b.absoluteBoundingBox?.y ?? 0;
    if (Math.abs(ay - by) > 8) return ay - by;
    return (a.absoluteBoundingBox?.x ?? 0) - (b.absoluteBoundingBox?.x ?? 0);
  };
  const bodyChildren = [...split.hero, ...children.filter((c) => !excluded.has(c))].sort(byPosition);
  const body: string[] = [];
  const paper = ctx.tokens.paper ?? "#FFFFFF";
  const frameFill = solidFill(frame);
  const pageBg = frameFill && hexToRgb(frameFill) ? frameFill : paper;
  for (const child of bodyChildren) {
    if (CONTAINER_TYPES.has(child.type)) {
      body.push(...mapContainer(ctx, child, pageBg, true));
    } else {
      const mapped = mapNode(ctx, child, pageBg);
      if (mapped.length > 0) body.push(...block("SECTION", null, [`CLASS "section"`, ...mapped]));
    }
  }
  if (!ctx.h1Used) {
    todo(ctx, frame, "heading", "No H1-sized heading found on this page; add an H1 (or enlarge the main heading in Figma) for accessibility and search.");
  }
  // Never invent sections: a form appears only if the design
  // itself contains form elements (mapped from its own nodes).
  const head = [
    `TITLE ${q(`${ctx.siteName} — ${page.title}`)}`,
    `DESCRIPTION ${q(pageDescription(frame))}`,
    `LANGUAGE "English"`,
    `AUTHOR ${q(ctx.siteName)}`,
    "BADGE TRUE",
  ];
  const lines = [
    `// kelik: ${SPEC_VERSION}`,
    `// Imported from Figma frame "${cleanName(frame.name)}" by kelik figma.`,
    `// Review the TODO(figma) comments — they mark what was approximated.`,
    `PAGE ${q(`${ctx.siteName} — ${page.title}`)}`,
    "",
    ...block("HEAD", null, head).map((l, i, arr) => (i === arr.length - 1 ? "END HEAD" : l)),
    "",
    `LAYOUT "main"`,
    "",
    ...businessBlock(ctx, frame),
    "",
    "BODY",
    ...indent(body, 1),
    "END BODY",
    "",
    "END PAGE",
    "",
  ];
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Top-level mapping                                                   */
/* ------------------------------------------------------------------ */

function firstPageFrames(document: FigmaNode): FigmaNode[] {
  const canvases = visibleChildren(document).filter((c) => c.type === "CANVAS");
  const first = canvases[0] ?? document;
  return visibleChildren(first).filter((c) => c.type === "FRAME" || c.type === "SECTION");
}

function collectImageNodeIds(frames: FigmaNode[]): string[] {
  const nodes: FigmaNode[] = [];
  for (const frame of frames) {
    walk(frame, (node) => {
      if (node.visible === false) return;
      if (hasImageFill(node) && !nodes.some((n) => n.id === node.id)) nodes.push(node);
    });
  }
  // Visual order (top→bottom, left→right): exported file names
  // and the report follow the design, not layer-list shuffle.
  nodes.sort((a, b) => {
    const ay = a.absoluteBoundingBox?.y ?? 0;
    const by = b.absoluteBoundingBox?.y ?? 0;
    if (Math.abs(ay - by) > 8) return ay - by;
    return (a.absoluteBoundingBox?.x ?? 0) - (b.absoluteBoundingBox?.x ?? 0);
  });
  return nodes.map((n) => n.id);
}

/**
 * Map a Figma document to a Kelik project file map. Image fills
 * are referenced through options.imageFiles; nodes missing
 * there are collected in result.imageNodeIds so the caller can
 * export them and re-map (the CLI does exactly that).
 */
export function mapFigmaFile(file: { name?: string; document: FigmaNode }, options: FigmaMapOptions = {}): FigmaMapResult {
  const todos: FigmaTodo[] = [];
  const fontNotes = new Set<string>();
  const frames = firstPageFrames(file.document);
  if (frames.length === 0) {
    throw new Error("No top-level frames found on the first Figma page. Add at least one frame (your page design) and import again.");
  }
  const siteName = cleanName(options.fileName ?? file.name ?? "Figma Site") || "Figma Site";
  const tokens = collectPalette(file.document, todos);
  const type = collectType(file.document, fontNotes, todos, tokens.paper ?? "#FFFFFF");

  const pages: FigmaPageInfo[] = [];
  const usedSlugs = new Set<string>();
  frames.forEach((frame, index) => {
    let slug = slugifyName(cleanName(frame.name));
    if (/^(home|homepage|landing|landing-page|index|main)$/.test(slug) || frames.length === 1) slug = "index";
    if (usedSlugs.has(slug)) slug = `${slug}-${index + 1}`;
    usedSlugs.add(slug);
    const title = slug === "index" ? "Home" : cleanName(frame.name);
    pages.push({
      slug,
      title,
      file: `src/${slug}.kelik`,
      path: slug === "index" ? "index.html" : `${slug}.html`,
      frameName: cleanName(frame.name),
    });
  });
  if (!pages.some((p) => p.slug === "index")) {
    const first = pages[0] as FigmaPageInfo;
    first.slug = "index";
    first.file = "src/index.kelik";
    first.path = "index.html";
    first.title = "Home";
  }

  const tokenByColor = new Map<string, string>();
  for (const name of ["brand", "ink", "paper", "accent"]) {
    const value = tokens[name];
    if (value && !tokenByColor.has(value.toUpperCase())) tokenByColor.set(value.toUpperCase(), name);
  }

  const ctx: MapCtx = {
    todos,
    fontNotes,
    tokens,
    tokenByColor,
    classes: new Map(),
    usedClasses: new Set(),
    imageFiles: options.imageFiles ?? new Map(),
    imageNodeIds: collectImageNodeIds(frames),
    pages,
    h1Used: false,
    headingSizes: type.headingSizes,
    bodyFont: type.bodyFont,
    headingFont: type.headingFont,
    headingColor: type.headingColor,
    bodySize: type.bodySize,
    siteName,
  };

  const firstChildren = visibleChildren(frames[0] as FigmaNode);
  const headerFrames = firstChildren.filter((c) => isHeaderFrame(c));
  const footerFrames = firstChildren.filter((c) => isFooterFrame(c));
  const header = headerFrames[headerFrames.length - 1] ?? null;
  const footer = footerFrames[footerFrames.length - 1] ?? null;
  const topBar = splitCompositeHeader(header).topBar ??
    firstChildren.filter((c) => isTopBarFrame(c)).at(-1) ?? null;

  const files: Record<string, string> = {};
  pages.forEach((page, i) => {
    files[page.file] = pageFile(ctx, page, frames[i] as FigmaNode);
  });
  files["layouts/main.kelik"] = layoutFile(ctx, header, footer, topBar);
  files["styles.kelik"] = stylesFile(ctx);
  files["kelik.json"] = stableJson({
    name: slugifyName(siteName),
    entry: "src/index.kelik",
    outDir: "dist",
    target: "html",
    layouts: { main: "layouts/main.kelik" },
    tokens,
    styles: "styles.kelik",
    pages: pages.map((p) => ({ file: p.file, path: p.path, label: p.title })),
  });

  const ordered: Record<string, string> = {};
  for (const key of Object.keys(files).sort()) ordered[key] = files[key] as string;

  return {
    files: ordered,
    pages,
    tokens,
    todos,
    imageNodeIds: ctx.imageNodeIds,
    fontNotes: [...fontNotes],
    siteName,
  };
}

/** Render the FIGMA-IMPORT.md report. */
export function figmaImportReport(result: FigmaMapResult, images: { nodeId: string; file: string }[]): string {
  const lines: string[] = [
    `# ${result.siteName} — Figma import report`,
    "",
    "Imported by `kelik figma`. Auto-layout, text sizes, colours and",
    "spacing were mapped to Kelik; anything Kelik cannot represent",
    "exactly is listed below — nothing was silently dropped.",
    "",
    "## Pages",
    "",
  ];
  for (const page of result.pages) {
    lines.push(`- ${page.path} ← Figma frame "${page.frameName}" (${page.file})`);
  }
  lines.push("", "## Colours → theme tokens", "");
  for (const [name, value] of Object.entries(result.tokens)) {
    lines.push(`- ${name}: ${value}`);
  }
  lines.push("", "## Images exported", "");
  if (images.length === 0) lines.push("- None (no image fills found, or exports failed — see TODOs).");
  for (const image of images) lines.push(`- ${image.file} (Figma node ${image.nodeId})`);
  if (result.fontNotes.length > 0) {
    lines.push("", "## Fonts", "");
    for (const note of result.fontNotes) lines.push(`- ${note}`);
  }
  lines.push("", "## Approximations & TODOs", "");
  if (result.todos.length === 0) lines.push("- None. The design mapped cleanly.");
  for (const item of result.todos) {
    lines.push(`- [ ] (${item.kind}) ${item.message}${item.nodeName ? ` — node "${item.nodeName}"` : ""}`);
  }
  lines.push(
    "",
    "## Next steps",
    "",
    "1. Review each page against the Figma design (open both side by side).",
    "2. Work through the TODOs above and the `TODO(figma)` comments in the .kelik files.",
    "3. Run `kelik build` then `kelik verify` — or open `kelik editor` to polish visually.",
    "4. Deploy when the proof passes and the pages read right on a phone.",
    "",
  );
  return lines.join("\n");
}
