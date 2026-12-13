/**
 * Kelik Studio Database Choice (spec 3.14) — tests.
 *
 * The SQL driver boundary is faked in memory (no MySQL/Postgres
 * server in CI): FakeSqlExecutor records every (sql, params)
 * pair and maintains table/column/row state, which is exactly
 * what the parameterisation and additive-migration proofs need.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  migrateBackend,
  normaliseSqlConnection,
  plainSqlError,
  planSqlInstall,
  runSqlInstall,
  sqlBackendIO,
  sqlHealth,
  sqlReadRows,
  sqlReplaceRows,
  testSqlConnection,
  validateSqlConnection,
  validateTablePrefix,
  type SqlExecutor,
  type SqlExecutorFactory,
} from "../src/studio/database.js";
import { generateSqlSchema, sqlTableName } from "../src/data/sql/sqlgen.js";
import { generateSqlApiCore } from "../src/data/sql/api-template.js";
import { liveWrite, readLocalTable } from "../src/live/write.js";
import { parseProjectJson } from "../src/project.js";
import type { DataTableSchema } from "../src/data/schema.js";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";

const PRICES: DataTableSchema = {
  name: "prices",
  repo: "demo/prices",
  visibility: "public",
  submit: "direct",
  public: true,
  fields: [
    { name: "lesson", type: "TEXT", required: true },
    { name: "price", type: "MONEY", required: true },
    { name: "note", type: "TEXT" },
  ],
};

const CONN = normaliseSqlConnection(
  { database: "mysite_db", username: "mysite_user", password: "canary-password-314", host: "localhost", tablePrefix: "kelik_" },
  "mysql",
);

/** In-memory SQL fake at the driver boundary. */
class FakeSqlExecutor implements SqlExecutor {
  tables = new Map<string, { columns: string[]; rows: Record<string, unknown>[] }>();
  calls: { sql: string; params: unknown[] }[] = [];
  failWith: Error | null = null;

