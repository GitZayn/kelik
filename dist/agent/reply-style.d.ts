export type ReplyLang = "en" | "ur" | "ur-script";
export declare function replyLang(userText: string): ReplyLang;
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
