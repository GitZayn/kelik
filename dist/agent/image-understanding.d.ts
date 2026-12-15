/**
 * Image understanding (Zain, 2026-12-15): the user attaches an
 * image in chat and Kelik reads it — description + OCR (all
 * visible text) + the user's question about it.
 *
 * Routes, in order (image attach ALWAYS goes to a vision
 * route, whatever the text brain is — Zain PC 3.20.52 bug:
 * text-only Groq brain refused the image outright):
 *  1. The configured provider's VISION model with the user's
 *     own key: the chosen model when it can see, otherwise a
 *     vision model on the same provider/key (e.g. Groq text
 *     brain -> Groq Llama 4 Scout for the image only).
 *  2. Kelik Accounts on Zee Developers Cloudflare (Workers AI
 *     free tier), logged in or free-tier anonymous (capped).
 *     The image is sent for that one answer, never stored.
 *  3. Neither reachable -> one clean try-again line. Internal
 *     model/provider names never reach the user.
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
export declare function visionConfig(cfg: ModelConfig): ModelConfig;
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
export declare const NO_VISION_MESSAGE = "I couldn't read that image just now. Please try again in a little while.";
export declare const NO_VISION_MESSAGE_UR = "Main ye tasveer abhi nahi parh saka. Thodi dair baad dobara try karo.";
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
