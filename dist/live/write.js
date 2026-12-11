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
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { acceptLivePayload, liveFieldSpecs, validateLiveRows, } from "./model.js";
const ROW_META_KEYS = new Set(["id", "created_at", "_deleted", "_rev"]);
/**
 * Validate a candidate row set for a live write: every row must
 * be an object, carry only schema fields (plus row metadata),
 * and satisfy the typed schema. Returns error strings (empty =
 * valid). This is the server-side gate the Editor's REST layer
 * relies on — the browser's own validation is never trusted.
 */
export function validateLiveWrite(table, rows) {
    if (!Array.isArray(rows))
        return ["rows must be an array"];
    const errors = [];
    const fieldNames = new Set(table.fields.map((f) => f.name));
    rows.forEach((row, index) => {
        if (row === null || typeof row !== "object" || Array.isArray(row)) {
            errors.push(`row ${index + 1} is not an object`);
            return;
        }
        for (const key of Object.keys(row)) {
            if (!fieldNames.has(key) && !ROW_META_KEYS.has(key)) {
                errors.push(`row ${index + 1} carries unknown field "${key}"`);
            }
        }
    });
    if (errors.length > 0)
        return errors;
    return validateLiveRows(liveFieldSpecs(table), rows);
}
/** Ensure every row carries a stable string id. */
export function ensureRowIds(rows) {
    return rows.map((row) => typeof row.id === "string" && row.id !== "" ? row : { ...row, id: randomUUID() });
}
/**
 * Write a full replacement row set for a live table. Validates
 * first; on validation failure nothing is sent. `expectedRev`
 * (GitHub/local) guards against lost updates: when set and the
 * backend has moved on, the write is refused as a conflict.
 */
