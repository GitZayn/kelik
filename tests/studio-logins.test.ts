import { describe, expect, it } from "vitest";
import {
  createStudioLogin,
  DATABASE_LOCKED_WARNING,
  databaseImportRiskLines,
  databaseLockedMessage,
  loginStorageFor,
  ONE_STUDIO_ONE_WEBSITE,
  publicStudioLogin,
  recoverStudioLogin,
  sqlCreateStudioLogins,
  sqlReadStudioLogins,
  sqlWriteStudioLogin,
  studioSetupSteps,
  verifyStudioLogin,
} from "../src/studio/studio-logins.js";
import type { SqlExecutor } from "../src/studio/database.js";

describe("Studio logins in the website's own database (3.20.5)", () => {
  it("database setup comes first, one time per website", () => {
    expect(loginStorageFor(null).kind).toBe("needs-database");
    expect(loginStorageFor(null).warning).toMatch(/database setup comes first/);
    const steps = studioSetupSteps({ backend: null, hasOwnerLogin: false });
    expect(steps[0]).toMatchObject({ id: "database", current: true, done: false });
    expect(steps[1]?.current).toBe(false);
    const afterDb = studioSetupSteps({ backend: "mysql", hasOwnerLogin: false });
    expect(afterDb[0]?.done).toBe(true);
    expect(afterDb[1]).toMatchObject({ id: "owner-login", current: true });
  });

  it("one Studio, one website isolation copy", () => {
    expect(ONE_STUDIO_ONE_WEBSITE).toMatch(/One Studio, one website/);
    expect(ONE_STUDIO_ONE_WEBSITE).toMatch(/My Sites is only a launcher/);
    expect(ONE_STUDIO_ONE_WEBSITE).toMatch(/never mix/);
  });

  it("local and GitHub are clearly labelled local-only with English warnings", () => {
    expect(loginStorageFor("local").kind).toBe("local-only");
    expect(loginStorageFor("local").warning).toMatch(/Local-only mode/);
    expect(loginStorageFor("github").kind).toBe("local-only");
    expect(loginStorageFor("github").warning).toMatch(/public/);
    expect(loginStorageFor("mysql").kind).toBe("database");
    expect(loginStorageFor("supabase").kind).toBe("database");
  });

  it("passwords are hashed only; wrong password refused", () => {
    const { account, recoveryCode } = createStudioLogin({
      username: "owner",
      password: "velvet compass harvest 42",
    });
    expect(account.hash).not.toContain("velvet");
    expect(JSON.stringify(account)).not.toContain("velvet compass");
    expect(recoveryCode).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4})+$/);
    expect(JSON.stringify(account)).not.toContain(recoveryCode!.replace(/-/g, ""));
    expect(verifyStudioLogin([account], "owner", "velvet compass harvest 42")?.username).toBe("owner");
    expect(verifyStudioLogin([account], "owner", "wrong password here")).toBeNull();
    expect(verifyStudioLogin([account], "nobody", "velvet compass harvest 42")).toBeNull();
    expect(publicStudioLogin(account)).not.toHaveProperty("hash");
  });

  it("owner recovery code is one-time and hashed", () => {
    const { account, recoveryCode } = createStudioLogin({
      username: "owner",
      password: "velvet compass harvest 42",
    });
    expect(() =>
      recoverStudioLogin([account], "owner", "AAAA-BBBB-CCCC-DDDD", "new strong password 99"),
    ).toThrow(/not valid/);
    recoverStudioLogin([account], "owner", recoveryCode!, "new strong password 99");
    expect(verifyStudioLogin([account], "owner", "new strong password 99")).not.toBeNull();
    expect(() =>
      recoverStudioLogin([account], "owner", recoveryCode!, "another password 123"),
    ).toThrow(/not valid/);
  });

  it("database is locked after setup: export/import only, change means start over", () => {
    expect(DATABASE_LOCKED_WARNING).toMatch(/permanent for this website/);
    expect(DATABASE_LOCKED_WARNING).toMatch(/cannot be changed or disconnected/);
    expect(DATABASE_LOCKED_WARNING).toMatch(/starting over/);
    expect(databaseLockedMessage("mysql")).toMatch(/locked/);
    expect(databaseLockedMessage("mysql")).toMatch(/new website setup from scratch/);
    expect(databaseImportRiskLines("mysql").join(" ")).toMatch(/same|existing mysql database/);
    expect(databaseImportRiskLines("mysql").join(" ")).toMatch(/Export your database first/);
    expect(databaseImportRiskLines("mysql").join(" ")).toMatch(/Studio logins are not imported/);
  });

  it("SQL storage: additive table, bound params, round-trip", async () => {
    const rows: Record<string, unknown>[] = [];
    const calls: { sql: string; params: unknown[] }[] = [];
    const executor: SqlExecutor = {
      async query(sql, params) {
        calls.push({ sql, params });
        if (/^SELECT/i.test(sql)) return rows;
        if (/^INSERT/i.test(sql)) {
          rows.length = 0;
          rows.push({
            username: params[0], role: params[1], password_hash: params[2],
            password_salt: params[3], totp_secret: params[4], last_totp_step: params[5],
            recovery_hash: params[6], recovery_salt: params[7], recovery_used_at: params[8],
            created_at: params[9], password_changed_at: params[10],
          });
        }
        return [];
      },
      async close() {},
    };
    expect(sqlCreateStudioLogins("mysql", "kelik_")).toMatch(/CREATE TABLE IF NOT EXISTS `kelik_studio_logins`/);
    expect(sqlCreateStudioLogins("postgres", "site_")).toMatch(/create table if not exists site_studio_logins/);
    const { account } = createStudioLogin({ username: "owner", password: "velvet compass harvest 42" });
    await sqlWriteStudioLogin(executor, "mysql", "kelik_", account);
    const insert = calls.find((c) => /^INSERT/i.test(c.sql));
    expect(insert?.sql).toContain("VALUES (?, ?, ?");
    expect(insert?.sql).not.toContain("velvet");
    const back = await sqlReadStudioLogins(executor, "mysql", "kelik_");
    expect(back[0]?.username).toBe("owner");
    expect(verifyStudioLogin(back, "owner", "velvet compass harvest 42")).not.toBeNull();
    expect(verifyStudioLogin(back, "owner", "nope nope nope")).toBeNull();
  });

  it("isolation: accounts of one website never verify in another", () => {
    const a = createStudioLogin({ username: "owner", password: "website A password 1" }).account;
    const b = createStudioLogin({ username: "owner", password: "website B password 2" }).account;
    expect(verifyStudioLogin([a], "owner", "website B password 2")).toBeNull();
    expect(verifyStudioLogin([b], "owner", "website A password 1")).toBeNull();
  });
});

