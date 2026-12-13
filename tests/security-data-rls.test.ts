/**
 * Security audit part B (crypto/data/RLS/credentials) — adversarial
 * tests for the holes fixed in that pass:
 *
 * - service-role key detection that survives whitespace wrapping
 *   and reads the JWT payload claim (not a header-shaped regex)
 * - Supabase RLS WITH CHECK pinning (owner_id = auth.uid(), queue
 *   status stays pending for non-staff), profiles recursion,
 *   API-view queue filtering, ACTION RPC role/qty gates
 * - SQL identifier allowlists + seed-literal validation
 * - PR submission id-collision refusal (private overwrite)
 * - key disposal, seal-key memory-only storage, X25519 refusal UX
 * - SQL API: server-side role re-check, CORS origin pinning,
 *   sort-by-private oracle, body cap, submission rate limit
 * - secrets file: malformed refusal, pending seal-key staging
 */

import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import {
  extractDataSchema,
  isSupabaseSecretKey,
  jwtRoleClaim,
  type DataRecord,
  type DataTableSchema,
} from "../src/data/schema.js";
import { deriveDataKeys, encryptFieldV2, decryptFieldAny } from "../src/data/crypto.js";
import { GitHubClient, createSubmissionPr, writeTableFile } from "../src/data/github.js";
import { buildDataRuntime } from "../src/data/runtime.js";
import { apiViewSql, generateMigration, generateSeedSql, pgIdent } from "../src/data/supabase/sql.js";
import { edgeFunctionScaffold } from "../src/data/supabase/functions.js";
import { buildSupabaseRuntime } from "../src/data/supabase/runtime.js";
import { buildSqlRuntime } from "../src/data/sql/runtime.js";
import { generateSqlApiCore, sqlApiConfig } from "../src/data/sql/api-template.js";
import { generateSeedSql as generateSqlSeed, sqlIdent, sqlPrefix } from "../src/data/sql/sqlgen.js";
import {
  getSealKeyPair,
  pendingSealKeySlot,
  promotePendingSealKeyPair,
  storeSealKeyPair,
} from "../src/data/secrets.js";
import { parseProjectJson } from "../src/project.js";
import { createMockSql } from "./mock-sql.js";
import { startMockGitHub } from "./mock-github.js";
import { fakeJwt, MOCK_ANON_KEY, MOCK_SERVICE_KEY } from "./mock-supabase.js";

const SECRET = "test-secret-that-is-long-enough-123456";

function wrapKey(key: string): string {
  // Insert whitespace/newlines the way a wrapped paste would.
  return `${key.slice(0, 12)} \n ${key.slice(12, 30)}\t${key.slice(30)}`;
}

