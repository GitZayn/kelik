/**
 * Natural speaking for Kelik Voice.
 *
 * Zain: "Robotic voice hai kelik ki." The old path spoke with
 * whatever Windows SAPI voice was the system default (often the
 * old, flat Microsoft David) at a fixed rate, whole reply in one
 * breath. Now Kelik:
 *  - picks the most natural installed voice (Windows "Natural"
 *    neural voices first, then Aria/Jenny/Sonia/Ryan/Neerja/Uzma
 *    class voices; old David/Zira only as a last resort),
 *  - speaks with SSML prosody: slightly slower than default,
 *    gentle pitch, real pauses at commas and between sentences,
 *  - lets the user pick any installed voice in Settings and
 *    preview it before saving,
 *  - optionally uses Azure neural TTS (en-GB-SoniaNeural,
 *    ur-PK-UzmaNeural, …) when the user adds their own Azure
 *    Speech key + region in Settings. The key stays on their PC,
 *    is never shown back, and never travels in a backup. If Azure
 *    fails, Kelik falls back to the Windows voice and says so in
 *    the result engine field instead of staying silent.
 *
 * Electron speechSynthesis often has no voices, so the desktop
 * app still speaks through this native path first.
 */
import { execFile } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface SpeakResult { ok: boolean; engine: string; voice?: string; error?: string; unavailable?: boolean }
export interface VoiceInfo { name: string; culture?: string; gender?: string; age?: string }

export interface SpeakOptions {
  platform?: string;
  /** Speaking speed multiplier, 1 = normal. Natural default 0.96. */
  rate?: number;
  /** Pitch multiplier, 1 = normal. */
  pitch?: number;
  /** Exact installed voice name the user picked in Settings. */
  voiceName?: string;
  /** BCP-47 language, e.g. en-GB, ur-PK. */
  language?: string;
  /** "auto" (Azure if keyed, else Windows), "windows", "azure". */
  engine?: string;
  azureKey?: string;
  azureRegion?: string;
  azureVoice?: string;
  timeoutMs?: number;
  execFileImpl?: ExecFileImpl;
  fetchImpl?: typeof fetch;
  /** Stop button: abort synthesis; never fall back to another voice. */
  signal?: AbortSignal;
}

/**
 * How natural a voice sounds, higher is better. Neural/natural
 * voices first; the old flat SAPI voices last. Language match
 * matters most after naturalness, so Urdu replies get an Urdu
 * voice when one is installed.
 */
export function rankVoice(voice: VoiceInfo, language = "en-GB"): number {
  const name = String(voice.name || "");
  const culture = String(voice.culture || "");
  const lang = language.slice(0, 2).toLowerCase();
  let score = 0;
  if (/natural|neural/i.test(name)) score += 100;
  if (/\b(aria|jenny|sonia|ryan|libby|maisie|guy|christopher|eric|michelle|ana|neerja|prabhat|uzma|asad|gul|emma|brian|amy|joanna|matthew)\b/i.test(name)) score += 60;
  if (/google/i.test(name)) score += 40;
  if (/microsoft/i.test(name)) score += 10;
  if (/\b(david|zira|hazel|george|helen|ravi|heera|kalpana)\b/i.test(name)) score -= 50; // old flat SAPI voices
  if (culture.toLowerCase().startsWith(lang)) score += 120; // speaking the right language beats a fancier wrong-language voice
  if (culture.toLowerCase() === language.toLowerCase()) score += 15;
  if (/desktop/i.test(name)) score -= 5;
  return score;
}

export function pickBestVoice(voices: VoiceInfo[], language = "en-GB", preferred?: string): VoiceInfo | undefined {
  if (!voices.length) return undefined;
  if (preferred) {
    const exact = voices.find((v) => v.name.toLowerCase() === preferred.trim().toLowerCase());
    if (exact) return exact;
  }
  return [...voices].sort((a, b) => rankVoice(b, language) - rankVoice(a, language))[0];
}

