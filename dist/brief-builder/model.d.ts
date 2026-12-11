/**
 * Brief Builder form model (spec 3.11): the shape the web wizard
 * submits, its mapping onto the engine Brief, plain-language
 * translations of KB diagnostics, and the brand-contrast check the
 * Look step shows live.
 *
 * The wizard, the chat/MCP route and a hand-written brief.json all
 * converge on the same Brief — this module is the form's side of
 * that contract (see docs/BRIEF.md).
 */
import { type Brief, type BriefDiagnostic } from "../engine/brief.js";
export interface BriefEffects {
    particles?: boolean;
    reveal?: boolean;
    parallax?: boolean;
    gradient?: boolean;
}
export interface FormService {
    name: string;
    description?: string;
    price?: string;
    duration?: string;
}
export interface FormReview {
    author: string;
    text: string;
    rating?: number;
}
export interface FormPhotoMeta {
    /** Original filename as supplied by the browser. */
    name: string;
    alt: string;
    caption?: string;
    hero?: boolean;
}
/** What the wizard submits (photos' bytes travel separately). */
export interface BriefFormInput {
    name: string;
    type: string;
    tagline?: string;
    description?: string;
    city?: string;
    areas?: string[];
    address?: string;
    phone?: string;
    whatsapp?: string;
    email?: string;
    hoursText?: string;
    services: FormService[];
    /** True when the owner chose "no prices yet". */
    noPrices?: boolean;
    photos: FormPhotoMeta[];
    reviews: FormReview[];
    brand?: {
        primary?: string;
        accent?: string;
        background?: string;
        ink?: string;
    };
    tone?: Brief["tone"];
    effects?: BriefEffects;
    domain?: string;
    facebook?: string;
    instagram?: string;
    established?: string;
}
/**
 * Map wizard input onto an engine Brief. `photoSrcs[i]` is the
 * project path assigned to photos[i] by the pipeline (hero first).
 * Empty prices stay empty — prices are never invented.
 */
export declare function formToBrief(input: BriefFormInput, photoSrcs: string[], logoSrc?: string): Brief;
/** Brief + the effects field the wizard collects (stored in brief.json). */
export declare function briefJsonWithEffects(brief: Brief, effects?: BriefEffects): Record<string, unknown>;
export interface PlainDiagnostic {
    severity: "error" | "warning";
    code: string;
    path: string;
    /** What to do, in words a business owner understands. */
    plain: string;
    /** The engine's original message, kept for agents/developers. */
    technical: string;
}
export declare function plainDiagnostics(diagnostics: BriefDiagnostic[]): PlainDiagnostic[];
export interface FormValidation {
    ok: boolean;
    brief: Brief | null;
    diagnostics: PlainDiagnostic[];
}
/** Validate wizard input end-to-end (mapping + engine validation). */
export declare function validateForm(input: BriefFormInput, photoSrcs?: string[], logoSrc?: string): FormValidation;
export interface ContrastAssessment {
    /** True when every text pair the generator emits passes WCAG AA. */
    ok: boolean;
    /** Plain-language warning, or null when colours are fine. */
    warning: string | null;
    pairs: {
        label: string;
        ratio: number | null;
        ok: boolean;
    }[];
    /** The palette the generator will actually use (after any fix). */
    resolved: {
        brand: string;
        accent: string;
        paper: string;
        ink: string;
        onBrand: string;
    };
}
/**
 * Assess brand colours with the engine's own palette logic: the
 * same resolvePalette the generator runs, so the warning the owner
 * sees is exactly what generation will do.
 */
export declare function assessContrast(brand: BriefFormInput["brand"]): ContrastAssessment;
