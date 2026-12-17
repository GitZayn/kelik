import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { speakOnce, windowsSpeakScript } from "../src/agent/speak.js";

const ui = readFileSync("src/agent/voice-interface.ts", "utf8");
const desktopUi = readFileSync("desktop/voice-interface.js", "utf8");
const server = readFileSync("desktop/server.cjs", "utf8");

describe("call voice reply (Zain: call py voice main reply nhi dy raha)", () => {
  it("Windows script: no SSML voice nesting, volume up, layered plain fallback", () => {
    const script = windowsSpeakScript("Hello Zain.", { voiceName: "Microsoft Sonia Online (Natural)", language: "en-GB" });
    const ssml = Buffer.from(script.match(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/)![1], "base64").toString();
    expect(ssml).not.toContain("<voice");
    expect(script).toContain("$synth.Volume = 100");
    expect(script).toContain("$synth.Speak($plain)");
    expect(script).toContain("No Windows voice is installed");
    // Plain fallback carries the exact reply text.
    const plains = [...script.matchAll(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/g)]
      .map((m) => Buffer.from(m[1], "base64").toString());
    expect(plains).toContain("Hello Zain.");
  });

  it("speak failure surfaces the real PowerShell error, never swallowed", async () => {
    const result = await speakOnce("Hello.", {
      platform: "win32", engine: "windows",
      execFileImpl: (_f, _a, _o, cb) => cb(new Error("powershell.exe not found"), "", "Access is denied"),
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("Access is denied");
    const marker = await speakOnce("Hello.", {
      platform: "win32", engine: "windows",
      execFileImpl: (_f, _a, _o, cb) => cb(null, "KELIK_SPEAK_ERROR:No audio device\n", ""),
    });
    expect(marker.ok).toBe(false);
    expect(marker.error).toContain("No audio device");
  });

  it("call always speaks: Settings toggle cannot mute a live call", () => {
    expect(ui).toContain("voicePrefs.speakReplies===false&&!continuous");
    expect(ui).toContain("showSpeakFailure");
    expect(ui).toContain("I could not speak out loud");
    // Native fail -> retry -> browser voice last resort.
    expect(ui).toContain("speakBrowserVoice(part)");
    // Fresh failure status is not overwritten by Listening.
    expect(ui).toContain("Date.now()-lastSpeakErrorAt>15000");
    expect(desktopUi).toBe(ui);
  });

  it("TTS chunk splitter is not shadowed by the mic audio-chunks variable", () => {
    // Root cause on Zain PC: `var speechChunks=[]` (mic capture)
    // overwrote `function speechChunks(text)` (TTS), so every
    // call reply threw before /api/speak and stayed silent.
    expect(ui).toContain("function splitSpeakText(text)");
    expect(ui).not.toContain("function speechChunks(text)");
    expect(ui).toContain("splitSpeakText(text).forEach");
  });

  it("server logs speak failures and returns the reason", () => {
    expect(server).toContain('"speak-failed"');
    expect(server).toContain("Windows voice could not speak: ");
  });
});
