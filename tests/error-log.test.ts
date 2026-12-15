import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  appendErrorLog, buildErrorEntry, cleanUserError, readErrorLog, redactErrorText,
} from "../src/agent/error-log.js";
// @ts-expect-error plain JS worker
import { handle } from "../cloud/accounts/src/index.js";

describe("Kelik error log — clean user message, real error logged", () => {
  it("internal errors never reach the user", () => {
    expect(cleanUserError(new Error("Failed to fetch"))).not.toContain("Failed to fetch");
    expect(cleanUserError(new Error(
      "Cloudflare vision needs the one-time model license agreed on the Zee Developers Cloudflare account.",
    ))).toBe("I couldn't do that just now. Please try again in a little while.");
    expect(cleanUserError(new Error("AI binding missing"))).not.toContain("binding");
    // Safe, actionable messages pass through.
    expect(cleanUserError(new Error("That email or password is not right.")))
      .toBe("That email or password is not right.");
    expect(cleanUserError(new Error("Your free daily image limit is used up. It resets tomorrow.")))
      .toContain("limit is used up");
  });

  it("redacts emails, tokens, keys, urls and home paths", () => {
    const out = redactErrorText(
      "fail for a@example.com Bearer abc.def token=xyz sk-1234567890 https://x.test/?k=1 C:\\Users\\zain\\file");
    expect(out).not.toContain("a@example.com");
    expect(out).not.toContain("abc.def");
    expect(out).not.toContain("sk-1234567890");
    expect(out).not.toContain("x.test");
    expect(out).not.toContain("zain");
  });

  it("local log file appends JSON lines and reads back", () => {
    const file = join(mkdtempSync(join(tmpdir(), "kelik-err-")), "kelik-errors.log");
    appendErrorLog(file, buildErrorEntry("desktop", "vision_failed",
      new Error("license not agreed for a@example.com"), { route: "/vision/describe" }));
    appendErrorLog(file, buildErrorEntry("web", "fetch_failed", new Error("Failed to fetch")));
    const rows = readErrorLog(file);
    expect(rows).toHaveLength(2);
    expect(rows[0].code).toBe("vision_failed");
    expect(readFileSync(file, "utf8")).not.toContain("a@example.com");
  });

  it("cloud: vision failure logs centrally, user gets clean message", async () => {
    const inserts: any[] = [];
    const DB = {
      prepare(sql: string) {
        let args: any[] = [];
        return {
          bind(...a: any[]) { args = a; return this; },
          async first() {
            if (sql.includes("FROM sessions")) return { id: "u1", email: "a@example.com", display_name: "A" };
            if (sql.includes("FROM ai_usage")) return null;
            return null;
          },
          async run() {
            if (sql.startsWith("INSERT INTO error_logs")) inserts.push(args);
            return { success: true, meta: { changes: 1 } };
          },
          async all() { return { results: [] }; },
        };
      },
    };
    const env = { DB, AI: { run: async () => { throw new Error("5016 agree to license for a@example.com"); } } };
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");
    const r = await handle(new Request("https://accounts.test/vision/describe", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer tok" },
      body: JSON.stringify({ imageBase64: png, mimeType: "image/png", question: "what?" }),
    }), env);
    expect(r.status).toBe(502);
    const body = await r.json();
    expect(body.error).toBe("I couldn't read that image just now. Please try again in a little while.");
    expect(JSON.stringify(body)).not.toContain("license");
    expect(inserts.length).toBeGreaterThan(0);
    expect(JSON.stringify(inserts)).not.toContain("a@example.com");
    expect(JSON.stringify(inserts)).toContain("vision_model_failed");
  });

  it("cloud: client error report needs consent, admin can read log", async () => {
    const rows: any[] = [];
    let consent = 0;
    const DB = {
      prepare(sql: string) {
        let args: any[] = [];
        return {
          bind(...a: any[]) { args = a; return this; },
          async first() {
            if (sql.includes("FROM sessions")) return { id: "u1", email: "a@example.com", display_name: "A" };
            if (sql.includes("FROM learning_consent")) return { enabled: consent };
            return null;
          },
          async run() {
            if (sql.startsWith("INSERT INTO error_logs"))
              rows.push({ source: args[1], code: args[2], message: args[3], route: args[4], app_version: args[5], platform: args[6], fingerprint: args[7], created_at: args[8] });
            return { success: true, meta: { changes: 1 } };
          },
          async all() { return { results: rows }; },
        };
      },
    };
    const env = { DB, LEARNING_ADMIN_TOKEN: "admin-token-1234567890" };
    const report = (token = "tok") => handle(new Request("https://accounts.test/errors/report", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ errors: [{ source: "web", code: "fetch_failed", message: "Failed to fetch a@example.com", route: "/vision/describe" }] }),
    }), env);
    expect((await report()).status).toBe(403); // consent off
    consent = 1;
    const ok = await report();
    expect(ok.status).toBe(200);
    expect((await ok.json()).accepted).toBe(1);
    expect(rows[0].message).not.toContain("a@example.com");
    const admin = await handle(new Request("https://accounts.test/admin/errors", {
      headers: { authorization: "Bearer admin-token-1234567890" },
    }), env);
    expect(admin.status).toBe(200);
    const data = await admin.json();
    expect(data.errors).toHaveLength(1);
    expect(Object.values(data.summary)).toContain(1);
    const denied = await handle(new Request("https://accounts.test/admin/errors"), env);
    expect(denied.status).toBe(401);
  });

  it("web agent page: clean errors + reporting, no raw leak", async () => {
    const { readFileSync: read, existsSync } = await import("node:fs");
    const file = join(process.cwd(), "..", "zarvik", "site-v2", "keep", "agent.html");
    if (!existsSync(file)) return; // sibling repo absent in CI
    const html = read(file, "utf8");
    if (!html.trim()) return;
    expect(html).toContain("/errors/report");
    expect(html).toContain("cleanError");
    expect(html).not.toContain("wait.lastChild.textContent=e.message");
    expect(html).not.toContain('throw new Error(j.error');
  });
});
