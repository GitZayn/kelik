/**
 * Kelik Studio Database Choice (spec 3.14).
 *
 * The owner picks where a site's data lives — GitHub, Supabase,
 * MySQL, Postgres or Local — in Kelik's 5-minute database setup:
 * Database name, Username, Password, Database host (localhost),
 * Table prefix (kelik_), then "Run the installation". Underneath,
 * Kelik's guarantees hold:
 *
 * - Credentials are server-side only (the Studio credential store
 *   or environment). kelik.json records the backend kind and
 *   non-secret identifiers (host, database, username, prefix) —
 *   never a password. Proof records carry the backend name only.
 * - Every value reaches SQL as a bound parameter. Identifiers
 *   (table/column names) come only from validated DATA schemas
 *   through sqlIdent()/qident() — never from request input.
 * - Table creation is additive only: CREATE TABLE IF NOT EXISTS
 *   and ADD COLUMN for what is missing. Nothing is ever dropped
 *   or retyped by an install or migration.
 * - The selected database is permanent for the website (Zain
 *   rule): Studio never switches or disconnects it. Only export
 *   and import into the same database are allowed; changing
 *   database means starting over with a new website setup.
 *
 * The SQL driver boundary is SqlExecutor: production opens
 * mysql2 / pg (optional dependencies, loaded lazily); tests and
 * tests inject a fake at the same boundary.
 */
import type { DataTableSchema } from "../data/schema.js";
import { type SqlDialect } from "../data/sql/sqlgen.js";
import { type LiveRow } from "../live/model.js";
import { type SetupProgress } from "./auto-tables.js";
export type DatabaseBackendKind = "github" | "supabase" | "mysql" | "postgres" | "local";
export declare const DATABASE_BACKENDS: {
    kind: DatabaseBackendKind;
    label: string;
    bestFor: string;
}[];
/** Database-setup connection fields (spec 3.14): the familiar five fields plus port/SSL. */
export interface SqlConnectionInput {
    /** Database name. */
    database: string;
    /** Username. */
    username: string;
    /** Password (server-side only; never returned to the browser). Optional — blank for local databases with no password. */
    password: string;
    /** Database host. Default "localhost". */
    host: string;
    /** Port. Default 3306 (MySQL) / 5432 (Postgres). */
    port: number;
    /** Table prefix. Default "kelik_". */
    tablePrefix: string;
    /** Use TLS for the connection. */
    ssl: boolean;
}
export declare const DEFAULT_TABLE_PREFIX = "kelik_";
export declare const DEFAULT_DB_HOST = "localhost";
export declare function defaultPortFor(dialect: SqlDialect): number;
/**
 * Table prefix rule (KL3141): letters, numbers and underscores
 * only, 1–32 characters, starting with a letter or underscore —
 * so a prefix can never smuggle SQL syntax.
 */
export declare function validateTablePrefix(prefix: string): string | null;
/** Validate the install form. Returns plain problems (empty = valid). */
export declare function validateSqlConnection(input: Partial<SqlConnectionInput>, dialect: SqlDialect): string[];
/** Normalise raw form input into a connection (defaults applied). */
export declare function normaliseSqlConnection(input: Partial<SqlConnectionInput>, dialect: SqlDialect): SqlConnectionInput;
export interface SqlExecutor {
    /** Run one statement with bound parameters; returns result rows. */
    query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>;
    close(): Promise<void>;
}
export type SqlExecutorFactory = (dialect: SqlDialect, conn: SqlConnectionInput) => Promise<SqlExecutor>;
/** Quote an identifier from the validated schema allowlist. */
export declare function qident(dialect: SqlDialect, name: string): string;
/**
 * Open a real MySQL/Postgres connection (mysql2 / pg are optional
 * dependencies, loaded lazily so the compiler stays dependency-
 * free). Timeouts are short; errors are mapped to plain language
 * by plainSqlError and never echo the password.
 */
