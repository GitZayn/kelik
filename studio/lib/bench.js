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
/**
 * Compile every entry and collect its measurements, in input order.
 * Entries that fail to compile report bytes 0 and their error count
 * instead of throwing, so one broken entry cannot sink a bench run.
 */
export function runBench(entries, options = {}) {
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
            budgetUsedPct: budget === null ? null : Math.round((result.stats.bytes / budget) * 1000) / 10,
        };
    });
}
//# sourceMappingURL=bench.js.map