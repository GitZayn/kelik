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
 *   kelik fmt <files...> [--check] [--json]
 *   kelik lsp
 *   kelik add <name> | kelik registry list|search | kelik new <template>
 *   kelik --version | --help
 *
 * Exit codes: 0 success (warnings allowed), 1 compile/read errors,
 * 2 usage errors (unknown command or flag).
 *
 * Machine-readable modes (--json, ast, grammar) exist so AI agents
 * and tools can drive the compiler without parsing human output.
 * Compilation is deterministic: same input -> byte-identical output.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { chmodSync } from "node:fs";
import { createInterface } from "node:readline";
import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";
import path, { join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compile } from "./compiler.js";
import { collectBindings } from "./live/model.js";
import { createLiveServer } from "./live/serve.js";
import { fetchLiveRows, seedLocalTable } from "./live/write.js";
import { emptyManifest, parseManifest, typicalBytesFor } from "./assets/manifest.js";
import { processAssets, writeManifest } from "./assets/pipeline.js";
import { a11yReport } from "./a11y.js";
import { getProp, walkBody } from "./ast.js";
import { formatDiagnostics, hasErrors } from "./diagnostics.js";
import { loadProject, projectDataRepos, writeProjectData, writeProjectSql, writeProjectSupabase, } from "./project.js";
import { generateMigration, generateSeedSql as generateSupabaseSeedSql, stripeWebhookSnippet } from "./data/supabase/sql.js";
import { apiDoc, edgeFunctionScaffold } from "./data/supabase/functions.js";
import { generateSeedSql, generateSqlSchema } from "./data/sql/sqlgen.js";
import { generateSqlApiFiles } from "./data/sql/api-template.js";
import { generateAdminSource } from "./builder/admin.js";
import { defaultLayoutName, expandProgram } from "./expand.js";
import { GitHubClient, GitHubError, splitRepo, writeTableFile } from "./data/github.js";
import { countSealedPending, countUnsealed, emptyTableFile, extractDataSchema, extractApis, extractFunctions, extractSchedules, extractTriggers, isAesGcmValue, isSupabaseSecretKey, isValidSealKey, parseTableFile, parseTableFileDetailed, schemaFileJson, schemaSealKey, schemaVerifier, seedRecords, tableFileJson, tableSchemaHash, tableSchemaObject, validateRecordValues, visibleRecords, } from "./data/schema.js";
import { checkVerifier, decryptFieldAny, deriveDataKeys, deriveSealPublicKey, generateSealKeypair, makeVerifier, passwordPolicyError, rotateRecordKeys, unsealRecord, } from "./data/crypto.js";
import { formatDiagnosticsWithDiffs } from "./diff.js";
import { legacyPagePath, legacyRedirectHtml, pageOutputPath } from "./urls.js";
import { installComponent, loadInstalledComponents, resolveRegistry, searchRegistry, RegistryError, } from "./registry.js";
import { listTemplates, scaffoldTemplate, TemplateError } from "./templates.js";
import { scaffoldExtension } from "./plugins-sdk/scaffold.js";
import { loadPackage, writeZip } from "./plugins-sdk/package.js";
import { FigmaError, figmaTokenFilePath } from "./figma/client.js";
import { importFigma, writeFigmaProject } from "./figma/import.js";
import { buildProject } from "./engine/project-io.js";
import { testExtension } from "./plugins-sdk/gauntlet.js";
import { permissionLines } from "./plugins-sdk/manifest.js";
import { checkFormatted, formatSource } from "./fmt.js";
import { getSealKeyPair, pendingSealKeySlot, promotePendingSealKeyPair, storeSealKeyPair } from "./data/secrets.js";
import { createRegistry } from "./plugins.js";
import { startBriefServer } from "./brief-builder/server.js";
import { buildToolManifest, deployProject, generateSite, qaProject, readProjectFiles, repairProject, validateBrief, writeProjectFiles, } from "./engine/index.js";
import { buildGrammarJson, COMPILER_VERSION, SPEC_VERSION } from "./grammar.js";
import { runBench } from "./bench.js";
import { parse, parseComponentFile, parseLayoutFile, parseStylesFile } from "./parser.js";
import { verifyDocument } from "./verify.js";
import { buildProofReport } from "./proof-report.js";
import { explain, renderExplainText } from "./explain.js";
import { voiceToKelik, voiceHelpText } from "./voice.js";
import { createServer } from "node:http";
import { spawn, execFile } from "node:child_process";
import { createRequire } from "node:module";
import { answerVoicePermission, conversationalReply, createVoiceSession, handleVoiceUtterance, isEverydayCommand, pendingPermissionCard, voiceInterfaceHtml } from "./agent/voice-interface.js";
import { mergeSettingsSave, normalizeSettings, redactSettings } from "./agent/settings.js";
import { localApiGuard, localTokenCookie, newLocalToken } from "./agent/local-api-guard.js";
import { settingsHtml } from "./agent/settings-page.js";
import { answerFromWeb, isKnowledgeQuestion } from "./agent/web-answer.js";
import { applyLearned, learnCorrection } from "./agent/learning.js";
import { listenOnce } from "./agent/listen.js";
import { speakOnce, listVoices } from "./agent/speak.js";
import { engineStatus, installWhisperEngine, transcribeWav, warmWhisperServer, whisperSpec } from "./agent/whisper.js";
import { predictKelikIntent } from "./agent/kelik-mini.js";
import { runKelikAgent, testModelApi } from "./agent/brain.js";
import { describeImage, parseAttachedImage } from "./agent/image-understanding.js";
import { generateImageForPrompt } from "./agent/image-generation.js";
import { AVAILABLE_LANGS, isSupportedLang } from "./i18n/index.js";
const VERSION = `kelik ${COMPILER_VERSION}`;
const USAGE = `Usage:
  kelik compile <input.kelik> [-o output.html] [--target html|canvas] [--edit] [--lang en|ur] [--assets kelik-assets.json] [--json]
                                                   Compile one file (default target: html)
  kelik check <input.kelik> [--target html|canvas] [--edit] [--lang en|ur] [--json]
                                                   Check a file without writing output
  kelik explain <input.kelik> [--target html|canvas] [--lang en|ur] [--json]
                                                   Plain-English walkthrough of a page
  kelik verify <file.html|dir> [--json] [--report[=proof-report.html]]  Verify emitted file(s) against their proof record(s); --report writes a shareable proof report page
  kelik a11y <input.kelik> [--json] [--strict]   Accessibility report: alt text, heading order, contrast, tap targets, landmarks, names (spec 3.7)
  kelik assets [dir|files...] [--out dir] [--manifest kelik-assets.json] [--widths 480,960,1440] [--quality 80] [--json]
                                                   Generate responsive image variants (webp + jpg) and the asset manifest (spec 3.7)
  kelik build [dir] [--target html|canvas] [--out dir] [--admin] [--proof-report]  Build a project (kelik.json pages, layouts, tokens; --admin also emits the site admin panel; --proof-report also emits proof-report.html)
  kelik editor [dir] [--port 4317]               Kelik Studio on localhost: create, edit and publish sites (default dir: current folder)
  kelik live serve [dir] [--port 4319]           Live-Data demo: build + serve the site with /api/live/:table so edits go live with no rebuild (spec 3.12)
  kelik ast <input.kelik>                        Print the AST as JSON
  kelik grammar                                   Print grammar.json (machine-readable language definition)
  kelik migrate <input.kelik>                    Report the spec version a file targets
  kelik bench [files...] [--json]                 Benchmark compilation (default: examples/*.kelik)
  kelik voice --transcript <file|-> [-o page.kelik] [--stdout] [--json]
                                                   Turn spoken-style commands into Kelik source (kelik voice --help)
  kelik voice-app [--port 4320] [--no-open]      Kelik Voice interface: tap the microphone, speak English, Kelik answers out loud and asks permission before using your PC
  kelik desktop                                  Kelik desktop app: the Kelik Voice interface in its own window (kelik desktop --help)
  kelik agent "<goal>" [--json]                 Real agent: your chosen model (Settings; Gemini/Groq free keys) sees the screen and uses mouse/keyboard step by step until done
  kelik model "<sentence>" [--json]              Kelik Mini, Kelik's own small model trained from scratch: understands English/Roman Urdu requests offline, free, no API key (kelik model --help)
  kelik db create [name] [--file page.kelik] [--json]
                                                   Create the private GitHub database repo for the page's DATA tables
  kelik db create --backend supabase [--url <project-url>] [--anon-key <key>] [--out dir] [--json]
                                                   Generate the Supabase migration (tables, RLS, realtime, RPCs) + setup guide
  kelik db create --backend mysql|postgres [--api-url <url>] [--target worker|vercel] [--out dir] [--json]
                                                   Generate the SQL schema + deployable API for your own MySQL/PostgreSQL (spec 3.8)
  kelik db user add <email> [--role owner] [--json]
                                                   Write a kelik_users insert (PBKDF2 hash) for the generated SQL API
  kelik admin --from page.kelik [--out admin.kelik] [--compile] [--json]
                                                   Generate an admin dashboard (Kelik source) from the page's DATA tables (spec 3.8)
  kelik db migrate [--file page.kelik] [--json]    Apply DATA schema changes to the database repo (records preserved)
  kelik db status [--file page.kelik] [--json]     Show database repo, table record counts and schema drift
  kelik db sealkey [--export | --import <base64> | --regen] [--force] [--json]
                                                   Show, back up, restore or rotate the owner seal key
  kelik db unseal [--json]                         Unseal sealed PR submissions and re-encrypt them with the password
  kelik db compact [--days N] [--force] [--json]   Remove deleted-record tombstones older than N days (default 30)
  kelik db rotate-password [--json]                Change the data password (re-encrypts every PRIVATE value)
  kelik brief [--port 4318] [--out <dir>]         Open the Create Website wizard (web form + photo upload) on localhost (spec 3.11)
  kelik brief validate <brief.json> [--json]      Validate an engine business brief (spec 3.6)
  kelik generate --brief <brief.json> --out <dir> [--force] [--json]
                                                   Generate a complete Kelik project from a brief
  kelik repair [dir] [--max-iterations N] [--dry-run] [--json]
                                                   Apply compiler machine fixes until the project compiles clean
  kelik qa [dir] [--out <qa-dir>] [--no-browser] [--json]
                                                   Deterministic QA: compile, proof, SEO, contrast, visual checks + screenshots
  kelik review [dir] [--json]                    Review a website built in ANY stack (React/Next, Vue, Angular, Svelte, HTML, PHP/WordPress, Python templates, Rails): mobile, contrast, forms, SEO, links, honesty flags
  kelik fix [dir] [--write] [--json]             Apply Kelik's safe fixes to that site (diff shown; --write saves; never invents prices/reviews)
  kelik proof [dir] [--json]                     Before/after proof: score, categories pass/fail, what still needs a human
  kelik deploy --target vercel|github-pages [dir] [--dry-run] [--json]
                                                   Build and deploy (Vercel CLI when available; GitHub Pages workflow otherwise)
  kelik add <name> [--registry <url>] [--dir <project>] [--json]
                                                   Install a registry component into components/ and record it in kelik.json (spec 3.10)
  kelik registry list [--registry <url>] [--json]  List registry components
  kelik registry search <term> [--registry <url>] [--json]
                                                   Search registry components by name, description or tag
  kelik new <template> [dir] [--force] [--json]    Scaffold a project from a template (business, restaurant, portfolio, landing)
  kelik new --list [--json]                        List the project templates
  kelik figma <file-url-or-key> [--token <t>] [--out <dir>] [--force] [--json]
                                                   Import a Figma design as a Kelik project (your own Figma token; spec 3.16, docs/FIGMA.md)
  kelik figma --save-token                         Save your Figma token to ~/.kelik/figma-token (prompted, mode 0600)
  kelik create-extension <name> [--dir <parent>] [--force] [--json]
                                                   Scaffold a community extension that passes kelik extension test (spec 3.15)
  kelik extension test [dir|zip] [--json]          Run the extension gauntlet: manifest, permission audit, compiled test page, proof, budgets, XSS fuzz (spec 3.15)
  kelik extension pack [dir] [--out <file.zip>] [--json]
                                                   Test and pack an extension folder into a distributable .zip (spec 3.15)
  kelik extension install <dir|zip> [--dir <project>] [--yes] [--json]
                                                   Install an extension after printing its permissions (--yes approves them; spec 3.15)
  kelik fmt <files...> [--check] [--json]         Rewrite .kelik files into canonical form (spec 3.10); --check exits 1 if unformatted; - formats stdin
  kelik lsp                                       Serve the Language Server Protocol over stdio for editors (spec 3.10; see docs/LSP.md)
  kelik tools                                     Print the MCP-style agent tool manifest (JSON)
  kelik mcp                                       Serve the Model Context Protocol over stdio for AI agents (spec 3.9; see docs/MCP.md)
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
feeds transcripts to this same parser — see docs/VOICE.md.

Kelik Data (spec 3.3): DATA tables live in a GitHub repository.
kelik db create makes the private repository, writes schema.json and
empty table files, and records the connection in kelik.json (no
secrets). It also creates the owner seal keypair: the public key is
published as sealKey in schema.json so PR submissions seal PRIVATE
fields to it; the private key is stored only in .kelik-secrets.json
in the project directory (gitignored, never committed). Back it up
with kelik db sealkey --export; kelik db unseal converts sealed
submissions to password encryption. The GitHub token comes from
KELIK_GITHUB_TOKEN, or an interactive prompt; it is never written to
disk. KELIK_GITHUB_API overrides the API base URL (used by tests).
KELIK_DATA_PASSWORD and KELIK_SEAL_KEY supply the unseal password /
seal private key non-interactively.

AI Website Generation Engine (spec 3.6): brief → generate → repair
→ qa → deploy. kelik brief validate checks a business brief JSON
(structured KB diagnostics). kelik generate turns it into a
complete multi-page Kelik project (layout, tokens, classes,
working form, LocalBusiness schema, sitemap/robots, TODO report
for missing facts — prices are never invented). kelik repair
applies the compiler's machine fixes until the project compiles
clean. kelik qa runs deterministic static + headless-browser
checks with screenshots at 1300px and 390px. kelik deploy builds
and publishes (Vercel CLI when installed — Kelik never handles
tokens — or a GitHub Pages workflow). kelik tools prints the
MCP-style manifest an AI agent uses to drive the loop. The
compiler stays deterministic: same brief → byte-identical site.
See docs/ENGINE.md.

Ecosystem (spec 3.10): kelik add installs reusable COMPONENTs
from a component registry into the project's components/
directory and records name+version in kelik.json; pages use
them with USE. The package ships a built-in registry (navbar,
hero, pricing, reviews, gallery, faq, contact-form, footer);
--registry <url> or a kelik.json "registry" URL points at a
remote index (https only, http for localhost). kelik new
scaffolds complete projects from templates (business,
restaurant, portfolio, landing) that compile and verify out
of the box. See docs/REGISTRY.md.

Developer experience (spec 3.10): kelik fmt rewrites sources
into canonical form (4-space indent, uppercase keywords, named
ENDs, grammar-table property order; comments preserved,
idempotent). kelik lsp serves the Language Server Protocol over
stdio — diagnostics with quick fixes, hover, completion and
formatting for editors (VS Code extension in editors/vscode).
Fixable diagnostics print a yours -> fixed snippet. See
docs/LSP.md.`;
function parseTarget(value) {
    return value === "canvas" || value === "html" ? value : null;
}
function printUsage(stream) {
    const text = `${USAGE}\n`;
    if (stream === "stdout")
        process.stdout.write(text);
    else
        process.stderr.write(text);
}
function usageError(message) {
    process.stderr.write(`Error: ${message}\n`);
    printUsage("stderr");
    return 2;
}
/* ------------------------------------------------------------------ */
/* Diagnostics as JSON                                                 */
/* ------------------------------------------------------------------ */
function diagnosticJson(d) {
    const out = {
        severity: d.severity,
        code: d.code,
        message: d.message,
        line: d.span.line,
        column: d.span.column,
        endLine: d.span.endLine,
        endColumn: d.span.endColumn,
    };
    if (d.fix)
        out.fix = d.fix;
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
function parseLang(value) {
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
function diagnosticsJson(diagnostics) {
    return JSON.stringify(diagnostics.map(diagnosticJson), null, 2);
}
async function importPluginFile(filePath) {
    const mod = (await import(pathToFileURL(filePath).href));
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
    return list;
}
/**
 * Load plugins declared by the nearest kelik.json: the input file's
 * directory first, then the current working directory.
 */
async function loadPluginsFor(filePath) {
    const dirs = [];
    if (filePath)
        dirs.push(path.dirname(path.resolve(filePath)));
    dirs.push(process.cwd());
    for (const dir of [...new Set(dirs)]) {
        if (!existsSync(path.join(dir, "kelik.json")))
            continue;
        const { project, diagnostics } = loadProject(dir);
        if (hasErrors(diagnostics)) {
            return {
                plugins: [],
                budget: null,
                requestBudget: null,
                dataRepos: {},
                project: null,
                dir: null,
                error: formatDiagnostics(diagnostics, "", path.join(dir, "kelik.json")),
            };
        }
        const plugins = [];
        for (const pluginPath of project.plugins) {
            const absolute = path.resolve(dir, pluginPath);
            try {
                plugins.push(...(await importPluginFile(absolute)));
            }
            catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                return { plugins: [], budget: null,
                    requestBudget: null, dataRepos: {}, project: null, dir: null, error: `cannot load plugin ${pluginPath}: ${message}` };
            }
        }
        return { plugins, budget: project.budget, requestBudget: project.requestBudget, dataRepos: projectDataRepos(project), project, dir, error: null };
    }
    return { plugins: [], budget: null,
        requestBudget: null, dataRepos: {}, project: null, dir: null, error: null };
}
async function loadProjectPlugins(dir, pluginPaths) {
    const plugins = [];
    for (const pluginPath of pluginPaths) {
        const absolute = path.resolve(dir, pluginPath);
        try {
            plugins.push(...(await importPluginFile(absolute)));
        }
        catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            return { plugins: [], budget: null,
                requestBudget: null, dataRepos: {}, project: null, dir: null, error: `cannot load plugin ${pluginPath}: ${message}` };
        }
    }
    return { plugins, budget: null,
        requestBudget: null, dataRepos: {}, project: null, dir: null, error: null };
}
function readInput(input) {
    try {
        return { source: readFileSync(input, "utf8"), exitCode: 0 };
    }
    catch (err) {
        const code = err.code;
        if (code === "ENOENT" || code === "ENOTDIR") {
            process.stderr.write(`Error: file not found: ${input}\n`);
        }
        else {
            const message = err instanceof Error ? err.message : String(err);
            process.stderr.write(`Error: cannot read ${input}: ${message}\n`);
        }
        return { source: null, exitCode: 1 };
    }
}
/**
 * Filesystem resolvers for spec-3.5 expansion: INCLUDE paths
 * resolve relative to the including file; LAYOUT names resolve
 * through kelik.json "layouts" with a layouts/<name>.kelik
 * fallback. Display names are project-relative paths.
 */
function expandOptionsFor(project, dir, sourceFile, pagePath) {
    const projectDir = dir ?? path.dirname(path.resolve(sourceFile));
    const readResolved = (absolute) => {
        try {
            const source = readFileSync(absolute, "utf8");
            const relative = path.relative(projectDir, absolute);
            return { source, file: relative.startsWith("..") ? absolute : relative };
        }
        catch {
            return null;
        }
    };
    return {
        resolveInclude: (includePath, fromFile) => {
            const base = fromFile
                ? path.dirname(path.resolve(projectDir, fromFile))
                : path.dirname(path.resolve(sourceFile));
            return readResolved(path.resolve(base, includePath));
        },
        resolveLayout: (name) => {
            const rel = project?.layouts[name] ?? path.join("layouts", `${name}.kelik`);
            return readResolved(path.resolve(projectDir, rel));
        },
        // Same header/footer on every page: the shared layout applies
        // automatically; LAYOUT "none" is the explicit hide.
        defaultLayout: defaultLayoutName(project?.layouts ?? {}, readResolved(path.resolve(projectDir, "layouts", "main.kelik")) !== null),
        tokens: project?.tokens ?? {},
        projectStyles: (() => {
            if (!project?.styles)
                return null;
            const resolved = readResolved(path.resolve(projectDir, project.styles));
            if (!resolved)
                return null;
            const parsed = parseStylesFile(resolved.source);
            if (parsed.styles) {
                for (const def of parsed.styles.classes) {
                    if (def.span.file === undefined)
                        def.span.file = resolved.file;
                    if (def.nameSpan.file === undefined)
                        def.nameSpan.file = resolved.file;
                }
            }
            return parsed.styles;
        })(),
        pages: (project?.pages ?? []).filter((p) => p.nav !== false),
        pagePath: pagePath ?? path.basename(sourceFile).replace(/\.kelik$/i, ".html"),
        web3formsKey: project?.forms?.web3formsKey,
        // Spec 3.10: installed registry components (kelik.json
        // "components") join every page's COMPONENT map.
        ...(project
            ? (() => {
                const installed = loadInstalledComponents(projectDir, project);
                return {
                    externalComponents: installed.components,
                    externalComponentDiagnostics: installed.diagnostics,
                };
            })()
            : {}),
    };
}
/** Authoritative known-page set for local-link checking (spec 3.10). */
function knownPagesFor(project, sourceFile, pagePath) {
    if (project === null || project.pages.length === 0)
        return undefined;
    const base = path.basename(sourceFile);
    const matched = project.pages.find((p) => path.basename(p.file) === base)?.path;
    return {
        paths: project.pages.map((p) => p.path),
        authoritative: true,
        currentPage: pagePath ?? matched ?? base.replace(/\.kelik$/i, ".html"),
    };
}
/**
 * Measure local file sizes under a project/input directory for the
 * speed budget (3.20): referenced local subresources count toward
 * BUDGET. Skips build output, dependencies and VCS internals.
 */
