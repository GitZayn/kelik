/**
 * Kelik Studio core — the pure, browser-safe editing model behind the
 * visual drag-and-drop editor (Kelik Studio).
 *
 * Everything here works on Kelik *source text*: parse → mutate the AST
 * → print. The printer is the single source of truth for formatting, so
 * every Studio edit round-trips through the same canonical form the CLI
 * produces (`print(parse(print(parse(src)))) === print(parse(src))`).
 *
 * Browser safety: this module imports only the parser, the printer and
 * AST types. No Node.js imports, no filesystem, no DOM — it runs
 * identically under Node (tests) and in the browser (Studio UI).
 *
 * Sections: a "section" is one top-level BODY child of a page —
 * except a MAIN landmark, whose children are the sections (imported
 * and generated pages wrap their content sections in MAIN, and each
 * one must stay individually selectable, movable and styleable in
 * Builder; an empty MAIN stays a section itself so it remains
 * visible). Studio lists, reorders, duplicates and deletes sections,
 * inserts snippet fragments, and edits the texts and style props
 * inside a section. Structural edits act on the section's real
 * parent list (BODY or MAIN), so the landmark structure survives:
 * HEADER / FOOTER / NAV / MAIN never land inside MAIN, and a snippet
 * dropped between the last MAIN section and the FOOTER joins MAIN.
 *
 * Text paths: `listSections` returns, per section, every editable text
 * with a stable path of the form `<nodePath>#<field>`:
 *   - nodePath is `self` for the section node itself, otherwise the
 *     dot-joined child indices from the section node (`0`, `1.2`, …).
 *     Tabs and accordion items count as children of TABS / ACCORDION.
 *   - field is `text` for the node's own text (leaf text, button/link
 *     label, form title, tab label, accordion item title, …) or
 *     `prop:NAME` for an editable string prop (ALT, URL, NAME, …).
 * `setSectionText` resolves the same path back to the AST node, so a
 * path from `listSections` always edits exactly the text it named.
 * Paths are positional: they are valid for the source they were listed
 * from and must be re-listed after a structural edit.
 *
 * Breakpoint style edits: Kelik instance props have no breakpoint
 * dimension, but STYLES classes do (MOBILE / TABLET variants, spec
 * 3.4). A breakpoint edit therefore creates or updates a generated
 * class and applies it to the section with a CLASS prop:
 *   - the class name is seeded from the section index
 *     (`studio-<index>`, then `studio-<index>-2`, … if taken), but once
 *     applied it is *stable*: later edits find the section's existing
 *     `studio-*` class and reuse it, so reordering or deleting other
 *     sections never merges two sections' breakpoint styles;
 *   - the prop is upserted into that class's MOBILE or TABLET variant;
 *   - base (desktop) edits write instance props directly, which win
 *     over classes in the cascade, so base and breakpoint values can
 *     coexist without fighting.
 * Setting a prop value to the empty string removes the prop.
 */

import { parse, parseBodyFragment } from "../parser.js";
import { isValidCustomAttrName, isValidCustomAttrValue } from "../grammar.js";
import { print } from "../printer.js";
import { UTILITY_CLASS_NAMES, isUtilityClass } from "../utility-classes.js";
import {
  parseDisplayCondition,
  parsePopupDevices,
  parsePopupFrequency,
  parsePopupReferrers,
  parsePopupSchedule,
  parsePopupTriggers,
} from "../display/model.js";
import type {
  AccordionItemNode,
  BodyNode,
  ClassDefNode,
  PageNode,
  ProgramNode,
  Prop,
  SourceSpan,
  StylesNode,
  TabNode,
} from "../ast.js";

/* ------------------------------------------------------------------ */
/* Public types                                                        */
/* ------------------------------------------------------------------ */

/** One editable text inside a section, addressed by its text path. */
export interface SectionText {
  /** `<nodePath>#<field>` — see the module header for the scheme. */
  path: string;
  text: string;
}

/** One section of a page, as Studio presents it (see module header). */
export interface SectionInfo {
  /** Position in the flattened section list (0-based). */
  index: number;
  /** Display kind: the container/leaf tag, or the node kind. */
  kind: string;
  /** First heading text, else first text, else the kind. */
  label: string;
  /** True when the section lives inside the page's MAIN landmark. */
  inMain: boolean;
  texts: SectionText[];
}

/** Style props of one section, split by breakpoint target. */
export interface SectionStyleProps {
  /** Instance props on the section node (desktop / base). */
  base: Record<string, string>;
  /** MOBILE variant props merged from the section's applied classes. */
  mobile: Record<string, string>;
  /** TABLET variant props merged from the section's applied classes. */
  tablet: Record<string, string>;
  /** HOVER variant props merged from the section's applied classes. */
  hover: Record<string, string>;
  /** ACTIVE variant props merged from the section's applied classes. */
  active: Record<string, string>;
  /** FOCUS variant props merged from the section's applied classes. */
  focus: Record<string, string>;
}

/** A DATA table declared on a page (spec 3.3 / 3.7). */
export interface DataTableInfo {
  name: string;
  /** Storage backend as declared ("github", "supabase", …). */
  backend: string;
  repo: string | null;
  supabaseUrl: string | null;
  fields: {
    name: string;
    type: string;
    private: boolean;
    required: boolean;
    encrypted: boolean;
  }[];
}

/** A Studio project: a named set of Kelik pages. */
export interface StudioProject {
  name: string;
  pages: { name: string; source: string }[];
}

/** One insertable section snippet (a Kelik body fragment). */
export interface StudioSnippet {
  id: string;
  name: string;
  description: string;
  source: string;
}

/* ------------------------------------------------------------------ */
/* Parsing helpers                                                     */
/* ------------------------------------------------------------------ */

const FALLBACK_SPAN: SourceSpan = { line: 1, column: 1, endLine: 1, endColumn: 1 };

function parseOrThrow(source: string): ProgramNode {
  const { ast, diagnostics } = parse(source);
  if (ast === null || ast.page === null) {
    const first = diagnostics[0];
    throw new Error(
      first
        ? `Cannot parse page source: ${first.code} ${first.message}`
        : "Cannot parse page source: no PAGE block found",
    );
  }
  return ast;
}

function bodyChildren(ast: ProgramNode): BodyNode[] {
  const page = ast.page as PageNode;
  if (page.body === null) {
    throw new Error("Page has no BODY block: add a BODY … END BODY section first");
  }
  return page.body.children;
}

/** One section resolved to its real parent list (BODY or MAIN). */
interface SectionEntry {
  node: BodyNode;
  parent: BodyNode[];
  indexInParent: number;
  inMain: boolean;
}

function isMain(node: BodyNode): boolean {
  return node.kind === "Container" && node.tag === "MAIN";
}

/** Landmarks that must never be nested inside MAIN. */
const LANDMARK_TAGS: ReadonlySet<string> = new Set(["HEADER", "FOOTER", "NAV", "MAIN"]);

function isLandmark(node: BodyNode): boolean {
  return node.kind === "Container" && LANDMARK_TAGS.has(node.tag);
}

/**
 * Flatten the page into sections: BODY children in order, with a
 * non-empty MAIN replaced by its children (see module header).
 */
function sectionEntries(ast: ProgramNode): SectionEntry[] {
  const body = bodyChildren(ast);
  const entries: SectionEntry[] = [];
  body.forEach((child, i) => {
    if (isMain(child) && child.kind === "Container" && child.children.length > 0) {
      child.children.forEach((node, j) => {
        entries.push({ node, parent: child.children, indexInParent: j, inMain: true });
      });
    } else {
      entries.push({ node: child, parent: body, indexInParent: i, inMain: false });
    }
  });
  return entries;
}

function entryAt(entries: SectionEntry[], index: number): SectionEntry {
  const entry = entries[index];
  if (entry === undefined) {
    throw new RangeError(
      `Section index ${index} is out of range: the page has ${entries.length} section(s)`,
    );
  }
  return entry;
}

/** The MAIN node owning an in-MAIN entry, as a BODY child position. */
function mainPosition(ast: ProgramNode, entry: SectionEntry): number {
  return bodyChildren(ast).findIndex(
    (child) => child.kind === "Container" && child.children === entry.parent,
  );
}

/**
 * Insert nodes immediately before a section, in its real parent.
 * Landmarks aimed inside MAIN land in BODY just before MAIN instead.
 */
function insertBeforeEntry(ast: ProgramNode, entry: SectionEntry, nodes: BodyNode[]): void {
  if (entry.inMain && nodes.some(isLandmark)) {
    bodyChildren(ast).splice(mainPosition(ast, entry), 0, ...nodes);
    return;
  }
  entry.parent.splice(entry.indexInParent, 0, ...nodes);
}

/** Insert nodes immediately after a section (landmark rule as above). */
function insertAfterEntry(ast: ProgramNode, entry: SectionEntry, nodes: BodyNode[]): void {
  if (entry.inMain && nodes.some(isLandmark)) {
    bodyChildren(ast).splice(mainPosition(ast, entry) + 1, 0, ...nodes);
    return;
  }
  entry.parent.splice(entry.indexInParent + 1, 0, ...nodes);
}

function cloneNode<T>(node: T): T {
  return JSON.parse(JSON.stringify(node)) as T;
}

/* ------------------------------------------------------------------ */
/* Tree walking                                                        */
/* ------------------------------------------------------------------ */

type WalkNode = BodyNode | TabNode | AccordionItemNode;

function childList(node: WalkNode): WalkNode[] {
  switch (node.kind) {
    case "Container":
    case "Form":
    case "Plugin":
    case "Modal":
    case "Tab":
    case "AccordionItem":
      return node.children;
    case "Tabs":
      return node.tabs;
    case "Accordion":
      return node.items;
    default:
      return [];
  }
}

function kindOf(node: BodyNode): string {
  switch (node.kind) {
    case "Leaf":
    case "Container":
      return node.tag;
    case "Form":
      return "FORM";
    case "Tabs":
      return "TABS";
    case "Accordion":
      return "ACCORDION";
    case "Modal":
      return "MODAL";
    case "Countdown":
      return "COUNTDOWN";
    case "OpenHours":
      return "OPENHOURS";
    case "DataTable":
      return "DATATABLE";
    case "DataForm":
      return "DATAFORM";
    case "Call":
      return "CALL";
    case "PayButton":
      return "PAYBUTTON";
    case "Plugin":
      return node.name;
    case "Include":
      return "INCLUDE";
    case "Slot":
      return "SLOT";
    case "Pages":
      return "PAGES";
    default:
      return node.kind.toUpperCase();
  }
}

/* ------------------------------------------------------------------ */
/* Layer metadata preservation across print-based edits                */
/* ------------------------------------------------------------------ */

/**
 * Navigator layer names/locks live in `// kelik:layer …` comment
 * lines (see studio/builder-remaining.ts) and the printer strips
 * comments, so a print-based edit would silently drop them.
 *
 * Two mechanisms, both exact:
 * - `preserveLayerMeta(before, after)` re-applies each comment to
 *   the block at the same BODY address + kind in the printed
 *   source. That covers non-structural edits (text, props, CSS,
 *   classes, ids), where addresses do not move.
 * - Structural edits (move/delete/duplicate/insert/paste) track
 *   comments by node identity instead: the comment map is keyed
 *   by the AST node object before the edit, and after the edit
 *   each surviving/moved node is looked up at its new address.
 *   A name therefore follows its own block even when positions
 *   shift or two blocks are identical, a deleted block's comment
 *   goes with it, and inserted blocks keep any layer comments
 *   they arrived with (copy/paste).
 */
const LAYER_COMMENT_RE = /^[ \t]*\/\/[ \t]*kelik:layer\b.*$/;

interface LayerComment {
  comment: string;
  kind: string;
}

/** Layer comments in `source`, keyed by the AST node they name. */
function layerCommentsByNode(
  roots: WalkNode[],
  source: string,
): Map<WalkNode, LayerComment> {
  const out = new Map<WalkNode, LayerComment>();
  const lines = source.split("\n");
  const walk = (node: WalkNode): void => {
    const before = lines[node.span.line - 2];
    if (before !== undefined && LAYER_COMMENT_RE.test(before)) {
      out.set(node, { comment: before.trim(), kind: kindOf(node as BodyNode) });
    }
    childList(node).forEach(walk);
  };
  roots.forEach(walk);
  return out;
}

/** Capture a page's layer comments by node identity, pre-edit. */
function captureLayerMeta(ast: ProgramNode, source: string): Map<WalkNode, LayerComment> {
  if (ast.page?.body === null || ast.page?.body === undefined) return new Map();
  return layerCommentsByNode(bodyChildren(ast), source);
}

