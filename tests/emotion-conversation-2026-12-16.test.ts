import { describe, it, expect } from "vitest";
import { readMood, moodMemory, toneFor, emotionGuidance } from "../src/agent/emotion.js";
import { conversationReply, goalWithContext } from "../src/agent/conversation.js";

describe("Kelik emotions + natural conversation", () => {
  it("reads mood in Roman Urdu, English, Urdu script", () => {
    expect(readMood("yar bohat udaas hun").mood).toBe("sad");
    expect(readMood("I am so tired today").mood).toBe("tired");
    expect(readMood("zabardast! jeet gaya").mood).toBe("excited");
    expect(readMood("gussa aa raha hai, bakwas hai ye").mood).toBe("angry");
    expect(readMood("میں اداس ہوں").mood).toBe("sad");
    expect(readMood("open youtube").mood).toBe("neutral");
  });
  it("remembers mood across turns with decay", () => {
    const turns = [{ role: "user", text: "bohat pareshan hun" }, { role: "kelik", text: "tension na lo" }] as never;
    const mem = moodMemory(turns, "phir kya karun");
    expect(mem.mood).toBe("stressed"); expect(mem.turnsAgo).toBe(1);
    expect(moodMemory(turns, "ab khush hun").mood).toBe("happy");
  });
  it("tone: sad soft+slow no jokes, excited fast, angry sorry", () => {
    expect(toneFor("sad").voiceRate).toBeLessThan(1);
    expect(toneFor("sad").guidance).toMatch(/no jokes/i);
    expect(toneFor("excited").voiceRate).toBeGreaterThan(1);
    expect(toneFor("angry").guidance).toMatch(/sorry/i);
  });
  it("guidance carries mood + follow-up behaviour, never human claim", () => {
    const g = emotionGuidance(undefined, "thak gaya hun");
    expect(g).toMatch(/tired/); expect(g).toMatch(/follow-ups/); expect(g).toMatch(/never claim to be human/);
    expect(goalWithContext("usko kholo", [{ role: "user", text: "youtube kholo" }] as never)).toMatch(/Earlier in this same conversation/);
  });
  it("offline replies empathetic, varied, follow-up question", () => {
    expect(conversationReply("gussa aa raha hai bakwas")).toMatch(/sorry — my mistake/);
    expect(conversationReply("zabardast kamal")).toMatch(/Brilliant/);
    expect(conversationReply("udaas hun")).toMatch(/I'm listening/);
  });
});
