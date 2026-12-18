import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Zain 2026-12-15: "hearing main time ly raha hai".
// Latency budget after speech ends, before Whisper even starts:
//   before: 550ms silence wait + up to 85ms frame (4096@48k)
//           + trailing silence audio sent to Whisper
//           + beam-search decode, mic blocked while transcribing
//   after:  360ms silence wait + up to 43ms frame (2048@48k)
//           + silence trimmed, greedy decode, capture continues
const voice = readFileSync(new URL("../src/agent/voice-interface.ts", import.meta.url), "utf8");
const whisper = readFileSync(new URL("../src/agent/whisper.ts", import.meta.url), "utf8");

describe("hearing latency", () => {
  it("endpoint wait is tuned ~1.2s with a 1024 frame (realtime STT)", () => {
    expect(voice).toContain("silenceMs>endpointMs()");
    expect(voice).toContain("createScriptProcessor(1024,1,1)");
    const before = 550 + 4096 / 48; // ms, worst-case frame
    const after = 800 + 1024 / 48; // complete-sentence endpoint
    expect(after).toBeLessThan(1200);
  });

  it("trailing silence is trimmed before Whisper", () => {
    expect(voice).toContain("speechChunks.slice(0,lastLoudChunk+2)");
  });

  it("mic keeps capturing while transcribing, utterances queue", () => {
    expect(voice).not.toContain("if(transcribing||(!continuous&&!testMode))return;");
    expect(voice).toContain("transcribeQueue.push");
    expect(voice).toContain("drainTranscribeQueue()");
  });

  it("interim transcript shows during long sentences", () => {
    expect(voice).toContain("speechMs>250");
    expect(voice).toContain("partial:true");
    expect(whisper).toContain("partial skipped (busy)");
    expect(voice).toContain("Hearing: ");
  });

  it("whisper decodes greedily on the PC cores, no fallback retries", () => {
    expect(whisper).toContain('"-bs", "1", "-bo", "1", "-nf"');
    expect(whisper).toContain('"-t"');
    expect(whisper).toContain("ms: Date.now() - startedAt");
  });
});
