/**
 * Kelik Studio — site editor model (pure, browser-safe):
 * templates and template parts.
 *
 * A mature CMS lets the owner edit the templates behind the
 * site — home, single post, archive, page, 404, search — and
 * the parts they share (header, footer, sidebar), assign a
 * template to a page or a whole post/content type, and revert
 * to the shipped default. This module is that model over
 * Kelik source fragments.
 *
 * It reuses builder-remaining.ts listTemplates to discover the
 * header/footer/sidebar partials and layouts already in a
 * project, so the site editor and the Builder agree on what a
 * template part is. Seeded defaults are starter fragments the
 * owner edits, clearly marked `seeded` — this module never
 * claims a seeded fragment is already wired into publishing;
 * applying edited templates goes through the normal draft →
 * build → proof gate in the caller.
 */
import { type ProjectFiles, type TemplateInfo } from "./builder-remaining.js";
export type SiteTemplateKind = "home" | "single" | "archive" | "page" | "404" | "search" | "index";
export declare const SITE_TEMPLATE_KINDS: {
    kind: SiteTemplateKind;
    label: string;
    hint: string;
}[];
export type TemplatePartKind = "header" | "footer" | "sidebar" | "partial";
export interface SiteTemplate {
    id: string;
    kind: SiteTemplateKind;
    name: string;
    /** Kelik source fragment for the template body. */
    source: string;
    /** True while this is still the untouched starter fragment. */
    seeded: boolean;
    updatedAt: string;
}
export interface SiteTemplatePart {
    id: string;
    kind: TemplatePartKind;
    name: string;
    source: string;
    /** Project file it came from, when discovered in the project. */
    file?: string;
    seeded: boolean;
    updatedAt: string;
}
/**
 * Where a template assignment applies. Resolution order is
 * most specific first: one page, then a post/content type,
 * then the template kind, then the index fallback.
 */
export type TemplateTarget = {
    kind: "page";
    page: string;
} | {
    kind: "postType";
    postType: string;
} | {
    kind: "templateKind";
    templateKind: SiteTemplateKind;
};
export interface SiteEditorState {
    version: 1;
    templates: SiteTemplate[];
    parts: SiteTemplatePart[];
    /** target key (see assignmentKey) → template id. */
    assignments: Record<string, string>;
}
export declare function defaultSiteTemplate(kind: SiteTemplateKind): SiteTemplate;
export declare function defaultTemplatePart(kind: TemplatePartKind): SiteTemplatePart;
/** A fresh site-editor state: every template kind + core parts, seeded. */
export declare function emptySiteEditorState(): SiteEditorState;
/**
 * Build the site-editor state for a project: seeded defaults,
 * with header/footer/sidebar/other partials replaced by (or
 * added from) the real partials listTemplates finds in the
 * project files, and layouts noted as the index template's
 * starting point when one exists. Discovered parts keep their
 * file path so saving writes back to the same file.
 */
export declare function siteEditorFromProject(files: ProjectFiles): SiteEditorState;
export declare function listSiteTemplates(state: SiteEditorState): SiteTemplate[];
export declare function listTemplateParts(state: SiteEditorState): SiteTemplatePart[];
export declare function getSiteTemplate(state: SiteEditorState, id: string): SiteTemplate | null;
export declare function getTemplatePart(state: SiteEditorState, id: string): SiteTemplatePart | null;
/** English risk warning for editing a part used across the site. */
export declare function partEditWarning(part: SiteTemplatePart): string;
export declare function editTemplatePart(state: SiteEditorState, partId: string, source: string, now?: Date): {
    state: SiteEditorState;
    part: SiteTemplatePart;
    warning: string;
};
export declare function editSiteTemplate(state: SiteEditorState, templateId: string, source: string, now?: Date): {
    state: SiteEditorState;
    template: SiteTemplate;
    warning: string;
};
/** Add a custom template (e.g. a second archive layout). */
export declare function createSiteTemplate(state: SiteEditorState, input: {
    kind: SiteTemplateKind;
    name: string;
    source?: string;
}, now?: Date): {
    state: SiteEditorState;
    template: SiteTemplate;
};
export declare function assignmentKey(target: TemplateTarget): string;
export declare function assignTemplate(state: SiteEditorState, target: TemplateTarget, templateId: string): SiteEditorState;
export declare function clearTemplateAssignment(state: SiteEditorState, target: TemplateTarget): SiteEditorState;
export interface TemplateResolution {
    template: SiteTemplate;
    /** Which level decided: page, post type, kind, or the fallback. */
    via: "page" | "postType" | "templateKind" | "index-fallback";
}
/**
 * Which template renders a request, most specific first:
 * page assignment → post/content-type assignment → kind
 * assignment → the kind's own template → index fallback.
 */
export declare function resolveTemplate(state: SiteEditorState, request: {
    page?: string;
    postType?: string;
    kind?: SiteTemplateKind;
}): TemplateResolution;
/** Restore a template to its shipped starter fragment. */
export declare function revertSiteTemplate(state: SiteEditorState, templateId: string): {
    state: SiteEditorState;
    warning: string;
};
/** Restore a part to its shipped starter fragment. */
export declare function revertTemplatePart(state: SiteEditorState, partId: string): {
    state: SiteEditorState;
    warning: string;
};
/**
 * Warning text for a discovered project template, re-exported
 * shape so the site editor and Builder warn identically.
 */
export declare function discoveredTemplateWarning(template: TemplateInfo): string;
/** Read the persisted site-editor shape tolerantly. */
export declare function parseSiteEditorState(value: unknown): SiteEditorState;
