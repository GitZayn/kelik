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

import { parse, parseLayoutFile, parseStylesFile } from "../parser.js";
import { inflateRawSync } from "node:zlib";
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
  /**
   * Layout personality (spec 3.20.1): themes differ in structure,
   * not only colour — container width, type scale, heading
   * alignment, header treatment, card rhythm.
   */
  layout: {
    containerWidth: string;
    baseSize: string;
    h1Size: string;
    h2Size: string;
    h3Size: string;
    headingAlign: "left" | "center";
    headingWeight: string;
    navSize: string;
    header: "plain" | "brand" | "dark" | "border";
    cardPadding: string;
    eyebrowTracking: string;
  };
}

const SANS = "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', Times, serif";
const CONDENSED = "'Arial Narrow', 'Helvetica Neue Condensed', Arial, sans-serif";

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "editorial",
    name: "Editorial",
    description: "Magazine layout: narrow reading column, large serif headlines, left-aligned, hairline rules, square corners.",
    palette: { brand: "#7A1F2B", accent: "#B7791F", paper: "#FCFAF5", ink: "#1F1B16", surface: "#F1EADF", muted: "#6B5D4F" },
    fonts: { heading: SERIF, body: SERIF },
    radius: "2px", buttonRadius: "2px", shadow: "none",
    sectionPadding: "80px 0", headingTracking: "-0.01em",
    layout: { containerWidth: "860px", baseSize: "19px", h1Size: "64px", h2Size: "42px", h3Size: "26px", headingAlign: "left", headingWeight: "700", navSize: "15px", header: "border", cardPadding: "28px", eyebrowTracking: "0.22em" },
  },
  {
    id: "bold-commerce",
    name: "Bold Commerce",
    description: "Shop-first layout: wide canvas, huge condensed centred headlines, pill buttons, chunky shadowed cards.",
    palette: { brand: "#D64541", accent: "#6C3483", paper: "#FFF9F5", ink: "#2B1A24", surface: "#FDEEE6", muted: "#7A5A63" },
    fonts: { heading: CONDENSED, body: SANS },
    radius: "24px", buttonRadius: "999px", shadow: "card",
    sectionPadding: "48px 0", headingTracking: "0.01em",
    layout: { containerWidth: "1320px", baseSize: "18px", h1Size: "76px", h2Size: "52px", h3Size: "30px", headingAlign: "center", headingWeight: "800", navSize: "17px", header: "brand", cardPadding: "20px", eyebrowTracking: "0.08em" },
  },
  {
    id: "minimal-portfolio",
    name: "Minimal Portfolio",
    description: "Gallery layout: quiet type, small headlines, lots of white space, no shadows, hairline cards.",
    palette: { brand: "#111111", accent: "#E4572E", paper: "#FFFFFF", ink: "#111111", surface: "#F4F4F4", muted: "#5F5F5F" },
    fonts: { heading: SANS, body: SANS },
    radius: "0px", buttonRadius: "0px", shadow: "none",
    sectionPadding: "96px 0", headingTracking: "-0.03em",
    layout: { containerWidth: "980px", baseSize: "17px", h1Size: "40px", h2Size: "30px", h3Size: "20px", headingAlign: "left", headingWeight: "500", navSize: "14px", header: "plain", cardPadding: "32px", eyebrowTracking: "0.3em" },
  },
  {
    id: "warm-local",
    name: "Warm Local Business",
    description: "Friendly local layout: centred serif headings, rounded cards, soft shadows, generous spacing.",
    palette: { brand: "#A45A43", accent: "#7A7C46", paper: "#FDF8F1", ink: "#33231C", surface: "#F6EBDD", muted: "#7C6659" },
    fonts: { heading: SERIF, body: SANS },
    radius: "28px", buttonRadius: "999px", shadow: "soft",
    sectionPadding: "64px 0", headingTracking: "0em",
    layout: { containerWidth: "1120px", baseSize: "18px", h1Size: "54px", h2Size: "40px", h3Size: "26px", headingAlign: "center", headingWeight: "600", navSize: "16px", header: "plain", cardPadding: "30px", eyebrowTracking: "0.14em" },
  },
  {
    id: "dark-studio",
    name: "Dark Studio",
    description: "Dark layout: near-black canvas, left-aligned electric type, wide grid, glowing accent cards.",
    palette: { brand: "#2E7CF6", accent: "#B6F09C", paper: "#0B1220", ink: "#EAF1FF", surface: "#141E33", muted: "#9DB2D8" },
    fonts: { heading: SANS, body: SANS },
    radius: "16px", buttonRadius: "999px", shadow: "soft",
    sectionPadding: "72px 0", headingTracking: "-0.02em", dark: true,
    layout: { containerWidth: "1280px", baseSize: "18px", h1Size: "68px", h2Size: "44px", h3Size: "26px", headingAlign: "left", headingWeight: "800", navSize: "15px", header: "dark", cardPadding: "26px", eyebrowTracking: "0.18em" },
  },
  {
    id: "classic-corporate",
    name: "Classic Corporate",
    description: "Structured business layout: brand header bar, measured type scale, tidy bordered cards, compact rhythm.",
    palette: { brand: "#1D3A8F", accent: "#0E7C7B", paper: "#F8FAFC", ink: "#1E2A38", surface: "#EAF0F6", muted: "#5B6B7C" },
    fonts: { heading: SANS, body: SANS },
    radius: "8px", buttonRadius: "8px", shadow: "card",
    sectionPadding: "44px 0", headingTracking: "-0.015em",
    layout: { containerWidth: "1200px", baseSize: "17px", h1Size: "48px", h2Size: "36px", h3Size: "24px", headingAlign: "left", headingWeight: "700", navSize: "16px", header: "brand", cardPadding: "22px", eyebrowTracking: "0.1em" },
  },
];

