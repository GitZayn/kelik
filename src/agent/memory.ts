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

import { hashText, languageOf } from "./types.js";
import type { AgentFiles } from "./types.js";

/* ------------------------------------------------------------------ */
/* Public interfaces                                                   */
/* ------------------------------------------------------------------ */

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

export type DependencyKind =
  | "import"
  | "require"
  | "include"
  | "use"
  | "link"
  | "script"
  | "stylesheet"
  | "asset";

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
  rollback: { restored: true; attemptedPaths: string[]; reasons: string[] } | null;
}

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const MAX_SYMBOLS = 50;
const MAX_IMPORTS = 50;
const DEFAULT_BUDGET_CHARS = 12000;
/** Largest excerpt taken from a single file in a context pack. */
const MAX_EXCERPT_CHARS = 6000;
/** Smallest excerpt worth including; below this a file is omitted. */
const MIN_EXCERPT_CHARS = 200;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "into", "please",
  "fix", "add", "update", "change", "make", "create", "remove", "delete",
  "use", "using", "should", "would", "when", "where", "what", "how",
  "page", "file", "code", "work", "need", "want", "new", "all", "any",
]);

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

/** Code-unit ordering: deterministic in every locale/runtime. */
function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortedPaths(files: AgentFiles): string[] {
  return Object.keys(files).sort(compareStrings);
}

function extensionOf(path: string): string {
  const base = path.split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

function dirnameOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash >= 0 ? path.slice(0, slash) : "";
}

function basenameOf(path: string): string {
  return path.split("/").pop() ?? path;
}

/** Normalize a slash path: resolve "." and ".." segments lexically. */
function normalizePath(path: string): string {
  const out: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") out.pop();
    else out.push(segment);
  }
  return out.join("/");
}

function countLines(content: string): number {
  if (content === "") return 0;
  const parts = content.split("\n").length;
  return content.endsWith("\n") ? parts - 1 : parts;
}

const encoder = new TextEncoder();

function dedupeCap(values: string[], cap: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed === "" || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= cap) break;
  }
  return out;
}

function hashesOf(files: AgentFiles): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const path of sortedPaths(files)) hashes[path] = hashText(files[path]);
  return hashes;
}

function diffHashes(
  before: Record<string, string>,
  after: Record<string, string>,
): CheckpointDiff {
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  for (const path of Object.keys(after).sort()) {
    if (!(path in before)) added.push(path);
    else if (before[path] !== after[path]) changed.push(path);
  }
  for (const path of Object.keys(before).sort()) {
    if (!(path in after)) removed.push(path);
  }
  return { added, changed, removed };
}

/* ------------------------------------------------------------------ */
/* Symbol extraction                                                   */
/* ------------------------------------------------------------------ */

function collect(content: string, pattern: RegExp, prefix: string, into: string[]): void {
  for (const match of content.matchAll(pattern)) {
    const name = (match[1] ?? "").trim();
    if (name !== "") into.push(`${prefix}:${name}`);
  }
}

/**
 * Extract kind-prefixed symbol names from one file's content.
 * Kelik PAGE/COMPONENT/SECTION/FORM/CLASS names, JS/TS
 * function/class/const/export names, PHP function/class names, HTML
 * form ids and headings, CSS class selectors, plus JSON keys, SQL
 * tables and Markdown headings. Deduplicated and capped.
 */
