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
import type { ThemePreset, ThemeStructure } from "./themes.js";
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
export declare function emptyThemeLibrary(activeId: string): ThemeLibraryState;
export type ThemeSource = "built-in" | "uploaded" | "child";
export interface LibraryTheme {
    id: string;
    name: string;
    description: string;
    source: ThemeSource;
    parentId?: string;
    active: boolean;
}
/** Every theme in the library, built-ins first. */
export declare function listThemes(state: ThemeLibraryState, builtIns: ThemePreset[]): LibraryTheme[];
/**
 * Resolve any theme id to a full preset: a child theme is its
 * parent (recursively) with the child's overrides merged on
 * top. Loops and missing parents are refused in plain words.
 */
export declare function resolveTheme(state: ThemeLibraryState, builtIns: ThemePreset[], id: string): ThemePreset;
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
export declare const THEME_UPLOAD_LIMITS: {
    maxFiles: number;
    maxBytes: number;
};
/**
 * Validate an uploaded theme (manifest + optional zip listing)
 * with the same rules themes.ts enforces server-side. Returns
 * plain-language problems; an empty list means installable.
 * Unsafe content is refused, never silently cleaned.
 */
export declare function validateThemeUpload(upload: ThemeUpload): string[];
/**
 * Install an uploaded theme into the library. Refused whole
 * when validation fails; a name clash gets a numbered id
 * rather than overwriting the theme already installed.
 * Installing does not activate.
 */
export declare function installTheme(state: ThemeLibraryState, builtIns: ThemePreset[], upload: ThemeUpload): {
    state: ThemeLibraryState;
    theme: ThemePreset;
};
export declare function validateThemeOverrides(overrides: ThemeOverrides): string[];
export declare function createChildTheme(state: ThemeLibraryState, builtIns: ThemePreset[], input: {
    name: string;
    parentId: string;
    overrides?: ThemeOverrides;
    description?: string;
}, options?: {
    now?: Date;
    id?: string;
}): {
    state: ThemeLibraryState;
    child: ChildTheme;
};
export declare function updateChildTheme(state: ThemeLibraryState, builtIns: ThemePreset[], id: string, overrides: ThemeOverrides): ThemeLibraryState;
/** Delete an uploaded/child theme. Active themes and parents refuse. */
export declare function deleteTheme(state: ThemeLibraryState, id: string): ThemeLibraryState;
export interface ThemeDiffEntry {
    path: string;
    from: string;
    to: string;
}
/** Token-by-token differences between two resolved themes. */
export declare function diffThemes(from: ThemePreset, to: ThemePreset): ThemeDiffEntry[];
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
export declare function previewTheme(state: ThemeLibraryState, builtIns: ThemePreset[], id: string): ThemePreview;
export declare function discardThemePreview(preview: ThemePreview): ThemeLibraryState;
/** English risk warning shown before activation. */
export declare function themeActivationWarning(state: ThemeLibraryState, builtIns: ThemePreset[], id: string): string;
/**
 * Activate a theme. Without explicit confirmation nothing
 * changes and the risk warning is returned for the owner to
 * read; with it, the new state is returned (still a draft
 * until publish, like every Studio change).
 */
export declare function activateTheme(state: ThemeLibraryState, builtIns: ThemePreset[], id: string, options?: {
    confirmed?: boolean;
}): {
    ok: boolean;
    state: ThemeLibraryState;
    warning: string;
};
/** Read the persisted library shape tolerantly. */
export declare function parseThemeLibrary(value: unknown, fallbackActiveId: string): ThemeLibraryState;
