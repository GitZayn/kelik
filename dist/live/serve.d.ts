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
import { type Server } from "node:http";
import type { DataTableSchema } from "../data/schema.js";
export interface LiveServeOptions {
    distDir: string;
    storeFile: string;
    tables: Map<string, DataTableSchema>;
    token: string;
}
/** Failed write-token attempts per address before lockout. */
export declare const LIVE_SERVE_MAX_FAILURES = 10;
/** Lockout duration after too many failed write-token attempts. */
export declare const LIVE_SERVE_LOCKOUT_MS: number;
/** Create (but do not listen) the live demo server. */
export declare function createLiveServer(options: LiveServeOptions): Server;
