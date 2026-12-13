/**
 * Kelik Data MySQL/PostgreSQL backends (spec 3.8) — SQL schema
 * generation.
 *
 * `kelik db create --backend mysql|postgres` turns the page's
 * DATA tables into one deterministic SQL file for the owner's
 * own database:
 *
 *   - a `kelik_users` table (id, email, password_hash, role) the
 *     generated API authenticates against;
 *   - one table per DATA block (id/created_at/updated_at + the
 *     declared FIELDs; queue tables also get `status`; OWNER
 *     fields become a user id column the API checks per request);
 *   - foreign keys for RELATION fields (ONDELETE honoured);
 *   - indexes for RELATION/OWNER/indexFields.
 *
 * There is no row-level security in MySQL and the generated API
 * is the only client, so access control (PUBLIC reads, PERMIT
 * matrix, owner-row isolation, PRIVATE-field stripping) is
 * enforced by the API using the same schema metadata — the SQL
 * here only shapes storage. The file contains no secrets.
 */
import { ownerFieldOf } from "../schema.js";
/**
 * SQL identifier for a Kelik name (table names use hyphens; SQL
 * uses underscores). Allowlist, not escaping: quotes, backticks,
 * semicolons or whitespace in a name are refused, so generated
 * DDL can never break out of its quoted identifier.
 */
