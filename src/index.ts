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
  cartTotals, formatMoney, inviteTeamMember, lowStockProducts, ordersForCustomer,
  parseMoneyMinor, renderShopHtml, shopConfigFromNode, shopVisibleTokens, teamCan,
  whatsappOrderUrl, TEAM_PERMISSIONS,
  type CartLine, type CartTotals, type ShopConfig, type ShopDiscount, type ShopOrder,
  type ShopProduct, type TeamAction, type TeamMember, type TeamRole,
} from "./shop.js";
export {
  parseBudget,
  parseRequestBudget,
  pageBudgetBytes,
  pageBudgetRelaxed,
  pageRequestBudget,
  formatSize,
  badgeTextFor,
  contrastRatio,
  extractProof,
  extractFormLabels,
  tapTargetsCanvas,
  tapTargetsHtml,
  a11yChecks,
  a11yChecksClaim,
  expandA11yChecks,
  NAMED_COLOR_NAMES,
  BADGE_URL,
  type ProofRecord,
  type ContrastPair,
  type SceneLike,
} from "./proof.js";
export { type KnownPages } from "./semantic.js";
export { seedRecords, validateRecordValues } from "./data/schema.js";
export { formConfig, proofFormsClaim, destinationsAttr, type FormConfig, type FormDestination, type ProofFormsClaim } from "./forms.js";
export { applyEdits, applyFix } from "./fixes.js";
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
export {
  buildProject,
  buildToolManifest,
  chunkColumns,
  deployPlan,
  deployProject,
  generateSite,
  getPack,
  PACK_IDS,
  PACKS,
  PAGE_KINDS,
  qaProject,
  qaProjectFiles,
  QA_VIEWPORTS,
  readProjectFiles,
  repairProject,
  repairProjectFiles,
  resolvePalette,
  slugifyName,
  stableJson,
  TONES,
  validateBrief,
  writeProjectFiles,
  type Brief,
  type BriefDiagnostic,
  type BriefPhoto,
  type BriefReview,
  type BriefService,
  type BriefValidation,
  type DeployPlan,
  type DeployResult,
  type DeployTarget,
  type EngineTodo,
  type EngineTool,
  type EngineToolManifest,
  type GenerateResult,
  type IndustryPack,
  type PackPage,
  type PageKind,
  type Palette,
  type ProjectBuild,
  type ProjectConfig,
  type ProjectFiles,
  type QaCheck,
  type QaOptions,
  type QaReport,
  type QaScreenshot,
  type QaStatus,
  type RepairOptions,
  type RepairReport,
} from "./engine/index.js";

import { COMPILER_VERSION as ENGINE_VERSION } from "./grammar.js";
export const VERSION = ENGINE_VERSION;

// Kelik Studio (visual editor) core — pure, browser-safe section editing.
export {
  SNIPPETS,
  blankPageSource,
  deleteSection,
  deserializeProject,
  duplicateSection,
  getSectionStyleProps,
  insertSnippet,
  listDataTables,
  listSections,
  moveSection,
  roundTrip,
  serializeProject,
  setSectionProp,
  setSectionText,
  type DataTableInfo,
  type SectionInfo,
  type SectionStyleProps,
  type SectionText,
  type StudioProject,
  type StudioSnippet,
} from "./builder/studio-core.js";
export { generateAdminSource, generateAdminFromSource } from "./builder/admin.js";

// Plugin SDK (spec 3.15) — third-party extensions: declarative
// packages, permission-audited, proof-gated. See docs/PLUGINS.md.
export {
  CATEGORIES,
  DEFAULT_EXTENSIONS_REGISTRY,
  MANIFEST_FILE,
  canonicalJson,
  compareVersions,
  fetchMarketplacePackage,
  findPollutionKey,
  hostAllowed,
  latestEntries,
  loadMarketplaceIndex,
  loadPackage,
  loadPackageFromDir,
  loadPackageFromZip,
  packageHash,
  parseExtensionJson,
  permissionDiff,
  permissionLines,
  readZipPackage,
  safePackagePath,
  scaffoldExtension,
  testExtension,
  testPackage,
  validateManifest,
  validateMarketplaceIndex,
  validateSettingValue,
  writeZip,
  type ExtensionBadge,
  type ExtensionComponentDecl,
  type ExtensionDataDecl,
  type ExtensionDiagnostic,
  type ExtensionFieldDecl,
  type ExtensionManifest,
  type ExtensionPackage,
  type ExtensionPermissions,
  type ExtensionSettingDecl,
  type FormDestinationDecl,
  type GauntletCheck,
  type GauntletReport,
  type LoadedIndex,
  type MarketplaceEntry,
  type MarketplaceIndex,
  type PackageFile,
  type RegistryFetchBytes,
  type ScaffoldResult,
  type SettingType,
} from "./plugins-sdk/index.js";
export {
  applyPluginSettings,
  inspectPlugin,
  inspectPluginFromRegistry,
  inspectPluginZip,
  installPlugin,
  installPluginFromRegistry,
  installPluginZip,
  insertPluginComponent,
  listPlugins,
  loadPluginPackage,
  pluginGallery,
  uninstallPlugin,
  type InstalledPlugin,
  type PluginInspection,
} from "./studio/plugins.js";

