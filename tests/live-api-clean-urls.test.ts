import { describe, expect, it } from "vitest";
import { compile } from "../src/compiler.js";
import { generateSqlApiCore, sqlApiConfig } from "../src/data/sql/api-template.js";
import { parseProjectJson } from "../src/project.js";
import { buildSitemap, fillCanonicals } from "../src/studio/seo.js";
import {
  cleanAbsoluteUrl,
  cleanPagePath,
  legacyPagePath,
  pageOutputPath,
  rewriteCleanUrls,
} from "../src/urls.js";
import { createMockSql } from "./mock-sql.js";

const SECRET = "test-secret-that-is-long-enough-123456";

async function handlerFor(dialect: "mysql" | "postgres", prefix = "") {
  const core = generateSqlApiCore([], dialect, prefix);
  const mod = (await import(`data:text/javascript,${encodeURIComponent(core)}`)) as {
    createKelikSqlApi: (options: unknown) => (req: Request) => Promise<Response>;
  };
  const mock = createMockSql({
    users: [
      { id: "u1", email: "owner@example.co.uk", password: "owner-pass-123", role: "owner" },
      { id: "u2", email: "viewer@example.co.uk", password: "viewer-pass-123", role: "viewer" },
    ],
  });
  return { handler: mod.createKelikSqlApi({ query: mock.query, secret: SECRET }), mock };
}

