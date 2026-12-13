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

/* ---------------- SHA-256 (pure, sync, browser-safe) ---------------- */

const SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const paddedLength = (((bytes.length + 9 + 63) >> 6) << 6);
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 4, (bytes.length * 8) >>> 0);
  view.setUint32(paddedLength - 8, Math.floor((bytes.length * 8) / 2 ** 32));
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15] as number, 7) ^ rotr(w[i - 15] as number, 18) ^ ((w[i - 15] as number) >>> 3);
      const s1 = rotr(w[i - 2] as number, 17) ^ rotr(w[i - 2] as number, 19) ^ ((w[i - 2] as number) >>> 10);
      w[i] = ((w[i - 16] as number) + s0 + (w[i - 7] as number) + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + (SHA_K[i] as number) + (w[i] as number)) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, "0")).join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ---------------- API keys ---------------- */

function randomHex(bytes: number): string {
  const array = new Uint8Array(bytes);
  const cryptoObj = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (!cryptoObj?.getRandomValues) throw new Error("Secure random numbers are not available in this environment.");
  cryptoObj.getRandomValues(array);
  return [...array].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Create an API key. The plaintext is returned exactly once —
 * store only `record` (hash + prefix) in the website's database.
 */
export function createApiKey(
  name: string,
  scopes: ApiScope[],
  now: string = new Date().toISOString(),
): { key: string; record: ApiKeyRecord } {
  if (!name.trim()) throw new Error("Give the key a name so you recognise it later (for example \"Mobile app\").");
  if (scopes.length === 0) throw new Error("Choose at least one scope: content:read or content:write.");
  const key = `kelik_${randomHex(24)}`;
  return {
    key,
    record: {
      id: `key-${randomHex(6)}`,
      name: name.trim(),
      prefix: key.slice(0, 12),
      hash: sha256Hex(key),
      scopes: [...new Set(scopes)],
      createdAt: now,
      lastUsedAt: null,
      revoked: false,
    },
  };
}

export function revokeApiKey(keys: ApiKeyRecord[], id: string): ApiKeyRecord[] {
  if (!keys.some((k) => k.id === id)) throw new Error(`API key "${id}" was not found.`);
  return keys.map((k) => (k.id === id ? { ...k, revoked: true } : k));
}

function authenticate(keys: ApiKeyRecord[], headers: Record<string, string>): ApiKeyRecord | null {
  const header = headers.authorization ?? headers.Authorization ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const presented = match?.[1]?.trim() ?? (headers["x-api-key"] ?? headers["X-Api-Key"] ?? "").trim();
  if (!presented) return null;
  const hash = sha256Hex(presented);
  return keys.find((k) => !k.revoked && timingSafeEqual(k.hash, hash)) ?? null;
}

/* ---------------- Content store helpers ---------------- */

export function slugifyContent(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug === "" ? "item" : slug;
}

/** Seed a store from Studio pages (titles from page names). */
export function contentStoreFromPages(
  pages: { name: string; path: string }[],
  now: string = new Date().toISOString(),
): ContentStore {
  return {
    pages: pages.map((page) => ({
      id: `page-${slugifyContent(page.path.replace(/\.html$/, ""))}`,
      slug: page.path === "index.html" ? "home" : slugifyContent(page.path.replace(/\.html$/, "")),
      title: page.name,
      status: "published" as const,
      fields: { path: page.path },
      createdAt: now,
      updatedAt: now,
    })),
    posts: [],
  };
}

const COLLECTION_RE = /^[a-z][a-z0-9-]{0,40}$/;

function publicRecord(record: ContentRecord, includeDraftFields = true): ContentRecord {
  return includeDraftFields ? record : { ...record, fields: { ...record.fields } };
}

function errorResponse(
  status: number, code: string, message: string, store: ContentStore, keys: ApiKeyRecord[],
): ApiResponse {
  return {
    status,
    headers: { "Content-Type": "application/json" },
    body: { error: { code, message } },
    store,
    keys,
  };
}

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
export function handleContentApiRequest(
  store: ContentStore,
  keys: ApiKeyRecord[],
  request: ApiRequest,
  now: string = new Date().toISOString(),
): ApiResponse {
  const method = request.method.toUpperCase();
  const segments = request.path.split("?")[0]?.split("/").filter((s) => s !== "").map(decodeURIComponent) ?? [];
  const auth = authenticate(keys, request.headers ?? {});
  if (!auth)
    return errorResponse(401, "unauthorized", "A valid API key is required. Send it as: Authorization: Bearer kelik_…", store, keys);
  const stampedKeys = keys.map((k) => (k.id === auth.id ? { ...k, lastUsedAt: now } : k));
  const canWrite = auth.scopes.includes("content:write");
  const fail = (status: number, code: string, message: string) =>
    errorResponse(status, code, message, store, stampedKeys);
  const ok = (status: number, body: unknown, nextStore: ContentStore = store): ApiResponse => ({
    status,
    headers: { "Content-Type": "application/json", ETag: `"${sha256Hex(JSON.stringify(body)).slice(0, 16)}"` },
    body,
    store: nextStore,
    keys: stampedKeys,
  });

  if (segments.length === 0) {
    if (method !== "GET") return fail(405, "method_not_allowed", "Only GET is supported on the content index.");
    const collections = Object.entries(store).map(([name, records]) => ({
      name,
      records: canWrite ? records.length : records.filter((r) => r.status === "published").length,
    }));
    return ok(200, { collections, scopes: auth.scopes });
  }

  const [collection, slug] = segments as [string, string?];
  if (!COLLECTION_RE.test(collection))
    return fail(400, "bad_collection", `Collection "${collection}" must be lowercase letters, numbers and dashes.`);
  const records = store[collection] ?? [];

  if (segments.length === 1 && method === "GET") {
    const query = request.query ?? {};
    let rows = canWrite ? [...records] : records.filter((r) => r.status === "published");
    if (query.status === "draft" || query.status === "published") {
      if (query.status === "draft" && !canWrite)
        return fail(403, "forbidden", "Drafts need a content:write key.");
      rows = rows.filter((r) => r.status === query.status);
    }
    if (query.q) {
      const needle = query.q.toLowerCase();
      rows = rows.filter((r) =>
        r.title.toLowerCase().includes(needle) ||
        JSON.stringify(r.fields).toLowerCase().includes(needle));
    }
    rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const total = rows.length;
    const offset = Math.max(0, Number(query.offset ?? 0) || 0);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 50) || 50));
    return ok(200, { collection, total, offset, limit, records: rows.slice(offset, offset + limit).map((r) => publicRecord(r)) });
  }

  if (segments.length === 1 && method === "POST") {
    if (!canWrite) return fail(403, "forbidden", "Creating content needs a content:write key.");
    const body = (request.body && typeof request.body === "object" ? request.body : {}) as Record<string, unknown>;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) return fail(422, "validation", "A title is required.");
    const newSlug = slugifyContent(typeof body.slug === "string" && body.slug.trim() ? body.slug : title);
    if (records.some((r) => r.slug === newSlug))
      return fail(409, "conflict", `A ${collection} record with slug "${newSlug}" already exists.`);
    const record: ContentRecord = {
      id: `${collection}-${randomHex(6)}`,
      slug: newSlug,
      title,
      status: body.status === "published" ? "published" : "draft",
      fields: body.fields && typeof body.fields === "object" ? (body.fields as Record<string, unknown>) : {},
      createdAt: now,
      updatedAt: now,
    };
    return ok(201, { record }, { ...store, [collection]: [...records, record] });
  }

  if (segments.length === 2) {
    const existing = records.find((r) => r.slug === slug);
    if (method === "GET") {
      if (!existing || (!canWrite && existing.status !== "published"))
        return fail(404, "not_found", `No ${collection} record "${slug}" was found.`);
      return ok(200, { record: publicRecord(existing) });
    }
    if (method === "PUT" || method === "DELETE") {
      if (!canWrite) return fail(403, "forbidden", "Changing content needs a content:write key.");
      if (!existing) return fail(404, "not_found", `No ${collection} record "${slug}" was found.`);
      if (method === "DELETE")
        return ok(200, { deleted: slug }, { ...store, [collection]: records.filter((r) => r.slug !== slug) });
      const body = (request.body && typeof request.body === "object" ? request.body : {}) as Record<string, unknown>;
      const updated: ContentRecord = {
        ...existing,
        title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : existing.title,
        status: body.status === "published" || body.status === "draft" ? body.status : existing.status,
        fields: body.fields && typeof body.fields === "object"
          ? { ...existing.fields, ...(body.fields as Record<string, unknown>) }
          : existing.fields,
        updatedAt: now,
      };
      return ok(200, { record: updated }, {
        ...store,
        [collection]: records.map((r) => (r.slug === slug ? updated : r)),
      });
    }
  }

  return fail(405, "method_not_allowed", `${method} is not supported on this route. See the API documentation.`);
}

