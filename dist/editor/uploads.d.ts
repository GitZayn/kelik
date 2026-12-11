/**
 * Kelik Client Editor — image uploads (spec 3.11,
 * docs/EDITOR-SECURITY.md §5).
 *
 * Defence in depth, in order:
 * 1. Size cap (8 MB) enforced before any parsing.
 * 2. Magic-byte sniffing — the file's own bytes decide the type,
 *    never the filename or the client's Content-Type. Only PNG,
 *    JPEG, WebP and GIF pass. SVG is REJECTED (it is XML that can
 *    carry script; sanitizing it reliably is a bigger claim than
 *    v1 makes — the message tells the client to export a PNG).
 * 3. Re-encode with sharp (resize to max 1600px wide, strip all
 *    metadata): embedded payloads (polyglots, appended scripts,
 *    EXIF payloads) do not survive re-encoding. When sharp is not
 *    available the upload is rejected with a clear message rather
 *    than stored raw.
 * 4. Server-generated filename (random, no client input): no path
 *    traversal, no overwrite, no double extensions.
 */
export declare const MAX_UPLOAD_BYTES: number;
export declare const MAX_IMAGE_WIDTH = 1600;
export type ImageKind = "png" | "jpeg" | "webp" | "gif";
/** Sniff the image type from magic bytes; null when not an allowed raster. */
export declare function sniffImage(bytes: Buffer): ImageKind | null;
/** True when the bytes look like SVG/XML (rejected with guidance). */
export declare function looksLikeSvg(bytes: Buffer): boolean;
export interface ProcessedUpload {
    /** Server-generated filename, e.g. "img-9f3ka2b8.jpg". */
    filename: string;
    bytes: Buffer;
    kind: ImageKind;
    width: number;
    height: number;
}
export declare class UploadError extends Error {
    readonly code = "KE-UPLOAD";
}
/**
 * Validate + re-encode an uploaded image. Throws UploadError with
 * a client-plain message on any failure.
 */
export declare function processUpload(bytes: Buffer): Promise<ProcessedUpload>;
