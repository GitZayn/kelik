#!/usr/bin/env node
/**
 * kelik-lsp — standalone Kelik language server entry point.
 *
 *   npx kelik-lsp            # stdio LSP server (what editors launch)
 *   kelik-lsp --version      # print version and exit
 *
 * Equivalent to `kelik lsp`. Speaks the Language Server Protocol
 * (JSON-RPC 2.0 with Content-Length framing) over stdin/stdout:
 * diagnostics, hover, completion, formatting and quick fixes.
 * See docs/LSP.md.
 */
import { COMPILER_VERSION } from "../grammar.js";
import { runLspStdioServer } from "./server.js";
const arg = process.argv[2];
if (arg === "--version" || arg === "-v" || arg === "version") {
    process.stdout.write(`${COMPILER_VERSION}\n`);
}
else if (arg === "--help" || arg === "-h" || arg === "help") {
    process.stdout.write("kelik-lsp — Kelik Language Server Protocol server (stdio)\n\n" +
        "Usage: kelik-lsp [--version] [--help]\n" +
        "With no arguments it serves LSP over stdin/stdout for editors.\n" +
        "Features: diagnostics, hover, completion, formatting, quick fixes.\n" +
        "Docs: docs/LSP.md\n");
}
else {
    runLspStdioServer().then((code) => {
        process.exitCode = code;
    }, (err) => {
        process.stderr.write(`kelik-lsp error: ${err instanceof Error ? err.message : String(err)}\n`);
        process.exitCode = 1;
    });
}
//# sourceMappingURL=bin.js.map