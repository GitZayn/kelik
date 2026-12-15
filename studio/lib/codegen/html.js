/**
 * HTML generation: one self-contained, minified document.
 *
 * Every piece of user text passes through escapeHtml / escapeAttr —
 * raw user text is never emitted. SCRIPT blocks are ignored in v1.0
 * (their lines are reserved for a future release; see ast.ts).
 */
import { getProp, walkBody } from "../ast.js";
import { isValidCustomAttrName, isValidCustomAttrValue } from "../grammar.js";
import { DATA_STRINGS, callLabel, dataFormButton, dataSchemaByName, dataViewEditable, dataViewLabels, dataViewTitle, effectiveSubmitMode, extractActions, extractApis, extractDataSchema, extractFunctions, extractPayments, extractSchedules, extractTriggers, joinHeaderLabel, labelFor, payLabel, proofDataClaim, rowCallLabel, } from "../data/schema.js";
import { dataConfigFromAst, dataConfigScript } from "../data/runtime.js";
import { liveConfigScript, proofLiveClaim, substituteTemplate, } from "../live/model.js";
import { HONEYPOT_FIELD, destinationsAttr, formConfig, proofFormsClaim } from "../forms.js";
import { renderShopHtml, shopConfigFromNode, shopVisibleTokens } from "../shop.js";
import { customFallbackLabel, customHeight, customTitle, proofCustomClaim } from "../custom.js";
import { agentTaskFromProps, agentVisibleLabel } from "../agent-task.js";
import { rewriteCleanUrls } from "../urls.js";
import { liveApiScript } from "../live/api-runtime.js";
import { analyticsId, analyticsScript, articleJsonLd, articleTags, businessJsonLd, canonicalTags, proofIntegrationsClaim } from "../integrations.js";
import { footerExtrasHtml, headExtras, headExtrasTags } from "../head-extras.js";
import { globalCssStyleTag } from "../global-css.js";
import { autoWidgetId, clickActionAttr, counterDecimals, counterFinalText, countdownFallbackDate, fieldSlug, interactionInventory, parseClickAction, parseCountdownTarget, parseShowIf, proofInteractionsClaim, } from "../interactions/model.js";
import { fontFaceCss, fontPreloads, googleFontsUrl, } from "../assets/fonts.js";
import { manifestBytesFor, srcsetFor, } from "../assets/manifest.js";
import { sizesAttr } from "../assets/plan.js";
import { generatedClasses, styleDecls } from "./css.js";
import { isQueryNode, queryBindings } from "./query.js";
import { EFFECT_HOST_TAGS, PARTICLE_SPEEDS, containerEffectKinds, containerEffects, effectsInventory, proofEffectsClaim, revealTargets, } from "../effects/model.js";
import { BADGE_URL, assembleWithProof, byteLen, contrastPairsHtml, extractResourceUrls, extractTokens, pageBadge, pageBudgetBytes, pageBudgetRelaxed, pageRequestBudget, tapTargetsHtml, proofCommentTag, proofMetaTag, } from "../proof.js";
import { isSafeCssValue, safeUrl } from "../safety.js";
import { displayAttrValue, parseDisplayCondition, popupAttrValue, } from "../display/model.js";
export const pluginHelpers = { escapeHtml, escapeAttr, safeUrl, getProp };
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
/** FULLBLEED "true" on a SECTION (instance prop or SECTION rule). */
function isFullbleed(props, ctx) {
    if (propTruthy(props, "FULLBLEED"))
        return true;
    if (propString(props, "FULLBLEED") !== undefined)
        return false;
    return (ruleProp(ctx, "SECTION", "FULLBLEED") ?? "").trim().toLowerCase() === "true";
}
/** PADDING "0" (every side zero): a full-bleed section's inner
 * content runs edge-to-edge instead of staying in the column. */
function paddingIsZero(props, ctx, tag) {
    const raw = propString(props, "PADDING") ?? ruleProp(ctx, tag, "PADDING");
    if (raw === undefined)
        return false;
    const parts = raw.trim().split(/\s+/).filter(Boolean);
    return parts.length > 0 && parts.every((p) => /^0(?:\.0+)?(?:px)?$/.test(p));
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
    // WRAP / JUSTIFY / ALIGNITEMS / DIRECTION / RATIOS compile through
    // styleDecls (shared with class rules), so instance and per-device
    // values emit identical CSS.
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
    // WIDTH "full" is the container-width control's full option.
    if (width === "full" && !decls.some((d) => d.startsWith("width:"))) {
        decls.push("width:100%");
    }
    const sized = width === "fit" || /^[0-9.]+(px|%)$/.test(width);
    const hasMargin = decls.some((d) => d.startsWith("margin"));
    if (!hasMargin && sized && align !== "left" && align !== "right") {
        // A custom-width container/section centres in its parent
        // (canvas alignX centre default for explicit widths).
        decls.push("margin-left:auto", "margin-right:auto");
    }
    if (align === "right" && sized) {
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
    TIME: "time",
    URL: "url",
    SEARCH: "search",
};
/**
 * Interaction attributes for an element (spec 3.6): id, initial
 * hidden state, scroll reveal, conditional visibility and ARIA
 * label — all derived from the element's props and the page
 * inventory (the same source semantic validation uses).
 */
/**
 * Display-condition attributes: the runtime remainder of a
 * SHOWWHEN/HIDEWHEN condition as JSON. A SHOWWHEN element
 * starts hidden (revealed only when the runtime proves the
 * condition); HIDEWHEN starts visible. Compile-decided
 * conditions were already pruned/stripped in the compiler.
 */
function displayAttrs(props, startHidden = true) {
    const showRaw = propString(props, "SHOWWHEN");
    const hideRaw = propString(props, "HIDEWHEN");
    if (showRaw === undefined && hideRaw === undefined)
        return "";
    const show = showRaw === undefined ? null : parseDisplayCondition(showRaw);
    const hide = hideRaw === undefined ? null : parseDisplayCondition(hideRaw);
    if ((showRaw !== undefined && show === null) || (hideRaw !== undefined && hide === null))
        return "";
    const hidden = startHidden && show !== null && show.length > 0 ? " hidden" : "";
    return ` data-kelik-display="${escapeAttr(displayAttrValue(show, hide))}"${hidden}`;
}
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
    // Display conditions: runtime remainder only (compile-decided
    // clauses were pruned/stripped earlier). Avoid a duplicate
    // hidden attribute when an ID target already starts hidden.
    const dsp = displayAttrs(props, !(id && ctx.ix.initiallyHidden.has(id)));
    out += dsp;
    out += customAttrs(props);
    return out;
}
/**
 * Custom attributes from ATTR "name" "value" lines. Re-validated
 * here (allowlisted data- and aria- names, plain-text values) so
 * codegen stays safe even when called without semantic analysis;
 * the first occurrence of a name wins.
 */
function customAttrs(props) {
    let out = "";
    const seen = new Set();
    for (const prop of props) {
        if (prop.name.toUpperCase() !== "ATTR" || typeof prop.value !== "string")
            continue;
        const name = typeof prop.arg === "string" ? prop.arg.trim().toLowerCase() : "";
        if (seen.has(name) || !isValidCustomAttrName(name) || !isValidCustomAttrValue(name, prop.value))
            continue;
        seen.add(name);
        out += ` ${name}="${escapeAttr(prop.value)}"`;
    }
    return out;
}
/**
 * Card click attributes (spec 3.11): a DIV carrying ONCLICK renders
 * as a keyboard-focusable button-role card wired to the same
 * fixed runtime as BUTTON ONCLICK.
 */
