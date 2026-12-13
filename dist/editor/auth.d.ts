/**
 * Kelik Client Editor — authentication (spec 3.11,
 * docs/EDITOR-SECURITY.md §4).
 *
 * - Passwords: scrypt (Node's built-in KDF; N=32768, r=8, p=1,
 *   64-byte key, per-account 16-byte random salt), compared with
 *   crypto.timingSafeEqual. No default credentials exist: the
 *   first run forces account creation before anything else works.
 * - Login rate limiting: 5 failed attempts lock the account for
 *   5 minutes, doubling per lockout (max 1 hour).
 * - Sessions: 32-byte random tokens. The localhost server keeps a
 *   server-side session map (revocable); the live API uses an
 *   HMAC-signed token (secret in backend env only). Cookies are
 *   HttpOnly + SameSite=Lax, plus Secure whenever the request is
 *   https.
 * - CSRF: every mutating request must carry the session's CSRF
 *   token in the `x-kelik-csrf` header. The token is random per
 *   session and never appears in a cookie.
 * - Password change invalidates all existing sessions.
 */
export interface AuthRecord {
    username: string;
    /** Admin email given once at install-time setup. */
    email?: string;
    /** Website name given once at install-time setup. */
    siteName?: string;
    /** scrypt hash, base64. */
    hash: string;
    /** Salt, base64. */
    salt: string;
    /** TOTP secret (base32). Mandatory MFA: setup is not complete without it. */
    totpSecret: string;
    /** Last TOTP time step accepted (replay guard). */
    lastTotpStep: number;
    createdAt: string;
    passwordChangedAt: string;
}
export declare function hashPassword(password: string): {
    hash: string;
    salt: string;
};
export declare function verifyPassword(password: string, record: AuthRecord): boolean;
/** Password policy: at least 10 characters. Returns a plain reason or null. */
export declare function passwordProblem(password: string): string | null;
export declare class LoginLimiter {
    private failures;
    /** Milliseconds until the account unlocks (0 = not locked). */
    lockedForMs(username: string, now?: number): number;
    recordFailure(username: string, now?: number): void;
    recordSuccess(username: string): void;
}
export interface Session {
    username: string;
    csrf: string;
    createdAt: number;
    expiresAt: number;
}
/** Server-side session store (localhost runtime). */
export declare class SessionStore {
    private sessions;
    create(username: string, now?: number): {
        token: string;
        session: Session;
    };
    get(token: string | null, now?: number): Session | null;
    destroy(token: string | null): void;
    /** Invalidate every session (password change). */
    destroyAll(): void;
}
/**
 * Stateless signed session token for the live API (serverless
 * functions cannot share an in-memory map). Format:
 * base64url(payload).base64url(hmac) — payload carries username,
 * csrf token and expiry; the HMAC secret lives only in backend env.
 */
export declare function signSessionToken(session: Session, secret: string): string;
export declare function verifySessionToken(token: string | null, secret: string, now?: number): Session | null;
/** Constant-time CSRF check. */
export declare function csrfOk(session: Session, presented: string | null): boolean;
export declare function sessionCookie(token: string, secure: boolean): string;
export declare function readSessionCookie(cookieHeader: string | null): string | null;
