/**
 * Kelik Connectors framework: connect Gmail, Google Calendar,
 * Google Drive, YouTube and Facebook with the user's permission,
 * so Kelik can work inside them. Honest by design:
 *
 * - OAuth only works when Kelik has a registered OAuth client ID
 *   for that provider (env KELIK_GOOGLE_CLIENT_ID /
 *   KELIK_FACEBOOK_CLIENT_ID, set by the app owner after creating
 *   the provider app and passing provider review). Until then
 *   "Connect" says so plainly and offers the browser fallback:
 *   open the service in Kelik Browser and Kelik helps there,
 *   with the user logging in themselves. Kelik never asks for or
 *   types the user's password.
 * - Tokens, when OAuth is configured, live only on this PC
 *   (local settings file, redacted from the API and backups,
 *   like model keys). Nothing goes to Kelik servers.
 * - Scopes are read-first and minimal; write scopes are listed
 *   separately so the user sees exactly what they approve.
 */
export type ConnectorId = "gmail" | "calendar" | "drive" | "youtube" | "facebook";

export interface ConnectorDef {
  id: ConnectorId;
  name: string;
  provider: "google" | "facebook";
  /** What Kelik can do once connected (shown in the UI). */
  canDo: string;
  readScopes: string[];
  writeScopes: string[];
  authUrl: string;
  tokenUrl: string;
  /** Browser fallback: where Kelik opens it without OAuth. */
  fallbackUrl: string;
  envClientId: string;
}

export const CONNECTORS: ConnectorDef[] = [
  {
    id: "gmail", name: "Gmail", provider: "google",
    canDo: "Read and search your email, draft replies for your approval, and send only when you say send.",
    readScopes: ["https://www.googleapis.com/auth/gmail.readonly"],
    writeScopes: ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.compose"],
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    fallbackUrl: "https://mail.google.com/",
    envClientId: "KELIK_GOOGLE_CLIENT_ID",
  },
  {
    id: "calendar", name: "Google Calendar", provider: "google",
    canDo: "See your schedule, find free time, and add events or reminders you ask for.",
    readScopes: ["https://www.googleapis.com/auth/calendar.readonly"],
    writeScopes: ["https://www.googleapis.com/auth/calendar.events"],
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    fallbackUrl: "https://calendar.google.com/",
    envClientId: "KELIK_GOOGLE_CLIENT_ID",
  },
  {
    id: "drive", name: "Google Drive", provider: "google",
    canDo: "Find and read your files and documents, and save files Kelik makes for you.",
    readScopes: ["https://www.googleapis.com/auth/drive.readonly"],
    writeScopes: ["https://www.googleapis.com/auth/drive.file"],
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    fallbackUrl: "https://drive.google.com/",
    envClientId: "KELIK_GOOGLE_CLIENT_ID",
  },
  {
    id: "youtube", name: "YouTube", provider: "google",
    canDo: "See your channel, videos and comments, and help with titles, descriptions and replies.",
    readScopes: ["https://www.googleapis.com/auth/youtube.readonly"],
    writeScopes: ["https://www.googleapis.com/auth/youtube.force-ssl"],
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    fallbackUrl: "https://www.youtube.com/",
    envClientId: "KELIK_GOOGLE_CLIENT_ID",
  },
  {
    id: "facebook", name: "Facebook", provider: "facebook",
    canDo: "See your Pages and posts, and draft posts or replies for your approval.",
    readScopes: ["public_profile", "pages_show_list", "pages_read_engagement"],
    writeScopes: ["pages_manage_posts"],
    authUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v21.0/oauth/access_token",
    fallbackUrl: "https://www.facebook.com/",
    envClientId: "KELIK_FACEBOOK_CLIENT_ID",
  },
];

export function connectorById(id: string): ConnectorDef | undefined {
  return CONNECTORS.find((c) => c.id === id);
}

export interface ConnectorState {
  connected: boolean;
  /** "oauth" = one-tap tokens; "browser" = user logged in in Kelik Browser/Chrome, no tokens. */
  mode?: "oauth" | "browser";
  browserOpenedAt?: number;
  accountLabel?: string;
  connectedAt?: number;
  /** OAuth tokens — local file only, redacted everywhere else. */
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
}
export type ConnectorsState = Partial<Record<ConnectorId, ConnectorState>>;

