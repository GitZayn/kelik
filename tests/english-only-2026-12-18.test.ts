import { describe, it, expect } from "vitest";
import { conversationReply, isRomanUrduText, isUrduScript } from "../src/agent/conversation.js";
import { naturalReply, replyLang } from "../src/agent/reply-style.js";
import { isRomanUrdu, parseVoiceIntent } from "../src/agent/voice-interface.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import { normalizeSettings } from "../src/agent/settings.js";

describe("English only everywhere (Zain 2026-12-18)", () => {
  it("Roman Urdu and Urdu-script input still get English replies", () => {
    expect(isRomanUrduText("mera naam kya hai")).toBe(false);
    expect(isUrduScript("میرا نام کیا ہے")).toBe(false);
    expect(isRomanUrdu("youtube kholo")).toBe(false);
    expect(replyLang("youtube kholo")).toBe("en");
    expect(conversationReply("shukriya yar")).toMatch(/Anytime|Glad/);
    expect(conversationReply("شکریہ")).not.toMatch(/[؀-ۿ]/);
    expect(naturalReply("youtube kholo", true, "Opening YouTube.")).toMatch(/YouTube is open/);
    expect(parseVoiceIntent("library kholo").summary).toMatch(/Opening Library/);
  });
  it("Settings has no Urdu option and old Urdu settings normalize to English", () => {
    const html = settingsHtml("3.20.77");
    expect(html).not.toContain("Urdu");
    expect(html).not.toContain("ur-PK");
    const s = normalizeSettings({ language: "ur", voice: { language: "ur-PK" } });
    expect(s.language).toBe("en");
    expect(s.voice.language).toBe("en-GB");
  });
});
