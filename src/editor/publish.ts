/**
 * Kelik Client Editor — build + verify publish pipeline (spec 3.11).
 *
 * One pipeline, two runtimes: the localhost server publishes to the
 * project's dist/ folder; the live API builds the same files and
 * commits them to the site's GitHub repo. In both cases the gate is
 * identical and non-negotiable:
 *
 *   compile every page → any error diagnostic stops the publish
 *   verify every output → any failed proof claim stops the publish
 *
 * A stopped publish produces NO files: the previously published
 * site stays exactly as it was. The client sees the plain-language
 * reason (plain.ts), never a half-built site.
 */

import { compile } from "../compiler.js";
import { verifyDocument } from "../verify.js";
import { parseStylesFile, parseComponentFile } from "../parser.js";
import type { Diagnostic } from "../diagnostics.js";
import { error as diagError, spanAt } from "../diagnostics.js";
import type { ExpandOptions, ResolvedFile } from "../expand.js";
import type { ComponentNode } from "../ast.js";
import type { KelikProject } from "../project.js";
import type { FileProvider } from "./model.js";
import { plainDiagnostics, type PlainDiagnostic } from "./plain.js";
import { parseManifest } from "../assets/manifest.js";
import { projectDataRepos } from "../project.js";

export interface PageBuild {
  file: string;
  path: string;
  ok: boolean;
  bytes: number;
  /** Verify claims passed / total for this page. */
  claimsPassed: number;
  claimsTotal: number;
  diagnostics: PlainDiagnostic[];
}

export interface PublishResult {
  ok: boolean;
  /** Output files (dist-relative path → contents); empty when !ok. */
  files: Record<string, string>;
  pages: PageBuild[];
  /** Site-wide plain-language problems (empty when ok). */
  problems: PlainDiagnostic[];
  totalBytes: number;
  claimsPassed: number;
  claimsTotal: number;
}

function resolveFrom(files: FileProvider, relPath: string): ResolvedFile | null {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\.\//, "");
  const source = files.read(normalized);
  return source === null ? null : { source, file: normalized };
}

