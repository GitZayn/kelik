/**
 * Kelik Studio — custom content types, taxonomies and fields
 * (pure, browser-safe).
 *
 * Beyond pages and posts, an owner can define their own content
 * types — "Properties", "Team members", "Recipes" — each with
 * the features it supports, its own taxonomies (hierarchical
 * like categories, or flat like tags) and typed custom fields.
 * Entries are validated against that schema before they can be
 * saved, listed/searched/filtered here, and given archive and
 * single permalinks.
 *
 * Storage: the whole store is one JSON shape kept in this
 * website's own selected database (or the labelled local-only
 * store), exactly like posts/comments/users. There is no
 * central registry and nothing leaves the website. This module
 * only decides shapes and validity; the caller persists.
 */
export const CONTENT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Slugs the built-in screens already own. */
export const RESERVED_CONTENT_SLUGS = new Set([
    "post", "posts", "page", "pages", "media", "attachment", "comment",
    "comments", "user", "users", "menu", "menus", "widget", "widgets",
    "theme", "themes", "pattern", "patterns", "shop", "product",
    "products", "order", "orders", "booking", "settings", "dashboard",
    "admin", "api", "search", "author", "category", "tag",
]);
export function emptyContentStore() {
    return { version: 1, types: [], taxonomies: [], entries: [] };
}
/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */
const FIELD_NAME_PATTERN = /^[a-z][a-z0-9_]*$/;
const FIELD_TYPES = ["text", "number", "date", "select", "bool", "url", "media"];
const SUPPORTS = [
    "title", "body", "excerpt", "cover", "author", "comments", "revisions",
];
function slugProblem(kind, slug) {
    if (!CONTENT_SLUG_PATTERN.test(slug)) {
        return `The ${kind} slug "${slug}" must be lowercase words joined by hyphens, like "team-members".`;
    }
    if (slug.length > 40)
        return `The ${kind} slug "${slug}" is too long (40 characters at most).`;
    return null;
}
export function validateFieldDef(field) {
    const problems = [];
    const where = field.name || "(unnamed field)";
    if (!FIELD_NAME_PATTERN.test(field.name)) {
        problems.push({ where, message: `Field name "${field.name}" must start with a letter and use lowercase letters, numbers and underscores.` });
    }
    if (!field.label.trim()) {
        problems.push({ where, message: `Field "${field.name}" needs a label people will see.` });
    }
    if (!FIELD_TYPES.includes(field.type)) {
        problems.push({ where, message: `Field "${field.name}" has an unknown type "${String(field.type)}".` });
    }
    if (field.type === "select" && (!field.options || field.options.filter((o) => o.trim()).length === 0)) {
        problems.push({ where, message: `Choice field "${field.name}" needs at least one option to choose from.` });
    }
    if (field.type === "number" && field.min !== undefined && field.max !== undefined && field.min > field.max) {
        problems.push({ where, message: `Number field "${field.name}" has a minimum above its maximum.` });
    }
    if (field.defaultValue !== undefined) {
        const check = validateFieldValue({ ...field, required: false }, field.defaultValue);
        if (check)
            problems.push({ where, message: `Default value for "${field.name}" is not valid: ${check}` });
    }
    return problems;
}
export function validateTaxonomyDef(def) {
    const problems = [];
    const bad = slugProblem("taxonomy", def.slug);
    if (bad)
        problems.push({ where: def.slug, message: bad });
    if (!def.label.trim()) {
        problems.push({ where: def.slug, message: `Taxonomy "${def.slug}" needs a label.` });
    }
    const seen = new Set();
    for (const term of def.terms) {
        const termBad = slugProblem("term", term.slug);
        if (termBad)
            problems.push({ where: def.slug, message: termBad });
        if (seen.has(term.slug)) {
            problems.push({ where: def.slug, message: `Term "${term.slug}" appears twice in "${def.label}".` });
        }
        seen.add(term.slug);
        if (!term.label.trim()) {
            problems.push({ where: def.slug, message: `Term "${term.slug}" needs a label.` });
        }
        if (term.parent && !def.hierarchical) {
            problems.push({
                where: def.slug,
                message: `"${def.label}" is a flat list (like tags), so term "${term.slug}" cannot have a parent. Make it hierarchical for a tree.`,
            });
        }
    }
    for (const term of def.terms) {
        if (!term.parent)
            continue;
        if (!seen.has(term.parent)) {
            problems.push({ where: def.slug, message: `Term "${term.slug}" names a parent "${term.parent}" that does not exist.` });
            continue;
        }
        // Cycle check: walk parents up.
        const chain = new Set([term.slug]);
        let cursor = term;
        while (cursor?.parent) {
            if (chain.has(cursor.parent)) {
                problems.push({ where: def.slug, message: `Terms in "${def.label}" form a loop at "${cursor.parent}" — a term cannot be its own ancestor.` });
                break;
            }
            chain.add(cursor.parent);
            cursor = def.terms.find((t) => t.slug === cursor?.parent);
        }
    }
    return problems;
}
export function validateContentTypeDef(def, knownTaxonomies) {
    const problems = [];
    const bad = slugProblem("content type", def.slug);
    if (bad)
        problems.push({ where: def.slug, message: bad });
    if (RESERVED_CONTENT_SLUGS.has(def.slug)) {
        problems.push({ where: def.slug, message: `"${def.slug}" is already used by a built-in screen. Choose a different slug.` });
    }
    if (!def.label.trim()) {
        problems.push({ where: def.slug, message: `Content type "${def.slug}" needs a label.` });
    }
    const baseBad = slugProblem("permalink base", def.permalinkBase);
    if (baseBad)
        problems.push({ where: def.slug, message: baseBad });
    for (const support of def.supports) {
        if (!SUPPORTS.includes(support)) {
            problems.push({ where: def.slug, message: `Unknown support "${String(support)}" on "${def.label}".` });
        }
    }
    for (const tax of def.taxonomies) {
        if (!knownTaxonomies.has(tax)) {
            problems.push({ where: def.slug, message: `"${def.label}" uses taxonomy "${tax}", which is not registered.` });
        }
    }
    const fieldNames = new Set();
    for (const field of def.fields) {
        if (fieldNames.has(field.name)) {
            problems.push({ where: field.name, message: `Field "${field.name}" is defined twice on "${def.label}".` });
        }
        fieldNames.add(field.name);
        problems.push(...validateFieldDef(field));
    }
    return problems;
}
/** Validate one value against its field. Returns a message, or null. */
export function validateFieldValue(field, value) {
    const empty = value === undefined || value === null ||
        (typeof value === "string" && value.trim() === "");
    if (empty) {
        return field.required ? `"${field.label}" is required.` : null;
    }
    switch (field.type) {
        case "text": {
            if (typeof value !== "string")
                return `"${field.label}" must be text.`;
            const max = field.maxLength ?? 2000;
            if (value.length > max)
                return `"${field.label}" is too long (${max} characters at most).`;
            return null;
        }
        case "number": {
            if (typeof value !== "number" || !Number.isFinite(value)) {
                return `"${field.label}" must be a number.`;
            }
            if (field.min !== undefined && value < field.min)
                return `"${field.label}" must be at least ${field.min}.`;
            if (field.max !== undefined && value > field.max)
                return `"${field.label}" must be at most ${field.max}.`;
            return null;
        }
        case "date": {
            if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
                return `"${field.label}" must be a date like 2026-12-13.`;
            }
            const parsed = new Date(`${value}T00:00:00Z`);
            if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
                return `"${field.label}" is not a real calendar date.`;
            }
            return null;
        }
        case "select": {
            if (typeof value !== "string" || !(field.options ?? []).includes(value)) {
                return `"${field.label}" must be one of: ${(field.options ?? []).join(", ")}.`;
            }
            return null;
        }
        case "bool":
            return typeof value === "boolean" ? null : `"${field.label}" must be yes or no.`;
        case "url": {
            if (typeof value !== "string")
                return `"${field.label}" must be a web address.`;
            const url = value.trim();
            if (/^(javascript|data|vbscript):/i.test(url)) {
                return `"${field.label}" cannot be that kind of link — it is refused for safety.`;
            }
            if (!/^(https?:\/\/|mailto:|tel:|\/)/i.test(url)) {
                return `"${field.label}" must start with https://, http://, mailto:, tel: or /.`;
            }
            return null;
        }
        case "media": {
            if (typeof value !== "string")
                return `"${field.label}" must be a media-library file.`;
            const path = value.trim();
            if (/^(javascript|data):/i.test(path) || path.includes("..")) {
                return `"${field.label}" must be a file from the media library.`;
            }
            return null;
        }
        default:
            return `"${field.label}" has an unknown type.`;
    }
}
/**
 * Validate + normalise a values object against a type's fields.
 * Unknown keys are problems (the store is typed), defaults fill
 * gaps, strings are trimmed.
 */
