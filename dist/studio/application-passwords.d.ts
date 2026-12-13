/**
 * Kelik Studio — application passwords (parity depth).
 * Pure and browser-safe.
 *
 * Per-user, per-application credentials for external tools
 * (mobile app, desktop editor, scripts) so nobody pastes their
 * real sign-in password into a third-party app. Rules, mirroring
 * the content-API keys in content-api.ts:
 *  - the plaintext is shown exactly once, stored only as a
 *    SHA-256 hash in the website's own database;
 *  - scopes are capped by the user's role capabilities — an
 *    application password can never do more than its owner;
 *  - revoking one app never touches the account password or
 *    other apps; disabled/invited accounts cannot authenticate;
 *  - optional expiry, last-used stamp, per-user active cap.
 *
 * This module decides; the caller's backend stores records and
 * calls authenticateApplicationPassword on each external
 * request (e.g. HTTP Basic username:app-password).
 */
import { type Capability, type UserAccount } from "./users.js";
export type AppPasswordScope = "read" | "write" | "publish" | "media" | "shop";
/** Capability a scope requires from the owner's role. */
export declare const APP_SCOPE_CAPABILITY: Record<AppPasswordScope, Capability>;
export declare const APP_PASSWORD_SCOPES: {
    id: AppPasswordScope;
    label: string;
}[];
export declare const MAX_APP_PASSWORDS_PER_USER = 10;
export interface AppPasswordRecord {
    id: string;
    username: string;
    /** App name the owner recognises, e.g. "Phone app". */
    name: string;
    /** First group of the password, for recognising it in lists. */
    prefix: string;
    /** SHA-256 hex — the password itself is never stored. */
    hash: string;
    scopes: AppPasswordScope[];
    createdAt: string;
    lastUsedAt: string | null;
    expiresAt: string | null;
    revoked: boolean;
}
/** Scopes this account is allowed to grant (role-capped). */
export declare function grantableScopes(account: UserAccount): AppPasswordScope[];
/**
 * Create an application password. Returns the plaintext once —
 * show it, then store only `record`.
 */
export declare function createApplicationPassword(account: UserAccount, existing: AppPasswordRecord[], input: {
    name: string;
    scopes: AppPasswordScope[];
    expiresAt?: string | null;
}, now?: Date): {
    password: string;
    record: AppPasswordRecord;
};
export type AppAuthFailure = "unknown-user" | "account-not-active" | "bad-password" | "revoked" | "expired" | "scope-not-granted";
export interface AppAuthResult {
    ok: boolean;
    /** Present only on success. */
    record?: AppPasswordRecord;
    /** Records with the last-used stamp applied (success only). */
    records: AppPasswordRecord[];
    reason?: AppAuthFailure;
    message: string;
}
/**
 * Authenticate one external request. Failure messages are
 * deliberately generic to the caller-facing side; `reason` is
 * for the owner's logs. Scope is checked when requiredScope
 * is given.
 */
export declare function authenticateApplicationPassword(records: AppPasswordRecord[], account: UserAccount | null, presented: string, options?: {
    requiredScope?: AppPasswordScope;
    now?: Date;
}): AppAuthResult;
export declare function revokeApplicationPassword(records: AppPasswordRecord[], id: string, actor: UserAccount): AppPasswordRecord[];
/** List view — never the hash. */
export declare function publicAppPasswords(records: AppPasswordRecord[], username?: string): Omit<AppPasswordRecord, "hash">[];
/** Parse an HTTP Basic header into username + application password. */
export declare function parseBasicAuth(header: string | undefined): {
    username: string;
    password: string;
} | null;
/** Tolerant read of persisted records. */
export declare function parseAppPasswordRecords(value: unknown): AppPasswordRecord[];
