/**
 * Kelik LSP features (spec 3.10): diagnostics, hover, completion,
 * formatting and quick-fix code actions over the compiler's own
 * tables. Everything here is a pure function of document text (plus
 * an optional project context), so tests drive it directly; the
 * stdio server in server.ts is a thin JSON-RPC shell around it.
 *
 * Diagnostics mirror `kelik check`: the document is compiled with
 * the nearest kelik.json project context (plugins, INCLUDE/LAYOUT
 * resolvers, tokens, project styles) exactly as the CLI does, so
 * the editor and the command line agree. Diagnostics that point
 * into an INCLUDE partial or LAYOUT file are published against
 * that file's URI.
 */
import type { Diagnostic } from "../diagnostics.js";
import type { ExpandOptions } from "../expand.js";
import { type PropSpec } from "../grammar.js";
import type { KelikPlugin } from "../plugins.js";
import { type KelikProject } from "../project.js";
export interface LspPosition {
    line: number;
    character: number;
}
export interface LspRange {
    start: LspPosition;
    end: LspPosition;
}
export interface LspDiagnostic {
    range: LspRange;
    severity: 1 | 2;
    code: string;
    source: "kelik";
    message: string;
}
export interface LspHover {
    contents: {
        kind: "markdown";
        value: string;
    };
    range?: LspRange;
}
export interface LspCompletionItem {
    label: string;
    kind: number;
    detail?: string;
    documentation?: {
        kind: "markdown";
        value: string;
    };
    insertText?: string;
    insertTextFormat?: 1 | 2;
    filterText?: string;
}
export interface LspTextEdit {
    range: LspRange;
    newText: string;
}
export interface LspCodeAction {
    title: string;
    kind: "quickfix";
    diagnostics?: LspDiagnostic[];
    edit: {
        changes: Record<string, LspTextEdit[]>;
    };
    isPreferred?: boolean;
}
/** file:// URI → filesystem path (null for non-file URIs). */
export declare function uriToPath(uri: string): string | null;
export declare function pathToUri(filePath: string): string;
export interface ProjectContext {
    plugins: KelikPlugin[];
    expand: ExpandOptions;
    defaultBudget: number | null;
    dataRepos: Record<string, "public" | "private">;
    supabase?: {
        url: string;
        anonKey: string;
    };
    sql?: {
        apiUrl: string;
    };
    target?: "html" | "canvas";
    /** Project directory (kelik.json location), when a project was found. */
    dir: string | null;
    project: KelikProject | null;
}
/**
 * Load the project context for a document: walk up from the
 * document's directory to the nearest kelik.json (the CLI's
 * `kelik check` looks in the file's directory and the working
 * directory; walking up additionally covers pages in subfolders
 * such as examples/multi-page/src). Never throws — a broken
 * kelik.json or plugin falls back to a context-free compile, and
 * the CLI remains the place that reports the project error.
 */
export declare function loadProjectContext(docPath: string | null): Promise<ProjectContext>;
export declare function toLspDiagnostic(diagnostic: Diagnostic): LspDiagnostic;
export interface DocumentDiagnostics {
    /** Diagnostics grouped by the URI they belong to. */
    byUri: Map<string, LspDiagnostic[]>;
    /** The compiler diagnostics for the document itself (for code actions). */
    own: Diagnostic[];
}
/**
 * Compile a document and group its diagnostics by file URI. The
 * document's own URI always appears (possibly with an empty list,
 * which clears stale diagnostics in the client).
 */
export declare function computeDiagnostics(text: string, uri: string, context: ProjectContext): DocumentDiagnostics;
/**
 * The property specs valid as leading lines of the innermost block
 * on the stack (empty when the block takes child commands only).
 */
export declare function propsForStack(stack: string[]): PropSpec[];
/** Child commands valid directly inside the innermost block. */
export declare function childrenForStack(stack: string[]): string[];
export declare function hoverAt(text: string, position: LspPosition): LspHover | null;
export declare function completionsAt(text: string, position: LspPosition, context?: ProjectContext): LspCompletionItem[];
export declare function formattingEdits(text: string, options?: {
    tabSize?: number;
    insertSpaces?: boolean;
}): LspTextEdit[];
/**
 * Quick-fix code actions for the fixable diagnostics overlapping
 * `range`. Each action applies the diagnostic's machine fix — the
 * same edits `kelik repair` would apply.
 */
export declare function codeActionsFor(uri: string, range: LspRange, diagnostics: Diagnostic[]): LspCodeAction[];
