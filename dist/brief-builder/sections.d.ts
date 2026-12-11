/**
 * Brief Builder sections + shared progress model (spec 3.11).
 *
 * Kelik Studio is one app: first-run onboarding (owned by the
 * Studio shell) guides a new user step by step, and the Brief
 * Builder is its "Create Website" section — onboarding steps 2–5.
 * This module is the interface between the two:
 *
 *   - BRIEF_SECTIONS describes each embeddable section (id, the
 *     onboarding step it plugs into, plain-language title/intro,
 *     and its fields) so the Studio shell can render navigation
 *     and progress without knowing the form internals.
 *   - BriefProgress is the shared progress model: the shell and
 *     the wizard both compute it from the same draft state.
 *   - When embedded, the wizard talks to the shell over
 *     postMessage (see WIZARD_MESSAGES); standalone `kelik brief`
 *     renders the same sections with its own progress header.
 *
 * First-run copy assumes zero technical knowledge: one action per
 * screen, plain words, a concrete example on every field.
 */
export interface BriefFieldMeta {
    id: string;
    label: string;
    /** Concrete example shown under the field, e.g. "Boiler repair — £85". */
    example?: string;
    kind: "text" | "tel" | "email" | "textarea" | "select" | "rows" | "photos" | "reviews" | "colours" | "tone" | "effects" | "summary";
    required?: boolean;
}
export interface BriefSectionMeta {
    id: "business" | "services" | "photos-reviews" | "look-create";
    /** Onboarding step in Kelik Studio (step 1 is the shell's welcome). */
    onboardingStep: 2 | 3 | 4 | 5;
    title: string;
    /** One plain sentence: what this screen does. */
    intro: string;
    fields: BriefFieldMeta[];
}
export declare const BRIEF_SECTIONS: BriefSectionMeta[];
export declare const BRIEF_SECTION_IDS: ("services" | "business" | "photos-reviews" | "look-create")[];
/** Draft state the progress model reads (a loose view of the form). */
export interface BriefDraftState {
    name?: string;
    type?: string;
    phone?: string;
    whatsapp?: string;
    email?: string;
    services?: {
        name: string;
    }[];
    noPrices?: boolean;
    photoCount?: number;
    reviewCount?: number;
    /** Section ids the user has visited and moved past. */
    visited?: string[];
    generated?: boolean;
}
export interface SectionProgress {
    id: string;
    onboardingStep: number;
    title: string;
    /** "done" = has the essentials; "started" = some input; "todo" = untouched. */
    state: "done" | "started" | "todo";
}
export interface BriefProgress {
    sections: SectionProgress[];
    /** 0–100 across onboarding steps 2–5. */
    percent: number;
    /** True when the essentials for generation are present. */
    readyToCreate: boolean;
    /** Plain-language next action for the shell to show. */
    nextAction: string;
}
/**
 * The shared progress model. The Studio shell uses it for its
 * onboarding progress bar; the standalone wizard uses it for its
 * header. Same draft → same progress, everywhere.
 */
export declare function computeBriefProgress(draft: BriefDraftState): BriefProgress;
/** Manifest the Studio shell fetches to render Create Website nav. */
export declare function briefSectionsManifest(): {
    sections: BriefSectionMeta[];
    onboardingSteps: {
        step: number;
        sectionId: string;
        title: string;
    }[];
};
/**
 * postMessage protocol between the embedded wizard and the Studio
 * shell. The wizard posts progress/draft/generated events; the
 * shell may ask it to jump to a section.
 */
export declare const WIZARD_MESSAGES: {
    /** Wizard → shell: { type, progress: BriefProgress, draft: BriefDraftState } */
    readonly progress: "kelik-brief:progress";
    /** Wizard → shell: { type, result: PipelineResult summary } */
    readonly generated: "kelik-brief:generated";
    /** Shell → wizard: { type, sectionId } */
    readonly goto: "kelik-brief:goto";
    /** Wizard → shell: { type } once mounted. */
    readonly ready: "kelik-brief:ready";
};