const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Split a reply into speakable chunks (Zain: "call par bolte
 * bolte ruk jata hai"). One whole-reply utterance hit the old
 * 20s client/server timeouts and the 900-char script slice, so
 * long replies were cut off mid-speech. Sentence chunks of
 * <=220 chars each finish well inside any timeout, queue in
 * order, and a failed chunk retries once instead of ending
 * the reply.
 */
export function splitSpeechChunks(text: string, maxChars = 220): string[] {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const guarded = clean.replace(/(\d)\.(\d)/g, "$1\u0001$2");
  const sentences = guarded.match(/[^.!?…۔]+[.!?…۔]+|[^.!?…۔]+$/g) || [guarded];
  const out: string[] = [];
  let cur = "";
  const push = (v: string) => { const t = v.replace(/\u0001/g, ".").trim(); if (t) out.push(t); };
  for (const raw of sentences) {
    let sentence = raw.trim();
    while (sentence.length > maxChars) {
      const cut = sentence.lastIndexOf(" ", maxChars);
      const at = cut > maxChars * 0.4 ? cut : maxChars;
      if (cur) { push(cur); cur = ""; }
      push(sentence.slice(0, at));
      sentence = sentence.slice(at).trim();
    }
    if (!sentence) continue;
    if (cur && cur.length + sentence.length + 1 > maxChars) { push(cur); cur = sentence; }
    else cur = cur ? cur + " " + sentence : sentence;
  }
  if (cur) push(cur);
  return out;
}

/** Generous per-chunk timeout: speech runs ~12 chars/sec. */
export function speechTimeoutMs(text: string): number {
  return Math.min(600_000, Math.max(30_000, String(text ?? "").length * 220 + 20_000));
}

/**
 * SSML with human prosody: a breath between sentences, a short
 * pause at commas, gentle rate/pitch. This is most of what makes
 * the same voice stop sounding like a robot reading a list.
 */
export function prosodySsml(text: string, options: { rate?: number; pitch?: number; language?: string; voiceName?: string } = {}): string {
  const rate = Math.max(0.5, Math.min(2, options.rate ?? 0.96));
  const pitch = Math.max(0.5, Math.min(2, options.pitch ?? 1));
  const ratePct = `${rate >= 1 ? "+" : ""}${Math.round((rate - 1) * 100)}%`;
  const pitchPct = `${pitch >= 1 ? "+" : ""}${Math.round((pitch - 1) * 50)}%`;
  const sentences = String(text ?? "").trim().split(/(?<=[.!?…])\s+/).filter(Boolean);
  const body = sentences.map((sentence) =>
    xmlEscape(sentence).replace(/,\s+/g, ', <break time="140ms"/> ')
      .replace(/\s+[—–-]\s+/g, ' <break time="180ms"/> '),
  ).join(' <break time="380ms"/> ');
  const voice = options.voiceName ? `<voice name="${xmlEscape(options.voiceName)}">${body}</voice>` : body;
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${xmlEscape(options.language || "en-GB")}"><prosody rate="${ratePct}" pitch="${pitchPct}">${voice}</prosody></speak>`;
}

/** Name fragments, best first, for the in-script voice pick. */
export const NATURAL_VOICE_PATTERNS = [
  "Natural", "Aria", "Jenny", "Sonia", "Ryan", "Libby", "Guy",
  "Christopher", "Michelle", "Emma", "Neerja", "Uzma", "Asad",
  "Google", "Microsoft",
];

/** PowerShell script that speaks with the best Windows voice. */
export function windowsSpeakScript(text: string, rateOrOptions: number | SpeakOptions = {}): string {
  const options: SpeakOptions = typeof rateOrOptions === "number" ? { rate: 1 + rateOrOptions / 4 } : rateOrOptions;
  const safe = String(text ?? "").slice(0, 900);
  // Windows picks the voice with SelectVoice below. Do NOT also
  // embed <voice> inside <prosody> in the SSML: System.Speech
  // rejects that nesting (and a stale saved voice name), which
  // can leave a call reply silent. Azure keeps its <voice>.
  const ssml = prosodySsml(safe, { ...options, voiceName: undefined });
  const b64 = Buffer.from(ssml, "utf8").toString("base64");
  const preferred = Buffer.from(String(options.voiceName || ""), "utf8").toString("base64");
  const plain = Buffer.from(safe, "utf8").toString("base64");
  const lang = (options.language || "en-GB").slice(0, 2).toLowerCase();
  const patterns = NATURAL_VOICE_PATTERNS.map((p) => `'${p}'`).join(",");
  return [
    "$ErrorActionPreference = 'Stop'",
    "try {",
    "  Add-Type -AssemblyName System.Speech",
    `  $ssml = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))`,
    `  $preferred = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${preferred}'))`,
    `  $plain = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${plain}'))`,
    "  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer",
    "  $voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo })",
    "  $chosen = $null",
    "  if ($preferred) { $chosen = $voices | Where-Object { $_.Name -eq $preferred } | Select-Object -First 1 }",
    `  if (-not $chosen) { foreach ($p in @(${patterns})) { $cands = @($voices | Where-Object { $_.Name -like ('*' + $p + '*') }); if ($cands.Count) { $same = @($cands | Where-Object { $_.Culture.Name -like '${lang}*' }); $chosen = if ($same.Count) { $same[0] } else { $cands[0] }; break } } }`,
    `  if (-not $chosen) { $chosen = $voices | Where-Object { $_.Culture.Name -like '${lang}*' } | Select-Object -First 1 }`,
    "  if ($voices.Count -eq 0) { throw 'No Windows voice is installed. Add a voice in Windows Settings, Time and language, Speech.' }",
    "  if ($chosen) { try { $synth.SelectVoice($chosen.Name) } catch { $chosen = $null } }",
    "  $synth.Volume = 100",
    "  $synth.SetOutputToDefaultAudioDevice()",
    "  try { $synth.SpeakSsml($ssml) } catch {",
    "    try { $synth.Speak($plain) } catch {",
    "      $synth.Dispose(); $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer",
    "      $synth.Volume = 100; $synth.SetOutputToDefaultAudioDevice(); $synth.Speak($plain)",
    "    }",
    "  }",
    "  $used = if ($chosen) { $chosen.Name } else { $synth.Voice.Name }",
    "  $synth.Dispose()",
    "  Write-Output ('KELIK_SPOKEN:' + $used)",
    "} catch { Write-Output ('KELIK_SPEAK_ERROR:' + $_.Exception.Message) }",
  ].join("\n");
}

/** PowerShell script listing installed Windows voices as JSON lines. */
export function windowsVoicesScript(): string {
  return [
    "$ErrorActionPreference = 'Stop'",
    "try {",
    "  Add-Type -AssemblyName System.Speech",
    "  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer",
    "  $synth.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object {",
    "    $v = $_.VoiceInfo",
    "    Write-Output ('KELIK_VOICE:' + $v.Name + '|' + $v.Culture.Name + '|' + $v.Gender + '|' + $v.Age)",
    "  }",
    "} catch { Write-Output ('KELIK_VOICE_ERROR:' + $_.Exception.Message) }",
  ].join("\n");
}

export function parseVoicesOutput(stdout: string): VoiceInfo[] {
  return String(stdout || "").split(/\r?\n/)
    .filter((line) => line.startsWith("KELIK_VOICE:"))
    .map((line) => {
      const [name, culture, gender, age] = line.slice("KELIK_VOICE:".length).split("|");
      return { name: name || "", culture: culture || undefined, gender: gender || undefined, age: age || undefined };
    })
    .filter((v) => v.name);
}

type ExecFileImpl = (file: string, args: string[], options: { timeout: number; windowsHide: boolean },
  callback: (error: Error | null, stdout: string, stderr: string) => void) => void;

let currentSpeakChild: { kill: () => void } | null = null;
let speakGeneration = 0;
let currentSpeakAbort: AbortController | null = null;
const defaultExec: ExecFileImpl = (file, args, options, callback) => {
  currentSpeakChild = execFile(file, args, options, (error, stdout, stderr) => {
    currentSpeakChild = null;
    callback(error, String(stdout ?? ""), String(stderr ?? ""));
  }) as unknown as { kill: () => void };
};

/** Barge-in: stop the sentence Kelik is speaking right now. */
export function stopSpeaking(): boolean {
  speakGeneration++;
  let stopped = false;
  if (currentSpeakAbort) { try { currentSpeakAbort.abort(); } catch { /* gone */ } currentSpeakAbort = null; stopped = true; }
  if (!currentSpeakChild) return stopped;
  try { currentSpeakChild.kill(); } catch { /* already gone */ }
  currentSpeakChild = null;
  return true;
}

function runPowerShell(script: string, options: SpeakOptions): Promise<string> {
  const run = options.execFileImpl ?? defaultExec;
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  return new Promise((resolve) => {
    run("powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      { timeout: options.timeoutMs ?? 30_000, windowsHide: true },
      // Never swallow the failure: stderr / spawn error ride
      // along as a marker so the caller can show the real reason
      // on screen instead of a silent call (Zain 2026-12-18).
      (error, stdout, stderr) => {
        const out = String(stdout ?? "");
        if (out.includes("KELIK_SPOKEN") || out.includes("KELIK_SPEAK_ERROR") || out.includes("KELIK_VOICE")) return resolve(out);
        const detail = String(stderr ?? "").trim() || (error ? error.message : "");
        resolve(detail ? `${out}\nKELIK_SPEAK_ERROR:${detail.slice(0, 300)}` : out);
      });
  });
}

/** Installed Windows voices, most natural first. Empty elsewhere. */
export async function listVoices(options: SpeakOptions = {}): Promise<VoiceInfo[]> {
  if ((options.platform ?? process.platform) !== "win32") return [];
  const stdout = await runPowerShell(windowsVoicesScript(), options);
  const language = options.language || "en-GB";
  return parseVoicesOutput(stdout).sort((a, b) => rankVoice(b, language) - rankVoice(a, language));
}

/** Default Azure neural voice for a language. */
export function azureVoiceFor(language = "en-GB", chosen?: string): string {
  if (chosen && /^[A-Za-z]{2}-[A-Za-z]{2}-[A-Za-z]+Neural$/.test(chosen.trim())) return chosen.trim();
  if (/^ur/i.test(language)) return "ur-PK-UzmaNeural";
  if (/^en-US/i.test(language)) return "en-US-AriaNeural";
  if (/^hi/i.test(language)) return "hi-IN-SwaraNeural";
  return "en-GB-SoniaNeural";
}

/**
 * Azure neural TTS with the user's own key. Returns the WAV;
 * playback is the caller's job. Never logs or returns the key.
 */
export async function azureSynthesize(text: string, options: SpeakOptions): Promise<{ ok: boolean; wav?: Buffer; voice: string; error?: string }> {
  const voice = azureVoiceFor(options.language, options.azureVoice);
  const region = String(options.azureRegion || "").trim().toLowerCase();
  if (!options.azureKey || !/^[a-z0-9-]{2,40}$/.test(region)) {
    return { ok: false, voice, error: "Azure voice needs your Azure Speech key and region in Settings." };
  }
  const doFetch = options.fetchImpl ?? fetch;
  try {
    const res = await doFetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": options.azureKey,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
        "User-Agent": "Kelik",
      },
      body: prosodySsml(String(text).slice(0, 900), { ...options, voiceName: voice }),
      signal: options.signal,
    });
    if (!res.ok) return { ok: false, voice, error: `Azure voice failed (${res.status}). Check the key and region in Settings.` };
    return { ok: true, voice, wav: Buffer.from(await res.arrayBuffer()) };
  } catch {
    return { ok: false, voice, error: "Azure voice could not be reached. Kelik used the Windows voice instead." };
  }
}

