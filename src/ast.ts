/**
 * Kelik Abstract Syntax Tree.
 *
 * Every node carries a SourceSpan so later phases (semantic analysis,
 * code generation, editor tooling) can point back at the original source.
 */

import type { SourceSpan } from "./diagnostics.js";

export type { SourceSpan };

/** A `KEY "value"` or `KEY TRUE` property line. */
export interface Prop {
  name: string;
  value: string | boolean;
  span: SourceSpan;
  /**
   * Span of the value token alone (for a string value, the string
   * literal including its quotes). Click-to-Edit (spec 2.1) uses
   * this to map a LINK/BUTTON `TEXT` prop back to its literal.
   */
  valueSpan?: SourceSpan;
}

export interface HeadNode {
  kind: "Head";
  props: Prop[];
  span: SourceSpan;
}

export interface StyleRuleNode {
  kind: "StyleRule";
  /** Element selector, e.g. "BUTTON". */
  selector: string;
  props: Prop[];
  span: SourceSpan;
}

export interface StyleNode {
  kind: "Style";
  /** Global (body) properties. */
  props: Prop[];
  rules: StyleRuleNode[];
  span: SourceSpan;
}

export type LeafTag = "H1" | "H2" | "H3" | "P" | "TEXT" | "ITEM" | "CODE" | "CELL";

/** One coloured segment of a heading (spec 3.1 ACCENT). */
export interface AccentSegment {
  /** Exact substring of the heading text to colour. */
  text: string;
  /** Colour for that substring, e.g. "#1B5FD9". */
  color: string;
  span: SourceSpan;
}

export interface LeafNode {
  kind: "Leaf";
  tag: LeafTag;
  text: string;
  /**
   * Heading accent segments (spec 3.1): substrings of `text` drawn
   * in another colour. Present only on H1/H2/H3 written in block
   * form with ACCENT lines. The plain `text` (mirror, proof,
   * accessibility) never includes the accent markup.
   */
  accents?: AccentSegment[];
  /** CODE block-form window title (spec 3.1), e.g. "page.kelik". */
  codeTitle?: string;
  /** CODE block-form syntax highlighting opt-in (spec 3.1). */
  highlight?: boolean;
  span: SourceSpan;
  /**
   * Span of the leaf's string literal (including quotes), for
   * Click-to-Edit source mapping (spec 2.1). Absent when the
   * string was missing (KL2004 recovery).
   */
  textSpan?: SourceSpan;
}

export type ContainerTag =
  | "HEADER"
  | "NAV"
  | "MAIN"
  | "SECTION"
  | "FOOTER"
  | "DIV"
  | "LIST"
  | "TABLE"
  | "SIDEBAR"
  | "ROW"
  | "COLUMNS"
  | "CAROUSEL"
  | "CALLBAR";

export interface ContainerNode {
  kind: "Container";
  tag: ContainerTag;
  /**
   * Instance style props (spec 3.0): leading STYLE prop lines inside
   * the container (`BACKGROUND "#fff"` before the first child) that
   * style this one instance, overriding the element's STYLE rule.
   */
  props: Prop[];
  children: BodyNode[];
  span: SourceSpan;
}

export type PropBlockKind = "Image" | "Link" | "Button" | "Input" | "Video" | "Slide";

export interface PropBlockNode {
  kind: PropBlockKind;
  props: Prop[];
  /** Inline text form, e.g. BUTTON "Learn More". Null when the block form is used. */
  text: string | null;
  span: SourceSpan;
  /**
   * Span of the inline text's string literal (including quotes),
   * for Click-to-Edit source mapping (spec 2.1). Block-form text
   * lives on the `TEXT` prop's `valueSpan` instead.
   */
  textSpan?: SourceSpan;
}

export interface FormNode {
  kind: "Form";
  title: string | null;
  children: BodyNode[];
  span: SourceSpan;
}

/** ACCOUNT block (spec 3.3): page-level login declaration for Kelik Data. */
export interface AccountNode {
  kind: "Account";
  props: Prop[];
  span: SourceSpan;
}

/** One FIELD line of a DATA table (spec 3.3). */
export interface DataFieldNode {
  /** Field name as written (semantic analysis validates the slug). */
  name: string;
  /** Field type as written, uppercase (TEXT/EMAIL/PASSWORD/NUMBER/TEL/DATE). */
  type: string;
  /** PRIVATE: values are AES-GCM-encrypted client-side before storage. */
  private: boolean;
  /** REQUIRED: the generated form requires a value. */
  required: boolean;
  span: SourceSpan;
  /** Span of the name string literal (for diagnostics/fixes). */
  nameSpan?: SourceSpan;
}

/** DATA block (spec 3.3): a GitHub-backed table declaration. */
export interface DataNode {
  kind: "Data";
  /** Table name from `DATA "orders"`. */
  name: string;
  /** Repository from the inline GITHUB or a GITHUB prop line (null when absent). */
  repo: string | null;
  /** Span of the repo string literal, when present. */
  repoSpan?: SourceSpan;
  /** REPO / SUBMIT prop lines (GITHUB prop lines are folded into `repo`). */
  props: Prop[];
  fields: DataFieldNode[];
  span: SourceSpan;
}

/** DATATABLE / DATAFORM body nodes (spec 3.3): views bound to a DATA table. */
export interface DataViewNode {
  kind: "DataTable" | "DataForm";
  /** Table name from `DATATABLE "orders"`. */
  table: string;
  props: Prop[];
  span: SourceSpan;
}

export type BodyNode = LeafNode | ContainerNode | PropBlockNode | FormNode | PluginNode | DataViewNode;

/**
 * A plugin-provided command, written `plugin:NAME` in source.
 * Parsed generically; validated and rendered through the plugin registry.
 */
export interface PluginNode {
  kind: "Plugin";
  /** Namespaced command name, e.g. "plugin:TESTIMONIAL". */
  name: string;
  /** Inline text form, e.g. plugin:BADGE "New". Null when the block form is used. */
  text: string | null;
  props: Prop[];
  children: BodyNode[];
  span: SourceSpan;
}

export interface BodyNode_ {
  kind: "Body";
  children: BodyNode[];
  span: SourceSpan;
}

export interface ScriptNode {
  kind: "Script";
  /** Raw script lines, reserved for future use; v1.0 does not execute them. */
  lines: string[];
  span: SourceSpan;
}

export interface PageNode {
  kind: "Page";
  name: string | null;
  head: HeadNode | null;
  style: StyleNode | null;
  body: BodyNode_ | null;
  script: ScriptNode | null;
  /** ACCOUNT block (spec 3.3), null when the page has no data login. */
  account: AccountNode | null;
  /** DATA table declarations (spec 3.3), in source order. */
  data: DataNode[];
  span: SourceSpan;
}

export interface ProgramNode {
  kind: "Program";
  /** Language spec version this AST conforms to, e.g. "1.2". */
  specVersion: string;
  /** Version declared by a `// kelik: X.Y` header comment, if present. */
  declaredVersion: string | null;
  page: PageNode | null;
  span: SourceSpan;
}

/** Look up a property by name (first occurrence wins). */
export function getProp(props: Prop[], name: string): Prop | undefined {
  return props.find((p) => p.name === name);
}

/** Walk every body node depth-first. */
export function walkBody(nodes: BodyNode[], visit: (node: BodyNode) => void): void {
  for (const node of nodes) {
    visit(node);
    if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin") {
      walkBody(node.children, visit);
    }
  }
}
