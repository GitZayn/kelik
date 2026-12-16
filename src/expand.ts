/**
 * Multi-page expansion (spec 3.5): INCLUDE partials, LAYOUT merge,
 * PAGES navigation generation, design-token resolution and form
 * key injection.
 *
 * This phase runs between parsing and semantic analysis. It is the
 * only phase that touches other files, and it does so through
 * resolver callbacks supplied by the caller (the CLI reads from
 * disk; tests supply in-memory maps; the pure compile() API with
 * no resolvers reports KL3038/KL3039 for INCLUDE/LAYOUT use).
 *
 * Nodes that arrive from partials or layout files keep their own
 * spans, tagged with `span.file`, so diagnostics name the right
 * file and Click-to-Edit can skip foreign text.
 */

import { error, warning, type Diagnostic, type SourceSpan } from "./diagnostics.js";
import {
  getProp,
  walkBody,
  type BodyNode,
  type ComponentNode,
  type FontNode,
  type HeadNode,
  type LayoutNode,
  type PageNode,
  type ProgramNode,
  type Prop,
  type PropBlockNode,
  type StyleNode,
  type StylesNode,
  type UseNode,
} from "./ast.js";
import { parseBodyFragment, parseLayoutFile } from "./parser.js";
import type { PluginRegistry } from "./plugins.js";

/** A resolved external file: its source text and display name. */
export interface ResolvedFile {
  source: string;
  /** File identity used for span tagging and cycle detection. */
  file: string;
}

/** Resolve an INCLUDE path relative to the including file. */
export type IncludeResolver = (
  path: string,
  fromFile: string | undefined,
) => ResolvedFile | null;

/** Resolve a LAYOUT name to its layout file. */
export type LayoutResolver = (name: string) => ResolvedFile | null;

/** One entry of the project page list (kelik.json "pages"). */
export interface ProjectPage {
  /** Source file, e.g. "lessons.kelik". */
  file: string;
  /** Public path, e.g. "lessons.html" or "/lessons". */
  path: string;
  /** Navigation label, e.g. "Lessons". */
  label: string;
}

export interface ExpandOptions {
  resolveInclude?: IncludeResolver;
  resolveLayout?: LayoutResolver;
  /**
   * Site chrome (Zain, 2026-12-13): the website's one shared
   * layout — its header and footer are defined once and applied
   * automatically to EVERY page (pages, posts, archive, single,
   * 404, search, shop) that does not name its own LAYOUT. A page
   * hides the shared header/footer only explicitly, with
   * LAYOUT "none". Null/absent = no shared layout in this project.
   */
  defaultLayout?: string | null;
  /** Design tokens by name (kelik.json "tokens"). */
  tokens?: Record<string, string>;
  /** Project class library (spec 3.4, kelik.json "styles" file), merged under layout/page classes. */
  projectStyles?: StylesNode | null;
  /** Project page list for PAGES expansion and nav ACTIVE marking. */
  pages?: ProjectPage[];
  /** Public path of the page being compiled, e.g. "lessons.html". */
  pagePath?: string;
  /** Project-relative source file of the page, e.g. "src/index.kelik" — INCLUDE resolves relative to its folder. */
  sourceFile?: string;
  /** Web3Forms access key from kelik.json "forms" (never a secret). */
  web3formsKey?: string;
  /**
   * Installed registry components (spec 3.10): COMPONENT
   * declarations loaded from the project's components/ directory.
   * A page COMPONENT with the same name overrides the installed
   * one (with a KL3070 warning); installed components never warn
   * when unused — they are a library, not page content.
   */
  externalComponents?: ComponentNode[];
  /** Diagnostics from loading externalComponents (parse errors etc.). */
  externalComponentDiagnostics?: Diagnostic[];
}

/**
 * Pick the website's one shared layout: "main" when present,
 * otherwise the first declared layout, otherwise a layouts/main.kelik
 * file that exists even without a kelik.json entry.
 */
export function defaultLayoutName(
  layouts: Record<string, string>,
  mainLayoutFileExists = false,
): string | null {
  if (layouts["main"]) return "main";
  const names = Object.keys(layouts);
  if (names.length > 0) return names[0] as string;
  return mainLayoutFileExists ? "main" : null;
}

const MAX_INCLUDE_DEPTH = 16;
const MAX_COMPONENT_DEPTH = 16;

