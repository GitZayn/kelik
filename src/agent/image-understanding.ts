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
import { modelConfig, extractModelText, type ModelConfig } from "./brain.js";
import type { KelikSettings } from "./settings.js";
import { accountsUrl } from "./cloud-account.js";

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

export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

/** Magic-byte check so a renamed file is never sent as an image. */
function sniffMime(buf: Buffer): string | null {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buf.length > 6 && /^GIF8[79]a/.test(buf.toString("ascii", 0, 6))) return "image/gif";
  return null;
}

/**
 * Validate an attached image from the chat page. Accepts a
 * data URL or raw base64. Throws with a plain-words reason.
 */
export function parseAttachedImage(input: unknown): KelikImage {
  const raw = (input ?? {}) as Record<string, unknown>;
  let data = typeof raw.dataUrl === "string" ? raw.dataUrl
    : typeof raw.base64 === "string" ? raw.base64 : "";
  let declared = typeof raw.mimeType === "string" ? raw.mimeType.toLowerCase() : "";
  const m = data.match(/^data:([^;,]+);base64,(.*)$/s);
  if (m) { declared = declared || m[1].toLowerCase(); data = m[2]; }
  data = data.replace(/\s/g, "");
  if (!data) throw new Error("No image was attached.");
  if (data.length > Math.ceil(MAX_IMAGE_BYTES * 1.4)) {
    throw new Error("That image is too big (over 6 MB). Send a smaller one.");
  }
  let buf: Buffer;
  try { buf = Buffer.from(data, "base64"); } catch { throw new Error("That image could not be read."); }
  if (!buf.length) throw new Error("That image could not be read.");
  if (buf.length > MAX_IMAGE_BYTES) throw new Error("That image is too big (over 6 MB). Send a smaller one.");
  const mime = sniffMime(buf);
  if (!mime || !IMAGE_MIMES.has(mime)) {
    throw new Error("That file is not a PNG, JPG, WebP or GIF image, so Kelik cannot read it as a picture.");
  }
  if (declared && IMAGE_MIMES.has(declared) && declared !== mime) {
    // Trust the bytes, not the label.
  }
  return {
    base64: buf.toString("base64"),
    mimeType: mime,
    name: typeof raw.name === "string" ? raw.name.slice(0, 120) : undefined,
    bytes: buf.length,
  };
}

export const IMAGE_PROMPT = (question: string) =>
  `You are Kelik, reading an image the user attached in chat. ` +
  `First describe what is in the image in 2-4 short sentences. ` +
  `Then, under "Text in the image:", transcribe ALL visible text exactly as written (OCR), line by line; if there is no text, write "No text in the image." ` +
  `Do not identify people by name; describe people only in general terms. ` +
  `If something is unclear, say so instead of guessing. ` +
  `Reply in the same language style as the user's question (Roman Urdu/English mix is fine). ` +
  `User's question: ${question.trim() || "What is in this image? Read any text in it."}`;

/** Providers/models that can actually see. Text-only brains are skipped honestly. */
export function brainCanSee(cfg: ModelConfig): boolean {
  const name = cfg.name.toLowerCase();
  if (cfg.provider === "gemini" || cfg.provider === "anthropic") return true;
  if (cfg.provider === "ollama") return /vision|llava|moondream|qwen.*vl|minicpm/.test(name);
  if (cfg.provider === "groq") return /vision|llama-4|scout|maverick/.test(name);
  // OpenAI / OpenRouter / other: assume vision unless clearly text-only.
  return !/gpt-oss|text|embed/.test(name);
}

/** Vision model on the same provider/key when the text brain cannot see. */
const VISION_MODELS: Record<string, string> = {
  groq: "meta-llama/llama-4-scout-17b-16e-instruct",
  openai: "gpt-4o-mini",
  openrouter: "google/gemini-2.5-flash",
  ollama: "llama3.2-vision",
};
export function visionConfig(cfg: ModelConfig): ModelConfig {
  if (brainCanSee(cfg)) return cfg;
  const name = VISION_MODELS[cfg.provider];
  return name ? { ...cfg, name } : cfg;
}

