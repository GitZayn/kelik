/**
 * Kelik Studio — theme library model (pure, browser-safe):
 * install/upload validation, child themes, preview and
 * activation over the existing theme presets (themes.ts).
 *
 * A theme is design tokens only — palette, fonts, radii,
 * spacing, layout personality. Uploads are validated here so
 * both Studios can refuse an unsafe package before anything is
 * stored; the server re-validates with themes.ts
 * (validateThemeManifest / themeManifestFromZip) on install,
 * and applying a theme still goes through the normal draft →
 * build → proof gate. Nothing in a theme can run code.
 *
 * State is one JSON shape kept with the website (its own
 * database / local store): which theme is active, uploaded
 * themes, and child themes. Built-in presets are passed in by
 * the caller (THEME_PRESETS) so this module stays browser-safe
 * — themes.ts itself reads zip bytes and is server-side.
 */

import type { ThemeManifest, ThemePreset, ThemeStructure } from "./themes.js";

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

export interface ThemeOverrides {
  palette?: Partial<ThemePreset["palette"]>;
  fonts?: Partial<ThemePreset["fonts"]>;
  radius?: string;
  buttonRadius?: string;
  shadow?: ThemePreset["shadow"];
  sectionPadding?: string;
  headingTracking?: string;
  dark?: boolean;
  layout?: Partial<ThemePreset["layout"]>;
  structure?: Partial<ThemeStructure>;
}

export interface ChildTheme {
  id: string;
  name: string;
  description?: string;
  /** Built-in, uploaded, or another child theme's id. */
  parentId: string;
  overrides: ThemeOverrides;
  createdAt: string;
}

export interface ThemeLibraryState {
  version: 1;
  activeId: string;
  /** Uploaded themes, already validated into presets. */
  uploaded: ThemePreset[];
  children: ChildTheme[];
}

export function emptyThemeLibrary(activeId: string): ThemeLibraryState {
  return { version: 1, activeId, uploaded: [], children: [] };
}

export type ThemeSource = "built-in" | "uploaded" | "child";

export interface LibraryTheme {
  id: string;
  name: string;
  description: string;
  source: ThemeSource;
  parentId?: string;
  active: boolean;
}

function cloneState(state: ThemeLibraryState): ThemeLibraryState {
  return JSON.parse(JSON.stringify(state)) as ThemeLibraryState;
}

/** Every theme in the library, built-ins first. */
export function listThemes(state: ThemeLibraryState, builtIns: ThemePreset[]): LibraryTheme[] {
  return [
    ...builtIns.map((p) => ({
      id: p.id, name: p.name, description: p.description,
      source: "built-in" as const, active: state.activeId === p.id,
    })),
    ...state.uploaded.map((p) => ({
      id: p.id, name: p.name, description: p.description,
      source: "uploaded" as const, active: state.activeId === p.id,
    })),
    ...state.children.map((c) => ({
      id: c.id, name: c.name,
      description: c.description ?? `Child of ${c.parentId} with your own adjustments.`,
      source: "child" as const, parentId: c.parentId, active: state.activeId === c.id,
    })),
  ];
}

function isChild(state: ThemeLibraryState, id: string): ChildTheme | undefined {
  return state.children.find((c) => c.id === id);
}

/**
 * Resolve any theme id to a full preset: a child theme is its
 * parent (recursively) with the child's overrides merged on
 * top. Loops and missing parents are refused in plain words.
 */
