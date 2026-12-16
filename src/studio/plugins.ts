/**
 * Kelik Studio — community plugins (spec 3.15, Plugin SDK).
 *
 * Third-party extensions install through a stricter door than
 * first-party registry components:
 *
 * 1. **Inspect** — the package is loaded hostile-safe, the full
 *    gauntlet runs (manifest, permission audit, compiled test
 *    page, proof, budgets, XSS fuzz), and Studio shows the
 *    plain-language permissions screen derived from the manifest.
 * 2. **Approve** — install requires the owner to have approved
 *    exactly those permissions. Community-badge packages need a
 *    second explicit acknowledgement ("not CI-verified").
 * 3. **Install** — snapshot → write components + records → full
 *    site build gate → restore on any failure (KL3159). The
 *    content hash is pinned in kelik.json; a later package with
 *    the same version but different bytes is refused.
 * 4. **Update** — the new package is gauntleted again, permission
 *    changes are diffed (anything newly granted needs fresh
 *    approval), then the same gate applies. Downgrades refuse.
 * 5. **Uninstall** — removes components and records; USE blocks
 *    are removed only with force; the extension's data tables
 *    stay unless the owner explicitly chooses to delete them
 *    (deleting data removes the DATA declarations the install
 *    scaffolded and is itself gated).
 *
 * Data scaffolding: when an extension declares a table the site
 * does not have, install creates it as a LOCAL typed table on a
 * generated page (`src/ext-<name>-data.kelik`, not in the menu)
 * carrying the manifest's seed rows, and records that file so
 * uninstall can offer to remove it. Pages that USE the
 * extension's components get the DATA declaration inserted on
 * insert when missing (see insertPluginComponent).
 */

import type { BodyNode } from "../ast.js";
import { parse } from "../parser.js";
import { EditorError } from "../editor/edits.js";
import { applyFixEdits } from "../editor/plain.js";
import { buildSite } from "../editor/publish.js";
import type { EditorStore } from "../editor/store.js";
import type { TextEdit } from "../diagnostics.js";
import { testPackage, type GauntletReport } from "../plugins-sdk/gauntlet.js";
import {
  compareVersions,
  permissionLines,
  validateSettingValue,
  type ExtensionManifest,
  type ExtensionPermissions,
} from "../plugins-sdk/manifest.js";
import {
  fetchMarketplacePackage,
  latestEntries,
  loadMarketplaceIndex,
  permissionDiff,
  type ExtensionBadge,
  type MarketplaceEntry,
  type RegistryFetchBytes,
} from "../plugins-sdk/marketplace.js";
import { readZipPackage, type ExtensionPackage } from "../plugins-sdk/package.js";
import { loadPackage } from "../plugins-sdk/package.js";

export interface InstalledPlugin {
  name: string;
  version: string;
  author: string;
  description: string;
  category: string;
  badge: ExtensionBadge | "local";
  hash: string;
  source: string;
  components: { name: string; slug: string; file: string }[];
  settings: { name: string; label: string; type: string; choices?: string[]; help?: string }[];
  settingValues: Record<string, string>;
  permissions: ExtensionPermissions;
  permissionLines: string[];
  dataFile: string | null;
  usedIn: string[];
}

export interface PluginInspection {
  ok: boolean;
  name: string;
  version: string;
  author: string;
  description: string;
  category: string;
  badge: ExtensionBadge | "local";
  hash: string;
  permissionLines: string[];
  gauntlet: { ok: boolean; checks: { name: string; ok: boolean; detail: string }[] };
  problems: string[];
  /** Installed version when this plugin is already present. */
  installedVersion: string | null;
  /** Permission additions an update would newly grant. */
  permissionAdditions: string[];
}

interface PluginRecord {
  version: string;
  settings: Record<string, string>;
  source?: string;
  hash?: string;
  badge?: string;
  author?: string;
  description?: string;
  category?: string;
  permissions?: ExtensionPermissions;
  components?: { name: string; slug: string; file: string }[];
  settingsDecl?: { name: string; label: string; type: string; choices?: string[]; help?: string; component: string; prop: string }[];
  dataFile?: string | null;
}

