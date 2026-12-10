#!/usr/bin/env node
/**
 * Kelik command-line interface.
 *
 *   kelik compile <input.kelik> [-o output.html] [--target canvas|html] [--json]
 *   kelik check <input.kelik> [--json]
 *   kelik build [dir]
 *   kelik ast <input.kelik>
 *   kelik grammar
 *   kelik migrate <input.kelik>
 *   kelik bench [files...] [--json]
 *   kelik --version | --help
 *
 * Exit codes: 0 success (warnings allowed), 1 compile/read errors,
 * 2 usage errors (unknown command or flag).
 *
 * Machine-readable modes (--json, ast, grammar) exist so AI agents
 * and tools can drive the compiler without parsing human output.
 * Compilation is deterministic: same input -> byte-identical output.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { compile, type CompileResult } from "./compiler.js";
import { formatDiagnostics, hasErrors, type Diagnostic } from "./diagnostics.js";
import { loadProject } from "./project.js";
import { createRegistry, type KelikPlugin } from "./plugins.js";
import { buildGrammarJson, COMPILER_VERSION, SPEC_VERSION } from "./grammar.js";
import { runBench, type BenchResult } from "./bench.js";
import { parse } from "./parser.js";
import { verifyDocument } from "./verify.js";
import { explain, renderExplainText } from "./explain.js";
import { voiceToKelik, voiceHelpText } from "./voice.js";
import { AVAILABLE_LANGS, isSupportedLang } from "./i18n/index.js";

const VERSION = `kelik ${COMPILER_VERSION}`;

const USAGE = `Usage:
  kelik compile <input.kelik> [-o output.html] [--target html|canvas] [--edit] [--lang en|ur] [--json]
                                                   Compile one file (default target: html)
  kelik check <input.kelik> [--target html|canvas] [--edit] [--lang en|ur] [--json]
                                                   Check a file without writing output
  kelik explain <input.kelik> [--target html|canvas] [--lang en|ur] [--json]
                                                   Plain-English walkthrough of a page
  kelik verify <file.html> [--json]              Verify an emitted file against its proof record
  kelik build [dir]                               Build a project (kelik.json, default: current directory)
  kelik ast <input.kelik>                        Print the AST as JSON
  kelik grammar                                   Print grammar.json (machine-readable language definition)
  kelik migrate <input.kelik>                    Report the spec version a file targets
  kelik bench [files...] [--json]                 Benchmark compilation (default: examples/*.kelik)
  kelik voice --transcript <file|-> [-o page.kelik] [--stdout] [--json]
                                                   Turn spoken-style commands into Kelik source (kelik voice --help)
  kelik --version                                 Print the version
  kelik --help                                    Print this help

Targets (selection: --target flag, then HEAD TARGET, then the default):
  html     Lightweight semantic HTML/CSS (default since spec 2.0)
  canvas   Minimal shell + <canvas>; the page is drawn by generated JavaScript,
           with a semantic mirror and a built-in Reader view

Edit mode (spec 2.1): --edit (or HEAD EDIT TRUE) emits an editable canvas
page — click any text to edit it in place, then Save downloads the updated
.kelik source. Default output name is <name>.edit.html. Editing is a
canvas feature, so edit mode selects the canvas target (a note is printed
when it overrides TARGET "html" or --target html).

Explain (spec 2.2): kelik explain prints a plain-English walkthrough —
page summary, structure, heading outline, forms, links, style with
contrast ratios, accessibility/SEO checks, and concrete suggestions
with the Kelik snippet that fixes each one. --json emits the same
report as structured JSON. A file with errors still gets a
walkthrough (exit 0 when a PAGE could be read).

Languages (spec 2.2): --lang <code> localises diagnostics and explain
headings on check/compile/explain. Available: en (complete, default),
ur (stub: headings + common diagnostics; untranslated messages fall
back to English and are marked fallback in JSON).

Voice (spec 2.3): kelik voice reads a spoken-style command transcript
(--transcript <file|-> for stdin, or a positional file) and writes
Kelik source with a deterministic rule-based parser — no AI, works
offline. Exit 0 = every command understood and the generated source
checks clean; 1 = partial success (skipped lines reported, source
still written) or the generated source failed check; 2 = usage error.
kelik voice --help lists every understood command. Real microphone
listening happens in Kelik Studio (browser Web Speech API), which
feeds transcripts to this same parser — see docs/VOICE.md.`;

type Target = "canvas" | "html";

function parseTarget(value: string): Target | null {
  return value === "canvas" || value === "html" ? value : null;
}

function printUsage(stream: "stdout" | "stderr"): void {
  const text = `${USAGE}\n`;
  if (stream === "stdout") process.stdout.write(text);
  else process.stderr.write(text);
}

function usageError(message: string): number {
  process.stderr.write(`Error: ${message}\n`);
  printUsage("stderr");
  return 2;
}

/* ------------------------------------------------------------------ */
/* Diagnostics as JSON                                                 */
/* ------------------------------------------------------------------ */

