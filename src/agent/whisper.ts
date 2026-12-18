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
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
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
 * Hearing speed options (Zain 2026-12-18: "listening sahi nhi
 * howi, boht time ly raha hai"). Same engine, three pinned
 * models — sizes/hashes verified against the official
 * ggerganov/whisper.cpp Hugging Face repo 2026-12-18.
 * fast = tiny.en (about half the compute of base, rougher
 * Roman Urdu), balanced = base.en (default), accurate =
 * small.en (best words, slowest, ~190 MB model).
 */
export type HearingSpeed = "fast" | "balanced" | "accurate";
export const WHISPER_MODELS: Record<HearingSpeed, WhisperSpec> = {
  fast: {
    ...WHISPER_ENGINE,
    name: "Whisper tiny.en — fast hearing (offline, on this PC)",
    modelUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en-q5_1.bin",
    modelFile: "ggml-tiny.en-q5_1.bin",
    modelBytes: 32_166_155,
    modelSha256: "c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b",
  },
  balanced: WHISPER_ENGINE,
  accurate: {
    ...WHISPER_ENGINE,
    name: "Whisper small.en — accurate hearing (offline, on this PC)",
    modelUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en-q5_1.bin",
    modelFile: "ggml-small.en-q5_1.bin",
    modelBytes: 190_098_681,
    modelSha256: "bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30",
  },
};
export function whisperSpec(speed?: string): WhisperSpec {
  return WHISPER_MODELS[(speed as HearingSpeed)] ?? WHISPER_ENGINE;
}

/**
 * Encoder context for one utterance. Whisper's default audio_ctx
 * is 1500 (30 s) even for a 1 s command — the encoder runs over
 * 30 s of mostly padding, which was the biggest single slice of
 * "understanding mein time". 50 ctx frames = 1 s of audio; cover
 * the utterance plus 1 s margin, rounded up, min 256, max 1500.
 */
export function audioCtxForWav(wav: Buffer): number {
  const seconds = Math.max(0, (wav.length - 44) / 32_000);
  return Math.min(1500, Math.max(256, Math.ceil(((seconds + 1) * 50) / 64) * 64));
}

/**
 * Initial prompt: biases Whisper towards the words Kelik
 * commands actually contain, so "Kelik" and "Pasoori" are
 * heard as themselves instead of near-miss English.
 */
export const WHISPER_PROMPT =
  "Kelik, close Chrome, open Chrome, play Pasoori, play a song on YouTube, " +
  "open Notepad and type hello, create a website, search, click, scroll, " +
  "move the mouse, settings, help, stop listening, Chrome band karo, Pasoori chalao, "
  + "Vercel kholo, kelik project kholo, gana chalao, gana badlo, website banao, "
  + "mujhe batao, kya haal hai, shukriya, ruk jao, phir se bolo, awaz band karo.";

/** Shorter bias prompt for interim partials: fewer decoder
 *  prompt tokens on every partial, core command words kept. */
export const WHISPER_PROMPT_PARTIAL =
  "Kelik, open Chrome, close Chrome, play Pasoori, YouTube, website banao, " +
  "Pasoori chalao, Chrome band karo, awaz band karo, ruk jao, shukriya.";

export interface WhisperPaths {
  dir: string;
  engineDir: string;
  exe: string;
  /** Persistent server binary, shipped in the same official zip. */
  serverExe: string;
  model: string;
  zip: string;
}

export function whisperPaths(dir: string, spec: WhisperSpec = WHISPER_ENGINE): WhisperPaths {
  const engineDir = join(dir, "engine");
  return {
    dir,
    engineDir,
    exe: join(engineDir, "Release", "whisper-cli.exe"),
    serverExe: join(engineDir, "Release", "whisper-server.exe"),
    model: join(dir, spec.modelFile),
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

export interface WhisperSpec {
  name: string; build: string; binaryUrl: string; binaryBytes: number;
  binarySha256: string; modelUrl: string; modelFile: string;
  modelBytes: number; modelSha256: string;
}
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
  const paths = whisperPaths(dir, spec);
  const installed =
    existsSync(paths.exe) &&
    existsSync(paths.model) &&
    statSync(paths.model).size === spec.modelBytes;
  return {
    available: true,
    installed,
    engine: "whisper",
    label: spec.name,
    downloadMb: Math.round((spec.binaryBytes + spec.modelBytes) / 1_000_000),
    detail: installed
      ? "Whisper is installed on this PC and listens offline."
      : `First run downloads about ${Math.round((spec.binaryBytes + spec.modelBytes) / 1_000_000)} MB once, then Kelik hears offline.`,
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
  const paths = whisperPaths(dir, spec);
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
  /** Internal: persistent server or one-shot CLI fallback. */
  via?: "server" | "cli";
}

/* ------------------------------------------------------------------ */
/* Persistent whisper-server (hearing latency, Zain picked "2": tez   */
/* sunna). Before: every utterance spawned whisper-cli and reloaded   */
/* the 59.7 MB model from disk. Now whisper-server.exe (already in    */
/* the same official zip — no extra download) stays running with the  */
/* model loaded; each utterance is one localhost POST. Bound to       */
/* 127.0.0.1 on a random free port, audio never leaves the PC. Any    */
/* server failure falls back to the one-shot CLI for that same        */
/* utterance, so hearing never gets worse than before.                */
/* ------------------------------------------------------------------ */

type SpawnImpl = (
  file: string,
  args: string[],
  options: { windowsHide: boolean; stdio: "ignore" },
) => ChildProcess;

type ServerFetchImpl = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: Buffer; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

interface RunningServer {
  dir: string;
  modelFile: string;
  port: number;
  child: ChildProcess;
  ready: Promise<boolean>;
}

let running: RunningServer | null = null;
let serverBrokenUntil = 0;
let requestQueue: Promise<unknown> = Promise.resolve();
let queueBusy = false;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => (port ? resolve(port) : reject(new Error("no free port"))));
    });
  });
}

