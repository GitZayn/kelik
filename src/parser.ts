/**
 * Kelik recursive-descent parser.
 *
 * The language is line-oriented: every command occupies one line, blocks
 * are closed by END (optionally `END <NAME>`), and properties are
 * `NAME value` lines inside HEAD / STYLE / prop blocks.
 *
 * Error handling: the parser never throws. On an error it records a
 * Diagnostic and recovers by skipping to the next Newline token, so a
 * single pass can report several independent mistakes. It always builds
 * a best-effort AST; `ast` is null only when no PAGE block exists at all.
 *
 * Note on KL3005 (duplicate HEAD/STYLE/BODY/SCRIPT): the AST stores a
 * single slot per block kind, so a duplicate cannot survive into the
 * tree for the semantic analyzer to find. The parser therefore emits
 * KL3005 itself, keeps the FIRST block, and discards later duplicates
 * (still parsing them so token consumption stays in sync).
 */

import { error, spanAt, warning } from "./diagnostics.js";
import type { Diagnostic, FixSuggestion, SourceSpan } from "./diagnostics.js";
import { SPEC_VERSION } from "./grammar.js";
import type {
  AccountNode,
  BodyNode,
  BodyNode_,
  ContainerNode,
  ContainerTag,
  DataFieldNode,
  DataNode,
  DataViewNode,
  FormNode,
  HeadNode,
  LeafNode,
  LeafTag,
  PageNode,
  PluginNode,
  ProgramNode,
  Prop,
  PropBlockKind,
  PropBlockNode,
  ScriptNode,
  StyleNode,
  StyleRuleNode,
} from "./ast.js";
import { tokenize } from "./lexer.js";
import type { Token } from "./tokens.js";
import type { PluginRegistry } from "./plugins.js";

export interface ParseResult {
  ast: ProgramNode | null;
  diagnostics: Diagnostic[];
}

const LEAF_TAGS: ReadonlySet<string> = new Set(["H1", "H2", "H3", "P", "TEXT", "ITEM", "CODE", "CELL"]);

const CONTAINER_TAGS: ReadonlySet<string> = new Set([
  "HEADER",
  "NAV",
  "MAIN",
  "SECTION",
  "FOOTER",
  "DIV",
  "LIST",
  "TABLE",
  "SIDEBAR",
  "ROW",
  "COLUMNS",
  "CAROUSEL",
  "CALLBAR",
]);

const PROP_BLOCK_KINDS: Readonly<Record<string, PropBlockKind>> = {
  IMAGE: "Image",
  LINK: "Link",
  BUTTON: "Button",
  INPUT: "Input",
  VIDEO: "Video",
  SLIDE: "Slide",
};

/**
 * STYLE property names a container may carry as leading instance
 * style props (spec 3.0). Mirrors grammar.ts STYLE_PROPS; none of
 * these words can start a body command, so a leading prop line is
 * unambiguous.
 */
const CONTAINER_PROP_NAMES: ReadonlySet<string> = new Set([
  "BACKGROUND", "COLOR", "FONT", "SIZE", "RADIUS", "PADDING", "MARGIN",
  "WIDTH", "HEIGHT", "ALIGN", "WEIGHT", "BORDER", "DISPLAY", "GAP",
  "LINEHEIGHT", "STICKY", "SHADOW", "LETTERSPACING", "TRANSFORM",
  "BACKGROUNDIMAGE", "OVERLAY", "BGALT", "MARGINTOP", "MARGINBOTTOM",
  "VISIBLE",
]);

/** Token values are strings per the lexer contract; Booleans may arrive as real booleans. */
function tokenText(token: Token): string {
  const value = token.value as string | boolean;
  return typeof value === "string" ? value : String(value);
}

function tokenBoolean(token: Token): boolean {
  const value = token.value as string | boolean;
  if (typeof value === "boolean") return value;
  return value.trim().toUpperCase() === "TRUE";
}

/** Span covering from the start of `from` to the end of `to`. */
function spanBetween(from: SourceSpan, to: SourceSpan): SourceSpan {
  return { line: from.line, column: from.column, endLine: to.endLine, endColumn: to.endColumn };
}

function describe(token: Token): string {
  switch (token.kind) {
    case "EOF":
      return "end of input";
    case "Newline":
      return "end of line";
    case "String":
      return `string "${tokenText(token)}"`;
    case "Boolean":
      return tokenBoolean(token) ? "TRUE" : "FALSE";
    default:
      return `"${tokenText(token)}"`;
  }
}

class Parser {
  private readonly tokens: Token[];
  private pos = 0;
  readonly diagnostics: Diagnostic[] = [];
  /**
   * Plugin registry, when provided. Only used to tell a registered
   * "leaf" plugin command (no END expected) from a block-form one;
   * plugin commands parse generically with or without it, and the
   * semantic phase reports unknown ones (KL3015).
   */
  private readonly registry?: PluginRegistry;
  /** Version from a `// kelik: X.Y` header comment (legacy `// zarvik:` accepted), if present. */
  private readonly declaredVersion: string | null;
  /**
   * END lines for the blocks currently open, outermost first. Used to
   * build the KL2002 fix: closing the innermost unclosed block must
   * also close every block around it, so the fix appends the whole
   * stack (innermost first) at end of input.
   */
  private readonly blockStack: string[] = [];

  constructor(
    tokens: Token[],
    lexerDiagnostics: Diagnostic[],
    registry?: PluginRegistry,
    declaredVersion: string | null = null,
  ) {
    this.tokens = tokens;
    this.diagnostics.push(...lexerDiagnostics);
    this.registry = registry;
    this.declaredVersion = declaredVersion;
  }

  // ------------------------------------------------------------------
  // Token stream helpers
  // ------------------------------------------------------------------

