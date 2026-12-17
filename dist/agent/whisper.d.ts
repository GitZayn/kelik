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
import { type ChildProcess } from "node:child_process";
/** Pinned official downloads (verified 2026-12-14). */
export declare const WHISPER_ENGINE: {
    readonly name: "Whisper base.en (offline, on this PC)";
    readonly build: "whisper.cpp b5907";
    readonly binaryUrl: "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip";
    readonly binaryBytes: 9168428;
    readonly binarySha256: "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b";
    readonly modelUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin";
    readonly modelFile: "ggml-base.en-q5_1.bin";
    readonly modelBytes: 59721011;
    readonly modelSha256: "4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f";
};
export declare const WHISPER_DOWNLOAD_MB: number;
/**
 * Initial prompt: biases Whisper towards the words Kelik
 * commands actually contain, so "Kelik" and "Pasoori" are
 * heard as themselves instead of near-miss English.
 */
export declare const WHISPER_PROMPT: string;
export interface WhisperPaths {
    dir: string;
    engineDir: string;
    exe: string;
    /** Persistent server binary, shipped in the same official zip. */
    serverExe: string;
    model: string;
    zip: string;
}
export declare function whisperPaths(dir: string): WhisperPaths;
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
export declare function engineStatus(dir: string, platform?: string, spec?: WhisperSpec): EngineStatus;
type FetchImpl = (url: string) => Promise<{
    ok: boolean;
    status: number;
    headers: {
        get(name: string): string | null;
    };
    body: {
        getReader(): {
            read(): Promise<{
                done: boolean;
                value?: Uint8Array;
            }>;
        };
    } | null;
    arrayBuffer(): Promise<ArrayBuffer>;
}>;
type ExecImpl = (file: string, args: string[], options: {
    timeout: number;
    windowsHide: boolean;
}, callback: (error: Error | null, stdout: string, stderr: string) => void) => void;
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
export declare function installWhisperEngine(dir: string, options?: {
    platform?: string;
    fetchImpl?: FetchImpl;
    execImpl?: ExecImpl;
    onProgress?: (p: InstallProgress) => void;
    spec?: WhisperSpec;
}): Promise<EngineStatus>;
/** Clean whisper-cli stdout into one spoken sentence. */
export declare function parseWhisperOutput(stdout: string): string;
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
type SpawnImpl = (file: string, args: string[], options: {
    windowsHide: boolean;
    stdio: "ignore";
}) => ChildProcess;
type ServerFetchImpl = (url: string, init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: Buffer;
    signal?: AbortSignal;
}) => Promise<{
    ok: boolean;
    status: number;
    text(): Promise<string>;
}>;
/** Warm the persistent server (call when a voice call starts). */
export declare function warmWhisperServer(dir: string, platform?: string): Promise<boolean>;
/** Stop the persistent server (app shutdown / tests). */
export declare function stopWhisperServer(): void;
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
}
/**
 * Transcribe one 16 kHz mono WAV utterance, fully offline.
 * Persistent whisper-server first (model stays loaded); any
 * failure falls back to the one-shot whisper-cli for the same
 * utterance.
 */
export declare function transcribeWav(dir: string, wav: Buffer, options?: TranscribeOptions): Promise<TranscribeResult>;
/** Read a WAV file the page saved, for tests and diagnostics. */
export declare function readWavFile(path: string): Buffer;
export {};
