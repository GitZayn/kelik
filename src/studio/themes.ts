/**
 * Kelik Studio — Themes (spec 3.13, Studio Power Pack).
 *
 * The WordPress-themes analogue, Kelik-style: a theme is a
 * curated design preset (palette + font pairing + radius/shadow/
 * spacing personality) applied by rewriting the site's design
 * tokens, its class library and its layout fonts — never by
 * injecting runtime CSS. Applying a theme is a source edit like
 * any other: it lands as a draft, publishes through the same
 * build + proof gate, and rolls back through history.
 *
 * Contrast guarantee: every text/background pair the theme
 * controls is measured before applying. A pair below WCAG AA
 * 4.5:1 is auto-adjusted by the smallest deterministic move
 * (the same nearest-variant search the compiler uses for
 * KL3051 fixes) and the adjustment is reported in plain
 * language — a theme can never silently make text unreadable.
 * If no adjustment can satisfy every pair, the apply is
 * refused (KL3135) and nothing changes.
 */

import { parseLayoutFile, parseStylesFile } from "../parser.js";
import { contrastRatio } from "../proof.js";
import { suggestContrastFix } from "../a11y.js";
import type { ClassDefNode, Prop, StylesNode } from "../ast.js";
import type { KelikProject } from "../project.js";
import type { FileProvider } from "../editor/model.js";
import { overlayProvider } from "../editor/model.js";
import { applyFixEdits } from "../editor/plain.js";
import type { TextEdit as FixEdit } from "../diagnostics.js";
import { EditorError } from "../editor/edits.js";

export interface ThemePalette {
  /** Primary brand colour (buttons, bands, eyebrows). */
  brand: string;
  /** Secondary accent (highlights, chips). */
  accent: string;
  /** Page background. */
  paper: string;
  /** Main text colour. */
  ink: string;
  /** Soft band / card-tint background. */
  surface: string;
  /** Secondary text colour. */
  muted: string;
  /** Text colour on brand backgrounds (derived, contrast-checked). */
  onBrand: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  palette: Omit<ThemePalette, "onBrand">;
  fonts: { heading: string; body: string };
  /** Card/hero corner radius, e.g. "18px". */
  radius: string;
  /** Button radius, e.g. "999px" (pill) or "10px". */
  buttonRadius: string;
  shadow: "soft" | "card" | "none";
  /** Section vertical padding, e.g. "56px 0". */
  sectionPadding: string;
  /** Heading letter spacing personality. */
  headingTracking: string;
  /** Dark themes render on a dark paper colour. */
  dark?: boolean;
}

