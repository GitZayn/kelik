/**
 * HTML generation: one self-contained, minified document.
 *
 * Every piece of user text passes through escapeHtml / escapeAttr —
 * raw user text is never emitted. SCRIPT blocks are ignored in v1.0
 * (their lines are reserved for a future release; see ast.ts).
 */
import { getProp, walkBody } from "../ast.js";
import { DATA_STRINGS, callLabel, dataFormButton, dataSchemaByName, dataViewEditable, dataViewLabels, dataViewTitle, effectiveSubmitMode, extractActions, extractApis, extractDataSchema, extractFunctions, extractPayments, extractSchedules, extractTriggers, joinHeaderLabel, labelFor, payLabel, proofDataClaim, rowCallLabel, } from "../data/schema.js";
import { dataConfigFromAst, dataConfigScript } from "../data/runtime.js";
import { HONEYPOT_FIELD, formConfig, proofFormsClaim } from "../forms.js";
import { analyticsId, analyticsScript, businessJsonLd, canonicalTags, proofIntegrationsClaim } from "../integrations.js";
import { autoWidgetId, clickActionAttr, countdownFallbackDate, fieldSlug, interactionInventory, parseClickAction, parseCountdownTarget, parseShowIf, proofInteractionsClaim, } from "../interactions/model.js";
import { fontFaceCss, fontPreloads, googleFontsUrl, } from "../assets/fonts.js";
import { manifestBytesFor, srcsetFor, } from "../assets/manifest.js";
import { sizesAttr } from "../assets/plan.js";
import { generatedClasses, styleDecls } from "./css.js";
import { BADGE_URL, assembleWithProof, byteLen, contrastPairsHtml, extractResourceUrls, extractTokens, pageBadge, pageBudgetBytes, proofCommentTag, proofMetaTag, } from "../proof.js";
export const pluginHelpers = { escapeHtml, escapeAttr, getProp };
/** Resolve a plugin command by its full or bare name. */
export function pluginCommand(registry, node) {
    if (!registry)
        return undefined;
    return registry.get(node.name) ?? registry.get(node.name.replace(/^plugin:/i, ""));
}
/** Escape text-node content: & < > */
export function escapeHtml(text) {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}
/** Escape a double-quoted attribute value: escapeHtml plus " and '. */
export function escapeAttr(text) {
    return escapeHtml(text)
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
/** Case-insensitive property lookup returning a string value. */
function propString(props, name) {
    const prop = props.find((p) => p.name.toUpperCase() === name);
    if (!prop)
        return undefined;
    return typeof prop.value === "string" ? prop.value : undefined;
}
function propTruthy(props, name) {
    const prop = props.find((p) => p.name.toUpperCase() === name);
    if (!prop)
        return false;
    if (prop.value === true)
        return true;
    return typeof prop.value === "string" && prop.value.trim().toUpperCase() === "TRUE";
}
/**
 * Block URL schemes that execute script. Everything else (http,
 * https, mailto, tel, fragments, relative paths, data:image) passes
 * through and is attribute-escaped at emission.
 */
function safeUrl(url) {
    const trimmed = url.trim();
    if (/^(javascript|vbscript)\s*:/i.test(trimmed))
        return "#";
    if (/^data\s*:\s*text\/html/i.test(trimmed))
        return "#";
    return trimmed;
}
const LANGUAGES = {
    english: "en",
    urdu: "ur",
    arabic: "ar",
    german: "de",
    spanish: "es",
    french: "fr",
};
function langCode(language) {
    if (!language)
        return "en";
    const value = language.trim().toLowerCase();
    const mapped = LANGUAGES[value];
    if (mapped)
        return mapped;
    if (/^[a-z]{2}$/.test(value))
        return value;
    return "en";
}
const LEAF_TAGS = {
    H1: "h1",
    H2: "h2",
    H3: "h3",
    P: "p",
    TEXT: "span",
    ITEM: "li",
    CODE: "pre",
    CELL: "span",
};
const CONTAINER_TAGS = {
    HEADER: "header",
    NAV: "nav",
    MAIN: "main",
    SECTION: "section",
    FOOTER: "footer",
    DIV: "div",
    LIST: "ul",
    TABLE: "table",
    SIDEBAR: "aside",
    ROW: "tr",
    COLUMNS: "div",
    CAROUSEL: "div",
    CALLBAR: "nav",
};
/** Kelik STYLE property -> CSS property for instance styles (spec 3.0). */
const INSTANCE_CSS = {
    BACKGROUND: "background",
    COLOR: "color",
    FONT: "font-family",
    SIZE: "font-size",
    RADIUS: "border-radius",
    PADDING: "padding",
    MARGIN: "margin",
    MARGINTOP: "margin-top",
    MARGINBOTTOM: "margin-bottom",
    WIDTH: "width",
    HEIGHT: "height",
    ALIGN: "text-align",
    WEIGHT: "font-weight",
    BORDER: "border",
    DISPLAY: "display",
    GAP: "gap",
    LINEHEIGHT: "line-height",
    LETTERSPACING: "letter-spacing",
    TRANSFORM: "text-transform",
};
const SHADOW_CSS = {
    card: "0 12px 34px rgba(0,0,0,0.35)",
    soft: "0 6px 18px rgba(0,0,0,0.18)",
};
function isSafeCssValue(value) {
    if (/[{};<>\n\r]/.test(value))
        return false;
    const lower = value.toLowerCase();
    return !lower.includes("url(") && !lower.includes("expression(");
}
/**
 * Inline style for an element's instance props (spec 3.4 full
 * coverage, shared mapping with css.ts). Structural props
 * (RATIOS/VALIGN/JUSTIFY/WRAP/ANCHOR) become layout declarations;
 * breakpoint overrides ride generated classes (see css.ts).
 */
function instanceDecls(props, tag) {
    const decls = styleDecls(props, { selector: tag }).map(([p, v]) => `${p}:${v}`);
    const get = (name) => propString(props, name);
    // A negative top margin is a deliberate overlap (e.g. a card pulled
    // over a photo). Position the element so its background paints above
    // the overlapped content instead of behind it.
    const mt = get("MARGINTOP");
    if (mt && mt.trim().startsWith("-"))
        decls.push("position:relative");
    if (tag === "COLUMNS") {
        const va = (get("VALIGN") ?? "").trim().toLowerCase();
        if (va === "center")
            decls.push("align-items:center");
        else if (va === "bottom")
            decls.push("align-items:end");
        else if (va === "top")
            decls.push("align-items:start");
        if ((get("JUSTIFY") ?? "").trim().toLowerCase() === "space-between") {
            decls.push("justify-content:space-between");
        }
    }
    else {
        const va = (get("VALIGN") ?? "").trim().toLowerCase();
        if (va === "center")
            decls.push("align-self:center");
        else if (va === "bottom")
            decls.push("align-self:end");
        else if (va === "top")
            decls.push("align-self:start");
    }
    if ((get("WRAP") ?? "").trim().toLowerCase() === "true") {
        decls.push("display:flex", "flex-wrap:wrap");
    }
    const anchor = (get("ANCHOR") ?? "").trim().toLowerCase();
    if (anchor === "bottom" || anchor === "top") {
        const off = get("ANCHOROFFSET");
        const inset = get("INSET");
        const offV = off && isSafeCssValue(off) ? off.trim() : "16px";
        const insetV = inset && isSafeCssValue(inset) ? inset.trim() : "16px";
        decls.push("position:absolute", `${anchor}:${offV}`, `left:${insetV}`, `right:${insetV}`);
    }
    // Centred fixed/fit-width boxes centre via auto margins (canvas
    // alignX); text-align alone would not move the box.
    const width = (get("WIDTH") ?? "").trim().toLowerCase();
    const align = (get("ALIGN") ?? "").trim().toLowerCase();
    if (align === "center" && (width === "fit" || /^[0-9.]+px$/.test(width))) {
        decls.push("margin-left:auto", "margin-right:auto");
    }
    if (align === "right" && (width === "fit" || /^[0-9.]+px$/.test(width))) {
        decls.push("margin-left:auto");
    }
    const icg = get("ICONGAP");
    if (icg && isSafeCssValue(icg))
        decls.push(`gap:${icg.trim()}`);
    return decls;
}
function instanceStyle(props, tag) {
    const decls = instanceDecls(props, tag);
    return decls.length > 0 ? ` style="${escapeAttr(decls.join(";"))}"` : "";
}
/** User CLASS names (validated) for an element's props. */
function userClassNames(props) {
    return (propString(props, "CLASS") ?? "")
        .split(/\s+/)
        .filter((name) => /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name));
}
/** class attribute: structural classes + user classes + generated class. */
function classAttr(node, props, ctx, structural = []) {
    const names = [...structural, ...userClassNames(props)];
    const gc = ctx.genClasses?.get(node);
    if (gc)
        names.push(gc.name);
    const unique = [...new Set(names)];
    return unique.length > 0 ? ` class="${escapeAttr(unique.join(" "))}"` : "";
}
/** OVERLAY preset/colour -> CSS colour (spec 3.0). */
function overlayCss(value) {
    if (!value)
        return undefined;
    const v = value.trim().toLowerCase();
    if (v === "dark")
        return "rgba(0,0,0,0.45)";
    if (v === "light")
        return "rgba(255,255,255,0.55)";
    return isSafeCssValue(value.trim()) ? value.trim() : undefined;
}
const INPUT_TYPES = {
    TEXT: "text",
    EMAIL: "email",
    PASSWORD: "password",
    NUMBER: "number",
    TEL: "tel",
    DATE: "date",
    URL: "url",
    SEARCH: "search",
};
/**
 * Interaction attributes for an element (spec 3.6): id, initial
 * hidden state, scroll reveal, conditional visibility and ARIA
 * label — all derived from the element's props and the page
 * inventory (the same source semantic validation uses).
 */
