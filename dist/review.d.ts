/**
 * Kelik Review (other stacks): Kelik perfects websites other agents
 * built in React/Next, Vue, Angular, Svelte, plain HTML/CSS/JS,
 * PHP/WordPress, Python templates (Django/Flask), Rails ERB and
 * static sites. Deterministic static analysis over a file map:
 * findings carry file/line/severity/exact fix; kelik_fix applies
 * only safe mechanical fixes and never invents content, prices or
 * reviews (those are flagged for a human to verify, never edited).
 */
export type ReviewFiles = Record<string, string>;
export type Severity = "error" | "warn" | "info";
export interface ReviewFinding {
    code: string;
    severity: Severity;
    category: string;
    file: string;
    line: number;
    message: string;
    fix: string;
    fixable: boolean;
}
export interface ReviewReport {
    stack: string;
    stacks: string[];
    files: number;
    bytes: number;
    findings: ReviewFinding[];
    summary: {
        error: number;
        warn: number;
        info: number;
        fixable: number;
        score: number;
    };
}
export interface FixResult {
    files: ReviewFiles;
    applied: {
        code: string;
        file: string;
        line: number;
        description: string;
    }[];
    diff: string;
    before: ReviewReport;
    after: ReviewReport;
}
export declare function detectStacks(files: ReviewFiles): string[];
interface Edit {
    file: string;
    start: number;
    end: number;
    text: string;
    code: string;
    description: string;
}
export declare function reviewFiles(files: ReviewFiles): {
    report: ReviewReport;
    edits: Edit[];
};
export declare function reviewProject(files: ReviewFiles): ReviewReport;
export declare function fixProject(files: ReviewFiles): FixResult;
export interface ProofResult {
    stack: string;
    stacks: string[];
    scoreBefore: number;
    scoreAfter: number;
    fixed: number;
    remaining: ReviewFinding[];
    categories: {
        category: string;
        status: "pass" | "fail" | "warn";
        detail: string;
    }[];
    verdict: string;
}
export declare function proofProject(files: ReviewFiles): ProofResult;
export {};
