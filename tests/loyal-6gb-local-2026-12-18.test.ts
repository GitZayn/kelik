/**
 * Loyal 6GB local brain (batch 3.20.78): user downloads the model
 * on their own PC and runs patched llama-server; Kelik connects to
 * 127.0.0.1:8080/v1 with no key. Text-only — never sent a
 * screenshot, never claimed to see. Apache 2.0 credit in Settings
 * and docs/LOYAL-6GB.md.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildModelRequest, modelConfig, testModelApi } from "../src/agent/brain.js";
import { brainCanSee } from "../src/agent/image-understanding.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { normalizeSettings } from "../src/agent/settings.js";

const loyal = (name = "", baseUrl = "") =>
  normalizeSettings({ model: { provider: "loyal", name, apiKey: "", baseUrl } });
const shot = { base64: "aGVsbG8=", mimeType: "image/png", width: 1280, height: 720 };

describe("Loyal 6GB local provider", () => {
  it("resolves with no key to the user's own PC, alias loyal", () => {
    const cfg = modelConfig(loyal())!;
    expect(cfg.provider).toBe("loyal");
    expect(cfg.name).toBe("loyal");
    expect(cfg.baseUrl).toBe("http://127.0.0.1:8080/v1");
    expect(cfg.apiKey).toBe("");
    // Friendly spellings resolve too; custom loopback port honoured.
    expect(modelConfig(normalizeSettings({ model: { provider: "Loyal 6GB", name: "", apiKey: "" } }))?.provider).toBe("loyal");
    expect(modelConfig(loyal("", "http://127.0.0.1:9090/v1"))?.baseUrl).toBe("http://127.0.0.1:9090/v1");
    // A remote http endpoint is still refused (loopback-only http).
    expect(modelConfig(loyal("", "http://example.com/v1"))?.baseUrl).toBe("http://127.0.0.1:8080/v1");
  });

  it("request is OpenAI-compatible, presence penalty 1.5, thinking off, NO screenshot", () => {
    const req = buildModelRequest(modelConfig(loyal())!, { goal: "plan my day", history: [], screenshot: shot });
    expect(req.url).toBe("http://127.0.0.1:8080/v1/chat/completions");
    expect(req.headers.authorization).toBeUndefined();
    const body = req.body as Record<string, unknown>;
    expect(body.model).toBe("loyal");
    expect(body.presence_penalty).toBe(1.5);
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
    const text = JSON.stringify(body);
    expect(text).not.toContain("image_url");
    expect(text).not.toContain("aGVsbG8=");
    expect(text).toContain("text-only local model and cannot see the screen");
    expect(brainCanSee(modelConfig(loyal())!)).toBe(false);
  });

  it("Test API: working local model, and honest start-the-server failure", async () => {
    const okFetch = async () => ({
      ok: true, status: 200,
      json: async () => ({ choices: [{ message: { content: '{"tool":"done","text":"OK"}' } }] }),
      text: async () => "",
    });
    const ok = await testModelApi(loyal(), { fetchImpl: okFetch as never });
    expect(ok.ok).toBe(true);
    expect(ok.message).toContain("Local model is working");

    const downFetch = async () => { throw new Error("ECONNREFUSED"); };
    const down = await testModelApi(loyal(), { fetchImpl: downFetch as never });
    expect(down.ok).toBe(false);
    expect(down.message).toContain("Start Loyal 6GB on this PC first");
    expect(down.message).toContain("No internet or API key is needed");
    expect(down.message).not.toContain("Check your internet");
  });

  it("Settings + guide: English connect steps, Apache credit, honest limits", () => {
    const html = settingsHtml("3.20.78");
    expect(html).toContain('value="loyal"');
    expect(html).toContain("Loyal 6GB (local on this PC, free, no key");
    expect(html).toContain("Apache License 2.0");
    expect(html).toContain("huggingface.co/LoyalAI/loyal-6gb");
    expect(html).toContain("text-only (it cannot see your screen");
    expect(html).toContain("patched llama.cpp");
    expect(html).toContain("Press Test API");
    const guide = readFileSync(new URL("../docs/LOYAL-6GB.md", import.meta.url), "utf8");
    expect(guide).toContain("hf download LoyalAI/loyal-6gb");
    expect(guide).toContain("--alias loyal");
    expect(guide).toContain("127.0.0.1");
    expect(guide).toContain("Apache License 2.0");
    expect(guide).toContain("first checkpoint");
    expect(guide).toContain("every user who");
  });

  it("README + app heading link to the download; chat has a model selector", () => {
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
    expect(readme).toContain("## For better work, download Loyal 27B");
    expect(readme).toContain("https://huggingface.co/LoyalAI/loyal-6gb/resolve/main/loyal-6gb.gguf");
    expect(readme).toContain("docs/LOYAL-6GB.md");
    const page = voiceInterfaceHtml("3.20.78");
    // Heading click opens the model download link.
    expect(page).toContain('id="loyalHeading" href="https://huggingface.co/LoyalAI/loyal-6gb/resolve/main/loyal-6gb.gguf"');
    expect(page).toContain("<h2>For better work, download Loyal 27B</h2>");
    // Chat model selector with Loyal + existing providers, saved via settings.
    expect(page).toContain('id="chatModelSelect"');
    expect(page).toContain('<option value="loyal">Loyal 27B (local PC)</option>');
    expect(page).toContain('<option value="">Kelik Mini (built in)</option>');
    expect(page).toContain("JSON.stringify({model:{provider:v");
    expect(page).toContain("Keep its llama-server window open");
    // Desktop mirror stays identical to the source page module.
    const mirror = readFileSync(new URL("../desktop/voice-interface.js", import.meta.url), "utf8");
    const src = readFileSync(new URL("../src/agent/voice-interface.ts", import.meta.url), "utf8");
    expect(mirror).toBe(src);
  });
});
