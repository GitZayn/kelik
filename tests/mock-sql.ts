/**
 * In-memory SQL executor for the generated MySQL/PostgreSQL API
 * core tests. It implements just enough SQL semantics for the
 * generated API's query shapes (parameterized SELECT/INSERT/
 * UPDATE/DELETE with equality + LIKE search conditions, COUNT/
 * SUM aggregates, ORDER BY + LIMIT/OFFSET) and records every
 * call so tests can assert values travel as bound parameters,
 * never as SQL text.
 */

import { pbkdf2Sync, randomBytes } from "node:crypto";

export interface MockSqlCall {
  sql: string;
  params: unknown[];
}

export interface MockSql {
  query: (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
  calls: MockSqlCall[];
  tables: Map<string, Map<string, Record<string, unknown>>>;
  users: Record<string, unknown>[];
}

export function hashMockPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 600000, 32, "sha256");
  return `pbkdf2$600000$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function sqlName(name: string): string {
  return name.replace(/-/g, "_");
}

class ParamCursor {
  private index = 0;
  constructor(private params: unknown[]) {}
  next(placeholder: string): unknown {
    if (placeholder === "?") return this.params[this.index++];
    const n = Number(placeholder.slice(1));
    this.index = n;
    return this.params[n - 1];
  }
}

function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (depth === 0 && text.startsWith(separator, i)) {
      parts.push(current.trim());
      current = "";
      i += separator.length - 1;
      continue;
    }
    current += ch;
  }
  if (current.trim() !== "") parts.push(current.trim());
  return parts;
}

export function createMockSql(options?: {
  users?: { id: string; email: string; password: string; role: string }[];
  seed?: Record<string, Record<string, unknown>[]>;
}): MockSql {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  const calls: MockSqlCall[] = [];
  const users = (options?.users ?? []).map((u) => ({
    id: u.id,
    email: u.email,
    password_hash: hashMockPassword(u.password),
    role: u.role,
  }));
  let seq = 0;
  const stamp = (): string => new Date(Date.UTC(2026, 0, 1, 0, 0, seq++)).toISOString();
  const tableOf = (name: string): Map<string, Record<string, unknown>> => {
    let table = tables.get(name);
    if (!table) {
      table = new Map();
      tables.set(name, table);
    }
    return table;
  };
  for (const [name, rows] of Object.entries(options?.seed ?? {})) {
    const table = tableOf(sqlName(name));
    for (const row of rows) {
      const stored: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row)) stored[sqlName(key)] = value;
      stored.id = String(stored.id ?? `seed-${seq}`);
      stored.created_at = String(stored.created_at ?? stamp());
      stored.updated_at = String(stored.updated_at ?? stored.created_at);
      table.set(String(stored.id), stored);
    }
  }

  function tableNameFrom(sql: string): string {
    const match = /(?:FROM|INTO|UPDATE)\s+[`"]([a-z0-9_]+)[`"]/i.exec(sql);
    if (!match) throw new Error(`mock-sql: no table in ${sql}`);
    return match[1] as string;
  }

  function evalWhere(where: string, row: Record<string, unknown>, cursor: ParamCursor): boolean {
    if (where.trim() === "") return true;
    for (const condition of splitTopLevel(where, " AND ")) {
      if (condition.startsWith("(")) {
        const columns: string[] = [];
        for (const m of condition.matchAll(/CAST\(`(\w+)` AS CHAR\)/g)) columns.push(m[1] as string);
        for (const m of condition.matchAll(/"(\w+)"::text/g)) columns.push(m[1] as string);
        const placeholders = [...condition.matchAll(/(\?|\$\d+)/g)].map((m) => m[1] as string);
        let matched = false;
        columns.forEach((column, i) => {
          const needle = String(cursor.next(placeholders[i] as string) ?? "").replace(/%/g, "").toLowerCase();
          if (String(row[column] ?? "").toLowerCase().includes(needle)) matched = true;
        });
        if (!matched) return false;
        continue;
      }
      const notNull = /[`"]?(\w+)[`"]?\s+IS NOT NULL/i.exec(condition);
      if (notNull) {
        if (row[notNull[1] as string] === null || row[notNull[1] as string] === undefined) return false;
        continue;
      }
      const cmp = /[`"]?(\w+)[`"]?\s*(>=|<=|>|<|=)\s*(\?|\$\d+)/.exec(condition);
      if (!cmp) throw new Error(`mock-sql: unsupported condition ${condition}`);
      const expected = cursor.next(cmp[3] as string);
      const actual = row[cmp[1] as string];
      if (cmp[2] === "=") {
        if (String(actual ?? "") !== String(expected ?? "")) return false;
      } else {
        const a = Number(actual);
        const b = Number(expected);
        if (cmp[2] === ">=" && !(a >= b)) return false;
        if (cmp[2] === "<=" && !(a <= b)) return false;
        if (cmp[2] === ">" && !(a > b)) return false;
        if (cmp[2] === "<" && !(a < b)) return false;
      }
    }
    return true;
  }

  function affected(count: number): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    (out as unknown as { affectedRows: number }).affectedRows = count;
    return out;
  }

  async function query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]> {
    calls.push({ sql, params: [...params] });
    const normalized = sql.replace(/\s+/g, " ").trim();
    if (/^SELECT 1/i.test(normalized)) return [{ ok: 1 }];
    if (/^CREATE TABLE IF NOT EXISTS/i.test(normalized)) {
      const m = /CREATE TABLE IF NOT EXISTS\s+[`"]([a-z0-9_]+)[`"]/i.exec(normalized);
      if (m) tableOf(m[1] as string);
      return [];
    }
    const tableName = tableNameFrom(normalized);
    if (tableName === "kelik_users" || tableName.endsWith("users")) {
      const email = String(params[0] ?? "");
      const user = users.find((u) => u.email === email);
      return user ? [{ ...user }] : [];
    }
    const table = tableOf(tableName);
    const rows = [...table.values()];

    if (/^INSERT/i.test(normalized)) {
      const colsMatch = /\(([^)]+)\)\s*VALUES/i.exec(normalized);
      if (!colsMatch) throw new Error(`mock-sql: bad insert ${sql}`);
      const columns = (colsMatch[1] as string).split(",").map((c) => c.trim().replace(/^[`"]|[`"]$/g, ""));
      const row: Record<string, unknown> = {};
      columns.forEach((column, i) => {
        row[column] = params[i] ?? null;
      });
      row.created_at = stamp();
      row.updated_at = row.created_at;
      table.set(String(row.id), row);
      return affected(1);
    }

    if (/^UPDATE/i.test(normalized)) {
      const setMatch = /SET (.+?) WHERE (.+)$/i.exec(normalized);
      if (!setMatch) throw new Error(`mock-sql: bad update ${sql}`);
      const cursor = new ParamCursor(params);
      const assignments = splitTopLevel(setMatch[1] as string, ", ").map((part) => {
        const m = /[`"]?(\w+)[`"]?\s*=\s*(.+)$/.exec(part.trim());
        if (!m) throw new Error(`mock-sql: bad assignment ${part}`);
        const raw = (m[2] as string).trim();
        const arith = /[`"]?(\w+)[`"]?\s*([+-])\s*(\?|\$\d+)/.exec(raw);
        const value = raw === "CURRENT_TIMESTAMP" || raw === "now()" ? stamp() : arith ? cursor.next(arith[3] as string) : cursor.next(raw);
        return { column: m[1] as string, value, arithColumn: arith?.[1], arithOp: arith?.[2] };
      });
      let changed = 0;
      for (const row of rows) {
        if (evalWhere(setMatch[2] as string, row, new ParamCursor(params.slice(cursorIndex(params, setMatch[1] as string))))) {
          changed += 1;
          for (const a of assignments) {
            row[a.column] = a.arithColumn
              ? Number(row[a.arithColumn] ?? 0) + (a.arithOp === "-" ? -Number(a.value) : Number(a.value))
              : a.value;
          }
        }
      }
      return affected(changed);
    }

    if (/^DELETE/i.test(normalized)) {
      const whereMatch = /WHERE (.+)$/i.exec(normalized);
      let changed = 0;
      for (const row of rows) {
        if (evalWhere(whereMatch?.[1] ?? "", row, new ParamCursor(params))) {
          table.delete(String(row.id));
          changed += 1;
        }
      }
      return affected(changed);
    }

    if (/^SELECT/i.test(normalized)) {
      const whereMatch = /WHERE (.+?)( ORDER BY |$)/i.exec(normalized);
      const filtered = rows.filter((row) => evalWhere(whereMatch?.[1] ?? "", row, new ParamCursor(params)));
      if (/COUNT\(\*\)/i.test(normalized)) {
        const out: Record<string, unknown> = {
          kelik_count: filtered.length,
          kelik_latest: filtered.reduce<string | null>(
            (max, row) => (max === null || String(row.created_at) > max ? String(row.created_at) : max),
            null,
          ),
        };
        for (const m of normalized.matchAll(/SUM\([`"]?(\w+)[`"]?\)/g)) {
          const column = m[1] as string;
          out[`sum_${column}`] = filtered.reduce((sum, row) => sum + (Number(row[column]) || 0), 0);
        }
        return [out];
      }
      const orderMatch = /ORDER BY [`"]?(\w+)[`"]? (ASC|DESC)/i.exec(normalized);
      if (orderMatch) {
        const column = orderMatch[1] as string;
        const dir = (orderMatch[2] as string).toUpperCase() === "DESC" ? -1 : 1;
        filtered.sort((a, b) => (String(a[column] ?? "") < String(b[column] ?? "") ? -dir : String(a[column] ?? "") > String(b[column] ?? "") ? dir : 0));
      }
      const limitMatch = /LIMIT (\d+)(?: OFFSET (\d+))?/i.exec(normalized);
      const sliced = limitMatch
        ? filtered.slice(Number(limitMatch[2] ?? 0), Number(limitMatch[2] ?? 0) + Number(limitMatch[1]))
        : filtered;
      return sliced.map((row) => ({ ...row }));
    }
    throw new Error(`mock-sql: unsupported SQL ${sql}`);
  }

  return { query, calls, tables, users };
}

/** How many params the SET segment consumed (for UPDATE WHERE offsets). */
function cursorIndex(params: unknown[], setSegment: string): number {
  const placeholders = [...setSegment.matchAll(/(\?|\$\d+)/g)].map((m) => m[1] as string);
  let max = 0;
  placeholders.forEach((ph, i) => {
    max = ph === "?" ? i + 1 : Math.max(max, Number(ph.slice(1)));
  });
  void params;
  return max;
}
