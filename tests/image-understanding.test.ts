import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  parseAttachedImage, describeImage, brainCanSee, visionConfig, buildVisionRequest, NO_VISION_MESSAGE,
} from "../src/agent/image-understanding.js";
import { normalizeSettings } from "../src/agent/settings.js";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { ChatHistoryStore } from "../src/agent/chat-history.js";
// @ts-expect-error plain JS worker
import { handle } from "../cloud/accounts/src/index.js";
// @ts-ignore CJS desktop server
import serverMod from "../desktop/server.cjs";

// 1x1 transparent PNG.
const PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const img = () => parseAttachedImage({ dataUrl: `data:image/png;base64,${PNG_B64}`, name: "test.png" });
const settings = (model: Record<string, string>) => normalizeSettings({ model });
const jsonRes = (status: number, data: unknown) => ({
  ok: status < 300, status,
  json: async () => data, text: async () => JSON.stringify(data),
});

describe("image understanding", () => {
  it("validates by magic bytes, size and type", () => {
    expect(img().mimeType).toBe("image/png");
    expect(() => parseAttachedImage({ base64: Buffer.from("not an image").toString("base64") }))
      .toThrow(/not a PNG/);
    expect(() => parseAttachedImage({})).toThrow(/No image/);
    // Label lies, bytes win.
    expect(parseAttachedImage({ dataUrl: `data:image/jpeg;base64,${PNG_B64}` }).mimeType).toBe("image/png");
  });

  it("brain vision: Gemini request carries image + OCR prompt", async () => {
    let seen: any = null;
    const fetchImpl = async (url: string, init: any) => {
      seen = { url, body: JSON.parse(init.body) };
      return jsonRes(200, { candidates: [{ content: { parts: [{ text: "A sign. Text in the image: KELIK" }] } }] });
    };
    const r = await describeImage(
      settings({ provider: "gemini", name: "gemini-2.5-flash", apiKey: "test-key-123" }),
      img(), "es mein kya likha hai?", { fetchImpl: fetchImpl as any });
    expect(r.ok).toBe(true);
    expect(r.route).toBe("brain");
    expect(r.answer).toContain("KELIK");
    expect(seen.url).toContain("generativelanguage.googleapis.com");
    const parts = seen.body.contents[0].parts;
    expect(parts[0].text).toContain("transcribe ALL visible text");
    expect(parts[1].inlineData.mimeType).toBe("image/png");
  });

  it("text-only Groq brain routes image to Groq vision model, same key (Zain PC bug)", async () => {
    expect(brainCanSee({ provider: "groq", name: "openai/gpt-oss-120b", apiKey: "k", baseUrl: "x" })).toBe(false);
    expect(visionConfig({ provider: "groq", name: "openai/gpt-oss-120b", apiKey: "k", baseUrl: "x" }).name)
      .toBe("meta-llama/llama-4-scout-17b-16e-instruct");
    let seen: any = null;
    const fetchImpl = async (url: string, init: any) => {
      seen = { url, headers: init.headers, body: JSON.parse(init.body) };
      return jsonRes(200, { choices: [{ message: { content: "A game screen. Text in the image: KELIK" } }] });
    };
    const r = await describeImage(
      settings({ provider: "groq", name: "openai/gpt-oss-120b", apiKey: "test-key-123" }),
      img(), "what is written in this image", { fetchImpl: fetchImpl as any });
    expect(r.ok).toBe(true);
    expect(r.route).toBe("brain");
    expect(r.answer).toContain("KELIK");
    expect(seen.url).toContain("api.groq.com");
    expect(seen.body.model).toBe("meta-llama/llama-4-scout-17b-16e-instruct");
    expect(seen.body.messages[0].content[1].image_url.url).toMatch(/^data:image\/png;base64,/);
    expect(r.model).toBe("Kelik"); // no internal model/provider leak
  });

  it("vision route failure falls back to Kelik Accounts, logged in or anonymous", async () => {
    const urls: string[] = [];
    const fetchImpl = async (url: string, init: any) => {
      urls.push(url);
      if (url.includes("api.groq.com")) return jsonRes(500, {});
      return jsonRes(200, { ok: true, answer: "Tasveer mein ek dukaan hai.", model: "Kelik" });
    };
    const r = await describeImage(
      settings({ provider: "groq", name: "openai/gpt-oss-120b", apiKey: "test-key-123" }),
      img(), "ye kya hai?",
      { fetchImpl: fetchImpl as any, env: { KELIK_ACCOUNTS_URL: "https://accounts.test" } });
    expect(r.ok).toBe(true);
    expect(r.route).toBe("cloudflare");
    expect(urls[1]).toBe("https://accounts.test/vision/describe");
  });

  it("OpenAI-compatible vision request shape", () => {
    const req = buildVisionRequest(
      { provider: "openrouter", name: "google/gemini-2.5-flash", apiKey: "k", baseUrl: "https://openrouter.ai/api/v1" },
      img(), "read it");
    const body = req.body as any;
    expect(body.messages[0].content[1].image_url.url).toMatch(/^data:image\/png;base64,/);
  });

  it("chat UI has attach button, preview, remove, paste/drop; history keeps preview on PC", () => {
    const html = voiceInterfaceHtml("test");
    expect(html).toContain('id="attachBtn"');
    expect(html).toContain('aria-label="Attach image or file"');
    expect(html).toContain('id="attachPreview"');
    expect(html).toContain('id="attachRemove"');
    expect(html).toContain("Remove attachment");
    expect(html).toContain('accept="image/png,image/jpeg,image/webp,image/gif');
    expect(html).toContain('"paste"');
    expect(html).toContain('"drop"');
    expect(html).toContain("/api/image");
    // The inline page script must actually parse (template
    // literal eats \/ escapes — regression guard).
    const script = html.split("<script>")[1].split("</script>")[0];
    expect(() => new Function(script)).not.toThrow();
    const file = join(mkdtempSync(join(tmpdir(), "kelik-img-")), "kelik-chats.json");
    const s = new ChatHistoryStore(file);
    const c = s.append(null, "ye kya hai?", "Dukaan hai.", Date.now(),
      { name: "a.jpg", mimeType: "image/jpeg", dataUrl: `data:image/jpeg;base64,${PNG_B64}` });
    expect(new ChatHistoryStore(file).get(c.id)?.turns[0].image?.name).toBe("a.jpg");
    // Oversized preview is dropped, turn still saved.
    const c2 = s.append(null, "big", "ok", Date.now(),
      { name: "b.jpg", mimeType: "image/jpeg", dataUrl: "data:image/jpeg;base64," + "A".repeat(500_000) });
    expect(s.get(c2.id)?.turns[0].image).toBeUndefined();
  });

  it("attached image preview is large (320px), filename small, click enlarges", () => {
    const html = voiceInterfaceHtml("test");
    // Pre-send chip: was a 52x52 thumbnail with a 14px filename.
    expect(html).not.toContain("#attachPreview img{width:52px;height:52px");
    expect(html).toContain(
      "#attachPreview img{width:auto;height:auto;max-width:min(320px,100%);max-height:min(320px,50vh);object-fit:contain");
    expect(html).toContain("#attachPreview .fname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px");
    expect(html).toContain('class="attachMeta"');
    // Sent bubble: was capped at 180x135 and cropped with cover.
    expect(html).not.toContain("max-width:180px;max-height:135px");
    expect(html).toContain(
      ".bubble img.attached{display:block;max-width:min(320px,100%);max-height:320px;object-fit:contain");
    expect(html).toContain(".bubble .attachedName{display:block;font-size:12px");
    // Click-to-enlarge lightbox for chip + bubble images.
    expect(html).toContain('id="imageLightbox"');
    expect(html).toContain('id="imageLightboxClose"');
    expect(html).toContain("function openImageLightbox(src)");
    expect(html).toContain('im.title="Click to enlarge"');
    expect(html).toContain('title="Click to enlarge"');
    // Bubble shows the full image + small filename; the vision
    // request still carries the full dataUrl (not the preview).
    expect(html).toContain("hideImage?null:(att.dataUrl||att.previewDataUrl),false,null,hideImage?null:(att.name||null)");
    expect(html).toContain("image:{name:att.name,mimeType:att.mimeType,dataUrl:att.dataUrl,previewDataUrl:att.previewDataUrl");
    // History replay: "[Image: image.png]" becomes the small
    // filename caption, not big bubble text.
    expect(html).toContain("/^\\[Image: ([^\\]]+)\\]$/");
    const script = html.split("<script>")[1].split("</script>")[0];
    expect(() => new Function(script)).not.toThrow();
  });

  it("desktop server /api/image records chat with preview", async () => {
    const chats = new ChatHistoryStore(join(mkdtempSync(join(tmpdir(), "kelik-img-")), "kelik-chats.json"));
    const voice = {
      voiceInterfaceHtml: () => voiceInterfaceHtml("test"),
      createVoiceSession: () => ({}),
      handleVoiceUtterance: () => ({}),
      answerVoicePermission: () => ({}),
      pendingPermissionCard: () => null,
    };
    let seenImage: any = null, seenQuestion = "";
    const server = serverMod.createKelikDesktopServer(voice, "test", null, {
      chats,
      describeImage: async (image: any, q: string) => {
        seenImage = image; seenQuestion = q;
        return { ok: true, answer: `Parh liya: ${q}`, route: "brain", model: "gemini test" };
      },
    });
    const url: string = await serverMod.listenLocal(server);
    try {
      const r = await (await fetch(url + "api/image", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text: "es mein kya likha hai?",
          image: { name: "sign.png", mimeType: "image/png", dataUrl: `data:image/png;base64,${PNG_B64}`, previewDataUrl: `data:image/png;base64,${PNG_B64}` },
        }),
      })).json();
      expect(r.ok).toBe(true);
      expect(r.reply).toContain("Parh liya");
      // Vision route receives the full image + question, while
      // only the small preview is kept in chat history.
      expect(seenQuestion).toBe("es mein kya likha hai?");
      expect(seenImage.name).toBe("sign.png");
      expect(seenImage.dataUrl).toBe(`data:image/png;base64,${PNG_B64}`);
      expect(chats.get(r.chatId)?.turns[0].image?.name).toBe("sign.png");
    } finally { server.close(); }
  });

  it("Cloudflare worker /vision/describe: anonymous free-tier capped, AI binding reads, image not stored", async () => {
    const users: any[] = [], sessions: any[] = [];
    const DB = {
      prepare(sql: string) {
        let args: any[] = [];
        return {
          bind(...a: any[]) { args = a; return this; },
          async first() {
            if (sql.includes("FROM users WHERE email")) return users.find((u) => u.email === args[0]) ?? null;
            if (sql.includes("FROM sessions")) {
              const s = sessions.find((x) => x.token_hash === args[0]);
              if (!s) return null;
              const u = users.find((x) => x.id === s.user_id);
              return { id: u.id, email: u.email, display_name: u.display_name };
            }
            return null;
          },
          async run() {
            if (sql.startsWith("INSERT INTO users")) users.push({ id: args[0], email: args[1], display_name: args[2], password_hash: args[3], password_salt: args[4] });
            if (sql.startsWith("INSERT INTO sessions")) sessions.push({ token_hash: args[0], user_id: args[1], expires_at: args[2] });
            return { success: true };
          },
        };
      },
    };
    let aiSeen: any = null;
    const AI = { run: async (model: string, input: any) => { aiSeen = { model, input }; return { response: "A shop sign. Text in the image: KELIK" }; } };
    const env = { DB, AI };
    const req = (path: string, body?: unknown, token?: string) => new Request("https://accounts.test" + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body ?? {}),
    });
    const anon = await handle(req("/vision/describe", { imageBase64: PNG_B64, mimeType: "image/png" }), env);
    expect(anon.status).toBe(200);
    expect((await anon.json()).answer).toContain("KELIK");
    const up = await handle(req("/signup", { email: "a@example.com", password: "correct horse battery" }), env);
    const { token } = await up.json();
    const r = await handle(req("/vision/describe",
      { imageBase64: PNG_B64, mimeType: "image/png", question: "kya likha hai?" }, token), env);
    expect(r.status).toBe(200);
    const data = await r.json();
    expect(data.answer).toContain("KELIK");
    expect(aiSeen.model).toBe("@cf/google/gemma-4-26b-a4b-it"); // FREE_VISION_MODELS[0] since 2026-12-17; llama-3.2 is fallback
    expect(aiSeen.input.messages[0].content[1].image_url.url).toMatch(/^data:image\/png;base64,/);
    expect(users).toHaveLength(1); // nothing about the image stored
    const noAi = await handle(req("/vision/describe", { imageBase64: PNG_B64, mimeType: "image/png" }, token), { DB });
    expect(noAi.status).toBe(502);
  });
});
