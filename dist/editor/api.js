/**
 * Kelik Studio / Client Editor — API core (spec 3.11).
 *
 * One handler, two runtimes: the localhost server (server.ts) and
 * the live serverless API (editor/api/) both call handleApi with
 * an EditorStore. Security rules enforced here for every request
 * (docs/EDITOR-SECURITY.md):
 *
 * - Mutations require: a valid session, the session CSRF token in
 *   `x-kelik-csrf`, and an Origin header matching the Host when
 *   present (cross-site POSTs fail closed).
 * - JSON bodies are schema-checked per route: unknown fields and
 *   `__proto__`/`constructor`/`prototype` keys are rejected;
 *   string lengths are capped. Nothing is trusted from the panel.
 * - Login errors are generic ("Username, password or code is
 *   incorrect.") and rate-limited with lockout. MFA (TOTP) is
 *   mandatory; setup is two-phase so an account without MFA can
 *   never log in.
 * - Publish and rollback require step-up re-authentication
 *   (password + TOTP) within the last 5 minutes.
 * - Sessions are bound to a site scope: a live per-site session
 *   can only touch its own site (IDOR defence); the localhost
 *   Studio owner session spans local sites.
 * - Every security-relevant action is audit-logged; lockouts,
 *   publishes and password changes are flagged as alerts.
 */
