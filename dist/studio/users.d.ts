/**
 * Kelik Studio — users, roles and capabilities (parity depth).
 *
 * One shared, browser-safe model for both Studios. Accounts
 * themselves stay where they already live: in this website's
 * own selected database (or the clearly labelled local-only
 * store) — see studio-logins.ts. This module only decides what
 * a role may do and how invites / password resets move an
 * account through its life. It never stores anything and never
 * sees a plaintext password: callers pass password hashes in
 * and out, and invite/reset tokens are kept only as hashes
 * (the caller supplies the hash function — SHA-256 of a
 * high-entropy token on the server).
 */
export declare const STUDIO_ROLES: readonly ["owner", "admin", "editor", "author", "contributor", "subscriber"];
export type StudioRole = (typeof STUDIO_ROLES)[number];
export declare const CAPABILITIES: readonly ["manage_users", "manage_settings", "manage_database", "import_export", "publish_pages", "edit_pages", "publish_posts", "edit_posts", "edit_own_posts", "submit_for_review", "moderate_comments", "upload_media", "manage_media", "manage_shop", "view_dashboard", "comment"];
export type Capability = (typeof CAPABILITIES)[number];
export declare const ROLE_LABELS: Record<StudioRole, string>;
export declare function isStudioRole(value: unknown): value is StudioRole;
/** Unknown/legacy roles fail closed to the least privilege. */
export declare function normaliseRole(value: unknown): StudioRole;
export declare function capabilitiesFor(role: StudioRole): Capability[];
export declare function roleCan(role: StudioRole, capability: Capability): boolean;
export type AccountStatus = "active" | "invited" | "disabled";
/** The account shape this module reasons about (hashes only). */
export interface UserAccount {
    username: string;
    role: StudioRole;
    status?: AccountStatus;
    email?: string;
    displayName?: string;
    inviteTokenHash?: string;
    inviteExpiresAt?: string;
    resetTokenHash?: string;
    resetExpiresAt?: string;
    invitedBy?: string;
    createdAt: string;
    passwordChangedAt: string;
}
export declare function accountStatus(account: UserAccount): AccountStatus;
export declare function canSignIn(account: UserAccount): boolean;
/** Public view — never hashes, salts, secrets or token hashes. */
export declare function publicUser(account: UserAccount): {
    username: string;
    role: StudioRole;
    status: AccountStatus;
    email: string;
    displayName: string;
    capabilities: Capability[];
    createdAt: string;
};
export declare const INVITE_TTL_MS: number;
export declare const RESET_TTL_MS: number;
/**
 * Invite a new user. The account starts "invited" and cannot
 * sign in until the invite token is accepted and a password is
 * set. Only the token hash is kept on the account; the caller
 * shows/sends the token itself once.
 */
export declare function inviteUser<T extends UserAccount>(accounts: T[], actor: UserAccount, input: {
    username: string;
    email?: string;
    displayName?: string;
    role: StudioRole;
    tokenHash: string;
    now?: Date;
}, makeAccount: (base: UserAccount) => T): T;
/** Accept an invite: token check (hash compare) + expiry, then active. */
export declare function acceptInvite<T extends UserAccount>(accounts: T[], username: string, tokenHash: string, now?: Date): T;
/** Re-issue an invite token for a still-pending account. */
export declare function resendInvite<T extends UserAccount>(accounts: T[], actor: UserAccount, username: string, tokenHash: string, now?: Date): T;
/**
 * Start a password reset. Returns the account to stamp, or null
 * for unknown/disabled users — callers answer generically either
 * way so usernames cannot be probed. Only the token hash is kept.
 */
export declare function startPasswordReset<T extends UserAccount>(accounts: T[], username: string, tokenHash: string, now?: Date): T | null;
/** Finish a reset: single-use token, expiry checked, hash burned. */
export declare function finishPasswordReset<T extends UserAccount>(accounts: T[], username: string, tokenHash: string, now?: Date): T;
/** Change a role, guarding the last active owner. */
export declare function changeRole<T extends UserAccount>(accounts: T[], actor: UserAccount, username: string, role: StudioRole): T;
/** Disable / re-enable an account, guarding self + last owner. */
export declare function setAccountStatus<T extends UserAccount>(accounts: T[], actor: UserAccount, username: string, status: "active" | "disabled"): T;
/** Remove an account entirely (same guards as disabling). */
export declare function removeUser<T extends UserAccount>(accounts: T[], actor: UserAccount, username: string): T[];
export declare function userCounts(accounts: UserAccount[]): Record<StudioRole, number> & {
    invited: number;
    disabled: number;
};
