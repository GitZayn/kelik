/**
 * Kelik formatter (spec 3.10): deterministic canonical formatting.
 *
 * `kelik fmt` rewrites a .kelik file into canonical form:
 *
 *   - 4-space indentation per nesting level (PAGE and LAYOUT are
 *     transparent: their direct children sit at column 0, matching
 *     every file in examples/),
 *   - one space between tokens on a line, keywords in UPPERCASE,
 *   - named END lines (`END HEAD`, `END SECTION`, …; plugin blocks
 *     keep the bare `END` the parser expects for them),
 *   - property lines reordered into the canonical order of their
 *     block (the grammar-table order — see canonicalPropOrder),
 *   - blank lines collapsed to at most one, no trailing whitespace,
 *     exactly one trailing newline, LF line endings.
 *
 * Comments are preserved: a comment line directly above a property
 * line moves with that property when properties are reordered, and
 * trailing `//` comments stay on their line. SCRIPT block contents
 * are re-indented but otherwise untouched. Block order, string
 * contents, and blank-line placement (beyond collapsing runs) are
 * never changed: the formatter canonicalises presentation, not
 * structure.
 *
 * Idempotence is contractual: fmt(fmt(x)) === fmt(x). The printer
 * (printer.ts) remains the AST → source renderer for generated
 * code; the formatter works line-by-line over the author's source
 * so comments and layout survive. Structure (nesting depth, END
 * labels, property groups) comes from the parsed AST when the file
 * parses cleanly; for files with parse errors a tolerant line
 * scanner (scanBlocks, shared with the LSP server) supplies the
 * structure on a best-effort basis.
 */

import type { Diagnostic } from "./diagnostics.js";
import { hasErrors } from "./diagnostics.js";
import {
  ACTIONS,
  BODY_COMMANDS,
  BUSINESS_PROPS,
  COMMANDS,
  FIELD_TYPES,
  FORM_PROPS,
  HEAD_PROPS,
  INPUT_TYPES,
  ONDELETE_MODES,
  STYLE_PROPS,
  commandByName,
} from "./grammar.js";
import { parse, parseBodyFragment, parseLayoutFile, parseStylesFile } from "./parser.js";
import { KEYWORDS } from "./tokens.js";

export interface FormatOptions {
  /** Spaces per nesting level (default 4, the canonical Kelik indent). */
  indentSize?: number;
}

export interface FormatResult {
  /** The formatted source. */
  output: string;
  /** True when the output differs from the input. */
  changed: boolean;
  /** Parse diagnostics of the input (formatting never fails on them). */
  diagnostics: Diagnostic[];
}

/* ------------------------------------------------------------------ */
/* Line scanning                                                       */
/* ------------------------------------------------------------------ */

export interface LineToken {
  text: string;
  isString: boolean;
  /** 0-based character offset of the token start within the line. */
  start: number;
  /** 0-based character offset just past the token end. */
  end: number;
}

export interface ScannedLineText {
  /** Code tokens on the line (empty for blank/comment lines). */
  tokens: LineToken[];
  /** Trailing or whole-line comment (`//…`), when present. */
  comment: string | null;
  /** True when the line holds characters outside the Kelik lexicon. */
  weird: boolean;
  /** Leading-whitespace width of the original line. */
  originalIndent: number;
}

function isWordChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
}

/**
 * Split one physical line into code tokens and an optional comment.
 * String literals are kept verbatim (escapes included); `//` inside
 * a string is not a comment. Lines with characters the lexer would
 * reject (KL1002) are flagged `weird` and preserved as-is.
 */
