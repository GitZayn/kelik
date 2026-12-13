/**
 * Kelik LSP features (spec 3.10): diagnostics, hover, completion,
 * formatting and quick-fix code actions over the compiler's own
 * tables. Everything here is a pure function of document text (plus
 * an optional project context), so tests drive it directly; the
 * stdio server in server.ts is a thin JSON-RPC shell around it.
 *
 * Diagnostics mirror `kelik check`: the document is compiled with
 * the nearest kelik.json project context (plugins, INCLUDE/LAYOUT
 * resolvers, tokens, project styles) exactly as the CLI does, so
 * the editor and the command line agree. Diagnostics that point
 * into an INCLUDE partial or LAYOUT file are published against
 * that file's URI.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { compile } from "../compiler.js";
import { defaultLayoutName } from "../expand.js";
import { formatSource, scanBlocks } from "../fmt.js";
import { BODY_COMMANDS, BUSINESS_PROPS, COMMANDS, FIELD_TYPES, FORM_PROPS, HEAD_PROPS, HEADING_PROPS, STYLE_PROPS, commandByName, } from "../grammar.js";
import { parseStylesFile } from "../parser.js";
import { loadProject, projectDataRepos } from "../project.js";
/* CompletionItemKind values used below. */
const KIND_KEYWORD = 14;
const KIND_PROPERTY = 10;
const KIND_ENUM_MEMBER = 20;
const KIND_SNIPPET = 15;
const KIND_VALUE = 12;
/* ------------------------------------------------------------------ */
/* URIs and project context                                            */
/* ------------------------------------------------------------------ */
/** file:// URI → filesystem path (null for non-file URIs). */
export function uriToPath(uri) {
    if (!uri.startsWith("file://"))
        return null;
    let rest = uri.slice("file://".length);
    if (rest.startsWith("localhost/"))
        rest = rest.slice("localhost".length);
    let decoded;
    try {
        decoded = decodeURIComponent(rest);
    }
    catch {
        return null;
    }
    // Windows drive letters arrive as /c:/path.
    if (/^\/[A-Za-z]:\//.test(decoded))
        decoded = decoded.slice(1);
    return decoded;
}
export function pathToUri(filePath) {
    return pathToFileURL(filePath).href;
}
const EMPTY_CONTEXT = {
    plugins: [],
    expand: {},
    defaultBudget: null,
    dataRepos: {},
    dir: null,
    project: null,
};
/** Filesystem resolvers mirroring the CLI's expandOptionsFor. */
function expandOptionsFor(project, dir, sourceFile) {
    const projectDir = dir ?? path.dirname(path.resolve(sourceFile));
    const readResolved = (absolute) => {
        try {
            const source = readFileSync(absolute, "utf8");
            const relative = path.relative(projectDir, absolute);
            return { source, file: relative.startsWith("..") ? absolute : relative };
        }
        catch {
            return null;
        }
    };
    return {
        resolveInclude: (includePath, fromFile) => {
            const base = fromFile
                ? path.dirname(path.resolve(projectDir, fromFile))
                : path.dirname(path.resolve(sourceFile));
            return readResolved(path.resolve(base, includePath));
        },
        resolveLayout: (name) => {
            const rel = project?.layouts[name] ?? path.join("layouts", `${name}.kelik`);
            return readResolved(path.resolve(projectDir, rel));
        },
        defaultLayout: defaultLayoutName(project?.layouts ?? {}, readResolved(path.resolve(projectDir, "layouts", "main.kelik")) !== null),
        tokens: project?.tokens ?? {},
        projectStyles: (() => {
            if (!project?.styles)
                return null;
            const resolved = readResolved(path.resolve(projectDir, project.styles));
            if (!resolved)
                return null;
            const parsed = parseStylesFile(resolved.source);
            if (parsed.styles) {
                for (const def of parsed.styles.classes) {
                    if (def.span.file === undefined)
                        def.span.file = resolved.file;
                    if (def.nameSpan.file === undefined)
                        def.nameSpan.file = resolved.file;
                }
            }
            return parsed.styles;
        })(),
        pages: (project?.pages ?? []).filter((p) => p.nav !== false),
        pagePath: path.basename(sourceFile).replace(/\.kelik$/i, ".html"),
        web3formsKey: project?.forms?.web3formsKey,
    };
}
async function importPluginFile(filePath) {
    const mod = (await import(pathToFileURL(filePath).href));
    const candidate = mod.default ?? mod.plugin;
    if (candidate === undefined || candidate === null)
        return [];
    const list = Array.isArray(candidate) ? candidate : [candidate];
    return list.filter((item) => item !== null && typeof item === "object");
}
/**
 * Load the project context for a document: walk up from the
 * document's directory to the nearest kelik.json (the CLI's
 * `kelik check` looks in the file's directory and the working
 * directory; walking up additionally covers pages in subfolders
 * such as examples/multi-page/src). Never throws — a broken
 * kelik.json or plugin falls back to a context-free compile, and
 * the CLI remains the place that reports the project error.
 */
export async function loadProjectContext(docPath) {
    if (docPath === null)
        return EMPTY_CONTEXT;
    let dir = path.dirname(path.resolve(docPath));
    for (;;) {
        if (existsSync(path.join(dir, "kelik.json"))) {
            const { project, diagnostics } = loadProject(dir);
            if (diagnostics.some((d) => d.severity === "error"))
                break;
            const plugins = [];
            for (const pluginPath of project.plugins) {
                try {
                    plugins.push(...(await importPluginFile(path.resolve(dir, pluginPath))));
                }
                catch {
                    // A plugin that fails to load must not take the editor down.
                }
            }
            return {
                plugins,
                expand: expandOptionsFor(project, dir, docPath),
                defaultBudget: project.budget,
                dataRepos: projectDataRepos(project),
                supabase: project.supabase ?? undefined,
                sql: project.sql ?? undefined,
                target: project.target ?? undefined,
                dir,
                project,
            };
        }
        const parent = path.dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return { ...EMPTY_CONTEXT, expand: expandOptionsFor(null, null, docPath) };
}
/* ------------------------------------------------------------------ */
/* Diagnostics                                                         */
/* ------------------------------------------------------------------ */
function toLspRange(span) {
    const start = {
        line: Math.max(0, span.line - 1),
        character: Math.max(0, span.column - 1),
    };
    let end = {
        line: Math.max(0, span.endLine - 1),
        character: Math.max(0, span.endColumn - 1),
    };
    if (end.line < start.line || (end.line === start.line && end.character < start.character)) {
        end = { ...start };
    }
    return { start, end };
}
export function toLspDiagnostic(diagnostic) {
    return {
        range: toLspRange(diagnostic.span),
        severity: diagnostic.severity === "error" ? 1 : 2,
        code: diagnostic.code,
        source: "kelik",
        message: diagnostic.fix
            ? `${diagnostic.message} (fix: ${diagnostic.fix.description})`
            : diagnostic.message,
    };
}
/**
 * Compile a document and group its diagnostics by file URI. The
 * document's own URI always appears (possibly with an empty list,
 * which clears stale diagnostics in the client).
 */
export function computeDiagnostics(text, uri, context) {
    const docPath = uriToPath(uri);
    const result = compile(text, {
        plugins: context.plugins,
        expand: context.expand,
        defaultBudget: context.defaultBudget,
        dataRepos: context.dataRepos,
        supabase: context.supabase,
        sql: context.sql,
        target: context.target,
        sourceName: docPath ? path.basename(docPath) : undefined,
    });
    const byUri = new Map();
    byUri.set(uri, []);
    const own = [];
    for (const diagnostic of result.diagnostics) {
        const file = diagnostic.span.file;
        if (file === undefined || docPath === null) {
            byUri.get(uri).push(toLspDiagnostic(diagnostic));
            own.push(diagnostic);
            continue;
        }
        const absolute = path.isAbsolute(file)
            ? file
            : path.resolve(context.dir ?? path.dirname(docPath), file);
        if (absolute === path.resolve(docPath)) {
            byUri.get(uri).push(toLspDiagnostic(diagnostic));
            own.push(diagnostic);
            continue;
        }
        const targetUri = pathToUri(absolute);
        const list = byUri.get(targetUri) ?? [];
        list.push(toLspDiagnostic(diagnostic));
        byUri.set(targetUri, list);
    }
    return { byUri, own };
}
/* ------------------------------------------------------------------ */
/* Shared context helpers                                              */
/* ------------------------------------------------------------------ */
const CONTAINER_NAMES = new Set([
    "HEADER", "NAV", "MAIN", "SECTION", "FOOTER", "DIV", "LIST",
    "TABLE", "SIDEBAR", "ROW", "COLUMNS", "CAROUSEL", "CALLBAR",
]);
const CLASS_VARIANT_NAMES = new Set(["HOVER", "ACTIVE", "FOCUS", "MOBILE", "TABLET"]);
/** Pseudo-prop specs for leaf-block lines that are not grammar props. */
const TEXT_PSEUDO = {
    name: "TEXT",
    type: "string",
    required: true,
    description: "The leaf's text in block form (the plain text used by the mirror, proof and screen readers).",
};
const ACCENT_PSEUDO = {
    name: "ACCENT",
    type: "string",
    required: false,
    description: "Colour an exact substring of TEXT: ACCENT \"DRIVE.\" \"#1B5FD9\" (optional weight and link strings follow). Segments must occur in TEXT in order (KL3028).",
};
const CODE_TITLE_PSEUDO = {
    name: "TITLE",
    type: "string",
    required: false,
    description: "Title bar text for a CODE window in block form.",
};
const CODE_HIGHLIGHT_PSEUDO = {
    name: "HIGHLIGHT",
    type: "boolean",
    required: false,
    description: "TRUE enables syntax highlighting for a CODE block.",
};
/** True when the innermost block is an element rule inside STYLE. */
function isStyleRuleContext(stack) {
    return stack.length >= 2 && stack[stack.length - 2] === "STYLE";
}
/**
 * The property specs valid as leading lines of the innermost block
 * on the stack (empty when the block takes child commands only).
 */
export function propsForStack(stack) {
    const top = stack[stack.length - 1];
    if (top === undefined)
        return [];
    if (isStyleRuleContext(stack))
        return STYLE_PROPS;
    switch (top) {
        case "HEAD":
            return HEAD_PROPS;
        case "BUSINESS":
            return BUSINESS_PROPS;
        case "FORM": {
            const seen = new Set(FORM_PROPS.map((p) => p.name));
            return [...FORM_PROPS, ...STYLE_PROPS.filter((p) => !seen.has(p.name))];
        }
        case "STYLE":
        case "CLASS":
            return STYLE_PROPS;
        case "H1":
        case "H2":
        case "H3":
            return [TEXT_PSEUDO, ACCENT_PSEUDO, ...HEADING_PROPS];
        case "CODE":
            return [TEXT_PSEUDO, CODE_TITLE_PSEUDO, CODE_HIGHLIGHT_PSEUDO, ...STYLE_PROPS];
        default:
            if (CLASS_VARIANT_NAMES.has(top))
                return STYLE_PROPS;
            if (CONTAINER_NAMES.has(top))
                return STYLE_PROPS;
            return commandByName(top)?.props ?? [];
    }
}
/** Child commands valid directly inside the innermost block. */
export function childrenForStack(stack) {
    const top = stack[stack.length - 1];
    if (top === undefined)
        return ["PAGE", "LAYOUT", "STYLES"];
    if (isStyleRuleContext(stack))
        return [];
    switch (top) {
        case "PAGE":
            return [...(commandByName("PAGE")?.children ?? [])];
        case "LAYOUT":
            return ["HEAD", "STYLE", "BODY", "STYLES", "FONT"];
        case "STYLES":
            return ["CLASS"];
        case "BODY":
        case "FORM":
        case "TAB":
        case "MODAL":
        case "USE":
        case "COMPONENT":
            return [...BODY_COMMANDS];
        case "SCRIPT":
        case "HEAD":
        case "BUSINESS":
        case "ACCOUNT":
        case "FONT":
        case "DATA":
        case "ACTION":
        case "FUNCTION":
        case "SCHEDULE":
        case "CLASS":
        case "H1":
        case "H2":
        case "H3":
        case "CODE":
            return [];
        case "STYLE":
            return [
                "H1", "H2", "H3", "P", "TEXT", "HEADER", "NAV", "MAIN",
                "SECTION", "FOOTER", "DIV", "LIST", "TABLE", "SIDEBAR",
                "IMAGE", "LINK", "BUTTON", "INPUT", "VIDEO", "FORM",
            ];
        case "PAYMENT":
            return ["LINK"];
        default: {
            if (CLASS_VARIANT_NAMES.has(top))
                return [];
            const spec = commandByName(top);
            return spec?.children ? [...spec.children] : [];
        }
    }
}
function lineAt(scanned, position) {
    return scanned[position.line] ?? null;
}
/** The scanned line's enclosing stack, treating the cursor line's
 *  own block opener as enclosing when the cursor is past it. */
function stackAt(scanned, position) {
    const entry = lineAt(scanned, position);
    if (entry === null)
        return [];
    return entry.blockStack;
}
/* ------------------------------------------------------------------ */
/* Hover                                                               */
/* ------------------------------------------------------------------ */
function propHoverMarkdown(spec, owner) {
    const lines = [`**${spec.name}** — property of ${owner}`];
    if (spec.description)
        lines.push("", spec.description);
    const facts = [`type: ${spec.type}`];
    facts.push(spec.required ? "required" : "optional");
    if (spec.values && spec.values.length > 0) {
        facts.push(`values: ${spec.values.map((v) => `\`${v}\``).join(", ")}`);
    }
    lines.push("", facts.join(" · "));
    lines.push("", "```kelik", spec.type === "boolean" ? `${spec.name} TRUE` : `${spec.name} "…"`, "```");
    return lines.join("\n");
}
function commandHoverMarkdown(spec) {
    const lines = [`**${spec.name}** (${spec.kind})`];
    if (spec.description)
        lines.push("", spec.description);
    if (spec.props.length > 0) {
        lines.push("", "Properties:");
        for (const prop of spec.props) {
            const values = prop.values ? ` — ${prop.values.map((v) => `\`${v}\``).join(" | ")}` : "";
            lines.push(`- \`${prop.name}\`${prop.required ? " (required)" : ""}${values}`);
        }
    }
    if (spec.children && spec.children.length > 0) {
        lines.push("", `Children: ${spec.children.map((c) => `\`${c}\``).join(", ")}`);
    }
    lines.push("", "```kelik", spec.example, "```");
    return lines.join("\n");
}
function findPropSpec(stack, name) {
    const top = stack[stack.length - 1] ?? "";
    for (const spec of propsForStack(stack)) {
        if (spec.name === name)
            return { spec, owner: top };
    }
    return null;
}
function findAnyPropSpec(name) {
    for (const command of COMMANDS) {
        const spec = command.props.find((p) => p.name === name);
        if (spec)
            return { spec, owner: command.name };
    }
    const style = STYLE_PROPS.find((p) => p.name === name);
    if (style)
        return { spec: style, owner: "STYLE" };
    const head = HEAD_PROPS.find((p) => p.name === name);
    if (head)
        return { spec: head, owner: "HEAD" };
    return null;
}
export function hoverAt(text, position) {
    const scanned = scanBlocks(text);
    const entry = lineAt(scanned, position);
    if (entry === null || entry.kind !== "code")
        return null;
    const tokens = entry.text.tokens;
    const token = tokens.find((t) => position.character >= t.start && position.character <= t.end);
    if (token === undefined)
        return null;
    const range = {
        start: { line: position.line, character: token.start },
        end: { line: position.line, character: token.end },
    };
    const stack = stackAt(scanned, position);
    const firstWord = entry.firstWord;
    if (token.isString) {
        // A string value: explain the enumeration it belongs to, if any.
        if (firstWord !== null) {
            const found = findPropSpec(stack, firstWord) ?? findAnyPropSpec(firstWord);
            if (found?.spec.values && found.spec.values.length > 0) {
                const current = token.text.slice(1, -1);
                const lines = [
                    `**${found.spec.name}** value — one of ${found.spec.values.map((v) => `\`${v}\``).join(", ")}`,
                ];
                if (found.spec.description)
                    lines.push("", found.spec.description);
                if (!found.spec.values.includes(current)) {
                    lines.push("", `\`"${current}"\` is not an allowed value.`);
                }
                return { contents: { kind: "markdown", value: lines.join("\n") }, range };
            }
            if (firstWord === "INCLUDE") {
                const spec = commandByName("INCLUDE");
                if (spec)
                    return { contents: { kind: "markdown", value: commandHoverMarkdown(spec) }, range };
            }
            if (firstWord === "LAYOUT" && stack.length > 0) {
                const spec = commandByName("LAYOUT");
                if (spec)
                    return { contents: { kind: "markdown", value: commandHoverMarkdown(spec) }, range };
            }
        }
        return null;
    }
    const word = token.text.toUpperCase();
    const tokenIndex = tokens.indexOf(token);
    // END <NAME>: document the block being closed.
    if (firstWord === "END" && tokenIndex === 1) {
        const spec = commandByName(word);
        if (spec)
            return { contents: { kind: "markdown", value: commandHoverMarkdown(spec) }, range };
        return null;
    }
    if (word === "END") {
        // The block being closed: the END name when written, else the
        // innermost block open before this line (the scanned stack of
        // an END line is already popped).
        const nameToken = tokens[1];
        let closed = nameToken && !nameToken.isString ? nameToken.text.toUpperCase() : undefined;
        if (closed === undefined) {
            const prev = scanned[position.line - 1];
            if (prev) {
                const prevStack = prev.opensBlock !== null ? [...prev.blockStack, prev.opensBlock] : prev.blockStack;
                closed = prevStack[prevStack.length - 1];
            }
        }
        const spec = closed ? commandByName(closed) : undefined;
        return {
            contents: {
                kind: "markdown",
                value: spec
                    ? `**END ${closed}** — closes the ${closed} block.\n\n${spec.description ?? ""}`
                    : "**END** — closes the current block.",
            },
            range,
        };
    }
    // FIELD "name" TYPE …: the type token.
    if (firstWord === "FIELD" && tokenIndex === 2) {
        return {
            contents: {
                kind: "markdown",
                value: `**${word}** — DATA field type. One of ${FIELD_TYPES.map((t) => `\`${t}\``).join(", ")}. CHOICE takes comma-separated options, RELATION its target table; PRIVATE/ENCRYPTED/PERUSER/REQUIRED/ONDELETE flags follow.`,
            },
            range,
        };
    }
    // DATA "t" GITHUB/SUPABASE/MYSQL/POSTGRES "…": backend prop.
    if (firstWord === "DATA" && tokenIndex === 2) {
        const found = findAnyPropSpec(word);
        if (found && found.owner === "DATA") {
            return { contents: { kind: "markdown", value: propHoverMarkdown(found.spec, "DATA") }, range };
        }
    }
    // ON INSERT/UPDATE/DELETE "t" CALL "fn".
    if (firstWord === "ON") {
        const spec = commandByName("ON");
        if (spec)
            return { contents: { kind: "markdown", value: commandHoverMarkdown(spec) }, range };
    }
    // First word: a property of the enclosing block wins over the
    // command of the same name (TEXT in LINK, CLASS on an element…).
    if (tokenIndex === 0) {
        const prop = findPropSpec(stack, word);
        if (prop) {
            return { contents: { kind: "markdown", value: propHoverMarkdown(prop.spec, prop.owner) }, range };
        }
        const spec = commandByName(word);
        if (spec)
            return { contents: { kind: "markdown", value: commandHoverMarkdown(spec) }, range };
        if (word.includes(":")) {
            return {
                contents: {
                    kind: "markdown",
                    value: `**${token.text}** — plugin command. Its properties and children are defined by the plugin that registers it (kelik.json "plugins"); unknown plugin commands are KL3015.`,
                },
                range,
            };
        }
        const anyProp = findAnyPropSpec(word);
        if (anyProp) {
            return { contents: { kind: "markdown", value: propHoverMarkdown(anyProp.spec, anyProp.owner) }, range };
        }
        return null;
    }
    // Non-first words: EXTENDS, ONDELETE modes, flags, TRUE/FALSE…
    if (word === "EXTENDS") {
        return {
            contents: {
                kind: "markdown",
                value: '**EXTENDS** — compose this CLASS over a base class: `CLASS "btn-primary" EXTENDS "btn"`. The base merges under this class; cycles are KL3044.',
            },
            range,
        };
    }
    if (word === "TOKEN") {
        return {
            contents: {
                kind: "markdown",
                value: '**TOKEN** — design-token reference: `BACKGROUND TOKEN "brand"` resolves from kelik.json "tokens" at compile time.',
            },
            range,
        };
    }
    if (word === "TRUE" || word === "FALSE") {
        return {
            contents: { kind: "markdown", value: `**${word}** — boolean literal.` },
            range,
        };
    }
    const anyProp = findAnyPropSpec(word);
    if (anyProp) {
        return { contents: { kind: "markdown", value: propHoverMarkdown(anyProp.spec, anyProp.owner) }, range };
    }
    const spec = commandByName(word);
    if (spec)
        return { contents: { kind: "markdown", value: commandHoverMarkdown(spec) }, range };
    return null;
}
/* ------------------------------------------------------------------ */
/* Completion                                                          */
/* ------------------------------------------------------------------ */
function propCompletionItem(spec, owner) {
    let insertText;
    if (spec.type === "boolean") {
        insertText = `${spec.name} \${1|TRUE,FALSE|}`;
    }
    else if (spec.values && spec.values.length > 0) {
        insertText = `${spec.name} "\${1|${spec.values.join(",")}|}"`;
    }
    else {
        insertText = `${spec.name} "$1"`;
    }
    return {
        label: spec.name,
        kind: KIND_PROPERTY,
        detail: `${owner} property${spec.required ? " (required)" : ""}`,
        documentation: spec.description
            ? { kind: "markdown", value: spec.description }
            : undefined,
        insertText,
        insertTextFormat: 2,
        filterText: spec.name,
    };
}
const COMMAND_SNIPPETS = {
    PAGE: 'PAGE "$1"\nHEAD\n    TITLE "$1"\nEND HEAD\nBODY\n    $0\nEND BODY\nEND PAGE',
    HEAD: 'HEAD\n    TITLE "$1"\nEND HEAD',
    STYLE: "STYLE\n    $0\nEND STYLE",
    STYLES: "STYLES\n    $0\nEND STYLES",
    CLASS: 'CLASS "$1"\n    $0\nEND',
    BODY: "BODY\n    $0\nEND BODY",
    SCRIPT: "SCRIPT\nEND SCRIPT",
    FORM: 'FORM "$1"\n    $0\nEND',
    TABLE: 'TABLE\n    ROW\n        CELL "$1"\n        CELL "$2"\n    END\n    ROW\n        CELL "$3"\n        CELL "$4"\n    END\nEND',
    ROW: 'ROW\n    CELL "$1"\n    CELL "$2"\nEND',
    IMAGE: 'IMAGE\n    SOURCE "$1"\n    ALT "$2"\nEND',
    SLIDE: 'SLIDE\n    SOURCE "$1"\n    ALT "$2"\n    CAPTION "$3"\nEND',
    LINK: 'LINK\n    TEXT "$1"\n    URL "$2"\nEND',
    BUTTON: 'BUTTON\n    TEXT "$1"\n    ACTION "${2|OPEN_CONTACT,SUBMIT_FORM|}"\nEND',
    INPUT: 'INPUT\n    TYPE "${1|TEXT,EMAIL,PASSWORD,NUMBER,TEL,DATE,SELECT,TEXTAREA|}"\n    NAME "$2"\nEND',
    VIDEO: 'VIDEO\n    SOURCE "$1"\nEND',
    DATA: 'DATA "$1" GITHUB "$2"\n    FIELD "$3" TEXT\nEND',
    FIELD: 'FIELD "$1" ${2|TEXT,EMAIL,PASSWORD,NUMBER,TEL,DATE,MONEY,BOOL,CHOICE,RELATION,OWNER|}',
    DATATABLE: 'DATATABLE "$1"',
    DATAFORM: 'DATAFORM "$1"',
    DATASTATS: 'DATASTATS "$1"',
    COMPONENT: 'COMPONENT "$1"\n    $0\nEND COMPONENT',
    PROP: 'PROP "$1" TEXT',
    USE: 'USE "$1"',
    ACCOUNT: 'ACCOUNT\n    LOGIN "${1|github,supabase,api|}"\nEND',
    BUSINESS: 'BUSINESS\n    NAME "$1"\n    TYPE "${2|LocalBusiness,DrivingSchool,ProfessionalService,Store,Restaurant|}"\n    PHONE "$3"\nEND',
    FONT: 'FONT "$1"\n    SOURCE "$2"\nEND',
    ACTION: 'ACTION "$1"\n    TABLE "$2"\n    DECREMENT "$3"\nEND',
    FUNCTION: 'FUNCTION "$1"\n    TABLE "$2"\nEND',
    SCHEDULE: 'SCHEDULE "$1"\n    CRON "$2"\nEND',
    PAYMENT: 'PAYMENT "stripe"\n    LINK "$1"\nEND',
    PAYBUTTON: 'PAYBUTTON "$1"',
    CALL: 'CALL "$1" "$2"',
    ON: 'ON ${1|INSERT,UPDATE,DELETE|} "$2" CALL "$3"',
    API: 'API "$1" ${2|PUBLIC,AUTHENTICATED|}',
    LAYOUT: 'LAYOUT "$1"',
    INCLUDE: 'INCLUDE "$1"',
    SLOT: 'SLOT "$1"',
    PAGES: "PAGES",
    TAB: 'TAB "$1"\n    $0\nEND',
    PRESET: 'PRESET "$1"\n    CODE "$2"\nEND',
    MODAL: 'MODAL "$1"\n    TITLE "$2"\n    $0\nEND',
    COUNTDOWN: 'COUNTDOWN "$1"',
    OPENHOURS: 'OPENHOURS\n    HOURS "$1"\nEND',
    TABS: 'TABS\n    TAB "$1"\n        $0\n    END\nEND',
    ACCORDION: 'ACCORDION\n    ITEM "$1"\n        $0\n    END\nEND',
    PLAYGROUND: 'PLAYGROUND\n    COMPILER "kelik-compiler.js"\n    PRESET "$1"\n        CODE "$2"\n    END\nEND',
    CAROUSEL: 'CAROUSEL\n    SLIDE\n        SOURCE "$1"\n        ALT "$2"\n    END\nEND',
    COLUMNS: "COLUMNS\n    DIV\n        $1\n    END\n    DIV\n        $0\n    END\nEND",
    LIST: 'LIST\n    ITEM "$1"\nEND',
    SIDEBAR: 'SIDEBAR\n    H3 "$1"\n    LINK\n        TEXT "$2"\n        URL "$3"\n    END\nEND',
    CALLBAR: 'CALLBAR\n    LINK\n        TEXT "$1"\n        URL "$2"\n    END\nEND',
    HOVER: "HOVER\n    $0\nEND",
    ACTIVE: "ACTIVE\n    $0\nEND",
    FOCUS: "FOCUS\n    $0\nEND",
    MOBILE: "MOBILE\n    $0\nEND",
    TABLET: "TABLET\n    $0\nEND",
};
function commandCompletionItem(name) {
    const spec = commandByName(name);
    const snippet = COMMAND_SNIPPETS[name] ??
        (spec?.kind === "leaf"
            ? `${name} "$1"`
            : spec?.kind === "propBlock"
                ? `${name}\n    $0\nEND`
                : `${name}\n    $0\nEND`);
    return {
        label: name,
        kind: KIND_KEYWORD,
        detail: spec ? `${spec.kind} command` : "command",
        documentation: spec?.description
            ? { kind: "markdown", value: spec.description }
            : undefined,
        insertText: snippet,
        insertTextFormat: 2,
        filterText: name,
    };
}
/** Prop names already used in the block instance enclosing `line`. */
function usedPropsInBlock(scanned, line) {
    const used = new Set();
    const entry = scanned[line];
    if (!entry)
        return used;
    const depth = entry.depth;
    // Walk up to the opener line of the enclosing block.
    let opener = -1;
    for (let i = line - 1; i >= 0; i -= 1) {
        const candidate = scanned[i];
        if (candidate.opensBlock !== null && candidate.depth === depth - 1) {
            opener = i;
            break;
        }
        if (candidate.depth < depth - 1)
            break;
    }
    if (opener === -1)
        return used;
    for (let i = opener + 1; i < scanned.length; i += 1) {
        const candidate = scanned[i];
        if (candidate.isEnd && candidate.depth === depth - 1)
            break;
        if (candidate.depth === depth && candidate.firstWord !== null)
            used.add(candidate.firstWord);
    }
    return used;
}
/** Names declared in the document (components, classes, tables). */
function declaredNames(text, command) {
    const names = [];
    const pattern = new RegExp(`^\\s*${command}\\s+"([^"]+)"`, "gim");
    let match;
    while ((match = pattern.exec(text)) !== null) {
        if (match[1])
            names.push(match[1]);
    }
    return names;
}
export function completionsAt(text, position, context) {
    const lines = text.split(/\r\n|\r|\n/);
    const lineText = lines[position.line] ?? "";
    const prefix = lineText.slice(0, position.character);
    const scanned = scanBlocks(text);
    const stack = stackAt(scanned, position);
    const top = stack[stack.length - 1];
    if (top === "SCRIPT")
        return [];
    // Inside a string literal?
    const entry = lineAt(scanned, position);
    const stringToken = entry?.text.tokens.find((t) => t.isString && position.character > t.start && position.character < t.end);
    const firstWord = entry?.firstWord ?? null;
    if (stringToken !== undefined || /^\s*[A-Za-z][A-Za-z0-9]*\s+"[^"]*$/.test(prefix)) {
        if (firstWord !== null) {
            if (firstWord === "USE") {
                return declaredNames(text, "COMPONENT").map((name) => ({
                    label: name,
                    kind: KIND_VALUE,
                    detail: "component",
                    insertText: name,
                    filterText: name,
                }));
            }
            if (firstWord === "CLASS") {
                const names = new Set(declaredNames(text, "CLASS"));
                for (const def of context?.expand.projectStyles?.classes ?? [])
                    names.add(def.name);
                return [...names].map((name) => ({
                    label: name,
                    kind: KIND_VALUE,
                    detail: "style class",
                    insertText: name,
                    filterText: name,
                }));
            }
            if (firstWord === "DATATABLE" || firstWord === "DATAFORM" || firstWord === "DATASTATS") {
                return declaredNames(text, "DATA").map((name) => ({
                    label: name,
                    kind: KIND_VALUE,
                    detail: "DATA table",
                    insertText: name,
                    filterText: name,
                }));
            }
            const found = findPropSpec(stack, firstWord) ?? findAnyPropSpec(firstWord);
            if (found?.spec.values) {
                return found.spec.values.map((value) => ({
                    label: value,
                    kind: KIND_ENUM_MEMBER,
                    detail: `${found.spec.name} value`,
                    insertText: value,
                    filterText: value,
                }));
            }
        }
        return [];
    }
    // After a property name: offer its value.
    const afterProp = /^\s*([A-Za-z][A-Za-z0-9]*)\s+([A-Za-z]*)$/.exec(prefix);
    if (afterProp && entry !== null && entry.text.tokens.length <= 2) {
        const name = afterProp[1].toUpperCase();
        const found = findPropSpec(stack, name) ?? findAnyPropSpec(name);
        if (found) {
            if (found.spec.type === "boolean") {
                return ["TRUE", "FALSE"].map((value) => ({
                    label: value,
                    kind: KIND_ENUM_MEMBER,
                    detail: `${name} value`,
                    insertText: value,
                    filterText: value,
                }));
            }
            if (found.spec.values) {
                return found.spec.values.map((value) => ({
                    label: value,
                    kind: KIND_ENUM_MEMBER,
                    detail: `${name} value`,
                    insertText: `"${value}"`,
                    filterText: value,
                }));
            }
            return [
                {
                    label: '""',
                    kind: KIND_SNIPPET,
                    detail: `${name} value`,
                    insertText: '"$1"',
                    insertTextFormat: 2,
                    filterText: "",
                },
            ];
        }
    }
    // Line-start position: commands and properties for this block.
    if (!/^\s*[A-Za-z0-9]*$/.test(prefix))
        return [];
    const items = [];
    const used = usedPropsInBlock(scanned, position.line);
    for (const spec of propsForStack(stack)) {
        if (used.has(spec.name) && spec.name !== "PERMIT")
            continue;
        items.push(propCompletionItem(spec, top ?? ""));
    }
    if (top === "DATA")
        items.push(commandCompletionItem("FIELD"));
    if (top === "COMPONENT")
        items.push(commandCompletionItem("PROP"));
    if (top === "CLASS") {
        for (const variant of ["HOVER", "ACTIVE", "FOCUS", "MOBILE", "TABLET"]) {
            items.push(commandCompletionItem(variant));
        }
    }
    for (const child of childrenForStack(stack)) {
        items.push(commandCompletionItem(child));
    }
    if (top !== undefined) {
        items.push({
            label: `END ${top}`,
            kind: KIND_KEYWORD,
            detail: `close the ${top} block`,
            insertText: `END ${top}`,
            filterText: `END ${top}`,
        });
        items.push({
            label: "END",
            kind: KIND_KEYWORD,
            detail: `close the ${top} block`,
            insertText: "END",
            filterText: "END",
        });
    }
    return items;
}
/* ------------------------------------------------------------------ */
/* Formatting and code actions                                         */
/* ------------------------------------------------------------------ */
export function formattingEdits(text, options = {}) {
    const indentSize = options.insertSpaces === false ? 4 : (options.tabSize ?? 4);
    const { output } = formatSource(text, { indentSize });
    if (output === text)
        return [];
    const lines = text.split(/\r\n|\r|\n/);
    const lastLine = lines.length - 1;
    return [
        {
            range: {
                start: { line: 0, character: 0 },
                end: { line: lastLine, character: lines[lastLine].length },
            },
            newText: output,
        },
    ];
}
function kelikEditToLsp(edit) {
    return {
        range: {
            start: { line: Math.max(0, edit.line - 1), character: Math.max(0, edit.column - 1) },
            end: { line: Math.max(0, edit.endLine - 1), character: Math.max(0, edit.endColumn - 1) },
        },
        newText: edit.newText,
    };
}
function rangesOverlap(a, b) {
    const before = (x, y) => x.line < y.line || (x.line === y.line && x.character <= y.character);
    return before(a.start, b.end) && before(b.start, a.end);
}
/**
 * Quick-fix code actions for the fixable diagnostics overlapping
 * `range`. Each action applies the diagnostic's machine fix — the
 * same edits `kelik repair` would apply.
 */
export function codeActionsFor(uri, range, diagnostics) {
    const actions = [];
    for (const diagnostic of diagnostics) {
        if (diagnostic.fix === undefined)
            continue;
        const diagRange = toLspRange(diagnostic.span);
        if (!rangesOverlap(diagRange, range))
            continue;
        actions.push({
            title: `Fix ${diagnostic.code}: ${diagnostic.fix.description}`,
            kind: "quickfix",
            diagnostics: [toLspDiagnostic(diagnostic)],
            edit: { changes: { [uri]: diagnostic.fix.edits.map(kelikEditToLsp) } },
            isPreferred: diagnostic.severity === "error",
        });
    }
    return actions;
}
//# sourceMappingURL=features.js.map