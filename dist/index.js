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
export { applySpanEdit, embeddedSecretFindings, redactEmbeddedSecrets, escapeKelikString, kelikLiteral, makeEditSpan, pageEditEnabled, shiftSpansAfterEdit, spanOffsets, unescapeKelikLiteral, EDIT_JS_HELPERS, } from "./edit.js";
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
export { reviewProject, fixProject, proofProject, detectStacks } from "./review.js";
export { createRegistry, } from "./plugins.js";
export { runBench } from "./bench.js";
export { voiceToKelik, splitTranscript, closestCommand, resolveColour, normalizeUrl, voiceHelpText, VOICE_COLOURS, VOICE_COMMANDS, } from "./voice.js";
export { explain, renderExplainText, } from "./explain.js";
export { AVAILABLE_LANGS, DEFAULT_LANG, isSupportedLang, translate, tr, localizeDiagnostic, localizeDiagnostics, translatedKeys, } from "./i18n/index.js";
export { formatDiagnostics, hasErrors, } from "./diagnostics.js";
export { buildProject, buildToolManifest, DESIGN_PALETTES, DESIGN_PAGE_FOCUS, DESIGN_STYLES, UK_DESIGN_PRIORS, chunkColumns, deployPlan, deployProject, generateSite, getPack, PACK_IDS, PACKS, PAGE_KINDS, qaProject, qaProjectFiles, QA_VIEWPORTS, readProjectFiles, repairProject, repairProjectFiles, resolvePalette, slugifyName, stableJson, TONES, validateBrief, writeProjectFiles, } from "./engine/index.js";
import { COMPILER_VERSION as ENGINE_VERSION } from "./grammar.js";
export const VERSION = ENGINE_VERSION;
// Kelik Studio (visual editor) core — pure, browser-safe section editing.
export { SNIPPETS, blankPageSource, copySection, listNavigator, pasteSection, deleteSection, deserializeProject, duplicateSection, getSectionStyleProps, insertSnippet, listDataTables, listSections, moveSection, roundTrip, serializeProject, CSS_PANEL_GROUPS, CSS_PANEL_PROPS, DISPLAY_PANEL_FIELDS, applyDisplayProps, FONT_PANEL_OPTIONS, SPACING_UNITS, getElementAttrs, gradientValue, parseGradientValue, setElementAttrs, applyCssPanelProps, getElementStyleProps, getElementVisibility, isStyleableKind, setElementClasses, setElementId, setElementProp, setElementVisibility, spacingProps, spacingSides, applyCustomCss, applyElementCss, preserveLayerMeta, listPageIds, listSiteClasses, readCustomCss, readElementCss, setSectionClasses, setSectionId, setSectionProp, setSectionText, uniquifyFragmentIds, validateClassNames, } from "./builder/studio-core.js";
export { generateAdminSource, generateAdminFromSource } from "./builder/admin.js";
// Display conditions + popup rules: SHOWWHEN/HIDEWHEN targeting
// (compile-time where known, runtime where visitor-dependent)
// and MODAL popup triggers/frequency/device/referrer/schedule.
export { DISPLAY_KEYS, PAGE_TYPES, DEVICE_KINDS, POPUP_PROP_NAMES, parseDisplayCondition, formatDisplayCondition, evaluateDisplay, deviceForWidth, pageTypeFromPath, parsePopupTriggers, parsePopupFrequency, parsePopupDevices, parsePopupReferrers, parsePopupSchedule, frequencyAllows, } from "./display/model.js";
// Kelik Builder (visual page builder inside Kelik Studio, the CMS
// layer) — pure block model over .kelik language source.
export { BLOCK_PALETTE, BuilderHistory, TOP_LEVEL_ONLY_BLOCKS, SPACING_SCALE, addBlock, addBlockIntoContainer, applyBlockProps, builderBlock, canRollback, contrastVerdict, createVersionHistory, duplicateBlock, listBlocks, moveBlock, parseSpacing, publishGate, publishVersion, removeBlock, rollbackVersion, saveVersion, setBlockImageAlt, snapSpacing, validateBlockProps, } from "./builder/kelik-builder.js";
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
export { CHROME_ITEMS, applyHeaderFooterDesign, assignLayoutToPage, chromeColumnClasses, headerFooterSlug, layoutNameFromSource, pageLayoutAssignment, defaultHeaderFooterDesign, designFromTheme, footerLines, headerLines, layoutFromDesign, newChromeItem, validateHeaderFooterDesign, } from "./studio/header-footer-builder.js";
export { THEME_MANAGED_CLASSES, applyThemeStructureToSource, installThemeStyles, themeChromeColoursOf, themeClassSpecs, themeGlobalStyles, themeMediaBackgroundOf, themeStructureOf, themeStylesBlockText, } from "./studio/theme-apply.js";
// Kelik CMS/Studio layer: form inbox + version history (3.20),
// built on the language — pure, browser-safe. Enquiries are
// labelled local vs backend honestly (a Web3Forms form delivers
// to email and cannot be read back); rollback is verify-gated.
export { ENQUIRY_STATUSES, enquiryCounts, enquirySourceLabel, fetchEnquiries, formInbox, normaliseEnquiry, setEnquiryStatus, siteForms, } from "./studio/inbox.js";
export { addVersion, createVersionSnapshot, listVersions, planRollback, versionLabel, } from "./studio/versions.js";
// Kelik Studio growth screens: SEO, booking, form builder depth,
// content REST API and site health — pure, browser-safe models
// the Studio tabs render. Bookings never collect card data; API
// keys are stored hashed; health checks report "unknown" rather
// than faking a pass.
export { applySeoToSource, buildRobotsTxt, buildSitemap, fillCanonicals, pageSeo, seoFiles, seoReport, } from "./studio/seo.js";
export { BOOKING_DEFAULTS, assertNoCardData, availableSlots, availableSlotsRange, bookingCalendar, bookingConfirmation, bookingFormSource, bookingIcs, createBooking, minutesToTime, setBookingStatus, timeToMinutes, upcomingBookings, validateService, validateBookingSettings, weekdayOf, } from "./studio/booking.js";
export { FORM_FIELD_TYPES, formDefToSource, insertFormIntoPage, spamCheck, submissionToEnquiry, validateFormDef, validateSubmission, } from "./studio/form-builder.js";
export { contentApiDocs, contentStoreFromPages, createApiKey, handleContentApiRequest, revokeApiKey, sha256Hex, slugifyContent, } from "./studio/content-api.js";
export { countSecretsInSource, siteHealth, } from "./studio/site-health.js";
// Kelik CMS parity depth: users/roles, comments, posts depth,
// media depth and whole-site transfer — shared pure models for
// both Studios (browser-safe; storage stays per-website).
export { CAPABILITIES, INVITE_TTL_MS, RESET_TTL_MS, ROLE_LABELS, STUDIO_ROLES, acceptInvite, accountStatus, canSignIn, capabilitiesFor, changeRole, finishPasswordReset, inviteUser, isStudioRole, normaliseRole, publicUser, removeUser, resendInvite, roleCan, setAccountStatus, startPasswordReset, userCounts, } from "./studio/users.js";
export { COMMENTS_FILE, COMMENT_SETTINGS_DEFAULTS, commentCounts, countLinks, emptyCommentStore, emptyCommentTrash, listComments, moderateComment, moderateComments, parseCommentsFile, publicComments, serialiseComments, spamReasonFor, submitComment, updateCommentSettings, } from "./studio/comments.js";
export { MAX_REVISIONS_PER_POST, REVISIONS_FILE, addPostRevision, deleteTerm, featuredPosts, listCategories, listPostRevisions, listTags, parseRevisionsFile, postsInTerm, renameTerm, restorePostRevision, revisionDiffSummary, schedulePost, scheduleReport, serialiseRevisions, setFeatured, termSlug, } from "./studio/posts-depth.js";
export { bulkAltPlan, mediaFolderCounts, mediaSummary, searchMedia, suggestedAltFromPath, } from "./studio/media-depth.js";
export { MAX_BUNDLE_BYTES, MAX_BUNDLE_FILES, SITE_BUNDLE_FORMAT, SITE_BUNDLE_VERSION, base64ToBytes, buildSiteBundle, bundleBytes, bundlePathProblem, bytesToBase64, crc32, isTextBundlePath, planSiteImport, siteBundleFromZip, siteBundleToZip, siteImportRiskLines, validateSiteBundle, } from "./studio/site-transfer.js";
// Kelik Studio site tools (parity screens): sections/patterns
// library, synced blocks, global styles/customizer, menus,
// widget areas, site settings, permalinks/redirects — one
// shared pure model for both Studios, stored in kelik.json
// under `siteTools` (editor) / project state (hosted).
export { PATTERN_CATEGORIES, STARTER_PATTERNS, deletePattern, duplicatePattern, exportPatterns, findPattern, importPatterns, insertPattern, listPatterns, parsePatternLibrary, patternId, renamePattern, savePattern, saveSectionAsPattern, updatePatternSource, validatePatternSource, } from "./studio/patterns.js";
export { convertSectionToSynced, countSyncedUses, createSyncedBlock, deleteSyncedBlock, detachSyncedBlock, editSyncedBlockEverywhere, ensureSyncedDeclaration, insertSyncedBlock, parseSyncedLibrary, propagateSyncedBlock, removeSyncedBlock, syncedComponentName, syncedDeclaration, syncedUsage, } from "./studio/synced-blocks.js";
export { DEFAULT_GLOBAL_CSS, GLOBAL_CSS_MAX, applyGlobalCssToSource, globalCssFromAst, globalCssFromConfigJson, globalCssFromSource, globalCssHash, globalCssLines, validateGlobalCss, } from "./global-css.js";
export { FONT_CHOICES, GLOBAL_STYLES_DEFAULTS, applyGlobalStylesToSource, globalStylesContrastWarnings, globalStylesFromSource, parseGlobalStyles, validateGlobalStyles, } from "./studio/global-styles.js";
export { MENU_LOCATIONS, MENU_MAX_DEPTH, SITE_MENUS_EMPTY, addMenuItem, applyMenuToSource, applyMenusToSource, assignMenu, createMenu, deleteMenu, flattenMenu, menuFromPages, menuItemId, menuPageKey, normalizeMenuUrl, moveMenuItem, parseSiteMenus, removeMenuItem, renameMenu, renderMenuBlock, updateMenuItem, validateMenuUrl, validateSiteMenus, } from "./studio/site-menus.js";
export { WIDGET_AREAS, WIDGET_AREAS_EMPTY, WIDGET_TYPES, addWidget, applyWidgetAreaToSource, applyWidgetsToSource, moveWidget, newWidget, parseWidgetAreas, removeWidget, renderWidgetArea, updateWidget, validateWidgets, } from "./studio/widgets.js";
export { COMMON_TIMEZONES, DATE_FORMATS, PERMALINK_STRUCTURES, SITE_SETTINGS_DEFAULTS, applySiteSettingsToSource, parseSiteSettings, validateSiteSettings, } from "./studio/site-settings.js";
export { REDIRECT_STATUSES, addRedirect, deleteRedirect, normaliseSitePath, parseRedirects, permalinkFor, redirectOutputFiles, redirectPageHtml, renamePagePermalink, resolveRedirect, slugifyPermalink, updateRedirect, validateRedirect, } from "./studio/permalinks.js";
export { SITE_TOOLS_EMPTY, applyHomepageChoice, applySiteToolsToPages, parseSiteTools, siteToolsFromConfig, siteToolsIntoConfig, siteToolsSummary, validateSiteTools, } from "./studio/site-tools.js";
// Kelik Studio parity — remaining batch (3.20.10): builder layers /
// style paste / classes / history / inline edit / drag-between-
// containers / templates, dashboard home, content types, media
// editing plans, theme library, site editor, font library, posts
// admin depth and booking reminders. Pure, browser-safe models
// shared by both Studios; storage stays per-website.
export { formatLayerComment, parseLayerMeta, isLayerLocked, listLayers, applyLayerMeta, renameLayer, setLayerLocked, removeLayerMeta, lockedLayerMessage, assertUnlocked, STYLE_PASTE_PROPS, extractStyleProps, applyStyleProps, pasteStyleOnly, listClasses, renameClass, classDeleteWarning, deleteClass, editClassProps, HISTORY_DEFAULT_CAP, createHistory, currentHistoryEntry, canUndoHistory, canRedoHistory, pushHistory, undoHistory, redoHistory, jumpToHistory, applyInlineTextEdit, moveBlock as moveBlockIntoContainer, removeElement, insertFragmentIntoContainer, listTemplates, templateEditWarning, applyTemplateEdit, } from "./studio/builder-remaining.js";
export { atAGlance, attentionTotal, ACTIVITY_LABELS, relativeTime, activityFeed, createQuickDraft, listQuickDrafts, updateQuickDraft, deleteQuickDraft, quickDraftToPost, publishQuickDraft, DASHBOARD_WIDGETS, defaultScreenOptions, parseScreenOptions, toggleWidget, visibleWidgets, helpTabs, toolbarItems, COMMAND_ITEMS, fuzzyScore, searchCommands, moveCommandSelection, } from "./studio/dashboard.js";
export { CONTENT_SLUG_PATTERN, RESERVED_CONTENT_SLUGS, emptyContentStore, validateFieldDef, validateTaxonomyDef, validateContentTypeDef, validateFieldValue, validateEntryValues, getContentType, getTaxonomy, registerTaxonomy, registerContentType, addTerm, termAndDescendants, termTree, createEntry, getEntry, updateEntry, deleteEntry, listEntries, archivePermalink, entryPermalink, termPermalink, parseContentStore, serialiseContentStore, } from "./studio/content-types.js";
export { MEDIA_EDIT_RUNTIME_NOTE, IMAGE_SIZE_BOXES, validateMediaEdit, fitWithin, sizedPath, regenerateSizesList, planMediaEdit, cropForAspect, applyEditToMetadata, } from "./studio/media-edit.js";
export { emptyThemeLibrary, listThemes, resolveTheme, THEME_UPLOAD_LIMITS, validateThemeUpload, installTheme, validateThemeOverrides, createChildTheme, updateChildTheme, deleteTheme, diffThemes, previewTheme, discardThemePreview, themeActivationWarning, activateTheme, parseThemeLibrary, } from "./studio/theme-library.js";
export { SITE_TEMPLATE_KINDS, defaultSiteTemplate, defaultTemplatePart, emptySiteEditorState, siteEditorFromProject, listSiteTemplates, listTemplateParts, getSiteTemplate, getTemplatePart, partEditWarning, editTemplatePart, editSiteTemplate, createSiteTemplate, assignmentKey, assignTemplate, clearTemplateAssignment, resolveTemplate, revertSiteTemplate, revertTemplatePart, discoveredTemplateWarning, parseSiteEditorState, } from "./studio/site-editor.js";
export { FONT_LIBRARY, searchFonts, findFont, validateFontLibraryEntry, selfHostedFontEntry, applyFontToSource, inspectFontUpload, customFontEntry, CUSTOM_FONT_MAX_BYTES, } from "./studio/font-library.js";
export { SLUG_PATTERN, postDisplayStatus, DISPLAY_STATUS_LABELS, searchPosts, filterPosts, postStatusCounts, bulkPostAction, bulkActionRiskLines, quickEditPost, postPermalink, validatePostEditor, } from "./studio/posts-admin.js";
export { BOOKING_REMINDER_NOTE, DEFAULT_REMINDER_CONFIG, reminderKey, validateReminderConfig, parseReminderConfig, dueReminders, markReminderSent, markRemindersSent, reminderMessage, reminderEndpointProblem, reminderPayload, sendDueReminders, sendBookingReminders, } from "./studio/booking.js";
export * from "./studio/media-attachment.js";
export * from "./studio/theme-variations.js";
export * from "./studio/template-generation.js";
export * from "./studio/extension-hooks.js";
export * from "./studio/application-passwords.js";
export * from "./studio/post-autosave.js";
export * from "./studio/host-probe.js";
export * from "./studio/migration-import.js";
export * from "./studio/hosted-content-api.js";
export * from "./studio/payments.js";
export * from "./studio/entry-pages.js";
export { cleanAbsoluteHref, cleanAbsoluteUrl, cleanPageHref, cleanPagePath, legacyPagePath, legacyRedirectHtml, pageOutputPath, rewriteCleanUrls, rewriteReference } from "./urls.js";
export { isLiveApiUrlAllowed, liveApiScript } from "./live/api-runtime.js";
// Kelik AI agent framework (3.20.27) + PC-use permissions.
export * from "./agent/index.js";
//# sourceMappingURL=index.js.map