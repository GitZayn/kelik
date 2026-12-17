/**
 * Zain 2026-12-18: "commands nhi intent sekhy kehna kya chahta
 * hai or kelik kese karega". Same outcome said many ways —
 * Roman Urdu, English, mixed, indirect complaints — must land
 * on the same intended outcome + how. Ambiguous asks.
 */
import { describe, expect, it } from "vitest";
import { parseVoiceIntent, understandIntent } from "../src/agent/voice-interface.js";

const outcome = (s: string) => understandIntent(s)?.outcome;

describe("intent: silence said many ways", () => {
  it.each([
    "mere chrome main youtube py song chal raha hai wo mute kardo",
    "youtube ki awaz band kar do",
    "awaaz bandh karo gana ki",
    "sound off karo youtube ka",
    "chup karao is gane ko",
    "mute the youtube tab",
    "youtube wala sound band kardo yar",
  ])("%s -> silence, tab mouse plan", (s) => {
    expect(outcome(s)).toBe("silence");
    expect(parseVoiceIntent(s).kind).toBe("mouse");
  });
});

describe("intent: quieter / louder, direct and complaint", () => {
  it.each([
    "volume down kardo", "pc ka volume down karo", "awaz kam karo",
    "thora kam karo awaz", "awaz bohat tez hai", "volume bohat zyada tez hai",
    "bacha so raha hai awaz kam karo",
  ])("%s -> quieter pc-terminal", (s) => {
    expect(outcome(s)).toBe("quieter");
    expect(parseVoiceIntent(s).kind).toBe("pc-terminal");
  });
  it.each([
    "volume up kardo", "awaz barhao", "sunai nahi de raha",
    "awaz bohat kam hai", "thora zyada karo awaz", "kuch sunai nahi aa raha",
  ])("%s -> louder pc-terminal", (s) => {
    expect(outcome(s)).toBe("louder");
    expect(parseVoiceIntent(s).kind).toBe("pc-terminal");
  });
});

describe("intent: stop / close / resume distinguished", () => {
  it("gana band = stop playback, youtube band = close tab", () => {
    expect(outcome("gana band karo")).toBe("stop-playback");
    expect(outcome("youtube band kardo")).toBe("close");
    expect(parseVoiceIntent("youtube band kardo").kind).toBe("close-app");
    expect(outcome("song rok do")).toBe("stop-playback");
    expect(outcome("video pause kar do")).toBe("stop-playback");
    expect(outcome("chrome tab band karo")).toBe("close");
    expect(outcome("notepad band karo")).toBe("close");
  });
  it("play still plays a named song (name not lost)", () => {
    const p = parseVoiceIntent("youtube par pasoori chalao");
    expect(p.kind).toBe("play-song");
  });
});

describe("intent: check PC facts paraphrased", () => {
  it("wifi/battery complaints become checks", () => {
    expect(outcome("wifi bohat slow hai check karo")).toBe("check");
    expect(outcome("battery kitni reh gayi hai")).toBe("check");
    expect(parseVoiceIntent("mera wifi signal kitna hai").kind).toBe("pc-terminal");
  });
});

describe("intent: ambiguous asks, negation/how-to never act", () => {
  it("bare band/kam asks one question", () => {
    for (const s of ["band karo", "ye wala band karo", "kam karo"]) {
      const u = understandIntent(s);
      expect(u?.ask).toBe(true);
      const p = parseVoiceIntent(s);
      expect(p.kind).toBe("greeting");
      expect(p.summary).toContain("?");
    }
  });
  it("close-or-mute tie asks", () => {
    expect(understandIntent("youtube band karo ya awaz band karo")?.ask).toBe(true);
  });
  it("negated and how-to are not actions", () => {
    expect(understandIntent("youtube band mat karo")).toBeNull();
    expect(understandIntent("awaz band kaise karte hain")).toBeNull();
    expect(parseVoiceIntent("pasoori mat chalao").kind).not.toBe("play-song");
  });
  it("plain talk stays talk", () => {
    expect(understandIntent("kaise ho Zain")).toBeNull();
    expect(parseVoiceIntent("kaise ho").kind).toBe("conversation");
  });
});

describe("intent: how is stated", () => {
  it("reason carries outcome + how", () => {
    const p = parseVoiceIntent("awaz bohat tez hai");
    expect(p.reason).toContain("quieter");
    expect(p.reason).toContain("verify");
  });
});
