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

export interface LeafNode {
  kind: "Leaf";
  tag: LeafTag;
  text: string;
  span: SourceSpan;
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
  | "ROW";

export interface ContainerNode {
  kind: "Container";
  tag: ContainerTag;
  children: BodyNode[];
  span: SourceSpan;
}

export type PropBlockKind = "Image" | "Link" | "Button" | "Input" | "Video";

export interface PropBlockNode {
  kind: PropBlockKind;
  props: Prop[];
  /** Inline text form, e.g. BUTTON "Learn More". Null when the block form is used. */
  text: string | null;
  span: SourceSpan;
}

export interface FormNode {
  kind: "Form";
  title: string | null;
  children: BodyNode[];
  span: SourceSpan;
}

export type BodyNode = LeafNode | ContainerNode | PropBlockNode | FormNode | PluginNode;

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
  span: SourceSpan;
}

export interface ProgramNode {
  kind: "Program";
  /** Language spec version this AST conforms to, e.g. "1.1". */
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
