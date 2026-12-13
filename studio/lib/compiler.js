/**
 * Kelik compiler facade — the programmatic API agents and tools call.
 *
 * Pipeline: Source → Lexer → Parser → AST → Semantic Analysis → Code Generation.
 * compile() runs the whole pipeline and never throws: every problem is
 * reported as a Diagnostic, and output is null when any error occurred.
 *
 * Targets (selection order, spec 2.0): an explicit CompileOptions.target
 * (the CLI --target flag, or a kelik.json "target" in project builds)
 * wins; otherwise the page's HEAD TARGET property; otherwise "html".
 *  - "html" (default since spec 2.0): semantic HTML/CSS, zero JavaScript
 *    unless a button carries an action. The recommended target for
 *    SEO-critical pages.
 *  - "canvas": a hybrid document — a minimal HTML shell whose visual
 *    layer is a <canvas> drawn entirely by generated JavaScript (no
 *    HTML/CSS content elements for layout/styling), plus a
 *    visually-hidden semantic mirror layer (title/meta/JSON-LD and text
 *    identical to the canvas content) so the page is indexable, a
 *    built-in Reader view that renders the mirror visibly, and a
 *    <noscript> fallback.
 *
 * Budget contract (spec 1.2): a HEAD BUDGET (or a project default
 * budget) caps the emitted size per target. Over-budget output is
 * KL3022 (error, output null, but stats still report the measured
 * size); output within 10% of the limit warns KL3023.
 *
 * Compilation is deterministic: same input + same options → byte-identical
 * output. No timestamps or randomness are embedded (the proof record
 * included — see src/proof.ts).
 */
// Kelik Studio browser shim: gzipSync is used only for size
// estimation, so the browser build reports the uncompressed size.
const gzipSync = (input) =>
  typeof input === "string" ? new TextEncoder().encode(input) : input;
import { error, hasErrors, spanAt, warning } from "./diagnostics.js";
import { parse } from "./parser.js";
import { analyze } from "./semantic.js";
import { generate } from "./codegen/index.js";
import { createRegistry } from "./plugins.js";
import { getProp } from "./ast.js";
import { embeddedSecretFindings, pageEditEnabled } from "./edit.js";
import { formatBytes, pageBudgetBytes, pageBudgetRelaxed, pageRequestBudget } from "./proof.js";
import { localizeDiagnostics } from "./i18n/index.js";
import { expandProgram } from "./expand.js";
import { manifestBytesFor } from "./assets/manifest.js";
import { walkBody } from "./ast.js";
import { applyDisplayConditions, deriveDisplayContext, parseDisplayCondition, } from "./display/model.js";
import { isLiveApiUrlAllowed } from "./live/api-runtime.js";
import { largestWeightContributors, measurePageWeight, normaliseLocalPath } from "./budget.js";
function countRequests(output) {
    // 1 document + each unique referenced image (the canvas mirror and the
    // scene data reference the same image; count it once).
    const urls = new Set();
    for (const m of output.matchAll(/<img[^>]+src="([^"]+)"/gi))
        urls.add(m[1]);
    for (const m of output.matchAll(/"src"\s*:\s*"([^"]+)"/g))
        urls.add(m[1]);
    return 1 + urls.size;
}
/** "runtime 10,234 bytes, mirror 448 bytes, proof 912 bytes" (largest first). */
export function largestContributors(parts, count = 3) {
    return Object.entries(parts)
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, count)
        .map(([name, n]) => `${name} ${formatBytes(n)}`)
        .join(", ");
}
const EMPTY_STATS = {
    bytes: 0,
    gzipBytes: 0,
    requests: 0,
    budgetLimit: null,
    budgetOk: null,
    externalRequests: 0,
    requestBudgetLimit: null,
    requestBudgetOk: null,
    budgetRelaxed: null,
    requestBudgetRelaxed: null,
    proofBytes: 0,
    assetBytes: 0,
    localAssetBytes: 0,
    totalBytes: 0,
    totalRequests: 0,
};
/**
 * Derive the known-page set for local-link checking (spec 3.10):
 * an explicit option wins; an expand page list is authoritative;
 * otherwise the compile knows only its own page (partial mode).
 */
