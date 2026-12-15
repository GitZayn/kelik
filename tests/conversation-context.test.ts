import { describe, expect, it } from "vitest";
import { conversationContext, goalWithContext, isFollowUp, queryWithContext } from "../src/agent/conversation.js";

const turns = [
  { role: "user" as const, text: "Geo News YouTube par kholo", at: 1 },
  { role: "kelik" as const, text: "Khol diya hai, aur kuch karun?", at: 2 },
];

describe("conversation context", () => {
  it("detects Roman Urdu and English follow-ups", () => {
    expect(isFollowUp("usko band kar do")).toBe(true);
    expect(isFollowUp("phir kya hua")).toBe(true);
    expect(isFollowUp("and the other one")).toBe(true);
    expect(isFollowUp("open Paint and draw a house")).toBe(false);
  });
  it("goal carries earlier turns so Kelik does not reset", () => {
    const goal = goalWithContext("usko band kar do", turns);
    expect(goal).toContain("Geo News");
    expect(goal).toContain("do not start over");
  });
  it("follow-up search query keeps the topic", () => {
    expect(queryWithContext("aur uski khabar", turns)).toContain("Geo News");
    expect(conversationContext(turns)).toContain("User: Geo News");
  });
});
