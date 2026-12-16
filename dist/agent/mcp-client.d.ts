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
export interface McpTool {
    name: string;
    description?: string;
    inputSchema?: unknown;
}
export declare function discoverMcpTools(cfg: McpServerConfig): Promise<McpTool[]>;
/** Call only user-approved tools; approval is per server+tool. */
export declare function callMcpTool(cfg: McpServerConfig, tool: string, args?: Record<string, unknown>): Promise<unknown>;
/** Redacted view for UI/chat: never secrets. */
export declare function publicMcpServer(cfg: McpServerConfig): {
    hasSecrets: boolean;
    id: string;
    name: string;
    url?: string;
    command?: string;
    args?: string[];
    /** Tool names the user approved for this server. */
    approvedTools?: string[];
    enabled?: boolean;
};
