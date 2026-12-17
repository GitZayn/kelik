/**
 * Image generation (Zain, 2026-12-15): "tasveer banao ..." in
 * chat -> Kelik makes a real image, shows it in the chat and
 * saves the file on this PC (generated-images folder), ready
 * to use in a website.
 *
 * Honest routes, in order:
 *  1. The user's own API key, when that provider can draw
 *     (OpenAI gpt-image, Gemini image model, OpenRouter image
 *     models). The prompt goes only to the provider the user
 *     chose, with the user's own key.
 *  2. Kelik Accounts on Zee Developers Cloudflare (Workers AI
 *     FLUX.2 [dev] realistic model) when the user is logged in. The prompt
 *     is sent for that one image; the image is not stored
 *     centrally.
 *  3. Neither available -> Kelik says so plainly. The small
 *     offline Mini model cannot draw, and Kelik never sends a
 *     fake or stock picture pretending it made one.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { modelConfig, type ModelConfig } from "./brain.js";
import type { KelikSettings } from "./settings.js";
import { accountsUrl } from "./cloud-account.js";
import { parsePaintCommand } from "./painting.js";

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

const IMAGE_NOUN = /\b(image|picture|photo|tasveer|taswir|poster|wallpaper|illustration|drawing|logo)\b/i;
const MAKE_VERB = /\b(make|generate|create|draw|design|banao|bana do|bana|banado|banaein|chahiye)\b/i;

/**
 * Is this chat text asking Kelik to MAKE an image? Returns the
 * image prompt, or null. Reading an attached image and making
 * a website are different requests and must not match.
 */
export function parseImageRequest(text: string): { prompt: string; forWebsite: boolean } | null {
  const raw = String(text || "").trim();
  if (!raw || raw.length > 600) return null;
  // Canva-named design work belongs to the Canva MCP tools,
  // never local image generation (Zain PC 2026-12-17: a Canva
  // poster request produced a random dragon image).
  if (/\bcanva\b/i.test(raw)) return null;
  // Realtime cursor painting is its own canvas flow, never image generation.
  if (parsePaintCommand(raw)) return null;
  const t = raw.replace(/^(hey |hi |hello )?(kelik|kelic|ke lick)[, ]*/i, "").trim();
  if (!IMAGE_NOUN.test(t) || !MAKE_VERB.test(t)) return null;
  // "website banao" with no picture asked for is not this.
  if (/\b(website|site|web ?page)\b/i.test(t) && !/\b(image|picture|photo|tasveer|poster|logo)\b/i.test(t)) return null;
  const forWebsite = /\b(website|site|web ?page|homepage|hero)\b/i.test(t);
  let prompt = t
    .replace(/\b(please|plz|zara|mujhe|mere liye|meri website ke liye|website ke liye|for my website|for the website)\b/gi, " ")
    .replace(/^(make|generate|create|draw|design)\s+(me\s+)?(an?\s+|the\s+)?(image|picture|photo|poster|wallpaper|illustration|drawing|logo)\s+(of|showing|with)?\s*/i, "")
    .replace(/^(ek\s+)?(tasveer|taswir|image|picture|photo|poster|logo)\s+(banao|bana do|banado|banaein)\s*/i, "")
    .replace(/\s+(ki|ka|ke)?\s*(tasveer|taswir|image|picture|photo|poster|logo)\s+(banao|bana do|banado|banaein|chahiye)\s*$/i, "")
    .replace(/\s+(banao|bana do|banado|banaein)\s*$/i, "")
    .replace(/\s+/g, " ").trim();
  if (!prompt || prompt.length < 3) prompt = t;
  return { prompt: prompt.slice(0, 500), forWebsite };
}

/**
 * Realistic by default (Zain: "image realistic nhi hai, to
 * lagao"): photo-style prompts get photorealistic detail added
 * before they reach FLUX / the user's key. Logos, drawings and
 * other deliberately non-photo styles are left exactly as asked.
 */
export function enhanceRealisticPrompt(prompt: string): string {
  const t = String(prompt || "").trim();
  if (!t) return t;
  if (/\b(logo|icon|cartoon|anime|illustration|drawing|sketch|painting|watercolou?r|pixel art|vector|flat design|poster|wallpaper|3d render|clay|sticker)\b/i.test(t)) return t;
  if (/photorealistic|realistic|real photo|dslr|cinematic/i.test(t)) return t;
  return `${t}, photorealistic, lifelike detail, natural lighting, sharp focus, high detail, real photograph`;
}