/**
 * Address (BODY child index path, e.g. "2.1.0") of every node
 * carrying a layer comment, computed on the current AST shape.
 */
function layerCommentsByBodyAddress(
  ast: ProgramNode,
  byNode: Map<WalkNode, LayerComment>,
): Map<string, LayerComment> {
  const out = new Map<string, LayerComment>();
  if (byNode.size === 0 || ast.page?.body === null || ast.page?.body === undefined) return out;
  const walk = (node: WalkNode, address: string): void => {
    const found = byNode.get(node);
    if (found !== undefined) out.set(address, found);
    childList(node).forEach((child, i) => walk(child, `${address}.${i}`));
  };
  bodyChildren(ast).forEach((child, i) => walk(child, String(i)));
  return out;
}

/** Insert layer comments into printed source at BODY addresses. */
function applyLayerComments(
  printed: string,
  wanted: Map<string, LayerComment>,
): string {
  if (wanted.size === 0) return printed;
  let ast: ProgramNode;
  try { ast = parseOrThrow(printed); } catch { return printed; }
  if (ast.page?.body === null || ast.page?.body === undefined) return printed;
  const lines = printed.split("\n");
  const inserts: { line: number; text: string }[] = [];
  const walk = (node: WalkNode, address: string): void => {
    const found = wanted.get(address);
    if (found !== undefined && found.kind === kindOf(node as BodyNode)) {
      const at = node.span.line - 1;
      const indent = /^[ \t]*/.exec(lines[at] ?? "")?.[0] ?? "";
      if (!LAYER_COMMENT_RE.test(lines[at - 1] ?? "")) {
        inserts.push({ line: at, text: `${indent}${found.comment}` });
      }
    }
    childList(node).forEach((child, i) => walk(child, `${address}.${i}`));
  };
  bodyChildren(ast).forEach((child, i) => walk(child, String(i)));
  for (const insert of inserts.sort((a, b) => b.line - a.line)) {
    lines.splice(insert.line, 0, insert.text);
  }
  return lines.join("\n");
}

/**
 * Print an edited AST and re-apply the layer comments captured
 * by node identity before the edit, at each node's new address.
 */
function printWithLayerMeta(
  ast: ProgramNode,
  byNode: Map<WalkNode, LayerComment>,
): string {
  return applyLayerComments(print(ast), layerCommentsByBodyAddress(ast, byNode));
}

/**
 * Copy layer comments from a subtree onto its clone (duplicate /
 * copy / inserted fragment), node for node.
 */
function copyLayerMetaSubtree(
  from: WalkNode,
  to: WalkNode,
  byNode: Map<WalkNode, LayerComment>,
): void {
  const found = byNode.get(from);
  if (found !== undefined) byNode.set(to, found);
  const fromChildren = childList(from);
  const toChildren = childList(to);
  fromChildren.forEach((child, i) => {
    const twin = toChildren[i];
    if (twin !== undefined) copyLayerMetaSubtree(child, twin, byNode);
  });
}

/** Re-apply layer comments from `before` onto printed `after`. */
export function preserveLayerMeta(before: string, after: string): string {
  let beforeAst: ProgramNode;
  try { beforeAst = parseOrThrow(before); } catch { return after; }
  const byNode = captureLayerMeta(beforeAst, before);
  return applyLayerComments(after, layerCommentsByBodyAddress(beforeAst, byNode));
}

/** String props Studio exposes as editable texts on prop-block nodes. */
const EDITABLE_PROPS: ReadonlySet<string> = new Set([
  "ALT",
  "CAPTION",
  "NAME",
  "PLACEHOLDER",
  "URL",
  "SOURCE",
  "TITLE",
  "QUOTE",
  "AUTHOR",
  "ROLE",
  "LABEL",
  "DONE",
]);

function propString(props: Prop[], name: string): string | null {
  const prop = props.find((p) => p.name === name);
  return prop !== undefined && typeof prop.value === "string" ? prop.value : null;
}

function collectTexts(node: WalkNode, nodePath: string, out: SectionText[]): void {
  const push = (field: string, text: string | null): void => {
    if (text !== null) out.push({ path: `${nodePath}#${field}`, text });
  };
  const pushEditableProps = (props: Prop[]): void => {
    for (const prop of props) {
      if (EDITABLE_PROPS.has(prop.name) && typeof prop.value === "string") {
        push(`prop:${prop.name}`, prop.value);
      }
    }
  };

  switch (node.kind) {
    case "Leaf":
      push("text", node.text);
      break;
    case "Form":
      push("text", node.title);
      break;
    case "Tab":
      push("text", node.label);
      break;
    case "AccordionItem":
      push("text", node.title);
      break;
    case "Call":
    case "PayButton":
      push("text", node.label);
      break;
    case "Plugin":
      push("text", node.text);
      pushEditableProps(node.props);
      break;
    case "Image":
    case "Link":
    case "Button":
    case "Input":
    case "Video":
    case "Slide":
    case "Audio": {
      // Block-form text lives on the TEXT prop; inline text on `text`.
      push("text", node.text ?? propString(node.props, "TEXT"));
      pushEditableProps(node.props);
      break;
    }
    case "Modal":
    case "Countdown":
    case "OpenHours":
    case "DataTable":
    case "DataForm":
      pushEditableProps(node.props);
      break;
    default:
      break;
  }

  childList(node).forEach((child, i) => {
    collectTexts(child, nodePath === "self" ? String(i) : `${nodePath}.${i}`, out);
  });
}

function firstHeading(node: WalkNode): string | null {
  if (node.kind === "Leaf" && (node.tag === "H1" || node.tag === "H2" || node.tag === "H3")) {
    return node.text;
  }
  for (const child of childList(node)) {
    const found = firstHeading(child);
    if (found !== null) return found;
  }
  return null;
}

function resolveNodePath(section: BodyNode, nodePath: string): WalkNode {
  if (nodePath === "self" || nodePath === "") return section;
  let current: WalkNode = section;
  for (const part of nodePath.split(".")) {
    const index = Number(part);
    const next: WalkNode | undefined = childList(current)[index];
    if (next === undefined || !Number.isInteger(index) || index < 0) {
      throw new Error(`Text path "${nodePath}" does not resolve inside this section`);
    }
    current = next;
  }
  return current;
}

function upsertProp(props: Prop[], name: string, value: string, span: SourceSpan): void {
  const existing = props.find((p) => p.name === name);
  if (value === "") {
    const at = props.findIndex((p) => p.name === name);
    if (at !== -1) props.splice(at, 1);
    return;
  }
  if (existing !== undefined) {
    existing.value = value;
    delete existing.token;
    return;
  }
  props.push({ name, value, span });
}

/* ------------------------------------------------------------------ */
/* Section listing and structural edits                                */
/* ------------------------------------------------------------------ */

/**
 * List a page source's sections: BODY children in order, with a
 * non-empty MAIN flattened into its child sections.
 */
export function listSections(source: string): SectionInfo[] {
  const { ast } = parse(source);
  if (ast === null || ast.page === null || ast.page.body === null) return [];
  return sectionEntries(ast).map((entry, index) => {
    const texts: SectionText[] = [];
    collectTexts(entry.node, "self", texts);
    const label = firstHeading(entry.node) ?? texts[0]?.text ?? kindOf(entry.node);
    return { index, kind: kindOf(entry.node), label: label.trim(), inMain: entry.inMain, texts };
  });
}

/**
 * Move the section at `from` so it ends up at index `to` in the
 * resulting flattened order. Moving across the MAIN boundary
 * reparents the section (a content section dragged above the HEADER
 * leaves MAIN; one dragged into the MAIN range joins it), except
 * landmarks, which stay at BODY level. Returns the printed source.
 */
export function moveSection(source: string, from: number, to: number): string {
  const ast = parseOrThrow(source);
  const layerMeta = captureLayerMeta(ast, source);
  const entries = sectionEntries(ast);
  const fromEntry = entryAt(entries, from);
  if (!Number.isInteger(to) || to < 0 || to >= entries.length) {
    throw new RangeError(
      `Target index ${to} is out of range: the page has ${entries.length} section(s)`,
    );
  }
  const [node] = fromEntry.parent.splice(fromEntry.indexInParent, 1) as [BodyNode];
  const rest = sectionEntries(ast);
  const target = rest[to];
  if (target === undefined) {
    const last = rest[rest.length - 1];
    if (last === undefined) bodyChildren(ast).push(node);
    else insertAfterEntry(ast, last, [node]);
  } else {
    insertBeforeEntry(ast, target, [node]);
  }
  return printWithLayerMeta(ast, layerMeta);
}

/** Delete the section at `index`. Returns the printed source. */
export function deleteSection(source: string, index: number): string {
  const ast = parseOrThrow(source);
  const layerMeta = captureLayerMeta(ast, source);
  const entry = entryAt(sectionEntries(ast), index);
  entry.parent.splice(entry.indexInParent, 1);
  return printWithLayerMeta(ast, layerMeta);
}

/** Duplicate the section at `index`, inserting the copy after it. */
export function duplicateSection(source: string, index: number): string {
  const ast = parseOrThrow(source);
  const layerMeta = captureLayerMeta(ast, source);
  const entry = entryAt(sectionEntries(ast), index);
  const copy = cloneNode(entry.node);
  copyLayerMetaSubtree(entry.node, copy, layerMeta);
  entry.parent.splice(entry.indexInParent + 1, 0, copy);
  return printWithLayerMeta(ast, layerMeta);
}


/**
 * Duplicate-ID guard for palette inserts / paste / duplicate:
 * mint unique ids and field names in an incoming fragment when
 * the page already uses them, so inserting a second Popup or
 * Log in form (or pasting/duplicating one) compiles instead of
 * failing KL3047 (duplicate MODAL/ID) or KL3013 (duplicate INPUT
 * NAME). References inside the fragment (ONCLICK OPEN/CLOSE/…,
 * URL "#id", SHOWIF field) follow the rename. First insert is
 * untouched: names only change on an actual collision.
 */
export function uniquifyFragmentIds(fragment: string, existingSource: string): string {
  const slug = (name: string): string =>
    name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const unquote = (raw: string): string =>
    raw.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  const quote = (value: string): string =>
    `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

  const takenIds = new Set<string>();
  for (const match of existingSource.matchAll(/^[ \t]*(?:MODAL|ID)\s+"((?:[^"\\]|\\.)*)"/gm)) {
    takenIds.add(unquote(match[1] as string));
  }
  const takenInputSlugs = new Set<string>();
  for (const match of existingSource.matchAll(/^[ \t]*NAME\s+"((?:[^"\\]|\\.)*)"/gm)) {
    takenInputSlugs.add(slug(unquote(match[1] as string)));
  }
  const takenForms = new Set<string>();
  for (const match of existingSource.matchAll(/^[ \t]*FORM\s+"((?:[^"\\]|\\.)*)"/gm)) {
    takenForms.add(unquote(match[1] as string).toLowerCase());
  }

  const idRenames = new Map<string, string>();
  const fieldRenames = new Map<string, string>();
  const mintId = (id: string): string => {
    if (!takenIds.has(id) && !idRenames.has(id)) {
      takenIds.add(id);
      return id;
    }
    let n = 2;
    while (takenIds.has(`${id}-${n}`)) n += 1;
    const next = `${id}-${n}`;
    takenIds.add(next);
    idRenames.set(id, next);
    return next;
  };

  const lines = fragment.split("\n");
  // Track INPUT blocks by indent so only field NAMEs are renamed
  // (a product NAME is content, not a field id).
  let inputIndent: string | null = null;
  const renamed = lines.map((line) => {
    const head = /^([ \t]*)([A-Z][A-Z0-9]*)\b/.exec(line);
    if (inputIndent !== null && head && head[1] === inputIndent && /^END\b/.test(line.trim())) {
      inputIndent = null;
      return line;
    }
    if (head && head[2] === "INPUT") inputIndent = head[1] as string;

    const modal = /^([ \t]*MODAL\s+)"((?:[^"\\]|\\.)*)"/.exec(line);
    if (modal) {
      const id = unquote(modal[2] as string);
      const next = mintId(id);
      return next === id ? line : line.replace(modal[0], `${modal[1]}${quote(next)}`);
    }
    const idProp = /^([ \t]*ID\s+)"((?:[^"\\]|\\.)*)"/.exec(line);
    if (idProp) {
      const id = unquote(idProp[2] as string);
      const next = mintId(id);
      return next === id ? line : line.replace(idProp[0], `${idProp[1]}${quote(next)}`);
    }
    const form = /^([ \t]*FORM\s+)"((?:[^"\\]|\\.)*)"/.exec(line);
    if (form) {
      const name = unquote(form[2] as string);
      if (!takenForms.has(name.toLowerCase())) {
        takenForms.add(name.toLowerCase());
        return line;
      }
      let n = 2;
      while (takenForms.has(`${name} ${n}`.toLowerCase())) n += 1;
      const next = `${name} ${n}`;
      takenForms.add(next.toLowerCase());
      return line.replace(form[0], `${form[1]}${quote(next)}`);
    }
    if (inputIndent !== null) {
      const nameProp = /^([ \t]*NAME\s+)"((?:[^"\\]|\\.)*)"/.exec(line);
      if (nameProp) {
        const name = unquote(nameProp[2] as string);
        if (!takenInputSlugs.has(slug(name))) {
          takenInputSlugs.add(slug(name));
          return line;
        }
        let n = 2;
        while (takenInputSlugs.has(slug(`${name} ${n}`))) n += 1;
        const next = `${name} ${n}`;
        takenInputSlugs.add(slug(next));
        fieldRenames.set(name, next);
        return line.replace(nameProp[0], `${nameProp[1]}${quote(next)}`);
      }
    }
    return line;
  });

  if (idRenames.size === 0 && fieldRenames.size === 0) return renamed.join("\n");
  return renamed
    .map((line) => {
      let next = line;
      for (const [from, to] of idRenames) {
        next = next
          .replace(new RegExp(`(ONCLICK\\s+"(?:OPEN|CLOSE|TOGGLE|SHOW|HIDE)\\s+)${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(")`, "g"), `$1${to}$2`)
          .replace(new RegExp(`(URL\\s+"#)${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(")`, "g"), `$1${to}$2`);
      }
      for (const [from, to] of fieldRenames) {
        if (!/\s/.test(from)) {
          next = next.replace(
            new RegExp(`(SHOWIF\\s+")${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s+(?:EQUALS|NOTEQUALS|EMPTY|NOTEMPTY)\\b)`, "g"),
            `$1${to}$2`,
          );
        }
      }
      return next;
    })
    .join("\n");
}

