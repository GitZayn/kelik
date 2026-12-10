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
  parseTableFile,
  tableFileJson,
  type DataRecord,
  type DataTableSchema,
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
}

export interface FileContent {
  text: string;
  sha: string;
}

export class GitHubError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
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
      throw new GitHubError(res.status, `GitHub API ${method} ${path} failed (${res.status})${detail ? `: ${detail}` : ""}`);
    }
    return (await res.json()) as T;
  }

  async getAuthenticatedUser(): Promise<{ login: string }> {
    return this.request("GET", "/user");
  }

  async getRepo(owner: string, repo: string): Promise<RepoInfo> {
    const data = await this.request<{ full_name: string; private: boolean; default_branch: string }>(
      "GET",
      `/repos/${owner}/${repo}`,
    );
    return { fullName: data.full_name, private: data.private, defaultBranch: data.default_branch };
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
    return { fullName: data.full_name, private: data.private, defaultBranch: data.default_branch };
  }

  /** Read a file; null when it does not exist yet. */
  async getFile(owner: string, repo: string, path: string, ref?: string): Promise<FileContent | null> {
    try {
      const data = await this.request<{ content: string; sha: string }>(
        "GET",
        `/repos/${owner}/${repo}/contents/${path}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`,
      );
      return { text: decodeBase64Utf8(data.content), sha: data.sha };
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
    const data = await this.request<{ number: number; html_url: string }>(
      "POST",
      `/repos/${owner}/${repo}/pulls`,
      { title: opts.title, body: opts.body, head: opts.head, base: opts.base },
    );
    return { number: data.number, htmlUrl: data.html_url };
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
 * Write a table file with SHA-conflict retry: read current, merge
 * the caller's records over it, PUT with the read SHA; on 409 (or a
 * 422 sha mismatch) refetch, merge again, retry — at most 3 tries.
 * Returns the merged file that was written.
 */
export async function writeTableFile(
  client: GitHubClient,
  table: DataTableSchema,
  records: DataRecord[],
  message: string,
): Promise<TableFile> {
  const { owner, name } = splitRepo(table.repo);
  const path = `data/${table.name}.json`;
  let pending = records;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await client.getFile(owner, name, path);
    const base = current === null ? [] : parseTableFile(current.text, table.name).records;
    const merged: TableFile = {
      kelikData: 1,
      table: table.name,
      records: mergeRecords(base, pending),
    };
    try {
      await client.putFile(owner, name, path, tableFileJson(merged), message, {
        sha: current?.sha,
      });
      return merged;
    } catch (err) {
      const conflict = err instanceof GitHubError && (err.status === 409 || err.status === 422);
      if (!conflict || attempt === 2) throw err;
      pending = merged.records;
    }
  }
  throw new Error("writeTableFile: retry loop exhausted");
}

/**
 * PR-mode submission: branch from the default branch, write the
 * table file with the new record appended, open a Pull Request.
 * The branch name is deterministic per record id so retries are
 * idempotent-ish (a second attempt reuses the branch).
 */
export async function createSubmissionPr(
  client: GitHubClient,
  table: DataTableSchema,
  record: DataRecord,
): Promise<{ number: number; htmlUrl: string; branch: string }> {
  const { owner, name } = splitRepo(table.repo);
  const repo = await client.getRepo(owner, name);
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
  const baseRecords = current === null ? [] : parseTableFile(current.text, table.name).records;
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
    body: `A visitor submitted a new "${table.name}" record through the Kelik form.\n\nMerge this Pull Request to accept it; close it to reject. PRIVATE fields arrive unsealed on this private branch and are encrypted automatically the next time the owner signs in to the app.`,
    head: branch,
    base,
  });
  return { ...pr, branch };
}
