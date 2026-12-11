/**
 * Brief Builder pipeline (spec 3.11): form submission → brief.json
 * + assets → generate → build → verify → QA, with a plain-language
 * summary for the owner.
 *
 * The engine's generateSite is a pure function that placeholders
 * local photos (it cannot see the disk). This pipeline owns the
 * real photo bytes, so after generation it swaps each placeholder
 * reference for the real asset, drops the placeholder TODOs, and
 * writes the optimised photos into the project. Effects chosen in
 * the wizard are injected as EFFECT lines into the generated home
 * page (the grammar supports them; brief.effects is also recorded
 * in brief.json for the agent route).
 */
import { type BriefEffects, type BriefFormInput, type PlainDiagnostic } from "./model.js";
export interface PhotoPayload {
    name: string;
    alt: string;
    caption?: string;
    hero?: boolean;
    bytes: Uint8Array;
}
export interface PipelineInput {
    form: BriefFormInput;
    photos: PhotoPayload[];
    logo?: {
        name: string;
        bytes: Uint8Array;
    } | null;
    /** Parent directory projects are created under. */
    outBase: string;
    /** Overwrite an existing project folder with the same slug. */
    force?: boolean;
}
export interface PipelinePhotoResult {
    src: string;
    alt: string;
    originalBytes: number;
    storedBytes: number;
    width: number | null;
    height: number | null;
    variants: number;
}
export interface PipelineResult {
    ok: boolean;
    projectDir: string | null;
    slug: string;
    diagnostics: PlainDiagnostic[];
    photoErrors: string[];
    photos: PipelinePhotoResult[];
    photoWarning: string | null;
    pages: {
        path: string;
        bytes: number;
        gzipBytes: number;
        verified: boolean;
    }[];
    qa: {
        pass: number;
        fail: number;
        warn: number;
        skip: number;
        failedChecks: string[];
    } | null;
    todos: {
        severity: "needed" | "review";
        plain: string;
    }[];
    effectsApplied: string[];
    notes: string[];
}
/**
 * Inject chosen effects into the generated home page. Particles,
 * gradient and parallax decorate the hero (first SECTION); reveal
 * is added to every SECTION. Gradient stops are only used when
 * body text stays AA-readable on both stops.
 */
export declare function injectEffects(files: Record<string, string>, effects: BriefEffects | undefined, palette: {
    ink: string;
    paper: string;
    accent: string;
}): string[];
export declare function runBriefPipeline(input: PipelineInput): Promise<PipelineResult>;