export function sqlIdent(name) {
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) {
        throw new Error(`invalid SQL identifier "${name}": use letters, digits, hyphens and underscores, starting with a letter`);
    }
    return name.replace(/-/g, "_");
}
/** Validate a physical table prefix ("" or an identifier prefix). */
export function sqlPrefix(prefix) {
    if (prefix !== "" && !/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(prefix)) {
        throw new Error(`invalid SQL table prefix "${prefix}": letters, numbers and underscores, max 32 characters`);
    }
    return prefix;
}
function sqlString(value) {
    return `'${value.replace(/'/g, "''")}'`;
}
/** Column type for a Kelik FIELD type, per dialect. */
export function sqlType(field, dialect) {
    switch (field.type.toUpperCase()) {
        case "NUMBER":
            return dialect === "mysql" ? "DECIMAL(18,4)" : "numeric";
        case "MONEY":
            return dialect === "mysql" ? "DECIMAL(12,2)" : "numeric(12,2)";
        case "DATE":
            return "DATE";
        case "BOOL":
            return dialect === "mysql" ? "TINYINT(1)" : "boolean";
        case "RELATION":
        case "OWNER":
            return dialect === "mysql" ? "VARCHAR(64)" : "text";
        default:
            return dialect === "mysql" ? "TEXT" : "text";
    }
}
function columnDef(field, dialect) {
    const q = dialect === "mysql" ? "`" : '"';
    const parts = [`${q}${sqlIdent(field.name)}${q} ${sqlType(field, dialect)}`];
    if (field.required)
        parts.push("NOT NULL");
    if (field.type.toUpperCase() === "CHOICE" && field.choices && field.choices.length > 0) {
        parts.push(`CHECK (${q}${sqlIdent(field.name)}${q} IN (${field.choices.map(sqlString).join(", ")}))`);
    }
    return parts.join(" ");
}
function usersSql(dialect, prefix = "kelik_") {
    const users = `${prefix}users`;
    if (dialect === "mysql") {
        return `-- Kelik Data (spec 3.8): API users. The generated API
-- authenticates against this table; passwords are stored as
-- salted PBKDF2 hashes (never plaintext). Create the owner with:
--   kelik db user add owner@example.com --role owner
CREATE TABLE IF NOT EXISTS \`${users}\` (
  \`id\` VARCHAR(64) NOT NULL PRIMARY KEY,
  \`email\` VARCHAR(255) NOT NULL UNIQUE,
  \`password_hash\` VARCHAR(255) NOT NULL,
  \`role\` VARCHAR(32) NOT NULL DEFAULT 'staff',
  \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;
    }
    return `-- Kelik Data (spec 3.8): API users. The generated API
-- authenticates against this table; passwords are stored as
-- salted PBKDF2 hashes (never plaintext). Create the owner with:
--   kelik db user add owner@example.com --role owner
create table if not exists ${users} (
  id text primary key,
  email text not null unique,
  password_hash text not null,
  role text not null default 'staff',
  created_at timestamptz not null default now()
);`;
}
function tableSql(table, dialect, prefix = "") {
    const q = dialect === "mysql" ? "`" : '"';
    const name = `${prefix}${sqlIdent(table.name)}`;
    const lines = [];
    if (dialect === "mysql") {
        lines.push(`\`id\` VARCHAR(64) NOT NULL PRIMARY KEY`);
        lines.push(`\`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`);
        lines.push(`\`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`);
    }
    else {
        lines.push(`"id" text primary key`);
        lines.push(`"created_at" timestamptz not null default now()`);
        lines.push(`"updated_at" timestamptz not null default now()`);
    }
    if (table.submit === "queue") {
        lines.push(dialect === "mysql"
            ? `\`status\` VARCHAR(32) NOT NULL DEFAULT 'pending'`
            : `"status" text not null default 'pending'`);
    }
    for (const field of table.fields)
        lines.push(columnDef(field, dialect));
    // Foreign keys for RELATION fields.
    for (const field of table.fields) {
        if (field.relation === undefined)
            continue;
        const onDelete = field.onDelete === "CASCADE" ? "CASCADE" : field.onDelete === "SETNULL" ? "SET NULL" : "RESTRICT";
        lines.push(`FOREIGN KEY (${q}${sqlIdent(field.name)}${q}) REFERENCES ${q}${prefix}${sqlIdent(field.relation)}${q} (${q}id${q}) ON DELETE ${onDelete}`);
    }
    const create = dialect === "mysql"
        ? `CREATE TABLE IF NOT EXISTS \`${name}\` (\n  ${lines.join(",\n  ")}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`
        : `create table if not exists ${q}${name}${q} (\n  ${lines.join(",\n  ")}\n);`;
    const indexes = [];
    const indexFields = new Set(table.indexFields ?? []);
    for (const field of table.fields) {
        if (field.relation !== undefined || field.owner)
            indexFields.add(field.name);
    }
    if (table.submit === "queue")
        indexFields.add("status");
    for (const fieldName of [...indexFields].sort()) {
        const idx = `kelik_${name}_${sqlIdent(fieldName)}_idx`;
        indexes.push(dialect === "mysql"
            ? `CREATE INDEX \`${idx}\` ON \`${name}\` (\`${sqlIdent(fieldName)}\`);`
            : `create index if not exists "${idx}" on "${name}" ("${sqlIdent(fieldName)}");`);
    }
    const owner = ownerFieldOf(table);
    const ownerNote = owner
        ? `\n-- OWNER field "${owner.name}": the API stamps it with the signed-in\n-- user's id and only returns rows the caller owns (PERMIT owner-row).`
        : "";
    return `-- Table "${table.name}" (submit: ${table.submit})${ownerNote}\n${create}${indexes.length > 0 ? `\n${indexes.join("\n")}` : ""}`;
}
/** Generate the full schema SQL for a set of tables (deterministic). */
export function generateSqlSchema(tables, dialect, prefix = "") {
    prefix = sqlPrefix(prefix);
    const parts = [
        `-- Kelik Data (spec 3.8): ${dialect === "mysql" ? "MySQL" : "PostgreSQL"} schema generated by \`kelik db create --backend ${dialect}\`.`,
        `-- Run this once against your database, then deploy the generated API`,
        `-- (api/ folder) — the API is the only client that talks to this`,
        `-- database; credentials live in the API's environment, never in pages.`,
        ``,
        usersSql(dialect, prefix === "" ? "kelik_" : prefix),
    ];
    for (const table of tables) {
        parts.push(``, tableSql(table, dialect, prefix));
    }
    return `${parts.join("\n")}\n`;
}
/** SQL literal for one seed value, by field type. */
function seedLiteral(field, value, dialect) {
    const text = String(value);
    switch (field.type.toUpperCase()) {
        case "NUMBER":
        case "MONEY": {
            // Emitted unquoted: validated, never interpolated raw.
            const numeric = text.replace(/^[£$€]/, "").trim();
            if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(numeric)) {
                throw new Error(`seed value for "${field.name}" is not a number: ${JSON.stringify(text)}`);
            }
            return numeric;
        }
        case "BOOL": {
            const bool = text.trim().toLowerCase();
            if (bool !== "true" && bool !== "false") {
                throw new Error(`seed value for "${field.name}" is not a boolean: ${JSON.stringify(text)}`);
            }
            return dialect === "mysql" ? (bool === "true" ? "1" : "0") : bool;
        }
        default:
            return sqlString(text);
    }
}
/**
 * INSERT statements for RECORD seeds (spec 3.10). Ids are the
 * deterministic seed-N ids; RELATION values naming a seed id of
 * the target table resolve to that seed. Queue tables seed as
 * approved (owner data, not a pending submission). Idempotent:
 * re-running the file skips rows that already exist.
 */
