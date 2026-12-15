/**
 * CSS generation.
 *
 * Lightweight rule (locked): the stylesheet contains ONLY rules for
 * elements actually present on the page, user declarations are merged
 * into the matching base rule instead of repeating selectors, and the
 * output is minified (no whitespace beyond what CSS requires).
 */
import { walkBody } from "../ast.js";
import { DATA_CSS } from "../data/runtime.js";
import { contrastRatio } from "../proof.js";
import { BASE_A11Y_CSS, FITLAB_CSS, INTERACTIONS_CSS } from "../interactions/runtime.js";
import { effectsInventory } from "../effects/model.js";
import { EFFECTS_CSS } from "../effects/runtime.js";
import { programHasBinds } from "../live/model.js";
import { LIVE_CSS } from "../live/runtime.js";
import { interactionInventory } from "../interactions/model.js";
import { SHOP_CSS } from "../shop.js";
import { isValidClipPath, isValidMask, isValidTransition } from "../grammar.js";
import { escapeCssString, isSafeCssValue, safeUrl } from "../safety.js";
import { withUtilityClasses } from "../utility-classes.js";
/** Kelik STYLE property name -> CSS property name (spec 3.4 full coverage). */
const STYLE_PROPS = {
    BACKGROUND: "background",
    COLOR: "color",
    FONT: "font-family",
    SIZE: "font-size",
    RADIUS: "border-radius",
    PADDING: "padding",
    MARGIN: "margin",
    MARGINTOP: "margin-top",
    MARGINBOTTOM: "margin-bottom",
    MARGINLEFT: "margin-left",
    MARGINRIGHT: "margin-right",
    WIDTH: "width",
    HEIGHT: "height",
    ALIGN: "text-align",
    WEIGHT: "font-weight",
    BORDER: "border",
    BORDERLEFT: "border-left",
    BORDERRIGHT: "border-right",
    BORDERTOP: "border-top",
    BORDERBOTTOM: "border-bottom",
    DISPLAY: "display",
    GAP: "gap",
    LINEHEIGHT: "line-height",
    LETTERSPACING: "letter-spacing",
    TRANSFORM: "text-transform",
    MINHEIGHT: "min-height",
    MINWIDTH: "min-width",
    FONTSTYLE: "font-style",
    OVERFLOW: "overflow",
    BGSIZE: "background-size",
    BGPOSITION: "background-position",
    OPACITY: "opacity",
    MAXWIDTH: "max-width",
    ZINDEX: "z-index",
    PADDINGTOP: "padding-top",
    PADDINGRIGHT: "padding-right",
    PADDINGBOTTOM: "padding-bottom",
    PADDINGLEFT: "padding-left",
    DIRECTION: "flex-direction",
    BREAKAFTER: "break-after",
};
/** Explicit box-shadow value ("0 10px 28px rgba(...)") safety check. */
function isExplicitShadow(value) {
    return /^-?(?:0|[0-9.]+px)\s+-?(?:0|[0-9.]+px)\s+(?:0|[0-9.]+px)(\s+-?(?:0|[0-9.]+px))?\s+(rgba?\([0-9.,\s]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]+)$/.test(value.trim());
}
const SCALE_RE = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:\s+-?(?:\d+(?:\.\d+)?|\.\d+))?$/;
const ROTATE_RE = /^-?(?:\d+(?:\.\d+)?|\.\d+)deg$/;
const TRANSLATE_RE = /^(?:-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|%)|-?0(?:\.0+)?)$/;
const OFFSET_RE = /^(?:auto|-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|%)|-?0(?:\.0+)?)$/;
const REVEAL_MS_RE = /^(\d{1,5})(?:ms)?$/;
/**
 * Translate Kelik style props to CSS declarations (spec 3.4). Shared
 * by STYLE rules, class rules and inline instance styles so the HTML
 * target matches the canvas renderer's property coverage. Structural
 * props (RATIOS/VALIGN/JUSTIFY/WRAP/ANCHOR and breakpoint overrides)
 * are handled by the caller via generated classes / context.
 */
export function styleDecls(props, opts = {}) {
    const out = [];
    const bgParts = {};
    // SCALE/ROTATE/TRANSLATEX/TRANSLATEY/LIFT compose into one CSS
    // transform declaration, spliced at the first transform prop's
    // position so declaration order stays stable.
    const transformParts = [];
    let transformAt = -1;
    const addTransform = (part) => {
        if (transformAt === -1)
            transformAt = out.length;
        transformParts.push(part);
    };
    let translateX = null;
    let translateY = null;
    const push = (prop, value) => {
        out.push([prop, value]);
    };
    for (const prop of props) {
        const name = prop.name.toUpperCase();
        if (typeof prop.value !== "string")
            continue;
        const value = minifyValue(prop.value);
        if (!value || !isSafeValue(value))
            continue;
        if (opts.global && name === "WIDTH")
            continue;
        if (name === "SHADOW") {
            const shadow = SHADOW_CSS[value.toLowerCase()];
            if (shadow)
                push("box-shadow", shadow);
            else if (isExplicitShadow(value))
                push("box-shadow", value);
            continue;
        }
        if (name === "STICKY") {
            if (opts.selector === "HEADER" && value.toLowerCase() === "true") {
                push("position", "sticky");
                push("top", "0");
                push("z-index", "50");
            }
            continue;
        }
        if (name === "BLUR") {
            if (/^[0-9.]+px$/.test(value)) {
                push("backdrop-filter", `blur(${value})`);
                push("-webkit-backdrop-filter", `blur(${value})`);
            }
            continue;
        }
        if (name === "STROKE") {
            if (/^[0-9.]+px\s+(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s]+\)|[a-zA-Z]+)$/.test(value)) {
                push("-webkit-text-stroke", value);
                push("color", "transparent");
            }
            continue;
        }
        if (name === "UNDERLINE") {
            push("text-decoration", value.toLowerCase() === "false" ? "none" : "underline");
            continue;
        }
        if (name === "NOWRAP") {
            if (value.toLowerCase() === "true")
                push("white-space", "nowrap");
            continue;
        }
        if (name === "ELLIPSIS") {
            if (value.toLowerCase() === "true") {
                push("text-overflow", "ellipsis");
                push("overflow", "hidden");
                push("white-space", "nowrap");
            }
            continue;
        }
        if (name === "WIDTH") {
            const v = value.toLowerCase();
            if (v === "fit")
                push("width", "fit-content");
            else if (v === "full")
                push("width", "100%");
            else if (/^[0-9.]+ch$/.test(v))
                push("max-width", value);
            else if (/^[0-9.]+$/.test(v))
                push("width", `${value}px`);
            else
                push("width", value);
            continue;
        }
        if (name === "ASPECT") {
            if (/^[0-9.]+\s*\/\s*[0-9.]+$/.test(value)) {
                push("aspect-ratio", value.replace(/\s+/g, ""));
                push("object-fit", "cover");
            }
            continue;
        }
        if (name === "POSITION") {
            if (/^[0-9.]+%\s+[0-9.]+%$/.test(value))
                push("object-position", value);
            continue;
        }
        if (name === "LIFT") {
            if (/^[0-9.]+px$/.test(value))
                addTransform(`translateY(-${value})`);
            continue;
        }
        if (name === "TRANSITION") {
            if (isValidTransition(value))
                push("transition", value.toLowerCase());
            continue;
        }
        if (name === "SCALE") {
            if (SCALE_RE.test(value) && value.split(/\s+/).every((n) => Number(n) !== 0 && Math.abs(Number(n)) <= 10)) {
                addTransform(`scale(${value.replace(/\s+/, ",")})`);
            }
            continue;
        }
        if (name === "ROTATE") {
            if (ROTATE_RE.test(value) && Math.abs(parseFloat(value)) <= 360)
                addTransform(`rotate(${value})`);
            continue;
        }
        if (name === "SKEWX" || name === "SKEWY") {
            if (ROTATE_RE.test(value) && Math.abs(parseFloat(value)) <= 89) {
                addTransform(`${name === "SKEWX" ? "skewX" : "skewY"}(${value})`);
            }
            continue;
        }
        if (name === "FLIP") {
            const v = value.toLowerCase();
            if (v === "horizontal")
                addTransform("scale(-1,1)");
            else if (v === "vertical")
                addTransform("scale(1,-1)");
            else if (v === "both")
                addTransform("scale(-1,-1)");
            continue;
        }
        if (name === "ALIGNSELF") {
            const v = value.toLowerCase();
            const mapped = v === "start" ? "flex-start" : v === "end" ? "flex-end" : v;
            if (["auto", "flex-start", "center", "flex-end", "stretch", "baseline"].includes(mapped)) {
                push("align-self", mapped);
            }
            continue;
        }
        if (name === "ORDER") {
            if (/^-?\d+$/.test(value) && Math.abs(Number(value)) <= 9999)
                push("order", value);
            continue;
        }
        if (name === "FLEXGROW" || name === "FLEXSHRINK") {
            if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) && Number(value) <= 100) {
                push(name === "FLEXGROW" ? "flex-grow" : "flex-shrink", value);
            }
            continue;
        }
        if (name === "FLEXBASIS") {
            const v = value.toLowerCase();
            if (["auto", "content", "0"].includes(v) || /^(?:\d+(?:\.\d+)?|\.\d+)(?:px|%|em|rem|vw|vh|ch)$/.test(v)) {
                push("flex-basis", v);
            }
            continue;
        }
        if (name === "MASK") {
            if (isValidMask(value)) {
                push("-webkit-mask-image", value.toLowerCase() === "none" ? "none" : value);
                push("mask-image", value.toLowerCase() === "none" ? "none" : value);
            }
            continue;
        }
        if (name === "CLIPPATH") {
            if (isValidClipPath(value))
                push("clip-path", value.toLowerCase() === "none" ? "none" : value);
            continue;
        }
        if (name === "ATTR")
            continue; // attributes render in html.ts, never CSS
        if (name === "TRANSLATEX" || name === "TRANSLATEY") {
            if (TRANSLATE_RE.test(value)) {
                if (transformAt === -1)
                    transformAt = out.length;
                if (name === "TRANSLATEX")
                    translateX = value;
                else
                    translateY = value;
            }
            continue;
        }
        if (name === "CURSOR") {
            const v = value.toLowerCase();
            if (["pointer", "default", "text", "grab", "not-allowed"].includes(v))
                push("cursor", v);
            continue;
        }
        if (name === "PLACEMENT") {
            const v = value.toLowerCase();
            if (["static", "relative", "absolute", "fixed", "sticky"].includes(v))
                push("position", v);
            continue;
        }
        if (name === "OFFSETOP" || name === "OFFSETLEFT" || name === "OFFSETRIGHT" || name === "OFFSETBOTTOM") {
            const v = value.toLowerCase();
            if (OFFSET_RE.test(v)) {
                push(name === "OFFSETOP" ? "top" : name === "OFFSETLEFT" ? "left" : name === "OFFSETRIGHT" ? "right" : "bottom", v);
            }
            continue;
        }
        if (name === "REVEALDURATION" || name === "REVEALDELAY") {
            const m = REVEAL_MS_RE.exec(value.toLowerCase());
            if (m && Number(m[1]) <= 10000) {
                push(name === "REVEALDURATION" ? "--k-reveal-duration" : "--k-reveal-delay", `${Number(m[1])}ms`);
            }
            continue;
        }
        if (name === "JUSTIFY" || name === "ALIGNITEMS") {
            const v = value.toLowerCase();
            const mapped = v === "start" ? "flex-start" : v === "end" ? "flex-end" : v;
            if (["flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly", "stretch", "baseline"].includes(mapped)) {
                push(name === "JUSTIFY" ? "justify-content" : "align-items", mapped);
            }
            continue;
        }
        if (name === "WRAP") {
            const v = value.toLowerCase();
            if (v === "true" || v === "wrap") {
                push("display", "flex");
                push("flex-wrap", "wrap");
            }
            else if (v === "wrap-reverse") {
                push("display", "flex");
                push("flex-wrap", "wrap-reverse");
            }
            else if (v === "false" || v === "nowrap")
                push("flex-wrap", "nowrap");
            continue;
        }
        if (name === "RATIOS") {
            // COLUMNS instance ratios ride the generated class so the
            // tablet/mobile stacking rules can override them; a class
            // rule (per-device variant) or a plain grid box emits here.
            if (!opts.classRule && opts.selector === "COLUMNS")
                continue;
            const parts = value.split(",").map((t) => t.trim()).filter(Boolean);
            if (parts.length > 0 && parts.every((p) => p === "auto" || /^[0-9.]+(fr|px)$/.test(p))) {
                push("grid-template-columns", parts.join(" "));
            }
            continue;
        }
        if (name === "BACKGROUNDIMAGE" || name === "OVERLAY" || name === "BGALT") {
            // Desktop instance props render through the hero layer in
            // html.ts. In a class rule (per-device / hover variants) the
            // image and overlay wash compile to background-image here.
            if (opts.classRule && name !== "BGALT")
                bgParts[name] = value;
            continue;
        }
        const cssProp = STYLE_PROPS[name];
        if (cssProp) {
            // Unitless lengths are invalid CSS and silently dropped by
            // browsers (WIDTH "180" rendered at natural size).
            const lengthProps = ["height", "min-height", "max-height", "min-width", "max-width", "font-size", "padding", "margin", "gap", "border-radius"];
            push(cssProp, lengthProps.includes(cssProp) && /^[0-9.]+$/.test(value) ? `${value}px` : value);
        }
    }
    if (opts.classRule && (bgParts.BACKGROUNDIMAGE || bgParts.OVERLAY)) {
        const layers = [];
        const overlay = bgParts.OVERLAY?.trim().toLowerCase();
        const wash = overlay === "dark" ? "rgba(0,0,0,0.45)"
            : overlay === "light" ? "rgba(255,255,255,0.55)"
                : bgParts.OVERLAY && /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)|[a-zA-Z]+)$/.test(bgParts.OVERLAY.trim())
                    ? bgParts.OVERLAY.trim()
                    : null;
        if (wash)
            layers.push(`linear-gradient(${wash},${wash})`);
        const imgRaw = bgParts.BACKGROUNDIMAGE?.trim();
        const img = imgRaw ? safeUrl(imgRaw) : "";
        if (img && img !== "#")
            layers.push(`url("${escapeCssString(img)}")`);
        if (layers.length > 0)
            push("background-image", layers.join(","));
    }
    if (translateX !== null || translateY !== null) {
        transformParts.unshift(`translate(${translateX ?? "0"},${translateY ?? "0"})`);
    }
    if (transformParts.length > 0) {
        out.splice(transformAt === -1 ? out.length : transformAt, 0, ["transform", transformParts.join(" ")]);
    }
    return out;
}
/** SHADOW preset -> box-shadow value (spec 3.0). */
const SHADOW_CSS = {
    card: "0 12px 34px rgba(0,0,0,0.35)",
    soft: "0 6px 18px rgba(0,0,0,0.18)",
};
/** Kelik element keyword -> CSS selector. */
const SELECTORS = {
    BUTTON: "button",
    LINK: "a",
    IMAGE: "img",
    INPUT: "input",
    FORM: "form",
    LIST: "ul",
    ITEM: "li",
    TEXT: "span",
    HEADER: "header",
    NAV: "nav",
    MAIN: "main",
    SECTION: "section",
    FOOTER: "footer",
    DIV: "div",
    TABLE: "table",
    SIDEBAR: "aside",
    ROW: "tr",
    COLUMNS: ".cols",
    CAROUSEL: ".car",
    CELL: "td",
    CODE: "pre",
    VIDEO: "video",
    BODY: "body",
    H1: "h1",
    H2: "h2",
    H3: "h3",
    P: "p",
};
const FONT_STACK = "system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
/**
 * Reject CSS values that could break out of a declaration, comment
 * out following rules, or fetch a remote resource (url() in any
 * escape spelling, image-set("https://…"), …). The semantic phase
 * reports KL3019 for the same shapes; codegen drops them
 * regardless so output is always safe.
 */
