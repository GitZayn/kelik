import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  normalizeSlang, understandMessage, understoodReply, threadEntities,
} from "../src/agent/conversation-understanding.js";
import { conversationReply, goalWithContext, isConversationTalk } from "../src/agent/conversation.js";

const turn = (role: "user" | "kelik", text: string) => ({ role, text, at: 0 } as never);

describe("conversational understanding like a person (Zain 2026-12-18)", () => {
  it("an example is an example, never a literal task", () => {
    const u = understandMessage("Capcut Ka nam mane tmhen samjhnay k Leay Diya");
    expect(u.act).toBe("example");
    expect(u.guidance).toMatch(/do not literalise/i);
    expect(isConversationTalk("Suppose kaho k mere pc main capcut hai open Kar k project banao")).toBe(true);
    expect(understoodReply("Capcut ka naam samjhane ke liye diya tha")).toMatch(/just an example/);
  });

  it("teasing gets a laugh back, not an action or lecture", () => {
    expect(understandMessage("Belt treatment pichwary par").act).toBe("teasing");
    expect(understandMessage("To late kyun howa saza milegi").act).toBe("teasing");
    expect(understoodReply("Belt treatment pichwary par")).toMatch(/punishment accepted/);
    expect(isConversationTalk("Belt treatment pichwary par")).toBe(true);
  });

  it("venting with broken heart gets empathy and owning the gap", () => {
    const u = understandMessage("Jese tum aise meri normal baton sy samjhty ho main Chahta Hun Kelik Bhi samjhy pr 💔");
    expect(u.mood).toBe("sad");
    expect(understoodReply("Kuch nhi Kar pata to har man leta hai")).toMatch(/that gap is mine/);
    expect(conversationReply("Kuch nhi kar pata har man leta hai")).toMatch(/that gap is mine/);
  });

  it("terse follow-ups expand from the thread topic", () => {
    const turns = [turn("user", "Koi aisa dosra tool hai search ke liye?"), turn("kelik", "Tavily, Brave, Serper hain.")];
    const u = understandMessage("Or?", turns);
    expect(u.act).toBe("follow-up");
    expect(u.resolvedText).toMatch(/Aur konsay options/);
    const turns2 = [turn("user", "Sab search tool add kardo compare kar ke decision ly")];
    expect(understandMessage("Kese compare karega ye batao ab", turns2).act).toBe("question");
    expect(understandMessage("Kitny tool add Karo gy?", turns2).act).toBe("question");
  });

  it("pronouns resolve to the last thread thing; ambiguity asks one question", () => {
    const turns = [turn("user", "YouTube par Pasoori chalao")];
    expect(threadEntities(turns)).toContain("youtube");
    const u = understandMessage("usko band karo", turns);
    expect(u.referent).toBe("youtube");
    expect(u.clarify).toBeNull();
    const both = [turn("user", "Chrome mein YouTube kholo")];
    const amb = understandMessage("usko band karo", both);
    expect(amb.clarify).toMatch(/one or the .* one\?/);
    expect(amb.confidence).toBeLessThan(0.6);
    const none = understandMessage("usko band karo", []);
    expect(none.clarify).toMatch(/Which one do you mean/);
  });

  it("correction and approval read correctly", () => {
    expect(understandMessage("Nahi mera matlab ye tha ke update khud ho").act).toBe("correction");
    expect(understoodReply("Nahi mera matlab ye tha")).toMatch(/my mistake/);
    expect(understandMessage("Ok").act).toBe("approval");
    expect(understandMessage("karo lets try").act).toBe("approval");
  });

  it("Roman Urdu slang normalises; reply language English", () => {
    expect(normalizeSlang("sb fix karo tmhen chayea")).toContain("sab");
    expect(normalizeSlang("sb fix karo tmhen chayea")).toContain("chahiye");
    const u = understandMessage("Ab tmhara kaam hai tum eska har hafty new version lao gy");
    expect(u.language).toBe("en"); // English-only replies; Roman Urdu input still understood
    expect(u.normalized).toContain("iska");
  });

  it("real commands stay commands; brain goal carries the reading", () => {
    expect(understandMessage("Screenshot lo").act).not.toBe("teasing");
    expect(isConversationTalk("youtube band kardo")).toBe(false);
    const goal = goalWithContext("Or?", [turn("user", "Search tool konsay hain?")]);
    expect(goal).toMatch(/What the user means/);
    expect(goal).toMatch(/follow-up/i);
  });

  it("server injects understanding guidance with thread turns", () => {
    const server = readFileSync("desktop/server.cjs", "utf8");
    expect(server).toContain("conversationUnderstandingGuidance(text, chatTurns)");
    const voice = readFileSync("src/agent/voice-interface.ts", "utf8");
    expect(voice).toContain("conversation-understanding");
  });
});
