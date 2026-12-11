/**
 * Figma REST API client (spec 3.16).
 *
 * Reads a design file with a personal access token and exports
 * image fills as PNGs. The token is used only in the
 * X-Figma-Token request header: it is never written to disk,
 * never included in generated files, and never logged.
 */
import type { FigmaFileResponse } from "./types.js";
/**
 * Where a user's own Figma token may live locally (spec 3.16).
 * Every Kelik user creates their OWN free token in their OWN
 * Figma account — there is no shared or embedded token. The
 * file lives outside every project (~/.kelik/figma-token,
 * mode 0600) and is written only by `kelik figma --save-token`.
 */
export declare function figmaTokenFilePath(homeDir?: string): string;
/** Read the saved token file, or null when absent/empty. */
export declare function readSavedFigmaToken(homeDir?: string): string | null;
/**
 * Token resolution order: --token flag, then FIGMA_TOKEN env,
 * then the saved ~/.kelik/figma-token file. Returns null when
 * the user has not provided one anywhere.
 */
export declare function resolveFigmaToken(flagToken?: string, homeDir?: string): string | null;
export type FetchFn = (url: string, init?: {
    headers?: Record<string, string>;
}) => Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
    arrayBuffer(): Promise<ArrayBuffer>;
}>;
export declare class FigmaError extends Error {
    readonly status: number | null;
    constructor(message: string, status?: number | null);
}
/** The exact guidance shown when no token is available. */
export declare const MISSING_TOKEN_MESSAGE: string;
/**
 * Extract the file key from a Figma URL or a bare key.
 * Accepts figma.com/design/<key>/..., figma.com/file/<key>/...,
 * figma.com/proto/<key>/... and bare keys (alphanumeric, 10+ chars).
 */
export declare function parseFigmaFileKey(input: string): string;
export interface FigmaClientOptions {
    token?: string;
    fetchFn?: FetchFn;
    baseUrl?: string;
    /** Home directory override for the saved-token lookup (tests). */
    homeDir?: string;
}
export declare class FigmaClient {
    private readonly token;
    private readonly fetchFn;
    private readonly baseUrl;
    constructor(options?: FigmaClientOptions);
    private getJson;
    /** GET /v1/files/{key} — the full document tree. */
    getFile(fileKey: string): Promise<FigmaFileResponse>;
    /**
     * GET /v1/images/{key}?ids=...&format=png&scale=2 — export URLs
     * for the given node ids. Nodes Figma cannot render map to null.
     */
    getImageUrls(fileKey: string, nodeIds: string[]): Promise<Record<string, string | null>>;
    /** Download an exported image URL as bytes (no token header: Figma URLs are signed). */
    downloadImage(url: string): Promise<Uint8Array>;
}
