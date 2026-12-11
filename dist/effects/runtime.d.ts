/**
 * Effects runtime for the HTML target (spec 3.11).
 *
 * A fixed compiler-owned script, feature-gated like the
 * interactions runtime: a page without effects ships none of it,
 * a page with only a gradient ships no JavaScript at all
 * (gradient animation is pure CSS), and reveal rides the
 * interactions runtime's IntersectionObserver.
 *
 * Particles: each <canvas data-fx-particles> gets a deterministic
 * particle field (seeded PRNG — same page, same field) drawn
 * behind the section content. The field is devicePixelRatio-
 * aware, resize-safe, pauses off-screen, scales its count down
 * on narrow screens, and carries a frame guard: if measured
 * frame time stays high, the active particle count steps down
 * automatically (and recovers when frames speed up). LINKED
 * draws faint lines between nearby particles.
 *
 * Parallax: a rAF-throttled scroll handler translates each
 * host's decorative layer (.k-fx-layer — background image,
 * gradient or particles canvas) by a clamped fraction of the
 * host's distance from the viewport centre. Layers are
 * overscanned in CSS so the translation never exposes an edge.
 *
 * Accessibility contract: under prefers-reduced-motion the
 * runtime does nothing (CSS also hides the particle canvas and
 * freezes the gradient), every layer is pointer-events:none and
 * aria-hidden, and no effect ever moves content — transforms
 * apply to decorative layers only, so layout shift is zero.
 */
import type { EffectsInventory } from "./model.js";
/**
 * Build the HTML effects runtime with only the parts the page
 * needs. Returns "" when the page has no particles/parallax
 * (gradient is CSS-only; reveal rides the interactions runtime).
 * Under prefers-reduced-motion the emitted script is inert.
 */
export declare function buildEffectsRuntime(inv: EffectsInventory): string;
/**
 * Effects CSS (spec 3.11), shipped only when the page uses
 * effects. Layers are absolute, pointer-events:none and behind
 * the content wrap; parallax layers overscan by 12% top/bottom
 * so translation never exposes an edge; reduced-motion freezes
 * the gradient and hides the particle canvas.
 */
export declare const EFFECTS_CSS: string;