function q(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
}

function componentSlug(componentName: string): string {
  return componentName.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

function readRecords(store: EditorStore): Record<string, PluginRecord> {
  const raw = store.files().read("kelik.json");
  if (raw === null) return {};
  try {
    const config = JSON.parse(raw) as Record<string, unknown>;
    const extensions = config.extensions;
    if (extensions === null || typeof extensions !== "object" || Array.isArray(extensions)) return {};
    return extensions as Record<string, PluginRecord>;
  } catch {
    return {};
  }
}

function isPluginRecord(record: PluginRecord | undefined): boolean {
  return record !== undefined && typeof record.hash === "string";
}

async function writeRecords(
  store: EditorStore,
  mutate: (config: Record<string, unknown>) => void,
): Promise<void> {
  const raw = store.files().read("kelik.json");
  if (raw === null) throw new EditorError("KE-PROJECT", "kelik.json not found.");
  const config = JSON.parse(raw) as Record<string, unknown>;
  mutate(config);
  await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
}

async function gated(
  store: EditorStore,
  touched: string[],
  apply: () => Promise<void>,
  refusedPlain: string,
): Promise<void> {
  const snap = new Map<string, string | null>();
  for (const rel of touched) snap.set(rel, store.files().read(rel));
  await apply();
  const result = buildSite(store.project(), store.files());
  if (!result.ok) {
    for (const [rel, content] of snap) {
      if (content === null) await store.deleteSource(rel).catch(() => undefined);
      else await store.writeSource(rel, content);
    }
    const reasons = result.problems.filter((p) => p.severity === "error").map((p) => p.plain).slice(0, 3);
    throw new EditorError(
      "KE-PLUGIN",
      `${refusedPlain} Safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Your site is unchanged. (KL3159)`,
    );
  }
}

function pageFiles(store: EditorStore): string[] {
  const project = store.project();
  const files = new Set<string>(project.pages.map((p) => p.file));
  files.add(project.entry);
  for (const layout of Object.values(project.layouts)) files.add(layout);
  return [...files];
}

function findUses(store: EditorStore, component: string): { file: string; spans: { line: number; endLine: number }[] }[] {
  const out: { file: string; spans: { line: number; endLine: number }[] }[] = [];
  for (const file of pageFiles(store)) {
    const source = store.files().read(file);
    if (source === null || !source.includes(`USE "${component}"`)) continue;
    const parsed = parse(source);
    const body = parsed.ast?.page?.body;
    if (!body) continue;
    const spans: { line: number; endLine: number }[] = [];
    const walk = (nodes: BodyNode[]): void => {
      for (const node of nodes) {
        if (node.kind === "Use" && node.component === component) spans.push(node.span);
        if ("children" in node && Array.isArray(node.children)) walk(node.children as BodyNode[]);
        if (node.kind === "Bind") walk(node.template);
        if (node.kind === "Tabs") for (const t of node.tabs) walk(t.children);
        if (node.kind === "Accordion") for (const t of node.items) walk(t.children);
        if (node.kind === "Steps") for (const t of node.items) walk(t.children);
      }
    };
    walk(body.children);
    if (spans.length > 0) out.push({ file, spans });
  }
  return out;
}

function siteHasTable(store: EditorStore, table: string): boolean {
  for (const file of pageFiles(store)) {
    const source = store.files().read(file);
    if (source === null) continue;
    const parsed = parse(source);
    if (parsed.ast?.page?.data.some((d) => d.name === table)) return true;
  }
  return false;
}

function dataPageSource(manifest: ExtensionManifest, missing: string[]): string {
  const lines = [
    `// Data tables for the ${manifest.name} extension (created by Kelik Studio).`,
    `// Edit the rows in Studio under the extension's settings, or here.`,
    `PAGE "${manifest.name} data"`,
    "",
    "HEAD",
    `    TITLE "${manifest.name} data"`,
    `    DESCRIPTION "Data tables used by the ${manifest.name} extension."`,
    "END HEAD",
    "",
  ];
  for (const decl of manifest.data.filter((d) => missing.includes(d.table))) {
    lines.push(`DATA ${q(decl.table)} LOCAL`);
    for (const field of decl.fields) {
      const choices = field.type === "CHOICE" && field.choices ? ` ${q(field.choices.join(","))}` : "";
      lines.push(`    FIELD ${q(field.name)} ${field.type}${choices}${field.required ? " REQUIRED" : ""}`);
    }
    for (const row of decl.seed ?? []) {
      lines.push("    RECORD");
      for (const field of decl.fields) {
        if (row[field.name] !== undefined) lines.push(`        ${q(field.name)} ${q(row[field.name] as string)}`);
      }
      lines.push("    END RECORD");
    }
    lines.push("END DATA", "");
  }
  lines.push("BODY", `    H1 "${manifest.name} data"`, `    P "This page holds the data tables the ${manifest.name} extension displays. It is not linked from your menus."`, "END BODY", "END PAGE", "");
  return lines.join("\n");
}

/** Inspect a package: gauntlet + permissions screen data. No writes. */
export function inspectPlugin(
  store: EditorStore,
  pkg: ExtensionPackage,
  badge: ExtensionBadge | "local",
): PluginInspection {
  const report: GauntletReport = testPackage(pkg);
  const records = readRecords(store);
  const existing = records[pkg.manifest.name];
  const installedVersion = isPluginRecord(existing) ? (existing?.version ?? null) : null;
  let additions: string[] = [];
  if (existing?.permissions) {
    additions = permissionDiff(existing.permissions, pkg.manifest.permissions).added;
  }
  return {
    ok: report.ok,
    name: pkg.manifest.name,
    version: pkg.manifest.version,
    author: pkg.manifest.author,
    description: pkg.manifest.description,
    category: pkg.manifest.category,
    badge,
    hash: pkg.hash,
    permissionLines: permissionLines(pkg.manifest),
    gauntlet: { ok: report.ok, checks: report.checks },
    problems: report.diagnostics.filter((d) => d.severity === "error").map((d) => `${d.code} ${d.message}`),
    installedVersion,
    permissionAdditions: additions,
  };
}

export interface InstallOptions {
  badge: ExtensionBadge | "local";
  /** Owner approved the permissions screen. */
  approved: boolean;
  /** Owner acknowledged a community (not CI-verified) package. */
  communityAck?: boolean;
  source: string;
}

/**
 * Install or update a plugin package. Refuses (KL3159) when:
 * permissions were not approved, a community package was not
 * acknowledged, the gauntlet fails, the version is a downgrade,
 * the same version carries different bytes than the pinned hash,
 * an update newly grants permissions without fresh approval, or
 * the site build gate fails.
 */
export async function installPlugin(
  store: EditorStore,
  pkg: ExtensionPackage,
  options: InstallOptions,
): Promise<InstalledPlugin> {
  const manifest = pkg.manifest;
  if (!options.approved) {
    throw new EditorError("KE-PLUGIN", `Review and approve what "${manifest.name}" can do before installing it. (KL3159)`);
  }
  if (options.badge === "community" && !options.communityAck) {
    throw new EditorError(
      "KE-PLUGIN",
      `"${manifest.name}" is a Community extension — it has not passed the registry's automated checks. Kelik still verifies it here before install, but please confirm you trust ${manifest.author}. (KL3159)`,
    );
  }
  const report = testPackage(pkg);
  if (!report.ok) {
    const first = report.diagnostics.find((d) => d.severity === "error");
    throw new EditorError(
      "KE-PLUGIN",
      `"${manifest.name}" did not pass Kelik's extension checks${first ? `: ${first.message}` : ""} Your site is unchanged. (KL3159)`,
    );
  }
  const records = readRecords(store);
  const existing = records[manifest.name];
  if (isPluginRecord(existing) && existing) {
    if (existing.version === manifest.version && existing.hash !== pkg.hash) {
      throw new EditorError(
        "KE-PLUGIN",
        `"${manifest.name}" ${manifest.version} is already installed with different contents (hash ${String(existing.hash).slice(0, 12)}… vs ${pkg.hash.slice(0, 12)}…). A version's bytes never change silently — the author must publish a new version. Your site is unchanged. (KL3159)`,
      );
    }
    if (existing.version === manifest.version && existing.hash === pkg.hash) {
      return installedPluginInfo(store, manifest.name) as InstalledPlugin;
    }
    if (compareVersions(manifest.version, existing.version) < 0) {
      throw new EditorError("KE-PLUGIN", `"${manifest.name}" ${manifest.version} is older than the installed ${existing.version} — downgrades are refused. (KL3159)`);
    }
    if (existing.permissions) {
      const diff = permissionDiff(existing.permissions, manifest.permissions);
      if (diff.added.length > 0 && !options.approved) {
        throw new EditorError("KE-PLUGIN", `This update asks for new permissions (${diff.added.join(", ")}). Review and approve them first. (KL3159)`);
      }
    }
  }

  const componentFiles = manifest.components.map((c) => ({
    name: c.name,
    slug: componentSlug(c.name),
    file: `components/${componentSlug(c.name)}.kelik`,
    source: pkg.componentSources.get(c.file) as string,
  }));
  const missingTables = manifest.data.map((d) => d.table).filter((t) => !siteHasTable(store, t));
  const dataFile = missingTables.length > 0 ? `src/ext-${manifest.name}-data.kelik` : (existing?.dataFile ?? null);
  const touched = ["kelik.json", ...componentFiles.map((c) => c.file), ...(dataFile ? [dataFile] : [])];

  await gated(
    store,
    touched,
    async () => {
      for (const component of componentFiles) {
        await store.writeSource(component.file, component.source.endsWith("\n") ? component.source : `${component.source}\n`);
      }
      if (dataFile && missingTables.length > 0) {
        await store.writeSource(dataFile, dataPageSource(manifest, missingTables));
      }
      await writeRecords(store, (config) => {
        const components = (config.components ?? {}) as Record<string, unknown>;
        for (const component of componentFiles) {
          components[component.slug] = {
            version: manifest.version,
            component: component.name,
            file: component.file,
            registry: options.source,
          };
        }
        config.components = components;
        const extensions = (config.extensions ?? {}) as Record<string, unknown>;
        const prior = (extensions[manifest.name] ?? {}) as Record<string, unknown>;
        const priorSettings = (prior.settings ?? {}) as Record<string, string>;
        const settings: Record<string, string> = {};
        for (const setting of manifest.settings) {
          settings[setting.name] = priorSettings[setting.name] ?? setting.default ?? "";
        }
        extensions[manifest.name] = {
          version: manifest.version,
          settings,
          source: options.source,
          hash: pkg.hash,
          badge: options.badge,
          author: manifest.author,
          description: manifest.description,
          category: manifest.category,
          permissions: manifest.permissions,
          components: componentFiles.map((c) => ({ name: c.name, slug: c.slug, file: c.file })),
          settingsDecl: manifest.settings.map((s) => ({
            name: s.name,
            label: s.label,
            type: s.type,
            component: s.component,
            prop: s.prop,
            ...(s.choices ? { choices: s.choices } : {}),
            ...(s.help ? { help: s.help } : {}),
          })),
          dataFile,
        };
        config.extensions = extensions;
        if (dataFile && missingTables.length > 0) {
          const pages = Array.isArray(config.pages) ? (config.pages as Record<string, unknown>[]) : [];
          if (!pages.some((p) => p.file === dataFile)) {
            pages.push({ file: dataFile, path: `ext-${manifest.name}-data.html`, label: `${manifest.name} data`, nav: false });
            config.pages = pages;
          }
        }
      });
    },
    `"${manifest.name}" could not be installed because the site would no longer pass its safety check.`,
  );
  return installedPluginInfo(store, manifest.name) as InstalledPlugin;
}

/** Uninstall a plugin. Data tables stay unless deleteData is true. */
export async function uninstallPlugin(
  store: EditorStore,
  name: string,
  options: { force: boolean; deleteData: boolean },
): Promise<void> {
  const records = readRecords(store);
  const record = records[name];
  if (!isPluginRecord(record) || !record) {
    throw new EditorError("KE-PLUGIN", `"${name}" is not installed as a community plugin.`);
  }
  const components = record.components ?? [];
  const uses = components.flatMap((c) => findUses(store, c.name).map((u) => ({ ...u, component: c.name })));
  if (uses.length > 0 && !options.force) {
    throw new EditorError(
      "KE-PLUGIN",
      `"${name}" is still used on: ${[...new Set(uses.map((u) => u.file))].join(", ")}. Remove it from those pages first, or uninstall anyway and those sections will be removed too.`,
    );
  }
  const touched = [
    "kelik.json",
    ...components.map((c) => c.file),
    ...uses.map((u) => u.file),
    ...(options.deleteData && record.dataFile ? [record.dataFile] : []),
  ];
  await gated(
    store,
    touched,
    async () => {
      if (options.force) {
        for (const use of uses) {
          const source = store.files().read(use.file);
          if (source === null) continue;
          const edits: TextEdit[] = use.spans.map((span) => ({
            line: span.line,
            column: 1,
            endLine: span.endLine + 1,
            endColumn: 1,
            newText: "",
          }));
          await store.writeSource(use.file, applyFixEdits(source, edits));
        }
      }
      for (const component of components) await store.deleteSource(component.file);
      if (options.deleteData && record.dataFile) await store.deleteSource(record.dataFile);
      await writeRecords(store, (config) => {
        const comps = (config.components ?? {}) as Record<string, unknown>;
        for (const component of components) delete comps[component.slug];
        config.components = comps;
        const extensions = (config.extensions ?? {}) as Record<string, unknown>;
        delete extensions[name];
        config.extensions = extensions;
        if (options.deleteData && record.dataFile && Array.isArray(config.pages)) {
          config.pages = (config.pages as Record<string, unknown>[]).filter((p) => p.file !== record.dataFile);
        }
      });
    },
    `"${name}" could not be uninstalled because the site would no longer pass its safety check.`,
  );
}

/**
 * Insert a plugin component into a page, scaffolding any DATA
 * declaration the page needs for the component's tables.
 */
export async function insertPluginComponent(
  store: EditorStore,
  name: string,
  componentName: string,
  pageFile: string,
): Promise<void> {
  const records = readRecords(store);
  const record = records[name];
  if (!isPluginRecord(record) || !record) throw new EditorError("KE-PLUGIN", `"${name}" is not installed.`);
  const component = (record.components ?? []).find((c) => c.name === componentName);
  if (!component) throw new EditorError("KE-PLUGIN", `"${name}" has no component "${componentName}".`);
  const source = store.files().read(pageFile);
  if (source === null) throw new EditorError("KE-NOTFOUND", "That page was not found.");
  const parsed = parse(source);
  const page = parsed.ast?.page;
  if (!page?.body) throw new EditorError("KE-PLUGIN", "That page has no BODY to add the block to.");

  const settingsDecl = record.settingsDecl ?? [];
  const values = record.settings ?? {};
  const propLines = settingsDecl
    .filter((s) => s.component === componentName)
    .map((s) => `        ${s.prop} ${q(values[s.name] ?? "")}`)
    .filter((line) => !line.endsWith('""'));
  const useLines = [`    USE ${q(componentName)}`, ...propLines, "    END USE"];
  const main = page.body.children.find((n) => n.kind === "Container" && n.tag === "MAIN");
  const insertAt = main ? main.span.endLine : page.body.span.endLine;

  // DATA declarations this page lacks for the plugin's tables.
  const permissions = record.permissions;
  const neededTables = permissions ? [...permissions.data.read] : [];
  const pageTables = new Set(page.data.map((d) => d.name));
  const missing = neededTables.filter((t) => !pageTables.has(t));
  let dataInsert = "";
  if (missing.length > 0 && record.dataFile) {
    const dataSource = store.files().read(record.dataFile);
    if (dataSource) {
      const dataParsed = parse(dataSource);
      for (const table of dataParsed.ast?.page?.data ?? []) {
        if (!missing.includes(table.name)) continue;
        const blockLines = dataSource.split("\n").slice(table.span.line - 1, table.span.endLine);
        dataInsert += `${blockLines.join("\n")}\n`;
      }
    }
  }

  const edits: TextEdit[] = [
    { line: insertAt, column: 1, endLine: insertAt, endColumn: 1, newText: `${useLines.join("\n")}\n` },
  ];
  if (dataInsert !== "") {
    edits.push({ line: page.body.span.line, column: 1, endLine: page.body.span.line, endColumn: 1, newText: dataInsert });
  }
  await gated(
    store,
    [pageFile],
    async () => {
      await store.writeSource(pageFile, applyFixEdits(source, edits));
    },
    `"${name}" could not be added to that page because the site would no longer pass its safety check.`,
  );
}

/** Apply plugin settings (validated, gated, USE sites rewritten). */
export async function applyPluginSettings(
  store: EditorStore,
  name: string,
  values: Record<string, string>,
): Promise<InstalledPlugin> {
  const records = readRecords(store);
  const record = records[name];
  if (!isPluginRecord(record) || !record) throw new EditorError("KE-PLUGIN", `"${name}" is not installed.`);
  const decls = record.settingsDecl ?? [];
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    const decl = decls.find((s) => s.name === key);
    if (!decl) throw new EditorError("KE-PLUGIN", `"${name}" has no setting called "${key}".`);
    const problem = validateSettingValue(
      { name: decl.name, component: decl.component, prop: decl.prop, label: decl.label, type: decl.type as never, choices: decl.choices },
      value,
    );
    if (problem) throw new EditorError("KE-PLUGIN", `"${decl.label}" ${problem}`);
    clean[key] = value.trim();
  }
  const touched = ["kelik.json"];
  const rewrites: { file: string; edits: TextEdit[] }[] = [];
  for (const decl of decls) {
    if (!(decl.name in clean)) continue;
    for (const use of findUses(store, decl.component)) {
      const source = store.files().read(use.file);
      if (source === null) continue;
      const parsed = parse(source);
      const edits: TextEdit[] = [];
      const walk = (nodes: BodyNode[]): void => {
        for (const node of nodes) {
          if (node.kind === "Use" && node.component === decl.component) {
            const existing = node.values.find((p) => p.name === decl.prop);
            if (existing?.valueSpan) {
              edits.push({
                line: existing.valueSpan.line,
                column: existing.valueSpan.column,
                endLine: existing.valueSpan.endLine,
                endColumn: existing.valueSpan.endColumn,
                newText: q(clean[decl.name] as string),
              });
            } else if (!existing) {
              edits.push({
                line: node.span.line + 1,
                column: 1,
                endLine: node.span.line + 1,
                endColumn: 1,
                newText: `        ${decl.prop} ${q(clean[decl.name] as string)}\n`,
              });
            }
          }
          if ("children" in node && Array.isArray(node.children)) walk(node.children as BodyNode[]);
          if (node.kind === "Bind") walk(node.template);
          if (node.kind === "Tabs") for (const t of node.tabs) walk(t.children);
          if (node.kind === "Accordion") for (const t of node.items) walk(t.children);
          if (node.kind === "Steps") for (const t of node.items) walk(t.children);
        }
      };
      if (parsed.ast?.page?.body) walk(parsed.ast.page.body.children);
      if (edits.length > 0) {
        rewrites.push({ file: use.file, edits });
        touched.push(use.file);
      }
    }
  }
  await gated(
    store,
    touched,
    async () => {
      for (const rewrite of rewrites) {
        const source = store.files().read(rewrite.file);
        if (source !== null) await store.writeSource(rewrite.file, applyFixEdits(source, rewrite.edits));
      }
      await writeRecords(store, (config) => {
        const extensions = (config.extensions ?? {}) as Record<string, unknown>;
        const current = (extensions[name] ?? {}) as Record<string, unknown>;
        extensions[name] = { ...current, settings: { ...((current.settings ?? {}) as Record<string, string>), ...clean } };
        config.extensions = extensions;
      });
    },
    `Those settings could not be applied because the site would no longer pass its safety check.`,
  );
  return installedPluginInfo(store, name) as InstalledPlugin;
}

