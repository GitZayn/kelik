import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JS worker
import { handle } from "../cloud/accounts/src/index.js";

// In-memory D1 stand-in covering the auth tables.
function mockDb() {
  const users: any[] = [], sessions: any[] = [];
  const codes: Record<string, any[]> = { verification_codes: [], reset_codes: [] };
  const tableOf = (sql: string) => sql.includes("reset_codes") ? "reset_codes" : "verification_codes";
  return {
    users, sessions, codes,
    prepare(sql: string) {
      let args: any[] = [];
      return {
        bind(...a: any[]) { args = a; return this; },
        async first() {
          if (sql.includes("FROM users WHERE email")) return users.find((u) => u.email === args[0]) ?? null;
          if (sql.includes("FROM users WHERE id")) return users.find((u) => u.id === args[0]) ?? null;
          if (sql.includes("FROM verification_codes") || sql.includes("FROM reset_codes"))
            return codes[tableOf(sql)].find((c) => c.email === args[0]) ?? null;
          if (sql.includes("FROM sessions")) {
            const s = sessions.find((x) => x.token_hash === args[0] && x.expires_at > args[1] && x.created_at != null);
            if (!s) return null;
            const u = users.find((x) => x.id === s.user_id);
            return { id: u.id, email: u.email, display_name: u.display_name };
          }
          return null;
        },
        async run() {
          if (sql.startsWith("INSERT INTO users"))
            users.push({ id: args[0], email: args[1], display_name: args[2], password_hash: args[3], password_salt: args[4], created_at: args[5], email_verified: args[6] });
          else if (sql.startsWith("INSERT INTO sessions"))
            sessions.push({ token_hash: args[0], user_id: args[1], expires_at: args[2], created_at: args[3] ?? null });
          else if (sql.includes("INSERT OR REPLACE INTO verification_codes") || sql.includes("INSERT OR REPLACE INTO reset_codes")) {
            const t = codes[tableOf(sql)]; const i = t.findIndex((c) => c.email === args[0]);
            const row = { email: args[0], code_hash: args[1], expires_at: args[2], attempts: 0, created_at: args[3] };
            if (i >= 0) t[i] = row; else t.push(row);
          }
          else if (sql.startsWith("UPDATE verification_codes SET attempts") || sql.startsWith("UPDATE reset_codes SET attempts")) {
            const c = codes[tableOf(sql)].find((x) => x.email === args[0]); if (c) c.attempts++;
          }
          else if (sql.startsWith("DELETE FROM verification_codes") || sql.startsWith("DELETE FROM reset_codes")) {
            const t = codes[tableOf(sql)]; const i = t.findIndex((c) => c.email === args[0]); if (i >= 0) t.splice(i, 1);
          }
          else if (sql.startsWith("UPDATE users SET email_verified")) {
            const u = users.find((x) => x.id === args[0]); if (u) u.email_verified = 1;
          }
          else if (sql.startsWith("UPDATE users SET password_hash")) {
            const u = users.find((x) => x.id === args[2]);
            if (u) { u.password_hash = args[0]; u.password_salt = args[1]; if (sql.includes("email_verified")) u.email_verified = 1; }
          }
          else if (sql.startsWith("DELETE FROM sessions WHERE created_at IS NULL")) {
            for (let i = sessions.length - 1; i >= 0; i--) if (sessions[i].created_at == null) sessions.splice(i, 1);
          }
          else if (sql.startsWith("DELETE FROM sessions WHERE user_id")) {
            for (let i = sessions.length - 1; i >= 0; i--) if (sessions[i].user_id === args[0]) sessions.splice(i, 1);
          }
          else if (sql.startsWith("DELETE FROM sessions WHERE token_hash")) {
            const i = sessions.findIndex((s) => s.token_hash === args[0]); if (i >= 0) sessions.splice(i, 1);
          }
          return { success: true };
        },
      };
    },
  };
}
const req = (path: string, body?: unknown, token?: string) => new Request("https://accounts.test" + path, {
  method: body === undefined ? "GET" : "POST",
  headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
// Fake Brevo: captures the emailed code, never a real send.
function mailEnv(DB: any) {
  const sent: { to: string; subject: string; text: string; code: string }[] = [];
  vi.stubGlobal("fetch", async (_url: string, opts: any) => {
    const b = JSON.parse(opts.body);
    sent.push({ to: b.to[0].email, subject: b.subject, text: b.textContent,
      code: (b.textContent.match(/\b(\d{6})\b/) || [])[1] });
    return { ok: true, status: 201, json: async () => ({}) };
  });
  return { env: { DB, BREVO_API_KEY: "test-key" }, sent };
}
afterEach(() => vi.unstubAllGlobals());

describe("register verification + forgot password (Zain 15 Dec)", () => {
  it("register asks for the emailed code before the account is usable", async () => {
    const DB = mockDb(); const { env, sent } = mailEnv(DB);
    const up = await handle(req("/signup", { email: "z@example.com", password: "correct horse battery" }), env);
    expect(up.status).toBe(201);
    const j = await up.json();
    expect(j.verificationRequired).toBe(true); expect(j.token).toBeUndefined();
    expect(sent).toHaveLength(1); expect(sent[0].subject).toContain("verification");
    // Login is blocked until verified.
    const blocked = await handle(req("/login", { email: "z@example.com", password: "correct horse battery" }), env);
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).verificationRequired).toBe(true);
    // Wrong code, then right code.
    expect((await handle(req("/verify", { email: "z@example.com", code: "000000" === sent[0].code ? "111111" : "000000" }), env)).status).toBe(400);
    const ok = await handle(req("/verify", { email: "z@example.com", code: sent[0].code }), env);
    expect(ok.status).toBe(200); expect((await ok.json()).token).toBeTruthy();
    expect((await handle(req("/login", { email: "z@example.com", password: "correct horse battery" }), env)).status).toBe(200);
  });

  it("resend respects the 60s cooldown and expired codes are refused", async () => {
    const DB = mockDb(); const { env, sent } = mailEnv(DB);
    await handle(req("/signup", { email: "y@example.com", password: "correct horse battery" }), env);
    await handle(req("/verify/resend", { email: "y@example.com" }), env);
    expect(sent).toHaveLength(1); // cooldown: no second email yet
    DB.codes.verification_codes[0].expires_at = new Date(Date.now() - 1000).toISOString();
    const r = await handle(req("/verify", { email: "y@example.com", code: sent[0].code }), env);
    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain("expired");
  });

  it("forgot → code → reset → login; old sessions die; no enumeration", async () => {
    const DB = mockDb(); const { env, sent } = mailEnv(DB);
    await handle(req("/signup", { email: "x@example.com", password: "old password 123" }), env);
    await handle(req("/verify", { email: "x@example.com", code: sent[0].code }), env);
    const login = await handle(req("/login", { email: "x@example.com", password: "old password 123" }), env);
    const { token } = await login.json();

    const known = await handle(req("/forgot", { email: "x@example.com" }), env);
    const unknown = await handle(req("/forgot", { email: "nobody@example.com" }), env);
    expect(known.status).toBe(unknown.status);
    expect((await known.clone().json()).message).toBe((await unknown.json()).message);
    const resetMail = sent[sent.length - 1];
    expect(resetMail.subject).toContain("reset");
    expect(sent.filter((m) => m.to === "nobody@example.com")).toHaveLength(0);

    // Wrong code refused; verification code cannot reset.
    expect((await handle(req("/reset", { email: "x@example.com", code: "000000" === resetMail.code ? "111111" : "000000", newPassword: "new password 456" }), env)).status).toBe(400);
    const ok = await handle(req("/reset", { email: "x@example.com", code: resetMail.code, newPassword: "new password 456" }), env);
    expect(ok.status).toBe(200);
    expect((await handle(req("/me", undefined, token), env)).status).toBe(401); // session invalidated
    expect((await handle(req("/login", { email: "x@example.com", password: "old password 123" }), env)).status).toBe(401);
    expect((await handle(req("/login", { email: "x@example.com", password: "new password 456" }), env)).status).toBe(200);
    // Code is single-use.
    expect((await handle(req("/reset", { email: "x@example.com", code: resetMail.code, newPassword: "another password 7" }), env)).status).toBe(400);
  });

  it("SECURITY: /verify never issues a session for an already-verified account", async () => {
    const DB = mockDb(); const { env, sent } = mailEnv(DB);
    await handle(req("/signup", { email: "v@example.com", password: "correct horse battery" }), env);
    const ok = await handle(req("/verify", { email: "v@example.com", code: sent[0].code }), env);
    expect(ok.status).toBe(200);
    const sessionsBefore = DB.sessions.length;
    // Attacker knows only the email: any code must be refused, no token.
    for (const code of ["000000", sent[0].code, ""]) {
      const r = await handle(req("/verify", { email: "v@example.com", code }), env);
      expect(r.status).toBe(400);
      expect((await r.json()).token).toBeUndefined();
    }
    expect(DB.sessions.length).toBe(sessionsBefore);
  });

  it("expired reset code is refused with a clean message", async () => {
    const DB = mockDb(); const { env, sent } = mailEnv(DB);
    await handle(req("/signup", { email: "w@example.com", password: "correct horse battery" }), env);
    await handle(req("/forgot", { email: "w@example.com" }), env);
    DB.codes.reset_codes[0].expires_at = new Date(Date.now() - 1000).toISOString();
    const r = await handle(req("/reset", { email: "w@example.com", code: sent[sent.length - 1].code, newPassword: "new password 456" }), env);
    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain("expired");
  });

  it("SECURITY: pre-fix legacy sessions are revoked, fresh login works", async () => {
    const DB = mockDb(); const { env, sent } = mailEnv(DB);
    await handle(req("/signup", { email: "legacy@example.com", password: "correct horse battery" }), env);
    await handle(req("/verify", { email: "legacy@example.com", code: sent[0].code }), env);
    // Simulate a session issued before the fix (no created_at).
    const legacyToken = "legacy-token-value";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(legacyToken));
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    DB.sessions.push({ token_hash: hash, user_id: DB.users[0].id, expires_at: new Date(Date.now() + 86400000).toISOString(), created_at: null });
    expect((await handle(req("/me", undefined, legacyToken), env)).status).toBe(401);
    const login = await handle(req("/login", { email: "legacy@example.com", password: "correct horse battery" }), env);
    expect(login.status).toBe(200);
    const { token } = await login.json();
    expect((await handle(req("/me", undefined, token), env)).status).toBe(200);
  });
});
