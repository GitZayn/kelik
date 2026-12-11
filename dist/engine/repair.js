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
import { applyEdits } from "../fixes.js";
import { buildProject } from "./project-io.js";
function countSeverity(build) {
    let errors = 0;
    let warnings = 0;
    for (const page of build.pages) {
        for (const d of page.result.diagnostics) {
            if (d.severity === "error")
                errors += 1;
            else
                warnings += 1;
        }
    }
    return { errors, warnings };
}
/**
 * Repair a project file map. Returns the repaired files plus a
 * full log. With dryRun, `files` in the result is the original map
 * (the log shows what would change).
 */
export function repairProjectFiles(input, options = {}) {
    const maxIterations = Math.max(1, Math.min(32, options.maxIterations ?? 8));
    const files = { ...input };
    const iterations = [];
    const changed = new Set();
    let fixesApplied = 0;
    for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
        const build = buildProject(files);
        const before = countSeverity(build);
        // Group fix edits by target file. A diagnostic's span.file
        // names partials/layouts/styles; absent means the page file.
        const editsByFile = new Map();
        const applied = [];
        const seen = new Set();
        for (const page of build.pages) {
            for (const diagnostic of page.result.diagnostics) {
                if (!diagnostic.fix)
                    continue;
                const file = diagnostic.span.file ?? page.file;
                if (files[file] === undefined)
                    continue;
                const key = `${file}|${diagnostic.code}|${diagnostic.span.line}:${diagnostic.span.column}|${diagnostic.fix.description}`;
                if (seen.has(key))
                    continue;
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
            const original = files[file];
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
        if (!anyChange || after.errors === 0)
            break;
    }
    const finalBuild = buildProject(files);
    const remaining = [];
    for (const page of finalBuild.pages) {
        for (const diagnostic of page.result.diagnostics) {
            remaining.push({ file: diagnostic.span.file ?? page.file, diagnostic });
        }
    }
    remaining.sort((a, b) => a.diagnostic.severity === b.diagnostic.severity ? 0 : a.diagnostic.severity === "error" ? -1 : 1);
    const report = {
        ok: finalBuild.ok,
        iterations,
        remaining,
        changedFiles: [...changed].sort(),
        fixesApplied,
    };
    return { files: options.dryRun ? input : files, report };
}
//# sourceMappingURL=repair.js.map