/** Deep-clone an AST fragment (spans are plain data, JSON-safe). */
function cloneNodes<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Small Levenshtein-based suggestion for KL3070/KL3071 fixes. */
function suggestName(name: string, candidates: string[]): string | null {
  let best: string | null = null;
  let bestScore = Infinity;
  for (const candidate of candidates) {
    const a = name.toLowerCase();
    const b = candidate.toLowerCase();
    const rows = a.length + 1;
    const cols = b.length + 1;
    const dist: number[][] = Array.from({ length: rows }, (_, i) =>
      Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
    );
    for (let i = 1; i < rows; i++) {
      for (let j = 1; j < cols; j++) {
        dist[i]![j] = Math.min(
          dist[i - 1]![j]! + 1,
          dist[i]![j - 1]! + 1,
          dist[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
        );
      }
    }
    const score = dist[a.length]![b.length]!;
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return bestScore <= Math.max(2, Math.floor(name.length / 3)) ? best : null;
}

/**
 * Expand USE nodes (spec 3.8) against the page's COMPONENT
 * declarations: clone the template, substitute {{prop}}
 * placeholders, splice slot children, recurse. `stack` holds
 * component names currently being expanded (cycle detection).
 */
function expandComponents(
  nodes: BodyNode[],
  components: Map<string, ComponentNode>,
  options: ExpandOptions,
  registry: PluginRegistry | undefined,
  diagnostics: Diagnostic[],
  stack: string[],
): BodyNode[] {
  const out: BodyNode[] = [];
  for (const node of nodes) {
    if (node.kind === "Use") {
      out.push(...expandOneUse(node, components, options, registry, diagnostics, stack));
      continue;
    }
    if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin" || node.kind === "Modal" || node.kind === "FormStep" || node.kind === "Consent") {
      node.children = expandComponents(node.children, components, options, registry, diagnostics, stack);
    } else if (node.kind === "Tabs") {
      for (const tab of node.tabs) {
        tab.children = expandComponents(tab.children, components, options, registry, diagnostics, stack);
      }
    } else if (node.kind === "Accordion") {
      for (const item of node.items) {
        item.children = expandComponents(item.children, components, options, registry, diagnostics, stack);
      }
    } else if (node.kind === "Steps") {
      for (const item of node.items) {
        item.children = expandComponents(item.children, components, options, registry, diagnostics, stack);
      }
    }
    out.push(node);
  }
  return out;
}

function expandOneUse(
  node: UseNode,
  components: Map<string, ComponentNode>,
  options: ExpandOptions,
  registry: PluginRegistry | undefined,
  diagnostics: Diagnostic[],
  stack: string[],
): BodyNode[] {
  const component = components.get(node.component);
  if (component === undefined && node.origin?.command === "EXTENSION") {
    diagnostics.push(
      warning(
        "KL3178",
        `EXTENSION "${node.component}" is not installed yet: install the extension that provides the "${node.component}" component, or declare COMPONENT "${node.component}" on this page. A placeholder is rendered until then.`,
        node.nameSpan ?? node.span,
      ),
    );
    return [placeholderLeaf(`Extension component "${node.component}" will appear here once it is installed.`, node.span)];
  }
  if (component === undefined) {
    const suggestion = suggestName(node.component, [...components.keys()]);
    const diag = error(
      "KL3070",
      suggestion
        ? `Unknown component "${node.component}" in USE: did you mean "${suggestion}"? Components are declared with COMPONENT "${suggestion}" … END COMPONENT`
        : `Unknown component "${node.component}" in USE: no COMPONENT "${node.component}" is declared on this page or installed in the project (install one with kelik add, or declare COMPONENT "${node.component}" … END COMPONENT)`,
      node.nameSpan ?? node.span,
    );
    if (suggestion && node.nameSpan) {
      diag.fix = {
        description: `Use "${suggestion}" instead`,
        edits: [
          {
            line: node.nameSpan.line,
            column: node.nameSpan.column,
            endLine: node.nameSpan.endLine,
            endColumn: node.nameSpan.endColumn,
            newText: `"${suggestion}"`,
          },
        ],
      };
    }
    diagnostics.push(diag);
    return [];
  }
  if (stack.includes(node.component) || stack.length >= MAX_COMPONENT_DEPTH) {
    diagnostics.push(
      error(
        "KL3072",
        `Component expansion cycle or nesting deeper than ${MAX_COMPONENT_DEPTH}: ${[...stack, node.component].join(" → ")} — a component cannot (indirectly) USE itself`,
        node.nameSpan ?? node.span,
      ),
    );
    return [];
  }

  // Resolve prop values: USE values win, then PROP defaults.
  const declared = new Map(component.props.map((p) => [p.name.toLowerCase(), p]));
  const values = new Map<string, string>();
  for (const prop of component.props) {
    if (prop.defaultValue !== null) values.set(prop.name.toLowerCase(), prop.defaultValue);
  }
  for (const value of node.values) {
    const key = value.name.toLowerCase();
    if (!declared.has(key)) {
      const suggestion = suggestName(key, [...declared.keys()]);
      const diag = error(
        "KL3071",
        suggestion
          ? `USE "${node.component}" sets unknown prop "${value.name}": did you mean "${suggestion}"? Declared props: ${[...declared.keys()].join(", ") || "(none)"}`
          : `USE "${node.component}" sets unknown prop "${value.name}": COMPONENT "${node.component}" declares ${[...declared.keys()].join(", ") || "no props"}`,
        value.span,
      );
      if (suggestion) {
        diag.fix = {
          description: `Rename prop to "${suggestion}"`,
          edits: [
            {
              line: value.span.line,
              column: value.span.column,
              endLine: value.span.line,
              endColumn: value.span.column + value.name.length,
              newText: suggestion,
            },
          ],
        };
      }
      diagnostics.push(diag);
      continue;
    }
    values.set(key, typeof value.value === "boolean" ? (value.value ? "TRUE" : "FALSE") : value.value);
  }
  for (const prop of component.props) {
    if (prop.required && !values.has(prop.name.toLowerCase())) {
      diagnostics.push(
        error(
          "KL3071",
          `USE "${node.component}" is missing required prop "${prop.name}": add a line \`${prop.name} "…"\` inside the USE block`,
          node.nameSpan ?? node.span,
        ),
      );
    }
  }

  // Clone the template, expand INCLUDEs inside it, substitute
  // placeholders, then splice the slot children.
  let template = cloneNodes(component.body);
  template = expandIncludes(template, options, registry, diagnostics, [], undefined);
  substituteProps(template, values, component, node, diagnostics);

  const slotState = { slots: 0 };
  const expandedChildren = expandComponents(
    cloneNodes(node.children),
    components,
    options,
    registry,
    diagnostics,
    stack,
  );
  const filled = fillComponentSlot(template, expandedChildren, slotState);
  if (slotState.slots > 1) {
    diagnostics.push(
      error(
        "KL3072",
        `COMPONENT "${component.name}" has ${slotState.slots} SLOTs: exactly one SLOT is allowed (the first was used)`,
        component.nameSpan ?? component.span,
      ),
    );
  }
  if (slotState.slots === 0 && node.children.length > 0) {
    diagnostics.push(
      error(
        "KL3072",
        `USE "${node.component}" provides slot content but COMPONENT "${component.name}" has no SLOT to receive it: add SLOT "content" to the component template or remove the children`,
        node.nameSpan ?? node.span,
      ),
    );
  }
  return expandComponents(filled, components, options, registry, diagnostics, [...stack, node.component]);
}

/** Replace {{prop}} placeholders in template text/prop values. */
function substituteProps(
  nodes: BodyNode[],
  values: Map<string, string>,
  component: ComponentNode,
  use: UseNode,
  diagnostics: Diagnostic[],
): void {
  const replace = (text: string, span: SourceSpan): string =>
    text.replace(/\{\{\s*([A-Za-z][A-Za-z0-9_-]*)\s*\}\}/g, (whole, rawName: string) => {
      const key = rawName.toLowerCase();
      const value = values.get(key);
      if (value === undefined) {
        diagnostics.push(
          error(
            "KL3071",
            `COMPONENT "${component.name}" uses placeholder {{${rawName}}} but no PROP "${rawName}" is declared (declared: ${component.props.map((p) => p.name).join(", ") || "none"})`,
            span,
          ),
        );
        return whole;
      }
      return value;
    });
  const visitProps = (props: Prop[] | undefined): void => {
    for (const prop of props ?? []) {
      if (typeof prop.value === "string") prop.value = replace(prop.value, prop.valueSpan ?? prop.span);
    }
  };
  walkBody(nodes, (node) => {
    switch (node.kind) {
      case "Leaf":
        node.text = replace(node.text, node.textSpan ?? node.span);
        for (const accent of node.accents ?? []) accent.text = replace(accent.text, accent.span);
        visitProps(node.props);
        break;
      case "Container":
      case "Plugin":
      case "Modal":
        visitProps(node.props);
        break;
      case "Form":
        if (node.title !== null) node.title = replace(node.title, node.span);
        visitProps(node.props);
        break;
      case "DataTable":
      case "DataForm":
      case "DataStats":
      case "Call":
      case "PayButton":
      case "Tabs":
      case "Accordion":
      case "Countdown":
      case "OpenHours":
      case "LiveContent":
      case "Custom":
      case "Agent":
      case "Steps":
      case "Mosaic":
      case "Consent":
      case "BackToTop":
        visitProps(node.props);
        break;
      case "Shop":
        visitProps(node.props);
        for (const product of node.products) visitProps(product.props);
        for (const discount of node.discounts) visitProps(discount.props);
        break;
      case "Counter":
        node.value = replace(node.value, node.valueSpan ?? node.span);
        visitProps(node.props);
        break;
      case "FormStep":
        node.label = replace(node.label, node.labelSpan ?? node.span);
        break;
      case "Use":
        visitProps(node.values);
        break;
      default:
        if ("props" in node) visitProps(node.props as Prop[]);
        if ("text" in node && typeof node.text === "string") {
          node.text = replace(node.text, node.textSpan ?? node.span);
        }
        break;
    }
  });
  // Tab labels / accordion titles / modal ids live outside walkBody props.
  const visitLabels = (list: BodyNode[]): void => {
    for (const node of list) {
      if (node.kind === "Tabs") {
        for (const tab of node.tabs) {
          tab.label = replace(tab.label, tab.labelSpan ?? tab.span);
          visitLabels(tab.children);
        }
      } else if (node.kind === "Accordion") {
        for (const item of node.items) {
          item.title = replace(item.title, item.titleSpan ?? item.span);
          visitLabels(item.children);
        }
      } else if (node.kind === "Steps") {
        for (const item of node.items) {
          item.title = replace(item.title, item.titleSpan ?? item.span);
          visitLabels(item.children);
        }
      } else if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin" || node.kind === "Modal" || node.kind === "Use" || node.kind === "FormStep" || node.kind === "Consent") {
        visitLabels(node.children);
      }
    }
  };
  visitLabels(nodes);
  void use;
}

