/**
 * `kelik verify` — recompute a proof record from the emitted file.
 *
 * The verifier trusts nothing in the proof: it extracts the record,
 * then re-derives every claim from the document itself (byte size,
 * gzip size, build hash, visible/mirror text hashes, request
 * count, ALT coverage, heading order, contrast pairs, budget and
 * badge) and compares. Flipping any content byte breaks the build
 * hash; tampering with any proof field breaks either its own claim
 * or the build hash (the normalisation zeroes only bytes/gzip/
 * build, so every other field is covered by the hash).
 *
 * Overall PASS means: the proof is present and self-consistent,
 * every claim recomputes exactly, the mirror is equivalent to the
 * visible content, and the budget (when one applies) is met.
 * Accessibility findings inside the proof (a contrast pair below
 * 4.5, a skipped heading level) are reported claims: verification
 * passes when they recompute accurately, and the report shows
 * them — `kelik verify` proves the record is truthful, it does
 * not gate on WCAG perfection.
 */
import { COMPILER_VERSION, SPEC_VERSION } from "./grammar.js";
import { BADGE_URL, badgeTextFor, buildHashOf, byteLen, contrastPairsCanvas, contrastPairsHtml, extractAlt, extractHeadings, extractProof, extractResourceUrls, extractTokens, externalRequestCount, gzipLen, hashTokens, headingsOk, stableStringify, } from "./proof.js";
import { sceneContrastFlags, sceneResourceUrls, sceneVisibleTokens, } from "./codegen/canvas.js";
import { tableSchemaHash } from "./data/schema.js";
// Kelik Studio browser shim: base64url → UTF-8 without Buffer.
const __kelikB64Utf8 = (value) => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};
/** True when the document embeds a Supabase service-role JWT (spec 3.7). */
function hasServiceRoleJwt(doc) {
    const matches = doc.match(/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g) ?? [];
    for (const jwt of matches) {
        try {
            const payload = jwt.split(".")[1];
            const json = __kelikB64Utf8(payload);
            const parsed = JSON.parse(json);
            if (parsed.role === "service_role")
                return true;
        }
        catch {
            /* undecodable: not evidence of a service key */
        }
    }
    return false;
}
/** Scan a JSON value starting at or after `start` (balanced, string-aware). */
function scanJson(text, start) {
    let i = start;
    while (i < text.length && /\s/.test(text[i]))
        i += 1;
    const open = text[i];
    if (open !== "{" && open !== "[")
        return null;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let j = i; j < text.length; j += 1) {
        const ch = text[j];
        if (inString) {
            if (escaped)
                escaped = false;
            else if (ch === "\\")
                escaped = true;
            else if (ch === '"')
                inString = false;
            continue;
        }
        if (ch === '"')
            inString = true;
        else if (ch === "{" || ch === "[")
            depth += 1;
        else if (ch === "}" || ch === "]") {
            depth -= 1;
            if (depth === 0) {
                try {
                    return JSON.parse(text.slice(i, j + 1));
                }
                catch {
                    return null;
                }
            }
        }
    }
    return null;
}
/** Extract the canvas scene (`var S=...`) and theme (`var T=...`). */
function extractSceneAndTheme(doc) {
    const sIndex = doc.indexOf("var S=");
    const tIndex = doc.indexOf("var T=");
    const scene = sIndex === -1 ? null : scanJson(doc, sIndex + "var S=".length);
    const theme = tIndex === -1 ? null : scanJson(doc, tIndex + "var T=".length);
    return { scene: Array.isArray(scene) ? scene : null, theme };
}
/** Extract the mirror div's inner HTML (div-balanced). */
function extractMirror(doc) {
    const marker = /<div class="kelik-mirror" id="kelik-text"[^>]*>/.exec(doc);
    if (marker === null)
        return null;
    const contentStart = marker.index + marker[0].length;
    const pattern = /<\/?div\b[^>]*>/gi;
    pattern.lastIndex = contentStart;
    let depth = 1;
    let match;
    while ((match = pattern.exec(doc)) !== null) {
        if (match[0].startsWith("</")) {
            depth -= 1;
            if (depth === 0)
                return doc.slice(contentStart, match.index);
        }
        else if (!match[0].endsWith("/>")) {
            depth += 1;
        }
    }
    return null;
}
function extractBody(doc) {
    const match = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(doc);
    return match !== null ? match[1] : doc;
}
function extractStyle(doc) {
    const match = /<style[^>]*>([\s\S]*?)<\/style>/i.exec(doc);
    return match !== null ? match[1] : "";
}
function countSceneImages(scene) {
    let count = 0;
    const walk = (node) => {
        if (node.t === "img")
            count += 1;
        if (node.t === "car")
            count += node.slides.length;
        if (node.t === "box") {
            if (node.st?.img)
                count += 1;
            node.c.forEach(walk);
        }
        if (node.t === "form")
            node.c.forEach(walk);
        if (node.t === "plugin") {
            node.ops.forEach(walk);
            node.c.forEach(walk);
        }
    };
    scene.forEach(walk);
    return count;
}
function sceneHeadingLevels(scene) {
    const levels = [];
    const walk = (node) => {
        if (node.t === "h")
            levels.push(node.l);
        if (node.t === "form") {
            if (node.title)
                levels.push(2);
            node.c.forEach(walk);
        }
        // Kelik Data panels carry an <h2> title in the mirror (spec
        // 3.3); call/pay panels (spec 3.7) are plain buttons/links.
        if (node.t === "data" && (node.view === "table" || node.view === "form"))
            levels.push(2);
        if (node.t === "box")
            node.c.forEach(walk);
        if (node.t === "plugin") {
            node.ops.forEach(walk);
            node.c.forEach(walk);
        }
        // Spec 3.6 widgets: modal titles are <h2> in the mirror;
        // headings inside tab/accordion/modal panels count in order.
        if (node.t === "modal") {
            levels.push(2);
            node.c.forEach(walk);
        }
        if (node.t === "tabs") {
            for (const tab of node.tabs)
                tab.c.forEach(walk);
        }
        if (node.t === "acc") {
            for (const item of node.items)
                item.c.forEach(walk);
        }
    };
    scene.forEach(walk);
    return levels;
}
function sceneHasBadge(scene, expectedText) {
    let found = false;
    const walk = (node) => {
        if (node.t === "a" && node.href === BADGE_URL && node.x === expectedText)
            found = true;
        if (node.t === "box" || node.t === "form")
            node.c.forEach(walk);
        if (node.t === "plugin") {
            node.ops.forEach(walk);
            node.c.forEach(walk);
        }
    };
    scene.forEach(walk);
    return found;
}
function semverCompare(a, b) {
    const pa = a.split(".").map(Number);
    const pb = b.split(".").map(Number);
    for (let i = 0; i < 3; i += 1) {
        const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (diff !== 0)
            return diff;
    }
    return 0;
}
/**
 * Re-derive the Safe Interactions claim (spec 3.6) from a
 * document's markers, mirroring interactions/model.ts inventory
 * semantics: count = ONCLICK controllers + widgets (tabs,
 * accordion, modal, countdown, openhours) + reveal elements.
 * The generated modal close button is not an author controller
 * and is excluded.
 */
