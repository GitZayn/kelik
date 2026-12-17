/**
 * Kelik MCP tools (spec 3.9): the tool surface an MCP-capable agent
 * calls. Every handler is deterministic, returns structured data,
 * and never throws across the protocol boundary — failures come back
 * as { ok: false, error } tool results (or MCP isError results for
 * invalid arguments).
 *
 * Security posture: handlers operate only on the inputs they are
 * given (source strings / in-memory file maps). No handler reads or
 * writes the filesystem, and none makes network calls. QA browser
 * checks run only when the caller explicitly passes browser: true.
 */
import { compile } from "../compiler.js";
import { buildGrammarJson, COMPILER_VERSION, SPEC_VERSION } from "../grammar.js";
import { verifyDocument } from "../verify.js";
import { buildProofReport } from "../proof-report.js";
import { explain } from "../explain.js";
import { hasErrors } from "../diagnostics.js";
import { expandA11yChecks } from "../proof.js";
import { isLiveUrlAllowed, isSecretShapedKey } from "../live/model.js";
import { buildLanguageCard } from "./language-card.js";
import { reviewProject, fixProject, proofProject } from "../review.js";
import { acceptAttachments, imagesReport, zipAttachment } from "./attachments.js";
import { contextPack, createPolicy, generateDocs, guardAction, indexProject, parsePolicy, planMigration, planTask, schemaFromProject, securityAudit, performanceAudit, dependencyAudit, codeReview, selfDebug, serializePolicy, verifyRequirement, visualTestPlan, grantPermission, denyPermission, revokePermission, activeGrants, classifyAction, PC_SCOPES, createVoiceSession, handleVoiceUtterance, answerVoicePermission, parseVoiceIntent, pendingPermissionCard, } from "../agent/index.js";
import { buildProject, detectStack, exportStack, normalizeStack, generateSite, qaProjectFiles, repairProjectFiles, validateBrief, } from "../engine/index.js";
/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */
function diagJson(d) {
    const out = {
        severity: d.severity,
        code: d.code,
        message: d.message,
        span: {
            line: d.span.line,
            column: d.span.column,
            endLine: d.span.endLine,
            endColumn: d.span.endColumn,
            ...(d.span.file ? { file: d.span.file } : {}),
        },
    };
    if (d.fix) {
        out.fix = {
            description: d.fix.description,
            edits: d.fix.edits.map((e) => ({
                line: e.line,
                column: e.column,
                endLine: e.endLine,
                endColumn: e.endColumn,
                newText: e.newText,
            })),
        };
    }
    return out;
}
function proofJson(result) {
    if (!result.proof)
        return null;
    const p = result.proof;
    return {
        compilerVersion: p.kelik,
        specVersion: p.spec,
        target: result.target,
        bytes: result.stats.bytes,
        gzipBytes: result.stats.gzipBytes,
        requests: result.stats.requests,
        externalRequests: result.stats.externalRequests,
        budgetLimit: result.stats.budgetLimit,
        budgetOk: result.stats.budgetOk,
        requestBudgetLimit: result.stats.requestBudgetLimit,
        requestBudgetOk: result.stats.requestBudgetOk,
        budgetRelaxed: result.stats.budgetRelaxed,
        requestBudgetRelaxed: result.stats.requestBudgetRelaxed,
        a11yChecks: expandA11yChecks(p.a11y.checks),
        a11yTapTargets: p.a11y.tapTargets ?? [0, 0, true],
        a11yFormLabels: p.a11y.formLabels ?? [0, 0, true],
        proofBytes: result.stats.proofBytes,
        buildHash: p.build,
        mirrorOk: p.mirrorOk,
        parts: result.parts,
    };
}
function compileSummary(result, includeOutput) {
    const ok = result.output !== null && !hasErrors(result.diagnostics);
    const out = {
        ok,
        target: result.target,
        bytes: result.stats.bytes,
        gzipBytes: result.stats.gzipBytes,
        requests: result.stats.requests,
        externalRequests: result.stats.externalRequests,
        budgetLimit: result.stats.budgetLimit,
        budgetOk: result.stats.budgetOk,
        requestBudgetLimit: result.stats.requestBudgetLimit,
        requestBudgetOk: result.stats.requestBudgetOk,
        proof: proofJson(result),
        diagnostics: result.diagnostics.map(diagJson),
        errorCount: result.diagnostics.filter((d) => d.severity === "error").length,
        warningCount: result.diagnostics.filter((d) => d.severity === "warning").length,
    };
    if (includeOutput)
        out.html = result.output;
    return out;
}
function asFiles(args) {
    const files = args.files;
    if (files !== undefined) {
        if (typeof files !== "object" || files === null || Array.isArray(files))
            return null;
        const map = {};
        for (const [k, v] of Object.entries(files)) {
            if (typeof v !== "string")
                return null;
            map[k] = v;
        }
        return map;
    }
    const source = args.source;
    if (typeof source === "string")
        return { "index.kelik": source };
    return null;
}
function invalid(message) {
    return { data: { ok: false, error: message }, isError: true };
}
/* ------------------------------------------------------------------ */
/* kelik.json trust preflight                                          */
/* ------------------------------------------------------------------ */
/**
 * A project file map is untrusted input: an agent may be handed a
 * kelik.json it did not write. The in-memory build never reads
 * plugin paths from disk (buildProject ignores "plugins"), but
 * this preflight makes the trust boundary explicit and fails
 * closed instead of silently ignoring config:
 *  - file-map keys and kelik.json path fields must stay inside
 *    the project (no absolute paths, no `..` escapes);
 *  - "plugins" is refused outright — MCP never loads or executes
 *    plugin code named by kelik.json (the CLI in a trusted
 *    project is the plugin route);
 *  - secret-shaped values anywhere in kelik.json (sb_secret_,
 *    service-role JWT, sk_live…, GitHub tokens) are refused by
 *    key path, never echoed — they must not be compiled into a
 *    page or sent to a configured data endpoint;
 *  - live/supabase/sql endpoint URLs must be https (http only
 *    for localhost) with no embedded credentials.
 * Returns a problem description, or null when the map is clean.
 */
