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
import { ACTIONS, BUSINESS_PROPS as BUSINESS_PROP_SPECS, BUSINESS_TYPES, BUTTON_VARIANTS, COMMANDS, FIELD_TYPES, FORM_PROPS as FORM_PROP_SPECS, HEAD_PROPS as HEAD_PROP_SPECS, IMAGE_POSITIONS, INPUT_TYPES, LOGIN_MODES, REPO_VISIBILITIES, SHADOW_PRESETS, STYLE_PROPS as STYLE_PROP_SPECS, SUBMIT_MODES, TARGETS, TEXT_TRANSFORMS, commandByName, propNamesOf, requiredPropNamesOf, } from "./grammar.js";
import { closestMatch } from "./fixes.js";
import { getProp, walkBody } from "./ast.js";
import { pluginHelpers } from "./plugins.js";
import { parseBudget } from "./proof.js";
import { ID_VERBS, REVEAL_KINDS, fieldSlug, interactionInventory, isValidId, parseClickAction, parseCountdownTarget, parseHours, parseShowIf, } from "./interactions/model.js";
import { validateFontDef } from "./assets/fonts.js";
import { a11yIssues } from "./a11y.js";
// Kelik Studio browser shim: base64url → UTF-8 without Buffer.
const __kelikB64Utf8 = (value) => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};
/**
 * Language tables come from grammar.ts — the single source of truth
 * shared with grammar.json — so the analyzer and the agent-facing
 * language definition can never drift apart.
 */
const HEAD_PROPS = new Set(HEAD_PROP_SPECS.map((p) => p.name));
const STYLE_PROPS = new Set(STYLE_PROP_SPECS.map((p) => p.name));
/** Element keywords allowed as STYLE rule selectors: every body command. */
const STYLE_SELECTORS = new Set(COMMANDS.filter((cmd) => cmd.kind !== "page" && cmd.kind !== "block").map((cmd) => cmd.name));
const PROP_BLOCK_COMMAND_NAMES = {
    Image: "IMAGE",
    Link: "LINK",
    Button: "BUTTON",
    Input: "INPUT",
    Video: "VIDEO",
    Slide: "SLIDE",
};
function propBlockSpec(kind) {
    const spec = commandByName(PROP_BLOCK_COMMAND_NAMES[kind]);
    if (spec === undefined)
        throw new Error(`grammar.ts is missing command for ${kind}`);
    return spec;
}
const PROP_BLOCK_PROPS = {
    Image: new Set(propNamesOf(propBlockSpec("Image"))),
    Link: new Set(propNamesOf(propBlockSpec("Link"))),
    Button: new Set(propNamesOf(propBlockSpec("Button"))),
    Input: new Set(propNamesOf(propBlockSpec("Input"))),
    Video: new Set(propNamesOf(propBlockSpec("Video"))),
    Slide: new Set(propNamesOf(propBlockSpec("Slide"))),
};
const REQUIRED_PROPS = {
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
function isSize(value, opts = {}) {
    const v = value.trim().toLowerCase();
    if (opts.auto && v === "auto")
        return true;
    return (opts.negative ? SIZE_RE : SIZE_NONNEG_RE).test(v);
}
function isImageSize(value, auto = false) {
    const v = value.trim().toLowerCase();
    if (auto && v === "auto")
        return true;
    return IMAGE_SIZE_RE.test(v);
}
/** Page-level STYLE WIDTH: a px content-column width, 480–1600 (spec 3.0). */
export function parseContentWidth(value) {
    const match = /^(\d+(?:\.\d+)?)px$/i.exec(value.trim());
    if (match === null)
        return null;
    const n = Number(match[1]);
    return n >= 480 && n <= 1600 ? n : null;
}
/** Default content-column width when STYLE WIDTH is absent (spec 3.0). */
export const DEFAULT_CONTENT_WIDTH = 860;
const KNOWN_PROP_BLOCK_KINDS = new Set(Object.keys(PROP_BLOCK_COMMAND_NAMES));
const KNOWN_LEAF_TAGS = new Set(COMMANDS.filter((cmd) => cmd.kind === "leaf").map((cmd) => cmd.name));
const KNOWN_CONTAINER_TAGS = new Set(COMMANDS.filter((cmd) => cmd.kind === "container").map((cmd) => cmd.name));
const ALLOWED_ACTIONS = new Set(ACTIONS);
const ALLOWED_INPUT_TYPES = new Set(INPUT_TYPES);
/** Placeholder values inserted by the KL3002 fix, per property name. */
const REQUIRED_PROP_PLACEHOLDERS = {
    SOURCE: '"image.jpg"',
    URL: '"/"',
    NAME: '"Field"',
    TYPE: '"TEXT"',
};
/** CSS colour check for ACCENT colours (spec 3.1): hex, rgb()/rgba()/hsl()/hsla(), or a bare colour keyword. */
function isValidColorValue(value) {
    const v = value.trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(v))
        return true;
    if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(v))
        return true;
    if (/^[a-zA-Z]+$/.test(v))
        return true;
    return false;
}
/**
 * Spec 3.9: an ACCENT colour may be a linear gradient for gradient
 * text. Tight character set (like canvas safeBackground), balanced
 * parentheses, and at least two colour stops.
 */
