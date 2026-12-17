/**
 * Kelik Live Mode commands (Zain 2026-12-17, after ChatGPT
 * Skydive): "live mode chalao" / "skydive start karo" turns on
 * the fast screen loop with annotation + user override;
 * "live mode band karo" stops it. The loop itself lives in
 * desktop/skydive.cjs; this is only command understanding.
 */
export declare function parseLiveModeCommand(text: string): {
    action: "start" | "stop";
} | null;
/** Partial transcript: safe preparation only, never risky. */
export declare function partialIntentSafe(text: string): boolean;
