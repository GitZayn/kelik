import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  classifyLeadHost, createLeadsHandler, extractUkPhones,
  liveCheckLead, searchLeadCandidates, type LeadsFetch,
} from "../src/agent/leads-search.js";
import { parseLeadsCommand, type LeadsRequest } from "../src/agent/leads-research.js";
// @ts-ignore CJS desktop server
import serverMod from "../desktop/server.cjs";

const NOW = new Date("2026-12-16T10:00:00").getTime();
const req: LeadsRequest = { trade: "driving schools", area: "Leeds", count: 4, lane: "either", language: "en" };

const page = (html: string, status = 200) => ({
  ok: status >= 200 && status < 300, status, text: async () => html,
});
const ddg = (rows: [string, string, string][]) => page(rows.map(([url, title, snip]) =>
  `<a class="result-link" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(url)}">${title}</a>` +
  `<td class="result-snippet">${snip}</td>`).join(""));

/** Fake internet: search results + live pages, no network. */
function fakeFetch(pages: Record<string, ReturnType<typeof page> | Error>): LeadsFetch {
  return async (url: string) => {
    for (const [key, value] of Object.entries(pages)) {
      if (url.includes(key)) {
        if (value instanceof Error) throw value;
        return { ...value, url };
      }
    }
    throw new Error(`no fake page for ${url}`);
  };
}

const SEARCH = ddg([
  ["https://www.facebook.com/brightwheelsleeds", "Bright Wheels Driving - Facebook", "Driving lessons Leeds"],
  ["https://www.yell.com/biz/bright-wheels", "Bright Wheels - Yell", "WhatsApp 07123 456789"],
  ["https://oldtowncafe.example/", "Old Town Cafe | Leeds", "Cafe in Leeds, call to book"],
  ["https://www.checkatrade.com/trades/x", "Some Trader - Checkatrade", "WhatsApp us"],
]);

describe("leads search wiring", () => {
  it("classifies hosts; directories never become candidates", async () => {
    expect(classifyLeadHost("https://www.facebook.com/x")).toBe("social");
    expect(classifyLeadHost("https://www.yell.com/x")).toBe("directory");
    expect(classifyLeadHost("https://mysite.wixsite.com/x")).toBe("builder");
    expect(classifyLeadHost("https://oldtowncafe.example/")).toBe("own-site");
    const fetchImpl = fakeFetch({ "duckduckgo.com/lite": SEARCH });
    const candidates = await searchLeadCandidates(req, { fetchImpl });
    expect(candidates.map((c) => c.name)).toEqual(["Bright Wheels Driving", "Old Town Cafe"]);
    expect(candidates[0]).toMatchObject({ websiteClass: "none", whatsappEvidence: "none" });
    expect(candidates[1]).toMatchObject({ websiteClass: "real" });
  });

  it("extracts UK phones, rejects short digit runs", () => {
    expect(extractUkPhones("call 07123 456789 or +44 113 496 0000, ref 12345"))
      .toEqual(["07123456789", "01134960000"]);
  });

  it("social live-check: WhatsApp + mobile on own page qualifies, login wall proves nothing", async () => {
    const base = {
      name: "Bright Wheels Driving", town: "Leeds", websiteClass: "none" as const,
      whatsappEvidence: "none" as const, sourceUrl: "https://www.facebook.com/brightwheelsleeds",
    };
    const good = await liveCheckLead(base, {
      now: () => NOW,
      fetchImpl: fakeFetch({ "facebook.com": page("<h1>Bright Wheels Driving</h1><p>WhatsApp us on 07123 456789</p>") }),
    });
    expect(good).toMatchObject({ whatsappEvidence: "own-social", phone: "07123 456789", identityMatches: true });
    const wall = await liveCheckLead(base, {
      now: () => NOW,
      fetchImpl: fakeFetch({ "facebook.com": page("<p>Log in to Facebook</p>", 200) }),
    });
    expect(wall.whatsappEvidence).toBe("none");
    const noWhatsApp = await liveCheckLead(base, {
      now: () => NOW,
      fetchImpl: fakeFetch({ "facebook.com": page("<h1>Bright Wheels Driving</h1><p>Call 07123 456789</p>") }),
    });
    expect(noWhatsApp.whatsappEvidence).toBe("none"); // mobile alone is not evidence
  });

  it("site live-check: placeholder + missing phone/prices claimed, blocked fetch claims nothing", async () => {
    const base = {
      name: "Old Town Cafe", town: "Leeds", websiteClass: "real" as const,
      whatsappEvidence: "none" as const, websiteUrl: "https://oldtowncafe.example/",
      sourceUrl: "https://oldtowncafe.example/",
    };
    const flawed = await liveCheckLead(base, {
      now: () => NOW,
      fetchImpl: fakeFetch({
        "oldtowncafe.example": page("<h1>Old Town Cafe</h1><p>Lorem ipsum dolor. Call to book a table.</p>"),
      }),
    });
    expect(flawed.flaws).toContain("placeholder-or-fake-details");
    expect(flawed.flaws).toContain("missing-phone-or-prices");
    expect(flawed.liveCheckedAt).toBe(NOW);

    const blocked = await liveCheckLead(base, {
      now: () => NOW,
      fetchImpl: fakeFetch({ "oldtowncafe.example": page("Forbidden", 403) }),
    });
    expect(blocked.flaws).toEqual([]); // bot block is not a quoted flaw

    const insecure = await liveCheckLead(base, {
      now: () => NOW,
      fetchImpl: async (url: string) => {
        if (url.startsWith("https:")) throw new Error("tls");
        return { ...page("<h1>Old Town Cafe</h1><p>Call 0113 496 0000. Mains £12.</p>"), url };
      },
    });
    expect(insecure.flaws).toEqual(["broken-or-insecure"]);
    expect(insecure.phone).toBe("01134 960000");
  });

  it("identity mismatch holds the lead", async () => {
    const checked = await liveCheckLead({
      name: "Bright Wheels Driving", websiteClass: "real", whatsappEvidence: "none",
      websiteUrl: "https://someoneelse.example/", sourceUrl: "https://someoneelse.example/",
    }, {
      now: () => NOW,
      fetchImpl: fakeFetch({ "someoneelse.example": page("<h1>Totally Different Bakery</h1><p>Lorem ipsum</p>") }),
    });
    expect(checked.identityMatches).toBe(false);
  });
});

