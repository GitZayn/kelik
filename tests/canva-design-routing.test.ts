import { describe, it, expect } from "vitest";
import {
  canvaDesignAnswer, isCanvaDesignRequest, type McpServerConfig,
} from "../src/agent/mcp-client.js";
import { parseImageRequest } from "../src/agent/image-generation.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

const ASK = "Canva mein ek poster banao, Kelik 3.20.71 live, dark design, mascot ke sath";

function res(status: number, body: unknown) {
  const text = JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status,
    headers: { get: () => null },
    text: async () => text, json: async () => JSON.parse(text) } as any;
}

describe("Canva poster routing (Zain PC 2026-12-17)", () => {
  it("is a canva-design plan, never image generation or connect guidance", () => {
    expect(isCanvaDesignRequest(ASK)).toBe(true);
    expect(parseVoiceIntent(ASK).kind).toBe("canva-design");
    expect(parseImageRequest(ASK)).toBeNull();
    expect(parseVoiceIntent("Canva MCP connect karo").kind).toBe("greeting");
  });

  it("Canva kholo opens canva.com directly, never a search result", () => {
    for (const ask of ["Canva kholo", "open canva", "search canva and open canva"]) {
      const plan = parseVoiceIntent(ask);
      expect(plan.kind).toBe("open-website");
      expect(plan.target).toBe("https://www.canva.com");
    }
    const chrome = parseVoiceIntent("open chrome and use canva");
    expect(chrome.target).toBe("https://www.canva.com");
    expect(chrome.destination).toBe("chrome");
  });

  it("not connected: honest, no random image substitute", async () => {
    const r = await canvaDesignAnswer([], ASK);
    expect(r.ok).toBe(false);
    expect(r.reply).toContain("Canva is not connected");
    expect(r.reply).toContain("did not substitute a random image");
  });

  it("connected but create-design not approved: names the tools to approve", async () => {
    const cfg: McpServerConfig = { id: "canva", name: "canva",
      url: "https://mcp.canva.com/mcp", approvedTools: [] };
    const r = await canvaDesignAnswer([cfg], ASK);
    expect(r.ok).toBe(false);
    expect(r.reply).toContain("create-design");
    expect(r.reply).toContain("approve");
  });

  it("create approved but poll/preview not: job never starts, tools named", async () => {
    const cfg: McpServerConfig = { id: "canva", name: "canva",
      url: "https://mcp.canva.com/mcp", approvedTools: ["create-design"] };
    const r = await canvaDesignAnswer([cfg], ASK,
      { fetchImpl: (async () => { throw new Error("must not call Canva"); }) as any });
    expect(r.ok).toBe(false);
    expect(r.reply).toContain("get-create-design-async-job");
    expect(r.reply).toContain("get-design-pages");
    expect(r.reply).toContain("right here in chat");
  });

  it("approved: create -> poll till completed -> thumbnail+link for chat", async () => {
    const cfg: McpServerConfig = { id: "canva", name: "canva",
      url: "https://mcp.canva.com/mcp",
      approvedTools: ["create-design", "get-create-design-async-job",
        "get-design-pages", "get-design-content"] };
    const calls: any[] = [];
    const fetchImpl = async (url: string, init: any = {}) => {
      const rpc = JSON.parse(init.body);
      calls.push(rpc);
      if (rpc.method === "initialize")
        return res(200, { jsonrpc: "2.0", id: rpc.id, result: { protocolVersion: "2025-03-26" } });
      if (rpc.method === "notifications/initialized") return res(202, {});
      if (rpc.method === "tools/list")
        return res(200, { jsonrpc: "2.0", id: rpc.id, result: { tools: [
          { name: "create-design", inputSchema: { type: "object",
            properties: { brief: { type: "string" }, format: { type: "string" } } } },
          { name: "get-create-design-async-job", inputSchema: { type: "object",
            properties: { job_id: { type: "string" }, continuation_token: { type: "string" } } } },
          { name: "get-design-pages", inputSchema: { type: "object",
            properties: { design_id: { type: "string" } } } },
          { name: "get-design-content", inputSchema: { type: "object",
            properties: { design_id: { type: "string" } } } },
        ] } });
      if (rpc.method === "tools/call" && rpc.params.name === "create-design") {
        expect(rpc.params.arguments.format).toBe("Poster");
        expect(rpc.params.arguments.brief).toContain("Kelik 3.20.71 live");
        expect(rpc.params.arguments.brief).toContain("mascot");
        expect(rpc.params.arguments.brief).toContain("random animal");
        return res(200, { jsonrpc: "2.0", id: rpc.id, result: {
          structuredContent: { job_id: "job-1", status: "pending",
            continuation_token: "tok-1", polling_policy: { wait_seconds: 15 } } } });
      }
      if (rpc.method === "tools/call" && rpc.params.name === "get-create-design-async-job") {
        const tok = rpc.params.arguments.continuation_token;
        if (tok === "tok-1" || tok === "tok-2")
          return res(200, { jsonrpc: "2.0", id: rpc.id, result: {
            structuredContent: { job_id: "job-1", status: "in_progress",
              continuation_token: tok === "tok-1" ? "tok-2" : "tok-3",
              polling_policy: { wait_seconds: 15 } } } });
        expect(rpc.params.arguments).toEqual({ job_id: "job-1", continuation_token: "tok-3" });
        return res(200, { jsonrpc: "2.0", id: rpc.id, result: {
          structuredContent: { job_id: "job-1", status: "completed",
            design: { id: "DAF123", url: "https://www.canva.com/d/DAF123" } } } });
      }
      if (rpc.method === "tools/call" && rpc.params.name === "get-design-pages") {
        expect(rpc.params.arguments).toEqual({ design_id: "DAF123" });
        return res(200, { jsonrpc: "2.0", id: rpc.id, result: {
          structuredContent: { items: [{ id: "page-1", index: 0,
            thumbnail: { url: "https://media.canva.com/THUMB123", width: 595, height: 842 } }] } } });
      }
      if (rpc.method === "tools/call" && rpc.params.name === "get-design-content") {
        expect(rpc.params.arguments).toEqual({ design_id: "DAF123" });
        return res(200, { jsonrpc: "2.0", id: rpc.id, result: { content: [
          { type: "text", text: "Kelik 3.20.71 live — Kelik mascot hero image" } ] } });
      }
      throw new Error("unexpected " + rpc.method + " " + (rpc.params?.name || ""));
    };
    const r = await canvaDesignAnswer([cfg], ASK,
      { fetchImpl: fetchImpl as any, sleep: async () => {} });
    expect(r.ok).toBe(true);
    expect(r.editUrl).toBe("https://www.canva.com/d/DAF123");
    expect(r.thumbnailUrl).toBe("https://media.canva.com/THUMB123");
    expect(r.reply).toContain("https://www.canva.com/d/DAF123");
    expect(r.reply).toContain("right here in chat");
    expect(r.verifiedText).toBe(true);
    expect(r.verifiedMascot).toBe(true);
    expect(calls.some((c) => c.params?.name === "generate-image")).toBe(false);
  });
});