export function deriveInteractions(doc, target) {
    const kinds = new Set();
    let count = 0;
    // HTML markers live in body markup; the runtime JS/CSS mention
    // the same attribute names in selectors (e.g. [data-reveal=slide]),
    // so strip script/style before counting.
    const scope = target === "html"
        ? doc.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "")
        : doc;
    const countOf = (re) => (scope.match(re) ?? []).length;
    if (target === "html") {
        const onclicks = [...scope.matchAll(/<button[^>]*data-kelik-onclick="([A-Z]+)(?::[^"]*)?"[^>]*>/g)]
            .filter((m) => !m[0].includes("k-modal-close"));
        count += onclicks.length;
        for (const m of onclicks) {
            const verb = m[1];
            if (verb === "TOGGLE" || verb === "SHOW" || verb === "HIDE")
                kinds.add("toggle");
            if (verb === "COPY")
                kinds.add("copy");
            if (verb === "SHARE")
                kinds.add("share");
        }
        const tabs = countOf(/data-kelik-tabs[\s>]/g);
        const acc = countOf(/data-kelik-acc[\s>]/g);
        const modal = countOf(/<dialog data-kelik-modal/g);
        const countdown = countOf(/data-countdown=/g);
        const hours = countOf(/data-hours=/g);
        const reveal = countOf(/data-reveal=/g);
        if (tabs > 0)
            kinds.add("tabs");
        if (acc > 0)
            kinds.add("accordion");
        if (modal > 0)
            kinds.add("modal");
        if (countdown > 0)
            kinds.add("countdown");
        if (hours > 0)
            kinds.add("openhours");
        if (reveal > 0)
            kinds.add("reveal");
        if (countOf(/data-showif=/g) > 0)
            kinds.add("showif");
        count += tabs + acc + modal + countdown + hours + reveal;
    }
    else {
        const ixs = [...doc.matchAll(/"ix":"([A-Z]+)(?::[^"]*)?"/g)];
        count += ixs.length;
        for (const m of ixs) {
            const verb = m[1];
            if (verb === "TOGGLE" || verb === "SHOW" || verb === "HIDE")
                kinds.add("toggle");
            if (verb === "COPY")
                kinds.add("copy");
            if (verb === "SHARE")
                kinds.add("share");
        }
        const tabs = countOf(/"t":"tabs"/g);
        const acc = countOf(/"t":"acc"/g);
        const modal = countOf(/"t":"modal"/g);
        const countdown = countOf(/"t":"dyn","k":"count"/g);
        const hours = countOf(/"t":"dyn","k":"hours"/g);
        const reveal = countOf(/"rev":"/g);
        if (tabs > 0)
            kinds.add("tabs");
        if (acc > 0)
            kinds.add("accordion");
        if (modal > 0)
            kinds.add("modal");
        if (countdown > 0)
            kinds.add("countdown");
        if (hours > 0)
            kinds.add("openhours");
        if (reveal > 0)
            kinds.add("reveal");
        if (countOf(/"sif":\[/g) > 0)
            kinds.add("showif");
        count += tabs + acc + modal + countdown + hours + reveal;
    }
    return { kinds: [...kinds].sort(), count };
}
/** Verify an emitted Kelik document against its embedded proof. */
export function verifyDocument(doc) {
    const claims = [];
    const bytes = byteLen(doc);
    const isCanvas = doc.includes('class="kelik-mirror"') && doc.includes("<canvas");
    const target = isCanvas ? "canvas" : "html";
    const extracted = extractProof(doc);
    const proof = extracted.fromComment ?? extracted.fromMeta;
    claims.push({
        name: "proof-present",
        ok: extracted.fromComment !== null && extracted.fromMeta !== null,
        detail: extracted.fromComment !== null && extracted.fromMeta !== null
            ? "proof record found in comment and meta"
            : "proof record missing or unparseable (comment and <meta name=\"kelik-proof\"> required)",
    });
    if (proof === null) {
        return { ok: false, target, bytes, proof: null, claims };
    }
    claims.push({
        name: "proof-consistent",
        ok: extracted.fromComment !== null &&
            extracted.fromMeta !== null &&
            stableStringify(extracted.fromComment) === stableStringify(extracted.fromMeta),
        detail: "comment and meta proof records agree",
    });
    const versionOk = proof.v === 1 &&
        /^\d+\.\d+\.\d+$/.test(proof.kelik) &&
        proof.kelik.split(".")[0] === COMPILER_VERSION.split(".")[0] &&
        semverCompare(proof.kelik, COMPILER_VERSION) <= 0 &&
        proof.spec.split(".")[0] === SPEC_VERSION.split(".")[0];
    claims.push({
        name: "compiler-version",
        ok: versionOk,
        detail: `proof claims kelik ${proof.kelik} / spec ${proof.spec} (verifier: ${COMPILER_VERSION} / ${SPEC_VERSION})`,
        expected: COMPILER_VERSION,
        actual: proof.kelik,
    });
    claims.push({
        name: "target",
        ok: proof.target === target,
        detail: `document is a ${target} document`,
        expected: target,
        actual: proof.target,
    });
    claims.push({
        name: "bytes",
        ok: proof.bytes === bytes,
        detail: `document is ${bytes} bytes`,
        expected: bytes,
        actual: proof.bytes,
    });
    const gzip = gzipLen(doc);
    claims.push({
        name: "gzip",
        ok: proof.gzip === gzip,
        detail: `document gzips to ${gzip} bytes`,
        expected: gzip,
        actual: proof.gzip,
    });
    const build = buildHashOf(doc, proof);
    claims.push({
        name: "build-hash",
        ok: proof.build === build,
        detail: proof.build === build ? "build hash matches normalised document" : "build hash mismatch — document or proof was modified after compilation",
        expected: build,
        actual: proof.build,
    });
    // Target-specific recomputation.
    let visibleHash;
    let mirrorHash;
    let requests;
    let alt;
    let altDetail = "";
    let levels;
    let headingsDetail = "";
    let contrastOk;
    let contrastDetail;
    let badgeFound;
    if (isCanvas) {
        const { scene, theme } = extractSceneAndTheme(doc);
        const mirror = extractMirror(doc);
        if (scene === null || theme === null || mirror === null) {
            claims.push({
                name: "canvas-structure",
                ok: false,
                detail: "could not extract scene, theme or mirror from the canvas document",
            });
            return { ok: false, target, bytes, proof, claims };
        }
        visibleHash = hashTokens(sceneVisibleTokens(scene));
        mirrorHash = hashTokens(extractTokens(mirror));
        requests = externalRequestCount([...sceneResourceUrls(scene), ...extractResourceUrls(mirror)]);
        alt = extractAlt(mirror);
        const sceneImages = countSceneImages(scene);
        if (sceneImages !== alt[0]) {
            altDetail = ` (scene has ${sceneImages} images, mirror has ${alt[0]})`;
        }
        levels = extractHeadings(mirror);
        const sceneLevels = sceneHeadingLevels(scene);
        if (stableStringify(sceneLevels) !== stableStringify(levels)) {
            headingsDetail = ` (scene headings [${sceneLevels.join(",")}] differ from mirror [${levels.join(",")}])`;
        }
        const recomputed = contrastPairsCanvas(theme, sceneContrastFlags(scene, theme));
        contrastOk = stableStringify(recomputed) === stableStringify(proof.a11y.contrast);
        contrastDetail = `${recomputed.length} contrast pairs recomputed from the embedded theme`;
        badgeFound = sceneHasBadge(scene, badgeTextFor(bytes)) && mirror.includes(BADGE_URL);
    }
    else {
        const body = extractBody(doc);
        const bodyHash = hashTokens(extractTokens(body));
        visibleHash = bodyHash;
        mirrorHash = bodyHash;
        requests = externalRequestCount(extractResourceUrls(body));
        alt = extractAlt(body);
        levels = extractHeadings(body);
        const recomputed = contrastPairsHtml(extractStyle(doc), body);
        contrastOk = stableStringify(recomputed) === stableStringify(proof.a11y.contrast);
        contrastDetail = `${recomputed.length} contrast pairs recomputed from the stylesheet`;
        badgeFound = body.includes(`<a href="${BADGE_URL}">${badgeTextFor(bytes)}</a>`);
    }
    claims.push({
        name: "visible-hash",
        ok: proof.visible === visibleHash,
        detail: "visible-text hash recomputed from the document",
        expected: visibleHash,
        actual: proof.visible,
    });
    claims.push({
        name: "mirror-hash",
        ok: proof.mirror === mirrorHash,
        detail: "mirror-text hash recomputed from the document",
        expected: mirrorHash,
        actual: proof.mirror,
    });
    claims.push({
        name: "mirror-equivalent",
        ok: visibleHash === mirrorHash && proof.mirrorOk === true,
        detail: visibleHash === mirrorHash
            ? "visible text and mirror text are identical (no cloaking)"
            : "visible text and mirror text DIFFER",
    });
    claims.push({
        name: "requests",
        ok: proof.requests === requests,
        detail: `${requests} external request(s) on load (distinct http(s) image/video URLs)`,
        expected: requests,
        actual: proof.requests,
    });
    const altMatches = stableStringify(alt) === stableStringify(proof.a11y.alt) && altDetail === "";
    claims.push({
        name: "a11y-alt",
        ok: altMatches,
        detail: `${alt[1]}/${alt[0]} images carry alt text${altDetail}`,
        expected: alt,
        actual: proof.a11y.alt,
    });
    const recomputedHeadings = [levels, headingsOk(levels)];
    claims.push({
        name: "a11y-headings",
        ok: stableStringify(recomputedHeadings) === stableStringify(proof.a11y.headings) && headingsDetail === "",
        detail: `heading levels [${levels.join(", ")}]${recomputedHeadings[1] ? " — sane order" : " — skipped level or missing H1"}${headingsDetail}`,
        expected: recomputedHeadings,
        actual: proof.a11y.headings,
    });
    const lowContrast = proof.a11y.contrast.filter((pair) => pair[4] === false);
    claims.push({
        name: "a11y-contrast",
        ok: contrastOk,
        detail: contrastDetail +
            (lowContrast.length > 0
                ? `; below 4.5: ${lowContrast.map((p) => `${p[0]} ${p[3]}`).join(", ")}`
                : "; all pairs ≥ 4.5"),
        expected: "recomputed pairs",
        actual: proof.a11y.contrast,
    });
    if (proof.budget === null) {
        claims.push({ name: "budget", ok: true, detail: "no budget applies to this page" });
    }
    else {
        const [limit, claimedOk] = proof.budget;
        // Spec 3.6: typical-variant asset bytes count toward the budget.
        const assetBytes = proof.assets?.bytes ?? 0;
        const within = bytes + assetBytes <= limit;
        claims.push({
            name: "budget",
            ok: claimedOk === within && within,
            detail: within
                ? `${bytes} bytes${assetBytes > 0 ? ` + ${assetBytes} asset bytes` : ""} within the ${limit}-byte budget`
                : `${bytes} bytes${assetBytes > 0 ? ` + ${assetBytes} asset bytes` : ""} EXCEEDS the ${limit}-byte budget`,
            expected: [limit, within],
            actual: proof.budget,
        });
    }
    // Safe Interactions claims (spec 3.6): re-derive the kinds and
    // count from the document's interaction markers. HTML markers
    // are data attributes; canvas markers live in the scene JSON
    // (node types + action payloads).
    {
        const derived = deriveInteractions(doc, target);
        const claimed = proof.interactions;
        const problems = [];
        if (derived.kinds.length > 0 && claimed === undefined) {
            problems.push("document uses interactions but the proof claims none");
        }
        if (claimed !== undefined) {
            if (JSON.stringify(claimed.kinds) !== JSON.stringify(derived.kinds)) {
                problems.push(`kinds differ: proof [${claimed.kinds.join(", ")}], document [${derived.kinds.join(", ")}]`);
            }
            if (claimed.count !== derived.count) {
                problems.push(`count differs: proof ${claimed.count}, document ${derived.count}`);
            }
        }
        if (derived.kinds.length > 0 || claimed !== undefined) {
            claims.push({
                name: "interactions",
                ok: problems.length === 0,
                detail: problems.length === 0
                    ? `${derived.count} interactive element(s): ${derived.kinds.join(", ")}`
                    : problems.join("; "),
                expected: derived,
                actual: claimed ?? null,
            });
        }
    }
    // Asset claims (spec 3.6): the responsive-image count is
    // re-derived from srcset attributes (HTML) or scene variant
    // lists (canvas); byte totals come from the manifest at build
    // time and are covered by the build hash.
    {
        const derivedImages = target === "html"
            ? (doc.match(/<img[^>]+srcset=/g) ?? []).length
            : (doc.match(/"vars":\[/g) ?? []).length;
        const claimed = proof.assets;
        if (derivedImages > 0 || claimed !== undefined) {
            const ok = claimed !== undefined && claimed.images === derivedImages;
            claims.push({
                name: "assets",
                ok,
                detail: ok
                    ? `${derivedImages} responsive image(s), ${claimed.bytes} typical-variant bytes`
                    : claimed === undefined
                        ? "document carries responsive images but the proof claims no assets"
                        : `responsive image count differs: proof ${claimed.images}, document ${derivedImages}`,
                expected: derivedImages,
                actual: claimed?.images ?? null,
            });
        }
    }
    claims.push({
        name: "badge",
        ok: proof.badge === badgeFound,
        detail: proof.badge
            ? badgeFound
                ? `badge present with correct size text "${badgeTextFor(bytes)}"`
                : "proof claims a badge but none (with the correct size) was found"
            : badgeFound
                ? "badge found but proof claims none"
                : "no badge (as claimed)",
        expected: badgeFound,
        actual: proof.badge,
    });
    // Kelik Data claims (spec 3.3): present when either the document
    // carries a data config or the proof claims data tables. The
    // schema hash is recomputed from the embedded config; the
    // encryption claim checks the runtime's AES-GCM/PBKDF2 markers
    // and that no token-like secret is embedded anywhere.
    const configMatch = /<script type="application\/json" id="kelik-data-config">([\s\S]*?)<\/script>/.exec(doc);
    if (configMatch !== null || proof.data !== undefined) {
        let config = null;
        try {
            config = configMatch ? JSON.parse(configMatch[1]) : null;
        }
        catch {
            config = null;
        }
        const configTables = config?.tables ?? [];
        const claimed = proof.data?.tables ?? [];
        const schemaProblems = [];
        if (configMatch === null)
            schemaProblems.push("proof claims data tables but no kelik-data-config is embedded");
        if (proof.data === undefined)
            schemaProblems.push("document embeds a kelik-data-config but the proof claims no data tables");
        if (configMatch !== null && config === null)
            schemaProblems.push("kelik-data-config is not valid JSON");
        for (const claim of claimed) {
            const table = configTables.find((t) => t.name === claim.name);
            if (!table) {
                schemaProblems.push(`table "${claim.name}" claimed in proof is missing from the config`);
                continue;
            }
            const recomputed = tableSchemaHash(table);
            if (recomputed !== claim.schema)
                schemaProblems.push(`table "${claim.name}" schema hash differs`);
            if (table.repo !== claim.repo)
                schemaProblems.push(`table "${claim.name}" repository differs`);
            if (table.submit !== claim.submit)
                schemaProblems.push(`table "${claim.name}" submit mode differs`);
            const priv = table.fields.filter((f) => f.private).length;
            if (priv !== claim.priv)
                schemaProblems.push(`table "${claim.name}" PRIVATE-field count differs`);
        }
        for (const table of configTables) {
            if (!claimed.some((c) => c.name === table.name)) {
                schemaProblems.push(`config table "${table.name}" is not claimed in the proof`);
            }
        }
        // Spec 3.8: relation targets must be tables in the same
        // config, and the full-stack declarations claimed in the
        // proof must match the embedded config exactly.
        const configNames = new Set(configTables.map((t) => t.name));
        for (const table of configTables) {
            for (const field of table.fields) {
                if (field.relation !== undefined && !configNames.has(field.relation)) {
                    schemaProblems.push(`field "${field.name}" of table "${table.name}" relates to "${field.relation}", which is not a table in this page`);
                }
            }
        }
        const fullConfig = config;
        const sameList = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
        if (!sameList(proof.data?.functions ?? [], (fullConfig?.functions ?? []).map((f) => f.name))) {
            schemaProblems.push("FUNCTION declarations in the proof do not match the embedded config");
        }
        if (!sameList(proof.data?.triggers ?? [], (fullConfig?.triggers ?? []).map((t) => `${t.event} ${t.table} ${t.call}`))) {
            schemaProblems.push("ON trigger declarations in the proof do not match the embedded config");
        }
        if (!sameList(proof.data?.schedules ?? [], (fullConfig?.schedules ?? []).map((s) => `${s.name} ${s.cron}`))) {
            schemaProblems.push("SCHEDULE declarations in the proof do not match the embedded config");
        }
        if (!sameList(proof.data?.apis ?? [], (fullConfig?.apis ?? []).map((a) => `${a.table}:${a.access}`))) {
            schemaProblems.push("API declarations in the proof do not match the embedded config");
        }
        claims.push({
            name: "data-schema",
            ok: schemaProblems.length === 0,
            detail: schemaProblems.length === 0
                ? `${claimed.length} data table(s): schema hashes recomputed from the embedded config match the proof`
                : schemaProblems.join("; "),
            expected: claimed.map((c) => `${c.name}:${c.schema.slice(0, 12)}`),
            actual: configTables.map((t) => `${t.name}:${tableSchemaHash(t).slice(0, 12)}`),
        });
        const markers = ["AES-GCM", "PBKDF2", "600000", "kelik-field-v2", "kelik-data:"];
        const missingMarkers = markers.filter((m) => !doc.includes(m));
        const tokenFound = /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}/.test(doc);
        const innerHtmlSink = /innerHTML\s*=/.test(doc.slice(doc.indexOf("kelik-data-config")));
        const privateInPublic = configTables.filter((t) => t.visibility === "public" && t.fields.some((f) => f.private));
        // Spec 3.7: Supabase PUBLIC tables must not carry PRIVATE
        // fields, and no service-role secret may be embedded.
        const supabasePrivatePublic = configTables.filter((t) => t.backend === "supabase" && t.public && t.fields.some((f) => f.private));
        const secretFound = /\bsb_secret_[A-Za-z0-9_-]{10,}\b/.test(doc) || hasServiceRoleJwt(doc);
        const encryptionProblems = [];
        if (missingMarkers.length > 0)
            encryptionProblems.push(`runtime encryption markers missing: ${missingMarkers.join(", ")}`);
        if (tokenFound)
            encryptionProblems.push("a token-like secret is embedded in the document");
        if (secretFound)
            encryptionProblems.push("a Supabase service-role secret is embedded in the document");
        if (innerHtmlSink)
            encryptionProblems.push("the data runtime assigns innerHTML (record text must render via textContent)");
        if (privateInPublic.length > 0)
            encryptionProblems.push(`PRIVATE fields target a public repository: ${privateInPublic.map((t) => t.name).join(", ")}`);
        if (supabasePrivatePublic.length > 0)
            encryptionProblems.push(`PRIVATE fields on PUBLIC Supabase tables: ${supabasePrivatePublic.map((t) => t.name).join(", ")}`);
        claims.push({
            name: "data-encryption",
            ok: encryptionProblems.length === 0,
            detail: encryptionProblems.length === 0
                ? "AES-GCM + PBKDF2 (600000 iterations, format v2 with AAD) runtime present; no embedded token or service-role secret; no innerHTML record rendering; no PRIVATE fields target a public repository or PUBLIC table"
                : encryptionProblems.join("; "),
        });
        // Payments claim (spec 3.7): every claimed Stripe Payment
        // Link must appear in the document (config or button href).
        const claimedLinks = proof.data?.payments?.links ?? [];
        if (claimedLinks.length > 0) {
            const missing = claimedLinks.filter((link) => !doc.includes(link));
            claims.push({
                name: "data-payments",
                ok: missing.length === 0,
                detail: missing.length === 0
                    ? `${claimedLinks.length} Stripe Payment Link(s) claimed and present; card data stays on Stripe`
                    : `claimed Payment Link(s) missing from the document: ${missing.join(", ")}`,
                expected: claimedLinks,
                actual: claimedLinks.filter((link) => doc.includes(link)),
            });
        }
    }
    // Form delivery claims (spec 3.5): the document must carry the
    // claimed endpoint hosts, the honeypot field and a POST runtime
    // that reports success only on a confirmed response.
    const formEndpoints = [...doc.matchAll(/data-endpoint="([^"]+)"/g)].map((m) => m[1]);
    if (proof.forms !== undefined || formEndpoints.length > 0) {
        const problems = [];
        if (proof.forms === undefined)
            problems.push("document carries form endpoints but the proof claims no forms");
        const docHosts = new Set();
        for (const endpoint of formEndpoints) {
            try {
                docHosts.add(new URL(endpoint).host);
            }
            catch {
                problems.push(`form endpoint "${endpoint}" is not a valid URL`);
            }
        }
        for (const host of proof.forms?.hosts ?? []) {
            if (!docHosts.has(host))
                problems.push(`proof claims form host "${host}" but no form posts there`);
        }
        for (const host of docHosts) {
            if (!(proof.forms?.hosts ?? []).includes(host))
                problems.push(`form posts to "${host}" but the proof does not claim it`);
        }
        const honeypot = proof.forms?.honeypot ?? "botcheck";
        if (!doc.includes(`name="${honeypot}"`) && !doc.includes("botcheck")) {
            problems.push(`honeypot field "${honeypot}" is missing from the document`);
        }
        if (!doc.includes("fetch("))
            problems.push("no fetch-based form runtime found (forms cannot deliver)");
        if (doc.includes("Your message has been received.") && !doc.includes("data-success") && !doc.includes("f.ok")) {
            problems.push("a static success message is present without a confirmed-delivery runtime");
        }
        claims.push({
            name: "form-endpoint",
            ok: problems.length === 0,
            detail: problems.length === 0
                ? `${proof.forms?.count ?? 0} form(s): endpoints match the proof, honeypot present, success requires a confirmed response`
                : problems.join("; "),
            expected: proof.forms?.hosts ?? [],
            actual: [...docHosts].sort(),
        });
    }
    // Integration claims (spec 3.5): GA4 snippet and LocalBusiness
    // JSON-LD must match the proof.
    if (proof.integrations !== undefined) {
        const problems = [];
        if (proof.integrations.analytics !== undefined) {
            const id = proof.integrations.analytics;
            if (!doc.includes(`gtag/js?id=${id}`) || !doc.includes(`gtag('config','${id}')`)) {
                problems.push(`GA4 snippet for ${id} is missing or altered`);
            }
        }
        if (proof.integrations.business !== undefined) {
            const claimed = proof.integrations.business;
            const ldBlocks = [...doc.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
            let found = null;
            for (const block of ldBlocks) {
                try {
                    const parsed = JSON.parse(block.replace(/\\u003c/g, "<"));
                    if (parsed["@type"] === claimed.type && parsed["name"] === claimed.name) {
                        found = { type: claimed.type, name: claimed.name };
                    }
                }
                catch {
                    problems.push("a JSON-LD block is not valid JSON");
                }
            }
            if (found === null) {
                problems.push(`LocalBusiness JSON-LD (${claimed.type} "${claimed.name}") is missing or altered`);
            }
        }
        claims.push({
            name: "integrations",
            ok: problems.length === 0,
            detail: problems.length === 0
                ? "GA4 snippet and LocalBusiness JSON-LD match the proof"
                : problems.join("; "),
        });
    }
    return { ok: claims.every((claim) => claim.ok), target, bytes, proof, claims };
}
