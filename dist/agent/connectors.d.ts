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
export declare const CONNECTORS: ConnectorDef[];
export declare function connectorById(id: string): ConnectorDef | undefined;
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
export declare function normalizeConnectors(input: unknown): ConnectorsState;
/** What the UI/API may see: status only, never tokens. */
export declare function connectorStatuses(state: ConnectorsState, env?: Record<string, string | undefined>): {
    id: ConnectorId;
    name: string;
    canDo: string;
    connected: boolean;
    browserConnected: boolean;
    mode: string;
    statusLabel: string;
    connectLabel: string;
    accountLabel: string;
    oauthConfigured: boolean;
    fallbackUrl: string;
    scopes: string[];
}[];
/**
 * Start a connect flow. If OAuth is not configured for this
 * provider yet, say so honestly and give the browser fallback —
 * never fake a connection.
 */
export declare function startConnect(id: string, opts: {
    env?: Record<string, string | undefined>;
    redirectUri: string;
    state: string;
    codeChallenge?: string;
}): {
    ok: true;
    mode: "oauth";
    authUrl: string;
} | {
    ok: true;
    mode: "browser";
    openUrl: string;
    fallbackUrl: string;
    reason: string;
} | {
    ok: false;
    reason: string;
    fallbackUrl: string;
};
/** Exchange an OAuth code for tokens (fetch injectable for tests). */
export declare function exchangeCode(id: string, opts: {
    env?: Record<string, string | undefined>;
    code: string;
    redirectUri: string;
    codeVerifier?: string;
    fetchFn?: typeof fetch;
}): Promise<ConnectorState>;
/** "connect gmail" / "gmail kholo" style commands from chat/voice. */
export declare function parseConnectorCommand(text: string): {
    id: ConnectorId;
    action: "connect" | "open" | "disconnect";
} | null;
/** Plain reply for a connector command, honest about OAuth state. */
export declare function connectorCommandReply(cmd: {
    id: ConnectorId;
    action: "connect" | "open" | "disconnect";
}, state: ConnectorsState, env?: Record<string, string | undefined>): {
    reply: string;
    openUrl?: string;
};
/** Record browser-connected state (no tokens, no fake OAuth). */
export declare function markBrowserConnected(state: ConnectorsState, id: string): ConnectorsState;
