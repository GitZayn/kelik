/**
 * Kelik Studio — Builder parity model, remaining batch (pure,
 * browser-safe). Navigator rename/lock, style-only paste, the
 * classes manager, the history panel model, inline canvas text
 * editing, drag between containers, and template (layout /
 * header / footer / sidebar partial) editing.
 *
 * Everything here works on Kelik *source text* and returns new
 * source text; nothing touches the DOM, the filesystem or the
 * network, so the same helpers run in both Studios and in tests.
 *
 * Why textual edits instead of parse → mutate → print: layer
 * metadata lives in a comment line immediately before a block
 * (`// kelik:layer name="Hero" locked=true`), and the printer
 * strips comments — a print round-trip would silently drop every
 * layer name and lock. So these helpers locate blocks through
 * AST spans (1-based, inclusive line ranges) and rewrite only
 * the lines they own, leaving the rest of the owner's source
 * byte-for-byte intact. UI code must still treat paths as
 * positional: re-list after a structural edit.
 *
 * Block addressing matches the navigator: a `BlockRef` is a
 * section index (flattened BODY children, MAIN flattened — see
 * studio-core) plus a node path inside the section ("self" or
 * "0.2"). A bare number means that section itself.
 */

import { parse, parseBodyFragment, parseLayoutFile } from "../parser.js";
import type {
  AccordionItemNode,
  BodyNode,
  ClassDefNode,
  Prop,
  SourceSpan,
  TabNode,
} from "../ast.js";
import { CSS_PANEL_PROPS, uniquifyFragmentIds, validateClassNames } from "../builder/studio-core.js";
import { quoteKelik } from "./source-blocks.js";

/* ------------------------------------------------------------------ */
/* Block addressing                                                    */
/* ------------------------------------------------------------------ */

/** One block: section index + node path inside it ("self", "0.2"). */
export interface BlockRef {
  section: number;
  path?: string;
}

/** A block address: a section index, or a full ref. */
export type BlockAddress = number | BlockRef;

type WalkNode = BodyNode | TabNode | AccordionItemNode;

function normalizeRef(address: BlockAddress): Required<BlockRef> {
  if (typeof address === "number") return { section: address, path: "self" };
  return { section: address.section, path: address.path ?? "self" };
}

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

function kindOf(node: WalkNode): string {
  switch (node.kind) {
    case "Leaf":
    case "Container":
      return node.tag;
    case "Tab":
      return "TAB";
    case "AccordionItem":
      return "ITEM";
    case "Plugin":
      return node.name;
    default:
      return node.kind.toUpperCase();
  }
}

interface Resolved {
  node: WalkNode;
  ref: Required<BlockRef>;
  /** Ancestors from the section node down to (excluding) the node. */
  ancestors: WalkNode[];
  /** True when the source is a body fragment, not a full page. */
  fragment: boolean;
  /** Section nodes in flattened order (fragment children in fragment mode). */
  sections: WalkNode[];
  /** Per-section: lives inside the page MAIN landmark. */
  inMain: boolean[];
  /** 1-based END MAIN line, when the page has a non-empty MAIN. */
  mainEndLine: number | null;
}

function sectionNodes(source: string): {
  sections: WalkNode[];
  fragment: boolean;
  inMain: boolean[];
  mainEndLine: number | null;
} {
  const { ast } = parse(source);
  if (ast?.page?.body) {
    const sections: WalkNode[] = [];
    const inMain: boolean[] = [];
    let mainEndLine: number | null = null;
    for (const child of ast.page.body.children) {
      if (child.kind === "Container" && child.tag === "MAIN" && child.children.length > 0) {
        mainEndLine = child.span.endLine;
        for (const inner of child.children) {
          sections.push(inner);
          inMain.push(true);
        }
      } else {
        sections.push(child);
        inMain.push(false);
      }
    }
    return { sections, fragment: false, inMain, mainEndLine };
  }
  const { children, diagnostics } = parseBodyFragment(source);
  const error = diagnostics.find((d) => d.severity === "error");
  if (children.length === 0) {
    throw new Error(
      error
        ? `Cannot read this source: ${error.code} ${error.message}`
        : "Cannot read this source: it has no page BODY and no blocks.",
    );
  }
  return {
    sections: children,
    fragment: true,
    inMain: children.map(() => false),
    mainEndLine: null,
  };
}

function resolveBlock(source: string, address: BlockAddress): Resolved {
  const ref = normalizeRef(address);
  const { sections, fragment, inMain, mainEndLine } = sectionNodes(source);
  const section = sections[ref.section];
  if (section === undefined || !Number.isInteger(ref.section) || ref.section < 0) {
    throw new RangeError(
      `Block ${ref.section} is out of range: this ${fragment ? "fragment" : "page"} has ${sections.length} block(s).`,
    );
  }
  const ancestors: WalkNode[] = [];
  let node: WalkNode = section;
  if (ref.path !== "self" && ref.path !== "") {
    for (const part of ref.path.split(".")) {
      const index = Number(part);
      const next: WalkNode | undefined =
        Number.isInteger(index) && index >= 0 ? childList(node)[index] : undefined;
      if (next === undefined) {
        throw new Error(`Block path "${ref.path}" does not resolve inside block ${ref.section}.`);
      }
      ancestors.push(node);
      node = next;
    }
  }
  return { node, ref, ancestors, fragment, sections, inMain, mainEndLine };
}

function indentOf(line: string): string {
  return /^[ \t]*/.exec(line)?.[0] ?? "";
}

/** Replace the quoted literal at a span (columns are 1-based, inclusive start). */
function spliceLiteral(lines: string[], span: SourceSpan, replacement: string): void {
  const at = span.line - 1;
  const line = lines[at] ?? "";
  lines[at] = line.slice(0, span.column - 1) + replacement + line.slice(span.endColumn - 1);
}

/* ------------------------------------------------------------------ */
/* Navigator rename / lock (layer metadata comments)                   */
/* ------------------------------------------------------------------ */

/** Navigator metadata for one block, stored in a comment before it. */
export interface LayerMeta {
  /** Owner-given layer name, or null when the block is unnamed. */
  name: string | null;
  locked: boolean;
}

/** One block's layer metadata, for overlaying on the navigator tree. */
export interface LayerInfo extends LayerMeta {
  section: number;
  path: string;
  kind: string;
}

const LAYER_RE = /^([ \t]*)\/\/[ \t]*kelik:layer\b(.*)$/;

function unescapeLayerName(value: string): string {
  return value.replace(/\\(.)/g, (_m, ch: string) =>
    ch === "n" ? "\n" : ch === "r" ? "\r" : ch,
  );
}

function escapeLayerName(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n");
}

/** The comment line that stores layer metadata, at the block's indent. */
export function formatLayerComment(meta: LayerMeta, indent = ""): string {
  const parts: string[] = [];
  if (meta.name !== null && meta.name !== "") parts.push(`name="${escapeLayerName(meta.name)}"`);
  if (meta.locked) parts.push("locked=true");
  return `${indent}// kelik:layer${parts.length > 0 ? ` ${parts.join(" ")}` : ""}`;
}

