import { describe, expect, it } from "vitest";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";

const page = voiceInterfaceHtml("test");

// Zain (15 Dec 16:24): "apni awaz suta hai to stop hojata hai
// kelik app main" — Kelik heard its own speaker voice and
// stopped. Native Windows TTS plays outside the browser audio
// pipeline, so echoCancellation cannot remove it from the mic;
// energy alone must never barge-in. The transcript decides.
function echoHarness(spoken: string) {
  const grab = (name: string) => {
    const start = page.indexOf(`function ${name}(`);
    const end = page.indexOf("\nfunction ", start + 1);
    return page.slice(start, end);
  };
  const code = [
    `var lastSpokenText=${JSON.stringify(spoken)};var lastSpokenAt=Date.now();`,
    grab("normText"),
    grab("wordClose"),
    grab("echoWordHits"),
    grab("isOwnEcho"),
    grab("stripOwnEcho"),
    "return {isOwnEcho:isOwnEcho,stripOwnEcho:stripOwnEcho};",
  ].join("\n");
  return new Function(code)() as {
    isOwnEcho: (t: string) => boolean;
    stripOwnEcho: (t: string) => string;
  };
}

describe("echo suppression — Kelik must not stop on its own voice", () => {
  const spoken = "PSL stands for Pakistan Super League. It is played between city teams.";
  const h = echoHarness(spoken);

  it("exact echo is ignored", () => {
    expect(h.isOwnEcho(spoken)).toBe(true);
  });

  it("partial echo (mic caught half the sentence) is ignored", () => {
    expect(h.isOwnEcho("stands for Pakistan Super League")).toBe(true);
    expect(h.isOwnEcho("Pakistan Super League it is played")).toBe(true);
  });

  it("misheard echo is ignored", () => {
    expect(h.isOwnEcho("PSL stands for Pakistan super leeg it is played between city teams")).toBe(true);
    expect(h.isOwnEcho("stands for Pakistn Super League")).toBe(true);
  });

  it("real interruption with different words is NOT echo", () => {
    expect(h.isOwnEcho("stop, open YouTube and play Pasoori")).toBe(false);
    expect(h.isOwnEcho("nahi, pehle notepad kholo")).toBe(false);
    expect(h.isOwnEcho("what is the weather in Lahore today")).toBe(false);
  });

  it("mixed echo + interruption keeps only the user's words", () => {
    const mixed = "Pakistan Super League stop open notepad please";
    expect(h.isOwnEcho(mixed)).toBe(false);
    expect(h.stripOwnEcho(mixed)).toContain("notepad");
    expect(h.stripOwnEcho(mixed)).not.toContain("pakistan");
  });

  it("normal turn after speaking works (unrelated question passes)", () => {
    expect(h.isOwnEcho("who is Imran Khan")).toBe(false);
    expect(h.stripOwnEcho("who is Imran Khan")).toBe("who is Imran Khan");
  });

  it("energy alone never stops Kelik; transcript decides", () => {
    // Old bug: rms over a bar while speaking stopped TTS at once.
    expect(page).not.toContain("kelikSpeaking?Math.max(0.06,noiseFloor*6)");
    expect(page).toContain("Energy alone NEVER stops Kelik");
    expect(page).toContain("pendingDuringSpeech=utteranceDuringSpeech");
    expect(page).toContain("if(isOwnEcho(d.text))"); // echo checked even if capture started after TTS tail
    // Real interruption still barges in after transcript proof.
    // Zain: "apni voice na sunny" — no loudness barge-in at
    // all; Kelik's own speaker voice crosses any energy bar.
    expect(page).toContain("if(duringSpeech&&kelikSpeaking)");
    expect(page).not.toContain("loudMs>=300");
    expect(page).toContain("No energy barge-in");
  });

  it("echo guard after TTS ends + noise floor frozen while speaking", () => {
    expect(page).toContain("echoGuardUntil=Date.now()+1500");
    expect(page).toContain("if(!inEchoWindow)noiseFloor=noiseFloor*0.95+rms*0.05");
    // Mic constraints stay on.
    expect(page).toContain("echoCancellation:true,noiseSuppression:true,autoGainControl:true");
    // Browser recognition must not cancel Kelik's own speech.
    expect(page).toContain("if(!kelikSpeaking)speechSynthesis.cancel()");
  });
});
