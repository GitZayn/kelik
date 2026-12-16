import { describe, it, expect } from "vitest";
import path from "node:path";
import { discoverMcpTools, callMcpTool, publicMcpServer } from "../src/agent/mcp-client.js";

const cfg = { id: "kelik-own", name: "Kelik own MCP",
  command: process.execPath, args: [path.join(process.cwd(), "dist/mcp/bin.js")],
  secrets: { SECRET_TOKEN: "never-show-this" }, approvedTools: [] as string[] };

describe("MCP client vs real Kelik MCP server (stdio)", () => {
  it("discovers tools", async () => {
    const tools = await discoverMcpTools(cfg);
    expect(tools.length).toBeGreaterThan(0);
    expect(tools[0].name).toBeTruthy();
  }, 30000);
  it("refuses unapproved tool, calls approved tool", async () => {
    const tools = await discoverMcpTools(cfg);
    const name = tools[0].name;
    await expect(callMcpTool(cfg, name, {})).rejects.toThrow(/not approved/);
    const r: any = await callMcpTool({ ...cfg, approvedTools: [name] }, name, {});
    expect(r).toBeTruthy();
  }, 30000);
  it("public view hides secrets", () => {
    const pub: any = publicMcpServer(cfg);
    expect(pub.secrets).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain("never-show-this");
    expect(pub.hasSecrets).toBe(true);
  });
});
