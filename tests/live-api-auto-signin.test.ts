/**
 * Live API auto address + auto sign-in (Zain, 2026-12-14):
 * localhost Studio already signed in + MySQL connected must open
 * Live API signed in — no manual API URL, no second password.
 * Hosted Studio takes the address automatically from the
 * website's sql.apiUrl. Both Studios share the byte-identical
 * screen, which must contain no API-address input at all.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";
import { createSqlApiHandler } from "../src/data/sql/api-template.js";
import { createMockSql } from "./mock-sql.js";

const KELIK_JSON = {
  name: "auto-demo",
  entry: "src/index.kelik",
  outDir: "dist",
  target: "html",
  layouts: { main: "layouts/main.kelik" },
  tokens: { brand: "#0B57D0", ink: "#14213D", paper: "#FFFFFF" },
  admin: true,
  pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
};
const LAYOUT = `LAYOUT "main"\nHEAD\n    TITLE "Demo"\nEND HEAD\nBODY\n    HEADER\n        TEXT "Demo"\n    END HEADER\n    SLOT\n    FOOTER\n        TEXT "Call us"\n    END FOOTER\nEND BODY\nEND LAYOUT\n`;
const INDEX = `PAGE "Home"\nHEAD\n    TITLE "Demo — Home"\n    DESCRIPTION "Lessons."\nEND HEAD\nLAYOUT "main"\nBODY\n    MAIN\n        SECTION\n            H1 "Learn to drive"\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n`;

function makeProject(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-live-auto-"));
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

async function setupStudio(mock: ReturnType<typeof createMockSql>) {
  const dir = makeProject();
  const store = new LocalStore(dir);
  const api = new EditorApi({
    storeFor: (id) => (id === "main" ? store : null),
    listSites: () => [{ id: "main", name: "auto-demo" }],
    mode: "studio",
    authStore: store,
    sqlExecutorFactory: async () => ({ query: mock.query, close: async () => undefined }),
  });
  const setup = await api.handle(req("POST", "/api/auth/setup", {
    username: "admin",
    password: "velvet compass harvest 42",
    database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true },
  }));
  const secret = (setup.json as { totpSecret: string }).totpSecret;
  const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
  const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
  const csrf = (confirm.json as { csrf: string }).csrf;
  const authed = (method: string, p: string, body?: unknown) =>
    api.handle(req(method, p, body, {
      headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317", host: "localhost:4317" },
    }));
  return { dir, store, api, authed };
}

describe("Live API auto address + auto sign-in", () => {
  it("localhost Studio session is the sign-in: health, read and write with no API URL and no second password", async () => {
    const mock = createMockSql();
    const { dir, store, authed } = await setupStudio(mock);
    // MySQL connected at install (as on Zain's localhost): choice
    // recorded in kelik.json, credentials in the Studio store.
    const config = JSON.parse(readFileSync(path.join(dir, "kelik.json"), "utf8")) as Record<string, unknown>;
    config.database = {
      backend: "mysql", host: "localhost", port: 3306,
      database: "kelik", username: "root", tablePrefix: "kelik_", ssl: false,
    };
    writeFileSync(path.join(dir, "kelik.json"), JSON.stringify(config, null, 2));
    await store.setDbCredentials({
      backend: "mysql",
      sql: {
        database: "kelik", username: "root", password: "",
        host: "localhost", port: 3306, tablePrefix: "kelik_", ssl: false,
      },
      updatedAt: new Date().toISOString(),
    });

    const health = await authed("GET", "/api/site/main/live-api/health");
    expect(health.status).toBe(200);
    expect((health.json as { backend: string }).backend).toBe("mysql");

    const empty = await authed("GET", "/api/site/main/live-api/admin/live/content");
    expect(empty.status).toBe(200);
    expect((empty.json as { content: unknown[] }).content).toEqual([]);

    const put = await authed("PUT", "/api/site/main/live-api/admin/live/content/welcome", {
      slug: "welcome", title: "Welcome", body: "Hello live", status: "published",
    });
    expect(put.status).toBe(200);

    const after = await authed("GET", "/api/site/main/live-api/admin/live/content");
    expect((after.json as { content: { slug: string }[] }).content.map((r) => r.slug)).toEqual(["welcome"]);

    const orders = await authed("GET", "/api/site/main/live-api/admin/live/orders");
    expect(orders.status).toBe(200);
  });

  it("anonymous and public routes are refused on the auto route", async () => {
    const mock = createMockSql();
    const { api, authed } = await setupStudio(mock);
    const anon = await api.handle(req("GET", "/api/site/main/live-api/admin/live/orders"));
    expect(anon.status).toBe(401);
    // Public generated-API surface is not exposed through Studio.
    const pub = await authed("GET", "/api/site/main/live-api/live/content");
    expect(pub.status).toBe(404);
    const login = await authed("POST", "/api/site/main/live-api/auth/login", { email: "a@b.c", password: "x" });
    expect(login.status).toBe(404);
  });

  it("no database connected yet: plain automatic message, no address to type", async () => {
    const mock = createMockSql();
    const { authed } = await setupStudio(mock);
    const res = await authed("GET", "/api/site/main/live-api/admin/live/content");
    expect(res.status).toBe(409);
    const message = (res.json as { error: { message: string } }).error.message;
    expect(message).toMatch(/signs in automatically/);
    expect(message).toMatch(/no API address to type/);
  });

  it("in-process core without trustedUser still requires the owner sign-in", async () => {
    const mock = createMockSql({
      users: [{ id: "u1", email: "owner@example.co.uk", password: "owner-pass-123", role: "owner" }],
    });
    const handler = createSqlApiHandler([], "mysql", "kelik_", {
      query: mock.query,
      secret: "test-secret-that-is-long-enough-123456",
    });
    const denied = await handler(new Request("https://api.test/admin/live/content"));
    expect(denied.status).toBe(401);
    const login = await handler(new Request("https://api.test/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "owner@example.co.uk", password: "owner-pass-123" }),
    }));
    expect(login.status).toBe(200);
  });

  it("both Studios: byte-identical screen, no manual API-address input, automatic wiring", () => {
    const root = path.join(__dirname, "..");
    const studio = readFileSync(path.join(root, "studio/live-api.js"), "utf8");
    const editor = readFileSync(path.join(root, "editor/ui/live-api.js"), "utf8");
    expect(editor).toBe(studio);
    expect(studio).not.toContain("apiInput");
    expect(studio).not.toContain('field("API address"');
    expect(studio).toContain("options.localBase");
    expect(studio).toContain("No API address to type and no second password");
    expect(studio).toContain("API address (automatic, from your website settings)");

    const admin = readFileSync(path.join(root, "editor/ui/admin.js"), "utf8");
    expect(admin).toContain('"/live-api"');
    expect(admin).toContain("localBase:");
    expect(admin).toContain("csrf: state.csrf");

    const parity = readFileSync(path.join(root, "studio/parity-screens.js"), "utf8");
    expect(parity).toContain("cfg?.sql?.apiUrl");
    expect(parity).toContain("{ apiUrl: configuredApiUrl }");
  });
});
