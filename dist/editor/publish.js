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
import { error as diagError, spanAt } from "../diagnostics.js";
import { defaultLayoutName } from "../expand.js";
import { plainDiagnostics } from "./plain.js";
import { parseManifest } from "../assets/manifest.js";
import { projectDataRepos } from "../project.js";
import { prepareBlog } from "../studio/blog.js";
import { parseRedirects, redirectOutputFiles } from "../studio/permalinks.js";
import { legacyPagePath, legacyRedirectHtml, pageOutputPath } from "../urls.js";
function resolveFrom(files, relPath) {
    const normalized = relPath.replace(/\\/g, "/").replace(/^\.\//, "");
    const source = files.read(normalized);
    return source === null ? null : { source, file: normalized };
}
function joinRel(base, rel) {
    const parts = `${base}/${rel}`.split("/");
    const out = [];
    for (const part of parts) {
        if (part === "" || part === ".")
            continue;
        if (part === "..")
            out.pop();
        else
            out.push(part);
    }
    return out.join("/");
}
function dirnameRel(rel) {
    const at = rel.lastIndexOf("/");
    return at === -1 ? "" : rel.slice(0, at);
}
/** Provider-based twin of loadInstalledComponents (registry.ts). */
function loadComponents(project, files) {
    const components = [];
    const diagnostics = [];
    for (const [name, record] of Object.entries(project.components)) {
        const source = files.read(record.file);
        if (source === null) {
            diagnostics.push(diagError("KL3070", `Installed component "${name}" is missing: ${record.file} was recorded in kelik.json but the file does not exist — reinstall it with kelik add ${name}`, spanAt(1, 1)));
            continue;
        }
        const parsed = parseComponentFile(source);
        for (const d of parsed.diagnostics) {
            if (d.span.file === undefined)
                d.span.file = record.file;
            diagnostics.push(d);
        }
        if (parsed.components)
            components.push(...parsed.components);
    }
    return { components, diagnostics };
}
export function expandOptionsFrom(project, files, pageFile, pagePath) {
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
        // Same header/footer on every page (posts/archive/shop too):
        // the shared layout applies automatically unless a page
        // explicitly writes LAYOUT "none".
        defaultLayout: defaultLayoutName(project.layouts, files.read("layouts/main.kelik") !== null),
        tokens: project.tokens,
        projectStyles: (() => {
            if (!project.styles)
                return null;
            const resolved = resolveFrom(files, project.styles);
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
        pages: project.pages.filter((p) => p.nav !== false),
        pagePath,
        web3formsKey: project.forms?.web3formsKey,
        externalComponents: installed.components,
        externalComponentDiagnostics: installed.diagnostics,
    };
}
/**
 * Blog-aware compile context (spec 3.13): when the blog is
 * enabled, generated blog sources overlay the provider and the
 * augmented page list makes blog paths known to link checks and
 * PAGES navigation. A leak-guard failure becomes an error
 * diagnostic, never a crash.
 */
function blogContext(project, files, now) {
    if (project.blog === null)
        return { project, files, prepared: null, guardError: null };
    try {
        const prepared = prepareBlog(project, files, now);
        if (prepared === null)
            return { project, files, prepared: null, guardError: null };
        return { project: prepared.project, files: prepared.files, prepared, guardError: null };
    }
    catch (err) {
        return {
            project,
            files,
            prepared: null,
            guardError: err instanceof Error ? err.message : "The blog safety check failed.",
        };
    }
}
/** Compile one page (preview or publish) from the provider. */
export function compilePage(project, files, pageFile, pagePath, targetOverride, now = new Date()) {
    const ctx = blogContext(project, files, now);
    project = ctx.project;
    files = ctx.files;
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
        knownPages: project.pages.length > 0
            ? { paths: project.pages.map((p) => p.path), authoritative: true, currentPage: pagePath }
            : undefined,
        supabase: project.supabase ?? undefined,
        sql: project.sql ?? undefined,
        live: project.live ?? undefined,
    });
    const diagnostics = plainDiagnostics(result.diagnostics, pageFile);
    // Blog problems surface on blog pages; the leak guard surfaces
    // everywhere (it means the publish payload itself is unsafe).
    if (ctx.guardError !== null) {
        diagnostics.push({
            code: "KL3136",
            severity: "error",
            plain: ctx.guardError,
            technical: ctx.guardError,
            file: "blog/posts.json",
        });
    }
    else if (ctx.prepared !== null && (pageFile === "src/blog.kelik" || pageFile.startsWith("src/blog/"))) {
        for (const problem of ctx.prepared.problems) {
            diagnostics.push({
                code: problem.code,
                severity: problem.severity,
                plain: problem.plain,
                technical: problem.plain,
                file: "blog/posts.json",
            });
        }
    }
    const hasErrors = diagnostics.some((d) => d.severity === "error");
    return {
        html: result.html,
        bytes: result.bytes,
        diagnostics,
        hasErrors,
    };
}
/**
 * Build + verify the whole site. Returns output files only when
 * every page compiles clean and every proof verifies.
 */
