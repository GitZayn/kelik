/**
 * Kelik source printer: AST → canonical Kelik source.
 *
 * Canonical form: a `// kelik: 2.0` header line, uppercase keywords,
 * one command per line, 2-space indentation per nesting level, named
 * END lines (`END HEAD`, `END SECTION`, ...), and escaped strings.
 *
 * ROUND-TRIP CONTRACT: `parse(print(ast))` yields an AST equal to
 * `ast` after both sides pass through `canonicalize()` (which strips
 * spans and normalizes the two representation choices that have more
 * than one source spelling):
 *
 *  1. Button/plugin text. `BUTTON "Label"` (inline, `text` set, no
 *     props) and the block form with a `TEXT "Label"` prop mean the
 *     same thing but parse to different shapes. The printer emits the
 *     inline form when `text` is set and there are no props, and the
 *     block form (TEXT prop first) when both text and props exist.
 *     `canonicalize()` folds a TEXT prop back into `text` for Button
 *     nodes, so both spellings compare equal. Plugin text follows
 *     the same idea, except it prints as a leading TEXT leaf child
 *     (plugin props cannot be named TEXT) and an empty plugin text
 *     folds to null.
 *  2. Declared version. The printer always emits the `// kelik: 2.0`
 *     header, so a reparse reports `declaredVersion: "1.2"` even when
 *     the original source declared nothing. `canonicalize()` sets
 *     `declaredVersion` to the spec version on both sides.
 */
import { SPEC_VERSION } from "./grammar.js";
const PROP_BLOCK_NAMES = {
    Image: "IMAGE",
    Link: "LINK",
    Button: "BUTTON",
    Input: "INPUT",
    Video: "VIDEO",
    Slide: "SLIDE",
    Audio: "AUDIO",
};
/** Escape a string for inclusion in a quoted Kelik string. */
function escapeString(value) {
    // Normalise line endings, escape the lexer's three escapes, and
    // drop other C0 control characters: the lexer rejects them raw,
    // so emitting them would break the print→parse round-trip for
    // values that arrived via editors/APIs (spec 3.11 fuzz finding).
    return value
        .replace(/\r\n?/g, "\n")
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/\n/g, "\\n")
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}
function quoted(value) {
    return `"${escapeString(value)}"`;
}
function indent(level) {
    return "  ".repeat(level);
}
function printProp(prop, level) {
    if (prop.token !== undefined) {
        return `${indent(level)}${prop.name} TOKEN ${quoted(prop.token)}`;
    }
    // Spec 3.10: DESTINATION "name" "url" (name in Prop.arg).
    if (prop.arg !== undefined) {
        const value = typeof prop.value === "boolean" ? (prop.value ? "TRUE" : "FALSE") : quoted(prop.value);
        const third = prop.arg2 !== undefined ? ` ${quoted(prop.arg2)}` : "";
        return `${indent(level)}${prop.name} ${quoted(prop.arg)} ${value}${third}`;
    }
    // Spec 3.10: BUDGET/REQUESTS RELAXED "reason" (value "" = no cap of its own).
    if (prop.relaxed !== undefined) {
        const cap = typeof prop.value === "string" && prop.value !== "" ? ` ${quoted(prop.value)}` : "";
        return `${indent(level)}${prop.name}${cap} RELAXED ${quoted(prop.relaxed)}`;
    }
    const value = typeof prop.value === "boolean" ? (prop.value ? "TRUE" : "FALSE") : quoted(prop.value);
    return `${indent(level)}${prop.name} ${value}`;
}
function printProps(props, level, out) {
    for (const prop of props)
        out.push(printProp(prop, level));
}
/**
 * Print a prop block (IMAGE/LINK/BUTTON/INPUT/VIDEO). Inline text is
 * used only for BUTTON with text and no props — the one inline form
 * the parser accepts. Text alongside props becomes a TEXT prop.
 */