function cardClickAttrs(props) {
    const raw = propString(props, "ONCLICK");
    if (raw === undefined)
        return "";
    const parsed = parseClickAction(raw);
    if (!parsed)
        return "";
    let out = ` data-kelik-onclick="${escapeAttr(clickActionAttr(parsed))}" role="button" tabindex="0"`;
    if (parsed.verb === "OPEN")
        out += ` aria-haspopup="dialog" aria-controls="${escapeAttr(parsed.arg)}"`;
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
                const iconHtml = socialIconHtml(icon, iconSize) || (icon && isSafeCssValue(icon)
                    ? `<img class="k-ic" src="${escapeAttr(safeUrl(icon.trim()))}" alt="" aria-hidden="true"${iconSize && isSafeCssValue(iconSize) ? ` style="width:${escapeAttr(iconSize.trim())};height:${escapeAttr(iconSize.trim())}"` : ""}>`
                    : "");
                const style = decls.length > 0 ? ` style="${escapeAttr(decls.join(";"))}"` : "";
                const label = propTruthy(props, "ICONONLY") ? "" : escapeHtml(text);
                const aria = propTruthy(props, "ICONONLY") ? ` aria-label="${escapeAttr(text)}"` : "";
                const pillClasses = ["pill", ...(propTruthy(props, "ACTIVE") ? ["active"] : []), ...(propTruthy(props, "ICONONLY") ? ["k-icononly"] : [])];
                return `<a${href}${classAttr(node, props, ctx, pillClasses)}${active}${ariaDis}${aria}${style}${ixAttrs(props, ctx)}>${iconHtml}${label}</a>`;
            }
            const active = propTruthy(props, "ACTIVE") ? ` aria-current="page"` : "";
            const structural = propTruthy(props, "ACTIVE") ? ["k-link", "active"] : ["k-link"];
            const decls = instanceDecls(props, "LINK");
            if (disabled)
                decls.push("opacity:.5");
            const style = decls.length > 0 ? ` style="${escapeAttr(decls.join(";"))}"` : "";
            const pIcon = socialIconHtml(propString(props, "ICON"), propString(props, "ICONSIZE"));
            const pLabel = propTruthy(props, "ICONONLY") ? "" : escapeHtml(text);
            const pAria = propTruthy(props, "ICONONLY") ? ` aria-label="${escapeAttr(text)}"` : "";
            return `<a${href}${classAttr(node, props, ctx, structural)}${active}${ariaDis}${pAria}${style}${ixAttrs(props, ctx)}>${pIcon}${pLabel}</a>`;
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
            // LABEL is the visible field label; NAME is the submission key
            // and must never leak into the UI raw (availability_time).
            const fieldLabel = propString(props, "LABEL") ??
                name.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
            const disabled = (propString(props, "DISABLED") ?? "").trim().toLowerCase() === "true";
            const labelSize = propString(props, "LABELSIZE");
            const labelStyle = labelSize && isSafeCssValue(labelSize)
                ? ` style="font-size:${escapeAttr(labelSize.trim())};font-weight:800"`
                : "";
            const controlDecls = instanceDecls(props, "INPUT").filter((d) => !d.startsWith("font-size:") || propString(props, "SIZE") !== undefined);
            const controlStyle = controlDecls.length > 0 ? ` style="${escapeAttr(controlDecls.join(";"))}"` : "";
            const controlClass = classAttr(node, props, ctx);
            // Spec 3.11 PILLS: a multi-select pill group. Without JS the
            // checkboxes still submit; the runtime enforces REQUIRED
            // (at least one pill) via setCustomValidity.
            if (typeRaw === "PILLS") {
                const opts = (propString(props, "OPTIONS") ?? "")
                    .split("|")
                    .map((o) => o.trim())
                    .filter(Boolean);
                const req = propTruthy(props, "REQUIRED") ? ` data-required="1"` : "";
                const pills = opts
                    .map((opt) => `<label class="k-pill"><input type="checkbox" name="${escapeAttr(name)}" value="${escapeAttr(opt)}" data-kelik-field="${escapeAttr(fieldSlug(name))}"${disabled ? " disabled" : ""}>${escapeHtml(opt)}</label>`)
                    .join("");
                let pillsHtml = `<fieldset class="k-pills"${req}${controlClass}${controlStyle}><legend${labelStyle}>${escapeHtml(fieldLabel)}</legend>${pills}</fieldset>`;
                if (ctx.formCols === 2) {
                    const full = (propString(props, "FULL") ?? "").trim().toLowerCase() === "true";
                    pillsHtml = `<div class="k-field${full ? " k-full" : ""}">${pillsHtml}</div>`;
                }
                const pillsShowif = propString(props, "SHOWIF");
                if (pillsShowif) {
                    const cond = parseShowIf(pillsShowif);
                    if (cond) {
                        const json = JSON.stringify({ field: fieldSlug(cond.field), op: cond.op, value: cond.value });
                        const initiallyHidden = cond.op === "NOTEMPTY" || cond.op === "EQUALS" ? " hidden" : "";
                        return `<div data-showif="${escapeAttr(json)}"${initiallyHidden}>${pillsHtml}</div>`;
                    }
                }
                return pillsHtml;
            }
            let html = `<label for="${escapeAttr(id)}"${labelStyle}>${escapeHtml(fieldLabel)}</label>`;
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
            // Spec 3.11: POSTER/TITLE/LIGHTBOX/ONVIEW. The plain form is
            // a native controls player; ONVIEW autoplays muted in view;
            // LIGHTBOX is a poster link (no-JS opens the file) plus a
            // dialog the runtime opens.
            const src = safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "");
            const posterRaw = propString(props, "POSTER");
            const poster = posterRaw ? ` poster="${escapeAttr(safeUrl(posterRaw))}"` : "";
            const title = propString(props, "TITLE") ?? "Video";
            const label = ` aria-label="${escapeAttr(title)}"`;
            const style = instanceStyle(props, "VIDEO");
            const cls = classAttr(node, props, ctx);
            if (propTruthy(props, "LIGHTBOX")) {
                ctx.vlightCount = (ctx.vlightCount ?? 0) + 1;
                const id = `k-vlight-${ctx.vlightCount}`;
                const posterImg = posterRaw
                    ? `<img src="${escapeAttr(safeUrl(posterRaw))}" alt="" loading="lazy" decoding="async">`
                    : "";
                return (`<a href="${escapeAttr(src)}" class="k-vlight-open" data-kelik-lightbox-open="${id}"${cls}${style}${ixAttrs(props, ctx)}>${posterImg}<span>Play video: ${escapeHtml(title)}</span></a>` +
                    `<dialog data-kelik-lightbox id="${id}" aria-label="${escapeAttr(title)}"><video controls preload="none" playsinline src="${escapeAttr(src)}"${poster}${label}></video><button type="button" class="k-vlight-close">Close</button></dialog>`);
            }
            if (propTruthy(props, "ONVIEW")) {
                return `<video muted loop playsinline preload="metadata" data-kelik-onview src="${escapeAttr(src)}"${poster}${label}${cls}${style}${ixAttrs(props, ctx)}></video>`;
            }
            return `<video controls preload="metadata" playsinline src="${escapeAttr(src)}"${poster}${label}${cls}${style}${ixAttrs(props, ctx)}></video>`;
        }
        case "Audio": {
            // Native controls, never autoplay; TITLE is the accessible
            // name. No visible text token (like plain VIDEO).
            const src = safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "");
            const title = propString(props, "TITLE") ?? "Audio";
            const loop = propTruthy(props, "LOOP") ? " loop" : "";
            const style = instanceStyle(props, "AUDIO");
            const cls = classAttr(node, props, ctx);
            return `<audio controls preload="metadata" src="${escapeAttr(src)}" aria-label="${escapeAttr(title)}"${loop}${cls}${style}${ixAttrs(props, ctx)}></audio>`;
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
/**
 * Render a BIND content binding (spec 3.12): snapshot rows are
 * baked in as real HTML (SEO/no-JS/first paint), each row a
 * `.k-bind-row` rendered from the template. Live bindings also
 * record their template HTML (placeholders intact) for the
 * embedded live config the runtime re-renders from. The empty
 * note renders only when the snapshot is empty; the runtime
 * fills/toggles it from the config as rows come and go.
 */
function renderBind(node, ctx) {
    const binding = ctx.liveBindings.get(node);
    if (binding === undefined)
        return "";
    const renderRow = (row) => substituteTemplate(node.template, row)
        .map((child) => renderNode(child, false, ctx, false))
        .join("");
    const rows = binding.snapshot.map((row) => `<div class="k-bind-row">${renderRow(row)}</div>`).join("");
    if (binding.live && !ctx.liveTpl.has(binding.id)) {
        // Template HTML for the runtime: render the unsubstituted
        // template (placeholders intact) with a cloned context so
        // generated ids/classes match the first snapshot row's.
        const tplCtx = { ...ctx, usedIds: new Set(ctx.usedIds) };
        const tpl = structuredClone(node.template);
        ctx.liveTpl.set(binding.id, `<div class="k-bind-row">${tpl.map((child) => renderNode(child, false, tplCtx, false)).join("")}</div>`);
    }
    const classProp = propString(node.props, "CLASS");
    const idProp = propString(node.props, "ID");
    const query = isQueryNode(node);
    const cls = ` class="k-bind${query ? " k-query" : ""}${classProp ? ` ${escapeAttr(classProp)}` : ""}"`;
    const idAttr = idProp ? ` id="${escapeAttr(idProp)}"` : "";
    const liveAttrs = binding.live
        ? ` data-kelik-live="true" data-kelik-live-state="snapshot" data-kelik-live-rows="${binding.snapshot.length}"`
        : "";
    const empty = binding.snapshot.length === 0
        ? node.fallback !== undefined && node.fallback.length > 0
            ? node.fallback.map((child) => renderNode(child, false, ctx, false)).join("")
            : `<p class="k-bind-empty" data-kelik-bind-empty>${escapeHtml(binding.emptyText)}</p>`
        : `<p class="k-bind-empty" data-kelik-bind-empty hidden></p>`;
    const queryAttr = query ? ` data-kelik-query="${escapeAttr(binding.table)}"` : "";
    return `<div${cls}${idAttr} data-kelik-bind="${escapeAttr(binding.id)}" data-kelik-table="${escapeAttr(binding.table)}"${queryAttr}${liveAttrs}><div class="k-bind-rows" data-kelik-bind-rows>${rows}</div>${empty}</div>`;
}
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
                            : f.type === "URL" || f.type === "IMAGE"
                                ? "url"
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
/* ------------------------------------------------------------------ */
/* Effects (spec 3.11)                                                 */
/* ------------------------------------------------------------------ */
/** Escape a JSON payload for a single-quoted attribute value. */
function escapeSingleQuoted(json) {
    return json
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/'/g, "&#39;");
}
/** A colour safe to embed in an inline style (semantic analysis already validated it). */
function fxColour(value) {
    const v = value.trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(v))
        return v;
    if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(v))
        return v;
    if (/^[a-zA-Z]+$/.test(v))
        return v;
    return null;
}
/**
 * Attach EFFECT REVEAL attributes to a child's rendered HTML:
 * data-reveal (the interactions runtime animates it) plus the
 * data-fx-reveal marker `kelik verify` counts, and the stagger
 * delay as a transition-delay. The child's own REVEAL prop wins
 * (such children are excluded from revealTargets upstream).
 */
