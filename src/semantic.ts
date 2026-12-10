/**
 * Kelik semantic analyzer.
 *
 * Runs over the AST produced by the parser and reports meaning-level
 * problems the grammar cannot express: missing required properties,
 * unsafe URLs, unknown properties, misplaced ITEM/INPUT nodes,
 * duplicate generated element IDs, and accessibility gaps.
 *
 * Note on KL3005 (duplicate HEAD/STYLE/BODY/SCRIPT): the AST holds a
 * single slot per block kind, so duplicates never reach this phase.
 * The parser emits KL3005 and keeps the first block; see parser.ts.
 */

import { error, warning } from "./diagnostics.js";
import type { Diagnostic, FixSuggestion, SourceSpan } from "./diagnostics.js";
import {
  ACTIONS,
  BUTTON_VARIANTS,
  COMMANDS,
  HEAD_PROPS as HEAD_PROP_SPECS,
  INPUT_TYPES,
  STYLE_PROPS as STYLE_PROP_SPECS,
  TARGETS,
  commandByName,
  propNamesOf,
  requiredPropNamesOf,
  type PropSpec,
} from "./grammar.js";
import { closestMatch } from "./fixes.js";
import { getProp, walkBody } from "./ast.js";
import type {
  BodyNode,
  PageNode,
  PluginNode,
  ProgramNode,
  Prop,
  PropBlockKind,
  PropBlockNode,
} from "./ast.js";
import { pluginHelpers } from "./plugins.js";
import type { PluginRegistry } from "./plugins.js";
import { parseBudget } from "./proof.js";

/**
 * Language tables come from grammar.ts — the single source of truth
 * shared with grammar.json — so the analyzer and the agent-facing
 * language definition can never drift apart.
 */
const HEAD_PROPS: ReadonlySet<string> = new Set(HEAD_PROP_SPECS.map((p) => p.name));

const STYLE_PROPS: ReadonlySet<string> = new Set(STYLE_PROP_SPECS.map((p) => p.name));

/** Element keywords allowed as STYLE rule selectors: every body command. */
const STYLE_SELECTORS: ReadonlySet<string> = new Set(
  COMMANDS.filter((cmd) => cmd.kind !== "page" && cmd.kind !== "block").map((cmd) => cmd.name),
);

const PROP_BLOCK_COMMAND_NAMES: Readonly<Record<PropBlockKind, string>> = {
  Image: "IMAGE",
  Link: "LINK",
  Button: "BUTTON",
  Input: "INPUT",
  Video: "VIDEO",
};

function propBlockSpec(kind: PropBlockKind) {
  const spec = commandByName(PROP_BLOCK_COMMAND_NAMES[kind]);
  if (spec === undefined) throw new Error(`grammar.ts is missing command for ${kind}`);
  return spec;
}

const PROP_BLOCK_PROPS: Readonly<Record<PropBlockKind, ReadonlySet<string>>> = {
  Image: new Set(propNamesOf(propBlockSpec("Image"))),
  Link: new Set(propNamesOf(propBlockSpec("Link"))),
  Button: new Set(propNamesOf(propBlockSpec("Button"))),
  Input: new Set(propNamesOf(propBlockSpec("Input"))),
  Video: new Set(propNamesOf(propBlockSpec("Video"))),
};

const REQUIRED_PROPS: Readonly<Record<PropBlockKind, readonly string[]>> = {
  Image: requiredPropNamesOf(propBlockSpec("Image")),
  Link: requiredPropNamesOf(propBlockSpec("Link")),
  Button: requiredPropNamesOf(propBlockSpec("Button")),
  Input: requiredPropNamesOf(propBlockSpec("Input")),
  Video: requiredPropNamesOf(propBlockSpec("Video")),
};

const KNOWN_PROP_BLOCK_KINDS: ReadonlySet<string> = new Set(Object.keys(PROP_BLOCK_COMMAND_NAMES));

const KNOWN_LEAF_TAGS: ReadonlySet<string> = new Set(
  COMMANDS.filter((cmd) => cmd.kind === "leaf").map((cmd) => cmd.name),
);

const KNOWN_CONTAINER_TAGS: ReadonlySet<string> = new Set(
  COMMANDS.filter((cmd) => cmd.kind === "container").map((cmd) => cmd.name),
);

const ALLOWED_ACTIONS: ReadonlySet<string> = new Set(ACTIONS);

