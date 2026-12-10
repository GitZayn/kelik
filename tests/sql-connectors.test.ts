/**
 * MySQL/PostgreSQL connectors (spec 3.8): DATA language surface,
 * KL3073/KL3074 enforcement, dialect SQL generation, the
 * generated API core against an in-memory SQL executor
 * (parameterized queries asserted), and a SQL admin end-to-end
 * (login → approve → stats) through the generated API + runtime.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { extractDataSchema, type DataTableSchema } from "../src/data/schema.js";
import { generateSqlSchema, type SqlDialect } from "../src/data/sql/sqlgen.js";
import { generateSqlApiCore, generateSqlApiFiles } from "../src/data/sql/api-template.js";
import { generateAdminSource } from "../src/builder/admin.js";
import { createMockSql, type MockSql } from "./mock-sql.js";

const SECRET = "test-secret-that-is-long-enough-123456";

const MYSQL_PAGE = `PAGE "Shop"
HEAD
    TITLE "Shop"
    DESCRIPTION "D"
    LANGUAGE "English"
END HEAD
ACCOUNT
    LOGIN "api"
END ACCOUNT
DATA "menu" MYSQL "https://api.example.com"
    PUBLIC TRUE
    FIELD "name" TEXT REQUIRED
    FIELD "price" MONEY REQUIRED
END DATA
DATA "orders" MYSQL "https://api.example.com"
    SUBMIT "queue"
    FIELD "name" TEXT PRIVATE REQUIRED
    FIELD "item" TEXT REQUIRED
    FIELD "total" MONEY REQUIRED
END DATA
BODY
    MAIN
    H1 "Shop"
    DATASTATS "orders"
        TITLE "Orders at a glance"
        COUNT TRUE
        SUM "total"
        RECENT TRUE
    END DATASTATS
    DATATABLE "orders"
        TITLE "Pending orders"
        FILTER "status=pending"
        EDITABLE TRUE
        SEARCH "item"
    END DATATABLE
    DATAFORM "orders"
        TITLE "Place an order"
        SUBMIT "queue"
        BUTTON "Send order"
    END DATAFORM
    END MAIN
END BODY
END PAGE
`;

const OWNER_PAGE = `PAGE "Notes"
HEAD
    TITLE "Notes"
    DESCRIPTION "D"
    LANGUAGE "English"
END HEAD
ACCOUNT
    LOGIN "api"
END ACCOUNT
DATA "notes" POSTGRES "https://api.example.com"
    ROLES "owner,staff,customer"
    PERMIT "READ owner-row,staff"
    PERMIT "WRITE owner-row,staff"
    FIELD "title" TEXT REQUIRED
    FIELD "owner_id" OWNER
END DATA
BODY
    MAIN
    H1 "Notes"
    DATATABLE "notes"
        TITLE "Your notes"
        EDITABLE TRUE
    END DATATABLE
    END MAIN
END BODY
END PAGE
`;

function tablesFrom(source: string): DataTableSchema[] {
  const { ast, diagnostics } = parse(source);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return extractDataSchema(ast?.page as never);
}

async function loadCore(tables: DataTableSchema[], dialect: SqlDialect): Promise<(options: unknown) => (req: Request) => Promise<Response>> {
  const core = generateSqlApiCore(tables, dialect);
  const mod = (await import(`data:text/javascript,${encodeURIComponent(core)}`)) as {
    createKelikSqlApi: (options: unknown) => (req: Request) => Promise<Response>;
  };
  return mod.createKelikSqlApi;
}

async function call(
  handler: (req: Request) => Promise<Response>,
  method: string,
  path: string,
  options?: { body?: unknown; token?: string },
): Promise<{ status: number; body: Record<string, never> }> {
  const res = await handler(
    new Request(`https://api.test${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    }),
  );
  return { status: res.status, body: (await res.json()) as Record<string, never> };
}

async function login(handler: (req: Request) => Promise<Response>, email: string, password: string): Promise<string> {
  const res = await call(handler, "POST", "/auth/login", { body: { email, password } });
  expect(res.status).toBe(200);
  return (res.body as unknown as { token: string }).token;
}

describe("SQL language surface", () => {
  it("compiles MYSQL + DATASTATS to a SQL-runtime page", () => {
    const result = compile(MYSQL_PAGE);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain('data-kelik-backend="sql"');
    expect(result.html).toContain('data-kelik-view="stats"');
    expect(result.html).toContain('data-kelik-sum="total"');
    expect(result.html).toContain("KelikSql");
    expect(result.html).toContain("Total total");
  });

  it("canvas target carries the stats panel too", () => {
    const result = compile(MYSQL_PAGE, { target: "canvas" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("Orders at a glance");
    expect(result.html).toContain("KelikSql");
  });

  it("missing API URL is KL3073; PUBLIC + PRIVATE is KL3074", () => {
    const missing = MYSQL_PAGE.replaceAll(' MYSQL "https://api.example.com"', " MYSQL");
    expect(compile(missing).diagnostics.map((d) => d.code)).toContain("KL3073");
    const filled = compile(missing, { sql: { apiUrl: "https://api.example.com" } });
    expect(filled.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const publicPrivate = MYSQL_PAGE.replace('FIELD "name" TEXT REQUIRED', 'FIELD "name" TEXT PRIVATE REQUIRED');
    expect(compile(publicPrivate).diagnostics.map((d) => d.code)).toContain("KL3074");
  });

  it("DATASTATS rejects non-numeric SUM fields (KL3075)", () => {
    const bad = MYSQL_PAGE.replace('SUM "total"', 'SUM "item"');
    expect(compile(bad).diagnostics.map((d) => d.code)).toContain("KL3075");
  });
});

describe("SQL schema generation", () => {
  it("MySQL DDL: users, queue status, indexes, foreign keys", () => {
    const tables = tablesFrom(MYSQL_PAGE);
    const sql = generateSqlSchema(tables, "mysql");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `kelik_users`");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `orders`");
    expect(sql).toContain("`status` VARCHAR(32) NOT NULL DEFAULT 'pending'");
    expect(sql).toContain("`total` DECIMAL(12,2) NOT NULL");
    expect(sql).toContain("CREATE INDEX `kelik_orders_status_idx`");
  });

  it("PostgreSQL DDL: quoted identifiers, timestamptz, FK ON DELETE", () => {
    const source = OWNER_PAGE.replace(
      'FIELD "owner_id" OWNER',
      'FIELD "owner_id" OWNER\n    FIELD "parent_id" RELATION "notes" ONDELETE CASCADE',
    );
    const sql = generateSqlSchema(tablesFrom(source), "postgres");
    expect(sql).toContain('create table if not exists "notes"');
    expect(sql).toContain("timestamptz");
    expect(sql).toContain('FOREIGN KEY ("parent_id") REFERENCES "notes" ("id") ON DELETE CASCADE');
  });

  it("API files: Vercel + Worker wrappers keep credentials in env", () => {
    const tables = tablesFrom(MYSQL_PAGE);
    const vercel = generateSqlApiFiles(tables, "mysql", "vercel");
    expect(vercel["api/kelik.mjs"]).toContain("process.env.DATABASE_URL");
    expect(vercel["api/kelik.mjs"]).toContain("KELIK_API_SECRET");
    expect(vercel["package.json"]).toContain("mysql2");
    const worker = generateSqlApiFiles(tables, "postgres", "worker");
    expect(worker["wrangler.toml"]).toContain("HYPERDRIVE");
    expect(worker["src/index.mjs"]).toContain("env.HYPERDRIVE.connectionString");
  });
});

describe("generated API core (mock SQL executor)", () => {
  it("MySQL: login, queue moderation, PRIVATE stripping, stats, parameterized search", async () => {
    const mock = createMockSql({
      users: [{ id: "u-owner", email: "owner@example.com", password: "owner-pass", role: "owner" }],
      seed: { menu: [{ name: "Margherita", price: 12.5 }] },
    });
    const create = await loadCore(tablesFrom(MYSQL_PAGE), "mysql");
    const handler = create({ query: mock.query, secret: SECRET });

    expect((await call(handler, "GET", "/health")).status).toBe(200);
    expect((await call(handler, "POST", "/auth/login", { body: { email: "owner@example.com", password: "wrong" } })).status).toBe(401);

    // Anonymous queue submission is forced to pending.
    const created = await call(handler, "POST", "/tables/orders", {
      body: { mode: "queue", fields: { name: "Ayesha", item: "Margherita", total: 12.5 }, status: "approved" },
    });
    expect(created.status).toBe(201);
    const record = (created.body as unknown as { record: Record<string, unknown> }).record;
    expect(record.status).toBe("pending");
    expect(record.name).toBeUndefined(); // PRIVATE stripped for anonymous callers

    // Anonymous list: PRIVATE stripped; staff list: visible.
    const anon = await call(handler, "GET", "/tables/orders");
    expect(anon.status).toBe(401); // orders are not PUBLIC
    const token = await login(handler, "owner@example.com", "owner-pass");
    const staff = await call(handler, "GET", "/tables/orders", { token });
    const staffRecords = (staff.body as unknown as { records: Record<string, unknown>[] }).records;
    expect(staffRecords[0]?.name).toBe("Ayesha");

    // Approve, then stats reflect the order.
    const id = String(record.id);
    const approved = await call(handler, "PATCH", `/tables/orders/${id}`, { token, body: { status: "approved" } });
    expect(approved.status).toBe(200);
    const stats = await call(handler, "GET", "/tables/orders/stats?sum=total", { token });
    const statsBody = stats.body as unknown as { count: number; sums: Record<string, number>; latest: string };
    expect(statsBody.count).toBe(1);
    expect(statsBody.sums.total).toBe(12.5);
    expect(statsBody.latest).toBeTruthy();

    // Search input travels as a bound parameter, never SQL text.
    const needle = "x' OR 1=1 --";
    const searched = await call(handler, "GET", `/tables/orders?search=${encodeURIComponent(needle)}&searchFields=item`, { token });
    expect((searched.body as unknown as { records: unknown[] }).records).toEqual([]);
    const searchCall = mock.calls.at(-1) as { sql: string; params: unknown[] };
    expect(searchCall.sql).toContain("?");
    expect(searchCall.sql).not.toContain("OR 1=1");
    expect(searchCall.params.join(" ").toLowerCase()).toContain(needle.toLowerCase());
  });

  it("PostgreSQL: $n placeholders and owner-row isolation", async () => {
    const mock = createMockSql({
      users: [
        { id: "u-cust1", email: "one@example.com", password: "cust-pass", role: "customer" },
        { id: "u-cust2", email: "two@example.com", password: "cust-pass", role: "customer" },
        { id: "u-staff", email: "staff@example.com", password: "staff-pass", role: "staff" },
      ],
    });
    const create = await loadCore(tablesFrom(OWNER_PAGE), "postgres");
    const handler = create({ query: mock.query, secret: SECRET });
    const t1 = await login(handler, "one@example.com", "cust-pass");
    const t2 = await login(handler, "two@example.com", "cust-pass");
    const tStaff = await login(handler, "staff@example.com", "staff-pass");

    const made = await call(handler, "POST", "/tables/notes", { token: t1, body: { fields: { title: "First note" } } });
    expect(made.status).toBe(201);
    const madeRecord = (made.body as unknown as { record: Record<string, unknown> }).record;
    expect(madeRecord.owner_id).toBe("u-cust1");

    const mine = await call(handler, "GET", "/tables/notes", { token: t1 });
    expect((mine.body as unknown as { records: unknown[] }).records).toHaveLength(1);
    const theirs = await call(handler, "GET", "/tables/notes", { token: t2 });
    expect((theirs.body as unknown as { records: unknown[] }).records).toHaveLength(0);
    const all = await call(handler, "GET", "/tables/notes", { token: tStaff });
    expect((all.body as unknown as { records: unknown[] }).records).toHaveLength(1);

    // Customer 2 cannot delete customer 1's note.
    const denied = await call(handler, "DELETE", `/tables/notes/${String(madeRecord.id)}`, { token: t2 });
    expect(denied.status).toBe(403);

    const insertCall = mock.calls.find((c) => c.sql.startsWith("INSERT"));
    expect(insertCall?.sql).toContain("$1");
    expect(insertCall?.sql).not.toContain("First note");
    expect(insertCall?.params).toContain("First note");
  });
});

/* ---------------- SQL admin end-to-end ---------------- */

