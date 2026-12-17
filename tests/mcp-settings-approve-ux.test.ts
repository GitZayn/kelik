/**
 * MCP Settings approve UX (Zain PC): approving a tool still
 * showed "Approve tool", closed the discovered list, and
 * forced another Discover tools press for the next tool.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { settingsHtml } from "../src/agent/settings-page.js";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";

describe("MCP Settings approve UX", () => {
  it("approved tools show Approved, list stays open, next approve needs no rediscover", () => {
    const html = settingsHtml("test");
    // Approved state is rendered from the approved list.
    expect(html).toContain("Approved ✓");
    expect(html).toContain("data-mcp-approved");
    expect(html).toContain("approved.indexOf(t.name)");
    // Discovered tools are cached and re-opened on refresh.
    expect(html).toContain("var mcpDiscovered={}");
    expect(html).toContain("if(mcpDiscovered[s.id])renderMcpTools(s.id)");
    // Approve refreshes state from the server and updates the
    // list in place instead of reloading (closing) everything.
    const approve = html.slice(html.indexOf('data-mcp-approve-tool'), html.indexOf("function renderMcp(){"));
    expect(approve).toContain('fetch("/api/mcp/approve"');
    expect(approve).toContain('fetch("/api/mcp/servers")');
    expect(approve).toContain("renderMcpTools(serverId)");
    expect(approve).not.toContain("loadMcp()");
    expect(html).toContain("The list stays open");
  });

  it("server discover/approve return approved state for refresh", async () => {
    const require = createRequire(import.meta.url);
    const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs") as {
      createKelikDesktopServer: (v: unknown, ver: string, cb: unknown, opts: unknown) => import("node:http").Server;
      listenLocal: (s: import("node:http").Server) => Promise<string>;
    };
    const { createVoiceSession, handleVoiceUtterance, answerVoicePermission, pendingPermissionCard } =
      await import("../src/agent/voice-interface.js");
    const dir = mkdtempSync(join(tmpdir(), "kelik-mcp-approve-"));
    const store = join(dir, "servers.json");
    writeFileSync(store, JSON.stringify([{
      id: "canva", name: "canva", url: "https://mcp.canva.com/mcp",
      approvedTools: ["create-design"], enabled: true,
    }]));
    const server = createKelikDesktopServer(
      { voiceInterfaceHtml, createVoiceSession, handleVoiceUtterance, answerVoicePermission, pendingPermissionCard },
      "test", undefined,
      {
        settingsHtml, mcpStorePath: store,
        mcpClient: {
          discoverMcpTools: async () => [
            { name: "create-design", description: "Create" },
            { name: "get-design-pages", description: "Pages" },
            { name: "export-design", description: "Export" },
          ],
          callMcpTool: async () => ({}),
        },
      },
    );
    const base = await listenLocal(server);
    const post = async (path: string, body: unknown) => (await fetch(`${base}${path}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    })).json() as any;
    try {
      const found = await post("api/mcp/discover", { id: "canva" });
      expect(found.ok).toBe(true);
      expect(found.tools).toHaveLength(3);
      // Already-approved tool arrives marked, so the UI shows
      // "Approved ✓" instead of "Approve tool" again.
      expect(found.approvedTools).toEqual(["create-design"]);
      expect(found.server.approvedTools).toEqual(["create-design"]);

      const one = await post("api/mcp/approve", { id: "canva", tool: "get-design-pages" });
      expect(one.server.approvedTools).toEqual(["create-design", "get-design-pages"]);
      // Refresh-from-server state the UI re-renders in place.
      const fresh = await (await fetch(`${base}api/mcp/servers`)).json() as any;
      expect(fresh.servers[0].approvedTools).toEqual(["create-design", "get-design-pages"]);

      // Next tool approves without another discover round-trip.
      const two = await post("api/mcp/approve", { id: "canva", tool: "export-design" });
      expect(two.server.approvedTools).toEqual(["create-design", "get-design-pages", "export-design"]);
    } finally {
      server.close();
    }
  });
});
