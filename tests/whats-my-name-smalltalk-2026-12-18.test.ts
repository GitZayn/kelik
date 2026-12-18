import { describe, expect, it } from "vitest";
import { conversationReply, isConversationTalk } from "../src/agent/conversation.js";
import { durableMemoryReply } from "../src/agent/knowledge-routing.js";
import { applyDurableFacts, defaultLongMemory, recallDurableMemory } from "../src/agent/long-memory.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
import { isKnowledgeQuestion } from "../src/agent/web-answer.js";
// @ts-ignore CJS desktop skills
import skillsMod from "../desktop/skills.cjs";

// Zain PC 3.20.76 screenshot: "How song you're going" and
// "whats my name?" both got web answers and were saved as
// skills, while "how are you?" correctly stayed conversation.
describe("whats my name / how song you're going (Zain PC 3.20.76)", () => {
  it("small talk variants are conversation, never search-web/question", () => {
    for (const s of [
      "How song you're going", "how song you going", "how's it going",
      "hows it going", "how is it going", "how you doing",
      "whats up", "what's up", "how are you",
    ]) {
      expect(isConversationTalk(s), s).toBe(true);
      expect(parseVoiceIntent(s).kind, s).toBe("conversation");
      expect(isKnowledgeQuestion(s), s).toBe(false);
    }
    expect(conversationReply("How song you're going")).toContain("doing well");
    // Action still wins over the greeting.
    expect(isConversationTalk("whats up, open youtube")).toBe(false);
  });

  it("whats my name answers from memory, no web, no skill", () => {
    const told = applyDurableFacts(defaultLongMemory(), "my name is Zain", 1);
    for (const s of ["whats my name?", "what's my name", "what is my name", "do you remember my name"]) {
      expect(recallDurableMemory(told.state, s)?.reply, s).toBe("Your name is Zain.");
      expect(durableMemoryReply(told.state, s).reply, s).toBe("Your name is Zain.");
      expect(parseVoiceIntent(s).kind, s).toBe("conversation");
      expect(isKnowledgeQuestion(s), s).toBe(false);
    }
  });

  it("unknown name / consent off still answers honestly, never falls through", () => {
    expect(recallDurableMemory(defaultLongMemory(), "whats my name?")?.reply)
      .toContain("You have not told me your name yet");
    const told = applyDurableFacts(defaultLongMemory(), "my name is Zain", 1);
    const off = { ...told.state, consent: false };
    const r = recallDurableMemory(off, "whats my name?");
    expect(r?.reply).toContain("Long-term memory is off");
    expect(r?.reply).not.toContain("Zain");
    // Name said earlier in the same chat counts in conversation.
    expect(conversationReply("whats my name?", [
      { role: "user", text: "my name is Zain" } as any,
    ])).toBe("Your name is Zain.");
  });

  it("skill gate refuses small talk / personal-memory requests", () => {
    const skills = skillsMod.createSkills({ store: skillsMod.memoryStore?.() });
    for (const s of ["How song you're going", "whats my name?", "how are you"]) {
      const r = skills.saveFromVerifiedTask({
        request: s,
        plan: { kind: "search-web", request: s, target: s },
        execution: { ok: true, verified: true, message: "web answer" },
      });
      expect(r.saved, s).toBe(false);
      expect(r.reason, s).toBe("smalltalk");
    }
    expect(skills.list()).toHaveLength(0);
  });
});