export function generateSeedSql(tables, seedsByTable, dialect, prefix = "") {
    prefix = sqlPrefix(prefix);
    const q = dialect === "mysql" ? "`" : '"';
    const parts = [];
    for (const table of tables) {
        const seeds = seedsByTable.get(table.name) ?? [];
        if (seeds.length === 0)
            continue;
        const name = `${prefix}${sqlIdent(table.name)}`;
        for (const seed of seeds) {
            const columns = [`${q}id${q}`];
            const values = [sqlString(seed.id)];
            if (table.submit === "queue") {
                columns.push(`${q}status${q}`);
                values.push(sqlString("approved"));
            }
            for (const field of table.fields) {
                if (field.owner || field.private || field.encrypted)
                    continue;
                const value = seed.fields[field.name];
                if (value === undefined)
                    continue;
                columns.push(`${q}${sqlIdent(field.name)}${q}`);
                values.push(seedLiteral(field, value, dialect));
            }
            if (dialect === "mysql") {
                parts.push(`INSERT IGNORE INTO ${q}${name}${q} (${columns.join(", ")}) VALUES (${values.join(", ")});`);
            }
            else {
                parts.push(`insert into ${q}${name}${q} (${columns.join(", ")}) values (${values.join(", ")}) on conflict ("id") do nothing;`);
            }
        }
    }
    if (parts.length === 0)
        return "";
    return `\n-- Seed records from RECORD blocks (spec 3.10), validated at compile time.\n${parts.join("\n")}\n`;
}
/** Physical SQL table name for a Kelik table under a prefix (spec 3.14). */
export function sqlTableName(prefix, tableName) {
    return `${sqlPrefix(prefix)}${sqlIdent(tableName)}`;
}
/** Physical users table name under a prefix (spec 3.14): kelik_ → kelik_users. */
export function sqlUsersTableName(prefix) {
    return `${prefix === "" ? "kelik_" : sqlPrefix(prefix)}users`;
}
/**
 * The columns a table should have, in creation order (spec 3.14:
 * the additive-migration planner diffs this against the live
 * database and only ever ADDs what is missing).
 */
export function sqlColumnsFor(table, dialect) {
    const q = dialect === "mysql" ? "`" : '"';
    const columns = [
        {
            name: "id",
            def: dialect === "mysql" ? "`id` VARCHAR(64) NOT NULL PRIMARY KEY" : '"id" text primary key',
        },
        {
            name: "created_at",
            def: dialect === "mysql"
                ? "`created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP"
                : '"created_at" timestamptz not null default now()',
        },
        {
            name: "updated_at",
            def: dialect === "mysql"
                ? "`updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"
                : '"updated_at" timestamptz not null default now()',
        },
    ];
    if (table.submit === "queue") {
        columns.push({
            name: "status",
            def: dialect === "mysql" ? "`status` VARCHAR(32) NOT NULL DEFAULT 'pending'" : `"status" text not null default 'pending'`,
        });
    }
    for (const field of table.fields) {
        columns.push({ name: sqlIdent(field.name), def: columnDef(field, dialect) });
    }
    void q;
    return columns;
}
/** One CREATE TABLE statement for a table under a prefix (spec 3.14). */
export function sqlCreateTable(table, dialect, prefix) {
    return tableSql(table, dialect, sqlPrefix(prefix));
}
/** The users-table CREATE statement under a prefix (spec 3.14). */
export function sqlCreateUsers(dialect, prefix) {
    return usersSql(dialect, prefix === "" ? "kelik_" : sqlPrefix(prefix));
}
//# sourceMappingURL=sqlgen.js.map