/**
 * Kelik Studio — REST API for site content: scoped API keys
 * (hashed at rest, shown once), a pure request handler for
 * reading/writing content collections, and generated endpoint
 * documentation. Pure and browser-safe.
 *
 * The handler is transport-agnostic: the owner's backend mounts
 * it at /api/content and supplies the store + key records from
 * the website's own database. Kelik never holds keys or content
 * centrally. In Studio, the same handler runs against an
 * in-browser store so owners can try every endpoint before
 * deploying it — labelled local mode in the UI.
 */
export type ApiScope = "content:read" | "content:write";
export interface ApiKeyRecord {
    id: string;
    name: string;
    /** First 12 chars of the key, for recognising it in lists. */
    prefix: string;
    /** SHA-256 hex of the full key — the key itself is never stored. */
    hash: string;
    scopes: ApiScope[];
    createdAt: string;
    lastUsedAt: string | null;
    revoked: boolean;
}
export interface ContentRecord {
    id: string;
    slug: string;
    title: string;
    status: "draft" | "published";
    /** Free-form fields (body, excerpt, price, …) as JSON values. */
    fields: Record<string, unknown>;
    createdAt: string;
    updatedAt: string;
}
/** collection name → records. "pages" and "posts" are built in. */
export type ContentStore = Record<string, ContentRecord[]>;
export interface ApiRequest {
    method: string;
    /** Path under the mount point, e.g. "/pages/home". */
    path: string;
    query?: Record<string, string>;
    headers?: Record<string, string>;
    body?: unknown;
}
export interface ApiResponse {
    status: number;
    headers: Record<string, string>;
    body: unknown;
    /** Store after the request (writes return a new store). */
    store: ContentStore;
    /** Key records after the request (last-used stamps). */
    keys: ApiKeyRecord[];
}
export declare function sha256Hex(text: string): string;
/**
 * Create an API key. The plaintext is returned exactly once —
 * store only `record` (hash + prefix) in the website's database.
 */
export declare function createApiKey(name: string, scopes: ApiScope[], now?: string): {
    key: string;
    record: ApiKeyRecord;
};
export declare function revokeApiKey(keys: ApiKeyRecord[], id: string): ApiKeyRecord[];
export declare function slugifyContent(value: string): string;
/** Seed a store from Studio pages (titles from page names). */
export declare function contentStoreFromPages(pages: {
    name: string;
    path: string;
}[], now?: string): ContentStore;
/**
 * Handle one REST request against the content store.
 *
 * Routes (mount at /api/content):
 *   GET    /                      list collections + counts
 *   GET    /:collection           list records (?status, ?q, ?limit, ?offset)
 *   GET    /:collection/:slug     one record
 *   POST   /:collection           create (content:write)
 *   PUT    /:collection/:slug     replace fields/title/status (content:write)
 *   DELETE /:collection/:slug     delete (content:write)
 *
 * Every route needs a Bearer API key; read keys cannot write,
 * and read keys only ever see published records.
 */
export declare function handleContentApiRequest(store: ContentStore, keys: ApiKeyRecord[], request: ApiRequest, now?: string): ApiResponse;
/** Endpoint documentation (Markdown) for the owner's developers. */
export declare function contentApiDocs(baseUrl?: string): string;