function joinRel(base: string, rel: string): string {
  const parts = `${base}/${rel}`.split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

function dirnameRel(rel: string): string {
  const at = rel.lastIndexOf("/");
  return at === -1 ? "" : rel.slice(0, at);
}

/** Provider-based twin of loadInstalledComponents (registry.ts). */
function loadComponents(
  project: KelikProject,
  files: FileProvider,
): { components: ComponentNode[]; diagnostics: Diagnostic[] } {
  const components: ComponentNode[] = [];
  const diagnostics: Diagnostic[] = [];
  for (const [name, record] of Object.entries(project.components)) {
    const source = files.read(record.file);
    if (source === null) {
      diagnostics.push(
        diagError(
          "KL3070",
          `Installed component "${name}" is missing: ${record.file} was recorded in kelik.json but the file does not exist — reinstall it with kelik add ${name}`,
          spanAt(1, 1),
        ),
      );
      continue;
    }
    const parsed = parseComponentFile(source);
    for (const d of parsed.diagnostics) {
      if (d.span.file === undefined) d.span.file = record.file;
      diagnostics.push(d);
    }
    if (parsed.components) components.push(...parsed.components);
  }
  return { components, diagnostics };
}

export function expandOptionsFrom(
  project: KelikProject,
  files: FileProvider,
  pageFile: string,
  pagePath: string,
): ExpandOptions {
  const installed = loadComponents(project, files);
  return {
    resolveInclude: (includePath, fromFile) => {
      const base = fromFile ? dirnameRel(fromFile) : dirnameRel(pageFile);
      return resolveFrom(files, joinRel(base, includePath));
    },
    resolveLayout: (name) => {
      const rel = project.layouts[name] ?? `layouts/${name}.kelik`;
      return resolveFrom(files, rel);
    },
    tokens: project.tokens,
    projectStyles: (() => {
      if (!project.styles) return null;
      const resolved = resolveFrom(files, project.styles);
      if (!resolved) return null;
      const parsed = parseStylesFile(resolved.source);
      if (parsed.styles) {
        for (const def of parsed.styles.classes) {
          if (def.span.file === undefined) def.span.file = resolved.file;
          if (def.nameSpan.file === undefined) def.nameSpan.file = resolved.file;
        }
      }
      return parsed.styles;
    })(),
    pages: project.pages.filter((p) => p.nav !== false),
    pagePath,
    web3formsKey: project.forms?.web3formsKey,
    externalComponents: installed.components,
    externalComponentDiagnostics: installed.diagnostics,
  };
}

export interface CompilePageResult {
  html: string | null;
  bytes: number;
  diagnostics: PlainDiagnostic[];
  hasErrors: boolean;
}

/** Compile one page (preview or publish) from the provider. */
export function compilePage(
  project: KelikProject,
  files: FileProvider,
  pageFile: string,
  pagePath: string,
  targetOverride?: "html" | "canvas",
): CompilePageResult {
  const source = files.read(pageFile);
  if (source === null) {
    return {
      html: null,
      bytes: 0,
      hasErrors: true,
      diagnostics: [
        {
          code: "KE-FILE",
          severity: "error",
          plain: "One of the site's pages is missing. Ask your web designer to check the project files.",
          technical: `Page file not found: ${pageFile}`,
          file: pageFile,
        },
      ],
    };
  }
  const manifestJson = files.read("kelik-assets.json");
  const result = compile(source, {
    target: targetOverride ?? project.target ?? undefined,
    defaultBudget: project.budget,
    defaultRequestBudget: project.requestBudget,
    sourceName: pageFile.split("/").pop() ?? pageFile,
    expand: expandOptionsFrom(project, files, pageFile, pagePath),
    assets: manifestJson ? (parseManifest(manifestJson) ?? undefined) : undefined,
    dataRepos: projectDataRepos(project),
    knownPages:
      project.pages.length > 0
        ? { paths: project.pages.map((p) => p.path), authoritative: true, currentPage: pagePath }
        : undefined,
    supabase: project.supabase ?? undefined,
    sql: project.sql ?? undefined,
  });
  const hasErrors = result.diagnostics.some((d) => d.severity === "error");
  return {
    html: result.html,
    bytes: result.bytes,
    diagnostics: plainDiagnostics(result.diagnostics, pageFile),
    hasErrors,
  };
}

/**
 * Build + verify the whole site. Returns output files only when
 * every page compiles clean and every proof verifies.
 */
export function buildSite(project: KelikProject, files: FileProvider): PublishResult {
  const pageEntries =
    project.pages.length > 0
      ? project.pages
      : [{ file: project.entry, path: project.entry.replace(/\.kelik$/i, ".html"), label: "Home" }];

  const outFiles: Record<string, string> = {};
  const pages: PageBuild[] = [];
  const problems: PlainDiagnostic[] = [];
  let totalBytes = 0;
  let claimsPassed = 0;
  let claimsTotal = 0;

  for (const entry of pageEntries) {
    const compiled = compilePage(project, files, entry.file, entry.path);
    const pageProblems = compiled.diagnostics.filter((d) => d.severity === "error");
    let passed = 0;
    let total = 0;
    let ok = !compiled.hasErrors && compiled.html !== null;

    if (ok && compiled.html !== null) {
      const report = verifyDocument(compiled.html);
      total = report.claims.length;
      passed = report.claims.filter((c) => c.ok).length;
      if (!report.ok) {
        ok = false;
        const failed = report.claims.filter((c) => !c.ok);
        for (const claim of failed) {
          pageProblems.push({
            code: "KE-VERIFY",
            severity: "error",
            plain: "The safety check stopped this publish because the page did not pass its proof check. Your live site is unchanged.",
            technical: `Verify claim "${claim.name}" failed: ${claim.detail}`,
            file: entry.file,
          });
        }
      }
    }

    if (ok && compiled.html !== null) {
      outFiles[entry.path] = compiled.html;
      totalBytes += compiled.bytes;
    } else {
      problems.push(...pageProblems);
    }
    claimsPassed += passed;
    claimsTotal += total;
    pages.push({
      file: entry.file,
      path: entry.path,
      ok,
      bytes: compiled.bytes,
      claimsPassed: passed,
      claimsTotal: total,
      diagnostics: compiled.diagnostics,
    });
  }

  const ok = pages.every((p) => p.ok);
  return {
    ok,
    files: ok ? outFiles : {},
    pages,
    problems,
    totalBytes: ok ? totalBytes : 0,
    claimsPassed,
    claimsTotal,
  };
}
