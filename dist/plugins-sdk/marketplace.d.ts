/**
 * Kelik Plugin SDK — marketplace registry (spec 3.15).
 *
 * The public registry is a static JSON index (GitHub-hosted:
 * GitZayn/kelik-extensions) listing extension packages with
 * their content hashes and badges:
 *
 * - **Verified** — the package passed `kelik extension test` in
 *   registry CI at the pinned hash.
 * - **Community** — listed without CI verification. Studio may
 *   install it only after an explicit warning, and the local
 *   gauntlet + build gate still run. A badge never replaces
 *   local verification; it only tells owners what CI saw.
 *
 * Hash pinning: the index carries the SHA-256 package hash.
 * Studio refuses a download whose hash differs (KL3158), and
 * records the hash at install, so a package that changes under
 * the same version cannot silently replace the installed one
 * (KL3159).
 *
 * The index is cached under the project's .kelik-cache so the
 * gallery works offline with the last-seen index, labelled as
 * cached. Transport is https-only (localhost http for tests),
 * reusing the component-registry rule.
 */
import { type ExtensionDiagnostic, type ExtensionPermissions } from "./manifest.js";
import { type ExtensionPackage } from "./package.js";
export declare const DEFAULT_EXTENSIONS_REGISTRY = "https://raw.githubusercontent.com/GitZayn/kelik-extensions/main/index.json";
export type ExtensionBadge = "verified" | "community";
export interface MarketplaceEntry {
    name: string;
    version: string;
    author: string;
    description: string;
    category: string;
    minKelik: string;
    /** Package URL: a .zip (https) or a manifest URL whose folder holds the files. */
    packageUrl: string;
    /** sha256 hex of the package (packageHash). */
    hash: string;
    badge: ExtensionBadge;
    permissions: ExtensionPermissions;
}
export interface MarketplaceIndex {
    registryVersion: 1;
    name: string;
    extensions: MarketplaceEntry[];
}
export type RegistryFetchBytes = (url: string) => Promise<{
    ok: boolean;
    status: number;
    bytes(): Promise<Buffer>;
}>;
/** Validate a marketplace index. Collects every problem. */
export declare function validateMarketplaceIndex(raw: unknown): {
    index: MarketplaceIndex | null;
    diagnostics: ExtensionDiagnostic[];
};
/** Latest entry per extension name (highest version). */
export declare function latestEntries(index: MarketplaceIndex): MarketplaceEntry[];
export interface LoadedIndex {
    index: MarketplaceIndex;
    source: string;
    /** True when served from the on-disk cache (offline). */
    cached: boolean;
    diagnostics: ExtensionDiagnostic[];
}
/**
 * Fetch the marketplace index, caching it under the project.
 * On fetch failure the cached index is served (labelled cached);
 * with no cache the failure is reported, never faked.
 */
export declare function loadMarketplaceIndex(options: {
    registryUrl?: string;
    projectDir?: string;
    fetchBytes?: RegistryFetchBytes;
}): Promise<LoadedIndex>;
/**
 * Download one marketplace package and pin it to the index hash.
 * A hash mismatch is KL3158 — the bytes are not what CI verified.
 */
export declare function fetchMarketplacePackage(entry: MarketplaceEntry, fetchBytes?: RegistryFetchBytes): Promise<{
    pkg: ExtensionPackage | null;
    diagnostics: ExtensionDiagnostic[];
}>;
/**
 * Permission diff between two manifest versions, for update
 * approval: anything newly granted needs fresh owner approval.
 */
export declare function permissionDiff(before: ExtensionPermissions, after: ExtensionPermissions): {
    added: string[];
    removed: string[];
};
