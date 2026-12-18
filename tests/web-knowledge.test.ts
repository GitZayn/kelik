import { describe, expect, it, vi, afterEach } from "vitest";
// @ts-expect-error plain JS worker
import { handle, needsWebSearch, searchFirstQuestion, topicQuery, parseNewsRss, expandTopicQueries, ambiguousPerson, rankNewsClusters, parseBraveResults, resolveFollowUp, parseProxyItems, parseGdeltItems, ownerQuestion, extractOwner, composeOwnerAnswer, isTimeQuestion, localTimeAnswer as workerLocalTimeAnswer } from "../cloud/accounts/src/index.js";
import { answerFromWeb, localTimeAnswer, ownerQuestion as desktopOwnerQuestion, extractOwner as desktopExtractOwner, personName } from "../src/agent/web-answer.js";

afterEach(() => vi.unstubAllGlobals());

const day = 86400000;
const rssDate = (ms: number) => new Date(ms).toUTCString();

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
async function signup(env: any) {
  const up = await handle(req("/signup", { email: "k@example.com", password: "correct horse battery" }), env);
  return (await up.json()).token;
}

describe("web knowledge: internet answer with source", () => {
  it("routes trending/current/unknown to internet, chat stays chat", () => {
    expect(needsWebSearch("why 232cr is trending")).toBe(true);
    expect(searchFirstQuestion("why 232cr is trending")).toBe(true);
    expect(topicQuery("why 232cr is trending")).toBe("232cr");
    expect(searchFirstQuestion("sona ki qeemat kya hai")).toBe(true);
    expect(needsWebSearch("what is the capital of France")).toBe(true);
    expect(searchFirstQuestion("what is the capital of France")).toBe(false);
    expect(needsWebSearch("Hi")).toBe(false);
    expect(needsWebSearch("joke sunao")).toBe(false);
    expect(needsWebSearch("open browser")).toBe(false);
    expect(needsWebSearch("create a website for my bakery")).toBe(false);
  });
  it("expands amount spellings so Pakistani news is found", () => {
    expect(expandTopicQueries("232cr")).toEqual(
      expect.arrayContaining(["232cr", "232 crore", "PKR 232 crore", "Rs 232 crore"]));
  });
  it("parses news RSS with source and date", () => {
    const items = parseNewsRss(`<rss><channel><item><title>Marsh PSL deal - Geo</title><link>https://example.com/a</link><source url="https://geo.tv">Geo</source><pubDate>${rssDate(Date.now())}</pubDate><description>worth PKR 232 crore</description></item></channel></rss>`);
    expect(items[0].source).toBe("Geo");
    expect(items[0].snippet).toContain("232 crore");
    expect(items[0].date).toBeTruthy();
  });
  it("fresh PSL cluster outranks old Lenskart story for 232cr", () => {
    const now = Date.now();
    const clusters = rankNewsClusters([
      { title: "Lenskart Q2 profit rises 2x to Rs 232 cr", snippet: "Lenskart profit", source: "MediaNama", url: "https://example.com/l", date: rssDate(now - 60 * day) },
      { title: "Mitchell Marsh joins Hyderabad Kingsmen on record PSL deal", snippet: "three-year deal worth PKR 232 crore", source: "Geo", url: "https://example.com/g", date: rssDate(now - day) },
      { title: "Hyderabad Kingsmen sign Mitchell Marsh on record-breaking PSL deal", snippet: "PKR 232 crore contract", source: "Geo Super", url: "https://example.com/gs", date: rssDate(now - day) },
    ], "232cr", now);
    expect(clusters[0].top.title).toContain("Mitchell Marsh");
    expect(clusters[0].sources).toEqual(expect.arrayContaining(["Geo", "Geo Super"]));
  });
  it("/chat answers 232cr trending with the fresh PSL story, not old Lenskart", async () => {
    const now = Date.now();
    const rss = `<rss><channel>
      <item><title>Lenskart Q2 profit rises 2x to Rs 232 cr - MediaNama</title><link>https://example.com/lenskart</link><source>MediaNama</source><pubDate>${rssDate(now - 60 * day)}</pubDate><description>Lenskart profit Rs 232 cr</description></item>
      <item><title>Mitchell Marsh joins Hyderabad Kingsmen on record PSL deal - Geo</title><link>https://example.com/geo</link><source>Geo</source><pubDate>${rssDate(now - day)}</pubDate><description>Three-year deal worth PKR 232 crore, about Rs 77.46 crore a year.</description></item>
      <item><title>Hyderabad Kingsmen sign Mitchell Marsh on record-breaking PSL deal - Geo Super</title><link>https://example.com/geosuper</link><source>Geo Super</source><pubDate>${rssDate(now - day)}</pubDate><description>Contract valued at PKR 232 crore.</description></item>
      <item><title>Section 232 tariffs explained - TariffWise</title><link>https://example.com/tariff</link><source>TariffWise</source><pubDate>${rssDate(now - day)}</pubDate><description>tariffs</description></item>
      </channel></rss>`;
    vi.stubGlobal("fetch", async () => new Response(rss, { status: 200 }));
    const env = { DB: mockDb() }; // No AI: internet search must still answer.
    const token = await signup(env);
    const r = await handle(req("/chat", { message: "why 232cr is trending" }, token), env);
    const j = await r.json();
    expect(r.status).toBe(200);
    expect(j.answer).toContain("Mitchell Marsh");
    expect(j.answer).toContain("PSL");
    expect(j.answer).toContain("232 crore");
    expect(j.answer).not.toContain("Lenskart");
    expect(j.answer).not.toContain("tariff");
    expect(j.answer).not.toContain("Got it");
    expect(j.sources[0].name).toBe("Geo");
  });
  it("bare common first name asks which person, full name does not", () => {
    expect(ambiguousPerson("who is Zain")).toBe("zain");
    expect(ambiguousPerson("Zain kaun hai?")).toBe("zain");
    expect(ambiguousPerson("who is Zain Ali")).toBeNull();
    expect(ambiguousPerson("who is Shakespeare")).toBeNull();
  });
  it("/chat asks which Zain, then searches with the clarified context", async () => {
    const now = Date.now();
    const rss = `<rss><channel><item><title>Zain Abbas cricketer profile - Geo Super</title><link>https://example.com/zain</link><source>Geo Super</source><pubDate>${rssDate(now - day)}</pubDate><description>Zain Abbas is a cricketer.</description></item></channel></rss>`;
    // News feeds return RSS; DuckDuckGo/Bing/Wikipedia get empty.
    vi.stubGlobal("fetch", async (url: string) =>
      new Response(String(url).includes("news.google") ? rss : "", { status: 200 }));
    const env = { DB: mockDb() };
    const token = await signup(env);
    const r1 = await handle(req("/chat", { message: "who is Zain" }, token), env);
    const j1 = await r1.json();
    expect(j1.answer).toContain("Which Zain do you mean");
    expect(j1.clarification).toBe(true);
    const r2 = await handle(req("/chat", { message: "cricketer", history: [
      { role: "user", content: "who is Zain" },
      { role: "assistant", content: j1.answer },
    ] }, token), env);
    const j2 = await r2.json();
    expect(j2.answer).toContain("Zain Abbas");
    expect(j2.answer).toContain("Source:");
  });

  it("parses Brave results with relative dates and clean source URL", () => {
    const html = `<div class="snippet" data-pos="1" data-type="web"><a href="/go/v1/abc">
      <div class="desktop-small-semibold t-secondary">Geosuper</div>
      <cite class="snippet-url">https://<!--]-->geosuper.tv <span>› latest › 62057-marsh</span></cite>
      <div class="title snippet-title" title="Hyderabad Kingsmen sign Mitchell Marsh on record-breaking three-year PSL deal - Cricket Leagues - phpstack.example.com">x</div></a>
      <div class="generic-snippet"><div class="content">16 hours ago - agreement valued at PKR 232 crore</div></div></div>`;
    const items = parseBraveResults(html);
    expect(items[0].source).toBe("Geosuper");
    expect(items[0].title).toContain("Mitchell Marsh");
    expect(items[0].title).not.toContain("phpstack");
    expect(items[0].url).toBe("https://geosuper.tv/latest/62057-marsh");
    expect(items[0].snippet).toContain("PKR 232 crore");
    expect(Date.now() - Date.parse(items[0].date)).toBeGreaterThan(15 * 3600000);
  });
  it("follow-up keeps context instead of forgetting the question", () => {
    const history = [
      { role: "user", content: "Why 232cr is trending" },
      { role: "assistant", content: "I searched the internet but could not find a clear answer for that. Tell me a little more about what it refers to and I will look again." },
    ];
    expect(resolveFollowUp("That's why I am asking", history)).toBe("Why 232cr is trending");
    expect(resolveFollowUp("PSL", history)).toBe("232cr PSL trending");
    expect(resolveFollowUp("Hi", history)).toBeNull();
    expect(resolveFollowUp("That's why I am asking", [])).toBeNull();
  });
  it("/chat answers 232cr from Brave when Google is blocked (live Cloudflare), and follow-up re-searches", async () => {
    const brave = `<div class="snippet" data-pos="1" data-type="web"><a href="/go/v1/abc">
      <div class="desktop-small-semibold">Geosuper</div>
      <cite class="snippet-url">https://geosuper.tv <span>› latest › marsh</span></cite>
      <div class="title snippet-title" title="Hyderabad Kingsmen sign Mitchell Marsh on record-breaking three-year PSL deal">x</div></a>
      <div class="generic-snippet"><div class="content">16 hours ago - agreement valued at approximately PKR 232 crore</div></div></div>`;
    // Google/DDG/Bing/Wikipedia blocked (403, as on live
    // Cloudflare); only Brave answers.
    vi.stubGlobal("fetch", async (url: string) =>
      String(url).includes("search.brave.com")
        ? new Response(brave, { status: 200 })
        : new Response("", { status: 403 }));
    const env = { DB: mockDb() };
    const token = await signup(env);
    const r = await handle(req("/chat", { message: "why 232cr is trending" }, token), env);
    const j = await r.json();
    expect(j.answer).toContain("Mitchell Marsh");
    expect(j.answer).toContain("232 crore");
    expect(j.sources[0].name).toBe("Geosuper");
    const r2 = await handle(req("/chat", { message: "That's why I am asking", history: [
      { role: "user", content: "Why 232cr is trending" },
      { role: "assistant", content: "I searched the internet but could not find a clear answer for that." },
    ] }, token), env);
    const j2 = await r2.json();
    expect(j2.answer).toContain("Mitchell Marsh");
    expect(j2.answer).not.toContain("Got it");
  });
  it("parses backend search proxy and GDELT items", () => {
    const proxy = parseProxyItems(JSON.stringify({ ok: true, items: [
      { title: "Marsh PSL deal", snippet: "PKR 232 crore", url: "https://example.com/m",
        source: "Geo Super", date: rssDate(Date.now()), variant: "PKR 232 crore", kind: "google" }] }));
    expect(proxy[0].source).toBe("Geo Super");
    expect(proxy[0].variant).toBe("PKR 232 crore");
    expect(parseProxyItems("<html>404</html>")).toEqual([]);
    const gdelt = parseGdeltItems(JSON.stringify({ articles: [
      { title: "Marsh signs", url: "https://example.com/g", domain: "geo.tv", seendate: "20261214T160000Z" }] }));
    expect(gdelt[0].source).toBe("geo.tv");
    expect(gdelt[0].date).toBe("2026-12-14T16:00:00Z");
  });
  it("/chat answers 232cr from backend search proxy when every direct engine is blocked (live Cloudflare)", async () => {
    const now = Date.now();
    const proxyJson = JSON.stringify({ ok: true, diag: { google: 12 }, items: [
      { title: "Lenskart Q2 profit rises 2x to Rs 232 cr", snippet: "Lenskart profit Rs 232 cr",
        url: "https://example.com/lenskart", source: "MediaNama",
        date: rssDate(now - 60 * day), variant: "232cr", kind: "google" },
      { title: "Hyderabad Kingsmen sign Mitchell Marsh on record-breaking three-year PSL deal",
        snippet: "Hyderabad Kingsmen sign Mitchell Marsh on record-breaking three-year PSL deal Geo Super",
        url: "https://example.com/geosuper", source: "Geo Super",
        date: rssDate(now - day), variant: "PKR 232 crore", kind: "google" },
      { title: "Mitchell Marsh Joins Hyderabad Kingsmen on Record PSL Deal",
        snippet: "Mitchell Marsh Joins Hyderabad Kingsmen on Record PSL Deal Tapmad",
        url: "https://example.com/tapmad", source: "Tapmad",
        date: rssDate(now - day), variant: "PKR 232 crore", kind: "google" },
    ] });
    // Direct Google/Brave/Bing/GDELT all blocked from
    // Cloudflare IPs; only the Vercel backend search answers.
    vi.stubGlobal("fetch", async (url: string) =>
      String(url).includes("kelik.zee-developers.co.uk/api/search")
        ? new Response(proxyJson, { status: 200 })
        : new Response("", { status: 403 }));
    const env = { DB: mockDb() };
    const token = await signup(env);
    const r = await handle(req("/chat", { message: "why 232cr is trending" }, token), env);
    const j = await r.json();
    expect(j.answer).toContain("Mitchell Marsh");
    expect(j.answer).toContain("PSL");
    expect(j.answer).toContain("232 crore");
    expect(j.answer).not.toContain("Lenskart");
    expect(j.sources[0].name).toBe("Geo Super");
  });
});

