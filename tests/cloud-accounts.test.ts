import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS worker
import { handle } from "../cloud/accounts/src/index.js";
import { accountsUrl, DEFAULT_ACCOUNTS_URL } from "../src/agent/cloud-account.js";

function mockDb() {
  const users: any[] = [], sessions: any[] = [];
  return {
    users, sessions,
    prepare(sql: string) {
      let args: any[] = [];
      return {
        bind(...a: any[]) { args = a; return this; },
        async first() {
          if (sql.includes("FROM users WHERE email")) return users.find((u) => u.email === args[0]) ?? null;
          if (sql.includes("FROM users WHERE id")) return users.find((u) => u.id === args[0]) ?? null;
          if (sql.includes("FROM sessions")) {
            const s = sessions.find((x) => x.token_hash === args[0] && x.expires_at > args[1]);
            if (!s) return null;
            const u = users.find((x) => x.id === s.user_id);
            return { id: u.id, email: u.email, display_name: u.display_name };
          }
          return null;
        },
        async run() {
          if (sql.startsWith("INSERT INTO users")) users.push({ id: args[0], email: args[1], display_name: args[2], password_hash: args[3], password_salt: args[4], created_at: args[5] });
          if (sql.startsWith("INSERT INTO sessions")) sessions.push({ token_hash: args[0], user_id: args[1], expires_at: args[2] });
          if (sql.startsWith("DELETE FROM sessions WHERE token_hash")) { const i = sessions.findIndex((s) => s.token_hash === args[0]); if (i >= 0) sessions.splice(i, 1); }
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

describe("Kelik Accounts (Cloudflare Workers + D1)", () => {
  it("signup, login, me, logout — hashed only", async () => {
    const DB = mockDb(); const env = { DB };
    const up = await handle(req("/signup", { email: "A@Example.com", password: "correct horse battery", displayName: "A" }), env);
    expect(up.status).toBe(201);
    const { token } = await up.json();
    expect(DB.users[0].password_hash).not.toContain("correct");
    expect(DB.sessions[0].token_hash).not.toBe(token);
    const me = await handle(req("/me", undefined, token), env);
    expect((await me.json()).user.email).toBe("a@example.com");
    expect((await handle(req("/login", { email: "a@example.com", password: "wrong password x" }), env)).status).toBe(401);
    expect((await handle(req("/login", { email: "a@example.com", password: "correct horse battery" }), env)).status).toBe(200);
    await handle(req("/logout", {}, token), env);
    expect((await handle(req("/me", undefined, token), env)).status).toBe(401);
  });
  it("app ships connected to the accounts endpoint, overridable", () => {
    expect(accountsUrl({})).toBe(DEFAULT_ACCOUNTS_URL);
    expect(DEFAULT_ACCOUNTS_URL).toBe("https://kelik-accounts.pages.dev"); // custom domain not attached yet
    expect(accountsUrl({}, "https://staging.example.com/")).toBe("https://staging.example.com");
    expect(accountsUrl({ KELIK_ACCOUNTS_URL: "https://x.workers.dev/" }, "https://staging.example.com")).toBe("https://x.workers.dev");
  });
  it("website agent chat: login-gated, context passed, CORS", async () => {
    const DB = mockDb();
    let seen: any = null;
    const env = { DB, AI: { run: async (_m: string, opts: any) => { seen = opts; return { response: "Haan yar, sun raha hun." }; } } };
    expect((await handle(req("/chat", { message: "hi" }), env)).status).toBe(401);
    const up = await handle(req("/signup", { email: "b@example.com", password: "correct horse battery" }), env);
    const { token } = await up.json();
    const r = await handle(req("/chat", { message: "phir kya hua", history: [{ role: "user", content: "yar thak gaya" }, { role: "assistant", content: "aram karo" }] }, token), env);
    expect(r.status).toBe(200);
    expect((await r.json()).answer).toContain("sun raha");
    expect(seen.messages.map((m: any) => m.content).join(" ")).toContain("yar thak gaya");
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    const pre = await handle(new Request("https://accounts.test/chat", { method: "OPTIONS" }), env);
    expect(pre.status).toBe(204);
  });
});
