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
import type { EditorStore } from "./store.js";
import { type SqlExecutorFactory } from "../studio/database.js";
export interface ApiRequest {
    method: string;
    /** Path without query, e.g. "/api/site/main/model". */
    path: string;
    headers: Record<string, string | undefined>;
    /** Parsed JSON body (already size-capped by the transport). */
    body: unknown;
    /** Raw bytes for uploads. */
    rawBody?: Buffer;
    /** True when the transport connection is https. */
    secure: boolean;
    /** Host header value (for Origin checks). */
    host: string;
}
export interface ApiResponse {
    status: number;
    json?: unknown;
    html?: string;
    headers?: Record<string, string>;
}
export interface ApiContext {
    /** Resolve a site id to its store (null = no such site). */
    storeFor(siteId: string): EditorStore | null;
    /** List sites (Studio mode). Single-site mode returns one entry. */
    listSites(): {
        id: string;
        name: string;
    }[];
    /** Create a site from a brief (Studio mode only). Staged photo uploads are passed for writing into the new project. */
    createSite?(brief: unknown, staged: {
        id: string;
        filename: string;
        bytes: Buffer;
    }[]): Promise<{
        id: string;
        name?: string;
        blank?: boolean;
        todos: unknown;
    }>;
    /** "studio" (localhost owner, all local sites) or "site" (live per-site). */
    mode: "studio" | "site";
    /** The single site id in "site" mode. */
    siteId?: string;
    /** Session secret for stateless tokens (live mode). Local mode uses SessionStore. */
    sessionSecret?: string;
    /** Where the workspace auth record lives (studio mode: workspace store). */
    authStore: Pick<EditorStore, "getAuth" | "setAuth" | "audit" | "auditLog">;
    /** Injectable clock/fetch for tests. */
    now?: () => number;
    fetchFn?: typeof fetch;
    /** Injectable SQL driver factory (spec 3.14 tests). */
    sqlExecutorFactory?: SqlExecutorFactory;
}
export declare class EditorApi {
    private readonly ctx;
    private readonly sessions;
    private readonly limiter;
    private pendingSetup;
    /** session token → step-up timestamp (server-side, both modes keyed by csrf). */
    private stepUps;
    /** Photo uploads staged during the create-site wizard (id → file). */
    private staged;
    /** Signing secret for the in-process Live API core (auto same-origin route). */
    private readonly liveApiSecret;
    constructor(ctx: ApiContext);
    private now;
    private sessionFrom;
    private issueSession;
    private stepUpFresh;
    private audit;
    private bodyObject;
    private str;
    private requireAuth;
    private storeForRequest;
    handle(req: ApiRequest): Promise<ApiResponse>;
    private route;
    private authRoutes;
    private listSitesRoute;
    private stagingUploadRoute;
    private createSiteRoute;
    private checklistRoute;
    private siteRoutes;
    private tokenHash;
    private newToken;
    private readStudioAccounts;
    private writeStudioAccount;
    /** The acting account: DB account when present, else workspace owner. */
    private actorAccount;
    private requireCapability;
    private requireAnyCapability;
    private postsDepthRoutes;
    private commentsRoutes;
    private usersRoutes;
    private collectSiteBundle;
    private bundleFromBody;
    private transferRoutes;
    /**
     * Public, token-gated endpoints (no session): comment submit,
     * invite accept, password-reset finish. Tokens are checked by
     * hash, attempts are rate-limited, answers stay generic.
     */
    private publicRoutes;
    private shopActor;
    private shopPage;
    private writeShopSource;
    private shopSettingsBody;
    private shopRoutes;
    private parityConfig;
    private saveParityState;
    private parityContentStore;
    private parityThemeLibrary;
    private paritySiteEditor;
    /** Uploaded custom fonts (fonts/ in the project) as library entries. */
    private customFontEntries;
    /** Project .kelik files map (pages, layouts, partials). */
    private projectFiles;
    private parityBundle;
    /**
     * Hosted-born screens (Forms, SEO, Data tables, Site health,
     * Diagnostics, QA, Deploy plan, Source) — same pure models the
     * hosted Studio runs in the browser, computed here against this
     * website's real files/database choice so both Studios show the
     * same screens with the same labels and actions (parity lock).
     */
    private parityTools;
    private parityRoutes;
    /** Builder blocks enriched with per-device CSS panel values. */
    private builderBlocks;
    private builderPage;
    /**
     * Same header/footer rule: does the shared layout already
     * provide a HEADER/FOOTER for this page? (LAYOUT "none" opts
     * out.) Simple-start fills must not duplicate that chrome.
     */
    private sharedChrome;
    private builderRoutes;
    /** All DATA schemas across the site's pages (+ blog posts). */
    private siteDataTables;
    /** RECORD snapshot rows for one table (the install seed). */
    private snapshotRows;
    private sqlFactory;
    private dbCredentials;
    /** The current backend kind: Studio choice wins, else the live config. */
    private currentBackend;
    /** Resolve the liveWrite target for the chosen backend (null = not configured). */
    private resolveDbTarget;
    /** BackendIO adapter for migrations, per backend kind. */
    private backendIO;
    /** Record the choice in kelik.json (identifiers only, never secrets). */
    private recordDatabaseChoice;
    private parseSqlForm;
    /** Install the chosen database into a site (one time, permanent).
     * Used by the install-time setup wizard AND the Database screen,
     * so the database is set up once at install and never asked again. */
    private installDatabase;
    /**
     * Automatic Live API (Zain: no manual API address, no second
     * sign-in). The Studio session already authenticated this
     * request (siteRoutes requireAuth + CSRF on mutations), so the
     * generated SQL API core runs in-process against this website's
     * own connected MySQL/Postgres database as the signed-in owner.
     * Only the admin Live API surface is exposed here — public
     * /live/* reads/orders stay on the deployed generated API.
     */
    private liveApiRoutes;
    private databaseRoutes;
    private inboxRowToEnquiry;
    private localInboxFile;
    private readLocalInbox;
    private writeLocalInbox;
    private inboxRoutes;
    /** Push every table's current rows to the chosen backend (spec 3.14). */
    private syncDatabaseOnPublish;
    private syncBlogLive;
}
/**
 * Point relative asset URLs at the preview-asset route. Covers
 * every project folder (assets/, images/, fonts/ — imported
 * sites keep their own layout), never page links (.html),
 * anchors, or absolute/data URLs.
 */
export declare function rewritePreviewAssets(html: string, siteId: string): string;
/**
 * Inject the click-to-edit bridge into a compiled preview page.
 * The iframe runs sandboxed (opaque origin): this script can only
 * talk to the parent via postMessage, and the parent verifies the
 * message source + shape. Editable JSON is escaped so a `</script>`
 * inside client text cannot break out.
 */
export declare function injectPreviewScript(html: string, editables: {
    section: number;
    path: string;
    kind: string;
    text: string;
    isImage: boolean;
    alt: string;
}[], pagePath: string): string;
