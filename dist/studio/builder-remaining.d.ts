/**
 * Kelik Studio — Builder parity model, remaining batch (pure,
 * browser-safe). Navigator rename/lock, style-only paste, the
 * classes manager, the history panel model, inline canvas text
 * editing, drag between containers, and template (layout /
 * header / footer / sidebar partial) editing.
 *
 * Everything here works on Kelik *source text* and returns new
 * source text; nothing touches the DOM, the filesystem or the
 * network, so the same helpers run in both Studios and in tests.
 *
 * Why textual edits instead of parse → mutate → print: layer
 * metadata lives in a comment line immediately before a block
 * (`// kelik:layer name="Hero" locked=true`), and the printer
 * strips comments — a print round-trip would silently drop every
 * layer name and lock. So these helpers locate blocks through
 * AST spans (1-based, inclusive line ranges) and rewrite only
 * the lines they own, leaving the rest of the owner's source
 * byte-for-byte intact. UI code must still treat paths as
 * positional: re-list after a structural edit.
 *
 * Block addressing matches the navigator: a `BlockRef` is a
 * section index (flattened BODY children, MAIN flattened — see
 * studio-core) plus a node path inside the section ("self" or
 * "0.2"). A bare number means that section itself.
 */
/** One block: section index + node path inside it ("self", "0.2"). */
export interface BlockRef {
    section: number;
    path?: string;
}
/** A block address: a section index, or a full ref. */
export type BlockAddress = number | BlockRef;
/** Navigator metadata for one block, stored in a comment before it. */
export interface LayerMeta {
    /** Owner-given layer name, or null when the block is unnamed. */
    name: string | null;
    locked: boolean;
}
/** One block's layer metadata, for overlaying on the navigator tree. */
export interface LayerInfo extends LayerMeta {
    section: number;
    path: string;
    kind: string;
}
/** The comment line that stores layer metadata, at the block's indent. */
export declare function formatLayerComment(meta: LayerMeta, indent?: string): string;
/** Layer name + lock state of one block. */
export declare function parseLayerMeta(source: string, address: BlockAddress): LayerMeta;
/** True when the block itself carries a lock (ancestors not checked). */
export declare function isLayerLocked(source: string, address: BlockAddress): boolean;
/**
 * Every block's layer metadata in navigator order (sections, then
 * nested children depth-first), for overlaying names/locks on
 * `listNavigator` rows by section + path.
 */
export declare function listLayers(source: string): LayerInfo[];
/**
 * Set (merge) a block's layer metadata. Clearing both the name
 * and the lock removes the comment line entirely. Renaming and
 * unlocking are always allowed — the lock guard applies to
 * editing, deleting and moving, never to the lock itself.
 */
export declare function applyLayerMeta(source: string, address: BlockAddress, meta: Partial<LayerMeta>): string;
/** Rename a layer in the navigator (null/empty clears the name). */
export declare function renameLayer(source: string, address: BlockAddress, name: string | null): string;
/** Lock or unlock a block. Locked blocks refuse edit/delete/move. */
export declare function setLayerLocked(source: string, address: BlockAddress, locked: boolean): string;
/** Remove a block's layer comment (name and lock) entirely. */
export declare function removeLayerMeta(source: string, address: BlockAddress): string;
/** Plain-English risk message shown when a locked block is touched. */
export declare function lockedLayerMessage(name: string | null, action?: string): string;
/**
 * Guard for edit/delete/move: throws the English risk message
 * when the block, any ancestor, or — for delete/move, where the
 * whole subtree goes with it — any descendant is locked.
 */
export declare function assertUnlocked(source: string, address: BlockAddress, action?: "edit" | "delete" | "move"): void;
/** Style props copied by style-only paste, name → value. */
export type StyleProps = Record<string, string>;
/**
 * Props style-only paste may carry: every CSS-panel prop plus the
 * other purely visual props. Content and identity props (TEXT,
 * URL, ALT, CLASS, ID, NAME, …) are never copied, so pasting a
 * style can never change what a block says or where it points.
 */