const ALLOWED_INPUT_TYPES: ReadonlySet<string> = new Set(INPUT_TYPES);

/** Placeholder values inserted by the KL3002 fix, per property name. */
const REQUIRED_PROP_PLACEHOLDERS: Readonly<Record<string, string>> = {
  SOURCE: '"image.jpg"',
  URL: '"/"',
  NAME: '"Field"',
  TYPE: '"TEXT"',
};

/** Fix for KL3002: insert the missing property as the block's first line. */
function missingPropFix(nodeSpan: SourceSpan, propName: string, label: string): FixSuggestion {
  const placeholder = REQUIRED_PROP_PLACEHOLDERS[propName] ?? '""';
  return {
    description: `Add ${propName} ${placeholder} to ${label}`,
    edits: [
      {
        line: nodeSpan.line + 1,
        column: 1,
        endLine: nodeSpan.line + 1,
        endColumn: 1,
        newText: `    ${propName} ${placeholder}\n`,
      },
    ],
  };
}

const ALLOWED_URL_SCHEMES: ReadonlySet<string> = new Set(["http", "https", "mailto", "tel"]);

/** Slugify an INPUT name the way code generation derives element IDs. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * A URL is acceptable when it is relative (starts with /, ./, ../, #,
 * or carries no scheme at all) or uses http:, https:, mailto: or tel:.
 * Anything else — javascript:, data:text/html, vbscript:, ... — is
 * rejected. Whitespace and control characters are stripped before the
 * scheme check so obfuscations like " java\tscript:" cannot slip past.
 */
function isValidUrl(raw: string): boolean {
  const cleaned = raw.replace(/[\u0000-\u0020\u007f]/g, "");
  if (cleaned === "") return false;
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(cleaned);
  if (schemeMatch === null) return true; // relative reference, no scheme
  const scheme = (schemeMatch[1] as string).toLowerCase();
  return ALLOWED_URL_SCHEMES.has(scheme);
}

/** Placement context threaded through the body walk. */
interface WalkContext {
  inList: boolean;
  inForm: boolean;
  inRow: boolean;
  inTable: boolean;
  inSidebar: boolean;
  topLevel: boolean;
}

class Analyzer {
  readonly diagnostics: Diagnostic[] = [];
  private readonly registry?: PluginRegistry;
  private pageHasForm = false;

  constructor(registry?: PluginRegistry) {
    this.registry = registry;
    // Registry validation problems (KL3017: bad plugin shapes,
    // duplicate commands) are compile diagnostics too.
    if (registry) this.diagnostics.push(...registry.diagnostics);
  }

  private reportError(code: string, message: string, span: SourceSpan, fix?: FixSuggestion): void {
    const diagnostic = error(code, message, span);
    if (fix !== undefined) diagnostic.fix = fix;
    this.diagnostics.push(diagnostic);
  }

  private reportWarning(code: string, message: string, span: SourceSpan): void {
    this.diagnostics.push(warning(code, message, span));
  }

  analyzePage(page: PageNode): void {
    this.checkHead(page);
    this.checkStyle(page);
    this.checkBody(page);
  }

  // ------------------------------------------------------------------
  // Shared prop checks
  // ------------------------------------------------------------------

  private checkUnknownProps(props: Prop[], known: ReadonlySet<string>, context: string): void {
    for (const prop of props) {
      if (!known.has(prop.name)) {
        this.reportWarning(
          "KL3006",
          `Unknown property ${prop.name} in ${context}`,
          prop.span,
        );
      }
    }
  }

  private checkDuplicateProps(props: Prop[], context: string): void {
    const seen = new Set<string>();
    for (const prop of props) {
      if (seen.has(prop.name)) {
        this.reportWarning(
          "KL3007",
          `Duplicate property ${prop.name} in ${context}: the first value wins`,
          prop.span,
        );
      } else {
        seen.add(prop.name);
      }
    }
  }

