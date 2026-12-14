/** Kelik agent orchestration (3.20.27): database intelligence,
 * structured generation contracts, and multi-agent task planning.
 *
 * Everything here is pure and deterministic: same input, same output,
 * no I/O, no model calls. Any AI model/agent drives these tools;
 * Kelik supplies the schema knowledge, the contract checks, and the
 * task graph. Inputs are never mutated (the one exception is a Run,
 * which is state by design — transitions update it in place and also
 * return it, so both `completeTask(run, ...)` and
 * `run = completeTask(run, ...)` styles work).
 */
import type { AgentFiles, Finding } from "./types.js";

/* ------------------------------------------------------------------ */
/* 1. Database intelligence                                            */
/* ------------------------------------------------------------------ */

export interface SchemaColumn {
  name: string;
  /** Normalised type, e.g. "VARCHAR(255)", "INT", "DECIMAL(10,2)". */
  type: string;
  nullable: boolean;
  primaryKey: boolean;
  references?: { table: string; column?: string };
}
export interface ForeignKey {
  column: string;
  referencesTable: string;
  referencesColumn?: string;
  onDelete?: string;
  onUpdate?: string;
}
export interface SchemaTable {
  name: string;
  columns: SchemaColumn[];
  foreignKeys: ForeignKey[];
}
export interface Schema {
  tables: SchemaTable[];
}

const IDENT = String.raw`(?:"([^"]+)"|\`([^\`]+)\`|\[([^\]]+)\]|([A-Za-z_][\w$]*))`;
function identName(m: RegExpExecArray, at: number): string {
  return m[at] ?? m[at + 1] ?? m[at + 2] ?? m[at + 3] ?? "";
}

/** Remove -- and /* *\/ comments, preserving string literals. */
function stripSqlComments(sql: string): string {
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i], n = sql[i + 1] ?? "";
    if (c === "'" || c === '"' || c === "`") {
      const q = c; out += c; i++;
      while (i < sql.length) { out += sql[i]; if (sql[i] === q && sql[i - 1] !== "\\") break; i++; }
    } else if (c === "-" && n === "-") { while (i < sql.length && sql[i] !== "\n") i++; out += "\n"; }
    else if (c === "/" && n === "*") { i += 2; while (i < sql.length && !(sql[i] === "*" && sql[i + 1] === "/")) i++; i++; out += " "; }
    else out += c;
  }
  return out;
}

/** Split on commas that sit at paren depth 0, respecting quotes. */
function splitTopLevel(body: string): string[] {
  const parts: string[] = []; let depth = 0, cur = "", quote = "";
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quote) { cur += c; if (c === quote && body[i - 1] !== "\\") quote = ""; continue; }
    if (c === "'" || c === '"' || c === "`") { quote = c; cur += c; continue; }
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) { parts.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Body inside the parens starting at `open`, plus index past ")". */
function parenBody(sql: string, open: number): { body: string; end: number } {
  let depth = 0, quote = "";
  for (let i = open; i < sql.length; i++) {
    const c = sql[i];
    if (quote) { if (c === quote && sql[i - 1] !== "\\") quote = ""; continue; }
    if (c === "'" || c === '"' || c === "`") { quote = c; continue; }
    if (c === "(") depth++;
    if (c === ")" && --depth === 0) return { body: sql.slice(open + 1, i), end: i + 1 };
  }
  return { body: sql.slice(open + 1), end: sql.length };
}

const MULTI_TYPES = [
  "DOUBLE PRECISION", "TIMESTAMP WITH TIME ZONE", "TIMESTAMP WITHOUT TIME ZONE",
  "TIME WITH TIME ZONE", "TIME WITHOUT TIME ZONE", "CHARACTER VARYING", "BIT VARYING",
];

function parseColumnDef(def: string): SchemaColumn | null {
  const m = new RegExp(`^${IDENT}\\s+([\\s\\S]+)$`).exec(def);
  if (!m) return null;
  const name = identName(m, 1);
  let rest = m[5].trim();
  const upper = rest.toUpperCase();
  let type = "";
  for (const mt of MULTI_TYPES) if (upper.startsWith(mt)) { type = mt; rest = rest.slice(mt.length).trim(); break; }
  if (!type) {
    const tm = /^([A-Za-z]+(?:\s*\([^)]*\))?)/.exec(rest);
    if (!tm) return null;
    type = tm[1].replace(/\s+/g, "").toUpperCase();
    rest = rest.slice(tm[1].length).trim();
  } else {
    const pm = /^(\([^)]*\))/.exec(rest);
    if (pm) { type += pm[1].replace(/\s+/g, ""); rest = rest.slice(pm[1].length).trim(); }
  }
  if (/^UNSIGNED\b/i.test(rest)) { type += " UNSIGNED"; rest = rest.replace(/^UNSIGNED\b/i, "").trim(); }
  if (rest.startsWith("[]")) { type += "[]"; rest = rest.slice(2).trim(); }
  const tail = rest.toUpperCase();
  const primaryKey = /\bPRIMARY\s+KEY\b/.test(tail);
  const serial = /^(BIGSERIAL|SMALLSERIAL|SERIAL)$/.test(type);
  const nullable = !primaryKey && !serial && !/\bNOT\s+NULL\b/.test(tail);
  const col: SchemaColumn = { name, type, nullable, primaryKey };
  const ref = new RegExp(String.raw`\bREFERENCES\s+(?:${IDENT}\.)?${IDENT}\s*(?:\(\s*${IDENT}\s*\))?`, "i").exec(rest);
  if (ref) {
    // groups: 1-4 optional schema, 5-8 table, 9-12 column
    const table = identName(ref, 5);
    const column = identName(ref, 9);
    if (table) col.references = column ? { table, column } : { table };
  }
  return col;
}

function parseFkActions(text: string): { onDelete?: string; onUpdate?: string } {
  const out: { onDelete?: string; onUpdate?: string } = {};
  const del = /\bON\s+DELETE\s+(CASCADE|RESTRICT|SET\s+NULL|SET\s+DEFAULT|NO\s+ACTION)/i.exec(text);
  const upd = /\bON\s+UPDATE\s+(CASCADE|RESTRICT|SET\s+NULL|SET\s+DEFAULT|NO\s+ACTION)/i.exec(text);
  if (del) out.onDelete = del[1].toUpperCase().replace(/\s+/g, " ");
  if (upd) out.onUpdate = upd[1].toUpperCase().replace(/\s+/g, " ");
  return out;
}

/**
 * Parse CREATE TABLE statements (MySQL/Postgres-ish) into a schema.
 * Handles quoted identifiers, schema-qualified names, inline and
 * table-level PRIMARY KEY / FOREIGN KEY, inline REFERENCES, NOT NULL,
 * sized types (VARCHAR(255), DECIMAL(10,2), ENUM(...)), UNSIGNED and
 * Postgres array types. Non-CREATE-TABLE statements are ignored, as
 * are UNIQUE/KEY/INDEX/CHECK entries. A repeated table replaces the
 * earlier definition (last CREATE wins, like a re-run migration file).
 */
