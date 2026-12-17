import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseVoiceIntent, planFromMini, voiceInterfaceHtml } from "../src/agent/voice-interface.js";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("robot wave from chat opens simulator and does action", () => {
  it("exact Zain prompt -> robot plan wave, no sidebar instruction", () => {
    const plan = parseVoiceIntent("Robot ko hath hilane ko kaho");
    expect(plan.kind).toBe("robot");
    expect(plan.target).toBe("wave");
    expect(plan.summary).toMatch(/Robot Simulator khol raha hun/);
    expect(plan.summary).not.toMatch(/sidebar/i);
  });
  it("english + bare body + mini routes", () => {
    expect(parseVoiceIntent("robot wave").target).toBe("wave");
    expect(parseVoiceIntent("hath hilao").kind).toBe("robot");
    expect(planFromMini("robot dance karo", "robot_wave", {})?.kind).toBe("robot");
    expect(parseVoiceIntent("open vercel and turn on captions").kind).not.toBe("robot");
  });
  it("chat page opens robot screen, simulator auto-runs action", () => {
    const html = voiceInterfaceHtml("3.20.71");
    expect(html).toContain('id="robotScreen"');
    expect(html).toContain('data.plan.kind==="robot"');
    expect(html).toContain('"/robot?action="');
    const robot = read("desktop/robot.html");
    expect(robot).toContain('q.get("action")');
    expect(robot).toContain("poseFor(action,p)");
    expect(read("desktop/server.cjs")).toContain('req.url.startsWith("/robot?")');
  });
});
