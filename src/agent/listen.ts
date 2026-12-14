/**
 * Native listening for Kelik Voice (3.20.35, hearing accuracy
 * 3.20.39, command-first correction 3.20.42).
 *
 * Why this exists: the desktop app is Electron. Chromium's Web
 * Speech recognition (webkitSpeechRecognition) exists as an
 * object in Electron but has no speech service behind it — it
 * fails with a "network" error and Kelik hears nothing.
 *
 * The fix uses the speech recognizer already built into Windows
 * (System.Speech, the same engine Windows dictation uses): free,
 * offline, no key, no download.
 *
 * Hearing accuracy (Zain: "bolo kuch sunta kuch hai" / "kam kar
 * raha hai sun nhi raha"): plain DictationGrammar alone is weak
 * on short commands, app names and the wake word "Kelik", so
 * 3.20.39 also loads a Kelik command grammar (known phrases +
 * verb-then-dictation, e.g. "close Chrome", "play <song>"),
 * lowers the confidence-rejection threshold so quiet/accented
 * speech is not thrown away, returns the recognizer's
 * alternates with confidence, and picks the alternate that
 * actually looks like a Kelik command instead of blindly taking
 * the top guess. Common mis-hearings (kelic, crome, you tube)
 * are normalised. Background speech still needs the wake word
 * in the page, so hearing more does not mean acting on noise.
 *
 * macOS/Linux have no built-in command-line dictation engine, so
 * listenOnce reports native-unavailable there and the page falls
 * back to browser speech (Chrome/Edge `kelik voice-app`) or typing.
 */
import { execFile } from "node:child_process";
import {
  KELIK_COMMAND_PHRASES, KELIK_COMMAND_VERBS, chooseBestTranscript,
  correctHeardCommand, KNOWN_COMMAND_WORDS, normalizeHeardText, type HeardAlternate,
} from "./heard.js";

export {
  KELIK_COMMAND_PHRASES, KELIK_COMMAND_VERBS, chooseBestTranscript,
  correctHeardCommand, KNOWN_COMMAND_WORDS, normalizeHeardText, type HeardAlternate,
};

export interface ListenResult {
  ok: boolean;
  /** Transcript when ok. */
  text?: string;
  /** Recognizer confidence 0..1 for the chosen transcript. */
  confidence?: number;
  /** Plain-English reason when not ok. */
  error?: string;
  /** "windows-native" | "unavailable" */
  engine: string;
  /** True when the caller should fall back to browser speech. */
  unavailable?: boolean;
}

/**
 * One utterance through Windows' built-in recognizer. Tries the
 * requested culture first (en-US), then en-GB/en-IN/en-AU (closer
 * to a Pakistani accent than a random first recognizer), then any
 * installed recognizer, so a PC without the en-US speech pack
 * still hears the user.
 * Output protocol: `KELIK_ALT:<confidence>:<transcript>` lines
 * (best first), or `KELIK_ERROR:<reason>`.
 */
