/**
 * Engine repair loop (spec 3.6): compile → collect structured
 * diagnostics → apply machine fixes → recompile, bounded.
 *
 * This is the loop an AI agent drives: the compiler's diagnostics
 * carry `fix` edits (did-you-mean corrections, missing-property
 * insertions, unclosed-block closers, …); repair applies them
 * deterministically and recompiles until the project is clean or
 * no fixable diagnostics remain. Diagnostics without fixes are
 * reported, never guessed at.
 */
import type { Diagnostic } from "../diagnostics.js";
import { type ProjectFiles } from "./project-io.js";
export interface AppliedFix {
    file: string;
    code: string;
    description: string;
}
export interface RepairIteration {
    iteration: number;
    errorsBefore: number;
    warningsBefore: number;
    applied: AppliedFix[];
    errorsAfter: number;
}
export interface RepairReport {
    ok: boolean;
    iterations: RepairIteration[];
    /** Diagnostics remaining after the loop (errors first). */
    remaining: {
        file: string;
        diagnostic: Diagnostic;
    }[];
    /** Files whose content changed. */
    changedFiles: string[];
    /** Total fixes applied across all iterations. */
    fixesApplied: number;
}
export interface RepairOptions {
    /** Maximum compile→fix rounds (default 8). */
    maxIterations?: number;
    /** When true, compute the report without returning changed files applied. */
    dryRun?: boolean;
}
/**
 * Repair a project file map. Returns the repaired files plus a
 * full log. With dryRun, `files` in the result is the original map
 * (the log shows what would change).
 */
export declare function repairProjectFiles(input: ProjectFiles, options?: RepairOptions): {
    files: ProjectFiles;
    report: RepairReport;
};