function deriveKnownPages(options) {
    if (options.knownPages !== undefined)
        return options.knownPages;
    const pages = options.expand?.pages;
    const sourcePage = options.sourceName !== undefined
        ? options.sourceName.split(/[\\/]/).pop()?.replace(/\.kelik$/i, ".html")
        : undefined;
    if (pages !== undefined && pages.length > 0) {
        const matched = options.sourceName !== undefined
            ? pages.find((p) => p.file.split(/[\\/]/).pop() === options.sourceName?.split(/[\\/]/).pop())?.path
            : undefined;
        return {
            paths: pages.map((p) => p.path),
            authoritative: true,
            currentPage: options.expand?.pagePath ?? matched ?? sourcePage,
        };
    }
    const currentPage = options.expand?.pagePath ?? sourcePage;
    if (currentPage !== undefined && currentPage !== "") {
        return { paths: [currentPage], authoritative: false, currentPage };
    }
    return undefined;
}
/**
 * Spec 3.7: typical-variant bytes of the images this page
 * references, plus a KL3062 warning for each local image the
 * manifest does not know (the original is used as-is).
 */
function assetBytesFor(ast, manifest, diagnostics) {
    const srcs = [];
    walkBody(ast.page?.body?.children ?? [], (node) => {
        const check = (src, span) => {
            if (!src)
                return;
            const clean = src.trim();
            srcs.push(clean);
            const isLocal = !/^(https?:|data:|\/\/)/i.test(clean);
            if (isLocal && manifest.assets[clean] === undefined) {
                diagnostics.push(warning("KL3062", `Image "${clean}" has no entry in the asset manifest: run \`kelik assets\` to generate responsive variants (the original image is used meanwhile)`, span));
            }
        };
        if (node.kind === "Image" || node.kind === "Slide") {
            const prop = getProp(node.props, "SOURCE") ?? getProp(node.props, "SRC");
            check(prop && typeof prop.value === "string" ? prop.value : undefined, prop?.span ?? node.span);
        }
        if (node.kind === "Container") {
            const prop = getProp(node.props ?? [], "BACKGROUNDIMAGE");
            check(prop && typeof prop.value === "string" ? prop.value : undefined, prop?.span ?? node.span);
        }
    });
    return manifestBytesFor(manifest, [...new Set(srcs)]);
}
/** The HEAD TARGET a page declares ("html" | "canvas"), or null. */
export function pageTarget(ast) {
    const head = ast?.page?.head;
    if (!head)
        return null;
    const prop = getProp(head.props, "TARGET");
    if (!prop || typeof prop.value !== "string")
        return null;
    const value = prop.value.trim().toLowerCase();
    return value === "html" || value === "canvas" ? value : null;
}
/**
 * Target selection (spec 2.0): explicit option (CLI --target / project
 * target) > HEAD TARGET > "html". An invalid HEAD TARGET is KL3024
 * (semantic analysis), so resolution falls back to "html" only for
 * reporting; the compile still fails on the diagnostic.
 */