describe("service-role key detection (JWT claim, whitespace-tolerant)", () => {
  it("detects a whitespace-wrapped service_role JWT", () => {
    expect(isSupabaseSecretKey(wrapKey(MOCK_SERVICE_KEY))).toBe(true);
    expect(jwtRoleClaim(wrapKey(MOCK_SERVICE_KEY))).toBe("service_role");
  });

  it("detects a wrapped sb_secret_ key", () => {
    expect(isSupabaseSecretKey("sb_secret_0123 456789abcdef")).toBe(true);
    expect(isSupabaseSecretKey("sb_secret_\n0123456789abcdef")).toBe(true);
  });

  it("reads the role claim regardless of payload key order", () => {
    const jwt = fakeJwt("service_role", { aud: "authenticated" });
    expect(jwtRoleClaim(jwt)).toBe("service_role");
    // aud first, role later (fakeJwt puts role first; build manually)
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const reordered = `${b64({ alg: "HS256" })}.${b64({ aud: "authenticated", role: "service_role" })}.signature-part`;
    expect(isSupabaseSecretKey(reordered)).toBe(true);
  });

  it("does not flag anon/publishable keys", () => {
    expect(isSupabaseSecretKey(MOCK_ANON_KEY)).toBe(false);
    expect(isSupabaseSecretKey(wrapKey(MOCK_ANON_KEY))).toBe(false);
    expect(isSupabaseSecretKey("sb_publishable_0123456789abcdef")).toBe(false);
    expect(jwtRoleClaim("not-a-jwt")).toBeNull();
  });

  it("compiler rejects a wrapped service key in ANONKEY (KL3030)", () => {
    const source = `PAGE "T"
HEAD
    TITLE "T"
    DESCRIPTION "D"
    LANGUAGE "English"
END HEAD
ACCOUNT
    LOGIN "supabase"
END ACCOUNT
DATA "orders" SUPABASE "https://demo-ref.supabase.co"
    ANONKEY "${MOCK_SERVICE_KEY.slice(0, 20)} ${MOCK_SERVICE_KEY.slice(20)}"
    SUBMIT "queue"
    FIELD "item" TEXT REQUIRED
END DATA
BODY
    MAIN
    H1 "T"
    END MAIN
END BODY
END PAGE
`;
    expect(compile(source).diagnostics.map((d) => d.code)).toContain("KL3030");
  });

  it("compiler rejects an authenticated-role JWT as ANONKEY (KL3057)", () => {
    const source = `PAGE "T"
HEAD
    TITLE "T"
    DESCRIPTION "D"
    LANGUAGE "English"
END HEAD
ACCOUNT
    LOGIN "supabase"
END ACCOUNT
DATA "orders" SUPABASE "https://demo-ref.supabase.co"
    ANONKEY "${fakeJwt("authenticated")}"
    SUBMIT "queue"
    FIELD "item" TEXT REQUIRED
END DATA
BODY
    MAIN
    H1 "T"
    END MAIN
END BODY
END PAGE
`;
    expect(compile(source).diagnostics.map((d) => d.code)).toContain("KL3057");
  });

  it("kelik.json supabase/live anonKey service keys are refused (KL3140)", () => {
    const wrapped = wrapKey(MOCK_SERVICE_KEY);
    const a = parseProjectJson(JSON.stringify({ supabase: { url: "https://x.supabase.co", anonKey: wrapped } }));
    expect(a.diagnostics.map((d) => d.code)).toContain("KL3140");
    expect(a.project.supabase).toBeNull();
    const b = parseProjectJson(
      JSON.stringify({ live: { backend: "supabase", url: "https://x.supabase.co/rest/v1/menu", anonKey: MOCK_SERVICE_KEY } }),
    );
    expect(b.diagnostics.map((d) => d.code)).toContain("KL3140");
    const ok = parseProjectJson(JSON.stringify({ supabase: { url: "https://x.supabase.co", anonKey: MOCK_ANON_KEY } }));
    expect(ok.diagnostics.map((d) => d.code)).not.toContain("KL3140");
    expect(ok.project.supabase?.anonKey).toBe(MOCK_ANON_KEY);
  });
});

const FULLSTACK_PAGE = `PAGE "Shop"
HEAD
    TITLE "Shop"
    DESCRIPTION "D"
    LANGUAGE "English"
END HEAD
ACCOUNT
    LOGIN "supabase"
END ACCOUNT
DATA "menu" SUPABASE "https://demo-ref.supabase.co"
    ANONKEY "${MOCK_ANON_KEY}"
    PUBLIC TRUE
    FIELD "name" TEXT REQUIRED
    FIELD "price" MONEY REQUIRED
    FIELD "stock" NUMBER REQUIRED
END DATA
DATA "orders" SUPABASE "https://demo-ref.supabase.co"
    ANONKEY "${MOCK_ANON_KEY}"
    SEALKEY "8QUYgECXu8OFOSyLW+YzLzWPkrhw3cN8J7exuEFRKi0="
    SUBMIT "queue"
    ROLES "owner,staff,customer"
    PERMIT "READ owner-row,staff"
    PERMIT "WRITE owner-row"
    FIELD "name" TEXT PRIVATE ENCRYPTED REQUIRED
    FIELD "item" TEXT REQUIRED
    FIELD "total" MONEY REQUIRED
    FIELD "owner_id" OWNER
END DATA
ACTION "sell-item"
    TABLE "menu"
    DECREMENT "stock"
    INSERT "orders"
END ACTION
BODY
    MAIN
    H1 "Shop"
    END MAIN
END BODY
END PAGE
`;

function tablesFrom(source: string): DataTableSchema[] {
  const { ast, diagnostics } = parse(source);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return extractDataSchema(ast?.page as never);
}