function installedPluginInfo(store: EditorStore, name: string): InstalledPlugin | null {
  const record = readRecords(store)[name];
  if (!isPluginRecord(record) || !record) return null;
  const components = record.components ?? [];
  return {
    name,
    version: record.version,
    author: record.author ?? "",
    description: record.description ?? "",
    category: record.category ?? "Other",
    badge: (record.badge as ExtensionBadge | "local") ?? "local",
    hash: record.hash ?? "",
    source: record.source ?? "local",
    components,
    settings: (record.settingsDecl ?? []).map((s) => ({
      name: s.name,
      label: s.label,
      type: s.type,
      ...(s.choices ? { choices: s.choices } : {}),
      ...(s.help ? { help: s.help } : {}),
    })),
    settingValues: record.settings ?? {},
    permissions: record.permissions as ExtensionPermissions,
    permissionLines: record.permissions
      ? permissionLines({
          manifestVersion: 1,
          name,
          version: record.version,
          author: record.author ?? "",
          description: record.description ?? "",
          category: record.category ?? "Other",
          minKelik: "3.15",
          license: "Not stated",
          components: [],
          settings: [],
          data: [],
          permissions: record.permissions,
        })
      : [],
    dataFile: record.dataFile ?? null,
    usedIn: [...new Set(components.flatMap((c) => findUses(store, c.name).map((u) => u.file)))],
  };
}

