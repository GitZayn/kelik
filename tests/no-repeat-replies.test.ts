import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planFromMini, voiceInterfaceHtml } from "../src/agent/voice-interface.js";

const page = voiceInterfaceHtml("test");
const webUrl = new URL("../../zarvik/site-v2/keep/agent.html", import.meta.url);
const web = existsSync(webUrl) ? readFileSync(webUrl, "utf8") : "";
// Sibling website repo is absent in CI: web assertions skip
// cleanly there and still assert locally when present.
const webIt = web.trim() ? it : it.skip;

// Zain (15 Dec, live-talk screenshot): "Es main har bat repeat
// kyun Kar Raha hai" — every reply must appear once and be
// spoken once.
describe("no repeated replies — desktop", () => {
  it("identical bubbles and identical speech are dropped", () => {
    expect(page).toContain("lastBubbleKey");
    expect(page).toContain("bnow-lastBubbleAt<5000");
    expect(page).toContain("Skipped a repeated spoken reply.");
    expect(page).toContain("now-lastSpokenAt<5000");
    // Saved-history render is forced, so real repeated turns in
    // an old chat still show.
    // 3.20.52: forced history render, but keyed per turn so a
    // re-render of the same chat cannot duplicate bubbles.
    expect(page).toContain('t.image?t.image.dataUrl:null,true,(d.chat.id||"chat")+":"+i+":"+(t.role||"agent"),imgName)');
    expect(page).toContain("if(msgId&&renderedMsgIds[msgId])return;");
  });

  it("speech is serialised and browser-TTS fallback cannot double-speak", () => {
    expect(page).toContain("speakChain=speakChain.then");
    expect(page).toContain("function fallback(){if(started||fellBack)");
    expect(page).toContain("u.onerror=function()"); // chunked speech fallback
  });

  it("no spoken ack on every turn, no reply repeated in status/step log", () => {
    expect(page).not.toContain('speak("Ji, kar raha hun.")');
    expect(page).not.toContain('step("Reply: "');
    expect(page).toContain('heardEl.textContent="";statusEl.textContent=continuous?');
  });

  it("Kelik ignores its own voice echo and duplicate hearings", () => {
    expect(page).toContain("function isOwnEcho(text)");
    expect(page).toContain("Ignored Kelik's own voice echo");
    expect(page).toContain("Ignored a duplicate hearing of the same words.");
    // Own speaker voice must not barge-in over Kelik itself:
    // energy alone never stops TTS, the transcript decides.
    expect(page).not.toContain("kelikSpeaking?Math.max(0.06,noiseFloor*6)");
    expect(page).toContain("if(isOwnEcho(d.text))");
  });

  it("same turn cannot be sent twice while in flight", () => {
    expect(page).toContain("if(skey&&inFlightKeys[dupKey])");
    expect(page).toContain('if(busy){statusEl.textContent="Still working on the last thing');
  });

  it("consecutive duplicate sentences collapse in bubble and speech", () => {
    expect(page).toContain("function dedupeSentences(t)");
    expect(page).toContain("text=dedupeSentences(text);");
  });

  it("greeting does not literally repeat itself", () => {
    const plan = planFromMini("tum kaun ho", "greeting_help", {});
    expect(plan?.summary).toBe("Ji, main Kelik hun. Bolo, kya karna hai?");
  });
});

describe("no repeated replies — website agent", () => {
  webIt("bubble/speech dedupe, double-submit and snapshot guards", () => {
    expect(web).toContain("lastBubbleKey");
    expect(web).toContain("const dedupeSentences=");
    expect(web).toContain("if(sending)return;");
    expect(web).toContain("if(snapshotBusy)return;");
    expect(web).toContain("history.forEach(m=>bubble(m.role,m.content,null,true,m.id))");
    expect(web).toContain("if(msgId&&renderedMsgIds.has(msgId))return null;");
  });

  webIt("live talk ignores its own spoken voice, one greeting only", () => {
    expect(web).toContain("function isOwnEcho(text)");
    // Live talk now routes through the stronger echoGuard
    // (mute while Kelik speaks + barge-in only for clearly
    // different speech), which wraps isOwnEcho.
    expect(web).toContain("function echoGuard(text,interim)");
    expect(web).toContain("if(!text||echoGuard(text,false))return;");
    // Busy live talk queues the turn instead of dropping it.
    expect(web).toContain("if(liveBusy){liveQueued=text;return}");
    expect(web).not.toContain("Live talk started. Speak");
    expect(web).toContain("await startCamera(true)");
  });
});
