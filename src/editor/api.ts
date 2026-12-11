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

import { randomBytes } from "node:crypto";
import { buildSiteModel, type SiteModel } from "./model.js";
import {
  applyBusinessEdit,
  applyRecordOp,
  applyTextEdit,
  EditorError,
  validateTokenValue,
  type RecordOp,
} from "./edits.js";
import { applyFixEdits } from "./plain.js";
import { buildSite, compilePage } from "./publish.js";
import type { EditorStore } from "./store.js";
import { safeRelPath } from "./store.js";
import {
  csrfOk,
  hashPassword,
  LoginLimiter,
  passwordProblem,
  readSessionCookie,
  sessionCookie,
  SessionStore,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type AuthRecord,
  type Session,
} from "./auth.js";
import { newTotpSecret, otpauthUrl, verifyTotp } from "./totp.js";
import { BREACHED_MESSAGE, checkBreachedPassword } from "./breach.js";
import { processUpload, UploadError } from "./uploads.js";
import { generateSite } from "../engine/generate.js";
import { PACKS } from "../engine/packs.js";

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
  listSites(): { id: string; name: string }[];
  /** Create a site from a brief (Studio mode only). Staged photo uploads are passed for writing into the new project. */
  createSite?(
    brief: unknown,
    staged: { id: string; filename: string; bytes: Buffer }[],
  ): Promise<{ id: string; todos: unknown }>;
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
}

const STEP_UP_WINDOW_MS = 5 * 60 * 1000;
const MAX_TEXT_LEN = 5000;

interface PendingSetup {
  username: string;
  hash: string;
  salt: string;
  totpSecret: string;
  expiresAt: number;
}

export class EditorApi {
  private readonly ctx: ApiContext;
  private readonly sessions = new SessionStore();
  private readonly limiter = new LoginLimiter();
  private pendingSetup: PendingSetup | null = null;
  /** session token → step-up timestamp (server-side, both modes keyed by csrf). */
  private stepUps = new Map<string, number>();
  /** Photo uploads staged during the create-site wizard (id → file). */
  private staged = new Map<string, { filename: string; bytes: Buffer }>();

  constructor(ctx: ApiContext) {
    this.ctx = ctx;
  }

  private now(): number {
    return this.ctx.now ? this.ctx.now() : Date.now();
  }

  /* ---------------- session helpers ---------------- */

  private sessionFrom(req: ApiRequest): { session: Session; token: string } | null {
    const token = readSessionCookie(req.headers.cookie ?? null);
    if (!token) return null;
    if (this.ctx.sessionSecret) {
      const session = verifySessionToken(token, this.ctx.sessionSecret, this.now());
      return session ? { session, token } : null;
    }
    const session = this.sessions.get(token, this.now());
    return session ? { session, token } : null;
  }

