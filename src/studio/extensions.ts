/**
 * Kelik Studio — Extensions (spec 3.13, Studio Power Pack).
 *
 * The WordPress-plugins analogue with Kelik's guarantee intact:
 * an extension is a registry component, and installing one runs
 * the full build + proof/verify gate over the whole site. A
 * component that would break any page — or fail any proof
 * claim — cannot be installed; Studio shows the plain reason
 * and the site is left exactly as it was (KL3134).
 *
 * Every mutation (install, uninstall, settings, insert) follows
 * the same pattern: snapshot the touched files, apply the
 * change, run buildSite; on failure restore the snapshot. The
 * live site is never touched by these operations — publishing
 * stays a separate, step-up-gated action.
 *
 * Settings map onto component props: applying a setting rewrites
 * the USE prop values on every page that uses the component,
 * then re-runs the gate.
 */

import type { BodyNode, UseNode } from "../ast.js";
import { parse, parseComponentFile } from "../parser.js";
import { hasErrors } from "../diagnostics.js";
import {
  loadBuiltinRegistry,
  builtinRegistryDir,
  type ExtensionSetting,
  type RegistryComponent,
  type RegistryIndex,
} from "../registry.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { EditorStore } from "../editor/store.js";
import { EditorError } from "../editor/edits.js";
import { applyFixEdits } from "../editor/plain.js";
import type { TextEdit } from "../diagnostics.js";
import { buildSite } from "../editor/publish.js";
import { COMPILER_VERSION } from "../grammar.js";
import type { KelikProject } from "../project.js";

export interface ExtensionInfo {
  name: string;
  component: string;
  version: string;
  description: string;
  category: string;
  tags: string[];
  installed: boolean;
  installedVersion: string | null;
  updateAvailable: boolean;
  settings: ExtensionSetting[];
  /** Current values: USE-site values, else declared defaults. */
  settingValues: Record<string, string>;
  /** Page files that USE this component. */
  usedIn: string[];
  minKelik: string | null;
  /** True when this Kelik is older than the extension needs. */
  needsNewerKelik: boolean;
}

function q(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
}

function versionAtLeast(current: string, needed: string): boolean {
  const a = current.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const b = needed.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if ((a[i] ?? 0) > (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) < (b[i] ?? 0)) return false;
  }
  return true;
}

/** Declared settings, or every prop as a TEXT setting. */
export function extensionSettings(entry: RegistryComponent): ExtensionSetting[] {
  if (entry.extension?.settings && entry.extension.settings.length > 0) {
    return entry.extension.settings;
  }
  return entry.props.map((prop) => ({
    name: prop.name,
    label: prop.name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()),
    type: "TEXT" as const,
    ...(prop.default !== undefined ? { default: prop.default } : {}),
  }));
}

function collectUses(nodes: BodyNode[], component: string, out: UseNode[]): void {
  for (const node of nodes) {
    if (node.kind === "Use") {
      if (node.component === component) out.push(node);
      collectUses(node.children, component, out);
    } else if (node.kind === "Container") {
      collectUses(node.children, component, out);
    } else if (node.kind === "Plugin") {
      collectUses(node.children, component, out);
    }
  }
}

function pageFiles(project: KelikProject): string[] {
  const files = new Set<string>(project.pages.map((p) => p.file));
  files.add(project.entry);
  for (const layout of Object.values(project.layouts)) files.add(layout);
  return [...files];
}

function findUses(store: EditorStore, component: string): { file: string; uses: UseNode[] }[] {
  const project = store.project();
  const files = store.files();
  const out: { file: string; uses: UseNode[] }[] = [];
  for (const file of pageFiles(project)) {
    const source = files.read(file);
    if (source === null || !source.includes(`USE "${component}"`)) continue;
    const parsed = parse(source);
    if (!parsed.ast?.page?.body) continue;
    const uses: UseNode[] = [];
    collectUses(parsed.ast.page.body.children, component, uses);
    if (uses.length > 0) out.push({ file, uses });
  }
  return out;
}

