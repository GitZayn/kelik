/** Low-latency voice helpers: pure, benchmarkable, no execution. */
export declare const VOICE_LATENCY: {
    readonly frameMs: 21;
    readonly preRollFrames: 8;
    readonly firstPartialMs: 450;
    readonly partialEveryMs: 550;
    readonly minNewLoudMs: 250;
    readonly endpointCompleteMs: 800;
    readonly endpointShortMs: 1000;
    readonly endpointDefaultMs: 1200;
    readonly endpointConnectorMs: 1500;
    readonly firstTtsChunkChars: 120;
    readonly ttsChunkChars: 220;
};
export declare function endpointMsFor(partial: string, speechMs: number): number;
export type ProvisionalIntent = {
    intent: "stop" | "open" | "play" | "search" | "website" | "question" | "risky" | "unknown";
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
