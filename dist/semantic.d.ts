/**
 * Kelik semantic analyzer.
 *
 * Runs over the AST produced by the parser and reports meaning-level
 * problems the grammar cannot express: missing required properties,
 * unsafe URLs, unknown properties, misplaced ITEM/INPUT nodes,
 * duplicate generated element IDs, and accessibility gaps.
 *
 * Note on KL3005 (duplicate HEAD/STYLE/BODY/SCRIPT): the AST holds a
 * single slot per block kind, so duplicates never reach this phase.
 * The parser emits KL3005 and keeps the first block; see parser.ts.
 */
import type { Diagnostic } from "./diagnostics.js";
import type { ProgramNode } from "./ast.js";
import type { PluginRegistry } from "./plugins.js";
import { type LiveProjectConfig } from "./live/model.js";
/** Page-level STYLE WIDTH: a px content-column width, 480–1600 (spec 3.0). */
export declare function parseContentWidth(value: string): number | null;
/** Default content-column width when STYLE WIDTH is absent (spec 3.0). */
export declare const DEFAULT_CONTENT_WIDTH = 860;
/**
 * Spec 3.9: an ACCENT colour may be a linear gradient for gradient
 * text. Spec 3.10: every stop must be a valid colour.
 */
export declare function isValidAccentGradient(value: string): boolean;
/** Slugify an INPUT name the way code generation derives element IDs. */
export declare function slugify(name: string): string;
/**
 * Five-field cron validation (spec 3.8): each field is *, a number,
 * a range, a step, or a comma list of those, within the field's
 * bounds (minute 0-59, hour 0-23, day 1-31, month 1-12, weekday
 * 0-7). Month/weekday names (JAN, MON) are accepted like pg_cron.
 */
export declare function isValidCron(expr: string): boolean;
/** Project pages known to a compile, for local-link checking (spec 3.10). */
export interface KnownPages {
    /** Public page paths, e.g. "index.html", "guides/start.html". */
    paths: readonly string[];
    /** True when `paths` is the project's complete page list (kelik.json "pages"). */
    authoritative: boolean;
    /** Public path of the page being analyzed, for relative resolution. */
    currentPage?: string;
}
/** Normalise a public page path: no leading ./ or /, forward slashes. */
export declare function normalizePagePath(path: string): string;
/**
 * Canonical key for comparing a link target with a known page:
 * the same page spelled "Home2", "home2.html", "Home2.html",
 * "src/home2.kelik", "home2/" or "home2/index.html" is one page.
 * Studio menu items are typed by hand (label-style "Home2",
 * source-style "src/builder-page.kelik"), so link checking must
 * accept every spelling of a real page — the same lesson as the
 * index.kelik home-link fix — while a different stem still fails.
 */
export declare function canonicalPageKey(path: string): string;
/**
 * Resolve a link target to a local page path, or null when the
 * target is not a checkable local page (external URL, mailto/tel,
 * same-page anchor, asset path). `.html`/`.htm` targets are
 * always pages; extensionless targets count as pages only in
 * authoritative project mode.
 */
export declare function localPageTarget(rawUrl: string, currentPage: string | undefined, authoritative: boolean): string | null;
export interface AnalyzeOptions {
    /**
     * Repository visibility by "owner/repo", recorded in kelik.json
     * by `kelik db create`. When present it overrides the source
     * REPO prop for the KL3033 PRIVATE-in-public check, because it
     * reflects the repository as it actually exists on GitHub.
     */
    dataRepos?: Record<string, "public" | "private">;
    /**
     * Pages known to this compile for local-link checking
     * (spec 3.10): the project page list (authoritative) or the
     * single compiled file's own path (partial).
     */
    knownPages?: KnownPages;
    /**
     * Live-Data project configuration (kelik.json "live", spec
     * 3.12): backend connection for resolving live read URLs
     * (KL3123/KL3125). Source DATA connections (SUPABASE URL,
     * GITHUB repo, kelik.json "supabase"/"sql" already folded
     * into the AST) apply when this is absent.
     */
    live?: LiveProjectConfig | null;
}
export declare function analyze(ast: ProgramNode, registry?: PluginRegistry, options?: AnalyzeOptions): Diagnostic[];