export declare const STYLE_PASTE_PROPS: ReadonlySet<string>;
/**
 * Extract the style props of one block: a copied block fragment,
 * a full page (first section, or `address`), or a CLASS/STYLES
 * definition. Content props are left behind.
 */
export declare function extractStyleProps(blockSource: string, address?: BlockAddress): StyleProps;
/**
 * Paste a style onto a block: its existing style prop lines are
 * replaced by `style`, and nothing else moves — text, links,
 * images, children and layer metadata are untouched. A one-line
 * leaf/button is rewritten in block form with its text kept
 * exactly. Locked blocks refuse.
 */
export declare function applyStyleProps(targetSource: string, style: StyleProps, address?: BlockAddress): string;
/** Copy the style of one block straight onto another. */
export declare function pasteStyleOnly(targetSource: string, copiedBlockSource: string, address?: BlockAddress): string;
/** A page (or layout/fragment) the classes manager scans. */
export type ClassSourceInput = string | Record<string, string>;
/** One STYLES class with its props and where it is used. */
export interface ClassInfo {
    name: string;
    /** Base props (EXTENDS is reported separately, not as a prop). */
    props: Record<string, string>;
    variants: Partial<Record<"hover" | "active" | "focus" | "mobile" | "tablet", Record<string, string>>>;
    extends: string | null;
    /** CLASS references + EXTENDS references across the input. */
    usageCount: number;
    /** Files that reference the class (["this page"] for one source). */
    pages: string[];
    /** Files that define the class. */
    definedIn: string[];
}
/**
 * List the STYLES classes in one page source, or across a project
 * files map (definitions merged, usage counted per file).
 */
export declare function listClasses(input: ClassSourceInput): ClassInfo[];
/**
 * Rename a class everywhere: its STYLES definition, every
 * `CLASS "…"` reference and every EXTENDS. Refuses a name that
 * is already defined, so two classes can never merge by accident.
 */
export declare function renameClass<T extends ClassSourceInput>(input: T, oldName: string, newName: string): T;
/** English risk warning for deleting a class that is still used. */
export declare function classDeleteWarning(info: ClassInfo): string;
/**
 * Delete a class definition. A class still in use is refused
 * unless `force` is set; forcing also strips its CLASS/EXTENDS
 * references so no page is left pointing at a missing class.
 */
export declare function deleteClass<T extends ClassSourceInput>(input: T, name: string, options?: {
    force?: boolean;
}): T;
export type ClassVariantName = "base" | "hover" | "active" | "focus" | "mobile" | "tablet";
/**
 * Edit a class's props (base, or one variant): values upsert,
 * an empty value removes the prop. A variant block left empty
 * is removed; a missing variant block is created. Only style
 * props may live in a class.
 */
export declare function editClassProps<T extends ClassSourceInput>(input: T, name: string, props: Record<string, string>, variant?: ClassVariantName): T;
/** One named step in the history panel. */
export interface HistoryEntry {
    label: string;
    source: string;
    /** ISO timestamp of the edit. */
    at: string;
}
/** Immutable history state: entries plus the current position. */
export interface HistoryState {
    entries: HistoryEntry[];
    /** Index of the current entry, -1 when empty. */
    index: number;
    /** Maximum entries kept (oldest drop off). */
    cap: number;
}
export declare const HISTORY_DEFAULT_CAP = 50;
/** Start a history, optionally with the opening source as step one. */
export declare function createHistory(source?: string, options?: {
    label?: string;
    cap?: number;
    at?: string;
}): HistoryState;
/** The entry the panel is currently on, or null when empty. */
export declare function currentHistoryEntry(state: HistoryState): HistoryEntry | null;
export declare function canUndoHistory(state: HistoryState): boolean;
export declare function canRedoHistory(state: HistoryState): boolean;
/**
 * Record an edit. Consecutive edits with the same label at the
 * tip coalesce into one step (typing, dragging a slider), so one
 * undo leaves the whole burst. Pushing after an undo drops the
 * redo branch. A push with unchanged source is a no-op.
 */
