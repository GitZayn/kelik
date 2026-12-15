/**
 * Safe Interactions runtime for the HTML target (spec 3.7).
 *
 * A fixed compiler-owned script: it interprets the declarative
 * data attributes the HTML generator emits (data-kelik-onclick,
 * data-kelik-tabs, data-kelik-acc, dialog[data-kelik-modal],
 * [data-reveal], [data-countdown], [data-hours], [data-showif]).
 * It contains no eval/Function and never executes author strings —
 * COPY text and labels are only ever assigned via textContent or
 * the clipboard API. Parts are feature-gated: a page with only a
 * countdown ships only the countdown code.
 *
 * Accessibility contract: toggles keep aria-expanded in sync on
 * every controller; tabs implement the WAI-ARIA tabs pattern
 * (roving tabindex, Arrow/Home/End keys); accordion headers are
 * buttons with aria-expanded/aria-controls; modals use the native
 * <dialog> (Esc/backdrop close, focus returns to the opener);
 * reveal animations are disabled under prefers-reduced-motion and
 * content is visible when JavaScript is absent (the k-js class
 * gates the hidden initial state). Reveal is an enhancement, never
 * a gate: threshold 0 + rootMargin, a stuck-element check, an
 * absolute fallback timeout, beforeprint/focus/full-height-resize
 * instant reveals and print CSS all guarantee no section can stay
 * blank in a screenshot, in print, or if the observer never fires.
 */
import type { InteractionInventory } from "./model.js";
/**
 * Build the HTML interactions runtime with only the parts the
 * page's inventory needs. Returns "" when the page has no
 * interactions (plain pages ship zero interaction JS).
 */
export declare function buildInteractionsRuntime(inv: InteractionInventory): string;
/**
 * Accessibility baseline CSS (spec 3.7), shipped on every HTML
 * page: skip-to-content link, visible focus ring, and the
 * screen-reader-only helper the copy feedback uses.
 */
export declare const BASE_A11Y_CSS: string;
/**
 * Interaction CSS (spec 3.7): tabs, accordion, dialog, reveal,
 * skip link, focus-visible and screen-reader-only helpers.
 * Reveal initial states apply only under .k-js (added by the
 * runtime), so no-JS visitors always see content; reduced-motion
 * disables the animation entirely.
 */
export declare const INTERACTIONS_CSS: string;
/**
 * FitLab pack CSS (spec 3.11): counters, wizard, pills, mega
 * menu, video hero/lightbox, peek carousel, sticky-split, hover
 * cards, steps, mosaic, consent, back-to-top and word reveal.
 * Every hidden initial state is gated on .k-js (or hover-capable
 * media) so no-JS and touch visitors always see the content.
 */
export declare const FITLAB_CSS: string;
