/**
 * Kelik full-stack completion (spec 3.8): relations & joins,
 * per-user permissions & ownership, backend functions/triggers/
 * schedules, the public API surface, and server-side pagination/
 * search/sort. SQL snapshots, compiler diagnostics (KL3063–
 * KL3066), scaffold/API.md generation, and a runtime end-to-end
 * against the mock proving join display + ownership isolation +
 * pagination.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, mkdtempSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print, canonicalize } from "../src/printer.js";
import { verifyDocument } from "../src/verify.js";
import {
  extractDataSchema,
  extractFunctions,
  extractTriggers,
  extractSchedules,
  extractApis,
  effectivePermits,
} from "../src/data/schema.js";
import { generateMigration, permitPolicies } from "../src/data/supabase/sql.js";
import { edgeFunctionScaffold, apiDoc } from "../src/data/supabase/functions.js";
import { isValidCron } from "../src/semantic.js";
import { startMockSupabase, MOCK_ANON_KEY, type MockSupabase } from "./mock-supabase.js";

const DEMO = readFileSync(new URL("../examples/restaurant/restaurant.kelik", import.meta.url), "utf8");

function codes(source: string): string[] {
  return compile(source).diagnostics.map((d) => d.code);
}

function page(body: string): string {
  return `PAGE "T"\nHEAD\n    TITLE "T"\n    DESCRIPTION "D"\n    LANGUAGE "English"\nEND HEAD\n${body}\nEND PAGE\n`;
}

const SB = (name: string, extra: string) => `DATA "${name}" SUPABASE "https://demo-ref.supabase.co"
    ANONKEY "${MOCK_ANON_KEY}"
${extra}END DATA`;

const CUSTOMERS = SB(
  "customers",
  `    FIELD "name" TEXT REQUIRED
    FIELD "phone" TEL
`,
);

const ORDERS = (extra = "") =>
  SB(
    "orders",
    `    FIELD "customer_id" RELATION "customers"
    FIELD "owner_id" OWNER
    FIELD "item" TEXT REQUIRED
    FIELD "total" MONEY REQUIRED
${extra}`,
  );

const FULL = page(`ACCOUNT
    LOGIN "supabase"
END ACCOUNT
${CUSTOMERS}
${ORDERS(`    ROLES "owner,staff,kitchen,customer"
    PERMIT "READ owner-row,owner,staff,kitchen"
    PERMIT "WRITE owner-row,owner,staff"
`)}
FUNCTION "order-confirmation"
    TABLE "orders"
    AUTH "required"
END FUNCTION
ON INSERT "orders" CALL "order-confirmation"
FUNCTION "daily-report"
    TABLE "orders"
    AUTH "required"
END FUNCTION
SCHEDULE "daily-report"
    CRON "0 8 * * *"
END SCHEDULE
API "orders" AUTHENTICATED
BODY
    MAIN
    H1 "T"
    DATATABLE "orders"
        TITLE "Orders"
        JOIN "customers.name,customers.phone"
        SEARCH "item"
        SORT "created desc"
        PAGE "10"
        EDITABLE TRUE
    END DATATABLE
    DATAFORM "orders"
        TITLE "New order"
        BUTTON "Send"
    END DATAFORM
    END MAIN
END BODY`);

describe("Full-stack language surface", () => {
  it("compiles the full-stack page clean on both targets", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(FULL, { target });
      expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(result.html).not.toBeNull();
      expect(verifyDocument(result.html as string).ok).toBe(true);
    }
  });

  it("printer round-trips relations, permits, functions and APIs", () => {
    const first = parse(FULL);
    const printed = print(first.ast as never);
    const second = parse(printed);
    expect(canonicalize(second.ast as never)).toEqual(canonicalize(first.ast as never));
    expect(printed).toContain('FIELD "customer_id" RELATION "customers"');
    expect(printed).toContain('ON INSERT "orders" CALL "order-confirmation"');
    expect(printed).toContain('API "orders" AUTHENTICATED');
  });

  it("schema extraction carries relations, owner, roles and permits", () => {
    const { ast } = parse(FULL);
    const tables = extractDataSchema(ast?.page as never);
    const orders = tables.find((t) => t.name === "orders");
    expect(orders?.fields.find((f) => f.name === "customer_id")?.relation).toBe("customers");
    expect(orders?.fields.find((f) => f.name === "customer_id")?.onDelete).toBe("RESTRICT");
    expect(orders?.fields.find((f) => f.name === "owner_id")?.owner).toBe(true);
    expect(orders?.roles).toEqual(["owner", "staff", "kitchen", "customer"]);
    expect(orders?.permits?.read).toContain("owner-row");
    expect(orders?.permits?.write).toContain("owner-row");
    expect(orders?.permits?.delete).toEqual(["owner"]);
    expect(orders?.indexFields).toContain("customer_id");
    expect(orders?.indexFields).toContain("owner_id");
    expect(orders?.indexFields).toContain("item");
    expect(extractFunctions(ast?.page as never).map((f) => f.name)).toEqual(["order-confirmation", "daily-report"]);
    expect(extractTriggers(ast?.page as never)).toEqual([{ event: "INSERT", table: "orders", call: "order-confirmation" }]);
    expect(extractSchedules(ast?.page as never)[0]?.cron).toBe("0 8 * * *");
    expect(extractApis(ast?.page as never)).toEqual([{ table: "orders", access: "authenticated" }]);
  });

  it("default permits reproduce the 3.7 staff model; OWNER adds owner-row", () => {
    const { ast } = parse(page(`${CUSTOMERS}\n${ORDERS()}\nBODY\n    MAIN\n    H1 "T"\n    END MAIN\nEND BODY`));
    const tables = extractDataSchema(ast?.page as never);
    const customers = tables.find((t) => t.name === "customers");
    const orders = tables.find((t) => t.name === "orders");
    expect(effectivePermits(customers as never)).toEqual({
      read: ["owner", "staff", "kitchen"],
      write: ["owner", "staff", "kitchen"],
      delete: ["owner"],
    });
    expect(effectivePermits(orders as never).read).toContain("owner-row");
    expect(effectivePermits(orders as never).write).toContain("owner-row");
  });

  it("view query compiles to data attributes (both targets)", () => {
    const html = compile(FULL).html as string;
    expect(html).toContain('data-kelik-join="customers.name,customers.phone"');
    expect(html).toContain('data-kelik-page="10"');
    expect(html).toContain('data-kelik-search="item"');
    expect(html).toContain('data-kelik-sort="created desc"');
    expect(html).toContain('data-kelik-relation="customers"');
    expect(html).toContain("<th>Customer name</th>");
    expect(html).toContain("<th>Customer phone</th>");
    // OWNER is never a form input.
    expect(html).not.toContain('data-field="owner_id"');
    const canvas = compile(FULL, { target: "canvas" }).html as string;
    expect(canvas).toContain('"jn":"customers.name,customers.phone"');
    expect(canvas).toContain('"pg":"10"');
  });

  it("cron validation accepts real expressions and rejects junk", () => {
    expect(isValidCron("0 8 * * *")).toBe(true);
    expect(isValidCron("*/15 9-17 * * MON-FRI")).toBe(true);
    expect(isValidCron("0 0 1 JAN *")).toBe(true);
    expect(isValidCron("61 8 * * *")).toBe(false);
    expect(isValidCron("0 8 * *")).toBe(false);
    expect(isValidCron("every morning")).toBe(false);
    expect(isValidCron("0 8 * * FUNDAY")).toBe(false);
  });
});

