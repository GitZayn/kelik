/**
 * Kelik source printer: AST → canonical Kelik source.
 *
 * Canonical form: a `// kelik: 2.0` header line, uppercase keywords,
 * one command per line, 2-space indentation per nesting level, named
 * END lines (`END HEAD`, `END SECTION`, ...), and escaped strings.
 *
 * ROUND-TRIP CONTRACT: `parse(print(ast))` yields an AST equal to
 * `ast` after both sides pass through `canonicalize()` (which strips
 * spans and normalizes the two representation choices that have more
 * than one source spelling):
 *
 *  1. Button/plugin text. `BUTTON "Label"` (inline, `text` set, no
 *     props) and the block form with a `TEXT "Label"` prop mean the
 *     same thing but parse to different shapes. The printer emits the
 *     inline form when `text` is set and there are no props, and the
 *     block form (TEXT prop first) when both text and props exist.
 *     `canonicalize()` folds a TEXT prop back into `text` for Button
 *     nodes, so both spellings compare equal. Plugin text follows
 *     the same idea, except it prints as a leading TEXT leaf child
 *     (plugin props cannot be named TEXT) and an empty plugin text
 *     folds to null.
 *  2. Declared version. The printer always emits the `// kelik: 2.0`
 *     header, so a reparse reports `declaredVersion: "1.2"` even when
 *     the original source declared nothing. `canonicalize()` sets
 *     `declaredVersion` to the spec version on both sides.
 */

import type {
  BodyNode,
  PageNode,
  ProgramNode,
  Prop,
  PropBlockKind,
  PropBlockNode,
} from "./ast.js";
import { SPEC_VERSION } from "./grammar.js";

const PROP_BLOCK_NAMES: Record<PropBlockKind, string> = {
  Image: "IMAGE",
  Link: "LINK",
  Button: "BUTTON",
  Input: "INPUT",
  Video: "VIDEO",
  Slide: "SLIDE",
};

/** Escape a string for inclusion in a quoted Kelik string. */
function escapeString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

function quoted(value: string): string {
  return `"${escapeString(value)}"`;
}

function indent(level: number): string {
  return "  ".repeat(level);
}

function printProp(prop: Prop, level: number): string {
  const value = typeof prop.value === "boolean" ? (prop.value ? "TRUE" : "FALSE") : quoted(prop.value);
  return `${indent(level)}${prop.name} ${value}`;
}

function printProps(props: Prop[], level: number, out: string[]): void {
  for (const prop of props) out.push(printProp(prop, level));
}

/**
 * Print a prop block (IMAGE/LINK/BUTTON/INPUT/VIDEO). Inline text is
 * used only for BUTTON with text and no props — the one inline form
 * the parser accepts. Text alongside props becomes a TEXT prop.
 */
function printPropBlock(node: PropBlockNode, level: number, out: string[]): void {
  const name = PROP_BLOCK_NAMES[node.kind];
  if (node.kind === "Button" && node.text !== null && node.props.length === 0) {
    out.push(`${indent(level)}BUTTON ${quoted(node.text)}`);
    return;
  }
  out.push(`${indent(level)}${name}`);
  if (node.text !== null) {
    out.push(`${indent(level + 1)}TEXT ${quoted(node.text)}`);
  }
  printProps(node.props, level + 1, out);
  out.push(`${indent(level)}END ${name}`);
}