/** Retired recolor-only themes (pre-3.20.1) map to the closest layout theme. */
export const RETIRED_THEME_MAP: Record<string, string> = {
  "studio-ink": "classic-corporate",
  "terracotta-warm": "warm-local",
  "forest-craft": "warm-local",
  "mono-minimal": "minimal-portfolio",
  "sunset-bold": "bold-commerce",
  "slate-professional": "classic-corporate",
  "blush-editorial": "editorial",
  "midnight-neon": "dark-studio",
};

export function resolveThemePreset(id: string): { preset: ThemePreset; migratedFrom: string | null } | null {
  const direct = THEME_PRESETS.find((p) => p.id === id);
  if (direct) return { preset: direct, migratedFrom: null };
  const mapped = RETIRED_THEME_MAP[id];
  const preset = mapped ? THEME_PRESETS.find((p) => p.id === mapped) : undefined;
  return preset ? { preset, migratedFrom: id } : null;
}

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
  /** Layout file → rewritten source, when layouts exist. */
  layoutSources: Record<string, string>;
  /** Page file → rewritten source (STYLE layout personality). */
  pageSources: Record<string, string>;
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
      prop("LETTERSPACING", preset.layout.eyebrowTracking),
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
      prop("PADDING", preset.layout.cardPadding),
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
 * Rewrite a page/layout STYLE block for a theme (spec 3.20.1):
 * layout structure, not only colour — container width, type
 * scale, heading alignment/weight, header treatment, nav size,
 * button shape — plus fonts and the theme class library merged
 * into STYLES when present. Content is never touched.
 */
function primaryFont(stack: string): string {
  return (stack.split(",")[0] ?? stack).trim().replace(/^'|'$/g, "");
}

