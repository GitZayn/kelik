/**
 * Kelik Studio — media depth (parity): search, folder filter
 * and bulk selection over the media library listing.
 *
 * Shared, browser-safe: operates on the listing shape both
 * Studios already render (path/alt/folder/kind/…). The store
 * writes (folders, bulk alt) live in media.ts; this module is
 * the pure query layer so editor Studio and hosted Studio
 * filter identically.
 */
export interface MediaListingEntry {
    path: string;
    alt: string;
    folder?: string;
    title?: string;
    caption?: string;
    kind: string;
    bytes: number;
    addedAt: string;
    usedIn: string[];
    missingAlt: boolean;
}
export type MediaSort = "newest" | "oldest" | "name" | "largest" | "smallest";
export interface MediaQuery {
    query?: string;
    /** Folder name, "" for unfiled, undefined for all. */
    folder?: string;
    kind?: string;
    missingAltOnly?: boolean;
    unusedOnly?: boolean;
    sort?: MediaSort;
}
export declare function searchMedia<T extends MediaListingEntry>(entries: T[], query?: MediaQuery): T[];
export declare function mediaFolderCounts(entries: MediaListingEntry[]): {
    name: string;
    count: number;
}[];
export declare function mediaSummary(entries: MediaListingEntry[]): {
    total: number;
    missingAlt: number;
    unused: number;
    folders: number;
    totalBytes: number;
};
/** Suggested alt text from a filename, for bulk review (never auto-applied). */
export declare function suggestedAltFromPath(path: string): string;
export declare function bulkAltPlan(entries: MediaListingEntry[], paths: string[], alt: string): {
    path: string;
    alt: string;
}[];