describe("Full-stack compiler enforcement", () => {
  const wrap = (data: string, extra = "") =>
    page(`ACCOUNT\n    LOGIN "supabase"\nEND ACCOUNT\n${data}\n${extra}\nBODY\n    MAIN\n    H1 "T"\n    END MAIN\nEND BODY`);

  it("unknown relation target fails (KL3063) with a did-you-mean fix", () => {
    const result = compile(wrap(`${CUSTOMERS}\n${ORDERS().replace('RELATION "customers"', 'RELATION "customer"')}`));
    const diag = result.diagnostics.find((d) => d.code === "KL3063");
    expect(diag).toBeTruthy();
    expect(diag?.message).toContain('"customer"');
    expect(JSON.stringify(diag?.fix)).toContain("customers");
  });

  it("RELATION without a target, bad ONDELETE, SETNULL+REQUIRED fail (KL3063)", () => {
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS().replace('RELATION "customers"', "RELATION")}`))).toContain("KL3063");
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS().replace('RELATION "customers"', 'RELATION "customers" ONDELETE EXPLODE')}`))).toContain("KL3063");
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS().replace('RELATION "customers"', 'RELATION "customers" ONDELETE SETNULL REQUIRED')}`))).toContain("KL3063");
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS().replace('RELATION "customers"', 'RELATION "customers" ONDELETE CASCADE')}`))).not.toContain("KL3063");
  });

  it("JOIN to unknown field/table fails (KL3063); bad PAGE/SEARCH/SORT fail (KL3066)", () => {
    const view = (props: string) =>
      wrap(
        `${CUSTOMERS}\n${ORDERS()}`,
        "",
      ).replace(
        "    H1 \"T\"",
        `    H1 "T"\n    DATATABLE "orders"\n        TITLE "O"\n${props}    END DATATABLE`,
      );
    expect(codes(view('        JOIN "customers.email"\n'))).toContain("KL3063");
    expect(codes(view('        JOIN "menu.name"\n'))).toContain("KL3063");
    expect(codes(view('        PAGE "0"\n'))).toContain("KL3066");
    expect(codes(view('        PAGE "9000"\n'))).toContain("KL3066");
    expect(codes(view('        SEARCH "nope"\n'))).toContain("KL3066");
    expect(codes(view('        SORT "nope desc"\n'))).toContain("KL3066");
    expect(codes(view('        SORT "created sideways"\n'))).toContain("KL3066");
    expect(codes(view('        JOIN "customers.name"\n        PAGE "25"\n        SEARCH "item"\n        SORT "total asc"\n'))).not.toContain("KL3066");
    expect(codes(view('        JOIN "customers.name"\n        PAGE "25"\n        SEARCH "item"\n        SORT "total asc"\n'))).not.toContain("KL3063");
  });

  it("OWNER and PERUSER rules fail honestly (KL3064)", () => {
    // OWNER on the GitHub backend.
    const gh = page(`ACCOUNT\n    LOGIN "github"\nEND ACCOUNT
DATA "t" GITHUB "a/b"
    FIELD "owner_id" OWNER
    FIELD "name" TEXT
END DATA
BODY
    MAIN
    H1 "T"
    END MAIN
END BODY`);
    expect(codes(gh)).toContain("KL3064");
    // Two OWNER fields.
    expect(codes(wrap(ORDERS('    FIELD "second_owner" OWNER\n')))).toContain("KL3064");
    // PERUSER without ENCRYPTED.
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS('    FIELD "note" TEXT PRIVATE PERUSER\n')}`))).toContain("KL3064");
    // PERUSER without OWNER.
    const noOwner = SB("orders", '    FIELD "note" TEXT PRIVATE ENCRYPTED PERUSER\n    FIELD "item" TEXT\n');
    expect(codes(wrap(noOwner))).toContain("KL3064");
    // PERUSER on a queue table.
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS('    SUBMIT "queue"\n    FIELD "note" TEXT PRIVATE ENCRYPTED PERUSER\n')}`))).toContain("KL3064");
    // Valid PERUSER compiles.
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS('    FIELD "note" TEXT PRIVATE ENCRYPTED PERUSER\n')}`))).not.toContain("KL3064");
  });

  it("PERMIT validation: unknown actors/roles, owner-row without OWNER, public read of PRIVATE (KL3064/KL3058)", () => {
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS('    PERMIT "READ wizard"\n')}`))).toContain("KL3064");
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS('    PERMIT "FLY owner"\n')}`))).toContain("KL3064");
    const noOwner = SB("orders", '    PERMIT "READ owner-row"\n    FIELD "item" TEXT\n');
    expect(codes(wrap(noOwner))).toContain("KL3064");
    const priv = SB("orders", '    PERMIT "READ public"\n    FIELD "secret" TEXT PRIVATE ENCRYPTED\n    FIELD "item" TEXT\n');
    expect(codes(wrap(priv))).toContain("KL3058");
    // Declared custom role works when ROLES names it.
    expect(codes(wrap(`${CUSTOMERS}\n${ORDERS('    ROLES "owner,driver"\n    PERMIT "READ driver"\n')}`))).not.toContain("KL3064");
  });

  it("FUNCTION / ON / SCHEDULE / API validation (KL3065/KL3066)", () => {
    expect(codes(wrap(ORDERS(), 'FUNCTION "x"\n    TABLE "nope"\nEND FUNCTION'))).toContain("KL3065");
    expect(codes(wrap(ORDERS(), 'FUNCTION "x"\nEND FUNCTION'))).toContain("KL3065");
    expect(codes(wrap(ORDERS(), 'FUNCTION "x"\n    TABLE "orders"\n    AUTH "sometimes"\nEND FUNCTION'))).toContain("KL3065");
    expect(codes(wrap(ORDERS(), 'FUNCTION "x"\n    TABLE "orders"\nEND FUNCTION\nON INSERT "orders" CALL "nope"'))).toContain("KL3065");
    expect(codes(wrap(ORDERS(), 'FUNCTION "x"\n    TABLE "orders"\nEND FUNCTION\nON INSERT "nope" CALL "x"'))).toContain("KL3065");
    expect(codes(wrap(ORDERS(), 'FUNCTION "x"\n    TABLE "orders"\nEND FUNCTION\nSCHEDULE "x"\n    CRON "every day"\nEND SCHEDULE'))).toContain("KL3065");
    expect(codes(wrap(ORDERS(), 'SCHEDULE "ghost"\n    CRON "0 8 * * *"\nEND SCHEDULE'))).toContain("KL3065");
    expect(codes(wrap(ORDERS(), 'API "nope" PUBLIC'))).toContain("KL3066");
    expect(codes(wrap(ORDERS(), 'API "orders" PUBLIC\nAPI "orders" AUTHENTICATED'))).toContain("KL3066");
    // API on a GitHub table: no REST surface to publish.
    const ghApi = page(`ACCOUNT\n    LOGIN "github"\nEND ACCOUNT