export function scanLineText(raw: string): ScannedLineText {
  const tokens: LineToken[] = [];
  let comment: string | null = null;
  let weird = false;
  let i = 0;
  const originalIndent = raw.length - raw.trimStart().length;
  while (i < raw.length) {
    const ch = raw.charAt(i);
    if (ch === " " || ch === "\t") {
      i += 1;
      continue;
    }
    if (ch === "/" && raw.charAt(i + 1) === "/") {
      comment = raw.slice(i).trimEnd();
      break;
    }
    if (ch === '"') {
      const start = i;
      i += 1;
      while (i < raw.length) {
        const c = raw.charAt(i);
        if (c === "\\") {
          i += 2;
          continue;
        }
        i += 1;
        if (c === '"') break;
      }
      tokens.push({ text: raw.slice(start, i), isString: true, start, end: i });
      continue;
    }
    if (isWordChar(ch)) {
      const start = i;
      while (i < raw.length && isWordChar(raw.charAt(i))) i += 1;
      // Namespaced plugin commands (plugin:NAME) stay one token.
      if (raw.charAt(i) === ":" && i + 1 < raw.length && isWordChar(raw.charAt(i + 1))) {
        i += 1;
        while (i < raw.length && isWordChar(raw.charAt(i))) i += 1;
      }
      tokens.push({ text: raw.slice(start, i), isString: false, start, end: i });
      continue;
    }
    weird = true;
    i += 1;
  }
  return { tokens, comment, weird, originalIndent };
}

/** Words the formatter uppercases: every keyword, command, property
 *  name and structural word of the language. Identifiers that are
 *  not language words (USE prop names, plugin commands) keep their
 *  author's case. */
const UPPERCASE_WORDS: ReadonlySet<string> = (() => {
  const words = new Set<string>(KEYWORDS);
  for (const command of COMMANDS) {
    words.add(command.name);
    for (const prop of command.props) words.add(prop.name);
  }
  for (const props of [HEAD_PROPS, BUSINESS_PROPS, FORM_PROPS, STYLE_PROPS]) {
    for (const prop of props) words.add(prop.name);
  }
  for (const word of [
    ...ACTIONS,
    ...INPUT_TYPES,
    ...FIELD_TYPES,
    ...ONDELETE_MODES,
    "END", "EXTENDS", "TOKEN", "GITHUB", "SUPABASE", "MYSQL", "POSTGRES",
    "CALL", "ON", "INSERT", "UPDATE", "DELETE", "ACCENT",
    "HOVER", "FOCUS", "MOBILE", "TABLET",
    "PRIVATE", "ENCRYPTED", "PERUSER", "ONDELETE", "PUBLIC", "AUTHENTICATED",
    "CLICK", "TOGGLE", "SHOW", "HIDE", "OPEN", "CLOSE", "COPY", "SHARE",
    "TRUE", "FALSE",
  ]) {
    words.add(word);
  }
  return words;
})();

function normalizeToken(token: LineToken): string {
  if (token.isString) return token.text;
  const upper = token.text.toUpperCase();
  return UPPERCASE_WORDS.has(upper) ? upper : token.text;
}

/* ------------------------------------------------------------------ */
/* Tolerant block scanner (broken files + LSP context)                 */
/* ------------------------------------------------------------------ */

export interface ScannedLine {
  /** 1-based line number. */
  line: number;
  kind: "blank" | "comment" | "code";
  /** First code word, uppercased (null for blank/comment lines). */
  firstWord: string | null;
  /** Canonical nesting depth of this line. */
  depth: number;
  /** Enclosing block names, outermost first (PAGE/LAYOUT included). */
  blockStack: string[];
  /** True when this line is an END line. */
  isEnd: boolean;
  /** Block name this line opens, when it opens one. */
  opensBlock: string | null;
  text: ScannedLineText;
}

const ALWAYS_BLOCK = new Set([
  "PAGE", "HEAD", "STYLE", "STYLES", "BODY", "SCRIPT", "BUSINESS",
  "ACCOUNT", "DATA", "COMPONENT", "FONT", "ACTION", "PAYMENT",
  "FUNCTION", "SCHEDULE", "FORM", "HEADER", "NAV", "MAIN", "SECTION",
  "FOOTER", "DIV", "LIST", "TABLE", "SIDEBAR", "ROW", "COLUMNS",
  "CAROUSEL", "CALLBAR", "TABS", "ACCORDION", "PLAYGROUND", "MODAL",
  "TAB", "PRESET", "OPENHOURS", "CLASS",
  "STEP", "STEPS", "MOSAIC", "CONSENT", "SHOP", "PRODUCT", "DISCOUNT",
  "BIND", "QUERY", "TEMPLATE",
  "PULLQUOTE", "FOOTNOTES", "READMORE", "POSTTITLE", "POSTCONTENT",
  "POSTEXCERPT", "POSTIMAGE", "POSTDATE", "POSTAUTHOR",
  "POSTCATEGORIES", "POSTTAGS", "POSTNAV", "COMMENTS", "COMMENTFORM",
  "LOGINOUT", "PAGELIST", "ARCHIVES", "CATEGORIES", "TAGCLOUD",
  "LATESTCOMMENTS", "CALENDAR", "RSS", "AVATAR",
  "ATTRIBUTE", "VARIATION", "SHIPPING", "TAX", "CHECKOUTFIELD", "FXRATE",
]);