function ixAttrs(props, ctx, includeShowIf = true) {
    let out = "";
    const id = propString(props, "ID");
    if (id) {
        out += ` id="${escapeAttr(id)}"`;
        if (ctx.ix.initiallyHidden.has(id))
            out += " hidden";
    }
    const reveal = propString(props, "REVEAL");
    if (reveal)
        out += ` data-reveal="${escapeAttr(reveal.trim().toLowerCase())}"`;
    const showif = includeShowIf ? propString(props, "SHOWIF") : undefined;
    if (showif) {
        const cond = parseShowIf(showif);
        if (cond) {
            const json = JSON.stringify({
                field: fieldSlug(cond.field),
                op: cond.op,
                value: cond.value,
            });
            out += ` data-showif="${escapeAttr(json)}"`;
        }
    }
    const aria = propString(props, "ARIA");
    if (aria)
        out += ` aria-label="${escapeAttr(aria)}"`;
    return out;
}
/** Font definitions declared on the page (spec 3.6), in source order. */
export function fontDefsFromAst(ast) {
    return (ast.page?.fonts ?? []).map((font) => {
        const str = (name) => {
            const prop = getProp(font.props, name);
            return prop && typeof prop.value === "string" ? prop.value : undefined;
        };
        return {
            family: font.family,
            source: str("SOURCE") ?? "",
            weight: str("WEIGHT"),
            style: str("STYLE"),
            display: str("DISPLAY"),
        };
    });
}
function ruleProp(ctx, tag, name) {
    return propString(ctx.rules.get(tag) ?? [], name);
}
/** Effective background-image props for a container (instance wins over rule). */
function bgImageProps(ctx, tag, props) {
    const src = propString(props, "BACKGROUNDIMAGE") ?? ruleProp(ctx, tag, "BACKGROUNDIMAGE");
    if (!src)
        return null;
    return {
        src: safeUrl(src),
        overlay: overlayCss(propString(props, "OVERLAY") ?? ruleProp(ctx, tag, "OVERLAY")),
        alt: propString(props, "BGALT") ?? ruleProp(ctx, tag, "BGALT") ?? "",
    };
}
function slugify(name) {
    const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return slug || "field";
}
function uniqueId(ctx, base) {
    let id = base;
    let n = 2;
    while (ctx.usedIds.has(id)) {
        id = `${base}-${n}`;
        n += 1;
    }
    ctx.usedIds.add(id);
    return id;
}
/** Responsive-variant attrs for an <img> (spec 3.6); "" when no manifest entry. */
function srcsetAttrs(ctx, src, dims = true) {
    const entry = ctx.assets?.assets[src];
    if (!entry || entry.variants.length === 0)
        return "";
    ctx.srcsetCount = (ctx.srcsetCount ?? 0) + 1;
    let out = ` srcset="${escapeAttr(srcsetFor(entry))}" sizes="${escapeAttr(sizesAttr())}"`;
    if (dims)
        out += ` width="${entry.width}" height="${entry.height}"`;
    return out;
}
function dimension(value) {
    if (value === undefined)
        return undefined;
    const cleaned = value.trim().replace(/px$/i, "");
    return cleaned === "" ? undefined : cleaned;
}
function renderPropBlock(node, inForm, ctx) {
    const props = node.props;
    switch (node.kind) {
        case "Image": {
            const src = safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "");
            const alt = propString(props, "ALT") ?? "";
            const heightRaw = propString(props, "HEIGHT");
            // Cover-height images are hero/card lead images: load eagerly so
            // they paint with the page instead of waiting on lazy heuristics.
            // Spec 3.6: the first image on the page also loads eagerly;
            // the rest lazy-load below the fold.
            ctx.imgCount = (ctx.imgCount ?? 0) + 1;
            const eager = ctx.imgCount === 1 ||
                (heightRaw !== undefined && heightRaw.trim().toLowerCase() !== "auto");
            let html = `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="${eager ? "eager" : "lazy"}" decoding="${eager ? "sync" : "async"}"`;
            // Spec 3.6 asset pipeline: responsive variants + intrinsic
            // size from the manifest (width/height prevent layout shift).
            const entry = ctx.assets?.assets[src];
            if (entry && entry.variants.length > 0) {
                ctx.srcsetCount = (ctx.srcsetCount ?? 0) + 1;
                html += ` srcset="${escapeAttr(srcsetFor(entry))}" sizes="${escapeAttr(sizesAttr())}"`;
                if (!propString(props, "WIDTH"))
                    html += ` width="${entry.width}"`;
                if (!heightRaw)
                    html += ` height="${entry.height}"`;
            }
            const width = dimension(propString(props, "WIDTH"));
            if (width)
                html += ` width="${escapeAttr(width)}"`;
            const height = dimension(heightRaw);
            if (height)
                html += ` height="${escapeAttr(height)}"`;
            // Spec 3.4: instance decls (ASPECT/BORDER/SHADOW/POSITION %)
            // plus the legacy cover-height behaviour (HEIGHT not "auto"
            // cover-crops; display:block keeps painting order for
            // negative-margin overlays).
            const decls = instanceDecls(props, "IMAGE");
            if (heightRaw && heightRaw.trim().toLowerCase() !== "auto" && !decls.some((d) => d.startsWith("aspect-ratio:"))) {
                if (!decls.some((d) => d.startsWith("object-fit:")))
                    decls.push("object-fit:cover");
                decls.push("display:block");
                const pos = (propString(props, "POSITION") ?? "center").trim().toLowerCase();
                if (!decls.some((d) => d.startsWith("object-position:"))) {
                    decls.push(`object-position:${pos === "top" ? "50% 0%" : pos === "bottom" ? "50% 100%" : "50% 50%"}`);
                }
                if (!decls.some((d) => d.startsWith("width:")))
                    decls.push(width ? `width:${width}px` : "width:100%");
            }
            if (decls.length > 0)
                html += ` style="${escapeAttr(decls.join(";"))}"`;
            return html + classAttr(node, props, ctx) + ixAttrs(props, ctx) + ">";
        }
        case "Slide": {
            // A SLIDE outside CAROUSEL (KL3025) falls back to image + caption.
            const src = safeUrl(propString(props, "SOURCE") ?? "");
            const alt = propString(props, "ALT") ?? "";
            const caption = propString(props, "CAPTION") ?? "";
            const di = caption.indexOf(" — ");
            const figcaption = caption
                ? di >= 0
                    ? `<figcaption><strong>${escapeHtml(caption.slice(0, di))}</strong>${escapeHtml(caption.slice(di))}</figcaption>`
                    : `<figcaption>${escapeHtml(caption)}</figcaption>`
                : "";
            return `<figure><img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="lazy" decoding="async"${srcsetAttrs(ctx, src)}>${figcaption}</figure>`;
        }
        case "Link": {
            const url = safeUrl(propString(props, "URL") ?? "#");
            const text = propString(props, "TEXT") ?? node.text ?? propString(props, "URL") ?? "Link";
            const disabled = (propString(props, "DISABLED") ?? "").trim().toLowerCase() === "true";
            const href = disabled ? "" : ` href="${escapeAttr(url)}"`;
            const ariaDis = disabled ? ` aria-disabled="true"` : "";
            // Pill CTA link (spec 3.0): BACKGROUND on the element or via
            // a user class (spec 3.4 btn classes) makes it a pill.
            const bg = propString(props, "BACKGROUND");
            const classBg = userClassNames(props).some((name) => ctx.classBgs?.has(name));
            if ((bg && isSafeCssValue(bg)) || classBg) {
                const decls = instanceDecls(props, "LINK");
                if (!decls.some((d) => d.startsWith("color:")) && !classBg)
                    decls.push("color:#ffffff");
                if (disabled)
                    decls.push("opacity:.5");
                const active = propTruthy(props, "ACTIVE") ? ` aria-current="page"` : "";
                const icon = propString(props, "ICON");
                const iconSize = propString(props, "ICONSIZE");
                const iconHtml = icon && isSafeCssValue(icon)
                    ? `<img class="k-ic" src="${escapeAttr(safeUrl(icon.trim()))}" alt="" aria-hidden="true"${iconSize && isSafeCssValue(iconSize) ? ` style="width:${escapeAttr(iconSize.trim())};height:${escapeAttr(iconSize.trim())}"` : ""}>`
                    : "";
                const style = decls.length > 0 ? ` style="${escapeAttr(decls.join(";"))}"` : "";
                return `<a${href}${classAttr(node, props, ctx, ["pill"])}${active}${ariaDis}${style}${ixAttrs(props, ctx)}>${iconHtml}${escapeHtml(text)}</a>`;
            }
            const active = propTruthy(props, "ACTIVE") ? ` aria-current="page"` : "";
            const structural = propTruthy(props, "ACTIVE") ? ["k-link", "active"] : ["k-link"];
            const decls = instanceDecls(props, "LINK");
            if (disabled)
                decls.push("opacity:.5");
            const style = decls.length > 0 ? ` style="${escapeAttr(decls.join(";"))}"` : "";
            return `<a${href}${classAttr(node, props, ctx, structural)}${active}${ariaDis}${style}${ixAttrs(props, ctx)}>${escapeHtml(text)}</a>`;
        }
        case "Button": {
            const action = (propString(props, "ACTION") ?? "").trim().toUpperCase();
            const type = inForm && action === "SUBMIT_FORM" ? "submit" : "button";
            const actionAttr = action ? ` data-kelik-action="${escapeAttr(action)}"` : "";
            // Spec 3.6 safe interaction: ONCLICK compiles to a data
            // attribute the fixed runtime interprets, with the ARIA
            // wiring screen readers need (expanded state, controls,
            // dialog popup).
            let onclickAttr = "";
            const onclickRaw = propString(props, "ONCLICK");
            if (onclickRaw !== undefined) {
                const parsed = parseClickAction(onclickRaw);
                if (parsed) {
                    onclickAttr = ` data-kelik-onclick="${escapeAttr(clickActionAttr(parsed))}"`;
                    if (parsed.verb === "TOGGLE" || parsed.verb === "SHOW" || parsed.verb === "HIDE") {
                        const expanded = ctx.ix.initiallyHidden.has(parsed.arg) ? "false" : "true";
                        onclickAttr += ` aria-expanded="${expanded}" aria-controls="${escapeAttr(parsed.arg)}"`;
                    }
                    else if (parsed.verb === "OPEN") {
                        onclickAttr += ` aria-haspopup="dialog" aria-controls="${escapeAttr(parsed.arg)}"`;
                    }
                }
            }
            const variant = (propString(props, "VARIANT") ?? "").trim().toLowerCase();
            const variantNames = variant === "dark" || variant === "outline" || variant === "pill" ? [variant] : [];
            const decls = instanceDecls(props, "BUTTON");
            const bg = propString(props, "BACKGROUND");
            const color = propString(props, "COLOR");
            if (variant === "outline") {
                if (bg && isSafeCssValue(bg))
                    decls.push(`border-color:${bg.trim()}`, `color:${bg.trim()}`);
                if (color && isSafeCssValue(color))
                    decls.push(`color:${color.trim()}`);
            }
            const style = decls.length > 0 ? ` style="${escapeAttr(decls.join(";"))}"` : "";
            const text = propString(props, "TEXT") ?? node.text ?? "Button";
            const icon = propString(props, "ICON");
            const iconSize = propString(props, "ICONSIZE");
            const iconHtml = icon && isSafeCssValue(icon)
                ? `<img class="k-ic" src="${escapeAttr(safeUrl(icon.trim()))}" alt="" aria-hidden="true"${iconSize && isSafeCssValue(iconSize) ? ` style="width:${escapeAttr(iconSize.trim())};height:${escapeAttr(iconSize.trim())}"` : ""}>`
                : "";
            const disabled = (propString(props, "DISABLED") ?? "").trim().toLowerCase() === "true";
            return `<button type="${type}"${classAttr(node, props, ctx, variantNames)}${actionAttr}${onclickAttr}${style}${disabled ? " disabled" : ""}${ixAttrs(props, ctx)}>${iconHtml}${escapeHtml(text)}</button>`;
        }
        case "Input": {
            const name = propString(props, "NAME") ?? "field";
            const id = uniqueId(ctx, `f-${slugify(name)}`);
            const typeRaw = (propString(props, "TYPE") ?? "TEXT").trim().toUpperCase();
            const placeholder = propString(props, "PLACEHOLDER");
            const disabled = (propString(props, "DISABLED") ?? "").trim().toLowerCase() === "true";
            const labelSize = propString(props, "LABELSIZE");
            const labelStyle = labelSize && isSafeCssValue(labelSize)
                ? ` style="font-size:${escapeAttr(labelSize.trim())};font-weight:800"`
                : "";
            const controlDecls = instanceDecls(props, "INPUT").filter((d) => !d.startsWith("font-size:") || propString(props, "SIZE") !== undefined);
            const controlStyle = controlDecls.length > 0 ? ` style="${escapeAttr(controlDecls.join(";"))}"` : "";
            const controlClass = classAttr(node, props, ctx);
            let html = `<label for="${escapeAttr(id)}"${labelStyle}>${escapeHtml(name)}</label>`;
            if (typeRaw === "SELECT") {
                const opts = (propString(props, "OPTIONS") ?? "")
                    .split("|")
                    .map((o) => o.trim())
                    .filter(Boolean);
                html += `<select id="${escapeAttr(id)}" name="${escapeAttr(name)}" data-kelik-field="${escapeAttr(fieldSlug(name))}"${controlClass}${controlStyle}`;
                if (propTruthy(props, "REQUIRED"))
                    html += " required";
                if (disabled)
                    html += " disabled";
                html += ixAttrs(props, ctx, false) + ">";
                if (placeholder)
                    html += `<option value="">${escapeHtml(placeholder)}</option>`;
                for (const opt of opts)
                    html += `<option>${escapeHtml(opt)}</option>`;
                html += "</select>";
            }
            else if (typeRaw === "TEXTAREA") {
                html += `<textarea id="${escapeAttr(id)}" name="${escapeAttr(name)}" data-kelik-field="${escapeAttr(fieldSlug(name))}"${controlClass}${controlStyle}`;
                if (placeholder)
                    html += ` placeholder="${escapeAttr(placeholder)}"`;
                if (propTruthy(props, "REQUIRED"))
                    html += " required";
                if (disabled)
                    html += " disabled";
                html += ixAttrs(props, ctx, false) + "></textarea>";
            }
            else {
                const type = INPUT_TYPES[typeRaw] ?? "text";
                html += `<input id="${escapeAttr(id)}" type="${type}" name="${escapeAttr(name)}" data-kelik-field="${escapeAttr(fieldSlug(name))}"${controlClass}${controlStyle}`;
                if (placeholder)
                    html += ` placeholder="${escapeAttr(placeholder)}"`;
                if (propTruthy(props, "REQUIRED"))
                    html += " required";
                if (disabled)
                    html += " disabled";
                html += ixAttrs(props, ctx, false) + ">";
            }
            // Spec 3.4: two-column forms wrap label+control in a field
            // cell (FULL spans both columns), matching the canvas grid.
            if (ctx.formCols === 2) {
                const full = (propString(props, "FULL") ?? "").trim().toLowerCase() === "true";
                html = `<div class="k-field${full ? " k-full" : ""}">${html}</div>`;
            }
            // Spec 3.6: SHOWIF wraps the field so label and control
            // show/hide together; the runtime disables hidden fields.
            const showif = propString(props, "SHOWIF");
            if (showif) {
                const cond = parseShowIf(showif);
                if (cond) {
                    const json = JSON.stringify({
                        field: fieldSlug(cond.field),
                        op: cond.op,
                        value: cond.value,
                    });
                    const initiallyHidden = cond.op === "NOTEMPTY" || cond.op === "EQUALS" ? " hidden" : "";
                    return `<div data-showif="${escapeAttr(json)}"${initiallyHidden}>${html}</div>`;
                }
            }
            return html;
        }
        case "Video": {
            const src = safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "");
            return `<video controls src="${escapeAttr(src)}"${ixAttrs(props, ctx)}></video>`;
        }
    }
}
/**
 * Render page-flow children (BODY children, or MAIN children — MAIN
 * is transparent, spec 3.0): HEADER/SECTION/FOOTER/MAIN render as
 * full-width elements carrying their own inner `.wrap`; runs of
 * other nodes are grouped into a `.wrap` column div.
 */
