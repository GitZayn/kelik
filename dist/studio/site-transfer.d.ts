/**
 * Kelik Studio — whole-site export / import (parity depth).
 *
 * One shared, browser-safe bundle model for both Studios:
 * content + settings as JSON, or the same bundle as a .zip
 * (stored entries; deflated entries are read when the caller
 * supplies an inflater — the server passes zlib, the browser
 * can pass DecompressionStream output).
 *
 * Safety rules, enforced here and re-checked on the server:
 * - Logins, password hashes, database credentials and editor
 *   state are NEVER exported and are refused on import.
 * - The selected database does not change: import writes site
 *   files into this website, it does not move databases.
 * - Paths are project-relative only; traversal, absolute paths
 *   and hidden editor folders are rejected.
 * - Import is a wizard: inspect (dry-run plan + risk lines)
 *   first, then apply only with explicit risk confirmation.
 */
export declare const SITE_BUNDLE_FORMAT = "kelik-site";
export declare const SITE_BUNDLE_VERSION = 1;
export declare const MAX_BUNDLE_FILES = 2000;
export declare const MAX_BUNDLE_BYTES: number;
export interface SiteBundleFile {
    path: string;
    /** UTF-8 text, or base64 when encoding is "base64". */
    content: string;
    encoding: "utf8" | "base64";
}
export interface SiteBundle {
    format: typeof SITE_BUNDLE_FORMAT;
    version: number;
    exportedAt: string;
    siteName: string;
    files: SiteBundleFile[];
}
export declare function bundlePathProblem(path: string): string | null;
export declare function isTextBundlePath(path: string): boolean;
export declare function buildSiteBundle(input: {
    siteName: string;
    files: SiteBundleFile[];
    exportedAt?: Date;
}): SiteBundle;
export declare function bundleBytes(bundle: SiteBundle): number;
export declare function validateSiteBundle(bundle: unknown): string[];
export interface ImportPlan {
    siteName: string;
    exportedAt: string;
    create: string[];
    overwrite: string[];
    /** Existing files the import leaves untouched (merge import). */
    untouched: number;
    totalFiles: number;
    totalBytes: number;
    riskLines: string[];
}
export declare function siteImportRiskLines(plan: Pick<ImportPlan, "overwrite" | "create">): string[];
/** Dry-run: what an import would create/overwrite. Writes nothing. */
export declare function planSiteImport(bundle: SiteBundle, existingPaths: string[]): ImportPlan;
export declare function bytesToBase64(bytes: Uint8Array): string;
export declare function base64ToBytes(base64: string): Uint8Array;
export declare function crc32(bytes: Uint8Array): number;
/** Serialise a bundle as a .zip (manifest + one entry per file). */
export declare function siteBundleToZip(bundle: SiteBundle): Uint8Array;
/**
 * Read a .zip back into a bundle. Stored entries always work;
 * deflated entries need the caller's inflater (server: zlib
 * inflateRawSync; browser: DecompressionStream). CRCs are
 * verified — a corrupt entry fails the whole import.
 */
export declare function siteBundleFromZip(zip: Uint8Array, inflate?: (bytes: Uint8Array) => Uint8Array): SiteBundle;
