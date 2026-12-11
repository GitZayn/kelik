/**
 * Live-Data writes (spec 3.12): the server-side half of live
 * mode. The admin (Studio/Editor, or the `kelik live serve`
 * demo endpoint) calls liveWrite with the full replacement row
 * set for a table; the write is validated against the typed
 * DATA schema BEFORE anything reaches the backend, so a bad
 * edit can never publish broken content. Backends:
 *
 *   - Supabase: PostgREST upsert with the service key (from the
 *     environment, never from source). Requests are JSON bodies
 *     — parameterised by construction, no string-built SQL.
 *     RLS stays the boundary for anonymous reads; the service
 *     key never ships to the browser.
 *   - GitHub: Contents API commit of data/<table>.json with a
 *     rev check, so two editors cannot silently clobber each
 *     other (a stale rev is a conflict, not an overwrite).
 *   - Local: a JSON file store, used by `kelik live serve` for
 *     local development and demos.
 *
 * Reads (fetchLiveRows) power build-time snapshot refresh:
 * `kelik build` fetches each live table and bakes the freshest
 * valid rows into the snapshot; any failure falls back to the
 * RECORD seeds.
 */
import type { DataTableSchema } from "../data/schema.js";
import { type LiveBinding, type LiveFieldSpec, type LiveRow } from "./model.js";
export type LiveWriteTarget = {
    kind: "supabase";
    url: string;
    serviceKey: string;
} | {
    kind: "github";
    repo: string;
    branch?: string;
    token: string;
} | {
    kind: "local";
    file: string;
} | {
    kind: "mysql" | "postgres";
    connection: import("../studio/database.js").SqlConnectionInput;
    /** Injectable driver factory (tests/demos use a fake). */
    openExecutor?: import("../studio/database.js").SqlExecutorFactory;
};
export interface LiveWriteResult {
    ok: boolean;
    /** Backend version after the write (rev / row count / store version). */
    version?: number;
    errors?: string[];
}
type FetchImpl = typeof fetch;
/**
 * Validate a candidate row set for a live write: every row must
 * be an object, carry only schema fields (plus row metadata),
 * and satisfy the typed schema. Returns error strings (empty =
 * valid). This is the server-side gate the Editor's REST layer
 * relies on — the browser's own validation is never trusted.
 */
export declare function validateLiveWrite(table: DataTableSchema, rows: unknown): string[];
/** Ensure every row carries a stable string id. */
export declare function ensureRowIds(rows: LiveRow[]): LiveRow[];
/**
 * Write a full replacement row set for a live table. Validates
 * first; on validation failure nothing is sent. `expectedRev`
 * (GitHub/local) guards against lost updates: when set and the
 * backend has moved on, the write is refused as a conflict.
 */
export declare function liveWrite(table: DataTableSchema, rows: LiveRow[], target: LiveWriteTarget, options?: {
    fetchImpl?: FetchImpl;
    expectedRev?: number;
}): Promise<LiveWriteResult>;
/** Read a table from the local store (kelik live serve). */
export declare function readLocalTable(file: string, table: string): {
    version: number;
    rows: LiveRow[];
};
/** Seed a local store table only when absent (demo snapshots). */
export declare function seedLocalTable(file: string, table: string, rows: LiveRow[]): void;
/**
 * Fetch and validate the current rows for a live binding.
 * Returns null on any failure (network, HTTP, malformed or
 * schema-invalid payload) so callers fall back to the RECORD
 * snapshot — a build never fails because a backend is down.
 */
export declare function fetchLiveRows(binding: Pick<LiveBinding, "readUrl" | "anonKey" | "fields">, fetchImpl?: FetchImpl): Promise<{
    rows: LiveRow[];
    version: number | null;
} | null>;
/** Field specs for a table's live projection (write validation). */
export declare function liveSpecsFor(table: DataTableSchema): LiveFieldSpec[];
export {};
