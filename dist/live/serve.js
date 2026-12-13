/**
 * `kelik live serve` (spec 3.12): the local live-mode demo
 * endpoint. Serves the built site statically and exposes the
 * live REST shape the Editor admin talks to, backed by a local
 * JSON store:
 *
 *   GET    /api/live/:table            → { table, version, rows } (+ ETag)
 *   GET    /api/live/:table.json       → same (the readUrl shape)
 *   PUT    /api/live/:table            → replace rows { rows, version? }
 *   POST   /api/live/:table/rows       → append one row { row }
 *   DELETE /api/live/:table/rows/:id   → remove one row
 *
 * Reads are public (the page runtime fetches them anonymously).
 * Writes require the `x-kelik-admin` header to match the server
 * token (KELIK_LIVE_TOKEN, or a generated token printed at
 * startup) and are validated against the typed DATA schema
 * server-side before anything is stored — an invalid edit gets
 * 422 with the schema errors, never a broken page.
 *
 * This is a local development/demo server: single process, no
 * TLS, token auth only. Production writes go through the
 * Editor admin with real auth (docs/EDITOR-SECURITY.md) into
 * the same liveWrite() validation.
 */
import { createServer } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { liveWrite, readLocalTable } from "./write.js";
const CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".txt": "text/plain; charset=utf-8",
};
function sendJson(res, status, body, headers = {}) {
    const text = JSON.stringify(body);
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...headers,
    });
    res.end(text);
}
function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on("data", (chunk) => {
            size += chunk.length;
            if (size > 1_000_000) {
                reject(new Error("request body too large"));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        req.on("error", reject);
    });
}
async function parseJsonBody(req) {
    const text = await readBody(req);
    if (text.trim() === "")
        return null;
    return JSON.parse(text);
}
/** Failed write-token attempts per address before lockout. */
export const LIVE_SERVE_MAX_FAILURES = 10;
/** Lockout duration after too many failed write-token attempts. */
export const LIVE_SERVE_LOCKOUT_MS = 5 * 60_000;
/** Constant-time token comparison (hash first: no length leak). */
function tokenMatches(presented, token) {
    if (typeof presented !== "string" || presented === "" || token === "")
        return false;
    const a = createHash("sha256").update(presented).digest();
    const b = createHash("sha256").update(token).digest();
    return timingSafeEqual(a, b);
}
/** Create (but do not listen) the live demo server. */
export function createLiveServer(options) {
    const { distDir, storeFile, tables, token } = options;
    // Server-side attempt lockout: the client-side backoff in the
    // data runtime is advisory only (anyone can call this API
    // directly), so guessing the write token is throttled here.
    // Per remote address; a correct token resets the counter.
    const failures = new Map();
    const handleApi = async (req, res, url) => {
        const parts = url.pathname.split("/").filter(Boolean).slice(2); // after /api/live
        let tableName;
        try {
            tableName = decodeURIComponent(parts[0] ?? "").replace(/\.json$/, "");
        }
        catch {
            sendJson(res, 400, { ok: false, errors: ["malformed path"] });
            return;
        }
        const table = tables.get(tableName);
        if (table === undefined) {
            sendJson(res, 404, { ok: false, errors: [`unknown live table "${tableName}"`] });
            return;
        }
        const method = req.method ?? "GET";
        if (method === "GET" && parts.length === 1) {
            const { version, rows } = readLocalTable(storeFile, tableName);
            const etag = `"v${version}"`;
            if (req.headers["if-none-match"] === etag) {
                res.writeHead(304, { ETag: etag });
                res.end();
                return;
            }
            sendJson(res, 200, { table: tableName, version, rows }, { ETag: etag });
            return;
        }
        // Writes: token-gated (constant-time, attempt lockout),
        // schema-validated.
        const remote = req.socket.remoteAddress ?? "unknown";
        const failure = failures.get(remote);
        if (failure && failure.lockedUntil > Date.now()) {
            sendJson(res, 429, { ok: false, errors: ["too many failed write-token attempts — locked out, try again later"] });
            return;
        }
        if (!tokenMatches(req.headers["x-kelik-admin"], token)) {
            const count = (failure?.count ?? 0) + 1;
            failures.set(remote, {
                count,
                lockedUntil: count >= LIVE_SERVE_MAX_FAILURES ? Date.now() + LIVE_SERVE_LOCKOUT_MS : 0,
            });
            sendJson(res, 401, { ok: false, errors: ["writes need the x-kelik-admin token"] });
            return;
        }
        failures.delete(remote);
        if (method === "PUT" && parts.length === 1) {
            const body = (await parseJsonBody(req));
            const rows = body?.rows;
            if (!Array.isArray(rows)) {
                sendJson(res, 422, { ok: false, errors: ["PUT needs { rows: [...] }"] });
                return;
            }
            const result = await liveWrite(table, rows, { kind: "local", file: storeFile }, {
                expectedRev: typeof body?.version === "number" ? body.version : undefined,
            });
            if (!result.ok) {
                const conflict = (result.errors ?? []).some((e) => e.startsWith("conflict:"));
                sendJson(res, conflict ? 409 : 422, { ok: false, errors: result.errors ?? [] });
                return;
            }
            sendJson(res, 200, { ok: true, version: result.version });
            return;
        }
        if (method === "POST" && parts.length === 2 && parts[1] === "rows") {
            const body = (await parseJsonBody(req));
            if (body?.row === null || typeof body?.row !== "object" || Array.isArray(body?.row)) {
                sendJson(res, 422, { ok: false, errors: ["POST needs { row: {...} }"] });
                return;
            }
            const current = readLocalTable(storeFile, tableName);
            const result = await liveWrite(table, [...current.rows, body.row], { kind: "local", file: storeFile });
            if (!result.ok) {
                sendJson(res, 422, { ok: false, errors: result.errors ?? [] });
                return;
            }
            sendJson(res, 200, { ok: true, version: result.version });
            return;
        }
        if (method === "DELETE" && parts.length === 3 && parts[1] === "rows") {
            const id = decodeURIComponent(parts[2] ?? "");
            const current = readLocalTable(storeFile, tableName);
            const next = current.rows.filter((r) => String(r.id) !== id);
            if (next.length === current.rows.length) {
                sendJson(res, 404, { ok: false, errors: [`no row with id "${id}"`] });
                return;
            }
            const result = await liveWrite(table, next, { kind: "local", file: storeFile });
            if (!result.ok) {
                sendJson(res, 422, { ok: false, errors: result.errors ?? [] });
                return;
            }
            sendJson(res, 200, { ok: true, version: result.version });
            return;
        }
        sendJson(res, 405, { ok: false, errors: [`${method} not supported here`] });
    };
    const handleStatic = (res, url) => {
        let pathname;
        try {
            pathname = decodeURIComponent(url.pathname);
        }
        catch {
            sendJson(res, 400, { ok: false, errors: ["malformed path"] });
            return;
        }
        const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
        // Path traversal guard: the resolved file must stay in dist —
        // checked on the real path too, so a symlink planted in dist
        // cannot serve files outside it.
        const distReal = (() => {
            try {
                return realpathSync(distDir);
            }
            catch {
                return path.resolve(distDir);
            }
        })();
        const filePath = path.resolve(distReal, rel);
        const inside = (p) => p === distReal || p.startsWith(distReal + path.sep);
        if (!inside(filePath)) {
            sendJson(res, 403, { ok: false, errors: ["forbidden"] });
            return;
        }
        if (existsSync(filePath)) {
            let real;
            try {
                real = realpathSync(filePath);
            }
            catch {
                real = filePath;
            }
            if (!inside(real)) {
                sendJson(res, 403, { ok: false, errors: ["forbidden"] });
                return;
            }
        }
        if (!existsSync(filePath) || !statSync(filePath).isFile()) {
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Not found");
            return;
        }
        const type = CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
        res.end(readFileSync(filePath));
    };
    return createServer((req, res) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        if (url.pathname.startsWith("/api/live/")) {
            handleApi(req, res, url).catch((err) => {
                sendJson(res, 500, { ok: false, errors: [err instanceof Error ? err.message : String(err)] });
            });
            return;
        }
        handleStatic(res, url);
    });
}
//# sourceMappingURL=serve.js.map