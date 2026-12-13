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
 * decides shapes and validity, and carries the row mapping +
 * parameterised SQL for the auto-created content tables
 * (auto-tables.ts) plus a local-store fallback; the caller
 * owns the connection. Build-time archive/single page
 * generation lives in entry-pages.ts.
 *
 * Field types include the composite three: "group" (a named
 * bundle of sub-fields), "repeater" (rows of sub-fields,
 * min/max rows) and "relationship" (a reference — or, with
 * `multiple`, references — to entries of another (or the same)
 * content type, existence-checked against the store).
 */
export declare const CONTENT_SLUG_PATTERN: RegExp;
/** Slugs the built-in screens already own. */
export declare const RESERVED_CONTENT_SLUGS: Set<string>;
export type FieldType = "text" | "number" | "date" | "select" | "bool" | "url" | "media" | "group" | "repeater" | "relationship";
/** A stored field value: scalar, group object, repeater rows,
 *  or relationship reference(s) (entry id or slug). */
export type FieldScalar = string | number | boolean;
export interface FieldValueObject {
    [name: string]: FieldValue;
}
export type FieldValue = FieldScalar | FieldValueObject | FieldValueObject[] | string[];
/** Admin catalogue: every field type with its plain-English hint. */
export declare const FIELD_TYPE_CATALOGUE: {
    type: FieldType;
    label: string;
    hint: string;
    composite: boolean;
}[];
/** Deepest group/repeater nesting accepted in a field schema. */
export declare const MAX_FIELD_DEPTH = 3;
/** Most rows a repeater value may hold, whatever maxRows says. */
export declare const MAX_REPEATER_ROWS = 200;
export interface CustomFieldDef {
    /** Machine name, e.g. "price" — a slug with underscores allowed. */
    name: string;
    label: string;
    type: FieldType;
    required?: boolean;
    /** Allowed values for type "select". */
    options?: string[];
    /** Bounds for type "number". */
    min?: number;
    max?: number;
    /** Longest accepted text (type "text"). Default 2000. */
    maxLength?: number;
    /** Sub-fields for type "group" / "repeater" (required there). */
    subFields?: CustomFieldDef[];
    /** Row bounds for type "repeater". */
    minRows?: number;
    maxRows?: number;
    /** Target content-type slug for type "relationship". */
    relatedType?: string;
    /** Type "relationship": true = many references, false = one. */
    multiple?: boolean;
    defaultValue?: FieldValue;
    hint?: string;
}
export interface TaxonomyTerm {
    slug: string;
    label: string;
    /** Parent term slug — hierarchical taxonomies only. */
    parent?: string;
}
export interface TaxonomyDef {
    slug: string;
    label: string;
    /** true = tree with parents (categories); false = flat (tags). */
    hierarchical: boolean;
    terms: TaxonomyTerm[];
}
export type ContentSupport = "title" | "body" | "excerpt" | "cover" | "author" | "comments" | "revisions";
export interface ContentTypeDef {
    slug: string;
    label: string;
    singular?: string;
    supports: ContentSupport[];
    /** Taxonomy slugs attached to this type. */
    taxonomies: string[];
    fields: CustomFieldDef[];
    /** Whether an archive (listing) page exists for this type. */
    hasArchive: boolean;
    /** URL base; defaults to the slug. */
    permalinkBase: string;
}
/** What an owner supplies to register a type (taxonomies may be inline). */
export interface RegisterContentTypeInput {
    slug: string;
    label: string;
    singular?: string;
    supports?: ContentSupport[];
    taxonomies?: (string | TaxonomyDef)[];
    fields?: CustomFieldDef[];
    hasArchive?: boolean;
    permalinkBase?: string;
}
export type EntryStatus = "draft" | "published";
export interface ContentEntry {
    id: string;
    typeSlug: string;
    slug: string;
    title: string;
    status: EntryStatus;
    /** Body in the same safe formatting subset as post bodies. */
    body?: string;
    excerpt?: string;
    /** Media-library path (assets/…) or an https image address. */
    cover?: string;
    coverAlt?: string;
    /** Custom field values, keyed by field name. */
    values: Record<string, FieldValue>;
    /** Term slugs per taxonomy slug. */
    terms: Record<string, string[]>;
    author: string;
    createdAt: string;
    updatedAt: string;
}
export interface ContentStore {
    version: 1;
    types: ContentTypeDef[];
    taxonomies: TaxonomyDef[];
    entries: ContentEntry[];
}
export declare function emptyContentStore(): ContentStore;
export interface ContentProblem {
    /** Field name / taxonomy slug / type slug the problem belongs to. */
    where: string;
    message: string;
}
export declare function validateFieldDef(field: CustomFieldDef, depth?: number): ContentProblem[];
/** Every relationship target named by a field list (nested too). */
export declare function relationshipTargets(fields: CustomFieldDef[]): {
    field: string;
    relatedType: string;
}[];
export declare function validateTaxonomyDef(def: TaxonomyDef): ContentProblem[];
export declare function validateContentTypeDef(def: ContentTypeDef, knownTaxonomies: ReadonlySet<string>, 
/** When given, relationship targets must be registered (or self). */
knownContentTypes?: ReadonlySet<string>): ContentProblem[];
/** Store context for relationship existence checks. */
export interface FieldValueContext {
    store?: ContentStore;
    /** Id of the entry being saved (direct self-links are refused). */
    selfEntryId?: string;
    /** Type + slug of the entry being saved (slug self-links too). */
    selfTypeSlug?: string;
    selfSlug?: string;
}
/** Validate one value against its field. Returns a message, or null. */
export declare function validateFieldValue(field: CustomFieldDef, value: unknown, context?: FieldValueContext): string | null;
/**
 * Validate + normalise a values object against a type's fields.
 * Unknown keys are problems (the store is typed), defaults fill
 * gaps, strings are trimmed, groups/repeaters normalise
 * recursively and relationship references are checked against
 * the store when one is supplied.
 */
