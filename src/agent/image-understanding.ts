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
  "I can't read this image right now — the small offline model can't see images. " +
  "With an internet connection, either add a free Gemini key in Settings, " +
  "or log in to your Kelik account and the online model will read it. " +
  "For offline reading, choose an Ollama vision model (llama3.2-vision) in Settings.";
export const NO_VISION_MESSAGE_UR =
  "Main ye tasveer abhi nahi parh sakta — chhota offline model tasveer nahi dekhta. " +
  "Tasveer parhne ke liye internet ke saath ya to Settings mein Gemini ki free key lagao, " +
  "ya Kelik account mein login karo (phir online model parhega). " +
  "Offline parhna hai to Settings mein Ollama ka vision model (llama3.2-vision) chuno.";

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

  const problems: string[] = [];
  const cfg = modelConfig(settings);
  if (cfg && brainCanSee(cfg)) {
    try {
      const req = buildVisionRequest(cfg, image, question);
      const res = await call(req.url, req.headers, req.body);
      if (res.ok) {
        const text = extractModelText(cfg.provider, await res.json()).trim();
        if (text) return { ok: true, answer: text, route: "brain", model: `${cfg.provider} ${cfg.name}` };
        problems.push(`${cfg.provider} answered with no text`);
      } else {
        problems.push(res.status === 401 || res.status === 403
          ? `${cfg.provider} refused the saved key`
          : res.status === 429
            ? `${cfg.provider} free limit is used up for now`
            : `${cfg.provider} could not read the image (error ${res.status}) — the chosen model may not support pictures`);
      }
    } catch {
      problems.push(`could not reach ${cfg.provider} (internet?)`);
    }
  } else if (cfg) {
    problems.push(`the chosen brain (${cfg.provider} ${cfg.name}) cannot see pictures`);
  }

  if (options.accountToken) {
    try {
      const base = accountsUrl(options.env || process.env, settings.account?.accountsUrl || "");
      const res = await call(`${base}/vision/describe`,
        { "content-type": "application/json", authorization: `Bearer ${options.accountToken}` },
        { imageBase64: image.base64, mimeType: image.mimeType, question: question.slice(0, 500) });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (res.ok && typeof data.answer === "string" && data.answer.trim()) {
        return { ok: true, answer: data.answer.trim(), route: "cloudflare", model: String(data.model || "Cloudflare Workers AI") };
      }
      problems.push(typeof data.error === "string" ? data.error : `Cloudflare vision error (${res.status})`);
    } catch {
      problems.push("could not reach Kelik Accounts on Cloudflare (internet?)");
    }
  }

  return {
    ok: false, route: "none",
    answer: (/[\u0600-\u06FF]|\b(tasveer|parho|kya dikh|batao|hai|nahi)\b/i.test(question) ? NO_VISION_MESSAGE_UR : NO_VISION_MESSAGE) + (problems.length ? ` (${problems.join("; ")}.)` : ""),
  };
}
