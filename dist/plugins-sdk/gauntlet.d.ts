/**
 * Kelik Plugin SDK — the extension gauntlet (spec 3.15).
 *
 * `kelik extension test` runs the full verification pipeline an
 * extension must pass before anyone installs it:
 *
 * 1. manifest + package validation (KL3150–KL3155)
 * 2. permission audit (KL3156/KL3157)
 * 3. a test page is synthesized — DATA declarations from the
 *    manifest schemas (LOCAL tables with seed rows), every
 *    component USEd with sample settings — and compiled
 * 4. the compiled page must pass `kelik verify` (proof recomputed)
 * 5. accessibility errors fail
 * 6. budgets: the extension's byte delta over an empty page and
 *    its external-request count must fit the declared budgets
 * 7. XSS fuzz: every setting is fed hostile payloads; each must
 *    come out inert (escaped in output, proof still valid) or be
 *    refused by the compiler — never executable
 *
 * The same gauntlet runs in Studio before install and in the
 * registry CI for the "Verified" badge. Passing locally is
 * necessary but never sufficient for install: Studio re-runs the
 * build gate on the owner's real site.
 */
import { type AuditResult } from "./audit.js";
import { type ExtensionDiagnostic, type ExtensionManifest } from "./manifest.js";
import { type ExtensionPackage } from "./package.js";
export interface GauntletCheck {
    name: string;
    ok: boolean;
    detail: string;
}
export interface GauntletReport {
    ok: boolean;
    name: string;
    version: string;
    hash: string;
    checks: GauntletCheck[];
    diagnostics: ExtensionDiagnostic[];
    metrics: {
        deltaBytes: number;
        externalRequests: number;
        particles: number;
        fuzzCases: number;
    };
    /** The synthesized test page source (for author debugging). */
    testPageSource: string;
    /** Compiled test page output when compilation succeeded. */
    testPageOutput: string | null;
}
/** Synthesize the test page the gauntlet compiles. */
export declare function buildTestPageSource(manifest: ExtensionManifest, audit: AuditResult, settingOverrides?: Record<string, string>): string;
/** Run the full gauntlet on an already-loaded package. */
export declare function testPackage(pkg: ExtensionPackage): GauntletReport;
/** Load a package from disk and run the gauntlet. */
export declare function testExtension(source: string): GauntletReport;