export function resolveTheme(
  state: ThemeLibraryState,
  builtIns: ThemePreset[],
  id: string,
): ThemePreset {
  const seen = new Set<string>();
  const resolve = (themeId: string): ThemePreset => {
    if (seen.has(themeId)) {
      throw new Error(`Theme "${themeId}" is its own ancestor — child themes cannot form a loop.`);
    }
    seen.add(themeId);
    const child = isChild(state, themeId);
    if (child) {
      const parent = resolve(child.parentId);
      const o = child.overrides;
      return {
        ...parent,
        id: child.id,
        name: child.name,
        description: child.description ?? parent.description,
        palette: { ...parent.palette, ...(o.palette ?? {}) },
        fonts: { ...parent.fonts, ...(o.fonts ?? {}) },
        radius: o.radius ?? parent.radius,
        buttonRadius: o.buttonRadius ?? parent.buttonRadius,
        shadow: o.shadow ?? parent.shadow,
        sectionPadding: o.sectionPadding ?? parent.sectionPadding,
        headingTracking: o.headingTracking ?? parent.headingTracking,
        dark: o.dark ?? parent.dark,
        layout: { ...parent.layout, ...(o.layout ?? {}) },
        ...(parent.structure || o.structure
          ? {
              structure: {
                ...(parent.structure as ThemeStructure),
                ...(o.structure ?? {}),
                hero: { ...(parent.structure?.hero as ThemeStructure["hero"]), ...(o.structure?.hero ?? {}) },
                header: { ...(parent.structure?.header as ThemeStructure["header"]), ...(o.structure?.header ?? {}) },
                footer: { ...(parent.structure?.footer as ThemeStructure["footer"]), ...(o.structure?.footer ?? {}) },
                image: { ...(parent.structure?.image as ThemeStructure["image"]), ...(o.structure?.image ?? {}) },
                typography: { ...(parent.structure?.typography as ThemeStructure["typography"]), ...(o.structure?.typography ?? {}) },
                shop: { ...(parent.structure?.shop as ThemeStructure["shop"]), ...(o.structure?.shop ?? {}) },
                blog: { ...(parent.structure?.blog as ThemeStructure["blog"]), ...(o.structure?.blog ?? {}) },
                homepageSections: o.structure?.homepageSections ?? parent.structure?.homepageSections ?? ["hero", "services", "reviews", "cta"],
              },
            }
          : {}),
      };
    }
    const preset =
      builtIns.find((p) => p.id === themeId) ??
      state.uploaded.find((p) => p.id === themeId);
    if (!preset) {
      throw new Error(`Theme "${themeId}" is not in this site's library.`);
    }
    return JSON.parse(JSON.stringify(preset)) as ThemePreset;
  };
  return resolve(id);
}

/* ------------------------------------------------------------------ */
/* Upload validation                                                   */
/* ------------------------------------------------------------------ */