DATA "t" GITHUB "a/b"
    FIELD "name" TEXT
END DATA
API "t" PUBLIC
BODY
    MAIN
    H1 "T"
    END MAIN
END BODY`);
    expect(codes(ghApi)).toContain("KL3066");
  });

  it("tampering with a FUNCTION declaration in the config fails verification", () => {
    const html = compile(FULL).html as string;
    const tampered = html.replace('"name":"order-confirmation"', '"name":"evil-function"');
    const report = verifyDocument(tampered);
    expect(report.ok).toBe(false);
    expect(report.claims.find((c) => c.name === "data-schema")?.ok).toBe(false);
  });
});

describe("Full-stack SQL generation", () => {
  const { ast } = parse(DEMO);
  const tables = extractDataSchema(ast?.page as never);
  const extras = {
    functions: extractFunctions(ast?.page as never),
    triggers: extractTriggers(ast?.page as never),
    schedules: extractSchedules(ast?.page as never),
    apis: extractApis(ast?.page as never),
  };
  const sql = generateMigration(tables, ast?.page?.actions ?? [], extras);

  it("relations become foreign keys with RESTRICT default; OWNER defaults to auth.uid()", () => {
    expect(sql).toContain('foreign key ("customer_id") references public."customers" (id) on delete restrict');
    expect(sql).toContain('"owner_id" uuid references auth.users (id) on delete set null default auth.uid()');
    expect(sql).toContain('"customer_id" uuid');
  });

  it("PERMIT matrix compiles to owner-row + role policies; queue submit survives", () => {
    expect(sql).toContain('create policy "kelik orders owner-row read" on public."orders" for select to authenticated using ("owner_id" = auth.uid())');
    expect(sql).toContain('create policy "kelik orders owner-row insert" on public."orders" for insert to authenticated with check ("owner_id" = auth.uid() and status = \'pending\')');
    expect(sql).toContain('create policy "kelik orders owner-row update"');
    expect(sql).toContain(`public.kelik_role() in ('owner', 'staff', 'kitchen')`);
    expect(sql).toContain('create policy "kelik orders owner delete"');
    expect(sql).toContain('create policy "kelik orders public submit" on public."orders" for insert to anon, authenticated with check (status = \'pending\' and "owner_id" is not distinct from auth.uid())');
    // Profiles carry the declared customer role.
    expect(sql).toContain("check (role in ('owner', 'staff', 'kitchen', 'customer'))");
  });

  it("indexes cover relations, owner, status and view query fields", () => {
    expect(sql).toContain('create index if not exists "kelik_orders_customer_id_idx" on public."orders" ("customer_id")');
    expect(sql).toContain('create index if not exists "kelik_orders_owner_id_idx"');
    expect(sql).toContain('create index if not exists "kelik_orders_status_idx"');
    expect(sql).toContain('create index if not exists "kelik_orders_item_idx"');
    expect(sql).toContain('create index if not exists "kelik_customers_name_idx"');
  });

  it("triggers post to the Edge Function; schedules register pg_cron jobs", () => {
    expect(sql).toContain("supabase_functions.http_request('https://your-ref.supabase.co/functions/v1/kelik-order-confirmation'");
    expect(sql).toContain('create trigger kelik_trg_orders_insert_order_confirmation after insert on public."orders"');
    expect(sql).toContain("create extension if not exists pg_cron;");
    expect(sql).toContain("cron.schedule('kelik-daily-report', '0 8 * * *'");
    expect(sql).toContain("<SERVICE_ROLE_KEY>");
    // The placeholder is marked; no real secret is ever generated.
    expect(sql).not.toMatch(/sb_secret_|service_role[^<]/);
  });

  it("PUBLIC API generates a column-restricted view without PRIVATE columns", () => {
    expect(sql).toContain('create or replace view public."kelik_api_menu" with (security_barrier = true) as select "id", "created_at", "updated_at", "name", "price", "stock", "category" from public."menu"');
    expect(sql).toContain('grant select on public."kelik_api_menu" to anon, authenticated');
    // orders is AUTHENTICATED: no public view for it.
    expect(sql).not.toContain("kelik_api_orders");
  });

  it("permitPolicies: public read/write actors map to anon policies", () => {
    const { ast: a2 } = parse(
      page(`ACCOUNT\n    LOGIN "supabase"\nEND ACCOUNT\n${SB("notes", '    PERMIT "READ public"\n    PERMIT "WRITE authenticated"\n    PERMIT "DELETE owner-row"\n    FIELD "owner_id" OWNER\n    FIELD "text" TEXT\n')}\nBODY\n    MAIN\n    H1 "T"\n    END MAIN\nEND BODY`),
    );
    const notes = extractDataSchema(a2?.page as never).find((t) => t.name === "notes");
    const policies = permitPolicies(notes as never).join("\n");
    expect(policies).toContain('for select to anon, authenticated using (true)');
    expect(policies).toContain('for insert to authenticated with check ("owner_id" is not distinct from auth.uid())');
    expect(policies).toContain('for delete to authenticated using ("owner_id" = auth.uid())');
  });

  it("migration is deterministic", () => {
    expect(generateMigration(tables, ast?.page?.actions ?? [], extras)).toBe(sql);
  });
});

describe("Function scaffolds + API docs", () => {
  const { ast } = parse(DEMO);
  const tables = extractDataSchema(ast?.page as never);
  const fns = extractFunctions(ast?.page as never);

  it("scaffold carries typed rows, auth check, FIELD validation and a marked TODO", () => {
    const orders = tables.find((t) => t.name === "orders");
    const scaffold = edgeFunctionScaffold(fns[0] as never, orders);
    expect(scaffold).toContain("export interface OrdersRow");
    expect(scaffold).toContain("customer_id: string | null");
    expect(scaffold).toContain("supabase.auth.getUser");
    expect(scaffold).toContain('"sign-in required"');
    expect(scaffold).toContain("Item is required");
    expect(scaffold).toContain("must be a customers record id");
    expect(scaffold).toContain("TODO (order-confirmation)");
    expect(scaffold).toContain("supabase functions deploy kelik-order-confirmation");
    // OWNER is excluded from client validation (DB fills it).
    expect(scaffold).not.toContain("Owner id is required");
  });

  it("API.md documents endpoints, joins, pagination and rate limits", () => {
    const doc = apiDoc(tables, extractApis(ast?.page as never), "https://your-ref.supabase.co");
    expect(doc).toContain("/rest/v1/kelik_api_menu?select=*&order=created_at.desc&limit=50");
    expect(doc).toContain("/rest/v1/orders?select=*");
    expect(doc).toContain("select=*,customers(name)");
    expect(doc).toContain("Prefer: count=exact");
    expect(doc).toContain("free tier");
    expect(doc).toContain("Never use the service_role secret key");
    // PRIVATE columns never listed for the public view.
    expect(doc).not.toContain("kelik_api_orders");
  });
});

describe("kelik db create (full-stack outputs)", () => {
  it("writes migration, function scaffolds, API.md and an honest guide", async () => {
    const { main } = await import("../src/cli.js");
    const dir = mkdtempSync(join(tmpdir(), "kelik-fullstack-"));
    const { writeFileSync } = await import("node:fs");
    writeFileSync(join(dir, "main.kelik"), DEMO, "utf8");
    const out: string[] = [];
    const origWrite = process.stdout.write.bind(process.stdout);
    const origCwd = process.cwd();
    process.chdir(dir);
    process.stdout.write = ((chunk: string) => {
      out.push(String(chunk));
      return true;
    }) as never;
    try {
      const code = await main(["db", "create", "--backend", "supabase", "--json"]);
      expect(code).toBe(0);
    } finally {
      process.stdout.write = origWrite;
      process.chdir(origCwd);
    }
    const report = JSON.parse(out.join("")) as { functions: string[]; apiDoc?: string; migration: string };
    expect(report.functions).toEqual([
      join("supabase", "functions", "kelik-order-confirmation", "index.ts"),
      join("supabase", "functions", "kelik-daily-report", "index.ts"),
    ]);
    expect(report.apiDoc).toBe(join("supabase", "API.md"));
    expect(existsSync(join(dir, report.migration))).toBe(true);
    expect(existsSync(join(dir, "supabase", "functions", "kelik-daily-report", "index.ts"))).toBe(true);
    const guide = readFileSync(join(dir, "supabase", "KELIK-SETUP.md"), "utf8");
    expect(guide).toContain("supabase functions deploy kelik-order-confirmation");
    expect(guide).toContain("pg_net");
    expect(guide).toContain("pg_cron");
    expect(guide).toContain("API.md");
    const migrations = readdirSync(join(dir, "supabase", "migrations"));
    expect(migrations).toHaveLength(1);
    const migration = readFileSync(join(dir, "supabase", "migrations", migrations[0] as string), "utf8");
    expect(migration).toContain("kelik_trg_orders_insert_order_confirmation");
  }, 120000);
});

/* ------------------------------------------------------------------ */
/* Runtime end-to-end: join display + ownership isolation + paging     */
/* ------------------------------------------------------------------ */

describe("Full-stack runtime end-to-end (mock)", () => {
  let mock: MockSupabase;
  let server: Server;
  let browser: { close: () => Promise<void> } | null = null;
  let pageHandle: {
    goto: (url: string) => Promise<unknown>;
    evaluate: <T>(fn: string) => Promise<T>;
    waitForFunction: (fn: string, arg?: unknown, opts?: { timeout?: number }) => Promise<unknown>;
  } | null = null;

  const CUSTOMER_A = "44444444-4444-4444-8444-444444444444";
  const CUSTOMER_B = "55555555-5555-4555-8555-555555555555";

  beforeAll(async () => {
    const customers = [
      { id: "c1111111-1111-4111-8111-111111111111", name: "Ayesha Khan", phone: "07700 900123" },
      { id: "c2222222-2222-4222-8222-222222222222", name: "Bilal Ahmed", phone: "07700 900456" },
    ];
    const orders: Record<string, unknown>[] = [];
    for (let i = 1; i <= 12; i++) {
      orders.push({
        customer_id: i % 2 === 0 ? customers[1]?.id : customers[0]?.id,
        owner_id: i <= 6 ? CUSTOMER_A : CUSTOMER_B,
        name: "sealed-placeholder",
        phone: "",
        item: i === 3 ? "Special Biryani" : `Dish ${i}`,
        quantity: 1,
        total: 10 + i,
        status: "pending",
        // Staggered timestamps so SORT "created desc" is deterministic.
        created_at: new Date(Date.UTC(2026, 0, i)).toISOString(),
      });
    }
    mock = await startMockSupabase({
      seed: {
        menu: [{ name: "Margherita", price: 12.5, stock: 3, category: "Mains" }],
        customers,
        orders,
      },
      ownerTables: { orders: "owner_id" },
      relations: { orders: { customer_id: "customers" } },
      publicTables: ["kelik_api_menu"],
    });
    const source = DEMO.replaceAll("https://your-ref.supabase.co", mock.url).replaceAll(
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIn0.demo-anon-key",
      mock.anonKey,
    );
    const result = compile(source);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const html = result.html as string;
    server = createServer((_req, res) => {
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
    const dirName = readdirSync(cache).filter((d) => d.startsWith("chromium-")).sort().at(-1);
    const exe = `${cache}/${dirName}/chrome-linux64/chrome`;
    const launched = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
    browser = launched as never;
    const context = await launched.newContext();
    pageHandle = (await context.newPage()) as never;
    await pageHandle.goto(base);
    await pageHandle.evaluate("window.KelikSupabase.ready.then(function () { return true; })");
  }, 60000);

  afterAll(async () => {
    await browser?.close();
    server?.close();
    await mock?.close();
  });

  const myOrdersText = (p: NonNullable<typeof pageHandle>) =>
    p.evaluate<string>(
      "Array.prototype.filter.call(document.querySelectorAll('[data-kelik-table=\"orders\"]'), function (s) { return s.querySelector('h2') && s.querySelector('h2').textContent === 'My orders'; })[0].innerText",
    );

  it("customer A sees only their own orders; customer B's stay invisible", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    const signed = await p.evaluate<{ signedIn: boolean; role: string | null }>(
      "window.KelikSupabase.signIn('customer-a@demo.test', 'customer-a-pass')",
    );
    expect(signed.role).toBe("customer");
    await p.waitForFunction(
      "window.KelikSupabase.getRecords('orders').length === 6",
      undefined,
      { timeout: 10000 },
    );
    const text = await myOrdersText(p);
    expect(text).toContain("Dish 1");
    expect(text).toContain("Special Biryani");
    expect(text).not.toContain("Dish 7");
    expect(text).not.toContain("Dish 12");
    // Owner column renders "You" for the signed-in customer.
    expect(text).toContain("You");
  }, 30000);

  it("join display: the customer name joins in from the customers table", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    const text = await myOrdersText(p);
    // Orders 1,3,5 link to Ayesha; 2,4,6 to Bilal — joined names show.
    expect(text).toContain("Ayesha Khan");
    expect(text).toContain("Bilal Ahmed");
    expect(text).toContain("Customer name");
  }, 30000);

  it("owner sees every order with joined name + phone; pagination pages server-side", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    await p.evaluate("window.KelikSupabase.signOut()");
    const signed = await p.evaluate<{ role: string | null }>(
      "window.KelikSupabase.signIn('owner@demo.test', 'owner-pass')",
    );
    expect(signed.role).toBe("owner");
    await p.waitForFunction(
      "window.KelikSupabase.getRecords('orders').length === 12",
      undefined,
      { timeout: 10000 },
    );
    const board = () =>
      p.evaluate<string>(
        "Array.prototype.filter.call(document.querySelectorAll('[data-kelik-table=\"orders\"]'), function (s) { return s.querySelector('h2') && s.querySelector('h2').textContent === 'Waiting for approval'; })[0].innerText",
      );
    await p.waitForFunction(
      "document.body.innerText.includes('Page 1 of 2 (12 records)')",
      undefined,
      { timeout: 10000 },
    );
    let text = await board();
    expect(text).toContain("07700 900123");
    expect(text).toContain("Customer phone");
    expect(text).toContain("Page 1 of 2 (12 records)");
    // Page 1 holds 10 rows (PAGE "10"), newest first: Dish 12 leads,
    // Dish 2 (second oldest) waits on page 2.
    expect(text).toContain("Dish 12");
    expect(text).not.toContain("Dish 2\t");
    await p.evaluate(
      "Array.prototype.filter.call(document.querySelectorAll('[data-kelik-table=\"orders\"]'), function (s) { return s.querySelector('h2') && s.querySelector('h2').textContent === 'Waiting for approval'; })[0].querySelectorAll('.kd-pager button')[1].click()",
    );
    await p.waitForFunction(
      "document.body.innerText.includes('Page 2 of 2 (12 records)')",
      undefined,
      { timeout: 10000 },
    );
    text = await board();
    expect(text).toContain("Dish 1\t");
    expect(text).toContain("Dish 2\t");
  }, 30000);

  it("server-side search narrows the board to matching rows", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    await p.evaluate(
      "var s = Array.prototype.filter.call(document.querySelectorAll('[data-kelik-table=\"orders\"]'), function (x) { return x.querySelector('h2') && x.querySelector('h2').textContent === 'Waiting for approval'; })[0]; var input = s.querySelector('.kd-search input'); input.value = 'Biryani'; input.dispatchEvent(new Event('input', { bubbles: true }));",
    );
    await p.waitForFunction(
      "document.body.innerText.includes('Page 1 of 1 (1 records)')",
      undefined,
      { timeout: 10000 },
    );
    const text = await p.evaluate<string>(
      "Array.prototype.filter.call(document.querySelectorAll('[data-kelik-table=\"orders\"]'), function (s) { return s.querySelector('h2') && s.querySelector('h2').textContent === 'Waiting for approval'; })[0].innerText",
    );
    expect(text).toContain("Special Biryani");
    expect(text).toContain("Ayesha Khan");
  }, 30000);

  it("relation picker lists customers; choosing one stores the foreign key", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    await p.waitForFunction(
      "document.querySelector('select[data-kelik-relation=\"customers\"]') && document.querySelector('select[data-kelik-relation=\"customers\"]').options.length >= 3",
      undefined,
      { timeout: 10000 },
    );
    const labels = await p.evaluate<string[]>(
      "Array.prototype.map.call(document.querySelector('select[data-kelik-relation=\"customers\"]').options, function (o) { return o.textContent; })",
    );
    expect(labels).toContain("Ayesha Khan");
    const created = await p.evaluate<{ customer_id?: string }>(
      "window.KelikSupabase.insertRecord('orders', { customer_id: 'c2222222-2222-4222-8222-222222222222', name: 'Walk-in', phone: '', item: 'Dish 99', quantity: 1, total: 5 })",
    );
    expect(created.customer_id).toBe("c2222222-2222-4222-8222-222222222222");
    // The signed-in owner's id fills owner_id via the column default.
    const stored = (mock.tables.get("orders") ?? []).find((r) => r.item === "Dish 99");
    expect(stored?.owner_id).toBe("11111111-1111-4111-8111-111111111111");
  }, 30000);
});
