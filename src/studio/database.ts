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

import type { DataFieldSchema, DataTableSchema } from "../data/schema.js";
import {
  sqlColumnsFor,
  sqlCreateTable,
  sqlCreateUsers,
  sqlIdent,
  sqlTableName,
  sqlUsersTableName,
  type SqlDialect,
} from "../data/sql/sqlgen.js";
import { snapshotHashOf, type LiveRow } from "../live/model.js";
import { ensureRowIds, validateLiveWrite } from "../live/write.js";
import { autoTablePlan, runAutoTables, type SetupProgress } from "./auto-tables.js";

export type DatabaseBackendKind = "github" | "supabase" | "mysql" | "postgres" | "local";

export const DATABASE_BACKENDS: { kind: DatabaseBackendKind; label: string; bestFor: string }[] = [
  { kind: "github", label: "GitHub", bestFor: "Free and simple — your data lives as files in a GitHub repository." },
  { kind: "supabase", label: "Supabase", bestFor: "Free tier with logins and realtime — a hosted Postgres with an API." },
  { kind: "mysql", label: "MySQL", bestFor: "Your existing hosting — the database your host already gives you." },
  { kind: "postgres", label: "Postgres", bestFor: "Advanced — your own Postgres server or a hosted one." },
  { kind: "local", label: "Local (local-only)", bestFor: "Local-only on this computer — permanent for this website, no hosting account needed. It cannot be changed later; a different database means starting over." },
];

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

export const DEFAULT_TABLE_PREFIX = "kelik_";
export const DEFAULT_DB_HOST = "localhost";

export function defaultPortFor(dialect: SqlDialect): number {
  return dialect === "mysql" ? 3306 : 5432;
}

/**
 * Table prefix rule (KL3141): letters, numbers and underscores
 * only, 1–32 characters, starting with a letter or underscore —
 * so a prefix can never smuggle SQL syntax.
 */
export function validateTablePrefix(prefix: string): string | null {
  if (typeof prefix !== "string" || prefix === "") return "Enter a table prefix, for example kelik_.";
  if (prefix.length > 32) return "The table prefix is too long — keep it to 32 characters or fewer.";
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(prefix)) {
    return "The table prefix may only contain letters, numbers and underscores, and must start with a letter or underscore.";
  }
  return null;
}

