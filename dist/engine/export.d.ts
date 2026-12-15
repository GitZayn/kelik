/**
 * Stack export (Zain, 2026-12-14): the user asks for a website in a
 * programming language/framework — HTML/CSS/JS, PHP, Python, React,
 * Next.js, Vue, WordPress — and Kelik exports the generated site in
 * that stack. The Kelik project stays the editable source; the
 * export is a runnable project in the requested stack, built from
 * the compiled pages (same design, same content, same QA'd output).
 */
export declare const STACKS: readonly ["html", "php", "python", "react", "next", "vue", "wordpress"];
export type Stack = (typeof STACKS)[number];
export declare function normalizeStack(value: string | undefined | null): Stack | null;
/** Detect the requested stack from the user's own words. */
export declare function detectStack(request: string | undefined | null): Stack | null;
export interface ExportPage {
    path: string;
    label: string;
    html: string;
}
export interface StackExport {
    stack: Stack;
    files: Record<string, string>;
    run: string;
    notes: string[];
}
export declare function exportStack(stack: Stack, pages: ExportPage[], siteName: string, assets?: Record<string, string>): StackExport;
