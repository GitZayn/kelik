/**
 * Mock Supabase (spec 3.7 tests): a PostgREST/GoTrue-shaped local
 * server implementing just enough of the wire protocol for the
 * Kelik Supabase runtime: password auth, profiles roles, table
 * CRUD with eq filters, and the kelik_sell_item RPC with atomic
 * stock semantics. Realtime websockets are intentionally absent —
 * the runtime's polling fallback is what the tests exercise.
 */

import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";

export interface MockSupabase {
  url: string;
  anonKey: string;
  close: () => Promise<void>;
  tables: Map<string, Record<string, unknown>[]>;
  users: { id: string; email: string; password: string; role: string }[];
}

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function fakeJwt(role: string, extra: Record<string, unknown> = {}): string {
  return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ role, iss: "supabase-mock", ...extra })}.mock-signature`;
}

export const MOCK_ANON_KEY = fakeJwt("anon");
export const MOCK_SERVICE_KEY = fakeJwt("service_role");

export async function startMockSupabase(options?: {
  queueTables?: string[];
  seed?: Record<string, Record<string, unknown>[]>;
  /** Spec 3.8: table → OWNER field name; non-staff users see only their rows. */
  ownerTables?: Record<string, string>;
  /** Roles that bypass owner isolation (default owner/staff/kitchen). */
  staffRoles?: string[];
  /** Spec 3.8: table → { fkField: targetTable } for PostgREST embedding. */
  relations?: Record<string, Record<string, string>>;
  /** Extra anon-readable tables/views beyond menu. */
  publicTables?: string[];
}): Promise<MockSupabase> {
  const queueTables = new Set(options?.queueTables ?? ["orders"]);
  const ownerTables = options?.ownerTables ?? {};
  const staffRoles = new Set(options?.staffRoles ?? ["owner", "staff", "kitchen"]);
  const relations = options?.relations ?? {};
  const publicTables = new Set(["menu", ...(options?.publicTables ?? [])]);
  const tables = new Map<string, Record<string, unknown>[]>();
  for (const [name, rows] of Object.entries(options?.seed ?? {})) {
    tables.set(
      name,
      rows.map((r) => ({ id: randomUUID(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...r })),
    );
  }
  const users = [
    { id: "11111111-1111-4111-8111-111111111111", email: "owner@demo.test", password: "owner-pass", role: "owner" },
    { id: "22222222-2222-4222-8222-222222222222", email: "kitchen@demo.test", password: "kitchen-pass", role: "kitchen" },
    { id: "33333333-3333-4333-8333-333333333333", email: "staff@demo.test", password: "staff-pass", role: "staff" },
    { id: "44444444-4444-4444-8444-444444444444", email: "customer-a@demo.test", password: "customer-a-pass", role: "customer" },
    { id: "55555555-5555-4555-8555-555555555555", email: "customer-b@demo.test", password: "customer-b-pass", role: "customer" },
  ];
  const sessions = new Map<string, (typeof users)[number]>();

  function tableRows(name: string): Record<string, unknown>[] {
    let rows = tables.get(name);
    if (!rows) {
      rows = [];
      tables.set(name, rows);
    }
    return rows;
  }

  function userFromAuth(req: { headers: Record<string, string | string[] | undefined> }): (typeof users)[number] | null {
    const auth = String(req.headers.authorization ?? "");
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    return sessions.get(token) ?? null;
  }

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c as Buffer));
    req.on("end", () => {
      const bodyText = Buffer.concat(chunks).toString("utf8");
      let body: Record<string, unknown> = {};
      try {
        body = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
      } catch {
        body = {};
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const send = (status: number, payload: unknown): void => {
        res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*" });
        res.end(JSON.stringify(payload));
      };
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "*",
        });
        res.end();
        return;
      }

      // GoTrue password sign-in.
      if (url.pathname === "/auth/v1/token" && req.method === "POST") {
        const user = users.find((u) => u.email === body.email && u.password === body.password);
        if (!user) return send(400, { error: "invalid_grant", error_description: "Invalid login credentials" });
        const token = fakeJwt("authenticated", { sub: user.id, email: user.email });
        sessions.set(token, user);
        return send(200, {
          access_token: token,
          refresh_token: "mock-refresh",
          expires_in: 3600,
          user: { id: user.id, email: user.email },
        });
      }
      if (url.pathname === "/auth/v1/otp" && req.method === "POST") return send(200, {});

      const restMatch = url.pathname.match(/^\/rest\/v1\/(.+)$/);
      if (!restMatch) return send(404, { message: "not found" });
      const resource = restMatch[1] as string;

      if (resource === "profiles" && req.method === "GET") {
        const idFilter = url.searchParams.get("id") ?? "";
        const id = idFilter.startsWith("eq.") ? idFilter.slice(3) : "";
        const user = users.find((u) => u.id === id);
        return send(200, user ? [{ id: user.id, role: user.role }] : []);
      }

      // RPC: kelik_sell_item — atomic decrement + order insert.
      const rpcMatch = resource.match(/^rpc\/kelik_(.+)$/);
      if (rpcMatch && req.method === "POST") {
        const user = userFromAuth(req);
        if (!user) return send(401, { code: "42501", message: "kelik: sign-in required" });
        const pId = String(body.p_id ?? "");
        const qty = Number(body.p_qty ?? body.p_quantity ?? 1);
        const menu = tableRows("menu");
        const item = menu.find((r) => r.id === pId);
        if (!item) return send(400, { code: "P0002", message: "kelik: item not found" });
        const stock = Number(item.stock ?? 0);
        if (stock < qty) return send(400, { code: "P0001", message: "kelik: insufficient stock" });
        item.stock = stock - qty;
        item.updated_at = new Date().toISOString();
        const order: Record<string, unknown> = {
          id: randomUUID(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          status: "approved",
          item: item.name ?? "",
          quantity: qty,
          total: Number(item.price ?? 0) * qty,
        };
        tableRows("orders").push(order);
        return send(200, order.id);
      }

      const rows = tableRows(resource);
      const filters: [string, string][] = [];
      for (const [key, value] of url.searchParams.entries()) {
        if (value.startsWith("eq.")) filters.push([key, value.slice(3)]);
      }
      const matches = (row: Record<string, unknown>): boolean =>
        filters.every(([key, value]) => String(row[key] ?? "") === value);
      // Spec 3.8 owner isolation: a signed-in non-staff user only
      // ever sees/touches rows whose OWNER field is their id.
      const ownerField = ownerTables[resource];
      const visibleTo = (row: Record<string, unknown>, user: (typeof users)[number] | null): boolean => {
        if (!ownerField) return true;
        if (!user) return false;
        if (staffRoles.has(user.role)) return true;
        return String(row[ownerField] ?? "") === user.id;
      };

      if (req.method === "GET") {
        const user = userFromAuth(req);
        // RLS shape: non-public tables are invisible to anon.
        if (!user && !publicTables.has(resource)) return send(200, []);
        let found = rows.filter((row) => matches(row) && visibleTo(row, user));
        // or=(field.ilike.*text*,...) search (spec 3.8).
        const orParam = url.searchParams.get("or");
        if (orParam) {
          const clauses = orParam.replace(/^\(|\)$/g, "").split(",").map((c) => {
            const m = /^([^.]+)\.ilike\.\*(.*)\*$/.exec(c.trim());
            return m ? { field: m[1] as string, text: decodeURIComponent(m[2] as string).toLowerCase() } : null;
          }).filter((c): c is { field: string; text: string } => c !== null);
          if (clauses.length > 0) {
            found = found.filter((row) =>
              clauses.some((c) => String(row[c.field] ?? "").toLowerCase().includes(c.text)),
            );
          }
        }
        // order=field.asc|desc (spec 3.8).
        const orderParam = url.searchParams.get("order");
        if (orderParam) {
          const [field, dir] = orderParam.split(".");
          const sign = dir === "desc" ? -1 : 1;
          found = [...found].sort((a, b) => {
            const av = a[field as string];
            const bv = b[field as string];
            if (av === bv) return 0;
            if (av === undefined || av === null) return 1;
            if (bv === undefined || bv === null) return -1;
            return (av < bv ? -1 : 1) * sign;
          });
        }
        const total = found.length;
        // limit/offset pagination (spec 3.8).
        const limit = Number(url.searchParams.get("limit") ?? "");
        const offset = Number(url.searchParams.get("offset") ?? "0");
        if (Number.isFinite(limit) && limit > 0) {
          found = found.slice(offset, offset + limit);
        }
        // PostgREST embedding: select=*,customers(name,phone).
        const select = url.searchParams.get("select") ?? "*";
        const embeds: { table: string; fields: string[] }[] = [];
        for (const m of select.matchAll(/([a-zA-Z0-9_]+)\(([^)]*)\)/g)) {
          embeds.push({ table: m[1] as string, fields: (m[2] as string).split(",").map((f) => f.trim()).filter(Boolean) });
        }
        const projected = found.map((row) => {
          if (embeds.length === 0) return row;
          const copy: Record<string, unknown> = { ...row };
          for (const embed of embeds) {
            const fkField = Object.entries(relations[resource] ?? {}).find(([, target]) => target === embed.table)?.[0];
            const target = fkField ? tableRows(embed.table).find((r) => String(r.id) === String(row[fkField])) : undefined;
            if (!target) {
              copy[embed.table] = null;
              continue;
            }
            if (embed.fields.includes("*")) {
              copy[embed.table] = { ...target };
            } else {
              const picked: Record<string, unknown> = {};
              for (const f of embed.fields) picked[f] = target[f];
              copy[embed.table] = picked;
            }
          }
          return copy;
        });
        res.setHeader("content-range", `${offset}-${Math.max(offset + projected.length - 1, offset)}/${total}`);
        res.setHeader("access-control-expose-headers", "content-range");
        return send(200, projected);
      }
      if (req.method === "POST") {
        const now = new Date().toISOString();
        const user = userFromAuth(req);
        const row: Record<string, unknown> = { id: randomUUID(), created_at: now, updated_at: now, ...body };
        // OWNER column default auth.uid() (spec 3.8).
        if (ownerField && user && (row[ownerField] === undefined || row[ownerField] === null)) {
          row[ownerField] = user.id;
        }
        if (queueTables.has(resource) && row.status === undefined) row.status = "pending";
        if (queueTables.has(resource) && !user && row.status !== "pending") {
          return send(403, { code: "42501", message: "new row violates row-level security policy" });
        }
        rows.push(row);
        return send(201, [row]);
      }
      if (req.method === "PATCH") {
        const user = userFromAuth(req);
        if (!user) return send(401, { code: "42501", message: "sign-in required" });
        const updated: Record<string, unknown>[] = [];
        for (const row of rows) {
          if (!matches(row) || !visibleTo(row, user)) continue;
          Object.assign(row, body, { updated_at: new Date().toISOString() });
          updated.push(row);
        }
        return send(200, updated);
      }
      if (req.method === "DELETE") {
        const user = userFromAuth(req);
        if (!user || user.role !== "owner") return send(403, { code: "42501", message: "owner role required" });
        const kept = rows.filter((r) => !matches(r));
        tables.set(resource, kept);
        return send(200, []);
      }
      return send(405, { message: "method not allowed" });
    });
  });
  server.on("upgrade", (_req, socket) => socket.destroy());

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    anonKey: MOCK_ANON_KEY,
    tables,
    users,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