function parseLayerLine(line: string): LayerMeta | null {
  const match = LAYER_RE.exec(line);
  if (!match) return null;
  const rest = match[2] ?? "";
  const nameMatch = /\bname="((?:[^"\\]|\\.)*)"/.exec(rest);
  const lockedMatch = /\blocked=(true|false)\b/.exec(rest);
  return {
    name: nameMatch ? unescapeLayerName(nameMatch[1] as string) : null,
    locked: lockedMatch ? lockedMatch[1] === "true" : /\blocked\b/.test(rest),
  };
}

function metaAt(lines: string[], node: WalkNode): LayerMeta {
  const before = lines[node.span.line - 2];
  if (before === undefined) return { name: null, locked: false };
  return parseLayerLine(before) ?? { name: null, locked: false };
}

/** Layer name + lock state of one block. */
export function parseLayerMeta(source: string, address: BlockAddress): LayerMeta {
  const { node } = resolveBlock(source, address);
  return metaAt(source.split("\n"), node);
}

/** True when the block itself carries a lock (ancestors not checked). */
export function isLayerLocked(source: string, address: BlockAddress): boolean {
  return parseLayerMeta(source, address).locked;
}

/**
 * Every block's layer metadata in navigator order (sections, then
 * nested children depth-first), for overlaying names/locks on
 * `listNavigator` rows by section + path.
 */
export function listLayers(source: string): LayerInfo[] {
  const lines = source.split("\n");
  const { sections } = sectionNodes(source);
  const out: LayerInfo[] = [];
  const walk = (node: WalkNode, section: number, path: string): void => {
    out.push({ section, path, kind: kindOf(node), ...metaAt(lines, node) });
    childList(node).forEach((child, i) => {
      walk(child, section, path === "self" ? String(i) : `${path}.${i}`);
    });
  };
  sections.forEach((section, i) => walk(section, i, "self"));
  return out;
}

function cleanLayerName(name: string | null | undefined): string | null {
  if (name === null || name === undefined) return null;
  const trimmed = name.trim();
  if (trimmed === "") return null;
  if (trimmed.length > 80) throw new Error("Layer names are up to 80 characters.");
  return trimmed;
}

/**
 * Set (merge) a block's layer metadata. Clearing both the name
 * and the lock removes the comment line entirely. Renaming and
 * unlocking are always allowed — the lock guard applies to
 * editing, deleting and moving, never to the lock itself.
 */
export function applyLayerMeta(
  source: string,
  address: BlockAddress,
  meta: Partial<LayerMeta>,
): string {
  const { node } = resolveBlock(source, address);
  const lines = source.split("\n");
  const current = metaAt(lines, node);
  const next: LayerMeta = {
    name: meta.name === undefined ? current.name : cleanLayerName(meta.name),
    locked: meta.locked === undefined ? current.locked : meta.locked,
  };
  const at = node.span.line - 2;
  const existing = at >= 0 && parseLayerLine(lines[at] as string) !== null;
  if (next.name === null && !next.locked) {
    if (existing) lines.splice(at, 1);
    return lines.join("\n");
  }
  const indent = indentOf(lines[node.span.line - 1] ?? "");
  const comment = formatLayerComment(next, indent);
  if (existing) lines[at] = comment;
  else lines.splice(node.span.line - 1, 0, comment);
  return lines.join("\n");
}

/** Rename a layer in the navigator (null/empty clears the name). */
export function renameLayer(source: string, address: BlockAddress, name: string | null): string {
  return applyLayerMeta(source, address, { name });
}

/** Lock or unlock a block. Locked blocks refuse edit/delete/move. */
export function setLayerLocked(source: string, address: BlockAddress, locked: boolean): string {
  return applyLayerMeta(source, address, { locked });
}

/** Remove a block's layer comment (name and lock) entirely. */
export function removeLayerMeta(source: string, address: BlockAddress): string {
  return applyLayerMeta(source, address, { name: null, locked: false });
}

/** Plain-English risk message shown when a locked block is touched. */
export function lockedLayerMessage(name: string | null, action = "edit"): string {
  const label = name ? `"${name}"` : "This block";
  return `${label} is locked, so it cannot be ${action === "edit" ? "edited" : action === "delete" ? "deleted" : action === "move" ? "moved" : action} until you unlock it in the navigator. Nothing was changed.`;
}

function subtreeHasLock(lines: string[], node: WalkNode): { name: string | null } | null {
  const meta = metaAt(lines, node);
  if (meta.locked) return { name: meta.name };
  for (const child of childList(node)) {
    const found = subtreeHasLock(lines, child);
    if (found) return found;
  }
  return null;
}

/**
 * Guard for edit/delete/move: throws the English risk message
 * when the block, any ancestor, or — for delete/move, where the
 * whole subtree goes with it — any descendant is locked.
 */
export function assertUnlocked(
  source: string,
  address: BlockAddress,
  action: "edit" | "delete" | "move" = "edit",
): void {
  const { node, ancestors } = resolveBlock(source, address);
  const lines = source.split("\n");
  for (const candidate of [...ancestors, node]) {
    const meta = metaAt(lines, candidate);
    if (meta.locked) throw new Error(lockedLayerMessage(meta.name, action));
  }
  if (action !== "edit") {
    const found = subtreeHasLock(lines, node);
    if (found) throw new Error(lockedLayerMessage(found.name, action));
  }
}

/* ------------------------------------------------------------------ */
/* Style-only paste                                                    */
/* ------------------------------------------------------------------ */

/** Style props copied by style-only paste, name → value. */
export type StyleProps = Record<string, string>;

/**
 * Props style-only paste may carry: every CSS-panel prop plus the
 * other purely visual props. Content and identity props (TEXT,
 * URL, ALT, CLASS, ID, NAME, …) are never copied, so pasting a
 * style can never change what a block says or where it points.
 */
export const STYLE_PASTE_PROPS: ReadonlySet<string> = new Set([
  ...CSS_PANEL_PROPS,
  "BACKGROUNDIMAGE", "BGALT", "BGSIZE", "BGPOSITION", "OVERLAY",
  "BORDERLEFT", "BORDERRIGHT", "BORDERTOP", "BORDERBOTTOM",
  "MARGINLEFT", "MARGINRIGHT", "MINWIDTH", "LIFT", "BLUR", "GLOW",
  "STROKE", "NOWRAP", "ELLIPSIS", "HIDE", "PADDINGSMALL", "SIZESMALL",
  "WIDTHSMALL", "HEIGHTSMALL", "ASPECT", "ASPECTMID", "ASPECTSMALL",
  "POSITION", "POSITIONMID", "POSITIONSMALL", "ANCHOR", "ANCHOROFFSET",
  "INSET", "MARKER", "MARKERCOLOR", "FULLBLEED", "CONTROLS", "LABELSIZE", "FOCUSCOLOR", "FOCUSRING", "UNDERLINE",
  "ICONGAP", "ICONSIZE", "DOTCOLOR", "DOTACTIVECOLOR", "BTNBACKGROUND",
  "BTNBORDER", "TRACKPAD", "RESULTCOLOR", "METACOLOR", "TAGBACKGROUND",
  "TAGBORDER", "TAGCOLOR", "ACTIVEBACKGROUND", "GUTTER", "SPACING",
]);

