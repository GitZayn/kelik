/**
 * Kelik Studio — Global styles / customizer (shared, browser-safe).
 *
 * One screen for the whole site's look: colours, fonts, heading
 * sizes, buttons, spacing and identity (site title, tagline,
 * logo). Applying writes plain Kelik STYLE props and element
 * rules into every page (or the shared layout) — the same
 * constructs themes use — so the result is ordinary source the
 * Builder, proofs and rollback already understand. Nothing is
 * injected at runtime.
 *
 * Contrast is checked before saving: a text/background pair
 * below WCAG AA 4.5:1 is reported in plain language so the
 * owner can fix it; the compiler's own contrast guarantee still
 * has the final say at publish.
 */

import { parse, parseLayoutFile } from "../parser.js";
import { contrastRatio } from "../proof.js";
import { escapeKelikString } from "../edit.js";
import type { Prop, StyleNode } from "../ast.js";
import { findBlocks, quoteKelik } from "./source-blocks.js";
import { applyGlobalCssToSource, globalCssFromSource, validateGlobalCss } from "../global-css.js";

export { applyGlobalCssToSource, globalCssFromSource };

export interface SiteIdentity {
  title: string;
  tagline: string;
  /** Logo image path/URL, e.g. "assets/logo.png". Empty = text brand. */
  logo: string;
  logoAlt: string;
}

/** One uploaded custom font file shipped with the site. */
export interface CustomFont {
  family: string;
  /** Site-relative path, e.g. "fonts/my-brand-700.woff2". */
  path: string;
  weight: number;
  style: "normal" | "italic";
}

export interface GlobalStyles {
  colours: {
    brand: string;
    accent: string;
    background: string;
    ink: string;
    surface: string;
    muted: string;
    onBrand: string;
  };
  fonts: { heading: string; body: string };
  /**
   * Uploaded custom fonts (Appearance → Customizer → Fonts).
   * Each gets a FONT declaration on every page, so the family
   * works as heading/body font and in classes/global CSS.
   * The font files themselves ship in fonts/ with the site.
   */
  customFonts: CustomFont[];
  /** Base text size, e.g. "17px". */
  baseSize: string;
  headingSizes: { h1: string; h2: string; h3: string };
  headingWeight: string;
  button: { background: string; colour: string; radius: string; padding: string };
  spacing: { containerWidth: string; sectionPadding: string };
  identity: SiteIdentity;
  /**
   * The owner's site-wide custom CSS (one place for the whole
   * website). Stamped as HEAD GLOBALCSS lines — layout HEAD
   * when the site has a layout, otherwise every page — and
   * emitted after Kelik's generated CSS, overriding the
   * default container/flex/col utilities. "" = none.
   */
  customCss: string;
}

export const GLOBAL_STYLES_DEFAULTS: GlobalStyles = {
  colours: {
    brand: "#0B3D66",
    accent: "#F59E0B",
    background: "#FFFFFF",
    ink: "#1F2937",
    surface: "#F5F8FC",
    muted: "#5B6B7C",
    onBrand: "#FFFFFF",
  },
  fonts: { heading: "Georgia", body: "Arial" },
  customFonts: [],
  baseSize: "17px",
  headingSizes: { h1: "44px", h2: "32px", h3: "22px" },
  headingWeight: "700",
  button: { background: "#0B3D66", colour: "#FFFFFF", radius: "999px", padding: "14px 28px" },
  spacing: { containerWidth: "1100px", sectionPadding: "64px 24px" },
  identity: { title: "", tagline: "", logo: "", logoAlt: "" },
  customCss: "",
};

/** Font choices offered in the customizer. `google` fonts get a
 * FONT declaration (with these weights) when applied; system
 * fonts need none. Uploaded custom fonts join the same picker
 * from GlobalStyles.customFonts. */