function printBodyNode(node: BodyNode, level: number, out: string[]): void {
  switch (node.kind) {
    case "Leaf": {
      if (node.tag === "CODE" && (node.codeTitle !== undefined || node.highlight)) {
        out.push(`${indent(level)}CODE`);
        if (node.codeTitle !== undefined) out.push(`${indent(level + 1)}TITLE ${quoted(node.codeTitle)}`);
        if (node.highlight) out.push(`${indent(level + 1)}HIGHLIGHT TRUE`);
        out.push(`${indent(level + 1)}TEXT ${quoted(node.text)}`);
        out.push(`${indent(level)}END CODE`);
        return;
      }
      if (node.accents && node.accents.length > 0) {
        out.push(`${indent(level)}${node.tag}`);
        out.push(`${indent(level + 1)}TEXT ${quoted(node.text)}`);
        for (const accent of node.accents) {
          out.push(`${indent(level + 1)}ACCENT ${quoted(accent.text)} ${quoted(accent.color)}`);
        }
        out.push(`${indent(level)}END ${node.tag}`);
        return;
      }
      out.push(`${indent(level)}${node.tag} ${quoted(node.text)}`);
      return;
    }
    case "Container": {
      out.push(`${indent(level)}${node.tag}`);
      printProps(node.props ?? [], level + 1, out);
      for (const child of node.children) printBodyNode(child, level + 1, out);
      out.push(`${indent(level)}END ${node.tag}`);
      return;
    }
    case "Form": {
      out.push(
        node.title === null
          ? `${indent(level)}FORM`
          : `${indent(level)}FORM ${quoted(node.title)}`,
      );
      for (const child of node.children) printBodyNode(child, level + 1, out);
      out.push(`${indent(level)}END FORM`);
      return;
    }
    case "Plugin": {
      if (node.props.length === 0 && node.children.length === 0) {
        // Inline form. A null text prints as "" so the line reparses
        // as a leaf even when the command is registered as kind
        // "leaf" (a bare block opener would swallow the next END);
        // canonicalize() folds "" back to null.
        out.push(`${indent(level)}${node.name} ${quoted(node.text ?? "")}`);
        return;
      }
      out.push(`${indent(level)}${node.name}`);
      if (node.text !== null) {
        // Plugin props cannot be named TEXT (the parser reads a TEXT
        // line inside a plugin block as a leaf child), so text is
        // printed as a leading TEXT child; canonicalize() folds it
        // back into `text`.
        out.push(`${indent(level + 1)}TEXT ${quoted(node.text)}`);
      }
      printProps(node.props, level + 1, out);
      for (const child of node.children) printBodyNode(child, level + 1, out);
      out.push(`${indent(level)}END`);
      return;
    }
    case "DataTable":
    case "DataForm": {
      const name = node.kind === "DataTable" ? "DATATABLE" : "DATAFORM";
      if (node.props.length === 0) {
        out.push(`${indent(level)}${name} ${quoted(node.table)}`);
        return;
      }
      out.push(`${indent(level)}${name} ${quoted(node.table)}`);
      printProps(node.props, level + 1, out);
      out.push(`${indent(level)}END ${name}`);
      return;
    }
    default: {
      printPropBlock(node, level, out);
    }
  }
}

function printPage(page: PageNode, out: string[]): void {
  out.push(page.name === null ? "PAGE" : `PAGE ${quoted(page.name)}`);

  if (page.head !== null) {
    out.push(`${indent(1)}HEAD`);
    printProps(page.head.props, 2, out);
    out.push(`${indent(1)}END HEAD`);
  }

  if (page.style !== null) {
    out.push(`${indent(1)}STYLE`);
    printProps(page.style.props, 2, out);
    for (const rule of page.style.rules) {
      out.push(`${indent(2)}${rule.selector}`);
      printProps(rule.props, 3, out);
      out.push(`${indent(2)}END ${rule.selector}`);
    }
    out.push(`${indent(1)}END STYLE`);
  }

  if (page.account !== null) {
    out.push(`${indent(1)}ACCOUNT`);
    printProps(page.account.props, 2, out);
    out.push(`${indent(1)}END ACCOUNT`);
  }

  for (const table of page.data) {
    const repoPart = table.repo === null ? "" : ` GITHUB ${quoted(table.repo)}`;
    out.push(`${indent(1)}DATA ${quoted(table.name)}${repoPart}`);
    for (const field of table.fields) {
      const flags = `${field.private ? " PRIVATE" : ""}${field.required ? " REQUIRED" : ""}`;
      out.push(`${indent(2)}FIELD ${quoted(field.name)} ${field.type}${flags}`);
    }
    // The repository prints inline on the DATA line; a GITHUB prop
    // line would only duplicate it.
    printProps(table.props.filter((p) => p.name !== "GITHUB"), 2, out);
    out.push(`${indent(1)}END DATA`);
  }

  if (page.body !== null) {
    out.push(`${indent(1)}BODY`);
    for (const child of page.body.children) printBodyNode(child, 2, out);
    out.push(`${indent(1)}END BODY`);
  }

  if (page.script !== null) {
    out.push(`${indent(1)}SCRIPT`);
    for (const line of page.script.lines) {
      out.push(line === "" ? "" : `${indent(2)}${line}`);
    }
    out.push(`${indent(1)}END SCRIPT`);
  }

  out.push("END PAGE");
}

