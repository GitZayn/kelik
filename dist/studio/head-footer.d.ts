/**
 * Kelik Studio — Head & Footer store layer (spec 3.20.4):
 * site-wide (layout HEAD) and per-page saves behind the build
 * gate. Pure source transforms live in head-footer-pure.ts so
 * the hosted Studio shares them.
 */
import type { EditorStore } from "../editor/store.js";
import { type HeadFooterData } from "./head-footer-pure.js";
export { HEAD_FOOTER_EMPTY, applyHeadFooterToSource, headFooterFromSource, headFooterLines, validateHeadFooterData, type HeadFooterData, } from "./head-footer-pure.js";
export interface HeadFooterScope {
    /** "site" = layout HEAD (or every page); "page" = one page file. */
    scope: "site" | "page";
    file?: string;
}
export interface HeadFooterView {
    site: HeadFooterData;
    siteFile: string | null;
    pages: {
        file: string;
        label: string;
        data: HeadFooterData;
    }[];
}
export declare function getHeadFooter(store: EditorStore): HeadFooterView;
/**
 * Save head/footer entries for a scope behind the build gate.
 * Site scope writes the layout (or every page when there is no
 * layout); page scope writes that page only. A refused build
 * restores every touched file.
 */
export declare function applyHeadFooter(store: EditorStore, scope: HeadFooterScope, data: HeadFooterData): Promise<HeadFooterView>;
