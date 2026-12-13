/**
 * Auto tables at database setup (Zain rule, 2026-12-13): the
 * user only creates an empty database and gives the connection;
 * Kelik auto-creates every table the website's Studio needs —
 * logins/users, pages, posts, media, shop products/orders/
 * customers, form inbox, settings, versions and the custom
 * content types/taxonomies/entries tables — additively
 * (CREATE TABLE IF NOT EXISTS + ADD COLUMN), so re-running
 * setup is safe and never destructive. Setup reports progress
 * per table and a final success check; a failure stops with a
 * plain English alert naming the step, and re-running resumes
 * safely (already-created tables are left untouched).
 */
export interface CoreTable {
    /** Logical name shown in setup progress. */
    name: string;
    label: string;
    columns: [string, string, string][];
}
export declare const CORE_TABLES: CoreTable[];
/**
 * Custom content types (content-types.ts): the schema, its
 * taxonomies and every entry live in the website's own
 * database. Indexed columns serve admin lists; the full JSON
 * shape rides in `data`, like pages/posts.
 */
export declare const CONTENT_TABLES: CoreTable[];
export declare function coreTableName(prefix: string, name: string): string;
export declare function sqlCreateCoreTable(dialect: "mysql" | "postgres", prefix: string, table: CoreTable): string;
/** Every auto table for setup, in creation order (logins first). */
export declare function autoTablePlan(dialect: "mysql" | "postgres", prefix: string): {
    name: string;
    label: string;
    sql: string;
}[];
/** Supabase: same tables as paste-ready SQL with RLS reminder. */
export declare function supabaseAutoTablesSql(prefix?: string): string;
export interface SetupProgress {
    step: string;
    label: string;
    status: "created" | "exists" | "failed";
}
/**
 * Run auto-table creation with per-table progress. Idempotent:
 * existing tables are reported "exists" and left untouched.
 * On failure, stops and returns the failed step in plain
 * English — nothing destructive has run, so fixing the cause
 * and re-running setup safely resumes.
 */
export declare function runAutoTables(executor: {
    query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>;
}, dialect: "mysql" | "postgres", prefix: string, existing: Set<string>, onProgress?: (p: SetupProgress) => void): Promise<{
    ok: boolean;
    progress: SetupProgress[];
    message: string;
}>;