export function projectTrustProblem(files) {
    const pathEscapes = (p) => {
        const norm = p.replace(/\\/g, "/");
        return (norm.startsWith("/") ||
            /^[a-zA-Z]:/.test(norm) ||
            norm.split("/").includes(".."));
    };
    for (const key of Object.keys(files)) {
        if (pathEscapes(key))
            return `file path "${key}" escapes the project — MCP file maps use project-relative paths only`;
    }
    const raw = files["kelik.json"];
    if (raw === undefined)
        return null;
    let parsed;
    try {
        parsed = JSON.parse(raw.replace(/^﻿/, ""));
    }
    catch {
        return "kelik.json is not valid JSON — refusing to guess at project config";
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        return "kelik.json must be a JSON object";
    }
    const record = parsed;
    if (Array.isArray(record.plugins) && record.plugins.length > 0) {
        return "kelik.json declares plugins — MCP never loads plugin code from project config (plugin paths are not read or executed here); compile plugin projects with the CLI in a trusted checkout";
    }
    const secretAt = (value, at) => {
        if (typeof value === "string")
            return isSecretShapedKey(value) ? at : null;
        if (Array.isArray(value)) {
            for (let i = 0; i < value.length; i += 1) {
                const hit = secretAt(value[i], `${at}[${i}]`);
                if (hit)
                    return hit;
            }
        }
        else if (value !== null && typeof value === "object") {
            for (const [k, v] of Object.entries(value)) {
                const hit = secretAt(v, at ? `${at}.${k}` : k);
                if (hit)
                    return hit;
            }
        }
        return null;
    };
    const secretPath = secretAt(record, "");
    if (secretPath) {
        return `kelik.json "${secretPath}" contains a secret-shaped key — secret keys stay in your own backend/hosting environment, never in project config; remove it and rotate it`;
    }
    const endpoint = (section, key) => {
        const sec = record[section];
        if (sec === null || typeof sec !== "object" || Array.isArray(sec))
            return null;
        const value = sec[key];
        if (typeof value !== "string" || value.trim() === "")
            return null;
        return isLiveUrlAllowed(value.trim())
            ? null
            : `kelik.json "${section}.${key}" must be an https URL without embedded credentials (http only for localhost)`;
    };
    for (const [section, key] of [
        ["live", "url"],
        ["live", "readUrl"],
        ["supabase", "url"],
        ["sql", "apiUrl"],
    ]) {
        const problem = endpoint(section, key);
        if (problem)
            return problem;
    }
    const pathFields = [
        ["entry", record.entry],
        ["styles", record.styles],
        ["outDir", record.outDir],
    ];
    if (record.layouts !== null && typeof record.layouts === "object" && !Array.isArray(record.layouts)) {
        for (const [k, v] of Object.entries(record.layouts)) {
            pathFields.push([`layouts.${k}`, v]);
        }
    }
    if (Array.isArray(record.pages)) {
        record.pages.forEach((p, i) => {
            if (p !== null && typeof p === "object") {
                pathFields.push([`pages[${i}].file`, p.file]);
                pathFields.push([`pages[${i}].path`, p.path]);
            }
        });
    }
    if (record.components !== null && typeof record.components === "object" && !Array.isArray(record.components)) {
        for (const [k, v] of Object.entries(record.components)) {
            if (v !== null && typeof v === "object") {
                pathFields.push([`components.${k}.file`, v.file]);
            }
        }
    }
    for (const [field, value] of pathFields) {
        if (typeof value === "string" && pathEscapes(value)) {
            return `kelik.json "${field}" escapes the project — project-relative paths only`;
        }
    }
    return null;
}
function qaJson(report, full) {
    const checks = full
        ? report.checks
        : report.checks.filter((c) => c.status !== "pass");
    return {
        ok: report.ok,
        summary: report.summary,
        checks: checks.map((c) => ({ id: c.id, label: c.label, status: c.status, detail: c.detail })),
        note: full
            ? "All checks listed."
            : "Only non-passing checks listed; pass full: true for every check.",
    };
}
/* ------------------------------------------------------------------ */
/* kelik_grammar                                                       */
/* ------------------------------------------------------------------ */
const grammarTool = {
    name: "kelik_grammar",
    description: "Return the Kelik language card: every command, block, style property, rule and error code an agent needs to author valid Kelik pages. Call this first, before writing any Kelik source. Deterministic; generated from the compiler's own grammar tables.",
    inputSchema: {
        type: "object",
        properties: {
            format: {
                type: "string",
                enum: ["card", "json"],
                description: "card = compact text language card (default); json = full grammar.json structure.",
            },
        },
        additionalProperties: false,
    },
};
function grammarHandler(args) {
    const format = args.format ?? "card";
    if (format !== "card" && format !== "json")
        return invalid("format must be \"card\" or \"json\"");
    if (format === "json") {
        return { data: { ok: true, compilerVersion: COMPILER_VERSION, specVersion: SPEC_VERSION, grammar: buildGrammarJson() } };
    }
    return { data: { ok: true, compilerVersion: COMPILER_VERSION, specVersion: SPEC_VERSION, card: buildLanguageCard() } };
}
/* ------------------------------------------------------------------ */
/* kelik_compile                                                       */
/* ------------------------------------------------------------------ */
const compileTool = {
    name: "kelik_compile",
    description: "Compile Kelik source to a self-contained HTML or canvas document. Pass `source` for a single page or `files` (path → content map, including kelik.json) for a multi-page project. Returns ok, byte/gzip/request stats, the proof record summary, and structured diagnostics with machine-applicable fixes. On any error, ok is false and no output is returned — never partial success. Set output: \"full\" to also receive the HTML.",
    inputSchema: {
        type: "object",
        properties: {
            source: { type: "string", description: "Single-page Kelik source." },
            files: {
                type: "object",
                description: "Project file map: relative path → file content (e.g. {\"index.kelik\": \"...\", \"kelik.json\": \"{...}\"}).",
                additionalProperties: { type: "string" },
            },
            target: { type: "string", enum: ["html", "canvas"], description: "Output target (default: page HEAD TARGET, else html)." },
            budget: { type: "number", description: "Project default byte budget (a page HEAD BUDGET overrides it)." },
            requestBudget: { type: "number", description: "Project default external-request budget (a page HEAD REQUESTS overrides it)." },
            output: { type: "string", enum: ["summary", "full"], description: "summary (default) omits HTML; full includes it." },
        },
        additionalProperties: false,
    },
};
function compileHandler(args) {
    const includeOutput = args.output === "full";
    const target = args.target === "html" || args.target === "canvas" ? args.target : undefined;
    if (args.target !== undefined && target === undefined)
        return invalid("target must be \"html\" or \"canvas\"");
    const budget = typeof args.budget === "number" && Number.isFinite(args.budget) ? Math.floor(args.budget) : undefined;
    const requestBudget = typeof args.requestBudget === "number" && Number.isFinite(args.requestBudget) && args.requestBudget >= 0
        ? Math.floor(args.requestBudget)
        : undefined;
    if (args.files !== undefined) {
        const files = asFiles(args);
        if (!files)
            return invalid("files must be an object mapping paths to string contents");
        const trust = projectTrustProblem(files);
        if (trust)
            return invalid(trust);
        const build = buildProject(files);
        return {
            data: {
                ok: build.ok,
                pages: build.pages.map((p) => ({ file: p.file, path: p.path, ...compileSummary(p.result, includeOutput) })),
            },
        };
    }
    if (typeof args.source !== "string")
        return invalid("provide either source (string) or files (object)");
    const result = compile(args.source, { target, defaultBudget: budget ?? null, defaultRequestBudget: requestBudget ?? null });
    return { data: compileSummary(result, includeOutput) };
}
/* ------------------------------------------------------------------ */
/* kelik_verify                                                        */
/* ------------------------------------------------------------------ */
const verifyTool = {
    name: "kelik_verify",
    description: "Verify a compiled Kelik document: recompute its embedded proof record from the file itself and report PASS/FAIL per claim (bytes, budget, mirror parity, security scans). Use after kelik_compile with output: \"full\", or on any Kelik-built HTML you were handed.",
    inputSchema: {
        type: "object",
        properties: {
            html: { type: "string", description: "The compiled HTML document to verify." },
        },
        required: ["html"],
        additionalProperties: false,
    },
};
function verifyHandler(args) {
    if (typeof args.html !== "string" || args.html.length === 0)
        return invalid("html (non-empty string) is required");
    const report = verifyDocument(args.html);
    return {
        data: {
            ok: report.ok,
            verdict: report.ok ? "PASS" : "FAIL",
            target: report.target,
            bytes: report.bytes,
            claims: report.claims.map((c) => ({
                name: c.name,
                ok: c.ok,
                detail: c.detail,
                ...(c.expected !== undefined ? { expected: c.expected } : {}),
                ...(c.actual !== undefined ? { actual: c.actual } : {}),
            })),
        },
    };
}
/* ------------------------------------------------------------------ */
/* kelik_proof_report                                                  */
/* ------------------------------------------------------------------ */
const proofReportTool = {
    name: "kelik_proof_report",
    description: "Build the shareable proof report page for a site: pass every emitted page ({path, html}) and get back the self-contained report HTML plus the honest headline counts — passes N of M guarantees, counting only claims kelik_verify recomputes from the documents. Failures are shown, never hidden.",
    inputSchema: {
        type: "object",
        properties: {
            pages: {
                type: "array",
                description: "Emitted pages: [{ path: \"index.html\", html: \"<compiled document>\" }].",
                items: {
                    type: "object",
                    properties: { path: { type: "string" }, html: { type: "string" } },
                    required: ["path", "html"],
                    additionalProperties: false,
                },
            },
            siteName: { type: "string", description: "Site name for the headline (optional)." },
        },
        required: ["pages"],
        additionalProperties: false,
    },
};
function proofReportHandler(args) {
    if (!Array.isArray(args.pages) || args.pages.length === 0) {
        return invalid("pages (non-empty array of {path, html}) is required");
    }
    const pages = [];
    for (const page of args.pages) {
        const record = page;
        if (typeof record?.path !== "string" || typeof record?.html !== "string") {
            return invalid("each page needs string path and html");
        }
        pages.push({ path: record.path, html: record.html });
    }
    const report = buildProofReport(pages, {
        siteName: typeof args.siteName === "string" ? args.siteName : undefined,
    });
    return {
        data: {
            ok: report.ok,
            passed: report.passed,
            total: report.total,
            pages: report.pages.map((page) => ({
                path: page.path,
                ok: page.ok,
                passed: page.passed,
                total: page.total,
                bytes: page.bytes,
                totalBytes: page.totalBytes,
                totalRequests: page.totalRequests,
            })),
            html: report.html,
        },
    };
}
/* ------------------------------------------------------------------ */
/* kelik_explain                                                       */
/* ------------------------------------------------------------------ */
const explainTool = {
    name: "kelik_explain",
    description: "Explain Kelik things in agent terms. Pass `code` (e.g. \"KL3022\") for a diagnostic code's meaning and how to fix it; pass `construct` (e.g. \"CAROUSEL\") for a command's spec, props and example; or pass `source` for a structured walkthrough of a page (outline, sizes, budget, checks, suggestions).",
    inputSchema: {
        type: "object",
        properties: {
            code: { type: "string", description: "Diagnostic code, e.g. KL3022." },
            construct: { type: "string", description: "Command name, e.g. CAROUSEL or FORM." },
            source: { type: "string", description: "Kelik source to walk through." },
        },
        additionalProperties: false,
    },
};
function explainHandler(args) {
    const g = buildGrammarJson();
    if (typeof args.code === "string") {
        const code = args.code.trim().toUpperCase();
        const found = g.errorCodes.find((e) => e.code.toUpperCase() === code);
        if (!found)
            return { data: { ok: false, error: `unknown diagnostic code: ${code}`, knownCodes: g.errorCodes.map((e) => e.code) } };
        return {
            data: {
                ok: true,
                code: found.code,
                meaning: found.meaning,
                guidance: "Diagnostics carry a 1-based span and usually a machine-applicable fix (text edits). Apply the fix from the kelik_compile diagnostic, or call kelik_repair to apply all fixes automatically, then recompile. Pass `source` to kelik_explain to see each fixable diagnostic with a \"yours → fixed\" diff of the lines its fix changes.",
            },
        };
    }
    if (typeof args.construct === "string") {
        const name = args.construct.trim().toUpperCase();
        const found = g.commands.find((c) => c.name.toUpperCase() === name);
        if (!found)
            return { data: { ok: false, error: `unknown construct: ${name}`, knownConstructs: g.commands.map((c) => c.name) } };
        return { data: { ok: true, construct: found } };
    }
    if (typeof args.source === "string") {
        const report = explain(args.source);
        return { data: { ok: true, report: report } };
    }
    return invalid("provide one of: code, construct, source");
}
/* ------------------------------------------------------------------ */
/* kelik_generate                                                      */
/* ------------------------------------------------------------------ */
const generateTool = {
    name: "kelik_generate",
    description: "Run the full Kelik Generation Engine from a structured business brief: analyse the company (industry, audience, tone, services, location) → choose a design for that business (palette, typography, hero layout, section order; every business gets a different design combination — pass brief.design.avoidFingerprints with fingerprints already issued to other users and Kelik re-varies until different; brief.design.reference {palette, headingFont, hero} only when the user supplied that website as a reference and wants it matched) → generate → repair → QA → compiled summary. The result design field explains the choices and carries the design fingerprint; tell the user why their site looks the way it does. Returns the generated project sources, owner TODOs (data the brief lacked — prices are never invented), the QA report, per-page compile summaries, and a downloadable ZIP attachment (compiled site + editable sources + attached images/files) as an MCP embedded resource — always offer that ZIP to the user as the download. Images: Kelik does not generate photos. If the user wants images in the website, YOU (the connected agent) generate them and pass them as attachments [{name, mimeType, dataBase64, alt}]; they become the site photos and ship in the ZIP. Declare agentCanGenerateImages honestly: if you cannot generate images, pass false and tell the user plainly the site has no photos because you cannot make them — never present placeholder art as real imagery. The result images.userMessage is the plain-words message for the user; pass it on. Brief fields: name, type (driving-school | trades | restaurant | salon | generic-business), tagline, description, location {city, areas, address}, contact {phone, whatsapp, email}, services [{name, description, price, duration}], hours, hoursText, photos [{src, alt}], reviews [{author, text, rating}], brand {primary, accent, background, ink, logo}, pages, tone, form {action, web3formsKey, subject}, effects {particles: bool|{count,color,speed,linked}, reveal: bool|{words}, parallax, gradient} (spec 3.11 decorative motion, reduced-motion safe, particle-budgeted), features {videoHero {src,poster,bytes}, counters [{value,suffix,label}], peekCarousel, modals, autoTabs, wizard, stickyLocations, consent, backToTop, steps, mosaic, hoverCards, megaMenu, videoLightbox} (spec 3.11 FitLab interaction pack; counter values and video files come only from the brief). Programming stack: if the user asks for the website in a programming language/framework (HTML/CSS/JS, PHP, Python, React, Next.js, Vue, WordPress), pass stack (or brief.stack / brief.request with their words) and Kelik exports a runnable project in that stack inside the ZIP under export-<stack>/; tell the user how to run it from the result export field.",
    inputSchema: {
        type: "object",
        properties: {
            brief: { type: "object", description: "The business brief (see tool description for fields)." },
            browser: { type: "boolean", description: "Run headless-browser QA checks too (default false; static checks always run)." },
            output: { type: "string", enum: ["summary", "full"], description: "full also includes compiled HTML per page." },
            attachments: {
                type: "array",
                description: "Files from you, the connected agent: [{name, mimeType, dataBase64, alt?, role?: photo|logo|file}]. Images (png/jpg/webp/gif/svg) you generate become the website photos and ship in the ZIP; safe files (pdf/txt/md/json/csv/fonts) ship under attachments/. Max 12 files, 5 MB each.",
                items: {
                    type: "object",
                    properties: {
                        name: { type: "string" },
                        mimeType: { type: "string" },
                        dataBase64: { type: "string" },
                        alt: { type: "string" },
                        role: { type: "string", enum: ["photo", "logo", "file"] },
                    },
                    required: ["name", "mimeType", "dataBase64"],
                    additionalProperties: false,
                },
            },
            agentCanGenerateImages: {
                type: "boolean",
                description: "Declare honestly whether you, the connected agent, can generate images. true: generate hero/gallery images and pass them as attachments. false: the user is told plainly the site has no photos because you cannot make them.",
            },
            zip: { type: "boolean", description: "Include the downloadable ZIP attachment (default true). Set false only when the user does not want a download." },
            stack: { type: "string", enum: ["html", "php", "python", "react", "next", "vue", "wordpress"], description: "Programming language/framework the user asked for. When set (or detected from brief.request words like 'React mein website banao'), the ZIP also contains a runnable export-<stack>/ project in that stack and the result export field explains how to run it." },
        },
        required: ["brief"],
        additionalProperties: false,
    },
};
async function generateHandler(args) {
    if (typeof args.brief !== "object" || args.brief === null)
        return invalid("brief (object) is required");
    const accepted = acceptAttachments(args.attachments);
    if (!accepted.ok)
        return invalid(accepted.error);
    const attachments = accepted.attachments;
    const briefInput = { ...args.brief };
    const briefPhotos = Array.isArray(briefInput.photos) ? [...briefInput.photos] : [];
    const imageAttachments = attachments.filter((a) => a.isImage && a.role !== "file");
    if (imageAttachments.length > 0) {
        // Agent-generated images become the site photos (attached: the
        // real bytes ship in the ZIP, never placeholder-replaced).
        briefInput.photos = [
            ...imageAttachments.map((a) => ({ src: a.path, alt: a.alt, attached: true })),
            ...briefPhotos,
        ];
    }
    const logoAttachment = attachments.find((a) => a.role === "logo");
    if (logoAttachment) {
        const brand = typeof briefInput.brand === "object" && briefInput.brand !== null ? { ...briefInput.brand } : {};
        if (typeof brand.logo !== "string")
            brand.logo = logoAttachment.path;
        briefInput.brand = brand;
    }
    const validation = validateBrief(briefInput);
    if (!validation.ok || validation.brief === null) {
        return {
            data: {
                ok: false,
                stage: "validate",
                diagnostics: validation.diagnostics.map((d) => ({ severity: d.severity, code: d.code, message: d.message, path: d.path, ...(d.fix ? { fix: d.fix } : {}) })),
            },
        };
    }
    const generated = generateSite(briefInput);
    if (!generated.ok) {
        return {
            data: {
                ok: false,
                stage: "generate",
                diagnostics: generated.diagnostics.map((d) => ({ severity: d.severity, code: d.code, message: d.message, path: d.path, ...(d.fix ? { fix: d.fix } : {}) })),
            },
        };
    }
    const { files, report: repair } = repairProjectFiles(generated.files);
    // Yield between stages so the tool timeout can actually fire
    // on a slow hosted CPU instead of hanging the request.
    await new Promise((r) => setImmediate(r));
    const qa = await Promise.race([
        qaProjectFiles(files, { browser: args.browser === true, outDir: null }),
        new Promise((resolve) => setTimeout(() => resolve({
            ok: true,
            checks: [{ id: "qa-timeout", label: "QA checks", status: "skip", detail: "QA took too long on this server and was skipped so the website and ZIP still return. Run kelik_qa separately." }],
            screenshots: [],
            summary: { pass: 0, fail: 0, warn: 0, skip: 1 },
        }), 10_000)),
    ]);
    await new Promise((r) => setImmediate(r));
    const build = buildProject(files);
    const stack = normalizeStack(typeof args.stack === "string" ? args.stack : undefined)
        ?? normalizeStack(typeof briefInput.stack === "string" ? briefInput.stack : undefined)
        ?? detectStack(typeof briefInput.request === "string" ? briefInput.request : undefined);
    const stackExport = stack
        ? exportStack(stack, build.pages.filter((pg) => pg.result.output).map((pg) => ({
            path: pg.path,
            label: generated.pages.find((gp) => gp.path === pg.path)?.label ?? pg.path,
            html: pg.result.output,
        })), String(briefInput.name ?? "Kelik website"), Object.fromEntries(Object.entries(files).filter(([path]) => /\.(svg|png|jpe?g|webp|gif|ico)$/i.test(path))))
        : null;
    const includeOutput = args.output === "full";
    const images = imagesReport({
        attachments,
        briefPhotoCount: briefPhotos.length,
        agentCanGenerateImages: typeof args.agentCanGenerateImages === "boolean" ? args.agentCanGenerateImages : undefined,
    });
    // Downloadable ZIP: compiled site at the root, editable sources
    // under project/, agent attachments at their site paths.
    let attachment = null;
    if (args.zip !== false) {
        const encoder = new TextEncoder();
        const entries = [];
        const seen = new Set();
        const add = (path, bytes) => {
            if (seen.has(path))
                return;
            seen.add(path);
            entries.push({ path, bytes });
        };
        for (const page of build.pages) {
            if (page.result.output)
                add(page.path, encoder.encode(page.result.output));
        }
        for (const [path, content] of Object.entries(files)) {
            if (path.endsWith(".html"))
                add(path, encoder.encode(content));
        }
        for (const a of attachments)
            add(a.path, a.bytes);
        for (const [path, content] of Object.entries(files)) {
            add(`project/${path}`, encoder.encode(content));
        }
        if (stackExport) {
            for (const [path, content] of Object.entries(stackExport.files)) {
                add(`export-${stackExport.stack}/${path}`, encoder.encode(content));
            }
        }
        add("README.txt", encoder.encode(`${String(briefInput.name ?? briefInput.businessName ?? "Kelik website")}\n\nOpen index.html to see the website. The editable Kelik project is in project/.\n${images.userMessage}\n`));
        const slug = String(briefInput.name ?? briefInput.businessName ?? "kelik-website").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "kelik-website";
        attachment = zipAttachment(`${slug}-website.zip`, entries);
    }
    return {
        data: {
            ok: build.ok && qa.ok,
            images,
            userMessage: images.userMessage,
            ...(attachment ? { attachment } : {}),
            pack: generated.pack,
            ...(stackExport ? { export: { stack: stackExport.stack, run: stackExport.run, notes: stackExport.notes, files: Object.keys(stackExport.files).sort() } } : {}),
            design: generated.design,
            pages: generated.pages.map((p) => ({ kind: p.kind, path: p.path, label: p.label })),
            files,
            todos: generated.todos,
            repair: {
                ok: repair.ok,
                fixesApplied: repair.fixesApplied,
                changedFiles: repair.changedFiles,
                remaining: repair.remaining.map((r) => ({ file: r.file, diagnostic: diagJson(r.diagnostic) })),
            },
            qa: qaJson(qa, false),
            compiled: build.pages.map((p) => ({ file: p.file, path: p.path, ...compileSummary(p.result, includeOutput) })),
        },
    };
}
/* ------------------------------------------------------------------ */
/* kelik_repair                                                        */
/* ------------------------------------------------------------------ */
const repairTool = {
    name: "kelik_repair",
    description: "Repair Kelik source automatically: compile, apply the compiler's machine-applicable fixes, and repeat until clean (or only unfixable diagnostics remain). Pass `source` or `files`. Returns the repaired source/files, every fix applied per iteration, and any remaining diagnostics. Deterministic; never rewrites by guessing — only compiler-issued fixes are applied.",
    inputSchema: {
        type: "object",
        properties: {
            source: { type: "string", description: "Single-page Kelik source to repair." },
            files: { type: "object", description: "Project file map to repair.", additionalProperties: { type: "string" } },
            maxIterations: { type: "number", description: "Compile→fix rounds (default 8, max 32)." },
        },
        additionalProperties: false,
    },
};
function repairHandler(args) {
    const files = asFiles(args);
    if (!files)
        return invalid("provide either source (string) or files (object)");
    const trust = projectTrustProblem(files);
    if (trust)
        return invalid(trust);
    const maxIterations = typeof args.maxIterations === "number" ? args.maxIterations : undefined;
    const { files: repaired, report } = repairProjectFiles(files, { maxIterations });
    const single = args.files === undefined;
    return {
        data: {
            ok: report.ok,
            fixesApplied: report.fixesApplied,
            changedFiles: report.changedFiles,
            iterations: report.iterations.map((it) => ({
                iteration: it.iteration,
                errorsBefore: it.errorsBefore,
                warningsBefore: it.warningsBefore,
                errorsAfter: it.errorsAfter,
                fixes: it.applied.map((f) => ({ file: f.file, code: f.code, description: f.description })),
            })),
            remaining: report.remaining.map((r) => ({ file: r.file, diagnostic: diagJson(r.diagnostic) })),
            ...(single ? { source: repaired["index.kelik"] ?? "" } : { files: repaired }),
        },
    };
}
/* ------------------------------------------------------------------ */
/* kelik_qa                                                            */
/* ------------------------------------------------------------------ */
const qaTool = {
    name: "kelik_qa",
    description: "Run Kelik QA over a page or project: compile cleanliness, budgets, SEO/meta completeness, accessibility (contrast, alt text, tap targets), form wiring, honesty checks (no invented prices), and — with browser: true — headless viewport checks (overflow, tap targets) at desktop-1300 and mobile-390. Returns a structured pass/fail/warn/skip report. Static checks always run; browser checks are opt-in.",
    inputSchema: {
        type: "object",
        properties: {
            source: { type: "string", description: "Single-page Kelik source." },
            files: { type: "object", description: "Project file map.", additionalProperties: { type: "string" } },
            browser: { type: "boolean", description: "Also run headless-browser viewport checks (default false)." },
            full: { type: "boolean", description: "List every check, not only non-passing ones (default false)." },
        },
        additionalProperties: false,
    },
};
async function qaHandler(args) {
    const files = asFiles(args);
    if (!files)
        return invalid("provide either source (string) or files (object)");
    const trust = projectTrustProblem(files);
    if (trust)
        return invalid(trust);
    const report = await qaProjectFiles(files, { browser: args.browser === true, outDir: null });
    return { data: qaJson(report, args.full === true) };
}
/* ------------------------------------------------------------------ */
/* kelik_agent — Kelik AI framework (3.20.27)                          */
/* ------------------------------------------------------------------ */
const agentTool = {
    name: "kelik_agent",
    description: "Kelik AI agent framework over a project file map (Kelik, HTML, CSS, JS, PHP, SQL): action index (project understanding: symbols, dependencies, architecture), context (ranked context pack for a task, budget-capped), debug (reproduce, root-cause, machine-fix, re-verify), requirement (verify a requirement like 'add booking' against real evidence, honest pass/fail/unknown), audit (security + performance + dependency + code review + visual plan), plan (multi-agent task graph: planner/developer/debugger/database/security/testing), schema (database schema + relationships), migration (fromSql/toSql -> statements + rollback, destructive flagged), docs (generated project documentation). Deterministic; no model call inside.",
    inputSchema: {
        type: "object",
        properties: {
            action: { type: "string", enum: ["index", "context", "debug", "requirement", "audit", "plan", "schema", "migration", "docs"] },
            files: { type: "object", description: "Project file map.", additionalProperties: { type: "string" } },
            task: { type: "string", description: "Task or requirement text (context/requirement/plan)." },
            budgetChars: { type: "number" },
            fromSql: { type: "string" },
            toSql: { type: "string" },
        },
        required: ["action"],
        additionalProperties: false,
    },
};
function agentHandler(args) {
    const action = String(args.action ?? "");
    if (action === "migration") {
        if (typeof args.fromSql !== "string" || typeof args.toSql !== "string")
            return invalid("migration needs fromSql and toSql");
        return { data: { ok: true, ...planMigration(args.fromSql, args.toSql) } };
    }
    const files = asFiles(args);
    if (!files)
        return invalid("provide files (object) for this action");
    const task = typeof args.task === "string" ? args.task : "";
    switch (action) {
        case "index": return { data: { ok: true, ...indexProject(files) } };
        case "context": {
            if (!task)
                return invalid("context needs task");
            return { data: { ok: true, ...contextPack(files, task, typeof args.budgetChars === "number" ? args.budgetChars : undefined) } };
        }
        case "debug": return { data: { ok: true, ...selfDebug(files) } };
        case "requirement": {
            if (!task)
                return invalid("requirement needs task");
            return { data: { ok: true, ...verifyRequirement(task, files) } };
        }
        case "audit": return { data: { ok: true, security: securityAudit(files), performance: performanceAudit(files), dependencies: dependencyAudit(files), review: codeReview(files), visual: visualTestPlan(files) } };
        case "plan": {
            if (!task)
                return invalid("plan needs task");
            return { data: { ok: true, tasks: planTask(task, files) } };
        }
        case "schema": return { data: { ok: true, ...schemaFromProject(files) } };
        case "docs": return { data: { ok: true, markdown: generateDocs(files) } };
        default: return invalid(`unknown agent action: ${action}`);
    }
}
/* ------------------------------------------------------------------ */
/* kelik_permission — PC-use permissions (3.20.27)                     */
/* ------------------------------------------------------------------ */
const permissionTool = {
    name: "kelik_permission",
    description: "PC-use permissions: the agent must never use the user's computer (screen, mouse, keyboard, apps, files, terminal, browser, network, installs, publishing, logins, payments) without a user grant. Stateless: pass the stored policy JSON (or omit for a fresh deny-by-default policy), get back the decision plus the updated policy JSON to store. Actions: classify (action text -> scope + risk), guard (classify + check; run the action only when decision is allowed; needs-approval returns the exact prompt to show the user), grant (record the user's yes: once/session/timed/always, optional target/task limits), deny (record the user's no; beats grants), revoke, list (active grants + audit).",
    inputSchema: {
        type: "object",
        properties: {
            action: { type: "string", enum: ["classify", "guard", "grant", "deny", "revoke", "list"] },
            policy: { type: "string", description: "Stored policy JSON from a previous call." },
            text: { type: "string", description: "Action description (classify/guard)." },
            scope: { type: "string", enum: [...PC_SCOPES] },
            duration: { type: "string", enum: ["once", "session", "timed", "always"] },
            minutes: { type: "number" },
            target: { type: "string" },
            taskId: { type: "string" },
            grantId: { type: "string" },
        },
        required: ["action"],
        additionalProperties: false,
    },
};
function permissionHandler(args) {
    const action = String(args.action ?? "");
    const text = typeof args.text === "string" ? args.text : "";
    if (action === "classify") {
        if (!text)
            return invalid("classify needs text");
        return { data: { ok: true, ...classifyAction(text) } };
    }
    let policy = createPolicy();
    if (typeof args.policy === "string" && args.policy.trim()) {
        try {
            policy = parsePolicy(args.policy);
        }
        catch {
            return invalid("policy is not valid JSON");
        }
    }
    const scope = typeof args.scope === "string" ? args.scope : undefined;
    switch (action) {
        case "guard": {
            if (!text)
                return invalid("guard needs text");
            const r = guardAction(policy, text, { target: typeof args.target === "string" ? args.target : undefined, taskId: typeof args.taskId === "string" ? args.taskId : undefined });
            return { data: { ok: true, scope: r.scope, why: r.why, decision: r.decision, policy: serializePolicy(r.policy) } };
        }
        case "grant": {
            if (!scope)
                return invalid("grant needs scope");
            const r = grantPermission(policy, scope, {
                duration: args.duration ?? "once",
                minutes: typeof args.minutes === "number" ? args.minutes : undefined,
                target: typeof args.target === "string" ? args.target : undefined,
                taskId: typeof args.taskId === "string" ? args.taskId : undefined,
            });
            return { data: { ok: true, grant: r.grant, policy: serializePolicy(r.policy) } };
        }
        case "deny": {
            if (!scope)
                return invalid("deny needs scope");
            return { data: { ok: true, policy: serializePolicy(denyPermission(policy, scope)) } };
        }
        case "revoke": {
            const id = typeof args.grantId === "string" ? args.grantId : scope;
            if (!id)
                return invalid("revoke needs grantId or scope");
            return { data: { ok: true, policy: serializePolicy(revokePermission(policy, id)) } };
        }
        case "list":
            return { data: { ok: true, grants: activeGrants(policy), denied: policy.denied, audit: policy.audit } };
        default: return invalid(`unknown permission action: ${action}`);
    }
}
/* ------------------------------------------------------------------ */
/* kelik_voice — English voice interface brain (3.20.28)               */
/* ------------------------------------------------------------------ */
const voiceTool = {
    name: "kelik_voice",
    description: "Kelik Voice: understand a full spoken English sentence (not fixed commands) and answer in English, with PC-use permission enforced. Actions: parse (sentence -> intent plan + PC scope/risk), utterance (one spoken turn against a stored policy JSON; PC actions return needsPermission with the exact card text and a pending plan — run nothing until the user allows), answer (record the user's yes/no for the pending plan: once/session/always/deny; returns readyToRun only when allowed). Stateless: pass policy + pending back from the previous call. The microphone interface itself is `kelik voice-app`.",
    inputSchema: {
        type: "object",
        properties: {
            action: { type: "string", enum: ["parse", "utterance", "answer"] },
            text: { type: "string", description: "What the user said, in English." },
            policy: { type: "string", description: "Stored policy JSON from a previous call." },
            pending: { type: "object", description: "Pending plan from a previous utterance call." },
            answer: { type: "string", enum: ["once", "session", "always", "deny"] },
        },
        required: ["action"],
        additionalProperties: false,
    },
};
function voiceHandler(args) {
    const action = String(args.action ?? "");
    const text = typeof args.text === "string" ? args.text : "";
    if (action === "parse") {
        if (!text)
            return invalid("parse needs text");
        return { data: { ok: true, plan: parseVoiceIntent(text) } };
    }
    let policy = createPolicy();
    if (typeof args.policy === "string" && args.policy.trim()) {
        try {
            policy = parsePolicy(args.policy);
        }
        catch {
            return invalid("policy is not valid JSON");
        }
    }
    const session = createVoiceSession(policy);
    if (args.pending && typeof args.pending === "object")
        session.pending = args.pending;
    if (action === "utterance") {
        if (!text)
            return invalid("utterance needs text");
        const turn = handleVoiceUtterance(session, text);
        return { data: { ok: true, reply: turn.reply, plan: turn.plan, needsPermission: turn.needsPermission, readyToRun: turn.readyToRun, card: pendingPermissionCard(turn.session), pending: turn.session.pending ?? null, policy: serializePolicy(turn.session.policy) } };
    }
    if (action === "answer") {
        const a = String(args.answer ?? "");
        if (!["once", "session", "always", "deny"].includes(a))
            return invalid("answer needs once|session|always|deny");
        const turn = answerVoicePermission(session, a === "deny" ? "deny" : "allow", a === "session" ? "session" : a === "always" ? "always" : "once");
        return { data: { ok: true, reply: turn.reply, plan: turn.plan, needsPermission: false, readyToRun: turn.readyToRun, pending: null, policy: serializePolicy(turn.session.policy) } };
    }
    return invalid(`unknown voice action: ${action}`);
}
/* ------------------------------------------------------------------ */
/* kelik_review / kelik_fix / kelik_proof — other stacks               */
/* ------------------------------------------------------------------ */
const reviewFilesSchema = {
    type: "object",
    properties: {
        files: { type: "object", description: "Project file map: relative path → content. Any stack: React/Next JSX/TSX, Vue, Angular, Svelte, HTML/CSS/JS, PHP/WordPress, Django/Flask templates, Rails ERB, static.", additionalProperties: { type: "string" } },
    },
    required: ["files"],
    additionalProperties: false,
};
const reviewTool = {
    name: "kelik_review",
    description: "Review a website YOU built in any stack (React/Next, Vue, Angular, Svelte, HTML/CSS/JS, PHP/WordPress, Python templates, Rails ERB, static) and get Kelik's structured findings: mobile overflow/viewport, tap targets <44px, contrast <4.5:1, form labels/action/delivery, SEO title/meta/JSON-LD, image alt/size/lazy, broken/dead links, performance smells, raw-HTML XSS sinks, and honesty flags on prices/reviews (verify real — Kelik never edits them). Each finding: code, severity, file, line, message, exact fix, fixable flag. Call this before shipping any agent-built site, then kelik_fix, then kelik_proof.",
    inputSchema: reviewFilesSchema,
};
const fixTool = {
    name: "kelik_fix",
    description: "Apply Kelik's SAFE mechanical fixes to a site in any stack and return the fixed file map plus a diff: viewport/lang/meta from the page's own text, alt text, lazy loading, 44px tap targets, contrast colour, fluid max-width instead of fixed px overflow, form aria-labels, email input type, rel=noopener, JSX class→className/for→htmlFor, Django csrf_token. Never invents content, prices or reviews; anything needing a human decision stays in the after-report.",
    inputSchema: reviewFilesSchema,
};
const proofTool = {
    name: "kelik_proof",
    description: "Proof for a site in any stack: score before/after Kelik's safe fixes, per-category pass/warn/fail (mobile, accessibility, SEO, forms, links, performance, security, honesty), remaining findings, and an honest verdict (PASS / READY WITH WARNINGS / NOT READY). Show this to the user instead of claiming the site is perfect.",
    inputSchema: reviewFilesSchema,
};
function reviewHandler(args) {
    const files = asFiles(args);
    if (!files)
        return invalid("files (object mapping paths to string contents) is required");
    return { data: { ok: true, ...reviewProject(files) } };
}
function fixHandler(args) {
    const files = asFiles(args);
    if (!files)
        return invalid("files (object mapping paths to string contents) is required");
    const r = fixProject(files);
    return { data: { ok: true, files: r.files, applied: r.applied, diff: r.diff, before: r.before.summary, after: r.after } };
}
function proofHandler(args) {
    const files = asFiles(args);
    if (!files)
        return invalid("files (object mapping paths to string contents) is required");
    return { data: { ok: true, ...proofProject(files) } };
}
/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */
export const MCP_TOOLS = [
    grammarTool,
    compileTool,
    verifyTool,
    proofReportTool,
    explainTool,
    generateTool,
    repairTool,
    qaTool,
    agentTool,
    permissionTool,
    voiceTool,
    reviewTool,
    fixTool,
    proofTool,
];
const HANDLERS = {
    kelik_grammar: grammarHandler,
    kelik_compile: compileHandler,
    kelik_verify: verifyHandler,
    kelik_proof_report: proofReportHandler,
    kelik_explain: explainHandler,
    kelik_generate: generateHandler,
    kelik_repair: repairHandler,
    kelik_qa: qaHandler,
    kelik_agent: agentHandler,
    kelik_permission: permissionHandler,
    kelik_voice: voiceHandler,
    kelik_review: reviewHandler,
    kelik_fix: fixHandler,
    kelik_proof: proofHandler,
};
/**
 * Every tool call is time-bounded (default 25s, override with
 * KELIK_MCP_TOOL_TIMEOUT_MS). A hosted kelik_generate once hung
 * 12+ minutes with no answer; now the caller gets an honest
 * timeout error it can act on instead of silence.
 */
export async function callTool(name, args, timeoutMs = Number(process.env.KELIK_MCP_TOOL_TIMEOUT_MS) || 25_000) {
    const handler = HANDLERS[name];
    if (!handler)
        return invalid(`unknown tool: ${name}`);
    try {
        return await Promise.race([
            handler(args ?? {}),
            new Promise((resolve) => setTimeout(() => resolve({
                data: {
                    ok: false,
                    error: `tool ${name} timed out after ${Math.round(timeoutMs / 1000)}s on this server. Nothing was returned. Try again, or with a smaller brief / zip: false / browser: false.`,
                    timedOut: true,
                },
                isError: true,
            }), timeoutMs)),
        ]);
    }
    catch (err) {
        return {
            data: { ok: false, error: `tool ${name} failed: ${err instanceof Error ? err.message : String(err)}` },
            isError: true,
        };
    }
}
//# sourceMappingURL=tools.js.map