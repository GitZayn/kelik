import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { compile } from "../src/compiler.js";
import { buildSite } from "../src/editor/publish.js";
import { generateSqlApiCore } from "../src/data/sql/api-template.js";
import { staticHostFiles } from "../src/editor/admin-emit.js";
import { isLiveApiUrlAllowed } from "../src/live/api-runtime.js";
import { parseProjectJson, type KelikProject } from "../src/project.js";
import { redirectOutputFiles, redirectPageHtml } from "../src/studio/permalinks.js";
import { buildSitemap, seoReport } from "../src/studio/seo.js";
import {
  cleanAbsoluteUrl,
  legacyPagePath,
  legacyRedirectHtml,
  pageOutputPath,
  rewriteCleanUrls,
} from "../src/urls.js";
import { createMockSql } from "./mock-sql.js";

const SECRET = "test-secret-that-is-long-enough-123456";
type Handler = (req: Request) => Promise<Response>;

async function makeHandler(wrapQuery?: (q: HandlerQuery) => HandlerQuery) {
  const core = generateSqlApiCore([], "mysql");
  const mod = (await import(`data:text/javascript,${encodeURIComponent(core)}`)) as {
    createKelikSqlApi: (options: unknown) => Handler;
  };
  const mock = createMockSql({
    users: [
      { id: "u1", email: "owner@example.co.uk", password: "owner-pass-123", role: "owner" },
      { id: "u2", email: "viewer@example.co.uk", password: "viewer-pass-123", role: "viewer" },
    ],
  });
  const query = wrapQuery ? wrapQuery(mock.query as HandlerQuery) : mock.query;
  return { handler: mod.createKelikSqlApi({ query, secret: SECRET }), mock };
}
type HandlerQuery = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;