  private peek(offset = 0): Token {
    const index = Math.min(this.pos + offset, this.tokens.length - 1);
    const token = this.tokens[index];
    if (token !== undefined) return token;
    // Defensive fallback if the lexer produced no EOF token.
    return { kind: "EOF", value: "", span: spanAt(1, 1) } as Token;
  }

  private advance(): Token {
    const token = this.peek();
    if (token.kind !== "EOF") this.pos += 1;
    return token;
  }

  private get atEof(): boolean {
    return this.peek().kind === "EOF";
  }

  /**
   * Command words arrive as Keyword tokens, but accept Identifiers too
   * (matched case-insensitively) so the parser stays correct regardless
   * of which words the lexer classifies as keywords.
   */
  private wordOf(token: Token): string | null {
    if (token.kind === "Keyword" || token.kind === "Identifier") {
      return tokenText(token).toUpperCase();
    }
    return null;
  }

  private isWord(token: Token, word: string): boolean {
    return this.wordOf(token) === word;
  }

  private skipNewlines(): void {
    while (this.peek().kind === "Newline") this.advance();
  }

  /** Recovery: discard everything up to and including the next Newline. */
  private skipToNextLine(): void {
    while (!this.atEof && this.peek().kind !== "Newline") this.advance();
    if (this.peek().kind === "Newline") this.advance();
  }

  private report(code: string, message: string, span: SourceSpan, fix?: FixSuggestion): void {
    const diagnostic = error(code, message, span);
    if (fix !== undefined) diagnostic.fix = fix;
    this.diagnostics.push(diagnostic);
  }

  /**
   * Report an unclosed block (KL2002) with a fix that appends the
   * missing END lines — for this block and every block enclosing it —
   * at end of input. Applying the innermost block's fix therefore
   * closes the whole stack and clears every KL2002 in one step.
   */
  private reportUnclosed(name: string, message: string, span: SourceSpan): void {
    const eof = this.peek().span;
    const closers = [...this.blockStack].reverse();
    const endLabel = closers[0] ?? `END ${name}`;
    const prefix = eof.column === 1 ? "" : "\n";
    this.report("KL2002", message, span, {
      description: `Close the ${name} block with ${endLabel}`,
      edits: [
        {
          line: eof.line,
          column: eof.column,
          endLine: eof.line,
          endColumn: eof.column,
          newText: `${prefix}${closers.join("\n")}\n`,
        },
      ],
    });
  }

  /**
   * After a command's own tokens, the line must end. Consumes the
   * Newline if present; reports KL2001 and skips the rest of the line
   * otherwise. Returns the last token consumed (for node spans).
   */
  private expectEndOfLine(context: string, last: Token): Token {
    const next = this.peek();
    if (next.kind === "Newline") return this.advance();
    if (next.kind === "EOF") return last;
    this.report(
      "KL2001",
      `Expected end of line after ${context}, found ${describe(next)}`,
      next.span,
    );
    this.skipToNextLine();
    return last;
  }

  /**
   * Consume an END line. `expectedName` is the block being closed; an
   * `END <NAME>` whose name differs is KL2005 but still closes the
   * current block (best-effort recovery). Returns the END token (or the
   * name token when present) for span purposes.
   */
  private consumeEnd(expectedName: string): Token {
    const endToken = this.advance(); // the END keyword itself
    let last = endToken;
    const rawName = this.wordOf(this.peek());
    // `END plugin:TESTIMONIAL` and `END TESTIMONIAL` both close a
    // plugin block: compare on the bare command name.
    const name = rawName === null ? null : rawName.replace(/^PLUGIN:/, "");
    if (name !== null) {
      last = this.advance();
      if (name !== expectedName) {
        this.report(
          "KL2005",
          `END name mismatch: expected END ${expectedName}, found END ${name}`,
          last.span,
          {
            description: `Change END ${name} to END ${expectedName}`,
            edits: [
              {
                line: last.span.line,
                column: last.span.column,
                endLine: last.span.endLine,
                endColumn: last.span.endColumn,
                newText: expectedName,
              },
            ],
          },
        );
      }
    }
    return this.expectEndOfLine("END", last);
  }

  // ------------------------------------------------------------------
  // Program / PAGE
  // ------------------------------------------------------------------

  parseProgram(): ProgramNode | null {
    let page: PageNode | null = null;

    for (;;) {
      this.skipNewlines();
      if (this.atEof) break;
      const token = this.peek();

      if (this.isWord(token, "PAGE")) {
        if (page !== null) {
          this.report("KL2007", "Duplicate PAGE block: a program may contain only one PAGE", token.span);
          this.parsePage(); // parse and discard so recovery stays in sync
        } else {
          page = this.parsePage();
        }
      } else if (this.isWord(token, "END")) {
        this.report("KL2003", "Unexpected END outside any block", token.span);
        this.skipToNextLine();
      } else {
        this.report(
          "KL2006",
          `Content outside PAGE: expected PAGE, found ${describe(token)}`,
          token.span,
        );
        this.skipToNextLine();
      }
    }

    if (page === null) {
      if (this.diagnostics.length === 0) {
        this.report("KL2001", "Expected PAGE, found end of input", this.peek().span);
      }
      return null;
    }
    return {
      kind: "Program",
      specVersion: SPEC_VERSION,
      declaredVersion: this.declaredVersion,
      page,
      span: page.span,
    };
  }

