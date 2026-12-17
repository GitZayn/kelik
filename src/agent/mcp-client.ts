/**
 * MCP client (Zain yes 2026-12-16): Kelik connects to other
 * agents' MCP servers — remote URL (streamable HTTP JSON-RPC)
 * or local command (stdio). Tools are discovered, then each
 * tool needs explicit approval before Kelik may call it.
 * Secrets (env/header values) live only in the local store
 * file (0600), never in chat, logs, or tool results.
 *
 * Remote OAuth (Canva fix 2026-12-16): servers like Canva
 * (https://mcp.canva.com/mcp) answer 401 with a Bearer
 * challenge pointing at RFC 9728 protected-resource metadata.
 * Kelik now runs the MCP authorization flow: PRM -> RFC 8414
 * authorization-server metadata -> dynamic client registration
 * (RFC 7591, public client) -> authorization code + PKCE S256
 * in the user's own browser with a loopback redirect ->
 * token exchange (RFC 8707 resource) -> Bearer on every RPC.
 * Tokens live only in the local store (0600) via the
 * onOAuthTokens callback; refresh is tried before re-sign-in.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";

export interface McpOAuthTokens {
  accessToken: string;
  refreshToken?: string;
  /** Epoch ms when the access token expires. */
  expiresAt?: number;
  clientId: string;
  clientSecret?: string;
  tokenEndpoint: string;
  issuer: string;
  resource: string;
  scope?: string;
}
export interface McpServerConfig {
  id: string;
  name: string;
  url?: string;
  command?: string;
  args?: string[];
  /** Secret env/header values — local store only. */
  secrets?: Record<string, string>;
  /** OAuth tokens — local store only, never shown. */
  oauth?: McpOAuthTokens;
  /** Tool names the user approved for this server. */
  approvedTools?: string[];
  enabled?: boolean;
}
export interface McpTool { name: string; description?: string; inputSchema?: unknown }
export interface McpClientOptions {
  /** Open the sign-in page in the user's own browser. */
  openUrl?: (url: string) => void | Promise<void>;
  /** Persist fresh tokens into the local store. */
  onOAuthTokens?: (tokens: McpOAuthTokens) => void | Promise<void>;
  oauthTimeoutMs?: number;
  fetchImpl?: typeof fetch;
}

let rpcId = 1;
const INIT = { protocolVersion: "2025-03-26", capabilities: {},
  clientInfo: { name: "Kelik", version: "3.20.71" } };

export class McpAuthError extends Error {
  resourceMetadata?: string;
  scope?: string;
  constructor(message: string, resourceMetadata?: string, scope?: string) {
    super(message); this.name = "McpAuthError";
    this.resourceMetadata = resourceMetadata; this.scope = scope;
  }
}

function parseChallenge(header: string | null): { resourceMetadata?: string; scope?: string } {
  if (!header) return {};
  const get = (k: string) => header.match(new RegExp(k + '="([^"]+)"'))?.[1];
  return { resourceMetadata: get("resource_metadata"), scope: get("scope") };
}

interface HttpSession { sessionId?: string; protocolVersion?: string }

async function httpRpc(cfg: McpServerConfig, method: string, params: unknown,
  opts: McpClientOptions, session: HttpSession): Promise<any> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const headers: Record<string, string> = { "content-type": "application/json",
    accept: "application/json, text/event-stream" };
  for (const [k, v] of Object.entries(cfg.secrets ?? {})) headers[k] = v;
  if (cfg.oauth?.accessToken) headers.authorization = "Bearer " + cfg.oauth.accessToken;
  if (session.sessionId) headers["mcp-session-id"] = session.sessionId;
  if (session.protocolVersion) headers["mcp-protocol-version"] = session.protocolVersion;
  const isNotification = method.startsWith("notifications/");
  const res = await fetchImpl(cfg.url as string, { method: "POST", headers,
    body: JSON.stringify(isNotification
      ? { jsonrpc: "2.0", method, params }
      : { jsonrpc: "2.0", id: rpcId++, method, params }) });
  const sid = res.headers.get("mcp-session-id");
  if (sid) session.sessionId = sid;
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    const ch = parseChallenge(res.headers.get("www-authenticate"));
    throw new McpAuthError(
      `"${cfg.name}" needs sign-in (HTTP ${res.status}). ` +
      (opts.openUrl ? "Opening its sign-in page in your browser…"
        : "Press Discover tools in Settings → MCP Servers and sign in there."),
      ch.resourceMetadata, ch.scope);
  }
  if (isNotification) {
    if (!res.ok && res.status !== 202)
      throw new Error(`MCP server "${cfg.name}" rejected ${method} (HTTP ${res.status}).`);
    return undefined;
  }
  const line = text.split("\n").find((l) => l.startsWith("data:"))?.slice(5) ?? text;
  let data: any;
  try { data = JSON.parse(line); } catch {
    throw new Error(`MCP server "${cfg.name}" sent a non-JSON reply (HTTP ${res.status})` +
      (text.trim() ? ": " + text.trim().slice(0, 160) : "."));
  }
  if (data.error) throw new Error(data.error.message ||
    `MCP server "${cfg.name}" error (HTTP ${res.status}, code ${data.error.code ?? "?"}).`);
  if (!res.ok) throw new Error(`MCP server "${cfg.name}" failed (HTTP ${res.status}).`);
  return data.result;
}

