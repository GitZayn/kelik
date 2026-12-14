/**
 * Native listening for Kelik Voice (3.20.35).
 *
 * Why this exists: the desktop app is Electron. Chromium's Web
 * Speech recognition (webkitSpeechRecognition) exists as an
 * object in Electron but has no speech service behind it — it
 * fails with a "network" error and Kelik hears nothing. That was
 * the real "voice not hearing" bug.
 *
 * The fix uses the speech recognizer already built into Windows
 * (System.Speech, the same engine Windows dictation uses): free,
 * offline, no key, no download. Kelik runs it only when the user
 * taps the microphone, for one utterance, then it exits.
 *
 * macOS/Linux have no built-in command-line dictation engine, so
 * listenOnce reports native-unavailable there and the page falls
 * back to browser speech (Chrome/Edge `kelik voice-app`) or typing.
 */
import { execFile } from "node:child_process";

export interface ListenResult {
  ok: boolean;
  /** Transcript when ok. */
  text?: string;
  /** Plain-English reason when not ok. */
  error?: string;
  /** "windows-native" | "unavailable" */
  engine: string;
  /** True when the caller should fall back to browser speech. */
  unavailable?: boolean;
}

/**
 * One utterance through Windows' built-in recognizer. Tries the
 * requested culture first (en-US), then any installed recognizer,
 * so a PC without the en-US speech pack still hears the user.
 * Output protocol: one line `KELIK_TEXT:<transcript>` or
 * `KELIK_ERROR:<reason>`.
 */
export function windowsListenScript(language = "en-US"): string {
  const lang = /^[a-z]{2}-[A-Z]{2}$/.test(language) ? language : "en-US";
  return [
    "$ErrorActionPreference = 'Stop'",
    "try {",
    "  Add-Type -AssemblyName System.Speech",
    "  $engine = $null",
    "  try {",
    `    $culture = [System.Globalization.CultureInfo]::new('${lang}')`,
    "    $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($culture)",
    "  } catch {",
    "    $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()",
    "    if ($installed.Count -eq 0) { throw 'no-recognizer' }",
    "    $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($installed[0].Culture)",
    "  }",
    "  $grammar = [System.Speech.Recognition.DictationGrammar]::new()",
    "  $engine.LoadGrammar($grammar)",
    "  $engine.SetInputToDefaultAudioDevice()",
    "  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(8)",
    "  $engine.EndSilenceTimeout = [TimeSpan]::FromSeconds(1.2)",
    "  $engine.BabbleTimeout = [TimeSpan]::FromSeconds(20)",
    "  $result = $engine.Recognize([TimeSpan]::FromSeconds(25))",
    "  $engine.Dispose()",
    "  if ($null -eq $result -or [string]::IsNullOrWhiteSpace($result.Text)) {",
    "    Write-Output 'KELIK_ERROR:no-speech'",
    "  } else {",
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
  return new Promise((resolve) => {
    run(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        windowsListenScript(options.language),
      ],
      { timeout: options.timeoutMs ?? 35_000, windowsHide: true },
      (error, stdout) => {
        const lines = String(stdout ?? "").split(/\r?\n/);
        const textLine = lines.find((l) => l.startsWith("KELIK_TEXT:"));
        if (textLine && textLine.slice("KELIK_TEXT:".length).trim()) {
          resolve({ ok: true, text: textLine.slice("KELIK_TEXT:".length).trim(), engine: "windows-native" });
          return;
        }
        const errorLine = lines.find((l) => l.startsWith("KELIK_ERROR:"));
        if (errorLine) {
          resolve({ ok: false, engine: "windows-native", error: plainError(errorLine.slice("KELIK_ERROR:".length)) });
          return;
        }
        resolve({
          ok: false,
          engine: "windows-native",
          error: plainError(error ? error.message : "no-speech"),
        });
      },
    );
  });
}
