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

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import type { DataTableSchema } from "../data/schema.js";
import type { LiveRow } from "./model.js";
import { liveWrite, readLocalTable } from "./write.js";

export interface LiveServeOptions {
  distDir: string;
  storeFile: string;
  tables: Map<string, DataTableSchema>;
  token: string;
}

const CONTENT_TYPES: Record<string, string> = {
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

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(text);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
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

async function parseJsonBody(req: IncomingMessage): Promise<unknown> {
  const text = await readBody(req);
  if (text.trim() === "") return null;
  return JSON.parse(text) as unknown;
}

/** Create (but do not listen) the live demo server. */
export function createLiveServer(options: LiveServeOptions): Server {
  const { distDir, storeFile, tables, token } = options;

  const handleApi = async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> => {
    const parts = url.pathname.split("/").filter(Boolean).slice(2); // after /api/live
    const tableName = decodeURIComponent(parts[0] ?? "").replace(/\.json$/, "");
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
    // Writes: token-gated, schema-validated.
    if (req.headers["x-kelik-admin"] !== token) {
      sendJson(res, 401, { ok: false, errors: ["writes need the x-kelik-admin token"] });
      return;
    }
    if (method === "PUT" && parts.length === 1) {
      const body = (await parseJsonBody(req)) as { rows?: unknown; version?: unknown } | null;
      const rows = body?.rows;
      if (!Array.isArray(rows)) {
        sendJson(res, 422, { ok: false, errors: ["PUT needs { rows: [...] }"] });
        return;
      }
      const result = await liveWrite(table, rows as LiveRow[], { kind: "local", file: storeFile }, {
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
      const body = (await parseJsonBody(req)) as { row?: unknown } | null;
      if (body?.row === null || typeof body?.row !== "object" || Array.isArray(body?.row)) {
        sendJson(res, 422, { ok: false, errors: ["POST needs { row: {...} }"] });
        return;
      }
      const current = readLocalTable(storeFile, tableName);
      const result = await liveWrite(table, [...current.rows, body.row as LiveRow], { kind: "local", file: storeFile });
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

  const handleStatic = (res: ServerResponse, url: URL): void => {
    const pathname = decodeURIComponent(url.pathname);
    const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const filePath = path.resolve(distDir, rel);
    // Path traversal guard: the resolved file must stay in dist.
    if (!filePath.startsWith(path.resolve(distDir) + path.sep) && filePath !== path.resolve(distDir)) {
      sendJson(res, 403, { ok: false, errors: ["forbidden"] });
      return;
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
      handleApi(req, res, url).catch((err: unknown) => {
        sendJson(res, 500, { ok: false, errors: [err instanceof Error ? err.message : String(err)] });
      });
      return;
    }
    handleStatic(res, url);
  });
}