function propsOf(node: WalkNode): Prop[] | null {
  const withProps = node as { props?: Prop[] };
  if (Array.isArray(withProps.props)) return withProps.props;
  if (node.kind === "Leaf" || node.kind === "Form") return [];
  return null;
}

function styleRecord(props: Prop[]): StyleProps {
  const out: StyleProps = {};
  for (const prop of props) {
    if (!STYLE_PASTE_PROPS.has(prop.name)) continue;
    out[prop.name] =
      typeof prop.value === "boolean" ? (prop.value ? "TRUE" : "FALSE") : prop.value;
  }
  return out;
}

/**
 * Extract the style props of one block: a copied block fragment,
 * a full page (first section, or `address`), or a CLASS/STYLES
 * definition. Content props are left behind.
 */
export function extractStyleProps(blockSource: string, address: BlockAddress = 0): StyleProps {
  const trimmed = blockSource.trim();
  if (/^(CLASS|STYLES)\b/.test(trimmed)) {
    const wrapped = trimmed.startsWith("CLASS") ? `STYLES\n${trimmed}\nEND STYLES\n` : trimmed;
    const { ast } = parse(`PAGE "Styles"\n${wrapped}\nBODY\nEND BODY\nEND PAGE\n`);
    const def = ast?.page?.styles?.classes[0];
    if (!def) throw new Error("No class definition found to copy the style from.");
    return styleRecord(def.props);
  }
  const { node } = resolveBlock(blockSource, address);
  const props = propsOf(node);
  if (props === null) {
    throw new Error(`A ${kindOf(node)} carries no style props to copy.`);
  }
  return styleRecord(props);
}