import { createHash, randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildSiteModel, overlayProvider } from "./model.js";
import { applyBusinessEdit, applyRecordOp, applyTextEdit, EditorError, validateTokenValue, } from "./edits.js";
import { applyFixEdits } from "./plain.js";
import { buildSite, compilePage } from "./publish.js";
import { safeRelPath, siteSourcePaths } from "./store.js";
import { csrfOk, hashPassword, LoginLimiter, passwordProblem, readSessionCookie, sessionCookie, SessionStore, signSessionToken, verifyPassword, verifySessionToken, } from "./auth.js";
import { newTotpSecret, otpauthUrl, verifyTotp } from "./totp.js";
import { BREACHED_MESSAGE, checkBreachedPassword } from "./breach.js";
import { processUpload, UploadError } from "./uploads.js";
import { PACKS } from "../engine/packs.js";
import { THEME_PRESETS, planTheme, resolveThemePalette, resolveThemePreset, themeCandidate, themeManifest, themeManifestFromZip, validateThemeManifest, } from "../studio/themes.js";
import { POSTS_FILE, deleteTrashedPost, displayStatus, emptyPostTrash, movePostToTrash, parsePostsFile, postDisplayCounts, postPath, prepareBlog, restoreTrashedPost, serialisePosts, validatePostForSave, } from "../studio/blog.js";
import { bulkSetMediaAlt, deleteMedia, listMedia, listMediaFolders, renameMediaFolder, replaceMedia, setMediaAlt, setMediaFolder, uploadMedia, } from "../studio/media.js";
import { mediaSummary, searchMedia } from "../studio/media-depth.js";
import { COMMENTS_FILE, commentCounts, emptyCommentTrash, listComments, moderateComments, parseCommentsFile, serialiseComments, submitComment, updateCommentSettings, } from "../studio/comments.js";
import { REVISIONS_FILE, addPostRevision, deleteTerm, listCategories, listPostRevisions, listTags, parseRevisionsFile, renameTerm, restorePostRevision, revisionDiffSummary, schedulePost, scheduleReport, serialiseRevisions, setFeatured, } from "../studio/posts-depth.js";
import { ROLE_LABELS, STUDIO_ROLES, acceptInvite, changeRole, finishPasswordReset, inviteUser, isStudioRole, publicUser, removeUser, resendInvite, roleCan, setAccountStatus, startPasswordReset, userCounts, } from "../studio/users.js";
import { base64ToBytes, buildSiteBundle, bytesToBase64, isTextBundlePath, planSiteImport, siteBundleFromZip, siteBundleToZip, validateSiteBundle, } from "../studio/site-transfer.js";
import { applyExtensionSettings, insertExtension, installExtension, listExtensions, uninstallExtension, } from "../studio/extensions.js";
import { addPage, applyMenus, deletePage, getMenus } from "../studio/menus.js";
import { applyHeadFooter, applyNamedHeaderFooterDesignToStore, assignHeaderFooterToPage, getHeadFooter, getHeaderFooterLibrary } from "../studio/head-footer.js";
import { applySiteTools, getSiteTools } from "../studio/site-tools-store.js";
import { parseSiteTools, siteToolsFromConfig } from "../studio/site-tools.js";
import { themeGlobalStyles } from "../studio/theme-apply.js";
import { applyBadge, getBadge } from "../studio/badge.js";
import { SHOP_SETTINGS_DEFAULTS, deleteDiscountFromSource, deleteProductFromSource, deleteShopBlockFromSource, enableShopInSource, shopBlocksFromSource, shopItemsFromSource, shopSettingsFromSource, skuFromName, updateShopSettingsInSource, upsertDiscountInSource, upsertProductInSource, upsertShopBlockInSource, } from "../studio/shop.js";
import { BLOCK_PALETTE, addBlock, addBlockIntoContainer, applyBlockProps, duplicateBlock, listBlocks, moveBlock, removeBlock, } from "../builder/kelik-builder.js";
import { CSS_PANEL_GROUPS, DISPLAY_PANEL_FIELDS, FONT_PANEL_OPTIONS, applyCssPanelProps, applyDisplayProps, applyCustomCss, applyElementCss, copySection, getElementAttrs, getElementStyleProps, listNavigator, pasteSection, listSiteClasses, readCustomCss, readElementCss, setElementAttrs, setElementClasses, setElementId, setElementVisibility, setSectionText } from "../builder/studio-core.js";
import { applyPluginSettings, inspectPluginFromRegistry, inspectPluginZip, installPluginFromRegistry, installPluginZip, insertPluginComponent, listPlugins, pluginGallery, uninstallPlugin, } from "../studio/plugins.js";
import { applyStyleProps, assertUnlocked, classDeleteWarning, deleteClass, editClassProps, extractStyleProps, listClasses, listLayers, listTemplates, moveBlock as moveBlockIntoContainer, applyInlineTextEdit, removeElement, applyTemplateEdit, renameClass, renameLayer, setLayerLocked, templateEditWarning, } from "../studio/builder-remaining.js";
import { DASHBOARD_WIDGETS, activityFeed, atAGlance, attentionTotal, createQuickDraft, deleteQuickDraft, helpTabs, parseScreenOptions, searchCommands, toggleWidget, toolbarItems, updateQuickDraft, visibleWidgets, } from "../studio/dashboard.js";
import { addTerm, archivePermalink, createEntry, deleteEntry, entryPermalink, getContentType, listEntries, parseContentStore, registerContentType, registerTaxonomy, serialiseContentStore, termPermalink, updateEntry, } from "../studio/content-types.js";
import { planMediaEdit, validateMediaEdit } from "../studio/media-edit.js";
import { activateTheme, createChildTheme, deleteTheme, emptyThemeLibrary, installTheme, listThemes, parseThemeLibrary, previewTheme, resolveTheme, themeActivationWarning, } from "../studio/theme-library.js";
import { SITE_TEMPLATE_KINDS, assignTemplate, clearTemplateAssignment, createSiteTemplate, editSiteTemplate, editTemplatePart, emptySiteEditorState, listSiteTemplates, listTemplateParts, parseSiteEditorState, resolveTemplate, revertSiteTemplate, revertTemplatePart, siteEditorFromProject, } from "../studio/site-editor.js";
import { applyFontToSource, inspectFontUpload, searchFonts, selfHostedFontEntry } from "../studio/font-library.js";
import { describePage, importFromUrl, pageHasRealContent, UrlImportError, } from "../studio/url-import.js";
import { defaultLayoutName } from "../expand.js";
import { BOOKING_REMINDER_NOTE, DEFAULT_REMINDER_CONFIG, dueReminders, markReminderSent, parseReminderConfig, reminderMessage, sendBookingReminders, validateReminderConfig, } from "../studio/booking.js";
import { liveWrite, readLocalTable } from "../live/write.js";
import { snapshotRowsFor } from "../live/model.js";
import { extractDataSchema } from "../data/schema.js";
import { createSqlApiHandler } from "../data/sql/api-template.js";
import { applySeoToSource, buildRobotsTxt, buildSitemap, fillCanonicals, seoReport, } from "../studio/seo.js";
import { FORM_FIELD_TYPES, formDefToSource, insertFormIntoPage, submissionToEnquiry, validateFormDef, validateSubmission, } from "../studio/form-builder.js";
import { countSecretsInSource, siteHealth } from "../studio/site-health.js";
import { deployPlan } from "../engine/deploy.js";
import { listDataTables } from "../builder/studio-core.js";
import { verifyDocument } from "../verify.js";
import { COMPILER_VERSION } from "../grammar.js";
import { parse } from "../parser.js";
import { DATABASE_BACKENDS, normaliseSqlConnection, planSqlInstall, readSqlSchema, runSqlInstall, sqlBackendIO, sqlHealth, testSqlConnection, validateSqlConnection, openSqlExecutor, } from "../studio/database.js";
import { createStudioLogin, databaseImportRiskLines, databaseLockedMessage, DATABASE_LOCKED_WARNING, loginStorageFor, ONE_STUDIO_ONE_WEBSITE, publicStudioLogin, recoverStudioLogin, sqlReadStudioLogins, sqlWriteStudioLogin, studioLoginsTableName, studioSetupSteps, verifyStudioLogin, } from "../studio/studio-logins.js";
import { autoTablePlan } from "../studio/auto-tables.js";
import { formInbox, normaliseEnquiry, siteForms, } from "../studio/inbox.js";
const STEP_UP_WINDOW_MS = 5 * 60 * 1000;
const MAX_TEXT_LEN = 5000;
export class EditorApi {
    ctx;
    sessions = new SessionStore();
    limiter = new LoginLimiter();
    pendingSetup = null;
    /** session token → step-up timestamp (server-side, both modes keyed by csrf). */
    stepUps = new Map();
    /** Photo uploads staged during the create-site wizard (id → file). */
    staged = new Map();
    /** Signing secret for the in-process Live API core (auto same-origin route). */
    liveApiSecret = randomBytes(32).toString("base64url");
    constructor(ctx) {
        this.ctx = ctx;
    }
    now() {
        return this.ctx.now ? this.ctx.now() : Date.now();
    }
    /* ---------------- session helpers ---------------- */
    sessionFrom(req) {
        const token = readSessionCookie(req.headers.cookie ?? null);
        if (!token)
            return null;
        if (this.ctx.sessionSecret) {
            const session = verifySessionToken(token, this.ctx.sessionSecret, this.now());
            return session ? { session, token } : null;
        }
        const session = this.sessions.get(token, this.now());
        return session ? { session, token } : null;
    }
    issueSession(username, secure) {
        if (this.ctx.sessionSecret) {
            const session = {
                username,
                csrf: randomBytes(24).toString("base64url"),
                createdAt: this.now(),
                expiresAt: this.now() + 12 * 60 * 60 * 1000,
            };
            const token = signSessionToken(session, this.ctx.sessionSecret);
            this.stepUps.set(session.csrf, this.now());
            return { cookie: sessionCookie(token, secure), csrf: session.csrf };
        }
        const { token, session } = this.sessions.create(username, this.now());
        this.stepUps.set(session.csrf, this.now());
        return { cookie: sessionCookie(token, secure), csrf: session.csrf };
    }
    stepUpFresh(session) {
        const at = this.stepUps.get(session.csrf) ?? 0;
        return this.now() - at < STEP_UP_WINDOW_MS;
    }
    async audit(who, action, detail, alert = false) {
        await this.ctx.authStore.audit({
            at: new Date(this.now()).toISOString(),
            who,
            action: alert ? `${action} [ALERT]` : action,
            detail,
        });
    }
    /* ---------------- validation helpers ---------------- */
    bodyObject(req, allowed) {
        const body = req.body;
        if (body === null || typeof body !== "object" || Array.isArray(body)) {
            throw new EditorError("KE-REQUEST", "The request was not understood.");
        }
        const record = body;
        const checkKeys = (obj, depth) => {
            if (depth > 6)
                throw new EditorError("KE-REQUEST", "The request was not understood.");
            for (const key of Object.keys(obj)) {
                if (key === "__proto__" || key === "constructor" || key === "prototype") {
                    throw new EditorError("KE-REQUEST", "The request was not understood.");
                }
                const value = obj[key];
                if (value !== null && typeof value === "object" && !Array.isArray(value)) {
                    checkKeys(value, depth + 1);
                }
            }
        };
        checkKeys(record, 0);
        for (const key of Object.keys(record)) {
            if (!allowed.includes(key)) {
                throw new EditorError("KE-REQUEST", `Unexpected field "${key}".`);
            }
        }
        return record;
    }
    str(value, field, max = MAX_TEXT_LEN) {
        if (typeof value !== "string")
            throw new EditorError("KE-REQUEST", `"${field}" must be text.`);
        if (value.length > max)
            throw new EditorError("KE-REQUEST", `"${field}" is too long.`);
        return value;
    }
    requireAuth(req, mutation) {
        const found = this.sessionFrom(req);
        if (!found)
            throw new EditorError("KE-AUTH-REQUIRED", "Please log in again.");
        if (mutation) {
            if (!csrfOk(found.session, req.headers["x-kelik-csrf"] ?? null)) {
                throw new EditorError("KE-CSRF", "The request could not be verified. Please reload the page and try again.");
            }
            const origin = req.headers.origin;
            if (origin) {
                let originHost = "";
                try {
                    originHost = new URL(origin).host;
                }
                catch {
                    throw new EditorError("KE-CSRF", "The request could not be verified.");
                }
                if (originHost !== req.host) {
                    throw new EditorError("KE-CSRF", "Cross-site requests are not allowed.");
                }
            }
        }
        return found;
    }
    storeForRequest(siteId) {
        if (this.ctx.mode === "site" && siteId !== this.ctx.siteId) {
            throw new EditorError("KE-FORBIDDEN", "This login cannot access that site.");
        }
        const store = this.ctx.storeFor(siteId);
        if (!store)
            throw new EditorError("KE-NOTFOUND", "That site does not exist.");
        return store;
    }
    /* ---------------- main handler ---------------- */
    async handle(req) {
        try {
            return await this.route(req);
        }
        catch (err) {
            if (err instanceof EditorError) {
                const status = err.code === "KE-AUTH-REQUIRED" ? 401 :
                    err.code === "KE-FORBIDDEN" || err.code === "KE-CSRF" ? 403 :
                        err.code === "KE-NOTFOUND" ? 404 :
                            err.code === "KE-LOCKED" ? 429 :
                                err.code === "KE-STEPUP" ? 401 : 400;
                return { status, json: { ok: false, code: err.code, error: err.message } };
            }
            if (err instanceof UploadError) {
                return { status: 400, json: { ok: false, code: err.code, error: err.message } };
            }
            return { status: 500, json: { ok: false, code: "KE-INTERNAL", error: "Something went wrong. Your site is unchanged." } };
        }
    }
    async route(req) {
        const parts = req.path.split("/").filter((p) => p !== "");
        // /api/...
        if (parts[0] !== "api")
            throw new EditorError("KE-NOTFOUND", "Not found.");
        const rest = parts.slice(1);
        if (rest[0] === "auth")
            return this.authRoutes(req, rest.slice(1));
        if (rest[0] === "sites" && req.method === "GET")
            return this.listSitesRoute(req);
        if (rest[0] === "sites" && rest[1] === "create" && req.method === "POST")
            return this.createSiteRoute(req);
        if (rest[0] === "staging" && rest[1] === "upload" && req.method === "POST")
            return this.stagingUploadRoute(req);
        if (rest[0] === "packs" && req.method === "GET") {
            this.requireAuth(req, false);
            return {
                status: 200,
                json: { ok: true, packs: Object.values(PACKS).map((p) => ({ id: p.id, label: p.label })) },
            };
        }
        if (rest[0] === "site" && rest[1] && rest[2] === "public") {
            return this.publicRoutes(req, rest[1], rest.slice(3));
        }
        if (rest[0] === "site" && rest[1])
            return this.siteRoutes(req, rest[1], rest.slice(2));
        if (rest[0] === "checklist" && req.method === "GET")
            return this.checklistRoute(req);
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /* ---------------- auth routes ---------------- */
    async authRoutes(req, rest) {
        const action = rest[0];
        if (action === "state" && req.method === "GET") {
            const record = await this.ctx.authStore.getAuth();
            const found = this.sessionFrom(req);
            return {
                status: 200,
                json: {
                    ok: true,
                    setupRequired: record === null,
                    // First setup order (Zain rule): database first (one
                    // time per website, permanent), then the owner login.
                    setupSteps: studioSetupSteps({ backend: null, hasOwnerLogin: record !== null }),
                    databaseBackends: DATABASE_BACKENDS,
                    lockedWarning: DATABASE_LOCKED_WARNING,
                    authenticated: found !== null,
                    username: found?.session.username ?? null,
                    csrf: found?.session.csrf ?? null,
                    mode: this.ctx.mode,
                },
            };
        }
        if (action === "setup" && rest[1] !== "confirm" && req.method === "POST") {
            const existing = await this.ctx.authStore.getAuth();
            if (existing)
                throw new EditorError("KE-AUTH", "An admin account already exists. Please log in.");
            const body = this.bodyObject(req, ["username", "password", "database", "siteName", "adminEmail"]);
            // Database first (Zain order): no owner login is created
            // before a database is chosen for the website, with the
            // permanent-choice warning acknowledged. Local/GitHub
            // logins are local-only and must be acknowledged as such.
            const choice = (body.database ?? null);
            const backend = choice && typeof choice.backend === "string" ? choice.backend : "";
            if (!DATABASE_BACKENDS.some((b) => b.kind === backend)) {
                return {
                    status: 200,
                    json: {
                        ok: false,
                        code: "KE-DB-FIRST",
                        error: "Set up this website's database first — one time, and the choice is permanent. Choose a database, then create the owner login.",
                        lockedWarning: DATABASE_LOCKED_WARNING,
                        steps: studioSetupSteps({ backend: null, hasOwnerLogin: false }),
                    },
                };
            }
            if (choice?.permanentConfirmed !== true) {
                return {
                    status: 200,
                    json: {
                        ok: false,
                        code: "KE-DB-FIRST",
                        error: `Risk warning: ${DATABASE_LOCKED_WARNING} Confirm you understand before creating the owner login.`,
                        lockedWarning: DATABASE_LOCKED_WARNING,
                    },
                };
            }
            if ((backend === "local" || backend === "github") && choice?.localOnlyConfirmed !== true) {
                return {
                    status: 200,
                    json: {
                        ok: false,
                        code: "KE-DB-FIRST",
                        error: loginStorageFor(backend).warning,
                        storage: loginStorageFor(backend),
                    },
                };
            }
            const siteName = typeof body.siteName === "string" && body.siteName.trim() !== "" ? body.siteName.trim().slice(0, 120) : "My Website";
            const email = typeof body.adminEmail === "string" ? body.adminEmail.trim().slice(0, 200) : "";
            if (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                throw new EditorError("KE-AUTH", "Enter a valid admin email address.");
            }
            const username = this.str(body.username, "username", 60).trim();
            const password = this.str(body.password, "password", 200);
            if (username.length < 3)
                throw new EditorError("KE-AUTH", "Choose a username of at least 3 characters.");
            const problem = passwordProblem(password);
            if (problem)
                throw new EditorError("KE-AUTH", problem);
            const breach = await checkBreachedPassword(password, this.ctx.fetchFn);
            if (breach.breached)
                throw new EditorError("KE-AUTH", BREACHED_MESSAGE);
            const { hash, salt } = hashPassword(password);
            const totpSecret = newTotpSecret();
            this.pendingSetup = {
                username,
                email,
                siteName,
                siteNameProvided: typeof body.siteName === "string",
                connection: { ...choice },
                hash,
                salt,
                totpSecret,
                expiresAt: this.now() + 10 * 60 * 1000,
                database: backend,
            };
            return {
                status: 200,
                json: {
                    ok: true,
                    database: backend,
                    storage: loginStorageFor(backend),
                    totpSecret,
                    otpauth: otpauthUrl(totpSecret, username, "Kelik"),
                    breachCheckedOnline: breach.onlineChecked,
                },
            };
        }
        if (action === "setup" && rest[1] === "confirm" && req.method === "POST") {
            const pending = this.pendingSetup;
            if (!pending || pending.expiresAt < this.now()) {
                throw new EditorError("KE-AUTH", "Setup expired — please start again.");
            }
            const body = this.bodyObject(req, ["code"]);
            const code = this.str(body.code, "code", 12);
            const step = verifyTotp(pending.totpSecret, code, -1, this.now());
            if (step === null) {
                throw new EditorError("KE-AUTH", "That code did not match. Check your authenticator app and try again.");
            }
            // Install-time setup (like WordPress): the database is
            // installed NOW, once — Studio never asks again after
            // opening. Create the first website if none exists yet.
            let siteId = this.ctx.mode === "site" ? (this.ctx.siteId ?? null) : (this.ctx.listSites()[0]?.id ?? null);
            if (!siteId && pending.siteNameProvided && this.ctx.createSite) {
                const created = await this.ctx.createSite({ blank: true, name: pending.siteName }, []);
                siteId = created.id;
            }
            let databaseInstalled = false;
            if (siteId) {
                const store = this.ctx.storeFor(siteId);
                if (store && this.currentBackend(store) === null) {
                    const installBody = { ...pending.connection, backend: pending.database, riskConfirmed: true };
                    // SQL form fields ride inside database.connection from the wizard.
                    const conn = (pending.connection.connection ?? null);
                    if (conn)
                        Object.assign(installBody, conn);
                    const installed = await this.installDatabase(store, installBody, pending.username);
                    const payload = installed.json;
                    if (!payload?.ok) {
                        return { status: 200, json: { ok: false, error: payload?.message ?? "Database installation failed. Check the connection and try again." } };
                    }
                    databaseInstalled = true;
                }
                else if (store) {
                    databaseInstalled = true; // already installed — never ask again
                }
                // Owner login stored in that database (local-only labelled).
                if (store && store.setLocalStudioLogins && (pending.database === "local" || pending.database === "github")) {
                    const nowIso = new Date(this.now()).toISOString();
                    await store.setLocalStudioLogins([{
                            username: pending.username, role: "owner", hash: pending.hash, salt: pending.salt,
                            totpSecret: pending.totpSecret, lastTotpStep: step, createdAt: nowIso, passwordChangedAt: nowIso,
                        }]);
                }
            }
            const record = {
                username: pending.username,
                email: pending.email || undefined,
                siteName: pending.siteName,
                hash: pending.hash,
                salt: pending.salt,
                totpSecret: pending.totpSecret,
                lastTotpStep: step,
                createdAt: new Date(this.now()).toISOString(),
                passwordChangedAt: new Date(this.now()).toISOString(),
            };
            await this.ctx.authStore.setAuth(record);
            this.pendingSetup = null;
            await this.audit(record.username, "account-created", `Owner login created with MFA after database choice (${pending.database})`, true);
            const { cookie, csrf } = this.issueSession(record.username, req.secure);
            return {
                status: 200,
                json: { ok: true, username: record.username, csrf, email: record.email ?? null, siteName: pending.siteName, siteId, database: pending.database, databaseInstalled, storage: loginStorageFor(pending.database) },
                headers: { "set-cookie": cookie },
            };
        }
        if (action === "login" && req.method === "POST") {
            const body = this.bodyObject(req, ["username", "password", "code"]);
            const username = this.str(body.username, "username", 60).trim();
            const password = this.str(body.password, "password", 200);
            const code = this.str(body.code, "code", 12);
            const lockedMs = this.limiter.lockedForMs(username, this.now());
            if (lockedMs > 0) {
                throw new EditorError("KE-LOCKED", `Too many failed attempts. Please wait ${Math.ceil(lockedMs / 60000)} minute(s) and try again.`);
            }
            const record = await this.ctx.authStore.getAuth();
            const generic = new EditorError("KE-AUTH", "Username, password or code is incorrect.");
            if (!record || record.username.toLowerCase() !== username.toLowerCase()) {
                this.limiter.recordFailure(username, this.now());
                throw generic;
            }
            if (!verifyPassword(password, record)) {
                this.limiter.recordFailure(username, this.now());
                await this.audit(username, "login-failed", "Wrong password");
                throw generic;
            }
            const step = verifyTotp(record.totpSecret, code, record.lastTotpStep, this.now());
            if (step === null) {
                this.limiter.recordFailure(username, this.now());
                await this.audit(username, "login-failed", "Wrong or replayed MFA code");
                throw generic;
            }
            record.lastTotpStep = step;
            await this.ctx.authStore.setAuth(record);
            this.limiter.recordSuccess(username);
            await this.audit(username, "login", "Successful login");
            const { cookie, csrf } = this.issueSession(record.username, req.secure);
            return {
                status: 200,
                json: { ok: true, username: record.username, csrf },
                headers: { "set-cookie": cookie },
            };
        }
        if (action === "logout" && req.method === "POST") {
            const { token, session } = this.requireAuth(req, true);
            this.sessions.destroy(token);
            this.stepUps.delete(session.csrf);
            await this.audit(session.username, "logout", "Logged out");
            return {
                status: 200,
                json: { ok: true },
                headers: { "set-cookie": "kelik_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" },
            };
        }
        if (action === "stepup" && req.method === "POST") {
            const { session } = this.requireAuth(req, true);
            const body = this.bodyObject(req, ["password", "code"]);
            const password = this.str(body.password, "password", 200);
            const code = this.str(body.code, "code", 12);
            const record = await this.ctx.authStore.getAuth();
            if (!record || !verifyPassword(password, record)) {
                throw new EditorError("KE-AUTH", "Password or code is incorrect.");
            }
            const step = verifyTotp(record.totpSecret, code, record.lastTotpStep, this.now());
            if (step === null)
                throw new EditorError("KE-AUTH", "Password or code is incorrect.");
            record.lastTotpStep = step;
            await this.ctx.authStore.setAuth(record);
            this.stepUps.set(session.csrf, this.now());
            await this.audit(session.username, "step-up", "Re-authenticated for a sensitive action");
            return { status: 200, json: { ok: true } };
        }
        if (action === "password" && req.method === "POST") {
            const { session } = this.requireAuth(req, true);
            if (!this.stepUpFresh(session)) {
                throw new EditorError("KE-STEPUP", "Please confirm your password and code first.");
            }
            const body = this.bodyObject(req, ["newPassword"]);
            const newPassword = this.str(body.newPassword, "newPassword", 200);
            const problem = passwordProblem(newPassword);
            if (problem)
                throw new EditorError("KE-AUTH", problem);
            const breach = await checkBreachedPassword(newPassword, this.ctx.fetchFn);
            if (breach.breached)
                throw new EditorError("KE-AUTH", BREACHED_MESSAGE);
            const record = await this.ctx.authStore.getAuth();
            if (!record)
                throw new EditorError("KE-AUTH", "No admin account exists.");
            const { hash, salt } = hashPassword(newPassword);
            record.hash = hash;
            record.salt = salt;
            record.passwordChangedAt = new Date(this.now()).toISOString();
            await this.ctx.authStore.setAuth(record);
            this.sessions.destroyAll();
            this.stepUps.clear();
            await this.audit(session.username, "password-changed", "Password changed; all sessions signed out", true);
            return {
                status: 200,
                json: { ok: true, relogin: true },
                headers: { "set-cookie": "kelik_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" },
            };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /* ---------------- sites ---------------- */
    async listSitesRoute(req) {
        this.requireAuth(req, false);
        const sites = [];
        for (const site of this.ctx.listSites()) {
            const store = this.ctx.storeFor(site.id);
            if (!store)
                continue;
            const history = await store.history();
            sites.push({
                id: site.id,
                name: site.name,
                // One-time database setup state for this website: null
                // means Studio must run database setup before anything
                // else for this site (then the owner login, stored in
                // that database).
                database: this.currentBackend(store),
                draft: await store.hasDraftChanges(),
                lastPublish: history[0]?.at ?? null,
                pages: store.project().pages.map((p) => ({ path: p.path, label: p.label })),
            });
        }
        return { status: 200, json: { ok: true, sites } };
    }
    async stagingUploadRoute(req) {
        const { session } = this.requireAuth(req, true);
        if (!req.rawBody || req.rawBody.length === 0) {
            throw new EditorError("KE-UPLOAD", "No image was received.");
        }
        const processed = await processUpload(req.rawBody);
        const id = randomBytes(8).toString("hex");
        this.staged.set(id, { filename: processed.filename, bytes: processed.bytes });
        await this.audit(session.username, "staging-upload", `Staged photo ${processed.filename} for a new site`);
        return { status: 200, json: { ok: true, id, filename: processed.filename, width: processed.width, height: processed.height } };
    }
    async createSiteRoute(req) {
        const { session } = this.requireAuth(req, true);
        if (!this.ctx.createSite)
            throw new EditorError("KE-FORBIDDEN", "Creating sites is only available in Kelik Studio on your computer.");
        // { brief } for the wizard, { blank: true } for a minimal
        // start-from-scratch site, {} for the full default site —
        // creating a website requires nothing.
        const body = this.bodyObject(req, ["brief", "blank"]);
        const staged = [...this.staged.entries()].map(([id, f]) => ({ id, filename: f.filename, bytes: f.bytes }));
        const briefInput = body.blank === true
            ? { ...(body.brief !== null && typeof body.brief === "object" && !Array.isArray(body.brief) ? body.brief : {}), blank: true }
            : body.brief;
        const result = await this.ctx.createSite(briefInput, staged);
        this.staged.clear();
        await this.audit(session.username, "site-created", `Created site ${result.id}`, true);
        return { status: 200, json: { ok: true, ...result } };
    }
    async checklistRoute(req) {
        this.requireAuth(req, false);
        const record = await this.ctx.authStore.getAuth();
        const sites = this.ctx.listSites();
        let firstPublish = false;
        let rollbackTested = false;
        for (const site of sites) {
            const store = this.ctx.storeFor(site.id);
            if (!store)
                continue;
            const history = await store.history();
            if (history.length > 0)
                firstPublish = true;
            if (history.some((h) => h.rollbackOf))
                rollbackTested = true;
        }
        return {
            status: 200,
            json: {
                ok: true,
                checklist: [
                    { id: "site", label: "Create your first website", done: sites.length > 0 },
                    { id: "mfa", label: "Secure your admin login with MFA", done: record !== null },
                    { id: "publish", label: "Publish your site for the first time", done: firstPublish },
                    { id: "rollback", label: "Test going back to an earlier version", done: rollbackTested },
                ],
            },
        };
    }
    /* ---------------- per-site routes ---------------- */
    async siteRoutes(req, siteId, rest) {
        const mutation = req.method !== "GET";
        const { session } = this.requireAuth(req, mutation);
        const store = this.storeForRequest(siteId);
        const action = rest[0];
        if (action === "model" && req.method === "GET") {
            const project = store.project();
            const model = buildSiteModel(project, store.files());
            // Compile every page so the panel can show problems (and
            // one-tap fixes) before the client tries to publish.
            const diagnostics = model.pages.flatMap((page) => compilePage(project, store.files(), page.file, page.path, "html").diagnostics);
            return {
                status: 200,
                json: {
                    ok: true,
                    model,
                    diagnostics,
                    draft: await store.hasDraftChanges(),
                    history: await store.history(),
                },
            };
        }
        if (action === "preview" && req.method === "GET") {
            const pagePath = decodeURIComponent(rest.slice(1).join("/"));
            const project = store.project();
            // Blog pages are generated (spec 3.13): resolve against the
            // augmented page list so blog + post previews work.
            let effectivePages = project.pages;
            if (project.blog !== null) {
                try {
                    const prepared = prepareBlog(project, store.files(), new Date());
                    if (prepared)
                        effectivePages = prepared.project.pages;
                }
                catch {
                    /* the leak guard surfaces through compilePage diagnostics */
                }
            }
            const entry = effectivePages.find((p) => p.path === pagePath) ??
                effectivePages[0] ??
                { file: project.entry, path: pagePath, label: "Home" };
            const compiled = compilePage(project, store.files(), entry.file, entry.path, "html");
            const model = buildSiteModel(project, store.files());
            const page = model.pages.find((p) => p.path === entry.path);
            const editables = (page?.editables ?? []).map((e) => ({
                section: e.section,
                path: e.path,
                kind: e.kind,
                text: e.text,
                isImage: e.isImage ?? false,
                alt: e.alt ?? "",
            }));
            const html = injectPreviewScript(rewritePreviewAssets(compiled.html ?? "<p>Preview unavailable.</p>", siteId), editables, entry.path);
            return { status: 200, html, headers: { "content-type": "text/html; charset=utf-8" } };
        }
        if (action === "edit" && req.method === "POST") {
            const body = this.bodyObject(req, ["file", "section", "path", "value"]);
            const file = safeRelPath(this.str(body.file, "file", 300));
            const path = this.str(body.path, "path", 300);
            const value = this.str(body.value, "value");
            const section = body.section;
            if (typeof section !== "number" || !Number.isInteger(section) || section < 0) {
                throw new EditorError("KE-REQUEST", "Section is missing.");
            }
            const files = store.files();
            const source = files.read(file);
            if (source === null)
                throw new EditorError("KE-NOTFOUND", "That page does not exist.");
            const next = applyTextEdit(source, { section, path, value });
            await store.writeSource(file, next);
            await this.audit(session.username, "edit", `Edited ${file} (${path})`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (action === "fix" && req.method === "POST") {
            const body = this.bodyObject(req, ["file", "fixEdits"]);
            const file = safeRelPath(this.str(body.file, "file", 300));
            const fixEdits = body.fixEdits;
            if (!Array.isArray(fixEdits) || fixEdits.length > 20) {
                throw new EditorError("KE-REQUEST", "The fix was not understood.");
            }
            const edits = fixEdits.map((e) => {
                if (e === null || typeof e !== "object")
                    throw new EditorError("KE-REQUEST", "The fix was not understood.");
                const r = e;
                const num = (v) => {
                    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
                        throw new EditorError("KE-REQUEST", "The fix was not understood.");
                    }
                    return v;
                };
                return {
                    line: num(r.line),
                    column: num(r.column),
                    endLine: num(r.endLine),
                    endColumn: num(r.endColumn),
                    newText: this.str(r.newText, "newText", 2000),
                };
            });
            const source = store.files().read(file);
            if (source === null)
                throw new EditorError("KE-NOTFOUND", "That page does not exist.");
            await store.writeSource(file, applyFixEdits(source, edits));
            await this.audit(session.username, "fix-applied", `Applied a compiler fix in ${file}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (action === "record" && req.method === "POST") {
            const body = this.bodyObject(req, ["file", "table", "op"]);
            const file = safeRelPath(this.str(body.file, "file", 300));
            const table = this.str(body.table, "table", 120);
            const op = body.op;
            if (op === null || typeof op !== "object" || !["add", "update", "remove"].includes(op.op)) {
                throw new EditorError("KE-REQUEST", "The list change was not understood.");
            }
            const source = store.files().read(file);
            if (source === null)
                throw new EditorError("KE-NOTFOUND", "That page does not exist.");
            await store.writeSource(file, applyRecordOp(source, table, op));
            await this.audit(session.username, "record-edit", `${op.op} row in "${table}"`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (action === "business" && req.method === "POST") {
            const body = this.bodyObject(req, ["name", "value"]);
            const name = this.str(body.name, "name", 60);
            const value = this.str(body.value, "value", 500);
            const model = buildSiteModel(store.project(), store.files());
            const file = model.business.file ?? model.pages[0]?.file;
            if (!file)
                throw new EditorError("KE-NOTFOUND", "No page to save settings to.");
            // Settings apply to every page carrying a BUSINESS block so
            // schema data stays consistent site-wide.
            for (const page of model.pages) {
                const source = store.files().read(page.file);
                if (source !== null && source.includes("BUSINESS")) {
                    await store.writeSource(page.file, applyBusinessEdit(source, name, value));
                }
            }
            await this.audit(session.username, "settings-edit", `Set ${name}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (action === "token" && req.method === "POST") {
            const body = this.bodyObject(req, ["name", "value"]);
            const name = this.str(body.name, "name", 80);
            const value = validateTokenValue(name, this.str(body.value, "value", 300));
            const raw = store.files().read("kelik.json");
            if (raw === null)
                throw new EditorError("KE-NOTFOUND", "kelik.json not found.");
            const config = JSON.parse(raw);
            const tokens = (config.tokens ?? {});
            if (!(name in tokens))
                throw new EditorError("KE-TOKEN", `The colour "${name}" does not exist on this site.`);
            tokens[name] = value;
            config.tokens = tokens;
            await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
            await this.audit(session.username, "colour-edit", `Set colour ${name} to ${value}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (action === "upload" && req.method === "POST") {
            if (!req.rawBody || req.rawBody.length === 0) {
                throw new EditorError("KE-UPLOAD", "No image was received.");
            }
            const processed = await processUpload(req.rawBody);
            const rel = await store.writeUpload(processed.filename, processed.bytes);
            await this.audit(session.username, "upload", `Uploaded ${processed.filename} (${processed.width}×${processed.height})`);
            return {
                status: 200,
                json: { ok: true, path: rel, width: processed.width, height: processed.height },
            };
        }
        if (action === "publish" && req.method === "POST") {
            if (!this.stepUpFresh(session)) {
                throw new EditorError("KE-STEPUP", "Please confirm your password and code to publish.");
            }
            const body = this.bodyObject(req, ["summary"]);
            const summary = this.str(body.summary ?? "Published from Kelik Studio", "summary", 200);
            const result = buildSite(store.project(), store.files());
            if (!result.ok) {
                await this.audit(session.username, "publish-blocked", "Publish stopped by the safety check");
                return {
                    status: 422,
                    json: { ok: false, code: "KE-VERIFY", problems: result.problems, pages: result.pages },
                };
            }
            const entry = await store.publish(result, session.username, summary);
            // Blog live-data sync (spec 3.13): push the visible-post
            // rows to the live backend so the blog index refreshes
            // without a rebuild. Best-effort: the published snapshot
            // is already correct, so a failed sync warns, never fails
            // the publish. Drafts/scheduled posts are never in the
            // payload (KL3136 guard in prepareBlog).
            let blogWarning;
            if (result.blog && store.project().live !== null) {
                blogWarning = await this.syncBlogLive(store, result.blog.liveRows);
                if (blogWarning) {
                    await this.audit(session.username, "blog-live-sync", blogWarning);
                }
            }
            // Database Choice sync (spec 3.14): when the owner picked a
            // backend in Studio, publishing pushes the edited content
            // to it so admin edits go live everywhere. Best-effort like
            // the blog sync — the published snapshot is already right.
            if (store.project().database !== null) {
                const dbWarning = await this.syncDatabaseOnPublish(store, result.blog?.liveRows);
                if (dbWarning) {
                    blogWarning = blogWarning ? `${blogWarning} ${dbWarning}` : dbWarning;
                    await this.audit(session.username, "database-sync", dbWarning);
                }
            }
            await this.audit(session.username, "publish", `Published ${result.pages.length} page(s), ${result.totalBytes} bytes, ${result.claimsPassed}/${result.claimsTotal} checks`, true);
            return {
                status: 200,
                json: {
                    ok: true,
                    entry,
                    totalBytes: result.totalBytes,
                    claimsPassed: result.claimsPassed,
                    claimsTotal: result.claimsTotal,
                    pages: result.pages.map((p) => ({ path: p.path, bytes: p.bytes, claimsPassed: p.claimsPassed, claimsTotal: p.claimsTotal })),
                    ...(result.blog ? { blog: { visibleCount: result.blog.visibleCount, rssPath: result.blog.rssPath } } : {}),
                    ...(blogWarning ? { warning: blogWarning } : {}),
                },
            };
        }
        if (action === "rollback" && req.method === "POST") {
            if (!this.stepUpFresh(session)) {
                throw new EditorError("KE-STEPUP", "Please confirm your password and code to go back.");
            }
            const body = this.bodyObject(req, ["id"]);
            const id = this.str(body.id, "id", 120);
            // Verify-gated rollback (3.20): snapshot the current sources
            // first. The restored version is published only when it
            // passes the build + proof gate; on failure the current
            // sources are put back byte-for-byte, so a version that no
            // longer verifies can never replace the working site.
            const beforePaths = siteSourcePaths(store.project(), (prefix) => store.files().list?.(prefix) ?? []);
            const before = new Map();
            for (const rel of beforePaths) {
                const content = store.files().read(rel);
                if (content !== null)
                    before.set(rel, content);
            }
            await store.restoreSources(id);
            const result = buildSite(store.project(), store.files());
            if (!result.ok) {
                const afterPaths = siteSourcePaths(store.project(), (prefix) => store.files().list?.(prefix) ?? []);
                for (const rel of afterPaths) {
                    if (!before.has(rel) && rel !== "kelik.json") {
                        await store.deleteSource(rel).catch(() => undefined);
                    }
                }
                for (const [rel, content] of before) {
                    await store.writeSource(rel, content);
                }
                await this.audit(session.username, "rollback-blocked", `Rollback to version ${id} stopped by the verify gate; current version kept`);
                return {
                    status: 422,
                    json: {
                        ok: false,
                        code: "KE-VERIFY",
                        message: "Rollback stopped by the safety check — that version no longer passes, so your current version is unchanged.",
                        problems: result.problems,
                    },
                };
            }
            const entry = await store.publish(result, session.username, `Went back to version ${id}`, id);
            await this.audit(session.username, "rollback", `Restored version ${id}`, true);
            return { status: 200, json: { ok: true, entry } };
        }
        if (action === "history" && req.method === "GET") {
            return { status: 200, json: { ok: true, history: await store.history() } };
        }
        if (action === "audit" && req.method === "GET") {
            return { status: 200, json: { ok: true, audit: await store.auditLog(100) } };
        }
        /* ---------- Studio Power Pack (spec 3.13) ---------- */
        if (action === "themes" && rest[1] === undefined && req.method === "GET") {
            const project = store.project();
            return {
                status: 200,
                json: {
                    ok: true,
                    current: project.theme,
                    migration: project.theme?.id && resolveThemePreset(project.theme.id)?.migratedFrom
                        ? {
                            from: project.theme.id,
                            to: resolveThemePreset(project.theme.id)?.preset.id,
                            note: "Your old theme was a colour-only preset and has been retired. The closest layout theme is " +
                                (resolveThemePreset(project.theme.id)?.preset.name ?? "") +
                                " — apply it when ready; your content does not change and History can roll back.",
                        }
                        : null,
                    presets: THEME_PRESETS.map((p) => ({
                        id: p.id,
                        name: p.name,
                        description: p.description,
                        dark: p.dark === true,
                        palette: p.palette,
                        fonts: p.fonts,
                        layout: p.layout,
                        structure: p.structure,
                    })),
                },
            };
        }
        if (action === "themes" && rest[1] === "preview" && req.method === "GET") {
            const presetId = decodeURIComponent(rest[2] ?? "");
            const preset = resolveThemePreset(presetId)?.preset;
            if (!preset)
                throw new EditorError("KE-NOTFOUND", "That theme was not found.");
            const project = store.project();
            const plan = planTheme(project, store.files(), preset);
            const candidate = themeCandidate(project, store.files(), plan);
            const entry = candidate.project.pages[0] ?? {
                file: candidate.project.entry,
                path: "index.html",
                label: "Home",
            };
            const compiled = compilePage(candidate.project, candidate.files, entry.file, entry.path, "html");
            return {
                status: 200,
                html: rewritePreviewAssets(compiled.html ?? "<p>Preview unavailable.</p>", siteId),
                headers: { "content-type": "text/html; charset=utf-8" },
            };
        }
        if (action === "themes" && rest[1] === "contrast" && req.method === "POST") {
            const body = this.bodyObject(req, ["brand", "accent", "paper", "ink"]);
            const palette = {
                brand: this.str(body.brand, "brand", 40),
                accent: this.str(body.accent, "accent", 40),
                paper: this.str(body.paper, "paper", 40),
                ink: this.str(body.ink, "ink", 40),
            };
            const base = THEME_PRESETS[0];
            const resolved = resolveThemePalette({
                ...palette,
                surface: base.palette.surface,
                muted: base.palette.muted,
            });
            return {
                status: 200,
                json: { ok: true, palette: resolved.palette, pairs: resolved.pairs, notes: resolved.notes },
            };
        }
        if (action === "themes" && rest[1] === "export" && req.method === "GET") {
            const project = store.project();
            const current = project.theme?.id ? resolveThemePreset(project.theme.id)?.preset : undefined;
            const preset = current ?? THEME_PRESETS[0];
            return {
                status: 200,
                json: { ok: true, filename: "kelik-theme.json", manifest: themeManifest(preset) },
            };
        }
        if (action === "themes" && rest[1] === "import" && req.method === "POST") {
            const body = this.bodyObject(req, ["filename", "base64", "manifest"]);
            let manifestInput = body.manifest;
            if (manifestInput === undefined) {
                const filename = this.str(body.filename ?? "", "filename", 200).toLowerCase();
                const bytes = Buffer.from(this.str(body.base64 ?? "", "base64", 4_000_000), "base64");
                if (bytes.length === 0)
                    throw new EditorError("KE-THEME", "That theme file was empty.");
                if (filename.endsWith(".zip")) {
                    manifestInput = themeManifestFromZip(bytes);
                }
                else {
                    try {
                        manifestInput = JSON.parse(bytes.toString("utf8"));
                    }
                    catch {
                        throw new EditorError("KE-THEME", "That theme file was refused: it is not valid JSON. Import a kelik-theme.json or a .zip containing one.");
                    }
                }
            }
            const preset = validateThemeManifest(manifestInput);
            const project = store.project();
            const plan = planTheme(project, store.files(), preset);
            const candidate = themeCandidate(project, store.files(), plan);
            const entry = candidate.project.pages[0];
            const compiled = entry
                ? compilePage(candidate.project, candidate.files, entry.file, entry.path, "html")
                : null;
            return {
                status: 200,
                json: {
                    ok: true,
                    theme: { id: preset.id, name: preset.name, description: preset.description, palette: preset.palette, layout: preset.layout },
                    manifest: themeManifest(preset),
                    notes: plan.notes,
                    previewHtml: compiled ? rewritePreviewAssets(compiled.html ?? "", siteId) : "",
                },
            };
        }
        if (action === "themes" && rest[1] === "apply" && req.method === "POST") {
            const body = this.bodyObject(req, ["presetId", "custom", "imported", "riskConfirmed"]);
            const project = store.project();
            if (body.riskConfirmed !== true) {
                return { status: 200, json: { ok: false, code: "KE-RISK", message: "Risk warning: applying a theme changes the layout, fonts, spacing and colours of every page. Your content stays, the change is a draft until you publish, and History on the Publish screen can roll back. Confirm you understand before applying." } };
            }
            let plan;
            if (body.imported !== undefined) {
                plan = planTheme(project, store.files(), validateThemeManifest(body.imported));
            }
            else if (body.custom !== undefined) {
                const custom = body.custom;
                if (custom === null || typeof custom !== "object" || Array.isArray(custom)) {
                    throw new EditorError("KE-REQUEST", "The custom colours were not understood.");
                }
                const presetId = this.str(body.presetId ?? "editorial", "presetId", 80);
                const preset = resolveThemePreset(presetId)?.preset ?? THEME_PRESETS[0];
                plan = planTheme(project, store.files(), preset, {
                    brand: this.str(custom.brand, "brand", 40),
                    accent: this.str(custom.accent, "accent", 40),
                    paper: this.str(custom.paper, "paper", 40),
                    ink: this.str(custom.ink, "ink", 40),
                });
            }
            else {
                const presetId = this.str(body.presetId, "presetId", 80);
                const resolvedTheme = resolveThemePreset(presetId);
                if (!resolvedTheme)
                    throw new EditorError("KE-NOTFOUND", "That theme was not found.");
                plan = planTheme(project, store.files(), resolvedTheme.preset);
                if (resolvedTheme.migratedFrom) {
                    plan.notes.push(`"${resolvedTheme.migratedFrom}" was a retired colour-only theme; "${resolvedTheme.preset.name}" is its closest layout replacement.`);
                }
            }
            const touched = ["kelik.json", plan.stylesPath, ...Object.keys(plan.layoutSources), ...Object.keys(plan.pageSources)];
            const snapshot = new Map();
            for (const rel of touched)
                snapshot.set(rel, store.files().read(rel));
            const rawConfig = store.files().read("kelik.json");
            if (rawConfig === null)
                throw new EditorError("KE-PROJECT", "kelik.json not found.");
            const config = JSON.parse(rawConfig);
            config.tokens = { ...(config.tokens ?? {}), ...plan.tokens };
            if (plan.setStylesPath)
                config.styles = plan.stylesPath;
            config.theme = { id: plan.presetId, name: plan.presetName, appliedAt: new Date().toISOString() };
            // Customizer / Global Styles follow the new theme (same as
            // hosted Studio): the previous theme's colours/fonts must
            // not stamp back over it on the next customizer save.
            // Identity, custom CSS and uploaded fonts are preserved.
            const siteTools = siteToolsFromConfig(config);
            config.siteTools = {
                ...siteTools,
                globalStyles: themeGlobalStyles(plan.preset, plan.palette, siteTools.globalStyles),
            };
            await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
            if (plan.stylesSource !== null)
                await store.writeSource(plan.stylesPath, plan.stylesSource);
            for (const [rel, content] of Object.entries(plan.layoutSources)) {
                await store.writeSource(rel, content);
            }
            for (const [rel, content] of Object.entries(plan.pageSources)) {
                await store.writeSource(rel, content);
            }
            const result = buildSite(store.project(), store.files());
            if (!result.ok) {
                for (const [rel, content] of snapshot) {
                    if (content === null)
                        await store.deleteSource(rel).catch(() => undefined);
                    else
                        await store.writeSource(rel, content);
                }
                const reasons = result.problems
                    .filter((p) => p.severity === "error")
                    .map((p) => p.plain)
                    .slice(0, 3);
                throw new EditorError("KE-THEME", `The "${plan.presetName}" theme was refused by the safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Your current design is unchanged.`);
            }
            await this.audit(session.username, "theme-apply", `Applied theme "${plan.presetName}"`);
            return {
                status: 200,
                json: { ok: true, draft: true, theme: plan.presetName, notes: plan.notes, pairs: plan.pairs },
            };
        }
        if (action === "posts" && rest[1] === undefined && req.method === "GET") {
            const project = store.project();
            const now = new Date();
            const { posts, problems } = parsePostsFile(store.files().read(POSTS_FILE));
            return {
                status: 200,
                json: {
                    ok: true,
                    blog: project.blog,
                    problems,
                    categories: listCategories(posts),
                    tags: listTags(posts),
                    schedule: scheduleReport(posts, now),
                    counts: postDisplayCounts(posts, now),
                    posts: posts.map((p) => ({ ...p, displayStatus: displayStatus(p, now), path: postPath(p) })),
                },
            };
        }
        if (action === "blog" && rest[1] === "enable" && req.method === "POST") {
            const body = this.bodyObject(req, ["title", "description", "author", "siteUrl"]);
            const title = this.str(body.title ?? "News & tips", "title", 120).trim();
            if (title === "")
                throw new EditorError("KE-BLOG", "Give the blog a title.");
            const rawConfig = store.files().read("kelik.json");
            if (rawConfig === null)
                throw new EditorError("KE-PROJECT", "kelik.json not found.");
            const config = JSON.parse(rawConfig);
            const blog = { title, path: "blog.html" };
            const description = typeof body.description === "string" ? body.description.trim() : "";
            const author = typeof body.author === "string" ? body.author.trim() : "";
            const siteUrl = typeof body.siteUrl === "string" ? body.siteUrl.trim() : "";
            if (description)
                blog.description = this.str(description, "description", 300);
            if (author)
                blog.author = this.str(author, "author", 120);
            if (siteUrl) {
                if (!/^https:\/\/[^\s"<>]+$/i.test(siteUrl)) {
                    throw new EditorError("KE-BLOG", "The site address must start with https:// (for example https://example.co.uk).");
                }
                blog.siteUrl = siteUrl.replace(/\/+$/, "");
            }
            config.blog = blog;
            await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
            if (store.files().read(POSTS_FILE) === null) {
                await store.writeSource(POSTS_FILE, serialisePosts([]));
            }
            await this.audit(session.username, "blog-enable", `Blog enabled ("${title}")`);
            return { status: 200, json: { ok: true, draft: true, blog } };
        }
        if (action === "posts" && rest[1] === "save" && req.method === "POST") {
            const body = this.bodyObject(req, [
                "originalSlug", "slug", "title", "body", "excerpt", "cover", "coverAlt",
                "categories", "tags", "author", "status", "publishAt", "seoTitle", "seoDescription", "featured",
                "trashedAt",
            ]);
            if (store.project().blog === null) {
                throw new EditorError("KE-BLOG", "Turn the blog on first (Posts → Start your blog).");
            }
            const actor = await this.requireAnyCapability(store, session, ["edit_posts", "edit_own_posts"]);
            const { posts } = parsePostsFile(store.files().read(POSTS_FILE));
            const post = validatePostForSave(body, posts, new Date());
            if (post.status === "published" && !roleCan(actor.role, "publish_posts")) {
                throw new EditorError("KE-FORBIDDEN", "Your role can write posts for review but cannot publish. Save it as a draft.");
            }
            if (!roleCan(actor.role, "edit_posts") && post.author !== "" &&
                post.author.toLowerCase() !== actor.username.toLowerCase() &&
                post.author.toLowerCase() !== (actor.displayName ?? "").toLowerCase()) {
                throw new EditorError("KE-FORBIDDEN", "Your role can only edit your own posts.");
            }
            const originalSlug = typeof body.originalSlug === "string" ? body.originalSlug.trim() : "";
            const next = posts.filter((p) => p.slug !== post.slug && p.slug !== originalSlug);
            next.push(post);
            await store.writeSource(POSTS_FILE, serialisePosts(next));
            const revisions = parseRevisionsFile(store.files().read(REVISIONS_FILE)).revisions;
            await store.writeSource(REVISIONS_FILE, serialiseRevisions(addPostRevision(revisions, post, session.username, new Date(this.now()))));
            await this.audit(session.username, "post-save", `Saved post "${post.title}" (${displayStatus(post, new Date())})`);
            return {
                status: 200,
                json: { ok: true, draft: true, post: { ...post, displayStatus: displayStatus(post, new Date()), path: postPath(post) } },
            };
        }
        if (action === "posts" && (rest[1] === "trash" || rest[1] === "restore" || rest[1] === "delete") && req.method === "POST") {
            await this.requireAnyCapability(store, session, ["edit_posts"]);
            const body = this.bodyObject(req, ["slug"]);
            const slug = this.str(body.slug, "slug", 120);
            const { posts } = parsePostsFile(store.files().read(POSTS_FILE));
            const target = posts.find((p) => p.slug === slug);
            if (!target)
                throw new EditorError("KE-NOTFOUND", "That post was not found.");
            const now = new Date(this.now());
            if (rest[1] === "trash") {
                const next = movePostToTrash(posts, slug, now);
                await store.writeSource(POSTS_FILE, serialisePosts(next));
                await this.audit(session.username, "post-trash", `Moved post "${target.title}" to Trash`);
                const post = next.find((p) => p.slug === slug);
                return {
                    status: 200,
                    json: {
                        ok: true, draft: true,
                        post: { ...post, displayStatus: displayStatus(post, now), path: postPath(post) },
                        counts: postDisplayCounts(next, now),
                    },
                };
            }
            if (rest[1] === "restore") {
                const next = restoreTrashedPost(posts, slug, now);
                await store.writeSource(POSTS_FILE, serialisePosts(next));
                await this.audit(session.username, "post-restore", `Restored post "${target.title}" from Trash to Drafts`);
                const post = next.find((p) => p.slug === slug);
                return {
                    status: 200,
                    json: {
                        ok: true, draft: true,
                        post: { ...post, displayStatus: displayStatus(post, now), path: postPath(post) },
                        counts: postDisplayCounts(next, now),
                    },
                };
            }
            // Delete for good: two-step — only from Trash (the model
            // refuses otherwise, so a live/draft post can never be
            // permanently deleted in one call).
            const next = deleteTrashedPost(posts, slug);
            await store.writeSource(POSTS_FILE, serialisePosts(next));
            await this.audit(session.username, "post-delete", `Deleted post "${target.title}" for good from Trash`);
            return {
                status: 200,
                json: { ok: true, draft: true, deleted: slug, counts: postDisplayCounts(next, now) },
            };
        }
        if (action === "posts" && rest[1] === "empty-trash" && req.method === "POST") {
            await this.requireAnyCapability(store, session, ["edit_posts"]);
            this.bodyObject(req, []);
            const { posts } = parsePostsFile(store.files().read(POSTS_FILE));
            const { posts: next, removed } = emptyPostTrash(posts);
            await store.writeSource(POSTS_FILE, serialisePosts(next));
            await this.audit(session.username, "post-empty-trash", `Deleted ${removed} trashed post(s) for good`);
            return {
                status: 200,
                json: { ok: true, draft: true, removed, counts: postDisplayCounts(next, new Date(this.now())) },
            };
        }
        if (action === "media" && rest[1] === undefined && req.method === "GET") {
            const media = listMedia(store);
            return { status: 200, json: { ok: true, media, folders: listMediaFolders(store), summary: mediaSummary(media) } };
        }
        if (action === "media" && rest[1] === "search" && req.method === "POST") {
            const body = this.bodyObject(req, ["query", "folder", "kind", "missingAltOnly", "unusedOnly", "sort"]);
            const media = searchMedia(listMedia(store), {
                query: typeof body.query === "string" ? this.str(body.query, "query", 200) : undefined,
                folder: typeof body.folder === "string" ? body.folder : undefined,
                kind: typeof body.kind === "string" ? body.kind : undefined,
                missingAltOnly: body.missingAltOnly === true,
                unusedOnly: body.unusedOnly === true,
                sort: (["newest", "oldest", "name", "largest", "smallest"].includes(body.sort)
                    ? body.sort
                    : "newest"),
            });
            return { status: 200, json: { ok: true, media, summary: mediaSummary(media) } };
        }
        if (action === "media" && rest[1] === "bulk-alt" && req.method === "POST") {
            await this.requireAnyCapability(store, session, ["manage_media"]);
            const body = this.bodyObject(req, ["paths", "alt", "updates"]);
            let updates;
            if (Array.isArray(body.updates)) {
                updates = body.updates.slice(0, 500).map((raw) => {
                    const r = raw;
                    return { path: safeRelPath(this.str(r?.path, "path", 300)), alt: this.str(r?.alt, "alt", 500) };
                });
            }
            else if (Array.isArray(body.paths)) {
                const alt = this.str(body.alt, "alt", 500);
                updates = body.paths.slice(0, 500).map((path) => ({ path: safeRelPath(this.str(path, "path", 300)), alt }));
            }
            else {
                throw new EditorError("KE-REQUEST", "Pick photos and give the alt text.");
            }
            const changed = await bulkSetMediaAlt(store, updates);
            await this.audit(session.username, "media-bulk-alt", `Alt text set on ${changed} photo(s)`);
            return { status: 200, json: { ok: true, draft: true, changed } };
        }
        if (action === "media" && rest[1] === "folder" && rest[2] === undefined && req.method === "POST") {
            const body = this.bodyObject(req, ["paths", "folder"]);
            if (!Array.isArray(body.paths))
                throw new EditorError("KE-REQUEST", "Pick photos first.");
            const paths = body.paths.slice(0, 500).map((path) => safeRelPath(this.str(path, "path", 300)));
            const folder = this.str(body.folder ?? "", "folder", 80);
            const changed = await setMediaFolder(store, paths, folder);
            await this.audit(session.username, "media-folder", `${changed} photo(s) moved to folder "${folder || "(unfiled)"}"`);
            return { status: 200, json: { ok: true, draft: true, changed, folders: listMediaFolders(store) } };
        }
        if (action === "media" && rest[1] === "folder" && rest[2] === "rename" && req.method === "POST") {
            const body = this.bodyObject(req, ["from", "to"]);
            const changed = await renameMediaFolder(store, this.str(body.from, "from", 80), this.str(body.to ?? "", "to", 80));
            await this.audit(session.username, "media-folder-rename", `Folder renamed (${changed} photo(s))`);
            return { status: 200, json: { ok: true, draft: true, changed, folders: listMediaFolders(store) } };
        }
        if (action === "media" && rest[1] === "upload" && req.method === "POST") {
            await this.requireAnyCapability(store, session, ["upload_media", "manage_media"]);
            if (!req.rawBody || req.rawBody.length === 0) {
                throw new EditorError("KE-MEDIA", "No image was received.");
            }
            const alt = typeof req.headers["x-kelik-alt"] === "string" ? req.headers["x-kelik-alt"].slice(0, 500) : "";
            const entry = await uploadMedia(store, req.rawBody, alt);
            await this.audit(session.username, "media-upload", `Uploaded ${entry.path} (${entry.width}×${entry.height})`);
            return { status: 200, json: { ok: true, draft: true, media: entry } };
        }
        if (action === "fonts" && rest[1] === "upload" && req.method === "POST") {
            await this.requireAnyCapability(store, session, ["manage_settings"]);
            if (!req.rawBody || req.rawBody.length === 0) {
                throw new EditorError("KE-FONT", "No font file was received.");
            }
            const header = (name) => typeof req.headers[name] === "string" ? req.headers[name] : "";
            let filename = header("x-kelik-filename");
            try {
                filename = decodeURIComponent(filename);
            }
            catch { /* keep raw */ }
            const weightRaw = header("x-kelik-font-weight");
            let upload;
            try {
                upload = inspectFontUpload(filename, req.rawBody, {
                    family: header("x-kelik-font-family") || undefined,
                    weight: weightRaw ? Number(weightRaw) : undefined,
                    style: header("x-kelik-font-style") === "italic" ? "italic" : undefined,
                });
            }
            catch (err) {
                throw new EditorError("KE-FONT", err instanceof Error ? err.message : "That font file was refused.");
            }
            await store.writeAsset(upload.path, req.rawBody);
            await this.audit(session.username, "font-upload", `Uploaded custom font ${upload.family} ${upload.weight} (${upload.path})`);
            return { status: 200, json: { ok: true, draft: true, font: upload } };
        }
        if (action === "fonts" && rest[1] === "delete" && req.method === "POST") {
            await this.requireAnyCapability(store, session, ["manage_settings"]);
            const body = this.bodyObject(req, ["path"]);
            const relPath = safeRelPath(this.str(body.path, "path", 300));
            if (!/^fonts\/[a-z0-9][a-z0-9-]*\.(woff2|woff|ttf|otf)$/.test(relPath)) {
                throw new EditorError("KE-FONT", "That is not an uploaded custom font file.");
            }
            await store.deleteAsset(relPath);
            await this.audit(session.username, "font-delete", `Deleted custom font file ${relPath}`);
            return { status: 200, json: { ok: true, draft: true, deleted: relPath } };
        }
        if (action === "media" && rest[1] === "replace" && req.method === "POST") {
            if (!req.rawBody || req.rawBody.length === 0) {
                throw new EditorError("KE-MEDIA", "No image was received.");
            }
            const relPath = safeRelPath(typeof req.headers["x-kelik-path"] === "string" ? req.headers["x-kelik-path"] : "");
            const entry = await replaceMedia(store, relPath, req.rawBody);
            await this.audit(session.username, "media-replace", `Replaced ${entry.path} (${entry.width}×${entry.height})`);
            return { status: 200, json: { ok: true, draft: true, media: entry } };
        }
        if (action === "media" && rest[1] === "alt" && req.method === "POST") {
            const body = this.bodyObject(req, ["path", "alt"]);
            const relPath = safeRelPath(this.str(body.path, "path", 300));
            await setMediaAlt(store, relPath, this.str(body.alt, "alt", 500));
            await this.audit(session.username, "media-alt", `Set alt text for ${relPath}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (action === "media" && rest[1] === "delete" && req.method === "POST") {
            await this.requireAnyCapability(store, session, ["manage_media"]);
            const body = this.bodyObject(req, ["path", "force"]);
            const relPath = safeRelPath(this.str(body.path, "path", 300));
            const force = body.force === true;
            const { deleted } = await deleteMedia(store, relPath, force);
            await this.audit(session.username, "media-delete", `Deleted ${relPath} (${deleted.length} file(s))`);
            return { status: 200, json: { ok: true, draft: true, deleted } };
        }
        if (action === "extensions" && rest[1] === undefined && req.method === "GET") {
            return { status: 200, json: { ok: true, extensions: listExtensions(store) } };
        }
        if (action === "extensions" && rest[1] === "install" && req.method === "POST") {
            const body = this.bodyObject(req, ["name"]);
            const info = await installExtension(store, this.str(body.name, "name", 80));
            await this.audit(session.username, "extension-install", `Installed "${info.name}" v${info.version}`);
            return { status: 200, json: { ok: true, draft: true, extension: info } };
        }
        if (action === "extensions" && rest[1] === "uninstall" && req.method === "POST") {
            const body = this.bodyObject(req, ["name", "force"]);
            const name = this.str(body.name, "name", 80);
            await uninstallExtension(store, name, body.force === true);
            await this.audit(session.username, "extension-uninstall", `Uninstalled "${name}"`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (action === "extensions" && rest[1] === "settings" && req.method === "POST") {
            const body = this.bodyObject(req, ["name", "values"]);
            const name = this.str(body.name, "name", 80);
            const rawValues = body.values;
            if (rawValues === null || typeof rawValues !== "object" || Array.isArray(rawValues)) {
                throw new EditorError("KE-REQUEST", "The settings were not understood.");
            }
            const values = {};
            for (const [key, value] of Object.entries(rawValues)) {
                values[key] = this.str(value, key, 1000);
            }
            const info = await applyExtensionSettings(store, name, values);
            await this.audit(session.username, "extension-settings", `Updated settings for "${name}"`);
            return { status: 200, json: { ok: true, draft: true, extension: info } };
        }
        if (action === "extensions" && rest[1] === "insert" && req.method === "POST") {
            const body = this.bodyObject(req, ["name", "file"]);
            const name = this.str(body.name, "name", 80);
            const file = safeRelPath(this.str(body.file, "file", 300));
            await insertExtension(store, name, file);
            await this.audit(session.username, "extension-insert", `Added "${name}" to ${file}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        /* Community plugins (spec 3.15): inspect → approve → install. */
        if (action === "plugins" && rest[1] === undefined && req.method === "GET") {
            const gallery = await pluginGallery(store);
            return {
                status: 200,
                json: { ok: true, installed: listPlugins(store), gallery: gallery.entries, cached: gallery.cached, problems: gallery.problems },
            };
        }
        if (action === "plugins" && rest[1] === "inspect" && req.method === "POST") {
            if (!req.rawBody || req.rawBody.length === 0) {
                throw new EditorError("KE-PLUGIN", "No extension package was received. Upload the .zip from kelik extension pack.");
            }
            const { inspection, problems } = inspectPluginZip(store, req.rawBody);
            if (inspection === null)
                return { status: 200, json: { ok: false, problems } };
            return { status: 200, json: { ok: true, inspection } };
        }
        if (action === "plugins" && rest[1] === "inspect-registry" && req.method === "POST") {
            const body = this.bodyObject(req, ["name"]);
            const inspection = await inspectPluginFromRegistry(store, this.str(body.name, "name", 80));
            return { status: 200, json: { ok: true, inspection } };
        }
        if (action === "plugins" && rest[1] === "install" && req.method === "POST") {
            if (!req.rawBody || req.rawBody.length === 0) {
                throw new EditorError("KE-PLUGIN", "No extension package was received. Upload the .zip from kelik extension pack.");
            }
            const approved = req.headers["x-kelik-approved"] === "true";
            const communityAck = req.headers["x-kelik-community-ack"] === "true";
            const info = await installPluginZip(store, req.rawBody, { approved, communityAck });
            await this.audit(session.username, "plugin-install", `Installed plugin "${info.name}" v${info.version} (hash ${info.hash.slice(0, 12)})`);
            return { status: 200, json: { ok: true, draft: true, plugin: info } };
        }
        if (action === "plugins" && rest[1] === "install-registry" && req.method === "POST") {
            const body = this.bodyObject(req, ["name", "approved", "communityAck"]);
            const name = this.str(body.name, "name", 80);
            const info = await installPluginFromRegistry(store, name, {
                approved: body.approved === true,
                communityAck: body.communityAck === true,
            });
            await this.audit(session.username, "plugin-install", `Installed plugin "${info.name}" v${info.version} from the registry (hash ${info.hash.slice(0, 12)})`);
            return { status: 200, json: { ok: true, draft: true, plugin: info } };
        }
        if (action === "plugins" && rest[1] === "uninstall" && req.method === "POST") {
            const body = this.bodyObject(req, ["name", "force", "deleteData"]);
            const name = this.str(body.name, "name", 80);
            await uninstallPlugin(store, name, { force: body.force === true, deleteData: body.deleteData === true });
            await this.audit(session.username, "plugin-uninstall", `Uninstalled plugin "${name}"${body.deleteData === true ? " (data deleted)" : ""}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (action === "plugins" && rest[1] === "settings" && req.method === "POST") {
            const body = this.bodyObject(req, ["name", "values"]);
            const name = this.str(body.name, "name", 80);
            const rawValues = body.values;
            if (rawValues === null || typeof rawValues !== "object" || Array.isArray(rawValues)) {
                throw new EditorError("KE-REQUEST", "The settings were not understood.");
            }
            const values = {};
            for (const [key, value] of Object.entries(rawValues)) {
                values[key] = this.str(value, key, 1000);
            }
            const info = await applyPluginSettings(store, name, values);
            await this.audit(session.username, "plugin-settings", `Updated settings for plugin "${name}"`);
            return { status: 200, json: { ok: true, draft: true, plugin: info } };
        }
        if (action === "plugins" && rest[1] === "insert" && req.method === "POST") {
            const body = this.bodyObject(req, ["name", "component", "file"]);
            const name = this.str(body.name, "name", 80);
            const component = this.str(body.component, "component", 80);
            const file = safeRelPath(this.str(body.file, "file", 300));
            await insertPluginComponent(store, name, component, file);
            await this.audit(session.username, "plugin-insert", `Added plugin "${name}" (${component}) to ${file}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (action === "builder") {
            return this.builderRoutes(req, store, session, rest.slice(1));
        }
        if (action === "parity") {
            return this.parityRoutes(req, store, session, rest.slice(1));
        }
        if (action === "shop") {
            return this.shopRoutes(req, store, session, rest.slice(1));
        }
        if (action === "menus" && rest[1] === undefined && req.method === "GET") {
            return { status: 200, json: { ok: true, menus: getMenus(store) } };
        }
        if (action === "menus" && rest[1] === "apply" && req.method === "POST") {
            const body = this.bodyObject(req, ["items"]);
            if (!Array.isArray(body.items) || body.items.length > 100) {
                throw new EditorError("KE-REQUEST", "The menu was not understood.");
            }
            const items = body.items.map((raw) => {
                if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
                    throw new EditorError("KE-REQUEST", "The menu was not understood.");
                }
                const r = raw;
                return {
                    file: safeRelPath(this.str(r.file, "file", 300)),
                    label: this.str(r.label, "label", 60),
                    inMenu: r.inMenu !== false,
                };
            });
            const menus = await applyMenus(store, items);
            await this.audit(session.username, "menu-apply", `Menu updated (${items.length} page(s))`);
            return { status: 200, json: { ok: true, draft: true, menus } };
        }
        if (action === "menus" && rest[1] === "add" && req.method === "POST") {
            const body = this.bodyObject(req, ["title", "slug", "duplicateOf", "inMenu"]);
            const menus = await addPage(store, {
                title: this.str(body.title, "title", 120),
                slug: body.slug === undefined ? undefined : this.str(body.slug, "slug", 80),
                duplicateOf: body.duplicateOf === undefined || body.duplicateOf === ""
                    ? undefined
                    : safeRelPath(this.str(body.duplicateOf, "duplicateOf", 300)),
                inMenu: body.inMenu !== false,
            });
            await this.audit(session.username, "page-add", `Page added (${menus.length} page(s) now)`);
            return { status: 200, json: { ok: true, draft: true, menus } };
        }
        if (action === "menus" && rest[1] === "delete" && req.method === "POST") {
            const body = this.bodyObject(req, ["file"]);
            const file = safeRelPath(this.str(body.file, "file", 300));
            const menus = await deletePage(store, file);
            await this.audit(session.username, "page-delete", `Page deleted: ${file}`);
            return { status: 200, json: { ok: true, draft: true, menus } };
        }
        if (action === "site-tools" && rest[1] === undefined && req.method === "GET") {
            return { status: 200, json: { ok: true, siteTools: getSiteTools(store) } };
        }
        if (action === "site-tools" && rest[1] === "apply" && req.method === "POST") {
            const body = this.bodyObject(req, ["state", "action", "riskConfirmed"]);
            const state = parseSiteTools(body.state);
            // Risk gate: hiding the site from search can remove it
            // from results — confirm in plain English first.
            const wasHidden = getSiteTools(store).state.settings.hideFromSearch;
            if (state.settings.hideFromSearch && !wasHidden && body.riskConfirmed !== true) {
                return { status: 200, json: { ok: false, code: "KE-RISK", message: "Risk warning: hiding this site from search engines asks them to remove every page from search results. Visitors with the address can still open it, but new customers will not find it. Confirm you understand before saving." } };
            }
            const rawAction = (body.action ?? { kind: "apply" });
            const kind = typeof rawAction.kind === "string" ? rawAction.kind : "apply";
            const file = typeof rawAction.file === "string" && rawAction.file !== ""
                ? safeRelPath(this.str(rawAction.file, "file", 300)) : "";
            const index = typeof rawAction.atIndex === "number" ? Math.max(0, Math.floor(rawAction.atIndex))
                : typeof rawAction.sectionIndex === "number" ? Math.max(0, Math.floor(rawAction.sectionIndex)) : 0;
            let siteAction = { kind: "apply" };
            if (kind === "insert-pattern") {
                siteAction = { kind, patternId: this.str(rawAction.patternId, "patternId", 120), file, atIndex: index };
            }
            else if (kind === "save-section-pattern") {
                siteAction = { kind, file, sectionIndex: index, name: this.str(rawAction.name, "name", 120) };
            }
            else if (kind === "insert-synced") {
                siteAction = { kind, blockId: this.str(rawAction.blockId, "blockId", 120), file, atIndex: index };
            }
            else if (kind === "convert-section-synced") {
                siteAction = { kind, file, sectionIndex: index, name: this.str(rawAction.name, "name", 120) };
            }
            else if (kind === "delete-synced") {
                siteAction = { kind, blockId: this.str(rawAction.blockId, "blockId", 120), mode: rawAction.mode === "remove" ? "remove" : "detach" };
            }
            else if (kind === "rename-page") {
                siteAction = { kind, file, slug: this.str(rawAction.slug, "slug", 120) };
            }
            else if (kind !== "apply") {
                throw new EditorError("KE-REQUEST", "That site-tools action was not understood.");
            }
            const view = await applySiteTools(store, state, siteAction);
            await this.audit(session.username, "site-tools", `Site tools updated (${kind})`);
            return { status: 200, json: { ok: true, draft: true, siteTools: view, notes: view.notes } };
        }
        if (action === "head-footer" && rest[1] === undefined && req.method === "GET") {
            return { status: 200, json: { ok: true, headFooter: getHeadFooter(store) } };
        }
        if (action === "head-footer" && rest[1] === "apply" && req.method === "POST") {
            const body = this.bodyObject(req, ["scope", "file", "data", "riskConfirmed"]);
            const scope = body.scope === "page" ? "page" : "site";
            const file = body.file === undefined || body.file === "" ? undefined : safeRelPath(this.str(body.file, "file", 300));
            const raw = body.data;
            if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
                throw new EditorError("KE-REQUEST", "The head/footer entries were not understood.");
            }
            const rows = (value, fields) => {
                if (!Array.isArray(value) || value.length > 60)
                    throw new EditorError("KE-REQUEST", "The head/footer entries were not understood.");
                return value.map((item) => {
                    if (item === null || typeof item !== "object" || Array.isArray(item)) {
                        throw new EditorError("KE-REQUEST", "The head/footer entries were not understood.");
                    }
                    const r = item;
                    const out = {};
                    for (const f of fields)
                        out[f] = r[f] === undefined ? "" : this.str(r[f], f, 600);
                    return out;
                });
            };
            const data = {
                links: rows(raw.links ?? [], ["rel", "href", "type"]).map((r) => ({ rel: r.rel, href: r.href, type: r.type })),
                meta: rows(raw.meta ?? [], ["kind", "key", "content"]).map((r) => ({
                    kind: r.kind === "property" ? "property" : "name",
                    key: r.key,
                    content: r.content,
                })),
                footerLinks: rows(raw.footerLinks ?? [], ["label", "href"]).map((r) => ({ label: r.label, href: r.href })),
                footerText: Array.isArray(raw.footerText) && raw.footerText.length <= 60
                    ? raw.footerText.map((t) => this.str(t, "footerText", 400))
                    : (() => { throw new EditorError("KE-REQUEST", "The head/footer entries were not understood."); })(),
            };
            // Risk gate (spec 3.20.4): verification/canonical/robots
            // changes can break search ownership or indexing.
            const risky = data.links.some((l) => l.rel.trim().toLowerCase() === "canonical") ||
                data.meta.some((m) => /verification|robots/i.test(m.key));
            if (risky && body.riskConfirmed !== true) {
                return { status: 200, json: { ok: false, code: "KE-RISK", message: "Risk warning: verification, canonical and robots tags control how search engines see this site. A wrong value can remove pages from search results or break site ownership verification. Double-check every value, then confirm you understand before saving." } };
            }
            const headFooter = await applyHeadFooter(store, { scope, file }, data);
            await this.audit(session.username, "head-footer", `Head & footer updated (${scope}${file ? ` ${file}` : ""})`);
            return { status: 200, json: { ok: true, draft: true, headFooter } };
        }
        if (action === "header-footer-library" && rest[1] === undefined && req.method === "GET") {
            return { status: 200, json: { ok: true, library: getHeaderFooterLibrary(store) } };
        }
        if (action === "header-footer-library" && rest[1] === "assign" && req.method === "POST") {
            const body = this.bodyObject(req, ["file", "layout"]);
            const file = this.str(body.file ?? "", "file", 300);
            const layout = body.layout === null || body.layout === undefined
                ? null
                : this.str(body.layout, "layout", 100);
            const library = await assignHeaderFooterToPage(store, file, layout);
            await this.audit(session.username, "header-footer-library", `Page ${file} assigned header/footer ${layout ?? "default"}`);
            return { status: 200, json: { ok: true, draft: true, library } };
        }
        if (action === "header-footer-design" && rest[1] === "apply" && req.method === "POST") {
            const body = this.bodyObject(req, ["design", "name"]);
            const raw = body.design;
            if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
                throw new EditorError("KE-REQUEST", "The header/footer design was not understood.");
            }
            const kinds = ["logo", "menu", "search", "cart", "social", "button", "text", "image", "heading", "link", "phone", "email", "divider", "spacer", "copyright"];
            const parseColumns = (value) => {
                if (!Array.isArray(value) || value.length > 4) {
                    throw new EditorError("KE-REQUEST", "The header/footer design was not understood.");
                }
                return value.map((col, ci) => {
                    const c = col;
                    const items = Array.isArray(c?.items) ? c.items : [];
                    if (items.length > 12)
                        throw new EditorError("KE-REQUEST", "Too many items in one column.");
                    return {
                        id: `col-${ci}`,
                        className: this.str(c?.className ?? "", "className", 200),
                        htmlId: this.str(c?.htmlId ?? "", "htmlId", 100),
                        customCss: this.str(c?.customCss ?? "", "customCss", 2000),
                        items: items.map((it, ii) => {
                            const r = it;
                            const kind = kinds.includes(r?.kind) ? r.kind : "text";
                            return {
                                id: `item-${ci}-${ii}`,
                                kind,
                                text: this.str(r?.text ?? "", "text", 300),
                                url: this.str(r?.url ?? "", "url", 600),
                                src: this.str(r?.src ?? "", "src", 600),
                                alt: this.str(r?.alt ?? "", "alt", 300),
                                className: this.str(r?.className ?? "", "className", 200),
                                htmlId: this.str(r?.htmlId ?? "", "htmlId", 100),
                                customCss: this.str(r?.customCss ?? "", "customCss", 2000),
                            };
                        }),
                    };
                });
            };
            const header = (raw.header ?? {});
            const footer = (raw.footer ?? {});
            const design = {
                version: 1,
                header: {
                    columns: parseColumns(header.columns ?? []),
                    sticky: header.sticky === true,
                    transparent: header.transparent === true,
                    background: this.str(header.background ?? "", "background", 60),
                    color: this.str(header.color ?? "", "color", 60),
                    padding: this.str(header.padding ?? "", "padding", 60),
                    hamburgerBreakpoint: typeof header.hamburgerBreakpoint === "number" ? header.hamburgerBreakpoint : 760,
                    hamburgerSide: header.hamburgerSide === "left" ? "left" : "right",
                    hamburgerLabel: this.str(header.hamburgerLabel ?? "Menu", "hamburgerLabel", 60),
                },
                footer: {
                    columns: parseColumns(footer.columns ?? []),
                    background: this.str(footer.background ?? "", "background", 60),
                    color: this.str(footer.color ?? "", "color", 60),
                    padding: this.str(footer.padding ?? "", "padding", 60),
                    bottomText: this.str(footer.bottomText ?? "", "bottomText", 300),
                },
            };
            const saved = await applyNamedHeaderFooterDesignToStore(store, design, this.str(body.name ?? "main", "name", 100));
            await this.audit(session.username, "header-footer-design", `Custom header/footer design saved (${saved.file})`);
            return { status: 200, json: { ok: true, draft: true, file: saved.file, name: saved.name } };
        }
        if (action === "badge" && rest[1] === undefined && req.method === "GET") {
            return { status: 200, json: { ok: true, badge: getBadge(store) } };
        }
        if (action === "badge" && rest[1] === "apply" && req.method === "POST") {
            const body = this.bodyObject(req, ["on"]);
            if (typeof body.on !== "boolean")
                throw new EditorError("KE-REQUEST", "The badge setting was not understood.");
            const badge = await applyBadge(store, body.on);
            await this.audit(session.username, "badge", `Verified badge ${body.on ? "shown" : "hidden"} on every page`);
            return { status: 200, json: { ok: true, draft: true, badge } };
        }
        if (action === "posts" && rest[1] !== undefined) {
            return this.postsDepthRoutes(req, store, session, rest.slice(1));
        }
        if (action === "comments") {
            return this.commentsRoutes(req, store, session, rest.slice(1));
        }
        if (action === "users") {
            return this.usersRoutes(req, store, session, rest.slice(1));
        }
        if (action === "transfer") {
            return this.transferRoutes(req, store, session, rest.slice(1));
        }
        if (action === "inbox") {
            return this.inboxRoutes(req, store, session, rest.slice(1));
        }
        if (action === "database") {
            return this.databaseRoutes(req, store, session, rest.slice(1));
        }
        if (action === "live-api") {
            return this.liveApiRoutes(req, store, session, rest.slice(1));
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /* ---------------- parity depth: posts/comments/users/transfer ----------------
     * Shared models live in src/studio/{posts-depth,comments,users,
     * site-transfer}.ts so both Studios behave identically. Accounts
     * stay in this website's own selected database (or the labelled
     * local-only store); capability checks use the signed-in user's
     * account role when one exists, else the workspace owner. */
    tokenHash(token) {
        return createHash("sha256").update(token).digest("hex");
    }
    newToken() {
        return randomBytes(32).toString("base64url");
    }
    async readStudioAccounts(store) {
        const backend = this.currentBackend(store);
        const project = store.project();
        if (backend === "mysql" || backend === "postgres") {
            const creds = await this.dbCredentials(store);
            if (!creds?.sql)
                throw new EditorError("KE-DB", "No saved database connection. Run the database installation first, then create the owner login.");
            const executor = await this.sqlFactory()(backend, creds.sql);
            try {
                return await sqlReadStudioLogins(executor, backend, creds.sql.tablePrefix);
            }
            finally {
                await executor.close().catch(() => undefined);
            }
        }
        if (backend === "supabase") {
            const creds = await this.dbCredentials(store);
            const url = project.database?.url ?? project.live?.url ?? project.supabase?.url;
            const key = creds?.supabaseServiceKey ?? process.env.KELIK_SUPABASE_SERVICE_KEY;
            if (!url || !key)
                throw new EditorError("KE-DB", "Supabase service key is not saved on this server, so Studio logins cannot be read from your database yet.");
            const fetchFn = this.ctx.fetchFn ?? fetch;
            const res = await fetchFn(`${url.replace(/\/+$/, "")}/rest/v1/${studioLoginsTableName("kelik_")}?select=*&order=created_at.asc`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
            if (!res.ok)
                throw new EditorError("KE-DB", "The studio_logins table is not ready in Supabase yet. Create it with the SQL Studio shows, keep Row Level Security on, then try again.");
            const rows = (await res.json());
            return rows.map((r) => ({
                username: String(r.username),
                role: isStudioRole(r.role) ? r.role : "subscriber",
                status: r.status === "invited" || r.status === "disabled" ? r.status : "active",
                email: r.email ? String(r.email) : undefined,
                displayName: r.display_name ? String(r.display_name) : undefined,
                inviteTokenHash: r.invite_token_hash ? String(r.invite_token_hash) : undefined,
                inviteExpiresAt: r.invite_expires_at ? String(r.invite_expires_at) : undefined,
                resetTokenHash: r.reset_token_hash ? String(r.reset_token_hash) : undefined,
                resetExpiresAt: r.reset_expires_at ? String(r.reset_expires_at) : undefined,
                invitedBy: r.invited_by ? String(r.invited_by) : undefined,
                hash: String(r.password_hash), salt: String(r.password_salt),
                totpSecret: String(r.totp_secret), lastTotpStep: Number(r.last_totp_step ?? -1),
                recoveryHash: r.recovery_hash ? String(r.recovery_hash) : undefined,
                recoverySalt: r.recovery_salt ? String(r.recovery_salt) : undefined,
                recoveryUsedAt: r.recovery_used_at ? String(r.recovery_used_at) : undefined,
                createdAt: String(r.created_at), passwordChangedAt: String(r.password_changed_at),
            }));
        }
        return store.getLocalStudioLogins ? store.getLocalStudioLogins() : [];
    }
    async writeStudioAccount(store, account, all) {
        const backend = this.currentBackend(store);
        const project = store.project();
        if (backend === "mysql" || backend === "postgres") {
            const creds = await this.dbCredentials(store);
            if (!creds?.sql)
                throw new EditorError("KE-DB", "No saved database connection. Run the database installation first.");
            const executor = await this.sqlFactory()(backend, creds.sql);
            try {
                await sqlWriteStudioLogin(executor, backend, creds.sql.tablePrefix, account);
            }
            finally {
                await executor.close().catch(() => undefined);
            }
            return;
        }
        if (backend === "supabase") {
            const creds = await this.dbCredentials(store);
            const url = project.database?.url ?? project.live?.url ?? project.supabase?.url;
            const key = creds?.supabaseServiceKey ?? process.env.KELIK_SUPABASE_SERVICE_KEY;
            if (!url || !key)
                throw new EditorError("KE-DB", "Supabase service key is not saved on this server.");
            const fetchFn = this.ctx.fetchFn ?? fetch;
            const res = await fetchFn(`${url.replace(/\/+$/, "")}/rest/v1/${studioLoginsTableName("kelik_")}`, {
                method: "POST",
                headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", Prefer: "resolution=merge-duplicates" },
                body: JSON.stringify({
                    username: account.username, role: account.role, status: account.status ?? "active",
                    email: account.email ?? null, display_name: account.displayName ?? null,
                    invite_token_hash: account.inviteTokenHash ?? null, invite_expires_at: account.inviteExpiresAt ?? null,
                    reset_token_hash: account.resetTokenHash ?? null, reset_expires_at: account.resetExpiresAt ?? null,
                    invited_by: account.invitedBy ?? null,
                    password_hash: account.hash, password_salt: account.salt, totp_secret: account.totpSecret,
                    last_totp_step: account.lastTotpStep, recovery_hash: account.recoveryHash ?? null,
                    recovery_salt: account.recoverySalt ?? null, recovery_used_at: account.recoveryUsedAt ?? null,
                    created_at: account.createdAt, password_changed_at: account.passwordChangedAt,
                }),
            });
            if (!res.ok)
                throw new EditorError("KE-DB", "Supabase refused the login write. If this table was created before roles/invites, re-run the auto-table SQL Studio shows (it only adds columns), then try again.");
            return;
        }
        if (!store.setLocalStudioLogins)
            throw new EditorError("KE-DB", "This Studio cannot store local-only logins.");
        await store.setLocalStudioLogins(all);
    }
    /** The acting account: DB account when present, else workspace owner. */
    async actorAccount(store, session) {
        let accounts = [];
        try {
            accounts = await this.readStudioAccounts(store);
        }
        catch { /* owner fallback below */ }
        const mine = accounts.find((a) => a.username.toLowerCase() === session.username.toLowerCase());
        if (mine) {
            if (mine.status !== undefined && mine.status !== "active") {
                throw new EditorError("KE-FORBIDDEN", "This account is not active. Ask the owner to re-enable it.");
            }
            return mine;
        }
        return {
            username: session.username, role: "owner", status: "active",
            hash: "", salt: "", totpSecret: "", lastTotpStep: -1,
            createdAt: new Date(this.now()).toISOString(),
            passwordChangedAt: new Date(this.now()).toISOString(),
        };
    }
    async requireCapability(store, session, capability) {
        const actor = await this.actorAccount(store, session);
        if (!roleCan(actor.role, capability)) {
            throw new EditorError("KE-FORBIDDEN", `Your role (${actor.role}) cannot do that. Ask the owner or an admin.`);
        }
        return actor;
    }
    async requireAnyCapability(store, session, capabilities) {
        const actor = await this.actorAccount(store, session);
        if (!capabilities.some((c) => roleCan(actor.role, c))) {
            throw new EditorError("KE-FORBIDDEN", `Your role (${actor.role}) cannot do that. Ask the owner or an admin.`);
        }
        return actor;
    }
    async postsDepthRoutes(req, store, session, rest) {
        const sub = rest[0];
        const { posts } = parsePostsFile(store.files().read(POSTS_FILE));
        if (sub === "taxonomy" && req.method === "POST") {
            const body = this.bodyObject(req, ["field", "action", "from", "to"]);
            const field = body.field === "tags" ? "tags" : "categories";
            const from = this.str(body.from, "from", 60);
            const result = body.action === "delete"
                ? deleteTerm(posts, field, from)
                : renameTerm(posts, field, from, this.str(body.to, "to", 60));
            await store.writeSource(POSTS_FILE, serialisePosts(result.posts));
            await this.audit(session.username, "post-taxonomy", `${field} "${from}" ${body.action === "delete" ? "removed from" : "renamed on"} ${result.changed} post(s)`);
            return { status: 200, json: { ok: true, draft: true, changed: result.changed, categories: listCategories(result.posts), tags: listTags(result.posts) } };
        }
        if (sub === "featured" && req.method === "POST") {
            const body = this.bodyObject(req, ["slug", "featured"]);
            const next = setFeatured(posts, this.str(body.slug, "slug", 120), body.featured === true);
            await store.writeSource(POSTS_FILE, serialisePosts(next));
            await this.audit(session.username, "post-featured", `Post ${body.featured === true ? "featured" : "unfeatured"}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (sub === "schedule" && req.method === "POST") {
            const body = this.bodyObject(req, ["slug", "publishAt"]);
            const publishAt = body.publishAt === null || body.publishAt === "" || body.publishAt === undefined
                ? null
                : this.str(body.publishAt, "publishAt", 40);
            const next = schedulePost(posts, this.str(body.slug, "slug", 120), publishAt);
            await store.writeSource(POSTS_FILE, serialisePosts(next));
            await this.audit(session.username, "post-schedule", publishAt ? `Post scheduled for ${publishAt}` : "Post schedule cleared");
            return { status: 200, json: { ok: true, draft: true, schedule: scheduleReport(next, new Date(this.now())) } };
        }
        if (sub === "revisions" && rest[1] === undefined && req.method === "POST") {
            const body = this.bodyObject(req, ["slug"]);
            const slug = this.str(body.slug, "slug", 120);
            const revisions = parseRevisionsFile(store.files().read(REVISIONS_FILE)).revisions;
            const current = posts.find((p) => p.slug === slug);
            return {
                status: 200,
                json: {
                    ok: true,
                    revisions: listPostRevisions(revisions, slug).map((r) => ({
                        id: r.id, slug: r.slug, savedAt: r.savedAt, savedBy: r.savedBy,
                        title: r.post.title,
                        changes: current ? revisionDiffSummary(r.post, current) : [],
                    })),
                },
            };
        }
        if (sub === "revisions" && rest[1] === "restore" && req.method === "POST") {
            const body = this.bodyObject(req, ["id"]);
            const revisions = parseRevisionsFile(store.files().read(REVISIONS_FILE)).revisions;
            const { posts: next, restored } = restorePostRevision(posts, revisions, this.str(body.id, "id", 80), new Date(this.now()));
            await store.writeSource(POSTS_FILE, serialisePosts(next));
            await store.writeSource(REVISIONS_FILE, serialiseRevisions(addPostRevision(revisions, restored, session.username, new Date(this.now()))));
            await this.audit(session.username, "post-revision-restore", `Restored revision of "${restored.title}"`);
            return { status: 200, json: { ok: true, draft: true, post: restored } };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    async commentsRoutes(req, store, session, rest) {
        const sub = rest[0];
        const { store: commentStore, problems } = parseCommentsFile(store.files().read(COMMENTS_FILE));
        if (sub === undefined && req.method === "GET") {
            return {
                status: 200,
                json: {
                    ok: true, problems,
                    settings: commentStore.settings,
                    counts: commentCounts(commentStore),
                    comments: listComments(commentStore),
                },
            };
        }
        await this.requireCapability(store, session, "moderate_comments");
        if (sub === "moderate" && req.method === "POST") {
            const body = this.bodyObject(req, ["ids", "action"]);
            if (!Array.isArray(body.ids))
                throw new EditorError("KE-REQUEST", "Pick comments first.");
            const action = body.action;
            if (!["approve", "hold", "spam", "trash", "restore", "delete"].includes(action)) {
                throw new EditorError("KE-REQUEST", "That moderation action was not understood.");
            }
            const changed = moderateComments(commentStore, body.ids.map((id) => this.str(id, "id", 80)), action);
            await store.writeSource(COMMENTS_FILE, serialiseComments(commentStore));
            await this.audit(session.username, "comment-moderate", `${action}: ${changed} comment(s)`);
            return { status: 200, json: { ok: true, draft: true, changed, counts: commentCounts(commentStore) } };
        }
        if (sub === "settings" && req.method === "POST") {
            const body = this.bodyObject(req, ["holdAll", "maxLinks", "blockedWords", "closeAfterDays"]);
            const settings = updateCommentSettings(commentStore, {
                holdAll: body.holdAll === true,
                maxLinks: typeof body.maxLinks === "number" ? body.maxLinks : undefined,
                blockedWords: Array.isArray(body.blockedWords)
                    ? body.blockedWords.map((w) => this.str(w, "blockedWords", 60))
                    : undefined,
                closeAfterDays: typeof body.closeAfterDays === "number" ? body.closeAfterDays : undefined,
            });
            await store.writeSource(COMMENTS_FILE, serialiseComments(commentStore));
            await this.audit(session.username, "comment-settings", "Comment moderation settings updated");
            return { status: 200, json: { ok: true, draft: true, settings } };
        }
        if (sub === "empty-trash" && req.method === "POST") {
            this.bodyObject(req, []);
            const removed = emptyCommentTrash(commentStore);
            await store.writeSource(COMMENTS_FILE, serialiseComments(commentStore));
            await this.audit(session.username, "comment-empty-trash", `${removed} trashed comment(s) deleted for good`, true);
            return { status: 200, json: { ok: true, draft: true, removed, counts: commentCounts(commentStore) } };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    async usersRoutes(req, store, session, rest) {
        const sub = rest[0];
        const backend = this.currentBackend(store);
        const storage = loginStorageFor(backend);
        if (sub === undefined && req.method === "GET") {
            const actor = await this.requireCapability(store, session, "manage_users");
            let accounts = [];
            let readError = null;
            try {
                accounts = await this.readStudioAccounts(store);
            }
            catch (err) {
                readError = err instanceof Error ? err.message : "Users could not be read.";
            }
            return {
                status: 200,
                json: {
                    ok: true, backend, storage, readError,
                    actor: publicUser(actor),
                    roles: STUDIO_ROLES.map((role) => ({ role, label: ROLE_LABELS[role] })),
                    counts: userCounts(accounts),
                    users: accounts.map(publicUser),
                },
            };
        }
        if (req.method !== "POST")
            throw new EditorError("KE-NOTFOUND", "Not found.");
        if (!this.stepUpFresh(session)) {
            throw new EditorError("KE-STEPUP", "Please confirm your password and code to manage users.");
        }
        const actor = await this.requireCapability(store, session, "manage_users");
        if (backend === null) {
            return { status: 200, json: { ok: false, code: "KE-DB-FIRST", message: storage.warning, storage } };
        }
        const accounts = await this.readStudioAccounts(store);
        try {
            if (sub === "invite") {
                const body = this.bodyObject(req, ["username", "email", "displayName", "role", "localOnlyConfirmed"]);
                if (storage.kind === "local-only" && body.localOnlyConfirmed !== true) {
                    return { status: 200, json: { ok: false, code: "KE-DB-FIRST", message: storage.warning, storage } };
                }
                if (!isStudioRole(body.role))
                    throw new EditorError("KE-REQUEST", "Pick a role for the new user.");
                const token = this.newToken();
                const account = inviteUser(accounts, actor, {
                    username: this.str(body.username, "username", 60),
                    email: typeof body.email === "string" ? body.email : undefined,
                    displayName: typeof body.displayName === "string" ? body.displayName : undefined,
                    role: body.role,
                    tokenHash: this.tokenHash(token),
                    now: new Date(this.now()),
                }, (base) => {
                    // Placeholder credentials until the invite is accepted:
                    // a random unusable password hash + fresh TOTP secret.
                    const placeholder = hashPassword(randomBytes(32).toString("base64url"));
                    return {
                        ...base, hash: placeholder.hash, salt: placeholder.salt,
                        totpSecret: newTotpSecret(), lastTotpStep: -1,
                    };
                });
                await this.writeStudioAccount(store, account, accounts);
                await this.audit(session.username, "user-invited", `${account.role} invite for ${account.username}`, true);
                return {
                    status: 200,
                    json: {
                        ok: true, user: publicUser(account), inviteToken: token,
                        message: "Invite created. Share this one-time invite code with the user — it is shown once, expires in 7 days, and only its hash is stored. Kelik does not email it for you.",
                    },
                };
            }
            if (sub === "resend-invite") {
                const body = this.bodyObject(req, ["username"]);
                const token = this.newToken();
                const account = resendInvite(accounts, actor, this.str(body.username, "username", 60), this.tokenHash(token), new Date(this.now()));
                await this.writeStudioAccount(store, account, accounts);
                await this.audit(session.username, "user-invite-resent", `Invite re-issued for ${account.username}`, true);
                return { status: 200, json: { ok: true, user: publicUser(account), inviteToken: token, message: "New invite code issued — the old one no longer works. It is shown once." } };
            }
            if (sub === "role") {
                const body = this.bodyObject(req, ["username", "role"]);
                if (!isStudioRole(body.role))
                    throw new EditorError("KE-REQUEST", "Pick a role.");
                const account = changeRole(accounts, actor, this.str(body.username, "username", 60), body.role);
                await this.writeStudioAccount(store, account, accounts);
                await this.audit(session.username, "user-role", `${account.username} is now ${account.role}`, true);
                return { status: 200, json: { ok: true, user: publicUser(account) } };
            }
            if (sub === "status") {
                const body = this.bodyObject(req, ["username", "status"]);
                if (body.status !== "active" && body.status !== "disabled") {
                    throw new EditorError("KE-REQUEST", "Status must be active or disabled.");
                }
                const account = setAccountStatus(accounts, actor, this.str(body.username, "username", 60), body.status);
                await this.writeStudioAccount(store, account, accounts);
                await this.audit(session.username, "user-status", `${account.username} ${body.status}`, true);
                return { status: 200, json: { ok: true, user: publicUser(account) } };
            }
            if (sub === "remove") {
                const body = this.bodyObject(req, ["username"]);
                const username = this.str(body.username, "username", 60);
                const remaining = removeUser(accounts, actor, username);
                if (backend === "mysql" || backend === "postgres" || backend === "supabase") {
                    // No delete path in the logins table helpers: disable is
                    // the honest equivalent and keeps the audit trail.
                    const account = accounts.find((a) => a.username.toLowerCase() === username.toLowerCase());
                    await this.writeStudioAccount(store, account, accounts);
                    await this.audit(session.username, "user-removed", `${username} disabled (database logins are disabled, not deleted)`, true);
                    return { status: 200, json: { ok: true, message: "User disabled. Database logins are disabled rather than deleted, so the record stays auditable." } };
                }
                if (!store.setLocalStudioLogins)
                    throw new EditorError("KE-DB", "This Studio cannot store local-only logins.");
                await store.setLocalStudioLogins(remaining);
                await this.audit(session.username, "user-removed", `${username} removed`, true);
                return { status: 200, json: { ok: true, message: "User removed." } };
            }
            if (sub === "reset-start") {
                const body = this.bodyObject(req, ["username"]);
                const token = this.newToken();
                const account = startPasswordReset(accounts, this.str(body.username, "username", 60), this.tokenHash(token), new Date(this.now()));
                if (!account)
                    return { status: 200, json: { ok: false, message: "That user cannot reset a password (unknown, invited or disabled)." } };
                await this.writeStudioAccount(store, account, accounts);
                await this.audit(session.username, "user-reset-started", `Password reset code issued for ${account.username}`, true);
                return {
                    status: 200,
                    json: {
                        ok: true, resetToken: token,
                        message: "Reset code created. Share it with the user yourself — shown once, expires in 1 hour, only its hash is stored. Kelik does not email it for you.",
                    },
                };
            }
        }
        catch (err) {
            if (err instanceof EditorError)
                throw err;
            return { status: 200, json: { ok: false, message: err instanceof Error ? err.message : "That did not work." } };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    collectSiteBundle(store) {
        const project = store.project();
        const files = [];
        const seen = new Set();
        const addText = (path) => {
            if (seen.has(path))
                return;
            const content = store.files().read(path);
            if (content === null)
                return;
            seen.add(path);
            files.push({ path, content, encoding: "utf8" });
        };
        const list = store.files().list;
        for (const path of siteSourcePaths(project, (prefix) => list?.(prefix) ?? []))
            addText(path);
        if (list) {
            for (const path of list("")) {
                if (seen.has(path))
                    continue;
                if (/^(src|layouts|components|blog)\//.test(path) && isTextBundlePath(path))
                    addText(path);
                else if (path === "assets/media.json" || path === "kelik-assets.json")
                    addText(path);
            }
        }
        for (const path of store.listAssets()) {
            if (seen.has(path))
                continue;
            const bytes = store.readAsset(path);
            if (!bytes)
                continue;
            seen.add(path);
            files.push(isTextBundlePath(path)
                ? { path, content: bytes.toString("utf8"), encoding: "utf8" }
                : { path, content: bytesToBase64(new Uint8Array(bytes)), encoding: "base64" });
        }
        return buildSiteBundle({ siteName: project.name, files, exportedAt: new Date(this.now()) });
    }
    bundleFromBody(body) {
        if (typeof body.zipBase64 === "string" && body.zipBase64 !== "") {
            if (body.zipBase64.length > 90 * 1024 * 1024) {
                throw new EditorError("KE-TRANSFER", "That zip is too large to import safely (over 64 MB).");
            }
            return siteBundleFromZip(base64ToBytes(body.zipBase64), (bytes) => new Uint8Array(inflateRawSync(bytes)));
        }
        const problems = validateSiteBundle(body.bundle);
        if (problems.length > 0)
            throw new EditorError("KE-TRANSFER", problems[0]);
        return body.bundle;
    }
    async transferRoutes(req, store, session, rest) {
        const sub = rest[0];
        await this.requireCapability(store, session, "import_export");
        if (sub === "export" && req.method === "POST") {
            const body = this.bodyObject(req, ["format"]);
            const bundle = this.collectSiteBundle(store);
            await this.audit(session.username, "site-export", `Whole site exported (${bundle.files.length} files, ${body.format === "zip" ? "zip" : "json"})`, true);
            if (body.format === "zip") {
                return {
                    status: 200,
                    json: {
                        ok: true, filename: "kelik-site-export.zip",
                        zipBase64: bytesToBase64(siteBundleToZip(bundle)),
                        files: bundle.files.length,
                        message: "Export ready. It contains content and settings only — never logins, passwords or database credentials.",
                    },
                };
            }
            return {
                status: 200,
                json: {
                    ok: true, filename: "kelik-site-export.json", bundle,
                    message: "Export ready. It contains content and settings only — never logins, passwords or database credentials.",
                },
            };
        }
        if (sub === "import" && rest[1] === "inspect" && req.method === "POST") {
            const body = this.bodyObject(req, ["bundle", "zipBase64"]);
            let bundle;
            try {
                bundle = this.bundleFromBody(body);
            }
            catch (err) {
                return { status: 200, json: { ok: false, message: err instanceof Error ? err.message : "That import file was not understood." } };
            }
            const existing = [
                ...siteSourcePaths(store.project(), (prefix) => store.files().list?.(prefix) ?? []),
                ...store.listAssets(),
                ...(store.files().list?.("") ?? []),
            ];
            const plan = planSiteImport(bundle, [...new Set(existing)]);
            return { status: 200, json: { ok: true, plan } };
        }
        if (sub === "import" && rest[1] === "apply" && req.method === "POST") {
            if (!this.stepUpFresh(session)) {
                throw new EditorError("KE-STEPUP", "Please confirm your password and code to import a whole site.");
            }
            const body = this.bodyObject(req, ["bundle", "zipBase64", "riskConfirmed"]);
            let bundle;
            try {
                bundle = this.bundleFromBody(body);
            }
            catch (err) {
                return { status: 200, json: { ok: false, message: err instanceof Error ? err.message : "That import file was not understood." } };
            }
            const existing = [...new Set([
                    ...siteSourcePaths(store.project(), (prefix) => store.files().list?.(prefix) ?? []),
                    ...store.listAssets(),
                    ...(store.files().list?.("") ?? []),
                ])];
            const plan = planSiteImport(bundle, existing);
            if (body.riskConfirmed !== true) {
                return { status: 200, json: { ok: false, code: "KE-RISK", message: "Risk warning: " + plan.riskLines.join(" "), plan } };
            }
            for (const file of bundle.files) {
                if (file.encoding === "base64" && !/^(assets|images|fonts)\//.test(file.path)) {
                    return { status: 200, json: { ok: false, message: `"${file.path}" is a binary file outside assets/, images/ or fonts/ and cannot be imported. Nothing was written.` } };
                }
            }
            // Settings last, so a failure mid-import keeps the old config.
            const ordered = [...bundle.files].sort((a, b) => (a.path === "kelik.json" ? 1 : 0) - (b.path === "kelik.json" ? 1 : 0));
            for (const file of ordered) {
                const path = safeRelPath(file.path);
                if (file.encoding === "base64") {
                    await store.writeAsset(path, Buffer.from(base64ToBytes(file.content)));
                }
                else {
                    await store.writeSource(path, file.content);
                }
            }
            await this.audit(session.username, "site-import", `Whole site imported: ${plan.overwrite.length} replaced, ${plan.create.length} added (draft, not published)`, true);
            return {
                status: 200,
                json: {
                    ok: true, draft: true, plan,
                    message: `Imported ${plan.totalFiles} file(s) into the draft (${plan.overwrite.length} replaced, ${plan.create.length} new). Logins and the selected database are unchanged. Check the site, then publish.`,
                },
            };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /**
     * Public, token-gated endpoints (no session): comment submit,
     * invite accept, password-reset finish. Tokens are checked by
     * hash, attempts are rate-limited, answers stay generic.
     */
    async publicRoutes(req, siteId, rest) {
        if (req.method !== "POST")
            throw new EditorError("KE-NOTFOUND", "Not found.");
        const store = this.storeForRequest(siteId);
        if (rest[0] === "comments" && rest[1] === undefined) {
            const body = this.bodyObject(req, ["postSlug", "parentId", "author", "email", "body", "website"]);
            const email = typeof body.email === "string" ? body.email : "";
            if (this.limiter.lockedForMs(`comment:${email}`, this.now()) > 0) {
                return { status: 200, json: { ok: false, message: "Too many comments just now — please wait a few minutes." } };
            }
            const { posts } = parsePostsFile(store.files().read(POSTS_FILE));
            const post = posts.find((p) => p.slug === body.postSlug);
            if (!post || displayStatus(post, new Date(this.now())) !== "live") {
                return { status: 200, json: { ok: false, message: "That post was not found." } };
            }
            const { store: commentStore } = parseCommentsFile(store.files().read(COMMENTS_FILE));
            try {
                const comment = submitComment(commentStore, {
                    postSlug: post.slug,
                    parentId: typeof body.parentId === "string" ? body.parentId : undefined,
                    author: this.str(body.author, "author", 80),
                    email: this.str(body.email, "email", 200),
                    body: this.str(body.body, "body", 5000),
                    website: typeof body.website === "string" ? body.website : undefined,
                    postPublishedAt: post.publishAt ?? post.updatedAt,
                }, new Date(this.now()));
                await store.writeSource(COMMENTS_FILE, serialiseComments(commentStore));
                if (comment.status === "spam")
                    this.limiter.recordFailure(`comment:${email}`, this.now());
                return {
                    status: 200,
                    json: {
                        ok: true,
                        status: comment.status === "approved" ? "approved" : "pending",
                        message: comment.status === "approved"
                            ? "Thanks — your comment is live."
                            : "Thanks — your comment is waiting for approval and will appear once approved and the site is published again.",
                    },
                };
            }
            catch (err) {
                return { status: 200, json: { ok: false, message: err instanceof Error ? err.message : "That comment could not be saved." } };
            }
        }
        if (rest[0] === "users" && (rest[1] === "accept-invite" || rest[1] === "reset-finish")) {
            const body = this.bodyObject(req, ["username", "token", "password"]);
            const username = this.str(body.username, "username", 60);
            const token = this.str(body.token, "token", 200);
            const password = this.str(body.password, "password", 200);
            if (this.limiter.lockedForMs(`token:${username}`, this.now()) > 0) {
                return { status: 200, json: { ok: false, message: "Too many attempts — please wait a few minutes and try again." } };
            }
            const problem = passwordProblem(password);
            if (problem)
                return { status: 200, json: { ok: false, message: problem } };
            const breach = await checkBreachedPassword(password, this.ctx.fetchFn);
            if (breach.breached)
                return { status: 200, json: { ok: false, message: BREACHED_MESSAGE } };
            const accounts = await this.readStudioAccounts(store);
            try {
                const account = rest[1] === "accept-invite"
                    ? acceptInvite(accounts, username, this.tokenHash(token), new Date(this.now()))
                    : finishPasswordReset(accounts, username, this.tokenHash(token), new Date(this.now()));
                const hashed = hashPassword(password);
                account.hash = hashed.hash;
                account.salt = hashed.salt;
                account.passwordChangedAt = new Date(this.now()).toISOString();
                await this.writeStudioAccount(store, account, accounts);
                this.limiter.recordSuccess(`token:${username}`);
                await this.audit(account.username, rest[1] === "accept-invite" ? "user-invite-accepted" : "user-password-reset", `${account.username} set a new password`, true);
                return {
                    status: 200,
                    json: {
                        ok: true,
                        totpSecret: rest[1] === "accept-invite" ? account.totpSecret : undefined,
                        otpauth: rest[1] === "accept-invite" ? otpauthUrl(account.totpSecret, account.username, "Kelik Studio") : undefined,
                        message: rest[1] === "accept-invite"
                            ? "Welcome — your account is active. Add the authenticator secret to your authenticator app, then sign in."
                            : "Password reset. Sign in with the new password.",
                    },
                };
            }
            catch (err) {
                this.limiter.recordFailure(`token:${username}`, this.now());
                return { status: 200, json: { ok: false, message: err instanceof Error ? err.message : "That code is not valid." } };
            }
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /* ---------------- shop (spec 3.20.1) ----------------
     * Shop is always in the Studio sidebar: a site without a SHOP
     * block gets the setup flow, a site with one gets products,
     * discounts, shipping/tax and the orders/customers/reports
     * screens. Edits write page source through the same build
     * gate as every other Studio edit; orders themselves live on
     * the merchant backend / in the shopper browser, never here,
     * so the inbox state is reported honestly. The signed-in
     * editor user is the site owner, so payment settings pass
     * the owner-only role check in src/studio/shop.ts. */
    shopActor(session) {
        return { email: session.username, role: "owner", invitedBy: session.username, status: "active" };
    }
    shopPage(store) {
        const project = store.project();
        const pages = project.pages.length > 0
            ? project.pages
            : [{ file: project.entry, path: "index.html", label: "Home" }];
        let first = null;
        for (const page of pages) {
            const source = store.files().read(page.file);
            if (source === null)
                continue;
            const entry = { file: page.file, path: page.path, label: page.label, source, hasShop: /^[ \t]*SHOP\s+"/m.test(source) };
            if (entry.hasShop)
                return entry;
            if (!first)
                first = entry;
        }
        if (!first)
            throw new EditorError("KE-PROJECT", "No page source was found for this site.");
        return first;
    }
    async writeShopSource(store, page, next) {
        // Build gate: compile the candidate source before it lands.
        // A failed gate leaves the current source byte-for-byte intact.
        const files = store.files();
        const candidate = {
            read: (rel) => (rel === page.file ? next : files.read(rel)),
            list: files.list ? (prefix) => files.list(prefix) : undefined,
        };
        const compiled = compilePage(store.project(), candidate, page.file, page.path, "html");
        const errors = compiled.diagnostics.filter((d) => d.severity === "error");
        if (errors.length > 0 || compiled.html === null) {
            const first = errors[0];
            throw new EditorError("KE-SHOP", first ? `The change was not saved: ${first.plain}` : "The change was not saved: the page did not compile.");
        }
        await store.writeSource(page.file, next);
    }
    shopSettingsBody(req) {
        const body = this.bodyObject(req, [
            "storeName", "currency", "currencyCode", "country", "whatsapp",
            "stripe", "paypal", "cod", "accounts", "orders", "auth",
            "taxIncluded", "taxDisplay", "product",
        ]);
        const text = (key, max = 300) => body[key] === undefined ? "" : this.str(body[key], key, max);
        return {
            ...SHOP_SETTINGS_DEFAULTS,
            storeName: text("storeName", 120),
            currency: text("currency", 8) || SHOP_SETTINGS_DEFAULTS.currency,
            currencyCode: text("currencyCode", 8),
            country: text("country", 8),
            whatsapp: text("whatsapp", 32),
            stripe: text("stripe"),
            paypal: text("paypal"),
            cod: body.cod === true,
            accounts: body.accounts === true,
            orders: text("orders"),
            auth: text("auth"),
            taxIncluded: body.taxIncluded === true,
            taxDisplay: text("taxDisplay", 16) || "incl",
        };
    }
    async shopRoutes(req, store, session, rest) {
        const actor = this.shopActor(session);
        const sub = rest[0];
        if (sub === undefined && req.method === "GET") {
            const page = this.shopPage(store);
            const items = shopItemsFromSource(page.source);
            const blocks = shopBlocksFromSource(page.source);
            const settings = page.hasShop ? shopSettingsFromSource(page.source) : { ...SHOP_SETTINGS_DEFAULTS };
            return {
                status: 200,
                json: {
                    ok: true,
                    hasShop: page.hasShop,
                    page: { file: page.file, path: page.path, label: page.label },
                    settings,
                    products: items.products,
                    discounts: items.discounts,
                    shipping: blocks.shipping,
                    tax: blocks.tax,
                    orders: [],
                    ordersNote: settings.orders
                        ? "Orders are received by your own backend endpoint; Kelik does not store them. Connect that backend to read the inbox here."
                        : "No orders endpoint is set yet, so orders cannot be read here. Kelik never stores your orders — they stay on your own backend or in the shopper browser until you connect one.",
                },
            };
        }
        if ((sub === "enable" || sub === "settings") && req.method === "POST") {
            const page = this.shopPage(store);
            const settings = this.shopSettingsBody(req);
            let next;
            try {
                next = sub === "enable"
                    ? enableShopInSource(page.source, actor, settings)
                    : updateShopSettingsInSource(page.source, actor, settings);
                // A shop with no products fails the language gate
                // (KL3164), so setup carries the first product with it.
                const rawProduct = req.body.product;
                if (sub === "enable" && rawProduct !== undefined) {
                    if (rawProduct === null || typeof rawProduct !== "object" || Array.isArray(rawProduct)) {
                        throw new EditorError("KE-SHOP", "Add your first product to turn the shop on.");
                    }
                    const p = rawProduct;
                    const ptext = (key, max = 500) => p[key] === undefined ? "" : this.str(p[key], key, max);
                    const name = ptext("name", 200).trim();
                    if (!name || !ptext("price", 32).trim()) {
                        throw new EditorError("KE-SHOP", "Add your first product (name and price) to turn the shop on — an empty shop cannot publish.");
                    }
                    next = upsertProductInSource(next, actor, {
                        sku: ptext("sku", 80).trim() || skuFromName(name),
                        name,
                        price: ptext("price", 32),
                        salePrice: ptext("salePrice", 32),
                        stock: ptext("stock", 16),
                        photo: ptext("photo", 300),
                        alt: ptext("alt", 300),
                        description: ptext("description", 1000),
                        categories: ptext("categories", 200),
                        tags: ptext("tags", 200),
                        weight: ptext("weight", 32),
                    });
                }
            }
            catch (err) {
                if (err instanceof EditorError)
                    throw err;
                throw new EditorError("KE-SHOP", err instanceof Error ? err.message : "Shop settings were not understood.");
            }
            await this.writeShopSource(store, page, next);
            await this.audit(session.username, sub === "enable" ? "shop-enable" : "shop-settings", `Shop ${sub === "enable" ? "turned on" : "settings updated"} on ${page.file}`);
            return { status: 200, json: { ok: true, draft: true, hasShop: true } };
        }
        if (sub === "product" && rest[1] === undefined && req.method === "POST") {
            const body = this.bodyObject(req, [
                "sku", "name", "price", "salePrice", "stock", "photo", "alt",
                "description", "categories", "tags", "weight",
            ]);
            const text = (key, max = 500) => body[key] === undefined ? "" : this.str(body[key], key, max);
            const name = text("name", 200).trim();
            if (!name)
                throw new EditorError("KE-SHOP", "Give the product a name.");
            const page = this.shopPage(store);
            let next;
            try {
                next = upsertProductInSource(page.source, actor, {
                    sku: text("sku", 80).trim() || skuFromName(name),
                    name,
                    price: text("price", 32),
                    salePrice: text("salePrice", 32),
                    stock: text("stock", 16),
                    photo: text("photo", 300),
                    alt: text("alt", 300),
                    description: text("description", 1000),
                    categories: text("categories", 200),
                    tags: text("tags", 200),
                    weight: text("weight", 32),
                });
            }
            catch (err) {
                throw new EditorError("KE-SHOP", err instanceof Error ? err.message : "The product was not understood.");
            }
            await this.writeShopSource(store, page, next);
            await this.audit(session.username, "shop-product", `Product "${name}" saved on ${page.file}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (sub === "product" && rest[1] === "delete" && req.method === "POST") {
            const body = this.bodyObject(req, ["sku"]);
            const page = this.shopPage(store);
            try {
                await this.writeShopSource(store, page, deleteProductFromSource(page.source, actor, this.str(body.sku, "sku", 80)));
            }
            catch (err) {
                if (err instanceof EditorError)
                    throw err;
                throw new EditorError("KE-SHOP", err instanceof Error ? err.message : "The product could not be deleted.");
            }
            await this.audit(session.username, "shop-product-delete", `Product deleted on ${page.file}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (sub === "discount" && rest[1] === undefined && req.method === "POST") {
            const body = this.bodyObject(req, ["code", "percent", "amount", "expires", "minSpend"]);
            const text = (key, max = 64) => body[key] === undefined ? "" : this.str(body[key], key, max);
            const page = this.shopPage(store);
            let next;
            try {
                next = upsertDiscountInSource(page.source, actor, {
                    code: text("code", 40),
                    percent: text("percent", 16),
                    amount: text("amount", 16),
                    expires: text("expires", 32),
                    minSpend: text("minSpend", 16),
                });
            }
            catch (err) {
                throw new EditorError("KE-SHOP", err instanceof Error ? err.message : "The discount was not understood.");
            }
            await this.writeShopSource(store, page, next);
            await this.audit(session.username, "shop-discount", `Discount saved on ${page.file}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (sub === "discount" && rest[1] === "delete" && req.method === "POST") {
            const body = this.bodyObject(req, ["code"]);
            const page = this.shopPage(store);
            try {
                await this.writeShopSource(store, page, deleteDiscountFromSource(page.source, actor, this.str(body.code, "code", 40)));
            }
            catch (err) {
                if (err instanceof EditorError)
                    throw err;
                throw new EditorError("KE-SHOP", err instanceof Error ? err.message : "The discount could not be deleted.");
            }
            return { status: 200, json: { ok: true, draft: true } };
        }
        if (sub === "block" && req.method === "POST") {
            const body = this.bodyObject(req, ["kind", "id", "props", "delete"]);
            const kind = this.str(body.kind, "kind", 16);
            if (kind !== "SHIPPING" && kind !== "TAX") {
                throw new EditorError("KE-SHOP", "Only shipping and tax blocks can be edited here.");
            }
            const id = this.str(body.id, "id", 80).trim();
            if (!id)
                throw new EditorError("KE-SHOP", "Give it a name, such as uk-standard.");
            const page = this.shopPage(store);
            let next;
            try {
                if (body.delete === true) {
                    next = deleteShopBlockFromSource(page.source, actor, kind, id);
                }
                else {
                    if (body.props === null || typeof body.props !== "object" || Array.isArray(body.props)) {
                        throw new EditorError("KE-SHOP", "The settings were not understood.");
                    }
                    const props = {};
                    for (const [key, value] of Object.entries(body.props)) {
                        if (!/^[A-Z]+$/.test(key))
                            throw new EditorError("KE-SHOP", `Unknown setting "${key}".`);
                        props[key] = this.str(value, key, 300);
                    }
                    next = upsertShopBlockInSource(page.source, actor, kind, { id, props });
                }
            }
            catch (err) {
                if (err instanceof EditorError)
                    throw err;
                throw new EditorError("KE-SHOP", err instanceof Error ? err.message : "The change was not understood.");
            }
            await this.writeShopSource(store, page, next);
            await this.audit(session.username, "shop-block", `${kind} "${id}" saved on ${page.file}`);
            return { status: 200, json: { ok: true, draft: true } };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /* ---------------- parity-remaining screens ----------------
       Dashboard home, content types, media edit plans, theme
       library, site editor and booking reminders. State lives in
       kelik.json under `parityRemaining` (this website's own
       config, like siteTools) — never centrally. Every mutation
       runs the shared pure model server-side, so both Studios
       behave identically. */
    parityConfig(store) {
        const raw = store.files().read("kelik.json");
        if (raw === null)
            throw new EditorError("KE-PROJECT", "kelik.json not found.");
        const config = JSON.parse(raw);
        const state = (config.parityRemaining ?? {});
        return { config, state };
    }
    async saveParityState(store, patch) {
        const { config, state } = this.parityConfig(store);
        config.parityRemaining = { ...state, ...patch };
        await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
    }
    parityContentStore(store) {
        const { state } = this.parityConfig(store);
        return parseContentStore(state.contentTypes ?? null).store;
    }
    parityThemeLibrary(store) {
        const { state } = this.parityConfig(store);
        const project = store.project();
        const active = project.theme?.id && THEME_PRESETS.some((p) => p.id === project.theme?.id)
            ? project.theme.id
            : THEME_PRESETS[0].id;
        return state.themeLibrary
            ? parseThemeLibrary(state.themeLibrary, active)
            : emptyThemeLibrary(active);
    }
    paritySiteEditor(store) {
        const { state } = this.parityConfig(store);
        if (state.siteEditor)
            return parseSiteEditorState(state.siteEditor);
        const files = this.projectFiles(store);
        return Object.keys(files).length > 0 ? siteEditorFromProject(files) : emptySiteEditorState();
    }
    /** Uploaded custom fonts (fonts/ in the project) as library entries. */
    customFontEntries(store) {
        return store.listAssets()
            .filter((path) => /^fonts\/[a-z0-9-]+\.(woff2|woff|ttf|otf)$/.test(path))
            .flatMap((path) => {
            const m = /^fonts\/(.+?)-(\d{3})(-italic)?\./.exec(path);
            if (!m)
                return [];
            const family = m[1].split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
            try {
                return [selfHostedFontEntry(family, path, [Number(m[2])])];
            }
            catch {
                return [];
            }
        });
    }
    /** Project .kelik files map (pages, layouts, partials). */
    projectFiles(store) {
        const files = {};
        for (const rel of siteSourcePaths(store.project(), (prefix) => store.files().list?.(prefix) ?? [])) {
            if (!rel.endsWith(".kelik"))
                continue;
            const content = store.files().read(rel);
            if (content !== null)
                files[rel] = content;
        }
        return files;
    }
    async parityBundle(store, session) {
        const { state } = this.parityConfig(store);
        const project = store.project();
        const actor = await this.actorAccount(store, session).catch(() => null);
        const role = actor?.role ?? "owner";
        const now = new Date(this.now());
        const { posts } = parsePostsFile(store.files().read(POSTS_FILE));
        const comments = parseCommentsFile(store.files().read(COMMENTS_FILE)).store;
        const commentTotal = commentCounts(comments);
        const bookings = (Array.isArray(state.bookings) ? state.bookings : []);
        const counts = {
            pages: project.pages.length || 1,
            posts: posts.filter((post) => post.status === "published").length,
            draftPosts: posts.filter((post) => post.status === "draft").length,
            trashedPosts: posts.filter((post) => post.status === "trash").length,
            media: listMedia(store).length,
            comments: commentTotal.approved,
            pendingComments: commentTotal.pending,
            bookings: bookings.length,
            users: 1,
        };
        const audit = await store.auditLog(12).catch(() => []);
        const activityEvents = audit.map((entry, i) => ({
            id: `audit-${i}`,
            kind: "other",
            title: entry.detail || entry.action,
            actor: entry.who,
            at: entry.at,
        }));
        const screenOptions = parseScreenOptions(state.screenOptions ?? null);
        const content = this.parityContentStore(store);
        const library = this.parityThemeLibrary(store);
        const siteEditor = this.paritySiteEditor(store);
        const reminderConfig = parseReminderConfig(state.reminderConfig ?? DEFAULT_REMINDER_CONFIG);
        const due = dueReminders(bookings, now, reminderConfig).map((item) => ({
            ...item,
            message: reminderMessage(item.booking, {
                businessName: project.name ?? "",
                timezone: "Europe/London",
            }),
        }));
        return {
            ok: true,
            role,
            username: session.username,
            dashboard: {
                counts,
                glance: atAGlance(counts),
                attention: attentionTotal(counts),
                activity: activityFeed(activityEvents, { limit: 10, now }),
                quickDrafts: (Array.isArray(state.quickDrafts) ? state.quickDrafts : []),
                screenOptions,
                widgets: DASHBOARD_WIDGETS,
                visibleWidgets: visibleWidgets(screenOptions, role),
                help: helpTabs("dashboard"),
                toolbar: toolbarItems(role),
                commands: searchCommands("", { role, limit: 30 }).map((r) => r.item),
            },
            contentTypes: {
                store: JSON.parse(serialiseContentStore(content)),
                types: content.types.map((type) => ({
                    ...type,
                    archivePermalink: archivePermalink(type),
                    entries: listEntries(content, type.slug).map((entry) => ({
                        ...entry,
                        permalink: entryPermalink(type, entry),
                    })),
                })),
                taxonomies: content.taxonomies.map((tax) => ({
                    ...tax,
                    terms: tax.terms.map((term) => ({ ...term, permalink: termPermalink(tax, term) })),
                })),
            },
            themeLibrary: {
                state: library,
                themes: listThemes(library, THEME_PRESETS),
            },
            siteEditor: {
                state: siteEditor,
                templates: listSiteTemplates(siteEditor),
                parts: listTemplateParts(siteEditor),
                kinds: SITE_TEMPLATE_KINDS,
                assignments: siteEditor.assignments,
                pages: project.pages.map((page) => page.label),
            },
            fonts: [...this.customFontEntries(store), ...searchFonts("")],
            booking: {
                // The webhook endpoint can carry a secret in its path,
                // so only roles that manage settings see the address;
                // everyone else just learns whether one is configured.
                config: roleCan(role, "manage_settings")
                    ? { ...reminderConfig, endpointConfigured: Boolean(reminderConfig.endpoint) }
                    : {
                        enabled: reminderConfig.enabled,
                        rules: reminderConfig.rules,
                        endpointConfigured: Boolean(reminderConfig.endpoint),
                    },
                bookings,
                due,
                note: BOOKING_REMINDER_NOTE,
            },
            media: listMedia(store),
            templates: listTemplates(this.projectFiles(store)),
        };
    }
    /**
     * Hosted-born screens (Forms, SEO, Data tables, Site health,
     * Diagnostics, QA, Deploy plan, Source) — same pure models the
     * hosted Studio runs in the browser, computed here against this
     * website's real files/database choice so both Studios show the
     * same screens with the same labels and actions (parity lock).
     */
    parityTools(store) {
        const { state } = this.parityConfig(store);
        const project = store.project();
        const pageDefs = project.pages.length > 0
            ? project.pages
            : [{ file: project.entry, path: "index.html", label: "Home" }];
        const pages = pageDefs.map((page) => ({
            name: page.label,
            path: page.path,
            file: page.file,
            source: store.files().read(page.file) ?? "",
        }));
        const origin = typeof state.seoOrigin === "string" ? state.seoOrigin : "";
        const report = seoReport(pages, origin);
        const def = (state.formDef && typeof state.formDef === "object"
            ? state.formDef
            : {
                title: "Contact us", action: "", fields: [
                    { name: "Name", type: "text", required: true },
                    { name: "Email", type: "email", required: true },
                    { name: "Message", type: "textarea", required: true },
                ],
            });
        let formSource = "";
        try {
            formSource = formDefToSource(def);
        }
        catch {
            formSource = "";
        }
        const compiled = pages.map((page) => compilePage(project, store.files(), page.file, page.path, "html"));
        const compileErrors = compiled.reduce((n, c) => n + c.diagnostics.filter((d) => d.severity === "error").length, 0);
        const forms = siteForms(pages.map((page) => ({ name: page.path, source: page.source })));
        const saved = (state.healthFacts && typeof state.healthFacts === "object"
            ? state.healthFacts : {});
        const tri = (v) => (v === true || v === false ? v : null);
        const facts = {
            domain: typeof saved.domain === "string" && saved.domain
                ? saved.domain
                : origin.replace(/^https?:\/\//, "").replace(/\/$/, ""),
            httpsOk: tri(saved.httpsOk),
            sslExpiresAt: typeof saved.sslExpiresAt === "string" ? saved.sslExpiresAt : null,
            wwwRedirectOk: tri(saved.wwwRedirectOk),
            databaseKind: this.currentBackend(store) ?? "",
            databaseLastOkAt: typeof saved.databaseLastOkAt === "string" ? saved.databaseLastOkAt : null,
            lastBackupAt: typeof saved.lastBackupAt === "string" ? saved.lastBackupAt : null,
            currentVersion: COMPILER_VERSION,
            latestVersion: null,
            compileErrors,
            unconnectedForms: forms.filter((f) => !f.configured).length,
            seoGaps: report.pages.filter((pg) => !pg.title.trim() || !pg.description.trim()).length,
            sitemapReady: tri(saved.sitemapReady),
            secretsInSource: countSecretsInSource(pages.map((page) => page.source)),
            accountsWithoutMfa: typeof saved.accountsWithoutMfa === "number" ? saved.accountsWithoutMfa : null,
        };
        const qaFor = (index) => {
            const c = compiled[index];
            const checks = [];
            const errors = c.diagnostics.filter((d) => d.severity === "error").length;
            const warnings = c.diagnostics.length - errors;
            checks.push({
                status: errors === 0 ? "pass" : "fail",
                label: "Compiles without errors",
                detail: errors === 0 ? `${warnings} warning(s)` : `${errors} error(s) — see Diagnostics`,
            });
            if (!c.html) {
                checks.push({ status: "skip", label: "Document checks", detail: "no compiled HTML to check" });
                return checks;
            }
            const proof = verifyDocument(c.html);
            checks.push({
                status: proof.ok ? "pass" : "fail",
                label: "Proof record verifies (verifyDocument)",
                detail: proof.ok
                    ? `${proof.claims.length} claims recompute exactly · ${proof.bytes.toLocaleString()} bytes`
                    : proof.claims.filter((cl) => !cl.ok).map((cl) => cl.name).join(", ") || "proof mismatch",
            });
            for (const claim of proof.claims) {
                checks.push({ status: claim.ok ? "pass" : "fail", label: `Proof: ${claim.name}`, detail: claim.detail });
            }
            const title = /<title>([^<]*)<\/title>/i.exec(c.html)?.[1]?.trim() ?? "";
            checks.push({ status: title ? "pass" : "fail", label: "Page has a <title>", detail: title || "missing" });
            const description = /<meta[^>]+name="description"[^>]+content="([^"]*)"/i.exec(c.html)?.[1] ?? "";
            checks.push({
                status: description ? "pass" : "warn", label: "Meta description present",
                detail: description ? `${description.length} characters` : "add DESCRIPTION to HEAD",
            });
            const h1s = (c.html.match(/<h1[\s>]/gi) ?? []).length;
            checks.push({ status: h1s === 1 ? "pass" : "warn", label: "Exactly one H1", detail: `${h1s} found` });
            const headings = [...c.html.matchAll(/<h([123])[\s>]/gi)].map((m) => Number(m[1]));
            let skip = false;
            for (let i = 1; i < headings.length; i += 1)
                if (headings[i] > headings[i - 1] + 1)
                    skip = true;
            checks.push({
                status: skip ? "warn" : "pass", label: "Heading order has no skipped levels",
                detail: headings.join(" → ") || "no headings",
            });
            const images = [...c.html.matchAll(/<img[^>]*>/gi)].map((m) => m[0]);
            const missingAlt = images.filter((img) => !/alt="[^"]+"/i.test(img)).length;
            checks.push({
                status: missingAlt === 0 ? "pass" : "fail", label: "Every image has alt text",
                detail: images.length === 0 ? "no <img> elements" : `${images.length - missingAlt}/${images.length} with alt`,
            });
            const badLinks = [...c.html.matchAll(/<a[^>]*>/gi)].filter((m) => !/href="[^"]+"/i.test(m[0])).length;
            checks.push({
                status: badLinks === 0 ? "pass" : "warn", label: "Every link has an href",
                detail: badLinks === 0 ? "all links resolve to a target" : `${badLinks} link(s) without href`,
            });
            const lang = /<html[^>]+lang="([^"]+)"/i.exec(c.html)?.[1] ?? "";
            checks.push({
                status: lang ? "pass" : "warn", label: "Document language declared",
                detail: lang || "set LANGUAGE in HEAD",
            });
            checks.push({
                status: c.bytes < 200_000 ? "pass" : "warn", label: "Page weight under 200 KB",
                detail: `${c.bytes.toLocaleString()} bytes of HTML`,
            });
            return checks;
        };
        const files = { ...this.projectFiles(store) };
        const kelikJson = store.files().read("kelik.json");
        if (kelikJson !== null)
            files["kelik.json"] = kelikJson;
        for (const page of pages)
            files[page.file] = page.source;
        const planFor = (target) => {
            try {
                const plan = deployPlan(target, files);
                return {
                    target: plan.target, steps: plan.steps, files: plan.files,
                    command: plan.command, toolAvailable: plan.toolAvailable,
                };
            }
            catch (err) {
                return {
                    target, steps: [`Deploy plan could not be prepared: ${err instanceof Error ? err.message : "unknown error"}`],
                    files: {}, command: null, toolAvailable: false,
                };
            }
        };
        return {
            projectName: project.name ?? "",
            pages,
            seo: {
                origin, report,
                sitemap: (() => { try {
                    return buildSitemap(pages, origin);
                }
                catch {
                    return "";
                } })(),
                robots: (() => { try {
                    return buildRobotsTxt(origin);
                }
                catch {
                    return "";
                } })(),
            },
            forms: {
                def, fieldTypes: FORM_FIELD_TYPES,
                errors: validateFormDef(def), source: formSource, siteForms: forms,
            },
            health: { facts, saved, report: siteHealth(facts, new Date(this.now())) },
            diagnostics: pages.map((page, i) => ({
                page: page.name, file: page.file,
                items: compiled[i].diagnostics,
            })),
            qa: pages.map((page, i) => ({ page: page.name, file: page.file, checks: qaFor(i) })),
            deploy: { vercel: planFor("vercel"), "github-pages": planFor("github-pages") },
            dataTables: pages.map((page) => ({
                page: page.name, file: page.file, tables: listDataTables(page.source),
            })),
        };
    }
    async parityRoutes(req, store, session, rest) {
        const sub = rest[0];
        if (sub === undefined && req.method === "GET") {
            return { status: 200, json: await this.parityBundle(store, session) };
        }
        if (sub === "tools" && req.method === "GET") {
            return { status: 200, json: { ok: true, tools: this.parityTools(store) } };
        }
        if (sub === "op" && req.method === "POST") {
            const body = this.bodyObject(req, [
                "op", "options", "id", "title", "body", "input", "def", "taxonomy",
                "term", "typeSlug", "entryId", "manifest", "name", "parentId",
                "overrides", "source", "kind", "target", "templateId", "config",
                "booking", "bookingId", "key", "image", "ops", "widgetId", "visible",
                "page", "origin", "file", "edit", "facts", "target", "values",
            ]);
            const op = this.str(body.op, "op", 48);
            const { state } = this.parityConfig(store);
            try {
                if (op === "screen-options") {
                    const options = body.widgetId !== undefined
                        ? toggleWidget(parseScreenOptions(state.screenOptions ?? null), this.str(body.widgetId, "widgetId", 48), body.visible === true)
                        : parseScreenOptions(body.options);
                    await this.saveParityState(store, { screenOptions: options });
                }
                else if (op === "quick-draft-save") {
                    const drafts = (Array.isArray(state.quickDrafts) ? state.quickDrafts : []);
                    const title = this.str(body.title ?? "", "title", 300);
                    const text = this.str(body.body ?? "", "body", 20000);
                    const next = body.id
                        ? updateQuickDraft(drafts, this.str(body.id, "id", 80), { title, body: text })
                        : [...drafts, createQuickDraft({ title, body: text })];
                    await this.saveParityState(store, { quickDrafts: next });
                }
                else if (op === "quick-draft-delete") {
                    const drafts = (Array.isArray(state.quickDrafts) ? state.quickDrafts : []);
                    await this.saveParityState(store, {
                        quickDrafts: deleteQuickDraft(drafts, this.str(body.id, "id", 80)),
                    });
                }
                else if (op === "content-type-register") {
                    const next = registerContentType(this.parityContentStore(store), body.input);
                    await this.saveParityState(store, { contentTypes: JSON.parse(serialiseContentStore(next)) });
                }
                else if (op === "taxonomy-register") {
                    const next = registerTaxonomy(this.parityContentStore(store), body.def);
                    await this.saveParityState(store, { contentTypes: JSON.parse(serialiseContentStore(next)) });
                }
                else if (op === "term-add") {
                    const term = body.term;
                    const next = addTerm(this.parityContentStore(store), this.str(body.taxonomy, "taxonomy", 80), {
                        slug: this.str(term?.slug, "slug", 80),
                        label: this.str(term?.label, "label", 120),
                        ...(term?.parent ? { parent: this.str(term.parent, "parent", 80) } : {}),
                    });
                    await this.saveParityState(store, { contentTypes: JSON.parse(serialiseContentStore(next)) });
                }
                else if (op === "entry-save") {
                    const typeSlug = this.str(body.typeSlug, "typeSlug", 80);
                    const input = body.input;
                    const result = body.entryId
                        ? updateEntry(this.parityContentStore(store), typeSlug, this.str(body.entryId, "entryId", 120), input)
                        : createEntry(this.parityContentStore(store), typeSlug, input);
                    await this.saveParityState(store, {
                        contentTypes: JSON.parse(serialiseContentStore(result.store)),
                    });
                    const type = getContentType(result.store, typeSlug);
                    return {
                        status: 200,
                        json: {
                            ok: true, draft: true,
                            entry: { ...result.entry, permalink: type ? entryPermalink(type, result.entry) : "" },
                            ...(await this.parityBundle(store, session)),
                        },
                    };
                }
                else if (op === "entry-delete") {
                    const next = deleteEntry(this.parityContentStore(store), this.str(body.typeSlug, "typeSlug", 80), this.str(body.entryId, "entryId", 120));
                    await this.saveParityState(store, { contentTypes: JSON.parse(serialiseContentStore(next)) });
                }
                else if (op === "theme-install") {
                    const result = installTheme(this.parityThemeLibrary(store), THEME_PRESETS, {
                        manifest: body.manifest,
                    });
                    await this.saveParityState(store, { themeLibrary: result.state });
                    return { status: 200, json: { ok: true, draft: true, theme: result.theme, ...(await this.parityBundle(store, session)) } };
                }
                else if (op === "theme-child") {
                    const result = createChildTheme(this.parityThemeLibrary(store), THEME_PRESETS, {
                        name: this.str(body.name, "name", 80),
                        parentId: this.str(body.parentId, "parentId", 80),
                        overrides: (body.overrides ?? {}),
                    });
                    await this.saveParityState(store, { themeLibrary: result.state });
                }
                else if (op === "theme-delete") {
                    const next = deleteTheme(this.parityThemeLibrary(store), this.str(body.id, "id", 80));
                    await this.saveParityState(store, { themeLibrary: next });
                }
                else if (op === "theme-preview") {
                    const preview = previewTheme(this.parityThemeLibrary(store), THEME_PRESETS, this.str(body.id, "id", 80));
                    return {
                        status: 200,
                        json: { ok: true, preview: { theme: preview.theme, diff: preview.diff, summary: preview.summary } },
                    };
                }
                else if (op === "theme-activate") {
                    // Returns the risk warning + a manifest the existing
                    // themes/apply route applies behind its build gate.
                    const library = this.parityThemeLibrary(store);
                    const id = this.str(body.id, "id", 80);
                    const preset = resolveTheme(library, THEME_PRESETS, id);
                    return {
                        status: 200,
                        json: {
                            ok: true,
                            warning: themeActivationWarning(library, THEME_PRESETS, id),
                            manifest: themeManifest(preset),
                            theme: { id: preset.id, name: preset.name },
                        },
                    };
                }
                else if (op === "theme-activated") {
                    const result = activateTheme(this.parityThemeLibrary(store), THEME_PRESETS, this.str(body.id, "id", 80), { confirmed: true });
                    if (!result.ok)
                        throw new EditorError("KE-THEME", result.warning);
                    await this.saveParityState(store, { themeLibrary: result.state });
                }
                else if (op === "site-template-save") {
                    const result = editSiteTemplate(this.paritySiteEditor(store), this.str(body.id, "id", 120), this.str(body.source, "source", 100000));
                    await this.saveParityState(store, { siteEditor: result.state });
                    return { status: 200, json: { ok: true, draft: true, warning: result.warning, ...(await this.parityBundle(store, session)) } };
                }
                else if (op === "site-part-save") {
                    const result = editTemplatePart(this.paritySiteEditor(store), this.str(body.id, "id", 120), this.str(body.source, "source", 100000));
                    await this.saveParityState(store, { siteEditor: result.state });
                    return { status: 200, json: { ok: true, draft: true, warning: result.warning, ...(await this.parityBundle(store, session)) } };
                }
                else if (op === "site-template-create") {
                    const result = createSiteTemplate(this.paritySiteEditor(store), {
                        kind: this.str(body.kind, "kind", 24),
                        name: this.str(body.name, "name", 120),
                    });
                    await this.saveParityState(store, { siteEditor: result.state });
                }
                else if (op === "site-template-revert") {
                    const result = revertSiteTemplate(this.paritySiteEditor(store), this.str(body.id, "id", 120));
                    await this.saveParityState(store, { siteEditor: result.state });
                }
                else if (op === "site-part-revert") {
                    const result = revertTemplatePart(this.paritySiteEditor(store), this.str(body.id, "id", 120));
                    await this.saveParityState(store, { siteEditor: result.state });
                }
                else if (op === "assign-template") {
                    const next = assignTemplate(this.paritySiteEditor(store), body.target, this.str(body.templateId, "templateId", 120));
                    await this.saveParityState(store, { siteEditor: next });
                }
                else if (op === "assign-clear") {
                    const next = clearTemplateAssignment(this.paritySiteEditor(store), body.target);
                    await this.saveParityState(store, { siteEditor: next });
                }
                else if (op === "resolve-template") {
                    const resolution = resolveTemplate(this.paritySiteEditor(store), {
                        page: this.str(body.page ?? "", "page", 200) || undefined,
                    });
                    return { status: 200, json: { ok: true, resolution: { template: resolution.template, via: resolution.via } } };
                }
                else if (op === "booking-config") {
                    // The config names the endpoint customer reminders are
                    // POSTed to, so changing it needs settings rights.
                    await this.requireAnyCapability(store, session, ["manage_settings"]);
                    const config = parseReminderConfig(body.config);
                    const problems = validateReminderConfig(config);
                    if (problems.length > 0)
                        throw new EditorError("KE-BOOKING", problems.join(" "));
                    await this.saveParityState(store, { reminderConfig: config });
                }
                else if (op === "booking-add") {
                    const raw = body.booking;
                    const bookings = (Array.isArray(state.bookings) ? state.bookings : []);
                    const booking = {
                        id: `booking-${Date.now().toString(36)}`,
                        serviceId: this.str(raw?.serviceId ?? "service", "serviceId", 80),
                        serviceName: this.str(raw?.serviceName ?? "Appointment", "serviceName", 120),
                        date: this.str(raw?.date, "date", 16),
                        start: this.str(raw?.start, "start", 8),
                        end: this.str(raw?.end ?? raw?.start, "end", 8),
                        customerName: this.str(raw?.customerName, "customerName", 120),
                        email: this.str(raw?.email ?? "", "email", 200),
                        phone: this.str(raw?.phone ?? "", "phone", 40),
                        notes: this.str(raw?.notes ?? "", "notes", 500),
                        status: raw?.status === "pending" ? "pending" : "confirmed",
                        reference: this.str(raw?.reference ?? `BK-${bookings.length + 1}`, "reference", 40),
                        createdAt: new Date(this.now()).toISOString(),
                        remindersSent: [],
                    };
                    await this.saveParityState(store, { bookings: [...bookings, booking] });
                }
                else if (op === "booking-delete") {
                    const bookings = (Array.isArray(state.bookings) ? state.bookings : []);
                    await this.saveParityState(store, {
                        bookings: bookings.filter((b) => b.id !== this.str(body.bookingId, "bookingId", 120)),
                    });
                }
                else if (op === "booking-reminder-sent") {
                    const bookings = (Array.isArray(state.bookings) ? state.bookings : []);
                    await this.saveParityState(store, {
                        bookings: markReminderSent(bookings, this.str(body.bookingId, "bookingId", 120), this.str(body.key, "key", 120)),
                    });
                }
                else if (op === "booking-reminders-send") {
                    // Send due reminders to the owner's configured https
                    // endpoint only. No endpoint saved = nothing is sent
                    // (results come back "skipped"); a reminder is marked
                    // sent in the saved bookings only on a 2xx answer.
                    await this.requireAnyCapability(store, session, ["manage_settings"]);
                    const bookings = (Array.isArray(state.bookings) ? state.bookings : []);
                    const config = parseReminderConfig(state.reminderConfig ?? DEFAULT_REMINDER_CONFIG);
                    const outcome = await sendBookingReminders(bookings, config, {
                        now: new Date(this.now()),
                        ...(this.ctx.fetchFn ? { fetchFn: this.ctx.fetchFn } : {}),
                        settings: { businessName: store.project().name ?? "", timezone: "Europe/London" },
                    });
                    if (outcome.sent > 0) {
                        await this.saveParityState(store, { bookings: outcome.bookings });
                    }
                    await this.audit(session.username, "booking-reminders-send", `Booking reminders: ${outcome.sent} sent, ${outcome.failed} failed, ${outcome.skipped} skipped`);
                    return {
                        status: 200,
                        json: {
                            ok: true, draft: true,
                            reminders: {
                                sent: outcome.sent, failed: outcome.failed, skipped: outcome.skipped,
                                results: outcome.results,
                            },
                            ...(await this.parityBundle(store, session)),
                        },
                    };
                }
                else if (op === "media-plan") {
                    const image = body.image;
                    const ops = (Array.isArray(body.ops) ? body.ops : []);
                    const problems = validateMediaEdit(image, ops);
                    if (problems.length > 0) {
                        return { status: 200, json: { ok: false, problems } };
                    }
                    return { status: 200, json: { ok: true, plan: planMediaEdit(image, ops) } };
                }
                else if (op === "seo-origin") {
                    await this.saveParityState(store, { seoOrigin: this.str(body.origin ?? "", "origin", 300).trim() });
                    return { status: 200, json: { ok: true, draft: true, tools: this.parityTools(store) } };
                }
                else if (op === "seo-save") {
                    const file = safeRelPath(this.str(body.file, "file", 300));
                    const source = store.files().read(file);
                    if (source === null)
                        throw new EditorError("KE-NOTFOUND", "That page does not exist.");
                    const edit = (body.edit ?? {});
                    const next = applySeoToSource(source, {
                        title: this.str(edit.title ?? "", "title", 300),
                        description: this.str(edit.description ?? "", "description", 600),
                        canonical: this.str(edit.canonical ?? "", "canonical", 600),
                        ogImage: this.str(edit.ogImage ?? "", "ogImage", 600),
                        robots: this.str(edit.robots ?? "", "robots", 60),
                    });
                    await store.writeSource(file, next);
                    return { status: 200, json: { ok: true, draft: true, tools: this.parityTools(store) } };
                }
                else if (op === "seo-fill-canonicals") {
                    const tools = this.parityTools(store);
                    const filled = fillCanonicals(tools.pages, tools.seo.origin);
                    for (let i = 0; i < filled.length; i += 1) {
                        const page = tools.pages[i];
                        const next = filled[i].source;
                        if (next !== page.source)
                            await store.writeSource(page.file, next);
                    }
                    return { status: 200, json: { ok: true, draft: true, tools: this.parityTools(store) } };
                }
                else if (op === "form-def") {
                    // The Web3Forms key never lands in project files
                    // (kelik.json is exported/committed): the browser keeps
                    // it for the session and passes it only at insert time,
                    // where it becomes the form's public KEY line.
                    const def = { ...(body.def ?? {}) };
                    delete def.key;
                    await this.saveParityState(store, { formDef: def });
                    return { status: 200, json: { ok: true, draft: true, tools: this.parityTools(store) } };
                }
                else if (op === "form-insert") {
                    const file = safeRelPath(this.str(body.file, "file", 300));
                    const source = store.files().read(file);
                    if (source === null)
                        throw new EditorError("KE-NOTFOUND", "That page does not exist.");
                    const def = { ...this.parityTools(store).forms.def };
                    const sessionKey = typeof body.key === "string" ? body.key.trim() : "";
                    if (sessionKey)
                        def.key = sessionKey;
                    const problems = validateFormDef(def);
                    if (problems.length > 0) {
                        return { status: 200, json: { ok: false, message: problems.join(" ") } };
                    }
                    await store.writeSource(file, insertFormIntoPage(source, def));
                    return { status: 200, json: { ok: true, draft: true, tools: this.parityTools(store) } };
                }
                else if (op === "form-test") {
                    const def = this.parityTools(store).forms.def;
                    const values = (body.values ?? {});
                    const raw = {};
                    for (const field of def.fields)
                        raw[field.name] = String(values[field.name] ?? "");
                    const result = validateSubmission(def, raw, { fillSeconds: 30 });
                    let stored = false;
                    if (result.spam.verdict !== "spam" && Object.keys(result.errors).length === 0
                        && this.currentBackend(store) === "local") {
                        const enquiry = submissionToEnquiry(def, result);
                        const local = this.readLocalInbox(store);
                        this.writeLocalInbox(store, local.store, [
                            { ...enquiry, form_name: enquiry.form, data: JSON.stringify(enquiry) },
                            ...local.rows,
                        ]);
                        stored = true;
                    }
                    return {
                        status: 200,
                        json: {
                            ok: true,
                            verdict: result.spam.verdict, reasons: result.spam.reasons,
                            errors: result.errors, stored,
                            backend: this.currentBackend(store),
                        },
                    };
                }
                else if (op === "health-facts") {
                    await this.saveParityState(store, { healthFacts: body.facts });
                    return { status: 200, json: { ok: true, draft: true, tools: this.parityTools(store) } };
                }
                else if (op === "health-backup-now") {
                    const { state } = this.parityConfig(store);
                    const saved = (state.healthFacts && typeof state.healthFacts === "object"
                        ? state.healthFacts : {});
                    await this.saveParityState(store, {
                        healthFacts: { ...saved, lastBackupAt: new Date(this.now()).toISOString() },
                    });
                    return { status: 200, json: { ok: true, draft: true, tools: this.parityTools(store) } };
                }
                else if (op === "deploy-add-files") {
                    const target = this.str(body.target ?? "vercel", "target", 30);
                    if (target !== "vercel" && target !== "github-pages") {
                        throw new EditorError("KE-REQUEST", "That deploy target was not understood.");
                    }
                    const tools = this.parityTools(store);
                    const files = tools.deploy[target]?.files ?? {};
                    for (const [rel, content] of Object.entries(files)) {
                        await store.writeSource(safeRelPath(rel), content);
                    }
                    return {
                        status: 200,
                        json: { ok: true, draft: true, added: Object.keys(files), tools: this.parityTools(store) },
                    };
                }
                else if (op === "source-save") {
                    const file = safeRelPath(this.str(body.file, "file", 300));
                    const source = this.str(body.source ?? "", "source", 200000);
                    const project = store.project();
                    const page = project.pages.find((pg) => pg.file === file);
                    if (!page)
                        throw new EditorError("KE-NOTFOUND", "That page does not exist.");
                    const compiled = compilePage(project, overlayProvider(store.files(), { [file]: source }), file, page.path, "html");
                    if (compiled.hasErrors) {
                        return {
                            status: 200,
                            json: {
                                ok: false,
                                message: "That source does not compile, so nothing was saved. Fix the errors in Diagnostics first.",
                                diagnostics: compiled.diagnostics,
                            },
                        };
                    }
                    await store.writeSource(file, source);
                    return { status: 200, json: { ok: true, draft: true, tools: this.parityTools(store) } };
                }
                else {
                    throw new EditorError("KE-REQUEST", "That action was not understood.");
                }
            }
            catch (err) {
                if (err instanceof EditorError)
                    throw err;
                throw new EditorError("KE-PARITY", err instanceof Error ? err.message : "That change was refused.");
            }
            await this.audit(session.username, "parity-op", `Parity screen action: ${op}`);
            return { status: 200, json: { ok: true, draft: true, ...(await this.parityBundle(store, session)) } };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /* ---------------- Builder (spec 3.20.1) ----------------
       Kelik Builder is a visible Studio sidebar entry for every
       site. Blocks are ordinary Kelik source (top-level BODY
       nodes); every operation writes through the build gate and
       publish stays verify-gated on the Publish screen. */
    /** Builder blocks enriched with per-device CSS panel values. */
    builderBlocks(source) {
        const nav = listNavigator(source);
        const enrich = (node) => {
            let styles = { desktop: {}, tablet: {}, mobile: {}, hover: {}, active: {}, focus: {} };
            let elementCss = { desktop: "", tablet: "", mobile: "", hover: "", active: "", focus: "" };
            let attrs = {};
            if (node.styleable) {
                try {
                    const sp = getElementStyleProps(source, node.index, node.path);
                    styles = { desktop: sp.base, tablet: sp.tablet, mobile: sp.mobile, hover: sp.hover, active: sp.active, focus: sp.focus };
                    elementCss = {
                        desktop: readElementCss(source, node.index, "desktop", node.path),
                        tablet: readElementCss(source, node.index, "tablet", node.path),
                        mobile: readElementCss(source, node.index, "mobile", node.path),
                        hover: readElementCss(source, node.index, "hover", node.path),
                        active: readElementCss(source, node.index, "active", node.path),
                        focus: readElementCss(source, node.index, "focus", node.path),
                    };
                    attrs = getElementAttrs(source, node.index, node.path);
                }
                catch { /* element without style props */ }
            }
            return { ...node, styles, elementCss, attrs, children: node.children.map(enrich) };
        };
        return listBlocks(source).map((b) => {
            const root = nav[b.index];
            const enriched = root ? enrich(root) : null;
            return {
                ...b,
                styles: enriched?.styles ?? { desktop: {}, tablet: {}, mobile: {}, hover: {}, active: {}, focus: {} },
                elementCss: enriched?.elementCss ?? { desktop: "", tablet: "", mobile: "", hover: "", active: "", focus: "" },
                attrs: enriched?.attrs ?? {},
                visibility: root?.visibility ?? { desktop: true, tablet: true, mobile: true },
                navigator: enriched?.children ?? [],
            };
        });
    }
    builderPage(store, file) {
        const project = store.project();
        const pages = project.pages.length > 0
            ? project.pages
            : [{ file: project.entry, path: "index.html", label: "Home" }];
        const page = pages.find((p) => p.file === file) ?? pages[0];
        const source = store.files().read(page.file);
        if (source === null)
            throw new EditorError("KE-NOTFOUND", "That page does not exist.");
        return { ...page, source };
    }
    /**
     * Same header/footer rule: does the shared layout already
     * provide a HEADER/FOOTER for this page? (LAYOUT "none" opts
     * out.) Simple-start fills must not duplicate that chrome.
     */
    sharedChrome(store, pageSource) {
        const none = { sharedHeader: false, sharedFooter: false };
        if (/^\s*LAYOUT\s+"none"/mi.test(pageSource))
            return none;
        const project = store.project();
        const layoutName = defaultLayoutName(project.layouts, store.files().read("layouts/main.kelik") !== null);
        if (!layoutName)
            return none;
        const layoutSource = store.files().read(project.layouts[layoutName] ?? `layouts/${layoutName}.kelik`);
        if (!layoutSource)
            return none;
        return {
            sharedHeader: /^\s*HEADER\s*$/m.test(layoutSource),
            sharedFooter: /^\s*FOOTER\s*$/m.test(layoutSource),
        };
    }
    async builderRoutes(req, store, session, rest) {
        const sub = rest[0];
        const project = store.project();
        const pages = (project.pages.length > 0
            ? project.pages
            : [{ file: project.entry, path: "index.html", label: "Home" }]).map((p) => ({ file: p.file, path: p.path, label: p.label }));
        if (req.method === "GET") {
            const wanted = sub ? decodeURIComponent(rest.join("/")) : pages[0]?.file ?? "";
            const page = this.builderPage(store, wanted);
            return {
                status: 200,
                json: {
                    ok: true,
                    pages,
                    page: { file: page.file, path: page.path, label: page.label },
                    blocks: this.builderBlocks(page.source),
                    cssGroups: CSS_PANEL_GROUPS,
                    displayFields: DISPLAY_PANEL_FIELDS,
                    fontOptions: FONT_PANEL_OPTIONS,
                    palette: BLOCK_PALETTE.map((b) => ({
                        id: b.id, name: b.name, description: b.description, category: b.category,
                    })),
                    siteClasses: listSiteClasses(page.source),
                    customCss: readCustomCss(page.source),
                    layers: (() => { try {
                        return listLayers(page.source);
                    }
                    catch {
                        return [];
                    } })(),
                    classes: (() => { try {
                        return listClasses(page.source);
                    }
                    catch {
                        return [];
                    } })(),
                    fonts: [...this.customFontEntries(store), ...searchFonts("")],
                    templates: listTemplates(this.projectFiles(store)),
                },
            };
        }
        if (sub === "op" && req.method === "POST") {
            const body = this.bodyObject(req, [
                "file", "op", "blockId", "index", "to", "props", "path", "value", "source", "device",
                "name", "locked", "style", "fromSection", "fromPath", "toSection", "toPath",
                "className", "newName", "variant", "family", "fontKind", "target",
                "templateFile", "riskConfirmed", "url", "description",
            ]);
            const page = this.builderPage(store, safeRelPath(this.str(body.file, "file", 300)));
            const op = this.str(body.op, "op", 32);
            const index = typeof body.index === "number" ? body.index : -1;
            const nodePath = typeof body.path === "string" ? body.path : "self";
            // Locked layers refuse edit/delete/move in plain English.
            // Renaming/unlocking, copying and restoring stay allowed.
            if (index >= 0 && !["layer-rename", "layer-lock", "copy", "copy-style", "restore", "add", "import-url", "describe-page"].includes(op)) {
                try {
                    // Text ops carry "<nodePath>#<field>"; the lock check
                    // addresses the node itself.
                    assertUnlocked(page.source, { section: index, path: nodePath.split("#")[0] || "self" }, op === "remove" || op === "remove-element" ? "delete" : op === "move" || op === "move-into" ? "move" : "edit");
                }
                catch (err) {
                    throw new EditorError("KE-BUILDER", err instanceof Error ? err.message : "That block is locked.");
                }
            }
            let next;
            let fillInfo = null;
            try {
                if (op === "add") {
                    next = addBlock(page.source, this.str(body.blockId, "blockId", 64), typeof body.to === "number" ? body.to : undefined).source;
                }
                else if (op === "move") {
                    next = moveBlock(page.source, index, typeof body.to === "number" ? body.to : index);
                }
                else if (op === "copy") {
                    return { status: 200, json: { ok: true, fragment: copySection(page.source, index) } };
                }
                else if (op === "paste") {
                    next = pasteSection(page.source, this.str(body.value, "value", 100000), index + 1);
                }
                else if (op === "duplicate") {
                    next = duplicateBlock(page.source, index);
                }
                else if (op === "remove") {
                    next = removeBlock(page.source, index);
                }
                else if (op === "remove-element") {
                    // Delete ONE element inside a block (e.g. the supporting
                    // line under a heading); siblings and block stay.
                    next = removeElement(page.source, { section: index, path: nodePath });
                }
                else if (op === "add-into") {
                    // Palette block dropped ON a section/container nests inside.
                    const toSection = typeof body.toSection === "number" ? body.toSection : index;
                    const toPath = typeof body.toPath === "string" ? body.toPath : "self";
                    const toIndex = typeof body.to === "number" && Number.isInteger(body.to) && body.to >= 0
                        ? body.to : undefined;
                    next = addBlockIntoContainer(page.source, this.str(body.blockId, "blockId", 64), { section: toSection, path: toPath }, toIndex);
                }
                else if (op === "props") {
                    if (body.props === null || typeof body.props !== "object" || Array.isArray(body.props)) {
                        throw new EditorError("KE-BUILDER", "Block settings were not understood.");
                    }
                    const raw = body.props;
                    const props = {};
                    for (const key of ["color", "background", "padding", "align"]) {
                        if (raw[key] !== undefined)
                            props[key] = this.str(raw[key], key, 120);
                    }
                    next = applyBlockProps(page.source, index, props);
                }
                else if (op === "classes") {
                    next = setElementClasses(page.source, index, typeof body.path === "string" ? body.path : "self", this.str(body.value, "value", 300));
                }
                else if (op === "id") {
                    next = setElementId(page.source, index, typeof body.path === "string" ? body.path : "self", this.str(body.value, "value", 120));
                }
                else if (op === "visibility") {
                    const deviceRaw = typeof body.device === "string" ? body.device : "desktop";
                    if (!["desktop", "tablet", "mobile"].includes(deviceRaw)) {
                        throw new EditorError("KE-BUILDER", "That device was not understood.");
                    }
                    next = setElementVisibility(page.source, index, typeof body.path === "string" ? body.path : "self", deviceRaw, this.str(body.value, "value", 16) === "show");
                }
                else if (op === "css-panel" || op === "element-css") {
                    const deviceRaw = typeof body.device === "string" ? body.device : "desktop";
                    if (!["desktop", "tablet", "mobile", "hover", "active", "focus"].includes(deviceRaw)) {
                        throw new EditorError("KE-BUILDER", "That device was not understood.");
                    }
                    const device = deviceRaw;
                    const nodePath = typeof body.path === "string" ? body.path : "self";
                    if (op === "element-css") {
                        next = applyElementCss(page.source, index, this.str(body.value, "value", 20000), device, nodePath);
                    }
                    else {
                        if (body.props === null || typeof body.props !== "object" || Array.isArray(body.props)) {
                            throw new EditorError("KE-BUILDER", "Block settings were not understood.");
                        }
                        const props = {};
                        for (const [key, value] of Object.entries(body.props)) {
                            props[key] = this.str(value, key, 500);
                        }
                        next = applyCssPanelProps(page.source, index, props, device, nodePath);
                    }
                }
                else if (op === "display-panel") {
                    if (body.props === null || typeof body.props !== "object" || Array.isArray(body.props)) {
                        throw new EditorError("KE-BUILDER", "Display rules were not understood.");
                    }
                    const props = {};
                    for (const [key, value] of Object.entries(body.props)) {
                        props[key] = this.str(value, key, 500);
                    }
                    next = applyDisplayProps(page.source, index, props, nodePath);
                }
                else if (op === "attrs") {
                    const attrs = {};
                    for (const line of this.str(body.value, "value", 4000).split("\n")) {
                        const trimmed = line.trim();
                        if (trimmed === "")
                            continue;
                        const eq = trimmed.indexOf("=");
                        if (eq === -1)
                            throw new EditorError("KE-BUILDER", "Write one custom attribute per line, like data-track=hero-cta.");
                        attrs[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
                    }
                    next = setElementAttrs(page.source, index, nodePath, attrs);
                }
                else if (op === "custom-css") {
                    next = applyCustomCss(page.source, this.str(body.value, "value", 20000));
                }
                else if (op === "text") {
                    next = setSectionText(page.source, index, this.str(body.path, "path", 300), this.str(body.value, "value"));
                }
                else if (op === "layer-rename") {
                    next = renameLayer(page.source, { section: index, path: nodePath }, typeof body.name === "string" && body.name.trim() !== "" ? body.name : null);
                }
                else if (op === "layer-lock") {
                    next = setLayerLocked(page.source, { section: index, path: nodePath }, body.locked === true);
                }
                else if (op === "copy-style") {
                    return {
                        status: 200,
                        json: { ok: true, style: extractStyleProps(page.source, { section: index, path: nodePath }) },
                    };
                }
                else if (op === "paste-style") {
                    if (body.style === null || typeof body.style !== "object" || Array.isArray(body.style)) {
                        throw new EditorError("KE-BUILDER", "Copy a style first.");
                    }
                    const style = {};
                    for (const [key, value] of Object.entries(body.style)) {
                        style[key] = this.str(value, key, 300);
                    }
                    next = applyStyleProps(page.source, style, { section: index, path: nodePath });
                }
                else if (op === "inline-text") {
                    next = applyInlineTextEdit(page.source, { section: index, path: nodePath }, this.str(body.value, "value", 5000));
                }
                else if (op === "move-into") {
                    const fromSection = typeof body.fromSection === "number" ? body.fromSection : index;
                    const fromPath = typeof body.fromPath === "string" ? body.fromPath : "self";
                    const toSection = typeof body.toSection === "number" ? body.toSection : index;
                    const toPath = typeof body.toPath === "string" ? body.toPath : "self";
                    assertUnlocked(page.source, { section: fromSection, path: fromPath }, "move");
                    next = moveBlockIntoContainer(page.source, { section: fromSection, path: fromPath }, { section: toSection, path: toPath }, typeof body.to === "number" ? body.to : 0);
                }
                else if (op === "class-rename") {
                    next = renameClass(page.source, this.str(body.className, "className", 80), this.str(body.newName, "newName", 80));
                }
                else if (op === "class-delete") {
                    const className = this.str(body.className, "className", 80);
                    const info = listClasses(page.source).find((c) => c.name === className);
                    if (body.riskConfirmed !== true) {
                        return {
                            status: 200,
                            json: {
                                ok: false, code: "KE-RISK",
                                message: `Risk warning: ${info ? classDeleteWarning(info) : `Deleting .${className} removes that styling everywhere it is used.`} Confirm you understand before deleting.`,
                            },
                        };
                    }
                    next = deleteClass(page.source, className);
                }
                else if (op === "class-edit") {
                    if (body.props === null || typeof body.props !== "object" || Array.isArray(body.props)) {
                        throw new EditorError("KE-BUILDER", "Class props were not understood.");
                    }
                    const props = {};
                    for (const [key, value] of Object.entries(body.props)) {
                        props[key] = this.str(value, key, 300);
                    }
                    next = editClassProps(page.source, this.str(body.className, "className", 80), props, (typeof body.variant === "string" ? body.variant : "base"));
                }
                else if (op === "font-apply") {
                    const family = this.str(body.family, "family", 80);
                    const kind = typeof body.fontKind === "string" ? body.fontKind : "";
                    const font = [...this.customFontEntries(store), ...searchFonts("")].find((f) => f.family === family && (kind === "" || f.source.kind === kind));
                    if (!font)
                        throw new EditorError("KE-BUILDER", "That font is not in the library.");
                    const target = body.target === "heading" || body.target === "both" ? body.target : "body";
                    next = applyFontToSource(page.source, font.family, font, { target }).source;
                }
                else if (op === "template-edit") {
                    const templateFile = safeRelPath(this.str(body.templateFile, "templateFile", 300));
                    const files = this.projectFiles(store);
                    const template = listTemplates(files).find((t) => t.file === templateFile);
                    if (!template)
                        throw new EditorError("KE-BUILDER", "That template was not found in this project.");
                    if (body.riskConfirmed !== true) {
                        return {
                            status: 200,
                            json: { ok: false, code: "KE-RISK", message: `Risk warning: ${templateEditWarning(template)} Confirm you understand before saving.` },
                        };
                    }
                    const result = applyTemplateEdit(files, templateFile, this.str(body.source, "source", 100000));
                    await store.writeSource(templateFile, result.files[templateFile]);
                    await this.audit(session.username, "builder-template", `Template ${templateFile} edited`);
                    return {
                        status: 200,
                        json: {
                            ok: true, draft: true, warning: result.warning,
                            blocks: this.builderBlocks(page.source),
                            templates: listTemplates(this.projectFiles(store)),
                            source: page.source,
                        },
                    };
                }
                else if (op === "import-url" || op === "describe-page") {
                    // Simple-start fill: import a public page, or build the
                    // page from one plain sentence. Both replace the page
                    // content (existing header/footer, shared-layout chrome,
                    // SHOP and FORM blocks are kept — see url-import.ts), so
                    // a page with real content needs the risk confirmation
                    // first; that first call returns a preview, writes
                    // nothing, and the UI re-sends with riskConfirmed: true.
                    const shared = this.sharedChrome(store, page.source);
                    const result = op === "import-url"
                        ? await importFromUrl(this.str(body.url ?? body.value, "url", 2000), {
                            existingSource: page.source,
                            ...shared,
                            ...(this.ctx.fetchFn ? { fetchFn: this.ctx.fetchFn } : {}),
                        })
                        : describePage(this.str(body.description ?? body.value, "description", 2000), {
                            existingSource: page.source,
                            name: typeof body.name === "string" ? this.str(body.name, "name", 120) : undefined,
                            ...shared,
                        });
                    fillInfo = {
                        kind: result.fill.kind,
                        title: result.fill.title,
                        warnings: result.warnings,
                        chrome: result.chrome,
                        sections: result.sectionKinds,
                        summary: result.fill.summary,
                        ...(result.extracted
                            ? {
                                extracted: {
                                    url: result.extracted.url,
                                    title: result.extracted.title,
                                    description: result.extracted.description,
                                    headerText: result.extracted.headerText,
                                    navLinks: result.extracted.navLinks,
                                    footerText: result.extracted.footerText,
                                    footerLinks: result.extracted.footerLinks,
                                    images: result.extracted.images,
                                },
                            }
                            : {}),
                    };
                    if (body.riskConfirmed !== true && pageHasRealContent(page.source)) {
                        return {
                            status: 200,
                            json: {
                                ok: false, code: "KE-RISK",
                                message: "Risk warning: this replaces the page's current content with the " +
                                    (op === "import-url" ? "imported" : "described") +
                                    " sections. The header, footer, shop and form blocks are kept, and nothing is published — the change lands as a draft you can undo. Confirm you understand before replacing.",
                                fill: { ...fillInfo, previewSource: result.source },
                            },
                        };
                    }
                    next = result.source;
                }
                else if (op === "restore") {
                    next = this.str(body.source, "source", 200000);
                }
                else {
                    throw new EditorError("KE-BUILDER", "That Builder action was not understood.");
                }
            }
            catch (err) {
                if (err instanceof EditorError)
                    throw err;
                if (err instanceof UrlImportError)
                    throw new EditorError("KE-IMPORT", err.message);
                throw new EditorError("KE-BUILDER", err instanceof Error ? err.message : "That Builder action failed.");
            }
            await this.writeShopSource(store, page, next);
            await this.audit(session.username, "builder-op", `Builder ${op} on ${page.file}`);
            return {
                status: 200,
                json: {
                    ok: true, draft: true, blocks: this.builderBlocks(next),
                    customCss: readCustomCss(next), source: page.source, nextSource: next,
                    layers: (() => { try {
                        return listLayers(next);
                    }
                    catch {
                        return [];
                    } })(),
                    classes: (() => { try {
                        return listClasses(next);
                    }
                    catch {
                        return [];
                    } })(),
                    templates: listTemplates(this.projectFiles(store)),
                    ...(fillInfo ? { fill: fillInfo } : {}),
                },
            };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /* ---------------- database choice (spec 3.14) ---------------- */
    /** All DATA schemas across the site's pages (+ blog posts). */
    siteDataTables(store) {
        const project = store.project();
        const byName = new Map();
        for (const page of project.pages) {
            const source = store.files().read(page.file);
            if (source === null)
                continue;
            const parsed = parse(source);
            if (!parsed.ast?.page)
                continue;
            for (const table of extractDataSchema(parsed.ast.page)) {
                if (!byName.has(table.name))
                    byName.set(table.name, table);
            }
        }
        if (project.blog) {
            const prepared = prepareBlog(project, store.files(), new Date(this.now()));
            const indexSource = prepared?.files.read("src/blog.kelik");
            if (indexSource) {
                const parsed = parse(indexSource);
                const posts = parsed.ast?.page
                    ? extractDataSchema(parsed.ast.page).find((t) => t.name === "posts")
                    : undefined;
                if (posts && !byName.has("posts"))
                    byName.set("posts", posts);
            }
        }
        return [...byName.values()].filter((t) => t.backend !== "local" || t.name === "posts");
    }
    /** RECORD snapshot rows for one table (the install seed). */
    snapshotRows(store, table) {
        for (const page of store.project().pages) {
            const source = store.files().read(page.file);
            if (source === null)
                continue;
            const parsed = parse(source);
            const node = parsed.ast?.page?.data.find((t) => t.name === table.name);
            if (node)
                return snapshotRowsFor(node, table);
        }
        return [];
    }
    sqlFactory() {
        return this.ctx.sqlExecutorFactory ?? openSqlExecutor;
    }
    async dbCredentials(store) {
        return store.getDbCredentials ? store.getDbCredentials() : null;
    }
    /** The current backend kind: Studio choice wins, else the live config. */
    currentBackend(store) {
        const project = store.project();
        if (project.database)
            return project.database.backend;
        if (project.live)
            return project.live.backend;
        return null;
    }
    /** Resolve the liveWrite target for the chosen backend (null = not configured). */
    async resolveDbTarget(store, kind, sqlConn, extra) {
        const project = store.project();
        const backend = kind ?? this.currentBackend(store);
        if (backend === null)
            return null;
        const creds = await this.dbCredentials(store);
        if (backend === "mysql" || backend === "postgres") {
            const conn = sqlConn ?? creds?.sql;
            if (!conn)
                return null;
            return { kind: backend, connection: conn, openExecutor: this.sqlFactory() };
        }
        if (backend === "supabase") {
            const url = extra?.supabaseUrl ?? project.database?.url ?? project.live?.url ?? project.supabase?.url;
            const serviceKey = extra?.serviceKey ?? creds?.supabaseServiceKey ?? process.env.KELIK_SUPABASE_SERVICE_KEY;
            if (!url || !serviceKey)
                return null;
            return { kind: "supabase", url, serviceKey };
        }
        if (backend === "github") {
            const repo = extra?.repo ?? project.database?.repo ?? project.live?.repo;
            const token = extra?.githubToken ?? creds?.githubToken ?? process.env.KELIK_GITHUB_TOKEN;
            if (!repo || !token)
                return null;
            return { kind: "github", repo, token };
        }
        const root = store.siteRoot ? store.siteRoot() : process.cwd();
        return { kind: "local", file: `${root}/.kelik-history/live-store.json` };
    }
    /** BackendIO adapter for migrations, per backend kind. */
    async backendIO(store, kind, sqlConn, extra) {
        const target = await this.resolveDbTarget(store, kind, sqlConn, extra);
        if (target === null)
            return null;
        if (target.kind === "mysql" || target.kind === "postgres") {
            return sqlBackendIO(target.kind, target.connection, this.sqlFactory());
        }
        const fetchFn = this.ctx.fetchFn ?? fetch;
        return {
            read: async (table) => {
                if (target.kind === "local")
                    return readLocalTable(target.file, table.name).rows;
                if (target.kind === "supabase") {
                    const res = await fetchFn(`${target.url.replace(/\/+$/, "")}/rest/v1/${encodeURIComponent(table.name)}?select=*&order=created.asc`, { headers: { apikey: target.serviceKey, Authorization: `Bearer ${target.serviceKey}` } });
                    if (!res.ok)
                        throw new Error(`Supabase read failed (${res.status})`);
                    const rows = (await res.json());
                    return rows.map((r) => {
                        const out = {};
                        for (const [k, v] of Object.entries(r))
                            out[k] = v === null || v === undefined ? "" : String(v);
                        return out;
                    });
                }
                if (target.kind !== "github")
                    throw new Error("Unsupported backend for reads.");
                const branch = target.branch ?? "main";
                const res = await fetchFn(`https://raw.githubusercontent.com/${target.repo}/${branch}/data/${encodeURIComponent(table.name)}.json`, { headers: { Accept: "application/json" } });
                if (res.status === 404)
                    return [];
                if (!res.ok)
                    throw new Error(`GitHub read failed (${res.status})`);
                const payload = (await res.json());
                return Array.isArray(payload.rows) ? payload.rows : [];
            },
            write: async (table, rows) => {
                const result = await liveWrite(table, rows, target, { fetchImpl: fetchFn });
                return { ok: result.ok, errors: result.errors };
            },
        };
    }
    /** Record the choice in kelik.json (identifiers only, never secrets). */
    async recordDatabaseChoice(store, database, live) {
        const raw = store.files().read("kelik.json");
        if (raw === null)
            throw new EditorError("KE-PROJECT", "kelik.json not found.");
        const config = JSON.parse(raw);
        config.database = database;
        config.live = live;
        await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
    }
    parseSqlForm(body, dialect) {
        return normaliseSqlConnection({
            database: typeof body.database === "string" ? body.database : "",
            username: typeof body.username === "string" ? body.username : "",
            password: typeof body.password === "string" ? body.password : "",
            host: typeof body.host === "string" ? body.host : undefined,
            port: typeof body.port === "number" ? body.port : undefined,
            tablePrefix: typeof body.tablePrefix === "string" ? body.tablePrefix : undefined,
            ssl: body.ssl === true,
        }, dialect);
    }
    /** Install the chosen database into a site (one time, permanent).
     * Used by the install-time setup wizard AND the Database screen,
     * so the database is set up once at install and never asked again. */
    async installDatabase(store, body, username) {
        const tables = this.siteDataTables(store);
        const backend = this.str(body.backend, "backend", 20);
        const currentDb = this.currentBackend(store);
        if (currentDb !== null) {
            // Locked (Zain rule): the selected database is permanent
            // for this website — no switch, no disconnect, and no
            // re-install onto a different database of the same kind.
            // Export/import into the same database only; changing
            // database means starting over from scratch.
            return { status: 200, json: { ok: false, code: "KE-DB-LOCKED", message: databaseLockedMessage(currentDb) } };
        }
        const nowIso = new Date(this.now()).toISOString();
        if (backend === "mysql" || backend === "postgres") {
            const conn = this.parseSqlForm(body, backend);
            const install = await runSqlInstall(tables, backend, conn, this.sqlFactory());
            if (!install.ok)
                return { status: 200, json: { ok: false, message: install.message } };
            if (!store.setDbCredentials) {
                return { status: 200, json: { ok: false, message: "This Studio cannot store database credentials. Set KELIK_DB_* in the API environment instead." } };
            }
            await store.setDbCredentials({ backend, sql: conn, updatedAt: nowIso });
            // Seed the tables with the site's current content so the
            // live site and the database agree from minute one.
            const io = sqlBackendIO(backend, conn, this.sqlFactory());
            const seeded = [];
            for (const table of tables) {
                const rows = this.snapshotRows(store, table);
                if (rows.length === 0)
                    continue;
                const written = await io.write(table, rows);
                if (written.ok)
                    seeded.push({ table: table.name, rows: rows.length });
            }
            const apiUrl = typeof body.apiUrl === "string" ? body.apiUrl.trim().replace(/\/+$/, "") : "";
            await this.recordDatabaseChoice(store, {
                backend,
                host: conn.host,
                port: conn.port,
                database: conn.database,
                username: conn.username,
                tablePrefix: conn.tablePrefix,
                ssl: conn.ssl,
                installedAt: nowIso,
            }, { backend, ...(apiUrl ? { readUrl: `${apiUrl}/live` } : {}) });
            await this.audit(username, "database-install", `${backend} installed (prefix ${conn.tablePrefix})`, true);
            return {
                status: 200,
                json: {
                    ok: true,
                    message: install.message,
                    progress: install.progress ?? [],
                    tables: install.plan?.tables ?? [],
                    seeded,
                    nextStep: apiUrl
                        ? "Your website will read live data through your API. Publish to refresh the pages."
                        : "Deploy the Kelik API (kelik db create --backend " + backend + ") and add its address here so visitors' browsers can read live data. Until then, publishing keeps the pages up to date from the database.",
                },
            };
        }
        if (backend === "local") {
            const root = store.siteRoot ? store.siteRoot() : process.cwd();
            const target = { kind: "local", file: `${root}/.kelik-history/live-store.json` };
            const seeded = [];
            for (const table of tables) {
                const rows = this.snapshotRows(store, table);
                if (rows.length === 0)
                    continue;
                const result = await liveWrite(table, rows, target);
                if (result.ok)
                    seeded.push({ table: table.name, rows: rows.length });
            }
            await this.recordDatabaseChoice(store, { backend, installedAt: nowIso }, { backend });
            await this.audit(username, "database-install", "local database chosen", true);
            return { status: 200, json: { ok: true, message: "Local-only database is ready. It is permanent for this website and cannot be changed later in Studio — now create the owner login (stored local-only on this computer).", seeded } };
        }
        if (backend === "github") {
            const repo = this.str(body.repo ?? "", "repo", 120).trim();
            if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
                return { status: 200, json: { ok: false, message: "Enter the repository as owner/repo." } };
            }
            const token = typeof body.token === "string" && body.token.trim() !== "" ? body.token.trim() : undefined;
            if (token && store.setDbCredentials) {
                await store.setDbCredentials({ backend, githubToken: token, updatedAt: nowIso });
            }
            const io = await this.backendIO(store, "github", undefined, { repo, githubToken: token });
            const seeded = [];
            if (io) {
                for (const table of tables) {
                    const rows = this.snapshotRows(store, table);
                    if (rows.length === 0)
                        continue;
                    const written = await io.write(table, rows);
                    if (written.ok)
                        seeded.push({ table: table.name, rows: rows.length });
                }
            }
            await this.recordDatabaseChoice(store, { backend, repo, installedAt: nowIso }, { backend, repo });
            await this.audit(username, "database-install", `github database chosen (${repo})`, true);
            return {
                status: 200,
                json: {
                    ok: true,
                    message: io ? "GitHub database connected and seeded with your current content." : "GitHub chosen. Add a GitHub token (here or KELIK_GITHUB_TOKEN) so Studio can write updates.",
                    seeded,
                },
            };
        }
        if (backend === "supabase") {
            const url = this.str(body.url ?? "", "url", 300).trim().replace(/\/+$/, "");
            const anonKey = this.str(body.anonKey ?? "", "anonKey", 500).trim();
            const serviceKey = typeof body.serviceKey === "string" && body.serviceKey.trim() !== "" ? body.serviceKey.trim() : undefined;
            if (!/^https:\/\//.test(url) || anonKey === "") {
                return { status: 200, json: { ok: false, message: "Enter your Supabase project URL and anon key." } };
            }
            if (serviceKey && store.setDbCredentials) {
                await store.setDbCredentials({ backend, supabaseServiceKey: serviceKey, updatedAt: nowIso });
            }
            const raw = store.files().read("kelik.json");
            if (raw === null)
                throw new EditorError("KE-PROJECT", "kelik.json not found.");
            const config = JSON.parse(raw);
            config.supabase = { url, anonKey };
            config.database = { backend, url, installedAt: nowIso };
            config.live = { backend, url, anonKey };
            await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
            await this.audit(username, "database-install", "supabase database chosen", true);
            return {
                status: 200,
                json: {
                    ok: true,
                    message: "Supabase connected. Create the tables with the SQL Studio shows, turn on Row Level Security, and add the public-read policy — then publish.",
                    checklist: [
                        "Run the generated SQL in Supabase → SQL Editor (kelik db create --backend supabase writes it).",
                        "Row Level Security ON for every table.",
                        "Public SELECT policy only on PUBLIC tables.",
                        "Service key stays on this server — never in website files.",
                    ],
                },
            };
        }
        throw new EditorError("KE-REQUEST", "That database choice was not understood.");
    }
    /**
     * Automatic Live API (Zain: no manual API address, no second
     * sign-in). The Studio session already authenticated this
     * request (siteRoutes requireAuth + CSRF on mutations), so the
     * generated SQL API core runs in-process against this website's
     * own connected MySQL/Postgres database as the signed-in owner.
     * Only the admin Live API surface is exposed here — public
     * /live/* reads/orders stay on the deployed generated API.
     */
    async liveApiRoutes(req, store, session, rest) {
        const sub = rest.map((part) => decodeURIComponent(part)).join("/");
        const allowed = sub === "health" ||
            /^admin\/live\/(content|products|orders|forms)(\/[A-Za-z0-9._~-]+)?$/.test(sub);
        if (!allowed)
            throw new EditorError("KE-NOTFOUND", "Not found.");
        const backend = this.currentBackend(store);
        const creds = await this.dbCredentials(store);
        if ((backend !== "mysql" && backend !== "postgres") || !creds?.sql) {
            return {
                status: 409,
                json: {
                    ok: false,
                    error: {
                        code: "db_not_connected",
                        message: "Connect this website's MySQL or Postgres database first (Database screen). After that this screen signs in automatically — there is no API address to type and no second password.",
                    },
                },
            };
        }
        const conn = creds.sql;
        let executor;
        try {
            executor = await this.sqlFactory()(backend, conn);
        }
        catch {
            return {
                status: 502,
                json: {
                    ok: false,
                    error: {
                        code: "db_unreachable",
                        message: `Kelik could not reach the ${backend === "mysql" ? "MySQL" : "Postgres"} server. Check it is running (Database screen shows the connection health), then reload this screen.`,
                    },
                },
            };
        }
        try {
            const handler = createSqlApiHandler(this.siteDataTables(store), backend, conn.tablePrefix, {
                query: (sql, params) => executor.query(sql, params),
                secret: this.liveApiSecret,
                allowedOrigin: req.headers.origin ?? "*",
                trustedUser: { id: session.username, email: session.username, role: "owner" },
            });
            const response = await handler(new Request(`http://kelik-studio.local/${sub}`, {
                method: req.method,
                headers: { "Content-Type": "application/json", ...(req.headers.origin ? { Origin: req.headers.origin } : {}) },
                body: req.method === "GET" || req.method === "HEAD" || req.body === undefined
                    ? undefined
                    : JSON.stringify(req.body),
            }));
            const json = (await response.json().catch(() => ({})));
            if (req.method !== "GET" && response.ok) {
                await this.audit(session.username, "live-api", `${req.method} ${sub}`);
            }
            return { status: response.status, json };
        }
        finally {
            await executor.close().catch(() => undefined);
        }
    }
    async databaseRoutes(req, store, session, rest) {
        const project = store.project();
        const tables = this.siteDataTables(store);
        const sub = rest[0];
        if (sub === undefined && req.method === "GET") {
            const creds = await this.dbCredentials(store);
            // Prefill: the recorded identifiers live in the credential
            // store — surface them (never the password) so the locked
            // database details can be checked without retyping.
            const database = project.database && creds?.sql
                ? {
                    host: creds.sql.host, port: creds.sql.port, database: creds.sql.database,
                    username: creds.sql.username, tablePrefix: creds.sql.tablePrefix, ssl: creds.sql.ssl,
                    ...project.database,
                }
                : project.database;
            return {
                status: 200,
                json: {
                    ok: true,
                    backends: DATABASE_BACKENDS,
                    locked: this.currentBackend(store) !== null,
                    lockedWarning: DATABASE_LOCKED_WARNING,
                    current: this.currentBackend(store),
                    database,
                    live: project.live,
                    passwordSet: creds?.sql?.password ? true : creds?.supabaseServiceKey ? true : creds?.githubToken ? true : false,
                    tables: tables.map((t) => ({ name: t.name, fields: t.fields.map((f) => f.name), backend: t.backend ?? "github" })),
                    supabaseChecklist: [
                        "Create the tables (Studio shows the SQL to paste into Supabase's SQL editor).",
                        "Turn ON Row Level Security for every table.",
                        "Add a public SELECT policy only to tables marked PUBLIC — visitors may read those, nothing else.",
                        "Keep the service key on this server only — it never goes into your website files.",
                    ],
                },
            };
        }
        if (sub === "test" && req.method === "POST") {
            const body = this.bodyObject(req, ["backend", "database", "username", "password", "host", "port", "tablePrefix", "ssl", "repo", "url", "anonKey", "serviceKey", "token", "apiUrl"]);
            const backend = this.str(body.backend, "backend", 20);
            if (backend === "mysql" || backend === "postgres") {
                const conn = this.parseSqlForm(body, backend);
                const result = await testSqlConnection(backend, conn, this.sqlFactory());
                await this.audit(session.username, "database-test", `${backend} connection test: ${result.ok ? "ok" : "failed"}`);
                return { status: 200, json: { ok: result.ok, message: result.message } };
            }
            if (backend === "local") {
                return { status: 200, json: { ok: true, message: "Local storage is ready — data will stay on this computer." } };
            }
            if (backend === "github") {
                const repo = this.str(body.repo ?? "", "repo", 120).trim();
                if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
                    return { status: 200, json: { ok: false, message: "Enter the repository as owner/repo, for example yourname/my-website-data." } };
                }
                const fetchFn = this.ctx.fetchFn ?? fetch;
                try {
                    const res = await fetchFn(`https://api.github.com/repos/${repo}`, {
                        headers: { Accept: "application/vnd.github+json" },
                    });
                    if (res.status === 404) {
                        return { status: 200, json: { ok: false, message: "That repository was not found. Live data needs a public repository — create it on GitHub first, then test again." } };
                    }
                    if (!res.ok)
                        return { status: 200, json: { ok: false, message: `GitHub answered with an error (${res.status}). Try again in a minute.` } };
                    const info = (await res.json());
                    if (info.private) {
                        return { status: 200, json: { ok: false, message: "That repository is private. Live website data must be readable by visitors, so the data repository has to be public (it holds only your published prices and reviews)." } };
                    }
                    return { status: 200, json: { ok: true, message: `Found public repository ${repo}.` } };
                }
                catch {
                    return { status: 200, json: { ok: false, message: "Kelik could not reach GitHub. Check your internet connection and try again." } };
                }
            }
            if (backend === "supabase") {
                const url = this.str(body.url ?? "", "url", 300).trim().replace(/\/+$/, "");
                const anonKey = this.str(body.anonKey ?? "", "anonKey", 500).trim();
                if (!/^https:\/\//.test(url) || anonKey === "") {
                    return { status: 200, json: { ok: false, message: "Enter your Supabase project URL (https://…) and the anon (public) key from Project Settings → API." } };
                }
                const fetchFn = this.ctx.fetchFn ?? fetch;
                try {
                    const res = await fetchFn(`${url}/rest/v1/`, {
                        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
                    });
                    if (!res.ok) {
                        return { status: 200, json: { ok: false, message: `Supabase refused the connection (${res.status}). Check the project URL and anon key.` } };
                    }
                    return { status: 200, json: { ok: true, message: "Connected to Supabase. Remember the RLS checklist before going live." } };
                }
                catch {
                    return { status: 200, json: { ok: false, message: "Kelik could not reach Supabase. Check the URL and your internet connection." } };
                }
            }
            throw new EditorError("KE-REQUEST", "That database choice was not understood.");
        }
        if (sub === "plan" && req.method === "POST") {
            const body = this.bodyObject(req, ["backend", "database", "username", "password", "host", "port", "tablePrefix", "ssl", "apiUrl"]);
            const backend = this.str(body.backend, "backend", 20);
            if (backend !== "mysql" && backend !== "postgres") {
                throw new EditorError("KE-REQUEST", "Table plans are for MySQL and Postgres.");
            }
            const conn = this.parseSqlForm(body, backend);
            const problems = validateSqlConnection(conn, backend);
            if (problems.length > 0)
                return { status: 200, json: { ok: false, message: problems.join(" ") } };
            const executor = await this.sqlFactory()(backend, conn);
            try {
                const existing = await readSqlSchema(executor, backend, conn);
                const plan = planSqlInstall(tables, backend, conn.tablePrefix, existing);
                return {
                    status: 200,
                    json: {
                        ok: true,
                        steps: plan.steps.map((s) => s.describe),
                        tables: plan.tables,
                        note: "Kelik only ever adds tables and columns — it never deletes or changes your existing data.",
                    },
                };
            }
            finally {
                await executor.close().catch(() => undefined);
            }
        }
        if (sub === "install" && req.method === "POST") {
            if (!this.stepUpFresh(session)) {
                throw new EditorError("KE-STEPUP", "Please confirm your password and code to run the installation.");
            }
            const body = this.bodyObject(req, ["backend", "database", "username", "password", "host", "port", "tablePrefix", "ssl", "repo", "url", "anonKey", "serviceKey", "token", "apiUrl", "riskConfirmed"]);
            return this.installDatabase(store, body, session.username);
        }
        if (sub === "logins") {
            // One Studio, one website: logins belong to THIS website
            // and live in ITS selected database (database setup first,
            // one time). Local/GitHub = clearly labelled local-only.
            const backend = this.currentBackend(store);
            const storage = loginStorageFor(backend);
            const readAccounts = async () => {
                if ((backend === "mysql" || backend === "postgres")) {
                    const creds = await this.dbCredentials(store);
                    if (!creds?.sql)
                        throw new EditorError("KE-DB", "No saved database connection. Run the database installation first, then create the owner login.");
                    const executor = await this.sqlFactory()(backend, creds.sql);
                    try {
                        return await sqlReadStudioLogins(executor, backend, creds.sql.tablePrefix);
                    }
                    finally {
                        await executor.close().catch(() => undefined);
                    }
                }
                if (backend === "supabase") {
                    const creds = await this.dbCredentials(store);
                    const url = project.database?.url ?? project.live?.url ?? project.supabase?.url;
                    const key = creds?.supabaseServiceKey ?? process.env.KELIK_SUPABASE_SERVICE_KEY;
                    if (!url || !key)
                        throw new EditorError("KE-DB", "Supabase service key is not saved on this server, so Studio logins cannot be read from your database yet.");
                    const fetchFn = this.ctx.fetchFn ?? fetch;
                    const res = await fetchFn(`${url.replace(/\/+$/, "")}/rest/v1/${studioLoginsTableName("kelik_")}?select=*&order=created_at.asc`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
                    if (!res.ok)
                        throw new EditorError("KE-DB", "The studio_logins table is not ready in Supabase yet. Create it with the SQL Studio shows, keep Row Level Security on, then try again.");
                    const rows = (await res.json());
                    return rows.map((r) => ({ username: String(r.username), role: r.role === "owner" ? "owner" : "editor", hash: String(r.password_hash), salt: String(r.password_salt), totpSecret: String(r.totp_secret), lastTotpStep: Number(r.last_totp_step ?? -1), recoveryHash: r.recovery_hash ? String(r.recovery_hash) : undefined, recoverySalt: r.recovery_salt ? String(r.recovery_salt) : undefined, recoveryUsedAt: r.recovery_used_at ? String(r.recovery_used_at) : undefined, createdAt: String(r.created_at), passwordChangedAt: String(r.password_changed_at) }));
                }
                return store.getLocalStudioLogins ? store.getLocalStudioLogins() : [];
            };
            const writeAccount = async (account, all) => {
                if ((backend === "mysql" || backend === "postgres")) {
                    const creds = await this.dbCredentials(store);
                    if (!creds?.sql)
                        throw new EditorError("KE-DB", "No saved database connection. Run the database installation first.");
                    const executor = await this.sqlFactory()(backend, creds.sql);
                    try {
                        await sqlWriteStudioLogin(executor, backend, creds.sql.tablePrefix, account);
                    }
                    finally {
                        await executor.close().catch(() => undefined);
                    }
                    return;
                }
                if (backend === "supabase") {
                    const creds = await this.dbCredentials(store);
                    const url = project.database?.url ?? project.live?.url ?? project.supabase?.url;
                    const key = creds?.supabaseServiceKey ?? process.env.KELIK_SUPABASE_SERVICE_KEY;
                    if (!url || !key)
                        throw new EditorError("KE-DB", "Supabase service key is not saved on this server.");
                    const fetchFn = this.ctx.fetchFn ?? fetch;
                    const res = await fetchFn(`${url.replace(/\/+$/, "")}/rest/v1/${studioLoginsTableName("kelik_")}`, {
                        method: "POST",
                        headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", Prefer: "resolution=merge-duplicates" },
                        body: JSON.stringify({ username: account.username, role: account.role, password_hash: account.hash, password_salt: account.salt, totp_secret: account.totpSecret, last_totp_step: account.lastTotpStep, recovery_hash: account.recoveryHash ?? null, recovery_salt: account.recoverySalt ?? null, recovery_used_at: account.recoveryUsedAt ?? null, created_at: account.createdAt, password_changed_at: account.passwordChangedAt }),
                    });
                    if (!res.ok)
                        throw new EditorError("KE-DB", "Supabase refused the login write. Check the studio_logins table and Row Level Security, then try again.");
                    return;
                }
                if (!store.setLocalStudioLogins)
                    throw new EditorError("KE-DB", "This Studio cannot store local-only logins.");
                await store.setLocalStudioLogins(all);
            };
            const loginAction = rest[1];
            if (loginAction === undefined && req.method === "GET") {
                let accounts = [];
                let readError = null;
                try {
                    accounts = await readAccounts();
                }
                catch (err) {
                    readError = err instanceof Error ? err.message : "Logins could not be read.";
                }
                return { status: 200, json: { ok: true, backend, storage, isolation: ONE_STUDIO_ONE_WEBSITE, steps: studioSetupSteps({ backend, hasOwnerLogin: accounts.some((a) => a.role === "owner") }), accounts: accounts.map(publicStudioLogin), readError } };
            }
            if (loginAction === "create" && req.method === "POST") {
                if (!this.stepUpFresh(session))
                    throw new EditorError("KE-STEPUP", "Please confirm your password and code to create a Studio login.");
                const body = this.bodyObject(req, ["username", "password", "role", "localOnlyConfirmed"]);
                if (backend === null) {
                    // Database first, always: there is no local-only bypass
                    // before a database is chosen. Choosing Local is the
                    // local-only route, and it is permanent like the rest.
                    return { status: 200, json: { ok: false, code: "KE-DB-FIRST", message: storage.warning, storage, steps: studioSetupSteps({ backend, hasOwnerLogin: false }) } };
                }
                if (storage.kind === "local-only" && body.localOnlyConfirmed !== true) {
                    return { status: 200, json: { ok: false, code: "KE-DB-FIRST", message: storage.warning, storage, steps: studioSetupSteps({ backend, hasOwnerLogin: false }) } };
                }
                const accounts = await readAccounts();
                const siteName = typeof body.siteName === "string" && body.siteName.trim() !== "" ? body.siteName.trim().slice(0, 120) : "My Website";
                const email = typeof body.adminEmail === "string" ? body.adminEmail.trim().slice(0, 200) : "";
                if (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    throw new EditorError("KE-AUTH", "Enter a valid admin email address.");
                }
                const username = this.str(body.username, "username", 60).trim();
                if (accounts.some((a) => a.username.toLowerCase() === username.toLowerCase())) {
                    return { status: 200, json: { ok: false, message: "That username already exists in this website's Studio." } };
                }
                const role = body.role === "editor" ? "editor" : "owner";
                if (role === "owner" && accounts.some((a) => a.role === "owner")) {
                    return { status: 200, json: { ok: false, message: "This website already has an owner login. Add editors instead, or use owner recovery." } };
                }
                const password = this.str(body.password, "password", 200);
                const breach = await checkBreachedPassword(password, this.ctx.fetchFn);
                if (breach.breached)
                    throw new EditorError("KE-AUTH", BREACHED_MESSAGE);
                let created;
                try {
                    created = createStudioLogin({ username, password, role, now: new Date(this.now()) });
                }
                catch (err) {
                    return { status: 200, json: { ok: false, message: err instanceof Error ? err.message : "Login could not be created." } };
                }
                await writeAccount(created.account, [...accounts, created.account]);
                await this.audit(session.username, "studio-login-created", `${role} login ${username} created (${storage.kind})`, true);
                return { status: 200, json: { ok: true, account: publicStudioLogin(created.account), storage, recoveryCode: created.recoveryCode, totpSecret: created.account.totpSecret, otpauth: otpauthUrl(created.account.totpSecret, username, "Kelik Studio"), warning: storage.warning, message: created.recoveryCode ? "Save the recovery code now — it is shown once. Kelik cannot reset this login for you; there is no central Kelik account." : "Login created for this website's Studio only." } };
            }
            if (loginAction === "verify" && req.method === "POST") {
                const body = this.bodyObject(req, ["username", "password"]);
                const accounts = await readAccounts();
                const account = verifyStudioLogin(accounts, this.str(body.username, "username", 60), this.str(body.password, "password", 200));
                if (!account)
                    return { status: 200, json: { ok: false, message: "Username or password is incorrect." } };
                return { status: 200, json: { ok: true, account: publicStudioLogin(account), storage } };
            }
            if (loginAction === "recover" && req.method === "POST") {
                const body = this.bodyObject(req, ["username", "recoveryCode", "newPassword"]);
                const accounts = await readAccounts();
                try {
                    const account = recoverStudioLogin(accounts, this.str(body.username, "username", 60), this.str(body.recoveryCode, "recoveryCode", 60), this.str(body.newPassword, "newPassword", 200), new Date(this.now()));
                    await writeAccount(account, accounts);
                    await this.audit(account.username, "studio-login-recovered", "Owner login recovered with one-time code", true);
                    return { status: 200, json: { ok: true, message: "Password reset. The recovery code has been used and no longer works. Sign in with the new password." } };
                }
                catch (err) {
                    return { status: 200, json: { ok: false, message: err instanceof Error ? err.message : "Recovery failed." } };
                }
            }
            throw new EditorError("KE-NOTFOUND", "Not found.");
        }
        if (sub === "health" && req.method === "POST") {
            const backend = this.currentBackend(store);
            if (backend === null) {
                return { status: 200, json: { ok: true, health: { backend: null, connected: false, message: "No database chosen yet.", tables: [], sizeBytes: null, lastSync: null } } };
            }
            if (backend === "mysql" || backend === "postgres") {
                const creds = await this.dbCredentials(store);
                if (!creds?.sql) {
                    return { status: 200, json: { ok: true, health: { backend, connected: false, message: "No saved connection. Run the installation to connect.", tables: [], sizeBytes: null, lastSync: project.database?.lastSync ?? null } } };
                }
                const health = await sqlHealth(tables, backend, creds.sql, this.sqlFactory());
                return { status: 200, json: { ok: true, health: { ...health, lastSync: project.database?.lastSync ?? null } } };
            }
            const io = await this.backendIO(store, backend);
            const counts = [];
            let connected = io !== null;
            let message = io ? `Connected (${backend}).` : "Not fully configured yet.";
            if (io) {
                for (const table of tables) {
                    try {
                        counts.push({ name: table.name, rows: (await io.read(table)).length });
                    }
                    catch {
                        counts.push({ name: table.name, rows: null });
                        connected = false;
                        message = "Some tables could not be read. Check the connection and try again.";
                    }
                }
            }
            return {
                status: 200,
                json: { ok: true, health: { backend, connected, message, tables: counts, sizeBytes: null, lastSync: project.database?.lastSync ?? null } },
            };
        }
        if (sub === "export" && req.method === "POST") {
            const exported = {
                exportedAt: new Date(this.now()).toISOString(),
                backend: this.currentBackend(store),
                tables: tables.map((t) => ({ name: t.name, fields: t.fields.map((f) => f.name), rows: this.snapshotRows(store, t) })),
            };
            await this.audit(session.username, "database-export", "database exported from Studio");
            return { status: 200, json: { ok: true, filename: "kelik-database-export.json", export: exported } };
        }
        if (sub === "disconnect" && req.method === "POST") {
            return { status: 200, json: { ok: false, code: "KE-DB-LOCKED", message: databaseLockedMessage(this.currentBackend(store) ?? "none") } };
        }
        if (sub === "import" && req.method === "POST") {
            if (!this.stepUpFresh(session))
                throw new EditorError("KE-STEPUP", "Please confirm your password and code to import into this database.");
            const body = this.bodyObject(req, ["export", "riskConfirmed"]);
            const backend = this.currentBackend(store);
            if (backend === null)
                return { status: 200, json: { ok: false, message: "Set up this website's database first, then import into it." } };
            if (body.riskConfirmed !== true) {
                return { status: 200, json: { ok: false, code: "KE-RISK", message: "Risk warning: " + databaseImportRiskLines(backend).join(" ") + " Confirm you understand the risk." } };
            }
            const payload = body.export;
            if (!payload || !Array.isArray(payload.tables))
                return { status: 200, json: { ok: false, message: "That import file was not understood. Use a Kelik database export." } };
            const io = await this.backendIO(store, backend);
            if (!io)
                return { status: 200, json: { ok: false, message: "This website's database is not reachable, so nothing was imported." } };
            let imported = 0;
            for (const entry of payload.tables) {
                const table = tables.find((t) => t.name === entry.name);
                if (!table || !Array.isArray(entry.rows))
                    continue;
                const written = await io.write(table, entry.rows);
                if (!written.ok)
                    return { status: 200, json: { ok: false, message: `Import stopped at "${table.name}": ${(written.errors ?? ["write failed"]).join("; ")}` } };
                imported += entry.rows.length;
            }
            await this.audit(session.username, "database-import", `${imported} rows imported into locked ${backend} database`, true);
            return { status: 200, json: { ok: true, message: `Imported ${imported} row(s) into this website's ${backend} database. The database itself is unchanged and stays locked. Publish again when you are happy.` } };
        }
        if (sub === "migrate" && req.method === "POST") {
            return { status: 200, json: { ok: false, code: "KE-DB-LOCKED", message: databaseLockedMessage(this.currentBackend(store) ?? "none") } };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /* ---------------- form inbox ----------------
     * Submissions live in this website's own selected database
     * (the kelik_form_inbox auto table) or, for Local, in the
     * local live store on this computer. Kelik stores nothing
     * centrally. GitHub/Web3Forms forms cannot be read back —
     * the screen says so honestly instead of inventing rows. */
    inboxRowToEnquiry(row, source) {
        let data = {};
        if (typeof row.data === "string" && row.data.trim() !== "") {
            try {
                const parsed = JSON.parse(row.data);
                if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                    data = parsed;
                }
            }
            catch { /* keep the raw columns only */ }
        }
        else if (row.data && typeof row.data === "object") {
            data = row.data;
        }
        return normaliseEnquiry({
            ...data,
            id: row.id,
            createdAt: row.createdAt ?? row.created_at ?? data.createdAt,
            form: row.form ?? row.form_name ?? data.form,
            status: row.status ?? data.status,
            fields: data.fields ?? data,
        }, source);
    }
    localInboxFile(store) {
        const root = store.siteRoot ? store.siteRoot() : process.cwd();
        return path.join(root, ".kelik-history", "live-store.json");
    }
    readLocalInbox(store) {
        const file = this.localInboxFile(store);
        let parsed = { tables: {} };
        if (existsSync(file)) {
            try {
                const raw = JSON.parse(readFileSync(file, "utf8"));
                if (raw && typeof raw === "object" && raw.tables)
                    parsed = raw;
            }
            catch { /* unreadable local store reads as empty, never invented */ }
        }
        const rows = Array.isArray(parsed.tables.form_inbox?.rows) ? parsed.tables.form_inbox.rows : [];
        return { file, store: parsed, rows };
    }
    writeLocalInbox(store, parsed, rows) {
        const file = this.localInboxFile(store);
        mkdirSync(path.dirname(file), { recursive: true });
        const current = parsed.tables.form_inbox ?? { version: 0, rows: [] };
        parsed.tables.form_inbox = { version: current.version + 1, rows };
        writeFileSync(file, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
    }
    async inboxRoutes(req, store, session, rest) {
        const backend = this.currentBackend(store);
        const project = store.project();
        const forms = siteForms(project.pages
            .map((page) => ({ name: page.path, source: store.files().read(page.file) ?? "" }))
            .filter((page) => page.source !== ""));
        const sub = rest[0];
        const sqlContext = async () => {
            if (backend !== "mysql" && backend !== "postgres")
                return null;
            const creds = await this.dbCredentials(store);
            if (!creds?.sql)
                return null;
            const prefix = creds.sql.tablePrefix.replace(/[^A-Za-z0-9_]/g, "") || "kelik_";
            const table = `${prefix}form_inbox`;
            return {
                kind: backend,
                table,
                quoted: backend === "mysql" ? `\`${table}\`` : `"${table}"`,
                conn: creds.sql,
            };
        };
        const supabaseContext = async () => {
            if (backend !== "supabase")
                return null;
            const creds = await this.dbCredentials(store);
            const url = project.database?.url ?? project.live?.url ?? project.supabase?.url;
            const key = creds?.supabaseServiceKey ?? process.env.KELIK_SUPABASE_SERVICE_KEY;
            return url && key ? { url: url.replace(/\/+$/, ""), key } : null;
        };
        if (sub === undefined && req.method === "GET") {
            let enquiries = [];
            let source = "none";
            let note;
            if (backend === null) {
                note = "No database is set up for this website yet. Set up the database first (one time, permanent), then form submissions stored in it will appear here.";
            }
            else if (backend === "local") {
                source = "local";
                enquiries = this.readLocalInbox(store).rows.map((row) => this.inboxRowToEnquiry(row, "local"));
                note = "Local-only mode: submissions saved on this computer only. They do not travel with the website.";
            }
            else if (backend === "github") {
                note = "This website's database is a public GitHub repository, so form submissions (names, emails, messages) are never stored there. Submissions go to your form endpoint — check that inbox, or start over with a private database to read them in Studio.";
            }
            else if (backend === "mysql" || backend === "postgres") {
                const ctx = await sqlContext();
                if (!ctx) {
                    note = "The saved database connection is missing, so the form inbox cannot be read. Nothing was changed.";
                }
                else {
                    const executor = await this.sqlFactory()(ctx.kind, ctx.conn);
                    try {
                        // Additive only: older installs may predate the inbox
                        // auto table. Creating it never touches existing rows.
                        const create = autoTablePlan(ctx.kind, ctx.conn.tablePrefix).find((t) => t.name === ctx.table);
                        if (create)
                            await executor.query(create.sql, []);
                        const rows = await executor.query(`SELECT id, form_name, status, data, created_at, updated_at FROM ${ctx.quoted} ORDER BY created_at DESC LIMIT 500`, []);
                        source = "backend";
                        enquiries = rows.map((row) => this.inboxRowToEnquiry(row, "backend"));
                        note = `Live backend — submissions read from this website's ${backend === "mysql" ? "MySQL" : "Postgres"} database. Kelik stores nothing centrally.`;
                    }
                    finally {
                        await executor.close().catch(() => undefined);
                    }
                }
            }
            else {
                const ctx = await supabaseContext();
                if (!ctx) {
                    note = "The Supabase service key is not saved on this server, so the form inbox cannot be read yet. Nothing was changed.";
                }
                else {
                    const fetchFn = this.ctx.fetchFn ?? fetch;
                    const res = await fetchFn(`${ctx.url}/rest/v1/kelik_form_inbox?select=*&order=created_at.desc&limit=500`, { headers: { apikey: ctx.key, Authorization: `Bearer ${ctx.key}` } });
                    if (!res.ok) {
                        note = "The kelik_form_inbox table is not ready in Supabase yet. Create the auto tables with the SQL Studio shows, keep Row Level Security on, then try again.";
                    }
                    else {
                        const rows = (await res.json());
                        source = "backend";
                        enquiries = rows.map((row) => this.inboxRowToEnquiry(row, "backend"));
                        note = "Live backend — submissions read from this website's Supabase database. Kelik stores nothing centrally.";
                    }
                }
            }
            return {
                status: 200,
                json: { ok: true, backend, source, note, forms, enquiries: formInbox(enquiries) },
            };
        }
        if (sub === "status" && req.method === "POST") {
            const body = this.bodyObject(req, ["id", "status"]);
            const id = this.str(body.id, "id", 200);
            const status = this.str(body.status, "status", 20);
            if (!["new", "replied", "done"].includes(status)) {
                return { status: 200, json: { ok: false, message: "That is not an enquiry status (new, replied or done)." } };
            }
            const nowIso = new Date(this.now()).toISOString();
            if (backend === "local") {
                const local = this.readLocalInbox(store);
                if (!local.rows.some((row) => String(row.id) === id)) {
                    return { status: 200, json: { ok: false, message: "That submission was not found. It may already have been deleted." } };
                }
                this.writeLocalInbox(store, local.store, local.rows.map((row) => String(row.id) === id ? { ...row, status, updated_at: nowIso } : row));
            }
            else if (backend === "mysql" || backend === "postgres") {
                const ctx = await sqlContext();
                if (!ctx)
                    return { status: 200, json: { ok: false, message: "The saved database connection is missing. Nothing was changed." } };
                const executor = await this.sqlFactory()(ctx.kind, ctx.conn);
                try {
                    const mark = ctx.kind === "mysql" ? "?" : "$1";
                    const mark2 = ctx.kind === "mysql" ? "?" : "$2";
                    const mark3 = ctx.kind === "mysql" ? "?" : "$3";
                    await executor.query(`UPDATE ${ctx.quoted} SET status = ${mark}, updated_at = ${mark2} WHERE id = ${mark3}`, [status, nowIso, id]);
                }
                finally {
                    await executor.close().catch(() => undefined);
                }
            }
            else if (backend === "supabase") {
                const ctx = await supabaseContext();
                if (!ctx)
                    return { status: 200, json: { ok: false, message: "The Supabase service key is not saved on this server. Nothing was changed." } };
                const fetchFn = this.ctx.fetchFn ?? fetch;
                const res = await fetchFn(`${ctx.url}/rest/v1/kelik_form_inbox?id=eq.${encodeURIComponent(id)}`, {
                    method: "PATCH",
                    headers: { apikey: ctx.key, Authorization: `Bearer ${ctx.key}`, "content-type": "application/json", Prefer: "return=minimal" },
                    body: JSON.stringify({ status, updated_at: nowIso }),
                });
                if (!res.ok)
                    return { status: 200, json: { ok: false, message: "Supabase refused the status update. Nothing was changed." } };
            }
            else {
                return { status: 200, json: { ok: false, message: "This website has no readable form inbox database, so the status cannot be changed here." } };
            }
            await this.audit(session.username, "inbox-status", `Submission ${id} marked ${status}`);
            return { status: 200, json: { ok: true, message: `Marked as ${status}.` } };
        }
        if (sub === "delete" && req.method === "POST") {
            if (!this.stepUpFresh(session)) {
                throw new EditorError("KE-STEPUP", "Please confirm your password and code to delete a submission.");
            }
            const body = this.bodyObject(req, ["id", "riskConfirmed"]);
            const id = this.str(body.id, "id", 200);
            if (body.riskConfirmed !== true) {
                return {
                    status: 200,
                    json: {
                        ok: false,
                        code: "KE-RISK",
                        message: "Risk warning: deleting a form submission removes it permanently from this website's database. It cannot be undone or recovered by Kelik. Export your database first if you may need it. Confirm you understand the risk.",
                    },
                };
            }
            if (backend === "local") {
                const local = this.readLocalInbox(store);
                if (!local.rows.some((row) => String(row.id) === id)) {
                    return { status: 200, json: { ok: false, message: "That submission was not found. It may already have been deleted." } };
                }
                this.writeLocalInbox(store, local.store, local.rows.filter((row) => String(row.id) !== id));
            }
            else if (backend === "mysql" || backend === "postgres") {
                const ctx = await sqlContext();
                if (!ctx)
                    return { status: 200, json: { ok: false, message: "The saved database connection is missing. Nothing was deleted." } };
                const executor = await this.sqlFactory()(ctx.kind, ctx.conn);
                try {
                    await executor.query(`DELETE FROM ${ctx.quoted} WHERE id = ${ctx.kind === "mysql" ? "?" : "$1"}`, [id]);
                }
                finally {
                    await executor.close().catch(() => undefined);
                }
            }
            else if (backend === "supabase") {
                const ctx = await supabaseContext();
                if (!ctx)
                    return { status: 200, json: { ok: false, message: "The Supabase service key is not saved on this server. Nothing was deleted." } };
                const fetchFn = this.ctx.fetchFn ?? fetch;
                const res = await fetchFn(`${ctx.url}/rest/v1/kelik_form_inbox?id=eq.${encodeURIComponent(id)}`, {
                    method: "DELETE",
                    headers: { apikey: ctx.key, Authorization: `Bearer ${ctx.key}`, Prefer: "return=minimal" },
                });
                if (!res.ok)
                    return { status: 200, json: { ok: false, message: "Supabase refused the delete. Nothing was deleted." } };
            }
            else {
                return { status: 200, json: { ok: false, message: "This website has no readable form inbox database, so nothing can be deleted here." } };
            }
            await this.audit(session.username, "inbox-delete", `Submission ${id} deleted`, true);
            return { status: 200, json: { ok: true, message: "Submission deleted permanently." } };
        }
        throw new EditorError("KE-NOTFOUND", "Not found.");
    }
    /** Push every table's current rows to the chosen backend (spec 3.14). */
    async syncDatabaseOnPublish(store, blogLiveRows) {
        try {
            const target = await this.resolveDbTarget(store);
            if (target === null)
                return "Database sync skipped: the chosen database is not fully configured (missing connection or key). Your published pages already show the latest content.";
            const tables = this.siteDataTables(store);
            const failures = [];
            for (const table of tables) {
                const rows = table.name === "posts" && blogLiveRows ? blogLiveRows : this.snapshotRows(store, table);
                const result = await liveWrite(table, rows, target, { fetchImpl: this.ctx.fetchFn ?? fetch });
                if (!result.ok)
                    failures.push(`"${table.name}": ${(result.errors ?? []).join("; ") || "write failed"}`);
            }
            if (failures.length > 0)
                return `Database sync did not complete (${failures.join(" ")}). Your published pages already show the latest content.`;
            const raw = store.files().read("kelik.json");
            if (raw !== null) {
                const config = JSON.parse(raw);
                const database = (config.database ?? {});
                database.lastSync = new Date(this.now()).toISOString();
                config.database = database;
                await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
            }
            return undefined;
        }
        catch (err) {
            return `Database sync did not complete (${err instanceof Error ? err.message : "unknown error"}). Your published pages already show the latest content.`;
        }
    }
    async syncBlogLive(store, liveRows) {
        try {
            const project = store.project();
            const live = project.live;
            if (live === null)
                return undefined;
            const target = await this.resolveDbTarget(store, live.backend);
            if (target === null) {
                if (live.backend === "github")
                    return "Blog live sync skipped: no GitHub token is set on this server (KELIK_GITHUB_TOKEN). The published pages already show the latest posts.";
                if (live.backend === "supabase")
                    return "Blog live sync skipped: no Supabase service key is set on this server (KELIK_SUPABASE_SERVICE_KEY). The published pages already show the latest posts.";
                return "Blog live sync skipped: the chosen database is not fully configured. The published pages already show the latest posts.";
            }
            const prepared = prepareBlog(project, store.files(), new Date());
            const indexSource = prepared?.files.read("src/blog.kelik");
            if (!indexSource)
                return "Blog live sync skipped: the blog index could not be prepared.";
            const parsed = parse(indexSource);
            const table = parsed.ast?.page ? extractDataSchema(parsed.ast.page).find((t) => t.name === "posts") : undefined;
            if (!table)
                return "Blog live sync skipped: the posts table schema could not be read.";
            const result = await liveWrite(table, liveRows, target);
            if (!result.ok)
                return `Blog live sync did not complete (${(result.errors ?? []).join("; ") || "unknown error"}). The published pages already show the latest posts.`;
            return undefined;
        }
        catch (err) {
            return `Blog live sync did not complete (${err instanceof Error ? err.message : "unknown error"}). The published pages already show the latest posts.`;
        }
    }
}
/* ------------------------------------------------------------------ */
/* Preview injection                                                   */
/* ------------------------------------------------------------------ */
/**
 * Point relative asset URLs at the preview-asset route. Covers
 * every project folder (assets/, images/, fonts/ — imported
 * sites keep their own layout), never page links (.html),
 * anchors, or absolute/data URLs.
 */
export function rewritePreviewAssets(html, siteId) {
    const asset = String.raw `(?!(?:[a-z][a-z0-9+.-]*:|//|#|/))((?:[\w.@-]+\/)*[\w.@-]+\.(?:png|jpe?g|gif|webp|svg|avif|ico|css|js|woff2?|ttf|otf|mp4|webm|mp3|pdf)(?:\?[^"'\s)]*)?)`;
    return html
        .replace(new RegExp(`(src|href)="${asset}"`, "gi"), `$1="/preview-assets/${siteId}/$2"`)
        .replace(new RegExp(`(src|href)='${asset}'`, "gi"), `$1='/preview-assets/${siteId}/$2'`)
        .replace(new RegExp(`url\\(\\s*"?${asset}"?\\s*\\)`, "gi"), `url(/preview-assets/${siteId}/$1)`);
}
/**
 * Inject the click-to-edit bridge into a compiled preview page.
 * The iframe runs sandboxed (opaque origin): this script can only
 * talk to the parent via postMessage, and the parent verifies the
 * message source + shape. Editable JSON is escaped so a `</script>`
 * inside client text cannot break out.
 */
export function injectPreviewScript(html, editables, pagePath) {
    const data = JSON.stringify({ editables, pagePath }).replace(/</g, "\\u003c");
    const script = `<script>
(function(){
var DATA=${data};
function norm(s){return String(s||"").replace(/\\s+/g," ").trim()}
var texts=DATA.editables.filter(function(e){return !e.isImage});
var images=DATA.editables.filter(function(e){return e.isImage});
var ti=0, ii=0;
var candidates=document.querySelectorAll("h1,h2,h3,h4,p,a,button,li,td,th,span,div,figcaption,blockquote,label");
candidates.forEach(function(el){
  if(ti>=texts.length) return;
  var own="";
  el.childNodes.forEach(function(n){ if(n.nodeType===3) own+=n.textContent; });
  var full=norm(el.textContent);
  var want=norm(texts[ti].text);
  if(want && (full===want || norm(own)===want)){
    el.setAttribute("data-ke", String(ti));
    el.style.cursor="pointer";
    el.title="Click to edit";
    ti++;
  }
});
document.querySelectorAll("img").forEach(function(img){
  if(ii>=images.length) return;
  var src=img.getAttribute("src")||"";
  var want=images[ii].text.split("/").pop();
  if(src.indexOf(want)!==-1 || images.length===1){
    img.setAttribute("data-ke-img", String(ii));
    img.style.cursor="pointer";
    img.title="Click to change this photo";
    ii++;
  }
});
document.addEventListener("click", function(ev){
  var t=ev.target;
  var img=t.closest ? t.closest("[data-ke-img]") : null;
  var el=t.closest ? t.closest("[data-ke]") : null;
  if(img){ ev.preventDefault(); var i=Number(img.getAttribute("data-ke-img")); parent.postMessage({kelikEdit:1, type:"image", editable:images[i], pagePath:DATA.pagePath}, "*"); return; }
  if(el){ ev.preventDefault(); var j=Number(el.getAttribute("data-ke")); parent.postMessage({kelikEdit:1, type:"text", editable:texts[j], pagePath:DATA.pagePath}, "*"); }
}, true);
document.addEventListener("mouseover", function(ev){
  var el=ev.target.closest ? ev.target.closest("[data-ke],[data-ke-img]") : null;
  document.querySelectorAll(".ke-hover").forEach(function(n){n.classList.remove("ke-hover")});
  if(el) el.classList.add("ke-hover");
});
var style=document.createElement("style");
style.textContent=".ke-hover{outline:2px dashed #2563eb !important; outline-offset:2px}";
document.head.appendChild(style);
parent.postMessage({kelikEdit:1, type:"ready", pagePath:DATA.pagePath, matched:ti, images:ii}, "*");
})();
</script>`;
    if (html.includes("</body>"))
        return html.replace("</body>", `${script}</body>`);
    return html + script;
}
//# sourceMappingURL=api.js.map