/** Block form when written without a string argument. */
const BARE_BLOCK = new Set([
  "IMAGE", "LINK", "BUTTON", "INPUT", "VIDEO", "SLIDE", "AUDIO",
  "H1", "H2", "H3", "P", "TEXT", "ITEM", "CODE", "CELL",
]);

/** Block form only when the following lines are its props/children. */
const MAYBE_BLOCK = new Set([
  "DATATABLE", "DATAFORM", "DATASTATS", "COUNTDOWN", "CALL",
  "PAYBUTTON", "USE", "EXTENSION", "ITEM", "COUNTER", "BACKTOTOP",
]);

const CLASS_VARIANTS = new Set(["HOVER", "ACTIVE", "FOCUS", "MOBILE", "TABLET"]);
const TRANSPARENT_BLOCKS = new Set(["PAGE", "LAYOUT"]);

function firstWordOf(text: ScannedLineText): string | null {
  const first = text.tokens[0];
  return first && !first.isString ? first.text.toUpperCase() : null;
}

function hasStringAfterFirst(text: ScannedLineText): boolean {
  return text.tokens.slice(1).some((t) => t.isString);
}

/**
 * Scan source line by line, tracking block nesting tolerantly.
 * Never throws and never requires the file to parse: block openers
 * are recognised from the grammar tables, with the next line's
 * shape (and, as a last resort, its original indentation) breaking
 * ties for commands that have both inline and block forms. The
 * formatter uses this for files with parse errors; the LSP server
 * uses it for hover/completion context while code is being typed.
 */
