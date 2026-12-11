/**
 * Component registry (spec 3.10): local-first distribution of
 * reusable COMPONENTs.
 *
 * A registry is an index JSON plus one .kelik file per
 * component. The kelik package ships a built-in registry
 * (registry/ in the package); projects may point at a remote
 * registry (e.g. a GitHub-hosted index) via --registry or the
 * kelik.json "registry" URL. Remote registries must be https —
 * plain http is refused except for localhost (tests).
 *
 * `kelik add <name>` copies the component source into the
 * project's components/ directory and records {version,
 * component, file, registry} in kelik.json "components". The
 * compiler loads installed components through the expansion
 * phase, so pages instantiate them with USE "<Component>".
 *
 * Security: registry content is Kelik source — the closed
 * vocabulary cannot execute arbitrary code — but it is still
 * validated before install: the index must match the schema
 * below, component files must parse as COMPONENT blocks, and
 * the declared component name must match the index entry.
 * Nothing is installed from an index that fails validation.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { ComponentNode } from "./ast.js";
import { error, hasErrors, spanAt, type Diagnostic } from "./diagnostics.js";
import { tagComponentFile } from "./expand.js";
import { parseComponentFile } from "./parser.js";
import {
  loadProject,
  writeProjectComponent,
  type KelikProject,
  type ProjectComponent,
} from "./project.js";

export interface RegistryProp {
  name: string;
  type: string;
  required?: boolean;
  default?: string;
}

export interface RegistryComponent {
  /** Registry slug used by `kelik add <name>`, e.g. "contact-form". */
  name: string;
  /** The COMPONENT name pages pass to USE, e.g. "ContactForm". */
  component: string;
  /** Component version, e.g. "1.0.0". */
  version: string;
  description: string;
  /** Component source path, relative to the index (or absolute https URL). */
  file: string;
  tags?: string[];
  props: RegistryProp[];
}

export interface RegistryIndex {
  registryVersion: 1;
  name?: string;
  description?: string;
  components: RegistryComponent[];
}

export class RegistryError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "RegistryError";
  }
}

const SLUG = /^[a-z][a-z0-9-]*$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

/** Directory holding the built-in registry (registry/ in the package). */
export function builtinRegistryDir(): string {
  // Works from both dist/registry.js and src/registry.ts (tests):
  // the registry/ directory sits beside both.
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "registry");
}

/** True for localhost hostnames where plain http is allowed (tests). */
export function isLocalhost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".localhost");
}

/**
 * Enforce the registry transport rule: https everywhere, http
 * only for localhost. Throws RegistryError (KL4080) otherwise.
 */