function scanAssetSizes(root, excludeRelDirs = []) {
    const sizes = {};
    const skip = new Set(["node_modules", ".git", "dist", ...excludeRelDirs]);
    const walk = (at, rel) => {
        let entries;
        try {
            entries = readdirSync(at, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            if (Object.keys(sizes).length >= 10000)
                return;
            const relPath = rel ? `${rel}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                if (!skip.has(entry.name) && !skip.has(relPath))
                    walk(path.join(at, entry.name), relPath);
            }
            else if (entry.isFile()) {
                try {
                    sizes[relPath] = statSync(path.join(at, entry.name)).size;
                }
                catch {
                    /* unreadable file: left unmeasured */
                }
            }
        }
    };
    walk(root, "");
    return sizes;
}
/** Static folders copied verbatim into build output (3.20: fonts/ included). */
const STATIC_FOLDERS = ["images", "assets", "fonts"];
function copyStaticFolders(dir, outDir) {
    for (const folder of STATIC_FOLDERS) {
        const from = path.join(dir, folder);
        if (!existsSync(from))
            continue;
        const copyTree = (srcDir, rel) => {
            for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
                const relPath = rel ? `${rel}/${entry.name}` : entry.name;
                if (entry.isDirectory())
                    copyTree(path.join(srcDir, entry.name), relPath);
                else if (entry.isFile()) {
                    const destination = path.join(outDir, folder, relPath);
                    mkdirSync(path.dirname(destination), { recursive: true });
                    writeFileSync(destination, readFileSync(path.join(srcDir, entry.name)));
                }
            }
        };
        copyTree(from, "");
    }
}
function runCompile(source, target, plugins, defaultBudget, edit, sourceName, lang, dataRepos, expand, assets, supabase, sql, defaultRequestBudget, knownPages, live, liveSnapshots, assetSizes) {
    try {
        return compile(source, { target, plugins, defaultBudget, defaultRequestBudget, knownPages, edit, sourceName, lang, dataRepos, expand, assets, supabase, sql, live, liveSnapshots, assetSizes });
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        process.stderr.write(`Error: compiler failed: ${message}\n`);
        return null;
    }
}
/**
 * Load an asset manifest (spec 3.6): an explicit --assets path
 * wins; otherwise kelik-assets.json beside the project/input.
 * Returns undefined when no manifest exists (assets are opt-in).
 */
function loadAssetManifest(explicitPath, searchDir) {
    const candidates = explicitPath
        ? [explicitPath]
        : searchDir
            ? [path.join(searchDir, "kelik-assets.json")]
            : [];
    for (const candidate of candidates) {
        let raw;
        try {
            raw = readFileSync(candidate, "utf8");
        }
        catch {
            if (explicitPath)
                return { error: `cannot read asset manifest ${candidate}` };
            continue;
        }
        const manifest = parseManifest(raw);
        if (manifest === null) {
            return { error: `asset manifest ${candidate} is malformed (run kelik assets to regenerate it)` };
        }
        return { manifest };
    }
    return {};
}
function printDiagnosticsHuman(diagnostics, source, fileName) {
    if (diagnostics.length > 0) {
        process.stderr.write(`${formatDiagnosticsWithDiffs(diagnostics, source, fileName)}\n`);
    }
}
function writeOutput(output, html) {
    try {
        const parent = path.dirname(path.resolve(output));
        mkdirSync(parent, { recursive: true });
        writeFileSync(output, html, "utf8");
        return true;
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        process.stderr.write(`Error: cannot write ${output}: ${message}\n`);
        return false;
    }
}
/** "page.kelik" -> "page.html"; "page" -> "page.html". */
function htmlName(input) {
    const base = path.basename(input);
    const ext = path.extname(base);
    return `${ext ? base.slice(0, -ext.length) : base}.html`;
}
/** Edit-mode default output: "page.kelik" -> "page.edit.html" (spec 2.1). */
function editHtmlName(input) {
    const base = path.basename(input);
    const ext = path.extname(base);
    return `${ext ? base.slice(0, -ext.length) : base}.edit.html`;
}
/* ------------------------------------------------------------------ */
/* compile                                                             */
/* ------------------------------------------------------------------ */
async function commandCompile(args) {
    let input = null;
    let output = null;
    let target;
    let json = false;
    let edit;
    let lang;
    let assetsPath;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json") {
            json = true;
        }
        else if (arg === "--edit") {
            edit = true;
        }
        else if (arg === "--lang") {
            const parsed = parseLang(args[i + 1]);
            if (parsed === null)
                return 2;
            lang = parsed;
            i += 1;
        }
        else if (arg.startsWith("--lang=")) {
            const parsed = parseLang(arg.slice("--lang=".length));
            if (parsed === null)
                return 2;
            lang = parsed;
        }
        else if (arg === "--target") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--target needs a value (canvas or html)");
            const parsed = parseTarget(value);
            if (parsed === null)
                return usageError(`invalid target: ${value} (expected canvas or html)`);
            target = parsed;
            i += 1;
        }
        else if (arg.startsWith("--target=")) {
            const value = arg.slice("--target=".length);
            const parsed = parseTarget(value);
            if (parsed === null)
                return usageError(`invalid target: ${value} (expected canvas or html)`);
            target = parsed;
        }
        else if (arg === "--assets") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--assets needs a manifest path");
            assetsPath = value;
            i += 1;
        }
        else if (arg.startsWith("--assets=")) {
            assetsPath = arg.slice("--assets=".length);
            if (!assetsPath)
                return usageError("--assets needs a manifest path");
        }
        else if (arg === "-o" || arg === "--output") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError(`${arg} needs a value`);
            output = value;
            i += 1;
        }
        else if (arg.startsWith("--output=")) {
            output = arg.slice("--output=".length);
            if (!output)
                return usageError("--output needs a value");
        }
        else if (arg.startsWith("-")) {
            return usageError(`unknown flag: ${arg}`);
        }
        else if (input === null) {
            input = arg;
        }
        else {
            return usageError(`unexpected argument: ${arg}`);
        }
    }
    if (input === null)
        return usageError("compile needs an input file");
    const { source, exitCode } = readInput(input);
    if (source === null)
        return exitCode;
    const loaded = await loadPluginsFor(input);
    if (loaded.error) {
        process.stderr.write(`Error: ${loaded.error}\n`);
        return 1;
    }
    const assetsLoaded = loadAssetManifest(assetsPath, loaded.dir ?? path.dirname(path.resolve(input)));
    if (assetsLoaded.error) {
        process.stderr.write(`Error: ${assetsLoaded.error}\n`);
        return 1;
    }
    const result = runCompile(source, target, loaded.plugins, loaded.budget, edit, path.basename(input), lang, loaded.dataRepos, expandOptionsFor(loaded.project, loaded.dir, input), assetsLoaded.manifest, loaded.project?.supabase ?? undefined, loaded.project?.sql ?? undefined, loaded.requestBudget, knownPagesFor(loaded.project, input), loaded.project?.live, undefined, scanAssetSizes(loaded.dir ?? path.dirname(path.resolve(input))));
    if (result === null)
        return 1;
    const ok = !hasErrors(result.diagnostics) && result.html !== null;
    const destination = output ?? (result.edit ? editHtmlName(input) : pageOutputPath(htmlName(input)));
    if (ok && result.html !== null) {
        if (!writeOutput(destination, result.html))
            return 1;
    }
    if (json) {
        process.stdout.write(`${JSON.stringify({
            ok,
            target: result.target,
            edit: result.edit,
            editNote: result.editNote,
            output: ok ? destination : null,
            bytes: result.stats.bytes,
            gzipBytes: result.stats.gzipBytes,
            requests: result.stats.requests,
            totalBytes: result.stats.totalBytes,
            totalRequests: result.stats.totalRequests,
            localAssetBytes: result.stats.localAssetBytes,
            budget: {
                limit: result.stats.budgetLimit,
                ok: result.stats.budgetOk,
                overBy: result.stats.budgetLimit === null
                    ? null
                    : Math.max(0, result.stats.totalBytes - result.stats.budgetLimit),
            },
            proofBytes: result.stats.proofBytes,
            proof: result.proof,
            parts: result.parts,
            diagnostics: result.diagnostics.map(diagnosticJson),
        }, null, 2)}\n`);
        return ok ? 0 : 1;
    }
    printDiagnosticsHuman(result.diagnostics, source, input);
    if (result.editNote)
        process.stdout.write(`Note: ${result.editNote}\n`);
    if (!ok)
        return 1;
    const budgetNote = result.stats.budgetLimit === null
        ? ""
        : `, budget ${result.stats.budgetLimit} bytes: OK (${result.bytes} used)`;
    process.stdout.write(`Compiled ${input} -> ${destination} (${result.bytes} bytes, ${result.target} target${result.edit ? ", edit mode" : ""}${budgetNote})\n`);
    return 0;
}
/* ------------------------------------------------------------------ */
/* check                                                               */
/* ------------------------------------------------------------------ */
async function commandCheck(args) {
    let input = null;
    let json = false;
    let target;
    let edit;
    let lang;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--edit")
            edit = true;
        else if (arg === "--lang") {
            const parsed = parseLang(args[i + 1]);
            if (parsed === null)
                return 2;
            lang = parsed;
            i += 1;
        }
        else if (arg.startsWith("--lang=")) {
            const parsed = parseLang(arg.slice("--lang=".length));
            if (parsed === null)
                return 2;
            lang = parsed;
        }
        else if (arg === "--target") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--target needs a value (canvas or html)");
            const parsed = parseTarget(value);
            if (parsed === null)
                return usageError(`invalid target: ${value} (expected canvas or html)`);
            target = parsed;
            i += 1;
        }
        else if (arg.startsWith("--target=")) {
            const parsed = parseTarget(arg.slice("--target=".length));
            if (parsed === null)
                return usageError(`invalid target: ${arg.slice("--target=".length)} (expected canvas or html)`);
            target = parsed;
        }
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (input === null)
            input = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (input === null)
        return usageError("check needs an input file");
    const { source, exitCode } = readInput(input);
    if (source === null)
        return exitCode;
    const loaded = await loadPluginsFor(input);
    if (loaded.error) {
        process.stderr.write(`Error: ${loaded.error}\n`);
        return 1;
    }
    // Check codegens internally so budget claims (KL3022/KL3023) are
    // measured against the real output for the chosen target (and,
    // with --edit or HEAD EDIT TRUE, against the edit-mode output).
    const result = runCompile(source, target, loaded.plugins, loaded.budget, edit, path.basename(input), lang, loaded.dataRepos, expandOptionsFor(loaded.project, loaded.dir, input), undefined, loaded.project?.supabase ?? undefined, loaded.project?.sql ?? undefined, loaded.requestBudget, knownPagesFor(loaded.project, input), loaded.project?.live, undefined, scanAssetSizes(loaded.dir ?? path.dirname(path.resolve(input))));
    if (result === null)
        return 1;
    if (json) {
        process.stdout.write(`${diagnosticsJson(result.diagnostics)}\n`);
        return hasErrors(result.diagnostics) ? 1 : 0;
    }
    if (result.editNote)
        process.stdout.write(`Note: ${result.editNote}\n`);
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
/**
 * Live-Data (spec 3.12): fetch each live table's current rows
 * so the build bakes the freshest snapshot. Any failure (no
 * network, backend down, invalid rows) falls back to the
 * table's RECORD seeds with a warning — a build never fails
 * because a backend is unreachable.
 */
async function fetchBuildSnapshots(source, live) {
    const { ast } = parse(source);
    if (ast?.page === null || ast?.page === undefined)
        return undefined;
    const bindings = collectBindings(ast.page, extractDataSchema(ast.page), live);
    const liveBindings = bindings.filter((b) => b.live && b.readUrl !== null);
    if (liveBindings.length === 0)
        return undefined;
    const snapshots = {};
    for (const binding of liveBindings) {
        if (snapshots[binding.table] !== undefined)
            continue;
        const fetched = await fetchLiveRows(binding);
        if (fetched !== null) {
            snapshots[binding.table] = fetched.rows;
            process.stdout.write(`Live snapshot: "${binding.table}" refreshed (${fetched.rows.length} row(s))\n`);
        }
        else {
            process.stderr.write(`Warning: live snapshot for "${binding.table}" could not be fetched — baking the RECORD seeds instead\n`);
        }
    }
    return Object.keys(snapshots).length > 0 ? snapshots : undefined;
}
/**
 * kelik live serve (spec 3.12): build the project against the
 * local live endpoint, seed the store from the RECORD
 * snapshots, and serve dist + /api/live/:table so an admin
 * edit shows on the page with no rebuild.
 */
async function commandLive(args) {
    const [sub, ...rest] = args;
    if (sub !== "serve")
        return usageError("live needs a subcommand: serve [dir] [--port N]");
    let dir = ".";
    let port = 4319;
    for (let i = 0; i < rest.length; i++) {
        const arg = rest[i];
        if (arg === "--port") {
            port = Number(rest[i + 1]);
            if (!Number.isInteger(port) || port < 1 || port > 65535)
                return usageError("--port needs a port number");
            i += 1;
        }
        else if (arg.startsWith("--port=")) {
            port = Number(arg.slice("--port=".length));
            if (!Number.isInteger(port) || port < 1 || port > 65535)
                return usageError("--port needs a port number");
        }
        else if (arg.startsWith("-")) {
            return usageError(`unknown live serve option: ${arg}`);
        }
        else if (dir === ".") {
            dir = arg;
        }
        else {
            return usageError("live serve takes at most one directory");
        }
    }
    const { project, diagnostics } = loadProject(dir);
    if (hasErrors(diagnostics)) {
        let projectSource = "";
        try {
            projectSource = readFileSync(path.join(dir, "kelik.json"), "utf8");
        }
        catch {
            // Diagnostics still print without source context.
        }
        process.stderr.write(`${formatDiagnostics(diagnostics, projectSource, path.join(dir, "kelik.json"))}\n`);
        return 1;
    }
    const loaded = await loadProjectPlugins(dir, project.plugins);
    if (loaded.error) {
        process.stderr.write(`Error: ${loaded.error}\n`);
        return 1;
    }
    const live = {
        backend: project.live?.backend ?? "github",
        ...(project.live?.repo ? { repo: project.live.repo } : {}),
        readUrl: `http://localhost:${port}/api/live`,
    };
    const storeFile = path.join(dir, "live-store.json");
    const buildList = project.pages.length > 0
        ? project.pages.map((page) => ({ file: page.file, pagePath: page.path, outName: pageOutputPath(page.path) }))
        : [{ file: project.entry, pagePath: "index.html", outName: "index.html" }];
    const tables = new Map();
    const snapshots = {};
    for (const item of buildList) {
        const entryPath = path.join(dir, item.file);
        const { source, exitCode } = readInput(entryPath);
        if (source === null)
            return exitCode;
        const { ast } = parse(source);
        if (ast?.page) {
            for (const table of extractDataSchema(ast.page))
                tables.set(table.name, table);
            for (const binding of collectBindings(ast.page, extractDataSchema(ast.page), live)) {
                if (binding.live) {
                    seedLocalTable(storeFile, binding.table, binding.snapshot);
                    snapshots[binding.table] = binding.snapshot;
                }
            }
        }
    }
    if (tables.size === 0) {
        process.stderr.write(`Error: no DATA tables found in ${dir} — live serve needs a page with a LIVE DATA table and a BIND.\n`);
        return 1;
    }
    const buildAssets = loadAssetManifest(undefined, dir);
    if (buildAssets.error) {
        process.stderr.write(`Error: ${buildAssets.error}\n`);
        return 1;
    }
    for (const item of buildList) {
        const entryPath = path.join(dir, item.file);
        const { source, exitCode } = readInput(entryPath);
        if (source === null)
            return exitCode;
        const result = runCompile(source, project.target ?? undefined, loaded.plugins, project.budget, undefined, path.basename(item.file), undefined, projectDataRepos(project), expandOptionsFor(project, dir, entryPath, item.pagePath), buildAssets.manifest, project.supabase ?? undefined, project.sql ?? undefined, project.requestBudget, knownPagesFor(project, entryPath, item.pagePath), live, snapshots, scanAssetSizes(dir, [project.outDir]));
        if (result === null)
            return 1;
        printDiagnosticsHuman(result.diagnostics, source, entryPath);
        if (hasErrors(result.diagnostics) || result.html === null)
            return 1;
        const destination = path.join(dir, project.outDir, item.outName);
        if (!writeOutput(destination, result.html))
            return 1;
        process.stdout.write(`Compiled ${entryPath} -> ${destination} (${result.bytes} bytes)\n`);
    }
    copyStaticFolders(dir, path.join(dir, project.outDir));
    const token = process.env.KELIK_LIVE_TOKEN ?? randomBytes(16).toString("hex");
    const server = createLiveServer({
        distDir: path.join(dir, project.outDir),
        storeFile,
        tables,
        token,
    });
    await new Promise((resolve) => server.listen(port, resolve));
    process.stdout.write(`Kelik live demo: http://localhost:${port}/\n` +
        `Live tables: ${[...tables.keys()].join(", ")}\n` +
        `Admin token (x-kelik-admin): ${token}\n` +
        `Edit a price, no rebuild:\n` +
        `  curl -s http://localhost:${port}/api/live/<table>\n` +
        `  curl -s -X PUT http://localhost:${port}/api/live/<table> -H "x-kelik-admin: ${token}" -H "Content-Type: application/json" -d '{"rows":[...]}'\n` +
        `Then reload the page — the new values are live.\n`);
    return 0;
}
async function commandBuild(args) {
    let dir = ".";
    let targetOverride;
    let outOverride;
    let adminOverride = false;
    let proofReport = false;
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === "--admin") {
            adminOverride = true;
        }
        else if (arg === "--proof-report") {
            proofReport = true;
        }
        else if (arg === "--target") {
            const parsed = parseTarget(args[i + 1] ?? "");
            if (parsed === null)
                return usageError("--target needs a value (canvas or html)");
            targetOverride = parsed;
            i += 1;
        }
        else if (arg.startsWith("--target=")) {
            const parsed = parseTarget(arg.slice("--target=".length));
            if (parsed === null)
                return usageError(`invalid target: ${arg.slice("--target=".length)} (expected canvas or html)`);
            targetOverride = parsed;
        }
        else if (arg === "--out") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--out needs a directory value");
            outOverride = value;
            i += 1;
        }
        else if (arg.startsWith("--out=")) {
            outOverride = arg.slice("--out=".length);
            if (!outOverride)
                return usageError("--out needs a directory value");
        }
        else if (arg.startsWith("-")) {
            return usageError(`unknown build option: ${arg} (expected --target, --out, --admin or --proof-report)`);
        }
        else if (dir === ".") {
            dir = arg;
        }
        else {
            return usageError("build takes at most one directory");
        }
    }
    const { project, diagnostics } = loadProject(dir);
    if (diagnostics.length > 0) {
        let projectSource = "";
        try {
            projectSource = readFileSync(path.join(dir, "kelik.json"), "utf8");
        }
        catch {
            // Diagnostics still print without source context.
        }
        process.stderr.write(`${formatDiagnostics(diagnostics, projectSource, path.join(dir, "kelik.json"))}\n`);
        if (hasErrors(diagnostics))
            return 1;
    }
    const loaded = await loadProjectPlugins(dir, project.plugins);
    if (loaded.error) {
        process.stderr.write(`Error: ${loaded.error}\n`);
        return 1;
    }
    // Blog (spec 3.13): generate the blog index + visible post
    // pages from blog/posts.json. Drafts and future-scheduled
    // posts never enter the build; blog errors stop it.
    let effectiveProject = project;
    let blogSources = {};
    let blogExtraFiles = {};
    if (project.blog !== null) {
        const { prepareBlog } = await import("./studio/blog.js");
        const fsProvider = {
            read: (relPath) => {
                try {
                    return readFileSync(path.join(dir, relPath.replace(/^\.\//, "")), "utf8");
                }
                catch {
                    return null;
                }
            },
            list: (prefix) => {
                const base = prefix ? path.join(dir, prefix) : dir;
                const out = [];
                const walk = (at, rel) => {
                    let entries;
                    try {
                        entries = readdirSync(at, { withFileTypes: true });
                    }
                    catch {
                        return;
                    }
                    for (const entry of entries) {
                        const relPath = rel ? `${rel}/${entry.name}` : entry.name;
                        if (entry.isDirectory())
                            walk(path.join(at, entry.name), relPath);
                        else if (entry.isFile())
                            out.push(prefix ? `${prefix}/${relPath}` : relPath);
                    }
                };
                walk(base, "");
                return out;
            },
        };
        let prepared;
        try {
            prepared = prepareBlog(project, fsProvider, new Date());
        }
        catch (err) {
            process.stderr.write(`Error: ${err instanceof Error ? err.message : "blog preparation failed"}\n`);
            return 1;
        }
        if (prepared !== null) {
            const blogErrors = prepared.problems.filter((p) => p.severity === "error");
            for (const problem of prepared.problems) {
                process.stderr.write(`${problem.severity === "error" ? "Error" : "Warning"} ${problem.code}: ${problem.plain}\n`);
            }
            if (blogErrors.length > 0)
                return 1;
            effectiveProject = prepared.project;
            blogExtraFiles = prepared.extraFiles;
            for (const page of prepared.project.pages) {
                const generated = prepared.files.read(page.file);
                if (generated !== null && fsProvider.read(page.file) === null) {
                    blogSources[page.file] = generated;
                }
            }
            process.stdout.write(`Blog: ${prepared.visible.length} live post(s), RSS -> ${prepared.rssPath}\n`);
        }
    }
    // Multi-page projects (spec 3.5): kelik.json "pages" builds every
    // page with its public path (for nav ACTIVE marking + PAGES).
    const buildList = effectiveProject.pages.length > 0
        ? effectiveProject.pages.map((page) => ({ file: page.file, pagePath: page.path, outName: pageOutputPath(page.path) }))
        : [{ file: effectiveProject.entry, pagePath: "index.html", outName: "index.html" }];
    let failures = 0;
    const builtPages = [];
    const buildAssetSizes = scanAssetSizes(dir, [outOverride ?? project.outDir]);
    const buildAssets = loadAssetManifest(undefined, dir);
    if (buildAssets.error) {
        process.stderr.write(`Error: ${buildAssets.error}\n`);
        return 1;
    }
    for (const item of buildList) {
        const entryPath = path.join(dir, item.file);
        const generated = blogSources[item.file];
        const { source, exitCode } = generated !== undefined ? { source: generated, exitCode: 0 } : readInput(entryPath);
        if (source === null)
            return exitCode;
        // The blog index keeps its build-time RECORD snapshot (the
        // visible set at build time); live refresh happens in the
        // browser from the backend the publish wrote.
        const liveSnapshots = project.live && generated === undefined
            ? await fetchBuildSnapshots(source, project.live)
            : undefined;
        const result = runCompile(source, targetOverride ?? effectiveProject.target ?? undefined, loaded.plugins, effectiveProject.budget, undefined, path.basename(item.file), undefined, projectDataRepos(effectiveProject), expandOptionsFor(effectiveProject, dir, entryPath, item.pagePath), buildAssets.manifest, effectiveProject.supabase ?? undefined, effectiveProject.sql ?? undefined, effectiveProject.requestBudget, knownPagesFor(effectiveProject, entryPath, item.pagePath), effectiveProject.live, liveSnapshots, buildAssetSizes);
        if (result === null)
            return 1;
        printDiagnosticsHuman(result.diagnostics, source, entryPath);
        if (result.editNote)
            process.stdout.write(`Note: ${result.editNote}\n`);
        if (hasErrors(result.diagnostics) || result.html === null) {
            failures += 1;
            continue;
        }
        const destination = path.join(dir, outOverride ?? project.outDir, result.edit ? editHtmlName(item.file) : item.outName);
        if (!writeOutput(destination, result.html))
            return 1;
        if (!result.edit && item.pagePath) {
            const legacy = legacyPagePath(item.pagePath);
            const redirect = legacyRedirectHtml(item.pagePath);
            if (legacy && redirect)
                writeOutput(path.join(dir, outOverride ?? project.outDir, legacy), redirect);
        }
        builtPages.push({ path: result.edit ? editHtmlName(item.file) : item.outName, html: result.html });
        process.stdout.write(`Compiled ${entryPath} -> ${destination} (${result.bytes} bytes, ${result.target} target${result.edit ? ", edit mode" : ""})\n`);
    }
    if (failures === 0) {
        // Blog extras (spec 3.13): RSS feed, placeholder cover and
        // the regenerated sitemap.
        const blogOutDir = path.join(dir, outOverride ?? project.outDir);
        for (const [rel, content] of Object.entries(blogExtraFiles)) {
            const destination = path.join(blogOutDir, rel);
            mkdirSync(path.dirname(destination), { recursive: true });
            writeFileSync(destination, content, "utf8");
        }
        // Copy static asset folders (images/, assets/, fonts/) into
        // the output so templates and generated sites serve their
        // photos and self-hosted fonts without a manual step.
        const outDir = path.join(dir, outOverride ?? project.outDir);
        copyStaticFolders(dir, outDir);
        if (proofReport) {
            const report = buildProofReport(builtPages, { siteName: project.name });
            const destination = path.join(outDir, "proof-report.html");
            if (!writeOutput(destination, report.html))
                return 1;
            process.stdout.write(`Proof report -> ${destination} (passes ${report.passed} of ${report.total} guarantees across ${builtPages.length} page(s))\n`);
        }
    }
    if (failures === 0 && (project.admin || adminOverride)) {
        // Spec 3.11: emit the site's own admin panel + host security
        // files. The panel is UI only; editing runs through a backend
        // (`kelik editor` locally, the GitHub-backed API live).
        const { adminFiles, staticHostFiles } = await import("./editor/admin-emit.js");
        const effective = adminOverride ? { ...project, admin: true } : project;
        const outDir = path.join(dir, outOverride ?? project.outDir);
        const emitted = {
            ...adminFiles(effective),
            ...staticHostFiles(effective, null, new Set()),
        };
        for (const [rel, content] of Object.entries(emitted)) {
            const destination = path.join(outDir, rel);
            mkdirSync(path.dirname(destination), { recursive: true });
            writeFileSync(destination, content, "utf8");
        }
        process.stdout.write(`Admin panel -> ${path.join(outDir, "admin")} (login + click-to-edit + publish)\n`);
    }
    return failures > 0 ? 1 : 0;
}
/* ------------------------------------------------------------------ */
/* ast                                                                 */
/* ------------------------------------------------------------------ */
async function commandAst(args) {
    const input = args[0];
    if (input === undefined || args.length > 1 || input.startsWith("-")) {
        return usageError("ast needs exactly one input file");
    }
    const { source, exitCode } = readInput(input);
    if (source === null)
        return exitCode;
    const loaded = await loadPluginsFor(input);
    if (loaded.error) {
        process.stderr.write(`Error: ${loaded.error}\n`);
        return 1;
    }
    const result = runCompile(source, undefined, loaded.plugins, loaded.budget, undefined, path.basename(input), undefined, loaded.dataRepos, expandOptionsFor(loaded.project, loaded.dir, input), undefined, loaded.project?.supabase ?? undefined, loaded.project?.sql ?? undefined, loaded.requestBudget, knownPagesFor(loaded.project, input), loaded.project?.live);
    if (result === null)
        return 1;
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
async function commandGrammar(args) {
    if (args.length > 0)
        return usageError("grammar takes no arguments");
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
async function commandMigrate(args) {
    const input = args[0];
    if (input === undefined || args.length > 1 || input.startsWith("-")) {
        return usageError("migrate needs exactly one input file");
    }
    const { source, exitCode } = readInput(input);
    if (source === null)
        return exitCode;
    const loaded = await loadPluginsFor(input);
    if (loaded.error) {
        process.stderr.write(`Error: ${loaded.error}\n`);
        return 1;
    }
    let declared = null;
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
                    declared = match[1];
                    break;
                }
            }
        }
    }
    catch (err) {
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
    }
    catch {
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
        process.stdout.write(`Spec version: ${declared} (current); no migration needed.\n`);
        return 0;
    }
    // Minor versions are additive (SPEC §12): a file targeting an
    // older minor of the same major compiles unchanged.
    const [declMajor, declMinor] = declared.split(".").map(Number);
    const [curMajor, curMinor] = SPEC_VERSION.split(".").map(Number);
    if (declMajor === curMajor && (declMinor ?? 0) <= (curMinor ?? 0)) {
        process.stdout.write(`Spec version: ${declared} (compiler implements ${SPEC_VERSION}); compatible, no migration needed.\n`);
        return 0;
    }
    if (declMajor === curMajor) {
        process.stdout.write(`Spec version: ${declared} is newer than compiler ${SPEC_VERSION}; some ${declared} features may be unsupported.\n`);
        return 0;
    }
    if ((declMajor ?? 0) >= 1 && (declMajor ?? 0) < (curMajor ?? 0)) {
        // The breaking changes are rendering defaults only (§12): the
        // 2.0 default output target and the 3.0 full-bleed bands with
        // an 860px content column. Older programs still compile, so
        // migration is a report, not a rewrite.
        const layoutNote = `\nLayout changed in spec 3.0: BACKGROUND bands (HEADER/SECTION/FOOTER) now span the full viewport width with content in an 860px column. It still compiles unchanged; nest a band in a DIV for the old inset look, or set STYLE WIDTH (480–1600px) to change the column.\n`;
        process.stdout.write(`Spec version: ${declared} (compiler implements ${SPEC_VERSION}); compatible — ${declMajor}.x files still compile under ${SPEC_VERSION}.${declMajor === 1 ? defaultChangeNote : ""}${layoutNote}`);
        return 0;
    }
    process.stdout.write(`Migration from ${declared} to ${SPEC_VERSION} is not yet supported; file targets spec ${declared}.\n`);
    return 1;
}
/* ------------------------------------------------------------------ */
/* bench                                                               */
/* ------------------------------------------------------------------ */
async function commandBench(args) {
    let json = false;
    const files = [];
    for (const arg of args) {
        if (arg === "--json")
            json = true;
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else
            files.push(arg);
    }
    let targets = files;
    if (targets.length === 0) {
        const examplesDir = path.join(process.cwd(), "examples");
        try {
            targets = readdirSync(examplesDir)
                .filter((name) => name.endsWith(".kelik"))
                .sort()
                .map((name) => path.join("examples", name));
        }
        catch {
            targets = [];
        }
        if (targets.length === 0) {
            process.stderr.write("Error: no files to benchmark (pass files, or run where examples/*.kelik exists)\n");
            return 1;
        }
    }
    const entries = [];
    for (const file of targets) {
        const { source, exitCode } = readInput(file);
        if (source === null)
            return exitCode;
        entries.push({ name: path.basename(file), source });
    }
    const loaded = await loadPluginsFor(targets[0]);
    if (loaded.error) {
        process.stderr.write(`Error: ${loaded.error}\n`);
        return 1;
    }
    const results = runBench(entries, {
        plugins: loaded.plugins,
        defaultBudget: loaded.budget,
        defaultRequestBudget: loaded.requestBudget,
    });
    if (json) {
        process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
        return 0;
    }
    const budgetCell = (r) => {
        if (r.budget === null)
            return "-";
        return r.budgetOk
            ? `${r.budget} OK (${r.budgetUsedPct}%)`
            : `${r.budget} OVER +${r.budgetOverBy}`;
    };
    const header = ["File", "Bytes", "Gzip", "Requests", "Budget", "Compile ms", "Errors", "Warnings"];
    const rows = results.map((r) => [
        r.name,
        String(r.bytes),
        String(r.gzipBytes),
        String(r.requests),
        budgetCell(r),
        r.compileMs.toFixed(2),
        String(r.errors),
        String(r.warnings),
    ]);
    const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
    const formatRow = (row) => row.map((cell, i) => cell.padEnd(widths[i])).join("  ");
    process.stdout.write(`${formatRow(header)}\n`);
    for (const row of rows)
        process.stdout.write(`${formatRow(row)}\n`);
    return 0;
}
/* ------------------------------------------------------------------ */
/* verify                                                              */
/* ------------------------------------------------------------------ */
async function commandVerify(args) {
    let input = null;
    let json = false;
    let reportPath = null;
    for (const arg of args) {
        if (arg === "--json")
            json = true;
        else if (arg === "--report")
            reportPath = "";
        else if (arg.startsWith("--report=")) {
            reportPath = arg.slice("--report=".length);
            if (!reportPath)
                return usageError("--report needs an output path");
        }
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (input === null)
            input = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (input === null)
        return usageError("verify needs an HTML file or a directory");
    // A directory verifies every emitted .html page under it (the
    // per-site proof report); a file keeps the original behaviour.
    let isDirectory = false;
    try {
        isDirectory = statSync(input).isDirectory();
    }
    catch {
        isDirectory = false;
    }
    const pages = [];
    if (isDirectory) {
        const walk = (at, rel) => {
            for (const entry of readdirSync(at, { withFileTypes: true })) {
                const relPath = rel ? `${rel}/${entry.name}` : entry.name;
                if (entry.isDirectory())
                    walk(path.join(at, entry.name), relPath);
                else if (entry.isFile() && entry.name.endsWith(".html") && entry.name !== "proof-report.html") {
                    pages.push({ path: relPath, html: readFileSync(path.join(at, entry.name), "utf8") });
                }
            }
        };
        walk(input, "");
        pages.sort((a, b) => a.path.localeCompare(b.path));
        if (pages.length === 0) {
            process.stderr.write(`Error: no .html pages found under ${input}\n`);
            return 1;
        }
    }
    else {
        const { source, exitCode } = readInput(input);
        if (source === null)
            return exitCode;
        pages.push({ path: path.basename(input), html: source });
    }
    let writtenReport = null;
    let proofReportSummary = null;
    if (reportPath !== null) {
        const siteName = isDirectory ? path.basename(path.resolve(input)) : path.basename(input, ".html");
        const proofReport = buildProofReport(pages, { siteName });
        writtenReport =
            reportPath !== ""
                ? reportPath
                : isDirectory
                    ? path.join(input, "proof-report.html")
                    : path.join(path.dirname(input), "proof-report.html");
        if (!writeOutput(writtenReport, proofReport.html))
            return 1;
        proofReportSummary = { passed: proofReport.passed, total: proofReport.total, ok: proofReport.ok };
    }
    if (!isDirectory) {
        const report = verifyDocument(pages[0]?.html);
        if (json) {
            process.stdout.write(`${JSON.stringify({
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
                ...(writtenReport !== null ? { report: writtenReport, guarantees: proofReportSummary } : {}),
            }, null, 2)}\n`);
            return report.ok ? 0 : 1;
        }
        for (const claim of report.claims) {
            process.stdout.write(`${claim.ok ? "PASS" : "FAIL"} ${claim.name}: ${claim.detail}\n`);
        }
        process.stdout.write(report.ok
            ? `Verified ${input}: all proof claims hold (${report.bytes} bytes, ${report.target} target)\n`
            : `Verification FAILED for ${input}: ${report.claims.filter((c) => !c.ok).length} claim(s) failed\n`);
        if (writtenReport !== null && proofReportSummary !== null) {
            process.stdout.write(`Proof report -> ${writtenReport} (passes ${proofReportSummary.passed} of ${proofReportSummary.total} guarantees)\n`);
        }
        return report.ok ? 0 : 1;
    }
    const proofReport = buildProofReport(pages, { siteName: path.basename(path.resolve(input)) });
    if (json) {
        process.stdout.write(`${JSON.stringify({
            ok: proofReport.ok,
            dir: input,
            guarantees: { passed: proofReport.passed, total: proofReport.total },
            pages: proofReport.pages.map((page) => ({
                path: page.path,
                ok: page.ok,
                passed: page.passed,
                total: page.total,
                bytes: page.bytes,
                totalBytes: page.totalBytes,
                totalRequests: page.totalRequests,
                claims: page.claims.map((claim) => ({ name: claim.name, ok: claim.ok, detail: claim.detail })),
            })),
            ...(writtenReport !== null ? { report: writtenReport } : {}),
        }, null, 2)}\n`);
        return proofReport.ok ? 0 : 1;
    }
    for (const page of proofReport.pages) {
        process.stdout.write(`${page.ok ? "PASS" : "FAIL"} ${page.path}: ${page.passed} of ${page.total} guarantees (${page.bytes} bytes)\n`);
        for (const claim of page.claims.filter((c) => !c.ok)) {
            process.stdout.write(`  FAIL ${claim.name}: ${claim.detail}\n`);
        }
    }
    process.stdout.write(proofReport.ok
        ? `Verified ${input}: passes ${proofReport.passed} of ${proofReport.total} guarantees across ${pages.length} page(s)\n`
        : `Verification FAILED for ${input}: passes ${proofReport.passed} of ${proofReport.total} guarantees across ${pages.length} page(s)\n`);
    if (writtenReport !== null)
        process.stdout.write(`Proof report -> ${writtenReport}\n`);
    return proofReport.ok ? 0 : 1;
}
/* ------------------------------------------------------------------ */
/* explain (spec 2.2)                                                  */
/* ------------------------------------------------------------------ */
async function commandExplain(args) {
    let input = null;
    let json = false;
    let target;
    let lang;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--lang") {
            const parsed = parseLang(args[i + 1]);
            if (parsed === null)
                return 2;
            lang = parsed;
            i += 1;
        }
        else if (arg.startsWith("--lang=")) {
            const parsed = parseLang(arg.slice("--lang=".length));
            if (parsed === null)
                return 2;
            lang = parsed;
        }
        else if (arg === "--target") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--target needs a value (canvas or html)");
            const parsed = parseTarget(value);
            if (parsed === null)
                return usageError(`invalid target: ${value} (expected canvas or html)`);
            target = parsed;
            i += 1;
        }
        else if (arg.startsWith("--target=")) {
            const parsed = parseTarget(arg.slice("--target=".length));
            if (parsed === null)
                return usageError(`invalid target: ${arg.slice("--target=".length)} (expected canvas or html)`);
            target = parsed;
        }
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (input === null)
            input = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (input === null)
        return usageError("explain needs an input file");
    const { source, exitCode } = readInput(input);
    if (source === null)
        return exitCode;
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
            defaultRequestBudget: loaded.requestBudget,
            dataRepos: loaded.dataRepos,
        });
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        process.stderr.write(`Error: explain failed: ${message}\n`);
        return 1;
    }
    if (json) {
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    }
    else {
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
function defaultReadStdin() {
    return readFileSync(0, "utf8");
}
/** "My Bakery" -> "my-bakery.kelik" (the default voice output name). */
function voiceOutputName(title) {
    const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return `${slug || "page"}.kelik`;
}
/**
 * `kelik model "<sentence>"` — Kelik Mini (3.20.32), Kelik's own small
 * model trained from scratch. Offline intent understanding in English
 * and Roman Urdu; no network, no API key, no cost.
 */
export function commandModel(args) {
    if (args.includes("--help") || args.includes("-h") || args.length === 0) {
        process.stdout.write("Kelik Mini — Kelik's own small model, trained from scratch\n\n" +
            '  kelik model "create a website for my bakery"\n' +
            '  kelik model "play a song" --json\n\n' +
            "Understands English and Roman Urdu requests and says what Kelik\n" +
            "would do next. Runs offline on your computer: no internet, no\n" +
            "API key, no cost. It is a small intent model, not a large\n" +
            "language model — a big model you choose in Settings still does\n" +
            "the heavy reasoning.\n");
        return args.length === 0 ? 2 : 0;
    }
    const json = args.includes("--json");
    const text = args.filter((a) => a !== "--json").join(" ").trim();
    if (!text)
        return usageError('model needs a sentence, e.g. kelik model "play a song"');
    const result = predictKelikIntent(text);
    if (json) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return result.unknown ? 1 : 0;
    }
    if (result.unknown) {
        process.stdout.write(`Kelik Mini did not recognise that yet. Try English or Roman Urdu, ` +
            `for example: kelik model "create a website for my bakery"\n`);
        return 1;
    }
    process.stdout.write(`Kelik Mini understood: ${result.intent} (${Math.round(result.confidence * 100)}% sure)\n` +
        `Next step: ${result.nextStep}\n`);
    return 0;
}
/**
 * Run one approved voice plan on this computer (kelik voice-app in
 * Chrome/Edge). Uses the exact executor the desktop app uses
 * (desktop/execute.cjs) so browser and desktop cannot drift.
 */
