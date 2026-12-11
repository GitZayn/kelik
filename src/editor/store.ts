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

import { createHash } from "node:crypto";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { loadProject, type KelikProject } from "../project.js";
import type { FileProvider } from "./model.js";
import type { PublishResult } from "./publish.js";
import type { AuthRecord } from "./auth.js";
import { EditorError } from "./edits.js";
import { adminFiles, staticHostFiles } from "./admin-emit.js";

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
}

/** Reject any path that escapes the project root. */
export function safeRelPath(relPath: string): string {
  const normalized = relPath.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) {
    throw new EditorError("KE-PATH", "That file path is not allowed.");
  }
  const parts: string[] = [];
  for (const part of normalized.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") throw new EditorError("KE-PATH", "That file path is not allowed.");
    parts.push(part);
  }
  if (parts.length === 0) throw new EditorError("KE-PATH", "That file path is not allowed.");
  return parts.join("/");
}

export function hashSources(sources: Record<string, string>): string {
  const hash = createHash("sha256");
  for (const key of Object.keys(sources).sort()) {
    hash.update(key);
    hash.update("\0");
    hash.update(sources[key] as string);
    hash.update("\0");
  }
  return hash.digest("hex");
}

/** Source files that make up the site (pages, layouts, styles, components, config). */
export function siteSourcePaths(project: KelikProject, list: (prefix: string) => string[]): string[] {
  const paths = new Set<string>(["kelik.json"]);
  for (const page of project.pages) paths.add(page.file);
  if (project.pages.length === 0) paths.add(project.entry);
  for (const layout of Object.values(project.layouts)) paths.add(layout);
  if (project.styles) paths.add(project.styles);
  for (const component of Object.values(project.components)) paths.add(component.file);
  for (const partial of list("src/partials")) paths.add(partial);
  for (const layout of list("layouts")) paths.add(layout);
  if (list("").includes("kelik-assets.json")) paths.add("kelik-assets.json");
  return [...paths].filter((p) => p.endsWith(".kelik") || p.endsWith(".json"));
}

/* ------------------------------------------------------------------ */
/* LocalStore                                                          */
/* ------------------------------------------------------------------ */

export class LocalStore implements EditorStore {
  readonly kind = "local" as const;
  private readonly root: string;
  private cachedProject: KelikProject | null = null;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  project(): KelikProject {
    if (this.cachedProject === null) {
      if (!existsSync(path.join(this.root, "kelik.json"))) {
        throw new EditorError(
          "KE-PROJECT",
          "This folder is not a Kelik project (kelik.json missing). Run `kelik editor` inside a Kelik project folder.",
        );
      }
      const { project, diagnostics } = loadProject(this.root);
      if (diagnostics.some((d) => d.severity === "error")) {
        throw new EditorError("KE-PROJECT", diagnostics[0]?.message ?? "kelik.json is invalid.");
      }
      this.cachedProject = project;
    }
    return this.cachedProject;
  }

  /** Force a kelik.json re-read (after token edits). */
  refreshProject(): void {
    this.cachedProject = null;
  }

  private resolve(relPath: string): string {
    const rel = safeRelPath(relPath);
    const absolute = path.resolve(this.root, rel);
    if (!absolute.startsWith(this.root + path.sep) && absolute !== this.root) {
      throw new EditorError("KE-PATH", "That file path is not allowed.");
    }
    return absolute;
  }

  files(): FileProvider {
    return {
      read: (relPath) => {
        try {
          return readFileSync(this.resolve(relPath), "utf8");
        } catch {
          return null;
        }
      },
      list: (prefix) => this.listFiles(prefix),
    };
  }

