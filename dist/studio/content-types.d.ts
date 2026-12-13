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
export declare const CONTENT_SLUG_PATTERN: RegExp;
/** Slugs the built-in screens already own. */
export declare const RESERVED_CONTENT_SLUGS: Set<string>;
export type FieldType = "text" | "number" | "date" | "select" | "bool" | "url" | "media";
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
    defaultValue?: string | number | boolean;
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
    /** Custom field values, keyed by field name. */
    values: Record<string, string | number | boolean>;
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
export declare function validateFieldDef(field: CustomFieldDef): ContentProblem[];
export declare function validateTaxonomyDef(def: TaxonomyDef): ContentProblem[];
export declare function validateContentTypeDef(def: ContentTypeDef, knownTaxonomies: ReadonlySet<string>): ContentProblem[];
/** Validate one value against its field. Returns a message, or null. */
export declare function validateFieldValue(field: CustomFieldDef, value: unknown): string | null;
/**
 * Validate + normalise a values object against a type's fields.
 * Unknown keys are problems (the store is typed), defaults fill
 * gaps, strings are trimmed.
 */
export declare function validateEntryValues(type: ContentTypeDef, input: Record<string, unknown>): {
    ok: boolean;
    problems: ContentProblem[];
    values: Record<string, string | number | boolean>;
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
