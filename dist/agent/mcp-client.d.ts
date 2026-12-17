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
export interface McpTool {
    name: string;
    description?: string;
    inputSchema?: unknown;
}
export interface McpClientOptions {
    /** Open the sign-in page in the user's own browser. */
    openUrl?: (url: string) => void | Promise<void>;
    /** Persist fresh tokens into the local store. */
    onOAuthTokens?: (tokens: McpOAuthTokens) => void | Promise<void>;
    oauthTimeoutMs?: number;
    fetchImpl?: typeof fetch;
}
export declare class McpAuthError extends Error {
    resourceMetadata?: string;
    scope?: string;
    constructor(message: string, resourceMetadata?: string, scope?: string);
}
export declare function discoverMcpTools(cfg: McpServerConfig, opts?: McpClientOptions): Promise<McpTool[]>;
/** Call only user-approved tools; approval is per server+tool. */
export declare function callMcpTool(cfg: McpServerConfig, tool: string, args?: Record<string, unknown>, opts?: McpClientOptions): Promise<unknown>;
/** Redacted view for UI/chat: never secrets or tokens. */
export declare function publicMcpServer(cfg: McpServerConfig): {
    hasSecrets: boolean;
    signedIn: boolean;
    id: string;
    name: string;
    url?: string;
    command?: string;
    args?: string[];
    /** Tool names the user approved for this server. */
    approvedTools?: string[];
    enabled?: boolean;
};
export interface CanvaDesignResult {
    ok: boolean;
    reply: string;
    editUrl?: string;
    viewUrl?: string;
    /** Signed Canva preview (short-lived): host shows it in chat now. */
    thumbnailUrl?: string;
    designId?: string;
    tool?: string;
    verifiedText: boolean;
    verifiedMascot: boolean;
}
export declare function isCanvaDesignRequest(text: string): boolean;
export declare function findCanvaServer(servers: McpServerConfig[]): McpServerConfig | null;
export declare function canvaDesignAnswer(servers: McpServerConfig[], request: string, opts?: McpClientOptions & {
    sleep?: (ms: number) => Promise<void>;
}): Promise<CanvaDesignResult>;
export declare function findApprovedExaSearch(servers: McpServerConfig[]): {
    cfg: McpServerConfig;
    tool: string;
} | null;
/** Parse an MCP tools/call result into title/url/snippet rows. */
export declare function parseMcpSearchResult(result: any): {
    title: string;
    url: string;
    snippet: string;
}[];
/**
 * Search via approved Exa MCP. Returns null when no approved
 * Exa tool is configured (caller keeps its normal route);
 * throws a clear error when Exa is configured but fails, so
 * the caller does not silently fall back to Google.
 */
export declare function exaSearchAnswer(servers: McpServerConfig[], query: string, opts?: McpClientOptions): Promise<{
    answer: string;
    sourceName: string;
    sourceUrl: string;
} | null>;
