/**
 * Kelik Studio — Synced reusable blocks (shared, browser-safe).
 *
 * A synced block is saved once and placed on as many pages as
 * the owner likes. Editing it updates every placement — the
 * "edit once, updates everywhere" behaviour owners expect from
 * a reusable block.
 *
 * How it works, in plain Kelik: each placement is a
 * `USE "SyncedPromo"` line, and every page carrying a placement
 * also carries the matching `COMPONENT "SyncedPromo"`
 * declaration (the single source of truth is the library entry
 * in kelik.json `siteTools.synced`; Studio rewrites the
 * declaration on every page when the block changes). Because
 * placements are real language constructs, they survive the
 * Builder, the printer, publish proofs and rollback — there is
 * no hidden runtime state. Detaching a placement replaces the
 * USE with a plain copy the owner can edit freely.
 */

import { copySection, deleteSection, insertSnippet } from "../builder/studio-core.js";
import { validatePatternSource } from "./patterns.js";
import {
  dedentFragment,
  findBlocks,
  indentFragment,
  quoteKelik,
  removeBlock,
  replaceBlock,
} from "./source-blocks.js";

export interface SyncedBlock {
  id: string;
  name: string;
  /** COMPONENT name placements USE, e.g. "SyncedPromoBanner". */
  component: string;
  /** Kelik body fragment — the one copy every placement renders. */
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface SyncedPage {
  file: string;
  source: string;
}

export function syncedComponentName(name: string, taken: ReadonlySet<string>): string {
  const words = name.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  let base = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
  if (base === "" || /^[0-9]/.test(base)) base = `Block${base}`;
  if (!base.startsWith("Synced")) base = `Synced${base}`;
  let candidate = base;
  for (let n = 2; taken.has(candidate); n += 1) candidate = `${base}${n}`;
  return candidate;
}

function validateSyncedSource(source: string): void {
  const problems = validatePatternSource(source);
  if (problems.length > 0) throw new Error(problems[0]);
}

export function createSyncedBlock(
  library: SyncedBlock[],
  input: { name: string; source: string; now?: string },
): SyncedBlock[] {
  const name = input.name.trim();
  if (name === "" || name.length > 80) throw new Error("Give the synced block a name (up to 80 characters).");
  validateSyncedSource(input.source);
  const now = input.now ?? new Date().toISOString();
  const component = syncedComponentName(name, new Set(library.map((b) => b.component)));
  const idBase = component.replace(/^Synced/, "").toLowerCase() || "block";
  let id = idBase;
  for (let n = 2; library.some((b) => b.id === id); n += 1) id = `${idBase}-${n}`;
  return [
    ...library,
    {
      id,
      name,
      component,
      source: `${dedentFragment(input.source)}\n`,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

/** The COMPONENT declaration a page carries for this block. */
export function syncedDeclaration(block: SyncedBlock): string {
  return [
    `COMPONENT ${quoteKelik(block.component)}`,
    indentFragment(block.source.trim(), "    "),
    "END COMPONENT",
  ].join("\n");
}

/**
 * Make sure a page carries the current declaration: replace the
 * existing COMPONENT of the same name, or insert one just before
 * BODY. Returns the (possibly unchanged) source.
 */
export function ensureSyncedDeclaration(pageSource: string, block: SyncedBlock): string {
  const decl = syncedDeclaration(block);
  const existing = findBlocks(pageSource, "COMPONENT", block.component)[0];
  if (existing) {
    const lines = pageSource.split("\n").slice(existing.start, existing.end + 1);
    if (dedentFragment(lines.join("\n")) === decl) return pageSource;
    return replaceBlock(pageSource, existing, indentFragment(decl, existing.indent));
  }
  const lines = pageSource.split("\n");
  const bodyAt = lines.findIndex((l) => /^\s*BODY\s*$/.test(l));
  if (bodyAt === -1) throw new Error("This page has no BODY block, so a synced block cannot be placed on it.");
  lines.splice(bodyAt, 0, decl, "");
  return lines.join("\n");
}

const useLineRe = (component: string): RegExp =>
  new RegExp(`^(\\s*)USE\\s+"${component.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*$`);

/** How many placements of this block a page carries. */
export function countSyncedUses(pageSource: string, block: SyncedBlock): number {
  const re = useLineRe(block.component);
  return pageSource.split("\n").filter((l) => re.test(l)).length;
}

export interface SyncedUsage {
  blockId: string;
  /** Total placements across all pages. */
  placements: number;
  pages: { file: string; placements: number }[];
}

export function syncedUsage(pages: SyncedPage[], block: SyncedBlock): SyncedUsage {
  const perPage = pages
    .map((p) => ({ file: p.file, placements: countSyncedUses(p.source, block) }))
    .filter((p) => p.placements > 0);
  return {
    blockId: block.id,
    placements: perPage.reduce((sum, p) => sum + p.placements, 0),
    pages: perPage,
  };
}

/** Place a synced block on a page at a section position. */
export function insertSyncedBlock(pageSource: string, block: SyncedBlock, atIndex: number): string {
  const withDecl = ensureSyncedDeclaration(pageSource, block);
  return insertSnippet(withDecl, atIndex, `USE ${quoteKelik(block.component)}\nEND USE\n`);
}

/**
 * Rewrite the declaration on every page that carries the block.
 * Returns the updated pages and the files that actually changed.
 */
export function propagateSyncedBlock(
  pages: SyncedPage[],
  block: SyncedBlock,
): { pages: SyncedPage[]; changed: string[] } {
  const changed: string[] = [];
  const next = pages.map((page) => {
    const carries =
      countSyncedUses(page.source, block) > 0 ||
      findBlocks(page.source, "COMPONENT", block.component).length > 0;
    if (!carries) return page;
    const source = ensureSyncedDeclaration(page.source, block);
    if (source !== page.source) changed.push(page.file);
    return { ...page, source };
  });
  return { pages: next, changed };
}

/**
 * Edit a synced block once: update the library entry and rewrite
 * every page carrying it, in one step.
 */
export function editSyncedBlockEverywhere(
  pages: SyncedPage[],
  library: SyncedBlock[],
  id: string,
  source: string,
  now?: string,
): { pages: SyncedPage[]; library: SyncedBlock[]; changed: string[] } {
  validateSyncedSource(source);
  const block = library.find((b) => b.id === id);
  if (!block) throw new Error("That synced block was not found — reload and try again.");
  const updated: SyncedBlock = {
    ...block,
    source: `${dedentFragment(source)}\n`,
    updatedAt: now ?? new Date().toISOString(),
  };
  const nextLibrary = library.map((b) => (b.id === id ? updated : b));
  const { pages: nextPages, changed } = propagateSyncedBlock(pages, updated);
  return { pages: nextPages, library: nextLibrary, changed };
}

/**
 * Detach every placement on one page: each USE becomes a plain
 * copy of the current content, and the declaration is removed.
 * The detached copies no longer follow the synced block.
 */
export function detachSyncedBlock(pageSource: string, block: SyncedBlock): string {
  const re = useLineRe(block.component);
  const lines = pageSource.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] as string;
    const m = re.exec(line);
    if (!m) {
      out.push(line);
      continue;
    }
    const indent = m[1] as string;
    // Block form: USE … END USE. Any children the owner added
    // inside are kept, after the detached copy.
    const children: string[] = [];
    let j = i + 1;
    let depth = 1;
    let blockForm = false;
    for (; j < lines.length; j += 1) {
      const inner = lines[j] as string;
      if (/^\s*END(?:\s+USE)?\s*$/.test(inner)) {
        depth -= 1;
        if (depth === 0) { blockForm = true; break; }
      }
      if (!/^\s*END\b/.test(inner) && (/^\s*[A-Z][A-Z0-9]*\s*$/.test(inner) || /^\s*(COMPONENT|USE|CLASS|ITEM|TAB)\s+"/.test(inner))) depth += 1;
      children.push(inner);
    }
    out.push(indentFragment(block.source.trim(), indent));
    if (blockForm) {
      const kept = children.filter((l) => l.trim() !== "");
      if (kept.length > 0) out.push(...children);
      i = j;
    }
  }
  let source = out.join("\n");
  const decl = findBlocks(source, "COMPONENT", block.component)[0];
  if (decl && countSyncedUses(source, block) === 0) source = removeBlock(source, decl);
  return source;
}

/** Remove every placement on one page (and the declaration). */
export function removeSyncedBlock(pageSource: string, block: SyncedBlock): string {
  const re = useLineRe(block.component);
  const lines = pageSource.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!re.test(lines[i] as string)) {
      out.push(lines[i] as string);
      continue;
    }
    // Skip a following END USE (block form with no children we
    // generated); children, if any, are removed with the block —
    // that is what "remove" means, and the UI confirms first.
    let depth = 1;
    let j = i + 1;
    for (; j < lines.length; j += 1) {
      const inner = lines[j] as string;
      if (/^\s*END(?:\s+USE)?\s*$/.test(inner)) {
        depth -= 1;
        if (depth === 0) break;
      }
      if (!/^\s*END\b/.test(inner) && (/^\s*[A-Z][A-Z0-9]*\s*$/.test(inner) || /^\s*(COMPONENT|USE|CLASS|ITEM|TAB)\s+"/.test(inner))) depth += 1;
    }
    if (j < lines.length && depth === 0) i = j;
  }
  let source = out.join("\n");
  const decl = findBlocks(source, "COMPONENT", block.component)[0];
  if (decl && countSyncedUses(source, block) === 0) source = removeBlock(source, decl);
  return source;
}

/**
 * Turn an existing section into a synced block: save it to the
 * library and replace the section with a placement, so future
 * edits flow back to this page too.
 */
export function convertSectionToSynced(
  library: SyncedBlock[],
  pageSource: string,
  sectionIndex: number,
  name: string,
  now?: string,
): { library: SyncedBlock[]; pageSource: string; block: SyncedBlock } {
  const fragment = copySection(pageSource, sectionIndex);
  const nextLibrary = createSyncedBlock(library, { name, source: fragment, now });
  const block = nextLibrary[nextLibrary.length - 1] as SyncedBlock;
  const without = deleteSection(pageSource, sectionIndex);
  return { library: nextLibrary, pageSource: insertSyncedBlock(without, block, sectionIndex), block };
}

/**
 * Delete a synced block from the library. Placements are either
 * detached into plain copies (default, nothing disappears) or
 * removed — the caller confirms which with the owner.
 */
export function deleteSyncedBlock(
  pages: SyncedPage[],
  library: SyncedBlock[],
  id: string,
  mode: "detach" | "remove" = "detach",
): { pages: SyncedPage[]; library: SyncedBlock[]; changed: string[] } {
  const block = library.find((b) => b.id === id);
  if (!block) throw new Error("That synced block was not found — reload and try again.");
  const changed: string[] = [];
  const nextPages = pages.map((page) => {
    if (countSyncedUses(page.source, block) === 0 &&
        findBlocks(page.source, "COMPONENT", block.component).length === 0) return page;
    const source = mode === "detach" ? detachSyncedBlock(page.source, block) : removeSyncedBlock(page.source, block);
    if (source !== page.source) changed.push(page.file);
    return { ...page, source };
  });
  return { pages: nextPages, library: library.filter((b) => b.id !== id), changed };
}

/** Coerce untrusted JSON into a synced-block library. */
export function parseSyncedLibrary(value: unknown): SyncedBlock[] {
  if (!Array.isArray(value)) return [];
  const out: SyncedBlock[] = [];
  for (const row of value.slice(0, 200)) {
    if (row === null || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.name !== "string" ||
        typeof r.component !== "string" || typeof r.source !== "string") continue;
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(r.component)) continue;
    if (validatePatternSource(r.source).length > 0) continue;
    out.push({
      id: r.id.slice(0, 80),
      name: r.name.slice(0, 80),
      component: r.component,
      source: r.source,
      createdAt: typeof r.createdAt === "string" ? r.createdAt : "",
      updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : "",
    });
  }
  return out;
}