export function windowsListenScript(language = "en-US", mode: "full" | "simple" = "full"): string {
  const lang = /^[a-z]{2}-[A-Z]{2}$/.test(language) ? language : "en-US";
  const phrases = KELIK_COMMAND_PHRASES.map((p) => `'${p}'`).join(",");
  const verbs = KELIK_COMMAND_VERBS.map((p) => `'${p}'`).join(",");
  return [
    "$ErrorActionPreference = 'Stop'",
    "try {",
    "  Add-Type -AssemblyName System.Speech",
    "  $engine = $null",
    "  $culture = $null",
    "  try {",
    `    $culture = [System.Globalization.CultureInfo]::new('${lang}')`,
    "    $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($culture)",
    "  } catch {",
    "    $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()",
    "    if ($installed.Count -eq 0) { throw 'no-recognizer' }",
    "    $pick = $null",
    "    foreach ($want in @('en-GB','en-IN','en-AU','en-US')) {",
    "      foreach ($r in $installed) { if ($r.Culture.Name -eq $want) { $pick = $r; break } }",
    "      if ($null -ne $pick) { break }",
    "    }",
    "    if ($null -eq $pick) { $pick = $installed[0] }",
    "    $culture = $pick.Culture",
    "    $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($culture)",
    "  }",
    // Hear quiet / accented speech instead of rejecting it;
    // the wake-word gate in the page filters background noise.
    "  try { $engine.UpdateRecognizerSetting('CFGConfidenceRejectionThreshold', 10) } catch {}",
    "  try { $engine.UpdateRecognizerSetting('AdaptationOn', 1) } catch {}",
    // Known Kelik commands get their own grammar: dictation
    // alone mangles short commands and app names. Simple mode
    // skips the custom grammars entirely — the fallback if a
    // PC's recognizer rejects them, so Kelik still hears.
    ...(mode === "simple" ? [] : [
    `  $phrases = New-Object System.Speech.Recognition.Choices`,
    `  $phrases.Add([string[]]@(${phrases}))`,
    "  $phraseBuilder = New-Object System.Speech.Recognition.GrammarBuilder",
    "  $phraseBuilder.Culture = $culture",
    "  $phraseBuilder.Append($phrases)",
    "  $phraseGrammar = New-Object System.Speech.Recognition.Grammar($phraseBuilder)",
    "  $phraseGrammar.Name = 'Kelik commands'",
    "  try { $phraseGrammar.Priority = 10 } catch {}",
    "  $engine.LoadGrammar($phraseGrammar)",
    // Verb + free tail: "play Pasoori", "close Chrome",
    // "create a website for my bakery".
    `  $verbs = New-Object System.Speech.Recognition.Choices`,
    `  $verbs.Add([string[]]@(${verbs}))`,
    "  $verbBuilder = New-Object System.Speech.Recognition.GrammarBuilder",
    "  $verbBuilder.Culture = $culture",
    "  $verbBuilder.Append($verbs)",
    "  $verbBuilder.AppendDictation()",
    "  $verbGrammar = New-Object System.Speech.Recognition.Grammar($verbBuilder)",
    "  $verbGrammar.Name = 'Kelik verb commands'",
    "  try { $verbGrammar.Priority = 5 } catch {}",
    "  $engine.LoadGrammar($verbGrammar)",
    ]),
    "  $dictation = [System.Speech.Recognition.DictationGrammar]::new()",
    "  $engine.LoadGrammar($dictation)",
    "  $engine.SetInputToDefaultAudioDevice()",
    // Long initial silence = fewer recognizer restarts in the
    // always-listening loop, so Kelik is not deaf while a new
    // PowerShell/recognizer starts up between utterances.
    "  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(15)",
    "  $engine.EndSilenceTimeout = [TimeSpan]::FromSeconds(1.0)",
    "  try { $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromSeconds(1.6) } catch {}",
    "  $engine.BabbleTimeout = [TimeSpan]::FromSeconds(25)",
    "  $result = $engine.Recognize([TimeSpan]::FromSeconds(30))",
    "  $engine.Dispose()",
    "  if ($null -eq $result -or [string]::IsNullOrWhiteSpace($result.Text)) {",
    "    Write-Output 'KELIK_ERROR:no-speech'",
    "  } else {",
    "    $inv = [System.Globalization.CultureInfo]::InvariantCulture",
    "    foreach ($alt in $result.Alternates) {",
    "      if (-not [string]::IsNullOrWhiteSpace($alt.Text)) {",
    "        Write-Output ('KELIK_ALT:' + $alt.Confidence.ToString($inv) + ':' + $alt.Text)",
    "      }",
    "    }",
    "    Write-Output ('KELIK_TEXT:' + $result.Text)",
    "  }",
    "} catch {",
    "  Write-Output ('KELIK_ERROR:' + $_.Exception.Message)",
    "}",
  ].join("\n");
}

type ExecFileImpl = (
  file: string,
  args: string[],
  options: { timeout: number; windowsHide: boolean },
  callback: (error: Error | null, stdout: string, stderr: string) => void,
) => void;

const defaultExec: ExecFileImpl = (file, args, options, callback) => {
  execFile(file, args, options, (error, stdout, stderr) =>
    callback(error, String(stdout ?? ""), String(stderr ?? "")),
  );
};

