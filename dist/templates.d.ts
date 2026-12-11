/**
 * Project templates (spec 3.10): `kelik new <template> [dir]`
 * scaffolds a complete, compiling Kelik project.
 *
 * Templates live in templates/ in the kelik package. Each one
 * is a real project — kelik.json, layouts, pages, installed
 * registry components under components/ — with honest
 * placeholder copy ("Your price", "Replace with your first
 * review") instead of invented facts. Every template compiles
 * and passes `kelik verify` out of the box; the test suite
 * proves it for each one.
 *
 * The token {{project-name}} in template text files is replaced
 * with a humanised form of the target directory name, and the
 * scaffolded kelik.json "name" becomes the directory slug.
 */
export interface TemplateInfo {
    name: string;
    description: string;
}
export declare class TemplateError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
/** Directory holding the package templates (templates/ in the package). */
export declare function templatesDir(): string;
/** List the available templates with their descriptions. */
export declare function listTemplates(dir?: string): TemplateInfo[];
/** "my-bakery" -> "My Bakery". */
export declare function humanizeProjectName(slug: string): string;
export interface ScaffoldResult {
    template: string;
    dir: string;
    projectName: string;
    files: string[];
}
/**
 * Scaffold a template into targetDir. Refuses to write into a
 * non-empty directory unless force is set (existing files with
 * the same path are overwritten; nothing is deleted).
 */
export declare function scaffoldTemplate(name: string, targetDir: string, options?: {
    force?: boolean;
    templatesDir?: string;
}): ScaffoldResult;