export function extractSymbols(path: string, content: string): string[] {
  const language = languageOf(path);
  const symbols: string[] = [];

  if (language === "kelik") {
    collect(content, /^\s*PAGE\s+"([^"]+)"/gm, "PAGE", symbols);
    collect(content, /^\s*COMPONENT\s+"([^"]+)"/gm, "COMPONENT", symbols);
    collect(content, /^\s*SECTION\s+"([^"]+)"/gm, "SECTION", symbols);
    collect(content, /^\s*FORM\s+"([^"]+)"/gm, "FORM", symbols);
    collect(content, /^\s*CLASS\s+"([^"]+)"/gm, "CLASS", symbols);
  } else if (language === "javascript" || language === "typescript") {
    collect(content, /\b(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/g, "function", symbols);
    collect(content, /\b(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/g, "class", symbols);
    collect(content, /\b(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/g, "type", symbols);
    collect(content, /\b(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g, "const", symbols);
    // Named exports: export { a, b as c } — record the exported name.
    for (const match of content.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
      for (const part of (match[1] ?? "").split(",")) {
        const name = part.trim().split(/\s+as\s+/).pop()?.trim() ?? "";
        if (/^[A-Za-z_$][\w$]*$/.test(name)) symbols.push(`export:${name}`);
      }
    }
    collect(content, /\bexport\s+default\s+(?:function|class)\s+([A-Za-z_$][\w$]*)/g, "export", symbols);
  } else if (language === "php") {
    collect(content, /\bfunction\s+([A-Za-z_][\w]*)\s*\(/g, "function", symbols);
    collect(content, /\b(?:abstract\s+|final\s+)?(?:class|interface|trait)\s+([A-Za-z_][\w]*)/g, "class", symbols);
    collect(content, /\bconst\s+([A-Z_][A-Z0-9_]*)\s*=/g, "const", symbols);
  } else if (language === "html") {
    for (const match of content.matchAll(/<form\b[^>]*>/gi)) {
      const tag = match[0];
      const id = /\bid\s*=\s*"([^"]+)"/i.exec(tag)?.[1] ?? /\bid\s*=\s*'([^']+)'/i.exec(tag)?.[1];
      const name = /\bname\s*=\s*"([^"]+)"/i.exec(tag)?.[1] ?? /\bname\s*=\s*'([^']+)'/i.exec(tag)?.[1];
      const label = id ?? name;
      if (label) symbols.push(`form:${label}`);
    }
    for (const match of content.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
      const text = (match[2] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (text !== "") symbols.push(`heading:${text}`);
    }
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(content)?.[1]
      ?.replace(/\s+/g, " ").trim();
    if (title) symbols.push(`title:${title}`);
  } else if (language === "css") {
    // Strip comments, strings and url(...) so ".png" in a url is not a class.
    const cleaned = content
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/url\([^)]*\)/gi, " ")
      .replace(/"[^"]*"|'[^']*'/g, " ");
    collect(cleaned, /\.(-?[_a-zA-Z][\w-]*)/g, "class", symbols);
  } else if (language === "json") {
    try {
      const parsed: unknown = JSON.parse(content);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const key of Object.keys(parsed)) symbols.push(`key:${key}`);
      }
    } catch {
      // Invalid JSON simply yields no symbols.
    }
  } else if (language === "sql") {
    collect(content, /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?([A-Za-z_][\w]*)/gi, "table", symbols);
  } else if (language === "markdown") {
    collect(content, /^#{1,6}\s+(.+?)\s*$/gm, "heading", symbols);
  }

  return dedupeCap(symbols, MAX_SYMBOLS);
}

/* ------------------------------------------------------------------ */
/* Import / reference extraction                                       */
/* ------------------------------------------------------------------ */

interface RawReference {
  specifier: string;
  kind: DependencyKind;
}

const NON_FILE_SCHEME = /^(?:https?:)?\/\/|^(?:mailto|tel|sms|data|javascript|blob):|^#/i;

