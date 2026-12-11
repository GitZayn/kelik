/**
 * Effects model (spec 3.11) — the pure, testable core of Kelik's
 * declarative visual-effects system.
 *
 * Authors declare effects from a closed vocabulary on containers
 * (SECTION / HEADER / FOOTER / DIV):
 *
 *   EFFECT PARTICLES COUNT "90" COLOR "#FFFFFF" SPEED "slow" LINKED
 *   EFFECT REVEAL STAGGER "120"
 *   EFFECT PARALLAX DEPTH "0.3"
 *   EFFECT GRADIENT FROM "#0B57D0" TO "#7C3AED" ANGLE "135"
 *
 * Effects are decorative by contract: they render behind content
 * on pointer-events:none, aria-hidden layers, they never change
 * layout (transform/opacity only), and every one of them is
 * disabled under prefers-reduced-motion. This module parses and
 * resolves effect declarations; semantic.ts turns its findings
 * into coded diagnostics (KL3100–KL3108), both code generators
 * consume the resolved specs, and the proof claim is derived from
 * the same inventory — one source of truth, mirroring
 * interactions/model.ts.
 */
import type { BodyNode, ContainerNode, EffectNode, ProgramNode, Prop } from "../ast.js";
import type { ProofEffectsClaim } from "../proof.js";
export type { ProofEffectsClaim };
/** Effect kinds (spec 3.11). */
export declare const EFFECT_KINDS: readonly ["PARTICLES", "REVEAL", "PARALLAX", "GRADIENT"];
export type EffectKind = (typeof EFFECT_KINDS)[number];
/** Particle budget (spec 3.11): default count, per-effect cap, page cap. */
export declare const PARTICLE_DEFAULT_COUNT = 90;
export declare const PARTICLE_MAX_COUNT = 160;
export declare const PARTICLE_PAGE_MAX = 320;
/** Particle speed names → velocity factor (px/frame at 60fps, scaled). */
export declare const PARTICLE_SPEEDS: {
    readonly slow: 0.35;
    readonly normal: 0.7;
    readonly fast: 1.4;
};
export type ParticleSpeed = keyof typeof PARTICLE_SPEEDS;
/** Defaults applied when an option is omitted. */
export declare const EFFECT_DEFAULTS: {
    readonly particleColor: "#6E9BFF";
    readonly particleSpeed: ParticleSpeed;
    readonly revealStagger: 90;
    readonly parallaxDepth: 0.3;
    readonly gradientFrom: "#E8F0FE";
    readonly gradientTo: "#F3E8FD";
    readonly gradientAngle: 135;
};
/** Option names each effect kind accepts (RELAXED is PARTICLES-only). */
export declare const EFFECT_OPTIONS: Record<EffectKind, readonly string[]>;
/** Container tags an EFFECT may decorate (spec 3.11). */
export declare const EFFECT_HOST_TAGS: ReadonlySet<string>;
export interface ParticlesSpec {
    count: number;
    color: string;
    speed: ParticleSpeed;
    linked: boolean;
    /** RELAXED reason when the author explicitly relaxed the particle budget. */
    relaxed?: string;
}
export interface RevealSpec {
    /** Per-child stagger delay in ms (0 = all children reveal together). */
    stagger: number;
    /** Word-by-word reveal for text children (STAGGER = per-word delay). */
    words: boolean;
}
export interface ParallaxSpec {
    /** 0..1 — how strongly the decorative layer lags the scroll. */
    depth: number;
}
export interface GradientSpec {
    from: string;
    to: string;
    /** Degrees, CSS linear-gradient convention. */
    angle: number;
}
/** The resolved effects of one container (at most one per kind). */
export interface ContainerEffects {
    particles?: ParticlesSpec;
    reveal?: RevealSpec;
    parallax?: ParallaxSpec;
    gradient?: GradientSpec;
}
/** One parsed option line of an EFFECT: name + raw prop. */
export interface EffectOptionIssue {
    /** "unknown-option" | "duplicate-option" | "invalid-value" | "relaxed-without-reason" */
    issue: string;
    prop: Prop;
    message: string;
}
export interface ResolvedEffect {
    kind: EffectKind;
    particles?: ParticlesSpec;
    reveal?: RevealSpec;
    parallax?: ParallaxSpec;
    gradient?: GradientSpec;
    issues: EffectOptionIssue[];
}
/** Parse a non-negative integer option; null when malformed. */
export declare function parseEffectInt(raw: string): number | null;
/** Parse a decimal option in [min, max]; null when malformed/out of range. */
export declare function parseEffectNumber(raw: string, min: number, max: number): number | null;
/**
 * Resolve one EFFECT node into a typed spec plus option issues.
 * Unknown kinds return null (semantic analysis reports KL3100).
 * Invalid values fall back to defaults in the spec so codegen —
 * which only runs after semantic analysis passes — stays total;
 * the issue list carries the diagnostics semantic analysis emits.
 */
export declare function resolveEffect(node: EffectNode): ResolvedEffect | null;
/** The EFFECT children of a container, in source order. */
export declare function effectChildren(container: ContainerNode): EffectNode[];
/**
 * Resolve a container's effects. The first valid effect of each
 * kind wins (semantic analysis errors on duplicates, so codegen
 * only sees this after validation).
 */
export declare function containerEffects(container: ContainerNode): ContainerEffects;
/** Sorted effect-kind names a container carries, lowercase (for data-kelik-fx). */
export declare function containerEffectKinds(container: ContainerNode): string[];
/**
 * The children EFFECT REVEAL staggers: direct element children
 * that do not already carry their own REVEAL prop (a child's own
 * REVEAL wins and is counted once, by the interactions inventory).
 */
export declare function revealTargets(container: ContainerNode): BodyNode[];
/** Text children a WORDS reveal can split (leaf text without accents). */
export declare function wordRevealTargets(container: ContainerNode): BodyNode[];
/** Everything the compiler needs to know about a page's effects. */
export interface EffectsInventory {
    hasParticles: boolean;
    hasReveal: boolean;
    hasWordReveal: boolean;
    hasParallax: boolean;
    hasGradient: boolean;
    /** Sorted unique effect kinds present (lowercase). */
    kinds: string[];
    /** Total EFFECT instances across containers (one per kind per container). */
    count: number;
    /** Particle counts per PARTICLES effect, in document order. */
    particleCounts: number[];
    particleTotal: number;
    particleMax: number;
    /** RELAXED reasons declared on PARTICLES effects. */
    particleRelaxed: string[];
    /** Elements EFFECT REVEAL staggers (matches data-reveal/fxr markers). */
    revealElements: number;
}
/** Walk a page and inventory its effects (valid hosts only). */
export declare function effectsInventory(ast: ProgramNode): EffectsInventory;
/** Proof claim payload for effects (spec 3.11); undefined when no effects. */
export declare function proofEffectsClaim(inv: EffectsInventory): ProofEffectsClaim | undefined;