function diagnosticJson(d: Diagnostic): Record<string, unknown> {
  const out: Record<string, unknown> = {
    severity: d.severity,
    code: d.code,
    message: d.message,
    line: d.span.line,
    column: d.span.column,
    endLine: d.span.endLine,
    endColumn: d.span.endColumn,
  };
  if (d.fix) out.fix = d.fix;
  // Localised diagnostics (spec 2.2) carry lang/fallback additively;
  // English output has neither field, exactly as in 2.1.
  if (d.lang !== undefined) {
    out.lang = d.lang;
    out.fallback = d.fallback ?? false;
  }
  return out;
}

/**
 * Parse a --lang value. Returns the locale, or null after printing
 * a usage error (caller returns exit code 2).
 */
function parseLang(value: string | undefined): string | null {
  if (value === undefined) {
    usageError(`--lang needs a value (available: ${AVAILABLE_LANGS.join(", ")})`);
    return null;
  }
  if (!isSupportedLang(value)) {
    usageError(`unknown language: ${value} (available: ${AVAILABLE_LANGS.join(", ")})`);
    return null;
  }
  return value;
}

function diagnosticsJson(diagnostics: Diagnostic[]): string {
  return JSON.stringify(diagnostics.map(diagnosticJson), null, 2);
}

/* ------------------------------------------------------------------ */
/* Plugin loading                                                      */
/* ------------------------------------------------------------------ */

interface PluginLoad {
  plugins: KelikPlugin[];
  /** Project default budget in bytes from kelik.json, if set. */
  budget: number | null;
  error: string | null;
}

async function importPluginFile(filePath: string): Promise<KelikPlugin[]> {
  const mod = (await import(pathToFileURL(filePath).href)) as Record<string, unknown>;
  const candidate = mod.default ?? mod.plugin;
  if (candidate === undefined || candidate === null) {
    throw new Error('must export a plugin (default export or named "plugin" export)');
  }
  const list = Array.isArray(candidate) ? candidate : [candidate];
  for (const item of list) {
    if (item === null || typeof item !== "object") {
      throw new Error("plugin export must be a plugin object or an array of them");
    }
  }
  return list as KelikPlugin[];
}

/**
 * Load plugins declared by the nearest kelik.json: the input file's
 * directory first, then the current working directory.
 */
async function loadPluginsFor(filePath?: string): Promise<PluginLoad> {
  const dirs: string[] = [];
  if (filePath) dirs.push(path.dirname(path.resolve(filePath)));
  dirs.push(process.cwd());

  for (const dir of [...new Set(dirs)]) {
    if (!existsSync(path.join(dir, "kelik.json"))) continue;
    const { project, diagnostics } = loadProject(dir);
    if (hasErrors(diagnostics)) {
      return {
        plugins: [],
        budget: null,
        error: formatDiagnostics(diagnostics, "", path.join(dir, "kelik.json")),
      };
    }
    const plugins: KelikPlugin[] = [];
    for (const pluginPath of project.plugins) {
      const absolute = path.resolve(dir, pluginPath);
      try {
        plugins.push(...(await importPluginFile(absolute)));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { plugins: [], budget: null, error: `cannot load plugin ${pluginPath}: ${message}` };
      }
    }
    return { plugins, budget: project.budget, error: null };
  }
  return { plugins: [], budget: null, error: null };
}

async function loadProjectPlugins(dir: string, pluginPaths: string[]): Promise<PluginLoad> {
  const plugins: KelikPlugin[] = [];
  for (const pluginPath of pluginPaths) {
    const absolute = path.resolve(dir, pluginPath);
    try {
      plugins.push(...(await importPluginFile(absolute)));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { plugins: [], budget: null, error: `cannot load plugin ${pluginPath}: ${message}` };
    }
  }
  return { plugins, budget: null, error: null };
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

interface ReadResult {
  source: string | null;
  exitCode: number;
}

function readInput(input: string): ReadResult {
  try {
    return { source: readFileSync(input, "utf8"), exitCode: 0 };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      process.stderr.write(`Error: file not found: ${input}\n`);
    } else {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(`Error: cannot read ${input}: ${message}\n`);
    }
    return { source: null, exitCode: 1 };
  }
}

