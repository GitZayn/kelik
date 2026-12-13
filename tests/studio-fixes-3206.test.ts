/**
 * 3.20.6 fixes 3–5 (editor Studio):
 * (3) first setup is database first (one time per website,
 *     permanent warning), then the owner login stored in that
 *     database; local-only clearly labelled if chosen.
 * (4) Local copy no longer promises switching; the selected
 *     database is locked — export/import only, change = start
 *     over (including re-installing the same kind).
 * (5) Form Inbox exists in editor Studio nav with a screen
 *     backed by the website's own database (list, empty state,
 *     detail fields, status, risk-gated delete).
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";
import type { SqlExecutor } from "../src/studio/database.js";
import { loginStorageFor } from "../src/studio/studio-logins.js";

const KELIK_JSON = {
  name: "fix-demo",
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
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-fix3206-"));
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

const LOCAL_CHOICE = { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true };

async function setupApi(
  sqlExecutorFactory?: (dialect: "mysql" | "postgres", conn: never) => Promise<SqlExecutor>,
  database: Record<string, unknown> = LOCAL_CHOICE,
) {
  const dir = makeProject();
  const store = new LocalStore(dir);
  const api = new EditorApi({
    storeFor: (id) => (id === "main" ? store : null),
    listSites: () => [{ id: "main", name: "fix-demo" }],
    mode: "studio",
    authStore: store,
    ...(sqlExecutorFactory ? { sqlExecutorFactory: sqlExecutorFactory as never } : {}),
  });
  // Install-time setup: the database choice (+ SQL connection,
  // when chosen) is given once here and installed at
  // setup-confirm — Studio never asks again after opening.
  const setup = await api.handle(req("POST", "/api/auth/setup", {
    username: "owner",
    password: "velvet compass harvest 42",
    database,
  }));
  const secret = (setup.json as { totpSecret: string }).totpSecret;
  const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
  const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
  const csrf = (confirm.json as { csrf: string }).csrf;
  const authed = (method: string, p: string, body?: unknown) =>
    api.handle(req(method, p, body, {
      headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317", host: "localhost:4317" },
    }));
  return { dir, store, api, authed, confirm };
}

describe("fix 3: database first, then owner login", () => {
  it("setup without a database choice is refused and creates no login", async () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const api = new EditorApi({
      storeFor: (id) => (id === "main" ? store : null),
      listSites: () => [{ id: "main", name: "fix-demo" }],
      mode: "studio",
      authStore: store,
    });
    const refused = await api.handle(req("POST", "/api/auth/setup", {
      username: "owner",
      password: "velvet compass harvest 42",
    }));
    expect((refused.json as { ok: boolean }).ok).toBe(false);
    expect((refused.json as { code: string }).code).toBe("KE-DB-FIRST");
    expect((refused.json as { error: string }).error).toMatch(/database first/i);
    const state = await api.handle(req("GET", "/api/auth/state"));
    expect((state.json as { setupRequired: boolean }).setupRequired).toBe(true);
    expect((state.json as { lockedWarning: string }).lockedWarning).toMatch(/permanent/);
  });

  it("permanent and local-only acknowledgements are required; choice is returned", async () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const api = new EditorApi({
      storeFor: (id) => (id === "main" ? store : null),
      listSites: () => [{ id: "main", name: "fix-demo" }],
      mode: "studio",
      authStore: store,
    });
    const noPermanent = await api.handle(req("POST", "/api/auth/setup", {
      username: "owner", password: "velvet compass harvest 42",
      database: { backend: "mysql" },
    }));
    expect((noPermanent.json as { code: string }).code).toBe("KE-DB-FIRST");
    expect((noPermanent.json as { error: string }).error).toMatch(/permanent/);
    const noLocalAck = await api.handle(req("POST", "/api/auth/setup", {
      username: "owner", password: "velvet compass harvest 42",
      database: { backend: "local", permanentConfirmed: true },
    }));
    expect((noLocalAck.json as { code: string }).code).toBe("KE-DB-FIRST");
    expect((noLocalAck.json as { error: string }).error).toMatch(/Local-only/);

    const { confirm } = await setupApi();
    expect((confirm.json as { database: string }).database).toBe("local");
    expect((confirm.json as { storage: { kind: string } }).storage.kind).toBe("local-only");
  });

  it("install setup installs the database and owner login together; never asked again", async () => {
    const { authed, confirm } = await setupApi();
    // The chosen database was installed at setup-confirm, once.
    expect((confirm.json as { databaseInstalled: boolean }).databaseInstalled).toBe(true);
    expect((confirm.json as { database: string }).database).toBe("local");

    const sites = await authed("GET", "/api/sites");
    expect((sites.json as { sites: { database: unknown }[] }).sites[0]?.database).toBe("local");

    // No second install prompt after opening: re-installing is locked.
    const install = await authed("POST", "/api/site/main/database/install", { backend: "local" });
    expect((install.json as { ok: boolean }).ok).toBe(false);
    expect((install.json as { code: string }).code).toBe("KE-DB-LOCKED");
    expect((install.json as { message: string }).message).toMatch(/locked/);
    expect((install.json as { message: string }).message).toMatch(/start over|starting over/);

    // The owner login already exists (created with the database
    // at install), so a second owner is refused.
    const secondOwner = await authed("POST", "/api/site/main/database/logins/create", {
      username: "siteowner", password: "velvet compass harvest 42", role: "owner", localOnlyConfirmed: true,
    });
    expect((secondOwner.json as { ok: boolean }).ok).toBe(false);
    expect((secondOwner.json as { message: string }).message).toMatch(/already has an owner/);

    // Local-only logins still need the explicit acknowledgement.
    const noAck = await authed("POST", "/api/site/main/database/logins/create", {
      username: "siteeditor", password: "velvet compass harvest 42", role: "editor",
    });
    expect((noAck.json as { code: string }).code).toBe("KE-DB-FIRST");
    const created = await authed("POST", "/api/site/main/database/logins/create", {
      username: "siteeditor", password: "velvet compass harvest 42", role: "editor", localOnlyConfirmed: true,
    });
    expect((created.json as { ok: boolean }).ok).toBe(true);
    expect((created.json as { storage: { kind: string } }).storage.kind).toBe("local-only");
  });

  it("editor UI install wizard: database (step 1), site + login (step 2), MFA (step 3)", () => {
    const admin = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");
    expect(admin).toContain("Install Kelik Studio — Step 1 of 3: database");
    expect(admin).toContain("Studio will not ask again");
    expect(admin).toContain("Step 2 of 3 — your website and admin login. Database: ");
    expect(admin).toContain("Entered once, at install.");
    expect(admin).toContain("Step 3 of 3 — two-factor authentication");
    expect(admin.indexOf("Step 1 of 3")).toBeLessThan(admin.indexOf("Step 2 of 3"));
    expect(admin.indexOf("Step 2 of 3")).toBeLessThan(admin.indexOf("Step 3 of 3"));
    expect(admin).not.toContain("First, create your admin login");
    expect(admin).not.toContain("databaseSetupRequired()");
    expect(admin).toContain("Local (local-only)");
  });
});

describe("fix 4: Local copy and the database lock", () => {
  it("no copy promises switching; local/github warnings say permanent/start over", () => {
    const admin = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");
    expect(admin).not.toMatch(/switch to a hosted database any time/i);
    expect(admin).not.toMatch(/decide later in the Database section/i);
    expect(admin).toContain("Local is permanent for this website");
    expect(loginStorageFor("local").warning).toMatch(/permanent/);
    expect(loginStorageFor("local").warning).not.toMatch(/Connect MySQL/);
    expect(loginStorageFor("github").warning).toMatch(/local-only/);
    expect(loginStorageFor("github").warning).not.toMatch(/switch to/);
  });

  it("re-installing the same kind is locked too; export/import still work", async () => {
    const { authed, confirm } = await setupApi();
    // Installed once at setup-confirm; every later install is locked.
    expect((confirm.json as { databaseInstalled: boolean }).databaseInstalled).toBe(true);
    const again = await authed("POST", "/api/site/main/database/install", { backend: "local" });
    expect((again.json as { ok: boolean }).ok).toBe(false);
    expect((again.json as { code: string }).code).toBe("KE-DB-LOCKED");
    expect((again.json as { message: string }).message).toMatch(/start over|starting over/);
    const other = await authed("POST", "/api/site/main/database/install", {
      backend: "mysql", database: "d", username: "u", password: "p", host: "localhost", tablePrefix: "kelik_",
    });
    expect((other.json as { code: string }).code).toBe("KE-DB-LOCKED");
    const exported = await authed("POST", "/api/site/main/database/export", {});
    expect((exported.json as { ok: boolean }).ok).toBe(true);
    const imported = await authed("POST", "/api/site/main/database/import", {
      export: (exported.json as { export: unknown }).export, riskConfirmed: true,
    });
    expect((imported.json as { ok: boolean }).ok).toBe(true);
    expect((imported.json as { message: string }).message).toMatch(/stays locked/);
  });
});

describe("fix 5: Form Inbox in editor Studio", () => {
  it("nav and screen exist with empty state, detail and risk-gated delete", () => {
    const admin = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");
    expect(admin).toContain('{ id: "inbox", label: "Form Inbox"');
    expect(admin).toContain("function renderInbox(main)");
    expect(admin).toContain("No form submissions yet");
    expect(admin).toContain('siteApi("/inbox")');
    expect(admin).toContain("Delete this form submission?");
    expect(admin).toContain("permanently deleted");
  });

  it("local inbox: list, status, risk-gated delete, then empty", async () => {
    const { dir, authed } = await setupApi();
    // Local database already installed at setup-confirm.
    const file = path.join(dir, ".kelik-history", "live-store.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({
      tables: {
        form_inbox: {
          version: 1,
          rows: [
            { id: "sub-1", form_name: "contact", status: "new", created_at: "2026-12-12T10:00:00.000Z",
              data: JSON.stringify({ name: "Aisha", email: "aisha@example.co.uk", message: "Lessons please", lesson: "manual" }) },
            { id: "sub-2", form_name: "contact", status: "replied", created_at: "2026-12-11T10:00:00.000Z",
              data: JSON.stringify({ name: "Ben", email: "ben@example.co.uk", message: "Price?" }) },
          ],
        },
      },
    }));

    const list = await authed("GET", "/api/site/main/inbox");
    const listJson = list.json as { ok: boolean; source: string; note: string; enquiries: { id: string; name: string; fields: Record<string, string> }[] };
    expect(listJson.ok).toBe(true);
    expect(listJson.source).toBe("local");
    expect(listJson.note).toMatch(/Local-only/);
    expect(listJson.enquiries.map((e) => e.id)).toEqual(["sub-1", "sub-2"]);
    expect(listJson.enquiries[0]?.fields.lesson).toBe("manual");

    const status = await authed("POST", "/api/site/main/inbox/status", { id: "sub-1", status: "done" });
    expect((status.json as { ok: boolean }).ok).toBe(true);

    const noRisk = await authed("POST", "/api/site/main/inbox/delete", { id: "sub-1" });
    expect((noRisk.json as { code: string }).code).toBe("KE-RISK");
    expect((noRisk.json as { message: string }).message).toMatch(/permanently/);

    const deleted = await authed("POST", "/api/site/main/inbox/delete", { id: "sub-1", riskConfirmed: true });
    expect((deleted.json as { ok: boolean }).ok).toBe(true);
    const after = await authed("GET", "/api/site/main/inbox");
    expect((after.json as { enquiries: { id: string }[] }).enquiries.map((e) => e.id)).toEqual(["sub-2"]);
  });

  it("database installed at setup: honest empty local inbox, no setup prompt again", async () => {
    const { authed, confirm } = await setupApi();
    expect((confirm.json as { databaseInstalled: boolean }).databaseInstalled).toBe(true);
    const list = await authed("GET", "/api/site/main/inbox");
    const json = list.json as { ok: boolean; backend: string; source: string; note: string; enquiries: unknown[] };
    expect(json.ok).toBe(true);
    expect(json.backend).toBe("local");
    expect(json.source).toBe("local");
    expect(json.enquiries).toEqual([]);
    expect(json.note).toMatch(/Local-only/);
  });

  it("MySQL inbox reads kelik_form_inbox and deletes with a bound parameter", async () => {
    const rows: Record<string, unknown>[] = [
      { id: "sql-1", form_name: "contact", status: "new", created_at: "2026-12-12T10:00:00.000Z",
        data: JSON.stringify({ name: "Cara", email: "cara@example.co.uk", message: "Hello" }) },
    ];
    const calls: { sql: string; params: unknown[] }[] = [];
    const executor: SqlExecutor = {
      async query(sql, params) {
        calls.push({ sql, params });
        const s = sql.replace(/\s+/g, " ").trim();
        if (/information_schema/i.test(s)) return [];
        if (/^SELECT id, form_name/i.test(s)) return rows.map((r) => ({ ...r }));
        if (/^DELETE FROM/i.test(s)) {
          const index = rows.findIndex((r) => r.id === params[0]);
          if (index >= 0) rows.splice(index, 1);
          return [];
        }
        return [];
      },
      async close() {},
    };
    // MySQL is chosen (with its connection) once in the install
    // setup and installed at setup-confirm via the fake executor.
    const { authed, confirm } = await setupApi(async () => executor, {
      backend: "mysql", permanentConfirmed: true,
      connection: {
        database: "mysite_db", username: "mysite_user",
        password: "canary-password-314", host: "localhost", tablePrefix: "kelik_",
      },
    });
    expect((confirm.json as { ok: boolean }).ok).toBe(true);
    expect((confirm.json as { database: string }).database).toBe("mysql");
    expect((confirm.json as { databaseInstalled: boolean }).databaseInstalled).toBe(true);
    // Never asked again: a later install attempt is locked.
    const reinstall = await authed("POST", "/api/site/main/database/install", {
      backend: "mysql", database: "mysite_db", username: "mysite_user",
      password: "canary-password-314", host: "localhost", tablePrefix: "kelik_",
    });
    expect((reinstall.json as { ok: boolean }).ok).toBe(false);
    expect((reinstall.json as { code: string }).code).toBe("KE-DB-LOCKED");

    const list = await authed("GET", "/api/site/main/inbox");
    const json = list.json as { source: string; enquiries: { id: string; name: string }[] };
    expect(json.source).toBe("backend");
    expect(json.enquiries[0]).toMatchObject({ id: "sql-1", name: "Cara" });
    expect(calls.some((c) => /CREATE TABLE IF NOT EXISTS `kelik_form_inbox`/.test(c.sql))).toBe(true);

    const deleted = await authed("POST", "/api/site/main/inbox/delete", { id: "sql-1", riskConfirmed: true });
    expect((deleted.json as { ok: boolean }).ok).toBe(true);
    const del = calls.find((c) => /^DELETE FROM/i.test(c.sql));
    expect(del?.sql).toContain("WHERE id = ?");
    expect(del?.sql).not.toContain("sql-1");
    expect(del?.params).toEqual(["sql-1"]);
    expect(rows).toEqual([]);
  });
});