  async query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]> {
    this.calls.push({ sql, params });
    if (this.failWith) throw this.failWith;
    const s = sql.replace(/\s+/g, " ").trim();
    if (/^SELECT 1/i.test(s)) return [{ ok: 1 }];
    if (/information_schema\.COLUMNS/i.test(s) || /information_schema\.columns/i.test(s)) {
      const out: Record<string, unknown>[] = [];
      for (const [t, info] of this.tables) for (const c of info.columns) out.push({ t, c });
      return out;
    }
    if (/information_schema\.TABLES/i.test(s)) return [{ bytes: 4096 }];
    if (/pg_total_relation_size/i.test(s)) return [{ bytes: 8192 }];
    const create = s.match(/CREATE TABLE IF NOT EXISTS [`"]?(\w+)[`"]? \((.+)\)/i) ?? s.match(/create table if not exists [`"]?(\w+)[`"]? \((.+)\)/i);
    if (create) {
      const name = create[1] as string;
      if (!this.tables.has(name)) {
        const cols = (create[2] as string)
          .split(/,(?![^()]*\))/)
          .map((part) => part.trim().match(/^[`"]?(\w+)[`"]?/)?.[1] ?? "")
          .filter((c) => c !== "" && !/^(FOREIGN|PRIMARY|CHECK)$/i.test(c));
        this.tables.set(name, { columns: cols, rows: [] });
      }
      return [];
    }
    if (/^CREATE INDEX/i.test(s) || /^create index/i.test(s)) return [];
    const alter = s.match(/ALTER TABLE [`"]?(\w+)[`"]? ADD COLUMN [`"]?(\w+)[`"]?/i) ?? s.match(/alter table [`"]?(\w+)[`"]? add column [`"]?(\w+)[`"]?/i);
    if (alter) {
      const t = this.tables.get(alter[1] as string);
      if (t && !t.columns.includes(alter[2] as string)) t.columns.push(alter[2] as string);
      return [];
    }
    if (/^(START TRANSACTION|BEGIN|COMMIT|ROLLBACK|begin|commit|rollback)$/i.test(s)) return [];
    const del = s.match(/DELETE FROM [`"]?(\w+)[`"]?/i);
    if (del) {
      const t = this.tables.get(del[1] as string);
      if (t) t.rows = [];
      return [];
    }
    const ins = s.match(/INSERT INTO [`"]?(\w+)[`"]? \(([^)]+)\) VALUES/i);
    if (ins) {
      const t = this.tables.get(ins[1] as string);
      if (!t) throw new Error(`Table '${ins[1]}' doesn't exist`);
      const cols = (ins[2] as string).split(",").map((c) => c.trim().replace(/[`"]/g, ""));
      const row: Record<string, unknown> = {};
      cols.forEach((c, i) => (row[c] = params[i]));
      if (row.created_at === undefined) row.created_at = "2026-12-11";
      t.rows.push(row);
      return [];
    }
    const count = s.match(/SELECT COUNT\(\*\) AS [`"]?\w+[`"]? FROM [`"]?(\w+)[`"]?/i);
    if (count) {
      const t = this.tables.get(count[1] as string);
      return [{ n: t ? t.rows.length : 0 }];
    }
    const sel = s.match(/SELECT (.+) FROM [`"]?(\w+)[`"]? ORDER BY/i);
    if (sel) {
      const t = this.tables.get(sel[2] as string);
      return t ? t.rows.map((r) => ({ ...r })) : [];
    }
    return [];
  }

  async close(): Promise<void> {}
}

function fakeFactory(fake: FakeSqlExecutor): SqlExecutorFactory {
  return async () => fake;
}

describe("database choice: validation", () => {
  it("table prefix rules (KL3141)", () => {
    expect(validateTablePrefix("kelik_")).toBeNull();
    expect(validateTablePrefix("wp_")).toBeNull();
    expect(validateTablePrefix("site2_")).toBeNull();
    expect(validateTablePrefix("")).toMatch(/Enter a table prefix/);
    expect(validateTablePrefix("bad-prefix")).toMatch(/letters, numbers and underscores/);
    expect(validateTablePrefix("x'); DROP")).toMatch(/letters, numbers and underscores/);
    expect(validateTablePrefix("9lives_")).toMatch(/start with a letter/);
    expect(validateTablePrefix("a".repeat(33))).toMatch(/too long/);
  });

  it("connection form validation gives plain problems", () => {
    expect(validateSqlConnection(CONN, "mysql")).toEqual([]);
    expect(validateSqlConnection({ ...CONN, database: "" }, "mysql")).toContain("Enter the database name.");
    expect(validateSqlConnection({ ...CONN, password: "" }, "mysql")).toEqual([]);
    expect(validateSqlConnection({ ...CONN, password: "" }, "postgres")).toEqual([]);
    expect(validateSqlConnection({ database: "d", username: "root" }, "mysql")).toEqual([]);
    expect(validateSqlConnection({ ...CONN, port: 99999 }, "mysql").join(" ")).toMatch(/port/);
    expect(validateSqlConnection({ ...CONN, tablePrefix: "a-b" }, "mysql").join(" ")).toMatch(/prefix/);
    expect(normaliseSqlConnection({ database: "d", username: "u", password: "p" }, "postgres").port).toBe(5432);
    expect(normaliseSqlConnection({ database: "d", username: "u", password: "p" }, "mysql").host).toBe("localhost");
  });

  it("empty password connects and installs (local MySQL/Postgres, no password)", async () => {
    for (const dialect of ["mysql", "postgres"] as const) {
      const fake = new FakeSqlExecutor();
      const seen: string[] = [];
      const factory: SqlExecutorFactory = async (_d, conn) => { seen.push(conn.password); return fake; };
      const conn = normaliseSqlConnection({ database: "mysite_db", username: "root", password: "" }, dialect);
      expect(conn.password).toBe("");
      expect((await testSqlConnection(dialect, conn, factory)).ok).toBe(true);
      expect((await runSqlInstall([PRICES], dialect, conn, factory)).ok).toBe(true);
      expect(seen).toEqual(["", ""]);
    }
  });

  it("plain errors never echo the password", () => {
    const err = Object.assign(new Error("Access denied for user 'mysite_user' (using password: canary-password-314)"), { code: "ER_ACCESS_DENIED_ERROR" });
    const plain = plainSqlError(err, "mysql", CONN);
    expect(plain).toMatch(/refused the username or password/);
    expect(plain).not.toContain("canary-password-314");
    expect(plainSqlError(new Error("connect ECONNREFUSED 127.0.0.1:3306"), "mysql", CONN)).toMatch(/could not reach/);
    expect(plainSqlError(new Error("Unknown database 'x'"), "mysql", CONN)).toMatch(/does not exist yet/);
  });
});

describe("database choice: DDL + additive plan", () => {
  it("MySQL DDL carries the prefix, utf8mb4 and typed columns", () => {
    const sql = generateSqlSchema([PRICES], "mysql", "kelik_");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `kelik_prices`");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `kelik_users`");
    expect(sql).toContain("ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    expect(sql).toContain("`price` DECIMAL(12,2) NOT NULL");
    expect(sql).toContain("`lesson` TEXT NOT NULL");
    expect(sqlTableName("kelik_", "my-table")).toBe("kelik_my_table");
  });

  it("Postgres DDL carries the prefix and typed columns", () => {
    const sql = generateSqlSchema([PRICES], "postgres", "site_");
    expect(sql).toContain('create table if not exists "site_prices"');
    expect(sql).toContain("create table if not exists site_users");
    expect(sql).toContain('"price" numeric(12,2) NOT NULL');
  });

  it("legacy CLI output is unchanged without a prefix", () => {
    const sql = generateSqlSchema([PRICES], "mysql");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `prices`");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `kelik_users`");
  });

  it("the install plan is additive only (KL3143)", () => {
    const existing = new Map([["kelik_prices", new Set(["id", "created_at", "updated_at", "lesson"])]]);
    const plan = planSqlInstall([PRICES], "mysql", "kelik_", existing);
    const sqls = plan.steps.map((s) => s.sql).join("\n");
    expect(sqls).not.toMatch(/\bDROP\b|\bTRUNCATE\b|MODIFY|RENAME/i);
    expect(plan.steps.some((s) => s.sql.includes("ADD COLUMN `price`"))).toBe(true);
    expect(plan.steps.some((s) => s.sql.includes("ADD COLUMN `note`"))).toBe(true);
    expect(plan.steps.some((s) => s.sql.includes("CREATE TABLE IF NOT EXISTS `kelik_users`"))).toBe(true);
    expect(plan.tables[0]?.exists).toBe(true);
  });
});

describe("database choice: parameterised IO", () => {
  it("hostile values travel in params, never in SQL text", async () => {
    const fake = new FakeSqlExecutor();
    await runSqlInstall([PRICES], "mysql", CONN, fakeFactory(fake));
    const canary = "x'); DROP TABLE kelik_prices; --";
    await sqlReplaceRows(fake, "mysql", PRICES, "kelik_", [{ id: "r1", lesson: canary, price: "38" }]);
    const insert = fake.calls.find((c) => c.sql.startsWith("INSERT INTO"));
    expect(insert).toBeDefined();
    expect(insert?.sql).not.toContain("DROP TABLE");
    expect(insert?.sql).toContain("VALUES (?, ?, ?, ?)");
    expect(insert?.params).toContain(canary);
    const rows = await sqlReadRows(fake, "mysql", PRICES, "kelik_");
    expect(rows[0]?.lesson).toBe(canary);
    expect(rows[0]?.price).toBe("38");
    // The fake table survived: the canary was data, not SQL.
    expect(fake.tables.has("kelik_prices")).toBe(true);
  });

  it("the generated SQL layer never concatenates values into SQL", () => {
    const source = readFileSync(path.join(process.cwd(), "src/studio/database.ts"), "utf8");
    // Values must only ever appear as bound params: no template
    // interpolation of row/param/value variables into SQL strings.
    expect(source).not.toMatch(/\$\{(row|value|params|canary)[.}\]]/);
    // The only interpolation allowed inside VALUES (...) is the
    // placeholder list built from placeholder() calls.
    expect(source).toMatch(/VALUES \(\$\{marks\}\)/);
    expect(source).not.toMatch(/VALUES \(\$\{(?!marks\})/);
    expect(source).toMatch(/placeholder\(dialect, i\)/);
  });

  it("install is idempotent and health reports counts + size", async () => {
    const fake = new FakeSqlExecutor();
    const first = await runSqlInstall([PRICES], "mysql", CONN, fakeFactory(fake));
    expect(first.ok).toBe(true);
    expect(first.plan?.steps.length).toBeGreaterThan(0);
    const second = await runSqlInstall([PRICES], "mysql", CONN, fakeFactory(fake));
    expect(second.ok).toBe(true);
    expect(second.plan?.steps).toEqual([]);
    await sqlReplaceRows(fake, "mysql", PRICES, "kelik_", [{ id: "a", lesson: "L", price: "10" }]);
    const health = await sqlHealth([PRICES], "mysql", CONN, fakeFactory(fake));
    expect(health.connected).toBe(true);
    expect(health.tables).toEqual([{ name: "prices", rows: 1 }]);
    expect(health.sizeBytes).toBe(4096);
  });

  it("connection test maps failures to plain language", async () => {
    const fake = new FakeSqlExecutor();
    fake.failWith = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    const result = await testSqlConnection("mysql", CONN, fakeFactory(fake));
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/could not reach/);
  });

  it("liveWrite writes through the mysql target", async () => {
    const fake = new FakeSqlExecutor();
    await runSqlInstall([PRICES], "mysql", CONN, fakeFactory(fake));
    const result = await liveWrite(PRICES, [{ id: "x", lesson: "Mock test", price: "60" }], {
      kind: "mysql",
      connection: CONN,
      openExecutor: fakeFactory(fake),
    });
    expect(result.ok).toBe(true);
    const rows = await sqlReadRows(fake, "mysql", PRICES, "kelik_");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lesson).toBe("Mock test");
    const bad = await liveWrite(PRICES, [{ id: "y", lesson: "L", price: "not-a-number" }], {
      kind: "mysql",
      connection: CONN,
      openExecutor: fakeFactory(fake),
    });
    expect(bad.ok).toBe(false);
  });
});

describe("database choice: migration", () => {
  it("local → MySQL round-trip verifies counts and hashes, source untouched", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-db-"));
    const localFile = path.join(dir, "store.json");
    await liveWrite(PRICES, [
      { id: "r1", lesson: "One hour", price: "38" },
      { id: "r2", lesson: "Block", price: "£350" },
    ], { kind: "local", file: localFile });
    const before = readLocalTable(localFile, "prices");
    const fake = new FakeSqlExecutor();
    await runSqlInstall([PRICES], "mysql", CONN, fakeFactory(fake));
    const from = {
      read: async () => readLocalTable(localFile, "prices").rows,
      write: async () => ({ ok: true }),
    };
    const report = await migrateBackend([PRICES], from, sqlBackendIO("mysql", CONN, fakeFactory(fake)));
    expect(report.ok).toBe(true);
    expect(report.tables[0]?.rows).toBe(2);
    expect(report.tables[0]?.match).toBe(true);
    expect(readLocalTable(localFile, "prices")).toEqual(before);
    const rows = await sqlReadRows(fake, "mysql", PRICES, "kelik_");
    expect(rows.map((r) => r.price)).toEqual(["38", "350"]);
  });

  it("a failed copy reports KL3144-style mismatch and keeps the source", async () => {
    const fake = new FakeSqlExecutor();
    await runSqlInstall([PRICES], "mysql", CONN, fakeFactory(fake));
    const from = {
      read: async () => [{ id: "r1", lesson: "L", price: "10" }],
      write: async () => ({ ok: true }),
    };
    const sabotaged = {
      read: async () => [],
      write: async () => ({ ok: true }),
    };
    const report = await migrateBackend([PRICES], from, sabotaged);
    expect(report.ok).toBe(false);
    expect(report.errors.join(" ")).toMatch(/does not match/);
  });
});

describe("database choice: kelik.json discipline", () => {
  it("a password in the database block is KL3140", () => {
    const { diagnostics } = parseProjectJson(
      JSON.stringify({ name: "x", entry: "src/index.kelik", database: { backend: "mysql", password: "hunter2" } }),
      "/tmp/x",
    );
    expect(diagnostics.some((d) => d.code === "KL3140")).toBe(true);
  });

  it("a bad prefix is KL3141; a clean block parses", () => {
    const bad = parseProjectJson(
      JSON.stringify({ name: "x", entry: "src/index.kelik", database: { backend: "mysql", tablePrefix: "a-b" } }),
      "/tmp/x",
    );
    expect(bad.diagnostics.some((d) => d.code === "KL3141")).toBe(true);
    const good = parseProjectJson(
      JSON.stringify({
        name: "x",
        entry: "src/index.kelik",
        database: { backend: "mysql", host: "localhost", database: "d", username: "u", tablePrefix: "kelik_" },
        live: { backend: "mysql", readUrl: "https://api.example.com/live" },
      }),
      "/tmp/x",
    );
    expect(good.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(good.project.database?.tablePrefix).toBe("kelik_");
    expect(good.project.live?.backend).toBe("mysql");
  });

  it("the generated API serves /live only for PUBLIC tables", () => {
    const core = generateSqlApiCore([PRICES], "mysql", "kelik_");
    expect(core).toContain("handleLive");
    expect(core).toContain('"kelik_prices"');
    expect(core).toContain('"usersTable": "kelik_users"');
    expect(core).toContain("if (!table.public)");
  });
});

/* ---------------- Studio API flow ---------------- */

const KELIK_JSON = {
  name: "db-demo",
  entry: "src/index.kelik",
  outDir: "dist",
  target: "html",
  layouts: { main: "layouts/main.kelik" },
  tokens: { brand: "#0B57D0", ink: "#14213D", paper: "#FFFFFF" },
  admin: true,
  pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
};

const LAYOUT = `LAYOUT "main"\nHEAD\n    TITLE "Demo"\nEND HEAD\nBODY\n    HEADER\n        TEXT "Demo"\n    END HEADER\n    SLOT\n    FOOTER\n        TEXT "Call us"\n    END FOOTER\nEND BODY\nEND LAYOUT\n`;

const INDEX = `PAGE "Home"
HEAD
    TITLE "Demo — Home"
    DESCRIPTION "Lessons."
END HEAD
LAYOUT "main"
DATA "prices" GITHUB "demo/prices" LIVE
    PUBLIC TRUE
    FIELD "lesson" TEXT REQUIRED
    FIELD "price" MONEY REQUIRED
    RECORD
        "lesson" "One hour lesson"
        "price" "38"
    END RECORD
END DATA
BODY
    MAIN
        SECTION
            H1 "Learn to drive"
            BIND "prices"
                TEMPLATE
                    H3 "{lesson}"
                    P "From £{price}"
                END TEMPLATE
            END BIND
        END SECTION
    END MAIN
END BODY
END PAGE
`;

function makeProject(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-db-api-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  mkdirSync(path.join(dir, "layouts"), { recursive: true });
  writeFileSync(path.join(dir, "kelik.json"), JSON.stringify(KELIK_JSON, null, 2));
  writeFileSync(path.join(dir, "layouts/main.kelik"), LAYOUT);
  writeFileSync(path.join(dir, "src/index.kelik"), INDEX);
  return dir;
}

function req(method: string, pathName: string, body?: unknown, extra?: Partial<ApiRequest>): ApiRequest {
  return {
    method,
    path: pathName,
    headers: { host: "localhost:4317" },
    body: body ?? {},
    secure: false,
    host: "localhost:4317",
    ...extra,
  };
}

describe("database choice: Studio API", () => {
  it("install → publish sync → migrate, with no credential in published files", async () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const fake = new FakeSqlExecutor();
    const api = new EditorApi({
      storeFor: (id) => (id === "main" ? store : null),
      listSites: () => [{ id: "main", name: "db-demo" }],
      mode: "studio",
      authStore: store,
      sqlExecutorFactory: fakeFactory(fake),
    });
    const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
    const secret = (setup.json as { totpSecret: string }).totpSecret;
    const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
    const csrf = (confirm.json as { csrf: string }).csrf;
    const authed = (method: string, p: string, body?: unknown) =>
      api.handle(req(method, p, body, { headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317", host: "localhost:4317" } }));

    const before = await authed("GET", "/api/site/main/database");
    expect((before.json as { current: unknown }).current).toBeNull();

    const test = await authed("POST", "/api/site/main/database/test", {
      backend: "mysql", database: "mysite_db", username: "mysite_user", password: "canary-password-314", host: "localhost", tablePrefix: "kelik_",
    });
    expect((test.json as { ok: boolean }).ok).toBe(true);

    const install = await authed("POST", "/api/site/main/database/install", {
      backend: "mysql", database: "mysite_db", username: "mysite_user", password: "canary-password-314", host: "localhost", tablePrefix: "kelik_",
    });
    const installJson = install.json as { ok: boolean; seeded: { table: string; rows: number }[] };
    expect(installJson.ok).toBe(true);
    expect(installJson.seeded).toEqual([{ table: "prices", rows: 1 }]);
    expect(fake.tables.has("kelik_prices")).toBe(true);

    const kelikJson = readFileSync(path.join(dir, "kelik.json"), "utf8");
    expect(kelikJson).toContain('"database"');
    expect(kelikJson).not.toContain("canary-password-314");
    const creds = await store.getDbCredentials();
    expect(creds?.sql?.password).toBe("canary-password-314");

    // Edit the price in the admin (RECORD op), publish, and the
    // MySQL table must carry the new price.
    const edit = await authed("POST", "/api/site/main/record", {
      file: "src/index.kelik",
      table: "prices",
      op: { op: "update", index: 0, values: { lesson: "One hour lesson", price: "45" } },
    });
    expect((edit.json as { ok: boolean }).ok).toBe(true);
    const publish = await authed("POST", "/api/site/main/publish", { summary: "Price update" });
    expect((publish.json as { ok: boolean }).ok).toBe(true);
    const rows = await sqlReadRows(fake, "mysql", PRICES, "kelik_");
    expect(rows[0]?.price).toBe("45");

    // Credential-leak scan: nothing published carries the password.
    const distDir = path.join(dir, "dist");
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((e) => {
        const p = path.join(d, e);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    for (const file of walk(distDir)) {
      expect(readFileSync(file, "utf8")).not.toContain("canary-password-314");
    }
    expect(existsSync(path.join(dir, ".kelik-editor/database.json"))).toBe(true);

    const health = await authed("POST", "/api/site/main/database/health", {});
    const healthJson = health.json as { health: { connected: boolean; tables: { rows: number | null }[]; lastSync: string | null } };
    expect(healthJson.health.connected).toBe(true);
    expect(healthJson.health.tables[0]?.rows).toBe(1);
    expect(healthJson.health.lastSync).not.toBeNull();

    // Database locked after one-time setup (3.20.5): switch and
    // disconnect are refused; export/import into same DB only.
    const migrate = await authed("POST", "/api/site/main/database/migrate", { backend: "local", riskConfirmed: true });
    const migrateJson = migrate.json as { ok: boolean; code: string; message: string };
    expect(migrateJson.ok).toBe(false);
    expect(migrateJson.code).toBe("KE-DB-LOCKED");
    expect(migrateJson.message).toMatch(/starting over|start over/);
    const disconnect = await authed("POST", "/api/site/main/database/disconnect", { confirm: "DISCONNECT", riskConfirmed: true });
    expect((disconnect.json as { code: string }).code).toBe("KE-DB-LOCKED");
    const installOther = await authed("POST", "/api/site/main/database/install", { backend: "local" });
    expect((installOther.json as { code: string }).code).toBe("KE-DB-LOCKED");
    // Auto tables were created at setup.
    for (const t of ["kelik_studio_logins", "kelik_pages", "kelik_orders", "kelik_form_inbox", "kelik_settings", "kelik_versions"]) {
      expect(fake.tables.has(t)).toBe(true);
    }
    // Import into the same locked database works with risk confirm.
    const exported = await authed("POST", "/api/site/main/database/export", {});
    const payload = (exported.json as { export: unknown }).export;
    const noRisk = await authed("POST", "/api/site/main/database/import", { export: payload });
    expect((noRisk.json as { code: string }).code).toBe("KE-RISK");
    const imported = await authed("POST", "/api/site/main/database/import", { export: payload, riskConfirmed: true });
    expect((imported.json as { ok: boolean }).ok).toBe(true);
    expect((await sqlReadRows(fake, "mysql", PRICES, "kelik_"))[0]?.price).toBe("45");
  });

  it("install requires step-up and auth", async () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const api = new EditorApi({
      storeFor: (id) => (id === "main" ? store : null),
      listSites: () => [{ id: "main", name: "db-demo" }],
      mode: "studio",
      authStore: store,
      sqlExecutorFactory: fakeFactory(new FakeSqlExecutor()),
    });
    const anon = await api.handle(req("POST", "/api/site/main/database/install", { backend: "local" }));
    expect(anon.status).toBe(401);
    const anonGet = await api.handle(req("GET", "/api/site/main/database"));
    expect(anonGet.status).toBe(401);
  });
});
