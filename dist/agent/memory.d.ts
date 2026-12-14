/**
 * Kelik AI agent framework — project understanding, long-term memory,
 * recovery checkpoints and documentation generation (3.20.27).
 *
 * Everything here is deterministic and pure: no input object is ever
 * mutated, no clock or randomness is consulted, and every result is
 * plain JSON-serializable data (except the guard callback accepted by
 * {@link safeEdit}). Any AI model/agent can therefore index a project,
 * persist the memory between sessions, ask for a budgeted context pack
 * for a task, checkpoint before editing, roll back when a guard fails,
 * and regenerate docs — without Kelik depending on that model.
 */
import type { AgentFiles } from "./types.js";
/** One indexed file: identity, size, symbols and raw references. */
export interface FileIndex {
    path: string;
    language: string;
    /** UTF-8 byte length of the content. */
    bytes: number;
    lines: number;
    /** Content hash (see hashText in types.ts). */
    hash: string;
    /** Extracted symbol names, kind-prefixed, e.g. "PAGE:Home", "function:login". Capped. */
    symbols: string[];
    /** Raw import/include/link specifiers exactly as written. Capped. */
    imports: string[];
}
export type DependencyKind = "import" | "require" | "include" | "use" | "link" | "script" | "stylesheet" | "asset";
/** A resolved dependency between two files in the project. */
export interface DependencyEdge {
    from: string;
    to: string;
    kind: DependencyKind;
}
/** Coarse architectural buckets; a file may appear in more than one. */
export interface Architecture {
    pages: string[];
    components: string[];
    styles: string[];
    scripts: string[];
    data: string[];
    entryPoints: string[];
}
export interface ProjectTotals {
    files: number;
    bytes: number;
    lines: number;
    symbols: number;
    dependencies: number;
    /** File count per language, e.g. { kelik: 3, css: 1 }. */
    languages: Record<string, number>;
}
export interface ProjectIndex {
    files: FileIndex[];
    dependencies: DependencyEdge[];
    architecture: Architecture;
    totals: ProjectTotals;
    summary: string;
}
/** A recorded decision, kept across sessions in project memory. */
export interface Decision {
    text: string;
    /** Optional free-form timestamp/label supplied by the caller. */
    at?: string;
}
/**
 * Serializable long-term memory for a project. Persist it as JSON;
 * {@link updateProjectMemory} diffs it against the current files.
 */
export interface ProjectMemory {
    version: 1;
    /** Path → content hash at the time the memory was (last) built. */
    createdFrom: Record<string, string>;
    /** Human-readable index summary (see ProjectIndex.summary). */
    summary: string;
    architecture: Architecture;
    totals: ProjectTotals;
    notes: string[];
    decisions: Decision[];
}
export interface MemoryUpdate {
    memory: ProjectMemory;
    added: string[];
    changed: string[];
    removed: string[];
}
/** One file selected for a task, with why it was chosen. */
export interface ContextFile {
    path: string;
    reason: string;
    excerpt: string;
    score: number;
}
export interface ContextPack {
    task: string;
    files: ContextFile[];
    /** Sum of excerpt lengths; never exceeds the requested budget. */
    totalChars: number;
    /** Paths that did not fit (or were not selected), in rank order. */
    omitted: string[];
}
/** A restorable snapshot of a file set. */
export interface Checkpoint {
    /** Deterministic id derived from label + file hashes. */
    id: string;
    label: string;
    hashes: Record<string, string>;
    files: AgentFiles;
}
export interface CheckpointDiff {
    added: string[];
    changed: string[];
    removed: string[];
}
export interface GuardResult {
    ok: boolean;
    reasons: string[];
}
export type EditGuard = (next: AgentFiles) => GuardResult;
export interface SafeEditResult {
    /** The edited files when accepted; the original files when rolled back. */
    files: AgentFiles;
    accepted: boolean;
    reasons: string[];
    added: string[];
    changed: string[];
    removed: string[];
    /** Rollback details when the guard rejected the edit; null on success. */
    rollback: {
        restored: true;
        attemptedPaths: string[];
        reasons: string[];
    } | null;
}
/**
 * Extract kind-prefixed symbol names from one file's content.
 * Kelik PAGE/COMPONENT/SECTION/FORM/CLASS names, JS/TS
 * function/class/const/export names, PHP function/class names, HTML
 * form ids and headings, CSS class selectors, plus JSON keys, SQL
 * tables and Markdown headings. Deduplicated and capped.
 */
export declare function extractSymbols(path: string, content: string): string[];
/**
 * Raw import/include/link specifiers written in one file, deduplicated
 * and capped. External URLs are included; anchors are not.
 */
export declare function extractImports(path: string, content: string): string[];
/**
 * Index a whole project: per-file metadata, symbols and imports,
 * resolved dependency edges, architecture buckets, totals and a
 * one-line summary. Pure and deterministic (paths sorted).
 */
export declare function indexProject(files: AgentFiles): ProjectIndex;
/**
 * Create serializable long-term memory for a project: the file hashes
 * it was built from, the index summary/architecture/totals, free-form
 * notes and an empty decision log.
 */
export declare function createProjectMemory(files: AgentFiles, notes?: string | string[]): ProjectMemory;
/**
 * Diff stored memory against the current files and return refreshed
 * memory (notes and decisions preserved) plus added/changed/removed
 * paths. The input memory is not mutated.
 */
export declare function updateProjectMemory(memory: ProjectMemory, files: AgentFiles): MemoryUpdate;
/**
 * Append a decision to project memory, returning new memory.
 * Accepts a plain string or a {@link Decision}. Throws on empty text.
 */
export declare function rememberDecision(memory: ProjectMemory, decision: string | Decision): ProjectMemory;
/**
 * Build a budgeted context pack for a task: files ranked by keyword
 * match in path, symbols and content plus dependency centrality,
 * each with a reason and an excerpt centred on the first keyword hit.
 * `totalChars` never exceeds `budgetChars`; files that do not fit are
 * listed in `omitted` in rank order.
 */
export declare function contextPack(files: AgentFiles, task: string, budgetChars?: number): ContextPack;
/**
 * Snapshot a file set under a label. The id is deterministic
 * (label + sorted file hashes), so identical snapshots share an id.
 * The checkpoint holds its own copy; later edits cannot leak into it.
 */
export declare function checkpoint(files: AgentFiles, label: string): Checkpoint;
/** Added/changed/removed paths between two checkpoints (a → b). */
export declare function diffCheckpoints(a: Checkpoint, b: Checkpoint): CheckpointDiff;
/** Return an independent copy of a checkpoint's files. */
export declare function restoreCheckpoint(cp: Checkpoint): AgentFiles;
/**
 * Apply edits (a null value deletes the file) only if `guard`
 * approves the resulting file set. The guard receives its own copy,
 * so it cannot mutate the outcome. When the guard rejects — or
 * throws — the original files are returned with rollback info.
 * Inputs are never mutated.
 */
export declare function safeEdit(files: AgentFiles, edits: Record<string, string | null>, guard: EditGuard): SafeEditResult;
/**
 * Generate Markdown documentation for a project: summary,
 * architecture buckets, a file table, symbols per file, dependency
 * edges and entry points.
 */
export declare function generateDocs(files: AgentFiles): string;
