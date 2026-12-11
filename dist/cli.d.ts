#!/usr/bin/env node
/**
 * Kelik command-line interface.
 *
 *   kelik compile <input.kelik> [-o output.html] [--target canvas|html] [--json]
 *   kelik check <input.kelik> [--json]
 *   kelik build [dir]
 *   kelik ast <input.kelik>
 *   kelik grammar
 *   kelik migrate <input.kelik>
 *   kelik bench [files...] [--json]
 *   kelik fmt <files...> [--check] [--json]
 *   kelik lsp
 *   kelik add <name> | kelik registry list|search | kelik new <template>
 *   kelik --version | --help
 *
 * Exit codes: 0 success (warnings allowed), 1 compile/read errors,
 * 2 usage errors (unknown command or flag).
 *
 * Machine-readable modes (--json, ast, grammar) exist so AI agents
 * and tools can drive the compiler without parsing human output.
 * Compilation is deterministic: same input -> byte-identical output.
 */
/**
 * `kelik voice` — transcript → Kelik source (spec 2.3, §13.3).
 * `readStdin` is injectable for tests; the CLI passes the real one.
 */
export declare function commandVoice(args: string[], readStdin?: () => string): Promise<number>;
export declare function main(argv: string[]): Promise<number>;