describe("Supabase RLS generation", () => {
  const parsed = parse(FULLSTACK_PAGE);
  const sql = generateMigration(tablesFrom(FULLSTACK_PAGE), parsed.ast?.page?.actions ?? []);

  it("owner-row insert/update pins owner to auth.uid() and queue status to pending", () => {
    // A customer must not insert a row owned by someone else, nor
    // self-approve a queue submission by setting status directly.
    expect(sql).toContain(
      `create policy "kelik orders owner-row insert" on public."orders" for insert to authenticated with check ("owner_id" = auth.uid() and status = 'pending');`,
    );
    expect(sql).toContain(
      `create policy "kelik orders owner-row update" on public."orders" for update to authenticated using ("owner_id" = auth.uid()) with check ("owner_id" = auth.uid() and status = 'pending');`,
    );
  });

  it("queue public submit pins status pending and owner null-or-self", () => {
    expect(sql).toContain(`status = 'pending' and "owner_id" is not distinct from auth.uid()`);
  });

  it("profiles owner policy uses kelik_role() (no self-recursion)", () => {
    expect(sql).toContain("using (public.kelik_role() = 'owner')\n  with check (public.kelik_role() = 'owner')");
    expect(sql).not.toContain(`exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner')`);
    // kelik_role is defined before the profiles policies use it.
    expect(sql.indexOf("create or replace function public.kelik_role()")).toBeLessThan(
      sql.indexOf(`create policy "kelik profiles owner manage"`),
    );
  });

  it("API view filters queue rows to approved/paid and is security_barrier", () => {
    const orders = tablesFrom(FULLSTACK_PAGE).find((t) => t.name === "orders") as DataTableSchema;
    const view = apiViewSql(orders);
    expect(view).toContain("with (security_barrier = true) as");
    expect(view).toContain(`where "status" in ('approved', 'paid')`);
    // Private/encrypted column never in the view select list.
    expect(view).not.toContain('"name"');
    expect(view).toContain('"item"');
  });

  it("ACTION RPC requires a write role and a positive quantity", () => {
    expect(sql).toContain("if p_qty is null or p_qty <= 0 then");
    expect(sql).toContain("public.kelik_role() in ('owner', 'staff', 'kitchen')");
  });

  it("identifier allowlist refuses quote/semicolon injection", () => {
    expect(() => pgIdent('orders"; drop table profiles; --')).toThrow(/invalid SQL identifier/);
    expect(() => pgIdent("a b")).toThrow();
    expect(pgIdent("orders")).toBe("orders");
    expect(() => sqlIdent("x`; drop table users; --", "mysql")).toThrow(/invalid SQL identifier/);
    expect(() => sqlPrefix('x";drop')).toThrow(/invalid SQL table prefix/);
    expect(sqlPrefix("shop_")).toBe("shop_");
    expect(() => sqlApiConfig([], 'bad";prefix')).toThrow();
  });

  it("seed literals refuse non-numeric NUMBER/MONEY and non-boolean BOOL", () => {
    const tables = tablesFrom(FULLSTACK_PAGE);
    const seed = (fields: Record<string, unknown>) =>
      new Map<string, DataRecord[]>([
        ["menu", [{ id: "s1", created: "2026-12-10T00:00:00.000Z", updated: "2026-12-10T00:00:00.000Z", rev: 0, fields }]],
      ]);
    expect(() => generateSeedSql(tables, seed({ name: "x", price: "1); drop table menu; --", stock: 1 }))).toThrow(
      /not a number/,
    );
    expect(() => generateSqlSeed(tables, seed({ name: "x", price: "1 OR 1=1", stock: 1 }), "mysql")).toThrow(
      /not a number/,
    );
    expect(generateSeedSql(tables, seed({ name: "x", price: "12.50", stock: 3 }))).toContain("12.5");
  });

  it("edge scaffold: timing-safe key compare, profile role, body cap", () => {
    const tables = tablesFrom(FULLSTACK_PAGE);
    const fn = { name: "notify", table: "orders", auth: "required" as const };
    const code = edgeFunctionScaffold(fn, tables.find((t) => t.name === "orders") as DataTableSchema);
    expect(code).toContain("timingSafeEqual(bearer, serviceRoleKey)");
    expect(code).toContain('.from("profiles")');
    expect(code).toContain("request body too large");
    expect(code).toContain("bypasses row-level security");
  });
});