/** All installed community plugins. */
export function listPlugins(store: EditorStore): InstalledPlugin[] {
  return Object.keys(readRecords(store))
    .map((name) => installedPluginInfo(store, name))
    .filter((p): p is InstalledPlugin => p !== null);
}

/** Inspect an uploaded zip (Studio drag-drop). No writes. */
export function inspectPluginZip(
  store: EditorStore,
  bytes: Buffer,
): { inspection: PluginInspection | null; problems: string[] } {
  const loaded = readZipPackage(bytes, "upload");
  if (loaded.pkg === null) {
    return { inspection: null, problems: loaded.diagnostics.map((d) => `${d.code} ${d.message}`) };
  }
  return { inspection: inspectPlugin(store, loaded.pkg, "local"), problems: [] };
}

/** Install an uploaded zip after approval. */
export async function installPluginZip(
  store: EditorStore,
  bytes: Buffer,
  options: { approved: boolean; communityAck?: boolean },
): Promise<InstalledPlugin> {
  const loaded = readZipPackage(bytes, "upload");
  if (loaded.pkg === null) {
    throw new EditorError("KE-PLUGIN", loaded.diagnostics[0]?.message ?? "That package could not be read. (KL3159)");
  }
  return installPlugin(store, loaded.pkg, { badge: "local", source: "upload", ...options });
}

