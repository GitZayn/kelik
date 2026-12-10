/**
 * Kelik — a programming language for building lightweight websites.
 *
 * Public API:
 *   compile(source)  — full pipeline: source → HTML (or diagnostics)
 *   parse(source)    — lexer + parser → AST
 *   tokenize(source) — lexer only
 *   analyze(ast)     — semantic checks
 *   generate(ast)    — code generation
 */
export { compile, pageTarget, resolveTarget } from "./compiler.js";
export { parse } from "./parser.js";
export { tokenize } from "./lexer.js";
export { analyze } from "./semantic.js";
export { generate } from "./codegen/index.js";
export { print } from "./printer.js";
export { buildGrammarJson, GRAMMAR, SPEC_VERSION, COMPILER_VERSION, TARGETS, DEFAULT_TARGET } from "./grammar.js";
export { buildScene, buildSceneWithEdit, focusOrder } from "./codegen/canvas.js";
export { applySpanEdit, escapeKelikString, kelikLiteral, makeEditSpan, pageEditEnabled, shiftSpansAfterEdit, spanOffsets, unescapeKelikLiteral, EDIT_JS_HELPERS, } from "./edit.js";
export { verifyDocument } from "./verify.js";
export { parseBudget, formatSize, badgeTextFor, contrastRatio, extractProof, BADGE_URL, } from "./proof.js";
export { applyEdits, applyFix } from "./fixes.js";
export { createRegistry, } from "./plugins.js";
export { runBench } from "./bench.js";
export { voiceToKelik, splitTranscript, closestCommand, resolveColour, normalizeUrl, voiceHelpText, VOICE_COLOURS, VOICE_COMMANDS, } from "./voice.js";
export { explain, renderExplainText, } from "./explain.js";
export { AVAILABLE_LANGS, DEFAULT_LANG, isSupportedLang, translate, tr, localizeDiagnostic, localizeDiagnostics, translatedKeys, } from "./i18n/index.js";
export { formatDiagnostics, hasErrors, } from "./diagnostics.js";
export { buildProject, buildToolManifest, chunkColumns, deployPlan, deployProject, generateSite, getPack, PACK_IDS, PACKS, PAGE_KINDS, qaProject, qaProjectFiles, QA_VIEWPORTS, readProjectFiles, repairProject, repairProjectFiles, resolvePalette, slugifyName, stableJson, TONES, validateBrief, writeProjectFiles, } from "./engine/index.js";
import { COMPILER_VERSION as ENGINE_VERSION } from "./grammar.js";
export const VERSION = ENGINE_VERSION;
// Kelik Studio (visual editor) core — pure, browser-safe section editing.
export { SNIPPETS, blankPageSource, deleteSection, deserializeProject, duplicateSection, getSectionStyleProps, insertSnippet, listDataTables, listSections, moveSection, roundTrip, serializeProject, setSectionProp, setSectionText, } from "./builder/studio-core.js";
export { generateAdminSource, generateAdminFromSource } from "./builder/admin.js";
//# sourceMappingURL=index.js.map