/** Providers whose saved key can actually draw. */
export function brainCanDraw(cfg: ModelConfig): boolean {
  return cfg.provider === "openai" || cfg.provider === "gemini" || cfg.provider === "openrouter";
}

type FetchImpl = (url: string, init: { method: string; headers: Record<string, string>; body: string }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

/** Provider request for one image (exported for tests). */
export function buildImageRequest(cfg: ModelConfig, prompt: string):
  { url: string; headers: Record<string, string>; body: unknown; model: string } {
  if (cfg.provider === "gemini") {
    const model = /image|imagen/i.test(cfg.name) ? cfg.name : "gemini-2.5-flash-image";
    return {
      model,
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: {
        contents: [{ role: "user", parts: [{ text: enhanceRealisticPrompt(prompt) }] }],
        generationConfig: { responseModalities: ["IMAGE"] },
      },
    };
  }
  if (cfg.provider === "openrouter") {
    const model = /image/i.test(cfg.name) ? cfg.name : "google/gemini-2.5-flash-image";
    return {
      model,
      url: `${cfg.baseUrl}/chat/completions`,
      headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
      body: {
        model, modalities: ["image", "text"],
        messages: [{ role: "user", content: enhanceRealisticPrompt(prompt) }],
      },
    };
  }
  // OpenAI images API.
  const model = /image|dall/i.test(cfg.name) ? cfg.name : "gpt-image-1";
  return {
    model,
    url: `${cfg.baseUrl}/images/generations`,
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
    body: { model, prompt: enhanceRealisticPrompt(prompt), n: 1, size: "1536x1024", quality: "high" },
  };
}

/** Pull base64 image bytes out of a provider reply, any shape. */
export function extractGeneratedImage(provider: string, data: unknown): { base64: string; mimeType: string } | null {
  const d = data as Record<string, any>;
  const candidates: Array<{ b64?: string; mime?: string }> = [];
  if (Array.isArray(d?.data)) for (const item of d.data) candidates.push({ b64: item?.b64_json });
  const parts = d?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) for (const p of parts) {
    const inline = p?.inlineData || p?.inline_data;
    if (inline?.data) candidates.push({ b64: inline.data, mime: inline.mimeType || inline.mime_type });
  }
  const images = d?.choices?.[0]?.message?.images;
  if (Array.isArray(images)) for (const im of images) {
    const url = String(im?.image_url?.url || im?.imageUrl?.url || "");
    const m = url.match(/^data:([^;,]+);base64,(.*)$/s);
    if (m) candidates.push({ b64: m[2], mime: m[1] });
  }
  if (typeof d?.imageBase64 === "string") candidates.push({ b64: d.imageBase64, mime: d.mimeType });
  if (typeof d?.image === "string") candidates.push({ b64: d.image });
  for (const c of candidates) {
    if (!c.b64) continue;
    const buf = Buffer.from(String(c.b64).replace(/\s/g, ""), "base64");
    const mime = sniffMime(buf);
    if (mime) return { base64: buf.toString("base64"), mimeType: mime };
  }
  return null;
}

function sniffMime(buf: Buffer): string | null {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50) return "image/png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export const NO_IMAGE_GEN_MESSAGE =
  "I can't make an image right now — the small offline model doesn't create images. " +
  "With an internet connection, either add a Gemini or OpenAI key in Settings, " +
  "or log in to your Kelik account and the online model will make it.";
export const NO_IMAGE_GEN_MESSAGE_UR =
  "Main abhi tasveer nahi bana sakta — chhota offline model tasveer nahi banata. " +
  "Tasveer banane ke liye internet ke saath ya to Settings mein Gemini ya OpenAI ki key lagao, " +
  "ya Kelik account mein login karo (phir online model tasveer banayega).";
const userUrdu = (s: string) => /[\u0600-\u06FF]|\b(tasveer|banao|bana do|chahiye|karo|hai|nahi|mera|meri)\b/i.test(s);

/** Save a generated image on this PC; returns the file path. */
export function saveGeneratedImage(dir: string, image: { base64: string; mimeType: string }, prompt: string, now = Date.now()): string {
  mkdirSync(dir, { recursive: true });
  const slug = prompt.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "kelik-image";
  const ext = image.mimeType === "image/jpeg" ? "jpg" : image.mimeType === "image/webp" ? "webp" : "png";
  const path = join(dir, `${slug}-${now}.${ext}`);
  writeFileSync(path, Buffer.from(image.base64, "base64"));
  return path;
}

/**
 * Make one image from a chat request. Returns null when the
 * text is not an image request (normal chat continues).
 */
