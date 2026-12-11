/**
 * Kelik Client Editor — TOTP two-factor authentication (RFC 6238).
 *
 * Mandatory for admin accounts (research P0 #1: credential abuse
 * is the top breach entry; a stolen password alone must never be
 * enough). Implemented from node:crypto primitives — no new
 * dependency. Secrets are 20 random bytes, base32-encoded for
 * authenticator apps; verification accepts ±1 time step and
 * rejects replays of an already-used step.
 *
 * Password-reset cannot bypass MFA: there is no email reset flow.
 * Recovery is by the site owner regenerating credentials in the
 * backend (local: delete .kelik-editor/auth.json and re-run setup
 * with filesystem access; live: rotate env vars) — documented in
 * docs/EDITOR-SECURITY.md.
 */
export declare function base32Encode(bytes: Buffer): string;
export declare function base32Decode(text: string): Buffer;
export declare function newTotpSecret(): string;
export declare function totpCode(secretBase32: string, nowMs?: number): string;
/**
 * Verify a TOTP code. Returns the matched time step (for replay
 * tracking) or null. `lastUsedStep` rejects replays: a step at or
 * before it never verifies again.
 */
export declare function verifyTotp(secretBase32: string, code: string, lastUsedStep?: number, nowMs?: number): number | null;
export declare function otpauthUrl(secretBase32: string, username: string, siteName: string): string;
