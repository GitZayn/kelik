/**
 * Kelik Client Editor — mock GitHub backend (spec 3.11).
 *
 * A folder-backed stand-in for GitHubStore with the same
 * semantics: sources live in a "repo" folder, publish records a
 * "commit" (snapshot + meta), history/rollback work from those
 * commits, and the audit log is a file in the repo. It exists so
 * the live-admin wiring can be demonstrated and tested end-to-end
 * without a real GitHub repo/token. Production uses GitHubStore.
 */
import { type KelikProject } from "../project.js";
import type { FileProvider } from "./model.js";
import type { PublishResult } from "./publish.js";
import type { AuthRecord } from "./auth.js";
import type { DbCredentials } from "./store.js";
import type { StudioLoginAccount } from "../studio/studio-logins.js";
import { type AuditEvent, type EditorStore, type HistoryEntry } from "./store.js";
export declare class MockGitHubStore implements EditorStore {
    readonly kind: "mock";
    private readonly repoDir;
    private overlay;
    private uploads;
    /** Asset deletions to apply at publish (spec 3.13). */
    private pendingDeletes;
    private projectCache;
    constructor(repoDir: string);
    private resolve;
    project(): KelikProject;
    private readRepo;
    private listRepo;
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
    private writeRepo;
    publish(result: PublishResult, by: string, summary: string, rollbackOf?: string): Promise<HistoryEntry>;
    history(): Promise<HistoryEntry[]>;
    restoreSources(id: string): Promise<void>;
    audit(event: AuditEvent): Promise<void>;
    auditLog(limit?: number): Promise<AuditEvent[]>;
    getAuth(): Promise<AuthRecord | null>;
    setAuth(record: AuthRecord): Promise<void>;
    siteRoot(): string;
    getLocalStudioLogins(): Promise<StudioLoginAccount[]>;
    setLocalStudioLogins(accounts: StudioLoginAccount[]): Promise<void>;
    getDbCredentials(): Promise<DbCredentials | null>;
    setDbCredentials(credentials: DbCredentials): Promise<void>;
}
