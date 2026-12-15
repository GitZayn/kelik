// Zain 2026-12-15: chat screenshot showed "Understood: unknown"
// for a conversation turn Kelik had actually understood.
// Conversation and knowledge questions get their own kinds.
import { describe, expect, it } from "vitest";
import { parseVoiceIntent, isEverydayCommand, voiceInterfaceHtml } from "../src/agent/voice-interface.js";

describe("conversation / question / hotel routing", () => {
  it("conversation is conversation, never unknown", () => {
    for (const t of [
      "yar aj boht thak gaya hun bas baat karni thi",
      "phir kya hua",
      "mujhe bore ho raha hai kuch batao",
      "i feel sad today just talk to me",
    ]) expect(parseVoiceIntent(t).kind, t).toBe("conversation");
    expect(isEverydayCommand("yar aj thak gaya hun")).toBe(false);
  });
  it("knowledge questions are question (internet answer), not unknown/song", () => {
    for (const t of [
      "what is the capital of france",
      "pakistan ka pehla wazir e azam kaun tha",
      "who won the cricket match yesterday",
    ]) expect(parseVoiceIntent(t).kind, t).toBe("question");
  });
  it("hotel/place search query is clean, city kept, no stray near me", () => {
    expect(parseVoiceIntent("find best hotel").target).toBe("best hotel near me");
    expect(parseVoiceIntent("hotel dhundo karachi mein").target).toBe("hotel in karachi");
    expect(parseVoiceIntent("best hotel in lahore").target).toBe("best hotel in lahore");
    expect(parseVoiceIntent("find best flight to dubai").target).toBe("best flight to dubai");
    expect(parseVoiceIntent("find best hotel").kind).toBe("search-web");
  });
  it("songs and apps unchanged; UI label is friendly", () => {
    expect(parseVoiceIntent("play pasoori").kind).toBe("play-song");
    expect(parseVoiceIntent("open chrome").kind).toBe("open-app");
    // No internal kind label in the UI at all (natural reply
    // style): never "Understood: unknown/conversation".
    expect(voiceInterfaceHtml()).not.toContain("Understood:");
  });
});
