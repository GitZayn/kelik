import { describe, it, expect } from "vitest";
import { parseVoiceIntent, planFromMini, isExplicitActionCommand } from "../src/agent/voice-interface.js";
import { parseWorkCommand } from "../src/agent/work-memory.js";
import { transferReply } from "../src/agent/transfer-learning.js";

// Zain PC 3.20.71: action commands were saved as notes / answered
// with a physics-pipe analogy / routed to robot turn.
describe("action intent priority over memory/analogy/robot", () => {
  it("Vercel kholo multi-step executes, never a project note", () => {
    const prompts = [
      "Vercel kholo aur kelik project kholo",
      "vercel kholo, kelik project kholo, agla step deployments dekho",
      "Vercel kholo aur kelik project dhundo aur kholo",
    ];
    for (const p of prompts) {
      expect(parseWorkCommand(p), p).toBeNull();
      const plan = parseVoiceIntent(p);
      expect(plan.kind, p).not.toBe("greeting");
      expect(plan.summary, p).not.toMatch(/Note kar liya|save hai|desktop app mein hota/);
    }
  });

  it("English open/find prompt executes in browser, no pipe analogy", () => {
    const p = "Open Vercel, find the kelik project and open it, then check the deployments";
    expect(isExplicitActionCommand(p)).toBe(true);
    expect(transferReply(p)).toBeNull();
    const plan = parseVoiceIntent(p);
    expect(["mouse", "open-website"]).toContain(plan.kind);
    expect(plan.summary).not.toMatch(/pipe|bottleneck/i);
  });

  it("stuck/slow words plus an open command still execute", () => {
    const p = "The deployment is stuck and slow, what should I do? Open Vercel and check the kelik project";
    expect(transferReply(p)).toBeNull();
    const plan = parseVoiceIntent(p);
    expect(plan.summary).not.toMatch(/narrow pipe|thinnest pipe/i);
    expect(plan.kind).not.toBe("greeting");
  });

  it("robot turn only when robot explicit", () => {
    expect(planFromMini("open vercel and turn on the deployment", "robot_turn", {})).toBeNull();
    expect(planFromMini("robot turn karo", "robot_turn", {})?.summary).toMatch(/robot/i);
    const plan = parseVoiceIntent("Open YouTube and turn on captions");
    expect(plan.summary).not.toMatch(/Robot Simulator/);
  });

  it("real note/analogy/robot asks still work", () => {
    expect(parseWorkCommand("project Apex par kaam kar raha hun, homepage ho gaya, agla step prices page hai")?.type).toBe("project-set");
    expect(transferReply("orders queue mein phans rahe hain, ek banda slow hai, kya karun?")).toBeTruthy();
    expect(parseVoiceIntent("remember that I like dark design").summary).toMatch(/memory/i);
  });
});
