/**
 * Kelik Studio — build-time rendering for custom content types.
 *
 * Entries become real Kelik pages at build/publish time, the
 * same way blog posts do (blog.ts `prepareBlog`): one archive
 * page per type that has one (`/<base>/`), one single page per
 * published entry (`/<base>/<slug>/`), and one archive per
 * taxonomy term in use (`/<taxonomy>/<term>/`). Sources are
 * plain Kelik, so they compile, proof-verify and inherit the
 * site layout like every other page. Entry content is data,
 * never HTML — a field value cannot inject markup.
 *
 * Visibility gate: only `published` entries are generated,
 * listed, linked or named. Drafts never appear in a generated
 * source; a relationship pointing at a draft (or a deleted
 * entry) renders without that link and is reported as a
 * problem instead of leaking or breaking the build.
 */
import type { KelikProject } from "../project.js";
import { type FileProvider } from "../editor/model.js";
import { type ContentEntry, type ContentProblem, type ContentStore, type ContentTypeDef, type CustomFieldDef, type FieldValue, type TaxonomyDef } from "./content-types.js";
export interface EntryPage {
    kind: "archive" | "single" | "term";
    typeSlug: string;
    /** Entry slug (single pages) or term slug (term pages). */
    slug?: string;
    /** Generated Kelik source file, e.g. "src/properties/rose.kelik". */
    file: string;
    /** Published path, e.g. "properties/rose/index.html" (= /properties/rose/). */
    path: string;
    label: string;
    /** Archive pages join site navigation; singles/terms do not. */
    nav: boolean;
    source: string;
}
export interface EntryPagesOptions {
    siteName?: string;
    /** Layout name to wrap generated pages in (project's main layout). */
    layout?: string | null;
    /** Absolute site origin for canonical / OG URLs, e.g. https://example.co.uk */
    siteUrl?: string;
    /** Site-wide custom CSS stamped into generated pages' HEAD. */
    globalCss?: string;
}
export interface GeneratedEntryPages {
    pages: EntryPage[];
    problems: ContentProblem[];
}
/** Published entries of a type, newest first — the visibility gate. */
export declare function visibleEntries(store: ContentStore, typeSlug: string): ContentEntry[];
export declare function archivePagePath(type: ContentTypeDef): string;
export declare function entryPagePath(type: ContentTypeDef, entry: ContentEntry): string;
export declare function termPagePath(tax: TaxonomyDef, termSlug: string): string;
/**
 * Render one field value as Kelik lines. Groups and repeaters
 * recurse; relationships link to the related published entries.
 */
export declare function fieldValueLines(store: ContentStore, field: CustomFieldDef, value: FieldValue | undefined, pagePath: string, problems: ContentProblem[], depth?: number): string[];
/**
 * Generate archive + single (+ term) Kelik pages for every
 * content type in the store. Published entries only. Path
 * collisions (e.g. a taxonomy slug equal to a type's permalink
 * base) keep the first page and report the clash.
 */
export declare function generateEntryPages(store: ContentStore, options?: EntryPagesOptions): GeneratedEntryPages;
export interface PreparedEntryPages {
    /** Project with generated entry pages added (archives nav-visible). */
    project: KelikProject;
    /** Overlay provider serving the generated sources. */
    files: FileProvider;
    pages: EntryPage[];
    problems: ContentProblem[];
}
/**
 * Prepare content-type pages for a build/publish, mirroring
 * `prepareBlog`: returns the augmented project + overlay files
 * so the caller compiles them like every other page. Existing
 * project pages under a generated path are replaced (the
 * generated page wins); returns null when no types exist.
 */
export declare function prepareEntryPages(project: KelikProject, files: FileProvider, store: ContentStore, options?: EntryPagesOptions): PreparedEntryPages | null;