/**
 * Insert a Kelik body fragment (one or more body commands) at section
 * position `atIndex` (clamped to the section range; `sections.length`
 * appends). Throws when the fragment does not parse.
 */
export function insertSnippet(source: string, atIndex: number, snippetBodySource: string): string {
  // Palette/paste/duplicate guard: never insert duplicate modal
  // ids or form field names into a page that already has them.
  snippetBodySource = uniquifyFragmentIds(snippetBodySource, source);
  const ast = parseOrThrow(source);
  const layerMeta = captureLayerMeta(ast, source);
  const { children: fragment, diagnostics } = parseBodyFragment(snippetBodySource);
  const error = diagnostics.find((d) => d.severity === "error");
  if (error !== undefined) {
    throw new Error(`Snippet does not parse: ${error.code} ${error.message}`);
  }
  if (fragment.length === 0) {
    throw new Error("Snippet is empty: it contains no body commands");
  }
  // Layer comments the fragment arrived with (copy/paste) ride
  // along on the cloned nodes; existing blocks keep theirs by
  // identity even though the insert shifts their positions.
  const fragmentMeta = layerCommentsByNode(fragment, snippetBodySource);
  const nodes = fragment.map((node) => {
    const copy = cloneNode(node);
    copyLayerMetaSubtree(node, copy, fragmentMeta);
    for (const [key, value] of fragmentMeta) {
      if (!layerMeta.has(key)) layerMeta.set(key, value);
    }
    return copy;
  });
  const entries = sectionEntries(ast);
  const at = Math.max(0, Math.min(atIndex, entries.length));
  const target = entries[at];
  if (target === undefined) {
    const last = entries[entries.length - 1];
    if (last === undefined) bodyChildren(ast).push(...nodes);
    else insertAfterEntry(ast, last, nodes);
  } else if (!target.inMain && at > 0 && entries[at - 1]?.inMain && !nodes.some(isLandmark)) {
    // Dropped between the last MAIN section and what follows it
    // (usually the FOOTER): the new section joins MAIN.
    insertAfterEntry(ast, entries[at - 1] as SectionEntry, nodes);
  } else {
    insertBeforeEntry(ast, target, nodes);
  }
  return printWithLayerMeta(ast, layerMeta);
}

/* ------------------------------------------------------------------ */
/* Text and style edits                                                */
/* ------------------------------------------------------------------ */

/**
 * Replace one editable text inside a section. `textPath` must come
 * from `listSections` for the same source. Returns printed source.
 */
export function setSectionText(
  source: string,
  sectionIndex: number,
  textPath: string,
  newText: string,
): string {
  const ast = parseOrThrow(source);
  const section = entryAt(sectionEntries(ast), sectionIndex).node;
  const hashAt = textPath.lastIndexOf("#");
  if (hashAt === -1) {
    throw new Error(`Text path "${textPath}" is malformed: expected "<nodePath>#<field>"`);
  }
  const node = resolveNodePath(section, textPath.slice(0, hashAt));
  const field = textPath.slice(hashAt + 1);

  if (field.startsWith("prop:")) {
    const name = field.slice("prop:".length);
    const withProps = node as { props?: Prop[] };
    if (!Array.isArray(withProps.props)) {
      throw new Error(`Text path "${textPath}": this node has no ${name} prop to edit`);
    }
    upsertProp(withProps.props, name, newText, node.span ?? FALLBACK_SPAN);
    return preserveLayerMeta(source, print(ast));
  }
  if (field !== "text") {
    throw new Error(`Text path "${textPath}": unknown field "${field}"`);
  }

  switch (node.kind) {
    case "Leaf":
      node.text = newText;
      break;
    case "Form":
      node.title = newText;
      break;
    case "Tab":
      node.label = newText;
      break;
    case "AccordionItem":
      node.title = newText;
      break;
    case "Call":
    case "PayButton":
      node.label = newText;
      break;
    case "Plugin":
      node.text = newText;
      break;
    case "Image":
    case "Link":
    case "Button":
    case "Input":
    case "Video":
    case "Slide":
    case "Audio": {
      // Write back where the text lives: an existing TEXT prop wins,
      // otherwise the inline text slot (the printer folds it back to
      // a TEXT prop when the block also carries props).
      const textProp = node.props.find((p) => p.name === "TEXT");
      if (textProp !== undefined) {
        textProp.value = newText;
        delete textProp.token;
      } else {
        node.text = newText;
      }
      break;
    }
    default:
      throw new Error(`Text path "${textPath}": this node has no editable text`);
  }
  return preserveLayerMeta(source, print(ast));
}

function propsRecord(props: Prop[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const prop of props) {
    out[prop.name] =
      typeof prop.value === "boolean" ? (prop.value ? "TRUE" : "FALSE") : prop.value;
  }
  return out;
}

/** Props array of a styleable element, or null (tab/accordion item). */
function elementProps(node: WalkNode): Prop[] | null {
  const withProps = node as { props?: Prop[] };
  if (Array.isArray(withProps.props)) return withProps.props;
  if (node.kind === "Leaf" || node.kind === "Form") {
    withProps.props = [];
    return withProps.props;
  }
  return null;
}

/** True when Builder can style this element (it carries props). */
export function isStyleableKind(kind: string): boolean {
  return kind !== "Tab" && kind !== "AccordionItem";
}

function appliedClassNames(node: WalkNode): string[] {
  const props = (node as { props?: Prop[] }).props;
  if (!Array.isArray(props)) return [];
  const raw = propString(props, "CLASS");
  return raw === null ? [] : raw.split(/\s+/).filter((name) => name !== "");
}

/** Read a section's style props, split into base / mobile / tablet. */
export function getSectionStyleProps(source: string, sectionIndex: number): SectionStyleProps {
  return getElementStyleProps(source, sectionIndex, "self");
}

/**
 * Read one element's style props (the section itself at path "self",
 * or a nested heading/button/image/container at a node path like
 * "0.2"), split into base / tablet / mobile / hover / active / focus.
 */
export function getElementStyleProps(
  source: string,
  sectionIndex: number,
  nodePath: string,
): SectionStyleProps {
  const ast = parseOrThrow(source);
  const section = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  const mobile: Record<string, string> = {};
  const tablet: Record<string, string> = {};
  const hover: Record<string, string> = {};
  const active: Record<string, string> = {};
  const focus: Record<string, string> = {};
  const classBase: Record<string, string> = {};
  const defs = ast.page?.styles?.classes ?? [];
  for (const name of appliedClassNames(section)) {
    const def = defs.find((d) => d.name === name);
    if (def === undefined) continue;
    // Per-element custom CSS lives in the generated studio-* class base.
    if (name.startsWith("studio-")) Object.assign(classBase, propsRecord(def.props ?? []));
    Object.assign(mobile, propsRecord(def.variants.mobile?.props ?? []));
    Object.assign(tablet, propsRecord(def.variants.tablet?.props ?? []));
    Object.assign(hover, propsRecord(def.variants.hover?.props ?? []));
    Object.assign(active, propsRecord(def.variants.active?.props ?? []));
    Object.assign(focus, propsRecord(def.variants.focus?.props ?? []));
  }
  const instance = propsRecord((section as { props?: Prop[] }).props ?? []);
  // Instance props win over the generated class in the cascade.
  const base = { ...classBase, ...instance };
  return { base, mobile, tablet, hover, active, focus };
}

function ensureStyles(page: PageNode, span: SourceSpan): StylesNode {
  if (page.styles === null) {
    page.styles = { kind: "Styles", classes: [], span };
  }
  return page.styles;
}

/**
 * Find the section's generated breakpoint class, creating it (seeded
 * from the section index, de-collided) and applying it when absent.
 */
function ensureStudioClass(
  page: PageNode,
  section: WalkNode,
  sectionIndex: number,
  nodePath = "self",
): ClassDefNode {
  const props = elementProps(section);
  if (props === null) {
    throw new Error(
      `This ${kindOf(section as BodyNode)} cannot carry style props — select the block or an element inside it instead.`,
    );
  }
  const styles = ensureStyles(page, section.span ?? FALLBACK_SPAN);
  const applied = appliedClassNames(section);
  const existingName = applied.find((name) => name.startsWith("studio-"));
  if (existingName !== undefined) {
    const existing = styles.classes.find((d) => d.name === existingName);
    if (existing !== undefined) return existing;
  }
  const seed = nodePath === "self" ? `studio-${sectionIndex}` : `studio-${sectionIndex}-${nodePath.replace(/\./g, "-")}`;
  let name = seed;
  for (let n = 2; styles.classes.some((d) => d.name === name); n += 1) {
    name = `${seed}-${n}`;
  }
  const def: ClassDefNode = {
    kind: "Class",
    name,
    props: [],
    variants: {},
    span: section.span ?? FALLBACK_SPAN,
    nameSpan: section.span ?? FALLBACK_SPAN,
  };
  styles.classes.push(def);
  const classProp = props.find((p) => p.name === "CLASS");
  if (classProp !== undefined && typeof classProp.value === "string") {
    classProp.value = [...applied, name].join(" ");
    delete classProp.token;
  } else {
    props.push({ name: "CLASS", value: name, span: section.span ?? FALLBACK_SPAN });
  }
  return def;
}

/**
 * Set a style prop on a container section. Without `breakpoint` the
 * prop is written as an instance prop; with `"mobile"` / `"tablet"`
 * it is written into the section's generated STYLES class variant
 * (see the module header). An empty value removes the prop.
 */
export function setSectionProp(
  source: string,
  sectionIndex: number,
  propName: string,
  value: string,
  breakpoint?: "mobile" | "tablet" | "hover" | "active" | "focus",
): string {
  return setElementProp(source, sectionIndex, "self", propName, value, breakpoint);
}

/**
 * Set a style prop on one element (section or nested element at
 * `nodePath`). Desktop writes an instance prop on that element;
 * tablet/mobile/hover/active/focus write its generated studio-* class variant.
 */
