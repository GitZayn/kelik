/**
 * Kelik hearing engine (3.20.43) — a genuinely better ear.
 *
 * Why this exists: Zain's Windows PC kept mis-hearing commands
 * through Windows' built-in System.Speech recognizer across
 * 3.20.39, 3.20.40, 3.20.41 and 3.20.42 ("nhi sun raha sahi").
 * Grammar tweaks and mis-hearing correction could not fix an
 * engine that hears the wrong words in the first place, so
 * 3.20.43 changes the approach instead of tweaking again:
 *
 * Kelik now listens with Whisper (whisper.cpp, base.en model,
 * 5-bit quantized) running entirely on the user's own PC.
 * The voice page captures the microphone, cuts one spoken
 * sentence, and the local server transcribes it offline.
 * No key, no account, no voice leaves the computer.
 *
 * Size honesty: nothing Whisper-related ships in the installer
 * (it stays the same size). On first run Kelik downloads the
 * official whisper.cpp Windows build (9.2 MB) and the base.en
 * quantized model (59.7 MB) — about 69 MB once, with progress
 * on screen — verifies both SHA-256 hashes, caches them in the
 * app data folder, and works offline after that. If the
 * download or the engine fails, Kelik falls back to the old
 * Windows recognizer and says so on screen; it never pretends
 * the new engine is listening when it is not.
 */
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cpus } from "node:os";
import { correctHeardCommand } from "./heard.js";

/** Pinned official downloads (verified 2026-12-14). */
export const WHISPER_ENGINE = {
  name: "Whisper base.en (offline, on this PC)",
  build: "whisper.cpp b5907",
  binaryUrl:
    "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip",
  binaryBytes: 9_168_428,
  binarySha256: "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b",
  modelUrl:
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin",
  modelFile: "ggml-base.en-q5_1.bin",
  modelBytes: 59_721_011,
  modelSha256: "4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f",
} as const;

export const WHISPER_DOWNLOAD_MB = Math.round(
  (WHISPER_ENGINE.binaryBytes + WHISPER_ENGINE.modelBytes) / 1_000_000,
);

/**
 * Initial prompt: biases Whisper towards the words Kelik
 * commands actually contain, so "Kelik" and "Pasoori" are
 * heard as themselves instead of near-miss English.
 */
export const WHISPER_PROMPT =
  "Kelik, close Chrome, open Chrome, play Pasoori, play a song on YouTube, " +
  "open Notepad and type hello, create a website, search, click, scroll, " +
  "move the mouse, settings, help, stop listening, Chrome band karo, Pasoori chalao.";

export interface WhisperPaths {
  dir: string;
  engineDir: string;
  exe: string;
  model: string;
  zip: string;
}

export function whisperPaths(dir: string): WhisperPaths {
  const engineDir = join(dir, "engine");
  return {
    dir,
    engineDir,
    exe: join(engineDir, "Release", "whisper-cli.exe"),
    model: join(dir, WHISPER_ENGINE.modelFile),
    zip: join(dir, "whisper-bin-x64.zip"),
  };
}

export interface EngineStatus {
  /** True when this PC can use the Whisper engine at all. */
  available: boolean;
  installed: boolean;
  engine: "whisper" | "unavailable";
  label: string;
  downloadMb: number;
  detail: string;
}

export type WhisperSpec = typeof WHISPER_ENGINE;
export function engineStatus(dir: string, platform: string = process.platform, spec: WhisperSpec = WHISPER_ENGINE): EngineStatus {
  if (platform !== "win32") {
    return {
      available: false,
      installed: false,
      engine: "unavailable",
      label: "Browser / Windows fallback",
      downloadMb: WHISPER_DOWNLOAD_MB,
      detail: "The offline Whisper hearing engine is Windows-only for now.",
    };
  }
  const paths = whisperPaths(dir);
  const installed =
    existsSync(paths.exe) &&
    existsSync(paths.model) &&
    statSync(paths.model).size === spec.modelBytes;
  return {
    available: true,
    installed,
    engine: "whisper",
    label: WHISPER_ENGINE.name,
    downloadMb: WHISPER_DOWNLOAD_MB,
    detail: installed
      ? "Whisper is installed on this PC and listens offline."
      : `First run downloads about ${WHISPER_DOWNLOAD_MB} MB once, then Kelik hears offline.`,
  };
}

