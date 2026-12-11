/**
 * Kelik Client Editor — edit application (spec 3.11, docs/EDITOR.md).
 *
 * Every client edit is applied by mutating the parsed AST and
 * re-printing with the canonical printer. Client values are NEVER
 * concatenated into source text, so a value containing quotes,
 * newlines or grammar keywords (`END PAGE`, `SCRIPT`, …) can only
 * ever become string data — the printer escapes it. This is the
 * editor's source-injection defence (docs/EDITOR-SECURITY.md §2),
 * proven by fuzz tests in tests/editor-security.test.ts.
 *
 * URL-bearing values (URL / SOURCE props, BUSINESS URL, DATA URL
 * fields) are validated against an allowlist before they reach the
 * AST: http, https, mailto, tel, or a relative path. `javascript:`,
 * `data:` and friends are rejected with a coded EditorError.
 */
import type { DataNode } from "../ast.js";
/** A rejected edit, with a stable code the UI maps to plain language. */
export declare class EditorError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
/**
 * Validate a client-supplied URL. Returns the value unchanged when
 * allowed; throws EditorError("KE-URL") otherwise. Relative paths
 * (no scheme) and in-page anchors are allowed; protocol-relative
 * `//host` URLs are rejected (they inherit the page scheme and
 * bypass scheme review).
 */
export declare function validateUrl(value: string): string;
export interface TextEdit {
    section: number;
    /** `<nodePath>#<field>` from the model. */
    path: string;
    value: string;
}
/**
 * Apply one text edit to a page source. Returns the new source.
 * The value is stored as AST data and printed with proper Kelik
 * escaping — it cannot break out into grammar.
 */
export declare function applyTextEdit(source: string, edit: TextEdit): string;
export type RecordOp = {
    op: "add";
    values: Record<string, string>;
} | {
    op: "update";
    index: number;
    values: Record<string, string>;
} | {
    op: "remove";
    index: number;
};
/**
 * Validate one record against the table schema (server-side mirror
 * of the compiler's 3.10 typed-DATA checks — the panel's own checks
 * are never trusted). Throws EditorError with a plain message.
 */
export declare function validateRecord(table: DataNode, values: Record<string, string>): void;
/** Apply a RECORD add/update/remove to the page declaring the table. */
export declare function applyRecordOp(source: string, tableName: string, op: RecordOp): string;
/** BUSINESS props the settings form may edit. */
export declare const BUSINESS_EDITABLE: Set<string>;
export declare function applyBusinessEdit(source: string, name: string, value: string): string;
/** Validate a design-token value (colour tokens must be real colours). */
export declare function validateTokenValue(name: string, value: string): string;
