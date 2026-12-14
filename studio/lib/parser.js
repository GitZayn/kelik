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
import { SPEC_VERSION } from "./grammar.js";
import { tokenize } from "./lexer.js";
const LEAF_TAGS = new Set(["H1", "H2", "H3", "P", "TEXT", "ITEM", "CODE", "CELL"]);
const CONTAINER_TAGS = new Set([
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
const PROP_BLOCK_KINDS = {
    IMAGE: "Image",
    LINK: "Link",
    BUTTON: "Button",
    INPUT: "Input",
    VIDEO: "Video",
    SLIDE: "Slide",
    AUDIO: "Audio",
};
/** Words that start a body command (used to spot CALL prop blocks). */
const BODY_COMMANDS = new Set([
    ...LEAF_TAGS,
    ...CONTAINER_TAGS,
    ...Object.keys(PROP_BLOCK_KINDS),
    "FORM", "DATATABLE", "DATAFORM", "INCLUDE", "SLOT", "PAGES", "TABS",
    "ACCORDION", "MODAL", "COUNTDOWN", "OPENHOURS", "LIVECONTENT", "CALL", "PAYBUTTON",
    "PLAYGROUND", "PRESET", "EFFECT",
    "COUNTER", "STEP", "STEPS", "MOSAIC", "CONSENT", "BACKTOTOP", "BIND", "QUERY", "SHOP", "CUSTOM", "AGENT",
    "AUDIO", "PULLQUOTE", "FOOTNOTES", "NOTE", "PAGEBREAK", "READMORE",
    "POSTTITLE", "POSTCONTENT", "POSTEXCERPT", "POSTIMAGE", "POSTDATE",
    "POSTAUTHOR", "POSTCATEGORIES", "POSTTAGS", "POSTNAV",
    "COMMENTS", "COMMENTFORM", "LOGINOUT", "PAGELIST", "ARCHIVES",
    "CATEGORIES", "TAGCLOUD", "LATESTCOMMENTS", "CALENDAR", "RSS",
    "AVATAR", "TEMPLATEPART", "EXTENSION",
]);
/** Builder block constructs normalised by parseBlockConstruct. */
const BLOCK_CONSTRUCTS = new Set([
    "PULLQUOTE", "FOOTNOTES", "NOTE", "PAGEBREAK", "READMORE",
    "POSTTITLE", "POSTCONTENT", "POSTEXCERPT", "POSTIMAGE", "POSTDATE",
    "POSTAUTHOR", "POSTCATEGORIES", "POSTTAGS", "POSTNAV",
    "COMMENTS", "COMMENTFORM", "LOGINOUT", "PAGELIST", "ARCHIVES",
    "CATEGORIES", "TAGCLOUD", "LATESTCOMMENTS", "CALENDAR", "RSS",
    "AVATAR", "TEMPLATEPART", "EXTENSION",
]);
/**
 * STYLE property names a container may carry as leading instance
 * style props (spec 3.0). Mirrors grammar.ts STYLE_PROPS; none of
 * these words can start a body command, so a leading prop line is
 * unambiguous.
 */
const CONTAINER_PROP_NAMES = new Set([
    "BACKGROUND", "COLOR", "FONT", "SIZE", "RADIUS", "PADDING", "MARGIN",
    "WIDTH", "HEIGHT", "ALIGN", "WEIGHT", "BORDER", "DISPLAY", "GAP",
    "LINEHEIGHT", "STICKY", "SHADOW", "LETTERSPACING", "TRANSFORM",
    "BACKGROUNDIMAGE", "OVERLAY", "BGALT", "MAPADDRESS", "MARGINTOP", "MARGINBOTTOM",
    "VISIBLE",
    // Spec 3.4 pixel-parity props. None of these words starts a body
    // command except COLUMNS, whose container form is never followed
    // by a string, so the prop prelude stays unambiguous.
    "RATIOS", "VALIGN", "JUSTIFY", "ANCHOR", "ANCHOROFFSET", "INSET",
    "MARGINLEFT", "MARGINRIGHT", "FONTSTYLE", "NOWRAP", "ELLIPSIS",
    "OVERFLOW", "MINHEIGHT", "DISABLED", "HIDE", "PADDINGSMALL",
    "SIZESMALL", "WIDTHSMALL", "HEIGHTSMALL", "BGSIZE", "BGPOSITION", "FOCUSCOLOR",
    "ASPECT", "ASPECTMID", "ASPECTSMALL", "POSITION", "SLIDEWIDTH",
    "WRAP", "DOTCOLOR", "DOTACTIVECOLOR", "BTNBACKGROUND", "BTNBORDER",
    "RESULTCOLOR", "METACOLOR", "TAGBACKGROUND", "TAGBORDER", "TAGCOLOR",
    "TRACKPAD", "MARKER", "MARKERCOLOR", "STROKE", "GLOW", "BORDERLEFT", "BORDERRIGHT",
    "BORDERTOP", "BORDERBOTTOM", "BLUR", "COLUMNS", "CLASS",
    // Spec 3.6 interaction props: element identity, scroll reveal,
    // conditional visibility and initial open/hidden state.
    "ID", "REVEAL", "SHOWIF", "OPEN", "HIDDEN",
    // Display conditions: conditional visibility by page/user/device/…
    "SHOWWHEN", "HIDEWHEN",
    // Popup rule names parse anywhere so semantic analysis can
    // report KL3180 (they belong on MODAL only) instead of a
    // generic parse error.
    "TRIGGER", "FREQUENCY", "DEVICE", "REFERRER", "SCHEDULE", "CLOSEAFTERSUBMIT",
    // Spec 3.7: accessible label for landmarks (KL3053).
    "ARIA",
    // Spec 3.11 FitLab pack: video hero, peek, mega, split, hover
    // cards and card click actions.
    "VIDEOBG", "VIDEOPOSTER", "VIDEOBYTES", "VIDEOBGALT",
    "PEEK", "MEGA", "FEATURED", "SPLIT", "HOVERREVEAL", "CARDOVERLAY",
    "FULLBLEED", "CONTROLS",
    "ONCLICK",
    // Builder CSS panel props.
    "OPACITY", "MAXWIDTH", "MINWIDTH", "ZINDEX",
    "PADDINGTOP", "PADDINGRIGHT", "PADDINGBOTTOM", "PADDINGLEFT",
    "DIRECTION", "ALIGNITEMS",
    // Transform / placement / reveal-timing props.
    "TRANSITION", "SCALE", "ROTATE", "TRANSLATEX", "TRANSLATEY", "CURSOR",
    "PLACEMENT", "OFFSETOP", "OFFSETLEFT", "OFFSETRIGHT", "OFFSETBOTTOM",
    "REVEALDURATION", "REVEALDELAY", "BREAKAFTER",
    // Flex-item, mask/clip, skew/flip and custom-attribute props.
    "ALIGNSELF", "ORDER", "FLEXGROW", "FLEXSHRINK", "FLEXBASIS",
    "MASK", "CLIPPATH", "SKEWX", "SKEWY", "FLIP", "ATTR",
]);
/** FORM delivery prop names (spec 3.5; DESTINATION spec 3.10), allowed as leading FORM prop lines. */
const FORM_PROP_NAMES = new Set([
    "ACTION", "KEY", "SUBJECT", "SUCCESS", "ERROR", "DESTINATION",
    "STEPS", "NEXTLABEL", "PREVLABEL",
]);
/** Token values are strings per the lexer contract; Booleans may arrive as real booleans. */
function tokenText(token) {
    const value = token.value;
    return typeof value === "string" ? value : String(value);
}
function tokenBoolean(token) {
    const value = token.value;
    if (typeof value === "boolean")
        return value;
    return value.trim().toUpperCase() === "TRUE";
}
/** Span covering from the start of `from` to the end of `to`. */
function spanBetween(from, to) {
    return { line: from.line, column: from.column, endLine: to.endLine, endColumn: to.endColumn };
}
function describe(token) {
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
    tokens;
    pos = 0;
    diagnostics = [];
    /**
     * Plugin registry, when provided. Only used to tell a registered
     * "leaf" plugin command (no END expected) from a block-form one;
     * plugin commands parse generically with or without it, and the
     * semantic phase reports unknown ones (KL3015).
     */
    registry;
    /** Version from a `// kelik: X.Y` header comment (legacy `// zarvik:` accepted), if present. */
    declaredVersion;
    /**
     * END lines for the blocks currently open, outermost first. Used to
     * build the KL2002 fix: closing the innermost unclosed block must
     * also close every block around it, so the fix appends the whole
     * stack (innermost first) at end of input.
     */
    blockStack = [];
    constructor(tokens, lexerDiagnostics, registry, declaredVersion = null) {
        this.tokens = tokens;
        this.diagnostics.push(...lexerDiagnostics);
        this.registry = registry;
        this.declaredVersion = declaredVersion;
    }
    // ------------------------------------------------------------------
    // Token stream helpers
    // ------------------------------------------------------------------
    peek(offset = 0) {
        const index = Math.min(this.pos + offset, this.tokens.length - 1);
        const token = this.tokens[index];
        if (token !== undefined)
            return token;
        // Defensive fallback if the lexer produced no EOF token.
        return { kind: "EOF", value: "", span: spanAt(1, 1) };
    }
    advance() {
        const token = this.peek();
        if (token.kind !== "EOF")
            this.pos += 1;
        return token;
    }
    get atEof() {
        return this.peek().kind === "EOF";
    }
    /**
     * Command words arrive as Keyword tokens, but accept Identifiers too
     * (matched case-insensitively) so the parser stays correct regardless
     * of which words the lexer classifies as keywords.
     */
    wordOf(token) {
        if (token.kind === "Keyword" || token.kind === "Identifier") {
            return tokenText(token).toUpperCase();
        }
        return null;
    }
    isWord(token, word) {
        return this.wordOf(token) === word;
    }
    skipNewlines() {
        while (this.peek().kind === "Newline")
            this.advance();
    }
    /** Recovery: discard everything up to and including the next Newline. */
    skipToNextLine() {
        while (!this.atEof && this.peek().kind !== "Newline")
            this.advance();
        if (this.peek().kind === "Newline")
            this.advance();
    }
    report(code, message, span, fix) {
        const diagnostic = error(code, message, span);
        if (fix !== undefined)
            diagnostic.fix = fix;
        this.diagnostics.push(diagnostic);
    }
    /**
     * Report an unclosed block (KL2002) with a fix that appends the
     * missing END lines — for this block and every block enclosing it —
     * at end of input. Applying the innermost block's fix therefore
     * closes the whole stack and clears every KL2002 in one step.
     */
    reportUnclosed(name, message, span) {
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
    expectEndOfLine(context, last) {
        const next = this.peek();
        if (next.kind === "Newline")
            return this.advance();
        if (next.kind === "EOF")
            return last;
        this.report("KL2001", `Expected end of line after ${context}, found ${describe(next)}`, next.span);
        this.skipToNextLine();
        return last;
    }
    /**
     * Consume an END line. `expectedName` is the block being closed; an
     * `END <NAME>` whose name differs is KL2005 but still closes the
     * current block (best-effort recovery). Returns the END token (or the
     * name token when present) for span purposes.
     */
    consumeEnd(expectedName) {
        const endToken = this.advance(); // the END keyword itself
        let last = endToken;
        const rawName = this.wordOf(this.peek());
        // `END plugin:TESTIMONIAL` and `END TESTIMONIAL` both close a
        // plugin block: compare on the bare command name.
        const name = rawName === null ? null : rawName.replace(/^PLUGIN:/, "");
        if (name !== null) {
            last = this.advance();
            if (name !== expectedName) {
                this.report("KL2005", `END name mismatch: expected END ${expectedName}, found END ${name}`, last.span, {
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
                });
            }
        }
        return this.expectEndOfLine("END", last);
    }
    // ------------------------------------------------------------------
    // Program / PAGE
    // ------------------------------------------------------------------
    parseProgram() {
        let page = null;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "PAGE")) {
                if (page !== null) {
                    this.report("KL2007", "Duplicate PAGE block: a program may contain only one PAGE", token.span);
                    this.parsePage(); // parse and discard so recovery stays in sync
                }
                else {
                    page = this.parsePage();
                }
            }
            else if (this.isWord(token, "END")) {
                this.report("KL2003", "Unexpected END outside any block", token.span);
                this.skipToNextLine();
            }
            else {
                this.report("KL2006", `Content outside PAGE: expected PAGE, found ${describe(token)}`, token.span);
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
    /**
     * Parse a LAYOUT file (spec 3.5):
     *
     *   LAYOUT "main"
     *   HEAD ... END HEAD     (theme defaults; page HEAD wins)
     *   STYLE ... END STYLE   (theme; page rules win)
     *   BODY
     *       HEADER ... END
     *       SLOT "content"
     *       FOOTER ... END
     *   END BODY
     *   END LAYOUT
     */
    parseLayoutProgram() {
        let layout = null;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "LAYOUT")) {
                if (layout !== null) {
                    this.report("KL3039", "Duplicate LAYOUT block in a layout file: keeping the first", token.span);
                    this.parseLayoutBlock();
                }
                else {
                    layout = this.parseLayoutBlock();
                }
            }
            else if (this.isWord(token, "END")) {
                this.report("KL2003", "Unexpected END outside any block", token.span);
                this.skipToNextLine();
            }
            else {
                this.report("KL3039", `Content outside LAYOUT: a layout file must contain one LAYOUT block, found ${describe(token)}`, token.span);
                this.skipToNextLine();
            }
        }
        if (layout === null && this.diagnostics.length === 0) {
            this.report("KL3039", "Expected LAYOUT, found end of input", this.peek().span);
        }
        return layout;
    }
    /** Parse a project styles file (spec 3.4): bare STYLES, or PAGE/LAYOUT wrapping one. */
    parseStylesProgram() {
        let styles = null;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "STYLES")) {
                if (styles !== null) {
                    this.report("KL3005", "Duplicate STYLES block in a styles file: keeping the first", token.span);
                    this.parseStyles();
                }
                else {
                    styles = this.parseStyles();
                }
            }
            else if (this.isWord(token, "PAGE")) {
                const page = this.parsePage();
                if (styles === null)
                    styles = page.styles;
            }
            else if (this.isWord(token, "LAYOUT")) {
                const layout = this.parseLayoutBlock();
                if (styles === null)
                    styles = layout.styles;
            }
            else if (this.isWord(token, "END")) {
                this.report("KL2003", "Unexpected END outside any block", token.span);
                this.skipToNextLine();
            }
            else {
                this.report("KL2001", `Expected STYLES in a styles file, found ${describe(token)}`, token.span);
                this.skipToNextLine();
            }
        }
        if (styles === null && this.diagnostics.length === 0) {
            this.report("KL3043", "Expected STYLES, found end of input", this.peek().span);
        }
        return styles;
    }
    parseLayoutBlock() {
        const opener = this.advance(); // LAYOUT
        this.blockStack.push("END LAYOUT");
        let last = opener;
        let name = null;
        const next = this.peek();
        if (next.kind === "String") {
            last = this.advance();
            name = tokenText(last);
            last = this.expectEndOfLine("LAYOUT", last);
        }
        else {
            this.report("KL2001", `Expected a string after LAYOUT, found ${describe(next)}`, next.span);
            this.skipToNextLine();
        }
        const layout = {
            kind: "Layout",
            name,
            head: null,
            style: null,
            body: null,
            styles: null,
            fonts: [],
            span: opener.span,
        };
        for (;;) {
            this.skipNewlines();
            if (this.atEof) {
                this.reportUnclosed("LAYOUT", "Unclosed LAYOUT block: missing END LAYOUT", opener.span);
                break;
            }
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === "END") {
                last = this.consumeEnd("LAYOUT");
                break;
            }
            if (word === "HEAD") {
                const head = this.parseHead();
                last = { ...token, span: head.span };
                if (layout.head !== null) {
                    this.report("KL3005", "Duplicate HEAD block in layout: keeping the first HEAD", head.span);
                }
                else {
                    layout.head = head;
                }
            }
            else if (word === "STYLE") {
                const style = this.parseStyle();
                last = { ...token, span: style.span };
                if (layout.style !== null) {
                    this.report("KL3005", "Duplicate STYLE block in layout: keeping the first STYLE", style.span);
                }
                else {
                    layout.style = style;
                }
            }
            else if (word === "FONT") {
                const font = this.parseFont();
                last = { ...token, span: font.span };
                layout.fonts.push(font);
            }
            else if (word === "STYLES") {
                const styles = this.parseStyles();
                last = { ...token, span: styles.span };
                if (layout.styles !== null) {
                    this.report("KL3005", "Duplicate STYLES block in layout: keeping the first STYLES", styles.span);
                }
                else {
                    layout.styles = styles;
                }
            }
            else if (word === "BODY") {
                const body = this.parseBody();
                last = { ...token, span: body.span };
                if (layout.body !== null) {
                    this.report("KL3005", "Duplicate BODY block in layout: keeping the first BODY", body.span);
                }
                else {
                    layout.body = body;
                }
            }
            else if (word === "LAYOUT") {
                this.report("KL3039", "Layouts cannot nest: a LAYOUT file cannot declare another LAYOUT", token.span);
                this.skipToNextLine();
            }
            else {
                this.report("KL2001", `Expected HEAD, STYLE, BODY or END LAYOUT in a layout file, found ${describe(token)}`, token.span);
                this.skipToNextLine();
            }
        }
        this.blockStack.pop();
        layout.span = spanBetween(opener.span, last.span);
        return layout;
    }
    /**
     * Parse a component library file (spec 3.10): one or more bare
     * COMPONENT blocks, as installed by `kelik add` into a project's
     * components/ directory. Anything else is KL3070.
     */
    parseComponentProgram() {
        const components = [];
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "COMPONENT")) {
                components.push(this.parseComponent());
            }
            else if (this.isWord(token, "END")) {
                this.report("KL2003", "Unexpected END outside any block", token.span);
                this.skipToNextLine();
            }
            else {
                this.report("KL3070", `Content outside COMPONENT: a component file must contain COMPONENT blocks only, found ${describe(token)}`, token.span);
                this.skipToNextLine();
            }
        }
        if (components.length === 0 && this.diagnostics.length === 0) {
            this.report("KL3070", "Expected COMPONENT, found end of input", this.peek().span);
        }
        return components;
    }
    /**
     * Parse an INCLUDE partial (spec 3.5): a bare list of body
     * commands with no PAGE wrapper, ending at EOF.
     */
    parseFragmentChildren() {
        const children = [];
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                return children;
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === "END") {
                this.report("KL2003", "Unexpected END in a partial file: partials hold body commands only, with no wrapping block", token.span);
                this.skipToNextLine();
                continue;
            }
            const child = word === null ? null : this.parseBodyChild(word);
            if (child !== null) {
                children.push(child);
            }
            else {
                this.report("KL2001", `Expected a body command in a partial file, found ${describe(token)}`, token.span);
                this.skipToNextLine();
            }
        }
    }
    parsePage() {
        const opener = this.advance(); // PAGE
        this.blockStack.push("END PAGE");
        let last = opener;
        let name = null;
        const next = this.peek();
        if (next.kind === "String") {
            last = this.advance();
            name = tokenText(last);
        }
        else if (next.kind === "Newline" || next.kind === "EOF") {
            this.report("KL2001", `Expected a string after PAGE, found ${describe(next)}`, next.span);
        }
        else {
            this.report("KL2001", `Expected a string after PAGE, found ${describe(next)}`, next.span);
            this.skipToNextLine();
            last = opener;
        }
        if (name !== null)
            last = this.expectEndOfLine("PAGE", last);
        const page = {
            kind: "Page",
            name,
            head: null,
            style: null,
            body: null,
            script: null,
            account: null,
            data: [],
            layout: null,
            business: null,
            styles: null,
            fonts: [],
            actions: [],
            payments: [],
            functions: [],
            triggers: [],
            schedules: [],
            apis: [],
            components: [],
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
                }
                else {
                    page.head = head;
                }
            }
            else if (word === "STYLE") {
                const style = this.parseStyle();
                last = { ...token, span: style.span };
                if (page.style !== null) {
                    this.report("KL3005", "Duplicate STYLE block: keeping the first STYLE", style.span);
                }
                else {
                    page.style = style;
                }
            }
            else if (word === "BODY") {
                const body = this.parseBody();
                last = { ...token, span: body.span };
                if (page.body !== null) {
                    this.report("KL3005", "Duplicate BODY block: keeping the first BODY", body.span);
                }
                else {
                    page.body = body;
                }
            }
            else if (word === "SCRIPT") {
                const script = this.parseScript();
                last = { ...token, span: script.span };
                if (page.script !== null) {
                    this.report("KL3005", "Duplicate SCRIPT block: keeping the first SCRIPT", script.span);
                }
                else {
                    page.script = script;
                }
            }
            else if (word === "ACCOUNT") {
                const account = this.parseAccount();
                last = { ...token, span: account.span };
                if (page.account !== null) {
                    this.report("KL3035", "Duplicate ACCOUNT block: keeping the first ACCOUNT", account.span);
                }
                else {
                    page.account = account;
                }
            }
            else if (word === "DATA") {
                const data = this.parseData();
                last = { ...token, span: data.span };
                page.data.push(data);
            }
            else if (word === "ACTION") {
                const action = this.parseAction();
                last = { ...token, span: action.span };
                page.actions.push(action);
            }
            else if (word === "PAYMENT") {
                const payment = this.parsePayment();
                last = { ...token, span: payment.span };
                page.payments.push(payment);
            }
            else if (word === "FUNCTION") {
                const fn = this.parseFunction();
                last = { ...token, span: fn.span };
                page.functions.push(fn);
            }
            else if (word === "SCHEDULE") {
                const schedule = this.parseSchedule();
                last = { ...token, span: schedule.span };
                page.schedules.push(schedule);
            }
            else if (word === "ON") {
                const trigger = this.parseTrigger();
                if (trigger !== null) {
                    last = { ...token, span: trigger.span };
                    page.triggers.push(trigger);
                }
            }
            else if (word === "API") {
                const api = this.parseApi();
                if (api !== null) {
                    last = { ...token, span: api.span };
                    page.apis.push(api);
                }
            }
            else if (word === "COMPONENT") {
                const component = this.parseComponent();
                last = { ...token, span: component.span };
                page.components.push(component);
            }
            else if (word === "LAYOUT") {
                const layout = this.parseLayoutDecl();
                last = { ...token, span: layout.span };
                if (page.layout !== null) {
                    this.report("KL3039", "Duplicate LAYOUT declaration: keeping the first LAYOUT", layout.span);
                }
                else {
                    page.layout = layout;
                }
            }
            else if (word === "BUSINESS") {
                const business = this.parseBusiness();
                last = { ...token, span: business.span };
                if (page.business !== null) {
                    this.report("KL3042", "Duplicate BUSINESS block: keeping the first BUSINESS", business.span);
                }
                else {
                    page.business = business;
                }
            }
            else if (word === "FONT") {
                const font = this.parseFont();
                last = { ...token, span: font.span };
                page.fonts.push(font);
            }
            else if (word === "STYLES") {
                const styles = this.parseStyles();
                last = { ...token, span: styles.span };
                if (page.styles !== null) {
                    this.report("KL3005", "Duplicate STYLES block: keeping the first STYLES", styles.span);
                }
                else {
                    page.styles = styles;
                }
            }
            else {
                this.report("KL2001", `Expected HEAD, STYLE, BODY, SCRIPT, ACCOUNT, DATA, ACTION, PAYMENT, FUNCTION, SCHEDULE, ON, API, COMPONENT, LAYOUT, BUSINESS, FONT or END PAGE, found ${describe(token)}`, token.span);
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
    parsePropLine() {
        const nameToken = this.peek();
        const name = this.wordOf(nameToken);
        if (name === null) {
            this.report("KL2001", `Expected a property name, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
            return null;
        }
        this.advance();
        // Spec 3.6: `ON CLICK TOGGLE "details"` — the spelled-out form
        // of ONCLICK "TOGGLE details". Produces the same ONCLICK prop.
        if (name === "ON" && this.isWord(this.peek(), "CLICK")) {
            this.advance(); // CLICK
            const verbToken = this.peek();
            const verb = this.wordOf(verbToken);
            if (verb === null) {
                this.report("KL3048", `Expected an interaction verb after ON CLICK (TOGGLE, SHOW, HIDE, OPEN, CLOSE, COPY, SHARE), found ${describe(verbToken)}`, verbToken.span);
                this.skipToNextLine();
                return null;
            }
            this.advance();
            let arg = "";
            let last = verbToken;
            if (this.peek().kind === "String") {
                const argToken = this.advance();
                arg = tokenText(argToken);
                last = argToken;
            }
            this.expectEndOfLine("ONCLICK", last);
            return {
                name: "ONCLICK",
                value: arg === "" ? verb : `${verb} ${arg}`,
                span: spanBetween(nameToken.span, last.span),
                valueSpan: last.span,
            };
        }
        // Spec 3.10: `DESTINATION "crm" "https://…"` — a named form
        // delivery destination. The name lands in Prop.arg, the
        // endpoint (or "web3forms") in Prop.value. Spec 3.20.4:
        // LINK/META/FOOTERLINK take the same two-string shape (LINK
        // an optional third string, the MIME type, in Prop.arg2).
        // ATTR "data-track" "hero" is the same shape: the attribute
        // name lands in Prop.arg, its value in Prop.value.
        if (name === "DESTINATION" || name === "LINK" || name === "META" || name === "FOOTERLINK" || name === "ATTR") {
            const nameToken = this.peek();
            if (nameToken.kind !== "String") {
                this.report("KL2001", `Expected a quoted first value after ${name}, found ${describe(nameToken)}`, nameToken.span);
                this.skipToNextLine();
                return null;
            }
            this.advance();
            const urlToken = this.peek();
            if (urlToken.kind !== "String") {
                this.report("KL2001", `Expected a quoted second value after ${name} "${tokenText(nameToken)}", found ${describe(urlToken)}`, urlToken.span);
                this.skipToNextLine();
                return null;
            }
            this.advance();
            let arg2;
            let last = urlToken;
            if (name === "LINK" && this.peek().kind === "String") {
                const typeToken = this.advance();
                arg2 = tokenText(typeToken);
                last = typeToken;
            }
            this.expectEndOfLine(name, last);
            return {
                name,
                value: tokenText(urlToken),
                arg: tokenText(nameToken),
                ...(arg2 !== undefined ? { arg2 } : {}),
                span: spanBetween(nameToken.span, last.span),
                valueSpan: urlToken.span,
            };
        }
        // Spec 3.10: budget relaxation. `BUDGET "20KB" RELAXED
        // "reason"` caps the page but downgrades an exceedance to a
        // recorded warning; `BUDGET RELAXED "reason"` alone relaxes
        // the project default budget. REQUESTS takes the same suffix.
        if ((name === "BUDGET" || name === "REQUESTS") && this.isWord(this.peek(), "RELAXED")) {
            this.advance(); // RELAXED
            let reason = "";
            let last = nameToken;
            if (this.peek().kind === "String") {
                const reasonToken = this.advance();
                reason = tokenText(reasonToken);
                last = reasonToken;
            }
            this.expectEndOfLine(name, last);
            return {
                name,
                value: "",
                relaxed: reason,
                span: spanBetween(nameToken.span, last.span),
            };
        }
        // Spec 3.5: `NAME TOKEN "brand"` — a design-token reference.
        // The value is resolved from the project tokens by the
        // compiler before semantic analysis.
        if (this.isWord(this.peek(), "TOKEN")) {
            this.advance();
            const tokenNameToken = this.peek();
            if (tokenNameToken.kind !== "String") {
                this.report("KL2001", `Expected a quoted token name after TOKEN, found ${describe(tokenNameToken)}`, tokenNameToken.span);
                this.skipToNextLine();
                return null;
            }
            this.advance();
            this.expectEndOfLine(name, tokenNameToken);
            return {
                name,
                value: "",
                token: tokenText(tokenNameToken),
                span: spanBetween(nameToken.span, tokenNameToken.span),
                valueSpan: tokenNameToken.span,
            };
        }
        const valueToken = this.peek();
        let value;
        if (valueToken.kind === "String") {
            value = tokenText(valueToken);
        }
        else if (valueToken.kind === "Boolean") {
            value = tokenBoolean(valueToken);
        }
        else if (valueToken.kind === "Keyword" || valueToken.kind === "Identifier") {
            value = tokenText(valueToken);
        }
        else {
            this.report("KL2001", `Expected a value after ${name}, found ${describe(valueToken)}`, valueToken.span);
            this.skipToNextLine();
            return null;
        }
        this.advance();
        // Spec 3.10: `BUDGET "20KB" RELAXED "reason"` — the RELAXED
        // suffix records why an exceedance is tolerated.
        if ((name === "BUDGET" || name === "REQUESTS") && this.isWord(this.peek(), "RELAXED")) {
            this.advance(); // RELAXED
            let reason = "";
            let last = valueToken;
            if (this.peek().kind === "String") {
                const reasonToken = this.advance();
                reason = tokenText(reasonToken);
                last = reasonToken;
            }
            this.expectEndOfLine(name, last);
            return {
                name,
                value,
                relaxed: reason,
                span: spanBetween(nameToken.span, last.span),
                valueSpan: valueToken.span,
            };
        }
        this.expectEndOfLine(name, valueToken);
        return {
            name,
            value,
            span: spanBetween(nameToken.span, valueToken.span),
            valueSpan: valueToken.span,
        };
    }
    /** Parse prop lines until END / EOF. Returns props plus closing info. */
    parsePropBlockBody(blockName, opener) {
        const props = [];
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
    parseHead() {
        const opener = this.advance(); // HEAD
        this.blockStack.push("END HEAD");
        this.expectEndOfLine("HEAD", opener);
        const { props, last } = this.parsePropBlockBody("HEAD", opener);
        this.blockStack.pop();
        return { kind: "Head", props, span: spanBetween(opener.span, last.span) };
    }
    /** Parse a `LAYOUT "name"` declaration line (spec 3.5). */
    parseLayoutDecl() {
        const opener = this.advance(); // LAYOUT
        let name = "";
        let last = opener;
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            name = tokenText(nameToken);
            last = nameToken;
        }
        else {
            this.report("KL2001", `Expected a quoted layout name after LAYOUT, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
        }
        if (name !== "")
            last = this.expectEndOfLine("LAYOUT", last);
        return { name, span: spanBetween(opener.span, last.span) };
    }
    /** Parse a BUSINESS block (spec 3.5): prop lines until END. */
    parseBusiness() {
        const opener = this.advance(); // BUSINESS
        this.blockStack.push("END BUSINESS");
        this.expectEndOfLine("BUSINESS", opener);
        const { props, last } = this.parsePropBlockBody("BUSINESS", opener);
        this.blockStack.pop();
        return { kind: "Business", props, span: spanBetween(opener.span, last.span) };
    }
    /** Parse an ACCOUNT block (spec 3.3): prop lines (LOGIN) until END. */
    parseAccount() {
        const opener = this.advance(); // ACCOUNT
        this.blockStack.push("END ACCOUNT");
        this.expectEndOfLine("ACCOUNT", opener);
        const { props, last } = this.parsePropBlockBody("ACCOUNT", opener);
        this.blockStack.pop();
        return { kind: "Account", props, span: spanBetween(opener.span, last.span) };
    }
    /**
     * Parse one FIELD line (spec 3.3; RELATION/OWNER/PERUSER/ONDELETE
     * spec 3.8):
     *   FIELD "name" TYPE [PRIVATE] [ENCRYPTED] [PERUSER] [REQUIRED]
     *   FIELD "customer_id" RELATION "customers" [ONDELETE CASCADE]
     *   FIELD "owner_id" OWNER
     * Returns null (after reporting) when unusable.
     */
    parseFieldLine() {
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
        let encrypted = false;
        let perUser = false;
        let choices;
        let relation;
        let onDelete;
        let last = typeToken;
        // CHOICE/ENUM carry their options inline: FIELD "size" CHOICE "S,M,L"
        if ((typeWord === "CHOICE" || typeWord === "ENUM") && this.peek().kind === "String") {
            const optToken = this.advance();
            choices = tokenText(optToken)
                .split(",")
                .map((c) => c.trim())
                .filter((c) => c !== "");
            last = optToken;
        }
        // RELATION carries its target table inline (spec 3.8).
        if (typeWord === "RELATION" && this.peek().kind === "String") {
            const relToken = this.advance();
            relation = tokenText(relToken);
            last = relToken;
        }
        for (;;) {
            const word = this.wordOf(this.peek());
            if (word === "PRIVATE") {
                isPrivate = true;
                last = this.advance();
            }
            else if (word === "REQUIRED") {
                required = true;
                last = this.advance();
            }
            else if (word === "ENCRYPTED") {
                encrypted = true;
                isPrivate = true;
                last = this.advance();
            }
            else if (word === "PERUSER") {
                perUser = true;
                last = this.advance();
            }
            else if (word === "ONDELETE") {
                this.advance();
                const valueToken = this.peek();
                const valueWord = this.wordOf(valueToken);
                if (valueWord !== null) {
                    // Any word is stored; the semantic pass validates the
                    // mode (KL3063) so the diagnostic can offer a fix.
                    onDelete = valueWord;
                    last = this.advance();
                }
                else {
                    this.report("KL2001", `Expected RESTRICT, CASCADE or SETNULL after ONDELETE, found ${describe(valueToken)}`, valueToken.span);
                    last = valueToken;
                    break;
                }
            }
            else {
                break;
            }
        }
        last = this.expectEndOfLine("FIELD", last);
        return {
            name: tokenText(nameToken),
            type: typeWord,
            private: isPrivate,
            required,
            ...(encrypted ? { encrypted: true } : {}),
            ...(choices !== undefined ? { choices } : {}),
            ...(relation !== undefined ? { relation } : {}),
            ...(onDelete !== undefined ? { onDelete } : {}),
            ...(typeWord === "OWNER" ? { owner: true } : {}),
            ...(perUser ? { perUser: true } : {}),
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
    parseData() {
        const opener = this.advance(); // DATA
        this.blockStack.push("END DATA");
        let last = opener;
        let name = "";
        let repo = null;
        let repoSpan;
        let backend = "github";
        let supabaseUrl = null;
        let supabaseSpan;
        let apiUrl = null;
        let apiSpan;
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            name = tokenText(nameToken);
            last = nameToken;
        }
        else {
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
            }
            else {
                this.report("KL2001", `Expected a quoted "owner/repo" after GITHUB, found ${describe(repoToken)}`, repoToken.span);
                this.skipToNextLine();
            }
        }
        else if (this.isWord(this.peek(), "SUPABASE")) {
            // Spec 3.7: DATA "orders" SUPABASE "https://ref.supabase.co"
            // The URL may be omitted when kelik.json carries the project.
            backend = "supabase";
            last = this.advance();
            const urlToken = this.peek();
            if (urlToken.kind === "String") {
                this.advance();
                supabaseUrl = tokenText(urlToken);
                supabaseSpan = urlToken.span;
                last = urlToken;
            }
        }
        else if (this.isWord(this.peek(), "MYSQL") || this.isWord(this.peek(), "POSTGRES")) {
            // Spec 3.8: DATA "orders" MYSQL "https://api.example.com" —
            // the URL is the generated API's base (kelik.json "sql" may
            // supply it instead). The database itself is never addressed
            // from the browser.
            const word = this.wordOf(this.peek());
            backend = word === "MYSQL" ? "mysql" : "postgres";
            last = this.advance();
            const urlToken = this.peek();
            if (urlToken.kind === "String") {
                this.advance();
                apiUrl = tokenText(urlToken);
                apiSpan = urlToken.span;
                last = urlToken;
            }
        }
        else if (this.isWord(this.peek(), "LOCAL")) {
            // Spec 3.13: DATA "posts" LOCAL — a typed collection whose
            // RECORDs are compile-time content (no runtime backend).
            // BIND renders the records; data views and LIVE need a
            // real backend (KL3137).
            backend = "local";
            last = this.advance();
        }
        // Spec 3.12: DATA "prices" LIVE — content-live collection.
        // The LIVE keyword rides the header after any backend clause
        // (a LIVE TRUE prop line inside the block also counts).
        let live = false;
        if (this.isWord(this.peek(), "LIVE")) {
            live = true;
            last = this.advance();
        }
        if (name !== "")
            last = this.expectEndOfLine("DATA", last);
        const props = [];
        const fields = [];
        const records = [];
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "END")) {
                last = this.consumeEnd("DATA");
                closed = true;
                break;
            }
            const word = this.wordOf(token);
            if (word === "RECORD") {
                const record = this.parseRecord();
                records.push(record);
                last = { ...token, span: record.span };
                continue;
            }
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
            if (word === "SUPABASE") {
                const prop = this.parsePropLine();
                if (prop !== null) {
                    backend = "supabase";
                    if (typeof prop.value === "string" && supabaseUrl === null) {
                        supabaseUrl = prop.value;
                        supabaseSpan = prop.valueSpan;
                    }
                    props.push(prop);
                    last = { ...token, span: prop.span };
                }
                continue;
            }
            if (word === "MYSQL" || word === "POSTGRES") {
                const prop = this.parsePropLine();
                if (prop !== null) {
                    backend = word === "MYSQL" ? "mysql" : "postgres";
                    if (typeof prop.value === "string" && apiUrl === null) {
                        apiUrl = prop.value;
                        apiSpan = prop.valueSpan;
                    }
                    props.push(prop);
                    last = { ...token, span: prop.span };
                }
                continue;
            }
            if (word === "LOCAL") {
                const prop = this.parsePropLine();
                if (prop !== null) {
                    backend = "local";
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
            backend,
            repo,
            ...(repoSpan ? { repoSpan } : {}),
            supabaseUrl,
            ...(supabaseSpan ? { supabaseSpan } : {}),
            apiUrl,
            ...(apiSpan ? { apiSpan } : {}),
            props,
            fields,
            records,
            ...(live ? { live: true } : {}),
            span: spanBetween(opener.span, last.span),
        };
    }
    /**
     * Parse one RECORD block (spec 3.10): compile-time seed values
     * for a DATA table, one `"field" "value"` line per field
     * (TRUE/FALSE for BOOL fields). Values are type-checked
     * against the table's FIELD declarations in semantic analysis.
     */
    parseRecord() {
        const opener = this.advance(); // RECORD
        this.blockStack.push("END RECORD");
        let last = this.expectEndOfLine("RECORD", opener);
        const values = [];
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "END")) {
                last = this.consumeEnd("RECORD");
                closed = true;
                break;
            }
            if (token.kind !== "String") {
                this.report("KL2001", `Expected a quoted field name in RECORD, found ${describe(token)}: write "field" "value" lines`, token.span);
                this.skipToNextLine();
                continue;
            }
            const nameToken = this.advance();
            const valueToken = this.peek();
            if (valueToken.kind !== "String" && valueToken.kind !== "Boolean") {
                this.report("KL2001", `Expected a quoted value (or TRUE/FALSE) after "${tokenText(nameToken)}" in RECORD, found ${describe(valueToken)}`, valueToken.span);
                this.skipToNextLine();
                continue;
            }
            this.advance();
            last = this.expectEndOfLine("RECORD", valueToken);
            values.push({
                name: tokenText(nameToken),
                value: valueToken.kind === "Boolean" ? tokenBoolean(valueToken) : tokenText(valueToken),
                span: spanBetween(nameToken.span, valueToken.span),
                nameSpan: nameToken.span,
                valueSpan: valueToken.span,
            });
        }
        if (!closed) {
            this.reportUnclosed("RECORD", "Unclosed RECORD block: missing END RECORD", opener.span);
        }
        this.blockStack.pop();
        return { values, span: spanBetween(opener.span, last.span) };
    }
    /**
     * Parse a COMPONENT block (spec 3.8): a reusable template.
     *
     *   COMPONENT "PriceCard"
     *       PROP "title" TEXT REQUIRED
     *       PROP "price" TEXT "Ask for a quote"
     *       DIV
     *           H3 "{{title}}"
     *           SLOT "content"
     *       END DIV
     *   END COMPONENT
     *
     * PROP lines declare parameters; the remaining lines are ordinary
     * body commands forming the template (at most one SLOT).
     */
    parseComponent() {
        const opener = this.advance(); // COMPONENT
        this.blockStack.push("END COMPONENT");
        let last = opener;
        let name = "";
        let nameSpan;
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            name = tokenText(nameToken);
            nameSpan = nameToken.span;
            last = nameToken;
        }
        else {
            this.report("KL2001", `Expected a quoted component name after COMPONENT, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
        }
        if (name !== "")
            last = this.expectEndOfLine("COMPONENT", last);
        const props = [];
        const body = [];
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === "END") {
                last = this.consumeEnd("COMPONENT");
                closed = true;
                break;
            }
            if (word === "PROP") {
                const prop = this.parseComponentProp();
                if (prop !== null) {
                    props.push(prop);
                    last = { ...token, span: prop.span };
                }
                continue;
            }
            const child = word === null ? null : this.parseBodyChild(word);
            if (child !== null) {
                body.push(child);
                last = { ...token, span: child.span };
            }
            else {
                this.report("KL2001", `Expected a PROP line, a body command or END COMPONENT inside COMPONENT, found ${describe(token)}`, token.span);
                this.skipToNextLine();
            }
        }
        if (!closed) {
            this.reportUnclosed("COMPONENT", "Unclosed COMPONENT block: missing END COMPONENT", opener.span);
        }
        this.blockStack.pop();
        return {
            kind: "Component",
            name,
            props,
            body,
            span: spanBetween(opener.span, last.span),
            ...(nameSpan ? { nameSpan } : {}),
        };
    }
    /** Parse one PROP line of a COMPONENT: PROP "name" TYPE ["default"] [REQUIRED]. */
    parseComponentProp() {
        const opener = this.advance(); // PROP
        let last = opener;
        const nameToken = this.peek();
        if (nameToken.kind !== "String") {
            this.report("KL2001", `Expected a quoted prop name after PROP, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
            return null;
        }
        this.advance();
        const name = tokenText(nameToken);
        last = nameToken;
        let type = "TEXT";
        const typeToken = this.peek();
        const typeWord = this.wordOf(typeToken);
        if (typeWord !== null && typeToken.kind !== "String") {
            this.advance();
            type = typeWord;
            last = typeToken;
        }
        let defaultValue = null;
        let required = false;
        for (;;) {
            const token = this.peek();
            if (token.kind === "String") {
                this.advance();
                defaultValue = tokenText(token);
                last = token;
                continue;
            }
            if (this.isWord(token, "REQUIRED")) {
                this.advance();
                required = true;
                last = token;
                continue;
            }
            break;
        }
        last = this.expectEndOfLine("PROP", last);
        return {
            name,
            type,
            defaultValue,
            required,
            span: spanBetween(opener.span, last.span),
            nameSpan: nameToken.span,
        };
    }
    /**
     * Parse a USE block (spec 3.8): instantiate a COMPONENT.
     *
     *   USE "PriceCard"
     *       title "Manual lessons"
     *       P "Slot content."
     *   END USE
     *
     * Prop value lines are lowercase `name "value"` pairs; body
     * commands after them become the SLOT children. A bare
     * `USE "Name"` line with no block is also accepted when the next
     * line opens no prop/child (mirrors the DATATABLE rule: block
     * form only when the following line is a lowercase prop name or
     * a body command that cannot belong to the parent — to stay
     * unambiguous, the block form is used whenever the next
     * non-blank line is a lowercase prop line; children require the
     * block form with END USE).
     */
    parseUseAs(word) {
        const opener = this.advance(); // USE / EXTENSION
        let last = opener;
        let component = "";
        let nameSpan;
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            component = tokenText(nameToken);
            nameSpan = nameToken.span;
            last = nameToken;
        }
        else {
            this.report("KL2001", `Expected a quoted component name after ${word}, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
        }
        if (component !== "")
            last = this.expectEndOfLine(word, last);
        const values = [];
        const children = [];
        // Block form when the next line starts a prop line or a body
        // child that ends with END USE. A following body command at
        // parent level would be ambiguous, so — like DATATABLE — the
        // block form opens only on a prop line (a lowercase identifier,
        // or a keyword that starts no body command, followed by a
        // value). Children therefore require at least one prop line
        // first; documented in SPEC §13.9. An immediate END USE is
        // unambiguous (spec 3.13), so an empty block also opens.
        const isPropLine = this.isUsePropStart(this.peekAfterNewlines());
        const emptyBlock = (() => {
            let i = this.pos;
            while (i < this.tokens.length && this.tokens[i]?.kind === "Newline")
                i++;
            const first = this.tokens[i];
            const second = this.tokens[i + 1];
            return (first !== undefined &&
                this.wordOf(first) === "END" &&
                second !== undefined &&
                this.wordOf(second) === word);
        })();
        if (isPropLine || emptyBlock) {
            this.blockStack.push(`END ${word}`);
            for (;;) {
                this.skipNewlines();
                if (this.atEof) {
                    this.reportUnclosed(word, `Unclosed ${word} block: missing END ${word}`, opener.span);
                    break;
                }
                const token = this.peek();
                const childWord = this.wordOf(token);
                if (childWord === "END") {
                    last = this.consumeEnd(word);
                    break;
                }
                if (this.isUsePropStart(token)) {
                    const prop = this.parseUsePropLine();
                    if (prop !== null) {
                        values.push(prop);
                        last = { ...token, span: prop.span };
                    }
                    continue;
                }
                const child = childWord === null ? null : this.parseBodyChild(childWord);
                if (child !== null) {
                    children.push(child);
                    last = { ...token, span: child.span };
                }
                else {
                    this.report("KL2001", `Expected a prop line (name "value"), a body command or END ${word} inside ${word}, found ${describe(token)}`, token.span);
                    this.skipToNextLine();
                }
            }
            this.blockStack.pop();
        }
        return {
            kind: "Use",
            component,
            values,
            children,
            span: spanBetween(opener.span, last.span),
            ...(nameSpan ? { nameSpan } : {}),
        };
    }
    /** Parse one lowercase prop line inside USE: title "Manual lessons". */
    parseUsePropLine() {
        const nameToken = this.advance();
        const name = tokenText(nameToken).toLowerCase();
        const valueToken = this.peek();
        let value;
        if (valueToken.kind === "String") {
            value = tokenText(valueToken);
        }
        else if (valueToken.kind === "Boolean") {
            value = tokenBoolean(valueToken);
        }
        else {
            this.report("KL2001", `Expected a quoted value after ${name} in USE, found ${describe(valueToken)}`, valueToken.span);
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
    /**
     * True when `token` starts a USE prop line: an identifier, or a
     * keyword that begins no body command (TITLE, TEXT is a leaf —
     * excluded) followed on the same line by a string/boolean value.
     * Body commands win, so slot children parse as children.
     */
    isUsePropStart(token) {
        if (token === null)
            return false;
        // Identifier-spelled body commands (QUERY, POSTTITLE, …) are
        // slot children, never prop lines — but only in their exact
        // uppercase spelling: a lowercase prop named e.g. `note` is a
        // prop, not a NOTE child.
        const startWord = this.wordOf(token);
        if (startWord !== null &&
            BODY_COMMANDS.has(startWord) &&
            token.value === startWord) {
            return false;
        }
        if (token.kind === "Identifier")
            return true;
        if (token.kind !== "Keyword")
            return false;
        const word = this.wordOf(token);
        if (word === null || word === "END")
            return false;
        if (LEAF_TAGS.has(word) || CONTAINER_TAGS.has(word) || word in PROP_BLOCK_KINDS)
            return false;
        const specials = new Set([
            "FORM", "DATATABLE", "DATAFORM", "DATASTATS", "INCLUDE", "SLOT", "PAGES",
            "TABS", "TAB", "ACCORDION", "MODAL", "COUNTDOWN", "OPENHOURS", "LIVECONTENT", "CALL",
            "PAYBUTTON", "USE", "FIELD", "EFFECT",
        ]);
        if (specials.has(word))
            return false;
        // A prop line is `name value` on one line: the following token
        // (no newline between) must be a string or boolean.
        const idx = this.tokens.indexOf(token);
        const next = idx >= 0 ? this.tokens[idx + 1] : undefined;
        return next !== undefined && (next.kind === "String" || next.kind === "Boolean");
    }
    /** The next non-newline token without consuming anything, or null at EOF. */
    peekAfterNewlines() {
        let i = this.pos;
        while (i < this.tokens.length && this.tokens[i]?.kind === "Newline")
            i++;
        return this.tokens[i] ?? null;
    }
    /**
     * Parse an ACTION block (spec 3.7): a transactional operation
     * compiled to a Supabase Postgres RPC.
     *
     *   ACTION "sell-item"
     *       TABLE "menu"
     *       DECREMENT "stock"
     *       BY "qty"
     *       INSERT "orders"
     *   END
     */
    parseAction() {
        const opener = this.advance(); // ACTION
        this.blockStack.push("END ACTION");
        let last = opener;
        let name = "";
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            name = tokenText(nameToken);
            last = nameToken;
        }
        else {
            this.report("KL2001", `Expected a quoted action name after ACTION, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
        }
        if (name !== "")
            last = this.expectEndOfLine("ACTION", last);
        const { props, last: bodyLast } = this.parsePropBlockBody("ACTION", opener);
        last = bodyLast;
        this.blockStack.pop();
        return { kind: "Action", name, props, span: spanBetween(opener.span, last.span) };
    }
    /** Parse a FUNCTION block (spec 3.8): name + prop lines (TABLE/AUTH). */
    parseFunction() {
        const opener = this.advance(); // FUNCTION
        this.blockStack.push("END FUNCTION");
        let last = opener;
        let name = "";
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            name = tokenText(nameToken);
            last = nameToken;
        }
        else {
            this.report("KL2001", `Expected a quoted function name after FUNCTION, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
        }
        if (name !== "")
            last = this.expectEndOfLine("FUNCTION", last);
        const { props, last: bodyLast } = this.parsePropBlockBody("FUNCTION", opener);
        last = bodyLast;
        this.blockStack.pop();
        return { kind: "Function", name, props, span: spanBetween(opener.span, last.span) };
    }
    /** Parse a SCHEDULE block (spec 3.8): name + prop lines (CRON/CALL). */
    parseSchedule() {
        const opener = this.advance(); // SCHEDULE
        this.blockStack.push("END SCHEDULE");
        let last = opener;
        let name = "";
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            name = tokenText(nameToken);
            last = nameToken;
        }
        else {
            this.report("KL2001", `Expected a quoted schedule name after SCHEDULE, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
        }
        if (name !== "")
            last = this.expectEndOfLine("SCHEDULE", last);
        const { props, last: bodyLast } = this.parsePropBlockBody("SCHEDULE", opener);
        last = bodyLast;
        this.blockStack.pop();
        return { kind: "Schedule", name, props, span: spanBetween(opener.span, last.span) };
    }
    /**
     * Parse a trigger line (spec 3.8):
     *   ON INSERT "orders" CALL "send-confirmation"
     * Events: INSERT, UPDATE, DELETE.
     */
    parseTrigger() {
        const opener = this.advance(); // ON
        const eventToken = this.peek();
        const eventWord = this.wordOf(eventToken);
        if (eventWord !== "INSERT" && eventWord !== "UPDATE" && eventWord !== "DELETE") {
            this.report("KL2001", `Expected INSERT, UPDATE or DELETE after ON, found ${describe(eventToken)}`, eventToken.span);
            this.skipToNextLine();
            return null;
        }
        this.advance();
        const tableToken = this.peek();
        if (tableToken.kind !== "String") {
            this.report("KL2001", `Expected a quoted table name after ON ${eventWord}, found ${describe(tableToken)}`, tableToken.span);
            this.skipToNextLine();
            return null;
        }
        this.advance();
        const callToken = this.peek();
        if (!this.isWord(callToken, "CALL")) {
            this.report("KL2001", `Expected CALL after ON ${eventWord} "${tokenText(tableToken)}", found ${describe(callToken)}`, callToken.span);
            this.skipToNextLine();
            return null;
        }
        this.advance();
        const fnToken = this.peek();
        if (fnToken.kind !== "String") {
            this.report("KL2001", `Expected a quoted function name after CALL, found ${describe(fnToken)}`, fnToken.span);
            this.skipToNextLine();
            return null;
        }
        this.advance();
        const last = this.expectEndOfLine("ON", fnToken);
        return {
            kind: "Trigger",
            event: eventWord,
            table: tokenText(tableToken),
            call: tokenText(fnToken),
            span: spanBetween(opener.span, last.span),
        };
    }
    /**
     * Parse an API line (spec 3.8): API "menu" PUBLIC |
     * API "orders" AUTHENTICATED.
     */
    parseApi() {
        const opener = this.advance(); // API
        const tableToken = this.peek();
        if (tableToken.kind !== "String") {
            this.report("KL2001", `Expected a quoted table name after API, found ${describe(tableToken)}`, tableToken.span);
            this.skipToNextLine();
            return null;
        }
        this.advance();
        const accessToken = this.peek();
        const accessWord = this.wordOf(accessToken);
        if (accessWord !== "PUBLIC" && accessWord !== "AUTHENTICATED") {
            this.report("KL2001", `Expected PUBLIC or AUTHENTICATED after API "${tokenText(tableToken)}", found ${describe(accessToken)}`, accessToken.span);
            this.skipToNextLine();
            return null;
        }
        this.advance();
        const last = this.expectEndOfLine("API", accessToken);
        return {
            kind: "Api",
            table: tokenText(tableToken),
            access: accessWord === "PUBLIC" ? "public" : "authenticated",
            span: spanBetween(opener.span, last.span),
        };
    }
    /**
     * Parse a PAYMENT block (spec 3.7): Stripe Payment Links.
     *
     *   PAYMENT "stripe"
     *       LINK "https://buy.stripe.com/test_..."
     *       LINK "20" "https://buy.stripe.com/test_..."
     *       SUCCESS "thanks.html"
     *   END
     *
     * LINK lines carry one string (default link) or two (amount, url).
     */
    parsePayment() {
        const opener = this.advance(); // PAYMENT
        this.blockStack.push("END PAYMENT");
        let last = opener;
        let provider = "";
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            provider = tokenText(nameToken);
            last = nameToken;
        }
        else {
            this.report("KL2001", `Expected a quoted provider after PAYMENT, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
        }
        if (provider !== "")
            last = this.expectEndOfLine("PAYMENT", last);
        const links = [];
        const props = [];
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "END")) {
                last = this.consumeEnd("PAYMENT");
                closed = true;
                break;
            }
            if (this.wordOf(token) === "LINK") {
                this.advance();
                const first = this.peek();
                if (first.kind !== "String") {
                    this.report("KL2001", `Expected a quoted URL or amount after LINK, found ${describe(first)}`, first.span);
                    this.skipToNextLine();
                    continue;
                }
                this.advance();
                const second = this.peek();
                if (second.kind === "String") {
                    this.advance();
                    links.push({ amount: tokenText(first), url: tokenText(second), span: spanBetween(token.span, second.span) });
                    last = second;
                }
                else {
                    links.push({ amount: "", url: tokenText(first), span: spanBetween(token.span, first.span) });
                    last = first;
                }
                last = this.expectEndOfLine("LINK", last);
                continue;
            }
            const prop = this.parsePropLine();
            if (prop !== null) {
                props.push(prop);
                last = { ...token, span: prop.span };
            }
        }
        if (!closed)
            this.reportUnclosed("PAYMENT", "Unclosed PAYMENT block: missing END", opener.span);
        this.blockStack.pop();
        return { kind: "Payment", provider, links, props, span: spanBetween(opener.span, last.span) };
    }
    /** The first command word on the next non-empty line, without consuming it. */
    peekWordAfterNewlines() {
        let offset = 0;
        while (this.peek(offset).kind === "Newline")
            offset += 1;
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
    parseDataView(word) {
        const opener = this.advance();
        let last = opener;
        let table = "";
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            table = tokenText(nameToken);
            last = nameToken;
        }
        else {
            this.report("KL2001", `Expected a quoted table name after ${word}, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
        }
        if (table !== "")
            last = this.expectEndOfLine(word, last);
        const propNames = word === "DATATABLE"
            ? new Set(["TITLE", "EDITABLE", "LIVE", "ROWCALL", "ROWCALLLABEL", "FILTER"])
            : word === "DATASTATS"
                ? new Set(["TITLE", "SUM", "COUNT", "RECENT"])
                : new Set(["TITLE", "SUBMIT", "BUTTON"]);
        const nextWord = this.peekWordAfterNewlines();
        let props = [];
        if (nextWord !== null && propNames.has(nextWord)) {
            this.blockStack.push(`END ${word}`);
            const body = this.parsePropBlockBody(word, opener);
            props = body.props;
            last = body.last;
            this.blockStack.pop();
        }
        return {
            kind: word === "DATATABLE" ? "DataTable" : word === "DATASTATS" ? "DataStats" : "DataForm",
            table,
            props,
            span: spanBetween(opener.span, last.span),
        };
    }
    /**
     * Parse a BIND content binding (spec 3.12) or a QUERY loop:
     *
     *   BIND "prices" LIVE
     *       TEMPLATE
     *           H3 "{service}"
     *           P "£{price}"
     *       END TEMPLATE
     *       EMPTY "Prices coming soon."
     *       REFRESH "60"
     *   END BIND
     *
     *   QUERY "posts" LIMIT "3" SORT "date" ORDER "desc"
     *       TEMPLATE
     *           H3 "{title}"
     *       END TEMPLATE
     *   END QUERY
     *
     * QUERY normalises onto the same Bind node (the BIND machinery
     * renders its snapshot rows) carrying a QUERY "true" marker prop
     * plus LIMIT/SORT/ORDER; semantic analysis and codegen apply the
     * compile-time sort/limit and never refresh it at runtime. QUERY
     * header props (LIMIT/SORT/ORDER/EMPTY/CLASS/ID) may sit on the
     * header line or as prop lines in the body, like BIND props.
     * The BIND header LIVE flag is optional (a LIVE prop line, or the
     * table's own DATA … LIVE, also makes the binding live). The
     * TEMPLATE block holds one row's body nodes; prop lines may
     * appear before or after it. Placeholder and placement
     * validation is semantic (KL3121–KL3130, KL3177); the parser
     * only shapes the block.
     */
    parseBind(kind) {
        const opener = this.advance(); // BIND / QUERY
        this.blockStack.push(`END ${kind}`);
        let last = opener;
        let table = "";
        let tableSpan;
        let live = false;
        const props = [];
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            table = tokenText(nameToken);
            tableSpan = nameToken.span;
            last = nameToken;
        }
        else {
            this.report("KL2001", kind === "QUERY"
                ? `Expected a quoted source after QUERY ("posts", "products" or a DATA table name), found ${describe(nameToken)}`
                : `Expected a quoted table name after BIND, found ${describe(nameToken)}`, nameToken.span);
            this.skipToNextLine();
        }
        if (kind === "BIND" && this.isWord(this.peek(), "LIVE")) {
            live = true;
            last = this.advance();
        }
        if (kind === "QUERY" && table !== "") {
            // Normalisation marker (see above); span is the QUERY word.
            props.push({ name: "QUERY", value: "true", span: opener.span, valueSpan: opener.span });
            // Header props: LIMIT "3" SORT "date" ORDER "desc" …
            for (;;) {
                const word = this.wordOf(this.peek());
                if (word === null || !["LIMIT", "SORT", "ORDER", "EMPTY", "CLASS", "ID"].includes(word))
                    break;
                const propToken = this.advance();
                const valueToken = this.peek();
                if (valueToken.kind !== "String" && valueToken.kind !== "Boolean" &&
                    valueToken.kind !== "Keyword" && valueToken.kind !== "Identifier") {
                    this.report("KL2001", `Expected a value after ${word} in QUERY header, found ${describe(valueToken)}`, valueToken.span);
                    break;
                }
                this.advance();
                props.push({
                    name: word,
                    value: valueToken.kind === "Boolean" ? tokenBoolean(valueToken) : tokenText(valueToken),
                    span: spanBetween(propToken.span, valueToken.span),
                    valueSpan: valueToken.span,
                });
                last = valueToken;
            }
        }
        if (table !== "")
            last = this.expectEndOfLine(kind, last);
        let template = [];
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === "END") {
                last = this.consumeEnd(kind);
                closed = true;
                break;
            }
            if (word === "TEMPLATE") {
                const tplOpener = this.advance();
                this.blockStack.push("END TEMPLATE");
                this.expectEndOfLine("TEMPLATE", tplOpener);
                const body = this.parseChildren("TEMPLATE", tplOpener);
                template = body.children;
                last = body.last;
                if (!body.closed)
                    this.reportUnclosed("TEMPLATE", "Unclosed TEMPLATE block: missing END TEMPLATE", tplOpener.span);
                this.blockStack.pop();
                continue;
            }
            const prop = this.parsePropLine();
            if (prop !== null) {
                props.push(prop);
                last = { ...token, span: prop.span };
            }
        }
        if (!closed)
            this.reportUnclosed(kind, `Unclosed ${kind} block: missing END ${kind}`, opener.span);
        this.blockStack.pop();
        return {
            kind: "Bind",
            table,
            ...(tableSpan ? { tableSpan } : {}),
            live,
            props,
            template,
            span: spanBetween(opener.span, last.span),
        };
    }
    /**
     * Parse a CALL (spec 3.7): `CALL "sell-item" "Sell"` with an
     * optional prop block of RPC parameters (QTY 1, ID "..."). The
     * button invokes the ACTION's Postgres RPC at runtime.
     */
    parseCall() {
        const opener = this.advance(); // CALL
        let last = opener;
        let action = "";
        let label = null;
        const actionToken = this.peek();
        if (actionToken.kind === "String") {
            this.advance();
            action = tokenText(actionToken);
            last = actionToken;
            const labelToken = this.peek();
            if (labelToken.kind === "String") {
                this.advance();
                label = tokenText(labelToken);
                last = labelToken;
            }
        }
        else {
            this.report("KL2001", `Expected a quoted action name after CALL, found ${describe(actionToken)}`, actionToken.span);
            this.skipToNextLine();
        }
        if (action !== "")
            last = this.expectEndOfLine("CALL", last);
        let props = [];
        const nextWord = this.peekWordAfterNewlines();
        if (nextWord !== null && nextWord !== "END" && !BODY_COMMANDS.has(nextWord)) {
            this.blockStack.push("END CALL");
            const body = this.parsePropBlockBody("CALL", opener);
            props = body.props;
            last = body.last;
            this.blockStack.pop();
        }
        return { kind: "Call", action, label, props, span: spanBetween(opener.span, last.span) };
    }
    /**
     * Parse a PAYBUTTON (spec 3.7): `PAYBUTTON "Pay now"` with an
     * optional prop block (LINK, AMOUNT, ORDER). Renders a Stripe
     * Payment Link button; card data only ever touches Stripe.
     */
    parsePayButton() {
        const opener = this.advance(); // PAYBUTTON
        let last = opener;
        let label = null;
        const labelToken = this.peek();
        if (labelToken.kind === "String") {
            this.advance();
            label = tokenText(labelToken);
            last = labelToken;
        }
        last = this.expectEndOfLine("PAYBUTTON", last);
        let props = [];
        const nextWord = this.peekWordAfterNewlines();
        if (nextWord !== null && ["LINK", "AMOUNT", "ORDER", "SUCCESS"].includes(nextWord)) {
            this.blockStack.push("END PAYBUTTON");
            const body = this.parsePropBlockBody("PAYBUTTON", opener);
            props = body.props;
            last = body.last;
            this.blockStack.pop();
        }
        return { kind: "PayButton", label, props, span: spanBetween(opener.span, last.span) };
    }
    parseStyle() {
        const opener = this.advance(); // STYLE
        this.blockStack.push("END STYLE");
        let last = this.expectEndOfLine("STYLE", opener);
        const props = [];
        const rules = [];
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
                this.report("KL2001", `Expected a style property or element block, found ${describe(token)}`, token.span);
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
            }
            else {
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
    /**
     * Parse the STYLES class library (spec 3.4): CLASS blocks with
     * style props and HOVER/ACTIVE/FOCUS/MOBILE/TABLET variants.
     */
    parseStyles() {
        const opener = this.advance(); // STYLES
        this.blockStack.push("END STYLES");
        let last = this.expectEndOfLine("STYLES", opener);
        const classes = [];
        for (;;) {
            this.skipNewlines();
            if (this.atEof) {
                this.reportUnclosed("STYLES", "Unclosed STYLES block: missing END STYLES", opener.span);
                break;
            }
            const token = this.peek();
            if (this.isWord(token, "END")) {
                last = this.consumeEnd("STYLES");
                break;
            }
            if (this.isWord(token, "CLASS")) {
                const def = this.parseClass();
                classes.push(def);
                last = { ...token, span: def.span };
                continue;
            }
            this.report("KL2001", `Expected a CLASS block or END STYLES in STYLES, found ${describe(token)}`, token.span);
            this.skipToNextLine();
        }
        this.blockStack.pop();
        return { kind: "Styles", classes, span: spanBetween(opener.span, last.span) };
    }
    /** Parse one CLASS definition inside STYLES (spec 3.4). */
    parseClass() {
        const opener = this.advance(); // CLASS
        const nameTok = this.peek();
        let name = "";
        let nameSpan = opener.span;
        if (nameTok.kind === "String") {
            this.advance();
            name = tokenText(nameTok);
            nameSpan = nameTok.span;
        }
        else {
            this.report("KL2001", `Expected a quoted class name after CLASS, found ${describe(nameTok)}`, nameTok.span);
        }
        let extendsName;
        let last = nameTok.kind === "String" ? nameTok : opener;
        if (this.isWord(this.peek(), "EXTENDS")) {
            this.advance();
            const baseTok = this.peek();
            if (baseTok.kind === "String") {
                this.advance();
                extendsName = tokenText(baseTok);
                last = baseTok;
            }
            else {
                this.report("KL2001", `Expected a quoted base class name after EXTENDS, found ${describe(baseTok)}`, baseTok.span);
            }
        }
        last = this.expectEndOfLine("CLASS", last);
        this.blockStack.push("END CLASS");
        const props = [];
        const variants = {};
        const variantNames = {
            HOVER: "hover",
            ACTIVE: "active",
            FOCUS: "focus",
            MOBILE: "mobile",
            TABLET: "tablet",
        };
        for (;;) {
            this.skipNewlines();
            if (this.atEof) {
                this.reportUnclosed("CLASS", `Unclosed CLASS "${name}" block: missing END CLASS`, opener.span);
                break;
            }
            const token = this.peek();
            if (this.isWord(token, "END")) {
                last = this.consumeEnd("CLASS");
                break;
            }
            const word = this.wordOf(token);
            if (word !== null && variantNames[word] !== undefined && this.peek(1).kind === "Newline") {
                const vOpener = this.advance();
                this.blockStack.push(`END ${word}`);
                this.expectEndOfLine(word, vOpener);
                const vProps = [];
                let vLast = vOpener;
                for (;;) {
                    this.skipNewlines();
                    if (this.atEof) {
                        this.reportUnclosed(word, `Unclosed ${word} variant in CLASS "${name}": missing END`, vOpener.span);
                        break;
                    }
                    const vToken = this.peek();
                    if (this.isWord(vToken, "END")) {
                        vLast = this.consumeEnd(word);
                        break;
                    }
                    const prop = this.parsePropLine();
                    if (prop !== null) {
                        vProps.push(prop);
                        vLast = { ...vToken, span: prop.span };
                    }
                }
                this.blockStack.pop();
                const key = variantNames[word];
                if (variants[key] !== undefined) {
                    this.report("KL3007", `Duplicate ${word} variant in CLASS "${name}": keeping the first`, vOpener.span);
                }
                else {
                    variants[key] = { props: vProps, span: spanBetween(vOpener.span, vLast.span) };
                }
                last = vLast;
                continue;
            }
            const prop = this.parsePropLine();
            if (prop !== null) {
                props.push(prop);
                last = { ...token, span: prop.span };
            }
        }
        this.blockStack.pop();
        return {
            kind: "Class",
            name,
            ...(extendsName !== undefined ? { extends: extendsName } : {}),
            props,
            variants,
            span: spanBetween(opener.span, last.span),
            nameSpan,
        };
    }
    parseStyleRule(selector) {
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
    parseBody() {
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
    parseChildren(endName, opener) {
        const children = [];
        let last = opener;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                return { children, last, closed: false };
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
            }
            else {
                this.report("KL2001", `Expected a body command (H1, H2, H3, P, TEXT, ITEM, CODE, CELL, a container, IMAGE, LINK, BUTTON, INPUT, VIDEO, FORM, SLIDE, a plugin:NAME command or END), found ${describe(token)}`, token.span);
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
    parseBodyChild(word) {
        if (word.includes(":"))
            return this.parsePluginNode(word);
        if (LEAF_TAGS.has(word))
            return this.parseLeaf(word);
        if (CONTAINER_TAGS.has(word))
            return this.parseContainer(word);
        if (word in PROP_BLOCK_KINDS)
            return this.parsePropBlock(word);
        if (word === "FORM")
            return this.parseForm();
        if (word === "DATATABLE" || word === "DATAFORM" || word === "DATASTATS")
            return this.parseDataView(word);
        if (word === "BIND")
            return this.parseBind("BIND");
        if (word === "QUERY")
            return this.parseBind("QUERY");
        if (word === "TEMPLATE") {
            const opener = this.advance();
            this.report("KL3126", 'TEMPLATE blocks belong inside BIND or QUERY — wrap this TEMPLATE in a BIND "table" or QUERY "posts" block', opener.span);
            this.skipToNextLine();
            this.parseChildren("TEMPLATE", opener);
            return null;
        }
        if (word === "USE")
            return this.parseUseAs("USE");
        if (word === "INCLUDE")
            return this.parseInclude();
        if (word === "SLOT")
            return this.parseSlot();
        if (word === "PAGES")
            return this.parsePages();
        if (word === "TABS")
            return this.parseTabs();
        if (word === "PLAYGROUND")
            return this.parsePlayground();
        if (word === "PRESET") {
            const opener = this.advance();
            this.report("KL3076", 'PRESET blocks belong inside PLAYGROUND — wrap this PRESET in a PLAYGROUND block', opener.span);
            this.skipToNextLine();
            this.parseChildren("PRESET", opener);
            return null;
        }
        if (word === "ACCORDION")
            return this.parseAccordion();
        if (word === "MODAL")
            return this.parseModal();
        if (word === "COUNTDOWN")
            return this.parseCountdown();
        if (word === "OPENHOURS")
            return this.parseOpenHours();
        if (word === "LIVECONTENT")
            return this.parseLiveContent();
        if (word === "EFFECT")
            return this.parseEffect();
        if (word === "COUNTER")
            return this.parseCounter();
        if (word === "STEP")
            return this.parseStep();
        if (word === "STEPS")
            return this.parseSteps();
        if (word === "MOSAIC")
            return this.parseMosaic();
        if (word === "SHOP")
            return this.parseShop();
        if (word === "CUSTOM")
            return this.parseCustom();
        if (word === "AGENT")
            return this.parseAgent();
        if (BLOCK_CONSTRUCTS.has(word))
            return this.parseBlockConstruct(word);
        if (word === "CONSENT")
            return this.parseConsent();
        if (word === "BACKTOTOP")
            return this.parseBackToTop();
        if (word === "CALL")
            return this.parseCall();
        if (word === "PAYBUTTON")
            return this.parsePayButton();
        if (word === "TAB") {
            const opener = this.advance();
            this.report("KL3048", 'TAB blocks belong inside TABS — wrap this TAB in a TABS block', opener.span);
            this.skipToNextLine();
            this.parseChildren("TAB", opener);
            return null;
        }
        if (word === "FIELD") {
            // FIELD lines belong to DATA blocks only (spec 3.3).
            const opener = this.advance();
            this.report("KL3031", 'FIELD lines belong inside a DATA block — move this FIELD line into the DATA "table" block it describes', opener.span);
            this.skipToNextLine();
            return null;
        }
        if (word === "RECORD") {
            // RECORD blocks belong to DATA blocks only (spec 3.10).
            const opener = this.advance();
            this.report("KL3031", 'RECORD blocks belong inside a DATA block — move this RECORD into the DATA "table" block it seeds', opener.span);
            this.skipToNextLine();
            this.parseChildren("RECORD", opener);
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
    parsePluginNode(word) {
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
        this.report("KL2001", `Expected a string or end of line after ${name}, found ${describe(next)}`, next.span);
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
    parsePluginBlockBody(bareName, opener) {
        const props = [];
        const children = [];
        let last = opener;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                return { props, children, last, closed: false };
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
    parseLeaf(tag) {
        const opener = this.advance();
        const next = this.peek();
        // Spec 3.1: headings (H1/H2/H3) may use block form —
        //   H1
        //       TEXT "LEARN. DRIVE. SUCCEED."
        //       ACCENT "DRIVE." "#1B5FD9"
        //   END
        // ACCENT names an exact substring of TEXT and its colour.
        // Spec 3.4 extends the same block form to P, TEXT and ITEM, and
        // ACCENT lines may add WEIGHT "700" and/or LINK "url" pairs.
        if ((tag === "H1" || tag === "H2" || tag === "H3" || tag === "P" || tag === "TEXT" || tag === "ITEM") &&
            next.kind === "Newline") {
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
    parseHeadingBlock(tag, opener) {
        this.blockStack.push(`END ${tag}`);
        this.expectEndOfLine(tag, opener);
        let text = "";
        let textSpan;
        let seenText = false;
        const accents = [];
        const props = [];
        let last = opener;
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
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
                }
                else {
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
                // Spec 3.4: optional WEIGHT "700" / LINK "url" pairs.
                let weight;
                let link;
                let lastTok = colTok;
                for (;;) {
                    const optTok = this.peek();
                    const optWord = this.wordOf(optTok);
                    if (optWord !== "WEIGHT" && optWord !== "LINK")
                        break;
                    this.advance();
                    const valTok = this.peek();
                    if (valTok.kind !== "String") {
                        this.report("KL2001", `Expected a quoted value after ${optWord} in ${tag} ACCENT`, valTok.span);
                        break;
                    }
                    this.advance();
                    if (optWord === "WEIGHT")
                        weight = tokenText(valTok);
                    else
                        link = tokenText(valTok);
                    lastTok = valTok;
                }
                accents.push({
                    text: tokenText(segTok),
                    color: tokenText(colTok),
                    ...(weight !== undefined ? { weight } : {}),
                    ...(link !== undefined ? { link } : {}),
                    span: spanBetween(keyTok.span, lastTok.span),
                });
                last = this.expectEndOfLine(tag, lastTok);
                continue;
            }
            // Spec 3.7: heading style overrides (SIZE / WEIGHT / COLOR /
            // ALIGN / MARGINTOP / MARGINBOTTOM / CLASS) so an accessible
            // heading level can keep its visual size.
            if (word !== null && CONTAINER_PROP_NAMES.has(word)) {
                const keyTok = this.advance();
                const valTok = this.peek();
                if (valTok.kind !== "String") {
                    this.report("KL2001", `Expected a quoted value after ${word} in ${tag} block`, valTok.span);
                    this.skipToNextLine();
                    continue;
                }
                this.advance();
                if (word === "ATTR") {
                    // ATTR "data-track" "hero": name in arg, value in value.
                    const attrValTok = this.peek();
                    if (attrValTok.kind !== "String") {
                        this.report("KL2001", `Expected a quoted attribute value after ATTR "${tokenText(valTok)}" in ${tag} block`, attrValTok.span);
                        this.skipToNextLine();
                        continue;
                    }
                    this.advance();
                    props.push({
                        name: word,
                        arg: tokenText(valTok),
                        value: tokenText(attrValTok),
                        span: spanBetween(keyTok.span, attrValTok.span),
                        valueSpan: attrValTok.span,
                    });
                    last = this.expectEndOfLine(tag, attrValTok);
                    continue;
                }
                props.push({
                    name: word,
                    value: tokenText(valTok),
                    span: spanBetween(keyTok.span, valTok.span),
                    valueSpan: valTok.span,
                });
                last = this.expectEndOfLine(tag, valTok);
                continue;
            }
            this.report("KL2001", `Expected TEXT, ACCENT, a style prop (SIZE/COLOR/PADDING/CLASS/…) or END in ${tag} block, found ${describe(token)}`, token.span);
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
            ...(props.length > 0 ? { props } : {}),
            span: spanBetween(opener.span, last.span),
            ...(textSpan ? { textSpan } : {}),
        };
    }
    /** Parse a block-form CODE (spec 3.1): TEXT + optional TITLE / HIGHLIGHT, closed by END. */
    parseCodeBlock(opener) {
        this.blockStack.push("END CODE");
        this.expectEndOfLine("CODE", opener);
        let text = "";
        let textSpan;
        let seenText = false;
        let codeTitle;
        let highlight = false;
        const codeProps = [];
        let last = opener;
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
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
                    }
                    else {
                        seenText = true;
                        text = tokenText(valTok);
                        textSpan = valTok.span;
                    }
                }
                else {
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
                }
                else {
                    this.report("KL2001", "Expected TRUE or FALSE after HIGHLIGHT in CODE block", valTok.span);
                    this.skipToNextLine();
                }
                continue;
            }
            // Style overrides on CODE (CLASS / SIZE / PADDING / …) so a
            // code window can shrink on small screens, like headings.
            if (word !== null && CONTAINER_PROP_NAMES.has(word)) {
                const keyTok = this.advance();
                const valTok = this.peek();
                if (valTok.kind !== "String") {
                    this.report("KL2001", `Expected a quoted value after ${word} in CODE block`, valTok.span);
                    this.skipToNextLine();
                    continue;
                }
                this.advance();
                codeProps.push({
                    name: word,
                    value: tokenText(valTok),
                    span: spanBetween(keyTok.span, valTok.span),
                    valueSpan: valTok.span,
                });
                last = this.expectEndOfLine("CODE", valTok);
                continue;
            }
            this.report("KL2001", `Expected TEXT, TITLE, HIGHLIGHT, a style prop (CLASS/SIZE/PADDING/COLOR/…) or END in CODE block, found ${describe(token)}`, token.span);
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
            ...(codeProps.length > 0 ? { props: codeProps } : {}),
            ...(codeTitle !== undefined ? { codeTitle } : {}),
            ...(highlight ? { highlight: true } : {}),
            span: spanBetween(opener.span, last.span),
            ...(textSpan ? { textSpan } : {}),
        };
    }
    parseContainer(tag) {
        const opener = this.advance();
        this.blockStack.push(`END ${tag}`);
        // Spec 3.11 inline modifiers: CAROUSEL PEEK, SECTION STICKY
        // (sticky-split), NAV MEGA, DIV HOVERREVEAL — bare words on
        // the opener line that become props.
        const props = [];
        const inlineModifiers = {
            PEEK: ["PEEK", true],
            MEGA: ["MEGA", true],
            HOVERREVEAL: ["HOVERREVEAL", true],
            CARDOVERLAY: ["CARDOVERLAY", true],
            FEATURED: ["FEATURED", true],
            SPLIT: ["SPLIT", true],
            FULLBLEED: ["FULLBLEED", true],
            STICKY: ["STICKY", "split"],
        };
        for (;;) {
            const word = this.wordOf(this.peek());
            if (word === null || !(word in inlineModifiers))
                break;
            // Placement is a semantic rule (KL3114/KL3115/KL3118/KL3119),
            // so the parser accepts the modifier on any container and
            // lets semantic analysis report a misplaced one with a fix.
            const tok = this.advance();
            const [name, value] = inlineModifiers[word];
            props.push({ name, value, span: tok.span, valueSpan: tok.span });
        }
        this.expectEndOfLine(tag, opener);
        // Spec 3.0: a container may open with instance style prop lines
        // (`BACKGROUND "#fff"`) before its first child. They style this
        // one instance and are stored on the node's `props`.
        for (;;) {
            this.skipNewlines();
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === null || !CONTAINER_PROP_NAMES.has(word))
                break;
            const after = this.tokens[this.pos + 1];
            if (after === undefined || (after.kind !== "String" && after.kind !== "Boolean"))
                break;
            const prop = this.parsePropLine();
            if (prop === null)
                break;
            props.push(prop);
        }
        const { children, last, closed } = this.parseChildren(tag, opener);
        if (!closed) {
            this.reportUnclosed(tag, `Unclosed ${tag} block: missing END`, opener.span);
        }
        this.blockStack.pop();
        return { kind: "Container", tag, props, children, span: spanBetween(opener.span, last.span) };
    }
    /** Parse an INCLUDE line (spec 3.5): `INCLUDE "partials/header.kelik"`. */
    parseInclude() {
        const opener = this.advance(); // INCLUDE
        let path = "";
        let pathSpan;
        let last = opener;
        const pathToken = this.peek();
        if (pathToken.kind === "String") {
            this.advance();
            path = tokenText(pathToken);
            pathSpan = pathToken.span;
            last = pathToken;
        }
        else {
            this.report("KL2001", `Expected a quoted partial path after INCLUDE, found ${describe(pathToken)}`, pathToken.span);
            this.skipToNextLine();
        }
        if (path !== "")
            last = this.expectEndOfLine("INCLUDE", last);
        return {
            kind: "Include",
            path,
            span: spanBetween(opener.span, last.span),
            ...(pathSpan ? { pathSpan } : {}),
        };
    }
    /** Parse a SLOT line (spec 3.5): `SLOT "content"`. */
    parseSlot() {
        const opener = this.advance(); // SLOT
        let name = "content";
        let last = opener;
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            name = tokenText(nameToken);
            last = nameToken;
        }
        last = this.expectEndOfLine("SLOT", last);
        return { kind: "Slot", name, span: spanBetween(opener.span, last.span) };
    }
    /** Parse a PAGES line (spec 3.5): generated navigation. */
    parsePages() {
        const opener = this.advance(); // PAGES
        const last = this.expectEndOfLine("PAGES", opener);
        return { kind: "Pages", span: spanBetween(opener.span, last.span) };
    }
    /** Leading prop lines for spec 3.6 widgets (like container instance props). */
    parsePreludeProps(names) {
        const props = [];
        for (;;) {
            this.skipNewlines();
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === null || !names.has(word))
                break;
            const after = this.tokens[this.pos + 1];
            if (after === undefined || (after.kind !== "String" && after.kind !== "Boolean"))
                break;
            const prop = this.parsePropLine();
            if (prop === null)
                break;
            props.push(prop);
        }
        return props;
    }
    /** Parse a TABS widget (spec 3.6): TAB "Label" panels until END. */
    parseTabs() {
        const opener = this.advance(); // TABS
        this.blockStack.push("END TABS");
        // Spec 3.11: TABS AUTO "5000" may ride the opener line.
        const inlineProps = [];
        if (this.isWord(this.peek(), "AUTO")) {
            const autoTok = this.advance();
            const valueTok = this.peek();
            if (valueTok.kind === "String") {
                this.advance();
                inlineProps.push({
                    name: "AUTO",
                    value: tokenText(valueTok),
                    span: spanBetween(autoTok.span, valueTok.span),
                    valueSpan: valueTok.span,
                });
            }
            else {
                this.report("KL2001", `Expected a quoted interval after AUTO, e.g. AUTO "5000"`, valueTok.span);
            }
        }
        this.expectEndOfLine("TABS", opener);
        const props = [...inlineProps, ...this.parsePreludeProps(new Set(["ID", "ACTIVE", "CLASS", "AUTO", "SHOWWHEN", "HIDEWHEN"]))];
        const tabs = [];
        let last = opener;
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === "END") {
                last = this.consumeEnd("TABS");
                closed = true;
                break;
            }
            if (word === "TAB") {
                const tab = this.parseTab();
                tabs.push(tab);
                last = { ...token, span: tab.span };
                continue;
            }
            this.report("KL3048", `TABS holds TAB blocks only — wrap this content in a TAB "Label" block`, token.span);
            this.skipToNextLine();
        }
        if (!closed)
            this.reportUnclosed("TABS", "Unclosed TABS block: missing END", opener.span);
        this.blockStack.pop();
        return { kind: "Tabs", props, tabs, span: spanBetween(opener.span, last.span) };
    }
    /** Parse a PLAYGROUND widget (spec 3.9): PRESET blocks until END. */
    parsePlayground() {
        const opener = this.advance(); // PLAYGROUND
        this.blockStack.push("END PLAYGROUND");
        this.expectEndOfLine("PLAYGROUND", opener);
        const props = this.parsePreludeProps(new Set(["COMPILER", "HEIGHT", "CLASS", "ID"]));
        const presets = [];
        let last = opener;
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === "END") {
                last = this.consumeEnd("PLAYGROUND");
                closed = true;
                break;
            }
            if (word === "PRESET") {
                const preset = this.parsePreset();
                presets.push(preset);
                last = { ...token, span: preset.span };
                continue;
            }
            this.report("KL3076", `PLAYGROUND holds PRESET blocks only — wrap this content in a PRESET "Label" block`, token.span);
            this.skipToNextLine();
        }
        if (!closed)
            this.reportUnclosed("PLAYGROUND", "Unclosed PLAYGROUND block: missing END", opener.span);
        this.blockStack.pop();
        return { kind: "Playground", props, presets, span: spanBetween(opener.span, last.span) };
    }
    /** Parse one PRESET "Label" block (spec 3.9): a CODE leaf with Kelik source. */
    parsePreset() {
        const opener = this.advance(); // PRESET
        let label = "";
        let labelSpan;
        let last = opener;
        const labelToken = this.peek();
        if (labelToken.kind === "String") {
            this.advance();
            label = tokenText(labelToken);
            labelSpan = labelToken.span;
            last = labelToken;
        }
        else {
            this.report("KL3076", `Expected a quoted preset label after PRESET, found ${describe(labelToken)}`, labelToken.span, {
                description: 'Add a label: PRESET "Hello page"',
                edits: [{ line: labelToken.span.line, column: labelToken.span.column, endLine: labelToken.span.line, endColumn: labelToken.span.column, newText: '"Hello page" ' }],
            });
        }
        this.expectEndOfLine("PRESET", opener);
        const { children, last: endToken, closed } = this.parseChildren("PRESET", opener);
        if (!closed)
            this.reportUnclosed("PRESET", "Unclosed PRESET block: missing END", opener.span);
        let code = "";
        for (const child of children) {
            if (child.kind === "Leaf" && child.tag === "CODE") {
                const textProp = child.props?.find((p) => p.name.toUpperCase() === "TEXT");
                const text = textProp && typeof textProp.value === "string" ? textProp.value : child.text;
                code = code === "" ? text : `${code}\n${text}`;
            }
            else {
                this.report("KL3076", `PRESET holds one CODE block with Kelik source — move this content outside the PRESET`, child.span);
            }
        }
        return { kind: "Preset", label, code, span: spanBetween(opener.span, endToken.span), labelSpan };
    }
    /** Parse one TAB "Label" panel (spec 3.6). */
    parseTab() {
        const opener = this.advance(); // TAB
        let label = "";
        let labelSpan;
        let last = opener;
        const labelToken = this.peek();
        if (labelToken.kind === "String") {
            this.advance();
            label = tokenText(labelToken);
            labelSpan = labelToken.span;
            last = labelToken;
        }
        else {
            this.report("KL3048", `Expected a quoted tab label after TAB, found ${describe(labelToken)}`, labelToken.span, {
                description: 'Add a label: TAB "Overview"',
                edits: [
                    {
                        line: opener.span.endLine,
                        column: opener.span.endColumn,
                        endLine: opener.span.endLine,
                        endColumn: opener.span.endColumn,
                        newText: ' "Tab"',
                    },
                ],
            });
        }
        if (label !== "")
            last = this.expectEndOfLine("TAB", last);
        this.blockStack.push("END TAB");
        const { children, last: endLast, closed } = this.parseChildren("TAB", opener);
        if (!closed)
            this.reportUnclosed("TAB", "Unclosed TAB block: missing END", opener.span);
        this.blockStack.pop();
        return {
            kind: "Tab",
            label,
            children,
            span: spanBetween(opener.span, (closed ? endLast : last).span),
            ...(labelSpan ? { labelSpan } : {}),
        };
    }
    /** Parse an ACCORDION widget (spec 3.6): ITEM "Title" panels until END. */
    parseAccordion() {
        const opener = this.advance(); // ACCORDION
        this.blockStack.push("END ACCORDION");
        this.expectEndOfLine("ACCORDION", opener);
        const props = this.parsePreludeProps(new Set(["ID", "MULTI", "OPEN", "CLASS", "SHOWWHEN", "HIDEWHEN"]));
        const items = [];
        let last = opener;
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === "END") {
                last = this.consumeEnd("ACCORDION");
                closed = true;
                break;
            }
            if (word === "ITEM") {
                const item = this.parseAccordionItem();
                items.push(item);
                last = { ...token, span: item.span };
                continue;
            }
            this.report("KL3048", `ACCORDION holds ITEM blocks only — wrap this content in an ITEM "Title" block`, token.span);
            this.skipToNextLine();
        }
        if (!closed)
            this.reportUnclosed("ACCORDION", "Unclosed ACCORDION block: missing END", opener.span);
        this.blockStack.pop();
        return { kind: "Accordion", props, items, span: spanBetween(opener.span, last.span) };
    }
    /** Parse one ITEM "Title" panel inside ACCORDION (spec 3.6). */
    parseAccordionItem() {
        const opener = this.advance(); // ITEM
        let title = "";
        let titleSpan;
        let last = opener;
        const titleToken = this.peek();
        if (titleToken.kind === "String") {
            this.advance();
            title = tokenText(titleToken);
            titleSpan = titleToken.span;
            last = titleToken;
        }
        else {
            this.report("KL3048", `Expected a quoted item title after ITEM, found ${describe(titleToken)}`, titleToken.span, {
                description: 'Add a title: ITEM "Question"',
                edits: [
                    {
                        line: opener.span.endLine,
                        column: opener.span.endColumn,
                        endLine: opener.span.endLine,
                        endColumn: opener.span.endColumn,
                        newText: ' "Item"',
                    },
                ],
            });
        }
        if (title !== "")
            last = this.expectEndOfLine("ITEM", last);
        this.blockStack.push("END ITEM");
        const { children, last: endLast, closed } = this.parseChildren("ITEM", opener);
        if (!closed)
            this.reportUnclosed("ITEM", "Unclosed ITEM block: missing END", opener.span);
        this.blockStack.pop();
        return {
            kind: "AccordionItem",
            title,
            children,
            span: spanBetween(opener.span, (closed ? endLast : last).span),
            ...(titleSpan ? { titleSpan } : {}),
        };
    }
    /** Parse a MODAL dialog (spec 3.6): MODAL "id" with TITLE/CLOSE props and content. */
    parseModal() {
        const opener = this.advance(); // MODAL
        let id = "";
        let idSpan;
        let last = opener;
        const idToken = this.peek();
        if (idToken.kind === "String") {
            this.advance();
            id = tokenText(idToken);
            idSpan = idToken.span;
            last = idToken;
        }
        else {
            this.report("KL3048", `Expected a quoted modal id after MODAL, found ${describe(idToken)}`, idToken.span, {
                description: 'Name the modal: MODAL "book" — buttons open it with ONCLICK "OPEN book"',
                edits: [
                    {
                        line: opener.span.endLine,
                        column: opener.span.endColumn,
                        endLine: opener.span.endLine,
                        endColumn: opener.span.endColumn,
                        newText: ' "dialog"',
                    },
                ],
            });
        }
        if (id !== "")
            last = this.expectEndOfLine("MODAL", last);
        this.blockStack.push("END MODAL");
        const props = this.parsePreludeProps(new Set([
            ...CONTAINER_PROP_NAMES, "TITLE", "CLOSE",
            // Popup triggers/rules (automatic open, frequency, targeting).
            "TRIGGER", "FREQUENCY", "DEVICE", "REFERRER", "SCHEDULE", "CLOSEAFTERSUBMIT",
        ]));
        const { children, last: endLast, closed } = this.parseChildren("MODAL", opener);
        if (!closed)
            this.reportUnclosed("MODAL", "Unclosed MODAL block: missing END", opener.span);
        this.blockStack.pop();
        return {
            kind: "Modal",
            id,
            props,
            children,
            span: spanBetween(opener.span, (closed ? endLast : last).span),
            ...(idSpan ? { idSpan } : {}),
        };
    }
    /** Parse a COUNTDOWN (spec 3.6): COUNTDOWN "2027-01-01T09:00", optional LABEL/DONE block. */
    parseCountdown() {
        const opener = this.advance(); // COUNTDOWN
        let target = "";
        let targetSpan;
        let last = opener;
        const targetToken = this.peek();
        if (targetToken.kind === "String") {
            this.advance();
            target = tokenText(targetToken);
            targetSpan = targetToken.span;
            last = targetToken;
        }
        else {
            this.report("KL3048", `Expected a quoted ISO date after COUNTDOWN, found ${describe(targetToken)}`, targetToken.span, {
                description: 'Add a target: COUNTDOWN "2027-01-01T09:00"',
                edits: [
                    {
                        line: opener.span.endLine,
                        column: opener.span.endColumn,
                        endLine: opener.span.endLine,
                        endColumn: opener.span.endColumn,
                        newText: ' "2027-01-01"',
                    },
                ],
            });
        }
        if (target !== "")
            last = this.expectEndOfLine("COUNTDOWN", last);
        // Optional block form: LABEL/DONE prop lines closed by END.
        let props = [];
        const save = this.pos;
        this.skipNewlines();
        const nextWord = this.wordOf(this.peek());
        if (nextWord === "LABEL" || nextWord === "DONE") {
            this.blockStack.push("END COUNTDOWN");
            const body = this.parsePropBlockBody("COUNTDOWN", opener);
            this.blockStack.pop();
            props = body.props;
            last = { ...opener, span: body.last.span };
        }
        else {
            this.pos = save;
        }
        return {
            kind: "Countdown",
            target,
            props,
            span: spanBetween(opener.span, last.span),
            ...(targetSpan ? { targetSpan } : {}),
        };
    }
    /**
       * Parse a CUSTOM custom-code block: CUSTOM "name" with HEIGHT /
       * TITLE props, INPUT "name" declarations and one CODE "..."
       * line holding the verbatim (unverified) code. All four line
       * kinds arrive as prop lines; INPUT/CODE are lifted into their
       * AST fields here so props carries HEIGHT/TITLE only. Unknown,
       * duplicate or malformed lines are semantic KL3175 (the parser
       * keeps every prop it cannot lift so the analyzer can name it).
       */
    parseCustom() {
        const opener = this.advance(); // CUSTOM
        this.blockStack.push("END CUSTOM");
        let name = "";
        let last = opener;
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            name = tokenText(nameToken);
            last = nameToken;
        }
        else {
            this.report("KL3175", `Expected a quoted name after CUSTOM, found ${describe(nameToken)}`, nameToken.span, {
                description: 'Name the block: CUSTOM "my-widget"',
                edits: [
                    {
                        line: opener.span.endLine,
                        column: opener.span.endColumn,
                        endLine: opener.span.endLine,
                        endColumn: opener.span.endColumn,
                        newText: ' "my-widget"',
                    },
                ],
            });
        }
        if (name !== "")
            last = this.expectEndOfLine("CUSTOM", last);
        const { props: lines, last: endLast } = this.parsePropBlockBody("CUSTOM", opener);
        this.blockStack.pop();
        const props = [];
        const inputs = [];
        let code = "";
        let codeSeen = false;
        for (const line of lines) {
            if (line.name === "INPUT" && typeof line.value === "string") {
                inputs.push(line.value);
            }
            else if (line.name === "CODE" && typeof line.value === "string" && !codeSeen) {
                code = line.value;
                codeSeen = true;
            }
            else {
                // HEIGHT/TITLE props, plus anything else (unknown lines,
                // a second CODE, non-string INPUT/CODE) for KL3175.
                props.push(line);
            }
        }
        return {
            kind: "Custom",
            name,
            props,
            inputs,
            code,
            span: spanBetween(opener.span, (endLast ?? last).span),
        };
    }
    /**
     * Parse an AGENT task block (3.20.41): AGENT "name" with GOAL /
     * ALLOW / MAXSTEPS / CONFIRM / LABEL prop lines. Validation is
     * semantic KL3185; the parser keeps every prop line.
     */
    parseAgent() {
        const opener = this.advance(); // AGENT
        this.blockStack.push("END AGENT");
        let name = "";
        let last = opener;
        const nameToken = this.peek();
        if (nameToken.kind === "String") {
            this.advance();
            name = tokenText(nameToken);
            last = nameToken;
        }
        else {
            this.report("KL3185", `Expected a quoted name after AGENT, found ${describe(nameToken)}`, nameToken.span, {
                description: 'Name the task: AGENT "book-table"',
                edits: [{
                        line: opener.span.endLine, column: opener.span.endColumn,
                        endLine: opener.span.endLine, endColumn: opener.span.endColumn,
                        newText: ' "book-table"',
                    }],
            });
        }
        if (name !== "")
            last = this.expectEndOfLine("AGENT", last);
        const { props, last: endLast } = this.parsePropBlockBody("AGENT", opener);
        this.blockStack.pop();
        return { kind: "Agent", name, props, span: spanBetween(opener.span, (endLast ?? last).span) };
    }
    /** Parse an OPENHOURS badge (spec 3.6): HOURS/OPEN/CLOSED prop block. */
    parseOpenHours() {
        const opener = this.advance(); // OPENHOURS
        this.blockStack.push("END OPENHOURS");
        this.expectEndOfLine("OPENHOURS", opener);
        const { props, last } = this.parsePropBlockBody("OPENHOURS", opener);
        this.blockStack.pop();
        return { kind: "OpenHours", props, span: spanBetween(opener.span, last.span) };
    }
    /** Parse LIVECONTENT (3.20.24): LIVECONTENT "slug" + snapshot prop block. */
    parseLiveContent() {
        const opener = this.advance(); // LIVECONTENT
        let slug = "";
        let slugSpan;
        let last = opener;
        const slugToken = this.peek();
        if (slugToken.kind === "String") {
            this.advance();
            slug = tokenText(slugToken);
            slugSpan = slugToken.span;
            last = slugToken;
        }
        else {
            this.report("KL3184", `Expected a quoted content slug after LIVECONTENT, found ${describe(slugToken)}`, slugToken.span, {
                description: 'Add the slug from Studio → Live API → Content: LIVECONTENT "welcome"',
                edits: [{
                        line: opener.span.endLine, column: opener.span.endColumn,
                        endLine: opener.span.endLine, endColumn: opener.span.endColumn,
                        newText: ' "welcome"',
                    }],
            });
        }
        if (slug !== "")
            last = this.expectEndOfLine("LIVECONTENT", last);
        this.blockStack.push("END LIVECONTENT");
        const body = this.parsePropBlockBody("LIVECONTENT", opener);
        this.blockStack.pop();
        return {
            kind: "LiveContent", slug, props: body.props,
            span: spanBetween(opener.span, body.last.span),
            ...(slugSpan ? { slugSpan } : {}),
        };
    }
    /** Parse a COUNTER (spec 3.11): COUNTER "9.7" with optional prop block. */
    parseCounter() {
        const opener = this.advance(); // COUNTER
        let value = "";
        let valueSpan;
        let last = opener;
        const valueToken = this.peek();
        if (valueToken.kind === "String") {
            this.advance();
            value = tokenText(valueToken);
            valueSpan = valueToken.span;
            last = valueToken;
        }
        else {
            this.report("KL3109", `Expected a quoted number after COUNTER, found ${describe(valueToken)}`, valueToken.span, {
                description: 'Add the final value: COUNTER "9.7"',
                edits: [
                    {
                        line: opener.span.endLine,
                        column: opener.span.endColumn,
                        endLine: opener.span.endLine,
                        endColumn: opener.span.endColumn,
                        newText: ' "100"',
                    },
                ],
            });
        }
        if (value !== "")
            last = this.expectEndOfLine("COUNTER", last);
        let props = [];
        const save = this.pos;
        this.skipNewlines();
        const nextWord = this.wordOf(this.peek());
        if (nextWord === "PREFIX" || nextWord === "SUFFIX" || nextWord === "LABEL" ||
            nextWord === "DURATION" || nextWord === "DECIMALS" || nextWord === "CLASS" ||
            nextWord === "ID" || nextWord === "REVEAL") {
            this.blockStack.push("END COUNTER");
            const body = this.parsePropBlockBody("COUNTER", opener);
            this.blockStack.pop();
            props = body.props;
            last = { ...opener, span: body.last.span };
        }
        else {
            this.pos = save;
        }
        return {
            kind: "Counter",
            value,
            props,
            span: spanBetween(opener.span, last.span),
            ...(valueSpan ? { valueSpan } : {}),
        };
    }
    /** Parse a STEP block (spec 3.11): STEP "Label" … END. */
    parseStep() {
        const opener = this.advance(); // STEP
        let label = "";
        let labelSpan;
        let last = opener;
        const labelToken = this.peek();
        if (labelToken.kind === "String") {
            this.advance();
            label = tokenText(labelToken);
            labelSpan = labelToken.span;
            last = labelToken;
        }
        else {
            this.report("KL3113", `Expected a quoted label after STEP, found ${describe(labelToken)}`, labelToken.span, {
                description: 'Name the step: STEP "Your goals"',
                edits: [],
            });
        }
        if (label !== "")
            last = this.expectEndOfLine("STEP", last);
        this.blockStack.push("END STEP");
        const { children, last: endLast, closed } = this.parseChildren("STEP", opener);
        if (!closed)
            this.reportUnclosed("STEP", "Unclosed STEP block: missing END", opener.span);
        this.blockStack.pop();
        return {
            kind: "FormStep",
            label,
            children,
            span: spanBetween(opener.span, (closed ? endLast : last).span),
            ...(labelSpan ? { labelSpan } : {}),
        };
    }
    /** Parse STEPS (spec 3.11): numbered process steps of STEP items. */
    parseSteps() {
        const opener = this.advance(); // STEPS
        this.blockStack.push("END STEPS");
        this.expectEndOfLine("STEPS", opener);
        const props = this.parsePreludeProps(new Set(["ID", "CLASS"]));
        const items = [];
        let last = opener;
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "END")) {
                last = this.consumeEnd("STEPS");
                closed = true;
                break;
            }
            if (this.isWord(token, "STEP")) {
                const step = this.parseStep();
                items.push({
                    title: step.label,
                    children: step.children,
                    span: step.span,
                    ...(step.labelSpan ? { titleSpan: step.labelSpan } : {}),
                });
                last = { ...token, span: step.span };
                continue;
            }
            this.report("KL3117", "STEPS holds STEP blocks only — wrap this content in a STEP \"Title\" block", token.span);
            const child = this.parseBodyChild(this.wordOf(token) ?? "");
            if (child === null)
                this.skipToNextLine();
            else
                last = { ...token, span: child.span };
        }
        if (!closed)
            this.reportUnclosed("STEPS", "Unclosed STEPS block: missing END", opener.span);
        this.blockStack.pop();
        return { kind: "Steps", props, items, span: spanBetween(opener.span, last.span) };
    }
    /** Parse MOSAIC (spec 3.11): IMAGE tiles in an asymmetric grid. */
    parseMosaic() {
        const opener = this.advance(); // MOSAIC
        this.blockStack.push("END MOSAIC");
        this.expectEndOfLine("MOSAIC", opener);
        const props = this.parsePreludeProps(new Set(["ID", "CLASS"]));
        const tiles = [];
        let last = opener;
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "END")) {
                last = this.consumeEnd("MOSAIC");
                closed = true;
                break;
            }
            if (this.isWord(token, "IMAGE")) {
                const tile = this.parsePropBlock("IMAGE");
                tiles.push(tile);
                last = { ...token, span: tile.span };
                continue;
            }
            this.report("KL3117", "MOSAIC holds IMAGE tiles only — remove this content or use an IMAGE block", token.span);
            const child = this.parseBodyChild(this.wordOf(token) ?? "");
            if (child === null)
                this.skipToNextLine();
            else
                last = { ...token, span: child.span };
        }
        if (!closed)
            this.reportUnclosed("MOSAIC", "Unclosed MOSAIC block: missing END", opener.span);
        this.blockStack.pop();
        return { kind: "Mosaic", props, tiles, span: spanBetween(opener.span, last.span) };
    }
    /**
     * Parse SHOP (spec 3.17, extended 3.19): shop props, then
     * PRODUCT / DISCOUNT / SHIPPING / TAX / CHECKOUTFIELD / FXRATE
     * blocks. PRODUCT itself holds prop lines plus ATTRIBUTE and
     * VARIATION blocks. Shop constructs belong to the Kelik
     * language; managing them visually is the CMS/Studio layer.
     */
    parseShop() {
        const opener = this.advance(); // SHOP
        this.blockStack.push("END SHOP");
        let id = "shop";
        let idSpan;
        const idToken = this.peek();
        if (idToken.kind === "String") {
            this.advance();
            id = tokenText(idToken);
            idSpan = idToken.span;
        }
        this.expectEndOfLine("SHOP", opener);
        const props = this.parsePreludeProps(new Set([
            "CURRENCY", "CURRENCYCODE", "WHATSAPP", "STRIPE", "PAYPAL", "COD", "ORDERS",
            "ACCOUNTS", "AUTH", "CLASS", "TAXINCLUDED", "TAXDISPLAY", "REVIEWS",
            "DOWNLOADS", "REFUNDS", "MAIL", "ABANDONED", "ABANDONEDDELAY",
            "STORENAME", "COUNTRY",
        ]));
        const products = [];
        const discounts = [];
        const shipping = [];
        const taxes = [];
        const checkoutFields = [];
        const fxRates = [];
        const childKinds = new Set(["PRODUCT", "DISCOUNT", "SHIPPING", "TAX", "CHECKOUTFIELD", "FXRATE"]);
        let last = opener;
        let closed = false;
        for (;;) {
            this.skipNewlines();
            if (this.atEof)
                break;
            const token = this.peek();
            if (this.isWord(token, "END")) {
                last = this.consumeEnd("SHOP");
                closed = true;
                break;
            }
            const word = this.wordOf(token);
            if (word !== null && childKinds.has(word)) {
                const subOpener = this.advance();
                this.blockStack.push(`END ${word}`);
                let name = "";
                let nameSpan;
                const nameToken = this.peek();
                if (nameToken.kind === "String") {
                    this.advance();
                    name = tokenText(nameToken);
                    nameSpan = nameToken.span;
                }
                else {
                    const what = word === "PRODUCT" || word === "SHIPPING" ? "SKU/id"
                        : word === "DISCOUNT" ? "code" : "id";
                    this.report("KL3160", `Expected a quoted ${what} after ${word}`, nameToken.span);
                }
                this.expectEndOfLine(word, subOpener);
                if (word === "PRODUCT") {
                    const body = this.parseShopProductBody(subOpener);
                    this.blockStack.pop();
                    const span = spanBetween(subOpener.span, body.last.span);
                    products.push({
                        sku: name, props: body.props, attributes: body.attributes,
                        variations: body.variations, span,
                        ...(nameSpan ? { skuSpan: nameSpan } : {}),
                    });
                    last = { ...token, span };
                }
                else {
                    const body = this.parsePropBlockBody(word, subOpener);
                    this.blockStack.pop();
                    const span = spanBetween(subOpener.span, body.last.span);
                    if (word === "DISCOUNT") {
                        discounts.push({ code: name, props: body.props, span, ...(nameSpan ? { codeSpan: nameSpan } : {}) });
                    }
                    else {
                        const block = { id: name, props: body.props, span, ...(nameSpan ? { idSpan: nameSpan } : {}) };
                        if (word === "SHIPPING")
                            shipping.push(block);
                        else if (word === "TAX")
                            taxes.push(block);
                        else if (word === "CHECKOUTFIELD")
                            checkoutFields.push(block);
                        else
                            fxRates.push(block);
                    }
                    last = { ...token, span };
                }
                continue;
            }
            this.report("KL3160", "SHOP holds PRODUCT, DISCOUNT, SHIPPING, TAX, CHECKOUTFIELD and FXRATE blocks only", token.span);
            const child = this.parseBodyChild(this.wordOf(token) ?? "");
            if (child === null)
                this.skipToNextLine();
            else
                last = { ...token, span: child.span };
        }
        if (!closed)
            this.reportUnclosed("SHOP", "Unclosed SHOP block: missing END", opener.span);
        this.blockStack.pop();
        return {
            kind: "Shop", id, props, products, discounts, shipping, taxes,
            checkoutFields, fxRates,
            span: spanBetween(opener.span, last.span), ...(idSpan ? { idSpan } : {}),
        };
    }
    /** PRODUCT body: prop lines plus ATTRIBUTE / VARIATION blocks (3.19). */
    parseShopProductBody(opener) {
        const props = [];
        const attributes = [];
        const variations = [];
        let last = opener;
        for (;;) {
            this.skipNewlines();
            if (this.atEof) {
                this.reportUnclosed("PRODUCT", "Unclosed PRODUCT block: missing END", opener.span);
                return { props, attributes, variations, last };
            }
            const token = this.peek();
            if (this.isWord(token, "END")) {
                last = this.consumeEnd("PRODUCT");
                return { props, attributes, variations, last };
            }
            const word = this.wordOf(token);
            if (word === "ATTRIBUTE" || word === "VARIATION") {
                const subOpener = this.advance();
                this.blockStack.push(`END ${word}`);
                let name = "";
                let nameSpan;
                const nameToken = this.peek();
                if (nameToken.kind === "String") {
                    this.advance();
                    name = tokenText(nameToken);
                    nameSpan = nameToken.span;
                }
                else {
                    this.report("KL3167", `Expected a quoted ${word === "ATTRIBUTE" ? "attribute name" : "variation SKU"} after ${word}`, nameToken.span);
                }
                this.expectEndOfLine(word, subOpener);
                const body = this.parsePropBlockBody(word, subOpener);
                this.blockStack.pop();
                const span = spanBetween(subOpener.span, body.last.span);
                if (word === "ATTRIBUTE") {
                    attributes.push({ name, props: body.props, span, ...(nameSpan ? { nameSpan } : {}) });
                }
                else {
                    variations.push({ sku: name, props: body.props, span, ...(nameSpan ? { skuSpan: nameSpan } : {}) });
                }
                last = { ...token, span };
                continue;
            }
            const prop = this.parsePropLine();
            if (prop !== null) {
                props.push(prop);
                last = { ...this.peek(), span: prop.span };
            }
        }
    }
    /** Parse CONSENT (spec 3.11): cookie-consent banner. */
    parseConsent() {
        const opener = this.advance(); // CONSENT
        this.blockStack.push("END CONSENT");
        this.expectEndOfLine("CONSENT", opener);
        const props = this.parsePreludeProps(new Set(["TEXT", "ACCEPT", "REFUSE", "PRIVACYURL", "ID", "CLASS"]));
        const { children, last, closed } = this.parseChildren("CONSENT", opener);
        if (!closed)
            this.reportUnclosed("CONSENT", "Unclosed CONSENT block: missing END", opener.span);
        this.blockStack.pop();
        return { kind: "Consent", props, children, span: spanBetween(opener.span, last.span) };
    }
    /** Parse BACKTOTOP (spec 3.11): BACKTOTOP "Label" or a prop block. */
    parseBackToTop() {
        const opener = this.advance(); // BACKTOTOP
        let last = opener;
        const props = [];
        if (this.peek().kind === "String") {
            const tok = this.advance();
            props.push({ name: "LABEL", value: tokenText(tok), span: spanBetween(opener.span, tok.span), valueSpan: tok.span });
            last = tok;
            last = this.expectEndOfLine("BACKTOTOP", last);
            return { kind: "BackToTop", props, span: spanBetween(opener.span, last.span) };
        }
        this.blockStack.push("END BACKTOTOP");
        this.expectEndOfLine("BACKTOTOP", opener);
        const body = this.parsePropBlockBody("BACKTOTOP", opener);
        this.blockStack.pop();
        return { kind: "BackToTop", props: body.props, span: spanBetween(opener.span, body.last.span) };
    }
    /**
     * Parse an EFFECT line (spec 3.11): one line decorating the
     * enclosing container.
     *
     *   EFFECT PARTICLES COUNT "90" COLOR "#FFFFFF" SPEED "slow" LINKED
     *   EFFECT REVEAL STAGGER "120"
     *   EFFECT PARALLAX DEPTH "0.3"
     *   EFFECT GRADIENT FROM "#0B57D0" TO "#7C3AED" ANGLE "135"
     *
     * Option values are quoted strings (numbers included, per the
     * lexer contract), TRUE/FALSE, a bare flag (LINKED alone means
     * TRUE) or a bare word value (SPEED slow). RELAXED takes a
     * quoted reason; bare RELAXED stores "" so semantic analysis
     * can report KL3104. Kind/option/value validation is semantic
     * (KL3100–KL3108); the parser only shapes the line.
     */
    parseEffect() {
        const opener = this.advance(); // EFFECT
        let effect = "";
        let effectSpan;
        let last = opener;
        const kindToken = this.peek();
        const kindWord = this.wordOf(kindToken);
        if (kindWord !== null) {
            this.advance();
            effect = kindWord;
            effectSpan = kindToken.span;
            last = kindToken;
        }
        else {
            this.report("KL2001", `Expected an effect kind after EFFECT (PARTICLES, REVEAL, PARALLAX or GRADIENT), found ${describe(kindToken)}`, kindToken.span, {
                description: "Name the effect: EFFECT PARTICLES",
                edits: [
                    {
                        line: opener.span.endLine,
                        column: opener.span.endColumn,
                        endLine: opener.span.endLine,
                        endColumn: opener.span.endColumn,
                        newText: " PARTICLES",
                    },
                ],
            });
            this.skipToNextLine();
            return { kind: "Effect", effect: "", props: [], span: opener.span };
        }
        const props = [];
        for (;;) {
            const token = this.peek();
            if (token.kind === "Newline" || token.kind === "EOF")
                break;
            const name = this.wordOf(token);
            if (name === null) {
                this.report("KL2001", `Expected an EFFECT option (e.g. COUNT "90") or end of line, found ${describe(token)}`, token.span);
                this.skipToNextLine();
                break;
            }
            const nameToken = this.advance();
            last = nameToken;
            const valueToken = this.peek();
            if (valueToken.kind === "String") {
                this.advance();
                props.push({
                    name,
                    value: tokenText(valueToken),
                    span: spanBetween(nameToken.span, valueToken.span),
                    valueSpan: valueToken.span,
                });
                last = valueToken;
            }
            else if (valueToken.kind === "Boolean") {
                this.advance();
                props.push({
                    name,
                    value: tokenBoolean(valueToken),
                    span: spanBetween(nameToken.span, valueToken.span),
                    valueSpan: valueToken.span,
                });
                last = valueToken;
            }
            else if (name === "RELAXED") {
                // Bare RELAXED: reason missing (KL3104 in semantic analysis).
                props.push({ name, value: "", span: nameToken.span, valueSpan: nameToken.span });
            }
            else {
                const bare = this.wordOf(valueToken);
                // A bare word is this option's value only when it is not
                // itself a known option name (SPEED slow LINKED): option
                // names are uppercase keywords/identifiers from the fixed
                // EFFECT vocabulary, values like "slow" are not.
                const OPTION_NAMES = new Set([
                    "COUNT", "COLOR", "SPEED", "LINKED", "RELAXED", "STAGGER", "DEPTH", "FROM", "TO", "ANGLE", "WORDS",
                ]);
                if (bare !== null && !OPTION_NAMES.has(bare)) {
                    this.advance();
                    props.push({
                        name,
                        value: tokenText(valueToken),
                        span: spanBetween(nameToken.span, valueToken.span),
                        valueSpan: valueToken.span,
                    });
                    last = valueToken;
                }
                else {
                    // Bare flag (LINKED alone means TRUE).
                    props.push({ name, value: true, span: nameToken.span, valueSpan: nameToken.span });
                }
            }
        }
        last = this.expectEndOfLine("EFFECT", last);
        return {
            kind: "Effect",
            effect,
            props,
            span: spanBetween(opener.span, last.span),
            ...(effectSpan ? { effectSpan } : {}),
        };
    }
    /** Parse a FONT declaration (spec 3.6): FONT "Inter" with SOURCE/WEIGHT/STYLE/DISPLAY props. */
    parseFont() {
        const opener = this.advance(); // FONT
        let family = "";
        let familySpan;
        let last = opener;
        const familyToken = this.peek();
        if (familyToken.kind === "String") {
            this.advance();
            family = tokenText(familyToken);
            familySpan = familyToken.span;
            last = familyToken;
        }
        else {
            this.report("KL3055", `Expected a quoted font family after FONT, found ${describe(familyToken)}`, familyToken.span, {
                description: 'Name the font: FONT "Inter"',
                edits: [
                    {
                        line: opener.span.endLine,
                        column: opener.span.endColumn,
                        endLine: opener.span.endLine,
                        endColumn: opener.span.endColumn,
                        newText: ' "Inter"',
                    },
                ],
            });
        }
        if (family !== "")
            last = this.expectEndOfLine("FONT", last);
        this.blockStack.push("END FONT");
        const { props, last: endLast } = this.parsePropBlockBody("FONT", opener);
        this.blockStack.pop();
        return {
            kind: "Font",
            family,
            props,
            span: spanBetween(opener.span, endLast.span),
            ...(familySpan ? { familySpan } : {}),
        };
    }
    parseForm() {
        const opener = this.advance(); // FORM
        let last = opener;
        let title = null;
        if (this.peek().kind === "String") {
            last = this.advance();
            title = tokenText(last);
        }
        const props = [];
        // Spec 3.11: FORM "Title" STEPS — inline wizard modifier.
        if (this.isWord(this.peek(), "STEPS")) {
            const tok = this.advance();
            props.push({ name: "STEPS", value: true, span: tok.span, valueSpan: tok.span });
            last = tok;
        }
        last = this.expectEndOfLine("FORM", last);
        this.blockStack.push("END FORM");
        // Spec 3.4: FORM may open with instance style props (COLUMNS/GAP
        // for the field grid), like containers. Spec 3.5 adds the form
        // delivery props (ACTION/KEY/SUBJECT/SUCCESS/ERROR).
        for (;;) {
            this.skipNewlines();
            const token = this.peek();
            const word = this.wordOf(token);
            if (word === null || !(CONTAINER_PROP_NAMES.has(word) || FORM_PROP_NAMES.has(word)))
                break;
            const after = this.tokens[this.pos + 1];
            if (after === undefined || (after.kind !== "String" && after.kind !== "Boolean"))
                break;
            const prop = this.parsePropLine();
            if (prop === null)
                break;
            props.push(prop);
        }
        const { children, last: endLast, closed } = this.parseChildren("FORM", opener);
        if (!closed) {
            this.reportUnclosed("FORM", "Unclosed FORM block: missing END", opener.span);
        }
        this.blockStack.pop();
        return {
            kind: "Form",
            title,
            ...(props.length > 0 ? { props } : {}),
            children,
            span: spanBetween(opener.span, (closed ? endLast : last).span),
        };
    }
    /* ---------------------------------------------------------------- */
    /* Builder block constructs                                          */
    /*                                                                   */
    /* Each construct normalises onto an existing node shape (the       */
    /* QUERY → BIND pattern) and keeps a BlockOrigin marker carrying    */
    /* the authored command + prop lines for semantic validation        */
    /* (KL3178) and formatter END labels. Dynamic blocks become QUERY   */
    /* loops over built-in snapshot sources, so rows, empty notes,      */
    /* proof claims and both render targets reuse the BIND machinery.  */
    /* ---------------------------------------------------------------- */
    blockProp(props, name) {
        const prop = props.find((p) => p.name === name);
        return typeof prop?.value === "string" ? prop.value : undefined;
    }
    mkProp(name, value, span) {
        return { name, value, span, valueSpan: span };
    }
    mkLeaf(tag, text, span) {
        return { kind: "Leaf", tag, text, span };
    }
    mkContainer(tag, props, children, span, origin) {
        return { kind: "Container", tag, props, children, span, ...(origin ? { origin } : {}) };
    }
    mkLink(text, url, span, extra = []) {
        return {
            kind: "Link",
            props: [this.mkProp("TEXT", text, span), this.mkProp("URL", url, span), ...extra],
            text: null,
            span,
        };
    }
    /** A QUERY loop over a built-in snapshot source, from a block construct. */
    mkQuery(source, template, span, origin, opts) {
        const props = [this.mkProp("QUERY", "true", span)];
        if (opts.limit !== undefined)
            props.push(this.mkProp("LIMIT", opts.limit, span));
        if (opts.sort !== undefined)
            props.push(this.mkProp("SORT", opts.sort, span));
        if (opts.order !== undefined)
            props.push(this.mkProp("ORDER", opts.order, span));
        props.push(this.mkProp("EMPTY", opts.empty, span));
        return { kind: "Bind", table: source, live: false, props, template, span, origin };
    }
    /** Parse `WORD` + prop lines + `END WORD` (the uniform block form). */
    parseBlockProps(word) {
        const opener = this.advance();
        this.blockStack.push(`END ${word}`);
        this.expectEndOfLine(word, opener);
        const { props, last } = this.parsePropBlockBody(word, opener);
        this.blockStack.pop();
        return { props, span: spanBetween(opener.span, last.span) };
    }
    /**
     * Parse one Builder block construct. `word` is the command name;
     * the returned node is the normalised shape with origin set.
     */
    parseBlockConstruct(word) {
        // Leaf forms first: PAGEBREAK, NOTE (misplaced; semantic KL3178),
        // TEMPLATEPART "name".
        if (word === "PAGEBREAK") {
            const opener = this.advance();
            const last = this.expectEndOfLine(word, opener);
            const span = spanBetween(opener.span, last.span);
            return this.mkContainer("DIV", [
                this.mkProp("BORDERTOP", "1px solid #D9E2EC", span),
                this.mkProp("MARGINTOP", "24px", span),
                this.mkProp("MARGINBOTTOM", "24px", span),
                this.mkProp("BREAKAFTER", "page", span),
            ], [], span, { command: word, props: [] });
        }
        if (word === "NOTE") {
            const opener = this.advance();
            let text = "";
            let last = opener;
            const textToken = this.peek();
            if (textToken.kind === "String") {
                this.advance();
                text = tokenText(textToken);
                last = textToken;
            }
            else {
                this.report("KL3178", `Expected a quoted footnote after NOTE, found ${describe(textToken)}`, textToken.span);
                this.skipToNextLine();
            }
            if (text !== "")
                last = this.expectEndOfLine(word, last);
            const span = spanBetween(opener.span, last.span);
            const leaf = this.mkLeaf("P", text, span);
            leaf.origin = { command: word, props: [] };
            return leaf;
        }
        if (word === "TEMPLATEPART") {
            const opener = this.advance();
            let name = "";
            let nameSpan;
            let last = opener;
            const nameToken = this.peek();
            if (nameToken.kind === "String") {
                this.advance();
                name = tokenText(nameToken).trim();
                nameSpan = nameToken.span;
                last = nameToken;
            }
            else {
                this.report("KL3178", `Expected a quoted part name after TEMPLATEPART, found ${describe(nameToken)}`, nameToken.span);
                this.skipToNextLine();
            }
            if (name !== "")
                last = this.expectEndOfLine(word, last);
            const span = spanBetween(opener.span, last.span);
            return {
                kind: "Include",
                path: `partials/${name}.kelik`,
                span,
                ...(nameSpan ? { pathSpan: nameSpan } : {}),
                origin: { command: word, arg: name, props: [] },
            };
        }
        if (word === "EXTENSION") {
            // Identical shape to USE; origin marks the placement so a
            // missing component renders a placeholder + KL3178 warning
            // instead of the USE unknown-component error.
            const use = this.parseUseAs("EXTENSION");
            use.origin = { command: word, arg: use.component, props: [] };
            return use;
        }
        if (word === "PULLQUOTE") {
            const opener = this.advance();
            this.blockStack.push("END PULLQUOTE");
            this.expectEndOfLine(word, opener);
            const { children, last, closed } = this.parseChildren(word, opener);
            if (!closed)
                this.reportUnclosed(word, "Unclosed PULLQUOTE block: missing END PULLQUOTE", opener.span);
            this.blockStack.pop();
            const span = spanBetween(opener.span, last.span);
            return this.mkContainer("DIV", [
                this.mkProp("BORDERLEFT", "4px solid #0B3D66", span),
                this.mkProp("PADDING", "16px 24px", span),
                this.mkProp("SIZE", "24px", span),
            ], children, span, { command: word, props: [] });
        }
        if (word === "FOOTNOTES") {
            const opener = this.advance();
            this.blockStack.push("END FOOTNOTES");
            this.expectEndOfLine(word, opener);
            const notes = [];
            let last = opener;
            let closed = false;
            for (;;) {
                this.skipNewlines();
                if (this.atEof)
                    break;
                const token = this.peek();
                const childWord = this.wordOf(token);
                if (childWord === "END") {
                    last = this.consumeEnd(word);
                    closed = true;
                    break;
                }
                if (childWord === "NOTE") {
                    const note = this.parseBlockConstruct("NOTE");
                    // Numbering is positional; the NOTE origin is dropped so
                    // semantic analysis does not flag it as misplaced.
                    delete note.origin;
                    note.text = `${notes.length + 1}. ${note.text}`;
                    notes.push(note);
                    last = { ...token, span: note.span };
                    continue;
                }
                this.report("KL3178", `FOOTNOTES holds NOTE lines only, found ${describe(token)}`, token.span);
                this.skipToNextLine();
            }
            if (!closed)
                this.reportUnclosed(word, "Unclosed FOOTNOTES block: missing END FOOTNOTES", opener.span);
            this.blockStack.pop();
            const span = spanBetween(opener.span, last.span);
            return this.mkContainer("DIV", [
                this.mkProp("BORDERTOP", "1px solid #D9E2EC", span),
                this.mkProp("PADDING", "16px 0px", span),
                this.mkProp("SIZE", "14px", span),
            ], notes, span, { command: word, props: [] });
        }
        // Uniform prop-block forms.
        const { props, span } = this.parseBlockProps(word);
        const origin = { command: word, props };
        const val = (name, fallback = "") => this.blockProp(props, name) ?? fallback;
        switch (word) {
            case "READMORE": {
                const link = this.mkLink(val("TEXT", "Read more"), val("URL"), span, [
                    this.mkProp("BACKGROUND", "#0B3D66", span),
                    this.mkProp("COLOR", "#FFFFFF", span),
                    this.mkProp("PADDING", "16px 24px", span),
                    this.mkProp("RADIUS", "8px", span),
                ]);
                link.origin = origin;
                return link;
            }
            case "POSTTITLE": {
                const level = val("LEVEL", "1");
                const tag = level === "2" ? "H2" : level === "3" ? "H3" : "H1";
                return this.mkQuery("post", [this.mkLeaf(tag, "{title}", span)], span, origin, {
                    limit: "1",
                    empty: val("FALLBACK", "Your post title"),
                });
            }
            case "POSTCONTENT":
                return this.mkQuery("post", [this.mkLeaf("P", "{content}", span)], span, origin, {
                    limit: "1",
                    empty: val("FALLBACK", "Your post content will appear here once a post is supplied."),
                });
            case "POSTEXCERPT":
                return this.mkQuery("post", [this.mkLeaf("P", "{excerpt}", span)], span, origin, {
                    limit: "1",
                    empty: val("FALLBACK", "A short excerpt of the post will appear here."),
                });
            case "POSTIMAGE": {
                const image = {
                    kind: "Image",
                    props: [
                        this.mkProp("SOURCE", "{cover}", span),
                        this.mkProp("ALT", "{cover_alt}", span),
                        this.mkProp("RADIUS", "16px", span),
                    ],
                    text: null,
                    span,
                };
                const query = this.mkQuery("post", [image], span, origin, {
                    limit: "1",
                    empty: val("ALT", "Featured image for this post"),
                });
                // No post row yet: the placeholder image renders (Bind
                // fallback) so the layout can be designed before a post
                // exists; a supplied row replaces it with the real cover.
                query.fallback = [{
                        kind: "Image",
                        props: [
                            this.mkProp("SOURCE", val("FALLBACK", "images/your-photo.jpg"), span),
                            this.mkProp("ALT", val("ALT", "Describe the featured photo"), span),
                            this.mkProp("RADIUS", "16px", span),
                        ],
                        text: null,
                        span,
                    }];
                return query;
            }
            case "POSTDATE":
                return this.mkQuery("post", [this.mkLeaf("TEXT", `${val("PREFIX")}{date_label}`, span)], span, origin, { limit: "1", empty: `${val("PREFIX")}${val("FALLBACK", "Publication date")}` });
            case "POSTAUTHOR":
                return this.mkQuery("post", [this.mkLeaf("TEXT", `${val("PREFIX")}{author}`, span)], span, origin, { limit: "1", empty: `${val("PREFIX")}${val("FALLBACK", "Author name")}` });
            case "POSTCATEGORIES":
                return this.mkQuery("post", [this.mkLeaf("TEXT", `${val("PREFIX")}{categories}`, span)], span, origin, { limit: "1", empty: `${val("PREFIX")}${val("FALLBACK", "Categories")}` });
            case "POSTTAGS":
                return this.mkQuery("post", [this.mkLeaf("TEXT", `${val("PREFIX")}{tags}`, span)], span, origin, { limit: "1", empty: `${val("PREFIX")}${val("FALLBACK", "Tags")}` });
            case "POSTNAV":
                return this.mkQuery("post", [
                    this.mkContainer("NAV", [this.mkProp("ARIA", "More posts", span)], [
                        this.mkLink("← Previous: {prev_title}", "{prev_url}", span),
                        this.mkLink("Next: {next_title} →", "{next_url}", span),
                    ], span),
                ], span, origin, { limit: "1", empty: val("EMPTY", "Previous and next post links appear here once a post is supplied.") });
            case "COMMENTS":
                return this.mkQuery("comments", [
                    this.mkContainer("DIV", [
                        this.mkProp("BACKGROUND", "#F5F8FC", span),
                        this.mkProp("RADIUS", "16px", span),
                        this.mkProp("PADDING", "24px", span),
                        this.mkProp("MARGINBOTTOM", "16px", span),
                    ], [
                        this.mkLeaf("TEXT", "{author} · {date_label}", span),
                        this.mkLeaf("P", "{body}", span),
                    ], span),
                ], span, origin, {
                    limit: this.blockProp(props, "LIMIT"),
                    empty: val("EMPTY", "No comments yet — be the first to reply."),
                });
            case "LATESTCOMMENTS":
                return this.mkQuery("comments", [
                    this.mkContainer("DIV", [this.mkProp("MARGINBOTTOM", "16px", span)], [
                        this.mkLink("{author} on {post_title}", "{url}", span),
                        this.mkLeaf("TEXT", "{date_label}", span),
                        this.mkLeaf("P", "{body}", span),
                    ], span),
                ], span, origin, {
                    limit: val("LIMIT", "5"),
                    sort: "date",
                    order: "desc",
                    empty: val("EMPTY", "No comments yet."),
                });
            case "COMMENTFORM": {
                const formProps = [];
                const action = this.blockProp(props, "ACTION");
                if (action !== undefined)
                    formProps.push(this.mkProp("ACTION", action, span));
                const key = this.blockProp(props, "KEY");
                if (key !== undefined)
                    formProps.push(this.mkProp("KEY", key, span));
                const input = (type, name, required) => ({
                    kind: "Input",
                    props: [
                        this.mkProp("TYPE", type, span),
                        this.mkProp("NAME", name, span),
                        ...(required ? [this.mkProp("REQUIRED", true, span)] : []),
                    ],
                    text: null,
                    span,
                });
                const submit = {
                    kind: "Button",
                    props: [this.mkProp("TEXT", "Post comment", span), this.mkProp("ACTION", "SUBMIT_FORM", span)],
                    text: null,
                    span,
                };
                return {
                    kind: "Form",
                    title: val("TITLE", "Leave a comment"),
                    props: formProps,
                    children: [
                        input("TEXT", "Your name", true),
                        input("EMAIL", "Email address", true),
                        input("TEXTAREA", "Comment", true),
                        submit,
                    ],
                    span,
                    origin,
                };
            }
            case "LOGINOUT": {
                const mode = val("MODE", "both").toLowerCase();
                const children = [];
                if (mode !== "logout")
                    children.push(this.mkLink("Log in", val("LOGINURL", "/login"), span));
                if (mode !== "login")
                    children.push(this.mkLink("Log out", val("LOGOUTURL", "/logout"), span));
                return this.mkContainer("NAV", [this.mkProp("ARIA", "Account", span)], children, span, origin);
            }
            case "PAGELIST":
                return { kind: "Pages", span, origin };
            case "ARCHIVES":
                return this.mkQuery("archives", [this.mkLink("{label} ({count})", "{url}", span)], span, origin, {
                    limit: this.blockProp(props, "LIMIT"),
                    sort: "date",
                    order: "desc",
                    empty: val("EMPTY", "No archives yet — monthly post archives appear here."),
                });
            case "CATEGORIES":
                return this.mkQuery("categories", [this.mkLink("{name} ({count})", "{url}", span)], span, origin, {
                    limit: this.blockProp(props, "LIMIT"),
                    sort: "title",
                    order: "asc",
                    empty: val("EMPTY", "No categories yet."),
                });
            case "TAGCLOUD":
                return this.mkQuery("tags", [
                    this.mkLink("{name}", "{url}", span, [
                        this.mkProp("BACKGROUND", "#F5F8FC", span),
                        this.mkProp("COLOR", "#0B3D66", span),
                        this.mkProp("PADDING", "8px 16px", span),
                        this.mkProp("RADIUS", "999px", span),
                        this.mkProp("INLINE", true, span),
                    ]),
                ], span, origin, {
                    limit: this.blockProp(props, "LIMIT"),
                    sort: "title",
                    order: "asc",
                    empty: val("EMPTY", "No tags yet."),
                });
            case "CALENDAR": {
                const month = val("MONTH");
                const match = /^(\d{4})-(\d{2})$/.exec(month.trim());
                const year = match ? Number(match[1]) : 0;
                const mon = match ? Number(match[2]) : 0;
                const valid = match !== null && mon >= 1 && mon <= 12;
                const monthNames = [
                    "January", "February", "March", "April", "May", "June",
                    "July", "August", "September", "October", "November", "December",
                ];
                const title = val("TITLE", valid ? `${monthNames[mon - 1]} ${year}` : "Calendar");
                const rows = [];
                const header = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => this.mkLeaf("CELL", d, span));
                rows.push(this.mkContainer("ROW", [], header, span));
                if (valid) {
                    const first = new Date(Date.UTC(year, mon - 1, 1));
                    // Monday-first offset: getUTCDay() is 0=Sunday.
                    const offset = (first.getUTCDay() + 6) % 7;
                    const days = new Date(Date.UTC(year, mon, 0)).getUTCDate();
                    let cells = [];
                    for (let i = 0; i < offset; i++)
                        cells.push(this.mkLeaf("CELL", "", span));
                    for (let day = 1; day <= days; day++) {
                        cells.push(this.mkLeaf("CELL", String(day), span));
                        if (cells.length === 7) {
                            rows.push(this.mkContainer("ROW", [], cells, span));
                            cells = [];
                        }
                    }
                    if (cells.length > 0) {
                        while (cells.length < 7)
                            cells.push(this.mkLeaf("CELL", "", span));
                        rows.push(this.mkContainer("ROW", [], cells, span));
                    }
                }
                return this.mkContainer("DIV", [], [
                    this.mkLeaf("H3", title, span),
                    this.mkContainer("TABLE", [], rows, span),
                ], span, origin);
            }
            case "RSS": {
                const feed = this.mkQuery("feed", [
                    this.mkContainer("DIV", [this.mkProp("MARGINBOTTOM", "16px", span)], [
                        this.mkLink("{title}", "{url}", span),
                        this.mkLeaf("TEXT", "{date_label}", span),
                    ], span),
                ], span, origin, {
                    limit: val("LIMIT", "5"),
                    sort: "date",
                    order: "desc",
                    empty: val("EMPTY", "Latest feed entries appear here once the build supplies them."),
                });
                // The container carries the RSS origin; the inner query
                // must not re-validate the same authored props.
                delete feed.origin;
                return this.mkContainer("DIV", [], [
                    this.mkLink(val("TITLE", "Subscribe via RSS"), val("URL", "blog.xml"), span, [
                        this.mkProp("BACKGROUND", "#0B3D66", span),
                        this.mkProp("COLOR", "#FFFFFF", span),
                        this.mkProp("PADDING", "16px 24px", span),
                        this.mkProp("RADIUS", "8px", span),
                    ]),
                    feed,
                ], span, origin);
            }
            case "AVATAR": {
                const size = val("SIZE", "64px");
                const name = val("NAME");
                const source = this.blockProp(props, "SOURCE");
                const children = [];
                if (source !== undefined && source.trim() !== "") {
                    children.push({
                        kind: "Image",
                        props: [
                            this.mkProp("SOURCE", source, span),
                            ...(this.blockProp(props, "ALT") !== undefined
                                ? [this.mkProp("ALT", val("ALT"), span)]
                                : []),
                            this.mkProp("WIDTH", size, span),
                            this.mkProp("HEIGHT", size, span),
                            this.mkProp("RADIUS", "999px", span),
                        ],
                        text: null,
                        span,
                    });
                }
                else {
                    const initials = name
                        .trim()
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((part) => part[0].toUpperCase())
                        .join("");
                    children.push(this.mkContainer("DIV", [
                        this.mkProp("BACKGROUND", "#0B3D66", span),
                        this.mkProp("COLOR", "#FFFFFF", span),
                        this.mkProp("RADIUS", "999px", span),
                        this.mkProp("WIDTH", size, span),
                        this.mkProp("HEIGHT", size, span),
                        this.mkProp("ALIGN", "center", span),
                        this.mkProp("PADDING", "16px 0px", span),
                    ], [this.mkLeaf("TEXT", initials || "?", span)], span));
                }
                if (name.trim() !== "")
                    children.push(this.mkLeaf("TEXT", name, span));
                return this.mkContainer("DIV", [
                    this.mkProp("DISPLAY", "flex", span),
                    this.mkProp("GAP", "16px", span),
                    this.mkProp("ALIGNITEMS", "center", span),
                ], children, span, origin);
            }
            default: {
                // Unreachable: dispatch only routes known constructs here.
                const leaf = this.mkLeaf("P", "", span);
                leaf.origin = origin;
                return leaf;
            }
        }
    }
    parsePropBlock(word) {
        const kind = PROP_BLOCK_KINDS[word];
        const opener = this.advance();
        // BUTTON has an inline form: BUTTON "text" on a single line.
        // BUTTON followed by a String is inline; BUTTON then Newline
        // opens the block form. Hybrid form: BUTTON "text" followed by
        // ACTION prop lines and END — the inline text plus block props.
        if (word === "BUTTON" && this.peek().kind === "String") {
            const textToken = this.advance();
            const last = this.expectEndOfLine("BUTTON", textToken);
            if (this.isWord(this.peek(), "ACTION") || this.isWord(this.peek(), "ONCLICK") || this.isWord(this.peek(), "ON")) {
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
        // Spec 3.11: VIDEO inline forms — VIDEO "file.mp4" LIGHTBOX
        // ONVIEW on one line, or VIDEO LIGHTBOX opening a block.
        if (word === "VIDEO") {
            const inlineProps = [];
            let last = opener;
            if (this.peek().kind === "String") {
                const srcTok = this.advance();
                inlineProps.push({ name: "SOURCE", value: tokenText(srcTok), span: spanBetween(opener.span, srcTok.span), valueSpan: srcTok.span });
                last = srcTok;
            }
            for (;;) {
                const w = this.wordOf(this.peek());
                if (w !== "LIGHTBOX" && w !== "ONVIEW")
                    break;
                const tok = this.advance();
                inlineProps.push({ name: w, value: true, span: tok.span, valueSpan: tok.span });
                last = tok;
            }
            if (inlineProps.some((p) => p.name === "SOURCE")) {
                last = this.expectEndOfLine(word, last);
                // An inline VIDEO may still carry a prop block (POSTER,
                // TITLE, …) closed by END; a following prop line means
                // block form. Peek: prop word + String/Boolean value.
                const nextWord = this.wordOf(this.peek());
                const after = this.tokens[this.pos + 1];
                const VIDEO_PROPS = new Set(["SOURCE", "POSTER", "TITLE", "LIGHTBOX", "ONVIEW", "BYTES", "CLASS", "ID"]);
                if (nextWord !== null &&
                    VIDEO_PROPS.has(nextWord) &&
                    after !== undefined &&
                    (after.kind === "String" || after.kind === "Boolean")) {
                    this.blockStack.push(`END ${word}`);
                    const body = this.parsePropBlockBody(word, opener);
                    this.blockStack.pop();
                    return { kind, props: [...inlineProps, ...body.props], text: null, span: spanBetween(opener.span, body.last.span) };
                }
                return { kind, props: inlineProps, text: null, span: spanBetween(opener.span, last.span) };
            }
            this.blockStack.push(`END ${word}`);
            this.expectEndOfLine(word, last);
            const body = this.parsePropBlockBody(word, opener);
            this.blockStack.pop();
            return { kind, props: [...inlineProps, ...body.props], text: null, span: spanBetween(opener.span, body.last.span) };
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
    parseScript() {
        const opener = this.advance(); // SCRIPT
        this.blockStack.push("END SCRIPT");
        let last = this.expectEndOfLine("SCRIPT", opener);
        const lines = [];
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
            const parts = [];
            while (!this.atEof && this.peek().kind !== "Newline") {
                const token = this.advance();
                parts.push(token.kind === "Boolean" ? (tokenBoolean(token) ? "TRUE" : "FALSE") : tokenText(token));
                last = token;
            }
            if (this.peek().kind === "Newline")
                this.advance();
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
function scanDeclaredVersion(source) {
    const lines = source.split(/\r?\n/).slice(0, 5);
    for (let i = 0; i < lines.length; i += 1) {
        const match = /\/\/\s*(?:kelik|zarvik):\s*(\d+\.\d+)/i.exec(lines[i]);
        if (match !== null) {
            return {
                version: match[1],
                span: spanAt(i + 1, match.index + 1, match[0].length),
            };
        }
    }
    return null;
}
export function parse(source, registry) {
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
                const note = declMajor === 1 && (curMajor ?? 0) > 1
                    ? `; 1.x files still compile, but the default target is now "html" — add TARGET "canvas" to HEAD to keep canvas output (run kelik migrate for details)`
                    : declMajor === 2 && (curMajor ?? 0) > 2
                        ? `; 2.x files still compile, but spec 3.0 renders BACKGROUND bands full-bleed and defaults the content column to 860px — nest a band in a DIV for the old inset look, or set STYLE WIDTH to change the column (run kelik migrate for details)`
                        : "";
                all.push(warning("KL3016", `File targets spec ${declared.version}; compiler implements ${SPEC_VERSION}${note}`, declared.span));
            }
        }
        return { ast, diagnostics: all };
    }
    catch (err) {
        // The parser is written not to throw; this guard keeps the
        // "never throws" contract even against unexpected lexer failures.
        const message = err instanceof Error ? err.message : String(err);
        return {
            ast: null,
            diagnostics: [error("KL2001", `Internal parser failure: ${message}`, spanAt(1, 1))],
        };
    }
}
/** Parse a LAYOUT file (spec 3.5). Never throws. */
export function parseLayoutFile(source, registry) {
    try {
        const { tokens, diagnostics } = tokenize(source);
        const parser = new Parser(tokens, diagnostics, registry, null);
        const layout = parser.parseLayoutProgram();
        return { layout, diagnostics: parser.diagnostics };
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
            layout: null,
            diagnostics: [error("KL3039", `Internal layout parser failure: ${message}`, spanAt(1, 1))],
        };
    }
}
/**
 * Parse a project styles file (spec 3.4): a bare STYLES block, or a
 * PAGE/LAYOUT wrapper holding one. Returns the class library.
 * Never throws.
 */
export function parseStylesFile(source, registry) {
    try {
        const { tokens, diagnostics } = tokenize(source);
        const parser = new Parser(tokens, diagnostics, registry, null);
        const styles = parser.parseStylesProgram();
        return { styles, diagnostics: parser.diagnostics };
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
            styles: null,
            diagnostics: [error("KL3043", `Internal styles parser failure: ${message}`, spanAt(1, 1))],
        };
    }
}
/**
 * Parse a component library file (spec 3.10): bare COMPONENT
 * blocks, as shipped by the component registry and installed by
 * `kelik add`. Never throws.
 */
export function parseComponentFile(source, registry) {
    try {
        const { tokens, diagnostics } = tokenize(source);
        const parser = new Parser(tokens, diagnostics, registry, null);
        const components = parser.parseComponentProgram();
        return { components, diagnostics: parser.diagnostics };
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
            components: [],
            diagnostics: [error("KL3070", `Internal component parser failure: ${message}`, spanAt(1, 1))],
        };
    }
}
/** Parse an INCLUDE partial (spec 3.5): bare body commands. Never throws. */
export function parseBodyFragment(source, registry) {
    try {
        const { tokens, diagnostics } = tokenize(source);
        const parser = new Parser(tokens, diagnostics, registry, null);
        const children = parser.parseFragmentChildren();
        return { children, diagnostics: parser.diagnostics };
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
            children: [],
            diagnostics: [error("KL3038", `Internal partial parser failure: ${message}`, spanAt(1, 1))],
        };
    }
}
//# sourceMappingURL=parser.js.map