  private parsePage(): PageNode {
    const opener = this.advance(); // PAGE
    this.blockStack.push("END PAGE");
    let last: Token = opener;
    let name: string | null = null;

    const next = this.peek();
    if (next.kind === "String") {
      last = this.advance();
      name = tokenText(last);
    } else if (next.kind === "Newline" || next.kind === "EOF") {
      this.report("KL2001", `Expected a string after PAGE, found ${describe(next)}`, next.span);
    } else {
      this.report("KL2001", `Expected a string after PAGE, found ${describe(next)}`, next.span);
      this.skipToNextLine();
      last = opener;
    }
    if (name !== null) last = this.expectEndOfLine("PAGE", last);

    const page: PageNode = {
      kind: "Page",
      name,
      head: null,
      style: null,
      body: null,
      script: null,
      account: null,
      data: [],
      span: opener.span,
    };

    for (;;) {
      this.skipNewlines();
      if (this.atEof) {
        this.reportUnclosed("PAGE", "Unclosed PAGE block: missing END PAGE", opener.span);
        break;
      }
      const token = this.peek();
      const word = this.wordOf(token);

      if (word === "END") {
        last = this.consumeEnd("PAGE");
        break;
      }
      if (word === "HEAD") {
        const head = this.parseHead();
        last = { ...token, span: head.span };
        if (page.head !== null) {
          this.report("KL3005", "Duplicate HEAD block: keeping the first HEAD", head.span);
        } else {
          page.head = head;
        }
      } else if (word === "STYLE") {
        const style = this.parseStyle();
        last = { ...token, span: style.span };
        if (page.style !== null) {
          this.report("KL3005", "Duplicate STYLE block: keeping the first STYLE", style.span);
        } else {
          page.style = style;
        }
      } else if (word === "BODY") {
        const body = this.parseBody();
        last = { ...token, span: body.span };
        if (page.body !== null) {
          this.report("KL3005", "Duplicate BODY block: keeping the first BODY", body.span);
        } else {
          page.body = body;
        }
      } else if (word === "SCRIPT") {
        const script = this.parseScript();
        last = { ...token, span: script.span };
        if (page.script !== null) {
          this.report("KL3005", "Duplicate SCRIPT block: keeping the first SCRIPT", script.span);
        } else {
          page.script = script;
        }
      } else if (word === "ACCOUNT") {
        const account = this.parseAccount();
        last = { ...token, span: account.span };
        if (page.account !== null) {
          this.report("KL3035", "Duplicate ACCOUNT block: keeping the first ACCOUNT", account.span);
        } else {
          page.account = account;
        }
      } else if (word === "DATA") {
        const data = this.parseData();
        last = { ...token, span: data.span };
        page.data.push(data);
      } else {
        this.report(
          "KL2001",
          `Expected HEAD, STYLE, BODY, SCRIPT, ACCOUNT, DATA or END PAGE, found ${describe(token)}`,
          token.span,
        );
        this.skipToNextLine();
      }
    }

    this.blockStack.pop();
    page.span = spanBetween(opener.span, last.span);
    return page;
  }

  // ------------------------------------------------------------------
  // HEAD / STYLE / prop lines
  // ------------------------------------------------------------------

  /**
   * Parse one `NAME value` line. Names may be Keyword or Identifier
   * tokens and are normalized to uppercase. Values may be a String, a
   * Boolean, or a bare word (Keyword/Identifier, e.g. ACTION
   * OPEN_CONTACT, TYPE EMAIL). Returns null when the line is unusable.
   */
  private parsePropLine(): Prop | null {
    const nameToken = this.peek();
    const name = this.wordOf(nameToken);
    if (name === null) {
      this.report(
        "KL2001",
        `Expected a property name, found ${describe(nameToken)}`,
        nameToken.span,
      );
      this.skipToNextLine();
      return null;
    }
    this.advance();

    const valueToken = this.peek();
    let value: string | boolean;
    if (valueToken.kind === "String") {
      value = tokenText(valueToken);
    } else if (valueToken.kind === "Boolean") {
      value = tokenBoolean(valueToken);
    } else if (valueToken.kind === "Keyword" || valueToken.kind === "Identifier") {
      value = tokenText(valueToken);
    } else {
      this.report(
        "KL2001",
        `Expected a value after ${name}, found ${describe(valueToken)}`,
        valueToken.span,
      );
      this.skipToNextLine();
      return null;
    }
    this.advance();
    this.expectEndOfLine(name, valueToken);
    return {
      name,
      value,
      span: spanBetween(nameToken.span, valueToken.span),
      valueSpan: valueToken.span,
    };
  }

  /** Parse prop lines until END / EOF. Returns props plus closing info. */
  private parsePropBlockBody(
    blockName: string,
    opener: Token,
  ): { props: Prop[]; last: Token; closed: boolean } {
    const props: Prop[] = [];
    let last = opener;
    for (;;) {
      this.skipNewlines();
      if (this.atEof) {
        this.reportUnclosed(blockName, `Unclosed ${blockName} block: missing END`, opener.span);
        return { props, last, closed: false };
      }
      if (this.isWord(this.peek(), "END")) {
        last = this.consumeEnd(blockName);
        return { props, last, closed: true };
      }
      const prop = this.parsePropLine();
      if (prop !== null) {
        props.push(prop);
        last = { ...this.peek(), span: prop.span };
      }
    }
  }

  private parseHead(): HeadNode {
    const opener = this.advance(); // HEAD
    this.blockStack.push("END HEAD");
    this.expectEndOfLine("HEAD", opener);
    const { props, last } = this.parsePropBlockBody("HEAD", opener);
    this.blockStack.pop();
    return { kind: "Head", props, span: spanBetween(opener.span, last.span) };
  }

  /** Parse an ACCOUNT block (spec 3.3): prop lines (LOGIN) until END. */
  private parseAccount(): AccountNode {
    const opener = this.advance(); // ACCOUNT
    this.blockStack.push("END ACCOUNT");
    this.expectEndOfLine("ACCOUNT", opener);
    const { props, last } = this.parsePropBlockBody("ACCOUNT", opener);
    this.blockStack.pop();
    return { kind: "Account", props, span: spanBetween(opener.span, last.span) };
  }