export declare function validateEntryValues(type: ContentTypeDef, input: Record<string, unknown>, context?: FieldValueContext): {
    ok: boolean;
    problems: ContentProblem[];
    values: Record<string, FieldValue>;
};
export declare function getContentType(store: ContentStore, slug: string): ContentTypeDef | null;
export declare function getTaxonomy(store: ContentStore, slug: string): TaxonomyDef | null;
export declare function registerTaxonomy(store: ContentStore, def: TaxonomyDef): ContentStore;
/**
 * Register a content type. Taxonomies may be named (already
 * registered) or given inline, in which case they are
 * registered in the same step. Refused as a whole on any
 * problem — nothing is half-registered.
 */
export declare function registerContentType(store: ContentStore, input: RegisterContentTypeInput): ContentStore;
/** Add a term to a taxonomy (parent rules enforced). */
export declare function addTerm(store: ContentStore, taxonomySlug: string, term: TaxonomyTerm): ContentStore;
/** A term plus every descendant slug (hierarchical filtering). */
export declare function termAndDescendants(tax: TaxonomyDef, slug: string): string[];
export interface TermNode extends TaxonomyTerm {
    depth: number;
    children: TermNode[];
}
/** Terms as a tree for pickers (flat taxonomies: one level). */
export declare function termTree(tax: TaxonomyDef): TermNode[];
export interface EntryInput {
    title: string;
    slug?: string;
    status?: EntryStatus;
    body?: string;
    excerpt?: string;
    cover?: string;
    coverAlt?: string;
    values?: Record<string, unknown>;
    terms?: Record<string, string[]>;
    author?: string;
}
export declare function createEntry(store: ContentStore, typeSlug: string, input: EntryInput, options?: {
    now?: Date;
    id?: string;
}): {
    store: ContentStore;
    entry: ContentEntry;
};
export declare function getEntry(store: ContentStore, typeSlug: string, slugOrId: string): ContentEntry | null;
export declare function updateEntry(store: ContentStore, typeSlug: string, slugOrId: string, patch: Partial<EntryInput>, now?: Date): {
    store: ContentStore;
    entry: ContentEntry;
};
export declare function deleteEntry(store: ContentStore, typeSlug: string, slugOrId: string): ContentStore;
export interface EntryQuery {
    query?: string;
    status?: EntryStatus | "all";
    /** Filter to a term (descendants included when hierarchical). */
    term?: {
        taxonomy: string;
        slug: string;
    };
    author?: string;
    sort?: "newest" | "oldest" | "title";
}
/** List entries of one type: search, status, term and author filters. */
export declare function listEntries(store: ContentStore, typeSlug: string, query?: EntryQuery): ContentEntry[];
/** Archive (listing) address, or null when the type has none. */
export declare function archivePermalink(type: ContentTypeDef): string | null;
export declare function entryPermalink(type: ContentTypeDef, entry: ContentEntry): string;
export declare function termPermalink(tax: TaxonomyDef, term: TaxonomyTerm): string;
/**
 * Read the persisted store. Anything unreadable becomes an
 * empty store with the problems named — never a silent
 * half-load presented as the owner's data.
 */
