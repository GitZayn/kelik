import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { audioCtxForWav, WHISPER_MODELS, whisperSpec, WHISPER_PROMPT_PARTIAL, WHISPER_PROMPT } from "../src/agent/whisper.js";
import { endpointMsFor, VOICE_LATENCY } from "../src/agent/voice-latency.js";
import { normalizeSettings } from "../src/agent/settings.js";

// Zain 2026-12-18: "Listening sahi nhi howi, boht time ly raha
// hai" + stages sequential (listening -> understanding ->
// hearing). Profile: every partial re-ran base.en over the whole
// utterance with the default 1500-frame (30 s) encoder context,
// token timestamps on, nearest-neighbour 48k->16k downsample
// aliasing speech. Fix overlaps the stages and shrinks the work.
const voice = readFileSync(new URL("../src/agent/voice-interface.ts", import.meta.url), "utf8");
const desktop = readFileSync(new URL("../desktop/voice-interface.js", import.meta.url), "utf8");
const whisper = readFileSync(new URL("../src/agent/whisper.ts", import.meta.url), "utf8");
const settingsPage = readFileSync(new URL("../src/agent/settings-page.ts", import.meta.url), "utf8");
const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");

const wavOfSeconds = (s: number) => Buffer.alloc(44 + Math.round(s * 32_000));

describe("listening stream overlap", () => {
  it("encoder context sized to the utterance, not 30 s of padding", () => {
    expect(audioCtxForWav(wavOfSeconds(1))).toBe(256);
    expect(audioCtxForWav(wavOfSeconds(3))).toBe(256);
    expect(audioCtxForWav(wavOfSeconds(8))).toBe(512);
    expect(audioCtxForWav(wavOfSeconds(40))).toBe(1500);
    expect(whisper).toContain('field("audio_ctx", String(audioCtxForWav(wav)))');
    expect(whisper).toContain('"-ac", String(audioCtxForWav(wav))');
    // token timestamps were on by default in whisper-server
    expect(whisper).toContain('field("token_timestamps", "false")');
    expect(whisper).toContain('field("suppress_nst", "true")');
  });

  it("stages overlap: partials at 250/350ms, pre-transcribe at 150ms silence", () => {
    expect(VOICE_LATENCY.firstPartialMs).toBe(250);
    expect(VOICE_LATENCY.partialEveryMs).toBe(350);
    expect(VOICE_LATENCY.preTranscribeSilenceMs).toBe(150);
    expect(voice).toContain("speechMs>250&&speechMs-partialAt>350&&silenceMs<150");
    expect(voice).toContain("silenceMs>=150&&speechMs>250");
    expect(endpointMsFor("YouTube kholo", 900)).toBe(400);
    expect(endpointMsFor("Vercel kholo aur", 1400)).toBe(1100);
    expect(desktop).toBe(voice);
  });

  it("downsample averages (anti-aliased), never nearest-neighbour picks", () => {
    expect(voice).toContain("Anti-aliased downsample");
    expect(voice).toContain("var v=sum/(b-a)");
    expect(voice).not.toContain("flat[Math.floor(i*ratio)]");
  });

  it("smaller/faster STT options pinned with verified hashes", () => {
    expect(WHISPER_MODELS.fast.modelFile).toBe("ggml-tiny.en-q5_1.bin");
    expect(WHISPER_MODELS.fast.modelBytes).toBe(32_166_155);
    expect(WHISPER_MODELS.fast.modelSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(WHISPER_MODELS.balanced.modelFile).toBe("ggml-base.en-q5_1.bin");
    expect(WHISPER_MODELS.accurate.modelFile).toBe("ggml-small.en-q5_1.bin");
    expect(WHISPER_MODELS.accurate.modelBytes).toBe(190_098_681);
    expect(whisperSpec("fast")).toBe(WHISPER_MODELS.fast);
    expect(whisperSpec("nonsense")).toBe(WHISPER_MODELS.balanced);
    expect(WHISPER_PROMPT_PARTIAL.length).toBeLessThan(WHISPER_PROMPT.length);
  });

  it("hearing speed setting: default balanced, whitelist, UI + wiring", () => {
    expect(normalizeSettings(null).voice.hearing).toBe("balanced");
    expect(normalizeSettings({ voice: { hearing: "fast" } }).voice.hearing).toBe("fast");
    expect(normalizeSettings({ voice: { hearing: "turbo" } }).voice.hearing).toBe("balanced");
    expect(settingsPage).toContain('id="hearingSpeed"');
    expect(settingsPage).toContain("Fast — quickest replies");
    expect(main).toContain("whisperSpec((loadNorm().voice || {}).hearing)");
  });
});
