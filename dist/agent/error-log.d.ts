export declare const CLEAN_ERROR_MESSAGE = "I couldn't do that just now. Please try again in a little while.";
export declare const CLEAN_NETWORK_MESSAGE = "I couldn't reach the service just now. Check your internet and try again.";
export declare function redactErrorText(raw: unknown, max?: number): string;
/** Clean message for the user; raw detail stays in the log. */
export declare function cleanUserError(raw: unknown): string;
export interface ErrorLogEntry {
    at: string;
    source: string;
    code: string;
    message: string;
    route?: string;
    appVersion?: string;
    platform?: string;
}
export declare function buildErrorEntry(source: string, code: string, error: unknown, extra?: {
    route?: string;
    appVersion?: string;
    platform?: string;
}): ErrorLogEntry;
/** Append one JSON line; rotate by keeping the newest half. */
export declare function appendErrorLog(file: string, entry: ErrorLogEntry): void;
export declare function readErrorLog(file: string, limit?: number): ErrorLogEntry[];
/**
 * Central copy: only with explicit sharing consent + login.
 * Server re-checks consent and re-redacts. Fire-and-forget.
 */
export declare function reportErrorCentral(entry: ErrorLogEntry, token: string, consent: boolean, env?: Record<string, string | undefined>, settingsUrl?: string): Promise<boolean>;