  private issueSession(username: string, secure: boolean): { cookie: string; csrf: string } {
    if (this.ctx.sessionSecret) {
      const session: Session = {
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

  private stepUpFresh(session: Session): boolean {
    const at = this.stepUps.get(session.csrf) ?? 0;
    return this.now() - at < STEP_UP_WINDOW_MS;
  }

  private async audit(who: string, action: string, detail: string, alert = false): Promise<void> {
    await this.ctx.authStore.audit({
      at: new Date(this.now()).toISOString(),
      who,
      action: alert ? `${action} [ALERT]` : action,
      detail,
    });
  }

  /* ---------------- validation helpers ---------------- */

  private bodyObject(req: ApiRequest, allowed: string[]): Record<string, unknown> {
    const body = req.body;
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      throw new EditorError("KE-REQUEST", "The request was not understood.");
    }
    const record = body as Record<string, unknown>;
    const checkKeys = (obj: Record<string, unknown>, depth: number): void => {
      if (depth > 6) throw new EditorError("KE-REQUEST", "The request was not understood.");
      for (const key of Object.keys(obj)) {
        if (key === "__proto__" || key === "constructor" || key === "prototype") {
          throw new EditorError("KE-REQUEST", "The request was not understood.");
        }
        const value = obj[key];
        if (value !== null && typeof value === "object" && !Array.isArray(value)) {
          checkKeys(value as Record<string, unknown>, depth + 1);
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

  private str(value: unknown, field: string, max = MAX_TEXT_LEN): string {
    if (typeof value !== "string") throw new EditorError("KE-REQUEST", `"${field}" must be text.`);
    if (value.length > max) throw new EditorError("KE-REQUEST", `"${field}" is too long.`);
    return value;
  }

  private requireAuth(req: ApiRequest, mutation: boolean): { session: Session; token: string } {
    const found = this.sessionFrom(req);
    if (!found) throw new EditorError("KE-AUTH-REQUIRED", "Please log in again.");
    if (mutation) {
      if (!csrfOk(found.session, req.headers["x-kelik-csrf"] ?? null)) {
        throw new EditorError("KE-CSRF", "The request could not be verified. Please reload the page and try again.");
      }
      const origin = req.headers.origin;
      if (origin) {
        let originHost = "";
        try {
          originHost = new URL(origin).host;
        } catch {
          throw new EditorError("KE-CSRF", "The request could not be verified.");
        }
        if (originHost !== req.host) {
          throw new EditorError("KE-CSRF", "Cross-site requests are not allowed.");
        }
      }
    }
    return found;
  }

  private storeForRequest(siteId: string): EditorStore {
    if (this.ctx.mode === "site" && siteId !== this.ctx.siteId) {
      throw new EditorError("KE-FORBIDDEN", "This login cannot access that site.");
    }
    const store = this.ctx.storeFor(siteId);
    if (!store) throw new EditorError("KE-NOTFOUND", "That site does not exist.");
    return store;
  }

  /* ---------------- main handler ---------------- */

  async handle(req: ApiRequest): Promise<ApiResponse> {
    try {
      return await this.route(req);
    } catch (err) {
      if (err instanceof EditorError) {
        const status =
          err.code === "KE-AUTH-REQUIRED" ? 401 :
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

  private async route(req: ApiRequest): Promise<ApiResponse> {
    const parts = req.path.split("/").filter((p) => p !== "");
    // /api/...
    if (parts[0] !== "api") throw new EditorError("KE-NOTFOUND", "Not found.");
    const rest = parts.slice(1);

    if (rest[0] === "auth") return this.authRoutes(req, rest.slice(1));
    if (rest[0] === "sites" && req.method === "GET") return this.listSitesRoute(req);
    if (rest[0] === "sites" && rest[1] === "create" && req.method === "POST") return this.createSiteRoute(req);
    if (rest[0] === "staging" && rest[1] === "upload" && req.method === "POST") return this.stagingUploadRoute(req);
    if (rest[0] === "packs" && req.method === "GET") {
      this.requireAuth(req, false);
      return {
        status: 200,
        json: { ok: true, packs: Object.values(PACKS).map((p) => ({ id: p.id, label: p.label })) },
      };
    }
    if (rest[0] === "site" && rest[1]) return this.siteRoutes(req, rest[1], rest.slice(2));
    if (rest[0] === "checklist" && req.method === "GET") return this.checklistRoute(req);
    throw new EditorError("KE-NOTFOUND", "Not found.");
  }

  /* ---------------- auth routes ---------------- */

  private async authRoutes(req: ApiRequest, rest: string[]): Promise<ApiResponse> {
    const action = rest[0];

    if (action === "state" && req.method === "GET") {
      const record = await this.ctx.authStore.getAuth();
      const found = this.sessionFrom(req);
      return {
        status: 200,
        json: {
          ok: true,
          setupRequired: record === null,
          authenticated: found !== null,
          username: found?.session.username ?? null,
          csrf: found?.session.csrf ?? null,
          mode: this.ctx.mode,
        },
      };
    }

    if (action === "setup" && rest[1] !== "confirm" && req.method === "POST") {
      const existing = await this.ctx.authStore.getAuth();
      if (existing) throw new EditorError("KE-AUTH", "An admin account already exists. Please log in.");
      const body = this.bodyObject(req, ["username", "password"]);
      const username = this.str(body.username, "username", 60).trim();
      const password = this.str(body.password, "password", 200);
      if (username.length < 3) throw new EditorError("KE-AUTH", "Choose a username of at least 3 characters.");
      const problem = passwordProblem(password);
      if (problem) throw new EditorError("KE-AUTH", problem);
      const breach = await checkBreachedPassword(password, this.ctx.fetchFn);
      if (breach.breached) throw new EditorError("KE-AUTH", BREACHED_MESSAGE);
      const { hash, salt } = hashPassword(password);
      const totpSecret = newTotpSecret();
      this.pendingSetup = {
        username,
        hash,
        salt,
        totpSecret,
        expiresAt: this.now() + 10 * 60 * 1000,
      };
      return {
        status: 200,
        json: {
          ok: true,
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
      const record: AuthRecord = {
        username: pending.username,
        hash: pending.hash,
        salt: pending.salt,
        totpSecret: pending.totpSecret,
        lastTotpStep: step,
        createdAt: new Date(this.now()).toISOString(),
        passwordChangedAt: new Date(this.now()).toISOString(),
      };
      await this.ctx.authStore.setAuth(record);
      this.pendingSetup = null;
      await this.audit(record.username, "account-created", "Admin account created with MFA", true);
      const { cookie, csrf } = this.issueSession(record.username, req.secure);
      return {
        status: 200,
        json: { ok: true, username: record.username, csrf },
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
        throw new EditorError(
          "KE-LOCKED",
          `Too many failed attempts. Please wait ${Math.ceil(lockedMs / 60000)} minute(s) and try again.`,
        );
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
      if (step === null) throw new EditorError("KE-AUTH", "Password or code is incorrect.");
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
      if (problem) throw new EditorError("KE-AUTH", problem);
      const breach = await checkBreachedPassword(newPassword, this.ctx.fetchFn);
      if (breach.breached) throw new EditorError("KE-AUTH", BREACHED_MESSAGE);
      const record = await this.ctx.authStore.getAuth();
      if (!record) throw new EditorError("KE-AUTH", "No admin account exists.");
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

  private async listSitesRoute(req: ApiRequest): Promise<ApiResponse> {
    this.requireAuth(req, false);
    const sites = [];
    for (const site of this.ctx.listSites()) {
      const store = this.ctx.storeFor(site.id);
      if (!store) continue;
      const history = await store.history();
      sites.push({
        id: site.id,
        name: site.name,
        draft: await store.hasDraftChanges(),
        lastPublish: history[0]?.at ?? null,
        pages: store.project().pages.map((p) => ({ path: p.path, label: p.label })),
      });
    }
    return { status: 200, json: { ok: true, sites } };
  }

  private async stagingUploadRoute(req: ApiRequest): Promise<ApiResponse> {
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

  private async createSiteRoute(req: ApiRequest): Promise<ApiResponse> {
    const { session } = this.requireAuth(req, true);
    if (!this.ctx.createSite) throw new EditorError("KE-FORBIDDEN", "Creating sites is only available in Kelik Studio on your computer.");
    const body = this.bodyObject(req, ["brief"]);
    const staged = [...this.staged.entries()].map(([id, f]) => ({ id, filename: f.filename, bytes: f.bytes }));
    const result = await this.ctx.createSite(body.brief, staged);
    this.staged.clear();
    await this.audit(session.username, "site-created", `Created site ${result.id}`, true);
    return { status: 200, json: { ok: true, ...result } };
  }

  private async checklistRoute(req: ApiRequest): Promise<ApiResponse> {
    this.requireAuth(req, false);
    const record = await this.ctx.authStore.getAuth();
    const sites = this.ctx.listSites();
    let firstPublish = false;
    let rollbackTested = false;
    for (const site of sites) {
      const store = this.ctx.storeFor(site.id);
      if (!store) continue;
      const history = await store.history();
      if (history.length > 0) firstPublish = true;
      if (history.some((h) => h.rollbackOf)) rollbackTested = true;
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

  private async siteRoutes(req: ApiRequest, siteId: string, rest: string[]): Promise<ApiResponse> {
    const mutation = req.method !== "GET";
    const { session } = this.requireAuth(req, mutation);
    const store = this.storeForRequest(siteId);
    const action = rest[0];

    if (action === "model" && req.method === "GET") {
      const project = store.project();
      const model: SiteModel = buildSiteModel(project, store.files());
      // Compile every page so the panel can show problems (and
      // one-tap fixes) before the client tries to publish.
      const diagnostics = model.pages.flatMap((page) =>
        compilePage(project, store.files(), page.file, page.path, "html").diagnostics,
      );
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
      const entry =
        project.pages.find((p) => p.path === pagePath) ??
        project.pages[0] ??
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
      const html = injectPreviewScript(
        rewritePreviewAssets(compiled.html ?? "<p>Preview unavailable.</p>", siteId),
        editables,
        entry.path,
      );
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
      if (source === null) throw new EditorError("KE-NOTFOUND", "That page does not exist.");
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
        if (e === null || typeof e !== "object") throw new EditorError("KE-REQUEST", "The fix was not understood.");
        const r = e as Record<string, unknown>;
        const num = (v: unknown): number => {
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
      if (source === null) throw new EditorError("KE-NOTFOUND", "That page does not exist.");
      await store.writeSource(file, applyFixEdits(source, edits));
      await this.audit(session.username, "fix-applied", `Applied a compiler fix in ${file}`);
      return { status: 200, json: { ok: true, draft: true } };
    }

    if (action === "record" && req.method === "POST") {
      const body = this.bodyObject(req, ["file", "table", "op"]);
      const file = safeRelPath(this.str(body.file, "file", 300));
      const table = this.str(body.table, "table", 120);
      const op = body.op as RecordOp;
      if (op === null || typeof op !== "object" || !["add", "update", "remove"].includes(op.op)) {
        throw new EditorError("KE-REQUEST", "The list change was not understood.");
      }
      const source = store.files().read(file);
      if (source === null) throw new EditorError("KE-NOTFOUND", "That page does not exist.");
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
      if (!file) throw new EditorError("KE-NOTFOUND", "No page to save settings to.");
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
      if (raw === null) throw new EditorError("KE-NOTFOUND", "kelik.json not found.");
      const config = JSON.parse(raw) as Record<string, unknown>;
      const tokens = (config.tokens ?? {}) as Record<string, unknown>;
      if (!(name in tokens)) throw new EditorError("KE-TOKEN", `The colour "${name}" does not exist on this site.`);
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
      await this.audit(
        session.username,
        "publish",
        `Published ${result.pages.length} page(s), ${result.totalBytes} bytes, ${result.claimsPassed}/${result.claimsTotal} checks`,
        true,
      );
      return {
        status: 200,
        json: {
          ok: true,
          entry,
          totalBytes: result.totalBytes,
          claimsPassed: result.claimsPassed,
          claimsTotal: result.claimsTotal,
          pages: result.pages.map((p) => ({ path: p.path, bytes: p.bytes, claimsPassed: p.claimsPassed, claimsTotal: p.claimsTotal })),
        },
      };
    }

    if (action === "rollback" && req.method === "POST") {
      if (!this.stepUpFresh(session)) {
        throw new EditorError("KE-STEPUP", "Please confirm your password and code to go back.");
      }
      const body = this.bodyObject(req, ["id"]);
      const id = this.str(body.id, "id", 120);
      await store.restoreSources(id);
      const result = buildSite(store.project(), store.files());
      if (!result.ok) {
        return { status: 422, json: { ok: false, code: "KE-VERIFY", problems: result.problems } };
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

    throw new EditorError("KE-NOTFOUND", "Not found.");
  }
}

/* ------------------------------------------------------------------ */
/* Preview injection                                                   */
/* ------------------------------------------------------------------ */

/** Point relative asset URLs at the preview-asset route. */
export function rewritePreviewAssets(html: string, siteId: string): string {
  return html
    .replace(/(src|href)="(assets\/)/g, `$1="/preview-assets/${siteId}/$2`)
    .replace(/(src|href)='(assets\/)/g, `$1='/preview-assets/${siteId}/$2`)
    .replace(/url\((assets\/)/g, `url(/preview-assets/${siteId}/$1`)
    .replace(/url\("(assets\/)/g, `url("/preview-assets/${siteId}/$1`);
}

/**
 * Inject the click-to-edit bridge into a compiled preview page.
 * The iframe runs sandboxed (opaque origin): this script can only
 * talk to the parent via postMessage, and the parent verifies the
 * message source + shape. Editable JSON is escaped so a `</script>`
 * inside client text cannot break out.
 */
export function injectPreviewScript(
  html: string,
  editables: { section: number; path: string; kind: string; text: string; isImage: boolean; alt: string }[],
  pagePath: string,
): string {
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
  if (html.includes("</body>")) return html.replace("</body>", `${script}</body>`);
  return html + script;
}
