/**
 * Kelik benchmarks: compile a set of sources and report the page
 * weight each one produces. This is the "measure" step of the
 * agent self-improvement loop (docs/AGENT-LOOP.md): after a change,
 * re-run the bench and compare bytes/gzipBytes/requests against the
 * baseline before calling the change an improvement.
 *
 * Determinism: bytes, gzipBytes, requests, errors and warnings are
 * pure functions of the input (the compiler embeds no timestamps or
 * randomness), so two runs over the same entries produce identical
 * values for those fields. compileMs is a wall-clock measurement
 * and is excluded from determinism assertions.
 */

import { compile } from "./compiler.js";
import type { KelikPlugin } from "./plugins.js";

export interface BenchEntry {
  /** Label for the result row, e.g. "zee-developers". */
  name: string;
  /** Kelik source to compile. */
  source: string;
}

export interface BenchResult {
  name: string;
  /** UTF-8 byte size of the output document (0 when compilation failed). */
  bytes: number;
  /** gzip-compressed byte size — what most visitors actually download. */
  gzipBytes: number;
  /** External requests the page makes: 1 document + referenced images. */
  requests: number;
  /** Wall-clock compile time in milliseconds (measurement, not deterministic). */
  compileMs: number;
  /** Number of error diagnostics. */
  errors: number;
  /** Number of warning diagnostics. */
  warnings: number;
  /** The target that was benchmarked. */
  target: string;
}

export interface BenchOptions {
  target?: "canvas" | "html";
  plugins?: KelikPlugin[];
}

/**
 * Compile every entry and collect its measurements, in input order.
 * Entries that fail to compile report bytes 0 and their error count
 * instead of throwing, so one broken entry cannot sink a bench run.
 */
export function runBench(entries: BenchEntry[], options: BenchOptions = {}): BenchResult[] {
  const target = options.target ?? "canvas";
  return entries.map((entry) => {
    const started = performance.now();
    const result = compile(entry.source, { target, plugins: options.plugins });
    const compileMs = performance.now() - started;
    return {
      name: entry.name,
      bytes: result.stats.bytes,
      gzipBytes: result.stats.gzipBytes,
      requests: result.stats.requests,
      compileMs,
      errors: result.diagnostics.filter((d) => d.severity === "error").length,
      warnings: result.diagnostics.filter((d) => d.severity === "warning").length,
      target: result.target,
    };
  });
}