function validateStyleProps(style: StyleProps): [string, string][] {
  const entries: [string, string][] = [];
  for (const [rawName, rawValue] of Object.entries(style)) {
    const name = rawName.trim().toUpperCase();
    if (!STYLE_PASTE_PROPS.has(name)) {
      throw new Error(
        `"${rawName}" is not a style prop, so style-only paste will not copy it. Content and identity props stay with the block they belong to.`,
      );
    }
    const value = rawValue.trim();
    if (value === "") continue;
    if (/[{};<>]|!important|expression\s*\(|javascript:/i.test(value)) {
      throw new Error(`Unsafe value for ${name} refused.`);
    }
    entries.push([name, value]);
  }
  return entries;
}

/**
 * Paste a style onto a block: its existing style prop lines are
 * replaced by `style`, and nothing else moves — text, links,
 * images, children and layer metadata are untouched. A one-line
 * leaf/button is rewritten in block form with its text kept
 * exactly. Locked blocks refuse.
 */
export function applyStyleProps(
  targetSource: string,
  style: StyleProps,
  address: BlockAddress = 0,
): string {
  const entries = validateStyleProps(style);
  assertUnlocked(targetSource, address, "edit");
  const { node } = resolveBlock(targetSource, address);
  if (propsOf(node) === null) {
    throw new Error(`A ${kindOf(node)} cannot carry style props — paste the style on the block around it instead.`);
  }
  const lines = targetSource.split("\n");
  const openerAt = node.span.line - 1;
  const indent = indentOf(lines[openerAt] ?? "");
  const existingProps = propsOf(node) ?? [];
  const propIndent =
    existingProps.length > 0
      ? indentOf(lines[(existingProps[0] as Prop).span.line - 1] ?? "")
      : childList(node).length > 0
        ? indentOf(lines[(childList(node)[0] as WalkNode).span.line - 1] ?? "")
        : `${indent}  `;
  const newPropLines = entries.map(([name, value]) => `${propIndent}${name} ${quoteKelik(value)}`);

  if (node.span.line === node.span.endLine) {
    // One-line leaf / button / link: block form, text preserved.
    const text =
      node.kind === "Leaf"
        ? node.text
        : "text" in node && typeof node.text === "string"
          ? node.text
          : null;
    if (text === null) {
      throw new Error(`A ${kindOf(node)} written on one line cannot take style props — write it as a block first.`);
    }
    const keyword = kindOf(node);
    lines.splice(
      openerAt,
      1,
      `${indent}${keyword}`,
      `${propIndent}TEXT ${quoteKelik(text)}`,
      ...newPropLines,
      `${indent}END`,
    );
    return lines.join("\n");
  }

  const styleLineNumbers = new Set(
    existingProps
      .filter((p) => STYLE_PASTE_PROPS.has(p.name))
      .map((p) => p.span.line - 1),
  );
  const kept = lines.filter((_line, i) => !styleLineNumbers.has(i));
  // The opener line never moves: style lines sit below it.
  kept.splice(openerAt + 1, 0, ...newPropLines);
  return kept.join("\n");
}

/** Copy the style of one block straight onto another. */
export function pasteStyleOnly(
  targetSource: string,
  copiedBlockSource: string,
  address: BlockAddress = 0,
): string {
  return applyStyleProps(targetSource, extractStyleProps(copiedBlockSource), address);
}

/* ------------------------------------------------------------------ */
/* Classes manager                                                     */
/* ------------------------------------------------------------------ */

/** A page (or layout/fragment) the classes manager scans. */
export type ClassSourceInput = string | Record<string, string>;

/** One STYLES class with its props and where it is used. */
export interface ClassInfo {
  name: string;
  /** Base props (EXTENDS is reported separately, not as a prop). */
  props: Record<string, string>;
  variants: Partial<
    Record<"hover" | "active" | "focus" | "mobile" | "tablet", Record<string, string>>
  >;
  extends: string | null;
  /** CLASS references + EXTENDS references across the input. */
  usageCount: number;
  /** Files that reference the class (["this page"] for one source). */
  pages: string[];
  /** Files that define the class. */
  definedIn: string[];
}

const THIS_PAGE = "this page";

function classFiles(input: ClassSourceInput): [string, string][] {
  return typeof input === "string" ? [[THIS_PAGE, input]] : Object.entries(input);
}

interface ScannedFile {
  file: string;
  source: string;
  defs: ClassDefNode[];
  /** Every CLASS/EXTENDS prop anywhere in the file, with its owner kind. */
  refs: { prop: Prop; extendsRef: boolean }[];
}

function walkAll(nodes: WalkNode[], visit: (node: WalkNode) => void): void {
  for (const node of nodes) {
    visit(node);
    walkAll(childList(node), visit);
    if (node.kind === "Use") walkAll(node.children, visit);
    if (node.kind === "Bind") walkAll(node.template, visit);
  }
}

function scanClassFile(file: string, source: string): ScannedFile {
  const refs: ScannedFile["refs"] = [];
  const collect = (nodes: WalkNode[]): void => {
    walkAll(nodes, (node) => {
      for (const prop of (node as { props?: Prop[] }).props ?? []) {
        if (prop.name === "CLASS" && typeof prop.value === "string") {
          refs.push({ prop, extendsRef: false });
        }
      }
      if (node.kind === "Use") {
        for (const prop of node.values) {
          if (prop.name === "CLASS" && typeof prop.value === "string") {
            refs.push({ prop, extendsRef: false });
          }
        }
      }
    });
  };

  const { ast } = parse(source);
  if (ast?.page) {
    const defs = ast.page.styles?.classes ?? [];
    for (const def of defs) {
      for (const prop of def.props) {
        if (prop.name === "EXTENDS") refs.push({ prop, extendsRef: true });
      }
    }
    if (ast.page.body) collect(ast.page.body.children);
    for (const component of ast.page.components) collect(component.body);
    return { file, source, defs, refs };
  }
  if (/^\s*LAYOUT\s+"/m.test(source)) {
    const layout = parseLayoutFile(source).layout;
    const defs = layout?.styles?.classes ?? [];
    for (const def of defs) {
      for (const prop of def.props) {
        if (prop.name === "EXTENDS") refs.push({ prop, extendsRef: true });
      }
    }
    if (layout?.body) collect(layout.body.children);
    return { file, source, defs, refs };
  }
  const { children } = parseBodyFragment(source);
  collect(children);
  return { file, source, defs: [], refs };
}

function refNames(prop: Prop, extendsRef: boolean): string[] {
  if (typeof prop.value !== "string") return [];
  return extendsRef ? [prop.value.trim()].filter(Boolean) : prop.value.split(/\s+/).filter(Boolean);
}

function classInfos(input: ClassSourceInput): { infos: ClassInfo[]; scanned: ScannedFile[] } {
  const scanned = classFiles(input).map(([file, source]) => scanClassFile(file, source));
  const byName = new Map<string, ClassInfo>();
  for (const scan of scanned) {
    for (const def of scan.defs) {
      const existing = byName.get(def.name);
      if (existing) {
        existing.definedIn.push(scan.file);
        continue;
      }
      const variants: ClassInfo["variants"] = {};
      for (const [variant, node] of Object.entries(def.variants)) {
        if (node) {
          variants[variant as keyof ClassInfo["variants"]] = Object.fromEntries(
            node.props.map((p) => [p.name, String(p.value)]),
          );
        }
      }
      byName.set(def.name, {
        name: def.name,
        props: Object.fromEntries(
          def.props.filter((p) => p.name !== "EXTENDS").map((p) => [p.name, String(p.value)]),
        ),
        variants,
        extends:
          def.extends ??
          (def.props.find((p) => p.name === "EXTENDS")?.value as string | undefined) ??
          null,
        usageCount: 0,
        pages: [],
        definedIn: [scan.file],
      });
    }
  }
  for (const scan of scanned) {
    for (const ref of scan.refs) {
      for (const name of refNames(ref.prop, ref.extendsRef)) {
        const info = byName.get(name);
        if (!info) continue;
        info.usageCount += 1;
        if (!info.pages.includes(scan.file)) info.pages.push(scan.file);
      }
    }
  }
  return { infos: [...byName.values()], scanned };
}

/**
 * List the STYLES classes in one page source, or across a project
 * files map (definitions merged, usage counted per file).
 */
export function listClasses(input: ClassSourceInput): ClassInfo[] {
  return classInfos(input).infos;
}

function requireClass(input: ClassSourceInput, name: string): { info: ClassInfo; scanned: ScannedFile[] } {
  const { infos, scanned } = classInfos(input);
  const info = infos.find((c) => c.name === name);
  if (!info) throw new Error(`Class "${name}" is not defined in STYLES here.`);
  return { info, scanned };
}

type LineEdit = { line: number; column: number; apply: (lines: string[]) => void };

function applyLineEdits(source: string, edits: LineEdit[]): string {
  const lines = source.split("\n");
  const ordered = [...edits].sort((a, b) => b.line - a.line || b.column - a.column);
  for (const edit of ordered) edit.apply(lines);
  return lines.join("\n");
}

function rebuildClassInput(
  input: ClassSourceInput,
  scanned: ScannedFile[],
  editsByFile: Map<string, LineEdit[]>,
): ClassSourceInput {
  if (typeof input === "string") {
    const scan = scanned[0] as ScannedFile;
    return applyLineEdits(scan.source, editsByFile.get(scan.file) ?? []);
  }
  const out: Record<string, string> = {};
  for (const scan of scanned) {
    out[scan.file] = applyLineEdits(scan.source, editsByFile.get(scan.file) ?? []);
  }
  return out;
}

function pushEdit(map: Map<string, LineEdit[]>, file: string, edit: LineEdit): void {
  const list = map.get(file) ?? [];
  list.push(edit);
  map.set(file, list);
}

/**
 * Rename a class everywhere: its STYLES definition, every
 * `CLASS "…"` reference and every EXTENDS. Refuses a name that
 * is already defined, so two classes can never merge by accident.
 */
export function renameClass<T extends ClassSourceInput>(input: T, oldName: string, newName: string): T {
  const [valid] = validateClassNames(newName);
  if (valid !== newName.trim()) throw new Error(`"${newName}" is not a valid class name.`);
  const { scanned } = requireClass(input, oldName);
  if (newName !== oldName && listClasses(input).some((c) => c.name === newName)) {
    throw new Error(`Class "${newName}" already exists — renaming "${oldName}" onto it would merge two classes. Pick another name.`);
  }
  const edits = new Map<string, LineEdit[]>();
  for (const scan of scanned) {
    for (const def of scan.defs) {
      if (def.name !== oldName) continue;
      pushEdit(edits, scan.file, {
        line: def.nameSpan.line,
        column: def.nameSpan.column,
        apply: (lines) => spliceLiteral(lines, def.nameSpan, quoteKelik(newName)),
      });
    }
    for (const ref of scan.refs) {
      const names = refNames(ref.prop, ref.extendsRef);
      if (!names.includes(oldName) || !ref.prop.valueSpan) continue;
      const span = ref.prop.valueSpan;
      const value = names.map((n) => (n === oldName ? newName : n)).join(" ");
      pushEdit(edits, scan.file, {
        line: span.line,
        column: span.column,
        apply: (lines) => spliceLiteral(lines, span, quoteKelik(value)),
      });
    }
  }
  return rebuildClassInput(input, scanned, edits) as T;
}

/** English risk warning for deleting a class that is still used. */
export function classDeleteWarning(info: ClassInfo): string {
  if (info.usageCount === 0) return `Class "${info.name}" is not used anywhere, so deleting it changes nothing on the page.`;
  const where = info.pages.join(", ");
  return `Class "${info.name}" is still used ${info.usageCount} time(s) (${where}). Deleting it removes that styling from every block using it. This cannot be undone from here — keep a copy of the source if you may need it back.`;
}

/**
 * Delete a class definition. A class still in use is refused
 * unless `force` is set; forcing also strips its CLASS/EXTENDS
 * references so no page is left pointing at a missing class.
 */
export function deleteClass<T extends ClassSourceInput>(
  input: T,
  name: string,
  options: { force?: boolean } = {},
): T {
  const { info, scanned } = requireClass(input, name);
  if (info.usageCount > 0 && !options.force) {
    throw new Error(`${classDeleteWarning(info)} Confirm the delete to go ahead anyway.`);
  }
  const edits = new Map<string, LineEdit[]>();
  for (const scan of scanned) {
    for (const def of scan.defs) {
      if (def.name !== name) continue;
      pushEdit(edits, scan.file, {
        line: def.span.line,
        column: def.span.column,
        apply: (lines) => {
          lines.splice(def.span.line - 1, def.span.endLine - def.span.line + 1);
        },
      });
    }
    if (!options.force) continue;
    const deletedSpans = scan.defs
      .filter((d) => d.name === name)
      .map((d) => [d.span.line, d.span.endLine] as const);
    for (const ref of scan.refs) {
      const names = refNames(ref.prop, ref.extendsRef);
      if (!names.includes(name)) continue;
      // A reference inside the deleted definition goes with it.
      if (deletedSpans.some(([a, b]) => ref.prop.span.line >= a && ref.prop.span.line <= b)) continue;
      const span = ref.prop.span;
      const kept = names.filter((n) => n !== name);
      pushEdit(edits, scan.file, {
        line: span.line,
        column: span.column,
        apply: (lines) => {
          if (ref.extendsRef || kept.length === 0) {
            lines.splice(span.line - 1, 1);
          } else if (ref.prop.valueSpan) {
            spliceLiteral(lines, ref.prop.valueSpan, quoteKelik(kept.join(" ")));
          }
        },
      });
    }
  }
  return rebuildClassInput(input, scanned, edits) as T;
}

export type ClassVariantName = "base" | "hover" | "active" | "focus" | "mobile" | "tablet";

/**
 * Edit a class's props (base, or one variant): values upsert,
 * an empty value removes the prop. A variant block left empty
 * is removed; a missing variant block is created. Only style
 * props may live in a class.
 */
export function editClassProps<T extends ClassSourceInput>(
  input: T,
  name: string,
  props: Record<string, string>,
  variant: ClassVariantName = "base",
): T {
  const entries: [string, string][] = [];
  for (const [rawName, rawValue] of Object.entries(props)) {
    const propName = rawName.trim().toUpperCase();
    if (!STYLE_PASTE_PROPS.has(propName)) {
      throw new Error(`"${rawName}" cannot live in a class — classes hold style props only.`);
    }
    const value = rawValue.trim();
    if (/[{};<>]|!important|expression\s*\(|javascript:/i.test(value)) {
      throw new Error(`Unsafe value for ${propName} refused.`);
    }
    entries.push([propName, value]);
  }
  const { scanned } = requireClass(input, name);
  const edits = new Map<string, LineEdit[]>();
  for (const scan of scanned) {
    for (const def of scan.defs) {
      if (def.name !== name) continue;
      const lines = scan.source.split("\n");
      const defIndent = indentOf(lines[def.span.line - 1] ?? "");
      const variantNode = variant === "base" ? null : def.variants[variant];
      const targetProps = variant === "base" ? def.props : (variantNode?.props ?? []);
      const propIndent =
        targetProps.length > 0
          ? indentOf(lines[(targetProps[0] as Prop).span.line - 1] ?? "")
          : variantNode
            ? `${indentOf(lines[variantNode.span.line - 1] ?? "")}  `
            : `${defIndent}  `;
      const removals = new Set<number>();
      const upserts: string[] = [];
      for (const [propName, value] of entries) {
        const existing = targetProps.find((p) => p.name === propName);
        if (existing) removals.add(existing.span.line - 1);
        if (value !== "") upserts.push(`${propIndent}${propName} ${quoteKelik(value)}`);
      }
      const remainingVariantProps =
        variant !== "base"
          ? targetProps.filter((p) => !removals.has(p.span.line - 1)).length + upserts.length
          : -1;
      pushEdit(edits, scan.file, {
        line: def.span.line,
        column: def.span.column,
        apply: (all) => {
          // Work on this definition's slice, bottom-up by line.
          const drop = [...removals].sort((a, b) => b - a);
          for (const at of drop) all.splice(at, 1);
          const removedBefore = (line: number) => drop.filter((at) => at < line).length;
          if (variant === "base") {
            all.splice(def.span.line - removedBefore(def.span.line), 0, ...upserts);
          } else if (variantNode && remainingVariantProps === 0) {
            const start = variantNode.span.line - 1 - removedBefore(variantNode.span.line - 1);
            all.splice(start, variantNode.span.endLine - variantNode.span.line + 1);
          } else if (variantNode) {
            all.splice(variantNode.span.line - removedBefore(variantNode.span.line), 0, ...upserts);
          } else if (upserts.length > 0) {
            const at = def.span.endLine - 1 - removedBefore(def.span.endLine - 1);
            all.splice(
              at,
              0,
              `${defIndent}  ${variant.toUpperCase()}`,
              ...upserts.map((l) => `${defIndent}  ${l.trimStart()}`),
              `${defIndent}  END`,
            );
          }
        },
      });
    }
  }
  return rebuildClassInput(input, scanned, edits) as T;
}

/* ------------------------------------------------------------------ */
/* History panel model                                                 */
/* ------------------------------------------------------------------ */

/** One named step in the history panel. */
export interface HistoryEntry {
  label: string;
  source: string;
  /** ISO timestamp of the edit. */
  at: string;
}

/** Immutable history state: entries plus the current position. */
export interface HistoryState {
  entries: HistoryEntry[];
  /** Index of the current entry, -1 when empty. */
  index: number;
  /** Maximum entries kept (oldest drop off). */
  cap: number;
}

export const HISTORY_DEFAULT_CAP = 50;

function cleanCap(cap: number | undefined): number {
  if (cap === undefined) return HISTORY_DEFAULT_CAP;
  if (!Number.isInteger(cap) || cap < 1) throw new Error("History cap must be a whole number of at least 1.");
  return cap;
}

/** Start a history, optionally with the opening source as step one. */
export function createHistory(
  source?: string,
  options: { label?: string; cap?: number; at?: string } = {},
): HistoryState {
  const cap = cleanCap(options.cap);
  if (source === undefined) return { entries: [], index: -1, cap };
  return {
    entries: [{ label: options.label ?? "Open", source, at: options.at ?? new Date().toISOString() }],
    index: 0,
    cap,
  };
}

/** The entry the panel is currently on, or null when empty. */
export function currentHistoryEntry(state: HistoryState): HistoryEntry | null {
  return state.entries[state.index] ?? null;
}

export function canUndoHistory(state: HistoryState): boolean {
  return state.index > 0;
}

export function canRedoHistory(state: HistoryState): boolean {
  return state.index < state.entries.length - 1;
}

/**
 * Record an edit. Consecutive edits with the same label at the
 * tip coalesce into one step (typing, dragging a slider), so one
 * undo leaves the whole burst. Pushing after an undo drops the
 * redo branch. A push with unchanged source is a no-op.
 */
export function pushHistory(
  state: HistoryState,
  label: string,
  source: string,
  options: { at?: string; coalesceWithinMs?: number } = {},
): HistoryState {
  const at = options.at ?? new Date().toISOString();
  const current = currentHistoryEntry(state);
  if (current && current.source === source) return state;
  const atTip = state.index === state.entries.length - 1;
  if (current && atTip && current.label === label) {
    const within =
      options.coalesceWithinMs === undefined ||
      Math.abs(Date.parse(at) - Date.parse(current.at)) <= options.coalesceWithinMs;
    if (within) {
      const entries = [...state.entries];
      entries[state.index] = { label, source, at };
      return { ...state, entries };
    }
  }
  let entries = [...state.entries.slice(0, state.index + 1), { label, source, at }];
  if (entries.length > state.cap) entries = entries.slice(entries.length - state.cap);
  return { entries, index: entries.length - 1, cap: state.cap };
}

/** Step back one entry (no-op at the start). */
export function undoHistory(state: HistoryState): HistoryState {
  return canUndoHistory(state) ? { ...state, index: state.index - 1 } : state;
}

/** Step forward one entry (no-op at the tip). */
export function redoHistory(state: HistoryState): HistoryState {
  return canRedoHistory(state) ? { ...state, index: state.index + 1 } : state;
}

/** Jump straight to a panel row. Throws when out of range. */
export function jumpToHistory(state: HistoryState, index: number): HistoryState {
  if (!Number.isInteger(index) || index < 0 || index >= state.entries.length) {
    throw new RangeError(
      `History step ${index} is out of range: the panel has ${state.entries.length} step(s).`,
    );
  }
  return { ...state, index };
}

/* ------------------------------------------------------------------ */
/* Inline canvas text editing                                          */
/* ------------------------------------------------------------------ */

function openerQuotedSpan(lines: string[], node: WalkNode, which: number): SourceSpan | null {
  const line = lines[node.span.line - 1] ?? "";
  const matches = [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)];
  const match = matches[which];
  if (!match || match.index === undefined) return null;
  return {
    line: node.span.line,
    column: match.index + 1,
    endLine: node.span.line,
    endColumn: match.index + match[0].length + 1,
  };
}

/**
 * Replace a leaf block's text in place (double-click editing on
 * the canvas). The new text is escaped as a Kelik string, so
 * quotes, backslashes and line breaks typed on the canvas can
 * never break the source. Containers refuse — edit the text
 * block inside them. Locked blocks refuse.
 */
export function applyInlineTextEdit(
  source: string,
  address: BlockAddress,
  newText: string,
): string {
  assertUnlocked(source, address, "edit");
  const { node } = resolveBlock(source, address);
  const lines = source.split("\n");
  const quoted = quoteKelik(newText);

  const textProp = (node as { props?: Prop[] }).props?.find((p) => p.name === "TEXT");
  const literalSpan: SourceSpan | null =
    (node as { textSpan?: SourceSpan }).textSpan ??
    (node as { labelSpan?: SourceSpan }).labelSpan ??
    (node as { titleSpan?: SourceSpan }).titleSpan ??
    textProp?.valueSpan ??
    null;
  if (literalSpan) {
    spliceLiteral(lines, literalSpan, quoted);
    return lines.join("\n");
  }
  if (node.kind === "Form") {
    const span = openerQuotedSpan(lines, node, 0);
    if (span) spliceLiteral(lines, span, quoted);
    else {
      const at = node.span.line - 1;
      lines[at] = `${(lines[at] ?? "").trimEnd()} ${quoted}`;
    }
    return lines.join("\n");
  }
  if (node.kind === "Call" || node.kind === "PayButton") {
    // CALL "action" "Label" — the label is the second string;
    // PAYBUTTON "Label" — the first.
    const span = openerQuotedSpan(lines, node, node.kind === "Call" ? 1 : 0);
    if (span) {
      spliceLiteral(lines, span, quoted);
      return lines.join("\n");
    }
    const at = node.span.line - 1;
    lines[at] = `${(lines[at] ?? "").trimEnd()} ${quoted}`;
    return lines.join("\n");
  }
  throw new Error(
    `A ${kindOf(node)} has no single text to edit inline — double-click the heading, paragraph or button inside it instead.`,
  );
}

/* ------------------------------------------------------------------ */
/* Drag between containers                                             */
/* ------------------------------------------------------------------ */

const LANDMARK_TAGS: ReadonlySet<string> = new Set(["HEADER", "FOOTER", "NAV", "MAIN"]);

function isContainerTarget(node: WalkNode): boolean {
  return (
    node.kind === "Container" ||
    node.kind === "Form" ||
    node.kind === "Modal" ||
    node.kind === "Plugin" ||
    node.kind === "Tab" ||
    node.kind === "AccordionItem" ||
    node.kind === "Tabs" ||
    node.kind === "Accordion"
  );
}

function blockLineRange(lines: string[], node: WalkNode): { start: number; end: number } {
  let start = node.span.line - 1;
  if (start > 0 && parseLayerLine(lines[start - 1] as string) !== null) start -= 1;
  return { start, end: node.span.endLine - 1 };
}

function reindent(blockLines: string[], fromIndent: string, toIndent: string): string[] {
  if (fromIndent === toIndent) return blockLines;
  return blockLines.map((line) => {
    if (line.trim() === "") return line;
    const stripped = line.startsWith(fromIndent) ? line.slice(fromIndent.length) : line.trimStart();
    return toIndent + stripped;
  });
}

/**
 * Move a block into another container (SECTION / DIV / COLUMNS /
 * FORM / …), or to the page top level when `toContainer` is
 * null. `toIndex` is the position in the resulting child list.
 * The block's layer comment travels with it and the block is
 * re-indented to its new home. Refuses locked blocks, dropping
 * a block into itself or its own children, landmarks inside
 * other blocks, and non-item blocks into LIST/TABLE/TABS/
 * ACCORDION.
 */
export function moveBlock(
  source: string,
  from: BlockAddress,
  toContainer: BlockAddress | null,
  toIndex: number,
): string {
  assertUnlocked(source, from, "move");
  const lines = source.split("\n");
  const fromResolved = resolveBlock(source, from);
  if (fromResolved.fragment) {
    throw new Error("Blocks can only be dragged between containers on a full page.");
  }
  const moving = fromResolved.node;

  // Resolve the insertion anchor in the original source first;
  // line numbers are adjusted after the block is cut out.
  let anchorLine: number; // insert before this 0-based line
  let targetIndent: string;
  if (toContainer === null) {
    const fromIsSection = fromResolved.ref.path === "self";
    const maxIndex = fromIsSection
      ? fromResolved.sections.length - 1
      : fromResolved.sections.length;
    if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex > maxIndex) {
      throw new RangeError(`Drop position ${toIndex} is out of range for this page.`);
    }
    // toIndex is the resulting position, as with containers.
    const anchorIndex =
      fromIsSection && fromResolved.ref.section < toIndex ? toIndex + 1 : toIndex;
    const anchor = fromResolved.sections[anchorIndex];
    if (anchor === moving) return source;
    const movingIsLandmark =
      moving.kind === "Container" && LANDMARK_TAGS.has(moving.tag);
    if (
      anchor &&
      !movingIsLandmark &&
      fromResolved.mainEndLine !== null &&
      !fromResolved.inMain[anchorIndex] &&
      fromResolved.inMain[anchorIndex - 1]
    ) {
      // Dropped between the last MAIN section and what follows it:
      // the block joins MAIN (same rule as insertSnippet).
      anchorLine = fromResolved.mainEndLine - 1;
      const prev = fromResolved.sections[anchorIndex - 1] as WalkNode;
      targetIndent = indentOf(lines[prev.span.line - 1] ?? "");
    } else if (anchor) {
      anchorLine = blockLineRange(lines, anchor).start;
      targetIndent = indentOf(lines[anchor.span.line - 1] ?? "");
    } else {
      const last = fromResolved.sections[fromResolved.sections.length - 1] as WalkNode;
      anchorLine = last.span.endLine; // line after the last section
      targetIndent = indentOf(lines[last.span.line - 1] ?? "");
    }
  } else {
    assertUnlocked(source, toContainer, "edit");
    const target = resolveBlock(source, toContainer);
    const container = target.node;
    if (!isContainerTarget(container)) {
      throw new Error(`A ${kindOf(container)} cannot hold other blocks — drop the block on a section, column or box instead.`);
    }
    if (
      target.ref.section === fromResolved.ref.section &&
      (fromResolved.ref.path === "self" ||
        target.ref.path === fromResolved.ref.path ||
        target.ref.path.startsWith(`${fromResolved.ref.path}.`))
    ) {
      throw new Error("A block cannot be dropped inside itself. Nothing was moved.");
    }
    if (moving.kind === "Container" && LANDMARK_TAGS.has(moving.tag)) {
      throw new Error(`The ${moving.tag} belongs at the top level of the page, not inside another block. Nothing was moved.`);
    }
    if (container.kind === "Container" && container.tag === "LIST" && !(moving.kind === "Leaf" && moving.tag === "ITEM")) {
      throw new Error("A list can only hold list items. Nothing was moved.");
    }
    if (container.kind === "Tabs" && moving.kind !== "Tab") {
      throw new Error("Tabs can only hold tab panels. Nothing was moved.");
    }
    if (container.kind === "Accordion" && moving.kind !== "AccordionItem") {
      throw new Error("An accordion can only hold its items. Nothing was moved.");
    }
    const children = childList(container);
    // Paths, not object identity: each resolve parses afresh.
    const parentPath =
      fromResolved.ref.path === "self"
        ? null
        : fromResolved.ref.path.split(".").slice(0, -1).join(".") || "self";
    const sameParent =
      parentPath !== null &&
      target.ref.section === fromResolved.ref.section &&
      parentPath === target.ref.path;
    const fromIndex = sameParent
      ? Number(fromResolved.ref.path.split(".").pop())
      : -1;
    const maxIndex = sameParent && fromIndex !== -1 ? children.length - 1 : children.length;
    if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex > maxIndex) {
      throw new RangeError(`Drop position ${toIndex} is out of range: that container has ${children.length} block(s).`);
    }
    const anchorIndex =
      sameParent && fromIndex !== -1 && fromIndex < toIndex ? toIndex + 1 : toIndex;
    const anchorChild = children[anchorIndex];
    if (sameParent && anchorIndex === fromIndex) return source;
    const containerIndent = indentOf(lines[container.span.line - 1] ?? "");
    targetIndent = children.length > 0
      ? indentOf(lines[(children[0] as WalkNode).span.line - 1] ?? "")
      : `${containerIndent}  `;
    anchorLine = anchorChild
      ? blockLineRange(lines, anchorChild).start
      : container.span.endLine - 1; // before the container's END line
  }

  const range = blockLineRange(lines, moving);
  const movingIndent = indentOf(lines[moving.span.line - 1] ?? "");
  const blockLines = reindent(lines.slice(range.start, range.end + 1), movingIndent, targetIndent);
  const rest = [...lines.slice(0, range.start), ...lines.slice(range.end + 1)];
  const removedCount = range.end - range.start + 1;
  const insertAt = anchorLine > range.end ? anchorLine - removedCount : anchorLine;
  rest.splice(Math.max(0, Math.min(insertAt, rest.length)), 0, ...blockLines);
  return rest.join("\n");
}