async function runVoicePlanHere(plan) {
    try {
        const here = path.dirname(fileURLToPath(import.meta.url));
        const requireHere = createRequire(import.meta.url);
        const { executePlan } = requireHere(path.join(here, "..", "desktop", "execute.cjs"));
        let shown = "";
        const result = await executePlan(plan, {
            // Combined PC + online tasks: backend search answers
            // the online half with a source (non-private query).
            webSearch: (q) => answerFromWeb(q, { compareSearch: true }),
            openExternal: (url) => new Promise((resolve, reject) => {
                const cmd = process.platform === "win32" ? "cmd.exe" : process.platform === "darwin" ? "open" : "xdg-open";
                const argv = process.platform === "win32" ? ["/c", "start", "", url] : [url];
                execFile(cmd, argv, { timeout: 15000, windowsHide: true }, (error, _out, stderr) => {
                    if (error || /cannot find|not recognized|no such|unable/i.test(String(stderr || ""))) {
                        reject(new Error("the browser did not open"));
                    }
                    else
                        resolve();
                });
            }),
            showMessage: (title, message, detail) => {
                shown = detail ? `${message}\n${detail}`.slice(0, 2000) : message;
                process.stdout.write(`\n${title}\n${shown}\n`);
            },
            listNetworkDevices: () => new Promise((resolve) => {
                execFile("arp", ["-a"], { timeout: 8000, windowsHide: true }, (_e, stdout) => {
                    const ips = [...new Set([...String(stdout || "").matchAll(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/g)].map((m) => m[1]))];
                    shown = ips.length ? ips.join(", ") : "No devices found yet.";
                    process.stdout.write(`\nDevices on your network: ${shown}\n`);
                    resolve();
                });
            }),
        });
        return shown && result.ok ? { ok: true, message: `${result.message} ${shown}` } : result;
    }
    catch (error) {
        return { ok: false, message: `Kelik could not run that here (${error instanceof Error ? error.message : String(error)}). Nothing was done.` };
    }
}
/** Agent hands/eyes for this PC (desktop/agent-host.cjs). */
function agentHostHere(confirmRisky) {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const requireHere = createRequire(import.meta.url);
    const { createAgentHost } = requireHere(path.join(here, "..", "desktop", "agent-host.cjs"));
    return createAgentHost({
        webSearch: (q) => answerFromWeb(q, { compareSearch: true }),
        openExternal: (url) => new Promise((resolve, reject) => {
            const cmd = process.platform === "win32" ? "cmd.exe" : process.platform === "darwin" ? "open" : "xdg-open";
            const argv = process.platform === "win32" ? ["/c", "start", "", url] : [url];
            execFile(cmd, argv, { timeout: 15000, windowsHide: true }, (error, _out, stderr) => {
                if (error || /cannot find|not recognized|no such|unable/i.test(String(stderr || "")))
                    reject(new Error("the browser did not open"));
                else
                    resolve();
            });
        }),
        showMessage: (title, message, detail) => {
            process.stdout.write(`\n${title}\n${message}\n${detail || ""}\n`);
        },
        confirmRisky,
        onStep: (step) => {
            process.stdout.write(`Step ${step.n}: ${step.message}\n`);
        },
    });
}
function loadKelikSettings() {
    const settingsPath = join(homedir(), ".kelik", "settings.json");
    try {
        return normalizeSettings(JSON.parse(readFileSync(settingsPath, "utf8")));
    }
    catch {
        return normalizeSettings(null);
    }
}
/**
 * `kelik agent "<goal>"` — the real agent (3.20.41). The model
 * chosen in Settings is the brain; Kelik screenshots the screen,
 * thinks with the model, moves the mouse / types / opens apps,
 * screenshots again to check, and repeats until done. No model
 * configured = an honest message, never shortcut pretending.
 * Risky steps (delete/command/install) ask in the terminal.
 */
async function commandAgent(args) {
    const json = args.includes("--json");
    const goal = args.filter((a) => a !== "--json").join(" ").trim();
    if (!goal || goal === "--help" || goal === "-h") {
        process.stdout.write("Kelik real agent\n\n  kelik agent \"<goal>\" [--json]\n\n" +
            "Your chosen model (Settings in the desktop app or kelik voice-app;\n" +
            "Gemini and Groq have free API keys) sees your screen and uses the\n" +
            "mouse and keyboard step by step until the goal is done. Everyday\n" +
            "steps run straight away; delete/command/install ask first.\n" +
            "Passwords and payments are never typed or made by Kelik.\n" +
            'Example: kelik agent "open YouTube and play Pasoori"\n');
        return goal ? 0 : 1;
    }
    const host = agentHostHere(async (action) => {
        process.stdout.write(`\nRisky step: ${action.tool.replace(/_/g, " ")} ${action.text || action.target || ""}\nAllow once? Type yes: `);
        const answer = await new Promise((resolve) => {
            let buf = "";
            const onData = (c) => { buf += c.toString(); if (buf.includes("\n")) {
                process.stdin.off("data", onData);
                resolve(buf.trim().toLowerCase());
            } };
            process.stdin.on("data", onData);
            setTimeout(() => resolve(""), 60000);
        });
        return answer === "yes" || answer === "y";
    });
    const result = await runKelikAgent(goal, loadKelikSettings(), host);
    if (json)
        process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    else
        process.stdout.write(`\n${result.message}\n`);
    return result.ok ? 0 : 1;
}
/**
 * `kelik voice-app` — the Kelik Voice interface (3.20.28).
 * Serves the microphone page on localhost only and opens it in the
 * browser. Speaking and listening happen in the page (English);
 * PC actions end in a permission card here, never silent use.
 */
async function commandVoiceApp(args) {
    let port = 4320;
    let open = true;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--port") {
            port = Number(args[++i]);
            if (!Number.isInteger(port) || port < 1 || port > 65535)
                return usageError("voice-app --port needs a port number");
        }
        else if (a === "--no-open")
            open = false;
        else if (a === "--help" || a === "-h") {
            process.stdout.write("Kelik Voice interface\n\n  kelik voice-app [--port 4320] [--no-open]\n\nOpens a page with a microphone button. Tap it, speak English,\nKelik answers out loud. Before Kelik uses your PC it shows a\npermission card: Allow once / Deny. Permission is once only;\nKelik asks again next time. Answer by voice: yes, or no.\n");
            return 0;
        }
        else
            return usageError(`unknown voice-app option: ${a}`);
    }
    let session = createVoiceSession();
    // Settings live in ~/.kelik/settings.json, edited on the
    // graphical /settings page inside Kelik — never as raw JSON.
    const settingsPath = join(homedir(), ".kelik", "settings.json");
    const loadSettings = () => {
        try {
            return normalizeSettings(JSON.parse(readFileSync(settingsPath, "utf8")));
        }
        catch {
            return normalizeSettings(null);
        }
    };
    const saveSettings = (next) => {
        const saved = mergeSettingsSave(loadSettings(), next);
        mkdirSync(join(homedir(), ".kelik"), { recursive: true });
        writeFileSync(settingsPath, JSON.stringify(saved, null, 2));
        return saved;
    };
    const hearingDir = join(homedir(), ".kelik", "hearing-engine");
    const engineState = { installing: false, percent: 0, error: "" };
    const localToken = newLocalToken();
    const server = createServer((req, res) => {
        const guard = localApiGuard(req, localToken);
        if (!guard.ok) {
            res.writeHead(guard.status, { "content-type": "application/json" });
            res.end(JSON.stringify({ error: guard.error }));
            return;
        }
        if (req.method === "GET" && (req.url === "/" || req.url === "/voice")) {
            res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": localTokenCookie(localToken) });
            res.end(voiceInterfaceHtml(COMPILER_VERSION));
            return;
        }
        if (req.method === "GET" && req.url === "/api/engine") {
            // Voice page loading: warm persistent whisper-server early.
            warmWhisperServer(hearingDir, undefined, whisperSpec(loadSettings().voice.hearing)).catch(() => undefined);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ ...engineStatus(hearingDir, undefined, whisperSpec(loadSettings().voice.hearing)), installing: engineState.installing, percent: engineState.percent, error: engineState.error }));
            return;
        }
        if (req.method === "POST" && (req.url === "/api/engine/install" || req.url === "/api/transcribe")) {
            let body = "";
            req.on("data", (c) => { body += c; if (body.length > 3145728)
                req.destroy(); });
            req.on("end", async () => {
                if (req.url === "/api/engine/install") {
                    if (!engineState.installing && !engineStatus(hearingDir, undefined, whisperSpec(loadSettings().voice.hearing)).installed) {
                        engineState.installing = true;
                        engineState.percent = 0;
                        engineState.error = "";
                        installWhisperEngine(hearingDir, { onProgress: (p) => { engineState.percent = p.percent; }, spec: whisperSpec(loadSettings().voice.hearing) })
                            .then(() => { engineState.percent = 100; })
                            .catch((e) => { engineState.error = String((e && e.message) || e || "download failed"); })
                            .finally(() => { engineState.installing = false; });
                    }
                    res.writeHead(200, { "content-type": "application/json" });
                    res.end(JSON.stringify({ ...engineStatus(hearingDir, undefined, whisperSpec(loadSettings().voice.hearing)), installing: engineState.installing, percent: engineState.percent, error: engineState.error }));
                    return;
                }
                try {
                    const data = JSON.parse(body || "{}");
                    const result = await transcribeWav(hearingDir, Buffer.from(String(data.wavBase64 || ""), "base64"), { partial: !!data.partial, spec: whisperSpec(loadSettings().voice.hearing) });
                    res.writeHead(result.unavailable ? 501 : 200, { "content-type": "application/json" });
                    res.end(JSON.stringify(result));
                }
                catch {
                    res.writeHead(200, { "content-type": "application/json" });
                    res.end(JSON.stringify({ ok: false, error: "Kelik could not transcribe that. Speak again." }));
                }
            });
            return;
        }
        if (req.method === "GET" && req.url === "/settings") {
            res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": localTokenCookie(localToken) });
            res.end(settingsHtml(COMPILER_VERSION));
            return;
        }
        if (req.method === "GET" && req.url === "/api/voices") {
            void listVoices({ language: loadSettings().voice.language }).catch(() => []).then((voices) => {
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify({ voices }));
            });
            return;
        }
        if (req.method === "GET" && req.url === "/api/settings") {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify(redactSettings(loadSettings())));
            return;
        }
        if (req.method === "POST" && req.url === "/api/settings/test-api") {
            req.on("data", () => undefined);
            req.on("end", async () => {
                const result = await testModelApi(loadSettings()).catch((e) => ({ ok: false, status: "error", provider: "", model: "", keySaved: false, ms: 0, message: `API test could not run: ${e instanceof Error ? e.message : String(e)}` }));
                res.writeHead(200, { "content-type": "application/json" });
                res.end(JSON.stringify(result));
            });
            return;
        }
        if (req.method === "POST" && (req.url === "/api/settings" || req.url === "/api/listen" || req.url === "/api/speak")) {
            let body = "";
            req.on("data", (c) => { body += c; if (body.length > 262144)
                req.destroy(); });
            req.on("end", async () => {
                if (req.url === "/api/speak") {
                    let text = "";
                    let preview;
                    try {
                        const parsed = JSON.parse(body || "{}");
                        text = String(parsed.text ?? "");
                        if (parsed.preview && typeof parsed.preview === "object")
                            preview = parsed.preview;
                    }
                    catch { /* empty */ }
                    const voice = { ...loadSettings().voice, ...(preview ?? {}) };
                    if (!voice.azureKey || voice.azureKey === "__REMOVE__")
                        voice.azureKey = loadSettings().voice.azureKey;
                    const result = await speakOnce(text, voice);
                    res.writeHead(result.unavailable ? 501 : 200, { "content-type": "application/json" });
                    res.end(JSON.stringify(result));
                    return;
                }
                if (req.url === "/api/listen") {
                    const result = await listenOnce({ language: loadSettings().voice.language });
                    res.writeHead(result.unavailable ? 501 : 200, { "content-type": "application/json" });
                    res.end(JSON.stringify(result));
                    return;
                }
                try {
                    res.writeHead(200, { "content-type": "application/json" });
                    res.end(JSON.stringify(redactSettings(saveSettings(JSON.parse(body || "{}")))));
                }
                catch {
                    res.writeHead(400, { "content-type": "application/json" });
                    res.end(JSON.stringify({ error: "Settings could not be saved." }));
                }
            });
            return;
        }
        if (req.method === "POST" && req.url === "/api/image") {
            // Attached image: brain vision here; Cloudflare vision
            // needs the desktop app login, said honestly in the reply.
            let body = "";
            req.on("data", (c) => { body += c; if (body.length > 9437184)
                req.destroy(); });
            req.on("end", async () => {
                try {
                    const data = JSON.parse(body || "{}");
                    const result = await describeImage(loadSettings(), parseAttachedImage(data.image), String(data.text || ""));
                    res.writeHead(200, { "content-type": "application/json" });
                    res.end(JSON.stringify({ ok: result.ok, reply: result.answer, route: result.route, model: result.model || "" }));
                }
                catch (e) {
                    res.writeHead(400, { "content-type": "application/json" });
                    res.end(JSON.stringify({ ok: false, reply: e instanceof Error ? e.message : "That image could not be read." }));
                }
            });
            return;
        }
        if (req.method === "POST" && req.url === "/api/paint-image") {
            // Realtime painting: generate first, brush paints it after.
            let body = "";
            req.on("data", (c) => { body += c; if (body.length > 65536)
                req.destroy(); });
            req.on("end", async () => {
                try {
                    const data = JSON.parse(body || "{}");
                    const prompt = String(data.prompt || "").trim().slice(0, 300);
                    const made = prompt.length >= 3
                        ? await generateImageForPrompt(loadSettings(), prompt + ", detailed painting, clear subject, full subject visible, rich colour", {})
                        : null;
                    res.writeHead(200, { "content-type": "application/json" });
                    res.end(JSON.stringify(made && made.ok && made.base64
                        ? { ok: true, route: made.route, imageDataUrl: `data:${made.mimeType || "image/png"};base64,${made.base64}` }
                        : { ok: false, reply: (made && made.reply) || "Tell me what to paint." }));
                }
                catch {
                    res.writeHead(200, { "content-type": "application/json" });
                    res.end(JSON.stringify({ ok: false, reply: "Painting image could not be made just now." }));
                }
            });
            return;
        }
        if (req.method === "POST" && req.url === "/api/voice") {
            let body = "";
            req.on("data", (c) => { body += c; if (body.length > 65536)
                req.destroy(); });
            req.on("end", async () => {
                try {
                    const data = JSON.parse(body || "{}");
                    // Real agent first when a model brain is configured.
                    if (typeof data.text === "string" && data.text.trim() && !isEverydayCommand(data.text.trim())) {
                        const agent = await runKelikAgent(data.text.trim(), loadSettings(), agentHostHere()).catch(() => null);
                        if (agent && agent.handled) {
                            res.writeHead(200, { "content-type": "application/json" });
                            res.end(JSON.stringify({ reply: agent.message, execution: { ok: agent.ok, message: agent.message }, needsPermission: false, readyToRun: agent.ok, plan: { kind: "agent", request: data.text.trim(), summary: agent.message }, steps: agent.steps, card: null }));
                            return;
                        }
                        if (agent && agent.reason === "no-model")
                            data.noModelMessage = agent.message;
                    }
                    if (typeof data.text === "string") {
                        const ls = loadSettings();
                        if (ls.learning.enabled)
                            data.text = applyLearned(data.text, ls.learning.corrections);
                    }
                    const turn = typeof data.answer === "string" && data.answer
                        ? answerVoicePermission(session, data.answer === "deny" ? "deny" : "allow", data.answer === "session" ? "session" : data.answer === "always" ? "always" : "once")
                        : handleVoiceUtterance(session, String(data.text ?? ""));
                    session = turn.session;
                    if (turn.learnedCorrection) {
                        const ls = loadSettings();
                        if (ls.learning.enabled) {
                            ls.learning.corrections = learnCorrection(ls.learning.corrections, turn.learnedCorrection.heard, turn.learnedCorrection.meant);
                            saveSettings(ls);
                        }
                    }
                    // Approved actions really run here too (same executor as
                    // the desktop app) and the reply says what happened —
                    // never "I will do it now" followed by silence.
                    let reply = turn.reply;
                    let execution = null;
                    if (turn.readyToRun && turn.plan) {
                        execution = await runVoicePlanHere(turn.plan);
                        reply = conversationalReply(String(data.text || turn.plan.request || ""), execution.ok, execution.message, turn.plan.kind);
                    }
                    if (turn.plan.kind === "unknown" && typeof data.text === "string" && isKnowledgeQuestion(data.text)) {
                        const web = await answerFromWeb(data.text, { compareSearch: true }).catch(() => null);
                        if (web && web.answer)
                            reply = web.answer;
                    }
                    else if (turn.plan.kind === "unknown" && data.noModelMessage)
                        reply = `${reply} For open-ended tasks I need a free model key in Settings; everyday commands work without one.`;
                    res.writeHead(200, { "content-type": "application/json" });
                    res.end(JSON.stringify({ reply, execution, needsPermission: turn.needsPermission, readyToRun: turn.readyToRun, plan: turn.plan, card: pendingPermissionCard(session) }));
                }
                catch {
                    res.writeHead(400, { "content-type": "application/json" });
                    res.end(JSON.stringify({ reply: "Sorry, I could not understand that. Please try again." }));
                }
            });
            return;
        }
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("Not found");
    });
    await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
    const url = `http://localhost:${port}/`;
    process.stdout.write(`Kelik Voice is open at ${url}\nTap the microphone and speak English. Press Ctrl+C to stop.\n`);
    if (open) {
        const cmd = process.platform === "win32" ? "cmd" : process.platform === "darwin" ? "open" : "xdg-open";
        const argv = process.platform === "win32" ? ["/c", "start", "", url] : [url];
        try {
            spawn(cmd, argv, { detached: true, stdio: "ignore" }).unref();
        }
        catch { /* user can open the URL */ }
    }
    await new Promise(() => { });
    return 0;
}
/**
 * `kelik desktop` — the Kelik desktop app (3.20.30).
 * Launches the Electron app in desktop/ (the Kelik Voice interface
 * in its own window) when Electron is installed. When it is not,
 * says so in plain English and points to the installer and to
 * `kelik voice-app` — it never pretends the app opened.
 */
