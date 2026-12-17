/**
 * Zain-caught failures, 15 Dec 2026 15:44-15:45 PKT:
 * 1) Desktop app would not start: "Cannot access 'loadNorm'
 *    before initialization" (TDZ in desktop/main.cjs startup).
 * 2) Web live talk: "what is psl" attached a giant camera
 *    snapshot and errored instead of answering normally.
 * 3) "who is imran khan" answered with a news headline, then
 *    the correction "i said who is" got a generic website
 *    prompt instead of re-answering with a biography.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JS worker
import { handle, personQuestion, resolveCorrection, resolveFollowUp, fallbackAnswer, searchFirstQuestion } from "../cloud/accounts/src/index.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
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

/** Wikipedia answers a biography; every news/proxy route
 * would return the wrong headline Zain saw. */
function stubWiki() {
  vi.stubGlobal("fetch", async (url: string) => {
    const u = String(url);
    if (u.includes("wikipedia.org/w/api.php"))
      return new Response(JSON.stringify({ query: { search: [{ title: "Imran Khan" }] } }), { status: 200 });
    if (u.includes("wikipedia.org/api/rest_v1/page/summary/"))
      return new Response(JSON.stringify({
        title: "Imran Khan", type: "standard",
        extract: "Imran Khan is a Pakistani politician and former cricketer who served as the prime minister of Pakistan from 2018 to 2022.",
        content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Imran_Khan" } },
      }), { status: 200 });
    if (u.includes("/api/search"))
      return new Response(JSON.stringify({ ok: true, items: [
        { title: "Imran Khan's party forms negotiating committee for talks on governor rule",
          snippet: "Imran Khan party committee talks", url: "https://example.com/news",
          source: "Arab News PK", date: new Date().toUTCString(), kind: "google" }] }), { status: 200 });
    return new Response("", { status: 403 });
  });
}
async function chat(env: any, token: string, message: string, history: any[] = []) {
  const r = await handle(req("/chat", { message, history }, token), env);
  return r.json();
}
async function signup(env: any) {
  const up = await handle(req("/signup", { email: "k@example.com", password: "correct horse battery" }), env);
  return (await up.json()).token;
}

describe("desktop startup TDZ (loadNorm)", () => {
  it("defines loadNorm before its first startup use and parses", () => {
    const main = read("desktop/main.cjs");
    const def = main.indexOf("const loadNorm =");
    const firstUse = main.indexOf("(loadNorm()");
    expect(def).toBeGreaterThan(-1);
    expect(firstUse).toBeGreaterThan(def);
    // Exactly one definition (the old late one is gone).
    expect(main.match(/const loadNorm =/g)).toHaveLength(1);
    execFileSync(process.execPath, ["--check", join(root, "desktop/main.cjs")]);
  });
});

