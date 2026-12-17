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
import { type BriefValidation } from "./brief.js";
import { type RepairOptions, type RepairReport } from "./repair.js";
import { type QaOptions, type QaReport } from "./qa.js";
export { PAGE_KINDS, TONES, slugifyName, stableJson, type Brief, type BriefDiagnostic, type BriefPhoto, type BriefReview, type BriefService, type BriefValidation, type PageKind, } from "./brief.js";
export { PACKS, PACK_IDS, getPack, type IndustryPack, type PackPage } from "./packs.js";
export { chunkColumns, generateSite, resolvePalette, type EngineTodo, type GenerateResult, type Palette, } from "./generate.js";
export { buildProject, expandOptionsFromFiles, loadComponentsFromFiles, projectConfig, readProjectFiles, writeProjectFiles, type PageBuild, type ProjectBuild, type ProjectConfig, type ProjectFiles, } from "./project-io.js";
export { repairProjectFiles, type AppliedFix, type RepairIteration, type RepairOptions, type RepairReport, } from "./repair.js";
export { qaProjectFiles, QA_VIEWPORTS, TAP_TARGET_MIN, OVERFLOW_TOLERANCE, type QaCheck, type QaOptions, type QaReport, type QaScreenshot, type QaStatus, } from "./qa.js";
export { deployPlan, deployProject, type DeployPlan, type DeployResult, type DeployTarget, } from "./deploy.js";
export { buildToolManifest, type EngineTool, type EngineToolManifest } from "./manifest.js";
export { DESIGN_PALETTES, DESIGN_PAGE_FOCUS, DESIGN_STYLES, UK_DESIGN_PRIORS, designOptions, parseDesignDirection, ukPriorSectionOrder, type DesignDirection, type DesignStyleDirection, } from "./design.js";
/** Validate a brief against the known industry packs. */
export declare function validateBrief(input: unknown): BriefValidation;
/**
 * Repair a project on disk: apply compiler machine fixes until the
 * project compiles clean (or only unfixable diagnostics remain).
 * Writes changed files back unless dryRun is set.
 */
export declare function repairProject(dir: string, options?: RepairOptions): RepairReport;
/** Run QA over a project on disk. */
export declare function qaProject(dir: string, options?: QaOptions): Promise<QaReport>;
export { STACKS, normalizeStack, detectStack, exportStack, type Stack, type StackExport, type ExportPage } from "./export.js";