export declare const openSqlExecutor: SqlExecutorFactory;
/** Plain-language mapping for connection/SQL failures (no secrets). */
export declare function plainSqlError(err: unknown, dialect: SqlDialect, conn?: SqlConnectionInput): string;
/** Test a connection: connect and run SELECT 1. */
export declare function testSqlConnection(dialect: SqlDialect, conn: SqlConnectionInput, open?: SqlExecutorFactory): Promise<{
    ok: boolean;
    message: string;
}>;
export interface SqlPlanStep {
    /** Plain description for the preview. */
    describe: string;
    /** The statement (identifiers from the schema allowlist only). */
    sql: string;
}
export interface SqlInstallPlan {
    steps: SqlPlanStep[];
    tables: {
        kelikName: string;
        sqlName: string;
        columns: string[];
        exists: boolean;
    }[];
}
/**
 * Build the additive install plan: CREATE TABLE IF NOT EXISTS for
 * missing tables, ADD COLUMN for missing columns of existing
 * ones. Never DROP, never retype (KL3143 guards this).
 */
export declare function planSqlInstall(tables: DataTableSchema[], dialect: SqlDialect, prefix: string, existing: Map<string, Set<string>>): SqlInstallPlan;
/** Read the existing table/column map for the prefixed tables. */
export declare function readSqlSchema(executor: SqlExecutor, dialect: SqlDialect, conn: SqlConnectionInput): Promise<Map<string, Set<string>>>;
/** Run the installation: plan against the live schema, execute, report. */
export declare function runSqlInstall(tables: DataTableSchema[], dialect: SqlDialect, conn: SqlConnectionInput, open?: SqlExecutorFactory): Promise<{
    ok: boolean;
    message: string;
    plan?: SqlInstallPlan;
    progress?: SetupProgress[];
}>;
/**
 * Replace a table's rows (the liveWrite SQL path). DELETE then
 * parameterised INSERTs inside a transaction where the driver
 * supports it; identifiers come from the schema allowlist only.
 */
export declare function sqlReplaceRows(executor: SqlExecutor, dialect: SqlDialect, table: DataTableSchema, prefix: string, rows: LiveRow[]): Promise<{
    version: number;
}>;
/** Read a table's rows back into live-row shape. */
export declare function sqlReadRows(executor: SqlExecutor, dialect: SqlDialect, table: DataTableSchema, prefix: string): Promise<LiveRow[]>;
export interface DatabaseHealth {
    backend: DatabaseBackendKind;
    connected: boolean;
    message: string;
    tables: {
        name: string;
        rows: number | null;
    }[];
    /** Total storage bytes where the backend reports it. */
    sizeBytes: number | null;
    lastSync: string | null;
}
export declare function sqlHealth(tables: DataTableSchema[], dialect: SqlDialect, conn: SqlConnectionInput, open?: SqlExecutorFactory): Promise<DatabaseHealth>;
export interface BackendIO {
    read(table: DataTableSchema): Promise<LiveRow[]>;
    write(table: DataTableSchema, rows: LiveRow[]): Promise<{
        ok: boolean;
        errors?: string[];
    }>;
}
export interface MigrationTableReport {
    table: string;
    rows: number;
    hashBefore: string;
    hashAfter: string;
    match: boolean;
}
export interface MigrationReport {
    ok: boolean;
    tables: MigrationTableReport[];
    errors: string[];
}
/** Canonical row shape for cross-backend comparison (spec 3.14). */
export declare function canonicalLiveRow(table: DataTableSchema, row: LiveRow): LiveRow;
/**
 * Copy every table from one backend to another through the typed
 * schema: read → validate → write → read back → compare counts
 * and snapshot hashes. The source is never modified.
 */
export declare function migrateBackend(tables: DataTableSchema[], from: BackendIO, to: BackendIO): Promise<MigrationReport>;
/** SQL BackendIO over an executor factory (opens per operation). */
export declare function sqlBackendIO(dialect: SqlDialect, conn: SqlConnectionInput, open?: SqlExecutorFactory): BackendIO;
