import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { endpointMsFor, provisionalIntent, VOICE_LATENCY } from "../src/agent/voice-latency.js";

// Zain 2026-12-18 (3.20.73 PC): "voice call py time leta hai boht
// understanding main". Profile: Mini routing <3ms; the wait was
// endpoint silence (1000-1500ms) THEN a full final transcription,
// with the final queued behind any in-flight partial. Fix: tuned
// endpoint, pre-transcribe inside the wait, final waits for the
// covering partial instead of duplicating it.
const voice = readFileSync(new URL("../src/agent/voice-interface.ts", import.meta.url), "utf8");
const desktop = readFileSync(new URL("../desktop/voice-interface.js", import.meta.url), "utf8");

describe("voice understanding latency", () => {
  it("complete command partial endpoints fast, connector still waits", () => {
    expect(endpointMsFor("YouTube kholo", 900)).toBe(500);
    expect(endpointMsFor("Pasoori chalao", 1100)).toBe(500);
    expect(endpointMsFor("awaz bohat tez hai", 1300)).toBe(500);
    expect(endpointMsFor("youtube mute kardo", 1500)).toBe(500);
    expect(endpointMsFor("Vercel kholo aur", 1400)).toBe(1200);
    expect(endpointMsFor("open GitHub and", 2000)).toBe(1200);
    expect(endpointMsFor("kya haal hai", 900)).toBe(650);
    expect(endpointMsFor("", 900)).toBe(850);
    expect(VOICE_LATENCY.preTranscribeSilenceMs).toBe(250);
    expect(VOICE_LATENCY.firstPartialMs).toBe(350);
  });

  it("everyday PC/media outcomes route Mini, never Brain wait", () => {
    for (const s of ["awaz bohat tez hai", "youtube mute kardo", "brightness kam karo", "screenshot lo"])
      expect(provisionalIntent(s)).toMatchObject({ route: "mini", execute: false });
    expect(provisionalIntent("delete this file")).toMatchObject({ route: "guarded", execute: false });
    expect(provisionalIntent("kya haal hai")).toMatchObject({ route: "brain", execute: false });
  });

  it("pre-transcribe starts inside endpoint wait; final never duplicates a covering partial", () => {
    expect(voice).toContain("silenceMs>=250&&speechMs>300&&livePartialChunk<lastLoudChunk");
    expect(voice).toContain("awaitingPartial={chunks:chunks,rate:rate,during:during,lastLoud:endLoud}");
    expect(voice).toContain("snapChunk>=aw.lastLoud");
    expect(voice).toContain("dispatchHeardText(d.text,aw.during)");
    // partial failure still falls back to a real final transcription
    expect(voice).toContain("transcribeUtterance(aw.chunks,aw.rate,aw.during)");
    // no new partial once silence builds (stale partial cannot block final)
    expect(voice).toContain("silenceMs<200");
    expect(desktop).toBe(voice);
  });

  it("modelled after-speech-end latency drops vs before (Whisper 800ms assumed)", () => {
    const cases: Array<[string, number, number]> = [
      // [partial, speechMs, beforeEndpointMs]
      ["YouTube kholo", 900, 1000], ["Pasoori chalao", 1100, 1000],
      ["awaz bohat tez hai", 1300, 1000], ["open GitHub and tell me latest release", 2200, 1200],
      ["Vercel kholo aur", 1400, 1500], ["kya haal hai", 900, 1000],
      ["mere chrome main youtube py song chal raha hai wo mute kardo", 2800, 1200],
    ];
    const whisper = 800;
    const before = cases.reduce((a, [, , ep]) => a + ep + whisper, 0) / cases.length;
    const after = cases.reduce((a, [s, ms]) =>
      a + Math.max(endpointMsFor(s, ms), VOICE_LATENCY.preTranscribeSilenceMs + whisper), 0) / cases.length;
    expect(before).toBeCloseTo(1929, -1);
    expect(after).toBeLessThan(before - 700);
  });
});