export function assertRegistryUrlAllowed(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new RegistryError("KL4080", `Invalid registry URL: ${rawUrl}`);
  }
  if (url.protocol === "https:") return url;
  if (url.protocol === "http:" && isLocalhost(url.hostname)) return url;
  throw new RegistryError(
    "KL4080",
    `Refusing registry URL ${rawUrl}: registries must be served over https (plain http is allowed only for localhost)`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validate a parsed registry index against the schema. Returns
 * the typed index, or throws RegistryError (KL4081) naming the
 * first problem. Nothing installs from an invalid index.
 */
export function validateRegistryIndex(raw: unknown): RegistryIndex {
  const fail = (message: string): never => {
    throw new RegistryError("KL4081", `Invalid registry index: ${message}`);
  };
  if (!isRecord(raw)) fail("the index must be a JSON object");
  const record = raw as Record<string, unknown>;
  if (record.registryVersion !== 1) {
    fail(`"registryVersion" must be 1, found ${JSON.stringify(record.registryVersion)}`);
  }
  if (!Array.isArray(record.components)) fail(`"components" must be an array`);
  const seen = new Set<string>();
  const components: RegistryComponent[] = [];
  for (const [i, entry] of (record.components as unknown[]).entries()) {
    const at = `components[${i}]`;
    if (!isRecord(entry)) fail(`${at} must be an object`);
    const e = entry as Record<string, unknown>;
    const name = e.name;
    const component = e.component;
    const version = e.version;
    const description = e.description;
    const file = e.file;
    if (typeof name !== "string" || !SLUG.test(name)) {
      fail(`${at}.name must be a lowercase slug (letters, digits, hyphens), found ${JSON.stringify(name)}`);
    }
    if (seen.has(name as string)) fail(`duplicate component name "${name}"`);
    seen.add(name as string);
    if (typeof component !== "string" || component.trim() === "") {
      fail(`${at}.component must be the COMPONENT name (non-empty string)`);
    }
    if (typeof version !== "string" || !VERSION.test(version)) {
      fail(`${at}.version must be a version like "1.0.0", found ${JSON.stringify(version)}`);
    }
    if (typeof description !== "string" || description.trim() === "") {
      fail(`${at}.description must be a non-empty string`);
    }
    if (typeof file !== "string" || file.trim() === "") {
      fail(`${at}.file must be a non-empty path or URL to the component .kelik file`);
    }
    const props: RegistryProp[] = [];
    if (e.props !== undefined) {
      if (!Array.isArray(e.props)) fail(`${at}.props must be an array`);
      for (const [j, prop] of (e.props as unknown[]).entries()) {
        if (!isRecord(prop)) fail(`${at}.props[${j}] must be an object`);
        const p = prop as Record<string, unknown>;
        if (typeof p.name !== "string" || p.name.trim() === "") {
          fail(`${at}.props[${j}].name must be a non-empty string`);
        }
        if (p.type !== undefined && typeof p.type !== "string") fail(`${at}.props[${j}].type must be a string`);
        if (p.required !== undefined && typeof p.required !== "boolean") fail(`${at}.props[${j}].required must be true or false`);
        if (p.default !== undefined && typeof p.default !== "string") fail(`${at}.props[${j}].default must be a string`);
        props.push({
          name: p.name as string,
          type: typeof p.type === "string" ? p.type : "TEXT",
          ...(p.required === true ? { required: true } : {}),
          ...(typeof p.default === "string" ? { default: p.default } : {}),
        });
      }
    }
    let tags: string[] | undefined;
    if (e.tags !== undefined) {
      if (!Array.isArray(e.tags) || !e.tags.every((t) => typeof t === "string")) {
        fail(`${at}.tags must be an array of strings`);
      }
      tags = e.tags as string[];
    }
    components.push({
      name: name as string,
      component: (component as string).trim(),
      version: version as string,
      description: (description as string).trim(),
      file: (file as string).trim(),
      ...(tags ? { tags } : {}),
      props,
    });
  }
  return {
    registryVersion: 1,
    ...(typeof record.name === "string" ? { name: record.name } : {}),
    ...(typeof record.description === "string" ? { description: record.description } : {}),
    components,
  };
}

/** Load and validate the built-in registry index. */
export function loadBuiltinRegistry(dir: string = builtinRegistryDir()): RegistryIndex {
  const indexPath = path.join(dir, "index.json");
  let raw: string;
  try {
    raw = readFileSync(indexPath, "utf8");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new RegistryError("KL4081", `Cannot read the built-in registry index (${indexPath}): ${message}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new RegistryError("KL4081", `Built-in registry index is not valid JSON: ${message}`);
  }
  return validateRegistryIndex(parsed);
}

export type RegistryFetch = (url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

const defaultFetch: RegistryFetch = async (url) => {
  const response = await fetch(url, { redirect: "follow" });
  return { ok: response.ok, status: response.status, text: () => response.text() };
};

async function fetchText(url: string, fetchFn: RegistryFetch): Promise<string> {
  assertRegistryUrlAllowed(url);
  let response: { ok: boolean; status: number; text(): Promise<string> };
  try {
    response = await fetchFn(url);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new RegistryError("KL4080", `Cannot fetch registry resource ${url}: ${message}`);
  }
  if (!response.ok) {
    throw new RegistryError("KL4080", `Registry request failed (${response.status}): ${url}`);
  }
  return response.text();
}

/** Fetch and validate a remote registry index. */
export async function fetchRegistryIndex(
  indexUrl: string,
  fetchFn: RegistryFetch = defaultFetch,
): Promise<RegistryIndex> {
  const text = await fetchText(indexUrl, fetchFn);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new RegistryError("KL4081", `Registry index at ${indexUrl} is not valid JSON: ${message}`);
  }
  return validateRegistryIndex(parsed);
}

export interface ResolvedRegistry {
  index: RegistryIndex;
  /** "builtin", or the index URL the registry came from. */
  source: string;
  /** Read one component's source by its index entry. */
  readComponent(entry: RegistryComponent): Promise<string>;
}

/**
 * Resolve the registry to use: an explicit URL wins, then the
 * project's kelik.json "registry", then the built-in registry.
 */
export async function resolveRegistry(options: {
  registryUrl?: string;
  project?: KelikProject | null;
  builtinDir?: string;
  fetchFn?: RegistryFetch;
}): Promise<ResolvedRegistry> {
  const url = options.registryUrl ?? options.project?.registry ?? null;
  if (url === null) {
    const dir = options.builtinDir ?? builtinRegistryDir();
    const index = loadBuiltinRegistry(dir);
    return {
      index,
      source: "builtin",
      readComponent: async (entry) => {
        const filePath = path.resolve(dir, entry.file);
        if (!filePath.startsWith(path.resolve(dir) + path.sep)) {
          throw new RegistryError("KL4081", `Component "${entry.name}" file escapes the registry directory: ${entry.file}`);
        }
        try {
          return readFileSync(filePath, "utf8");
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          throw new RegistryError("KL4081", `Cannot read component "${entry.name}" (${entry.file}): ${message}`);
        }
      },
    };
  }
  const fetchFn = options.fetchFn ?? defaultFetch;
  const index = await fetchRegistryIndex(url, fetchFn);
  return {
    index,
    source: url,
    readComponent: async (entry) => {
      const componentUrl = new URL(entry.file, url).toString();
      return fetchText(componentUrl, fetchFn);
    },
  };
}

export interface InstallResult {
  name: string;
  component: string;
  version: string;
  previousVersion: string | null;
  /** True when the installed version differs from the previous record. */
  changed: boolean;
  /** Project-relative path the component was written to. */
  file: string;
  source: string;
}

/**
 * Install one component into a project: validate its source
 * (parses as COMPONENT blocks, declares the component the index
 * promises), write components/<name>.kelik, and record the
 * install in kelik.json. Re-adding reports the version change.
 */
export async function installComponent(
  projectDir: string,
  name: string,
  options: {
    registryUrl?: string;
    builtinDir?: string;
    fetchFn?: RegistryFetch;
  } = {},
): Promise<InstallResult> {
  const { project, diagnostics } = loadProject(projectDir);
  if (hasErrors(diagnostics)) {
    throw new RegistryError(
      "KL4081",
      `Cannot install into ${projectDir}: kelik.json has errors (${diagnostics.map((d) => d.message).join("; ")})`,
    );
  }
  const registry = await resolveRegistry({
    registryUrl: options.registryUrl,
    project,
    builtinDir: options.builtinDir,
    fetchFn: options.fetchFn,
  });
  const entry = registry.index.components.find((c) => c.name === name);
  if (!entry) {
    const known = registry.index.components.map((c) => c.name).join(", ");
    throw new RegistryError(
      "KL4082",
      `Unknown component "${name}" in the ${registry.source === "builtin" ? "built-in" : registry.source} registry. Available: ${known || "(none)"}. Try: kelik registry search ${name}`,
    );
  }
  const source = await registry.readComponent(entry);
  const parsed = parseComponentFile(source);
  if (hasErrors(parsed.diagnostics) || parsed.components.length === 0) {
    const detail = parsed.diagnostics.map((d) => `${d.code} ${d.message}`).join("; ") || "no COMPONENT block found";
    throw new RegistryError(
      "KL4081",
      `Component "${name}" from ${registry.source} is not valid Kelik component source: ${detail}`,
    );
  }
  if (!parsed.components.some((c) => c.name === entry.component)) {
    throw new RegistryError(
      "KL4081",
      `Component "${name}" declares ${parsed.components.map((c) => `"${c.name}"`).join(", ")} but the registry index promises COMPONENT "${entry.component}": refusing to install a mismatched component`,
    );
  }
  const relativeFile = path.join("components", `${entry.name}.kelik`);
  const absoluteFile = path.join(projectDir, relativeFile);
  mkdirSync(path.dirname(absoluteFile), { recursive: true });
  writeFileSync(absoluteFile, source.endsWith("\n") ? source : `${source}\n`, "utf8");
  const record: ProjectComponent = {
    version: entry.version,
    component: entry.component,
    file: relativeFile.split(path.sep).join("/"),
    registry: registry.source,
  };
  const { previousVersion } = writeProjectComponent(projectDir, entry.name, record);
  return {
    name: entry.name,
    component: entry.component,
    version: entry.version,
    previousVersion,
    changed: previousVersion !== entry.version,
    file: record.file,
    source: registry.source,
  };
}

/** Search a registry index by name, component, description and tags. */
export function searchRegistry(index: RegistryIndex, term: string): RegistryComponent[] {
  const needle = term.trim().toLowerCase();
  if (needle === "") return [...index.components];
  return index.components.filter((c) => {
    const haystack = [c.name, c.component, c.description, ...(c.tags ?? [])].join(" ").toLowerCase();
    return haystack.includes(needle);
  });
}

/**
 * Load a project's installed components for the expansion phase:
 * parse each recorded component file, tag its spans with the
 * file path, and collect diagnostics (missing files and parse
 * errors are KL3070 errors naming the file).
 */
export function loadInstalledComponents(
  projectDir: string,
  project: KelikProject,
): { components: ComponentNode[]; diagnostics: Diagnostic[] } {
  const components: ComponentNode[] = [];
  const diagnostics: Diagnostic[] = [];
  for (const [name, record] of Object.entries(project.components)) {
    const absolute = path.resolve(projectDir, record.file);
    if (!existsSync(absolute)) {
      diagnostics.push(
        error(
          "KL3070",
          `Installed component "${name}" is missing: ${record.file} was recorded in kelik.json but the file does not exist — reinstall it with kelik add ${name}`,
          spanAt(1, 1),
        ),
      );
      continue;
    }
    let source: string;
    try {
      source = readFileSync(absolute, "utf8");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      diagnostics.push(error("KL3070", `Cannot read installed component "${name}" (${record.file}): ${message}`, spanAt(1, 1)));
      continue;
    }
    const parsed = parseComponentFile(source);
    for (const d of parsed.diagnostics) {
      if (d.span.file === undefined) d.span.file = record.file;
      diagnostics.push(d);
    }
    if (parsed.components.length === 0 && !hasErrors(parsed.diagnostics)) {
      diagnostics.push(
        error("KL3070", `Installed component "${name}" (${record.file}) contains no COMPONENT block`, spanAt(1, 1)),
      );
    }
    for (const component of parsed.components) {
      tagComponentFile(component, record.file);
      components.push(component);
    }
  }
  return { components, diagnostics };
}
