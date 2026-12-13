/**
 * Kelik Studio — Head & Footer store layer (spec 3.20.4):
 * site-wide (layout HEAD) and per-page saves behind the build
 * gate. Pure source transforms live in head-footer-pure.ts so
 * the hosted Studio shares them.
 */
import type { EditorStore } from "../editor/store.js";
import { type HeadFooterData } from "./head-footer-pure.js";
import { type HeaderFooterDesign } from "./header-footer-builder.js";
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
/**
 * Save the owner's custom header/footer design (Header Builder +
 * Footer Builder) into the shared layout behind the build gate.
 * Creates layouts/main.kelik when the site has no layout yet, so
 * the design appears on every page. A refused build restores the
 * previous layout.
 */
export declare function applyHeaderFooterDesignToStore(store: EditorStore, design: HeaderFooterDesign): Promise<{
    file: string;
}>;
export interface HeaderFooterLibrary {
    designs: {
        name: string;
        file: string;
        isDefault: boolean;
    }[];
    pages: {
        file: string;
        label: string;
        layout: string | null;
    }[];
}
/** Every named header/footer design (layout) + per-page assignment. */
export declare function getHeaderFooterLibrary(store: EditorStore): HeaderFooterLibrary;
/** Save a design under a library name (default "main"). */
export declare function applyNamedHeaderFooterDesignToStore(store: EditorStore, design: HeaderFooterDesign, name: string): Promise<{
    file: string;
    name: string;
}>;
/** Assign one page to a named design (null/main = default). */
export declare function assignHeaderFooterToPage(store: EditorStore, file: string, layoutName: string | null): Promise<HeaderFooterLibrary>;
