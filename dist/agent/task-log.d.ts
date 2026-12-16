export interface TaskStepLog {
    action: string;
    ok: boolean;
    /** Redacted short detail (never typed text / page content). */
    detail?: string;
}
export interface TaskLogEvent {
    at: string;
    /** Plan kind, e.g. play-song, fill-form, open-website. */
    kind: string;
    /** chrome | kelik-browser | desktop */
    surface: string;
    ok: boolean;
    /** True when Kelik stopped to ask the user (not a failure). */
    askUser?: boolean;
    /** Machine reason: done, captcha, pairing, secure-card,
     * permission, user-control, not-found, timeout, network,
     * unverified, refused, unknown. */
    reason: string;
    /** Target host only, e.g. youtube.com. Never a full URL. */
    host?: string;
    steps: TaskStepLog[];
    durationMs?: number;
    appVersion?: string;
    platform?: string;
}
/** Host only from a target/URL; "" when there is none. */
export declare function targetHost(target: unknown): string;
/** Classify why a task ended the way it did. */
export declare function taskReason(result: {
    ok?: boolean;
    askUser?: boolean;
    pairingCard?: boolean;
    message?: string;
    verification?: {
        verified?: boolean;
        evidence?: string;
    };
}): string;
/** Sanitise raw steps (result.steps / narration) for the log. */
export declare function sanitizeSteps(raw: unknown): TaskStepLog[];
export declare function buildTaskEvent(input: {
    kind: string;
    surface?: string;
    target?: unknown;
    result: {
        ok?: boolean;
        askUser?: boolean;
        pairingCard?: boolean;
        message?: string;
        steps?: unknown;
        verification?: {
            verified?: boolean;
            evidence?: string;
        };
    };
    narratedSteps?: string[];
    durationMs?: number;
    appVersion?: string;
    platform?: string;
}): TaskLogEvent;
/** Append one JSON line; rotate by keeping the newest half. */
export declare function appendTaskLog(file: string, event: TaskLogEvent): void;
export declare function readTaskLog(file: string, limit?: number): TaskLogEvent[];
/**
 * Central copy: only with explicit sharing consent + login.
 * Server re-checks consent and re-redacts. Fire-and-forget.
 */
export declare function reportTaskCentral(events: TaskLogEvent[], token: string, consent: boolean, env?: Record<string, string | undefined>, settingsUrl?: string): Promise<boolean>;
