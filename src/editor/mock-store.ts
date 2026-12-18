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
import { parseProjectJson, type KelikProject } from "../project.js";
import type { FileProvider } from "./model.js";
import type { PublishResult } from "./publish.js";
import type { AuthRecord } from "./auth.js";
import type { DbCredentials } from "./store.js";
import type { StudioLoginAccount } from "../studio/studio-logins.js";
import { EditorError } from "./edits.js";
import { adminFiles, staticHostFiles } from "./admin-emit.js";
import {
  hashSources,
  safeRelPath,
  siteSourcePaths,
  type AuditEvent,
  type EditorStore,
  type HistoryEntry,
} from "./store.js";

export class MockGitHubStore implements EditorStore {
  readonly kind = "mock" as const;
  private readonly repoDir: string;
  private overlay = new Map<string, string>();
  private uploads = new Map<string, Buffer>();
  /** Asset deletions to apply at publish (spec 3.13). */
  private pendingDeletes = new Set<string>();
  private projectCache: KelikProject | null = null;

  constructor(repoDir: string) {
    this.repoDir = path.resolve(repoDir);
  }

  private resolve(rel: string): string {
    const safe = safeRelPath(rel);
    const absolute = path.resolve(this.repoDir, safe);
    if (!absolute.startsWith(this.repoDir + path.sep)) {
      throw new EditorError("KE-PATH", "That file path is not allowed.");
    }
    return absolute;
  }

  project(): KelikProject {
    if (!this.projectCache) {
      const raw = this.overlay.get("kelik.json") ?? this.readRepo("kelik.json");
      if (raw === null) throw new EditorError("KE-PROJECT", "kelik.json not found in the mock repo.");
      const { project, diagnostics } = parseProjectJson(raw, this.repoDir);
      if (diagnostics.some((d) => d.severity === "error")) {
        throw new EditorError("KE-PROJECT", diagnostics[0]?.message ?? "kelik.json is invalid.");
      }
      this.projectCache = project;
    }
    return this.projectCache;
  }

  private readRepo(rel: string): string | null {
    try {
      return readFileSync(this.resolve(rel), "utf8");
    } catch {
      return null;
    }
  }

  private listRepo(prefix: string): string[] {
    const out: string[] = [];
    const walk = (dir: string, rel: string): void => {
      let entries: string[];
      try {
        entries = readdirSync(dir);
      } catch {
        return;
      }
      for (const entry of entries) {
        const childRel = rel === "" ? entry : `${rel}/${entry}`;
        const childAbs = path.join(dir, entry);
        if (statSync(childAbs).isDirectory()) {
          if (entry !== ".kelik-history" && entry !== "dist") walk(childAbs, childRel);
        } else out.push(childRel);
      }
    };
    walk(this.repoDir, "");
    return prefix === "" ? out : out.filter((p) => p.startsWith(`${prefix}/`));
  }

  files(): FileProvider {
    return {
      read: (rel) => {
        const clean = rel.replace(/\\/g, "/");
        if (this.pendingDeletes.has(clean) && !this.overlay.has(clean)) return null;
        return this.overlay.get(clean) ?? this.readRepo(rel);
      },
      list: (prefix) =>
        this.listRepo(prefix).filter((p) => !this.pendingDeletes.has(p) || this.overlay.has(p)),
    };
  }

  async writeSource(relPath: string, content: string): Promise<void> {
    this.pendingDeletes.delete(safeRelPath(relPath));
    this.overlay.set(safeRelPath(relPath), content);
    if (relPath === "kelik.json") this.projectCache = null;
  }

  async writeUpload(filename: string, bytes: Buffer): Promise<string> {
    const rel = `assets/uploads/${filename}`;
    this.uploads.set(rel, bytes);
    return rel;
  }

  async writeAsset(relPath: string, bytes: Buffer): Promise<void> {
    const rel = safeRelPath(relPath);
    if (!rel.startsWith("assets/") && !rel.startsWith("images/") && !rel.startsWith("fonts/")) {
      throw new EditorError("KE-PATH", "Media and font files live under assets/, images/ or fonts/.");
    }
    this.uploads.set(rel, bytes);
    this.pendingDeletes.delete(rel);
  }

  async deleteAsset(relPath: string): Promise<void> {
    const rel = safeRelPath(relPath);
    if (!rel.startsWith("assets/") && !rel.startsWith("images/") && !rel.startsWith("fonts/")) {
      throw new EditorError("KE-PATH", "Media and font files live under assets/, images/ or fonts/.");
    }
    this.uploads.delete(rel);
    this.pendingDeletes.add(rel);
  }

  async deleteSource(relPath: string): Promise<void> {
    const rel = safeRelPath(relPath);
    if (rel.startsWith(".kelik-history/") || rel === "kelik.json") {
      throw new EditorError("KE-PATH", "That file cannot be deleted.");
    }
    this.overlay.delete(rel);
    this.pendingDeletes.add(rel);
  }

  listAssets(): string[] {
    const all = new Set<string>([...this.listRepo(""), ...this.uploads.keys()]);
    return [...all].filter(
      (p) =>
        (p.startsWith("assets/") || p.startsWith("images/") || p.startsWith("fonts/")) &&
        !p.endsWith(".json") &&
        !this.pendingDeletes.has(p),
    );
  }

  readAsset(relPath: string): Buffer | null {
    const uploaded = this.uploads.get(relPath);
    if (uploaded) return uploaded;
    try {
      return readFileSync(this.resolve(relPath));
    } catch {
      try {
        return readFileSync(this.resolve(`${this.project().outDir}/${relPath}`));
      } catch {
        return null;
      }
    }
  }