function plainError(raw: string): string {
  if (raw.includes("no-speech")) {
    return "I did not hear anything. Tap the microphone and speak close to it, in English.";
  }
  if (raw.includes("no-recognizer")) {
    return "Windows speech recognition is not installed on this PC. Add it in Windows Settings, Time and language, Speech — or type below.";
  }
  if (/audio|microphone|device/i.test(raw)) {
    return "Kelik could not use the microphone. In Windows Settings, Privacy and security, Microphone, allow desktop apps to use your microphone, then tap again.";
  }
  return "Kelik could not listen on this PC. Check the microphone in Windows Settings, Privacy and security, Microphone — or type below.";
}

/** Listen for one spoken sentence using the OS recognizer. */
export function listenOnce(options: {
  platform?: string;
  language?: string;
  timeoutMs?: number;
  execFileImpl?: ExecFileImpl;
} = {}): Promise<ListenResult> {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32") {
    return Promise.resolve({
      ok: false,
      unavailable: true,
      engine: "unavailable",
      error: "Native listening is Windows-only for now.",
    });
  }
  const run = options.execFileImpl ?? defaultExec;
  const attempt = (mode: "full" | "simple"): Promise<{ result: ListenResult; rawError: string }> =>
    new Promise((resolve) => {
      // -EncodedCommand (UTF-16LE base64): the script reaches
      // PowerShell exactly as written. Passing it as a plain
      // -Command argument lets Windows command-line quoting
      // mangle $variables and quotes, and the recognizer then
      // never starts — Kelik simply does not hear.
      const encoded = Buffer.from(windowsListenScript(options.language, mode), "utf16le").toString("base64");
      run(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
        { timeout: options.timeoutMs ?? 45_000, windowsHide: true },
        (error, stdout) => {
          const lines = String(stdout ?? "").split(/\r?\n/);
          const alternates: HeardAlternate[] = [];
          for (const line of lines) {
            const m = /^KELIK_ALT:([0-9]*\.?[0-9]+):(.*)$/.exec(line);
            if (m && m[2].trim()) alternates.push({ confidence: Number(m[1]), text: m[2].trim() });
          }
          const textLine = lines.find((l) => l.startsWith("KELIK_TEXT:"));
          if (textLine && textLine.slice("KELIK_TEXT:".length).trim()) {
            alternates.push({ confidence: 0.5, text: textLine.slice("KELIK_TEXT:".length).trim() });
          }
          const best = chooseBestTranscript(alternates);
          if (best) {
            if (best.confidence <= 0.05 && !KNOWN_COMMAND_WORDS.test(best.text)) {
              resolve({ result: { ok: false, engine: "windows-native", error: plainError("no-speech") }, rawError: "no-speech" });
              return;
            }
            resolve({
              result: {
                ok: true,
                text: best.text,
                ...(alternates.length > 1 || lines.some((l) => l.startsWith("KELIK_ALT:"))
                  ? { confidence: best.confidence }
                  : {}),
                engine: "windows-native",
              },
              rawError: "",
            });
            return;
          }
          const errorLine = lines.find((l) => l.startsWith("KELIK_ERROR:"));
          const rawError = errorLine ? errorLine.slice("KELIK_ERROR:".length) : error ? error.message : "no-speech";
          resolve({
            result: { ok: false, engine: "windows-native", error: plainError(rawError) },
            rawError,
          });
        },
      );
    });
  return attempt("full").then(async (first) => {
    if (first.result.ok) return first.result;
    // No speech heard is normal in the always-listening loop.
    // Any other failure (grammar rejected, recognizer would not
    // start) retries once with plain dictation only, so one bad
    // grammar can never make Kelik deaf.
    if (first.rawError.includes("no-speech") || first.rawError.includes("no-recognizer")) {
      return first.result;
    }
    const second = await attempt("simple");
    if (second.result.ok || second.rawError.includes("no-speech")) return second.result;
    // Both failed: keep the plain-English help, and append the
    // real Windows reason so a screenshot shows the true cause.
    const detail = (second.rawError || first.rawError).trim().slice(0, 200);
    return { ...second.result, error: detail ? `${second.result.error} (Windows said: ${detail})` : second.result.error };
  });
}