const PX = /^\d{1,4}px$/;
const PADDING = /^\d{1,3}px( (\d{1,3}px|0))?$/;
const EM = /^-?\d(\.\d+)?em$/;
const SAFE_FONT = /^[A-Za-z0-9 ,'"-]+$/;
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const EXECUTABLE = /\.(js|mjs|cjs|html?|php|exe|sh|bat|ps1)$/i;

export interface ThemeUploadFile {
  name: string;
  bytes?: number;
}

export interface ThemeUpload {
  /** Parsed kelik-theme.json contents. */
  manifest: unknown;
  /** Zip entry listing, when the upload was a .zip. */
  files?: ThemeUploadFile[];
}

export const THEME_UPLOAD_LIMITS = { maxFiles: 50, maxBytes: 5 * 1024 * 1024 };

/**
 * Validate an uploaded theme (manifest + optional zip listing)
 * with the same rules themes.ts enforces server-side. Returns
 * plain-language problems; an empty list means installable.
 * Unsafe content is refused, never silently cleaned.
 */
export function validateThemeUpload(upload: ThemeUpload): string[] {
  const problems: string[] = [];
  const files = upload.files ?? [];
  if (files.length > THEME_UPLOAD_LIMITS.maxFiles) {
    problems.push(`That package has ${files.length} files — a theme may carry at most ${THEME_UPLOAD_LIMITS.maxFiles}.`);
  }
  const totalBytes = files.reduce((sum, f) => sum + (f.bytes ?? 0), 0);
  if (totalBytes > THEME_UPLOAD_LIMITS.maxBytes) {
    problems.push("That theme package is too large (5 MB at most). Themes are design tokens plus a few images.");
  }
  for (const file of files) {
    if (file.name.includes("..") || file.name.startsWith("/") || file.name.includes("\\")) {
      problems.push(`The package contains an unsafe path "${file.name}" and was refused.`);
    } else if (EXECUTABLE.test(file.name)) {
      problems.push(
        `The package contains "${file.name}". Theme packages may only carry kelik-theme.json and images — ` +
        "anything that can run code or markup is refused.",
      );
    }
  }
  if (files.length > 0 && !files.some((f) => /(^|\/)kelik-theme\.json$/i.test(f.name))) {
    problems.push("No kelik-theme.json found inside the package, so it is not a Kelik theme.");
  }

  const m = upload.manifest;
  if (m === null || typeof m !== "object" || Array.isArray(m)) {
    problems.push("That theme file is not a Kelik theme manifest (kelik-theme.json).");
    return problems;
  }
  const raw = JSON.stringify(m);
  if (/<\s*script|javascript:|url\s*\(|expression\s*\(|@import/i.test(raw)) {
    problems.push("The manifest contains script or external-resource references. Themes are design tokens only.");
  }
  const manifest = m as Record<string, unknown>;
  if (manifest.kelikTheme !== 1) problems.push('The manifest is missing "kelikTheme": 1.');
  const name = typeof manifest.name === "string" ? manifest.name.trim() : "";
  if (!name || name.length > 60) problems.push("Give the theme a name (up to 60 characters).");
  const palette = (manifest.palette ?? {}) as Record<string, unknown>;
  for (const key of ["brand", "accent", "paper", "ink", "surface", "muted"]) {
    if (typeof palette[key] !== "string" || !HEX.test(palette[key] as string)) {
      problems.push(`palette.${key} must be a hex colour like #1D3A8F.`);
    }
  }
  const fonts = (manifest.fonts ?? {}) as Record<string, unknown>;
  for (const key of ["heading", "body"]) {
    const value = fonts[key];
    if (typeof value !== "string" || value.length > 120 || !SAFE_FONT.test(value)) {
      problems.push(`fonts.${key} must be a plain font stack.`);
    }
  }
  const layout = (manifest.layout ?? {}) as Record<string, unknown>;
  for (const key of ["containerWidth", "baseSize", "h1Size", "h2Size", "h3Size", "navSize", "cardPadding"]) {
    if (typeof layout[key] !== "string" || !PX.test(layout[key] as string)) {
      problems.push(`layout.${key} must be a pixel size like 1120px.`);
    }
  }
  if (layout.headingAlign !== "left" && layout.headingAlign !== "center") {
    problems.push('layout.headingAlign must be "left" or "center".');
  }
  if (!["plain", "brand", "dark", "border"].includes(String(layout.header))) {
    problems.push("layout.header must be plain, brand, dark or border.");
  }
  if (typeof layout.headingWeight !== "string" || !/^[1-9]00$/.test(layout.headingWeight)) {
    problems.push("layout.headingWeight must be 100-900.");
  }
  if (typeof layout.eyebrowTracking !== "string" || !EM.test(layout.eyebrowTracking)) {
    problems.push("layout.eyebrowTracking must be like 0.14em.");
  }
  if (typeof manifest.radius !== "string" || !PX.test(manifest.radius)) {
    problems.push("radius must be a pixel size.");
  }
  if (typeof manifest.buttonRadius !== "string" || !PX.test(manifest.buttonRadius)) {
    problems.push("buttonRadius must be a pixel size.");
  }
  if (!["soft", "card", "none"].includes(String(manifest.shadow))) {
    problems.push("shadow must be soft, card or none.");
  }
  if (typeof manifest.sectionPadding !== "string" || !PADDING.test(manifest.sectionPadding)) {
    problems.push('sectionPadding must be like "64px 0" or "64px".');
  }
  if (typeof manifest.headingTracking !== "string" || !EM.test(manifest.headingTracking)) {
    problems.push("headingTracking must be like -0.01em.");
  }
  if (manifest.structure !== undefined) {
    const st = manifest.structure as Record<string, unknown>;
    const sections = st?.homepageSections;
    if (st === null || typeof st !== "object" || Array.isArray(st) ||
        !Array.isArray(sections) || sections.length < 3 || sections.length > 8 ||
        sections.some((x) => typeof x !== "string" || !/^[a-z0-9-]{2,40}$/.test(x))) {
      problems.push("structure.homepageSections must be 3-8 section slugs.");
    }
    for (const key of ["hero", "header", "footer", "image", "typography", "shop", "blog"]) {
      const v = st?.[key];
      if (v === null || typeof v !== "object" || Array.isArray(v)) {
        problems.push(`structure.${key} is missing — a complete theme defines hero, header, footer, image, typography, shop and blog.`);
      }
    }
  }
  return problems;
}

function presetFromManifest(manifest: ThemeManifest): ThemePreset {
  const slug =
    manifest.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "imported";
  return {
    id: `imported-${slug}`,
    name: manifest.name,
    description: manifest.description?.slice(0, 200) ?? "Imported theme.",
    palette: { ...manifest.palette },
    fonts: { ...manifest.fonts },
    radius: manifest.radius,
    buttonRadius: manifest.buttonRadius,
    shadow: manifest.shadow,
    sectionPadding: manifest.sectionPadding,
    headingTracking: manifest.headingTracking,
    dark: manifest.dark === true,
    layout: { ...manifest.layout },
    ...(manifest.structure ? { structure: JSON.parse(JSON.stringify(manifest.structure)) as ThemeStructure } : {}),
  };
}

/**
 * Install an uploaded theme into the library. Refused whole
 * when validation fails; a name clash gets a numbered id
 * rather than overwriting the theme already installed.
 * Installing does not activate.
 */
export function installTheme(
  state: ThemeLibraryState,
  builtIns: ThemePreset[],
  upload: ThemeUpload,
): { state: ThemeLibraryState; theme: ThemePreset } {
  const problems = validateThemeUpload(upload);
  if (problems.length > 0) {
    throw new Error(`That theme was refused: ${problems.join(" ")}`);
  }
  const preset = presetFromManifest(upload.manifest as ThemeManifest);
  const taken = new Set(listThemes(state, builtIns).map((t) => t.id));
  if (taken.has(preset.id)) {
    for (let n = 2; ; n += 1) {
      const candidate = `${preset.id}-${n}`;
      if (!taken.has(candidate)) {
        preset.id = candidate;
        break;
      }
    }
  }
  const next = cloneState(state);
  next.uploaded.push(preset);
  return { state: next, theme: preset };
}

/* ------------------------------------------------------------------ */
/* Child themes                                                        */
/* ------------------------------------------------------------------ */

export function validateThemeOverrides(overrides: ThemeOverrides): string[] {
  const problems: string[] = [];
  for (const [key, value] of Object.entries(overrides.palette ?? {})) {
    if (value !== undefined && !HEX.test(value)) {
      problems.push(`palette.${key} must be a hex colour like #1D3A8F.`);
    }
  }
  for (const [key, value] of Object.entries(overrides.fonts ?? {})) {
    if (value !== undefined && (value.length > 120 || !SAFE_FONT.test(value))) {
      problems.push(`fonts.${key} must be a plain font stack.`);
    }
  }
  if (overrides.radius !== undefined && !PX.test(overrides.radius)) {
    problems.push("radius must be a pixel size.");
  }
  if (overrides.buttonRadius !== undefined && !PX.test(overrides.buttonRadius)) {
    problems.push("buttonRadius must be a pixel size.");
  }
  if (overrides.sectionPadding !== undefined && !PADDING.test(overrides.sectionPadding)) {
    problems.push('sectionPadding must be like "64px 0" or "64px".');
  }
  if (overrides.headingTracking !== undefined && !EM.test(overrides.headingTracking)) {
    problems.push("headingTracking must be like -0.01em.");
  }
  for (const key of ["containerWidth", "baseSize", "h1Size", "h2Size", "h3Size", "navSize", "cardPadding"] as const) {
    const value = overrides.layout?.[key];
    if (value !== undefined && !PX.test(value)) {
      problems.push(`layout.${key} must be a pixel size like 1120px.`);
    }
  }
  return problems;
}

export function createChildTheme(
  state: ThemeLibraryState,
  builtIns: ThemePreset[],
  input: { name: string; parentId: string; overrides?: ThemeOverrides; description?: string },
  options: { now?: Date; id?: string } = {},
): { state: ThemeLibraryState; child: ChildTheme } {
  const name = input.name.trim();
  if (!name || name.length > 60) {
    throw new Error("Give the child theme a name (up to 60 characters).");
  }
  // Parent must resolve (also catches a missing parent).
  resolveTheme(state, builtIns, input.parentId);
  const problems = validateThemeOverrides(input.overrides ?? {});
  if (problems.length > 0) throw new Error(problems.join(" "));
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "child";
  const taken = new Set(listThemes(state, builtIns).map((t) => t.id));
  let id = options.id ?? `child-${slug}`;
  if (taken.has(id)) {
    for (let n = 2; ; n += 1) {
      const candidate = `${id}-${n}`;
      if (!taken.has(candidate)) {
        id = candidate;
        break;
      }
    }
  }
  const child: ChildTheme = {
    id,
    name,
    description: input.description,
    parentId: input.parentId,
    overrides: JSON.parse(JSON.stringify(input.overrides ?? {})) as ThemeOverrides,
    createdAt: (options.now ?? new Date()).toISOString(),
  };
  const next = cloneState(state);
  next.children.push(child);
  return { state: next, child };
}

export function updateChildTheme(
  state: ThemeLibraryState,
  builtIns: ThemePreset[],
  id: string,
  overrides: ThemeOverrides,
): ThemeLibraryState {
  const child = isChild(state, id);
  if (!child) throw new Error(`"${id}" is not a child theme in this library.`);
  const problems = validateThemeOverrides(overrides);
  if (problems.length > 0) throw new Error(problems.join(" "));
  const next = cloneState(state);
  const target = next.children.find((c) => c.id === id) as ChildTheme;
  target.overrides = JSON.parse(JSON.stringify(overrides)) as ThemeOverrides;
  resolveTheme(next, builtIns, id); // still resolves after the edit
  return next;
}

/** Delete an uploaded/child theme. Active themes and parents refuse. */
export function deleteTheme(state: ThemeLibraryState, id: string): ThemeLibraryState {
  if (state.activeId === id) {
    throw new Error("That theme is active. Activate another theme first, then delete this one.");
  }
  const dependents = state.children.filter((c) => c.parentId === id);
  if (dependents.length > 0) {
    throw new Error(
      `Child theme${dependents.length === 1 ? "" : "s"} ${dependents.map((c) => `"${c.name}"`).join(", ")} ` +
      `depend${dependents.length === 1 ? "s" : ""} on this theme. Delete the child first.`,
    );
  }
  const next = cloneState(state);
  const before = next.uploaded.length + next.children.length;
  next.uploaded = next.uploaded.filter((p) => p.id !== id);
  next.children = next.children.filter((c) => c.id !== id);
  if (next.uploaded.length + next.children.length === before) {
    throw new Error(`Theme "${id}" is built in or not in this library, so it cannot be deleted here.`);
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Diff, preview, activation                                           */
/* ------------------------------------------------------------------ */

export interface ThemeDiffEntry {
  path: string;
  from: string;
  to: string;
}

function flattenPreset(preset: ThemePreset): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (value: unknown, path: string) => {
    if (value !== null && typeof value === "object") {
      for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
        walk(v, path ? `${path}.${key}` : key);
      }
    } else if (path !== "id" && path !== "name" && path !== "description") {
      out[path] = String(value ?? "");
    }
  };
  walk(preset, "");
  return out;
}

/** Token-by-token differences between two resolved themes. */
export function diffThemes(from: ThemePreset, to: ThemePreset): ThemeDiffEntry[] {
  const a = flattenPreset(from);
  const b = flattenPreset(to);
  const paths = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return paths
    .filter((path) => a[path] !== b[path])
    .map((path) => ({ path, from: a[path] ?? "", to: b[path] ?? "" }));
}

export interface ThemePreview {
  /** A copy of the state with the previewed theme active. */
  state: ThemeLibraryState;
  theme: ThemePreset;
  diff: ThemeDiffEntry[];
  /** Plain-language summary lines for the preview banner. */
  summary: string[];
  /** The untouched state to return to on discard. */
  discardState: ThemeLibraryState;
}

/**
 * Preview a theme on a copy: the real state is never mutated,
 * the diff against the currently active theme is summarised,
 * and discarding is just returning to `discardState`.
 */
export function previewTheme(
  state: ThemeLibraryState,
  builtIns: ThemePreset[],
  id: string,
): ThemePreview {
  const theme = resolveTheme(state, builtIns, id);
  const current = resolveTheme(state, builtIns, state.activeId);
  const diff = diffThemes(current, theme);
  const previewState = cloneState(state);
  previewState.activeId = id;
  const structureLine = theme.structure
    ? `${theme.structure.hero.type} hero · ${theme.structure.header.style} header · ` +
      `${theme.structure.footer.style} footer · sections: ${theme.structure.homepageSections.join(" → ")} ` +
      `(template for new pages; your existing content and order are preserved).`
    : null;
  const summary = diff.length === 0
    ? [`"${theme.name}" matches the active theme's design tokens — previewing changes nothing visually.`]
    : [
        `Previewing "${theme.name}" — ${diff.length} design value${diff.length === 1 ? "" : "s"} would change.`,
        ...diff.slice(0, 6).map((d) => `${d.path}: ${d.from} → ${d.to}`),
        ...(diff.length > 6 ? [`…and ${diff.length - 6} more.`] : []),
        ...(structureLine ? [structureLine] : []),
        "Nothing is live yet. Activate to apply it as a draft, or discard the preview.",
      ];
  return { state: previewState, theme, diff, summary, discardState: cloneState(state) };
}

export function discardThemePreview(preview: ThemePreview): ThemeLibraryState {
  return cloneState(preview.discardState);
}

/** English risk warning shown before activation. */
export function themeActivationWarning(
  state: ThemeLibraryState,
  builtIns: ThemePreset[],
  id: string,
): string {
  const theme = resolveTheme(state, builtIns, id);
  const current = resolveTheme(state, builtIns, state.activeId);
  if (id === state.activeId) return `"${theme.name}" is already the active theme.`;
  const diff = diffThemes(current, theme);
  const st = theme.structure;
  return (
    `Risk warning: activating "${theme.name}" restyles the whole website: colours, fonts, spacing and layout ` +
    `(${diff.length} design value${diff.length === 1 ? "" : "s"} change)` +
    (st ? ` — ${st.hero.type} hero, ${st.header.style} header, ${st.footer.style} footer, ` +
      `${st.image.treatment} images, ${st.shop.layout} shop, ${st.blog.layout} blog` : "") +
    `. Preview it before applying. Your pages, posts, products and content stay exactly as they are ` +
    `and are never reordered. The change lands as a draft and only goes live when you ` +
    `publish, and you can switch back to "${current.name}" at any time. Check every page — ` +
    `especially headings and buttons — before publishing.`
  );
}

/**
 * Activate a theme. Without explicit confirmation nothing
 * changes and the risk warning is returned for the owner to
 * read; with it, the new state is returned (still a draft
 * until publish, like every Studio change).
 */
export function activateTheme(
  state: ThemeLibraryState,
  builtIns: ThemePreset[],
  id: string,
  options: { confirmed?: boolean } = {},
): { ok: boolean; state: ThemeLibraryState; warning: string } {
  const warning = themeActivationWarning(state, builtIns, id);
  if (options.confirmed !== true) {
    return { ok: false, state: cloneState(state), warning };
  }
  const next = cloneState(state);
  next.activeId = id;
  return { ok: true, state: next, warning };
}

/** Read the persisted library shape tolerantly. */
export function parseThemeLibrary(value: unknown, fallbackActiveId: string): ThemeLibraryState {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return emptyThemeLibrary(fallbackActiveId);
  }
  const raw = value as Record<string, unknown>;
  return {
    version: 1,
    activeId: typeof raw.activeId === "string" && raw.activeId ? raw.activeId : fallbackActiveId,
    uploaded: Array.isArray(raw.uploaded) ? (raw.uploaded as ThemePreset[]) : [],
    children: Array.isArray(raw.children) ? (raw.children as ChildTheme[]) : [],
  };
}
