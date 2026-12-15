import type { KelikImage } from "./image-understanding.js";
export interface ImagePoint {
    /** Normalized 0..1 across the image. */
    x: number;
    y: number;
    colour: string;
    /** Share of image pixels matching, 0..1 (colour route). */
    coverage?: number;
    route: "colour" | "vision";
}
export declare const COLOUR_WORDS: Record<string, string[]>;
/** "point to the red…" / "jahan red color hai uder mouse point karo" */
export declare function parsePointRequest(text: string): {
    colour: string | null;
} | null;
/**
 * Find the largest blob of `colour` in RGBA pixels and return
 * its centroid (normalized). Null when nothing matches.
 */
export declare function detectColourPoint(rgba: Uint8Array | Buffer, width: number, height: number, colour: string): ImagePoint | null;
/** Minimal PNG decoder (8/16-bit, non-interlaced) — no new deps. */
export declare function decodePng(buf: Buffer): {
    rgba: Buffer;
    width: number;
    height: number;
} | null;
/** Colour point straight from image bytes (PNG), else null. */
export declare function colourPointInImage(image: KelikImage, colour: string): ImagePoint | null;
/** Validate a colour point computed in the chat page canvas. */
export declare function clientColourPoint(raw: unknown, colour: string): ImagePoint | null;
/** Parse {"x":0.5,"y":0.5} from a vision model reply. */
export declare function parseVisionPoint(text: string): ImagePoint | null;
export declare const POINT_VISION_QUESTION: (ask: string) => string;
