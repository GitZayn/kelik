/**
 * Kelik agent verification layer (3.20.27).
 *
 * Deterministic, model-agnostic checks an AI agent runs before it
 * claims work is done: self-debug (reproduce → root cause → fix →
 * test → regression), regression baselines/guards, requirement
 * checklists verified against evidence in the file map, and static
 * security / performance / code-review / visual / dependency audits.
 *
 * Everything here is a pure function of the file map: no disk, no
 * network, no randomness, no timestamps. Findings use stable codes:
 *   KSEC### security, KPERF### performance, KREV### code review,
 *   KVIS### visual, KDEP### dependency, KREG### regression.
 * Compiler diagnostics keep their original KL#### codes.
 */
import { type AgentFiles, type Finding } from "./types.js";
export type { AgentFiles, Finding } from "./types.js";
export interface SelfDebugOptions {
    /** Maximum repair rounds passed to the engine repair loop. */
    maxIterations?: number;
}
export interface RootCause {
    code: string;
    message: string;
    count: number;
    /** Files the diagnostic points at, plus same-stem related files. */
    files: string[];
    fixable: boolean;
}
export interface SelfDebugResult {
    /** True when the initial build actually reproduced error diagnostics. */
    reproduced: boolean;
    rootCauses: RootCause[];
    fixesApplied: number;
    changedFiles: string[];
    /** The repaired file map (a copy; the input is never mutated). */
    files: AgentFiles;
    remaining: Finding[];
    /** True when the repaired project builds clean and regresses nothing. */
    verified: boolean;
    /** Narration: reproduce → root cause → fix → test → regression. */
    steps: string[];
}
/**
 * Reproduce by building, group diagnostics into root causes by code
 * (pulling in dependency-ish same-stem files, e.g. index.kelik +
 * index.css), run the engine repair loop, then re-verify the result
 * and guard it against regressions versus the original.
 */
export declare function selfDebug(files: AgentFiles, opts?: SelfDebugOptions): SelfDebugResult;
export interface RegressionBaseline {
    hashes: Record<string, string>;
    errors: number;
    warnings: number;
    pages: {
        file: string;
        ok: boolean;
        errorCodes: string[];
    }[];
    ok: boolean;
}
export interface RegressionGuardResult {
    ok: boolean;
    regressions: Finding[];
    improvements: string[];
    verdict: "accept" | "reject";
    /** Files to restore/remove to undo the change (empty on accept). */
    rollback: string[];
}
/** Snapshot hashes + build health so a later change can be guarded. */
export declare function regressionBaseline(files: AgentFiles): RegressionBaseline;
/**
 * Compare a candidate file map against a baseline. Rejects when a new
 * error code appears, the error count grows, or a previously-ok page
 * breaks (or vanishes).
 */
export declare function regressionGuard(baseline: RegressionBaseline, nextFiles: AgentFiles): RegressionGuardResult;
export interface RequirementCheck {
    id: string;
    label: string;
    kind: string;
}
export interface RequirementCheckResult extends RequirementCheck {
    status: "pass" | "fail" | "unknown";
    evidence: string[];
}
export interface RequirementVerification {
    requirement: string;
    checks: RequirementCheckResult[];
    complete: boolean;
    /** Fraction of checks passing, 0..1. */
    score: number;
}
/**
 * Decompose a requirement into verifiable checks. Domains (booking,
 * shop, auth, form, contact, search, newsletter, payment, blog,
 * admin) and explicitly named fields are detected by keyword.
 */
export declare function requirementChecklist(requirement: string): RequirementCheck[];
/**
 * Verify a requirement against evidence in the file map. Honest
 * statuses: "pass" needs positive evidence; "fail" means the artefact
 * is statically absent or an implementation surface exists without
 * the expected behaviour; "unknown" when there is no evidence either
 * way (e.g. runtime/external behaviour with nothing to inspect).
 * Complete only when every check passes.
 */
export declare function verifyRequirement(requirement: string, files: AgentFiles): RequirementVerification;
/**
 * Static security scan. Codes:
 *  KSEC001 hardcoded secret/API key/password   KSEC002 eval-like code
 *  KSEC003 unsafe DOM injection (innerHTML…)   KSEC004 SQL concatenation
 *  KSEC005 unescaped echo of request data      KSEC006 form w/o validation
 *  KSEC007 http:// resource                    KSEC008 javascript: URL
 *  KSEC009 password handling without hashing   KSEC010 target=_blank w/o rel
 * Obvious placeholders (example/test/your-key/…) are not flagged.
 */
export declare function securityAudit(files: AgentFiles): Finding[];
/**
 * Static performance scan. Codes:
 *  KPERF001 very large file        KPERF002 inline base64 image
 *  KPERF003 render-blocking script KPERF004 image without lazy loading
 *  KPERF005 huge CSS               KPERF006 duplicate include
 *  KPERF007 many external requests KPERF008 huge inline script/style
 */
export declare function performanceAudit(files: AgentFiles): Finding[];
/**
 * Deterministic code-review scan. Codes:
 *  KREV001 duplicated long line   KREV002 TODO/FIXME marker
 *  KREV003 console.log left in    KREV004 dead link to a missing file
 *  KREV005 inconsistent file naming  KREV006 lorem-ipsum placeholder
 *  KREV007 very long line
 */
export declare function codeReview(files: AgentFiles): Finding[];
export interface VisualTestPlan {
    pages: {
        file: string;
        checks: Finding[];
    }[];
    viewports: number[];
    ok: boolean;
}
/**
 * Per-page visual checks for HTML and Kelik pages (Kelik pages are
 * compiled first; source checks run when compilation fails).
 * Codes: KVIS001 viewport, KVIS002 h1 count, KVIS003 img alt,
 * KVIS004 tap target, KVIS005 fixed-width overflow, KVIS006 contrast.
 */
export declare function visualTestPlan(files: AgentFiles): VisualTestPlan;
/**
 * Dependency scan. Codes:
 *  KDEP001 unpinned version (*, latest, x)  KDEP002 duplicate dependency
 *  KDEP003 CDN resource without integrity   KDEP004 missing local import
 *  KDEP005 invalid package.json             KDEP006 unpinned git/URL dep
 */
export declare function dependencyAudit(files: AgentFiles): Finding[];
