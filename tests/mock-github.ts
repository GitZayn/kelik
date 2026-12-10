/**
 * In-memory mock of the GitHub API surface Kelik Data uses
 * (spec 3.3): repositories, Contents API with SHA conflicts,
 * branches, Pull Requests and branch protection. Used by the CLI
 * tests and the demo end-to-end harness.
 *
 * Auth model: the token "test-token" authenticates as GitZayn.
 * Private repositories answer 404 without it (GitHub behaviour);
 * public repositories are readable without a token.
 */

import { createServer, type Server } from "node:http";

export interface MockFile {
  text: string;
  sha: string;
}

export interface MockPull {
  number: number;
  title: string;
  body: string;
  head: string;
  base: string;
  merged: boolean;
}

export interface MockRepo {
  private: boolean;
  defaultBranch: string;
  branches: Map<string, Map<string, MockFile>>;
  pulls: MockPull[];
  protection: unknown;
}

export interface MockGitHub {
  server: Server;
  base: string;
  repos: Map<string, MockRepo>;
  /** Force the next Contents PUT to fail with 409 (conflict-retry tests). */
  failNextPutWith409: () => void;
  close: () => Promise<void>;
}

let shaCounter = 0;
function nextSha(): string {
  shaCounter += 1;
  return `sha-${shaCounter.toString(16).padStart(8, "0")}`;
}

function b64encode(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}
function b64decode(text: string): string {
  return Buffer.from(text.replace(/\s/g, ""), "base64").toString("utf8");
}

export async function startMockGitHub(): Promise<MockGitHub> {
  const repos = new Map<string, MockRepo>();
  let failNextPut = false;

  const server = createServer((req, res) => {
    const send = (status: number, body: unknown): void => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, X-GitHub-Api-Version",
        "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
      });
      res.end(JSON.stringify(body));
    };
    if (req.method === "OPTIONS") {
      send(204, {});
      return;
    }
    const url = new URL(req.url ?? "/", "http://mock");
    const path = url.pathname;
    const authed = (req.headers.authorization ?? "") === "Bearer test-token";
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      let body: Record<string, unknown> = {};
      try {
        body = raw === "" ? {} : (JSON.parse(raw) as Record<string, unknown>);
      } catch {
        body = {};
      }
      const method = req.method ?? "GET";

      if (path === "/user" && method === "GET") {
        if (!authed) return send(401, { message: "Bad credentials" });
        return send(200, { login: "GitZayn" });
      }
      if (path === "/user/repos" && method === "POST") {
        if (!authed) return send(401, { message: "Bad credentials" });
        const name = String(body.name ?? "");
        const full = `GitZayn/${name}`;
        if (repos.has(full)) return send(422, { message: "name already exists on this account" });
        const branches = new Map<string, Map<string, MockFile>>();
        branches.set("main", new Map([["README.md", { text: `# ${name}\n`, sha: nextSha() }]]));
        repos.set(full, {
          private: body.private === true,
          defaultBranch: "main",
          branches,
          pulls: [],
          protection: null,
        });
        return send(201, { full_name: full, private: body.private === true, default_branch: "main" });
      }

      const repoMatch = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(path);
      if (repoMatch === null) return send(404, { message: "Not Found" });
      const full = `${repoMatch[1]}/${repoMatch[2]}`;
      const rest = repoMatch[3] ?? "";
      const repo = repos.get(full);
      if (repo === undefined) return send(404, { message: "Not Found" });
      if (repo.private && !authed) return send(404, { message: "Not Found" });

      if (rest === "" && method === "GET") {
        return send(200, { full_name: full, private: repo.private, default_branch: repo.defaultBranch });
      }

      const contentsMatch = /^\/contents\/(.+)$/.exec(rest);
      if (contentsMatch !== null) {
        const filePath = decodeURIComponent(contentsMatch[1] as string);
        if (method === "GET") {
          const ref = url.searchParams.get("ref") ?? repo.defaultBranch;
          const branch = repo.branches.get(ref);
          const file = branch?.get(filePath);
          if (file === undefined) return send(404, { message: "Not Found" });
          return send(200, { content: b64encode(file.text), sha: file.sha });
        }
        if (method === "PUT") {
          if (!authed) return send(401, { message: "Bad credentials" });
          if (failNextPut) {
            failNextPut = false;
            return send(409, { message: "sha does not match" });
          }
          const branchName = typeof body.branch === "string" ? body.branch : repo.defaultBranch;
          const branch = repo.branches.get(branchName);
          if (branch === undefined) return send(404, { message: "Branch not found" });
          const existing = branch.get(filePath);
          if (existing !== undefined && body.sha === undefined) {
            return send(422, { message: "sha wasn't supplied" });
          }
          if (existing !== undefined && body.sha !== existing.sha) {
            return send(409, { message: "sha does not match" });
          }
          const sha = nextSha();
          branch.set(filePath, { text: b64decode(String(body.content ?? "")), sha });
          return send(existing === undefined ? 201 : 200, { content: { sha } });
        }
      }

      const refMatch = /^\/git\/ref\/heads\/(.+)$/.exec(rest);
      if (refMatch !== null && method === "GET") {
        const branchName = decodeURIComponent(refMatch[1] as string);
        if (!repo.branches.has(branchName)) return send(404, { message: "Not Found" });
        return send(200, { object: { sha: `ref-${branchName}` } });
      }
      if (rest === "/git/refs" && method === "POST") {
        if (!authed) return send(401, { message: "Bad credentials" });
        const ref = String(body.ref ?? "");
        const branchName = ref.replace(/^refs\/heads\//, "");
        if (repo.branches.has(branchName)) return send(422, { message: "Reference already exists" });
        const fromSha = String(body.sha ?? "");
        const sourceBranch = fromSha.startsWith("ref-") ? fromSha.slice(4) : repo.defaultBranch;
        const source = repo.branches.get(sourceBranch) ?? new Map();
        repo.branches.set(branchName, new Map([...source].map(([k, v]) => [k, { ...v }])));
        return send(201, { ref });
      }

      if (rest === "/pulls" && method === "POST") {
        if (!authed) return send(401, { message: "Bad credentials" });
        const number = repo.pulls.length + 1;
        const pull: MockPull = {
          number,
          title: String(body.title ?? ""),
          body: String(body.body ?? ""),
          head: String(body.head ?? ""),
          base: String(body.base ?? repo.defaultBranch),
          merged: false,
        };
        repo.pulls.push(pull);
        return send(201, { number, html_url: `https://github.com/${full}/pull/${number}` });
      }
      const mergeMatch = /^\/pulls\/(\d+)\/merge$/.exec(rest);
      if (mergeMatch !== null && method === "PUT") {
        if (!authed) return send(401, { message: "Bad credentials" });
        const pull = repo.pulls.find((p) => p.number === Number(mergeMatch[1]));
        if (pull === undefined) return send(404, { message: "Not Found" });
        const head = repo.branches.get(pull.head);
        const base = repo.branches.get(pull.base);
        if (head !== undefined && base !== undefined) {
          for (const [k, v] of head) base.set(k, { text: v.text, sha: nextSha() });
        }
        pull.merged = true;
        return send(200, { merged: true });
      }

      const protectionMatch = /^\/branches\/([^/]+)\/protection$/.exec(rest);
      if (protectionMatch !== null && method === "PUT") {
        if (!authed) return send(401, { message: "Bad credentials" });
        repo.protection = body;
        return send(200, {});
      }

      return send(404, { message: "Not Found" });
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return {
    server,
    base: `http://127.0.0.1:${port}`,
    repos,
    failNextPutWith409: () => {
      failNextPut = true;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
