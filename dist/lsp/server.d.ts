/**
 * Kelik LSP server (spec 3.10): Language Server Protocol over stdio.
 *
 * Hand-rolled JSON-RPC 2.0 with Content-Length framing — zero
 * runtime dependencies, mirroring the MCP server's approach
 * (src/mcp/server.ts). Implements:
 *
 *   - initialize / initialized / shutdown / exit
 *   - textDocument/didOpen / didChange / didClose / didSave
 *     (full-document sync) → textDocument/publishDiagnostics
 *   - textDocument/hover (grammar-table documentation)
 *   - textDocument/completion (block-aware commands, properties,
 *     enum values)
 *   - textDocument/formatting (the `kelik fmt` formatter)
 *   - textDocument/codeAction (quick fixes from diagnostic fixes)
 *   - workspace/didChangeWatchedFiles (project-context refresh)
 *
 * Diagnostics are the compiler's own, compiled with the document's
 * kelik.json project context so the editor matches `kelik check`.
 * Nothing but protocol frames is written to stdout; the server is
 * fully local (project files are read from disk, never the network)
 * and EPIPE-safe: a client that disconnects mid-write ends the
 * server cleanly instead of crashing it.
 */
export interface LspMessage {
    jsonrpc: "2.0";
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
    result?: unknown;
    error?: {
        code: number;
        message: string;
        data?: unknown;
    };
}
/**
 * The LSP server state machine. `handleMessage` returns the
 * messages to write back (responses and notifications), plus an
 * exit code when the client sends `exit`. Tests drive this class
 * directly; runLspStdioServer wraps it in the stdio transport.
 */
export declare class LspServer {
    private documents;
    private contexts;
    private initialized;
    private shutdownRequested;
    private contextFor;
    private publishDiagnostics;
    private republishAll;
    handleMessage(msg: unknown): Promise<{
        messages: LspMessage[];
        exitCode?: number;
    }>;
}
/**
 * Incremental parser for LSP base-protocol frames:
 * `Content-Length: N\r\n\r\n<N bytes of JSON>`. Tolerates headers
 * split across chunks and bodies containing header-like text.
 */
export declare class FrameParser {
    private buffer;
    /** Feed a chunk; returns the complete JSON payloads it contained. */
    push(chunk: Buffer): string[];
    private findHeaderEnd;
    private separatorLength;
}
/** Serialize one message as a Content-Length framed payload. */
export declare function encodeFrame(message: LspMessage): string;
/**
 * Run the stdio transport until the client sends `exit` or closes
 * stdin. Resolves with the process exit code (0 after a clean
 * shutdown, 1 when exit arrives without shutdown). Used by
 * `kelik lsp` and the `kelik-lsp` bin.
 */
export declare function runLspStdioServer(input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream): Promise<number>;
