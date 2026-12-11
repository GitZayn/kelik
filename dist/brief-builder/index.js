/**
 * Kelik Brief Builder (spec 3.11) — public API.
 *
 * The Create Website wizard: a friendly web form with image
 * upload that produces the same brief.json an agent writes over
 * MCP. Lives in Kelik Studio as onboarding steps 2–5 and runs
 * standalone via `kelik brief`. See docs/BRIEF.md.
 */
export { sniffImage, safePhotoName, suggestAlt, photoBudget, formatBytes, PHOTO_BUDGET_BYTES, MAX_PHOTO_BYTES, MAX_PHOTOS, } from "./images.js";
export { formToBrief, briefJsonWithEffects, plainDiagnostics, validateForm, assessContrast, } from "./model.js";
export { BRIEF_SECTIONS, BRIEF_SECTION_IDS, WIZARD_MESSAGES, briefSectionsManifest, computeBriefProgress, } from "./sections.js";
export { runBriefPipeline, injectEffects, } from "./pipeline.js";
export { createBriefServer, startBriefServer } from "./server.js";
export { wizardHtml } from "./wizard.js";
//# sourceMappingURL=index.js.map