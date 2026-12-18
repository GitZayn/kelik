import { describe, expect, it } from "vitest";
import { answerFromWeb, serverCompareSearch } from "../src/agent/web-answer.js";

// Zain 2026-12-18: "sb add kardo sb k answer compare kar k
// decision ly" + "decision by highest percentage agreement".
// Exa/Tavily/Brave/Serper run server-side (env keys only,
// user connects nothing); client uses the server decision.
const decisionFetch = async (url: string) => ({
  ok: true, status: 200,
  text: async () => "",
  json: async () => String(url).includes("kelik.zee-developers.co.uk/api/search")
    ? { ok: true,
        providers: { exa: "answered", tavily: "answered",
          brave: "answered", serper: "answered" },
        decision: { agreement: 75,
          providersAgreed: ["exa", "tavily", "brave"],
          title: "Islamabad", snippet: "Islamabad is the capital of Pakistan.",
          url: "https://en.wikipedia.org/wiki/Islamabad",
          source: "en.wikipedia.org" } }
    : {},
});

describe("compared search providers (highest agreement %)", () => {
  it("server decision wins with agreement + providers named", async () => {
    const r = await answerFromWeb("what is the capital of Pakistan", {
      fetchImpl: decisionFetch as any, compareSearch: true,
      mcpSearch: async () => { throw new Error("MCP must not be needed"); },
    });
    expect(r.ok).toBe(true);
    expect(r.answer).toContain("Islamabad is the capital");
    expect(r.answer).toContain("75% agreement: exa, tavily, brave");
    expect(r.agreement).toBe(75);
    expect(r.sourceUrl).toContain("wikipedia.org");
  });

  it("no provider configured on server -> null, honest fallback", async () => {
    const noDecision = async () => ({ ok: true, status: 200,
      text: async () => "",
      json: async () => ({ ok: true, decision: null,
        providers: { exa: "not-configured", tavily: "not-configured",
          brave: "not-configured", serper: "not-configured" } }) });
    expect(await serverCompareSearch("capital", noDecision as any)).toBeNull();
    const down = async () => { throw new Error("offline"); };
    expect(await serverCompareSearch("capital", down as any)).toBeNull();
  });
});