  private checkUrlProp(prop: Prop | undefined, context: string): void {
    if (prop === undefined) return;
    if (typeof prop.value !== "string" || !isValidUrl(prop.value)) {
      // A javascript: URL gets a mechanical fix: point it at "#".
      const cleaned =
        typeof prop.value === "string" ? prop.value.replace(/[\u0000-\u0020\u007f]/g, "") : "";
      const fix: FixSuggestion | undefined = /^javascript:/i.test(cleaned)
        ? {
            description: `Replace the unsafe ${prop.name} URL with "#"`,
            edits: [
              {
                line: prop.span.line,
                column: prop.span.column,
                endLine: prop.span.endLine,
                endColumn: prop.span.endColumn,
                newText: `${prop.name} "#"`,
              },
            ],
          }
        : undefined;
      this.reportError(
        "KL3003",
        `Invalid URL in ${context} ${prop.name}: only http:, https:, mailto:, tel: or relative URLs are allowed`,
        prop.span,
        fix,
      );
    }
  }

  // ------------------------------------------------------------------
  // HEAD / STYLE
  // ------------------------------------------------------------------

  private checkHead(page: PageNode): void {
    const head = page.head;
    if (head === null) {
      this.reportWarning("KL3009", "Missing TITLE: the page has no HEAD block", page.span);
      return;
    }
    this.checkUnknownProps(head.props, HEAD_PROPS, "HEAD");
    this.checkDuplicateProps(head.props, "HEAD");
    this.checkValueKinds(head.props, HEAD_PROP_SPECS, "HEAD");
    const budget = getProp(head.props, "BUDGET");
    if (budget !== undefined && typeof budget.value === "string" && parseBudget(budget.value) === null) {
      this.reportError(
        "KL3021",
        `Invalid BUDGET "${budget.value}": expected a size such as "20KB", "1500B" or "1.5MB" (decimal units: 1KB = 1000 bytes; KiB/MiB are binary)`,
        budget.span,
        {
          description: 'Change BUDGET to "20KB"',
          edits: [
            {
              line: budget.span.line,
              column: budget.span.column,
              endLine: budget.span.endLine,
              endColumn: budget.span.endColumn,
              newText: 'BUDGET "20KB"',
            },
          ],
        },
      );
    }
    const targetProp = getProp(head.props, "TARGET");
    if (
      targetProp !== undefined &&
      typeof targetProp.value === "string" &&
      !TARGETS.includes(targetProp.value.trim().toLowerCase())
    ) {
      const closest = closestMatch(targetProp.value.trim().toLowerCase(), TARGETS) ?? "html";
      this.reportError(
        "KL3024",
        `Invalid TARGET "${targetProp.value}": expected "html" or "canvas" (the CLI --target flag overrides TARGET; with neither, the target is "html")`,
        targetProp.span,
        {
          description: `Change TARGET to "${closest}"`,
          edits: [
            {
              line: targetProp.span.line,
              column: targetProp.span.column,
              endLine: targetProp.span.endLine,
              endColumn: targetProp.span.endColumn,
              newText: `TARGET "${closest}"`,
            },
          ],
        },
      );
    }
    if (getProp(head.props, "TITLE") === undefined) {
      this.reportWarning("KL3009", "Missing TITLE in HEAD", head.span);
    }
  }

  private checkStyle(page: PageNode): void {
    const style = page.style;
    if (style === null) return;
    this.checkUnknownProps(style.props, STYLE_PROPS, "STYLE");
    this.checkDuplicateProps(style.props, "STYLE");
    this.checkValueKinds(style.props, STYLE_PROP_SPECS, "STYLE");
    this.checkStyleValues(style.props);
    for (const rule of style.rules) {
      const selector = rule.selector.toUpperCase();
      if (!STYLE_SELECTORS.has(selector)) {
        this.reportError(
          "KL3001",
          `Unknown style selector "${rule.selector}": expected an element keyword such as BUTTON, H1 or SECTION`,
          rule.span,
        );
      }
      this.checkUnknownProps(rule.props, STYLE_PROPS, `STYLE ${selector}`);
      this.checkDuplicateProps(rule.props, `STYLE ${selector}`);
      this.checkValueKinds(rule.props, STYLE_PROP_SPECS, `STYLE ${selector}`);
      this.checkStyleValues(rule.props);
    }
  }

