import { type ModelConfig } from "./brain.js";
import type { KelikSettings } from "./settings.js";
export interface GeneratedImage {
    ok: boolean;
    reply: string;
    route: "api-key" | "cloudflare" | "none";
    model?: string;
    /** Raw base64, no data: prefix. Present when ok. */
    base64?: string;
    mimeType?: string;
    prompt?: string;
    forWebsite?: boolean;
    /** Saved file path on this PC, when saveDir was given. */
    savedPath?: string;
}
/**
 * Is this chat text asking Kelik to MAKE an image? Returns the
 * image prompt, or null. Reading an attached image and making
 * a website are different requests and must not match.
 */
export declare function parseImageRequest(text: string): {
    prompt: string;
    forWebsite: boolean;
} | null;
/**
 * Realistic by default (Zain: "image realistic nhi hai, to
 * lagao"): photo-style prompts get photorealistic detail added
 * before they reach FLUX / the user's key. Logos, drawings and
 * other deliberately non-photo styles are left exactly as asked.
 */
export declare function enhanceRealisticPrompt(prompt: string): string;
/** Providers whose saved key can actually draw. */
export declare function brainCanDraw(cfg: ModelConfig): boolean;
type FetchImpl = (url: string, init: {
    method: string;
    headers: Record<string, string>;
    body: string;
}) => Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
    text(): Promise<string>;
}>;
/** Provider request for one image (exported for tests). */
export declare function buildImageRequest(cfg: ModelConfig, prompt: string): {
    url: string;
    headers: Record<string, string>;
    body: unknown;
    model: string;
};
/** Pull base64 image bytes out of a provider reply, any shape. */
export declare function extractGeneratedImage(provider: string, data: unknown): {
    base64: string;
    mimeType: string;
} | null;
export declare const NO_IMAGE_GEN_MESSAGE: string;
export declare const NO_IMAGE_GEN_MESSAGE_UR: string;
/** Save a generated image on this PC; returns the file path. */
export declare function saveGeneratedImage(dir: string, image: {
    base64: string;
    mimeType: string;
}, prompt: string, now?: number): string;
/**
 * Make one image from a chat request. Returns null when the
 * text is not an image request (normal chat continues).
 */
export declare function generateImageFromChat(settings: KelikSettings, text: string, options?: {
    fetchImpl?: FetchImpl;
    accountToken?: string | null;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
    saveDir?: string;
}): Promise<GeneratedImage | null>;
/**
 * Make one image for a direct prompt (realtime painting uses
 * this: generate first, then the brush paints it on canvas).
 * Same honest routes: user's key, Kelik account, then the
 * small anonymous Kelik Accounts allowance (per-IP cap on the
 * server) so painting works before login too.
 */
export declare function generateImageForPrompt(settings: KelikSettings, promptIn: string, options?: {
    fetchImpl?: FetchImpl;
    accountToken?: string | null;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
    saveDir?: string;
    forWebsite?: boolean;
    sourceText?: string;
}): Promise<GeneratedImage>;
export {};
