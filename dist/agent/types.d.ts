/** Kelik AI agent framework — shared types (3.20.27).
 * Deterministic, model-agnostic: any AI model/agent drives these
 * tools; Kelik supplies memory, verification and safe execution. */
export type AgentFiles = Record<string, string>;
export interface Finding {
    severity: "error" | "warning" | "info";
    code: string;
    message: string;
    file?: string;
    line?: number;
    fix?: string;
}
export declare function hashText(s: string): string;
export declare function languageOf(path: string): string;
export declare function lineOf(text: string, index: number): number;
