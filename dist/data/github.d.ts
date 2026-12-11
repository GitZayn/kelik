/**
 * Kelik Data (spec 3.3) — GitHub Contents API client (Node side).
 *
 * Used by `kelik db` and by tests against a mocked API. The browser
 * runtime carries the same operations inline (it cannot import this
 * module); the wire behaviour is identical:
 *
 *   read   GET  /repos/{owner}/{repo}/contents/{path}        → { content, sha }
 *   write  PUT  /repos/{owner}/{repo}/contents/{path}        → { content: { sha } }
 *   branch GET  /repos/{owner}/{repo}/git/ref/heads/{branch}
 *          POST /repos/{owner}/{repo}/git/refs
 *   PR     POST /repos/{owner}/{repo}/pulls
 *
 * Writes use SHA-based optimistic concurrency: on a 409 the file is
 * refetched, records are merged by id (newer `updated` wins) and
 * the write retries, at most 3 times.
 */
import { type DataRecord, type DataTableSchema, type MergeConflict, type TableFile } from "./schema.js";
export interface GitHubClientOptions {
    token?: string;
    /** API base URL (default https://api.github.com). Tests point this at a mock. */
    apiBase?: string;
    fetchFn?: typeof fetch;
}
export interface RepoInfo {
    fullName: string;
    private: boolean;
    defaultBranch: string;
    /** Token permissions on this repo (null when GitHub omits them). */
    permissions: {
        push: boolean;
        pull: boolean;
    } | null;
}
export interface FileContent {
    text: string;
    sha: string;
}
export declare class GitHubError extends Error {
    readonly status: number;
    /** True when GitHub rate-limited the request (403/429 + rate headers). */
    readonly rateLimited: boolean;
    /** Seconds to wait before retrying, when GitHub says. */
    readonly retryAfterSec: number | null;
    constructor(status: number, message: string, opts?: {
        rateLimited?: boolean;
        retryAfterSec?: number | null;
    });
}
export declare class GitHubClient {
    private readonly token?;
    private readonly apiBase;
    private readonly fetchFn;
    constructor(options?: GitHubClientOptions);
    private request;
    /**
     * GET with bounded rate-limit backoff: waits out a short
     * Retry-After (≤10s) once, then surfaces the rate-limit error.
     * Writes never auto-retry (a blind retry could double-apply).
     */
    private getWithBackoff;
    getAuthenticatedUser(): Promise<{
        login: string;
    }>;
    getRepo(owner: string, repo: string): Promise<RepoInfo>;
    createRepo(name: string, opts: {
        private: boolean;
        description?: string;
    }): Promise<RepoInfo>;
    /** Read a file; null when it does not exist yet. */
    getFile(owner: string, repo: string, path: string, ref?: string): Promise<FileContent | null>;
    putFile(owner: string, repo: string, path: string, text: string, message: string, opts?: {
        sha?: string;
        branch?: string;
    }): Promise<{
        sha: string;
    }>;
    getBranchSha(owner: string, repo: string, branch: string): Promise<string>;
    createBranch(owner: string, repo: string, branch: string, fromSha: string): Promise<void>;
    createPullRequest(owner: string, repo: string, opts: {
        title: string;
        body: string;
        head: string;
        base: string;
    }): Promise<{
        number: number;
        htmlUrl: string;
    }>;
    /** The open Pull Request for a head branch, or null. */
    findOpenPullRequest(owner: string, repo: string, head: string): Promise<{
        number: number;
        htmlUrl: string;
    } | null>;
    /**
     * Best-effort branch protection: require a Pull Request for
     * changes on the default branch, but let the owner merge their
     * own PRs (no required approvals, admins not enforced) so the
     * moderation flow stays one click. Failures are reported, never
     * fatal — protection is unavailable on some plans/repos.
     */
    protectBranch(owner: string, repo: string, branch: string): Promise<{
        ok: boolean;
        detail: string;
    }>;
}
export declare function splitRepo(repo: string): {
    owner: string;
    name: string;
};
/**
 * Re-check the repository's real visibility immediately before a
 * write (audit 3.3): a repository flipped public after sign-in must
 * not receive PRIVATE data, sealed branches included. Tables
 * without PRIVATE fields skip the check.
 */
export declare function assertWriteAllowed(client: GitHubClient, table: DataTableSchema): Promise<void>;
export interface WriteTableResult {
    file: TableFile;
    /** Same-rev edits that lost the deterministic merge. */
    conflicts: MergeConflict[];
}
/**
 * Write a table file with SHA-conflict retry: read current, merge
 * the caller's records over it, PUT with the read SHA; on 409 (or a
 * 422 sha mismatch) refetch, merge again, retry — at most 3 tries.
 * Merging is by (rev, updated, content hash), so a retry after a
 * lost response is idempotent. Returns the merged file and any
 * same-rev conflicts the merge resolved.
 */
export declare function writeTableFileDetailed(client: GitHubClient, table: DataTableSchema, records: DataRecord[], message: string): Promise<WriteTableResult>;
/** writeTableFileDetailed, returning only the merged file. */
export declare function writeTableFile(client: GitHubClient, table: DataTableSchema, records: DataRecord[], message: string): Promise<TableFile>;
/**
 * PR-mode submission: branch from the default branch, write the
 * table file with the new record appended, open a Pull Request.
 * The branch name is deterministic per record id so retries are
 * idempotent-ish (a second attempt reuses the branch).
 *
 * Defence in depth: a record carrying plaintext PRIVATE values is
 * refused outright — PR submissions must arrive sealed to the
 * owner's seal key (see sealRecordValues in crypto.ts), so no
 * code path can put plaintext private data on a branch.
 */
export declare function createSubmissionPr(client: GitHubClient, table: DataTableSchema, record: DataRecord): Promise<{
    number: number;
    htmlUrl: string;
    branch: string;
}>;
