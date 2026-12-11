/**
 * Brief Builder wizard UI (spec 3.11): the "Create Website"
 * screens. One action per screen, plain words, an example on
 * every field — written for a first-time user with zero technical
 * knowledge.
 *
 * The same markup serves both homes:
 *   - standalone: `kelik brief` (its own progress header), and
 *   - embedded: Kelik Studio's Create Website section (onboarding
 *     steps 2–5). When embedded, the wizard posts progress to the
 *     shell over postMessage and accepts goto messages — see
 *     sections.ts WIZARD_MESSAGES. Sections render from
 *     BRIEF_SECTIONS so shell and wizard never drift.
 */
export declare function wizardHtml(): string;
