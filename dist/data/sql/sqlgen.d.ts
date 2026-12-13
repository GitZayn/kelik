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
import type { DataFieldSchema, DataRecord, DataTableSchema } from "../schema.js";
export type SqlDialect = "mysql" | "postgres";
/**
 * SQL identifier for a Kelik name (table names use hyphens; SQL
 * uses underscores). Allowlist, not escaping: quotes, backticks,
 * semicolons or whitespace in a name are refused, so generated
 * DDL can never break out of its quoted identifier.
 */
export declare function sqlIdent(name: string): string;
/** Validate a physical table prefix ("" or an identifier prefix). */
export declare function sqlPrefix(prefix: string): string;
/** Column type for a Kelik FIELD type, per dialect. */
export declare function sqlType(field: DataFieldSchema, dialect: SqlDialect): string;
/** Generate the full schema SQL for a set of tables (deterministic). */
export declare function generateSqlSchema(tables: DataTableSchema[], dialect: SqlDialect, prefix?: string): string;
/**
 * INSERT statements for RECORD seeds (spec 3.10). Ids are the
 * deterministic seed-N ids; RELATION values naming a seed id of
 * the target table resolve to that seed. Queue tables seed as
 * approved (owner data, not a pending submission). Idempotent:
 * re-running the file skips rows that already exist.
 */
export declare function generateSeedSql(tables: DataTableSchema[], seedsByTable: Map<string, DataRecord[]>, dialect: SqlDialect, prefix?: string): string;
/** Physical SQL table name for a Kelik table under a prefix (spec 3.14). */
export declare function sqlTableName(prefix: string, tableName: string): string;
/** Physical users table name under a prefix (spec 3.14): kelik_ → kelik_users. */
export declare function sqlUsersTableName(prefix: string): string;
/**
 * The columns a table should have, in creation order (spec 3.14:
 * the additive-migration planner diffs this against the live
 * database and only ever ADDs what is missing).
 */
export declare function sqlColumnsFor(table: DataTableSchema, dialect: SqlDialect): {
    name: string;
    def: string;
}[];
/** One CREATE TABLE statement for a table under a prefix (spec 3.14). */
export declare function sqlCreateTable(table: DataTableSchema, dialect: SqlDialect, prefix: string): string;
/** The users-table CREATE statement under a prefix (spec 3.14). */
export declare function sqlCreateUsers(dialect: SqlDialect, prefix: string): string;
