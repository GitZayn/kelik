/**
 * Image understanding (Zain, 2026-12-15): the user attaches an
 * image in chat and Kelik reads it — description + OCR (all
 * visible text) + the user's question about it.
 *
 * Honest routes, in order:
 *  1. The configured brain, when it can see (Gemini, Claude,
 *     OpenAI, OpenRouter vision models, Ollama vision models).
 *     The image goes only to the provider the user chose, with
 *     the user's own key — same rule as agent screenshots.
 *  2. Kelik Accounts on Zee Developers Cloudflare (Workers AI
 *     free tier) when the user is logged in. The image is sent
 *     for that one answer and is not stored.
 *  3. Neither available -> Kelik says so plainly. The small
 *     offline Mini model cannot read images, and Kelik never
 *     pretends it did. Offline image reading needs a local
 *     vision model (Ollama llama3.2-vision) in Settings.
 */
import { type ModelConfig } from "./brain.js";
import type { KelikSettings } from "./settings.js";
export interface KelikImage {
    /** Raw base64, no data: prefix. */
    base64: string;
    mimeType: string;
    name?: string;
    bytes: number;
}
export interface ImageAnswer {
    ok: boolean;
    answer: string;
    /** Which route actually read it: "brain" | "cloudflare" | "none" */
    route: "brain" | "cloudflare" | "none";
    model?: string;
}
export declare const MAX_IMAGE_BYTES: number;
/**
 * Validate an attached image from the chat page. Accepts a
 * data URL or raw base64. Throws with a plain-words reason.
 */
export declare function parseAttachedImage(input: unknown): KelikImage;
export declare const IMAGE_PROMPT: (question: string) => string;
/** Providers/models that can actually see. Text-only brains are skipped honestly. */
export declare function brainCanSee(cfg: ModelConfig): boolean;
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
/** Provider request for one image + question (exported for tests). */
export declare function buildVisionRequest(cfg: ModelConfig, image: KelikImage, question: string): {
    url: string;
    headers: Record<string, string>;
    body: unknown;
};
export declare const NO_VISION_MESSAGE: string;
export declare const NO_VISION_MESSAGE_UR: string;
/**
 * Read one attached image. Brain vision first, then the
 * Cloudflare accounts vision endpoint (login required), then
 * an honest no-route answer. Never fakes a description.
 */
export declare function describeImage(settings: KelikSettings, image: KelikImage, question: string, options?: {
    fetchImpl?: FetchImpl;
    accountToken?: string | null;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
}): Promise<ImageAnswer>;
export {};
