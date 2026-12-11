#!/usr/bin/env node
/**
 * kelik-mcp — standalone Kelik MCP server entry point.
 *
 *   npx kelik-mcp            # stdio MCP server (what MCP clients launch)
 *   kelik-mcp --version      # print version and exit
 *
 * Equivalent to `kelik mcp`. Speaks newline-delimited JSON-RPC 2.0
 * (MCP stdio transport). See docs/MCP.md.
 */
import { COMPILER_VERSION } from "../grammar.js";
import { runStdioServer } from "./server.js";
const arg = process.argv[2];
if (arg === "--version" || arg === "-v" || arg === "version") {
    process.stdout.write(`${COMPILER_VERSION}\n`);
}
else if (arg === "--help" || arg === "-h" || arg === "help") {
    process.stdout.write("kelik-mcp — Kelik Model Context Protocol server (stdio)\n\n" +
        "Usage: kelik-mcp [--version] [--help]\n" +
        "With no arguments it serves MCP over stdin/stdout for AI agents.\n" +
        "Tools: kelik_grammar, kelik_compile, kelik_verify, kelik_explain,\n" +
        "kelik_generate, kelik_repair, kelik_qa. Docs: docs/MCP.md\n");
}
else {
    runStdioServer().then(() => {
        process.exitCode = 0;
    }, (err) => {
        process.stderr.write(`kelik-mcp error: ${err instanceof Error ? err.message : String(err)}\n`);
        process.exitCode = 1;
    });
}
//# sourceMappingURL=bin.js.map