export function themedStyleSource(
  source: string,
  preset: ThemePreset,
  palette: ThemePalette,
  themeClassDefs?: ClassDefNode[],
): string | null {
  const page = parse(source).ast?.page ?? null;
  const layoutFile = page?.style ? null : parseLayoutFile(source).layout;
  const style = page?.style ?? layoutFile?.style ?? null;
  const styles = page?.styles ?? layoutFile?.styles ?? null;
  if (style === null && page !== null) {
    // No STYLE block yet: the theme installs one after HEAD so
    // the layout personality applies to plain pages too.
    const L = preset.layout;
    const headerBg = L.header === "brand" ? palette.brand : L.header === "dark" ? "#0B1220" : palette.paper;
    const headerFg = L.header === "brand" ? palette.onBrand : L.header === "dark" ? "#EAF1FF" : palette.ink;
    const block = [
      "STYLE",
      `    BACKGROUND "${palette.paper}"`,
      `    COLOR "${palette.ink}"`,
      `    SIZE "${L.baseSize}"`,
      `    WIDTH "${L.containerWidth}"`,
      `    FONT "${escapeKelikString(primaryFont(preset.fonts.body))}"`,
      "    HEADER",
      `        BACKGROUND "${headerBg}"`,
      `        COLOR "${headerFg}"`,
      "    END",
      "    NAV",
      `        SIZE "${L.navSize}"`,
      "    END",
      "    H1",
      `        FONT "${escapeKelikString(primaryFont(preset.fonts.heading))}"`,
      `        SIZE "${L.h1Size}"`,
      `        ALIGN "${L.headingAlign}"`,
      `        WEIGHT "${L.headingWeight}"`,
      "    END",
      "    H2",
      `        FONT "${escapeKelikString(primaryFont(preset.fonts.heading))}"`,
      `        SIZE "${L.h2Size}"`,
      `        ALIGN "${L.headingAlign}"`,
      `        WEIGHT "${L.headingWeight}"`,
      "    END",
      "    H3",
      `        FONT "${escapeKelikString(primaryFont(preset.fonts.heading))}"`,
      `        SIZE "${L.h3Size}"`,
      "    END",
      "    LINK",
      `        COLOR "${palette.brand}"`,
      "    END",
      "    BUTTON",
      `        BACKGROUND "${palette.brand}"`,
      `        COLOR "${palette.onBrand}"`,
      `        RADIUS "${preset.buttonRadius}"`,
      "    END",
      "END STYLE",
      "",
    ].join("\n");
    const headEnd = page.head?.span.endLine ?? 1;
    const lines = source.split("\n");
    lines.splice(headEnd, 0, block);
    return lines.join("\n");
  }
  if (style === null && !styles) return null;
  const L = preset.layout;
  const edits: FixEdit[] = [];
  const setProp = (
    props: Prop[],
    name: string,
    value: string,
    insertAt: { line: number; column: number } | null,
  ): void => {
    const existing = props.find((p) => p.name === name);
    if (existing?.token) {
      // A TOKEN reference would override the literal; rewrite the line.
      edits.push({
        line: existing.span.line, column: existing.span.column,
        endLine: existing.span.endLine, endColumn: existing.span.endColumn,
        newText: `${name} "${escapeKelikString(value)}"`,
      });
    } else if (existing?.valueSpan) {
      edits.push({
        line: existing.valueSpan.line, column: existing.valueSpan.column,
        endLine: existing.valueSpan.endLine, endColumn: existing.valueSpan.endColumn,
        newText: `"${escapeKelikString(value)}"`,
      });
    } else if (insertAt) {
      edits.push({
        line: insertAt.line, column: insertAt.column,
        endLine: insertAt.line, endColumn: insertAt.column,
        newText: `    ${name} "${escapeKelikString(value)}"\n`,
      });
    }
  };

  if (style !== null) {
    const at = { line: style.span.line + 1, column: 1 };
    setProp(style.props, "BACKGROUND", palette.paper, at);
    setProp(style.props, "COLOR", palette.ink, at);
    setProp(style.props, "SIZE", L.baseSize, at);
    setProp(style.props, "WIDTH", L.containerWidth, at);
    setProp(style.props, "FONT", primaryFont(preset.fonts.body), at);
    const headerBg = L.header === "brand" ? palette.brand : L.header === "dark" ? "#0B1220" : palette.paper;
    const headerFg = L.header === "brand" ? palette.onBrand : L.header === "dark" ? "#EAF1FF" : palette.ink;
    for (const rule of style.rules) {
      const sel = rule.selector.toUpperCase();
      const rat = { line: rule.span.line + 1, column: 1 };
      if (sel === "H1" || sel === "H2" || sel === "H3") {
        setProp(rule.props, "FONT", primaryFont(preset.fonts.heading), rat);
        setProp(rule.props, "SIZE", sel === "H1" ? L.h1Size : sel === "H2" ? L.h2Size : L.h3Size, rat);
        setProp(rule.props, "ALIGN", L.headingAlign, rat);
        setProp(rule.props, "WEIGHT", L.headingWeight, rat);
        setProp(rule.props, "COLOR", palette.ink, rat);
      } else if (sel === "HEADER") {
        setProp(rule.props, "FONT", primaryFont(preset.fonts.heading), rat);
        setProp(rule.props, "BACKGROUND", headerBg, rat);
        setProp(rule.props, "COLOR", headerFg, rat);
        if (L.header === "border") setProp(rule.props, "BORDERBOTTOM", `2px solid ${palette.ink}`, rat);
      } else if (sel === "NAV") {
        setProp(rule.props, "SIZE", L.navSize, rat);
        setProp(rule.props, "COLOR", headerFg, rat);
      } else if (sel === "LINK") {
        setProp(rule.props, "COLOR", palette.brand, rat);
      } else if (sel === "BUTTON") {
        setProp(rule.props, "BACKGROUND", palette.brand, rat);
        setProp(rule.props, "COLOR", palette.onBrand, rat);
        setProp(rule.props, "RADIUS", preset.buttonRadius, rat);
      }
    }
  }
  if (themeClassDefs && styles) {
    const themeNames = new Set(themeClassDefs.map((c) => c.name));
    const kept = styles.classes.filter((c) => !themeNames.has(c.name));
    const span = styles.span;
    edits.push({
      line: span.line, column: span.column,
      endLine: span.endLine, endColumn: span.endColumn,
      newText: printStylesBlock([...themeClassDefs, ...kept]) + "\n",
    });
  }
  if (edits.length === 0) return null;
  return applyFixEdits(source, edits);
}