  /**
   * Parse one FIELD line (spec 3.3): FIELD "name" TYPE [PRIVATE]
   * [REQUIRED]. Returns null (after reporting) when unusable.
   */
  private parseFieldLine(): DataFieldNode | null {
    const opener = this.advance(); // FIELD
    const nameToken = this.peek();
    if (nameToken.kind !== "String") {
      this.report("KL2001", `Expected a quoted field name after FIELD, found ${describe(nameToken)}`, nameToken.span);
      this.skipToNextLine();
      return null;
    }
    this.advance();
    const typeToken = this.peek();
    const typeWord = this.wordOf(typeToken);
    if (typeWord === null) {
      this.report("KL2001", `Expected a field type after FIELD "${tokenText(nameToken)}", found ${describe(typeToken)}`, typeToken.span);
      this.skipToNextLine();
      return null;
    }
    this.advance();
    let isPrivate = false;
    let required = false;
    let last: Token = typeToken;
    for (;;) {
      const word = this.wordOf(this.peek());
      if (word === "PRIVATE") {
        isPrivate = true;
        last = this.advance();
      } else if (word === "REQUIRED") {
        required = true;
        last = this.advance();
      } else {
        break;
      }
    }
    last = this.expectEndOfLine("FIELD", last);
    return {
      name: tokenText(nameToken),
      type: typeWord,
      private: isPrivate,
      required,
      span: spanBetween(opener.span, last.span),
      nameSpan: nameToken.span,
    };
  }

  /**
   * Parse a DATA block (spec 3.3):
   *
   *   DATA "orders" GITHUB "owner/repo"
   *       FIELD "name" TEXT PRIVATE
   *       REPO "private"
   *       SUBMIT "pr"
   *   END
   *
   * The GITHUB repository may sit on the DATA line or on a GITHUB
   * prop line inside the block. FIELD lines declare columns; other
   * lines are ordinary prop lines (REPO, SUBMIT, GITHUB).
   */
  private parseData(): DataNode {
    const opener = this.advance(); // DATA
    this.blockStack.push("END DATA");
    let last: Token = opener;
    let name = "";
    let repo: string | null = null;
    let repoSpan: SourceSpan | undefined;

    const nameToken = this.peek();
    if (nameToken.kind === "String") {
      this.advance();
      name = tokenText(nameToken);
      last = nameToken;
    } else {
      this.report("KL2001", `Expected a quoted table name after DATA, found ${describe(nameToken)}`, nameToken.span);
      this.skipToNextLine();
    }
    if (this.isWord(this.peek(), "GITHUB")) {
      this.advance();
      const repoToken = this.peek();
      if (repoToken.kind === "String") {
        this.advance();
        repo = tokenText(repoToken);
        repoSpan = repoToken.span;
        last = repoToken;
      } else {
        this.report("KL2001", `Expected a quoted "owner/repo" after GITHUB, found ${describe(repoToken)}`, repoToken.span);
        this.skipToNextLine();
      }
    }
    if (name !== "") last = this.expectEndOfLine("DATA", last);

    const props: Prop[] = [];
    const fields: DataFieldNode[] = [];
    let closed = false;
    for (;;) {
      this.skipNewlines();
      if (this.atEof) break;
      const token = this.peek();
      if (this.isWord(token, "END")) {
        last = this.consumeEnd("DATA");
        closed = true;
        break;
      }
      const word = this.wordOf(token);
      if (word === "FIELD") {
        const field = this.parseFieldLine();
        if (field !== null) {
          fields.push(field);
          last = { ...token, span: field.span };
        }
        continue;
      }
      if (word === "GITHUB") {
        const prop = this.parsePropLine();
        if (prop !== null) {
          if (typeof prop.value === "string" && repo === null) {
            repo = prop.value;
            repoSpan = prop.valueSpan;
          }
          props.push(prop);
          last = { ...token, span: prop.span };
        }
        continue;
      }
      const prop = this.parsePropLine();
      if (prop !== null) {
        props.push(prop);
        last = { ...token, span: prop.span };
      }
    }
    if (!closed) {
      this.reportUnclosed("DATA", "Unclosed DATA block: missing END", opener.span);
    }
    this.blockStack.pop();
    return {
      kind: "Data",
      name,
      repo,
      ...(repoSpan ? { repoSpan } : {}),
      props,
      fields,
      span: spanBetween(opener.span, last.span),
    };
  }

  /** The first command word on the next non-empty line, without consuming it. */
  private peekWordAfterNewlines(): string | null {
    let offset = 0;
    while (this.peek(offset).kind === "Newline") offset += 1;
    return this.wordOf(this.peek(offset));
  }

  /**
   * Parse a DATATABLE / DATAFORM view (spec 3.3):
   *
   *   DATATABLE "orders"
   *       TITLE "Orders"
   *       EDITABLE TRUE
   *   END
   *
   * The prop block is present only when the next line opens with
   * one of the view's prop names; a bare DATATABLE "orders" line
   * is a complete view with default props.
   */
  private parseDataView(word: "DATATABLE" | "DATAFORM"): DataViewNode {
    const opener = this.advance();
    let last: Token = opener;
    let table = "";
    const nameToken = this.peek();
    if (nameToken.kind === "String") {
      this.advance();
      table = tokenText(nameToken);
      last = nameToken;
    } else {
      this.report("KL2001", `Expected a quoted table name after ${word}, found ${describe(nameToken)}`, nameToken.span);
      this.skipToNextLine();
    }
    if (table !== "") last = this.expectEndOfLine(word, last);
    const propNames =
      word === "DATATABLE" ? new Set(["TITLE", "EDITABLE"]) : new Set(["TITLE", "SUBMIT", "BUTTON"]);
    const nextWord = this.peekWordAfterNewlines();
    let props: Prop[] = [];
    if (nextWord !== null && propNames.has(nextWord)) {
      this.blockStack.push(`END ${word}`);
      const body = this.parsePropBlockBody(word, opener);
      props = body.props;
      last = body.last;
      this.blockStack.pop();
    }
    return {
      kind: word === "DATATABLE" ? "DataTable" : "DataForm",
      table,
      props,
      span: spanBetween(opener.span, last.span),
    };
  }

