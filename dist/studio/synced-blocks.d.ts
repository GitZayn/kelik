/**
 * Kelik Studio — Synced reusable blocks (shared, browser-safe).
 *
 * A synced block is saved once and placed on as many pages as
 * the owner likes. Editing it updates every placement — the
 * "edit once, updates everywhere" behaviour owners expect from
 * a reusable block.
 *
 * How it works, in plain Kelik: each placement is a
 * `USE "SyncedPromo"` line, and every page carrying a placement
 * also carries the matching `COMPONENT "SyncedPromo"`
 * declaration (the single source of truth is the library entry
 * in kelik.json `siteTools.synced`; Studio rewrites the
 * declaration on every page when the block changes). Because
 * placements are real language constructs, they survive the
 * Builder, the printer, publish proofs and rollback — there is
 * no hidden runtime state. Detaching a placement replaces the
 * USE with a plain copy the owner can edit freely.
 */
export interface SyncedBlock {
    id: string;
    name: string;
    /** COMPONENT name placements USE, e.g. "SyncedPromoBanner". */
    component: string;
    /** Kelik body fragment — the one copy every placement renders. */
    source: string;
    createdAt: string;
    updatedAt: string;
}
export interface SyncedPage {
    file: string;
    source: string;
}
export declare function syncedComponentName(name: string, taken: ReadonlySet<string>): string;
export declare function createSyncedBlock(library: SyncedBlock[], input: {
    name: string;
    source: string;
    now?: string;
}): SyncedBlock[];
/** The COMPONENT declaration a page carries for this block. */
export declare function syncedDeclaration(block: SyncedBlock): string;
/**
 * Make sure a page carries the current declaration: replace the
 * existing COMPONENT of the same name, or insert one just before
 * BODY. Returns the (possibly unchanged) source.
 */
export declare function ensureSyncedDeclaration(pageSource: string, block: SyncedBlock): string;
/** How many placements of this block a page carries. */
export declare function countSyncedUses(pageSource: string, block: SyncedBlock): number;
export interface SyncedUsage {
    blockId: string;
    /** Total placements across all pages. */
    placements: number;
    pages: {
        file: string;
        placements: number;
    }[];
}
export declare function syncedUsage(pages: SyncedPage[], block: SyncedBlock): SyncedUsage;
/** Place a synced block on a page at a section position. */
export declare function insertSyncedBlock(pageSource: string, block: SyncedBlock, atIndex: number): string;
/**
 * Rewrite the declaration on every page that carries the block.
 * Returns the updated pages and the files that actually changed.
 */
export declare function propagateSyncedBlock(pages: SyncedPage[], block: SyncedBlock): {
    pages: SyncedPage[];
    changed: string[];
};
/**
 * Edit a synced block once: update the library entry and rewrite
 * every page carrying it, in one step.
 */
export declare function editSyncedBlockEverywhere(pages: SyncedPage[], library: SyncedBlock[], id: string, source: string, now?: string): {
    pages: SyncedPage[];
    library: SyncedBlock[];
    changed: string[];
};
/**
 * Detach every placement on one page: each USE becomes a plain
 * copy of the current content, and the declaration is removed.
 * The detached copies no longer follow the synced block.
 */
export declare function detachSyncedBlock(pageSource: string, block: SyncedBlock): string;
/** Remove every placement on one page (and the declaration). */
export declare function removeSyncedBlock(pageSource: string, block: SyncedBlock): string;
/**
 * Turn an existing section into a synced block: save it to the
 * library and replace the section with a placement, so future
 * edits flow back to this page too.
 */
export declare function convertSectionToSynced(library: SyncedBlock[], pageSource: string, sectionIndex: number, name: string, now?: string): {
    library: SyncedBlock[];
    pageSource: string;
    block: SyncedBlock;
};
/**
 * Delete a synced block from the library. Placements are either
 * detached into plain copies (default, nothing disappears) or
 * removed — the caller confirms which with the owner.
 */
export declare function deleteSyncedBlock(pages: SyncedPage[], library: SyncedBlock[], id: string, mode?: "detach" | "remove"): {
    pages: SyncedPage[];
    library: SyncedBlock[];
    changed: string[];
};
/** Coerce untrusted JSON into a synced-block library. */
export declare function parseSyncedLibrary(value: unknown): SyncedBlock[];
