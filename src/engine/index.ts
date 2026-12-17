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

import { validateBrief as validateBriefCore, type BriefValidation } from "./brief.js";
import { PACK_IDS } from "./packs.js";
import { readProjectFiles, writeProjectFiles } from "./project-io.js";
import { repairProjectFiles, type RepairOptions, type RepairReport } from "./repair.js";
import { qaProjectFiles, type QaOptions, type QaReport } from "./qa.js";

export {
  PAGE_KINDS,
  TONES,
  slugifyName,
  stableJson,
  type Brief,
  type BriefDiagnostic,
  type BriefPhoto,
  type BriefReview,
  type BriefService,
  type BriefValidation,
  type PageKind,
} from "./brief.js";
export { PACKS, PACK_IDS, getPack, type IndustryPack, type PackPage } from "./packs.js";
export {
  chunkColumns,
  generateSite,
  resolvePalette,
  type EngineTodo,
  type GenerateResult,
  type Palette,
} from "./generate.js";
export {
  buildProject,
  expandOptionsFromFiles,
  loadComponentsFromFiles,
  projectConfig,
  readProjectFiles,
  writeProjectFiles,
  type PageBuild,
  type ProjectBuild,
  type ProjectConfig,
  type ProjectFiles,
} from "./project-io.js";
export {
  repairProjectFiles,
  type AppliedFix,
  type RepairIteration,
  type RepairOptions,
  type RepairReport,
} from "./repair.js";
export {
  qaProjectFiles,
  QA_VIEWPORTS,
  TAP_TARGET_MIN,
  OVERFLOW_TOLERANCE,
  type QaCheck,
  type QaOptions,
  type QaReport,
  type QaScreenshot,
  type QaStatus,
} from "./qa.js";
export {
  deployPlan,
  deployProject,
  type DeployPlan,
  type DeployResult,
  type DeployTarget,
} from "./deploy.js";
export { buildToolManifest, type EngineTool, type EngineToolManifest } from "./manifest.js";
export {
  DESIGN_PALETTES,
  DESIGN_PAGE_FOCUS,
  DESIGN_STYLES,
  UK_DESIGN_PRIORS,
  designOptions,
  parseDesignDirection,
  ukPriorSectionOrder,
  type DesignDirection,
  type DesignStyleDirection,
} from "./design.js";

/** Validate a brief against the known industry packs. */
export function validateBrief(input: unknown): BriefValidation {
  return validateBriefCore(input, PACK_IDS);
}

/**
 * Repair a project on disk: apply compiler machine fixes until the
 * project compiles clean (or only unfixable diagnostics remain).
 * Writes changed files back unless dryRun is set.
 */
export function repairProject(dir: string, options: RepairOptions = {}): RepairReport {
  const files = readProjectFiles(dir);
  const { files: repaired, report } = repairProjectFiles(files, options);
  if (!options.dryRun && report.changedFiles.length > 0) {
    const changed: Record<string, string> = {};
    for (const file of report.changedFiles) changed[file] = repaired[file] as string;
    writeProjectFiles(dir, changed);
  }
  return report;
}

/** Run QA over a project on disk. */
export async function qaProject(dir: string, options: QaOptions = {}): Promise<QaReport> {
  return qaProjectFiles(readProjectFiles(dir), options);
}

export { STACKS, normalizeStack, detectStack, exportStack, type Stack, type StackExport, type ExportPage } from "./export.js";