/** Marketplace gallery + installed state. */
export async function pluginGallery(
  store: EditorStore,
  options: { registryUrl?: string; fetchBytes?: RegistryFetchBytes; projectDir?: string } = {},
): Promise<{
  entries: (MarketplaceEntry & { installedVersion: string | null; updateAvailable: boolean })[];
  cached: boolean;
  source: string;
  problems: string[];
}> {
  const loaded = await loadMarketplaceIndex({
    registryUrl: options.registryUrl,
    // Default to the site root so the registry index is cached
    // on disk: without this the Studio route never passed a
    // projectDir and the offline/cached gallery could not work.
    // A missing registry (404) or no connection then serves the
    // last downloaded index labelled cached, or an empty gallery
    // with the KL3158 problem shown — never a crash or fake list.
    projectDir: options.projectDir ?? store.siteRoot?.(),
    fetchBytes: options.fetchBytes,
  });
  const records = readRecords(store);
  return {
    entries: latestEntries(loaded.index).map((entry) => {
      const installed = records[entry.name];
      const installedVersion = isPluginRecord(installed) ? (installed?.version ?? null) : null;
      return {
        ...entry,
        installedVersion,
        updateAvailable: installedVersion !== null && installedVersion !== entry.version,
      };
    }),
    cached: loaded.cached,
    source: loaded.source,
    problems: loaded.diagnostics.map((d) => d.message),
  };
}

