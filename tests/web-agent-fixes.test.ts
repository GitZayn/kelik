import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JS worker
import { handle, fallbackAnswer } from "../cloud/accounts/src/index.js";

const webUrl = new URL("../../zarvik/site-v2/keep/agent.html", import.meta.url);
const web = existsSync(webUrl) ? readFileSync(webUrl, "utf8") : "";
// Sibling website repo is absent in CI: web assertions skip
// cleanly there and still assert locally when present.
const webIt = web.trim() ? it : it.skip;

function mockDb() {
  const users: any[] = [], sessions: any[] = [], codes: any[] = [];
  return {
    users, sessions, codes,
    prepare(sql: string) {
      let args: any[] = [];
      return {
        bind(...a: any[]) { args = a; return this; },
        async first() {
          if (sql.includes("FROM verification_codes")) return codes.find((c) => c.email === args[0]) ?? null;
          if (sql.includes("SELECT email_verified FROM users")) {
            const u = users.find((x) => x.id === args[0]); return u ? { email_verified: u.email_verified } : null;
          }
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
          if (sql.startsWith("INSERT INTO users"))
            users.push({ id: args[0], email: args[1], display_name: args[2], password_hash: args[3], password_salt: args[4], created_at: args[5], email_verified: args[6] ?? 1 });
          if (sql.startsWith("INSERT INTO sessions")) sessions.push({ token_hash: args[0], user_id: args[1], expires_at: args[2] });
          if (sql.startsWith("INSERT OR REPLACE INTO verification_codes")) {
            const i = codes.findIndex((c) => c.email === args[0]);
            const row = { email: args[0], code_hash: args[1], expires_at: args[2], attempts: 0, created_at: args[3] };
            if (i >= 0) codes[i] = row; else codes.push(row);
          }
          if (sql.startsWith("UPDATE verification_codes SET attempts")) {
            const c = codes.find((x) => x.email === args[0]); if (c) c.attempts += 1;
          }
          if (sql.startsWith("UPDATE users SET email_verified")) {
            const u = users.find((x) => x.id === args[0]); if (u) u.email_verified = 1;
          }
          if (sql.startsWith("DELETE FROM verification_codes")) {
            const i = codes.findIndex((c) => c.email === args[0]); if (i >= 0) codes.splice(i, 1);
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

describe("clean errors — no internal talk to user", () => {
  it("fallback never mentions model/limit/provider", () => {
    for (const q of ["open browser", "price kitne hai", "kuch batao", "hello"]) {
      const a = fallbackAnswer(q);
      expect(a).not.toMatch(/big model|bara model|cloudflare|licen[cs]e|limit|busy/i);
    }
  });
  webIt("page sanitizes answers and fallback is clean", () => {
    expect(web).toContain("cleanAnswer");
    expect(web).not.toContain("The big model is busy");
    expect(web).not.toContain("Bara model abhi busy");
  });
});

describe("register verification code", () => {
  it("signup emails a code, verify finishes, unverified login blocked", async () => {
    const DB = mockDb();
    let sentCode = "";
    vi.stubGlobal("fetch", async (_url: string, opts: any) => {
      sentCode = JSON.parse(opts.body).textContent.match(/\d{6}/)[0];
      return { ok: true, status: 201 };
    });
    const env = { DB, BREVO_API_KEY: "test-key" };
    const up = await handle(req("/signup", { email: "new@example.com", password: "correct horse battery" }), env);
    expect(up.status).toBe(201);
    const upJson = await up.json();
    expect(upJson.verificationRequired).toBe(true);
    expect(upJson.token).toBeUndefined();
    expect(sentCode).toMatch(/^\d{6}$/);
    expect(DB.codes[0].code_hash).not.toContain(sentCode);
    const blocked = await handle(req("/login", { email: "new@example.com", password: "correct horse battery" }), env);
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).verificationRequired).toBe(true);
    const wrong = await handle(req("/verify", { email: "new@example.com", code: "000000" === sentCode ? "111111" : "000000" }), env);
    expect(wrong.status).toBe(400);
    const ok = await handle(req("/verify", { email: "new@example.com", code: sentCode }), env);
    expect(ok.status).toBe(200);
    const { token } = await ok.json();
    expect(token).toBeTruthy();
    expect(DB.users[0].email_verified).toBe(1);
    expect((await handle(req("/login", { email: "new@example.com", password: "correct horse battery" }), env)).status).toBe(200);
    vi.unstubAllGlobals();
  });
  webIt("page has code entry + resend", () => {
    expect(web).toContain('id="verifyCode"');
    expect(web).toContain('api("/verify"');
    expect(web).toContain('api("/verify/resend"');
  });
});

describe("image send + licence agreed internally", () => {
  it("vision retries after internal license agree, clean model field", async () => {
    const DB = mockDb();
    const calls: any[] = [];
    const env = { DB, AI: { run: async (model: string, opts: any) => {
      calls.push({ model, opts });
      if (opts.prompt === "agree") return { response: "agreed" };
      if (calls.filter((c) => c.opts.prompt !== "agree").length === 1)
        throw new Error("Please agree to the license");
      return { response: "A person lying in bed. Text in the image: none." };
    } } };
    const up = await handle(req("/signup", { email: "img@example.com", password: "correct horse battery" }), env);
    const { token } = await up.json();
    const r = await handle(req("/vision/describe",
      { imageBase64: "data:image/jpeg;base64,/9j/abc", mimeType: "image/png", question: "What is this" }, token), env);
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.answer).toContain("person");
    expect(j.model).toBe("Kelik");
    expect(calls.some((c) => c.opts.prompt === "agree")).toBe(true);
  });
  webIt("page downscales phone photos before sending", () => {
    expect(web).toContain("createImageBitmap");
    expect(web).toContain("1024/Math.max(w,h)");
    expect(web).toContain('toDataURL("image/jpeg",0.8)');
  });
});

describe("mobile browser open + camera switch", () => {
  webIt("open/search commands open browser with tappable fallback link", () => {
    expect(web).toContain("browserTarget");
    expect(web).toContain('window.open(target.url,"_blank","noopener")');
    expect(web).toContain("Open browser");
    expect(web).toContain("google.com/search?q=");
  });
  webIt("camera can switch front/back", () => {
    expect(web).toContain('id="cameraSwitch"');
    expect(web).toContain("switchCamera");
    expect(web).toContain('cameraFacing==="user"?"environment":"user"');
    expect(web).toContain("facingMode:{ideal:cameraFacing}");
  });
});
