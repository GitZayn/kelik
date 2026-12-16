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
/**
 * Apply personal corrections before understanding a command.
 * The learning list must change behaviour, not just sit in
 * Settings: the same phrase with filler ("Kelik, please open
 * nolan zara") and the learned phrase inside a longer command
 * ("open nolan and type hello") both get the correction.
 * Longest learned phrase wins; whole words only, so a short
 * correction can never mangle an unrelated longer word.
 */
export declare function applyLearned(raw: string, list: LearnedCorrection[]): string;
export declare function deleteLearned(list: LearnedCorrection[], heard: string): LearnedCorrection[];
export interface ScreenNote {
    at: number;
    /** What the user said/typed, or "Working in: <title>" heartbeat. */
    text: string;
    /** Window title at the time (never a password/payment page). */
    windowTitle?: string;
    /** App in front, parsed from the window title (Chrome, Kelik…). */
    app?: string;
    /** What Kelik understood/did (plan kind), when this note is a command. */
    action?: string;
    /** Result message shown to the user, trimmed. */
    result?: string;
    /** Whether the action verified done. */
    ok?: boolean;
    /** A periodic screenshot was saved on this PC with this note. */
    screenshot?: boolean;
}
/** "Video - YouTube - Google Chrome" -> { app: "Chrome", page: "Video - YouTube" }. */
export declare function appFromWindowTitle(title: string): {
    app: string;
    page: string;
};
/** One detailed, human-readable note line for Settings. */
export declare function formatScreenNote(note: ScreenNote): string;
export declare const MAX_SCREEN_NOTES = 200;
/** Pages Kelik must never note or screenshot. */
export declare function isSensitiveTitle(title: string): boolean;
export declare function addScreenNote(list: ScreenNote[], text: string, windowTitle: string, now?: number, extra?: Partial<Pick<ScreenNote, "action" | "result" | "ok" | "screenshot">>): ScreenNote[];
/** "jo kal kiya tha wahi karo" / "kal wala kaam dohrao" /
 * "do what I did yesterday" — repeat the noted workflow. */
export declare function isReplayRequest(raw: string): boolean;
export interface CommandNote {
    at: number;
    heard: string;
    understood: string;
    result: string;
    ok: boolean;
    /** First route kind when it failed and an alternate was tried. */
    firstKind?: string;
    /** Alternate route kind tried automatically after a failure. */
    alternate?: string;
}
export declare const MAX_COMMAND_NOTES = 200;
export declare function addCommandNote(list: CommandNote[], note: Omit<CommandNote, "at">, now?: number): CommandNote[];
/** Structural plan shape (voice-interface's VoiceActionPlan fits). */
export interface LearnedPlan {
    kind: string;
    request: string;
    summary: string;
    target?: string;
    scope?: string;
    risk?: string;
    reason?: string;
}
/**
 * The other way to do the same job, or null when there is no safe
 * alternate. Only everyday, no-permission kinds get an alternate:
 * a failure must never auto-retry a risky action (delete, install,
 * run-command, publish, login, payment, typing, mouse) and never
 * escalate scope. The alternate is a genuinely different route —
 * PC app launch falls back to Windows search (or the web service),
 * a dead website falls back to web search, Windows search falls
 * back to web search, a song that would not play falls back to
 * YouTube search, a missing file falls back to PC search.
 */
export declare function alternatePlanFor(plan: LearnedPlan): LearnedPlan | null;
/**
 * Retry only a plain failure. Never retry past a user pause
 * (browser handover), a permission refusal, or a safety refusal
 * (password/payment) — those are decisions, not failures.
 */
export declare function shouldRetryAlternate(plan: LearnedPlan, result: {
    ok: boolean;
    message?: string;
    timedOut?: boolean;
    cancelled?: boolean;
}): boolean;
export interface RetryOutcome<R extends {
    ok: boolean;
    message?: string;
}> {
    result: R;
    /** True when the alternate route was actually run (once). */
    retried: boolean;
    firstResult?: R;
    alternatePlan?: LearnedPlan;
}
/**
 * Run a plan; on failure automatically try the alternate route
 * exactly once. Success on either route is the result; if both
 * fail, the alternate's honest failure is returned with the first
 * failure kept for the note/reply. No loop, no second retry.
 */
export declare function runWithAlternateRetry<R extends {
    ok: boolean;
    message?: string;
    cancelled?: boolean;
    timedOut?: boolean;
}>(plan: LearnedPlan, execute: (plan: LearnedPlan) => Promise<R>): Promise<RetryOutcome<R>>;
/**
 * The not-done list teaches the next attempt: if this exact phrase
 * failed on its first route before and the alternate route worked,
 * go straight to the alternate next time instead of failing again.
 * A later plain success on the first route clears the lesson.
 */
export declare function learnedRouteFor(heard: string, history: CommandNote[]): string | null;
/** Apply a learned route up front, when history says it works. */
export declare function applyLearnedRoute(plan: LearnedPlan, heard: string, history: CommandNote[]): LearnedPlan;
/**
 * The commands to repeat for "do what I did yesterday / kal wala
 * kaam dohrao": yesterday's successful noted commands, in the
 * order they were done, duplicates and replay requests removed.
 * Screen notes are the source; command history fills in when
 * screen learning was off. If yesterday has nothing, the most
 * recent earlier day with successful commands is used — never
 * today's half-finished work, never a failed (not-done) step.
 */
export declare function workflowToRepeat(notes: ScreenNote[], history?: CommandNote[], now?: number, max?: number): string[];
/**
 * Feedback loop (Zain 2026-12-15: "learning is on but it isn't
 * learning, it just makes a list"). Notes must change behaviour:
 * repeated failures ask/route differently, routines replay,
 * frequent apps/phrases are suggested, corrections apply, and
 * junk mis-hearings never count as learned. This is behaviour
 * rules from notes on this PC — no model retraining on the PC.
 */
/** Misheard nonsense that must not inflate the learned count. */
export declare function isJunkHeard(text: string): boolean;
/** A note that can actually teach Kelik something. */
export declare function isUsefulCommandNote(note: CommandNote): boolean;
export interface Routine {
    day: string;
    steps: string[];
    label: string;
}
/** Successful action steps grouped by calendar day = routines. */
export declare function routinesFromNotes(notes: ScreenNote[]): Routine[];
/**
 * Steps to replay for "do what I did yesterday": yesterday's
 * successful action notes in order; if none, the most recent
 * day with steps (said honestly by the caller).
 */
export declare function routineSteps(notes: ScreenNote[], now?: number): {
    steps: string[];
    day: string;
    fromYesterday: boolean;
};
/**
 * Same command not-done twice: do not repeat the same failure.
 * Returns an ask/alternate-route message, or null. Fires at
 * exactly the second failure so a repeat after answering the
 * question tries again instead of blocking forever.
 */
export declare function repeatedFailureAdvice(history: CommandNote[], heard: string, kind: string): {
    count: number;
    advice: string;
} | null;
export interface LearningSummary {
    /** Raw notes kept (honest list size). */
    notes: number;
    /** Useful learned items: corrections + routines. */
    learned: number;
    corrections: LearnedCorrection[];
    routines: Routine[];
    frequentApps: string[];
    frequentPhrases: string[];
    suggestions: string[];
    /** Plain-English lines for Settings / "what did you learn". */
    plainEnglish: string[];
}
export declare function learningSummary(input: {
    corrections?: LearnedCorrection[];
    history?: CommandNote[];
    notes?: ScreenNote[];
}): LearningSummary;
