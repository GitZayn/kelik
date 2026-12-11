/**
 * EXPLAIN mode (spec 2.2, §13.2): a plain-English walkthrough of a
 * Kelik page — what it says, how it is structured, what it costs,
 * and what to fix.
 *
 * `explain(source, options)` returns a structured report (the
 * `kelik explain --json` schema); `renderExplainText(report)`
 * renders the human walkthrough (`kelik explain`). The report is
 * derived entirely from real measurements: the AST, both targets'
 * compiled sizes, the proof record's contrast pairs, and the
 * compiler's own diagnostics. Suggestions come only from checks
 * that actually failed, each with the Kelik snippet that fixes it;
 * a clean page gets none.
 *
 * Explain is best-effort: a file with compile errors still gets a
 * walkthrough of whatever the parser recovered, plus plain-English
 * guidance for each diagnostic.
 */
import { type Target } from "./compiler.js";
import type { Diagnostic } from "./diagnostics.js";
import type { KelikPlugin } from "./plugins.js";
export interface ExplainOutlineEntry {
    level: number;
    text: string;
}
export interface ExplainBlock {
    kind: string;
    summary: string;
}
export interface ExplainField {
    name: string;
    type: string;
    required: boolean;
}
export interface ExplainForm {
    title: string | null;
    fields: ExplainField[];
    submitLabel: string | null;
}
export interface ExplainLink {
    text: string;
    url: string;
    external: boolean;
    emptyText: boolean;
    duplicate: boolean;
}
export interface ExplainImage {
    source: string;
    alt: string | null;
    width: string | null;
    height: string | null;
}
export interface ExplainContrast {
    pair: string;
    fg: string;
    bg: string;
    ratio: number | null;
    ok: boolean | null;
}
export interface ExplainCheck {
    id: string;
    pass: boolean;
    detail: string;
}
export interface ExplainA11yIssue {
    severity: string;
    code: string;
    message: string;
    line: number;
}
export interface ExplainSuggestion {
    id: string;
    message: string;
    fix: string;
}
export interface ExplainDiagnostic {
    severity: string;
    code: string;
    message: string;
    line: number;
    column: number;
    endLine: number;
    endColumn: number;
    guidance: string;
    fix?: Diagnostic["fix"];
    /**
     * "Yours → fixed" snippet (spec 3.10): the offending lines and
     * the lines the machine fix produces, rendered by src/diff.ts.
     * Present only when the diagnostic carries a fix.
     */
    diff?: string;
    lang?: string;
    fallback?: boolean;
}
export interface ExplainDataField {
    name: string;
    type: string;
    private: boolean;
    required: boolean;
}
export interface ExplainDataTable {
    name: string;
    repo: string | null;
    visibility: string;
    submit: string;
    fields: ExplainDataField[];
}
export interface ExplainReport {
    file: string;
    title: string | null;
    description: string | null;
    target: Target;
    targetSource: "flag" | "head" | "default";
    edit: boolean;
    sizes: {
        html: number | null;
        canvas: number | null;
    };
    budget: {
        limit: number;
        used: number | null;
        ok: boolean | null;
    } | null;
    /** Request budget (spec 3.10): external requests used vs the REQUESTS limit. */
    requestBudget: {
        limit: number;
        used: number | null;
        ok: boolean | null;
    } | null;
    outline: ExplainOutlineEntry[];
    blocks: ExplainBlock[];
    stats: {
        paragraphs: number;
        words: number;
        readingTimeMinutes: number;
        lists: number;
        listItems: number;
        tables: {
            rows: number;
            cols: number;
        }[];
        codeBlocks: number;
        images: number;
    };
    forms: ExplainForm[];
    /** Kelik Data (spec 3.3): GitHub-backed tables declared on the page. */
    data: {
        account: boolean;
        tables: ExplainDataTable[];
    };
    links: {
        internal: number;
        external: number;
        items: ExplainLink[];
    };
    images: ExplainImage[];
    style: {
        background: string | null;
        color: string | null;
        font: string | null;
        size: string | null;
        rules: {
            selector: string;
            props: Record<string, string>;
        }[];
        contrast: ExplainContrast[];
    };
    /** Safe interactions (spec 3.7): kinds used, element count, declared ids. */
    interactions: {
        kinds: string[];
        count: number;
        ids: string[];
    };
    /** Accessibility report (spec 3.7): compile-time a11y findings. */
    accessibility: {
        errors: number;
        warnings: number;
        issues: ExplainA11yIssue[];
    };
    checks: ExplainCheck[];
    suggestions: ExplainSuggestion[];
    diagnostics: ExplainDiagnostic[];
    lang: string;
}
export interface ExplainOptions {
    /** Display name for the file (default "<input>"). */
    file?: string;
    /** Locale for headings and diagnostics (default "en"). */
    lang?: string;
    /** Explicit target override (the CLI --target flag). */
    target?: Target;
    plugins?: KelikPlugin[];
    /** Project default budget in bytes (kelik.json "budget"). */
    defaultBudget?: number | null;
    /** Project default request budget (kelik.json "requestBudget", spec 3.10). */
    defaultRequestBudget?: number | null;
    /** Kelik Data repository visibility from kelik.json (spec 3.3). */
    dataRepos?: Record<string, "public" | "private">;
}
export declare function explain(source: string, options?: ExplainOptions): ExplainReport;
export declare function renderExplainText(report: ExplainReport): string;
