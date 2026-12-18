import { describe, expect, it } from "vitest";
import {
  azureSynthesize, azureVoiceFor, listVoices, parseVoicesOutput,
  pickBestVoice, prosodySsml, rankVoice, speakOnce, splitSpeechChunks, speechTimeoutMs, windowsSpeakScript,
} from "../src/agent/speak.js";
import { defaultSettings, exportSettings, mergeSettingsSave, normalizeSettings, redactSettings } from "../src/agent/settings.js";
import { settingsHtml } from "../src/agent/settings-page.js";

describe("natural voice (Zain: robotic voice hai)", () => {
  it("picks Natural/neural voices over old robotic defaults", () => {
    const voices = [
      { name: "Microsoft David Desktop", culture: "en-US" },
      { name: "Microsoft Zira Desktop", culture: "en-US" },
      { name: "Microsoft Sonia Online (Natural)", culture: "en-GB" },
      { name: "Microsoft Hazel Desktop", culture: "en-GB" },
    ];
    expect(pickBestVoice(voices, "en-GB")?.name).toContain("Sonia");
    expect(rankVoice(voices[2], "en-GB")).toBeGreaterThan(rankVoice(voices[0], "en-GB"));
    // User's own pick always wins.
    expect(pickBestVoice(voices, "en-GB", "Microsoft David Desktop")?.name).toContain("David");
    // Urdu reply prefers an Urdu voice.
    expect(pickBestVoice([...voices, { name: "Microsoft Uzma", culture: "ur-PK" }], "ur-PK")?.name).toContain("Uzma");
  });

  it("SSML prosody: sentence breaths, comma pauses, gentle rate", () => {
    const ssml = prosodySsml("Chrome khol diya hai. Aur kuch karun, ya bas itna hi?", {});
    expect(ssml).toContain('<break time="380ms"/>');
    expect(ssml).toContain('<break time="140ms"/>');
    expect(ssml).toContain('rate="-4%"');
    expect(prosodySsml("a < b & c", {})).toContain("a &lt; b &amp; c");
  });

  it("Windows script selects the best voice and speaks SSML", () => {
    const script = windowsSpeakScript("Hello. How are you?", { language: "en-GB" });
    expect(script).toContain("GetInstalledVoices");
    expect(script).toContain("SelectVoice");
    expect(script).toContain("SpeakSsml");
    expect(script).toContain("'Natural'");
    const picked = windowsSpeakScript("Hello.", { voiceName: "Microsoft Sonia Online (Natural)" });
    // Voice is picked with SelectVoice (preferred name base64),
    // never embedded as <voice> inside SSML <prosody> — System.Speech
    // rejects that nesting and the call reply goes silent.
    const decoded = [...picked.matchAll(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/g)]
      .map((m) => Buffer.from(m[1], "base64").toString());
    expect(decoded.some((d) => d.includes("Sonia"))).toBe(true);
    expect(decoded[0]).not.toContain("<voice");
  });

  it("lists installed voices, most natural first", async () => {
    const stdout = [
      "KELIK_VOICE:Microsoft David Desktop|en-US|Male|Adult",
      "KELIK_VOICE:Microsoft Aria Online (Natural)|en-US|Female|Adult",
    ].join("\n");
    expect(parseVoicesOutput(stdout)).toHaveLength(2);
    const voices = await listVoices({
      platform: "win32", language: "en-US",
      execFileImpl: (_f, _a, _o, cb) => cb(null, stdout, ""),
    });
    expect(voices[0].name).toContain("Aria");
    expect(await listVoices({ platform: "linux" })).toEqual([]);
  });

  it("Azure neural voice defaults by language and uses the user's key only to Azure", async () => {
    expect(azureVoiceFor("en-GB")).toBe("en-GB-SoniaNeural");
    expect(azureVoiceFor("ur-PK")).toBe("en-GB-SoniaNeural"); // English only (Zain 2026-12-18)
    expect(azureVoiceFor("en-GB", "en-US-JennyNeural")).toBe("en-US-JennyNeural");
    let seenUrl = ""; let seenKey = ""; let seenBody = "";
    const result = await azureSynthesize("Hello there. How are you?", {
      azureKey: "test-key-12345678", azureRegion: "uksouth", language: "en-GB",
      fetchImpl: (async (url: string, init: any) => {
        seenUrl = String(url); seenKey = init.headers["Ocp-Apim-Subscription-Key"]; seenBody = String(init.body);
        return { ok: true, arrayBuffer: async () => new Uint8Array([82, 73, 70, 70]).buffer };
      }) as typeof fetch,
    });
    expect(result.ok).toBe(true);
    expect(seenUrl).toBe("https://uksouth.tts.speech.microsoft.com/cognitiveservices/v1");
    expect(seenKey).toBe("test-key-12345678");
    expect(seenBody).toContain("en-GB-SoniaNeural");
    expect(seenBody).toContain("<break");
    const noKey = await azureSynthesize("Hello.", {});
    expect(noKey.ok).toBe(false);
  });

  it("speakOnce falls back to Windows voice when Azure fails, never silent", async () => {
    const result = await speakOnce("Hello.", {
      platform: "win32", engine: "azure", azureKey: "test-key-12345678", azureRegion: "uksouth",
      fetchImpl: (async () => ({ ok: false, status: 401 })) as unknown as typeof fetch,
      execFileImpl: (_f, _a, _o, cb) => cb(null, "KELIK_SPOKEN:Microsoft Sonia Online (Natural)\n", ""),
    });
    expect(result.ok).toBe(true);
    expect(result.engine).toBe("windows-voice");
    expect(result.voice).toContain("Sonia");
  });

  it("long reply speaks every chunk, no mid-speech cutoff (Zain: bolte bolte ruk jata hai)", async () => {
    const long = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} explains the plan in some detail so the reply runs long.`).join(" ");
    const chunks = splitSpeechChunks(long);
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.length <= 220)).toBe(true);
    expect(chunks.join(" ")).toContain("Sentence number 12");
    expect(speechTimeoutMs(long)).toBeGreaterThan(20_000);
    let calls = 0;
    const result = await speakOnce(long, {
      platform: "win32", engine: "windows",
      execFileImpl: (_f, _a, _o, cb) => { calls++; cb(null, "KELIK_SPOKEN:Microsoft Sonia Online (Natural)\n", ""); },
    });
    expect(result.ok).toBe(true);
    expect(calls).toBe(chunks.length);
    // A failed chunk retries once and the rest still speak.
    let n = 0;
    const retry = await speakOnce(long, {
      platform: "win32", engine: "windows",
      execFileImpl: (_f, _a, _o, cb) => { n++; cb(null, n === 2 ? "KELIK_SPEAK_ERROR:x\n" : "KELIK_SPOKEN:Sonia\n", ""); },
    });
    expect(retry.ok).toBe(true);
    expect(n).toBe(chunks.length + 1);
  });

  it("settings: voice picker fields, Azure key redacted and never in backup", () => {
    const s = normalizeSettings({ voice: { voiceName: "Microsoft Sonia Online (Natural)", engine: "azure", azureRegion: "UKSouth", azureVoice: "ur-PK-UzmaNeural", azureKey: "azure-secret-9999" } });
    expect(s.voice.voiceName).toContain("Sonia");
    expect(s.voice.azureRegion).toBe("uksouth");
    const redacted = redactSettings(s);
    expect(JSON.stringify(redacted)).not.toContain("azure-secret-9999");
    expect(redacted.voice.azureKeySaved).toBe(true);
    expect(redacted.voice.azureKeyHint).toBe("••••9999");
    expect(exportSettings(s)).not.toContain("azure-secret-9999");
    // Blank keeps, __REMOVE__ deletes.
    expect(mergeSettingsSave(s, { voice: {} }).voice.azureKey).toBe("azure-secret-9999");
    expect(mergeSettingsSave(s, { voice: { azureKey: "__REMOVE__" } }).voice.azureKey).toBeUndefined();
    expect(defaultSettings().voice.rate).toBe(0.96);
  });

  it("settings page has voice picker, preview and Azure fields", () => {
    const html = settingsHtml("test");
    expect(html).toContain('id="voiceName"');
    expect(html).toContain("Best natural voice on this PC");
    expect(html).toContain("Preview voice");
    expect(html).toContain("/api/voices");
    expect(html).toContain('id="azureKey"');
    expect(html).toContain("en-GB-SoniaNeural");
  });
});
