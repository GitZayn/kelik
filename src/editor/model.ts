/**
 * Kelik Client Editor — site model (spec 3.11, docs/EDITOR.md).
 *
 * Builds the client-facing editing model for one Kelik project from
 * its source files: pages with their editable texts and images
 * (addressed by section index + text path, the Studio scheme plus
 * USE-component values), DATA tables with their RECORD rows, design
 * tokens (brand colours) and BUSINESS settings.
 *
 * Everything here is pure and browser-safe: it works on source
 * strings supplied by a FileProvider, never on the filesystem
 * directly, so the same code runs in the localhost server, the
 * live (GitHub-backed) API function and the tests.
 *
 * Security invariant: the model only ever *reads* source through
 * the parser. Edits (edits.ts) mutate the AST and re-print; client
 * values are never concatenated into source text.
 */

import { parse } from "../parser.js";
import type {
  AccordionItemNode,
  BodyNode,
  DataNode,
  PageNode,
  ProgramNode,
  Prop,
  TabNode,
} from "../ast.js";
import type { KelikProject } from "../project.js";

/** Reads project files by project-relative path. */
export interface FileProvider {
  read(relPath: string): string | null;
  list?(prefix: string): string[];
}

/**
 * A provider that serves `overlay` contents first, then falls
 * back to `base` (spec 3.13: generated blog sources, theme
 * previews). Paths are normalised the same way stores do.
 */
