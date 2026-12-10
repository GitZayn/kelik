/**
 * Project file support: an optional `kelik.json` in the project
 * directory. A missing file is fine — sensible defaults apply and
 * no diagnostic is produced.
 *
 *   {
 *     "name": "my-site",
 *     "entry": "main.kelik",
 *     "outDir": "dist"
 *   }
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import type { Diagnostic } from "./diagnostics.js";
import { error, spanAt } from "./diagnostics.js";
import { parseBudget } from "./proof.js";

export interface KelikProject {
  name: string;
  entry: string;
  outDir: string;
  /**
   * Project code generation target, or null when kelik.json does not
   * set one (the page's HEAD TARGET, then the spec-2.0 "html"
   * default, applies). A set project target overrides HEAD TARGET.
   */
  target: "canvas" | "html" | null;
  /** Plugin module paths, relative to the project directory. */
  plugins: string[];
  /** Default page-weight budget in bytes ("budget": "20KB"), if set. */
  budget: number | null;
}

const PROJECT_FILE = "kelik.json";

function defaultProject(dir: string): KelikProject {
  const resolved = path.resolve(dir);
  const name = path.basename(resolved) || "kelik-project";
  const mainEntry = path.join(resolved, "main.kelik");
  const indexEntry = path.join(resolved, "index.kelik");
  const entry = existsSync(mainEntry)
    ? "main.kelik"
    : existsSync(indexEntry)
      ? "index.kelik"
      : "main.kelik";
  return { name, entry, outDir: "dist", target: null, plugins: [], budget: null };
}

function describeType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  return `a ${typeof value}`;
}

export function loadProject(dir: string): {
  project: KelikProject;
  diagnostics: Diagnostic[];
} {
  const defaults = defaultProject(dir);
  const filePath = path.join(dir, PROJECT_FILE);

  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return { project: defaults, diagnostics: [] };
    }
    const message = err instanceof Error ? err.message : String(err);
    return {
      project: defaults,
      diagnostics: [
        error("KL4001", `Cannot read ${PROJECT_FILE}: ${message}`, spanAt(1, 1)),
      ],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      project: defaults,
      diagnostics: [
        error("KL4001", `Invalid JSON in ${PROJECT_FILE}: ${message}`, spanAt(1, 1)),
      ],
    };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      project: defaults,
      diagnostics: [
        error(
          "KL4002",
          `${PROJECT_FILE} must contain a JSON object, found ${describeType(parsed)}`,
          spanAt(1, 1),
        ),
      ],
    };
  }

  const record = parsed as Record<string, unknown>;
  const project: KelikProject = { ...defaults };
  const diagnostics: Diagnostic[] = [];

  for (const field of ["name", "entry", "outDir"] as const) {
    const value = record[field];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.trim() === "") {
      diagnostics.push(
        error(
          "KL4002",
          `"${field}" in ${PROJECT_FILE} must be a non-empty string, found ${describeType(value)}`,
          spanAt(1, 1),
        ),
      );
      continue;
    }
    project[field] = value.trim();
  }

  const target = record.target;
  if (target !== undefined) {
    if (target === "canvas" || target === "html") {
      project.target = target;
    } else {
      diagnostics.push(
        error(
          "KL4002",
          `"target" in ${PROJECT_FILE} must be "canvas" or "html", found ${describeType(target)}`,
          spanAt(1, 1),
        ),
      );
    }
  }

  const plugins = record.plugins;
  if (plugins !== undefined) {
    if (
      Array.isArray(plugins) &&
      plugins.every((p) => typeof p === "string" && p.trim() !== "")
    ) {
      project.plugins = plugins.map((p) => (p as string).trim());
    } else {
      diagnostics.push(
        error(
          "KL4002",
          `"plugins" in ${PROJECT_FILE} must be an array of non-empty strings, found ${describeType(plugins)}`,
          spanAt(1, 1),
        ),
      );
    }
  }

  const budget = record.budget;
  if (budget !== undefined) {
    const parsed =
      typeof budget === "string"
        ? parseBudget(budget)
        : typeof budget === "number" && budget > 0
          ? Math.round(budget)
          : null;
    if (parsed === null) {
      diagnostics.push(
        error(
          "KL4002",
          `"budget" in ${PROJECT_FILE} must be a size such as "20KB" (or a byte count), found ${describeType(budget)}`,
          spanAt(1, 1),
        ),
      );
    } else {
      project.budget = parsed;
    }
  }

  return { project, diagnostics };
}
