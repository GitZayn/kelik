/**
 * Brief Builder image handling (spec 3.11): magic-byte sniffing,
 * dimension parsing, safe filenames and alt-text suggestions for
 * photos submitted through the brief form.
 *
 * Security: a file is accepted only when its bytes match a known
 * image signature — the filename/extension is never trusted. SVG
 * is rejected (it can carry script); accepted raster images are
 * re-encoded by the pipeline when sharp is available, which strips
 * embedded payloads and metadata.
 */
export type ImageKind = "jpeg" | "png" | "webp" | "gif";
export interface SniffedImage {
    kind: ImageKind;
    /** Canonical extension for the sniffed kind, e.g. "jpg". */
    ext: string;
    width: number | null;
    height: number | null;
}
/** Sniff an image by magic bytes. Returns null for non-images. */
export declare function sniffImage(bytes: Uint8Array): SniffedImage | null;
/**
 * Safe project filename for an uploaded photo. The name is built
 * from a slug of the original name (or "photo") plus its position,
 * with the extension taken from the sniffed bytes — never from the
 * supplied filename. No path separators survive.
 */
export declare function safePhotoName(originalName: string, index: number, ext: string): string;
/** Suggest alt text from a filename: "team-at-work.jpg" -> "Team at work". */
export declare function suggestAlt(originalName: string, businessName?: string): string;
export interface PhotoBudget {
    totalBytes: number;
    photoCount: number;
    /** Plain-language warning when photos are heavy, else null. */
    warning: string | null;
}
/** Total photo weight budget: warn past 4 MB of source photos. */
export declare const PHOTO_BUDGET_BYTES: number;
export declare const MAX_PHOTO_BYTES: number;
export declare const MAX_PHOTOS = 12;
export declare function photoBudget(sizes: number[]): PhotoBudget;
export declare function formatBytes(bytes: number): string;
