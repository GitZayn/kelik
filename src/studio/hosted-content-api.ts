/**
 * Kelik Studio — hosted public content-API serving handler
 * (parity depth). Transport-agnostic, browser-safe.
 *
 * content-api.ts is the pure request handler + scoped keys.
 * This is the serving layer a hosted backend mounts: it adapts
 * real HTTP-ish requests (method, full URL, headers, raw body
 * text) to that handler and back, adding what a public endpoint
 * needs and the pure handler deliberately does not own:
 *  - mount-path stripping (default /api/content);
 *  - optional anonymous public read of PUBLISHED records only
 *    (drafts are never served without a write key);
 *  - application-password Basic auth as an alternative to API
 *    keys (verifier supplied by the caller, scopes mapped);
 *  - CORS with an exact-origin allowlist + preflight;
 *  - ETag / If-None-Match 304s and cache headers on public GETs;
 *  - JSON body parsing with a size cap and honest 400s;
 *  - persistence callbacks, invoked only when store/keys change.
 *
 * The caller's server (the website's own backend) supplies
 * getStore/getKeys from its database and writes the response.
 * Kelik never holds the content or keys centrally.
 */

import {
  handleContentApiRequest,
  sha256Hex,
  type ApiKeyRecord,
  type ApiScope,
  type ContentStore,
} from "./content-api.js";
import { parseBasicAuth, type AppPasswordScope } from "./application-passwords.js";

export interface HostedApiRequest {
  method: string;
  /** Full URL or path, e.g. "https://example.co.uk/api/content/posts?limit=5". */
  url: string;
  headers?: Record<string, string>;
  /** Raw request body text (JSON expected for writes). */
  bodyText?: string;
}

export interface HostedApiResponse {
  status: number;
  headers: Record<string, string>;
  bodyText: string;
}

export interface HostedContentApiOptions {
  getStore: () => ContentStore | Promise<ContentStore>;
  getKeys: () => ApiKeyRecord[] | Promise<ApiKeyRecord[]>;
  /** Persist after a write changed the store. */
  saveStore?: (store: ContentStore) => void | Promise<void>;
  /** Persist after key last-used stamps changed. */
  saveKeys?: (keys: ApiKeyRecord[]) => void | Promise<void>;
  mountPath?: string;
  /** Anonymous GET of published records (default false). */
  publicRead?: boolean;
  /** Exact origins allowed for CORS, e.g. ["https://example.co.uk"]. */
  corsOrigins?: string[];
  maxBodyBytes?: number;
  /**
   * Verify an application password. Return the scopes it may
   * use, or null to refuse. Read-ish scopes map to
   * content:read; write/publish/shop map to content:write.
   */
  verifyAppPassword?: (
    username: string,
    password: string,
  ) => AppPasswordScope[] | null | Promise<AppPasswordScope[] | null>;
  now?: () => string;
}

const DEFAULT_MAX_BODY = 256 * 1024;

function lowerHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) out[key.toLowerCase()] = value;
  return out;
}

function jsonResponse(
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): HostedApiResponse {
  return {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders },
    bodyText: JSON.stringify(body),
  };
}

