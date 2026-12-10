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

export { compile, pageTarget, resolveTarget, type CompileResult, type CompileOptions, type CompileStats, type Target } from "./compiler.js";
export { parse, type ParseResult } from "./parser.js";
export { tokenize, type LexResult } from "./lexer.js";
export { analyze } from "./semantic.js";
export { generate, type CodegenResult } from "./codegen/index.js";
export { print } from "./printer.js";
export { buildGrammarJson, GRAMMAR, SPEC_VERSION, COMPILER_VERSION, TARGETS, DEFAULT_TARGET, type GrammarJson } from "./grammar.js";
export { buildScene, buildSceneWithEdit, focusOrder, type FocusEntry, type SceneNode } from "./codegen/canvas.js";
export {
  applySpanEdit,
  escapeKelikString,
  kelikLiteral,
  makeEditSpan,
  pageEditEnabled,
  shiftSpansAfterEdit,
  spanOffsets,
  unescapeKelikLiteral,
  EDIT_JS_HELPERS,
  type EditSpan,
  type SpanEditResult,
} from "./edit.js";
export { verifyDocument, type VerifyClaim, type VerifyReport } from "./verify.js";
export {
  parseBudget,
  formatSize,
  badgeTextFor,
  contrastRatio,
  extractProof,
  BADGE_URL,
  type ProofRecord,
  type ContrastPair,
} from "./proof.js";
export { applyEdits } from "./fixes.js";
export {
  createRegistry,
  type KelikPlugin,
  type PluginCommand,
  type PluginRegistry,
  type CanvasOp,
} from "./plugins.js";
export { runBench, type BenchResult } from "./bench.js";
export {
  voiceToKelik,
  splitTranscript,
  closestCommand,
  resolveColour,
  normalizeUrl,
  voiceHelpText,
  VOICE_COLOURS,
  VOICE_COMMANDS,
  type VoiceResult,
  type VoiceOptions,
  type VoiceSkipped,
} from "./voice.js";
export {
  explain,
  renderExplainText,
  type ExplainReport,
  type ExplainOptions,
  type ExplainCheck,
  type ExplainSuggestion,
  type ExplainDiagnostic,
} from "./explain.js";
export {
  AVAILABLE_LANGS,
  DEFAULT_LANG,
  isSupportedLang,
  translate,
  tr,
  localizeDiagnostic,
  localizeDiagnostics,
  translatedKeys,
  type Translated,
} from "./i18n/index.js";
export {
  formatDiagnostics,
  hasErrors,
  type Diagnostic,
  type DiagnosticSeverity,
  type SourceSpan,
  type TextEdit,
  type FixSuggestion,
} from "./diagnostics.js";
export type {
  ProgramNode,
  PageNode,
  HeadNode,
  StyleNode,
  StyleRuleNode,
  LeafNode,
  ContainerNode,
  PropBlockNode,
  FormNode,
  BodyNode,
  Prop,
} from "./ast.js";
export type { Token, TokenKind } from "./tokens.js";

export const VERSION = "2.3.0";