function printPropBlock(node, level, out) {
    const name = PROP_BLOCK_NAMES[node.kind];
    if (node.kind === "Button" && node.text !== null && node.props.length === 0) {
        out.push(`${indent(level)}BUTTON ${quoted(node.text)}`);
        return;
    }
    out.push(`${indent(level)}${name}`);
    if (node.text !== null) {
        out.push(`${indent(level + 1)}TEXT ${quoted(node.text)}`);
    }
    printProps(node.props, level + 1, out);
    out.push(`${indent(level)}END ${name}`);
}
/** Builder block constructs that print as WORD + authored props. */
const ORIGIN_PROP_CONSTRUCTS = new Set([
    "READMORE", "POSTTITLE", "POSTCONTENT", "POSTEXCERPT", "POSTIMAGE",
    "POSTDATE", "POSTAUTHOR", "POSTCATEGORIES", "POSTTAGS", "POSTNAV",
    "COMMENTS", "LATESTCOMMENTS", "COMMENTFORM", "LOGINOUT", "PAGELIST",
    "ARCHIVES", "CATEGORIES", "TAGCLOUD", "CALENDAR", "RSS", "AVATAR",
]);
/**
 * Print a Builder block construct in its authored form (the node
 * carries `origin` from the parser's normalisation), so Builder
 * save/print round-trips keep POSTTITLE & friends instead of
 * degrading them to the normalised BIND/DIV shape. Returns false
 * when the node is not a construct.
 */