/* ------------------------------------------------------------------ */
/* Element delete + palette insert into a container                    */
/* ------------------------------------------------------------------ */

/**
 * Delete ONE element inside a block (e.g. the supporting line under
 * a heading) without touching its siblings or the block around it.
 * `path: "self"` deletes the whole section, same as removeBlock.
 * Locked elements (or a locked ancestor section) refuse.
 */
export function removeElement(source: string, address: BlockAddress): string {
  assertUnlocked(source, address, "delete");
  const { node } = resolveBlock(source, address);
  const lines = source.split("\n");
  const range = blockLineRange(lines, node);
  lines.splice(range.start, range.end - range.start + 1);
  return lines.join("\n");
}

/**
 * Insert a Kelik body fragment (a palette block) INSIDE a container
 * element — a Section, Container (DIV), column, … — at child
 * position `toIndex` (default: appended last). This is how palette
 * blocks nest: drag Heading onto a Section and the heading lands
 * inside it, not after it. Refuses non-containers, landmarks, and
 * list/tab/accordion parents that only accept their own item kind.
 */
export function insertFragmentIntoContainer(
  source: string,
  fragmentSource: string,
  toContainer: BlockAddress,
  toIndex?: number,
): string {
  assertUnlocked(source, toContainer, "edit");
  const fragment = uniquifyFragmentIds(fragmentSource, source);
  const { children, diagnostics } = parseBodyFragment(fragment);
  const error = diagnostics.find((d) => d.severity === "error");
  if (error !== undefined) {
    throw new Error(`Block does not parse: ${error.code} ${error.message}`);
  }
  if (children.length === 0) throw new Error("Block is empty: it contains no elements.");
  const target = resolveBlock(source, toContainer);
  const container = target.node;
  if (!isContainerTarget(container)) {
    throw new Error(`A ${kindOf(container)} cannot hold other blocks — drop the block on a section, container or column instead.`);
  }
  for (const child of children) {
    if (child.kind === "Container" && LANDMARK_TAGS.has(child.tag)) {
      throw new Error(`The ${child.tag} belongs at the top level of the page, not inside another block. Nothing was added.`);
    }
    if (container.kind === "Container" && container.tag === "LIST" && !(child.kind === "Leaf" && child.tag === "ITEM")) {
      throw new Error("A list can only hold list items. Nothing was added.");
    }
    if (container.kind === "Tabs" && (child.kind as string) !== "Tab") {
      throw new Error("Tabs can only hold tab panels. Nothing was added.");
    }
    if (container.kind === "Accordion" && (child.kind as string) !== "AccordionItem") {
      throw new Error("An accordion can only hold its items. Nothing was added.");
    }
  }
  const lines = source.split("\n");
  const existing = childList(container);
  const at = Math.max(0, Math.min(toIndex ?? existing.length, existing.length));
  const anchorChild = existing[at];
  const containerIndent = indentOf(lines[container.span.line - 1] ?? "");
  const targetIndent = existing.length > 0
    ? indentOf(lines[(existing[0] as WalkNode).span.line - 1] ?? "")
    : `${containerIndent}    `;
  const anchorLine = anchorChild
    ? blockLineRange(lines, anchorChild).start
    : container.span.endLine - 1; // before the container's END line
  const fragmentLines = fragment.replace(/\n+$/, "").split("\n");
  const fromIndent = indentOf(fragmentLines.find((l) => l.trim() !== "") ?? "");
  lines.splice(anchorLine, 0, ...reindent(fragmentLines, fromIndent, targetIndent));
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Template editing (layout / header / footer / sidebar partials)      */
/* ------------------------------------------------------------------ */

export type TemplateKind = "layout" | "header" | "footer" | "sidebar" | "partial";

/** One editable template found in a project files map. */
export interface TemplateInfo {
  /** Display name: layout name, or the partial's base name. */
  name: string;
  /** Project file path (the map key). */
  file: string;
  kind: TemplateKind;
  source: string;
  /** Files that use it (LAYOUT "name" / INCLUDE "path"). */
  usedBy: string[];
}

/** Project files: path → Kelik source. */
export type ProjectFiles = Record<string, string>;

function baseName(file: string): string {
  return (file.split("/").pop() ?? file).replace(/\.[^.]+$/, "");
}

function templateKindOf(file: string, source: string): { kind: TemplateKind; name: string } | null {
  const layoutMatch = /^\s*LAYOUT\s+"([^"]+)"/m.exec(source);
  const isPage = /^\s*PAGE\s+"/m.test(source);
  if (layoutMatch && !isPage) return { kind: "layout", name: layoutMatch[1] as string };
  if (isPage) return null;
  const base = baseName(file).toLowerCase();
  const inPartials = /(^|\/)partials?\//.test(file) || /(^|\/)layouts?\//.test(file);
  const has = (keyword: string) => new RegExp(`^\\s*${keyword}\\b`, "m").test(source);
  if (base.includes("header") || (inPartials && has("HEADER"))) return { kind: "header", name: baseName(file) };
  if (base.includes("footer") || (inPartials && has("FOOTER"))) return { kind: "footer", name: baseName(file) };
  if (base.includes("sidebar") || (inPartials && has("SIDEBAR"))) return { kind: "sidebar", name: baseName(file) };
  if (inPartials) return { kind: "partial", name: baseName(file) };
  return null;
}

