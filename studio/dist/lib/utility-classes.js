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