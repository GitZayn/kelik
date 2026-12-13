/**
 * Kelik Data MySQL/PostgreSQL backends (spec 3.8) — generated API.
 *
 * Browsers cannot speak MySQL/Postgres wire protocols, so Kelik
 * generates a thin serverless API that sits between the page and
 * the owner's database:
 *
 *   page runtime ──HTTPS JSON──▶ generated API ──SQL──▶ MySQL/Postgres
 *
 * The API core (`createKelikSqlApi`) is platform-neutral: it takes
 * a `query(sql, params)` executor and returns a fetch-style
 * handler. The generated Vercel and Cloudflare Worker wrappers
 * supply executors backed by `pg` / `mysql2`. Every value reaches
 * SQL as a bound parameter (`?` for MySQL, `$n` for Postgres);
 * identifiers come only from the generated allowlist config, so
 * request input can never become SQL syntax. Database credentials
 * and the token-signing secret live only in the API's environment.
 *
 * Auth: email + password against `kelik_users` (salted PBKDF2),
 * HMAC-signed bearer tokens. Access control mirrors the DATA
 * PERMIT matrix: public reads strip PRIVATE fields, owner-row
 * scope filters to the caller's rows, queue submissions are
 * forced to status=pending, and only moderators (a write role)
 * may change status. ENCRYPTED fields pass through as ciphertext
 * — the API never sees their plaintext.
 */