type FetchImpl = (url: string) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  body: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> } } | null;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

type ExecImpl = (
  file: string,
  args: string[],
  options: { timeout: number; windowsHide: boolean },
  callback: (error: Error | null, stdout: string, stderr: string) => void,
) => void;

const defaultExec: ExecImpl = (file, args, options, callback) => {
  execFile(file, args, options, (error, stdout, stderr) =>
    callback(error, String(stdout ?? ""), String(stderr ?? "")),
  );
};

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function download(
  url: string,
  expectedBytes: number,
  expectedSha256: string,
  fetchImpl: FetchImpl,
  onBytes: (received: number) => void,
): Promise<Buffer> {
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`download failed (HTTP ${res.status})`);
  const chunks: Buffer[] = [];
  let received = 0;
  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.length) {
        chunks.push(Buffer.from(value));
        received += value.length;
        onBytes(received);
      }
    }
  } else {
    const buf = Buffer.from(await res.arrayBuffer());
    chunks.push(buf);
    received = buf.length;
    onBytes(received);
  }
  const bytes = Buffer.concat(chunks);
  if (bytes.length !== expectedBytes) {
    throw new Error(`download was ${bytes.length} bytes, expected ${expectedBytes} — not using it`);
  }
  if (sha256(bytes) !== expectedSha256) {
    throw new Error("download did not match its safety hash — not using it");
  }
  return bytes;
}

export interface InstallProgress {
  phase: "binary" | "model" | "unpack" | "done";
  /** 0..100 across the whole first-run download. */
  percent: number;
  message: string;
}

/**
 * First-run install: download + verify + unpack into `dir`.
 * Safe to call again — an installed engine returns at once.
 */
export async function installWhisperEngine(
  dir: string,
  options: {
    platform?: string;
    fetchImpl?: FetchImpl;
    execImpl?: ExecImpl;
    onProgress?: (p: InstallProgress) => void;
    spec?: WhisperSpec;
  } = {},
): Promise<EngineStatus> {
  const platform = options.platform ?? process.platform;
  const spec = options.spec ?? WHISPER_ENGINE;
  const before = engineStatus(dir, platform, spec);
  if (!before.available || before.installed) return before;
  const fetchImpl = options.fetchImpl ?? ((url: string) => fetch(url) as unknown as ReturnType<FetchImpl>);
  const run = options.execImpl ?? defaultExec;
  const progress = options.onProgress ?? (() => undefined);
  const total = spec.binaryBytes + spec.modelBytes;
  const paths = whisperPaths(dir);
  mkdirSync(dir, { recursive: true });

  progress({ phase: "binary", percent: 0, message: "Downloading Kelik hearing engine…" });
  const zip = await download(
    spec.binaryUrl,
    spec.binaryBytes,
    spec.binarySha256,
    fetchImpl,
    (received) =>
      progress({
        phase: "binary",
        percent: Math.floor((received / total) * 100),
        message: "Downloading Kelik hearing engine…",
      }),
  );
  writeFileSync(paths.zip, zip);

  progress({
    phase: "model",
    percent: Math.floor((spec.binaryBytes / total) * 100),
    message: "Downloading Kelik hearing model…",
  });
  const model = await download(
    spec.modelUrl,
    spec.modelBytes,
    spec.modelSha256,
    fetchImpl,
    (received) =>
      progress({
        phase: "model",
        percent: Math.floor(((spec.binaryBytes + received) / total) * 100),
        message: "Downloading Kelik hearing model…",
      }),
  );
  writeFileSync(paths.model, model);

  progress({ phase: "unpack", percent: 99, message: "Setting up Kelik hearing…" });
  mkdirSync(paths.engineDir, { recursive: true });
  await new Promise<void>((resolve, reject) => {
    const [file, args] =
      platform === "win32"
        ? [
            "powershell.exe",
            [
              "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
              "-Command",
              `Expand-Archive -LiteralPath '${paths.zip.replace(/'/g, "''")}' -DestinationPath '${paths.engineDir.replace(/'/g, "''")}' -Force`,
            ],
          ]
        : ["unzip", ["-o", paths.zip, "-d", paths.engineDir]];
    run(file, args, { timeout: 120_000, windowsHide: true }, (error) =>
      error ? reject(new Error("Kelik hearing engine could not be unpacked on this PC.")) : resolve(),
    );
  });
  try { rmSync(paths.zip, { force: true }); } catch { /* keep the zip; harmless */ }

  const after = engineStatus(dir, platform, spec);
  if (!after.installed) {
    throw new Error("Kelik hearing engine downloaded but did not set up correctly on this PC.");
  }
  progress({ phase: "done", percent: 100, message: "Kelik hearing is ready." });
  return after;
}