/** Render an AST as canonical Kelik source. */
export function print(ast: ProgramNode): string {
  const out: string[] = [`// kelik: ${SPEC_VERSION}`];
  if (ast.page !== null) printPage(ast.page, out);
  return `${out.join("\n")}\n`;
}

// --------------------------------------------------------------------
// Canonicalization for round-trip equality
// --------------------------------------------------------------------

/** Deep-clone a value with every `span` field removed. */
function stripSpans(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSpans);
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === "span" || key === "textSpan" || key === "valueSpan" || key === "nameSpan" || key === "repoSpan") continue;
      out[key] = stripSpans(entry);
    }
    return out;
  }
  return value;
}

interface TextBearing {
  text: string | null;
  props: Prop[];
}

/**
 * Fold a TEXT prop into `text` (Button and Plugin nodes only — the
 * two node kinds with an inline text form). A node that already has
 * text keeps it and drops a duplicate TEXT prop.
 */
function foldTextProp(node: TextBearing): void {
  const index = node.props.findIndex((p) => p.name === "TEXT");
  if (index === -1) return;
  const [textProp] = node.props.splice(index, 1);
  if (node.text === null && typeof textProp?.value === "string") {
    node.text = textProp.value;
  }
}

function canonicalizeBody(nodes: BodyNode[]): void {
  for (const node of nodes) {
    if (node.kind === "Button") foldTextProp(node);
    if (node.kind === "Plugin") {
      // Plugin text prints as a leading TEXT leaf child (plugin props
      // cannot be named TEXT); fold it back. Empty inline text folds
      // to null, matching a bare leaf-kind plugin command.
      const first = node.children[0];
      if (node.text === null && first?.kind === "Leaf" && first.tag === "TEXT") {
        node.text = first.text;
        node.children.shift();
      }
      if (node.text === "") node.text = null;
    }
    if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin") {
      canonicalizeBody(node.children);
    }
  }
}

/**
 * Normalize an AST for round-trip comparison: returns a deep clone
 * with spans stripped, Button/Plugin TEXT props folded into `text`,
 * and `declaredVersion` set to the spec version (the printer always
 * emits the version header). `parse(print(ast))` canonicalized
 * deep-equals `canonicalize(ast)`.
 */
export function canonicalize(ast: ProgramNode): unknown {
  const clone = JSON.parse(JSON.stringify(ast)) as ProgramNode;
  clone.declaredVersion = clone.specVersion;
  if (clone.page?.body) canonicalizeBody(clone.page.body.children);
  // DATA (spec 3.3): the repository prints inline on the DATA line,
  // so fold a GITHUB prop into `repo` and drop the prop.
  for (const table of clone.page?.data ?? []) {
    const github = table.props.find((p) => p.name === "GITHUB");
    if (table.repo === null && github && typeof github.value === "string") {
      table.repo = github.value;
    }
    table.props = table.props.filter((p) => p.name !== "GITHUB");
    delete table.repoSpan;
  }
  return stripSpans(clone);
}