export async function liveWrite(table, rows, target, options = {}) {
    const errors = validateLiveWrite(table, rows);
    if (errors.length > 0)
        return { ok: false, errors };
    const withIds = ensureRowIds(rows);
    const doFetch = options.fetchImpl ?? fetch;
    try {
        if (target.kind === "local")
            return writeLocal(table.name, withIds, target.file, options.expectedRev);
        if (target.kind === "supabase")
            return await writeSupabase(table, withIds, target, doFetch);
        if (target.kind === "mysql" || target.kind === "postgres")
            return await writeSql(table, withIds, target);
        return await writeGithub(table, withIds, target, doFetch, options.expectedRev);
    }
    catch (err) {
        return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
    }
}
function readLocalStore(file) {
    if (!existsSync(file))
        return { tables: {} };
    try {
        const parsed = JSON.parse(readFileSync(file, "utf8"));
        return parsed && typeof parsed === "object" && parsed.tables ? parsed : { tables: {} };
    }
    catch {
        return { tables: {} };
    }
}
function writeLocal(table, rows, file, expectedRev) {
    const store = readLocalStore(file);
    const current = store.tables[table] ?? { version: 0, rows: [] };
    if (expectedRev !== undefined && expectedRev !== current.version) {
        return { ok: false, errors: [`conflict: "${table}" is at version ${current.version}, not ${expectedRev} — reload before saving`] };
    }
    const next = { version: current.version + 1, rows };
    store.tables[table] = next;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(store, null, 2)}\n`);
    return { ok: true, version: next.version };
}
/** Read a table from the local store (kelik live serve). */
export function readLocalTable(file, table) {
    return readLocalStore(file).tables[table] ?? { version: 0, rows: [] };
}
/** Seed a local store table only when absent (demo snapshots). */
export function seedLocalTable(file, table, rows) {
    const store = readLocalStore(file);
    if (store.tables[table] !== undefined)
        return;
    store.tables[table] = { version: 1, rows: ensureRowIds(rows) };
    writeFileSync(file, `${JSON.stringify(store, null, 2)}\n`);
}
// --- MySQL / Postgres (spec 3.14, Studio Database Choice) ---------------
async function writeSql(table, rows, target) {
    const { openSqlExecutor, plainSqlError, sqlReplaceRows } = await import("../studio/database.js");
    const open = target.openExecutor ?? openSqlExecutor;
    const executor = await open(target.kind, target.connection);
    try {
        const { version } = await sqlReplaceRows(executor, target.kind, table, target.connection.tablePrefix, rows);
        return { ok: true, version };
    }
    catch (err) {
        return { ok: false, errors: [plainSqlError(err, target.kind, target.connection)] };
    }
    finally {
        await executor.close().catch(() => undefined);
    }
}
// --- Supabase (PostgREST, service key) ----------------------------------
async function writeSupabase(table, rows, target, doFetch) {
    const base = `${target.url.replace(/\/+$/, "")}/rest/v1/${encodeURIComponent(table.name)}`;
    const headers = {
        apikey: target.serviceKey,
        Authorization: `Bearer ${target.serviceKey}`,
        "Content-Type": "application/json",
    };
    // Remove rows that no longer exist, then upsert the new set.
    const existingRes = await doFetch(`${base}?select=id`, { headers });
    if (!existingRes.ok)
        throw new Error(`Supabase read failed (${existingRes.status})`);
    const existing = (await existingRes.json());
    const keep = new Set(rows.map((r) => String(r.id)));
    const removed = existing.map((r) => r.id).filter((id) => !keep.has(id));
    if (removed.length > 0) {
        const list = removed.map((id) => `"${id}"`).join(",");
        const del = await doFetch(`${base}?id=in.(${list})`, { method: "DELETE", headers });
        if (!del.ok)
            throw new Error(`Supabase delete failed (${del.status})`);
    }
    if (rows.length > 0) {
        const upsert = await doFetch(`${base}?on_conflict=id`, {
            method: "POST",
            headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
            body: JSON.stringify(rows),
        });
        if (!upsert.ok)
            throw new Error(`Supabase upsert failed (${upsert.status})`);
    }
    return { ok: true, version: rows.length };
}
// --- GitHub (Contents API commit) ---------------------------------------
async function writeGithub(table, rows, target, doFetch, expectedRev) {
    const branch = target.branch ?? "main";
    const api = `https://api.github.com/repos/${target.repo}/contents/data/${encodeURIComponent(table.name)}.json`;
    const headers = {
        Authorization: `Bearer ${target.token}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
    };
    let sha;
    let rev = 0;
    const getRes = await doFetch(`${api}?ref=${encodeURIComponent(branch)}`, { headers });
    if (getRes.ok) {
        const file = (await getRes.json());
        sha = file.sha;
        if (typeof file.content === "string") {
            try {
                const current = JSON.parse(Buffer.from(file.content, "base64").toString("utf8"));
                rev = typeof current.rev === "number" ? current.rev : 0;
            }
            catch {
                rev = 0;
            }
        }
    }
    else if (getRes.status !== 404) {
        throw new Error(`GitHub read failed (${getRes.status})`);
    }
    if (expectedRev !== undefined && expectedRev !== rev) {
        return { ok: false, errors: [`conflict: "${table.name}" is at rev ${rev}, not ${expectedRev} — reload before saving`] };
    }
    const nextRev = rev + 1;
    const content = Buffer.from(`${JSON.stringify({ table: table.name, rev: nextRev, rows }, null, 2)}\n`, "utf8").toString("base64");
    const putRes = await doFetch(api, {
        method: "PUT",
        headers,
        body: JSON.stringify({
            message: `kelik live: update ${table.name} (rev ${nextRev})`,
            content,
            branch,
            ...(sha ? { sha } : {}),
        }),
    });
    if (!putRes.ok)
        throw new Error(`GitHub commit failed (${putRes.status})`);
    return { ok: true, version: nextRev };
}
// --- Reads (build-time snapshot refresh) --------------------------------
/**
 * Fetch and validate the current rows for a live binding.
 * Returns null on any failure (network, HTTP, malformed or
 * schema-invalid payload) so callers fall back to the RECORD
 * snapshot — a build never fails because a backend is down.
 */
export async function fetchLiveRows(binding, fetchImpl = fetch) {
    if (!binding.readUrl)
        return null;
    try {
        const headers = { Accept: "application/json" };
        if (binding.anonKey) {
            headers.apikey = binding.anonKey;
            headers.Authorization = `Bearer ${binding.anonKey}`;
        }
        const res = await fetchImpl(binding.readUrl, { headers });
        if (!res.ok)
            return null;
        const payload = await res.json();
        const accepted = acceptLivePayload(payload, binding.fields);
        if (accepted === null)
            return null;
        let version = null;
        if (payload !== null && typeof payload === "object" && !Array.isArray(payload)) {
            const env = payload;
            if (typeof env.version === "number")
                version = env.version;
            else if (typeof env.rev === "number")
                version = env.rev;
        }
        return { rows: accepted, version };
    }
    catch {
        return null;
    }
}
/** Field specs for a table's live projection (write validation). */
export function liveSpecsFor(table) {
    return liveFieldSpecs(table);
}
//# sourceMappingURL=write.js.map