export function parseSchema(sql: string): Schema {
  const clean = stripSqlComments(sql ?? "");
  const tables: SchemaTable[] = [];
  const re = new RegExp(String.raw`\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:${IDENT}\.)?${IDENT}`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    const name = identName(m, 5);
    if (!name) continue;
    const rest = clean.slice(re.lastIndex);
    const open = rest.indexOf("(");
    const semi = rest.indexOf(";");
    const table: SchemaTable = { name, columns: [], foreignKeys: [] };
    if (open !== -1 && (semi === -1 || open < semi)) {
      const { body, end } = parenBody(rest, open);
      re.lastIndex += end;
      const pkCols: string[] = [];
      for (const entry of splitTopLevel(body)) {
        const bare = entry.replace(/^CONSTRAINT\s+(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|\w+)\s+/i, "");
        const pk = /^PRIMARY\s+KEY\s*\(([^)]*)\)/i.exec(bare);
        if (pk) { pkCols.push(...splitTopLevel(pk[1]).map((c) => c.replace(/["`[\]]/g, "").trim().split(/\s+/)[0])); continue; }
        const fk = new RegExp(String.raw`^FOREIGN\s+KEY\s*\(\s*${IDENT}\s*\)\s*REFERENCES\s+(?:${IDENT}\.)?${IDENT}\s*(?:\(\s*${IDENT}\s*\))?([\s\S]*)$`, "i").exec(bare);
        if (fk) {
          const column = identName(fk, 1), refTable = identName(fk, 9), refCol = identName(fk, 13);
          table.foreignKeys.push({ column, referencesTable: refTable, ...(refCol ? { referencesColumn: refCol } : {}), ...parseFkActions(fk[17] ?? "") });
          continue;
        }
        if (/^(UNIQUE|KEY|INDEX|CHECK|EXCLUDE|LIKE)\b/i.test(bare)) continue;
        const col = parseColumnDef(bare);
        if (col) table.columns.push(col);
      }
      for (const c of table.columns) {
        if (pkCols.some((p) => p.toLowerCase() === c.name.toLowerCase())) { c.primaryKey = true; c.nullable = false; }
        const fk = table.foreignKeys.find((f) => f.column.toLowerCase() === c.name.toLowerCase());
        if (fk && !c.references) c.references = { table: fk.referencesTable, ...(fk.referencesColumn ? { column: fk.referencesColumn } : {}) };
        if (c.references && !table.foreignKeys.some((f) => f.column.toLowerCase() === c.name.toLowerCase())) {
          table.foreignKeys.push({ column: c.name, referencesTable: c.references.table, ...(c.references.column ? { referencesColumn: c.references.column } : {}) });
        }
      }
    }
    const at = tables.findIndex((t) => t.name.toLowerCase() === name.toLowerCase());
    if (at >= 0) tables[at] = table; else tables.push(table);
  }
  return { tables };
}

function mergeTableInto(into: SchemaTable[], table: SchemaTable): void {
  const existing = into.find((t) => t.name.toLowerCase() === table.name.toLowerCase());
  if (!existing) { into.push(structuredClone(table)); return; }
  for (const col of table.columns) {
    const at = existing.columns.findIndex((c) => c.name.toLowerCase() === col.name.toLowerCase());
    if (at >= 0) existing.columns[at] = structuredClone(col); else existing.columns.push(structuredClone(col));
  }
  for (const fk of table.foreignKeys) {
    if (!existing.foreignKeys.some((f) => f.column.toLowerCase() === fk.column.toLowerCase() && f.referencesTable.toLowerCase() === fk.referencesTable.toLowerCase())) {
      existing.foreignKeys.push(structuredClone(fk));
    }
  }
}

/**
 * Kelik DATA blocks (spec §13.5): `DATA "orders" GITHUB "owner/repo"`
 * with `FIELD "name" TEXT REQUIRED` lines and
 * `FIELD "customer_id" RELATION "customers"` foreign keys, closed by
 * `END DATA`. Every Kelik table has an implicit string `id` primary
 * key, so one is included. RECORD-only tables get TEXT columns
 * inferred from their record keys.
 */
function schemaFromKelik(source: string): SchemaTable[] {
  const tables: SchemaTable[] = [];
  const lines = source.split("\n");
  let current: SchemaTable | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    const data = /^DATA\s+"([^"]+)"/.exec(line);
    if (data) {
      current = { name: data[1], columns: [{ name: "id", type: "TEXT", nullable: false, primaryKey: true }], foreignKeys: [] };
      tables.push(current);
      continue;
    }
    if (/^END\s+DATA\b/.test(line)) { current = null; continue; }
    if (!current) continue;
    const field = /^FIELD\s+"([^"]+)"\s+([A-Za-z]+)(?:\s+"([^"]*)")?([\s\S]*)$/.exec(line);
    if (field) {
      const [, fname, ftype, arg, tail] = field;
      const type = ftype.toUpperCase();
      const col: SchemaColumn = { name: fname, type, nullable: !/\bREQUIRED\b/.test(tail ?? ""), primaryKey: false };
      if (type === "RELATION" && arg) {
        col.references = { table: arg, column: "id" };
        current.foreignKeys.push({ column: fname, referencesTable: arg, referencesColumn: "id" });
      }
      if (!current.columns.some((c) => c.name.toLowerCase() === fname.toLowerCase())) current.columns.push(col);
      continue;
    }
    const recordKey = /^"([^"]+)"\s+/.exec(line);
    if (recordKey && !current.columns.some((c) => c.name.toLowerCase() === recordKey[1].toLowerCase())) {
      current.columns.push({ name: recordKey[1], type: "TEXT", nullable: true, primaryKey: false });
    }
  }
  return tables;
}

/**
 * Merged schema for a whole project: every `.sql` file (CREATE TABLE)
 * plus Kelik DATA blocks in `.kelik` files. Files are read in sorted
 * path order for determinism; same-named tables merge column-wise,
 * later definitions winning per column.
 */
export function schemaFromProject(files: AgentFiles): Schema {
  const tables: SchemaTable[] = [];
  for (const path of Object.keys(files ?? {}).sort()) {
    const text = files[path] ?? "";
    if (/\.sql$/i.test(path)) for (const t of parseSchema(text).tables) mergeTableInto(tables, t);
    else if (/\.kelik$/i.test(path)) for (const t of schemaFromKelik(text)) mergeTableInto(tables, t);
  }
  return { tables };
}

export interface MigrationPlan {
  statements: string[];
  rollback: string[];
  warnings: string[];
  /** True when the forward plan drops a table or column. */
  destructive: boolean;
}

function quoteIdent(name: string): string {
  return /^[A-Za-z_][\w$]*$/.test(name) ? name : `"${name.replace(/"/g, '""')}"`;
}
function columnSql(col: SchemaColumn): string {
  return `${quoteIdent(col.name)} ${col.type}${col.nullable ? "" : " NOT NULL"}`;
}
function createTableSql(table: SchemaTable): string {
  const parts = table.columns.map(columnSql);
  const pk = table.columns.filter((c) => c.primaryKey).map((c) => quoteIdent(c.name));
  if (pk.length) parts.push(`PRIMARY KEY (${pk.join(", ")})`);
  for (const fk of table.foreignKeys) {
    parts.push(`FOREIGN KEY (${quoteIdent(fk.column)}) REFERENCES ${quoteIdent(fk.referencesTable)}${fk.referencesColumn ? ` (${quoteIdent(fk.referencesColumn)})` : ""}${fk.onDelete ? ` ON DELETE ${fk.onDelete}` : ""}${fk.onUpdate ? ` ON UPDATE ${fk.onUpdate}` : ""}`);
  }
  return `CREATE TABLE ${quoteIdent(table.name)} (${parts.join(", ")});`;
}

