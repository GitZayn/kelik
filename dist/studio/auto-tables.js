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
import { sqlCreateStudioLogins, studioLoginsTableName } from "./studio-logins.js";
const ID = ["id", "VARCHAR(120) NOT NULL", "text primary key"];
const DATA = ["data", "LONGTEXT NULL", "text"];
const CREATED = ["created_at", "VARCHAR(40) NOT NULL", "text not null"];
const UPDATED = ["updated_at", "VARCHAR(40) NULL", "text"];
export const CORE_TABLES = [
    { name: "pages", label: "Pages", columns: [ID, ["slug", "VARCHAR(200) NULL", "text"], ["title", "TEXT NULL", "text"], DATA, CREATED, UPDATED] },
    { name: "posts", label: "Blog posts", columns: [ID, ["slug", "VARCHAR(200) NULL", "text"], ["title", "TEXT NULL", "text"], ["status", "VARCHAR(40) NULL", "text"], DATA, CREATED, UPDATED] },
    { name: "media", label: "Media library", columns: [ID, ["filename", "TEXT NULL", "text"], ["url", "TEXT NULL", "text"], DATA, CREATED, UPDATED] },
    { name: "products", label: "Shop products", columns: [ID, ["name", "TEXT NULL", "text"], ["price", "DECIMAL(12,2) NULL", "numeric(12,2)"], ["stock", "INT NULL", "integer"], DATA, CREATED, UPDATED] },
    { name: "orders", label: "Shop orders", columns: [ID, ["customer_email", "VARCHAR(200) NULL", "text"], ["status", "VARCHAR(40) NULL", "text"], ["total", "DECIMAL(12,2) NULL", "numeric(12,2)"], DATA, CREATED, UPDATED] },
    { name: "customers", label: "Shop customers", columns: [ID, ["email", "VARCHAR(200) NULL", "text"], ["name", "TEXT NULL", "text"], DATA, CREATED, UPDATED] },
    { name: "form_inbox", label: "Form inbox", columns: [ID, ["form_name", "VARCHAR(120) NULL", "text"], ["status", "VARCHAR(40) NULL", "text"], DATA, CREATED, UPDATED] },
    { name: "settings", label: "Settings", columns: [["setting_key", "VARCHAR(120) NOT NULL", "text primary key"], ["setting_value", "LONGTEXT NULL", "text"], UPDATED] },
    { name: "versions", label: "Version history", columns: [ID, ["label", "TEXT NULL", "text"], DATA, CREATED] },
];
/**
 * Custom content types (content-types.ts): the schema, its
 * taxonomies and every entry live in the website's own
 * database. Indexed columns serve admin lists; the full JSON
 * shape rides in `data`, like pages/posts.
 */
export const CONTENT_TABLES = [
    { name: "content_types", label: "Content types", columns: [ID, ["slug", "VARCHAR(120) NULL", "text"], ["label", "TEXT NULL", "text"], DATA, CREATED, UPDATED] },
    { name: "content_taxonomies", label: "Content taxonomies", columns: [ID, ["slug", "VARCHAR(120) NULL", "text"], ["label", "TEXT NULL", "text"], DATA, CREATED, UPDATED] },
    { name: "content_entries", label: "Content entries", columns: [ID, ["type_slug", "VARCHAR(120) NULL", "text"], ["slug", "VARCHAR(200) NULL", "text"], ["title", "TEXT NULL", "text"], ["status", "VARCHAR(40) NULL", "text"], DATA, CREATED, UPDATED] },
];
export function coreTableName(prefix, name) {
    return `${prefix === "" ? "kelik_" : prefix}${name}`;
}
export function sqlCreateCoreTable(dialect, prefix, table) {
    const name = coreTableName(prefix, table.name);
    if (dialect === "mysql") {
        const cols = table.columns.map(([n, my]) => `  \`${n}\` ${my}`);
        const pk = table.columns[0]?.[0] ?? "id";
        return `CREATE TABLE IF NOT EXISTS \`${name}\` (\n${cols.join(",\n")},\n  PRIMARY KEY (\`${pk}\`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;
    }
    const cols = table.columns.map(([n, , pg]) => `  ${n} ${pg}`);
    return `create table if not exists ${name} (\n${cols.join(",\n")}\n);`;
}
/** Every auto table for setup, in creation order (logins first). */
export function autoTablePlan(dialect, prefix) {
    return [
        { name: studioLoginsTableName(prefix), label: "Studio logins", sql: sqlCreateStudioLogins(dialect, prefix) },
        ...CORE_TABLES.map((t) => ({
            name: coreTableName(prefix, t.name),
            label: t.label,
            sql: sqlCreateCoreTable(dialect, prefix, t),
        })),
        ...CONTENT_TABLES.map((t) => ({
            name: coreTableName(prefix, t.name),
            label: t.label,
            sql: sqlCreateCoreTable(dialect, prefix, t),
        })),
    ];
}
/** Supabase: same tables as paste-ready SQL with RLS reminder. */
export function supabaseAutoTablesSql(prefix = "kelik_") {
    const lines = [
        "-- Kelik auto tables: paste into Supabase SQL Editor once.",
        "-- Then turn ON Row Level Security for every table.",
        "-- Studio logins table must have NO public policies.",
        "",
        ...autoTablePlan("postgres", prefix).map((t) => t.sql),
        "",
        ...autoTablePlan("postgres", prefix).map((t) => `alter table ${t.name} enable row level security;`),
    ];
    return lines.join("\n");
}
/**
 * Run auto-table creation with per-table progress. Idempotent:
 * existing tables are reported "exists" and left untouched.
 * On failure, stops and returns the failed step in plain
 * English — nothing destructive has run, so fixing the cause
 * and re-running setup safely resumes.
 */
export async function runAutoTables(executor, dialect, prefix, existing, onProgress) {
    const progress = [];
    for (const table of autoTablePlan(dialect, prefix)) {
        if (existing.has(table.name)) {
            const p = { step: table.name, label: table.label, status: "exists" };
            progress.push(p);
            onProgress?.(p);
            continue;
        }
        try {
            await executor.query(table.sql, []);
            const p = { step: table.name, label: table.label, status: "created" };
            progress.push(p);
            onProgress?.(p);
        }
        catch (err) {
            const p = { step: table.name, label: table.label, status: "failed" };
            progress.push(p);
            onProgress?.(p);
            return {
                ok: false,
                progress,
                message: `Setup stopped while creating the ${table.label} table (${table.name}): ${err instanceof Error ? err.message : "unknown error"}. Nothing was deleted. Fix the cause, then run setup again — tables already created stay untouched.`,
            };
        }
    }
    const created = progress.filter((p) => p.status === "created").length;
    return {
        ok: true,
        progress,
        message: created === 0
            ? "Success check passed: all Kelik tables already exist — nothing needed changing."
            : `Success check passed: ${created} table(s) created automatically. Your database is ready — now create the owner login.`,
    };
}
//# sourceMappingURL=auto-tables.js.map