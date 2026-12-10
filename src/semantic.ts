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
  FIELD_TYPES,
  HEAD_PROPS as HEAD_PROP_SPECS,
  IMAGE_POSITIONS,
  INPUT_TYPES,
  LOGIN_MODES,
  REPO_VISIBILITIES,
  SHADOW_PRESETS,
  STYLE_PROPS as STYLE_PROP_SPECS,
  SUBMIT_MODES,
  TARGETS,
  TEXT_TRANSFORMS,
  commandByName,
  propNamesOf,
  requiredPropNamesOf,
  type PropSpec,
} from "./grammar.js";
import { closestMatch } from "./fixes.js";
import { getProp, walkBody } from "./ast.js";
import type {
  BodyNode,
  DataNode,
  DataViewNode,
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
  Slide: "SLIDE",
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
  Slide: new Set(propNamesOf(propBlockSpec("Slide"))),
};

const REQUIRED_PROPS: Readonly<Record<PropBlockKind, readonly string[]>> = {
  Image: requiredPropNamesOf(propBlockSpec("Image")),
  Link: requiredPropNamesOf(propBlockSpec("Link")),
  Button: requiredPropNamesOf(propBlockSpec("Button")),
  Input: requiredPropNamesOf(propBlockSpec("Input")),
  Video: requiredPropNamesOf(propBlockSpec("Video")),
  Slide: requiredPropNamesOf(propBlockSpec("Slide")),
};

/* Spec 3.0 size validation (KL3026). */
const SIZE_RE = /^-?\d+(?:\.\d+)?(px|em|rem|%)$/;
const SIZE_NONNEG_RE = /^\d+(?:\.\d+)?(px|em|rem|%)$/;
/** IMAGE sizes also accept a bare number (legacy px spelling, e.g. WIDTH "800"). */
const IMAGE_SIZE_RE = /^\d+(?:\.\d+)?(px|em|rem|%)?$/;

function isSize(value: string, opts: { negative?: boolean; auto?: boolean } = {}): boolean {
  const v = value.trim().toLowerCase();
  if (opts.auto && v === "auto") return true;
  return (opts.negative ? SIZE_RE : SIZE_NONNEG_RE).test(v);
}

function isImageSize(value: string, auto = false): boolean {
  const v = value.trim().toLowerCase();
  if (auto && v === "auto") return true;
  return IMAGE_SIZE_RE.test(v);
}

/** Page-level STYLE WIDTH: a px content-column width, 480–1600 (spec 3.0). */
export function parseContentWidth(value: string): number | null {
  const match = /^(\d+(?:\.\d+)?)px$/i.exec(value.trim());
  if (match === null) return null;
  const n = Number(match[1]);
  return n >= 480 && n <= 1600 ? n : null;
}

/** Default content-column width when STYLE WIDTH is absent (spec 3.0). */
export const DEFAULT_CONTENT_WIDTH = 860;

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

/** CSS colour check for ACCENT colours (spec 3.1): hex, rgb()/rgba()/hsl()/hsla(), or a bare colour keyword. */
function isValidColorValue(value: string): boolean {
  const v = value.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return true;
  if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(v)) return true;
  if (/^[a-zA-Z]+$/.test(v)) return true;
  return false;
}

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
  inCarousel: boolean;
  topLevel: boolean;
}

class Analyzer {
  readonly diagnostics: Diagnostic[] = [];
  private readonly registry?: PluginRegistry;
  /** Repository visibility recorded by `kelik db create` (kelik.json "data"). */
  private readonly dataRepos?: Record<string, "public" | "private">;
  private pageHasForm = false;
  private page: PageNode | null = null;

  /** A STYLE rule property for an element tag, when the page has one. */
  private styleRuleProp(tag: string, name: string): Prop | undefined {
    const rule = this.page?.style?.rules.find((r) => r.selector.toUpperCase() === tag);
    return rule ? getProp(rule.props, name) : undefined;
  }