export function isValidAccentGradient(value) {
    const v = value.trim();
    if (!/^linear-gradient\(/i.test(v))
        return false;
    if (!/^[0-9a-zA-Z#.,%\s()/-]+$/.test(v))
        return false;
    let depth = 0;
    for (const ch of v) {
        if (ch === "(")
            depth++;
        else if (ch === ")")
            depth--;
        if (depth < 0)
            return false;
    }
    if (depth !== 0)
        return false;
    const stops = v.match(/#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s%]+\)/g) ?? [];
    return stops.length >= 2;
}
/** Fix for KL3002: insert the missing property as the block's first line. */
function missingPropFix(nodeSpan, propName, label) {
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
const ALLOWED_URL_SCHEMES = new Set(["http", "https", "mailto", "tel"]);
/** Slugify an INPUT name the way code generation derives element IDs. */
export function slugify(name) {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}
/**
 * Five-field cron validation (spec 3.8): each field is *, a number,
 * a range, a step, or a comma list of those, within the field's
 * bounds (minute 0-59, hour 0-23, day 1-31, month 1-12, weekday
 * 0-7). Month/weekday names (JAN, MON) are accepted like pg_cron.
 */
export function isValidCron(expr) {
    const fields = expr.trim().split(/\s+/);
    if (fields.length !== 5)
        return false;
    const bounds = [
        [0, 59],
        [0, 23],
        [1, 31],
        [1, 12],
        [0, 7],
    ];
    const names = {
        JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
        SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
    };
    const valueOf = (text, fieldIndex) => {
        if (/^\d+$/.test(text))
            return Number(text);
        if (fieldIndex >= 3 && names[text.toUpperCase()] !== undefined)
            return names[text.toUpperCase()];
        return null;
    };
    const validPart = (part, fieldIndex) => {
        const [min, max] = bounds[fieldIndex];
        const [rangePart, stepPart] = part.split("/");
        if (stepPart !== undefined && (!/^\d+$/.test(stepPart) || Number(stepPart) < 1))
            return false;
        if (rangePart === "*")
            return true;
        const range = rangePart.split("-");
        if (range.length === 1) {
            const v = valueOf(range[0], fieldIndex);
            return v !== null && v >= min && v <= max;
        }
        if (range.length === 2) {
            const lo = valueOf(range[0], fieldIndex);
            const hi = valueOf(range[1], fieldIndex);
            return lo !== null && hi !== null && lo >= min && hi <= max && lo <= hi;
        }
        return false;
    };
    return fields.every((field, i) => field.split(",").every((part) => validPart(part, i)));
}
/** Canonical FIELD line text preserving every flag (for fix edits). */
function fieldLineText(field) {
    const arg = field.type.toUpperCase() === "CHOICE" && field.choices && field.choices.length > 0
        ? ` "${field.choices.join(",")}"`
        : field.type.toUpperCase() === "RELATION" && field.relation !== undefined
            ? ` "${field.relation}"`
            : "";
    const flags = `${field.private ? " PRIVATE" : ""}${field.encrypted ? " ENCRYPTED" : ""}${field.perUser ? " PERUSER" : ""}${field.required ? " REQUIRED" : ""}` +
        (field.onDelete ? ` ONDELETE ${field.onDelete}` : "");
    return `FIELD "${field.name}" ${field.type.toUpperCase()}${arg}${flags}`;
}
/**
 * A URL is acceptable when it is relative (starts with /, ./, ../, #,
 * or carries no scheme at all) or uses http:, https:, mailto: or tel:.
 * Anything else — javascript:, data:text/html, vbscript:, ... — is
 * rejected. Whitespace and control characters are stripped before the
 * scheme check so obfuscations like " java\tscript:" cannot slip past.
 */
function isValidUrl(raw) {
    const cleaned = raw.replace(/[\u0000-\u0020\u007f]/g, "");
    if (cleaned === "")
        return false;
    const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(cleaned);
    if (schemeMatch === null)
        return true; // relative reference, no scheme
    const scheme = schemeMatch[1].toLowerCase();
    return ALLOWED_URL_SCHEMES.has(scheme);
}
class Analyzer {
    diagnostics = [];
    registry;
    /** Repository visibility recorded by `kelik db create` (kelik.json "data"). */
    dataRepos;
    pageHasForm = false;
    page = null;
    /** A STYLE rule property for an element tag, when the page has one. */
    styleRuleProp(tag, name) {
        const rule = this.page?.style?.rules.find((r) => r.selector.toUpperCase() === tag);
        return rule ? getProp(rule.props, name) : undefined;
    }
    constructor(registry, options = {}) {
        this.registry = registry;
        this.dataRepos = options.dataRepos;
        // Registry validation problems (KL3017: bad plugin shapes,
        // duplicate commands) are compile diagnostics too.
        if (registry)
            this.diagnostics.push(...registry.diagnostics);
    }
    reportError(code, message, span, fix) {
        const diagnostic = error(code, message, span);
        if (fix !== undefined)
            diagnostic.fix = fix;
        this.diagnostics.push(diagnostic);
    }
    reportWarning(code, message, span) {
        this.diagnostics.push(warning(code, message, span));
    }
    analyzePage(page) {
        this.page = page;
        this.usedClasses = new Set();
        this.checkHead(page);
        this.checkStyle(page);
        this.checkStyles(page);
        this.checkBody(page);
        this.checkUnusedClasses(page);
        this.checkData(page);
        this.checkBusiness(page);
        this.checkInteractions(page);
        this.checkFonts(page);
        this.checkAccessibility(page);
        this.checkUnresolvedTokens(page);
    }
    /**
     * Accessibility checks (spec 3.6): KL3014 missing ALT (error),
     * KL3050 heading order, KL3051 contrast, KL3052 tap targets,
     * KL3053 landmarks, KL3054 accessible names — computed by
     * a11y.ts so `kelik a11y` and the compiler agree.
     */
    checkAccessibility(page) {
        const ast = {
            kind: "Program",
            specVersion: "",
            declaredVersion: null,
            page,
            span: page.span,
        };
        this.diagnostics.push(...a11yIssues(ast));
    }
    /** Class names applied somewhere on the page (spec 3.4). */
    usedClasses = new Set();
    /** Validate the STYLES class library (spec 3.4): names, duplicates, EXTENDS, prop values. */
    checkStyles(page) {
        const styles = page.styles;
        if (styles === null)
            return;
        const byName = new Map();
        for (const def of styles.classes) {
            if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(def.name)) {
                this.reportError("KL3045", `Invalid class name "${def.name}": class names start with a letter and use letters, digits, "-" and "_"`, def.nameSpan);
            }
            if (byName.has(def.name)) {
                this.reportError("KL3045", `Duplicate CLASS "${def.name}": each class name may be defined once per STYLES block`, def.nameSpan);
            }
            else {
                byName.set(def.name, def);
            }
        }
        const checkClassProps = (props, context) => {
            this.checkUnknownProps(props, STYLE_PROPS, context);
            this.checkDuplicateProps(props, context);
            this.checkValueKinds(props, STYLE_PROP_SPECS, context);
            this.checkStyleValues(props);
            this.checkLayoutStyleProps(props, context, null);
            const nested = getProp(props, "CLASS");
            if (nested !== undefined) {
                this.reportError("KL3010", `CLASS inside ${context}: classes compose with EXTENDS "base" on the CLASS line, not a nested CLASS prop`, nested.span);
            }
        };
        for (const def of styles.classes) {
            checkClassProps(def.props, `CLASS "${def.name}"`);
            for (const [variant, node] of Object.entries(def.variants)) {
                if (node)
                    checkClassProps(node.props, `CLASS "${def.name}" ${variant.toUpperCase()}`);
            }
            if (def.extends !== undefined) {
                if (!byName.has(def.extends)) {
                    const closest = closestMatch(def.extends, [...byName.keys()]);
                    this.reportError("KL3044", `CLASS "${def.name}" EXTENDS unknown class "${def.extends}"${closest ? `: did you mean "${closest}"?` : ""}`, def.nameSpan, closest
                        ? {
                            description: `Change EXTENDS to "${closest}"`,
                            edits: [
                                {
                                    line: def.nameSpan.line,
                                    column: def.nameSpan.endColumn,
                                    endLine: def.nameSpan.endLine,
                                    endColumn: def.nameSpan.endColumn + ` EXTENDS "${def.extends}"`.length,
                                    newText: ` EXTENDS "${closest}"`,
                                },
                            ],
                        }
                        : undefined);
                }
                else {
                    // Cycle check: walk the chain.
                    const seen = new Set([def.name]);
                    let cursor = def.extends;
                    while (cursor !== undefined) {
                        if (seen.has(cursor)) {
                            this.reportError("KL3044", `CLASS "${def.name}" has a cyclic EXTENDS chain (${[...seen, cursor].join(" → ")})`, def.nameSpan);
                            break;
                        }
                        seen.add(cursor);
                        cursor = byName.get(cursor)?.extends;
                    }
                }
            }
        }
    }
    /** Validate CLASS references on an element (spec 3.4): unknown class is KL3043 with a fix. */
    checkClassRefs(props, context) {
        const classProp = getProp(props, "CLASS");
        if (classProp === undefined || typeof classProp.value !== "string")
            return;
        const known = new Map((this.page?.styles?.classes ?? []).map((c) => [c.name, c]));
        const names = classProp.value.split(/\s+/).filter(Boolean);
        const fixed = [];
        let changed = false;
        for (const name of names) {
            if (known.has(name)) {
                this.usedClasses.add(name);
                fixed.push(name);
            }
            else {
                const closest = closestMatch(name, [...known.keys()]);
                this.reportError("KL3043", `Unknown class "${name}" on ${context}${closest ? `: did you mean "${closest}"?` : ": no STYLES block defines it"}`, classProp.valueSpan ?? classProp.span, closest
                    ? {
                        description: `Change CLASS to "${[...fixed, closest, ...names.slice(names.indexOf(name) + 1)].join(" ")}"`,
                        edits: [
                            {
                                line: (classProp.valueSpan ?? classProp.span).line,
                                column: (classProp.valueSpan ?? classProp.span).column,
                                endLine: (classProp.valueSpan ?? classProp.span).endLine,
                                endColumn: (classProp.valueSpan ?? classProp.span).endColumn,
                                newText: `"${[...fixed, closest, ...names.slice(names.indexOf(name) + 1)].join(" ")}"`,
                            },
                        ],
                    }
                    : undefined);
                if (closest) {
                    fixed.push(closest);
                    changed = true;
                }
            }
        }
        void changed;
    }
    /** KL3046: page-defined classes never applied (project/layout classes are shared, so they never warn). */
    checkUnusedClasses(page) {
        const styles = page.styles;
        if (styles === null)
            return;
        for (const def of styles.classes) {
            const ownFile = def.span.file === undefined || def.span.file === page.span.file;
            if (ownFile && !this.usedClasses.has(def.name)) {
                this.reportWarning("KL3046", `CLASS "${def.name}" is defined but never applied on this page: apply it with CLASS "${def.name}" or remove it`, def.nameSpan);
            }
        }
    }
    /**
     * KL3056 backstop: expansion resolves TOKEN references before
     * analysis; a token prop still carrying an empty value here was
     * never resolved (direct analyze() call, or a token the expansion
     * phase already reported).
     */
    /**
     * Safe Interactions validation (spec 3.6, KL3047–KL3049): element
     * ids are unique and well-formed, ONCLICK verbs and targets
     * resolve, REVEAL/SHOWIF/COUNTDOWN/OPENHOURS specs parse, and
     * widgets are structurally sound. The inventory comes from
     * interactions/model.ts — the same source codegen uses.
     */
    checkInteractions(page) {
        const ast = {
            kind: "Program",
            specVersion: "",
            declaredVersion: null,
            page,
            span: page.span,
        };
        const inv = interactionInventory(ast);
        const byId = new Map();
        for (const decl of inv.ids) {
            if (!isValidId(decl.id)) {
                this.reportError("KL3048", `Invalid element ID "${decl.id}": ids start with a letter and use letters, digits, "-" and "_"`, decl.span);
                continue;
            }
            const existing = byId.get(decl.id);
            if (existing) {
                this.reportError("KL3047", `Duplicate element ID "${decl.id}": ids must be unique per page (first declared on line ${existing.span.line})`, decl.span, {
                    description: `Rename this ID to "${decl.id}-2"`,
                    edits: [
                        {
                            line: decl.span.line,
                            column: decl.span.column,
                            endLine: decl.span.endLine,
                            endColumn: decl.span.endColumn,
                            newText: `ID "${decl.id}-2"`,
                        },
                    ],
                });
            }
            else {
                byId.set(decl.id, decl);
            }
        }
        const referenced = new Set();
        // Anchor links (URL "#details") reference ids too.
        walkBody(page.body?.children ?? [], (node) => {
            if (node.kind === "Link") {
                const url = getProp(node.props, "URL");
                if (url && typeof url.value === "string" && url.value.startsWith("#")) {
                    referenced.add(url.value.slice(1));
                }
            }
        });
        const checkNode = (node, inForm, formFields) => {
            const props = node.kind === "Container" || node.kind === "Form"
                ? node.props ?? []
                : "props" in node
                    ? node.props
                    : [];
            const onclick = getProp(props, "ONCLICK");
            if (onclick !== undefined) {
                if (node.kind !== "Button") {
                    this.reportError("KL3048", `ONCLICK belongs on a BUTTON, not ${node.kind.toUpperCase()}: use a BUTTON for interactions (links navigate)`, onclick.span);
                }
                else {
                    const actionProp = getProp(props, "ACTION");
                    if (actionProp !== undefined) {
                        this.reportError("KL3048", `BUTTON has both ACTION and ONCLICK: keep one — ACTION for OPEN_CONTACT/SUBMIT_FORM, ONCLICK for spec 3.6 interactions`, onclick.span);
                    }
                    const raw = typeof onclick.value === "string" ? onclick.value : "";
                    const action = parseClickAction(raw);
                    if (action === null) {
                        this.reportError("KL3048", `Invalid ONCLICK "${raw}": expected "TOGGLE <id>", "SHOW <id>", "HIDE <id>", "OPEN <id>", "CLOSE <id>", "COPY <text>" or "SHARE"`, onclick.valueSpan ?? onclick.span, {
                            description: 'Use ONCLICK "TOGGLE <id>" with the ID of the element to show or hide',
                            edits: [
                                {
                                    line: (onclick.valueSpan ?? onclick.span).line,
                                    column: (onclick.valueSpan ?? onclick.span).column,
                                    endLine: (onclick.valueSpan ?? onclick.span).endLine,
                                    endColumn: (onclick.valueSpan ?? onclick.span).endColumn,
                                    newText: '"TOGGLE details"',
                                },
                            ],
                        });
                    }
                    else if (ID_VERBS.has(action.verb)) {
                        referenced.add(action.arg);
                        const target = byId.get(action.arg);
                        if (target === undefined) {
                            const closest = closestMatch(action.arg, [...byId.keys()]);
                            this.reportError("KL3047", `ONCLICK ${action.verb} "${action.arg}" has no target: no element declares ID "${action.arg}"`, onclick.valueSpan ?? onclick.span, closest === null
                                ? {
                                    description: `Add ID "${action.arg}" to the element this button controls`,
                                    edits: [],
                                }
                                : {
                                    description: `Change the target to "${closest}"`,
                                    edits: [
                                        {
                                            line: (onclick.valueSpan ?? onclick.span).line,
                                            column: (onclick.valueSpan ?? onclick.span).column,
                                            endLine: (onclick.valueSpan ?? onclick.span).endLine,
                                            endColumn: (onclick.valueSpan ?? onclick.span).endColumn,
                                            newText: `"${action.verb} ${closest}"`,
                                        },
                                    ],
                                });
                        }
                        else if ((action.verb === "OPEN" || action.verb === "CLOSE") &&
                            target.kind !== "modal") {
                            this.reportError("KL3047", `ONCLICK ${action.verb} "${action.arg}" targets a ${target.kind}, not a MODAL: ${action.verb} only works on MODAL dialogs (use TOGGLE for panels)`, onclick.valueSpan ?? onclick.span);
                        }
                        else if ((action.verb === "TOGGLE" || action.verb === "SHOW" || action.verb === "HIDE") &&
                            target.kind === "modal") {
                            this.reportError("KL3047", `ONCLICK ${action.verb} "${action.arg}" targets a MODAL: dialogs open with OPEN and close with CLOSE`, onclick.valueSpan ?? onclick.span);
                        }
                    }
                }
            }
            const reveal = getProp(props, "REVEAL");
            if (reveal !== undefined) {
                const value = typeof reveal.value === "string" ? reveal.value.trim().toLowerCase() : "";
                if (!REVEAL_KINDS.includes(value)) {
                    const closest = closestMatch(value, [...REVEAL_KINDS]) ?? "fade";
                    this.reportError("KL3048", `Invalid REVEAL "${String(reveal.value)}": expected "fade", "slide" or "zoom"`, reveal.valueSpan ?? reveal.span, {
                        description: `Change REVEAL to "${closest}"`,
                        edits: [
                            {
                                line: (reveal.valueSpan ?? reveal.span).line,
                                column: (reveal.valueSpan ?? reveal.span).column,
                                endLine: (reveal.valueSpan ?? reveal.span).endLine,
                                endColumn: (reveal.valueSpan ?? reveal.span).endColumn,
                                newText: `"${closest}"`,
                            },
                        ],
                    });
                }
            }
            const showif = getProp(props, "SHOWIF");
            if (showif !== undefined) {
                if (!inForm) {
                    this.reportError("KL3048", `SHOWIF outside a FORM: conditional visibility watches a form field, so it belongs on an INPUT or container inside a FORM`, showif.span);
                }
                else {
                    const raw = typeof showif.value === "string" ? showif.value : "";
                    const cond = parseShowIf(raw);
                    if (cond === null) {
                        this.reportError("KL3048", `Invalid SHOWIF "${raw}": expected "<field> EQUALS <value>", "<field> NOTEQUALS <value>", "<field> EMPTY" or "<field> NOTEMPTY"`, showif.valueSpan ?? showif.span);
                    }
                    else if (!formFields.has(fieldSlug(cond.field))) {
                        const closest = closestMatch(fieldSlug(cond.field), [...formFields]);
                        this.reportError("KL3047", `SHOWIF watches field "${cond.field}", which is not an INPUT NAME in this FORM`, showif.valueSpan ?? showif.span, closest === null
                            ? undefined
                            : {
                                description: `Watch "${closest}" instead`,
                                edits: [
                                    {
                                        line: (showif.valueSpan ?? showif.span).line,
                                        column: (showif.valueSpan ?? showif.span).column,
                                        endLine: (showif.valueSpan ?? showif.span).endLine,
                                        endColumn: (showif.valueSpan ?? showif.span).endColumn,
                                        newText: `"${closest} ${cond.op}${cond.value ? ` ${cond.value}` : ""}"`,
                                    },
                                ],
                            });
                    }
                }
            }
            if (node.kind === "Playground") {
                // Spec 3.9 PLAYGROUND validation (KL3076).
                if (node.presets.length === 0) {
                    this.reportError("KL3076", `PLAYGROUND has no PRESET blocks: add at least one PRESET "Label" block with a CODE sample`, node.span);
                }
                for (const preset of node.presets) {
                    if (preset.label.trim() === "") {
                        this.reportError("KL3076", `PRESET has an empty label: name the preset, e.g. PRESET "Hello page"`, preset.labelSpan ?? preset.span);
                    }
                    if (preset.code.trim() === "") {
                        this.reportError("KL3076", `PRESET "${preset.label}" has no CODE: add a CODE block with Kelik source`, preset.span);
                    }
                }
                const compiler = getProp(node.props, "COMPILER");
                if (compiler === undefined) {
                    this.reportError("KL3076", `PLAYGROUND has no COMPILER bundle: add COMPILER "kelik-compiler.js" (the in-browser compiler bundle URL)`, node.span, {
                        description: 'Add COMPILER "kelik-compiler.js"',
                        edits: [{ line: node.span.line + 1, column: 5, endLine: node.span.line + 1, endColumn: 5, newText: 'COMPILER "kelik-compiler.js"\n    ' }],
                    });
                }
                else if (typeof compiler.value !== "string" || !isValidUrl(compiler.value.trim())) {
                    this.reportError("KL3076", `Invalid COMPILER "${String(compiler.value)}": use a relative bundle path such as "kelik-compiler.js" or an https URL`, compiler.span);
                }
                const height = getProp(node.props, "HEIGHT");
                if (height !== undefined && (typeof height.value !== "string" || !/^[0-9]+px$/.test(height.value.trim()))) {
                    this.reportError("KL3076", `Invalid HEIGHT "${String(height.value)}": expected a px height such as "420px"`, height.span);
                }
            }
            if (node.kind === "Tabs") {
                if (node.tabs.length === 0) {
                    this.reportError("KL3048", `TABS has no TAB panels: add at least one TAB "Label" block`, node.span);
                }
                const active = getProp(node.props, "ACTIVE");
                if (active !== undefined) {
                    const n = typeof active.value === "string" ? parseInt(active.value, 10) : NaN;
                    if (!Number.isInteger(n) || n < 1 || n > node.tabs.length) {
                        this.reportError("KL3048", `TABS ACTIVE "${String(active.value)}" is out of range: this TABS has ${node.tabs.length} tab(s), ACTIVE is 1-based`, active.valueSpan ?? active.span);
                    }
                }
                for (const tab of node.tabs) {
                    if (tab.label.trim() === "") {
                        this.reportError("KL3048", `TAB has an empty label: every tab needs a label for its tab button`, tab.labelSpan ?? tab.span);
                    }
                }
            }
            if (node.kind === "Accordion") {
                if (node.items.length === 0) {
                    this.reportError("KL3048", `ACCORDION has no ITEM panels: add at least one ITEM "Title" block`, node.span);
                }
                const open = getProp(node.props, "OPEN");
                if (open !== undefined) {
                    const n = typeof open.value === "string" ? parseInt(open.value, 10) : NaN;
                    if (!Number.isInteger(n) || n < 1 || n > node.items.length) {
                        this.reportError("KL3048", `ACCORDION OPEN "${String(open.value)}" is out of range: this ACCORDION has ${node.items.length} item(s), OPEN is 1-based`, open.valueSpan ?? open.span);
                    }
                }
                for (const item of node.items) {
                    if (item.title.trim() === "") {
                        this.reportError("KL3048", `ACCORDION ITEM has an empty title: every item needs a title for its header button`, item.titleSpan ?? item.span);
                    }
                }
            }
            if (node.kind === "Countdown") {
                if (parseCountdownTarget(node.target) === null) {
                    this.reportError("KL3048", `Invalid COUNTDOWN target "${node.target}": expected an ISO date or datetime such as "2027-01-01" or "2027-01-01T09:00"`, node.targetSpan ?? node.span, {
                        description: 'Use an ISO target such as "2027-01-01T09:00"',
                        edits: [
                            {
                                line: (node.targetSpan ?? node.span).line,
                                column: (node.targetSpan ?? node.span).column,
                                endLine: (node.targetSpan ?? node.span).endLine,
                                endColumn: (node.targetSpan ?? node.span).endColumn,
                                newText: '"2027-01-01T09:00"',
                            },
                        ],
                    });
                }
                this.checkUnknownProps(node.props, new Set(["LABEL", "DONE", "CLASS"]), "COUNTDOWN");
            }
            if (node.kind === "OpenHours") {
                this.checkUnknownProps(node.props, new Set(["HOURS", "OPEN", "CLOSED", "CLASS"]), "OPENHOURS");
                const hours = getProp(node.props, "HOURS");
                if (hours === undefined) {
                    this.reportError("KL3048", `OPENHOURS is missing HOURS: add HOURS "Mo-Fr 09:00-17:00; Su closed"`, node.span, missingPropFix(node.span, "HOURS", "OPENHOURS"));
                }
                else if (typeof hours.value !== "string" || parseHours(hours.value) === null) {
                    this.reportError("KL3048", `Invalid HOURS "${String(hours.value)}": expected segments like "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed" (days Mo/Tu/We/Th/Fr/Sa/Su, 24-hour times)`, hours.valueSpan ?? hours.span);
                }
            }
            if (node.kind === "Modal") {
                this.checkUnknownProps(node.props, new Set([...STYLE_PROPS, "TITLE", "CLOSE"]), "MODAL");
            }
        };
        const visit = (nodes, inForm, formFields) => {
            for (const node of nodes) {
                if (node.kind === "Form") {
                    const fields = new Set();
                    walkBody(node.children, (child) => {
                        if (child.kind === "Input") {
                            const name = getProp(child.props, "NAME");
                            if (name && typeof name.value === "string")
                                fields.add(fieldSlug(name.value));
                        }
                    });
                    checkNode(node, inForm, formFields);
                    visit(node.children, true, fields);
                    continue;
                }
                checkNode(node, inForm, formFields);
                if (node.kind === "Container" || node.kind === "Plugin" || node.kind === "Modal") {
                    visit(node.children, inForm, formFields);
                }
                else if (node.kind === "Tabs") {
                    for (const tab of node.tabs)
                        visit(tab.children, inForm, formFields);
                }
                else if (node.kind === "Accordion") {
                    for (const item of node.items)
                        visit(item.children, inForm, formFields);
                }
            }
        };
        visit(page.body?.children ?? [], false, new Set());
        for (const decl of inv.ids) {
            if (!referenced.has(decl.id)) {
                this.reportWarning("KL3049", decl.kind === "modal"
                    ? `MODAL "${decl.id}" is never opened: add a BUTTON with ONCLICK "OPEN ${decl.id}"`
                    : `Element ID "${decl.id}" is never referenced: no ONCLICK or anchor link uses it`, decl.span);
            }
        }
    }
    /** FONT declarations (spec 3.6, KL3055). */
    checkFonts(page) {
        for (const font of page.fonts) {
            this.checkUnknownProps(font.props, new Set(["SOURCE", "WEIGHT", "STYLE", "DISPLAY"]), "FONT");
            this.checkDuplicateProps(font.props, "FONT");
            const source = getProp(font.props, "SOURCE");
            if (source === undefined) {
                this.reportError("KL3055", `FONT "${font.family}" is missing SOURCE: add SOURCE "fonts/${font.family.toLowerCase().replace(/\s+/g, "-")}.woff2" or SOURCE "google:${font.family}"`, font.span, missingPropFix(font.span, "SOURCE", "FONT"));
                continue;
            }
            const def = {
                family: font.family,
                source: typeof source.value === "string" ? source.value : "",
                weight: (() => {
                    const w = getProp(font.props, "WEIGHT");
                    return w && typeof w.value === "string" ? w.value : undefined;
                })(),
                style: (() => {
                    const s = getProp(font.props, "STYLE");
                    return s && typeof s.value === "string" ? s.value : undefined;
                })(),
                display: (() => {
                    const d = getProp(font.props, "DISPLAY");
                    return d && typeof d.value === "string" ? d.value : undefined;
                })(),
            };
            const problem = validateFontDef(def);
            if (problem !== null) {
                this.reportError("KL3055", `Invalid FONT "${font.family}": ${problem}`, source.valueSpan ?? font.span);
            }
            const styleProp = getProp(font.props, "STYLE");
            if (styleProp &&
                typeof styleProp.value === "string" &&
                !["normal", "italic"].includes(styleProp.value.trim().toLowerCase())) {
                this.reportError("KL3055", `Invalid FONT STYLE "${styleProp.value}": expected "normal" or "italic"`, styleProp.valueSpan ?? styleProp.span);
            }
        }
    }
    checkUnresolvedTokens(page) {
        const scan = (props) => {
            for (const prop of props ?? []) {
                if (prop.token !== undefined && prop.value === "") {
                    this.reportError("KL3056", `Design token "${prop.token}" for ${prop.name} was not resolved: define it in kelik.json "tokens" and compile through a project build`, prop.valueSpan ?? prop.span);
                }
            }
        };
        scan(page.head?.props);
        scan(page.style?.props);
        for (const rule of page.style?.rules ?? [])
            scan(rule.props);
        scan(page.business?.props);
        scan(page.account?.props);
        for (const table of page.data)
            scan(table.props);
        walkBody(page.body?.children ?? [], (node) => {
            if ("props" in node)
                scan(node.props);
        });
    }
    // ------------------------------------------------------------------
    // Shared prop checks
    // ------------------------------------------------------------------
    checkUnknownProps(props, known, context) {
        for (const prop of props) {
            if (!known.has(prop.name)) {
                this.reportWarning("KL3006", `Unknown property ${prop.name} in ${context}`, prop.span);
            }
        }
    }
    checkDuplicateProps(props, context) {
        const seen = new Set();
        for (const prop of props) {
            if (seen.has(prop.name)) {
                this.reportWarning("KL3007", `Duplicate property ${prop.name} in ${context}: the first value wins`, prop.span);
            }
            else {
                seen.add(prop.name);
            }
        }
    }
    checkUrlProp(prop, context) {
        if (prop === undefined)
            return;
        if (typeof prop.value !== "string" || !isValidUrl(prop.value)) {
            // A javascript: URL gets a mechanical fix: point it at "#".
            const cleaned = typeof prop.value === "string" ? prop.value.replace(/[\u0000-\u0020\u007f]/g, "") : "";
            const fix = /^javascript:/i.test(cleaned)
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
            this.reportError("KL3003", `Invalid URL in ${context} ${prop.name}: only http:, https:, mailto:, tel: or relative URLs are allowed`, prop.span, fix);
        }
    }
    // ------------------------------------------------------------------
    // HEAD / STYLE
    // ------------------------------------------------------------------
    checkHead(page) {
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
            this.reportError("KL3021", `Invalid BUDGET "${budget.value}": expected a size such as "20KB", "1500B" or "1.5MB" (decimal units: 1KB = 1000 bytes; KiB/MiB are binary)`, budget.span, {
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
            });
        }
        const targetProp = getProp(head.props, "TARGET");
        if (targetProp !== undefined &&
            typeof targetProp.value === "string" &&
            !TARGETS.includes(targetProp.value.trim().toLowerCase())) {
            const closest = closestMatch(targetProp.value.trim().toLowerCase(), TARGETS) ?? "html";
            this.reportError("KL3024", `Invalid TARGET "${targetProp.value}": expected "html" or "canvas" (the CLI --target flag overrides TARGET; with neither, the target is "html")`, targetProp.span, {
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
            });
        }
        if (getProp(head.props, "TITLE") === undefined) {
            this.reportWarning("KL3009", "Missing TITLE in HEAD", head.span);
        }
        const analytics = getProp(head.props, "ANALYTICS");
        if (analytics !== undefined &&
            (typeof analytics.value !== "string" || !/^G-[A-Z0-9]{4,}$/i.test(analytics.value.trim()))) {
            this.reportError("KL3042", `Invalid ANALYTICS "${String(analytics.value)}": expected a Google Analytics 4 measurement ID such as "G-ABC123XYZ"`, analytics.span);
        }
        // Spec 3.9: CANONICAL / OGIMAGE must be absolute https URLs.
        for (const name of ["CANONICAL", "OGIMAGE"]) {
            const prop = getProp(head.props, name);
            if (prop !== undefined &&
                (typeof prop.value !== "string" || !/^https:\/\/[^\s"<>]+$/i.test(prop.value.trim()))) {
                this.reportError("KL3042", `Invalid ${name} "${String(prop.value)}": expected an absolute https URL such as "https://example.com/page.html"`, prop.span);
            }
        }
    }
    // ------------------------------------------------------------------
    // BUSINESS (spec 3.5)
    // ------------------------------------------------------------------
    checkBusiness(page) {
        const business = page.business;
        if (business === null)
            return;
        const known = new Set(BUSINESS_PROP_SPECS.map((p) => p.name));
        this.checkUnknownProps(business.props, known, "BUSINESS");
        this.checkDuplicateProps(business.props, "BUSINESS");
        this.checkValueKinds(business.props, BUSINESS_PROP_SPECS, "BUSINESS");
        const name = getProp(business.props, "NAME");
        if (name === undefined || typeof name.value !== "string" || name.value.trim() === "") {
            this.reportError("KL3042", "BUSINESS needs a NAME: schema.org LocalBusiness data without a name is useless to search engines", business.span, {
                description: 'Add NAME "Your Business" to the BUSINESS block',
                edits: [
                    {
                        line: business.span.line,
                        column: business.span.column,
                        endLine: business.span.endLine,
                        endColumn: business.span.endColumn,
                        newText: 'BUSINESS\n    NAME "Your Business"',
                    },
                ],
            });
        }
        const type = getProp(business.props, "TYPE");
        if (type !== undefined &&
            (typeof type.value !== "string" || !BUSINESS_TYPES.includes(type.value.trim()))) {
            const closest = typeof type.value === "string"
                ? (closestMatch(type.value.trim(), BUSINESS_TYPES) ?? "LocalBusiness")
                : "LocalBusiness";
            this.reportError("KL3042", `Invalid BUSINESS TYPE "${String(type.value)}": expected a schema.org business type such as "LocalBusiness" or "DrivingSchool"`, type.span, {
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
            });
        }
        const phone = getProp(business.props, "PHONE");
        if (phone !== undefined &&
            (typeof phone.value !== "string" || !/^\+?[0-9][0-9 ()-]{5,}$/.test(phone.value.trim()))) {
            this.reportError("KL3042", `Invalid BUSINESS PHONE "${String(phone.value)}": expected a phone number such as "+447729820644"`, phone.span);
        }
        const email = getProp(business.props, "EMAIL");
        if (email !== undefined &&
            (typeof email.value !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))) {
            this.reportError("KL3042", `Invalid BUSINESS EMAIL "${String(email.value)}": expected an email address`, email.span);
        }
        const hours = getProp(business.props, "HOURS");
        if (hours !== undefined &&
            (typeof hours.value !== "string" ||
                !/^(Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))? \d{2}:\d{2}-\d{2}:\d{2}(, ?(Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))? \d{2}:\d{2}-\d{2}:\d{2})*$/.test(hours.value.trim()))) {
            this.reportError("KL3042", `Invalid BUSINESS HOURS "${String(hours.value)}": expected schema.org shorthand such as "Mo-Fr 08:00-20:00"`, hours.span);
        }
        this.checkUrlProp(getProp(business.props, "URL"), "BUSINESS");
    }
    // ------------------------------------------------------------------
    // FORM delivery (spec 3.5)
    // ------------------------------------------------------------------
    checkForm(node) {
        const props = node.props ?? [];
        const known = new Set([
            ...FORM_PROP_SPECS.map((p) => p.name),
            ...STYLE_PROP_SPECS.map((p) => p.name),
        ]);
        this.checkUnknownProps(props, known, "FORM");
        this.checkDuplicateProps(props, "FORM");
        this.checkValueKinds(props, FORM_PROP_SPECS, "FORM");
        const action = getProp(props, "ACTION");
        const key = getProp(props, "KEY");
        let inputCount = 0;
        walkBody(node.children, (child) => {
            if (child.kind === "Input")
                inputCount += 1;
        });
        if (action === undefined) {
            this.reportWarning("KL3041", "FORM has no ACTION: it does not deliver enquiries anywhere. Add ACTION \"web3forms\" (with a KEY) or an https endpoint so submissions reach an inbox", node.span);
            if (key !== undefined) {
                this.reportWarning("KL3041", "KEY without ACTION \"web3forms\" has no effect: add ACTION \"web3forms\" or remove the KEY", key.span);
            }
            return;
        }
        if (typeof action.value !== "string") {
            this.reportError("KL3041", "FORM ACTION must be \"web3forms\" or an https endpoint URL", action.span);
            return;
        }
        const value = action.value.trim();
        const isWeb3Forms = value.toLowerCase() === "web3forms";
        if (!isWeb3Forms) {
            let ok = false;
            try {
                const url = new URL(value);
                ok =
                    url.protocol === "https:" ||
                        (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
            }
            catch {
                ok = false;
            }
            if (!ok) {
                this.reportError("KL3041", `Invalid FORM ACTION "${value}": expected "web3forms" or an https:// endpoint URL (http://localhost is allowed for local testing)`, action.span);
                return;
            }
            if (key !== undefined) {
                this.reportWarning("KL3041", "KEY is only used with ACTION \"web3forms\": this endpoint receives no key", key.span);
            }
        }
        else {
            const keyValue = typeof key?.value === "string" ? key.value.trim() : "";
            if (key === undefined || keyValue === "" || /^(replace|your_|placeholder|changeme)/i.test(keyValue)) {
                this.reportWarning("KL3041", "Web3Forms form has no usable KEY: set KEY \"…\" in the FORM or \"forms.web3formsKey\" in kelik.json — until then the form refuses to send instead of pretending to deliver", (key ?? action).span);
            }
        }
        if (inputCount === 0) {
            this.reportWarning("KL3041", "FORM with ACTION has no INPUT fields: there is nothing to submit", node.span);
        }
    }
    checkStyle(page) {
        const style = page.style;
        if (style === null)
            return;
        this.checkUnknownProps(style.props, STYLE_PROPS, "STYLE");
        this.checkDuplicateProps(style.props, "STYLE");
        this.checkValueKinds(style.props, STYLE_PROP_SPECS, "STYLE");
        this.checkStyleValues(style.props);
        this.checkLayoutStyleProps(style.props, "STYLE", null);
        // Page-level WIDTH sets the content column (spec 3.0 §6.4).
        const width = getProp(style.props, "WIDTH");
        if (width !== undefined && typeof width.value === "string" && parseContentWidth(width.value) === null) {
            this.reportError("KL3026", `Invalid STYLE WIDTH "${width.value}": the page-level WIDTH sets the content column and must be a px value between 480px and 1600px (default 860px)`, width.span, {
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
            });
        }
        for (const rule of style.rules) {
            const selector = rule.selector.toUpperCase();
            if (!STYLE_SELECTORS.has(selector)) {
                this.reportError("KL3001", `Unknown style selector "${rule.selector}": expected an element keyword such as BUTTON, H1 or SECTION`, rule.span);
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
    checkLayoutStyleProps(props, context, owner) {
        const enumCheck = (name, allowed) => {
            const prop = getProp(props, name);
            if (prop === undefined || typeof prop.value !== "string")
                return;
            const value = prop.value.trim().toLowerCase();
            if (!allowed.includes(value)) {
                const closest = closestMatch(value, [...allowed]);
                this.reportError("KL3010", `Invalid ${name} "${prop.value}" in ${context}: expected one of ${allowed.join(", ")}`, prop.span, closest === null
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
                    });
            }
        };
        enumCheck("TRANSFORM", TEXT_TRANSFORMS);
        enumCheck("STICKY", ["true", "false"]);
        enumCheck("VALIGN", ["top", "center", "bottom"]);
        enumCheck("JUSTIFY", ["start", "space-between"]);
        enumCheck("ANCHOR", ["bottom", "top"]);
        enumCheck("MARKER", ["bullet", "check"]);
        enumCheck("WRAP", ["true", "false"]);
        enumCheck("FULL", ["true", "false"]);
        enumCheck("FONTSTYLE", ["italic", "normal"]);
        enumCheck("NOWRAP", ["true", "false"]);
        enumCheck("UNDERLINE", ["true", "false"]);
        enumCheck("ELLIPSIS", ["true", "false"]);
        enumCheck("DISABLED", ["true", "false"]);
        enumCheck("OVERFLOW", ["hidden", "visible"]);
        enumCheck("HIDE", ["small", "mid"]);
        enumCheck("BGSIZE", ["cover", "contain"]);
        // SHADOW (spec 3.4): a preset, or an explicit CSS shadow
        // "x y blur colour" (e.g. "0 10px 28px rgba(226,35,26,0.35)").
        const shadowProp = getProp(props, "SHADOW");
        if (shadowProp !== undefined && typeof shadowProp.value === "string") {
            const sv = shadowProp.value.trim().toLowerCase();
            const explicit = /^-?[0-9.]+(px)?\s+-?[0-9.]+(px)?\s+[0-9.]+(px)?(\s+-?[0-9.]+(px)?)?\s+(#[0-9a-f]{3,8}|rgba?\([0-9.,%\s/]+\)|hsla?\([0-9.,%\s/]+\)|[a-z]+)$/.test(sv);
            if (!SHADOW_PRESETS.includes(sv) && !explicit) {
                this.reportError("KL3010", `Invalid SHADOW "${shadowProp.value}" in ${context}: expected "none", "card", "soft" or an explicit shadow such as "0 10px 28px rgba(0,0,0,0.35)"`, shadowProp.span);
            }
        }
        // Spec 3.4 px-valued layout props (KL3026 when malformed).
        for (const pxName of ["GUTTER", "SPACING", "SLIDEWIDTH", "ICONSIZE", "MINWIDTH", "ANCHOROFFSET", "INSET", "BLUR", "TRACKPAD", "LABELSIZE", "LIFT", "MINHEIGHT", "SIZESMALL", "WIDTHSMALL", "HEIGHTSMALL", "ICONGAP"]) {
            const pxProp = getProp(props, pxName);
            if (pxProp !== undefined && typeof pxProp.value === "string") {
                if (!/^[0-9]+(\.[0-9]+)?px$/i.test(pxProp.value.trim())) {
                    this.reportError("KL3026", `Invalid ${pxName} "${pxProp.value}" in ${context}: expected a px value such as "20px"`, pxProp.span);
                }
            }
        }
        // Spec 3.4 fluid heading sizes: SIZE "clamp(minpx,vw,maxpx)".
        const sizeProp = getProp(props, "SIZE");
        if (sizeProp !== undefined && typeof sizeProp.value === "string" && /^clamp\(/i.test(sizeProp.value.trim())) {
            if (!/^clamp\(\s*[0-9.]+px\s*,\s*[0-9.]+vw\s*,\s*[0-9.]+px\s*\)$/i.test(sizeProp.value.trim())) {
                this.reportError("KL3026", `Invalid SIZE "${sizeProp.value}" in ${context}: expected "clamp(minpx,vw,maxpx)" such as "clamp(41.6px,7vw,76.8px)"`, sizeProp.span);
            }
        }
        const sticky = getProp(props, "STICKY");
        if (sticky !== undefined && owner !== null && owner !== "HEADER") {
            this.reportWarning("KL3025", `STICKY in ${context}: only HEADER can stick to the top of the viewport; the property is ignored here`, sticky.span);
        }
        const overlay = getProp(props, "OVERLAY");
        if (overlay !== undefined && typeof overlay.value === "string") {
            const v = overlay.value.trim();
            const ok = /^(dark|light)$/i.test(v) ||
                /^#[0-9a-fA-F]{3,8}$/.test(v) ||
                /^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/i.test(v) ||
                /^[a-zA-Z]+$/.test(v);
            if (!ok) {
                this.reportError("KL3010", `Invalid OVERLAY "${overlay.value}" in ${context}: expected "dark", "light" or a CSS colour such as "rgba(1,10,30,0.6)"`, overlay.span);
            }
        }
        const visible = getProp(props, "VISIBLE");
        if (visible !== undefined && typeof visible.value === "string") {
            const n = Number(visible.value.trim());
            if (!Number.isInteger(n) || n < 1 || n > 4) {
                this.reportError("KL3010", `Invalid VISIBLE "${visible.value}" in ${context}: expected "1", "2", "3" or "4" (slides shown at once on wide screens)`, visible.span);
            }
        }
        // Spec 3.4: border shorthands "1px solid|dashed|dotted colour" (KL3010).
        for (const bName of ["BORDER", "BORDERLEFT", "BORDERRIGHT", "BORDERTOP", "BORDERBOTTOM", "BTNBORDER", "TAGBORDER"]) {
            const bProp = getProp(props, bName);
            if (bProp !== undefined && typeof bProp.value === "string") {
                const v = bProp.value.trim();
                if (!/^[0-9.]+px\s+(solid|dashed|dotted)\s+(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s/]+\)|hsla?\([0-9.,%\s/]+\)|[a-zA-Z]+)$/.test(v)) {
                    this.reportError("KL3010", `Invalid ${bName} "${bProp.value}" in ${context}: expected "1px solid #dddddd" (width, style solid | dashed | dotted, colour)`, bProp.span);
                }
            }
        }
        // Spec 3.4: per-corner RADIUS "24px 24px 0px 0px" (KL3026).
        const radiusProp = getProp(props, "RADIUS");
        if (radiusProp !== undefined && typeof radiusProp.value === "string" && /\s/.test(radiusProp.value.trim())) {
            const parts = radiusProp.value.trim().split(/\s+/);
            if (!(parts.length === 4 && parts.every((p) => isSize(p)))) {
                this.reportError("KL3026", `Invalid RADIUS "${radiusProp.value}" in ${context}: expected one size such as "16px" or four per-corner sizes such as "24px 24px 0px 0px" (top-left top-right bottom-right bottom-left)`, radiusProp.span);
            }
        }
        for (const posName of ["POSITIONMID", "POSITIONSMALL"]) {
            const pmProp = getProp(props, posName);
            if (pmProp !== undefined && typeof pmProp.value === "string" && !/^[0-9.]+%\s+[0-9.]+%$/.test(pmProp.value.trim())) {
                this.reportError("KL3026", `Invalid ${posName} "${pmProp.value}" in ${context}: expected percentages such as "50% 58%"`, pmProp.span);
            }
        }
        // Spec 3.4: BGPOSITION percentages (KL3026).
        const bgPosProp = getProp(props, "BGPOSITION");
        if (bgPosProp !== undefined && typeof bgPosProp.value === "string") {
            const v = bgPosProp.value.trim();
            if (!(/^[0-9.]+%\s+[0-9.]+%$/.test(v) || /^(top|center|bottom)$/i.test(v))) {
                this.reportError("KL3026", `Invalid BGPOSITION "${bgPosProp.value}" in ${context}: expected percentages such as "50% 30%" or "top", "center", "bottom"`, bgPosProp.span);
            }
        }
        // Spec 3.4: PADDINGSMALL spacing parts (KL3026).
        const padSmallProp = getProp(props, "PADDINGSMALL");
        if (padSmallProp !== undefined && typeof padSmallProp.value === "string") {
            const parts = padSmallProp.value.trim().split(/\s+/);
            if (!(parts.length >= 1 && parts.length <= 4 && parts.every((p) => isSize(p)))) {
                this.reportError("KL3026", `Invalid PADDINGSMALL "${padSmallProp.value}" in ${context}: expected 1-4 sizes such as "14px" or "10px 20px"`, padSmallProp.span);
            }
        }
        for (const name of ["LETTERSPACING", "MARGINTOP", "MARGINBOTTOM", "MARGINLEFT", "MARGINRIGHT"]) {
            const prop = getProp(props, name);
            if (prop !== undefined && typeof prop.value === "string" && !isSize(prop.value, { negative: name !== "LETTERSPACING" })) {
                this.reportError("KL3026", `Invalid ${name} "${prop.value}" in ${context}: expected a size such as "2px" or "0.18em"`, prop.span, {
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
                });
            }
        }
        this.checkUrlProp(getProp(props, "BACKGROUNDIMAGE"), context);
    }
    /** KL3019: style values must not break out of their declaration. */
    checkStyleValues(props) {
        for (const prop of props) {
            if (typeof prop.value !== "string")
                continue;
            const value = prop.value;
            if (/[<>{};]/.test(value) || /url\s*\(/i.test(value) || /expression\s*\(/i.test(value)) {
                this.reportError("KL3019", `Invalid style value for ${prop.name}: values must not contain < > { } ; url( or expression(`, prop.span);
            }
        }
    }
    /** KL3010: a property given the wrong value kind (string vs boolean). */
    checkValueKinds(props, specs, context) {
        const byName = new Map(specs.map((s) => [s.name, s]));
        for (const prop of props) {
            const spec = byName.get(prop.name);
            if (spec === undefined)
                continue;
            const isBool = typeof prop.value === "boolean";
            if ((spec.type === "boolean") !== isBool) {
                this.reportError("KL3010", `Property ${prop.name} in ${context} expects a ${spec.type} value`, prop.span);
            }
        }
    }
    // ------------------------------------------------------------------
    // BODY
    // ------------------------------------------------------------------
    checkBody(page) {
        const body = page.body;
        if (body === null) {
            this.reportError("KL3012", "Missing BODY block: a page must have a BODY", page.span);
            return;
        }
        if (body.children.length === 0) {
            this.reportWarning("KL3012", "Empty BODY block: the page renders no content", body.span);
        }
        const inputIds = new Map(); // slugified id -> first NAME prop
        this.pageHasForm = false;
        walkBody(body.children, (node) => {
            if (node.kind === "Form")
                this.pageHasForm = true;
        });
        this.walkNodes(body.children, { inList: false, inForm: false, inRow: false, inTable: false, inSidebar: false, inCarousel: false, topLevel: true }, inputIds);
    }
    // ------------------------------------------------------------------
    // Kelik Data (spec 3.3): ACCOUNT / DATA / DATATABLE / DATAFORM
    // ------------------------------------------------------------------
    /** GitHub token shapes that must never appear in source (KL3030). */
    static TOKEN_RE = /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}/;
    /**
     * Supabase secret shapes (KL3030, spec 3.7): sb_secret_ keys and
     * service_role JWTs bypass row-level security and must never be
     * compiled into a page. The anon key (role "anon") is public by
     * design and is allowed in an ANONKEY prop only.
     */
    static SUPABASE_SECRET_RE = /\bsb_secret_[A-Za-z0-9_-]{10,}\b/;
    static JWT_RE = /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/;
    /** The `role` claim of a JWT payload, or null when undecodable. */
    static jwtRole(value) {
        const match = Analyzer.JWT_RE.exec(value);
        if (!match)
            return null;
        try {
            const payload = match[0].split(".")[1];
            const json = __kelikB64Utf8(payload);
            const parsed = JSON.parse(json);
            return typeof parsed.role === "string" ? parsed.role : null;
        }
        catch {
            return null;
        }
    }
    /**
     * KL3030: a token-like string or a TOKEN property anywhere in the
     * source is a hard error. Tokens are entered at runtime on the
     * generated sign-in bar and stored only in the visitor's browser,
     * encrypted; a token in source would be published with the page.
     */
    scanForSecrets(page) {
        const scanValue = (value, span, valueSpan) => {
            if (Analyzer.SUPABASE_SECRET_RE.test(value) || Analyzer.jwtRole(value) === "service_role") {
                this.reportError("KL3030", "This looks like a Supabase secret (service-role) key. Secret keys bypass row-level security and must never appear in Kelik source — they would be published with the page and give every visitor full database access. Use the anon (public) key in ANONKEY instead, and rotate this secret key in the Supabase dashboard now: it must be treated as exposed.", valueSpan ?? span, valueSpan === undefined
                    ? undefined
                    : {
                        description: "Replace the secret key with a placeholder (then rotate the real key in Supabase)",
                        edits: [
                            {
                                line: valueSpan.line,
                                column: valueSpan.column,
                                endLine: valueSpan.endLine,
                                endColumn: valueSpan.endColumn,
                                newText: '"YOUR_ANON_KEY"',
                            },
                        ],
                    });
                return;
            }
            if (!Analyzer.TOKEN_RE.test(value))
                return;
            this.reportError("KL3030", "This looks like a GitHub token. Tokens must never appear in Kelik source — they would be published with the page. Enter the token at runtime on the sign-in bar instead, and revoke this token on GitHub now: it must be treated as exposed.", valueSpan ?? span, valueSpan === undefined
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
                });
        };
        const scanProps = (props) => {
            for (const prop of props) {
                if (prop.name === "TOKEN") {
                    this.reportError("KL3030", "A TOKEN property would publish a credential with the page. Remove it — GitHub tokens are entered at runtime on the sign-in bar and stored only in the visitor's browser, encrypted with their password.", prop.span, {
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
                    });
                    continue;
                }
                if (typeof prop.value === "string")
                    scanValue(prop.value, prop.span, prop.valueSpan);
            }
        };
        scanProps(page.head?.props ?? []);
        scanProps(page.style?.props ?? []);
        for (const rule of page.style?.rules ?? [])
            scanProps(rule.props);
        scanProps(page.account?.props ?? []);
        for (const table of page.data) {
            scanProps(table.props);
            if (table.repo !== null)
                scanValue(table.repo, table.span, table.repoSpan);
            if (table.supabaseUrl !== null)
                scanValue(table.supabaseUrl, table.span, table.supabaseSpan);
        }
        for (const action of page.actions)
            scanProps(action.props);
        for (const payment of page.payments) {
            scanProps(payment.props);
            for (const link of payment.links)
                scanValue(link.url, link.span);
        }
        if (page.script !== null) {
            for (const line of page.script.lines)
                scanValue(line, page.script.span);
        }
        if (page.body !== null) {
            walkBody(page.body.children, (node) => {
                if (node.kind === "Leaf")
                    scanValue(node.text, node.span, node.textSpan);
                if (node.kind === "Form" && node.title !== null)
                    scanValue(node.title, node.span);
                if (node.kind === "Plugin" && node.text !== null)
                    scanValue(node.text, node.span);
                if ("props" in node && node.props)
                    scanProps(node.props);
            });
        }
    }
    /** Effective SUBMIT mode for a DATAFORM: form prop, else table prop, else "direct". */
    effectiveSubmit(view, table) {
        const own = getProp(view.props, "SUBMIT");
        if (own !== undefined && typeof own.value === "string")
            return own.value.trim().toLowerCase();
        const fromTable = table ? getProp(table.props, "SUBMIT") : undefined;
        if (fromTable !== undefined && typeof fromTable.value === "string")
            return fromTable.value.trim().toLowerCase();
        return "direct";
    }
    checkSubmitProp(prop, context) {
        if (prop === undefined)
            return;
        const value = typeof prop.value === "string" ? prop.value.trim().toLowerCase() : "";
        if (SUBMIT_MODES.includes(value))
            return;
        const closest = closestMatch(value, SUBMIT_MODES);
        this.reportError("KL3036", `Invalid SUBMIT "${String(prop.value)}" in ${context}: expected "direct" (write the record, sign-in required), "pr" (GitHub backend: open a Pull Request for the owner to merge) or "queue" (Supabase backend: insert as pending for the owner to approve)`, prop.span, closest === null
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
            });
    }
    checkData(page) {
        this.scanForSecrets(page);
        const tables = page.data;
        const views = [];
        if (page.body !== null) {
            walkBody(page.body.children, (node) => {
                if (node.kind === "DataTable" || node.kind === "DataForm" || node.kind === "DataStats")
                    views.push(node);
            });
        }
        if (tables.length === 0 &&
            views.length === 0 &&
            page.account === null &&
            page.actions.length === 0 &&
            page.payments.length === 0 &&
            page.functions.length === 0 &&
            page.triggers.length === 0 &&
            page.schedules.length === 0 &&
            page.apis.length === 0)
            return;
        // ACCOUNT (KL3035, KL3057 login/backend match).
        let loginMode = null;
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
            }
            else if (typeof login.value !== "string" ||
                !LOGIN_MODES.includes(login.value.trim().toLowerCase())) {
                this.reportError("KL3035", `Invalid LOGIN "${String(login.value)}" in ACCOUNT: supported sign-ins are "github" (GitHub backend), "supabase" (Supabase backend) and "api" (MySQL/PostgreSQL generated-API backends)`, login.span, {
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
                });
            }
            else {
                loginMode = login.value.trim().toLowerCase();
            }
            if (tables.length === 0 && views.length === 0) {
                this.reportWarning("KL3035", "ACCOUNT declares GitHub sign-in but the page has no DATA table: the sign-in bar will never appear", page.account.span);
            }
        }
        // DATA tables (KL3031 schema, KL3032 repo, KL3033 privacy, KL3037 names).
        const byName = new Map();
        for (const table of tables) {
            if (!/^[a-z][a-z0-9-]*$/.test(table.name)) {
                const fixed = slugify(table.name) || "table";
                this.reportError("KL3031", `Invalid DATA table name "${table.name}": table names become file names (data/<table>.json), so use lowercase letters, digits and hyphens, starting with a letter`, table.span, {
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
                });
            }
            if (byName.has(table.name)) {
                this.reportError("KL3031", `Duplicate DATA table "${table.name}": each table name may be declared once`, table.span);
            }
            else {
                byName.set(table.name, table);
            }
            if (table.fields.length === 0) {
                this.reportError("KL3031", `DATA "${table.name}" declares no FIELDs: a table needs at least one FIELD line`, table.span, {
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
                });
            }
            const isSupabase = table.backend === "supabase";
            const isSql = table.backend === "mysql" || table.backend === "postgres";
            if (isSupabase) {
                this.checkSupabaseTable(table);
            }
            else if (isSql) {
                this.checkSqlTable(table);
            }
            else if (table.repo === null) {
                this.reportError("KL3032", `DATA "${table.name}" has no GitHub repository: write DATA "${table.name}" GITHUB "owner/repo" (create one with: kelik db create "${table.name}")`, table.span, {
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
                });
            }
            else if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(table.repo)) {
                this.reportError("KL3032", `Invalid GitHub repository "${table.repo}" in DATA "${table.name}": expected "owner/repo"`, table.repoSpan ?? table.span, table.repoSpan === undefined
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
                    });
            }
            this.checkUnknownProps(table.props, new Set(["GITHUB", "REPO", "SUBMIT", "SEALKEY", "SUPABASE", "ANONKEY", "PUBLIC", "ROLES", "PERMIT", "MYSQL", "POSTGRES"]), `DATA "${table.name}"`);
            // PERMIT repeats by design (one line per operation).
            this.checkDuplicateProps(table.props.filter((p) => p.name !== "PERMIT"), `DATA "${table.name}"`);
            this.checkSubmitProp(getProp(table.props, "SUBMIT"), `DATA "${table.name}"`);
            // SEALKEY pin (KL3056): a compiled-in owner seal public key.
            // The runtime refuses to seal when schema.json publishes a
            // different key, so a swapped key cannot redirect submissions.
            const sealKeyProp = getProp(table.props, "SEALKEY");
            if (sealKeyProp !== undefined) {
                const value = typeof sealKeyProp.value === "string" ? sealKeyProp.value.trim() : "";
                if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) {
                    this.reportError("KL3056", `Invalid SEALKEY in DATA "${table.name}": expected the owner's seal public key as base64 encoding 32 bytes (kelik db sealkey prints it)`, sealKeyProp.span, {
                        description: "Remove the SEALKEY pin (the runtime will trust schema.json instead)",
                        edits: [
                            {
                                line: sealKeyProp.span.line,
                                column: sealKeyProp.span.column,
                                endLine: sealKeyProp.span.endLine,
                                endColumn: sealKeyProp.span.endColumn,
                                newText: "",
                            },
                        ],
                    });
                }
            }
            let visibility = "private";
            const repoProp = getProp(table.props, "REPO");
            if (repoProp !== undefined) {
                const value = typeof repoProp.value === "string" ? repoProp.value.trim().toLowerCase() : "";
                if (REPO_VISIBILITIES.includes(value)) {
                    visibility = value;
                }
                else {
                    const closest = closestMatch(value, REPO_VISIBILITIES);
                    this.reportError("KL3032", `Invalid REPO "${String(repoProp.value)}" in DATA "${table.name}": expected "private" or "public"`, repoProp.span, closest === null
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
                        });
                }
            }
            // kelik.json (written by `kelik db create`) records the
            // repository as it actually exists and wins over the source.
            const recorded = table.repo !== null ? this.dataRepos?.[table.repo] : undefined;
            const effectiveVisibility = recorded ?? visibility;
            const seenFields = new Set();
            for (const field of table.fields) {
                if (!/^[a-z][a-z0-9_]*$/.test(field.name)) {
                    const fixed = slugify(field.name).replace(/-/g, "_") || "field";
                    this.reportError("KL3037", `Invalid FIELD name "${field.name}" in DATA "${table.name}": field names become JSON keys, so use lowercase letters, digits and underscores, starting with a letter`, field.nameSpan ?? field.span, field.nameSpan === undefined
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
                        });
                }
                else if (field.name === "id" ||
                    field.name === "created" ||
                    field.name === "updated" ||
                    field.name === "rev" ||
                    field.name === "deleted" ||
                    field.name === "__proto__" ||
                    field.name === "constructor" ||
                    field.name === "prototype" ||
                    ((isSupabase || isSql) && (field.name === "created_at" || field.name === "updated_at")) ||
                    ((isSupabase || isSql) &&
                        field.name === "status" &&
                        getProp(table.props, "SUBMIT")?.value?.trim().toLowerCase() === "queue")) {
                    this.reportError("KL3037", `FIELD name "${field.name}" in DATA "${table.name}" is reserved: every record already carries id, created, updated, rev and deleted, and prototype keys are unsafe`, field.nameSpan ?? field.span, field.nameSpan === undefined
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
                        });
                }
                if (seenFields.has(field.name)) {
                    this.reportError("KL3031", `Duplicate FIELD "${field.name}" in DATA "${table.name}"`, field.span);
                }
                seenFields.add(field.name);
                if (!FIELD_TYPES.includes(field.type.toUpperCase())) {
                    const closest = closestMatch(field.type.toUpperCase(), FIELD_TYPES);
                    this.reportError("KL3031", `Invalid FIELD type "${field.type}" for "${field.name}" in DATA "${table.name}": allowed types are ${FIELD_TYPES.join(", ")}`, field.span, closest === null
                        ? undefined
                        : {
                            description: `Change the type of "${field.name}" to ${closest}`,
                            edits: [
                                {
                                    line: field.span.line,
                                    column: field.span.column,
                                    endLine: field.span.endLine,
                                    endColumn: field.span.endColumn,
                                    newText: fieldLineText({ ...field, type: closest }),
                                },
                            ],
                        });
                }
                if (field.type.toUpperCase() === "CHOICE" && (field.choices === undefined || field.choices.length === 0)) {
                    this.reportError("KL3031", `CHOICE field "${field.name}" in DATA "${table.name}" has no options: write FIELD "${field.name}" CHOICE "Small,Medium,Large"`, field.span, {
                        description: 'Add options: CHOICE "Option 1,Option 2"',
                        edits: [
                            {
                                line: field.span.line,
                                column: field.span.column,
                                endLine: field.span.endLine,
                                endColumn: field.span.endColumn,
                                newText: fieldLineText({ ...field, choices: ["Option 1", "Option 2"] }),
                            },
                        ],
                    });
                }
                if (field.encrypted && !isSupabase && !isSql) {
                    this.reportWarning("KL3058", `ENCRYPTED on FIELD "${field.name}" in DATA "${table.name}" is redundant on the GitHub backend: PRIVATE fields are already AES-GCM-encrypted there. ENCRYPTED adds client-side encryption on the Supabase and MySQL/PostgreSQL backends.`, field.span);
                }
                // Spec 3.8 field checks (KL3063 relations, KL3064 owner/per-user).
                if (field.type.toUpperCase() === "RELATION" && field.relation === undefined) {
                    this.reportError("KL3063", `RELATION field "${field.name}" in DATA "${table.name}" names no target table: write FIELD "${field.name}" RELATION "customers" naming the DATA table it points to`, field.span);
                }
                if (field.onDelete !== undefined && field.type.toUpperCase() !== "RELATION") {
                    this.reportError("KL3063", `ONDELETE on FIELD "${field.name}" in DATA "${table.name}" only applies to RELATION fields: make it FIELD "${field.name}" RELATION "<table>" ONDELETE ${field.onDelete}, or remove ONDELETE`, field.span);
                }
                if (field.onDelete !== undefined &&
                    !["RESTRICT", "CASCADE", "SETNULL"].includes(field.onDelete.toUpperCase())) {
                    const closest = closestMatch(field.onDelete.toUpperCase(), ["RESTRICT", "CASCADE", "SETNULL"]);
                    this.reportError("KL3063", `ONDELETE "${field.onDelete}" on FIELD "${field.name}" in DATA "${table.name}" is not a delete behaviour: use RESTRICT (default — refuse to delete referenced rows), CASCADE (delete referencing rows too) or SETNULL (clear the link)${closest ? ` — did you mean ${closest}?` : ""}`, field.span, closest
                        ? {
                            description: `Change ONDELETE to ${closest}`,
                            edits: [
                                {
                                    line: field.span.line,
                                    column: field.span.column,
                                    endLine: field.span.endLine,
                                    endColumn: field.span.endColumn,
                                    newText: fieldLineText({ ...field, onDelete: closest }),
                                },
                            ],
                        }
                        : undefined);
                }
                if (field.onDelete === "SETNULL" && field.required) {
                    this.reportError("KL3063", `RELATION field "${field.name}" in DATA "${table.name}" is REQUIRED but ONDELETE SETNULL would null it when the target row is deleted: drop REQUIRED or use ONDELETE RESTRICT`, field.span);
                }
                if (field.owner) {
                    if (!isSupabase && !isSql) {
                        this.reportError("KL3064", `OWNER field "${field.name}" in DATA "${table.name}" needs the Supabase or MySQL/PostgreSQL backend: per-user ownership is enforced server-side (Postgres row-level security, or the generated API's owner checks). The GitHub backend has one shared sign-in, so it cannot isolate rows per user. Switch DATA "${table.name}" to SUPABASE, MYSQL or POSTGRES, or drop OWNER.`, field.span);
                    }
                    if (field.private || field.encrypted) {
                        this.reportError("KL3064", `OWNER field "${field.name}" in DATA "${table.name}" cannot be PRIVATE/ENCRYPTED: row-level security must read the owner id to enforce ownership. Remove PRIVATE/ENCRYPTED from "${field.name}".`, field.span);
                    }
                }
                if (field.perUser) {
                    if (!field.encrypted) {
                        this.reportError("KL3064", `PERUSER on FIELD "${field.name}" in DATA "${table.name}" needs ENCRYPTED: per-user keys only apply to client-side encrypted fields. Write FIELD "${field.name}" ${field.type} PRIVATE ENCRYPTED PERUSER, or remove PERUSER.`, field.span);
                    }
                    if (!isSupabase && !isSql) {
                        this.reportError("KL3064", `PERUSER on FIELD "${field.name}" in DATA "${table.name}" needs the Supabase or MySQL/PostgreSQL backend: per-user keys derive from the signed-in user id. The GitHub backend uses one shared password key.`, field.span);
                    }
                }
            }
            // Table-level 3.8 checks: one OWNER field; PERUSER needs an
            // OWNER field (else per-user keys strand other users' data);
            // OWNER REQUIRED cannot accept anonymous queue submissions.
            const ownerFields = table.fields.filter((f) => f.owner);
            if (ownerFields.length > 1) {
                this.reportError("KL3064", `DATA "${table.name}" declares ${ownerFields.length} OWNER fields (${ownerFields.map((f) => `"${f.name}"`).join(", ")}): a row has one owner. Keep one OWNER field.`, ownerFields[1]?.span ?? table.span);
            }
            if (table.fields.some((f) => f.perUser) && ownerFields.length === 0) {
                this.reportError("KL3064", `DATA "${table.name}" has PERUSER fields but no OWNER field: per-user encryption keys belong to the row's owner, so add FIELD "owner_id" OWNER — otherwise values encrypted by one user could never be opened by anyone else.`, table.span);
            }
            const submitModeRaw = typeof getProp(table.props, "SUBMIT")?.value === "string"
                ? (getProp(table.props, "SUBMIT")?.value).trim().toLowerCase()
                : "";
            if (ownerFields.some((f) => f.required) && submitModeRaw === "queue") {
                this.reportError("KL3064", `DATA "${table.name}" takes anonymous queue submissions but its OWNER field is REQUIRED: anonymous submitters have no user id, so their rows could not be stored. Drop REQUIRED from the OWNER field (guest rows get no owner and stay staff-only), or use SUBMIT "direct" with ACCOUNT sign-in.`, ownerFields[0]?.span ?? table.span);
            }
            if (table.fields.some((f) => f.perUser) && submitModeRaw === "queue") {
                this.reportError("KL3064", `DATA "${table.name}" has PERUSER fields but takes anonymous queue submissions: anonymous submitters have no personal key, so their PERUSER values could never be encrypted. Use ENCRYPTED with SEALKEY for queue tables, or drop the queue so signed-in users write their own rows.`, table.span);
            }
            this.checkPermits(table, isSupabase || isSql);
            const privateFields = table.fields.filter((f) => f.private);
            if (!isSupabase && !isSql && effectiveVisibility === "public" && privateFields.length > 0) {
                const fromProject = recorded !== undefined;
                this.reportError("KL3033", `DATA "${table.name}" declares PRIVATE field(s) ${privateFields.map((f) => `"${f.name}"`).join(", ")} but its repository ${table.repo ?? ""} is public${fromProject ? " (recorded in kelik.json)" : ""}. PRIVATE values are encrypted before storage, but a public repository exposes record counts, timestamps and every non-private field to the world — Kelik refuses to build this. Make the repository private${fromProject ? " on GitHub, then run kelik db status to refresh kelik.json" : ""}, or remove PRIVATE.`, repoProp?.span ?? table.span, !fromProject && repoProp !== undefined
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
                    : undefined);
            }
        }
        // RELATION targets (KL3063): validated once every table is
        // known, so forward references work. A relation must stay on
        // one backend (and, on Supabase, one project) — a foreign key
        // cannot span databases.
        for (const table of tables) {
            for (const field of table.fields) {
                if (field.relation === undefined)
                    continue;
                const target = byName.get(field.relation);
                if (target === undefined) {
                    const closest = closestMatch(field.relation, [...byName.keys()]);
                    this.reportError("KL3063", `RELATION field "${field.name}" in DATA "${table.name}" points to "${field.relation}", which is not a DATA table on this page${closest ? `: did you mean "${closest}"?` : `: declare DATA "${field.relation}" first`}`, field.span, closest === null
                        ? undefined
                        : {
                            description: `Point the relation at DATA "${closest}"`,
                            edits: [
                                {
                                    line: field.span.line,
                                    column: field.span.column,
                                    endLine: field.span.endLine,
                                    endColumn: field.span.endColumn,
                                    newText: `FIELD "${field.name}" RELATION "${closest}"${field.required ? " REQUIRED" : ""}`,
                                },
                            ],
                        });
                    continue;
                }
                if (target.backend !== table.backend) {
                    this.reportError("KL3063", `RELATION field "${field.name}" in DATA "${table.name}" points to DATA "${target.name}" on the ${target.backend} backend: relations cannot span backends. Move both tables to the same backend.`, field.span);
                }
                else if (table.backend === "supabase" &&
                    (table.supabaseUrl ?? "").replace(/\/+$/, "") !== (target.supabaseUrl ?? "").replace(/\/+$/, "")) {
                    this.reportError("KL3063", `RELATION field "${field.name}" in DATA "${table.name}" points to DATA "${target.name}" in a different Supabase project: a foreign key cannot span projects. Use one project URL for both tables.`, field.span);
                }
                if (field.relation === table.name) {
                    this.reportWarning("KL3063", `RELATION field "${field.name}" in DATA "${table.name}" points at its own table: self-relations work (e.g. category trees) but picker labels may repeat — check the target's display field`, field.span);
                }
            }
        }
        // Views (KL3034 bindings/writes, KL3036 submit).
        const usedTables = new Set();
        for (const view of views) {
            const label = view.kind === "DataTable" ? "DATATABLE" : view.kind === "DataStats" ? "DATASTATS" : "DATAFORM";
            this.checkUnknownProps(view.props, view.kind === "DataTable"
                ? new Set(["TITLE", "EDITABLE", "LIVE", "ROWCALL", "ROWCALLLABEL", "FILTER", "JOIN", "PAGE", "SEARCH", "SORT"])
                : view.kind === "DataStats"
                    ? new Set(["TITLE", "SUM", "COUNT", "RECENT"])
                    : new Set(["TITLE", "SUBMIT", "BUTTON"]), label);
            this.checkDuplicateProps(view.props, label);
            if (view.kind === "DataForm")
                this.checkSubmitProp(getProp(view.props, "SUBMIT"), "DATAFORM");
            if (view.kind === "DataTable") {
                const editable = getProp(view.props, "EDITABLE");
                if (editable !== undefined &&
                    editable.value !== true &&
                    editable.value !== false &&
                    !(typeof editable.value === "string" && ["TRUE", "FALSE"].includes(editable.value.trim().toUpperCase()))) {
                    this.reportError("KL3031", `Invalid EDITABLE "${String(editable.value)}" in DATATABLE "${view.table}": expected TRUE or FALSE`, editable.span, {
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
                    });
                }
            }
            const table = byName.get(view.table);
            if (table === undefined) {
                const closest = closestMatch(view.table, [...byName.keys()]);
                this.reportError("KL3034", `${label} "${view.table}" names a table with no DATA block: declare DATA "${view.table}" GITHUB "owner/repo" first`, view.span, closest === null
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
                    });
                continue;
            }
            usedTables.add(view.table);
            // Spec 3.7 view checks: LIVE/ROWCALL need the Supabase
            // backend (KL3060); ROWCALL must name a declared ACTION
            // (KL3059); FILTER must be field=value on a real field.
            const viewTableIsSupabase = table.backend === "supabase";
            const viewTableIsSql = table.backend === "mysql" || table.backend === "postgres";
            if (view.kind === "DataStats") {
                this.checkDataStats(view, table);
            }
            if (view.kind === "DataTable") {
                const liveProp = getProp(view.props, "LIVE");
                const liveOn = liveProp !== undefined &&
                    (liveProp.value === true ||
                        (typeof liveProp.value === "string" && liveProp.value.trim().toUpperCase() === "TRUE"));
                if (liveOn && !viewTableIsSupabase) {
                    this.reportError("KL3060", `DATATABLE "${view.table}" sets LIVE TRUE but DATA "${view.table}" uses the ${table.backend} backend, which has no realtime channel. Switch the table to SUPABASE for live updates, or remove LIVE (the table refreshes on load).`, liveProp.span, {
                        description: "Remove LIVE (this backend refreshes on load)",
                        edits: [
                            {
                                line: liveProp.span.line,
                                column: 1,
                                endLine: liveProp.span.line + 1,
                                endColumn: 1,
                                newText: "",
                            },
                        ],
                    });
                }
                const rowcall = getProp(view.props, "ROWCALL");
                if (rowcall !== undefined) {
                    if (!viewTableIsSupabase) {
                        this.reportError("KL3060", `DATATABLE "${view.table}" uses ROWCALL but DATA "${view.table}" uses the ${table.backend} backend: ACTION RPCs are a Supabase (Postgres) feature. Switch the table to SUPABASE or remove ROWCALL.`, rowcall.span);
                    }
                    else if (typeof rowcall.value !== "string" || !page.actions.some((a) => a.name === rowcall.value)) {
                        const closest = typeof rowcall.value === "string" ? closestMatch(rowcall.value, page.actions.map((a) => a.name)) : null;
                        this.reportError("KL3059", `ROWCALL "${String(rowcall.value)}" in DATATABLE "${view.table}" names no ACTION block${closest ? `: did you mean "${closest}"?` : `: declare ACTION "${String(rowcall.value)}" with TABLE/DECREMENT props first`}`, rowcall.span, closest === null
                            ? undefined
                            : {
                                description: `Call ACTION "${closest}" instead`,
                                edits: [
                                    {
                                        line: rowcall.span.line,
                                        column: rowcall.span.column,
                                        endLine: rowcall.span.endLine,
                                        endColumn: rowcall.span.endColumn,
                                        newText: `ROWCALL "${closest}"`,
                                    },
                                ],
                            });
                    }
                }
                const filter = getProp(view.props, "FILTER");
                if (filter !== undefined) {
                    const raw = typeof filter.value === "string" ? filter.value : "";
                    const eq = raw.indexOf("=");
                    const filterField = eq > 0 ? raw.slice(0, eq).trim() : "";
                    const known = filterField === "status" || table.fields.some((f) => f.name === filterField);
                    if (!known) {
                        this.reportError("KL3034", `FILTER "${raw}" in DATATABLE "${view.table}" is not field=value on a declared field (or status): use e.g. FILTER "status=pending"`, filter.span);
                    }
                }
                this.checkViewQuery(view, table, byName);
            }
            const editableProp = getProp(view.props, "EDITABLE");
            const editable = view.kind === "DataTable" &&
                (editableProp?.value === true ||
                    (typeof editableProp?.value === "string" && editableProp.value.trim().toUpperCase() === "TRUE"));
            // Submit mode must fit the backend (KL3036): "pr" is GitHub
            // moderation, "queue" is its Supabase equivalent.
            if (view.kind === "DataForm") {
                const mode = this.effectiveSubmit(view, table);
                if (mode === "pr" && (viewTableIsSupabase || viewTableIsSql)) {
                    this.reportError("KL3036", `DATAFORM "${view.table}" uses SUBMIT "pr" but DATA "${view.table}" is on the ${table.backend} backend: use SUBMIT "queue" (records arrive as pending for the owner to approve)`, getProp(view.props, "SUBMIT")?.span ?? view.span);
                }
                if (mode === "queue" && !viewTableIsSupabase && !viewTableIsSql) {
                    this.reportError("KL3036", `DATAFORM "${view.table}" uses SUBMIT "queue" but DATA "${view.table}" is on the GitHub backend: use SUBMIT "pr" (submissions open a Pull Request for the owner to merge)`, getProp(view.props, "SUBMIT")?.span ?? view.span);
                }
            }
            const writes = view.kind === "DataTable"
                ? editable
                : view.kind === "DataForm"
                    ? this.effectiveSubmit(view, table) === "direct"
                    : false;
            const neededLogin = viewTableIsSupabase ? "supabase" : viewTableIsSql ? "api" : "github";
            if (writes && loginMode !== neededLogin) {
                this.reportError("KL3034", `${label} "${view.table}" writes records (${view.kind === "DataTable" ? "EDITABLE TRUE" : 'SUBMIT "direct"'}) but the page has no ACCOUNT with LOGIN "${neededLogin}": ${viewTableIsSupabase ? "Supabase writes need a signed-in user (row-level security decides who may write)" : viewTableIsSql ? "the generated API only accepts writes from signed-in users" : "writes need GitHub sign-in"}. Add ACCOUNT with LOGIN "${neededLogin}"${viewTableIsSupabase || viewTableIsSql ? ', or use SUBMIT "queue" for public submissions' : ', or use SUBMIT "pr" for public submissions'}.`, view.span, page.body === null
                    ? undefined
                    : {
                        description: `Add an ACCOUNT block with LOGIN "${neededLogin}"`,
                        edits: [
                            {
                                line: page.body.span.line,
                                column: 1,
                                endLine: page.body.span.line,
                                endColumn: 1,
                                newText: `    ACCOUNT\n        LOGIN "${neededLogin}"\n    END ACCOUNT\n`,
                            },
                        ],
                    });
            }
        }
        for (const table of tables) {
            if (!usedTables.has(table.name)) {
                this.reportWarning("KL3034", `DATA "${table.name}" is never displayed: add DATATABLE "${table.name}" or DATAFORM "${table.name}" to the BODY`, table.span);
            }
        }
        // LOGIN must match a backend on the page (KL3057). LOGIN "api"
        // (spec 3.8) matches the mysql/postgres generated-API backends.
        if (loginMode !== null && tables.length > 0) {
            const backends = new Set(tables.map((t) => t.backend));
            const loginMatches = loginMode === "api"
                ? backends.has("mysql") || backends.has("postgres")
                : backends.has(loginMode);
            if (!loginMatches) {
                const suggested = backends.has("mysql") || backends.has("postgres") ? "api" : [...backends][0];
                this.reportError("KL3057", `ACCOUNT LOGIN "${loginMode}" does not match any DATA backend on this page (${[...backends].join(", ")}): sign-in would never unlock these tables. Change LOGIN to "${suggested}".`, page.account?.span ?? page.span);
            }
        }
        this.checkActionsAndPayments(page, byName);
        this.checkFunctionsAndApis(page, byName);
    }
    /**
     * ROLES / PERMIT validation (KL3064, spec 3.8) plus the privacy
     * rule that public reads never expose PRIVATE fields (KL3058).
     * Actors: public, authenticated, owner-row, or a declared role
     * (ROLES prop, else the default owner/staff/kitchen set).
     */
    checkPermits(table, serverEnforced) {
        const rolesProp = getProp(table.props, "ROLES");
        const permitProps = table.props.filter((p) => p.name === "PERMIT");
        if (!serverEnforced) {
            if (rolesProp !== undefined || permitProps.length > 0) {
                this.reportError("KL3064", `DATA "${table.name}" declares ROLES/PERMIT on the GitHub backend: per-user permissions are enforced server-side (Postgres row-level security, or the generated MySQL/PostgreSQL API's role checks). The GitHub backend has one shared sign-in (repository access decides). Switch DATA "${table.name}" to SUPABASE, MYSQL or POSTGRES, or remove ROLES/PERMIT.`, rolesProp?.span ?? permitProps[0]?.span ?? table.span);
            }
            return;
        }
        let roles = ["owner", "staff", "kitchen"];
        if (rolesProp !== undefined) {
            const raw = typeof rolesProp.value === "string" ? rolesProp.value : "";
            roles = raw.split(",").map((r) => r.trim().toLowerCase()).filter((r) => r !== "");
            if (roles.length === 0) {
                this.reportError("KL3064", `ROLES in DATA "${table.name}" is empty: write ROLES "owner,staff,kitchen" (comma-separated role names)`, rolesProp.span);
            }
            for (const role of roles) {
                if (!/^[a-z][a-z0-9-]*$/.test(role)) {
                    this.reportError("KL3064", `Invalid role "${role}" in ROLES of DATA "${table.name}": role names are lowercase slugs (they become profiles.role values)`, rolesProp.span);
                }
                if (role === "public" || role === "authenticated" || role === "owner-row") {
                    this.reportError("KL3064", `Role name "${role}" in DATA "${table.name}" is reserved: public, authenticated and owner-row are built-in PERMIT actors, not roles`, rolesProp.span);
                }
            }
            if (new Set(roles).size !== roles.length) {
                this.reportError("KL3064", `ROLES in DATA "${table.name}" repeats a role name`, rolesProp.span);
            }
        }
        const hasOwner = table.fields.some((f) => f.owner);
        const privateFields = table.fields.filter((f) => f.private);
        const seenOps = new Set();
        for (const prop of permitProps) {
            const raw = typeof prop.value === "string" ? prop.value : "";
            const parts = raw.trim().split(/\s+/);
            const opWord = (parts[0] ?? "").toUpperCase();
            if (opWord !== "READ" && opWord !== "WRITE" && opWord !== "DELETE") {
                this.reportError("KL3064", `PERMIT "${raw}" in DATA "${table.name}" does not start with READ, WRITE or DELETE: write e.g. PERMIT "READ staff,owner"`, prop.span);
                continue;
            }
            if (seenOps.has(opWord)) {
                this.reportError("KL3064", `Duplicate PERMIT ${opWord} in DATA "${table.name}": declare each operation once, listing every actor`, prop.span);
            }
            seenOps.add(opWord);
            const actors = parts.slice(1).join(" ").split(",").map((a) => a.trim().toLowerCase()).filter((a) => a !== "");
            if (actors.length === 0) {
                this.reportError("KL3064", `PERMIT ${opWord} in DATA "${table.name}" names no actors: write e.g. PERMIT "${opWord} staff,owner" (public, authenticated, owner-row, or a role from ROLES)`, prop.span);
            }
            for (const actor of actors) {
                if (actor === "public" || actor === "authenticated")
                    continue;
                if (actor === "owner-row") {
                    if (!hasOwner) {
                        this.reportError("KL3064", `PERMIT ${opWord} in DATA "${table.name}" uses owner-row but the table has no OWNER field: add FIELD "owner_id" OWNER so rows carry their owner`, prop.span);
                    }
                    continue;
                }
                if (!roles.includes(actor)) {
                    const closest = closestMatch(actor, [...roles, "public", "authenticated", "owner-row"]);
                    this.reportError("KL3064", `PERMIT ${opWord} in DATA "${table.name}" names unknown actor "${actor}": actors are public, authenticated, owner-row, or a role from ROLES (${roles.join(", ")})${closest ? ` — did you mean "${closest}"?` : ""}`, prop.span);
                }
            }
            if (opWord === "READ" && actors.includes("public") && privateFields.length > 0) {
                this.reportError("KL3058", `PERMIT READ public in DATA "${table.name}" would expose PRIVATE field(s) ${privateFields.map((f) => `"${f.name}"`).join(", ")} to anonymous readers: row-level security is row-level, not column-level, so public reads return every column. Restrict READ to signed-in actors, or publish a column-filtered view with API "${table.name}" PUBLIC instead.`, prop.span);
            }
            if (opWord === "WRITE" && actors.includes("public")) {
                this.reportWarning("KL3064", `PERMIT WRITE public in DATA "${table.name}" lets anyone insert and update rows without signing in. For moderated public submissions use SUBMIT "queue" instead (rows arrive as pending).`, prop.span);
            }
        }
    }
    /**
     * DATATABLE JOIN/PAGE/SEARCH/SORT validation (KL3063/KL3066,
     * spec 3.8). JOIN targets must be reached through a RELATION
     * field on this table; SEARCH/SORT fields must exist.
     */
    checkViewQuery(view, table, byName) {
        const joinProp = getProp(view.props, "JOIN");
        if (joinProp !== undefined) {
            const raw = typeof joinProp.value === "string" ? joinProp.value : "";
            const relations = new Map(table.fields.filter((f) => f.relation !== undefined).map((f) => [f.relation, f]));
            for (const part of raw.split(",")) {
                const entry = part.trim();
                const dot = entry.indexOf(".");
                if (dot <= 0) {
                    this.reportError("KL3063", `JOIN "${entry}" in DATATABLE "${view.table}" is not table.field: write e.g. JOIN "customers.name"`, joinProp.span);
                    continue;
                }
                const targetName = entry.slice(0, dot);
                const targetField = entry.slice(dot + 1);
                if (!relations.has(targetName)) {
                    this.reportError("KL3063", `JOIN "${entry}" in DATATABLE "${view.table}" has no relation to follow: DATA "${view.table}" declares no RELATION field to "${targetName}". Add FIELD "${targetName.replace(/-/g, "_")}_id" RELATION "${targetName}" to DATA "${view.table}" first.`, joinProp.span);
                    continue;
                }
                const target = byName.get(targetName);
                if (target !== undefined && targetField !== "id" && !target.fields.some((f) => f.name === targetField)) {
                    const closest = closestMatch(targetField, target.fields.map((f) => f.name));
                    this.reportError("KL3063", `JOIN "${entry}" in DATATABLE "${view.table}" names field "${targetField}", which DATA "${targetName}" does not declare${closest ? `: did you mean "${targetName}.${closest}"?` : ""}`, joinProp.span);
                }
            }
        }
        const pageProp = getProp(view.props, "PAGE");
        if (pageProp !== undefined) {
            const num = typeof pageProp.value === "number" ? pageProp.value : Number(String(pageProp.value).trim());
            if (!Number.isInteger(num) || num < 1 || num > 500) {
                this.reportError("KL3066", `Invalid PAGE "${String(pageProp.value)}" in DATATABLE "${view.table}": PAGE is a page size between 1 and 500, e.g. PAGE "50"`, pageProp.span);
            }
        }
        const knownField = (name) => name === "created" || name === "status" || table.fields.some((f) => f.name === name);
        const searchProp = getProp(view.props, "SEARCH");
        if (searchProp !== undefined) {
            const raw = typeof searchProp.value === "string" ? searchProp.value : "";
            const fields = raw.split(",").map((s) => s.trim()).filter((s) => s !== "");
            if (fields.length === 0) {
                this.reportError("KL3066", `SEARCH in DATATABLE "${view.table}" names no fields: write e.g. SEARCH "name,item"`, searchProp.span);
            }
            for (const field of fields) {
                if (!knownField(field) || field === "created" || field === "status") {
                    this.reportError("KL3066", `SEARCH field "${field}" in DATATABLE "${view.table}" is not a declared text field of DATA "${view.table}": SEARCH matches text columns, e.g. SEARCH "name,item"`, searchProp.span);
                }
            }
        }
        const sortProp = getProp(view.props, "SORT");
        if (sortProp !== undefined) {
            const raw = typeof sortProp.value === "string" ? sortProp.value.trim() : "";
            const parts = raw.split(/\s+/);
            const field = parts[0] ?? "";
            const dir = (parts[1] ?? "asc").toLowerCase();
            if (!knownField(field)) {
                this.reportError("KL3066", `SORT "${raw}" in DATATABLE "${view.table}" names unknown field "${field}": sort by a declared field or "created", e.g. SORT "created desc"`, sortProp.span);
            }
            else if (dir !== "asc" && dir !== "desc") {
                this.reportError("KL3066", `SORT "${raw}" in DATATABLE "${view.table}" has direction "${parts[1]}": expected "asc" or "desc", e.g. SORT "created desc"`, sortProp.span);
            }
        }
    }
    /**
     * FUNCTION / ON trigger / SCHEDULE / API validation (KL3065,
     * KL3066, spec 3.8). Backend logic runs on Supabase, so every
     * binding must land on Supabase tables and declared functions.
     */
    checkFunctionsAndApis(page, byName) {
        const functionNames = new Set();
        for (const fn of page.functions) {
            if (!/^[a-z][a-z0-9-]*$/.test(fn.name)) {
                this.reportError("KL3065", `Invalid FUNCTION name "${fn.name}": function names become Edge Function names (kelik-<name>), so use lowercase letters, digits and hyphens, starting with a letter`, fn.span);
            }
            if (functionNames.has(fn.name)) {
                this.reportError("KL3065", `Duplicate FUNCTION "${fn.name}": each function name may be declared once`, fn.span);
            }
            functionNames.add(fn.name);
            this.checkUnknownProps(fn.props, new Set(["TABLE", "AUTH"]), `FUNCTION "${fn.name}"`);
            this.checkDuplicateProps(fn.props, `FUNCTION "${fn.name}"`);
            const tableProp = getProp(fn.props, "TABLE");
            const tableName = typeof tableProp?.value === "string" ? tableProp.value : "";
            const table = byName.get(tableName);
            if (table === undefined) {
                this.reportError("KL3065", `FUNCTION "${fn.name}" has no valid TABLE: add TABLE "orders" naming the Supabase DATA table it works with (the scaffold's typed row and validation come from its FIELDs)`, tableProp?.span ?? fn.span);
            }
            else if (table.backend !== "supabase") {
                this.reportError("KL3065", `FUNCTION "${fn.name}" targets DATA "${tableName}" on the GitHub backend: Edge Functions run on Supabase. Switch DATA "${tableName}" to SUPABASE.`, tableProp?.span ?? fn.span);
            }
            const authProp = getProp(fn.props, "AUTH");
            if (authProp !== undefined &&
                !(typeof authProp.value === "string" && ["required", "none"].includes(authProp.value.trim().toLowerCase()))) {
                this.reportError("KL3065", `Invalid AUTH "${String(authProp.value)}" in FUNCTION "${fn.name}": expected "required" (reject callers without a user token) or "none" (public endpoint)`, authProp.span);
            }
        }
        for (const trigger of page.triggers) {
            const table = byName.get(trigger.table);
            if (table === undefined) {
                this.reportError("KL3065", `ON ${trigger.event} "${trigger.table}" names a table with no DATA block: declare DATA "${trigger.table}" first`, trigger.span);
            }
            else if (table.backend !== "supabase") {
                this.reportError("KL3065", `ON ${trigger.event} "${trigger.table}" needs the Supabase backend: triggers are Postgres triggers. Switch DATA "${trigger.table}" to SUPABASE.`, trigger.span);
            }
            if (!functionNames.has(trigger.call)) {
                const closest = closestMatch(trigger.call, [...functionNames]);
                this.reportError("KL3065", `ON ${trigger.event} "${trigger.table}" calls "${trigger.call}", which is not a declared FUNCTION${closest ? `: did you mean "${closest}"?` : `: declare FUNCTION "${trigger.call}" first`}`, trigger.span);
            }
        }
        const scheduleNames = new Set();
        for (const schedule of page.schedules) {
            if (!/^[a-z][a-z0-9-]*$/.test(schedule.name)) {
                this.reportError("KL3065", `Invalid SCHEDULE name "${schedule.name}": schedule names become pg_cron job names, so use lowercase letters, digits and hyphens, starting with a letter`, schedule.span);
            }
            if (scheduleNames.has(schedule.name)) {
                this.reportError("KL3065", `Duplicate SCHEDULE "${schedule.name}": each schedule name may be declared once`, schedule.span);
            }
            scheduleNames.add(schedule.name);
            this.checkUnknownProps(schedule.props, new Set(["CRON", "CALL"]), `SCHEDULE "${schedule.name}"`);
            this.checkDuplicateProps(schedule.props, `SCHEDULE "${schedule.name}"`);
            const cronProp = getProp(schedule.props, "CRON");
            const cron = typeof cronProp?.value === "string" ? cronProp.value.trim() : "";
            if (!isValidCron(cron)) {
                this.reportError("KL3065", `SCHEDULE "${schedule.name}" has invalid CRON "${cron}": expected a five-field cron expression like "0 8 * * *" (minute hour day month weekday)`, cronProp?.span ?? schedule.span);
            }
            const callProp = getProp(schedule.props, "CALL");
            const callName = typeof callProp?.value === "string" && callProp.value !== "" ? callProp.value : schedule.name;
            if (!functionNames.has(callName)) {
                this.reportError("KL3065", `SCHEDULE "${schedule.name}" calls "${callName}", which is not a declared FUNCTION: declare FUNCTION "${callName}" (the job invokes it on the cron schedule)`, callProp?.span ?? schedule.span);
            }
        }
        const apiTables = new Set();
        for (const api of page.apis) {
            const table = byName.get(api.table);
            if (table === undefined) {
                this.reportError("KL3066", `API "${api.table}" names a table with no DATA block: declare DATA "${api.table}" first`, api.span);
                continue;
            }
            if (table.backend !== "supabase") {
                this.reportError("KL3066", `API "${api.table}" needs the Supabase backend: the documented REST surface is PostgREST. The GitHub backend has no query API — switch DATA "${api.table}" to SUPABASE.`, api.span);
            }
            if (apiTables.has(api.table)) {
                this.reportError("KL3066", `Duplicate API "${api.table}": declare each table's API once`, api.span);
            }
            apiTables.add(api.table);
        }
    }
    /**
     * Supabase table validation (KL3057 config, KL3058 privacy).
     * The project URL and anon key come from the DATA line / ANONKEY
     * prop, or from kelik.json (injected by the compiler before
     * analysis). The anon key is public by design — row-level
     * security is the boundary — but a missing or malformed
     * connection fails the build instead of shipping a dead page.
     */
    checkSupabaseTable(table) {
        const url = (table.supabaseUrl ?? "").trim();
        if (url === "") {
            this.reportError("KL3057", `DATA "${table.name}" uses the Supabase backend but names no project: write DATA "${table.name}" SUPABASE "https://your-ref.supabase.co" (or add a "supabase" entry to kelik.json). Create the project free at supabase.com, then run: kelik db create --backend supabase`, table.span, {
                description: 'Add the Supabase project URL to the DATA line',
                edits: [
                    {
                        line: table.span.line,
                        column: table.span.column + 6 + table.name.length + 1,
                        endLine: table.span.line,
                        endColumn: table.span.column + 6 + table.name.length + 1,
                        newText: ' SUPABASE "https://your-ref.supabase.co"',
                    },
                ],
            });
        }
        else {
            let ok = false;
            try {
                const parsed = new URL(url);
                const loopback = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
                ok = parsed.protocol === "https:" || (parsed.protocol === "http:" && loopback);
            }
            catch {
                ok = false;
            }
            if (!ok) {
                this.reportError("KL3057", `Invalid Supabase project URL "${url}" in DATA "${table.name}": expected an https URL like "https://your-ref.supabase.co"`, table.supabaseSpan ?? table.span);
            }
        }
        const anon = getProp(table.props, "ANONKEY");
        const anonValue = typeof anon?.value === "string" ? anon.value.trim() : "";
        if (anonValue === "") {
            this.reportError("KL3057", `DATA "${table.name}" has no ANONKEY: add ANONKEY "eyJ..." with the project's anon (public) key from Supabase → Settings → API. The anon key is safe to publish — row-level security decides what it may do. Never use the service_role secret key (KL3030).`, table.span, {
                description: "Add an ANONKEY placeholder (replace with the project's anon key)",
                edits: [
                    {
                        line: table.span.line + 1,
                        column: 1,
                        endLine: table.span.line + 1,
                        endColumn: 1,
                        newText: '        ANONKEY "YOUR_ANON_KEY"\n',
                    },
                ],
            });
        }
        else if (Analyzer.jwtRole(anonValue) === "service_role" || Analyzer.SUPABASE_SECRET_RE.test(anonValue)) {
            // KL3030 already fired in scanForSecrets; nothing more to say.
        }
        else if (!Analyzer.JWT_RE.test(anonValue) && !anonValue.startsWith("sb_publishable_")) {
            this.reportError("KL3057", `ANONKEY in DATA "${table.name}" does not look like a Supabase anon key (a JWT starting "eyJ" or an sb_publishable_ key): copy the anon/public key from Supabase → Settings → API`, anon?.span ?? table.span);
        }
        // PUBLIC + PRIVATE (KL3058): the Supabase mirror of KL3033.
        const publicProp = getProp(table.props, "PUBLIC");
        const isPublic = publicProp !== undefined &&
            (publicProp.value === true ||
                (typeof publicProp.value === "string" && publicProp.value.trim().toUpperCase() === "TRUE"));
        const privateFields = table.fields.filter((f) => f.private);
        if (isPublic && privateFields.length > 0) {
            this.reportError("KL3058", `DATA "${table.name}" is PUBLIC TRUE (anonymous reads) but declares PRIVATE field(s) ${privateFields.map((f) => `"${f.name}"`).join(", ")}: public reads would expose client data to the world. Remove PUBLIC (row-level security then restricts reads to signed-in roles), or remove PRIVATE.`, publicProp?.span ?? table.span, publicProp === undefined
                ? undefined
                : {
                    description: "Remove PUBLIC TRUE (reads stay restricted to signed-in roles)",
                    edits: [
                        {
                            line: publicProp.span.line,
                            column: 1,
                            endLine: publicProp.span.line + 1,
                            endColumn: 1,
                            newText: "",
                        },
                    ],
                });
        }
        // Table-level SUBMIT must fit the backend (KL3036).
        const submit = getProp(table.props, "SUBMIT");
        if (submit !== undefined && typeof submit.value === "string" && submit.value.trim().toLowerCase() === "pr") {
            this.reportError("KL3036", `DATA "${table.name}" uses SUBMIT "pr" on the Supabase backend: use SUBMIT "queue" (records arrive as pending for the owner to approve)`, submit.span, {
                description: 'Change SUBMIT to "queue"',
                edits: [
                    {
                        line: submit.span.line,
                        column: submit.span.column,
                        endLine: submit.span.endLine,
                        endColumn: submit.span.endColumn,
                        newText: 'SUBMIT "queue"',
                    },
                ],
            });
        }
        // ENCRYPTED + public queue submissions need a SEALKEY
        // (KL3058): customers cannot encrypt to a password they do
        // not have, so their submissions seal to the owner's X25519
        // public key instead — the same sealed-box the GitHub backend
        // uses for PR submissions.
        const submitMode = typeof submit?.value === "string" ? submit.value.trim().toLowerCase() : "";
        const encryptedFields = table.fields.filter((f) => f.encrypted);
        const sealKey = getProp(table.props, "SEALKEY");
        const hasSealKey = typeof sealKey?.value === "string" && sealKey.value.trim() !== "";
        if (submitMode === "queue" && encryptedFields.length > 0 && !hasSealKey) {
            this.reportError("KL3058", `DATA "${table.name}" takes public queue submissions but declares ENCRYPTED field(s) ${encryptedFields.map((f) => `"${f.name}"`).join(", ")} with no SEALKEY: customers cannot encrypt to your password, so their values would be refused as locked. Add SEALKEY "<owner public key>" (run kelik db sealkey to create one; submissions then seal to you), or drop ENCRYPTED — PRIVATE alone still restricts reads to signed-in roles via row-level security.`, encryptedFields[0]?.span ?? table.span, {
                description: "Add a SEALKEY placeholder (replace with the owner's seal public key)",
                edits: [
                    {
                        line: table.span.line + 1,
                        column: 1,
                        endLine: table.span.line + 1,
                        endColumn: 1,
                        newText: '        SEALKEY "YOUR_SEAL_PUBLIC_KEY"\n',
                    },
                ],
            });
        }
    }
    /**
     * DATASTATS validation (KL3075, spec 3.8): SUM names comma-
     * separated NUMBER/MONEY fields; COUNT/RECENT are booleans;
     * at least one statistic must be requested.
     */
    checkDataStats(view, table) {
        const sum = getProp(view.props, "SUM");
        const count = getProp(view.props, "COUNT");
        const recent = getProp(view.props, "RECENT");
        const truthy = (p) => p !== undefined &&
            (p.value === true || (typeof p.value === "string" && p.value.trim().toUpperCase() === "TRUE"));
        if (sum === undefined && !truthy(count) && !truthy(recent)) {
            this.reportError("KL3075", `DATASTATS "${view.table}" requests no statistics: add SUM "total" (comma-separated NUMBER/MONEY fields), COUNT TRUE, or RECENT TRUE`, view.span, {
                description: 'Add COUNT TRUE to the DATASTATS block',
                edits: [
                    {
                        line: view.span.line + 1,
                        column: 1,
                        endLine: view.span.line + 1,
                        endColumn: 1,
                        newText: "        COUNT TRUE\n",
                    },
                ],
            });
        }
        if (sum !== undefined) {
            const names = (typeof sum.value === "string" ? sum.value : "")
                .split(",")
                .map((s) => s.trim())
                .filter((s) => s !== "");
            if (names.length === 0) {
                this.reportError("KL3075", `SUM in DATASTATS "${view.table}" names no fields: write SUM "total" naming NUMBER or MONEY fields of DATA "${view.table}"`, sum.span);
            }
            for (const name of names) {
                const field = table.fields.find((f) => f.name === name);
                if (field === undefined) {
                    const numeric = table.fields.filter((f) => ["NUMBER", "MONEY"].includes(f.type.toUpperCase()));
                    const closest = closestMatch(name, numeric.map((f) => f.name));
                    this.reportError("KL3075", `SUM names "${name}" in DATASTATS "${view.table}", which is not a field of DATA "${view.table}"${closest ? `: did you mean "${closest}"?` : `: numeric fields are ${numeric.map((f) => f.name).join(", ") || "none — add a NUMBER or MONEY field first"}`}`, sum.span);
                }
                else if (!["NUMBER", "MONEY"].includes(field.type.toUpperCase())) {
                    this.reportError("KL3075", `SUM field "${name}" in DATASTATS "${view.table}" is ${field.type}: only NUMBER and MONEY fields can be summed`, sum.span);
                }
            }
        }
        for (const [prop, label] of [
            [count, "COUNT"],
            [recent, "RECENT"],
        ]) {
            if (prop !== undefined &&
                prop.value !== true &&
                prop.value !== false &&
                !(typeof prop.value === "string" && ["TRUE", "FALSE"].includes(prop.value.trim().toUpperCase()))) {
                this.reportError("KL3075", `Invalid ${label} "${String(prop.value)}" in DATASTATS "${view.table}": expected TRUE or FALSE`, prop.span);
            }
        }
    }
    /**
     * MySQL/PostgreSQL table validation (KL3073 config, KL3074
     * privacy/submit, spec 3.8). The browser only ever talks to the
     * generated API; the API enforces auth + roles server-side, so
     * PUBLIC reads are restricted to non-PRIVATE fields by the API
     * and PUBLIC+PRIVATE is refused here, mirroring KL3058.
     */
    checkSqlTable(table) {
        const backendWord = table.backend === "mysql" ? "MYSQL" : "POSTGRES";
        const url = (table.apiUrl ?? "").trim();
        if (url === "") {
            this.reportError("KL3073", `DATA "${table.name}" uses the ${table.backend} backend but names no API: write DATA "${table.name}" ${backendWord} "https://api.example.com" (the base URL of the generated API), or add a "sql" entry to kelik.json. Generate everything with: kelik db create --backend ${table.backend}`, table.span, {
                description: `Add the generated-API base URL to the DATA line`,
                edits: [
                    {
                        line: table.span.line,
                        column: table.span.column + 6 + table.name.length + 1,
                        endLine: table.span.line,
                        endColumn: table.span.column + 6 + table.name.length + 1,
                        newText: ` ${backendWord} "https://api.example.com"`,
                    },
                ],
            });
        }
        else {
            let ok = false;
            try {
                const parsed = new URL(url);
                const loopback = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
                ok = parsed.protocol === "https:" || (parsed.protocol === "http:" && loopback);
            }
            catch {
                ok = false;
            }
            if (!ok) {
                this.reportError("KL3073", `Invalid ${table.backend} API URL "${url}" in DATA "${table.name}": expected an https URL like "https://api.example.com" (the generated API's base URL — never a database connection string; credentials live only in the API's environment)`, table.apiSpan ?? table.span);
            }
        }
        // PUBLIC + PRIVATE (KL3074): the SQL mirror of KL3033/KL3058.
        const publicProp = getProp(table.props, "PUBLIC");
        const isPublic = publicProp !== undefined &&
            (publicProp.value === true ||
                (typeof publicProp.value === "string" && publicProp.value.trim().toUpperCase() === "TRUE"));
        const privateFields = table.fields.filter((f) => f.private);
        if (isPublic && privateFields.length > 0) {
            this.reportError("KL3074", `DATA "${table.name}" is PUBLIC TRUE (anonymous reads) but declares PRIVATE field(s) ${privateFields.map((f) => `"${f.name}"`).join(", ")}: the generated API would have to expose client data to anonymous readers. Remove PUBLIC (reads then require sign-in), or remove PRIVATE.`, publicProp?.span ?? table.span, publicProp === undefined
                ? undefined
                : {
                    description: "Remove PUBLIC TRUE (reads stay restricted to signed-in users)",
                    edits: [
                        {
                            line: publicProp.span.line,
                            column: 1,
                            endLine: publicProp.span.line + 1,
                            endColumn: 1,
                            newText: "",
                        },
                    ],
                });
        }
        // Table-level SUBMIT must fit the backend (KL3074).
        const submit = getProp(table.props, "SUBMIT");
        if (submit !== undefined && typeof submit.value === "string" && submit.value.trim().toLowerCase() === "pr") {
            this.reportError("KL3074", `DATA "${table.name}" uses SUBMIT "pr" on the ${table.backend} backend: use SUBMIT "queue" (records arrive as pending for the owner to approve)`, submit.span, {
                description: 'Change SUBMIT to "queue"',
                edits: [
                    {
                        line: submit.span.line,
                        column: submit.span.column,
                        endLine: submit.span.endLine,
                        endColumn: submit.span.endColumn,
                        newText: 'SUBMIT "queue"',
                    },
                ],
            });
        }
        // ENCRYPTED + public queue submissions need a SEALKEY (KL3074),
        // same sealed-box rule as the other backends.
        const submitMode = typeof submit?.value === "string" ? submit.value.trim().toLowerCase() : "";
        const encryptedFields = table.fields.filter((f) => f.encrypted);
        const sealKey = getProp(table.props, "SEALKEY");
        const hasSealKey = typeof sealKey?.value === "string" && sealKey.value.trim() !== "";
        if (submitMode === "queue" && encryptedFields.length > 0 && !hasSealKey) {
            this.reportError("KL3074", `DATA "${table.name}" takes public queue submissions but declares ENCRYPTED field(s) ${encryptedFields.map((f) => `"${f.name}"`).join(", ")} with no SEALKEY: customers cannot encrypt to your password, so their values would be refused as locked. Add SEALKEY "<owner public key>" (submissions then seal to you), or drop ENCRYPTED — PRIVATE alone still restricts reads to signed-in users via the API.`, encryptedFields[0]?.span ?? table.span);
        }
    }
    /**
     * ACTION / CALL / PAYMENT / PAYBUTTON checks (KL3059 bindings,
     * KL3061 payments). ACTIONs compile to Postgres RPCs, so they
     * only make sense on Supabase tables; payments are Stripe
     * Payment Links — card data never touches Kelik.
     */
    checkActionsAndPayments(page, byName) {
        const actionNames = new Set();
        for (const action of page.actions) {
            if (!/^[a-z][a-z0-9-]*$/.test(action.name)) {
                this.reportError("KL3059", `Invalid ACTION name "${action.name}": action names become Postgres function names (kelik_<name>), so use lowercase letters, digits and hyphens, starting with a letter`, action.span);
            }
            if (actionNames.has(action.name)) {
                this.reportError("KL3059", `Duplicate ACTION "${action.name}": each action name may be declared once`, action.span);
            }
            actionNames.add(action.name);
            this.checkUnknownProps(action.props, new Set(["TABLE", "DECREMENT", "BY", "INSERT"]), `ACTION "${action.name}"`);
            this.checkDuplicateProps(action.props, `ACTION "${action.name}"`);
            const tableProp = getProp(action.props, "TABLE");
            const tableName = typeof tableProp?.value === "string" ? tableProp.value : "";
            const stockTable = byName.get(tableName);
            if (stockTable === undefined) {
                this.reportError("KL3059", `ACTION "${action.name}" has no valid TABLE: add TABLE "menu" naming a Supabase DATA table whose stock it decrements`, tableProp?.span ?? action.span);
                continue;
            }
            if (stockTable.backend !== "supabase") {
                this.reportError("KL3059", `ACTION "${action.name}" targets DATA "${tableName}" on the GitHub backend: transactional RPCs need Postgres. Switch DATA "${tableName}" to SUPABASE.`, tableProp?.span ?? action.span);
                continue;
            }
            const decProp = getProp(action.props, "DECREMENT");
            const decField = typeof decProp?.value === "string" ? decProp.value : "";
            const field = stockTable.fields.find((f) => f.name === decField);
            if (field === undefined || !["NUMBER", "MONEY"].includes(field.type.toUpperCase())) {
                this.reportError("KL3059", `ACTION "${action.name}" must DECREMENT a NUMBER or MONEY field of DATA "${tableName}" (found "${decField || "none"}"): add DECREMENT "stock" with a matching FIELD "stock" NUMBER`, decProp?.span ?? action.span);
            }
            const insertProp = getProp(action.props, "INSERT");
            if (insertProp !== undefined) {
                const insertName = typeof insertProp.value === "string" ? insertProp.value : "";
                const insertTable = byName.get(insertName);
                if (insertTable === undefined || insertTable.backend !== "supabase") {
                    this.reportError("KL3059", `ACTION "${action.name}" INSERT "${insertName}" names no Supabase DATA table: the inserted row must land in a Supabase table in the same transaction`, insertProp.span);
                }
            }
        }
        for (const payment of page.payments) {
            if (payment.provider.trim().toLowerCase() !== "stripe") {
                this.reportError("KL3061", `PAYMENT "${payment.provider}" is not supported: the only payment provider is "stripe" (Stripe Payment Links — card data stays on Stripe)`, payment.span);
            }
            this.checkUnknownProps(payment.props, new Set(["SUCCESS"]), "PAYMENT");
            if (payment.links.length === 0) {
                this.reportError("KL3061", 'PAYMENT "stripe" declares no LINK: add LINK "https://buy.stripe.com/..." with a Payment Link from the Stripe dashboard', payment.span);
            }
            for (const link of payment.links) {
                if (!/^https:\/\/(buy|checkout)\.stripe\.com\//.test(link.url)) {
                    this.reportError("KL3061", `PAYMENT LINK "${link.url}" is not a Stripe Payment Link: expected https://buy.stripe.com/... (create one in the Stripe dashboard → Payment Links)`, link.span);
                }
                if (link.amount !== "" && !/^\d+(\.\d{1,2})?$/.test(link.amount)) {
                    this.reportError("KL3061", `PAYMENT LINK amount "${link.amount}" is not a price: write LINK "20" "https://buy.stripe.com/..." (amount in major units, e.g. pounds)`, link.span);
                }
            }
        }
        if (page.body !== null) {
            walkBody(page.body.children, (node) => {
                if (node.kind === "Call") {
                    if (!actionNames.has(node.action)) {
                        const closest = closestMatch(node.action, [...actionNames]);
                        this.reportError("KL3059", `CALL "${node.action}" names no ACTION block${closest ? `: did you mean "${closest}"?` : `: declare ACTION "${node.action}" first (its TABLE/DECREMENT props become a Postgres RPC)`}`, node.span, closest === null
                            ? undefined
                            : {
                                description: `Call ACTION "${closest}" instead`,
                                edits: [
                                    {
                                        line: node.span.line,
                                        column: node.span.column + 6,
                                        endLine: node.span.line,
                                        endColumn: node.span.column + 6 + node.action.length,
                                        newText: closest,
                                    },
                                ],
                            });
                    }
                    const qty = getProp(node.props, "QTY");
                    if (qty !== undefined && (typeof qty.value !== "string" || !/^\d+$/.test(qty.value.trim()) || Number(qty.value) < 1)) {
                        this.reportError("KL3059", `CALL "${node.action}" QTY must be a positive whole number`, qty.span);
                    }
                }
                if (node.kind === "PayButton") {
                    this.checkUnknownProps(node.props, new Set(["LINK", "AMOUNT", "ORDER", "SUCCESS"]), "PAYBUTTON");
                    const linkProp = getProp(node.props, "LINK");
                    const linkValue = typeof linkProp?.value === "string" ? linkProp.value : "";
                    if (linkValue !== "" && !/^https:\/\/(buy|checkout)\.stripe\.com\//.test(linkValue)) {
                        this.reportError("KL3061", `PAYBUTTON LINK "${linkValue}" is not a Stripe Payment Link: expected https://buy.stripe.com/...`, linkProp?.span ?? node.span);
                    }
                    if (linkValue === "" && page.payments.length === 0) {
                        this.reportError("KL3061", 'PAYBUTTON has nothing to pay with: add a PAYMENT "stripe" block with a LINK, or give the PAYBUTTON its own LINK "https://buy.stripe.com/..."', node.span);
                    }
                    const amountProp = getProp(node.props, "AMOUNT");
                    if (amountProp !== undefined && typeof amountProp.value === "string") {
                        const fieldName = amountProp.value.trim();
                        const known = [...byName.values()].some((t) => t.fields.some((f) => f.name === fieldName));
                        if (!known) {
                            this.reportError("KL3061", `PAYBUTTON AMOUNT "${fieldName}" names no FIELD on any DATA table: AMOUNT picks the Payment Link matching the latest record's "${fieldName}" value`, amountProp.span);
                        }
                    }
                }
            });
        }
    }
    walkNodes(nodes, context, inputIds) {
        for (const node of nodes) {
            switch (node.kind) {
                case "Leaf": {
                    if (!KNOWN_LEAF_TAGS.has(node.tag)) {
                        this.reportError("KL3001", `Unknown command "${node.tag}"`, node.span);
                    }
                    // Spec 3.7 heading style overrides.
                    if (node.props && node.props.length > 0) {
                        this.checkUnknownProps(node.props, new Set(["SIZE", "WEIGHT", "COLOR", "ALIGN", "MARGINTOP", "MARGINBOTTOM", "FONT", "CLASS"]), node.tag);
                        this.checkDuplicateProps(node.props, node.tag);
                        this.checkStyleValues(node.props);
                        this.checkClassRefs(node.props, node.tag);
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
                                this.reportError("KL3028", `ACCENT segment "${accent.text}" does not occur in the ${node.tag} text "${node.text}" at or after position ${cursor}: segments must occur in order and must not overlap`, accent.span, {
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
                                });
                            }
                            else {
                                cursor = at + accent.text.length;
                            }
                            if (accent.link !== undefined && !isValidUrl(accent.link)) {
                                this.reportError("KL3003", `Invalid ACCENT LINK "${accent.link}": use an http:, https:, mailto:, tel: or relative URL`, accent.span);
                            }
                            if (accent.weight !== undefined && !/^(bold|normal|[1-9]00)$/i.test(accent.weight.trim())) {
                                this.reportError("KL3010", `Invalid ACCENT WEIGHT "${accent.weight}": expected "bold", "normal" or a weight such as "700"`, accent.span);
                            }
                            if (!isValidColorValue(accent.color) && !isValidAccentGradient(accent.color)) {
                                this.reportError("KL3028", `Invalid ACCENT colour "${accent.color}": use a CSS colour such as "#1B5FD9" or a linear gradient such as "linear-gradient(92deg,#2EE6A8,#7C6CFF)" (spec 3.9)`, accent.span, {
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
                                });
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
                        this.reportWarning("KL3020", `${node.tag} inside SIDEBAR: a sidebar holds H3 group headings and LINK chapters`, node.span);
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
                        this.checkClassRefs(instanceProps, node.tag);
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
                        if (node.children.length < 2 || node.children.length > 6) {
                            this.reportWarning("KL3025", `COLUMNS has ${node.children.length} column ${node.children.length === 1 ? "child" : "children"}: a columns row holds 2 to 6 columns (each a DIV or SECTION)`, node.span);
                        }
                        for (const child of node.children) {
                            if (!(child.kind === "Container" && (child.tag === "DIV" || child.tag === "SECTION"))) {
                                this.reportWarning("KL3025", "COLUMNS child is not a DIV or SECTION: wrap each column's content in a DIV or SECTION", child.span);
                            }
                        }
                    }
                    if (node.tag === "CAROUSEL") {
                        const slides = node.children.filter((c) => c.kind === "Slide");
                        if (slides.length === 0) {
                            this.reportWarning("KL3025", "CAROUSEL has no SLIDE children: add SLIDE blocks with SOURCE and ALT", node.span);
                        }
                        for (const child of node.children) {
                            if (child.kind !== "Slide") {
                                this.reportWarning("KL3025", "CAROUSEL child is not a SLIDE: a carousel holds SLIDE blocks only", child.span);
                            }
                        }
                    }
                    // Hero background needs an accessible description (KL3027).
                    const bgImage = getProp(instanceProps, "BACKGROUNDIMAGE") ??
                        this.styleRuleProp(node.tag, "BACKGROUNDIMAGE");
                    if (bgImage !== undefined) {
                        const bgAlt = getProp(instanceProps, "BGALT") ?? this.styleRuleProp(node.tag, "BGALT");
                        if (bgAlt === undefined) {
                            this.reportWarning("KL3027", `${node.tag} has a BACKGROUNDIMAGE but no BGALT: add BGALT "…" describing the background image for screen readers and search engines`, node.span);
                        }
                    }
                    if (node.tag === "ROW" && !context.inTable) {
                        this.reportWarning("KL3020", "ROW outside TABLE: rows only render inside a TABLE", node.span);
                    }
                    if (node.tag === "TABLE") {
                        for (const child of node.children) {
                            if (!(child.kind === "Container" && child.tag === "ROW")) {
                                this.reportWarning("KL3020", "TABLE child is not a ROW: wrap table content in ROW blocks of CELL leaves", child.span);
                            }
                        }
                    }
                    if (node.tag === "SIDEBAR") {
                        if (!context.topLevel) {
                            this.reportWarning("KL3020", "SIDEBAR is not a direct child of BODY: it renders inline instead of as the page sidebar", node.span);
                        }
                        for (const child of node.children) {
                            const ok = (child.kind === "Leaf" && child.tag === "H3") || child.kind === "Link";
                            if (!ok) {
                                this.reportWarning("KL3020", "SIDEBAR child is not H3 or LINK: a sidebar holds H3 group headings and LINK chapters", child.span);
                            }
                        }
                    }
                    if (context.inSidebar) {
                        this.reportWarning("KL3020", `${node.tag} inside SIDEBAR: a sidebar holds H3 group headings and LINK chapters`, node.span);
                    }
                    this.walkNodes(node.children, {
                        inList: context.inList || node.tag === "LIST",
                        inForm: context.inForm,
                        inRow: node.tag === "ROW" ? true : context.inRow && node.tag !== "TABLE",
                        inTable: node.tag === "TABLE" ? true : context.inTable,
                        inSidebar: node.tag === "SIDEBAR" ? true : context.inSidebar,
                        inCarousel: node.tag === "CAROUSEL" ? true : context.inCarousel,
                        topLevel: false,
                    }, inputIds);
                    break;
                }
                case "Form": {
                    this.checkForm(node);
                    this.walkNodes(node.children, { ...context, inForm: true, topLevel: false }, inputIds);
                    break;
                }
                case "Include": {
                    // Expansion replaces INCLUDEs before analysis; a survivor
                    // means analysis ran without the expansion phase.
                    this.reportError("KL3038", `INCLUDE "${node.path}" was not expanded: compile through the full compiler pipeline (CLI or project build) so partials resolve`, node.span);
                    break;
                }
                case "Slot": {
                    this.reportError("KL3039", `SLOT "${node.name}" outside a LAYOUT file: slots only belong in layout BODYs, where the page content replaces them`, node.span);
                    break;
                }
                case "Pages": {
                    this.reportWarning("KL3039", "PAGES was not expanded: it needs the project page list from kelik.json \"pages\" (compile through a project build)", node.span);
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
                case "DataForm":
                case "DataStats": {
                    // Kelik Data views are validated by checkData (KL3030–3037).
                    break;
                }
                case "Use": {
                    // Expansion replaces USEs before analysis; a survivor
                    // means analysis ran without the expansion phase.
                    this.reportError("KL3070", `USE "${node.component}" was not expanded: compile through the full compiler pipeline so COMPONENT templates resolve`, node.span);
                    break;
                }
                case "Tabs": {
                    for (const tab of node.tabs) {
                        this.walkNodes(tab.children, { ...context, topLevel: false }, inputIds);
                    }
                    break;
                }
                case "Playground": {
                    // Spec 3.9: presets hold source text only; nothing to walk.
                    break;
                }
                case "Accordion": {
                    for (const item of node.items) {
                        this.walkNodes(item.children, { ...context, topLevel: false }, inputIds);
                    }
                    break;
                }
                case "Modal": {
                    this.walkNodes(node.children, { ...context, topLevel: false }, inputIds);
                    break;
                }
                case "Countdown":
                case "OpenHours": {
                    // Leaf widgets: validated by checkInteractions (KL3047–3049).
                    break;
                }
                case "Call":
                case "PayButton": {
                    // Spec 3.7 leaves: validated by checkActionsAndPayments
                    // (KL3059/KL3061); nothing nested to walk.
                    break;
                }
                default: {
                    // Defensive: the parser only builds known kinds, but a
                    // hand-built AST could carry anything.
                    const unknown = node;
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
    checkPluginNode(node, context, inputIds) {
        const command = this.registry?.get(node.name);
        if (command === undefined) {
            this.reportError("KL3015", `Unknown plugin command ${node.name} — register the plugin or check the name`, node.span);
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
                    this.reportError("KL3002", `Missing required property ${spec.name} in ${label}`, node.span, missingPropFix(node.span, spec.name, label));
                }
                continue;
            }
            if (spec.type === "boolean" && typeof prop.value !== "boolean") {
                this.reportError("KL3010", `Property ${spec.name} in ${label} must be a boolean (TRUE or FALSE), found a string`, prop.span);
            }
            else if (spec.type === "string" && typeof prop.value !== "string") {
                this.reportError("KL3010", `Property ${spec.name} in ${label} must be a string, found a boolean`, prop.span);
            }
            else if (spec.values !== undefined &&
                spec.values.length > 0 &&
                typeof prop.value === "string" &&
                !spec.values.some((v) => v.toUpperCase() === prop.value.trim().toUpperCase())) {
                this.reportError("KL3010", `Invalid value "${prop.value}" for ${spec.name} in ${label}: expected one of ${spec.values.join(", ")}`, prop.span);
            }
        }
        if (command.check !== undefined) {
            try {
                this.diagnostics.push(...command.check(node, pluginHelpers));
            }
            catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                this.reportError("KL3017", `Plugin command ${label} check() threw: ${message}`, node.span);
            }
        }
        this.walkNodes(node.children, context, inputIds);
    }
    checkPropBlock(node, context, inputIds) {
        const kind = node.kind;
        const label = kind.toUpperCase();
        if (!KNOWN_PROP_BLOCK_KINDS.has(kind)) {
            this.reportError("KL3001", `Unknown command "${label}"`, node.span);
            return;
        }
        this.checkUnknownProps(node.props, PROP_BLOCK_PROPS[kind], label);
        this.checkDuplicateProps(node.props, label);
        this.checkValueKinds(node.props, propBlockSpec(kind).props, label);
        this.checkClassRefs(node.props, label);
        for (const required of REQUIRED_PROPS[kind]) {
            if (getProp(node.props, required) === undefined) {
                this.reportError("KL3002", `Missing required property ${required} in ${label}`, node.span, missingPropFix(node.span, required, label));
            }
        }
        // URL safety: LINK URL, IMAGE/VIDEO SOURCE.
        this.checkUrlProp(getProp(node.props, "URL"), label);
        this.checkUrlProp(getProp(node.props, "SOURCE"), label);
        if (kind === "Button") {
            const variant = getProp(node.props, "VARIANT");
            if (variant !== undefined) {
                const value = typeof variant.value === "string" ? variant.value.trim().toLowerCase() : "";
                if (!BUTTON_VARIANTS.includes(value)) {
                    const closest = closestMatch(value, BUTTON_VARIANTS);
                    this.reportError("KL3010", `Invalid VARIANT "${String(variant.value)}" in BUTTON: expected one of ${BUTTON_VARIANTS.join(", ")}`, variant.span, closest === null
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
                        });
                }
            }
            const action = getProp(node.props, "ACTION");
            if (action !== undefined) {
                const value = typeof action.value === "string" ? action.value.trim().toUpperCase() : "";
                if (!ALLOWED_ACTIONS.has(value)) {
                    const closest = closestMatch(value, ACTIONS);
                    this.reportError("KL3004", `Invalid ACTION "${String(action.value)}": only OPEN_CONTACT and SUBMIT_FORM are allowed`, action.span, closest === null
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
                        });
                }
                else if (value === "SUBMIT_FORM" && !context.inForm) {
                    this.reportError("KL3004", "ACTION SUBMIT_FORM only works on a BUTTON inside a FORM", action.span);
                }
                else if (value === "OPEN_CONTACT" && !this.pageHasForm) {
                    // Not an error: the runtime falls back to a mailto: link.
                    this.reportWarning("KL3004", "ACTION OPEN_CONTACT has no FORM on this page: the button will fall back to an email link", action.span);
                }
            }
        }
        if (kind === "Image") {
            // Spec 3.6: missing ALT is KL3014 (error) from the
            // accessibility checks in a11y.ts, with a machine fix.
            // Spec 3.0 size validation for WIDTH / HEIGHT / RADIUS.
            const sizeCheck = (name, auto, example) => {
                const prop = getProp(node.props, name);
                if (prop !== undefined && typeof prop.value === "string" && !isImageSize(prop.value, auto)) {
                    this.reportError("KL3026", `Invalid ${name} "${prop.value}" in IMAGE: expected a size such as "${example}" (px, em, rem or %)`, prop.span, {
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
                    });
                }
            };
            sizeCheck("WIDTH", false, "600px");
            sizeCheck("HEIGHT", true, "340px");
            sizeCheck("RADIUS", false, "12px");
            const position = getProp(node.props, "POSITION");
            if (position !== undefined && typeof position.value === "string") {
                const value = position.value.trim().toLowerCase();
                const pctPosition = /^[0-9.]+%\s+[0-9.]+%$/.test(value);
                if (!IMAGE_POSITIONS.includes(value) && !pctPosition) {
                    const closest = closestMatch(value, [...IMAGE_POSITIONS]);
                    this.reportError("KL3010", `Invalid POSITION "${position.value}" in IMAGE: expected one of ${IMAGE_POSITIONS.join(", ")}`, position.span, closest === null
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
                        });
                }
            }
        }
        if (kind === "Slide") {
            if (!context.inCarousel) {
                this.reportWarning("KL3025", "SLIDE outside CAROUSEL: slides only rotate inside a CAROUSEL (this one renders as an image with its caption)", node.span);
            }
            // Spec 3.6: missing ALT is KL3014 (error) from a11y.ts.
        }
        // Spec 3.0 WIDTH "full" | size on BUTTON and LINK.
        if (kind === "Button" || kind === "Link") {
            const width = getProp(node.props, "WIDTH");
            if (width !== undefined && typeof width.value === "string") {
                const value = width.value.trim().toLowerCase();
                if (value !== "full" && !isSize(value)) {
                    this.reportError("KL3010", `Invalid WIDTH "${width.value}" in ${label}: expected "full" or a size such as "220px"`, width.span, {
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
                    });
                }
            }
            const radius = getProp(node.props, "RADIUS");
            if (radius !== undefined && typeof radius.value === "string" && !isSize(radius.value)) {
                this.reportError("KL3026", `Invalid RADIUS "${radius.value}" in ${label}: expected a size such as "999px"`, radius.span);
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
                    this.reportError("KL3008", `Invalid INPUT TYPE "${String(type.value)}": allowed types are TEXT, EMAIL, PASSWORD, NUMBER, TEL and DATE`, type.span, closest === null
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
                        });
                }
            }
            const name = getProp(node.props, "NAME");
            if (name !== undefined && typeof name.value === "string") {
                const id = slugify(name.value);
                if (inputIds.has(id)) {
                    this.reportError("KL3013", `Duplicate generated element ID "${id}": another INPUT NAME already produces this ID`, name.span);
                }
                else {
                    inputIds.set(id, name);
                }
            }
        }
    }
}
export function analyze(ast, registry, options = {}) {
    const analyzer = new Analyzer(registry, options);
    if (ast.page !== null) {
        analyzer.analyzePage(ast.page);
    }
    return analyzer.diagnostics;
}