function typeFamily(type: string): string {
  const base = type.replace(/\(.*\)/, "").trim();
  if (/^(INT|INTEGER|BIGINT|SMALLINT|TINYINT|MEDIUMINT|SERIAL|BIGSERIAL|SMALLSERIAL)/.test(base)) return "int";
  if (/^(DECIMAL|NUMERIC|FLOAT|DOUBLE|REAL|MONEY)/.test(base)) return "number";
  if (/^(VARCHAR|CHAR|TEXT|CHARACTER|STRING)/.test(base)) return "string";
  if (/^(BOOL|BOOLEAN)/.test(base)) return "bool";
  if (/^(DATE|TIME|TIMESTAMP|DATETIME)/.test(base)) return "time";
  return base.toLowerCase();
}
function typeSize(type: string): number | null {
  const m = /\((\d+)/.exec(type);
  return m ? Number(m[1]) : null;
}

/**
 * Plan a migration between two SQL schemas. Order is data-preserving:
 * create new tables, add columns, alter columns, and only then drop
 * columns/tables (each drop is flagged destructive with a warning).
 * Rollback reverses every step where possible; rolling back a drop
 * restores structure only — the warning says the data is gone.
 * Primary-key changes are reported as warnings, never auto-planned.
 */
export function planMigration(fromSql: string, toSql: string): MigrationPlan {
  const from = parseSchema(fromSql ?? "").tables;
  const to = parseSchema(toSql ?? "").tables;
  const statements: string[] = [], rollback: string[] = [], warnings: string[] = [];
  let destructive = false;
  const byName = (ts: SchemaTable[]) => new Map(ts.map((t) => [t.name.toLowerCase(), t]));
  const fromMap = byName(from), toMap = byName(to);
  // Rollback steps are collected in forward order, then reversed.
  const undo: string[] = [];

  for (const table of to) {
    if (!fromMap.has(table.name.toLowerCase())) {
      statements.push(createTableSql(table));
      undo.push(`DROP TABLE IF EXISTS ${quoteIdent(table.name)};`);
      warnings.push(`Rollback of new table "${table.name}" drops it, including any rows written after the migration.`);
    }
  }
  for (const table of to) {
    const before = fromMap.get(table.name.toLowerCase());
    if (!before) continue;
    const beforeCols = new Map(before.columns.map((c) => [c.name.toLowerCase(), c]));
    for (const col of table.columns) {
      const old = beforeCols.get(col.name.toLowerCase());
      if (!old) {
        statements.push(`ALTER TABLE ${quoteIdent(table.name)} ADD COLUMN ${columnSql(col)};`);
        undo.push(`ALTER TABLE ${quoteIdent(table.name)} DROP COLUMN ${quoteIdent(col.name)};`);
        if (!col.nullable) warnings.push(`New column "${table.name}.${col.name}" is NOT NULL with no default: existing rows will fail unless the database fills a value. Add a DEFAULT or backfill first.`);
        continue;
      }
      if (old.type !== col.type) {
        statements.push(`ALTER TABLE ${quoteIdent(table.name)} ALTER COLUMN ${quoteIdent(col.name)} TYPE ${col.type};`);
        undo.push(`ALTER TABLE ${quoteIdent(table.name)} ALTER COLUMN ${quoteIdent(col.name)} TYPE ${old.type};`);
        const narrowing = typeFamily(old.type) !== typeFamily(col.type) ||
          (typeSize(old.type) !== null && typeSize(col.type) !== null && (typeSize(col.type) as number) < (typeSize(old.type) as number));
        warnings.push(narrowing
          ? `Type change "${table.name}.${col.name}" ${old.type} -> ${col.type} may lose or reject existing data. Back up and check values first.`
          : `Type change "${table.name}.${col.name}" ${old.type} -> ${col.type}: verify the ALTER COLUMN syntax matches your database dialect (MySQL uses MODIFY).`);
      }
      if (old.nullable !== col.nullable) {
        statements.push(`ALTER TABLE ${quoteIdent(table.name)} ALTER COLUMN ${quoteIdent(col.name)} ${col.nullable ? "DROP NOT NULL" : "SET NOT NULL"};`);
        undo.push(`ALTER TABLE ${quoteIdent(table.name)} ALTER COLUMN ${quoteIdent(col.name)} ${old.nullable ? "DROP NOT NULL" : "SET NOT NULL"};`);
        if (!col.nullable) warnings.push(`Column "${table.name}.${col.name}" becomes NOT NULL: rows holding NULL will fail. Backfill them first.`);
      }
      if (old.primaryKey !== col.primaryKey) {
        warnings.push(`Primary key change on "${table.name}.${col.name}" is not auto-planned; write that step by hand with a backup.`);
      }
    }
  }
  for (const table of from) {
    const after = toMap.get(table.name.toLowerCase());
    if (!after) continue;
    const afterCols = new Set(after.columns.map((c) => c.name.toLowerCase()));
    for (const col of table.columns) {
      if (!afterCols.has(col.name.toLowerCase())) {
        destructive = true;
        statements.push(`ALTER TABLE ${quoteIdent(table.name)} DROP COLUMN ${quoteIdent(col.name)};`);
        undo.push(`ALTER TABLE ${quoteIdent(table.name)} ADD COLUMN ${columnSql(col)};`);
        warnings.push(`DESTRUCTIVE: dropping column "${table.name}.${col.name}" deletes its data permanently. Rollback restores the column structure only, not the values. Export the column first.`);
      }
    }
  }
  for (const table of from) {
    if (!toMap.has(table.name.toLowerCase())) {
      destructive = true;
      statements.push(`DROP TABLE ${quoteIdent(table.name)};`);
      undo.push(createTableSql(table));
      warnings.push(`DESTRUCTIVE: dropping table "${table.name}" deletes all its rows permanently. Rollback restores the table structure only, not the data. Export the table first.`);
    }
  }
  rollback.push(...undo.reverse());
  return { statements, rollback, warnings, destructive };
}

const SQL_KEYWORDS = new Set((
  "SELECT FROM WHERE AND OR NOT NULL IS IN LIKE ILIKE BETWEEN EXISTS CASE WHEN THEN ELSE END AS ON JOIN LEFT RIGHT INNER OUTER FULL CROSS " +
  "GROUP BY ORDER HAVING LIMIT OFFSET UNION ALL DISTINCT INSERT INTO VALUES UPDATE SET DELETE RETURNING ASC DESC TRUE FALSE CURRENT_TIMESTAMP " +
  "NOW COUNT SUM AVG MIN MAX COALESCE CAST INTERVAL DAY DAYS MONTH YEAR HOUR MINUTE SECOND CREATE TABLE PRIMARY KEY FOREIGN REFERENCES " +
  "ALTER ADD COLUMN DROP TYPE CONSTRAINT UNIQUE CHECK DEFAULT IF EXISTS WITH RECURSIVE OVER PARTITION ROW_NUMBER RANK DENSE_RANK " +
  "CONFLICT DO NOTHING EXCLUDED USING WINDOW FILTER WITHIN ROLLUP CUBE"
).split(/\s+/));

/**
 * Validate one SQL statement against a schema. Findings use KDB codes:
 * KDB000 empty, KDB001 unknown table, KDB002 unknown column,
 * KDB003 SELECT * (warning), KDB004 DELETE/UPDATE without WHERE
 * (error), KDB005 string-concatenation injection risk (error),
 * KDB006 destructive statement (warning). Column checking is
 * heuristic (identifiers outside keywords/functions/aliases must
 * exist on a referenced table) and only runs when at least one
 * referenced table is known.
 */
export function validateQuery(sql: string, schema: Schema | SchemaTable[]): Finding[] {
  const findings: Finding[] = [];
  const tables = Array.isArray(schema) ? schema : (schema?.tables ?? []);
  const byLower = new Map(tables.map((t) => [t.name.toLowerCase(), t]));
  const raw = sql ?? "";
  if (!raw.trim()) return [{ severity: "error", code: "KDB000", message: "Empty SQL statement.", fix: "Write a statement or remove the call." }];

  // Injection: values glued into SQL text instead of bound parameters.
  if (/\$\{/.test(raw) || /'\s*(\|\||\+)/.test(raw) || /(\|\||\+)\s*'/.test(raw) || /"\s*\+/.test(raw) || /\+\s*"/.test(raw)) {
    findings.push({ severity: "error", code: "KDB005", message: "SQL built by string concatenation/interpolation: injection risk. Use bound parameters (?, $1) and pass values separately.", fix: "Replace concatenation with parameter placeholders." });
  }
  // Structure checks run with string literals blanked out.
  const clean = stripSqlComments(raw).replace(/'(?:[^'\\]|\\.|'')*'/g, "''");
  const upper = clean.toUpperCase();

  if (/\bSELECT\s+(?:DISTINCT\s+)?(?:\w+\.)?\*/.test(upper) || /,\s*(?:\w+\.)?\*/.test(upper)) {
    findings.push({ severity: "warning", code: "KDB003", message: "SELECT * reads every column: name the columns you need so schema changes cannot break this query silently.", fix: "List columns explicitly." });
  }
  if (/^\s*(DROP\s+(TABLE|DATABASE)|TRUNCATE)\b/.test(upper)) {
    findings.push({ severity: "warning", code: "KDB006", message: "Destructive statement (DROP/TRUNCATE): confirm a backup exists and this is intentional." });
  }
  const verb = /^\s*(DELETE|UPDATE)\b/.exec(upper);
  if (verb && !/\bWHERE\b/.test(upper)) {
    findings.push({ severity: "error", code: "KDB004", message: `${verb[1]} without WHERE affects every row in the table.`, fix: "Add a WHERE clause, or state explicitly that all rows are intended." });
  }

  // CTE names are not real tables.
  const ctes = new Set<string>();
  for (const m of clean.matchAll(/\bWITH\s+(?:RECURSIVE\s+)?"?(\w+)"?\s+AS\s*\(/gi)) ctes.add(m[1].toLowerCase());
  for (const m of clean.matchAll(/,\s*"?(\w+)"?\s+AS\s*\(/gi)) ctes.add(m[1].toLowerCase());

  // Referenced tables + aliases.
  const aliasToTable = new Map<string, SchemaTable>();
  const referenced: SchemaTable[] = [];
  const tableRe = new RegExp(String.raw`\b(?:FROM|JOIN|INTO|UPDATE)\s+(?:${IDENT}\.)?${IDENT}(?:\s+(?:AS\s+)?([A-Za-z_]\w*))?`, "gi");
  const seenTables = new Set<string>();
  for (const m of clean.matchAll(tableRe)) {
    const name = identName(m, 5);
    if (!name || SQL_KEYWORDS.has(name.toUpperCase())) continue;
    const alias = m[9] && !SQL_KEYWORDS.has(m[9].toUpperCase()) ? m[9] : null;
    const table = byLower.get(name.toLowerCase());
    if (!table) {
      if (!ctes.has(name.toLowerCase()) && !seenTables.has(name.toLowerCase())) {
        findings.push({ severity: "error", code: "KDB001", message: `Unknown table "${name}": not in the schema (${tables.map((t) => t.name).join(", ") || "empty schema"}).`, fix: "Check the spelling or add the table to the schema." });
      }
    } else {
      if (!referenced.includes(table)) referenced.push(table);
      aliasToTable.set(name.toLowerCase(), table);
      if (alias) aliasToTable.set(alias.toLowerCase(), table);
    }
    seenTables.add(name.toLowerCase());
  }

  if (referenced.length) {
    const knownCols = new Set(referenced.flatMap((t) => t.columns.map((c) => c.name.toLowerCase())));
    const aliases = new Set<string>();
    for (const m of clean.matchAll(/\bAS\s+"?(\w+)"?/gi)) aliases.add(m[1].toLowerCase());
    const reported = new Set<string>();
    const reportCol = (col: string, where: string) => {
      const key = `${where}.${col.toLowerCase()}`;
      if (reported.has(key)) return;
      reported.add(key);
      findings.push({ severity: "error", code: "KDB002", message: `Unknown column "${col}"${where ? ` on "${where}"` : ""}: not in the schema.`, fix: "Check the spelling against the table definition." });
    };
    // Qualified alias.column references.
    for (const m of clean.matchAll(/\b([A-Za-z_]\w*)\.([A-Za-z_]\w*|\*)/g)) {
      const table = aliasToTable.get(m[1].toLowerCase());
      if (table && m[2] !== "*" && !table.columns.some((c) => c.name.toLowerCase() === m[2].toLowerCase())) reportCol(m[2], table.name);
    }
    // Unqualified identifiers (skip qualified parts, functions, keywords).
    const scrubbed = clean.replace(/\b[A-Za-z_]\w*\.[A-Za-z_]\w*/g, " ").replace(/"[^"]*"/g, " ");
    for (const m of scrubbed.matchAll(/\b([A-Za-z_]\w*)\b(\s*\()?/g)) {
      const word = m[1], lower = word.toLowerCase();
      if (m[2]) continue; // function call
      if (SQL_KEYWORDS.has(word.toUpperCase()) || aliases.has(lower) || aliasToTable.has(lower) || ctes.has(lower)) continue;
      if (!knownCols.has(lower)) reportCol(word, "");
    }
  }
  return findings;
}

/* ------------------------------------------------------------------ */
/* 2. Structured generation contracts                                  */
/* ------------------------------------------------------------------ */

export interface ContractSpec {
  page: string;
  components?: string[];
  required?: string[];
  forbidden?: string[];
}
export interface Contract {
  page: string;
  components: string[];
  required: string[];
  forbidden: string[];
}
export interface ContractCheck {
  ok: boolean;
  findings: Finding[];
}

/** Friendly component names and the Kelik constructs that satisfy them. */
const COMPONENT_ALIASES: Record<string, string[]> = {
  HERO: ["SECTION"], CTA: ["SECTION", "BUTTON"], BANNER: ["SECTION"],
  PRICING: ["SECTION"], TESTIMONIALS: ["SECTION"], TESTIMONIAL: ["SECTION"],
  FEATURES: ["SECTION"], SERVICES: ["SECTION"], ABOUT: ["SECTION"],
  GALLERY: ["CAROUSEL", "SECTION"], CONTACT: ["FORM", "SECTION"],
  BOOKING: ["FORM", "SECTION"], MENU: ["NAV"], NAVIGATION: ["NAV"],
  CONTENT: ["MAIN", "SECTION"], BODY: ["BODY"], HEAD: ["HEAD"],
};
/** Constructs scaffoldPage can emit directly and safely. */
const SCAFFOLD_BLOCKS = new Set([
  "HEADER", "NAV", "SECTION", "FOOTER", "FORM", "BUTTON", "LINK", "IMAGE",
  "H1", "H2", "H3", "P", "DIV", "MAIN", "COLUMNS", "CAROUSEL", "LIST", "TABLE",
]);

function normalizeTerm(term: string): string {
  const t = String(term ?? "").trim().replace(/\s+/g, " ");
  return /^[A-Za-z][A-Za-z0-9_-]*$/.test(t) ? t.toUpperCase().replace(/-/g, "_") : t;
}
function normalizeList(list?: string[]): string[] {
  const out: string[] = [];
  for (const item of list ?? []) {
    const t = normalizeTerm(item);
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out;
}

/**
 * Normalise a generation contract: page name trimmed, component /
 * required / forbidden lists trimmed, single-word constructs
 * uppercased (hero -> HERO, booking-form -> BOOKING_FORM), blanks and
 * duplicates dropped, order preserved. The input spec is not mutated.
 */
export function defineContract(spec: ContractSpec): Contract {
  return {
    page: String(spec?.page ?? "").trim(),
    components: normalizeList(spec?.components),
    required: normalizeList(spec?.required),
    forbidden: normalizeList(spec?.forbidden),
  };
}

function humanize(term: string): string {
  return term.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Source with // comments removed (string literals preserved). */
function stripKelikComments(source: string): string {
  return source.split("\n").map((line) => {
    let inStr = false;
    for (let i = 0; i < line.length - 1; i++) {
      if (line[i] === '"') inStr = !inStr;
      if (!inStr && line[i] === "/" && line[i + 1] === "/") return line.slice(0, i);
    }
    return line;
  }).join("\n");
}

/**
 * Is a contract term present? A construct counts when its keyword (or
 * a known alias construct, e.g. HERO -> SECTION) appears as a code
 * token outside strings, when a heading names it ("Pricing" H2), or
 * when a multi-word phrase appears in the source text.
 */
function termPresent(source: string, term: string): boolean {
  const code = stripKelikComments(source);
  const codeNoStrings = code.replace(/"[^"\n]*"/g, '""');
  const candidates = [term, ...(COMPONENT_ALIASES[term] ?? [])];
  for (const c of candidates) {
    if (/^[A-Z][A-Z0-9_]*$/.test(c) && new RegExp(`(^|[^A-Za-z0-9_])${c}([^A-Za-z0-9_]|$)`, "m").test(codeNoStrings)) return true;
  }
  const label = humanize(term).toLowerCase();
  for (const m of code.matchAll(/^\s*H[1-6]\s+"([^"]*)"/gm)) {
    if (m[1].toLowerCase().includes(label)) return true;
  }
  if (term.includes(" ")) return code.toLowerCase().includes(term.toLowerCase());
  return false;
}

const BLOCK_OPENERS = new Set([
  "PAGE", "HEAD", "BODY", "STYLE", "HEADER", "FOOTER", "SECTION", "DIV", "MAIN",
  "NAV", "FORM", "BUTTON", "LINK", "IMAGE", "INPUT", "COLUMNS", "CAROUSEL", "SLIDE",
  "LIST", "TABLE", "ROW", "DATA", "ACCOUNT", "COMPONENT", "ACTION", "SHOP", "PRODUCT",
  "LAYOUT", "BUSINESS", "SIDEBAR", "ACCORDION", "TABS", "MODAL", "DATATABLE", "DATAFORM",
  "RECORD", "FUNCTION", "SCRIPT", "ON", "API", "PAYMENT", "SCHEDULE", "FONT", "STYLES",
  // Bare H1/P are style blocks (STYLE ... H1 SIZE "40px" END); the
  // quoted inline form (H1 "Hello") is skipped by the check below.
  "H1", "H2", "H3", "H4", "H5", "H6", "P",
]);
/** Openers that may carry a quoted argument on the same line. */
const QUOTED_OPENERS = new Set(["PAGE", "FORM", "DATA", "COMPONENT", "ACTION", "SHOP", "PRODUCT", "LAYOUT", "DATATABLE", "DATAFORM", "FUNCTION", "API"]);

/**
 * Check generated Kelik source against a contract. KCON codes:
 * KCON001 no PAGE, KCON002 page name mismatch, KCON003 required
 * missing, KCON004 forbidden present, KCON005 END with nothing open,
 * KCON006 unclosed block, KCON007 END name mismatch, KCON008
 * component missing, KCON009 required-and-forbidden contradiction.
 * `ok` is true when no error-severity finding exists.
 */
export function checkContract(source: string, contract: Contract): ContractCheck {
  const c = defineContract(contract);
  const findings: Finding[] = [];
  const src = source ?? "";
  const code = stripKelikComments(src);

  const pageMatch = /^\s*PAGE\s+"([^"]*)"/m.exec(code) ?? /^\s*PAGE\s*$/m.exec(code);
  if (!pageMatch) {
    findings.push({ severity: "error", code: "KCON001", message: `No PAGE block found; the contract expects page "${c.page}".`, fix: `Start the file with PAGE "${c.page}".` });
  } else if (c.page && (pageMatch[1] ?? "") !== c.page) {
    findings.push({ severity: "error", code: "KCON002", message: `Page name "${pageMatch[1] ?? ""}" does not match the contract page "${c.page}".`, fix: `Rename the page to "${c.page}".` });
  }

  for (const term of c.required) {
    if (c.forbidden.some((f) => f.toLowerCase() === term.toLowerCase())) {
      findings.push({ severity: "error", code: "KCON009", message: `"${term}" is both required and forbidden; the contract contradicts itself.` });
    } else if (!termPresent(src, term)) {
      findings.push({ severity: "error", code: "KCON003", message: `Required construct "${term}" is missing.`, fix: `Add a ${term} block (or a section headed "${humanize(term)}").` });
    }
  }
  for (const term of c.components) {
    if (!termPresent(src, term)) {
      findings.push({ severity: "error", code: "KCON008", message: `Component "${term}" is missing.`, fix: `Add the ${term} component (scaffoldPage emits a valid skeleton).` });
    }
  }
  for (const term of c.forbidden) {
    if (c.required.some((r) => r.toLowerCase() === term.toLowerCase())) continue; // already KCON009
    if (termPresent(src, term)) {
      findings.push({ severity: "error", code: "KCON004", message: `Forbidden construct "${term}" is present.`, fix: `Remove the ${term} block.` });
    }
  }

  // Balanced END blocks, with a stack so mismatches are named.
  const stack: { name: string; line: number }[] = [];
  code.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    const end = /^END(?:\s+([A-Za-z]+))?\s*$/.exec(line);
    if (end) {
      const open = stack.pop();
      if (!open) {
        findings.push({ severity: "error", code: "KCON005", message: `END${end[1] ? " " + end[1].toUpperCase() : ""} on line ${i + 1} closes nothing: no block is open.`, line: i + 1 });
      } else if (end[1] && end[1].toUpperCase() !== open.name) {
        findings.push({ severity: "error", code: "KCON007", message: `END ${end[1].toUpperCase()} on line ${i + 1} closes ${open.name} (opened on line ${open.line}).`, line: i + 1, fix: `Change it to END ${open.name}, or close ${open.name} first.` });
      }
      return;
    }
    const first = /^([A-Za-z][A-Za-z0-9]*)\b([\s\S]*)$/.exec(line);
    if (!first) return;
    const kw = first[1].toUpperCase();
    if (!BLOCK_OPENERS.has(kw)) return;
    // ACTION "name" is a page-level block, but ACTION "SUBMIT_FORM"
    // inside a BUTTON/FORM is a prop, not a block.
    if (kw === "ACTION" && stack[stack.length - 1]?.name !== "PAGE") return;
    if (first[2].trim().startsWith('"') && !QUOTED_OPENERS.has(kw)) return; // inline form, e.g. BUTTON "Go"
    stack.push({ name: kw, line: i + 1 });
  });
  for (const open of stack) {
    findings.push({ severity: "error", code: "KCON006", message: `${open.name} opened on line ${open.line} is never closed.`, line: open.line, fix: `Add END ${open.name} (or END) to close it.` });
  }

  return { ok: !findings.some((f) => f.severity === "error"), findings };
}

function scaffoldComponent(term: string, page: string): string[] {
  const label = humanize(term);
  switch (term) {
    case "HEADER": return ["    HEADER", `        TEXT "${page}"`, "    END"];
    case "NAV": return ["    NAV", "        LINK", '            TEXT "Home"', '            URL "/"', "        END", "    END"];
    case "FOOTER": return ["    FOOTER", `        P "${page}"`, "    END"];
    case "FORM": case "CONTACT": case "BOOKING":
      return [`    FORM "${term === "FORM" ? page : label} Form"`, "        INPUT", '            TYPE "TEXT"', '            NAME "Name"', "            REQUIRED TRUE", "        END",
        "        BUTTON", '            TEXT "Submit"', '            ACTION "SUBMIT_FORM"', "        END", "    END"];
    case "BUTTON": return ["    BUTTON", `        TEXT "${label}"`, "    END"];
    case "LINK": return ["    LINK", `        TEXT "${label}"`, '        URL "/"', "    END"];
    case "IMAGE": return ["    IMAGE", '        SOURCE "image.jpg"', `        ALT "${label}"`, "    END"];
    case "H1": return [`    H1 "${label}"`];
    case "H2": return [`    H2 "${label}"`];
    case "H3": return [`    H3 "${label}"`];
    case "P": return [`    P "${label}"`];
    case "COLUMNS": return ["    COLUMNS", "        DIV", `            H3 "${label}"`, '            P "TODO"', "        END",
      "        DIV", '            H3 "More"', '            P "TODO"', "        END", "    END"];
    case "CAROUSEL": case "GALLERY":
      return ["    CAROUSEL", "        SLIDE", '            SOURCE "image.jpg"', `            ALT "${label}"`, "        END", "    END"];
    case "LIST": return ["    LIST", `        ITEM "${label}"`, "    END"];
    case "TABLE": return ["    TABLE", "        ROW", `            CELL "${label}"`, "        END", "    END"];
    case "MAIN": return ["    MAIN", `        H2 "${label}"`, '        P "TODO"', "    END"];
    case "DIV": return ["    DIV", `        H2 "${label}"`, '        P "TODO"', "    END"];
    default: // SECTION and every named component (HERO, PRICING, ...)
      return ["    SECTION", `        H2 "${label}"`, '        P "TODO"', "    END"];
  }
}

/**
 * Deterministic, compilable Kelik skeleton for a contract: PAGE/HEAD/
 * BODY with an H1, then each component (and each required construct
 * not already covered) as a valid block. Named components such as
 * HERO or PRICING become labelled SECTIONs, which checkContract
 * accepts. Anything also listed as forbidden is omitted. The result
 * passes checkContract and compiles with compile().
 */
export function scaffoldPage(contract: Contract): string {
  const c = defineContract(contract);
  const page = c.page || "Page";
  const forbidden = new Set(c.forbidden.map((f) => f.toLowerCase()));
  const terms: string[] = [];
  for (const term of [...c.components, ...c.required]) {
    if (forbidden.has(term.toLowerCase())) continue;
    if (term === "PAGE" || term === "HEAD" || term === "BODY") continue; // always emitted
    if (!terms.includes(term)) terms.push(term);
  }
  const body: string[] = forbidden.has("h1") ? [] : [`    H1 "${page}"`];
  // Singleton constructs are emitted once: BOOKING then required FORM
  // is one form, not two (duplicate forms/fields fail compilation).
  const singletons = new Set(["FORM", "HEADER", "FOOTER", "NAV", "MAIN"]);
  const emittedSingletons = new Set<string>();
  for (const term of terms) {
    // If the term's natural construct is itself forbidden (HERO with
    // SECTION forbidden, BOOKING with FORM forbidden), fall back to a
    // labelled section/div, which still satisfies the contract.
    const primary = SCAFFOLD_BLOCKS.has(term) ? term : (COMPONENT_ALIASES[term]?.[0] ?? "SECTION");
    if (singletons.has(primary)) {
      if (emittedSingletons.has(primary)) continue;
      emittedSingletons.add(primary);
    }
    if (forbidden.has(primary.toLowerCase())) {
      const wrapper = forbidden.has("section") ? "DIV" : "SECTION";
      body.push(`    ${wrapper}`, `        H2 "${humanize(term)}"`, '        P "TODO"', "    END");
    } else {
      body.push(...scaffoldComponent(term, page));
    }
  }
  return [
    `PAGE "${page.replace(/"/g, "'")}"`,
    "HEAD",
    `    TITLE "${page.replace(/"/g, "'")}"`,
    "END HEAD",
    "BODY",
    ...body,
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* 3. Multi-agent orchestration                                        */
/* ------------------------------------------------------------------ */

export type AgentRole = "planner" | "developer" | "debugger" | "database" | "security" | "testing";

export interface RoleDefinition {
  role: AgentRole;
  title: string;
  responsibilities: string[];
  allowedTools: string[];
}

export const AGENT_ROLES: Record<AgentRole, RoleDefinition> = {
  planner: {
    role: "planner", title: "Planner",
    responsibilities: ["Break the request into an ordered task graph", "Name acceptance criteria for every step", "Flag risks, unknowns and destructive steps before work starts"],
    allowedTools: ["read_file", "search_code", "plan_task", "schema_from_project"],
  },
  developer: {
    role: "developer", title: "Developer",
    responsibilities: ["Implement pages and features in Kelik source", "Follow the generation contract for each page", "Keep changes scoped to the planned files"],
    allowedTools: ["read_file", "write_file", "search_code", "compile", "scaffold_page", "check_contract", "run_tests"],
  },
  debugger: {
    role: "debugger", title: "Debugger",
    responsibilities: ["Reproduce the failure before changing anything", "Find the root cause, not just the symptom", "Hand the developer a minimal fix with evidence"],
    allowedTools: ["read_file", "search_code", "compile", "run_tests", "validate_query"],
  },
  database: {
    role: "database", title: "Database",
    responsibilities: ["Design and evolve the schema", "Plan migrations with rollback; never drop without a warning", "Validate every query against the schema"],
    allowedTools: ["read_file", "search_code", "parse_schema", "schema_from_project", "plan_migration", "validate_query"],
  },
  security: {
    role: "security", title: "Security",
    responsibilities: ["Review auth, payments and data handling", "Check for injection, exposed secrets and broken access control", "Block release on error-severity findings"],
    allowedTools: ["read_file", "search_code", "validate_query", "check_contract", "security_scan"],
  },
  testing: {
    role: "testing", title: "Testing",
    responsibilities: ["Verify every acceptance criterion", "Compile and run the test suite", "Report evidence, not impressions"],
    allowedTools: ["read_file", "compile", "run_tests", "check_contract", "validate_query"],
  },
};

export interface PlannedTask {
  id: string;
  role: AgentRole;
  title: string;
  dependsOn: string[];
  inputs: string[];
  acceptance: string[];
}

function relevantFiles(files: AgentFiles | undefined, score: (path: string, text: string) => number): string[] {
  if (!files) return [];
  return Object.keys(files)
    .map((path) => ({ path, s: score(path, files[path] ?? "") }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.path.localeCompare(b.path))
    .slice(0, 10)
    .map((x) => x.path);
}

/**
 * Decompose a request into a deterministic, ordered task graph
 * (ids t1..tn). Keyword-driven: bug/fix -> debugger first;
 * booking/database/schema -> database step; auth/payment/security ->
 * security review; design/layout -> developer design step. Always
 * starts with the planner and ends with a testing/verification step.
 * `files`, when given, fills each task's inputs with the most
 * relevant paths.
 */
export function planTask(task: string, files?: AgentFiles): PlannedTask[] {
  const text = String(task ?? "").trim();
  const lower = ` ${text.toLowerCase()} `;
  const has = (...words: string[]) => words.some((w) => new RegExp(`\\b${w}`).test(lower));
  const isBug = has("bug", "fix", "broken", "error", "crash", "failing", "fails", "not working", "regression");
  const needsDb = has("database", "db", "schema", "migration", "migrate", "table", "sql", "booking", "appointment", "reservation", "order", "orders", "cart", "checkout", "shop", "store", "inventory", "data");
  const needsSecurity = has("auth", "login", "sign up", "signup", "password", "account", "permission", "role", "payment", "pay", "checkout", "stripe", "security", "secure", "privacy", "admin");
  const isDesign = has("design", "redesign", "layout", "style", "theme", "ui", "mobile", "responsive", "homepage", "landing", "hero");
  const snippet = text.length > 80 ? `${text.slice(0, 77)}...` : text || "Untitled task";

  interface Draft { role: AgentRole; title: string; inputs: string[]; acceptance: string[]; after: number[] }
  const drafts: Draft[] = [];
  const add = (d: Draft): number => { drafts.push(d); return drafts.length - 1; };

  const plan = add({
    role: "planner", title: `Plan: ${snippet}`, after: [],
    inputs: relevantFiles(files, () => 1),
    acceptance: ["Task graph covers the whole request with no step left implicit", "Risks and destructive steps are named before work starts"],
  });
  let gate = plan;
  if (isBug) {
    gate = add({
      role: "debugger", title: `Reproduce and diagnose: ${snippet}`, after: [plan],
      inputs: relevantFiles(files, (p) => (/test/i.test(p) ? 2 : 1)),
      acceptance: ["Failure reproduced with a concrete example", "Root cause identified with evidence (file, line, failing check)"],
    });
  }
  let dbStep = -1;
  if (needsDb) {
    dbStep = add({
      role: "database", title: `Schema and data design: ${snippet}`, after: [gate],
      inputs: relevantFiles(files, (p, t) => (/\.sql$/i.test(p) ? 3 : /\bDATA\s+"/.test(t) ? 2 : /\.kelik$/i.test(p) ? 1 : 0)),
      acceptance: ["Schema covers every entity the feature stores", "Migration planned with rollback; any drop is flagged destructive", "Queries validate clean against the schema (no KDB errors)"],
    });
  }
  const devAfter = dbStep >= 0 ? [dbStep] : [gate];
  const dev = add({
    role: "developer",
    title: isBug ? `Fix: ${snippet}` : isDesign ? `Design and build: ${snippet}` : `Implement: ${snippet}`,
    after: devAfter,
    inputs: relevantFiles(files, (p) => (/\.kelik$/i.test(p) ? 2 : /\.(css|html)$/i.test(p) ? 1 : 0)),
    acceptance: [
      "Every page compiles with no error diagnostics",
      "Generated pages pass their contracts (checkContract ok)",
      ...(isDesign ? ["Layout checked at mobile and desktop widths"] : []),
      ...(isBug ? ["The reproduced failure no longer occurs"] : []),
    ],
  });
  let last = dev;
  if (needsSecurity) {
    last = add({
      role: "security", title: `Security review: ${snippet}`, after: [dev],
      inputs: relevantFiles(files, (p, t) => (/(auth|login|password|payment|checkout|account)/i.test(p + " " + t) ? 2 : /\.kelik$/i.test(p) ? 1 : 0)),
      acceptance: ["No injection risks (parameterised queries only)", "Auth and access rules checked for every protected route/data table", "No secrets in source or generated output"],
    });
  }
  add({
    role: "testing", title: `Verify: ${snippet}`, after: [last],
    inputs: relevantFiles(files, (p) => (/test/i.test(p) ? 2 : /\.kelik$/i.test(p) ? 1 : 0)),
    acceptance: ["Full test suite passes", "Every earlier acceptance criterion checked with evidence", "Result reported honestly, including anything unverified"],
  });

  return drafts.map((d, i) => ({
    id: `t${i + 1}`,
    role: d.role,
    title: d.title,
    dependsOn: d.after.map((a) => `t${a + 1}`),
    inputs: d.inputs,
    acceptance: d.acceptance,
  }));
}

export type TaskStatus = "pending" | "ready" | "done" | "failed" | "blocked";
export type RunStatus = "pending" | "running" | "complete" | "failed" | "blocked";

export interface TaskResult {
  summary?: string;
  decisions?: string[];
  filesChanged?: string[];
  evidence?: string[];
  openRisks?: string[];
  [key: string]: unknown;
}
export interface RunTask extends PlannedTask {
  status: TaskStatus;
  result?: TaskResult | string;
  error?: string;
  attempts: number;
}
export interface Run {
  status: RunStatus;
  tasks: RunTask[];
}

/** Start a run from a plan. The plan is deep-cloned, never mutated. */
export function createRun(plan: PlannedTask[]): Run {
  const tasks: RunTask[] = structuredClone(plan ?? []).map((t) => ({ ...t, status: "pending" as TaskStatus, attempts: 0 }));
  const run: Run = { status: "pending", tasks };
  refresh(run);
  return run;
}

function refresh(run: Run): void {
  const done = new Set(run.tasks.filter((t) => t.status === "done").map((t) => t.id));
  for (const t of run.tasks) {
    if (t.status === "pending" && t.dependsOn.every((d) => done.has(d))) t.status = "ready";
  }
  const any = (s: TaskStatus) => run.tasks.some((t) => t.status === s);
  if (run.tasks.length && run.tasks.every((t) => t.status === "done")) run.status = "complete";
  else if (any("failed") && !any("ready")) run.status = "failed";
  else if (any("blocked") && !any("ready")) run.status = "blocked";
  else if (any("done") || any("failed") || any("blocked")) run.status = "running";
  else run.status = "pending";
}

function findTask(run: Run, id: string): RunTask {
  const task = run.tasks.find((t) => t.id === id);
  if (!task) throw new Error(`Unknown task "${id}" in this run.`);
  return task;
}

/** Mark a ready task done, storing its result for handoffs. */
export function completeTask(run: Run, id: string, result?: TaskResult | string): Run {
  const task = findTask(run, id);
  if (task.status !== "ready") throw new Error(`Task "${id}" is ${task.status}, not ready; it cannot be completed.`);
  task.status = "done";
  task.attempts++;
  if (result !== undefined) task.result = structuredClone(result);
  delete task.error;
  refresh(run);
  return run;
}

/** Mark a ready task failed; every transitive dependent is blocked. */
export function failTask(run: Run, id: string, error: string): Run {
  const task = findTask(run, id);
  if (task.status !== "ready") throw new Error(`Task "${id}" is ${task.status}, not ready; it cannot be failed.`);
  task.status = "failed";
  task.attempts++;
  task.error = String(error ?? "Failed without a message.");
  const blocked = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of run.tasks) {
      if (!blocked.has(t.id) && t.status !== "done" && t.status !== "failed" && t.dependsOn.some((d) => blocked.has(d))) {
        t.status = "blocked"; blocked.add(t.id); grew = true;
      }
    }
  }
  refresh(run);
  return run;
}

/**
 * Recovery: reset a failed task (and its blocked dependents) so the
 * run can proceed. Retrying a blocked task resets the failed
 * ancestor(s) blocking it. Done tasks are never reset.
 */
export function retryTask(run: Run, id: string): Run {
  const task = findTask(run, id);
  if (task.status !== "failed" && task.status !== "blocked") {
    throw new Error(`Task "${id}" is ${task.status}; only failed or blocked tasks can be retried.`);
  }
  const reset = new Set<string>();
  if (task.status === "failed") reset.add(id);
  else {
    // Walk ancestors collecting the failures that block this task.
    const queue = [...task.dependsOn];
    while (queue.length) {
      const nextId = queue.shift();
      const cur = run.tasks.find((t) => t.id === nextId);
      if (!cur || reset.has(cur.id)) continue;
      if (cur.status === "failed" || cur.status === "blocked") reset.add(cur.id);
      queue.push(...cur.dependsOn);
    }
    reset.add(id);
  }
  // Also unblock everything downstream of a reset failure.
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of run.tasks) {
      if (!reset.has(t.id) && t.status === "blocked" && t.dependsOn.some((d) => reset.has(d))) { reset.add(t.id); grew = true; }
    }
  }
  for (const t of run.tasks) {
    if (reset.has(t.id) && t.status !== "done") { t.status = "pending"; delete t.error; }
  }
  refresh(run);
  return run;
}

export interface RunSummary {
  status: RunStatus;
  total: number;
  done: number;
  failed: number;
  blocked: number;
  ready: number;
  pending: number;
  /** Ids of tasks that can start now. */
  next: string[];
  complete: boolean;
}

export function runSummary(run: Run): RunSummary {
  const count = (s: TaskStatus) => run.tasks.filter((t) => t.status === s).length;
  return {
    status: run.status,
    total: run.tasks.length,
    done: count("done"), failed: count("failed"), blocked: count("blocked"),
    ready: count("ready"), pending: count("pending"),
    next: run.tasks.filter((t) => t.status === "ready").map((t) => t.id),
    complete: run.tasks.length > 0 && run.tasks.every((t) => t.status === "done"),
  };
}

export interface HandoffPacket {
  from: AgentRole;
  to: AgentRole;
  /** Title of the next task awaiting the receiving role. */
  task: string;
  decisions: string[];
  filesChanged: string[];
  evidence: string[];
  openRisks: string[];
}

function resultField(result: TaskResult | string | undefined, key: "decisions" | "filesChanged" | "evidence" | "openRisks"): string[] {
  if (!result || typeof result === "string") return [];
  const value = result[key] ?? (key === "openRisks" ? result["risks"] : undefined);
  return Array.isArray(value) ? value.map(String) : [];
}

/**
 * Structured context packet from one role to another, built from the
 * run state: decisions/files/evidence recorded via completeTask
 * results (string results count as evidence), plus open risks from
 * failed/blocked tasks and recorded risks.
 */
export function handoff(run: Run, fromRole: AgentRole, toRole: AgentRole): HandoffPacket {
  for (const role of [fromRole, toRole]) {
    if (!AGENT_ROLES[role]) throw new Error(`Unknown agent role "${role}".`);
  }
  const decisions: string[] = [], filesChanged: string[] = [], evidence: string[] = [], openRisks: string[] = [];
  const push = (list: string[], items: string[]) => { for (const i of items) if (i && !list.includes(i)) list.push(i); };
  for (const t of run.tasks) {
    if (t.status === "done") {
      if (typeof t.result === "string") push(evidence, [t.result]);
      else if (t.result) {
        push(decisions, resultField(t.result, "decisions"));
        if (t.result.summary) push(decisions, [String(t.result.summary)]);
        push(filesChanged, resultField(t.result, "filesChanged"));
        push(evidence, resultField(t.result, "evidence"));
        push(openRisks, resultField(t.result, "openRisks"));
      }
    } else if (t.status === "failed") {
      push(openRisks, [`${t.id} (${t.role}) failed: ${t.error ?? t.title}`]);
    } else if (t.status === "blocked") {
      push(openRisks, [`${t.id} (${t.role}) is blocked: ${t.title}`]);
    }
  }
  const nextTask = run.tasks.find((t) => t.role === toRole && (t.status === "ready" || t.status === "pending" || t.status === "blocked"))
    ?? [...run.tasks].reverse().find((t) => t.role === fromRole)
    ?? run.tasks[run.tasks.length - 1];
  return { from: fromRole, to: toRole, task: nextTask?.title ?? "", decisions, filesChanged, evidence, openRisks };
}