export function normalizeConnectors(input: unknown): ConnectorsState {
  const out: ConnectorsState = {};
  if (!input || typeof input !== "object") return out;
  for (const def of CONNECTORS) {
    const raw = (input as Record<string, any>)[def.id];
    if (!raw || typeof raw !== "object") continue;
    out[def.id] = {
      connected: raw.connected === true,
      mode: raw.mode === "oauth" || raw.mode === "browser" ? raw.mode : undefined,
      browserOpenedAt: Number(raw.browserOpenedAt) || undefined,
      accountLabel: typeof raw.accountLabel === "string" ? raw.accountLabel.slice(0, 120) : undefined,
      connectedAt: Number(raw.connectedAt) || undefined,
      accessToken: typeof raw.accessToken === "string" && raw.accessToken.length >= 8 ? raw.accessToken.slice(0, 4000) : undefined,
      refreshToken: typeof raw.refreshToken === "string" && raw.refreshToken.length >= 8 ? raw.refreshToken.slice(0, 4000) : undefined,
      expiresAt: Number(raw.expiresAt) || undefined,
    };
  }
  return out;
}

/** What the UI/API may see: status only, never tokens. */
export function connectorStatuses(state: ConnectorsState, env: Record<string, string | undefined> = {}) {
  return CONNECTORS.map((def) => {
    const s = state[def.id];
    const configured = Boolean(env[def.envClientId]?.trim());
    const oauthConnected = Boolean(s?.connected && s?.accessToken);
    const browserConnected = Boolean(!oauthConnected && s?.mode === "browser" && s?.browserOpenedAt);
    return {
      id: def.id, name: def.name, canDo: def.canDo,
      connected: oauthConnected,
      browserConnected,
      mode: oauthConnected ? "oauth" : browserConnected ? "browser" : "none",
      statusLabel: oauthConnected ? "Connected" : browserConnected ? "Browser-connected — log in there, Kelik helps in the browser" : configured ? "Not connected" : "Opens in browser — one-tap connect not switched on yet",
      connectLabel: configured ? `Connect ${def.name}` : `Open ${def.name} and connect in browser`,
      accountLabel: s?.connected ? s.accountLabel ?? "" : "",
      oauthConfigured: configured,
      fallbackUrl: def.fallbackUrl,
      scopes: [...def.readScopes, ...def.writeScopes],
    };
  });
}

/**
 * Start a connect flow. If OAuth is not configured for this
 * provider yet, say so honestly and give the browser fallback —
 * never fake a connection.
 */
export function startConnect(
  id: string,
  opts: { env?: Record<string, string | undefined>; redirectUri: string; state: string; codeChallenge?: string },
): { ok: true; mode: "oauth"; authUrl: string } | { ok: true; mode: "browser"; openUrl: string; fallbackUrl: string; reason: string } | { ok: false; reason: string; fallbackUrl: string } {
  const def = connectorById(id);
  if (!def) return { ok: false, reason: "Unknown connector.", fallbackUrl: "" };
  const clientId = opts.env?.[def.envClientId]?.trim();
  if (!clientId) {
    return {
      ok: true,
      mode: "browser",
      openUrl: def.fallbackUrl,
      reason: `Opening ${def.name} in the browser for you. Log in there yourself — Kelik never sees your password — then ask Kelik to read or help there. One-tap connect is not switched on yet because Kelik's ${def.provider === "google" ? "Google" : "Facebook"} app registration is pending, so this is browser-connected, not a direct account link.`,
      fallbackUrl: def.fallbackUrl,
    };
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: [...def.readScopes, ...def.writeScopes].join(def.provider === "facebook" ? "," : " "),
    state: opts.state,
  });
  if (def.provider === "google") {
    params.set("access_type", "offline");
    params.set("prompt", "consent");
    if (opts.codeChallenge) {
      params.set("code_challenge", opts.codeChallenge);
      params.set("code_challenge_method", "S256");
    }
  }
  return { ok: true, mode: "oauth", authUrl: `${def.authUrl}?${params.toString()}` };
}