export function commandDesktop(args) {
    for (const a of args) {
        if (a === "--help" || a === "-h") {
            process.stdout.write("Kelik desktop app\n\n" +
                "  kelik desktop\n\n" +
                "Opens Kelik in its own desktop window: tap the microphone,\n" +
                "speak English, Kelik answers out loud and asks permission\n" +
                "(Allow once / Deny, once only) before using\n" +
                "your PC. Your voice session and permissions stay on your\n" +
                "computer.\n\n" +
                "If the desktop app is not installed yet, install it with the\n" +
                "Kelik installer for your system (Windows: Kelik-Setup,\n" +
                "macOS: dmg, Linux: AppImage), or run it from source:\n" +
                "  cd desktop && npm install && npm start\n" +
                "The same interface in your browser: kelik voice-app\n");
            return 0;
        }
        return usageError(`unknown desktop option: ${a}`);
    }
    const here = path.dirname(fileURLToPath(import.meta.url));
    const desktopDir = process.env.KELIK_DESKTOP_DIR || path.join(here, "..", "desktop");
    const exe = process.platform === "win32" ? "electron.exe" : "electron";
    const candidates = [
        process.env.KELIK_ELECTRON,
        path.join(desktopDir, "node_modules", "electron", "dist", exe),
        path.join(here, "..", "node_modules", "electron", "dist", exe),
        path.join(desktopDir, "node_modules", ".bin", process.platform === "win32" ? "electron.cmd" : "electron"),
    ].filter((c) => typeof c === "string" && c.length > 0);
    const electron = candidates.find((c) => existsSync(c));
    if (!existsSync(path.join(desktopDir, "main.cjs")) || !electron) {
        process.stderr.write("The Kelik desktop app is not installed on this computer yet.\n" +
            "Install it with the Kelik installer for your system\n" +
            "(Windows: Kelik-Setup, macOS: dmg, Linux: AppImage), or run\n" +
            "it from source:\n" +
            "  cd desktop && npm install && npm start\n" +
            "The same Kelik Voice interface in your browser:\n" +
            "  kelik voice-app\n");
        return 1;
    }
    const child = spawn(electron, [desktopDir], { detached: true, stdio: "ignore" });
    child.unref();
    process.stdout.write("Kelik desktop app is opening. Tap the microphone and speak English.\n");
    return 0;
}
/**
 * `kelik voice` — transcript → Kelik source (spec 2.3, §13.3).
 * `readStdin` is injectable for tests; the CLI passes the real one.
 */
export async function commandVoice(args, readStdin = defaultReadStdin) {
    let transcriptFile = null;
    let output = null;
    let toStdout = false;
    let json = false;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--help" || arg === "-h") {
            process.stdout.write(`${voiceHelpText()}\n`);
            return 0;
        }
        else if (arg === "--json") {
            json = true;
        }
        else if (arg === "--stdout") {
            toStdout = true;
        }
        else if (arg === "--transcript") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--transcript needs a value (a file path, or - for stdin)");
            transcriptFile = value;
            i += 1;
        }
        else if (arg.startsWith("--transcript=")) {
            transcriptFile = arg.slice("--transcript=".length);
            if (!transcriptFile)
                return usageError("--transcript needs a value (a file path, or - for stdin)");
        }
        else if (arg === "-o" || arg === "--output") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError(`${arg} needs a value`);
            output = value;
            i += 1;
        }
        else if (arg.startsWith("--output=")) {
            output = arg.slice("--output=".length);
            if (!output)
                return usageError("--output needs a value");
        }
        else if (arg === "-") {
            transcriptFile = "-";
        }
        else if (arg.startsWith("-")) {
            return usageError(`unknown flag: ${arg}`);
        }
        else if (transcriptFile === null) {
            transcriptFile = arg;
        }
        else {
            return usageError(`unexpected argument: ${arg}`);
        }
    }
    let transcript;
    if (transcriptFile === null || transcriptFile === "-") {
        try {
            transcript = readStdin();
        }
        catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            process.stderr.write(`Error: cannot read transcript from stdin: ${message}\n`);
            return 1;
        }
    }
    else {
        const { source, exitCode } = readInput(transcriptFile);
        if (source === null)
            return exitCode;
        transcript = source;
    }
    const result = voiceToKelik(transcript);
    const checkDiagnostics = result.diagnostics.filter((d) => d.code.startsWith("KL"));
    const checkOk = !hasErrors(checkDiagnostics);
    // Output routing: --stdout prints the source; --json prints the
    // report (source inside) and writes a file only with -o; plain
    // mode writes <title-slug>.kelik (or -o) and prints a summary.
    let destination = null;
    if (!toStdout && (!json || output !== null)) {
        destination = output ?? voiceOutputName(result.title);
        if (!writeOutput(destination, result.source))
            return 1;
    }
    if (json) {
        process.stdout.write(`${JSON.stringify({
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
        }, null, 2)}\n`);
        return result.ok ? 0 : 1;
    }
    if (toStdout) {
        process.stdout.write(result.source);
    }
    for (const skipped of result.skipped) {
        process.stderr.write(`Skipped line ${skipped.line}: "${skipped.text}" — ${skipped.reason}` +
            (skipped.suggestion ? `. Closest understood command: "${skipped.suggestion}"` : "") +
            `\n`);
    }
    for (const diagnostic of result.diagnostics) {
        if (diagnostic.code === "KV1003") {
            process.stderr.write(`Note: ${diagnostic.message}\n`);
        }
        else if (diagnostic.code.startsWith("KL")) {
            process.stderr.write(`${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}\n`);
        }
    }
    if (!checkOk) {
        process.stderr.write("Error: the generated source failed check (this is a voice-parser bug — please report the transcript).\n");
        return 1;
    }
    const where = toStdout ? "stdout" : destination;
    process.stderr.write(result.partial
        ? `Voice: ${result.commands} command(s) understood, ${result.skipped.length} skipped — wrote ${where} (partial success; generated source checks clean)\n`
        : `Voice: ${result.commands} command(s) understood — wrote ${where} (generated source checks clean)\n`);
    return result.ok ? 0 : 1;
}
/** Masked TTY prompt for a secret (never echoed, never stored). */
async function promptSecret(label) {
    if (!process.stdin.isTTY || !process.stderr.isTTY)
        return null;
    const { createInterface } = await import("node:readline");
    const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
    const mutable = rl;
    const originalWrite = mutable._writeToOutput?.bind(rl);
    let muted = false;
    mutable._writeToOutput = (s) => {
        if (!muted)
            originalWrite?.(s);
    };
    try {
        const answer = await new Promise((resolve) => {
            rl.question(label, (value) => {
                resolve(value);
            });
            muted = true;
        });
        process.stderr.write("\n");
        return answer.trim() === "" ? null : answer.trim();
    }
    finally {
        rl.close();
    }
}
/** Masked TTY prompt for the GitHub token (never echoed, never stored). */
async function promptToken() {
    return promptSecret("GitHub token (fine-grained, Contents + Pull requests read/write): ");
}
async function dbClient(apiBase) {
    const token = process.env.KELIK_GITHUB_TOKEN ?? (await promptToken());
    if (!token) {
        process.stderr.write("Error: a GitHub token is required. Set KELIK_GITHUB_TOKEN (a fine-grained token with Contents and Pull requests read/write on the database repository), or run in a terminal to be prompted.\n");
        return null;
    }
    return new GitHubClient({ token, apiBase: apiBase ?? process.env.KELIK_GITHUB_API });
}
function loadDbContext(args) {
    const rest = [];
    let file;
    let json = false;
    let apiBase;
    let exportSeal = false;
    let importSeal;
    let regenSeal = false;
    let force = false;
    let days;
    let backend;
    let apiUrl;
    let apiTarget;
    let role;
    let out;
    let supabaseUrl;
    let anonKey;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--export")
            exportSeal = true;
        else if (arg === "--regen")
            regenSeal = true;
        else if (arg === "--force")
            force = true;
        else if (arg === "--days" || arg.startsWith("--days=")) {
            const raw = arg === "--days" ? args[i + 1] : arg.slice("--days=".length);
            if (raw === undefined || !/^\d+$/.test(raw))
                return { error: usageError("--days needs a whole number of days") };
            days = Number(raw);
            if (arg === "--days")
                i += 1;
        }
        else if (arg === "--import") {
            importSeal = args[i + 1];
            if (importSeal === undefined)
                return { error: usageError("--import needs a base64 seal private key") };
            i += 1;
        }
        else if (arg.startsWith("--import=")) {
            importSeal = arg.slice("--import=".length);
            if (!importSeal)
                return { error: usageError("--import needs a base64 seal private key") };
        }
        else if (arg === "--file") {
            file = args[i + 1];
            if (file === undefined)
                return { error: usageError("--file needs a path") };
            i += 1;
        }
        else if (arg === "--api-base") {
            apiBase = args[i + 1];
            if (apiBase === undefined)
                return { error: usageError("--api-base needs a URL") };
            i += 1;
        }
        else if (arg === "--backend" || arg.startsWith("--backend=")) {
            const raw = arg === "--backend" ? args[i + 1] : arg.slice("--backend=".length);
            if (raw !== "github" && raw !== "supabase" && raw !== "mysql" && raw !== "postgres") {
                return { error: usageError("--backend must be github, supabase, mysql or postgres") };
            }
            backend = raw;
            if (arg === "--backend")
                i += 1;
        }
        else if (arg === "--api-url" || arg.startsWith("--api-url=")) {
            apiUrl = arg === "--api-url" ? args[i + 1] : arg.slice("--api-url=".length);
            if (apiUrl === undefined || apiUrl === "")
                return { error: usageError("--api-url needs the generated API base URL") };
            if (arg === "--api-url")
                i += 1;
        }
        else if (arg === "--target" || arg.startsWith("--target=")) {
            const raw = arg === "--target" ? args[i + 1] : arg.slice("--target=".length);
            if (raw !== "worker" && raw !== "vercel")
                return { error: usageError("--target must be worker or vercel") };
            apiTarget = raw;
            if (arg === "--target")
                i += 1;
        }
        else if (arg === "--role" || arg.startsWith("--role=")) {
            role = arg === "--role" ? args[i + 1] : arg.slice("--role=".length);
            if (role === undefined || role === "")
                return { error: usageError("--role needs a role name") };
            if (arg === "--role")
                i += 1;
        }
        else if (arg === "--out") {
            out = args[i + 1];
            if (out === undefined)
                return { error: usageError("--out needs a directory") };
            i += 1;
        }
        else if (arg === "--url") {
            supabaseUrl = args[i + 1];
            if (supabaseUrl === undefined)
                return { error: usageError("--url needs a Supabase project URL") };
            i += 1;
        }
        else if (arg === "--anon-key") {
            anonKey = args[i + 1];
            if (anonKey === undefined)
                return { error: usageError("--anon-key needs the Supabase anon (public) key") };
            i += 1;
        }
        else if (arg.startsWith("-")) {
            return { error: usageError(`unknown flag: ${arg}`) };
        }
        else {
            rest.push(arg);
        }
    }
    const dir = process.cwd();
    const { project, diagnostics } = loadProject(dir);
    if (hasErrors(diagnostics)) {
        process.stderr.write(`${formatDiagnostics(diagnostics, "", path.join(dir, "kelik.json"))}\n`);
        return { error: 1 };
    }
    const entry = file ?? project.entry;
    const { source, exitCode } = readInput(entry);
    if (source === null)
        return { error: exitCode };
    const { ast, diagnostics: parseDiagnostics } = parse(source);
    if (ast?.page === null || ast?.page === undefined || hasErrors(parseDiagnostics)) {
        printDiagnosticsHuman(parseDiagnostics, source, entry);
        return { error: 1 };
    }
    const allTables = extractDataSchema(ast.page);
    // LOCAL tables (spec 3.13) are compile-time content: kelik db
    // has nothing to create or manage for them.
    const tables = allTables.filter((t) => t.backend !== "local");
    if (tables.length === 0) {
        process.stderr.write(allTables.length > 0
            ? `Error: ${entry} declares only LOCAL tables (compile-time content). kelik db manages backend tables — declare DATA "table" GITHUB "owner/repo" for a database table.\n`
            : `Error: ${entry} declares no DATA tables. Add a DATA "table" GITHUB "owner/repo" block first.\n`);
        return { error: 1 };
    }
    if (tables.length < allTables.length) {
        process.stderr.write(`Note: skipping LOCAL table(s) ${allTables.filter((t) => t.backend === "local").map((t) => `"${t.name}"`).join(", ")} — compile-time content needs no database.\n`);
    }
    return {
        ctx: {
            dir,
            file: entry,
            tables,
            dataNodes: ast.page.data,
            projectData: project.data,
            json,
            apiBase,
            backend,
            apiUrl,
            apiTarget,
            role,
            out,
            supabaseUrl,
            anonKey,
            actions: ast.page.actions,
            functions: extractFunctions(ast.page),
            triggers: extractTriggers(ast.page),
            schedules: extractSchedules(ast.page),
            apis: extractApis(ast.page),
            projectSupabase: project.supabase,
            projectSql: project.sql,
            tablePrefix: project.database && (project.database.backend === "mysql" || project.database.backend === "postgres")
                ? (project.database.tablePrefix ?? "kelik_")
                : "",
            exportSeal,
            importSeal,
            regenSeal,
            force,
            days,
        },
        rest,
    };
}
/** The one repository all tables target (declared GITHUB or kelik.json). */
function dbRepoFor(ctx) {
    const declared = [...new Set(ctx.tables.map((t) => t.repo).filter((r) => r !== ""))];
    if (declared.length > 1) {
        process.stderr.write(`Error: DATA tables declare different repositories (${declared.join(", ")}). kelik db manages one repository per project; align the GITHUB values.\n`);
        return null;
    }
    const repo = ctx.projectData?.repo ?? declared[0];
    if (repo === undefined || repo === "") {
        process.stderr.write("Error: no repository known. Declare GITHUB \"owner/repo\" on the DATA block, or run kelik db create <name>.\n");
        return null;
    }
    return repo;
}
function dbTablesJson(ctx, visibility) {
    const tables = {};
    for (const table of ctx.tables) {
        tables[table.name] = { visibility, submit: table.submit };
    }
    return tables;
}
/**
 * Ensure the repository's schema.json publishes a seal key and the
 * matching private key is in the local secrets store. Cases:
 *   - schema has a sealKey + matching local pair → reuse both.
 *   - schema has a sealKey, no local pair → keep the published
 *     key, warn (unseal needs `kelik db sealkey --import`).
 *   - schema has a sealKey, local pair differs → keep the
 *     published key, warn (never silently overwrite it).
 *   - no sealKey → reuse the local pair or generate one, store
 *     it locally (0600, gitignored) and publish the public key.
 * Returns the published public key and human-readable notes.
 */
async function ensureSchemaSealKey(ctx, client, owner, name, repoFull) {
    const notes = [];
    const schema = await client.getFile(owner, name, "schema.json");
    const published = schema === null ? null : schemaSealKey(schema.text);
    const local = getSealKeyPair(ctx.dir, repoFull);
    if (published !== null) {
        if (local !== null && local.publicKey === published) {
            return { sealKey: published, localPair: local, notes };
        }
        if (local === null) {
            notes.push("schema.json already publishes a seal key, but no matching private key is stored locally — sealed submissions cannot be opened until you run kelik db sealkey --import <backup> (or --regen, which orphans pending sealed values).");
        }
        else {
            notes.push("the locally stored seal key does not match the seal key published in schema.json — the published key was kept. Import the matching private key, or run kelik db sealkey --regen to rotate deliberately.");
        }
        return { sealKey: published, localPair: null, notes };
    }
    const pair = local ?? (await generateSealKeypair());
    if (local === null)
        storeSealKeyPair(ctx.dir, repoFull, pair);
    if (schema === null) {
        await client.putFile(owner, name, "schema.json", schemaFileJson(ctx.tables, pair.publicKey), "Kelik Data schema");
    }
    else {
        let parsed;
        try {
            parsed = JSON.parse(schema.text);
        }
        catch {
            throw new Error("schema.json in the repository is not valid JSON; fix it before adding a seal key.");
        }
        parsed.sealKey = pair.publicKey;
        await client.putFile(owner, name, "schema.json", `${JSON.stringify(parsed, null, 2)}\n`, "Kelik Data: publish seal key", { sha: schema.sha });
    }
    notes.push("seal key published in schema.json; the private key is stored only in .kelik-secrets.json (gitignored) — back it up with kelik db sealkey --export.");
    return { sealKey: pair.publicKey, localPair: pair, notes };
}
/** Sealed-pending + plaintext-PRIVATE counts across all tables. */
async function dbSealCounts(ctx, client, owner, name) {
    let sealedPending = 0;
    let unsealedPrivate = 0;
    for (const table of ctx.tables) {
        const file = await client.getFile(owner, name, `data/${table.name}.json`);
        const records = file === null ? [] : parseTableFile(file.text, table.name).records;
        sealedPending += countSealedPending(table, records);
        unsealedPrivate += countUnsealed(table, records);
    }
    return { sealedPending, unsealedPrivate };
}
/**
 * Supabase backend (spec 3.7): `kelik db create --backend
 * supabase` generates the Postgres migration (tables, RLS,
 * realtime, RPCs), the Stripe webhook Edge Function snippet and
 * a setup guide, and records the connection in kelik.json. The
 * Supabase project itself is created by the owner (free tier) —
 * Kelik never holds a service-role key.
 */
