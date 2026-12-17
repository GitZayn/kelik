/**
 * Kelik AI Website Generation Engine (spec 3.6) — public API.
 *
 * The engine orchestrates generation around the deterministic
 * compiler:
 *
 *   brief ──validate──▶ generate ──▶ repair ──▶ qa ──▶ deploy
 *
 * An AI agent (or Kelik Studio) writes the brief and drives this
 * loop; the compiler itself never calls an LLM and stays
 * byte-for-byte deterministic. See docs/ENGINE.md.
 */
import { validateBrief as validateBriefCore } from "./brief.js";
import { PACK_IDS } from "./packs.js";
import { readProjectFiles, writeProjectFiles } from "./project-io.js";
import { repairProjectFiles } from "./repair.js";
import { qaProjectFiles } from "./qa.js";
export { PAGE_KINDS, TONES, slugifyName, stableJson, } from "./brief.js";
export { PACKS, PACK_IDS, getPack } from "./packs.js";
export { chunkColumns, generateSite, resolvePalette, } from "./generate.js";
export { buildProject, expandOptionsFromFiles, loadComponentsFromFiles, projectConfig, readProjectFiles, writeProjectFiles, } from "./project-io.js";
export { repairProjectFiles, } from "./repair.js";
export { qaProjectFiles, QA_VIEWPORTS, TAP_TARGET_MIN, OVERFLOW_TOLERANCE, } from "./qa.js";
export { deployPlan, deployProject, } from "./deploy.js";
export { buildToolManifest } from "./manifest.js";
export { DESIGN_PALETTES, DESIGN_PAGE_FOCUS, DESIGN_STYLES, UK_DESIGN_PRIORS, designOptions, parseDesignDirection, ukPriorSectionOrder, } from "./design.js";
/** Validate a brief against the known industry packs. */
export function validateBrief(input) {
    return validateBriefCore(input, PACK_IDS);
}
/**
 * Repair a project on disk: apply compiler machine fixes until the
 * project compiles clean (or only unfixable diagnostics remain).
 * Writes changed files back unless dryRun is set.
 */
export function repairProject(dir, options = {}) {
    const files = readProjectFiles(dir);
    const { files: repaired, report } = repairProjectFiles(files, options);
    if (!options.dryRun && report.changedFiles.length > 0) {
        const changed = {};
        for (const file of report.changedFiles)
            changed[file] = repaired[file];
        writeProjectFiles(dir, changed);
    }
    return report;
}
/** Run QA over a project on disk. */
export async function qaProject(dir, options = {}) {
    return qaProjectFiles(readProjectFiles(dir), options);
}
export { STACKS, normalizeStack, detectStack, exportStack } from "./export.js";
//# sourceMappingURL=index.js.map