export function createHostedContentApiHandler(
  options: HostedContentApiOptions,
): (request: HostedApiRequest) => Promise<HostedApiResponse> {
  const mountPath = (options.mountPath ?? "/api/content").replace(/\/$/, "") || "/api/content";
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY;
  const corsOrigins = options.corsOrigins ?? [];

  return async (request) => {
    const method = request.method.toUpperCase();
    const headers = lowerHeaders(request.headers);
    const origin = headers.origin ?? "";
    const corsAllowed = origin !== "" && corsOrigins.includes(origin);
    const corsHeaders: Record<string, string> = corsAllowed
      ? {
          "Access-Control-Allow-Origin": origin,
          Vary: "Origin",
          "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Api-Key, If-None-Match",
          "Access-Control-Max-Age": "600",
        }
      : {};

    let url: URL;
    try {
      url = new URL(request.url, "https://hosted.invalid");
    } catch {
      return jsonResponse(400, { error: { code: "bad_url", message: "That request address could not be read." } }, corsHeaders);
    }
    const pathname = url.pathname.replace(/\/$/, "") || "/";
    if (pathname !== mountPath && !pathname.startsWith(`${mountPath}/`))
      return jsonResponse(404, { error: { code: "not_found", message: "No such endpoint." } }, corsHeaders);
    const path = pathname.slice(mountPath.length) || "/";

    if (method === "OPTIONS") {
      // Preflight: only meaningful for allowlisted origins.
      return { status: corsAllowed ? 204 : 403, headers: corsHeaders, bodyText: "" };
    }

    let body: unknown;
    if (request.bodyText !== undefined && request.bodyText !== "") {
      if (new TextEncoder().encode(request.bodyText).length > maxBodyBytes)
        return jsonResponse(413, { error: { code: "too_large", message: "That request body is too large." } }, corsHeaders);
      try {
        body = JSON.parse(request.bodyText);
      } catch {
        return jsonResponse(400, { error: { code: "bad_json", message: "The request body must be valid JSON." } }, corsHeaders);
      }
    }

    const [store, keys] = await Promise.all([options.getStore(), options.getKeys()]);
    const now = options.now?.() ?? new Date().toISOString();
    const query: Record<string, string> = {};
    url.searchParams.forEach((value, key) => { query[key] = value; });

    const hasApiKey = Boolean(headers.authorization?.match(/^Bearer\s+/i) || headers["x-api-key"]);
    const basic = parseBasicAuth(headers.authorization);

    // Application-password auth: translate to an ephemeral key
    // record so the pure handler's scope rules apply unchanged.
    let effectiveKeys = keys;
    let effectiveHeaders: Record<string, string> = { ...headers };
    if (!hasApiKey && basic && options.verifyAppPassword) {
      const scopes = await options.verifyAppPassword(basic.username, basic.password);
      if (scopes === null)
        return jsonResponse(401, { error: { code: "unauthorized", message: "Sign-in failed. Check the username and application password." } }, corsHeaders);
      const apiScopes: ApiScope[] = ["content:read"];
      if (scopes.some((s) => s === "write" || s === "publish" || s === "shop"))
        apiScopes.push("content:write");
      const ephemeral = `app-password-${sha256Hex(`${basic.username}:${now}`).slice(0, 24)}`;
      effectiveKeys = [
        ...keys,
        {
          id: "app-password-ephemeral",
          name: `Application password (${basic.username})`,
          prefix: ephemeral.slice(0, 12),
          hash: sha256Hex(ephemeral),
          scopes: apiScopes,
          createdAt: now,
          lastUsedAt: null,
          revoked: false,
        },
      ];
      effectiveHeaders = { ...headers, authorization: `Bearer ${ephemeral}` };
    }

    const anonymousPublicRead =
      options.publicRead === true && method === "GET" && !hasApiKey && !basic;
    if (anonymousPublicRead) {
      // Serve from a published-only view with a transient read
      // key: drafts cannot leak even if the handler changes.
      const publishedOnly: ContentStore = {};
      for (const [collection, records] of Object.entries(store))
        publishedOnly[collection] = records.filter((r) => r.status === "published");
      const transient = `public-read-${sha256Hex(now).slice(0, 24)}`;
      const result = handleContentApiRequest(
        publishedOnly,
        [{
          id: "public-read", name: "Public read", prefix: transient.slice(0, 12),
          hash: sha256Hex(transient), scopes: ["content:read"],
          createdAt: now, lastUsedAt: null, revoked: false,
        }],
        { method, path, query, headers: { authorization: `Bearer ${transient}` } },
        now,
      );
      return finishRead(result, headers, corsHeaders, true);
    }

    const result = handleContentApiRequest(
      store,
      effectiveKeys,
      { method, path, query, headers: effectiveHeaders, body },
      now,
    );

    // Persist only real changes; never persist the ephemeral
    // app-password key or its stamp.
    if (result.store !== store && options.saveStore) await options.saveStore(result.store);
    const persistedKeys = result.keys.filter((k) => k.id !== "app-password-ephemeral");
    const keysChanged = JSON.stringify(persistedKeys) !== JSON.stringify(keys);
    if (keysChanged && options.saveKeys) await options.saveKeys(persistedKeys);

    if (method === "GET" && result.status === 200)
      return finishRead(result, headers, corsHeaders, false);
    return jsonResponse(result.status, result.body, { ...result.headers, ...corsHeaders });
  };
}

function finishRead(
  result: { status: number; headers: Record<string, string>; body: unknown },
  requestHeaders: Record<string, string>,
  corsHeaders: Record<string, string>,
  publicCache: boolean,
): HostedApiResponse {
  const etag = result.headers.ETag ?? `"${sha256Hex(JSON.stringify(result.body)).slice(0, 16)}"`;
  const cacheHeaders: Record<string, string> = publicCache
    ? { "Cache-Control": "public, max-age=60", ETag: etag }
    : { "Cache-Control": "private, no-store", ETag: etag };
  if (result.status === 200 && requestHeaders["if-none-match"] === etag)
    return { status: 304, headers: { ...cacheHeaders, ...corsHeaders }, bodyText: "" };
  return jsonResponse(result.status, result.body, { ...cacheHeaders, ...corsHeaders });
}