export async function generateImageFromChat(
  settings: KelikSettings,
  text: string,
  options: {
    fetchImpl?: FetchImpl;
    accountToken?: string | null;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
    saveDir?: string;
  } = {},
): Promise<GeneratedImage | null> {
  const parsed = parseImageRequest(text);
  if (!parsed) return null;
  return generateImageForPrompt(settings, parsed.prompt, { ...options, forWebsite: parsed.forWebsite, sourceText: text });
}

/**
 * Make one image for a direct prompt (realtime painting uses
 * this: generate first, then the brush paints it on canvas).
 * Same honest routes: user's key, Kelik account, then the
 * small anonymous Kelik Accounts allowance (per-IP cap on the
 * server) so painting works before login too.
 */
export async function generateImageForPrompt(
  settings: KelikSettings,
  promptIn: string,
  options: {
    fetchImpl?: FetchImpl;
    accountToken?: string | null;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
    saveDir?: string;
    forWebsite?: boolean;
    sourceText?: string;
  } = {},
): Promise<GeneratedImage> {
  const prompt = String(promptIn || "").trim().slice(0, 500);
  const forWebsite = Boolean(options.forWebsite);
  const text = options.sourceText || prompt;
  const fetchImpl = options.fetchImpl || (globalThis.fetch as unknown as FetchImpl);
  const timeoutMs = options.timeoutMs ?? 120_000;
  const call = async (url: string, headers: Record<string, string>, body: unknown) =>
    Promise.race([
      fetchImpl(url, { method: "POST", headers, body: JSON.stringify(body) }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);

  const finish = (route: GeneratedImage["route"], model: string,
    img: { base64: string; mimeType: string }): GeneratedImage => {
    let savedPath: string | undefined;
    if (options.saveDir) {
      try { savedPath = saveGeneratedImage(options.saveDir, img, prompt); } catch { /* shown in chat anyway */ }
    }
    // No file address in the reply (Zain: "address kyun dy
    // raha hai") — the picture itself is the reply; saving on
    // this PC happens quietly for website use.
    const reply = userUrdu(text)
      ? "Tasveer bana di hai." + (forWebsite ? " Website mein lagane ke liye tayyar hai — kaho to hero image bana dun." : "")
      : "Here's your image." + (forWebsite ? " It's ready to use on your website — ask me to place it as the hero image." : "");
    return { ok: true, reply, route, model, base64: img.base64, mimeType: img.mimeType, prompt, forWebsite, savedPath };
  };

  const problems: string[] = [];
  const cfg = modelConfig(settings);
  if (cfg && brainCanDraw(cfg)) {
    try {
      const req = buildImageRequest(cfg, prompt);
      const res = await call(req.url, req.headers, req.body);
      if (res.ok) {
        const img = extractGeneratedImage(cfg.provider, await res.json());
        if (img) return finish("api-key", `${cfg.provider} ${req.model}`, img);
        problems.push(`${cfg.provider} answered with no image`);
      } else {
        problems.push(res.status === 401 || res.status === 403
          ? `${cfg.provider} refused the saved key`
          : res.status === 429
            ? `${cfg.provider} limit is used up for now`
            : `${cfg.provider} could not make the image (error ${res.status})`);
      }
    } catch {
      problems.push(`could not reach ${cfg.provider} (internet?)`);
    }
  } else if (cfg) {
    problems.push(`the chosen brain (${cfg.provider} ${cfg.name}) cannot make pictures`);
  }

  {
    try {
      const base = accountsUrl(options.env || process.env, settings.account?.accountsUrl || "");
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (options.accountToken) headers.authorization = `Bearer ${options.accountToken}`;
      const res = await call(`${base}/image/generate`, headers,
        { prompt: enhanceRealisticPrompt(prompt) });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (res.ok) {
        const img = extractGeneratedImage("cloudflare", data);
        if (img) return finish("cloudflare", String(data.model || "Cloudflare Workers AI (FLUX.2 dev)"), img);
      }
      problems.push(typeof data.error === "string" ? data.error : `Cloudflare image error (${res.status})`);
    } catch {
      problems.push("could not reach Kelik Accounts on Cloudflare (internet?)");
    }
  }

  return {
    ok: false, route: "none", prompt, forWebsite,
    reply: (userUrdu(text) ? NO_IMAGE_GEN_MESSAGE_UR : NO_IMAGE_GEN_MESSAGE) + (problems.length ? ` (${problems.join("; ")}.)` : ""),
  };
}
