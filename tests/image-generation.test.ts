import { describe, it, expect } from "vitest";
import { mkdtempSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  parseImageRequest, generateImageFromChat, brainCanDraw,
  buildImageRequest, extractGeneratedImage, NO_IMAGE_GEN_MESSAGE, enhanceRealisticPrompt,
} from "../src/agent/image-generation.js";
import { normalizeSettings } from "../src/agent/settings.js";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { ChatHistoryStore } from "../src/agent/chat-history.js";
// @ts-expect-error plain JS worker
import { handle } from "../cloud/accounts/src/index.js";
// @ts-ignore CJS desktop server
import serverMod from "../desktop/server.cjs";

const PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const settings = (model: Record<string, string>) => normalizeSettings({ model });
const jsonRes = (status: number, data: unknown) => ({
  ok: status < 300, status,
  json: async () => data, text: async () => JSON.stringify(data),
});

describe("image generation", () => {
  it("parses English + Roman Urdu requests, ignores website/chat", () => {
    expect(parseImageRequest("make an image of a red sports car")?.prompt).toContain("red sports car");
    expect(parseImageRequest("Kelik, ek tasveer banao paharon par sunset ki")?.prompt).toContain("sunset");
    expect(parseImageRequest("meri website ke liye hero image banao bakery ki"))
      .toEqual(expect.objectContaining({ forWebsite: true }));
    expect(parseImageRequest("make a website for my bakery")).toBeNull();
    expect(parseImageRequest("yar aj thak gaya hun")).toBeNull();
    expect(parseImageRequest("open chrome")).toBeNull();
  });

  it("user API key route: OpenAI images request, image saved on PC", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-gen-"));
    let seen: any = null;
    const fetchImpl = async (url: string, init: any) => {
      seen = { url, body: JSON.parse(init.body) };
      return jsonRes(200, { data: [{ b64_json: PNG_B64 }] });
    };
    const r = await generateImageFromChat(
      settings({ provider: "openai", name: "gpt-4o-mini", apiKey: "test-key-123" }),
      "make an image of a red car",
      { fetchImpl: fetchImpl as any, saveDir: dir });
    expect(r?.ok).toBe(true);
    expect(r?.route).toBe("api-key");
    expect(seen.url).toContain("/images/generations");
    expect(seen.body.model).toBe("gpt-image-1");
    expect(r?.savedPath && existsSync(r.savedPath)).toBe(true);
    expect(readFileSync(r!.savedPath!).subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(r?.reply).toBe("Here's your image.");
    expect(r?.reply).not.toContain(dir); // no file address in reply (Zain)
    expect(seen.body.quality).toBe("high");
    expect(seen.body.prompt).toContain("photorealistic");
  });

  it("Gemini key uses image model; Groq cannot draw, Cloudflare answers when logged in", async () => {
    expect(brainCanDraw({ provider: "groq", name: "openai/gpt-oss-120b", apiKey: "k", baseUrl: "x" })).toBe(false);
    const req = buildImageRequest(
      { provider: "gemini", name: "gemini-2.5-flash", apiKey: "k", baseUrl: "" }, "a cat");
    expect(req.model).toBe("gemini-2.5-flash-image");
    let seen: any = null;
    const fetchImpl = async (url: string, init: any) => {
      seen = { url, headers: init.headers, body: JSON.parse(init.body) };
      return jsonRes(200, { ok: true, imageBase64: PNG_B64, mimeType: "image/png", model: "Cloudflare Workers AI (FLUX.1 Schnell)" });
    };
    const r = await generateImageFromChat(
      settings({ provider: "groq", name: "openai/gpt-oss-120b", apiKey: "test-key-123" }),
      "tasveer banao ek billi ki",
      { fetchImpl: fetchImpl as any, accountToken: "tok", env: { KELIK_ACCOUNTS_URL: "https://accounts.test" } });
    expect(r?.route).toBe("cloudflare");
    expect(seen.url).toBe("https://accounts.test/image/generate");
    expect(seen.body.prompt).toContain("billi");
    expect(seen.body.prompt).toContain("photorealistic");
  });

  it("no route: honest limit, never a fake picture; non-image chat returns null", async () => {
    const r = await generateImageFromChat(settings({ provider: "", name: "" }),
      "make an image of a house",
      { fetchImpl: (async () => { throw new Error("offline"); }) as any });
    expect(r?.ok).toBe(false);
    expect(r?.route).toBe("none");
    expect(r?.base64).toBeUndefined();
    expect(r?.reply).toContain("small offline model doesn't create images");
    expect(NO_IMAGE_GEN_MESSAGE).toContain("log in");
    expect(await generateImageFromChat(settings({}), "hello kelik")).toBeNull();
  });

  it("extracts provider shapes and rejects non-image bytes", () => {
    expect(extractGeneratedImage("gemini",
      { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG_B64 } }] } }] })?.mimeType)
      .toBe("image/png");
    expect(extractGeneratedImage("openrouter",
      { choices: [{ message: { images: [{ image_url: { url: `data:image/png;base64,${PNG_B64}` } }] } }] })?.mimeType)
      .toBe("image/png");
    expect(extractGeneratedImage("openai",
      { data: [{ b64_json: Buffer.from("not an image").toString("base64") }] })).toBeNull();
  });

  it("worker /image/generate: anonymous small cap, FLUX answers, prompt used once", async () => {
    let usage = 0;
    const db = {
      prepare: (sql: string) => ({
        run: async () => ({}),
        bind: (...args: unknown[]) => ({
          first: async () => sql.includes("ai_usage") ? { count: usage }
            : (String(args[0]).length === 64
              ? { id: "u1", email: "a@b.co", display_name: "A" } : null),
          run: async () => { if (sql.includes("INSERT INTO ai_usage")) usage++; return {}; },
        }),
      }),
    };
    const env = {
      DB: db,
      AI: { run: async (model: string, input: any) => {
        // Limit-saving default: light Schnell, not FLUX.2.
        expect(model).toBe("@cf/black-forest-labs/flux-1-schnell");
        expect(input.steps).toBe(4);
        expect(input.prompt).toContain("billi");
        return { image: PNG_B64 };
      } },
    };
    // Anonymous painting allowance: works before login, small cap.
    const noAuth = await handle(new Request("https://x/image/generate", {
      method: "POST", body: JSON.stringify({ prompt: "billi" }),
    }), env);
    expect(noAuth.status).toBe(200);
    const ok = await handle(new Request("https://x/image/generate", {
      method: "POST",
      headers: { authorization: `Bearer ${"a".repeat(64)}` },
      body: JSON.stringify({ prompt: "ek billi" }),
    }), env);
    expect(ok.status).toBe(200);
    const data = await ok.json();
    expect(data.imageBase64).toBe(PNG_B64);
    expect(data.model).toBe("Kelik"); // clean user-facing name, internal model not exposed
    // Per-user daily cap: 5 standard images, then 429.
    usage = 5;
    const capped = await handle(new Request("https://x/image/generate", {
      method: "POST", headers: { authorization: `Bearer ${"a".repeat(64)}` },
      body: JSON.stringify({ prompt: "ek billi" }),
    }), env);
    expect(capped.status).toBe(429);
  });

  it("desktop chat: image request shows picture in bubble + history on PC", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-gen-chat-"));
    const chats = new ChatHistoryStore(join(dir, "chats.json"));
    const voice = {
      voiceInterfaceHtml: () => voiceInterfaceHtml("test"),
      createVoiceSession: () => ({}),
      handleVoiceUtterance: () => ({ session: {}, reply: "normal", readyToRun: false, plan: { kind: "conversation" } }),
    };
    const server = serverMod.createKelikDesktopServer(voice, "test", async () => ({ ok: true }), {
      chats,
      generateImage: async (text: string) => text.includes("tasveer")
        ? { ok: true, reply: "Tasveer bana di hai.", route: "cloudflare", model: "FLUX", base64: PNG_B64, mimeType: "image/png", savedPath: join(dir, "x.png") }
        : null,
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const port = server.address().port;
      const res = await fetch(`http://127.0.0.1:${port}/api/voice`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "tasveer banao ek billi ki" }),
      });
      const data: any = await res.json();
      expect(data.plan.kind).toBe("image-generate");
      expect(data.imageDataUrl).toMatch(/^data:image\/png;base64,/);
      const chat = chats.get(data.chatId);
      expect(chat?.turns[1].image?.dataUrl).toMatch(/^data:image\/png;base64,/);
      const html = voiceInterfaceHtml("test");
      expect(html).toContain("imageDataUrl");
      expect(html).not.toContain("Understood:");
    } finally {
      server.close();
    }
  });
});

describe("realistic prompt", () => {
  it("photo prompts get photorealistic detail; logos/drawings untouched", () => {
    expect(enhanceRealisticPrompt("a red car")).toContain("photorealistic");
    expect(enhanceRealisticPrompt("a bakery logo")).toBe("a bakery logo");
    expect(enhanceRealisticPrompt("anime girl")).toBe("anime girl");
  });
});
