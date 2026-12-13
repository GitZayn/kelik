import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { describe, expect, it } from "vitest";
import { generateSqlApiCore } from "../src/data/sql/api-template.js";
import { createMockSql } from "./mock-sql.js";

const ROOT = "/tmp/kelik-e2e-live";
const API_PORT = 8792;
const WEB_PORT = 8793;
const SECRET = "e2e-secret-that-is-long-enough-123456";

function page(title: string, body: string, canonical: string): string {
  return `PAGE "${title}"
HEAD
    TITLE "${title} | E2E Driving"
    DESCRIPTION "${title} page"
    CANONICAL "https://example.co.uk/${canonical}"
END HEAD
BODY
    MAIN
        H1 "${title}"
${body}
    END MAIN
END BODY
END PAGE
`;
}

const CHROME = "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const canRun = existsSync(CHROME) && existsSync(join(process.cwd(), "dist/cli.js"));

describe.skipIf(!canRun)("E2E sample site: clean URLs + Live API no-redeploy", () => {
  it("builds, serves, edits via API, reloads, orders", async () => {
    rmSync(ROOT, { recursive: true, force: true });
    mkdirSync(join(ROOT, "src"), { recursive: true });
    mkdirSync(join(ROOT, "images"), { recursive: true });
    // 1x1 png
    writeFileSync(join(ROOT, "images/mug.png"), Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64"));
    writeFileSync(join(ROOT, "kelik.json"), JSON.stringify({
      name: "e2e-driving", version: "1.0.0", outDir: "dist", target: "html", admin: true,
      sql: { apiUrl: `http://127.0.0.1:${API_PORT}` },
      pages: [
        { file: "src/index.kelik", label: "Home", path: "index.html" },
        { file: "src/about.kelik", label: "About", path: "about.html" },
        { file: "src/prices.kelik", label: "Prices", path: "prices.html" },
        { file: "src/post.kelik", label: "Post", path: "blog/my-post.html" },
        { file: "src/shop.kelik", label: "Shop", path: "shop.html" },
      ],
    }, null, 2));
    writeFileSync(join(ROOT, "src/index.kelik"), page("Home", `        LIVECONTENT "welcome"
            TITLE "Snapshot welcome"
            BODY "Snapshot body"
        END LIVECONTENT
        LINK
            TEXT "About us"
            URL "about.html"
        END LINK
        FORM "Contact"
            INPUT
                TYPE "TEXT"
                NAME "name"
                LABEL "Your name"
            END INPUT
            INPUT
                TYPE "EMAIL"
                NAME "email"
                LABEL "Your email"
            END INPUT
            BUTTON
                TEXT "Send enquiry"
                ACTION "SUBMIT_FORM"
            END BUTTON
        END FORM`, ""));
    writeFileSync(join(ROOT, "src/about.kelik"), page("About", `        P "About text"
        IMAGE
            SOURCE "images/mug.png"
            ALT "Mug"
        END IMAGE`, "about.html"));
    writeFileSync(join(ROOT, "src/prices.kelik"), page("Prices", `        P "Prices text"`, "prices.html"));
    writeFileSync(join(ROOT, "src/post.kelik"), page("My Post", `        P "Post text"
        LINK
            TEXT "Prices"
            URL "../prices.html"
        END LINK`, "blog/my-post.html"));
    writeFileSync(join(ROOT, "src/shop.kelik"), page("Shop", `        SHOP "main"
            CURRENCY "£"
            COD TRUE
            PRODUCT "lesson"
                NAME "Driving lesson"
                PRICE "45.00"
                STOCK "3"
            END PRODUCT
        END SHOP`, "shop.html"));

    execFileSync("node", [join(process.cwd(), "dist/cli.js"), "build", ROOT], { stdio: "pipe" });
    const dist = join(ROOT, "dist");
    for (const f of ["index.html", "about/index.html", "about.html", "prices/index.html",
      "blog/my-post/index.html", "blog/my-post.html", "shop/index.html", "admin/live-api.js", "_headers"]) {
      expect(existsSync(join(dist, f)), f).toBe(true);
    }
    const aboutHtml = readFileSync(join(dist, "about/index.html"), "utf8");
    expect(aboutHtml).toContain('href="https://example.co.uk/about/"');
    expect(aboutHtml).toContain('src="../images/mug.png"');
    expect(aboutHtml).not.toContain('href="about.html"');
    expect(readFileSync(join(dist, "about.html"), "utf8")).toContain('url=about/');
    expect(readFileSync(join(dist, "_headers"), "utf8")).toContain("connect-src 'self' https: http://localhost:*");

    // API server from the generated core + in-memory SQL mock.
    const core = generateSqlApiCore([], "mysql");
    const mod = (await import(`data:text/javascript,${encodeURIComponent(core)}`)) as {
      createKelikSqlApi: (o: unknown) => (r: Request) => Promise<Response>;
    };
    const mock = createMockSql({
      users: [{ id: "u1", email: "owner@example.co.uk", password: "owner-pass-123", role: "owner" }],
    });
    const handler = mod.createKelikSqlApi({ query: mock.query, secret: SECRET });
    const api = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = Buffer.concat(chunks);
      const response = await handler(new Request(`http://127.0.0.1:${API_PORT}${req.url}`, {
        method: req.method, headers: req.headers as Record<string, string>,
        body: ["GET", "HEAD"].includes(req.method ?? "GET") || body.length === 0 ? undefined : body,
      }));
      res.statusCode = response.status;
      response.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
    await new Promise<void>((r) => api.listen(API_PORT, "127.0.0.1", r));

    const web = createServer((req, res) => {
      const url = decodeURIComponent((req.url ?? "/").split("?")[0] as string);
      let file = join(dist, url);
      if (url.endsWith("/")) file = join(dist, url, "index.html");
      if (!existsSync(file)) { res.statusCode = 404; res.end("not found"); return; }
      res.setHeader("Content-Type", file.endsWith(".html") ? "text/html" : "application/octet-stream");
      res.end(readFileSync(file));
    });
    await new Promise<void>((r) => web.listen(WEB_PORT, "127.0.0.1", r));

    const apiCall = async (method: string, path: string, body?: unknown, token?: string) => {
      const res = await fetch(`http://127.0.0.1:${API_PORT}${path}`, {
        method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json()) as Record<string, any> };
    };
    const login = await apiCall("POST", "/auth/login", { email: "owner@example.co.uk", password: "owner-pass-123" });
    expect(login.status).toBe(200);
    const token = login.body.token as string;
    // Seed like the owner would in Studio Live API screen.
    expect((await apiCall("PUT", "/admin/live/content/welcome",
      { slug: "welcome", title: "Live welcome", excerpt: "Live excerpt", body: "Live body", status: "published" }, token)).status).toBe(200);
    expect((await apiCall("PUT", "/admin/live/products/lesson",
      { sku: "lesson", name: "Driving lesson", priceMinor: 4500, stock: 3, status: "published" }, token)).status).toBe(200);

    const browser = await chromium.launch({
      executablePath: CHROME,
      args: ["--no-sandbox"],
    });
    try {
      const pg = await browser.newPage();
      const errors: string[] = [];
      pg.on("pageerror", (e) => errors.push(String(e)));
      await pg.goto(`http://127.0.0.1:${WEB_PORT}/`);
      await pg.waitForFunction(() =>
        document.querySelector('[data-kelik-live-content="welcome"] h2')?.textContent === "Live welcome");
      const excerpt = await pg.textContent('[data-kelik-field="excerpt"]');
      expect(excerpt).toBe("Live excerpt");
      const aboutHref = await pg.getAttribute('a[href$="about/"]', "href");
      expect(aboutHref).toContain("about/");

      // Form enquiry -> live inbox (no ACTION authored).
      await pg.fill('form input[name="name"], form input[type="text"]', "Sam");
      await pg.fill('form input[type="email"]', "sam@example.co.uk");
      await pg.click('form button[type="submit"], form button');
      await pg.waitForTimeout(800);
      const forms = await apiCall("GET", "/admin/live/forms", undefined, token);
      expect(forms.body.forms?.length).toBe(1);

      // Studio edit: change content + price, add a NEW product. No rebuild.
      const indexBefore = readFileSync(join(dist, "index.html"), "utf8");
      await apiCall("PUT", "/admin/live/content/welcome",
        { slug: "welcome", title: "Edited welcome", excerpt: "Edited excerpt", body: "Edited body", status: "published" }, token);
      await apiCall("PUT", "/admin/live/products/lesson",
        { sku: "lesson", name: "Driving lesson", priceMinor: 5000, stock: 3, status: "published" }, token);
      await apiCall("PUT", "/admin/live/products/mug",
        { sku: "mug", name: "Kelik mug", priceMinor: 1250, stock: 5, status: "published" }, token);
      await pg.reload();
      await pg.waitForFunction(() =>
        document.querySelector('[data-kelik-live-content="welcome"] h2')?.textContent === "Edited welcome");
      expect(readFileSync(join(dist, "index.html"), "utf8")).toBe(indexBefore); // no redeploy

      // Clean URL navigation + legacy redirect.
      await pg.goto(`http://127.0.0.1:${WEB_PORT}/about.html`);
      await pg.waitForURL(`**/about/`);
      await pg.goto(`http://127.0.0.1:${WEB_PORT}/blog/my-post/`);
      expect(await pg.textContent("h1")).toContain("My Post");

      // Shop: live price, new product card appended, cart, COD checkout.
      await pg.goto(`http://127.0.0.1:${WEB_PORT}/shop/`);
      await pg.waitForSelector('[data-kelik-card="mug"]');
      const lessonPrice = await pg.textContent('[data-kelik-card="lesson"] [data-kelik-price-for]');
      expect(lessonPrice).toContain("50.00");
      await pg.click('[data-kelik-add="mug"]');
      await pg.click('[data-kelik-add="lesson"]');
      await pg.fill("[data-kelik-name]", "Sam");
      await pg.fill("[data-kelik-email]", "sam@example.co.uk");
      await pg.fill("[data-kelik-address]", "1 High Street");
      await pg.click('[data-kelik-pay="cod"]');
      await pg.waitForFunction(() =>
        (document.querySelector("[data-kelik-shop-status]")?.textContent ?? "").includes("Order placed"));
      const orders = await apiCall("GET", "/admin/live/orders", undefined, token);
      expect(orders.body.orders).toHaveLength(1);
      expect(orders.body.orders[0].totalMinor).toBe(6250); // server-priced 5000+1250
      const products = await apiCall("GET", "/live/products");
      const mug = products.body.products.find((p: any) => p.sku === "mug");
      expect(mug.stock).toBe(4);
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
      api.close();
      web.close();
    }
  }, 90000);
});