export function overlayProvider(base: FileProvider, overlay: Record<string, string>): FileProvider {
  return {
    read: (relPath) => {
      const rel = relPath.replace(/\\/g, "/").replace(/^\.\//, "");
      return overlay[rel] ?? base.read(relPath);
    },
    list: (prefix) => {
      const fromBase = base.list ? base.list(prefix) : [];
      const fromOverlay = Object.keys(overlay).filter(
        (p) => prefix === "" || p.startsWith(`${prefix}/`),
      );
      return [...new Set([...fromBase, ...fromOverlay])];
    },
  };
}

/** One editable text or prop value inside a page section. */
export interface Editable {
  /** Section index among the page BODY children. */
  section: number;
  /** `<nodePath>#<field>` — field is `text`, `prop:NAME` or `use:NAME`. */
  path: string;
  /** Node kind for UI labelling (H1, P, IMAGE, USE, …). */
  kind: string;
  /** Current value. */
  text: string;
  /** True when this editable is an image SOURCE (rendered as <img>). */
  isImage?: boolean;
  /** For images: the ALT editable path on the same node, when present. */
  altPath?: string;
  /** For images: current ALT text. */
  alt?: string;
}

export interface PageModel {
  /** Project-relative source file, e.g. "src/index.kelik". */
  file: string;
  /** Public path, e.g. "index.html". */
  path: string;
  label: string;
  /** Page <title> / PAGE name for display. */
  title: string;
  editables: Editable[];
  /** Section labels in order (for the "page text" list grouping). */
  sections: { index: number; kind: string; label: string }[];
  /** True when the page source failed to parse (editables empty). */
  parseError: string | null;
}

export interface DataFieldModel {
  name: string;
  type: string;
  required: boolean;
  choices?: string[];
}

export interface DataTableModel {
  /** Page file declaring the table. */
  file: string;
  name: string;
  backend: string;
  fields: DataFieldModel[];
  /** RECORD rows: field name → value (string form; BOOL as "TRUE"/"FALSE"). */
  records: Record<string, string>[];
}

export interface BusinessModel {
  /** Page file whose BUSINESS block is edited (first page that has one). */
  file: string | null;
  /** Prop name → value (NAME, PHONE, EMAIL, HOURS, AREA, URL, TYPE, …). */
  props: Record<string, string>;
}

export interface SiteModel {
  name: string;
  pages: PageModel[];
  tables: DataTableModel[];
  /** Design tokens from kelik.json (brand colours live here). */
  tokens: Record<string, string>;
  business: BusinessModel;
}

/* ------------------------------------------------------------------ */
/* AST walking (mirrors studio-core's path scheme, extended)           */
/* ------------------------------------------------------------------ */

/** Nodes reachable in an editor walk (tabs/items are not BodyNodes). */
export type WalkNode = BodyNode | TabNode | AccordionItemNode;

export function childList(node: WalkNode): WalkNode[] {
  switch (node.kind) {
    case "Container":
    case "Form":
    case "Plugin":
    case "Modal":
    case "Tab":
    case "AccordionItem":
    case "Use":
      return (node as { children: BodyNode[] }).children;
    case "Tabs":
      return node.tabs;
    case "Accordion":
      return node.items;
    default:
      return [];
  }
}

export function bodyChildren(ast: ProgramNode): BodyNode[] {
  const page = ast.page as PageNode | null;
  if (page === null || page.body === null) return [];
  return page.body.children;
}

export function resolveNodePath(section: BodyNode, nodePath: string): WalkNode {
  if (nodePath === "self" || nodePath === "") return section;
  let current: WalkNode = section;
  for (const part of nodePath.split(".")) {
    const index = Number(part);
    const next: WalkNode | undefined = childList(current)[index];
    if (next === undefined || !Number.isInteger(index) || index < 0) {
      throw new Error(`Path "${nodePath}" does not resolve inside this section`);
    }
    current = next;
  }
  return current;
}

function propString(props: Prop[] | undefined, name: string): string | null {
  if (!props) return null;
  const prop = props.find((p) => p.name === name);
  return prop !== undefined && typeof prop.value === "string" ? prop.value : null;
}

/** String props the client editor exposes on prop-block nodes. */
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

function kindOf(node: WalkNode): string {
  switch (node.kind) {
    case "Leaf":
    case "Container":
      return node.tag;
    default:
      return node.kind.toUpperCase();
  }
}

function collectEditables(
  node: WalkNode,
  section: number,
  nodePath: string,
  out: Editable[],
): void {
  const push = (field: string, text: string | null, extra?: Partial<Editable>): void => {
    if (text !== null) {
      out.push({ section, path: `${nodePath}#${field}`, kind: kindOf(node), text, ...extra });
    }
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
    case "Use": {
      // Component instance values are client content (headings, prices…).
      for (const value of node.values) {
        if (typeof value.value === "string") push(`use:${value.name}`, value.value);
      }
      break;
    }
    case "Image": {
      const src = propString(node.props, "SOURCE");
      const alt = propString(node.props, "ALT");
      if (src !== null) {
        push("prop:SOURCE", src, {
          isImage: true,
          altPath: `${nodePath}#prop:ALT`,
          alt: alt ?? "",
        });
      }
      // ALT is edited through the image editor, not as a loose text.
      break;
    }
    case "Link":
    case "Button":
    case "Input":
    case "Video":
    case "Slide": {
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
    collectEditables(child, section, nodePath === "self" ? String(i) : `${nodePath}.${i}`, out);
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

/* ------------------------------------------------------------------ */
/* Model building                                                      */
/* ------------------------------------------------------------------ */

export function pageModel(file: string, path: string, label: string, source: string): PageModel {
  const { ast, diagnostics } = parse(source);
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (ast === null || ast.page === null || errors.length > 0) {
    return {
      file,
      path,
      label,
      title: label,
      editables: [],
      sections: [],
      parseError: errors[0]?.message ?? "This page could not be read.",
    };
  }
  const editables: Editable[] = [];
  const sections: PageModel["sections"] = [];
  bodyChildren(ast).forEach((section, index) => {
    collectEditables(section, index, "self", editables);
    sections.push({
      index,
      kind: kindOf(section),
      label: firstHeading(section) ?? kindOf(section),
    });
  });
  const title =
    (ast.page.head ? propString(ast.page.head.props, "TITLE") : null) ?? ast.page.name ?? label;
  return { file, path, label, title, editables, sections, parseError: null };
}

export function tableModel(file: string, table: DataNode): DataTableModel {
  return {
    file,
    name: table.name,
    backend: table.backend,
    fields: table.fields.map((f) => ({
      name: f.name,
      type: f.type,
      required: f.required,
      ...(f.choices ? { choices: f.choices } : {}),
    })),
    records: table.records.map((record) => {
      const row: Record<string, string> = {};
      for (const value of record.values) {
        row[value.name] = typeof value.value === "boolean" ? (value.value ? "TRUE" : "FALSE") : value.value;
      }
      return row;
    }),
  };
}

/** Build the full site model for a project. */
export function buildSiteModel(project: KelikProject, files: FileProvider): SiteModel {
  const pageEntries =
    project.pages.length > 0
      ? project.pages
      : [{ file: project.entry, path: project.entry.replace(/\.kelik$/i, ".html"), label: "Home" }];

  const pages: PageModel[] = [];
  const tables: DataTableModel[] = [];
  let business: BusinessModel = { file: null, props: {} };

  for (const entry of pageEntries) {
    const source = files.read(entry.file) ?? "";
    pages.push(pageModel(entry.file, entry.path, entry.label, source));
    const { ast } = parse(source);
    if (ast?.page) {
      for (const table of ast.page.data) tables.push(tableModel(entry.file, table));
      if (business.file === null && ast.page.business !== null) {
        const props: Record<string, string> = {};
        for (const prop of ast.page.business.props) {
          if (typeof prop.value === "string") props[prop.name] = prop.value;
        }
        business = { file: entry.file, props };
      }
    }
  }

  return { name: project.name, pages, tables, tokens: { ...project.tokens }, business };
}