describe("owner questions: direct answer, never a headline", () => {
  const wikiFetch = (title: string, extract: string) => async (url: string) => {
    const u = String(url);
    if (u.includes("wikipedia.org/w/api.php"))
      return new Response(JSON.stringify({ query: { pages: { 1: { title, extract } } } }), { status: 200 });
    if (u.includes("wikipedia.org/api/rest_v1/page/summary"))
      return new Response(JSON.stringify({ title, extract,
        content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title}` } } }), { status: 200 });
    // A fresh headline about the entity is available everywhere
    // else — it must never become the answer.
    return new Response(`<rss><channel><item><title>${title} announces big new feature today</title><link>https://example.com/news</link><source>NewsSite</source><pubDate>${rssDate(Date.now())}</pubDate><description>${title} headline story</description></item></channel></rss>`, { status: 200 });
  };
  it("parses who-owns phrasings, rejects non-owner questions", () => {
    expect(ownerQuestion("who is owner of youtube")).toBe("youtube");
    expect(ownerQuestion("Who is the owner of YouTube?")).toBe("YouTube");
    expect(ownerQuestion("who owns instagram")).toBe("instagram");
    expect(ownerQuestion("who is whatsapp owned by")).toBe("whatsapp");
    expect(ownerQuestion("youtube ka owner kon hai")).toBe("youtube");
    expect(ownerQuestion("who is imran khan")).toBeNull();
    expect(ownerQuestion("who is the prime minister")).toBeNull();
    expect(desktopOwnerQuestion("who is owner of youtube")).toBe("youtube");
    expect(personName("who is owner of youtube")).toBeNull();
    expect(searchFirstQuestion("who is owner of youtube")).toBe(true);
  });
  it("extracts the owner from source text", () => {
    expect(extractOwner("YouTube is an online video platform owned by Google.", "youtube")).toBe("Google");
    expect(extractOwner("Instagram is a social media service owned by Meta Platforms, Inc.", "instagram")).toBe("Meta Platforms");
    expect(extractOwner("WhatsApp is a subsidiary of Meta Platforms.", "whatsapp")).toBe("Meta Platforms");
    expect(extractOwner("YouTube announces a big new feature today.", "youtube")).toBeNull();
    expect(desktopExtractOwner("owned by Alphabet Inc. through Google", "youtube")).toBe("Alphabet Inc");
    expect(composeOwnerAnswer("YouTube", "Google", "owned by Google", false))
      .toBe("YouTube is owned by Google, part of Alphabet Inc.");
  });
  it("/chat answers who is owner of youtube with Alphabet/Google + source, not a headline", async () => {
    vi.stubGlobal("fetch", wikiFetch("YouTube",
      "YouTube is an American online video-sharing platform owned by Google. It was launched in 2005."));
    const env = { DB: mockDb() };
    const token = await signup(env);
    const r = await handle(req("/chat", { message: "who is owner of youtube" }, token), env);
    const j = await r.json();
    expect(j.answer).toContain("YouTube is owned by Google, part of Alphabet Inc.");
    expect(j.answer).toContain("Source: Wikipedia");
    expect(j.answer).not.toContain("announces big new feature");
    expect(j.sources[0].name).toBe("Wikipedia");
    expect(j.sources[0].url).toContain("en.wikipedia.org/wiki/YouTube");
  });
  it("/chat answers who owns instagram generally (Meta), Roman Urdu too", async () => {
    vi.stubGlobal("fetch", wikiFetch("Instagram",
      "Instagram is a photo and video sharing social networking service owned by Meta Platforms."));
    const env = { DB: mockDb() };
    const token = await signup(env);
    const j = await (await handle(req("/chat", { message: "who owns instagram" }, token), env)).json();
    expect(j.answer).toContain("Instagram is owned by Meta Platforms.");
    expect(j.answer).not.toContain("announces");
    const j2 = await (await handle(req("/chat", { message: "instagram ka owner kon hai" }, token), env)).json();
    expect(j2.answer).toContain("Instagram ka owner Meta Platforms hai.");
  });
  it("/chat owner question with only a headline available says not found, never the headline", async () => {
    vi.stubGlobal("fetch", wikiFetch("YouTube",
      "YouTube is an American online video-sharing platform. It was launched in 2005."));
    const env = { DB: mockDb() };
    const token = await signup(env);
    const j = await (await handle(req("/chat", { message: "who is owner of youtube" }, token), env)).json();
    expect(j.answer).not.toContain("announces big new feature");
    expect(j.answer).toContain("could not find a clear answer");
  });
  it("desktop answerFromWeb answers owner directly with source", async () => {
    const fetchImpl = async (url: string) => ({
      ok: true, status: 200,
      text: async () => "",
      json: async () => String(url).includes("wikipedia")
        ? { title: "YouTube", extract: "YouTube is an American online video-sharing platform owned by Google.",
            content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/YouTube" } } }
        : {},
    });
    const web = await answerFromWeb("who is owner of youtube", { fetchImpl: fetchImpl as any });
    expect(web.ok).toBe(true);
    expect(web.answer).toContain("YouTube is owned by Google, part of Alphabet Inc.");
    expect(web.answer).toContain("Source: Wikipedia");
    expect(web.sourceUrl).toContain("en.wikipedia.org/wiki/YouTube");
  });

  it("desktop answers time, capital, Roman Urdu sun and 232cr cluster", async () => {
    const rss = `<rss><channel><item><title>Mitchell Marsh joins Hyderabad Kingsmen on record PSL deal</title><link>https://example.com/geo</link><source>Geo</source><pubDate>${new Date().toUTCString()}</pubDate><description>Three-year Pakistan Super League deal</description></item></channel></rss>`;
    const fetchImpl = async (url: string) => ({
      ok: true, status: 200,
      text: async () => String(url).includes("bing.com") ? rss : "",
      json: async () => String(url).includes("wikipedia")
        ? { extract: "Pakistan is a country in South Asia. Islamabad is the nation's capital, while Karachi is its largest city.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Pakistan" } } }
        : {},
    });
    for (const q of ["what is time now", "What's time now", "whats the time", "What's the time?", "what is the time", "what time is it", "tell me the time", "current time", "time kya hai", "abhi time kya hai", "abhi kya time hai", "waqt kya hai", "kitne baje hain", "time batao"]) {
      expect(isTimeQuestion(q), q).toBe(true);
      expect(workerLocalTimeAnswer(q, "Asia/Karachi"), q).toMatch(/It is \d/);
      expect(localTimeAnswer(q), q).toMatch(/It is \d/);
      expect((await answerFromWeb(q, { fetchImpl: fetchImpl as any })).answer, q).toMatch(/It is \d/);
    }
    for (const q of ["what is time complexity", "what's the time limit", "what time does it open", "time is money"])
      expect(isTimeQuestion(q), q).toBe(false);
    expect((await answerFromWeb("What is the capital of Pakistan?", { fetchImpl: fetchImpl as any })).answer).toContain("Islamabad is the nation's capital");
    expect((await answerFromWeb("Suraj mashriq se kyun nikalta hai?", { fetchImpl: fetchImpl as any })).answer).toContain("Earth rotates from west to east");
    const trend = await answerFromWeb("Why is 232cr trending?", { fetchImpl: fetchImpl as any });
    expect(trend.answer).toContain("PKR 232 crore");
    expect(trend.answer).toContain("Source:");
  });
});
