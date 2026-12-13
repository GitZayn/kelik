/**
 * QUERY loop resolution (compile-time content loop).
 *
 * A QUERY block parses onto the BIND node shape (props carry a
 * QUERY "true" marker plus LIMIT/SORT/ORDER), so this module is
 * the one place that turns collected BIND bindings into QUERY
 * bindings: snapshot rows are resolved, sorted and limited at
 * build time, and the binding is pinned non-live — a QUERY never
 * refreshes at runtime (use BIND for live refresh; semantic
 * analysis refuses LIVE/REFRESH on QUERY, KL3177).
 *
 * Row sources, in order:
 *  1. a declared DATA table of the same name — its RECORD seeds,
 *     or build-supplied snapshot rows (compile option
 *     `liveSnapshots`, keyed by source name) projected onto the
 *     table's public FIELDs by collectBindings;
 *  2. build-supplied snapshot rows for a built-in source with no
 *     DATA declaration, projected onto the built-in fields;
 *  3. for "products" with a SHOP block and no DATA "products"
 *     table, the SHOP products themselves.
 * With no rows the EMPTY note renders (honest empty state).
 * Sorting is deterministic: primary key, then title/name, then
 * slug/sku, then source order; rows missing the sort value go
 * last in both directions.
 */
import { getProp, walkBody } from "../ast.js";
import { QUERY_BUILTIN_FIELDS } from "../grammar.js";
import { collectBindings, snapshotHashOf, } from "../live/model.js";
import { extractDataSchema } from "../data/schema.js";
/** True when a Bind node came from a QUERY block (or carries the marker). */
export function isQueryNode(node) {
    const prop = getProp(node.props, "QUERY");
    return prop !== undefined &&
        (prop.value === true || String(prop.value).trim().toLowerCase() === "true");
}
function builtinFields(source) {
    const names = QUERY_BUILTIN_FIELDS[source] ?? [];
    return names.map((name) => ({
        name,
        type: name === "price" || name === "saleprice" ? "MONEY" : "TEXT",
        required: ["title", "name", "slug", "sku", "id", "label"].includes(name),
    }));
}
/** Input-key aliases accepted in build-supplied rows / SHOP props. */
const KEY_ALIASES = {
    cover_alt: ["coverAlt"],
    date_label: ["dateLabel"],
    image: ["cover", "photo"],
    title: ["name"],
    name: ["title"],
    saleprice: ["salePrice", "sale_price"],
    externalurl: ["externalUrl", "external_url"],
    externalbutton: ["externalButton", "external_button"],
    url: ["externalurl", "externalUrl"],
    body: ["content"],
    content: ["body"],
    author_url: ["authorUrl"],
    author_avatar: ["authorAvatar", "avatar"],
    prev_title: ["prevTitle", "previous_title"],
    prev_url: ["prevUrl", "previous_url"],
    next_title: ["nextTitle"],
    next_url: ["nextUrl"],
    post_slug: ["postSlug"],
    post_title: ["postTitle"],
    label: ["title", "name"],
};
function projectRow(values, fields) {
    const row = {};
    for (const field of fields) {
        let raw = values[field.name];
        if (raw === undefined || raw === null || raw === "") {
            for (const alias of KEY_ALIASES[field.name] ?? []) {
                const candidate = values[alias];
                if (candidate !== undefined && candidate !== null && candidate !== "") {
                    raw = candidate;
                    break;
                }
            }
        }
        row[field.name] = raw === undefined || raw === null ? "" : String(raw);
    }
    return row;
}
/** SHOP products as query rows (QUERY "products" with no DATA table). */
function shopRows(page, fields) {
    const rows = [];
    walkBody(page.body?.children ?? [], (node) => {
        if (node.kind !== "Shop")
            return;
        for (const product of node.products) {
            const values = { sku: product.sku };
            for (const prop of product.props) {
                values[prop.name.toLowerCase()] = prop.value;
            }
            rows.push(projectRow(values, fields));
        }
    });
    return rows;
}
function sortValue(row, sort) {
    if (sort === "date")
        return row.date ?? row.created ?? row.date_label ?? "";
    if (sort === "title")
        return row.title ?? row.name ?? "";
    if (sort === "price")
        return row.price ?? row.amount ?? "";
    return "";
}
function compareText(a, b) {
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
}
function compareRows(a, b, sort) {
    const av = sortValue(a, sort);
    const bv = sortValue(b, sort);
    if (av === "" && bv === "")
        return 0;
    if (av === "")
        return 1; // missing values last, both directions
    if (bv === "")
        return -1;
    if (sort === "price") {
        const an = Number(av.replace(/[^0-9.-]/g, ""));
        const bn = Number(bv.replace(/[^0-9.-]/g, ""));
        if (Number.isFinite(an) && Number.isFinite(bn) && an !== bn)
            return an - bn;
        return compareText(av, bv);
    }
    if (sort === "date") {
        const at = Date.parse(av);
        const bt = Date.parse(bv);
        if (Number.isFinite(at) && Number.isFinite(bt) && at !== bt)
            return at - bt;
        return compareText(av, bv);
    }
    return compareText(av, bv);
}
/** Sort + limit snapshot rows per the QUERY props (semantic-validated). */
export function applyQueryRows(rows, node) {
    const propText = (name) => {
        const prop = getProp(node.props, name);
        return typeof prop?.value === "string" ? prop.value.trim().toLowerCase() : "";
    };
    const sort = propText("SORT");
    const order = propText("ORDER") || (sort === "date" ? "desc" : "asc");
    const limitRaw = propText("LIMIT");
    const limit = /^\d+$/.test(limitRaw) ? Number(limitRaw) : null;
    const indexed = rows.map((row, index) => ({ row, index }));
    if (sort !== "") {
        const direction = order === "desc" ? -1 : 1;
        indexed.sort((a, b) => {
            const primary = compareRows(a.row, b.row, sort);
            if (primary !== 0) {
                // Missing-value placement must not flip with direction.
                const aMissing = sortValue(a.row, sort) === "";
                const bMissing = sortValue(b.row, sort) === "";
                return aMissing !== bMissing ? primary : primary * direction;
            }
            const byTitle = compareText(a.row.title ?? a.row.name ?? "", b.row.title ?? b.row.name ?? "");
            if (byTitle !== 0)
                return byTitle;
            const byId = compareText(a.row.slug ?? a.row.sku ?? "", b.row.slug ?? b.row.sku ?? "");
            if (byId !== 0)
                return byId;
            return a.index - b.index;
        });
    }
    else if (order === "desc") {
        indexed.reverse();
    }
    const sorted = indexed.map((entry) => entry.row);
    return limit !== null && limit >= 1 ? sorted.slice(0, limit) : sorted;
}
/**
 * Collect BIND bindings with QUERY bindings resolved (rows,
 * sort/limit, non-live). Every codegen surface that renders,
 * proofs or configures bindings must use this instead of
 * collectBindings directly, so the document, mirror, proof
 * claim and live config all carry the same snapshot.
 */