describe("Kelik Data crypto disposal + runtime hygiene", () => {
  it("dispose() zeroes the retained password; legacy derivation then refuses", async () => {
    const keys = await deriveDataKeys("correct horse battery", "owner/repo");
    const enc = await encryptFieldV2(keys, { repo: "owner/repo", table: "t", recordId: "r1", field: "name" }, "Ayesha");
    keys.dispose?.();
    await expect(keys.legacyKey()).rejects.toThrow(/disposed/);
    // Field key itself is a non-extractable CryptoKey; disposal
    // drops the password material, not already-derived keys.
    expect(await decryptFieldAny(keys, { repo: "owner/repo", table: "t", recordId: "r1", field: "name" }, enc)).toBe(
      "Ayesha",
    );
  });

  it("runtimes never persist the seal private key; X25519 refusal is honest", () => {
    const sb = buildSupabaseRuntime();
    expect(sb).not.toContain('localStorage.setItem("kelik-sb-sealkey"');
    expect(sb).toContain('localStorage.removeItem("kelik-sb-sealkey")');
    expect(sb).toContain("cannot seal private fields (WebCrypto X25519 is unavailable)");
    expect(sb).toContain("does not match the SEALKEY published");
    const sqlRuntime = buildSqlRuntime();
    expect(sqlRuntime).not.toContain('localStorage.setItem("kelik-sql-sealkey"');
    expect(sqlRuntime).toContain('localStorage.removeItem("kelik-sql-sealkey")');
    expect(sqlRuntime).toContain("cannot seal private fields (WebCrypto X25519 is unavailable)");
    const gh = buildDataRuntime();
    // Sign-in verifies the seal key before committing the session.
    expect(gh.indexOf("staged.sealPriv[repo] = provided")).toBeLessThan(gh.indexOf("S.sealPriv = staged.sealPriv"));
    // Ephemeral seal keys are non-extractable in every runtime.
    for (const runtime of [gh, sb, sqlRuntime]) {
      expect(runtime).not.toContain('generateKey({ name: "X25519" }, true');
    }
  });

  it("PR submission cannot overwrite an existing record id", async () => {
    const mock = await startMockGitHub();
    try {
      const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
      await client.createRepo("orders-db", { private: true });
      const table: DataTableSchema = {
        name: "orders",
        repo: "GitZayn/orders-db",
        visibility: "private",
        submit: "pr",
        fields: [
          { name: "name", type: "TEXT", private: true, required: true },
          { name: "item", type: "TEXT", private: false, required: false },
        ],
      };
      const existing: DataRecord = {
        id: "r1",
        created: "2026-12-10T00:00:00.000Z",
        updated: "2026-12-10T00:00:00.000Z",
        rev: 1,
        fields: { name: { k: "aes-gcm", v: 2, iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAA==" }, item: "Sofa" },
      };
      await writeTableFile(client, table, [existing]);
      const attack: DataRecord = {
        ...existing,
        rev: 999,
        updated: "2026-12-11T00:00:00.000Z",
        fields: { name: { k: "sealed", v: 2, epk: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAA==" }, item: "Free" },
      };
      await expect(createSubmissionPr(client, table, attack)).rejects.toThrow(/already exists/);
    } finally {
      await mock.close();
    }
  });

  it("secrets file: malformed JSON is never overwritten; pending slot promotes", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-secrets-"));
    writeFileSync(path.join(dir, ".kelik-secrets.json"), "{not json", "utf8");
    expect(() =>
      storeSealKeyPair(dir, "owner/repo", { publicKey: Buffer.alloc(32, 1).toString("base64"), privateKey: Buffer.alloc(32, 2).toString("base64") }),
    ).toThrow(/not valid JSON/);
    expect(readFileSync(path.join(dir, ".kelik-secrets.json"), "utf8")).toBe("{not json");

    const dir2 = mkdtempSync(path.join(tmpdir(), "kelik-secrets-"));
    storeSealKeyPair(dir2, "owner/repo", { publicKey: Buffer.alloc(32, 3).toString("base64"), privateKey: Buffer.alloc(32, 4).toString("base64") });
    storeSealKeyPair(dir2, pendingSealKeySlot("owner/repo"), { publicKey: Buffer.alloc(32, 5).toString("base64"), privateKey: Buffer.alloc(32, 6).toString("base64") });
    // Before promotion the current pair is untouched.
    expect(getSealKeyPair(dir2, "owner/repo")?.publicKey).toBe(Buffer.alloc(32, 3).toString("base64"));
    promotePendingSealKeyPair(dir2, "owner/repo");
    expect(getSealKeyPair(dir2, "owner/repo")?.publicKey).toBe(Buffer.alloc(32, 5).toString("base64"));
    expect(getSealKeyPair(dir2, pendingSealKeySlot("owner/repo"))).toBeNull();
    // .gitignore entry exists before/without manual steps.
    expect(readFileSync(path.join(dir2, ".gitignore"), "utf8")).toContain(".kelik-secrets.json");
  });
});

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
    END MAIN
END BODY
END PAGE
`;

async function loadHandler(options?: { allowedOrigin?: string }) {
  const mock = createMockSql({
    users: [
      { id: "u-owner", email: "owner@example.com", password: "owner-pass", role: "owner" },
      { id: "u-cust", email: "cust@example.com", password: "cust-pass", role: "customer" },
    ],
    seed: {
      menu: [{ name: "Margherita", price: 12.5 }],
      orders: [{ name: "Ayesha", item: "Sofa", total: 100, status: "approved" }],
    },
  });
  const core = generateSqlApiCore(tablesFrom(MYSQL_PAGE), "mysql");
  const mod = (await import(`data:text/javascript,${encodeURIComponent(core)}`)) as {
    createKelikSqlApi: (o: unknown) => (req: Request) => Promise<Response>;
  };
  const handler = mod.createKelikSqlApi({ query: mock.query, secret: SECRET, ...options });
  return { mock, handler };
}

async function call(
  handler: (req: Request) => Promise<Response>,
  method: string,
  pathName: string,
  options?: { body?: unknown; token?: string; headers?: Record<string, string>; rawBody?: string },
): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
  const res = await handler(
    new Request(`https://api.test${pathName}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options?.headers ?? {}),
      },
      body: options?.rawBody ?? (options?.body !== undefined ? JSON.stringify(options.body) : undefined),
    }),
  );
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    /* non-JSON */
  }
  return { status: res.status, body, headers: res.headers };
}

