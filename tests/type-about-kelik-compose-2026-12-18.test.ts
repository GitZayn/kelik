import { describe, expect, it } from "vitest";
import {
  aboutTopicOf, composeAboutText, isEverydayCommand,
  parseOpenAndType, parseVoiceIntent, parseWriteInApp,
} from "../src/agent/voice-interface.js";

// Zain PC 3.20.78 screenshot: "open notepad and type about
// kelik" opened Notepad and typed the literal words
// "about Kelik". "type about X" is a topic ask — compose a
// short piece about X. Colon/quoted text stays exact.
describe("type about Kelik composes, never literal (Zain PC 3.20.78)", () => {
  it("exact prompt: one open-and-type plan with composed About Kelik text", () => {
    const p = parseVoiceIntent("open notepad and type about kelik");
    expect(p.kind).toBe("open-and-type");
    expect(p.target?.startsWith("notepad|About Kelik")).toBe(true);
    const text = String(p.target).slice("notepad|".length);
    expect(text).not.toBe("about kelik");
    expect(text).toContain("AI assistant by Zee Developers");
    expect(text.split("\n").filter((l) => l.trim()).length)
      .toBeGreaterThanOrEqual(2);
    expect(isEverydayCommand("open notepad and type about kelik")).toBe(true);
  });

  it("paraphrases compose about the topic", () => {
    for (const prompt of [
      "open notepad and write about kelik",
      "write about kelik in notepad",
      "type something about kelik in notepad",
      "open notepad and type about yourself",
    ]) {
      const parsed = parseWriteInApp(prompt) ?? parseOpenAndType(prompt);
      expect(parsed?.app, prompt).toBe("notepad");
      expect(parsed?.text, prompt).toContain("About Kelik");
      expect(parsed?.text.toLowerCase(), prompt).not.toBe("about kelik");
    }
    const rain = parseOpenAndType("open notepad and type about rain");
    expect(rain?.text).toContain("Rain");
    expect(rain?.text.length).toBeGreaterThan(60);
    const poem = parseOpenAndType("open notepad and type a poem about rain");
    expect(poem?.text).toContain("Whispers of rain");
  });

  it("exact text stays exact: colon, quotes, plain words", () => {
    expect(parseOpenAndType("open notepad and type: about Kelik"))
      .toEqual({ app: "notepad", text: "about Kelik" });
    expect(parseOpenAndType('open notepad and type "about Kelik"'))
      .toEqual({ app: "notepad", text: "about Kelik" });
    expect(parseOpenAndType("open notepad and type hello"))
      .toEqual({ app: "notepad", text: "hello" });
    expect(parseWriteInApp("write hello in notepad"))
      .toEqual({ app: "notepad", text: "hello" });
    expect(aboutTopicOf("hello")).toBeNull();
    expect(composeAboutText("kelik")).toContain("About Kelik");
  });
});