  /** KL3019: style values must not break out of their declaration. */
  private checkStyleValues(props: Prop[]): void {
    for (const prop of props) {
      if (typeof prop.value !== "string") continue;
      const value = prop.value;
      if (/[<>{};]/.test(value) || /url\s*\(/i.test(value) || /expression\s*\(/i.test(value)) {
        this.reportError(
          "KL3019",
          `Invalid style value for ${prop.name}: values must not contain < > { } ; url( or expression(`,
          prop.span,
        );
      }
    }
  }

  /** KL3010: a property given the wrong value kind (string vs boolean). */
  private checkValueKinds(props: Prop[], specs: readonly PropSpec[], context: string): void {
    const byName = new Map(specs.map((s) => [s.name, s]));
    for (const prop of props) {
      const spec = byName.get(prop.name);
      if (spec === undefined) continue;
      const isBool = typeof prop.value === "boolean";
      if ((spec.type === "boolean") !== isBool) {
        this.reportError(
          "KL3010",
          `Property ${prop.name} in ${context} expects a ${spec.type} value`,
          prop.span,
        );
      }
    }
  }

  // ------------------------------------------------------------------
  // BODY
  // ------------------------------------------------------------------

  private checkBody(page: PageNode): void {
    const body = page.body;
    if (body === null) {
      this.reportError("KL3012", "Missing BODY block: a page must have a BODY", page.span);
      return;
    }
    if (body.children.length === 0) {
      this.reportWarning("KL3012", "Empty BODY block: the page renders no content", body.span);
    }

    const inputIds = new Map<string, Prop>(); // slugified id -> first NAME prop
    this.pageHasForm = false;
    walkBody(body.children, (node) => {
      if (node.kind === "Form") this.pageHasForm = true;
    });
    this.walkNodes(
      body.children,
      { inList: false, inForm: false, inRow: false, inTable: false, inSidebar: false, topLevel: true },
      inputIds,
    );
  }

  private walkNodes(
    nodes: BodyNode[],
    context: WalkContext,
    inputIds: Map<string, Prop>,
  ): void {
    for (const node of nodes) {
      switch (node.kind) {
        case "Leaf": {
          if (!KNOWN_LEAF_TAGS.has(node.tag)) {
            this.reportError("KL3001", `Unknown command "${node.tag}"`, node.span);
          }
          if (node.tag === "ITEM" && !context.inList) {
            this.reportWarning("KL3010", "ITEM outside LIST: items only render inside a LIST", node.span);
          }
          if (node.tag === "CELL" && !context.inRow) {
            this.reportWarning("KL3020", "CELL outside ROW: cells only render inside a table ROW", node.span);
          }
          if (context.inSidebar && node.tag !== "H3") {
            this.reportWarning(
              "KL3020",
              `${node.tag} inside SIDEBAR: a sidebar holds H3 group headings and LINK chapters`,
              node.span,
            );
          }
          break;
        }
        case "Container": {
          if (!KNOWN_CONTAINER_TAGS.has(node.tag)) {
            this.reportError("KL3001", `Unknown command "${node.tag}"`, node.span);
          }
          if (node.tag === "ROW" && !context.inTable) {
            this.reportWarning("KL3020", "ROW outside TABLE: rows only render inside a TABLE", node.span);
          }
          if (node.tag === "TABLE") {
            for (const child of node.children) {
              if (!(child.kind === "Container" && child.tag === "ROW")) {
                this.reportWarning(
                  "KL3020",
                  "TABLE child is not a ROW: wrap table content in ROW blocks of CELL leaves",
                  child.span,
                );
              }
            }
          }
          if (node.tag === "SIDEBAR") {
            if (!context.topLevel) {
              this.reportWarning(
                "KL3020",
                "SIDEBAR is not a direct child of BODY: it renders inline instead of as the page sidebar",
                node.span,
              );
            }
            for (const child of node.children) {
              const ok =
                (child.kind === "Leaf" && child.tag === "H3") || child.kind === "Link";
              if (!ok) {
                this.reportWarning(
                  "KL3020",
                  "SIDEBAR child is not H3 or LINK: a sidebar holds H3 group headings and LINK chapters",
                  child.span,
                );
              }
            }
          }
          if (context.inSidebar) {
            this.reportWarning(
              "KL3020",
              `${node.tag} inside SIDEBAR: a sidebar holds H3 group headings and LINK chapters`,
              node.span,
            );
          }
          this.walkNodes(
            node.children,
            {
              inList: context.inList || node.tag === "LIST",
              inForm: context.inForm,
              inRow: node.tag === "ROW" ? true : context.inRow && node.tag !== "TABLE",
              inTable: node.tag === "TABLE" ? true : context.inTable,
              inSidebar: node.tag === "SIDEBAR" ? true : context.inSidebar,
              topLevel: false,
            },
            inputIds,
          );
          break;
        }
        case "Form": {
          this.walkNodes(
            node.children,
            { ...context, inForm: true, topLevel: false },
            inputIds,
          );
          break;
        }
        case "Image":
        case "Link":
        case "Button":
        case "Input":
        case "Video": {
          this.checkPropBlock(node, context, inputIds);
          break;
        }
        case "Plugin": {
          this.checkPluginNode(node, context, inputIds);
          break;
        }
        default: {
          // Defensive: the parser only builds known kinds, but a
          // hand-built AST could carry anything.
          const unknown = node as { kind: string; span: SourceSpan };
          this.reportError("KL3001", `Unknown command "${unknown.kind}"`, unknown.span);
          break;
        }
      }
    }
  }

  /**
   * Plugin node checks: the command must be registered (KL3015),
   * its declared prop specs are enforced with the same codes core
   * blocks use (KL3002 required, KL3006 unknown, KL3010 wrong value
   * kind / value outside the allowlist), then the command's own
   * check() runs and its diagnostics merge in. Children are always
   * walked, even for unknown commands, so one bad plugin line does
   * not hide problems in the rest of the page.
   */
  private checkPluginNode(
    node: PluginNode,
    context: WalkContext,
    inputIds: Map<string, Prop>,
  ): void {
    const command = this.registry?.get(node.name);
    if (command === undefined) {
      this.reportError(
        "KL3015",
        `Unknown plugin command ${node.name} — register the plugin or check the name`,
        node.span,
      );
      this.walkNodes(node.children, context, inputIds);
      return;
    }

    const label = node.name;
    const known = new Set(command.props.map((spec) => spec.name));
    this.checkUnknownProps(node.props, known, label);
    this.checkDuplicateProps(node.props, label);

    for (const spec of command.props) {
      const prop = getProp(node.props, spec.name);
      if (prop === undefined) {
        if (spec.required) {
          this.reportError(
            "KL3002",
            `Missing required property ${spec.name} in ${label}`,
            node.span,
            missingPropFix(node.span, spec.name, label),
          );
        }
        continue;
      }
      if (spec.type === "boolean" && typeof prop.value !== "boolean") {
        this.reportError(
          "KL3010",
          `Property ${spec.name} in ${label} must be a boolean (TRUE or FALSE), found a string`,
          prop.span,
        );
      } else if (spec.type === "string" && typeof prop.value !== "string") {
        this.reportError(
          "KL3010",
          `Property ${spec.name} in ${label} must be a string, found a boolean`,
          prop.span,
        );
      } else if (
        spec.values !== undefined &&
        spec.values.length > 0 &&
        typeof prop.value === "string" &&
        !spec.values.some((v) => v.toUpperCase() === (prop.value as string).trim().toUpperCase())
      ) {
        this.reportError(
          "KL3010",
          `Invalid value "${prop.value}" for ${spec.name} in ${label}: expected one of ${spec.values.join(", ")}`,
          prop.span,
        );
      }
    }

    if (command.check !== undefined) {
      try {
        this.diagnostics.push(...command.check(node, pluginHelpers));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.reportError(
          "KL3017",
          `Plugin command ${label} check() threw: ${message}`,
          node.span,
        );
      }
    }

    this.walkNodes(node.children, context, inputIds);
  }

  private checkPropBlock(
    node: PropBlockNode,
    context: WalkContext,
    inputIds: Map<string, Prop>,
  ): void {
    const kind = node.kind;
    const label = kind.toUpperCase();

    if (!KNOWN_PROP_BLOCK_KINDS.has(kind)) {
      this.reportError("KL3001", `Unknown command "${label}"`, node.span);
      return;
    }

    this.checkUnknownProps(node.props, PROP_BLOCK_PROPS[kind], label);
    this.checkDuplicateProps(node.props, label);
    this.checkValueKinds(node.props, propBlockSpec(kind).props, label);

    for (const required of REQUIRED_PROPS[kind]) {
      if (getProp(node.props, required) === undefined) {
        this.reportError(
          "KL3002",
          `Missing required property ${required} in ${label}`,
          node.span,
          missingPropFix(node.span, required, label),
        );
      }
    }

    // URL safety: LINK URL, IMAGE/VIDEO SOURCE.
    this.checkUrlProp(getProp(node.props, "URL"), label);
    this.checkUrlProp(getProp(node.props, "SOURCE"), label);

    if (kind === "Button") {
      const variant = getProp(node.props, "VARIANT");
      if (variant !== undefined) {
        const value =
          typeof variant.value === "string" ? variant.value.trim().toLowerCase() : "";
        if (!BUTTON_VARIANTS.includes(value)) {
          const closest = closestMatch(value, BUTTON_VARIANTS);
          this.reportError(
            "KL3010",
            `Invalid VARIANT "${String(variant.value)}" in BUTTON: expected one of ${BUTTON_VARIANTS.join(", ")}`,
            variant.span,
            closest === null
              ? undefined
              : {
                  description: `Change VARIANT to "${closest}"`,
                  edits: [
                    {
                      line: variant.span.line,
                      column: variant.span.column,
                      endLine: variant.span.endLine,
                      endColumn: variant.span.endColumn,
                      newText: `VARIANT "${closest}"`,
                    },
                  ],
                },
          );
        }
      }
      const action = getProp(node.props, "ACTION");
      if (action !== undefined) {
        const value = typeof action.value === "string" ? action.value.trim().toUpperCase() : "";
        if (!ALLOWED_ACTIONS.has(value)) {
          const closest = closestMatch(value, ACTIONS);
          this.reportError(
            "KL3004",
            `Invalid ACTION "${String(action.value)}": only OPEN_CONTACT and SUBMIT_FORM are allowed`,
            action.span,
            closest === null
              ? undefined
              : {
                  description: `Change ACTION to "${closest}"`,
                  edits: [
                    {
                      line: action.span.line,
                      column: action.span.column,
                      endLine: action.span.endLine,
                      endColumn: action.span.endColumn,
                      newText: `ACTION "${closest}"`,
                    },
                  ],
                },
          );
        } else if (value === "SUBMIT_FORM" && !context.inForm) {
          this.reportError(
            "KL3004",
            "ACTION SUBMIT_FORM only works on a BUTTON inside a FORM",
            action.span,
          );
        } else if (value === "OPEN_CONTACT" && !this.pageHasForm) {
          // Not an error: the runtime falls back to a mailto: link.
          this.reportWarning(
            "KL3004",
            "ACTION OPEN_CONTACT has no FORM on this page: the button will fall back to an email link",
            action.span,
          );
        }
      }
    }

    if (kind === "Image") {
      if (getProp(node.props, "ALT") === undefined) {
        this.reportWarning(
          "KL3014",
          "IMAGE missing ALT text: add ALT for accessibility",
          node.span,
        );
      }
    }

    if (kind === "Input") {
      if (!context.inForm) {
        this.reportWarning("KL3011", "INPUT outside FORM: inputs only submit inside a FORM", node.span);
      }
      const type = getProp(node.props, "TYPE");
      if (type !== undefined) {
        const value = typeof type.value === "string" ? type.value.trim().toUpperCase() : "";
        if (!ALLOWED_INPUT_TYPES.has(value)) {
          const closest = closestMatch(value, INPUT_TYPES);
          this.reportError(
            "KL3008",
            `Invalid INPUT TYPE "${String(type.value)}": allowed types are TEXT, EMAIL, PASSWORD, NUMBER, TEL and DATE`,
            type.span,
            closest === null
              ? undefined
              : {
                  description: `Change TYPE to "${closest}"`,
                  edits: [
                    {
                      line: type.span.line,
                      column: type.span.column,
                      endLine: type.span.endLine,
                      endColumn: type.span.endColumn,
                      newText: `TYPE "${closest}"`,
                    },
                  ],
                },
          );
        }
      }
      const name = getProp(node.props, "NAME");
      if (name !== undefined && typeof name.value === "string") {
        const id = slugify(name.value);
        if (inputIds.has(id)) {
          this.reportError(
            "KL3013",
            `Duplicate generated element ID "${id}": another INPUT NAME already produces this ID`,
            name.span,
          );
        } else {
          inputIds.set(id, name);
        }
      }
    }
  }
}

export function analyze(ast: ProgramNode, registry?: PluginRegistry): Diagnostic[] {
  const analyzer = new Analyzer(registry);
  if (ast.page !== null) {
    analyzer.analyzePage(ast.page);
  }
  return analyzer.diagnostics;
}