export function resolveTarget(ast, explicit) {
    return explicit ?? pageTarget(ast) ?? "html";
}
export function compile(source, options = {}) {
    const result = compileInner(source, options);
    if (options.lang === undefined)
        return result;
    return { ...result, diagnostics: localizeDiagnostics(result.diagnostics, options.lang) };
}
function compileInner(source, options = {}) {
    const registry = createRegistry(options.plugins ?? []);
    const { ast, diagnostics } = parse(source, registry);
    // Edit mode (spec 2.1): --edit / options.edit, else HEAD EDIT
    // TRUE. Editing is a canvas feature, so edit mode selects the
    // canvas target, overriding an explicit "html" from --target or
    // HEAD TARGET; the override is reported as editNote.
    const edit = options.edit ?? pageEditEnabled(ast);
    const baseTarget = resolveTarget(ast, options.target);
    const target = edit ? "canvas" : baseTarget;
    const editNote = edit && baseTarget !== "canvas" && (options.target === "html" || pageTarget(ast) === "html")
        ? pageTarget(ast) === "html" && options.target === undefined
            ? 'Edit mode selects the canvas target (editing is a canvas feature); this page declares TARGET "html", which edit mode overrides.'
            : 'Edit mode selects the canvas target (editing is a canvas feature); the "html" target is overridden.'
        : null;
    const all = [...diagnostics];
    // Edit pages embed the whole source verbatim — comments too.
    // KL3030/KL3166 scan AST values, so a secret key sitting in a
    // comment would otherwise be published by --edit / EDIT TRUE.
    // Refuse edit mode while any secret-shaped string is in source.
    if (edit) {
        for (const finding of embeddedSecretFindings(source)) {
            all.push(error("KL3030", `This source contains ${finding.kind}. Edit mode embeds the whole .kelik source (comments included) in the page, so compiling with --edit / HEAD EDIT TRUE would publish it to every visitor. Remove it from the source and rotate/revoke it now: it must be treated as exposed.`, {
                line: finding.line,
                column: finding.column,
                endLine: finding.line,
                endColumn: finding.column + finding.length,
            }));
        }
    }
    // Spec 3.5 expansion: INCLUDE partials, LAYOUT merge, PAGES
    // navigation, design tokens, form keys. Runs before semantic
    // analysis so the analyzer sees the complete page.
    if (ast && ast.page) {
        all.push(...expandProgram(ast, options.expand ?? {}, registry));
    }
    if (ast && ast.page) {
        // Spec 3.7: a kelik.json "supabase" entry supplies the project
        // connection for SUPABASE tables that omit it in source.
        if (options.supabase) {
            for (const table of ast.page.data) {
                if (table.backend !== "supabase")
                    continue;
                if (!table.supabaseUrl)
                    table.supabaseUrl = options.supabase.url;
                if (!table.props.some((p) => p.name === "ANONKEY")) {
                    table.props.push({ name: "ANONKEY", value: options.supabase.anonKey, span: table.span });
                }
            }
        }
        // Spec 3.8: a kelik.json "sql" entry supplies the generated
        // API base URL for MYSQL/POSTGRES tables that omit it.
        if (options.sql) {
            if (!isLiveApiUrlAllowed(options.sql.apiUrl)) {
                all.push(error("KL4002", "\"sql.apiUrl\" must be the public https address of your generated Kelik API (http only for localhost) — never a database connection string or secret.", spanAt(1, 1)));
            }
            else {
                for (const table of ast.page.data) {
                    if (table.backend !== "mysql" && table.backend !== "postgres")
                        continue;
                    if (!table.apiUrl)
                        table.apiUrl = options.sql.apiUrl;
                }
                // Live orders: a SHOP with no explicit ORDERS endpoint
                // posts checkout orders to the owner's Live API, where
                // totals are recalculated from database prices.
                const liveBase = options.sql.apiUrl.replace(/\/+$/, "");
                walkBody(ast.page.body?.children ?? [], (node) => {
                    if (node.kind === "Shop") {
                        if (!node.props.some((prop) => prop.name.toUpperCase() === "ORDERS")) {
                            node.props.push({
                                name: "ORDERS",
                                value: `${liveBase}/live/orders`,
                                span: node.span,
                            });
                        }
                    }
                    // Live forms: a FORM with no ACTION and no declared
                    // DESTINATIONs posts enquiries to the owner's Live
                    // API inbox (readable in Studio's Live API screen)
                    // instead of refusing to send. An explicit ACTION
                    // (web3forms/https) or DESTINATION routing always wins.
                    if (node.kind === "Form") {
                        const names = (node.props ?? []).map((prop) => prop.name.toUpperCase());
                        if (!names.includes("ACTION") && !names.includes("DESTINATION")) {
                            node.props = node.props ?? [];
                            node.props.push({
                                name: "ACTION",
                                value: `${liveBase}/live/forms`,
                                span: node.span,
                            });
                        }
                    }
                });
            }
        }
        all.push(...analyze(ast, registry, { dataRepos: options.dataRepos, knownPages: deriveKnownPages(options), live: options.live }));
    }
    if (!ast || !ast.page || hasErrors(all)) {
        return {
            output: null,
            html: null,
            diagnostics: all,
            ast,
            target,
            stats: { ...EMPTY_STATS },
            bytes: 0,
            proof: null,
            parts: {},
            weight: null,
            edit,
            editNote,
            editSpans: [],
        };
    }
    // Display conditions: resolve what this compile can decide
    // (page type/path/category/tag/author) before code generation,
    // so a non-matching element is pruned from both targets and
    // the mirror together; visitor clauses remain as runtime
    // data attributes. A category/tag clause with no supplied
    // context can never be proven, so warn instead of silently
    // never showing (KL3179).
    {
        const known = deriveKnownPages(options);
        const displayContext = deriveDisplayContext(ast, options.displayContext, known?.currentPage);
        walkBody(ast.page.body?.children ?? [], (node) => {
            const props = node.kind === "Container" || node.kind === "Form"
                ? node.props ?? []
                : "props" in node && Array.isArray(node.props)
                    ? node.props
                    : [];
            for (const name of ["SHOWWHEN", "HIDEWHEN"]) {
                const prop = getProp(props, name);
                if (!prop || typeof prop.value !== "string")
                    continue;
                const clauses = parseDisplayCondition(prop.value);
                for (const clause of clauses ?? []) {
                    const missing = (clause.key === "category" && displayContext.categories === undefined) ||
                        (clause.key === "tag" && displayContext.tags === undefined);
                    if (missing) {
                        all.push(warning("KL3179", `${name} "${prop.value}" uses a ${clause.key} clause, but this compile was given no ${clause.key} context for the page, so the condition can never be proven and the element will not show. Supply the page's ${clause.key === "category" ? "categories" : "tags"} through the build's display context, or remove the clause.`, prop.valueSpan ?? prop.span));
                    }
                }
            }
        });
        applyDisplayConditions(ast, displayContext);
    }
    const budgetLimit = pageBudgetBytes(ast) ?? options.defaultBudget ?? null;
    const requestBudgetLimit = pageRequestBudget(ast) ?? options.defaultRequestBudget ?? null;
    const relaxed = pageBudgetRelaxed(ast);
    // Spec 3.6: asset bytes count toward the budget contract.
    const assetBytes = options.assets ? assetBytesFor(ast, options.assets, all) : 0;
    const generateOptions = {
        edit: edit ? { source, file: options.sourceName } : null,
        assets: options.assets,
        requestBudget: requestBudgetLimit,
        live: options.live,
        liveSnapshots: options.liveSnapshots,
        pagePath: options.expand?.pagePath ??
            options.knownPages?.currentPage ??
            (options.sourceName ? options.sourceName.split(/[\\/]/).pop()?.replace(/\.kelik$/i, ".html") : undefined),
        liveApiUrl: options.sql && isLiveApiUrlAllowed(options.sql.apiUrl)
            ? options.sql.apiUrl.replace(/\/+$/, "")
            : undefined,
    };
    let generated = generate(ast, target, registry, budgetLimit, generateOptions);
    // Speed budget (3.20): when the caller measured local files,
    // referenced local subresources count toward page weight. The
    // first pass discovers the references; if any local file is
    // referenced, regenerate so the proof embeds the weight claim.
    const manifestPaths = new Set(Object.keys(options.assets?.assets ?? {}).map((path) => normaliseLocalPath(path)));
    const measure = () => measurePageWeight(generated.html, generated.bytes, {
        assetSizes: options.assetSizes,
        manifestBytes: assetBytes,
        manifestPaths,
        parts: generated.parts,
    });
    let weight = measure();
    if (options.assetSizes !== undefined && (weight.localBytes > 0 || weight.unknownLocal.length > 0)) {
        generated = generate(ast, target, registry, budgetLimit, {
            ...generateOptions,
            localAssetBytes: weight.localBytes,
        });
        weight = measure();
    }
    const { html, bytes, proof, parts, proofBytes, editSpans } = generated;
    const stats = {
        bytes,
        gzipBytes: gzipSync(html).length,
        requests: countRequests(html),
        budgetLimit,
        budgetOk: budgetLimit === null ? null : weight.totalBytes <= budgetLimit,
        externalRequests: proof.requests,
        requestBudgetLimit,
        requestBudgetOk: requestBudgetLimit === null ? null : proof.requests <= requestBudgetLimit,
        budgetRelaxed: relaxed.bytes ?? null,
        requestBudgetRelaxed: relaxed.requests ?? null,
        proofBytes,
        assetBytes,
        localAssetBytes: weight.localBytes,
        totalBytes: weight.totalBytes,
        totalRequests: weight.totalRequests,
    };
    // Spec 3.10: byte and request budgets are hard errors unless
    // the page explicitly RELAXED them with a reason (KL3086).
    let budgetFailed = false;
    if (budgetLimit !== null) {
        const budgetProp = ast.page.head ? getProp(ast.page.head.props, "BUDGET") : undefined;
        const span = budgetProp?.span ?? ast.page.span;
        if (weight.totalBytes > budgetLimit || (options.assetSizes !== undefined && weight.unknownLocal.length > 0)) {
            const overage = weight.totalBytes - budgetLimit;
            const extras = [
                assetBytes > 0 ? `${formatBytes(assetBytes)} of responsive-image variants` : null,
                weight.localBytes > 0 ? `${formatBytes(weight.localBytes)} of local files` : null,
            ].filter((x) => x !== null);
            const detail = overage > 0
                ? `${target} page weight is ${formatBytes(weight.totalBytes)} (${formatBytes(bytes)} document${extras.length > 0 ? ` plus ${extras.join(" plus ")}` : ""}), over the ${formatBytes(budgetLimit)} budget by ${formatBytes(overage)}. Largest contributors: ${largestWeightContributors(weight)}`
                : `${target} page weight cannot be verified against the ${formatBytes(budgetLimit)} budget: referenced local file(s) ${weight.unknownLocal.join(", ")} were not found to measure. Add the file(s) or remove the reference(s). Largest known contributors: ${largestWeightContributors(weight)}`;
            if (relaxed.bytes !== undefined) {
                all.push(warning("KL3086", `Budget exceeded but relaxed: ${detail}. RELAXED reason recorded in the proof: "${relaxed.bytes}"`, span));
            }
            else {
                all.push(error("KL3022", `Budget exceeded: ${detail}`, span));
                budgetFailed = true;
            }
        }
        else if (weight.totalBytes >= budgetLimit * 0.9) {
            all.push(warning("KL3023", `Near budget: ${target} page weight is ${formatBytes(weight.totalBytes)}, within 10% of the ${formatBytes(budgetLimit)} budget (${formatBytes(budgetLimit - weight.totalBytes)} to spare). Largest contributors: ${largestWeightContributors(weight)}`, span));
        }
    }
    if (requestBudgetLimit !== null && proof.requests > requestBudgetLimit) {
        const requestsProp = ast.page.head ? getProp(ast.page.head.props, "REQUESTS") : undefined;
        const span = requestsProp?.span ?? ast.page.span;
        const externalUrls = weight.contributors.filter((c) => c.kind === "external").map((c) => c.url);
        const detail = `${target} output makes ${proof.requests} external request(s) (distinct http(s) image/video URLs), over the REQUESTS budget of ${requestBudgetLimit} by ${proof.requests - requestBudgetLimit}. External contributors: ${externalUrls.slice(0, 5).join(", ")}${externalUrls.length > 5 ? `, and ${externalUrls.length - 5} more` : ""}. Self-host the media or raise REQUESTS.`;
        if (relaxed.requests !== undefined) {
            all.push(warning("KL3086", `Request budget exceeded but relaxed: ${detail} RELAXED reason recorded in the proof: "${relaxed.requests}"`, span));
        }
        else {
            all.push(error("KL3085", `Request budget exceeded: ${detail}`, span));
            budgetFailed = true;
        }
    }
    if (budgetFailed) {
        return {
            output: null,
            html: null,
            diagnostics: all,
            ast,
            target,
            stats,
            bytes,
            proof,
            parts,
            weight,
            edit,
            editNote,
            editSpans,
        };
    }
    return {
        output: html,
        html,
        diagnostics: all,
        ast,
        target,
        stats,
        bytes,
        proof,
        parts,
        weight,
        edit,
        editNote,
        editSpans,
    };
}