function supabaseTablesOf(ctx) {
    return ctx.tables.filter((t) => t.backend === "supabase");
}
function isSupabaseDb(ctx) {
    return ctx.backend === "supabase" || (ctx.backend === undefined && supabaseTablesOf(ctx).length > 0);
}
/* ------------------------------------------------------------------ */
/* MySQL/PostgreSQL backends (spec 3.8): generated schema + API.     */
/* ------------------------------------------------------------------ */
function sqlTablesOf(ctx) {
    return ctx.tables.filter((t) => t.backend === "mysql" || t.backend === "postgres");
}
function sqlDialectOf(ctx) {
    if (ctx.backend === "mysql" || ctx.backend === "postgres")
        return ctx.backend;
    const table = sqlTablesOf(ctx)[0];
    return table?.backend === "mysql" || table?.backend === "postgres" ? table.backend : null;
}
function isSqlDb(ctx) {
    if (ctx.backend === "mysql" || ctx.backend === "postgres")
        return true;
    return ctx.backend === undefined && sqlTablesOf(ctx).length > 0 && supabaseTablesOf(ctx).length === 0;
}
function sqlApiUrlOf(ctx, tables) {
    return (ctx.apiUrl ?? tables.find((t) => t.sql?.apiUrl)?.sql?.apiUrl ?? ctx.projectSql?.apiUrl ?? "").replace(/\/+$/, "");
}
function validApiUrl(url) {
    try {
        const parsed = new URL(url);
        if (parsed.protocol === "https:")
            return true;
        return (parsed.protocol === "http:" &&
            (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]"));
    }
    catch {
        return false;
    }
}
function commandDbCreateSql(ctx, migrate = false) {
    const dialect = sqlDialectOf(ctx);
    if (dialect === null) {
        process.stderr.write("Error: no MySQL/PostgreSQL backend selected. Pass --backend mysql or --backend postgres.\n");
        return 1;
    }
    const tables = ctx.tables.filter((t) => t.backend === dialect);
    if (tables.length === 0) {
        process.stderr.write(`Error: no ${dialect.toUpperCase()} tables declared. Write DATA "orders" ${dialect.toUpperCase()} "https://api.example.com" first.\n`);
        return 1;
    }
    const apiUrl = sqlApiUrlOf(ctx, tables);
    if (apiUrl !== "" && !validApiUrl(apiUrl)) {
        process.stderr.write(`Error: --api-url must be an https URL (loopback http is allowed for development): ${apiUrl}\n`);
        return 1;
    }
    const seedResult = validatedSeeds(ctx);
    if ("error" in seedResult) {
        process.stderr.write(`Error: ${seedResult.error}\n`);
        return 1;
    }
    const target = ctx.apiTarget ?? "vercel";
    const outRoot = path.join(ctx.dir, ctx.out ?? "kelik-sql");
    mkdirSync(outRoot, { recursive: true });
    const schemaPath = path.join(outRoot, "schema.sql");
    writeFileSync(schemaPath, generateSqlSchema(tables, dialect, ctx.tablePrefix) + generateSeedSql(tables, seedResult.seeds, dialect, ctx.tablePrefix), "utf8");
    const written = [];
    for (const [rel, content] of Object.entries(generateSqlApiFiles(tables, dialect, target, ctx.tablePrefix))) {
        const dest = path.join(outRoot, rel);
        mkdirSync(path.dirname(dest), { recursive: true });
        writeFileSync(dest, content, "utf8");
        written.push(rel);
    }
    const deploySteps = target === "vercel"
        ? [
            "3. Deploy the API (Vercel):",
            "   - `cd kelik-sql && npm install`",
            "   - Set environment variables: `DATABASE_URL` (your database connection string) and `KELIK_API_SECRET` (32+ random characters).",
            "   - `vercel deploy --prod` (or import the folder in the Vercel dashboard).",
            "   - Your API base URL is `https://<your-project>.vercel.app/api/kelik`.",
        ]
        : [
            "3. Deploy the API (Cloudflare Worker):",
            "   - `wrangler hyperdrive create kelik-db --connection-string=\"<your connection string>\"`, then paste the returned id into `wrangler.toml`.",
            "   - `wrangler secret put KELIK_API_SECRET` (32+ random characters).",
            "   - `cd kelik-sql && npm install && wrangler deploy`.",
            "   - Your API base URL is `https://<your-worker>.workers.dev`.",
        ];
    const guidePath = path.join(outRoot, "SETUP.md");
    writeFileSync(guidePath, [
        `# Kelik Data on ${dialect === "mysql" ? "MySQL" : "PostgreSQL"} — setup`,
        "",
        "The browser never talks to your database directly. It calls the generated",
        "API over HTTPS; the API is the only client that holds database credentials.",
        "",
        "1. Run `schema.sql` once against your database (it uses CREATE TABLE IF NOT",
        "   EXISTS, so re-running is safe; new tables and indexes apply, column",
        "   changes to existing tables need a reviewed ALTER TABLE).",
        "2. Create your owner user:",
        "   - `KELIK_USER_PASSWORD='<choose a strong password>' kelik db user add owner@example.com --role owner`",
        "   - Run the generated `users.sql` against your database.",
        ...deploySteps,
        "4. Record the API URL and recompile:",
        apiUrl !== ""
            ? `   - Done: kelik.json now records sql.apiUrl = ${apiUrl}. Run \`kelik compile\` / \`kelik build\`.`
            : "   - `kelik db create --backend " + dialect + " --api-url <your API base URL>` (records it in kelik.json), then `kelik compile`.",
        "5. Check the API: `kelik db status --backend " + dialect + "` (hits `<api>/health`).",
        "",
        "Security: DATABASE_URL and KELIK_API_SECRET live only in the API's",
        "environment — never in Kelik source, kelik.json or the page. The API",
        "binds every value as a SQL parameter, enforces the PERMIT matrix,",
        "strips PRIVATE fields from public reads, and forces queue submissions",
        "to status=pending. ENCRYPTED fields stay ciphertext end to end.",
        "",
    ].join("\n"), "utf8");
    if (apiUrl !== "")
        writeProjectSql(ctx.dir, { apiUrl });
    if (ctx.json) {
        process.stdout.write(`${JSON.stringify({
            ok: true,
            backend: dialect,
            target,
            apiUrl: apiUrl === "" ? null : apiUrl,
            schema: path.relative(ctx.dir, schemaPath),
            files: written,
            guide: path.relative(ctx.dir, guidePath),
            tables: tables.map((t) => t.name),
            migrated: migrate,
        }, null, 2)}\n`);
        return 0;
    }
    process.stdout.write(`${migrate ? "SQL schema + API regenerated" : "SQL schema + API generated"} for ${dialect}:\n` +
        `  Schema: ${path.relative(ctx.dir, schemaPath)}\n` +
        written.map((f) => `  API: ${path.relative(ctx.dir, path.join(outRoot, f))}\n`).join("") +
        `  Setup guide: ${path.relative(ctx.dir, guidePath)}\n` +
        (apiUrl !== ""
            ? `API URL recorded in kelik.json (public configuration only).\n\nNext: run schema.sql, create your owner user, deploy the API — full steps in the setup guide.\n`
            : `Next: run schema.sql, create your owner user, deploy the API, then re-run with --api-url <your API base URL>. Full steps in the setup guide.\n`));
    return 0;
}
async function commandDbStatusSql(ctx) {
    const dialect = sqlDialectOf(ctx) ?? "postgres";
    const tables = ctx.tables.filter((t) => t.backend === dialect);
    const apiUrl = sqlApiUrlOf(ctx, tables.length > 0 ? tables : sqlTablesOf(ctx));
    if (apiUrl === "") {
        process.stderr.write(`Error: no generated-API URL known. Run kelik db create --backend ${dialect} --api-url <url> first.\n`);
        return 1;
    }
    try {
        const res = await fetch(`${apiUrl}/health`);
        const body = (await res.json().catch(() => null));
        if (!res.ok || body?.ok !== true) {
            process.stderr.write(`Error: API health check failed (HTTP ${res.status}) at ${apiUrl}/health. Is the API deployed and the database reachable?\n`);
            return 1;
        }
        if (ctx.json) {
            process.stdout.write(`${JSON.stringify({ ok: true, backend: body.backend ?? dialect, apiUrl, tables: body.tables ?? [] }, null, 2)}\n`);
            return 0;
        }
        process.stdout.write(`Generated API: ${apiUrl}\n  Backend: ${body.backend ?? dialect}\n  Tables: ${(body.tables ?? []).join(", ") || "(none reported)"}\n  Health: OK (database reachable)\n`);
        return 0;
    }
    catch (err) {
        process.stderr.write(`Error: could not reach ${apiUrl}/health — ${err instanceof Error ? err.message : String(err)}\n`);
        return 1;
    }
}
async function commandDbUserAdd(ctx, emailRaw) {
    const dialect = sqlDialectOf(ctx);
    if (dialect === null) {
        process.stderr.write("Error: db user add needs a MySQL/PostgreSQL backend (--backend mysql|postgres).\n");
        return 1;
    }
    const email = emailRaw.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        process.stderr.write(`Error: "${emailRaw}" is not an email address.\n`);
        return 1;
    }
    const role = (ctx.role ?? "staff").trim().toLowerCase();
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(role)) {
        process.stderr.write(`Error: role "${role}" must be a short lowercase word (owner, staff, kitchen, …).\n`);
        return 1;
    }
    const password = process.env.KELIK_USER_PASSWORD ?? (await promptSecret(`Password for ${email}: `));
    if (!password) {
        process.stderr.write("Error: set KELIK_USER_PASSWORD or run in a terminal to be prompted. The password is hashed locally and never stored.\n");
        return 1;
    }
    if (password.length < 8) {
        process.stderr.write("Error: password must be at least 8 characters.\n");
        return 1;
    }
    const salt = randomBytes(16);
    const hash = pbkdf2Sync(password, salt, 600000, 32, "sha256");
    const stored = `pbkdf2$600000$${salt.toString("base64")}$${hash.toString("base64")}`;
    const q = dialect === "mysql" ? "`" : '"';
    const esc = (value) => value.replace(/'/g, "''");
    const insert = `INSERT INTO ${q}kelik_users${q} (${q}id${q}, ${q}email${q}, ${q}password_hash${q}, ${q}role${q}) ` +
        `VALUES ('${esc(randomUUID())}', '${esc(email)}', '${esc(stored)}', '${esc(role)}');`;
    const outRoot = path.join(ctx.dir, ctx.out ?? "kelik-sql");
    mkdirSync(outRoot, { recursive: true });
    const usersPath = path.join(outRoot, "users.sql");
    const header = "-- Kelik Data (spec 3.8): API users. Run against your database once per user.\n-- Passwords are salted PBKDF2 hashes; the plaintext never leaves your machine.\n";
    const existing = existsSync(usersPath) ? readFileSync(usersPath, "utf8") : header;
    writeFileSync(usersPath, `${existing.replace(/\n*$/, "\n")}${insert}\n`, { encoding: "utf8", mode: 0o600 });
    try {
        chmodSync(usersPath, 0o600);
    }
    catch {
        /* best effort: the file holds password hashes */
    }
    if (ctx.json) {
        process.stdout.write(`${JSON.stringify({ ok: true, backend: dialect, email, role, file: path.relative(ctx.dir, usersPath) }, null, 2)}\n`);
        return 0;
    }
    process.stdout.write(`User insert written: ${path.relative(ctx.dir, usersPath)} (${email}, role ${role}).\nNext: run that SQL against your database, then sign in on the page.\n`);
    return 0;
}
function commandDbCreateSupabase(ctx) {
    const tables = supabaseTablesOf(ctx);
    if (tables.length === 0) {
        process.stderr.write('Error: no SUPABASE tables declared. Write DATA "orders" SUPABASE "https://your-ref.supabase.co" first (or drop --backend supabase for the GitHub backend).\n');
        return 1;
    }
    const url = ctx.supabaseUrl ??
        tables.find((t) => t.supabase?.url)?.supabase?.url ??
        ctx.projectSupabase?.url ??
        "";
    const anonKey = ctx.anonKey ??
        tables.find((t) => t.supabase?.anonKey)?.supabase?.anonKey ??
        ctx.projectSupabase?.anonKey ??
        "";
    if (url === "" || anonKey === "") {
        process.stderr.write("Error: Supabase connection incomplete. Pass --url https://your-ref.supabase.co --anon-key <anon key>, declare SUPABASE/ANONKEY in the DATA block, or add a \"supabase\" entry to kelik.json. Find both in Supabase → Settings → API (anon/public key — never the service_role secret).\n");
        return 1;
    }
    if (isSupabaseSecretKey(anonKey)) {
        process.stderr.write("Error: that is a Supabase secret key. Kelik only ever uses the anon (public) key — row-level security is the boundary. Rotate the secret key in the Supabase dashboard: it must be treated as exposed.\n");
        return 1;
    }
    const seedResult = validatedSeeds(ctx);
    if ("error" in seedResult) {
        process.stderr.write(`Error: ${seedResult.error}\n`);
        return 1;
    }
    const resolvedTables = tables.map((t) => ({
        ...t,
        supabase: { url: url.replace(/\/+$/, ""), anonKey },
    }));
    const migration = generateMigration(resolvedTables, ctx.actions, {
        functions: ctx.functions,
        triggers: ctx.triggers,
        schedules: ctx.schedules,
        apis: ctx.apis,
    }) + generateSupabaseSeedSql(resolvedTables, seedResult.seeds);
    const outDir = path.join(ctx.dir, ctx.out ?? path.join("supabase", "migrations"));
    mkdirSync(outDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const migrationPath = path.join(outDir, `${stamp}_kelik_data.sql`);
    writeFileSync(migrationPath, migration, "utf8");
    // Spec 3.8: FUNCTION scaffolds (supabase/functions/kelik-<name>/)
    // and the API.md document for API declarations.
    const functionPaths = [];
    for (const fn of ctx.functions) {
        const dir = path.join(ctx.dir, "supabase", "functions", `kelik-${fn.name}`);
        mkdirSync(dir, { recursive: true });
        const fnFile = path.join(dir, "index.ts");
        writeFileSync(fnFile, edgeFunctionScaffold(fn, resolvedTables.find((t) => t.name === fn.table)), "utf8");
        functionPaths.push(path.relative(ctx.dir, fnFile));
    }
    let apiDocPath = null;
    if (ctx.apis.length > 0) {
        apiDocPath = path.join(ctx.dir, "supabase", "API.md");
        writeFileSync(apiDocPath, apiDoc(resolvedTables, ctx.apis, url), "utf8");
    }
    const queueTable = resolvedTables.find((t) => t.submit === "queue") ?? resolvedTables[0];
    const fnDir = path.join(ctx.dir, "supabase", "functions", "kelik-stripe-webhook");
    mkdirSync(fnDir, { recursive: true });
    const fnPath = path.join(fnDir, "index.ts");
    writeFileSync(fnPath, stripeWebhookSnippet(queueTable?.name ?? "orders"), "utf8");
    const guidePath = path.join(ctx.dir, "supabase", "KELIK-SETUP.md");
    writeFileSync(guidePath, [
        "# Kelik Data on Supabase — 3-minute setup",
        "",
        `Project: ${url}`,
        "",
        "1. Open your Supabase project → SQL Editor, paste the migration below (or run `supabase db push` with the Supabase CLI), and click Run:",
        `   - ${path.relative(ctx.dir, migrationPath)}`,
        "2. Authentication → Providers: enable Email. Create your owner user (Authentication → Users → Add user), then in Table Editor → profiles set that user's role to `owner`. Add staff/kitchen users the same way.",
        "3. (Payments) Stripe dashboard → Payment Links: create a link per price; put the URLs in your PAYMENT block. For server-verified payment confirmation deploy the webhook:",
        "   - `supabase functions deploy kelik-stripe-webhook --no-verify-jwt`",
        "   - `supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_... STRIPE_SECRET_KEY=sk_...`",
        "   - Stripe → Developers → Webhooks: add the function URL, subscribe to `checkout.session.completed`.",
        ...(ctx.functions.length > 0
            ? [
                "4. (Functions) Your FUNCTION declarations generated Edge Function scaffolds — complete the TODO handler in each, then deploy:",
                ...ctx.functions.map((fn) => `   - ${path.join("supabase", "functions", `kelik-${fn.name}`, "index.ts")} → \`supabase functions deploy kelik-${fn.name}\``),
                ...(ctx.triggers.length > 0
                    ? ["   Triggers: the migration's trigger SQL calls these functions when rows change. Enable the pg_net extension (Database → Extensions), then paste the service-role key over `<SERVICE_ROLE_KEY>` in the trigger SQL before running it — the key goes into your SQL editor only, never into Kelik source."]
                    : []),
                ...(ctx.schedules.length > 0
                    ? ["   Schedules: the migration registers pg_cron jobs that call the functions on their cron expressions. Enable the pg_cron + pg_net extensions, and paste the service-role key over `<SERVICE_ROLE_KEY>` in the schedule SQL the same way."]
                    : []),
            ]
            : []),
        ...(apiDocPath !== null
            ? [`${ctx.functions.length > 0 ? "5" : "4"}. (API) Your API declarations are documented in ${path.relative(ctx.dir, apiDocPath)} — endpoints, curl examples and rate-limit guidance.`]
            : []),
        `${ctx.functions.length > 0 || apiDocPath !== null ? "6" : "4"}. Compile and deploy your Kelik page. Sign in on the page with the owner email/password.`,
        "",
        "Costs: the Supabase free tier covers a small business (500 MB database, realtime, auth). Free projects pause after 7 days without activity — a trading business will not pause; `kelik db status --backend supabase` pings the project. Growth path is Supabase Pro ($25/mo) on the owner's own account. Stripe charges per successful payment only.",
        "",
        "Security: the anon key in kelik.json/your page is public by design — the generated row-level-security policies decide what it may do. Never put the service_role secret key in Kelik source, kelik.json or the page (the compiler rejects it, KL3030).",
        "",
    ].join("\n"), "utf8");
    writeProjectSupabase(ctx.dir, { url, anonKey });
    if (ctx.json) {
        process.stdout.write(`${JSON.stringify({
            ok: true,
            backend: "supabase",
            url,
            migration: path.relative(ctx.dir, migrationPath),
            webhook: path.relative(ctx.dir, fnPath),
            guide: path.relative(ctx.dir, guidePath),
            tables: resolvedTables.map((t) => t.name),
            actions: ctx.actions.map((a) => a.name),
            functions: functionPaths,
            triggers: ctx.triggers.map((t) => `${t.event} ${t.table} ${t.call}`),
            schedules: ctx.schedules.map((s) => s.name),
            apis: ctx.apis.map((a) => `${a.table}:${a.access}`),
            ...(apiDocPath !== null ? { apiDoc: path.relative(ctx.dir, apiDocPath) } : {}),
        }, null, 2)}\n`);
        return 0;
    }
    process.stdout.write(`Supabase migration written: ${path.relative(ctx.dir, migrationPath)}\n` +
        `Stripe webhook snippet: ${path.relative(ctx.dir, fnPath)}\n` +
        (functionPaths.length > 0 ? `Edge Function scaffolds: ${functionPaths.join(", ")}\n` : "") +
        (apiDocPath !== null ? `API documentation: ${path.relative(ctx.dir, apiDocPath)}\n` : "") +
        `Setup guide: ${path.relative(ctx.dir, guidePath)}\n` +
        `Connection recorded in kelik.json (anon key only — safe to commit).\n\n` +
        `Next: Supabase → SQL Editor → paste the migration → Run. Then create your owner user and set its profiles.role to "owner". Full steps in the setup guide.\n`);
    return 0;
}
async function commandDbStatusSupabase(ctx) {
    const tables = supabaseTablesOf(ctx);
    const url = ctx.supabaseUrl ?? tables.find((t) => t.supabase?.url)?.supabase?.url ?? ctx.projectSupabase?.url ?? "";
    const anonKey = ctx.anonKey ?? tables.find((t) => t.supabase?.anonKey)?.supabase?.anonKey ?? ctx.projectSupabase?.anonKey ?? "";
    if (url === "" || anonKey === "") {
        process.stderr.write("Error: no Supabase connection known. Run kelik db create --backend supabase first.\n");
        return 1;
    }
    const base = url.replace(/\/+$/, "");
    const counts = [];
    for (const table of tables) {
        try {
            const res = await fetch(`${base}/rest/v1/${table.name.replace(/-/g, "_")}?select=id`, {
                headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, Prefer: "count=exact", Range: "0-0" },
            });
            if (!res.ok) {
                counts.push({ name: table.name, records: null, error: `HTTP ${res.status} (migration applied?)` });
                continue;
            }
            const range = res.headers.get("content-range") ?? "";
            const total = range.includes("/") ? Number(range.split("/")[1]) : null;
            counts.push({ name: table.name, records: Number.isFinite(total) ? total : null });
        }
        catch (err) {
            counts.push({ name: table.name, records: null, error: err instanceof Error ? err.message : String(err) });
        }
    }
    if (ctx.json) {
        process.stdout.write(`${JSON.stringify({ ok: true, backend: "supabase", url: base, tables: counts }, null, 2)}\n`);
        return 0;
    }
    process.stdout.write(`Supabase project: ${base}\n`);
    for (const c of counts) {
        process.stdout.write(c.records === null
            ? `  ${c.name}: unreachable${c.error ? ` — ${c.error}` : ""}\n`
            : `  ${c.name}: ${c.records} record(s) visible to the anon key\n`);
    }
    process.stdout.write("Note: counts use the anon key, so RLS-private tables report 0 until staff sign in on the page.\n");
    return 0;
}
/**
 * RECORD seeds (spec 3.10) for every table, validated against the
 * schema. Returns an error message instead of seeds when a seed
 * record is invalid (the compiler reports the same problems as
 * KL3077–KL3082; db create refuses to write invalid data).
 */
function validatedSeeds(ctx) {
    const seeds = new Map();
    const now = new Date().toISOString();
    for (const node of ctx.dataNodes) {
        if (node.records.length === 0)
            continue;
        const table = ctx.tables.find((t) => t.name === node.name);
        if (table === undefined)
            continue;
        const records = seedRecords(node, now);
        for (const record of records) {
            const problems = validateRecordValues(table, record.fields);
            if (problems.length > 0) {
                return {
                    error: `RECORD seed ${record.id} for table "${table.name}" is invalid: ${problems.join("; ")}. Run kelik check for the coded diagnostics.`,
                };
            }
        }
        seeds.set(table.name, records);
    }
    return { seeds };
}
async function commandDbCreate(ctx, nameArg) {
    if (isSqlDb(ctx))
        return commandDbCreateSql(ctx);
    if (isSupabaseDb(ctx))
        return commandDbCreateSupabase(ctx);
    const client = await dbClient(ctx.apiBase);
    if (client === null)
        return 1;
    try {
        const user = await client.getAuthenticatedUser();
        const declared = [...new Set(ctx.tables.map((t) => t.repo).filter((r) => r !== ""))];
        if (declared.length > 1) {
            process.stderr.write(`Error: DATA tables declare different repositories (${declared.join(", ")}). kelik db manages one repository per project; align the GITHUB values.\n`);
            return 1;
        }
        let repoFull;
        if (declared.length === 1) {
            repoFull = declared[0];
            const { owner } = splitRepo(repoFull);
            if (owner !== user.login) {
                process.stderr.write(`Error: DATA declares ${repoFull}, but the token belongs to ${user.login}. kelik db create makes repositories under the token's account — change GITHUB to "${user.login}/…" or use a token for ${owner}.\n`);
                return 1;
            }
        }
        else {
            if (nameArg === undefined) {
                return usageError('db create needs a name: kelik db create "<name>" (the repository becomes kelik-db-<name>)');
            }
            const slug = nameArg.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
            if (slug === "")
                return usageError(`invalid database name: ${nameArg}`);
            repoFull = `${user.login}/kelik-db-${slug}`;
        }
        const { owner, name } = splitRepo(repoFull);
        const seedResult = validatedSeeds(ctx);
        if ("error" in seedResult) {
            process.stderr.write(`Error: ${seedResult.error}\n`);
            return 1;
        }
        let repoInfo;
        let created = false;
        try {
            repoInfo = await client.createRepo(name, { private: true });
            created = true;
        }
        catch (err) {
            if (err instanceof GitHubError && err.status === 422) {
                repoInfo = await client.getRepo(owner, name);
            }
            else {
                throw err;
            }
        }
        // Publish the owner seal key (generating + storing the
        // keypair locally on first run) so PR submissions can seal
        // PRIVATE fields from the very first submission.
        const seal = await ensureSchemaSealKey(ctx, client, owner, name, repoFull);
        const createdFiles = [];
        const seededTables = [];
        for (const table of ctx.tables) {
            const existing = await client.getFile(owner, name, `data/${table.name}.json`);
            if (existing === null) {
                const seeds = seedResult.seeds.get(table.name) ?? [];
                await client.putFile(owner, name, `data/${table.name}.json`, tableFileJson(seeds.length > 0 ? { kelikData: 1, table: table.name, records: seeds } : emptyTableFile(table)), seeds.length > 0
                    ? `Kelik Data table ${table.name} with ${seeds.length} seed record(s)`
                    : `Kelik Data table ${table.name}`);
                createdFiles.push(`data/${table.name}.json`);
                if (seeds.length > 0)
                    seededTables.push(`${table.name} (${seeds.length})`);
            }
        }
        const protection = await client.protectBranch(owner, name, repoInfo.defaultBranch);
        const visibility = repoInfo.private ? "private" : "public";
        writeProjectData(ctx.dir, { repo: repoFull, tables: dbTablesJson(ctx, visibility) });
        const result = {
            repo: repoFull,
            url: `https://github.com/${repoFull}`,
            created,
            visibility,
            tables: ctx.tables.map((t) => t.name),
            createdFiles,
            seededTables,
            branchProtection: protection,
            sealKey: seal.sealKey,
            sealPrivateKeyStored: seal.localPair !== null ? ".kelik-secrets.json (gitignored, never committed)" : null,
            sealNotes: seal.notes,
            kelikJson: "connection written to kelik.json (no secrets)",
            sourceNote: declared.length === 1
                ? null
                : `update the DATA block to GITHUB "${repoFull}" so the compiled page reads this repository`,
        };
        if (ctx.json) {
            process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        }
        else {
            process.stdout.write(`${created ? "Created" : "Found existing"} ${visibility} repository ${repoFull} (https://github.com/${repoFull})\n`);
            process.stdout.write(`Tables: ${result.tables.join(", ")}\n`);
            if (seededTables.length > 0) {
                process.stdout.write(`Seeded from RECORD blocks: ${seededTables.join(", ")}\n`);
            }
            process.stdout.write(`Branch protection: ${protection.detail}\n`);
            if (seal.sealKey !== null) {
                process.stdout.write(`Seal key: ${seal.sealKey} (published in schema.json)\n`);
            }
            for (const note of seal.notes)
                process.stdout.write(`Note: ${note}\n`);
            process.stdout.write("Connection written to kelik.json (repository + table settings only, no secrets).\n");
            if (result.sourceNote)
                process.stdout.write(`Next: ${result.sourceNote}.\n`);
        }
        return 0;
    }
    catch (err) {
        process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
        return 1;
    }
}
async function commandDbMigrate(ctx) {
    if (isSqlDb(ctx))
        return commandDbCreateSql(ctx, true);
    if (isSupabaseDb(ctx))
        return commandDbCreateSupabase(ctx);
    const repoFull = dbRepoFor(ctx);
    if (repoFull === null)
        return 1;
    const client = await dbClient(ctx.apiBase);
    if (client === null)
        return 1;
    try {
        const { owner, name } = splitRepo(repoFull);
        const repoInfo = await client.getRepo(owner, name);
        const visibility = repoInfo.private ? "private" : "public";
        const existing = await client.getFile(owner, name, "schema.json");
        let oldTables = {};
        if (existing !== null) {
            try {
                const parsed = JSON.parse(existing.text);
                oldTables = parsed.tables ?? {};
            }
            catch {
                process.stderr.write("Error: schema.json in the repository is not valid JSON; fix it before migrating.\n");
                return 1;
            }
        }
        const changes = [];
        const newTables = {};
        for (const table of ctx.tables) {
            const old = oldTables[table.name];
            const schemaObject = tableSchemaObject(table);
            if (old === undefined) {
                changes.push(`table "${table.name}": new table`);
            }
            else {
                const oldByName = new Map(old.fields.map((f) => [f.name, f]));
                for (const field of table.fields) {
                    const before = oldByName.get(field.name);
                    if (before === undefined) {
                        changes.push(`table "${table.name}": field "${field.name}" added`);
                    }
                    else if (before.removed) {
                        changes.push(`table "${table.name}": field "${field.name}" restored`);
                    }
                    else if (before.type !== field.type ||
                        before.private !== field.private ||
                        before.required !== field.required) {
                        changes.push(`table "${table.name}": field "${field.name}" changed (${before.type}${before.private ? " PRIVATE" : ""} → ${field.type}${field.private ? " PRIVATE" : ""}) — stored values are kept as-is`);
                    }
                }
                // Removed fields stay in the schema, marked removed; their
                // stored values are never deleted.
                for (const before of old.fields) {
                    if (!table.fields.some((f) => f.name === before.name) && !before.removed) {
                        changes.push(`table "${table.name}": field "${before.name}" removed from source (kept in schema, data preserved)`);
                        schemaObject.fields.push({ ...before, removed: true });
                    }
                    else if (before.removed && !table.fields.some((f) => f.name === before.name)) {
                        schemaObject.fields.push(before);
                    }
                }
            }
            newTables[table.name] = schemaObject;
        }
        for (const [tableName, old] of Object.entries(oldTables)) {
            if (!ctx.tables.some((t) => t.name === tableName)) {
                changes.push(`table "${tableName}": not in source (kept in schema, data preserved)`);
                newTables[tableName] = old;
            }
        }
        // The published seal key survives migrations; a schema that
        // gains PRIVATE fields without one gets a fresh keypair
        // (private half stored locally, never committed).
        let sealKey = existing === null ? null : schemaSealKey(existing.text);
        if (sealKey === null && ctx.tables.some((t) => t.fields.some((f) => f.private))) {
            const pair = getSealKeyPair(ctx.dir, repoFull) ?? (await generateSealKeypair());
            storeSealKeyPair(ctx.dir, repoFull, pair);
            sealKey = pair.publicKey;
            changes.push("seal key created and published (private key in .kelik-secrets.json — back it up with kelik db sealkey --export)");
        }
        const sortedNames = Object.keys(newTables).sort();
        const ordered = {};
        for (const tableName of sortedNames)
            ordered[tableName] = newTables[tableName];
        const schemaObj = { kelikData: 1, tables: ordered };
        if (sealKey !== null)
            schemaObj.sealKey = sealKey;
        // The password verifier survives migrations too.
        const verifier = existing === null ? null : schemaVerifier(existing.text);
        if (verifier !== null)
            schemaObj.verifier = verifier;
        const newSchemaJson = `${JSON.stringify(schemaObj, null, 2)}\n`;
        const schemaChanged = existing === null || existing.text !== newSchemaJson;
        const seedResult = validatedSeeds(ctx);
        if ("error" in seedResult) {
            process.stderr.write(`Error: ${seedResult.error}\n`);
            return 1;
        }
        const createdFiles = [];
        for (const table of ctx.tables) {
            const file = await client.getFile(owner, name, `data/${table.name}.json`);
            if (file === null) {
                const seeds = seedResult.seeds.get(table.name) ?? [];
                await client.putFile(owner, name, `data/${table.name}.json`, tableFileJson(seeds.length > 0 ? { kelikData: 1, table: table.name, records: seeds } : emptyTableFile(table)), seeds.length > 0
                    ? `Kelik Data table ${table.name} with ${seeds.length} seed record(s)`
                    : `Kelik Data table ${table.name}`);
                createdFiles.push(`data/${table.name}.json`);
            }
        }
        if (schemaChanged) {
            await client.putFile(owner, name, "schema.json", newSchemaJson, `Kelik schema migration: ${changes.length} change(s)`, { sha: existing?.sha });
        }
        writeProjectData(ctx.dir, { repo: repoFull, tables: dbTablesJson(ctx, visibility) });
        const result = {
            repo: repoFull,
            visibility,
            changes,
            createdFiles,
            schemaCommitted: schemaChanged,
            sealKey,
            upToDate: !schemaChanged && createdFiles.length === 0,
        };
        if (ctx.json) {
            process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        }
        else if (result.upToDate) {
            process.stdout.write(`Database ${repoFull} is already up to date.\n`);
        }
        else {
            process.stdout.write(`Migrated ${repoFull}:\n`);
            for (const change of changes)
                process.stdout.write(`  - ${change}\n`);
            for (const file of createdFiles)
                process.stdout.write(`  - created ${file}\n`);
            process.stdout.write("Records were preserved; removed fields keep their stored values.\n");
        }
        return 0;
    }
    catch (err) {
        process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
        return 1;
    }
}
async function commandDbStatus(ctx) {
    if (isSqlDb(ctx))
        return commandDbStatusSql(ctx);
    if (isSupabaseDb(ctx))
        return commandDbStatusSupabase(ctx);
    const repoFull = dbRepoFor(ctx);
    if (repoFull === null)
        return 1;
    // Status works without a token on public repositories.
    const token = process.env.KELIK_GITHUB_TOKEN ?? (await promptToken());
    const client = new GitHubClient({ token: token ?? undefined, apiBase: ctx.apiBase ?? process.env.KELIK_GITHUB_API });
    try {
        const { owner, name } = splitRepo(repoFull);
        const repoInfo = await client.getRepo(owner, name);
        const visibility = repoInfo.private ? "private" : "public";
        const schemaFile = await client.getFile(owner, name, "schema.json");
        let repoTables = {};
        if (schemaFile !== null) {
            try {
                repoTables = JSON.parse(schemaFile.text).tables ?? {};
            }
            catch {
                repoTables = {};
            }
        }
        const tables = [];
        for (const table of ctx.tables) {
            const file = await client.getFile(owner, name, `data/${table.name}.json`);
            let records = [];
            let dropped = 0;
            let parseError = null;
            if (file !== null) {
                try {
                    const parsed = parseTableFileDetailed(file.text, table.name, table);
                    records = parsed.file.records;
                    dropped = parsed.dropped;
                }
                catch (err) {
                    parseError = err instanceof Error ? err.message : String(err);
                }
            }
            const repoTable = repoTables[table.name];
            const inSync = repoTable !== undefined &&
                tableSchemaHash({
                    ...table,
                    fields: repoTable.fields
                        .filter((f) => !f.removed)
                        .map((f) => ({ name: f.name, type: f.type, private: f.private, required: f.required })),
                    submit: repoTable.submit === "pr" ? "pr" : "direct",
                    visibility: repoTable.visibility === "public" ? "public" : "private",
                }) === tableSchemaHash(table);
            tables.push({
                name: table.name,
                records: visibleRecords(records).length,
                tombstones: records.filter((r) => r.deleted === true).length,
                droppedInvalid: dropped,
                parseError,
                unsealedPrivate: countUnsealed(table, records),
                sealedPending: countSealedPending(table, records),
                schemaInSync: inSync,
                filePresent: file !== null,
            });
        }
        // Refresh the recorded visibility: KL3033 enforcement reads it.
        const recorded = ctx.projectData?.tables[ctx.tables[0]?.name ?? ""]?.visibility;
        const refreshed = recorded !== visibility;
        if (refreshed) {
            writeProjectData(ctx.dir, { repo: repoFull, tables: dbTablesJson(ctx, visibility) });
        }
        const sealKey = schemaFile === null ? null : schemaSealKey(schemaFile.text);
        const verifierPresent = schemaFile !== null && schemaVerifier(schemaFile.text) !== null;
        const localPair = getSealKeyPair(ctx.dir, repoFull);
        const result = {
            repo: repoFull,
            url: `https://github.com/${repoFull}`,
            visibility,
            defaultBranch: repoInfo.defaultBranch,
            sealKey,
            sealKeyPresent: sealKey !== null,
            sealPrivateKeyLocal: localPair !== null && localPair.publicKey === sealKey,
            passwordVerifierPresent: verifierPresent,
            tables,
            kelikJsonRefreshed: refreshed,
        };
        if (ctx.json) {
            process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        }
        else {
            process.stdout.write(`Repository ${repoFull} (${visibility}, default branch ${repoInfo.defaultBranch})\n`);
            process.stdout.write(sealKey !== null
                ? `Seal key: published (…${sealKey.slice(-6)}); private key ${result.sealPrivateKeyLocal ? "stored locally in .kelik-secrets.json" : "NOT stored locally — sealed submissions cannot be opened (kelik db sealkey --import)"}\n`
                : "Seal key: MISSING — PR submissions with PRIVATE fields will be refused (run kelik db create or kelik db sealkey --regen)\n");
            process.stdout.write(verifierPresent
                ? "Password verifier: present (sign-in proves the password before writing)\n"
                : "Password verifier: missing — created on the next owner sign-in or kelik db unseal\n");
            for (const table of tables) {
                process.stdout.write(`  ${table.name}: ${table.records} record(s)${table.tombstones > 0 ? `, ${table.tombstones} deleted (tombstone${table.tombstones === 1 ? "" : "s"} — kelik db compact removes old ones)` : ""}${table.droppedInvalid > 0 ? `, ${table.droppedInvalid} invalid record(s) ignored` : ""}${table.parseError ? `, DATA FILE DAMAGED (${table.parseError})` : ""}${table.sealedPending > 0 ? `, ${table.sealedPending} sealed submission(s) awaiting unseal (owner sign-in with seal key, or kelik db unseal)` : ""}${table.unsealedPrivate > 0 ? `, ${table.unsealedPrivate} with plaintext PRIVATE fields (legacy — owner sign-in or kelik db unseal encrypts them)` : ""}${table.schemaInSync ? ", schema in sync" : ", SCHEMA DRIFT — run kelik db migrate"}${table.filePresent ? "" : ", data file missing — run kelik db migrate"}\n`);
            }
            if (refreshed)
                process.stdout.write("kelik.json visibility refreshed.\n");
        }
        return 0;
    }
    catch (err) {
        if (err instanceof GitHubError && (err.status === 404 || err.status === 401) && !token) {
            process.stderr.write(`Error: cannot read ${repoFull} without a token (private repository?). Set KELIK_GITHUB_TOKEN.\n`);
            return 1;
        }
        process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
        return 1;
    }
}
async function commandDbSealkey(ctx) {
    const repoFull = dbRepoFor(ctx);
    if (repoFull === null)
        return 1;
    const { owner, name } = splitRepo(repoFull);
    const modes = [ctx.exportSeal, ctx.importSeal !== undefined, ctx.regenSeal].filter(Boolean).length;
    if (modes > 1)
        return usageError("db sealkey takes one of --export, --import or --regen");
    try {
        if (ctx.exportSeal) {
            const pair = getSealKeyPair(ctx.dir, repoFull);
            if (pair === null) {
                process.stderr.write(`Error: no seal private key stored for ${repoFull} in .kelik-secrets.json. Run kelik db create (or kelik db sealkey --regen) first.\n`);
                return 1;
            }
            if (ctx.json) {
                process.stdout.write(`${JSON.stringify({ repo: repoFull, publicKey: pair.publicKey, privateKey: pair.privateKey }, null, 2)}\n`);
            }
            else {
                process.stderr.write("WARNING: the seal private key below opens every sealed submission. Store it in a password manager — never commit it, never share it.\n");
                process.stdout.write(`${pair.privateKey}\n`);
            }
            return 0;
        }
        if (ctx.importSeal !== undefined) {
            const candidate = ctx.importSeal.trim();
            if (!isValidSealKey(candidate)) {
                process.stderr.write("Error: --import value must be base64 encoding 32 bytes (see kelik db sealkey --export).\n");
                return 1;
            }
            const publicKey = await deriveSealPublicKey(candidate);
            // Verify against the published key when the repository is
            // reachable; a mismatch fails closed unless --force.
            const client = await dbClient(ctx.apiBase);
            if (client === null)
                return 1;
            const schema = await client.getFile(owner, name, "schema.json");
            const published = schema === null ? null : schemaSealKey(schema.text);
            if (published !== null && published !== publicKey && !ctx.force) {
                process.stderr.write(`Error: this private key does not match the seal key published for ${repoFull}; it would not open sealed submissions. Nothing was stored. Use --force only if you are deliberately replacing a lost key (then run kelik db sealkey --regen to publish the new public key).\n`);
                return 1;
            }
            storeSealKeyPair(ctx.dir, repoFull, { publicKey, privateKey: candidate });
            const result = { repo: repoFull, publicKey, stored: ".kelik-secrets.json", matchesPublished: published === publicKey };
            if (ctx.json) {
                process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
            }
            else {
                process.stdout.write(`Seal private key stored in .kelik-secrets.json for ${repoFull}.\n`);
                process.stdout.write(`Public key: ${publicKey}${published === publicKey ? " (matches schema.json)" : ""}\n`);
                if (published !== null && published !== publicKey) {
                    process.stdout.write("Warning: stored with --force despite mismatch — publish this key with kelik db sealkey --regen before new submissions rely on it.\n");
                }
            }
            return 0;
        }
        if (ctx.regenSeal) {
            const client = await dbClient(ctx.apiBase);
            if (client === null)
                return 1;
            const counts = await dbSealCounts(ctx, client, owner, name);
            if (counts.sealedPending > 0 && !ctx.force) {
                process.stderr.write(`Error: ${counts.sealedPending} sealed submission(s) are still sealed to the current key. Run kelik db unseal first, or pass --force to rotate anyway (those values become unrecoverable without a backup of the old key).\n`);
                return 1;
            }
            const pair = await generateSealKeypair();
            // Stage the new private key locally BEFORE publishing its
            // public half, then promote it over the current pair. A
            // crash after publishing can no longer strand submissions
            // sealed to a key that existed only in memory; a failed
            // publish leaves the current pair untouched.
            storeSealKeyPair(ctx.dir, pendingSealKeySlot(repoFull), pair);
            const schema = await client.getFile(owner, name, "schema.json");
            if (schema === null) {
                await client.putFile(owner, name, "schema.json", schemaFileJson(ctx.tables, pair.publicKey), "Kelik Data schema");
            }
            else {
                let parsed;
                try {
                    parsed = JSON.parse(schema.text);
                }
                catch {
                    process.stderr.write("Error: schema.json in the repository is not valid JSON; fix it before rotating the seal key.\n");
                    return 1;
                }
                parsed.sealKey = pair.publicKey;
                await client.putFile(owner, name, "schema.json", `${JSON.stringify(parsed, null, 2)}\n`, "Kelik Data: rotate seal key", {
                    sha: schema.sha,
                });
            }
            promotePendingSealKeyPair(ctx.dir, repoFull);
            const result = { repo: repoFull, publicKey: pair.publicKey, stored: ".kelik-secrets.json", sealedPendingBefore: counts.sealedPending };
            if (ctx.json) {
                process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
            }
            else {
                process.stdout.write(`New seal key published for ${repoFull}: ${pair.publicKey}\n`);
                process.stdout.write("Private key stored in .kelik-secrets.json — back it up with kelik db sealkey --export.\n");
                if (counts.sealedPending > 0) {
                    process.stdout.write(`Warning: ${counts.sealedPending} submission(s) sealed to the old key are now unrecoverable unless you kept its backup.\n`);
                }
            }
            return 0;
        }
        // Default: report the published key + local state.
        const local = getSealKeyPair(ctx.dir, repoFull);
        let published = null;
        const token = process.env.KELIK_GITHUB_TOKEN ?? (await promptToken());
        if (token) {
            const client = new GitHubClient({ token, apiBase: ctx.apiBase ?? process.env.KELIK_GITHUB_API });
            const schema = await client.getFile(owner, name, "schema.json");
            published = schema === null ? null : schemaSealKey(schema.text);
        }
        const result = {
            repo: repoFull,
            sealKey: published,
            sealKeyPresent: published !== null,
            localPublicKey: local?.publicKey ?? null,
            privateKeyLocal: local !== null && (published === null || local.publicKey === published),
        };
        if (ctx.json) {
            process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        }
        else {
            process.stdout.write(`Repository ${repoFull}\n`);
            process.stdout.write(published !== null
                ? `Published seal key: ${published}\n`
                : token
                    ? "Published seal key: none (run kelik db create or kelik db sealkey --regen)\n"
                    : "Published seal key: unknown (no token to read schema.json)\n");
            process.stdout.write(local !== null
                ? `Local private key: stored in .kelik-secrets.json (public key ${local.publicKey})\n`
                : "Local private key: NOT stored — sealed submissions cannot be opened (kelik db sealkey --import <backup>)\n");
        }
        return 0;
    }
    catch (err) {
        process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
        return 1;
    }
}
async function commandDbUnseal(ctx) {
    const repoFull = dbRepoFor(ctx);
    if (repoFull === null)
        return 1;
    const client = await dbClient(ctx.apiBase);
    if (client === null)
        return 1;
    try {
        const { owner, name } = splitRepo(repoFull);
        const privateKey = process.env.KELIK_SEAL_KEY?.trim() || getSealKeyPair(ctx.dir, repoFull)?.privateKey;
        if (!privateKey || !isValidSealKey(privateKey)) {
            process.stderr.write(`Error: no seal private key for ${repoFull}. Set KELIK_SEAL_KEY or store one with kelik db sealkey --import <backup>. Nothing was changed.\n`);
            return 1;
        }
        // Fail closed on a key that does not match the published one.
        const schema = await client.getFile(owner, name, "schema.json");
        const published = schema === null ? null : schemaSealKey(schema.text);
        const derivedPublic = await deriveSealPublicKey(privateKey);
        if (published !== null && published !== derivedPublic) {
            process.stderr.write(`Error: the seal private key does not match the seal key published for ${repoFull}. Nothing was changed.\n`);
            return 1;
        }
        const password = process.env.KELIK_DATA_PASSWORD ?? (await promptSecret("Data password (sign-in password): "));
        if (!password) {
            process.stderr.write("Error: the data password is required to re-encrypt unsealed values. Set KELIK_DATA_PASSWORD or run in a terminal to be prompted. Nothing was changed.\n");
            return 1;
        }
        const dataKeys = await deriveDataKeys(password, repoFull);
        // Verify the password before re-encrypting anything: the
        // schema.json verifier when present, else a decrypt-probe of an
        // existing password-encrypted value. Re-encrypting under a
        // wrong password would lock the owner out, so refuse instead.
        let passwordVerified = false;
        let passwordCheckFailed = false;
        const verifier = schema === null ? null : schemaVerifier(schema.text);
        if (verifier !== null) {
            passwordVerified = await checkVerifier(dataKeys, verifier);
            passwordCheckFailed = !passwordVerified;
        }
        const loaded = [];
        for (const table of ctx.tables) {
            const file = await client.getFile(owner, name, `data/${table.name}.json`);
            const records = file === null ? [] : parseTableFile(file.text, table.name, table).records;
            loaded.push({ table, records });
            if (!passwordVerified && !passwordCheckFailed) {
                for (const record of records) {
                    if (record.deleted)
                        continue;
                    const fieldName = table.fields
                        .filter((f) => f.private)
                        .map((f) => f.name)
                        .find((n) => isAesGcmValue(record.fields[n]));
                    if (fieldName !== undefined) {
                        try {
                            await decryptFieldAny(dataKeys, { repo: repoFull, table: table.name, recordId: record.id, field: fieldName }, record.fields[fieldName]);
                            passwordVerified = true;
                        }
                        catch {
                            passwordCheckFailed = true;
                        }
                        break;
                    }
                }
            }
        }
        if (passwordCheckFailed) {
            process.stderr.write("Error: that password does not open the existing encrypted PRIVATE values, so unsealing would re-encrypt under the wrong key. Nothing was changed.\n");
            return 1;
        }
        const weakPassword = passwordPolicyError(password) !== null;
        const tableResults = [];
        let anyError = false;
        for (const { table, records } of loaded) {
            let unsealed = 0;
            let encryptedPlaintext = 0;
            const converted = [];
            let tableError;
            for (const record of records) {
                try {
                    const result = await unsealRecord(table, record, privateKey, dataKeys);
                    unsealed += result.unsealed;
                    encryptedPlaintext += result.encryptedPlaintext;
                    converted.push(result.unsealed + result.encryptedPlaintext > 0
                        ? { ...result.record, updated: new Date().toISOString(), rev: (result.record.rev ?? 0) + 1 }
                        : result.record);
                }
                catch (err) {
                    // Fail closed per table: a value that will not open
                    // (wrong key / tampered) blocks the whole table write.
                    tableError = err instanceof Error ? err.message : String(err);
                    break;
                }
            }
            if (tableError !== undefined) {
                anyError = true;
                tableResults.push({ name: table.name, unsealed: 0, encryptedPlaintext: 0, committed: false, error: tableError });
                continue;
            }
            let committed = false;
            if (unsealed + encryptedPlaintext > 0) {
                await writeTableFile(client, table, converted, `Unseal private fields in ${table.name}`);
                committed = true;
            }
            tableResults.push({ name: table.name, unsealed, encryptedPlaintext, committed });
        }
        const totalUnsealed = tableResults.reduce((sum, t) => sum + t.unsealed, 0);
        const totalPlaintext = tableResults.reduce((sum, t) => sum + t.encryptedPlaintext, 0);
        // The password is verified (or nothing existed to verify
        // against and the owner just used it): publish a verifier so
        // future sign-ins can prove the password before writing.
        let verifierWritten = false;
        if (!anyError && verifier === null && schema !== null) {
            try {
                const parsed = JSON.parse(schema.text);
                parsed.verifier = await makeVerifier(dataKeys);
                await client.putFile(owner, name, "schema.json", `${JSON.stringify(parsed, null, 2)}\n`, "Add Kelik Data password verifier", {
                    sha: schema.sha,
                });
                verifierWritten = true;
            }
            catch {
                /* best-effort: the runtime also creates it on sign-in */
            }
        }
        const result = {
            repo: repoFull,
            passwordVerified,
            weakPassword,
            verifierWritten,
            tables: tableResults,
            totalUnsealed,
            totalEncryptedPlaintext: totalPlaintext,
            ok: !anyError,
        };
        if (ctx.json) {
            process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        }
        else {
            for (const table of tableResults) {
                if (table.error) {
                    process.stdout.write(`  ${table.name}: FAILED (${table.error}) — left untouched\n`);
                }
                else if (table.committed) {
                    process.stdout.write(`  ${table.name}: ${table.unsealed} sealed value(s) unsealed${table.encryptedPlaintext > 0 ? `, ${table.encryptedPlaintext} plaintext value(s) encrypted` : ""} and committed\n`);
                }
                else {
                    process.stdout.write(`  ${table.name}: nothing to unseal\n`);
                }
            }
            if (!passwordVerified && totalUnsealed + totalPlaintext > 0) {
                process.stdout.write("Note: no existing encrypted values were available to verify the password against — make sure it matches the sign-in password.\n");
            }
            if (weakPassword) {
                process.stdout.write("Warning: this password is weak by current policy (10+ characters, not a common password). Rotate it with kelik db rotate-password.\n");
            }
            process.stdout.write(anyError
                ? "Unseal finished with failures; failed tables were left untouched.\n"
                : totalUnsealed + totalPlaintext === 0
                    ? "No sealed submissions waiting.\n"
                    : `Unsealed ${totalUnsealed} value(s); PRIVATE fields are now readable with the sign-in password.\n`);
        }
        return anyError ? 1 : 0;
    }
    catch (err) {
        process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
        return 1;
    }
}
/**
 * Remove old tombstones. A tombstone younger than the cutoff is
 * kept: a device that has been offline longer than the cutoff
 * could still resurrect the record, which is why the default is
 * 30 days and --days 0 needs --force.
 */
