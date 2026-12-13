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

import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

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

const SCRYPT = { N: 32768, r: 8, p: 1, keyLen: 64 } as const;

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT.keyLen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: 128 * 1024 * 1024,
  });
  return { hash: hash.toString("base64"), salt: salt.toString("base64") };
}

export function verifyPassword(password: string, record: AuthRecord): boolean {
  const expected = Buffer.from(record.hash, "base64");
  const actual = scryptSync(password, Buffer.from(record.salt, "base64"), SCRYPT.keyLen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: 128 * 1024 * 1024,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Password policy: at least 10 characters. Returns a plain reason or null. */
export function passwordProblem(password: string): string | null {
  if (password.length < 10) return "Use at least 10 characters for the password.";
  return null;
}

/* ------------------------------------------------------------------ */
/* Login rate limiting                                                 */
/* ------------------------------------------------------------------ */

export class LoginLimiter {
  private failures = new Map<string, { count: number; lockedUntil: number; lockouts: number }>();

  /** Milliseconds until the account unlocks (0 = not locked). */
  lockedForMs(username: string, now = Date.now()): number {
    const entry = this.failures.get(username.toLowerCase());
    if (!entry) return 0;
    return Math.max(0, entry.lockedUntil - now);
  }

  recordFailure(username: string, now = Date.now()): void {
    const key = username.toLowerCase();
    const entry = this.failures.get(key) ?? { count: 0, lockedUntil: 0, lockouts: 0 };
    entry.count += 1;
    if (entry.count >= 5) {
      entry.lockouts += 1;
      const minutes = Math.min(5 * 2 ** (entry.lockouts - 1), 60);
      entry.lockedUntil = now + minutes * 60_000;
      entry.count = 0;
    }
    this.failures.set(key, entry);
  }

  recordSuccess(username: string): void {
    this.failures.delete(username.toLowerCase());
  }
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

export interface Session {
  username: string;
  csrf: string;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

/** Server-side session store (localhost runtime). */
export class SessionStore {
  private sessions = new Map<string, Session>();

  create(username: string, now = Date.now()): { token: string; session: Session } {
    const token = randomBytes(32).toString("base64url");
    const session: Session = {
      username,
      csrf: randomBytes(24).toString("base64url"),
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    this.sessions.set(token, session);
    return { token, session };
  }

  get(token: string | null, now = Date.now()): Session | null {
    if (!token) return null;
    const session = this.sessions.get(token);
    if (!session) return null;
    if (session.expiresAt < now) {
      this.sessions.delete(token);
      return null;
    }
    return session;
  }

  destroy(token: string | null): void {
    if (token) this.sessions.delete(token);
  }

  /** Invalidate every session (password change). */
  destroyAll(): void {
    this.sessions.clear();
  }
}

/**
 * Stateless signed session token for the live API (serverless
 * functions cannot share an in-memory map). Format:
 * base64url(payload).base64url(hmac) — payload carries username,
 * csrf token and expiry; the HMAC secret lives only in backend env.
 */
export function signSessionToken(session: Session, secret: string): string {
  const payload = Buffer.from(
    JSON.stringify({ u: session.username, c: session.csrf, e: session.expiresAt }),
    "utf8",
  ).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | null, secret: string, now = Date.now()): Session | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot === -1) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      u: string;
      c: string;
      e: number;
    };
    if (typeof data.u !== "string" || typeof data.c !== "string" || data.e < now) return null;
    return { username: data.u, csrf: data.c, createdAt: now, expiresAt: data.e };
  } catch {
    return null;
  }
}

/** Constant-time CSRF check. */
export function csrfOk(session: Session, presented: string | null): boolean {
  if (!presented) return false;
  const a = Buffer.from(presented);
  const b = Buffer.from(session.csrf);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sessionCookie(token: string, secure: boolean): string {
  const parts = [
    `kelik_session=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function readSessionCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith("kelik_session=")) return trimmed.slice("kelik_session=".length);
  }
  return null;
}