export const FONT_CHOICES: { name: string; kind: "system" | "google"; stack: string; weights: number[] }[] = [
  { name: "Arial", kind: "system", stack: "Arial, Helvetica, sans-serif", weights: [400, 700] },
  { name: "Georgia", kind: "system", stack: "Georgia, 'Times New Roman', serif", weights: [400, 700] },
  { name: "Verdana", kind: "system", stack: "Verdana, Geneva, sans-serif", weights: [400, 700] },
  { name: "Trebuchet MS", kind: "system", stack: "'Trebuchet MS', Verdana, sans-serif", weights: [400, 700] },
  { name: "Inter", kind: "google", stack: "Inter, Arial, sans-serif", weights: [400, 500, 600, 700, 800] },
  { name: "Poppins", kind: "google", stack: "Poppins, Arial, sans-serif", weights: [400, 500, 600, 700] },
  { name: "Montserrat", kind: "google", stack: "Montserrat, Arial, sans-serif", weights: [400, 500, 600, 700, 800] },
  { name: "Open Sans", kind: "google", stack: "'Open Sans', Arial, sans-serif", weights: [400, 600, 700] },
  { name: "Roboto", kind: "google", stack: "Roboto, Arial, sans-serif", weights: [400, 500, 700] },
  { name: "Lato", kind: "google", stack: "Lato, Arial, sans-serif", weights: [400, 700, 900] },
  { name: "Work Sans", kind: "google", stack: "'Work Sans', Arial, sans-serif", weights: [400, 500, 600, 700] },
  { name: "DM Sans", kind: "google", stack: "'DM Sans', Arial, sans-serif", weights: [400, 500, 700] },
  { name: "Lora", kind: "google", stack: "Lora, Georgia, serif", weights: [400, 500, 600, 700] },
  { name: "Playfair Display", kind: "google", stack: "'Playfair Display', Georgia, serif", weights: [400, 500, 600, 700, 800] },
  { name: "Merriweather", kind: "google", stack: "Merriweather, Georgia, serif", weights: [400, 700, 900] },
  { name: "Oswald", kind: "google", stack: "Oswald, Arial, sans-serif", weights: [400, 500, 600, 700] },
  { name: "Bebas Neue", kind: "google", stack: "'Bebas Neue', Arial, sans-serif", weights: [400] },
  { name: "Caveat", kind: "google", stack: "Caveat, cursive", weights: [400, 600, 700] },
];