async function launchPage(html: string): Promise<{ page: never; close: () => Promise<void> }> {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(html);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const base = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}/`;
  const { chromium } = await import("playwright-core");
  const { readdirSync } = await import("node:fs");
  const { homedir } = await import("node:os");
  const cache = `${homedir()}/.cache/ms-playwright`;
  const dir = readdirSync(cache).filter((d) => d.startsWith("chromium-")).sort().at(-1);
  const launched = await chromium.launch({ executablePath: `${cache}/${dir}/chrome-linux64/chrome`, args: ["--no-sandbox"] });
  const context = await launched.newContext();
  const page = (await context.newPage()) as never;
  await (page as { goto: (url: string) => Promise<unknown> }).goto(base);
  return {
    page,
    close: async () => {
      await launched.close();
      server.close();
    },
  };
}

describe("SQL admin end-to-end (generated API + runtime)", () => {
  let mock: MockSql;
  let apiServer: Server;
  let closePage: (() => Promise<void>) | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let page: any = null;

  beforeAll(async () => {
    mock = createMockSql({
      users: [{ id: "u-owner", email: "owner@example.com", password: "owner-pass", role: "owner" }],
      seed: {
        orders: [{ name: "Ayesha", item: "Margherita", total: 12.5, status: "pending" }],
        menu: [{ name: "Margherita", price: 12.5 }],
      },
    });
    const create = await loadCore(tablesFrom(MYSQL_PAGE), "mysql");
    const handler = create({ query: mock.query, secret: SECRET });
    apiServer = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const body = Buffer.concat(chunks);
        const request = new Request(`http://${req.headers.host ?? "127.0.0.1"}${req.url ?? "/"}`, {
          method: req.method,
          headers: req.headers as Record<string, string>,
          body: req.method === "GET" || req.method === "HEAD" || body.length === 0 ? undefined : body,
        });
        void handler(request).then(async (response) => {
          res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
          res.end(Buffer.from(await response.arrayBuffer()));
        });
      });
    });
    await new Promise<void>((resolve) => apiServer.listen(0, "127.0.0.1", resolve));
    const address = apiServer.address();
    const apiUrl = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;

    const { ast } = parse(MYSQL_PAGE);
    const adminSource = generateAdminSource(ast as never).replaceAll("https://api.example.com", apiUrl);
    const result = compile(adminSource);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const launched = await launchPage(result.html as string);
    page = launched.page;
    closePage = launched.close;
    await page.evaluate("window.KelikSql.ready.then(function () { return true; })");
  }, 90000);

  afterAll(async () => {
    await closePage?.();
    apiServer?.close();
  });

  it("owner logs in, approves the pending order, stats update", async () => {
    const signed = await page.evaluate("window.KelikSql.signIn('owner@example.com', 'owner-pass')");
    expect(signed.signedIn).toBe(true);
    await page.waitForFunction("document.body.innerText.includes('Margherita')", undefined, { timeout: 15000 });
    await page.evaluate(
      "[...document.querySelectorAll('button')].find(function (b) { return b.textContent === 'Approve'; }).click()",
    );
    const deadline = Date.now() + 15000;
    let status = "";
    while (Date.now() < deadline) {
      status = String([...(mock.tables.get("orders")?.values() ?? [])][0]?.status ?? "");
      if (status === "approved") break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    expect(status).toBe("approved");
    await page.waitForFunction(
      "document.querySelector('[data-kelik-table=\"orders\"][data-kelik-view=\"stats\"] [data-kelik-stat-value=\"sum:total\"]')?.textContent === '12.50'",
      undefined,
      { timeout: 15000 },
    );
    const count = await page.evaluate(
      "document.querySelector('[data-kelik-table=\"orders\"][data-kelik-view=\"stats\"] [data-kelik-stat-value=\"count\"]').textContent",
    );
    expect(count).toBe("1");
  });
});
