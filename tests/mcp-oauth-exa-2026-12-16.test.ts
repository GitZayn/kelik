import { describe, it, expect } from "vitest";
import {
  discoverMcpTools, publicMcpServer, findApprovedExaSearch,
  exaSearchAnswer, parseMcpSearchResult, type McpServerConfig,
} from "../src/agent/mcp-client.js";
import { answerFromWeb } from "../src/agent/web-answer.js";

function res(status: number, body: unknown, headers: Record<string, string> = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status,
    headers: { get: (k: string) => headers[k.toLowerCase()] ?? null },
    text: async () => text, json: async () => JSON.parse(text) } as any;
}

/** Fake Canva: 401 challenge -> PRM -> AS -> DCR -> token -> tools. */
function canvaFetch(seen: any[]) {
  return async (url: string, init: any = {}) => {
    seen.push({ url, init });
    if (url === "https://mcp.canva.com/.well-known/oauth-protected-resource/mcp")
      return res(200, { resource: "https://mcp.canva.com/mcp",
        authorization_servers: ["https://mcp.canva.com"],
        scopes_supported: ["design:content:read", "design:content:write"] });
    if (url === "https://mcp.canva.com/.well-known/oauth-authorization-server")
      return res(200, { issuer: "https://mcp.canva.com",
        authorization_endpoint: "https://mcp.canva.com/authorize",
        token_endpoint: "https://mcp.canva.com/token",
        registration_endpoint: "https://mcp.canva.com/register",
        code_challenge_methods_supported: ["plain", "S256"],
        client_id_metadata_document_supported: true });
    if (url === "https://mcp.canva.com/register") {
      const body = JSON.parse(init.body);
      expect(body.token_endpoint_auth_method).toBe("none");
      expect(body.redirect_uris[0]).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);
      return res(201, { client_id: "kelik-test-client" });
    }
    if (url === "https://mcp.canva.com/token") {
      const form = new URLSearchParams(init.body);
      expect(form.get("grant_type")).toBe("authorization_code");
      expect(form.get("code")).toBe("auth-code-1");
      expect(form.get("code_verifier")?.length).toBeGreaterThan(40);
      expect(form.get("resource")).toBe("https://mcp.canva.com/mcp");
      return res(200, { access_token: "canva-access-token",
        refresh_token: "canva-refresh-token", expires_in: 3600 });
    }
    if (url === "https://mcp.canva.com/mcp") {
      const auth = init.headers?.authorization;
      if (auth !== "Bearer canva-access-token")
        return res(401, { error: "unauthorized" }, {
          "www-authenticate": 'Bearer resource_metadata="https://mcp.canva.com/.well-known/oauth-protected-resource/mcp", scope="design:content:read"' });
      const rpc = JSON.parse(init.body);
      if (rpc.method === "initialize")
        return res(200, { jsonrpc: "2.0", id: rpc.id,
          result: { protocolVersion: "2025-03-26" } }, { "mcp-session-id": "sess-1" });
      if (rpc.method === "notifications/initialized") return res(202, "");
      if (rpc.method === "tools/list") {
        expect(init.headers["mcp-session-id"]).toBe("sess-1");
        return res(200, { jsonrpc: "2.0", id: rpc.id, result: { tools: [
          { name: "generate-design", description: "Generate a design" },
          { name: "export-design", description: "Export a design" } ] } });
      }
    }
    throw new Error("unexpected fetch " + url);
  };
}