/** Clean whisper-cli stdout into one spoken sentence. */
export function parseWhisperOutput(stdout: string): string {
  return String(stdout ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\[[^\]]*\]\s*/, "").trim())
    .filter((line) => line && !/^\[(BLANK_AUDIO|SILENCE|MUSIC|NOISE)/i.test(line))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface TranscribeResult {
  ok: boolean;
  text?: string;
  engine: "whisper" | "unavailable";
  error?: string;
  unavailable?: boolean;
  /** Internal timing for latency checks; never user-facing. */
  ms?: number;
}

/** Transcribe one 16 kHz mono WAV utterance, fully offline. */
export function transcribeWav(
  dir: string,
  wav: Buffer,
  options: { platform?: string; execImpl?: ExecImpl; timeoutMs?: number } = {},
): Promise<TranscribeResult> {
  const platform = options.platform ?? process.platform;
  const status = engineStatus(dir, platform);
  if (!status.available || !status.installed) {
    return Promise.resolve({
      ok: false,
      unavailable: true,
      engine: "unavailable",
      error: status.installed ? status.detail : "Kelik hearing engine is not installed yet.",
    });
  }
  if (!wav || wav.length < 44 || wav.toString("ascii", 0, 4) !== "RIFF") {
    return Promise.resolve({ ok: false, engine: "whisper", error: "That audio could not be read. Speak again." });
  }
  const paths = whisperPaths(dir);
  const tmpDir = join(dir, "tmp");
  mkdirSync(tmpDir, { recursive: true });
  const wavPath = join(tmpDir, `utterance-${randomBytes(6).toString("hex")}.wav`);
  writeFileSync(wavPath, wav);
  const run = options.execImpl ?? defaultExec;
  const startedAt = Date.now();
  return new Promise((resolve) => {
    run(
      paths.exe,
      [
        "-m", paths.model,
        "-f", wavPath,
        "-l", "en",
        "-nt", "-np",
        // Hearing latency (Zain: "hearing main time ly raha
        // hai"): greedy decode instead of beam search, no
        // temperature-fallback retries, use the PC's cores.
        // Same base.en model and accuracy class, much sooner.
        "-bs", "1", "-bo", "1", "-nf",
        "-t", String(Math.max(2, Math.min(8, (cpus()?.length || 4) - 1))),
        "--prompt", WHISPER_PROMPT,
      ],
      { timeout: options.timeoutMs ?? 30_000, windowsHide: true },
      (error, stdout) => {
        try { rmSync(wavPath, { force: true }); } catch { /* temp file */ }
        const text = correctHeardCommand(parseWhisperOutput(stdout));
        if (text) {
          resolve({ ok: true, text, engine: "whisper", ms: Date.now() - startedAt });
          return;
        }
        resolve({
          ok: false,
          engine: "whisper",
          error: error
            ? "Kelik hearing engine could not transcribe that. Speak again, close to the microphone."
            : "I did not hear anything. Speak close to the microphone.",
        });
      },
    );
  });
}

/** Read a WAV file the page saved, for tests and diagnostics. */
export function readWavFile(path: string): Buffer {
  return readFileSync(path);
}
