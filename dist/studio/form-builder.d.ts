/**
 * Kelik Studio — Form builder depth: field types, conditional
 * fields, multi-step wizards, spam screening and inbox-ready
 * submissions. Pure and browser-safe.
 *
 * The builder compiles down to the language's real FORM/INPUT/
 * STEP/SHOWIF constructs, so the generated page gets the
 * compiler's honeypot, honest delivery states and proof claims
 * for free. Submissions normalise into the same enquiry shape
 * the Studio inbox reads (src/studio/inbox.ts).
 */
import { type FormEnquiry } from "./inbox.js";
export type FormFieldType = "text" | "email" | "tel" | "number" | "date" | "textarea" | "select" | "pills" | "password";
export declare const FORM_FIELD_TYPES: {
    id: FormFieldType;
    label: string;
    kelikType: string;
    needsOptions: boolean;
}[];
export interface FormCondition {
    /** Name of the field being watched. */
    field: string;
    operator: "EQUALS" | "NOTEQUALS" | "EMPTY" | "NOTEMPTY";
    value?: string;
}
export interface FormFieldDef {
    /** Submitted field name, also the visible label. Unique per form. */
    name: string;
    type: FormFieldType;
    required: boolean;
    placeholder?: string;
    options?: string[];
    /** Step label for multi-step forms ("" = single-step form). */
    step?: string;
    showIf?: FormCondition;
    /** Small help text shown above the field. */
    help?: string;
}
export interface FormDef {
    title: string;
    /** https endpoint, "web3forms", or "" (honestly unconnected). */
    action: string;
    /** Web3Forms access key when action is "web3forms". */
    key?: string;
    subject?: string;
    success?: string;
    fields: FormFieldDef[];
    submitLabel?: string;
}
export declare function validateFormDef(def: FormDef): string[];
/**
 * Compile a form definition to Kelik FORM source (multi-step
 * when fields carry 2+ step labels; conditional fields become
 * SHOWIF, so hidden fields never submit).
 */
export declare function formDefToSource(def: FormDef): string;
/** Insert a built form as a section at the end of a page BODY. */
export declare function insertFormIntoPage(source: string, def: FormDef): string;
export interface SubmissionResult {
    ok: boolean;
    /** Field name → plain-English problem. */
    errors: Record<string, string>;
    /** Values that passed, hidden conditional fields removed. */
    values: Record<string, string>;
    spam: SpamVerdict;
}
export interface SpamVerdict {
    score: number;
    verdict: "clean" | "review" | "spam";
    reasons: string[];
}
/**
 * Spam screening beyond the compiler's honeypot: filled honeypot
 * is certain spam; link stuffing, known pitch phrases, shouting
 * and impossibly fast fills raise the score. Honest thresholds:
 * >=70 spam (drop), 35-69 review (keep, flagged), else clean.
 */
export declare function spamCheck(values: Record<string, string>, signals?: {
    honeypotFilled?: boolean;
    fillSeconds?: number;
}): SpamVerdict;
/**
 * Validate one submission against the definition. Conditional
 * fields whose condition is not met are dropped (never stored,
 * never required), matching the page runtime's SHOWIF rule.
 */
export declare function validateSubmission(def: FormDef, raw: Record<string, string>, signals?: {
    honeypotFilled?: boolean;
    fillSeconds?: number;
}): SubmissionResult;
/**
 * Turn an accepted submission into a Studio inbox enquiry.
 * Spam-verdict submissions throw instead of landing in the inbox.
 */
export declare function submissionToEnquiry(def: FormDef, result: SubmissionResult, now?: string): FormEnquiry;
