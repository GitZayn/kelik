/**
 * Kelik Client Editor — site stores (spec 3.11, docs/EDITOR.md).
 *
 * One interface, two runtimes:
 * - LocalStore: the project folder on disk (`kelik editor`).
 *   Publish writes dist/ and snapshots sources + output into
 *   .kelik-history/ for rollback. The audit log is append-only
 *   JSONL in .kelik-history/audit.jsonl.
 * - GitHubStore (github-store.ts): the site's GitHub repo is the
 *   source of truth; publish commits sources + dist in one commit.
 *
 * Draft model: edits land in an overlay. LocalStore writes them
 * through to disk immediately (the folder is the draft), while
 * GitHubStore holds them until publish commits. "Draft changes"
 * = current sources differ from the last published snapshot.
 *
 * Path safety: every project-relative path is resolved inside the
 * project root; `..` escapes, absolute paths and backslash tricks
 * are rejected (docs/EDITOR-SECURITY.md §6).
 */
import { type KelikProject } from "../project.js";
import type { FileProvider } from "./model.js";
import type { PublishResult } from "./publish.js";
import type { AuthRecord } from "./auth.js";
import type { StudioLoginAccount } from "../studio/studio-logins.js";
export interface HistoryEntry {
    id: string;
    at: string;
    by: string;
    summary: string;
    totalBytes: number;
    claimsPassed: number;
    claimsTotal: number;
    /** Set when this publish restored an earlier entry. */
    rollbackOf?: string;
}
export interface AuditEvent {
    at: string;
    who: string;
    action: string;
    detail: string;
}
export interface EditorStore {
    readonly kind: "local" | "github" | "mock";
    project(): KelikProject;
    /** FileProvider over current (draft) sources. */
    files(): FileProvider;
    writeSource(relPath: string, content: string): Promise<void>;
    /** Store an uploaded image; returns its project-relative path. */
    writeUpload(filename: string, bytes: Buffer): Promise<string>;
    /**
     * Write a binary asset at an exact project-relative path
     * (spec 3.13 media library: variants, crop replacements).
     * The path must live under assets/, images/ or fonts/ (custom fonts).
     */
    writeAsset(relPath: string, bytes: Buffer): Promise<void>;
    /**
     * Delete a binary asset (spec 3.13). LocalStore moves the file
     * to .kelik-history/trash (recoverable); GitHub-backed stores
     * record the deletion for the next publish commit.
     */
    deleteAsset(relPath: string): Promise<void>;
    /**
     * Delete a text source file (spec 3.13: extension uninstall).
     * Same recoverability as deleteAsset: LocalStore trashes the
     * file; GitHub-backed stores record it for the next publish.
     */
    deleteSource(relPath: string): Promise<void>;
    /** Binary asset paths under assets/, images/ and fonts/ (spec 3.13). */
    listAssets(): string[];
    /** Read a binary asset for preview serving (project-relative). */
    readAsset(relPath: string): Buffer | null;
    /** True when draft sources differ from the last publish. */
    hasDraftChanges(): Promise<boolean>;
    /** Persist a successful build. Only called when result.ok. */
    publish(result: PublishResult, by: string, summary: string, rollbackOf?: string): Promise<HistoryEntry>;
    history(): Promise<HistoryEntry[]>;
    /** Restore sources from a history entry (caller rebuilds + publishes). */
    restoreSources(id: string): Promise<void>;
    audit(event: AuditEvent): Promise<void>;
    auditLog(limit?: number): Promise<AuditEvent[]>;
    getAuth(): Promise<AuthRecord | null>;
    setAuth(record: AuthRecord): Promise<void>;
    /**
     * Studio Database Choice credentials (spec 3.14). Server-side
     * only: LocalStore keeps them in .kelik-history/ with 0600
     * permissions (never published, never committed); the live
     * GitHub-backed store reads them from the API environment and
     * refuses writes. Optional so older stores keep working.
     */
    /** Local-only Studio logins for THIS website (0600, never published). */
    getLocalStudioLogins?(): Promise<StudioLoginAccount[]>;
    setLocalStudioLogins?(accounts: StudioLoginAccount[]): Promise<void>;
    getDbCredentials?(): Promise<DbCredentials | null>;
    setDbCredentials?(credentials: DbCredentials): Promise<void>;
    /** Absolute site root on disk (local stores; spec 3.14 local live store). */
    siteRoot?(): string;
}
/** Server-side database credentials (spec 3.14) — never in kelik.json or dist. */
export interface DbCredentials {
    backend: "github" | "supabase" | "mysql" | "postgres" | "local";
    /** MySQL/Postgres connection incl. password. */
    sql?: {
        database: string;
        username: string;
        password: string;
        host: string;
        port: number;
        tablePrefix: string;
        ssl: boolean;
    };
    /** Supabase service key (writes only; never shipped to browsers). */
    supabaseServiceKey?: string;
    /** GitHub token for data-repo writes. */
    githubToken?: string;
    updatedAt: string;
}
/** Reject any path that escapes the project root. */
export declare function safeRelPath(relPath: string): string;
export declare function hashSources(sources: Record<string, string>): string;
/** Source files that make up the site (pages, layouts, styles, components, config). */
export declare function siteSourcePaths(project: KelikProject, list: (prefix: string) => string[]): string[];
export declare class LocalStore implements EditorStore {
    readonly kind: "local";
    private readonly root;
    private cachedProject;
    constructor(root: string);
    project(): KelikProject;
    /** Force a kelik.json re-read (after token edits). */
    refreshProject(): void;
    private resolve;
    files(): FileProvider;
    private listFiles;
    writeSource(relPath: string, content: string): Promise<void>;
    writeUpload(filename: string, bytes: Buffer): Promise<string>;
    writeAsset(relPath: string, bytes: Buffer): Promise<void>;
    deleteAsset(relPath: string): Promise<void>;
    deleteSource(relPath: string): Promise<void>;
    listAssets(): string[];
    readAsset(relPath: string): Buffer | null;
    private currentSources;
    private securityContact;
    private historyDir;
    hasDraftChanges(): Promise<boolean>;
    publish(result: PublishResult, by: string, summary: string, rollbackOf?: string): Promise<HistoryEntry>;
    history(): Promise<HistoryEntry[]>;
    restoreSources(id: string): Promise<void>;
    audit(event: AuditEvent): Promise<void>;
    auditLog(limit?: number): Promise<AuditEvent[]>;
    private authPath;
    getAuth(): Promise<AuthRecord | null>;
    setAuth(record: AuthRecord): Promise<void>;
    private localStudioLoginsPath;
    getLocalStudioLogins(): Promise<StudioLoginAccount[]>;
    setLocalStudioLogins(accounts: StudioLoginAccount[]): Promise<void>;
    private dbCredentialsPath;
    getDbCredentials(): Promise<DbCredentials | null>;
    siteRoot(): string;
    setDbCredentials(credentials: DbCredentials): Promise<void>;
    /** Remove editor state (used by tests). */
    resetEditorState(): void;
}