/** Install (or update) from the marketplace by name. */
export async function installPluginFromRegistry(
  store: EditorStore,
  name: string,
  options: {
    approved: boolean;
    communityAck?: boolean;
    registryUrl?: string;
    fetchBytes?: RegistryFetchBytes;
    projectDir?: string;
  },
): Promise<InstalledPlugin> {
  const loaded = await loadMarketplaceIndex({
    registryUrl: options.registryUrl,
    // Default to the site root so the registry index is cached
    // on disk: without this the Studio route never passed a
    // projectDir and the offline/cached gallery could not work.
    // A missing registry (404) or no connection then serves the
    // last downloaded index labelled cached, or an empty gallery
    // with the KL3158 problem shown — never a crash or fake list.
    projectDir: options.projectDir ?? store.siteRoot?.(),
    fetchBytes: options.fetchBytes,
  });
  const entry = latestEntries(loaded.index).find((e) => e.name === name);
  if (!entry) throw new EditorError("KE-PLUGIN", `There is no extension called "${name}" in the registry. (KL3158)`);
  const fetched = await fetchMarketplacePackage(entry, options.fetchBytes);
  if (fetched.pkg === null) {
    throw new EditorError("KE-PLUGIN", fetched.diagnostics[0]?.message ?? "The package could not be downloaded. (KL3158)");
  }
  return installPlugin(store, fetched.pkg, {
    badge: entry.badge,
    source: loaded.source,
    approved: options.approved,
    communityAck: options.communityAck,
  });
}

