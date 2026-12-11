/**
 * Kelik MCP tools (spec 3.9): the tool surface an MCP-capable agent
 * calls. Every handler is deterministic, returns structured data,
 * and never throws across the protocol boundary — failures come back
 * as { ok: false, error } tool results (or MCP isError results for
 * invalid arguments).
 *
 * Security posture: handlers operate only on the inputs they are
 * given (source strings / in-memory file maps). No handler reads or
 * writes the filesystem, and none makes network calls. QA browser
 * checks run only when the caller explicitly passes browser: true.
 */
export interface McpToolDefinition {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
}
export interface McpToolResult {
    /** Structured payload (also serialized into the MCP text content). */
    data: Record<string, unknown>;
    /** True when the call itself was invalid (bad arguments). */
    isError?: boolean;
}
export declare const MCP_TOOLS: McpToolDefinition[];
export declare function callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult>;