const isSafeValue = isSafeCssValue;
/** Collapse whitespace and remove spaces CSS does not need. */
function minifyValue(value) {
    return value.trim().replace(/\s+/g, " ").replace(/\s*,\s*/g, ",");
}
function addDecl(decls, prop, value) {
    // Map.set keeps the original position for existing keys, so a user
    // override replaces the base value without reordering the rule.
    decls.set(prop, value);
}
function applyProps(decls, props, opts = {}) {
    for (const [cssProp, value] of styleDecls(props, opts))
        addDecl(decls, cssProp, value);
}
/** String prop lookup (case-insensitive name). */
function propVal(props, name) {
    const p = (props ?? []).find((x) => x.name.toUpperCase() === name);
    return p && typeof p.value === "string" ? p.value : undefined;
}
function parseRatios(value) {
    if (!value)
        return null;
    const parts = value.split(",").map((t) => t.trim()).filter(Boolean);
    return parts.length > 0 && parts.every((p) => p === "auto" || /^[0-9.]+(fr|px)$/.test(p)) ? parts : null;
}
/** Icon+text rows (small px track + auto) stay horizontal on mobile. */
function isSmallRow(ratios) {
    let small = true;
    for (const r of ratios) {
        if (/px$/.test(r)) {
            if (parseFloat(r) > 80)
                small = false;
        }
        else if (r !== "auto")
            small = false;
    }
    return small;
}
function declsToCss(decls) {
    return [...decls].map(([p, v]) => `${p}:${v}`).join(";");
}
/**
 * Generated classes (spec 3.4): elements whose styling needs media
 * queries or descendant rules (breakpoint overrides, RATIOS grids,
 * carousel colours, check lists, glow, focus colours) get a
 * deterministic `k-x<n>` class in document order. The HTML renderer
 * assigns the same names via this map (node identity keys).
 */