async function commandDbCompact(ctx) {
    const repoFull = dbRepoFor(ctx);
    if (repoFull === null)
        return 1;
    const days = ctx.days ?? 30;
    if (days === 0 && !ctx.force) {
        process.stderr.write("Error: --days 0 removes every tombstone, including fresh deletes an offline device could still resurrect. Pass --force if that is deliberate.\n");
        return 1;
    }
    const client = await dbClient(ctx.apiBase);
    if (client === null)
        return 1;
    try {
        const { owner, name } = splitRepo(repoFull);
        const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
        const tableResults = [];
        for (const table of ctx.tables) {
            const file = await client.getFile(owner, name, `data/${table.name}.json`);
            const records = file === null ? [] : parseTableFile(file.text, table.name, table).records;
            const kept = records.filter((r) => !(r.deleted === true && r.updated < cutoff));
            const removed = records.length - kept.length;
            let committed = false;
            if (removed > 0) {
                await client.putFile(owner, name, `data/${table.name}.json`, tableFileJson({ kelikData: 1, table: table.name, records: kept }), `Compact ${table.name}: remove ${removed} old tombstone(s)`, {
                    sha: file?.sha,
                });
                committed = true;
            }
            tableResults.push({ name: table.name, removed, kept: kept.filter((r) => r.deleted === true).length, committed });
        }
        const totalRemoved = tableResults.reduce((sum, t) => sum + t.removed, 0);
        if (ctx.json) {
            process.stdout.write(`${JSON.stringify({ repo: repoFull, days, totalRemoved, tables: tableResults }, null, 2)}\n`);
        }
        else {
            for (const t of tableResults) {
                process.stdout.write(`  ${t.name}: ${t.removed} tombstone(s) removed${t.kept > 0 ? `, ${t.kept} recent tombstone(s) kept` : ""}${t.committed ? " and committed" : ""}\n`);
            }
            process.stdout.write(totalRemoved === 0 ? "Nothing to compact.\n" : `Compacted ${totalRemoved} tombstone(s).\n`);
        }
        return 0;
    }
    catch (err) {
        process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
        return 1;
    }
}
/**
 * Rotate the data password: verify the old password (verifier or
 * decrypt-probe), enforce policy on the new one, re-encrypt every
 * password-encrypted PRIVATE value to format v2 under the new
 * password, and republish the verifier. Sealed values stay sealed
 * (they open with the seal key). Any failure leaves the table
 * untouched; rotation is per-table atomic via the SHA-checked
 * write.
 */
