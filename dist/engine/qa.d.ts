/**
 * Engine visual QA (spec 3.6): deterministic checks over a built
 * project — static analysis of the emitted HTML plus headless
 * browser checks (screenshots at 1300px and 390px, overflow,
 * tap targets, broken images, console errors).
 *
 * Thresholds are fixed constants, so the same project always
 * produces the same verdict. Browser checks degrade to "skipped"
 * with a reason when no Chromium is available; static checks
 * always run.
 */
import { type ProjectFiles } from "./project-io.js";
export type QaStatus = "pass" | "fail" | "warn" | "skip";
export interface QaCheck {
    id: string;
    label: string;
    status: QaStatus;
    detail: string;
    page?: string;
    viewport?: string;
}
export interface QaScreenshot {
    page: string;
    viewport: string;
    path: string;
}
export interface QaReport {
    ok: boolean;
    checks: QaCheck[];
    screenshots: QaScreenshot[];
    summary: {
        pass: number;
        fail: number;
        warn: number;
        skip: number;
    };
}
export interface QaOptions {
    /** Directory for screenshots + reports; null = in-memory only. */
    outDir?: string | null;
    /** Run headless-browser checks (default true). */
    browser?: boolean;
    viewports?: {
        id: string;
        width: number;
        height: number;
    }[];
}
export declare const QA_VIEWPORTS: {
    id: string;
    width: number;
    height: number;
}[];
/** Minimum tap-target height/width in px (WCAG 2.5.8 AA is 24; Kelik holds 44). */
export declare const TAP_TARGET_MIN = 44;
/** Horizontal overflow tolerance in px. */
export declare const OVERFLOW_TOLERANCE = 1;
/**
 * Run QA over a project file map. Writes qa-report.json,
 * qa-report.html and screenshots when outDir is set.
 */
export declare function qaProjectFiles(files: ProjectFiles, options?: QaOptions): Promise<QaReport>;