describe("MCP OAuth discover (Canva)", () => {
  it("401 -> sign-in in browser -> tools discovered, tokens persisted, never shown", async () => {
    const cfg: McpServerConfig = { id: "canva", name: "canva",
      url: "https://mcp.canva.com/mcp", approvedTools: [] };
    const seen: any[] = [];
    let saved: any = null;
    const tools = await discoverMcpTools(cfg, {
      fetchImpl: canvaFetch(seen) as any,
      onOAuthTokens: (t) => { saved = t; },
      openUrl: async (authUrl) => {
        const u = new URL(authUrl);
        expect(u.origin + u.pathname).toBe("https://mcp.canva.com/authorize");
        expect(u.searchParams.get("code_challenge_method")).toBe("S256");
        expect(u.searchParams.get("code_challenge")?.length).toBeGreaterThan(40);
        expect(u.searchParams.get("resource")).toBe("https://mcp.canva.com/mcp");
        expect(u.searchParams.get("client_id")).toBe("kelik-test-client");
        const redirect = u.searchParams.get("redirect_uri") as string;
        const state = u.searchParams.get("state") as string;
        // Simulate Canva redirecting back to Kelik's loopback.
        await fetch(`${redirect}?code=auth-code-1&state=${state}`);
      },
    });
    expect(tools.map((t) => t.name)).toEqual(["generate-design", "export-design"]);
    expect(saved.accessToken).toBe("canva-access-token");
    expect(saved.refreshToken).toBe("canva-refresh-token");
    const pub: any = publicMcpServer(cfg);
    expect(pub.signedIn).toBe(true);
    expect(JSON.stringify(pub)).not.toContain("canva-access-token");
  });

  it("401 without a browser hook says needs sign-in, never generic MCP server error", async () => {
    const cfg: McpServerConfig = { id: "canva", name: "canva",
      url: "https://mcp.canva.com/mcp", approvedTools: [] };
    await expect(discoverMcpTools(cfg, { fetchImpl: canvaFetch([]) as any }))
      .rejects.toThrow(/needs sign-in/);
  });

  it("expired token refreshes instead of full sign-in", async () => {
    const cfg: McpServerConfig = { id: "canva", name: "canva",
      url: "https://mcp.canva.com/mcp", approvedTools: [],
      oauth: { accessToken: "old", refreshToken: "canva-refresh-token",
        expiresAt: Date.now() - 1000, clientId: "kelik-test-client",
        tokenEndpoint: "https://mcp.canva.com/token",
        issuer: "https://mcp.canva.com", resource: "https://mcp.canva.com/mcp" } };
    const fetchImpl = async (url: string, init: any = {}) => {
      if (url === "https://mcp.canva.com/token") {
        const form = new URLSearchParams(init.body);
        expect(form.get("grant_type")).toBe("refresh_token");
        return res(200, { access_token: "canva-access-token", expires_in: 3600 });
      }
      return canvaFetch([])(url, init);
    };
    let opened = false;
    const tools = await discoverMcpTools(cfg, { fetchImpl: fetchImpl as any,
      openUrl: () => { opened = true; } });
    expect(tools.length).toBe(2);
    expect(opened).toBe(false);
  });
});

describe("Exa MCP search routing (not Google)", () => {
  const exaCfg: McpServerConfig = { id: "exa", name: "exa",
    url: "https://mcp.exa.ai/mcp", approvedTools: ["web_search_exa"] };
  const exaFetch = async (url: string, init: any = {}) => {
    const rpc = JSON.parse(init.body);
    if (rpc.method === "initialize")
      return res(200, { jsonrpc: "2.0", id: rpc.id, result: { protocolVersion: "2025-03-26" } });
    if (rpc.method === "notifications/initialized") return res(202, "");
    if (rpc.method === "tools/call") {
      expect(rpc.params.name).toBe("web_search_exa");
      expect(rpc.params.arguments.query).toContain("capital of Pakistan");
      return res(200, { jsonrpc: "2.0", id: rpc.id, result: { content: [
        { type: "text", text:
          "Title: Islamabad\nURL: https://example.com/islamabad\nHighlights:\nIslamabad is the capital city of Pakistan, located in the north of the country.\n\n" +
          "Title: Pakistan\nURL: https://example.com/pakistan\nHighlights:\nPakistan is a country in South Asia." } ] } });
    }
    throw new Error("unexpected " + rpc.method);
  };

  it("only approved Exa tool counts", () => {
    expect(findApprovedExaSearch([exaCfg])?.tool).toBe("web_search_exa");
    expect(findApprovedExaSearch([{ ...exaCfg, approvedTools: [] }])).toBeNull();
    expect(findApprovedExaSearch([{ ...exaCfg, url: "https://mcp.canva.com/mcp", name: "canva" }])).toBeNull();
  });

  it("answers via Exa with source", async () => {
    const r = await exaSearchAnswer([exaCfg], "capital of Pakistan",
      { fetchImpl: exaFetch as any });
    expect(r?.answer).toContain("Islamabad is the capital");
    expect(r?.answer).toContain("via Exa");
    expect(r?.sourceUrl).toBe("https://example.com/islamabad");
    expect(parseMcpSearchResult({ content: [{ type: "text", text: "plain text https://x.example/a" }] })[0]?.url)
      .toBe("https://x.example/a");
  });

  it("web-answer prefers Exa and never touches other search when Exa answers", async () => {
    const r = await answerFromWeb("what is the capital of Pakistan", {
      fetchImpl: (async () => { throw new Error("other search must not run"); }) as any,
      mcpSearch: async () => ({ ok: true, answer: "Islamabad (via Exa)",
        sourceName: "example.com", sourceUrl: "https://example.com/islamabad" }),
    });
    expect(r.answer).toContain("via Exa");
  });

  it("Exa failure is honest, no silent Google/other fallback", async () => {
    const r = await answerFromWeb("what is the capital of Pakistan", {
      fetchImpl: (async () => { throw new Error("other search must not run"); }) as any,
      mcpSearch: async () => { throw new Error("Exa search failed: boom"); },
    });
    expect(r.ok).toBe(false);
    expect(r.answer).toContain("Exa search failed");
    expect(r.answer).toContain("search on Google");
  });
});