export declare function parseContentStore(value: unknown): {
    store: ContentStore;
    problems: ContentProblem[];
};
export declare function serialiseContentStore(store: ContentStore): string;
/**
 * Edit a registered type (label, supports, taxonomies, fields,
 * archive, permalink base). The slug is the identity and cannot
 * change. Refused as a whole when the new schema would make an
 * existing entry invalid — the owner fixes entries first, data
 * is never silently dropped.
 */
export declare function updateContentType(store: ContentStore, slug: string, patch: Partial<Omit<RegisterContentTypeInput, "slug">>): ContentStore;
/**
 * Delete a content type. Refused while entries exist (unless
 * `force`, which deletes them too) and while another type's
 * relationship field points at it. Taxonomies are kept.
 */
export declare function deleteContentType(store: ContentStore, slug: string, options?: {
    force?: boolean;
}): ContentStore;
/** Delete a taxonomy; refused while a type uses it or entries carry its terms. */
export declare function deleteTaxonomy(store: ContentStore, slug: string): ContentStore;
/** Duplicate an entry as a draft with a fresh slug ("-copy", "-copy-2", …). */
export declare function duplicateEntry(store: ContentStore, typeSlug: string, slugOrId: string, now?: Date): {
    store: ContentStore;
    entry: ContentEntry;
};
export declare function setEntryStatus(store: ContentStore, typeSlug: string, slugOrId: string, status: EntryStatus, now?: Date): {
    store: ContentStore;
    entry: ContentEntry;
};
/**
 * Resolve a relationship value to its entries, in reference
 * order. Missing targets are skipped (validation catches them
 * at save time); `publishedOnly` is the rendering gate.
 */
export declare function resolveRelationship(store: ContentStore, field: CustomFieldDef, value: FieldValue | undefined, options?: {
    publishedOnly?: boolean;
}): ContentEntry[];
/** Picker options for a relationship field (admin model). */
export declare function relationshipOptions(store: ContentStore, relatedType: string, query?: string): {
    id: string;
    slug: string;
    title: string;
    status: EntryStatus;
}[];
export type ContentSqlDialect = "mysql" | "postgres";
export interface ContentRows {
    types: Record<string, string | null>[];
    taxonomies: Record<string, string | null>[];
    entries: Record<string, string | null>[];
}
export declare function contentStoreToRows(store: ContentStore): ContentRows;
/** Rebuild the store from database rows; unreadable rows are named. */
export declare function contentStoreFromRows(rows: {
    types?: Record<string, unknown>[];
    taxonomies?: Record<string, unknown>[];
    entries?: Record<string, unknown>[];
}): {
    store: ContentStore;
    problems: ContentProblem[];
};
export interface ContentSqlStatement {
    describe: string;
    sql: string;
    params: unknown[];
}
/**
 * Replace-all sync statements for the content tables (the same
 * discipline as sqlReplaceRows): DELETE then parameterised
 * INSERTs. Identifiers come only from the allowlist above and
 * the validated prefix; every value is a bound parameter.
 * Run inside a transaction where the driver supports one.
 */
export declare function contentStoreReplaceStatements(dialect: ContentSqlDialect, prefix: string, store: ContentStore): ContentSqlStatement[];
/** SELECT statements that read the whole content store back. */
export declare function contentStoreReadQueries(dialect: ContentSqlDialect, prefix: string): {
    key: keyof ContentRows;
    sql: string;
}[];
export interface ContentSqlExecutor {
    query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>;
}
/** Save the store into the website's own MySQL/Postgres database. */
export declare function saveContentStoreSql(executor: ContentSqlExecutor, dialect: ContentSqlDialect, prefix: string, store: ContentStore): Promise<{
    statements: number;
}>;
/** Load the store from the website's own MySQL/Postgres database. */
export declare function loadContentStoreSql(executor: ContentSqlExecutor, dialect: ContentSqlDialect, prefix: string): Promise<{
    store: ContentStore;
    problems: ContentProblem[];
}>;
export interface ContentStoreBacking {
    read(): string | null;
    write(text: string): void;
}
export interface LocalContentStore {
    kind: "local";
    /** Honest label for the UI: this never leaves the device. */
    label: string;
    load(): {
        store: ContentStore;
        problems: ContentProblem[];
    };
    save(store: ContentStore): void;
}
/**
 * Local-only persistence (no database connected yet): one JSON
 * document in the supplied backing (a file, localStorage, or —
 * by default — memory). Saving an invalid store is refused.
 */
export declare function createLocalContentStore(backing?: ContentStoreBacking): LocalContentStore;
