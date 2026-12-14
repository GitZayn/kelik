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
}
/** Transcribe one 16 kHz mono WAV utterance, fully offline. */
export declare function transcribeWav(dir: string, wav: Buffer, options?: {
    platform?: string;
    execImpl?: ExecImpl;
    timeoutMs?: number;
}): Promise<TranscribeResult>;
/** Read a WAV file the page saved, for tests and diagnostics. */
export declare function readWavFile(path: string): Buffer;
export {};