function currentSettingValues(
  store: EditorStore,
  entry: RegistryComponent,
  settings: ExtensionSetting[],
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const setting of settings) {
    const prop = entry.props.find((p) => p.name === setting.name);
    values[setting.name] = setting.default ?? prop?.default ?? "";
  }
  for (const { uses } of findUses(store, entry.component)) {
    for (const use of uses) {
      for (const prop of use.values) {
        if (prop.name in values && typeof prop.value === "string") {
          values[prop.name] = prop.value;
        }
      }
    }
  }
  const recorded = store.project().extensions[entry.name]?.settings;
  if (recorded) {
    for (const [name, value] of Object.entries(recorded)) {
      if (name in values) values[name] = value;
    }
  }
  return values;
}

/** The Extensions gallery: every registry entry + install state. */
export function listExtensions(
  store: EditorStore,
  index: RegistryIndex = loadBuiltinRegistry(),
): ExtensionInfo[] {
  const project = store.project();
  return index.components.map((entry) => {
    const record = project.components[entry.name];
    const settings = extensionSettings(entry);
    const minKelik = entry.extension?.minKelik ?? null;
    return {
      name: entry.name,
      component: entry.component,
      version: entry.version,
      description: entry.description,
      category: entry.extension?.category ?? "Components",
      tags: entry.tags ?? [],
      installed: record !== undefined,
      installedVersion: record?.version ?? null,
      updateAvailable: record !== undefined && record.version !== entry.version,
      settings,
      settingValues: currentSettingValues(store, entry, settings),
      usedIn: findUses(store, entry.component).map((u) => u.file),
      minKelik,
      needsNewerKelik: minKelik !== null && !versionAtLeast(COMPILER_VERSION, minKelik),
    };
  });
}

/* ------------------------------------------------------------------ */
/* The gate: snapshot → apply → buildSite → restore on failure         */
/* ------------------------------------------------------------------ */

interface Snapshot {
  files: Map<string, string | null>;
}

function snapshot(store: EditorStore, relPaths: string[]): Snapshot {
  const files = new Map<string, string | null>();
  for (const rel of relPaths) files.set(rel, store.files().read(rel));
  return { files };
}

async function restore(store: EditorStore, snap: Snapshot): Promise<void> {
  for (const [rel, content] of snap.files) {
    if (content === null) {
      await store.deleteSource(rel).catch(() => undefined);
    } else {
      await store.writeSource(rel, content);
    }
  }
}

async function gated(
  store: EditorStore,
  touched: string[],
  apply: () => Promise<void>,
  refusedPlain: string,
): Promise<void> {
  const snap = snapshot(store, touched);
  await apply();
  const result = buildSite(store.project(), store.files());
  if (!result.ok) {
    await restore(store, snap);
    const reasons = result.problems
      .filter((p) => p.severity === "error")
      .map((p) => p.plain)
      .slice(0, 3);
    throw new EditorError(
      "KE-EXTENSION",
      `${refusedPlain} Safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Your site is unchanged. (KL3134)`,
    );
  }
}

function readRegistryComponentSource(entry: RegistryComponent, dir: string): string {
  if (/^https?:\/\//i.test(entry.file)) {
    throw new EditorError(
      "KE-EXTENSION",
      `"${entry.name}" is hosted remotely; Studio installs built-in extensions only in this version. Use kelik add ${entry.name} from the terminal.`,
    );
  }
  const absolute = path.join(dir, entry.file);
  try {
    return readFileSync(absolute, "utf8");
  } catch {
    throw new EditorError("KE-EXTENSION", `The "${entry.name}" extension file could not be read.`);
  }
}

async function writeProjectRecords(
  store: EditorStore,
  mutate: (config: Record<string, unknown>) => void,
): Promise<void> {
  const raw = store.files().read("kelik.json");
  if (raw === null) throw new EditorError("KE-PROJECT", "kelik.json not found.");
  const config = JSON.parse(raw) as Record<string, unknown>;
  mutate(config);
  await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
}

