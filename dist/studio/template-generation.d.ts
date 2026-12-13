/**
 * Kelik Studio — generating pages from edited site-editor
 * templates (parity depth). Pure and browser-safe.
 *
 * site-editor.ts models templates/parts and resolution; this
 * module is the generation step that was missing: turning the
 * owner's edited single/archive/404/search templates into real
 * Kelik page sources for the publish pipeline.
 *
 * Template tokens (inside Kelik source):
 *   Inline:  H1 "{{title}}"        — replaced with escaped text
 *   Block:   a line containing only {{content}} / {{posts}} /
 *            {{results}}           — replaced with generated lines
 * Unknown tokens are reported as problems, never silently
 * dropped. If a template has no content/posts/results block,
 * the generated block is appended with a warning, so a post
 * body can never vanish because a template forgot the token.
 *
 * Visibility: only visible posts (published + due) are ever
 * generated or listed — the same isVisiblePost gate as blog.ts.
 * Draft/scheduled posts produce no page and appear in no list.
 * Seeded (untouched starter) templates still generate, but the
 * result is flagged `seeded` so the UI can say so honestly.
 */
import { type Post } from "./blog.js";
import { type SiteEditorState, type SiteTemplateKind } from "./site-editor.js";
export type GeneratablePost = Post & {
    sticky?: boolean;
    format?: string;
};
export interface GeneratedPage {
    kind: Extract<SiteTemplateKind, "single" | "archive" | "404" | "search">;
    /** Public path, e.g. "blog/my-post.html". */
    path: string;
    /** Project source file, e.g. "src/blog/my-post.kelik". */
    file: string;
    title: string;
    source: string;
    templateId: string;
    /** True while the template is still the untouched starter. */
    seeded: boolean;
    warnings: string[];
}
export interface TemplateExpansion {
    source: string;
    /** Unknown tokens / structural problems, plain English. */
    problems: string[];
    /** Block tokens that were present and filled. */
    blocksUsed: string[];
}
/**
 * Expand one template source. `values` fill inline tokens;
 * `blocks` fill whole-line block tokens with Kelik lines.
 */
export declare function expandTemplate(source: string, values: Record<string, string>, blocks?: Record<string, string[]>): TemplateExpansion;
/** Visible posts in archive order: sticky first, then blog order. */
export declare function archiveOrder(posts: GeneratablePost[], now: Date): GeneratablePost[];
export interface GenerateSitePagesInput {
    posts: GeneratablePost[];
    now?: Date;
    siteTitle?: string;
    /** Archive public path; default "blog.html" (the blog index). */
    archivePath?: string;
    archiveTitle?: string;
    /** Static search: results are generated for this query at build time. */
    searchQuery?: string;
    /** Extra searchable pages (title/path/plain text). */
    searchPages?: {
        title: string;
        path: string;
        text: string;
    }[];
}
/**
 * Generate single (one per visible post), archive, 404 and
 * search pages from the resolved templates. The caller writes
 * `file` sources into the project and runs the normal draft →
 * build → proof gate; generation alone publishes nothing.
 */
export declare function generateSitePages(state: SiteEditorState, input: GenerateSitePagesInput): GeneratedPage[];
