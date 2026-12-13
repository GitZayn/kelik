/**
 * Kelik Studio — Widget areas (shared, browser-safe).
 *
 * Named areas around the page (header top, sidebar, below
 * content, two footer columns) that hold small reusable blocks:
 * text, link lists, contact details, an image, or a whole menu.
 * Applying writes one stamped SECTION per area
 * (`ID "kelik-widgets-<area>"`) into each page, so re-saving
 * replaces exactly that section. An empty area removes its
 * section. Widgets render as plain Kelik — no runtime code.
 */
import { findBlocks, findMarkedBlock, quoteKelik, removeBlock, replaceBlock, } from "./source-blocks.js";
import { normalizeMenuUrl, renderMenuBlock, validateMenuUrl } from "./site-menus.js";
export const WIDGET_AREAS = [
    { id: "header-top", label: "Header top", hint: "A strip at the top of the header — opening hours, a phone number, a notice." },
    { id: "sidebar", label: "Sidebar", hint: "A column before the main content." },
    { id: "below-content", label: "Below content", hint: "After the main content, before the footer." },
    { id: "footer-1", label: "Footer column 1", hint: "First column inside the footer." },
    { id: "footer-2", label: "Footer column 2", hint: "Second column inside the footer." },
];
export const WIDGET_TYPES = [
    { id: "text", label: "Text" },
    { id: "links", label: "Link list" },
    { id: "contact", label: "Contact details" },
    { id: "image", label: "Image" },
    { id: "menu", label: "Menu" },
];
export const WIDGET_AREAS_EMPTY = {
    "header-top": [],
    sidebar: [],
    "below-content": [],
    "footer-1": [],
    "footer-2": [],
};
let widgetCounter = 0;
export function newWidget(type) {
    widgetCounter += 1;
    return {
        id: `widget-${Date.now().toString(36)}-${widgetCounter}`,
        type,
        title: "",
        body: "",
        links: [],
        phone: "",
        email: "",
        address: "",
        imageSrc: "",
        imageAlt: "",
        imageUrl: "",
        menuId: "",
    };
}
export function validateWidgets(state, menus) {
    const problems = [];
    for (const area of WIDGET_AREAS) {
        for (const widget of state[area.id]) {
            const where = `${area.label} widget${widget.title ? ` "${widget.title}"` : ""}`;
            if (widget.title.length > 80)
                problems.push(`${where}: title is too long (80 characters max).`);
            if (widget.type === "text" && widget.body.trim() === "")
                problems.push(`${where}: add some text, or remove the widget.`);
            if (widget.type === "links") {
                if (widget.links.length === 0)
                    problems.push(`${where}: add at least one link, or remove the widget.`);
                for (const link of widget.links) {
                    if (link.label.trim() === "")
                        problems.push(`${where}: every link needs a label.`);
                    const problem = validateMenuUrl(link.url);
                    if (problem)
                        problems.push(`${where}: "${link.label || "link"}": ${problem}`);
                }
            }
            if (widget.type === "contact") {
                if (!widget.phone.trim() && !widget.email.trim() && !widget.address.trim()) {
                    problems.push(`${where}: add a phone, email or address, or remove the widget.`);
                }
                if (widget.email.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(widget.email.trim())) {
                    problems.push(`${where}: that email address does not look right.`);
                }
            }
            if (widget.type === "image") {
                if (widget.imageSrc.trim() === "")
                    problems.push(`${where}: choose an image, or remove the widget.`);
                if (/^(javascript|data:text\/html):/i.test(widget.imageSrc.trim()))
                    problems.push(`${where}: that image address is not allowed.`);
                if (widget.imageAlt.trim() === "")
                    problems.push(`${where}: give the image alt text for screen readers.`);
                if (widget.imageUrl.trim() !== "") {
                    const problem = validateMenuUrl(widget.imageUrl);
                    if (problem)
                        problems.push(`${where}: ${problem}`);
                }
            }
            if (widget.type === "menu") {
                if (widget.menuId.trim() === "")
                    problems.push(`${where}: choose which menu to show.`);
                else if (menus && !menus.menus.some((m) => m.id === widget.menuId)) {
                    problems.push(`${where}: that menu no longer exists — choose another.`);
                }
            }
        }
    }
    return problems;
}
/* ---------------- CRUD ---------------- */
function clone(state) {
    return JSON.parse(JSON.stringify(state));
}
export function addWidget(state, area, widget) {
    const next = clone(state);
    next[area].push(widget);
    return next;
}
export function updateWidget(state, area, widgetId, patch) {
    const next = clone(state);
    const widget = next[area].find((w) => w.id === widgetId);
    if (!widget)
        throw new Error("That widget was not found — reload and try again.");
    Object.assign(widget, patch, { id: widget.id, type: widget.type });
    return next;
}
export function removeWidget(state, area, widgetId) {
    const next = clone(state);
    next[area] = next[area].filter((w) => w.id !== widgetId);
    return next;
}
export function moveWidget(state, area, widgetId, direction) {
    const next = clone(state);
    const list = next[area];
    const index = list.findIndex((w) => w.id === widgetId);
    if (index === -1)
        throw new Error("That widget was not found — reload and try again.");
    const swap = direction === "up" ? index - 1 : index + 1;
    if (swap >= 0 && swap < list.length) {
        [list[index], list[swap]] = [list[swap], list[index]];
    }
    return next;
}
/* ---------------- Rendering / applying ---------------- */
function renderWidget(widget, menus, indent, knownPagePaths = []) {
    const lines = [`${indent}DIV`];
    const inner = `${indent}    `;
    if (widget.title.trim() !== "")
        lines.push(`${inner}H3 ${quoteKelik(widget.title.trim())}`);
    switch (widget.type) {
        case "text":
            for (const paragraph of widget.body.split(/\n\s*\n/)) {
                const text = paragraph.trim().replace(/\s*\n\s*/g, " ");
                if (text)
                    lines.push(`${inner}P ${quoteKelik(text)}`);
            }
            break;
        case "links":
            for (const link of widget.links) {
                lines.push(`${inner}LINK`, `${inner}    TEXT ${quoteKelik(link.label.trim())}`, `${inner}    URL ${quoteKelik(normalizeMenuUrl(link.url, "page", knownPagePaths))}`, `${inner}END`);
            }
            break;
        case "contact":
            if (widget.address.trim())
                lines.push(`${inner}P ${quoteKelik(widget.address.trim())}`);
            if (widget.phone.trim()) {
                lines.push(`${inner}LINK`, `${inner}    TEXT ${quoteKelik(widget.phone.trim())}`, `${inner}    URL ${quoteKelik(`tel:${widget.phone.replace(/[^+0-9]/g, "")}`)}`, `${inner}END`);
            }
            if (widget.email.trim()) {
                lines.push(`${inner}LINK`, `${inner}    TEXT ${quoteKelik(widget.email.trim())}`, `${inner}    URL ${quoteKelik(`mailto:${widget.email.trim()}`)}`, `${inner}END`);
            }
            break;
        case "image":
            lines.push(`${inner}IMAGE`, `${inner}    SOURCE ${quoteKelik(widget.imageSrc.trim())}`, `${inner}    ALT ${quoteKelik(widget.imageAlt.trim())}`, `${inner}END`);
            if (widget.imageUrl.trim()) {
                lines.push(`${inner}LINK`, `${inner}    TEXT ${quoteKelik(widget.title.trim() || "Find out more")}`, `${inner}    URL ${quoteKelik(widget.imageUrl.trim())}`, `${inner}END`);
            }
            break;
        case "menu": {
            const menu = menus?.menus.find((m) => m.id === widget.menuId);
            if (menu) {
                // Sidebar location marker is only a stamp here; the block
                // is nested inside the widget area section.
                lines.push(...renderMenuBlock(menu, "sidebar", inner, `kelik-widget-menu-${widget.id}`, knownPagePaths).split("\n"));
            }
            break;
        }
    }
    lines.push(`${indent}END`);
    return lines;
}
/** The stamped SECTION one widget area writes into a page. */
export function renderWidgetArea(area, widgets, menus, indent = "    ", knownPagePaths = []) {
    const lines = [
        `${indent}SECTION`,
        `${indent}    ID ${quoteKelik(`kelik-widgets-${area}`)}`,
    ];
    for (const widget of widgets)
        lines.push(...renderWidget(widget, menus, `${indent}    `, knownPagePaths));
    lines.push(`${indent}END`);
    return lines.join("\n");
}
/**
 * Apply one widget area to a page source. Empty area removes
 * its stamped section. Placement: header-top inside HEADER,
 * sidebar before MAIN, below-content before FOOTER (or END
 * BODY), footer columns inside FOOTER (created when missing).
 */