function printOriginConstruct(node, level, out) {
    const origin = "origin" in node ? node.origin : undefined;
    if (origin === undefined)
        return false;
    const word = origin.command;
    if (word === "PAGEBREAK") {
        out.push(`${indent(level)}PAGEBREAK`);
        return true;
    }
    if (word === "NOTE" && node.kind === "Leaf") {
        out.push(`${indent(level)}NOTE ${quoted(node.text)}`);
        return true;
    }
    if (word === "TEMPLATEPART") {
        out.push(`${indent(level)}TEMPLATEPART ${quoted(origin.arg ?? "")}`);
        return true;
    }
    if (word === "EXTENSION" && node.kind === "Use") {
        out.push(`${indent(level)}EXTENSION ${quoted(node.component)}`);
        for (const value of node.values) {
            const rendered = typeof value.value === "boolean" ? (value.value ? "TRUE" : "FALSE") : quoted(value.value);
            out.push(`${indent(level + 1)}${value.name} ${rendered}`);
        }
        for (const child of node.children)
            printBodyNode(child, level + 1, out);
        out.push(`${indent(level)}END EXTENSION`);
        return true;
    }
    if (word === "PULLQUOTE" && node.kind === "Container") {
        out.push(`${indent(level)}PULLQUOTE`);
        for (const child of node.children)
            printBodyNode(child, level + 1, out);
        out.push(`${indent(level)}END PULLQUOTE`);
        return true;
    }
    if (word === "FOOTNOTES" && node.kind === "Container") {
        out.push(`${indent(level)}FOOTNOTES`);
        for (const child of node.children) {
            if (child.kind === "Leaf") {
                // The parser numbers notes into the leaf text; strip the
                // generated number back off for the authored form.
                out.push(`${indent(level + 1)}NOTE ${quoted(child.text.replace(/^\d+\.\s+/, ""))}`);
            }
            else {
                printBodyNode(child, level + 1, out);
            }
        }
        out.push(`${indent(level)}END FOOTNOTES`);
        return true;
    }
    if (ORIGIN_PROP_CONSTRUCTS.has(word)) {
        out.push(`${indent(level)}${word}`);
        printProps(origin.props, level + 1, out);
        out.push(`${indent(level)}END ${word}`);
        return true;
    }
    return false;
}
function printBodyNode(node, level, out) {
    if (printOriginConstruct(node, level, out))
        return;
    switch (node.kind) {
        case "Leaf": {
            if (node.tag === "CODE" && (node.codeTitle !== undefined || node.highlight || (node.props && node.props.length > 0))) {
                out.push(`${indent(level)}CODE`);
                if (node.codeTitle !== undefined)
                    out.push(`${indent(level + 1)}TITLE ${quoted(node.codeTitle)}`);
                if (node.highlight)
                    out.push(`${indent(level + 1)}HIGHLIGHT TRUE`);
                printProps(node.props ?? [], level + 1, out);
                out.push(`${indent(level + 1)}TEXT ${quoted(node.text)}`);
                out.push(`${indent(level)}END CODE`);
                return;
            }
            if ((node.accents && node.accents.length > 0) || (node.props && node.props.length > 0)) {
                out.push(`${indent(level)}${node.tag}`);
                out.push(`${indent(level + 1)}TEXT ${quoted(node.text)}`);
                for (const accent of node.accents ?? []) {
                    out.push(`${indent(level + 1)}ACCENT ${quoted(accent.text)} ${quoted(accent.color)}`);
                }
                printProps(node.props ?? [], level + 1, out);
                out.push(`${indent(level)}END ${node.tag}`);
                return;
            }
            out.push(`${indent(level)}${node.tag} ${quoted(node.text)}`);
            return;
        }
        case "Container": {
            out.push(`${indent(level)}${node.tag}`);
            printProps(node.props ?? [], level + 1, out);
            for (const child of node.children)
                printBodyNode(child, level + 1, out);
            out.push(`${indent(level)}END ${node.tag}`);
            return;
        }
        case "Form": {
            out.push(node.title === null
                ? `${indent(level)}FORM`
                : `${indent(level)}FORM ${quoted(node.title)}`);
            printProps(node.props ?? [], level + 1, out);
            for (const child of node.children)
                printBodyNode(child, level + 1, out);
            out.push(`${indent(level)}END FORM`);
            return;
        }
        case "Include": {
            out.push(`${indent(level)}INCLUDE ${quoted(node.path)}`);
            return;
        }
        case "Slot": {
            out.push(`${indent(level)}SLOT ${quoted(node.name)}`);
            return;
        }
        case "Pages": {
            out.push(`${indent(level)}PAGES`);
            return;
        }
        case "Plugin": {
            if (node.props.length === 0 && node.children.length === 0) {
                // Inline form. A null text prints as "" so the line reparses
                // as a leaf even when the command is registered as kind
                // "leaf" (a bare block opener would swallow the next END);
                // canonicalize() folds "" back to null.
                out.push(`${indent(level)}${node.name} ${quoted(node.text ?? "")}`);
                return;
            }
            out.push(`${indent(level)}${node.name}`);
            if (node.text !== null) {
                // Plugin props cannot be named TEXT (the parser reads a TEXT
                // line inside a plugin block as a leaf child), so text is
                // printed as a leading TEXT child; canonicalize() folds it
                // back into `text`.
                out.push(`${indent(level + 1)}TEXT ${quoted(node.text)}`);
            }
            printProps(node.props, level + 1, out);
            for (const child of node.children)
                printBodyNode(child, level + 1, out);
            out.push(`${indent(level)}END`);
            return;
        }
        case "DataTable":
        case "DataForm":
        case "DataStats": {
            const name = node.kind === "DataTable" ? "DATATABLE" : node.kind === "DataStats" ? "DATASTATS" : "DATAFORM";
            if (node.props.length === 0) {
                out.push(`${indent(level)}${name} ${quoted(node.table)}`);
                return;
            }
            out.push(`${indent(level)}${name} ${quoted(node.table)}`);
            printProps(node.props, level + 1, out);
            out.push(`${indent(level)}END ${name}`);
            return;
        }
        case "Bind": {
            // Live-Data (spec 3.12): header LIVE keyword prints when
            // set; props (EMPTY/REFRESH) precede the TEMPLATE block,
            // matching the parser's accepted order.
            out.push(`${indent(level)}BIND ${quoted(node.table)}${node.live ? " LIVE" : ""}`);
            printProps(node.props.filter((p) => p.name !== "LIVE"), level + 1, out);
            out.push(`${indent(level + 1)}TEMPLATE`);
            for (const child of node.template)
                printBodyNode(child, level + 2, out);
            out.push(`${indent(level + 1)}END TEMPLATE`);
            out.push(`${indent(level)}END BIND`);
            return;
        }
        case "Use": {
            out.push(`${indent(level)}USE ${quoted(node.component)}`);
            if (node.values.length > 0 || node.children.length > 0) {
                for (const value of node.values) {
                    const rendered = typeof value.value === "boolean" ? (value.value ? "TRUE" : "FALSE") : quoted(value.value);
                    out.push(`${indent(level + 1)}${value.name} ${rendered}`);
                }
                for (const child of node.children)
                    printBodyNode(child, level + 1, out);
                out.push(`${indent(level)}END USE`);
            }
            return;
        }
        case "Call": {
            const head = `${indent(level)}CALL ${quoted(node.action)}${node.label !== null ? ` ${quoted(node.label)}` : ""}`;
            if (node.props.length === 0) {
                out.push(head);
                return;
            }
            out.push(head);
            printProps(node.props, level + 1, out);
            out.push(`${indent(level)}END CALL`);
            return;
        }
        case "PayButton": {
            const head = `${indent(level)}PAYBUTTON${node.label !== null ? ` ${quoted(node.label)}` : ""}`;
            if (node.props.length === 0) {
                out.push(head);
                return;
            }
            out.push(head);
            printProps(node.props, level + 1, out);
            out.push(`${indent(level)}END PAYBUTTON`);
            return;
        }
        case "Tabs": {
            out.push(`${indent(level)}TABS`);
            printProps(node.props, level + 1, out);
            for (const tab of node.tabs) {
                out.push(`${indent(level + 1)}TAB ${quoted(tab.label)}`);
                for (const child of tab.children)
                    printBodyNode(child, level + 2, out);
                out.push(`${indent(level + 1)}END TAB`);
            }
            out.push(`${indent(level)}END TABS`);
            return;
        }
        case "Playground": {
            out.push(`${indent(level)}PLAYGROUND`);
            printProps(node.props, level + 1, out);
            for (const preset of node.presets) {
                out.push(`${indent(level + 1)}PRESET ${quoted(preset.label)}`);
                out.push(`${indent(level + 2)}CODE ${quoted(preset.code)}`);
                out.push(`${indent(level + 1)}END PRESET`);
            }
            out.push(`${indent(level)}END PLAYGROUND`);
            return;
        }
        case "Accordion": {
            out.push(`${indent(level)}ACCORDION`);
            printProps(node.props, level + 1, out);
            for (const item of node.items) {
                out.push(`${indent(level + 1)}ITEM ${quoted(item.title)}`);
                for (const child of item.children)
                    printBodyNode(child, level + 2, out);
                out.push(`${indent(level + 1)}END ITEM`);
            }
            out.push(`${indent(level)}END ACCORDION`);
            return;
        }
        case "Modal": {
            out.push(`${indent(level)}MODAL ${quoted(node.id)}`);
            printProps(node.props, level + 1, out);
            for (const child of node.children)
                printBodyNode(child, level + 1, out);
            out.push(`${indent(level)}END MODAL`);
            return;
        }
        case "Countdown": {
            out.push(`${indent(level)}COUNTDOWN ${quoted(node.target)}`);
            if (node.props.length > 0) {
                printProps(node.props, level + 1, out);
                out.push(`${indent(level)}END COUNTDOWN`);
            }
            return;
        }
        case "Agent": {
            out.push(`${indent(level)}AGENT ${quoted(node.name)}`);
            printProps(node.props, level + 1, out);
            out.push(`${indent(level)}END AGENT`);
            return;
        }
        case "Custom": {
            out.push(`${indent(level)}CUSTOM ${quoted(node.name)}`);
            printProps(node.props, level + 1, out);
            for (const input of node.inputs) {
                out.push(`${indent(level + 1)}INPUT ${quoted(input)}`);
            }
            out.push(`${indent(level + 1)}CODE ${quoted(node.code)}`);
            out.push(`${indent(level)}END CUSTOM`);
            return;
        }
        case "LiveContent": {
            out.push(`${indent(level)}LIVECONTENT ${quoted(node.slug)}`);
            printProps(node.props, level + 1, out);
            out.push(`${indent(level)}END LIVECONTENT`);
            return;
        }
        case "OpenHours": {
            out.push(`${indent(level)}OPENHOURS`);
            printProps(node.props, level + 1, out);
            out.push(`${indent(level)}END OPENHOURS`);
            return;
        }
        case "Counter": {
            out.push(`${indent(level)}COUNTER ${quoted(node.value)}`);
            if (node.props.length > 0) {
                printProps(node.props, level + 1, out);
                out.push(`${indent(level)}END COUNTER`);
            }
            return;
        }
        case "FormStep": {
            out.push(`${indent(level)}STEP ${quoted(node.label)}`);
            for (const child of node.children)
                printBodyNode(child, level + 1, out);
            out.push(`${indent(level)}END STEP`);
            return;
        }
        case "Steps": {
            out.push(`${indent(level)}STEPS`);
            printProps(node.props, level + 1, out);
            for (const item of node.items) {
                out.push(`${indent(level + 1)}STEP ${quoted(item.title)}`);
                for (const child of item.children)
                    printBodyNode(child, level + 2, out);
                out.push(`${indent(level + 1)}END STEP`);
            }
            out.push(`${indent(level)}END STEPS`);
            return;
        }
        case "Mosaic": {
            out.push(`${indent(level)}MOSAIC`);
            printProps(node.props, level + 1, out);
            for (const tile of node.tiles)
                printPropBlock(tile, level + 1, out);
            out.push(`${indent(level)}END MOSAIC`);
            return;
        }
        case "Shop": {
            out.push(`${indent(level)}SHOP ${quoted(node.id)}`);
            printProps(node.props, level + 1, out);
            for (const product of node.products) {
                out.push(`${indent(level + 1)}PRODUCT ${quoted(product.sku)}`);
                printProps(product.props, level + 2, out);
                for (const attribute of product.attributes ?? []) {
                    out.push(`${indent(level + 2)}ATTRIBUTE ${quoted(attribute.name)}`);
                    printProps(attribute.props, level + 3, out);
                    out.push(`${indent(level + 2)}END ATTRIBUTE`);
                }
                for (const variation of product.variations ?? []) {
                    out.push(`${indent(level + 2)}VARIATION ${quoted(variation.sku)}`);
                    printProps(variation.props, level + 3, out);
                    out.push(`${indent(level + 2)}END VARIATION`);
                }
                out.push(`${indent(level + 1)}END PRODUCT`);
            }
            for (const discount of node.discounts) {
                out.push(`${indent(level + 1)}DISCOUNT ${quoted(discount.code)}`);
                printProps(discount.props, level + 2, out);
                out.push(`${indent(level + 1)}END DISCOUNT`);
            }
            for (const [word, blocks] of [
                ["SHIPPING", node.shipping ?? []],
                ["TAX", node.taxes ?? []],
                ["CHECKOUTFIELD", node.checkoutFields ?? []],
                ["FXRATE", node.fxRates ?? []],
            ]) {
                for (const block of blocks) {
                    out.push(`${indent(level + 1)}${word} ${quoted(block.id)}`);
                    printProps(block.props, level + 2, out);
                    out.push(`${indent(level + 1)}END ${word}`);
                }
            }
            out.push(`${indent(level)}END SHOP`);
            return;
        }
        case "Consent": {
            out.push(`${indent(level)}CONSENT`);
            printProps(node.props, level + 1, out);
            for (const child of node.children)
                printBodyNode(child, level + 1, out);
            out.push(`${indent(level)}END CONSENT`);
            return;
        }
        case "BackToTop": {
            const label = node.props.find((p) => p.name === "LABEL");
            if (node.props.length === 1 && label && typeof label.value === "string") {
                out.push(`${indent(level)}BACKTOTOP ${quoted(label.value)}`);
                return;
            }
            out.push(`${indent(level)}BACKTOTOP`);
            printProps(node.props, level + 1, out);
            out.push(`${indent(level)}END BACKTOTOP`);
            return;
        }
        case "Effect": {
            // Spec 3.11: one line — EFFECT <KIND> [KEY value]* (LINKED bare).
            const parts = [];
            for (const prop of node.props) {
                if (prop.name === "LINKED" && prop.value === true) {
                    parts.push("LINKED");
                }
                else if (prop.name === "RELAXED" && prop.value === "") {
                    parts.push("RELAXED");
                }
                else {
                    const value = typeof prop.value === "boolean" ? (prop.value ? "TRUE" : "FALSE") : quoted(prop.value);
                    parts.push(`${prop.name} ${value}`);
                }
            }
            out.push(`${indent(level)}EFFECT ${node.effect}${parts.length > 0 ? ` ${parts.join(" ")}` : ""}`);
            return;
        }
        default: {
            if (node.kind === "Image" ||
                node.kind === "Link" ||
                node.kind === "Button" ||
                node.kind === "Input" ||
                node.kind === "Video" ||
                node.kind === "Slide" ||
                node.kind === "Audio") {
                printPropBlock(node, level, out);
            }
        }
    }
}
function printPage(page, out) {
    out.push(page.name === null ? "PAGE" : `PAGE ${quoted(page.name)}`);
    if (page.layout !== null) {
        out.push(`${indent(1)}LAYOUT ${quoted(page.layout.name)}`);
    }
    if (page.business !== null) {
        out.push(`${indent(1)}BUSINESS`);
        printProps(page.business.props, 2, out);
        out.push(`${indent(1)}END BUSINESS`);
    }
    if (page.head !== null) {
        out.push(`${indent(1)}HEAD`);
        printProps(page.head.props, 2, out);
        out.push(`${indent(1)}END HEAD`);
    }
    if (page.style !== null) {
        out.push(`${indent(1)}STYLE`);
        printProps(page.style.props, 2, out);
        for (const rule of page.style.rules) {
            out.push(`${indent(2)}${rule.selector}`);
            printProps(rule.props, 3, out);
            out.push(`${indent(2)}END ${rule.selector}`);
        }
        out.push(`${indent(1)}END STYLE`);
    }
    if (page.styles !== null) {
        out.push(`${indent(1)}STYLES`);
        for (const def of page.styles.classes) {
            const ext = def.extends !== undefined ? ` EXTENDS ${quoted(def.extends)}` : "";
            out.push(`${indent(2)}CLASS ${quoted(def.name)}${ext}`);
            printProps(def.props, 3, out);
            for (const variantName of ["hover", "active", "focus", "mobile", "tablet"]) {
                const variant = def.variants[variantName];
                if (!variant)
                    continue;
                out.push(`${indent(3)}${variantName.toUpperCase()}`);
                printProps(variant.props, 4, out);
                out.push(`${indent(3)}END ${variantName.toUpperCase()}`);
            }
            out.push(`${indent(2)}END CLASS`);
        }
        out.push(`${indent(1)}END STYLES`);
    }
    for (const font of page.fonts) {
        out.push(`${indent(1)}FONT ${quoted(font.family)}`);
        printProps(font.props, 2, out);
        out.push(`${indent(1)}END FONT`);
    }
    if (page.account !== null) {
        out.push(`${indent(1)}ACCOUNT`);
        printProps(page.account.props, 2, out);
        out.push(`${indent(1)}END ACCOUNT`);
    }
    for (const table of page.data) {
        const backendPart = table.backend === "supabase"
            ? ` SUPABASE${table.supabaseUrl ? ` ${quoted(table.supabaseUrl)}` : ""}`
            : table.backend === "mysql" || table.backend === "postgres"
                ? ` ${table.backend.toUpperCase()}${table.apiUrl ? ` ${quoted(table.apiUrl)}` : ""}`
                : table.backend === "local"
                    ? " LOCAL"
                    : table.repo === null
                        ? ""
                        : ` GITHUB ${quoted(table.repo)}`;
        out.push(`${indent(1)}DATA ${quoted(table.name)}${backendPart}${table.live ? " LIVE" : ""}`);
        for (const field of table.fields) {
            const argPart = field.choices && field.choices.length > 0
                ? ` ${quoted(field.choices.join(","))}`
                : field.relation !== undefined
                    ? ` ${quoted(field.relation)}`
                    : "";
            const flags = `${field.private ? " PRIVATE" : ""}${field.encrypted ? " ENCRYPTED" : ""}${field.perUser ? " PERUSER" : ""}${field.required ? " REQUIRED" : ""}` +
                (field.onDelete ? ` ONDELETE ${field.onDelete}` : "");
            out.push(`${indent(2)}FIELD ${quoted(field.name)} ${field.type}${argPart}${flags}`);
        }
        // The repository/project/API prints inline on the DATA line; a
        // GITHUB/SUPABASE/MYSQL/POSTGRES prop line would only duplicate it.
        // A LIVE TRUE prop line folds into the header LIVE keyword.
        printProps(table.props.filter((p) => !["GITHUB", "SUPABASE", "MYSQL", "POSTGRES", "LOCAL", "LIVE"].includes(p.name)), 2, out);
        // Seed RECORDs (spec 3.10).
        for (const record of table.records) {
            out.push(`${indent(2)}RECORD`);
            for (const value of record.values) {
                const printed = typeof value.value === "boolean" ? (value.value ? "TRUE" : "FALSE") : quoted(value.value);
                out.push(`${indent(3)}${quoted(value.name)} ${printed}`);
            }
            out.push(`${indent(2)}END RECORD`);
        }
        out.push(`${indent(1)}END DATA`);
    }
    for (const action of page.actions) {
        out.push(`${indent(1)}ACTION ${quoted(action.name)}`);
        printProps(action.props, 2, out);
        out.push(`${indent(1)}END ACTION`);
    }
    for (const payment of page.payments) {
        out.push(`${indent(1)}PAYMENT ${quoted(payment.provider)}`);
        for (const link of payment.links) {
            out.push(link.amount === ""
                ? `${indent(2)}LINK ${quoted(link.url)}`
                : `${indent(2)}LINK ${quoted(link.amount)} ${quoted(link.url)}`);
        }
        printProps(payment.props, 2, out);
        out.push(`${indent(1)}END PAYMENT`);
    }
    for (const component of page.components) {
        out.push(`${indent(1)}COMPONENT ${quoted(component.name)}`);
        for (const prop of component.props) {
            const defaultPart = prop.defaultValue !== null ? ` ${quoted(prop.defaultValue)}` : "";
            const requiredPart = prop.required ? " REQUIRED" : "";
            out.push(`${indent(2)}PROP ${quoted(prop.name)} ${prop.type}${defaultPart}${requiredPart}`);
        }
        for (const child of component.body)
            printBodyNode(child, 2, out);
        out.push(`${indent(1)}END COMPONENT`);
    }
    for (const fn of page.functions) {
        out.push(`${indent(1)}FUNCTION ${quoted(fn.name)}`);
        printProps(fn.props, 2, out);
        out.push(`${indent(1)}END FUNCTION`);
    }
    for (const trigger of page.triggers) {
        out.push(`${indent(1)}ON ${trigger.event} ${quoted(trigger.table)} CALL ${quoted(trigger.call)}`);
    }
    for (const schedule of page.schedules) {
        out.push(`${indent(1)}SCHEDULE ${quoted(schedule.name)}`);
        printProps(schedule.props, 2, out);
        out.push(`${indent(1)}END SCHEDULE`);
    }
    for (const api of page.apis) {
        out.push(`${indent(1)}API ${quoted(api.table)} ${api.access === "public" ? "PUBLIC" : "AUTHENTICATED"}`);
    }
    if (page.body !== null) {
        out.push(`${indent(1)}BODY`);
        for (const child of page.body.children)
            printBodyNode(child, 2, out);
        out.push(`${indent(1)}END BODY`);
    }
    if (page.script !== null) {
        out.push(`${indent(1)}SCRIPT`);
        for (const line of page.script.lines) {
            out.push(line === "" ? "" : `${indent(2)}${line}`);
        }
        out.push(`${indent(1)}END SCRIPT`);
    }
    out.push("END PAGE");
}
/** Render an AST as canonical Kelik source. */
export function print(ast) {
    const out = [`// kelik: ${SPEC_VERSION}`];
    if (ast.page !== null)
        printPage(ast.page, out);
    return `${out.join("\n")}\n`;
}
// --------------------------------------------------------------------
// Canonicalization for round-trip equality
// --------------------------------------------------------------------
/** Deep-clone a value with every `span` field removed. */
function stripSpans(value) {
    if (Array.isArray(value))
        return value.map(stripSpans);
    if (typeof value === "object" && value !== null) {
        const out = {};
        for (const [key, entry] of Object.entries(value)) {
            if (key === "span" || key === "textSpan" || key === "valueSpan" || key === "nameSpan" || key === "repoSpan" || key === "supabaseSpan" || key === "apiSpan" || key === "labelSpan" || key === "titleSpan" || key === "idSpan" || key === "targetSpan" || key === "pathSpan" || key === "familySpan" || key === "tableSpan" || key === "origin" || key === "fallback")
                continue;
            out[key] = stripSpans(entry);
        }
        return out;
    }
    return value;
}
/**
 * Fold a TEXT prop into `text` (Button and Plugin nodes only — the
 * two node kinds with an inline text form). A node that already has
 * text keeps it and drops a duplicate TEXT prop.
 */