import { effectivePermits } from "../schema.js";
import { sqlIdent, sqlPrefix } from "./sqlgen.js";
/** Build the allowlist config embedded in the generated API. */
export function sqlApiConfig(tables, prefix = "") {
    prefix = sqlPrefix(prefix);
    return {
        usersTable: `${prefix === "" ? "kelik_" : prefix}users`,
        liveTables: {
            content: prefix === "" ? "kelik_live_content" : `${prefix}live_content`,
            products: prefix === "" ? "kelik_live_products" : `${prefix}live_products`,
            orders: prefix === "" ? "kelik_live_orders" : `${prefix}live_orders`,
        },
        tables: tables.map((table) => {
            const owner = table.fields.find((f) => f.owner);
            return {
                name: table.name,
                sqlName: `${prefix}${sqlIdent(table.name)}`,
                submit: table.submit,
                public: table.public === true,
                ownerField: owner?.name ?? null,
                ownerSqlName: owner ? sqlIdent(owner.name) : null,
                permits: table.permits ?? effectivePermits({ public: table.public, fields: table.fields }),
                fields: table.fields.map((f) => ({
                    name: f.name,
                    sqlName: sqlIdent(f.name),
                    type: f.type.toUpperCase(),
                    private: f.private === true,
                    encrypted: f.encrypted === true,
                    required: f.required === true,
                    ...(f.choices && f.choices.length > 0 ? { choices: [...f.choices] } : {}),
                    ...(f.relation !== undefined ? { relation: f.relation } : {}),
                    owner: f.owner === true,
                    perUser: f.perUser === true,
                })),
            };
        }),
    };
}
function createKelikSqlApi(options) {
    const query = options.query;
    const secret = String(options.secret || "");
    const allowedOrigin = options.allowedOrigin || "*";
    const tables = {};
    for (const t of CONFIG.tables)
        tables[t.name] = t;
    const loginAttempts = new Map();
    const submitAttempts = new Map();
    // Bounded rate-limit bookkeeping: prune expired windows and cap
    // the map so rotating IPs/emails cannot grow it without bound
    // (memory exhaustion on a long-lived instance).
    function rateLimited(map, key, limit, windowMs) {
        const now = Date.now();
        if (map.size > 10000) {
            for (const [k, times] of map) {
                if (times.every((t) => now - t >= windowMs))
                    map.delete(k);
            }
            if (map.size > 10000)
                map.clear();
        }
        const attempts = (map.get(key) || []).filter((t) => now - t < windowMs);
        if (attempts.length >= limit) {
            map.set(key, attempts);
            return true;
        }
        attempts.push(now);
        map.set(key, attempts);
        return false;
    }
    function clientIp(request) {
        return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "unknown";
    }
    function corsHeaders(request) {
        const origin = request.headers.get("origin");
        return {
            // Reflect only the configured origin. Reflecting *any*
            // Origin would silently turn a locked-down deployment into
            // a wildcard one (bearer tokens are not cookies, but queue
            // submission and login should not be callable cross-site
            // from arbitrary pages when the owner set an origin).
            "Access-Control-Allow-Origin": allowedOrigin === "*" ? "*" : origin === allowedOrigin ? origin : allowedOrigin,
            "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
            "Access-Control-Max-Age": "86400",
            Vary: "Origin",
        };
    }
    function json(request, status, body) {
        return new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json", ...corsHeaders(request) },
        });
    }
    function fail(request, status, code, message) {
        return json(request, status, { error: { code, message } });
    }
    /* ---- base64 helpers (environment-neutral) ---- */
    const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    function b64Encode(bytes) {
        let out = "";
        for (let i = 0; i < bytes.length; i += 3) {
            const a = bytes[i];
            const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
            const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
            out += B64[a >> 2];
            out += B64[((a & 3) << 4) | (b >> 4)];
            out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : "=";
            out += i + 2 < bytes.length ? B64[c & 63] : "=";
        }
        return out;
    }
    function b64Decode(text) {
        const clean = String(text).replace(/[^A-Za-z0-9+/=]/g, "");
        const out = [];
        let buffer = 0;
        let bits = 0;
        for (const ch of clean) {
            if (ch === "=")
                break;
            const value = B64.indexOf(ch);
            if (value < 0)
                continue;
            buffer = (buffer << 6) | value;
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                out.push((buffer >> bits) & 255);
            }
        }
        return new Uint8Array(out);
    }
    function b64urlEncode(bytes) {
        return b64Encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    }
    function b64urlDecode(text) {
        return b64Decode(String(text).replace(/-/g, "+").replace(/_/g, "/"));
    }
    function utf8(text) {
        return new TextEncoder().encode(text);
    }
    function fromUtf8(bytes) {
        return new TextDecoder().decode(bytes);
    }
    function timingSafeEqual(a, b) {
        if (a.length !== b.length)
            return false;
        let diff = 0;
        for (let i = 0; i < a.length; i++)
            diff |= a[i] ^ b[i];
        return diff === 0;
    }
    /* ---- tokens + passwords ---- */
    async function hmacKey() {
        return crypto.subtle.importKey("raw", utf8(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
    }
    async function signToken(user) {
        const now = Math.floor(Date.now() / 1000);
        const header = b64urlEncode(utf8(JSON.stringify({ alg: "HS256", typ: "KELIK" })));
        const payload = b64urlEncode(utf8(JSON.stringify({ sub: user.id, email: user.email, role: user.role, iat: now, exp: now + 12 * 3600 })));
        const data = header + "." + payload;
        const sig = await crypto.subtle.sign("HMAC", await hmacKey(), utf8(data));
        return data + "." + b64urlEncode(new Uint8Array(sig));
    }
    async function verifyToken(token) {
        const parts = String(token).split(".");
        if (parts.length !== 3)
            return null;
        const data = parts[0] + "." + parts[1];
        let ok = false;
        try {
            ok = await crypto.subtle.verify("HMAC", await hmacKey(), b64urlDecode(parts[2]), utf8(data));
        }
        catch {
            return null;
        }
        if (!ok)
            return null;
        let payload;
        try {
            payload = JSON.parse(fromUtf8(b64urlDecode(parts[1])));
        }
        catch {
            return null;
        }
        const nowSec = Math.floor(Date.now() / 1000);
        if (!payload ||
            typeof payload.sub !== "string" ||
            payload.sub === "" ||
            typeof payload.email !== "string" ||
            payload.email === "" ||
            typeof payload.exp !== "number" ||
            payload.exp < nowSec ||
            (typeof payload.iat === "number" && payload.iat > nowSec + 60)) {
            return null;
        }
        // The role claim is NOT trusted: the handler re-reads the
        // user row and uses the database role, so demotion, deletion
        // or an email change takes effect immediately instead of at
        // token expiry (12h). No default role is invented here.
        return { id: payload.sub, email: payload.email, role: "" };
    }
    async function verifyPassword(password, stored) {
        const parts = String(stored || "").split("$");
        if (parts.length !== 4 || parts[0] !== "pbkdf2")
            return false;
        const iterations = Number(parts[1]);
        if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 2000000)
            return false;
        const salt = b64Decode(parts[2]);
        const expected = b64Decode(parts[3]);
        if (salt.length < 8 || salt.length > 64 || expected.length < 16 || expected.length > 64)
            return false;
        const material = await crypto.subtle.importKey("raw", utf8(password), "PBKDF2", false, ["deriveBits"]);
        const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, material, expected.length * 8);
        return timingSafeEqual(new Uint8Array(bits), expected);
    }
    /* ---- SQL construction: identifiers from the allowlist only,
           every value a bound parameter ---- */
    function qid(name) {
        if (!/^[A-Za-z0-9_]+$/.test(name))
            throw new Error("invalid identifier");
        return DIALECT === "mysql" ? "`" + name + "`" : '"' + name + '"';
    }
    function makeParams() {
        const list = [];
        return {
            list,
            add(value) {
                list.push(value);
                return DIALECT === "mysql" ? "?" : "$" + list.length;
            },
        };
    }
    async function run(sql, params) {
        const result = await query(sql, params);
        if (Array.isArray(result))
            return result;
        if (result && Array.isArray(result.rows))
            return result.rows;
        return [];
    }
    function columnsOf(table) {
        const cols = ["id", "created_at", "updated_at"];
        if (table.submit === "queue")
            cols.push("status");
        for (const f of table.fields)
            cols.push(f.sqlName);
        return cols;
    }
    function selectList(table) {
        return columnsOf(table).map(qid).join(", ");
    }
    /* ---- access control (PERMIT matrix) ---- */
    function roleIn(actors, user) {
        return !!user && actors.includes(user.role);
    }
    function readScope(table, user) {
        const actors = table.permits.read;
        if (actors.includes("public"))
            return { ok: true, own: false };
        if (roleIn(actors, user))
            return { ok: true, own: false };
        if (user && actors.includes("authenticated"))
            return { ok: true, own: false };
        if (user && actors.includes("owner-row") && table.ownerSqlName)
            return { ok: true, own: true };
        return { ok: false, own: false };
    }
    function canSeePrivate(table, user, row) {
        if (!user)
            return false;
        if (roleIn(table.permits.read, user))
            return true;
        if (table.ownerSqlName &&
            row &&
            String(row[table.ownerSqlName]) === String(user.id) &&
            table.permits.read.includes("owner-row")) {
            return true;
        }
        return false;
    }
    function canCreate(table, user, queueMode) {
        if (queueMode && table.submit === "queue")
            return true;
        const actors = table.permits.write;
        if (roleIn(actors, user))
            return true;
        if (user && actors.includes("authenticated"))
            return true;
        if (user && actors.includes("owner-row") && table.ownerSqlName)
            return true;
        if (actors.includes("public"))
            return true;
        return false;
    }
    function canModerate(table, user) {
        return roleIn(table.permits.write, user);
    }
    function canUpdate(table, user, row) {
        if (!user)
            return false;
        const actors = table.permits.write;
        if (roleIn(actors, user))
            return true;
        if (actors.includes("authenticated"))
            return true;
        if (actors.includes("owner-row") &&
            table.ownerSqlName &&
            row &&
            String(row[table.ownerSqlName]) === String(user.id)) {
            return true;
        }
        return false;
    }
    function canDelete(table, user, row) {
        if (!user)
            return false;
        const actors = table.permits.delete;
        if (roleIn(actors, user))
            return true;
        if (actors.includes("authenticated"))
            return true;
        if (actors.includes("owner-row") &&
            table.ownerSqlName &&
            row &&
            String(row[table.ownerSqlName]) === String(user.id)) {
            return true;
        }
        return false;
    }
    function shapeRow(table, row, user) {
        const out = { id: row.id, created_at: row.created_at, updated_at: row.updated_at };
        if (table.submit === "queue")
            out.status = row.status;
        const seePrivate = canSeePrivate(table, user, row);
        for (const f of table.fields) {
            if (f.private && !seePrivate)
                continue;
            const value = row[f.sqlName];
            out[f.name] = value === undefined ? null : value;
        }
        return out;
    }
    /* ---- input validation / coercion ---- */
    function coerceField(field, value) {
        if (value === null || value === undefined || value === "")
            return { ok: true, value: null };
        if (field.encrypted) {
            // Ciphertext passes through untouched (string or JSON object).
            return { ok: true, value: typeof value === "string" ? value : JSON.stringify(value) };
        }
        switch (field.type) {
            case "NUMBER":
            case "MONEY": {
                const n = Number(value);
                if (!Number.isFinite(n))
                    return { ok: false, error: field.name + " must be a number" };
                return { ok: true, value: n };
            }
            case "BOOL":
                return { ok: true, value: value === true || value === 1 || value === "true" || value === "on" };
            case "DATE": {
                const text = String(value);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(text))
                    return { ok: false, error: field.name + " must be a date (YYYY-MM-DD)" };
                return { ok: true, value: text };
            }
            case "CHOICE": {
                const text = String(value);
                if (field.choices && !field.choices.includes(text)) {
                    return { ok: false, error: field.name + " must be one of: " + field.choices.join(", ") };
                }
                return { ok: true, value: text };
            }
            case "EMAIL": {
                const text = String(value).trim();
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))
                    return { ok: false, error: field.name + " must be an email address" };
                return { ok: true, value: text };
            }
            default: {
                const text = String(value);
                if (text.length > 10000)
                    return { ok: false, error: field.name + " is too long" };
                return { ok: true, value: text };
            }
        }
    }
    function validateFields(table, input, partial) {
        const values = new Map();
        const known = new Map();
        for (const f of table.fields)
            known.set(f.name, f);
        for (const key of Object.keys(input || {})) {
            if (key === "id" || key === "status" || key === "mode")
                continue;
            if (!known.has(key))
                return { values, error: "unknown field: " + key };
        }
        for (const field of table.fields) {
            if (field.owner)
                continue; // stamped by the API, never accepted
            const present = input && Object.prototype.hasOwnProperty.call(input, field.name);
            if (!present) {
                if (!partial && field.required)
                    return { values, error: field.name + " is required" };
                continue;
            }
            const coerced = coerceField(field, input[field.name]);
            if (!coerced.ok)
                return { values, error: coerced.error };
            if (field.required && (coerced.value === null || coerced.value === "")) {
                return { values, error: field.name + " is required" };
            }
            values.set(field.sqlName, coerced.value);
        }
        return { values };
    }
    function newId(clientId) {
        if (typeof clientId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(clientId))
            return clientId;
        const c = crypto;
        if (typeof c.randomUUID === "function")
            return c.randomUUID();
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    function fieldByName(table, name) {
        for (const f of table.fields)
            if (f.name === name)
                return f;
        return null;
    }
    function buildWhere(table, user, scope, url) {
        const params = makeParams();
        const conditions = [];
        if (scope.own)
            conditions.push(qid(table.ownerSqlName) + " = " + params.add(user.id));
        const filters = [];
        for (const raw of url.searchParams.getAll("filter"))
            filters.push(raw);
        const statusParam = url.searchParams.get("status");
        if (statusParam)
            filters.push("status=" + statusParam);
        for (const raw of filters) {
            const eq = raw.indexOf("=");
            if (eq <= 0)
                return { sql: "", params: [], error: "filter must be field=value" };
            const name = raw.slice(0, eq).trim();
            const value = raw.slice(eq + 1);
            if (name === "status") {
                if (table.submit !== "queue")
                    return { sql: "", params: [], error: "status filter needs a queue table" };
                conditions.push(qid("status") + " = " + params.add(value));
                continue;
            }
            const field = fieldByName(table, name);
            if (!field)
                return { sql: "", params: [], error: "unknown filter field: " + name };
            if (field.private && !roleIn(table.permits.read, user)) {
                return { sql: "", params: [], error: "cannot filter on private field: " + name };
            }
            const coerced = coerceField(field, value);
            if (!coerced.ok)
                return { sql: "", params: [], error: coerced.error };
            conditions.push(qid(field.sqlName) + " = " + params.add(coerced.value));
        }
        const search = url.searchParams.get("search");
        if (search) {
            const names = (url.searchParams.get("searchFields") || "")
                .split(",")
                .map((s) => s.trim())
                .filter((s) => s !== "");
            if (names.length === 0)
                return { sql: "", params: [], error: "search needs searchFields" };
            const parts = [];
            for (const name of names) {
                const field = fieldByName(table, name);
                if (!field)
                    return { sql: "", params: [], error: "unknown search field: " + name };
                if (field.private && !roleIn(table.permits.read, user)) {
                    return { sql: "", params: [], error: "cannot search private field: " + name };
                }
                // Escape LIKE wildcards: a search for "%" must match a
                // literal percent, not every row (existence oracle).
                const like = "%" + search.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_") + "%";
                if (DIALECT === "mysql") {
                    parts.push("LOWER(CAST(" + qid(field.sqlName) + " AS CHAR)) LIKE " + params.add(like.toLowerCase()) + " ESCAPE '\\\\'");
                }
                else {
                    parts.push(qid(field.sqlName) + "::text ILIKE " + params.add(like) + " ESCAPE '\\'");
                }
            }
            conditions.push("(" + parts.join(" OR ") + ")");
        }
        return { sql: conditions.length ? " WHERE " + conditions.join(" AND ") : "", params: params.list };
    }
    async function fetchRow(table, id) {
        const params = makeParams();
        const sql = "SELECT " + selectList(table) + " FROM " + qid(table.sqlName) + " WHERE " + qid("id") + " = " + params.add(id);
        const rows = await run(sql, params.list);
        return rows[0] || null;
    }
    /* ---- route handlers ---- */
    // Read the body with a real byte cap: Content-Length can be
    // absent (chunked) or lying, so the header check in the
    // handler is only a fast path.
    async function readJson(request) {
        const buffer = await request.arrayBuffer();
        if (buffer.byteLength > 65536) {
            const err = new Error("too_large");
            err.code = "too_large";
            throw err;
        }
        return JSON.parse(fromUtf8(new Uint8Array(buffer)));
    }
    async function handleLogin(request) {
        let body = null;
        try {
            body = await readJson(request);
        }
        catch (err) {
            if (err && err.code === "too_large")
                return fail(request, 413, "too_large", "Request body is too large");
            return fail(request, 400, "bad_json", "Request body must be JSON");
        }
        const email = String(body?.email || "").trim().toLowerCase();
        const password = String(body?.password || "");
        if (!email || !password)
            return fail(request, 400, "missing_credentials", "Email and password are required");
        const key = clientIp(request) + "|" + email;
        if (rateLimited(loginAttempts, key, 10, 600000)) {
            return fail(request, 429, "rate_limited", "Too many sign-in attempts; wait a few minutes");
        }
        const params = makeParams();
        const rows = await run("SELECT " + qid("id") + ", " + qid("email") + ", " + qid("password_hash") + ", " + qid("role") +
            " FROM " + qid(CONFIG.usersTable || "kelik_users") + " WHERE " + qid("email") + " = " + params.add(email), params.list);
        const user = rows[0];
        // Always run PBKDF2, even for an unknown email, so response
        // timing does not enumerate which emails have accounts.
        const stored = user && user.password_hash
            ? String(user.password_hash)
            : "pbkdf2$600000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
        const passwordOk = await verifyPassword(password, stored);
        if (!user || !passwordOk) {
            return fail(request, 401, "bad_credentials", "Email or password is incorrect");
        }
        loginAttempts.delete(key);
        const token = await signToken(user);
        return json(request, 200, { token, user: { id: String(user.id), email: String(user.email), role: String(user.role) } });
    }
    async function handleLive(request, table) {
        // Live-Data read (spec 3.14): the public envelope the page
        // runtime fetches. Only PUBLIC tables are served, and only
        // their public projection — PRIVATE/ENCRYPTED/OWNER/PASSWORD
        // fields never leave the API here.
        if (!table.public)
            return fail(request, 404, "not_found", "Unknown table");
        const rows = await run("SELECT " + selectList(table) + " FROM " + qid(table.sqlName) +
            " ORDER BY " + qid("created_at") + " ASC, " + qid("id") + " ASC LIMIT 500", []);
        const shaped = rows.map((row) => {
            const out = { id: row.id };
            for (const f of table.fields) {
                if (f.private || f.encrypted || f.owner || f.type === "PASSWORD")
                    continue;
                const value = row[f.sqlName];
                out[f.name] = value === undefined || value === null ? "" : String(value);
            }
            return out;
        });
        const versionRows = await run("SELECT COUNT(*) AS " + qid("kelik_count") + " FROM " + qid(table.sqlName), []);
        return json(request, 200, {
            table: table.name,
            version: Number(versionRows[0]?.kelik_count || shaped.length),
            rows: shaped,
        });
    }
    async function handleList(request, table, user, url) {
        const scope = readScope(table, user);
        if (!scope.ok)
            return fail(request, user ? 403 : 401, "forbidden", "Sign in to view these records");
        const where = buildWhere(table, user, scope, url);
        if (where.error)
            return fail(request, 400, "bad_query", where.error);
        const sortRaw = String(url.searchParams.get("sort") || "created_at:asc");
        const sortParts = sortRaw.split(/[:\s]+/);
        const sortField = sortParts[0] || "created_at";
        const sortDir = (sortParts[1] || "asc").toLowerCase() === "desc" ? "DESC" : "ASC";
        let sortColumn = null;
        if (sortField === "created" || sortField === "created_at")
            sortColumn = "created_at";
        else if (sortField === "updated_at")
            sortColumn = "updated_at";
        else if (sortField === "status" && table.submit === "queue")
            sortColumn = "status";
        else {
            const field = fieldByName(table, sortField);
            if (field) {
                // Sorting by a PRIVATE field leaks its ordering to callers
                // who may not see it (same oracle as filter/search).
                if (field.private && !roleIn(table.permits.read, user)) {
                    return fail(request, 400, "bad_query", "cannot sort by private field: " + sortField);
                }
                sortColumn = field.sqlName;
            }
        }
        if (!sortColumn)
            return fail(request, 400, "bad_query", "unknown sort field: " + sortField);
        const limitRaw = Number(url.searchParams.get("limit") || "100");
        const offsetRaw = Number(url.searchParams.get("offset") || "0");
        const limit = Number.isInteger(limitRaw) ? Math.min(500, Math.max(1, limitRaw)) : 100;
        const offset = Number.isInteger(offsetRaw) ? Math.max(0, offsetRaw) : 0;
        const countRows = await run("SELECT COUNT(*) AS " + qid("kelik_count") + " FROM " + qid(table.sqlName) + where.sql, where.params);
        const total = Number(countRows[0]?.kelik_count || 0);
        const rows = await run("SELECT " + selectList(table) + " FROM " + qid(table.sqlName) + where.sql +
            " ORDER BY " + qid(sortColumn) + " " + sortDir + " LIMIT " + limit + " OFFSET " + offset, where.params);
        return json(request, 200, {
            records: rows.map((row) => shapeRow(table, row, user)),
            total,
            limit,
            offset,
        });
    }
    async function handleStats(request, table, user, url) {
        const scope = readScope(table, user);
        if (!scope.ok)
            return fail(request, user ? 403 : 401, "forbidden", "Sign in to view these totals");
        const sumNames = (url.searchParams.get("sum") || "")
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s !== "");
        const sumFields = [];
        for (const name of sumNames) {
            const field = fieldByName(table, name);
            if (!field || (field.type !== "NUMBER" && field.type !== "MONEY")) {
                return fail(request, 400, "bad_query", "SUM needs NUMBER/MONEY fields: " + name);
            }
            if (field.private && !roleIn(table.permits.read, user)) {
                return fail(request, 403, "forbidden", "Totals for private fields need a staff sign-in");
            }
            sumFields.push(field);
        }
        const where = buildWhere(table, user, scope, url);
        if (where.error)
            return fail(request, 400, "bad_query", where.error);
        const parts = ["COUNT(*) AS " + qid("kelik_count"), "MAX(" + qid("created_at") + ") AS " + qid("kelik_latest")];
        for (const field of sumFields) {
            parts.push("COALESCE(SUM(" + qid(field.sqlName) + "), 0) AS " + qid("sum_" + field.sqlName));
        }
        const rows = await run("SELECT " + parts.join(", ") + " FROM " + qid(table.sqlName) + where.sql, where.params);
        const row = rows[0] || {};
        const sums = {};
        for (const field of sumFields)
            sums[field.name] = Number(row["sum_" + field.sqlName] || 0);
        return json(request, 200, {
            count: Number(row.kelik_count || 0),
            sums,
            latest: row.kelik_latest || null,
        });
    }
    async function handleCreate(request, table, user) {
        let body = null;
        try {
            body = await readJson(request);
        }
        catch (err) {
            if (err && err.code === "too_large")
                return fail(request, 413, "too_large", "Request body is too large");
            return fail(request, 400, "bad_json", "Request body must be JSON");
        }
        const input = body && typeof body.fields === "object" && body.fields !== null ? body.fields : body || {};
        const queueMode = body?.mode === "queue" || (table.submit === "queue" && !user);
        if (!canCreate(table, user, queueMode)) {
            return fail(request, user ? 403 : 401, "forbidden", "Sign in to add records");
        }
        // Public form submissions are unauthenticated writes: cap
        // them per IP+table so a script cannot flood the queue/table.
        // (In-memory, per instance — a floor, not a WAF.)
        if (!user && rateLimited(submitAttempts, clientIp(request) + "|" + table.name, 30, 600000)) {
            return fail(request, 429, "rate_limited", "Too many submissions; wait a few minutes and try again");
        }
        const validated = validateFields(table, input, false);
        if (validated.error)
            return fail(request, 400, "validation", validated.error);
        const values = validated.values;
        if (table.ownerSqlName) {
            if (user)
                values.set(table.ownerSqlName, user.id);
            else {
                const ownerField = fieldByName(table, table.ownerField);
                if (ownerField?.required)
                    return fail(request, 401, "forbidden", "Sign in to submit this form");
                values.set(table.ownerSqlName, null);
            }
        }
        const id = newId(body?.id ?? input?.id);
        const params = makeParams();
        const columns = ["id"];
        const placeholders = [params.add(id)];
        for (const [sqlName, value] of values) {
            columns.push(sqlName);
            placeholders.push(params.add(value));
        }
        if (table.submit === "queue") {
            const wanted = typeof body?.status === "string" ? body.status : typeof input?.status === "string" ? input.status : "";
            const status = canModerate(table, user) && /^[a-z0-9_-]{1,32}$/.test(wanted) ? wanted : "pending";
            columns.push("status");
            placeholders.push(params.add(status));
        }
        const sql = "INSERT INTO " + qid(table.sqlName) + " (" + columns.map(qid).join(", ") + ") VALUES (" + placeholders.join(", ") + ")";
        try {
            await run(sql, params.list);
        }
        catch {
            // Database errors can carry host/SQL detail; never echo them.
            return fail(request, 400, "db_error", "Could not save the record. Check the values and try again.");
        }
        const row = await fetchRow(table, id);
        return json(request, 201, { record: row ? shapeRow(table, row, user) : { id } });
    }
    async function handleUpdate(request, table, user, id) {
        const row = await fetchRow(table, id);
        if (!row)
            return fail(request, 404, "not_found", "Record not found");
        if (!canUpdate(table, user, row))
            return fail(request, user ? 403 : 401, "forbidden", "You cannot change this record");
        let body = null;
        try {
            body = await readJson(request);
        }
        catch (err) {
            if (err && err.code === "too_large")
                return fail(request, 413, "too_large", "Request body is too large");
            return fail(request, 400, "bad_json", "Request body must be JSON");
        }
        const input = body && typeof body.fields === "object" && body.fields !== null ? body.fields : body || {};
        const validated = validateFields(table, input, true);
        if (validated.error)
            return fail(request, 400, "validation", validated.error);
        const values = validated.values;
        const statusWanted = body?.status ?? input?.status;
        if (statusWanted !== undefined) {
            if (table.submit !== "queue")
                return fail(request, 400, "validation", "status only applies to queue tables");
            if (!canModerate(table, user))
                return fail(request, 403, "forbidden", "Only staff can approve or reject submissions");
            if (typeof statusWanted !== "string" || !/^[a-z0-9_-]{1,32}$/.test(statusWanted)) {
                return fail(request, 400, "validation", "status must be a short word like approved or rejected");
            }
            values.set("status", statusWanted);
        }
        if (values.size === 0)
            return fail(request, 400, "validation", "Nothing to update");
        const params = makeParams();
        const assignments = [];
        for (const [sqlName, value] of values)
            assignments.push(qid(sqlName) + " = " + params.add(value));
        assignments.push(qid("updated_at") + " = " + (DIALECT === "mysql" ? "CURRENT_TIMESTAMP" : "now()"));
        let sql = "UPDATE " + qid(table.sqlName) + " SET " + assignments.join(", ") + " WHERE " + qid("id") + " = " + params.add(id);
        if (!roleIn(table.permits.write, user) && table.ownerSqlName && table.permits.write.includes("owner-row")) {
            sql += " AND " + qid(table.ownerSqlName) + " = " + params.add(user.id);
        }
        await run(sql, params.list);
        const updated = await fetchRow(table, id);
        return json(request, 200, { record: updated ? shapeRow(table, updated, user) : null });
    }
    async function handleDelete(request, table, user, id) {
        const row = await fetchRow(table, id);
        if (!row)
            return fail(request, 404, "not_found", "Record not found");
        if (!canDelete(table, user, row))
            return fail(request, user ? 403 : 401, "forbidden", "You cannot delete this record");
        const params = makeParams();
        let sql = "DELETE FROM " + qid(table.sqlName) + " WHERE " + qid("id") + " = " + params.add(id);
        if (!roleIn(table.permits.delete, user) && table.ownerSqlName && table.permits.delete.includes("owner-row")) {
            sql += " AND " + qid(table.ownerSqlName) + " = " + params.add(user.id);
        }
        await run(sql, params.list);
        return json(request, 200, { ok: true });
    }
    /* ---- Built-in Live API: content, products, orders ----
       The published site stays static. It reads published content
       and products from these routes and posts orders here; Studio
       (localhost and hosted, same screen) signs in with the owner
       login stored in this database and edits the same rows.
       Changing a price/product/content item therefore updates the
       live site on its next fetch — no rebuild, no redeploy.
       Orders are never public: only owner/admin/editor roles read
       or change them, and totals are recalculated server-side from
       database prices (client totals are ignored). */
    const liveTableNames = CONFIG.liveTables || {
        content: "kelik_live_content",
        products: "kelik_live_products",
        orders: "kelik_live_orders",
    };
    let liveTablesReady = null;
    function ensureLiveTables() {
        if (!liveTablesReady) {
            liveTablesReady = (async () => {
                const text = DIALECT === "mysql" ? "VARCHAR(191)" : "TEXT";
                const longText = DIALECT === "mysql" ? "TEXT" : "TEXT";
                const stamp = DIALECT === "mysql" ? "TIMESTAMP DEFAULT CURRENT_TIMESTAMP" : "TIMESTAMPTZ DEFAULT now()";
                await run("CREATE TABLE IF NOT EXISTS " + qid(liveTableNames.content) + " (" +
                    qid("id") + " " + text + " PRIMARY KEY, " + qid("slug") + " " + text + ", " +
                    qid("title") + " " + text + ", " + qid("excerpt") + " " + longText + ", " +
                    qid("body") + " " + longText + ", " + qid("photo") + " " + longText + ", " +
                    qid("status") + " " + text + ", " + qid("created_at") + " " + stamp + ", " +
                    qid("updated_at") + " " + stamp + ")", []);
                await run("CREATE TABLE IF NOT EXISTS " + qid(liveTableNames.products) + " (" +
                    qid("id") + " " + text + " PRIMARY KEY, " + qid("sku") + " " + text + ", " +
                    qid("name") + " " + text + ", " + qid("description") + " " + longText + ", " +
                    qid("price_minor") + " INTEGER, " + qid("stock") + " INTEGER, " +
                    qid("photo") + " " + longText + ", " + qid("status") + " " + text + ", " +
                    qid("created_at") + " " + stamp + ", " + qid("updated_at") + " " + stamp + ")", []);
                await run("CREATE TABLE IF NOT EXISTS " + qid(liveTableNames.orders) + " (" +
                    qid("id") + " " + text + " PRIMARY KEY, " + qid("customer_name") + " " + text + ", " +
                    qid("customer_email") + " " + text + ", " + qid("customer_phone") + " " + text + ", " +
                    qid("address") + " " + longText + ", " + qid("items_json") + " " + longText + ", " +
                    qid("total_minor") + " INTEGER, " + qid("currency") + " " + text + ", " +
                    qid("method") + " " + text + ", " + qid("status") + " " + text + ", " +
                    qid("created_at") + " " + stamp + ", " + qid("updated_at") + " " + stamp + ")", []);
            })().catch((err) => {
                liveTablesReady = null;
                throw err;
            });
        }
        return liveTablesReady;
    }
    function liveText(value, max) {
        return String(value ?? "").trim().slice(0, max);
    }
    function liveSlug(value) {
        return liveText(value, 120).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    }
    function livePhotoOk(value) {
        if (value === "")
            return true;
        if (/[\s\\]/.test(value))
            return false;
        return /^https:\/\//i.test(value) || /^\/[^/]/.test(value) || /^[A-Za-z0-9._~/-]+$/.test(value);
    }
    function liveAdmin(user) {
        return !!user && ["owner", "admin", "editor", "staff"].includes(String(user.role || "").toLowerCase());
    }
    function shapeLiveContent(row) {
        return {
            id: String(row.id), slug: String(row.slug || row.id), title: String(row.title || ""),
            excerpt: String(row.excerpt || ""), body: String(row.body || ""), photo: String(row.photo || ""),
            status: String(row.status || "draft"), updatedAt: row.updated_at || null,
        };
    }
    function shapeLiveProduct(row) {
        return {
            id: String(row.id), sku: String(row.sku || row.id), name: String(row.name || ""),
            description: String(row.description || ""), priceMinor: Number(row.price_minor || 0),
            stock: row.stock === null || row.stock === undefined ? null : Number(row.stock),
            photo: String(row.photo || ""), status: String(row.status || "draft"),
            updatedAt: row.updated_at || null,
        };
    }
    function shapeLiveOrder(row) {
        let items = [];
        try {
            items = JSON.parse(String(row.items_json || "[]"));
        }
        catch {
            items = [];
        }
        return {
            id: String(row.id), customerName: String(row.customer_name || ""),
            customerEmail: String(row.customer_email || ""), customerPhone: String(row.customer_phone || ""),
            address: String(row.address || ""), items, totalMinor: Number(row.total_minor || 0),
            currency: String(row.currency || "GBP"), method: String(row.method || ""),
            status: String(row.status || "pending"), createdAt: row.created_at || null,
            updatedAt: row.updated_at || null,
        };
    }
    async function liveRows(tableName, publishedOnly) {
        await ensureLiveTables();
        const params = makeParams();
        let sql = "SELECT * FROM " + qid(tableName);
        if (publishedOnly)
            sql += " WHERE " + qid("status") + " = " + params.add("published");
        sql += " ORDER BY " + qid("updated_at") + " DESC LIMIT 500";
        return run(sql, params.list);
    }
    async function liveUpsert(tableName, id, values) {
        await ensureLiveTables();
        const check = makeParams();
        const existing = await run("SELECT " + qid("id") + " FROM " + qid(tableName) + " WHERE " + qid("id") + " = " + check.add(id), check.list);
        const params = makeParams();
        if (existing.length > 0) {
            const assignments = Object.keys(values).map((key) => qid(key) + " = " + params.add(values[key]));
            assignments.push(qid("updated_at") + " = " + (DIALECT === "mysql" ? "CURRENT_TIMESTAMP" : "now()"));
            await run("UPDATE " + qid(tableName) + " SET " + assignments.join(", ") +
                " WHERE " + qid("id") + " = " + params.add(id), params.list);
            return;
        }
        const columns = ["id", ...Object.keys(values)];
        const placeholders = [params.add(id), ...Object.keys(values).map((key) => params.add(values[key]))];
        await run("INSERT INTO " + qid(tableName) + " (" + columns.map(qid).join(", ") + ") VALUES (" +
            placeholders.join(", ") + ")", params.list);
    }
    async function handleLiveApi(request, segments, user) {
        const isPublic = segments[0] === "live" && ["content", "products", "orders"].includes(segments[1] || "");
        const isAdmin = segments[0] === "admin" && segments[1] === "live" &&
            ["content", "products", "orders"].includes(segments[2] || "");
        if (!isPublic && !isAdmin)
            return null;
        const kind = (isAdmin ? segments[2] : segments[1]);
        const id = isAdmin ? segments[3] : undefined;
        await ensureLiveTables();
        if (isPublic && request.method === "GET" && kind !== "orders" && segments.length === 2) {
            const rows = await liveRows(kind === "content" ? liveTableNames.content : liveTableNames.products, true);
            return json(request, 200, {
                [kind]: rows.map(kind === "content" ? shapeLiveContent : shapeLiveProduct),
                version: rows.length,
            });
        }
        if (isPublic && request.method === "POST" && kind === "orders" && segments.length === 2) {
            if (rateLimited(submitAttempts, clientIp(request) + "|live-orders", 30, 600000)) {
                return fail(request, 429, "rate_limited", "Too many orders; wait a few minutes and try again");
            }
            let body;
            try {
                body = await readJson(request);
            }
            catch {
                return fail(request, 400, "bad_json", "Request body must be JSON");
            }
            const customerName = liveText(body?.customerName ?? body?.name, 160);
            const customerEmail = liveText(body?.customerEmail ?? body?.email, 200).toLowerCase();
            const customerPhone = liveText(body?.customerPhone ?? body?.phone, 60);
            const address = liveText(body?.address, 1000);
            const rawItems = Array.isArray(body?.items) ? body.items : Array.isArray(body?.lines) ? body.lines : [];
            if (!customerName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || rawItems.length === 0 || rawItems.length > 50) {
                return fail(request, 400, "validation", "Order needs your name, a valid email and at least one item");
            }
            const items = [];
            let totalMinor = 0;
            for (const raw of rawItems) {
                const sku = liveText(raw?.sku, 120);
                const qty = Math.floor(Number(raw?.qty ?? raw?.quantity ?? 1));
                if (!sku || !Number.isInteger(qty) || qty < 1 || qty > 999) {
                    return fail(request, 400, "validation", "Every order item needs a product and quantity");
                }
                const params = makeParams();
                const rows = await run("SELECT * FROM " + qid(liveTableNames.products) + " WHERE " + qid("id") + " = " + params.add(sku) +
                    " AND " + qid("status") + " = " + params.add("published"), params.list);
                const product = rows[0];
                if (!product)
                    return fail(request, 400, "validation", "Product is not available: " + sku);
                const stock = product.stock === null || product.stock === undefined ? null : Number(product.stock);
                if (stock !== null && stock < qty)
                    return fail(request, 409, "out_of_stock", "Not enough stock for " + String(product.name || sku));
                const unitMinor = Number(product.price_minor || 0);
                totalMinor += unitMinor * qty;
                const existingItem = items.find((item) => item.sku === sku);
                if (existingItem) {
                    if (stock !== null && stock < existingItem.qty + qty)
                        return fail(request, 409, "out_of_stock", "Not enough stock for " + String(product.name || sku));
                    existingItem.qty += qty;
                    existingItem.lineMinor = unitMinor * existingItem.qty;
                }
                else {
                    items.push({ sku, name: String(product.name || sku), qty, unitMinor, lineMinor: unitMinor * qty });
                }
            }
            const orderId = "ord-" + newId(undefined).slice(0, 24);
            await liveUpsert(liveTableNames.orders, orderId, {
                customer_name: customerName, customer_email: customerEmail, customer_phone: customerPhone,
                address, items_json: JSON.stringify(items), total_minor: totalMinor,
                currency: liveText(body?.currency, 12) || "GBP", method: liveText(body?.method, 40),
                status: "pending",
            });
            for (const item of items) {
                const params = makeParams();
                await run("UPDATE " + qid(liveTableNames.products) + " SET " + qid("stock") + " = " + qid("stock") +
                    " - " + params.add(item.qty) + " WHERE " + qid("id") + " = " + params.add(item.sku) +
                    " AND " + qid("stock") + " IS NOT NULL AND " + qid("stock") + " >= " + params.add(item.qty), params.list);
            }
            return json(request, 201, { ok: true, order: { id: orderId, totalMinor, status: "pending", items } });
        }
        if (!isAdmin)
            return fail(request, 405, "method", "Method not allowed");
        if (!liveAdmin(user))
            return fail(request, user ? 403 : 401, "forbidden", "Sign in as the website owner or editor");
        const tableName = kind === "content" ? liveTableNames.content : kind === "products" ? liveTableNames.products : liveTableNames.orders;
        if (request.method === "GET" && !id) {
            const rows = await liveRows(tableName, false);
            const shape = kind === "content" ? shapeLiveContent : kind === "products" ? shapeLiveProduct : shapeLiveOrder;
            return json(request, 200, { [kind]: rows.map(shape) });
        }
        if (request.method === "DELETE" && id && kind !== "orders") {
            const params = makeParams();
            await run("DELETE FROM " + qid(tableName) + " WHERE " + qid("id") + " = " + params.add(id), params.list);
            return json(request, 200, { ok: true });
        }
        if ((request.method === "PUT" || request.method === "PATCH") && id) {
            let body;
            try {
                body = await readJson(request);
            }
            catch {
                return fail(request, 400, "bad_json", "Request body must be JSON");
            }
            if (kind === "orders") {
                const status = liveText(body?.status, 30).toLowerCase();
                if (!["pending", "confirmed", "shipped", "delivered", "cancelled"].includes(status)) {
                    return fail(request, 400, "validation", "Order status must be pending, confirmed, shipped, delivered or cancelled");
                }
                const params = makeParams();
                const existing = await run("SELECT * FROM " + qid(tableName) + " WHERE " + qid("id") + " = " + params.add(id), params.list);
                if (!existing[0])
                    return fail(request, 404, "not_found", "Order not found");
                await liveUpsert(tableName, id, { status });
                return json(request, 200, { ok: true, order: shapeLiveOrder({ ...existing[0], status }) });
            }
            const status = liveText(body?.status, 30).toLowerCase() || "published";
            if (!["draft", "published"].includes(status))
                return fail(request, 400, "validation", "Status must be draft or published");
            const photo = liveText(body?.photo, 2000);
            if (!livePhotoOk(photo))
                return fail(request, 400, "validation", "Photo must be an https or site-relative address");
            if (kind === "content") {
                const slug = liveSlug(body?.slug || id);
                const title = liveText(body?.title, 300);
                if (!slug || slug !== id || !title)
                    return fail(request, 400, "validation", "Content needs a slug and title");
                await liveUpsert(tableName, id, {
                    slug, title, excerpt: liveText(body?.excerpt, 2000), body: liveText(body?.body, 20000),
                    photo, status,
                });
            }
            else {
                const sku = liveText(body?.sku || id, 120);
                const name = liveText(body?.name, 300);
                const priceMinor = Math.round(Number(body?.priceMinor));
                const stockRaw = body?.stock;
                const stock = stockRaw === null || stockRaw === undefined || stockRaw === "" ? null : Math.floor(Number(stockRaw));
                if (!sku || sku !== id || !name || !Number.isInteger(priceMinor) || priceMinor < 0 ||
                    (stock !== null && (!Number.isInteger(stock) || stock < 0))) {
                    return fail(request, 400, "validation", "Product needs SKU, name, price and valid stock");
                }
                await liveUpsert(tableName, id, {
                    sku, name, description: liveText(body?.description, 5000), price_minor: priceMinor,
                    stock, photo, status,
                });
            }
            return json(request, 200, { ok: true, id, status });
        }
        return fail(request, 405, "method", "Method not allowed");
    }
    return async function handler(request) {
        try {
            if (request.method === "OPTIONS")
                return new Response(null, { status: 204, headers: corsHeaders(request) });
            if (secret.length < 32) {
                return fail(request, 500, "misconfigured", "KELIK_API_SECRET is missing or too short (32+ characters)");
            }
            const length = Number(request.headers.get("content-length") || "0");
            if (length > 65536)
                return fail(request, 413, "too_large", "Request body is too large");
            const url = new URL(request.url);
            let segments = url.pathname.split("/").filter((s) => s !== "").map((s) => decodeURIComponent(s));
            if (segments[0] === "api" && segments[1] === "kelik")
                segments = segments.slice(2);
            if (segments[0] === "health") {
                await run("SELECT 1 AS " + qid("ok"), []);
                return json(request, 200, { ok: true, backend: DIALECT });
            }
            if (segments[0] === "auth" && segments[1] === "login" && request.method === "POST") {
                return handleLogin(request);
            }
            let user = null;
            const auth = request.headers.get("authorization") || "";
            if (auth.toLowerCase().startsWith("bearer ")) {
                const claimed = await verifyToken(auth.slice(7).trim());
                if (!claimed)
                    return fail(request, 401, "bad_token", "Your sign-in has expired; sign in again");
                // Server-side role: re-read the user row on every
                // authenticated request. The token proves identity; the
                // database decides the current role (demotion/deletion
                // applies now, not at token expiry).
                const params = makeParams();
                const rows = await run("SELECT " + qid("id") + ", " + qid("email") + ", " + qid("role") +
                    " FROM " + qid(CONFIG.usersTable || "kelik_users") + " WHERE " + qid("email") + " = " + params.add(claimed.email), params.list);
                const row = rows[0];
                if (!row || String(row.id) !== claimed.id) {
                    return fail(request, 401, "bad_token", "Your sign-in has expired; sign in again");
                }
                user = { id: String(row.id), email: String(row.email), role: String(row.role || "") };
            }
            if (segments[0] === "auth" && segments[1] === "me") {
                if (!user)
                    return fail(request, 401, "forbidden", "Sign in first");
                return json(request, 200, { user });
            }
            const liveApiResponse = await handleLiveApi(request, segments, user);
            if (liveApiResponse)
                return liveApiResponse;
            if (segments[0] === "live" && segments[1] && request.method === "GET") {
                const liveTable = tables[segments[1]];
                if (!liveTable)
                    return fail(request, 404, "not_found", "Unknown table");
                return handleLive(request, liveTable);
            }
            if (segments[0] !== "tables" || !segments[1])
                return fail(request, 404, "not_found", "Unknown route");
            const table = tables[segments[1]];
            if (!table)
                return fail(request, 404, "not_found", "Unknown table");
            if (segments.length === 2) {
                if (request.method === "GET")
                    return handleList(request, table, user, url);
                if (request.method === "POST")
                    return handleCreate(request, table, user);
                return fail(request, 405, "method", "Method not allowed");
            }
            if (segments[2] === "stats" && request.method === "GET")
                return handleStats(request, table, user, url);
            const id = segments[2];
            if (request.method === "GET") {
                const scope = readScope(table, user);
                if (!scope.ok)
                    return fail(request, user ? 403 : 401, "forbidden", "Sign in to view this record");
                const row = await fetchRow(table, id);
                if (!row)
                    return fail(request, 404, "not_found", "Record not found");
                if (scope.own && String(row[table.ownerSqlName]) !== String(user.id)) {
                    return fail(request, 404, "not_found", "Record not found");
                }
                return json(request, 200, { record: shapeRow(table, row, user) });
            }
            if (request.method === "PATCH")
                return handleUpdate(request, table, user, id);
            if (request.method === "DELETE")
                return handleDelete(request, table, user, id);
            return fail(request, 405, "method", "Method not allowed");
        }
        catch {
            return fail(request, 500, "server_error", "The API hit an unexpected error.");
        }
    };
}
/** The platform-neutral API core as an ES module source string. */
export function generateSqlApiCore(tables, dialect, prefix = "") {
    const config = sqlApiConfig(tables, prefix);
    return [
        "// Kelik Data (spec 3.8): generated MySQL/PostgreSQL API core.",
        "// Regenerate with: kelik db create --backend " + dialect,
        "// Credentials and KELIK_API_SECRET live in the API environment only.",
        "const CONFIG = " + JSON.stringify(config, null, 2) + ";",
        "const DIALECT = " + JSON.stringify(dialect) + ";",
        "const createKelikSqlApi = " + createKelikSqlApi.toString() + ";",
        "export { createKelikSqlApi, CONFIG, DIALECT };",
        "export default createKelikSqlApi;",
        "",
    ].join("\n");
}
function vercelWrapper(dialect) {
    const executor = dialect === "postgres"
        ? [
            "let pool = null;",
            "async function getQuery() {",
            "  if (!pool) {",
            "    const { Pool } = await import('pg');",
            "    pool = new Pool({ connectionString: process.env.DATABASE_URL });",
            "  }",
            "  return async (sql, params) => {",
            "    const result = await pool.query(sql, params);",
            "    return result.rows;",
            "  };",
            "}",
        ]
        : [
            "let pool = null;",
            "async function getQuery() {",
            "  if (!pool) {",
            "    const mysql = await import('mysql2/promise');",
            "    pool = mysql.createPool(process.env.DATABASE_URL);",
            "  }",
            "  return async (sql, params) => {",
            "    const [rows] = await pool.query(sql, params);",
            "    return Array.isArray(rows) ? rows : [];",
            "  };",
            "}",
        ];
    return [
        "// Kelik Data (spec 3.8): Vercel function wrapper for the generated API.",
        "// Set DATABASE_URL and KELIK_API_SECRET in Vercel -> Settings -> Environment Variables.",
        "// Your Kelik page's sql.apiUrl is https://<your-project>.vercel.app/api/kelik",
        "import { createKelikSqlApi } from './core.mjs';",
        "",
        ...executor,
        "",
        "let handler = null;",
        "async function getHandler() {",
        "  if (!handler) {",
        "    handler = createKelikSqlApi({",
        "      query: await getQuery(),",
        "      secret: process.env.KELIK_API_SECRET || '',",
        "      allowedOrigin: process.env.KELIK_ALLOWED_ORIGIN || '*',",
        "    });",
        "  }",
        "  return handler;",
        "}",
        "",
        "export default async function kelikApi(req, res) {",
        "  const host = req.headers.host || 'localhost';",
        "  const url = 'https://' + host + (req.url || '/');",
        "  const chunks = [];",
        "  let size = 0;",
        "  for await (const chunk of req) { size += chunk.length; if (size > 65536) { res.statusCode = 413; res.end(JSON.stringify({ error: { code: 'too_large', message: 'Request body is too large' } })); return; } chunks.push(chunk); }",
        "  const body = Buffer.concat(chunks);",
        "  const request = new Request(url, {",
        "    method: req.method,",
        "    headers: req.headers,",
        "    body: ['GET', 'HEAD'].includes(req.method) || body.length === 0 ? undefined : body,",
        "  });",
        "  const response = await (await getHandler())(request);",
        "  res.statusCode = response.status;",
        "  response.headers.forEach((value, key) => res.setHeader(key, value));",
        "  res.end(Buffer.from(await response.arrayBuffer()));",
        "}",
        "",
    ].join("\n");
}
function workerWrapper(dialect) {
    const executor = dialect === "postgres"
        ? [
            "async function getQuery(env) {",
            "  const { Pool } = await import('pg');",
            "  const pool = new Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 1 });",
            "  return async (sql, params) => {",
            "    const result = await pool.query(sql, params);",
            "    return result.rows;",
            "  };",
            "}",
        ]
        : [
            "async function getQuery(env) {",
            "  const mysql = await import('mysql2/promise');",
            "  const pool = mysql.createPool(env.HYPERDRIVE.connectionString);",
            "  return async (sql, params) => {",
            "    const [rows] = await pool.query(sql, params);",
            "    return Array.isArray(rows) ? rows : [];",
            "  };",
            "}",
        ];
    return [
        "// Kelik Data (spec 3.8): Cloudflare Worker wrapper for the generated API.",
        "// Bind your database with Hyperdrive (wrangler.toml) and set the secret:",
        "//   wrangler secret put KELIK_API_SECRET",
        "// Your Kelik page's sql.apiUrl is https://<your-worker>.workers.dev",
        "import { createKelikSqlApi } from '../api/core.mjs';",
        "",
        ...executor,
        "",
        "let cached = null;",
        "let cachedKey = '';",
        "async function getHandler(env) {",
        "  const key = String(env.KELIK_API_SECRET || '') + '|' + String(env.HYPERDRIVE?.connectionString || '');",
        "  if (!cached || cachedKey !== key) {",
        "    if (!env.HYPERDRIVE?.connectionString) throw new Error('HYPERDRIVE binding is missing');",
        "    cached = createKelikSqlApi({",
        "      query: await getQuery(env),",
        "      secret: env.KELIK_API_SECRET || '',",
        "      allowedOrigin: env.KELIK_ALLOWED_ORIGIN || '*',",
        "    });",
        "    cachedKey = key;",
        "  }",
        "  return cached;",
        "}",
        "",
        "export default {",
        "  async fetch(request, env) {",
        "    return (await getHandler(env))(request);",
        "  },",
        "};",
        "",
    ].join("\n");
}
/**
 * Generate the deployable API files for one target. Paths are
 * relative to the project root (the CLI writes them under --out).
 */
