/**
 * Kelik Client Editor — site model (spec 3.11, docs/EDITOR.md).
 *
 * Builds the client-facing editing model for one Kelik project from
 * its source files: pages with their editable texts and images
 * (addressed by section index + text path, the Studio scheme plus
 * USE-component values), DATA tables with their RECORD rows, design
 * tokens (brand colours) and BUSINESS settings.
 *
 * Everything here is pure and browser-safe: it works on source
 * strings supplied by a FileProvider, never on the filesystem
 * directly, so the same code runs in the localhost server, the
 * live (GitHub-backed) API function and the tests.
 *
 * Security invariant: the model only ever *reads* source through
 * the parser. Edits (edits.ts) mutate the AST and re-print; client
 * values are never concatenated into source text.
 */
import type { AccordionItemNode, BodyNode, DataNode, ProgramNode, TabNode } from "../ast.js";
import type { KelikProject } from "../project.js";
/** Reads project files by project-relative path. */
export interface FileProvider {
    read(relPath: string): string | null;
    list?(prefix: string): string[];
}
/**
 * A provider that serves `overlay` contents first, then falls
 * back to `base` (spec 3.13: generated blog sources, theme
 * previews). Paths are normalised the same way stores do.
 */
export declare function overlayProvider(base: FileProvider, overlay: Record<string, string>): FileProvider;
/** One editable text or prop value inside a page section. */
export interface Editable {
    /** Section index among the page BODY children. */
    section: number;
    /** `<nodePath>#<field>` — field is `text`, `prop:NAME` or `use:NAME`. */
    path: string;
    /** Node kind for UI labelling (H1, P, IMAGE, USE, …). */
    kind: string;
    /** Current value. */
    text: string;
    /** True when this editable is an image SOURCE (rendered as <img>). */
    isImage?: boolean;
    /** For images: the ALT editable path on the same node, when present. */
    altPath?: string;
    /** For images: current ALT text. */
    alt?: string;
}
export interface PageModel {
    /** Project-relative source file, e.g. "src/index.kelik". */
    file: string;
    /** Public path, e.g. "index.html". */
    path: string;
    label: string;
    /** Page <title> / PAGE name for display. */
    title: string;
    editables: Editable[];
    /** Section labels in order (for the "page text" list grouping). */
    sections: {
        index: number;
        kind: string;
        label: string;
    }[];
    /** True when the page source failed to parse (editables empty). */
    parseError: string | null;
}
export interface DataFieldModel {
    name: string;
    type: string;
    required: boolean;
    choices?: string[];
}
export interface DataTableModel {
    /** Page file declaring the table. */
    file: string;
    name: string;
    backend: string;
    fields: DataFieldModel[];
    /** RECORD rows: field name → value (string form; BOOL as "TRUE"/"FALSE"). */
    records: Record<string, string>[];
}
export interface BusinessModel {
    /** Page file whose BUSINESS block is edited (first page that has one). */
    file: string | null;
    /** Prop name → value (NAME, PHONE, EMAIL, HOURS, AREA, URL, TYPE, …). */
    props: Record<string, string>;
}
export interface SiteModel {
    name: string;
    pages: PageModel[];
    tables: DataTableModel[];
    /** Design tokens from kelik.json (brand colours live here). */
    tokens: Record<string, string>;
    business: BusinessModel;
}
/** Nodes reachable in an editor walk (tabs/items are not BodyNodes). */
export type WalkNode = BodyNode | TabNode | AccordionItemNode;
export declare function childList(node: WalkNode): WalkNode[];
export declare function bodyChildren(ast: ProgramNode): BodyNode[];
export declare function resolveNodePath(section: BodyNode, nodePath: string): WalkNode;
export declare function pageModel(file: string, path: string, label: string, source: string): PageModel;
export declare function tableModel(file: string, table: DataNode): DataTableModel;
/** Build the full site model for a project. */
export declare function buildSiteModel(project: KelikProject, files: FileProvider): SiteModel;