const SANS = "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', Times, serif";
const CONDENSED = "'Arial Narrow', 'Helvetica Neue Condensed', Arial, sans-serif";

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "studio-ink",
    name: "Studio Ink",
    description: "Deep navy and warm paper with editorial serif headings — calm, premium, trustworthy.",
    palette: { brand: "#1D3A8F", accent: "#C4902B", paper: "#FBFAF7", ink: "#16233F", surface: "#EEF1F8", muted: "#5A6B8C" },
    fonts: { heading: SERIF, body: SANS },
    radius: "18px",
    buttonRadius: "999px",
    shadow: "soft",
    sectionPadding: "64px 0",
    headingTracking: "-0.01em",
  },
  {
    id: "terracotta-warm",
    name: "Terracotta Warm",
    description: "Sun-baked clay, cream and olive — handmade warmth for makers, food and interiors.",
    palette: { brand: "#A45A43", accent: "#7A7C46", paper: "#FDF8F1", ink: "#33231C", surface: "#F6EBDD", muted: "#7C6659" },
    fonts: { heading: SERIF, body: SANS },
    radius: "20px",
    buttonRadius: "999px",
    shadow: "soft",
    sectionPadding: "60px 0",
    headingTracking: "0em",
  },
  {
    id: "forest-craft",
    name: "Forest Craft",
    description: "Deep green, moss and stone — grounded and honest for trades, gardens and the outdoors.",
    palette: { brand: "#1E5B3F", accent: "#B7791F", paper: "#F7F8F3", ink: "#1C2A21", surface: "#E9EFE3", muted: "#5C6E60" },
    fonts: { heading: SANS, body: SANS },
    radius: "14px",
    buttonRadius: "10px",
    shadow: "card",
    sectionPadding: "56px 0",
    headingTracking: "-0.02em",
  },
  {
    id: "mono-minimal",
    name: "Mono Minimal",
    description: "Black, white and one sharp accent — gallery-clean for portfolios and studios.",
    palette: { brand: "#111111", accent: "#E4572E", paper: "#FFFFFF", ink: "#111111", surface: "#F4F4F4", muted: "#5F5F5F" },
    fonts: { heading: SANS, body: SANS },
    radius: "6px",
    buttonRadius: "6px",
    shadow: "none",
    sectionPadding: "72px 0",
    headingTracking: "-0.03em",
  },
  {
    id: "sunset-bold",
    name: "Sunset Bold",
    description: "Vivid coral and plum on warm white — energetic for fitness, food and events.",
    palette: { brand: "#D64541", accent: "#6C3483", paper: "#FFF9F5", ink: "#2B1A24", surface: "#FDEEE6", muted: "#7A5A63" },
    fonts: { heading: CONDENSED, body: SANS },
    radius: "22px",
    buttonRadius: "999px",
    shadow: "soft",
    sectionPadding: "60px 0",
    headingTracking: "0.02em",
  },
  {
    id: "slate-professional",
    name: "Slate Professional",
    description: "Slate blue and steel grey — precise and corporate for services and consultants.",
    palette: { brand: "#2F5D8A", accent: "#0E7C7B", paper: "#F8FAFC", ink: "#1E2A38", surface: "#EAF0F6", muted: "#5B6B7C" },
    fonts: { heading: SANS, body: SANS },
    radius: "12px",
    buttonRadius: "8px",
    shadow: "card",
    sectionPadding: "52px 0",
    headingTracking: "-0.015em",
  },
  {
    id: "blush-editorial",
    name: "Blush Editorial",
    description: "Soft blush, cocoa and gold serif — elegant for beauty, weddings and boutiques.",
    palette: { brand: "#9C4A5E", accent: "#B08D3E", paper: "#FDF7F4", ink: "#38242B", surface: "#F8EAE4", muted: "#7D6268" },
    fonts: { heading: SERIF, body: SANS },
    radius: "24px",
    buttonRadius: "999px",
    shadow: "soft",
    sectionPadding: "68px 0",
    headingTracking: "0.01em",
  },
  {
    id: "midnight-neon",
    name: "Midnight Neon",
    description: "Near-black canvas, electric blue and lime — a dark theme for tech and nightlife.",
    palette: { brand: "#2E7CF6", accent: "#B6F09C", paper: "#0B1220", ink: "#EAF1FF", surface: "#141E33", muted: "#9DB2D8" },
    fonts: { heading: SANS, body: SANS },
    radius: "16px",
    buttonRadius: "999px",
    shadow: "soft",
    sectionPadding: "64px 0",
    headingTracking: "-0.02em",
    dark: true,
  },
];

export function themePreset(id: string): ThemePreset | null {
  return THEME_PRESETS.find((p) => p.id === id) ?? null;
}

/* ------------------------------------------------------------------ */
/* Contrast resolution                                                 */
/* ------------------------------------------------------------------ */

export interface ContrastPairResult {
  label: string;
  fg: string;
  bg: string;
  /** Measured ratio after any adjustment (2dp). */
  ratio: number;
  target: number;
  ok: boolean;
  /** Original colour before adjustment, when adjusted. */
  adjustedFrom?: string;
}