const TEMPLATE_KIND_ORDER: Record<TemplateKind, number> = {
  layout: 0, header: 1, footer: 2, sidebar: 3, partial: 4,
};

/**
 * Find the editable templates in a project: layout files plus
 * header/footer/sidebar and other partials, each with the files
 * that use it. Ordinary pages are not templates.
 */
export function listTemplates(files: ProjectFiles): TemplateInfo[] {
  const entries = Object.entries(files);
  const templates: TemplateInfo[] = [];
  for (const [file, source] of entries) {
    const found = templateKindOf(file, source);
    if (!found) continue;
    const usedBy = entries
      .filter(([other, otherSource]) => {
        if (other === file) return false;
        if (found.kind === "layout") {
          return new RegExp(`^\\s*LAYOUT\\s+"${found.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "m").test(otherSource);
        }
        return [...otherSource.matchAll(/^\s*INCLUDE\s+"([^"]+)"/gm)].some((m) => {
          const included = m[1] as string;
          return included === file || included.endsWith(`/${file}`) || file.endsWith(`/${included}`) || baseName(included) === baseName(file);
        });
      })
      .map(([other]) => other);
    templates.push({ name: found.name, file, kind: found.kind, source, usedBy });
  }
  return templates.sort(
    (a, b) =>
      TEMPLATE_KIND_ORDER[a.kind] - TEMPLATE_KIND_ORDER[b.kind] ||
      a.name.localeCompare(b.name) ||
      a.file.localeCompare(b.file),
  );
}

/** English risk warning to confirm before a template edit saves. */
export function templateEditWarning(template: TemplateInfo): string {
  const label = template.kind === "layout" ? `layout "${template.name}"` : `${template.kind} template "${template.name}"`;
  if (template.usedBy.length === 0) {
    return `No page uses the ${label} yet, so editing it changes nothing live. It will apply to every page that starts using it.`;
  }
  const pages = template.usedBy.length === 1 ? "1 page" : `${template.usedBy.length} pages`;
  return `Editing the ${label} changes it on ${pages} at once (${template.usedBy.join(", ")}). Check every page after saving — a mistake here appears site-wide. This cannot be undone from here, so keep a copy of the current template if you may need it back.`;
}

/** Validation hook: return problem strings, or nothing when clean. */
export type TemplateValidator = (
  source: string,
  template: TemplateInfo,
) => string[] | string | null | undefined | void;

function builtInTemplateProblems(template: TemplateInfo, source: string): string[] {
  const problems: string[] = [];
  if (source.trim() === "") return ["The template is empty."];
  if (template.kind === "layout") {
    const { layout, diagnostics } = parseLayoutFile(source);
    const error = diagnostics.find((d) => d.severity === "error");
    if (!layout || error) {
      problems.push(`The layout does not read as Kelik${error ? `: ${error.message}` : ""}.`);
      return problems;
    }
    const slots = [...source.matchAll(/^\s*SLOT\b/gm)].length;
    if (slots !== 1) {
      problems.push(
        slots === 0
          ? "This layout has no SLOT, so page content would have nowhere to go. Keep exactly one SLOT line where each page's content belongs."
          : "This layout has more than one SLOT. Keep exactly one SLOT line where each page's content belongs.",
      );
    }
    return problems;
  }
  const { diagnostics } = parseBodyFragment(source);
  const error = diagnostics.find((d) => d.severity === "error");
  if (error) problems.push(`The template does not read as Kelik: ${error.message}`);
  return problems;
}

/**
 * Save an edited template back into the project files map
 * (pure: a new map is returned). The edit is refused when the
 * built-in checks or the caller's validation hook report
 * problems. The returned warning is the English risk text to
 * confirm with the owner before saving.
 */
export function applyTemplateEdit(
  files: ProjectFiles,
  nameOrFile: string,
  source: string,
  options: { validate?: TemplateValidator } = {},
): { files: ProjectFiles; template: TemplateInfo; warning: string } {
  const template =
    listTemplates(files).find((t) => t.file === nameOrFile) ??
    listTemplates(files).find((t) => t.name === nameOrFile);
  if (!template) {
    throw new Error(`Template "${nameOrFile}" was not found in this project.`);
  }
  const problems = builtInTemplateProblems(template, source);
  if (options.validate) {
    const extra = options.validate(source, template);
    if (typeof extra === "string" && extra.trim() !== "") problems.push(extra);
    else if (Array.isArray(extra)) problems.push(...extra.filter((p) => p.trim() !== ""));
  }
  if (problems.length > 0) {
    throw new Error(`Template not saved: ${problems.join(" ")}`);
  }
  return {
    files: { ...files, [template.file]: source },
    template: { ...template, source },
    warning: templateEditWarning(template),
  };
}