async function playWav(wav: Buffer, options: SpeakOptions): Promise<boolean> {
  const file = join(tmpdir(), `kelik-voice-${process.pid}-${Date.now()}.wav`);
  try {
    writeFileSync(file, wav);
    const script = [
      "$ErrorActionPreference = 'Stop'",
      "try {",
      `  $player = New-Object System.Media.SoundPlayer '${file.replace(/'/g, "''")}'`,
      "  $player.PlaySync()",
      "  Write-Output 'KELIK_SPOKEN:azure'",
      "} catch { Write-Output ('KELIK_SPEAK_ERROR:' + $_.Exception.Message) }",
    ].join("\n");
    return (await runPowerShell(script, options)).includes("KELIK_SPOKEN");
  } catch {
    return false;
  } finally {
    try { unlinkSync(file); } catch { /* already gone */ }
  }
}

async function speakChunkOnce(text: string, options: SpeakOptions = {}): Promise<SpeakResult> {
  const platform = options.platform ?? process.platform;
  const clean = String(text ?? "").trim();
  if (!clean) return { ok: true, engine: "windows-voice" };
  if (options.signal?.aborted) return { ok: false, engine: "stopped", error: "Stopped." };
  const wantAzure = options.engine === "azure" || (options.engine !== "windows" && Boolean(options.azureKey && options.azureRegion));
  if (wantAzure && platform === "win32") {
    const controller = new AbortController();
    currentSpeakAbort = controller;
    const onAbort = () => controller.abort();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    const azure = await azureSynthesize(clean, { ...options, signal: controller.signal })
      .finally(() => {
        options.signal?.removeEventListener("abort", onAbort);
        if (currentSpeakAbort === controller) currentSpeakAbort = null;
      });
    // Stopped while synthesizing: do NOT fall back to the
    // Windows voice and speak the sentence anyway.
    if (options.signal?.aborted) return { ok: false, engine: "stopped", error: "Stopped." };
    if (azure.ok && azure.wav && await playWav(azure.wav, options)) {
      return { ok: true, engine: "azure-neural", voice: azure.voice };
    }
    // Fall through to the Windows voice; never stay silent.
    const fallback = await speakWindows(clean, options);
    return { ...fallback, error: fallback.ok ? azure.error : fallback.error };
  }
  if (platform !== "win32") {
    return { ok: false, unavailable: true, engine: "unavailable", error: "Native speaking is Windows-only for now." };
  }
  return speakWindows(clean, options);
}

