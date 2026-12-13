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
import { getProp, walkBody } from "../ast.js";
import type { ProofEffectsClaim } from "../proof.js";

export type { ProofEffectsClaim };

/** Effect kinds (spec 3.11). */
export const EFFECT_KINDS = ["PARTICLES", "REVEAL", "PARALLAX", "GRADIENT"] as const;
export type EffectKind = (typeof EFFECT_KINDS)[number];

/** Particle budget (spec 3.11): default count, per-effect cap, page cap. */
export const PARTICLE_DEFAULT_COUNT = 90;
export const PARTICLE_MAX_COUNT = 160;
export const PARTICLE_PAGE_MAX = 320;

/** Particle speed names → velocity factor (px/frame at 60fps, scaled). */
export const PARTICLE_SPEEDS = { slow: 0.35, normal: 0.7, fast: 1.4 } as const;
export type ParticleSpeed = keyof typeof PARTICLE_SPEEDS;

/** Defaults applied when an option is omitted. */
export const EFFECT_DEFAULTS = {
  particleColor: "#6E9BFF",
  particleSpeed: "normal" as ParticleSpeed,
  revealStagger: 90,
  parallaxDepth: 0.3,
  gradientFrom: "#E8F0FE",
  gradientTo: "#F3E8FD",
  gradientAngle: 135,
} as const;

/** Option names each effect kind accepts (RELAXED is PARTICLES-only). */
export const EFFECT_OPTIONS: Record<EffectKind, readonly string[]> = {
  PARTICLES: ["COUNT", "COLOR", "SPEED", "LINKED", "RELAXED"],
  REVEAL: ["STAGGER", "WORDS"],
  PARALLAX: ["DEPTH"],
  GRADIENT: ["FROM", "TO", "ANGLE"],
};

/** Container tags an EFFECT may decorate (spec 3.11). */
export const EFFECT_HOST_TAGS: ReadonlySet<string> = new Set(["SECTION", "HEADER", "FOOTER", "DIV"]);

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

function propStringOf(props: Prop[], name: string): string | undefined {
  const prop = getProp(props, name);
  return prop && typeof prop.value === "string" ? prop.value : undefined;
}

/** Parse a non-negative integer option; null when malformed. */
export function parseEffectInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : null;
}