/* ---------------- OAuth (MCP authorization) ---------------- */

const b64url = (b: Buffer) => b.toString("base64url");

async function getJson(fetchImpl: typeof fetch, url: string): Promise<any | null> {
  try {
    const r = await fetchImpl(url, { headers: { accept: "application/json" } });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

async function discoverOAuth(cfg: McpServerConfig, authErr: McpAuthError,
  opts: McpClientOptions) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const serverUrl = new URL(cfg.url as string);
  const prmUrls = [authErr.resourceMetadata,
    serverUrl.origin + "/.well-known/oauth-protected-resource" + serverUrl.pathname,
    serverUrl.origin + "/.well-known/oauth-protected-resource"].filter(Boolean) as string[];
  let prm: any = null;
  for (const u of prmUrls) { prm = await getJson(fetchImpl, u); if (prm?.authorization_servers?.length) break; }
  if (!prm?.authorization_servers?.length)
    throw new Error(`"${cfg.name}" asked for sign-in but published no OAuth metadata, so Kelik cannot sign in for you.`);
  const issuer = String(prm.authorization_servers[0]).replace(/\/$/, "");
  const iu = new URL(issuer);
  const asUrls = [
    iu.origin + "/.well-known/oauth-authorization-server" + iu.pathname.replace(/\/$/, ""),
    iu.origin + "/.well-known/openid-configuration" + iu.pathname.replace(/\/$/, ""),
    issuer + "/.well-known/openid-configuration",
  ];
  let as: any = null;
  for (const u of [...new Set(asUrls)]) { as = await getJson(fetchImpl, u); if (as?.authorization_endpoint) break; }
  if (!as?.authorization_endpoint || !as?.token_endpoint)
    throw new Error(`"${cfg.name}" sign-in server (${issuer}) published no usable OAuth endpoints.`);
  if (as.issuer && String(as.issuer).replace(/\/$/, "") !== issuer)
    throw new Error(`"${cfg.name}" sign-in metadata issuer does not match — refusing to sign in.`);
  const methods: string[] = as.code_challenge_methods_supported ?? [];
  if (!methods.includes("S256"))
    throw new Error(`"${cfg.name}" sign-in does not offer PKCE S256 — refusing to sign in.`);
  const resource = String(prm.resource || cfg.url).replace(/\/$/, "");
  const scope = authErr.scope || (Array.isArray(prm.scopes_supported)
    ? prm.scopes_supported.join(" ") : undefined);
  return { as, issuer, resource, scope };
}

function loopbackCallback(timeoutMs: number) {
  let resolveCode!: (v: { code: string; redirectUri: string }) => void;
  let rejectCode!: (e: Error) => void;
  const promise = new Promise<{ code: string; redirectUri: string }>((res, rej) => {
    resolveCode = res; rejectCode = rej;
  });
  const state = b64url(randomBytes(24));
  const server = createServer((req, res) => {
    const u = new URL(req.url || "/", "http://127.0.0.1");
    if (u.pathname !== "/callback") { res.writeHead(404); res.end(); return; }
    const done = (ok: boolean, msg: string) => {
      res.writeHead(ok ? 200 : 400, { "content-type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><title>Kelik</title><body style="font-family:sans-serif;padding:2rem">` +
        `<h2>${ok ? "Kelik is connected" : "Sign-in did not finish"}</h2><p>${msg}</p></body>`);
    };
    if (u.searchParams.get("state") !== state) {
      done(false, "State check failed. Close this tab and press Discover tools again in Kelik.");
      server.close(); rejectCode(new Error("Sign-in state check failed — nothing was connected."));
      return;
    }
    const err = u.searchParams.get("error");
    const code = u.searchParams.get("code");
    if (err || !code) {
      done(false, "The sign-in was cancelled or refused. Close this tab and try again in Kelik.");
      server.close();
      rejectCode(new Error(`Sign-in was not completed (${err || "no code returned"}).`));
      return;
    }
    done(true, "You can close this tab and go back to Kelik — your tools are loading.");
    const addr = server.address() as { port: number };
    server.close();
    resolveCode({ code, redirectUri: `http://127.0.0.1:${addr.port}/callback` });
  });
  return new Promise<{ state: string; redirectUri: string;
    wait: () => Promise<{ code: string; redirectUri: string }> }>((resolve, reject) => {
    const timer = setTimeout(() => {
      server.close();
      rejectCode(new Error("Sign-in timed out. Press Discover tools again and finish signing in in your browser."));
    }, timeoutMs);
    promise.then(() => clearTimeout(timer), () => clearTimeout(timer));
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      resolve({ state, redirectUri: `http://127.0.0.1:${addr.port}/callback`,
        wait: () => promise });
    });
  });
}

