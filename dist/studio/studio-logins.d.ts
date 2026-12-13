/**
 * Kelik Studio logins live in the website's own selected
 * database (Zain rule, 2026-12-13): database setup comes FIRST,
 * one time per website, then the owner login is created and
 * stored in that database. One Studio = one website: every
 * website gets its own Studio instance with its own database,
 * its own logins and its own one-time setup. "My Sites" is only
 * a launcher listing separate Studios — accounts, sessions and
 * data never mix between websites, and nothing is ever stored
 * in a Kelik central database.
 *
 * - Passwords and recovery codes: scrypt hashes only (see
 *   editor/auth.ts), never plaintext, anywhere.
 * - MySQL/Postgres: accounts live in `<prefix>studio_logins`
 *   in the owner's database (additive CREATE, bound params).
 * - Supabase: same table in the owner's project, reached with
 *   the service key server-side only.
 * - Local: clearly labelled local-only mode — accounts in a
 *   0600 file on this computer, with an English warning that
 *   they do not travel with the website.
 * - GitHub: the data repository is public, so password hashes
 *   must never go there. Studio logins stay local-only (or the
 *   owner picks a private database) — said plainly, never faked.
 * - Owner recovery: a one-time recovery code shown once at
 *   setup, stored hashed. Kelik cannot reset a lost login —
 *   there is no central account to reset from. Honest by design.
 */
import { type AuthRecord } from "../editor/auth.js";
import type { DatabaseBackendKind, SqlExecutor } from "./database.js";
import { type AccountStatus, type StudioRole } from "./users.js";
export type StudioLoginRole = StudioRole;
export interface StudioLoginAccount extends AuthRecord {
    role: StudioLoginRole;
    status?: AccountStatus;
    email?: string;
    displayName?: string;
    inviteTokenHash?: string;
    inviteExpiresAt?: string;
    resetTokenHash?: string;
    resetExpiresAt?: string;
    invitedBy?: string;
    /** scrypt hash of the one-time recovery code (owner only). */
    recoveryHash?: string;
    recoverySalt?: string;
    recoveryUsedAt?: string;
}
export type LoginStorageKind = "database" | "local-only" | "needs-database";
/** Where this website's Studio logins will live, and the honest label. */
export declare function loginStorageFor(backend: DatabaseBackendKind | null): {
    kind: LoginStorageKind;
    label: string;
    warning: string | null;
};
/** First-time setup order for one website's own Studio. */
export declare function studioSetupSteps(input: {
    backend: DatabaseBackendKind | null;
    hasOwnerLogin: boolean;
}): {
    id: string;
    label: string;
    done: boolean;
    current: boolean;
}[];
export declare const ONE_STUDIO_ONE_WEBSITE = "One Studio, one website: this Studio belongs to this website only \u2014 its own database, its own logins, its own one-time setup. My Sites is only a launcher for separate Studios; accounts and data never mix between websites.";
/**
 * Database lock (Zain rule, 2026-12-13, supersedes switching):
 * once selected for a website, the database cannot be changed
 * or disconnected in Studio. Only export and import (into the
 * same database) are allowed. Changing database — for example
 * SQL to Supabase — means starting over with a new website
 * setup from scratch.
 */
export declare const DATABASE_LOCKED_WARNING = "Choose carefully: the database you select is permanent for this website. It cannot be changed or disconnected later in Studio \u2014 you can export and import your data at any time, but changing database (for example SQL to Supabase) means starting over with a new website setup from scratch.";
export declare function databaseLockedMessage(current: string): string;
export declare function databaseImportRiskLines(current: string): string[];
/** Human recovery code, shown once: XXXX-XXXX-XXXX-XXXX. */
export declare function newRecoveryCode(): string;
export declare function createStudioLogin(input: {
    username: string;
    password: string;
    role?: StudioLoginRole;
    now?: Date;
}): {
    account: StudioLoginAccount;
    recoveryCode: string | null;
};
/** Wrong password (or unknown user) is refused, generically. */
export declare function verifyStudioLogin(accounts: StudioLoginAccount[], username: string, password: string): StudioLoginAccount | null;
/**
 * Owner recovery with the one-time code: sets a new password,
 * burns the code, returns the updated account. Kelik has no
 * central reset — without the code, only direct database access
 * by the owner can restore access. Said honestly in the UI.
 */
export declare function recoverStudioLogin(accounts: StudioLoginAccount[], username: string, recoveryCode: string, newPassword: string, now?: Date): StudioLoginAccount;
/** Public view: never hashes, salts or secrets. */
export declare function publicStudioLogin(account: StudioLoginAccount): {
    username: string;
    role: StudioLoginRole;
    status: AccountStatus;
    email: string;
    displayName: string;
    createdAt: string;
};
export declare function studioLoginsTableName(prefix: string): string;
export declare function sqlCreateStudioLogins(dialect: "mysql" | "postgres", prefix: string): string;
/**
 * Additive migration for logins tables created before roles /
 * invites: ADD COLUMN one by one, ignoring "already exists".
 * Never drops or rewrites existing rows.
 */
export declare function sqlEnsureStudioLoginColumns(executor: SqlExecutor, dialect: "mysql" | "postgres", prefix: string): Promise<void>;
export declare function sqlReadStudioLogins(executor: SqlExecutor, dialect: "mysql" | "postgres", prefix: string): Promise<StudioLoginAccount[]>;
export declare function sqlWriteStudioLogin(executor: SqlExecutor, dialect: "mysql" | "postgres", prefix: string, account: StudioLoginAccount): Promise<void>;