/** Exchange an OAuth code for tokens (fetch injectable for tests). */
export async function exchangeCode(
  id: string,
  opts: { env?: Record<string, string | undefined>; code: string; redirectUri: string; codeVerifier?: string; fetchFn?: typeof fetch },
): Promise<ConnectorState> {
  const def = connectorById(id);
  if (!def) throw new Error("Unknown connector.");
  const clientId = opts.env?.[def.envClientId]?.trim();
  if (!clientId) throw new Error(`${def.name} connect is not configured yet.`);
  const body = new URLSearchParams({
    client_id: clientId, code: opts.code, redirect_uri: opts.redirectUri, grant_type: "authorization_code",
  });
  const secret = opts.env?.[def.provider === "google" ? "KELIK_GOOGLE_CLIENT_SECRET" : "KELIK_FACEBOOK_CLIENT_SECRET"]?.trim();
  if (secret) body.set("client_secret", secret);
  if (opts.codeVerifier) body.set("code_verifier", opts.codeVerifier);
  const fetchFn = opts.fetchFn ?? fetch;
  const res = await fetchFn(def.tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok || !data.access_token) {
    throw new Error(`${def.name} did not complete the connection. Nothing was connected; you can try again or open ${def.name} in Kelik Browser.`);
  }
  return {
    connected: true,
    mode: "oauth",
    connectedAt: Date.now(),
    accessToken: String(data.access_token),
    refreshToken: data.refresh_token ? String(data.refresh_token) : undefined,
    expiresAt: data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : undefined,
  };
}

/** "connect gmail" / "gmail kholo" style commands from chat/voice. */
export function parseConnectorCommand(text: string): { id: ConnectorId; action: "connect" | "open" | "disconnect" } | null {
  const t = ` ${String(text || "").toLowerCase()} `;
  const aliases: [ConnectorId, string[]][] = [
    ["gmail", ["gmail", "google mail", "my email", "meri email"]],
    ["calendar", ["google calendar", "calendar", "calender"]],
    ["drive", ["google drive", "drive"]],
    ["youtube", ["youtube", "you tube"]],
    ["facebook", ["facebook", "fb"]],
  ];
  for (const [id, names] of aliases) {
    if (!names.some((n) => t.includes(` ${n} `) || t.includes(` ${n},`) || t.trim().endsWith(n))) continue;
    if (/\b(disconnect|unlink|hatao|band karo connection)\b/.test(t)) return { id, action: "disconnect" };
    if (/\b(connect|link|jodo|jorna|add)\b/.test(t)) return { id, action: "connect" };
    if (/\b(open|kholo|khol|check|dekho|show)\b/.test(t)) return { id, action: "open" };
    return null;
  }
  return null;
}

/** Plain reply for a connector command, honest about OAuth state. */
export function connectorCommandReply(
  cmd: { id: ConnectorId; action: "connect" | "open" | "disconnect" },
  state: ConnectorsState,
  env: Record<string, string | undefined> = {},
): { reply: string; openUrl?: string } {
  const def = connectorById(cmd.id)!;
  const connected = Boolean(state[cmd.id]?.connected && state[cmd.id]?.accessToken);
  if (cmd.action === "open") {
    return { reply: `There you go — ${def.name} is open in Kelik Browser.`, openUrl: def.fallbackUrl };
  }
  if (cmd.action === "disconnect") {
    return { reply: connected ? `${def.name} is disconnected now, and its tokens are deleted from this PC.` : `${def.name} is not connected.` };
  }
  if (connected) return { reply: `${def.name} is already connected${state[cmd.id]?.accountLabel ? ` (${state[cmd.id]!.accountLabel})` : ""}.` };
  const started = startConnect(cmd.id, { env, redirectUri: "http://127.0.0.1/api/connectors/callback", state: "chat" });
  if (!started.ok) return { reply: started.reason, openUrl: started.fallbackUrl };
  if (started.mode === "browser") return { reply: started.reason, openUrl: started.openUrl };
  return { reply: `I opened the ${def.name} sign-in for you — approve access there. I never see your password.`, openUrl: started.authUrl };
}

/** Record browser-connected state (no tokens, no fake OAuth). */
export function markBrowserConnected(state: ConnectorsState, id: string): ConnectorsState {
  const def = connectorById(id);
  if (!def) return state;
  const prev = state[def.id];
  if (prev?.connected && prev?.accessToken) return state;
  return { ...state, [def.id]: { connected: false, mode: "browser", browserOpenedAt: Date.now() } };
}
