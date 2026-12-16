export interface SpeakResult {
    ok: boolean;
    engine: string;
    voice?: string;
    error?: string;
    unavailable?: boolean;
}
export interface VoiceInfo {
    name: string;
    culture?: string;
    gender?: string;
    age?: string;
}
export interface SpeakOptions {
    platform?: string;
    /** Speaking speed multiplier, 1 = normal. Natural default 0.96. */
    rate?: number;
    /** Pitch multiplier, 1 = normal. */
    pitch?: number;
    /** Exact installed voice name the user picked in Settings. */
    voiceName?: string;
    /** BCP-47 language, e.g. en-GB, ur-PK. */
    language?: string;
    /** "auto" (Azure if keyed, else Windows), "windows", "azure". */
    engine?: string;
    azureKey?: string;
    azureRegion?: string;
    azureVoice?: string;
    timeoutMs?: number;
    execFileImpl?: ExecFileImpl;
    fetchImpl?: typeof fetch;
    /** Stop button: abort synthesis; never fall back to another voice. */
    signal?: AbortSignal;
}
/**
 * How natural a voice sounds, higher is better. Neural/natural
 * voices first; the old flat SAPI voices last. Language match
 * matters most after naturalness, so Urdu replies get an Urdu
 * voice when one is installed.
 */
export declare function rankVoice(voice: VoiceInfo, language?: string): number;
export declare function pickBestVoice(voices: VoiceInfo[], language?: string, preferred?: string): VoiceInfo | undefined;
/**
 * SSML with human prosody: a breath between sentences, a short
 * pause at commas, gentle rate/pitch. This is most of what makes
 * the same voice stop sounding like a robot reading a list.
 */
export declare function prosodySsml(text: string, options?: {
    rate?: number;
    pitch?: number;
    language?: string;
    voiceName?: string;
}): string;
/** Name fragments, best first, for the in-script voice pick. */
export declare const NATURAL_VOICE_PATTERNS: string[];
/** PowerShell script that speaks with the best Windows voice. */
export declare function windowsSpeakScript(text: string, rateOrOptions?: number | SpeakOptions): string;
/** PowerShell script listing installed Windows voices as JSON lines. */
export declare function windowsVoicesScript(): string;
export declare function parseVoicesOutput(stdout: string): VoiceInfo[];
type ExecFileImpl = (file: string, args: string[], options: {
    timeout: number;
    windowsHide: boolean;
}, callback: (error: Error | null, stdout: string, stderr: string) => void) => void;
/** Barge-in: stop the sentence Kelik is speaking right now. */
export declare function stopSpeaking(): boolean;
/** Installed Windows voices, most natural first. Empty elsewhere. */
export declare function listVoices(options?: SpeakOptions): Promise<VoiceInfo[]>;
/** Default Azure neural voice for a language. */
export declare function azureVoiceFor(language?: string, chosen?: string): string;
/**
 * Azure neural TTS with the user's own key. Returns the WAV;
 * playback is the caller's job. Never logs or returns the key.
 */
export declare function azureSynthesize(text: string, options: SpeakOptions): Promise<{
    ok: boolean;
    wav?: Buffer;
    voice: string;
    error?: string;
}>;
/** Speak one reply: Azure neural if keyed/chosen, else best Windows voice. */
export declare function speakOnce(text: string, options?: SpeakOptions): Promise<SpeakResult>;
export {};