export function buildSite(project, files, now = new Date()) {
    const ctx = blogContext(project, files, now);
    const effectiveProject = ctx.project;
    const effectiveFiles = ctx.files;
    const pageEntries = effectiveProject.pages.length > 0
        ? effectiveProject.pages
        : [{ file: effectiveProject.entry, path: "index.html", label: "Home" }];
    const outFiles = {};
    const pages = [];
    const problems = [];
    let totalBytes = 0;
    let claimsPassed = 0;
    let claimsTotal = 0;
    if (ctx.guardError !== null) {
        problems.push({
            code: "KL3136",
            severity: "error",
            plain: ctx.guardError,
            technical: ctx.guardError,
            file: "blog/posts.json",
        });
    }
    if (ctx.prepared !== null) {
        for (const problem of ctx.prepared.problems) {
            if (problem.severity === "error") {
                problems.push({
                    code: problem.code,
                    severity: "error",
                    plain: problem.plain,
                    technical: problem.plain,
                    file: "blog/posts.json",
                });
            }
        }
    }
    for (const entry of pageEntries) {
        const compiled = compilePage(effectiveProject, effectiveFiles, entry.file, entry.path, undefined, now);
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
            outFiles[pageOutputPath(entry.path)] = compiled.html;
            const legacy = legacyPagePath(entry.path);
            const redirect = legacyRedirectHtml(entry.path);
            if (legacy && redirect && !(legacy in outFiles))
                outFiles[legacy] = redirect;
            totalBytes += compiled.bytes;
        }
        else {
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
    // Blog problems surface both site-wide and on the blog page;
    // report each once.
    const seenProblems = new Set();
    const dedupedProblems = problems.filter((p) => {
        const key = `${p.plain}|${p.technical}`;
        if (seenProblems.has(key))
            return false;
        seenProblems.add(key);
        return true;
    });
    problems.length = 0;
    problems.push(...dedupedProblems);
    const ok = pages.every((p) => p.ok) && !problems.some((p) => p.severity === "error");
    if (ok) {
        // Redirects manager: publish static redirect pages (plus
        // _redirects / redirects.json) from kelik.json siteTools.
        // A redirect never shadows a live page output.
        try {
            const rawConfig = effectiveFiles.read("kelik.json");
            const parsed = rawConfig ? JSON.parse(rawConfig) : null;
            const siteTools = parsed?.siteTools;
            const redirects = parseRedirects(siteTools?.redirects);
            for (const [path, contents] of Object.entries(redirectOutputFiles(redirects))) {
                if (!(path in outFiles)) {
                    outFiles[path] = contents;
                    totalBytes += Buffer.byteLength(contents, "utf8");
                }
            }
        }
        catch {
            // A malformed kelik.json already failed the page builds
            // above; redirects simply do not publish.
        }
    }
    if (ok && ctx.prepared !== null) {
        for (const [path, contents] of Object.entries(ctx.prepared.extraFiles)) {
            outFiles[path] = contents;
            totalBytes += Buffer.byteLength(contents, "utf8");
        }
    }
    return {
        ok,
        files: ok ? outFiles : {},
        pages,
        problems,
        totalBytes: ok ? totalBytes : 0,
        claimsPassed,
        claimsTotal,
        ...(ctx.prepared !== null
            ? {
                blog: {
                    visibleCount: ctx.prepared.visible.length,
                    liveRows: ctx.prepared.liveRows,
                    rssPath: ctx.prepared.rssPath,
                },
            }
            : {}),
    };
}
//# sourceMappingURL=publish.js.map