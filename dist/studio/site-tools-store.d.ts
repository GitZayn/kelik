/**
 * Kelik Studio — Site tools store layer (editor Studio).
 *
 * Reads/writes the shared site-tools state in kelik.json
 * (`siteTools`) and applies it to the site's pages (and shared
 * layout, when there is one) behind the build gate: a refused
 * build restores every touched file, kelik.json included.
 * Hosted Studio uses the same pure model (site-tools.ts) over
 * its in-browser project state.
 */
import type { EditorStore } from "../editor/store.js";
import { STARTER_PATTERNS } from "./patterns.js";
import { siteToolsSummary, type SiteToolsState } from "./site-tools.js";
export interface SiteToolsView {
    state: SiteToolsState;
    pages: {
        file: string;
        path: string;
        label: string;
    }[];
    starterPatterns: typeof STARTER_PATTERNS;
    summary: ReturnType<typeof siteToolsSummary>;
    syncedUsage: {
        blockId: string;
        placements: number;
        pages: {
            file: string;
            placements: number;
        }[];
    }[];
    layoutFile: string | null;
}
export type SiteToolsAction = {
    kind: "insert-pattern";
    patternId: string;
    file: string;
    atIndex: number;
} | {
    kind: "save-section-pattern";
    file: string;
    sectionIndex: number;
    name: string;
} | {
    kind: "insert-synced";
    blockId: string;
    file: string;
    atIndex: number;
} | {
    kind: "convert-section-synced";
    file: string;
    sectionIndex: number;
    name: string;
} | {
    kind: "delete-synced";
    blockId: string;
    mode: "detach" | "remove";
} | {
    kind: "rename-page";
    file: string;
    slug: string;
} | {
    kind: "apply";
};
export declare function getSiteTools(store: EditorStore): SiteToolsView;
/**
 * Save site-tools state and apply it (plus one optional action:
 * insert a pattern/synced block, save/convert a section, rename
 * a page address) behind the build gate.
 */
export declare function applySiteTools(store: EditorStore, rawState: unknown, action?: SiteToolsAction): Promise<SiteToolsView & {
    notes: string[];
}>;