export function generatedClasses(ast) {
    const out = new Map();
    let counter = 0;
    const make = () => {
        counter += 1;
        return { name: `k-x${counter}`, base: new Map(), mobile: new Map(), tablet: new Map(), extra: [] };
    };
    const breakpointDecls = (props, gc) => {
        const padS = propVal(props, "PADDINGSMALL");
        if (padS && isSafeValue(padS))
            addDecl(gc.mobile, "padding", minifyValue(padS));
        const szS = propVal(props, "SIZESMALL");
        if (szS && isSafeValue(szS))
            addDecl(gc.mobile, "font-size", minifyValue(szS));
        const wS = propVal(props, "WIDTHSMALL");
        if (wS && isSafeValue(wS))
            addDecl(gc.mobile, "width", minifyValue(wS));
        const hS = propVal(props, "HEIGHTSMALL");
        if (hS && isSafeValue(hS))
            addDecl(gc.mobile, "height", minifyValue(hS));
        const aspS = propVal(props, "ASPECTSMALL");
        if (aspS && /^[0-9.]+\s*\/\s*[0-9.]+$/.test(aspS.trim())) {
            addDecl(gc.mobile, "aspect-ratio", aspS.trim().replace(/\s+/g, ""));
            addDecl(gc.mobile, "object-fit", "cover");
        }
        const aspM = propVal(props, "ASPECTMID");
        if (aspM && /^[0-9.]+\s*\/\s*[0-9.]+$/.test(aspM.trim())) {
            addDecl(gc.tablet, "aspect-ratio", aspM.trim().replace(/\s+/g, ""));
            addDecl(gc.tablet, "object-fit", "cover");
        }
        const posS = propVal(props, "POSITIONSMALL");
        if (posS && /^[0-9.]+%\s+[0-9.]+%$/.test(posS.trim())) {
            addDecl(gc.mobile, "object-position", minifyValue(posS));
        }
        const posM = propVal(props, "POSITIONMID");
        if (posM && /^[0-9.]+%\s+[0-9.]+%$/.test(posM.trim())) {
            addDecl(gc.tablet, "object-position", minifyValue(posM));
        }
        const hide = (propVal(props, "HIDE") ?? "").trim().toLowerCase();
        if (hide === "small")
            addDecl(gc.mobile, "display", "none");
        if (hide === "mid") {
            addDecl(gc.mobile, "display", "none");
            addDecl(gc.tablet, "display", "none");
        }
    };
    walkBody(ast.page?.body?.children ?? [], (node) => {
        const props = node.kind === "Container" || node.kind === "Form"
            ? (node.props ?? [])
            : node.kind === "Leaf"
                ? (node.props ?? [])
                : "props" in node
                    ? (node.props ?? [])
                    : [];
        let gc = null;
        const ensure = () => {
            if (!gc)
                gc = make();
            return gc;
        };
        // Breakpoint overrides.
        const bpNames = ["PADDINGSMALL", "SIZESMALL", "WIDTHSMALL", "HEIGHTSMALL", "ASPECTSMALL", "ASPECTMID", "POSITIONSMALL", "POSITIONMID", "HIDE"];
        if (bpNames.some((n) => propVal(props, n) !== undefined))
            breakpointDecls(props, ensure());
        // FOCUSCOLOR -> :focus-visible rule. FOCUSRING "always" opts
        // the element into a ring on every focus (pointer included);
        // the default is keyboard-only (no border on click).
        const focC = propVal(props, "FOCUSCOLOR");
        const focAlways = (propVal(props, "FOCUSRING") ?? "").trim().toLowerCase() === "always";
        if ((focC && isSafeValue(focC)) || focAlways) {
            const g = ensure();
            const isField = node.kind === "Input";
            const ringC = focC && isSafeValue(focC) ? minifyValue(focC) : "#1B5FD9";
            g.extra.push(`.${g.name}:${focAlways ? "focus" : "focus-visible"}{outline:3px solid ${ringC};outline-offset:2px${isField ? `;border-color:${ringC}` : ""}}`);
        }
        // GLOW -> ::after radial highlight (canvas: 120px circle at top-right).
        const glow = propVal(props, "GLOW");
        if (glow && isSafeValue(glow)) {
            const g = ensure();
            addDecl(g.base, "position", "relative");
            g.extra.push(`.${g.name}::after{content:"";position:absolute;right:-30px;top:-30px;width:120px;height:120px;background:radial-gradient(circle,${minifyValue(glow)},transparent 70%);pointer-events:none}`);
        }
        if (node.kind === "Container" && node.tag === "COLUMNS") {
            const ratios = parseRatios(propVal(props, "RATIOS"));
            const cnt = node.children.length;
            if (ratios) {
                const g = ensure();
                addDecl(g.base, "grid-template-columns", ratios.join(" "));
                const va = (propVal(props, "VALIGN") ?? "").trim().toLowerCase();
                if (va === "center")
                    addDecl(g.base, "align-items", "center");
                else if (va === "bottom")
                    addDecl(g.base, "align-items", "end");
                else if (va === "top")
                    addDecl(g.base, "align-items", "start");
                if ((propVal(props, "JUSTIFY") ?? "").trim().toLowerCase() === "space-between") {
                    addDecl(g.base, "justify-content", "space-between");
                }
                const pxSum = ratios.reduce((s, r) => s + (/px$/.test(r) ? parseFloat(r) : 0), 0);
                const hasFr = ratios.some((r) => /fr$/.test(r));
                const hasAuto = ratios.some((r) => r === "auto");
                const small = isSmallRow(ratios);
                // Tablet (761-1024): unequal 2-col stacks; 3+ cols go 2-up.
                if (cnt === 2 && ratios[0] !== ratios[1] && !small) {
                    addDecl(g.tablet, "grid-template-columns", "1fr");
                }
                else if (cnt >= 3 && !small) {
                    addDecl(g.tablet, "grid-template-columns", "1fr 1fr");
                }
                // Mobile: stack unless an icon+text row; wide px tracks stack too.
                if (!small && (pxSum > 0 || hasFr || hasAuto)) {
                    addDecl(g.mobile, "grid-template-columns", "1fr");
                }
                if (pxSum > 0 && !small)
                    addDecl(g.tablet, "grid-template-columns", "1fr");
            }
        }
        if (node.kind === "Container" && node.tag === "CAROUSEL") {
            const g = ensure();
            const sw = propVal(props, "SLIDEWIDTH");
            if (sw && /^[0-9.]+px$/.test(sw.trim())) {
                g.extra.push(`.${g.name} figure{flex:0 0 min(82vw,${sw.trim()})}`);
            }
            const gap = propVal(props, "GAP");
            if (gap && isSafeValue(gap))
                g.extra.push(`.${g.name} .car-track{gap:${minifyValue(gap)}}`);
            const padT = propVal(props, "TRACKPAD");
            if (padT && /^[0-9.]+px$/.test(padT.trim())) {
                g.extra.push(`.${g.name} .car-track{padding-top:${padT.trim()}}`);
            }
            const dotC = propVal(props, "DOTCOLOR");
            if (dotC && isSafeValue(dotC))
                g.extra.push(`.${g.name} .car-dot{background:${minifyValue(dotC)}}`);
            const dotA = propVal(props, "DOTACTIVECOLOR");
            if (dotA && isSafeValue(dotA)) {
                g.extra.push(`.${g.name} .car-dot.active{background:${minifyValue(dotA)};transform:scale(1.25)}`);
            }
            const btnBg = propVal(props, "BTNBACKGROUND");
            const btnBd = propVal(props, "BTNBORDER");
            if ((btnBg && isSafeValue(btnBg)) || (btnBd && isSafeValue(btnBd))) {
                g.extra.push(`.${g.name} .car-prev,.${g.name} .car-next{${btnBg && isSafeValue(btnBg) ? `background:${minifyValue(btnBg)};` : ""}${btnBd && isSafeValue(btnBd) ? `border:${minifyValue(btnBd)}` : ""}}`);
            }
            const bg = propVal(props, "BACKGROUND");
            const bd = propVal(props, "BORDER");
            const rad = propVal(props, "RADIUS");
            const sh = propVal(props, "SHADOW");
            const figDecls = [];
            if (bg && isSafeValue(bg))
                figDecls.push(`background:${minifyValue(bg)}`);
            if (bd && isSafeValue(bd))
                figDecls.push(`border:${minifyValue(bd)}`);
            if (rad && isSafeValue(rad))
                figDecls.push(`border-radius:${minifyValue(rad)}`);
            if (sh && isSafeValue(sh)) {
                const preset = SHADOW_CSS[sh.trim().toLowerCase()];
                if (preset)
                    figDecls.push(`box-shadow:${preset}`);
                else if (isExplicitShadow(sh))
                    figDecls.push(`box-shadow:${minifyValue(sh)}`);
            }
            figDecls.push("overflow:hidden");
            g.extra.push(`.${g.name} figure{${figDecls.join(";")}}`);
            const radPx = rad ? parseFloat(rad) : NaN;
            const bdW = bd ? parseFloat(bd) || 0 : 0;
            const imgRad = Number.isFinite(radPx) ? Math.max(0, radPx - bdW) : 14;
            const asp = propVal(props, "ASPECT");
            const pos = propVal(props, "POSITION");
            const imgDecls = [`border-radius:${imgRad}px ${imgRad}px 0 0`, "object-fit:cover", "width:100%", "display:block"];
            if (asp && /^[0-9.]+\s*\/\s*[0-9.]+$/.test(asp.trim())) {
                imgDecls.push(`aspect-ratio:${asp.trim().replace(/\s+/g, "")}`, "height:auto");
            }
            if (pos && /^[0-9.]+%\s+[0-9.]+%$/.test(pos.trim()))
                imgDecls.push(`object-position:${minifyValue(pos)}`);
            g.extra.push(`.${g.name} figure img{${imgDecls.join(";")}}`);
            const resC = propVal(props, "RESULTCOLOR");
            if (resC && isSafeValue(resC))
                g.extra.push(`.${g.name} .car-result{color:${minifyValue(resC)}}`);
            const metaC = propVal(props, "METACOLOR");
            if (metaC && isSafeValue(metaC))
                g.extra.push(`.${g.name} .car-meta{color:${minifyValue(metaC)}}`);
            const tagBg = propVal(props, "TAGBACKGROUND");
            const tagBd = propVal(props, "TAGBORDER");
            const tagC = propVal(props, "TAGCOLOR");
            const tagDecls = [];
            if (tagBg && isSafeValue(tagBg))
                tagDecls.push(`background:${minifyValue(tagBg)}`);
            if (tagBd && isSafeValue(tagBd))
                tagDecls.push(`border:${minifyValue(tagBd)}`);
            if (tagC && isSafeValue(tagC))
                tagDecls.push(`color:${minifyValue(tagC)}`);
            if (tagDecls.length > 0)
                g.extra.push(`.${g.name} .car-tag{${tagDecls.join(";")}}`);
        }
        const listMarker = node.kind === "Container" && node.tag === "LIST"
            ? (propVal(props, "MARKER") ??
                propVal(ast.page?.style?.rules.find((r) => r.selector.toUpperCase() === "LIST")?.props, "MARKER") ??
                "")
                .trim()
                .toLowerCase()
            : "";
        if (node.kind === "Container" && node.tag === "LIST" && listMarker === "traffic") {
            const g = ensure();
            // Traffic markers: coloured dots cycling red/amber/green.
            g.extra.push(`.${g.name}{list-style:none;padding:0;margin:0;display:grid;gap:12px}` +
                `.${g.name} li{display:flex;gap:12px;align-items:flex-start}` +
                `.${g.name} li::before{content:"";flex:none;width:12px;height:12px;margin-top:7px;border-radius:50%;background:#e8262f}` +
                `.${g.name} li:nth-child(3n+2)::before{background:#f5a623}` +
                `.${g.name} li:nth-child(3n)::before{background:#1faa55}`);
        }
        if (node.kind === "Container" && node.tag === "LIST" && listMarker === "check") {
            const g = ensure();
            // MARKERCOLOR recolours the tick circle (e.g. pink ticks on
            // one price card, blue on the next); default stays green.
            const markerColour = (propVal(props, "MARKERCOLOR") ?? "").trim();
            const colour = /^#[0-9a-fA-F]{6}$/.test(markerColour) ? markerColour : null;
            const border = colour ? `${colour}80` : "rgba(31,170,85,.5)";
            const wash = colour ? `${colour}33` : "rgba(31,170,85,.2)";
            const stroke = colour ? colour.replace("#", "%23") : "%238ff0b3";
            g.extra.push(`.${g.name}{list-style:none;padding:0;margin:0;display:grid;gap:12px}` +
                `.${g.name} li{display:flex;gap:12px;align-items:flex-start}` +
                `.${g.name} li::before{content:"";flex:none;width:24px;height:24px;margin-top:1px;border-radius:50%;border:1px solid ${border};background:${wash} url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='${stroke}' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6L9 17l-5-5'/%3E%3C/svg%3E") center/14px no-repeat}`);
        }
        if (node.kind === "Form" && (propVal(props, "COLUMNS") ?? "").trim() === "2") {
            const g = ensure();
            addDecl(g.base, "display", "grid");
            addDecl(g.base, "grid-template-columns", "1fr 1fr");
            const gap = propVal(props, "GAP");
            addDecl(g.base, "gap", gap && isSafeValue(gap) ? minifyValue(gap) : "16px");
            addDecl(g.mobile, "grid-template-columns", "1fr");
            g.extra.push(`.${g.name} .k-field{display:flex;flex-direction:column;gap:7px}` +
                `.${g.name} .k-field label{margin:0}` +
                `.${g.name} input,.${g.name} select,.${g.name} textarea{max-width:none;width:100%;box-sizing:border-box}` +
                `.${g.name} .k-full{grid-column:1/-1}`);
        }
        const readGc = () => gc;
        const finalGc = readGc();
        if (finalGc !== null && (finalGc.base.size > 0 || finalGc.mobile.size > 0 || finalGc.tablet.size > 0 || finalGc.extra.length > 0)) {
            out.set(node, finalGc);
        }
    });
    return out;
}
/** Flatten a class definition (EXTENDS chain) into ordered prop lists. */
function flattenClass(def, byName, seen) {
    const base = [];
    const variants = {};
    if (def.extends && !seen.has(def.name)) {
        const parent = byName.get(def.extends);
        if (parent) {
            const flat = flattenClass(parent, byName, new Set([...seen, def.name]));
            base.push(...flat.base);
            for (const [k, v] of Object.entries(flat.variants))
                variants[k] = [...(v ?? [])];
        }
    }
    base.push(...def.props);
    for (const [kind, variant] of Object.entries(def.variants)) {
        if (variant)
            variants[kind] = [...(variants[kind] ?? []), ...variant.props];
    }
    return { base, variants };
}
function selectorFor(keyword) {
    const mapped = SELECTORS[keyword.toUpperCase()];
    if (mapped)
        return mapped;
    const lower = keyword.toLowerCase();
    // Only plain tag-like selectors survive; anything else is dropped.
    return /^[a-z][a-z0-9]*$/.test(lower) ? lower : null;
}
/** True when any style context on the page carries one of `names`. */
function pageUsesStyleProps(ast, names) {
    const page = ast.page;
    if (!page)
        return false;
    const has = (props) => (props ?? []).some((prop) => names.has(prop.name.toUpperCase()));
    if (has(page.style?.props))
        return true;
    if ((page.style?.rules ?? []).some((rule) => has(rule.props)))
        return true;
    for (const def of page.styles?.classes ?? []) {
        if (has(def.props))
            return true;
        if (Object.values(def.variants).some((variant) => variant && has(variant.props)))
            return true;
    }
    let found = false;
    walkBody(page.body?.children ?? [], (node) => {
        if (!found && "props" in node && has(node.props))
            found = true;
    });
    return found;
}
export function generateCss(ast) {
    const page = ast.page;
    const bodyChildren = page?.body?.children ?? [];
    // Style-rule lookup (for theme values the base rules depend on).
    const styleRules = new Map();
    for (const rule of page?.style?.rules ?? []) {
        styleRules.set(rule.selector.toUpperCase(), rule.props);
    }
    const ruleValue = (selector, name) => {
        const prop = styleRules
            .get(selector)
            ?.find((p) => p.name.toUpperCase() === name);
        return prop && typeof prop.value === "string" ? prop.value : undefined;
    };
    const btnBg = ruleValue("BUTTON", "BACKGROUND") ?? "#0b57d0";
    const linkColor = ruleValue("LINK", "COLOR") ?? "#0b57d0";
    // Which elements does this page actually use?
    const used = new Set();
    let darkButton = false;
    let outlineButton = false;
    let pillButton = false;
    let pillLink = false;
    let headerBand = ruleValue("HEADER", "BACKGROUND") !== undefined;
    // Spec 3.9: a HEADER holding a NAV lays out on one row even
    // without a background band (brand left, nav + CTA right).
    let headerHasNav = false;
    let headerSticky = (ruleValue("HEADER", "STICKY") ?? "").trim().toLowerCase() === "true";
    let bgImage = false;
    let bandSection = false;
    let fullbleedSection = false;
    let overlayCarousel = false;
    let headerSocial = false;
    let hasMap = false;
    let hasSocialIcon = false;
    let headerHasCols = false;
    let footerPlainLink = false;
    walkBody(bodyChildren, (node) => {
        if (node.kind === "Container") {
            used.add(node.tag);
            const props = node.props ?? [];
            const has = (name) => props.some((p) => p.name.toUpperCase() === name);
            if (node.tag === "HEADER" && has("BACKGROUND"))
                headerBand = true;
            if (node.tag === "HEADER" && node.children.some((c) => c.kind === "Container" && c.tag === "NAV"))
                headerHasNav = true;
            if (node.tag === "HEADER") {
                walkBody(node.children, (inner) => {
                    if (inner.kind === "Container" && inner.tag === "COLUMNS")
                        headerHasCols = true;
                    if ((inner.kind === "Link" || inner.kind === "Button") &&
                        inner.props.some((p) => ["ICON", "ICONONLY"].includes(p.name.toUpperCase()))) {
                        headerSocial = true;
                    }
                });
            }
            if (node.tag === "HEADER" &&
                props.some((p) => p.name.toUpperCase() === "STICKY" &&
                    typeof p.value === "string" &&
                    p.value.trim().toLowerCase() === "true")) {
                headerSticky = true;
            }
            if (has("BACKGROUNDIMAGE"))
                bgImage = true;
            if (has("MAPADDRESS"))
                hasMap = true;
            if (node.tag === "FOOTER") {
                walkBody(node.children, (inner) => {
                    if (inner.kind === "Link" && !inner.props.some((p) => p.name.toUpperCase() === "BACKGROUND"))
                        footerPlainLink = true;
                });
            }
            if (node.tag === "SECTION" && has("BACKGROUND"))
                bandSection = true;
            if (node.tag === "SECTION" &&
                props.some((p) => p.name.toUpperCase() === "FULLBLEED" &&
                    (p.value === true ||
                        (typeof p.value === "string" && p.value.trim().toLowerCase() === "true")))) {
                fullbleedSection = true;
                bandSection = true;
            }
            if (node.tag === "CAROUSEL" &&
                (propVal(props, "CONTROLS") ?? "").trim().toLowerCase() === "overlay") {
                overlayCarousel = true;
            }
        }
        else if (node.kind === "Form")
            used.add("FORM");
        else if (node.kind === "Leaf")
            used.add(node.tag);
        else
            used.add(node.kind.toUpperCase()); // Image/Link/Button/Input/Video/Slide
        if (node.kind === "Button") {
            const variant = node.props.find((p) => p.name.toUpperCase() === "VARIANT");
            if (variant && typeof variant.value === "string") {
                const v = variant.value.trim().toLowerCase();
                if (v === "dark")
                    darkButton = true;
                if (v === "outline")
                    outlineButton = true;
                if (v === "pill")
                    pillButton = true;
            }
        }
        if (node.kind === "Link" || node.kind === "Button") {
            if (node.props.some((p) => ["ICON", "ICONONLY"].includes(p.name.toUpperCase())))
                hasSocialIcon = true;
        }
        if (node.kind === "Link") {
            if (node.props.some((p) => p.name.toUpperCase() === "BACKGROUND"))
                pillLink = true;
            // Spec 3.9: class-based pills (CLASS carrying BACKGROUND,
            // incl. via EXTENDS) need the pill layout rules too — without
            // them the link stays display:inline and padded pills
            // overlap neighbouring lines when they wrap.
            const classProp = node.props.find((p) => p.name.toUpperCase() === "CLASS");
            if (classProp && typeof classProp.value === "string") {
                const defs = page?.styles?.classes ?? [];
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
                if (classProp.value.split(/\s+/).some((name) => hasBg(name, new Set())))
                    pillLink = true;
            }
        }
    });
    for (const rule of page?.style?.rules ?? []) {
        if (rule.props.some((p) => p.name.toUpperCase() === "BACKGROUNDIMAGE"))
            bgImage = true;
    }
    if (ruleValue("SECTION", "BACKGROUND"))
        bandSection = true;
    if ((ruleValue("SECTION", "FULLBLEED") ?? "").trim().toLowerCase() === "true") {
        fullbleedSection = true;
        bandSection = true;
    }
    if ((ruleValue("CAROUSEL", "CONTROLS") ?? "").trim().toLowerCase() === "overlay") {
        overlayCarousel = true;
    }
    // Content column width (spec 3.0): page-level STYLE WIDTH, 860 default.
    const globalWidth = page?.style?.props.find((p) => p.name.toUpperCase() === "WIDTH");
    const cwParsed = globalWidth && typeof globalWidth.value === "string" ? parseFloat(globalWidth.value) : NaN;
    const contentWidth = Number.isFinite(cwParsed) && cwParsed >= 480 && cwParsed <= 1600 ? Math.round(cwParsed) : 860;
    // Spec 3.4: GUTTER is the column's side padding; SPACING is the
    // trailing block spacing (0 removes default block margins).
    const gutterRaw = propVal(page?.style?.props, "GUTTER");
    const gutterParsed = gutterRaw ? parseFloat(gutterRaw) : NaN;
    const gutter = Number.isFinite(gutterParsed) && gutterParsed >= 0 ? gutterParsed : 20;
    const spacingRaw = propVal(page?.style?.props, "SPACING");
    const spacingParsed = spacingRaw ? parseFloat(spacingRaw) : NaN;
    const spacing = Number.isFinite(spacingParsed) && spacingParsed >= 0 ? spacingParsed : null;
    const headerHeightRaw = ruleValue("HEADER", "HEIGHT");
    const headerHeight = headerHeightRaw ? parseFloat(headerHeightRaw) : NaN;
    const headerExact = Number.isFinite(headerHeight) && headerHeight > 0;
    const genClasses = generatedClasses(ast);
    // Selector -> declarations, in emission order.
    const rules = new Map();
    /** Complete CSS fragments (media queries) appended after the rules. */
    const rawRules = [];
    const rule = (selector) => {
        let decls = rules.get(selector);
        if (!decls) {
            decls = new Map();
            rules.set(selector, decls);
        }
        return decls;
    };
    // Base rules — only for elements present (box-sizing + body always).
    addDecl(rule("*"), "box-sizing", "border-box");
    const bodyDecls = rule("body");
    addDecl(bodyDecls, "margin", "0");
    addDecl(bodyDecls, "font-family", FONT_STACK);
    addDecl(bodyDecls, "line-height", "1.6");
    // Long unbreakable strings (emails, URLs) must wrap instead of
    // pushing the page past the viewport (spec 3.6 QA overflow check).
    addDecl(bodyDecls, "overflow-wrap", "anywhere");
    if (fullbleedSection) {
        // FULLBLEED sections break out with 100vw (which includes the
        // scrollbar width); clip the resulting horizontal overflow.
        // overflow-x:clip (not hidden) keeps sticky headers working.
        addDecl(bodyDecls, "overflow-x", "clip");
        addDecl(rule("html"), "overflow-x", "clip");
    }
    // Content column (spec 3.0): bands span the viewport; their
    // content (and loose page content) sits in a centred .wrap.
    if (bodyChildren.length > 0) {
        const wrap = rule(".wrap");
        addDecl(wrap, "max-width", `${contentWidth + gutter * 2}px`);
        addDecl(wrap, "margin", "0 auto");
        addDecl(wrap, "padding", `0 ${gutter}px`);
        addDecl(wrap, "box-sizing", "border-box");
    }
    if (spacing !== null) {
        const blocks = rule("h1,h2,h3,p,ul,ol,figure,blockquote,pre,table,form,.cols,a.k-link");
        addDecl(blocks, "margin-top", "0");
        addDecl(blocks, "margin-bottom", `${spacing}px`);
        // Flow spacing separates siblings; the last block in a container
        // adds no trailing space, so padded cards/sections stay symmetric
        // (spec 3.9 spacing audit).
        const lastBlocks = rule(":is(h1,h2,h3,p,ul,ol,figure,blockquote,pre,table,form,.cols,a.k-link):last-child");
        addDecl(lastBlocks, "margin-bottom", "0");
        // Heading rhythm: a heading that follows content gets extra air
        // above it (2x / 1.5x the flow step); a first-child heading sits
        // flush with its container's padding (spec 3.9 spacing audit).
        const h2Flow = rule("h2:not(:first-child)");
        addDecl(h2Flow, "margin-top", `${spacing * 2}px`);
        const h3Flow = rule("h3:not(:first-child)");
        addDecl(h3Flow, "margin-top", `${Math.round(spacing * 1.5)}px`);
        // List items breathe at half the flow step instead of relying on
        // line-height alone.
        const liFlow = rule("li");
        addDecl(liFlow, "margin-bottom", `${Math.max(4, Math.round(spacing / 2))}px`);
        const liLast = rule("li:last-child");
        addDecl(liLast, "margin-bottom", "0");
    }
    if (used.has("COLUMNS")) {
        const cols = rule(".cols");
        addDecl(cols, "display", "grid");
        // Grid children must be allowed to shrink below their content's
        // max-content width, or a wide child (e.g. a nav strip) forces
        // horizontal overflow on narrow screens.
        const colsChild = rule(".cols>*");
        addDecl(colsChild, "min-width", "0");
        rawRules.push(`@media(max-width:760px){.cols{grid-template-columns:1fr!important}.cols-2m{grid-template-columns:1fr 1fr!important}.cols-flow{display:flex;flex-wrap:wrap}.cols-flow>*{flex:0 1 auto;max-width:100%}}`);
    }
    // Spec 3.1 mobile chrome: hamburger menu, sidebar Chapters
    // toggle, call bar, scrollable nav strips. Toggles are
    // visually-hidden checkboxes (keyboard-focusable) with styled
    // labels; desktop always shows the nav/sidebar links.
    if (used.has("HEADER") || used.has("SIDEBAR")) {
        const tgl = rule(".k-tgl");
        addDecl(tgl, "position", "absolute");
        addDecl(tgl, "opacity", "0");
        addDecl(tgl, "width", "1px");
        addDecl(tgl, "height", "1px");
        addDecl(tgl, "overflow", "hidden");
    }
    if (used.has("HEADER")) {
        const mnavB = rule(".k-mnav-b");
        addDecl(mnavB, "display", "none");
        rawRules.push(`@media(max-width:760px){.k-mnav-b{display:inline-flex;align-items:center;justify-content:center;width:46px;height:46px;border:1px solid rgba(127,127,127,.45);border-radius:12px;cursor:pointer;order:3;margin-left:auto;flex:none}.k-tgl:focus-visible+.k-mnav-b{outline:3px solid #0b57d0;outline-offset:2px}header .wrap{flex-wrap:wrap;gap:6px 8px}header h1,header h2{font-size:clamp(16px,4.6vw,28px)!important;min-width:0;flex:0 1 auto;letter-spacing:0}header .wrap>div{order:4;flex-basis:100%}header .wrap>img{order:1}header .wrap>h1,header .wrap>h2{order:2}header a.pill{order:2;padding:8px 12px;min-height:44px;font-size:13px}header nav.k-mnav{display:none;order:4;flex-basis:100%;flex-direction:column;align-items:stretch;margin:6px 0 4px}header nav.k-mnav a{display:block;padding:12px 10px;margin:0;border-top:1px solid rgba(127,127,127,.25)}header .k-tgl:checked~nav.k-mnav,header:has(.k-tgl:checked) nav.k-mnav{display:flex}${headerHasCols ? "header .cols{display:flex;flex-wrap:wrap;align-items:center;column-gap:12px}header .cols>div:has(>.k-mnav-b){flex:1 1 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;min-width:0}header .cols .k-mnav-b{order:0}header .cols nav.k-mnav{flex-basis:100%;order:2}header nav.k-mnav a{border-radius:10px;text-align:center}header .cols nav.k-mnav a{border-top:0}header:has(.k-tgl:checked) .cols>div:has(>.k-mnav-b){flex-basis:100%}header .cols>div:has(.k-soc){display:none}header img{max-height:52px;width:auto}" : ""}}`);
        if (headerExact) {
            // Spec 3.4 exact header: burger + panel at <=900px, matching
            // the canvas renderer's mobile panel geometry.
            rawRules.push(`@media(max-width:900px){.k-mnav-b{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border:1px solid rgba(255,255,255,.14);border-radius:12px;background:rgba(255,255,255,.07);cursor:pointer;order:3;margin-left:auto;flex:none}.k-tgl:focus-visible+.k-mnav-b{outline:3px solid #0b57d0;outline-offset:2px}header .wrap{flex-wrap:wrap}header nav.k-mnav{display:none;order:4;flex-basis:100%;flex-direction:column;align-items:stretch;border-top:1px solid rgba(255,255,255,.14);padding:8px 0 14px;margin:0}header nav.k-mnav a{display:flex;align-items:center;min-height:48px;padding:10px 6px;margin:0;border-bottom:1px solid rgba(255,255,255,.06);border-radius:0}header nav.k-mnav a.pill{width:100%;margin-top:10px;justify-content:center}header .k-tgl:checked~nav.k-mnav,header:has(.k-tgl:checked) nav.k-mnav{display:flex}}`);
        }
        // Non-header nav strips scroll horizontally on mobile
        // instead of wrapping raggedly (spec 3.1). Footer navs are
        // excluded: they wrap (see footer nav rule below) so no link
        // is ever clipped off-screen (spec 3.9 spacing audit). The
        // footer rules emit only when a footer actually holds a nav.
        let footerNavUsed = false;
        walkBody(bodyChildren, (node) => {
            if (node.kind === "Container" && node.tag === "FOOTER") {
                walkBody(node.children, (inner) => {
                    if (inner.kind === "Container" && inner.tag === "NAV")
                        footerNavUsed = true;
                });
            }
        });
        rawRules.push(`@media(max-width:760px){nav:not(.k-mnav):not(.callbar){display:flex;flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}nav:not(.k-mnav):not(.callbar) a{flex:none}${footerNavUsed ? "footer nav:not(.k-mnav):not(.callbar){flex-wrap:wrap}" : ""}}`);
        if (footerNavUsed) {
            // Footer nav: a wrapping flex row with even gaps, never a
            // ragged inline wrap with 48px-tall rows (spec 3.9 spacing).
            const footerNav = rule("footer nav");
            addDecl(footerNav, "display", "flex");
            addDecl(footerNav, "flex-wrap", "wrap");
            addDecl(footerNav, "gap", "2px 20px");
            const footerNavA = rule("footer nav a");
            addDecl(footerNavA, "margin-right", "0");
            addDecl(footerNavA, "min-width", "0");
            addDecl(footerNavA, "max-width", "100%");
            addDecl(footerNavA, "overflow-wrap", "anywhere");
        }
    }
    if (used.has("CALLBAR")) {
        const cb = rule(".callbar");
        addDecl(cb, "display", "none");
        const cbRadius = ruleValue("CALLBAR", "RADIUS") ?? "14px";
        const cbSize = ruleValue("CALLBAR", "SIZE");
        const cbBp = headerExact ? 900 : 760;
        // Callbar labels stay on one line (spec 3.9 spacing audit):
        // a wrapped "Call …" label made the bar taller than the body
        // padding reserved for it, covering page content. Three-link
        // bars get a smaller clamp so nowrap labels still fit 390px.
        let cbLinks = 0;
        walkBody(bodyChildren, (node) => {
            if (node.kind === "Container" && node.tag === "CALLBAR") {
                cbLinks += node.children.filter((c) => c.kind === "Link" || c.kind === "Button").length;
            }
        });
        const cbFont = cbLinks >= 3 ? "clamp(12px,3.4vw,15px)" : "clamp(13px,4.2vw,17px)";
        // Reserve space for the fixed bar so it can never cover the
        // last heading/form field (390px audit): --k-callbar-h is the
        // bar's real height — 10px top pad + tallest action (52px
        // min-height, or a custom SIZE at the inherited 1.6
        // line-height when that is taller) + 10px bottom pad + the
        // safe-area inset. The old flat body{padding-bottom:96px}
        // ignored the safe area, so on notched phones (34px inset)
        // the 106px bar covered the last 10px of content, and with no
        // scroll-padding an anchor jump or a focused form field could
        // be scrolled to underneath the bar. Now: body reserves bar +
        // 24px clearance at the page end, and html scroll-padding
        // keeps anchor targets and focused fields 16px clear of the
        // bar. Flat fallbacks first for engines without var()/env().
        // Print drops the bar (fixed elements repeat on every page)
        // and its reserve.
        const cbActionH = cbSize && isSafeValue(cbSize) ? `max(52px,(${minifyValue(cbSize)})*1.6)` : "52px";
        rawRules.push(`@media(max-width:${cbBp}px){:root{--k-callbar-h:calc(20px + ${cbActionH} + env(safe-area-inset-bottom,0px))}.callbar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:60;gap:10px;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));background:rgba(5,15,38,.96)}.callbar a,.callbar button{flex:1 1 0;min-width:0;display:inline-flex;align-items:center;justify-content:center;min-height:52px;border-radius:${isSafeValue(cbRadius) ? minifyValue(cbRadius) : "14px"};font-weight:800;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 10px${cbSize && isSafeValue(cbSize) ? `;font-size:${minifyValue(cbSize)}` : `;font-size:${cbFont}`}}html{scroll-padding-bottom:88px;scroll-padding-bottom:calc(var(--k-callbar-h) + 16px)}body{padding-bottom:96px;padding-bottom:calc(var(--k-callbar-h) + 24px)}}@media print{.callbar{display:none!important}body{padding-bottom:0!important}}`);
    }
    // Social icons + map embed styling must exist on every page that
    // uses them — previously emitted only inside the CAROUSEL block,
    // so a contact page without a carousel got an unstyled map box.
    if (hasSocialIcon)
        rawRules.push(".k-soc{display:inline-flex;vertical-align:middle}.k-soc svg{width:100%;height:100%}a.pill.k-icononly{padding:10px;gap:0;min-width:44px}");
    if (hasMap)
        rawRules.push(".k-map{margin:24px 0;border-radius:16px;overflow:hidden}.k-map iframe{width:100%;height:360px;border:0;display:block}");
    if (used.has("CAROUSEL")) {
        const carTrack = rule(".car-track");
        addDecl(carTrack, "display", "flex");
        addDecl(carTrack, "gap", "18px");
        addDecl(carTrack, "overflow-x", "auto");
        addDecl(carTrack, "scroll-snap-type", "x mandatory");
        addDecl(carTrack, "scrollbar-width", "none");
        addDecl(carTrack, "padding-bottom", "14px");
        addDecl(carTrack, "scroll-behavior", "smooth");
        const carFigure = rule(".car figure");
        addDecl(carFigure, "flex", "0 0 calc((100% - (var(--pv,1) - 1)*18px)/var(--pv,1))");
        addDecl(carFigure, "scroll-snap-align", "start");
        addDecl(carFigure, "margin", "0");
        addDecl(carFigure, "min-width", "0");
        const carSlide = rule(".car .car-slide");
        addDecl(carSlide, "flex", "0 0 calc((100% - (var(--pv,1) - 1)*18px)/var(--pv,1))");
        addDecl(carSlide, "scroll-snap-align", "start");
        addDecl(carSlide, "min-width", "0");
        addDecl(carSlide, "display", "flex");
        const carSlideChild = rule(".car .car-slide>*");
        addDecl(carSlideChild, "flex", "1");
        addDecl(carSlideChild, "min-width", "0");
        addDecl(carSlideChild, "width", "100%");
        addDecl(carSlideChild, "box-sizing", "border-box");
        addDecl(carSlideChild, "overflow", "hidden");
        addDecl(carSlideChild, "display", "flex");
        addDecl(carSlideChild, "flex-direction", "column");
        rawRules.push(".car .car-slide>*>a.pill{margin-top:auto;align-self:flex-start}");
        const carImg = rule(".car figure img");
        addDecl(carImg, "border-radius", "14px");
        const carCap = rule(".car figcaption");
        addDecl(carCap, "padding", "12px 4px 0");
        // Structured slide captions (spec 3.4 NAME/RESULT/DATE/TAG).
        const carName = rule(".car .car-name");
        addDecl(carName, "font-size", "20.8px");
        addDecl(carName, "font-weight", "900");
        addDecl(carName, "line-height", "1.1");
        addDecl(carName, "letter-spacing", ".624px");
        addDecl(carName, "text-transform", "uppercase");
        addDecl(carName, "margin", "0");
        const h3Font = ruleValue("H3", "FONT");
        if (h3Font && isSafeValue(h3Font))
            addDecl(carName, "font-family", minifyValue(h3Font));
        const carResult = rule(".car .car-result");
        addDecl(carResult, "font-size", "15.2px");
        addDecl(carResult, "font-weight", "700");
        addDecl(carResult, "margin", "3px 0 0");
        const carMeta = rule(".car .car-meta");
        addDecl(carMeta, "display", "flex");
        addDecl(carMeta, "justify-content", "space-between");
        addDecl(carMeta, "align-items", "center");
        addDecl(carMeta, "margin", "6px 0 0");
        addDecl(carMeta, "font-size", "14.08px");
        const carTag = rule(".car .car-tag");
        addDecl(carTag, "font-size", "12px");
        addDecl(carTag, "font-weight", "800");
        addDecl(carTag, "padding", "3px 10px");
        addDecl(carTag, "border-radius", "999px");
        addDecl(carTag, "line-height", "1.6");
        addDecl(carTag, "white-space", "nowrap");
        const carCtl = rule(".car-ctl");
        addDecl(carCtl, "display", "flex");
        addDecl(carCtl, "align-items", "center");
        addDecl(carCtl, "gap", "14px");
        addDecl(carCtl, "margin-top", "6px");
        const carBtn = rule(".car-prev,.car-next");
        addDecl(carBtn, "width", "48px");
        addDecl(carBtn, "height", "48px");
        addDecl(carBtn, "border-radius", "50%");
        addDecl(carBtn, "border", "1px solid #999");
        addDecl(carBtn, "background", "transparent");
        addDecl(carBtn, "color", "inherit");
        addDecl(carBtn, "font-size", "22px");
        addDecl(carBtn, "cursor", "pointer");
        const carDots = rule(".car-dots");
        addDecl(carDots, "display", "flex");
        addDecl(carDots, "gap", "8px");
        addDecl(carDots, "flex", "1");
        addDecl(carDots, "justify-content", "center");
        const carDot = rule(".car-dot");
        addDecl(carDot, "width", "12px");
        addDecl(carDot, "height", "12px");
        addDecl(carDot, "border-radius", "50%");
        addDecl(carDot, "border", "0");
        addDecl(carDot, "padding", "0");
        addDecl(carDot, "background", "#999");
        addDecl(carDot, "cursor", "pointer");
        addDecl(carDot, "min-height", "0");
        addDecl(carDot, "flex", "none");
        const carDotActive = rule(".car-dot.active");
        addDecl(carDotActive, "background", btnBg);
        rawRules.push(`@media(max-width:760px){.car figure,.car .car-slide{flex-basis:100%}}`);
        if (overlayCarousel) {
            // CONTROLS "overlay": arrows at the sides and dots along
            // the bottom edge, absolutely positioned over the slides.
            // The control layer itself is click-through; only the
            // buttons/dots take pointer events, so slide links stay live.
            const carOverlay = rule(".car-overlay");
            addDecl(carOverlay, "position", "relative");
            const carOverlayTrack = rule(".car-overlay .car-track");
            addDecl(carOverlayTrack, "padding-bottom", "0");
            const carOverlayCtl = rule(".car-overlay .car-ctl");
            addDecl(carOverlayCtl, "position", "absolute");
            addDecl(carOverlayCtl, "inset", "0");
            addDecl(carOverlayCtl, "margin", "0");
            addDecl(carOverlayCtl, "padding", "0 12px 14px");
            addDecl(carOverlayCtl, "pointer-events", "none");
            addDecl(carOverlayCtl, "z-index", "2");
            const carOverlayBtn = rule(".car-overlay .car-prev,.car-overlay .car-next");
            addDecl(carOverlayBtn, "pointer-events", "auto");
            addDecl(carOverlayBtn, "flex", "none");
            const carOverlayDots = rule(".car-overlay .car-dots");
            addDecl(carOverlayDots, "align-self", "flex-end");
            addDecl(carOverlayDots, "pointer-events", "auto");
        }
    }
    if (pillLink) {
        const pill = rule("a.pill");
        addDecl(pill, "display", "inline-flex");
        addDecl(pill, "align-items", "center");
        addDecl(pill, "justify-content", "center");
        addDecl(pill, "padding", "12px 22px");
        addDecl(pill, "border-radius", "999px");
        addDecl(pill, "text-decoration", "none");
        addDecl(pill, "font-weight", "700");
        addDecl(pill, "min-height", "48px");
        addDecl(pill, "text-align", "center");
        addDecl(pill, "gap", "12.4px");
        addDecl(pill, "line-height", "1.6");
        const pillIc = rule("a.pill img.k-ic,button img.k-ic");
        addDecl(pillIc, "flex", "none");
        // Adjacent pill buttons must never touch or overlap (spec 3.9
        // spacing audit): body pills carry a 12px gutter right and
        // below, so wrapped rows keep clear separation. Header/callbar
        // pills are laid out by their own flex containers.
        const mainPill = rule("main a.pill");
        addDecl(mainPill, "margin", "0 12px 12px 0");
    }
    if (bgImage) {
        const bgsec = rule(".k-bgsec");
        addDecl(bgsec, "position", "relative");
        addDecl(bgsec, "overflow", "hidden");
        const kbg = rule(".k-bg");
        addDecl(kbg, "position", "absolute");
        addDecl(kbg, "inset", "0");
        addDecl(kbg, "width", "100%");
        addDecl(kbg, "height", "100%");
        addDecl(kbg, "object-fit", "cover");
        const kov = rule(".k-ov");
        addDecl(kov, "position", "absolute");
        addDecl(kov, "inset", "0");
        const bgWrap = rule(".k-bgsec>.wrap");
        addDecl(bgWrap, "position", "relative");
    }
    // Responsive heading scale (spec 3.0): large display headings
    // shrink on narrow screens, matching the canvas target.
    {
        const scaled = [];
        for (const [sel, tag] of [["h1", "H1"], ["h2", "H2"]]) {
            const size = ruleValue(tag, "SIZE");
            const px = size ? parseFloat(size) : NaN;
            if (Number.isFinite(px) && px > 40) {
                scaled.push(`${sel}{font-size:${Math.max(20, Math.round(px * 0.55))}px}`);
            }
        }
        if (scaled.length > 0)
            rawRules.push(`@media(max-width:760px){${scaled.join("")}}`);
    }
    if (used.has("NAV") || used.has("LINK")) {
        const nav = rule("nav a");
        addDecl(nav, "margin-right", "16px");
        addDecl(nav, "text-decoration", "none");
        // Tap targets (spec 3.6 QA): nav links are primary controls, so
        // they carry vertical padding to reach the 44px target height.
        addDecl(nav, "padding", "10px 6px");
        addDecl(nav, "display", "inline-block");
        // Spec 3.4: plain links are block-level (canvas pitch model);
        // nav links stay inline. LINK rule metrics size the nav.
        const plain = rule("a.k-link");
        // Block links are CTA tap targets: a 44px minimum height
        // keeps them inside the QA tap-target budget.
        addDecl(plain, "display", "block");
        addDecl(plain, "min-height", "44px");
        const linkMb = ruleValue("LINK", "MARGINBOTTOM");
        if (linkMb && isSafeValue(linkMb))
            addDecl(plain, "margin-bottom", minifyValue(linkMb));
        const navPlain = rule("nav a.k-link");
        addDecl(navPlain, "display", "inline-flex");
        addDecl(navPlain, "align-items", "center");
        addDecl(navPlain, "margin-bottom", "0");
        const linkSize = ruleValue("LINK", "SIZE");
        if (linkSize && isSafeValue(linkSize))
            addDecl(nav, "font-size", minifyValue(linkSize));
        const linkWeight = ruleValue("LINK", "WEIGHT");
        if (linkWeight && isSafeValue(linkWeight))
            addDecl(nav, "font-weight", minifyValue(linkWeight));
        if (headerExact) {
            addDecl(nav, "padding", "12px");
            addDecl(nav, "border-radius", "10px");
            addDecl(nav, "min-height", "44px");
            addDecl(nav, "margin-right", "4px");
            const navHover = rule("header nav a:hover");
            addDecl(navHover, "background", "rgba(255,255,255,.08)");
            addDecl(navHover, "color", "#fff");
        }
    }
    if (used.has("BUTTON")) {
        const button = rule("button");
        addDecl(button, "border", "0");
        addDecl(button, "padding", "12px 22px");
        addDecl(button, "min-height", "48px");
        addDecl(button, "cursor", "pointer");
        addDecl(button, "font-size", "16px");
        addDecl(button, "display", "inline-flex");
        addDecl(button, "align-items", "center");
        addDecl(button, "justify-content", "center");
        addDecl(button, "line-height", "1.6");
        addDecl(button, "font-family", "inherit");
        if (darkButton) {
            const dark = rule("button.dark");
            addDecl(dark, "background", "#282A35");
            addDecl(dark, "color", "#fff");
        }
        if (outlineButton) {
            const outline = rule("button.outline");
            addDecl(outline, "background", "transparent");
            addDecl(outline, "border", `2px solid ${btnBg}`);
            addDecl(outline, "color", btnBg);
        }
        if (pillButton) {
            const pill = rule("button.pill");
            addDecl(pill, "border-radius", "999px");
        }
    }
    if (used.has("SIDEBAR")) {
        const sbWidth = ruleValue("SIDEBAR", "WIDTH") ?? "250px";
        const aside = rule("aside");
        addDecl(aside, "width", sbWidth);
        addDecl(aside, "float", "left");
        addDecl(aside, "background", ruleValue("SIDEBAR", "BACKGROUND") ?? "#E7E9EB");
        // Sidebar rhythm (spec 3.9 spacing audit): inset panel padding so
        // link highlights sit inside the panel edge; SIDEBAR PADDING wins.
        const sbPad = ruleValue("SIDEBAR", "PADDING");
        addDecl(aside, "padding", sbPad && isSafeValue(sbPad) ? minifyValue(sbPad) : "24px 12px");
        const asideH3 = rule("aside h3");
        addDecl(asideH3, "padding", "8px 12px");
        addDecl(asideH3, "margin", "0");
        const asideA = rule("aside a");
        addDecl(asideA, "display", "block");
        addDecl(asideA, "padding", "10px 12px");
        addDecl(asideA, "text-decoration", "none");
        addDecl(asideA, "color", "inherit");
        const asideActive = rule("aside a.active");
        // Spec 3.9: honour LINK ACTIVEBACKGROUND in the sidebar too
        // (a translucent wash keeps the inherited text colour readable;
        // the solid button colour pairs with white text).
        const asideActiveBg = ruleValue("LINK", "ACTIVEBACKGROUND");
        if (asideActiveBg && isSafeValue(asideActiveBg)) {
            addDecl(asideActive, "background", minifyValue(asideActiveBg));
            addDecl(asideActive, "color", "inherit");
        }
        else {
            addDecl(asideActive, "background", btnBg);
            addDecl(asideActive, "color", "#fff");
        }
        if (used.has("MAIN")) {
            const main = rule("main");
            const px = parseFloat(sbWidth);
            addDecl(main, "margin-left", Number.isFinite(px) ? `${px + 32}px` : "282px");
        }
        // Media queries need nested braces, so they are emitted raw.
        const sbB = rule(".k-sb-b");
        addDecl(sbB, "display", "none");
        rawRules.push(`@media(max-width:760px){aside{width:100%;float:none;padding:0}main{margin-left:0}.k-sb-b{display:flex;align-items:center;justify-content:space-between;padding:14px 20px;font-weight:700;cursor:pointer}.k-tgl:focus-visible+.k-sb-b{outline:3px solid #0b57d0;outline-offset:-3px}aside .sb-links{display:none;padding-bottom:10px}aside .k-tgl:checked~.sb-links{display:block}}`);
    }
    if (used.has("CODE")) {
        const pre = rule("pre");
        addDecl(pre, "background", ruleValue("CODE", "BACKGROUND") ?? "#fff");
        addDecl(pre, "border-left", `5px solid ${linkColor}`);
        addDecl(pre, "padding", "16px 18px");
        addDecl(pre, "overflow-x", "auto");
        addDecl(pre, "max-width", "100%");
        const codeBg = ruleValue("CODE", "BACKGROUND") ?? "#fff";
        const codeChrome = (() => {
            let found = false;
            const walkC = (nodes) => {
                for (const n of nodes) {
                    if (n.kind === "Leaf" && n.tag === "CODE" && (n.codeTitle !== undefined || n.highlight))
                        found = true;
                    if (n.kind === "Container")
                        walkC(n.children);
                }
            };
            walkC(ast.page?.body?.children ?? []);
            return found;
        })();
        if (codeChrome) {
            const codeDark = (() => {
                const m = /^#([0-9a-fA-F]{6})$/.exec(codeBg.trim());
                if (!m)
                    return false;
                const v = parseInt(m[1], 16);
                return (0.299 * (v >> 16 & 255) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)) / 255 < 0.45;
            })();
            const codewin = rule(".codewin");
            addDecl(codewin, "border", "1px solid #dddddd");
            addDecl(codewin, "border-radius", "8px");
            addDecl(codewin, "overflow", "hidden");
            addDecl(codewin, "margin", "0 0 16px");
            const codebar = rule(".codebar");
            addDecl(codebar, "display", "flex");
            addDecl(codebar, "align-items", "center");
            addDecl(codebar, "gap", "7px");
            addDecl(codebar, "padding", "9px 12px");
            addDecl(codebar, "background", codeDark ? "rgba(255,255,255,0.08)" : "rgba(127,127,127,0.12)");
            addDecl(codebar, "font-size", "13px");
            addDecl(codebar, "font-weight", "700");
            const cdot = rule(".cdot");
            addDecl(cdot, "width", "11px");
            addDecl(cdot, "height", "11px");
            addDecl(cdot, "border-radius", "50%");
            addDecl(cdot, "background", "#e8262f");
            addDecl(rule(".cdot:nth-child(2)"), "background", "#f5a623");
            addDecl(rule(".cdot:nth-child(3)"), "background", "#1faa55");
            addDecl(rule(".codetitle"), "margin-left", "6px");
            addDecl(rule(".codewin pre"), "margin", "0");
            addDecl(rule(".codewin pre"), "border-left", "none");
            addDecl(rule(".codewin pre"), "border-radius", "0");
            addDecl(rule(".tk-k"), "color", codeDark ? "#ff7b72" : "#cf222e");
            addDecl(rule(".tk-s"), "color", codeDark ? "#a5d6ff" : "#0a3069");
            addDecl(rule(".tk-c"), "color", codeDark ? "#8b949e" : "#6e7781");
            addDecl(rule(".tk-n"), "color", codeDark ? "#79c0ff" : "#0550ae");
        }
        addDecl(pre, "font-family", "Consolas,'Courier New',monospace");
        addDecl(pre, "line-height", "1.6");
    }
    if (used.has("TABLE")) {
        const table = rule("table");
        addDecl(table, "border-collapse", "collapse");
        addDecl(table, "width", "100%");
        const th = rule("th");
        // Spec 3.9: the header row follows the TABLE rule when set and
        // otherwise pairs the button background with the button text
        // colour — never white-on-white with a light button theme.
        const tableBg = ruleValue("TABLE", "BACKGROUND");
        const tableFg = ruleValue("TABLE", "COLOR");
        const btnFg = ruleValue("BUTTON", "COLOR") ?? "#fff";
        addDecl(th, "background", tableBg && isSafeValue(tableBg) ? minifyValue(tableBg) : btnBg);
        addDecl(th, "color", tableFg && isSafeValue(tableFg) ? minifyValue(tableFg) : tableBg ? "inherit" : btnFg);
        addDecl(th, "text-align", "left");
        // Header cells follow the CELL rule's padding so header and body
        // rows share one cell rhythm (spec 3.9 spacing audit).
        const cellPad = ruleValue("CELL", "PADDING");
        const cellPadding = cellPad && isSafeValue(cellPad) ? minifyValue(cellPad) : "10px 14px";
        addDecl(th, "padding", cellPadding);
        const td = rule("td");
        addDecl(td, "padding", cellPadding);
        addDecl(td, "border-bottom", "1px solid rgba(127,127,127,0.25)");
        const zebra = rule("tr:nth-child(even) td");
        addDecl(zebra, "background", "rgba(127,127,127,0.07)");
        // Spec 3.9: tables stay readable on phones — smaller type and
        // tighter cells, and the table scrolls sideways inside its own
        // box instead of pushing the page wider than the screen
        // (device-matrix audit: 320px overflow).
        rawRules.push(`@media(max-width:760px){table{display:block;overflow-x:auto;max-width:100%;font-size:13px;-webkit-overflow-scrolling:touch}th,td{padding:8px 8px;overflow-wrap:break-word}}`);
    }
    if (used.has("SECTION") && ruleValue("SECTION", "BACKGROUND")) {
        const section = rule("section");
        addDecl(section, "padding", "16px 20px");
        addDecl(section, "border-radius", ruleValue("SECTION", "RADIUS") ?? "6px");
        addDecl(section, "margin", "16px 0");
    }
    if (bandSection) {
        // Full-bleed band sections (spec 3.0): square corners, no
        // outer margin; vertical padding comes from the section rule
        // or the instance style.
        const band = rule("section.band");
        addDecl(band, "border-radius", "0");
        addDecl(band, "margin", "0");
        addDecl(band, "padding-left", "0");
        addDecl(band, "padding-right", "0");
    }
    if (fullbleedSection) {
        // FULLBLEED "true": the section spans the viewport width,
        // breaking out of the centred content column even when
        // nested inside it. Inner content stays in .wrap unless
        // PADDING "0" opens it edge-to-edge (.k-fullbleed-open).
        const fb = rule("section.k-fullbleed");
        addDecl(fb, "width", "100vw");
        addDecl(fb, "margin-left", "calc(50% - 50vw)");
        addDecl(fb, "margin-right", "calc(50% - 50vw)");
        addDecl(fb, "border-radius", "0");
        const fbOpen = rule("section.k-fullbleed>.wrap.k-fullbleed-open");
        addDecl(fbOpen, "max-width", "none !important");
        addDecl(fbOpen, "padding-left", "0 !important");
        addDecl(fbOpen, "padding-right", "0 !important");
    }
    if (used.has("IMAGE")) {
        const img = rule("img");
        addDecl(img, "max-width", "100%");
        addDecl(img, "height", "auto");
    }
    if (used.has("FORM") || used.has("INPUT")) {
        const label = rule("form label");
        addDecl(label, "display", "block");
        // 8-point rhythm (spec 3.9 spacing audit): 16px above each
        // label, 8px between label and field.
        addDecl(label, "margin", "16px 0 8px");
        addDecl(label, "font-weight", "600");
        const input = rule("form input");
        addDecl(input, "width", "100%");
        addDecl(input, "box-sizing", "border-box");
        addDecl(input, "padding", "12px");
        addDecl(input, "border", "1px solid #ccc");
        addDecl(input, "border-radius", "6px");
        // Tap targets (spec 3.6 QA): fields are at least 48px tall.
        addDecl(input, "min-height", "48px");
        addDecl(input, "font-size", "16px");
        const select = rule("form select");
        addDecl(select, "width", "100%");
        addDecl(select, "box-sizing", "border-box");
        addDecl(select, "padding", "12px");
        addDecl(select, "border", "1px solid #ccc");
        addDecl(select, "border-radius", "6px");
        addDecl(select, "background", "#fff");
        addDecl(select, "min-height", "48px");
        addDecl(select, "font-size", "16px");
        const textarea = rule("form textarea");
        addDecl(textarea, "width", "100%");
        addDecl(textarea, "box-sizing", "border-box");
        addDecl(textarea, "padding", "12px");
        addDecl(textarea, "border", "1px solid #ccc");
        addDecl(textarea, "border-radius", "6px");
        addDecl(textarea, "min-height", "96px");
        addDecl(textarea, "font-size", "16px");
        addDecl(textarea, "font-family", "inherit");
        addDecl(input, "font-family", "inherit");
        addDecl(select, "font-family", "inherit");
        const fieldFocus = rule("form input:focus,form select:focus,form textarea:focus");
        addDecl(fieldFocus, "outline", "3px solid rgba(43,127,255,.55)");
        addDecl(fieldFocus, "outline-offset", "0");
    }
    // Footer band colours (spec 3.10.1): the FOOTER element rule,
    // the footer container's own props and its classes all paint the
    // band; resolve them once so the badge and footer links can
    // follow the band instead of the page background.
    const footerBand = (() => {
        let footerNode;
        walkBody(bodyChildren, (node) => {
            if (footerNode === undefined && node.kind === "Container" && node.tag === "FOOTER")
                footerNode = node;
        });
        const classValue = (name) => {
            if (footerNode === undefined || footerNode.kind !== "Container")
                return undefined;
            const classProp = (footerNode.props ?? []).find((p) => p.name.toUpperCase() === "CLASS");
            if (!classProp || typeof classProp.value !== "string")
                return undefined;
            const defs = page?.styles?.classes ?? [];
            const byName = new Map(defs.map((d) => [d.name, d]));
            const merged = new Map();
            const apply = (cls, seen) => {
                if (seen.has(cls))
                    return;
                seen.add(cls);
                const def = byName.get(cls);
                if (!def)
                    return;
                if (def.extends)
                    apply(def.extends, seen);
                for (const p of def.props) {
                    if (typeof p.value === "string")
                        merged.set(p.name.toUpperCase(), p.value);
                }
            };
            for (const cls of classProp.value.split(/\s+/).filter(Boolean))
                apply(cls, new Set());
            return merged.get(name);
        };
        const nodeValue = (name) => footerNode !== undefined && footerNode.kind === "Container"
            ? propVal(footerNode.props, name)
            : undefined;
        return {
            bg: nodeValue("BACKGROUND") ?? classValue("BACKGROUND") ?? ruleValue("FOOTER", "BACKGROUND"),
            fg: nodeValue("COLOR") ?? classValue("COLOR") ?? ruleValue("FOOTER", "COLOR"),
        };
    })();
    // Footer links (spec 3.10.1): like header links, footer links
    // inherit the band text colour — the LINK rule colour is tuned
    // for the page background and is unreadable on a dark footer.
    // Tap targets (spec 3.6 QA): footer links are controls too;
    // give them the 44px target height so they stay tappable on
    // phones regardless of font metrics.
    if (used.has("FOOTER")) {
        const footerA = rule("footer a");
        addDecl(footerA, "color", "inherit");
        addDecl(footerA, "display", "inline-flex");
        addDecl(footerA, "align-items", "center");
        addDecl(footerA, "min-height", "48px");
        addDecl(footerA, "text-decoration", "none");
        // Plain footer links stack as a tidy list, not 48px pills
        // separated by flow margins — but they are still tap
        // targets, so the list rows keep the 44px minimum height
        // (and width, for short footer-nav labels) with the text
        // centred in the row. Dropping the minimum here rendered
        // 41px rows (17px × 1.6 line-height + 14px padding) that
        // failed the engine QA tap-target check on every page.
        if (footerPlainLink)
            rawRules.push("footer a.k-link{display:flex;align-items:center;min-height:44px;min-width:44px;margin:0;padding:7px 0}");
    }
    // Proof badge (HEAD BADGE TRUE): one small footer rule, emitted
    // only when the badge is rendered — zero cost otherwise.
    const badgeProp = page?.head?.props.find((p) => p.name.toUpperCase() === "BADGE");
    const badgeOn = badgeProp !== undefined &&
        (badgeProp.value === true ||
            (typeof badgeProp.value === "string" && badgeProp.value.trim().toUpperCase() === "TRUE"));
    if (badgeOn) {
        const badge = rule(".kelik-badge");
        addDecl(badge, "text-align", "center");
        addDecl(badge, "padding", "18px");
        addDecl(badge, "font-size", "13px");
        // Spec 3.10.1: the badge extends the footer band — same
        // background, readable text — instead of sitting on a
        // body-coloured strip below a dark footer.
        if (footerBand.bg !== undefined && isSafeValue(footerBand.bg)) {
            addDecl(badge, "background", minifyValue(footerBand.bg));
            const fg = footerBand.fg !== undefined && isSafeValue(footerBand.fg)
                ? minifyValue(footerBand.fg)
                : (contrastRatio("#ffffff", footerBand.bg) ?? 0) >= (contrastRatio("#000000", footerBand.bg) ?? 0)
                    ? "#ffffff"
                    : "#000000";
            addDecl(badge, "color", fg);
        }
        const badgeLink = rule(".kelik-badge a");
        addDecl(badgeLink, "color", "inherit");
        // No stray body-coloured strip between footer and badge
        // (spec 3.9 spacing audit): the footer's last block must not
        // collapse its bottom margin through the footer edge.
        const footerLast = rule("footer>:last-child,footer .wrap>:last-child");
        addDecl(footerLast, "margin-bottom", "0");
    }
    // User styles: global props land on body, rules merge into the
    // matching base rule when one exists (fewer bytes than repeating
    // the selector), otherwise they open a new rule.
    const style = page?.style;
    if (style) {
        applyProps(bodyDecls, style.props, { global: true });
    }
    {
        // A HEADER with a BACKGROUND is a full-bleed band (spec 3.0):
        // the header spans the viewport and its .wrap lays the brand
        // and nav out on one row. Spec 3.9: a HEADER with a NAV gets
        // the same one-row layout even without a band.
        if (headerBand || headerHasNav) {
            const headerWrap = rule("header .wrap");
            addDecl(headerWrap, "display", "flex");
            addDecl(headerWrap, "align-items", "center");
            // One row on desktop: brand, nav (incl. social links) and
            // CTA shrink instead of wrapping into a 2x2 block. The
            // mobile media queries below re-enable wrapping (burger).
            addDecl(headerWrap, "flex-wrap", "nowrap");
            const headerWrapChild = rule("header .wrap>*");
            addDecl(headerWrapChild, "min-width", "0");
            addDecl(headerWrap, "gap", headerExact ? "18px" : "8px 26px");
            addDecl(headerWrap, "padding-top", "10px");
            addDecl(headerWrap, "padding-bottom", "10px");
            if (headerHasNav) {
                const headerNav = rule("header nav");
                addDecl(headerNav, "margin-left", "auto");
            }
            if (headerExact) {
                addDecl(headerWrap, "min-height", `${headerHeight}px`);
                addDecl(headerWrap, "box-sizing", "border-box");
                const header = rule("header");
                const hb = ruleValue("HEADER", "BORDERBOTTOM");
                if (hb && isSafeValue(hb))
                    addDecl(header, "border-bottom", minifyValue(hb));
                const blur = ruleValue("HEADER", "BLUR");
                if (blur && /^[0-9.]+px$/.test(blur.trim())) {
                    addDecl(header, "backdrop-filter", `blur(${blur.trim()})`);
                    addDecl(header, "-webkit-backdrop-filter", `blur(${blur.trim()})`);
                }
            }
            // The header brand heading is sized as a brand, not a page
            // title, whether the author tagged it H1 or H2 (H2 brand +
            // H1 page title is the accessible outline). Spec 3.4: the
            // HEADER rule's type props size the brand exactly.
            const headerH1 = rule("header h1,header h2");
            const brandSize = ruleValue("HEADER", "SIZE");
            addDecl(headerH1, "font-size", brandSize && isSafeValue(brandSize) ? minifyValue(brandSize) : "28px");
            addDecl(headerH1, "margin", "0");
            const brandFont = ruleValue("HEADER", "FONT");
            if (brandFont && isSafeValue(brandFont))
                addDecl(headerH1, "font-family", minifyValue(brandFont));
            const brandWeight = ruleValue("HEADER", "WEIGHT");
            if (brandWeight && isSafeValue(brandWeight))
                addDecl(headerH1, "font-weight", minifyValue(brandWeight));
            const brandLs = ruleValue("HEADER", "LETTERSPACING");
            if (brandLs && isSafeValue(brandLs))
                addDecl(headerH1, "letter-spacing", minifyValue(brandLs));
            const brandLh = ruleValue("HEADER", "LINEHEIGHT");
            if (brandLh && isSafeValue(brandLh))
                addDecl(headerH1, "line-height", minifyValue(brandLh));
            if (headerExact)
                addDecl(headerH1, "text-transform", "uppercase");
            const headerNav = rule("header nav");
            addDecl(headerNav, "margin-left", "auto");
            // Nav links (incl. social icon links) stay on one line:
            // the nav shrinks (min-width:0) and scrolls internally
            // rather than wrapping links 2x2 on desktop.
            addDecl(headerNav, "display", "flex");
            if (headerExact) {
                // Exact-parity headers keep the one-line scrolling nav.
                addDecl(headerNav, "flex-wrap", "nowrap");
                addDecl(headerNav, "overflow-x", "auto");
                addDecl(headerNav, "scrollbar-width", "none");
            }
            else {
                // Generated sites: nav links wrap to a second line instead
                // of clipping/truncating ("Manua…") when many pages or long
                // labels (12-page Apex) exceed the header width.
                addDecl(headerNav, "flex-wrap", "wrap");
                addDecl(headerNav, "overflow-x", "visible");
                addDecl(headerNav, "justify-content", "flex-end");
                addDecl(headerNav, "row-gap", "2px");
            }
            addDecl(headerNav, "min-width", "0");
            if (headerExact) {
                addDecl(headerNav, "gap", "4px");
            }
            const headerNavA = rule("header nav a");
            addDecl(headerNavA, "flex", "none");
            addDecl(headerNavA, "white-space", "nowrap");
            // Social links grouped in a header DIV (not a NAV) get the
            // same one-line treatment — emitted only when the header
            // actually carries social/icon links.
            if (headerSocial) {
                const headerSocialDiv = rule("header .wrap>div:has(>nav a .k-soc)");
                addDecl(headerSocialDiv, "display", "flex");
                addDecl(headerSocialDiv, "flex-wrap", "nowrap");
                addDecl(headerSocialDiv, "align-items", "center");
                addDecl(headerSocialDiv, "min-width", "0");
                addDecl(headerSocialDiv, "overflow-x", "auto");
                addDecl(headerSocialDiv, "scrollbar-width", "none");
                const headerSocialA = rule("header .wrap>div:has(>nav a .k-soc) a");
                addDecl(headerSocialA, "flex", "none");
                addDecl(headerSocialA, "white-space", "nowrap");
            }
            if (headerSocial) {
                // Social icon nav must never clip its first icon: a
                // right-aligned overflow-x:auto nav hides the leftmost
                // icon (Facebook vanished on MAK). Icons are small and
                // fixed-count, so let them show in full.
                const headerSocialNav = rule("header nav:has(a .k-soc)");
                addDecl(headerSocialNav, "overflow-x", "visible");
                addDecl(headerSocialNav, "justify-content", "flex-end");
            }
            const headerA = rule("header a");
            addDecl(headerA, "color", "inherit");
            addDecl(headerA, "text-decoration", "none");
            // Tap targets (spec 3.6 QA): the brand link is a primary
            // control; pad it to the 44px target height.
            const headerBrand = rule("header .wrap>a");
            addDecl(headerBrand, "padding", "10px 4px");
            addDecl(headerBrand, "display", "inline-block");
            if (!headerExact) {
                // Brand + call pill keep one line; nav wraps around them.
                addDecl(headerBrand, "white-space", "nowrap");
                addDecl(headerBrand, "flex", "none");
            }
            const headerActive = rule("header nav a.active");
            const activeBg = ruleValue("LINK", "ACTIVEBACKGROUND");
            addDecl(headerActive, "background", activeBg && isSafeValue(activeBg) ? minifyValue(activeBg) : "rgba(43,127,255,0.18)");
            addDecl(headerActive, "border-radius", "10px");
            addDecl(headerActive, "padding", headerExact ? "12px" : "10px 12px");
            if (headerExact)
                addDecl(headerActive, "color", "#fff");
        }
        if (headerSticky) {
            const header = rule("header");
            addDecl(header, "position", "sticky");
            addDecl(header, "top", "0");
            addDecl(header, "z-index", "50");
        }
        for (const styleRule of style?.rules ?? []) {
            const selector = selectorFor(styleRule.selector);
            if (!selector)
                continue;
            applyProps(rule(selector), styleRule.props, { selector: styleRule.selector.toUpperCase() });
        }
    }
    let css = "";
    for (const [selector, decls] of rules) {
        if (decls.size === 0)
            continue;
        css += `${selector}{`;
        let first = true;
        for (const [prop, value] of decls) {
            css += `${first ? "" : ";"}${prop}:${value}`;
            first = false;
        }
        css += "}";
    }
    // User classes (spec 3.4): real CSS classes, EXTENDS flattened,
    // deterministic source order. Cascade: element rules (above) <
    // classes < instance inline styles. Variants: states + breakpoints.
    const referencedClasses = new Set();
    walkBody(bodyChildren, (node) => {
        const props = node.props ?? [];
        for (const p of props) {
            if (p.name.toUpperCase() === "CLASS" && typeof p.value === "string") {
                for (const n of p.value.split(/\s+/).filter(Boolean))
                    referencedClasses.add(n);
            }
        }
    });
    for (const def of page?.styles?.classes ?? []) {
        if (def.extends)
            referencedClasses.add(def.extends);
    }
    const classDefs = withUtilityClasses(page?.styles?.classes ?? [], referencedClasses);
    const classByName = new Map(classDefs.map((c) => [c.name, c]));
    const mobileMedia = [];
    const tabletMedia = [];
    const classMobile = [];
    const classTablet = [];
    for (const def of classDefs) {
        if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(def.name))
            continue;
        const flat = flattenClass(def, classByName, new Set());
        const base = new Map();
        applyProps(base, flat.base, { classRule: true });
        // Structural class props that styleDecls does not map.
        const baseMap = new Map();
        for (const p of flat.base)
            if (typeof p.value === "string")
                baseMap.set(p.name.toUpperCase(), p.value);
        const va = (baseMap.get("VALIGN") ?? "").trim().toLowerCase();
        if (va === "center")
            addDecl(base, "align-items", "center");
        else if (va === "bottom")
            addDecl(base, "align-items", "end");
        else if (va === "top")
            addDecl(base, "align-items", "start");
        if ((baseMap.get("JUSTIFY") ?? "").trim().toLowerCase() === "space-between") {
            addDecl(base, "justify-content", "space-between");
        }
        if ((baseMap.get("WRAP") ?? "").trim().toLowerCase() === "true") {
            addDecl(base, "display", "flex");
            addDecl(base, "flex-wrap", "wrap");
        }
        const ratios = parseRatios(baseMap.get("RATIOS"));
        if (ratios)
            addDecl(base, "grid-template-columns", ratios.join(" "));
        const hasLift = ["hover", "active", "focus"].some((k) => (flat.variants[k] ?? []).some((p) => ["LIFT", "SCALE", "ROTATE", "SKEWX", "SKEWY", "FLIP", "TRANSLATEX", "TRANSLATEY"].includes(p.name.toUpperCase())));
        if (hasLift && !base.has("transition"))
            addDecl(base, "transition", "transform .15s ease");
        if (base.size > 0)
            css += `.${def.name}{${declsToCss(base)}}`;
        for (const [kind, pseudo] of [["hover", ":hover"], ["active", ":active"], ["focus", ":focus-visible"]]) {
            const variantProps = flat.variants[kind];
            if (!variantProps || variantProps.length === 0)
                continue;
            const decls = new Map();
            applyProps(decls, variantProps, { classRule: true });
            if (decls.size > 0)
                css += `.${def.name}${pseudo}{${declsToCss(decls)}}`;
        }
        for (const [kind, bucket] of [["mobile", classMobile], ["tablet", classTablet]]) {
            const variantProps = flat.variants[kind];
            if (!variantProps || variantProps.length === 0)
                continue;
            const decls = new Map();
            applyProps(decls, variantProps, { classRule: true });
            const vMap = new Map();
            for (const p of variantProps)
                if (typeof p.value === "string")
                    vMap.set(p.name.toUpperCase(), p.value);
            const vRatios = parseRatios(vMap.get("RATIOS"));
            if (vRatios)
                addDecl(decls, "grid-template-columns", vRatios.join(" "));
            if (decls.size > 0)
                bucket.push(`.${def.name}{${declsToCss(decls)}}`);
        }
    }
    // Generated classes (breakpoint/structural instance styling).
    for (const gc of genClasses.values()) {
        if (gc.base.size > 0)
            css += `.${gc.name}{${declsToCss(gc.base)}}`;
        for (const extra of gc.extra)
            css += extra;
        if (gc.mobile.size > 0)
            mobileMedia.push(`.${gc.name}{${declsToCss(gc.mobile)}}`);
        if (gc.tablet.size > 0)
            tabletMedia.push(`.${gc.name}{${declsToCss(gc.tablet)}}`);
    }
    for (const raw of rawRules)
        css += raw;
    // Breakpoint overrides last (class variants under instance gen
    // classes, matching the canvas cascade).
    const tabletAll = [...classTablet, ...tabletMedia];
    if (tabletAll.length > 0) {
        css += `@media(min-width:761px) and (max-width:1024px){${tabletAll.join("")}}`;
    }
    const mobileAll = [...classMobile, ...mobileMedia];
    if (mobileAll.length > 0) {
        css += `@media(max-width:760px){${mobileAll.join("")}}`;
    }
    // Smoothness (spec 3.4): smooth anchor scrolling, a 250ms
    // page-enter fade/slide, 120ms pressed feedback — all disabled
    // under prefers-reduced-motion, matching the canvas runtime.
    // Pressed-state rules ship only when the page has controls.
    const hasControls = used.has("BUTTON") || used.has("LINK") || used.has("INPUT");
    css +=
        "html{scroll-behavior:smooth}" +
            "@keyframes k-enter{from{opacity:0;translate:0 8px}}" +
            "body{animation:k-enter .25s ease-out}" +
            (hasControls
                ? "a.pill,button{transition:transform .12s,background .15s,border-color .15s}" +
                    "a.pill:active,button:active{transform:scale(.97)}"
                : "") +
            "@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}body{animation:none}" +
            (hasControls
                ? "a.pill,button{transition:none}a.pill:active,button:active{transform:none}"
                : "") +
            (used.has("CAROUSEL") ? ".car-track{scroll-behavior:auto}" : "") +
            "}";
    // Kelik Data panels (spec 3.3): appended only when the page
    // declares DATA tables, so non-data pages stay byte-identical.
    if ((page?.data.length ?? 0) > 0)
        css += DATA_CSS;
    // Spec 3.6: accessibility baseline (skip link, focus ring) on
    // every page; widget CSS only when interactions are used.
    css += BASE_A11Y_CSS;
    const ixInv = interactionInventory(ast);
    if (ixInv.kinds.length > 0)
        css += INTERACTIONS_CSS;
    // REVEALDURATION/REVEALDELAY ride --k-reveal-* custom properties
    // (styleDecls); this rule, after INTERACTIONS_CSS at equal
    // specificity, applies them to the reveal transition. Reduced
    // motion keeps content visible with no transition at all.
    if (pageUsesStyleProps(ast, new Set(["REVEALDURATION", "REVEALDELAY"]))) {
        css +=
            ".k-js [data-reveal]{transition-duration:var(--k-reveal-duration,.6s);transition-delay:var(--k-reveal-delay,0s)}" +
                "@media(prefers-reduced-motion:reduce){.k-js [data-reveal]{transition:none}}";
    }
    // Author TRANSITIONs are motion too: under reduced motion they
    // collapse to instant state changes.
    if (pageUsesStyleProps(ast, new Set(["TRANSITION"]))) {
        css += "@media(prefers-reduced-motion:reduce){*{transition-duration:.01ms!important;transition-delay:0s!important}}";
    }
    // FitLab pack (spec 3.11): component CSS only when used.
    if (ixInv.hasCounter || ixInv.hasWizard || ixInv.hasMega || ixInv.hasConsent ||
        ixInv.hasBackToTop || ixInv.hasSteps || ixInv.hasMosaic || ixInv.hasHoverReveal ||
        ixInv.hasVideoHero || ixInv.hasVideoLightbox || ixInv.hasAutoTabs ||
        ixInv.hasPeek || ixInv.hasStickySplit || ixInv.hasWordReveal) {
        css += FITLAB_CSS;
    }
    // Effects (spec 3.11): layer CSS only when a layered effect is
    // used (reveal-only pages ride INTERACTIONS_CSS).
    const fxInv = effectsInventory(ast);
    if (fxInv.hasParticles || fxInv.hasParallax || fxInv.hasGradient)
        css += EFFECTS_CSS;
    // Live-Data (spec 3.12): binding layout CSS only when a BIND exists.
    if (programHasBinds(ast))
        css += LIVE_CSS;
    // PLAYGROUND (spec 3.9): editor/preview chrome, gated on use.
    if (used.has("PLAYGROUND"))
        css += PLAYGROUND_CSS;
    // Shop (spec 3.17): cart/checkout CSS only when a SHOP exists.
    if (ixInv.hasShop)
        css += SHOP_CSS;
    return css;
}
const PLAYGROUND_CSS = "[data-kelik-playground]{border:1px solid rgba(127,127,127,.35);border-radius:14px;padding:24px;margin:24px 0}" +
    ".k-pg-presets{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px}" +
    ".k-pg-preset{border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit;border-radius:999px;padding:10px 16px;min-height:44px;cursor:pointer;font:inherit;font-size:14px}" +
    ".k-pg-preset[aria-pressed=\"true\"]{border-color:#04aa6d;background:rgba(4,170,109,.14)}" +
    ".k-pg-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}" +
    ".k-pg-pane label,.k-pg-label{display:block;font-size:13px;font-weight:700;letter-spacing:.04em;margin-bottom:8px}" +
    ".k-pg-src{width:100%;box-sizing:border-box;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;line-height:1.55;border:1px solid rgba(127,127,127,.4);border-radius:10px;padding:12px;background:rgba(0,0,0,.25);color:inherit;resize:vertical}" +
    ".k-pg-out{width:100%;border:1px solid rgba(127,127,127,.4);border-radius:10px;background:#fff}" +
    ".k-pg-bar{display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-top:16px;font-size:14px}" +
    ".k-pg-status{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px;opacity:.85}" +
    ".k-pg-download{margin-left:auto;border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit;border-radius:999px;padding:10px 16px;min-height:44px;cursor:pointer;font:inherit;font-size:14px}" +
    ".k-pg-share{border:1px solid rgba(4,170,109,.55);background:rgba(4,170,109,.12);color:inherit;border-radius:999px;padding:10px 16px;min-height:44px;cursor:pointer;font:inherit;font-size:14px}" +
    ".k-pg-bar select,.k-pg-bar input{min-height:44px;padding:8px 12px;font:inherit;border-radius:10px}" +
    ".k-pg-diags{margin-top:10px;display:grid;gap:6px}" +
    ".k-pg-diag{font-size:13.5px;border:1px solid rgba(127,127,127,.3);border-radius:9px;padding:8px 11px}" +
    ".k-pg-diag.err{border-color:rgba(224,122,106,.6)}" +
    ".k-pg-diag.ok{border-color:rgba(46,230,168,.5)}" +
    ".k-pg-fix{opacity:.8}" +
    "@media(max-width:760px){.k-pg-grid{grid-template-columns:1fr}}";
//# sourceMappingURL=css.js.map