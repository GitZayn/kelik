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
import { EditorError } from "./edits.js";
import { hashSources, safeRelPath, siteSourcePaths, } from "./store.js";
import { adminFiles, staticHostFiles } from "./admin-emit.js";
const API = "https://api.github.com";
export class GitHubStore {
    kind = "github";
    config;
    fetchFn;
    treeCache = null;
    fileCache = new Map();
    overlay = new Map();
    uploads = new Map();
    /** Asset deletions to apply in the next publish commit (spec 3.13). */
    pendingDeletes = new Set();
    auditBuffer = [];
    projectCache = null;
    lastTotpStep = -1;
    constructor(config) {
        this.config = config;
        this.fetchFn = config.fetchFn ?? fetch;
    }
    async api(method, path, body) {
        const url = `${API}/repos/${this.config.owner}/${this.config.repo}${path}`;
        const res = await this.fetchFn(url, {
            method,
            headers: {
                authorization: `Bearer ${this.config.token}`,
                accept: "application/vnd.github+json",
                "content-type": "application/json",
                "x-github-api-version": "2022-11-28",
            },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        if (!res.ok) {
            throw new EditorError("KE-BACKEND", `GitHub backend error (${res.status}). Your live site is unchanged.`);
        }
        return (await res.json());
    }
    async tree() {
        if (this.treeCache === null) {
            const data = await this.api("GET", `/git/trees/${encodeURIComponent(this.config.branch)}?recursive=1`);
            this.treeCache = data.tree.filter((e) => e.type === "blob");
        }
        return this.treeCache;
    }
    async readRemote(relPath) {
        const cached = this.fileCache.get(relPath);
        if (cached !== undefined)
            return cached;
        const tree = await this.tree();
        const entry = tree.find((e) => e.path === relPath);
        if (!entry)
            return null;
        const blob = await this.api("GET", `/git/blobs/${entry.sha}`);
        const content = Buffer.from(blob.content.replace(/\n/g, ""), "base64").toString("utf8");
        this.fileCache.set(relPath, content);
        return content;
    }
    /** Preload all site sources (the API layer calls this per request). */
    async preload() {
        const project = await this.loadProject();
        for (const rel of siteSourcePaths(project, () => [])) {
            await this.readRemote(rel);
        }
        // Partials/layouts discovered from the tree.
        const tree = await this.tree();
        for (const entry of tree) {
            if (entry.path.endsWith(".kelik"))
                await this.readRemote(entry.path);
        }
    }
    async loadProject() {
        if (this.projectCache)
            return this.projectCache;
        const raw = await this.readRemote("kelik.json");
        if (raw === null)
            throw new EditorError("KE-PROJECT", "kelik.json not found in the site repository.");
        const { parseProjectJson } = await import("../project.js").catch(() => ({ parseProjectJson: null }));
        if (parseProjectJson) {
            const { project, diagnostics } = parseProjectJson(raw);
            if (diagnostics.some((d) => d.severity === "error")) {
                throw new EditorError("KE-PROJECT", diagnostics[0]?.message ?? "kelik.json is invalid.");
            }
            this.projectCache = project;
            return project;
        }
        throw new EditorError("KE-PROJECT", "Project loading is unavailable in this runtime.");
    }
    project() {
        if (!this.projectCache) {
            throw new EditorError("KE-PROJECT", "Project not loaded yet — call preload() first.");
        }
        return this.projectCache;
    }
    files() {
        return {
            read: (relPath) => {
                const rel = relPath.replace(/\\/g, "/");
                if (this.pendingDeletes.has(rel) && !this.overlay.has(rel))
                    return null;
                return this.overlay.get(rel) ?? this.fileCache.get(rel) ?? null;
            },
            list: (prefix) => {
                const all = new Set([...this.fileCache.keys(), ...this.overlay.keys()]);
                const list = [...all].filter((p) => !this.pendingDeletes.has(p) || this.overlay.has(p));
                return prefix === "" ? list : list.filter((p) => p.startsWith(`${prefix}/`));
            },
        };
    }
    async writeSource(relPath, content) {
        this.pendingDeletes.delete(safeRelPath(relPath));
        this.overlay.set(safeRelPath(relPath), content);
        if (relPath === "kelik.json") {
            this.projectCache = null;
            await this.loadProject();
        }
    }
    async writeUpload(filename, bytes) {
        const rel = `assets/uploads/${filename}`;
        this.uploads.set(rel, bytes);
        return rel;
    }
    async writeAsset(relPath, bytes) {
        const rel = safeRelPath(relPath);
        if (!rel.startsWith("assets/") && !rel.startsWith("images/") && !rel.startsWith("fonts/")) {
            throw new EditorError("KE-PATH", "Media and font files live under assets/, images/ or fonts/.");
        }
        this.uploads.set(rel, bytes);
        this.pendingDeletes.delete(rel);
    }
    async deleteAsset(relPath) {
        const rel = safeRelPath(relPath);
        if (!rel.startsWith("assets/") && !rel.startsWith("images/") && !rel.startsWith("fonts/")) {
            throw new EditorError("KE-PATH", "Media and font files live under assets/, images/ or fonts/.");
        }
        this.uploads.delete(rel);
        this.pendingDeletes.add(rel);
    }
    async deleteSource(relPath) {
        const rel = safeRelPath(relPath);
        if (rel.startsWith(".kelik-history/") || rel === "kelik.json") {
            throw new EditorError("KE-PATH", "That file cannot be deleted.");
        }
        this.overlay.delete(rel);
        this.pendingDeletes.add(rel);
    }
    listAssets() {
        const fromTree = (this.treeCache ?? []).map((e) => e.path);
        const all = new Set([...fromTree, ...this.uploads.keys()]);
        return [...all].filter((p) => (p.startsWith("assets/") || p.startsWith("images/") || p.startsWith("fonts/")) &&
            !p.endsWith(".json") &&
            !this.pendingDeletes.has(p));
    }
    readAsset(relPath) {
        const uploaded = this.uploads.get(relPath);
        if (uploaded)
            return uploaded;
        return null; // Published assets are served by the live site itself.
    }
    currentSources() {
        const sources = {};
        const provider = this.files();
        for (const rel of siteSourcePaths(this.project(), (p) => provider.list?.(p) ?? [])) {
            const content = provider.read(rel);
            if (content !== null)
                sources[rel] = content;
        }
        return sources;
    }
    async hasDraftChanges() {
        if (this.overlay.size > 0 || this.uploads.size > 0 || this.pendingDeletes.size > 0)
            return true;
        return false;
    }
    async publish(result, by, summary, rollbackOf) {
        if (!result.ok)
            throw new EditorError("KE-PUBLISH", "A failed build cannot be published.");
        const project = this.project();
        const id = new Date().toISOString().replace(/[:.]/g, "-");
        const entry = {
            id,
            at: new Date().toISOString(),
            by,
            summary,
            totalBytes: result.totalBytes,
            claimsPassed: result.claimsPassed,
            claimsTotal: result.claimsTotal,
            ...(rollbackOf ? { rollbackOf } : {}),
        };
        const filesToCommit = new Map();
        for (const [rel, content] of this.overlay)
            filesToCommit.set(rel, Buffer.from(content, "utf8"));
        for (const [rel, bytes] of this.uploads) {
            filesToCommit.set(rel, bytes);
            // The host serves dist/ — media must exist there too (spec 3.13).
            filesToCommit.set(`${project.outDir}/${rel}`, bytes);
        }
        const allFiles = {
            ...result.files,
            ...adminFiles(project),
            ...staticHostFiles(project, null, new Set(this.fileCache.keys())),
        };
        for (const [rel, content] of Object.entries(allFiles)) {
            filesToCommit.set(`${project.outDir}/${safeRelPath(rel)}`, Buffer.from(content, "utf8"));
        }
        const sources = this.currentSources();
        filesToCommit.set(`.kelik-history/${id}.json`, Buffer.from(`${JSON.stringify({ ...entry, sourceHash: hashSources(sources) }, null, 2)}\n`, "utf8"));
        const auditLines = [
            ...this.auditBuffer,
            { at: entry.at, who: by, action: "publish", detail: summary },
        ];
        const existingAudit = (await this.readRemote(".kelik-history/audit.jsonl")) ?? "";
        filesToCommit.set(".kelik-history/audit.jsonl", Buffer.from(existingAudit + auditLines.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8"));
        // Blobs → tree → commit → ref update.
        const treeEntries = [];
        for (const [rel, bytes] of filesToCommit) {
            const blob = await this.api("POST", "/git/blobs", {
                content: bytes.toString("base64"),
                encoding: "base64",
            });
            treeEntries.push({ path: rel, mode: "100644", type: "blob", sha: blob.sha });
        }
        // Media deletions (spec 3.13): a null sha removes the path
        // from the tree (and its dist copy) in the same commit.
        for (const rel of this.pendingDeletes) {
            treeEntries.push({ path: rel, mode: "100644", type: "blob", sha: null });
            treeEntries.push({ path: `${project.outDir}/${rel}`, mode: "100644", type: "blob", sha: null });
        }
        const ref = await this.api("GET", `/git/ref/heads/${encodeURIComponent(this.config.branch)}`);
        const baseCommit = await this.api("GET", `/git/commits/${ref.object.sha}`);
        const tree = await this.api("POST", "/git/trees", {
            base_tree: baseCommit.tree.sha,
            tree: treeEntries,
        });
        const commit = await this.api("POST", "/git/commits", {
            message: `kelik-publish: ${summary} (${id})`,
            tree: tree.sha,
            parents: [ref.object.sha],
        });
        await this.api("PATCH", `/git/refs/heads/${encodeURIComponent(this.config.branch)}`, {
            sha: commit.sha,
        });
        // Refresh caches: overlay is now the committed state.
        for (const [rel, content] of this.overlay)
            this.fileCache.set(rel, content);
        for (const rel of this.pendingDeletes)
            this.fileCache.delete(rel);
        this.overlay.clear();
        this.uploads.clear();
        this.pendingDeletes.clear();
        this.auditBuffer = [];
        this.treeCache = null;
        return entry;
    }
    async history() {
        const tree = await this.tree();
        const entries = [];
        for (const item of tree) {
            if (item.path.startsWith(".kelik-history/") && item.path.endsWith(".json")) {
                const raw = await this.readRemote(item.path);
                if (raw) {
                    try {
                        entries.push(JSON.parse(raw));
                    }
                    catch {
                        /* skip malformed meta */
                    }
                }
            }
        }
        return entries.sort((a, b) => (a.at < b.at ? 1 : -1));
    }
    async restoreSources(id) {
        // Find the publish commit for this entry, read sources at that commit.
        const commits = await this.api("GET", `/commits?sha=${encodeURIComponent(this.config.branch)}&per_page=100`);
        const target = commits.find((c) => c.commit.message.includes(`(${id})`));
        if (!target)
            throw new EditorError("KE-HISTORY", "That version could not be found.");
        const tree = await this.api("GET", `/git/trees/${target.sha}?recursive=1`);
        const project = this.project();
        for (const rel of siteSourcePaths(project, () => [])) {
            const entry = tree.tree.find((e) => e.path === rel);
            if (!entry)
                continue;
            const blob = await this.api("GET", `/git/blobs/${entry.sha}`);
            this.overlay.set(rel, Buffer.from(blob.content.replace(/\n/g, ""), "base64").toString("utf8"));
        }
        this.projectCache = null;
        await this.loadProject();
    }
    async audit(event) {
        this.auditBuffer.push(event);
    }
    async auditLog(limit = 100) {
        const raw = (await this.readRemote(".kelik-history/audit.jsonl")) ?? "";
        const committed = raw
            .split("\n")
            .filter((l) => l.trim() !== "")
            .map((l) => JSON.parse(l));
        return [...committed, ...this.auditBuffer].slice(-limit).reverse();
    }
    async getAuth() {
        const username = process.env.KELIK_ADMIN_USER;
        const hash = process.env.KELIK_ADMIN_PASSWORD_HASH;
        const salt = process.env.KELIK_ADMIN_PASSWORD_SALT;
        const totpSecret = process.env.KELIK_ADMIN_TOTP_SECRET;
        if (!username || !hash || !salt || !totpSecret)
            return null;
        return {
            username,
            hash,
            salt,
            totpSecret,
            lastTotpStep: this.lastTotpStep,
            createdAt: "",
            passwordChangedAt: "",
        };
    }
    async setAuth(record) {
        // Credential changes happen in backend env, but the TOTP
        // replay guard must persist per-process: accept step updates.
        const current = await this.getAuth();
        if (current && record.hash === current.hash && record.totpSecret === current.totpSecret) {
            this.lastTotpStep = Math.max(this.lastTotpStep, record.lastTotpStep);
            return;
        }
        throw new EditorError("KE-AUTH", "On the live site the admin password is set in the backend environment (KELIK_ADMIN_PASSWORD_HASH). Change it there and redeploy the API.");
    }
    async getDbCredentials() {
        // Live mode: database credentials come from the API
        // environment only (spec 3.14) — never from the repo.
        const backend = (process.env.KELIK_DB_BACKEND ?? "").toLowerCase();
        if (backend === "mysql" || backend === "postgres") {
            const password = process.env.KELIK_DB_PASSWORD;
            if (!password)
                return null;
            return {
                backend,
                sql: {
                    database: process.env.KELIK_DB_NAME ?? "",
                    username: process.env.KELIK_DB_USER ?? "",
                    password,
                    host: process.env.KELIK_DB_HOST ?? "localhost",
                    port: Number(process.env.KELIK_DB_PORT ?? (backend === "mysql" ? 3306 : 5432)),
                    tablePrefix: process.env.KELIK_DB_PREFIX ?? "kelik_",
                    ssl: process.env.KELIK_DB_SSL === "true",
                },
                updatedAt: "",
            };
        }
        if (backend === "supabase" && process.env.KELIK_SUPABASE_SERVICE_KEY) {
            return { backend, supabaseServiceKey: process.env.KELIK_SUPABASE_SERVICE_KEY, updatedAt: "" };
        }
        if (backend === "github" && process.env.KELIK_GITHUB_TOKEN) {
            return { backend, githubToken: process.env.KELIK_GITHUB_TOKEN, updatedAt: "" };
        }
        return null;
    }
    async setDbCredentials() {
        throw new EditorError("KE-AUTH", "On the live site, database credentials are set in the backend environment (KELIK_DB_BACKEND, KELIK_DB_HOST, KELIK_DB_NAME, KELIK_DB_USER, KELIK_DB_PASSWORD, KELIK_DB_PREFIX). Set them there and redeploy the API — Kelik never stores them in the repository.");
    }
}
//# sourceMappingURL=github-store.js.map