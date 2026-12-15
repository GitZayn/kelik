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
import { isUtilityClass } from "./utility-classes.js";
import { ACTIONS, BUSINESS_PROPS as BUSINESS_PROP_SPECS, CURSORS, PLACEMENTS, QUERY_BUILTIN_FIELDS, QUERY_BUILTIN_SOURCES, QUERY_ORDERS, QUERY_SORTS, isValidTransition, ALIGN_SELF_VALUES, FLIP_VALUES, isValidClipPath, isValidCustomAttrName, isValidCustomAttrValue, isValidMask, BUSINESS_TYPES, BUTTON_VARIANTS, COMMANDS, FIELD_TYPES, FORM_PROPS as FORM_PROP_SPECS, HEAD_PROPS as HEAD_PROP_SPECS, IMAGE_POSITIONS, INPUT_TYPES, LOGIN_MODES, REPO_VISIBILITIES, SHADOW_PRESETS, STYLE_PROPS as STYLE_PROP_SPECS, SUBMIT_MODES, TARGETS, TEXT_TRANSFORMS, commandByName, propNamesOf, requiredPropNamesOf, } from "./grammar.js";
import { closestMatch } from "./fixes.js";
import { isAllowedUrl, isSafeCssValue } from "./safety.js";
import { getProp, walkBody } from "./ast.js";
import { pluginHelpers } from "./plugins.js";
import { headExtras, validateHeadExtras } from "./head-extras.js";
import { globalCssFromAst, validateGlobalCss } from "./global-css.js";
import { NAMED_COLOR_NAMES, contrastRatio, parseBudget, parseRequestBudget } from "./proof.js";
import { EFFECT_HOST_TAGS, EFFECT_KINDS, EFFECT_OPTIONS, PARTICLE_MAX_COUNT, PARTICLE_PAGE_MAX, containerEffects, effectChildren, resolveEffect, revealTargets, } from "./effects/model.js";
import { ID_VERBS, REVEAL_KINDS, fieldSlug, interactionInventory, isValidId, parseClickAction, parseCountdownTarget, parseHours, parseShowIf, } from "./interactions/model.js";
import { POPUP_PROP_NAMES, parseDisplayCondition, parsePopupDevices, parsePopupFrequency, parsePopupReferrers, parsePopupSchedule, parsePopupTriggers, } from "./display/model.js";
import { validateFontDef } from "./assets/fonts.js";
import { a11yIssues } from "./a11y.js";
import { LIVE_PROP_BLOCK_KINDS, LIVE_REFRESH_MAX, LIVE_REFRESH_MIN, LIVE_TEMPLATE_KINDS, bindingIsLive, extractPlaceholders, isLiveExposedField, resolveLiveReadUrl, tableIsLive, templatePlaceholders, } from "./live/model.js";
import { extractDataSchema, isSupabaseSecretKey, jwtRoleClaim } from "./data/schema.js";
import { CUSTOM_HEIGHT_RE, CUSTOM_NAME_RE, forbiddenCustomCode } from "./custom.js";
import { AGENT_FORBIDDEN_TOOLS, AGENT_NAME_RE, AGENT_TOOLS } from "./agent-task.js";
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
    Audio: "AUDIO",
};
function propBlockSpec(kind) {
    const spec = commandByName(PROP_BLOCK_COMMAND_NAMES[kind]);
    if (spec === undefined)
        throw new Error(`grammar.ts is missing command for ${kind}`);
    return spec;
}
const DISPLAY_PROP_NAMES = ["SHOWWHEN", "HIDEWHEN"];
const PROP_BLOCK_PROPS = {
    Image: new Set([...propNamesOf(propBlockSpec("Image")), ...DISPLAY_PROP_NAMES]),
    Link: new Set([...propNamesOf(propBlockSpec("Link")), ...DISPLAY_PROP_NAMES]),
    Button: new Set([...propNamesOf(propBlockSpec("Button")), ...DISPLAY_PROP_NAMES]),
    Input: new Set([...propNamesOf(propBlockSpec("Input")), ...DISPLAY_PROP_NAMES]),
    Video: new Set([...propNamesOf(propBlockSpec("Video")), ...DISPLAY_PROP_NAMES]),
    Audio: new Set([...propNamesOf(propBlockSpec("Audio")), ...DISPLAY_PROP_NAMES]),
    Slide: new Set([...propNamesOf(propBlockSpec("Slide")), ...DISPLAY_PROP_NAMES]),
};
const REQUIRED_PROPS = {
    Image: requiredPropNamesOf(propBlockSpec("Image")),
    Link: requiredPropNamesOf(propBlockSpec("Link")),
    Button: requiredPropNamesOf(propBlockSpec("Button")),
    Input: requiredPropNamesOf(propBlockSpec("Input")),
    Video: requiredPropNamesOf(propBlockSpec("Video")),
    Audio: requiredPropNamesOf(propBlockSpec("Audio")),
    Slide: requiredPropNamesOf(propBlockSpec("Slide")),
};
/* Spec 3.0 size validation (KL3026), extended spec 3.10. */
const LENGTH_UNITS = ["px", "%", "em", "rem", "vw", "vh", "ch"];
const LENGTH_NUMBER = String.raw `(?:\d+(?:\.\d+)?|\.\d+)`;
const SIZE_RE = new RegExp(`^-?${LENGTH_NUMBER}(?:px|em|rem|vw|vh|ch|%)$`);
const SIZE_NONNEG_RE = new RegExp(`^${LENGTH_NUMBER}(?:px|em|rem|vw|vh|ch|%)$`);
/** IMAGE sizes also accept a bare number (legacy px spelling, e.g. WIDTH "800"). */
const IMAGE_SIZE_RE = new RegExp(`^${LENGTH_NUMBER}(?:px|em|rem|vw|vh|ch|%)?$`);
const PX_ONLY_RE = new RegExp(`^${LENGTH_NUMBER}px$`);
function isBareZero(value) {
    return /^-?0(?:\.0+)?$/.test(value.trim());
}
function isSize(value, opts = {}) {
    const v = value.trim().toLowerCase();
    if (opts.auto && v === "auto")
        return true;
    if (isBareZero(v))
        return true;
    return (opts.negative ? SIZE_RE : SIZE_NONNEG_RE).test(v);
}
function isImageSize(value, auto = false) {
    const v = value.trim().toLowerCase();
    if (auto && v === "auto")
        return true;
    return IMAGE_SIZE_RE.test(v);
}
/** Split on top-level commas (commas inside parentheses stay). */
function splitTopLevel(value) {
    const parts = [];
    let depth = 0;
    let current = "";
    for (const ch of value) {
        if (ch === "(")
            depth += 1;
        else if (ch === ")")
            depth -= 1;
        if (ch === "," && depth === 0) {
            parts.push(current);
            current = "";
        }
        else {
            current += ch;
        }
    }
    parts.push(current);
    return parts;
}
function isClampLength(value, opts = {}) {
    const match = /^clamp\((.*)\)$/i.exec(value.trim());
    if (match === null)
        return false;
    const parts = splitTopLevel(match[1]).map((p) => p.trim());
    return parts.length === 3 && parts.every((p) => isSize(p, opts));
}
const UNIT_ALIASES = {
    pixel: "px",
    pixels: "px",
    pxs: "px",
    percent: "%",
    percentage: "%",
    pc: "%",
    ems: "em",
    rems: "rem",
    vws: "vw",
    vhs: "vh",
    chs: "ch",
    frs: "fr",
};
/**
 * Suggest a corrected length for an invalid one: "17pixels" →
 * "17px", "50percent" → "50%", a bare nonzero number gains "px".
 * Returns null when no mechanical correction is sensible.
 */
function suggestLength(value, allowedUnits = LENGTH_UNITS) {
    const v = value.trim();
    const match = new RegExp(`^(-?${LENGTH_NUMBER})([a-z%]*)$`, "i").exec(v);
    if (match === null)
        return null;
    const number = match[1];
    const unitRaw = match[2].toLowerCase();
    if (unitRaw === "") {
        return allowedUnits.includes("px") ? `${number}px` : null;
    }
    const alias = UNIT_ALIASES[unitRaw];
    if (alias !== undefined && allowedUnits.includes(alias))
        return `${number}${alias}`;
    const closest = closestMatch(unitRaw, allowedUnits, 2);
    return closest === null ? null : `${number}${closest}`;
}
/** Suggest corrected text for a whitespace-separated length list. */
function suggestLengthList(value, allowedUnits = LENGTH_UNITS) {
    const parts = value.trim().split(/\s+/);
    let changed = false;
    const fixed = parts.map((part) => {
        if (isSize(part, { negative: true }) || part.toLowerCase() === "auto")
            return part;
        const suggestion = suggestLength(part, allowedUnits);
        if (suggestion !== null)
            changed = true;
        return suggestion ?? part;
    });
    return changed ? fixed.join(" ") : null;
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
const NAMED_COLOR_SET = new Set(NAMED_COLOR_NAMES);
const COLOR_NUMBER = String.raw `[+-]?(?:\d+(?:\.\d+)?|\.\d+)`;
/** One rgb() channel: a number or a percentage (CSS clamps out-of-range values). */
function isColorChannel(part) {
    return new RegExp(`^${COLOR_NUMBER}%?$`).test(part.trim());
}
/** One hsl() saturation/lightness component: a percentage. */
function isColorPercent(part) {
    return new RegExp(`^${COLOR_NUMBER}%$`).test(part.trim());
}
/** One hsl() hue: a number, optionally with an angle unit. */
function isColorHue(part) {
    return new RegExp(`^${COLOR_NUMBER}(?:deg|grad|rad|turn)?$`, "i").test(part.trim());
}
/** An alpha component: a number or a percentage. */
function isColorAlpha(part) {
    return isColorChannel(part);
}
/**
 * Strict CSS colour check (spec 3.10): #RGB/#RGBA/#RRGGBB/
 * #RRGGBBAA, rgb()/rgba()/hsl()/hsla() with valid components
 * (comma or space/slash syntax), or a CSS named colour. Anything
 * else — a 5-digit hex, an unknown word, a malformed function —
 * is invalid and must never pass silently into CSS.
 */
function isValidColorValue(value) {
    const v = value.trim();
    if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v))
        return true;
    if (NAMED_COLOR_SET.has(v.toLowerCase()))
        return true;
    const fn = /^(rgb|rgba|hsl|hsla)\((.*)\)$/is.exec(v);
    if (fn === null)
        return false;
    const name = fn[1].toLowerCase();
    const inner = fn[2].trim();
    let components;
    let alpha;
    if (inner.includes(",")) {
        const parts = inner.split(",").map((p) => p.trim());
        const expected = name === "rgb" || name === "hsl" ? 3 : 4;
        if (parts.length !== expected)
            return false;
        components = parts.slice(0, 3);
        alpha = parts[3];
    }
    else {
        const slash = inner.split("/");
        if (slash.length > 2)
            return false;
        components = slash[0].trim().split(/\s+/).filter((p) => p !== "");
        if (components.length !== 3)
            return false;
        alpha = slash[1]?.trim();
        if (alpha !== undefined && alpha === "")
            return false;
    }
    if (alpha !== undefined && !isColorAlpha(alpha))
        return false;
    if (name.startsWith("rgb"))
        return components.every(isColorChannel);
    return (isColorHue(components[0]) &&
        isColorPercent(components[1]) &&
        isColorPercent(components[2]));
}
/**
 * Suggest the nearest valid colour for an invalid one: a 5-digit
 * hex gains its last digit repeated ("#0B6E4" → "#0B6E44"), a
 * 7-digit hex drops its last digit, a misspelled named colour
 * snaps to the closest CSS keyword, and a few mechanical
 * function fixes (rgb with 4 comma parts → rgba, hsl percents
 * missing "%"). Returns null when nothing sensible applies.
 */