async function tokenRequest(fetchImpl: typeof fetch, tokenEndpoint: string,
  body: Record<string, string>, clientSecret?: string): Promise<any> {
  const form = new URLSearchParams(body);
  if (clientSecret) form.set("client_secret", clientSecret);
  const r = await fetchImpl(tokenEndpoint, { method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: form.toString() });
  const data: any = await r.json().catch(() => null);
  if (!r.ok || !data?.access_token)
    throw new Error("Sign-in token exchange failed" +
      (data?.error ? ` (${data.error})` : ` (HTTP ${r.status})`) + ". Try Discover tools again.");
  return data;
}

function toTokens(data: any, base: Partial<McpOAuthTokens>): McpOAuthTokens {
  return {
    accessToken: String(data.access_token),
    refreshToken: data.refresh_token ? String(data.refresh_token) : base.refreshToken,
    expiresAt: data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : undefined,
    clientId: String(base.clientId), clientSecret: base.clientSecret,
    tokenEndpoint: String(base.tokenEndpoint), issuer: String(base.issuer),
    resource: String(base.resource),
    scope: data.scope ? String(data.scope) : base.scope,
  };
}

async function refreshOAuth(cfg: McpServerConfig, opts: McpClientOptions): Promise<boolean> {
  const o = cfg.oauth;
  if (!o?.refreshToken || !o.tokenEndpoint) return false;
  try {
    const data = await tokenRequest(opts.fetchImpl ?? fetch, o.tokenEndpoint, {
      grant_type: "refresh_token", refresh_token: o.refreshToken,
      client_id: o.clientId, resource: o.resource,
    }, o.clientSecret);
    cfg.oauth = toTokens(data, o);
    await opts.onOAuthTokens?.(cfg.oauth);
    return true;
  } catch { return false; }
}

