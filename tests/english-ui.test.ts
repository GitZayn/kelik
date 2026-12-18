import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voiceInterfaceHtml, parseVoiceIntent } from "../src/agent/voice-interface.js";
import { conversationReply } from "../src/agent/conversation.js";
import { NO_IMAGE_GEN_MESSAGE } from "../src/agent/image-generation.js";
import { NO_VISION_MESSAGE } from "../src/agent/image-understanding.js";

// Zain (2026-12-15): "Urdu kyun kardia hai sb" — Kelik is a world
// product. All UI is English; Urdu appears only as a reply when
// the user themselves speaks Urdu.
const URDU_UI = [
  "Live baat karo", "Camera band karo", "Dekho —", "baat-cheet",
  "tasveer banana", "samajh nahi aaya", "Kelik dekh sakta hai",
  "Kelik se baat karo", "Soch raha hun", "Dekh raha hun",
  "Game screen khul gayi", "Tab choose karo", "objects verify nahi hue",
  "Painting tayyar hai", "Secure card expire ho gaya", "Rok diya —",
];

describe("English UI and English replies", () => {
  it("desktop page UI is English", () => {
    const page = voiceInterfaceHtml("test");
    for (const s of URDU_UI) expect(page, s).not.toContain(s);
    // 3.20.52: video call removed — voice call only, and the
    // camera/live-talk controls are gone from the UI.
    expect(page).toContain("Video call is off for now — voice call only");
    expect(page).not.toContain("Turn camera off");
    expect(page).not.toContain("Understood:");
    // Mobile games: full-height touch-scrollable game screen (all 12 reachable)
    expect(page).toContain("#gameScreen{");
    expect(page).toContain("height:100dvh");
    expect(page).toContain("-webkit-overflow-scrolling:touch");
    expect(page).toContain("touch-action:pan-y");
  });

  it("website agent UI is English", () => {
    const webUrl = new URL("../../zarvik/site-v2/keep/agent.html", import.meta.url);
    if (!existsSync(webUrl)) return; // website repo absent in CI
    const web = readFileSync(webUrl, "utf8");
    if (!web.trim()) return;
    for (const s of URDU_UI) expect(web, s).not.toContain(s);
    expect(web).toContain("Talk to Kelik");
    expect(web).toContain("Voice call");
    expect(web).toContain("Video call is off for now — voice call only");
  });

  it("English and Urdu users both get English replies", () => {
    expect(parseVoiceIntent("hello").summary).toMatch(/Hello/);
    expect(parseVoiceIntent("search in your browser").summary)
      .toMatch(/What should I search for/);
    expect(conversationReply("thank you so much")).toMatch(/Anytime/);
    expect(conversationReply("shukriya yar")).toMatch(/Anytime/);
    expect(conversationReply("koi joke sunao")).toMatch(/doctor|dark mode/); // English joke even to Roman Urdu ask
    expect(NO_IMAGE_GEN_MESSAGE).toMatch(/can't make an image/);
    expect(NO_VISION_MESSAGE).toMatch(/couldn't read that image/);
  });
});
