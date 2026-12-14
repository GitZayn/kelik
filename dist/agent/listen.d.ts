import { KELIK_COMMAND_PHRASES, KELIK_COMMAND_VERBS, chooseBestTranscript, correctHeardCommand, KNOWN_COMMAND_WORDS, normalizeHeardText, type HeardAlternate } from "./heard.js";
export { KELIK_COMMAND_PHRASES, KELIK_COMMAND_VERBS, chooseBestTranscript, correctHeardCommand, KNOWN_COMMAND_WORDS, normalizeHeardText, type HeardAlternate, };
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
export declare function windowsListenScript(language?: string, mode?: "full" | "simple"): string;
type ExecFileImpl = (file: string, args: string[], options: {
    timeout: number;
    windowsHide: boolean;
}, callback: (error: Error | null, stdout: string, stderr: string) => void) => void;
/** Listen for one spoken sentence using the OS recognizer. */
export declare function listenOnce(options?: {
    platform?: string;
    language?: string;
    timeoutMs?: number;
    execFileImpl?: ExecFileImpl;
}): Promise<ListenResult>;