export function applyWidgetAreaToSource(source, area, widgets, menus, knownPagePaths = []) {
    const notes = [];
    const marked = findMarkedBlock(source, `kelik-widgets-${area}`);
    if (widgets.length === 0) {
        return { source: marked ? removeBlock(source, marked) : source, notes };
    }
    if (marked) {
        return { source: replaceBlock(source, marked, renderWidgetArea(area, widgets, menus, marked.indent, knownPagePaths)), notes };
    }
    const lines = source.split("\n");
    const insertAt = (at, indent) => {
        lines.splice(at, 0, renderWidgetArea(area, widgets, menus, indent, knownPagePaths));
        return lines.join("\n");
    };
    if (area === "header-top") {
        const header = findBlocks(source, "HEADER")[0];
        if (!header) {
            notes.push("No header on this page, so the header-top widgets were not placed here.");
            return { source, notes };
        }
        return { source: insertAt(header.start + 1, `${header.indent}    `), notes };
    }
    if (area === "sidebar") {
        const mainAt = lines.findIndex((l) => /^\s*MAIN\s*$/.test(l));
        const bodyAt = lines.findIndex((l) => /^\s*BODY\s*$/.test(l));
        if (bodyAt === -1) {
            notes.push("No body on this page, so the sidebar widgets were not placed here.");
            return { source, notes };
        }
        return { source: insertAt(mainAt !== -1 ? mainAt : bodyAt + 1, "    "), notes };
    }
    if (area === "below-content") {
        const footer = findBlocks(source, "FOOTER")[0];
        const bodyEnd = lines.findIndex((l) => /^\s*END BODY\s*$/.test(l));
        const at = footer ? footer.start : bodyEnd;
        if (at === -1) {
            notes.push("No footer or body end on this page, so the below-content widgets were not placed here.");
            return { source, notes };
        }
        return { source: insertAt(at, "    "), notes };
    }
    // Footer columns.
    const footer = findBlocks(source, "FOOTER")[0];
    if (footer)
        return { source: insertAt(footer.end, `${footer.indent}    `), notes };
    const bodyEnd = lines.findIndex((l) => /^\s*END BODY\s*$/.test(l));
    if (bodyEnd === -1) {
        notes.push("No footer or body end on this page, so the footer widgets were not placed here.");
        return { source, notes };
    }
    lines.splice(bodyEnd, 0, "    FOOTER", renderWidgetArea(area, widgets, menus, "        ", knownPagePaths), "    END");
    return { source: lines.join("\n"), notes };
}
/** Apply every widget area to one page source. */
export function applyWidgetsToSource(source, state, menus, knownPagePaths = []) {
    const problems = validateWidgets(state, menus);
    if (problems.length > 0)
        throw new Error(problems[0]);
    let out = source;
    const notes = [];
    for (const area of WIDGET_AREAS) {
        const result = applyWidgetAreaToSource(out, area.id, state[area.id], menus, knownPagePaths);
        out = result.source;
        notes.push(...result.notes);
    }
    return { source: out, notes };
}
/** Coerce untrusted JSON into widget-area state. */
export function parseWidgetAreas(value) {
    const out = JSON.parse(JSON.stringify(WIDGET_AREAS_EMPTY));
    if (value === null || typeof value !== "object")
        return out;
    const record = value;
    for (const area of WIDGET_AREAS) {
        const rows = record[area.id];
        if (!Array.isArray(rows))
            continue;
        for (const row of rows.slice(0, 50)) {
            if (row === null || typeof row !== "object")
                continue;
            const r = row;
            const type = WIDGET_TYPES.some((t) => t.id === r.type) ? r.type : "text";
            const widget = newWidget(type);
            const str = (key) => (typeof r[key] === "string" ? r[key].slice(0, 2000) : "");
            widget.id = typeof r.id === "string" ? r.id.slice(0, 80) : widget.id;
            widget.title = str("title").slice(0, 80);
            widget.body = str("body");
            widget.phone = str("phone").slice(0, 60);
            widget.email = str("email").slice(0, 200);
            widget.address = str("address").slice(0, 300);
            widget.imageSrc = str("imageSrc").slice(0, 500);
            widget.imageAlt = str("imageAlt").slice(0, 300);
            widget.imageUrl = str("imageUrl").slice(0, 500);
            widget.menuId = str("menuId").slice(0, 80);
            if (Array.isArray(r.links)) {
                widget.links = r.links
                    .filter((l) => l !== null && typeof l === "object")
                    .slice(0, 50)
                    .map((l) => ({
                    label: typeof l.label === "string" ? l.label.slice(0, 80) : "",
                    url: typeof l.url === "string" ? l.url.slice(0, 500) : "",
                }));
            }
            out[area.id].push(widget);
        }
    }
    return out;
}
//# sourceMappingURL=widgets.js.map