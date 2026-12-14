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
export type HeroVariant = "split" | "centred" | "dark-band";
export type SectionKey = "counters" | "services" | "steps" | "why" | "reviews" | "faq" | "areas";
export interface DesignPlan {
    /** Detected industry archetype, e.g. "restaurant", "barber". */
    archetype: string;
    /** Plain-words audience the design speaks to. */
    audience: string;
    /** Resolved tone after brief tone + signals. */
    tone: "friendly" | "professional" | "premium" | "playful" | "bold" | "calm";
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
    };
    layout: {
        hero: HeroVariant;
        sectionOrder: SectionKey[];
        /** Card corner radius — shape language (soft vs sharp). */
        cardRadius: string;
        buttonRadius: string;
        /** Section vertical padding — density. */
        sectionPadding: string;
        headerDark: boolean;
        contentWidth: string;
    };
    /** Sections this business should lead with, in words. */
    emphasis: string[];
    /** Why these choices — shown to the owner/agent. */
    rationale: string[];
    /** Signals found in the brief that drove the plan. */
    signals: string[];
    /** 0..100, higher = more generic. Iterated down by generateSite. */
    genericScore: number;
    iterations: number;
}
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
 * Vary a plan deterministically for THIS business (name + city +
 * services seed), so two businesses in the same industry do not
 * receive the same design. attempt>0 re-varies further (used when
 * a fingerprint collides with an already-issued design).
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