import { autoTablePlan, runAutoTables, supabaseAutoTablesSql, CORE_TABLES } from "../src/studio/auto-tables.js";
import { planSqlInstall } from "../src/studio/database.js";

describe("auto tables at setup (3.20.5)", () => {
  it("creates logins/pages/posts/media/shop/inbox/settings/versions", () => {
    const plan = autoTablePlan("mysql", "kelik_");
    const names = plan.map((t) => t.name);
    for (const n of ["kelik_studio_logins","kelik_pages","kelik_posts","kelik_media","kelik_products","kelik_orders","kelik_customers","kelik_form_inbox","kelik_settings","kelik_versions"]) {
      expect(names).toContain(n);
    }
    expect(CORE_TABLES.length).toBe(9);
    for (const t of plan) expect(t.sql).toMatch(/CREATE TABLE IF NOT EXISTS/);
    expect(plan.map((t) => t.sql).join("\n")).not.toMatch(/\bDROP\b|TRUNCATE/i);
  });

  it("idempotent rerun: existing tables untouched, success check", async () => {
    const created = new Set<string>();
    const executor = { async query(sql: string) {
      const m = sql.match(/CREATE TABLE IF NOT EXISTS `(\w+)`/i);
      if (m) created.add(m[1] as string);
      return [];
    } };
    const first = await runAutoTables(executor, "mysql", "kelik_", new Set());
    expect(first.ok).toBe(true);
    expect(first.progress.every((p) => p.status === "created")).toBe(true);
    expect(first.message).toMatch(/Success check passed/);
    const second = await runAutoTables(executor, "mysql", "kelik_", created);
    expect(second.ok).toBe(true);
    expect(second.progress.every((p) => p.status === "exists")).toBe(true);
  });

  it("failure stops with English alert, rerun resumes safely", async () => {
    let fail = true;
    const executor = { async query(sql: string) {
      if (fail && sql.includes("kelik_orders")) throw new Error("permission denied");
      return [];
    } };
    const r = await runAutoTables(executor, "mysql", "kelik_", new Set());
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Setup stopped while creating the Shop orders table/);
    expect(r.message).toMatch(/Nothing was deleted/);
    expect(r.message).toMatch(/run setup again/);
    fail = false;
    const retry = await runAutoTables(executor, "mysql", "kelik_", new Set(r.progress.filter(p=>p.status==="created").map(p=>p.step)));
    expect(retry.ok).toBe(true);
  });

  it("install plan includes auto tables; Supabase SQL snapshot", () => {
    const plan = planSqlInstall([], "postgres", "site_", new Map());
    expect(plan.steps.some((s) => s.sql.includes("site_studio_logins"))).toBe(true);
    expect(plan.steps.some((s) => s.sql.includes("site_orders"))).toBe(true);
    const sql = supabaseAutoTablesSql("kelik_");
    expect(sql).toContain("create table if not exists kelik_studio_logins");
    expect(sql).toContain("alter table kelik_studio_logins enable row level security;");
    expect(sql).toMatch(/NO public policies/);
  });
});
