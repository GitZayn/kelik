/**
 * Kelik Data on Supabase (spec 3.7): dual-backend language surface,
 * compiler enforcement (KL3057–KL3061 + KL3030 service keys), SQL
 * generation, payments emission, and a runtime end-to-end against
 * the PostgREST-shaped mock (order → approve → kitchen → sell →
 * pay). The GitHub backend regression lives in data.test.ts.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print, canonicalize } from "../src/printer.js";
import { verifyDocument } from "../src/verify.js";
import { extractDataSchema } from "../src/data/schema.js";
import { generateMigration, stripeWebhookSnippet } from "../src/data/supabase/sql.js";
import { startMockSupabase, MOCK_ANON_KEY, MOCK_SERVICE_KEY, type MockSupabase } from "./mock-supabase.js";

const DEMO = readFileSync(new URL("../examples/restaurant/restaurant.kelik", import.meta.url), "utf8");

function codes(source: string): string[] {
  return compile(source).diagnostics.map((d) => d.code);
}

function page(body: string): string {
  return `PAGE "T"\nHEAD\n    TITLE "T"\n    DESCRIPTION "D"\n    LANGUAGE "English"\nEND HEAD\n${body}\nEND PAGE\n`;
}

const DEMO_SEAL_PUBLIC = "8QUYgECXu8OFOSyLW+YzLzWPkrhw3cN8J7exuEFRKi0=";
const DEMO_SEAL_PRIVATE = "mAyAJiL1eOBgxy+j8RrLcFnOnSe294zCY2YTHD9NQXI=";

const SB_DATA = (extra = "") => `ACCOUNT\n    LOGIN "supabase"\nEND ACCOUNT
DATA "orders" SUPABASE "https://demo-ref.supabase.co"
    ANONKEY "${MOCK_ANON_KEY}"
    SEALKEY "${DEMO_SEAL_PUBLIC}"
    SUBMIT "queue"
    FIELD "name" TEXT PRIVATE ENCRYPTED REQUIRED
    FIELD "item" TEXT REQUIRED
    FIELD "total" MONEY REQUIRED
${extra}END DATA`;

describe("Supabase language surface", () => {
  it("restaurant demo compiles clean on both targets", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(DEMO, { target });
      expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(result.html).not.toBeNull();
    }
  });

  it("printer round-trips the demo (parse → print → parse is canonical-equal)", () => {
    const first = parse(DEMO);
    expect(first.ast).not.toBeNull();
    const printed = print(first.ast as never);
    const second = parse(printed);
    expect(second.ast).not.toBeNull();
    expect(canonicalize(second.ast as never)).toEqual(canonicalize(first.ast as never));
  });

  it("schema extraction carries backend, queue submit and encryption", () => {
    const { ast } = parse(DEMO);
    const tables = extractDataSchema(ast?.page as never);
    const orders = tables.find((t) => t.name === "orders");
    expect(orders?.backend).toBe("supabase");
    expect(orders?.submit).toBe("queue");
    expect(orders?.fields.find((f) => f.name === "name")?.encrypted).toBe(true);
    const menu = tables.find((t) => t.name === "menu");
    expect(menu?.public).toBe(true);
    expect(menu?.fields.find((f) => f.name === "category")?.choices).toEqual(["Starters", "Mains", "Desserts", "Drinks"]);
  });

  it("kelik.json supabase connection fills a bare SUPABASE declaration", () => {
    const source = page(`${SB_DATA().replace(`    ANONKEY "${MOCK_ANON_KEY}"\n`, "").replace(' SUPABASE "https://demo-ref.supabase.co"', " SUPABASE")}
BODY
    MAIN
    H1 "T"
    DATAFORM "orders"
        TITLE "Order"
        BUTTON "Send"
    END DATAFORM
    END MAIN
END BODY`);
    const bare = compile(source);
    expect(bare.diagnostics.map((d) => d.code)).toContain("KL3057");
    const filled = compile(source, { supabase: { url: "https://demo-ref.supabase.co", anonKey: MOCK_ANON_KEY } });
    expect(filled.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("Supabase compiler enforcement", () => {
  it("rejects service-role keys anywhere (KL3030)", () => {
    const source = page(`${SB_DATA().replace(MOCK_ANON_KEY, MOCK_SERVICE_KEY)}
BODY
    MAIN
    H1 "T"
    END MAIN
END BODY`);
    expect(codes(source)).toContain("KL3030");
    const secret = page(`${SB_DATA().replace(MOCK_ANON_KEY, "sb_secret_0123456789abcdef")}
BODY
    MAIN
    H1 "T"
    END MAIN
END BODY`);
    expect(codes(secret)).toContain("KL3030");
  });

  it("PUBLIC table with PRIVATE fields fails the build (KL3058)", () => {
    const source = page(`${SB_DATA("    PUBLIC TRUE\n")}
BODY
    MAIN
    H1 "T"
    END MAIN
END BODY`);
    expect(codes(source)).toContain("KL3058");
  });

  it("queue + ENCRYPTED without SEALKEY fails (KL3058)", () => {
    const source = page(`${SB_DATA().replace(`    SEALKEY "${DEMO_SEAL_PUBLIC}"\n`, "")}
BODY
    MAIN
    H1 "T"
    DATAFORM "orders"
        TITLE "Order"
        BUTTON "Send"
    END DATAFORM
    END MAIN
END BODY`);
    expect(codes(source)).toContain("KL3058");
  });

  it("PR submit mode is GitHub-only on Supabase (KL3036)", () => {
    const source = page(`${SB_DATA().replace('SUBMIT "queue"', 'SUBMIT "pr"')}
BODY
    MAIN
    H1 "T"
    END MAIN
END BODY`);
    expect(codes(source)).toContain("KL3036");
  });

  it("LOGIN github with Supabase tables is a mismatch (KL3057)", () => {
    const source = page(`${SB_DATA().replace('LOGIN "supabase"', 'LOGIN "github"')}
BODY
    MAIN
    H1 "T"
    END MAIN
END BODY`);
    expect(codes(source)).toContain("KL3057");
  });

  it("LIVE and ROWCALL on the GitHub backend fail (KL3060)", () => {
    const source = page(`ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "GitZayn/demo"
    FIELD "item" TEXT
    REPO "private"
END DATA
BODY
    MAIN
    H1 "T"
    DATATABLE "orders"
        TITLE "Orders"
        LIVE TRUE
    END DATATABLE
    END MAIN
END BODY`);
    expect(codes(source)).toContain("KL3060");
  });

  it("CALL to an unknown action fails with a suggestion (KL3059)", () => {
    const source = page(`${SB_DATA()}
ACTION "sell-item"
    TABLE "orders"
    DECREMENT "total"
END ACTION
BODY
    MAIN
    H1 "T"
    CALL "sell-itm" "Sell"
    END MAIN
END BODY`);
    const result = compile(source);
    const diag = result.diagnostics.find((d) => d.code === "KL3059");
    expect(diag).toBeDefined();
    expect(diag?.message ?? "").toContain('did you mean "sell-item"');
    expect(diag?.fix?.description ?? "").toContain("sell-item");
  });

  it("non-Stripe payment links fail (KL3061)", () => {
    const source = page(`${SB_DATA()}
PAYMENT "stripe"
    LINK "https://example.com/pay"
END PAYMENT
BODY
    MAIN
    H1 "T"
    PAYBUTTON "Pay"
    END MAIN
END BODY`);
    expect(codes(source)).toContain("KL3061");
  });

  it("PAYBUTTON without PAYMENT or LINK fails (KL3061)", () => {
    const source = page(`${SB_DATA()}
BODY
    MAIN
    H1 "T"
    PAYBUTTON "Pay"
    END MAIN
END BODY`);
    expect(codes(source)).toContain("KL3061");
  });
});

describe("SQL generation", () => {
  const { ast } = parse(DEMO);
  const tables = extractDataSchema(ast?.page as never);
  const sql = generateMigration(tables, ast?.page?.actions ?? []);

  it("creates typed tables with constraints", () => {
    expect(sql).toContain('create table if not exists public."menu"');
    expect(sql).toContain('"price" numeric(12,2) not null');
    expect(sql).toContain(`"category" text check ("category" in ('Starters', 'Mains', 'Desserts', 'Drinks'))`);
    expect(sql).toContain("status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'paid'))");
  });

  it("enables RLS with public-read only for PUBLIC tables", () => {
    expect(sql).toContain('alter table public."menu" enable row level security');
    expect(sql).toContain('create policy "kelik menu public read" on public."menu" for select to anon, authenticated');
    expect(sql).not.toContain('create policy "kelik orders public read"');
    expect(sql).toContain('create policy "kelik orders public submit" on public."orders" for insert to anon, authenticated with check (status = ' + "'pending' and \"owner_id\" is not distinct from auth.uid())");
    expect(sql).toContain('create policy "kelik orders staff read" on public."orders"');
  });

  it("adds LIVE tables to the realtime publication", () => {
    expect(sql).toContain('alter publication supabase_realtime add table public."orders"');
  });

  it("generates an atomic sell RPC that cannot oversell", () => {
    expect(sql).toContain("create or replace function public.kelik_sell_item(p_id uuid, p_qty numeric)");
    expect(sql).toContain('where id = p_id and "stock" >= p_qty');
    expect(sql).toContain("raise exception 'kelik: insufficient stock'");
    expect(sql).toContain("security definer");
    expect(sql).toContain("revoke all on function public.kelik_sell_item(uuid, numeric) from public");
    // The inserted order fills every NOT NULL field from the sale.
    expect(sql).toContain('insert into public."orders" ("customer_id", "name", "phone", "item", "quantity", "total", "status")');
    expect(sql).toContain('s."name", p_qty, s."price" * p_qty');
  });

  it("is deterministic", () => {
    expect(generateMigration(tables, ast?.page?.actions ?? [])).toBe(sql);
  });

  it("webhook snippet verifies Stripe signatures and flips status to paid", () => {
    const snippet = stripeWebhookSnippet("orders");
    expect(snippet).toContain("constructEventAsync");
    expect(snippet).toContain("checkout.session.completed");
    expect(snippet).toContain("client_reference_id");
    expect(snippet).toContain('"paid"');
  });
});

describe("Payments emission + proof", () => {
  it("pay button carries the default Stripe link and amount wiring", () => {
    const result = compile(DEMO);
    expect(result.html).toContain("https://buy.stripe.com/test_kelik_restaurant_default");
    expect(result.html).toContain('data-kelik-pay-amount="total"');
    expect(result.html).toContain('data-kelik-pay-order="orders"');
    expect(result.html).toContain("client_reference_id");
  });

  it("verify passes on the compiled demo (both targets)", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(DEMO, { target });
      const report = verifyDocument(result.html as string);
      expect(report.ok, JSON.stringify(report.claims.filter((c) => !c.ok))).toBe(true);
    }
  });

  it("tampering with a payment link fails verification", () => {
    const result = compile(DEMO);
    const tampered = (result.html as string).replaceAll(
      "https://buy.stripe.com/test_kelik_restaurant_default",
      "https://buy.stripe.com/attacker",
    );
    expect(verifyDocument(tampered).ok).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Runtime end-to-end against the mock                                 */
