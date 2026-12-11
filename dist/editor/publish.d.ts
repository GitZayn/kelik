/**
 * Kelik Client Editor — build + verify publish pipeline (spec 3.11).
 *
 * One pipeline, two runtimes: the localhost server publishes to the
 * project's dist/ folder; the live API builds the same files and
 * commits them to the site's GitHub repo. In both cases the gate is
 * identical and non-negotiable:
 *
 *   compile every page → any error diagnostic stops the publish
 *   verify every output → any failed proof claim stops the publish
 *
 * A stopped publish produces NO files: the previously published
 * site stays exactly as it was. The client sees the plain-language
 * reason (plain.ts), never a half-built site.
 */
import type { ExpandOptions } from "../expand.js";
import type { KelikProject } from "../project.js";
import type { FileProvider } from "./model.js";
import { type PlainDiagnostic } from "./plain.js";
import type { LiveRow } from "../live/model.js";
export interface PageBuild {
    file: string;
    path: string;
    ok: boolean;
    bytes: number;
    /** Verify claims passed / total for this page. */
    claimsPassed: number;
    claimsTotal: number;
    diagnostics: PlainDiagnostic[];
}
export interface PublishResult {
    ok: boolean;
    /** Output files (dist-relative path → contents); empty when !ok. */
    files: Record<string, string>;
    pages: PageBuild[];
    /** Site-wide plain-language problems (empty when ok). */
    problems: PlainDiagnostic[];
    totalBytes: number;
    claimsPassed: number;
    claimsTotal: number;
    /**
     * Blog publish payload (spec 3.13): visible-post rows for the
     * live-data write after a successful publish, and the RSS path.
     * Present only when the blog is enabled.
     */
    blog?: {
        visibleCount: number;
        liveRows: LiveRow[];
        rssPath: string;
    };
}
export declare function expandOptionsFrom(project: KelikProject, files: FileProvider, pageFile: string, pagePath: string): ExpandOptions;
export interface CompilePageResult {
    html: string | null;
    bytes: number;
    diagnostics: PlainDiagnostic[];
    hasErrors: boolean;
}
/** Compile one page (preview or publish) from the provider. */
export declare function compilePage(project: KelikProject, files: FileProvider, pageFile: string, pagePath: string, targetOverride?: "html" | "canvas", now?: Date): CompilePageResult;
/**
 * Build + verify the whole site. Returns output files only when
 * every page compiles clean and every proof verifies.
 */
export declare function buildSite(project: KelikProject, files: FileProvider, now?: Date): PublishResult;