  private parseStyle(): StyleNode {
    const opener = this.advance(); // STYLE
    this.blockStack.push("END STYLE");
    let last: Token = this.expectEndOfLine("STYLE", opener);
    const props: Prop[] = [];
    const rules: StyleRuleNode[] = [];

    for (;;) {
      this.skipNewlines();
      if (this.atEof) {
        this.reportUnclosed("STYLE", "Unclosed STYLE block: missing END STYLE", opener.span);
        break;
      }
      const token = this.peek();
      if (this.isWord(token, "END")) {
        last = this.consumeEnd("STYLE");
        break;
      }
      const word = this.wordOf(token);
      if (word === null) {
        this.report(
          "KL2001",
          `Expected a style property or element block, found ${describe(token)}`,
          token.span,
        );
        this.skipToNextLine();
        continue;
      }
      // A lone word on its line opens an element style block
      // (e.g. BUTTON ... END); a word followed by a value is a
      // global style property.
      const after = this.peek(1);
      if (after.kind === "Newline" || after.kind === "EOF") {
        const rule = this.parseStyleRule(word);
        rules.push(rule);
        last = { ...token, span: rule.span };
      } else {
        const prop = this.parsePropLine();
        if (prop !== null) {
          props.push(prop);
          last = { ...token, span: prop.span };
        }
      }
    }

    this.blockStack.pop();
    return { kind: "Style", props, rules, span: spanBetween(opener.span, last.span) };
  }

  private parseStyleRule(selector: string): StyleRuleNode {
    const opener = this.advance(); // selector word
    this.blockStack.push(`END ${selector}`);
    this.expectEndOfLine(selector, opener);
    const { props, last } = this.parsePropBlockBody(selector, opener);
    this.blockStack.pop();
    return { kind: "StyleRule", selector, props, span: spanBetween(opener.span, last.span) };
  }

  // ------------------------------------------------------------------
  // BODY and its children
  // ------------------------------------------------------------------

  private parseBody(): BodyNode_ {
    const opener = this.advance(); // BODY
    this.blockStack.push("END BODY");
    this.expectEndOfLine("BODY", opener);
    const { children, last, closed } = this.parseChildren("BODY", opener);
    if (!closed) {
      this.reportUnclosed("BODY", "Unclosed BODY block: missing END BODY", opener.span);
    }
    this.blockStack.pop();
    return { kind: "Body", children, span: spanBetween(opener.span, last.span) };
  }

  /**
   * Parse body children until the matching END (consumed here) or EOF.
   * `endName` is used to verify `END <NAME>` lines (KL2005).
   */
  private parseChildren(
    endName: string,
    opener: Token,
  ): { children: BodyNode[]; last: Token; closed: boolean } {
    const children: BodyNode[] = [];
    let last = opener;

    for (;;) {
      this.skipNewlines();
      if (this.atEof) return { children, last, closed: false };

      const token = this.peek();
      const word = this.wordOf(token);

      if (word === "END") {
        last = this.consumeEnd(endName);
        return { children, last, closed: true };
      }
      const child = word === null ? null : this.parseBodyChild(word);
      if (child !== null) {
        children.push(child);
        last = { ...token, span: child.span };
      } else {
        this.report(
          "KL2001",
          `Expected a body command (H1, H2, H3, P, TEXT, ITEM, CODE, CELL, a container, IMAGE, LINK, BUTTON, INPUT, VIDEO, FORM, SLIDE, a plugin:NAME command or END), found ${describe(token)}`,
          token.span,
        );
        this.skipToNextLine();
      }
    }
  }

  /**
   * Parse one body child starting with command word `word`
   * (uppercase, may be a namespaced `PLUGIN:NAME`). Returns null
   * when the word starts no body command — callers decide whether
   * that is an error (BODY) or a property line (plugin blocks).
   */
  private parseBodyChild(word: string): BodyNode | null {
    if (word.includes(":")) return this.parsePluginNode(word);
    if (LEAF_TAGS.has(word)) return this.parseLeaf(word as LeafTag);
    if (CONTAINER_TAGS.has(word)) return this.parseContainer(word as ContainerTag);
    if (word in PROP_BLOCK_KINDS) return this.parsePropBlock(word);
    if (word === "FORM") return this.parseForm();
    if (word === "DATATABLE" || word === "DATAFORM") return this.parseDataView(word);
    if (word === "FIELD") {
      // FIELD lines belong to DATA blocks only (spec 3.3).
      const opener = this.advance();
      this.report(
        "KL3031",
        'FIELD lines belong inside a DATA block — move this FIELD line into the DATA "table" block it describes',
        opener.span,
      );
      this.skipToNextLine();
      return null;
    }
    return null;
  }