  constructor(registry?: PluginRegistry, options: AnalyzeOptions = {}) {
    this.registry = registry;
    this.dataRepos = options.dataRepos;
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
    this.page = page;
    this.checkHead(page);
    this.checkStyle(page);
    this.checkBody(page);
    this.checkData(page);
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
    this.checkLayoutStyleProps(style.props, "STYLE", null);
    // Page-level WIDTH sets the content column (spec 3.0 §6.4).
    const width = getProp(style.props, "WIDTH");
    if (width !== undefined && typeof width.value === "string" && parseContentWidth(width.value) === null) {
      this.reportError(
        "KL3026",
        `Invalid STYLE WIDTH "${width.value}": the page-level WIDTH sets the content column and must be a px value between 480px and 1600px (default 860px)`,
        width.span,
        {
          description: 'Change WIDTH to "1100px"',
          edits: [
            {
              line: width.span.line,
              column: width.span.column,
              endLine: width.span.endLine,
              endColumn: width.span.endColumn,
              newText: 'WIDTH "1100px"',
            },
          ],
        },
      );
    }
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
      this.checkLayoutStyleProps(rule.props, `STYLE ${selector}`, selector);
    }
  }

  /**
   * Spec 3.0 layout style values: SHADOW/TRANSFORM/STICKY/OVERLAY/
   * VISIBLE enumerations (KL3010), LETTERSPACING and margins
   * (KL3026), BACKGROUNDIMAGE URL policy (KL3003), and STICKY
   * placement (KL3025 when the owner is not HEADER).
   * `owner` is the rule selector or container tag, null for globals.
   */
  private checkLayoutStyleProps(props: Prop[], context: string, owner: string | null): void {
    const enumCheck = (name: string, allowed: readonly string[]): void => {
      const prop = getProp(props, name);
      if (prop === undefined || typeof prop.value !== "string") return;
      const value = prop.value.trim().toLowerCase();
      if (!allowed.includes(value)) {
        const closest = closestMatch(value, [...allowed]);
        this.reportError(
          "KL3010",
          `Invalid ${name} "${prop.value}" in ${context}: expected one of ${allowed.join(", ")}`,
          prop.span,
          closest === null
            ? undefined
            : {
                description: `Change ${name} to "${closest}"`,
                edits: [
                  {
                    line: prop.span.line,
                    column: prop.span.column,
                    endLine: prop.span.endLine,
                    endColumn: prop.span.endColumn,
                    newText: `${name} "${closest}"`,
                  },
                ],
              },
        );
      }
    };
    enumCheck("SHADOW", SHADOW_PRESETS);
    enumCheck("TRANSFORM", TEXT_TRANSFORMS);
    enumCheck("STICKY", ["true", "false"]);
    const sticky = getProp(props, "STICKY");
    if (sticky !== undefined && owner !== null && owner !== "HEADER") {
      this.reportWarning(
        "KL3025",
        `STICKY in ${context}: only HEADER can stick to the top of the viewport; the property is ignored here`,
        sticky.span,
      );
    }
    const overlay = getProp(props, "OVERLAY");
    if (overlay !== undefined && typeof overlay.value === "string") {
      const v = overlay.value.trim();
      const ok =
        /^(dark|light)$/i.test(v) ||
        /^#[0-9a-fA-F]{3,8}$/.test(v) ||
        /^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/i.test(v) ||
        /^[a-zA-Z]+$/.test(v);
      if (!ok) {
        this.reportError(
          "KL3010",
          `Invalid OVERLAY "${overlay.value}" in ${context}: expected "dark", "light" or a CSS colour such as "rgba(1,10,30,0.6)"`,
          overlay.span,
        );
      }
    }
    const visible = getProp(props, "VISIBLE");
    if (visible !== undefined && typeof visible.value === "string") {
      const n = Number(visible.value.trim());
      if (!Number.isInteger(n) || n < 1 || n > 4) {
        this.reportError(
          "KL3010",
          `Invalid VISIBLE "${visible.value}" in ${context}: expected "1", "2", "3" or "4" (slides shown at once on wide screens)`,
          visible.span,
        );
      }
    }
    for (const name of ["LETTERSPACING", "MARGINTOP", "MARGINBOTTOM"] as const) {
      const prop = getProp(props, name);
      if (prop !== undefined && typeof prop.value === "string" && !isSize(prop.value, { negative: name !== "LETTERSPACING" })) {
        this.reportError(
          "KL3026",
          `Invalid ${name} "${prop.value}" in ${context}: expected a size such as "2px" or "0.18em"`,
          prop.span,
          {
            description: `Change ${name} to "0px"`,
            edits: [
              {
                line: prop.span.line,
                column: prop.span.column,
                endLine: prop.span.endLine,
                endColumn: prop.span.endColumn,
                newText: `${name} "0px"`,
              },
            ],
          },
        );
      }
    }
    this.checkUrlProp(getProp(props, "BACKGROUNDIMAGE"), context);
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
      { inList: false, inForm: false, inRow: false, inTable: false, inSidebar: false, inCarousel: false, topLevel: true },
      inputIds,
    );
  }

  // ------------------------------------------------------------------
  // Kelik Data (spec 3.3): ACCOUNT / DATA / DATATABLE / DATAFORM
  // ------------------------------------------------------------------

  /** GitHub token shapes that must never appear in source (KL3030). */
  private static readonly TOKEN_RE =
    /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}/;

  /**
   * KL3030: a token-like string or a TOKEN property anywhere in the
   * source is a hard error. Tokens are entered at runtime on the
   * generated sign-in bar and stored only in the visitor's browser,
   * encrypted; a token in source would be published with the page.
   */
  private scanForSecrets(page: PageNode): void {
    const scanValue = (value: string, span: SourceSpan, valueSpan?: SourceSpan): void => {
      if (!Analyzer.TOKEN_RE.test(value)) return;
      this.reportError(
        "KL3030",
        "This looks like a GitHub token. Tokens must never appear in Kelik source — they would be published with the page. Enter the token at runtime on the sign-in bar instead, and revoke this token on GitHub now: it must be treated as exposed.",
        valueSpan ?? span,
        valueSpan === undefined
          ? undefined
          : {
              description: "Replace the token with a placeholder (then revoke the real token on GitHub)",
              edits: [
                {
                  line: valueSpan.line,
                  column: valueSpan.column,
                  endLine: valueSpan.endLine,
                  endColumn: valueSpan.endColumn,
                  newText: '"YOUR_TOKEN"',
                },
              ],
            },
      );
    };
    const scanProps = (props: Prop[]): void => {
      for (const prop of props) {
        if (prop.name === "TOKEN") {
          this.reportError(
            "KL3030",
            "A TOKEN property would publish a credential with the page. Remove it — GitHub tokens are entered at runtime on the sign-in bar and stored only in the visitor's browser, encrypted with their password.",
            prop.span,
            {
              description: "Remove the TOKEN property",
              edits: [
                {
                  line: prop.span.line,
                  column: 1,
                  endLine: prop.span.line + 1,
                  endColumn: 1,
                  newText: "",
                },
              ],
            },
          );
          continue;
        }
        if (typeof prop.value === "string") scanValue(prop.value, prop.span, prop.valueSpan);
      }
    };
    scanProps(page.head?.props ?? []);
    scanProps(page.style?.props ?? []);
    for (const rule of page.style?.rules ?? []) scanProps(rule.props);
    scanProps(page.account?.props ?? []);
    for (const table of page.data) {
      scanProps(table.props);
      if (table.repo !== null) scanValue(table.repo, table.span, table.repoSpan);
    }
    if (page.script !== null) {
      for (const line of page.script.lines) scanValue(line, page.script.span);
    }
    if (page.body !== null) {
      walkBody(page.body.children, (node) => {
        if (node.kind === "Leaf") scanValue(node.text, node.span, node.textSpan);
        if (node.kind === "Form" && node.title !== null) scanValue(node.title, node.span);
        if (node.kind === "Plugin" && node.text !== null) scanValue(node.text, node.span);
        if ("props" in node && node.props) scanProps(node.props);
      });
    }
  }

  /** Effective SUBMIT mode for a DATAFORM: form prop, else table prop, else "direct". */
  private effectiveSubmit(view: DataViewNode, table: DataNode | undefined): string {
    const own = getProp(view.props, "SUBMIT");
    if (own !== undefined && typeof own.value === "string") return own.value.trim().toLowerCase();
    const fromTable = table ? getProp(table.props, "SUBMIT") : undefined;
    if (fromTable !== undefined && typeof fromTable.value === "string")
      return fromTable.value.trim().toLowerCase();
    return "direct";
  }

  private checkSubmitProp(prop: Prop | undefined, context: string): void {
    if (prop === undefined) return;
    const value = typeof prop.value === "string" ? prop.value.trim().toLowerCase() : "";
    if ((SUBMIT_MODES as readonly string[]).includes(value)) return;
    const closest = closestMatch(value, SUBMIT_MODES);
    this.reportError(
      "KL3036",
      `Invalid SUBMIT "${String(prop.value)}" in ${context}: expected "direct" (commit the record, sign-in required) or "pr" (open a Pull Request for the owner to merge)`,
      prop.span,
      closest === null
        ? undefined
        : {
            description: `Change SUBMIT to "${closest}"`,
            edits: [
              {
                line: prop.span.line,
                column: prop.span.column,
                endLine: prop.span.endLine,
                endColumn: prop.span.endColumn,
                newText: `SUBMIT "${closest}"`,
              },
            ],
          },
    );
  }

  private checkData(page: PageNode): void {
    this.scanForSecrets(page);
    const tables = page.data;
    const views: DataViewNode[] = [];
    if (page.body !== null) {
      walkBody(page.body.children, (node) => {
        if (node.kind === "DataTable" || node.kind === "DataForm") views.push(node);
      });
    }
    if (tables.length === 0 && views.length === 0 && page.account === null) return;

    // ACCOUNT (KL3035).
    if (page.account !== null) {
      this.checkUnknownProps(page.account.props, new Set(["LOGIN"]), "ACCOUNT");
      this.checkDuplicateProps(page.account.props, "ACCOUNT");
      const login = getProp(page.account.props, "LOGIN");
      if (login === undefined) {
        this.reportError("KL3035", 'ACCOUNT block has no LOGIN: add LOGIN "github"', page.account.span, {
          description: 'Add LOGIN "github" to ACCOUNT',
          edits: [
            {
              line: page.account.span.line + 1,
              column: 1,
              endLine: page.account.span.line + 1,
              endColumn: 1,
              newText: '        LOGIN "github"\n',
            },
          ],
        });
      } else if (
        typeof login.value !== "string" ||
        !(LOGIN_MODES as readonly string[]).includes(login.value.trim().toLowerCase())
      ) {
        this.reportError(
          "KL3035",
          `Invalid LOGIN "${String(login.value)}" in ACCOUNT: the only supported sign-in is "github"`,
          login.span,
          {
            description: 'Change LOGIN to "github"',
            edits: [
              {
                line: login.span.line,
                column: login.span.column,
                endLine: login.span.endLine,
                endColumn: login.span.endColumn,
                newText: 'LOGIN "github"',
              },
            ],
          },
        );
      }
      if (tables.length === 0 && views.length === 0) {
        this.reportWarning(
          "KL3035",
          "ACCOUNT declares GitHub sign-in but the page has no DATA table: the sign-in bar will never appear",
          page.account.span,
        );
      }
    }

    // DATA tables (KL3031 schema, KL3032 repo, KL3033 privacy, KL3037 names).
    const byName = new Map<string, DataNode>();
    for (const table of tables) {
      if (!/^[a-z][a-z0-9-]*$/.test(table.name)) {
        const fixed = slugify(table.name) || "table";
        this.reportError(
          "KL3031",
          `Invalid DATA table name "${table.name}": table names become file names (data/<table>.json), so use lowercase letters, digits and hyphens, starting with a letter`,
          table.span,
          {
            description: `Rename the table to "${fixed}" (update DATATABLE/DATAFORM references too)`,
            edits: [
              {
                line: table.span.line,
                column: table.span.column + 6,
                endLine: table.span.line,
                endColumn: table.span.column + 6 + table.name.length,
                newText: fixed,
              },
            ],
          },
        );
      }
      if (byName.has(table.name)) {
        this.reportError(
          "KL3031",
          `Duplicate DATA table "${table.name}": each table name may be declared once`,
          table.span,
        );
      } else {
        byName.set(table.name, table);
      }
      if (table.fields.length === 0) {
        this.reportError(
          "KL3031",
          `DATA "${table.name}" declares no FIELDs: a table needs at least one FIELD line`,
          table.span,
          {
            description: 'Add FIELD "name" TEXT to the table',
            edits: [
              {
                line: table.span.line + 1,
                column: 1,
                endLine: table.span.line + 1,
                endColumn: 1,
                newText: '        FIELD "name" TEXT\n',
              },
            ],
          },
        );
      }
      if (table.repo === null) {
        this.reportError(
          "KL3032",
          `DATA "${table.name}" has no GitHub repository: write DATA "${table.name}" GITHUB "owner/repo" (create one with: kelik db create "${table.name}")`,
          table.span,
          {
            description: 'Add GITHUB "owner/repo" to the DATA line',
            edits: [
              {
                line: table.span.line,
                column: table.span.column + 6 + table.name.length + 1,
                endLine: table.span.line,
                endColumn: table.span.column + 6 + table.name.length + 1,
                newText: ' GITHUB "owner/repo"',
              },
            ],
          },
        );
      } else if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(table.repo)) {
        this.reportError(
          "KL3032",
          `Invalid GitHub repository "${table.repo}" in DATA "${table.name}": expected "owner/repo"`,
          table.repoSpan ?? table.span,
          table.repoSpan === undefined
            ? undefined
            : {
                description: 'Change the repository to "owner/repo"',
                edits: [
                  {
                    line: table.repoSpan.line,
                    column: table.repoSpan.column,
                    endLine: table.repoSpan.endLine,
                    endColumn: table.repoSpan.endColumn,
                    newText: '"owner/repo"',
                  },
                ],
              },
        );
      }
      this.checkUnknownProps(table.props, new Set(["GITHUB", "REPO", "SUBMIT"]), `DATA "${table.name}"`);
      this.checkDuplicateProps(table.props, `DATA "${table.name}"`);
      this.checkSubmitProp(getProp(table.props, "SUBMIT"), `DATA "${table.name}"`);

      let visibility = "private";
      const repoProp = getProp(table.props, "REPO");
      if (repoProp !== undefined) {
        const value = typeof repoProp.value === "string" ? repoProp.value.trim().toLowerCase() : "";
        if ((REPO_VISIBILITIES as readonly string[]).includes(value)) {
          visibility = value;
        } else {
          const closest = closestMatch(value, REPO_VISIBILITIES);
          this.reportError(
            "KL3032",
            `Invalid REPO "${String(repoProp.value)}" in DATA "${table.name}": expected "private" or "public"`,
            repoProp.span,
            closest === null
              ? undefined
              : {
                  description: `Change REPO to "${closest}"`,
                  edits: [
                    {
                      line: repoProp.span.line,
                      column: repoProp.span.column,
                      endLine: repoProp.span.endLine,
                      endColumn: repoProp.span.endColumn,
                      newText: `REPO "${closest}"`,
                    },
                  ],
                },
          );
        }
      }
      // kelik.json (written by `kelik db create`) records the
      // repository as it actually exists and wins over the source.
      const recorded = table.repo !== null ? this.dataRepos?.[table.repo] : undefined;
      const effectiveVisibility = recorded ?? visibility;

      const seenFields = new Set<string>();
      for (const field of table.fields) {
        if (!/^[a-z][a-z0-9_]*$/.test(field.name)) {
          const fixed = slugify(field.name).replace(/-/g, "_") || "field";
          this.reportError(
            "KL3037",
            `Invalid FIELD name "${field.name}" in DATA "${table.name}": field names become JSON keys, so use lowercase letters, digits and underscores, starting with a letter`,
            field.nameSpan ?? field.span,
            field.nameSpan === undefined
              ? undefined
              : {
                  description: `Rename the field to "${fixed}"`,
                  edits: [
                    {
                      line: field.nameSpan.line,
                      column: field.nameSpan.column,
                      endLine: field.nameSpan.endLine,
                      endColumn: field.nameSpan.endColumn,
                      newText: `"${fixed}"`,
                    },
                  ],
                },
          );
        } else if (field.name === "id" || field.name === "created" || field.name === "updated") {
          this.reportError(
            "KL3037",
            `FIELD name "${field.name}" in DATA "${table.name}" is reserved: every record already carries id, created and updated`,
            field.nameSpan ?? field.span,
            field.nameSpan === undefined
              ? undefined
              : {
                  description: `Rename the field to "${field.name}_value"`,
                  edits: [
                    {
                      line: field.nameSpan.line,
                      column: field.nameSpan.column,
                      endLine: field.nameSpan.endLine,
                      endColumn: field.nameSpan.endColumn,
                      newText: `"${field.name}_value"`,
                    },
                  ],
                },
          );
        }
        if (seenFields.has(field.name)) {
          this.reportError(
            "KL3031",
            `Duplicate FIELD "${field.name}" in DATA "${table.name}"`,
            field.span,
          );
        }
        seenFields.add(field.name);
        if (!FIELD_TYPES.includes(field.type.toUpperCase())) {
          const closest = closestMatch(field.type.toUpperCase(), FIELD_TYPES);
          this.reportError(
            "KL3031",
            `Invalid FIELD type "${field.type}" for "${field.name}" in DATA "${table.name}": allowed types are ${FIELD_TYPES.join(", ")}`,
            field.span,
            closest === null
              ? undefined
              : {
                  description: `Change the type of "${field.name}" to ${closest}`,
                  edits: [
                    {
                      line: field.span.line,
                      column: field.span.column,
                      endLine: field.span.endLine,
                      endColumn: field.span.endColumn,
                      newText: `FIELD "${field.name}" ${closest}${field.private ? " PRIVATE" : ""}${field.required ? " REQUIRED" : ""}`,
                    },
                  ],
                },
          );
        }
      }

      const privateFields = table.fields.filter((f) => f.private);
      if (effectiveVisibility === "public" && privateFields.length > 0) {
        const fromProject = recorded !== undefined;
        this.reportError(
          "KL3033",
          `DATA "${table.name}" declares PRIVATE field(s) ${privateFields.map((f) => `"${f.name}"`).join(", ")} but its repository ${table.repo ?? ""} is public${fromProject ? " (recorded in kelik.json)" : ""}. PRIVATE values are encrypted before storage, but a public repository exposes record counts, timestamps and every non-private field to the world — Kelik refuses to build this. Make the repository private${fromProject ? " on GitHub, then run kelik db status to refresh kelik.json" : ""}, or remove PRIVATE.`,
          repoProp?.span ?? table.span,
          !fromProject && repoProp !== undefined
            ? {
                description: 'Change REPO to "private" (and make the GitHub repository private)',
                edits: [
                  {
                    line: repoProp.span.line,
                    column: repoProp.span.column,
                    endLine: repoProp.span.endLine,
                    endColumn: repoProp.span.endColumn,
                    newText: 'REPO "private"',
                  },
                ],
              }
            : undefined,
        );
      }
    }

    // Views (KL3034 bindings/writes, KL3036 submit).
    const usedTables = new Set<string>();
    for (const view of views) {
      const label = view.kind === "DataTable" ? "DATATABLE" : "DATAFORM";
      this.checkUnknownProps(
        view.props,
        view.kind === "DataTable" ? new Set(["TITLE", "EDITABLE"]) : new Set(["TITLE", "SUBMIT", "BUTTON"]),
        label,
      );
      this.checkDuplicateProps(view.props, label);
      if (view.kind === "DataForm") this.checkSubmitProp(getProp(view.props, "SUBMIT"), "DATAFORM");
      if (view.kind === "DataTable") {
        const editable = getProp(view.props, "EDITABLE");
        if (
          editable !== undefined &&
          editable.value !== true &&
          editable.value !== false &&
          !(typeof editable.value === "string" && ["TRUE", "FALSE"].includes(editable.value.trim().toUpperCase()))
        ) {
          this.reportError(
            "KL3031",
            `Invalid EDITABLE "${String(editable.value)}" in DATATABLE "${view.table}": expected TRUE or FALSE`,
            editable.span,
            {
              description: 'Change EDITABLE to TRUE',
              edits: [
                {
                  line: editable.span.line,
                  column: editable.span.column,
                  endLine: editable.span.endLine,
                  endColumn: editable.span.endColumn,
                  newText: "EDITABLE TRUE",
                },
              ],
            },
          );
        }
      }
      const table = byName.get(view.table);
      if (table === undefined) {
        const closest = closestMatch(view.table, [...byName.keys()]);
        this.reportError(
          "KL3034",
          `${label} "${view.table}" names a table with no DATA block: declare DATA "${view.table}" GITHUB "owner/repo" first`,
          view.span,
          closest === null
            ? undefined
            : {
                description: `Bind the view to DATA "${closest}"`,
                edits: [
                  {
                    line: view.span.line,
                    column: view.span.column + label.length + 2,
                    endLine: view.span.line,
                    endColumn: view.span.column + label.length + 2 + view.table.length,
                    newText: closest,
                  },
                ],
              },
        );
        continue;
      }
      usedTables.add(view.table);
      const editableProp = getProp(view.props, "EDITABLE");
      const editable =
        view.kind === "DataTable" &&
        (editableProp?.value === true ||
          (typeof editableProp?.value === "string" && editableProp.value.trim().toUpperCase() === "TRUE"));
      const writes = view.kind === "DataTable" ? editable : this.effectiveSubmit(view, table) === "direct";
      if (writes && page.account === null) {
        this.reportError(
          "KL3034",
          `${label} "${view.table}" writes records (${view.kind === "DataTable" ? "EDITABLE TRUE" : 'SUBMIT "direct"'}) but the page has no ACCOUNT block: writes need GitHub sign-in. Add ACCOUNT with LOGIN "github", or use SUBMIT "pr" for public submissions.`,
          view.span,
          page.body === null
            ? undefined
            : {
                description: 'Add an ACCOUNT block with LOGIN "github"',
                edits: [
                  {
                    line: page.body.span.line,
                    column: 1,
                    endLine: page.body.span.line,
                    endColumn: 1,
                    newText: '    ACCOUNT\n        LOGIN "github"\n    END ACCOUNT\n',
                  },
                ],
              },
        );
      }
    }
    for (const table of tables) {
      if (!usedTables.has(table.name)) {
        this.reportWarning(
          "KL3034",
          `DATA "${table.name}" is never displayed: add DATATABLE "${table.name}" or DATAFORM "${table.name}" to the BODY`,
          table.span,
        );
      }
    }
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
          // Spec 3.1 heading accents: each segment must occur in
          // the heading text, in order, without overlapping, and
          // carry a valid colour.
          if (node.accents && node.accents.length > 0) {
            let cursor = 0;
            for (const accent of node.accents) {
              if (accent.text.length === 0) {
                this.reportError("KL3028", `Empty ACCENT segment in ${node.tag}: name a substring of the heading text`, accent.span);
                continue;
              }
              const at = node.text.indexOf(accent.text, cursor);
              if (at < 0) {
                this.reportError(
                  "KL3028",
                  `ACCENT segment "${accent.text}" does not occur in the ${node.tag} text "${node.text}" at or after position ${cursor}: segments must occur in order and must not overlap`,
                  accent.span,
                  {
                    description: `Change the ACCENT segment to an exact substring of "${node.text}"`,
                    edits: [
                      {
                        line: accent.span.line,
                        column: accent.span.column,
                        endLine: accent.span.endLine,
                        endColumn: accent.span.endColumn,
                        newText: `ACCENT "${node.text.slice(cursor, cursor + accent.text.length)}" "${accent.color}"`,
                      },
                    ],
                  },
                );
              } else {
                cursor = at + accent.text.length;
              }
              if (!isValidColorValue(accent.color)) {
                this.reportError(
                  "KL3028",
                  `Invalid ACCENT colour "${accent.color}": use a CSS colour such as "#1B5FD9"`,
                  accent.span,
                  {
                    description: `Replace "${accent.color}" with a CSS colour such as "#1B5FD9"`,
                    edits: [
                      {
                        line: accent.span.line,
                        column: accent.span.column,
                        endLine: accent.span.endLine,
                        endColumn: accent.span.endColumn,
                        newText: `ACCENT "${accent.text}" "#1B5FD9"`,
                      },
                    ],
                  },
                );
              }
            }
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
          // Spec 3.0 instance style props on the container itself.
          const instanceProps = node.props ?? [];
          if (instanceProps.length > 0) {
            this.checkUnknownProps(instanceProps, STYLE_PROPS, node.tag);
            this.checkDuplicateProps(instanceProps, node.tag);
            this.checkValueKinds(instanceProps, STYLE_PROP_SPECS, node.tag);
            this.checkStyleValues(instanceProps);
            this.checkLayoutStyleProps(instanceProps, node.tag, node.tag);
          }
          if (node.tag === "CALLBAR") {
            if (!context.topLevel) {
              this.reportWarning("KL3029", "CALLBAR is not a direct child of BODY: the mobile call bar belongs at page level", node.span);
            }
            const actions = node.children.filter((c) => c.kind === "Link" || c.kind === "Button");
            if (actions.length < 2 || actions.length > 4) {
              this.reportWarning("KL3029", `CALLBAR holds ${actions.length} action(s): a call bar takes 2 to 4 LINK/BUTTON actions`, node.span);
            }
            for (const child of node.children) {
              if (child.kind !== "Link" && child.kind !== "Button") {
                this.reportWarning("KL3029", `CALLBAR child is not a LINK or BUTTON: a call bar holds actions only`, child.span);
              }
            }
          }
          if (node.tag === "COLUMNS") {
            if (node.children.length < 2 || node.children.length > 4) {
              this.reportWarning(
                "KL3025",
                `COLUMNS has ${node.children.length} column ${node.children.length === 1 ? "child" : "children"}: a columns row holds 2 to 4 columns (each a DIV or SECTION)`,
                node.span,
              );
            }
            for (const child of node.children) {
              if (!(child.kind === "Container" && (child.tag === "DIV" || child.tag === "SECTION"))) {
                this.reportWarning(
                  "KL3025",
                  "COLUMNS child is not a DIV or SECTION: wrap each column's content in a DIV or SECTION",
                  child.span,
                );
              }
            }
          }
          if (node.tag === "CAROUSEL") {
            const slides = node.children.filter((c) => c.kind === "Slide");
            if (slides.length === 0) {
              this.reportWarning(
                "KL3025",
                "CAROUSEL has no SLIDE children: add SLIDE blocks with SOURCE and ALT",
                node.span,
              );
            }
            for (const child of node.children) {
              if (child.kind !== "Slide") {
                this.reportWarning(
                  "KL3025",
                  "CAROUSEL child is not a SLIDE: a carousel holds SLIDE blocks only",
                  child.span,
                );
              }
            }
          }
          // Hero background needs an accessible description (KL3027).
          const bgImage =
            getProp(instanceProps, "BACKGROUNDIMAGE") ??
            this.styleRuleProp(node.tag, "BACKGROUNDIMAGE");
          if (bgImage !== undefined) {
            const bgAlt =
              getProp(instanceProps, "BGALT") ?? this.styleRuleProp(node.tag, "BGALT");
            if (bgAlt === undefined) {
              this.reportWarning(
                "KL3027",
                `${node.tag} has a BACKGROUNDIMAGE but no BGALT: add BGALT "…" describing the background image for screen readers and search engines`,
                node.span,
              );
            }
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
              inCarousel: node.tag === "CAROUSEL" ? true : context.inCarousel,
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
        case "Video":
        case "Slide": {
          this.checkPropBlock(node, context, inputIds);
          break;
        }
        case "Plugin": {
          this.checkPluginNode(node, context, inputIds);
          break;
        }
        case "DataTable":
        case "DataForm": {
          // Kelik Data views are validated by checkData (KL3030–3037).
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
      // Spec 3.0 size validation for WIDTH / HEIGHT / RADIUS.
      const sizeCheck = (name: string, auto: boolean, example: string): void => {
        const prop = getProp(node.props, name);
        if (prop !== undefined && typeof prop.value === "string" && !isImageSize(prop.value, auto)) {
          this.reportError(
            "KL3026",
            `Invalid ${name} "${prop.value}" in IMAGE: expected a size such as "${example}" (px, em, rem or %)`,
            prop.span,
            {
              description: `Change ${name} to "${example}"`,
              edits: [
                {
                  line: prop.span.line,
                  column: prop.span.column,
                  endLine: prop.span.endLine,
                  endColumn: prop.span.endColumn,
                  newText: `${name} "${example}"`,
                },
              ],
            },
          );
        }
      };
      sizeCheck("WIDTH", false, "600px");
      sizeCheck("HEIGHT", true, "340px");
      sizeCheck("RADIUS", false, "12px");
      const position = getProp(node.props, "POSITION");
      if (position !== undefined && typeof position.value === "string") {
        const value = position.value.trim().toLowerCase();
        if (!IMAGE_POSITIONS.includes(value)) {
          const closest = closestMatch(value, [...IMAGE_POSITIONS]);
          this.reportError(
            "KL3010",
            `Invalid POSITION "${position.value}" in IMAGE: expected one of ${IMAGE_POSITIONS.join(", ")}`,
            position.span,
            closest === null
              ? undefined
              : {
                  description: `Change POSITION to "${closest}"`,
                  edits: [
                    {
                      line: position.span.line,
                      column: position.span.column,
                      endLine: position.span.endLine,
                      endColumn: position.span.endColumn,
                      newText: `POSITION "${closest}"`,
                    },
                  ],
                },
          );
        }
      }
    }

    if (kind === "Slide") {
      if (!context.inCarousel) {
        this.reportWarning(
          "KL3025",
          "SLIDE outside CAROUSEL: slides only rotate inside a CAROUSEL (this one renders as an image with its caption)",
          node.span,
        );
      }
      if (getProp(node.props, "ALT") === undefined) {
        this.reportWarning(
          "KL3014",
          "SLIDE missing ALT text: add ALT for accessibility",
          node.span,
        );
      }
    }

    // Spec 3.0 WIDTH "full" | size on BUTTON and LINK.
    if (kind === "Button" || kind === "Link") {
      const width = getProp(node.props, "WIDTH");
      if (width !== undefined && typeof width.value === "string") {
        const value = width.value.trim().toLowerCase();
        if (value !== "full" && !isSize(value)) {
          this.reportError(
            "KL3010",
            `Invalid WIDTH "${width.value}" in ${label}: expected "full" or a size such as "220px"`,
            width.span,
            {
              description: 'Change WIDTH to "full"',
              edits: [
                {
                  line: width.span.line,
                  column: width.span.column,
                  endLine: width.span.endLine,
                  endColumn: width.span.endColumn,
                  newText: 'WIDTH "full"',
                },
              ],
            },
          );
        }
      }
      const radius = getProp(node.props, "RADIUS");
      if (radius !== undefined && typeof radius.value === "string" && !isSize(radius.value)) {
        this.reportError(
          "KL3026",
          `Invalid RADIUS "${radius.value}" in ${label}: expected a size such as "999px"`,
          radius.span,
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

export interface AnalyzeOptions {
  /**
   * Repository visibility by "owner/repo", recorded in kelik.json
   * by `kelik db create`. When present it overrides the source
   * REPO prop for the KL3033 PRIVATE-in-public check, because it
   * reflects the repository as it actually exists on GitHub.
   */
  dataRepos?: Record<string, "public" | "private">;
}

export function analyze(
  ast: ProgramNode,
  registry?: PluginRegistry,
  options: AnalyzeOptions = {},
): Diagnostic[] {
  const analyzer = new Analyzer(registry, options);
  if (ast.page !== null) {
    analyzer.analyzePage(ast.page);
  }
  return analyzer.diagnostics;
}
