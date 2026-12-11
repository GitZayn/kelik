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
export {};