/** Replace the component template's SLOT with the USE children. */
function fillComponentSlot(
  nodes: BodyNode[],
  content: BodyNode[],
  state: { slots: number },
): BodyNode[] {
  const out: BodyNode[] = [];
  for (const node of nodes) {
    if (node.kind === "Slot") {
      state.slots += 1;
      if (state.slots === 1) out.push(...content);
      continue;
    }
    if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin" || node.kind === "Modal" || node.kind === "FormStep" || node.kind === "Consent") {
      node.children = fillComponentSlot(node.children, content, state);
    } else if (node.kind === "Tabs") {
      for (const tab of node.tabs) tab.children = fillComponentSlot(tab.children, content, state);
    } else if (node.kind === "Accordion") {
      for (const item of node.items) item.children = fillComponentSlot(item.children, content, state);
    } else if (node.kind === "Steps") {
      for (const item of node.items) item.children = fillComponentSlot(item.children, content, state);
    }
    out.push(node);
  }
  return out;
}

/** Tag every span inside a node tree with its source file. */
function tagSpan(span: SourceSpan | undefined, file: string): void {
  if (span && span.file === undefined) span.file = file;
}

function tagProps(props: Prop[] | undefined, file: string): void {
  for (const prop of props ?? []) {
    tagSpan(prop.span, file);
    tagSpan(prop.valueSpan, file);
  }
}

function tagNode(node: BodyNode, file: string): void {
  tagSpan(node.span, file);
  switch (node.kind) {
    case "Leaf":
      tagSpan(node.textSpan, file);
      for (const accent of node.accents ?? []) tagSpan(accent.span, file);
      return;
    case "Container":
      tagProps(node.props, file);
      for (const child of node.children) tagNode(child, file);
      return;
    case "Form":
      tagProps(node.props, file);
      for (const child of node.children) tagNode(child, file);
      return;
    case "Plugin":
      tagProps(node.props, file);
      for (const child of node.children) tagNode(child, file);
      return;
    case "Include":
      tagSpan(node.pathSpan, file);
      return;
    case "DataTable":
    case "DataForm":
    case "DataStats":
      tagProps(node.props, file);
      return;
    case "Use":
      tagSpan(node.nameSpan, file);
      tagProps(node.values, file);
      for (const child of node.children) tagNode(child, file);
      return;
    case "Slot":
    case "Pages":
      return;
    case "FormStep":
      tagSpan(node.labelSpan, file);
      for (const child of node.children) tagNode(child, file);
      return;
    case "Steps":
      tagProps(node.props, file);
      for (const item of node.items) {
        tagSpan(item.span, file);
        tagSpan(item.titleSpan, file);
        for (const child of item.children) tagNode(child, file);
      }
      return;
    case "Mosaic":
      tagProps(node.props, file);
      for (const tile of node.tiles) tagNode(tile, file);
      return;
    case "Consent":
      tagProps(node.props, file);
      for (const child of node.children) tagNode(child, file);
      return;
    case "Shop":
      tagProps(node.props, file);
      tagSpan(node.idSpan, file);
      for (const product of node.products) { tagProps(product.props, file); tagSpan(product.skuSpan, file); }
      for (const discount of node.discounts) { tagProps(discount.props, file); tagSpan(discount.codeSpan, file); }
      return;
    case "Counter":
      tagProps(node.props, file);
      tagSpan(node.valueSpan, file);
      return;
    case "Custom":
    case "Agent":
      tagProps(node.props, file);
      return;
    default:
      tagProps(node.props, file);
      if ("textSpan" in node) tagSpan(node.textSpan, file);
      return;
  }
}

