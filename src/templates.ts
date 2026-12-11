/**
 * Project templates (spec 3.10): `kelik new <template> [dir]`
 * scaffolds a complete, compiling Kelik project.
 *
 * Templates live in templates/ in the kelik package. Each one
 * is a real project — kelik.json, layouts, pages, installed
 * registry components under components/ — with honest
 * placeholder copy ("Your price", "Replace with your first
 * review") instead of invented facts. Every template compiles
 * and passes `kelik verify` out of the box; the test suite
 * proves it for each one.
 *
 * The token {{project-name}} in template text files is replaced
 * with a humanised form of the target directory name, and the
 * scaffolded kelik.json "name" becomes the directory slug.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface TemplateInfo {
  name: string;
  description: string;
}

export class TemplateError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "TemplateError";
  }
}

/** Directory holding the package templates (templates/ in the package). */
export function templatesDir(): string {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "templates");
}

const TEXT_EXTENSIONS = new Set([".kelik", ".json", ".md", ".txt", ".html", ".svg"]);

/** List the available templates with their descriptions. */
export function listTemplates(dir: string = templatesDir()): TemplateInfo[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  const out: TemplateInfo[] = [];
  for (const entry of entries.sort()) {
    const templatePath = path.join(dir, entry);
    if (!statSync(templatePath).isDirectory()) continue;
    let description = "";
    try {
      const meta = JSON.parse(readFileSync(path.join(templatePath, "template.json"), "utf8")) as Record<string, unknown>;
      if (typeof meta.description === "string") description = meta.description;
    } catch {
      /* a template without metadata still lists, description empty */
    }
    out.push({ name: entry, description });
  }
  return out;
}

/** "my-bakery" -> "My Bakery". */
export function humanizeProjectName(slug: string): string {
  const words = slug.replace(/[-_]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "My Website";
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export interface ScaffoldResult {
  template: string;
  dir: string;
  projectName: string;
  files: string[];
}

function copyTree(
  from: string,
  to: string,
  projectName: string,
  files: string[],
  root: string,
): void {
  for (const entry of readdirSync(from).sort()) {
    if (entry === "template.json") continue;
    const source = path.join(from, entry);
    const destination = path.join(to, entry);
    if (statSync(source).isDirectory()) {
      mkdirSync(destination, { recursive: true });
      copyTree(source, destination, projectName, files, root);
      continue;
    }
    const bytes = readFileSync(source);
    if (TEXT_EXTENSIONS.has(path.extname(entry).toLowerCase())) {
      const text = bytes.toString("utf8").split("{{project-name}}").join(projectName);
      writeFileSync(destination, text, "utf8");
    } else {
      writeFileSync(destination, bytes);
    }
    files.push(path.relative(root, destination).split(path.sep).join("/"));
  }
}

/**
 * Scaffold a template into targetDir. Refuses to write into a
 * non-empty directory unless force is set (existing files with
 * the same path are overwritten; nothing is deleted).
 */
export function scaffoldTemplate(
  name: string,
  targetDir: string,
  options: { force?: boolean; templatesDir?: string } = {},
): ScaffoldResult {
  const base = options.templatesDir ?? templatesDir();
  const available = listTemplates(base);
  const info = available.find((t) => t.name === name);
  if (!info) {
    throw new TemplateError(
      "KL4083",
      `Unknown template "${name}". Available templates: ${available.map((t) => t.name).join(", ") || "(none)"}. Try: kelik new --list`,
    );
  }
  const dir = path.resolve(targetDir);
  if (existsSync(dir) && readdirSync(dir).length > 0 && !options.force) {
    throw new TemplateError(
      "KL4083",
      `Refusing to scaffold into ${dir}: the directory is not empty. Choose another directory or pass --force to write over matching files`,
    );
  }
  const slug = path.basename(dir) || name;
  const projectName = humanizeProjectName(slug);
  mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  copyTree(path.join(base, name), dir, projectName, files, dir);

  // The scaffolded kelik.json takes the directory slug as its name.
  const projectFile = path.join(dir, "kelik.json");
  try {
    const record = JSON.parse(readFileSync(projectFile, "utf8")) as Record<string, unknown>;
    record.name = slug;
    writeFileSync(projectFile, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  } catch {
    /* templates ship a valid kelik.json; a parse failure leaves it untouched */
  }
  return { template: name, dir, projectName, files: files.sort() };
}