export function scanBlocks(source: string): ScannedLine[] {
  const rawLines = source.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const texts = rawLines.map(scanLineText);
  const result: ScannedLine[] = [];
  const stack: string[] = [];

  const depthOf = (): number => stack.filter((n) => !TRANSPARENT_BLOCKS.has(n)).length;
  const nextCodeIndex = (from: number): number => {
    for (let j = from + 1; j < texts.length; j += 1) {
      if ((texts[j] as ScannedLineText).tokens.length > 0) return j;
    }
    return -1;
  };

  const opensBlock = (index: number, word: string): boolean => {
    const text = texts[index] as ScannedLineText;
    const top = stack[stack.length - 1];
    if (top === "SCRIPT") return false;
    if (word === "LAYOUT") return stack.length === 0;
    // CLASS "name" opens a class block only inside STYLES; on an
    // element it is the CLASS "card" style prop line.
    if (word === "CLASS") return top === "STYLES";
    if (top === "STYLE" && text.tokens.length === 1 && commandByName(word) !== undefined) {
      return true; // element style rule
    }
    if (top === "CLASS" && CLASS_VARIANTS.has(word) && text.tokens.length === 1) return true;
    if (ALWAYS_BLOCK.has(word)) return true;
    if (BARE_BLOCK.has(word) && !hasStringAfterFirst(text) && !MAYBE_BLOCK.has(word)) return true;
    if (MAYBE_BLOCK.has(word)) {
      const next = nextCodeIndex(index);
      if (next === -1) return false;
      const nextText = texts[next] as ScannedLineText;
      const nextWord = firstWordOf(nextText);
      if (nextWord === "END" || nextWord === null) return false;
      const spec = commandByName(word);
      if (spec && spec.props.some((p) => p.name === nextWord)) return true;
      if (word === "USE") {
        const isValueLine =
          nextText.tokens.length >= 2 && !BODY_COMMANDS.includes(nextWord) && nextWord !== "END";
        if (isValueLine) return true;
      }
      // Last resort: the author indented the following line deeper.
      return nextText.originalIndent > text.originalIndent;
    }
    // Plugin commands and unknown words: a bare word opens a block,
    // a word with a string argument is a leaf.
    if (text.tokens.length === 1 && !text.tokens[0]?.isString) return true;
    return false;
  };

  for (let i = 0; i < rawLines.length; i += 1) {
    const text = texts[i] as ScannedLineText;
    const word = firstWordOf(text);
    if (text.tokens.length === 0) {
      result.push({
        line: i + 1,
        kind: text.comment !== null ? "comment" : "blank",
        firstWord: null,
        depth: depthOf(),
        blockStack: [...stack],
        isEnd: false,
        opensBlock: null,
        text,
      });
      continue;
    }
    if (word === "END") {
      const nameToken = text.tokens[1];
      const name = nameToken && !nameToken.isString ? nameToken.text.toUpperCase() : null;
      const at = name !== null ? stack.lastIndexOf(name) : -1;
      if (at >= 0) stack.length = at;
      else if (stack.length > 0) stack.pop();
      result.push({
        line: i + 1,
        kind: "code",
        firstWord: word,
        depth: depthOf(),
        blockStack: [...stack],
        isEnd: true,
        opensBlock: null,
        text,
      });
      continue;
    }
    const depth = depthOf();
    const enclosing = [...stack];
    let opened: string | null = null;
    if (word !== null && opensBlock(i, word)) {
      opened = word;
      stack.push(word);
    }
    result.push({
      line: i + 1,
      kind: "code",
      firstWord: word,
      depth,
      blockStack: enclosing,
      isEnd: false,
      opensBlock: opened,
      text,
    });
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* AST structure extraction                                            */
/* ------------------------------------------------------------------ */

interface AstBlock {
  kind: string;
  line: number;
  endLine: number;
  /** Canonical END label, or null for the bare plugin END. */
  endLabel: string | null;
  transparent: boolean;
}

interface AstPropGroup {
  /** Canonical prop order for this group, or null to keep order. */
  order: string[] | null;
  props: { name: string; line: number }[];
}

interface AstStructure {
  blocks: AstBlock[];
  propGroups: AstPropGroup[];
  /** Lines strictly inside a SCRIPT block (content preserved). */
  scriptLines: Set<number>;
}

const END_LABELS: Record<string, string | null> = {
  Page: "PAGE", Layout: "LAYOUT", Head: "HEAD", Style: "STYLE",
  Styles: "STYLES", Class: "CLASS", Body: "BODY", Script: "SCRIPT",
  Business: "BUSINESS", Account: "ACCOUNT", Font: "FONT", Data: "DATA",
  Action: "ACTION", Payment: "PAYMENT", Component: "COMPONENT",
  Function: "FUNCTION", Schedule: "SCHEDULE", Form: "FORM",
  Image: "IMAGE", Link: "LINK", Button: "BUTTON", Input: "INPUT",
  Video: "VIDEO", Slide: "SLIDE", Audio: "AUDIO", Tabs: "TABS", Tab: "TAB",
  Playground: "PLAYGROUND", Preset: "PRESET", Accordion: "ACCORDION",
  AccordionItem: "ITEM", Modal: "MODAL", Countdown: "COUNTDOWN",
  OpenHours: "OPENHOURS", LiveContent: "LIVECONTENT", Use: "USE", Call: "CALL",
  PayButton: "PAYBUTTON", DataTable: "DATATABLE", DataForm: "DATAFORM",
  DataStats: "DATASTATS", Plugin: null,
  Counter: "COUNTER", FormStep: "STEP", Steps: "STEPS", Mosaic: "MOSAIC", Shop: "SHOP",
  Consent: "CONSENT", BackToTop: "BACKTOTOP", Custom: "CUSTOM",
};

const KIND_TO_COMMAND: Record<string, string> = {
  Image: "IMAGE", Link: "LINK", Button: "BUTTON", Input: "INPUT",
  Video: "VIDEO", Slide: "SLIDE", Audio: "AUDIO", DataTable: "DATATABLE",
  DataForm: "DATAFORM", DataStats: "DATASTATS", Tabs: "TABS",
  Accordion: "ACCORDION", Modal: "MODAL", Playground: "PLAYGROUND",
  Countdown: "COUNTDOWN", OpenHours: "OPENHOURS", LiveContent: "LIVECONTENT", Call: "CALL",
  PayButton: "PAYBUTTON", Action: "ACTION", Function: "FUNCTION",
  Schedule: "SCHEDULE", Payment: "PAYMENT", Account: "ACCOUNT",
  Font: "FONT", Data: "DATA",
  Counter: "COUNTER", Steps: "STEPS", Mosaic: "MOSAIC", Shop: "SHOP",
  Consent: "CONSENT", BackToTop: "BACKTOTOP", Custom: "CUSTOM",
};

/**
 * The canonical property order of a block: the order its properties
 * are declared in the grammar tables (grammar.ts). HEAD uses
 * HEAD_PROPS order, BUSINESS uses BUSINESS_PROPS, FORM uses
 * FORM_PROPS followed by STYLE_PROPS (its instance style props),
 * style contexts (STYLE, element rules, CLASS blocks and variants,
 * container instance props, heading block props) use STYLE_PROPS,
 * and every other prop block uses its command's prop table.
 * Properties absent from the table keep their relative order after
 * the known ones. Blocks whose props have no table (plugins, USE
 * values, COMPONENT PROP declarations) are not reordered.
 */
export function canonicalPropOrder(kind: string): string[] | null {
  switch (kind) {
    case "Head":
      return HEAD_PROPS.map((p) => p.name);
    case "Business":
      return BUSINESS_PROPS.map((p) => p.name);
    case "Form":
      return [...FORM_PROPS.map((p) => p.name), ...STYLE_PROPS.map((p) => p.name)];
    case "Style":
    case "StyleRule":
    case "Class":
    case "ClassVariant":
    case "Container":
    case "Leaf":
      return STYLE_PROPS.map((p) => p.name);
    default: {
      const command = KIND_TO_COMMAND[kind];
      if (command === undefined) return null;
      const spec = commandByName(command);
      if (!spec || spec.props.length === 0) return null;
      return spec.props.map((p) => p.name);
    }
  }
}

interface SpanLike {
  line: number;
  endLine: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function spanOf(value: Record<string, unknown>): SpanLike | null {
  const span = value.span;
  if (!isRecord(span)) return null;
  const line = span.line;
  const endLine = span.endLine;
  if (typeof line !== "number" || typeof endLine !== "number") return null;
  return { line, endLine };
}

/** Extract blocks, prop groups and SCRIPT ranges from an AST. */
function extractStructure(root: unknown): AstStructure {
  const blocks: AstBlock[] = [];
  const propGroups: AstPropGroup[] = [];
  const scriptLines = new Set<number>();
  const seen = new Set<unknown>();

  const visit = (value: unknown, generatedSpan: SpanLike | null = null): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, generatedSpan);
      return;
    }
    if (!isRecord(value) || seen.has(value)) return;
    seen.add(value);

    const kind = typeof value.kind === "string" ? value.kind : null;
    const span = spanOf(value);
    // Generated descendants of a Builder block construct share the
    // construct's whole span; they have no authored lines, so they
    // contribute no block/prop structure (real children, with their
    // own smaller spans, still do).
    const generated =
      generatedSpan !== null && span !== null &&
      span.line === generatedSpan.line && span.endLine === generatedSpan.endLine;
    const childGeneratedSpan =
      isRecord(value.origin) && span !== null ? span : generatedSpan;

    if (!generated && kind !== null && kind !== "Program" && span !== null && span.endLine > span.line) {
      let endLabel: string | null;
      if (isRecord(value.origin) && typeof value.origin.command === "string") {
        // Builder block construct normalised onto this node: the
        // authored END label is the construct name.
        endLabel = value.origin.command;
      } else if (kind === "Container" || kind === "Leaf") {
        endLabel = typeof value.tag === "string" ? value.tag : null;
      } else if (kind === "Bind") {
        // QUERY normalises onto the Bind node with a QUERY marker.
        const props = Array.isArray(value.props) ? value.props : [];
        endLabel = props.some(
          (prop) => isRecord(prop) && prop.name === "QUERY" &&
            (prop.value === true || String(prop.value).toLowerCase() === "true"),
        ) ? "QUERY" : "BIND";
      } else if (kind === "StyleRule") {
        endLabel = typeof value.selector === "string" ? value.selector : null;
      } else {
        endLabel = END_LABELS[kind] ?? null;
      }
      blocks.push({
        kind,
        line: span.line,
        endLine: span.endLine,
        endLabel,
        transparent: kind === "Page" || kind === "Layout",
      });
      if (kind === "Script") {
        for (let l = span.line + 1; l < span.endLine; l += 1) scriptLines.add(l);
      }
    }

    // CLASS variants carry no kind of their own; name them from the key.
    if (kind === "Class" && isRecord(value.variants)) {
      for (const [name, variant] of Object.entries(value.variants)) {
        if (!isRecord(variant)) continue;
        const vSpan = spanOf(variant);
        if (vSpan !== null && vSpan.endLine > vSpan.line) {
          blocks.push({
            kind: "ClassVariant",
            line: vSpan.line,
            endLine: vSpan.endLine,
            endLabel: name.toUpperCase(),
            transparent: false,
          });
        }
        collectProps(variant, "ClassVariant");
      }
    }

    if (kind !== null && !generated && !isRecord(value.origin)) collectProps(value, kind);
    for (const [key, entry] of Object.entries(value)) {
      if (key === "origin" || key === "fallback") continue;
      visit(entry, childGeneratedSpan);
    }
  };

  const collectProps = (node: Record<string, unknown>, kind: string): void => {
    const props = node.props;
    if (!Array.isArray(props) || props.length === 0) return;
    const collected: { name: string; line: number }[] = [];
    for (const prop of props) {
      if (!isRecord(prop) || typeof prop.name !== "string") return;
      const pSpan = spanOf(prop);
      if (pSpan === null) return;
      collected.push({ name: prop.name, line: pSpan.line });
    }
    propGroups.push({ order: canonicalPropOrder(kind), props: collected });
  };

  visit(root);
  return { blocks, propGroups, scriptLines };
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

interface ChosenParse {
  structure: AstStructure | null;
  /** True when the chosen parse reported no errors. */
  clean: boolean;
  diagnostics: Diagnostic[];
}

/** Pick the parse that best explains the file (page, layout, styles
 *  file, or INCLUDE partial), preferring error-free parses. */
function chooseParse(source: string): ChosenParse {
  const page = parse(source);
  if (page.ast?.page && !hasErrors(page.diagnostics)) {
    return { structure: extractStructure(page.ast), clean: true, diagnostics: page.diagnostics };
  }
  const layout = parseLayoutFile(source);
  if (layout.layout && !hasErrors(layout.diagnostics)) {
    return { structure: extractStructure(layout.layout), clean: true, diagnostics: layout.diagnostics };
  }
  const styles = parseStylesFile(source);
  if (styles.styles && !hasErrors(styles.diagnostics)) {
    return { structure: extractStructure(styles.styles), clean: true, diagnostics: styles.diagnostics };
  }
  const fragment = parseBodyFragment(source);
  if (fragment.children.length > 0 && !hasErrors(fragment.diagnostics)) {
    return { structure: extractStructure(fragment.children), clean: true, diagnostics: fragment.diagnostics };
  }
  // Broken file: keep whichever structure explains the most, and let
  // the tolerant scanner drive indentation.
  if (page.ast?.page) {
    return { structure: extractStructure(page.ast), clean: false, diagnostics: page.diagnostics };
  }
  if (layout.layout) {
    return { structure: extractStructure(layout.layout), clean: false, diagnostics: layout.diagnostics };
  }
  if (fragment.children.length > 0) {
    return { structure: extractStructure(fragment.children), clean: false, diagnostics: fragment.diagnostics };
  }
  if (styles.styles) {
    return { structure: extractStructure(styles.styles), clean: false, diagnostics: styles.diagnostics };
  }
  return { structure: null, clean: false, diagnostics: page.diagnostics };
}

/** Depth of a line from AST block intervals. */
function astDepth(blocks: AstBlock[], line: number): number {
  let depth = 0;
  let isEnd = false;
  for (const block of blocks) {
    if (block.transparent) continue;
    if (block.line < line && line <= block.endLine) depth += 1;
    if (block.endLine === line && block.line < line) isEnd = true;
  }
  return isEnd ? depth - 1 : depth;
}

/**
 * Format Kelik source into canonical form. Never throws: files
 * with parse errors are formatted best-effort (structure from the
 * tolerant scanner, property order from whatever AST was recovered)
 * and the parse diagnostics are returned alongside.
 */
export function formatSource(source: string, options: FormatOptions = {}): FormatResult {
  const indentSize = options.indentSize ?? 4;
  const indentOf = (depth: number): string => " ".repeat(Math.max(0, depth) * indentSize);

  const normalized = source.replace(/^\uFEFF/, "");
  const rawLines = normalized.split(/\r\n|\r|\n/);
  const scanned = scanBlocks(normalized);
  const { structure, clean, diagnostics } = chooseParse(normalized);
  const blocks = structure?.blocks ?? [];
  const scriptLines = structure?.scriptLines ?? new Set<number>();

  // Canonical END labels by line (AST first, scanner as fallback).
  const endLabels = new Map<number, string | null>();
  for (const block of blocks) endLabels.set(block.endLine, block.endLabel);

  const depthFor = (line: number): number => {
    if (clean && structure !== null) return astDepth(blocks, line);
    return (scanned[line - 1] as ScannedLine).depth;
  };

  // Depth for comment lines: the following code line's depth, except
  // before an END line where the comment belongs to the block body.
  const commentDepthFor = (line: number): number => {
    for (let l = line + 1; l <= rawLines.length; l += 1) {
      const next = scanned[l - 1] as ScannedLine;
      if (next.kind !== "code") continue;
      return next.isEnd ? depthFor(l) + 1 : depthFor(l);
    }
    for (let l = line - 1; l >= 1; l -= 1) {
      const prev = scanned[l - 1] as ScannedLine;
      if (prev.kind === "code") return depthFor(l);
    }
    return 0;
  };

  const renderCodeLine = (line: number): string => {
    const entry = scanned[line - 1] as ScannedLine;
    const text = entry.text;
    const raw = (rawLines[line - 1] as string).trim();
    if (scriptLines.has(line)) return `${indentOf(depthFor(line))}${raw}`;
    if (text.weird || text.tokens.length === 0) return `${indentOf(depthFor(line))}${raw}`;
    // USE values, CALL parameters and plugin props carry author
    // identifiers as their first word (USE prop names are matched
    // against COMPONENT PROP declarations), so their case is
    // preserved instead of uppercased like language words.
    const top = entry.blockStack[entry.blockStack.length - 1];
    const preserveFirst =
      top !== undefined &&
      (top === "USE" || top === "CALL" || top.includes(":") || commandByName(top) === undefined) &&
      !(entry.firstWord !== null && BODY_COMMANDS.includes(entry.firstWord));
    const renderTokens = (): string =>
      text.tokens
        .map((token, index) => (index === 0 && preserveFirst ? token.text : normalizeToken(token)))
        .join(" ");
    let code: string;
    if (entry.isEnd) {
      // Canonical END labels come from the AST only when the file
      // parsed cleanly; on a broken file the parser's recovery may
      // have matched this END to a different block, and relabeling
      // it would rewrite the author's structure (and break
      // idempotence). Broken files keep their END text.
      const label = clean ? endLabels.get(line) : undefined;
      code = label !== undefined ? (label === null ? "END" : `END ${label}`) : renderTokens();
    } else {
      code = renderTokens();
    }
    const comment = text.comment !== null ? `  ${text.comment}` : "";
    return `${indentOf(depthFor(line))}${code}${comment}`;
  };

  const renderLine = (line: number): string => {
    const entry = scanned[line - 1] as ScannedLine;
    if (entry.kind === "comment") {
      return `${indentOf(commentDepthFor(line))}${entry.text.comment ?? ""}`;
    }
    return renderCodeLine(line);
  };

  // Property reordering: runs of prop lines within one AST prop
  // group. Comment lines directly above a prop travel with it; a
  // blank line or any other code line ends the run.
  interface RunItem {
    propLine: number;
    /** Comment lines attached above the prop (original line numbers). */
    attached: number[];
    orderIndex: number;
    originalIndex: number;
  }
  const runs = new Map<number, { items: RunItem[]; lastLine: number }>();
  const consumedByRun = new Set<number>();
  for (const group of structure?.propGroups ?? []) {
    if (group.order === null || group.props.length < 2) continue;
    const orderIndex = new Map(group.order.map((name, i) => [name, i]));
    const sorted = [...group.props].sort((a, b) => a.line - b.line);
    let run: RunItem[] = [];
    let runStart = -1;
    const flush = (): void => {
      if (run.length >= 2) {
        const reordered = [...run].sort(
          (a, b) => a.orderIndex - b.orderIndex || a.originalIndex - b.originalIndex,
        );
        const changedOrder = reordered.some((item, i) => item !== run[i]);
        if (changedOrder) {
          runs.set(runStart, { items: reordered, lastLine: (run[run.length - 1] as RunItem).propLine });
          for (const item of run) {
            consumedByRun.add(item.propLine);
            for (const attachedLine of item.attached) consumedByRun.add(attachedLine);
          }
        }
      }
      run = [];
      runStart = -1;
    };
    sorted.forEach((prop, originalIndex) => {
      const item: RunItem = {
        propLine: prop.line,
        attached: [],
        orderIndex: orderIndex.get(prop.name) ?? Number.POSITIVE_INFINITY,
        originalIndex,
      };
      if (run.length === 0) {
        run = [item];
        runStart = prop.line;
        return;
      }
      const prevLine = (run[run.length - 1] as RunItem).propLine;
      let continues = true;
      const between: number[] = [];
      for (let l = prevLine + 1; l < prop.line; l += 1) {
        const betweenEntry = scanned[l - 1] as ScannedLine;
        if (betweenEntry.kind === "comment") between.push(l);
        else continues = false;
      }
      if (continues) {
        item.attached = between;
        run.push(item);
      } else {
        flush();
        run = [item];
        runStart = prop.line;
      }
    });
    flush();
  }

  const out: string[] = [];
  let pendingBlank = false;
  const pushLine = (rendered: string): void => {
    if (pendingBlank && out.length > 0) out.push("");
    pendingBlank = false;
    out.push(rendered);
  };

  for (let line = 1; line <= rawLines.length; line += 1) {
    const entry = scanned[line - 1] as ScannedLine;
    if (entry.kind === "blank") {
      pendingBlank = true;
      continue;
    }
    const run = runs.get(line);
    if (run !== undefined) {
      for (const item of run.items) {
        for (const attachedLine of item.attached) pushLine(renderLine(attachedLine));
        pushLine(renderCodeLine(item.propLine));
      }
      line = run.lastLine;
      continue;
    }
    if (consumedByRun.has(line)) continue;
    pushLine(renderLine(line));
  }

  const output = out.length === 0 ? "" : `${out.join("\n")}\n`;
  return { output, changed: output !== source, diagnostics };
}

export interface FormatCheckResult {
  formatted: boolean;
  /** Human summary of what formatting would change ("" when formatted). */
  summary: string;
}

/**
 * The `kelik fmt --check` verdict: whether the source is already in
 * canonical form, plus a compact summary of the first differences.
 */
export function checkFormatted(source: string, options: FormatOptions = {}): FormatCheckResult {
  const { output, changed } = formatSource(source, options);
  if (!changed) return { formatted: true, summary: "" };
  const before = source.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const after = output.split(/\r\n|\r|\n/);
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let beforeEnd = before.length;
  let afterEnd = after.length;
  while (beforeEnd > start && afterEnd > start && before[beforeEnd - 1] === after[afterEnd - 1]) {
    beforeEnd -= 1;
    afterEnd -= 1;
  }
  const removed = beforeEnd - start;
  const added = afterEnd - start;
  const lines: string[] = [
    `not formatted: ${removed} line${removed === 1 ? "" : "s"} would change (first difference at line ${start + 1})`,
  ];
  const show = Math.min(3, Math.max(removed, added));
  for (let i = 0; i < show; i += 1) {
    if (i < removed) lines.push(`  - ${before[start + i]}`);
    if (i < added) lines.push(`  + ${after[start + i]}`);
  }
  if (Math.max(removed, added) > show) lines.push("  …");
  return { formatted: false, summary: lines.join("\n") };
}
