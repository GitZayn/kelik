/**
 * Kelik model tiers.
 *
 * Zain approved a model as large as ~1 GB, but only as an optional
 * first-run download: the installer must stay small, and a bigger
 * intent classifier is not automatically a better one (see
 * model/model-tier-benchmark.json and docs/KELIK-MODEL-TIERS.md).
 *
 * - mini: bundled with Kelik, works offline immediately.
 * - plus / max: larger intent/conversation heads, downloaded only
 *   when the user chooses them, checksum-verified, cached locally.
 * - brain: a future ~1 GB generative local brain. That size only
 *   makes sense for generation, not for 35-way intent classification;
 *   it needs a training corpus/compute budget Kelik does not claim yet.
 *
 * No download URL is invented here. A tier becomes downloadable only
 * when a release manifest with a real HTTPS URL, byte size and
 * SHA-256 is published; until then the plan honestly says so and
 * Kelik keeps using bundled Mini.
 */
export type KelikModelTierId = "mini" | "plus" | "max" | "brain";
export interface KelikModelTier {
    id: KelikModelTierId;
    label: string;
    kind: "intent-classifier" | "generative-brain";
    bundled: boolean;
    optionalDownload: boolean;
    /** Architecture the tier is designed around. */
    architecture: string;
    vocabulary: number;
    embedDim: number;
    hiddenDim: number;
    /** Approximate parameter count for the designed architecture. */
    parameters: number;
    /** Approximate on-disk size at the shipped precision. */
    downloadBytes: number;
    precision: "fp16" | "int8";
    /** Plain-English truth about what this tier can and cannot do. */
    honestNote: string;
}
export declare const KELIK_MODEL_TIERS: readonly KelikModelTier[];
export declare function kelikModelTier(id: KelikModelTierId): KelikModelTier;
/** A published downloadable model. All fields must be real. */
export interface KelikModelManifest {
    tier: KelikModelTierId;
    version: string;
    url: string;
    bytes: number;
    sha256: string;
}
export interface KelikModelDownloadPlan {
    tier: KelikModelTierId;
    action: "use-bundled" | "download" | "not-published";
    /** Cache-relative path; the desktop app joins it to userData. */
    cacheRelativePath?: string;
    /** Download to this first, verify, then rename atomically. */
    partialRelativePath?: string;
    bytes?: number;
    sha256?: string;
    url?: string;
    /** Estimated minutes at the given connection speed. */
    estimatedMinutes?: number;
    message: string;
}
export declare function validateKelikModelManifest(manifest: KelikModelManifest): string[];
/**
 * Decide what first run should do. Never downloads silently: the
 * desktop app shows this plan, the user taps Download, the file lands
 * as `.part`, its SHA-256 is checked, then it is renamed into place.
 * Any failure leaves bundled Mini working.
 */
export declare function planKelikModelDownload(tierId: KelikModelTierId, manifest?: KelikModelManifest, connectionMbps?: number): KelikModelDownloadPlan;