function tagHead(head: HeadNode | null, file: string): void {
  if (!head) return;
  tagSpan(head.span, file);
  tagProps(head.props, file);
}

function tagStyle(style: StyleNode | null, file: string): void {
  if (!style) return;
  tagSpan(style.span, file);
  tagProps(style.props, file);
  for (const rule of style.rules) {
    tagSpan(rule.span, file);
    tagProps(rule.props, file);
  }
}

function tagStyles(styles: StylesNode | null, file: string): void {
  if (!styles) return;
  tagSpan(styles.span, file);
  for (const def of styles.classes) {
    tagSpan(def.span, file);
    tagSpan(def.nameSpan, file);
    tagProps(def.props, file);
    for (const variant of Object.values(def.variants)) {
      if (!variant) continue;
      tagSpan(variant.span, file);
      tagProps(variant.props, file);
    }
  }
}

/**
 * Expand INCLUDE nodes in a node list, recursively. `stack` holds
 * the file identities currently being expanded (cycle detection).
 */
function expandIncludes(
  nodes: BodyNode[],
  options: ExpandOptions,
  registry: PluginRegistry | undefined,
  diagnostics: Diagnostic[],
  stack: string[],
  fromFile: string | undefined,
): BodyNode[] {
  const out: BodyNode[] = [];
  for (const node of nodes) {
    if (node.kind === "Include") {
      out.push(...expandOneInclude(node, options, registry, diagnostics, stack, fromFile));
      continue;
    }
    if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin") {
      node.children = expandIncludes(
        node.children,
        options,
        registry,
        diagnostics,
        stack,
        fromFile,
      );
    }
    out.push(node);
  }
  return out;
}

function expandOneInclude(
  node: Extract<BodyNode, { kind: "Include" }>,
  options: ExpandOptions,
  registry: PluginRegistry | undefined,
  diagnostics: Diagnostic[],
  stack: string[],
  fromFile: string | undefined,
): BodyNode[] {
  if (node.path.trim() === "") {
    diagnostics.push(error("KL3038", "INCLUDE needs a partial path, e.g. INCLUDE \"partials/header.kelik\"", node.span));
    return [];
  }
  if (stack.length >= MAX_INCLUDE_DEPTH) {
    diagnostics.push(
      error(
        "KL3038",
        `INCLUDE nesting deeper than ${MAX_INCLUDE_DEPTH} levels at "${node.path}" — this usually means a partial includes itself`,
        node.span,
      ),
    );
    return [];
  }
  const resolved = options.resolveInclude?.(node.path, fromFile) ?? null;
  if (resolved === null && node.origin?.command === "TEMPLATEPART") {
    const partName = node.origin.arg ?? node.path;
    diagnostics.push(
      warning(
        "KL3178",
        `TEMPLATEPART "${partName}" could not be resolved: create ${node.path} with the part's body commands. A placeholder is rendered until then.`,
        node.pathSpan ?? node.span,
      ),
    );
    return [placeholderLeaf(`Template part "${partName}" will appear here once ${node.path} exists.`, node.span)];
  }
  if (resolved === null) {
    diagnostics.push(
      error(
        "KL3038",
        options.resolveInclude
          ? `INCLUDE "${node.path}" could not be resolved: the partial file was not found`
          : `INCLUDE "${node.path}" cannot be resolved here: this compile has no file resolver (compile through the CLI or a project build)`,
        node.pathSpan ?? node.span,
      ),
    );
    return [];
  }
  if (stack.includes(resolved.file)) {
    diagnostics.push(
      error(
        "KL3038",
        `INCLUDE cycle: "${node.path}" (${resolved.file}) is already being included (${[...stack, resolved.file].join(" → ")})`,
        node.pathSpan ?? node.span,
      ),
    );
    return [];
  }
  const fragment = parseBodyFragment(resolved.source, registry);
  for (const d of fragment.diagnostics) {
    if (d.span.file === undefined) d.span.file = resolved.file;
    diagnostics.push(d);
  }
  for (const child of fragment.children) tagNode(child, resolved.file);
  return expandIncludes(
    fragment.children,
    options,
    registry,
    diagnostics,
    [...stack, resolved.file],
    resolved.file,
  );
}

/** Merge prop lists: layout props first, page props win by name. */
function mergeProps(base: Prop[], override: Prop[]): Prop[] {
  // Site-wide custom CSS: a page GLOBALCSS set replaces the
  // layout set whole (never concatenates), so a stale page stamp
  // cannot double-apply and clearing the layout set clears pages
  // that carry no set of their own.
  const baseProps = override.some((p) => p.name === "GLOBALCSS")
    ? base.filter((p) => p.name !== "GLOBALCSS")
    : base;
  const merged = [...baseProps];
  for (const prop of override) {
    // Spec 3.20.4: repeatable head extras merge by identity
    // (LINK rel+href, META key, FOOTERLINK label+href), so a
    // layout's site-wide entries survive and a page entry with
    // the same identity wins. FOOTERTEXT lines accumulate.
    const repeatable = ["LINK", "META", "FOOTERLINK", "FOOTERTEXT", "GLOBALCSS"].includes(prop.name);
    const index = repeatable
      ? prop.name === "FOOTERTEXT" || prop.name === "GLOBALCSS"
        ? -1
        : merged.findIndex(
            (p) => p.name === prop.name && p.arg === prop.arg && (prop.name === "META" || p.value === prop.value),
          )
      : merged.findIndex((p) => p.name === prop.name);
    if (index >= 0) merged[index] = prop;
    else merged.push(prop);
  }
  return merged;
}

function mergeHead(layout: HeadNode | null, page: HeadNode | null): HeadNode | null {
  if (layout === null) return page;
  if (page === null) return layout;
  return { kind: "Head", props: mergeProps(layout.props, page.props), span: page.span };
}

function mergeStyle(layout: StyleNode | null, page: StyleNode | null): StyleNode | null {
  if (layout === null) return page;
  if (page === null) return layout;
  const rules = layout.rules.map((rule) => ({ ...rule, props: [...rule.props] }));
  for (const rule of page.rules) {
    const existing = rules.find(
      (r) => r.selector.toUpperCase() === rule.selector.toUpperCase(),
    );
    if (existing) existing.props = mergeProps(existing.props, rule.props);
    else rules.push(rule);
  }
  return {
    kind: "Style",
    props: mergeProps(layout.props, page.props),
    rules,
    span: page.span,
  };
}

