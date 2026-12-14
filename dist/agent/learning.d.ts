/**
 * Local learning (3.20.43): Kelik keeps learning YOUR words
 * on YOUR PC only. When you correct Kelik — clarification
 * yes, or "nahi, mera matlab ..." / "no, I meant ..." — the
 * correction is saved in local settings and used next time
 * as a personal mis-hearing map. Settings shows everything
 * learned, with delete, and a toggle to turn learning off.
 * Nothing is sent to Kelik servers. Honest limit: this learns
 * your words and preferences locally; it does not retrain a
 * large model by itself.
 */
export interface LearnedCorrection {
    /** What Kelik heard (normalised). */
    heard: string;
    /** What you actually meant. */
    meant: string;
    at: number;
}
export declare const MAX_LEARNED = 200;
export declare function normalizeLearned(text: string): string;
/** Parse "nahi, mera matlab X" / "no, I meant X" / "matlab X". */
export declare function parseCorrection(raw: string): string | null;
/** Add/replace a correction; newest first, capped. */
export declare function learnCorrection(list: LearnedCorrection[], heard: string, meant: string, now?: number): LearnedCorrection[];
/** Apply personal corrections before understanding a command. */
export declare function applyLearned(raw: string, list: LearnedCorrection[]): string;
export declare function deleteLearned(list: LearnedCorrection[], heard: string): LearnedCorrection[];
export interface ScreenNote {
    at: number;
    /** What the user said/typed while Learn-from-my-screen was on. */
    text: string;
    /** Window title at the time (never a password/payment page). */
    windowTitle?: string;
}
export declare const MAX_SCREEN_NOTES = 200;
/** Pages Kelik must never note or screenshot. */
export declare function isSensitiveTitle(title: string): boolean;
export declare function addScreenNote(list: ScreenNote[], text: string, windowTitle: string, now?: number): ScreenNote[];
/** "jo kal kiya tha wahi karo" / "do what I did yesterday". */
export declare function isReplayRequest(raw: string): boolean;
export interface CommandNote {
    at: number;
    heard: string;
    understood: string;
    result: string;
    ok: boolean;
}
export declare const MAX_COMMAND_NOTES = 200;
export declare function addCommandNote(list: CommandNote[], note: Omit<CommandNote, "at">, now?: number): CommandNote[];
