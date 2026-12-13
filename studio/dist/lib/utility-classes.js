const SPAN = { line: 1, column: 1, endLine: 1, endColumn: 1 };
function prop(name, value) {
    return { name, value, span: SPAN };
}
function pct(n) {
    return `${Math.round((n / 12) * 100 * 10000) / 10000}%`;
}
function colProps(n) {
    return [
        prop("FLEXGROW", "0"),
        prop("FLEXSHRINK", "0"),
        prop("FLEXBASIS", pct(n)),
        prop("MAXWIDTH", pct(n)),
        prop("WIDTH", pct(n)),
    ];
}
export const UTILITY_CLASS_NAMES = [
    "container",
    "container-fluid",
    "flex-row",
    "flex-col",
    "row",
    ...Array.from({ length: 12 }, (_, i) => `col-${i + 1}`),
    ...Array.from({ length: 12 }, (_, i) => `col-md-${i + 1}`),
    ...Array.from({ length: 12 }, (_, i) => `col-sm-${i + 1}`),
];
const UTILITY_SET = new Set(UTILITY_CLASS_NAMES);
export function isUtilityClass(name) {
    return UTILITY_SET.has(name);
}
/** Synthetic class definition for a utility name, or null. */
export function utilityClassDef(name) {
    // Container system (default global CSS): responsive widths at
    // Kelik's breakpoints — mobile ≤760px full width, tablet
    // 761–1024px max 720px, desktop >1024px max 1140px, centred
    // with side padding. Emitted only when a page uses the class;
    // the owner's global CSS ships after this and overrides it.
    if (name === "container" || name === "container-fluid") {
        const fluid = name === "container-fluid";
        return {
            kind: "Class",
            name,
            props: [
                prop("WIDTH", "100%"),
                ...(fluid ? [] : [prop("MAXWIDTH", "1140px")]),
                prop("MARGINLEFT", "auto"),
                prop("MARGINRIGHT", "auto"),
                prop("PADDINGLEFT", "24px"),
                prop("PADDINGRIGHT", "24px"),
            ],
            variants: {
                ...(fluid ? {} : { tablet: { props: [prop("MAXWIDTH", "720px")], span: SPAN } }),
                mobile: {
                    props: [
                        ...(fluid ? [] : [prop("MAXWIDTH", "100%")]),
                        prop("PADDINGLEFT", "16px"),
                        prop("PADDINGRIGHT", "16px"),
                    ],
                    span: SPAN,
                },
            },
            span: SPAN,
            nameSpan: SPAN,
        };
    }
    if (name === "flex-row" || name === "flex-col") {
        return {
            kind: "Class",
            name,
            props: [
                prop("DISPLAY", "flex"),
                prop("DIRECTION", name === "flex-row" ? "row" : "column"),
                ...(name === "flex-row" ? [prop("WRAP", "true")] : []),
            ],
            variants: {},
            span: SPAN,
            nameSpan: SPAN,
        };
    }
    if (name === "row") {
        return {
            kind: "Class",
            name,
            props: [prop("DISPLAY", "flex"), prop("WRAP", "true")],
            variants: {},
            span: SPAN,
            nameSpan: SPAN,
        };
    }
    const m = /^col-(?:(md|sm)-)?([1-9]|1[0-2])$/.exec(name);
    if (!m)
        return null;
    const n = Number(m[2]);
    if (!m[1]) {
        return { kind: "Class", name, props: colProps(n), variants: {}, span: SPAN, nameSpan: SPAN };
    }
    const variant = m[1] === "md" ? "tablet" : "mobile";
    return {
        kind: "Class",
        name,
        props: [],
        variants: { [variant]: { props: colProps(n), span: SPAN } },
        span: SPAN,
        nameSpan: SPAN,
    };
}
/**
 * Merge utility definitions under a site's own class definitions:
 * utilities the page references are included, and a site definition
 * with a utility name layers over the utility defaults.
 */
export function withUtilityClasses(defs, referenced) {
    const own = new Map(defs.map((d) => [d.name, d]));
    const out = [];
    for (const name of referenced) {
        const util = utilityClassDef(name);
        if (util && !own.has(name))
            out.push(util);
    }
    for (const def of defs) {
        const util = utilityClassDef(def.name);
        if (!util) {
            out.push(def);
            continue;
        }
        const variants = { ...util.variants };
        for (const [kind, node] of Object.entries(def.variants)) {
            if (!node)
                continue;
            const base = variants[kind];
            variants[kind] = {
                props: [...(base?.props ?? []), ...node.props],
                span: node.span,
            };
        }
        out.push({ ...def, props: [...util.props, ...def.props], variants });
    }
    return out;
}
//# sourceMappingURL=utility-classes.js.map