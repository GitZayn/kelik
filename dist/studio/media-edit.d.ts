/**
 * Kelik Studio — media edit model (pure, browser-safe).
 *
 * Crop, rotate, scale and flip as a *plan*: this module does
 * the transform maths (output dimensions, crop rectangles,
 * regenerated sizes) and validates the request, but it never
 * touches pixels. The honest split, stated wherever the UI
 * shows it: pixel work runs at edit time in the browser canvas
 * (hosted Studio) or through sharp on the server (editor
 * Studio), following the plan this module computes. Both
 * runtimes therefore produce the same sizes from the same plan.
 */
export declare const MEDIA_EDIT_RUNTIME_NOTE: string;
export interface EditableImage {
    path: string;
    width: number;
    height: number;
    bytes?: number;
    kind?: string;
}
export type MediaEditOp = {
    op: "crop";
    x: number;
    y: number;
    width: number;
    height: number;
} | {
    op: "rotate";
    degrees: number;
} | {
    op: "scale";
    width?: number;
    height?: number;
} | {
    op: "flip";
    axis: "horizontal" | "vertical";
};
export interface Dimensions {
    width: number;
    height: number;
}
export interface MediaEditStep {
    op: MediaEditOp;
    input: Dimensions;
    output: Dimensions;
    /** Plain-language instruction for the pixel runtime. */
    instruction: string;
}
export type ImageSizeName = "thumbnail" | "medium" | "large" | "full";
export interface RegeneratedSize extends Dimensions {
    name: ImageSizeName;
    /** File path for this size (full = the edited file itself). */
    path: string;
    /** Thumbnail is a square crop; the others fit inside a box. */
    cropped: boolean;
}
export interface MediaEditPlan {
    source: EditableImage;
    steps: MediaEditStep[];
    final: Dimensions;
    sizes: RegeneratedSize[];
    runtimeNote: string;
}
/** Size boxes the library regenerates after every edit. */
export declare const IMAGE_SIZE_BOXES: Record<Exclude<ImageSizeName, "full">, Dimensions & {
    cropped: boolean;
}>;
/** Every problem with a proposed edit, in plain language. */
export declare function validateMediaEdit(image: EditableImage, ops: MediaEditOp[]): string[];
/** Fit `dims` inside `box` without upscaling, keeping the shape. */
export declare function fitWithin(dims: Dimensions, box: Dimensions): Dimensions;
/** Insert "-300x200" before the extension (library variant naming). */
export declare function sizedPath(path: string, dims: Dimensions): string;
/**
 * The sizes to regenerate for an edited image: thumbnail
 * (square crop, capped at the image's smaller side), medium
 * and large (fit-in-box, never upscaled), and full.
 */
export declare function regenerateSizesList(image: EditableImage, final?: Dimensions): RegeneratedSize[];
/**
 * Compute the full edit plan. Throws with the plain-language
 * problems when the edit is not valid — a refused edit changes
 * nothing.
 */
export declare function planMediaEdit(image: EditableImage, ops: MediaEditOp[]): MediaEditPlan;
/**
 * A centred crop rectangle for an aspect ratio ("16:9", 1.5),
 * optionally centred on a focal point (0–1 across/down).
 */
export declare function cropForAspect(image: EditableImage, ratio: string | number, focal?: {
    x: number;
    y: number;
}): Extract<MediaEditOp, {
    op: "crop";
}>;
/**
 * Apply a finished plan to the library metadata entry. The
 * entry keeps every other field (alt, folder, caption, usage);
 * width/height move to the edited size and the edit is
 * recorded. Byte size is only updated when the runtime reports
 * the real new size — never guessed.
 */
export declare function applyEditToMetadata<T extends EditableImage>(entry: T, plan: MediaEditPlan, options?: {
    now?: Date;
    newBytes?: number;
}): T & {
    editedAt: string;
    editHistory: string[];
};