type FetchImpl = (url: string, init: { method: string; headers: Record<string, string>; body: string }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

/** Provider request for one image + question (exported for tests). */
export function buildVisionRequest(cfg: ModelConfig, image: KelikImage, question: string):
  { url: string; headers: Record<string, string>; body: unknown } {
  const prompt = IMAGE_PROMPT(question);
  if (cfg.provider === "gemini") {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.name)}:generateContent`,
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: {
        contents: [{ role: "user", parts: [
          { text: prompt },
          { inlineData: { mimeType: image.mimeType, data: image.base64 } },
        ] }],
        generationConfig: { temperature: 0.2 },
      },
    };
  }
  if (cfg.provider === "anthropic") {
    return {
      url: "https://api.anthropic.com/v1/messages",
      headers: { "content-type": "application/json", "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01" },
      body: {
        model: cfg.name, max_tokens: 1500, temperature: 0.2,
        messages: [{ role: "user", content: [
          { type: "image", source: { type: "base64", media_type: image.mimeType, data: image.base64 } },
          { type: "text", text: prompt },
        ] }],
      },
    };
  }
  return {
    url: `${cfg.baseUrl}/chat/completions`,
    headers: {
      "content-type": "application/json",
      ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}),
    },
    body: {
      model: cfg.name, temperature: 0.2, max_tokens: 1500,
      messages: [{ role: "user", content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.base64}` } },
      ] }],
    },
  };
}

export const NO_VISION_MESSAGE =
  "I couldn't read that image just now. Please try again in a little while.";
export const NO_VISION_MESSAGE_UR =
  "Main ye tasveer abhi nahi parh saka. Thodi dair baad dobara try karo.";

/**
 * Read one attached image. Brain vision first, then the
 * Cloudflare accounts vision endpoint (login required), then
 * an honest no-route answer. Never fakes a description.
 */
export async function describeImage(
  settings: KelikSettings,
  image: KelikImage,
  question: string,
  options: {
    fetchImpl?: FetchImpl;
    accountToken?: string | null;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
  } = {},
): Promise<ImageAnswer> {
  const fetchImpl = options.fetchImpl || (globalThis.fetch as unknown as FetchImpl);
  const timeoutMs = options.timeoutMs ?? 60_000;
  const call = async (url: string, headers: Record<string, string>, body: unknown) =>
    Promise.race([
      fetchImpl(url, { method: "POST", headers, body: JSON.stringify(body) }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);

  const cfg = modelConfig(settings);
  if (cfg) {
    const vcfg = visionConfig(cfg);
    if (brainCanSee(vcfg)) {
      try {
        const req = buildVisionRequest(vcfg, image, question);
        const res = await call(req.url, req.headers, req.body);
        if (res.ok) {
          const text = extractModelText(vcfg.provider, await res.json()).trim();
          if (text) return { ok: true, answer: text, route: "brain", model: "Kelik" };
        }
      } catch { /* fall through to Kelik Accounts vision */ }
    }
  }

  // Kelik Accounts vision: logged-in token when present,
  // free-tier anonymous (server-capped) otherwise. Always
  // attempted so a text-only brain never blocks image reading.
  try {
    const base = accountsUrl(options.env || process.env, settings.account?.accountsUrl || "");
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (options.accountToken) headers.authorization = `Bearer ${options.accountToken}`;
    const res = await call(`${base}/vision/describe`, headers,
      { imageBase64: image.base64, mimeType: image.mimeType, question: question.slice(0, 500) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok && typeof data.answer === "string" && data.answer.trim()) {
      return { ok: true, answer: data.answer.trim(), route: "cloudflare", model: "Kelik" };
    }
    if (res.status === 429 && typeof data.error === "string" && data.error.trim()) {
      return { ok: false, route: "none", answer: data.error.trim() };
    }
  } catch { /* clean message below */ }

  return {
    ok: false, route: "none",
    answer: /[\u0600-\u06FF]|\b(tasveer|parho|kya dikh|batao|hai|nahi)\b/i.test(question)
      ? NO_VISION_MESSAGE_UR : NO_VISION_MESSAGE,
  };
}
