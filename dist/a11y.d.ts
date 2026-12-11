/**
 * Kelik accessibility analysis.
 *
 * A static pass over the AST (no rendering needed) that reports
 * accessibility problems as ordinary Diagnostics with structured
 * fixes, so the agent repair loop can apply them like any other
 * compile fix:
 *
 *   KL3014  IMAGE/SLIDE without ALT text (error)
 *   KL3050  heading order: first heading is not H1, a level is
 *           skipped (H1 -> H3), or the page has several H1s
 *   KL3051  WCAG AA contrast: text/background colour pairs below
 *           4.5:1 (3:1 for large text), with a computed
 *           replacement colour that reaches the threshold
 *   KL3052  tap targets under 44px tall (WCAG 2.5.8), estimated
 *           from explicit HEIGHT/PADDING/SIZE props only
 *   KL3053  landmarks: no MAIN, several unlabelled NAVs, or
 *           duplicated top-level HEADER/FOOTER
 *   KL3054  LINK/BUTTON accessible names: missing, or
 *           non-descriptive link text ("click here")
 *   KL3084  form labels: an INPUT whose NAME is present but
 *           unusable as a label (empty, blank, or symbol-only);
 *           a wholly missing NAME stays KL3002
 *
 * Contrast maths reuses proof.ts (parseColor/contrastRatio), so
 * the ratios reported here are exactly the ones the proof record
 * claims. Colour pairs are only checked when the author set at
 * least one side explicitly; the other side falls back to the
 * target defaults (page text black on white, button white on
 * #0b57d0, link #0b57d0 — see codegen/css.ts).
 */
import type { ProgramNode } from "./ast.js";
import type { Diagnostic } from "./diagnostics.js";
/** An accessibility issue is an ordinary compiler Diagnostic. */
export type A11yIssue = Diagnostic;
export interface A11yReport {
    issues: Diagnostic[];
    summary: {
        errors: number;
        warnings: number;
        /** Names of the checks that ran, in run order. */
        checks: string[];
    };
}
/**
 * Find the nearest variant of `fg` (darkened toward black or
 * lightened toward white, whichever needs the smaller move) whose
 * contrast against `bg` reaches `target` (default WCAG AA 4.5).
 * Returns a "#rrggbb" string, the normalised `fg` itself when it
 * already passes, or null when either colour is unparseable or no
 * variant can reach the target (possible only above ~4.58, where
 * neither black nor white suffices against a mid-tone background).
 */
export declare function suggestContrastFix(fg: string, bg: string, target?: number): string | null;
/**
 * Run every accessibility check over a parsed program and return
 * the issues as Diagnostics (KL3014 errors, KL3050–KL3054 and
 * KL3084 warnings), in check order.
 */
export declare function a11yIssues(ast: ProgramNode): Diagnostic[];
/** Accessibility issues plus a summary (counts + checks run). */
export declare function a11yReport(ast: ProgramNode): A11yReport;
