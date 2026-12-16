/**
 * Multi-page expansion (spec 3.5): INCLUDE partials, LAYOUT merge,
 * PAGES navigation generation, design-token resolution and form
 * key injection.
 *
 * This phase runs between parsing and semantic analysis. It is the
 * only phase that touches other files, and it does so through
 * resolver callbacks supplied by the caller (the CLI reads from
 * disk; tests supply in-memory maps; the pure compile() API with
 * no resolvers reports KL3038/KL3039 for INCLUDE/LAYOUT use).
 *
 * Nodes that arrive from partials or layout files keep their own
 * spans, tagged with `span.file`, so diagnostics name the right
 * file and Click-to-Edit can skip foreign text.
 */
import { type Diagnostic } from "./diagnostics.js";
import { type ComponentNode, type ProgramNode, type StylesNode } from "./ast.js";
import type { PluginRegistry } from "./plugins.js";
/** A resolved external file: its source text and display name. */
export interface ResolvedFile {
    source: string;
    /** File identity used for span tagging and cycle detection. */
    file: string;
}
/** Resolve an INCLUDE path relative to the including file. */
export type IncludeResolver = (path: string, fromFile: string | undefined) => ResolvedFile | null;
/** Resolve a LAYOUT name to its layout file. */
export type LayoutResolver = (name: string) => ResolvedFile | null;
/** One entry of the project page list (kelik.json "pages"). */
export interface ProjectPage {
    /** Source file, e.g. "lessons.kelik". */
    file: string;
    /** Public path, e.g. "lessons.html" or "/lessons". */
    path: string;
    /** Navigation label, e.g. "Lessons". */
    label: string;
}
export interface ExpandOptions {
    resolveInclude?: IncludeResolver;
    resolveLayout?: LayoutResolver;
    /**
     * Site chrome (Zain, 2026-12-13): the website's one shared
     * layout — its header and footer are defined once and applied
     * automatically to EVERY page (pages, posts, archive, single,
     * 404, search, shop) that does not name its own LAYOUT. A page
     * hides the shared header/footer only explicitly, with
     * LAYOUT "none". Null/absent = no shared layout in this project.
     */
    defaultLayout?: string | null;
    /** Design tokens by name (kelik.json "tokens"). */
    tokens?: Record<string, string>;
    /** Project class library (spec 3.4, kelik.json "styles" file), merged under layout/page classes. */
    projectStyles?: StylesNode | null;
    /** Project page list for PAGES expansion and nav ACTIVE marking. */
    pages?: ProjectPage[];
    /** Public path of the page being compiled, e.g. "lessons.html". */
    pagePath?: string;
    /** Project-relative source file of the page, e.g. "src/index.kelik" — INCLUDE resolves relative to its folder. */
    sourceFile?: string;
    /** Web3Forms access key from kelik.json "forms" (never a secret). */
    web3formsKey?: string;
    /**
     * Installed registry components (spec 3.10): COMPONENT
     * declarations loaded from the project's components/ directory.
     * A page COMPONENT with the same name overrides the installed
     * one (with a KL3070 warning); installed components never warn
     * when unused — they are a library, not page content.
     */
    externalComponents?: ComponentNode[];
    /** Diagnostics from loading externalComponents (parse errors etc.). */
    externalComponentDiagnostics?: Diagnostic[];
}
/**
 * Pick the website's one shared layout: "main" when present,
 * otherwise the first declared layout, otherwise a layouts/main.kelik
 * file that exists even without a kelik.json entry.
 */
export declare function defaultLayoutName(layouts: Record<string, string>, mainLayoutFileExists?: boolean): string | null;
/** Normalise a link URL / page path for ACTIVE comparison. */
export declare function normalizePagePath(path: string): string;
/**
 * Page-relative href from one site path to another (spec 3.13):
 * "blog/post.html" → "index.html" becomes "../index.html", so
 * PAGES menus and generated links work from nested pages.
 */
export declare function relativePageHref(fromPath: string, toPath: string): string;
/**
 * Tag every span of an installed COMPONENT (spec 3.10) with its
 * source file, so diagnostics inside the template name the
 * component file rather than the page using it.
 */
export declare function tagComponentFile(component: ComponentNode, file: string): void;
/**
 * Run the spec-3.5 expansion phase over a parsed program.
 * Mutates the AST in place; returns diagnostics.
 */
export declare function expandProgram(ast: ProgramNode, options: ExpandOptions, registry?: PluginRegistry): Diagnostic[];