async function runOAuth(cfg: McpServerConfig, authErr: McpAuthError,
  opts: McpClientOptions): Promise<void> {
  if (!opts.openUrl) throw authErr;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const { as, issuer, resource, scope } = await discoverOAuth(cfg, authErr, opts);
  const cb = await loopbackCallback(opts.oauthTimeoutMs ?? 5 * 60 * 1000);

  // Client identity: dynamic registration (public client, PKCE)
  // fresh each sign-in — the loopback redirect port changes, and
  // a stored registration only allowlists its original port.
  let clientId: string | undefined;
  let clientSecret: string | undefined;
  if (!as.registration_endpoint && cfg.oauth?.issuer === issuer) {
    clientId = cfg.oauth.clientId; clientSecret = cfg.oauth.clientSecret;
  }
  if (!clientId) {
    if (!as.registration_endpoint)
      throw new Error(`"${cfg.name}" sign-in needs a pre-registered client Kelik does not have, so Kelik cannot sign in automatically.`);
    const reg = await fetchImpl(as.registration_endpoint, { method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        client_name: "Kelik",
        redirect_uris: [cb.redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        ...(scope ? { scope } : {}),
      }) });
    const regData: any = await reg.json().catch(() => null);
    if (!reg.ok || !regData?.client_id)
      throw new Error(`"${cfg.name}" refused to register Kelik for sign-in (HTTP ${reg.status}).`);
    clientId = String(regData.client_id);
    clientSecret = regData.client_secret ? String(regData.client_secret) : undefined;
  }

  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const authUrl = new URL(as.authorization_endpoint);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", cb.redirectUri);
  authUrl.searchParams.set("state", cb.state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("resource", resource);
  if (scope) authUrl.searchParams.set("scope", scope);
  await opts.openUrl(authUrl.toString());
  const { code } = await cb.wait();
  const data = await tokenRequest(fetchImpl, as.token_endpoint, {
    grant_type: "authorization_code", code,
    redirect_uri: cb.redirectUri, client_id: clientId,
    code_verifier: verifier, resource,
  }, clientSecret);
  cfg.oauth = toTokens(data, { clientId, clientSecret,
    tokenEndpoint: as.token_endpoint, issuer, resource, scope });
  await opts.onOAuthTokens?.(cfg.oauth);
}

/* ---------------- sessions ---------------- */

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

async function httpSession<T>(cfg: McpServerConfig, opts: McpClientOptions,
  fn: (rpc: (m: string, p: unknown) => Promise<any>) => Promise<T>): Promise<T> {
  const session: HttpSession = {};
  const rpc = (m: string, p: unknown) => httpRpc(cfg, m, p, opts, session);
  const init = await rpc("initialize", INIT);
  session.protocolVersion = init?.protocolVersion || INIT.protocolVersion;
  await rpc("notifications/initialized", {}).catch(() => undefined);
  return fn(rpc);
}

async function withSession<T>(cfg: McpServerConfig, opts: McpClientOptions,
  fn: (rpc: (m: string, p: unknown) => Promise<any>) => Promise<T>): Promise<T> {
  if (cfg.url) {
    // Proactive refresh when the stored token is (nearly) expired.
    if (cfg.oauth?.expiresAt && cfg.oauth.expiresAt < Date.now() + 30_000)
      await refreshOAuth(cfg, opts);
    try {
      return await httpSession(cfg, opts, fn);
    } catch (e) {
      if (!(e instanceof McpAuthError)) throw e;
      if (await refreshOAuth(cfg, opts)) {
        try { return await httpSession(cfg, opts, fn); }
        catch (e2) { if (!(e2 instanceof McpAuthError)) throw e2; }
      }
      await runOAuth(cfg, e, opts); // throws a clear sign-in error if no browser hook
      return httpSession(cfg, opts, fn);
    }
  }
  if (!cfg.command) throw new Error("MCP server needs a URL or a local command.");
  const s = stdioSession(cfg);
  try {
    await s.call("initialize", INIT);
    s.notify("notifications/initialized");
    return await fn(s.call);
  } finally { s.close(); }
}

export async function discoverMcpTools(cfg: McpServerConfig,
  opts: McpClientOptions = {}): Promise<McpTool[]> {
  const r = await withSession(cfg, opts, (rpc) => rpc("tools/list", {}));
  return (r?.tools ?? []).map((t: any) => ({ name: String(t.name),
    description: t.description ? String(t.description).slice(0, 300) : undefined,
    inputSchema: t.inputSchema }));
}

/** Call only user-approved tools; approval is per server+tool. */
export async function callMcpTool(cfg: McpServerConfig, tool: string,
  args: Record<string, unknown> = {}, opts: McpClientOptions = {}): Promise<unknown> {
  if (cfg.enabled === false) throw new Error(`MCP server "${cfg.name}" is off.`);
  if (!(cfg.approvedTools ?? []).includes(tool))
    throw new Error(`Tool "${tool}" on "${cfg.name}" is not approved. Approve it in Settings → MCP Servers first.`);
  return withSession(cfg, opts, (rpc) => rpc("tools/call", { name: tool, arguments: args }));
}

