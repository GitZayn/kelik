/**
 * CUSTOM custom-code blocks: shared helpers for semantic analysis,
 * both codegen targets and the proof record.
 *
 * A CUSTOM block is the deliberate escape hatch: author-supplied
 * HTML/CSS/JS that Kelik does not verify. The guarantees Kelik
 * makes (links, prices, accessibility, budgets, mirror equivalence)
 * cover the rest of the page; the block itself is marked unverified
 * in diagnostics (KL3173) and in the proof record, and runs only
 * inside a sandboxed iframe (`sandbox="allow-scripts"`, never
 * allow-same-origin) on the HTML target. The canvas target never
 * executes it — it draws a labelled placeholder box.
 */
import { type CustomNode, type ProgramNode } from "./ast.js";
import type { ProofCustomClaim } from "./proof.js";
export declare const CUSTOM_DEFAULT_HEIGHT = "320px";
/** CUSTOM name / INPUT name shape: a slug starting with a letter. */
export declare const CUSTOM_NAME_RE: RegExp;
/** HEIGHT shape: a CSS length, or a bare number (read as px). */
export declare const CUSTOM_HEIGHT_RE: RegExp;
/** Accessible name for the iframe / placeholder (TITLE prop, else derived). */
export declare function customTitle(node: CustomNode): string;
/** Normalised CSS height for the iframe (default 320px; bare number = px). */
export declare function customHeight(node: CustomNode): string;
/** Placeholder height in px for the canvas target (non-px lengths approximate). */
export declare function customHeightPx(node: CustomNode): number;
/**
 * The one visible-text token a CUSTOM block contributes on both
 * targets: the iframe fallback text (HTML) and the placeholder
 * label (canvas). The code's own rendered text is unverified and
 * deliberately outside the mirror/proof token stream.
 */
export declare function customFallbackLabel(node: CustomNode): string;
/**
 * Why this CUSTOM code is refused (KL3174), or null when it may
 * ship sandboxed. The reason names the pattern kind only — the
 * matched secret itself is never echoed into a diagnostic.
 */
export declare function forbiddenCustomCode(code: string): string | null;
/** Every CUSTOM block on the page, in document order. */
export declare function customBlocks(ast: ProgramNode): CustomNode[];
/**
 * Proof claim for CUSTOM blocks: count + names, explicitly marked
 * unverified. Present only when the page carries at least one;
 * `kelik verify` re-derives count/names from the document's
 * data-kelik-custom markers and checks the sandbox contract.
 */
export declare function proofCustomClaim(ast: ProgramNode): ProofCustomClaim | undefined;
