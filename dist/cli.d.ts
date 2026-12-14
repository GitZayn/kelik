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
 * `kelik model "<sentence>"` — Kelik Mini (3.20.32), Kelik's own small
 * model trained from scratch. Offline intent understanding in English
 * and Roman Urdu; no network, no API key, no cost.
 */
export declare function commandModel(args: string[]): number;
/**
 * `kelik desktop` — the Kelik desktop app (3.20.30).
 * Launches the Electron app in desktop/ (the Kelik Voice interface
 * in its own window) when Electron is installed. When it is not,
 * says so in plain English and points to the installer and to
 * `kelik voice-app` — it never pretends the app opened.
 */
export declare function commandDesktop(args: string[]): number;
/**
 * `kelik voice` — transcript → Kelik source (spec 2.3, §13.3).
 * `readStdin` is injectable for tests; the CLI passes the real one.
 */
export declare function commandVoice(args: string[], readStdin?: () => string): Promise<number>;
export declare function main(argv: string[]): Promise<number>;
