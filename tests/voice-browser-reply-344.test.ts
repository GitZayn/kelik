import { describe, expect, it } from "vitest";
import { parseVoiceIntent, planFromMini, isEverydayCommand, voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import { testModelApi } from "../src/agent/brain.js";
// @ts-expect-error plain CJS executor
import execute from "../desktop/execute.cjs";

describe("3.20.44 browser + reply", () => {
  it("open browser is Kelik Browser, not an app", () => {
    for (const t of ["kelik open browser", "open browser", "open Kelik Browser", "browser kholo"]) {
      expect(parseVoiceIntent(t).kind, t).toBe("open-browser");
      expect(isEverydayCommand(t)).toBe(true);
    }
    expect(planFromMini("open browser", "open_app", { app: "browser" })?.kind).toBe("open-browser");
  });
  it("executor opens Kelik Browser", async () => {
    const opened: string[] = [];
    const r = await execute.executePlan(
      { kind: "open-browser", request: "open browser", target: "https://www.google.com" },
      { platform: "win32", openExternal: async (u: string) => { opened.push(u); } },
    );
    expect(r.ok).toBe(true); expect(r.message).toMatch(/Kelik Browser/); expect(opened.length).toBe(1);
  });
  it("voice page: Browser button, Test voice, desktop SAPI first, clean chat (no credits)", () => {
    const html = voiceInterfaceHtml("3.20.44");
    expect(html).toContain("Open Kelik Browser");
    expect(html).toContain("Test voice");
    expect(html).toContain("kelikDesktop");
    expect(html).not.toContain("Kelik by Zee Developers"); // credits only in Settings > About, never in chat
  });
  it("settings: Test voice, credits/licence, Whisper hint", () => {
    const html = settingsHtml("3.20.44");
    expect(html).toContain("Preview voice");
    expect(html).toContain("Kelik by Zee Developers");
    expect(html).toContain("Whisper offline");
    expect(html).not.toContain("speech recognizer built into Windows");
  });
  it("groq 404 lists account models", async () => {
    const fetchImpl = async (url: string) => url.endsWith("/models")
      ? { ok: true, status: 200, json: async () => ({ data: [{ id: "openai/gpt-oss-120b" }] }), text: async () => "" }
      : { ok: false, status: 404, json: async () => ({}), text: async () => "not found" };
    const r = await testModelApi(
      { model: { provider: "groq", name: "qwen/qwen3.6-27b", apiKey: "gsk_test1234", apiKeyReference: "", baseUrl: "" } } as never,
      { fetchImpl: fetchImpl as never },
    );
    expect(r.message).toContain("openai/gpt-oss-120b");
  });
});

describe("search in your browser", () => {
  it("strips browser phrase, asks when empty", async () => {
    const { cleanSearchQuery } = await import("../src/agent/voice-interface.js");
    expect(cleanSearchQuery("search in your browser")).toBe("");
    expect(cleanSearchQuery("search pasoori in your browser")).toBe("pasoori");
    expect(cleanSearchQuery("apne browser mein pasoori search karo")).toContain("pasoori");
    expect(parseVoiceIntent("search in your browser").summary).toMatch(/What should I search for/);
    expect(parseVoiceIntent("search pasoori in your browser").target).toBe("Pasoori");
  });
});

describe("training visible", () => {
  it("command notes + correction changes next time", async () => {
    const L = await import("../src/agent/learning.js");
    let h = L.addCommandNote([], { heard: "open browser", understood: "open-browser", result: "Done", ok: true });
    expect(h[0].understood).toBe("open-browser");
    const c = L.learnCorrection([], "open nolan", "open notepad");
    expect(L.applyLearned("open nolan", c)).toBe("open notepad");
    expect(parseVoiceIntent(L.applyLearned("open nolan", c)).kind).toBe("open-app");
    // Zain 2026-12-16: no learning details on main chat/screens,
    // Settings holds them (consent toggle + pending delete).
    const chat = voiceInterfaceHtml("3.20.54");
    expect(chat).not.toContain("learnLine");
    expect(chat).not.toContain("screenLearn");
    expect(chat).not.toContain("Learning:");
    const settings = settingsHtml("3.20.54");
    expect(settings).toContain("<h2>Learning</h2>");
    expect(settings).toContain('id="shareChats"');
    expect(settings).toContain('id="deletePendingChats"');
    // Settings lives inside the hamburger menu only.
    expect(chat).toContain('id="sidebarSettings" href="/settings"');
    expect(chat.indexOf('id="chatSidebar"')).toBeLessThan(chat.indexOf('id="sidebarSettings"'));
    expect(chat.indexOf('id="sidebarSettings"')).toBeLessThan(chat.indexOf("</aside>"));
    expect(chat.match(/href="\/settings"/g).length).toBeGreaterThanOrEqual(1); // sidebar + hamburger (Design D)
  });
});

describe("mouse glide visible", () => {
  it("test mouse script glides in many steps", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync(new URL("../desktop/execute.cjs", import.meta.url), "utf8");
    expect(src).toContain("$steps = 45");
    expect(src).toContain("Move-KelikMouse");
  });
});

describe("brain routing", () => {
  it("open-ended goal calls configured Groq model", async () => {
    const { runKelikAgent } = await import("../src/agent/brain.js");
    let calls = 0;
    const fetchImpl = async () => { calls++; return { ok: true, status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({ say: "Done", tool: "done", text: "All done" }) } }] }),
      text: async () => "" }; };
    const settings = { model: { provider: "groq", name: "openai/gpt-oss-120b", apiKey: "gsk_test1234", apiKeyReference: "", baseUrl: "" } } as never;
    const host = { screenshot: async () => null, act: async () => ({ ok: true, message: "ok" }) } as never;
    const r = await runKelikAgent("write a poem about rain and save it", settings, host, { fetchImpl: fetchImpl as never });
    expect(calls).toBeGreaterThan(0); expect(r.brain).toContain("groq"); expect(r.message).toContain("All done");
  });
});

describe("typed input", () => {
  it("typed = text reply only, spoken = spoken reply", () => {
    const html = voiceInterfaceHtml("3.20.44");
    expect(html).toContain("ask(text,true)"); // typed submit passes typed=true
    expect(html).toContain("typed?Promise.resolve():speak(data.reply)");
    expect(html).toContain('busy=false;setState(continuous?"Listening":"Ready")'); // state resets, never stuck on Thinking / working
  });
});
