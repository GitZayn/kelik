/**
 * Engine deploy step (spec 3.6): honest, simple deployment helpers.
 *
 * Kelik never embeds tokens. For Vercel, deploy uses the Vercel CLI
 * when it is installed (the CLI reads its own login or the
 * VERCEL_TOKEN environment variable itself); otherwise the exact
 * manual steps are printed. For GitHub Pages, deploy writes the
 * GitHub Actions workflow that builds and publishes the site.
 */
import { existsSync } from "node:fs";
import { type ProjectFiles } from "./project-io.js";
export type DeployTarget = "vercel" | "github-pages";
export interface DeployPlan {
    target: DeployTarget;
    /** Ordered human/agent steps. */
    steps: string[];
    /** Files the deploy writes into the project (path → content). */
    files: ProjectFiles;
    /** Shell command that performs the deploy, when one exists. */
    command: string[] | null;
    /** Whether the command's tool is available on this machine. */
    toolAvailable: boolean;
}
export interface DeployResult {
    ok: boolean;
    target: DeployTarget;
    steps: string[];
    writtenFiles: string[];
    /** Output of the deploy command, when it ran. */
    output: string;
    dryRun: boolean;
}
/** Build the deploy plan for a target (pure; no side effects). */
export declare function deployPlan(target: DeployTarget, files: ProjectFiles): DeployPlan;
/**
 * Execute a deploy: build first (refusing on compile errors),
 * write plan files, and for Vercel run the CLI when available.
 * With dryRun, nothing is executed or written.
 */
export declare function deployProject(dir: string, files: ProjectFiles, target: DeployTarget, options?: {
    dryRun?: boolean;
}): DeployResult;
export { existsSync };