  /**
   * Parse a plugin command. `word` is the uppercase namespaced
   * token, e.g. "PLUGIN:TESTIMONIAL". Forms:
   *
   *   plugin:NAME "text"     leaf form (text set)
   *   plugin:NAME            block form: prop lines and child body
   *       ...                nodes until END (see parsePluginBlockBody)
   *   END
   *
   * A registered "leaf" command written bare (no string) is a leaf
   * with text null and expects no END. Unknown commands parse
   * generically; semantic analysis reports them (KL3015).
   */
  private parsePluginNode(word: string): PluginNode {
    const opener = this.advance();
    const colon = word.indexOf(":");
    const prefix = word.slice(0, colon).toLowerCase();
    const bare = word.slice(colon + 1);
    // Canonical name is "plugin:NAME"; a foreign namespace keeps its
    // own prefix so KL3015 can name what was actually written.
    const name = `${prefix}:${bare}`;

    const next = this.peek();
    if (next.kind === "String") {
      const textToken = this.advance();
      const last = this.expectEndOfLine(name, textToken);
      return {
        kind: "Plugin",
        name,
        text: tokenText(textToken),
        props: [],
        children: [],
        span: spanBetween(opener.span, last.span),
      };
    }
    if (next.kind === "Newline" || next.kind === "EOF") {
      const command = this.registry?.get(name);
      if (command?.kind === "leaf") {
        const last = this.expectEndOfLine(name, opener);
        return {
          kind: "Plugin",
          name,
          text: null,
          props: [],
          children: [],
          span: spanBetween(opener.span, last.span),
        };
      }
      this.expectEndOfLine(name, opener);
      this.blockStack.push("END");
      const { props, children, last, closed } = this.parsePluginBlockBody(bare, opener);
      if (!closed) {
        this.reportUnclosed(name, `Unclosed ${name} block: missing END`, opener.span);
      }
      this.blockStack.pop();
      return {
        kind: "Plugin",
        name,
        text: null,
        props,
        children,
        span: spanBetween(opener.span, last.span),
      };
    }
    this.report(
      "KL2001",
      `Expected a string or end of line after ${name}, found ${describe(next)}`,
      next.span,
    );
    this.skipToNextLine();
    return { kind: "Plugin", name, text: null, props: [], children: [], span: opener.span };
  }

  /**
   * Parse a plugin block body until END / EOF. Heuristic per line:
   * a line starting with a known body command (H1/P/BUTTON/...) or
   * another plugin: command starts a child node; anything else is
   * a `KEY value` property line. Consequence: plugin props cannot
   * be named after body commands (TEXT, BUTTON, ...).
   */
  private parsePluginBlockBody(
    bareName: string,
    opener: Token,
  ): { props: Prop[]; children: BodyNode[]; last: Token; closed: boolean } {
    const props: Prop[] = [];
    const children: BodyNode[] = [];
    let last = opener;
    for (;;) {
      this.skipNewlines();
      if (this.atEof) return { props, children, last, closed: false };
      const token = this.peek();
      if (this.isWord(token, "END")) {
        last = this.consumeEnd(bareName);
        return { props, children, last, closed: true };
      }
      const word = this.wordOf(token);
      const child = word === null ? null : this.parseBodyChild(word);
      if (child !== null) {
        children.push(child);
        last = { ...token, span: child.span };
        continue;
      }
      const prop = this.parsePropLine();
      if (prop !== null) {
        props.push(prop);
        last = { ...token, span: prop.span };
      }
    }
  }

  private parseLeaf(tag: LeafTag): LeafNode {
    const opener = this.advance();
    const next = this.peek();
    // Spec 3.1: headings (H1/H2/H3) may use block form —
    //   H1
    //       TEXT "LEARN. DRIVE. SUCCEED."
    //       ACCENT "DRIVE." "#1B5FD9"
    //   END
    // ACCENT names an exact substring of TEXT and its colour.
    if ((tag === "H1" || tag === "H2" || tag === "H3") && next.kind === "Newline") {
      return this.parseHeadingBlock(tag, opener);
    }
    if (tag === "CODE" && next.kind === "Newline") {
      return this.parseCodeBlock(opener);
    }
    if (next.kind !== "String") {
      this.report("KL2004", `Missing string after ${tag}`, next.span, {
        description: `Add a quoted string after ${tag}`,
        edits: [
          {
            line: opener.span.endLine,
            column: opener.span.endColumn,
            endLine: opener.span.endLine,
            endColumn: opener.span.endColumn,
            newText: ' ""',
          },
        ],
      });
      this.skipToNextLine();
      return { kind: "Leaf", tag, text: "", span: opener.span };
    }
    const textToken = this.advance();
    const last = this.expectEndOfLine(tag, textToken);
    return {
      kind: "Leaf",
      tag,
      text: tokenText(textToken),
      span: spanBetween(opener.span, last.span),
      textSpan: textToken.span,
    };
  }