export function setElementProp(
  source: string,
  sectionIndex: number,
  nodePath: string,
  propName: string,
  value: string,
  breakpoint?: "mobile" | "tablet" | "hover" | "active" | "focus",
): string {
  const name = propName.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]*$/.test(name)) {
    throw new Error(`"${propName}" is not a valid Kelik style prop name`);
  }
  const ast = parseOrThrow(source);
  const page = ast.page as PageNode;
  const section = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  const props = elementProps(section);
  if (props === null) {
    throw new Error(
      `This ${kindOf(section as BodyNode)} cannot carry style props — select the block or an element inside it instead.`,
    );
  }
  if (breakpoint === undefined) {
    upsertProp(props, name, value, section.span ?? FALLBACK_SPAN);
    return preserveLayerMeta(source, print(ast));
  }
  const def = ensureStudioClass(page, section, sectionIndex, nodePath);
  const variant = def.variants[breakpoint] ?? {
    props: [],
    span: section.span ?? FALLBACK_SPAN,
  };
  def.variants[breakpoint] = variant;
  upsertProp(variant.props, name, value, section.span ?? FALLBACK_SPAN);
  if (variant.props.length === 0) delete def.variants[breakpoint];
  return preserveLayerMeta(source, print(ast));
}

/* ------------------------------------------------------------------ */
/* Round-trip, DATA tables, projects                                   */
/* ------------------------------------------------------------------ */

/** Parse and re-print a page source in canonical form. */
export function roundTrip(source: string): string {
  return preserveLayerMeta(source, print(parseOrThrow(source)));
}

/** List the DATA tables declared on a page, with their fields. */
export function listDataTables(source: string): DataTableInfo[] {
  const { ast } = parse(source);
  if (ast === null || ast.page === null) return [];
  return ast.page.data.map((table) => ({
    name: table.name,
    backend: table.backend,
    repo: table.repo,
    supabaseUrl: table.supabaseUrl,
    fields: table.fields.map((field) => ({
      name: field.name,
      type: field.type,
      private: field.private,
      required: field.required,
      encrypted: field.encrypted === true,
    })),
  }));
}

/** Serialize a Studio project to JSON (versioned envelope). */
export function serializeProject(project: StudioProject): string {
  return `${JSON.stringify({ version: 1, name: project.name, pages: project.pages }, null, 2)}\n`;
}

/** Parse a serialized Studio project. Throws on malformed input. */
export function deserializeProject(json: string): StudioProject {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Project file is not valid JSON");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Project file must be a JSON object with name and pages");
  }
  const record = parsed as Record<string, unknown>;
  if (typeof record.name !== "string" || record.name.trim() === "") {
    throw new Error("Project file has no project name");
  }
  if (!Array.isArray(record.pages) || record.pages.length === 0) {
    throw new Error("Project file has no pages");
  }
  const pages = record.pages.map((page, i) => {
    if (page === null || typeof page !== "object" || Array.isArray(page)) {
      throw new Error(`Project page ${i} is not an object`);
    }
    const entry = page as Record<string, unknown>;
    if (typeof entry.name !== "string" || typeof entry.source !== "string") {
      throw new Error(`Project page ${i} needs a name and a source`);
    }
    return { name: entry.name, source: entry.source };
  });
  return { name: record.name, pages };
}

