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

export const BRIEF_SECTIONS: BriefSectionMeta[] = [
  {
    id: "business",
    onboardingStep: 2,
    title: "Your business",
    intro: "Tell us who you are and how customers reach you. This becomes your website's name, contact buttons and map details.",
    fields: [
      { id: "name", label: "Business name", example: "e.g. Aire Valley Plumbing", kind: "text", required: true },
      { id: "type", label: "What kind of business is it?", example: "Pick the closest one — it chooses your pages and wording.", kind: "select", required: true },
      { id: "tagline", label: "One line about what you do", example: "e.g. Fast, tidy plumbing across Leeds", kind: "text" },
      { id: "city", label: "Town or city", example: "e.g. Leeds", kind: "text" },
      { id: "areas", label: "Areas you cover", example: "e.g. Headingley, Roundhay, Morley — one per line", kind: "textarea" },
      { id: "phone", label: "Phone number", example: "e.g. 07700 900123", kind: "tel" },
      { id: "whatsapp", label: "WhatsApp number", example: "Customers can message you with one tap.", kind: "tel" },
      { id: "email", label: "Email address", example: "e.g. hello@yourbusiness.co.uk", kind: "email" },
      { id: "hoursText", label: "Opening hours", example: "e.g. Monday to Saturday, 8am to 8pm", kind: "text" },
    ],
  },
  {
    id: "services",
    onboardingStep: 3,
    title: "Services & prices",
    intro: "List what you offer. Real prices help customers say yes — if you are not ready, choose “no prices yet” and the site will say “Ask for a quote”. Prices are never made up.",
    fields: [
      { id: "services", label: "Your services", example: "e.g. Boiler repair — £85", kind: "rows" },
      { id: "noPrices", label: "No prices yet", example: "You can add prices later from your admin panel.", kind: "select" },
    ],
  },
  {
    id: "photos-reviews",
    onboardingStep: 4,
    title: "Photos & reviews",
    intro: "Real photos and real reviews win trust. Add what you have — you can always add more later.",
    fields: [
      { id: "photos", label: "Photos of your work", example: "Drag photos here, or tap to choose. The first photo becomes your big home-page photo.", kind: "photos" },
      { id: "logo", label: "Your logo (optional)", example: "It appears at the top of every page.", kind: "photos" },
      { id: "reviews", label: "Customer reviews", example: "Copy a real review: “Brilliant job, came same day.” — Sarah, Leeds", kind: "reviews" },
    ],
  },
  {
    id: "look-create",
    onboardingStep: 5,
    title: "Look & create",
    intro: "Pick your colours and the feel of your site, check everything, then create your website.",
    fields: [
      { id: "brand", label: "Your colours", example: "Pick your main colour — we check the text stays easy to read.", kind: "colours" },
      { id: "tone", label: "How should your site sound?", example: "Friendly suits most local businesses.", kind: "tone" },
      { id: "effects", label: "Motion & effects", example: "Gentle movement can make a site feel alive. It turns off automatically for visitors who prefer no motion.", kind: "effects" },
      { id: "summary", label: "Check & create", example: "We build your site and check it before showing you.", kind: "summary" },
    ],
  },
];

export const BRIEF_SECTION_IDS = BRIEF_SECTIONS.map((s) => s.id);

/** Draft state the progress model reads (a loose view of the form). */
export interface BriefDraftState {
  name?: string;
  type?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  services?: { name: string }[];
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
export function computeBriefProgress(draft: BriefDraftState): BriefProgress {
  const visited = new Set(draft.visited ?? []);
  const hasContact = Boolean(draft.phone?.trim() || draft.whatsapp?.trim() || draft.email?.trim());
  const hasService = (draft.services ?? []).some((s) => s.name.trim() !== "");
  const businessDone = Boolean(draft.name?.trim() && draft.type?.trim() && hasContact);
  const businessStarted = Boolean(draft.name?.trim() || draft.type?.trim() || hasContact);
  const servicesDone = hasService;
  const photosDone = (draft.photoCount ?? 0) > 0;
  const photosStarted = photosDone || (draft.reviewCount ?? 0) > 0;

  const stateFor = (id: string, done: boolean, started: boolean): SectionProgress["state"] =>
    done ? "done" : started || visited.has(id) ? "started" : "todo";

  const sections: SectionProgress[] = BRIEF_SECTIONS.map((s) => {
    switch (s.id) {
      case "business":
        return { id: s.id, onboardingStep: s.onboardingStep, title: s.title, state: stateFor(s.id, businessDone, businessStarted) };
      case "services":
        return { id: s.id, onboardingStep: s.onboardingStep, title: s.title, state: stateFor(s.id, servicesDone, hasService || Boolean(draft.noPrices)) };
      case "photos-reviews":
        return { id: s.id, onboardingStep: s.onboardingStep, title: s.title, state: stateFor(s.id, photosDone, photosStarted) };
      case "look-create":
        return { id: s.id, onboardingStep: s.onboardingStep, title: s.title, state: stateFor(s.id, Boolean(draft.generated), visited.has(s.id)) };
    }
  });

  const weights: Record<SectionProgress["state"], number> = { done: 1, started: 0.5, todo: 0 };
  const percent = Math.round((sections.reduce((sum, s) => sum + weights[s.state], 0) / sections.length) * 100);
  const readyToCreate = Boolean(draft.name?.trim() && draft.type?.trim());

  let nextAction: string;
  if (draft.generated) nextAction = "Your website is created. Open it, then edit anything from your admin panel.";
  else if (!draft.name?.trim()) nextAction = "Start with your business name.";
  else if (!hasContact) nextAction = "Add a phone, WhatsApp or email so customers can reach you.";
  else if (!hasService) nextAction = "Add at least one service — for example “Boiler repair — £85”.";
  else if (!photosDone) nextAction = "Add a photo of your work. Real photos win trust.";
  else nextAction = "You are ready — pick your colours and create your website.";

  return { sections, percent, readyToCreate, nextAction };
}

/** Manifest the Studio shell fetches to render Create Website nav. */
export function briefSectionsManifest(): {
  sections: BriefSectionMeta[];
  onboardingSteps: { step: number; sectionId: string; title: string }[];
} {
  return {
    sections: BRIEF_SECTIONS,
    onboardingSteps: BRIEF_SECTIONS.map((s) => ({ step: s.onboardingStep, sectionId: s.id, title: s.title })),
  };
}

/**
 * postMessage protocol between the embedded wizard and the Studio
 * shell. The wizard posts progress/draft/generated events; the
 * shell may ask it to jump to a section.
 */
export const WIZARD_MESSAGES = {
  /** Wizard → shell: { type, progress: BriefProgress, draft: BriefDraftState } */
  progress: "kelik-brief:progress",
  /** Wizard → shell: { type, result: PipelineResult summary } */
  generated: "kelik-brief:generated",
  /** Shell → wizard: { type, sectionId } */
  goto: "kelik-brief:goto",
  /** Wizard → shell: { type } once mounted. */
  ready: "kelik-brief:ready",
} as const;
