/**
 * Kelik Studio — Media Library (spec 3.13, Studio Power Pack).
 *
 * The media library: every image the site uses lives
 * in one library (assets/ + images/), with alt text, responsive
 * variants and usage tracking.
 *
 * - Uploads reuse the editor's hardened pipeline (magic-byte
 *   sniffing, SVG/polyglot rejection, sharp re-encode, size
 *   caps) — a media upload is never stored raw.
 * - Responsive variants (webp + jpg at 480/960/1440) are
 *   generated on upload and recorded in kelik-assets.json, so
 *   compiled pages emit srcset automatically. This closes the
 *   Brief Builder gap where Studio-created sites shipped
 *   full-size images to phones.
 * - Alt text lives in a sidecar (assets/media.json); the
 *   library flags images with no description (KL3133) and the
 *   compiler's own a11y checks still apply at build.
 * - Deleting an image that pages still reference is refused
 *   with the list of uses, unless explicitly forced.
 */
import type { EditorStore } from "../editor/store.js";
export declare const MEDIA_SIDECAR = "assets/media.json";
export declare const ASSET_MANIFEST = "kelik-assets.json";
export interface MediaEntry {
    path: string;
    alt: string;
    width: number;
    height: number;
    bytes: number;
    kind: string;
    addedAt: string;
    /** Responsive variants recorded for this image. */
    variants: {
        src: string;
        width: number;
        format: string;
    }[];
    /** Where the image is used (page files, layout, blog covers). */
    usedIn: string[];
    /** Library folder (metadata only — the file path never moves). */
    folder: string;
    title: string;
    caption: string;
    /** True when alt text is missing (KL3133). */
    missingAlt: boolean;
}
/** Find every source that references an asset path. */
export declare function findMediaUsage(store: EditorStore, assetPath: string): string[];
/** The full library listing for the Studio Media section. */
export declare function listMedia(store: EditorStore): MediaEntry[];
/**
 * Upload one image into the library: hardened processing,
 * storage, variants, manifest + sidecar registration.
 */
export declare function uploadMedia(store: EditorStore, bytes: Buffer, alt: string, now?: Date): Promise<MediaEntry>;
/**
 * Register an already-stored upload (Studio Create Website
 * staged photos) so it gains variants + a manifest entry.
 */
export declare function registerExistingUpload(store: EditorStore, relPath: string, bytes: Buffer, alt: string, now?: Date): Promise<MediaEntry>;
/**
 * Replace an image's pixels (browser crop/resize result) at the
 * same path, so every reference keeps working. The replacement
 * goes through the same hardened processing; variants are
 * regenerated.
 */
export declare function replaceMedia(store: EditorStore, relPath: string, bytes: Buffer, now?: Date): Promise<MediaEntry>;
export declare function setMediaAlt(store: EditorStore, relPath: string, alt: string): Promise<void>;
/**
 * Delete an image (and its variants). Refuses while the image
 * is referenced, listing the uses, unless `force` is set.
 */
export declare function deleteMedia(store: EditorStore, relPath: string, force: boolean): Promise<{
    deleted: string[];
}>;
export declare function normaliseMediaFolder(folder: string): string;
export declare function listMediaFolders(store: EditorStore): {
    name: string;
    count: number;
}[];
/** Move photos into a folder ("" = unfiled). Returns rows changed. */
export declare function setMediaFolder(store: EditorStore, relPaths: string[], folder: string): Promise<number>;
export declare function renameMediaFolder(store: EditorStore, from: string, to: string): Promise<number>;
/**
 * Bulk alt text: one description applied to many photos, or a
 * per-photo map. Empty alt is refused in bulk so a stray click
 * cannot wipe descriptions.
 */
export declare function bulkSetMediaAlt(store: EditorStore, updates: {
    path: string;
    alt: string;
}[]): Promise<number>;
