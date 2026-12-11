/**
 * Figma → Kelik mapper (spec 3.16).
 *
 * Pure and deterministic: the same Figma document always maps
 * to the same Kelik project. Auto-layout frames become
 * COLUMNS/stacked sections, text becomes headings/paragraphs
 * by size, solid fills become theme tokens, button-shaped
 * frames become pill links. Anything Kelik cannot represent
 * exactly (vectors, blur, non-linear gradients, blend modes)
 * is NEVER silently dropped: it becomes a `// TODO(figma):`
 * comment in the generated source and an entry in the import
 * report naming the Figma node.
 */
import type { FigmaColor, FigmaNode } from "./types.js";
export interface FigmaTodo {
    nodeId: string;
    nodeName: string;
    kind: string;
    message: string;
}
export interface FigmaPageInfo {
    slug: string;
    title: string;
    file: string;
    path: string;
    frameName: string;
}
export interface FigmaMapResult {
    /** Project-relative path → text content (images are separate assets). */
    files: Record<string, string>;
    pages: FigmaPageInfo[];
    tokens: Record<string, string>;
    todos: FigmaTodo[];
    /** Node ids whose image fills should be exported (filled by the caller). */
    imageNodeIds: string[];
    fontNotes: string[];
    siteName: string;
}
export interface FigmaMapOptions {
    /** nodeId → project-relative image path (e.g. "images/hero.png"). */
    imageFiles?: Map<string, string>;
    /** File display name from the Figma API (site name fallback). */
    fileName?: string;
}
export declare function figmaColorToCss(color: FigmaColor, paintOpacity?: number): string;
/**
 * Map a Figma document to a Kelik project file map. Image fills
 * are referenced through options.imageFiles; nodes missing
 * there are collected in result.imageNodeIds so the caller can
 * export them and re-map (the CLI does exactly that).
 */
export declare function mapFigmaFile(file: {
    name?: string;
    document: FigmaNode;
}, options?: FigmaMapOptions): FigmaMapResult;
/** Render the FIGMA-IMPORT.md report. */
export declare function figmaImportReport(result: FigmaMapResult, images: {
    nodeId: string;
    file: string;
}[]): string;
