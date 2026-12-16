import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { voiceInterfaceHtml, handleVoiceUtterance, createVoiceSession, solveMath, parseVoiceIntent } from "../src/agent/voice-interface.js";
import { normalizeSettings } from "../src/agent/settings.js";
import { settingsHtml } from "../src/agent/settings-page.js";

describe("voice transcript dispatch (3.20.45)", () => {
  it("step log shows heard/transcript, no command log, timeouts unstick busy", () => {
    const html = voiceInterfaceHtml("3.20.45");
    expect(html).toContain('id="stepLog"');
    expect(html).toContain('step("Heard: "');
    expect(html).toContain('step("Transcript: "');
    // No command-log "Doing:/Understood:" lines (natural style).
    expect(html).not.toContain('step("Doing: "');
    expect(html).not.toContain("Understood:");
    // Reply lives in its bubble only — repeating it in the
    // step log was Zain's "har bat repeat" complaint.
    expect(html).not.toContain('step("Reply: "');
    expect(html).toContain("fetchTimeout");
    expect(html).toContain("That took too long and I stopped waiting");
    expect(html).toContain("Test is off now");
    expect(html).not.toContain("Not dispatched: no wake word");
    expect(html).not.toContain("wakeWord");
    expect(html).toContain("No wake word: listening only starts from the call button");
    expect(html).toContain("Listening. Tell me what to do.");
  });
  it("old wake-word settings are dropped and listening never auto-starts", () => {
    const s = normalizeSettings({ voice: { continuous: true, wakeWord: "Kelik" } });
    expect(s.voice.continuous).toBe(false);
    expect(s.voice).not.toHaveProperty("wakeWord");
    const page = settingsHtml();
    expect(page).not.toContain('id="wakeWord"');
    expect(page).not.toContain('id="continuous"');
    expect(page).toContain("Listening starts only when you tap the call button");
  });
  it("simulated Whisper transcript dispatches to executor plan", () => {
    const turn = handleVoiceUtterance(createVoiceSession(), "open browser");
    expect(turn.readyToRun).toBe(true);
    expect(turn.plan?.kind).toBeTruthy();
  });
  it("desktop server times out agent/action/speak/transcribe", () => {
    const server = readFileSync(new URL("../desktop/server.cjs", import.meta.url), "utf8");
    expect(server).toContain("withTimeout(agentPromise");
    expect(server).toContain("withTimeout(actionPromise");
    expect(server).toContain("withTimeout(options.speak");
    expect(server).toContain("withTimeout(options.engine.transcribe");
  });
});

describe("question/math routing", () => {
  it("2+2 answered locally", () => {
    expect(solveMath("what is 2+2")).toContain("= 4");
    expect(parseVoiceIntent("what is 2+2").summary).toContain("= 4");
    expect(parseVoiceIntent("hello kelik").kind).toBe("greeting");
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
    expect(parseVoiceIntent("what you have learned").summary).toContain("Settings");
  });
});

describe("named button click", () => {
  it("click login button routes to mouse named target", () => {
    expect(parseVoiceIntent("click the login button").kind).toBe("mouse");
  });
});
