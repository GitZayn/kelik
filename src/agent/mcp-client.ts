/**
 * MCP client (Zain yes 2026-12-16): Kelik connects to other
 * agents' MCP servers — remote URL (streamable HTTP JSON-RPC)
 * or local command (stdio). Tools are discovered, then each
 * tool needs explicit approval before Kelik may call it.
 * Secrets (env/header values) live only in the local store
 * file (0600), never in chat, logs, or tool results.
 */
import { spawn, type ChildProcess } from "node:child_process";

export interface McpServerConfig {
  id: string;
  name: string;
  url?: string;
  command?: string;
  args?: string[];
  /** Secret env/header values — local store only. */
  secrets?: Record<string, string>;
  /** Tool names the user approved for this server. */
  approvedTools?: string[];
  enabled?: boolean;
}
export interface McpTool { name: string; description?: string; inputSchema?: unknown }

let rpcId = 1;
const INIT = { protocolVersion: "2025-03-26", capabilities: {},
  clientInfo: { name: "Kelik", version: "3.20.56" } };

async function httpRpc(cfg: McpServerConfig, method: string, params: unknown): Promise<any> {
  const headers: Record<string, string> = { "content-type": "application/json",
    accept: "application/json, text/event-stream" };
  for (const [k, v] of Object.entries(cfg.secrets ?? {})) headers[k] = v;
  const res = await fetch(cfg.url as string, { method: "POST", headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params }) });
  const text = await res.text();
  const line = text.split("\n").find((l) => l.startsWith("data:"))?.slice(5) ?? text;
  const data = JSON.parse(line);
  if (data.error) throw new Error(data.error.message || "MCP server error");
  return data.result;
}

function stdioSession(cfg: McpServerConfig) {
  const child: ChildProcess = spawn(cfg.command as string, cfg.args ?? [],
    { env: { ...process.env, ...(cfg.secrets ?? {}) }, stdio: ["pipe", "pipe", "pipe"] });
  const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  let buf = "";
  child.stdout?.on("data", (chunk) => {
    buf += String(chunk);
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        const p = pending.get(msg.id);
        if (p) { pending.delete(msg.id);
          msg.error ? p.reject(new Error(msg.error.message || "MCP error")) : p.resolve(msg.result); }
      } catch { /* non-protocol line ignored */ }
    }
  });
  const call = (method: string, params: unknown) => new Promise<any>((resolve, reject) => {
    const id = rpcId++;
    pending.set(id, { resolve, reject });
    child.stdin?.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    setTimeout(() => { if (pending.delete(id)) reject(new Error("MCP server timed out")); }, 20000);
  });
  const notify = (method: string) =>
    child.stdin?.write(JSON.stringify({ jsonrpc: "2.0", method, params: {} }) + "\n");
  return { call, notify, close: () => { try { child.kill(); } catch {} } };
}

async function withSession<T>(cfg: McpServerConfig,
  fn: (rpc: (m: string, p: unknown) => Promise<any>) => Promise<T>): Promise<T> {
  if (cfg.url) {
    await httpRpc(cfg, "initialize", INIT);
    return fn((m, p) => httpRpc(cfg, m, p));
  }
  if (!cfg.command) throw new Error("MCP server needs a URL or a local command.");
  const s = stdioSession(cfg);
  try {
    await s.call("initialize", INIT);
    s.notify("notifications/initialized");
    return await fn(s.call);
  } finally { s.close(); }
}

export async function discoverMcpTools(cfg: McpServerConfig): Promise<McpTool[]> {
  const r = await withSession(cfg, (rpc) => rpc("tools/list", {}));
  return (r?.tools ?? []).map((t: any) => ({ name: String(t.name),
    description: t.description ? String(t.description).slice(0, 300) : undefined,
    inputSchema: t.inputSchema }));
}

/** Call only user-approved tools; approval is per server+tool. */
export async function callMcpTool(cfg: McpServerConfig, tool: string,
  args: Record<string, unknown> = {}): Promise<unknown> {
  if (cfg.enabled === false) throw new Error(`MCP server "${cfg.name}" is off.`);
  if (!(cfg.approvedTools ?? []).includes(tool))
    throw new Error(`Tool "${tool}" on "${cfg.name}" is not approved. Approve it in Settings → MCP Servers first.`);
  return withSession(cfg, (rpc) => rpc("tools/call", { name: tool, arguments: args }));
}

/** Redacted view for UI/chat: never secrets. */
export function publicMcpServer(cfg: McpServerConfig) {
  const { secrets, ...rest } = cfg;
  return { ...rest, hasSecrets: Boolean(secrets && Object.keys(secrets).length) };
}
