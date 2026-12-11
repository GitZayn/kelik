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
  /** Effective budget in bytes (page BUDGET or project default), if any. */
  budget: number | null;
  /** Whether the output is within budget (null when no budget applies). */
  budgetOk: boolean | null;
  /** Bytes over the budget (0 when within; null when no budget applies). */
  budgetOverBy: number | null;
  /** Budget usage as a percentage, one decimal (null when no budget). */
  budgetUsedPct: number | null;
}

export interface BenchOptions {
  target?: "canvas" | "html";
  plugins?: KelikPlugin[];
  /** Project default budget in bytes; a page BUDGET overrides it. */
  defaultBudget?: number | null;
  /** Project default request budget; a page REQUESTS overrides it (spec 3.10). */
  defaultRequestBudget?: number | null;
}

/**
 * Compile every entry and collect its measurements, in input order.
 * Entries that fail to compile report bytes 0 and their error count
 * instead of throwing, so one broken entry cannot sink a bench run.
 */
export function runBench(entries: BenchEntry[], options: BenchOptions = {}): BenchResult[] {
  // No explicit target: each entry resolves its own (HEAD TARGET, then
  // the spec-2.0 "html" default) inside compile().
  const target = options.target;
  return entries.map((entry) => {
    const started = performance.now();
    const result = compile(entry.source, {
      target,
      plugins: options.plugins,
      defaultBudget: options.defaultBudget,
      defaultRequestBudget: options.defaultRequestBudget,
    });
    const compileMs = performance.now() - started;
    const budget = result.stats.budgetLimit;
    return {
      name: entry.name,
      bytes: result.stats.bytes,
      gzipBytes: result.stats.gzipBytes,
      requests: result.stats.requests,
      compileMs,
      errors: result.diagnostics.filter((d) => d.severity === "error").length,
      warnings: result.diagnostics.filter((d) => d.severity === "warning").length,
      target: result.target,
      budget,
      budgetOk: result.stats.budgetOk,
      budgetOverBy: budget === null ? null : Math.max(0, result.stats.bytes - budget),
      budgetUsedPct:
        budget === null ? null : Math.round((result.stats.bytes / budget) * 1000) / 10,
    };
  });
}