function injectReveal(html, delayMs) {
    if (!html.startsWith("<"))
        return html;
    const tagEnd = html.indexOf(">");
    if (tagEnd < 0)
        return html;
    const firstTag = html.slice(0, tagEnd);
    if (firstTag.includes("data-reveal="))
        return html;
    let insert = ` data-reveal="slide" data-fx-reveal="1"`;
    if (delayMs > 0) {
        const styleAt = firstTag.indexOf('style="');
        if (styleAt >= 0) {
            const styleEnd = firstTag.indexOf('"', styleAt + 7);
            return `${html.slice(0, styleEnd)};transition-delay:${delayMs}ms${html.slice(styleEnd, tagEnd)}${insert}${html.slice(tagEnd)}`;
        }
        insert += ` style="transition-delay:${delayMs}ms"`;
    }
    return `${html.slice(0, tagEnd)}${insert}${html.slice(tagEnd)}`;
}
/**
 * Word-by-word reveal (spec 3.11): wrap each word of a plain-text
 * leaf in a staggered span. The full text stays in the DOM (and
 * the mirror joins the spans back into one token). Leaves with
 * ACCENT markup keep the whole-element reveal instead.
 */
function injectWordReveal(child, html, staggerMs) {
    if (child.kind !== "Leaf")
        return injectReveal(html, 0);
    if ((child.accents ?? []).length > 0)
        return injectReveal(html, 0);
    const openEnd = html.indexOf(">");
    const closeStart = html.lastIndexOf("</");
    if (openEnd < 0 || closeStart <= openEnd)
        return injectReveal(html, 0);
    const inner = html.slice(openEnd + 1, closeStart);
    if (inner.includes("<"))
        return injectReveal(html, 0);
    const words = child.text.split(/\s+/).filter(Boolean);
    if (words.length < 2)
        return injectReveal(html, 0);
    const wrapped = words
        .map((word, i) => `<span class="k-word" style="transition-delay:${i * staggerMs}ms">${escapeHtml(word)}</span>`)
        .join(" ");
    const firstTag = html.slice(0, openEnd);
    if (firstTag.includes("data-reveal="))
        return html;
    return `${html.slice(0, openEnd)} data-reveal="words" data-fx-reveal="1" data-fx-words="1">${wrapped}${html.slice(closeStart)}`;
}
/**
 * Prepare a container's effects for rendering (spec 3.11).
 * Layer order behind content: gradient, background image (the
 * caller's bgLayer), particles canvas. Exactly one layer carries
 * .k-fx-layer for parallax (background image first, then
 * gradient, then particles).
 */
function fxRender(node, hasBgImage, ctx) {
    const fx = EFFECT_HOST_TAGS.has(node.tag) ? containerEffects(node) : {};
    const kinds = EFFECT_HOST_TAGS.has(node.tag) ? containerEffectKinds(node) : [];
    // Spec 3.11 video hero: VIDEOBG is the top decorative layer.
    const props = node.props ?? [];
    const videoBgRaw = EFFECT_HOST_TAGS.has(node.tag)
        ? (propString(props, "VIDEOBG") ?? (ctx ? ruleProp(ctx, node.tag, "VIDEOBG") : undefined))
        : undefined;
    const hasVideoBg = videoBgRaw !== undefined && videoBgRaw.trim() !== "";
    const parallaxLayer = fx.parallax
        ? hasVideoBg
            ? "videobg"
            : hasBgImage
                ? "bg"
                : fx.gradient
                    ? "gradient"
                    : fx.particles
                        ? "particles"
                        : null
        : null;
    let layers = "";
    // Paint order: gradient (base wash) → video/background → particles.
    // The gradient div must precede the video layer or it covers it.
    if (fx.gradient) {
        const from = fxColour(fx.gradient.from);
        const to = fxColour(fx.gradient.to);
        if (from !== null && to !== null) {
            layers += `<div class="k-fx-grad${parallaxLayer === "gradient" ? " k-fx-layer" : ""}" aria-hidden="true" style="background-image:linear-gradient(${fx.gradient.angle}deg,${from},${to})"></div>`;
        }
    }
    if (hasVideoBg) {
        const src = safeUrl(videoBgRaw);
        const posterRaw = propString(props, "VIDEOPOSTER") ?? (ctx ? ruleProp(ctx, node.tag, "VIDEOPOSTER") : undefined);
        const alt = propString(props, "VIDEOBGALT") ?? (ctx ? ruleProp(ctx, node.tag, "VIDEOBGALT") : undefined) ?? "";
        const overlay = overlayCss(propString(props, "OVERLAY") ?? (ctx ? ruleProp(ctx, node.tag, "OVERLAY") : undefined));
        const poster = posterRaw
            ? `<img class="k-vbg-poster" src="${escapeAttr(safeUrl(posterRaw))}" alt="${escapeAttr(alt)}">`
            : "";
        layers +=
            `<div class="k-vbg${parallaxLayer === "videobg" ? " k-fx-layer" : ""}" data-kelik-videobg aria-hidden="true">${poster}` +
                `<video class="k-vbg-video" autoplay muted loop playsinline preload="metadata" tabindex="-1" src="${escapeAttr(src)}"${posterRaw ? ` poster="${escapeAttr(safeUrl(posterRaw))}"` : ""}></video>` +
                (overlay ? `<span class="k-ov" style="background:${escapeAttr(overlay)}"></span>` : "") +
                `</div>` +
                `<noscript><style>.k-vbg-video{display:none}</style></noscript>`;
    }
    if (fx.particles) {
        const json = JSON.stringify({
            n: fx.particles.count,
            c: fxColour(fx.particles.color) ?? "#6E9BFF",
            s: PARTICLE_SPEEDS[fx.particles.speed],
            ...(fx.particles.linked ? { l: 1 } : {}),
        });
        layers += `<canvas class="k-fx-canvas${parallaxLayer === "particles" ? " k-fx-layer" : ""}" aria-hidden="true" data-fx-particles='${escapeSingleQuoted(json)}'></canvas>`;
    }
    const targets = fx.reveal ? new Set(revealTargets(node)) : null;
    let revealIndex = 0;
    return {
        attrs: (kinds.length > 0 ? ` data-kelik-fx="${kinds.join(" ")}"` : "") +
            (fx.parallax ? ` data-kelik-parallax="${fx.parallax.depth}"` : ""),
        layers,
        host: Boolean(fx.particles || fx.gradient || fx.parallax || hasVideoBg),
        bgParallax: parallaxLayer === "bg",
        child: (c, html) => {
            if (targets === null || !targets.has(c))
                return html;
            if (fx.reveal?.words && c.kind === "Leaf" && (c.tag === "H1" || c.tag === "H2" || c.tag === "H3" || c.tag === "P" || c.tag === "TEXT" || c.tag === "ITEM")) {
                return injectWordReveal(c, html, fx.reveal.stagger);
            }
            const delay = (fx.reveal?.stagger ?? 0) * revealIndex;
            revealIndex += 1;
            return injectReveal(html, delay);
        },
    };
}
/**
 * Header children with the spec 3.1 mobile menu: when the header
 * holds a NAV, a checkbox + hamburger label precede it. Desktop
 * CSS always shows the nav; mobile CSS hides it until the box is
 * checked. The pill CTA stays in the header row beside the button.
 * `wrapChild` post-processes each child's HTML (spec 3.11
 * EFFECT REVEAL stagger); for the NAV composite it wraps the
 * <nav> element itself.
 */