/** Validate the install form. Returns plain problems (empty = valid). */
export function validateSqlConnection(input: Partial<SqlConnectionInput>, dialect: SqlDialect): string[] {
  const problems: string[] = [];
  const database = (input.database ?? "").trim();
  const username = (input.username ?? "").trim();
  const host = (input.host ?? DEFAULT_DB_HOST).trim();
  const port = input.port ?? defaultPortFor(dialect);
  if (database === "") problems.push("Enter the database name.");
  else if (!/^[A-Za-z0-9_$-]{1,64}$/.test(database)) {
    problems.push("The database name may only contain letters, numbers, underscores, hyphens and dollar signs.");
  }
  if (username === "") problems.push("Enter the database username.");
  else if (username.length > 64 || /[\s;'"\\]/.test(username)) {
    problems.push("The username contains characters a database username cannot have.");
  }
  // Password is optional: local MySQL/Postgres (XAMPP/WAMP root)
  // often has no password at all — blank must be accepted and is
  // passed to the driver as an empty password. Only a non-string
  // or absurdly long value is a problem.
  if (input.password !== undefined && typeof input.password !== "string") {
    problems.push("The database password must be text — leave it blank if your database has no password.");
  } else if (typeof input.password === "string" && input.password.length > 512) {
    problems.push("The database password is too long.");
  }
  if (host === "") problems.push("Enter the database host (localhost if the database is on this computer).");
  else if (/[\s;'"\\/@]/.test(host)) problems.push("The database host does not look like a hostname.");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push("The port must be a number between 1 and 65535.");
  }
  const prefixProblem = validateTablePrefix(input.tablePrefix ?? DEFAULT_TABLE_PREFIX);
  if (prefixProblem) problems.push(prefixProblem);
  return problems;
}

/** Normalise raw form input into a connection (defaults applied). */
export function normaliseSqlConnection(input: Partial<SqlConnectionInput>, dialect: SqlDialect): SqlConnectionInput {
  return {
    database: (input.database ?? "").trim(),
    username: (input.username ?? "").trim(),
    password: typeof input.password === "string" ? input.password : "",
    host: (input.host ?? DEFAULT_DB_HOST).trim() || DEFAULT_DB_HOST,
    port: Number.isInteger(input.port) ? (input.port as number) : defaultPortFor(dialect),
    tablePrefix: (input.tablePrefix ?? DEFAULT_TABLE_PREFIX).trim() || DEFAULT_TABLE_PREFIX,
    ssl: input.ssl === true,
  };
}

/* ------------------------------------------------------------------ */
/* SQL executor boundary                                               */
/* ------------------------------------------------------------------ */

export interface SqlExecutor {
  /** Run one statement with bound parameters; returns result rows. */
  query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>;
  close(): Promise<void>;
}

export type SqlExecutorFactory = (dialect: SqlDialect, conn: SqlConnectionInput) => Promise<SqlExecutor>;

/** Quote an identifier from the validated schema allowlist. */
export function qident(dialect: SqlDialect, name: string): string {
  const safe = name.replace(/[^A-Za-z0-9_]/g, "");
  return dialect === "mysql" ? `\`${safe}\`` : `"${safe}"`;
}

function placeholder(dialect: SqlDialect, index: number): string {
  return dialect === "mysql" ? "?" : `$${index + 1}`;
}

/**
 * Open a real MySQL/Postgres connection (mysql2 / pg are optional
 * dependencies, loaded lazily so the compiler stays dependency-
 * free). Timeouts are short; errors are mapped to plain language
 * by plainSqlError and never echo the password.
 */
export const openSqlExecutor: SqlExecutorFactory = async (dialect, conn) => {
  if (dialect === "mysql") {
    let mysql: typeof import("mysql2/promise");
    try {
      mysql = await import("mysql2/promise");
    } catch {
      throw new Error(
        "The MySQL driver is not installed. Run `npm install -g kelik` again (it installs the driver), or `npm install mysql2` next to Kelik.",
      );
    }
    const connection = await mysql.createConnection({
      host: conn.host,
      port: conn.port,
      database: conn.database,
      user: conn.username,
      password: conn.password,
      charset: "utf8mb4",
      connectTimeout: 8000,
      ...(conn.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    });
    return {
      async query(sql, params) {
        const [rows] = await connection.execute(sql, params as never[]);
        if (Array.isArray(rows)) return rows as Record<string, unknown>[];
        // OkPacket: surface affectedRows (the Live API core's
        // conditional stock decrement reads it).
        const out: Record<string, unknown>[] = [];
        (out as unknown as { affectedRows?: number }).affectedRows =
          (rows as { affectedRows?: number })?.affectedRows;
        return out;
      },
      async close() {
        await connection.end();
      },
    };
  }
  let pg: typeof import("pg");
  try {
    pg = await import("pg");
  } catch {
    throw new Error(
      "The Postgres driver is not installed. Run `npm install -g kelik` again (it installs the driver), or `npm install pg` next to Kelik.",
    );
  }
  const client = new pg.Client({
    host: conn.host,
    port: conn.port,
    database: conn.database,
    user: conn.username,
    password: conn.password,
    connectionTimeoutMillis: 8000,
    ...(conn.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
  });
  await client.connect();
  return {
    async query(sql, params) {
      const result = await client.query(sql, params as never[]);
      const rows = result.rows as Record<string, unknown>[];
      (rows as unknown as { affectedRows?: number }).affectedRows = result.rowCount ?? undefined;
      return rows;
    },
    async close() {
      await client.end();
    },
  };
};

/** Plain-language mapping for connection/SQL failures (no secrets). */
export function plainSqlError(err: unknown, dialect: SqlDialect, conn?: SqlConnectionInput): string {
  const raw = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string } | null)?.code ?? "";
  const label = dialect === "mysql" ? "MySQL" : "Postgres";
  const scrub = (text: string): string =>
    conn && conn.password !== "" ? text.split(conn.password).join("••••") : text;
  if (/ECONNREFUSED|connect ECONNREFUSED/i.test(raw) || code === "ECONNREFUSED") {
    return `Kelik could not reach the ${label} server. Check the database host and port — and that ${label} is running and accepts connections from this computer.`;
  }
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(raw) || code === "ENOTFOUND") {
    return `The database host name could not be found. Check the spelling of the host (localhost means this computer).`;
  }
  if (/ETIMEDOUT|timed out|timeout/i.test(raw) || code === "ETIMEDOUT") {
    return `The ${label} server did not answer in time. Check the host, port and any firewall between this computer and the database.`;
  }
  if (/access denied|password authentication failed|28P01|ER_ACCESS_DENIED/i.test(raw) || code === "ER_ACCESS_DENIED_ERROR" || code === "28P01") {
    return `The database refused the username or password. Check both — the username is the database user, not your hosting login.`;
  }
  if (/unknown database|does not exist|ER_BAD_DB_ERROR|3D000/i.test(raw) || code === "ER_BAD_DB_ERROR" || code === "3D000") {
    return `That database does not exist yet. Create it first in your hosting control panel, then run the installation again.`;
  }
  if (/permission denied|insufficient privilege|42501/i.test(raw) || code === "42501") {
    return `The database user is not allowed to create tables. Give the user CREATE, ALTER, SELECT, INSERT, UPDATE and DELETE on this database only.`;
  }
  if (/self-signed|certificate|SSL/i.test(raw)) {
    return `The secure (SSL) connection failed. Turn SSL off if your database does not offer it, or check the server's certificate.`;
  }
  return scrub(raw).slice(0, 300);
}

/** Test a connection: connect and run SELECT 1. */
export async function testSqlConnection(
  dialect: SqlDialect,
  conn: SqlConnectionInput,
  open: SqlExecutorFactory = openSqlExecutor,
): Promise<{ ok: boolean; message: string }> {
  const problems = validateSqlConnection(conn, dialect);
  if (problems.length > 0) return { ok: false, message: problems.join(" ") };
  let executor: SqlExecutor | null = null;
  try {
    executor = await open(dialect, conn);
    await executor.query("SELECT 1 AS ok", []);
    return { ok: true, message: `Connected to ${dialect === "mysql" ? "MySQL" : "Postgres"} database "${conn.database}".` };
  } catch (err) {
    return { ok: false, message: plainSqlError(err, dialect, conn) };
  } finally {
    if (executor) await executor.close().catch(() => undefined);
  }
}

/* ------------------------------------------------------------------ */
/* Additive table creation                                             */
/* ------------------------------------------------------------------ */

export interface SqlPlanStep {
  /** Plain description for the preview. */
  describe: string;
  /** The statement (identifiers from the schema allowlist only). */
  sql: string;
}

export interface SqlInstallPlan {
  steps: SqlPlanStep[];
  tables: { kelikName: string; sqlName: string; columns: string[]; exists: boolean }[];
}

/**
 * Build the additive install plan: CREATE TABLE IF NOT EXISTS for
 * missing tables, ADD COLUMN for missing columns of existing
 * ones. Never DROP, never retype (KL3143 guards this).
 */
export function planSqlInstall(
  tables: DataTableSchema[],
  dialect: SqlDialect,
  prefix: string,
  existing: Map<string, Set<string>>,
): SqlInstallPlan {
  const steps: SqlPlanStep[] = [];
  const tableInfos: SqlInstallPlan["tables"] = [];
  const usersName = sqlUsersTableName(prefix);
  if (!existing.has(usersName)) {
    steps.push({ describe: `Create the users table (${usersName})`, sql: sqlCreateUsers(dialect, prefix) });
  }
  // Auto tables (3.20.5): user creates an empty database only;
  // Kelik creates logins/pages/posts/media/shop/inbox/settings/
  // versions automatically, additively and idempotently.
  for (const auto of autoTablePlan(dialect, prefix)) {
    if (!existing.has(auto.name)) {
      steps.push({ describe: `Create the ${auto.label} table (${auto.name})`, sql: auto.sql });
    }
  }
  for (const table of tables) {
    const sqlName = sqlTableName(prefix, table.name);
    const columns = sqlColumnsFor(table, dialect);
    const have = existing.get(sqlName);
    tableInfos.push({
      kelikName: table.name,
      sqlName,
      columns: columns.map((c) => c.name),
      exists: have !== undefined,
    });
    if (have === undefined) {
      steps.push({ describe: `Create table ${sqlName} (${columns.length} columns)`, sql: sqlCreateTable(table, dialect, prefix) });
    } else {
      for (const column of columns) {
        if (have.has(column.name)) continue;
        const alter =
          dialect === "mysql"
            ? `ALTER TABLE ${qident(dialect, sqlName)} ADD COLUMN ${column.def}`
            : `alter table ${qident(dialect, sqlName)} add column ${column.def}`;
        steps.push({ describe: `Add column ${column.name} to ${sqlName}`, sql: alter });
      }
    }
  }
  return { steps, tables: tableInfos };
}

/** Read the existing table/column map for the prefixed tables. */
export async function readSqlSchema(
  executor: SqlExecutor,
  dialect: SqlDialect,
  conn: SqlConnectionInput,
): Promise<Map<string, Set<string>>> {
  const map = new Map<string, Set<string>>();
  if (dialect === "mysql") {
    const rows = await executor.query(
      "SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?",
      [conn.database],
    );
    for (const row of rows) {
      const t = String(row.t);
      if (!map.has(t)) map.set(t, new Set());
      map.get(t)?.add(String(row.c));
    }
  } else {
    const rows = await executor.query(
      "select table_name as t, column_name as c from information_schema.columns where table_schema = $1",
      ["public"],
    );
    for (const row of rows) {
      const t = String(row.t);
      if (!map.has(t)) map.set(t, new Set());
      map.get(t)?.add(String(row.c));
    }
  }
  return map;
}

/** Run the installation: plan against the live schema, execute, report. */
export async function runSqlInstall(
  tables: DataTableSchema[],
  dialect: SqlDialect,
  conn: SqlConnectionInput,
  open: SqlExecutorFactory = openSqlExecutor,
): Promise<{ ok: boolean; message: string; plan?: SqlInstallPlan; progress?: SetupProgress[] }> {
  const problems = validateSqlConnection(conn, dialect);
  if (problems.length > 0) return { ok: false, message: problems.join(" ") };
  let executor: SqlExecutor | null = null;
  try {
    executor = await open(dialect, conn);
    const existing = await readSqlSchema(executor, dialect, conn);
    const plan = planSqlInstall(tables, dialect, conn.tablePrefix, existing);
    const auto = await runAutoTables(executor, dialect, conn.tablePrefix, new Set(existing.keys()));
    if (!auto.ok) return { ok: false, message: auto.message, plan, progress: auto.progress };
    for (const step of plan.steps) {
      if (auto.progress.some((p) => step.sql === autoTablePlan(dialect, conn.tablePrefix).find((a) => a.name === p.step)?.sql)) continue;
      await executor.query(step.sql, []);
    }
    return {
      ok: true,
      message: auto.message,
      plan,
      progress: auto.progress,
    };
  } catch (err) {
    return { ok: false, message: plainSqlError(err, dialect, conn) };
  } finally {
    if (executor) await executor.close().catch(() => undefined);
  }
}

/* ------------------------------------------------------------------ */
/* Row IO (parameterised by construction)                              */
/* ------------------------------------------------------------------ */

function toSqlValue(field: DataFieldSchema, value: unknown, dialect: SqlDialect): unknown {
  if (value === undefined || value === null || value === "") return null;
  const type = field.type.toUpperCase();
  if (type === "NUMBER") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  if (type === "MONEY") {
    const n = Number(String(value).replace(/^[£$€]/, ""));
    return Number.isFinite(n) ? n : null;
  }
  if (type === "BOOL") {
    const truthy = value === true || value === 1 || String(value).toLowerCase() === "true";
    return dialect === "mysql" ? (truthy ? 1 : 0) : truthy;
  }
  return String(value);
}

function fromSqlValue(field: DataFieldSchema, value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const type = field.type.toUpperCase();
  if (type === "BOOL") {
    return value === true || value === 1 || String(value) === "1" || String(value).toLowerCase() === "true"
      ? "true"
      : "false";
  }
  if (type === "NUMBER" || type === "MONEY") {
    const n = Number(value);
    return Number.isFinite(n) ? String(n) : String(value);
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

/**
 * Replace a table's rows (the liveWrite SQL path). DELETE then
 * parameterised INSERTs inside a transaction where the driver
 * supports it; identifiers come from the schema allowlist only.
 */
export async function sqlReplaceRows(
  executor: SqlExecutor,
  dialect: SqlDialect,
  table: DataTableSchema,
  prefix: string,
  rows: LiveRow[],
): Promise<{ version: number }> {
  const sqlName = sqlTableName(prefix, table.name);
  const columns = ["id", ...table.fields.map((f) => sqlIdent(f.name))];
  const columnList = columns.map((c) => qident(dialect, c)).join(", ");
  const withIds = ensureRowIds(rows);
  const begin = dialect === "mysql" ? "START TRANSACTION" : "begin";
  const commit = dialect === "mysql" ? "COMMIT" : "commit";
  const rollback = dialect === "mysql" ? "ROLLBACK" : "rollback";
  await executor.query(begin, []).catch(() => undefined);
  try {
    await executor.query(`DELETE FROM ${qident(dialect, sqlName)}`, []);
    for (const row of withIds) {
      const marks = columns.map((_, i) => placeholder(dialect, i)).join(", ");
      const params = columns.map((column, i) => {
        if (i === 0) return String(row.id);
        const field = table.fields[i - 1] as DataFieldSchema;
        return toSqlValue(field, row[field.name], dialect);
      });
      await executor.query(`INSERT INTO ${qident(dialect, sqlName)} (${columnList}) VALUES (${marks})`, params);
    }
    await executor.query(commit, []).catch(() => undefined);
  } catch (err) {
    await executor.query(rollback, []).catch(() => undefined);
    throw err;
  }
  return { version: withIds.length };
}

/** Read a table's rows back into live-row shape. */
export async function sqlReadRows(
  executor: SqlExecutor,
  dialect: SqlDialect,
  table: DataTableSchema,
  prefix: string,
): Promise<LiveRow[]> {
  const sqlName = sqlTableName(prefix, table.name);
  const columns = ["id", ...table.fields.map((f) => sqlIdent(f.name))];
  const columnList = columns.map((c) => qident(dialect, c)).join(", ");
  const rows = await executor.query(
    `SELECT ${columnList} FROM ${qident(dialect, sqlName)} ORDER BY ${qident(dialect, "created_at")}, ${qident(dialect, "id")}`,
    [],
  );
  return rows.map((row) => {
    const out: LiveRow = { id: String(row.id) };
    for (const field of table.fields) {
      const value = fromSqlValue(field, row[sqlIdent(field.name)]);
      if (value !== undefined) out[field.name] = value;
    }
    return out;
  });
}

/* ------------------------------------------------------------------ */
/* Health                                                              */
/* ------------------------------------------------------------------ */

export interface DatabaseHealth {
  backend: DatabaseBackendKind;
  connected: boolean;
  message: string;
  tables: { name: string; rows: number | null }[];
  /** Total storage bytes where the backend reports it. */
  sizeBytes: number | null;
  lastSync: string | null;
}

export async function sqlHealth(
  tables: DataTableSchema[],
  dialect: SqlDialect,
  conn: SqlConnectionInput,
  open: SqlExecutorFactory = openSqlExecutor,
): Promise<DatabaseHealth> {
  let executor: SqlExecutor | null = null;
  try {
    executor = await open(dialect, conn);
    const counts: DatabaseHealth["tables"] = [];
    for (const table of tables) {
      const sqlName = sqlTableName(conn.tablePrefix, table.name);
      try {
        const rows = await executor.query(
          `SELECT COUNT(*) AS n FROM ${qident(dialect, sqlName)}`,
          [],
        );
        counts.push({ name: table.name, rows: Number(rows[0]?.n ?? 0) });
      } catch {
        counts.push({ name: table.name, rows: null });
      }
    }
    let sizeBytes: number | null = null;
    try {
      if (dialect === "mysql") {
        const rows = await executor.query(
          "SELECT COALESCE(SUM(DATA_LENGTH + INDEX_LENGTH), 0) AS bytes FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME LIKE ?",
          [conn.database, `${conn.tablePrefix}%`],
        );
        sizeBytes = Number(rows[0]?.bytes ?? 0);
      } else {
        const rows = await executor.query(
          "select coalesce(sum(pg_total_relation_size(c.oid)), 0) as bytes from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = $1 and c.relname like $2",
          ["public", `${conn.tablePrefix}%`],
        );
        sizeBytes = Number(rows[0]?.bytes ?? 0);
      }
    } catch {
      sizeBytes = null;
    }
    return {
      backend: dialect,
      connected: true,
      message: `Connected to "${conn.database}" on ${conn.host}.`,
      tables: counts,
      sizeBytes,
      lastSync: null,
    };
  } catch (err) {
    return {
      backend: dialect,
      connected: false,
      message: plainSqlError(err, dialect, conn),
      tables: tables.map((t) => ({ name: t.name, rows: null })),
      sizeBytes: null,
      lastSync: null,
    };
  } finally {
    if (executor) await executor.close().catch(() => undefined);
  }
}

/* ------------------------------------------------------------------ */
/* Backend migration                                                   */
/* ------------------------------------------------------------------ */

export interface BackendIO {
  read(table: DataTableSchema): Promise<LiveRow[]>;
  write(table: DataTableSchema, rows: LiveRow[]): Promise<{ ok: boolean; errors?: string[] }>;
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
export function canonicalLiveRow(table: DataTableSchema, row: LiveRow): LiveRow {
  const out: LiveRow = { id: String(row.id ?? "") };
  for (const field of table.fields) {
    const value = fromSqlValue(field, toSqlValue(field, row[field.name], "mysql"));
    if (value !== undefined) out[field.name] = value;
  }
  return out;
}

/**
 * Copy every table from one backend to another through the typed
 * schema: read → validate → write → read back → compare counts
 * and snapshot hashes. The source is never modified.
 */
export async function migrateBackend(
  tables: DataTableSchema[],
  from: BackendIO,
  to: BackendIO,
): Promise<MigrationReport> {
  const report: MigrationReport = { ok: true, tables: [], errors: [] };
  for (const table of tables) {
    try {
      const rows = await from.read(table);
      const errors = validateLiveWrite(table, rows);
      if (errors.length > 0) {
        report.ok = false;
        report.errors.push(`"${table.name}": ${errors.join("; ")}`);
        continue;
      }
      const written = await to.write(table, rows);
      if (!written.ok) {
        report.ok = false;
        report.errors.push(`"${table.name}": ${(written.errors ?? ["write failed"]).join("; ")}`);
        continue;
      }
      const after = await to.read(table);
      const hashBefore = snapshotHashOf(ensureRowIds(rows).map((r) => canonicalLiveRow(table, r)));
      const hashAfter = snapshotHashOf(ensureRowIds(after).map((r) => canonicalLiveRow(table, r)));
      const match = after.length === rows.length && hashBefore === hashAfter;
      if (!match) {
        report.ok = false;
        report.errors.push(`"${table.name}": the copied data does not match the original (counts or content differ).`);
      }
      report.tables.push({ table: table.name, rows: rows.length, hashBefore, hashAfter, match });
    } catch (err) {
      report.ok = false;
      report.errors.push(`"${table.name}": ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return report;
}

/** SQL BackendIO over an executor factory (opens per operation). */
export function sqlBackendIO(
  dialect: SqlDialect,
  conn: SqlConnectionInput,
  open: SqlExecutorFactory = openSqlExecutor,
): BackendIO {
  return {
    async read(table) {
      const executor = await open(dialect, conn);
      try {
        return await sqlReadRows(executor, dialect, table, conn.tablePrefix);
      } finally {
        await executor.close().catch(() => undefined);
      }
    },
    async write(table, rows) {
      const executor = await open(dialect, conn);
      try {
        await sqlReplaceRows(executor, dialect, table, conn.tablePrefix, rows);
        return { ok: true };
      } catch (err) {
        return { ok: false, errors: [plainSqlError(err, dialect, conn)] };
      } finally {
        await executor.close().catch(() => undefined);
      }
    },
  };
}