describe("who-is biography, not headline", () => {
  it("recognises person questions, not roles or self", () => {
    expect(personQuestion("who is imran khan")).toBe("imran khan");
    expect(personQuestion("Imran Khan kaun hai?")).toBe("Imran Khan");
    expect(personQuestion("who is the prime minister of pakistan")).toBeNull();
    expect(personQuestion("who are you")).toBeNull();
    expect(searchFirstQuestion("who is imran khan")).toBe(true);
  });
  it("/chat answers who is imran khan with biography + short source", async () => {
    stubWiki();
    const env = { DB: mockDb() };
    const token = await signup(env);
    const j = await chat(env, token, "who is imran khan");
    expect(j.answer).toContain("former cricketer");
    expect(j.answer).toContain("prime minister of Pakistan");
    expect(j.answer).not.toContain("negotiating committee");
    expect(j.answer).toContain("(Source: Wikipedia)");
    expect(j.answer).not.toContain("http");
    expect(j.sources[0].name).toBe("Wikipedia");
  });
  it("exact Zain sequence: wrong headline, then 'i said who is' re-answers", async () => {
    stubWiki();
    const env = { DB: mockDb() };
    const token = await signup(env);
    const history = [
      { role: "user", content: "who is imran khan" },
      { role: "assistant", content: "I checked the internet. Imran Khan's party forms negotiating committee for talks on governor rule (Source: Arab News PK)" },
    ];
    for (const correction of ["i said who is", "who is he", "maine poocha kon hai"]) {
      const j = await chat(env, token, correction, history);
      expect(j.answer).toContain("former cricketer");
      expect(j.answer).not.toContain("negotiating committee");
      expect(j.answer.toLowerCase()).not.toContain("create a website");
      expect(j.answer.toLowerCase()).not.toContain("got it");
    }
    const j = await chat(env, token, "i said who is", history);
    expect(j.answer).toContain("You're right — you asked who that is.");
    expect(resolveCorrection("i said who is", history)?.question).toBe("who is imran khan");
    expect(resolveFollowUp("i said who is", history)).toBe("who is imran khan");
    expect(resolveCorrection("i said who is", [])).toBeNull();
  });
  it("generic fallback never pushes website creation for knowledge/corrections", () => {
    for (const m of ["i said who is", "who is he", "maine poocha kon hai", "what is this thing?"]) {
      expect(fallbackAnswer(m).toLowerCase()).not.toContain("create a website");
      expect(fallbackAnswer(m).toLowerCase()).not.toContain("website banana");
    }
  });
  it("PSL and maths still answer correctly", async () => {
    stubWiki();
    const env = { DB: mockDb() };
    const token = await signup(env);
    expect((await chat(env, token, "what is psl")).answer).toContain("Pakistan Super League");
    expect((await chat(env, token, "2+2")).answer).toBe("2+2 = 4");
    expect((await chat(env, token, "what is 3 -2")).answer).toBe("3 -2 = 1");
  });
});

describe("live talk snapshot only for visual questions", () => {
  const agentPath = join(root, "../zarvik/site-v2/keep/agent.html");
  it("web agent routes non-visual live speech to normal chat, thumbnail small", () => {
    if (!existsSync(agentPath)) return; // site lives outside the repo
    const html = readFileSync(agentPath, "utf8");
    if (!html.trim()) return;
    expect(html).toContain("function isVisualQuestion");
    expect(html).toContain("if(isVisualQuestion(text))");
    expect(html).toContain("liveChat(text)");
    expect(html).not.toContain("snapshot with each thing you say");
    expect(html).toMatch(/\.bubble[^}]*img\{[^}]*max-width/); // large contain preview, never tiny
    // Visual examples are in the detector; knowledge is not.
    const detector = html.slice(html.indexOf("function isVisualQuestion"), html.indexOf("async function liveChat"));
    expect(detector).toContain("what do you see");
    expect(detector).toContain("ye kya hai");
    expect(detector).not.toContain("psl");
    // Zain 15:46: during voice/live talk chat shows ONLY his
    // spoken text — snapshot silent, never an image in chat.
    expect(html).toContain("cameraSnapshot(prompt,text,true)");
    expect(html).toContain("if(silent||liveTalk)");
    // Realtime: interim transcript + barge-in + short spoken reply.
    expect(html).toContain("liveRec.interimResults=true");
    expect(html).toContain("Hearing: ");
    expect(html).toContain("speechSynthesis.cancel()");
    expect(html).not.toContain("sentences.slice(0,2)"); // 3.20.70: whole reply spoken in chunks, never truncated
    expect(html).toContain("768/Math.max");
  });
  it("desktop voice interface does the same", () => {
    const src = read("src/agent/voice-interface.ts");
    expect(src).toContain("function isVisualQuestion");
    expect(src).toContain("if(!isVisualQuestion(text))return ask(text,false);");
    expect(src).not.toContain("snapshot with each thing you say");
    expect(src).toContain(".bubble img.attached{display:block;max-width:min(320px,100%);max-height:320px");
    expect(src).toContain("cameraSnapshot(prompt,true,text,true)");
    expect(src).toContain("hideImage?null:(att.dataUrl||att.previewDataUrl)");
    // Realtime: 550ms silence wait (was 800), barge-in present,
    // hearing indicator, short spoken reply in live talk.
    expect(src).toContain("silenceMs>endpointMs()");
    expect(src).toContain("stopSpeakingNow()");
    expect(src).toContain("Hearing you");
    expect(src).toContain("sentence.length>(out.length?220:120)"); // first TTS chunk 120 for fast first audio, rest 220
  });
});