/**
 * Install (or update) an extension. The component source is
 * validated like `kelik add` (parse + name match), then the
 * whole site must still build and verify.
 */
export async function installExtension(
  store: EditorStore,
  name: string,
  options: { index?: RegistryIndex; registryDir?: string } = {},
): Promise<ExtensionInfo> {
  const index = options.index ?? loadBuiltinRegistry(options.registryDir);
  const entry = index.components.find((c) => c.name === name);
  if (!entry) throw new EditorError("KE-EXTENSION", `There is no extension called "${name}".`);
  const minKelik = entry.extension?.minKelik;
  if (minKelik && !versionAtLeast(COMPILER_VERSION, minKelik)) {
    throw new EditorError(
      "KE-EXTENSION",
      `"${entry.name}" needs Kelik ${minKelik} or newer — this Studio is ${COMPILER_VERSION}. Update Kelik first (npm update -g kelik).`,
    );
  }
  const source = readRegistryComponentSource(entry, options.registryDir ?? builtinRegistryDir());
  const parsed = parseComponentFileSafe(source);
  if (!parsed.ok) {
    throw new EditorError(
      "KE-EXTENSION",
      `"${entry.name}" could not be installed: its component source is not valid (${parsed.detail}). Your site is unchanged. (KL3134)`,
    );
  }
  if (!parsed.names.includes(entry.component)) {
    throw new EditorError(
      "KE-EXTENSION",
      `"${entry.name}" declares ${parsed.names.map((n) => `"${n}"`).join(", ") || "no component"} but the registry promises "${entry.component}" — refusing a mismatched extension. Your site is unchanged. (KL3134)`,
    );
  }

  const file = `components/${entry.name}.kelik`;
  await gated(
    store,
    [file, "kelik.json"],
    async () => {
      await store.writeSource(file, source.endsWith("\n") ? source : `${source}\n`);
      await writeProjectRecords(store, (config) => {
        const components = (config.components ?? {}) as Record<string, unknown>;
        components[entry.name] = {
          version: entry.version,
          component: entry.component,
          file,
          registry: "builtin",
        };
        config.components = components;
        const extensions = (config.extensions ?? {}) as Record<string, unknown>;
        const existing = (extensions[entry.name] ?? {}) as Record<string, unknown>;
        extensions[entry.name] = {
          version: entry.version,
          settings: (existing.settings as Record<string, string> | undefined) ?? {},
        };
        config.extensions = extensions;
      });
    },
    `"${entry.name}" could not be installed because the site would no longer pass its safety check.`,
  );
  const info = listExtensions(store, index).find((e) => e.name === name);
  return info as ExtensionInfo;
}

function parseComponentFileSafe(source: string): { ok: boolean; names: string[]; detail: string } {
  const result = parseComponentFile(source);
  const names = (result.components ?? []).map((c) => c.name);
  const ok = !hasErrors(result.diagnostics) && names.length > 0;
  const detail =
    result.diagnostics.map((d) => `${d.code} ${d.message}`).join("; ") || "no COMPONENT block found";
  return { ok, names, detail };
}