async function speakWindows(clean: string, options: SpeakOptions): Promise<SpeakResult> {
  const stdout = await runPowerShell(windowsSpeakScript(clean, options),
    { ...options, timeoutMs: options.timeoutMs ?? speechTimeoutMs(clean) });
  const spoken = stdout.match(/KELIK_SPOKEN(?::(.*))?/);
  if (spoken) return { ok: true, engine: "windows-voice", voice: (spoken[1] || "").trim() || undefined };
  const detail = (stdout.match(/KELIK_SPEAK_ERROR:(.*)/)?.[1] || "").trim();
  return { ok: false, engine: "windows-voice",
    error: detail ? `Windows voice could not speak: ${detail}` : "Windows voice could not speak. The reply is on screen." };
}

/**
 * Speak one reply, however long: sentence chunks queued in
 * order, each retried once on failure, remaining chunks still
 * spoken if one fails. Only an explicit stop ends it early.
 */
export async function speakOnce(text: string, options: SpeakOptions = {}): Promise<SpeakResult> {
  const chunks = splitSpeechChunks(text);
  if (!chunks.length) return { ok: true, engine: "windows-voice" };
  const generation = speakGeneration;
  let last: SpeakResult = { ok: true, engine: "windows-voice" };
  let spoken = 0;
  for (const chunk of chunks) {
    if (generation !== speakGeneration || options.signal?.aborted) {
      return { ok: false, engine: "stopped", error: "Stopped." };
    }
    last = await speakChunkOnce(chunk, options);
    if (!last.ok && !last.unavailable && generation === speakGeneration && !options.signal?.aborted) {
      last = await speakChunkOnce(chunk, options); // resume: one retry, never drop the rest
    }
    if (last.ok) spoken++;
    if (last.unavailable) return last;
  }
  return spoken === chunks.length ? last : { ...last, ok: spoken > 0 };
}