async function call(
  handler: (req: Request) => Promise<Response>,
  method: string,
  path: string,
  options?: { body?: unknown; token?: string },
) {
  const res = await handler(new Request(`https://api.test${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options?.body === undefined ? undefined : JSON.stringify(options.body),
  }));
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

async function login(handler: (req: Request) => Promise<Response>, email: string, password: string) {
  const res = await call(handler, "POST", "/auth/login", { body: { email, password } });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

describe("Live API (database content/products/orders, no redeploy)", () => {
  it("owner edits content/products, public reads published only, orders stay private", async () => {
    const { handler, mock } = await handlerFor("mysql");
    const owner = await login(handler, "owner@example.co.uk", "owner-pass-123");
    const viewer = await login(handler, "viewer@example.co.uk", "viewer-pass-123");

    expect((await call(handler, "PUT", "/admin/live/content/welcome", {
      token: owner,
      body: { slug: "welcome", title: "Welcome", body: "Hello live", status: "published" },
    })).status).toBe(200);
    expect((await call(handler, "PUT", "/admin/live/content/secret-draft", {
      token: owner,
      body: { slug: "secret-draft", title: "Draft", body: "hidden", status: "draft" },
    })).status).toBe(200);
    expect((await call(handler, "PUT", "/admin/live/products/lesson", {
      token: owner,
      body: { sku: "lesson", name: "Driving lesson", priceMinor: 4500, stock: 3, status: "published" },
    })).status).toBe(200);
    expect((await call(handler, "PUT", "/admin/live/products/hidden", {
      token: owner,
      body: { sku: "hidden", name: "Hidden", priceMinor: 100, stock: 9, status: "draft" },
    })).status).toBe(200);

    const content = await call(handler, "GET", "/live/content");
    expect(content.body.content.map((r: any) => r.slug)).toEqual(["welcome"]);
    const products = await call(handler, "GET", "/live/products");
    expect(products.body.products.map((r: any) => r.sku)).toEqual(["lesson"]);
    expect((await call(handler, "GET", "/live/orders")).status).toBe(405);
    expect((await call(handler, "GET", "/admin/live/orders")).status).toBe(401);
    expect((await call(handler, "GET", "/admin/live/orders", { token: viewer })).status).toBe(403);
    expect((await call(handler, "PUT", "/admin/live/products/lesson", {
      token: viewer,
      body: { sku: "lesson", name: "Hacked", priceMinor: 1, stock: 99, status: "published" },
    })).status).toBe(403);

    // Client total is ignored; database price decides. Stock drops.
    const order = await call(handler, "POST", "/live/orders", {
      body: {
        customerName: "Sam", customerEmail: "sam@example.co.uk", totalMinor: 1,
        lines: [{ sku: "lesson", qty: 2 }],
      },
    });
    expect(order.status).toBe(201);
    expect(order.body.order.totalMinor).toBe(9000);
    const after = await call(handler, "GET", "/live/products");
    expect(after.body.products[0].stock).toBe(1);

    expect((await call(handler, "POST", "/live/orders", {
      body: { customerName: "Sam", customerEmail: "sam@example.co.uk", items: [{ sku: "lesson", qty: 2 }] },
    })).status).toBe(409);
    expect((await call(handler, "POST", "/live/orders", {
      body: { customerName: "Sam", customerEmail: "sam@example.co.uk", items: [{ sku: "hidden", qty: 1 }] },
    })).status).toBe(400);

    const orders = await call(handler, "GET", "/admin/live/orders", { token: owner });
    expect(orders.body.orders).toHaveLength(1);
    const orderId = orders.body.orders[0].id;
    const updated = await call(handler, "PATCH", `/admin/live/orders/${orderId}`, {
      token: owner, body: { status: "confirmed" },
    });
    expect(updated.body.order.status).toBe("confirmed");

    expect((await call(handler, "DELETE", "/admin/live/content/welcome", { token: owner })).status).toBe(200);
    expect((await call(handler, "GET", "/live/content")).body.content).toEqual([]);
    // Values travelled as bound parameters, never SQL text.
    expect(mock.calls.some((c) => c.sql.includes("Driving lesson"))).toBe(false);
    expect(mock.calls.some((c) => c.params.includes("Driving lesson"))).toBe(true);
  });

  it("postgres placeholders + prefix-aware live tables", async () => {
    expect(sqlApiConfig([], "kelik_").liveTables).toEqual({
      content: "kelik_live_content",
      products: "kelik_live_products",
      orders: "kelik_live_orders",
      forms: "kelik_live_forms",
    });
    expect(sqlApiConfig([], "shop_").liveTables.products).toBe("shop_live_products");
    const { handler, mock } = await handlerFor("postgres", "shop_");
    const owner = await login(handler, "owner@example.co.uk", "owner-pass-123");
    expect((await call(handler, "PUT", "/admin/live/products/mug", {
      token: owner,
      body: { sku: "mug", name: "Mug", priceMinor: 1250, stock: null, status: "published" },
    })).status).toBe(200);
    expect(mock.tables.has("shop_live_products")).toBe(true);
    expect(mock.calls.some((c) => c.sql.includes("$1"))).toBe(true);
    const products = await call(handler, "GET", "/live/products");
    expect(products.body.products[0]).toMatchObject({ sku: "mug", priceMinor: 1250, stock: null });
  });

  it("kelik.json sql.apiUrl is public-only and validated", () => {
    const ok = parseProjectJson(JSON.stringify({ sql: { apiUrl: "https://api.example.co.uk/" } }));
    expect(ok.project.sql).toEqual({ apiUrl: "https://api.example.co.uk" });
    const bad = parseProjectJson(JSON.stringify({ sql: { apiUrl: "mysql://user:pass@host/db" } }));
    expect(bad.project.sql).toBeNull();
    expect(bad.diagnostics.some((d) => d.severity === "error")).toBe(true);
    const secret = parseProjectJson(JSON.stringify({
      sql: { apiUrl: "https://api.example.co.uk", password: "nope" },
    }));
    expect(secret.diagnostics.some((d) => d.code === "KL3140")).toBe(true);
  });

  it("compiled page fetches live data and shop checkout posts to /live/orders", () => {
    const source = `PAGE "Shop"
HEAD
    TITLE "Shop"
    DESCRIPTION "Shop"
    CANONICAL "https://example.co.uk/shop.html"
END HEAD
BODY
    MAIN
        H1 "Shop"
        LINK
            TEXT "About"
            URL "about.html"
        END LINK
        IMAGE
            SOURCE "images/mug.jpg"
            ALT "Mug"
        END IMAGE
        SHOP "main"
            CURRENCY "£"
            COD TRUE
            PRODUCT "mug"
                NAME "Mug"
                PRICE "12.50"
                STOCK "5"
            END PRODUCT
        END SHOP
    END MAIN
END BODY
END PAGE
`;
    const result = compile(source, {
      sourceName: "shop.kelik",
      sql: { apiUrl: "https://api.example.co.uk" },
    });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain('href="../about/"');
    expect(result.html).toContain('src="../images/mug.jpg"');
    expect(result.html).toContain('href="https://example.co.uk/shop/"');
    expect(result.html).toContain("/live/content");
    expect(result.html).toContain("/live/products");
    expect(result.html).toContain("https://api.example.co.uk/live/orders");
    expect(result.html).not.toContain('href="about.html"');
    expect(result.html).not.toContain("DATABASE_URL");
  });
});

describe("clean URLs (no .html extension shown)", () => {
  it("maps page paths to clean public URLs and directory output files", () => {
    expect(cleanPagePath("index.html")).toBe("");
    expect(cleanPagePath("about.html")).toBe("about/");
    expect(cleanPagePath("blog/my-post.html")).toBe("blog/my-post/");
    expect(cleanPagePath("about/")).toBe("about/");
    expect(pageOutputPath("about.html")).toBe("about/index.html");
    expect(pageOutputPath("index.html")).toBe("index.html");
    expect(legacyPagePath("about.html")).toBe("about.html");
    expect(cleanAbsoluteUrl("https://example.co.uk", "prices.html")).toBe("https://example.co.uk/prices/");
    expect(cleanAbsoluteUrl("https://example.co.uk", "index.html")).toBe("https://example.co.uk/");
  });

  it("rewrites internal links/assets, leaves external and anchors alone", () => {
    const html = [
      '<a href="about.html">About</a>',
      '<a href="index.html#top">Home</a>',
      '<a href="https://other.example/page.html">External</a>',
      '<a href="#local">Anchor</a>',
      '<a href="mailto:hi@example.co.uk">Mail</a>',
      '<img src="images/a.jpg" srcset="images/a.jpg 1x, images/a@2x.jpg 2x">',
      '<link rel="canonical" href="https://example.co.uk/about.html">',
    ].join("");
    const out = rewriteCleanUrls(html, "about.html");
    expect(out).toContain('href="../about/"');
    expect(out).toContain('href="../#top"');
    expect(out).toContain('href="https://other.example/page.html"');
    expect(out).toContain('href="#local"');
    expect(out).toContain('href="mailto:hi@example.co.uk"');
    expect(out).toContain('src="../images/a.jpg"');
    expect(out).toContain("../images/a@2x.jpg 2x");
    expect(out).toContain('href="https://example.co.uk/about/"');
  });

  it("CSS url() rebases in style blocks/attributes but never corrupts JavaScript URL APIs", () => {
    const html = [
      "<style>.hero{background:url(images/hero.jpg)}@font-face{src:url('fonts/a.woff2')}</style>",
      '<div style="background-image:url(images/card.png)"></div>',
      "<script>var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['x']));" +
        "setTimeout(function(){URL.revokeObjectURL(a.href)},2000);" +
        "var u=new URL('about.html',location.href);</script>",
    ].join("");
    const out = rewriteCleanUrls(html, "try.html");
    expect(out).toContain("url(../images/hero.jpg)");
    expect(out).toContain("url('../fonts/a.woff2')");
    expect(out).toContain("url(../images/card.png)");
    // The playground-killing corruption: revokeObjectURL(a.href)
    // must survive byte-identical, as must other JS URL uses.
    expect(out).toContain("URL.revokeObjectURL(a.href)");
    expect(out).toContain("URL.createObjectURL(new Blob(['x']))");
    expect(out).toContain("new URL('about.html',location.href)");
    expect(out).not.toContain("revokeObjecturl");
  });

  it("sitemap and filled canonicals are clean", () => {
    const pages = [
      { path: "index.html", source: 'PAGE "Home"\nHEAD\n    TITLE "Home"\nEND HEAD\nBODY\n    MAIN\n        H1 "Home"\n    END MAIN\nEND BODY\nEND PAGE\n' },
      { path: "about.html", source: 'PAGE "About"\nHEAD\n    TITLE "About"\nEND HEAD\nBODY\n    MAIN\n        H1 "About"\n    END MAIN\nEND BODY\nEND PAGE\n' },
    ];
    const sitemap = buildSitemap(pages, "https://example.co.uk");
    expect(sitemap).toContain("<loc>https://example.co.uk/</loc>");
    expect(sitemap).toContain("<loc>https://example.co.uk/about/</loc>");
    expect(sitemap).not.toContain(".html</loc>");
    const filled = fillCanonicals(pages, "https://example.co.uk");
    expect(filled[1]?.source).toContain("https://example.co.uk/about/");
    expect(filled[1]?.source).not.toContain("about.html");
  });
});