function runCompile(
  source: string,
  target: Target | undefined,
  plugins: KelikPlugin[],
  defaultBudget?: number | null,
  edit?: boolean,
  sourceName?: string,
  lang?: string,
): CompileResult | null {
  try {
    return compile(source, { target, plugins, defaultBudget, edit, sourceName, lang });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: compiler failed: ${message}\n`);
    return null;
  }
}

function printDiagnosticsHuman(
  diagnostics: Diagnostic[],
  source: string,
  fileName: string,
): void {
  if (diagnostics.length > 0) {
    process.stderr.write(`${formatDiagnostics(diagnostics, source, fileName)}\n`);
  }
}

function writeOutput(output: string, html: string): boolean {
  try {
    const parent = path.dirname(path.resolve(output));
    mkdirSync(parent, { recursive: true });
    writeFileSync(output, html, "utf8");
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: cannot write ${output}: ${message}\n`);
    return false;
  }
}

/** "page.kelik" -> "page.html"; "page" -> "page.html". */
function htmlName(input: string): string {
  const base = path.basename(input);
  const ext = path.extname(base);
  return `${ext ? base.slice(0, -ext.length) : base}.html`;
}

/** Edit-mode default output: "page.kelik" -> "page.edit.html" (spec 2.1). */
function editHtmlName(input: string): string {
  const base = path.basename(input);
  const ext = path.extname(base);
  return `${ext ? base.slice(0, -ext.length) : base}.edit.html`;
}

/* ------------------------------------------------------------------ */
/* compile                                                             */
/* ------------------------------------------------------------------ */