export function validateEntryValues(type, input) {
    const problems = [];
    const values = {};
    const known = new Set(type.fields.map((f) => f.name));
    for (const key of Object.keys(input)) {
        if (!known.has(key)) {
            problems.push({ where: key, message: `"${key}" is not a field of "${type.label}".` });
        }
    }
    for (const field of type.fields) {
        let value = input[field.name];
        if ((value === undefined || value === null || value === "") && field.defaultValue !== undefined) {
            value = field.defaultValue;
        }
        const problem = validateFieldValue(field, value);
        if (problem) {
            problems.push({ where: field.name, message: problem });
            continue;
        }
        if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
            continue;
        }
        values[field.name] = typeof value === "string" ? value.trim() : value;
    }
    return { ok: problems.length === 0, problems, values };
}
/* ------------------------------------------------------------------ */
/* Registration                                                        */
/* ------------------------------------------------------------------ */
function cloneStore(store) {
    return JSON.parse(JSON.stringify(store));
}
function fail(problems) {
    throw new Error(problems.map((p) => p.message).join(" "));
}
export function getContentType(store, slug) {
    return store.types.find((t) => t.slug === slug) ?? null;
}
export function getTaxonomy(store, slug) {
    return store.taxonomies.find((t) => t.slug === slug) ?? null;
}
export function registerTaxonomy(store, def) {
    const problems = validateTaxonomyDef(def);
    if (getTaxonomy(store, def.slug)) {
        problems.push({ where: def.slug, message: `Taxonomy "${def.slug}" is already registered.` });
    }
    if (problems.length > 0)
        fail(problems);
    const next = cloneStore(store);
    next.taxonomies.push({ ...def, terms: def.terms.map((t) => ({ ...t })) });
    return next;
}
/**
 * Register a content type. Taxonomies may be named (already
 * registered) or given inline, in which case they are
 * registered in the same step. Refused as a whole on any
 * problem — nothing is half-registered.
 */