/** Back-compat wrapper: theme a layout file. */
export function themedLayoutSource(
  source: string,
  fonts: { heading: string; body: string },
  themeClassDefs?: ClassDefNode[],
): string | null {
  const preset = THEME_PRESETS[0] as ThemePreset;
  return themedStyleSource(source, { ...preset, fonts }, resolveThemePalette(preset.palette).palette, themeClassDefs);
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
    const themed = themedStyleSource(source, preset, palette, classDefs);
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

  const pageSources: Record<string, string> = {};
  for (const page of project.pages) {
    const source = files.read(page.file);
    if (source === null) continue;
    const themed = themedStyleSource(source, preset, palette, classDefs);
    if (themed !== null && themed !== source) pageSources[page.file] = themed;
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
    pageSources,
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
  const overlay: Record<string, string> = { ...plan.layoutSources, ...plan.pageSources };
  if (plan.stylesSource !== null) overlay[plan.stylesPath] = plan.stylesSource;
  const candidate: KelikProject = {
    ...project,
    tokens: { ...project.tokens, ...plan.tokens },
    styles: plan.setStylesPath ? plan.stylesPath : project.styles,
    theme: { id: plan.presetId, name: plan.presetName },
  };
  return { project: candidate, files: overlayProvider(files, overlay) };
}

/* ------------------------------------------------------------------ */
/* Theme import / export (spec 3.20.1)                                 */
/* ------------------------------------------------------------------ */

export interface ThemeManifest {
  kelikTheme: 1;
  name: string;
  description?: string;
  palette: { brand: string; accent: string; paper: string; ink: string; surface: string; muted: string };
  fonts: { heading: string; body: string };
  radius: string;
  buttonRadius: string;
  shadow: "soft" | "card" | "none";
  sectionPadding: string;
  headingTracking: string;
  dark?: boolean;
  layout: ThemePreset["layout"];
}

const PX = /^\d{1,4}px$/;
const PADDING = /^\d{1,3}px( (\d{1,3}px|0))?$/;
const EM = /^-?\d(\.\d+)?em$/;
const SAFE_FONT = /^[A-Za-z0-9 ,'"-]+$/;

function manifestError(message: string): never {
  throw new EditorError("KE-THEME", `That theme file was refused: ${message}`);
}

/** Validate an imported theme manifest. Unsafe content is rejected, never sanitised silently. */
export function validateThemeManifest(input: unknown): ThemePreset {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    manifestError("it is not a Kelik theme manifest (kelik-theme.json).");
  }
  const m = input as Record<string, unknown>;
  const raw = JSON.stringify(m);
  if (/<\s*script|javascript:|url\s*\(|expression\s*\(|@import/i.test(raw)) {
    manifestError("it contains script or external-resource references. Themes are design tokens only.");
  }
  if (m.kelikTheme !== 1) manifestError("missing \"kelikTheme\": 1.");
  const name = typeof m.name === "string" ? m.name.trim() : "";
  if (!name || name.length > 60) manifestError("give the theme a name (up to 60 characters).");
  const palette = (m.palette ?? {}) as Record<string, unknown>;
  for (const key of ["brand", "accent", "paper", "ink", "surface", "muted"]) {
    if (typeof palette[key] !== "string" || !isHexColour(palette[key] as string)) {
      manifestError(`palette.${key} must be a hex colour like #1D3A8F.`);
    }
  }
  const fonts = (m.fonts ?? {}) as Record<string, unknown>;
  for (const key of ["heading", "body"]) {
    const value = fonts[key];
    if (typeof value !== "string" || value.length > 120 || !SAFE_FONT.test(value)) {
      manifestError(`fonts.${key} must be a plain font stack.`);
    }
  }
  const layout = (m.layout ?? {}) as Record<string, unknown>;
  for (const key of ["containerWidth", "baseSize", "h1Size", "h2Size", "h3Size", "navSize", "cardPadding"]) {
    if (typeof layout[key] !== "string" || !PX.test(layout[key] as string)) {
      manifestError(`layout.${key} must be a pixel size like 1120px.`);
    }
  }
  if (layout.headingAlign !== "left" && layout.headingAlign !== "center") {
    manifestError("layout.headingAlign must be \"left\" or \"center\".");
  }
  if (!["plain", "brand", "dark", "border"].includes(String(layout.header))) {
    manifestError("layout.header must be plain, brand, dark or border.");
  }
  if (typeof layout.headingWeight !== "string" || !/^[1-9]00$/.test(layout.headingWeight)) {
    manifestError("layout.headingWeight must be 100-900.");
  }
  if (typeof layout.eyebrowTracking !== "string" || !EM.test(layout.eyebrowTracking)) {
    manifestError("layout.eyebrowTracking must be like 0.14em.");
  }
  if (typeof m.radius !== "string" || !PX.test(m.radius)) manifestError("radius must be a pixel size.");
  if (typeof m.buttonRadius !== "string" || !PX.test(m.buttonRadius)) manifestError("buttonRadius must be a pixel size.");
  if (!["soft", "card", "none"].includes(String(m.shadow))) manifestError("shadow must be soft, card or none.");
  if (typeof m.sectionPadding !== "string" || !PADDING.test(m.sectionPadding)) manifestError("sectionPadding must be like \"64px 0\" or \"64px\".");
  if (typeof m.headingTracking !== "string" || !EM.test(m.headingTracking)) manifestError("headingTracking must be like -0.01em.");
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "imported";
  return {
    id: `imported-${slug}`,
    name,
    description: typeof m.description === "string" ? m.description.slice(0, 200) : "Imported theme.",
    palette: palette as ThemePreset["palette"],
    fonts: fonts as ThemePreset["fonts"],
    radius: m.radius as string,
    buttonRadius: m.buttonRadius as string,
    shadow: m.shadow as ThemePreset["shadow"],
    sectionPadding: m.sectionPadding as string,
    headingTracking: m.headingTracking as string,
    dark: m.dark === true,
    layout: layout as ThemePreset["layout"],
  };
}

export function themeManifest(preset: ThemePreset): ThemeManifest {
  return {
    kelikTheme: 1,
    name: preset.name,
    description: preset.description,
    palette: preset.palette,
    fonts: preset.fonts,
    radius: preset.radius,
    buttonRadius: preset.buttonRadius,
    shadow: preset.shadow,
    sectionPadding: preset.sectionPadding,
    headingTracking: preset.headingTracking,
    dark: preset.dark === true,
    layout: preset.layout,
  };
}

/**
 * Read kelik-theme.json from a theme .zip (stored or deflated
 * entries). Any executable entry refuses the whole import.
 */
export function themeManifestFromZip(bytes: Buffer): unknown {
  let offset = 0;
  let manifest: string | null = null;
  while (offset + 30 <= bytes.length) {
    const signature = bytes.readUInt32LE(offset);
    if (signature !== 0x04034b50) break;
    const method = bytes.readUInt16LE(offset + 8);
    const compressedSize = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const dataStart = offset + 30 + nameLength + extraLength;
    const data = bytes.subarray(dataStart, dataStart + compressedSize);
    if (/\.(js|mjs|cjs|html?|php|exe|sh|bat|ps1)$/i.test(name) || name.includes("..")) {
      manifestError(`the zip contains "${name}". Theme zips may only carry kelik-theme.json and images.`);
    }
    if (/(^|\/)kelik-theme\.json$/i.test(name)) {
      manifest = (method === 8 ? inflateRawSync(data) : data).toString("utf8");
    }
    offset = dataStart + compressedSize;
  }
  if (manifest === null) manifestError("no kelik-theme.json found inside the zip.");
  try {
    return JSON.parse(manifest as string);
  } catch {
    return manifestError("kelik-theme.json is not valid JSON.");
  }
}
