/**
 * Engine project I/O + in-memory project compilation (spec 3.6).
 *
 * The engine works on a file map (project-relative POSIX path →
 * content) so generation, repair and QA are testable without disk.
 * This module converts between disk and the map, and compiles a
 * whole project from the map using the same expansion resolvers
 * the CLI uses (INCLUDE/LAYOUT/tokens/styles/pages).
 */
import { existsSync } from "node:fs";
import { type CompileResult } from "../compiler.js";
import type { ExpandOptions } from "../expand.js";
import { type ProjectPageEntry } from "../project.js";
import type { LiveProjectConfig } from "../live/model.js";
export type ProjectFiles = Record<string, string>;
export interface ProjectConfig {
    name: string;
    entry: string;
    outDir: string;
    target: "html" | "canvas" | null;
    layouts: Record<string, string>;
    tokens: Record<string, string>;
    styles: string | null;
    pages: ProjectPageEntry[];
    web3formsKey?: string;
    /** Project default byte budget (kelik.json "budget"). */
    budget: number | null;
    /** Project default request budget (kelik.json "requestBudget", spec 3.10). */
    requestBudget: number | null;
    /** Live-Data connection (kelik.json "live", spec 3.12). */
    live: LiveProjectConfig | null;
    /** Recorded repository visibility per repo (kelik.json "data"). */
    dataRepos: Record<string, "public" | "private">;
}
/** Read a project directory into a file map (text files only). */
export declare function readProjectFiles(dir: string): ProjectFiles;
/** Write a file map to disk under `dir`, creating directories. */
export declare function writeProjectFiles(dir: string, files: ProjectFiles): string[];
/** Parse kelik.json from a file map with engine defaults. */
export declare function projectConfig(files: ProjectFiles): ProjectConfig;
/** Build ExpandOptions backed by a file map (mirrors the CLI's disk resolvers). */
export declare function expandOptionsFromFiles(files: ProjectFiles, config: ProjectConfig, pagePath: string): ExpandOptions;
export interface PageBuild {
    /** Source file, e.g. "lessons.kelik". */
    file: string;
    /** Public path, e.g. "lessons.html". */
    path: string;
    result: CompileResult;
}
export interface ProjectBuild {
    config: ProjectConfig;
    pages: PageBuild[];
    /** True when every page compiled without error diagnostics. */
    ok: boolean;
}
/** Compile every page of a project file map. Never throws. */
export declare function buildProject(files: ProjectFiles): ProjectBuild;
/** True when `dir` exists and is a directory. */
export declare function isDirectory(dir: string): boolean;
export { existsSync };