/** Uninstall an extension; refuses while pages still USE it. */
export async function uninstallExtension(
  store: EditorStore,
  name: string,
  force: boolean,
  options: { index?: RegistryIndex } = {},
): Promise<void> {
  const project = store.project();
  const record = project.components[name];
  if (!record) throw new EditorError("KE-EXTENSION", `"${name}" is not installed.`);
  const uses = findUses(store, record.component);
  if (uses.length > 0 && !force) {
    throw new EditorError(
      "KE-EXTENSION",
      `"${name}" is still used on: ${uses.map((u) => u.file).join(", ")}. Remove it from those pages first, or uninstall anyway and those sections will be removed too.`,
    );
  }
  const touched = [record.file, "kelik.json", ...uses.map((u) => u.file)];
  await gated(
    store,
    touched,
    async () => {
      if (force) {
        for (const { file, uses: fileUses } of uses) {
          const source = store.files().read(file);
          if (source === null) continue;
          const edits: TextEdit[] = fileUses.map((use) => ({
            line: use.span.line,
            column: 1,
            endLine: use.span.endLine + 1,
            endColumn: 1,
            newText: "",
          }));
          await store.writeSource(file, applyFixEdits(source, edits));
        }
      }
      await store.deleteSource(record.file);
      await writeProjectRecords(store, (config) => {
        const components = (config.components ?? {}) as Record<string, unknown>;
        delete components[name];
        config.components = components;
        const extensions = (config.extensions ?? {}) as Record<string, unknown>;
        delete extensions[name];
        config.extensions = extensions;
      });
    },
    `"${name}" could not be uninstalled because the site would no longer pass its safety check.`,
  );
  void options;
}

/** Validate one setting value against its declared type. */
function validateSettingValue(setting: ExtensionSetting, value: string): string {
  const trimmed = value.trim();
  if (trimmed.length > 1000) {
    throw new EditorError("KE-EXTENSION", `"${setting.label}" is too long (over 1,000 characters).`);
  }
  if (setting.type === "NUMBER" && trimmed !== "" && Number.isNaN(Number(trimmed))) {
    throw new EditorError("KE-EXTENSION", `"${setting.label}" must be a number.`);
  }
  if (setting.type === "BOOL" && trimmed !== "" && trimmed !== "TRUE" && trimmed !== "FALSE") {
    throw new EditorError("KE-EXTENSION", `"${setting.label}" must be TRUE or FALSE.`);
  }
  if (setting.type === "CHOICE" && !(setting.choices ?? []).includes(trimmed)) {
    throw new EditorError(
      "KE-EXTENSION",
      `"${setting.label}" must be one of: ${(setting.choices ?? []).join(", ")}.`,
    );
  }
  return trimmed;
}

/**
 * Apply extension settings: rewrite USE prop values on every
 * page using the component, record the values in kelik.json,
 * and re-run the gate.
 */
export async function applyExtensionSettings(
  store: EditorStore,
  name: string,
  values: Record<string, string>,
  options: { index?: RegistryIndex } = {},
): Promise<ExtensionInfo> {
  const index = options.index ?? loadBuiltinRegistry();
  const entry = index.components.find((c) => c.name === name);
  if (!entry) throw new EditorError("KE-EXTENSION", `There is no extension called "${name}".`);
  if (!store.project().components[name]) {
    throw new EditorError("KE-EXTENSION", `Install "${name}" before changing its settings.`);
  }
  const settings = extensionSettings(entry);
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    const setting = settings.find((s) => s.name === key);
    if (!setting) throw new EditorError("KE-EXTENSION", `"${name}" has no setting called "${key}".`);
    clean[key] = validateSettingValue(setting, value);
  }

  const uses = findUses(store, entry.component);
  const touched = ["kelik.json", ...uses.map((u) => u.file)];
  await gated(
    store,
    touched,
    async () => {
      for (const { file, uses: fileUses } of uses) {
        const source = store.files().read(file);
        if (source === null) continue;
        const edits: TextEdit[] = [];
        for (const use of fileUses) {
          for (const [key, value] of Object.entries(clean)) {
            const existing = use.values.find((p) => p.name === key);
            if (existing?.valueSpan) {
              edits.push({
                line: existing.valueSpan.line,
                column: existing.valueSpan.column,
                endLine: existing.valueSpan.endLine,
                endColumn: existing.valueSpan.endColumn,
                newText: q(value),
              });
            } else if (!existing) {
              const indent =
                use.values.length > 0
                  ? " ".repeat(Math.max(0, (use.values[0] as { span: { column: number } }).span.column - 1))
                  : " ".repeat(use.span.column + 3);
              edits.push({
                line: use.span.line + 1,
                column: 1,
                endLine: use.span.line + 1,
                endColumn: 1,
                newText: `${indent}${key} ${q(value)}\n`,
              });
            }
          }
        }
        if (edits.length > 0) await store.writeSource(file, applyFixEdits(source, edits));
      }
      await writeProjectRecords(store, (config) => {
        const extensions = (config.extensions ?? {}) as Record<string, unknown>;
        const existing = (extensions[name] ?? {}) as Record<string, unknown>;
        extensions[name] = {
          version: entry.version,
          settings: { ...((existing.settings as Record<string, string> | undefined) ?? {}), ...clean },
        };
        config.extensions = extensions;
      });
    },
    `Those settings could not be applied because the site would no longer pass its safety check.`,
  );
  return listExtensions(store, index).find((e) => e.name === name) as ExtensionInfo;
}

