import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Zain: call hearing late. Realtime STT: words visible while
// speaking, silence endpoint sends automatically (~1.2s, never
// 4s, never cuts mid-sentence), barge-in, latency measured.
const voice = readFileSync(new URL("../src/agent/voice-interface.ts", import.meta.url), "utf8");
const desktop = readFileSync(new URL("../desktop/voice-interface.js", import.meta.url), "utf8");
const whisper = readFileSync(new URL("../src/agent/whisper.ts", import.meta.url), "utf8");

describe("realtime speech to text", () => {
  it("streaming partials start early and repeat while speaking", () => {
    expect(voice).toContain("speechMs>350&&speechMs-partialAt>450&&silenceMs<200");
    expect(voice).toContain("partial:true");
    expect(voice).toContain("showLivePartial(d.text)");
    expect(voice).toContain('heardEl.textContent="\\u25cf Hearing: "+t');
    // full partial shown, not truncated to 90 chars in status
    expect(voice).not.toContain("d.text.slice(0,90)");
  });

  it("silence endpoint is ~1.2s tuned, complete sooner, connector waits", () => {
    expect(voice).toContain("silenceMs>endpointMs()");
    expect(voice).toContain("if(!t)return 850");
    expect(voice).toContain("return 550");
    expect(voice).toContain("return 1200");
    expect(voice).toContain("(aur|and|to|ka|ki|ke|mein|par|phir|then|with|for|the|a|bhi|wala|wali)$");
    expect(voice).not.toContain("silenceMs>240");
    expect(voice).not.toContain("silenceMs>4000");
  });

  it("partial covering all audio is reused, no second full transcribe", () => {
    expect(voice).toContain("livePartialChunk>=lastLoudChunk");
    expect(voice).toContain("live partial reused");
    expect(voice).toContain("dispatchHeardText(reusePartial,during)");
  });

  it("barge-in from partial, own echo never interrupts", () => {
    expect(voice).toContain("Early barge-in");
    expect(voice).toContain("!isOwnEcho(d.text)");
    expect(voice).toContain("stopSpeakingNow()");
    // partials now run even while Kelik speaks (barge-in check)
    expect(voice).not.toContain("!partialBusy&&!kelikSpeaking");
  });

  it("latency measured from speech end to transcript", () => {
    expect(voice).toContain("speechEndAt=Date.now()-(silenceMs||0)");
    expect(voice).toContain("heard in \"+lastHearingMs+\"ms after speech ended");
  });

  it("Roman Urdu command words bias the hearing prompt", () => {
    expect(whisper).toContain("Vercel kholo, kelik project kholo, gana chalao");
    expect(whisper).toContain("mujhe batao, kya haal hai");
  });

  it("desktop copy in sync, fallback browser interim visible", () => {
    expect(desktop).toBe(voice);
    expect(voice).toContain("interimResults=true");
  });
});
