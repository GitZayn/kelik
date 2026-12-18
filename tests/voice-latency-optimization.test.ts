import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { endpointMsFor, provisionalIntent, splitSpeakSegments } from "../src/agent/voice-latency.js";
const voice = readFileSync(new URL("../src/agent/voice-interface.ts", import.meta.url), "utf8");
const desktop = readFileSync(new URL("../desktop/voice-interface.js", import.meta.url), "utf8");
describe("low latency voice optimization", () => {
  it("endpoint tuned, connector waits, never 4s", () => {
    expect(endpointMsFor("open Vercel.", 2000)).toBe(450);
    expect(endpointMsFor("Vercel kholo aur", 2000)).toBe(1100);
    expect(endpointMsFor("hello", 500)).toBe(550);
  });
  it("early intent provisional, never executes, risky guarded", () => {
    expect(provisionalIntent("Vercel kholo")).toMatchObject({intent:"open",route:"mini",execute:false,safePreparation:true});
    expect(provisionalIntent("delete this file")).toMatchObject({intent:"risky",route:"guarded",execute:false,safePreparation:false});
    expect(provisionalIntent("kya haal hai")).toMatchObject({intent:"question",route:"brain",execute:false});
    expect(voice).toContain("a partial NEVER executes");
    expect(voice).toContain("noteProvisionalIntent(d.text)");
  });
  it("streaming partial earlier + metrics", () => {
    expect(voice).toContain("speechMs>250&&speechMs-partialAt>350&&silenceMs<150");
    for (const m of ["speech-detected","first-partial","final-transcript","early-intent","first-response","first-audio"])
      expect(voice).toContain(`voiceMark("${m}"`);
    expect(desktop).toBe(voice);
  });
  it("first TTS segment short for faster first audio", () => {
    const parts = splitSpeakSegments("word ".repeat(80).trim() + ". " + "next ".repeat(80));
    expect(parts[0].length).toBeLessThanOrEqual(120);
    expect(parts.slice(1).every(p => p.length <= 220)).toBe(true);
    expect(voice).toContain("out.length?220:120");
  });
});
