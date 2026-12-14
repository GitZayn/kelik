import { describe, expect, it } from "vitest";
import {
  VOICE_INTERFACE_LANG,
  answerVoicePermission,
  createVoiceSession,
  handleVoiceUtterance,
  parsePermissionAnswer,
  parseVoiceIntent,
  pendingPermissionCard,
  voiceInterfaceHtml,
} from "../src/agent/voice-interface.js";
import { callTool } from "../src/mcp/tools.js";

describe("Kelik Voice intent (full English)", () => {
  it("understands natural sentences, not only commands", () => {
    expect(parseVoiceIntent("Kelik, could you please open Chrome for me?").kind).toBe("open-app");
    expect(parseVoiceIntent("I want you to create a website for my bakery").kind).toBe("create-website");
    expect(parseVoiceIntent("Please read the file notes.txt").scope).toBe("files.read");
    expect(parseVoiceIntent("Delete the file old-report.pdf").scope).toBe("files.delete");
    expect(parseVoiceIntent("Publish my website").scope).toBe("publish.deploy");
    expect(parseVoiceIntent("What can you do?").kind).toBe("help");
    expect(parseVoiceIntent("Blah blah nonsense").kind).toBe("unknown");
  });

  it("reads spoken permission answers with duration", () => {
    expect(parsePermissionAnswer("yes")).toEqual({ answer: "allow", duration: "once" });
    expect(parsePermissionAnswer("yes for this session")).toEqual({ answer: "allow", duration: "once" });
    expect(parsePermissionAnswer("always allow")).toEqual({ answer: "allow", duration: "once" });
    expect(parsePermissionAnswer("no")).toEqual({ answer: "deny", duration: "once" });
    expect(parsePermissionAnswer("open chrome")).toBeNull();
  });
});

describe("Kelik Voice session + PC permission", () => {
  it("asks permission before any PC action, then runs only after yes", () => {
    const turn = handleVoiceUtterance(createVoiceSession(), "Open Chrome");
    expect(turn.needsPermission).toBe(true);
    expect(turn.readyToRun).toBe(false);
    expect(turn.reply).toContain("permission");
    expect(pendingPermissionCard(turn.session)).toContain("Allow Kelik AI to");
    const yes = handleVoiceUtterance(turn.session, "yes for this session");
    expect(yes.readyToRun).toBe(true);
    expect(yes.session.approved).toHaveLength(1);
    // Permission once only: same action asks again next time.
    const again = handleVoiceUtterance(yes.session, "Open Chrome");
    expect(again.needsPermission).toBe(true);
    expect(again.readyToRun).toBe(false);
  });

  it("no means no: denial blocks the action and later repeats", () => {
    const turn = handleVoiceUtterance(createVoiceSession(), "Delete the file old.pdf");
    expect(turn.plan.risk).toBe("critical");
    const no = answerVoicePermission(turn.session, "deny");
    expect(no.readyToRun).toBe(false);
    expect(no.session.approved).toHaveLength(0);
    const again = handleVoiceUtterance(no.session, "Delete the file old.pdf");
    expect(again.readyToRun).toBe(false);
    expect(again.needsPermission).toBe(false);
  });

  it("talk-only intents need no permission; revoke clears grants", () => {
    expect(handleVoiceUtterance(createVoiceSession(), "Hello").needsPermission).toBe(false);
    const turn = handleVoiceUtterance(createVoiceSession(), "Open Chrome");
    const yes = answerVoicePermission(turn.session, "allow", "always");
    const list = handleVoiceUtterance(yes.session, "What permissions have I allowed?");
    // Once only: the grant is spent, nothing standing remains.
    expect(list.reply).toContain("not allowed");
    const revoked = handleVoiceUtterance(list.session, "Revoke all permissions");
    const after = handleVoiceUtterance(revoked.session, "Open Chrome");
    expect(after.needsPermission).toBe(true);
  });
});

describe("Kelik Voice interface page", () => {
  it("is a microphone interface in English with a permission card", () => {
    const html = voiceInterfaceHtml("3.20.28");
    expect(VOICE_INTERFACE_LANG).toBe("en-US");
    expect(html).toContain("SpeechRecognition");
    expect(html).toContain("SpeechSynthesisUtterance");
    expect(html).toContain("rec.lang=voicePrefs.language");
    expect(html).toContain("Tap and speak");
    expect(html).toContain("Allow once");
    expect(html).not.toContain("This session");
    expect(html).not.toContain("Always</button>");
    expect(html).toContain("Deny");
    expect(html).toContain("/api/voice");
  });
});

describe("MCP kelik_voice", () => {
  it("utterance -> permission -> answer round trip", async () => {
    const turn = await callTool("kelik_voice", { action: "utterance", text: "Open Chrome" });
    expect(turn.data.needsPermission).toBe(true);
    expect(turn.data.readyToRun).toBe(false);
    const yes = await callTool("kelik_voice", {
      action: "answer", answer: "once", policy: turn.data.policy, pending: turn.data.pending,
    });
    expect(yes.data.readyToRun).toBe(true);
  });
});
