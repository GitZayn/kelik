/**
 * Local API guard for Kelik's loopback servers (CLI voice-app;
 * desktop/server.cjs carries the same rules in CJS). Binding
 * 127.0.0.1 is not enough: any website the user visits can
 * POST at a loopback port (simple-request CSRF) and a DNS-
 * rebinding domain can read it as same-origin. So:
 * - Host must be a loopback name (kills DNS rebinding).
 * - Origin/Referer, when a browser sends them, must be this
 *   same loopback origin; Sec-Fetch-Site cross-site is refused.
 * - Mutating /api/* calls from a browser must carry the
 *   per-server local token cookie, set (HttpOnly, SameSite=
 *   Strict) when Kelik serves one of its own pages. A foreign
 *   site cannot read that cookie and Strict keeps it off
 *   cross-site POSTs. Non-browser local clients (no Origin /
 *   Referer / Sec-Fetch headers at all) are already local
 *   processes on the user's PC — the trust boundary here.
 */
import { randomBytes } from "node:crypto";

export interface GuardRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
}
export type GuardResult = { ok: true } | { ok: false; status: number; error: string };

export function isLoopbackHost(host: string | undefined): boolean {
  return /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/.test(String(host ?? "").trim().toLowerCase());
}
export function isLoopbackOrigin(value: string | undefined, host?: string): boolean {
  try {
    const u = new URL(String(value));
    // Exact origin incl. port: cookies ignore ports and another
    // loopback port is same-site, so any-port would allow CSRF
    // from another local page carrying Kelik's token cookie.
    return u.protocol === "http:" && isLoopbackHost(u.host)
      && (!host || u.host.toLowerCase() === host.trim().toLowerCase());
  } catch { return false; }
}

const header = (req: GuardRequest, name: string): string => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] ?? "" : v ?? "";
};

export function localApiGuard(req: GuardRequest, token: string): GuardResult {
  if (!isLoopbackHost(header(req, "host")))
    return { ok: false, status: 403, error: "Kelik only answers on this computer." };
  const origin = header(req, "origin");
  const referer = header(req, "referer") || header(req, "referrer");
  const fetchSite = header(req, "sec-fetch-site").toLowerCase();
  if (origin && !isLoopbackOrigin(origin, header(req, "host")))
    return { ok: false, status: 403, error: "Blocked: that request did not come from Kelik on this computer." };
  if (referer && !isLoopbackOrigin(referer, header(req, "host")))
    return { ok: false, status: 403, error: "Blocked: that request did not come from Kelik on this computer." };
  if (fetchSite === "cross-site" || fetchSite === "same-site")
    return { ok: false, status: 403, error: "Blocked: that request did not come from Kelik on this computer." };
  const mutating = !["GET", "HEAD", "OPTIONS"].includes(req.method ?? "GET");
  const fromBrowser = Boolean(origin || referer || fetchSite);
  if (mutating && fromBrowser && String(req.url ?? "").startsWith("/api/")) {
    const cookie = header(req, "cookie").match(/kelik_local_token=([^;]+)/);
    const presented = header(req, "x-kelik-token") || (cookie ? decodeURIComponent(cookie[1]!) : "");
    if (!token || presented !== token)
      return { ok: false, status: 403, error: "Blocked: reload Kelik on this computer and try again." };
  }
  return { ok: true };
}

export function newLocalToken(): string {
  return randomBytes(24).toString("hex");
}
export function localTokenCookie(token: string): string {
  return `kelik_local_token=${token}; Path=/; HttpOnly; SameSite=Strict`;
}