/* ------------------------------------------------------------------ */

describe("Supabase runtime end-to-end (mock)", () => {
  let mock: MockSupabase;
  let server: Server;
  let base = "";
  let browser: { close: () => Promise<void> } | null = null;
  let pageHandle: {
    goto: (url: string) => Promise<unknown>;
    evaluate: <T>(fn: string) => Promise<T>;
    waitForFunction: (fn: string, arg?: unknown, opts?: { timeout?: number }) => Promise<unknown>;
    fill: (sel: string, value: string) => Promise<void>;
    click: (sel: string) => Promise<void>;
    textContent: (sel: string) => Promise<string | null>;
  } | null = null;

  beforeAll(async () => {
    mock = await startMockSupabase({
      seed: {
        menu: [
          { name: "Margherita", price: 12.5, stock: 3, category: "Mains" },
          { name: "Tiramisu", price: 6, stock: 1, category: "Desserts" },
        ],
      },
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
    base = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}/`;

    const { chromium } = await import("playwright-core");
    const { readdirSync } = await import("node:fs");
    const { homedir } = await import("node:os");
    const cache = `${homedir()}/.cache/ms-playwright`;
    const dir = readdirSync(cache).filter((d) => d.startsWith("chromium-")).sort().at(-1);
    const exe = `${cache}/${dir}/chrome-linux64/chrome`;
    const launched = await chromium.launch({ executablePath: exe, args: ["--no-sandbox"] });
    browser = launched as never;
    const context = await launched.newContext();
    pageHandle = (await context.newPage()) as never;
    await pageHandle.goto(base);
    await pageHandle.evaluate("window.KELIK_SB_POLL_MS = 300");
    await pageHandle.evaluate("window.KelikSupabase.ready.then(function () { return true; })");
  }, 60000);

  afterAll(async () => {
    await browser?.close();
    server?.close();
    await mock?.close();
  });

  it("menu renders publicly; orders stay hidden until sign-in", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    await p.waitForFunction("document.body.innerText.includes('Margherita')", undefined, { timeout: 10000 });
    const orders = await p.evaluate<{ n: number }>("({ n: window.KelikSupabase.getRecords('orders').length })");
    expect(orders.n).toBe(0);
  });

  it("customer order lands in the pending queue", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    const res = await p.evaluate<{ id?: string }>(
      "window.KelikSupabase.insertRecord('orders', { name: 'Ayesha', phone: '07700 900123', item: 'Margherita', quantity: 1, total: 12.5 })",
    );
    expect(res.id).toBeTruthy();
    const rows = mock.tables.get("orders") ?? [];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("pending");
    // ENCRYPTED fields are sealed to the owner key on the wire,
    // never plaintext (the customer has no password to encrypt to).
    expect(String(rows[0]?.name)).not.toContain("Ayesha");
    expect(String(rows[0]?.name)).toContain('"k":"sealed"');
  });

  it("owner sign-in reveals the queue; approve moves the order to the kitchen", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    const signed = await p.evaluate<{ signedIn: boolean; role: string | null }>(
      "window.KelikSupabase.signIn('owner@demo.test', 'owner-pass')",
    );
    expect(signed.signedIn).toBe(true);
    expect(signed.role).toBe("owner");
    await p.evaluate(`window.KelikSupabase.importSealKey('${DEMO_SEAL_PRIVATE}')`);
    await p.waitForFunction(
      "window.KelikSupabase.getRecords('orders').some(function (r) { return r.status === 'pending'; })",
      undefined,
      { timeout: 10000 },
    );
    const id = (mock.tables.get("orders") ?? [])[0]?.id as string;
    await p.evaluate(`window.KelikSupabase.setStatus('orders', '${id}', 'approved')`);
    await p.waitForFunction(
      "document.body.innerText.includes('Approved — cooking now') && window.KelikSupabase.getRecords('orders').some(function (r) { return r.status === 'approved'; })",
      undefined,
      { timeout: 10000 },
    );
    // Encrypted name decrypts for the signed-in owner.
    const shown = await p.evaluate<string>(
      "window.KelikSupabase.getRecords('orders')[0].name",
    );
    expect(shown).toBe("Ayesha");
  });

  it("sell-item decrements stock atomically and refuses to oversell", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    const tiramisu = (mock.tables.get("menu") ?? []).find((r) => r.name === "Tiramisu") as Record<string, unknown>;
    const sell = (id: string) =>
      p.evaluate<{ ok: boolean; error?: string }>(
        `window.KelikSupabase.rpc('sell-item', { id: '${id}', qty: 1 }).then(function () { return { ok: true }; }).catch(function (e) { return { ok: false, error: String(e && e.message || e) }; })`,
      );
    const first = await sell(String(tiramisu.id));
    expect(first.ok).toBe(true);
    expect(Number(tiramisu.stock)).toBe(0);
    const second = await sell(String(tiramisu.id));
    expect(second.ok).toBe(false);
    expect(second.error ?? "").toContain("insufficient stock");
    expect(Number(tiramisu.stock)).toBe(0);
  });

  it("pay button resolves the per-amount Stripe link with the order reference", async () => {
    const p = pageHandle as NonNullable<typeof pageHandle>;
    await p.evaluate(
      "window.KelikSupabase.insertRecord('orders', { name: 'Bilal', phone: '', item: 'Margherita', quantity: 1, total: 12.5 })",
    );
    await p.waitForFunction(
      "document.querySelector('[data-kelik-pay]') && document.querySelector('[data-kelik-pay]').href.includes('test_kelik_restaurant_1250')",
      undefined,
      { timeout: 10000 },
    );
    await p.waitForFunction(
      "document.querySelector('[data-kelik-pay]') && document.querySelector('[data-kelik-pay]').href.includes('client_reference_id=')",
      undefined,
      { timeout: 10000 },
    );
    const href = await p.evaluate<string>("document.querySelector('[data-kelik-pay]').href");
    expect(href).toContain("buy.stripe.com/test_kelik_restaurant_1250");
    expect(href).toContain("client_reference_id=");
  });
});