function foldTextProp(node) {
    const index = node.props.findIndex((p) => p.name === "TEXT");
    if (index === -1)
        return;
    const [textProp] = node.props.splice(index, 1);
    if (node.text === null && typeof textProp?.value === "string") {
        node.text = textProp.value;
    }
}
function canonicalizeBody(nodes) {
    for (const node of nodes) {
        if (node.kind === "Button")
            foldTextProp(node);
        if (node.kind === "Plugin") {
            // Plugin text prints as a leading TEXT leaf child (plugin props
            // cannot be named TEXT); fold it back. Empty inline text folds
            // to null, matching a bare leaf-kind plugin command.
            const first = node.children[0];
            if (node.text === null && first?.kind === "Leaf" && first.tag === "TEXT") {
                node.text = first.text;
                node.children.shift();
            }
            if (node.text === "")
                node.text = null;
        }
        if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin" || node.kind === "Use" || node.kind === "Modal") {
            canonicalizeBody(node.children);
        }
        if (node.kind === "Bind") {
            // Spec 3.12: a LIVE TRUE prop folds into the header flag.
            const liveProp = node.props.find((p) => p.name === "LIVE");
            if (liveProp !== undefined && (liveProp.value === true || (typeof liveProp.value === "string" && liveProp.value.trim().toUpperCase() === "TRUE"))) {
                node.live = true;
            }
            node.props = node.props.filter((p) => p.name !== "LIVE");
            canonicalizeBody(node.template);
        }
    }
}
/**
 * Normalize an AST for round-trip comparison: returns a deep clone
 * with spans stripped, Button/Plugin TEXT props folded into `text`,
 * and `declaredVersion` set to the spec version (the printer always
 * emits the version header). `parse(print(ast))` canonicalized
 * deep-equals `canonicalize(ast)`.
 */
