/**
 * Kelik Client Editor — GitHub-backed live store (spec 3.11,
 * docs/EDITOR.md "Live setup").
 *
 * The site's GitHub repository is the source of truth. The admin
 * panel (static UI on the live site) talks to a small backend API
 * (editor/api/) that holds the GitHub token in its environment —
 * the token never reaches the browser or the site files. Publish:
 *
 *   fetch sources → build + verify (in the backend, real compiler)
 *   → one commit with sources + dist → the host redeploys from
 *   the repo (Vercel/GitHub Pages auto-deploy).
 *
 * A failed verify commits nothing: the live site is untouched.
 * History entries are commits whose message starts with
 * "kelik-publish:" plus a meta file in .kelik-history/.
 *
 * SSRF guard: this module only ever fetches https://api.github.com
 * URLs it constructs itself from the configured owner/repo — no
 * user-controlled URL is ever fetched (EDITOR-SECURITY.md §6).
 */
import type { KelikProject } from "../project.js";
import type { FileProvider } from "./model.js";
import type { PublishResult } from "./publish.js";
import type { AuthRecord } from "./auth.js";
import type { DbCredentials } from "./store.js";
import { type AuditEvent, type EditorStore, type HistoryEntry } from "./store.js";
export interface GitHubStoreConfig {
    owner: string;
    repo: string;
    branch: string;
    /** Fine-grained token with Contents read/write on this repo only. Backend env only. */
    token: string;
    /** Injectable for tests. */
    fetchFn?: typeof fetch;
}
export declare class GitHubStore implements EditorStore {
    readonly kind: "github";
    private readonly config;
    private readonly fetchFn;
    private treeCache;
    private fileCache;
    private overlay;
    private uploads;
    /** Asset deletions to apply in the next publish commit (spec 3.13). */
    private pendingDeletes;
    private auditBuffer;
    private projectCache;
    private lastTotpStep;
    constructor(config: GitHubStoreConfig);
    private api;
    private tree;
    private readRemote;
    /** Preload all site sources (the API layer calls this per request). */
    preload(): Promise<void>;
    private loadProject;
    project(): KelikProject;
    files(): FileProvider;
    writeSource(relPath: string, content: string): Promise<void>;
    writeUpload(filename: string, bytes: Buffer): Promise<string>;
    writeAsset(relPath: string, bytes: Buffer): Promise<void>;
    deleteAsset(relPath: string): Promise<void>;
    deleteSource(relPath: string): Promise<void>;
    listAssets(): string[];
    readAsset(relPath: string): Buffer | null;
    private currentSources;
    hasDraftChanges(): Promise<boolean>;
    publish(result: PublishResult, by: string, summary: string, rollbackOf?: string): Promise<HistoryEntry>;
    history(): Promise<HistoryEntry[]>;
    restoreSources(id: string): Promise<void>;
    audit(event: AuditEvent): Promise<void>;
    auditLog(limit?: number): Promise<AuditEvent[]>;
    getAuth(): Promise<AuthRecord | null>;
    setAuth(record: AuthRecord): Promise<void>;
    getDbCredentials(): Promise<DbCredentials | null>;
    setDbCredentials(): Promise<void>;
}
