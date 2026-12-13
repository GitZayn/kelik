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
import { type DataTableSchema } from "../schema.js";
import { type SqlDialect } from "./sqlgen.js";
export type SqlApiTarget = "vercel" | "worker";
export interface SqlApiFieldConfig {
    name: string;
    sqlName: string;
    type: string;
    private: boolean;
    encrypted: boolean;
    required: boolean;
    choices?: string[];
    relation?: string;
    owner: boolean;
    perUser: boolean;
}
export interface SqlApiTableConfig {
    name: string;
    sqlName: string;
    submit: "direct" | "pr" | "queue";
    public: boolean;
    ownerField: string | null;
    ownerSqlName: string | null;
    permits: {
        read: string[];
        write: string[];
        delete: string[];
    };
    fields: SqlApiFieldConfig[];
}
export interface SqlApiConfig {
    tables: SqlApiTableConfig[];
    /** Physical users table name (prefix-aware, spec 3.14). */
    usersTable: string;
    /** Built-in Live API tables (content/products/orders). */
    liveTables: {
        content: string;
        products: string;
        orders: string;
        forms: string;
    };
}
/** Build the allowlist config embedded in the generated API. */
export declare function sqlApiConfig(tables: DataTableSchema[], prefix?: string): SqlApiConfig;
/** The platform-neutral API core as an ES module source string. */
export declare function generateSqlApiCore(tables: DataTableSchema[], dialect: SqlDialect, prefix?: string): string;
/**
 * The same API core, in-process, for Kelik Studio's automatic
 * same-origin Live API (no manual API address, no second sign-in:
 * the Studio session is the authentication). `trustedUser` must
 * only be passed by a host that already verified that session.
 */
export declare function createSqlApiHandler(tables: DataTableSchema[], dialect: SqlDialect, prefix: string, options: {
    query: (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
    secret: string;
    allowedOrigin?: string;
    trustedUser?: {
        id: string;
        email?: string;
        role?: string;
    };
}): (request: Request) => Promise<Response>;
/**
 * Generate the deployable API files for one target. Paths are
 * relative to the project root (the CLI writes them under --out).
 */
export declare function generateSqlApiFiles(tables: DataTableSchema[], dialect: SqlDialect, target: SqlApiTarget, prefix?: string): Record<string, string>;
