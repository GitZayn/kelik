/**
 * Design-thinking stage (spec 3.12): before generating, Kelik
 * analyses the company — industry signals in the name, tagline,
 * description and services, audience, tone, price level, location —
 * and deliberately chooses a palette, typography, hero layout,
 * section order and shape language for THAT business.
 *
 * Why: generation used one default palette, Arial and one layout
 * for every brief, so a restaurant, a plumber and a salon came out
 * as the same template with different words (Zain, 2026-12-14:
 * "designs company ki details k hisab sy sochy phr banae").
 *
 * Rules:
 * - Deterministic: same brief → same plan (name hash only breaks
 *   ties for unknown industries, never randomness).
 * - Brief brand colours always win over the plan palette.
 * - The plan is returned with the generation result and written
 *   into the project (design.json) with its reasoning, so an agent
 *   or owner can see WHY the site looks the way it does.
 * - assessDesign() scores how generic a plan is; generateSite
 *   iterates (strengthens the plan) when the score says generic.
 */
import type { Brief } from "./brief.js";
/**
 * Hero treatments. The first three are the original set (kept for
 * backward compatibility — reference designs and old design.json
 * files use them); the rest are the layout-archetype heroes added
 * 2026-12-15 so same-industry sites stop sharing one template:
 * - full-bleed: edge-to-edge photo hero, text overlaid low-left.
 * - editorial: oversized serif headline, offset image, lots of air.
 * - magazine: masthead-style headline block, counters/ticker feel.
 * - bold-dark: near-black hero band, heavy condensed type, sharp.
 * - minimal: quiet centred text hero, small image, maximum whitespace.
 */
export type HeroVariant = "split" | "centred" | "dark-band" | "full-bleed" | "editorial" | "magazine" | "bold-dark" | "minimal";
export type SectionKey = "counters" | "services" | "steps" | "why" | "reviews" | "faq" | "areas";
/** Shape language: how corners/frames feel across the site. */
export type ShapeLanguage = "soft" | "sharp" | "pill" | "arch" | "editorial";
/** How photography is treated, for the generator/image stage. */
export type ImageryTreatment = "framed" | "full-bleed-photo" | "arch-crop" | "duotone" | "collage" | "minimal";
export interface ImageryDirection {
    /** One plain-words sentence: what the photos should feel like. */
    direction: string;
    /** Concrete subjects to photograph/generate, in priority order. */
    subjects: string[];
    treatment: ImageryTreatment;
}
export interface DesignPlan {
    /** Detected industry archetype, e.g. "restaurant", "barber". */
    archetype: string;
    /** Plain-words audience the design speaks to. */
    audience: string;
    /** Resolved tone after brief tone + signals. */
    tone: "friendly" | "professional" | "premium" | "playful" | "bold" | "calm";
    /**
     * Layout archetype chosen for THIS brief within its industry,
     * e.g. "driving-editorial-calm" vs "driving-full-bleed-bold".
     * Two businesses in one industry normally get different ids.
     * Always set by planDesign/designForBrief.
     */
    layoutArchetype: string;
    /** Human label for the layout archetype, e.g. "Editorial calm". */
    layoutArchetypeLabel: string;
    palette: {
        brand: string;
        accent: string;
        paper: string;
        ink: string;
    };
    typography: {
        heading: string;
        body: string;
        headingWeight: string;
        h1Size: string;
        /** Optional pairing refinements (magazine/bold-dark use these). */
        letterSpacing?: string;
        headingTransform?: "none" | "uppercase";
    };
    layout: {
        hero: HeroVariant;
        sectionOrder: SectionKey[];
        /** Named section composition, e.g. "menu-first", "proof-first". */
        composition: string;
        /** Shape language behind cardRadius/buttonRadius. */
        shape: ShapeLanguage;
        /** Card corner radius — shape language (soft vs sharp). */
        cardRadius: string;
        buttonRadius: string;
        /** Section vertical padding — density. */
        sectionPadding: string;
        headerDark: boolean;
        contentWidth: string;
    };
    /** Photography direction for this business (see ImageryDirection). */
    imagery: ImageryDirection;
    /** Sections this business should lead with, in words. */
    emphasis: string[];
    /** Why these choices — shown to the owner/agent. */
    rationale: string[];
    /** Signals found in the brief that drove the plan. */
    signals: string[];
    /** Explicit user design direction actually applied, when given. */
    requestedStyle?: string;
    requestedPalette?: string;
    pageFocus?: string;
    /** 0..100, higher = more generic. Iterated down by generateSite. */
    genericScore: number;
    iterations: number;
}
export interface LayoutVariant {
    id: string;
    label: string;
    hero: HeroVariant;
    palette: DesignPlan["palette"];
    typography: DesignPlan["typography"];
    sectionOrder: SectionKey[];
    composition: string;
    shape: ShapeLanguage;
    cardRadius: string;
    buttonRadius: string;
    sectionPadding: string;
    headerDark: boolean;
    contentWidth: string;
    imagery: ImageryDirection;
    /** Brief words that pull toward this archetype. */
    signals: string[];
    /** Brief tones that pull toward this archetype. */
    tones?: DesignPlan["tone"][];
    /** High prices / premium tone pull toward this archetype. */
    premiumBias?: boolean;
    rationale: string;
}
/** All layout archetypes available for an industry id. */
export declare function layoutArchetypesFor(industryId: string): LayoutVariant[];
/** Seed from the business's own details — same brief, same seed. */
export declare function designSeed(brief: Brief): number;
/**
 * Choose the layout archetype for a brief: signal words, tone and
 * price level score first; the business seed breaks near-ties.
 * `offset` picks the next-best archetype (uniqueness re-vary).
 */
