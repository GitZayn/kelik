/**
 * Kelik MCP server (spec 3.9): Model Context Protocol over stdio.
 *
 * Hand-rolled JSON-RPC 2.0 — zero runtime dependencies, so the npm
 * package stays light and the server starts instantly. Implements:
 *   - initialize (protocol version negotiation)
 *   - notifications/initialized
 *   - ping
 *   - tools/list, tools/call
 *   - resources/list, resources/read (kelik://grammar, kelik://card)
 *
 * Transport: newline-delimited JSON on stdin/stdout (the MCP stdio
 * transport). Nothing but protocol frames is ever written to stdout;
 * diagnostics go to stderr. The server is fully local: it makes no
 * network calls and touches no files — tools operate on the inputs
 * they are given.
 */
import { COMPILER_VERSION, SPEC_VERSION } from "../grammar.js";
/** MCP protocol revisions this server speaks, newest first. */
export declare const SUPPORTED_PROTOCOLS: readonly ["2025-06-18", "2025-03-26", "2024-11-05"];
export declare const DEFAULT_PROTOCOL = "2025-03-26";
export interface JsonRpcRequest {
    jsonrpc: "2.0";
    id?: string | number | null;
    method: string;
    params?: Record<string, unknown>;
}
export interface JsonRpcResponse {
    jsonrpc: "2.0";
    id: string | number | null;
    result?: unknown;
    error?: {
        code: number;
        message: string;
        data?: unknown;
    };
}
/**
 * Handle one JSON-RPC message. Returns the response to write, or
 * null for notifications (which never get a response). Pure apart
 * from tool execution, so tests can drive it directly.
 */
export declare function handleMessage(msg: unknown): Promise<JsonRpcResponse | null>;
/** Parse one stdio line into a response (handles malformed JSON). */
export declare function handleLine(line: string): Promise<JsonRpcResponse | null>;
/**
 * Run the stdio transport until stdin closes. Returns a promise that
 * resolves when the client disconnects. Used by `kelik mcp` and the
 * `kelik-mcp` bin.
 */
export declare function runStdioServer(input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream): Promise<void>;
export { COMPILER_VERSION as MCP_SERVER_VERSION, SPEC_VERSION as MCP_SPEC_VERSION };
