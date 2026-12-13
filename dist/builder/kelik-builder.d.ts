/**
 * Kelik Builder — the visual page builder inside Kelik Studio.
 *
 * Layering (kept explicit in every label the UI shows): Kelik the
 * *language* is the agent-safe programming language / compiler /
 * engine; Kelik Studio is the CMS built on top of it, and Kelik
 * Builder is Studio's visual editor. Builder never invents a second
 * document model — every block is ordinary Kelik language source
 * (a top-level BODY node), every edit goes through the studio-core
 * parse → mutate → print path, and Save writes the `.kelik` source
 * file underneath. Publish is gated on the language layer's own
 * checks: compile diagnostics plus the proof record `kelik verify`
 * recomputes.
 *
 * This module is the pure model: block palette, block operations,
 * undo/redo history, colour-contrast and 8-point spacing validation,
 * and the save / publish / rollback version model. It imports only
 * studio-core and the proof contrast maths — no DOM, no Node — so it
 * runs identically in tests and in the browser Studio.
 */
import { type BlockAddress } from "../studio/builder-remaining.js";
import { type SectionInfo } from "./studio-core.js";
/** One insertable Kelik Builder block (a Kelik body fragment). */
export interface BuilderBlockDef {
    id: string;
    name: string;
    description: string;
    category: "Content" | "Layout" | "Media" | "Commerce" | "Engagement";
    /** Kelik language source for the block: exactly one BODY node. */
    source: string;
}
/**
 * The Kelik Builder palette. Every block is a SECTION (so colour,
 * spacing and alignment props always apply) wrapping plain Kelik
 * commands, uses 8-point spacing throughout, carries alt text on
 * every image, and compiles with zero errors on any page — the test
 * suite inserts each block into a page and compiles the result.
 * Placeholder prices/photos are the owner's to replace; Builder
 * never presents them as real facts.
 */
export declare const BLOCK_PALETTE: BuilderBlockDef[];
/** Look up a palette block by id. Throws on an unknown id. */
export declare function builderBlock(id: string): BuilderBlockDef;
/** One block on the page: a top-level BODY node, as Builder shows it. */
export interface BuilderBlockInfo extends SectionInfo {
    /** Base (desktop) style props written on the block itself. */
    style: Record<string, string>;
    /** True when the block contains an image/slide with editable alt. */
    hasImage: boolean;
    /** First image alt text in the block, or null when there is none. */
    imageAlt: string | null;
}
/** List the page's blocks in order, with style props and image alt. */
export declare function listBlocks(source: string): BuilderBlockInfo[];
/**
 * Add a palette block at position `atIndex` (default: end of page;
 * clamped to the block range). Returns the new `.kelik` source and
 * the index the block landed at. Inserting a block whose modal id
 * or form field names already exist on the page (a second Popup
 * or Log in form) mints unique ids/names for the new copy.
 */
export declare function addBlock(source: string, blockId: string, atIndex?: number): {
    source: string;
    index: number;
};
/**
 * Add a palette block INSIDE a container (Section / Container /
 * column) instead of after it — drag Heading onto a Section and
 * the heading nests inside. The palette block's own SECTION
 * wrapper is unwrapped when nesting, so a heading inside a
 * section is a heading, not a section inside a section.
 */
/**
 * Blocks that only work as a top-level page block: the map address
 * is a prop of its own section, and the call bar / back-to-top
 * button are page overlays the language rejects nested (KL3029).
 * Dropping one onto a section/container is refused with the reason
 * instead of silently losing the map or breaking the overlay.
 */
export declare const TOP_LEVEL_ONLY_BLOCKS: ReadonlySet<string>;
export declare function addBlockIntoContainer(source: string, blockId: string, toContainer: BlockAddress, toIndex?: number): string;
/** Move the block at `from` so it ends up at index `to`. */
export declare function moveBlock(source: string, from: number, to: number): string;
/**
 * Duplicate the block at `index`; the copy lands right after it.
 * Goes through insertSnippet so the duplicate-ID guard mints
 * unique modal ids / form field names for the copy.
 */
export declare function duplicateBlock(source: string, index: number): string;
/** Remove the block at `index`. */
export declare function removeBlock(source: string, index: number): string;
/** Style properties the Builder side panel edits on a block. */
export interface BlockProps {
    /** Text colour (COLOR). Empty string removes it. */
    color?: string;
    /** Background colour (BACKGROUND). Empty string removes it. */
    background?: string;
    /** Padding, e.g. "48px 24px" (PADDING). Empty string removes it. */
    padding?: string;
    /** Alignment: "left" | "center" | "right" (ALIGN). Empty removes. */
    align?: string;
}
/**
 * Apply side-panel style props to a block. Only the props present
 * are written; an empty string removes that prop. Container blocks
 * only (every palette block is one) — studio-core throws otherwise.
 */
export declare function applyBlockProps(source: string, index: number, props: BlockProps): string;
/** Set the first image alt text inside a block. Throws if none. */
export declare function setBlockImageAlt(source: string, index: number, alt: string): string;
/**
 * Undo/redo over `.kelik` source snapshots. `push` records a new
 * state (identical states are ignored, so a debounced text edit
 * followed by its change event is one step); rapid pushes with the
 * same `coalesceKey` merge into one step, so typing does not flood
 * the stack. Any push clears the redo stack.
 */