/** Redacted view for UI/chat: never secrets or tokens. */
export function publicMcpServer(cfg: McpServerConfig) {
  const { secrets, oauth, ...rest } = cfg;
  return { ...rest,
    hasSecrets: Boolean(secrets && Object.keys(secrets).length),
    signedIn: Boolean(oauth?.accessToken) };
}

/* ---------------- Exa search routing ----------------
 * Zain 2026-12-16: web search goes through the approved Exa
 * MCP tool, not Google. Only an explicitly approved
 * web_search_exa tool on an Exa server counts — approval in
 * Settings is still the gate, nothing auto-connects. */

export function findApprovedExaSearch(servers: McpServerConfig[]):
  { cfg: McpServerConfig; tool: string } | null {
  for (const cfg of servers ?? []) {
    if (cfg.enabled === false || !cfg.url) continue;
    let host = "";
    try { host = new URL(cfg.url).hostname.toLowerCase(); } catch { continue; }
    const isExa = host === "mcp.exa.ai" || host.endsWith(".exa.ai")
      || /\bexa\b/i.test(cfg.name || "");
    if (!isExa) continue;
    const tool = (cfg.approvedTools ?? []).find((t) => /web_search_exa|exa.*search|search.*exa/i.test(t));
    if (tool) return { cfg, tool };
  }
  return null;
}

/** Parse an MCP tools/call result into title/url/snippet rows. */
export function parseMcpSearchResult(result: any):
  { title: string; url: string; snippet: string }[] {
  const texts: string[] = [];
  for (const c of result?.content ?? [])
    if (c?.type === "text" && typeof c.text === "string") texts.push(c.text);
  if (typeof result?.structuredContent?.text === "string")
    texts.push(result.structuredContent.text);
  const text = texts.join("\n");
  const rows: { title: string; url: string; snippet: string }[] = [];
  // Exa format blocks: Title: … / URL: … / Highlights: …
  for (const block of text.split(/\n(?=Title:\s)/)) {
    const title = block.match(/^Title:\s*(.+)$/m)?.[1]?.trim();
    const url = block.match(/^URL:\s*(\S+)$/m)?.[1]?.trim();
    if (!title || !url) continue;
    const hi = block.split(/^(?:Highlights|Text|Summary):\s*/m)[1] ?? "";
    rows.push({ title, url,
      snippet: hi.replace(/\s+/g, " ").replace(/^\[\.\.\.\]\s*/, "").trim().slice(0, 420) });
    if (rows.length >= 5) break;
  }
  if (!rows.length && text.trim()) {
    const url = text.match(/https?:\/\/\S+/)?.[0]?.replace(/[)\].,]+$/, "") ?? "";
    rows.push({ title: "Exa search result", url,
      snippet: text.replace(/\s+/g, " ").trim().slice(0, 600) });
  }
  return rows;
}

/**
 * Search via approved Exa MCP. Returns null when no approved
 * Exa tool is configured (caller keeps its normal route);
 * throws a clear error when Exa is configured but fails, so
 * the caller does not silently fall back to Google.
 */
export async function exaSearchAnswer(servers: McpServerConfig[], query: string,
  opts: McpClientOptions = {}): Promise<
  { answer: string; sourceName: string; sourceUrl: string } | null> {
  const found = findApprovedExaSearch(servers);
  if (!found) return null;
  const result: any = await callMcpTool(found.cfg, found.tool,
    { query, numResults: 5 }, opts);
  if (result?.isError)
    throw new Error("Exa search failed: " +
      String(result?.content?.[0]?.text || "the Exa MCP server returned an error."));
  const rows = parseMcpSearchResult(result);
  const best = rows.find((r) => r.snippet.length > 40) ?? rows[0];
  if (!best) throw new Error(`Exa search found nothing clear for "${query}".`);
  let host = best.url;
  try { host = new URL(best.url).hostname.replace(/^www\./, ""); } catch { /* keep */ }
  const more = rows.slice(1, 4).filter((r) => r.url && r.url !== best.url)
    .map((r) => `${r.title} — ${r.url}`).join("\n");
  return {
    answer: `${best.snippet || best.title} (Source: ${host} — ${best.url}, via Exa)` +
      (more ? `\nMore: ${more}` : ""),
    sourceName: host, sourceUrl: best.url,
  };
}