/**
 * Kelik Data panel (spec 3.3): the static skeleton the runtime
 * mounts into. The visible text is exactly dataViewLabels() —
 * heading, note, field labels, then the submit button (form) or the
 * loading line (table) — so the AST/mirror token streams agree and
 * dynamic records are never claimed as static content.
 */
function renderDataView(node, ctx) {
    const table = ctx.data.get(node.table);
    const title = dataViewTitle(node);
    const labels = dataViewLabels(node, table);
    const note = labels[1];
    const backendAttr = table?.backend === "supabase"
        ? ` data-kelik-backend="supabase"`
        : table?.backend === "mysql" || table?.backend === "postgres"
            ? ` data-kelik-backend="sql"`
            : "";
    if (node.kind === "DataStats") {
        const truthy = (name) => {
            const p = node.props.find((prop) => prop.name === name);
            return p !== undefined && (p.value === true || (typeof p.value === "string" && p.value.trim().toUpperCase() === "TRUE"));
        };
        const sumProp = node.props.find((p) => p.name === "SUM");
        const sumFields = sumProp && typeof sumProp.value === "string"
            ? sumProp.value.split(",").map((s) => s.trim()).filter((s) => s !== "")
            : [];
        const keys = [
            ...(truthy("COUNT") ? ["count"] : []),
            ...sumFields.map((f) => `sum:${f}`),
            ...(truthy("RECENT") ? ["recent"] : []),
        ];
        const statLabels = labels.slice(2, -1);
        const cards = keys
            .map((key, i) => `<div class="kd-stat"><span class="kd-stat-label">${escapeHtml(statLabels[i] ?? key)}</span><strong class="kd-stat-value" data-kelik-stat-value="${escapeAttr(key)}"></strong></div>`)
            .join("");
        const attrs = backendAttr +
            (sumFields.length > 0 ? ` data-kelik-sum="${escapeAttr(sumFields.join(","))}"` : "") +
            (truthy("COUNT") ? ` data-kelik-count="true"` : "") +
            (truthy("RECENT") ? ` data-kelik-recent="true"` : "");
        return (`<section class="kelik-data" data-kelik-table="${escapeAttr(node.table)}" data-kelik-view="stats"${attrs}>` +
            `<h2>${escapeHtml(title)}</h2>` +
            `<p class="kd-note">${escapeHtml(note)}</p>` +
            `<div class="kd-stats">${cards}</div>` +
            `<p class="kd-status" role="status">${escapeHtml(DATA_STRINGS.loadingStats)}</p>` +
            `</section>`);
    }
    if (node.kind === "DataTable") {
        const editable = dataViewEditable(node) ? "true" : "false";
        const liveProp = node.props.find((p) => p.name === "LIVE");
        const live = liveProp !== undefined &&
            (liveProp.value === true ||
                (typeof liveProp.value === "string" && liveProp.value.trim().toUpperCase() === "TRUE"));
        const rowcall = node.props.find((p) => p.name === "ROWCALL");
        const filter = node.props.find((p) => p.name === "FILTER");
        // Spec 3.8 view query: JOIN / PAGE / SEARCH / SORT compile to
        // data attributes the runtimes turn into server queries.
        const join = node.props.find((p) => p.name === "JOIN");
        const pageProp = node.props.find((p) => p.name === "PAGE");
        const searchProp = node.props.find((p) => p.name === "SEARCH");
        const sortProp = node.props.find((p) => p.name === "SORT");
        const joinPairs = join && typeof join.value === "string"
            ? join.value.split(",").map((s) => s.trim()).filter((s) => s !== "")
            : [];
        const extraAttrs = backendAttr +
            (live ? ` data-kelik-live="true"` : "") +
            (rowcall && typeof rowcall.value === "string"
                ? ` data-kelik-rowcall="${escapeAttr(rowcall.value)}" data-kelik-rowcall-label="${escapeAttr(rowCallLabel(node))}"`
                : "") +
            (filter && typeof filter.value === "string"
                ? ` data-kelik-filter="${escapeAttr(filter.value)}"`
                : "") +
            (joinPairs.length > 0 ? ` data-kelik-join="${escapeAttr(joinPairs.join(","))}"` : "") +
            (pageProp && typeof pageProp.value === "string" && pageProp.value.trim() !== ""
                ? ` data-kelik-page="${escapeAttr(pageProp.value.trim())}"`
                : "") +
            (searchProp && typeof searchProp.value === "string" && searchProp.value.trim() !== ""
                ? ` data-kelik-search="${escapeAttr(searchProp.value)}"`
                : "") +
            (sortProp && typeof sortProp.value === "string" && sortProp.value.trim() !== ""
                ? ` data-kelik-sort="${escapeAttr(sortProp.value)}"`
                : "");
        const head = (table?.fields ?? [])
            .map((f) => `<th>${escapeHtml(labelFor(f.name))}</th>`)
            .join("") +
            joinPairs.map((pair) => `<th>${escapeHtml(joinHeaderLabel(pair))}</th>`).join("");
        return (`<section class="kelik-data" data-kelik-table="${escapeAttr(node.table)}" data-kelik-view="table" data-kelik-editable="${editable}"${extraAttrs}>` +
            `<h2>${escapeHtml(title)}</h2>` +
            `<p class="kd-note">${escapeHtml(note)}</p>` +
            `<div class="kd-mount"><table class="kd-table"><thead><tr>${head}</tr></thead><tbody></tbody></table></div>` +
            `<p class="kd-status" role="status">${escapeHtml(DATA_STRINGS.loading)}</p>` +
            `</section>`);
    }
    const submit = effectiveSubmitMode(node, table);
    const fields = (table?.fields ?? [])
        .filter((f) => !f.owner)
        .map((f) => {
        const id = uniqueId(ctx, `kd-${slugify(node.table)}-${slugify(f.name)}`);
        const required = f.required ? " required" : "";
        const label = `<label for="${escapeAttr(id)}">${escapeHtml(labelFor(f.name))}</label>`;
        if (f.relation !== undefined) {
            // Relation picker: options load from the related table at runtime.
            return `<div class="kd-field">${label}<select id="${escapeAttr(id)}" name="${escapeAttr(f.name)}" data-field="${escapeAttr(f.name)}" data-kelik-relation="${escapeAttr(f.relation)}"${required}><option value="">${escapeHtml(DATA_STRINGS.choose)}</option></select></div>`;
        }
        if (f.type === "CHOICE" && f.choices && f.choices.length > 0) {
            const options = f.choices
                .map((c) => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`)
                .join("");
            return `<div class="kd-field">${label}<select id="${escapeAttr(id)}" name="${escapeAttr(f.name)}" data-field="${escapeAttr(f.name)}"${required}>${options}</select></div>`;
        }
        if (f.type === "BOOL") {
            return `<div class="kd-field">${label}<input id="${escapeAttr(id)}" name="${escapeAttr(f.name)}" data-field="${escapeAttr(f.name)}" type="checkbox"></div>`;
        }
        const type = f.type === "EMAIL"
            ? "email"
            : f.type === "TEL"
                ? "tel"
                : f.type === "NUMBER" || f.type === "MONEY"
                    ? "number"
                    : f.type === "DATE"
                        ? "date"
                        : f.type === "PASSWORD"
                            ? "password"
                            : "text";
        const step = f.type === "MONEY" ? ` step="0.01"` : "";
        return (`<div class="kd-field">${label}` +
            `<input id="${escapeAttr(id)}" name="${escapeAttr(f.name)}" data-field="${escapeAttr(f.name)}" type="${type}"${step}${required}></div>`);
    })
        .join("");
    return (`<section class="kelik-data" data-kelik-table="${escapeAttr(node.table)}" data-kelik-view="form" data-kelik-submit="${submit}"${backendAttr}>` +
        `<h2>${escapeHtml(title)}</h2>` +
        `<p class="kd-note">${escapeHtml(note)}</p>` +
        `<form class="kd-form">${fields}<button type="submit" class="kd-btn kd-primary">${escapeHtml(dataFormButton(node))}</button></form>` +
        `<p class="kd-status" role="status"></p>` +
        `</section>`);
}
/** CALL (spec 3.7): a button invoking an ACTION RPC via the Supabase runtime. */
function renderCall(node, ctx) {
    void ctx;
    const params = node.props
        .map((p) => ` data-param-${escapeAttr(p.name.toLowerCase())}="${escapeAttr(String(p.value))}"`)
        .join("");
    return (`<p class="kelik-call"><button type="button" class="kd-btn kd-primary" data-kelik-call="${escapeAttr(node.action)}"${params}>${escapeHtml(callLabel(node))}</button>` +
        `<span class="kd-status" role="status"></span></p>`);
}
/**
 * PAYBUTTON (spec 3.7): a Stripe Payment Link anchor. The static
 * href is the PAYMENT default link (works without JS); the
 * Supabase runtime refines it per AMOUNT/ORDER when records load.
 */
function renderPayButton(node, ctx) {
    const linkProp = node.props.find((p) => p.name === "LINK");
    const amountProp = node.props.find((p) => p.name === "AMOUNT");
    const orderProp = node.props.find((p) => p.name === "ORDER");
    const payments = ctx.payments;
    const fallback = typeof linkProp?.value === "string" && linkProp.value !== ""
        ? linkProp.value
        : (payments[0]?.links.find((l) => l.amount === "")?.url ?? payments[0]?.links[0]?.url ?? "#");
    const attrs = (typeof linkProp?.value === "string" && linkProp.value !== ""
        ? ` data-kelik-pay-link="${escapeAttr(linkProp.value)}"`
        : "") +
        (typeof amountProp?.value === "string"
            ? ` data-kelik-pay-amount="${escapeAttr(amountProp.value)}"`
            : "") +
        (typeof orderProp?.value === "string"
            ? ` data-kelik-pay-order="${escapeAttr(orderProp.value)}"`
            : "");
    return (`<p class="kelik-pay"><a class="kd-btn kd-primary" data-kelik-pay href="${escapeAttr(fallback)}"${attrs}>${escapeHtml(payLabel(node))}</a>` +
        `<span class="kd-status" role="status" data-kelik-pay-status></span></p>`);
}
function renderFlow(children, inForm, ctx) {
    let out = "";
    let buffer = [];
    const flush = () => {
        if (buffer.length === 0)
            return;
        // Spec 3.6: without a MAIN landmark, the first content wrap
        // is the skip-to-content target.
        const skipId = !ctx.hasMain && !ctx.mainDone ? ` id="k-main" tabindex="-1"` : "";
        if (skipId)
            ctx.mainDone = true;
        out += `<div class="wrap"${skipId}>${buffer.map((c) => renderNode(c, inForm, ctx, false)).join("")}</div>`;
        buffer = [];
    };
    for (const child of children) {
        if (child.kind === "Container" &&
            (child.tag === "HEADER" || child.tag === "SECTION" || child.tag === "FOOTER" || child.tag === "MAIN")) {
            flush();
            out += renderNode(child, inForm, ctx, true);
        }
        else {
            buffer.push(child);
        }
    }
    flush();
    return out;
}
/**
 * Heading text with spec 3.1 ACCENT segments wrapped in coloured
 * spans. Segments are matched sequentially (semantic analysis
 * guarantees they occur in order); the concatenated text is
 * identical to the plain heading, so proof tokens are unchanged.
 */
function accentHtml(node) {
    if (!node.accents || node.accents.length === 0)
        return escapeHtml(node.text).replace(/\n/g, "<br>");
    let out = "";
    let cursor = 0;
    for (const accent of node.accents) {
        const at = node.text.indexOf(accent.text, cursor);
        if (at < 0)
            continue;
        out += escapeHtml(node.text.slice(cursor, at));
        const color = accent.color.trim();
        const safe = /^#[0-9a-fA-F]{3,8}$/.test(color) || /^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(color) || /^[a-zA-Z]+$/.test(color);
        // Spec 3.9: gradient ACCENT -> gradient text via background-clip.
        const gradient = /^linear-gradient\(/i.test(color) && /^[0-9a-zA-Z#.,%\s()/-]+$/.test(color) ? color : null;
        const weight = accent.weight && /^(bold|normal|[0-9]{3})$/.test(accent.weight.trim())
            ? `font-weight:${accent.weight.trim()}`
            : "font-weight:inherit";
        const inner = gradient
            ? `<span style="background:${escapeAttr(gradient)};-webkit-background-clip:text;background-clip:text;color:transparent;font-size:inherit;${weight};line-height:inherit">${escapeHtml(accent.text)}</span>`
            : safe
                ? `<span style="color:${escapeAttr(color)};font-size:inherit;${weight};line-height:inherit">${escapeHtml(accent.text)}</span>`
                : escapeHtml(accent.text);
        out += accent.link ? `<a href="${escapeAttr(safeUrl(accent.link))}">${inner}</a>` : inner;
        cursor = at + accent.text.length;
    }
    out += escapeHtml(node.text.slice(cursor));
    return out.replace(/\n/g, "<br>");
}
const BURGER_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
/**
 * Header children with the spec 3.1 mobile menu: when the header
 * holds a NAV, a checkbox + hamburger label precede it. Desktop
 * CSS always shows the nav; mobile CSS hides it until the box is
 * checked. The pill CTA stays in the header row beside the button.
 */
function renderHeaderChildren(node, inForm, ctx) {
    const hasNav = node.children.some((c) => c.kind === "Container" && c.tag === "NAV");
    if (!hasNav)
        return node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
    ctx.toggle = (ctx.toggle ?? 0) + 1;
    const id = `k-mnav-${ctx.toggle}`;
    return node.children
        .map((c) => {
        if (c.kind === "Container" && c.tag === "NAV") {
            const navStyle = instanceStyle(c.props ?? [], c.tag);
            const navAria = propString(c.props ?? [], "ARIA");
            const links = c.children.map((x) => renderNode(x, inForm, ctx, false)).join("");
            return `<input type="checkbox" id="${id}" class="k-tgl"><label for="${id}" class="k-mnav-b" aria-label="Menu">${BURGER_SVG}</label><nav class="k-mnav"${navAria ? ` aria-label="${escapeAttr(navAria)}"` : ""}${navStyle}>${links}</nav>`;
        }
        return renderNode(c, inForm, ctx, false);
    })
        .join("");
}
const KELIK_KEYWORDS = new Set([
    "PAGE", "HEAD", "STYLE", "BODY", "SCRIPT", "H1", "H2", "H3", "P", "TEXT", "ITEM",
    "CODE", "CELL", "HEADER", "NAV", "MAIN", "SECTION", "FOOTER", "DIV", "LIST",
    "TABLE", "SIDEBAR", "ROW", "COLUMNS", "CAROUSEL", "CALLBAR", "IMAGE", "LINK",
    "BUTTON", "INPUT", "VIDEO", "FORM", "SLIDE", "END", "ACCENT", "TITLE",
    "HIGHLIGHT", "TRUE", "FALSE",
]);
/**
 * Deterministic Kelik syntax colouring (spec 3.1): comments,
 * strings, keywords and numbers wrapped in spans. Tokenisation
 * mirrors the canvas highlighter; all text is escaped first.
 */
function highlightKelik(text) {
    const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*")|\b([A-Z][A-Z0-9]*)\b|(\b[0-9]+(?:\.[0-9]+)?\b)/gm;
    let out = "";
    let last = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
        out += escapeHtml(text.slice(last, m.index));
        const cls = m[1] ? "tk-c" : m[2] ? "tk-s" : m[3] ? (KELIK_KEYWORDS.has(m[3]) ? "tk-k" : "") : "tk-n";
        out += cls ? `<span class="${cls}">${escapeHtml(m[0])}</span>` : escapeHtml(m[0]);
        last = m.index + m[0].length;
    }
    out += escapeHtml(text.slice(last));
    return out;
}
function renderNode(node, inForm, ctx, flow = false) {
    switch (node.kind) {
        case "Leaf": {
            if (node.tag === "CODE") {
                const body = node.highlight ? highlightKelik(node.text) : escapeHtml(node.text);
                if (node.codeTitle !== undefined) {
                    return `<div class="codewin"><div class="codebar"><span class="cdot" aria-hidden="true"></span><span class="cdot" aria-hidden="true"></span><span class="cdot" aria-hidden="true"></span><span class="codetitle">${escapeHtml(node.codeTitle)}</span></div><pre><code>${body}</code></pre></div>`;
                }
                return `<pre><code>${body}</code></pre>`;
            }
            const tag = LEAF_TAGS[node.tag];
            // Spec 3.7 heading style overrides: CLASS + SIZE/WEIGHT/…
            // render as class + inline style so an accessible heading
            // level can keep its visual size.
            const leafProps = node.props ?? [];
            const leafStyle = instanceStyle(leafProps, node.tag);
            const leafClass = classAttr(node, leafProps, ctx);
            return `<${tag}${leafClass}${leafStyle}>${accentHtml(node)}</${tag}>`;
        }
        case "Container": {
            const props = node.props ?? [];
            const style = instanceStyle(props, node.tag);
            const ix = ixAttrs(props, ctx);
            if (node.tag === "TABLE") {
                const rowNodes = node.children.filter((c) => c.kind === "Container" && c.tag === "ROW");
                if (rowNodes.length > 0) {
                    const rows = rowNodes
                        .map((row, ri) => {
                        const cellTag = ri === 0 ? "th" : "td";
                        const cells = row.kind === "Container"
                            ? row.children
                                .filter((c) => c.kind === "Leaf")
                                .map((c) => `<${cellTag}>${escapeHtml(c.kind === "Leaf" ? c.text : "")}</${cellTag}>`)
                                .join("")
                            : "";
                        return `<tr>${cells}</tr>`;
                    })
                        .join("");
                    return `<table${style}${ix}>${rows}</table>`;
                }
            }
            if (node.tag === "COLUMNS") {
                const n = Math.max(1, node.children.length);
                const gap = propString(props, "GAP") ?? ruleProp(ctx, "COLUMNS", "GAP") ?? "24px";
                // RATIOS ride the generated class (media queries must be
                // able to override the tracks); equal columns stay inline.
                const hasRatios = propString(props, "RATIOS") !== undefined;
                const gridStyle = hasRatios
                    ? `gap:${isSafeCssValue(gap) ? gap.trim() : "24px"}`
                    : `grid-template-columns:repeat(${n},1fr);gap:${isSafeCssValue(gap) ? gap.trim() : "24px"}`;
                const extra = style ? style.slice(8, -1) : "";
                const combined = ` style="${escapeAttr(extra ? `${gridStyle};${extra}` : gridStyle)}"`;
                const inner = node.children
                    .map((c) => c.kind === "Container" && (c.tag === "DIV" || c.tag === "SECTION")
                    ? renderNode(c, inForm, ctx, false)
                    : `<div>${renderNode(c, inForm, ctx, false)}</div>`)
                    .join("");
                // Spec 3.1 mobile columns: fixed-width children flow into
                // wrapped rows; four plain children form a 2x2 grid.
                const childStyled = (c) => c.kind === "Container" &&
                    (c.props ?? []).some((p) => ["BACKGROUND", "BORDER", "SHADOW", "BACKGROUNDIMAGE"].includes(p.name.toUpperCase()));
                const childFixed = (c) => c.kind === "Container" &&
                    (c.props ?? []).some((p) => p.name.toUpperCase() === "WIDTH" && typeof p.value === "string" && /px$/.test(p.value.trim()));
                const colsClass = node.children.length >= 2 && node.children.every(childFixed)
                    ? "cols cols-flow"
                    : node.children.length === 4 && !node.children.some(childStyled)
                        ? "cols cols-2m"
                        : "cols";
                return `<div${classAttr(node, props, ctx, colsClass.split(" "))}${combined}${ix}>${inner}</div>`;
            }
            if (node.tag === "CAROUSEL") {
                const slides = node.children.filter((c) => c.kind === "Slide");
                const heightRaw = propString(props, "HEIGHT") ?? ruleProp(ctx, "CAROUSEL", "HEIGHT") ?? "380px";
                const height = isSafeCssValue(heightRaw) ? heightRaw.trim() : "380px";
                const pvRaw = propString(props, "VISIBLE") ?? ruleProp(ctx, "CAROUSEL", "VISIBLE") ?? "1";
                const pv = Math.min(4, Math.max(1, parseInt(pvRaw, 10) || 1));
                const structured = slides.some((s) => propString(s.props, "NAME") !== undefined);
                const figures = slides
                    .map((slide, slideIndex) => {
                    const src = safeUrl(propString(slide.props, "SOURCE") ?? "");
                    const alt = propString(slide.props, "ALT") ?? "";
                    const caption = propString(slide.props, "CAPTION") ?? "";
                    const di = caption.indexOf(" — ");
                    let captionHtml = caption
                        ? di >= 0
                            ? `<figcaption><strong>${escapeHtml(caption.slice(0, di))}</strong>${escapeHtml(caption.slice(di))}</figcaption>`
                            : `<figcaption>${escapeHtml(caption)}</figcaption>`
                        : "";
                    if (structured) {
                        const nm = propString(slide.props, "NAME") ?? "";
                        const rs = propString(slide.props, "RESULT") ?? "";
                        const dt = propString(slide.props, "DATE") ?? "";
                        const tg = propString(slide.props, "TAG") ?? "";
                        captionHtml =
                            `<figcaption style="padding:16px 18px 18px">` +
                                (nm ? `<p class="car-name">${escapeHtml(nm)}</p>` : "") +
                                (rs ? `<p class="car-result">${escapeHtml(rs)}</p>` : "") +
                                (dt || tg
                                    ? `<p class="car-meta"><span>${escapeHtml(dt)}</span>${tg ? `<span class="car-tag">${escapeHtml(tg)}</span>` : ""}</p>`
                                    : "") +
                                `</figcaption>`;
                    }
                    const imgStyle = structured
                        ? ""
                        : ` style="height:${escapeAttr(height)};object-fit:cover;width:100%"`;
                    return `<figure><img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="${slideIndex < pv ? "eager" : "lazy"}" decoding="${slideIndex < pv ? "sync" : "async"}"${srcsetAttrs(ctx, src)}${imgStyle}>${captionHtml}</figure>`;
                })
                    .join("");
                const dots = slides
                    .map((_s, i) => `<button type="button" class="car-dot${i === 0 ? " active" : ""}" data-i="${i}" aria-label="Slide ${i + 1}"></button>`)
                    .join("");
                const extra = style ? style.slice(8, -1) : "";
                const combined = ` style="--pv:${pv}${extra ? `;${extra}` : ""}"`;
                return `<div${classAttr(node, props, ctx, ["car"])} data-car${combined}${ix}><div class="car-track">${figures}</div><div class="car-ctl"><button type="button" class="car-prev" aria-label="Previous slides"><span aria-hidden="true">‹</span></button><div class="car-dots">${dots}</div><button type="button" class="car-next" aria-label="Next slides"><span aria-hidden="true">›</span></button></div></div>`;
            }
            if (node.tag === "MAIN") {
                // Spec 3.6: MAIN is the skip-to-content target.
                const mainId = propString(props, "ID") ? "" : ` id="k-main" tabindex="-1"`;
                ctx.mainDone = true;
                return `<main${style}${ix}${mainId}>${renderFlow(node.children, inForm, ctx)}</main>`;
            }
            if (node.tag === "CALLBAR") {
                const inner = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
                return `<nav class="callbar" aria-label="Quick contact"${style}${ix}>${inner}</nav>`;
            }
            if (node.tag === "SIDEBAR") {
                ctx.toggle = (ctx.toggle ?? 0) + 1;
                const id = `k-sb-${ctx.toggle}`;
                const inner = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
                return `<aside${style}${ix}><input type="checkbox" id="${id}" class="k-tgl"><label for="${id}" class="k-sb-b" aria-label="Chapters"><span aria-hidden="true">Chapters ▾</span></label><div class="sb-links">${inner}</div></aside>`;
            }
            const tag = CONTAINER_TAGS[node.tag];
            const bg = bgImageProps(ctx, node.tag, props);
            const hasBg = bg !== null ||
                propString(props, "BACKGROUND") !== undefined ||
                ruleProp(ctx, node.tag, "BACKGROUND") !== undefined;
            const isBandTag = node.tag === "HEADER" || node.tag === "SECTION" || node.tag === "FOOTER";
            if (flow && isBandTag) {
                // Full-bleed band (spec 3.0): the element spans the
                // viewport; its content sits in the .wrap column.
                const structural = [hasBg ? "band" : "", bg ? "k-bgsec" : ""].filter(Boolean);
                const bgLayer = bg
                    ? `<img class="k-bg" src="${escapeAttr(bg.src)}" alt="${escapeAttr(bg.alt)}"${srcsetAttrs(ctx, bg.src)}>${bg.overlay ? `<span class="k-ov" style="background:${escapeAttr(bg.overlay)}"></span>` : ""}`
                    : "";
                const inner = renderHeaderChildren(node, inForm, ctx);
                return `<${tag}${classAttr(node, props, ctx, structural)}${style}${ix}>${bgLayer}<div class="wrap">${inner}</div></${tag}>`;
            }
            const inner = node.tag === "HEADER"
                ? renderHeaderChildren(node, inForm, ctx)
                : node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
            if (bg) {
                const bgLayer = `<img class="k-bg" src="${escapeAttr(bg.src)}" alt="${escapeAttr(bg.alt)}"${srcsetAttrs(ctx, bg.src)}>${bg.overlay ? `<span class="k-ov" style="background:${escapeAttr(bg.overlay)}"></span>` : ""}`;
                return `<${tag}${classAttr(node, props, ctx, ["k-bgsec"])}${style}${ix}>${bgLayer}<div style="position:relative">${inner}</div></${tag}>`;
            }
            // Anchored children (hero card) need a positioned parent.
            const hasAnchor = node.children.some((c) => "props" in c && propString(c.props ?? [], "ANCHOR") !== undefined);
            const finalStyle = hasAnchor
                ? style
                    ? ` style="${escapeAttr(`${style.slice(8, -1)};position:relative`)}"`
                    : ` style="position:relative"`
                : style;
            return `<${tag}${classAttr(node, props, ctx)}${finalStyle}${ix}>${inner}</${tag}>`;
        }
        case "Form": {
            const title = node.title ? `<h2>${escapeHtml(node.title)}</h2>` : "";
            const prevFormCols = ctx.formCols;
            ctx.formCols = (propString(node.props ?? [], "COLUMNS") ?? "").trim() === "2" ? 2 : 1;
            const inner = node.children.map((c) => renderNode(c, true, ctx, false)).join("");
            ctx.formCols = prevFormCols;
            ctx.formCount = (ctx.formCount ?? 0) + 1;
            const formId = ctx.formCount === 1 ? "contact" : `contact-${ctx.formCount}`;
            // Spec 3.5 delivery: real POST endpoint, honeypot, status
            // region. Native method/action keep no-JS submission working
            // (Web3Forms accepts form-encoded posts); the runtime
            // intercepts and POSTs JSON when JavaScript is available.
            const config = formConfig(node);
            const genName = ctx.genClasses?.get(node)?.name;
            let attrs = ` class="kelik-form${genName ? ` ${genName}` : ""}" id="${formId}" data-kelik-form`;
            if (config.endpoint) {
                attrs += ` method="post" action="${escapeAttr(config.endpoint)}" data-endpoint="${escapeAttr(config.endpoint)}"`;
            }
            attrs += ` data-configured="${config.configured ? "1" : "0"}"`;
            if (config.key)
                attrs += ` data-key="${escapeAttr(config.key)}"`;
            if (config.subject)
                attrs += ` data-subject="${escapeAttr(config.subject)}"`;
            attrs += ` data-success="${escapeAttr(config.success)}" data-error="${escapeAttr(config.error)}"`;
            const honeypot = `<input type="checkbox" name="${HONEYPOT_FIELD}" class="kelik-honey" tabindex="-1" autocomplete="off" aria-hidden="true" style="display:none">`;
            const hidden = config.web3forms && config.key
                ? `<input type="hidden" name="access_key" value="${escapeAttr(config.key)}">` +
                    (config.subject
                        ? `<input type="hidden" name="subject" value="${escapeAttr(config.subject)}">`
                        : "")
                : "";
            const status = `<p class="kelik-form-status" role="status" aria-live="polite"></p>`;
            return `<form${attrs}>${title}${inner}${honeypot}${hidden}${status}</form>`;
        }
        case "Plugin": {
            const command = pluginCommand(ctx.registry, node);
            // Unknown plugin command: render nothing (semantic analysis
            // reports KL3015 upstream, so codegen only sees this when
            // called directly without the semantic phase).
            if (!command)
                return "";
            const rendered = command.renderHtml(node, pluginHelpers);
            const children = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
            return rendered + children;
        }
        case "DataTable":
        case "DataForm":
        case "DataStats":
            return renderDataView(node, ctx);
        case "Call":
            return renderCall(node, ctx);
        case "PayButton":
            return renderPayButton(node, ctx);
        case "Tabs":
            return renderTabs(node, inForm, ctx);
        case "Playground":
            return renderPlayground(node, ctx);
        case "Accordion":
            return renderAccordion(node, inForm, ctx);
        case "Modal":
            return renderModal(node, inForm, ctx);
        case "Countdown":
            return renderCountdown(node, ctx);
        case "OpenHours":
            return renderOpenHours(node, ctx);
        case "Include":
        case "Slot":
        case "Pages":
            // Expansion removes these before codegen (KL3038/KL3039 upstream).
            return "";
        default:
            // Interaction constructs (audit milestone) render nothing
            // until that milestone wires their HTML; prop blocks render here.
            if (node.kind === "Image" ||
                node.kind === "Link" ||
                node.kind === "Button" ||
                node.kind === "Input" ||
                node.kind === "Video" ||
                node.kind === "Slide") {
                return renderPropBlock(node, inForm, ctx);
            }
            return "";
    }
}
/**
 * TABS (spec 3.6): WAI-ARIA tabs pattern. The tablist comes first
 * (every label), then the panels — the same order astVisibleTokens
 * emits, so the proof's mirror equivalence holds.
 */
function renderTabs(node, inForm, ctx) {
    ctx.tabsCount = (ctx.tabsCount ?? 0) + 1;
    const id = propString(node.props, "ID") ?? autoWidgetId("tabs", ctx.tabsCount);
    const activeRaw = parseInt(propString(node.props, "ACTIVE") ?? "1", 10);
    const active = Number.isInteger(activeRaw)
        ? Math.min(node.tabs.length, Math.max(1, activeRaw)) - 1
        : 0;
    const style = instanceStyle(node.props, "TABS");
    const tabButtons = node.tabs
        .map((tab, i) => {
        const on = i === active;
        return `<button type="button" role="tab" id="${escapeAttr(id)}-tab-${i}" aria-selected="${on ? "true" : "false"}" aria-controls="${escapeAttr(id)}-panel-${i}" tabindex="${on ? "0" : "-1"}">${escapeHtml(tab.label)}</button>`;
    })
        .join("");
    const panels = node.tabs
        .map((tab, i) => {
        const inner = tab.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
        return `<div role="tabpanel" id="${escapeAttr(id)}-panel-${i}" aria-labelledby="${escapeAttr(id)}-tab-${i}" tabindex="0"${i === active ? "" : " hidden"}>${inner}</div>`;
    })
        .join("");
    return `<div data-kelik-tabs id="${escapeAttr(id)}"${style}${ixAttrs(node.props.filter((p) => p.name.toUpperCase() !== "ID"), ctx)}><div class="k-tablist" role="tablist">${tabButtons}</div>${panels}</div>`;
}
/**
 * PLAYGROUND (spec 3.9): preset buttons, a Kelik source editor and a
 * live preview iframe, wired by PLAYGROUND_JS to the real compiler
 * bundle named by COMPILER. Visible-text order (preset labels,
 * editor label, first preset source, preview label, target options,
 * status, download) matches astVisibleTokens so mirror equivalence
 * holds. Presets travel as JSON in a script tag (excluded from text
 * tokens); without JavaScript the first preset stays readable in
 * the editor.
 */
function renderPlayground(node, ctx) {
    ctx.pgCount = (ctx.pgCount ?? 0) + 1;
    const id = propString(node.props, "ID") ?? autoWidgetId("pg", ctx.pgCount);
    const compiler = safeUrl(propString(node.props, "COMPILER") ?? "kelik-compiler.js");
    const heightRaw = propString(node.props, "HEIGHT") ?? "420px";
    const height = /^[0-9]+px$/.test(heightRaw.trim()) ? heightRaw.trim() : "420px";
    // HEIGHT sizes the preview iframe, not the widget box.
    const style = instanceStyle(node.props.filter((p) => !["HEIGHT", "COMPILER"].includes(p.name.toUpperCase())), "PLAYGROUND");
    const presetsJson = JSON.stringify(node.presets.map((p) => ({ label: p.label, code: p.code }))).replace(/</g, "\\u003c");
    const buttons = node.presets
        .map((p, i) => `<button type="button" class="k-pg-preset" data-pg-preset="${i}" aria-pressed="${i === 0 ? "true" : "false"}">${escapeHtml(p.label)}</button>`)
        .join("");
    const first = node.presets[0]?.code ?? "";
    return (`<div data-kelik-playground id="${escapeAttr(id)}"${style}${ixAttrs(node.props.filter((p) => p.name.toUpperCase() !== "ID"), ctx)}>` +
        `<div class="k-pg-presets" role="group" aria-label="Playground presets">${buttons}</div>` +
        `<div class="k-pg-grid">` +
        `<div class="k-pg-pane"><label for="${escapeAttr(id)}-src">Kelik source</label>` +
        `<textarea id="${escapeAttr(id)}-src" class="k-pg-src" spellcheck="false" rows="16">${escapeHtml(first)}</textarea></div>` +
        `<div class="k-pg-pane"><span class="k-pg-label" id="${escapeAttr(id)}-out-label">Compiled output</span>` +
        `<iframe class="k-pg-out" title="Compiled output" aria-labelledby="${escapeAttr(id)}-out-label" style="height:${height}" sandbox="allow-scripts"></iframe></div>` +
        `</div>` +
        `<div class="k-pg-bar"><label>Target <select class="k-pg-target"><option value="html">HTML target</option><option value="canvas">Canvas target</option></select></label>` +
        `<span class="k-pg-status" role="status" aria-live="polite">Loading the Kelik compiler…</span>` +
        `<button type="button" class="k-pg-download">Download .kelik</button></div>` +
        `<div class="k-pg-diags" aria-live="polite"></div>` +
        `<script type="application/json" class="k-pg-data">${presetsJson}</script>` +
        `<script src="${escapeAttr(compiler)}" defer></script>` +
        `</div>`);
}
/**
 * ACCORDION (spec 3.6): each item is a header button
 * (aria-expanded/aria-controls) followed by its panel region —
 * the same order astVisibleTokens emits.
 */
function renderAccordion(node, inForm, ctx) {
    ctx.accCount = (ctx.accCount ?? 0) + 1;
    const id = propString(node.props, "ID") ?? autoWidgetId("accordion", ctx.accCount);
    const multi = propTruthy(node.props, "MULTI");
    const openRaw = parseInt(propString(node.props, "OPEN") ?? "0", 10);
    const openIndex = Number.isInteger(openRaw) && openRaw >= 1 ? openRaw - 1 : -1;
    const style = instanceStyle(node.props, "ACCORDION");
    const items = node.items
        .map((item, i) => {
        const open = i === openIndex;
        const inner = item.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
        return (`<div class="k-acc-item">` +
            `<button type="button" data-kelik-acc-head id="${escapeAttr(id)}-head-${i}" aria-expanded="${open ? "true" : "false"}" aria-controls="${escapeAttr(id)}-panel-${i}">${escapeHtml(item.title)}</button>` +
            `<div class="k-acc-panel" id="${escapeAttr(id)}-panel-${i}" role="region" aria-labelledby="${escapeAttr(id)}-head-${i}"${open ? "" : " hidden"}>${inner}</div>` +
            `</div>`);
    })
        .join("");
    return `<div data-kelik-acc data-multi="${multi ? "1" : "0"}" id="${escapeAttr(id)}"${style}${ixAttrs(node.props.filter((p) => p.name.toUpperCase() !== "ID"), ctx)}>${items}</div>`;
}
/**
 * MODAL (spec 3.6): native <dialog>. Visible text order: TITLE
 * heading, content, close button — matching astVisibleTokens.
 */
function renderModal(node, inForm, ctx) {
    const title = propString(node.props, "TITLE") ?? node.id;
    const closeText = propString(node.props, "CLOSE") ?? "Close";
    const style = instanceStyle(node.props, "MODAL");
    const inner = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
    return (`<dialog data-kelik-modal id="${escapeAttr(node.id)}" aria-label="${escapeAttr(title)}"${style}>` +
        `<h2>${escapeHtml(title)}</h2>${inner}` +
        `<button type="button" class="k-modal-close" data-kelik-onclick="CLOSE:${escapeAttr(node.id)}">${escapeHtml(closeText)}</button>` +
        `</dialog>`);
}
/**
 * COUNTDOWN (spec 3.6): static fallback is "LABEL <date>" (the
 * mirror token); the runtime swaps in the live timer.
 */
function renderCountdown(node, ctx) {
    const label = propString(node.props, "LABEL") ?? "";
    const done = propString(node.props, "DONE") ?? "Countdown finished";
    const ms = parseCountdownTarget(node.target);
    const fallback = ms === null ? node.target : countdownFallbackDate(ms);
    const text = label ? `${label} ${fallback}` : fallback;
    const style = instanceStyle(node.props, "COUNTDOWN");
    return `<p data-countdown="${escapeAttr(node.target)}" data-label="${escapeAttr(label)}" data-done="${escapeAttr(done)}" role="timer"${style}${ixAttrs(node.props, ctx)}>${escapeHtml(text)}</p>`;
}
/**
 * OPENHOURS (spec 3.6): static fallback is "Opening hours:
 * <HOURS>" (the mirror token); the runtime swaps in the live
 * open/closed badge text.
 */
function renderOpenHours(node, ctx) {
    const hours = propString(node.props, "HOURS") ?? "";
    const open = propString(node.props, "OPEN") ?? "Open now";
    const closed = propString(node.props, "CLOSED") ?? "Closed";
    const style = instanceStyle(node.props, "OPENHOURS");
    return `<p><span class="k-hours-badge" data-hours="${escapeAttr(hours)}" data-open="${escapeAttr(open)}" data-closed="${escapeAttr(closed)}"${style}${ixAttrs(node.props, ctx)}>Opening hours: ${escapeHtml(hours)}</span></p>`;
}
/**
 * Visible-text tokens of the page from the AST side, mirroring
 * renderNode's semantics exactly (same fallbacks, same table
 * handling), for the proof record's mirror-equivalence hash.
 */
export function astVisibleTokens(ast, registry, badgeText) {
    const tokens = [];
    const rules = new Map();
    for (const rule of ast.page?.style?.rules ?? []) {
        rules.set(rule.selector.toUpperCase(), rule.props);
    }
    const walk = (node) => {
        switch (node.kind) {
            case "Leaf":
                if (node.tag === "CODE" && node.codeTitle)
                    tokens.push(node.codeTitle);
                tokens.push(node.text);
                return;
            case "Container": {
                // Hero background image alt (spec 3.0), matching the
                // renderer's <img class="k-bg" alt="…"> token.
                const props = node.props ?? [];
                const bgSrc = propString(props, "BACKGROUNDIMAGE") ??
                    propString(rules.get(node.tag) ?? [], "BACKGROUNDIMAGE");
                if (bgSrc) {
                    tokens.push(propString(props, "BGALT") ?? propString(rules.get(node.tag) ?? [], "BGALT") ?? "");
                }
                if (node.tag === "CAROUSEL") {
                    // Structured captions (spec 3.4): when any slide carries
                    // NAME, every slide renders NAME/RESULT/DATE/TAG parts
                    // (each its own token) and CAPTION is ignored.
                    const slides = node.children.filter((c) => c.kind === "Slide");
                    const structured = slides.some((s) => propString(s.props, "NAME") !== undefined);
                    if (structured) {
                        for (const s of slides) {
                            const sp = s.props;
                            tokens.push(propString(sp, "ALT") ?? "");
                            for (const part of ["NAME", "RESULT", "DATE", "TAG"]) {
                                const v = propString(sp, part);
                                if (v)
                                    tokens.push(v);
                            }
                        }
                        return;
                    }
                }
                if (node.tag === "TABLE") {
                    const rows = node.children.filter((c) => c.kind === "Container" && c.tag === "ROW");
                    if (rows.length > 0) {
                        for (const row of rows) {
                            if (row.kind !== "Container")
                                continue;
                            for (const cell of row.children) {
                                if (cell.kind === "Leaf")
                                    tokens.push(cell.text);
                            }
                        }
                        return;
                    }
                }
                for (const child of node.children)
                    walk(child);
                return;
            }
            case "Form":
                if (node.title)
                    tokens.push(node.title);
                for (const child of node.children)
                    walk(child);
                return;
            case "Plugin": {
                const command = pluginCommand(registry, node);
                if (command)
                    tokens.push(...extractTokens(command.renderHtml(node, pluginHelpers)));
                for (const child of node.children)
                    walk(child);
                return;
            }
            case "Image":
                tokens.push(propString(node.props, "ALT") ?? "");
                return;
            case "Slide": {
                tokens.push(propString(node.props, "ALT") ?? "");
                const caption = propString(node.props, "CAPTION");
                if (caption) {
                    // One token: the renderer's <strong> name split is inline
                    // markup, which extractTokens joins back into one token.
                    tokens.push(caption);
                }
                return;
            }
            case "Link":
                tokens.push(propString(node.props, "TEXT") ?? node.text ?? propString(node.props, "URL") ?? "Link");
                return;
            case "Button":
                tokens.push(propString(node.props, "TEXT") ?? node.text ?? "Button");
                return;
            case "Input": {
                tokens.push(propString(node.props, "NAME") ?? "field");
                // A SELECT's prompt + options are body text (mirrors the
                // canvas scene-token rule).
                if ((propString(node.props, "TYPE") ?? "").trim().toUpperCase() === "SELECT") {
                    const ph = propString(node.props, "PLACEHOLDER");
                    if (ph)
                        tokens.push(ph);
                    for (const opt of (propString(node.props, "OPTIONS") ?? "")
                        .split("|")
                        .map((o) => o.trim())
                        .filter(Boolean)) {
                        tokens.push(opt);
                    }
                }
                return;
            }
            case "Video":
                return;
            case "DataTable":
            case "DataForm":
            case "DataStats": {
                const tables = dataSchemaByName(ast.page ? extractDataSchema(ast.page) : []);
                tokens.push(...dataViewLabels(node, tables.get(node.table)));
                return;
            }
            case "Call":
                tokens.push(callLabel(node));
                return;
            case "PayButton":
                tokens.push(payLabel(node));
                return;
            case "Tabs": {
                for (const tab of node.tabs)
                    tokens.push(tab.label);
                for (const tab of node.tabs) {
                    for (const child of tab.children)
                        walk(child);
                }
                return;
            }
            case "Playground": {
                // Spec 3.9: matches renderPlayground's visible order.
                for (const preset of node.presets)
                    tokens.push(preset.label);
                tokens.push("Kelik source");
                tokens.push(node.presets[0]?.code ?? "");
                tokens.push("Compiled output");
                tokens.push("Target");
                tokens.push("HTML target");
                tokens.push("Canvas target");
                tokens.push("Loading the Kelik compiler…");
                tokens.push("Download .kelik");
                return;
            }
            case "Accordion": {
                for (const item of node.items) {
                    tokens.push(item.title);
                    for (const child of item.children)
                        walk(child);
                }
                return;
            }
            case "Modal": {
                tokens.push(propString(node.props, "TITLE") ?? node.id);
                for (const child of node.children)
                    walk(child);
                tokens.push(propString(node.props, "CLOSE") ?? "Close");
                return;
            }
            case "Countdown": {
                const label = propString(node.props, "LABEL") ?? "";
                const ms = parseCountdownTarget(node.target);
                const fallback = ms === null ? node.target : countdownFallbackDate(ms);
                tokens.push(label ? `${label} ${fallback}` : fallback);
                return;
            }
            case "OpenHours": {
                tokens.push(`Opening hours: ${propString(node.props, "HOURS") ?? ""}`);
                return;
            }
        }
    };
    // Spec 3.6: the skip-to-content link is the first body element.
    tokens.push("Skip to content");
    for (const child of ast.page?.body?.children ?? [])
        walk(child);
    if (badgeText)
        tokens.push(badgeText);
    return tokens;
}
/** Assemble the HTML-target document (proof payloads inserted verbatim). */
export function assembleHtml(ast, css, js, registry, options = {}) {
    const page = ast.page;
    const headProps = page?.head?.props ?? [];
    const title = propString(headProps, "TITLE") ?? page?.name ?? "Kelik Website";
    const lang = langCode(propString(headProps, "LANGUAGE"));
    const description = propString(headProps, "DESCRIPTION");
    const author = propString(headProps, "AUTHOR");
    let html = `<!DOCTYPE html><html lang="${lang}"><head>`;
    html += `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">`;
    html += `<title>${escapeHtml(title)}</title>`;
    if (description)
        html += `<meta name="description" content="${escapeAttr(description)}">`;
    if (author)
        html += `<meta name="author" content="${escapeAttr(author)}">`;
    // Canonical + social tags (spec 3.9).
    html += canonicalTags(ast, title, description);
    // Proof record (spec 1.2): mirrored in a meta tag and a comment.
    html += proofMetaTag(options.proofJson ?? "");
    html += proofCommentTag(options.proofJson ?? "");
    // Integrations (spec 3.5): GA4 + LocalBusiness JSON-LD.
    const gaId = analyticsId(ast);
    if (gaId)
        html += analyticsScript(gaId);
    const business = businessJsonLd(ast);
    if (business)
        html += `<script type="application/ld+json">${business.json}</script>`;
    // Fonts (spec 3.6): self-hosted @font-face + preloads, or the
    // opt-in Google Fonts stylesheet (with preconnect).
    const fontDefs = fontDefsFromAst(ast);
    const googleUrl = googleFontsUrl(fontDefs);
    if (googleUrl) {
        html += `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${escapeAttr(googleUrl)}">`;
    }
    for (const preload of fontPreloads(fontDefs)) {
        html += `<link rel="preload" href="${escapeAttr(safeUrl(preload))}" as="font" type="font/woff2" crossorigin>`;
    }
    const fontCss = fontFaceCss(fontDefs);
    const fullCss = fontCss ? fontCss + css : css;
    if (fullCss)
        html += `<style>${fullCss}</style>`;
    html += "</head><body>";
    const rules = new Map();
    for (const rule of page?.style?.rules ?? []) {
        rules.set(rule.selector.toUpperCase(), rule.props);
    }
    const ctx = {
        usedIds: new Set(),
        registry,
        rules,
        data: dataSchemaByName(page ? extractDataSchema(page) : []),
        payments: page ? extractPayments(page) : [],
        ix: interactionInventory(ast),
        assets: options.assets,
        genClasses: generatedClasses(ast),
        classBgs: (() => {
            const set = new Set();
            const defs = ast.page?.styles?.classes ?? [];
            const byName = new Map(defs.map((d) => [d.name, d]));
            const hasBg = (name, seen) => {
                if (seen.has(name))
                    return false;
                const def = byName.get(name);
                if (!def)
                    return false;
                if (def.props.some((p) => p.name.toUpperCase() === "BACKGROUND"))
                    return true;
                return def.extends ? hasBg(def.extends, new Set([...seen, name])) : false;
            };
            for (const def of defs)
                if (hasBg(def.name, new Set()))
                    set.add(def.name);
            return set;
        })(),
        hasMain: false,
    };
    const children = page?.body?.children ?? [];
    walkBody(children, (node) => {
        if (node.kind === "Container" && node.tag === "MAIN")
            ctx.hasMain = true;
    });
    // Spec 3.6: skip-to-content link — first focusable element,
    // visible on focus. Target: the MAIN landmark (or first wrap).
    let mainAuthorId;
    walkBody(children, (node) => {
        if (node.kind === "Container" && node.tag === "MAIN" && mainAuthorId === undefined) {
            mainAuthorId = propString(node.props ?? [], "ID");
        }
    });
    const skipTarget = mainAuthorId ?? "k-main";
    let body = `<a class="k-skip" href="#${escapeAttr(skipTarget)}">Skip to content</a>`;
    body += renderFlow(children, false, ctx);
    if (options.badgeText) {
        body += `<footer class="kelik-badge"><a href="${BADGE_URL}">${escapeHtml(options.badgeText)}</a></footer>`;
    }
    html += body;
    // Kelik Data (spec 3.3): the deterministic JSON config the data
    // runtime reads. It carries schema only — never tokens or records.
    const dataConfig = page ? dataConfigFromAst(page) : null;
    if (dataConfig)
        html += dataConfigScript(dataConfig);
    // The runtime is a fixed compiler-owned string (see js.ts); it
    // never contains user text, so it is emitted verbatim.
    if (js)
        html += `<script>${js}</script>`;
    html += "</body></html>";
    return { doc: html, body };
}
/** Asset proof claim (spec 3.6): responsive images + typical-variant bytes. */
export function proofAssetsClaim(ast, manifest) {
    const srcs = [];
    const rules = new Map();
    for (const rule of ast.page?.style?.rules ?? []) {
        rules.set(rule.selector.toUpperCase(), rule.props);
    }
    walkBody(ast.page?.body?.children ?? [], (node) => {
        if (node.kind === "Image" || node.kind === "Slide") {
            const src = propString(node.props, "SOURCE") ?? propString(node.props, "SRC");
            if (src)
                srcs.push(safeUrl(src));
        }
        if (node.kind === "Container") {
            const bg = propString(node.props ?? [], "BACKGROUNDIMAGE") ??
                propString(rules.get(node.tag) ?? [], "BACKGROUNDIMAGE");
            if (bg)
                srcs.push(safeUrl(bg));
        }
    });
    const unique = [...new Set(srcs)];
    // `images` counts responsive-image occurrences (verify re-derives
    // it from srcset / scene-variant counts); bytes stay per-unique-src.
    const images = srcs.filter((s) => (manifest.assets[s]?.variants.length ?? 0) > 0).length;
    return { images, bytes: manifestBytesFor(manifest, unique) };
}
/** Full HTML-target generation: document + proof record + byte parts. */
export function generateHtmlFull(ast, css, js, registry, budgetBytes, assets) {
    return assembleWithProof({
        target: "html",
        budgetBytes: budgetBytes !== undefined ? budgetBytes : pageBudgetBytes(ast),
        badge: pageBadge(ast),
        build: (badgeText, proofJson) => {
            const { doc, body } = assembleHtml(ast, css, js, registry, { badgeText, proofJson, assets });
            return {
                doc,
                visibleTokens: astVisibleTokens(ast, registry, badgeText),
                mirrorTokens: extractTokens(body),
                contrast: contrastPairsHtml(css, body),
                a11yFragment: body,
                resourceUrls: extractResourceUrls(body),
                data: ast.page && (ast.page.data.length > 0 || ast.page.payments.length > 0)
                    ? proofDataClaim(extractDataSchema(ast.page), {
                        actions: extractActions(ast.page),
                        payments: extractPayments(ast.page),
                        functions: extractFunctions(ast.page),
                        triggers: extractTriggers(ast.page),
                        schedules: extractSchedules(ast.page),
                        apis: extractApis(ast.page),
                    })
                    : undefined,
                forms: proofFormsClaim(ast),
                integrations: proofIntegrationsClaim(ast),
                interactions: proofInteractionsClaim(interactionInventory(ast)),
                assets: assets ? proofAssetsClaim(ast, assets) : undefined,
                parts: {
                    css: css ? byteLen(`<style>${css}</style>`) : 0,
                    js: js ? byteLen(`<script>${js}</script>`) : 0,
                    body: byteLen(body),
                    ...(ast.page && dataConfigFromAst(ast.page)
                        ? { data: byteLen(dataConfigScript(dataConfigFromAst(ast.page))) }
                        : {}),
                },
            };
        },
    });
}
export function generateHtml(ast, css, js, registry) {
    return generateHtmlFull(ast, css, js, registry).doc;
}
//# sourceMappingURL=html.js.map