export declare function selectLayoutVariant(industryId: string, brief: Brief, offset?: number): {
    variant: LayoutVariant;
    matchedSignals: string[];
};
/**
 * Dataset-trained design priors (2026-12-14): distilled from a
 * 1,000-row stratified sample of HuggingFaceM4/WebSight v0.2
 * (CC-BY-4.0, synthetic HTML/CSS + screenshots; see
 * docs/DATASETS.md and model/train_design_priors.py). Rates are
 * how often real generated pages in that industry used a pattern.
 * Synthetic data, so priors only nudge emphasis/scoring — the
 * archetype plan above still decides palette/type/layout.
 */
export declare const DESIGN_PRIORS: Record<string, {
    n: number;
    centred: number;
    dark: number;
    pill: number;
    gallery: number;
    testimonials: number;
    topColours: string[];
}>;
export interface DesignStyleDirection {
    id: string;
    label: string;
    hero: HeroVariant;
    heading: string;
    body: string;
    headingWeight: string;
    h1Size: string;
    letterSpacing?: string;
    headingTransform?: "none" | "uppercase";
    shape: ShapeLanguage;
    cardRadius: string;
    buttonRadius: string;
    sectionPadding: string;
    headerDark: boolean;
    contentWidth: string;
    treatment: ImageryTreatment;
    rationale: string;
}
export declare const DESIGN_STYLES: DesignStyleDirection[];
export declare const DESIGN_PALETTES: Record<string, DesignPlan["palette"]>;
/** UK design training priors (Zain's 5,000-row UK dataset,
 * 4,500 train / 500 held-out; section F1 0.404 -> 0.784).
 * Page-type section sequences learned from the data, mapped
 * onto Kelik section keys (hero/form/cta/contact are structural
 * and always present; story -> why, process -> steps,
 * area -> areas, pricing -> services). Wired into page-focus
 * ordering below; style padding showed no gain in training
 * (MAE 13.57 -> 13.74px) so it is deliberately NOT applied. */
export declare const UK_DESIGN_PRIORS: Record<string, SectionKey[]>;
export declare function ukPriorSectionOrder(pageFocus: string, fallback: SectionKey[]): SectionKey[];
/** Page focus -> section order, composition and emphasis lead. */
export declare const DESIGN_PAGE_FOCUS: Record<string, {
    order: SectionKey[];
    composition: string;
    emphasis: string;
}>;
export interface DesignDirection {
    style?: DesignStyleDirection;
    paletteName?: string;
    palette?: DesignPlan["palette"];
    pageFocus?: string;
}
/** Parse an explicit design idea ("Gym: home page, bold brutalist
 * style, black and white with red palette") from brief fields or
 * the user's own request words. Exact named phrases only. */
export declare function parseDesignDirection(brief: Brief): DesignDirection;
/**
 * Analyse the brief and choose the design. Pure + deterministic.
 */
export declare function planDesign(brief: Brief): DesignPlan;
/**
 * How generic is this plan for this brief? 0 = clearly designed
 * for the company, 100 = the old one-template-fits-all output.
 */
export declare function assessDesign(plan: DesignPlan, brief: Brief): number;
/**
 * Iterate when generic: strengthen the plan (name-derived palette
 * rotation, hero change, proof-first order) and re-assess. Called
 * by generateSite; bounded and deterministic.
 */
export declare function refineDesign(plan: DesignPlan, brief: Brief): DesignPlan;
export declare function designFingerprint(plan: DesignPlan): string;
/** 0 = nothing alike, 1 = same design combination. */
export declare function designSimilarity(a: DesignPlan, b: DesignPlan): number;
/**
 * Owner brand colours always win over the planned palette —
 * applied exactly, never hue-shifted. Layout, type, shape and
 * imagery still follow the chosen archetype.
 */
export declare function applyBrandColours(plan: DesignPlan, brief: Brief): DesignPlan;
/**
 * Vary a plan deterministically for THIS business, so two
 * businesses in the same industry do not receive the same design.
 * The archetype already differs per brief (see selectLayoutVariant);
 * this adds a small seed-derived hue shift so even two businesses
 * landing on the same archetype get their own palette variant —
 * without breaking the archetype's type pairing or shape language,
 * and never touching owner brand colours. attempt>0 (fingerprint
 * already issued) moves to the next-best layout archetype instead
 * of merely nudging colours.
 */
export declare function varyDesign(plan: DesignPlan, brief: Brief, attempt?: number): DesignPlan;
/**
 * Full design stage: plan → refine if generic → vary for this
 * business → if the fingerprint matches an already-issued design
 * (brief.design.avoidFingerprints), re-vary until different.
 * Explicit reference mode is the one allowed exception: the user
 * supplied that website as reference, so matching it is intended.
 */
export declare function designForBrief(brief: Brief): DesignPlan & {
    fingerprint: string;
    referenceMode: boolean;
};
/**
 * Three distinct design options for one brief (Zain 2026-12-18:
 * "ek hi design"). Option 1 is the chosen plan; options 2-3 are
 * the next layout archetypes for the same business — different
 * hero/nav/sections, not recolours. Deterministic.
 */
export declare function designOptions(brief: Brief): {
    label: string;
    layoutArchetype: string;
    hero: HeroVariant;
    fingerprint: string;
}[];