describe("leads desktop handler + approval gate", () => {
  const memoryPath = () => join(mkdtempSync(join(tmpdir(), "kelik-leads-")), "kelik-leads.json");
  const internet = () => fakeFetch({
    "duckduckgo.com/lite": SEARCH,
    "facebook.com": page("<h1>Bright Wheels Driving</h1><p>WhatsApp us on 07123 456789</p>"),
    "oldtowncafe.example": page("<h1>Old Town Cafe</h1><p>Lorem ipsum. Call to book.</p><a href='mailto:hello@oldtowncafe.co.uk'>email</a>"),
  });

  it("plan → report → send refused → approve unlocks → dedupe on rerun", async () => {
    const file = memoryPath();
    const handler = createLeadsHandler({ memoryPath: file, fetchImpl: internet(), now: () => NOW });
    expect(await handler("play pasoori song")).toBeNull();
    expect(parseLeadsCommand("approve lead 1")).toBeNull();

    const report = await handler("find me 4 driving school leads in Leeds");
    expect(report).toContain("Nothing sends without your approval");
    expect(report).toContain("Bright Wheels Driving");
    expect(report).toContain("07123 456789");
    expect(report).toContain("Nothing has been sent");

    const refused = await handler("send lead 1");
    expect(refused).toContain("Not sent");
    expect(refused).toContain("not approved");

    const approved = await handler("approve lead 1");
    expect(approved).toContain("Approved: Bright Wheels Driving");
    expect(approved).toContain("wa.me/447123456789");
    expect(approved).toContain("I have not sent anything");
    const saved = JSON.parse(readFileSync(file, "utf8"));
    expect(saved.records.find((r: { name: string }) => r.name === "Bright Wheels Driving").status)
      .toBe("approved");

    const rejected = await handler("reject lead 2");
    expect(rejected).toContain("will not be offered again");

    // Same search again: both remembered, never re-offered.
    const again = await handler("find me 4 driving school leads in Leeds");
    expect(again).not.toContain("1. Bright Wheels");
    expect(again).toContain("already-known");
  });

  it("desktop server routes leads text to options.leads, other text falls through", async () => {
    const voice = {
      voiceInterfaceHtml: () => "<html></html>",
      createVoiceSession: () => ({}),
      parseLeadsCommand,
      handleVoiceUtterance: (_s: unknown, text: string) => ({
        session: {}, reply: "fallback", needsPermission: false, readyToRun: false,
        plan: { kind: "conversation", request: text, summary: "fallback" },
      }),
      answerVoicePermission: () => ({}),
      pendingPermissionCard: () => null,
      isEverydayCommand: () => true,
    };
    const file = memoryPath();
    const server = serverMod.createKelikDesktopServer(voice, "test", null, {
      leads: createLeadsHandler({ memoryPath: file, fetchImpl: internet(), now: () => NOW }),
    });
    const url: string = await serverMod.listenLocal(server);
    try {
      const post = async (text: string) => (await fetch(url + "api/voice", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      })).json();
      const leads = await post("find me 2 driving school leads in Leeds");
      expect(leads.plan.kind).toBe("leads-research");
      expect(leads.reply).toContain("Bright Wheels Driving");
      const approve = await post("approve lead 1");
      expect(approve.reply).toContain("Approved:");
      const other = await post("salam kelik");
      expect(other.reply).toBe("fallback");
    } finally { server.close(); }
  });
});