export function queryBindings(page, schemas = extractDataSchema(page), config, snapshotOverrides) {
    const declared = new Set(page.data.map((table) => table.name));
    return collectBindings(page, schemas, config, snapshotOverrides).map((binding) => {
        if (!isQueryNode(binding.node))
            return binding;
        const source = binding.table;
        let fields = binding.fields;
        let rows = binding.snapshot;
        if (!declared.has(source)) {
            fields = builtinFields(source);
            const supplied = snapshotOverrides?.[source];
            rows = supplied !== undefined
                ? supplied.map((row) => projectRow(row, fields))
                : source === "products"
                    ? shopRows(page, fields)
                    : [];
        }
        else {
            // Declared table: add title/name/image aliases the schema
            // may not carry, so templates can use either spelling. The
            // alias joins the field list too, so the embedded config
            // and proof describe exactly the snapshot rows.
            const fieldNames = new Set(fields.map((f) => f.name));
            const aliasFor = (alias, from) => {
                if (!fieldNames.has(alias) && from.some((name) => fieldNames.has(name))) {
                    fields = [...fields, { name: alias, type: "TEXT", required: false }];
                    fieldNames.add(alias);
                }
            };
            aliasFor("title", ["name"]);
            aliasFor("name", ["title"]);
            aliasFor("image", ["cover", "photo"]);
            rows = rows.map((row) => {
                const out = { ...row };
                if (!out.title && out.name)
                    out.title = out.name;
                if (!out.name && out.title)
                    out.name = out.title;
                if (!out.image && (out.cover || out.photo))
                    out.image = out.cover ?? out.photo ?? "";
                return out;
            });
        }
        const snapshot = applyQueryRows(rows, binding.node);
        const emptyProp = getProp(binding.node.props, "EMPTY");
        const hasEmpty = typeof emptyProp?.value === "string" && emptyProp.value.trim() !== "";
        return {
            ...binding,
            id: binding.id.replace(/^bind-/, "query-"),
            live: false,
            backend: "local",
            readUrl: null,
            anonKey: "",
            fields,
            snapshot,
            snapshotHash: snapshotHashOf(snapshot),
            refreshSec: 0,
            emptyText: hasEmpty
                ? binding.emptyText
                : source === "posts" || source === "post"
                    ? "No posts yet — check back soon."
                    : source === "products"
                        ? "No products yet — check back soon."
                        : source === "comments"
                            ? "No comments yet."
                            : source === "pages"
                                ? "No pages yet."
                                : source === "categories"
                                    ? "No categories yet."
                                    : source === "tags"
                                        ? "No tags yet."
                                        : source === "archives"
                                            ? "No archives yet."
                                            : source === "feed"
                                                ? "No feed entries yet."
                                                : binding.emptyText,
        };
    });
}
//# sourceMappingURL=query.js.map