async function commandDbRotatePassword(ctx) {
    const repoFull = dbRepoFor(ctx);
    if (repoFull === null)
        return 1;
    const client = await dbClient(ctx.apiBase);
    if (client === null)
        return 1;
    try {
        const { owner, name } = splitRepo(repoFull);
        const oldPassword = process.env.KELIK_DATA_PASSWORD ?? (await promptSecret("Current data password: "));
        if (!oldPassword) {
            process.stderr.write("Error: the current data password is required. Set KELIK_DATA_PASSWORD or run in a terminal. Nothing was changed.\n");
            return 1;
        }
        const newPassword = process.env.KELIK_DATA_NEW_PASSWORD ?? (await promptSecret("New data password: "));
        if (!newPassword) {
            process.stderr.write("Error: a new data password is required. Set KELIK_DATA_NEW_PASSWORD or run in a terminal. Nothing was changed.\n");
            return 1;
        }
        const policyError = passwordPolicyError(newPassword);
        if (policyError) {
            process.stderr.write(`Error: ${policyError} Nothing was changed.\n`);
            return 1;
        }
        if (newPassword === oldPassword) {
            process.stderr.write("Error: the new password is the same as the current one. Nothing was changed.\n");
            return 1;
        }
        const oldKeys = await deriveDataKeys(oldPassword, repoFull);
        const newKeys = await deriveDataKeys(newPassword, repoFull);
        const schema = await client.getFile(owner, name, "schema.json");
        const verifier = schema === null ? null : schemaVerifier(schema.text);
        const loaded = [];
        let verified = false;
        if (verifier !== null) {
            verified = await checkVerifier(oldKeys, verifier);
            if (!verified) {
                process.stderr.write("Error: the current password does not open this database. Nothing was changed.\n");
                return 1;
            }
        }
        for (const table of ctx.tables) {
            const file = await client.getFile(owner, name, `data/${table.name}.json`);
            const records = file === null ? [] : parseTableFile(file.text, table.name, table).records;
            loaded.push({ table, records });
            if (!verified) {
                for (const record of records) {
                    if (record.deleted)
                        continue;
                    const fieldName = table.fields
                        .filter((f) => f.private)
                        .map((f) => f.name)
                        .find((n) => isAesGcmValue(record.fields[n]));
                    if (fieldName !== undefined) {
                        try {
                            await decryptFieldAny(oldKeys, { repo: repoFull, table: table.name, recordId: record.id, field: fieldName }, record.fields[fieldName]);
                            verified = true;
                        }
                        catch {
                            process.stderr.write("Error: the current password does not open the existing encrypted PRIVATE values. Nothing was changed.\n");
                            return 1;
                        }
                        break;
                    }
                }
            }
        }
        const tableResults = [];
        let anyError = false;
        for (const { table, records } of loaded) {
            const converted = [];
            let rotated = 0;
            let tableError;
            for (const record of records) {
                try {
                    const result = await rotateRecordKeys(table, record, oldKeys, newKeys);
                    rotated += result.rotated;
                    converted.push(result.rotated > 0
                        ? { ...result.record, updated: new Date().toISOString(), rev: (result.record.rev ?? 0) + 1 }
                        : result.record);
                }
                catch (err) {
                    tableError = err instanceof Error ? err.message : String(err);
                    break;
                }
            }
            if (tableError !== undefined) {
                anyError = true;
                tableResults.push({ name: table.name, rotated: 0, committed: false, error: tableError });
                continue;
            }
            let committed = false;
            if (rotated > 0) {
                await writeTableFile(client, table, converted, `Rotate data password in ${table.name}`);
                committed = true;
            }
            tableResults.push({ name: table.name, rotated, committed });
        }
        if (anyError) {
            process.stderr.write("Error: rotation failed for at least one table; those tables still use the old password. Fix the error and run rotate-password again (already-rotated tables will fail verification until the old password is used consistently — rotate them back or finish with the new password per table).\n");
            if (ctx.json)
                process.stdout.write(`${JSON.stringify({ repo: repoFull, tables: tableResults, ok: false }, null, 2)}\n`);
            return 1;
        }
        if (schema !== null) {
            const parsed = JSON.parse(schema.text);
            parsed.verifier = await makeVerifier(newKeys);
            await client.putFile(owner, name, "schema.json", `${JSON.stringify(parsed, null, 2)}\n`, "Rotate Kelik Data password verifier", {
                sha: schema.sha,
            });
        }
        const totalRotated = tableResults.reduce((sum, t) => sum + t.rotated, 0);
        if (ctx.json) {
            process.stdout.write(`${JSON.stringify({ repo: repoFull, passwordVerified: verified, totalRotated, tables: tableResults, ok: true }, null, 2)}\n`);
        }
        else {
            for (const t of tableResults) {
                process.stdout.write(`  ${t.name}: ${t.rotated} value(s) re-encrypted${t.committed ? " and committed" : ""}\n`);
            }
            process.stdout.write(`Password rotated: ${totalRotated} PRIVATE value(s) now open with the new password. Sign in with it on every device (saved sign-ins re-encrypt on next sign-in with the token).\n`);
        }
        return 0;
    }
    catch (err) {
        process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
        return 1;
    }
}
async function commandDb(args) {
    const [sub, ...rest] = args;
    if (sub !== "create" && sub !== "migrate" && sub !== "status" && sub !== "user" && sub !== "sealkey" && sub !== "unseal" && sub !== "compact" && sub !== "rotate-password") {
        return usageError("db needs a subcommand: create, migrate, status, user, sealkey, unseal, compact or rotate-password");
    }
    const loaded = loadDbContext(rest);
    if ("error" in loaded)
        return loaded.error;
    const { ctx, rest: positional } = loaded;
    if (sub === "create") {
        if (positional.length > 1)
            return usageError("db create takes at most one name");
        return commandDbCreate(ctx, positional[0]);
    }
    if (sub === "user") {
        if (positional.length !== 2 || positional[0] !== "add") {
            return usageError("db user needs: kelik db user add <email> [--role owner]");
        }
        return commandDbUserAdd(ctx, positional[1]);
    }
    if (positional.length > 0)
        return usageError(`db ${sub} takes no positional arguments`);
    if (sub === "migrate")
        return commandDbMigrate(ctx);
    if (sub === "status")
        return commandDbStatus(ctx);
    if (sub === "sealkey")
        return commandDbSealkey(ctx);
    if (sub === "compact")
        return commandDbCompact(ctx);
    if (sub === "rotate-password")
        return commandDbRotatePassword(ctx);
    return commandDbUnseal(ctx);
}
/* ------------------------------------------------------------------ */
/* admin (Website Builder, spec 3.8): dashboard from DATA schemas    */
/* ------------------------------------------------------------------ */
async function commandEditor(args) {
    let dir = ".";
    let port = 4317;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--port" || arg.startsWith("--port=")) {
            const value = arg === "--port" ? (args[i + 1] ?? "") : arg.slice("--port=".length);
            const parsed = Number(value);
            if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
                return usageError("--port needs a port number between 1 and 65535");
            }
            port = parsed;
            if (arg === "--port")
                i += 1;
        }
        else if (arg.startsWith("-")) {
            return usageError(`unknown editor option: ${arg} (expected --port)`);
        }
        else if (dir === ".") {
            dir = arg;
        }
        else {
            return usageError("editor takes at most one directory");
        }
    }
    const { startStudioServer } = await import("./editor/server.js");
    const studio = await startStudioServer(dir, { port });
    process.stdout.write(`Kelik Studio is running at ${studio.url}\n` +
        `Open it in your browser to create, edit and publish your websites.\n` +
        `Press Ctrl+C to stop.\n`);
    await new Promise((resolve) => {
        const stop = () => {
            void studio.close().then(resolve);
        };
        process.once("SIGINT", stop);
        process.once("SIGTERM", stop);
    });
    return 0;
}
async function commandAdmin(args) {
    let input = null;
    let out = "admin.kelik";
    let compileAdmin = false;
    let json = false;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--compile")
            compileAdmin = true;
        else if (arg === "--from" || arg.startsWith("--from=")) {
            input = arg === "--from" ? (args[i + 1] ?? null) : arg.slice("--from=".length);
            if (input === null || input === "")
                return usageError("--from needs a page .kelik file");
            if (arg === "--from")
                i += 1;
        }
        else if (arg === "--out" || arg.startsWith("--out=")) {
            out = arg === "--out" ? (args[i + 1] ?? "") : arg.slice("--out=".length);
            if (out === "")
                return usageError("--out needs an output .kelik file");
            if (arg === "--out")
                i += 1;
        }
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (input === null)
            input = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (input === null)
        return usageError("admin needs --from <page.kelik>");
    const { source, exitCode } = readInput(input);
    if (source === null)
        return exitCode;
    const { ast, diagnostics } = parse(source);
    if (ast?.page === null || ast?.page === undefined || hasErrors(diagnostics)) {
        printDiagnosticsHuman(diagnostics, source, input);
        return 1;
    }
    if (ast.page.data.length === 0) {
        process.stderr.write(`Error: ${input} declares no DATA tables. Add a DATA block first — the admin is generated from DATA schemas.\n`);
        return 1;
    }
    const adminSource = generateAdminSource(ast);
    const outDir = path.dirname(path.resolve(out));
    mkdirSync(outDir, { recursive: true });
    writeFileSync(out, adminSource, "utf8");
    let htmlPath = null;
    if (compileAdmin) {
        const loaded = await loadPluginsFor(input);
        if (loaded.error) {
            process.stderr.write(`Error: ${loaded.error}\n`);
            return 1;
        }
        const result = runCompile(adminSource, "html", loaded.plugins, loaded.budget, undefined, path.basename(out), undefined, loaded.dataRepos, expandOptionsFor(loaded.project, loaded.dir, out), undefined, loaded.project?.supabase ?? undefined, loaded.project?.sql ?? undefined, loaded.requestBudget, knownPagesFor(loaded.project, out), loaded.project?.live);
        if (result === null)
            return 1;
        if (hasErrors(result.diagnostics) || result.html === null) {
            printDiagnosticsHuman(result.diagnostics, adminSource, out);
            process.stderr.write(`Admin source written to ${out}, but it does not compile yet — see the diagnostics above.\n`);
            return 1;
        }
        htmlPath = out.replace(/\.kelik$/i, ".html");
        if (htmlPath === out)
            htmlPath = `${out}.html`;
        writeFileSync(htmlPath, result.html, "utf8");
    }
    const tables = ast.page.data.map((t) => t.name);
    if (json) {
        process.stdout.write(`${JSON.stringify({ ok: true, from: input, out, html: htmlPath, tables }, null, 2)}\n`);
        return 0;
    }
    process.stdout.write(`Admin generated: ${out} (${tables.length} table(s): ${tables.join(", ")})\n` +
        (htmlPath !== null
            ? `Compiled: ${htmlPath} — sign in on the page to manage records.\n`
            : `Next: kelik compile ${out} (or re-run with --compile).\n`));
    return 0;
}
/* ------------------------------------------------------------------ */
/* Engine (spec 3.6): brief / generate / repair / qa / deploy / tools  */
/* ------------------------------------------------------------------ */
function readJsonInput(input) {
    const { source, exitCode } = readInput(input);
    if (source === null)
        return { value: null, exitCode };
    try {
        return { value: JSON.parse(source.replace(/^\uFEFF/, "")), exitCode: 0 };
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        process.stderr.write(`Error: invalid JSON in ${input}: ${message}\n`);
        return { value: null, exitCode: 1 };
    }
}
async function commandBrief(args) {
    const [sub, ...rest] = args;
    if (sub === undefined || sub === "open" || sub === "start" || (sub !== undefined && sub.startsWith("--"))) {
        return commandBriefWizard(sub !== undefined && sub.startsWith("--") ? args : rest);
    }
    if (sub !== "validate")
        return usageError("brief needs a subcommand: validate (or no subcommand to open the Create Website wizard)");
    let input = null;
    let json = false;
    for (const arg of rest) {
        if (arg === "--json")
            json = true;
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (input === null)
            input = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (input === null)
        return usageError("brief validate needs a brief JSON file");
    const { value, exitCode } = readJsonInput(input);
    if (value === null)
        return exitCode;
    const result = validateBrief(value);
    if (json) {
        process.stdout.write(`${JSON.stringify({ ok: result.ok, file: input, diagnostics: result.diagnostics, brief: result.brief }, null, 2)}\n`);
        return result.ok ? 0 : 1;
    }
    for (const d of result.diagnostics) {
        process.stderr.write(`${d.severity} ${d.code} ${d.path || "(root)"}: ${d.message}${d.fix ? ` Fix: ${d.fix}` : ""}\n`);
    }
    if (!result.ok)
        return 1;
    const warnings = result.diagnostics.filter((d) => d.severity === "warning").length;
    process.stdout.write(`Brief OK: "${result.brief?.name}" (${result.brief?.type})${warnings > 0 ? ` — ${warnings} warning(s), see above` : ""}\n`);
    return 0;
}
/**
 * kelik brief (spec 3.11): open the Create Website wizard on
 * localhost — the web-form brief intake with photo upload. This
 * is the same Create Website section Kelik Studio embeds as
 * onboarding steps 2–5; standalone it needs no terminal beyond
 * this one command. Ctrl+C stops it.
 */
async function commandBriefWizard(args) {
    let port = 4318;
    let outBase;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--port") {
            const value = Number(args[i + 1]);
            if (!Number.isInteger(value) || value < 1 || value > 65535)
                return usageError("--port needs a port number (1–65535)");
            port = value;
            i += 1;
        }
        else if (arg.startsWith("--port=")) {
            const value = Number(arg.slice("--port=".length));
            if (!Number.isInteger(value) || value < 1 || value > 65535)
                return usageError("--port needs a port number (1–65535)");
            port = value;
        }
        else if (arg === "--out" || arg === "-o") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--out needs a directory");
            outBase = value;
            i += 1;
        }
        else if (arg.startsWith("--out=")) {
            outBase = arg.slice("--out=".length);
            if (!outBase)
                return usageError("--out needs a directory");
        }
        else {
            return usageError(`unknown flag: ${arg}`);
        }
    }
    let started;
    try {
        started = await startBriefServer({ port, outBase });
    }
    catch (err) {
        const code = err.code;
        if (code === "EADDRINUSE") {
            process.stderr.write(`Error: port ${port} is already in use. Try: kelik brief --port ${port + 1}\n`);
            return 1;
        }
        throw err;
    }
    process.stdout.write(`Create Website wizard is open at ${started.url}\n` +
        `Open that address in your browser, answer the questions, add your photos, and press "Create my website".\n` +
        `Projects are created in ${outBase ? path.resolve(outBase) : process.cwd()}. Press Ctrl+C to stop.\n`);
    await new Promise(() => {
        // Serve until Ctrl+C (the process signal ends the command).
    });
    return 0;
}
async function commandGenerate(args) {
    let briefFile = null;
    let outDir = null;
    let force = false;
    let json = false;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--force")
            force = true;
        else if (arg === "--brief") {
            briefFile = args[i + 1] ?? null;
            if (briefFile === null)
                return usageError("--brief needs a file");
            i += 1;
        }
        else if (arg.startsWith("--brief="))
            briefFile = arg.slice("--brief=".length);
        else if (arg === "--out" || arg === "-o") {
            outDir = args[i + 1] ?? null;
            if (outDir === null)
                return usageError("--out needs a directory");
            i += 1;
        }
        else if (arg.startsWith("--out="))
            outDir = arg.slice("--out=".length);
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (briefFile === null)
            briefFile = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (briefFile === null)
        return usageError("generate needs --brief <brief.json>");
    if (outDir === null)
        return usageError("generate needs --out <dir>");
    const { value, exitCode } = readJsonInput(briefFile);
    if (value === null)
        return exitCode;
    const result = generateSite(value);
    if (!result.ok) {
        if (json) {
            process.stdout.write(`${JSON.stringify({ ok: false, diagnostics: result.diagnostics }, null, 2)}\n`);
        }
        else {
            for (const d of result.diagnostics) {
                process.stderr.write(`${d.severity} ${d.code} ${d.path || "(root)"}: ${d.message}${d.fix ? ` Fix: ${d.fix}` : ""}\n`);
            }
            process.stderr.write("Error: brief is invalid — fix the errors above (kelik brief validate).\n");
        }
        return 1;
    }
    const existing = existsSync(outDir) ? readdirSync(outDir) : [];
    if (existing.length > 0 && !force) {
        process.stderr.write(`Error: ${outDir} is not empty (${existing.length} entr${existing.length === 1 ? "y" : "ies"}). Pass --force to overwrite generated files.\n`);
        return 1;
    }
    const written = writeProjectFiles(outDir, result.files);
    if (json) {
        process.stdout.write(`${JSON.stringify({
            ok: true,
            outDir,
            pack: result.pack,
            pages: result.pages.map((p) => p.path),
            files: written,
            todos: result.todos,
            diagnostics: result.diagnostics,
        }, null, 2)}\n`);
        return 0;
    }
    process.stdout.write(`Generated ${result.pages.length}-page ${result.pack} site in ${outDir} (${written.length} files).\n`);
    for (const todo of result.todos) {
        process.stdout.write(`  TODO (${todo.severity}): ${todo.message}\n`);
    }
    process.stdout.write(`Next: kelik repair ${outDir} && kelik qa ${outDir} — then review TODO.md with the owner.\n`);
    return 0;
}
async function commandRepair(args) {
    let dir = ".";
    let dirSet = false;
    let json = false;
    let dryRun = false;
    let maxIterations;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--dry-run")
            dryRun = true;
        else if (arg === "--max-iterations") {
            const value = Number(args[i + 1]);
            if (!Number.isInteger(value) || value < 1)
                return usageError("--max-iterations needs a positive integer");
            maxIterations = value;
            i += 1;
        }
        else if (arg.startsWith("--max-iterations=")) {
            const value = Number(arg.slice("--max-iterations=".length));
            if (!Number.isInteger(value) || value < 1)
                return usageError("--max-iterations needs a positive integer");
            maxIterations = value;
        }
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (!dirSet) {
            dir = arg;
            dirSet = true;
        }
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (!existsSync(dir)) {
        process.stderr.write(`Error: directory not found: ${dir}\n`);
        return 1;
    }
    const report = repairProject(dir, { maxIterations, dryRun });
    if (json) {
        process.stdout.write(`${JSON.stringify({
            ok: report.ok,
            dir,
            dryRun,
            fixesApplied: report.fixesApplied,
            changedFiles: report.changedFiles,
            iterations: report.iterations,
            remaining: report.remaining.map(({ file, diagnostic }) => ({
                file,
                ...diagnosticJson(diagnostic),
            })),
        }, null, 2)}\n`);
        return report.ok ? 0 : 1;
    }
    for (const iteration of report.iterations) {
        for (const fix of iteration.applied) {
            process.stdout.write(`  fixed ${fix.code} in ${fix.file}: ${fix.description}\n`);
        }
    }
    for (const { file, diagnostic } of report.remaining) {
        process.stderr.write(`${file}:${diagnostic.span.line}:${diagnostic.span.column}: ${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}\n`);
    }
    process.stdout.write(report.ok
        ? `Repair complete: project compiles clean (${report.fixesApplied} fix(es)${dryRun ? ", dry run — nothing written" : ""}).\n`
        : `Repair stopped: ${report.fixesApplied} fix(es) applied, ${report.remaining.filter((r) => r.diagnostic.severity === "error").length} error(s) remain without machine fixes.\n`);
    return report.ok ? 0 : 1;
}
/* ------------------------------------------------------------------ */
/* a11y (spec 3.6)                                                     */
/* ------------------------------------------------------------------ */
async function commandA11y(args) {
    let input = null;
    let json = false;
    let strict = false;
    for (const arg of args) {
        if (arg === "--json")
            json = true;
        else if (arg === "--strict")
            strict = true;
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (input === null)
            input = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (input === null)
        return usageError("a11y needs an input file");
    const { source, exitCode } = readInput(input);
    if (source === null)
        return exitCode;
    const loaded = await loadPluginsFor(input);
    if (loaded.error) {
        process.stderr.write(`Error: ${loaded.error}\n`);
        return 1;
    }
    const { ast, diagnostics: parseDiagnostics } = parse(source);
    if (ast === null || ast.page === null || hasErrors(parseDiagnostics)) {
        printDiagnosticsHuman(parseDiagnostics, source, input);
        return 1;
    }
    expandProgram(ast, expandOptionsFor(loaded.project, loaded.dir, input));
    const report = a11yReport(ast);
    const failed = report.summary.errors > 0 || (strict && report.summary.warnings > 0);
    if (json) {
        process.stdout.write(`${JSON.stringify({
            ok: !failed,
            file: input,
            checks: report.summary.checks,
            errors: report.summary.errors,
            warnings: report.summary.warnings,
            issues: report.issues.map(diagnosticJson),
        }, null, 2)}\n`);
        return failed ? 1 : 0;
    }
    if (report.issues.length === 0) {
        process.stdout.write(`Accessibility: no issues found in ${input} (checks: ${report.summary.checks.join(", ")})\n`);
        return 0;
    }
    printDiagnosticsHuman(report.issues, source, input);
    process.stdout.write(`Accessibility: ${report.summary.errors} error(s), ${report.summary.warnings} warning(s) in ${input}` +
        `${strict ? " (--strict: warnings fail)" : ""}\n`);
    return failed ? 1 : 0;
}
/* ------------------------------------------------------------------ */
/* assets (spec 3.6)                                                   */
/* ------------------------------------------------------------------ */
const IMAGE_PATH = /\.(?:jpe?g|png|webp|svg|gif)(?:[?#].*)?$/i;
/** Collect local image sources referenced by a Kelik source file. */
function collectImageSrcs(source) {
    const { ast } = parse(source);
    const srcs = new Set();
    const add = (value) => {
        // "{{photo}}" is a component template placeholder: the real
        // path arrives via the USE prop value or the PROP default,
        // both collected below — never process the placeholder.
        if (typeof value === "string" && value.trim() !== "" && !value.includes("{{")) {
            srcs.add(value.trim());
        }
    };
    const addIfImage = (value) => {
        if (typeof value === "string" && IMAGE_PATH.test(value.trim()))
            add(value);
    };
    const scanBody = (children) => {
        if (!children)
            return;
        walkBody(children, (node) => {
            if (node.kind === "Image" || node.kind === "Slide") {
                const prop = getProp(node.props, "SOURCE") ?? getProp(node.props, "SRC");
                add(prop?.value);
            }
            if (node.kind === "Container") {
                add(getProp(node.props ?? [], "BACKGROUNDIMAGE")?.value);
            }
            if (node.kind === "Use") {
                // USE "Hero" photo "images/hero.png" — component image
                // props are rendered images too; without this a project
                // whose photos all arrive via components processed 0.
                for (const prop of node.values)
                    addIfImage(prop.value);
            }
        });
    };
    const page = ast?.page;
    scanBody(page?.body?.children);
    if (page?.head) {
        add(getProp(page.head.props, "OGIMAGE")?.value);
    }
    // STYLE rules can carry a BACKGROUNDIMAGE for a selector too.
    for (const rule of page?.style?.rules ?? []) {
        add(getProp(rule.props, "BACKGROUNDIMAGE")?.value);
    }
    // Layout files parse separately; their header/footer images
    // (logos, icons) belong in the manifest too.
    if (!page) {
        const { layout } = parseLayoutFile(source);
        scanBody(layout?.body?.children);
        for (const rule of layout?.style?.rules ?? []) {
            add(getProp(rule.props, "BACKGROUNDIMAGE")?.value);
        }
        // Installed component files (components/*.kelik): template
        // images plus image-path PROP defaults (e.g. Hero's photo).
        for (const component of parseComponentFile(source).components) {
            scanBody(component.body);
            for (const prop of component.props)
                addIfImage(prop.defaultValue);
        }
    }
    return [...srcs].sort();
}
/**
 * Image files under a directory (recursive), for
 * `kelik assets <image-dir>` on a folder with no Kelik project.
 * Generated variants (hero-480.webp beside hero.png) are left
 * out so re-running never re-processes its own output.
 */
function scanImageFiles(dir) {
    const skip = new Set(["node_modules", ".git", "dist", "qa"]);
    const out = [];
    const walk = (current) => {
        let entries;
        try {
            entries = readdirSync(current, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            const absolute = path.join(current, entry.name);
            if (entry.isDirectory()) {
                if (!skip.has(entry.name))
                    walk(absolute);
            }
            else if (entry.isFile() && IMAGE_PATH.test(entry.name)) {
                const variant = /^(.*)-\d+\.(?:webp|jpe?g)$/i.exec(entry.name);
                if (variant &&
                    ["png", "jpg", "jpeg", "webp"].some((ext) => existsSync(path.join(current, `${variant[1]}.${ext}`)))) {
                    continue;
                }
                out.push(absolute);
            }
        }
    };
    walk(dir);
    return out.sort();
}
async function commandAssets(args) {
    const targets = [];
    let outDir;
    let manifestPath;
    let widths;
    let quality;
    let json = false;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json") {
            json = true;
        }
        else if (arg === "--out" || arg.startsWith("--out=")) {
            const value = arg === "--out" ? args[i + 1] : arg.slice("--out=".length);
            if (!value)
                return usageError("--out needs a directory value");
            outDir = value;
            if (arg === "--out")
                i += 1;
        }
        else if (arg === "--manifest" || arg.startsWith("--manifest=")) {
            const value = arg === "--manifest" ? args[i + 1] : arg.slice("--manifest=".length);
            if (!value)
                return usageError("--manifest needs a path value");
            manifestPath = value;
            if (arg === "--manifest")
                i += 1;
        }
        else if (arg === "--widths" || arg.startsWith("--widths=")) {
            const value = arg === "--widths" ? args[i + 1] : arg.slice("--widths=".length);
            if (!value)
                return usageError("--widths needs a comma list like 480,960,1440");
            widths = value.split(",").map((w) => Number.parseInt(w.trim(), 10));
            if (widths.some((w) => !Number.isFinite(w) || w <= 0)) {
                return usageError(`invalid --widths: ${value}`);
            }
            if (arg === "--widths")
                i += 1;
        }
        else if (arg === "--quality" || arg.startsWith("--quality=")) {
            const value = arg === "--quality" ? args[i + 1] : arg.slice("--quality=".length);
            if (!value)
                return usageError("--quality needs a value 1-100");
            quality = Number.parseInt(value, 10);
            if (!Number.isFinite(quality) || quality < 1 || quality > 100) {
                return usageError(`invalid --quality: ${value}`);
            }
            if (arg === "--quality")
                i += 1;
        }
        else if (arg.startsWith("-")) {
            return usageError(`unknown flag: ${arg}`);
        }
        else {
            targets.push(arg);
        }
    }
    // Resolve the working directory + the .kelik files to scan.
    // Targets may be a project directory, .kelik files, and/or
    // image files themselves (`kelik assets images/hero.png
    // images/photo.webp`) — image targets are processed directly
    // instead of being parsed as Kelik source (which found 0).
    let baseDir = process.cwd();
    let baseDirSet = false;
    const kelikFiles = [];
    const directImages = [];
    if (targets.length === 0) {
        targets.push(".");
    }
    for (const target of targets) {
        let isDir = false;
        try {
            isDir = readdirSync(target) !== undefined;
        }
        catch {
            isDir = false;
        }
        if (isDir) {
            baseDir = path.resolve(target);
            baseDirSet = true;
            const { project, diagnostics } = loadProject(target);
            // Installed components reference images too (Hero's photo
            // default); scan the ones that exist on disk.
            const componentFiles = Object.values(project.components ?? {})
                .map((record) => path.join(baseDir, record.file))
                .filter((file) => existsSync(file));
            if (!hasErrors(diagnostics) && project.pages.length > 0) {
                for (const page of project.pages)
                    kelikFiles.push(path.join(baseDir, page.file));
                // Layouts reference images too (e.g. the header logo);
                // scan them so the manifest covers every rendered image.
                for (const layoutFile of Object.values(project.layouts ?? {})) {
                    kelikFiles.push(path.join(baseDir, layoutFile));
                }
                kelikFiles.push(...componentFiles);
            }
            else if (!hasErrors(diagnostics) && existsSync(path.join(baseDir, project.entry))) {
                kelikFiles.push(path.join(baseDir, project.entry), ...componentFiles);
            }
            else if (!hasErrors(diagnostics) && !existsSync(path.join(baseDir, "kelik.json"))) {
                // No project here: scan top-level .kelik files when the
                // folder has them, otherwise treat it as an image folder
                // and process the png/webp/jpg files it contains.
                const topKelik = readdirSync(target)
                    .filter((name) => name.endsWith(".kelik"))
                    .map((name) => path.join(baseDir, name));
                if (topKelik.length > 0)
                    kelikFiles.push(...topKelik);
                else
                    directImages.push(...scanImageFiles(baseDir));
            }
            else if (!hasErrors(diagnostics)) {
                // A kelik.json whose entry is missing is a broken
                // project: surface the read error below, don't guess.
                kelikFiles.push(path.join(baseDir, project.entry));
            }
            else {
                for (const name of readdirSync(target)) {
                    if (name.endsWith(".kelik"))
                        kelikFiles.push(path.join(baseDir, name));
                }
            }
        }
        else if (IMAGE_PATH.test(target)) {
            const absolute = path.resolve(target);
            if (!existsSync(absolute)) {
                process.stderr.write(`Error: cannot read ${absolute}\n`);
                return 1;
            }
            directImages.push(absolute);
        }
        else {
            kelikFiles.push(path.resolve(target));
            baseDir = path.dirname(path.resolve(target));
            baseDirSet = true;
        }
    }
    if (!baseDirSet && directImages.length > 0) {
        // Only image targets: keys/manifest are relative to the
        // working directory when the images live under it, else to
        // the first image's folder.
        const cwd = process.cwd();
        baseDir = directImages.every((file) => !path.relative(cwd, file).startsWith(".."))
            ? cwd
            : path.dirname(directImages[0]);
    }
    // Resolve each written src to a real file. Authors write srcs
    // relative to the page, but project layouts often keep assets at
    // the project root or in the build output dir (e.g. pages in
    // src/, photos in dist/assets/) — try page dir, project root,
    // then the project outDir. The manifest key stays the written
    // src so codegen matches it exactly.
    const { project: assetsProject } = loadProject(baseDir);
    const projectOutDir = assetsProject.outDir ?? "dist";
    const byRoot = new Map();
    const seenWritten = new Set();
    const seenFiles = new Set();
    for (const file of kelikFiles) {
        let source;
        try {
            source = readFileSync(file, "utf8");
        }
        catch {
            process.stderr.write(`Error: cannot read ${file}\n`);
            return 1;
        }
        for (const src of collectImageSrcs(source)) {
            if (seenWritten.has(src))
                continue;
            seenWritten.add(src);
            const candidates = [
                path.resolve(path.dirname(file), src),
                path.resolve(baseDir, src),
                path.resolve(baseDir, projectOutDir, src),
                path.resolve(baseDir, "dist", src),
            ];
            let root = path.dirname(file);
            for (const candidate of candidates) {
                try {
                    readFileSync(candidate);
                    root = candidate.slice(0, candidate.length - src.length - 1) || path.parse(candidate).root;
                    seenFiles.add(candidate);
                    break;
                }
                catch {
                    // try the next candidate root
                }
            }
            if (!byRoot.has(root))
                byRoot.set(root, new Set());
            byRoot.get(root).add(src);
        }
    }
    // Direct image targets / image-folder scans: key each image
    // by its path relative to baseDir when it lives under it
    // (matching how a page would reference it), else by basename
    // under its own folder. Images already found via a page
    // reference are not processed twice.
    for (const absolute of directImages) {
        if (seenFiles.has(absolute))
            continue;
        seenFiles.add(absolute);
        const relative = path.relative(baseDir, absolute);
        const underBase = relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
        const root = underBase ? baseDir : path.dirname(absolute);
        const src = underBase ? relative.split(path.sep).join("/") : path.basename(absolute);
        if (!byRoot.has(root))
            byRoot.set(root, new Set());
        byRoot.get(root).add(src);
    }
    const manifestFile = manifestPath ? path.resolve(manifestPath) : path.join(baseDir, "kelik-assets.json");
    let result;
    try {
        const merged = emptyManifest();
        const processed = [];
        const skipped = [];
        let savedBytes = 0;
        for (const [root, srcs] of byRoot) {
            const out = outDir ? path.resolve(outDir) : root;
            const group = await processAssets([...srcs].sort(), { baseDir: root, outDir: out, widths, quality });
            for (const [key, entry] of Object.entries(group.manifest.assets))
                merged.assets[key] = entry;
            processed.push(...group.processed);
            skipped.push(...group.skipped);
            savedBytes += group.savedBytes;
        }
        result = { manifest: merged, processed: processed.sort(), skipped, savedBytes };
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        process.stderr.write(`Error: ${message}\n`);
        return 1;
    }
    await writeManifest(result.manifest, manifestFile);
    const originalBytes = result.processed.reduce((sum, src) => sum + (result.manifest.assets[src]?.bytes ?? 0), 0);
    const typicalBytes = result.processed.reduce((sum, src) => sum + (result.manifest.assets[src] ? typicalBytesFor(result.manifest.assets[src]) : 0), 0);
    if (json) {
        process.stdout.write(`${JSON.stringify({
            ok: true,
            manifest: manifestFile,
            processed: result.processed,
            skipped: result.skipped,
            originalBytes,
            typicalBytes,
            savedBytes: result.savedBytes,
        }, null, 2)}\n`);
        return 0;
    }
    process.stdout.write(`Assets: ${result.processed.length} image(s) processed, ${result.skipped.length} skipped\n`);
    for (const src of result.processed) {
        const entry = result.manifest.assets[src];
        if (!entry)
            continue;
        process.stdout.write(`  ${src}: ${entry.bytes} bytes -> ${entry.variants.length} variant(s), typical ${typicalBytesFor(entry)} bytes\n`);
    }
    for (const skip of result.skipped) {
        process.stdout.write(`  skipped ${skip.src} (${skip.reason})\n`);
    }
    if (originalBytes > 0) {
        const pct = Math.round((1 - typicalBytes / originalBytes) * 100);
        process.stdout.write(`Typical-variant total: ${typicalBytes} bytes vs ${originalBytes} original (${pct}% smaller)\n`);
    }
    process.stdout.write(`Manifest written: ${manifestFile}\n`);
    return 0;
}
/* Kelik Review: perfect websites built in other stacks. */
async function commandReview(kind, args) {
    let dir = ".";
    let dirSet = false;
    let json = false;
    let write = false;
    for (const arg of args) {
        if (arg === "--json")
            json = true;
        else if (arg === "--write")
            write = true;
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (!dirSet) {
            dir = arg;
            dirSet = true;
        }
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (!existsSync(dir)) {
        process.stderr.write(`Error: not found: ${dir}\n`);
        return 1;
    }
    const { reviewProject, fixProject, proofProject } = await import("./review.js");
    const files = {};
    const skip = new Set(["node_modules", "dist", ".git", ".next", "vendor", "__pycache__"]);
    const walk = (d, rel) => {
        for (const name of readdirSync(d)) {
            if (skip.has(name))
                continue;
            const full = path.join(d, name);
            const r = rel ? `${rel}/${name}` : name;
            const st = statSync(full);
            if (st.isDirectory())
                walk(full, r);
            else if (st.size < 2_000_000 && /\.(html?|jsx?|tsx?|vue|svelte|css|scss|php|erb|py|json)$/i.test(name)) {
                files[r] = readFileSync(full, "utf8");
            }
        }
    };
    if (statSync(dir).isDirectory())
        walk(dir, "");
    else
        files[path.basename(dir)] = readFileSync(dir, "utf8");
    if (kind === "review") {
        const report = reviewProject(files);
        if (json) {
            process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
        }
        else {
            process.stdout.write(`Stack: ${report.stacks.join(", ")} · ${report.files} files · score ${report.summary.score}/100\n`);
            for (const f of report.findings)
                process.stdout.write(`${f.severity.toUpperCase()} ${f.code} ${f.file}:${f.line} ${f.message}\n  fix: ${f.fix}${f.fixable ? " (kelik fix can apply)" : ""}\n`);
            process.stdout.write(`${report.summary.error} errors, ${report.summary.warn} warnings, ${report.summary.fixable} auto-fixable. Run: kelik fix ${dir} --write\n`);
        }
        return report.summary.error > 0 ? 1 : 0;
    }
    if (kind === "fix") {
        const result = fixProject(files);
        if (write) {
            for (const a of result.applied) {
                const target = statSync(dir).isDirectory() ? path.join(dir, a.file) : dir;
                writeFileSync(target, result.files[a.file]);
            }
        }
        if (json)
            process.stdout.write(`${JSON.stringify({ applied: result.applied, diff: result.diff, before: result.before.summary, after: result.after.summary, written: write }, null, 2)}\n`);
        else {
            process.stdout.write(result.diff ? `${result.diff}\n` : "No safe fixes to apply.\n");
            process.stdout.write(`Score ${result.before.summary.score} → ${result.after.summary.score}/100 · ${result.applied.length} fix(es) ${write ? "written" : "preview only — add --write to save"}.\n`);
        }
        return 0;
    }
    const proof = proofProject(files);
    if (json)
        process.stdout.write(`${JSON.stringify(proof, null, 2)}\n`);
    else {
        process.stdout.write(`Stack: ${proof.stacks.join(", ")} · score ${proof.scoreBefore} → ${proof.scoreAfter}/100 after ${proof.fixed} safe fix(es)\n`);
        for (const c of proof.categories)
            process.stdout.write(`${c.status.toUpperCase()} ${c.category}: ${c.detail}\n`);
        process.stdout.write(`${proof.verdict}\n`);
    }
    return proof.verdict.startsWith("NOT READY") ? 1 : 0;
}
async function commandQa(args) {
    let dir = ".";
    let dirSet = false;
    let json = false;
    let browser = true;
    let outDir = null;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--no-browser")
            browser = false;
        else if (arg === "--out" || arg === "-o") {
            outDir = args[i + 1] ?? null;
            if (outDir === null)
                return usageError("--out needs a directory");
            i += 1;
        }
        else if (arg.startsWith("--out="))
            outDir = arg.slice("--out=".length);
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (!dirSet) {
            dir = arg;
            dirSet = true;
        }
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (!existsSync(dir)) {
        process.stderr.write(`Error: directory not found: ${dir}\n`);
        return 1;
    }
    const reportDir = outDir ?? path.join(dir, "qa");
    const report = await qaProject(dir, { outDir: reportDir, browser });
    if (json) {
        process.stdout.write(`${JSON.stringify({ dir, reportDir, ...report }, null, 2)}\n`);
        return report.ok ? 0 : 1;
    }
    for (const check of report.checks) {
        const mark = check.status === "pass" ? "PASS" : check.status === "fail" ? "FAIL" : check.status === "warn" ? "WARN" : "SKIP";
        const where = [check.page, check.viewport].filter(Boolean).join(" · ");
        process.stdout.write(`${mark} ${check.label}${where ? ` (${where})` : ""}: ${check.detail}\n`);
    }
    process.stdout.write(`QA ${report.ok ? "PASS" : "FAIL"}: ${report.summary.pass} passed, ${report.summary.fail} failed, ${report.summary.warn} warnings, ${report.summary.skip} skipped. Report: ${path.join(reportDir, "qa-report.html")}\n`);
    return report.ok ? 0 : 1;
}
async function commandDeploy(args) {
    let dir = ".";
    let dirSet = false;
    let json = false;
    let dryRun = false;
    let target = null;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--dry-run")
            dryRun = true;
        else if (arg === "--target") {
            const value = args[i + 1];
            if (value !== "vercel" && value !== "github-pages")
                return usageError("--target must be vercel or github-pages");
            target = value;
            i += 1;
        }
        else if (arg.startsWith("--target=")) {
            const value = arg.slice("--target=".length);
            if (value !== "vercel" && value !== "github-pages")
                return usageError("--target must be vercel or github-pages");
            target = value;
        }
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (!dirSet) {
            dir = arg;
            dirSet = true;
        }
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (target === null)
        return usageError("deploy needs --target vercel|github-pages");
    if (!existsSync(dir)) {
        process.stderr.write(`Error: directory not found: ${dir}\n`);
        return 1;
    }
    const result = deployProject(dir, readProjectFiles(dir), target, { dryRun });
    if (json) {
        process.stdout.write(`${JSON.stringify({ dir, ...result }, null, 2)}\n`);
        return result.ok ? 0 : 1;
    }
    result.steps.forEach((step, i) => process.stdout.write(`${i + 1}. ${step}\n`));
    if (result.output)
        process.stdout.write(`${result.output}\n`);
    process.stdout.write(result.ok
        ? `Deploy ${dryRun ? "plan ready (dry run — nothing written or executed)" : "complete"} for ${target}.\n`
        : `Deploy failed for ${target} — see the steps above.\n`);
    return result.ok ? 0 : 1;
}
async function commandTools(args) {
    if (args.length > 0 && !(args.length === 1 && args[0] === "--json")) {
        return usageError("tools takes no arguments (or --json)");
    }
    process.stdout.write(`${JSON.stringify(buildToolManifest(), null, 2)}\n`);
    return 0;
}
/**
 * `kelik figma` (spec 3.16): import a Figma design as a Kelik
 * project. Every user uses their OWN Figma token (flag, env,
 * or ~/.kelik/figma-token saved via --save-token). The token
 * never enters project files.
 */
async function saveFigmaTokenInteractive() {
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    const token = await new Promise((resolve) => {
        rl.question("Paste your Figma personal access token (Figma → Settings → Security → Personal access tokens): ", (answer) => {
            rl.close();
            resolve(answer.trim());
        });
    });
    if (token === "") {
        process.stderr.write("Error: no token entered — nothing saved.\n");
        return 1;
    }
    const file = figmaTokenFilePath();
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, `${token}\n`, { mode: 0o600 });
    try {
        chmodSync(file, 0o600);
    }
    catch {
        // Best effort on filesystems without POSIX modes.
    }
    process.stdout.write(`Saved your Figma token to ${file} (readable only by you). Now run: kelik figma <file-url>\n`);
    return 0;
}
async function commandFigma(args) {
    let input = null;
    let token;
    let outDir = null;
    let force = false;
    let json = false;
    let saveToken = false;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--force")
            force = true;
        else if (arg === "--save-token")
            saveToken = true;
        else if (arg === "--token") {
            token = args[i + 1];
            if (token === undefined)
                return usageError("--token needs a value");
            i += 1;
        }
        else if (arg.startsWith("--token="))
            token = arg.slice("--token=".length);
        else if (arg === "--out" || arg === "-o") {
            outDir = args[i + 1] ?? null;
            if (outDir === null)
                return usageError("--out needs a directory");
            i += 1;
        }
        else if (arg.startsWith("--out="))
            outDir = arg.slice("--out=".length);
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (input === null)
            input = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (saveToken)
        return saveFigmaTokenInteractive();
    if (input === null)
        return usageError("figma needs a Figma file URL or file key (or --save-token)");
    try {
        const result = await importFigma(input, { token });
        const dir = outDir ?? `${result.map.siteName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "figma"}-site`;
        const existing = existsSync(dir) ? readdirSync(dir) : [];
        if (existing.length > 0 && !force) {
            process.stderr.write(`Error: ${dir} is not empty (${existing.length} entr${existing.length === 1 ? "y" : "ies"}). Pass --force to overwrite imported files.\n`);
            return 1;
        }
        const written = writeFigmaProject(dir, result);
        const build = buildProject(result.map.files);
        const errors = build.pages.flatMap((p) => p.result.diagnostics.filter((d) => d.severity === "error"));
        if (json) {
            process.stdout.write(`${JSON.stringify({
                ok: build.ok,
                outDir: dir,
                fileKey: result.fileKey,
                pages: result.map.pages.map((p) => p.path),
                files: written,
                images: result.assets.map((a) => a.path),
                tokens: result.map.tokens,
                todos: result.map.todos,
                buildErrors: errors.map((d) => ({ code: d.code, message: d.message })),
            }, null, 2)}\n`);
            return build.ok ? 0 : 1;
        }
        process.stdout.write(`Imported "${result.map.siteName}" from Figma into ${dir} (${written.length} files, ${result.map.pages.length} page(s)).\n`);
        for (const page of result.map.pages) {
            process.stdout.write(`  ${page.path} ← frame "${page.frameName}"\n`);
        }
        if (result.assets.length > 0) {
            process.stdout.write(`  ${result.assets.length} image(s) exported to images/\n`);
        }
        if (result.map.todos.length > 0) {
            process.stdout.write(`  ${result.map.todos.length} approximation(s) to review — see FIGMA-IMPORT.md:\n`);
            for (const item of result.map.todos.slice(0, 10)) {
                process.stdout.write(`    TODO (${item.kind}): ${item.message}\n`);
            }
            if (result.map.todos.length > 10)
                process.stdout.write(`    …and ${result.map.todos.length - 10} more in FIGMA-IMPORT.md\n`);
        }
        if (build.ok) {
            process.stdout.write(`Build check: compiles clean. Next: kelik build ${dir} && kelik verify — or polish in kelik editor ${dir}.\n`);
            return 0;
        }
        process.stderr.write(`Build check: ${errors.length} error(s) — the import needs a fix before it builds:\n`);
        for (const d of errors.slice(0, 10))
            process.stderr.write(`  ${d.code}: ${d.message}\n`);
        process.stderr.write(`The files are in ${dir}; run kelik repair ${dir} for machine fixes.\n`);
        return 1;
    }
    catch (err) {
        if (err instanceof FigmaError) {
            process.stderr.write(`Error: ${err.message}\n`);
            return 1;
        }
        const message = err instanceof Error ? err.message : String(err);
        process.stderr.write(`Error: ${message}\n`);
        return 1;
    }
}
/**
 * `kelik mcp` (spec 3.9): serve the Model Context Protocol over
 * stdio so MCP-capable agents can call Kelik as a tool. Stdout
 * carries protocol frames only — usage/errors go to stderr.
 */
function readStdin() {
    return new Promise((resolve, reject) => {
        let data = "";
        process.stdin.setEncoding("utf8");
        process.stdin.on("data", (chunk) => {
            data += chunk;
        });
        process.stdin.on("end", () => resolve(data));
        process.stdin.on("error", reject);
    });
}
/**
 * `kelik fmt` (spec 3.10): rewrite .kelik files into canonical
 * form (4-space indent, canonical property order, named ENDs;
 * comments preserved). Idempotent. `--check` writes nothing and
 * exits 1 with a diff summary when a file is not formatted. `-`
 * formats stdin to stdout. Files with parse errors are formatted
 * best-effort and their diagnostics are reported (exit 1).
 */
async function commandFmt(args) {
    const files = [];
    let check = false;
    let json = false;
    for (const arg of args) {
        if (arg === "--check")
            check = true;
        else if (arg === "--json")
            json = true;
        else if (arg === "-")
            files.push(arg);
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else
            files.push(arg);
    }
    if (files.length === 0) {
        return usageError("fmt needs at least one input file (or - for stdin)");
    }
    if (files.includes("-") && files.length > 1) {
        return usageError("fmt - (stdin) cannot be combined with files");
    }
    if (files[0] === "-") {
        const source = await readStdin();
        if (check) {
            const verdict = checkFormatted(source);
            if (json) {
                process.stdout.write(`${JSON.stringify({ file: "-", formatted: verdict.formatted, summary: verdict.summary })}\n`);
            }
            else if (!verdict.formatted) {
                process.stderr.write(`-: ${verdict.summary}\n`);
            }
            return verdict.formatted ? 0 : 1;
        }
        const result = formatSource(source);
        process.stdout.write(result.output);
        if (hasErrors(result.diagnostics)) {
            printDiagnosticsHuman(result.diagnostics, source, "-");
            return 1;
        }
        return 0;
    }
    let exitCode = 0;
    const report = [];
    for (const file of files) {
        const { source, exitCode: readCode } = readInput(file);
        if (source === null) {
            exitCode = readCode;
            continue;
        }
        if (check) {
            const verdict = checkFormatted(source);
            report.push({ file, formatted: verdict.formatted, changed: !verdict.formatted, summary: verdict.summary });
            if (!verdict.formatted) {
                exitCode = 1;
                if (!json)
                    process.stderr.write(`${file}: ${verdict.summary}\n`);
            }
            continue;
        }
        const result = formatSource(source);
        report.push({ file, formatted: !result.changed, changed: result.changed, summary: "" });
        if (result.changed) {
            try {
                writeFileSync(file, result.output, "utf8");
                if (!json)
                    process.stdout.write(`Formatted ${file}\n`);
            }
            catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                process.stderr.write(`Error: cannot write ${file}: ${message}\n`);
                exitCode = 1;
                continue;
            }
        }
        else if (!json) {
            process.stdout.write(`Already formatted ${file}\n`);
        }
        if (hasErrors(result.diagnostics)) {
            printDiagnosticsHuman(result.diagnostics, source, file);
            exitCode = 1;
        }
    }
    if (json)
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return exitCode;
}
/**
 * `kelik lsp` (spec 3.10): serve the Language Server Protocol over
 * stdio for editors (diagnostics, hover, completion, formatting,
 * quick fixes). Stdout carries protocol frames only. See
 * docs/LSP.md. Equivalent to the `kelik-lsp` bin.
 */
async function commandLsp(args) {
    if (args.length > 0) {
        return usageError("lsp takes no arguments (it serves LSP over stdin/stdout)");
    }
    const { runLspStdioServer } = await import("./lsp/server.js");
    return runLspStdioServer();
}
/**
 * `kelik mcp` (spec 3.9): serve the Model Context Protocol over
 * stdio so MCP-capable agents can call Kelik as a tool. Stdout
 * carries protocol frames only — usage/errors go to stderr.
 */
/**
 * `kelik add <name> [--registry <url>] [--dir <project>] [--json]`
 * installs a registry component into the project's components/
 * directory and records it in kelik.json. Re-adding an installed
 * component reports the version change.
 */
function registryErrorExit(err) {
    if (err instanceof RegistryError || err instanceof TemplateError) {
        process.stderr.write(`Error: ${err.code} ${err.message}\n`);
        return 1;
    }
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${message}\n`);
    return 1;
}
async function commandAdd(args) {
    let name = null;
    let registryUrl;
    let dir = ".";
    let json = false;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--registry") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--registry needs a registry index URL");
            registryUrl = value;
            i += 1;
        }
        else if (arg.startsWith("--registry=")) {
            registryUrl = arg.slice("--registry=".length);
            if (!registryUrl)
                return usageError("--registry needs a registry index URL");
        }
        else if (arg === "--dir") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--dir needs a project directory");
            dir = value;
            i += 1;
        }
        else if (arg.startsWith("--dir=")) {
            dir = arg.slice("--dir=".length);
            if (!dir)
                return usageError("--dir needs a project directory");
        }
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (name === null)
            name = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (name === null)
        return usageError("add needs a component name (see: kelik registry list)");
    try {
        const result = await installComponent(dir, name, { registryUrl });
        if (json) {
            process.stdout.write(`${JSON.stringify({ ok: true, ...result }, null, 2)}\n`);
            return 0;
        }
        if (result.previousVersion === null) {
            process.stdout.write(`Installed ${result.name} ${result.version} -> ${result.file} (from ${result.source})\n`);
        }
        else if (result.changed) {
            process.stdout.write(`Updated ${result.name} ${result.previousVersion} -> ${result.version} -> ${result.file} (from ${result.source})\n`);
        }
        else {
            process.stdout.write(`Reinstalled ${result.name} ${result.version} (already at this version) -> ${result.file}\n`);
        }
        process.stdout.write(`Use it in a page with: USE "${result.component}"\n`);
        return 0;
    }
    catch (err) {
        return registryErrorExit(err);
    }
}
/** `kelik registry list|search <term> [--registry <url>] [--json]` (spec 3.10). */
async function commandRegistry(args) {
    const [sub, ...rest] = args;
    if (sub !== "list" && sub !== "search") {
        return usageError("registry needs a subcommand: list, or search <term>");
    }
    let registryUrl;
    let json = false;
    const positional = [];
    for (let i = 0; i < rest.length; i += 1) {
        const arg = rest[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--registry") {
            const value = rest[i + 1];
            if (value === undefined)
                return usageError("--registry needs a registry index URL");
            registryUrl = value;
            i += 1;
        }
        else if (arg.startsWith("--registry=")) {
            registryUrl = arg.slice("--registry=".length);
            if (!registryUrl)
                return usageError("--registry needs a registry index URL");
        }
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else
            positional.push(arg);
    }
    if (sub === "list" && positional.length > 0)
        return usageError("registry list takes no search term (use: kelik registry search <term>)");
    if (sub === "search" && positional.length === 0)
        return usageError("registry search needs a search term");
    try {
        const { project } = loadProject(".");
        const registry = await resolveRegistry({ registryUrl, project });
        const results = sub === "list" ? registry.index.components : searchRegistry(registry.index, positional.join(" "));
        if (json) {
            process.stdout.write(`${JSON.stringify({ ok: true, source: registry.source, components: results }, null, 2)}\n`);
            return 0;
        }
        if (results.length === 0) {
            process.stdout.write(`No components match "${positional.join(" ")}" in the ${registry.source} registry.\n`);
            return 0;
        }
        process.stdout.write(`Registry: ${registry.source} (${results.length} component${results.length === 1 ? "" : "s"})\n`);
        for (const c of results) {
            const installed = project.components[c.name];
            const mark = installed ? ` [installed ${installed.version}]` : "";
            process.stdout.write(`  ${c.name} ${c.version} — ${c.description}${mark}\n`);
            process.stdout.write(`      USE "${c.component}" · install: kelik add ${c.name}\n`);
        }
        return 0;
    }
    catch (err) {
        return registryErrorExit(err);
    }
}
/**
 * `kelik new <template> [dir] [--force] [--json]` scaffolds a
 * complete project from a package template (spec 3.10);
 * `kelik new --list` lists the templates.
 */
async function commandNew(args) {
    let template = null;
    let dir = null;
    let force = false;
    let json = false;
    let list = false;
    for (const arg of args) {
        if (arg === "--json")
            json = true;
        else if (arg === "--force")
            force = true;
        else if (arg === "--list")
            list = true;
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (template === null)
            template = arg;
        else if (dir === null)
            dir = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (list) {
        const templates = listTemplates();
        if (json) {
            process.stdout.write(`${JSON.stringify({ ok: true, templates }, null, 2)}\n`);
            return 0;
        }
        process.stdout.write("Templates:\n");
        for (const t of templates)
            process.stdout.write(`  ${t.name} — ${t.description}\n`);
        process.stdout.write("Scaffold one with: kelik new <template> [dir]\n");
        return 0;
    }
    if (template === null)
        return usageError("new needs a template name (see: kelik new --list)");
    try {
        const result = scaffoldTemplate(template, dir ?? template, { force });
        if (json) {
            process.stdout.write(`${JSON.stringify({ ok: true, ...result }, null, 2)}\n`);
            return 0;
        }
        process.stdout.write(`Created ${result.template} project "${result.projectName}" in ${result.dir} (${result.files.length} files)\n`);
        process.stdout.write(`Next: cd ${result.dir} && kelik build . — then read README.md for the make-it-yours steps.\n`);
        return 0;
    }
    catch (err) {
        return registryErrorExit(err);
    }
}
/**
 * `kelik create-extension <name>` (spec 3.15): scaffold a
 * community extension that passes the gauntlet out of the box.
 */
async function commandCreateExtension(args) {
    let name = null;
    let dir = ".";
    let force = false;
    let json = false;
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--force")
            force = true;
        else if (arg === "--dir") {
            const value = args[i + 1];
            if (value === undefined)
                return usageError("--dir needs a parent directory");
            dir = value;
            i += 1;
        }
        else if (arg.startsWith("--dir="))
            dir = arg.slice("--dir=".length);
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else if (name === null)
            name = arg;
        else
            return usageError(`unexpected argument: ${arg}`);
    }
    if (name === null)
        return usageError("create-extension needs a name (a lowercase slug such as my-plugin)");
    try {
        const result = scaffoldExtension(name, dir, { force });
        if (json) {
            process.stdout.write(`${JSON.stringify({ ok: true, ...result }, null, 2)}\n`);
            return 0;
        }
        process.stdout.write(`Created extension "${result.name}" in ${result.dir} (${result.files.length} files)\n`);
        process.stdout.write(`Next: cd ${result.dir} && kelik extension test . — it passes out of the box; make it yours, then pack it.\n`);
        return 0;
    }
    catch (err) {
        return registryErrorExit(err);
    }
}
/**
 * `kelik extension test|pack|install` (spec 3.15): the Plugin
 * SDK gauntlet, packaging, and gated install.
 */
async function commandExtension(args) {
    const [sub, ...rest] = args;
    if (sub !== "test" && sub !== "pack" && sub !== "install") {
        return usageError("extension needs a subcommand: test, pack, or install");
    }
    let source = ".";
    let dir = ".";
    let out = null;
    let yes = false;
    let json = false;
    const positional = [];
    for (let i = 0; i < rest.length; i += 1) {
        const arg = rest[i];
        if (arg === "--json")
            json = true;
        else if (arg === "--yes")
            yes = true;
        else if (arg === "--dir") {
            const value = rest[i + 1];
            if (value === undefined)
                return usageError("--dir needs a project directory");
            dir = value;
            i += 1;
        }
        else if (arg.startsWith("--dir="))
            dir = arg.slice("--dir=".length);
        else if (arg === "--out") {
            const value = rest[i + 1];
            if (value === undefined)
                return usageError("--out needs a zip file path");
            out = value;
            i += 1;
        }
        else if (arg.startsWith("--out="))
            out = arg.slice("--out=".length);
        else if (arg.startsWith("-"))
            return usageError(`unknown flag: ${arg}`);
        else
            positional.push(arg);
    }
    if (positional.length > 1)
        return usageError(`unexpected argument: ${positional[1]}`);
    if (positional.length === 1)
        source = positional[0];
    if (sub === "test") {
        const report = testExtension(source);
        if (json) {
            const { testPageOutput: _omit, ok: _ok, ...rest2 } = report;
            process.stdout.write(`${JSON.stringify({ ok: report.ok, ...rest2 }, null, 2)}\n`);
            return report.ok ? 0 : 1;
        }
        process.stdout.write(`Extension test: ${report.name} ${report.version} (hash ${report.hash.slice(0, 12)}…)\n`);
        for (const check of report.checks) {
            process.stdout.write(`  ${check.ok ? "PASS" : "FAIL"} ${check.name} — ${check.detail}\n`);
        }
        for (const d of report.diagnostics) {
            process.stdout.write(`  ${d.severity === "error" ? "Error" : "Warning"} ${d.code}: ${d.message}\n`);
            if (d.fix)
                process.stdout.write(`      Fix: ${d.fix}\n`);
        }
        process.stdout.write(report.ok ? "All checks passed — this extension is safe to install.\n" : "Checks failed — fix the problems above and run again.\n");
        return report.ok ? 0 : 1;
    }
    const loaded = loadPackage(source);
    if (loaded.pkg === null) {
        for (const d of loaded.diagnostics)
            process.stderr.write(`Error: ${d.code} ${d.message}\n`);
        return 1;
    }
    const pkg = loaded.pkg;
    if (sub === "pack") {
        const report = testExtension(source);
        if (!report.ok) {
            process.stderr.write("Error: the extension does not pass kelik extension test — fix it before packing.\n");
            for (const d of report.diagnostics.filter((x) => x.severity === "error")) {
                process.stderr.write(`  ${d.code} ${d.message}\n`);
            }
            return 1;
        }
        const zipPath = out ?? `${pkg.manifest.name}-${pkg.manifest.version}.zip`;
        const { writeFileSync } = await import("node:fs");
        writeFileSync(zipPath, writeZip(pkg.files));
        if (json) {
            process.stdout.write(`${JSON.stringify({ ok: true, zip: zipPath, hash: pkg.hash, name: pkg.manifest.name, version: pkg.manifest.version }, null, 2)}\n`);
            return 0;
        }
        process.stdout.write(`Packed ${pkg.manifest.name} ${pkg.manifest.version} -> ${zipPath} (hash ${pkg.hash.slice(0, 12)}…)\n`);
        process.stdout.write("Install it from Studio (Extensions → Community plugins → upload) or submit it to the registry.\n");
        return 0;
    }
    // install
    process.stdout.write(`"${pkg.manifest.name}" ${pkg.manifest.version} by ${pkg.manifest.author} can:\n`);
    for (const line of permissionLines(pkg.manifest))
        process.stdout.write(`  - ${line}\n`);
    if (!yes) {
        process.stderr.write("Re-run with --yes to approve these permissions and install.\n");
        return 1;
    }
    try {
        const { LocalStore } = await import("./editor/store.js");
        const { installPlugin } = await import("./studio/plugins.js");
        const store = new LocalStore(dir);
        const info = await installPlugin(store, pkg, { badge: "local", source, approved: true });
        if (json) {
            process.stdout.write(`${JSON.stringify({ ok: true, extension: info }, null, 2)}\n`);
            return 0;
        }
        process.stdout.write(`Installed ${info.name} ${info.version} (hash ${info.hash.slice(0, 12)}…) — add it to a page from Studio, or with USE "${info.components[0]?.name ?? ""}".\n`);
        return 0;
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        process.stderr.write(`Error: ${message}\n`);
        return 1;
    }
}
/**
 * `kelik mcp` (spec 3.9): serve the Model Context Protocol over
 * stdio so MCP-capable agents can call Kelik as a tool. Stdout
 * carries protocol frames only — usage/errors go to stderr.
 */
async function commandMcp(args) {
    if (args.length > 0) {
        return usageError("mcp takes no arguments (it serves MCP over stdin/stdout)");
    }
    const { runStdioServer } = await import("./mcp/server.js");
    await runStdioServer();
    return 0;
}
/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */
export async function main(argv) {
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
        case "voice-app":
            return commandVoiceApp(args);
        case "desktop":
            return commandDesktop(args);
        case "model":
            return commandModel(args);
        case "agent":
            return commandAgent(args);
        case "db":
            return commandDb(args);
        case "admin":
            return commandAdmin(args);
        case "brief":
            return commandBrief(args);
        case "generate":
            return commandGenerate(args);
        case "repair":
            return commandRepair(args);
        case "qa":
            return commandQa(args);
        case "review":
            return commandReview("review", args);
        case "fix":
            return commandReview("fix", args);
        case "proof":
            return commandReview("proof", args);
        case "deploy":
            return commandDeploy(args);
        case "tools":
            return commandTools(args);
        case "a11y":
            return commandA11y(args);
        case "assets":
            return commandAssets(args);
        case "fmt":
            return commandFmt(args);
        case "lsp":
            return commandLsp(args);
        case "add":
            return commandAdd(args);
        case "registry":
            return commandRegistry(args);
        case "new":
            return commandNew(args);
        case "create-extension":
            return commandCreateExtension(args);
        case "extension":
            return commandExtension(args);
        case "mcp":
            return commandMcp(args);
        case "editor":
            return commandEditor(args);
        case "live":
            return commandLive(args);
        case "figma":
            return commandFigma(args);
        default:
            return usageError(`unknown command: ${command}`);
    }
}
const invokedPath = process.argv[1];
// Resolve symlinks (npm bin shims link to this file) so `npx kelik`
// and globally installed bins are recognised as direct invocations.
let invokedRealPath = invokedPath;
try {
    if (invokedPath)
        invokedRealPath = realpathSync(invokedPath);
}
catch {
    invokedRealPath = invokedPath;
}
if (invokedRealPath && import.meta.url === pathToFileURL(invokedRealPath).href) {
    main(process.argv.slice(2)).then((code) => {
        process.exitCode = code;
    }, (err) => {
        const message = err instanceof Error ? err.message : String(err);
        process.stderr.write(`Error: ${message}\n`);
        process.exitCode = 1;
    });
}
//# sourceMappingURL=cli.js.map