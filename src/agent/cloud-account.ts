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
export const DEFAULT_ACCOUNTS_URL = "https://accounts.kelik.zee-developers.co.uk";
export function accountsUrl(env: Record<string, string | undefined> = process.env, settingsUrl = ""): string {
  const pick = env.KELIK_ACCOUNTS_URL || settingsUrl || DEFAULT_ACCOUNTS_URL;
  return pick.replace(/\/$/, "");
}
async function call(path: string, body?: unknown, token?: string, env?: Record<string, string | undefined>, settingsUrl = "") {
  const base = accountsUrl(env, settingsUrl);
  let res: Response;
  try { res = await fetchCall(base, path, body, token); }
  catch { throw new Error("Kelik Accounts could not be reached. Check your internet connection and try again."); }
  const data = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(data.error || `Accounts service error (${res.status}).`));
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
  call("/signup", { email, password, displayName }, undefined, env, settingsUrl) as Promise<{ token: string; user: CloudUser }>;
export const cloudLogin = (email: string, password: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/login", { email, password }, undefined, env, settingsUrl) as Promise<{ token: string; user: CloudUser }>;
export const cloudMe = (token: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/me", undefined, token, env, settingsUrl) as Promise<{ user: CloudUser }>;
export const cloudLogout = (token: string, env?: Record<string, string | undefined>, settingsUrl = "") =>
  call("/logout", {}, token, env, settingsUrl) as Promise<{ ok: boolean }>;
