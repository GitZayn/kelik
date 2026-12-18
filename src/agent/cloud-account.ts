/**
 * Kelik Accounts client: central login on Cloudflare
 * (Workers + D1, cloud/accounts). The app talks to the
 * accounts endpoint Zain deploys; the session token is kept
 * only on this PC. Until the endpoint is deployed, calls
 * fail honestly with setup guidance — never fake a login.
 */
export interface CloudUser { id: string; email: string; displayName: string; }
/** Built-in endpoint: the app ships connected. Zain points this
 * hostname at the deployed Worker (custom domain) at deploy time;
 * KELIK_ACCOUNTS_URL or Settings account.accountsUrl override it. */
export const DEFAULT_ACCOUNTS_URL = "https://kelik-accounts.pages.dev";

/** HTTPS only (loopback http allowed for local dev): the
 * account password/session token must never travel in clear
 * text because an env/settings override pointed at http://. */
export function safeAccountsUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const loop = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
    if (u.protocol === "https:" || (u.protocol === "http:" && loop))
      return raw.replace(/\/$/, "");
  } catch { /* fall through */ }
  return DEFAULT_ACCOUNTS_URL;
}
export function accountsUrl(env: Record<string, string | undefined> = process.env, settingsUrl = ""): string {
  const pick = env.KELIK_ACCOUNTS_URL || settingsUrl || DEFAULT_ACCOUNTS_URL;
  return safeAccountsUrl(pick);
}
async function call(path: string, body?: unknown, token?: string, env?: Record<string, string | undefined>, settingsUrl = "") {
  const base = accountsUrl(env, settingsUrl);
  let res: Response;
  try { res = await fetchCall(base, path, body, token); }
  catch { throw new Error("Kelik Accounts could not be reached. Check your internet connection and try again."); }
  const data = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) {
    const err = new Error(String(data.error || `Accounts service error (${res.status}).`)) as Error & { data?: unknown };
    err.data = data; // e.g. verificationRequired, so the UI can ask for the code
    throw err;
  }
  return data;
}
async function fetchCall(base: string, path: string, body?: unknown, token?: string) {
  return fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
export const cloudSignup = (email: string, password: string, displayName = "", env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/signup", { email, password, displayName }, undefined, env, settingsUrl) as Promise<{ token?: string; user?: CloudUser; verificationRequired?: boolean; email?: string; message?: string }>;
export const cloudLogin = (email: string, password: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/login", { email, password }, undefined, env, settingsUrl) as Promise<{ token: string; user: CloudUser }>;
export const cloudMe = (token: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/me", undefined, token, env, settingsUrl) as Promise<{ user: CloudUser }>;
export const cloudLogout = (token: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/logout", {}, token, env, settingsUrl) as Promise<{ ok: boolean }>;
/** Register finishes with the emailed 6-digit code (Zain). */
export const cloudVerify = (email: string, code: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/verify", { email, code }, undefined, env, settingsUrl) as Promise<{ token: string; user: CloudUser }>;
export const cloudResendVerification = (email: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/verify/resend", { email }, undefined, env, settingsUrl) as Promise<{ ok: boolean; message: string }>;
/** Forgot password: emailed 6-digit reset code, then set a new password. */
export const cloudForgot = (email: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/forgot", { email }, undefined, env, settingsUrl) as Promise<{ ok: boolean; message: string }>;
export const cloudReset = (email: string, code: string, newPassword: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/reset", { email, code, newPassword }, undefined, env, settingsUrl) as Promise<{ ok: boolean; message: string }>;