/**
 * Insert an installed extension at the end of a page's BODY
 * (inside MAIN when the page has one), then re-run the gate.
 */
export async function insertExtension(
  store: EditorStore,
  name: string,
  pageFile: string,
  options: { index?: RegistryIndex } = {},
): Promise<void> {
  const index = options.index ?? loadBuiltinRegistry();
  const entry = index.components.find((c) => c.name === name);
  if (!entry) throw new EditorError("KE-EXTENSION", `There is no extension called "${name}".`);
  if (!store.project().components[name]) {
    throw new EditorError("KE-EXTENSION", `Install "${name}" before adding it to a page.`);
  }
  const source = store.files().read(pageFile);
  if (source === null) throw new EditorError("KE-NOTFOUND", "That page was not found.");
  const parsed = parse(source);
  const body = parsed.ast?.page?.body;
  if (!body) throw new EditorError("KE-EXTENSION", "That page has no BODY to add the extension to.");

  const settings = extensionSettings(entry);
  const values = currentSettingValues(store, entry, settings);
  // URL props whose default names a page this site does not have
  // (the registry's "contact.html") would fail the link check;
  // point them at a real page instead.
  const project = store.project();
  const knownPaths = new Set(project.pages.map((p) => p.path.toLowerCase()));
  const fallbackPage = project.pages[0]?.path ?? "index.html";
  const safeValue = (propName: string, value: string): string => {
    if (!/url$/i.test(propName)) return value;
    const trimmed = value.trim();
    if (/^(https?:\/\/|mailto:|tel:|#|\/\/)/i.test(trimmed)) return value;
    const target = trimmed.split(/[?#]/)[0]?.replace(/^\//, "").toLowerCase() ?? "";
    if (target.endsWith(".html") && !knownPaths.has(target)) return fallbackPage;
    return value;
  };
  const propLines = entry.props
    .filter((p) => {
      const value = values[p.name] ?? p.default ?? "";
      return p.required === true || value !== (p.default ?? "") || safeValue(p.name, value) !== value;
    })
    .map((p) => `        ${p.name} ${q(safeValue(p.name, values[p.name] ?? p.default ?? ""))}`);
  const useLines = [`    USE ${q(entry.component)}`, ...propLines, "    END USE"];

  // Insert before the END of MAIN when present, else before END BODY.
  const lines = source.split("\n");
  let insertAt = body.span.endLine; // 1-based line of END BODY
  const main = body.children.find((n) => n.kind === "Container" && n.tag === "MAIN");
  if (main) insertAt = main.span.endLine;
  const edit: TextEdit = {
    line: insertAt,
    column: 1,
    endLine: insertAt,
    endColumn: 1,
    newText: `${useLines.join("\n")}\n`,
  };
  void lines;
  await gated(
    store,
    [pageFile],
    async () => {
      await store.writeSource(pageFile, applyFixEdits(source, [edit]));
    },
    `"${name}" could not be added to that page because the site would no longer pass its safety check.`,
  );
}