const HEX = /^#[0-9a-fA-F]{6}$/;
const SIZE = /^\d+(?:\.\d+)?(?:px|rem|em|%)$/;
const SIZE_PAIR = /^\d+(?:\.\d+)?(?:px|rem|em|%)(?:\s+\d+(?:\.\d+)?(?:px|rem|em|%)){0,3}$/;
const SAFE_FONT = /^[A-Za-z0-9 ,'".-]+$/;

/** Plain-language validation. Empty array = safe to apply. */
export function validateGlobalStyles(styles: GlobalStyles): string[] {
  const problems: string[] = [];
  const colour = (label: string, value: string) => {
    if (!HEX.test(value.trim())) problems.push(`${label} must be a colour like #0B3D66.`);
  };
  colour("Brand colour", styles.colours.brand);
  colour("Accent colour", styles.colours.accent);
  colour("Background colour", styles.colours.background);
  colour("Text colour", styles.colours.ink);
  colour("Surface colour", styles.colours.surface);
  colour("Muted colour", styles.colours.muted);
  colour("Text-on-brand colour", styles.colours.onBrand);
  colour("Button background", styles.button.background);
  colour("Button text colour", styles.button.colour);
  for (const [label, value] of [
    ["Heading font", styles.fonts.heading],
    ["Body font", styles.fonts.body],
  ] as const) {
    if (value.trim() === "" || value.length > 80 || !SAFE_FONT.test(value)) {
      problems.push(`${label} must be a plain font name.`);
    }
  }
  const size = (label: string, value: string) => {
    if (!SIZE.test(value.trim())) problems.push(`${label} must be a size like 17px or 1.1rem.`);
  };
  size("Base text size", styles.baseSize);
  size("H1 size", styles.headingSizes.h1);
  size("H2 size", styles.headingSizes.h2);
  size("H3 size", styles.headingSizes.h3);
  size("Button radius", styles.button.radius);
  size("Content width", styles.spacing.containerWidth);
  if (!SIZE_PAIR.test(styles.button.padding.trim())) problems.push("Button padding must look like 14px 28px.");
  if (!SIZE_PAIR.test(styles.spacing.sectionPadding.trim())) problems.push("Section padding must look like 64px 24px.");
  if (!/^[1-9]00$/.test(styles.headingWeight.trim())) problems.push("Heading weight must be 400, 500, 600, 700, 800 or 900.");
  if (styles.identity.title.length > 120) problems.push("Site title is too long (120 characters max).");
  if (styles.identity.tagline.length > 200) problems.push("Tagline is too long (200 characters max).");
  if (styles.identity.logo !== "" && /^(javascript|data:text\/html):/i.test(styles.identity.logo.trim())) {
    problems.push("The logo address is not allowed.");
  }
  if (styles.identity.logo !== "" && styles.identity.logoAlt.trim() === "") {
    problems.push("Give the logo alt text so screen readers can describe it.");
  }
  const seenFonts = new Set<string>();
  for (const font of styles.customFonts ?? []) {
    if (!font || typeof font.family !== "string" || font.family.trim() === "" ||
        font.family.length > 60 || !/^[A-Za-z0-9][A-Za-z0-9 .'-]*$/.test(font.family.trim())) {
      problems.push("Custom font family must be a plain name like My Brand.");
      continue;
    }
    if (typeof font.path !== "string" ||
        !/^fonts\/[a-z0-9][a-z0-9-]*\.(woff2|woff|ttf|otf)$/.test(font.path)) {
      problems.push(`Custom font "${font.family}" must ship at a path like fonts/my-brand-700.woff2.`);
    }
    if (!Number.isInteger(font.weight) || font.weight < 100 || font.weight > 900 || font.weight % 100 !== 0) {
      problems.push(`Custom font "${font.family}" weight must be a hundred from 100 to 900.`);
    }
    if (font.style !== "normal" && font.style !== "italic") {
      problems.push(`Custom font "${font.family}" style must be normal or italic.`);
    }
    const key = `${font.family.toLowerCase()}|${font.weight}|${font.style}`;
    if (seenFonts.has(key)) problems.push(`Custom font "${font.family}" ${font.weight} ${font.style} is added twice.`);
    seenFonts.add(key);
  }
  problems.push(...validateGlobalCss(styles.customCss ?? ""));
  return problems;
}

/** WCAG AA contrast warnings for the pairs the customizer controls. */
export function globalStylesContrastWarnings(styles: GlobalStyles): string[] {
  const warnings: string[] = [];
  const pair = (label: string, fg: string, bg: string) => {
    if (!HEX.test(fg) || !HEX.test(bg)) return;
    const ratio = contrastRatio(fg, bg);
    if (ratio !== null && ratio < 4.5) {
      warnings.push(`${label} is hard to read (${ratio.toFixed(1)}:1, aim for 4.5:1 or more).`);
    }
  };
  pair("Body text on the background", styles.colours.ink, styles.colours.background);
  pair("Muted text on the background", styles.colours.muted, styles.colours.background);
  pair("Text on the brand colour", styles.colours.onBrand, styles.colours.brand);
  pair("Button text on the button background", styles.button.colour, styles.button.background);
  return warnings;
}

function propValue(props: Prop[], name: string): string | null {
  const prop = props.find((p) => p.name === name);
  return prop && typeof prop.value === "string" ? prop.value : null;
}

function styleOf(source: string): StyleNode | null {
  const page = parse(source).ast?.page ?? null;
  if (page?.style) return page.style;
  return parseLayoutFile(source).layout?.style ?? null;
}

/** Read the current global styles out of a page/layout source. */
export function globalStylesFromSource(source: string, fallback: GlobalStyles = GLOBAL_STYLES_DEFAULTS): GlobalStyles {
  const out: GlobalStyles = JSON.parse(JSON.stringify(fallback)) as GlobalStyles;
  const style = styleOf(source);
  if (!style) return out;
  const rule = (selector: string) => style.rules.find((r) => r.selector.toUpperCase() === selector)?.props ?? [];
  out.colours.background = propValue(style.props, "BACKGROUND") ?? out.colours.background;
  out.colours.ink = propValue(style.props, "COLOR") ?? out.colours.ink;
  out.baseSize = propValue(style.props, "SIZE") ?? out.baseSize;
  out.spacing.containerWidth = propValue(style.props, "WIDTH") ?? out.spacing.containerWidth;
  out.fonts.body = propValue(style.props, "FONT") ?? out.fonts.body;
  out.colours.brand = propValue(rule("LINK"), "COLOR") ?? propValue(rule("BUTTON"), "BACKGROUND") ?? out.colours.brand;
  out.button.background = propValue(rule("BUTTON"), "BACKGROUND") ?? out.button.background;
  out.button.colour = propValue(rule("BUTTON"), "COLOR") ?? out.button.colour;
  out.button.radius = propValue(rule("BUTTON"), "RADIUS") ?? out.button.radius;
  out.button.padding = propValue(rule("BUTTON"), "PADDING") ?? out.button.padding;
  out.fonts.heading = propValue(rule("H1"), "FONT") ?? out.fonts.heading;
  out.headingSizes.h1 = propValue(rule("H1"), "SIZE") ?? out.headingSizes.h1;
  out.headingSizes.h2 = propValue(rule("H2"), "SIZE") ?? out.headingSizes.h2;
  out.headingSizes.h3 = propValue(rule("H3"), "SIZE") ?? out.headingSizes.h3;
  out.headingWeight = propValue(rule("H1"), "WEIGHT") ?? out.headingWeight;
  out.colours.ink = propValue(rule("H1"), "COLOR") ?? out.colours.ink;
  out.spacing.sectionPadding = propValue(rule("SECTION"), "PADDING") ?? out.spacing.sectionPadding;
  out.colours.surface = propValue(rule("SECTION"), "BACKGROUND") ?? out.colours.surface;
  out.customCss = globalCssFromSource(source) || out.customCss;
  return out;
}

interface SpanEdit {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  newText: string;
}

function applySpanEdits(source: string, edits: SpanEdit[]): string {
  const lines = source.split("\n");
  const offset = (line: number, column: number): number => {
    let at = 0;
    for (let i = 0; i < line - 1; i += 1) at += (lines[i]?.length ?? 0) + 1;
    return at + column - 1;
  };
  const sorted = [...edits].sort((a, b) => offset(b.line, b.column) - offset(a.line, a.column));
  let out = source;
  for (const edit of sorted) {
    const start = offset(edit.line, edit.column);
    const end = offset(edit.endLine, edit.endColumn);
    out = out.slice(0, start) + edit.newText + out.slice(end);
  }
  return out;
}

function styleBlockText(styles: GlobalStyles): string {
  const c = styles.colours;
  return [
    "STYLE",
    `    BACKGROUND ${quoteKelik(c.background)}`,
    `    COLOR ${quoteKelik(c.ink)}`,
    `    SIZE ${quoteKelik(styles.baseSize)}`,
    `    WIDTH ${quoteKelik(styles.spacing.containerWidth)}`,
    `    FONT ${quoteKelik(styles.fonts.body)}`,
    "    H1",
    `        FONT ${quoteKelik(styles.fonts.heading)}`,
    `        SIZE ${quoteKelik(styles.headingSizes.h1)}`,
    `        WEIGHT ${quoteKelik(styles.headingWeight)}`,
    `        COLOR ${quoteKelik(c.ink)}`,
    "    END",
    "    H2",
    `        FONT ${quoteKelik(styles.fonts.heading)}`,
    `        SIZE ${quoteKelik(styles.headingSizes.h2)}`,
    `        WEIGHT ${quoteKelik(styles.headingWeight)}`,
    `        COLOR ${quoteKelik(c.ink)}`,
    "    END",
    "    H3",
    `        FONT ${quoteKelik(styles.fonts.heading)}`,
    `        SIZE ${quoteKelik(styles.headingSizes.h3)}`,
    `        WEIGHT ${quoteKelik(styles.headingWeight)}`,
    `        COLOR ${quoteKelik(c.ink)}`,
    "    END",
    "    LINK",
    `        COLOR ${quoteKelik(c.brand)}`,
    "    END",
    "    BUTTON",
    `        BACKGROUND ${quoteKelik(styles.button.background)}`,
    `        COLOR ${quoteKelik(styles.button.colour)}`,
    `        RADIUS ${quoteKelik(styles.button.radius)}`,
    `        PADDING ${quoteKelik(styles.button.padding)}`,
    "    END",
    "    SECTION",
    `        PADDING ${quoteKelik(styles.spacing.sectionPadding)}`,
    "    END",
    "END STYLE",
  ].join("\n");
}

/**
 * Apply global styles to one page/layout source. Existing STYLE
 * props and rules are updated in place; missing rules are added;
 * a missing STYLE block is created after HEAD. Identity: the
 * logo is placed in the HEADER (replacing the first header
 * image) and the site title replaces the header brand text —
 * each only when that part exists, with a note when skipped.
 */
export function applyGlobalStylesToSource(
  source: string,
  styles: GlobalStyles,
): { source: string; notes: string[] } {
  const problems = validateGlobalStyles(styles);
  if (problems.length > 0) throw new Error(problems[0]);
  const notes: string[] = [];
  const c = styles.colours;
  const style = styleOf(source);
  let out: string;

  if (!style) {
    const lines = source.split("\n");
    const headEnd = lines.findIndex((l) => /^\s*END HEAD\s*$/.test(l));
    const opener = lines.findIndex((l) => /^\s*(PAGE|LAYOUT)\b/.test(l));
    const at = headEnd !== -1 ? headEnd + 1 : opener + 1;
    lines.splice(at, 0, styleBlockText(styles), "");
    out = lines.join("\n");
  } else {
    const edits: SpanEdit[] = [];
    const inserts: string[] = [];
    const setProp = (props: Prop[], name: string, value: string, insertLine: number, indent: string) => {
      const existing = props.find((p) => p.name === name);
      if (existing?.token) {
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
      } else {
        edits.push({
          line: insertLine, column: 1, endLine: insertLine, endColumn: 1,
          newText: `${indent}${name} ${quoteKelik(value)}\n`,
        });
      }
    };
    const globalAt = style.span.line + 1;
    setProp(style.props, "BACKGROUND", c.background, globalAt, "    ");
    setProp(style.props, "COLOR", c.ink, globalAt, "    ");
    setProp(style.props, "SIZE", styles.baseSize, globalAt, "    ");
    setProp(style.props, "WIDTH", styles.spacing.containerWidth, globalAt, "    ");
    setProp(style.props, "FONT", styles.fonts.body, globalAt, "    ");

    const wantedRules: Record<string, [string, string][]> = {
      H1: [["FONT", styles.fonts.heading], ["SIZE", styles.headingSizes.h1], ["WEIGHT", styles.headingWeight], ["COLOR", c.ink]],
      H2: [["FONT", styles.fonts.heading], ["SIZE", styles.headingSizes.h2], ["WEIGHT", styles.headingWeight], ["COLOR", c.ink]],
      H3: [["FONT", styles.fonts.heading], ["SIZE", styles.headingSizes.h3], ["WEIGHT", styles.headingWeight], ["COLOR", c.ink]],
      LINK: [["COLOR", c.brand]],
      BUTTON: [["BACKGROUND", styles.button.background], ["COLOR", styles.button.colour], ["RADIUS", styles.button.radius], ["PADDING", styles.button.padding]],
      SECTION: [["PADDING", styles.spacing.sectionPadding]],
    };
    for (const [selector, props] of Object.entries(wantedRules)) {
      const rule = style.rules.find((r) => r.selector.toUpperCase() === selector);
      if (!rule) {
        inserts.push(
          `    ${selector}`,
          ...props.map(([n, v]) => `        ${n} ${quoteKelik(v)}`),
          "    END",
        );
        continue;
      }
      for (const [name, value] of props) setProp(rule.props, name, value, rule.span.line + 1, "        ");
    }
    out = applySpanEdits(source, edits);
    if (inserts.length > 0) {
      const lines = out.split("\n");
      const endAt = lines.findIndex((l) => /^\s*END STYLE\s*$/.test(l));
      if (endAt !== -1) {
        lines.splice(endAt, 0, ...inserts);
        out = lines.join("\n");
      }
    }
  }

  // Font declarations: Google fonts load from Google, uploaded
  // custom fonts load from fonts/ shipped with the site. Every
  // custom font is declared (not only heading/body) so classes
  // and global CSS can use the family anywhere. Existing
  // declarations for these families are replaced, never doubled.
  const declarations: { family: string; lines: string[]; note?: string }[] = [];
  for (const fontName of new Set([styles.fonts.heading, styles.fonts.body])) {
    const choice = FONT_CHOICES.find((f) => f.name === fontName);
    if (!choice || choice.kind !== "google") continue;
    declarations.push({
      family: fontName,
      lines: [
        `FONT ${quoteKelik(fontName)}`,
        `    SOURCE ${quoteKelik(`google:${fontName}:${choice.weights.join(",")}`)}`,
        "END FONT",
      ],
      note: `${fontName} loads from Google Fonts — that adds one external request per page.`,
    });
  }
  for (const font of styles.customFonts ?? []) {
    declarations.push({
      family: font.family,
      lines: [
        `FONT ${quoteKelik(font.family)}`,
        `    SOURCE ${quoteKelik(font.path)}`,
        `    WEIGHT ${quoteKelik(String(font.weight))}`,
        ...(font.style === "italic" ? [`    STYLE ${quoteKelik("italic")}`] : []),
        "END FONT",
      ],
    });
  }
  {
    const families = new Set(declarations.map((d) => d.family.toLowerCase()));
    const kept: string[] = [];
    const lines = out.split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      const header = /^FONT\s+"([^"]+)"\s*$/.exec(lines[i] as string);
      // Replace declarations for declared families, and clear
      // stale uploaded-font declarations (SOURCE fonts/…) whose
      // font was removed from the customizer.
      let staleUpload = false;
      if (header && !families.has((header[1] as string).toLowerCase())) {
        for (let j = i + 1; j < lines.length && !/^\s*END\b/.test(lines[j] as string); j += 1) {
          if (/^\s*SOURCE\s+"fonts\//.test(lines[j] as string)) staleUpload = true;
        }
      }
      if (header && (families.has((header[1] as string).toLowerCase()) || staleUpload)) {
        while (i < lines.length && !/^\s*END\b/.test(lines[i] as string)) i += 1;
        if (lines[i + 1] === "") i += 1;
        continue;
      }
      kept.push(lines[i] as string);
    }
    const bodyAt = kept.findIndex((l) => /^\s*BODY\s*$/.test(l));
    const at = bodyAt === -1 ? kept.length : bodyAt;
    kept.splice(at, 0, ...declarations.flatMap((d) => [...d.lines, ""]));
    out = kept.join("\n");
    for (const d of declarations) if (d.note) notes.push(d.note);
  }

  // Identity: logo + brand title inside the HEADER, when present.
  const identity = styles.identity;
  if (identity.logo.trim() !== "" || identity.title.trim() !== "") {
    const header = findBlocks(out, "HEADER")[0];
    if (!header) {
      notes.push("No header on this page, so the logo/site title was not placed here.");
    } else {
      const lines = out.split("\n");
      const headerLines = lines.slice(header.start, header.end + 1);
      if (identity.logo.trim() !== "") {
        const imageAt = headerLines.findIndex((l) => /^\s*IMAGE\s*$/.test(l));
        const imageBlock = [
          `${header.indent}    IMAGE`,
          `${header.indent}        SOURCE ${quoteKelik(identity.logo.trim())}`,
          `${header.indent}        ALT ${quoteKelik(identity.logoAlt.trim())}`,
          `${header.indent}    END`,
        ];
        if (imageAt !== -1) {
          // Replace the existing header image block.
          let depth = 0;
          let imageEnd = imageAt;
          for (let i = imageAt; i < headerLines.length; i += 1) {
            if (/^\s*END\b/.test(headerLines[i] as string)) {
              depth -= 1;
              if (depth === 0) { imageEnd = i; break; }
            } else if (/^\s*[A-Z][A-Z0-9]*\s*$/.test(headerLines[i] as string)) {
              depth += 1;
            }
          }
          headerLines.splice(imageAt, imageEnd - imageAt + 1, ...imageBlock);
        } else {
          headerLines.splice(1, 0, ...imageBlock);
        }
      }
      if (identity.title.trim() !== "") {
        const textAt = headerLines.findIndex((l) => /^\s*TEXT\s+"/.test(l));
        if (textAt !== -1) {
          const indent = /^(\s*)/.exec(headerLines[textAt] as string)?.[1] ?? "        ";
          headerLines[textAt] = `${indent}TEXT ${quoteKelik(identity.title.trim())}`;
        } else if (identity.logo.trim() === "") {
          headerLines.splice(1, 0, `${header.indent}    TEXT ${quoteKelik(identity.title.trim())}`);
        }
      }
      lines.splice(header.start, header.end - header.start + 1, ...headerLines);
      out = lines.join("\n");
    }
  }

  // Site-wide custom CSS stamps into HEAD (empty clears a
  // previous stamp), so one save updates every compiled page
  // and the Builder canvas preview together.
  out = applyGlobalCssToSource(out, styles.customCss ?? "");

  return { source: out, notes };
}

/** Coerce untrusted JSON into GlobalStyles (defaults fill gaps). */
export function parseGlobalStyles(value: unknown): GlobalStyles {
  const out: GlobalStyles = JSON.parse(JSON.stringify(GLOBAL_STYLES_DEFAULTS)) as GlobalStyles;
  if (value === null || typeof value !== "object") return out;
  const merge = (target: Record<string, unknown>, source: unknown) => {
    if (source === null || typeof source !== "object") return;
    for (const [key, v] of Object.entries(source as Record<string, unknown>)) {
      if (typeof v === "string" && key in target) target[key] = v.slice(0, 300);
      else if (v !== null && typeof v === "object" && target[key] !== null && typeof target[key] === "object") {
        merge(target[key] as Record<string, unknown>, v);
      }
    }
  };
  merge(out as unknown as Record<string, unknown>, value);
  // customCss is a stylesheet, not a 300-char field: keep it
  // whole (validateGlobalCss enforces the real cap on save).
  const rawFonts = (value as Record<string, unknown>).customFonts;
  out.customFonts = Array.isArray(rawFonts)
    ? rawFonts.slice(0, 24).flatMap((f) => {
        if (f === null || typeof f !== "object") return [];
        const r = f as Record<string, unknown>;
        return [{
          family: typeof r.family === "string" ? r.family.slice(0, 60) : "",
          path: typeof r.path === "string" ? r.path.slice(0, 160) : "",
          weight: typeof r.weight === "number" ? r.weight : 400,
          style: r.style === "italic" ? "italic" as const : "normal" as const,
        }];
      })
    : [];
  const rawCss = (value as Record<string, unknown>).customCss;
  out.customCss = typeof rawCss === "string" ? rawCss : "";
  return out;
}

