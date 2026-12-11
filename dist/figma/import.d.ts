/**
 * Figma import orchestration (spec 3.16): fetch the file,
 * export image fills, map to a Kelik project, and (for the
 * CLI) write it to disk. Image bytes travel separately from
 * the text file map so binary PNGs are never mangled by
 * UTF-8 string handling.
 */
import { type FetchFn } from "./client.js";
import { type FigmaMapResult } from "./map.js";
export interface FigmaAsset {
    /** Project-relative path, e.g. "images/hero.png". */
    path: string;
    bytes: Uint8Array;
    nodeId: string;
}
export interface FigmaImportResult {
    map: FigmaMapResult;
    assets: FigmaAsset[];
    reportMarkdown: string;
    fileKey: string;
}
export interface FigmaImportOptions {
    token?: string;
    fetchFn?: FetchFn;
    homeDir?: string;
}
/**
 * Import a Figma file (URL or key) into a Kelik project.
 * Two passes: map once to discover image nodes, export them,
 * then map again with the image files wired in. Nodes whose
 * export fails get an SVG placeholder plus a report TODO —
 * never a broken IMAGE source.
 */
export declare function importFigma(input: string, options?: FigmaImportOptions): Promise<FigmaImportResult>;
/** Write an import result to disk (text files + binary assets). */
export declare function writeFigmaProject(dir: string, result: FigmaImportResult): string[];