async function waitReady(port: number, child: ChildProcess, fetchImpl: ServerFetchImpl): Promise<boolean> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.killed) return false;
    try {
      const res = await fetchImpl(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(1_500),
      });
      if (res.status > 0) return true; // any HTTP answer = model loaded, listening
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  return false;
}

function startServer(
  dir: string,
  spawnImpl: SpawnImpl,
  fetchImpl: ServerFetchImpl,
  spec: WhisperSpec = WHISPER_ENGINE,
): Promise<RunningServer | null> {
  if (running && running.dir === dir && running.modelFile === spec.modelFile && running.child.exitCode === null) {
    return running.ready.then((ok) => (ok ? running : null));
  }
  if (Date.now() < serverBrokenUntil) return Promise.resolve(null);
  if (running && running.child.exitCode === null) { try { running.child.kill(); } catch { /* switch model */ } running = null; }
  const paths = whisperPaths(dir, spec);
  if (!existsSync(paths.serverExe)) return Promise.resolve(null);
  return freePort().then((port) => {
    const child = spawnImpl(
      paths.serverExe,
      [
        "-m", paths.model,
        "--host", "127.0.0.1",
        "--port", String(port),
        "-l", "en",
        "-t", String(Math.max(2, Math.min(8, (cpus()?.length || 4) - 1))),
        "-bs", "1", "-bo", "1", "-nf", "-sns",
        "--prompt", WHISPER_PROMPT,
      ],
      { windowsHide: true, stdio: "ignore" },
    );
    const server: RunningServer = { dir, modelFile: spec.modelFile, port, child, ready: Promise.resolve(false) };
    server.ready = waitReady(port, child, fetchImpl).then((ok) => {
      if (!ok) {
        serverBrokenUntil = Date.now() + 60_000;
        try { child.kill(); } catch { /* already gone */ }
        if (running === server) running = null;
      }
      return ok;
    });
    child.once("exit", () => { if (running === server) running = null; });
    running = server;
    return server.ready.then((ok) => (ok ? server : null));
  }).catch(() => {
    serverBrokenUntil = Date.now() + 60_000;
    return null;
  });
}

/** Warm the persistent server (call when a voice call starts). */
export async function warmWhisperServer(dir: string, platform: string = process.platform, spec: WhisperSpec = WHISPER_ENGINE): Promise<boolean> {
  if (platform !== "win32") return false;
  const status = engineStatus(dir, platform, spec);
  if (!status.installed) return false;
  const server = await startServer(dir, spawn as SpawnImpl, fetch as unknown as ServerFetchImpl, spec);
  return server !== null;
}

/** Stop the persistent server (app shutdown / tests). */
export function stopWhisperServer(): void {
  if (running) {
    try { running.child.kill(); } catch { /* already gone */ }
    running = null;
  }
  serverBrokenUntil = 0;
}

function inferenceBody(wav: Buffer, partial = false): { body: Buffer; contentType: string } {
  const boundary = `kelik-${randomBytes(12).toString("hex")}`;
  const field = (name: string, value: string) =>
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`);
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="utterance.wav"\r\n` +
      `Content-Type: audio/wav\r\n\r\n`,
    ),
    wav,
    Buffer.from("\r\n"),
    field("response_format", "json"),
    field("temperature", "0.0"),
    field("temperature_inc", "0.0"),
    field("beam_size", "1"),
    field("best_of", "1"),
    field("language", "en"),
    field("audio_ctx", String(audioCtxForWav(wav))),
    field("token_timestamps", "false"),
    field("no_timestamps", "true"),
    field("suppress_nst", "true"),
    field("max_context", "0"),
    field("prompt", partial ? WHISPER_PROMPT_PARTIAL : WHISPER_PROMPT),
    Buffer.from(`--${boundary}--\r\n`),
  ]);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