async function call(handler: Handler, method: string, path: string, options?: { body?: unknown; token?: string }) {
  const res = await handler(new Request(`https://api.test${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options?.body === undefined ? undefined : JSON.stringify(options.body),
  }));
  return { status: res.status, headers: res.headers, body: (await res.json()) as Record<string, any> };
}

describe("live API audit regressions", () => {
  let handler: Handler;
  let mock: ReturnType<typeof createMockSql>;
  let owner = "";
  let viewer = "";

  beforeAll(async () => {
    ({ handler, mock } = await makeHandler());
    owner = (await call(handler, "POST", "/auth/login", {
      body: { email: "owner@example.co.uk", password: "owner-pass-123" },
    })).body.token;
    viewer = (await call(handler, "POST", "/auth/login", {
      body: { email: "viewer@example.co.uk", password: "viewer-pass-123" },
    })).body.token;
    expect(owner).toBeTruthy();
  });

  it("unauthenticated/wrong-method live calls do not create tables and responses are no-store", async () => {
    const fresh = await makeHandler();
    expect((await call(fresh.handler, "GET", "/admin/live/orders")).status).toBe(401);
    expect((await call(fresh.handler, "GET", "/live/orders")).status).toBe(405);
    expect((await call(fresh.handler, "GET", "/live/forms")).status).toBe(405);
    expect(fresh.mock.tables.size).toBe(0);
    const health = await call(handler, "GET", "/health");
    expect(health.status).toBe(200);
    expect(health.headers.get("cache-control")).toBe("no-store");
  });

  it("PATCH merges over the stored row instead of blanking fields", async () => {
    await call(handler, "PUT", "/admin/live/content/welcome", {
      token: owner,
      body: { slug: "welcome", title: "Welcome", excerpt: "Hi", body: "Full body", photo: "/images/a.jpg", status: "published" },
    });
    const patched = await call(handler, "PATCH", "/admin/live/content/welcome", {
      token: owner, body: { status: "draft" },
    });
    expect(patched.status).toBe(200);
    const admin = await call(handler, "GET", "/admin/live/content", { token: owner });
    const row = admin.body.content.find((r: any) => r.slug === "welcome");
    expect(row).toMatchObject({ title: "Welcome", body: "Full body", excerpt: "Hi", status: "draft" });
    expect((await call(handler, "PATCH", "/admin/live/content/nope", {
      token: owner, body: { status: "draft" },
    })).status).toBe(404);
    // Publish again for the public-read check below.
    await call(handler, "PATCH", "/admin/live/content/welcome", { token: owner, body: { status: "published" } });
    const pub = await call(handler, "GET", "/live/content");
    expect(pub.body.content.map((r: any) => r.slug)).toContain("welcome");
    expect(pub.headers.get("cache-control")).toBe("no-store");
  });

  it("form enquiries: public submit, private read, status flow", async () => {
    const sent = await call(handler, "POST", "/live/forms", {
      body: { name: "Sam", email: "sam@example.co.uk", message: "Lessons please", botcheck: "", subject: "Enquiry" },
    });
    expect(sent.status).toBe(201);
    expect((await call(handler, "POST", "/live/forms", { body: { email: "not-an-email", message: "x" } })).status).toBe(400);
    expect((await call(handler, "POST", "/live/forms", { body: { "bad key!": "x" } })).status).toBe(400);
    expect((await call(handler, "GET", "/admin/live/forms")).status).toBe(401);
    expect((await call(handler, "GET", "/admin/live/forms", { token: viewer })).status).toBe(403);
    const list = await call(handler, "GET", "/admin/live/forms", { token: owner });
    expect(list.body.forms).toHaveLength(1);
    expect(list.body.forms[0]).toMatchObject({ name: "Sam", email: "sam@example.co.uk", status: "new" });
    expect(list.body.forms[0].fields.botcheck).toBeUndefined();
    const id = list.body.forms[0].id;
    const done = await call(handler, "PATCH", `/admin/live/forms/${id}`, { token: owner, body: { status: "done" } });
    expect(done.body.form.status).toBe("done");
    expect((await call(handler, "DELETE", `/admin/live/forms/${id}`, { token: owner })).status).toBe(200);
    expect((await call(handler, "GET", "/admin/live/forms", { token: owner })).body.forms).toHaveLength(0);
  });

  it("orders: idempotent retry, claimed breakdown stored, stock reserved once", async () => {
    await call(handler, "PUT", "/admin/live/products/lesson", {
      token: owner,
      body: { sku: "lesson", name: "Driving lesson", priceMinor: 4500, stock: 2, status: "published" },
    });
    const payload = {
      id: "ord-12345678-abcd", customerName: "Sam", customerEmail: "sam@example.co.uk",
      address: "1 Road", country: "GB", postcode: "LS1 1AA", method: "cod",
      lines: [{ sku: "lesson", qty: 2 }], totalMinor: 9999, shippingMinor: 499, taxMinor: 0,
      checkoutFields: { notes: "Weekends" },
    };
    const first = await call(handler, "POST", "/live/orders", { body: payload });
    expect(first.status).toBe(201);
    expect(first.body.order.totalMinor).toBe(9000); // DB price, not the claimed 9999
    const retry = await call(handler, "POST", "/live/orders", { body: payload });
    expect(retry.status).toBe(200);
    expect(retry.body.duplicate).toBe(true);
    const products = await call(handler, "GET", "/live/products");
    expect(products.body.products.find((p: any) => p.sku === "lesson").stock).toBe(0);
    const orders = await call(handler, "GET", "/admin/live/orders", { token: owner });
    expect(orders.body.orders).toHaveLength(1);
    expect(orders.body.orders[0]).toMatchObject({
      country: "GB", postcode: "LS1 1AA", shippingMinor: 499, clientTotalMinor: 9999,
    });
    expect(orders.body.orders[0].checkoutFields).toEqual({ notes: "Weekends" });
    // Same id, different buyer: conflict, never a silent takeover.
    expect((await call(handler, "POST", "/live/orders", {
      body: { ...payload, customerEmail: "other@example.co.uk" },
    })).status).toBe(409);
    void mock;
  });

  it("stock reservation failure rolls back earlier items and writes no order", async () => {
    let failReserveFor = "";
    const raced = await makeHandler((query) => async (sql, params) => {
      if (failReserveFor && /^UPDATE/i.test(sql) && sql.includes("stock") && params.includes(failReserveFor)) {
        const out: Record<string, unknown>[] = [];
        (out as any).affectedRows = 0; // lost the race for the last item
        return out;
      }
      return query(sql, params);
    });
    const token = (await call(raced.handler, "POST", "/auth/login", {
      body: { email: "owner@example.co.uk", password: "owner-pass-123" },
    })).body.token;
    for (const sku of ["a-item", "b-item"]) {
      await call(raced.handler, "PUT", `/admin/live/products/${sku}`, {
        token, body: { sku, name: sku, priceMinor: 100, stock: 5, status: "published" },
      });
    }
    failReserveFor = "b-item";
    const res = await call(raced.handler, "POST", "/live/orders", {
      body: {
        customerName: "Sam", customerEmail: "sam@example.co.uk",
        lines: [{ sku: "a-item", qty: 2 }, { sku: "b-item", qty: 1 }],
      },
    });
    expect(res.status).toBe(409);
    const products = await call(raced.handler, "GET", "/live/products");
    expect(products.body.products.find((p: any) => p.sku === "a-item").stock).toBe(5); // rolled back
    expect((await call(raced.handler, "GET", "/admin/live/orders", { token })).body.orders).toHaveLength(0);
  });

  it("sql.apiUrl validation and kelik.json secret keys", () => {
    expect(isLiveApiUrlAllowed("https://api.example.co.uk")).toBe(true);
    expect(isLiveApiUrlAllowed("https://api.example.co.uk/api/kelik")).toBe(true);
    expect(isLiveApiUrlAllowed("http://localhost:4319")).toBe(true);
    for (const bad of [
      "https://api.example.co.uk?token=secret",
      "https://api.example.co.uk#frag",
      "https://user:pass@api.example.co.uk",
      "http://api.example.co.uk",
      "mysql://user:pass@host/db",
    ]) expect(isLiveApiUrlAllowed(bad)).toBe(false);
    const parsed = parseProjectJson(JSON.stringify({
      sql: { apiUrl: "https://api.example.co.uk", apiSecret: "nope" },
    }));
    expect(parsed.project.sql).toBeNull();
    expect(parsed.diagnostics.some((d) => d.code === "KL3140")).toBe(true);
  });


  it("publish output is clean and a Studio edit reaches the public read with no rebuild", async () => {
    const page = (title: string, extra = "") =>
      `PAGE "${title}"\nHEAD\n    TITLE "${title} page title here"\n    CANONICAL "https://example.co.uk/${title === "Home" ? "index.html" : title.toLowerCase() + ".html"}"\nEND HEAD\nBODY\n    MAIN\n        H1 "${title}"\n${extra}    END MAIN\nEND BODY\nEND PAGE\n`;
    const kelikJson = JSON.stringify({
      name: "Audit", entry: "src/index.kelik",
      sql: { apiUrl: "https://api.example.co.uk" },
      pages: [
        { file: "src/index.kelik", path: "index.html", label: "Home" },
        { file: "src/about.kelik", path: "about.html", label: "About" },
        { file: "src/404.kelik", path: "404.html", label: "Missing", nav: false },
      ],
    });
    const files: Record<string, string> = {
      "kelik.json": kelikJson,
      "src/index.kelik": page("Home", '        LINK\n            TEXT "About"\n            URL "about.html"\n        END LINK\n'),
      "src/about.kelik": page("About"),
      "src/404.kelik": page("Missing"),
    };
    const { project, diagnostics } = parseProjectJson(kelikJson);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const built = buildSite(project, { read: (path) => files[path] ?? null, list: () => Object.keys(files) });
    expect(built.ok).toBe(true);
    expect(Object.keys(built.files).sort()).toEqual([
      "404.html", "about.html", "about/index.html", "index.html",
    ]);
    expect(built.files["404.html"]).toContain("<h1");
    expect(built.files["about.html"]).toContain('url=about/"'); // legacy redirect
    expect(built.files["index.html"]).toContain('href="about/"');
    expect(built.files["index.html"]).toContain("/live/content");
    expect(built.files["about/index.html"]).toContain('href="https://example.co.uk/about/"');
    // Studio edit -> same published files, public read changes.
    const before = built.files["index.html"];
    await call(handler, "PUT", "/admin/live/content/audit-note", {
      token: owner,
      body: { slug: "audit-note", title: "Audit", body: "Changed without redeploy", status: "published" },
    });
    const pub = await call(handler, "GET", "/live/content");
    expect(pub.body.content.find((r: any) => r.slug === "audit-note")?.body).toBe("Changed without redeploy");
    expect(built.files["index.html"]).toBe(before);
  });

  it("compiled page: form without ACTION posts to live inbox, explicit ACTION wins, checkout is honest", () => {
    const source = `PAGE "Contact"
HEAD
    TITLE "Contact page title"
END HEAD
BODY
    MAIN
        H1 "Contact"
        FORM "Enquiry"
            INPUT
                TYPE "EMAIL"
                NAME "email"
            END INPUT
        END FORM
        SHOP "main"
            CURRENCY "£"
            COD TRUE
            PRODUCT "lesson"
                NAME "Lesson"
                PRICE "45.00"
                STOCK "2"
            END PRODUCT
        END SHOP
    END MAIN
END BODY
END PAGE
`;
    const result = compile(source, {
      sourceName: "contact.kelik",
      expand: { pagePath: "contact.html" },
      sql: { apiUrl: "https://api.example.co.uk" },
    });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("https://api.example.co.uk/live/forms");
    expect(result.html).toContain("https://api.example.co.uk/live/orders");
    // Checkout waits for the API and only then claims success.
    expect(result.html).toContain("Placing your order");
    expect(result.html).toContain("Your cart is unchanged");
    expect(result.html).not.toContain(".catch(function(){})}\ntry{var key='kelik-orders-'");
    const explicit = compile(source.replace('FORM "Enquiry"', 'FORM "Enquiry"\n            ACTION "web3forms"\n            KEY "real-key-123"'), {
      sourceName: "contact.kelik",
      expand: { pagePath: "contact.html" },
      sql: { apiUrl: "https://api.example.co.uk" },
    });
    expect(explicit.html).not.toContain("/live/forms");
  });
});

describe("clean URL audit regressions", () => {
  it("404 stays the root error document and leaves the sitemap", () => {
    expect(pageOutputPath("404.html")).toBe("404.html");
    expect(legacyPagePath("404.html")).toBeNull();
    expect(legacyRedirectHtml("404.html")).toBeNull();
    expect(cleanAbsoluteUrl("https://example.co.uk", "404.html")).toBe("https://example.co.uk/404.html");
    expect(rewriteCleanUrls('<a href="404.html">x</a>', "about.html")).toContain('href="../404.html"');
    const page = (title: string) =>
      `PAGE "${title}"\nHEAD\n    TITLE "${title} page title here"\nEND HEAD\nBODY\n    MAIN\n        H1 "${title}"\n    END MAIN\nEND BODY\nEND PAGE\n`;
    const sitemap = buildSitemap([
      { name: "404", path: "404.html", source: page("Missing") },
      { name: "About", path: "about.html", source: page("About") },
      { name: "About again", path: "about/index.html", source: page("About") },
    ], "https://example.co.uk");
    expect(sitemap).not.toContain("404");
    expect(sitemap.match(/about\//g)).toHaveLength(1);
  });

  it("canvas/shop JSON references are rebased and cleaned", () => {
    const out = rewriteCleanUrls([
      '{"src":"images/a.jpg","poster":"images/p.jpg","photo":"images/mug.jpg","vars":[["images/a-400.jpg",400]]}',
      '{"href":"prices.html","mainEntityOfPage":"https://example.co.uk/about.html","item":"https://example.co.uk/prices.html"}',
      '<link href="https://example.co.uk/about.html" rel="canonical">',
      '<meta content="https://example.co.uk/about.html" property="og:url">',
      '<link rel="alternate" hreflang="fr" href="https://example.co.uk/fr/about.html">',
    ].join(""), "about.html");
    expect(out).toContain('"src":"../images/a.jpg"');
    expect(out).toContain('"poster":"../images/p.jpg"');
    expect(out).toContain('"photo":"../images/mug.jpg"');
    expect(out).toContain('"vars":[["../images/a-400.jpg",400]]');
    expect(out).toContain('"href":"../prices/"');
    expect(out).toContain('"mainEntityOfPage":"https://example.co.uk/about/"');
    expect(out).toContain('"item":"https://example.co.uk/prices/"');
    expect(out).toContain('<link href="https://example.co.uk/about/" rel="canonical">');
    expect(out).toContain('<meta content="https://example.co.uk/about/" property="og:url">');
    expect(out).toContain('href="https://example.co.uk/fr/about/"');
  });

  it("redirects to home and directory pages land on clean URLs", () => {
    const home = redirectPageHtml({ id: "1", from: "old.html", to: "index.html", status: 301, note: "", createdAt: "" });
    expect(home).toContain('url=./"');
    expect(home).not.toContain("index/");
    const nested = redirectPageHtml({ id: "2", from: "blog/old.html", to: "index.html", status: 301, note: "", createdAt: "" });
    expect(nested).toContain('url=../"');
    const files = redirectOutputFiles([
      { id: "3", from: "old.html", to: "about/index.html", status: 301, note: "", createdAt: "" },
    ]);
    expect(files["old.html"]).toContain('url=about/"');
    expect(files["_redirects"]).toContain("/old.html  /about/  301");
  });

  it("SEO canonical suggestion is clean; host files keep trailing slash and allow Live API", () => {
    const source = 'PAGE "About"\nHEAD\n    TITLE "About page title here"\nEND HEAD\nBODY\n    MAIN\n        H1 "About"\n    END MAIN\nEND BODY\nEND PAGE\n';
    const report = seoReport([{ name: "About", path: "about.html", source }], "https://example.co.uk");
    const canonical = report.checks.find((c) => c.id === "canonical");
    expect(canonical?.fix).toContain("https://example.co.uk/about/");
    expect(canonical?.fix).not.toContain(".html");

    const project = { name: "Test", admin: true } as unknown as KelikProject;
    const files = staticHostFiles(project, null, new Set());
    const vercel = JSON.parse(files["vercel.json"] as string) as Record<string, unknown>;
    expect(vercel.cleanUrls).toBe(true);
    expect(vercel.trailingSlash).toBe(true);
    expect(files["_headers"]).toContain("connect-src 'self' https:");
    const server = readFileSync(new URL("../src/editor/server.ts", import.meta.url), "utf8");
    expect(server).toContain("connect-src 'self' https: http://localhost:*");
  });

  it("Studio Live API screen is byte-identical in both Studios and guards the token", () => {
    const studio = readFileSync(new URL("../studio/live-api.js", import.meta.url), "utf8");
    const editor = readFileSync(new URL("../editor/ui/live-api.js", import.meta.url), "utf8");
    expect(editor).toBe(studio);
    expect(studio).toContain("/admin/live/forms");
    expect(studio).toContain("auth: false");
    expect(studio).toContain("validApiUrl");
  });
});
