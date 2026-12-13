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
export { verifyDocument, deriveCustom } from "./verify.js";
// Speed budget (3.20): total page weight + request measurement.
export { extractSubresourceUrls, isExternalUrl, largestWeightContributors, measurePageWeight, normaliseLocalPath, } from "./budget.js";
// Shareable proof report page (3.20).
export { buildProofReport, } from "./proof-report.js";
// Kelik language layer: shop constructs + guarantees (spec 3.17/3.19).
// Visual shop management is the CMS/Studio layer exported below.
export { abandonedReminderDue, abandonedReminderMessage, addOrderNote, canReview, cartTotals, convertMinor, createRefund, createReview, customersFromOrders, displayMoney, displayPriceMinor, downloadEntitlements, downloadLinkRequest, effectivePriceMinor, filterProducts, findVariation, formatMoney, inviteTeamMember, linkedProducts, lowStockProducts, lowStockVariations, orderStatusEmail, ordersForCustomer, parseDecimalRational, parseMoneyMinor, parseRateBps, parseVariationOptions, productInStock, productPriceRangeMinor, refundableMinor, refundedMinor, renderShopHtml, reviewAggregate, salesReport, salesReportCsv, searchCustomers, setRefundStatus, shippingQuotes, shopCategories, shopConfigFromNode, shopTags, shopVisibleTokens, teamCan, validateCheckoutFields, variationLabel, whatsappOrderUrl, TEAM_PERMISSIONS, } from "./shop.js";
export { parseBudget, parseRequestBudget, pageBudgetBytes, pageBudgetRelaxed, pageRequestBudget, formatSize, badgeTextFor, contrastRatio, extractProof, extractFormLabels, tapTargetsCanvas, tapTargetsHtml, a11yChecks, a11yChecksClaim, expandA11yChecks, NAMED_COLOR_NAMES, BADGE_URL, } from "./proof.js";
export { seedRecords, validateRecordValues } from "./data/schema.js";
export { formConfig, proofFormsClaim, destinationsAttr } from "./forms.js";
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
export { SNIPPETS, blankPageSource, copySection, listNavigator, pasteSection, deleteSection, deserializeProject, duplicateSection, getSectionStyleProps, insertSnippet, listDataTables, listSections, moveSection, roundTrip, serializeProject, CSS_PANEL_GROUPS, CSS_PANEL_PROPS, applyCssPanelProps, applyCustomCss, applyElementCss, listPageIds, listSiteClasses, readCustomCss, readElementCss, setSectionClasses, setSectionId, setSectionProp, setSectionText, validateClassNames, } from "./builder/studio-core.js";
export { generateAdminSource, generateAdminFromSource } from "./builder/admin.js";
// Kelik Builder (visual page builder inside Kelik Studio, the CMS
// layer) — pure block model over .kelik language source.
export { BLOCK_PALETTE, BuilderHistory, SPACING_SCALE, addBlock, applyBlockProps, builderBlock, canRollback, contrastVerdict, createVersionHistory, duplicateBlock, listBlocks, moveBlock, parseSpacing, publishGate, publishVersion, removeBlock, rollbackVersion, saveVersion, setBlockImageAlt, snapSpacing, validateBlockProps, } from "./builder/kelik-builder.js";
// Plugin SDK (spec 3.15) — third-party extensions: declarative
// packages, permission-audited, proof-gated. See docs/PLUGINS.md.
export { CATEGORIES, DEFAULT_EXTENSIONS_REGISTRY, MANIFEST_FILE, canonicalJson, compareVersions, fetchMarketplacePackage, findPollutionKey, hostAllowed, latestEntries, loadMarketplaceIndex, loadPackage, loadPackageFromDir, loadPackageFromZip, packageHash, parseExtensionJson, permissionDiff, permissionLines, readZipPackage, safePackagePath, scaffoldExtension, testExtension, testPackage, validateManifest, validateMarketplaceIndex, validateSettingValue, writeZip, } from "./plugins-sdk/index.js";
export { applyPluginSettings, inspectPlugin, inspectPluginFromRegistry, inspectPluginZip, installPlugin, installPluginFromRegistry, installPluginZip, insertPluginComponent, listPlugins, loadPluginPackage, pluginGallery, uninstallPlugin, } from "./studio/plugins.js";
// MCP server (spec 3.9) — Model Context Protocol over stdio for agents.
export { handleMessage, handleLine, runStdioServer, SUPPORTED_PROTOCOLS, DEFAULT_PROTOCOL } from "./mcp/server.js";
export { MCP_TOOLS, callTool } from "./mcp/tools.js";
export { buildLanguageCard, LANGUAGE_RULES } from "./mcp/language-card.js";
// Developer experience (spec 3.10) — formatter, fix diffs, LSP server.
export { formatSource, checkFormatted, canonicalPropOrder, scanBlocks, scanLineText } from "./fmt.js";
export { fixDiff, renderFixDiff, formatDiagnosticsWithDiffs, MAX_DIFF_LINES, MAX_DIFF_LINE_LENGTH } from "./diff.js";
export { LspServer, FrameParser, encodeFrame, runLspStdioServer } from "./lsp/server.js";
export { computeDiagnostics, hoverAt, completionsAt, formattingEdits, codeActionsFor, loadProjectContext, toLspDiagnostic, uriToPath, pathToUri } from "./lsp/features.js";
// Figma import (spec 3.16) — design file → Kelik project via the Figma REST API.
export { FigmaClient, FigmaError, MISSING_TOKEN_MESSAGE, figmaTokenFilePath, parseFigmaFileKey, readSavedFigmaToken, resolveFigmaToken, figmaColorToCss, figmaImportReport, mapFigmaFile, importFigma, writeFigmaProject, } from "./figma/index.js";
// Kelik CMS/Studio layer: visual shop management + operations (spec 3.18/3.19),
// built on the language constructs above — pure, browser-safe.
export { addOrderNoteInStudio, addProductToSource, assertCanChangePayments, assertCanEditProducts, createManualOrder, deleteDiscountFromSource, deleteProductFromSource, deleteShopBlockFromSource, dueAbandonedCarts, enableShopInSource, duplicateProductInSource, importProductsCsvToSource, lowStockSummary, moderateReview, ordersInbox, productsFromCsv, productsToCsv, refundOrderInStudio, searchOrders, setOrderStatus, setOrderStatusWithEmail, setRefundStatusInStudio, setStockInSource, SHOP_SETTINGS_DEFAULTS, shopBlocksFromSource, shopItemsFromSource, shopSettingsFromSource, skuFromName, studioCustomers, studioSalesReport, updateCustomerNote, updateProductInSource, updateShopSettingsInSource, upsertDiscountInSource, upsertProductInSource, upsertShopBlockInSource, } from "./studio/shop.js";
export { SMTP_ENV_VARS, checkPropagation, compareKelikVersions, domainDnsRecords, fetchLatestVersion, groupMediaVariants, isValidDomain, normaliseDomain, orderConfirmationMessage, sendMailViaBackend, smtpEnvBlock, teamInviteMessage, testEmailMessage, updateStatus, validateSmtpSettings, } from "./studio/ops.js";
export { HEAD_FOOTER_EMPTY, applyHeadFooterToSource, headFooterFromSource, headFooterLines, validateHeadFooterData, } from "./studio/head-footer-pure.js";
export { applyBadgeToSource, badgeFromSource } from "./studio/badge-pure.js";
// Kelik CMS/Studio layer: form inbox + version history (3.20),
// built on the language — pure, browser-safe. Enquiries are
// labelled local vs backend honestly (a Web3Forms form delivers
// to email and cannot be read back); rollback is verify-gated.
export { ENQUIRY_STATUSES, enquiryCounts, enquirySourceLabel, fetchEnquiries, formInbox, normaliseEnquiry, setEnquiryStatus, siteForms, } from "./studio/inbox.js";
export { addVersion, createVersionSnapshot, listVersions, planRollback, versionLabel, } from "./studio/versions.js";
//# sourceMappingURL=index.js.map