async function transcribeViaServer(
  dir: string,
  wav: Buffer,
  timeoutMs: number,
  spawnImpl: SpawnImpl,
  fetchImpl: ServerFetchImpl,
  spec: WhisperSpec = WHISPER_ENGINE,
  partial = false,
): Promise<string | null> {
  const server = await startServer(dir, spawnImpl, fetchImpl, spec);
  if (!server) return null;
  const { body, contentType } = inferenceBody(wav, partial);
  try {
    const res = await fetchImpl(`http://127.0.0.1:${server.port}/inference`, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`whisper-server HTTP ${res.status}`);
    const parsed = JSON.parse(await res.text()) as { text?: string };
    return typeof parsed.text === "string" ? parsed.text : null;
  } catch {
    // Server died or hung: kill it, cool down, caller falls back to CLI.
    serverBrokenUntil = Date.now() + 60_000;
    try { server.child.kill(); } catch { /* already gone */ }
    if (running === server) running = null;
    return null;
  }
}

export interface TranscribeOptions {
  platform?: string;
  execImpl?: ExecImpl;
  timeoutMs?: number;
  /** Test seams for the persistent server. */
  spawnImpl?: SpawnImpl;
  serverFetchImpl?: ServerFetchImpl;
  /** Force the one-shot CLI path (benchmarks, diagnostics). */
  forceCli?: boolean;
  /** Interim partial: dropped instantly if the model is busy,
   *  so a partial can never delay the final transcript. */
  partial?: boolean;
  /** Hearing speed model (fast tiny / balanced base / accurate small). */
  spec?: WhisperSpec;
}

/**
 * Transcribe one 16 kHz mono WAV utterance, fully offline.
 * Persistent whisper-server first (model stays loaded); any
 * failure falls back to the one-shot whisper-cli for the same
 * utterance.
 */
export async function transcribeWav(
  dir: string,
  wav: Buffer,
  options: TranscribeOptions = {},
): Promise<TranscribeResult> {
  const platform = options.platform ?? process.platform;
  const spec = options.spec ?? WHISPER_ENGINE;
  const status = engineStatus(dir, platform, spec);
  const usableWav = wav && wav.length >= 44 && wav.toString("ascii", 0, 4) === "RIFF";
  // Injected execImpl (tests) or forceCli keeps the exact old path.
  if (status.installed && usableWav && !options.execImpl && !options.forceCli) {
    const startedAt = Date.now();
    // Serialize: one model, one utterance at a time, in order.
    const run = () =>
      transcribeViaServer(
        dir, wav, options.timeoutMs ?? 30_000,
        options.spawnImpl ?? (spawn as SpawnImpl),
        options.serverFetchImpl ?? (fetch as unknown as ServerFetchImpl),
        spec, !!options.partial,
      );
    if (options.partial && queueBusy) {
      return { ok: false, engine: "whisper", via: "server", error: "partial skipped (busy)", ms: 0 };
    }
    queueBusy = true;
    const queued = requestQueue.then(run, run);
    requestQueue = queued.catch(() => undefined).then(() => { queueBusy = false; });
    const raw = await queued;
    if (raw !== null) {
      const text = correctHeardCommand(parseWhisperOutput(raw));
      if (text) return { ok: true, text, engine: "whisper", via: "server", ms: Date.now() - startedAt };
      return {
        ok: false, engine: "whisper", via: "server",
        error: "I did not hear anything. Speak close to the microphone.",
      };
    }
    // Server unavailable/failed: fall through to CLI below.
  }
  const result = await transcribeViaCli(dir, wav, options);
  return { ...result, via: result.via ?? "cli" };
}

/** One-shot whisper-cli: spawns a process and reloads the model. */
function transcribeViaCli(
  dir: string,
  wav: Buffer,
  options: TranscribeOptions = {},
): Promise<TranscribeResult> {
  const platform = options.platform ?? process.platform;
  const spec = options.spec ?? WHISPER_ENGINE;
  const status = engineStatus(dir, platform, spec);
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
  const paths = whisperPaths(dir, spec);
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
        "-bs", "1", "-bo", "1", "-nf", "-sns",
        "-ac", String(audioCtxForWav(wav)),
        "-t", String(Math.max(2, Math.min(8, (cpus()?.length || 4) - 1))),
        "--prompt", options.partial ? WHISPER_PROMPT_PARTIAL : WHISPER_PROMPT,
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
