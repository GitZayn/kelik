/**
 * Natural reply style (Zain, 2026-12-15: "commands ki tarah bat
 * na kary") — Kelik talks like a person, not a command log.
 *
 * Executor/verify messages stay the factual core; this layer turns
 * robotic templates ("Opening X. Done. Last step: …") into short,
 * warm, varied replies in the user's own language: English to
 * English, Roman Urdu to Roman Urdu. Honesty is kept — an
 * unverified action still says so, just naturally.
 */
export type ReplyLang = "en" | "ur" | "ur-script";
export declare function replyLang(_userText: string): ReplyLang;
/** Strip command-log / internal tails from any user-facing text. */
export declare function stripCommandLog(message: string): string;
/**
 * Turn an executor/verify message into a natural reply in the
 * user's language. Unknown messages pass through cleaned, with
 * failure wording softened but the reason kept.
 */
export declare function naturalReply(userText: string, ok: boolean, message: string, kind?: string): string;
/** Short natural follow-up, varied; empty when it would nag. */
export declare function naturalFollowUp(userText: string, kind?: string): string;