async function commandCompile(args: string[]): Promise<number> {
  let input: string | null = null;
  let output: string | null = null;
  let target: Target | undefined;
  let json = false;
  let edit: boolean | undefined;
  let lang: string | undefined;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (arg === "--json") {
      json = true;
    } else if (arg === "--edit") {
      edit = true;
    } else if (arg === "--lang") {
      const parsed = parseLang(args[i + 1]);
      if (parsed === null) return 2;
      lang = parsed;
      i += 1;
    } else if (arg.startsWith("--lang=")) {
      const parsed = parseLang(arg.slice("--lang=".length));
      if (parsed === null) return 2;
      lang = parsed;
    } else if (arg === "--target") {
      const value = args[i + 1];
      if (value === undefined) return usageError("--target needs a value (canvas or html)");
      const parsed = parseTarget(value);
      if (parsed === null) return usageError(`invalid target: ${value} (expected canvas or html)`);
      target = parsed;
      i += 1;
    } else if (arg.startsWith("--target=")) {
      const value = arg.slice("--target=".length);
      const parsed = parseTarget(value);
      if (parsed === null) return usageError(`invalid target: ${value} (expected canvas or html)`);
      target = parsed;
    } else if (arg === "-o" || arg === "--output") {
      const value = args[i + 1];
      if (value === undefined) return usageError(`${arg} needs a value`);
      output = value;
      i += 1;
    } else if (arg.startsWith("--output=")) {
      output = arg.slice("--output=".length);
      if (!output) return usageError("--output needs a value");
    } else if (arg.startsWith("-")) {
      return usageError(`unknown flag: ${arg}`);
    } else if (input === null) {
      input = arg;
    } else {
      return usageError(`unexpected argument: ${arg}`);
    }
  }

  if (input === null) return usageError("compile needs an input file");

  const { source, exitCode } = readInput(input);
  if (source === null) return exitCode;

  const loaded = await loadPluginsFor(input);
  if (loaded.error) {
    process.stderr.write(`Error: ${loaded.error}\n`);
    return 1;
  }

  const result = runCompile(
    source,
    target,
    loaded.plugins,
    loaded.budget,
    edit,
    path.basename(input),
    lang,
  );
  if (result === null) return 1;

  const ok = !hasErrors(result.diagnostics) && result.html !== null;
  const destination = output ?? (result.edit ? editHtmlName(input) : htmlName(input));

  if (ok && result.html !== null) {
    if (!writeOutput(destination, result.html)) return 1;
  }

  if (json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          ok,
          target: result.target,
          edit: result.edit,
          editNote: result.editNote,
          output: ok ? destination : null,
          bytes: result.stats.bytes,
          gzipBytes: result.stats.gzipBytes,
          requests: result.stats.requests,
          budget: {
            limit: result.stats.budgetLimit,
            ok: result.stats.budgetOk,
            overBy:
              result.stats.budgetLimit === null
                ? null
                : Math.max(0, result.stats.bytes - result.stats.budgetLimit),
          },
          proofBytes: result.stats.proofBytes,
          proof: result.proof,
          parts: result.parts,
          diagnostics: result.diagnostics.map(diagnosticJson),
        },
        null,
        2,
      )}\n`,
    );
    return ok ? 0 : 1;
  }

  printDiagnosticsHuman(result.diagnostics, source, input);
  if (result.editNote) process.stdout.write(`Note: ${result.editNote}\n`);
  if (!ok) return 1;
  const budgetNote =
    result.stats.budgetLimit === null
      ? ""
      : `, budget ${result.stats.budgetLimit} bytes: OK (${result.bytes} used)`;
  process.stdout.write(
    `Compiled ${input} -> ${destination} (${result.bytes} bytes, ${result.target} target${result.edit ? ", edit mode" : ""}${budgetNote})\n`,
  );
  return 0;
}

/* ------------------------------------------------------------------ */
/* check                                                               */
/* ------------------------------------------------------------------ */

async function commandCheck(args: string[]): Promise<number> {
  let input: string | null = null;
  let json = false;
  let target: Target | undefined;
  let edit: boolean | undefined;
  let lang: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (arg === "--json") json = true;
    else if (arg === "--edit") edit = true;
    else if (arg === "--lang") {
      const parsed = parseLang(args[i + 1]);
      if (parsed === null) return 2;
      lang = parsed;
      i += 1;
    } else if (arg.startsWith("--lang=")) {
      const parsed = parseLang(arg.slice("--lang=".length));
      if (parsed === null) return 2;
      lang = parsed;
    } else if (arg === "--target") {
      const value = args[i + 1];
      if (value === undefined) return usageError("--target needs a value (canvas or html)");
      const parsed = parseTarget(value);
      if (parsed === null) return usageError(`invalid target: ${value} (expected canvas or html)`);
      target = parsed;
      i += 1;
    } else if (arg.startsWith("--target=")) {
      const parsed = parseTarget(arg.slice("--target=".length));
      if (parsed === null) return usageError(`invalid target: ${arg.slice("--target=".length)} (expected canvas or html)`);
      target = parsed;
    } else if (arg.startsWith("-")) return usageError(`unknown flag: ${arg}`);
    else if (input === null) input = arg;
    else return usageError(`unexpected argument: ${arg}`);
  }
  if (input === null) return usageError("check needs an input file");

  const { source, exitCode } = readInput(input);
  if (source === null) return exitCode;

  const loaded = await loadPluginsFor(input);
  if (loaded.error) {
    process.stderr.write(`Error: ${loaded.error}\n`);
    return 1;
  }

  // Check codegens internally so budget claims (KL3022/KL3023) are
  // measured against the real output for the chosen target (and,
  // with --edit or HEAD EDIT TRUE, against the edit-mode output).
  const result = runCompile(
    source,
    target,
    loaded.plugins,
    loaded.budget,
    edit,
    path.basename(input),
    lang,
  );
  if (result === null) return 1;

  if (json) {
    process.stdout.write(`${diagnosticsJson(result.diagnostics)}\n`);
    return hasErrors(result.diagnostics) ? 1 : 0;
  }
  if (result.editNote) process.stdout.write(`Note: ${result.editNote}\n`);

  if (result.diagnostics.length === 0) {
    process.stdout.write("No problems found.\n");
    return 0;
  }
  printDiagnosticsHuman(result.diagnostics, source, input);
  return hasErrors(result.diagnostics) ? 1 : 0;
}

/* ------------------------------------------------------------------ */
/* build                                                               */
/* ------------------------------------------------------------------ */

async function commandBuild(args: string[]): Promise<number> {
  if (args.length > 1 || (args[0]?.startsWith("-") ?? false)) {
    return usageError("build takes at most one directory");
  }
  const dir = args[0] ?? ".";

  const { project, diagnostics } = loadProject(dir);
  if (diagnostics.length > 0) {
    let projectSource = "";
    try {
      projectSource = readFileSync(path.join(dir, "kelik.json"), "utf8");
    } catch {
      // Diagnostics still print without source context.
    }
    process.stderr.write(
      `${formatDiagnostics(diagnostics, projectSource, path.join(dir, "kelik.json"))}\n`,
    );
    if (hasErrors(diagnostics)) return 1;
  }

  const entryPath = path.join(dir, project.entry);
  const { source, exitCode } = readInput(entryPath);
  if (source === null) return exitCode;

  const loaded = await loadProjectPlugins(dir, project.plugins);
  if (loaded.error) {
    process.stderr.write(`Error: ${loaded.error}\n`);
    return 1;
  }

  const result = runCompile(
    source,
    project.target ?? undefined,
    loaded.plugins,
    project.budget,
    undefined,
    path.basename(project.entry),
  );
  if (result === null) return 1;

  printDiagnosticsHuman(result.diagnostics, source, entryPath);
  if (result.editNote) process.stdout.write(`Note: ${result.editNote}\n`);
  if (hasErrors(result.diagnostics) || result.html === null) return 1;

  const destination = path.join(
    dir,
    project.outDir,
    result.edit ? editHtmlName(project.entry) : htmlName(project.entry),
  );
  if (!writeOutput(destination, result.html)) return 1;
  process.stdout.write(
    `Compiled ${entryPath} -> ${destination} (${result.bytes} bytes, ${result.target} target${result.edit ? ", edit mode" : ""})\n`,
  );
  return 0;
}

/* ------------------------------------------------------------------ */
/* ast                                                                 */
/* ------------------------------------------------------------------ */

async function commandAst(args: string[]): Promise<number> {
  const input = args[0];
  if (input === undefined || args.length > 1 || input.startsWith("-")) {
    return usageError("ast needs exactly one input file");
  }

  const { source, exitCode } = readInput(input);
  if (source === null) return exitCode;

  const loaded = await loadPluginsFor(input);
  if (loaded.error) {
    process.stderr.write(`Error: ${loaded.error}\n`);
    return 1;
  }

  const result = runCompile(source, undefined, loaded.plugins);
  if (result === null) return 1;

  if (result.ast === null) {
    process.stderr.write(`${diagnosticsJson(result.diagnostics)}\n`);
    return 1;
  }
  process.stdout.write(`${JSON.stringify(result.ast, null, 2)}\n`);
  return hasErrors(result.diagnostics) ? 1 : 0;
}

/* ------------------------------------------------------------------ */
/* grammar                                                             */
/* ------------------------------------------------------------------ */

async function commandGrammar(args: string[]): Promise<number> {
  if (args.length > 0) return usageError("grammar takes no arguments");

  const loaded = await loadPluginsFor();
  if (loaded.error) {
    process.stderr.write(`Error: ${loaded.error}\n`);
    return 1;
  }

  const grammar = buildGrammarJson(createRegistry(loaded.plugins));
  process.stdout.write(`${JSON.stringify(grammar, null, 2)}\n`);
  return 0;
}

/* ------------------------------------------------------------------ */
/* migrate                                                             */
/* ------------------------------------------------------------------ */

async function commandMigrate(args: string[]): Promise<number> {
  const input = args[0];
  if (input === undefined || args.length > 1 || input.startsWith("-")) {
    return usageError("migrate needs exactly one input file");
  }

  const { source, exitCode } = readInput(input);
  if (source === null) return exitCode;

  const loaded = await loadPluginsFor(input);
  if (loaded.error) {
    process.stderr.write(`Error: ${loaded.error}\n`);
    return 1;
  }

  let declared: string | null = null;
  try {
    const { ast } = parse(source, createRegistry(loaded.plugins));
    declared = ast?.declaredVersion ?? null;
    if (declared === null) {
      // Fallback: scan the leading comment lines for a
      // `// kelik: X.Y` header (the parser also surfaces this as
      // declaredVersion; the scan keeps migrate correct either way).
      for (const line of source.split(/\r?\n/, 5)) {
        const match = /^\s*\/\/\s*kelik:\s*([0-9]+\.[0-9]+)/.exec(line);
        if (match) {
          declared = match[1] as string;
          break;
        }
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: cannot parse ${input}: ${message}\n`);
    return 1;
  }

  // Whether the page pins its output target itself (spec 2.0 HEAD
  // TARGET). A 1.x file without one relied on the old canvas default.
  let hasTarget = false;
  try {
    const { ast } = parse(source, createRegistry(loaded.plugins));
    hasTarget = ast?.page?.head?.props.some((p) => p.name === "TARGET") ?? false;
  } catch {
    hasTarget = /^\s*TARGET\s+"/im.test(source);
  }
  const defaultChangeNote = hasTarget
    ? ""
    : `\nDefault target changed in spec 2.0: this file has no HEAD TARGET, so it now compiles to "html" (spec 1.x defaulted to "canvas"). It still compiles unchanged; add TARGET "canvas" to HEAD to keep the canvas output.\n`;

  if (declared === null) {
    process.stdout.write(`Spec version: undeclared (assumes current ${SPEC_VERSION})\n`);
    return 0;
  }
  if (declared === SPEC_VERSION) {
    process.stdout.write(
      `Spec version: ${declared} (current); no migration needed.\n`,
    );
    return 0;
  }
  // Minor versions are additive (SPEC §12): a file targeting an
  // older minor of the same major compiles unchanged.
  const [declMajor, declMinor] = declared.split(".").map(Number);
  const [curMajor, curMinor] = SPEC_VERSION.split(".").map(Number);
  if (declMajor === curMajor && (declMinor ?? 0) <= (curMinor ?? 0)) {
    process.stdout.write(
      `Spec version: ${declared} (compiler implements ${SPEC_VERSION}); compatible, no migration needed.\n`,
    );
    return 0;
  }
  if (declMajor === curMajor) {
    process.stdout.write(
      `Spec version: ${declared} is newer than compiler ${SPEC_VERSION}; some ${declared} features may be unsupported.\n`,
    );
    return 0;
  }
  if ((declMajor ?? 0) >= 1 && (declMajor ?? 0) < (curMajor ?? 0)) {
    // The breaking changes are rendering defaults only (§12): the
    // 2.0 default output target and the 3.0 full-bleed bands with
    // an 860px content column. Older programs still compile, so
    // migration is a report, not a rewrite.
    const layoutNote = `\nLayout changed in spec 3.0: BACKGROUND bands (HEADER/SECTION/FOOTER) now span the full viewport width with content in an 860px column. It still compiles unchanged; nest a band in a DIV for the old inset look, or set STYLE WIDTH (480–1600px) to change the column.\n`;
    process.stdout.write(
      `Spec version: ${declared} (compiler implements ${SPEC_VERSION}); compatible — ${declMajor}.x files still compile under ${SPEC_VERSION}.${declMajor === 1 ? defaultChangeNote : ""}${layoutNote}`,
    );
    return 0;
  }
  process.stdout.write(
    `Migration from ${declared} to ${SPEC_VERSION} is not yet supported; file targets spec ${declared}.\n`,
  );
  return 1;
}

/* ------------------------------------------------------------------ */
/* bench                                                               */
/* ------------------------------------------------------------------ */

async function commandBench(args: string[]): Promise<number> {
  let json = false;
  const files: string[] = [];
  for (const arg of args) {
    if (arg === "--json") json = true;
    else if (arg.startsWith("-")) return usageError(`unknown flag: ${arg}`);
    else files.push(arg);
  }

  let targets = files;
  if (targets.length === 0) {
    const examplesDir = path.join(process.cwd(), "examples");
    try {
      targets = readdirSync(examplesDir)
        .filter((name) => name.endsWith(".kelik"))
        .sort()
        .map((name) => path.join("examples", name));
    } catch {
      targets = [];
    }
    if (targets.length === 0) {
      process.stderr.write(
        "Error: no files to benchmark (pass files, or run where examples/*.kelik exists)\n",
      );
      return 1;
    }
  }

  const entries: { name: string; source: string }[] = [];
  for (const file of targets) {
    const { source, exitCode } = readInput(file);
    if (source === null) return exitCode;
    entries.push({ name: path.basename(file), source });
  }

  const loaded = await loadPluginsFor(targets[0]);
  if (loaded.error) {
    process.stderr.write(`Error: ${loaded.error}\n`);
    return 1;
  }

  const results: BenchResult[] = runBench(entries, {
    plugins: loaded.plugins,
    defaultBudget: loaded.budget,
  });

  if (json) {
    process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
    return 0;
  }

  const budgetCell = (r: BenchResult): string => {
    if (r.budget === null) return "-";
    return r.budgetOk
      ? `${r.budget} OK (${r.budgetUsedPct}%)`
      : `${r.budget} OVER +${r.budgetOverBy}`;
  };
  const header = ["File", "Bytes", "Gzip", "Requests", "Budget", "Compile ms", "Errors", "Warnings"];
  const rows: string[][] = results.map((r: BenchResult) => [
    r.name,
    String(r.bytes),
    String(r.gzipBytes),
    String(r.requests),
    budgetCell(r),
    r.compileMs.toFixed(2),
    String(r.errors),
    String(r.warnings),
  ]);
  const widths = header.map((h, i) =>
    Math.max(h.length, ...rows.map((row) => (row[i] as string).length)),
  );
  const formatRow = (row: string[]): string =>
    row.map((cell, i) => cell.padEnd(widths[i] as number)).join("  ");
  process.stdout.write(`${formatRow(header)}\n`);
  for (const row of rows) process.stdout.write(`${formatRow(row)}\n`);
  return 0;
}

/* ------------------------------------------------------------------ */
/* verify                                                              */
/* ------------------------------------------------------------------ */

async function commandVerify(args: string[]): Promise<number> {
  let input: string | null = null;
  let json = false;
  for (const arg of args) {
    if (arg === "--json") json = true;
    else if (arg.startsWith("-")) return usageError(`unknown flag: ${arg}`);
    else if (input === null) input = arg;
    else return usageError(`unexpected argument: ${arg}`);
  }
  if (input === null) return usageError("verify needs an HTML file");

  const { source, exitCode } = readInput(input);
  if (source === null) return exitCode;

  const report = verifyDocument(source);

  if (json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          ok: report.ok,
          file: input,
          target: report.target,
          bytes: report.bytes,
          claims: report.claims.map((claim) => ({
            name: claim.name,
            ok: claim.ok,
            detail: claim.detail,
            ...(claim.expected !== undefined ? { expected: claim.expected } : {}),
            ...(claim.actual !== undefined ? { actual: claim.actual } : {}),
          })),
          proof: report.proof,
        },
        null,
        2,
      )}\n`,
    );
    return report.ok ? 0 : 1;
  }

  for (const claim of report.claims) {
    process.stdout.write(`${claim.ok ? "PASS" : "FAIL"} ${claim.name}: ${claim.detail}\n`);
  }
  process.stdout.write(
    report.ok
      ? `Verified ${input}: all proof claims hold (${report.bytes} bytes, ${report.target} target)\n`
      : `Verification FAILED for ${input}: ${report.claims.filter((c) => !c.ok).length} claim(s) failed\n`,
  );
  return report.ok ? 0 : 1;
}

