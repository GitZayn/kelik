/**
 * Kelik Studio — attachment detail + replace-file-keeping-URL
 * model (parity depth). Pure and browser-safe.
 *
 * media.ts owns the store writes (upload/replace/delete through
 * the hardened pipeline, sidecar + manifest). This module is
 * the detail layer a mature media library shows per attachment
 * — title, caption, description, alt (or an explicit
 * "decorative" decision), credit, focal point, attachment-page
 * slug, sizes, usage, replace history — plus the *plan* for
 * replacing a file while keeping its URL: what stays, what is
 * regenerated, and what must be refused (a different image
 * type under the old extension would make the kept URL lie).
 * The caller executes an approved plan via media.ts
 * replaceMedia at the same path; nothing here writes files.
 */
export interface AttachmentSize {
    name: string;
    src: string;
    width: number;
    height: number;
    format: string;
}
export interface AttachmentReplaceRecord {
    replacedAt: string;
    previousKind: string;
    previousBytes: number;
    previousWidth: number;
    previousHeight: number;
    note: string;
}
export interface AttachmentDetail {
    /** Library path, e.g. "assets/team.jpg" — also the public URL path. */
    path: string;
    title: string;
    caption: string;
    description: string;
    alt: string;
    /** Explicit decorative decision: empty alt is then intentional, not missing. */
    decorative: boolean;
    credit: string;
    folder: string;
    kind: string;
    bytes: number;
    width: number;
    height: number;
    addedAt: string;
    uploadedBy: string;
    /** Focal point for crops, 0–1 across/down. Null = centre. */
    focalPoint: {
        x: number;
        y: number;
    } | null;
    /** Attachment-page slug, e.g. "team-photo" → /media/team-photo/. */
    slug: string;
    sizes: AttachmentSize[];
    usedIn: string[];
    replaceHistory: AttachmentReplaceRecord[];
}
export declare const ATTACHMENT_LIMITS: {
    readonly title: 200;
    readonly caption: 500;
    readonly description: 2000;
    readonly alt: 500;
    readonly credit: 200;
};
export declare function attachmentSlugFromPath(path: string): string;
/** Build a detail record from a media-library listing entry. */
export declare function attachmentDetailFromListing(entry: {
    path: string;
    alt: string;
    title?: string;
    caption?: string;
    folder?: string;
    kind: string;
    bytes: number;
    width?: number;
    height?: number;
    addedAt: string;
    variants?: {
        src: string;
        width: number;
        format: string;
    }[];
    usedIn?: string[];
}): AttachmentDetail;
export interface AttachmentDetailPatch {
    title?: string;
    caption?: string;
    description?: string;
    alt?: string;
    decorative?: boolean;
    credit?: string;
    folder?: string;
    uploadedBy?: string;
    focalPoint?: {
        x: number;
        y: number;
    } | null;
    slug?: string;
}
/** Plain-English problems with a patch; empty = safe to apply. */
export declare function validateAttachmentPatch(detail: AttachmentDetail, patch: AttachmentDetailPatch, allDetails?: AttachmentDetail[]): string[];
/** Apply a validated patch; path/kind/dimensions never change here. */
export declare function updateAttachmentDetail(detail: AttachmentDetail, patch: AttachmentDetailPatch, allDetails?: AttachmentDetail[]): AttachmentDetail;
export interface AttachmentDetailView {
    detail: AttachmentDetail;
    /** Public attachment-page path. */
    pagePath: string;
    /** True only when alt is empty AND not marked decorative. */
    missingAlt: boolean;
    warnings: string[];
    /** Human size, e.g. "1.4 MB". */
    sizeLabel: string;
    dimensionsLabel: string;
}
export declare function attachmentDetailView(detail: AttachmentDetail): AttachmentDetailView;
export interface ReplacementFile {
    /** Original filename of the new file (its name is NOT kept — the URL is). */
    filename: string;
    /** Sniffed kind, e.g. "jpeg" | "png" | "webp" (never trust the extension alone). */
    kind: string;
    bytes: number;
    width: number;
    height: number;
}
export interface ReplaceFilePlan {
    /** Always the existing path — every reference and the URL keep working. */
    path: string;
    urlKept: true;
    /** Metadata fields carried over untouched. */
    metadataPreserved: string[];
    /** Variant paths that must be regenerated from the new pixels. */
    variantsToRegenerate: string[];
    /** Old variant paths no longer produced (delete after regeneration). */
    staleVariants: string[];
    warnings: string[];
    /** Non-empty = do not execute; the reasons in plain English. */
    refusals: string[];
}
/**
 * Plan a replace-keeping-URL. `plannedVariantSrcs` is what the
 * asset pipeline will produce for the new dimensions (caller
 * supplies it, e.g. from assets/plan planVariants); when
 * omitted, every current variant is regenerated in place.
 */
export declare function planReplaceFileKeepingUrl(detail: AttachmentDetail, replacement: ReplacementFile, options?: {
    plannedVariantSrcs?: string[];
    maxBytes?: number;
}): ReplaceFilePlan;
/**
 * The detail record after an executed replace: same path, slug
 * and metadata; new kind/bytes/dimensions; history appended.
 * Throws when the plan was refused — a refused plan must never
 * be recorded as done.
 */
export declare function applyReplaceToDetail(detail: AttachmentDetail, plan: ReplaceFilePlan, replacement: ReplacementFile, now?: Date, note?: string): AttachmentDetail;
/** Tolerant read of a persisted detail map (path → detail). */
export declare function parseAttachmentDetails(value: unknown): AttachmentDetail[];