function extractReferences(path: string, content: string): RawReference[] {
  const language = languageOf(path);
  const refs: RawReference[] = [];
  const push = (specifier: string | undefined, kind: DependencyKind): void => {
    const value = (specifier ?? "").trim();
    if (value !== "") refs.push({ specifier: value, kind });
  };

  if (language === "kelik") {
    for (const m of content.matchAll(/^\s*INCLUDE\s+"([^"]+)"/gm)) push(m[1], "include");
    for (const m of content.matchAll(/^\s*USE\s+"([^"]+)"/gm)) push(m[1], "use");
  } else if (language === "javascript" || language === "typescript") {
    for (const m of content.matchAll(/\bimport\s+(?:[^'"]*?\sfrom\s+)?["']([^"']+)["']/g)) push(m[1], "import");
    for (const m of content.matchAll(/\bexport\s+[^'"]*?\sfrom\s+["']([^"']+)["']/g)) push(m[1], "import");
    for (const m of content.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) push(m[1], "import");
    for (const m of content.matchAll(/\brequire\s*\(\s*["']([^"']+)["']\s*\)/g)) push(m[1], "require");
  } else if (language === "php") {
    for (const m of content.matchAll(/\b(include|require)(?:_once)?\b\s*\(?\s*(?:__DIR__\s*\.\s*)?["']([^"']+)["']/g)) {
      push(m[2], m[1] === "require" ? "require" : "include");
    }
  } else if (language === "html") {
    for (const m of content.matchAll(/<link\b[^>]*>/gi)) {
      const tag = m[0];
      const href = /\bhref\s*=\s*"([^"]+)"/i.exec(tag)?.[1] ?? /\bhref\s*=\s*'([^']+)'/i.exec(tag)?.[1];
      push(href, /rel\s*=\s*["'][^"']*stylesheet/i.test(tag) ? "stylesheet" : "link");
    }
    for (const m of content.matchAll(/<script\b[^>]*\bsrc\s*=\s*"([^"]+)"/gi)) push(m[1], "script");
    for (const m of content.matchAll(/<script\b[^>]*\bsrc\s*=\s*'([^']+)'/gi)) push(m[1], "script");
    for (const m of content.matchAll(/<a\b[^>]*\bhref\s*=\s*"([^"]+)"/gi)) push(m[1], "link");
    for (const m of content.matchAll(/<a\b[^>]*\bhref\s*=\s*'([^']+)'/gi)) push(m[1], "link");
    for (const m of content.matchAll(/<img\b[^>]*\bsrc\s*=\s*"([^"]+)"/gi)) push(m[1], "asset");
    for (const m of content.matchAll(/<form\b[^>]*\baction\s*=\s*"([^"]+)"/gi)) push(m[1], "link");
  } else if (language === "css") {
    for (const m of content.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)) push(m[1], "import");
    for (const m of content.matchAll(/@import\s+url\(\s*([^"')]+?)\s*\)/g)) push(m[1], "import");
    for (const m of content.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g)) {
      // @import url(...) was already captured above; dedupe happens later.
      push(m[1], "asset");
    }
  }

  // Drop anchors and non-file schemes; keep external URLs in `imports`
  // (they are real references) but they never resolve to an edge.
  const seen = new Set<string>();
  const out: RawReference[] = [];
  for (const ref of refs) {
    if (/^#/.test(ref.specifier) || /^(?:mailto|tel|sms|data|javascript|blob):/i.test(ref.specifier)) continue;
    const key = `${ref.kind}\0${ref.specifier}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
    if (out.length >= MAX_IMPORTS) break;
  }
  return out;
}

/**
 * Raw import/include/link specifiers written in one file, deduplicated
 * and capped. External URLs are included; anchors are not.
 */
export function extractImports(path: string, content: string): string[] {
  return dedupeCap(
    extractReferences(path, content).map((ref) => ref.specifier),
    MAX_IMPORTS,
  );
}

/* ------------------------------------------------------------------ */
/* Dependency resolution                                               */
/* ------------------------------------------------------------------ */

const RESOLVE_EXTENSIONS = [
  ".kelik", ".html", ".htm", ".css", ".js", ".mjs", ".ts", ".tsx",
  ".jsx", ".php", ".json", ".md", ".sql",
];

/**
 * Resolve a relative (or root-relative) specifier against the known
 * file set. Tries the exact path, ESM ".js"→".ts" substitution,
 * extension completion and directory index files. Returns undefined
 * for bare package names, external URLs and missing files.
 */
function resolveSpecifier(
  fromPath: string,
  specifier: string,
  known: Set<string>,
): string | undefined {
  if (NON_FILE_SCHEME.test(specifier)) return undefined;
  let clean = specifier.split(/[?#]/)[0] ?? "";
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Keep the raw specifier.
  }
  if (clean === "") return undefined;

  const isRootRelative = clean.startsWith("/");
  const isRelative = clean.startsWith("./") || clean.startsWith("../") || clean === "." || clean === "..";
  const hasSlash = clean.includes("/");
  const hasExtension = /\.[A-Za-z0-9]+$/.test(clean);
  // Bare package names ("react", "@scope/pkg") never resolve locally.
  if (!isRootRelative && !isRelative && !hasExtension && !hasSlash) return undefined;
  if (!isRootRelative && !isRelative && !hasExtension && hasSlash && !clean.startsWith(".")) {
    // "partials/cta" style paths are treated as project-relative only
    // when a candidate actually exists (checked below); bare package
    // subpaths simply will not match.
  }

  const base = isRootRelative
    ? normalizePath(clean)
    : normalizePath(`${dirnameOf(fromPath)}/${clean}`);
  const projectRelative = normalizePath(clean);

  const candidates: string[] = [];
  const addCandidates = (stem: string): void => {
    if (stem === "") return;
    candidates.push(stem);
    // ESM TypeScript convention: "./util.js" is authored as util.ts.
    if (stem.endsWith(".js")) candidates.push(`${stem.slice(0, -3)}.ts`, `${stem.slice(0, -3)}.tsx`);
    if (stem.endsWith(".mjs")) candidates.push(`${stem.slice(0, -4)}.mts`);
    if (!hasExtension) {
      for (const ext of RESOLVE_EXTENSIONS) candidates.push(stem + ext);
    }
    for (const ext of RESOLVE_EXTENSIONS) candidates.push(`${stem}/index${ext}`);
  };
  addCandidates(base);
  if (projectRelative !== base) addCandidates(projectRelative);

  for (const candidate of candidates) {
    if (known.has(candidate)) return candidate;
  }
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Architecture classification                                         */
/* ------------------------------------------------------------------ */

const COMPONENT_DIRS = new Set(["components", "component", "partials", "partial", "includes", "include"]);
const DATA_EXTENSIONS = new Set([
  "json", "sql", "csv", "tsv", "yaml", "yml", "toml", "xml", "txt", "md",
]);

function classify(
  index: FileIndex[],
  dependencies: DependencyEdge[],
): Architecture {
  const pages: string[] = [];
  const components: string[] = [];
  const styles: string[] = [];
  const scripts: string[] = [];
  const data: string[] = [];

  for (const file of index) {
    const ext = extensionOf(file.path);
    const segments = file.path.split("/").slice(0, -1).map((s) => s.toLowerCase());
    const inComponentDir = segments.some((s) => COMPONENT_DIRS.has(s));
    const isPartialName = basenameOf(file.path).startsWith("_");
    const definesComponent = file.symbols.some((s) => s.startsWith("COMPONENT:"));
    const definesPage = file.symbols.some((s) => s.startsWith("PAGE:"));

    if (definesComponent || inComponentDir || isPartialName) components.push(file.path);
    if (file.language === "css") styles.push(file.path);
    if (file.language === "javascript" || file.language === "typescript") scripts.push(file.path);
    if (DATA_EXTENSIONS.has(ext)) data.push(file.path);

    const isPageLike =
      definesPage ||
      ((file.language === "html" || file.language === "php") &&
        !inComponentDir &&
        !isPartialName &&
        !segments.includes("lib") &&
        !segments.includes("vendor"));
    if (isPageLike) pages.push(file.path);
  }

  const targeted = new Set(dependencies.map((edge) => edge.to));
  const entryPoints = new Set<string>();
  for (const file of index) {
    const stem = basenameOf(file.path).replace(/\.[^.]+$/, "").toLowerCase();
    if (stem === "index" || stem === "main" || stem === "app" || stem === "home") {
      entryPoints.add(file.path);
    }
  }
  for (const page of pages) {
    if (!targeted.has(page)) entryPoints.add(page);
  }
  if (entryPoints.size === 0) {
    for (const page of pages) entryPoints.add(page);
  }

  const sort = (values: string[]): string[] => [...new Set(values)].sort();
  return {
    pages: sort(pages),
    components: sort(components),
    styles: sort(styles),
    scripts: sort(scripts),
    data: sort(data),
    entryPoints: sort([...entryPoints]),
  };
}

function summarize(totals: ProjectTotals, architecture: Architecture): string {
  const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
  const languages = Object.entries(totals.languages)
    .sort((a, b) => b[1] - a[1] || compareStrings(a[0], b[0]))
    .map(([language, count]) => `${language} ${count}`)
    .join(", ");
  const parts = [
    plural(totals.files, "file"),
    plural(architecture.pages.length, "page"),
    plural(architecture.components.length, "component"),
    plural(architecture.styles.length, "style"),
    plural(architecture.scripts.length, "script"),
    `${architecture.data.length} data`,
    plural(totals.dependencies, "dependency").replace("dependencys", "dependencies"),
    plural(totals.lines, "line"),
    `${totals.bytes} bytes`,
  ];
  return languages === "" ? `${parts.join(", ")}.` : `${parts.join(", ")} (${languages}).`;
}

/* ------------------------------------------------------------------ */
/* indexProject                                                        */
/* ------------------------------------------------------------------ */

/**
 * Index a whole project: per-file metadata, symbols and imports,
 * resolved dependency edges, architecture buckets, totals and a
 * one-line summary. Pure and deterministic (paths sorted).
 */
export function indexProject(files: AgentFiles): ProjectIndex {
  const paths = sortedPaths(files);
  const known = new Set(paths);
  const references = new Map<string, RawReference[]>();

  const fileIndexes: FileIndex[] = paths.map((path) => {
    const content = files[path];
    const refs = extractReferences(path, content);
    references.set(path, refs);
    return {
      path,
      language: languageOf(path),
      bytes: encoder.encode(content).length,
      lines: countLines(content),
      hash: hashText(content),
      symbols: extractSymbols(path, content),
      imports: dedupeCap(refs.map((ref) => ref.specifier), MAX_IMPORTS),
    };
  });

  // Kelik USE "Name" resolves to the file defining COMPONENT "Name".
  const componentOwners = new Map<string, string>();
  for (const file of fileIndexes) {
    for (const symbol of file.symbols) {
      if (symbol.startsWith("COMPONENT:")) {
        const name = symbol.slice("COMPONENT:".length);
        if (!componentOwners.has(name)) componentOwners.set(name, file.path);
      }
    }
  }

  const edgeKeys = new Set<string>();
  const dependencies: DependencyEdge[] = [];
  for (const file of fileIndexes) {
    for (const ref of references.get(file.path) ?? []) {
      const to =
        ref.kind === "use"
          ? componentOwners.get(ref.specifier)
          : resolveSpecifier(file.path, ref.specifier, known);
      if (to === undefined || to === file.path) continue;
      const key = `${file.path}\0${to}\0${ref.kind}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      dependencies.push({ from: file.path, to, kind: ref.kind });
    }
  }
  dependencies.sort(
    (a, b) =>
      compareStrings(a.from, b.from) ||
      compareStrings(a.to, b.to) ||
      compareStrings(a.kind, b.kind),
  );

  const architecture = classify(fileIndexes, dependencies);
  const languages: Record<string, number> = {};
  for (const file of fileIndexes) {
    languages[file.language] = (languages[file.language] ?? 0) + 1;
  }
  const totals: ProjectTotals = {
    files: fileIndexes.length,
    bytes: fileIndexes.reduce((sum, f) => sum + f.bytes, 0),
    lines: fileIndexes.reduce((sum, f) => sum + f.lines, 0),
    symbols: fileIndexes.reduce((sum, f) => sum + f.symbols.length, 0),
    dependencies: dependencies.length,
    languages,
  };

  return {
    files: fileIndexes,
    dependencies,
    architecture,
    totals,
    summary: summarize(totals, architecture),
  };
}

/* ------------------------------------------------------------------ */
/* Long-term memory                                                    */
/* ------------------------------------------------------------------ */

function normalizeNotes(notes: string | string[] | undefined): string[] {
  if (notes === undefined) return [];
  const list = Array.isArray(notes) ? notes : [notes];
  return list.map((note) => note.trim()).filter((note) => note !== "");
}

/**
 * Create serializable long-term memory for a project: the file hashes
 * it was built from, the index summary/architecture/totals, free-form
 * notes and an empty decision log.
 */
export function createProjectMemory(
  files: AgentFiles,
  notes?: string | string[],
): ProjectMemory {
  const index = indexProject(files);
  return {
    version: 1,
    createdFrom: hashesOf(files),
    summary: index.summary,
    architecture: index.architecture,
    totals: index.totals,
    notes: normalizeNotes(notes),
    decisions: [],
  };
}

/**
 * Diff stored memory against the current files and return refreshed
 * memory (notes and decisions preserved) plus added/changed/removed
 * paths. The input memory is not mutated.
 */
export function updateProjectMemory(
  memory: ProjectMemory,
  files: AgentFiles,
): MemoryUpdate {
  const index = indexProject(files);
  const currentHashes = hashesOf(files);
  const { added, changed, removed } = diffHashes(memory.createdFrom, currentHashes);
  return {
    memory: {
      version: 1,
      createdFrom: currentHashes,
      summary: index.summary,
      architecture: index.architecture,
      totals: index.totals,
      notes: [...memory.notes],
      decisions: memory.decisions.map((decision) => ({ ...decision })),
    },
    added,
    changed,
    removed,
  };
}

/**
 * Append a decision to project memory, returning new memory.
 * Accepts a plain string or a {@link Decision}. Throws on empty text.
 */
export function rememberDecision(
  memory: ProjectMemory,
  decision: string | Decision,
): ProjectMemory {
  const normalized: Decision =
    typeof decision === "string" ? { text: decision.trim() } : { ...decision, text: decision.text.trim() };
  if (normalized.text === "") {
    throw new TypeError("rememberDecision: decision text must not be empty");
  }
  return {
    ...memory,
    createdFrom: { ...memory.createdFrom },
    architecture: {
      pages: [...memory.architecture.pages],
      components: [...memory.architecture.components],
      styles: [...memory.architecture.styles],
      scripts: [...memory.architecture.scripts],
      data: [...memory.architecture.data],
      entryPoints: [...memory.architecture.entryPoints],
    },
    totals: { ...memory.totals, languages: { ...memory.totals.languages } },
    notes: [...memory.notes],
    decisions: [...memory.decisions.map((d) => ({ ...d })), normalized],
  };
}

/* ------------------------------------------------------------------ */
/* Context pack                                                        */
/* ------------------------------------------------------------------ */

function taskKeywords(task: string): string[] {
  const tokens = task
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
  return [...new Set(tokens)];
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let at = haystack.indexOf(needle);
  while (at >= 0) {
    count += 1;
    at = haystack.indexOf(needle, at + needle.length);
  }
  return count;
}

interface ScoredFile {
  path: string;
  score: number;
  reasons: string[];
  firstHit: number;
}

function scoreFiles(files: AgentFiles, index: ProjectIndex, keywords: string[]): ScoredFile[] {
  const degree = new Map<string, number>();
  for (const edge of index.dependencies) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1);
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1);
  }
  const entryPoints = new Set(index.architecture.entryPoints);

  const scored = index.files.map((file): ScoredFile => {
    const content = files[file.path];
    const lowerContent = content.toLowerCase();
    const lowerPath = file.path.toLowerCase();
    const pathTokens = new Set(
      lowerPath.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^a-z0-9]+/).filter(Boolean),
    );
    const reasons: string[] = [];
    let score = 0;
    let firstHit = -1;

    for (const keyword of keywords) {
      if (pathTokens.has(keyword)) {
        score += 40;
        reasons.push(`path matches '${keyword}'`);
      } else if (lowerPath.includes(keyword)) {
        score += 25;
        reasons.push(`path contains '${keyword}'`);
      }
      const symbolHit = file.symbols.find((symbol) =>
        symbol.toLowerCase().includes(keyword),
      );
      if (symbolHit !== undefined) {
        score += 30;
        reasons.push(`symbol ${symbolHit} matches '${keyword}'`);
      }
      const occurrences = countOccurrences(lowerContent, keyword);
      if (occurrences > 0) {
        score += Math.min(occurrences, 10) * 3;
        reasons.push(`content matches '${keyword}' (${occurrences}×)`);
        const at = lowerContent.indexOf(keyword);
        if (firstHit < 0 || at < firstHit) firstHit = at;
      }
    }

    const centrality = degree.get(file.path) ?? 0;
    if (centrality > 0) {
      score += Math.min(centrality, 10) * 2;
      if (centrality >= 3) reasons.push(`dependency hub (degree ${centrality})`);
    }
    if (entryPoints.has(file.path)) {
      score += 5;
      reasons.push("entry point");
    }
    if (reasons.length === 0) {
      reasons.push(
        centrality > 0
          ? `connected file (degree ${centrality})`
          : "project file (no direct keyword match)",
      );
    }
    return { path: file.path, score, reasons, firstHit };
  });

  scored.sort((a, b) => b.score - a.score || compareStrings(a.path, b.path));
  return scored;
}

function makeExcerpt(content: string, firstHit: number, limit: number): string {
  if (content.length <= limit) return content;
  if (limit <= 0) return "";
  const marker = "\n…\n";
  const inner = Math.max(0, limit - marker.length * 2);
  let start: number;
  if (firstHit >= 0) {
    start = Math.max(0, Math.min(firstHit - Math.floor(inner / 3), content.length - inner));
  } else {
    start = 0;
  }
  const slice = content.slice(start, start + inner);
  const prefix = start > 0 ? marker : "";
  const suffix = start + inner < content.length ? marker : "";
  return (prefix + slice + suffix).slice(0, limit);
}

/**
 * Build a budgeted context pack for a task: files ranked by keyword
 * match in path, symbols and content plus dependency centrality,
 * each with a reason and an excerpt centred on the first keyword hit.
 * `totalChars` never exceeds `budgetChars`; files that do not fit are
 * listed in `omitted` in rank order.
 */
export function contextPack(
  files: AgentFiles,
  task: string,
  budgetChars: number = DEFAULT_BUDGET_CHARS,
): ContextPack {
  const budget = Math.max(0, Math.floor(budgetChars));
  const index = indexProject(files);
  const ranked = scoreFiles(files, index, taskKeywords(task));

  const selected: ContextFile[] = [];
  const omitted: string[] = [];
  let totalChars = 0;

  for (const candidate of ranked) {
    const remaining = budget - totalChars;
    const content = files[candidate.path];
    if (remaining <= 0 || (remaining < MIN_EXCERPT_CHARS && content.length > remaining)) {
      omitted.push(candidate.path);
      continue;
    }
    const limit = Math.min(remaining, MAX_EXCERPT_CHARS);
    const excerpt = makeExcerpt(content, candidate.firstHit, limit);
    if (excerpt === "" && content !== "") {
      omitted.push(candidate.path);
      continue;
    }
    selected.push({
      path: candidate.path,
      reason: candidate.reasons.join("; "),
      excerpt,
      score: candidate.score,
    });
    totalChars += excerpt.length;
  }

  return { task, files: selected, totalChars, omitted };
}

/* ------------------------------------------------------------------ */
/* Checkpoints, diff, restore, safe edit                               */
/* ------------------------------------------------------------------ */

/**
 * Snapshot a file set under a label. The id is deterministic
 * (label + sorted file hashes), so identical snapshots share an id.
 * The checkpoint holds its own copy; later edits cannot leak into it.
 */
export function checkpoint(files: AgentFiles, label: string): Checkpoint {
  const hashes = hashesOf(files);
  const fingerprint = sortedPaths(files)
    .map((path) => `${path}:${hashes[path]}`)
    .join("\n");
  return {
    id: `cp-${hashText(`${label}\n${fingerprint}`)}`,
    label,
    hashes,
    files: { ...files },
  };
}

/** Added/changed/removed paths between two checkpoints (a → b). */
export function diffCheckpoints(a: Checkpoint, b: Checkpoint): CheckpointDiff {
  const before = a.hashes ?? hashesOf(a.files);
  const after = b.hashes ?? hashesOf(b.files);
  return diffHashes(before, after);
}

/** Return an independent copy of a checkpoint's files. */
export function restoreCheckpoint(cp: Checkpoint): AgentFiles {
  return { ...cp.files };
}

/**
 * Apply edits (a null value deletes the file) only if `guard`
 * approves the resulting file set. The guard receives its own copy,
 * so it cannot mutate the outcome. When the guard rejects — or
 * throws — the original files are returned with rollback info.
 * Inputs are never mutated.
 */
export function safeEdit(
  files: AgentFiles,
  edits: Record<string, string | null>,
  guard: EditGuard,
): SafeEditResult {
  const next: AgentFiles = { ...files };
  for (const [path, content] of Object.entries(edits)) {
    if (content === null) delete next[path];
    else next[path] = content;
  }
  const { added, changed, removed } = diffHashes(hashesOf(files), hashesOf(next));
  const attemptedPaths = Object.keys(edits).sort();

  let result: GuardResult;
  try {
    result = guard({ ...next });
  } catch (error) {
    result = {
      ok: false,
      reasons: [`guard threw: ${error instanceof Error ? error.message : String(error)}`],
    };
  }

  if (!result.ok) {
    const reasons = result.reasons.length > 0 ? [...result.reasons] : ["guard rejected the edit"];
    return {
      files: { ...files },
      accepted: false,
      reasons,
      added,
      changed,
      removed,
      rollback: { restored: true, attemptedPaths, reasons: [...reasons] },
    };
  }

  return {
    files: next,
    accepted: true,
    reasons: [...result.reasons],
    added,
    changed,
    removed,
    rollback: null,
  };
}

/* ------------------------------------------------------------------ */
/* Documentation generation                                            */
/* ------------------------------------------------------------------ */

function escapeCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function pathList(paths: string[]): string {
  return paths.length === 0 ? "_None._" : paths.map((path) => `- \`${path}\``).join("\n");
}

/**
 * Generate Markdown documentation for a project: summary,
 * architecture buckets, a file table, symbols per file, dependency
 * edges and entry points.
 */
export function generateDocs(files: AgentFiles): string {
  const index = indexProject(files);
  const { architecture, totals } = index;
  const lines: string[] = [];

  lines.push("# Project Documentation", "");
  lines.push(index.summary, "");

  lines.push("## Architecture", "");
  lines.push("### Pages", "", pathList(architecture.pages), "");
  lines.push("### Components", "", pathList(architecture.components), "");
  lines.push("### Styles", "", pathList(architecture.styles), "");
  lines.push("### Scripts", "", pathList(architecture.scripts), "");
  lines.push("### Data", "", pathList(architecture.data), "");

  lines.push("## Entry Points", "", pathList(architecture.entryPoints), "");

  lines.push("## Files", "");
  if (index.files.length === 0) {
    lines.push("_No files._", "");
  } else {
    lines.push("| Path | Language | Bytes | Lines | Symbols |");
    lines.push("| --- | --- | ---: | ---: | ---: |");
    for (const file of index.files) {
      lines.push(
        `| \`${escapeCell(file.path)}\` | ${file.language} | ${file.bytes} | ${file.lines} | ${file.symbols.length} |`,
      );
    }
    lines.push("");
    lines.push(
      `${totals.files} files, ${totals.bytes} bytes, ${totals.lines} lines, ${totals.symbols} symbols.`,
      "",
    );
  }

  lines.push("## Symbols", "");
  const withSymbols = index.files.filter((file) => file.symbols.length > 0);
  if (withSymbols.length === 0) {
    lines.push("_No symbols extracted._", "");
  } else {
    for (const file of withSymbols) {
      lines.push(`### \`${file.path}\``, "");
      for (const symbol of file.symbols) lines.push(`- \`${escapeCell(symbol)}\``);
      lines.push("");
    }
  }

  lines.push("## Dependencies", "");
  if (index.dependencies.length === 0) {
    lines.push("_No resolved dependencies._", "");
  } else {
    lines.push("| From | To | Kind |");
    lines.push("| --- | --- | --- |");
    for (const edge of index.dependencies) {
      lines.push(`| \`${escapeCell(edge.from)}\` | \`${escapeCell(edge.to)}\` | ${edge.kind} |`);
    }
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}