/* ------------------------------------------------------------------ */
/* explain (spec 2.2)                                                  */
/* ------------------------------------------------------------------ */

async function commandExplain(args: string[]): Promise<number> {
  let input: string | null = null;
  let json = false;
  let target: Target | undefined;
  let lang: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (arg === "--json") json = true;
    else if (arg === "--lang") {
      const parsed = parseLang(args[i + 1]);
      if (parsed === null) return 2;
      lang = parsed;
      i += 1;
    } else if (arg.startsWith("--lang=")) {
      const parsed = parseLang(arg.slice("--lang=".length));
      if (parsed === null) return 2;
      lang = parsed;
    } else if (arg === "--target") {
      const value = args[i + 1];
      if (value === undefined) return usageError("--target needs a value (canvas or html)");
      const parsed = parseTarget(value);
      if (parsed === null) return usageError(`invalid target: ${value} (expected canvas or html)`);
      target = parsed;
      i += 1;
    } else if (arg.startsWith("--target=")) {
      const parsed = parseTarget(arg.slice("--target=".length));
      if (parsed === null) return usageError(`invalid target: ${arg.slice("--target=".length)} (expected canvas or html)`);
      target = parsed;
    } else if (arg.startsWith("-")) return usageError(`unknown flag: ${arg}`);
    else if (input === null) input = arg;
    else return usageError(`unexpected argument: ${arg}`);
  }
  if (input === null) return usageError("explain needs an input file");

  const { source, exitCode } = readInput(input);
  if (source === null) return exitCode;

  const loaded = await loadPluginsFor(input);
  if (loaded.error) {
    process.stderr.write(`Error: ${loaded.error}\n`);
    return 1;
  }

  let report;
  try {
    report = explain(source, {
      file: input,
      lang,
      target,
      plugins: loaded.plugins,
      defaultBudget: loaded.budget,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: explain failed: ${message}\n`);
    return 1;
  }

  if (json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(renderExplainText(report));
  }
  // Explain is best-effort (spec 2.2): a walkthrough was produced
  // whenever a PAGE could be read, even if the page has errors.
  // Exit 1 only when there was no page to walk through.
  const noPage = report.suggestions.some((s) => s.id === "fix-errors");
  return noPage ? 1 : 0;
}

/* ------------------------------------------------------------------ */
/* voice (spec 2.3)                                                    */
/* ------------------------------------------------------------------ */

function defaultReadStdin(): string {
  return readFileSync(0, "utf8");
}

/** "My Bakery" -> "my-bakery.kelik" (the default voice output name). */
function voiceOutputName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "page"}.kelik`;
}

/**
 * `kelik voice` — transcript → Kelik source (spec 2.3, §13.3).
 * `readStdin` is injectable for tests; the CLI passes the real one.
 */
export async function commandVoice(
  args: string[],
  readStdin: () => string = defaultReadStdin,
): Promise<number> {
  let transcriptFile: string | null = null;
  let output: string | null = null;
  let toStdout = false;
  let json = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(`${voiceHelpText()}\n`);
      return 0;
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--stdout") {
      toStdout = true;
    } else if (arg === "--transcript") {
      const value = args[i + 1];
      if (value === undefined) return usageError("--transcript needs a value (a file path, or - for stdin)");
      transcriptFile = value;
      i += 1;
    } else if (arg.startsWith("--transcript=")) {
      transcriptFile = arg.slice("--transcript=".length);
      if (!transcriptFile) return usageError("--transcript needs a value (a file path, or - for stdin)");
    } else if (arg === "-o" || arg === "--output") {
      const value = args[i + 1];
      if (value === undefined) return usageError(`${arg} needs a value`);
      output = value;
      i += 1;
    } else if (arg.startsWith("--output=")) {
      output = arg.slice("--output=".length);
      if (!output) return usageError("--output needs a value");
    } else if (arg === "-") {
      transcriptFile = "-";
    } else if (arg.startsWith("-")) {
      return usageError(`unknown flag: ${arg}`);
    } else if (transcriptFile === null) {
      transcriptFile = arg;
    } else {
      return usageError(`unexpected argument: ${arg}`);
    }
  }

  let transcript: string;
  if (transcriptFile === null || transcriptFile === "-") {
    try {
      transcript = readStdin();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(`Error: cannot read transcript from stdin: ${message}\n`);
      return 1;
    }
  } else {
    const { source, exitCode } = readInput(transcriptFile);
    if (source === null) return exitCode;
    transcript = source;
  }

  const result = voiceToKelik(transcript);
  const checkDiagnostics = result.diagnostics.filter((d) => d.code.startsWith("KL"));
  const checkOk = !hasErrors(checkDiagnostics);

  // Output routing: --stdout prints the source; --json prints the
  // report (source inside) and writes a file only with -o; plain
  // mode writes <title-slug>.kelik (or -o) and prints a summary.
  let destination: string | null = null;
  if (!toStdout && (!json || output !== null)) {
    destination = output ?? voiceOutputName(result.title);
    if (!writeOutput(destination, result.source)) return 1;
  }

  if (json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          ok: result.ok,
          partial: result.partial,
          output: destination,
          title: result.title,
          commands: result.commands,
          source: result.source,
          diagnostics: result.diagnostics.map(diagnosticJson),
          skipped: result.skipped,
          check: {
            ok: checkOk,
            diagnostics: checkDiagnostics.map(diagnosticJson),
          },
        },
        null,
        2,
      )}\n`,
    );
    return result.ok ? 0 : 1;
  }

  if (toStdout) {
    process.stdout.write(result.source);
  }
  for (const skipped of result.skipped) {
    process.stderr.write(
      `Skipped line ${skipped.line}: "${skipped.text}" — ${skipped.reason}` +
        (skipped.suggestion ? `. Closest understood command: "${skipped.suggestion}"` : "") +
        `\n`,
    );
  }
  for (const diagnostic of result.diagnostics) {
    if (diagnostic.code === "KV1003") {
      process.stderr.write(`Note: ${diagnostic.message}\n`);
    } else if (diagnostic.code.startsWith("KL")) {
      process.stderr.write(`${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}\n`);
    }
  }
  if (!checkOk) {
    process.stderr.write("Error: the generated source failed check (this is a voice-parser bug — please report the transcript).\n");
    return 1;
  }
  const where = toStdout ? "stdout" : (destination as string);
  process.stderr.write(
    result.partial
      ? `Voice: ${result.commands} command(s) understood, ${result.skipped.length} skipped — wrote ${where} (partial success; generated source checks clean)\n`
      : `Voice: ${result.commands} command(s) understood — wrote ${where} (generated source checks clean)\n`,
  );
  return result.ok ? 0 : 1;
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

export async function main(argv: string[]): Promise<number> {
  const [command, ...args] = argv;

  if (command === undefined || command === "--help" || command === "-h" || command === "help") {
    printUsage("stdout");
    return 0;
  }
  if (command === "--version" || command === "-v" || command === "version") {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  switch (command) {
    case "compile":
      return commandCompile(args);
    case "check":
      return commandCheck(args);
    case "explain":
      return commandExplain(args);
    case "verify":
      return commandVerify(args);
    case "build":
      return commandBuild(args);
    case "ast":
      return commandAst(args);
    case "grammar":
      return commandGrammar(args);
    case "migrate":
      return commandMigrate(args);
    case "bench":
      return commandBench(args);
    case "voice":
      return commandVoice(args);
    default:
      return usageError(`unknown command: ${command}`);
  }
}

const invokedPath = process.argv[1];
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(`Error: ${message}\n`);
      process.exitCode = 1;
    },
  );
}
