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
  it("Alexa style: everyday actions run with no permission, risky ones ask once", () => {
    const song = handleVoiceUtterance(createVoiceSession(), "Kelik, play Pasoori");
    expect(song.plan.kind).toBe("play-song");
    expect(song.plan.target).toBe("Pasoori");
    expect(song.needsPermission).toBe(false);
    expect(song.readyToRun).toBe(true);
    const chrome = handleVoiceUtterance(createVoiceSession(), "Open Chrome");
    expect(chrome.needsPermission).toBe(false);
    expect(chrome.readyToRun).toBe(true);
    const turn = handleVoiceUtterance(createVoiceSession(), "Publish my website");
    expect(turn.needsPermission).toBe(true);
    expect(turn.readyToRun).toBe(false);
    expect(pendingPermissionCard(turn.session)).toContain("Allow Kelik AI to");
    const yes = handleVoiceUtterance(turn.session, "yes");
    expect(yes.readyToRun).toBe(true);
    // Risky permission is once only: same action asks again.
    const again = handleVoiceUtterance(yes.session, "Publish my website");
    expect(again.needsPermission).toBe(true);
    expect(again.readyToRun).toBe(false);
  });

  it("no means no: denial blocks the action and later repeats", () => {
    const turn = handleVoiceUtterance(createVoiceSession(), "Publish my website");
    expect(turn.plan.risk).toBe("high");
    const no = answerVoicePermission(turn.session, "deny");
    expect(no.readyToRun).toBe(false);
    expect(no.session.approved).toHaveLength(0);
    const again = handleVoiceUtterance(no.session, "Publish my website");
    expect(again.readyToRun).toBe(false);
    expect(again.needsPermission).toBe(false);
  });

  it("talk-only intents need no permission; revoke clears grants", () => {
    expect(handleVoiceUtterance(createVoiceSession(), "Hello").needsPermission).toBe(false);
    const turn = handleVoiceUtterance(createVoiceSession(), "Publish my website");
    const yes = answerVoicePermission(turn.session, "allow", "always");
    const list = handleVoiceUtterance(yes.session, "What permissions have I allowed?");
    // Once only: the grant is spent, nothing standing remains.
    expect(list.reply).toContain("not allowed");
    const revoked = handleVoiceUtterance(list.session, "Revoke all permissions");
    const after = handleVoiceUtterance(revoked.session, "Publish my website");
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
    expect(html).toContain("Listening — tap to end call");
    expect(html).not.toContain("wakeWord");
    expect(html).not.toContain("Say “Kelik”");
    expect(html).toContain("handleHeard");
    expect(html).toContain("startContinuous");
    expect(html).toContain("Allow once");
    expect(html).not.toContain("This session");
    expect(html).not.toContain("Always</button>");
    expect(html).toContain("Deny");
    expect(html).toContain("/api/voice");
    // Zain: clear filled phone icon; listening only after call tap, never auto.
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain('aria-label="Call Kelik"');
    expect(html).toContain("var continuous=false");
    expect(html).toContain("Tap the coral call button to start listening.");
    expect(html).not.toContain("always listening, no tap needed");
    expect(html).not.toContain("}).catch(function(){startContinuous()});");
    // Zain: chat bubbles — Kelik left, user right.
    expect(html).toContain(".bubble.agent{align-self:flex-start");
    expect(html).toContain(".bubble.user{align-self:flex-end");
    // 3.20.52 duplicate-bubble fix: each turn renders once,
    // keyed by turn id (user/agent halves deduped separately).
    expect(html).toContain('bubble("user",heard,null,false,turnId?turnId+":user":null);bubble("agent",reply,imageDataUrl,false,turnId?turnId+":agent":null,null,fileDl||null)');
    expect(html).toContain("if(msgId&&renderedMsgIds[msgId])return;");
  });
});

describe("MCP kelik_voice", () => {
  it("utterance -> permission -> answer round trip", async () => {
    const everyday = await callTool("kelik_voice", { action: "utterance", text: "Open Chrome" });
    expect(everyday.data.needsPermission).toBe(false);
    expect(everyday.data.readyToRun).toBe(true);
    const turn = await callTool("kelik_voice", { action: "utterance", text: "Publish my website" });
    expect(turn.data.needsPermission).toBe(true);
    expect(turn.data.readyToRun).toBe(false);
    const yes = await callTool("kelik_voice", {
      action: "answer", answer: "once", policy: turn.data.policy, pending: turn.data.pending,
    });
    expect(yes.data.readyToRun).toBe(true);
  });
});

describe("Kelik mascot", () => {
  it("shows animated mascot with listening/thinking/speaking states", async () => {
    const { voiceInterfaceHtml } = await import("../src/agent/voice-interface.js");
    const html = voiceInterfaceHtml("test");
    expect(html).toContain('id="mascot"');
    expect(html).toContain('data-state="idle"');
    expect(html).toContain('[data-state="listening"]');
    expect(html).toContain('[data-state="thinking"]');
    expect(html).toContain('[data-state="speaking"]');
  });
});