function renderHeaderChildren(node, inForm, ctx, wrapChild) {
    const renderChild = (c) => {
        if (c.kind === "Effect")
            return "";
        const html = renderNode(c, inForm, ctx, false);
        return wrapChild ? wrapChild(c, html) : html;
    };
    ctx.headerDepth = (ctx.headerDepth ?? 0) + 1;
    try {
        return node.children.map(renderChild).join("");
    }
    finally {
        ctx.headerDepth -= 1;
    }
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
const SOCIAL_SVG = {
    facebook: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.3 0-1.1-.1-2-.1-2 0-3.4 1.2-3.4 3.5V11H8.5v3H11v7h2.5z"/></svg>',
    instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 3c.4 2 1.8 3.6 3.9 3.9v3c-1.5 0-2.9-.5-3.9-1.3v6.6c0 3.4-2.4 5.8-5.6 5.8A5.5 5.5 0 0 1 5.5 15c0-3.2 2.6-5.7 5.9-5.5v3.1c-1.5-.3-2.8.8-2.8 2.4 0 1.4 1.1 2.5 2.4 2.5 1.5 0 2.5-1.1 2.5-2.9V3h3.1z"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.2z"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.5 2.9.7a2 2 0 0 1 1.6 1.9z"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
    'map-pin': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1z"/></svg>',
    // Google "G" (reviews plugin): the official four-colour mark as
    // inline SVG — no external request, no image file to host.
    google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.6 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>',
};
function socialIconHtml(icon, size) {
    if (!icon)
        return "";
    const key = icon.trim().toLowerCase();
    const svg = SOCIAL_SVG[key];
    if (!svg)
        return "";
    const sz = size && isSafeCssValue(size) ? size.trim() : "22px";
    return `<span class="k-soc" style="width:${escapeAttr(sz)};height:${escapeAttr(sz)}" aria-hidden="true">${svg}</span>`;
}
function renderNode(node, inForm, ctx, flow = false) {
    switch (node.kind) {
        case "Leaf": {
            if (node.tag === "CODE") {
                const body = node.highlight ? highlightKelik(node.text) : escapeHtml(node.text);
                const codeProps = node.props ?? [];
                const codeStyle = instanceStyle(codeProps, node.tag);
                const codeClass = classAttr(node, codeProps, ctx);
                if (node.codeTitle !== undefined) {
                    const winClass = classAttr(node, codeProps, ctx, ["codewin"]);
                    return `<div${winClass}${codeStyle}${ixAttrs(codeProps, ctx)}><div class="codebar"><span class="cdot" aria-hidden="true"></span><span class="cdot" aria-hidden="true"></span><span class="cdot" aria-hidden="true"></span><span class="codetitle">${escapeHtml(node.codeTitle)}</span></div><pre><code>${body}</code></pre></div>`;
                }
                return `<pre${codeClass}${codeStyle}${ixAttrs(codeProps, ctx)}><code>${body}</code></pre>`;
            }
            const tag = LEAF_TAGS[node.tag];
            // Spec 3.7 heading style overrides: CLASS + SIZE/WEIGHT/…
            // render as class + inline style so an accessible heading
            // level can keep its visual size.
            const leafProps = node.props ?? [];
            const leafStyle = instanceStyle(leafProps, node.tag);
            const leafClass = classAttr(node, leafProps, ctx);
            return `<${tag}${leafClass}${leafStyle}${ixAttrs(leafProps, ctx)}>${accentHtml(node)}</${tag}>`;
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
                const slides = node.children.filter((c) => c.kind === "Slide" || (c.kind === "Container" && (c.tag === "DIV" || c.tag === "SECTION")));
                const bindChildren = node.children.filter((c) => c.kind === "Bind");
                const heightRaw = propString(props, "HEIGHT") ?? ruleProp(ctx, "CAROUSEL", "HEIGHT") ?? "380px";
                const height = isSafeCssValue(heightRaw) ? heightRaw.trim() : "380px";
                const pvRaw = propString(props, "VISIBLE") ?? ruleProp(ctx, "CAROUSEL", "VISIBLE") ?? "1";
                const pv = Math.min(4, Math.max(1, parseInt(pvRaw, 10) || 1));
                const structured = slides.some((s) => s.kind === "Slide" && propString(s.props, "NAME") !== undefined);
                // BIND rows become slides after any static slides (reviews plugin:
                // one review card per data row). The snapshot is baked in
                // exactly like renderBind; an empty table shows its EMPTY
                // note as a single slide so the section never looks broken.
                const bindSlideHtml = [];
                for (const bind of bindChildren) {
                    const binding = ctx.liveBindings.get(bind);
                    if (binding === undefined || binding.snapshot.length === 0) {
                        const emptyHtml = bind.fallback !== undefined && bind.fallback.length > 0
                            ? bind.fallback.map((child) => renderNode(child, false, ctx, false)).join("")
                            : `<p class="k-bind-empty">${escapeHtml(binding?.emptyText ?? "Nothing here yet.")}</p>`;
                        bindSlideHtml.push(`<div class="car-slide">${emptyHtml}</div>`);
                    }
                    else {
                        for (const row of binding.snapshot) {
                            const rowHtml = substituteTemplate(bind.template, row)
                                .map((child) => renderNode(child, false, ctx, false))
                                .join("");
                            bindSlideHtml.push(`<div class="car-slide">${rowHtml}</div>`);
                        }
                    }
                }
                const slideCount = slides.length + bindSlideHtml.length;
                const figures = slides
                    .map((slide, slideIndex) => {
                    if (slide.kind === "Container") {
                        return `<div class="car-slide">${renderNode(slide, inForm, ctx, false)}</div>`;
                    }
                    const slideProps = slide.props;
                    const src = safeUrl(propString(slideProps, "SOURCE") ?? "");
                    const alt = propString(slideProps, "ALT") ?? "";
                    const caption = propString(slideProps, "CAPTION") ?? "";
                    const di = caption.indexOf(" — ");
                    let captionHtml = caption
                        ? di >= 0
                            ? `<figcaption><strong>${escapeHtml(caption.slice(0, di))}</strong>${escapeHtml(caption.slice(di))}</figcaption>`
                            : `<figcaption>${escapeHtml(caption)}</figcaption>`
                        : "";
                    if (structured) {
                        const nm = propString(slideProps, "NAME") ?? "";
                        const rs = propString(slideProps, "RESULT") ?? "";
                        const dt = propString(slideProps, "DATE") ?? "";
                        const tg = propString(slideProps, "TAG") ?? "";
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
                    .join("") + bindSlideHtml.join("");
                const dots = Array.from({ length: slideCount })
                    .map((_s, i) => `<button type="button" class="car-dot${i === 0 ? " active" : ""}" data-i="${i}" aria-label="Slide ${i + 1}"></button>`)
                    .join("");
                // HEIGHT sizes the slide images, not the carousel box:
                // on the container it clips captions/controls into the
                // next section.
                const extra = (style ? style.slice(8, -1) : "")
                    .split(";")
                    .filter((d) => d && !d.startsWith("height:"))
                    .join(";");
                const combined = ` style="--pv:${pv}${extra ? `;${extra}` : ""}"`;
                // Spec 3.11 PEEK: finite peek carousel — the next slide
                // peeks from the edge and arrows disable at the ends.
                const peek = propTruthy(props, "PEEK");
                const peekAttrs = peek ? ` data-kelik-peek="1" data-wrap="0"` : "";
                // CONTROLS "overlay": arrows + dots over the slides
                // (absolute, see css.ts); default "below" keeps the row.
                const overlayControls = (propString(props, "CONTROLS") ?? ruleProp(ctx, "CAROUSEL", "CONTROLS") ?? "")
                    .trim()
                    .toLowerCase() === "overlay";
                const controlsAttrs = overlayControls ? ` data-kelik-controls="overlay"` : "";
                const carClasses = [
                    "car",
                    ...(peek ? ["car-peek"] : []),
                    ...(overlayControls ? ["car-overlay"] : []),
                ];
                return `<div${classAttr(node, props, ctx, carClasses)} data-car${peekAttrs}${controlsAttrs}${combined}${ix}><div class="car-track">${figures}</div><div class="car-ctl"><button type="button" class="car-prev" aria-label="Previous slides"><span aria-hidden="true">‹</span></button><div class="car-dots">${dots}</div><button type="button" class="car-next" aria-label="Next slides"><span aria-hidden="true">›</span></button></div></div>`;
            }
            if (node.tag === "MAIN") {
                // Spec 3.6: MAIN is the skip-to-content target.
                const mainId = propString(props, "ID") ? "" : ` id="k-main" tabindex="-1"`;
                ctx.mainDone = true;
                return `<main${style}${ix}${mainId}>${renderFlow(node.children, inForm, ctx)}</main>`;
            }
            if (node.tag === "CALLBAR") {
                const inner = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
                return `<nav${classAttr(node, props, ctx, ["callbar"])} aria-label="Quick contact"${style}${ix}>${inner}</nav>`;
            }
            if (node.tag === "SIDEBAR") {
                ctx.toggle = (ctx.toggle ?? 0) + 1;
                const id = `k-sb-${ctx.toggle}`;
                const inner = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
                return `<aside${style}${ix}><input type="checkbox" id="${id}" class="k-tgl"><label for="${id}" class="k-sb-b" aria-label="Chapters"><span aria-hidden="true">Chapters ▾</span></label><div class="sb-links">${inner}</div></aside>`;
            }
            if (node.tag === "NAV" && propTruthy(props, "MEGA")) {
                return renderMegaNav(node, inForm, ctx);
            }
            if (node.tag === "NAV" && (ctx.headerDepth ?? 0) > 0 && !ctx.headerNavDone) {
                ctx.headerNavDone = true;
                // Header NAV at any depth (Header Builder puts it in
                // COLUMNS/DIV) gets the mobile hamburger toggle.
                ctx.toggle = (ctx.toggle ?? 0) + 1;
                const id = `k-mnav-${ctx.toggle}`;
                const navAria = propString(props, "ARIA");
                const links = node.children.map((x) => renderNode(x, inForm, ctx, false)).join("");
                return `<input type="checkbox" id="${id}" class="k-tgl"><label for="${id}" class="k-mnav-b" aria-label="Menu">${BURGER_SVG}</label><nav class="k-mnav"${navAria ? ` aria-label="${escapeAttr(navAria)}"` : ""}${style}${ix}>${links}</nav>`;
            }
            const tag = CONTAINER_TAGS[node.tag];
            const bg = bgImageProps(ctx, node.tag, props);
            const hasBg = bg !== null ||
                propString(props, "BACKGROUND") !== undefined ||
                ruleProp(ctx, node.tag, "BACKGROUND") !== undefined;
            const isBandTag = node.tag === "HEADER" || node.tag === "SECTION" || node.tag === "FOOTER";
            // FULLBLEED "true": viewport-width section breaking out of
            // the content column; inner stays in .wrap unless PADDING "0".
            const fullbleed = node.tag === "SECTION" && isFullbleed(props, ctx);
            const fbOpen = fullbleed && paddingIsZero(props, ctx, node.tag);
            const fbClass = fullbleed ? ["band", "k-fullbleed"] : [];
            const fbAttrs = fullbleed ? ` data-kelik-fullbleed="1"` : "";
            const wrapInner = (html) => fullbleed
                ? `<div class="wrap${fbOpen ? " k-fullbleed-open" : ""}">${html}</div>`
                : html;
            // Effects (spec 3.11): decorative layers behind content.
            const fxr = fxRender(node, bg !== null, ctx);
            const bgImgClass = fxr.bgParallax ? "k-bg k-fx-layer" : "k-bg";
            if (flow && isBandTag) {
                // Full-bleed band (spec 3.0): the element spans the
                // viewport; its content sits in the .wrap column.
                const bandSplit = node.tag === "SECTION" &&
                    (propTruthy(props, "SPLIT") || (propString(props, "STICKY") ?? "").trim().toLowerCase() === "split");
                const structural = [hasBg || fullbleed ? "band" : "", fullbleed ? "k-fullbleed" : "", bg ? "k-bgsec" : "", fxr.host ? "k-fx-host" : "", bandSplit ? "k-split" : ""].filter(Boolean);
                const bgLayer = bg
                    ? `<img class="${bgImgClass}" src="${escapeAttr(bg.src)}" alt="${escapeAttr(bg.alt)}"${srcsetAttrs(ctx, bg.src)}>${bg.overlay ? `<span class="k-ov" style="background:${escapeAttr(bg.overlay)}"></span>` : ""}`
                    : "";
                const bandChildren = node.children.filter((c) => c.kind !== "Effect");
                const inner = bandSplit && bandChildren.length >= 2
                    ? `<div class="k-split-grid"><div class="k-split-sticky">${fxr.child(bandChildren[0], renderNode(bandChildren[0], inForm, ctx, false))}</div><div class="k-split-flow">${bandChildren
                        .slice(1)
                        .map((c) => fxr.child(c, renderNode(c, inForm, ctx, false)))
                        .join("")}</div></div>`
                    : renderHeaderChildren(node, inForm, ctx, fxr.child);
                const mapQ = propString(props, "MAPADDRESS");
                const mapHtml = mapQ ? `<div class="k-map"><iframe title="Map" loading="lazy" src="https://www.google.com/maps?q=${encodeURIComponent(mapQ)}&output=embed"></iframe></div>` : "";
                return `<${tag}${classAttr(node, props, ctx, structural)}${style}${ix}${fxr.attrs}${fbAttrs}${bandSplit ? ` data-kelik-split="1"` : ""}>${fxr.layers}${bgLayer}<div class="wrap${fbOpen ? " k-fullbleed-open" : ""}">${inner}${mapHtml}</div></${tag}>`;
            }
            // Spec 3.11 sticky-split: first element sticks, rest scroll.
            const splitOn = node.tag === "SECTION" &&
                (propTruthy(props, "SPLIT") || (propString(props, "STICKY") ?? "").trim().toLowerCase() === "split");
            const elementChildren = node.children.filter((c) => c.kind !== "Effect");
            const inner = node.tag === "HEADER"
                ? renderHeaderChildren(node, inForm, ctx, fxr.child)
                : splitOn && elementChildren.length >= 2
                    ? `<div class="k-split-grid"><div class="k-split-sticky">${fxr.child(elementChildren[0], renderNode(elementChildren[0], inForm, ctx, false))}</div><div class="k-split-flow">${elementChildren
                        .slice(1)
                        .map((c) => fxr.child(c, renderNode(c, inForm, ctx, false)))
                        .join("")}</div></div>`
                    : node.children
                        .map((c) => (c.kind === "Effect" ? "" : fxr.child(c, renderNode(c, inForm, ctx, false))))
                        .join("");
            const splitAttrs = splitOn ? ` data-kelik-split="1"` : "";
            const splitClass = splitOn ? ["k-split"] : [];
            // Spec 3.11 hover-reveal cards + card click actions.
            const hoverOn = propTruthy(props, "HOVERREVEAL");
            const overlayOn = propTruthy(props, "CARDOVERLAY");
            const hoverAttrs = hoverOn ? ` data-kelik-hover="1" tabindex="0"` : "";
            const hoverClass = [
                ...(hoverOn ? ["k-hovercard"] : []),
                ...(overlayOn ? ["k-hover-overlay"] : []),
            ];
            const clickAttrs = node.tag === "DIV" ? cardClickAttrs(props) : "";
            if (bg) {
                const bgLayer = `<img class="${bgImgClass}" src="${escapeAttr(bg.src)}" alt="${escapeAttr(bg.alt)}"${srcsetAttrs(ctx, bg.src)}>${bg.overlay ? `<span class="k-ov" style="background:${escapeAttr(bg.overlay)}"></span>` : ""}`;
                return `<${tag}${classAttr(node, props, ctx, [...(fxr.host ? ["k-bgsec", "k-fx-host"] : ["k-bgsec"]), ...fbClass, ...splitClass, ...hoverClass])}${style}${ix}${fxr.attrs}${fbAttrs}${splitAttrs}${hoverAttrs}${clickAttrs}>${fxr.layers}${bgLayer}<div style="position:relative">${wrapInner(inner)}</div></${tag}>`;
            }
            if (fxr.host) {
                return `<${tag}${classAttr(node, props, ctx, ["k-fx-host", ...fbClass, ...splitClass, ...hoverClass])}${style}${ix}${fxr.attrs}${fbAttrs}${splitAttrs}${hoverAttrs}${clickAttrs}>${fxr.layers}<div style="position:relative">${wrapInner(inner)}</div></${tag}>`;
            }
            // Anchored children (hero card) need a positioned parent.
            const hasAnchor = node.children.some((c) => "props" in c && propString(c.props ?? [], "ANCHOR") !== undefined);
            const finalStyle = hasAnchor
                ? style
                    ? ` style="${escapeAttr(`${style.slice(8, -1)};position:relative`)}"`
                    : ` style="position:relative"`
                : style;
            return `<${tag}${classAttr(node, props, ctx, [...fbClass, ...splitClass, ...hoverClass])}${finalStyle}${ix}${fxr.attrs}${fbAttrs}${splitAttrs}${hoverAttrs}${clickAttrs}>${wrapInner(inner)}</${tag}>`;
        }
        case "Form": {
            const title = node.title ? `<h2>${escapeHtml(node.title)}</h2>` : "";
            const prevFormCols = ctx.formCols;
            ctx.formCols = (propString(node.props ?? [], "COLUMNS") ?? "").trim() === "2" ? 2 : 1;
            // Spec 3.11 wizard: STEP fieldsets with a progress line and
            // prev/next buttons (hidden without JS — the no-JS form is
            // one long form with every step visible).
            const wizard = propTruthy(node.props ?? [], "STEPS");
            let inner;
            if (wizard) {
                const steps = node.children.filter((c) => c.kind === "FormStep");
                const others = node.children.filter((c) => c.kind !== "FormStep");
                const total = steps.length;
                const fieldsets = steps
                    .map((step, i) => {
                    const stepInner = step.kind === "FormStep"
                        ? step.children.map((c) => renderNode(c, true, ctx, false)).join("")
                        : "";
                    const label = step.kind === "FormStep" ? step.label : "";
                    return `<fieldset class="k-step" data-step="${i}"><legend>${escapeHtml(label)}</legend>${stepInner}</fieldset>`;
                })
                    .join("");
                const othersHtml = others.map((c) => renderNode(c, true, ctx, false)).join("");
                const nextLabel = propString(node.props ?? [], "NEXTLABEL") ?? "Next";
                const prevLabel = propString(node.props ?? [], "PREVLABEL") ?? "Previous";
                inner =
                    `<p class="k-wiz-progress" data-kelik-wiz-progress>Step 1 of ${total}</p>` +
                        `<div class="k-wiz-bar" aria-hidden="true"><span style="width:${total > 0 ? Math.round(100 / total) : 100}%"></span></div>` +
                        fieldsets +
                        othersHtml +
                        `<div class="k-wiz-nav"><button type="button" class="k-wiz-prev">${escapeHtml(prevLabel)}</button><button type="button" class="k-wiz-next">${escapeHtml(nextLabel)}</button></div>`;
            }
            else {
                inner = node.children.map((c) => renderNode(c, true, ctx, false)).join("");
            }
            ctx.formCols = prevFormCols;
            ctx.formCount = (ctx.formCount ?? 0) + 1;
            const formId = ctx.formCount === 1 ? "contact" : `contact-${ctx.formCount}`;
            // Spec 3.5 delivery: real POST endpoint, honeypot, status
            // region. Native method/action keep no-JS submission working
            // (Web3Forms accepts form-encoded posts); the runtime
            // intercepts and POSTs JSON when JavaScript is available.
            const config = formConfig(node);
            const genName = ctx.genClasses?.get(node)?.name;
            let attrs = ` class="kelik-form${genName ? ` ${genName}` : ""}" id="${formId}" data-kelik-form` + displayAttrs(node.props ?? []);
            if (propTruthy(node.props ?? [], "STEPS"))
                attrs += ` data-kelik-wizard="1"`;
            if (config.taintMode) {
                // Spec 3.10 routed delivery is performed by the runtime
                // (per-destination field subsets); there is no native
                // action, because a native post would send every field to
                // one endpoint and break the routing the compiler checked.
                const first = config.destinations[0]?.endpoint ?? config.endpoint;
                attrs += ` method="post"`;
                if (first)
                    attrs += ` data-endpoint="${escapeAttr(first)}"`;
                const dstAttr = destinationsAttr(config);
                if (dstAttr)
                    attrs += ` data-destinations="${escapeAttr(dstAttr)}"`;
            }
            else if (config.endpoint) {
                attrs += ` method="post" action="${escapeAttr(config.endpoint)}" data-endpoint="${escapeAttr(config.endpoint)}"`;
            }
            attrs += ` data-configured="${config.configured ? "1" : "0"}"`;
            if (config.key)
                attrs += ` data-key="${escapeAttr(config.key)}"`;
            if (config.subject)
                attrs += ` data-subject="${escapeAttr(config.subject)}"`;
            attrs += ` data-success="${escapeAttr(config.success)}" data-error="${escapeAttr(config.error)}"`;
            attrs += customAttrs(node.props ?? []);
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
        case "Bind":
            return renderBind(node, ctx);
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
        case "LiveContent":
            return renderLiveContent(node, ctx);
        case "Counter":
            return renderCounter(node, ctx);
        case "Steps":
            return renderSteps(node, inForm, ctx);
        case "Mosaic":
            return renderMosaic(node, ctx);
        case "Shop":
            return renderShopHtml(shopConfigFromNode(node));
        case "Custom":
            return renderCustom(node);
        case "Agent":
            return renderAgent(node);
        case "Consent":
            return renderConsent(node, inForm, ctx);
        case "BackToTop":
            return renderBackToTop(node, ctx);
        case "FormStep": {
            // Outside a wizard form (semantic KL3113 upstream): render
            // the children plainly so codegen never drops content.
            return node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
        }
        case "Include":
        case "Slot":
        case "Pages":
            // Expansion removes these before codegen (KL3038/KL3039 upstream).
            return "";
        case "Effect":
            // Spec 3.11: effects render as their host container's
            // decorative layers (see fxRender), never as content.
            return "";
        default:
            // Interaction constructs (audit milestone) render nothing
            // until that milestone wires their HTML; prop blocks render here.
            if (node.kind === "Image" ||
                node.kind === "Link" ||
                node.kind === "Button" ||
                node.kind === "Input" ||
                node.kind === "Video" ||
                node.kind === "Slide" ||
                node.kind === "Audio") {
                return renderPropBlock(node, inForm, ctx);
            }
            return "";
    }
}
/**
 * MEGA nav (spec 3.11): a Menu button opening a full-screen
 * overlay (columns + a featured card). Without JavaScript the
 * overlay is a normal visible nav (CSS gates the overlay state
 * on .k-js); the runtime adds Esc, focus trap and focus return.
 * Visible-text order: "Menu", "Close menu", then the columns —
 * matching astVisibleTokens.
 */
function renderMegaNav(node, inForm, ctx) {
    const props = node.props ?? [];
    const navAria = propString(props, "ARIA");
    const style = instanceStyle(props, "NAV");
    const columns = [];
    let loose = "";
    for (const child of node.children) {
        if (child.kind === "Effect")
            continue;
        if (child.kind === "Container" && child.tag === "DIV") {
            const featured = propTruthy(child.props ?? [], "FEATURED");
            const inner = child.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
            columns.push(`<div class="${featured ? "k-mega-featured" : "k-mega-col"}">${inner}</div>`);
        }
        else {
            loose += renderNode(child, inForm, ctx, false);
        }
    }
    if (loose)
        columns.unshift(`<div class="k-mega-col">${loose}</div>`);
    return (`<button type="button" class="k-mega-open" data-kelik-mega-open aria-expanded="false">Menu</button>` +
        `<nav class="k-mega" data-kelik-mega${navAria ? ` aria-label="${escapeAttr(navAria)}"` : ""}${style}>` +
        `<button type="button" class="k-mega-close" data-kelik-mega-close>Close menu</button>` +
        `<div class="k-mega-grid">${columns.join("")}</div></nav>`);
}
/** COUNTER (spec 3.11): final value in HTML; runtime counts up on view. */
function renderCounter(node, ctx) {
    const decimals = counterDecimals(node);
    const finalText = counterFinalText(node.value, decimals);
    const prefix = propString(node.props, "PREFIX") ?? "";
    const suffix = propString(node.props, "SUFFIX") ?? "";
    const label = propString(node.props, "LABEL") ?? "";
    const duration = propString(node.props, "DURATION") ?? "1600";
    const style = instanceStyle(node.props, "COUNTER");
    return (`<div${classAttr(node, node.props, ctx, ["k-counter"])} data-kelik-counter data-value="${escapeAttr(node.value)}" data-decimals="${decimals}" data-prefix="${escapeAttr(prefix)}" data-suffix="${escapeAttr(suffix)}" data-duration="${escapeAttr(duration)}"${style}${ixAttrs(node.props, ctx)}>` +
        `<p class="k-counter-num">${escapeHtml(prefix + finalText + suffix)}</p>` +
        (label ? `<p class="k-counter-label">${escapeHtml(label)}</p>` : "") +
        `</div>`);
}
/** STEPS (spec 3.11): numbered process steps; numbers are CSS counters. */
function renderSteps(node, inForm, ctx) {
    const style = instanceStyle(node.props, "STEPS");
    const items = node.items
        .map((item) => {
        const inner = item.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
        return `<li><div><h3>${escapeHtml(item.title)}</h3>${inner}</div></li>`;
    })
        .join("");
    return `<ol${classAttr(node, node.props, ctx, ["k-steps"])} data-kelik-steps${style}${ixAttrs(node.props, ctx)}>${items}</ol>`;
}
/** MOSAIC (spec 3.11): asymmetric image grid with overlay captions. */
function renderMosaic(node, ctx) {
    const style = instanceStyle(node.props, "MOSAIC");
    const tiles = node.tiles
        .map((tile) => {
        const src = safeUrl(propString(tile.props, "SOURCE") ?? propString(tile.props, "SRC") ?? "");
        const alt = propString(tile.props, "ALT") ?? "";
        const caption = propString(tile.props, "CAPTION") ?? "";
        ctx.imgCount = (ctx.imgCount ?? 0) + 1;
        const eager = ctx.imgCount === 1;
        return (`<figure class="k-tile"><img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="${eager ? "eager" : "lazy"}" decoding="${eager ? "sync" : "async"}"${srcsetAttrs(ctx, src)}>` +
            (caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : "") +
            `</figure>`);
    })
        .join("");
    return `<div${classAttr(node, node.props, ctx, ["k-mosaic"])} data-kelik-mosaic${style}${ixAttrs(node.props, ctx)}>${tiles}</div>`;
}
/**
 * CONSENT (spec 3.11): cookie banner. Visible without JS; the
 * runtime hides it when a stored choice exists and only loads
 * analytics after Accept (see integrations.analyticsScript).
 */
function renderConsent(node, inForm, ctx) {
    const text = propString(node.props, "TEXT") ??
        "We use cookies to improve this website and measure visits. You can accept or refuse analytics cookies.";
    const accept = propString(node.props, "ACCEPT") ?? "Accept";
    const refuse = propString(node.props, "REFUSE") ?? "Refuse";
    const privacy = propString(node.props, "PRIVACYURL");
    const style = instanceStyle(node.props, "CONSENT");
    const inner = node.children.map((c) => renderNode(c, inForm, ctx, false)).join("");
    return (`<aside${classAttr(node, node.props, ctx, ["k-consent"])} data-kelik-consent role="region" aria-label="Cookie consent"${style}${ixAttrs(node.props, ctx)}>` +
        `<p>${escapeHtml(text)}</p>${inner}` +
        `<div class="k-consent-btns"><button type="button" data-kelik-consent-accept>${escapeHtml(accept)}</button>` +
        `<button type="button" data-kelik-consent-refuse>${escapeHtml(refuse)}</button>` +
        (privacy ? `<a href="${escapeAttr(safeUrl(privacy))}">Privacy policy</a>` : "") +
        `</div></aside>`);
}
/** BACKTOTOP (spec 3.11): anchor to #top; runtime reveals it after scrolling. */
function renderBackToTop(node, ctx) {
    const label = propString(node.props, "LABEL") ?? "Back to top";
    const style = instanceStyle(node.props, "BACKTOTOP");
    return `<a href="#top"${classAttr(node, node.props, ctx, ["k-top"])} data-kelik-top${style}${ixAttrs(node.props, ctx)}>${escapeHtml(label)}</a>`;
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
    // Spec 3.11 AUTO: auto-advancing tabs with a progress line
    // (pauses on hover/focus/manual select/reduced-motion).
    const autoRaw = propString(node.props, "AUTO");
    const autoMs = autoRaw !== undefined && /^\d+$/.test(autoRaw.trim()) ? autoRaw.trim() : null;
    const autoAttrs = autoMs ? ` data-auto="${escapeAttr(autoMs)}"` : "";
    const progress = autoMs ? `<div class="k-tab-progress" aria-hidden="true"><span></span></div>` : "";
    return `<div data-kelik-tabs id="${escapeAttr(id)}"${autoAttrs}${style}${ixAttrs(node.props.filter((p) => p.name.toUpperCase() !== "ID"), ctx)}><div class="k-tablist" role="tablist">${tabButtons}</div>${progress}${panels}</div>`;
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
        `<button type="button" class="k-pg-download">Download .kelik</button>` +
        `<button type="button" class="k-pg-share">Copy share link</button></div>` +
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
    // Spec 3.11 no-JS fallback: without JavaScript the dialog
    // content shows inline instead of staying unreachable.
    ctx.modalCount = (ctx.modalCount ?? 0) + 1;
    // A display-gated popup must not leak inline to no-JS
    // visitors whose condition cannot be checked, so the
    // fallback style skips gated dialogs.
    const noscript = ctx.modalCount === 1
        ? `<noscript><style>dialog[data-kelik-modal]:not([data-kelik-display]){display:block;position:static;max-width:100%;box-shadow:none}</style></noscript>`
        : "";
    const popup = popupAttrValue(node.props);
    const popupAttr = popup === null ? "" : ` data-kelik-popup="${escapeAttr(popup)}"`;
    return (noscript +
        `<dialog data-kelik-modal id="${escapeAttr(node.id)}" aria-label="${escapeAttr(title)}"${style}${displayAttrs(node.props, false)}${popupAttr}>` +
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
 * LIVECONTENT (3.20.24): static snapshot article carrying the
 * data-kelik-live-content hook the Live API runtime fills from
 * the owner's database. Empty snapshot fields render hidden so
 * live values can appear without a rebuild; the runtime unhides
 * a field when it fills it.
 */
function renderLiveContent(node, ctx) {
    const title = propString(node.props, "TITLE") ?? "";
    const excerpt = propString(node.props, "EXCERPT") ?? "";
    const body = propString(node.props, "BODY") ?? "";
    const photo = propString(node.props, "PHOTO") ?? "";
    const alt = propString(node.props, "ALT") ?? title;
    const style = instanceStyle(node.props, "LIVECONTENT");
    const img = photo
        ? `<img data-kelik-field="photo" src="${escapeAttr(photo)}" alt="${escapeAttr(alt)}">`
        : `<img data-kelik-field="photo" alt="${escapeAttr(alt)}" hidden>`;
    return (`<article${classAttr(node, node.props, ctx, ["k-live-content"])} data-kelik-live-content="${escapeAttr(node.slug)}"${style}${ixAttrs(node.props, ctx)}>` +
        `<h2 data-kelik-field="title">${escapeHtml(title)}</h2>` +
        `<p data-kelik-field="excerpt"${excerpt ? "" : " hidden"}>${escapeHtml(excerpt)}</p>` +
        `<div data-kelik-field="body"${body ? "" : " hidden"}>${escapeHtml(body)}</div>` +
        img +
        `</article>`);
}
/**
 * CUSTOM custom-code block: a sandboxed iframe whose srcdoc is the
 * author's verbatim code, attribute-escaped. sandbox="allow-scripts"
 * ONLY — never allow-same-origin — so the code runs in an opaque
 * origin and cannot reach the parent page, its DOM, cookies or
 * storage. TITLE is the iframe's accessible name; the fallback text
 * is the block's one visible/mirror token (the code's own rendered
 * text is unverified and outside the proof token stream).
 */
function renderCustom(node) {
    const height = customHeight(node);
    return (`<iframe data-kelik-custom="${escapeAttr(node.name)}" title="${escapeAttr(customTitle(node))}" ` +
        `sandbox="allow-scripts" srcdoc="${escapeAttr(node.code)}" ` +
        `style="display:block;width:100%;height:${height};border:0" loading="lazy">` +
        `${escapeHtml(customFallbackLabel(node))}</iframe>`);
}
/**
 * AGENT task card: labelled goal + machine-readable task record.
 * Nothing runs from the web page; the visitor's own Kelik agent
 * (desktop/CLI, their model, their confirmation) runs the task
 * under exactly the declared tools/steps.
 */
function renderAgent(node) {
    const task = agentTaskFromProps(node.name, node.props);
    const record = JSON.stringify(task).replace(/</g, "\\u003c");
    return (`<section data-kelik-agent="${escapeAttr(task.name)}" aria-label="${escapeAttr(task.label)}" ` +
        `style="border:1px solid #d0d7e3;border-radius:12px;padding:16px;margin:16px 0">` +
        `<p style="margin:0">${escapeHtml(agentVisibleLabel(task))}</p>` +
        `<script type="application/json" data-kelik-agent-task="${escapeAttr(task.name)}">${record}</script>` +
        `</section>`);
}
/**
 * Visible-text tokens of the page from the AST side, mirroring
 * renderNode's semantics exactly (same fallbacks, same table
 * handling), for the proof record's mirror-equivalence hash.
 */
export function astVisibleTokens(ast, registry, badgeText, live) {
    const tokens = [];
    const liveByNode = new Map((ast.page ? queryBindings(ast.page, extractDataSchema(ast.page), live?.config, live?.snapshots) : []).map((b) => [b.node, b]));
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
                // Video hero poster (spec 3.11) sits inside the aria-hidden
                // decorative layer, so its alt is not a visible token
                // (verify's extractor skips aria-hidden subtrees).
                // Mega nav (spec 3.11): "Menu", "Close menu", then the
                // columns (loose links first, then DIV columns in order).
                if (node.tag === "NAV" && propTruthy(props, "MEGA")) {
                    tokens.push("Menu");
                    tokens.push("Close menu");
                    const loose = node.children.filter((c) => !(c.kind === "Container" && c.tag === "DIV"));
                    for (const child of loose)
                        walk(child);
                    for (const child of node.children) {
                        if (child.kind === "Container" && child.tag === "DIV")
                            walk(child);
                    }
                    return;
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
            case "Form": {
                if (node.title)
                    tokens.push(node.title);
                if (propTruthy(node.props ?? [], "STEPS")) {
                    const steps = node.children.filter((c) => c.kind === "FormStep");
                    tokens.push(`Step 1 of ${steps.length}`);
                    for (const child of node.children)
                        walk(child);
                    tokens.push(propString(node.props ?? [], "PREVLABEL") ?? "Previous");
                    tokens.push(propString(node.props ?? [], "NEXTLABEL") ?? "Next");
                }
                else {
                    for (const child of node.children)
                        walk(child);
                }
                return;
            }
            case "FormStep":
                tokens.push(node.label);
                for (const child of node.children)
                    walk(child);
                return;
            case "Counter": {
                const decimals = counterDecimals(node);
                tokens.push(`${propString(node.props, "PREFIX") ?? ""}${counterFinalText(node.value, decimals)}${propString(node.props, "SUFFIX") ?? ""}`);
                const label = propString(node.props, "LABEL");
                if (label)
                    tokens.push(label);
                return;
            }
            case "Steps":
                for (const item of node.items) {
                    tokens.push(item.title);
                    for (const child of item.children)
                        walk(child);
                }
                return;
            case "Mosaic":
                for (const tile of node.tiles) {
                    tokens.push(propString(tile.props, "ALT") ?? "");
                    const caption = propString(tile.props, "CAPTION");
                    if (caption)
                        tokens.push(caption);
                }
                return;
            case "Consent": {
                tokens.push(propString(node.props, "TEXT") ??
                    "We use cookies to improve this website and measure visits. You can accept or refuse analytics cookies.");
                for (const child of node.children)
                    walk(child);
                tokens.push(propString(node.props, "ACCEPT") ?? "Accept");
                tokens.push(propString(node.props, "REFUSE") ?? "Refuse");
                if (propString(node.props, "PRIVACYURL"))
                    tokens.push("Privacy policy");
                return;
            }
            case "BackToTop":
                tokens.push(propString(node.props, "LABEL") ?? "Back to top");
                return;
            case "Shop":
                tokens.push(...shopVisibleTokens(shopConfigFromNode(node)));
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
                // ICONONLY social links render the icon + aria-label only:
                // the label is not visible text (mirror honesty).
                tokens.push(propTruthy(node.props, "ICONONLY")
                    ? ""
                    : (propString(node.props, "TEXT") ?? node.text ?? propString(node.props, "URL") ?? "Link"));
                return;
            case "Button":
                tokens.push(propTruthy(node.props, "ICONONLY")
                    ? ""
                    : (propString(node.props, "TEXT") ?? node.text ?? "Button"));
                return;
            case "Input": {
                // Visible label, matching the renderer: LABEL prop, else
                // the humanised NAME (the raw submission key never shows).
                const inputName = propString(node.props, "NAME") ?? "field";
                tokens.push(propString(node.props, "LABEL") ??
                    inputName.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase()));
                // A SELECT's prompt + options are body text (mirrors the
                // canvas scene-token rule). PILLS options are body text too.
                const inputType = (propString(node.props, "TYPE") ?? "").trim().toUpperCase();
                if (inputType === "SELECT" || inputType === "PILLS") {
                    if (inputType === "SELECT") {
                        const ph = propString(node.props, "PLACEHOLDER");
                        if (ph)
                            tokens.push(ph);
                    }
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
                // Spec 3.11 lightbox: poster <img alt=""> token, then the
                // link + dialog close body text.
                if (propTruthy(node.props, "LIGHTBOX")) {
                    if (propString(node.props, "POSTER"))
                        tokens.push("");
                    tokens.push(`Play video: ${propString(node.props, "TITLE") ?? "Video"}`);
                    tokens.push("Close");
                }
                return;
            case "DataTable":
            case "DataForm":
            case "DataStats": {
                const tables = dataSchemaByName(ast.page ? extractDataSchema(ast.page) : []);
                tokens.push(...dataViewLabels(node, tables.get(node.table)));
                return;
            }
            case "Bind": {
                // Spec 3.12: visible tokens are the snapshot rows rendered
                // through the template — exactly what the body carries.
                const binding = liveByNode.get(node);
                if (binding !== undefined) {
                    if (binding.snapshot.length === 0) {
                        if (node.fallback !== undefined && node.fallback.length > 0) {
                            for (const child of node.fallback)
                                walk(child);
                        }
                        else {
                            tokens.push(binding.emptyText);
                        }
                    }
                    else {
                        for (const row of binding.snapshot) {
                            for (const child of substituteTemplate(node.template, row))
                                walk(child);
                        }
                    }
                }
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
                tokens.push("Copy share link");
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
            case "LiveContent": {
                const title = propString(node.props, "TITLE") ?? "";
                if (title)
                    tokens.push(title);
                const excerpt = propString(node.props, "EXCERPT") ?? "";
                if (excerpt)
                    tokens.push(excerpt);
                const body = propString(node.props, "BODY") ?? "";
                if (body)
                    tokens.push(body);
                // The snapshot <img> alt is a mirror token (as for IMAGE),
                // even when the photo itself is still hidden/empty.
                tokens.push(propString(node.props, "ALT") ?? title);
                return;
            }
            case "Custom":
                // The iframe fallback text; the unverified code's own
                // rendered text is outside the mirror/proof token stream.
                tokens.push(customFallbackLabel(node));
                return;
            case "Agent":
                tokens.push(agentVisibleLabel(agentTaskFromProps(node.name, node.props)));
                return;
        }
    };
    // Spec 3.6: the skip-to-content link is the first body element.
    tokens.push("Skip to content");
    for (const child of ast.page?.body?.children ?? [])
        walk(child);
    // Footer extras (spec 3.20.4) render after the body children.
    const extras = headExtras(ast);
    for (const link of extras.footerLinks)
        tokens.push(link.label);
    for (const text of extras.footerText)
        tokens.push(text);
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
    const favicon = propString(headProps, "FAVICON");
    if (favicon)
        html += `<link rel="icon" href="${escapeAttr(safeUrl(favicon))}">`;
    // Canonical + social tags (spec 3.9).
    html += canonicalTags(ast, title, description);
    html += articleTags(ast);
    // Custom head links/meta (spec 3.20.4), validated in semantic.
    html += headExtrasTags(ast);
    // Proof record (spec 1.2): mirrored in a meta tag and a comment.
    html += proofMetaTag(options.proofJson ?? "");
    html += proofCommentTag(options.proofJson ?? "");
    // Integrations (spec 3.5): GA4 + LocalBusiness JSON-LD. With a
    // CONSENT banner (spec 3.11) analytics stays gated until the
    // visitor accepts.
    const gaId = analyticsId(ast);
    if (gaId)
        html += analyticsScript(gaId, interactionInventory(ast).hasConsent);
    const business = businessJsonLd(ast);
    if (business)
        html += `<script type="application/ld+json">${business.json}</script>`;
    // Article JSON-LD (spec 3.13): BlogPosting when PUBLISHED is set.
    const article = articleJsonLd(ast, title, description);
    if (article)
        html += `<script type="application/ld+json">${article.json}</script>`;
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
    // Site-wide custom CSS last, so it overrides Kelik's generated
    // CSS and the default container/flex/col utilities.
    html += globalCssStyleTag(ast);
    // Spec 3.11: BACKTOTOP anchors to #top on the body.
    html += interactionInventory(ast).hasBackToTop ? `</head><body id="top">` : "</head><body>";
    const rules = new Map();
    for (const rule of page?.style?.rules ?? []) {
        rules.set(rule.selector.toUpperCase(), rule.props);
    }
    const ctx = {
        usedIds: new Set(),
        registry,
        rules,
        data: dataSchemaByName(page ? extractDataSchema(page) : []),
        liveBindings: new Map((page ? queryBindings(page, extractDataSchema(page), options.live, options.liveSnapshots) : []).map((b) => [b.node, b])),
        liveTpl: new Map(),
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
    body += footerExtrasHtml(ast);
    if (options.badgeText) {
        body += `<footer class="kelik-badge"><a href="${BADGE_URL}">${escapeHtml(options.badgeText)}</a></footer>`;
    }
    html += body;
    // Kelik Data (spec 3.3): the deterministic JSON config the data
    // runtime reads. It carries schema only — never tokens or records.
    const dataConfig = page ? dataConfigFromAst(page) : null;
    if (dataConfig)
        html += dataConfigScript(dataConfig);
    // Live-Data (spec 3.12): the binding config (template HTML,
    // field specs, snapshot rows, read URLs) the live runtime
    // re-renders from. Emitted whenever the page carries a BIND;
    // the runtime script itself ships only for live bindings.
    if (ctx.liveBindings.size > 0) {
        const liveConfig = {
            v: 1,
            bindings: [...ctx.liveBindings.values()].map((b) => ({
                id: b.id,
                table: b.table,
                live: b.live,
                url: b.readUrl,
                ...(b.anonKey ? { key: b.anonKey } : {}),
                fields: b.fields.map((f) => ({
                    n: f.name,
                    ty: f.type,
                    rq: f.required,
                    ...(f.choices ? { ch: f.choices } : {}),
                })),
                tpl: ctx.liveTpl.get(b.id) ?? "",
                snapshot: b.snapshot,
                refresh: b.refreshSec,
                empty: b.emptyText,
            })),
        };
        html += liveConfigScript(liveConfig);
    }
    // The runtime is a fixed compiler-owned string (see js.ts); it
    // never contains user text, so it is emitted verbatim.
    if (js)
        html += `<script>${js}</script>`;
    if (options.liveApiUrl)
        html += liveApiScript(options.liveApiUrl);
    html += "</body></html>";
    return { doc: rewriteCleanUrls(html, options.pagePath), body };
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
export function generateHtmlFull(ast, css, js, registry, budgetBytes, assets, requestBudgetLimit, live, localAssetBytes, pagePath, liveApiUrl) {
    const relaxed = pageBudgetRelaxed(ast);
    return assembleWithProof({
        target: "html",
        budgetBytes: budgetBytes !== undefined ? budgetBytes : pageBudgetBytes(ast),
        requestBudgetLimit: requestBudgetLimit !== undefined ? requestBudgetLimit : pageRequestBudget(ast),
        budgetRelaxed: relaxed.bytes,
        requestBudgetRelaxed: relaxed.requests,
        localAssetBytes,
        badge: pageBadge(ast),
        build: (badgeText, proofJson) => {
            const { doc, body } = assembleHtml(ast, css, js, registry, {
                badgeText,
                proofJson,
                assets,
                live: live?.config,
                liveSnapshots: live?.snapshots,
                pagePath,
                liveApiUrl,
            });
            return {
                doc,
                visibleTokens: astVisibleTokens(ast, registry, badgeText, live),
                mirrorTokens: extractTokens(body),
                contrast: contrastPairsHtml(css, body),
                tapTargets: tapTargetsHtml(css, body),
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
                effects: proofEffectsClaim(effectsInventory(ast)),
                assets: assets ? proofAssetsClaim(ast, assets) : undefined,
                live: ast.page
                    ? proofLiveClaim(queryBindings(ast.page, extractDataSchema(ast.page), live?.config, live?.snapshots))
                    : undefined,
                custom: proofCustomClaim(ast),
                parts: {
                    css: css ? byteLen(`<style>${css}</style>`) : 0,
                    js: js ? byteLen(`<script>${js}</script>`) : 0,
                    body: byteLen(body),
                    ...(ast.page && dataConfigFromAst(ast.page)
                        ? { data: byteLen(dataConfigScript(dataConfigFromAst(ast.page))) }
                        : {}),
                    ...(doc.includes('id="kelik-live-config"')
                        ? { live: byteLen(/<script type="application\/json" id="kelik-live-config">[\s\S]*?<\/script>/.exec(doc)?.[0] ?? "") }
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