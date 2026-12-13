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
import { type ApiKeyRecord, type ContentStore } from "./content-api.js";
import { type AppPasswordScope } from "./application-passwords.js";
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
    verifyAppPassword?: (username: string, password: string) => AppPasswordScope[] | null | Promise<AppPasswordScope[] | null>;
    now?: () => string;
}
export declare function createHostedContentApiHandler(options: HostedContentApiOptions): (request: HostedApiRequest) => Promise<HostedApiResponse>;