/**
 * Merge class libraries (spec 3.4): `under` classes (project or
 * layout) sit below `over` classes (page); a same-named `over`
 * class replaces the `under` one entirely.
 */
function mergeStyles(under: StylesNode | null, over: StylesNode | null): StylesNode | null {
  if (under === null) return over;
  if (over === null) return under;
  const overNames = new Set(over.classes.map((c) => c.name));
  return {
    kind: "Styles",
    classes: [...under.classes.filter((c) => !overNames.has(c.name)), ...over.classes],
    span: over.span,
  };
}

/** Merge FONT declarations (spec 3.6): page fonts win by family+weight+style. */
function mergeFonts(under: FontNode[], over: FontNode[]): FontNode[] {
  if (under.length === 0) return over;
  if (over.length === 0) return under;
  const key = (f: FontNode): string => {
    const w = getProp(f.props, "WEIGHT");
    const s = getProp(f.props, "STYLE");
    return `${f.family.toLowerCase()}|${w && typeof w.value === "string" ? w.value : "400"}|${s && typeof s.value === "string" ? s.value.toLowerCase() : "normal"}`;
  };
  const overKeys = new Set(over.map(key));
  return [...under.filter((f) => !overKeys.has(key(f))), ...over];
}

/** Replace the (single) SLOT in layout body children with page content. */
function fillSlot(
  nodes: BodyNode[],
  content: BodyNode[],
  state: { slots: number },
): BodyNode[] {
  const out: BodyNode[] = [];
  for (const node of nodes) {
    if (node.kind === "Slot") {
      state.slots += 1;
      if (state.slots === 1) out.push(...content);
      continue;
    }
    if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin") {
      node.children = fillSlot(node.children, content, state);
    }
    out.push(node);
  }
  return out;
}

function applyLayout(
  page: PageNode,
  options: ExpandOptions,
  registry: PluginRegistry | undefined,
  diagnostics: Diagnostic[],
): string | null {
  // Explicit opt-out: LAYOUT "none" is the only way a page hides
  // the website's shared header/footer.
  if (page.layout !== null && page.layout.name.trim().toLowerCase() === "none") return null;
  const effectiveLayout =
    page.layout ??
    (options.defaultLayout
      ? { name: options.defaultLayout, span: page.span }
      : null);
  if (effectiveLayout === null) return null;
  const { name, span } = effectiveLayout;
  const resolved = options.resolveLayout?.(name) ?? null;
  if (resolved === null) {
    diagnostics.push(
      error(
        "KL3039",
        options.resolveLayout
          ? `LAYOUT "${name}" could not be resolved: no layout file found (add it to kelik.json "layouts" or create layouts/${name}.kelik)`
          : `LAYOUT "${name}" cannot be resolved here: this compile has no layout resolver (compile through the CLI or a project build)`,
        span,
      ),
    );
    return null;
  }
  const parsed = parseLayoutFile(resolved.source, registry);
  for (const d of parsed.diagnostics) {
    if (d.span.file === undefined) d.span.file = resolved.file;
    diagnostics.push(d);
  }
  const layout: LayoutNode | null = parsed.layout;
  if (layout === null) {
    diagnostics.push(error("KL3039", `Layout file ${resolved.file} does not contain a LAYOUT block`, span));
    return null;
  }
  if (layout.name !== null && layout.name !== name) {
    diagnostics.push(
      warning(
        "KL3039",
        `Layout file ${resolved.file} declares LAYOUT "${layout.name}" but the page asked for "${name}"`,
        span,
      ),
    );
  }
  tagSpan(layout.span, resolved.file);
  tagHead(layout.head, resolved.file);
  tagStyle(layout.style, resolved.file);
  tagStyles(layout.styles, resolved.file);
  if (layout.body) {
    tagSpan(layout.body.span, resolved.file);
    for (const child of layout.body.children) tagNode(child, resolved.file);
  }

  if (page.body === null) {
    diagnostics.push(
      error("KL3012", "Missing BODY block: a page using a LAYOUT still needs a BODY with its own content", page.span),
    );
  }
  const pageContent = page.body?.children ?? [];
  const layoutChildren = layout.body
    ? expandIncludes(layout.body.children, options, registry, diagnostics, [resolved.file], resolved.file)
    : [];
  // One header, one footer: when the shared layout already carries
  // a top-level HEADER/FOOTER, a page's own top-level copy is the
  // same site chrome written twice — drop the page copy (with a
  // warning) so every page shows the identical header/footer and
  // editing the layout once updates the whole website.
  const layoutChrome = new Set(
    layoutChildren
      .filter((n) => n.kind === "Container" && (n.tag === "HEADER" || n.tag === "FOOTER"))
      .map((n) => (n as { tag: string }).tag),
  );
  const ownContent = pageContent.filter((node) => {
    if (node.kind === "Container" && layoutChrome.has(node.tag)) {
      diagnostics.push(
        warning(
          "KL3039",
          `This page has its own ${node.tag}, but the website's shared layout already provides the same ${node.tag.toLowerCase()} on every page — the page copy was left out. Edit the layout once to change it everywhere, or write LAYOUT "none" on this page to hide the shared header/footer here.`,
          node.span,
        ),
      );
      return false;
    }
    return true;
  });
  const state = { slots: 0 };
  const mergedChildren = fillSlot(layoutChildren, ownContent, state);
  if (state.slots === 0) {
    diagnostics.push(
      error("KL3039", `Layout "${name}" has no SLOT: add SLOT "content" where the page content belongs`, span),
    );
  } else if (state.slots > 1) {
    diagnostics.push(
      error("KL3039", `Layout "${name}" has ${state.slots} SLOTs: exactly one SLOT "content" is allowed (the first was used)`, span),
    );
  }

  page.head = mergeHead(layout.head, page.head);
  page.style = mergeStyle(layout.style, page.style);
  page.styles = mergeStyles(layout.styles, page.styles);
  // Spec 3.6: layout fonts merge under page fonts (page wins by
  // family+weight+style identity).
  page.fonts = mergeFonts(layout.fonts, page.fonts);
  page.body = {
    kind: "Body",
    children: mergedChildren,
    span: page.body?.span ?? layout.body?.span ?? span,
  };
  return resolved.file;
}

