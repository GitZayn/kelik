import { describe, expect, it } from "vitest";
import { parseVoiceIntent, conversationReply } from "../src/agent/voice-interface.js";
import { cleanWebQuery, isKnowledgeQuestion } from "../src/agent/web-answer.js";

describe("conversation replies (natural, own reply per feeling)", () => {
  it("thanks/bye/joke/happy are conversation, not unknown/greeting", () => {
    for (const t of ["shukriya yar", "acha chalta hun bye", "koi joke sunao", "main bohat khush hun aaj", "main thak gaya hun yar", "aj dil udaas hai"]) {
      expect(parseVoiceIntent(t).kind, t).toBe("conversation");
    }
    expect(parseVoiceIntent("koi joke sunao").summary.length).toBeGreaterThan(30);
    expect(conversationReply("shukriya yar")).toContain("Anytime");
    expect(conversationReply("tumhara din kaisa tha")).toContain("How has your day been?");
  });
});

describe("internet search routing: answer with source vs open browser", () => {
  it("knowledge questions route to question (web answer + source)", () => {
    for (const t of ["pakistan ka capital kya hai", "dollar kitne ka hai aaj", "lahore mein weather kaisa hai",
      "latest news batao", "how do i make biryani", "biryani kaise banate hain", "aaj ka mausam",
      "gold price today pakistan", "tumhe pata hai dollar ka rate", "who is the prime minister of pakistan"]) {
      expect(parseVoiceIntent(t).kind, t).toBe("question");
    }
  });
  it("explicit search still opens browser; commands stay commands", () => {
    expect(parseVoiceIntent("search karo cricket score").kind).toBe("search-web");
    expect(parseVoiceIntent("find best hotel").kind).toBe("search-web");
    expect(parseVoiceIntent("open chrome").kind).toBe("open-app");
    expect(parseVoiceIntent("play pasoori").kind).toBe("play-song");
    expect(parseVoiceIntent("how do i use kelik").kind).toBe("help");
  });
  it("Roman Urdu query becomes search-friendly", () => {
    expect(cleanWebQuery("pakistan ka capital kya hai")).toBe("pakistan capital");
    expect(cleanWebQuery("sona kitne ka hai")).toBe("gold price");
    expect(cleanWebQuery("biryani kaise banate hain")).toBe("biryani recipe");
    expect(isKnowledgeQuestion("shukriya yar")).toBe(false);
    expect(isKnowledgeQuestion("dollar kitne ka hai")).toBe(true);
  });
});
