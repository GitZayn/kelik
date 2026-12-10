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

import type { Diagnostic, TextEdit } from "../diagnostics.js";
import { applyEdits } from "../fixes.js";
import { buildProject, type ProjectFiles } from "./project-io.js";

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
  remaining: { file: string; diagnostic: Diagnostic }[];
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

function countSeverity(build: ReturnType<typeof buildProject>): { errors: number; warnings: number } {
  let errors = 0;
  let warnings = 0;
  for (const page of build.pages) {
    for (const d of page.result.diagnostics) {
      if (d.severity === "error") errors += 1;
      else warnings += 1;
    }
  }
  return { errors, warnings };
}

/**
 * Repair a project file map. Returns the repaired files plus a
 * full log. With dryRun, `files` in the result is the original map
 * (the log shows what would change).
 */
export function repairProjectFiles(
  input: ProjectFiles,
  options: RepairOptions = {},
): { files: ProjectFiles; report: RepairReport } {
  const maxIterations = Math.max(1, Math.min(32, options.maxIterations ?? 8));
  const files: ProjectFiles = { ...input };
  const iterations: RepairIteration[] = [];
  const changed = new Set<string>();
  let fixesApplied = 0;

  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    const build = buildProject(files);
    const before = countSeverity(build);

    // Group fix edits by target file. A diagnostic's span.file
    // names partials/layouts/styles; absent means the page file.
    const editsByFile = new Map<string, TextEdit[]>();
    const applied: AppliedFix[] = [];
    const seen = new Set<string>();
    for (const page of build.pages) {
      for (const diagnostic of page.result.diagnostics) {
        if (!diagnostic.fix) continue;
        const file = diagnostic.span.file ?? page.file;
        if (files[file] === undefined) continue;
        const key = `${file}|${diagnostic.code}|${diagnostic.span.line}:${diagnostic.span.column}|${diagnostic.fix.description}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const edits = editsByFile.get(file) ?? [];
        edits.push(...diagnostic.fix.edits);
        editsByFile.set(file, edits);
        applied.push({ file, code: diagnostic.code, description: diagnostic.fix.description });
      }
    }

    if (applied.length === 0) {
      iterations.push({
        iteration,
        errorsBefore: before.errors,
        warningsBefore: before.warnings,
        applied: [],
        errorsAfter: before.errors,
      });
      break;
    }

    let anyChange = false;
    for (const [file, edits] of editsByFile) {
      const original = files[file] as string;
      const repaired = applyEdits(original, edits);
      if (repaired !== original) {
        files[file] = repaired;
        changed.add(file);
        anyChange = true;
      }
    }
    fixesApplied += applied.length;

    const after = countSeverity(buildProject(files));
    iterations.push({
      iteration,
      errorsBefore: before.errors,
      warningsBefore: before.warnings,
      applied,
      errorsAfter: after.errors,
    });

    if (!anyChange || after.errors === 0) break;
  }

  const finalBuild = buildProject(files);
  const remaining: { file: string; diagnostic: Diagnostic }[] = [];
  for (const page of finalBuild.pages) {
    for (const diagnostic of page.result.diagnostics) {
      remaining.push({ file: diagnostic.span.file ?? page.file, diagnostic });
    }
  }
  remaining.sort((a, b) =>
    a.diagnostic.severity === b.diagnostic.severity ? 0 : a.diagnostic.severity === "error" ? -1 : 1,
  );

  const report: RepairReport = {
    ok: finalBuild.ok,
    iterations,
    remaining,
    changedFiles: [...changed].sort(),
    fixesApplied,
  };
  return { files: options.dryRun ? input : files, report };
}