/** Normalise a link URL / page path for ACTIVE comparison. */
export function normalizePagePath(path: string): string {
  let p = path.trim().toLowerCase();
  p = p.replace(/^https?:\/\/[^/]+/i, "");
  p = p.replace(/[?#].*$/, "");
  p = p.replace(/^\//, "").replace(/\/$/, "");
  if (p === "" || p === "index" || p === "index.html") return "index.html";
  if (!p.endsWith(".html")) p = `${p}.html`;
  return p;
}

/**
 * Page-relative href from one site path to another (spec 3.13):
 * "blog/post.html" → "index.html" becomes "../index.html", so
 * PAGES menus and generated links work from nested pages.
 */
export function relativePageHref(fromPath: string, toPath: string): string {
  const fromDir = fromPath.split("/").slice(0, -1).filter((s) => s !== "");
  const toParts = toPath.replace(/^\/+/, "").split("/").filter((s) => s !== "");
  let common = 0;
  while (common < fromDir.length && common < toParts.length - 1 && fromDir[common] === toParts[common]) {
    common += 1;
  }
  const ups = fromDir.length - common;
  return [...Array.from({ length: ups }, () => ".."), ...toParts.slice(common)].join("/");
}

function makeLink(label: string, url: string, active: boolean, span: SourceSpan): PropBlockNode {
  const props: Prop[] = [
    { name: "TEXT", value: label, span },
    { name: "URL", value: url, span },
  ];
  if (active) props.push({ name: "ACTIVE", value: true, span });
  return { kind: "Link", props, text: null, span };
}

/** Visible placeholder for a block whose target is not installed yet. */
function placeholderLeaf(text: string, span: SourceSpan): BodyNode {
  return { kind: "Leaf", tag: "P", text, span };
}

function expandPagesNodes(
  nodes: BodyNode[],
  options: ExpandOptions,
  diagnostics: Diagnostic[],
): BodyNode[] {
  const out: BodyNode[] = [];
  for (const node of nodes) {
    if (node.kind === "Pages") {
      const pages = options.pages ?? [];
      if (pages.length === 0) {
        if (node.origin?.command === "PAGELIST") {
          const empty = node.origin.props.find((p) => p.name === "EMPTY");
          out.push(placeholderLeaf(
            typeof empty?.value === "string" && empty.value.trim() !== ""
              ? empty.value
              : "Page list appears here once the project pages are known.",
            node.span,
          ));
          continue;
        }
        diagnostics.push(
          warning(
            "KL3039",
            "PAGES has no project page list to generate from: add a \"pages\" array to kelik.json",
            node.span,
          ),
        );
        continue;
      }
      const current = options.pagePath ? normalizePagePath(options.pagePath) : null;
      for (const page of pages) {
        // Hrefs are page-relative: a nested page (blog/post.html)
        // links back with ../ so menus work from any depth.
        const href = current !== null ? relativePageHref(current, normalizePagePath(page.path)) : page.path;
        out.push(
          makeLink(page.label, href, current !== null && normalizePagePath(page.path) === current, node.span),
        );
      }
      continue;
    }
    if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin") {
      node.children = expandPagesNodes(node.children, options, diagnostics);
    }
    out.push(node);
  }
  return out;
}

/**
 * Relativize layout-origin link/image targets for nested pages
 * (spec 3.13): a layout is shared by pages at every depth, so
 * its site-root-style targets ("index.html", "assets/logo.png")
 * are rewritten page-relative when the current page lives in a
 * folder (blog posts). Root pages are untouched, and a target
 * is rewritten only when the root-relative reading names a
 * known page (links) or a site asset path (images) — authored
 * page links keep their exact meaning.
 */
function relativizeLayoutTargets(
  nodes: BodyNode[],
  layoutFile: string | null,
  options: ExpandOptions,
): void {
  if (layoutFile === null || options.pagePath === undefined) return;
  const current = normalizePagePath(options.pagePath);
  if (!current.includes("/")) return;
  const known = new Set((options.pages ?? []).map((p) => normalizePagePath(p.path)));
  const rewrite = (value: string, kind: "page" | "asset"): string => {
    const trimmed = value.trim();
    if (trimmed === "" || trimmed.startsWith("#") || trimmed.startsWith("../") || trimmed.startsWith("./")) return value;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith("//")) return value;
    const rootRelative = trimmed.replace(/^\//, "");
    if (kind === "page") {
      if (!known.has(normalizePagePath(rootRelative))) return value;
      return relativePageHref(current, normalizePagePath(rootRelative));
    }
    if (!/^(assets|images)\//.test(rootRelative)) return value;
    return relativePageHref(current, rootRelative);
  };
  const visit = (list: BodyNode[]): void => {
    for (const node of list) {
      if ((node.kind === "Link" || node.kind === "Button") && node.span.file === layoutFile) {
        const url = getProp(node.props, "URL");
        if (url && typeof url.value === "string") url.value = rewrite(url.value, "page");
      }
      if (node.kind === "Image" && node.span.file === layoutFile) {
        const source = getProp(node.props, "SOURCE");
        if (source && typeof source.value === "string") source.value = rewrite(source.value, "asset");
      }
      if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin" || node.kind === "Use") {
        visit(node.children);
      }
    }
  };
  visit(nodes);
}

/**
 * Mark the layout's nav link for the current page ACTIVE (and
 * clear ACTIVE on the layout's other links). Only links that came
 * from the layout file are touched — authored page links keep
 * their own ACTIVE marks.
 */
function markLayoutNavActive(nodes: BodyNode[], layoutFile: string | null, pagePath: string | undefined): void {
  if (layoutFile === null || pagePath === undefined) return;
  const current = normalizePagePath(pagePath);
  // Only links inside a NAV container count as navigation — footer
  // "quick links" in a layout must not gain ACTIVE on their page.
  const visit = (list: BodyNode[], inNav: boolean): void => {
    for (const node of list) {
      if (node.kind === "Link" && inNav && node.span.file === layoutFile) {
        const url = getProp(node.props, "URL");
        if (url && typeof url.value === "string") {
          // External URLs are never the current page: stripping the
          // host would turn https://facebook.com/ into index.html
          // and mark every social link aria-current on the home page.
          const isExternal = /^[a-z][a-z0-9+.-]*:/i.test(url.value.trim()) || url.value.trim().startsWith("//");
          const isCurrent = !isExternal && normalizePagePath(url.value) === current;
          const activeIndex = node.props.findIndex((p) => p.name === "ACTIVE");
          if (isCurrent) {
            if (activeIndex >= 0) node.props[activeIndex] = { name: "ACTIVE", value: true, span: url.span };
            else node.props.push({ name: "ACTIVE", value: true, span: url.span });
          } else if (activeIndex >= 0) {
            node.props.splice(activeIndex, 1);
          }
        }
      }
      if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin") {
        visit(node.children, inNav || (node.kind === "Container" && node.tag === "NAV"));
      }
    }
  };
  visit(nodes, false);
}

/** Every prop list in the page, for token resolution. */
function allPropLists(page: PageNode): Prop[][] {
  const lists: Prop[][] = [];
  if (page.head) lists.push(page.head.props);
  if (page.style) {
    lists.push(page.style.props);
    for (const rule of page.style.rules) lists.push(rule.props);
  }
  if (page.styles) {
    for (const def of page.styles.classes) {
      lists.push(def.props);
      for (const variant of Object.values(def.variants)) {
        if (variant) lists.push(variant.props);
      }
    }
  }
  if (page.business) lists.push(page.business.props);
  if (page.account) lists.push(page.account.props);
  for (const table of page.data) lists.push(table.props);
  walkBody(page.body?.children ?? [], (node) => {
    if (
      node.kind === "Container" ||
      node.kind === "Form" ||
      node.kind === "Plugin" ||
      node.kind === "DataTable" ||
      node.kind === "DataForm" ||
      node.kind === "DataStats" ||
      node.kind === "Image" ||
      node.kind === "Link" ||
      node.kind === "Button" ||
      node.kind === "Input" ||
      node.kind === "Video" ||
      node.kind === "Slide" ||
      node.kind === "Audio" ||
      node.kind === "Custom" ||
      node.kind === "Agent"
    ) {
      lists.push(node.props ?? []);
    }
  });
  return lists;
}

function resolveTokens(page: PageNode, options: ExpandOptions, diagnostics: Diagnostic[]): void {
  const tokens = options.tokens;
  for (const props of allPropLists(page)) {
    for (const prop of props) {
      if (prop.token === undefined) continue;
      const value = tokens?.[prop.token];
      if (value === undefined) {
        const known = tokens ? Object.keys(tokens).sort() : [];
        diagnostics.push(
          error(
            "KL3040",
            known.length > 0
              ? `Unknown design token "${prop.token}" for ${prop.name}: known tokens are ${known.map((k) => `"${k}"`).join(", ")}`
              : `Design token "${prop.token}" for ${prop.name} cannot be resolved: no project tokens are defined (add a "tokens" object to kelik.json)`,
            prop.valueSpan ?? prop.span,
          ),
        );
        // Clear the reference so the semantic backstop does not
        // report the same token twice; compilation already failed.
        prop.token = undefined;
        continue;
      }
      prop.value = value;
    }
  }
}

function injectFormKeys(page: PageNode, options: ExpandOptions): void {
  if (!options.web3formsKey) return;
  walkBody(page.body?.children ?? [], (node) => {
    if (node.kind !== "Form") return;
    const props = node.props ?? [];
    const action = getProp(props, "ACTION");
    if (!action || typeof action.value !== "string") return;
    if (action.value.trim().toLowerCase() !== "web3forms") return;
    if (getProp(props, "KEY")) return;
    node.props = [
      ...props,
      { name: "KEY", value: options.web3formsKey as string, span: action.span },
    ];
  });
}

/**
 * Tag every span of an installed COMPONENT (spec 3.10) with its
 * source file, so diagnostics inside the template name the
 * component file rather than the page using it.
 */
export function tagComponentFile(component: ComponentNode, file: string): void {
  tagSpan(component.span, file);
  tagSpan(component.nameSpan, file);
  for (const prop of component.props) {
    tagSpan(prop.span, file);
    tagSpan(prop.nameSpan, file);
  }
  for (const child of component.body) tagNode(child, file);
}

/**
 * Body-command words (mirrors the parser's BODY_COMMANDS plus
 * USE/FIELD/TAB/DATASTATS): a PROP with one of these names can
 * never be set from a USE block, because the USE parser reads
 * the line as slot content.
 */
const UNSETTABLE_PROP_NAMES: ReadonlySet<string> = new Set([
  "H1", "H2", "H3", "P", "TEXT", "ITEM", "CODE", "CELL",
  "HEADER", "NAV", "MAIN", "SECTION", "FOOTER", "DIV", "LIST", "TABLE",
  "SIDEBAR", "ROW", "COLUMNS", "CAROUSEL", "CALLBAR",
  "IMAGE", "LINK", "BUTTON", "INPUT", "VIDEO", "SLIDE",
  "FORM", "DATATABLE", "DATAFORM", "DATASTATS", "INCLUDE", "SLOT", "PAGES",
  "TABS", "TAB", "ACCORDION", "MODAL", "COUNTDOWN", "OPENHOURS", "LIVECONTENT", "CALL", "SHOP", "CUSTOM",
  "PAYBUTTON", "PLAYGROUND", "PRESET", "USE", "FIELD",
]);

/** Validate one COMPONENT's PROP declarations and template (KL3070/KL3071). */
function validateComponent(component: ComponentNode, diagnostics: Diagnostic[]): void {
  const propNames = new Set<string>();
  for (const prop of component.props) {
    const key = prop.name.toLowerCase();
    // Prop names are set by identifier lines inside USE
    // (`plan1Price "…"`), so they must be identifiers: start
    // lowercase, then letters, digits or _. Hyphens cannot be
    // written in a USE line, so they are rejected here rather
    // than failing later at the USE site.
    if (!/^[a-z][a-zA-Z0-9_]*$/.test(prop.name)) {
      diagnostics.push(
        error(
          "KL3071",
          `Invalid PROP name "${prop.name}" in COMPONENT "${component.name}": prop names are identifiers (start lowercase, then letters, digits or _ — e.g. "plan1Price"; hyphens cannot be written in a USE line)`,
          prop.nameSpan ?? prop.span,
        ),
      );
    }
    // A prop named after a body command (button, text, form…)
    // can never be set: inside USE the line parses as that
    // command (slot content), not as a prop value.
    if (UNSETTABLE_PROP_NAMES.has(prop.name.toUpperCase())) {
      diagnostics.push(
        error(
          "KL3071",
          `PROP name "${prop.name}" in COMPONENT "${component.name}" collides with the ${prop.name.toUpperCase()} command: a USE line starting with "${prop.name}" parses as slot content, so the prop could never be set — rename it (e.g. "${prop.name}Text")`,
          prop.nameSpan ?? prop.span,
        ),
      );
    }
    if (propNames.has(key)) {
      diagnostics.push(
        error(
          "KL3071",
          `Duplicate PROP "${prop.name}" in COMPONENT "${component.name}": each prop may be declared once`,
          prop.nameSpan ?? prop.span,
        ),
      );
    }
    propNames.add(key);
    if (prop.required && prop.defaultValue !== null) {
      diagnostics.push(
        warning(
          "KL3071",
          `PROP "${prop.name}" in COMPONENT "${component.name}" is REQUIRED but also has a default value: the default wins and REQUIRED has no effect — remove one`,
          prop.span,
        ),
      );
    }
  }
  if (component.body.length === 0) {
    diagnostics.push(
      error(
        "KL3070",
        `COMPONENT "${component.name}" has an empty template: add body commands after the PROP lines`,
        component.nameSpan ?? component.span,
      ),
    );
  }
}

/**
 * Validate COMPONENT declarations (spec 3.8) and index them by
 * name: duplicates (KL3070), invalid/duplicate PROP names
 * (KL3071), empty templates and unused components (KL3070
 * warning). First declaration wins. Installed registry
 * components (spec 3.10) seed the map first; a page COMPONENT
 * with the same name overrides the installed one (KL3070
 * warning), and installed components never warn when unused.
 */
function buildComponentMap(
  page: PageNode,
  diagnostics: Diagnostic[],
  external: ComponentNode[] = [],
): Map<string, ComponentNode> {
  const map = new Map<string, ComponentNode>();
  const usedNames = new Set<string>();
  walkBody(page.body?.children ?? [], (node) => {
    if (node.kind === "Use") usedNames.add(node.component);
  });
  for (const component of external) {
    if (component.name.trim() === "") {
      diagnostics.push(error("KL3070", "COMPONENT needs a quoted name, e.g. COMPONENT \"PriceCard\"", component.span));
      continue;
    }
    if (map.has(component.name)) {
      diagnostics.push(
        error(
          "KL3070",
          `Duplicate installed COMPONENT "${component.name}": keeping the first declaration — remove one from the project's components`,
          component.nameSpan ?? component.span,
        ),
      );
      continue;
    }
    map.set(component.name, component);
    validateComponent(component, diagnostics);
  }
  const pageNames = new Set<string>();
  for (const component of page.components) {
    if (component.name.trim() === "") {
      diagnostics.push(error("KL3070", "COMPONENT needs a quoted name, e.g. COMPONENT \"PriceCard\"", component.span));
      continue;
    }
    if (pageNames.has(component.name)) {
      diagnostics.push(
        error(
          "KL3070",
          `Duplicate COMPONENT "${component.name}": keeping the first declaration — rename or remove one`,
          component.nameSpan ?? component.span,
        ),
      );
      continue;
    }
    pageNames.add(component.name);
    if (map.has(component.name)) {
      // Spec 3.10: a page COMPONENT overrides the installed
      // registry component of the same name for this page.
      diagnostics.push(
        warning(
          "KL3070",
          `COMPONENT "${component.name}" overrides the installed registry component "${component.name}" on this page: the page declaration wins — rename it to use the installed one`,
          component.nameSpan ?? component.span,
        ),
      );
    }
    map.set(component.name, component);
    validateComponent(component, diagnostics);
    if (!usedNames.has(component.name)) {
      // A component used only by another component still counts:
      // check templates too before warning.
      let usedInTemplate = false;
      for (const other of [...page.components, ...external]) {
        walkBody(other.body, (node) => {
          if (node.kind === "Use" && node.component === component.name) usedInTemplate = true;
        });
      }
      if (!usedInTemplate) {
        diagnostics.push(
          warning(
            "KL3070",
            `COMPONENT "${component.name}" is never used: add USE "${component.name}" to the page body or remove the declaration`,
            component.nameSpan ?? component.span,
          ),
        );
      }
    }
  }
  return map;
}

/**
 * Run the spec-3.5 expansion phase over a parsed program.
 * Mutates the AST in place; returns diagnostics.
 */
export function expandProgram(
  ast: ProgramNode,
  options: ExpandOptions,
  registry?: PluginRegistry,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const page = ast.page;
  if (page === null) return diagnostics;

  const layoutFile = applyLayout(page, options, registry, diagnostics);
  // Spec 3.4: project classes (kelik.json "styles") merge under
  // layout and page classes (page wins by name).
  if (options.projectStyles) {
    page.styles = mergeStyles(options.projectStyles, page.styles);
  }

  if (page.body) {
    page.body.children = expandIncludes(
      page.body.children,
      options,
      registry,
      diagnostics,
      layoutFile ? [layoutFile] : [],
      options.sourceFile,
    );
    // Spec 3.8: expand COMPONENT instantiations (USE) after
    // INCLUDEs so partials may contain USE and templates may
    // contain INCLUDE. Spec 3.10: installed registry components
    // join the map (page declarations win).
    if (options.externalComponentDiagnostics) {
      diagnostics.push(...options.externalComponentDiagnostics);
    }
    const components = buildComponentMap(page, diagnostics, options.externalComponents ?? []);
    page.body.children = expandComponents(
      page.body.children,
      components,
      options,
      registry,
      diagnostics,
      [],
    );
    page.body.children = expandPagesNodes(page.body.children, options, diagnostics);
    relativizeLayoutTargets(page.body.children, layoutFile, options);
    markLayoutNavActive(page.body.children, layoutFile, options.pagePath);
  }

  resolveTokens(page, options, diagnostics);
  injectFormKeys(page, options);
  return diagnostics;
}