function suggestColor(value) {
    const v = value.trim();
    if (v.startsWith("#")) {
        const digits = v.slice(1).replace(/[^0-9a-fA-F]/g, "");
        if (digits.length === 0)
            return null;
        if (digits.length === 1)
            return `#${digits.repeat(3)}`;
        if (digits.length === 2)
            return `#${digits.repeat(3)}`;
        if (digits.length === 3 || digits.length === 4 || digits.length === 6 || digits.length === 8) {
            return `#${digits}`;
        }
        if (digits.length === 5)
            return `#${digits}${digits.charAt(4)}`;
        if (digits.length === 7)
            return `#${digits.slice(0, 6)}`;
        return `#${digits.slice(0, 8)}`;
    }
    if (/^[a-zA-Z]+$/.test(v)) {
        return closestMatch(v.toLowerCase(), NAMED_COLOR_NAMES);
    }
    const fn = /^(rgb|rgba|hsl|hsla)\((.*)\)$/is.exec(v);
    if (fn !== null) {
        const name = fn[1].toLowerCase();
        const inner = fn[2].trim();
        if (inner.includes(",")) {
            const parts = inner.split(",").map((p) => p.trim());
            if (name === "rgb" && parts.length === 4) {
                const fixed = `rgba(${parts.join(",")})`;
                return isValidColorValue(fixed) ? fixed : null;
            }
            if (name === "rgba" && parts.length === 3) {
                const fixed = `rgb(${parts.join(",")})`;
                return isValidColorValue(fixed) ? fixed : null;
            }
            if ((name === "hsl" || name === "hsla") && parts.length >= 3) {
                const fixedParts = parts.map((p, i) => (i === 1 || i === 2) && new RegExp(`^${COLOR_NUMBER}$`).test(p) ? `${p}%` : p);
                const fixed = `${name}(${fixedParts.join(",")})`;
                return isValidColorValue(fixed) ? fixed : null;
            }
        }
    }
    return null;
}
/** The first colour token of a gradient stop, plus the rest of the stop. */
function gradientStopColor(stop) {
    const s = stop.trim();
    if (s === "")
        return null;
    if (s.startsWith("#")) {
        const match = /^#[^\s]+/.exec(s);
        if (match === null)
            return null;
        return { color: match[0], rest: s.slice(match[0].length).trim() };
    }
    const fn = /^(rgba?|hsla?)\(/i.exec(s);
    if (fn !== null) {
        let depth = 0;
        for (let i = fn[0].length - 1; i < s.length; i += 1) {
            if (s.charAt(i) === "(")
                depth += 1;
            else if (s.charAt(i) === ")") {
                depth -= 1;
                if (depth === 0)
                    return { color: s.slice(0, i + 1), rest: s.slice(i + 1).trim() };
            }
        }
        return null;
    }
    const word = /^[a-zA-Z]+/.exec(s);
    if (word === null)
        return null;
    return { color: word[0], rest: s.slice(word[0].length).trim() };
}
/** A gradient stop position: a length or percentage (up to two per stop). */
function isGradientPosition(part) {
    return isSize(part, { negative: true });
}
/**
 * Strict gradient check (spec 3.10): one or more linear/radial
 * gradient layers whose colour stops are all valid colours.
 * Returns the first invalid stop colour, or null when valid.
 */
function invalidGradientColor(value) {
    const v = value.trim();
    if (!/^[0-9a-zA-Z#.,%\s()/-]+$/.test(v))
        return v;
    const layers = splitTopLevel(v).map((l) => l.trim()).filter((l) => l !== "");
    if (layers.length === 0)
        return v;
    for (const layer of layers) {
        const match = /^(linear|radial)-gradient\((.*)\)$/is.exec(layer);
        if (match === null)
            return layer;
        const kind = match[1].toLowerCase();
        const parts = splitTopLevel(match[2]).map((p) => p.trim()).filter((p) => p !== "");
        if (parts.length === 0)
            return layer;
        let start = 0;
        const first = parts[0].toLowerCase();
        if (kind === "linear") {
            if (/^-?[0-9.]+(deg|grad|rad|turn)$/.test(first) || /^to\s+/.test(first))
                start = 1;
        }
        else if (/^(circle|ellipse)\b/.test(first) ||
            /\bat\b/.test(first) ||
            /^[0-9.]+(px|%|em|rem|vw|vh|ch)(\s+[0-9.]+(px|%|em|rem|vw|vh|ch))?$/.test(first) ||
            /^(closest|farthest)-(side|corner)$/.test(first)) {
            start = 1;
        }
        const stops = parts.slice(start);
        if (stops.length < 2)
            return layer;
        for (const stop of stops) {
            const parsed = gradientStopColor(stop);
            if (parsed === null)
                return stop;
            if (!isValidColorValue(parsed.color))
                return parsed.color;
            if (parsed.rest !== "") {
                const positions = parsed.rest.split(/\s+/).filter((p) => p !== "");
                if (positions.length > 2 || !positions.every(isGradientPosition))
                    return stop;
            }
        }
    }
    return null;
}
function isValidGradient(value) {
    return invalidGradientColor(value) === null;
}
/** Suggest a corrected gradient by fixing its first invalid stop colour. */
function suggestGradient(value) {
    const bad = invalidGradientColor(value);
    if (bad === null)
        return null;
    const fixed = suggestColor(bad);
    if (fixed === null)
        return null;
    const replaced = value.replace(bad, fixed);
    return isValidGradient(replaced) ? replaced : null;
}
/**
 * Spec 3.9: an ACCENT colour may be a linear gradient for gradient
 * text. Spec 3.10: every stop must be a valid colour.
 */
export function isValidAccentGradient(value) {
    const v = value.trim();
    if (!/^linear-gradient\(/i.test(v))
        return false;
    return isValidGradient(v);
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
    const arg = (field.type.toUpperCase() === "CHOICE" || field.type.toUpperCase() === "ENUM") &&
        field.choices &&
        field.choices.length > 0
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
 * Anything else — javascript:, data:text/html, vbscript:, and the
 * protocol-relative forms //host, \\host, /\host (browsers resolve
 * them cross-origin) — is rejected. Detection runs on a
 * control-stripped copy (see safety.ts) so obfuscations like
 * " java\tscript:" cannot slip past.
 */
const isValidUrl = isAllowedUrl;
/** Normalise a public page path: no leading ./ or /, forward slashes. */
export function normalizePagePath(path) {
    return path
        .replace(/\\/g, "/")
        .replace(/^\.?\//, "")
        .replace(/^\//, "")
        .replace(/^src\//, "")
        .replace(/\.kelik$/i, ".html");
}
/** Home aliases: every site has a home page, however it is spelled. */
const HOME_LINK_ALIASES = new Set([
    "index.html", "index.htm", "index", "home.html", "home.htm", "home", "", ".",
]);
/**
 * Canonical key for comparing a link target with a known page:
 * the same page spelled "Home2", "home2.html", "Home2.html",
 * "src/home2.kelik", "home2/" or "home2/index.html" is one page.
 * Studio menu items are typed by hand (label-style "Home2",
 * source-style "src/builder-page.kelik"), so link checking must
 * accept every spelling of a real page — the same lesson as the
 * index.kelik home-link fix — while a different stem still fails.
 */
export function canonicalPageKey(path) {
    return normalizePagePath(path.trim())
        .toLowerCase()
        .replace(/\/+$/, "")
        .replace(/\/index\.html?$/, "")
        .replace(/\.html?$/, "");
}
/**
 * Resolve a link target to a local page path, or null when the
 * target is not a checkable local page (external URL, mailto/tel,
 * same-page anchor, asset path). `.html`/`.htm` targets are
 * always pages; extensionless targets count as pages only in
 * authoritative project mode.
 */
export function localPageTarget(rawUrl, currentPage, authoritative) {
    const raw = rawUrl.trim();
    if (raw === "" || raw.startsWith("#"))
        return null;
    // BIND template placeholders ({url}, blog/{slug}.html) resolve
    // per row at render time; they are not static page targets.
    if (/\{[a-zA-Z_][a-zA-Z0-9_]*\}/.test(raw))
        return null;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw))
        return null; // http:, mailto:, tel:, …
    if (raw.startsWith("//"))
        return null;
    const pathOnly = raw.split(/[?#]/)[0];
    if (pathOnly === "")
        return null;
    const lastSegment = pathOnly.split("/").pop() ?? "";
    const isHtml = /\.html?$/i.test(lastSegment);
    const isKelik = /\.kelik$/i.test(lastSegment);
    const extensionless = !lastSegment.includes(".");
    if (!isHtml && !isKelik && !(authoritative && extensionless))
        return null;
    // Resolve against the current page's directory.
    const segments = [];
    if (!pathOnly.startsWith("/")) {
        const dir = (currentPage ?? "").split("/").slice(0, -1);
        segments.push(...dir);
    }
    for (const segment of pathOnly.split("/")) {
        if (segment === "" || segment === ".")
            continue;
        if (segment === "..")
            segments.pop();
        else
            segments.push(segment);
    }
    let resolved = segments.join("/").replace(/\.kelik$/i, ".html");
    if (authoritative && extensionless && !/\.html?$/i.test(resolved)) {
        // Extensionless page links resolve to "<path>.html" in project mode;
        // the caller also accepts the bare form via its page set.
        return resolved;
    }
    return resolved;
}
class Analyzer {
    diagnostics = [];
    registry;
    /** Repository visibility recorded by `kelik db create` (kelik.json "data"). */
    dataRepos;
    /** Known project pages for local-link checking (spec 3.10). */
    knownPages;
    /** Live-Data project configuration (kelik.json "live", spec 3.12). */
    liveConfig;
    /** Spans already diagnosed by the central colour/length checks. */
    colourLengthSpans = new Set();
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
        this.knownPages = options.knownPages;
        this.liveConfig = options.live;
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
    /** Fix replacing a whole prop line with `NAME "value"`. */
    replacePropFix(prop, newValue, description) {
        return {
            description,
            edits: [
                {
                    line: prop.span.line,
                    column: prop.span.column,
                    endLine: prop.span.endLine,
                    endColumn: prop.span.endColumn,
                    newText: `${prop.name} "${newValue}"`,
                },
            ],
        };
    }
    /** True when this prop+code was already diagnosed centrally. */
    colourLengthSeen(code, prop) {
        const key = `${code}:${prop.span.line}:${prop.span.column}:${prop.span.endLine}:${prop.span.endColumn}`;
        if (this.colourLengthSpans.has(key))
            return true;
        this.colourLengthSpans.add(key);
        return false;
    }
    /** KL3093 for a plain colour prop (BACKGROUND also allows gradients). */
    checkColourProp(prop, context) {
        if (typeof prop.value !== "string")
            return;
        if (prop.token !== undefined && prop.value === "")
            return; // KL3056 covers unresolved tokens
        const value = prop.value.trim();
        if (prop.name === "BACKGROUND") {
            if (isValidColorValue(value) || isValidGradient(value))
                return;
            if (this.colourLengthSeen("KL3093", prop))
                return;
            const suggestion = /gradient\(/i.test(value) ? suggestGradient(value) : suggestColor(value);
            this.reportError("KL3093", `Invalid BACKGROUND "${prop.value}" in ${context}: expected a CSS colour such as "#0B6E4F" or a gradient whose stops are valid colours, e.g. "linear-gradient(170deg,#102F63,#0D2B5C)"`, prop.span, suggestion === null
                ? undefined
                : this.replacePropFix(prop, suggestion, `Change BACKGROUND to "${suggestion}"`));
            return;
        }
        if (isValidColorValue(value))
            return;
        if (this.colourLengthSeen("KL3093", prop))
            return;
        const suggestion = suggestColor(value) ?? "#1B5FD9";
        this.reportError("KL3093", `Invalid ${prop.name} colour "${prop.value}" in ${context}: expected #RGB, #RGBA, #RRGGBB, #RRGGBBAA, rgb()/rgba()/hsl()/hsla() with valid components, or a CSS named colour such as "navy"`, prop.span, this.replacePropFix(prop, suggestion, `Change ${prop.name} to "${suggestion}"`));
    }
    /** Border shorthands: KL3026 for the width, KL3093 for the colour, KL3010 for the shape. */
    checkBorderProp(prop, context) {
        if (typeof prop.value !== "string")
            return;
        if (prop.token !== undefined && prop.value === "")
            return;
        const value = prop.value.trim();
        const match = /^(\S+)\s+(\S+)\s+(.+)$/s.exec(value);
        if (match === null) {
            if (!this.colourLengthSeen("KL3010", prop)) {
                this.reportError("KL3010", `Invalid ${prop.name} "${prop.value}" in ${context}: expected "1px solid #DDDDDD" (width, style solid | dashed | dotted, colour)`, prop.span);
            }
            return;
        }
        const width = match[1];
        const style = match[2].toLowerCase();
        const colour = match[3].trim();
        if (!["solid", "dashed", "dotted"].includes(style)) {
            if (!this.colourLengthSeen("KL3010", prop)) {
                const closest = closestMatch(style, ["solid", "dashed", "dotted"]);
                this.reportError("KL3010", `Invalid ${prop.name} "${prop.value}" in ${context}: border style must be solid, dashed or dotted`, prop.span, closest === null
                    ? undefined
                    : this.replacePropFix(prop, `${width} ${closest} ${colour}`, `Change the border style to "${closest}"`));
            }
            return;
        }
        if (!PX_ONLY_RE.test(width) && !isBareZero(width)) {
            if (!this.colourLengthSeen("KL3026", prop)) {
                const suggestedWidth = suggestLength(width, ["px"]) ?? "1px";
                this.reportError("KL3026", `Invalid ${prop.name} width "${width}" in ${context}: expected a px width such as "1px"`, prop.span, this.replacePropFix(prop, `${suggestedWidth} ${style} ${colour}`, `Change the border width to "${suggestedWidth}"`));
            }
        }
        if (!isValidColorValue(colour)) {
            if (!this.colourLengthSeen("KL3093", prop)) {
                const suggestion = suggestColor(colour) ?? "#DDDDDD";
                this.reportError("KL3093", `Invalid ${prop.name} colour "${colour}" in ${context}: expected a CSS colour such as "#DDDDDD" or "rgba(0,0,0,0.2)"`, prop.span, this.replacePropFix(prop, `${width} ${style} ${suggestion}`, `Change the border colour to "${suggestion}"`));
            }
        }
    }
    /** SHADOW: preset, or "x y blur [spread] colour" (KL3026 lengths, KL3093 colour, KL3010 shape). */
    checkShadowProp(prop, context) {
        if (typeof prop.value !== "string")
            return;
        if (prop.token !== undefined && prop.value === "")
            return;
        const value = prop.value.trim();
        if (SHADOW_PRESETS.includes(value.toLowerCase()))
            return;
        const tokens = value.split(/\s+/).filter((t) => t !== "");
        const lengthLike = (t) => new RegExp(`^-?${LENGTH_NUMBER}[a-z%]*$`, "i").test(t);
        let count = 0;
        while (count < tokens.length && count < 4 && lengthLike(tokens[count]))
            count += 1;
        if (count < 3 || count >= tokens.length) {
            if (!this.colourLengthSeen("KL3010", prop)) {
                this.reportError("KL3010", `Invalid SHADOW "${prop.value}" in ${context}: expected "none", "card", "soft" or an explicit shadow such as "0 10px 28px rgba(0,0,0,0.35)"`, prop.span);
            }
            return;
        }
        const lengths = tokens.slice(0, count);
        const colour = tokens.slice(count).join(" ");
        const badLength = lengths.find((t) => !isBareZero(t) && !new RegExp(`^-?${LENGTH_NUMBER}(?:px)?$`).test(t));
        if (badLength !== undefined) {
            if (!this.colourLengthSeen("KL3026", prop)) {
                const fixedLengths = lengths.map((t) => isBareZero(t) || new RegExp(`^-?${LENGTH_NUMBER}(?:px)?$`).test(t) ? t : (suggestLength(t, ["px"]) ?? t));
                this.reportError("KL3026", `Invalid SHADOW length "${badLength}" in ${context}: shadow offsets use px, e.g. "0 10px 28px rgba(0,0,0,0.35)"`, prop.span, this.replacePropFix(prop, `${fixedLengths.join(" ")} ${colour}`, "Use px shadow offsets"));
            }
        }
        if (!isValidColorValue(colour)) {
            if (!this.colourLengthSeen("KL3093", prop)) {
                const suggestion = suggestColor(colour) ?? "rgba(0,0,0,0.35)";
                this.reportError("KL3093", `Invalid SHADOW colour "${colour}" in ${context}: expected a CSS colour such as "rgba(0,0,0,0.35)"`, prop.span, this.replacePropFix(prop, `${lengths.join(" ")} ${suggestion}`, `Change the shadow colour to "${suggestion}"`));
            }
        }
    }
    /** OVERLAY: "dark", "light", or a colour (KL3093 otherwise). */
    checkOverlayProp(prop, context) {
        if (typeof prop.value !== "string")
            return;
        if (prop.token !== undefined && prop.value === "")
            return;
        const value = prop.value.trim();
        if (/^(dark|light)$/i.test(value) || isValidColorValue(value))
            return;
        if (this.colourLengthSeen("KL3093", prop))
            return;
        const suggestion = suggestColor(value) ?? closestMatch(value.toLowerCase(), ["dark", "light", ...NAMED_COLOR_NAMES]) ?? "dark";
        this.reportError("KL3093", `Invalid OVERLAY "${prop.value}" in ${context}: expected "dark", "light" or a CSS colour such as "rgba(1,10,30,0.6)"`, prop.span, this.replacePropFix(prop, suggestion, `Change OVERLAY to "${suggestion}"`));
    }
    /** STROKE: "<length> <colour>" (KL3026 length, KL3093 colour). */
    checkStrokeProp(prop, context) {
        if (typeof prop.value !== "string")
            return;
        if (prop.token !== undefined && prop.value === "")
            return;
        const value = prop.value.trim();
        const match = /^(\S+)\s+(.+)$/s.exec(value);
        if (match === null) {
            if (!this.colourLengthSeen("KL3093", prop)) {
                this.reportError("KL3093", `Invalid STROKE "${prop.value}" in ${context}: expected a width and colour such as "2px #0B4FC0"`, prop.span);
            }
            return;
        }
        const width = match[1];
        const colour = match[2].trim();
        const widthOk = !width.endsWith("%") && isSize(width);
        if (!widthOk) {
            if (!this.colourLengthSeen("KL3026", prop)) {
                const suggestedWidth = suggestLength(width, ["px", "em", "rem", "vw", "vh", "ch"]) ?? "2px";
                this.reportError("KL3026", `Invalid STROKE width "${width}" in ${context}: expected a length such as "2px"`, prop.span, this.replacePropFix(prop, `${suggestedWidth} ${colour}`, `Change the stroke width to "${suggestedWidth}"`));
            }
        }
        if (!isValidColorValue(colour)) {
            if (!this.colourLengthSeen("KL3093", prop)) {
                const suggestion = suggestColor(colour) ?? "#0B4FC0";
                this.reportError("KL3093", `Invalid STROKE colour "${colour}" in ${context}: expected a CSS colour such as "#0B4FC0"`, prop.span, this.replacePropFix(prop, `${width} ${suggestion}`, `Change the stroke colour to "${suggestion}"`));
            }
        }
    }
    /** KL3026 for every length-typed prop (spec 3.10). */
    checkLengthProp(prop, context) {
        if (typeof prop.value !== "string")
            return;
        if (prop.token !== undefined && prop.value === "")
            return;
        const name = prop.name;
        const value = prop.value.trim();
        const lower = value.toLowerCase();
        const parts = value.split(/\s+/).filter((p) => p !== "");
        const pxOnly = [
            "GUTTER", "SPACING", "SLIDEWIDTH", "ICONSIZE", "MINWIDTH", "ANCHOROFFSET", "INSET",
            "BLUR", "TRACKPAD", "LABELSIZE", "LIFT", "MINHEIGHT", "SIZESMALL", "WIDTHSMALL",
            "HEIGHTSMALL", "ICONGAP",
        ].includes(name);
        let ok = true;
        let expected = "";
        let fallback = "16px";
        if (pxOnly) {
            ok = PX_ONLY_RE.test(value) || isBareZero(value);
            expected = `a px value such as "20px"`;
            fallback = "20px";
        }
        else if (name === "SIZE") {
            ok = isSize(value) || isClampLength(value);
            expected = `a size such as "17px", "1.1em" or "clamp(30px,5vw,44px)" (units: px, %, em, rem, vw, vh, ch)`;
            fallback = "16px";
        }
        else if (name === "WIDTH") {
            ok = lower === "auto" || lower === "fit" || lower === "full" || isSize(value) || isClampLength(value);
            expected = `a width such as "full", "600px", "100%", "62ch", "fit" or "auto"`;
            fallback = "600px";
        }
        else if (name === "HEIGHT") {
            ok = lower === "auto" || isSize(value) || isClampLength(value);
            expected = `a height such as "340px" or "auto"`;
            fallback = "340px";
        }
        else if (name === "PADDING" || name === "PADDINGSMALL") {
            ok = parts.length >= 1 && parts.length <= 4 && parts.every((p) => isSize(p));
            expected = `1-4 sizes such as "14px" or "10px 20px"`;
            fallback = "12px";
        }
        else if (name === "MARGIN") {
            ok =
                parts.length >= 1 &&
                    parts.length <= 4 &&
                    parts.every((p) => p.toLowerCase() === "auto" || isSize(p, { negative: true }));
            expected = `1-4 sizes such as "8px" or "0px auto"`;
            fallback = "8px";
        }
        else if (["PADDINGTOP", "PADDINGRIGHT", "PADDINGBOTTOM", "PADDINGLEFT"].includes(name)) {
            ok = isSize(value);
            expected = `a size such as "24px" (units: px, %, em, rem, vw)`;
            fallback = "0px";
        }
        else if (["MARGINTOP", "MARGINBOTTOM", "MARGINLEFT", "MARGINRIGHT"].includes(name)) {
            ok = lower === "auto" || isSize(value, { negative: true });
            expected = `a size such as "24px" (negative values overlap, e.g. "-70px")`;
            fallback = "0px";
        }
        else if (name === "RADIUS") {
            ok = (parts.length === 1 || parts.length === 4) && parts.every((p) => isSize(p));
            expected = `one size such as "16px" or four per-corner sizes such as "24px 24px 0px 0px"`;
            fallback = "12px";
        }
        else if (name === "GAP") {
            ok = parts.length >= 1 && parts.length <= 2 && parts.every((p) => isSize(p));
            expected = `a gap such as "16px"`;
            fallback = "16px";
        }
        else if (name === "LINEHEIGHT") {
            ok = new RegExp(`^${LENGTH_NUMBER}$`).test(value) || isSize(value) || isClampLength(value);
            expected = `a line height such as "1.5", "24px" or "150%"`;
            fallback = "1.5";
        }
        else if (name === "LETTERSPACING") {
            ok = isSize(value);
            expected = `a size such as "2px" or "0.18em"`;
            fallback = "0px";
        }
        else if (name === "RATIOS") {
            const ratioParts = value.split(",").map((p) => p.trim()).filter((p) => p !== "");
            ok =
                ratioParts.length > 0 &&
                    ratioParts.every((p) => p.toLowerCase() === "auto" || new RegExp(`^${LENGTH_NUMBER}(?:fr|px)$`).test(p));
            expected = `comma-separated fr shares, px widths or "auto", e.g. "1.05fr,0.95fr" or "700px,412px"`;
            fallback = "1fr,1fr";
        }
        else {
            return;
        }
        if (ok)
            return;
        if (this.colourLengthSeen("KL3026", prop))
            return;
        let suggestion = null;
        if (name === "RATIOS") {
            const fixed = value
                .split(",")
                .map((p) => p.trim())
                .map((p) => p.toLowerCase() === "auto" || new RegExp(`^${LENGTH_NUMBER}(?:fr|px)$`).test(p)
                ? p
                : (suggestLength(p, ["px", "fr"]) ?? p));
            const joined = fixed.join(",");
            suggestion = joined !== value ? joined : null;
        }
        else if (/^clamp\(/i.test(value)) {
            const inner = /^clamp\((.*)\)$/is.exec(value);
            if (inner !== null) {
                const fixedParts = splitTopLevel(inner[1]).map((p) => {
                    const part = p.trim();
                    return isSize(part, { negative: true }) ? part : (suggestLength(part) ?? part);
                });
                const joined = `clamp(${fixedParts.join(",")})`;
                suggestion = isClampLength(joined) ? joined : null;
            }
        }
        else if (parts.length > 1) {
            suggestion = suggestLengthList(value, pxOnly ? ["px"] : LENGTH_UNITS);
        }
        else {
            suggestion = suggestLength(value, pxOnly ? ["px"] : LENGTH_UNITS);
        }
        const fixed = suggestion ?? fallback;
        this.reportError("KL3026", `Invalid ${name} "${prop.value}" in ${context}: expected ${expected}`, prop.span, this.replacePropFix(prop, fixed, `Change ${name} to "${fixed}"`));
    }
    /**
     * Spec 3.10 central colour/length validation for a prop list:
     * KL3093 colours, KL3026 lengths. `skip` names props another
     * check already owns in this context (page-level STYLE WIDTH,
     * IMAGE sizes, BUTTON/LINK WIDTH).
     */
    /**
     * SHOP guarantees (spec 3.17 KL3160-KL3166; 3.19 KL3167-KL3172).
     * Language layer: these checks are the compiler's. Visual shop
     * management is CMS/Studio, which re-runs this same gate.
     */
    checkShop(node) {
        const str = (props, name) => {
            const found = getProp(props, name);
            return typeof found?.value === "string" ? found.value : undefined;
        };
        const bool = (props, name) => {
            const found = getProp(props, name);
            if (!found)
                return false;
            return typeof found.value === "boolean"
                ? found.value
                : String(found.value).trim().toUpperCase() !== "FALSE";
        };
        const money = (raw) => {
            const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.trim());
            return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0) : null;
        };
        const list = (raw) => (raw ?? "").split(",").map((x) => x.trim()).filter(Boolean);
        const dateOk = (raw) => /^\d{4}-\d{2}-\d{2}$/.test(raw.trim());
        const secretRe = /\b(?:sk_live|sk_test|rk_live|rk_test|whsec)_[A-Za-z0-9]{8,}\b/;
        const scanSecrets = (props, where) => {
            for (const p of props) {
                if (typeof p.value === "string" && secretRe.test(p.value)) {
                    this.reportError("KL3166", `${where} ${p.name} contains a secret key — secret keys stay in your own backend/hosting environment, never in site config. Use a hosted payment link or publishable key only`, p.valueSpan ?? p.span);
                }
            }
        };
        this.checkUnknownProps(node.props, new Set([
            "CURRENCY", "CURRENCYCODE", "STORENAME", "COUNTRY", "WHATSAPP", "STRIPE", "PAYPAL",
            "COD", "ORDERS", "ACCOUNTS", "AUTH", "CLASS", "TAXINCLUDED", "TAXDISPLAY",
            "REVIEWS", "DOWNLOADS", "REFUNDS", "MAIL", "ABANDONED", "ABANDONEDDELAY",
        ]), "SHOP");
        scanSecrets(node.props, "SHOP");
        this.checkDuplicateProps(node.props, "SHOP");
        // CLASS on SHOP renders on the shop section (theme shop styling).
        this.checkClassRefs(node.props, "SHOP");
        if (node.products.length === 0) {
            this.reportError("KL3164", "SHOP has no products: add PRODUCT blocks with NAME and PRICE", node.span);
        }
        const stripe = str(node.props, "STRIPE");
        if (stripe !== undefined && !/^https:\/\/buy\.stripe\.com\//.test(stripe.trim())) {
            this.reportError("KL3163", `STRIPE "${stripe}" is not a Stripe Payment Link: expected https://buy.stripe.com/... (public link only, never a secret key)`, getProp(node.props, "STRIPE")?.valueSpan ?? node.span);
        }
        const paypal = str(node.props, "PAYPAL");
        if (paypal !== undefined && !/^https:\/\/(paypal\.me|www\.paypal\.com)\//.test(paypal.trim())) {
            this.reportError("KL3163", `PAYPAL "${paypal}" is not a PayPal payment link: expected https://paypal.me/...`, getProp(node.props, "PAYPAL")?.valueSpan ?? node.span);
        }
        const whatsapp = str(node.props, "WHATSAPP");
        if (whatsapp !== undefined && !/^\+?\d{7,15}$/.test(whatsapp.replace(/[\s-]/g, ""))) {
            this.reportError("KL3163", `WHATSAPP "${whatsapp}" is not an international number: use digits with country code, e.g. "447700900123"`, getProp(node.props, "WHATSAPP")?.valueSpan ?? node.span);
        }
        for (const endpointProp of ["ORDERS", "AUTH", "REVIEWS", "DOWNLOADS", "REFUNDS", "MAIL", "ABANDONED"]) {
            const endpoint = str(node.props, endpointProp);
            // https, or http on localhost for a locally running Live
            // API (the compiler injects ORDERS from sql.apiUrl, which
            // itself allows http://localhost for development).
            if (endpoint !== undefined && endpoint !== "" &&
                !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))/.test(endpoint.trim())) {
                this.reportError("KL3163", `${endpointProp} "${endpoint}" must be an https endpoint on the merchant's own backend (http only for localhost; shop data goes only there, never to Kelik)`, getProp(node.props, endpointProp)?.valueSpan ?? node.span);
            }
        }
        const taxDisplay = str(node.props, "TAXDISPLAY");
        if (taxDisplay !== undefined && !["incl", "excl"].includes(taxDisplay.trim().toLowerCase())) {
            this.reportError("KL3169", `TAXDISPLAY "${taxDisplay}" must be "incl" or "excl"`, getProp(node.props, "TAXDISPLAY")?.valueSpan ?? node.span);
        }
        const currencyCode = str(node.props, "CURRENCYCODE");
        if (currencyCode !== undefined && currencyCode !== "" && !/^[A-Za-z]{3}$/.test(currencyCode.trim())) {
            this.reportError("KL3171", `CURRENCYCODE "${currencyCode}" must be a 3-letter ISO code such as "GBP"`, getProp(node.props, "CURRENCYCODE")?.valueSpan ?? node.span);
        }
        const country = str(node.props, "COUNTRY");
        if (country !== undefined && country !== "" && !/^[A-Za-z]{2}$/.test(country.trim())) {
            this.reportError("KL3168", `COUNTRY "${country}" must be a 2-letter ISO country code such as "GB"`, getProp(node.props, "COUNTRY")?.valueSpan ?? node.span);
        }
        const abandonedDelay = str(node.props, "ABANDONEDDELAY");
        if (abandonedDelay !== undefined && !/^\d+$/.test(abandonedDelay.trim())) {
            this.reportError("KL3163", `ABANDONEDDELAY "${abandonedDelay}" must be whole hours`, getProp(node.props, "ABANDONEDDELAY")?.valueSpan ?? node.span);
        }
        const codOn = bool(node.props, "COD");
        if (node.products.length > 0 && !stripe && !paypal && !whatsapp && !codOn) {
            this.reportError("KL3164", "SHOP has no checkout route: add STRIPE, PAYPAL, WHATSAPP or COD TRUE so the checkout button is never dead", node.span);
        }
        const productSkus = new Set(node.products.map((p) => p.sku));
        const skus = new Set();
        const variationSkus = new Set();
        for (const product of node.products) {
            this.checkUnknownProps(product.props, new Set([
                "NAME", "PRICE", "SALEPRICE", "SALEFROM", "SALETO", "CHECKOUTPRICE", "PHOTO", "ALT",
                "STOCK", "DESCRIPTION", "TYPE", "CATEGORIES", "TAGS", "WEIGHT", "SHIPPINGCLASS",
                "TAXCLASS", "TAXSTATUS", "VIRTUAL", "DOWNLOADABLE", "DOWNLOAD", "RELATED", "UPSELL",
                "CROSSSELL", "FEATURED", "BACKORDERS", "LOWSTOCK", "SOLDINDIVIDUALLY", "GROUP",
                "EXTERNALURL", "EXTERNALBUTTON",
            ]), "PRODUCT");
            scanSecrets(product.props, "PRODUCT");
            this.checkUrlProp(getProp(product.props, "PHOTO"), "PRODUCT");
            if (!product.sku.trim())
                this.reportError("KL3161", "PRODUCT is missing its SKU", product.span);
            if (skus.has(product.sku))
                this.reportError("KL3161", `Duplicate product SKU "${product.sku}"`, product.skuSpan ?? product.span);
            skus.add(product.sku);
            if (!str(product.props, "NAME"))
                this.reportError("KL3161", `PRODUCT "${product.sku}" is missing NAME`, product.span);
            const variations = product.variations ?? [];
            const type = (str(product.props, "TYPE") ?? (variations.length > 0 ? "variable" : "simple")).toLowerCase();
            if (!["simple", "variable", "grouped", "external"].includes(type)) {
                this.reportError("KL3172", `PRODUCT "${product.sku}" TYPE "${type}" must be simple, variable, grouped or external`, getProp(product.props, "TYPE")?.valueSpan ?? product.span);
            }
            if (type === "variable" && variations.length === 0) {
                this.reportError("KL3167", `PRODUCT "${product.sku}" is variable but has no VARIATION blocks`, product.span);
            }
            const priceRaw = str(product.props, "PRICE");
            const price = priceRaw === undefined ? null : money(priceRaw);
            if (variations.length === 0 && type !== "grouped" && price === null) {
                this.reportError("KL3161", `PRODUCT "${product.sku}" has a missing or malformed PRICE: use major units such as "12.50"`, getProp(product.props, "PRICE")?.valueSpan ?? product.span);
            }
            if (priceRaw !== undefined && price === null) {
                this.reportError("KL3161", `PRODUCT "${product.sku}" PRICE "${priceRaw}" is malformed: use major units such as "12.50"`, getProp(product.props, "PRICE")?.valueSpan ?? product.span);
            }
            const checkoutRaw = str(product.props, "CHECKOUTPRICE");
            if (checkoutRaw !== undefined && price !== null) {
                const checkout = money(checkoutRaw);
                if (checkout === null || checkout !== price) {
                    this.reportError("KL3162", `PRODUCT "${product.sku}": CHECKOUTPRICE "${checkoutRaw}" differs from PRICE "${priceRaw}" — the price shown must be the price charged`, getProp(product.props, "CHECKOUTPRICE")?.valueSpan ?? product.span);
                }
            }
            const saleRaw = str(product.props, "SALEPRICE");
            if (saleRaw !== undefined) {
                const sale = money(saleRaw);
                if (sale === null || (price !== null && sale >= price)) {
                    this.reportError("KL3172", `PRODUCT "${product.sku}" SALEPRICE "${saleRaw}" must be below PRICE`, getProp(product.props, "SALEPRICE")?.valueSpan ?? product.span);
                }
            }
            const saleFrom = str(product.props, "SALEFROM");
            const saleTo = str(product.props, "SALETO");
            if ((saleFrom !== undefined && !dateOk(saleFrom)) || (saleTo !== undefined && !dateOk(saleTo))
                || (saleFrom && saleTo && saleFrom > saleTo)) {
                this.reportError("KL3172", `PRODUCT "${product.sku}" sale window must be SALEFROM/SALETO dates (YYYY-MM-DD) with FROM not after TO`, product.span);
            }
            const stock = str(product.props, "STOCK");
            if (stock !== undefined && !/^\d+$/.test(stock.trim())) {
                this.reportError("KL3161", `PRODUCT "${product.sku}" STOCK "${stock}" is not a whole number of units`, getProp(product.props, "STOCK")?.valueSpan ?? product.span);
            }
            for (const numericProp of ["WEIGHT", "LOWSTOCK"]) {
                const value = str(product.props, numericProp);
                if (value !== undefined && !/^\d+$/.test(value.trim())) {
                    this.reportError("KL3172", `PRODUCT "${product.sku}" ${numericProp} "${value}" must be a whole number${numericProp === "WEIGHT" ? " of grams" : ""}`, getProp(product.props, numericProp)?.valueSpan ?? product.span);
                }
            }
            const taxStatus = (str(product.props, "TAXSTATUS") ?? "taxable").toLowerCase();
            if (!["taxable", "shipping", "none"].includes(taxStatus)) {
                this.reportError("KL3172", `PRODUCT "${product.sku}" TAXSTATUS "${taxStatus}" must be taxable, shipping or none`, getProp(product.props, "TAXSTATUS")?.valueSpan ?? product.span);
            }
            if (type === "grouped") {
                const group = list(str(product.props, "GROUP"));
                if (group.length === 0) {
                    this.reportError("KL3172", `PRODUCT "${product.sku}" is grouped but GROUP lists no child SKUs`, product.span);
                }
                for (const child of group) {
                    if (child === product.sku || !productSkus.has(child)) {
                        this.reportError("KL3172", `PRODUCT "${product.sku}" GROUP child "${child}" is not another product in this shop`, getProp(product.props, "GROUP")?.valueSpan ?? product.span);
                    }
                }
            }
            if (type === "external") {
                const url = str(product.props, "EXTERNALURL") ?? "";
                if (!/^https:\/\//.test(url.trim())) {
                    this.reportError("KL3172", `PRODUCT "${product.sku}" is external but EXTERNALURL is not an https buy URL`, getProp(product.props, "EXTERNALURL")?.valueSpan ?? product.span);
                }
            }
            for (const linkProp of ["RELATED", "UPSELL", "CROSSSELL"]) {
                for (const linked of list(str(product.props, linkProp))) {
                    if (linked === product.sku || !productSkus.has(linked)) {
                        this.reportError("KL3172", `PRODUCT "${product.sku}" ${linkProp} "${linked}" is not another product in this shop`, getProp(product.props, linkProp)?.valueSpan ?? product.span);
                    }
                }
            }
            const downloadable = bool(product.props, "DOWNLOADABLE")
                || variations.some((v) => bool(v.props, "DOWNLOADABLE"));
            if (downloadable) {
                if (!str(node.props, "DOWNLOADS")) {
                    this.reportError("KL3172", `PRODUCT "${product.sku}" is downloadable but the SHOP has no DOWNLOADS endpoint — a paid file must be deliverable by secure link from the merchant backend`, product.span);
                }
                const downloadId = str(product.props, "DOWNLOAD") ?? "";
                const variationIds = variations.map((v) => str(v.props, "DOWNLOAD") ?? "");
                if (!downloadId && variationIds.every((x) => !x)) {
                    this.reportError("KL3172", `PRODUCT "${product.sku}" is downloadable but has no DOWNLOAD file id`, product.span);
                }
                for (const id of [downloadId, ...variationIds]) {
                    if (/^https?:\/\//i.test(id.trim())) {
                        this.reportError("KL3172", `PRODUCT "${product.sku}" DOWNLOAD must be a merchant-backend file id, never a public file URL anyone could share`, product.span);
                    }
                }
            }
            /* Attributes + variations (KL3167, price guarantee KL3162). */
            const attributes = product.attributes ?? [];
            const attributeValues = new Map();
            for (const attribute of attributes) {
                this.checkUnknownProps(attribute.props, new Set(["VALUES", "HIDDEN"]), "ATTRIBUTE");
                scanSecrets(attribute.props, "ATTRIBUTE");
                const values = list(str(attribute.props, "VALUES"));
                if (!attribute.name.trim() || values.length === 0) {
                    this.reportError("KL3167", `PRODUCT "${product.sku}" ATTRIBUTE "${attribute.name}" needs a name and VALUES`, attribute.span);
                }
                if (attributeValues.has(attribute.name)) {
                    this.reportError("KL3167", `PRODUCT "${product.sku}" declares ATTRIBUTE "${attribute.name}" twice`, attribute.nameSpan ?? attribute.span);
                }
                if (new Set(values).size !== values.length) {
                    this.reportError("KL3167", `PRODUCT "${product.sku}" ATTRIBUTE "${attribute.name}" has duplicate values`, attribute.span);
                }
                attributeValues.set(attribute.name, values);
            }
            const optionCombos = new Set();
            for (const variation of variations) {
                this.checkUnknownProps(variation.props, new Set([
                    "OPTIONS", "PRICE", "SALEPRICE", "CHECKOUTPRICE", "STOCK", "PHOTO", "ALT",
                    "DESCRIPTION", "WEIGHT", "SHIPPINGCLASS", "TAXCLASS", "VIRTUAL", "DOWNLOADABLE",
                    "DOWNLOAD", "BACKORDERS",
                ]), "VARIATION");
                scanSecrets(variation.props, "VARIATION");
                this.checkUrlProp(getProp(variation.props, "PHOTO"), "VARIATION");
                if (!variation.sku.trim()) {
                    this.reportError("KL3167", `PRODUCT "${product.sku}" has a VARIATION missing its SKU`, variation.span);
                }
                if (variationSkus.has(variation.sku) || skus.has(variation.sku)) {
                    this.reportError("KL3167", `Duplicate variation SKU "${variation.sku}"`, variation.skuSpan ?? variation.span);
                }
                variationSkus.add(variation.sku);
                const optionsRaw = str(variation.props, "OPTIONS") ?? "";
                const options = new Map();
                for (const part of optionsRaw.split(";")) {
                    const eq = part.indexOf("=");
                    if (eq > 0)
                        options.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
                }
                if (attributes.length === 0) {
                    this.reportError("KL3167", `VARIATION "${variation.sku}" needs ATTRIBUTE blocks on PRODUCT "${product.sku}" to choose from`, variation.span);
                }
                for (const [name, values] of attributeValues) {
                    const chosen = options.get(name);
                    if (chosen === undefined || !values.includes(chosen)) {
                        this.reportError("KL3167", `VARIATION "${variation.sku}" must choose one ${name} from: ${values.join(", ")}`, getProp(variation.props, "OPTIONS")?.valueSpan ?? variation.span);
                    }
                }
                for (const name of options.keys()) {
                    if (!attributeValues.has(name)) {
                        this.reportError("KL3167", `VARIATION "${variation.sku}" chooses unknown attribute "${name}"`, getProp(variation.props, "OPTIONS")?.valueSpan ?? variation.span);
                    }
                }
                const combo = [...options.entries()].sort().map(([k, v]) => `${k}=${v}`).join(";");
                if (optionCombos.has(combo)) {
                    this.reportError("KL3167", `PRODUCT "${product.sku}" has two variations for ${combo}`, variation.span);
                }
                optionCombos.add(combo);
                const vPriceRaw = str(variation.props, "PRICE");
                const vPrice = vPriceRaw === undefined ? null : money(vPriceRaw);
                if (vPrice === null) {
                    this.reportError("KL3167", `VARIATION "${variation.sku}" has a missing or malformed PRICE: use major units such as "18.00"`, getProp(variation.props, "PRICE")?.valueSpan ?? variation.span);
                }
                const vCheckoutRaw = str(variation.props, "CHECKOUTPRICE");
                if (vCheckoutRaw !== undefined && vPrice !== null && money(vCheckoutRaw) !== vPrice) {
                    this.reportError("KL3162", `VARIATION "${variation.sku}": CHECKOUTPRICE "${vCheckoutRaw}" differs from PRICE "${vPriceRaw}" — the price shown must be the price charged`, getProp(variation.props, "CHECKOUTPRICE")?.valueSpan ?? variation.span);
                }
                const vSaleRaw = str(variation.props, "SALEPRICE");
                if (vSaleRaw !== undefined && (money(vSaleRaw) === null || (vPrice !== null && money(vSaleRaw) >= vPrice))) {
                    this.reportError("KL3172", `VARIATION "${variation.sku}" SALEPRICE "${vSaleRaw}" must be below its PRICE`, getProp(variation.props, "SALEPRICE")?.valueSpan ?? variation.span);
                }
                const vStock = str(variation.props, "STOCK");
                if (vStock !== undefined && !/^\d+$/.test(vStock.trim())) {
                    this.reportError("KL3167", `VARIATION "${variation.sku}" STOCK "${vStock}" is not a whole number of units`, getProp(variation.props, "STOCK")?.valueSpan ?? variation.span);
                }
                const vWeight = str(variation.props, "WEIGHT");
                if (vWeight !== undefined && !/^\d+$/.test(vWeight.trim())) {
                    this.reportError("KL3172", `VARIATION "${variation.sku}" WEIGHT "${vWeight}" must be whole grams`, getProp(variation.props, "WEIGHT")?.valueSpan ?? variation.span);
                }
            }
        }
        const codes = new Set();
        for (const discount of node.discounts) {
            this.checkUnknownProps(discount.props, new Set([
                "PERCENT", "AMOUNT", "EXPIRES", "MINSPEND", "MAXSPEND", "USAGELIMIT",
                "PRODUCTS", "CATEGORIES", "FREESHIPPING",
            ]), "DISCOUNT");
            scanSecrets(discount.props, "DISCOUNT");
            const code = discount.code.trim().toUpperCase();
            if (!code)
                this.reportError("KL3165", "DISCOUNT is missing its code", discount.span);
            if (codes.has(code))
                this.reportError("KL3165", `Duplicate discount code "${discount.code}"`, discount.codeSpan ?? discount.span);
            codes.add(code);
            const percent = str(discount.props, "PERCENT");
            const amount = str(discount.props, "AMOUNT");
            if ((percent === undefined) === (amount === undefined)) {
                this.reportError("KL3165", `DISCOUNT "${discount.code}" needs exactly one of PERCENT or AMOUNT`, discount.span);
            }
            if (percent !== undefined && !(/^\d+(?:\.\d+)?$/.test(percent.trim()) && Number(percent) > 0 && Number(percent) <= 100)) {
                this.reportError("KL3165", `DISCOUNT "${discount.code}" PERCENT "${percent}" must be between 1 and 100`, getProp(discount.props, "PERCENT")?.valueSpan ?? discount.span);
            }
            if (amount !== undefined && money(amount) === null) {
                this.reportError("KL3165", `DISCOUNT "${discount.code}" AMOUNT "${amount}" is malformed: use major units such as "5.00"`, getProp(discount.props, "AMOUNT")?.valueSpan ?? discount.span);
            }
            const expires = str(discount.props, "EXPIRES");
            if (expires !== undefined && !dateOk(expires)) {
                this.reportError("KL3165", `DISCOUNT "${discount.code}" EXPIRES "${expires}" must be a date (YYYY-MM-DD)`, getProp(discount.props, "EXPIRES")?.valueSpan ?? discount.span);
            }
            for (const spendProp of ["MINSPEND", "MAXSPEND"]) {
                const spend = str(discount.props, spendProp);
                if (spend !== undefined && money(spend) === null) {
                    this.reportError("KL3165", `DISCOUNT "${discount.code}" ${spendProp} "${spend}" is malformed money`, getProp(discount.props, spendProp)?.valueSpan ?? discount.span);
                }
            }
            const usage = str(discount.props, "USAGELIMIT");
            if (usage !== undefined && !/^\d+$/.test(usage.trim())) {
                this.reportError("KL3165", `DISCOUNT "${discount.code}" USAGELIMIT "${usage}" must be a whole number`, getProp(discount.props, "USAGELIMIT")?.valueSpan ?? discount.span);
            }
            for (const sku of list(str(discount.props, "PRODUCTS"))) {
                if (!productSkus.has(sku)) {
                    this.reportError("KL3165", `DISCOUNT "${discount.code}" PRODUCTS "${sku}" is not a product in this shop`, getProp(discount.props, "PRODUCTS")?.valueSpan ?? discount.span);
                }
            }
        }
        const shippingIds = new Set();
        for (const method of node.shipping ?? []) {
            this.checkUnknownProps(method.props, new Set([
                "ZONE", "NAME", "TYPE", "COUNTRIES", "POSTCODES", "PRICE", "FREEOVER",
                "PERKG", "CLASS", "CLASSFEE", "TAXABLE", "TAXCLASS",
            ]), "SHIPPING");
            scanSecrets(method.props, "SHIPPING");
            if (!method.id.trim() || shippingIds.has(method.id)) {
                this.reportError("KL3168", `SHIPPING id "${method.id}" is missing or duplicated`, method.idSpan ?? method.span);
            }
            shippingIds.add(method.id);
            if (!str(method.props, "NAME")) {
                this.reportError("KL3168", `SHIPPING "${method.id}" is missing NAME`, method.span);
            }
            const type = (str(method.props, "TYPE") ?? "flat").toLowerCase();
            if (!["flat", "free", "pickup", "weight"].includes(type)) {
                this.reportError("KL3168", `SHIPPING "${method.id}" TYPE "${type}" must be flat, free, pickup or weight`, getProp(method.props, "TYPE")?.valueSpan ?? method.span);
            }
            if (type === "weight" && str(method.props, "PERKG") === undefined) {
                this.reportError("KL3168", `SHIPPING "${method.id}" is weight-based but has no PERKG price`, method.span);
            }
            for (const moneyProp of ["PRICE", "FREEOVER", "PERKG", "CLASSFEE"]) {
                const value = str(method.props, moneyProp);
                if (value !== undefined && money(value) === null) {
                    this.reportError("KL3168", `SHIPPING "${method.id}" ${moneyProp} "${value}" is malformed money`, getProp(method.props, moneyProp)?.valueSpan ?? method.span);
                }
            }
            for (const code of list(str(method.props, "COUNTRIES"))) {
                if (code !== "*" && !/^[A-Za-z]{2}$/.test(code)) {
                    this.reportError("KL3168", `SHIPPING "${method.id}" COUNTRIES "${code}" is not a 2-letter ISO country code`, getProp(method.props, "COUNTRIES")?.valueSpan ?? method.span);
                }
            }
        }
        const taxIds = new Set();
        for (const rate of node.taxes ?? []) {
            this.checkUnknownProps(rate.props, new Set([
                "NAME", "CLASS", "RATE", "COUNTRIES", "POSTCODES", "COMPOUND", "ONSHIPPING",
            ]), "TAX");
            scanSecrets(rate.props, "TAX");
            if (!rate.id.trim() || taxIds.has(rate.id)) {
                this.reportError("KL3169", `TAX id "${rate.id}" is missing or duplicated`, rate.idSpan ?? rate.span);
            }
            taxIds.add(rate.id);
            if (!str(rate.props, "NAME")) {
                this.reportError("KL3169", `TAX "${rate.id}" is missing NAME`, rate.span);
            }
            const rateRaw = str(rate.props, "RATE");
            if (rateRaw === undefined || !/^\d+(?:\.\d{1,3})?$/.test(rateRaw.trim()) || Number(rateRaw) > 100) {
                this.reportError("KL3169", `TAX "${rate.id}" RATE "${rateRaw ?? ""}" must be a percent such as "20" or "5.5"`, getProp(rate.props, "RATE")?.valueSpan ?? rate.span);
            }
            for (const code of list(str(rate.props, "COUNTRIES"))) {
                if (code !== "*" && !/^[A-Za-z]{2}$/.test(code)) {
                    this.reportError("KL3169", `TAX "${rate.id}" COUNTRIES "${code}" is not a 2-letter ISO country code`, getProp(rate.props, "COUNTRIES")?.valueSpan ?? rate.span);
                }
            }
        }
        const fieldIds = new Set();
        for (const field of node.checkoutFields ?? []) {
            this.checkUnknownProps(field.props, new Set(["LABEL", "TYPE", "REQUIRED", "PLACEHOLDER", "OPTIONS"]), "CHECKOUTFIELD");
            scanSecrets(field.props, "CHECKOUTFIELD");
            if (!field.id.trim() || fieldIds.has(field.id)) {
                this.reportError("KL3170", `CHECKOUTFIELD id "${field.id}" is missing or duplicated`, field.idSpan ?? field.span);
            }
            fieldIds.add(field.id);
            if (!str(field.props, "LABEL")) {
                this.reportError("KL3170", `CHECKOUTFIELD "${field.id}" is missing LABEL`, field.span);
            }
            const type = (str(field.props, "TYPE") ?? "text").toLowerCase();
            if (!["text", "email", "tel", "textarea", "select", "checkbox", "date"].includes(type)) {
                this.reportError("KL3170", `CHECKOUTFIELD "${field.id}" TYPE "${type}" must be text, email, tel, textarea, select, checkbox or date`, getProp(field.props, "TYPE")?.valueSpan ?? field.span);
            }
            if (type === "select" && list(str(field.props, "OPTIONS")).length === 0) {
                this.reportError("KL3170", `CHECKOUTFIELD "${field.id}" is a select but has no OPTIONS`, field.span);
            }
        }
        const fxCodes = new Set();
        for (const fx of node.fxRates ?? []) {
            this.checkUnknownProps(fx.props, new Set(["SYMBOL", "RATE"]), "FXRATE");
            scanSecrets(fx.props, "FXRATE");
            const code = fx.id.trim().toUpperCase();
            if (!/^[A-Z]{3}$/.test(code) || fxCodes.has(code)) {
                this.reportError("KL3171", `FXRATE "${fx.id}" must be a unique 3-letter ISO currency code`, fx.idSpan ?? fx.span);
            }
            fxCodes.add(code);
            if (!str(fx.props, "SYMBOL")) {
                this.reportError("KL3171", `FXRATE "${fx.id}" is missing SYMBOL`, fx.span);
            }
            const rateRaw = str(fx.props, "RATE") ?? "";
            if (!/^\d+(?:\.\d+)?$/.test(rateRaw.trim()) || Number(rateRaw) <= 0) {
                this.reportError("KL3171", `FXRATE "${fx.id}" RATE "${rateRaw}" must be a positive merchant-set rate such as "1.27"`, getProp(fx.props, "RATE")?.valueSpan ?? fx.span);
            }
        }
    }
    checkColourAndLengthProps(props, context, skip = new Set()) {
        const colourProps = new Set([
            "COLOR", "BACKGROUND", "FOCUSCOLOR", "DOTCOLOR", "DOTACTIVECOLOR", "RESULTCOLOR",
            "METACOLOR", "TAGCOLOR", "TAGBACKGROUND", "BTNBACKGROUND", "GLOW", "ACTIVEBACKGROUND",
        ]);
        const borderProps = new Set([
            "BORDER", "BORDERLEFT", "BORDERRIGHT", "BORDERTOP", "BORDERBOTTOM", "BTNBORDER", "TAGBORDER",
        ]);
        const lengthProps = new Set([
            "SIZE", "WIDTH", "HEIGHT", "PADDING", "PADDINGSMALL", "PADDINGTOP", "PADDINGRIGHT",
            "PADDINGBOTTOM", "PADDINGLEFT", "MARGIN", "MARGINTOP", "MARGINBOTTOM",
            "MARGINLEFT", "MARGINRIGHT", "RADIUS", "GAP", "LINEHEIGHT", "LETTERSPACING", "RATIOS",
            "GUTTER", "SPACING", "SLIDEWIDTH", "ICONSIZE", "MINWIDTH", "ANCHOROFFSET", "INSET", "BLUR",
            "TRACKPAD", "LABELSIZE", "LIFT", "MINHEIGHT", "SIZESMALL", "WIDTHSMALL", "HEIGHTSMALL", "ICONGAP",
        ]);
        for (const prop of props) {
            if (skip.has(prop.name))
                continue;
            if (colourProps.has(prop.name))
                this.checkColourProp(prop, context);
            else if (borderProps.has(prop.name))
                this.checkBorderProp(prop, context);
            else if (prop.name === "SHADOW")
                this.checkShadowProp(prop, context);
            else if (prop.name === "OVERLAY")
                this.checkOverlayProp(prop, context);
            else if (prop.name === "STROKE")
                this.checkStrokeProp(prop, context);
            else if (lengthProps.has(prop.name))
                this.checkLengthProp(prop, context);
        }
    }
    /**
     * Spec 3.10 local-link checking: a LINK/ACCENT target naming a
     * local page must exist among the project's known pages
     * (KL3094, error, when the page set is authoritative) or is
     * reported as unverifiable (KL3095, warning) in partial
     * compiles. External URLs and #anchors are not checked.
     */
    checkLocalLink(rawUrl, span, context, fixFor) {
        const known = this.knownPages;
        if (known === undefined)
            return;
        const target = localPageTarget(rawUrl, known.currentPage, known.authoritative);
        if (target === null)
            return;
        const pages = new Set(known.paths.map((p) => normalizePagePath(p)));
        // Home link spellings (index.kelik / index.html / home) are
        // always valid: the entry page is the home page whatever its
        // file or output path is called. Header logo links use these.
        if (HOME_LINK_ALIASES.has(target.toLowerCase()))
            return;
        if (pages.has(target) || pages.has(`${target}.html`))
            return;
        // Same page, different spelling (case, extensionless,
        // src/….kelik source name, directory index): still that page.
        const targetKey = canonicalPageKey(target);
        if (targetKey !== "" && [...pages].some((p) => canonicalPageKey(p) === targetKey))
            return;
        const closestPage = closestMatch(target, [...pages], 4) ?? closestMatch(`${target}.html`, [...pages], 4);
        // Write the fix relative to the current page's directory.
        const closest = (() => {
            if (closestPage === null)
                return null;
            const fromDir = (known.currentPage ?? "").split("/").slice(0, -1).filter((s) => s !== "");
            const toParts = closestPage.split("/");
            let common = 0;
            while (common < fromDir.length && common < toParts.length - 1 && fromDir[common] === toParts[common])
                common += 1;
            const ups = fromDir.length - common;
            return [...Array.from({ length: ups }, () => ".."), ...toParts.slice(common)].join("/");
        })();
        if (known.authoritative) {
            this.reportError("KL3094", `Broken local link "${rawUrl}" in ${context}: "${target}" is not one of the project's pages (${[...pages].join(", ") || "none"}). Fix the path or add the page to kelik.json "pages".`, span, closest !== null && fixFor !== undefined ? fixFor(closest) : undefined);
        }
        else {
            this.reportWarning("KL3095", `Local link "${rawUrl}" in ${context} could not be verified: "${target}" is not in the known page set for this compile. Compile the project (kelik build) to verify local links.`, span);
        }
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
        this.checkLive(page);
        this.checkBusiness(page);
        this.checkInteractions(page);
        this.checkEffects(page);
        this.checkFitLab(page);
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
                if (!byName.has(def.extends) && !isUtilityClass(def.extends)) {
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
            if (isUtilityClass(name)) {
                fixed.push(name);
            }
            else if (known.has(name)) {
                this.usedClasses.add(name);
                // EXTENDS bases are applied through the child class.
                let base = known.get(name)?.extends;
                while (base && known.has(base) && !this.usedClasses.has(base)) {
                    this.usedClasses.add(base);
                    base = known.get(base)?.extends;
                }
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
            // Compiler hook classes (theme shop/blog styling) are applied
            // by the shop/bind renderers, not by a CLASS prop.
            const hookClass = /^k-(?:shop|bind)-/.test(def.name);
            if (ownFile && !hookClass && !this.usedClasses.has(def.name)) {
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
                // Spec 3.11: a card DIV may carry ONCLICK (it renders as a
                // keyboard-focusable button-role card, e.g. opening a MODAL).
                const cardDiv = node.kind === "Container" && node.tag === "DIV";
                if (node.kind !== "Button" && !cardDiv) {
                    this.reportError("KL3048", `ONCLICK belongs on a BUTTON (or a card DIV, spec 3.11), not ${node.kind.toUpperCase()}: use a BUTTON for interactions (links navigate)`, onclick.span);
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
            // Display conditions (SHOWWHEN/HIDEWHEN) on any element,
            // and popup rules (TRIGGER/FREQUENCY/…) on MODAL only.
            for (const name of ["SHOWWHEN", "HIDEWHEN"]) {
                const prop = getProp(props, name);
                if (prop === undefined)
                    continue;
                const raw = typeof prop.value === "string" ? prop.value : "";
                if (parseDisplayCondition(raw) === null) {
                    this.reportError("KL3179", `Invalid ${name} "${raw}": expected comma-separated clauses like "page:post, category:news|sport, device:mobile" (keys: page, path, category, tag, author, user, device, referrer, campaign, after, before, date; "|" separates alternatives)`, prop.valueSpan ?? prop.span, {
                        description: `Use ${name} "page:home" or another valid condition`,
                        edits: [
                            {
                                line: (prop.valueSpan ?? prop.span).line,
                                column: (prop.valueSpan ?? prop.span).column,
                                endLine: (prop.valueSpan ?? prop.span).endLine,
                                endColumn: (prop.valueSpan ?? prop.span).endColumn,
                                newText: '"page:home"',
                            },
                        ],
                    });
                }
            }
            if ((node.kind === "Input" || node.kind === "Slide") &&
                (getProp(props, "SHOWWHEN") !== undefined || getProp(props, "HIDEWHEN") !== undefined)) {
                this.reportError("KL3179", `SHOWWHEN/HIDEWHEN on ${node.kind.toUpperCase()} would hide the control but leave its label/caption behind: wrap it in a DIV and put the condition on the DIV`, node.span);
            }
            for (const name of POPUP_PROP_NAMES) {
                const prop = getProp(props, name);
                if (prop === undefined)
                    continue;
                if (node.kind !== "Modal") {
                    this.reportError("KL3180", `${name} belongs on a MODAL (popup rules open a dialog automatically), not ${node.kind.toUpperCase()}: move it inside the MODAL block`, prop.span);
                    continue;
                }
                const raw = typeof prop.value === "string" ? prop.value : "";
                const invalid = (expected) => {
                    this.reportError("KL3180", `Invalid ${name} "${String(prop.value)}": expected ${expected}`, prop.valueSpan ?? prop.span);
                };
                if (name === "TRIGGER") {
                    const triggers = parsePopupTriggers(raw);
                    if (triggers === null) {
                        invalid('"load:5s", "scroll:50%", "element:<id>", "idle:30s" or "exit" (comma-separated, any one fires)');
                    }
                    else {
                        for (const trigger of triggers) {
                            if (trigger.kind === "element" && !byId.has(String(trigger.value))) {
                                const closest = closestMatch(String(trigger.value), [...byId.keys()]);
                                this.reportError("KL3180", `TRIGGER element:"${String(trigger.value)}" has no target: no element declares ID "${String(trigger.value)}"`, prop.valueSpan ?? prop.span, closest === null
                                    ? { description: `Add ID "${String(trigger.value)}" to the element that should trigger the popup`, edits: [] }
                                    : undefined);
                            }
                        }
                    }
                }
                else if (name === "FREQUENCY" && parsePopupFrequency(raw) === null) {
                    invalid('"once", "session", "always", "cap:3" or "cap:3/7d"');
                }
                else if (name === "DEVICE" && parsePopupDevices(raw) === null) {
                    invalid('"mobile", "tablet", "desktop" or alternatives like "mobile|tablet"');
                }
                else if (name === "REFERRER" && parsePopupReferrers(raw) === null) {
                    invalid('host text like "google.com|bing.com" or "direct"');
                }
                else if (name === "SCHEDULE" && parsePopupSchedule(raw) === null) {
                    invalid('a date window like "2026-12-01..2026-12-31" (either end may be omitted)');
                }
                else if (name === "CLOSEAFTERSUBMIT" &&
                    !(prop.value === true || prop.value === false ||
                        (typeof prop.value === "string" && /^(true|false)$/i.test(prop.value.trim())))) {
                    invalid('"true" or "false"');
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
                this.checkUnknownProps(node.props, new Set(["LABEL", "DONE", "CLASS", ...DISPLAY_PROP_NAMES]), "COUNTDOWN");
            }
            if (node.kind === "OpenHours") {
                this.checkUnknownProps(node.props, new Set(["HOURS", "OPEN", "CLOSED", "CLASS", ...DISPLAY_PROP_NAMES]), "OPENHOURS");
                const hours = getProp(node.props, "HOURS");
                if (hours === undefined) {
                    this.reportError("KL3048", `OPENHOURS is missing HOURS: add HOURS "Mo-Fr 09:00-17:00; Su closed"`, node.span, missingPropFix(node.span, "HOURS", "OPENHOURS"));
                }
                else if (typeof hours.value !== "string" || parseHours(hours.value) === null) {
                    this.reportError("KL3048", `Invalid HOURS "${String(hours.value)}": expected segments like "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed" (days Mo/Tu/We/Th/Fr/Sa/Su, 24-hour times)`, hours.valueSpan ?? hours.span);
                }
            }
            if (node.kind === "Modal") {
                this.checkUnknownProps(node.props, new Set([...STYLE_PROPS, "TITLE", "CLOSE", ...POPUP_PROP_NAMES]), "MODAL");
            }
            if (node.kind === "LiveContent") {
                this.checkUnknownProps(node.props, new Set(["TITLE", "EXCERPT", "BODY", "PHOTO", "ALT", "CLASS", ...DISPLAY_PROP_NAMES]), "LIVECONTENT");
                if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(node.slug)) {
                    this.reportError("KL3184", `Invalid LIVECONTENT slug "${node.slug}": use the lowercase slug from Studio → Live API → Content, e.g. LIVECONTENT "welcome" (letters, numbers and hyphens)`, node.slugSpan ?? node.span);
                }
                const title = getProp(node.props, "TITLE");
                if (title === undefined || typeof title.value !== "string" || title.value.trim() === "") {
                    this.reportError("KL3184", `LIVECONTENT "${node.slug}" is missing its snapshot TITLE: add TITLE "…" — it is what visitors and search engines see before the live content loads`, node.span, missingPropFix(node.span, "TITLE", "LIVECONTENT"));
                }
                const photo = getProp(node.props, "PHOTO");
                if (photo !== undefined && (typeof photo.value !== "string" ||
                    !(/^(https:\/\/[^\s"'<>]+|\/[A-Za-z0-9._~/-]+|[A-Za-z0-9._~/-]+)$/.test(photo.value.trim())))) {
                    this.reportError("KL3184", `Invalid LIVECONTENT PHOTO "${String(photo.value)}": use an https address or a site-relative image path such as "images/welcome.jpg"`, photo.valueSpan ?? photo.span);
                }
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
                if (node.kind === "Container" || node.kind === "Plugin" || node.kind === "Modal" || node.kind === "FormStep" || node.kind === "Consent") {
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
                else if (node.kind === "Steps") {
                    for (const item of node.items)
                        visit(item.children, inForm, formFields);
                }
            }
        };
        visit(page.body?.children ?? [], false, new Set());
        // A MODAL with a TRIGGER opens itself; it needs no opener.
        walkBody(page.body?.children ?? [], (node) => {
            if (node.kind === "Modal") {
                const trigger = getProp(node.props, "TRIGGER");
                if (trigger !== undefined) {
                    referenced.add(node.id);
                    const parsed = typeof trigger.value === "string" ? parsePopupTriggers(trigger.value) : null;
                    for (const t of parsed ?? []) {
                        if (t.kind === "element")
                            referenced.add(String(t.value));
                    }
                }
            }
        });
        for (const decl of inv.ids) {
            if (!referenced.has(decl.id)) {
                this.reportWarning("KL3049", decl.kind === "modal"
                    ? `MODAL "${decl.id}" is never opened: add a BUTTON with ONCLICK "OPEN ${decl.id}"`
                    : `Element ID "${decl.id}" is never referenced: no ONCLICK or anchor link uses it`, decl.span);
            }
        }
    }
    /**
     * FitLab interactions pack (spec 3.11, KL3109–KL3120): counters,
     * video hero/lightbox budgets, auto tabs, form wizards, mega
     * menus, sticky-splits, consent/back-to-top, steps/mosaic,
     * hover cards, peek carousels and word reveal.
     */
    checkFitLab(page) {
        const VIDEO_BUDGET = 6_000_000;
        const truthy = (props, name) => {
            const p = props ? getProp(props, name) : undefined;
            if (p === undefined)
                return false;
            return p.value === true || (typeof p.value === "string" && p.value.trim().toLowerCase() === "true");
        };
        const boolProp = (props, name, code, what) => {
            const p = getProp(props, name);
            if (p === undefined)
                return false;
            if (p.value === true)
                return true;
            if (p.value === false)
                return false;
            if (typeof p.value === "string" && /^(true|false)$/i.test(p.value.trim())) {
                return p.value.trim().toLowerCase() === "true";
            }
            this.reportError(code, `Invalid ${what} "${String(p.value)}": expected "true" or "false"`, p.valueSpan ?? p.span, {
                description: `Change ${name} to "true"`,
                edits: [
                    {
                        line: (p.valueSpan ?? p.span).line,
                        column: (p.valueSpan ?? p.span).column,
                        endLine: (p.valueSpan ?? p.span).endLine,
                        endColumn: (p.valueSpan ?? p.span).endColumn,
                        newText: '"true"',
                    },
                ],
            });
            return false;
        };
        const bytesProp = (props, name, span) => {
            const p = getProp(props, name);
            if (p === undefined)
                return null;
            const raw = typeof p.value === "string" ? p.value.trim() : "";
            if (!/^\d+$/.test(raw)) {
                this.reportError("KL3110", `Invalid ${name} "${String(p.value)}": expected a byte count such as "2400000"`, p.valueSpan ?? p.span);
                return null;
            }
            const n = Number(raw);
            if (n > VIDEO_BUDGET) {
                this.reportWarning("KL3111", `Video budget: declared ${name} is ${(n / 1_000_000).toFixed(1)} MB, over the 6 MB hero/autoplay budget — compress the video (short, muted, low bitrate) so the page stays fast`, p.valueSpan ?? span);
            }
            return n;
        };
        let consentCount = 0;
        let topCount = 0;
        const visit = (nodes, parent) => {
            for (const node of nodes) {
                if (node.kind === "Counter") {
                    this.checkUnknownProps(node.props, new Set(["PREFIX", "SUFFIX", "LABEL", "DURATION", "DECIMALS", "CLASS", "ID", "REVEAL", ...DISPLAY_PROP_NAMES]), "COUNTER");
                    if (!/^-?\d+(\.\d+)?$/.test(node.value.trim())) {
                        this.reportError("KL3109", `Invalid COUNTER value "${node.value}": expected a number such as "9.7" or "12500" (the final value the counter counts up to)`, node.valueSpan ?? node.span, {
                            description: 'Use a numeric value such as "100"',
                            edits: [
                                {
                                    line: (node.valueSpan ?? node.span).line,
                                    column: (node.valueSpan ?? node.span).column,
                                    endLine: (node.valueSpan ?? node.span).endLine,
                                    endColumn: (node.valueSpan ?? node.span).endColumn,
                                    newText: '"100"',
                                },
                            ],
                        });
                    }
                    const dur = getProp(node.props, "DURATION");
                    if (dur !== undefined) {
                        const n = typeof dur.value === "string" && /^\d+$/.test(dur.value.trim()) ? Number(dur.value.trim()) : NaN;
                        if (!Number.isInteger(n) || n < 0 || n > 10000) {
                            this.reportError("KL3109", `Invalid COUNTER DURATION "${String(dur.value)}": expected milliseconds from "0" to "10000"`, dur.valueSpan ?? dur.span);
                        }
                    }
                    const dec = getProp(node.props, "DECIMALS");
                    if (dec !== undefined) {
                        const n = typeof dec.value === "string" && /^\d+$/.test(dec.value.trim()) ? Number(dec.value.trim()) : NaN;
                        if (!Number.isInteger(n) || n < 0 || n > 3) {
                            this.reportError("KL3109", `Invalid COUNTER DECIMALS "${String(dec.value)}": expected "0" to "3"`, dec.valueSpan ?? dec.span);
                        }
                    }
                }
                if (node.kind === "Video") {
                    boolProp(node.props, "LIGHTBOX", "KL3110", "VIDEO LIGHTBOX");
                    boolProp(node.props, "ONVIEW", "KL3110", "VIDEO ONVIEW");
                    bytesProp(node.props, "BYTES", node.span);
                }
                if (node.kind === "Audio") {
                    boolProp(node.props, "LOOP", "KL3110", "AUDIO LOOP");
                }
                if (node.kind === "Tabs") {
                    const auto = getProp(node.props, "AUTO");
                    if (auto !== undefined) {
                        const n = typeof auto.value === "string" && /^\d+$/.test(auto.value.trim()) ? Number(auto.value.trim()) : NaN;
                        if (!Number.isInteger(n) || n < 2000 || n > 60000) {
                            this.reportError("KL3112", `Invalid TABS AUTO "${String(auto.value)}": expected an interval in milliseconds from "2000" to "60000", e.g. "5000"`, auto.valueSpan ?? auto.span, {
                                description: 'Change AUTO to "5000"',
                                edits: [
                                    {
                                        line: (auto.valueSpan ?? auto.span).line,
                                        column: (auto.valueSpan ?? auto.span).column,
                                        endLine: (auto.valueSpan ?? auto.span).endLine,
                                        endColumn: (auto.valueSpan ?? auto.span).endColumn,
                                        newText: '"5000"',
                                    },
                                ],
                            });
                        }
                    }
                }
                if (node.kind === "Form") {
                    const props = node.props ?? [];
                    const stepsOn = boolProp(props, "STEPS", "KL3113", "FORM STEPS");
                    const steps = node.children.filter((c) => c.kind === "FormStep");
                    if (stepsOn) {
                        if (steps.length < 2) {
                            this.reportError("KL3113", `FORM STEPS needs at least two STEP blocks: group the fields into STEP "Label" blocks (found ${steps.length})`, node.span);
                        }
                        for (const child of node.children) {
                            if (child.kind === "Input") {
                                this.reportError("KL3113", `Wizard field outside a STEP: move this INPUT into one of the STEP blocks so per-step validation can check it`, child.span);
                            }
                        }
                        const last = steps[steps.length - 1];
                        const hasSubmit = last
                            ? last.kind === "FormStep" &&
                                last.children.some((c) => c.kind === "Button" && (getProp(c.props, "ACTION")?.value ?? "") === "SUBMIT_FORM")
                            : false;
                        if (steps.length >= 2 && !hasSubmit) {
                            this.reportError("KL3113", `Wizard form has no submit button in its last STEP: add a BUTTON with ACTION "SUBMIT_FORM" inside the final STEP`, node.span);
                        }
                    }
                    else if (steps.length > 0) {
                        this.reportError("KL3113", `STEP blocks need FORM STEPS: add STEPS "true" to the FORM (or STEPS after the form title) to turn these STEPs into a wizard`, steps[0].span);
                    }
                    walkBody(node.children, (child) => {
                        if (child.kind === "Input") {
                            const type = getProp(child.props, "TYPE");
                            if (type && typeof type.value === "string" && type.value.trim().toUpperCase() === "PILLS") {
                                const opts = getProp(child.props, "OPTIONS");
                                const list = opts && typeof opts.value === "string"
                                    ? opts.value.split("|").map((o) => o.trim()).filter(Boolean)
                                    : [];
                                if (list.length < 2) {
                                    this.reportError("KL3113", `PILLS field needs at least two OPTIONS separated by "|", e.g. OPTIONS "Strength|Fitness|Weight loss"`, (opts ?? type).span);
                                }
                            }
                        }
                    });
                }
                if (node.kind === "FormStep") {
                    const inWizard = parent !== null && parent.kind === "Form";
                    if (!inWizard) {
                        this.reportError("KL3113", `STEP belongs inside a FORM with STEPS (wizard) or a STEPS process list — move this STEP into its FORM/STEPS block`, node.span);
                    }
                    else if (node.label.trim() === "") {
                        this.reportError("KL3113", `STEP has an empty label: name the step, e.g. STEP "Your goals"`, node.labelSpan ?? node.span);
                    }
                    else if (!node.children.some((c) => c.kind === "Input")) {
                        this.reportError("KL3113", `STEP "${node.label}" has no fields: every wizard step needs at least one INPUT`, node.span);
                    }
                }
                if (node.kind === "Steps") {
                    if (node.items.length === 0) {
                        this.reportError("KL3117", `STEPS has no STEP items: add STEP "Title" blocks`, node.span);
                    }
                    for (const item of node.items) {
                        if (item.title.trim() === "") {
                            this.reportError("KL3117", `STEP has an empty title: name the step, e.g. STEP "Book"`, item.titleSpan ?? item.span);
                        }
                    }
                }
                if (node.kind === "Mosaic") {
                    if (node.tiles.length === 0) {
                        this.reportError("KL3117", `MOSAIC has no IMAGE tiles: add IMAGE blocks with SOURCE, ALT and CAPTION`, node.span);
                    }
                }
                if (node.kind === "Consent") {
                    consentCount += 1;
                    if (consentCount > 1) {
                        this.reportError("KL3116", `More than one CONSENT banner on this page: keep a single CONSENT block`, node.span);
                    }
                    const privacy = getProp(node.props, "PRIVACYURL");
                    if (privacy !== undefined && (typeof privacy.value !== "string" || !isValidUrl(privacy.value.trim()))) {
                        this.reportError("KL3116", `Invalid PRIVACYURL "${String(privacy.value)}": expected a URL such as "/privacy.html" or an https link`, privacy.valueSpan ?? privacy.span);
                    }
                }
                if (node.kind === "BackToTop") {
                    topCount += 1;
                    if (topCount > 1) {
                        this.reportError("KL3116", `More than one BACKTOTOP button on this page: keep a single BACKTOTOP`, node.span);
                    }
                }
                if (node.kind === "Container") {
                    const props = node.props ?? [];
                    const videoBg = getProp(props, "VIDEOBG");
                    const videoPoster = getProp(props, "VIDEOPOSTER");
                    const videoBytes = getProp(props, "VIDEOBYTES");
                    if (videoBg !== undefined || videoPoster !== undefined || videoBytes !== undefined) {
                        if (!EFFECT_HOST_TAGS.has(node.tag)) {
                            this.reportError("KL3110", `VIDEOBG belongs on a SECTION, HEADER, FOOTER or DIV band, not ${node.tag}`, (videoBg ?? videoPoster ?? videoBytes)?.span ?? node.span);
                        }
                        if (videoBg === undefined && (videoPoster !== undefined || videoBytes !== undefined)) {
                            this.reportError("KL3110", `VIDEOPOSTER/VIDEOBYTES without VIDEOBG: add VIDEOBG "video.mp4" or remove the poster/bytes props`, (videoPoster ?? videoBytes)?.span ?? node.span);
                        }
                        if (videoBg !== undefined && (typeof videoBg.value !== "string" || !isValidUrl(videoBg.value.trim()))) {
                            this.reportError("KL3110", `Invalid VIDEOBG "${String(videoBg.value)}": expected a video URL or path such as "assets/hero.mp4"`, videoBg.valueSpan ?? videoBg.span);
                        }
                        if (videoPoster !== undefined && (typeof videoPoster.value !== "string" || !isValidUrl(videoPoster.value.trim()))) {
                            this.reportError("KL3110", `Invalid VIDEOPOSTER "${String(videoPoster.value)}": expected an image URL or path`, videoPoster.valueSpan ?? videoPoster.span);
                        }
                        bytesProp(props, "VIDEOBYTES", node.span);
                    }
                    if (getProp(props, "PEEK") !== undefined) {
                        const peek = boolProp(props, "PEEK", "KL3119", "CAROUSEL PEEK");
                        if (peek && node.tag !== "CAROUSEL") {
                            this.reportError("KL3119", `PEEK belongs on a CAROUSEL, not ${node.tag}`, getProp(props, "PEEK")?.span ?? node.span);
                        }
                    }
                    if (getProp(props, "FULLBLEED") !== undefined) {
                        const fullbleed = boolProp(props, "FULLBLEED", "KL3181", "SECTION FULLBLEED");
                        if (fullbleed && node.tag !== "SECTION") {
                            this.reportError("KL3181", `FULLBLEED belongs on a SECTION, not ${node.tag}`, getProp(props, "FULLBLEED")?.span ?? node.span);
                        }
                    }
                    if (getProp(props, "CONTROLS") !== undefined && node.tag !== "CAROUSEL") {
                        this.reportError("KL3182", `CONTROLS belongs on a CAROUSEL, not ${node.tag}`, getProp(props, "CONTROLS")?.span ?? node.span);
                    }
                    if (getProp(props, "MEGA") !== undefined) {
                        const mega = boolProp(props, "MEGA", "KL3114", "NAV MEGA");
                        if (mega && node.tag !== "NAV") {
                            this.reportError("KL3114", `MEGA belongs on a NAV, not ${node.tag}`, getProp(props, "MEGA")?.span ?? node.span);
                        }
                        else if (mega) {
                            let links = 0;
                            walkBody(node.children, (c) => {
                                if (c.kind === "Link" || c.kind === "Pages")
                                    links += 1;
                            });
                            if (links === 0) {
                                this.reportError("KL3114", `MEGA nav has no links: add LINK blocks (grouped in DIV columns) inside the NAV`, node.span);
                            }
                        }
                    }
                    if (truthy(props, "FEATURED")) {
                        const parentMega = parent !== null &&
                            parent.kind === "Container" &&
                            parent.tag === "NAV" &&
                            truthy(parent.props ?? [], "MEGA");
                        if (!parentMega) {
                            this.reportError("KL3114", `FEATURED belongs on a DIV inside a MEGA NAV: move this card into the mega menu`, getProp(props, "FEATURED")?.span ?? node.span);
                        }
                    }
                    const splitProp = getProp(props, "SPLIT");
                    const stickyProp = getProp(props, "STICKY");
                    const splitOn = (splitProp !== undefined && boolProp(props, "SPLIT", "KL3115", "SECTION SPLIT")) ||
                        (stickyProp !== undefined && typeof stickyProp.value === "string" && stickyProp.value.trim().toLowerCase() === "split");
                    if (splitOn) {
                        if (node.tag !== "SECTION") {
                            this.reportError("KL3115", `Sticky-split belongs on a SECTION, not ${node.tag}`, (splitProp ?? stickyProp)?.span ?? node.span);
                        }
                        else {
                            const elementChildren = node.children.filter((c) => c.kind !== "Effect");
                            if (elementChildren.length < 2) {
                                this.reportError("KL3115", `Sticky-split SECTION needs at least two element children: the first sticks, the rest scroll beside it`, node.span);
                            }
                        }
                    }
                    if (getProp(props, "HOVERREVEAL") !== undefined) {
                        const hover = boolProp(props, "HOVERREVEAL", "KL3118", "HOVERREVEAL");
                        if (hover) {
                            const overlays = node.children.filter((c) => c.kind === "Container" && truthy(c.props ?? [], "CARDOVERLAY"));
                            if (overlays.length === 0) {
                                this.reportError("KL3118", `HOVERREVEAL card has no CARDOVERLAY child: add a DIV with CARDOVERLAY "true" holding the revealed content`, node.span);
                            }
                            else if (overlays.length > 1) {
                                this.reportError("KL3118", `HOVERREVEAL card has ${overlays.length} CARDOVERLAY children: keep one overlay`, node.span);
                            }
                        }
                    }
                    if (truthy(props, "CARDOVERLAY")) {
                        const parentHover = parent !== null &&
                            parent.kind === "Container" &&
                            truthy(parent.props ?? [], "HOVERREVEAL");
                        if (!parentHover) {
                            this.reportError("KL3118", `CARDOVERLAY belongs inside a HOVERREVEAL card DIV`, getProp(props, "CARDOVERLAY")?.span ?? node.span);
                        }
                    }
                    const fx = containerEffects(node);
                    if (fx.reveal?.words && EFFECT_HOST_TAGS.has(node.tag)) {
                        const textTargets = node.children.filter((c) => c.kind === "Leaf" &&
                            (c.tag === "H1" || c.tag === "H2" || c.tag === "H3" || c.tag === "P" || c.tag === "TEXT" || c.tag === "ITEM"));
                        if (textTargets.length === 0) {
                            const wordsProp = node.children
                                .filter((c) => c.kind === "Effect")
                                .flatMap((c) => (c.kind === "Effect" ? c.props : []))
                                .find((p) => p.name.toUpperCase() === "WORDS");
                            this.reportError("KL3120", `EFFECT REVEAL WORDS has no text to reveal: add an H1/H2/H3/P/TEXT child, or drop WORDS for a whole-element reveal`, wordsProp?.span ?? node.span);
                        }
                    }
                }
                // Recurse with parent context.
                if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin" || node.kind === "Modal" || node.kind === "FormStep" || node.kind === "Consent") {
                    visit(node.children, node);
                }
                else if (node.kind === "Tabs") {
                    for (const tab of node.tabs)
                        visit(tab.children, node);
                }
                else if (node.kind === "Accordion") {
                    for (const item of node.items)
                        visit(item.children, node);
                }
                else if (node.kind === "Steps") {
                    for (const item of node.items)
                        visit(item.children, node);
                }
            }
        };
        visit(page.body?.children ?? [], null);
    }
    /**
     * Effects (spec 3.11, KL3100–KL3108): placement, kind/option
     * validity, the particle budget, dead effects, and gradient
     * contrast. The particle budget is a hard error (KL3102)
     * unless the effect records a RELAXED reason (KL3103) — the
     * same contract as the byte/request budgets (spec 3.10).
     */
    checkEffects(page) {
        // Parent-aware walk: an EFFECT's host is its direct parent.
        const hosts = [];
        const visit = (nodes, parent) => {
            for (const node of nodes) {
                if (node.kind === "Effect") {
                    if (parent === null || parent.kind !== "Container" || !EFFECT_HOST_TAGS.has(parent.tag)) {
                        this.reportError("KL3105", `EFFECT ${node.effect || "…"} has no host here: EFFECT lines decorate a SECTION, HEADER, FOOTER or DIV — move this line inside the container it should decorate`, node.span, {
                            description: "Remove this EFFECT line",
                            edits: [
                                {
                                    line: node.span.line,
                                    column: 1,
                                    endLine: node.span.endLine + 1,
                                    endColumn: 1,
                                    newText: "",
                                },
                            ],
                        });
                    }
                    continue;
                }
                if (node.kind === "Container") {
                    const effects = effectChildren(node);
                    if (EFFECT_HOST_TAGS.has(node.tag) && effects.length > 0) {
                        hosts.push({ container: node, effects });
                    }
                    visit(node.children, node);
                }
                else if (node.kind === "Form" || node.kind === "Modal" || node.kind === "Plugin" || node.kind === "Use") {
                    visit(node.children, node);
                }
                else if (node.kind === "Tabs") {
                    for (const tab of node.tabs)
                        visit(tab.children, node);
                }
                else if (node.kind === "Accordion") {
                    for (const item of node.items)
                        visit(item.children, node);
                }
            }
        };
        visit(page.body?.children ?? [], null);
        let pageParticles = 0;
        let pageBudgetReported = false;
        for (const { container, effects } of hosts) {
            const seenKinds = new Map();
            for (const node of effects) {
                const kindRaw = node.effect.trim().toUpperCase();
                if (!EFFECT_KINDS.includes(kindRaw)) {
                    const closest = closestMatch(kindRaw.toLowerCase(), EFFECT_KINDS.map((k) => k.toLowerCase()));
                    const fixKind = (closest ?? "particles").toUpperCase();
                    const fix = node.effectSpan !== undefined
                        ? {
                            description: `Change EFFECT ${node.effect} to EFFECT ${fixKind}`,
                            edits: [
                                {
                                    line: node.effectSpan.line,
                                    column: node.effectSpan.column,
                                    endLine: node.effectSpan.endLine,
                                    endColumn: node.effectSpan.endColumn,
                                    newText: fixKind,
                                },
                            ],
                        }
                        : undefined;
                    this.reportError("KL3100", `Unknown effect "${node.effect}": EFFECT kinds are PARTICLES, REVEAL, PARALLAX and GRADIENT${closest ? ` — did you mean ${closest.toUpperCase()}?` : ""}`, node.effectSpan ?? node.span, fix);
                    continue;
                }
                const kind = kindRaw;
                const firstOfKind = seenKinds.get(kind);
                if (firstOfKind !== undefined) {
                    this.reportError("KL3106", `Duplicate EFFECT ${kind} on this ${container.tag}: one EFFECT line per kind per container — merge the options into the first EFFECT ${kind} line`, node.span, {
                        description: `Remove this duplicate EFFECT ${kind} line`,
                        edits: [
                            {
                                line: node.span.line,
                                column: 1,
                                endLine: node.span.endLine + 1,
                                endColumn: 1,
                                newText: "",
                            },
                        ],
                    });
                    continue;
                }
                seenKinds.set(kind, node);
                const resolved = resolveEffect(node);
                if (resolved === null)
                    continue;
                for (const issue of resolved.issues) {
                    if (issue.issue === "unknown-option") {
                        const closest = closestMatch(issue.prop.name.toLowerCase(), EFFECT_OPTIONS[kind].map((o) => o.toLowerCase()));
                        this.reportError("KL3100", issue.message, issue.prop.span, {
                            description: closest
                                ? `Rename ${issue.prop.name} to ${closest.toUpperCase()}`
                                : `Remove the ${issue.prop.name} option`,
                            edits: [
                                closest
                                    ? {
                                        line: issue.prop.span.line,
                                        column: issue.prop.span.column,
                                        endLine: issue.prop.span.line,
                                        endColumn: issue.prop.span.column + issue.prop.name.length,
                                        newText: closest.toUpperCase(),
                                    }
                                    : {
                                        line: issue.prop.span.line,
                                        column: Math.max(1, issue.prop.span.column - 1),
                                        endLine: issue.prop.span.endLine,
                                        endColumn: issue.prop.span.endColumn,
                                        newText: "",
                                    },
                            ],
                        });
                    }
                    else if (issue.issue === "duplicate-option") {
                        this.reportError("KL3100", issue.message, issue.prop.span, {
                            description: `Remove the duplicate ${issue.prop.name} option`,
                            edits: [
                                {
                                    line: issue.prop.span.line,
                                    column: Math.max(1, issue.prop.span.column - 1),
                                    endLine: issue.prop.span.endLine,
                                    endColumn: issue.prop.span.endColumn,
                                    newText: "",
                                },
                            ],
                        });
                    }
                    else if (issue.issue === "relaxed-without-reason") {
                        this.reportError("KL3104", issue.message, issue.prop.span, {
                            description: 'Add a reason: RELAXED "reason"',
                            edits: [
                                {
                                    line: issue.prop.span.line,
                                    column: issue.prop.span.column,
                                    endLine: issue.prop.span.endLine,
                                    endColumn: issue.prop.span.endColumn,
                                    newText: 'RELAXED "reason"',
                                },
                            ],
                        });
                    }
                    else {
                        // invalid-value (KL3101); colour options get the
                        // nearest-valid-colour fix, like KL3093.
                        let fix;
                        const name = issue.prop.name.toUpperCase();
                        if ((name === "COLOR" || name === "FROM" || name === "TO") && typeof issue.prop.value === "string") {
                            if (isValidColorValue(issue.prop.value.trim()))
                                continue;
                            const suggestion = suggestColor(issue.prop.value) ?? "#FFFFFF";
                            fix = this.replacePropFix(issue.prop, suggestion, `Change ${name} to "${suggestion}"`);
                        }
                        else if (name === "SPEED" && typeof issue.prop.value === "string") {
                            const closest = closestMatch(issue.prop.value.trim().toLowerCase(), ["slow", "normal", "fast"]) ?? "normal";
                            fix = this.replacePropFix(issue.prop, closest, `Change SPEED to "${closest}"`);
                        }
                        else if (name === "COUNT") {
                            fix = this.replacePropFix(issue.prop, "90", 'Change COUNT to "90"');
                        }
                        else if (name === "STAGGER") {
                            fix = this.replacePropFix(issue.prop, "90", 'Change STAGGER to "90"');
                        }
                        else if (name === "DEPTH") {
                            fix = this.replacePropFix(issue.prop, "0.3", 'Change DEPTH to "0.3"');
                        }
                        else if (name === "ANGLE") {
                            fix = this.replacePropFix(issue.prop, "135", 'Change ANGLE to "135"');
                        }
                        this.reportError("KL3101", issue.message, issue.prop.span, fix);
                    }
                }
                // Colour validity for options the model accepted as
                // non-empty strings (KL3101 via the strict colour check).
                for (const name of ["COLOR", "FROM", "TO"]) {
                    const prop = getProp(node.props, name);
                    if (prop === undefined || typeof prop.value !== "string" || prop.value.trim() === "")
                        continue;
                    if (!EFFECT_OPTIONS[kind].includes(name))
                        continue;
                    if (isValidColorValue(prop.value.trim()))
                        continue;
                    const suggestion = suggestColor(prop.value) ?? "#FFFFFF";
                    this.reportError("KL3101", `Invalid ${kind} ${name} "${prop.value}": expected a CSS colour such as "#FFFFFF" (#RGB, #RRGGBB, rgb()/hsl() with valid components, or a named colour)`, prop.span, this.replacePropFix(prop, suggestion, `Change ${name} to "${suggestion}"`));
                }
                if (resolved.particles) {
                    const spec = resolved.particles;
                    pageParticles += spec.count;
                    const overSingle = spec.count > PARTICLE_MAX_COUNT;
                    const overPage = pageParticles > PARTICLE_PAGE_MAX;
                    if (overSingle || overPage) {
                        const detail = overSingle
                            ? `PARTICLES COUNT "${spec.count}" exceeds the particle budget of ${PARTICLE_MAX_COUNT} per effect`
                            : `this page's particle total (${pageParticles}) exceeds the page particle budget of ${PARTICLE_PAGE_MAX}`;
                        if (spec.relaxed) {
                            this.reportWarning("KL3103", `${detail}, explicitly relaxed: "${spec.relaxed}" (recorded in the proof record)`, node.span);
                        }
                        else if (overSingle || !pageBudgetReported) {
                            pageBudgetReported = true;
                            const countProp = getProp(node.props, "COUNT");
                            this.reportError("KL3102", `${detail}: lower COUNT to "${PARTICLE_MAX_COUNT}" or record an explicit exception with RELAXED "why this page needs more particles"`, countProp?.span ?? node.span, countProp
                                ? this.replacePropFix(countProp, String(PARTICLE_MAX_COUNT), `Change COUNT to "${PARTICLE_MAX_COUNT}"`)
                                : undefined);
                        }
                    }
                }
            }
            // Dead effects (KL3107) + gradient contrast (KL3108).
            const fx = containerEffects(container);
            const hasBgImage = getProp(container.props ?? [], "BACKGROUNDIMAGE") !== undefined ||
                this.styleRuleProp(container.tag, "BACKGROUNDIMAGE") !== undefined;
            if (fx.parallax && !hasBgImage && !fx.gradient && !fx.particles) {
                const node = effects.find((e) => e.effect.toUpperCase() === "PARALLAX");
                this.reportWarning("KL3107", `PARALLAX on this ${container.tag} has nothing to move: add a BACKGROUNDIMAGE, an EFFECT GRADIENT or an EFFECT PARTICLES layer for it to lag`, node?.span ?? container.span);
            }
            if (fx.gradient && hasBgImage) {
                const node = effects.find((e) => e.effect.toUpperCase() === "GRADIENT");
                this.reportWarning("KL3107", `GRADIENT on this ${container.tag} sits behind its BACKGROUNDIMAGE and will not be seen: remove the BACKGROUNDIMAGE or the EFFECT GRADIENT`, node?.span ?? container.span);
            }
            if (fx.reveal && revealTargets(container).length === 0) {
                const node = effects.find((e) => e.effect.toUpperCase() === "REVEAL");
                this.reportWarning("KL3107", `REVEAL on this ${container.tag} has no children to reveal: add content children, or remove the EFFECT REVEAL line`, node?.span ?? container.span);
            }
            if (fx.gradient) {
                const fg = this.effectiveTextColour(page, container);
                if (fg !== null) {
                    const node = effects.find((e) => e.effect.toUpperCase() === "GRADIENT");
                    for (const name of ["FROM", "TO"]) {
                        const stop = name === "FROM" ? fx.gradient.from : fx.gradient.to;
                        const ratio = contrastRatio(fg, stop);
                        if (ratio !== null && ratio < 4.5) {
                            const prop = node ? getProp(node.props, name) : undefined;
                            const fixed = this.passingShade(stop, fg);
                            this.reportError("KL3108", `GRADIENT ${name} "${stop}" drops this ${container.tag}'s text (${fg}) to ${ratio}:1 contrast — below the WCAG AA 4.5:1 the proof guarantees: pick a stop that keeps the text readable`, prop?.span ?? node?.span ?? container.span, prop && fixed !== null
                                ? this.replacePropFix(prop, fixed, `Change ${name} to "${fixed}" (passes AA against ${fg})`)
                                : undefined);
                        }
                    }
                }
            }
        }
    }
    /**
     * The container's effective text colour for the gradient
     * contrast guarantee: instance COLOR, then class COLOR
     * (EXTENDS-flattened, later classes win), then the STYLE rule
     * for the tag, then the global STYLE COLOR, then the default
     * ink. Returns null when the colour is not a plain colour
     * (e.g. a gradient), so the check stays honest.
     */
    effectiveTextColour(page, container) {
        const plain = (value) => typeof value === "string" && isValidColorValue(value.trim()) ? value.trim() : null;
        const own = plain(getProp(container.props ?? [], "COLOR")?.value);
        if (own !== null)
            return own;
        const classNames = (getProp(container.props ?? [], "CLASS")?.value ?? "")
            .split(/\s+/)
            .filter(Boolean);
        if (classNames.length > 0 && page.styles) {
            const byName = new Map(page.styles.classes.map((d) => [d.name, d]));
            const resolveClass = (name, seen) => {
                if (seen.has(name))
                    return null;
                const def = byName.get(name);
                if (!def)
                    return null;
                const direct = plain(getProp(def.props, "COLOR")?.value);
                if (direct !== null)
                    return direct;
                return def.extends ? resolveClass(def.extends, new Set([...seen, name])) : null;
            };
            for (let i = classNames.length - 1; i >= 0; i--) {
                const found = resolveClass(classNames[i], new Set());
                if (found !== null)
                    return found;
            }
        }
        const rule = plain(this.styleRuleProp(container.tag, "COLOR")?.value);
        if (rule !== null)
            return rule;
        const global = plain(getProp(page.style?.props ?? [], "COLOR")?.value);
        if (global !== null)
            return global;
        return "#1A1A1A";
    }
    /**
     * Nearest shade of `stop` that reaches AA contrast against
     * `fg`: step the colour toward black or white (whichever
     * direction increases contrast) until it passes. Null when
     * the stop cannot be parsed as a plain colour.
     */
    passingShade(stop, fg) {
        const hex = /^#([0-9a-fA-F]{6})$/.exec(stop.trim());
        const rgb = hex
            ? [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16))
            : null;
        if (rgb === null)
            return null;
        const toHex = (parts) => `#${parts.map((n) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
        const current = contrastRatio(fg, stop) ?? 0;
        for (const factor of [0.85, 0.7, 0.55, 0.4, 0.25, 0.12, 0]) {
            const darker = toHex(rgb.map((n) => n * factor));
            if ((contrastRatio(fg, darker) ?? 0) >= 4.5)
                return darker;
            const lighter = toHex(rgb.map((n) => n + (255 - n) * (1 - factor)));
            if ((contrastRatio(fg, lighter) ?? 0) >= 4.5)
                return lighter;
        }
        return current >= 4.5 ? stop : null;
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
            // Spec 3.20.4: LINK/META/FOOTERLINK/FOOTERTEXT repeat by design.
            if (context === "HEAD" && ["LINK", "META", "FOOTERLINK", "FOOTERTEXT", "GLOBALCSS"].includes(prop.name))
                continue;
            // ATTR repeats by design (one line per custom attribute);
            // duplicate attribute names are KL3010 in checkCustomAttrs.
            if (prop.name === "ATTR")
                continue;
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
        if (budget !== undefined && typeof budget.value === "string") {
            const standaloneRelaxed = budget.value.trim() === "" && budget.relaxed !== undefined;
            if (!standaloneRelaxed && parseBudget(budget.value) === null) {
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
        }
        // Spec 3.10: REQUESTS budget + RELAXED reasons.
        const requests = getProp(head.props, "REQUESTS");
        if (requests !== undefined && typeof requests.value === "string") {
            const standaloneRelaxed = requests.value.trim() === "" && requests.relaxed !== undefined;
            if (!standaloneRelaxed && parseRequestBudget(requests.value) === null) {
                const numeric = /^\s*(\d+)\s*[a-zA-Z]*\s*$/.exec(requests.value);
                const fixed = numeric !== null ? numeric[1] : "3";
                this.reportError("KL3087", `Invalid REQUESTS "${requests.value}": expected a whole number of external requests such as "3" (distinct http(s) image/video URLs the page loads)`, requests.span, {
                    description: `Change REQUESTS to "${fixed}"`,
                    edits: [
                        {
                            line: requests.span.line,
                            column: requests.span.column,
                            endLine: requests.span.endLine,
                            endColumn: requests.span.endColumn,
                            newText: `REQUESTS "${fixed}"`,
                        },
                    ],
                });
            }
        }
        for (const name of ["BUDGET", "REQUESTS"]) {
            const prop = getProp(head.props, name);
            if (prop !== undefined && prop.relaxed !== undefined && prop.relaxed.trim() === "") {
                const cap = typeof prop.value === "string" && prop.value.trim() !== "" ? ` "${prop.value}"` : "";
                this.reportError("KL3088", `${name} RELAXED needs a reason: the reason is recorded in the proof record so a reviewer can see why this page may exceed its budget. Write ${name}${cap} RELAXED "why this page needs more room".`, prop.span, {
                    description: `Add a reason: ${name}${cap} RELAXED "reason"`,
                    edits: [
                        {
                            line: prop.span.line,
                            column: prop.span.column,
                            endLine: prop.span.endLine,
                            endColumn: prop.span.endColumn,
                            newText: `${name}${cap} RELAXED "reason"`,
                        },
                    ],
                });
            }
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
            (typeof analytics.value !== "string" ||
                (!/^G-[A-Z0-9]{4,}$/i.test(analytics.value.trim()) && !/^vercel$/i.test(analytics.value.trim())))) {
            this.reportError("KL3042", `Invalid ANALYTICS "${String(analytics.value)}": expected a Google Analytics 4 measurement ID such as "G-ABC123XYZ", or "vercel" for Vercel Web Analytics + Speed Insights`, analytics.span);
        }
        // Spec 3.9: CANONICAL / OGIMAGE must be absolute https URLs.
        for (const name of ["CANONICAL", "OGIMAGE"]) {
            const prop = getProp(head.props, name);
            if (prop !== undefined &&
                (typeof prop.value !== "string" || !/^https:\/\/[^\s"<>]+$/i.test(prop.value.trim()))) {
                this.reportError("KL3042", `Invalid ${name} "${String(prop.value)}": expected an absolute https URL such as "https://example.com/page.html"`, prop.span);
            }
        }
        // Spec 3.13: PUBLISHED must be an ISO date or datetime.
        const published = getProp(head.props, "PUBLISHED");
        if (published !== undefined) {
            const value = typeof published.value === "string" ? published.value.trim() : "";
            const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(value);
            const isoDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.test(value);
            const parsed = isoDate || isoDateTime ? Date.parse(value) : Number.NaN;
            if (Number.isNaN(parsed)) {
                this.reportError("KL3131", `Invalid PUBLISHED "${String(published.value)}": expected an ISO date such as "2026-12-11" or a datetime such as "2026-12-11T09:00:00Z"`, published.span);
            }
        }
        // Spec 3.20.4: custom head links/meta + footer extras.
        const extrasProblems = validateHeadExtras(headExtras({ page }), getProp(head.props, "CANONICAL") !== undefined);
        for (const problem of extrasProblems) {
            this.reportError("KL3176", problem.message, problem.prop.span);
        }
        // Site-wide custom CSS (HEAD GLOBALCSS lines): same plain-
        // language rules Studio checks before saving.
        const globalCssProp = head.props.find((p) => p.name === "GLOBALCSS");
        if (globalCssProp !== undefined) {
            for (const problem of validateGlobalCss(globalCssFromAst({ page }))) {
                this.reportError("KL3183", problem, globalCssProp.span);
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
            this.reportError("KL3042", `Invalid BUSINESS PHONE "${String(phone.value)}": expected a phone number such as "+44 7700 900123"`, phone.span);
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
        // DESTINATION repeats by design (one line per destination).
        this.checkDuplicateProps(props.filter((p) => p.name !== "DESTINATION"), "FORM");
        this.checkValueKinds(props, FORM_PROP_SPECS, "FORM");
        this.checkColourAndLengthProps(props, "FORM");
        this.checkEffectStyleProps(props, "FORM");
        this.checkCustomAttrs(props, "FORM", true);
        const action = getProp(props, "ACTION");
        const key = getProp(props, "KEY");
        const inputs = [];
        walkBody(node.children, (child) => {
            if (child.kind === "Input")
                inputs.push(child);
        });
        const inputCount = inputs.length;
        // --- Spec 3.10 taint basics: DESTINATION declarations and
        // per-field SEND routing. Taint mode activates only when the
        // form declares DESTINATIONs or any INPUT carries SEND;
        // legacy ACTION-only forms keep their exact old behaviour.
        const destinationProps = props.filter((p) => p.name === "DESTINATION");
        const hasSend = inputs.some((input) => getProp(input.props, "SEND") !== undefined);
        const taintMode = destinationProps.length > 0 || hasSend;
        const endpointOk = (raw) => {
            const v = raw.trim();
            if (v.toLowerCase() === "web3forms")
                return true;
            try {
                const url = new URL(v);
                return (url.protocol === "https:" ||
                    (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
            }
            catch {
                return false;
            }
        };
        const declared = new Map();
        for (const dest of destinationProps) {
            const name = typeof dest.arg === "string" ? dest.arg : "";
            const endpoint = typeof dest.value === "string" ? dest.value : "";
            if (!/^[a-z][a-z0-9-]*$/.test(name)) {
                const fixed = slugify(name) || "destination";
                this.reportError("KL3091", `Invalid DESTINATION name "${name}": destination names are lowercase slugs such as "crm" or "email-inbox" (SEND refers to them by name)`, dest.span, {
                    description: `Rename the destination to "${fixed}" (update SEND lines too)`,
                    edits: [
                        {
                            line: dest.span.line,
                            column: dest.span.column,
                            endLine: dest.span.endLine,
                            endColumn: dest.span.endColumn,
                            newText: `DESTINATION "${fixed}" "${endpoint}"`,
                        },
                    ],
                });
                continue;
            }
            if (name === "action") {
                this.reportError("KL3091", `DESTINATION "action" is reserved: the ACTION endpoint is already the implicit destination "action". Rename this destination, e.g. DESTINATION "main" "${endpoint}".`, dest.span, {
                    description: 'Rename the destination to "main" (update SEND lines too)',
                    edits: [
                        {
                            line: dest.span.line,
                            column: dest.span.column,
                            endLine: dest.span.endLine,
                            endColumn: dest.span.endColumn,
                            newText: `DESTINATION "main" "${endpoint}"`,
                        },
                    ],
                });
                continue;
            }
            if (declared.has(name)) {
                this.reportError("KL3091", `Duplicate DESTINATION "${name}": each destination name may be declared once per FORM`, dest.span, {
                    description: `Remove the duplicate DESTINATION "${name}" line`,
                    edits: [{ line: dest.span.line, column: 1, endLine: dest.span.line + 1, endColumn: 1, newText: "" }],
                });
                continue;
            }
            if (!endpointOk(endpoint)) {
                const fixedEndpoint = /^http:\/\//i.test(endpoint.trim())
                    ? endpoint.trim().replace(/^http:\/\//i, "https://")
                    : "web3forms";
                this.reportError("KL3091", `Invalid DESTINATION "${name}" endpoint "${endpoint}": expected "web3forms" or an https:// endpoint URL (http://localhost is allowed for local testing)`, dest.valueSpan ?? dest.span, {
                    description: `Change the "${name}" endpoint to "${fixedEndpoint}"`,
                    edits: [
                        {
                            line: dest.span.line,
                            column: dest.span.column,
                            endLine: dest.span.endLine,
                            endColumn: dest.span.endColumn,
                            newText: `DESTINATION "${name}" "${fixedEndpoint}"`,
                        },
                    ],
                });
                continue;
            }
            declared.set(name, dest);
        }
        const declaredNames = new Set(declared.keys());
        if (action !== undefined)
            declaredNames.add("action");
        if (taintMode) {
            const firstDestination = [...declared.keys()][0] ?? (action !== undefined ? "action" : destinationProps[0]?.arg ?? "action");
            const sentTo = new Set();
            for (const input of inputs) {
                const send = getProp(input.props, "SEND");
                const nameProp = getProp(input.props, "NAME");
                const label = nameProp !== undefined && typeof nameProp.value === "string" && nameProp.value.trim() !== ""
                    ? nameProp.value.trim()
                    : "field";
                if (send === undefined || typeof send.value !== "string" || send.value.trim() === "") {
                    this.reportError("KL3089", `INPUT "${label}" is collected but flows to no declared destination: this FORM declares DESTINATIONs, so every field must name where it goes. Add SEND "${firstDestination}" (comma-separate several, e.g. SEND "crm,email").`, send?.span ?? input.span, send === undefined
                        ? {
                            description: `Add SEND "${firstDestination}" to INPUT "${label}"`,
                            edits: [
                                {
                                    line: input.span.line + 1,
                                    column: 1,
                                    endLine: input.span.line + 1,
                                    endColumn: 1,
                                    newText: `        SEND "${firstDestination}"\n`,
                                },
                            ],
                        }
                        : this.replacePropFix(send, firstDestination, `Send "${label}" to "${firstDestination}"`));
                    continue;
                }
                const names = send.value.split(",").map((n) => n.trim()).filter((n) => n !== "");
                if (names.length === 0) {
                    this.reportError("KL3089", `INPUT "${label}" has an empty SEND: name at least one declared destination, e.g. SEND "${firstDestination}"`, send.span, this.replacePropFix(send, firstDestination, `Send "${label}" to "${firstDestination}"`));
                    continue;
                }
                for (const name of names) {
                    if (declaredNames.has(name)) {
                        sentTo.add(name);
                        continue;
                    }
                    const closest = closestMatch(name, [...declaredNames]) ?? firstDestination;
                    this.reportError("KL3090", `INPUT "${label}" SENDs to "${name}", which this FORM does not declare: declared destinations are ${[...declaredNames].map((d) => `"${d}"`).join(", ") || "none"}. Declare DESTINATION "${name}" "https://…" or fix the SEND name.`, send.span, this.replacePropFix(send, names.map((n) => (n === name ? closest : n)).join(","), `Send "${label}" to "${closest}" instead`));
                }
            }
            for (const [name, dest] of declared) {
                if (!sentTo.has(name)) {
                    this.reportWarning("KL3092", `DESTINATION "${name}" receives no fields: no INPUT SENDs to it. Add SEND "${name}" to a field, or remove the DESTINATION.`, dest.span);
                }
            }
        }
        const keyValue = typeof key?.value === "string" ? key.value.trim() : "";
        const keyUsable = keyValue !== "" && !/^(replace|your_|placeholder|changeme)/i.test(keyValue);
        const destinationWeb3Forms = [...declared.values()].some((d) => typeof d.value === "string" && d.value.trim().toLowerCase() === "web3forms");
        if (action === undefined) {
            if (destinationProps.length === 0) {
                this.reportWarning("KL3041", "FORM has no ACTION: it does not deliver enquiries anywhere. Add ACTION \"web3forms\" (with a KEY) or an https endpoint so submissions reach an inbox", node.span);
                if (key !== undefined) {
                    this.reportWarning("KL3041", "KEY without ACTION \"web3forms\" has no effect: add ACTION \"web3forms\" or remove the KEY", key.span);
                }
                return;
            }
            // Declared DESTINATIONs configure delivery without ACTION.
            if (destinationWeb3Forms && !keyUsable) {
                this.reportWarning("KL3041", "Web3Forms form has no usable KEY: set KEY \"…\" in the FORM or \"forms.web3formsKey\" in kelik.json — until then the form refuses to send instead of pretending to deliver", (key ?? destinationProps[0]).span);
            }
            if (key !== undefined && !destinationWeb3Forms) {
                this.reportWarning("KL3041", "KEY is only used with a \"web3forms\" destination: no declared destination receives the key", key.span);
            }
            if (inputCount === 0) {
                this.reportWarning("KL3041", "FORM with DESTINATIONs has no INPUT fields: there is nothing to submit", node.span);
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
            if (!endpointOk(value)) {
                this.reportError("KL3041", `Invalid FORM ACTION "${value}": expected "web3forms" or an https:// endpoint URL (http://localhost is allowed for local testing)`, action.span);
                return;
            }
            if (key !== undefined && !destinationWeb3Forms) {
                this.reportWarning("KL3041", "KEY is only used with ACTION \"web3forms\": this endpoint receives no key", key.span);
            }
        }
        else if (!keyUsable) {
            this.reportWarning("KL3041", "Web3Forms form has no usable KEY: set KEY \"…\" in the FORM or \"forms.web3formsKey\" in kelik.json — until then the form refuses to send instead of pretending to deliver", (key ?? action).span);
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
            const suggested = suggestLength(width.value, ["px"]);
            const fixed = suggested !== null && parseContentWidth(suggested) !== null ? suggested : "1100px";
            this.reportError("KL3026", `Invalid STYLE WIDTH "${width.value}": the page-level WIDTH sets the content column and must be a px value between 480px and 1600px (default 860px)`, width.span, {
                description: `Change WIDTH to "${fixed}"`,
                edits: [
                    {
                        line: width.span.line,
                        column: width.span.column,
                        endLine: width.span.endLine,
                        endColumn: width.span.endColumn,
                        newText: `WIDTH "${fixed}"`,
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
     * Transform / placement / reveal-timing style props:
     * TRANSITION/SCALE/ROTATE/CURSOR/PLACEMENT are KL3010 when
     * malformed, TRANSLATEX/TRANSLATEY/OFFSET* are KL3026 lengths,
     * REVEALDURATION/REVEALDELAY are KL3048 interaction timing.
     * Called from every style context (STYLE, rules, classes,
     * container instances, prop blocks, FORM).
     */
    checkEffectStyleProps(props, context) {
        const bad = (code, prop, expected, fixValue) => {
            this.reportError(code, `Invalid ${prop.name} "${String(prop.value)}" in ${context}: expected ${expected}`, prop.span, fixValue === undefined
                ? undefined
                : {
                    description: `Change ${prop.name} to "${fixValue}"`,
                    edits: [
                        {
                            line: prop.span.line,
                            column: prop.span.column,
                            endLine: prop.span.endLine,
                            endColumn: prop.span.endColumn,
                            newText: `${prop.name} "${fixValue}"`,
                        },
                    ],
                });
        };
        const str = (name) => {
            const prop = getProp(props, name);
            return prop !== undefined && typeof prop.value === "string" ? prop : undefined;
        };
        const transition = str("TRANSITION");
        if (transition !== undefined && !isValidTransition(transition.value)) {
            bad("KL3010", transition, 'a transition such as "all 300ms ease" (property, duration in ms/s, optional easing and delay; no url() or javascript:)', "all 300ms ease");
        }
        const scale = str("SCALE");
        if (scale !== undefined) {
            const v = scale.value.trim();
            const ok = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:\s+-?(?:\d+(?:\.\d+)?|\.\d+))?$/.test(v) &&
                v.split(/\s+/).every((n) => Number(n) !== 0 && Math.abs(Number(n)) <= 10);
            if (!ok)
                bad("KL3010", scale, 'a non-zero scale factor with magnitude at most 10, e.g. "1.05" (a negative factor flips that axis, e.g. "-1 1")', "1.05");
        }
        for (const name of ["SKEWX", "SKEWY"]) {
            const prop = str(name);
            if (prop !== undefined) {
                const v = prop.value.trim();
                if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)deg$/.test(v) || Math.abs(parseFloat(v)) > 89) {
                    bad("KL3010", prop, 'degrees between -89 and 89, e.g. "-6deg"', "0deg");
                }
            }
        }
        const flip = str("FLIP");
        if (flip !== undefined && !FLIP_VALUES.includes(flip.value.trim().toLowerCase())) {
            bad("KL3010", flip, `one of ${FLIP_VALUES.join(", ")}`, "none");
        }
        const alignSelf = str("ALIGNSELF");
        if (alignSelf !== undefined && ![...ALIGN_SELF_VALUES, "flex-start", "flex-end"].includes(alignSelf.value.trim().toLowerCase())) {
            bad("KL3010", alignSelf, `one of ${ALIGN_SELF_VALUES.join(", ")}`, "auto");
        }
        const order = str("ORDER");
        if (order !== undefined) {
            const v = order.value.trim();
            if (!/^-?\d+$/.test(v) || Math.abs(Number(v)) > 9999) {
                bad("KL3010", order, 'an integer from -9999 to 9999, e.g. "-1"', "0");
            }
        }
        for (const name of ["FLEXGROW", "FLEXSHRINK"]) {
            const prop = str(name);
            if (prop !== undefined) {
                const v = prop.value.trim();
                if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(v) || Number(v) > 100) {
                    bad("KL3010", prop, 'a number from 0 to 100, e.g. "1"', "1");
                }
            }
        }
        const flexBasis = str("FLEXBASIS");
        if (flexBasis !== undefined) {
            const v = flexBasis.value.trim().toLowerCase();
            if (!["auto", "content"].includes(v) && !/^(?:\d+(?:\.\d+)?|\.\d+)(?:px|%|em|rem|vw|vh|ch)$/.test(v) && v !== "0") {
                bad("KL3026", flexBasis, 'a length or percentage such as "240px" or "33%", or "auto" / "content"', "auto");
            }
        }
        const mask = str("MASK");
        if (mask !== undefined && !isValidMask(mask.value)) {
            bad("KL3010", mask, 'a gradient mask such as "linear-gradient(180deg, #000 60%, transparent)" or "none" (url() masks are refused)', "none");
        }
        const clipPath = str("CLIPPATH");
        if (clipPath !== undefined && !isValidClipPath(clipPath.value)) {
            bad("KL3010", clipPath, 'a clip shape such as "inset(0 0 20% 0 round 16px)", "circle(50% at 50% 50%)" or "polygon(0 0, 100% 0, 100% 85%, 0 100%)", or "none"', "none");
        }
        const rotate = str("ROTATE");
        if (rotate !== undefined) {
            const v = rotate.value.trim();
            if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)deg$/.test(v) || Math.abs(parseFloat(v)) > 360) {
                bad("KL3010", rotate, 'degrees between -360 and 360, e.g. "-2deg"', "0deg");
            }
        }
        for (const name of ["TRANSLATEX", "TRANSLATEY"]) {
            const prop = str(name);
            if (prop !== undefined && !/^(?:-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|%)|-?0(?:\.0+)?)$/.test(prop.value.trim())) {
                bad("KL3026", prop, 'a px or % shift, e.g. "12px" or "-50%"', "0px");
            }
        }
        for (const [name, allowed] of [["CURSOR", CURSORS], ["PLACEMENT", PLACEMENTS]]) {
            const prop = str(name);
            if (prop !== undefined && !allowed.includes(prop.value.trim().toLowerCase())) {
                const closest = closestMatch(prop.value.trim().toLowerCase(), [...allowed]);
                bad("KL3010", prop, `one of ${allowed.join(", ")}`, closest ?? allowed[0]);
            }
        }
        for (const name of ["OFFSETOP", "OFFSETLEFT", "OFFSETRIGHT", "OFFSETBOTTOM"]) {
            const prop = str(name);
            if (prop !== undefined && !/^(?:auto|-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|%)|-?0(?:\.0+)?)$/i.test(prop.value.trim())) {
                bad("KL3026", prop, 'a px or % offset or "auto", e.g. "16px"', "0px");
            }
        }
        for (const name of ["REVEALDURATION", "REVEALDELAY"]) {
            const prop = str(name);
            if (prop !== undefined) {
                const m = /^(\d{1,5})(?:ms)?$/i.exec(prop.value.trim());
                if (m === null || Number(m[1]) > 10000) {
                    bad("KL3048", prop, 'milliseconds from 0 to 10000, e.g. "900" or "900ms"', name === "REVEALDURATION" ? "600" : "0");
                }
            }
        }
    }
    /**
     * Custom attributes: ATTR "data-track" "hero" lines. Only
     * allowlisted data- and aria- names with plain-text values pass
     * (KL3010 otherwise); the same attribute twice is KL3010, and
     * ATTR in STYLE / a STYLES class is refused — attributes belong
     * on the element itself, a class cannot carry them.
     */
    checkCustomAttrs(props, context, onElement) {
        const seen = new Set();
        for (const prop of props) {
            if (prop.name !== "ATTR")
                continue;
            if (!onElement) {
                this.reportError("KL3010", `ATTR in ${context}: custom attributes belong on the element itself, not in STYLE or a STYLES class — move the ATTR line onto the element`, prop.span);
                continue;
            }
            const name = typeof prop.arg === "string" ? prop.arg.trim().toLowerCase() : "";
            const value = typeof prop.value === "string" ? prop.value : "";
            if (name === "aria-label") {
                this.reportError("KL3010", `ATTR "aria-label" in ${context}: use the ARIA prop for the accessible label instead`, prop.span);
                continue;
            }
            if (!isValidCustomAttrName(name)) {
                this.reportError("KL3010", `Invalid ATTR "${name}" in ${context}: only allowlisted data-* hooks (not the reserved data-kelik-* runtime names) and known aria-* attributes are accepted`, prop.span);
                continue;
            }
            if (seen.has(name)) {
                this.reportError("KL3010", `Duplicate ATTR "${name}" in ${context}: each custom attribute may be set once per element`, prop.span);
                continue;
            }
            seen.add(name);
            if (!isValidCustomAttrValue(name, value)) {
                this.reportError("KL3010", `Invalid ATTR "${name}" value "${value}" in ${context}: plain text up to 200 characters (boolean aria attributes take "true" or "false")`, prop.span);
            }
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
        // Spec 3.10: strict colour (KL3093) and length (KL3026)
        // validation. Page-level STYLE WIDTH is owned by checkStyle's
        // content-column range check, so it is skipped here.
        this.checkColourAndLengthProps(props, context, context === "STYLE" ? new Set(["WIDTH"]) : new Set());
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
        enumCheck("STICKY", ["true", "false", "split"]);
        enumCheck("PEEK", ["true", "false"]);
        enumCheck("MEGA", ["true", "false"]);
        enumCheck("FEATURED", ["true", "false"]);
        enumCheck("SPLIT", ["true", "false"]);
        enumCheck("HOVERREVEAL", ["true", "false"]);
        enumCheck("CARDOVERLAY", ["true", "false"]);
        enumCheck("VALIGN", ["top", "center", "bottom"]);
        enumCheck("JUSTIFY", ["start", "center", "end", "space-between", "space-around", "space-evenly", "flex-start", "flex-end"]);
        enumCheck("DIRECTION", ["row", "column", "row-reverse", "column-reverse"]);
        enumCheck("BREAKAFTER", ["page", "column", "avoid", "auto"]);
        enumCheck("ALIGNITEMS", ["start", "center", "end", "stretch", "baseline", "flex-start", "flex-end"]);
        enumCheck("ANCHOR", ["bottom", "top"]);
        enumCheck("MARKER", ["bullet", "check", "traffic"]);
        enumCheck("FULLBLEED", ["true", "false"]);
        enumCheck("CONTROLS", ["below", "overlay"]);
        enumCheck("WRAP", ["true", "false", "wrap", "nowrap", "wrap-reverse"]);
        enumCheck("FULL", ["true", "false"]);
        enumCheck("FONTSTYLE", ["italic", "normal"]);
        enumCheck("NOWRAP", ["true", "false"]);
        enumCheck("UNDERLINE", ["true", "false"]);
        enumCheck("ELLIPSIS", ["true", "false"]);
        enumCheck("DISABLED", ["true", "false"]);
        enumCheck("OVERFLOW", ["hidden", "visible"]);
        enumCheck("HIDE", ["small", "mid"]);
        enumCheck("BGSIZE", ["cover", "contain", "auto"]);
        this.checkEffectStyleProps(props, context);
        this.checkCustomAttrs(props, context, !(context === "STYLE" || context.startsWith("STYLE ") || context.startsWith("CLASS ")));
        const sticky = getProp(props, "STICKY");
        if (sticky !== undefined && owner !== null && owner !== "HEADER") {
            const value = typeof sticky.value === "string" ? sticky.value.trim().toLowerCase() : "";
            if (value === "split") {
                // Spec 3.11 sticky-split: SECTION only (KL3115).
                if (owner !== "SECTION") {
                    this.reportError("KL3115", `STICKY "split" in ${context}: sticky-split belongs on a SECTION, not ${owner}`, sticky.span);
                }
            }
            else {
                this.reportWarning("KL3025", `STICKY in ${context}: only HEADER can stick to the top of the viewport; the property is ignored here`, sticky.span);
            }
        }
        // FULLBLEED/CONTROLS in a STYLE rule for the wrong element
        // (instance placement is checked in checkFitLab).
        if (context.startsWith("STYLE ") && owner !== null) {
            const fb = getProp(props, "FULLBLEED");
            if (fb !== undefined && owner !== "SECTION") {
                this.reportError("KL3181", `FULLBLEED in ${context}: full-bleed belongs on a SECTION, not ${owner}`, fb.span);
            }
            const ctl = getProp(props, "CONTROLS");
            if (ctl !== undefined && owner !== "CAROUSEL") {
                this.reportError("KL3182", `CONTROLS in ${context}: carousel controls belong on a CAROUSEL, not ${owner}`, ctl.span);
            }
        }
        const visible = getProp(props, "VISIBLE");
        if (visible !== undefined && typeof visible.value === "string") {
            const n = Number(visible.value.trim());
            if (!Number.isInteger(n) || n < 1 || n > 4) {
                this.reportError("KL3010", `Invalid VISIBLE "${visible.value}" in ${context}: expected "1", "2", "3" or "4" (slides shown at once on wide screens)`, visible.span);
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
        this.checkUrlProp(getProp(props, "BACKGROUNDIMAGE"), context);
        this.checkUrlProp(getProp(props, "VIDEOBG"), context);
        this.checkUrlProp(getProp(props, "VIDEOPOSTER"), context);
        const videoBytes = getProp(props, "VIDEOBYTES");
        if (videoBytes !== undefined && (typeof videoBytes.value !== "string" || !/^\d+$/.test(videoBytes.value.trim()))) {
            this.reportError("KL3110", `Invalid VIDEOBYTES "${String(videoBytes.value)}" in ${context}: expected a byte count such as "2400000"`, videoBytes.span);
        }
    }
    /** KL3019: style values must not break out of their declaration. */
    checkStyleValues(props) {
        for (const prop of props) {
            // ATTR values are attribute text (escaped on output, checked
            // by checkCustomAttrs), not CSS declarations.
            if (prop.name === "ATTR")
                continue;
            if (typeof prop.value !== "string")
                continue;
            const value = prop.value;
            if (!isSafeCssValue(value)) {
                this.reportError("KL3019", `Invalid style value for ${prop.name}: values must not contain < > { } ;, CSS comments, or resource-loading functions such as url( or image-set( (in any escape spelling)`, prop.span);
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
            // Spec 3.11: string-typed boolean-valued style props (PEEK,
            // MEGA, …) accept both TRUE and "true" spellings.
            const stringBool = spec.type === "string" &&
                spec.values?.includes("true") &&
                spec.values?.includes("false") &&
                (isBool || (typeof prop.value === "string" && /^(true|false)$/i.test(prop.value.trim())));
            if (!stringBool && (spec.type === "boolean") !== isBool) {
                this.reportError("KL3010", `Property ${prop.name} in ${context} expects a ${spec.type} value`, prop.span);
            }
        }
    }
    // ------------------------------------------------------------------
    // BODY
    // ------------------------------------------------------------------
    /**
       * CUSTOM custom-code checks: KL3173 always warns the block is
       * sandboxed and unverified (guarantees cover the rest of the
       * page); KL3174 refuses secret-key patterns and javascript:
       * URLs in the code; KL3175 covers a malformed block (bad name,
       * missing/duplicate CODE, unknown/duplicate props, bad HEIGHT,
       * invalid/duplicate INPUT names).
       */
    checkCustom(node) {
        const label = node.name ? `CUSTOM "${node.name}"` : "CUSTOM";
        this.reportWarning("KL3173", `${label} is unverified custom code: it runs sandboxed (allow-scripts only, never allow-same-origin) and Kelik does not verify it — guarantees cover the rest of the page, not this block`, node.span);
        if (!CUSTOM_NAME_RE.test(node.name)) {
            this.reportError("KL3175", `Invalid CUSTOM name "${node.name}": names start with a letter and use letters, digits, "-" and "_", e.g. CUSTOM "my-widget"`, node.span);
        }
        const seenProps = new Set();
        for (const prop of node.props) {
            if (prop.name === "CODE") {
                this.reportError("KL3175", `${label} has more than one CODE line: keep exactly one CODE "..." holding the whole block`, prop.span);
                continue;
            }
            if (prop.name === "INPUT") {
                this.reportError("KL3175", `${label} INPUT needs a quoted name, e.g. INPUT "title"`, prop.span);
                continue;
            }
            if (prop.name !== "HEIGHT" && prop.name !== "TITLE") {
                this.reportError("KL3175", `Unknown line ${prop.name} in ${label}: CUSTOM holds HEIGHT, TITLE, INPUT and CODE lines only`, prop.span);
                continue;
            }
            if (seenProps.has(prop.name)) {
                this.reportError("KL3175", `Duplicate ${prop.name} in ${label}: keep one ${prop.name} line`, prop.span);
                continue;
            }
            seenProps.add(prop.name);
            if (typeof prop.value !== "string") {
                this.reportError("KL3175", `${prop.name} in ${label} must be a quoted string`, prop.span);
            }
            else if (prop.name === "HEIGHT" && !CUSTOM_HEIGHT_RE.test(prop.value.trim())) {
                this.reportError("KL3175", `Invalid HEIGHT "${prop.value}" in ${label}: expected a CSS length such as "320px" (px, %, vh, vw, em, rem or ch; a bare number means px)`, prop.valueSpan ?? prop.span);
            }
            else if (prop.name === "TITLE" && prop.value.trim() === "") {
                this.reportError("KL3175", `TITLE in ${label} is empty: it is the iframe's accessible name, e.g. TITLE "Price calculator"`, prop.valueSpan ?? prop.span);
            }
        }
        const seenInputs = new Set();
        for (const input of node.inputs) {
            if (!CUSTOM_NAME_RE.test(input)) {
                this.reportError("KL3175", `Invalid INPUT name "${input}" in ${label}: input names start with a letter and use letters, digits, "-" and "_"`, node.span);
            }
            else if (seenInputs.has(input)) {
                this.reportError("KL3175", `Duplicate INPUT "${input}" in ${label}: declare each input once`, node.span);
            }
            seenInputs.add(input);
        }
        if (node.code.trim() === "") {
            this.reportError("KL3175", `${label} has no CODE: add one CODE "..." line holding the custom HTML/CSS/JS`, node.span);
            return;
        }
        const forbidden = forbiddenCustomCode(node.code);
        if (forbidden !== null) {
            this.reportError("KL3174", `${label} CODE contains ${forbidden} — refused: sandboxed custom code still ships in the page, so secret keys stay in your own backend/hosting environment and script URLs never belong in CUSTOM code`, node.span);
        }
    }
    /**
     * AGENT task checks (KL3185): closed tool vocabulary, goal
     * required, steps capped, risky steps always confirm.
     * Payment/login/password tools do not exist — naming one is
     * an error, never a capability.
     */
    checkAgent(node) {
        const label = node.name ? `AGENT "${node.name}"` : "AGENT";
        if (!AGENT_NAME_RE.test(node.name)) {
            this.reportError("KL3185", `Invalid AGENT name "${node.name}": names are lowercase letters, digits and "-", starting with a letter, e.g. AGENT "book-table"`, node.span);
        }
        const allowed = new Set(["GOAL", "ALLOW", "MAXSTEPS", "CONFIRM", "LABEL"]);
        const seen = new Set();
        let goal = "";
        for (const prop of node.props) {
            if (!allowed.has(prop.name)) {
                this.reportError("KL3185", `Unknown line ${prop.name} in ${label}: AGENT holds GOAL, ALLOW, MAXSTEPS, CONFIRM and LABEL lines only`, prop.span);
                continue;
            }
            if (seen.has(prop.name)) {
                this.reportError("KL3185", `Duplicate ${prop.name} in ${label}: keep one ${prop.name} line`, prop.span);
                continue;
            }
            seen.add(prop.name);
            if (typeof prop.value !== "string") {
                this.reportError("KL3185", `${prop.name} in ${label} must be a quoted string`, prop.span);
                continue;
            }
            const value = prop.value.trim();
            if (prop.name === "GOAL")
                goal = value;
            if (prop.name === "ALLOW") {
                for (const tool of value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)) {
                    if (AGENT_FORBIDDEN_TOOLS.includes(tool)) {
                        this.reportError("KL3185", `${label} ALLOW names "${tool}": Kelik never pays, logs in or types passwords — that tool does not exist. Remove it; the user does that part themselves`, prop.valueSpan ?? prop.span);
                    }
                    else if (!AGENT_TOOLS.includes(tool)) {
                        this.reportError("KL3185", `${label} ALLOW names unknown tool "${tool}": allowed tools are ${AGENT_TOOLS.join(", ")}`, prop.valueSpan ?? prop.span);
                    }
                }
                if (!value)
                    this.reportError("KL3185", `${label} ALLOW is empty: list the tools, or remove ALLOW to allow all of them`, prop.valueSpan ?? prop.span);
            }
            if (prop.name === "MAXSTEPS") {
                const n = Number(value);
                if (!Number.isInteger(n) || n < 1 || n > 40) {
                    this.reportError("KL3185", `${label} MAXSTEPS "${value}" is outside 1-40: the agent stops honestly at the cap instead of running forever`, prop.valueSpan ?? prop.span);
                }
            }
            if (prop.name === "CONFIRM" && !["risky", "always"].includes(value.toLowerCase())) {
                this.reportError("KL3185", `${label} CONFIRM "${value}" is not allowed: use "risky" (only delete/command/install ask) or "always" (every step asks). Risky steps always confirm`, prop.valueSpan ?? prop.span);
            }
            if (prop.name === "LABEL" && (value === "" || value.length > 80)) {
                this.reportError("KL3185", `${label} LABEL must be 1-80 characters of button text`, prop.valueSpan ?? prop.span);
            }
        }
        if (!goal) {
            this.reportError("KL3185", `${label} has no GOAL: add GOAL "..." saying what the agent must achieve`, node.span);
        }
        else if (goal.length > 500) {
            this.reportError("KL3185", `${label} GOAL is ${goal.length} characters: keep the goal under 500 so the agent and the user can both read it`, node.span);
        }
    }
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
    // Detection lives in data/schema.ts (isSupabaseSecretKey /
    // jwtRoleClaim): whitespace-tolerant and payload-claim based,
    // so a line-wrapped service_role JWT is still caught. A regex
    // over the raw text alone was evadable by wrapping the key.
    static JWT_RE = /[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;
    /**
     * KL3030: a token-like string or a TOKEN property anywhere in the
     * source is a hard error. Tokens are entered at runtime on the
     * generated sign-in bar and stored only in the visitor's browser,
     * encrypted; a token in source would be published with the page.
     */
    scanForSecrets(page) {
        const scanValue = (value, span, valueSpan) => {
            if (isSupabaseSecretKey(value)) {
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
                if (table.records.length > 0) {
                    // Spec 3.10: RECORDs without a FIELD schema compile as an
                    // untyped collection (warning), unchecked.
                    const diagnostic = warning("KL3080", `DATA "${table.name}" declares RECORD seeds but no FIELD schema: the records compile unchecked. Add FIELD declarations (e.g. FIELD "name" TEXT REQUIRED) to get compile-time type checking of every record.`, table.span);
                    diagnostic.fix = {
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
                    };
                    this.diagnostics.push(diagnostic);
                }
                else {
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
            }
            const isSupabase = table.backend === "supabase";
            const isSql = table.backend === "mysql" || table.backend === "postgres";
            const isLocal = table.backend === "local";
            if (isLocal) {
                // Spec 3.13: LOCAL tables are compile-time content. They
                // need no repository, but anything that needs a runtime
                // backend (LIVE refresh, PRIVATE encryption, data views)
                // is KL3137 — checked here and in checkDataView.
                const liveProp = getProp(table.props, "LIVE");
                const isLive = table.live === true ||
                    (liveProp !== undefined &&
                        (liveProp.value === true ||
                            (typeof liveProp.value === "string" && liveProp.value.trim().toUpperCase() === "TRUE")));
                if (isLive) {
                    this.reportError("KL3137", `DATA "${table.name}" is LOCAL but marked LIVE: live refresh needs a public backend (GITHUB or SUPABASE). Remove LIVE, or give the table a backend`, table.span);
                }
                for (const field of table.fields) {
                    if (field.private || field.encrypted) {
                        this.reportError("KL3137", `FIELD "${field.name}" in LOCAL table "${table.name}" is ${field.private ? "PRIVATE" : "ENCRYPTED"}: encryption needs a backend to protect records at rest. LOCAL records are public compile-time content — remove the flag, or give the table a backend`, field.span);
                    }
                }
            }
            else if (isSupabase) {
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
            this.checkUnknownProps(table.props, new Set(["GITHUB", "REPO", "SUBMIT", "SEALKEY", "SUPABASE", "ANONKEY", "PUBLIC", "ROLES", "PERMIT", "MYSQL", "POSTGRES", "LOCAL", "LIVE"]), `DATA "${table.name}"`);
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
                if ((field.type.toUpperCase() === "CHOICE" || field.type.toUpperCase() === "ENUM") &&
                    (field.choices === undefined || field.choices.length === 0)) {
                    this.reportError("KL3031", `${field.type.toUpperCase()} field "${field.name}" in DATA "${table.name}" has no options: write FIELD "${field.name}" ${field.type.toUpperCase()} "Small,Medium,Large"`, field.span, {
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
            this.checkRecords(table);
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
        // Spec 3.12: a BIND displays its table too.
        if (page.body) {
            walkBody(page.body.children, (node) => {
                if (node.kind === "Bind")
                    usedTables.add(node.table);
            });
        }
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
            if (table !== undefined && table.backend === "local") {
                // Spec 3.13: data views talk to a runtime backend; LOCAL
                // tables are compile-time content rendered with BIND.
                this.reportError("KL3137", `${label} "${view.table}" needs a runtime backend, but DATA "${view.table}" is LOCAL (compile-time content). Render it with BIND "${view.table}", or give the table a GITHUB/SUPABASE backend`, view.span);
            }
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
                    const filterValue = eq > 0 ? raw.slice(eq + 1) : "";
                    const field = table.fields.find((f) => f.name === filterField);
                    const known = filterField === "status" || field !== undefined;
                    if (!known) {
                        const closest = closestMatch(filterField, [...table.fields.map((f) => f.name), "status"]);
                        this.reportError("KL3034", `FILTER "${raw}" in DATATABLE "${view.table}" is not field=value on a declared field (or status): use e.g. FILTER "status=pending"${closest ? `. Did you mean "${closest}"?` : ""}`, filter.span, closest === null
                            ? undefined
                            : this.replacePropFix(filter, `${closest}=${filterValue === "" ? "pending" : filterValue}`, `Filter on "${closest}" instead`));
                    }
                    else if (filterField === "status") {
                        const statuses = ["pending", "approved", "rejected", "paid"];
                        if (!statuses.includes(filterValue.trim().toLowerCase())) {
                            const closest = closestMatch(filterValue.trim().toLowerCase(), statuses) ?? "pending";
                            this.reportError("KL3083", `FILTER "${raw}" in DATATABLE "${view.table}" filters on status "${filterValue}", which is not a record status (${statuses.join(", ")})`, filter.span, this.replacePropFix(filter, `status=${closest}`, `Filter on status "${closest}"`));
                        }
                    }
                    else if (field !== undefined) {
                        // Spec 3.10: the FILTER value must fit the field's type.
                        const problem = this.fieldValueProblem(field, filterValue);
                        if (problem !== null) {
                            this.reportError("KL3083", `FILTER "${raw}" in DATATABLE "${view.table}" compares ${field.type.toUpperCase()} field "${filterField}" with "${filterValue}", which ${problem.problem}`, filter.span, problem.fixed === undefined
                                ? undefined
                                : this.replacePropFix(filter, `${filterField}=${problem.fixed}`, `Filter on "${filterField}=${problem.fixed}"`));
                        }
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
                this.reportWarning("KL3034", `DATA "${table.name}" is never displayed: add DATATABLE "${table.name}", DATAFORM "${table.name}" or BIND "${table.name}" to the BODY`, table.span);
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
    /** Placeholder seed value for a field type (KL3078 fix). */
    recordPlaceholder(field) {
        switch (field.type.toUpperCase()) {
            case "BOOL":
                return "TRUE";
            case "NUMBER":
                return '"0"';
            case "MONEY":
                return '"0.00"';
            case "DATE":
                return '"2026-01-01"';
            case "EMAIL":
                return '"name@example.com"';
            case "TEL":
                return '"+440000000000"';
            case "URL":
                return '"https://example.com"';
            case "IMAGE":
                return '"image.jpg"';
            case "CHOICE":
            case "ENUM":
                return `"${field.choices?.[0] ?? "Option"}"`;
            case "RELATION":
                return '"record-id"';
            default:
                return '"value"';
        }
    }
    /** A real YYYY-MM-DD calendar date? */
    isRealDate(value) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
        if (match === null)
            return false;
        const y = Number(match[1]);
        const m = Number(match[2]);
        const d = Number(match[3]);
        const date = new Date(Date.UTC(y, m - 1, d));
        return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
    }
    /** A record URL value: allowed scheme or relative, no whitespace. */
    isRecordUrl(value) {
        const v = value.trim();
        if (v === "" || /[\s\u0000-\u0020\u007f]/.test(v))
            return false;
        if (!isValidUrl(v))
            return false;
        if (/^https?:\/\//i.test(v)) {
            try {
                return new URL(v).hostname !== "";
            }
            catch {
                return false;
            }
        }
        return true;
    }
    /** A record IMAGE value: a URL/path ending in an image extension. */
    isRecordImage(value) {
        if (!this.isRecordUrl(value))
            return false;
        const pathOnly = value.trim().split(/[?#]/)[0];
        return /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(pathOnly);
    }
    /**
     * Type-check one string value against a FIELD type (shared by
     * RECORD seeds and FILTER values). Returns a problem
     * description plus a corrected value when one is mechanical.
     */
    fieldValueProblem(field, raw) {
        const type = field.type.toUpperCase();
        const value = raw.trim();
        switch (type) {
            case "TEXT":
            case "PASSWORD":
                return null;
            case "NUMBER":
                return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)
                    ? null
                    : { problem: `is not a number`, fixed: "0" };
            case "MONEY": {
                if (/^[£$€]?\s?\d+(?:\.\d{1,2})?$/.test(value))
                    return null;
                const numeric = /(\d+(?:\.\d+)?)/.exec(value.replace(/,/g, ""));
                const n = numeric !== null ? Number(numeric[1]) : Number.NaN;
                return {
                    problem: `is not a money amount (expected e.g. "4.50" or "£4.50")`,
                    ...(Number.isFinite(n) && n >= 0 ? { fixed: n.toFixed(2) } : { fixed: "0.00" }),
                };
            }
            case "BOOL":
                return /^(true|false)$/i.test(value)
                    ? null
                    : {
                        problem: `is not a boolean (expected TRUE or FALSE)`,
                        fixed: /^(yes|y|1)$/i.test(value) ? "true" : /^(no|n|0)$/i.test(value) ? "false" : "true",
                    };
            case "DATE": {
                if (this.isRealDate(value))
                    return null;
                const loose = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(value);
                const fixed = loose !== null
                    ? `${loose[1]}-${loose[2].padStart(2, "0")}-${loose[3].padStart(2, "0")}`
                    : "2026-01-01";
                return { problem: `is not a real date in YYYY-MM-DD form`, fixed };
            }
            case "EMAIL":
                return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
                    ? null
                    : { problem: `is not an email address`, fixed: "name@example.com" };
            case "TEL":
                return /^\+?[0-9][0-9 ()-]{5,}$/.test(value)
                    ? null
                    : { problem: `is not a phone number`, fixed: "+440000000000" };
            case "URL":
                return this.isRecordUrl(value)
                    ? null
                    : { problem: `is not a valid URL (http:, https:, mailto:, tel: or a relative path)`, fixed: "https://example.com" };
            case "IMAGE":
                return this.isRecordImage(value)
                    ? null
                    : { problem: `is not an image URL/path (expected e.g. "photos/soup.jpg" or an https image URL)`, fixed: "image.jpg" };
            case "CHOICE":
            case "ENUM": {
                const choices = field.choices ?? [];
                if (choices.includes(value))
                    return null;
                const closest = closestMatch(value, choices) ?? choices[0];
                return {
                    problem: `is not one of the declared ${type} options (${choices.join(", ")})`,
                    ...(closest !== undefined ? { fixed: closest } : {}),
                };
            }
            case "RELATION":
                return value !== "" ? null : { problem: `is empty (a RELATION value is the target record's id)`, fixed: "record-id" };
            default:
                return null;
        }
    }
    /**
     * RECORD seed validation (spec 3.10, KL3077–KL3082): every
     * seed value is type-checked against the table's FIELD
     * schema at compile time.
     */
    checkRecords(table) {
        if (table.records.length === 0 || table.fields.length === 0)
            return;
        const fieldByName = new Map();
        for (const field of table.fields) {
            if (!fieldByName.has(field.name))
                fieldByName.set(field.name, field);
        }
        const removeLineFix = (span, description) => ({
            description,
            edits: [{ line: span.line, column: 1, endLine: span.line + 1, endColumn: 1, newText: "" }],
        });
        for (const record of table.records) {
            const seen = new Set();
            for (const entry of record.values) {
                if (seen.has(entry.name)) {
                    this.reportError("KL3082", `RECORD in DATA "${table.name}" sets field "${entry.name}" twice: each field may appear once per RECORD`, entry.span, removeLineFix(entry.span, `Remove the duplicate "${entry.name}" line`));
                    continue;
                }
                seen.add(entry.name);
                const field = fieldByName.get(entry.name);
                if (field === undefined) {
                    const closest = closestMatch(entry.name, [...fieldByName.keys()]);
                    this.reportError("KL3079", `RECORD in DATA "${table.name}" sets unknown field "${entry.name}": the table declares ${[...fieldByName.keys()].map((f) => `"${f}"`).join(", ")}${closest ? `. Did you mean "${closest}"?` : ""}`, entry.nameSpan, closest === null
                        ? removeLineFix(entry.span, `Remove the unknown "${entry.name}" line`)
                        : {
                            description: `Rename "${entry.name}" to "${closest}"`,
                            edits: [
                                {
                                    line: entry.nameSpan.line,
                                    column: entry.nameSpan.column,
                                    endLine: entry.nameSpan.endLine,
                                    endColumn: entry.nameSpan.endColumn,
                                    newText: `"${closest}"`,
                                },
                            ],
                        });
                    continue;
                }
                if (field.owner) {
                    this.reportError("KL3077", `RECORD in DATA "${table.name}" sets OWNER field "${entry.name}": owner ids come from the signed-in user at runtime and cannot be seeded from source`, entry.span, removeLineFix(entry.span, `Remove the "${entry.name}" line (owners are set at runtime)`));
                    continue;
                }
                if (field.private || field.encrypted) {
                    this.reportError("KL3077", `RECORD in DATA "${table.name}" sets ${field.encrypted ? "ENCRYPTED" : "PRIVATE"} field "${entry.name}": private values must never be seeded from source (they would sit in plaintext in the repository). Seed records carry public fields only; private fields are filled by submissions.`, entry.span, removeLineFix(entry.span, `Remove the "${entry.name}" line (private fields cannot be seeded)`));
                    continue;
                }
                const type = field.type.toUpperCase();
                if (type === "CHOICE" || type === "ENUM") {
                    if (typeof entry.value !== "string") {
                        const fixed = field.choices?.[0] ?? "Option";
                        this.reportError("KL3077", `RECORD value for ${type} field "${entry.name}" in DATA "${table.name}" is a boolean: ${type} values are quoted strings, one of ${(field.choices ?? []).join(", ")}`, entry.valueSpan, {
                            description: `Change "${entry.name}" to "${fixed}"`,
                            edits: [
                                {
                                    line: entry.valueSpan.line,
                                    column: entry.valueSpan.column,
                                    endLine: entry.valueSpan.endLine,
                                    endColumn: entry.valueSpan.endColumn,
                                    newText: `"${fixed}"`,
                                },
                            ],
                        });
                    }
                    else {
                        const problem = this.fieldValueProblem(field, entry.value);
                        if (problem !== null) {
                            this.reportError("KL3081", `RECORD value "${entry.value}" for ${type} field "${entry.name}" in DATA "${table.name}" ${problem.problem}`, entry.valueSpan, problem.fixed === undefined
                                ? undefined
                                : {
                                    description: `Change "${entry.name}" to "${problem.fixed}"`,
                                    edits: [
                                        {
                                            line: entry.valueSpan.line,
                                            column: entry.valueSpan.column,
                                            endLine: entry.valueSpan.endLine,
                                            endColumn: entry.valueSpan.endColumn,
                                            newText: `"${problem.fixed}"`,
                                        },
                                    ],
                                });
                        }
                    }
                    continue;
                }
                if (type === "BOOL") {
                    if (typeof entry.value === "boolean")
                        continue;
                    const problem = this.fieldValueProblem(field, entry.value);
                    if (problem !== null) {
                        this.reportError("KL3077", `RECORD value "${entry.value}" for BOOL field "${entry.name}" in DATA "${table.name}" ${problem.problem}: write TRUE or FALSE`, entry.valueSpan, {
                            description: `Change "${entry.name}" to ${(problem.fixed ?? "true").toUpperCase()}`,
                            edits: [
                                {
                                    line: entry.valueSpan.line,
                                    column: entry.valueSpan.column,
                                    endLine: entry.valueSpan.endLine,
                                    endColumn: entry.valueSpan.endColumn,
                                    newText: (problem.fixed ?? "true").toUpperCase(),
                                },
                            ],
                        });
                    }
                    continue;
                }
                if (typeof entry.value !== "string") {
                    const fixed = this.recordPlaceholder(field);
                    this.reportError("KL3077", `RECORD value for ${type} field "${entry.name}" in DATA "${table.name}" is a boolean: ${type} values are quoted strings, e.g. "${entry.name}" ${fixed}`, entry.valueSpan, {
                        description: `Change "${entry.name}" to ${fixed}`,
                        edits: [
                            {
                                line: entry.valueSpan.line,
                                column: entry.valueSpan.column,
                                endLine: entry.valueSpan.endLine,
                                endColumn: entry.valueSpan.endColumn,
                                newText: fixed,
                            },
                        ],
                    });
                    continue;
                }
                if (field.required && entry.value.trim() === "") {
                    const fixed = this.recordPlaceholder(field);
                    this.reportError("KL3078", `RECORD in DATA "${table.name}" leaves REQUIRED field "${entry.name}" empty: give it a value, e.g. "${entry.name}" ${fixed}`, entry.valueSpan, {
                        description: `Set "${entry.name}" to ${fixed}`,
                        edits: [
                            {
                                line: entry.valueSpan.line,
                                column: entry.valueSpan.column,
                                endLine: entry.valueSpan.endLine,
                                endColumn: entry.valueSpan.endColumn,
                                newText: fixed,
                            },
                        ],
                    });
                    continue;
                }
                const problem = this.fieldValueProblem(field, entry.value);
                if (problem !== null) {
                    this.reportError("KL3077", `RECORD value "${entry.value}" for ${type} field "${entry.name}" in DATA "${table.name}" ${problem.problem}`, entry.valueSpan, problem.fixed === undefined
                        ? undefined
                        : {
                            description: `Change "${entry.name}" to "${problem.fixed}"`,
                            edits: [
                                {
                                    line: entry.valueSpan.line,
                                    column: entry.valueSpan.column,
                                    endLine: entry.valueSpan.endLine,
                                    endColumn: entry.valueSpan.endColumn,
                                    newText: `"${problem.fixed}"`,
                                },
                            ],
                        });
                }
            }
            for (const field of table.fields) {
                if (!field.required || field.owner || field.private || field.encrypted)
                    continue;
                if (seen.has(field.name))
                    continue;
                const placeholder = this.recordPlaceholder(field);
                this.reportError("KL3078", `RECORD in DATA "${table.name}" is missing REQUIRED field "${field.name}" (${field.type.toUpperCase()}): add "${field.name}" ${placeholder} to the RECORD`, record.span, {
                    description: `Add "${field.name}" ${placeholder} to the RECORD`,
                    edits: [
                        {
                            line: record.span.line + 1,
                            column: 1,
                            endLine: record.span.line + 1,
                            endColumn: 1,
                            newText: `        "${field.name}" ${placeholder}\n`,
                        },
                    ],
                });
            }
        }
    }
    /**
     * Live-Data bindings (spec 3.12, KL3121–KL3130): BIND views
     * rendering DATA rows as content, with a build-time snapshot
     * and — for live bindings — runtime refresh from the backend.
     * The checks keep the freshness contract honest: placeholders
     * name real public fields, live reads resolve to a public
     * backend URL, private data can never enter a snapshot, and
     * templates stay inside the renderable vocabulary.
     */
    checkLive(page) {
        // DATA LIVE prop values must be boolean (header LIVE needs none).
        for (const table of page.data) {
            const liveProp = getProp(table.props, "LIVE");
            if (liveProp !== undefined &&
                liveProp.value !== true &&
                liveProp.value !== false &&
                !(typeof liveProp.value === "string" && ["TRUE", "FALSE"].includes(liveProp.value.trim().toUpperCase()))) {
                this.reportError("KL3127", `Invalid LIVE "${String(liveProp.value)}" in DATA "${table.name}": expected TRUE or FALSE`, liveProp.span, {
                    description: "Change LIVE to TRUE",
                    edits: [
                        {
                            line: liveProp.span.line,
                            column: liveProp.span.column,
                            endLine: liveProp.span.endLine,
                            endColumn: liveProp.span.endColumn,
                            newText: "LIVE TRUE",
                        },
                    ],
                });
            }
        }
        if (page.body === null)
            return;
        const byName = new Map(page.data.map((t) => [t.name, t]));
        const schemas = new Map(extractDataSchema(page).map((s) => [s.name, s]));
        // Collect BINDs with placement context (KL3129: not in FORM).
        const binds = [];
        const collect = (nodes, inForm) => {
            for (const node of nodes) {
                if (node.kind === "Bind")
                    binds.push({ node, inForm });
                if (node.kind === "Container" || node.kind === "Plugin" || node.kind === "Modal" || node.kind === "Use" || node.kind === "Consent") {
                    collect(node.children, inForm);
                }
                else if (node.kind === "Form") {
                    collect(node.children, true);
                }
                else if (node.kind === "FormStep") {
                    collect(node.children, true);
                }
                else if (node.kind === "Tabs") {
                    for (const tab of node.tabs)
                        collect(tab.children, inForm);
                }
                else if (node.kind === "Accordion" || node.kind === "Steps") {
                    for (const item of node.items)
                        collect(item.children, inForm);
                }
            }
        };
        collect(page.body.children, false);
        // LIVE tables with no BIND: snapshot machinery unused (warn).
        const boundTables = new Set(binds.map((b) => b.node.table));
        for (const table of page.data) {
            if (tableIsLive(table) && !boundTables.has(table.name)) {
                this.reportWarning("KL3128", `DATA "${table.name}" is LIVE but no BIND renders it: add BIND "${table.name}" with a TEMPLATE, or remove LIVE`, table.span);
            }
        }
        for (const { node, inForm } of binds) {
            const queryProp = getProp(node.props, "QUERY");
            const isQuery = queryProp !== undefined &&
                (queryProp.value === true || String(queryProp.value).trim().toLowerCase() === "true");
            const label = isQuery ? `QUERY "${node.table}"` : `BIND "${node.table}"`;
            if (queryProp !== undefined && !isQuery &&
                !(queryProp.value === false || String(queryProp.value).trim().toLowerCase() === "false")) {
                this.reportError("KL3177", `Invalid QUERY "${String(queryProp.value)}" in ${label}: the QUERY marker is "true" (written by the QUERY block) or absent`, queryProp.span);
            }
            if (inForm) {
                this.reportError("KL3129", `${label} sits inside a FORM: bindings render content rows, not form fields — move the ${isQuery ? "QUERY" : "BIND"} outside the FORM`, node.span);
            }
            this.checkUnknownProps(node.props, isQuery
                ? new Set(["EMPTY", "CLASS", "ID", "QUERY", "LIMIT", "SORT", "ORDER", "LIVE", "REFRESH"])
                : new Set(["EMPTY", "REFRESH", "CLASS", "ID", "LIVE", "QUERY"]), label);
            this.checkDuplicateProps(node.props, label);
            if (isQuery) {
                // QUERY is a compile-time loop: live refresh props would
                // promise freshness the snapshot cannot keep (KL3177).
                for (const name of ["LIVE", "REFRESH"]) {
                    const prop = getProp(node.props, name);
                    if (prop !== undefined) {
                        this.reportError("KL3177", `${name} on ${label}: QUERY renders a build-time snapshot and never refreshes at runtime — use BIND "${node.table}" LIVE for live refresh, or remove ${name}`, prop.span);
                    }
                }
                const limitProp = getProp(node.props, "LIMIT");
                if (limitProp !== undefined) {
                    const raw = typeof limitProp.value === "string" ? limitProp.value.trim() : "";
                    const n = Number(raw);
                    if (!/^\d+$/.test(raw) || n < 1 || n > 100) {
                        this.reportError("KL3177", `Invalid LIMIT "${String(limitProp.value)}" in ${label}: expected a whole number of rows from "1" to "100"`, limitProp.span, {
                            description: 'Change LIMIT to "3"',
                            edits: [{ line: limitProp.span.line, column: limitProp.span.column, endLine: limitProp.span.endLine, endColumn: limitProp.span.endColumn, newText: 'LIMIT "3"' }],
                        });
                    }
                }
                for (const [name, allowed] of [["SORT", QUERY_SORTS], ["ORDER", QUERY_ORDERS]]) {
                    const prop = getProp(node.props, name);
                    if (prop !== undefined && !(typeof prop.value === "string" && allowed.includes(prop.value.trim().toLowerCase()))) {
                        const closest = typeof prop.value === "string"
                            ? closestMatch(prop.value.trim().toLowerCase(), [...allowed]) ?? allowed[0]
                            : allowed[0];
                        this.reportError("KL3177", `Invalid ${name} "${String(prop.value)}" in ${label}: expected one of ${allowed.join(", ")}`, prop.span, {
                            description: `Change ${name} to "${closest}"`,
                            edits: [{ line: prop.span.line, column: prop.span.column, endLine: prop.span.endLine, endColumn: prop.span.endColumn, newText: `${name} "${closest}"` }],
                        });
                    }
                }
            }
            const liveProp = getProp(node.props, "LIVE");
            if (!isQuery &&
                liveProp !== undefined &&
                liveProp.value !== true &&
                liveProp.value !== false &&
                !(typeof liveProp.value === "string" && ["TRUE", "FALSE"].includes(liveProp.value.trim().toUpperCase()))) {
                this.reportError("KL3127", `Invalid LIVE "${String(liveProp.value)}" in BIND "${node.table}": expected TRUE or FALSE`, liveProp.span, {
                    description: "Change LIVE to TRUE",
                    edits: [
                        {
                            line: liveProp.span.line,
                            column: liveProp.span.column,
                            endLine: liveProp.span.endLine,
                            endColumn: liveProp.span.endColumn,
                            newText: "LIVE TRUE",
                        },
                    ],
                });
            }
            const refreshProp = getProp(node.props, "REFRESH");
            if (!isQuery && refreshProp !== undefined) {
                const raw = typeof refreshProp.value === "string" ? refreshProp.value.trim() : "";
                const n = Number(raw);
                if (!Number.isInteger(n) || !(n === 0 || (n >= LIVE_REFRESH_MIN && n <= LIVE_REFRESH_MAX))) {
                    this.reportError("KL3127", `Invalid REFRESH "${String(refreshProp.value)}" in BIND "${node.table}": expected "0" (fetch once) or a whole number of seconds from ${LIVE_REFRESH_MIN} to ${LIVE_REFRESH_MAX}`, refreshProp.span, {
                        description: 'Change REFRESH to "60"',
                        edits: [
                            {
                                line: refreshProp.span.line,
                                column: refreshProp.span.column,
                                endLine: refreshProp.span.endLine,
                                endColumn: refreshProp.span.endColumn,
                                newText: 'REFRESH "60"',
                            },
                        ],
                    });
                }
            }
            const table = byName.get(node.table);
            // QUERY "posts"/"products" need no DATA declaration: the
            // built-in field list validates placeholders, and rows come
            // from build-supplied snapshots (or SHOP products).
            const builtinFields = isQuery && table === undefined
                ? (QUERY_BUILTIN_FIELDS[node.table] ?? null)
                : null;
            if (table === undefined && builtinFields === null) {
                const closest = closestMatch(node.table, [...byName.keys(), ...(isQuery ? QUERY_BUILTIN_SOURCES : [])]);
                this.reportError("KL3121", isQuery
                    ? `QUERY "${node.table}" names no source: use ${QUERY_BUILTIN_SOURCES.map((n) => `"${n}"`).join(", ")}, or declare DATA "${node.table}" first (with FIELDs and RECORD seeds for the snapshot)`
                    : `BIND "${node.table}" names a table with no DATA block: declare DATA "${node.table}" first (with FIELDs and RECORD seeds for the snapshot)`, node.tableSpan ?? node.span, closest === null || node.tableSpan === undefined
                    ? undefined
                    : {
                        description: isQuery ? `Query "${closest}" instead` : `Bind to DATA "${closest}"`,
                        edits: [
                            {
                                line: node.tableSpan.line,
                                column: node.tableSpan.column,
                                endLine: node.tableSpan.endLine,
                                endColumn: node.tableSpan.endColumn,
                                newText: `"${closest}"`,
                            },
                        ],
                    });
                continue;
            }
            const live = !isQuery && bindingIsLive(node, table);
            const schema = schemas.get(node.table);
            // Template shape (KL3126).
            if (node.template.length === 0) {
                this.reportError("KL3126", `${label} has no TEMPLATE: add a TEMPLATE block with one row's content, e.g. H3 "{${table?.fields[0]?.name ?? builtinFields?.[0] ?? "name"}}"`, node.span, {
                    description: "Add a TEMPLATE block",
                    edits: [
                        {
                            line: node.span.line + 1,
                            column: 1,
                            endLine: node.span.line + 1,
                            endColumn: 1,
                            newText: `    TEMPLATE\n        P "{${table?.fields[0]?.name ?? builtinFields?.[0] ?? "name"}}"\n    END TEMPLATE\n`,
                        },
                    ],
                });
            }
            const checkTemplate = (nodes) => {
                for (const child of nodes) {
                    if (!LIVE_TEMPLATE_KINDS.has(child.kind)) {
                        this.reportError("KL3126", `${label} TEMPLATE holds a ${child.kind} node: templates render text, containers, links, images and buttons only (no forms, inputs, data views, calls or nested bindings)`, child.span);
                        continue;
                    }
                    if (child.kind === "Container" || child.kind === "Use" || child.kind === "Plugin") {
                        checkTemplate(child.children);
                    }
                }
            };
            checkTemplate(node.template);
            // Placeholder fields (KL3122 unknown, KL3124 private exposure).
            const fieldByName = new Map((schema?.fields ?? []).map((f) => [f.name, f]));
            const knownFields = new Set(builtinFields ?? [...fieldByName.keys()]);
            if (isQuery && table !== undefined) {
                // QUERY row aliases (codegen/query.ts): title/name and
                // image spellings resolve from each other.
                if (knownFields.has("name"))
                    knownFields.add("title");
                if (knownFields.has("title"))
                    knownFields.add("name");
                if (knownFields.has("cover") || knownFields.has("photo"))
                    knownFields.add("image");
            }
            for (const { name, node: holder } of templatePlaceholders(node.template)) {
                const field = fieldByName.get(name);
                if (!knownFields.has(name)) {
                    const closest = closestMatch(name, [...knownFields]);
                    this.reportError("KL3122", builtinFields !== null
                        ? `${label} TEMPLATE references {${name}}, but "${node.table}" rows carry no field "${name}" (fields: ${builtinFields.join(", ")})${closest ? ` — did you mean {${closest}}?` : ""}`
                        : `${label} TEMPLATE references {${name}}, but DATA "${node.table}" declares no field "${name}"${closest ? ` — did you mean {${closest}}?` : ""}`, holder.span);
                }
                else if (field !== undefined && !isLiveExposedField(field)) {
                    this.reportError("KL3124", `${label} TEMPLATE renders {${name}}, but field "${name}" is ${field.owner ? "OWNER" : field.type === "PASSWORD" ? "a PASSWORD" : "PRIVATE/ENCRYPTED"}: bindings publish public content only — remove the placeholder or make the field public`, holder.span);
                }
            }
            // QUERY SORT field must exist on the source (KL3177).
            if (isQuery) {
                const sortProp = getProp(node.props, "SORT");
                const sort = typeof sortProp?.value === "string" ? sortProp.value.trim().toLowerCase() : "";
                const sortFields = {
                    date: ["date", "created", "date_label"],
                    title: ["title", "name"],
                    price: ["price", "amount"],
                };
                const wanted = sortFields[sort];
                if (sortProp !== undefined && wanted !== undefined && knownFields.size > 0 &&
                    !wanted.some((field) => knownFields.has(field))) {
                    this.reportError("KL3177", `${label} SORT "${sort}" needs a ${wanted.join(" or ")} field, but "${node.table}" carries none (fields: ${[...knownFields].join(", ")})`, sortProp.span);
                }
            }
            // Placeholders hiding in non-placeholder props (KL3126).
            const scanProps = (nodes) => {
                for (const child of nodes) {
                    if (LIVE_PROP_BLOCK_KINDS.has(child.kind)) {
                        const pb = child;
                        for (const prop of pb.props) {
                            if (typeof prop.value === "string" && extractPlaceholders(prop.value).length > 0) {
                                const allowed = ["URL", "SOURCE", "SRC", "ALT", "CAPTION", "TEXT", "LABEL", "TITLE"].includes(prop.name);
                                if (!allowed) {
                                    this.reportError("KL3126", `${label} TEMPLATE puts a {field} placeholder in ${prop.name}: placeholders belong in text or in URL/SOURCE/ALT/CAPTION/TEXT/LABEL/TITLE props`, prop.span);
                                }
                            }
                        }
                    }
                    if (child.kind === "Container" || child.kind === "Use" || child.kind === "Plugin")
                        scanProps(child.children);
                }
            };
            scanProps(node.template);
            if (!live || table === undefined)
                continue;
            // LOCAL tables report KL3137 in checkData; live read checks
            // would only duplicate it.
            if (table.backend === "local")
                continue;
            // Live requirements: typed schema, public read, resolvable URL.
            if (table.fields.length === 0) {
                this.reportError("KL3128", `BIND "${node.table}" is live but DATA "${node.table}" declares no FIELD schema: live rows are validated against the typed schema before they may replace the snapshot — add FIELD declarations`, table.span);
            }
            if (table.records.length === 0) {
                this.reportWarning("KL3128", `Live BIND "${node.table}" has no RECORD snapshot: first paint and no-JS visitors see the EMPTY text until the backend answers. Add RECORD seeds to DATA "${node.table}" (kelik db create seeds the backend from the same records)`, node.span);
            }
            if (schema !== undefined) {
                // Public-read requirement (KL3125).
                if (schema.backend === "supabase" && schema.public !== true && this.liveConfig?.readUrl === undefined) {
                    this.reportError("KL3125", `Live BIND "${node.table}" reads anonymously, but DATA "${node.table}" is not PUBLIC TRUE: row-level security would refuse the read. Add PUBLIC TRUE to the table (public content only), or point kelik.json "live.readUrl" at a public read endpoint`, table.span);
                }
                if ((schema.backend ?? "github") === "github" &&
                    this.liveConfig?.readUrl === undefined &&
                    this.liveConfig?.backend !== "mysql" &&
                    this.liveConfig?.backend !== "postgres" &&
                    this.liveConfig?.backend !== "local") {
                    const recorded = schema.repo !== "" ? this.dataRepos?.[schema.repo] : undefined;
                    const visibility = recorded ?? schema.visibility;
                    if (visibility !== "public") {
                        this.reportError("KL3125", `Live BIND "${node.table}" reads data/${node.table}.json anonymously, but repository "${schema.repo}" is not recorded public: live content must be publicly readable. Make the repository public (REPO "public"), or point kelik.json "live.readUrl" at a public read endpoint`, table.span);
                    }
                }
                if (resolveLiveReadUrl(schema, this.liveConfig) === null) {
                    if (this.liveConfig?.backend === "mysql" ||
                        this.liveConfig?.backend === "postgres" ||
                        this.liveConfig?.backend === "local") {
                        // Studio-chosen backend without a recorded read route
                        // yet (spec 3.14): the snapshot is authoritative until
                        // the API address is added — warn, never block publish.
                        this.reportWarning("KL3145", `Live BIND "${node.table}" uses the ${this.liveConfig.backend} database chosen in Studio, but no read route is recorded yet: pages show the publish-time snapshot. Deploy the Kelik API and add its address in Studio → Database so browsers can refresh live.`, node.span);
                    }
                    else {
                        this.reportError("KL3123", `Live BIND "${node.table}" has no resolvable read URL: connect the backend (DATA … SUPABASE "https://…" with kelik.json "supabase", a GITHUB "owner/repo", or kelik.json "live": { "backend": "supabase"|"github", … }) so the runtime knows where to fetch rows`, node.span);
                    }
                }
            }
        }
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
                    const relationNames = [...relations.keys()];
                    const suggestedTable = relations.has(entry) ? entry : closestMatch(entry, relationNames);
                    this.reportError("KL3063", `JOIN "${entry}" in DATATABLE "${view.table}" is not table.field: write e.g. JOIN "customers.name"`, joinProp.span, suggestedTable === null
                        ? undefined
                        : this.replacePropFix(joinProp, raw.replace(entry, `${suggestedTable}.id`), `Join "${suggestedTable}.id" instead`));
                    continue;
                }
                const targetName = entry.slice(0, dot);
                const targetField = entry.slice(dot + 1);
                if (!relations.has(targetName)) {
                    const relationFieldName = `${targetName.replace(/-/g, "_")}_id`;
                    this.reportError("KL3063", `JOIN "${entry}" in DATATABLE "${view.table}" has no relation to follow: DATA "${view.table}" declares no RELATION field to "${targetName}". Add FIELD "${relationFieldName}" RELATION "${targetName}" to DATA "${view.table}" first.`, joinProp.span, {
                        description: `Add FIELD "${relationFieldName}" RELATION "${targetName}" to DATA "${view.table}"`,
                        edits: [
                            {
                                line: table.span.line + 1,
                                column: 1,
                                endLine: table.span.line + 1,
                                endColumn: 1,
                                newText: `        FIELD "${relationFieldName}" RELATION "${targetName}"\n`,
                            },
                        ],
                    });
                    continue;
                }
                const target = byName.get(targetName);
                if (target !== undefined && targetField !== "id" && !target.fields.some((f) => f.name === targetField)) {
                    const closest = closestMatch(targetField, target.fields.map((f) => f.name));
                    this.reportError("KL3063", `JOIN "${entry}" in DATATABLE "${view.table}" names field "${targetField}", which DATA "${targetName}" does not declare${closest ? `: did you mean "${targetName}.${closest}"?` : ""}`, joinProp.span, closest === null
                        ? undefined
                        : this.replacePropFix(joinProp, raw.replace(entry, `${targetName}.${closest}`), `Join "${targetName}.${closest}" instead`));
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
                    const textFields = table.fields
                        .filter((f) => ["TEXT", "EMAIL", "TEL", "URL", "CHOICE", "ENUM", "IMAGE"].includes(f.type.toUpperCase()))
                        .map((f) => f.name);
                    const closest = closestMatch(field, textFields) ?? textFields[0] ?? null;
                    this.reportError("KL3066", `SEARCH field "${field}" in DATATABLE "${view.table}" is not a declared text field of DATA "${view.table}": SEARCH matches text columns, e.g. SEARCH "name,item"${closest ? `. Did you mean "${closest}"?` : ""}`, searchProp.span, closest === null
                        ? undefined
                        : this.replacePropFix(searchProp, fields.map((f) => (f === field ? closest : f)).join(","), `Search "${closest}" instead`));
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
                const closest = closestMatch(field, [...table.fields.map((f) => f.name), "created", "status"]);
                this.reportError("KL3066", `SORT "${raw}" in DATATABLE "${view.table}" names unknown field "${field}": sort by a declared field or "created", e.g. SORT "created desc"${closest ? `. Did you mean "${closest}"?` : ""}`, sortProp.span, closest === null
                    ? undefined
                    : this.replacePropFix(sortProp, `${closest} ${dir === "desc" ? "desc" : "asc"}`, `Sort by "${closest}" instead`));
            }
            else if (dir !== "asc" && dir !== "desc") {
                const closest = closestMatch(dir, ["asc", "desc"]) ?? "asc";
                this.reportError("KL3066", `SORT "${raw}" in DATATABLE "${view.table}" has direction "${parts[1]}": expected "asc" or "desc", e.g. SORT "created desc"`, sortProp.span, this.replacePropFix(sortProp, `${field} ${closest}`, `Sort "${closest}" instead`));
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
        else if (isSupabaseSecretKey(anonValue)) {
            // KL3030 already fired in scanForSecrets; nothing more to say.
        }
        else if (!anonValue.startsWith("sb_publishable_") &&
            !(Analyzer.JWT_RE.test(anonValue.replace(/\s+/g, "")) && jwtRoleClaim(anonValue) === "anon")) {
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
                const numeric = table.fields.filter((f) => ["NUMBER", "MONEY"].includes(f.type.toUpperCase()));
                if (field === undefined) {
                    const closest = closestMatch(name, numeric.map((f) => f.name));
                    this.reportError("KL3075", `SUM names "${name}" in DATASTATS "${view.table}", which is not a field of DATA "${view.table}"${closest ? `: did you mean "${closest}"?` : `: numeric fields are ${numeric.map((f) => f.name).join(", ") || "none — add a NUMBER or MONEY field first"}`}`, sum.span, closest === null
                        ? undefined
                        : this.replacePropFix(sum, names.map((n) => (n === name ? closest : n)).join(","), `Sum "${closest}" instead`));
                }
                else if (!["NUMBER", "MONEY"].includes(field.type.toUpperCase())) {
                    const replacement = numeric[0]?.name;
                    this.reportError("KL3075", `SUM field "${name}" in DATASTATS "${view.table}" is ${field.type}: only NUMBER and MONEY fields can be summed`, sum.span, replacement === undefined
                        ? undefined
                        : this.replacePropFix(sum, names.map((n) => (n === name ? replacement : n)).join(","), `Sum "${replacement}" instead`));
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
            this.checkBlockOrigin(node);
            switch (node.kind) {
                case "Leaf": {
                    if (!KNOWN_LEAF_TAGS.has(node.tag)) {
                        this.reportError("KL3001", `Unknown command "${node.tag}"`, node.span);
                    }
                    // Spec 3.7 heading style overrides (CODE adds box props).
                    if (node.props && node.props.length > 0) {
                        this.checkUnknownProps(node.props, node.tag === "CODE"
                            ? new Set(["SIZE", "PADDING", "COLOR", "BACKGROUND", "RADIUS", "LINEHEIGHT", "FONT", "MARGINTOP", "MARGINBOTTOM", "CLASS", "ALIGNSELF", "ORDER", "ATTR"])
                            : new Set(["SIZE", "WEIGHT", "COLOR", "ALIGN", "MARGINTOP", "MARGINBOTTOM", "FONT", "CLASS", "ALIGNSELF", "ORDER", "ATTR"]), node.tag);
                        this.checkDuplicateProps(node.props, node.tag);
                        this.checkStyleValues(node.props);
                        this.checkColourAndLengthProps(node.props, node.tag);
                        this.checkClassRefs(node.props, node.tag);
                        this.checkEffectStyleProps(node.props, node.tag);
                        this.checkCustomAttrs(node.props, node.tag, true);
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
                            if (accent.link !== undefined && isValidUrl(accent.link)) {
                                this.checkLocalLink(accent.link, accent.span, `${node.tag} ACCENT`, (target) => ({
                                    description: `Change the ACCENT link to "${target}"`,
                                    edits: [
                                        {
                                            line: accent.span.line,
                                            column: accent.span.column,
                                            endLine: accent.span.endLine,
                                            endColumn: accent.span.endColumn,
                                            newText: `ACCENT "${accent.text}" "${accent.color}"${accent.weight !== undefined ? ` WEIGHT "${accent.weight}"` : ""} LINK "${target}"`,
                                        },
                                    ],
                                }));
                            }
                            if (accent.weight !== undefined && !/^(bold|normal|[1-9]00)$/i.test(accent.weight.trim())) {
                                this.reportError("KL3010", `Invalid ACCENT WEIGHT "${accent.weight}": expected "bold", "normal" or a weight such as "700"`, accent.span);
                            }
                            if (!isValidColorValue(accent.color) && !isValidAccentGradient(accent.color)) {
                                const suggestion = (/gradient\(/i.test(accent.color) ? suggestGradient(accent.color) : suggestColor(accent.color)) ??
                                    "#1B5FD9";
                                this.reportError("KL3028", `Invalid ACCENT colour "${accent.color}": use a CSS colour such as "#1B5FD9" or a linear gradient such as "linear-gradient(92deg,#2EE6A8,#7C6CFF)" (spec 3.9)`, accent.span, {
                                    description: `Replace "${accent.color}" with "${suggestion}"`,
                                    edits: [
                                        {
                                            line: accent.span.line,
                                            column: accent.span.column,
                                            endLine: accent.span.endLine,
                                            endColumn: accent.span.endColumn,
                                            newText: `ACCENT "${accent.text}" "${suggestion}"${accent.weight !== undefined ? ` WEIGHT "${accent.weight}"` : ""}${accent.link !== undefined ? ` LINK "${accent.link}"` : ""}`,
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
                        // A BIND child is a slide source too: one slide per
                        // snapshot row (the reviews-plugin shape — a data table
                        // of review cards in a carousel).
                        const slides = node.children.filter((c) => c.kind === "Slide" || c.kind === "Bind" || (c.kind === "Container" && (c.tag === "DIV" || c.tag === "SECTION")));
                        if (slides.length === 0) {
                            this.reportWarning("KL3025", "CAROUSEL has no slides: add SLIDE blocks, DIV/SECTION content slides, or a BIND over a data table", node.span);
                        }
                        for (const child of node.children) {
                            const ok = child.kind === "Slide" || child.kind === "Bind" || (child.kind === "Container" && (child.tag === "DIV" || child.tag === "SECTION"));
                            if (!ok) {
                                this.reportWarning("KL3025", "CAROUSEL child is not a slide: a carousel holds SLIDE, DIV or SECTION slides, or a BIND whose rows become slides", child.span);
                            }
                            if (child.kind === "Bind" && child.live) {
                                this.reportWarning("KL3025", "LIVE BIND inside CAROUSEL renders its build-time snapshot only: the live runtime cannot rebuild carousel slides, so drop LIVE (rebuild to refresh) or move the BIND outside the CAROUSEL", child.span);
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
                case "Slide":
                case "Audio": {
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
                    this.checkColourAndLengthProps(node.props, "TABS");
                    for (const tab of node.tabs) {
                        this.walkNodes(tab.children, { ...context, topLevel: false }, inputIds);
                    }
                    break;
                }
                case "Playground": {
                    // Spec 3.9: presets hold source text only; HEIGHT is a length.
                    this.checkColourAndLengthProps(node.props, "PLAYGROUND");
                    break;
                }
                case "Accordion": {
                    this.checkColourAndLengthProps(node.props, "ACCORDION");
                    for (const item of node.items) {
                        this.walkNodes(item.children, { ...context, topLevel: false }, inputIds);
                    }
                    break;
                }
                case "Modal": {
                    this.checkColourAndLengthProps(node.props, "MODAL");
                    this.walkNodes(node.children, { ...context, topLevel: false }, inputIds);
                    break;
                }
                case "Countdown":
                case "OpenHours":
                case "LiveContent": {
                    // Leaf widgets: validated by checkInteractions (KL3047–3049).
                    this.checkColourAndLengthProps(node.props, node.kind.toUpperCase());
                    break;
                }
                case "Call":
                case "PayButton": {
                    // Spec 3.7 leaves: validated by checkActionsAndPayments
                    // (KL3059/KL3061); nothing nested to walk.
                    break;
                }
                case "Effect": {
                    // Spec 3.11: validated by checkEffects (KL3100–KL3108);
                    // nothing nested to walk.
                    break;
                }
                case "Counter":
                case "BackToTop": {
                    // Spec 3.11 FitLab leaves: validated by checkFitLab
                    // (KL3109/KL3116); nothing nested to walk.
                    this.checkColourAndLengthProps(node.props, node.kind.toUpperCase());
                    break;
                }
                case "FormStep": {
                    this.walkNodes(node.children, { ...context, topLevel: false }, inputIds);
                    break;
                }
                case "Steps": {
                    this.checkColourAndLengthProps(node.props, "STEPS");
                    for (const item of node.items) {
                        this.walkNodes(item.children, { ...context, topLevel: false }, inputIds);
                    }
                    break;
                }
                case "Custom": {
                    // Custom code: KL3173 unverified warning + KL3174/KL3175.
                    this.checkCustom(node);
                    break;
                }
                case "Agent": {
                    this.checkAgent(node);
                    break;
                }
                case "Shop": {
                    this.checkShop(node);
                    break;
                }
                case "Mosaic": {
                    this.checkColourAndLengthProps(node.props, "MOSAIC");
                    for (const tile of node.tiles) {
                        this.checkPropBlock(tile, context, inputIds);
                    }
                    break;
                }
                case "Consent": {
                    this.checkColourAndLengthProps(node.props, "CONSENT");
                    this.walkNodes(node.children, { ...context, topLevel: false }, inputIds);
                    break;
                }
                case "Bind": {
                    // Live-Data (spec 3.12): table/placeholder checks live
                    // in checkLive; here the template children walk like
                    // any content, and the binding props are validated.
                    this.checkUnknownProps(node.props, new Set(["EMPTY", "REFRESH", "LIVE", "CLASS", "ID", "QUERY", "LIMIT", "SORT", "ORDER"]), "BIND");
                    this.checkDuplicateProps(node.props, "BIND");
                    this.checkClassRefs(node.props, "BIND");
                    this.walkNodes(node.template, { ...context, topLevel: false }, inputIds);
                    if (node.fallback)
                        this.walkNodes(node.fallback, { ...context, topLevel: false }, inputIds);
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
    /**
     * Builder block constructs (KL3178): validate the authored prop
     * lines kept in the node's origin marker against the grammar
     * table for that command, plus construct-specific rules the
     * normalised node cannot express (CALENDAR month shape, LIMIT
     * range, READMORE/AVATAR completeness, FOOTNOTES/NOTE placement,
     * TEMPLATEPART name slug). Missing TEMPLATEPART/EXTENSION targets
     * are expansion warnings, not errors here.
     */
    checkBlockOrigin(node) {
        const origin = "origin" in node ? node.origin : undefined;
        if (origin === undefined)
            return;
        const { command, props } = origin;
        const spec = commandByName(command);
        if (spec === undefined)
            return;
        const fail = (message, span = node.span) => {
            this.reportError("KL3178", message, span);
        };
        const known = new Set(spec.props.map((p) => p.name));
        for (const prop of props) {
            if (!known.has(prop.name)) {
                const closest = closestMatch(prop.name, [...known]);
                fail(`Unknown property ${prop.name} in ${command}${closest ? ` — did you mean ${closest}?` : ""} (${command} takes: ${[...known].join(", ") || "no properties"})`, prop.span);
            }
        }
        const seen = new Set();
        for (const prop of props) {
            if (seen.has(prop.name))
                fail(`Duplicate property ${prop.name} in ${command}`, prop.span);
            seen.add(prop.name);
        }
        for (const propSpec of spec.props) {
            const prop = getProp(props, propSpec.name);
            if (prop === undefined) {
                if (propSpec.required) {
                    fail(`Missing required property ${propSpec.name} in ${command}: add a line ${propSpec.name} "…" inside the ${command} block`);
                }
                continue;
            }
            if (propSpec.values !== undefined && typeof prop.value === "string" &&
                !propSpec.values.includes(prop.value.trim().toLowerCase())) {
                fail(`Invalid ${propSpec.name} "${prop.value}" in ${command}: expected one of ${propSpec.values.join(", ")}`, prop.span);
            }
            if (["URL", "LOGINURL", "LOGOUTURL", "SOURCE"].includes(propSpec.name)) {
                this.checkUrlProp(prop, command);
            }
        }
        const limit = getProp(props, "LIMIT");
        if (limit !== undefined) {
            const raw = typeof limit.value === "string" ? limit.value.trim() : "";
            const n = Number(raw);
            if (!/^\d+$/.test(raw) || n < 1 || n > 100) {
                fail(`Invalid LIMIT "${String(limit.value)}" in ${command}: expected a whole number of rows from "1" to "100"`, limit.span);
            }
        }
        switch (command) {
            case "NOTE":
                fail("NOTE belongs inside FOOTNOTES: wrap footnote lines in a FOOTNOTES block so they number in order");
                break;
            case "FOOTNOTES":
                if (node.kind === "Container" && node.children.length === 0) {
                    fail("FOOTNOTES has no NOTE lines: add at least one NOTE \"…\" inside the block");
                }
                break;
            case "CALENDAR": {
                const month = getProp(props, "MONTH");
                const raw = typeof month?.value === "string" ? month.value.trim() : "";
                const match = /^(\d{4})-(\d{2})$/.exec(raw);
                if (month !== undefined && (match === null || Number(match[2]) < 1 || Number(match[2]) > 12)) {
                    fail(`Invalid MONTH "${raw}" in CALENDAR: expected YYYY-MM such as "2026-12"`, month.span);
                }
                break;
            }
            case "AVATAR": {
                const source = getProp(props, "SOURCE");
                const name = getProp(props, "NAME");
                const hasSource = typeof source?.value === "string" && source.value.trim() !== "";
                const hasName = typeof name?.value === "string" && name.value.trim() !== "";
                if (!hasSource && !hasName) {
                    fail("AVATAR needs SOURCE \"…\" (with ALT) or NAME \"…\" for the initials fallback");
                }
                const size = getProp(props, "SIZE");
                if (size !== undefined && typeof size.value === "string" && !isImageSize(size.value)) {
                    fail(`Invalid SIZE "${size.value}" in AVATAR: expected a size such as "64px"`, size.span);
                }
                break;
            }
            case "TEMPLATEPART": {
                const name = origin.arg ?? "";
                if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
                    fail(`Invalid TEMPLATEPART name "${name}": use a lowercase slug such as "header" (the part file is partials/${name || "name"}.kelik)`);
                }
                break;
            }
            case "EXTENSION":
                if ((origin.arg ?? "").trim() === "") {
                    fail("EXTENSION needs the installed component name, e.g. EXTENSION \"Testimonials\"");
                }
                break;
            default:
                break;
        }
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
        // Spec 3.10 strict colour/length validation. IMAGE sizes and
        // BUTTON/LINK WIDTH+RADIUS keep their dedicated checks below.
        this.checkColourAndLengthProps(node.props, label, kind === "Image"
            ? new Set(["WIDTH", "HEIGHT", "RADIUS"])
            : kind === "Button" || kind === "Link"
                ? new Set(["WIDTH", "RADIUS"])
                : new Set());
        this.checkClassRefs(node.props, label);
        this.checkEffectStyleProps(node.props, label);
        this.checkCustomAttrs(node.props, label, true);
        for (const required of REQUIRED_PROPS[kind]) {
            if (getProp(node.props, required) === undefined) {
                this.reportError("KL3002", `Missing required property ${required} in ${label}`, node.span, missingPropFix(node.span, required, label));
            }
        }
        // URL safety: LINK/BUTTON URL, IMAGE/VIDEO/SLIDE SOURCE and
        // its SRC alias, LINK/BUTTON ICON, VIDEO POSTER. Every prop
        // codegen emits into href/src/poster is checked, aliases
        // included — an unchecked alias is a bypass, not a shortcut.
        this.checkUrlProp(getProp(node.props, "URL"), label);
        this.checkUrlProp(getProp(node.props, "SOURCE"), label);
        this.checkUrlProp(getProp(node.props, "SRC"), label);
        const iconProp = getProp(node.props, "ICON");
        if (!(iconProp && typeof iconProp.value === "string" && ["facebook", "instagram", "tiktok", "whatsapp", "phone", "mail", "map-pin", "star", "google"].includes(iconProp.value.trim().toLowerCase()))) {
            this.checkUrlProp(iconProp, label);
        }
        this.checkUrlProp(getProp(node.props, "POSTER"), label);
        // Spec 3.10: local LINK targets must exist among the known pages.
        if (kind === "Link") {
            const urlProp = getProp(node.props, "URL");
            if (urlProp !== undefined && typeof urlProp.value === "string" && isValidUrl(urlProp.value)) {
                this.checkLocalLink(urlProp.value, urlProp.valueSpan ?? urlProp.span, "LINK", (target) => this.replacePropFix(urlProp, target, `Change the link target to "${target}"`));
            }
        }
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
                    const fixed = suggestLength(prop.value) ?? example;
                    this.reportError("KL3026", `Invalid ${name} "${prop.value}" in IMAGE: expected a size such as "${example}" (px, %, em, rem, vw, vh or ch; a bare number means px)`, prop.span, {
                        description: `Change ${name} to "${fixed}"`,
                        edits: [
                            {
                                line: prop.span.line,
                                column: prop.span.column,
                                endLine: prop.span.endLine,
                                endColumn: prop.span.endColumn,
                                newText: `${name} "${fixed}"`,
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
                if (value !== "full" && !isSize(value) && !isClampLength(value)) {
                    const suggested = suggestLength(width.value);
                    if (suggested !== null && /^[+-]?[0-9.]+[a-z%]*$/i.test(width.value.trim())) {
                        this.reportError("KL3026", `Invalid WIDTH "${width.value}" in ${label}: expected "full" or a size such as "220px" (units: px, %, em, rem, vw, vh, ch)`, width.span, this.replacePropFix(width, suggested, `Change WIDTH to "${suggested}"`));
                    }
                    else {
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
            }
            const radius = getProp(node.props, "RADIUS");
            if (radius !== undefined && typeof radius.value === "string" && !isSize(radius.value)) {
                const fixed = suggestLength(radius.value) ?? "999px";
                this.reportError("KL3026", `Invalid RADIUS "${radius.value}" in ${label}: expected a size such as "999px"`, radius.span, this.replacePropFix(radius, fixed, `Change RADIUS to "${fixed}"`));
            }
        }
        if (kind === "Input") {
            if (!context.inForm) {
                this.reportWarning("KL3011", "INPUT outside FORM: inputs only submit inside a FORM", node.span);
                const sendOutside = getProp(node.props, "SEND");
                if (sendOutside !== undefined) {
                    this.reportError("KL3090", `SEND "${String(sendOutside.value)}" on an INPUT outside a FORM names no destination: SEND routes a field to DESTINATIONs declared on its FORM`, sendOutside.span);
                }
            }
            const type = getProp(node.props, "TYPE");
            if (type !== undefined) {
                const value = typeof type.value === "string" ? type.value.trim().toUpperCase() : "";
                if (!ALLOWED_INPUT_TYPES.has(value)) {
                    const closest = closestMatch(value, INPUT_TYPES);
                    this.reportError("KL3008", `Invalid INPUT TYPE "${String(type.value)}": allowed types are TEXT, EMAIL, PASSWORD, NUMBER, TEL, DATE and TIME`, type.span, closest === null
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
