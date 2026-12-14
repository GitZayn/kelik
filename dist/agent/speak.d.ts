export interface SpeakResult {
    ok: boolean;
    engine: string;
    error?: string;
    unavailable?: boolean;
}
/** PowerShell script that speaks one sentence with Windows SAPI. */
export declare function windowsSpeakScript(text: string, rate?: number): string;
type ExecFileImpl = (file: string, args: string[], options: {
    timeout: number;
    windowsHide: boolean;
}, callback: (error: Error | null, stdout: string, stderr: string) => void) => void;
/** Barge-in: stop the sentence Kelik is speaking right now. */
export declare function stopSpeaking(): boolean;
/** Speak one sentence using the OS voice. Windows SAPI; 501 elsewhere. */
export declare function speakOnce(text: string, options?: {
    platform?: string;
    rate?: number;
    timeoutMs?: number;
    execFileImpl?: ExecFileImpl;
}): Promise<SpeakResult>;
export {};