describe("Canva MCP vs browser distinction (2026-12-17 final)", () => {
  it("open-only asks are browser, never MCP design creation", () => {
    for (const ask of ["Canva kholo", "Canva mein poster kholo",
                       "open my canva design", "canva poster khol do"]) {
      expect(isCanvaDesignRequest(ask), ask).toBe(false);
      const plan = parseVoiceIntent(ask);
      expect(plan.kind, ask).toBe("open-website");
      expect(plan.target, ask).toBe("https://www.canva.com");
    }
  });
  it("explicit Chrome ask opens browser even with poster create words", () => {
    const ask = "chrome mein canva khol kar poster banao";
    expect(isCanvaDesignRequest(ask)).toBe(false);
    const plan = parseVoiceIntent(ask);
    expect(plan.kind).toBe("open-website");
    expect(plan.target).toBe("https://www.canva.com");
    expect(plan.destination).toBe("chrome");
  });
  it("create asks still go to MCP, no image substitute", () => {
    for (const ask of [ASK, "Canva par banner chahiye",
                       "make a canva presentation"]) {
      expect(isCanvaDesignRequest(ask), ask).toBe(true);
      expect(parseVoiceIntent(ask).kind, ask).toBe("canva-design");
      expect(parseImageRequest(ask), ask).toBeNull();
    }
  });
});
