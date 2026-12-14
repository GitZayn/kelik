/**
 * Native speaking for Kelik Voice (3.20.42).
 *
 * Why: in the Electron desktop app, speechSynthesis often has
 * NO voices, so Kelik "replied" on screen but said nothing —
 * Zain: "reply bhi nhi dy raha". On Windows, Kelik now speaks
 * through Windows' own SAPI voice (System.Speech synthesis,
 * free/offline/no key) whenever the page voice is missing or
 * fails. The page still tries browser TTS first in Chrome/Edge.
 */
import { execFile } from "node:child_process";

export interface SpeakResult { ok: boolean; engine: string; error?: string; unavailable?: boolean }

/** PowerShell script that speaks one sentence with Windows SAPI. */
export function windowsSpeakScript(text: string, rate = 0): string {
  const safe = String(text ?? "").slice(0, 600);
  const b64 = Buffer.from(safe, "utf8").toString("base64");
  const r = Math.max(-5, Math.min(5, Math.round(rate)));
  return [
    "$ErrorActionPreference = 'Stop'",
    "try {",
    "  Add-Type -AssemblyName System.Speech",
    `  $text = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))`,
    "  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer",
    `  $synth.Rate = ${r}`,
    "  $synth.SetOutputToDefaultAudioDevice()",
    "  $synth.Speak($text)",
    "  $synth.Dispose()",
    "  Write-Output 'KELIK_SPOKEN'",
    "} catch { Write-Output ('KELIK_SPEAK_ERROR:' + $_.Exception.Message) }",
  ].join("\n");
}

type ExecFileImpl = (file: string, args: string[], options: { timeout: number; windowsHide: boolean },
  callback: (error: Error | null, stdout: string, stderr: string) => void) => void;

let currentSpeakChild: { kill: () => void } | null = null;
const defaultExec: ExecFileImpl = (file, args, options, callback) => {
  currentSpeakChild = execFile(file, args, options, (error, stdout, stderr) => {
    currentSpeakChild = null;
    callback(error, String(stdout ?? ""), String(stderr ?? ""));
  }) as unknown as { kill: () => void };
};

/** Barge-in: stop the sentence Kelik is speaking right now. */
export function stopSpeaking(): boolean {
  if (!currentSpeakChild) return false;
  try { currentSpeakChild.kill(); } catch { /* already gone */ }
  currentSpeakChild = null;
  return true;
}

/** Speak one sentence using the OS voice. Windows SAPI; 501 elsewhere. */
export function speakOnce(text: string, options: {
  platform?: string; rate?: number; timeoutMs?: number; execFileImpl?: ExecFileImpl;
} = {}): Promise<SpeakResult> {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32") {
    return Promise.resolve({ ok: false, unavailable: true, engine: "unavailable", error: "Native speaking is Windows-only for now." });
  }
  const clean = String(text ?? "").trim();
  if (!clean) return Promise.resolve({ ok: true, engine: "windows-sapi" });
  const run = options.execFileImpl ?? defaultExec;
  const encoded = Buffer.from(windowsSpeakScript(clean, options.rate), "utf16le").toString("base64");
  return new Promise((resolve) => {
    run("powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      { timeout: options.timeoutMs ?? 30_000, windowsHide: true },
      (error, stdout) => {
        if (String(stdout).includes("KELIK_SPOKEN")) resolve({ ok: true, engine: "windows-sapi" });
        else resolve({ ok: false, engine: "windows-sapi", error: "Windows voice could not speak. The reply is on screen." });
        void error;
      });
  });
}
