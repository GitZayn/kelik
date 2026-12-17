/**
 * Kelik Live Mode commands (Zain 2026-12-17, after ChatGPT
 * Skydive): "live mode chalao" / "skydive start karo" turns on
 * the fast screen loop with annotation + user override;
 * "live mode band karo" stops it. The loop itself lives in
 * desktop/skydive.cjs; this is only command understanding.
 */
export function parseLiveModeCommand(text) {
    const t = String(text ?? "").toLowerCase().trim();
    // "live move" = heard-correction of "live mode".
    if (!/\b(live mode|live move|skydive|live control|screen control)\b/.test(t))
        return null;
    if (/\b(band|stop|off|khatam|roko|rok do)\b/.test(t))
        return { action: "stop" };
    if (/\b(chalao|start|on|kholo|lagao|shuru|karo|kar do)\b/.test(t))
        return { action: "start" };
    return null;
}
/** Partial transcript: safe preparation only, never risky. */
export function partialIntentSafe(text) {
    const t = String(text ?? "").toLowerCase();
    if (/\b(send|bhej|pay|buy|delete|post|password|otp)\b/.test(t))
        return false;
    if (/\b(nahi|no|stop|ruko|mat karo)\b/.test(t))
        return false;
    return /\b(open|kholo|chalao)\b/.test(t)
        && /\b(youtube|google|facebook|wikipedia|2048)\b/.test(t);
}
//# sourceMappingURL=skydive.js.map