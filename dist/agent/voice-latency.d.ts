/** Low-latency voice helpers: pure, benchmarkable, no execution. */
export declare const VOICE_LATENCY: {
    readonly frameMs: 21;
    readonly preRollFrames: 8;
    readonly firstPartialMs: 250;
    readonly partialEveryMs: 350;
    readonly minNewLoudMs: 180;
    readonly preTranscribeSilenceMs: 150;
    readonly endpointCompleteMs: 450;
    readonly endpointCommandMs: 400;
    readonly endpointShortMs: 550;
    readonly endpointDefaultMs: 750;
    readonly endpointConnectorMs: 1100;
    readonly firstTtsChunkChars: 120;
    readonly ttsChunkChars: 220;
};
export declare function endpointMsFor(partial: string, speechMs: number): number;
export type ProvisionalIntent = {
    intent: "stop" | "open" | "play" | "search" | "website" | "pc" | "question" | "risky" | "unknown";
    route: "mini" | "brain" | "guarded";
    provisional: true;
    execute: false;
    safePreparation: boolean;
};
/** Early intent on a partial: preparation only, never execution. */
export declare function provisionalIntent(text: string): ProvisionalIntent;
/** First TTS segment is short so audio starts sooner; rest stays 220. */
export declare function splitSpeakSegments(text: string): string[];
export declare function percentile(values: number[], p: number): number;