export function canonicalize(ast) {
    const clone = JSON.parse(JSON.stringify(ast));
    clone.declaredVersion = clone.specVersion;
    if (clone.page?.body)
        canonicalizeBody(clone.page.body.children);
    for (const component of clone.page?.components ?? [])
        canonicalizeBody(component.body);
    // DATA (spec 3.3): the repository prints inline on the DATA line,
    // so fold a GITHUB prop into `repo` and drop the prop.
    for (const table of clone.page?.data ?? []) {
        const github = table.props.find((p) => p.name === "GITHUB");
        if (table.repo === null && github && typeof github.value === "string") {
            table.repo = github.value;
        }
        table.props = table.props.filter((p) => p.name !== "GITHUB");
        delete table.repoSpan;
        // DATA (spec 3.7): the Supabase URL prints inline too.
        const supabase = table.props.find((p) => p.name === "SUPABASE");
        if (table.supabaseUrl === null && supabase && typeof supabase.value === "string") {
            table.supabaseUrl = supabase.value;
        }
        table.props = table.props.filter((p) => p.name !== "SUPABASE");
        delete table.supabaseSpan;
        // DATA (spec 3.8): the generated-API URL prints inline too.
        for (const backendWord of ["MYSQL", "POSTGRES"]) {
            const sqlProp = table.props.find((p) => p.name === backendWord);
            if (table.apiUrl === null && sqlProp && typeof sqlProp.value === "string") {
                table.apiUrl = sqlProp.value;
            }
            table.props = table.props.filter((p) => p.name !== backendWord);
        }
        delete table.apiSpan;
        // DATA (spec 3.13): a LOCAL prop folds into the backend.
        if (table.props.some((p) => p.name === "LOCAL"))
            table.backend = "local";
        table.props = table.props.filter((p) => p.name !== "LOCAL");
        // DATA (spec 3.12): a LIVE TRUE prop folds into the header flag.
        const liveProp = table.props.find((p) => p.name === "LIVE");
        if (liveProp !== undefined && (liveProp.value === true || (typeof liveProp.value === "string" && liveProp.value.trim().toUpperCase() === "TRUE"))) {
            table.live = true;
        }
        table.props = table.props.filter((p) => p.name !== "LIVE");
    }
    return stripSpans(clone);
}
//# sourceMappingURL=printer.js.map