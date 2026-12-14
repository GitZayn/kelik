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
export declare function windowsListenScript(language?: string): string;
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
