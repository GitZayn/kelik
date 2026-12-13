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

import {
  mergeRecords,
  mergeRecordsDetailed,
  recordContentHash,
  parseTableFile,
  plaintextPrivateFields,
  tableFileJson,
  type DataRecord,
  type DataTableSchema,
  type MergeConflict,
  type TableFile,
} from "./schema.js";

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
  permissions: { push: boolean; pull: boolean } | null;
}

export interface FileContent {
  text: string;
  sha: string;
}

export class GitHubError extends Error {
  readonly status: number;
  /** True when GitHub rate-limited the request (403/429 + rate headers). */
  readonly rateLimited: boolean;
  /** Seconds to wait before retrying, when GitHub says. */
  readonly retryAfterSec: number | null;
  constructor(status: number, message: string, opts: { rateLimited?: boolean; retryAfterSec?: number | null } = {}) {
    super(message);
    this.status = status;
    this.rateLimited = opts.rateLimited === true;
    this.retryAfterSec = opts.retryAfterSec ?? null;
  }
}

function encodeBase64Utf8(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}

function decodeBase64Utf8(text: string): string {
  return Buffer.from(text.replace(/\s/g, ""), "base64").toString("utf8");
}

export class GitHubClient {
  private readonly token?: string;
  private readonly apiBase: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: GitHubClientOptions = {}) {
    this.token = options.token;
    this.apiBase = (options.apiBase ?? "https://api.github.com").replace(/\/+$/, "");
    this.fetchFn = options.fetchFn ?? fetch;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await this.fetchFn(`${this.apiBase}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 404) throw new GitHubError(404, `Not found: ${method} ${path}`);
    if (!res.ok) {
      let detail = "";
      try {
        const data = (await res.json()) as { message?: string };
        detail = data.message ?? "";
      } catch {
        /* non-JSON error body */
      }
      // Rate limits arrive as 403/429 with x-ratelimit-* headers or
      // a Retry-After. Distinguish them so callers can say "wait"
      // instead of "sign in" and back off honestly.
      const remaining = res.headers.get("x-ratelimit-remaining");
      const retryAfter = res.headers.get("retry-after");
      const reset = res.headers.get("x-ratelimit-reset");
      const rateLimited =
        res.status === 429 || (res.status === 403 && (remaining === "0" || retryAfter !== null));
      let retryAfterSec: number | null = null;
      if (retryAfter !== null && /^\d+$/.test(retryAfter)) retryAfterSec = Number(retryAfter);
      else if (rateLimited && reset !== null && /^\d+$/.test(reset)) {
        retryAfterSec = Math.max(0, Number(reset) - Math.floor(Date.now() / 1000));
      }
      throw new GitHubError(
        res.status,
        rateLimited
          ? `GitHub rate limit reached${retryAfterSec !== null ? ` — retry in about ${retryAfterSec}s` : ""}`
          : `GitHub API ${method} ${path} failed (${res.status})${detail ? `: ${detail}` : ""}`,
        { rateLimited, retryAfterSec },
      );
    }
    return (await res.json()) as T;
  }

  /**
   * GET with bounded rate-limit backoff: waits out a short
   * Retry-After (≤10s) once, then surfaces the rate-limit error.
   * Writes never auto-retry (a blind retry could double-apply).
   */
  private async getWithBackoff<T>(path: string): Promise<T> {
    try {
      return await this.request<T>("GET", path);
    } catch (err) {
      if (
        err instanceof GitHubError &&
        err.rateLimited &&
        err.retryAfterSec !== null &&
        err.retryAfterSec <= 10
      ) {
        const retryMs = (err.retryAfterSec ?? 0) * 1000 + 100;
        await new Promise((resolve) => setTimeout(resolve, retryMs));
        return this.request<T>("GET", path);
      }
      throw err;
    }
  }

  async getAuthenticatedUser(): Promise<{ login: string }> {
    return this.request("GET", "/user");
  }

  async getRepo(owner: string, repo: string): Promise<RepoInfo> {
    const data = await this.getWithBackoff<{
      full_name: string;
      private: boolean;
      default_branch: string;
      permissions?: { push?: boolean; pull?: boolean };
    }>(`/repos/${owner}/${repo}`);
    return {
      fullName: data.full_name,
      private: data.private,
      defaultBranch: data.default_branch,
      permissions: data.permissions
        ? { push: data.permissions.push === true, pull: data.permissions.pull === true }
        : null,
    };
  }

  async createRepo(name: string, opts: { private: boolean; description?: string }): Promise<RepoInfo> {
    const data = await this.request<{ full_name: string; private: boolean; default_branch: string }>(
      "POST",
      "/user/repos",
      {
        name,
        private: opts.private,
        auto_init: true,
        description: opts.description ?? "Kelik Data database (GitHub-as-Database)",
      },
    );
    return {
      fullName: data.full_name,
      private: data.private,
      defaultBranch: data.default_branch,
      permissions: { push: true, pull: true },
    };
  }

  /** Read a file; null when it does not exist yet. */
  async getFile(owner: string, repo: string, path: string, ref?: string): Promise<FileContent | null> {
    try {
      const data = await this.getWithBackoff<{ content?: string; sha: string; encoding?: string; size?: number }>(
        `/repos/${owner}/${repo}/contents/${path}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`,
      );
      // For files over ~1MB the Contents API omits the body
      // (encoding "none"). Treating that as an empty file would let
      // the next write silently destroy the table — fail closed.
      if (data.encoding !== undefined && data.encoding !== "base64") {
        throw new GitHubError(
          413,
          `${path} is too large for the GitHub Contents API (encoding "${data.encoding}"); refusing to treat it as empty`,
        );
      }
      if ((data.content === undefined || data.content === "") && (data.size ?? 0) > 0) {
        throw new GitHubError(413, `${path} returned no content but reports ${data.size} bytes; refusing to treat it as empty`);
      }
      return { text: decodeBase64Utf8(data.content ?? ""), sha: data.sha };
    } catch (err) {
      if (err instanceof GitHubError && err.status === 404) return null;
      throw err;
    }
  }

  async putFile(
    owner: string,
    repo: string,
    path: string,
    text: string,
    message: string,
    opts: { sha?: string; branch?: string } = {},
  ): Promise<{ sha: string }> {
    const data = await this.request<{ content: { sha: string } }>(
      "PUT",
      `/repos/${owner}/${repo}/contents/${path}`,
      {
        message,
        content: encodeBase64Utf8(text),
        ...(opts.sha ? { sha: opts.sha } : {}),
        ...(opts.branch ? { branch: opts.branch } : {}),
      },
    );
    return { sha: data.content.sha };
  }

  async getBranchSha(owner: string, repo: string, branch: string): Promise<string> {
    const data = await this.request<{ object: { sha: string } }>(
      "GET",
      `/repos/${owner}/${repo}/git/ref/heads/${branch}`,
    );
    return data.object.sha;
  }

  async createBranch(owner: string, repo: string, branch: string, fromSha: string): Promise<void> {
    await this.request("POST", `/repos/${owner}/${repo}/git/refs`, {
      ref: `refs/heads/${branch}`,
      sha: fromSha,
    });
  }

  async createPullRequest(
    owner: string,
    repo: string,
    opts: { title: string; body: string; head: string; base: string },
  ): Promise<{ number: number; htmlUrl: string }> {
    try {
      const data = await this.request<{ number: number; html_url: string }>(
        "POST",
        `/repos/${owner}/${repo}/pulls`,
        { title: opts.title, body: opts.body, head: opts.head, base: opts.base },
      );
      return { number: data.number, htmlUrl: data.html_url };
    } catch (err) {
      // 422 with an open PR for this head branch (a retry after a
      // lost response): return the existing PR instead of failing.
      if (err instanceof GitHubError && err.status === 422) {
        const existing = await this.findOpenPullRequest(owner, repo, opts.head);
        if (existing !== null) return existing;
      }
      throw err;
    }
  }

  /** The open Pull Request for a head branch, or null. */
  async findOpenPullRequest(
    owner: string,
    repo: string,
    head: string,
  ): Promise<{ number: number; htmlUrl: string } | null> {
    const data = await this.getWithBackoff<{ number: number; html_url: string }[]>(
      `/repos/${owner}/${repo}/pulls?head=${encodeURIComponent(`${owner}:${head}`)}&state=open`,
    );
    const first = Array.isArray(data) ? data[0] : undefined;
    return first ? { number: first.number, htmlUrl: first.html_url } : null;
  }

  /**
   * Best-effort branch protection: require a Pull Request for
   * changes on the default branch, but let the owner merge their
   * own PRs (no required approvals, admins not enforced) so the
   * moderation flow stays one click. Failures are reported, never
   * fatal — protection is unavailable on some plans/repos.
   */
  async protectBranch(owner: string, repo: string, branch: string): Promise<{ ok: boolean; detail: string }> {
    try {
      await this.request("PUT", `/repos/${owner}/${repo}/branches/${branch}/protection`, {
        required_status_checks: null,
        enforce_admins: false,
        required_pull_request_reviews: { required_approving_review_count: 0 },
        restrictions: null,
      });
      return { ok: true, detail: `branch protection set on ${branch} (Pull Request required, owner may merge)` };
    } catch (err) {
      return {
        ok: false,
        detail: `branch protection not set (${err instanceof Error ? err.message : String(err)}) — set it in GitHub Settings → Branches if you want PR-only changes`,
      };
    }
  }
}

export function splitRepo(repo: string): { owner: string; name: string } {
  const at = repo.indexOf("/");
  if (at <= 0 || at === repo.length - 1) throw new Error(`Invalid repository "${repo}": expected "owner/repo"`);
  return { owner: repo.slice(0, at), name: repo.slice(at + 1) };
}

/**
 * Re-check the repository's real visibility immediately before a
 * write (audit 3.3): a repository flipped public after sign-in must
 * not receive PRIVATE data, sealed branches included. Tables
 * without PRIVATE fields skip the check.
 */
export async function assertWriteAllowed(client: GitHubClient, table: DataTableSchema): Promise<void> {
  if (!table.fields.some((f) => f.private)) return;
  const { owner, name } = splitRepo(table.repo);
  const repo = await client.getRepo(owner, name);
  if (!repo.private) {
    throw new Error(
      `Repository ${table.repo} is public but table "${table.name}" declares PRIVATE fields. Refusing to write — make the repository private on GitHub.`,
    );
  }
}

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
export async function writeTableFileDetailed(
  client: GitHubClient,
  table: DataTableSchema,
  records: DataRecord[],
  message: string,
): Promise<WriteTableResult> {
  await assertWriteAllowed(client, table);
  const { owner, name } = splitRepo(table.repo);
  const path = `data/${table.name}.json`;
  let pending = records;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await client.getFile(owner, name, path);
    const base = current === null ? [] : parseTableFile(current.text, table.name, table).records;
    const { records: mergedRecords, conflicts } = mergeRecordsDetailed(base, pending);
    const merged: TableFile = {
      kelikData: 1,
      table: table.name,
      records: mergedRecords,
    };
    try {
      await client.putFile(owner, name, path, tableFileJson(merged), message, {
        sha: current?.sha,
      });
      return { file: merged, conflicts };
    } catch (err) {
      const conflict = err instanceof GitHubError && (err.status === 409 || err.status === 422);
      if (!conflict || attempt === 2) throw err;
      pending = merged.records;
    }
  }
  throw new Error("writeTableFile: retry loop exhausted");
}

/** writeTableFileDetailed, returning only the merged file. */
export async function writeTableFile(
  client: GitHubClient,
  table: DataTableSchema,
  records: DataRecord[],
  message: string,
): Promise<TableFile> {
  return (await writeTableFileDetailed(client, table, records, message)).file;
}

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
export async function createSubmissionPr(
  client: GitHubClient,
  table: DataTableSchema,
  record: DataRecord,
): Promise<{ number: number; htmlUrl: string; branch: string }> {
  const plaintext = plaintextPrivateFields(table, record);
  if (plaintext.length > 0) {
    throw new Error(
      `Refusing to open a submission Pull Request: PRIVATE field(s) ${plaintext.join(", ")} hold plaintext. Seal PRIVATE values to the owner seal key first (sealRecordValues).`,
    );
  }
  const { owner, name } = splitRepo(table.repo);
  const repo = await client.getRepo(owner, name);
  if (!repo.private && table.fields.some((f) => f.private)) {
    throw new Error(
      `Repository ${table.repo} is public but table "${table.name}" declares PRIVATE fields. Refusing to open a submission branch — make the repository private on GitHub.`,
    );
  }
  const base = repo.defaultBranch;
  const branch = `kelik-submit/${table.name}-${record.id}`;
  const baseSha = await client.getBranchSha(owner, name, base);
  try {
    await client.createBranch(owner, name, branch, baseSha);
  } catch (err) {
    // 422 = ref already exists (a retry) — continue on the branch.
    if (!(err instanceof GitHubError && err.status === 422)) throw err;
  }
  const path = `data/${table.name}.json`;
  const current = await client.getFile(owner, name, path, branch);
  const baseRecords = current === null ? [] : parseTableFile(current.text, table.name, table).records;
  // A submission is a NEW record. If its id already exists with
  // different content, merging by rev would let a crafted
  // submission (huge rev, same id) overwrite an existing record's
  // PRIVATE ciphertext when the owner merges the PR. Refuse;
  // an identical record is a retry and proceeds idempotently.
  const collision = baseRecords.find((r) => r.id === record.id);
  if (
    collision !== undefined &&
    (collision.deleted === true ||
      recordContentHash(collision) !== recordContentHash(record) ||
      (collision.rev ?? 0) !== (record.rev ?? 0))
  ) {
    throw new Error(
      `Refusing to open a submission Pull Request: record id "${record.id}" already exists in "${table.name}" with different content. Submissions must use a fresh id.`,
    );
  }
  const merged: TableFile = {
    kelikData: 1,
    table: table.name,
    records: mergeRecords(baseRecords, [record]),
  };
  await client.putFile(owner, name, path, tableFileJson(merged), `Add ${table.name} record ${record.id}`, {
    sha: current?.sha,
    branch,
  });
  const pr = await client.createPullRequest(owner, name, {
    title: `New ${table.name} submission`,
    body: `A visitor submitted a new "${table.name}" record through the Kelik form.\n\nMerge this Pull Request to accept it; close it to reject. PRIVATE fields are sealed to the owner's seal key (X25519) — this branch carries only ciphertext. They become readable when the owner signs in with the seal key or runs kelik db unseal.`,
    head: branch,
    base,
  });
  return { ...pr, branch };
}