// MCP server (spec 3.9) — Model Context Protocol over stdio for agents.
export { handleMessage, handleLine, runStdioServer, SUPPORTED_PROTOCOLS, DEFAULT_PROTOCOL, type JsonRpcRequest, type JsonRpcResponse } from "./mcp/server.js";
export { MCP_TOOLS, callTool, type McpToolDefinition, type McpToolResult } from "./mcp/tools.js";
export { buildLanguageCard, LANGUAGE_RULES } from "./mcp/language-card.js";

// Developer experience (spec 3.10) — formatter, fix diffs, LSP server.
export { formatSource, checkFormatted, canonicalPropOrder, scanBlocks, scanLineText, type FormatOptions, type FormatResult, type FormatCheckResult, type ScannedLine, type ScannedLineText, type LineToken } from "./fmt.js";
export { fixDiff, renderFixDiff, formatDiagnosticsWithDiffs, MAX_DIFF_LINES, MAX_DIFF_LINE_LENGTH, type FixDiff, type FixDiffLine } from "./diff.js";
export { LspServer, FrameParser, encodeFrame, runLspStdioServer, type LspMessage } from "./lsp/server.js";
export { computeDiagnostics, hoverAt, completionsAt, formattingEdits, codeActionsFor, loadProjectContext, toLspDiagnostic, uriToPath, pathToUri, type LspPosition, type LspRange, type LspDiagnostic, type LspHover, type LspCompletionItem, type LspTextEdit, type LspCodeAction, type ProjectContext, type DocumentDiagnostics } from "./lsp/features.js";

// Figma import (spec 3.16) — design file → Kelik project via the Figma REST API.
export {
  FigmaClient,
  FigmaError,
  MISSING_TOKEN_MESSAGE,
  figmaTokenFilePath,
  parseFigmaFileKey,
  readSavedFigmaToken,
  resolveFigmaToken,
  figmaColorToCss,
  figmaImportReport,
  mapFigmaFile,
  importFigma,
  writeFigmaProject,
  type FetchFn,
  type FigmaAsset,
  type FigmaImportOptions,
  type FigmaImportResult,
  type FigmaMapOptions,
  type FigmaMapResult,
  type FigmaPageInfo,
  type FigmaTodo,
} from "./figma/index.js";

// Studio Shop editing + operations (spec 3.18) — pure, browser-safe.
export {
  addProductToSource,
  assertCanChangePayments,
  assertCanEditProducts,
  deleteDiscountFromSource,
  deleteProductFromSource,
  lowStockSummary,
  ordersInbox,
  setOrderStatus,
  shopItemsFromSource,
  skuFromName,
  updateProductInSource,
  upsertDiscountInSource,
  upsertProductInSource,
  type StudioDiscountInput,
  type StudioProductInput,
} from "./studio/shop.js";
export {
  SMTP_ENV_VARS,
  checkPropagation,
  compareKelikVersions,
  domainDnsRecords,
  fetchLatestVersion,
  groupMediaVariants,
  isValidDomain,
  normaliseDomain,
  orderConfirmationMessage,
  sendMailViaBackend,
  smtpEnvBlock,
  teamInviteMessage,
  testEmailMessage,
  updateStatus,
  validateSmtpSettings,
  type DnsRecord,
  type MailMessage,
  type PropagationResult,
  type SmtpSettings,
  type UpdateStatus,
} from "./studio/ops.js";