/** Inspect a marketplace entry without installing. */
export async function inspectPluginFromRegistry(
  store: EditorStore,
  name: string,
  options: { registryUrl?: string; fetchBytes?: RegistryFetchBytes; projectDir?: string } = {},
): Promise<PluginInspection> {
  const loaded = await loadMarketplaceIndex({
    registryUrl: options.registryUrl,
    // Default to the site root so the registry index is cached
    // on disk: without this the Studio route never passed a
    // projectDir and the offline/cached gallery could not work.
    // A missing registry (404) or no connection then serves the
    // last downloaded index labelled cached, or an empty gallery
    // with the KL3158 problem shown — never a crash or fake list.
    projectDir: options.projectDir ?? store.siteRoot?.(),
    fetchBytes: options.fetchBytes,
  });
  const entry = latestEntries(loaded.index).find((e) => e.name === name);
  if (!entry) throw new EditorError("KE-PLUGIN", `There is no extension called "${name}" in the registry. (KL3158)`);
  const fetched = await fetchMarketplacePackage(entry, options.fetchBytes);
  if (fetched.pkg === null) {
    throw new EditorError("KE-PLUGIN", fetched.diagnostics[0]?.message ?? "The package could not be downloaded. (KL3158)");
  }
  return inspectPlugin(store, fetched.pkg, entry.badge);
}

/** Load a package from a folder/zip path (CLI + tests). */
export function loadPluginPackage(source: string): { pkg: ExtensionPackage | null; problems: string[] } {
  const loaded = loadPackage(source);
  return { pkg: loaded.pkg, problems: loaded.diagnostics.map((d) => `${d.code} ${d.message}`) };
}
