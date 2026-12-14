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
import { type ProjectFiles } from "../engine/index.js";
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
/**
 * A project file map is untrusted input: an agent may be handed a
 * kelik.json it did not write. The in-memory build never reads
 * plugin paths from disk (buildProject ignores "plugins"), but
 * this preflight makes the trust boundary explicit and fails
 * closed instead of silently ignoring config:
 *  - file-map keys and kelik.json path fields must stay inside
 *    the project (no absolute paths, no `..` escapes);
 *  - "plugins" is refused outright — MCP never loads or executes
 *    plugin code named by kelik.json (the CLI in a trusted
 *    project is the plugin route);
 *  - secret-shaped values anywhere in kelik.json (sb_secret_,
 *    service-role JWT, sk_live…, GitHub tokens) are refused by
 *    key path, never echoed — they must not be compiled into a
 *    page or sent to a configured data endpoint;
 *  - live/supabase/sql endpoint URLs must be https (http only
 *    for localhost) with no embedded credentials.
 * Returns a problem description, or null when the map is clean.
 */
export declare function projectTrustProblem(files: ProjectFiles): string | null;
export declare const MCP_TOOLS: McpToolDefinition[];
/**
 * Every tool call is time-bounded (default 25s, override with
 * KELIK_MCP_TOOL_TIMEOUT_MS). A hosted kelik_generate once hung
 * 12+ minutes with no answer; now the caller gets an honest
 * timeout error it can act on instead of silence.
 */
export declare function callTool(name: string, args: Record<string, unknown>, timeoutMs?: number): Promise<McpToolResult>;
