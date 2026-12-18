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
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseProjectJson } from "../project.js";
import { EditorError } from "./edits.js";
import { adminFiles, staticHostFiles } from "./admin-emit.js";
import { hashSources, safeRelPath, siteSourcePaths, } from "./store.js";
export class MockGitHubStore {
    kind = "mock";
    repoDir;
    overlay = new Map();
    uploads = new Map();
    /** Asset deletions to apply at publish (spec 3.13). */
    pendingDeletes = new Set();
    projectCache = null;
    constructor(repoDir) {
        this.repoDir = path.resolve(repoDir);
    }
    resolve(rel) {
        const safe = safeRelPath(rel);
        const absolute = path.resolve(this.repoDir, safe);
        if (!absolute.startsWith(this.repoDir + path.sep)) {
            throw new EditorError("KE-PATH", "That file path is not allowed.");
        }
        return absolute;
    }
    project() {
        if (!this.projectCache) {
            const raw = this.overlay.get("kelik.json") ?? this.readRepo("kelik.json");
            if (raw === null)
                throw new EditorError("KE-PROJECT", "kelik.json not found in the mock repo.");
            const { project, diagnostics } = parseProjectJson(raw, this.repoDir);
            if (diagnostics.some((d) => d.severity === "error")) {
                throw new EditorError("KE-PROJECT", diagnostics[0]?.message ?? "kelik.json is invalid.");
            }
            this.projectCache = project;
        }
        return this.projectCache;
    }
    readRepo(rel) {
        try {
            return readFileSync(this.resolve(rel), "utf8");
        }
        catch {
            return null;
        }
    }
    listRepo(prefix) {
        const out = [];
        const walk = (dir, rel) => {
            let entries;
            try {
                entries = readdirSync(dir);
            }
            catch {
                return;
            }
            for (const entry of entries) {
                const childRel = rel === "" ? entry : `${rel}/${entry}`;
                const childAbs = path.join(dir, entry);
                if (statSync(childAbs).isDirectory()) {
                    if (entry !== ".kelik-history" && entry !== "dist")
                        walk(childAbs, childRel);
                }
                else
                    out.push(childRel);
            }
        };
        walk(this.repoDir, "");
        return prefix === "" ? out : out.filter((p) => p.startsWith(`${prefix}/`));
    }
    files() {
        return {
            read: (rel) => {
                const clean = rel.replace(/\\/g, "/");
                if (this.pendingDeletes.has(clean) && !this.overlay.has(clean))
                    return null;
                return this.overlay.get(clean) ?? this.readRepo(rel);
            },
            list: (prefix) => this.listRepo(prefix).filter((p) => !this.pendingDeletes.has(p) || this.overlay.has(p)),
        };
    }
    async writeSource(relPath, content) {
        this.pendingDeletes.delete(safeRelPath(relPath));
        this.overlay.set(safeRelPath(relPath), content);
        if (relPath === "kelik.json")
            this.projectCache = null;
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
        const all = new Set([...this.listRepo(""), ...this.uploads.keys()]);
        return [...all].filter((p) => (p.startsWith("assets/") || p.startsWith("images/") || p.startsWith("fonts/")) &&
            !p.endsWith(".json") &&
            !this.pendingDeletes.has(p));
    }
    readAsset(relPath) {
        const uploaded = this.uploads.get(relPath);
        if (uploaded)
            return uploaded;
        try {
            return readFileSync(this.resolve(relPath));
        }
        catch {
            try {
                return readFileSync(this.resolve(`${this.project().outDir}/${relPath}`));
            }
            catch {
                return null;
            }
        }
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
        return this.overlay.size > 0 || this.uploads.size > 0 || this.pendingDeletes.size > 0;
    }
    writeRepo(rel, content) {
        const absolute = this.resolve(rel);
        mkdirSync(path.dirname(absolute), { recursive: true });
        writeFileSync(absolute, content);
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
        // Commit: overlay sources + uploads + dist + meta + audit.
        for (const [rel, content] of this.overlay)
            this.writeRepo(rel, content);
        for (const [rel, bytes] of this.uploads) {
            this.writeRepo(rel, bytes);
            this.writeRepo(`${project.outDir}/${rel}`, bytes);
        }
        for (const rel of this.pendingDeletes) {
            for (const target of [rel, `${project.outDir}/${rel}`]) {
                try {
                    rmSync(this.resolve(target), { force: true });
                }
                catch {
                    /* already gone */
                }
            }
        }
        const allFiles = {
            ...result.files,
            ...adminFiles(project),
            ...staticHostFiles(project, null, new Set(this.listRepo(""))),
        };
        for (const [rel, content] of Object.entries(allFiles)) {
            this.writeRepo(`${project.outDir}/${safeRelPath(rel)}`, content);
        }
        const sources = this.currentSources();
        this.writeRepo(`.kelik-history/${id}.json`, `${JSON.stringify({ ...entry, sourceHash: hashSources(sources) }, null, 2)}\n`);
        // Snapshot sources for rollback (the mock's "commit tree").
        for (const [rel, content] of Object.entries(sources)) {
            this.writeRepo(`.kelik-history/${id}/sources/${safeRelPath(rel)}`, content);
        }
        this.overlay.clear();
        this.uploads.clear();
        this.pendingDeletes.clear();
        return entry;
    }
    async history() {
        const dir = path.join(this.repoDir, ".kelik-history");
        if (!existsSync(dir))
            return [];
        const entries = [];
        for (const name of readdirSync(dir)) {
            if (!name.endsWith(".json"))
                continue;
            try {
                entries.push(JSON.parse(readFileSync(path.join(dir, name), "utf8")));
            }
            catch {
                /* skip */
            }
        }
        return entries.sort((a, b) => (a.at < b.at ? 1 : -1));
    }
    async restoreSources(id) {
        const snapshot = path.join(this.repoDir, ".kelik-history", safeRelPath(id), "sources");
        if (!existsSync(snapshot))
            throw new EditorError("KE-HISTORY", "That version could not be found.");
        const restore = (dir, rel) => {
            for (const entry of readdirSync(dir)) {
                const childRel = rel === "" ? entry : `${rel}/${entry}`;
                const childAbs = path.join(dir, entry);
                if (statSync(childAbs).isDirectory())
                    restore(childAbs, childRel);
                else
                    this.overlay.set(childRel, readFileSync(childAbs, "utf8"));
            }
        };
        restore(snapshot, "");
        this.projectCache = null;
    }
    async audit(event) {
        const file = path.join(this.repoDir, ".kelik-history", "audit.jsonl");
        mkdirSync(path.dirname(file), { recursive: true });
        const existing = existsSync(file) ? readFileSync(file, "utf8") : "";
        writeFileSync(file, `${existing}${JSON.stringify(event)}\n`, "utf8");
    }
    async auditLog(limit = 100) {
        try {
            return readFileSync(path.join(this.repoDir, ".kelik-history", "audit.jsonl"), "utf8")
                .split("\n")
                .filter((l) => l.trim() !== "")
                .slice(-limit)
                .map((l) => JSON.parse(l))
                .reverse();
        }
        catch {
            return [];
        }
    }
    async getAuth() {
        try {
            return JSON.parse(readFileSync(path.join(this.repoDir, ".kelik-editor", "auth.json"), "utf8"));
        }
        catch {
            return null;
        }
    }
    async setAuth(record) {
        const file = path.join(this.repoDir, ".kelik-editor", "auth.json");
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
        try {
            chmodSync(file, 0o600);
        }
        catch { /* Windows ACLs differ */ }
    }
    siteRoot() {
        return this.repoDir;
    }
    async getLocalStudioLogins() {
        try {
            const v = JSON.parse(readFileSync(path.join(this.repoDir, ".kelik-editor", "studio-logins.json"), "utf8"));
            return Array.isArray(v) ? v : [];
        }
        catch {
            return [];
        }
    }
    async setLocalStudioLogins(accounts) {
        const file = path.join(this.repoDir, ".kelik-editor", "studio-logins.json");
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(accounts, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    }
    async getDbCredentials() {
        try {
            return JSON.parse(readFileSync(path.join(this.repoDir, ".kelik-editor", "database.json"), "utf8"));
        }
        catch {
            return null;
        }
    }
    async setDbCredentials(credentials) {
        const file = path.join(this.repoDir, ".kelik-editor", "database.json");
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(credentials, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    }
}
//# sourceMappingURL=mock-store.js.map