/** Parse a decimal option in [min, max]; null when malformed/out of range. */
export function parseEffectNumber(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

/**
 * Resolve one EFFECT node into a typed spec plus option issues.
 * Unknown kinds return null (semantic analysis reports KL3100).
 * Invalid values fall back to defaults in the spec so codegen —
 * which only runs after semantic analysis passes — stays total;
 * the issue list carries the diagnostics semantic analysis emits.
 */
export function resolveEffect(node: EffectNode): ResolvedEffect | null {
  const kindRaw = node.effect.trim().toUpperCase();
  if (!(EFFECT_KINDS as readonly string[]).includes(kindRaw)) return null;
  const kind = kindRaw as EffectKind;
  const issues: EffectOptionIssue[] = [];
  const allowed = new Set(EFFECT_OPTIONS[kind]);
  const seen = new Set<string>();
  for (const prop of node.props) {
    const name = prop.name.toUpperCase();
    if (!allowed.has(name)) {
      issues.push({
        issue: "unknown-option",
        prop,
        message: `EFFECT ${kind} does not take a ${name} option (allowed: ${EFFECT_OPTIONS[kind].join(", ")})`,
      });
      continue;
    }
    if (seen.has(name)) {
      issues.push({
        issue: "duplicate-option",
        prop,
        message: `EFFECT ${kind} sets ${name} twice; keep one ${name} option`,
      });
      continue;
    }
    seen.add(name);
  }
  const invalid = (prop: Prop, message: string): void => {
    issues.push({ issue: "invalid-value", prop, message });
  };

  if (kind === "PARTICLES") {
    const spec: ParticlesSpec = {
      count: PARTICLE_DEFAULT_COUNT,
      color: EFFECT_DEFAULTS.particleColor,
      speed: EFFECT_DEFAULTS.particleSpeed,
      linked: false,
    };
    const countProp = getProp(node.props, "COUNT");
    if (countProp !== undefined) {
      const parsed = typeof countProp.value === "string" ? parseEffectInt(countProp.value) : null;
      if (parsed === null || parsed < 1) {
        invalid(countProp, `Invalid PARTICLES COUNT "${String(countProp.value)}": expected a whole number of particles such as "90" (1 or more)`);
      } else {
        spec.count = parsed;
      }
    }
    const colorProp = getProp(node.props, "COLOR");
    if (colorProp !== undefined) {
      if (typeof colorProp.value === "string" && colorProp.value.trim() !== "") {
        spec.color = colorProp.value.trim();
      } else {
        invalid(colorProp, `Invalid PARTICLES COLOR "${String(colorProp.value)}": expected a colour such as "#FFFFFF"`);
      }
    }
    const speedProp = getProp(node.props, "SPEED");
    if (speedProp !== undefined) {
      const v = typeof speedProp.value === "string" ? speedProp.value.trim().toLowerCase() : "";
      if (v === "slow" || v === "normal" || v === "fast") {
        spec.speed = v;
      } else {
        invalid(speedProp, `Invalid PARTICLES SPEED "${String(speedProp.value)}": expected "slow", "normal" or "fast"`);
      }
    }
    const linkedProp = getProp(node.props, "LINKED");
    if (linkedProp !== undefined) {
      if (linkedProp.value === true) spec.linked = true;
      else if (linkedProp.value === false) spec.linked = false;
      else if (typeof linkedProp.value === "string" && /^(true|false)$/i.test(linkedProp.value.trim())) {
        spec.linked = linkedProp.value.trim().toLowerCase() === "true";
      } else {
        invalid(linkedProp, `Invalid PARTICLES LINKED "${String(linkedProp.value)}": write LINKED alone, LINKED TRUE or LINKED FALSE`);
      }
    }
    const relaxedProp = getProp(node.props, "RELAXED");
    if (relaxedProp !== undefined) {
      const reason = typeof relaxedProp.value === "string" ? relaxedProp.value.trim() : "";
      if (reason === "") {
        issues.push({
          issue: "relaxed-without-reason",
          prop: relaxedProp,
          message:
            'PARTICLES RELAXED needs a reason: the reason is recorded in the proof record so a reviewer can see why this page may exceed the particle budget. Write RELAXED "why this hero needs more particles".',
        });
      } else {
        spec.relaxed = reason;
      }
    }
    return { kind, particles: spec, issues };
  }

  if (kind === "REVEAL") {
    const spec: RevealSpec = { stagger: EFFECT_DEFAULTS.revealStagger, words: false };
    const staggerProp = getProp(node.props, "STAGGER");
    if (staggerProp !== undefined) {
      const parsed = typeof staggerProp.value === "string" ? parseEffectInt(staggerProp.value) : null;
      if (parsed === null || parsed > 2000) {
        invalid(staggerProp, `Invalid REVEAL STAGGER "${String(staggerProp.value)}": expected a delay in milliseconds from "0" to "2000", e.g. "120"`);
      } else {
        spec.stagger = parsed;
      }
    }
    const wordsProp = getProp(node.props, "WORDS");
    if (wordsProp !== undefined) {
      if (wordsProp.value === true) spec.words = true;
      else if (wordsProp.value === false) spec.words = false;
      else if (typeof wordsProp.value === "string" && /^(true|false)$/i.test(wordsProp.value.trim())) {
        spec.words = wordsProp.value.trim().toLowerCase() === "true";
      } else {
        invalid(wordsProp, `Invalid REVEAL WORDS "${String(wordsProp.value)}": write WORDS alone, WORDS TRUE or WORDS FALSE`);
      }
    }
    return { kind, reveal: spec, issues };
  }

  if (kind === "PARALLAX") {
    const spec: ParallaxSpec = { depth: EFFECT_DEFAULTS.parallaxDepth };
    const depthProp = getProp(node.props, "DEPTH");
    if (depthProp !== undefined) {
      const parsed = typeof depthProp.value === "string" ? parseEffectNumber(depthProp.value, 0, 1) : null;
      if (parsed === null) {
        invalid(depthProp, `Invalid PARALLAX DEPTH "${String(depthProp.value)}": expected a number from "0" (no lag) to "1" (strongest lag), e.g. "0.3"`);
      } else {
        spec.depth = parsed;
      }
    }
    return { kind, parallax: spec, issues };
  }

  // GRADIENT
  const spec: GradientSpec = {
    from: EFFECT_DEFAULTS.gradientFrom,
    to: EFFECT_DEFAULTS.gradientTo,
    angle: EFFECT_DEFAULTS.gradientAngle,
  };
  for (const name of ["FROM", "TO"] as const) {
    const prop = getProp(node.props, name);
    if (prop !== undefined) {
      if (typeof prop.value === "string" && prop.value.trim() !== "") {
        if (name === "FROM") spec.from = prop.value.trim();
        else spec.to = prop.value.trim();
      } else {
        invalid(prop, `Invalid GRADIENT ${name} "${String(prop.value)}": expected a colour such as "#0B57D0"`);
      }
    }
  }
  const angleProp = getProp(node.props, "ANGLE");
  if (angleProp !== undefined) {
    const parsed = typeof angleProp.value === "string" ? parseEffectNumber(angleProp.value, -360, 360) : null;
    if (parsed === null) {
      invalid(angleProp, `Invalid GRADIENT ANGLE "${String(angleProp.value)}": expected degrees from "-360" to "360", e.g. "135"`);
    } else {
      spec.angle = parsed;
    }
  }
  return { kind, gradient: spec, issues };
}

/** The EFFECT children of a container, in source order. */
export function effectChildren(container: ContainerNode): EffectNode[] {
  return container.children.filter((c): c is EffectNode => c.kind === "Effect");
}

/**
 * Resolve a container's effects. The first valid effect of each
 * kind wins (semantic analysis errors on duplicates, so codegen
 * only sees this after validation).
 */
export function containerEffects(container: ContainerNode): ContainerEffects {
  const out: ContainerEffects = {};
  for (const node of effectChildren(container)) {
    const resolved = resolveEffect(node);
    if (resolved === null) continue;
    if (resolved.particles && out.particles === undefined) out.particles = resolved.particles;
    if (resolved.reveal && out.reveal === undefined) out.reveal = resolved.reveal;
    if (resolved.parallax && out.parallax === undefined) out.parallax = resolved.parallax;
    if (resolved.gradient && out.gradient === undefined) out.gradient = resolved.gradient;
  }
  return out;
}

/** Sorted effect-kind names a container carries, lowercase (for data-kelik-fx). */
export function containerEffectKinds(container: ContainerNode): string[] {
  const fx = containerEffects(container);
  const kinds: string[] = [];
  if (fx.gradient) kinds.push("gradient");
  if (fx.parallax) kinds.push("parallax");
  if (fx.particles) kinds.push("particles");
  if (fx.reveal) kinds.push("reveal");
  return kinds.sort();
}

/**
 * Body-node kinds EFFECT REVEAL can stagger: nodes that render a
 * single element the reveal attributes can attach to. Modal
 * dialogs, plugins (arbitrary HTML) and expansion placeholders
 * are excluded — they never receive reveal attributes.
 */
const REVEALABLE_KINDS: ReadonlySet<string> = new Set([
  "Leaf", "Container", "Form", "Image", "Link", "Button", "Input", "Video", "Audio",
  "Tabs", "Accordion", "Countdown", "OpenHours", "Playground",
  "DataTable", "DataForm", "DataStats", "Call", "PayButton",
  "Counter", "Steps", "Mosaic",
]);

function nodePropsOf(node: BodyNode): Prop[] {
  if ("props" in node && Array.isArray((node as { props?: Prop[] }).props)) {
    return (node as { props: Prop[] }).props;
  }
  return [];
}

/**
 * The children EFFECT REVEAL staggers: direct element children
 * that do not already carry their own REVEAL prop (a child's own
 * REVEAL wins and is counted once, by the interactions inventory).
 */
export function revealTargets(container: ContainerNode): BodyNode[] {
  return container.children.filter(
    (child) =>
      REVEALABLE_KINDS.has(child.kind) &&
      propStringOf(nodePropsOf(child), "REVEAL") === undefined,
  );
}

/** Text children a WORDS reveal can split (leaf text without accents). */
export function wordRevealTargets(container: ContainerNode): BodyNode[] {
  return revealTargets(container).filter(
    (child) =>
      child.kind === "Leaf" &&
      (child.tag === "H1" || child.tag === "H2" || child.tag === "H3" || child.tag === "P" || child.tag === "TEXT" || child.tag === "ITEM"),
  );
}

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
export function effectsInventory(ast: ProgramNode): EffectsInventory {
  const inv: EffectsInventory = {
    hasParticles: false,
    hasReveal: false,
    hasWordReveal: false,
    hasParallax: false,
    hasGradient: false,
    kinds: [],
    count: 0,
    particleCounts: [],
    particleTotal: 0,
    particleMax: 0,
    particleRelaxed: [],
    revealElements: 0,
  };
  const kinds = new Set<string>();
  walkBody(ast.page?.body?.children ?? [], (node) => {
    if (node.kind !== "Container" || !EFFECT_HOST_TAGS.has(node.tag)) return;
    const fx = containerEffects(node);
    if (fx.particles) {
      inv.hasParticles = true;
      kinds.add("particles");
      inv.count += 1;
      inv.particleCounts.push(fx.particles.count);
      inv.particleTotal += fx.particles.count;
      inv.particleMax = Math.max(inv.particleMax, fx.particles.count);
      if (fx.particles.relaxed) inv.particleRelaxed.push(fx.particles.relaxed);
    }
    if (fx.reveal) {
      inv.hasReveal = true;
      if (fx.reveal.words) inv.hasWordReveal = true;
      kinds.add("reveal");
      inv.count += 1;
      inv.revealElements += revealTargets(node).length;
    }
    if (fx.parallax) {
      inv.hasParallax = true;
      kinds.add("parallax");
      inv.count += 1;
    }
    if (fx.gradient) {
      inv.hasGradient = true;
      kinds.add("gradient");
      inv.count += 1;
    }
  });
  inv.kinds = [...kinds].sort();
  return inv;
}

/** Proof claim payload for effects (spec 3.11); undefined when no effects. */

export function proofEffectsClaim(inv: EffectsInventory): ProofEffectsClaim | undefined {
  if (inv.kinds.length === 0) return undefined;
  return {
    kinds: [...inv.kinds],
    count: inv.count,
    ...(inv.hasParticles ? { particles: [inv.particleTotal, inv.particleMax] as [number, number] } : {}),
    ...(inv.particleRelaxed.length > 0 ? { particleRelaxed: [...inv.particleRelaxed] } : {}),
  };
}