  /** Parse a block-form heading (spec 3.1): TEXT + ACCENT lines, closed by END. */
  private parseHeadingBlock(tag: LeafTag, opener: Token): LeafNode {
    this.blockStack.push(`END ${tag}`);
    this.expectEndOfLine(tag, opener);
    let text = "";
    let textSpan: SourceSpan | undefined;
    let seenText = false;
    const accents: { text: string; color: string; span: SourceSpan }[] = [];
    let last: Token = opener;
    let closed = false;
    for (;;) {
      this.skipNewlines();
      if (this.atEof) break;
      const token = this.peek();
      if (this.isWord(token, "END")) {
        last = this.consumeEnd(tag);
        closed = true;
        break;
      }
      const word = this.wordOf(token);
      if (word === "TEXT") {
        const keyTok = this.advance();
        const valTok = this.peek();
        if (valTok.kind !== "String") {
          this.report("KL2004", `Missing string after TEXT in ${tag} block`, valTok.span);
          this.skipToNextLine();
          continue;
        }
        this.advance();
        if (seenText) {
          this.report("KL3007", `Duplicate TEXT in ${tag} block; the first occurrence wins`, keyTok.span);
        } else {
          seenText = true;
          text = tokenText(valTok);
          textSpan = valTok.span;
        }
        last = this.expectEndOfLine(tag, valTok);
        continue;
      }
      if (word === "ACCENT") {
        const keyTok = this.advance();
        const segTok = this.peek();
        if (segTok.kind !== "String") {
          this.report("KL2001", `Expected a quoted segment after ACCENT in ${tag} block`, segTok.span);
          this.skipToNextLine();
          continue;
        }
        this.advance();
        const colTok = this.peek();
        if (colTok.kind !== "String") {
          this.report("KL2001", `Expected a quoted colour after the ACCENT segment in ${tag} block`, colTok.span);
          this.skipToNextLine();
          continue;
        }
        this.advance();
        accents.push({
          text: tokenText(segTok),
          color: tokenText(colTok),
          span: spanBetween(keyTok.span, colTok.span),
        });
        last = this.expectEndOfLine(tag, colTok);
        continue;
      }
      this.report(
        "KL2001",
        `Expected TEXT, ACCENT or END in ${tag} block, found ${describe(token)}`,
        token.span,
      );
      this.skipToNextLine();
    }
    if (!closed) {
      this.reportUnclosed(tag, `Unclosed ${tag} block: missing END`, opener.span);
    }
    this.blockStack.pop();
    if (!seenText) {
      this.report("KL2004", `Missing TEXT line in ${tag} block`, opener.span, {
        description: `Add a TEXT line inside the ${tag} block`,
        edits: [
          {
            line: opener.span.endLine + 1,
            column: 1,
            endLine: opener.span.endLine + 1,
            endColumn: 1,
            newText: '    TEXT ""\n',
          },
        ],
      });
    }
    return {
      kind: "Leaf",
      tag,
      text,
      ...(accents.length > 0 ? { accents } : {}),
      span: spanBetween(opener.span, last.span),
      ...(textSpan ? { textSpan } : {}),
    };
  }

  /** Parse a block-form CODE (spec 3.1): TEXT + optional TITLE / HIGHLIGHT, closed by END. */
  private parseCodeBlock(opener: Token): LeafNode {
    this.blockStack.push("END CODE");
    this.expectEndOfLine("CODE", opener);
    let text = "";
    let textSpan: SourceSpan | undefined;
    let seenText = false;
    let codeTitle: string | undefined;
    let highlight = false;
    let last: Token = opener;
    let closed = false;
    for (;;) {
      this.skipNewlines();
      if (this.atEof) break;
      const token = this.peek();
      if (this.isWord(token, "END")) {
        last = this.consumeEnd("CODE");
        closed = true;
        break;
      }
      const word = this.wordOf(token);
      if (word === "TEXT" || word === "TITLE") {
        const keyTok = this.advance();
        const valTok = this.peek();
        if (valTok.kind !== "String") {
          this.report("KL2004", `Missing string after ${word} in CODE block`, valTok.span);
          this.skipToNextLine();
          continue;
        }
        this.advance();
        if (word === "TEXT") {
          if (seenText) {
            this.report("KL3007", "Duplicate TEXT in CODE block; the first occurrence wins", keyTok.span);
          } else {
            seenText = true;
            text = tokenText(valTok);
            textSpan = valTok.span;
          }
        } else {
          codeTitle = tokenText(valTok);
        }
        last = this.expectEndOfLine("CODE", valTok);
        continue;
      }
      if (word === "HIGHLIGHT") {
        this.advance();
        const valTok = this.peek();
        if (valTok.kind === "Boolean") {
          this.advance();
          highlight = tokenText(valTok).toUpperCase() === "TRUE";
          last = this.expectEndOfLine("CODE", valTok);
        } else {
          this.report("KL2001", "Expected TRUE or FALSE after HIGHLIGHT in CODE block", valTok.span);
          this.skipToNextLine();
        }
        continue;
      }
      this.report("KL2001", `Expected TEXT, TITLE, HIGHLIGHT or END in CODE block, found ${describe(token)}`, token.span);
      this.skipToNextLine();
    }
    if (!closed) {
      this.reportUnclosed("CODE", "Unclosed CODE block: missing END", opener.span);
    }
    this.blockStack.pop();
    if (!seenText) {
      this.report("KL2004", "Missing TEXT line in CODE block", opener.span, {
        description: "Add a TEXT line inside the CODE block",
        edits: [
          {
            line: opener.span.endLine + 1,
            column: 1,
            endLine: opener.span.endLine + 1,
            endColumn: 1,
            newText: '    TEXT ""\n',
          },
        ],
      });
    }
    return {
      kind: "Leaf",
      tag: "CODE",
      text,
      ...(codeTitle !== undefined ? { codeTitle } : {}),
      ...(highlight ? { highlight: true } : {}),
      span: spanBetween(opener.span, last.span),
      ...(textSpan ? { textSpan } : {}),
    };
  }

  private parseContainer(tag: ContainerTag): ContainerNode {
    const opener = this.advance();
    this.blockStack.push(`END ${tag}`);
    this.expectEndOfLine(tag, opener);
    // Spec 3.0: a container may open with instance style prop lines
    // (`BACKGROUND "#fff"`) before its first child. They style this
    // one instance and are stored on the node's `props`.
    const props: Prop[] = [];
    for (;;) {
      this.skipNewlines();
      const token = this.peek();
      const word = this.wordOf(token);
      if (word === null || !CONTAINER_PROP_NAMES.has(word)) break;
      const after = this.tokens[this.pos + 1];
      if (after === undefined || (after.kind !== "String" && after.kind !== "Boolean")) break;
      const prop = this.parsePropLine();
      if (prop === null) break;
      props.push(prop);
    }
    const { children, last, closed } = this.parseChildren(tag, opener);
    if (!closed) {
      this.reportUnclosed(tag, `Unclosed ${tag} block: missing END`, opener.span);
    }
    this.blockStack.pop();
    return { kind: "Container", tag, props, children, span: spanBetween(opener.span, last.span) };
  }