/* ---------------- Documentation ---------------- */

/** Endpoint documentation (Markdown) for the owner's developers. */
export function contentApiDocs(baseUrl = "https://example.co.uk/api/content"): string {
  const base = baseUrl.replace(/\/$/, "");
  return [
    `# Kelik Content API`,
    ``,
    `Base URL: \`${base}\``,
    ``,
    `## Authentication`,
    ``,
    `Every request needs an API key created in Kelik Studio (API screen).`,
    `Keys are shown once and stored only as hashes in your website's own`,
    `database. Send the key as a bearer token:`,
    ``,
    "```http",
    `Authorization: Bearer kelik_your_key_here`,
    "```",
    ``,
    `Scopes: \`content:read\` (published records only) and`,
    `\`content:write\` (read everything, create, update, delete).`,
    ``,
    `## Endpoints`,
    ``,
    `| Method | Path | Scope | What it does |`,
    `| --- | --- | --- | --- |`,
    `| GET | \`/\` | read | List collections and record counts |`,
    `| GET | \`/:collection\` | read | List records. Query: \`status\`, \`q\` (search), \`limit\` (max 100), \`offset\` |`,
    `| GET | \`/:collection/:slug\` | read | One record by slug |`,
    `| POST | \`/:collection\` | write | Create a record (JSON body: \`title\`, optional \`slug\`, \`status\`, \`fields\`) |`,
    `| PUT | \`/:collection/:slug\` | write | Update title/status/fields (fields merge) |`,
    `| DELETE | \`/:collection/:slug\` | write | Delete a record |`,
    ``,
    `Built-in collections: \`pages\`, \`posts\`. Any other lowercase name`,
    `creates a collection on first write (for example \`services\`).`,
    ``,
    `## Examples`,
    ``,
    "```bash",
    `# List published posts`,
    `curl ${base}/posts -H "Authorization: Bearer kelik_your_key_here"`,
    ``,
    `# Create a draft post (write key)`,
    `curl -X POST ${base}/posts \\`,
    `  -H "Authorization: Bearer kelik_your_write_key" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"title":"Spring opening hours","status":"draft","fields":{"body":"We open at 9am."}}'`,
    ``,
    `# Publish it`,
    `curl -X PUT ${base}/posts/spring-opening-hours \\`,
    `  -H "Authorization: Bearer kelik_your_write_key" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"status":"published"}'`,
    "```",
    ``,
    `## Responses and errors`,
    ``,
    `Records look like \`{ id, slug, title, status, fields, createdAt, updatedAt }\`.`,
    `Lists return \`{ collection, total, offset, limit, records }\`.`,
    `Errors return \`{ error: { code, message } }\` with HTTP 401 (no/bad key),`,
    `403 (key lacks the scope), 404 (not found), 409 (slug already exists)`,
    `or 422 (validation). Successful responses carry an \`ETag\` header.`,
    ``,
    `## Hosting note`,
    ``,
    `The API runs on your website's own backend (the same place your`,
    `database and logins live). Kelik never holds your keys or content.`,
    `Serve it over https only, and revoke keys in Studio the moment a`,
    `key may have leaked.`,
    ``,
  ].join("\n");
}