export function registerContentType(store, input) {
    const next = cloneStore(store);
    const taxonomySlugs = [];
    for (const tax of input.taxonomies ?? []) {
        if (typeof tax === "string") {
            taxonomySlugs.push(tax);
        }
        else {
            if (!getTaxonomy(next, tax.slug)) {
                const problems = validateTaxonomyDef(tax);
                if (problems.length > 0)
                    fail(problems);
                next.taxonomies.push({ ...tax, terms: tax.terms.map((t) => ({ ...t })) });
            }
            taxonomySlugs.push(tax.slug);
        }
    }
    const def = {
        slug: input.slug,
        label: input.label,
        singular: input.singular,
        supports: input.supports ?? ["title", "body", "excerpt", "cover"],
        taxonomies: [...new Set(taxonomySlugs)],
        fields: (input.fields ?? []).map((f) => ({ ...f })),
        hasArchive: input.hasArchive ?? true,
        permalinkBase: input.permalinkBase ?? input.slug,
    };
    const problems = validateContentTypeDef(def, new Set(next.taxonomies.map((t) => t.slug)));
    if (getContentType(next, def.slug)) {
        problems.push({ where: def.slug, message: `Content type "${def.slug}" is already registered.` });
    }
    const baseClash = next.types.find((t) => t.permalinkBase === def.permalinkBase);
    if (baseClash) {
        problems.push({
            where: def.slug,
            message: `The URL base "/${def.permalinkBase}/" is already used by "${baseClash.label}". Two types cannot share one address.`,
        });
    }
    if (problems.length > 0)
        fail(problems);
    next.types.push(def);
    return next;
}
/** Add a term to a taxonomy (parent rules enforced). */
export function addTerm(store, taxonomySlug, term) {
    const tax = getTaxonomy(store, taxonomySlug);
    if (!tax)
        throw new Error(`Taxonomy "${taxonomySlug}" is not registered.`);
    const updated = { ...tax, terms: [...tax.terms, term] };
    const problems = validateTaxonomyDef(updated);
    if (problems.length > 0)
        fail(problems);
    const next = cloneStore(store);
    const target = next.taxonomies.find((t) => t.slug === taxonomySlug);
    target.terms.push({ ...term });
    return next;
}
/** A term plus every descendant slug (hierarchical filtering). */
export function termAndDescendants(tax, slug) {
    const out = [slug];
    let frontier = [slug];
    while (frontier.length > 0) {
        const children = tax.terms
            .filter((t) => t.parent !== undefined && frontier.includes(t.parent))
            .map((t) => t.slug)
            .filter((s) => !out.includes(s));
        out.push(...children);
        frontier = children;
    }
    return out;
}
/** Terms as a tree for pickers (flat taxonomies: one level). */
export function termTree(tax) {
    const nodes = new Map(tax.terms.map((t) => [t.slug, { ...t, depth: 0, children: [] }]));
    const roots = [];
    for (const node of nodes.values()) {
        const parent = node.parent ? nodes.get(node.parent) : undefined;
        if (parent && tax.hierarchical)
            parent.children.push(node);
        else
            roots.push(node);
    }
    const setDepth = (list, depth) => {
        for (const node of list) {
            node.depth = depth;
            node.children.sort((a, b) => a.label.localeCompare(b.label));
            setDepth(node.children, depth + 1);
        }
    };
    roots.sort((a, b) => a.label.localeCompare(b.label));
    setDepth(roots, 0);
    return roots;
}
/* ------------------------------------------------------------------ */
/* Entries CRUD                                                        */
/* ------------------------------------------------------------------ */
function slugifyTitle(title) {
    const slug = title
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80)
        .replace(/-+$/g, "");
    return slug === "" ? "entry" : slug;
}
function requireType(store, typeSlug) {
    const type = getContentType(store, typeSlug);
    if (!type)
        throw new Error(`Content type "${typeSlug}" is not registered.`);
    return type;
}
function checkTerms(store, type, terms) {
    const problems = [];
    for (const [taxSlug, slugs] of Object.entries(terms)) {
        if (!type.taxonomies.includes(taxSlug)) {
            problems.push({ where: taxSlug, message: `"${type.label}" does not use taxonomy "${taxSlug}".` });
            continue;
        }
        const tax = getTaxonomy(store, taxSlug);
        for (const slug of slugs) {
            if (!tax?.terms.some((t) => t.slug === slug)) {
                problems.push({ where: taxSlug, message: `Term "${slug}" does not exist in "${tax?.label ?? taxSlug}".` });
            }
        }
    }
    return problems;
}
let entryCounter = 0;
export function createEntry(store, typeSlug, input, options = {}) {
    const type = requireType(store, typeSlug);
    const title = input.title.trim();
    const problems = [];
    if (type.supports.includes("title") && title === "") {
        problems.push({ where: "title", message: `A ${type.singular ?? type.label} entry needs a title.` });
    }
    const slug = input.slug?.trim() || slugifyTitle(title);
    const slugBad = slugProblem("entry", slug);
    if (slugBad)
        problems.push({ where: "slug", message: slugBad });
    if (store.entries.some((e) => e.typeSlug === typeSlug && e.slug === slug)) {
        problems.push({
            where: "slug",
            message: `Another ${type.singular ?? type.label} already uses the address "/${type.permalinkBase}/${slug}/".`,
        });
    }
    const checked = validateEntryValues(type, input.values ?? {});
    problems.push(...checked.problems);
    problems.push(...checkTerms(store, type, input.terms ?? {}));
    if (problems.length > 0)
        fail(problems);
    const at = (options.now ?? new Date()).toISOString();
    entryCounter += 1;
    const entry = {
        id: options.id ?? `entry-${Date.parse(at)}-${entryCounter}`,
        typeSlug,
        slug,
        title,
        status: input.status ?? "draft",
        values: checked.values,
        terms: Object.fromEntries(Object.entries(input.terms ?? {}).map(([k, v]) => [k, [...new Set(v)]])),
        author: (input.author ?? "").trim(),
        createdAt: at,
        updatedAt: at,
    };
    const next = cloneStore(store);
    next.entries.push(entry);
    return { store: next, entry };
}
export function getEntry(store, typeSlug, slugOrId) {
    return (store.entries.find((e) => e.typeSlug === typeSlug && (e.slug === slugOrId || e.id === slugOrId)) ??
        null);
}
export function updateEntry(store, typeSlug, slugOrId, patch, now = new Date()) {
    const type = requireType(store, typeSlug);
    const existing = getEntry(store, typeSlug, slugOrId);
    if (!existing)
        throw new Error(`No ${type.singular ?? type.label} entry "${slugOrId}" exists.`);
    const merged = {
        title: patch.title ?? existing.title,
        slug: patch.slug ?? existing.slug,
        status: patch.status ?? existing.status,
        values: patch.values ?? existing.values,
        terms: patch.terms ?? existing.terms,
        author: patch.author ?? existing.author,
    };
    // Reuse create-time validation by checking against a store
    // without this entry (so its own slug does not clash).
    const without = {
        ...cloneStore(store),
        entries: store.entries.filter((e) => e.id !== existing.id),
    };
    const { entry } = createEntry(without, typeSlug, merged, {
        now,
        id: existing.id,
    });
    entry.createdAt = existing.createdAt;
    const next = cloneStore(store);
    next.entries = next.entries.map((e) => (e.id === existing.id ? entry : e));
    return { store: next, entry };
}
export function deleteEntry(store, typeSlug, slugOrId) {
    const existing = getEntry(store, typeSlug, slugOrId);
    if (!existing)
        throw new Error(`Entry "${slugOrId}" does not exist.`);
    const next = cloneStore(store);
    next.entries = next.entries.filter((e) => e.id !== existing.id);
    return next;
}
/** List entries of one type: search, status, term and author filters. */
export function listEntries(store, typeSlug, query = {}) {
    requireType(store, typeSlug);
    const status = query.status ?? "all";
    const words = (query.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    let termSlugs = null;
    if (query.term) {
        const tax = getTaxonomy(store, query.term.taxonomy);
        termSlugs = new Set(tax && tax.hierarchical
            ? termAndDescendants(tax, query.term.slug)
            : [query.term.slug]);
    }
    const shown = store.entries.filter((entry) => {
        if (entry.typeSlug !== typeSlug)
            return false;
        if (status !== "all" && entry.status !== status)
            return false;
        if (query.author && entry.author.toLowerCase() !== query.author.trim().toLowerCase())
            return false;
        if (query.term && termSlugs) {
            const mine = entry.terms[query.term.taxonomy] ?? [];
            if (!mine.some((s) => termSlugs.has(s)))
                return false;
        }
        if (words.length === 0)
            return true;
        const haystack = [
            entry.title, entry.slug, entry.author,
            ...Object.values(entry.values).map(String),
            ...Object.values(entry.terms).flat(),
        ].join("\n").toLowerCase();
        return words.every((w) => haystack.includes(w));
    });
    const sort = query.sort ?? "newest";
    return shown.sort((a, b) => {
        if (sort === "title")
            return a.title.localeCompare(b.title) || a.slug.localeCompare(b.slug);
        if (sort === "oldest")
            return a.createdAt.localeCompare(b.createdAt) || a.slug.localeCompare(b.slug);
        return b.createdAt.localeCompare(a.createdAt) || a.slug.localeCompare(b.slug);
    });
}
/* ------------------------------------------------------------------ */
/* Permalinks                                                          */
/* ------------------------------------------------------------------ */
/** Archive (listing) address, or null when the type has none. */
export function archivePermalink(type) {
    return type.hasArchive ? `/${type.permalinkBase}/` : null;
}
export function entryPermalink(type, entry) {
    return `/${type.permalinkBase}/${entry.slug}/`;
}
export function termPermalink(tax, term) {
    return `/${tax.slug}/${term.slug}/`;
}
/* ------------------------------------------------------------------ */
/* Persisted shape                                                     */
/* ------------------------------------------------------------------ */
/**
 * Read the persisted store. Anything unreadable becomes an
 * empty store with the problems named — never a silent
 * half-load presented as the owner's data.
 */
export function parseContentStore(value) {
    if (value === null || value === undefined)
        return { store: emptyContentStore(), problems: [] };
    if (typeof value !== "object" || Array.isArray(value)) {
        return {
            store: emptyContentStore(),
            problems: [{ where: "store", message: "The saved content-types data is not readable, so nothing was loaded." }],
        };
    }
    const raw = value;
    const store = {
        version: 1,
        types: Array.isArray(raw.types) ? raw.types : [],
        taxonomies: Array.isArray(raw.taxonomies) ? raw.taxonomies : [],
        entries: Array.isArray(raw.entries) ? raw.entries : [],
    };
    const problems = [];
    const taxSlugs = new Set(store.taxonomies.map((t) => t.slug));
    for (const tax of store.taxonomies)
        problems.push(...validateTaxonomyDef(tax));
    for (const type of store.types)
        problems.push(...validateContentTypeDef(type, taxSlugs));
    for (const entry of store.entries) {
        const type = getContentType(store, entry.typeSlug);
        if (!type) {
            problems.push({ where: entry.slug, message: `Entry "${entry.slug}" belongs to unregistered type "${entry.typeSlug}".` });
            continue;
        }
        problems.push(...validateEntryValues(type, entry.values ?? {}).problems);
    }
    return { store, problems };
}
export function serialiseContentStore(store) {
    return `${JSON.stringify(store, null, 2)}\n`;
}
//# sourceMappingURL=content-types.js.map