/** A minimal compilable page source for a new Studio page. */
export function blankPageSource(title: string): string {
  const safe = title.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
  return [
    `PAGE "${safe}"`,
    "  HEAD",
    `    TITLE "${safe}"`,
    "  END HEAD",
    "  BODY",
    "    SECTION",
    `      H1 "${safe}"`,
    '      P "Start writing here, or add a section from the palette."',
    "    END SECTION",
    "  END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Snippet palette                                                     */
/* ------------------------------------------------------------------ */

/**
 * The Studio snippet palette. Every snippet is a Kelik body fragment
 * built from plain commands (SECTION / COLUMNS / DIV / ACCORDION /
 * FORM / FOOTER) and compiles with zero errors on any page — the
 * test suite inserts each one and compiles the result.
 */
export const SNIPPETS: StudioSnippet[] = [
  {
    id: "hero",
    name: "Hero",
    description: "Headline, supporting line and a call to action.",
    source: [
      "SECTION",
      '    BACKGROUND "#0B3D66"',
      '    COLOR "#FFFFFF"',
      '    PADDING "72px 24px"',
      '    ALIGN "center"',
      '    TEXT "Welcome"',
      '    H1 "Your headline here"',
      '    P "One clear sentence about what you offer and who it is for."',
      "    LINK",
      '        TEXT "Get started"',
      '        URL "contact.html"',
      '        BACKGROUND "#F59E0B"',
      '        COLOR "#1A1A1A"',
      '        PADDING "14px 28px"',
      "    END",
      "END",
      "",
    ].join("\n"),
  },
  {
    id: "features",
    name: "Features grid",
    description: "Three feature cards in columns.",
    source: [
      "SECTION",
      '    PADDING "56px 24px"',
      '    H2 "Why choose us"',
      '    P "A short line about what makes the difference."',
      "    COLUMNS",
      "        DIV",
      '            BACKGROUND "#F5F8FC"',
      '            BORDER "1px solid #D9E2EC"',
      '            RADIUS "16px"',
      '            PADDING "24px"',
      '            H3 "Fast response"',
      '            P "We reply quickly and keep you updated at every step."',
      "        END",
      "        DIV",
      '            BACKGROUND "#F5F8FC"',
      '            BORDER "1px solid #D9E2EC"',
      '            RADIUS "16px"',
      '            PADDING "24px"',
      '            H3 "Clear pricing"',
      '            P "The price we quote is the price you pay — no surprises."',
      "        END",
      "        DIV",
      '            BACKGROUND "#F5F8FC"',
      '            BORDER "1px solid #D9E2EC"',
      '            RADIUS "16px"',
      '            PADDING "24px"',
      '            H3 "Local and trusted"',
      '            P "Real reviews from real customers in your area."',
      "        END",
      "    END",
      "END",
      "",
    ].join("\n"),
  },
  {
    id: "pricing",
    name: "Pricing cards",
    description: "Three price cards with feature lists.",
    source: [
      "SECTION",
      '    PADDING "56px 24px"',
      '    H2 "Prices"',
      '    P "Clear pricing, agreed before we start."',
      "    COLUMNS",
      "        DIV",
      '            BACKGROUND "#FFFFFF"',
      '            BORDER "1px solid #D9E2EC"',
      '            RADIUS "16px"',
      '            PADDING "24px"',
      '            H3 "Starter"',
      '            TEXT "£50"',
      "            LIST",
      '                ITEM "First feature"',
      '                ITEM "Second feature"',
      '                ITEM "Email support"',
      "            END",
      "            LINK",
      '                TEXT "Choose Starter"',
      '                URL "contact.html"',
      "            END",
      "        END",
      "        DIV",
      '            BACKGROUND "#0B3D66"',
      '            COLOR "#FFFFFF"',
      '            RADIUS "16px"',
      '            PADDING "24px"',
      '            H3 "Standard"',
      '            TEXT "£100"',
      "            LIST",
      '                ITEM "Everything in Starter"',
      '                ITEM "Priority booking"',
      '                ITEM "Phone support"',
      "            END",
      "            LINK",
      '                TEXT "Choose Standard"',
      '                URL "contact.html"',
      '                BACKGROUND "#F59E0B"',
      '                COLOR "#1A1A1A"',
      '                PADDING "12px 22px"',
      "            END",
      "        END",
      "        DIV",
      '            BACKGROUND "#FFFFFF"',
      '            BORDER "1px solid #D9E2EC"',
      '            RADIUS "16px"',
      '            PADDING "24px"',
      '            H3 "Premium"',
      '            TEXT "£200"',
      "            LIST",
      '                ITEM "Everything in Standard"',
      '                ITEM "Same-week start"',
      '                ITEM "Dedicated contact"',
      "            END",
      "            LINK",
      '                TEXT "Choose Premium"',
      '                URL "contact.html"',
      "            END",
      "        END",
      "    END",
      "END",
      "",
    ].join("\n"),
  },
  {
    id: "testimonial",
    name: "Testimonials",
    description: "Three customer quotes.",
    source: [
      "SECTION",
      '    BACKGROUND "#F5F8FC"',
      '    PADDING "56px 24px"',
      '    H2 "What customers say"',
      "    COLUMNS",
      "        DIV",
      '            BACKGROUND "#FFFFFF"',
      '            RADIUS "16px"',
      '            PADDING "24px"',
      '            P "\\"Brilliant from start to finish — clear, calm and professional.\\""',
      '            TEXT "— Customer one"',
      "        END",
      "        DIV",
      '            BACKGROUND "#FFFFFF"',
      '            RADIUS "16px"',
      '            PADDING "24px"',
      '            P "\\"Booked on Monday and everything was sorted by Friday.\\""',
      '            TEXT "— Customer two"',
      "        END",
      "        DIV",
      '            BACKGROUND "#FFFFFF"',
      '            RADIUS "16px"',
      '            PADDING "24px"',
      '            P "\\"Honest pricing and no pressure. I would recommend them to anyone.\\""',
      '            TEXT "— Customer three"',
      "        END",
      "    END",
      "END",
      "",
    ].join("\n"),
  },
  {
    id: "faq",
    name: "FAQ accordion",
    description: "Collapsible questions and answers.",
    source: [
      "SECTION",
      '    PADDING "56px 24px"',
      '    H2 "Common questions"',
      "    ACCORDION",
      '        ITEM "How do I book?"',
      '            P "Send the enquiry form or call us, and we will agree a time that suits you."',
      "        END",
      '        ITEM "How much does it cost?"',
      '            P "Prices are listed on this page and agreed before we start — no hidden extras."',
      "        END",
      '        ITEM "Which areas do you cover?"',
      '            P "We cover the local area and nearby towns. Ask us about your postcode."',
      "        END",
      "    END",
      "END",
      "",
    ].join("\n"),
  },
  {
    id: "contact",
    name: "Contact form",
    description: "Enquiry form (point ACTION at your own endpoint).",
    source: [
      "SECTION",
      '    PADDING "56px 24px"',
      '    H2 "Get in touch"',
      '    P "Tell us what you need and we will reply within one working day."',
      '    FORM "Send an enquiry"',
      "        // TODO: replace this endpoint with your own form endpoint,",
      '        // or use ACTION "web3forms" with your KEY.',
      '        ACTION "https://example.com/api/enquiries"',
      '        SUBJECT "Website enquiry"',
      "        INPUT",
      '            TYPE "TEXT"',
      '            NAME "Your name"',
      "            REQUIRED TRUE",
      "        END",
      "        INPUT",
      '            TYPE "EMAIL"',
      '            NAME "Email address"',
      "            REQUIRED TRUE",
      "        END",
      "        INPUT",
      '            TYPE "TEXTAREA"',
      '            NAME "Message"',
      '            PLACEHOLDER "How can we help?"',
      "        END",
      "        BUTTON",
      '            TEXT "Send enquiry"',
      '            ACTION "SUBMIT_FORM"',
      "        END",
      "    END",
      "END",
      "",
    ].join("\n"),
  },
  {
    id: "cta",
    name: "Call to action",
    description: "A coloured band with one clear action.",
    source: [
      "SECTION",
      '    BACKGROUND "#0B6E4F"',
      '    COLOR "#FFFFFF"',
      '    PADDING "48px 24px"',
      '    ALIGN "center"',
      '    H2 "Ready to get started?"',
      '    P "Send us a message and we will reply within one working day."',
      "    LINK",
      '        TEXT "Contact us"',
      '        URL "contact.html"',
      '        BACKGROUND "#FFFFFF"',
      '        COLOR "#0B6E4F"',
      '        PADDING "14px 28px"',
      "    END",
      "END",
      "",
    ].join("\n"),
  },
  {
    id: "footer",
    name: "Footer",
    description: "Business, page links and contact columns.",
    source: [
      "FOOTER",
      '    BACKGROUND "#14213D"',
      '    COLOR "#FFFFFF"',
      '    PADDING "40px 24px"',
      "    COLUMNS",
      "        DIV",
      '            H3 "Your business"',
      '            P "A short line about what you do and where."',
      "        END",
      "        DIV",
      '            H3 "Pages"',
      "            LINK",
      '                TEXT "Home"',
      '                URL "index.html"',
      '                COLOR "#DCEAFF"',
      "            END",
      "            LINK",
      '                TEXT "Prices"',
      '                URL "prices.html"',
      '                COLOR "#DCEAFF"',
      "            END",
      "            LINK",
      '                TEXT "Contact"',
      '                URL "contact.html"',
      '                COLOR "#DCEAFF"',
      "            END",
      "        END",
      "        DIV",
      '            H3 "Contact"',
      '            P "Call us to book or ask a question."',
      '            P "hello@example.com"',
      "        END",
      "    END",
      '    P "© 2026 Your business. All rights reserved."',
      "END",
      "",
    ].join("\n"),
  },
];

/* ------------------------------------------------------------------ */
/* User classes, ids and scoped custom CSS (Builder, spec 3.20.1+)     */
/* ------------------------------------------------------------------ */

const CLASS_NAME_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;
const ID_NAME_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;

export function validateClassNames(input: string): string[] {
  const names = input.split(/[\s,]+/).filter(Boolean);
  for (const name of names) {
    if (!CLASS_NAME_RE.test(name)) {
      throw new Error(`"${name}" is not a valid class name — start with a letter, then letters, numbers, - or _.`);
    }
  }
  return [...new Set(names)];
}

/** All class names defined in the page STYLES block (reuse suggestions). */
export function listSiteClasses(source: string): string[] {
  const ast = parseOrThrow(source);
  const own = (ast.page?.styles?.classes ?? []).map((d) => d.name);
  // Default row/col utility classes are always available and are
  // offered as class-field suggestions in both Studios.
  return [...UTILITY_CLASS_NAMES, ...own.filter((n) => !isUtilityClass(n))];
}

/** All element ids already used on the page. */
export function listPageIds(source: string): string[] {
  const ids: string[] = [];
  for (const m of source.matchAll(/^\s*ID\s+"([^"]+)"/gm)) ids.push(m[1]);
  return ids;
}

function ensureClassDef(page: PageNode, name: string, span: SourceSpan): ClassDefNode {
  const styles = ensureStyles(page, span);
  let def = styles.classes.find((d) => d.name === name);
  if (!def) {
    def = { kind: "Class", name, props: [], variants: {}, span, nameSpan: span };
    styles.classes.push(def);
  }
  return def;
}

/**
 * Set the user classes on a block. Names are validated; a STYLES
 * definition is created for each new class so the page never carries
 * an unknown class (KL3043). Generated studio-* breakpoint classes
 * are preserved.
 */
export function setSectionClasses(source: string, sectionIndex: number, input: string): string {
  return setElementClasses(source, sectionIndex, "self", input);
}

/** Set the user classes on one element (section or nested element). */
export function setElementClasses(
  source: string,
  sectionIndex: number,
  nodePath: string,
  input: string,
): string {
  const names = validateClassNames(input);
  const ast = parseOrThrow(source);
  const page = ast.page as PageNode;
  const section = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  const props = elementProps(section);
  if (props === null) {
    throw new Error(`This ${kindOf(section as BodyNode)} cannot carry classes — select the block or an element inside it instead.`);
  }
  const kept = appliedClassNames(section).filter((n) => n.startsWith("studio-"));
  for (const name of names) {
    if (!isUtilityClass(name)) ensureClassDef(page, name, section.span ?? FALLBACK_SPAN);
  }
  upsertProp(props, "CLASS", [...names, ...kept].join(" "), section.span ?? FALLBACK_SPAN);
  return preserveLayerMeta(source, print(ast));
}

/**
 * Set the element id on a block. Ids are unique per page: a duplicate
 * is refused with the reason, so anchor links (#id) always land on
 * exactly one element.
 */
export function setSectionId(source: string, sectionIndex: number, id: string): string {
  return setElementId(source, sectionIndex, "self", id);
}

/** Set the element id on one element (section or nested element). */
export function setElementId(
  source: string,
  sectionIndex: number,
  nodePath: string,
  id: string,
): string {
  const value = id.trim();
  if (value !== "" && !ID_NAME_RE.test(value)) {
    throw new Error(`"${value}" is not a valid id — start with a letter, then letters, numbers, - or _.`);
  }
  const ast = parseOrThrow(source);
  const section = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  const props = elementProps(section);
  if (props === null) {
    throw new Error(`This ${kindOf(section as BodyNode)} cannot carry an id — select the block or an element inside it instead.`);
  }
  const current = propString(props, "ID");
  if (value !== "" && value !== current && listPageIds(source).includes(value)) {
    throw new Error(`Id "${value}" is already used on this page — ids must be unique so anchor links land in one place. Pick another id.`);
  }
  upsertProp(props, "ID", value, section.span ?? FALLBACK_SPAN);
  return preserveLayerMeta(source, print(ast));
}

/**
 * Custom attributes (ATTR lines) on one element, as a name->value
 * record. Only allowlisted data- and aria- names ever appear.
 */
export function getElementAttrs(
  source: string,
  sectionIndex: number,
  nodePath = "self",
): Record<string, string> {
  const ast = parseOrThrow(source);
  const section = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  const props = (section as { props?: Prop[] }).props ?? [];
  const out: Record<string, string> = {};
  for (const prop of props) {
    if (prop.name === "ATTR" && typeof prop.arg === "string" && typeof prop.value === "string") {
      out[prop.arg.trim().toLowerCase()] = prop.value;
    }
  }
  return out;
}

/**
 * Replace one element's custom attributes with `attrs` (empty
 * values drop that attribute). Names/values are checked against
 * the same allowlist the compiler enforces, so the Builder can
 * never write an ATTR line semantic analysis would refuse.
 */
export function setElementAttrs(
  source: string,
  sectionIndex: number,
  nodePath: string,
  attrs: Record<string, string>,
): string {
  const entries = Object.entries(attrs)
    .map(([name, value]) => [name.trim().toLowerCase(), value] as const)
    .filter(([, value]) => value !== "");
  for (const [name, value] of entries) {
    if (name === "aria-label") {
      throw new Error('Use the ARIA label for aria-label — custom attributes are for data- hooks and other aria- attributes.');
    }
    if (!isValidCustomAttrName(name)) {
      throw new Error(`"${name}" is not an allowed custom attribute — use a data- hook (not data-kelik-*) or a known aria- attribute.`);
    }
    if (!isValidCustomAttrValue(name, value)) {
      throw new Error(`"${value}" is not a valid value for ${name} — plain text up to 200 characters (true/false for boolean aria attributes).`);
    }
  }
  const ast = parseOrThrow(source);
  const section = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  const props = elementProps(section);
  if (props === null) {
    throw new Error(
      `This ${kindOf(section as BodyNode)} cannot carry custom attributes — select the block or an element inside it instead.`,
    );
  }
  const kept = props.filter((prop) => prop.name !== "ATTR");
  props.length = 0;
  props.push(...kept);
  for (const [name, value] of entries) {
    props.push({ name: "ATTR", arg: name, value, span: section.span ?? FALLBACK_SPAN });
  }
  return preserveLayerMeta(source, print(ast));
}

const CSS_PROP_MAP: Record<string, string> = {
  color: "COLOR", background: "BACKGROUND", "background-color": "BACKGROUND",
  padding: "PADDING", margin: "MARGIN", "margin-top": "MARGINTOP",
  "margin-bottom": "MARGINBOTTOM", "margin-left": "MARGINLEFT", "margin-right": "MARGINRIGHT",
  "font-family": "FONT", "font-size": "SIZE", "font-weight": "WEIGHT", "font-style": "FONTSTYLE",
  "text-align": "ALIGN", "text-transform": "TRANSFORM", "border-radius": "RADIUS", border: "BORDER",
  "border-top": "BORDERTOP", "border-bottom": "BORDERBOTTOM",
  "border-left": "BORDERLEFT", "border-right": "BORDERRIGHT",
  width: "WIDTH", height: "HEIGHT", "max-width": "MAXWIDTH", "min-height": "MINHEIGHT",
  "min-width": "MINWIDTH", "line-height": "LINEHEIGHT",
  "letter-spacing": "LETTERSPACING", opacity: "OPACITY", display: "DISPLAY",
  gap: "GAP", "box-shadow": "SHADOW", overflow: "OVERFLOW", "z-index": "ZINDEX",
  "padding-top": "PADDINGTOP", "padding-right": "PADDINGRIGHT",
  "padding-bottom": "PADDINGBOTTOM", "padding-left": "PADDINGLEFT",
  "flex-direction": "DIRECTION", "justify-content": "JUSTIFY",
  "align-items": "ALIGNITEMS", "flex-wrap": "WRAP",
  "align-self": "ALIGNSELF", order: "ORDER",
  "flex-grow": "FLEXGROW", "flex-shrink": "FLEXSHRINK", "flex-basis": "FLEXBASIS",
  "mask-image": "MASK", "-webkit-mask-image": "MASK", "clip-path": "CLIPPATH",
  "background-size": "BGSIZE", "background-position": "BGPOSITION",
  transition: "TRANSITION", cursor: "CURSOR", position: "PLACEMENT",
  top: "OFFSETOP", left: "OFFSETLEFT", right: "OFFSETRIGHT", bottom: "OFFSETBOTTOM",
};

/**
 * Scoped custom CSS: simple `.class { prop: value; }` rules are stored
 * as STYLES class definitions in the page source, so verify still
 * checks contrast and speed. !important, @import, external url() and
 * global selectors are refused — custom CSS can never break the rest
 * of the site silently.
 */
export function applyCustomCss(source: string, css: string): string {
  if (/!important/i.test(css)) throw new Error("!important is refused — it overrides Kelik guarantees. Remove it and the rule applies normally.");
  if (/@import|url\s*\(\s*['"]?https?:/i.test(css)) throw new Error("External imports are refused — they slow the page and Kelik cannot verify them. Paste the rules directly instead.");
  const ast = parseOrThrow(source);
  const page = ast.page as PageNode;
  const rules = [...css.matchAll(/\.([A-Za-z][A-Za-z0-9_-]*)\s*\{([^}]*)\}/g)];
  const rest = css.replace(/\.([A-Za-z][A-Za-z0-9_-]*)\s*\{([^}]*)\}/g, "").trim();
  if (rest !== "") throw new Error("Only .class rules are allowed (no global or element selectors) — that keeps custom CSS scoped to your classes.");
  if (rules.length === 0) throw new Error("No .class rules found — write CSS like: .my-box { color: #123456; padding: 24px; }");
  for (const [, name, body] of rules) {
    const def = ensureClassDef(page, name, FALLBACK_SPAN);
    for (const decl of body.split(";")) {
      const [rawProp, ...restVal] = decl.split(":");
      const prop = rawProp?.trim().toLowerCase();
      const value = restVal.join(":").trim();
      if (!prop || !value) continue;
      const mapped = CSS_PROP_MAP[prop];
      if (!mapped) throw new Error(`"${prop}" is not supported in scoped custom CSS yet. Supported: ${Object.keys(CSS_PROP_MAP).join(", ")}.`);
      if (/[<>]|expression\s*\(|javascript:/i.test(value)) throw new Error(`Unsafe value for ${prop} refused.`);
      upsertProp(def.props, mapped, value, FALLBACK_SPAN);
    }
  }
  return preserveLayerMeta(source, print(ast));
}

/** Current scoped custom CSS, read back from STYLES class definitions. */
export function readCustomCss(source: string): string {
  const ast = parseOrThrow(source);
  const reverse = Object.fromEntries(Object.entries(CSS_PROP_MAP).map(([k, v]) => [v, k]));
  return (ast.page?.styles?.classes ?? [])
    .filter((d) => !d.name.startsWith("studio-") && d.props.length > 0)
    .map((d) => `.${d.name} {\n${d.props.map((p) => `  ${reverse[p.name] ?? p.name.toLowerCase()}: ${String(p.value)};`).join("\n")}\n}`)
    .join("\n");
}

/* ------------------------------------------------------------------ */
/* CSS panel (3.20.9): visual style controls per element               */
/* ------------------------------------------------------------------ */

/** One visual control in the Builder CSS panel. */
export interface CssPanelField {
  /** Kelik style prop written to source, e.g. "PADDING". */
  prop: string;
  label: string;
  /**
   * color: picker + text. spacing: four linked side fields + unit
   * (writes `sides` props). image: URL field + media picker.
   * ratios: visual column-ratio presets + text. gradient: colour
   * picker plus a visual two-stop gradient builder (type, angle,
   * stops, live preview) writing a BACKGROUND gradient. font:
   * visual font picker (FONT_PANEL_OPTIONS, previewed in-face)
   * plus a free-text stack field.
   */
  kind: "color" | "text" | "select" | "spacing" | "image" | "ratios" | "gradient" | "font";
  placeholder?: string;
  options?: readonly string[];
  /** Plain-language labels for select option values. */
  optionLabels?: Readonly<Record<string, string>>;
  /** Per-side props for a spacing field, top/right/bottom/left. */
  sides?: readonly [string, string, string, string];
}

/** A labelled group of CSS panel controls. Shared by both Studios. */
export interface CssPanelGroup {
  id: string;
  label: string;
  fields: readonly CssPanelField[];
}

/**
 * The Builder CSS panel: every visual control both Studios render for
 * the selected element. Only props the compiler actually emits are
 * listed — a control that does nothing is worse than a missing one.
 * Values are per device: desktop writes instance props, tablet /
 * mobile / hover / active / focus write the generated studio-* class variants.
 */
export const CSS_PANEL_GROUPS: readonly CssPanelGroup[] = [
  {
    id: "size",
    label: "Size & layout",
    fields: [
      { prop: "WIDTH", label: "Container width", kind: "text", placeholder: "full / 100% / 600px / fit" },
      { prop: "MAXWIDTH", label: "Max width", kind: "text", placeholder: "1100px" },
      { prop: "MINWIDTH", label: "Min width", kind: "text", placeholder: "200px" },
      { prop: "HEIGHT", label: "Height", kind: "text", placeholder: "auto / 340px" },
      { prop: "MINHEIGHT", label: "Min height", kind: "text", placeholder: "240px" },
      { prop: "DISPLAY", label: "Display", kind: "select", options: ["", "block", "flex", "grid", "inline-block", "none"],
        optionLabels: { none: "None (hidden on this device)" } },
      { prop: "OVERFLOW", label: "Overflow", kind: "select", options: ["", "visible", "hidden"] },
    ],
  },
  {
    id: "spacing",
    label: "Spacing",
    fields: [
      { prop: "PADDING", label: "Padding", kind: "spacing", placeholder: "48px 24px",
        sides: ["PADDINGTOP", "PADDINGRIGHT", "PADDINGBOTTOM", "PADDINGLEFT"] },
      { prop: "MARGIN", label: "Margin", kind: "spacing", placeholder: "0px auto",
        sides: ["MARGINTOP", "MARGINRIGHT", "MARGINBOTTOM", "MARGINLEFT"] },
    ],
  },
  {
    id: "typography",
    label: "Typography",
    fields: [
      { prop: "FONT", label: "Font family", kind: "font", placeholder: "Arial, Helvetica, sans-serif" },
      { prop: "SIZE", label: "Font size", kind: "text", placeholder: "18px" },
      { prop: "WEIGHT", label: "Font weight", kind: "select", options: ["", "400", "500", "600", "700", "800", "bold", "normal"] },
      { prop: "LINEHEIGHT", label: "Line height", kind: "text", placeholder: "1.5" },
      { prop: "LETTERSPACING", label: "Letter spacing", kind: "text", placeholder: "0px" },
      { prop: "ALIGN", label: "Text alignment", kind: "select", options: ["", "left", "center", "right"] },
      { prop: "TRANSFORM", label: "Text transform", kind: "select", options: ["", "none", "uppercase", "lowercase", "capitalize"] },
      { prop: "FONTSTYLE", label: "Font style", kind: "select", options: ["", "normal", "italic"] },
      { prop: "UNDERLINE", label: "Underline (links)", kind: "select", options: ["", "true", "false"], optionLabels: { true: "Underlined", false: "No underline" } },
      { prop: "NOWRAP", label: "Keep on one line", kind: "select", options: ["", "true", "false"] },
      { prop: "ELLIPSIS", label: "Cut off with … if too long", kind: "select", options: ["", "true", "false"] },
    ],
  },
  {
    id: "colours",
    label: "Colours & background",
    fields: [
      { prop: "BACKGROUND", label: "Background", kind: "gradient", placeholder: "#FFFFFF" },
      { prop: "COLOR", label: "Text colour", kind: "color", placeholder: "#1F2937" },
    ],
  },
  {
    id: "background",
    label: "Background image",
    fields: [
      { prop: "BACKGROUNDIMAGE", label: "Image", kind: "image", placeholder: "https://…/photo.jpg" },
      { prop: "BGALT", label: "Image description (alt)", kind: "text", placeholder: "Describe the background photo" },
      { prop: "BGSIZE", label: "Image size", kind: "select", options: ["", "cover", "contain", "auto"],
        optionLabels: { cover: "Cover (fill, crop)", contain: "Contain (fit whole)", auto: "Original size" } },
      { prop: "BGPOSITION", label: "Image position", kind: "select",
        options: ["", "50% 50%", "50% 0%", "50% 100%", "0% 50%", "100% 50%", "top", "center", "bottom"],
        optionLabels: { "50% 50%": "Centre", "50% 0%": "Top centre", "50% 100%": "Bottom centre", "0% 50%": "Left centre", "100% 50%": "Right centre" } },
      { prop: "OVERLAY", label: "Overlay wash", kind: "select", options: ["", "dark", "light"],
        optionLabels: { dark: "Dark wash (white text)", light: "Light wash (dark text)" } },
    ],
  },
  {
    id: "flex",
    label: "Flex & grid",
    fields: [
      { prop: "DIRECTION", label: "Direction", kind: "select",
        options: ["", "row", "column", "row-reverse", "column-reverse"],
        optionLabels: { row: "Row →", column: "Column ↓", "row-reverse": "Row reversed ←", "column-reverse": "Column reversed ↑" } },
      { prop: "JUSTIFY", label: "Justify (main axis)", kind: "select",
        options: ["", "start", "center", "end", "space-between", "space-around", "space-evenly"] },
      { prop: "ALIGNITEMS", label: "Align items (cross axis)", kind: "select",
        options: ["", "start", "center", "end", "stretch", "baseline"] },
      { prop: "WRAP", label: "Wrap", kind: "select", options: ["", "true", "false", "wrap-reverse"],
        optionLabels: { true: "Wrap to next line", false: "One line (no wrap)", "wrap-reverse": "Wrap reversed" } },
      { prop: "GAP", label: "Gap", kind: "text", placeholder: "16px" },
      { prop: "RATIOS", label: "Column ratios (COLUMNS / grid)", kind: "ratios", placeholder: "1fr,1fr" },
      { prop: "VALIGN", label: "Columns vertical align", kind: "select", options: ["", "top", "center", "bottom"] },
      { prop: "ALIGNSELF", label: "Align self (this item)", kind: "select",
        options: ["", "auto", "start", "center", "end", "stretch", "baseline"],
        optionLabels: { auto: "Auto (follow container)" } },
      { prop: "ORDER", label: "Order among siblings", kind: "text", placeholder: "0 (-1 = first)" },
      { prop: "FLEXGROW", label: "Flex grow", kind: "text", placeholder: "0" },
      { prop: "FLEXSHRINK", label: "Flex shrink", kind: "text", placeholder: "1" },
      { prop: "FLEXBASIS", label: "Flex basis (starting size)", kind: "text", placeholder: "auto / 240px / 33%" },
    ],
  },
  {
    id: "border",
    label: "Border & shadow",
    fields: [
      { prop: "BORDER", label: "Border (all sides)", kind: "text", placeholder: "1px solid #DDDDDD" },
      { prop: "BORDERTOP", label: "Border top only", kind: "text", placeholder: "3px solid #D92323" },
      { prop: "BORDERBOTTOM", label: "Border bottom only", kind: "text", placeholder: "1px solid #EEEEEE" },
      { prop: "BORDERLEFT", label: "Border left only", kind: "text", placeholder: "4px solid #D92323" },
      { prop: "BORDERRIGHT", label: "Border right only", kind: "text", placeholder: "1px solid #EEEEEE" },
      { prop: "RADIUS", label: "Corner radius (or TL TR BR BL)", kind: "text", placeholder: "16px  /  24px 24px 0px 0px" },
      { prop: "SHADOW", label: "Shadow (none / soft / card / custom)", kind: "text", placeholder: "card  /  0 10px 28px rgba(217,35,35,0.35)" },
      { prop: "LIFT", label: "Lift on hover (px)", kind: "text", placeholder: "2px" },
    ],
  },
  {
    id: "effects",
    label: "Effects & stacking",
    fields: [
      { prop: "OPACITY", label: "Opacity (0–1)", kind: "text", placeholder: "1" },
      { prop: "ZINDEX", label: "Z-index", kind: "text", placeholder: "1" },
      { prop: "REVEAL", label: "Reveal animation", kind: "select", options: ["", "fade", "slide", "zoom"] },
      { prop: "MASK", label: "Gradient mask (fade out)", kind: "text", placeholder: "linear-gradient(180deg, #000 60%, transparent)" },
      { prop: "CLIPPATH", label: "Clip shape", kind: "text", placeholder: "polygon(0 0, 100% 0, 100% 85%, 0 100%)" },
    ],
  },
  {
    id: "motion",
    label: "Motion",
    fields: [
      { prop: "TRANSITION", label: "Transition", kind: "text", placeholder: "all 300ms ease" },
      { prop: "SCALE", label: "Scale (1 = normal, -1 = flipped)", kind: "text", placeholder: "1.05" },
      { prop: "ROTATE", label: "Rotate", kind: "text", placeholder: "-2deg" },
      { prop: "SKEWX", label: "Skew sideways (X)", kind: "text", placeholder: "-6deg" },
      { prop: "SKEWY", label: "Skew up/down (Y)", kind: "text", placeholder: "4deg" },
      { prop: "FLIP", label: "Flip (mirror)", kind: "select", options: ["", "none", "horizontal", "vertical", "both"],
        optionLabels: { none: "No flip", horizontal: "Flip left-right", vertical: "Flip up-down", both: "Flip both ways" } },
      { prop: "TRANSLATEX", label: "Move sideways (X)", kind: "text", placeholder: "12px" },
      { prop: "TRANSLATEY", label: "Move up/down (Y)", kind: "text", placeholder: "-8px" },
      { prop: "CURSOR", label: "Mouse cursor", kind: "select",
        options: ["", "pointer", "default", "text", "grab", "not-allowed"],
        optionLabels: { pointer: "Pointer (clickable)", default: "Default arrow", text: "Text", grab: "Grab (draggable)", "not-allowed": "Not allowed" } },
      { prop: "REVEALDURATION", label: "Reveal duration (ms)", kind: "text", placeholder: "900" },
      { prop: "REVEALDELAY", label: "Reveal delay (ms)", kind: "text", placeholder: "150" },
    ],
  },
  {
    id: "position",
    label: "Position",
    fields: [
      { prop: "PLACEMENT", label: "Placement", kind: "select",
        options: ["", "static", "relative", "absolute", "fixed", "sticky"],
        optionLabels: { static: "Static (normal flow)", relative: "Relative (offset from its place)", absolute: "Absolute (placed by offsets)", fixed: "Fixed (stays on screen)", sticky: "Sticky (sticks when scrolling)" } },
      { prop: "OFFSETOP", label: "Offset from top", kind: "text", placeholder: "16px" },
      { prop: "OFFSETLEFT", label: "Offset from left", kind: "text", placeholder: "16px" },
      { prop: "OFFSETRIGHT", label: "Offset from right", kind: "text", placeholder: "16px" },
      { prop: "OFFSETBOTTOM", label: "Offset from bottom", kind: "text", placeholder: "16px" },
    ],
  },
];

/** Every prop the CSS panel may write. Anything else is refused. */
export const CSS_PANEL_PROPS: ReadonlySet<string> = new Set(
  CSS_PANEL_GROUPS.flatMap((g) => g.fields.flatMap((f) => [f.prop, ...(f.sides ?? [])])),
);

/** Units offered by the per-side spacing controls. */
export const SPACING_UNITS: readonly string[] = ["px", "%", "em", "rem", "vw"];

/** One choice in the visual font picker (a system stack: no download). */
export interface FontPanelOption { label: string; value: string }

/**
 * Fonts the Builder font picker offers for one element. System
 * stacks only — they render everywhere with no FONT declaration
 * and no external request. (Downloadable families live in the
 * page/site font tools, which write the FONT declaration.)
 */
export const FONT_PANEL_OPTIONS: readonly FontPanelOption[] = [
  { label: "System sans", value: "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif" },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Helvetica", value: "Helvetica, Arial, sans-serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Trebuchet MS", value: "'Trebuchet MS', Verdana, sans-serif" },
  { label: "Segoe UI", value: "'Segoe UI', Arial, sans-serif" },
  { label: "Georgia (serif)", value: "Georgia, 'Times New Roman', serif" },
  { label: "Times New Roman (serif)", value: "'Times New Roman', Times, serif" },
  { label: "Palatino (serif)", value: "'Palatino Linotype', Palatino, Georgia, serif" },
  { label: "Courier New (mono)", value: "'Courier New', Courier, monospace" },
  { label: "Consolas (mono)", value: "Consolas, 'Courier New', monospace" },
];

/** A two-stop gradient as the visual gradient picker edits it. */
export interface GradientValue {
  type: "linear" | "radial";
  /** Linear angle in degrees (CSS convention, 180 = top to bottom). */
  angle: number;
  from: string;
  to: string;
}

const HEX6_RE = /^#[0-9a-f]{6}$/i;

/**
 * Parse a BACKGROUND value the gradient picker can edit: a
 * two-stop linear/radial gradient with hex stops. Anything else
 * (a plain colour, a richer gradient) returns null and the picker
 * leaves the value to the text field.
 */
export function parseGradientValue(value: string): GradientValue | null {
  const v = value.trim();
  const linear = /^linear-gradient\(\s*(-?\d+(?:\.\d+)?)deg\s*,\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i.exec(v);
  if (linear) {
    return { type: "linear", angle: Number(linear[1]), from: (linear[2] as string).toUpperCase(), to: (linear[3] as string).toUpperCase() };
  }
  const radial = /^radial-gradient\(\s*(?:circle\s*,\s*)?(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i.exec(v);
  if (radial) {
    return { type: "radial", angle: 180, from: (radial[1] as string).toUpperCase(), to: (radial[2] as string).toUpperCase() };
  }
  return null;
}

/**
 * Compose the BACKGROUND value for a picker gradient. Stops must
 * be #RRGGBB (the colour inputs' shape); the angle is clamped to
 * -360..360. Throws on a malformed stop instead of writing CSS
 * the compiler would refuse.
 */
export function gradientValue(gradient: GradientValue): string {
  const from = gradient.from.trim();
  const to = gradient.to.trim();
  if (!HEX6_RE.test(from) || !HEX6_RE.test(to)) {
    throw new Error("Gradient stops must be colours like #0B3D66.");
  }
  const angle = Math.max(-360, Math.min(360, Math.round(gradient.angle) || 0));
  return gradient.type === "radial"
    ? `radial-gradient(circle, ${from.toUpperCase()}, ${to.toUpperCase()})`
    : `linear-gradient(${angle}deg, ${from.toUpperCase()}, ${to.toUpperCase()})`;
}

export interface SpacingSides { top: string; right: string; bottom: string; left: string }

/**
 * Expand a spacing shorthand ("48px 24px") into four sides. A side
 * prop (PADDINGTOP…) in `values` wins over the shorthand component.
 */
export function spacingSides(values: Record<string, string>, field: CssPanelField): SpacingSides {
  const parts = (values[field.prop] ?? "").trim().split(/\s+/).filter(Boolean);
  const [a, b, c, d] = parts;
  const shorthand: SpacingSides =
    parts.length === 0 ? { top: "", right: "", bottom: "", left: "" }
    : parts.length === 1 ? { top: a, right: a, bottom: a, left: a }
    : parts.length === 2 ? { top: a, right: b, bottom: a, left: b }
    : parts.length === 3 ? { top: a, right: b, bottom: c, left: b }
    : { top: a, right: b, bottom: c, left: d };
  const sides = field.sides ?? [];
  const keys = ["top", "right", "bottom", "left"] as const;
  keys.forEach((key, i) => {
    const sideProp = sides[i];
    if (sideProp && values[sideProp] !== undefined && values[sideProp] !== "") {
      shorthand[key] = values[sideProp] as string;
    }
  });
  return shorthand;
}

/**
 * Props record for a per-side spacing edit: writes the four side
 * props and clears the shorthand, so one side can differ per device
 * without fighting the shorthand. All sides empty clears everything.
 */
export function spacingProps(field: CssPanelField, sides: SpacingSides): Record<string, string> {
  const out: Record<string, string> = { [field.prop]: "" };
  const keys = ["top", "right", "bottom", "left"] as const;
  keys.forEach((key, i) => {
    const sideProp = field.sides?.[i];
    if (sideProp) out[sideProp] = sides[key].trim();
  });
  return out;
}

/** Device/state a CSS panel edit targets. */
export type CssPanelDevice = "desktop" | "tablet" | "mobile" | "hover" | "active" | "focus";

/**
 * Apply visual CSS panel values to one element for one device.
 * Desktop writes instance props; tablet/mobile/hover/active/focus write the
 * generated studio-* class variant, so one element can carry a
 * different padding, size or colour on each device. An empty value
 * removes that prop for that device only.
 */
export function applyCssPanelProps(
  source: string,
  sectionIndex: number,
  props: Record<string, string>,
  device: CssPanelDevice = "desktop",
  nodePath = "self",
): string {
  let next = source;
  for (const [rawName, rawValue] of Object.entries(props)) {
    const name = rawName.trim().toUpperCase();
    if (!CSS_PANEL_PROPS.has(name)) {
      throw new Error(`"${rawName}" is not a CSS panel control.`);
    }
    const value = rawValue.trim();
    if (/[{};<>]|!important|url\s*\(|expression\s*\(|javascript:/i.test(value)) {
      throw new Error(`Unsafe value for ${name} refused.`);
    }
    if (name === "BACKGROUNDIMAGE" && value !== "" && /["'()\s]/.test(value)) {
      throw new Error("Background image must be a plain image URL with no spaces or quotes.");
    }
    next =
      device === "desktop"
        ? setElementProp(next, sectionIndex, nodePath, name, value)
        : setElementProp(next, sectionIndex, nodePath, name, value, device);
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Display conditions + popup rules panel                              */
/* ------------------------------------------------------------------ */

/** One field in the display/popup panel (plain text rule value). */
export interface DisplayPanelField {
  prop: string;
  label: string;
  placeholder: string;
  /** Popup fields only apply to a MODAL element. */
  popupOnly?: boolean;
}

/**
 * Panel fields for SHOWWHEN/HIDEWHEN (any element) and the MODAL
 * popup rules. Values are the language rule strings; empty clears.
 */
export const DISPLAY_PANEL_FIELDS: DisplayPanelField[] = [
  { prop: "SHOWWHEN", label: "Show only when", placeholder: "page:post, category:news" },
  { prop: "HIDEWHEN", label: "Hide when", placeholder: "user:signed-in, device:mobile" },
  { prop: "TRIGGER", label: "Popup opens on", placeholder: "load:5s, scroll:50%, exit", popupOnly: true },
  { prop: "FREQUENCY", label: "Popup frequency", placeholder: "once, session or cap:3/7d", popupOnly: true },
  { prop: "DEVICE", label: "Popup devices", placeholder: "mobile|tablet", popupOnly: true },
  { prop: "REFERRER", label: "Popup referrer", placeholder: "google.com|direct", popupOnly: true },
  { prop: "SCHEDULE", label: "Popup schedule", placeholder: "2026-12-01..2026-12-31", popupOnly: true },
  { prop: "CLOSEAFTERSUBMIT", label: "Close after form submit", placeholder: "true", popupOnly: true },
];

const DISPLAY_PANEL_VALIDATORS: Record<string, (value: string) => boolean> = {
  SHOWWHEN: (v) => parseDisplayCondition(v) !== null,
  HIDEWHEN: (v) => parseDisplayCondition(v) !== null,
  TRIGGER: (v) => parsePopupTriggers(v) !== null,
  FREQUENCY: (v) => parsePopupFrequency(v) !== null,
  DEVICE: (v) => parsePopupDevices(v) !== null,
  REFERRER: (v) => parsePopupReferrers(v) !== null,
  SCHEDULE: (v) => parsePopupSchedule(v) !== null,
  CLOSEAFTERSUBMIT: (v) => /^(true|false)$/i.test(v.trim()),
};

/**
 * Apply display-condition / popup-rule props to one element.
 * Values are validated with the language parsers before writing,
 * so the panel can never store a rule the compiler would reject;
 * an empty value removes the prop. Popup props require the
 * selected element to be a MODAL.
 */
export function applyDisplayProps(
  source: string,
  sectionIndex: number,
  props: Record<string, string>,
  nodePath = "self",
): string {
  const ast = parseOrThrow(source);
  const node = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  const isModal = node.kind === "Modal";
  let next = source;
  for (const [rawName, rawValue] of Object.entries(props)) {
    const name = rawName.trim().toUpperCase();
    const field = DISPLAY_PANEL_FIELDS.find((f) => f.prop === name);
    if (field === undefined) {
      throw new Error(`"${rawName}" is not a display or popup prop`);
    }
    if (field.popupOnly && !isModal) {
      throw new Error(`${name} only applies to a popup (MODAL) — select the popup element first`);
    }
    const value = rawValue.trim();
    if (value !== "" && !DISPLAY_PANEL_VALIDATORS[name](value)) {
      throw new Error(
        `"${value}" is not a valid ${name} rule — try ${field.placeholder}`,
      );
    }
    next = setElementProp(next, sectionIndex, nodePath, name, value);
  }
  return next;
}

function parseCssDeclarations(css: string): [string, string][] {
  if (/!important/i.test(css)) throw new Error("!important is refused — it overrides Kelik guarantees. Remove it and the rule applies normally.");
  if (/@import|url\s*\(\s*['"]?https?:/i.test(css)) throw new Error("External imports are refused — they slow the page and Kelik cannot verify them. Paste the declarations directly instead.");
  if (/[{}]/.test(css)) throw new Error("Write declarations only for this element, like: color: #123456; padding: 24px; — no selector or braces needed.");
  const out: [string, string][] = [];
  for (const decl of css.split(";")) {
    const [rawProp, ...restVal] = decl.split(":");
    const prop = rawProp?.trim().toLowerCase();
    const value = restVal.join(":").trim();
    if (!prop && !value) continue;
    if (!prop || !value) throw new Error(`"${decl.trim()}" is not a CSS declaration — write prop: value;`);
    const mapped = CSS_PROP_MAP[prop];
    if (!mapped) throw new Error(`"${prop}" is not supported in element CSS yet. Supported: ${Object.keys(CSS_PROP_MAP).join(", ")}.`);
    if (/[<>]|expression\s*\(|javascript:/i.test(value)) throw new Error(`Unsafe value for ${prop} refused.`);
    out.push([mapped, value]);
  }
  return out;
}

/**
 * Instance props that would shadow a custom-CSS declaration.
 * Instance props compile to an inline `style="…"`, which beats every
 * class rule — base, media-query variant and :hover alike — so a
 * declaration stored only in the studio-* class is invisible while a
 * conflicting instance prop exists ("custom CSS apply nahi ho raha").
 * !important is refused by design, so the fix is to move the
 * conflicting instance props into the studio-* class base (see
 * applyElementCss), where the declaration — written after them, or
 * into a later-emitted variant — wins the cascade.
 *
 * Groups are shorthand/longhand families: an inline `padding:…`
 * shadows a class `padding-top:…`, and an inline `padding-top:…`
 * shadows one side of a class `padding:…`, so both directions
 * conflict. A few props emit another property as a side effect
 * (WRAP emits display, STROKE emits color, ELLIPSIS emits overflow,
 * STICKY emits position) and conflict the same way.
 */
const ELEMENT_CSS_CONFLICT_GROUPS: readonly (readonly string[])[] = [
  ["PADDING", "PADDINGTOP", "PADDINGRIGHT", "PADDINGBOTTOM", "PADDINGLEFT"],
  ["MARGIN", "MARGINTOP", "MARGINRIGHT", "MARGINBOTTOM", "MARGINLEFT"],
  ["BORDER", "BORDERTOP", "BORDERRIGHT", "BORDERBOTTOM", "BORDERLEFT"],
  ["DISPLAY", "WRAP"],
  ["COLOR", "STROKE"],
  ["OVERFLOW", "ELLIPSIS"],
  ["PLACEMENT", "STICKY"],
];

/**
 * Directional conflicts: an inline BACKGROUND shorthand resets
 * background-size/-position, shadowing class longhands — but an
 * inline size/position (or background image layer) over a class
 * BACKGROUND is the user's own layering and is kept.
 */
const ELEMENT_CSS_EXTRA_CONFLICTS: Record<string, readonly string[]> = {
  BGSIZE: ["BACKGROUND"],
  BGPOSITION: ["BACKGROUND"],
};

/** Breakpoint instance props whose generated mobile rule is emitted
 * after the studio-* mobile variant, mapped to the prop they set. */
const ELEMENT_CSS_MOBILE_PROPS: Record<string, string> = {
  PADDING: "PADDINGSMALL",
  PADDINGTOP: "PADDINGSMALL",
  PADDINGRIGHT: "PADDINGSMALL",
  PADDINGBOTTOM: "PADDINGSMALL",
  PADDINGLEFT: "PADDINGSMALL",
  SIZE: "SIZESMALL",
  WIDTH: "WIDTHSMALL",
  HEIGHT: "HEIGHTSMALL",
};

function elementCssConflicts(declared: string): Set<string> {
  const out = new Set<string>([declared, ...(ELEMENT_CSS_EXTRA_CONFLICTS[declared] ?? [])]);
  for (const group of ELEMENT_CSS_CONFLICT_GROUPS) {
    if (group.includes(declared)) for (const name of group) out.add(name);
  }
  return out;
}

/** Upsert moving the prop to the end, so it is emitted after every
 * prop already in the list (shorthand/longhand order decides). */
function upsertPropLast(props: Prop[], name: string, value: string, span: SourceSpan): void {
  for (let i = props.length - 1; i >= 0; i -= 1) {
    if (props[i].name === name) props.splice(i, 1);
  }
  props.push({ name, value, span });
}

/**
 * Per-element custom CSS (declarations only, no selector). Stored in
 * the element's generated studio-* class — base for desktop, the
 * TABLET/MOBILE/HOVER variant for the other targets — so it travels
 * with the element and verify still checks the page. Applying
 * upserts each declaration for that device (visual panel values for
 * the same device live in the same variant and are kept); clear a
 * single value from its visual control.
 *
 * The declaration must visibly win: conflicting instance props
 * (inline style) are first moved into the class base — desktop
 * keeps their value there when the declaration targets another
 * device, and shorthand sides the declaration does not name are
 * preserved — then each declaration is written last in its target
 * list, so it beats the moved props in the compiled cascade.
 * Non-conflicting instance props are untouched.
 */
export function applyElementCss(
  source: string,
  sectionIndex: number,
  css: string,
  device: CssPanelDevice = "desktop",
  nodePath = "self",
): string {
  const decls = parseCssDeclarations(css);
  const ast = parseOrThrow(source);
  const page = ast.page as PageNode;
  const section = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  const def = ensureStudioClass(page, section, sectionIndex, nodePath);
  const span = section.span ?? FALLBACK_SPAN;
  const props = elementProps(section) ?? [];
  const conflicts = new Set<string>();
  for (const [name] of decls) {
    for (const conflict of elementCssConflicts(name)) conflicts.add(conflict);
  }
  // Move conflicting instance props into the class base, in their
  // original order, so the cascade they produced inline is kept —
  // minus the shadow they cast over the new declarations.
  const moved = props.filter((prop) => conflicts.has(prop.name));
  if (moved.length > 0) {
    const kept = props.filter((prop) => !conflicts.has(prop.name));
    props.length = 0;
    props.push(...kept);
    for (const prop of moved) {
      const value = typeof prop.value === "boolean" ? (prop.value ? "TRUE" : "FALSE") : prop.value;
      upsertPropLast(def.props, prop.name, value, span);
    }
  }
  const target =
    device === "desktop"
      ? def.props
      : (def.variants[device] ??= { props: [], span }).props;
  // A mobile declaration also loses to the generated rule from a
  // *SMALL instance prop (emitted after class variants): fold that
  // value into the mobile variant first, under the declaration.
  if (device === "mobile") {
    for (const [name] of decls) {
      const smallName = ELEMENT_CSS_MOBILE_PROPS[name];
      if (smallName === undefined) continue;
      const at = props.findIndex((prop) => prop.name === smallName);
      if (at === -1) continue;
      const [small] = props.splice(at, 1);
      const baseName = name.startsWith("PADDING") ? "PADDING" : name;
      if (typeof small.value === "string") upsertPropLast(target, baseName, small.value, span);
    }
  }
  // HIDE compiles to a generated display:none emitted after class
  // variants; a display declaration for a hidden device must win,
  // so drop HIDE and keep the other device hidden via its variant.
  if (device !== "desktop" && decls.some(([name]) => name === "DISPLAY")) {
    const at = props.findIndex((prop) => prop.name === "HIDE");
    const hide = at === -1 ? "" : String(props[at].value).trim().toLowerCase();
    const hidesDevice =
      (device === "mobile" && (hide === "small" || hide === "mid")) ||
      (device === "tablet" && hide === "mid");
    if (hidesDevice) {
      props.splice(at, 1);
      if (hide === "mid" && (device === "mobile" || device === "tablet")) {
        const other = device === "mobile" ? "tablet" : "mobile";
        const variant = def.variants[other] ?? { props: [], span };
        def.variants[other] = variant;
        if (!variant.props.some((prop) => prop.name === "DISPLAY")) {
          upsertPropLast(variant.props, "DISPLAY", "none", span);
        }
      }
    }
  }
  for (const [name, value] of decls) upsertPropLast(target, name, value, span);
  if (device !== "desktop" && target.length === 0) delete def.variants[device];
  return preserveLayerMeta(source, print(ast));
}

/** This element's custom CSS for one device, as declarations text. */
export function readElementCss(
  source: string,
  sectionIndex: number,
  device: CssPanelDevice = "desktop",
  nodePath = "self",
): string {
  const ast = parseOrThrow(source);
  const section = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  const defs = ast.page?.styles?.classes ?? [];
  const reverse = Object.fromEntries(Object.entries(CSS_PROP_MAP).map(([k, v]) => [v, k]));
  for (const name of appliedClassNames(section)) {
    if (!name.startsWith("studio-")) continue;
    const def = defs.find((d) => d.name === name);
    if (def === undefined) continue;
    const props = device === "desktop" ? def.props : (def.variants[device]?.props ?? []);
    return props
      .map((p) => `${reverse[p.name] ?? p.name.toLowerCase()}: ${String(p.value)};`)
      .join("\n");
  }
  return "";
}

/* ------------------------------------------------------------------ */
/* Navigator layers + copy/paste (3.20.9 parity batch 1)               */
/* ------------------------------------------------------------------ */

/** Per-device visibility of one element (true = visible). */
export interface ElementVisibility { desktop: boolean; tablet: boolean; mobile: boolean }

/** One row in the Builder navigator (layers) tree. */
export interface NavigatorNode {
  /** Section (top-level block) index this element belongs to. */
  index: number;
  /** Node path inside the section: "self" or "0.2" (see header). */
  path: string;
  kind: string;
  label: string;
  depth: number;
  /** False for tab/accordion items, which carry no style props. */
  styleable: boolean;
  /** True when this element can hold other blocks inside it
   * (section, container, column, form, …) — the Builder plus
   * button adds inside these; leaves get add-after instead. */
  canHold: boolean;
  /** Eye state per device. */
  visibility: ElementVisibility;
  children: NavigatorNode[];
}

function visibilityOf(node: WalkNode, defs: ClassDefNode[]): ElementVisibility {
  const props = (node as { props?: Prop[] }).props ?? [];
  const base = propsRecord(props);
  const variant: Record<string, Record<string, string>> = { tablet: {}, mobile: {} };
  for (const name of appliedClassNames(node)) {
    const def = defs.find((d) => d.name === name);
    if (!def) continue;
    Object.assign(variant.tablet, propsRecord(def.variants.tablet?.props ?? []));
    Object.assign(variant.mobile, propsRecord(def.variants.mobile?.props ?? []));
  }
  const hide = (base.HIDE ?? "").trim().toLowerCase();
  const none = (v: string | undefined) => (v ?? "").trim().toLowerCase() === "none";
  return {
    desktop: !none(base.DISPLAY),
    tablet: !none(base.DISPLAY) && !none(variant.tablet.DISPLAY) && hide !== "mid",
    mobile: !none(base.DISPLAY) && !none(variant.mobile.DISPLAY) && hide !== "small" && hide !== "mid",
  };
}

/** Visibility (eye state) of one element per device. */
export function getElementVisibility(
  source: string,
  sectionIndex: number,
  nodePath = "self",
): ElementVisibility {
  const ast = parseOrThrow(source);
  const node = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
  return visibilityOf(node, ast.page?.styles?.classes ?? []);
}

/**
 * Show/hide one element on one device. Hiding writes DISPLAY "none"
 * for that device only (instance prop on desktop, studio-* class
 * variant on tablet/mobile); showing removes it (and a HIDE prop
 * that would keep it hidden on that device).
 */
export function setElementVisibility(
  source: string,
  sectionIndex: number,
  nodePath: string,
  device: "desktop" | "tablet" | "mobile",
  visible: boolean,
): string {
  let next = source;
  if (device === "desktop") {
    next = setElementProp(next, sectionIndex, nodePath, "DISPLAY", visible ? "" : "none");
  } else {
    next = setElementProp(next, sectionIndex, nodePath, "DISPLAY", visible ? "" : "none", device);
  }
  if (visible && device !== "desktop") {
    const ast = parseOrThrow(next);
    const node = resolveNodePath(entryAt(sectionEntries(ast), sectionIndex).node, nodePath);
    const hide = (propString((node as { props?: Prop[] }).props ?? [], "HIDE") ?? "").toLowerCase();
    if (hide === "mid" || (device === "mobile" && hide === "small")) {
      next = setElementProp(next, sectionIndex, nodePath, "HIDE", "");
    }
  }
  return next;
}

function navigatorLabel(node: WalkNode): string {
  const texts: SectionText[] = [];
  collectTexts(node, "self", texts);
  const own = texts.find((t) => t.path.startsWith("self#"));
  return (own?.text ?? firstHeading(node as BodyNode) ?? "").trim().slice(0, 60);
}

const HOLD_KINDS = new Set(["Container", "Form", "Modal", "Plugin", "Tab", "AccordionItem", "Tabs", "Accordion"]);
function canHoldBlocks(node: WalkNode): boolean { return HOLD_KINDS.has(node.kind); }

function navigatorChildren(
  node: WalkNode,
  depth: number,
  sectionIndex: number,
  parentPath: string,
  defs: ClassDefNode[],
): NavigatorNode[] {
  return childList(node).map((child, i) => {
    const path = parentPath === "self" ? String(i) : `${parentPath}.${i}`;
    return {
      index: sectionIndex,
      path,
      kind: kindOf(child as BodyNode),
      label: navigatorLabel(child),
      depth,
      styleable: elementProps(child) !== null,
      canHold: canHoldBlocks(child),
      visibility: visibilityOf(child, defs),
      children: navigatorChildren(child, depth + 1, sectionIndex, path, defs),
    };
  });
}

/**
 * Navigator (layers) tree: every top-level block with its nested
 * elements underneath. Every row is selectable — clicking a nested
 * heading, button or image selects that element (section index +
 * node path) and the CSS panel styles it individually. The eye on
 * each row shows per-device visibility.
 */
export function listNavigator(source: string): NavigatorNode[] {
  const { ast } = parse(source);
  if (ast === null || ast.page === null || ast.page.body === null) return [];
  const defs = ast.page.styles?.classes ?? [];
  return sectionEntries(ast).map((entry, index) => ({
    index,
    path: "self",
    kind: kindOf(entry.node),
    label: navigatorLabel(entry.node) || kindOf(entry.node),
    depth: 0,
    styleable: elementProps(entry.node) !== null,
    canHold: canHoldBlocks(entry.node),
    visibility: visibilityOf(entry.node, defs),
    children: navigatorChildren(entry.node, 1, index, "self", defs),
  }));
}

/**
 * Copy one block as a Kelik body fragment (clipboard text). Paste it
 * on this page or another page with pasteSection; the fragment is
 * plain Kelik source, so it also pastes into a text editor.
 */
export function copySection(source: string, index: number): string {
  const ast = parseOrThrow(source);
  const layerMeta = captureLayerMeta(ast, source);
  const entry = entryAt(sectionEntries(ast), index);
  const shell = parseOrThrow(blankPageSource("Copy"));
  const body = shell.page?.body;
  if (!body) throw new Error("Could not copy this block.");
  const copy = cloneNode(entry.node);
  copyLayerMetaSubtree(entry.node, copy, layerMeta);
  body.children = [copy];
  const printed = printWithLayerMeta(shell, layerMeta);
  const lines = printed.split("\n");
  const start = lines.findIndex((l) => l.trim() === "BODY");
  const end = lines.findIndex((l) => l.trim() === "END BODY");
  if (start === -1 || end === -1) throw new Error("Could not copy this block.");
  return lines
    .slice(start + 1, end)
    .map((l) => (l.startsWith("  ") ? l.slice(2) : l))
    .join("\n")
    .trim();
}

/** Paste a copied block fragment at section position `atIndex`. */
export function pasteSection(source: string, fragment: string, atIndex: number): string {
  if (fragment.trim() === "") throw new Error("Nothing to paste — copy a block first.");
  return insertSnippet(source, atIndex, fragment);
}