export function generateSqlApiFiles(tables, dialect, target, prefix = "") {
    const dependency = dialect === "postgres" ? '"pg": "^8.13.0"' : '"mysql2": "^3.11.0"';
    const files = {
        "api/core.mjs": generateSqlApiCore(tables, dialect, prefix),
    };
    if (target === "vercel") {
        files["api/kelik.mjs"] = vercelWrapper(dialect);
        files["package.json"] =
            "{\n" +
                '  "name": "kelik-api",\n' +
                '  "private": true,\n' +
                '  "type": "module",\n' +
                '  "dependencies": {\n' +
                "    " + dependency + "\n" +
                "  }\n" +
                "}\n";
    }
    else {
        files["src/index.mjs"] = workerWrapper(dialect);
        files["wrangler.toml"] =
            "# Kelik Data (spec 3.8): Cloudflare Worker for the generated API.\n" +
                "# 1. Create a Hyperdrive config for your database:\n" +
                "#      wrangler hyperdrive create kelik-db --connection-string=\"<your connection string>\"\n" +
                "# 2. Paste the returned id below. 3. wrangler secret put KELIK_API_SECRET\n" +
                "# 4. npm install && wrangler deploy\n" +
                'name = "kelik-api"\n' +
                'main = "src/index.mjs"\n' +
                'compatibility_date = "2024-11-01"\n' +
                "compatibility_flags = [\"nodejs_compat\"]\n\n" +
                "[[hyperdrive]]\n" +
                'binding = "HYPERDRIVE"\n' +
                'id = "REPLACE_WITH_YOUR_HYPERDRIVE_ID"\n';
        files["package.json"] =
            "{\n" +
                '  "name": "kelik-api",\n' +
                '  "private": true,\n' +
                '  "type": "module",\n' +
                '  "dependencies": {\n' +
                "    " + dependency + "\n" +
                "  },\n" +
                '  "devDependencies": {\n' +
                '    "wrangler": "^3.90.0"\n' +
                "  }\n" +
                "}\n";
    }
    return files;
}
//# sourceMappingURL=api-template.js.map