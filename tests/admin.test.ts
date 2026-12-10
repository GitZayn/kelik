/**
 * Admin dashboard generator (spec 3.8): `kelik admin` turns a
 * page's DATA schemas into a Kelik-source admin app (login,
 * stats, searchable tables, pending moderation queue, add
 * forms). Verified on the restaurant demo end-to-end against
 * the Supabase mock: login → approve order → stats update.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { generateAdminSource } from "../src/builder/admin.js";
import { startMockSupabase, type MockSupabase } from "./mock-supabase.js";

const DEMO = readFileSync(new URL("../examples/restaurant/restaurant.kelik", import.meta.url), "utf8");
const DEMO_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIn0.demo-anon-key";

function adminFor(source: string): string {
  const { ast, diagnostics } = parse(source);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return generateAdminSource(ast as never);
}

describe("admin generator", () => {
  it("generates stats, pending queue, editable tables and forms for the restaurant demo", () => {
    const admin = adminFor(DEMO);
    expect(admin).toContain('LOGIN "supabase"');
    expect(admin).toContain('DATASTATS "orders"');
    expect(admin).toContain('SUM "quantity,total"');
    expect(admin).toContain('FILTER "status=pending"');
    expect(admin).toContain("EDITABLE TRUE");
    expect(admin).toContain('DATAFORM "orders"');
    expect(admin).toContain('DATA "orders" SUPABASE');
  });

  it("generated admin compiles clean on both targets", () => {
    const admin = adminFor(DEMO);
    for (const target of ["html", "canvas"] as const) {
      const result = compile(admin, { target });
      expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(result.html).toContain("Orders at a glance");
    }
    const html = compile(admin).html as string;
    expect(html).toContain('data-kelik-view="stats"');
    expect(html).toContain('data-kelik-filter="status=pending"');
  });

  it("GitHub pages get a GitHub-login admin with direct forms", () => {
    const source = `PAGE "Sofas"
HEAD
    TITLE "Sofas"
    DESCRIPTION "D"
    LANGUAGE "English"
END HEAD
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "enquiries" GITHUB "owner/kelik-db-sofas"
    SUBMIT "pr"
    FIELD "name" TEXT PRIVATE REQUIRED
    FIELD "budget" MONEY
END DATA
BODY
    MAIN
    H1 "Sofas"
    DATAFORM "enquiries"
        TITLE "Ask about a sofa"
        SUBMIT "pr"
    END DATAFORM
    END MAIN
END BODY
END PAGE
`;
    const admin = adminFor(source);
    expect(admin).toContain('LOGIN "github"');
    expect(admin).toContain('SUM "budget"');
    const result = compile(admin);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("restaurant admin end-to-end (Supabase mock)", () => {
  let mock: MockSupabase;
  let server: Server;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let page: any = null;
  let browser: { close: () => Promise<void> } | null = null;

  beforeAll(async () => {
    mock = await startMockSupabase({
      seed: {
        menu: [{ name: "Margherita", price: 12.5, stock: 3, category: "Mains" }],
        orders: [{ name: "Ayesha", phone: "07700 900123", item: "Margherita", quantity: 1, total: 12.5, status: "pending" }],
      },
    });
    const admin = adminFor(DEMO)
      .replaceAll("https://your-ref.supabase.co", mock.url)
      .replaceAll(DEMO_ANON, mock.anonKey);
    const result = compile(admin);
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
    const dir = readdirSync(cache).filter((d) => d.startsWith("chromium-")).sort().at(-1);
    const launched = await chromium.launch({ executablePath: `${cache}/${dir}/chrome-linux64/chrome`, args: ["--no-sandbox"] });
    browser = launched as never;
    const context = await launched.newContext();
    page = await context.newPage();
    await page.goto(base);
    await page.evaluate("window.KelikSupabase.ready.then(function () { return true; })");
  }, 90000);

  afterAll(async () => {
    await browser?.close();
    server?.close();
    await mock?.close();
  });

  it("login → approve pending order → stats update", async () => {
    const signed = await page.evaluate("window.KelikSupabase.signIn('owner@demo.test', 'owner-pass')");
    expect(signed.signedIn).toBe(true);
    await page.waitForFunction(
      "[...document.querySelectorAll('button')].some(function (b) { return b.textContent === 'Approve'; })",
      undefined,
      { timeout: 15000 },
    );
    await page.evaluate(
      "[...document.querySelectorAll('button')].find(function (b) { return b.textContent === 'Approve'; }).click()",
    );
    const deadline = Date.now() + 15000;
    let status = "";
    while (Date.now() < deadline) {
      status = String((mock.tables.get("orders") ?? [])[0]?.status ?? "");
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
