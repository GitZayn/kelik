/**
 * Kelik compiler facade — the programmatic API agents and tools call.
 *
 * Pipeline: Source → Lexer → Parser → AST → Semantic Analysis → Code Generation.
 * compile() runs the whole pipeline and never throws: every problem is
 * reported as a Diagnostic, and output is null when any error occurred.
 *
 * Targets:
 *  - "canvas" (default, Zain's direction 2026-12-10): a hybrid document — a
 *    minimal HTML shell whose visual layer is a <canvas> drawn entirely by
 *    generated JavaScript (no HTML/CSS content elements for layout/styling),
 *    plus a visually-hidden semantic mirror layer (title/meta/JSON-LD and
 *    text identical to the canvas content) so the page is indexable and
 *    accessible, with a <noscript> fallback.
 *  - "html": the HTML/CSS target (lightweight, SEO-friendly).
 *
 * Compilation is deterministic: same input + same options → byte-identical
 * output. No timestamps or randomness are embedded.
 */

import { gzipSync } from "node:zlib";
import { hasErrors, type Diagnostic } from "./diagnostics.js";
import { parse } from "./parser.js";
import { analyze } from "./semantic.js";
import { generate, type Target } from "./codegen/index.js";
import { createRegistry, type KelikPlugin } from "./plugins.js";
import type { ProgramNode } from "./ast.js";

export type { Target };

export interface CompileOptions {
  target?: Target;
  /** Plugins registering additional `plugin:NAME` commands. */
  plugins?: KelikPlugin[];
}

export interface CompileStats {
  /** UTF-8 byte size of the output document. */
  bytes: number;
  /** gzip-compressed byte size of the output document. */
  gzipBytes: number;
  /** External requests the page makes: 1 document + referenced images. */
  requests: number;
}

export interface CompileResult {
  /** Generated document (canvas hybrid or HTML page), or null on failure. */
  output: string | null;
  /** Alias of `output` (kept for convenience). */
  html: string | null;
  /** All diagnostics from every phase (lexer diagnostics flow through parse). */
  diagnostics: Diagnostic[];
  /** The parsed AST (null only when no PAGE was found). */
  ast: ProgramNode | null;
  /** The target that produced (or would have produced) the output. */
  target: Target;
  stats: CompileStats;
  /** UTF-8 byte size of the output (0 when output is null). */
  bytes: number;
}

function countRequests(output: string): number {
  // 1 document + each unique referenced image (the canvas mirror and the
  // scene data reference the same image; count it once).
  const urls = new Set<string>();
  for (const m of output.matchAll(/<img[^>]+src="([^"]+)"/gi)) urls.add(m[1] as string);
  for (const m of output.matchAll(/"src"\s*:\s*"([^"]+)"/g)) urls.add(m[1] as string);
  return 1 + urls.size;
}

export function compile(source: string, options: CompileOptions = {}): CompileResult {
  const target: Target = options.target ?? "canvas";
  const registry = createRegistry(options.plugins ?? []);
  const { ast, diagnostics } = parse(source, registry);
  const all: Diagnostic[] = [...diagnostics];

  if (ast && ast.page) {
    all.push(...analyze(ast, registry));
  }

  if (!ast || !ast.page || hasErrors(all)) {
    return {
      output: null,
      html: null,
      diagnostics: all,
      ast,
      target,
      stats: { bytes: 0, gzipBytes: 0, requests: 0 },
      bytes: 0,
    };
  }

  const { html, bytes } = generate(ast, target, registry);
  const stats: CompileStats = {
    bytes,
    gzipBytes: gzipSync(html).length,
    requests: countRequests(html),
  };
  return { output: html, html, diagnostics: all, ast, target, stats, bytes };
}