export declare class BuilderHistory {
    private present;
    private readonly limit;
    private past;
    private future;
    private lastKey;
    private lastAt;
    constructor(present: string, limit?: number);
    get current(): string;
    get canUndo(): boolean;
    get canRedo(): boolean;
    push(next: string, options?: {
        coalesceKey?: string;
        now?: number;
    }): void;
    /** Step back; returns the restored source, or null at the start. */
    undo(): string | null;
    /** Step forward; returns the restored source, or null at the end. */
    redo(): string | null;
    /** Start over from a new source (page switch, import, rollback). */
    reset(source: string): void;
}
/** The 8-point spacing scale Builder offers and validates against. */
export declare const SPACING_SCALE: readonly number[];
/** One validation finding for the side panel / publish gate. */
export interface BuilderIssue {
    /** "fail" blocks publish; "warn" is shown but does not block. */
    level: "fail" | "warn";
    field: "color" | "background" | "padding" | "align" | "alt";
    message: string;
}
export interface ContrastVerdict {
    /** WCAG contrast ratio, or null when a colour cannot be measured. */
    ratio: number | null;
    level: "pass" | "warn" | "fail";
    message: string;
}
/**
 * Contrast verdict for a text/background pair, following the Kelik
 * guarantees (KL3051): 4.5:1 passes for body text; 3:1–4.5:1 only
 * passes for large text, so Builder warns; below 3:1 fails outright
 * and blocks publish. Unmeasurable colours fail closed.
 */
export declare function contrastVerdict(foreground: string, background: string): ContrastVerdict;
/** Parse a padding value into px numbers; null when not plain px. */
export declare function parseSpacing(value: string): number[] | null;
/** Snap every px value in a padding string to the 8-point scale. */
export declare function snapSpacing(value: string): string | null;
/**
 * Validate side-panel props for one block. Colour checks measure the
 * pair the visitor sees: a missing side falls back to the page
 * defaults (ink text on white), matching how the compiler bands
 * text. Missing image alt fails (KL3014 is a compile error);
 * off-scale spacing warns with the snapped value.
 */
export declare function validateBlockProps(props: BlockProps & {
    alt?: string;
    hasImage?: boolean;
    backgroundImage?: boolean;
}): BuilderIssue[];
/** One saved `.kelik` source snapshot of a page. */
export interface SavedVersion {
    id: number;
    /** ISO timestamp the version was saved. */
    savedAt: string;
    label: string;
    /** The full `.kelik` language source of the page at save time. */
    source: string;
}
/**
 * Saved-version history for one page. `currentId` is the version the
 * page currently matches; rollback moves it to the previous saved
 * version. `publishedId` is the version that last passed the
 * publish gate — publish never moves it on a failing gate.
 */
export interface VersionHistory {
    versions: SavedVersion[];
    currentId: number | null;
    publishedId: number | null;
    nextId: number;
}
export declare function createVersionHistory(): VersionHistory;
/**
 * Record a saved version. Saving the identical source twice in a
 * row is a no-op (returns the same history), so Save is idempotent.
 */
export declare function saveVersion(history: VersionHistory, source: string, options?: {
    label?: string;
    now?: Date;
}): VersionHistory;
export interface PublishGateInput {
    /** Compile diagnostics for the page (language layer). */
    diagnostics: {
        severity: string;
        code: string;
        message: string;
    }[];
    /** Proof-record verification result; null = no compiled page. */
    verifyOk: boolean | null;
    /** Builder side-panel validation issues across the page's blocks. */
    issues: BuilderIssue[];
}
export interface PublishGateResult {
    ok: boolean;
    /** Blocking reasons, named for the owner. Empty when ok. */
    reasons: string[];
    /** Non-blocking warnings that publish proceeds with. */
    warnings: string[];
}
/**
 * The publish gate: a page publishes only when the Kelik language
 * layer proves it — zero compile errors, the embedded proof record
 * verifies (the same recomputation `kelik verify` runs), and no
 * Builder validation failure (contrast below 3:1, missing alt,
 * malformed spacing/alignment). Warnings publish, but are named.
 */
export declare function publishGate(input: PublishGateInput): PublishGateResult;
/**
 * Publish the current source if the gate passes: saves it as a
 * version (when changed) and marks that version published. On a
 * failing gate the history is returned untouched — nothing is
 * saved, nothing is marked published.
 */
export declare function publishVersion(history: VersionHistory, source: string, gate: PublishGateResult, options?: {
    now?: Date;
}): {
    history: VersionHistory;
    published: boolean;
};
/**
 * Roll back to the previous saved version. Returns the restored
 * `.kelik` source and the history with `currentId` moved back, or
 * null when there is no earlier saved version.
 */
export declare function rollbackVersion(history: VersionHistory): {
    history: VersionHistory;
    source: string;
    version: SavedVersion;
} | null;
/** True when an earlier saved version exists to roll back to. */
export declare function canRollback(history: VersionHistory): boolean;