async function login(handler: (req: Request) => Promise<Response>, email: string, password: string): Promise<string> {
  const res = await call(handler, "POST", "/auth/login", { body: { email, password } });
  expect(res.status).toBe(200);
  return (res.body as { token: string }).token;
}

describe("generated SQL API hardening", () => {
  it("role is re-read from the database: demotion applies before token expiry", async () => {
    const { mock, handler } = await loadHandler();
    const token = await login(handler, "owner@example.com", "owner-pass");
    expect((await call(handler, "GET", "/tables/orders", { token })).status).toBe(200);
    // Demote in the DB; the still-valid token must lose staff access.
    const user = mock.users.find((u) => u.email === "owner@example.com") as { role: string };
    user.role = "customer";
    expect((await call(handler, "GET", "/tables/orders", { token })).status).toBe(403);
    // Deletion revokes entirely.
    mock.users.splice(mock.users.findIndex((u) => u.email === "owner@example.com"), 1);
    expect((await call(handler, "GET", "/tables/orders", { token })).status).toBe(401);
  });

  it("a token without sub/email claims is refused (no staff default)", async () => {
    const { handler } = await loadHandler();
    // Forge with the real secret but no identity claims: even a
    // correctly-signed claimless token must not become "staff".
    const { createHmac } = await import("node:crypto");
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const head = b64({ alg: "HS256", typ: "JWT" });
    const payload = b64({ exp: Math.floor(Date.now() / 1000) + 3600 });
    const sig = createHmac("sha256", SECRET).update(`${head}.${payload}`).digest("base64url");
    const res = await call(handler, "GET", "/tables/orders", { token: `${head}.${payload}.${sig}` });
    expect(res.status).toBe(401);
  });

  it("CORS reflects only the configured origin", async () => {
    const { handler } = await loadHandler({ allowedOrigin: "https://shop.example.com" });
    const evil = await call(handler, "GET", "/health", { headers: { Origin: "https://evil.example.com" } });
    expect(evil.headers.get("access-control-allow-origin")).toBe("https://shop.example.com");
    const good = await call(handler, "GET", "/health", { headers: { Origin: "https://shop.example.com" } });
    expect(good.headers.get("access-control-allow-origin")).toBe("https://shop.example.com");
    // Health does not enumerate tables.
    expect(evil.body.tables).toBeUndefined();
  });

  it("anonymous sort by a PRIVATE field is refused (ordering oracle)", async () => {
    const { handler } = await loadHandler();
    const res = await call(handler, "GET", "/tables/menu?sort=name");
    expect(res.status).toBe(200); // name is public on menu
    const token = await login(handler, "cust@example.com", "cust-pass");
    const priv = await call(handler, "GET", "/tables/orders?sort=name", { token });
    expect([400, 403]).toContain(priv.status);
  });

  it("oversized bodies are refused by actual size, not just the header", async () => {
    const { handler } = await loadHandler();
    const big = JSON.stringify({ mode: "queue", fields: { name: "x".repeat(70000), item: "Sofa", total: 1 } });
    const res = await call(handler, "POST", "/tables/orders", { rawBody: big });
    expect(res.status).toBe(413);
  });

  it("anonymous queue submissions are rate limited", async () => {
    const { handler } = await loadHandler();
    let last = 0;
    for (let i = 0; i < 31; i++) {
      const res = await call(handler, "POST", "/tables/orders", {
        body: { mode: "queue", fields: { name: "A", item: "Sofa", total: 1 } },
        headers: { "x-forwarded-for": "203.0.113.9" },
      });
      last = res.status;
    }
    expect(last).toBe(429);
  });
});