  private listFiles(prefix: string): string[] {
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
        try {
          if (statSync(childAbs).isDirectory()) {
            if (entry !== "node_modules" && entry !== ".kelik-history" && entry !== "dist") {
              walk(childAbs, childRel);
            }
          } else {
            out.push(childRel);
          }
        } catch {
          /* unreadable entry: skip */
        }
      }
    };
    walk(this.root, "");
    return prefix === "" ? out : out.filter((p) => p.startsWith(`${prefix}/`));
  }

  async writeSource(relPath: string, content: string): Promise<void> {
    const absolute = this.resolve(relPath);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, content, "utf8");
    if (relPath === "kelik.json") this.refreshProject();
  }

  async writeUpload(filename: string, bytes: Buffer): Promise<string> {
    const rel = `assets/uploads/${filename}`;
    const absolute = this.resolve(rel);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, bytes);
    return rel;
  }

  readAsset(relPath: string): Buffer | null {
    // Preview assets: project assets/ first, then the published
    // dist/assets (where the assets pipeline puts processed files).
    for (const candidate of [relPath, `${this.project().outDir}/${relPath}`]) {
      try {
        return readFileSync(this.resolve(candidate));
      } catch {
        /* try next */
      }
    }
    return null;
  }

  private currentSources(): Record<string, string> {
    const sources: Record<string, string> = {};
    for (const rel of siteSourcePaths(this.project(), (p) => this.listFiles(p))) {
      try {
        sources[rel] = readFileSync(this.resolve(rel), "utf8");
      } catch {
        /* missing optional file */
      }
    }
    return sources;
  }

  private securityContact(): string | null {
    // BUSINESS EMAIL from the first page that declares one.
    for (const rel of siteSourcePaths(this.project(), (p) => this.listFiles(p))) {
      try {
        const source = readFileSync(this.resolve(rel), "utf8");
        const match = /EMAIL\s+"([^"]+)"/.exec(source);
        if (match) return match[1] as string;
      } catch {
        /* skip */
      }
    }
    return null;
  }

  private historyDir(): string {
    return path.join(this.root, ".kelik-history");
  }

  async hasDraftChanges(): Promise<boolean> {
    const entries = await this.history();
    const latest = entries[0];
    if (!latest) return true;
    const metaPath = path.join(this.historyDir(), latest.id, "meta.json");
    try {
      const meta = JSON.parse(readFileSync(metaPath, "utf8")) as { sourceHash?: string };
      return meta.sourceHash !== hashSources(this.currentSources());
    } catch {
      return true;
    }
  }

  async publish(
    result: PublishResult,
    by: string,
    summary: string,
    rollbackOf?: string,
  ): Promise<HistoryEntry> {
    if (!result.ok) throw new EditorError("KE-PUBLISH", "A failed build cannot be published.");
    const project = this.project();
    const outDir = path.join(this.root, project.outDir);
    mkdirSync(outDir, { recursive: true });

    // Write built pages (paths are project-controlled output names).
    const allFiles: Record<string, string> = {
      ...result.files,
      ...adminFiles(project),
      ...staticHostFiles(project, this.securityContact(), new Set(this.listFiles(""))),
    };
    for (const [rel, content] of Object.entries(allFiles)) {
      const destination = path.resolve(outDir, safeRelPath(rel));
      mkdirSync(path.dirname(destination), { recursive: true });
      writeFileSync(destination, content, "utf8");
    }
    // Copy uploaded images into the published site.
    const uploadsDir = path.join(this.root, "assets", "uploads");
    if (existsSync(uploadsDir)) {
      const destDir = path.join(outDir, "assets", "uploads");
      mkdirSync(destDir, { recursive: true });
      for (const name of readdirSync(uploadsDir)) {
        copyFileSync(path.join(uploadsDir, name), path.join(destDir, name));
      }
    }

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
    const snapshotDir = path.join(this.historyDir(), id);
    const sources = this.currentSources();
    for (const [rel, content] of Object.entries(sources)) {
      const destination = path.join(snapshotDir, "sources", safeRelPath(rel));
      mkdirSync(path.dirname(destination), { recursive: true });
      writeFileSync(destination, content, "utf8");
    }
    for (const [rel, content] of Object.entries(allFiles)) {
      const destination = path.join(snapshotDir, "dist", safeRelPath(rel));
      mkdirSync(path.dirname(destination), { recursive: true });
      writeFileSync(destination, content, "utf8");
    }
    writeFileSync(
      path.join(snapshotDir, "meta.json"),
      `${JSON.stringify({ ...entry, sourceHash: hashSources(sources) }, null, 2)}\n`,
      "utf8",
    );
    return entry;
  }

  async history(): Promise<HistoryEntry[]> {
    const dir = this.historyDir();
    if (!existsSync(dir)) return [];
    const entries: HistoryEntry[] = [];
    for (const name of readdirSync(dir)) {
      try {
        const meta = JSON.parse(readFileSync(path.join(dir, name, "meta.json"), "utf8")) as HistoryEntry;
        entries.push(meta);
      } catch {
        /* not a snapshot dir */
      }
    }
    return entries.sort((a, b) => (a.at < b.at ? 1 : -1));
  }

  async restoreSources(id: string): Promise<void> {
    const snapshotSources = path.join(this.historyDir(), safeRelPath(id), "sources");
    if (!existsSync(snapshotSources)) {
      throw new EditorError("KE-HISTORY", "That version could not be found.");
    }
    const restore = (dir: string, rel: string): void => {
      for (const entry of readdirSync(dir)) {
        const childRel = rel === "" ? entry : `${rel}/${entry}`;
        const childAbs = path.join(dir, entry);
        if (statSync(childAbs).isDirectory()) restore(childAbs, childRel);
        else writeFileSync(this.resolve(childRel), readFileSync(childAbs));
      }
    };
    restore(snapshotSources, "");
    this.refreshProject();
  }

  async audit(event: AuditEvent): Promise<void> {
    mkdirSync(this.historyDir(), { recursive: true });
    appendFileSync(path.join(this.historyDir(), "audit.jsonl"), `${JSON.stringify(event)}\n`, "utf8");
  }

  async auditLog(limit = 100): Promise<AuditEvent[]> {
    try {
      const lines = readFileSync(path.join(this.historyDir(), "audit.jsonl"), "utf8")
        .split("\n")
        .filter((l) => l.trim() !== "");
      return lines
        .slice(-limit)
        .map((l) => JSON.parse(l) as AuditEvent)
        .reverse();
    } catch {
      return [];
    }
  }

  private authPath(): string {
    return path.join(this.root, ".kelik-editor", "auth.json");
  }

  async getAuth(): Promise<AuthRecord | null> {
    try {
      return JSON.parse(readFileSync(this.authPath(), "utf8")) as AuthRecord;
    } catch {
      return null;
    }
  }

  async setAuth(record: AuthRecord): Promise<void> {
    mkdirSync(path.dirname(this.authPath()), { recursive: true });
    writeFileSync(this.authPath(), `${JSON.stringify(record, null, 2)}\n`, "utf8");
  }

  /** Remove editor state (used by tests). */
  resetEditorState(): void {
    rmSync(path.join(this.root, ".kelik-editor"), { recursive: true, force: true });
    rmSync(this.historyDir(), { recursive: true, force: true });
  }
}
