import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { voiceInterfaceHtml, handleVoiceUtterance, createVoiceSession, solveMath, parseVoiceIntent } from "../src/agent/voice-interface.js";

describe("voice transcript dispatch (3.20.45)", () => {
  it("step log shows heard/understood/doing/reply and timeouts unstick busy", () => {
    const html = voiceInterfaceHtml("3.20.45");
    expect(html).toContain('id="stepLog"');
    expect(html).toContain('step("Heard: "');
    expect(html).toContain('step("Transcript: "');
    expect(html).toContain('step("Doing: "');
    expect(html).toContain('step("Reply: "');
    expect(html).toContain("fetchTimeout");
    expect(html).toContain("Previous job took too long");
    expect(html).toContain("Test is off now");
    expect(html).toContain("Not dispatched: no wake word");
  });
  it("simulated Whisper transcript dispatches to executor plan", () => {
    const turn = handleVoiceUtterance(createVoiceSession(), "open browser");
    expect(turn.readyToRun).toBe(true);
    expect(turn.plan?.kind).toBeTruthy();
  });
  it("desktop server times out agent/action/speak/transcribe", () => {
    const server = readFileSync(new URL("../desktop/server.cjs", import.meta.url), "utf8");
    expect(server).toContain("withTimeout(options.runAgent");
    expect(server).toContain("withTimeout(onApproved");
    expect(server).toContain("withTimeout(options.speak");
    expect(server).toContain("withTimeout(options.engine.transcribe");
  });
});

describe("question/math routing", () => {
  it("2+2 answered locally", () => {
    expect(solveMath("what is 2+2")).toContain("= 4");
    expect(parseVoiceIntent("what is 2+2").summary).toContain("= 4");
    expect(parseVoiceIntent("hello kelik").summary).toContain("Hello");
  });
});

describe("open X in YouTube", () => {
  it("routes to play-song, not app launcher", () => {
    const plan = parseVoiceIntent("open geo news in youtube");
    expect(plan.kind).toBe("play-song");
    expect(plan.target?.toLowerCase()).toContain("geo news");
    expect(parseVoiceIntent("play pasoori on spotify").kind).toBe("play-song");
  });
});

describe("learned + web services", () => {
  it("tiktok opens website, learned answered locally", () => {
    expect(parseVoiceIntent("open tiktok").kind).toBe("open-website");
    expect(parseVoiceIntent("open tiktok").target).toContain("tiktok.com");
    expect(parseVoiceIntent("what you have learned").summary).toBe("__LEARNED__");
  });
});

describe("named button click", () => {
  it("click login button routes to mouse named target", () => {
    expect(parseVoiceIntent("click the login button").kind).toBe("mouse");
  });
});