  private currentSources(): Record<string, string> {
    const sources: Record<string, string> = {};
    const provider = this.files();
    for (const rel of siteSourcePaths(this.project(), (p) => provider.list?.(p) ?? [])) {
      const content = provider.read(rel);
      if (content !== null) sources[rel] = content;
    }
    return sources;
  }

  async hasDraftChanges(): Promise<boolean> {
    return this.overlay.size > 0 || this.uploads.size > 0 || this.pendingDeletes.size > 0;
  }

  private writeRepo(rel: string, content: string | Buffer): void {
    const absolute = this.resolve(rel);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }

  async publish(
    result: PublishResult,
    by: string,
    summary: string,
    rollbackOf?: string,
  ): Promise<HistoryEntry> {
    if (!result.ok) throw new EditorError("KE-PUBLISH", "A failed build cannot be published.");
    const project = this.project();
    const id = new Date().toISOString().replace(/[:.]/g, "-");
    const entry: HistoryEntry = {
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
    for (const [rel, content] of this.overlay) this.writeRepo(rel, content);
    for (const [rel, bytes] of this.uploads) {
      this.writeRepo(rel, bytes);
      this.writeRepo(`${project.outDir}/${rel}`, bytes);
    }
    for (const rel of this.pendingDeletes) {
      for (const target of [rel, `${project.outDir}/${rel}`]) {
        try {
          rmSync(this.resolve(target), { force: true });
        } catch {
          /* already gone */
        }
      }
    }
    const allFiles: Record<string, string> = {
      ...result.files,
      ...adminFiles(project),
      ...staticHostFiles(project, null, new Set(this.listRepo(""))),
    };
    for (const [rel, content] of Object.entries(allFiles)) {
      this.writeRepo(`${project.outDir}/${safeRelPath(rel)}`, content);
    }
    const sources = this.currentSources();
    this.writeRepo(
      `.kelik-history/${id}.json`,
      `${JSON.stringify({ ...entry, sourceHash: hashSources(sources) }, null, 2)}\n`,
    );
    // Snapshot sources for rollback (the mock's "commit tree").
    for (const [rel, content] of Object.entries(sources)) {
      this.writeRepo(`.kelik-history/${id}/sources/${safeRelPath(rel)}`, content);
    }
    this.overlay.clear();
    this.uploads.clear();
    this.pendingDeletes.clear();
    return entry;
  }

  async history(): Promise<HistoryEntry[]> {
    const dir = path.join(this.repoDir, ".kelik-history");
    if (!existsSync(dir)) return [];
    const entries: HistoryEntry[] = [];
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".json")) continue;
      try {
        entries.push(JSON.parse(readFileSync(path.join(dir, name), "utf8")) as HistoryEntry);
      } catch {
        /* skip */
      }
    }
    return entries.sort((a, b) => (a.at < b.at ? 1 : -1));
  }

  async restoreSources(id: string): Promise<void> {
    const snapshot = path.join(this.repoDir, ".kelik-history", safeRelPath(id), "sources");
    if (!existsSync(snapshot)) throw new EditorError("KE-HISTORY", "That version could not be found.");
    const restore = (dir: string, rel: string): void => {
      for (const entry of readdirSync(dir)) {
        const childRel = rel === "" ? entry : `${rel}/${entry}`;
        const childAbs = path.join(dir, entry);
        if (statSync(childAbs).isDirectory()) restore(childAbs, childRel);
        else this.overlay.set(childRel, readFileSync(childAbs, "utf8"));
      }
    };
    restore(snapshot, "");
    this.projectCache = null;
  }

  async audit(event: AuditEvent): Promise<void> {
    const file = path.join(this.repoDir, ".kelik-history", "audit.jsonl");
    mkdirSync(path.dirname(file), { recursive: true });
    const existing = existsSync(file) ? readFileSync(file, "utf8") : "";
    writeFileSync(file, `${existing}${JSON.stringify(event)}\n`, "utf8");
  }

  async auditLog(limit = 100): Promise<AuditEvent[]> {
    try {
      return readFileSync(path.join(this.repoDir, ".kelik-history", "audit.jsonl"), "utf8")
        .split("\n")
        .filter((l) => l.trim() !== "")
        .slice(-limit)
        .map((l) => JSON.parse(l) as AuditEvent)
        .reverse();
    } catch {
      return [];
    }
  }

  async getAuth(): Promise<AuthRecord | null> {
    try {
      return JSON.parse(readFileSync(path.join(this.repoDir, ".kelik-editor", "auth.json"), "utf8")) as AuthRecord;
    } catch {
      return null;
    }
  }

  async setAuth(record: AuthRecord): Promise<void> {
    const file = path.join(this.repoDir, ".kelik-editor", "auth.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    try { chmodSync(file, 0o600); } catch { /* Windows ACLs differ */ }
  }

  siteRoot(): string {
    return this.repoDir;
  }

  async getLocalStudioLogins(): Promise<StudioLoginAccount[]> {
    try { const v = JSON.parse(readFileSync(path.join(this.repoDir, ".kelik-editor", "studio-logins.json"), "utf8")) as unknown; return Array.isArray(v) ? v as StudioLoginAccount[] : []; } catch { return []; }
  }
  async setLocalStudioLogins(accounts: StudioLoginAccount[]): Promise<void> {
    const file = path.join(this.repoDir, ".kelik-editor", "studio-logins.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(accounts, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  }
  async getDbCredentials(): Promise<DbCredentials | null> {
    try {
      return JSON.parse(readFileSync(path.join(this.repoDir, ".kelik-editor", "database.json"), "utf8")) as DbCredentials;
    } catch {
      return null;
    }
  }

  async setDbCredentials(credentials: DbCredentials): Promise<void> {
    const file = path.join(this.repoDir, ".kelik-editor", "database.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(credentials, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  }
}