  private parseForm(): FormNode {
    const opener = this.advance(); // FORM
    let last: Token = opener;
    let title: string | null = null;
    if (this.peek().kind === "String") {
      last = this.advance();
      title = tokenText(last);
    }
    last = this.expectEndOfLine("FORM", last);
    this.blockStack.push("END FORM");
    const { children, last: endLast, closed } = this.parseChildren("FORM", opener);
    if (!closed) {
      this.reportUnclosed("FORM", "Unclosed FORM block: missing END", opener.span);
    }
    this.blockStack.pop();
    return {
      kind: "Form",
      title,
      children,
      span: spanBetween(opener.span, (closed ? endLast : last).span),
    };
  }

  private parsePropBlock(word: string): PropBlockNode {
    const kind = PROP_BLOCK_KINDS[word] as PropBlockKind;
    const opener = this.advance();

    // BUTTON has an inline form: BUTTON "text" on a single line.
    // BUTTON followed by a String is inline; BUTTON then Newline
    // opens the block form. Hybrid form: BUTTON "text" followed by
    // ACTION prop lines and END — the inline text plus block props.
    if (word === "BUTTON" && this.peek().kind === "String") {
      const textToken = this.advance();
      const last = this.expectEndOfLine("BUTTON", textToken);
      if (this.isWord(this.peek(), "ACTION")) {
        this.blockStack.push("END BUTTON");
        const body = this.parsePropBlockBody(word, opener);
        this.blockStack.pop();
        return {
          kind,
          props: body.props,
          text: tokenText(textToken),
          span: spanBetween(opener.span, body.last.span),
          textSpan: textToken.span,
        };
      }
      return {
        kind,
        props: [],
        text: tokenText(textToken),
        span: spanBetween(opener.span, last.span),
        textSpan: textToken.span,
      };
    }

    this.blockStack.push(`END ${word}`);
    this.expectEndOfLine(word, opener);
    const { props, last } = this.parsePropBlockBody(word, opener);
    this.blockStack.pop();
    return { kind, props, text: null, span: spanBetween(opener.span, last.span) };
  }

  // ------------------------------------------------------------------
  // SCRIPT
  // ------------------------------------------------------------------

  private parseScript(): ScriptNode {
    const opener = this.advance(); // SCRIPT
    this.blockStack.push("END SCRIPT");
    let last: Token = this.expectEndOfLine("SCRIPT", opener);
    const lines: string[] = [];

    for (;;) {
      if (this.atEof) {
        this.reportUnclosed("SCRIPT", "Unclosed SCRIPT block: missing END SCRIPT", opener.span);
        break;
      }
      if (this.isWord(this.peek(), "END")) {
        last = this.consumeEnd("SCRIPT");
        break;
      }
      // Collect one raw line: token values joined with spaces.
      const parts: string[] = [];
      while (!this.atEof && this.peek().kind !== "Newline") {
        const token = this.advance();
        parts.push(token.kind === "Boolean" ? (tokenBoolean(token) ? "TRUE" : "FALSE") : tokenText(token));
        last = token;
      }
      if (this.peek().kind === "Newline") this.advance();
      lines.push(parts.join(" "));
    }

    this.blockStack.pop();
    return { kind: "Script", lines, span: spanBetween(opener.span, last.span) };
  }
}

/**
 * Scan the first five lines for a `// kelik: X.Y` version header
 * (the legacy `// zarvik: X.Y` spelling is accepted as an alias).
 * Returns the declared version and the span of the declaration.
 */
function scanDeclaredVersion(source: string): { version: string; span: SourceSpan } | null {
  const lines = source.split(/\r?\n/).slice(0, 5);
  for (let i = 0; i < lines.length; i += 1) {
    const match = /\/\/\s*(?:kelik|zarvik):\s*(\d+\.\d+)/i.exec(lines[i] as string);
    if (match !== null) {
      return {
        version: match[1] as string,
        span: spanAt(i + 1, match.index + 1, match[0].length),
      };
    }
  }
  return null;
}

export function parse(source: string, registry?: PluginRegistry): ParseResult {
  try {
    const { tokens, diagnostics } = tokenize(source);
    const declared = scanDeclaredVersion(source);
    const parser = new Parser(tokens, diagnostics, registry, declared?.version ?? null);
    const ast = parser.parseProgram();
    const all = parser.diagnostics;
    if (declared !== null && declared.version !== SPEC_VERSION) {
      // Minor versions are additive (SPEC §12): an older minor of
      // the same major needs no warning. Warn only across majors
      // or when the file targets a newer minor than implemented.
      const [declMajor, declMinor] = declared.version.split(".").map(Number);
      const [curMajor, curMinor] = SPEC_VERSION.split(".").map(Number);
      if (declMajor !== curMajor || (declMinor ?? 0) > (curMinor ?? 0)) {
        const note =
          declMajor === 1 && (curMajor ?? 0) > 1
            ? `; 1.x files still compile, but the default target is now "html" — add TARGET "canvas" to HEAD to keep canvas output (run kelik migrate for details)`
            : declMajor === 2 && (curMajor ?? 0) > 2
              ? `; 2.x files still compile, but spec 3.0 renders BACKGROUND bands full-bleed and defaults the content column to 860px — nest a band in a DIV for the old inset look, or set STYLE WIDTH to change the column (run kelik migrate for details)`
              : "";
        all.push(
          warning(
            "KL3016",
            `File targets spec ${declared.version}; compiler implements ${SPEC_VERSION}${note}`,
            declared.span,
          ),
        );
      }
    }
    return { ast, diagnostics: all };
  } catch (err) {
    // The parser is written not to throw; this guard keeps the
    // "never throws" contract even against unexpected lexer failures.
    const message = err instanceof Error ? err.message : String(err);
    return {
      ast: null,
      diagnostics: [error("KL2001", `Internal parser failure: ${message}`, spanAt(1, 1))],
    };
  }
}