export declare function pushHistory(state: HistoryState, label: string, source: string, options?: {
    at?: string;
    coalesceWithinMs?: number;
}): HistoryState;
/** Step back one entry (no-op at the start). */
export declare function undoHistory(state: HistoryState): HistoryState;
/** Step forward one entry (no-op at the tip). */
export declare function redoHistory(state: HistoryState): HistoryState;
/** Jump straight to a panel row. Throws when out of range. */
export declare function jumpToHistory(state: HistoryState, index: number): HistoryState;
/**
 * Replace a leaf block's text in place (double-click editing on
 * the canvas). The new text is escaped as a Kelik string, so
 * quotes, backslashes and line breaks typed on the canvas can
 * never break the source. Containers refuse — edit the text
 * block inside them. Locked blocks refuse.
 */
export declare function applyInlineTextEdit(source: string, address: BlockAddress, newText: string): string;
/**
 * Move a block into another container (SECTION / DIV / COLUMNS /
 * FORM / …), or to the page top level when `toContainer` is
 * null. `toIndex` is the position in the resulting child list.
 * The block's layer comment travels with it and the block is
 * re-indented to its new home. Refuses locked blocks, dropping
 * a block into itself or its own children, landmarks inside
 * other blocks, and non-item blocks into LIST/TABLE/TABS/
 * ACCORDION.
 */
export declare function moveBlock(source: string, from: BlockAddress, toContainer: BlockAddress | null, toIndex: number): string;
/**
 * Delete ONE element inside a block (e.g. the supporting line under
 * a heading) without touching its siblings or the block around it.
 * `path: "self"` deletes the whole section, same as removeBlock.
 * Locked elements (or a locked ancestor section) refuse.
 */
export declare function removeElement(source: string, address: BlockAddress): string;
/**
 * Insert a Kelik body fragment (a palette block) INSIDE a container
 * element — a Section, Container (DIV), column, … — at child
 * position `toIndex` (default: appended last). This is how palette
 * blocks nest: drag Heading onto a Section and the heading lands
 * inside it, not after it. Refuses non-containers, landmarks, and
 * list/tab/accordion parents that only accept their own item kind.
 */
export declare function insertFragmentIntoContainer(source: string, fragmentSource: string, toContainer: BlockAddress, toIndex?: number): string;
export type TemplateKind = "layout" | "header" | "footer" | "sidebar" | "partial";
/** One editable template found in a project files map. */
export interface TemplateInfo {
    /** Display name: layout name, or the partial's base name. */
    name: string;
    /** Project file path (the map key). */
    file: string;
    kind: TemplateKind;
    source: string;
    /** Files that use it (LAYOUT "name" / INCLUDE "path"). */
    usedBy: string[];
}
/** Project files: path → Kelik source. */
export type ProjectFiles = Record<string, string>;
/**
 * Find the editable templates in a project: layout files plus
 * header/footer/sidebar and other partials, each with the files
 * that use it. Ordinary pages are not templates.
 */
export declare function listTemplates(files: ProjectFiles): TemplateInfo[];
/** English risk warning to confirm before a template edit saves. */
export declare function templateEditWarning(template: TemplateInfo): string;
/** Validation hook: return problem strings, or nothing when clean. */
export type TemplateValidator = (source: string, template: TemplateInfo) => string[] | string | null | undefined | void;
/**
 * Save an edited template back into the project files map
 * (pure: a new map is returned). The edit is refused when the
 * built-in checks or the caller's validation hook report
 * problems. The returned warning is the English risk text to
 * confirm with the owner before saving.
 */
export declare function applyTemplateEdit(files: ProjectFiles, nameOrFile: string, source: string, options?: {
    validate?: TemplateValidator;
}): {
    files: ProjectFiles;
    template: TemplateInfo;
    warning: string;
};
