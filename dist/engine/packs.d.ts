/**
 * Industry packs (spec 3.6): the deterministic templates the engine
 * generates from. A pack is page blueprints + section copy scaffolds
 * with slots filled from the brief.
 *
 * Honesty rule: scaffolds may only state facts the brief provides
 * (name, city, areas, services, prices, hours, contact details).
 * Generic tone lines ("Clear pricing, agreed before we start") are
 * template copy the owner reviews — the generated TODO report says
 * so. Specific claims (years of experience, ratings, pass rates)
 * are never generated.
 */
import type { Brief, PageKind } from "./brief.js";
export interface PackPage {
    kind: PageKind | string;
    title?: string;
    description?: string;
    heading?: string;
    paragraphs?: string[];
    service?: string;
    nav?: boolean;
    /** Source file, e.g. "lessons.kelik". */
    file: string;
    /** Public path, e.g. "lessons.html". */
    path: string;
    /** Navigation label. */
    label: string;
}
export interface IndustryPack {
    id: string;
    label: string;
    /** schema.org @type for the BUSINESS block. */
    businessType: string;
    pages: PackPage[];
    /** Word for the service offering, e.g. "lessons", "treatments". */
    serviceNoun: string;
    serviceNounPlural: string;
    /** Call-to-action verb phrase, e.g. "Book your first lesson". */
    cta: string;
    /** Contact form title. */
    formTitle: string;
    /** Extra form fields beyond name/phone/email/message. */
    extraFields: {
        name: string;
        type: string;
        placeholder: string;
        required?: boolean;
    }[];
    heroHeadline(brief: Brief): string;
    heroSub(brief: Brief): string;
    servicesHeading(brief: Brief): string;
    servicesIntro(brief: Brief): string;
    whyHeading(brief: Brief): string;
    whyItems(brief: Brief): string[];
    aboutParagraphs(brief: Brief): string[];
    homeTitle(brief: Brief): string;
    homeDescription(brief: Brief): string;
}
export declare const PACKS: Record<string, IndustryPack>;
export declare const PACK_IDS: string[];
export declare function getPack(id: string): IndustryPack | null;
