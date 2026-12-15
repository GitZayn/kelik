/**
 * Engine generation (spec 3.6): brief → complete Kelik project.
 *
 * Pure and deterministic: the same brief always produces a
 * byte-identical project (no timestamps, no randomness, sorted
 * JSON). No LLM runs inside the engine — generation is the
 * industry pack's templates + rules over the brief. An AI agent's
 * job is to write a good brief and drive the loop
 * (generate → repair → qa → deploy); the compiler stays the
 * deterministic core.
 *
 * Honesty rule: prices and facts come only from the brief.
 * Missing data becomes a TODO entry and honest placeholder copy
 * ("Ask for a quote"), never an invented claim.
 */
import { type Brief, type BriefDiagnostic } from "./brief.js";
import { type PackPage } from "./packs.js";
import { type DesignPlan } from "./design.js";
export interface EngineTodo {
    id: string;
    severity: "needed" | "review";
    message: string;
}
export interface GenerateResult {
    ok: boolean;
    /** Project-relative path → file content. Empty when ok is false. */
    files: Record<string, string>;
    todos: EngineTodo[];
    diagnostics: BriefDiagnostic[];
    pack: string | null;
    pages: PackPage[];
    /** Design-thinking plan chosen for this company (spec 3.12). */
    design: (DesignPlan & {
        fingerprint: string;
        referenceMode: boolean;
    }) | null;
}
export interface Palette {
    brand: string;
    secondary: string;
    accent: string;
    paper: string;
    light: string;
    ink: string;
    /** Text colour that passes contrast on `brand`. */
    onBrand: string;
    onAccent: string;
    onSecondary: string;
    secondaryButton: string;
    muted: string;
    cardBorder: string;
}
/**
 * Resolve the palette from the brief, guaranteeing the text pairs
 * the generator emits pass WCAG AA contrast (4.5:1). A brand colour
 * that fails with white text is darkened deterministically and the
 * adjustment is reported as a TODO.
 */
export declare function resolvePalette(brief: Brief, todos: EngineTodo[], design?: DesignPlan): Palette;
/** Split items into COLUMNS rows of 2–4 (the language's column range). */
export declare function chunkColumns<T>(items: T[], maxPerRow?: number): T[][];
/**
 * Generate a complete Kelik project from a brief. Pure: returns the
 * file map; use writeProjectFiles (engine/project-io) or the CLI to
 * put it on disk. Invalid briefs return ok:false with diagnostics.
 */
export declare function generateSite(input: unknown): GenerateResult;
