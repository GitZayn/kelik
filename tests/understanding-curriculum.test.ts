import { describe, expect, it, vi, afterEach } from "vitest";
// @ts-expect-error plain JS worker
import { handle, solveMathAnswer, entityAnswer, resolveFollowUp, fallbackAnswer } from "../cloud/accounts/src/index.js";
import { solveMath, parseVoiceIntent } from "../src/agent/voice-interface.js";
import { entityAnswer as desktopEntity } from "../src/agent/web-answer.js";

afterEach(() => vi.unstubAllGlobals());

function mockDb() {
  const users: any[] = [], sessions: any[] = [];
  return { prepare(sql: string) { let args: any[] = []; return {
    bind(...a: any[]) { args = a; return this; },
    async first() {
      if (sql.includes("FROM users WHERE email")) return users.find((u) => u.email === args[0]) ?? null;
      if (sql.includes("FROM sessions")) { const s = sessions.find((x) => x.token_hash === args[0]);
        const u = s && users.find((x) => x.id === s.user_id);
        return u ? { id: u.id, email: u.email, display_name: u.display_name } : null; }
      return null; },
    async run() {
      if (sql.startsWith("INSERT INTO users")) users.push({ id: args[0], email: args[1], display_name: args[2], password_hash: args[3], password_salt: args[4] });
      if (sql.startsWith("INSERT INTO sessions")) sessions.push({ token_hash: args[0], user_id: args[1], expires_at: args[2] });
      return { success: true }; },
  }; } };
}
const req = (path: string, body: any, token?: string) => new Request("https://accounts.test" + path, {
  method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body) });

const notFoundHist = [
  { role: "user", content: "Why 232cr is trending" },
  { role: "assistant", content: "I searched the internet but could not find a clear answer for that. Tell me a little more about what it refers to and I will look again." },
];

describe("understanding curriculum: small to large", () => {
  it("L2 maths answers locally, digits and Roman Urdu words", () => {
    expect(solveMathAnswer("2+2")).toBe("2+2 = 4");
    expect(solveMathAnswer("what is 2+2")).toBe("2+2 = 4");
    expect(solveMathAnswer("do jama do kitne hote hain")).toBe("2 + 2 = 4");
    expect(solveMathAnswer("5 times 6")).toContain("= 30");
    expect(solveMathAnswer("2026-12-15")).toBeNull(); // a date is not maths
    expect(solveMath("do jama do kitne hote hain")).toContain("= 4");
    expect(parseVoiceIntent("2+2").summary).toContain("= 4");
  });
  it("L3 PSL is Pakistan Super League, with context, never the US party", () => {
    expect(entityAnswer("what is psl", notFoundHist)).toContain("Pakistan Super League");
    expect(entityAnswer("what is psl", notFoundHist)).not.toContain("Socialism");
    expect(entityAnswer("psl kya hai", [])).toContain("Pakistan Super League");
    expect(desktopEntity("what is psl")).toContain("Pakistan Super League");
    expect(parseVoiceIntent("what is psl").summary).toContain("Pakistan Super League");
  });
  it("L4 correction is acknowledged, not a generic Got it", () => {
    const hist = [
      { role: "user", content: "What is psl" },
      { role: "assistant", content: "The Party for Socialism and Liberation (PSL) is a political party." },
    ];
    const a = entityAnswer("Pakistan super league", hist);
    expect(a).toContain("You're right");
    expect(a).toContain("Pakistan Super League");
    expect(a).not.toContain("Got it");
    expect(fallbackAnswer("Pakistan super league")).toContain("Pakistan Super League");
  });
  it("context follow-up never swallows a standalone small thing", () => {
    expect(resolveFollowUp("2+2", notFoundHist)).toBeNull();
    expect(resolveFollowUp("what is psl", notFoundHist)).toBeNull();
    expect(resolveFollowUp("That's why I am asking", notFoundHist)).toBe("Why 232cr is trending");
    expect(resolveFollowUp("PSL", notFoundHist)).toBe("232cr PSL trending");
  });
  it("/chat: Zain's exact sequence — 2+2, what is psl, Pakistan super league", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 403 }));
    const env = { DB: mockDb() }; // no AI: understanding must still work
    const up = await handle(req("/signup", { email: "u@example.com", password: "correct horse battery" }), env);
    const token = (await up.json()).token;
    const chat = async (message: string, history: any[] = []) =>
      (await (await handle(req("/chat", { message, history }, token), env)).json()).answer;
    expect(await chat("2+2", notFoundHist)).toBe("2+2 = 4");
    const psl = await chat("What is psl", notFoundHist);
    expect(psl).toContain("Pakistan Super League");
    expect(psl).not.toContain("Socialism");
    const corr = await chat("Pakistan super league", [
      { role: "user", content: "What is psl" },
      { role: "assistant", content: psl },
    ]);
    expect(corr).toContain("Pakistan Super League");
    expect(corr).not.toContain("Got it");
    expect(await chat("who is Zain")).toContain("Which Zain do you mean");
  });
});