export interface ResolvedPalette {
  palette: ThemePalette;
  pairs: ContrastPairResult[];
  /** Plain-language notes for every automatic adjustment. */
  notes: string[];
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isHexColour(value: string): boolean {
  return HEX.test(value.trim());
}

function ratio(fg: string, bg: string): number {
  return contrastRatio(fg, bg) ?? 0;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Resolve a palette input into a guaranteed-readable palette.
 * Deterministic: brand is darkened until white text passes
 * (the engine's resolvePalette rule), ink is nudged until it
 * passes on paper and surface, muted is nudged to 4.5 on paper,
 * accent to 4.5 on paper (it is used for small bold eyebrows
 * and chips). Throws EditorError KL3135 when a pair cannot be
 * satisfied at all.
 */
export function resolveThemePalette(input: {
  brand: string;
  accent: string;
  paper: string;
  ink: string;
  surface?: string;
  muted?: string;
}): ResolvedPalette {
  const notes: string[] = [];
  const pairs: ContrastPairResult[] = [];
  let brand = input.brand.trim();
  const paper = input.paper.trim();
  let ink = input.ink.trim();
  let accent = input.accent.trim();
  let surface = (input.surface ?? paper).trim();
  let muted = (input.muted ?? ink).trim();

  for (const [label, value] of [
    ["brand", brand],
    ["accent", accent],
    ["paper", paper],
    ["ink", ink],
    ["surface", surface],
    ["muted", muted],
  ] as const) {
    if (!isHexColour(value)) {
      throw new EditorError("KE-THEME", `The ${label} colour "${value}" is not a hex colour like #1D3A8F.`);
    }
  }

  const adjust = (
    label: string,
    fg: string,
    bg: string,
    target: number,
    apply: (next: string) => void,
    note: (from: string, to: string) => string,
  ): void => {
    const before = ratio(fg, bg);
    if (before >= target) {
      pairs.push({ label, fg, bg, ratio: round2(before), target, ok: true });
      return;
    }
    const fixed = suggestContrastFix(fg, bg, target);
    if (fixed === null) {
      throw new EditorError(
        "KE-THEME",
        `No readable version of ${label.toLowerCase()} exists against ${bg} — pick colours further apart (KL3135).`,
      );
    }
    apply(fixed);
    notes.push(note(fg, fixed));
    pairs.push({
      label,
      fg: fixed,
      bg,
      ratio: round2(ratio(fixed, bg)),
      target,
      ok: ratio(fixed, bg) >= target,
      adjustedFrom: fg,
    });
  };

  // Brand: white text must pass on it; darken the brand itself
  // (buttons keep white labels, the engine rule).
  if (ratio("#FFFFFF", brand) < 4.5) {
    const original = brand;
    for (let i = 0; i < 16 && ratio("#FFFFFF", brand) < 4.5; i += 1) {
      const fixed = suggestContrastFix(brand, "#FFFFFF", 4.5);
      if (fixed === null || fixed === brand) break;
      brand = fixed;
    }
    if (ratio("#FFFFFF", brand) < 4.5) {
      throw new EditorError("KE-THEME", `The brand colour ${original} cannot carry readable button text (KL3135).`);
    }
    notes.push(`Brand colour ${original} was deepened to ${brand} so button text stays readable.`);
  }
  pairs.push({
    label: "Button text on brand",
    fg: "#FFFFFF",
    bg: brand,
    ratio: round2(ratio("#FFFFFF", brand)),
    target: 4.5,
    ok: ratio("#FFFFFF", brand) >= 4.5,
  });

  adjust("Body text on background", ink, paper, 4.5, (next) => { ink = next; },
    (from, to) => `Text colour ${from} was adjusted to ${to} so body text stays readable on the background.`);
  adjust("Body text on soft bands", ink, surface, 4.5, (next) => { ink = next; },
    (from, to) => `Text colour ${from} was adjusted to ${to} so text stays readable on soft background bands.`);
  // Re-measure body text on paper after any surface-driven ink move.
  if (ratio(ink, paper) < 4.5) {
    adjust("Body text on background", ink, paper, 4.5, (next) => { ink = next; },
      (from, to) => `Text colour ${from} was adjusted to ${to} so body text stays readable on the background.`);
  }
  adjust("Secondary text on background", muted, paper, 4.5, (next) => { muted = next; },
    (from, to) => `Secondary text colour ${from} was adjusted to ${to} so dates and captions stay readable.`);
  adjust("Accent on background", accent, paper, 4.5, (next) => { accent = next; },
    (from, to) => `Accent colour ${from} was adjusted to ${to} so labels and highlights stay readable.`);
  adjust("Brand labels on background", brand, paper, 4.5, (next) => { brand = next; },
    (from, to) => `Brand colour ${from} was adjusted to ${to} so headings and labels stay readable on the background.`);

  // Final repair: brand serves two masters (button text on
  // brand, brand labels on paper). On dark papers the second
  // adjustment can undo the first, so re-pick the button text
  // colour and re-verify every pair against the final palette.
  const pickOnBrand = (b: string): string | null => {
    for (const candidate of ["#FFFFFF", ink, "#101828", paper]) {
      if (ratio(candidate, b) >= 4.5) return candidate;
    }
    return null;
  };
  let onBrand = pickOnBrand(brand);
  for (let i = 0; i < 4 && (onBrand === null || ratio(brand, paper) < 4.5); i += 1) {
    if (ratio(brand, paper) < 4.5) {
      const fixed = suggestContrastFix(brand, paper, 4.5);
      if (fixed === null || fixed === brand) break;
      notes.push(`Brand colour ${brand} was adjusted to ${fixed} so headings and labels stay readable on the background.`);
      brand = fixed;
    }
    onBrand = pickOnBrand(brand);
    if (onBrand === null) {
      const fixed = suggestContrastFix(brand, "#FFFFFF", 4.5);
      if (fixed === null || fixed === brand) break;
      notes.push(`Brand colour ${brand} was deepened to ${fixed} so button text stays readable.`);
      brand = fixed;
      onBrand = pickOnBrand(brand);
    }
  }
  if (onBrand === null || ratio(brand, paper) < 4.5 || ratio(ink, paper) < 4.5 || ratio(ink, surface) < 4.5 || ratio(muted, paper) < 4.5 || ratio(accent, paper) < 4.5) {
    throw new EditorError(
      "KE-THEME",
      "Those colours cannot all stay readable together — pick colours further apart (KL3135).",
    );
  }
  if (onBrand !== "#FFFFFF") {
    notes.push(`Button text uses ${onBrand} on the brand colour so it stays readable.`);
  }
  // Rebuild the pair list from the final palette so the readout
  // always describes what will actually ship.
  const finalPairs: ContrastPairResult[] = [
    { label: "Button text on brand", fg: onBrand, bg: brand, ratio: round2(ratio(onBrand, brand)), target: 4.5, ok: true },
    { label: "Body text on background", fg: ink, bg: paper, ratio: round2(ratio(ink, paper)), target: 4.5, ok: true },
    { label: "Body text on soft bands", fg: ink, bg: surface, ratio: round2(ratio(ink, surface)), target: 4.5, ok: true },
    { label: "Secondary text on background", fg: muted, bg: paper, ratio: round2(ratio(muted, paper)), target: 4.5, ok: true },
    { label: "Accent on background", fg: accent, bg: paper, ratio: round2(ratio(accent, paper)), target: 4.5, ok: true },
    { label: "Brand labels on background", fg: brand, bg: paper, ratio: round2(ratio(brand, paper)), target: 4.5, ok: true },
  ];
  for (const pair of finalPairs) {
    const earlier = pairs.find((p) => p.label === pair.label && p.adjustedFrom !== undefined);
    if (earlier) pair.adjustedFrom = earlier.adjustedFrom;
  }

  const palette: ThemePalette = { brand, accent, paper, ink, surface, muted, onBrand };
  return { palette, pairs: finalPairs, notes };
}

/* ------------------------------------------------------------------ */
/* Theme plan: tokens + classes + layout fonts                         */
/* ------------------------------------------------------------------ */

export interface ThemePlan {
  presetId: string;
  presetName: string;
  palette: ThemePalette;
  pairs: ContrastPairResult[];
  notes: string[];
  /** kelik.json token superset to merge. */
  tokens: Record<string, string>;
  /**
   * Styles file path + merged content. Null when the theme
   * classes were merged into layout STYLES blocks instead (the
   * site keeps its class library in its layout).
   */
  stylesPath: string;
  stylesSource: string | null;
  /** True when kelik.json must gain "styles": stylesPath. */
  setStylesPath: boolean;
  /** Layout file → rewritten source (font changes), when layouts exist. */
  layoutSources: Record<string, string>;
  fonts: { heading: string; body: string };
}

function prop(name: string, value: string | boolean, token?: string): Prop {
  return {
    name,
    value,
    ...(token ? { token } : {}),
    span: { line: 1, column: 1, endLine: 1, endColumn: 1 },
  };
}

function classDef(
  name: string,
  props: Prop[],
  options: { extends?: string; mobile?: Prop[]; hover?: Prop[] } = {},
): ClassDefNode {
  const span = { line: 1, column: 1, endLine: 1, endColumn: 1 };
  return {
    kind: "Class",
    name,
    ...(options.extends ? { extends: options.extends } : {}),
    props,
    variants: {
      ...(options.mobile ? { mobile: { props: options.mobile, span } } : {}),
      ...(options.hover ? { hover: { props: options.hover, span } } : {}),
    },
    span,
    nameSpan: span,
  };
}

/** The class library a theme installs (engine class names + blog classes). */
export function themeClasses(preset: ThemePreset, palette: ThemePalette): ClassDefNode[] {
  const cardBorder = preset.dark ? "#26355A" : "#E3E7EF";
  return [
    classDef("section", [prop("PADDING", preset.sectionPadding)], {
      mobile: [prop("PADDING", "36px 0")],
    }),
    classDef("section-alt", [prop("BACKGROUND", palette.surface)], { extends: "section" }),
    classDef("eyebrow", [
      prop("COLOR", palette.brand, "brand"),
      prop("WEIGHT", "700"),
      prop("SIZE", "14px"),
      prop("LETTERSPACING", "0.14em"),
    ]),
    classDef("hero-photo", [
      prop("RADIUS", preset.radius),
      prop("SHADOW", preset.shadow),
      prop("BORDER", `1px solid ${cardBorder}`),
    ]),
    classDef("card", [
      prop("BACKGROUND", preset.dark ? palette.surface : "#FFFFFF"),
      prop("BORDER", `1px solid ${cardBorder}`),
      prop("RADIUS", preset.radius),
      prop("PADDING", "26px"),
      prop("SHADOW", preset.shadow),
    ], {
      hover: [prop("LIFT", "3px")],
      mobile: [prop("PADDING", "18px")],
    }),
    classDef("review-card", [prop("BACKGROUND", palette.surface)], { extends: "card" }),
    classDef("cta-band", [
      prop("BACKGROUND", palette.brand, "brand"),
      prop("COLOR", palette.onBrand),
      prop("RADIUS", preset.radius),
      prop("PADDING", "32px"),
      prop("ALIGN", "center"),
    ], { mobile: [prop("PADDING", "22px")] }),
    // Blog classes (spec 3.13): post cards, meta lines, tag chips.
    classDef("post-card", [prop("PADDING", "0px")], { extends: "card" }),
    classDef("post-meta", [
      prop("COLOR", palette.muted, "muted"),
      prop("SIZE", "14px"),
      prop("LETTERSPACING", "0.02em"),
    ]),
    classDef("tag-chip", [
      prop("BACKGROUND", palette.surface),
      prop("COLOR", palette.ink),
      prop("RADIUS", "999px"),
      prop("PADDING", "4px 12px"),
      prop("SIZE", "13px"),
      prop("WEIGHT", "600"),
    ]),
    classDef("post-body", [prop("SIZE", "18px"), prop("LINEHEIGHT", "1.7")]),
  ];
}

function escapeKelikString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

function printPropLine(p: Prop, indent: string): string {
  if (p.token) return `${indent}${p.name} TOKEN "${escapeKelikString(p.token)}"`;
  if (typeof p.value === "boolean") return `${indent}${p.name} ${p.value ? "TRUE" : "FALSE"}`;
  return `${indent}${p.name} "${escapeKelikString(p.value)}"`;
}

/** Emit a STYLES block (no file header) from class definitions. */
export function printStylesBlock(classes: ClassDefNode[], indent = ""): string {
  const out: string[] = [`${indent}STYLES`];
  for (const def of classes) {
    const ext = def.extends ? ` EXTENDS "${escapeKelikString(def.extends)}"` : "";
    out.push(`${indent}    CLASS "${escapeKelikString(def.name)}"${ext}`);
    for (const p of def.props) out.push(printPropLine(p, `${indent}        `));
    for (const variantName of ["hover", "active", "focus", "mobile", "tablet"] as const) {
      const variant = def.variants[variantName];
      if (!variant) continue;
      out.push(`${indent}        ${variantName.toUpperCase()}`);
      for (const p of variant.props) out.push(printPropLine(p, `${indent}            `));
      out.push(`${indent}        END ${variantName.toUpperCase()}`);
    }
    out.push(`${indent}    END CLASS`);
  }
  out.push(`${indent}END STYLES`);
  return out.join("\n");
}

/** Emit a styles file (STYLES block) from class definitions. */
export function printStylesFile(classes: ClassDefNode[], headerNote: string): string {
  return `// kelik: 3.13\n// ${headerNote}\n${printStylesBlock(classes)}\n`;
}

/** Merge theme classes into an existing styles file (same-named classes replaced). */
export function mergeThemeStyles(existingSource: string | null, theme: ClassDefNode[]): string {
  let kept: ClassDefNode[] = [];
  if (existingSource !== null && existingSource.trim() !== "") {
    const parsed = parseStylesFile(existingSource);
    if (parsed.styles) {
      const themeNames = new Set(theme.map((c) => c.name));
      kept = parsed.styles.classes.filter((c) => !themeNames.has(c.name));
    }
  }
  return printStylesFile(
    [...theme, ...kept],
    "Project class library. Theme classes are managed by Kelik Studio (Themes); your own classes are kept.",
  );
}

/**
 * Rewrite layout fonts via span edits: STYLE-level FONT becomes
 * the body stack; H1/H2/H3/HEADER rule FONTs become the heading
 * stack (inserted when a rule exists without one). Returns null
 * when the layout has no STYLE block to edit.
 */
export function themedLayoutSource(
  source: string,
  fonts: { heading: string; body: string },
  themeClassDefs?: ClassDefNode[],
): string | null {
  const { layout } = parseLayoutFile(source);
  const style = layout?.style ?? null;
  if (style === null && !layout?.styles) return null;

  const edits: FixEdit[] = [];
  const setFont = (
    props: Prop[],
    stack: string,
    insertAt: { line: number; column: number } | null,
  ): void => {
    const existing = props.find((p) => p.name === "FONT");
    if (existing?.valueSpan) {
      edits.push({
        line: existing.valueSpan.line,
        column: existing.valueSpan.column,
        endLine: existing.valueSpan.endLine,
        endColumn: existing.valueSpan.endColumn,
        newText: `"${escapeKelikString(stack)}"`,
      });
    } else if (insertAt) {
      edits.push({
        line: insertAt.line,
        column: insertAt.column,
        endLine: insertAt.line,
        endColumn: insertAt.column,
        newText: `    FONT "${escapeKelikString(stack)}"\n`,
      });
    }
  };

  if (style !== null) {
    setFont(style.props, fonts.body, { line: style.span.line + 1, column: 1 });
    for (const rule of style.rules) {
      if (["H1", "H2", "H3", "HEADER"].includes(rule.selector.toUpperCase())) {
        setFont(rule.props, fonts.heading, { line: rule.span.line + 1, column: 1 });
      }
    }
  }
  // Merge theme classes into the layout's own STYLES library
  // when it has one (same-named classes replaced, others kept).
  if (themeClassDefs && layout?.styles) {
    const themeNames = new Set(themeClassDefs.map((c) => c.name));
    const kept = layout.styles.classes.filter((c) => !themeNames.has(c.name));
    const span = layout.styles.span;
    edits.push({
      line: span.line,
      column: span.column,
      endLine: span.endLine,
      endColumn: span.endColumn,
      newText: printStylesBlock([...themeClassDefs, ...kept]),
    });
  }
  if (edits.length === 0) return null;
  return applyFixEdits(source, edits);
}

/**
 * Build the full theme plan for a project: resolved palette,
 * token superset (including role remaps for layout STYLE token
 * references), merged styles, and themed layout sources.
 */
export function planTheme(
  project: KelikProject,
  files: FileProvider,
  preset: ThemePreset,
  customPalette?: { brand: string; accent: string; paper: string; ink: string },
): ThemePlan {
  const resolved = resolveThemePalette(
    customPalette
      ? { ...customPalette, surface: preset.palette.surface, muted: preset.palette.muted }
      : preset.palette,
  );
  const { palette } = resolved;
  const notes = [...resolved.notes];

  const tokens: Record<string, string> = {
    brand: palette.brand,
    primary: palette.brand,
    accent: palette.accent,
    paper: palette.paper,
    background: palette.paper,
    ink: palette.ink,
    surface: palette.surface,
    muted: palette.muted,
    onbrand: palette.onBrand,
    onBrand: palette.onBrand,
  };

  // Role remap: tokens the layout STYLE uses as page background /
  // text / button colours follow the theme, whatever their names.
  const classDefs = themeClasses(preset, palette);
  const layoutSources: Record<string, string> = {};
  let layoutHasStyles = false;
  for (const layoutPath of Object.values(project.layouts)) {
    const source = files.read(layoutPath);
    if (source === null) continue;
    const { layout } = parseLayoutFile(source);
    const style = layout?.style ?? null;
    if (layout?.styles) layoutHasStyles = true;
    if (style) {
      const remap = (props: Prop[], propName: string, value: string, role: string): void => {
        const found = props.find((p) => p.name === propName);
        if (found?.token && !(found.token in tokens)) {
          tokens[found.token] = value;
          notes.push(`Your layout's ${role} colour ("${found.token}") now follows the theme.`);
        } else if (found?.token) {
          tokens[found.token] = value;
        }
      };
      remap(style.props, "BACKGROUND", palette.paper, "background");
      remap(style.props, "COLOR", palette.ink, "text");
      for (const rule of style.rules) {
        if (rule.selector.toUpperCase() === "BUTTON") {
          remap(rule.props, "BACKGROUND", palette.brand, "button");
          remap(rule.props, "COLOR", palette.onBrand, "button text");
        }
        if (rule.selector.toUpperCase() === "LINK") {
          remap(rule.props, "COLOR", palette.brand, "link");
        }
      }
    }
    const themed = themedLayoutSource(source, preset.fonts, classDefs);
    if (themed !== null) layoutSources[layoutPath] = themed;
  }

  // Where do the theme classes live? The project's styles file
  // when it has one; otherwise the layout STYLES (merged above);
  // otherwise a new styles.kelik the project adopts.
  const stylesPath = project.styles ?? "styles.kelik";
  let stylesSource: string | null = null;
  let setStylesPath = false;
  if (project.styles !== null) {
    stylesSource = mergeThemeStyles(files.read(stylesPath), classDefs);
  } else if (!layoutHasStyles) {
    stylesSource = mergeThemeStyles(files.read(stylesPath), classDefs);
    setStylesPath = true;
  }

  return {
    presetId: customPalette ? "custom" : preset.id,
    presetName: customPalette ? "Custom colours" : preset.name,
    palette,
    pairs: resolved.pairs,
    notes,
    tokens,
    stylesPath,
    stylesSource,
    setStylesPath,
    layoutSources,
    fonts: preset.fonts,
  };
}

/**
 * The candidate project + files a theme plan would produce,
 * without writing anything (spec 3.13): Studio compiles the
 * candidate for live previews, and the apply route writes the
 * same changes through the store behind the build gate.
 */
export function themeCandidate(
  project: KelikProject,
  files: FileProvider,
  plan: ThemePlan,
): { project: KelikProject; files: FileProvider } {
  const overlay: Record<string, string> = { ...plan.layoutSources };
  if (plan.stylesSource !== null) overlay[plan.stylesPath] = plan.stylesSource;
  const candidate: KelikProject = {
    ...project,
    tokens: { ...project.tokens, ...plan.tokens },
    styles: plan.setStylesPath ? plan.stylesPath : project.styles,
    theme: { id: plan.presetId, name: plan.presetName },
  };
  return { project: candidate, files: overlayProvider(files, overlay) };
}
