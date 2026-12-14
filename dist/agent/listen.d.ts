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
export interface HeardAlternate {
    text: string;
    confidence: number;
}
/**
 * Phrases the Windows recognizer is biased toward. Short known
 * commands are exactly what free dictation mangles ("close
 * Chrome" -> "clothes chrome"), so they get their own grammar.
 * Plain words/spaces only — they are embedded in the script.
 */
export declare const KELIK_COMMAND_PHRASES: readonly string[];
/** Verbs that start a command; the rest is free dictation. */
export declare const KELIK_COMMAND_VERBS: readonly string[];
/**
 * Fix the mis-hearings Windows dictation makes on Kelik's own
 * words, so "kelic, close crome" still works. Only well-known
 * names are touched; song titles and free text pass through.
 */
export declare function normalizeHeardText(raw: string): string;
/**
 * Pick the alternate that is most likely what was meant: the
 * recognizer's confidence, plus a bonus when the words look
 * like a Kelik command (wake word, known verb/app). This is
 * what fixes "bolo kuch sunta kuch hai" when the right words
 * were the recognizer's second guess.
 */
export declare function chooseBestTranscript(alternates: HeardAlternate[]): HeardAlternate | null;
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
export {};
