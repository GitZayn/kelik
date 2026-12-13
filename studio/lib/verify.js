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
 * visible content, and the budget (when one applies) is met — or
 * explicitly relaxed with a recorded reason (spec 3.10).
 * Accessibility findings inside the proof (a contrast pair below
 * 4.5, a skipped heading level) are reported claims: verification
 * passes when they recompute accurately, and the report shows
 * them — `kelik verify` proves the record is truthful, it does
 * not gate on WCAG perfection. A missing or malformed a11y
 * section, however, fails verification outright.
 */
import { COMPILER_VERSION, SPEC_VERSION } from "./grammar.js";
import { cleanAbsoluteHref, rewriteReference } from "./urls.js";
import { BADGE_URL, a11yChecks, badgeTextFor, expandA11yChecks, buildHashOf, byteLen, contrastPairsCanvas, contrastPairsHtml, decodeEntities, extractAlt, extractFormLabels, extractHeadings, extractProof, extractResourceUrls, extractTokens, externalRequestCount, gzipLen, hashTokens, headingsOk, stableStringify, tapTargetsCanvas, tapTargetsHtml, } from "./proof.js";
import { extractSubresourceUrls } from "./budget.js";
import { globalCssHash } from "./global-css.js";
import { sceneContrastFlags, sceneResourceUrls, sceneVisibleTokens, } from "./codegen/canvas.js";
import { tableSchemaHash } from "./data/schema.js";
import { extractLiveConfig, isLiveUrlAllowed, snapshotHashOf, validateLiveRows, } from "./live/model.js";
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
        if (node.t === "mosaic")
            count += node.tiles.length;
        if (node.t === "vid" && node.lb && node.poster)
            count += 1;
        if (node.t === "box") {
            if (node.st?.img)
                count += 1;
            node.c.forEach(walk);
        }
        if (node.t === "form") {
            if (node.steps)
                for (const step of node.steps)
                    step.c.forEach(walk);
            node.c.forEach(walk);
        }
        if (node.t === "steps")
            for (const item of node.items)
                item.c.forEach(walk);
        if (node.t === "consent")
            node.c.forEach(walk);
        if (node.t === "bind")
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
            if (node.steps)
                for (const step of node.steps)
                    step.c.forEach(walk);
            node.c.forEach(walk);
        }
        // Spec 3.11: STEPS titles are <h3> in the mirror.
        if (node.t === "steps") {
            for (const item of node.items) {
                levels.push(3);
                item.c.forEach(walk);
            }
        }
        if (node.t === "consent")
            node.c.forEach(walk);
        // Kelik Data panels carry an <h2> title in the mirror (spec
        // 3.3); call/pay panels (spec 3.7) are plain buttons/links.
        if (node.t === "data" && (node.view === "table" || node.view === "form"))
            levels.push(2);
        // Shop panel (spec 3.17): headings ride the compiler-rendered HTML.
        if (node.t === "data" && node.view === "shop" && node.shopHtml) {
            for (const m of node.shopHtml.matchAll(/<h([1-6])[\s>]/g))
                levels.push(Number(m[1]));
        }
        if (node.t === "box")
            node.c.forEach(walk);
        if (node.t === "bind")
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
 * Blank CUSTOM iframe srcdoc payloads before marker scans: the
 * unverified code is attribute-escaped, but plain marker strings
 * inside it (data-countdown=, url(...)) must not be mistaken for
 * page markers — guarantees cover the rest of the page.
 */
function blankCustomSrcdoc(doc) {
    return doc.replace(/\bsrcdoc="[^"]*"/gi, 'srcdoc=""');
}
/**
 * Re-derive the CUSTOM claim from a document's data-kelik-custom
 * markers (HTML iframe / canvas mirror placeholder), and check the
 * sandbox contract on the HTML target: every custom iframe carries
 * sandbox="allow-scripts" exactly (never allow-same-origin), a
 * srcdoc payload and a non-empty title. Canvas placeholders must
 * not carry an iframe at all — custom code never executes there.
 */
export function deriveCustom(doc, target) {
    const scope = blankCustomSrcdoc(doc)
        .replace(/<script[\s\S]*?<\/script>/g, "")
        .replace(/<style[\s\S]*?<\/style>/g, "");
    const names = [];
    const problems = [];
    if (target === "html") {
        for (const m of scope.matchAll(/<iframe\b[^>]*\bdata-kelik-custom="([^"]*)"[^>]*>/gi)) {
            const tag = m[0];
            const name = decodeEntities(m[1]);
            names.push(name);
            const sandbox = /\bsandbox="([^"]*)"/i.exec(tag)?.[1];
            if (sandbox !== "allow-scripts") {
                problems.push(`custom block "${name}" sandbox is ${sandbox === undefined ? "missing" : `"${sandbox}"`}, expected exactly "allow-scripts" (never allow-same-origin)`);
            }
            if (!/\bsrcdoc="/i.test(tag)) {
                problems.push(`custom block "${name}" iframe has no srcdoc payload`);
            }
            const title = /\btitle="([^"]*)"/i.exec(tag)?.[1];
            if (title === undefined || decodeEntities(title).trim() === "") {
                problems.push(`custom block "${name}" iframe has no title (accessible name)`);
            }
        }
        // A data-kelik-custom marker that is not on an iframe is not a
        // sandboxed block — the claim must not count it as one.
        const markers = (scope.match(/\bdata-kelik-custom="/g) ?? []).length;
        if (markers !== names.length) {
            problems.push(`${markers - names.length} data-kelik-custom marker(s) not on a sandboxed iframe`);
        }
    }
    else {
        for (const m of scope.matchAll(/<div\b[^>]*\bdata-kelik-custom="([^"]*)"[^>]*>/gi)) {
            names.push(decodeEntities(m[1]));
        }
        if (/<iframe\b[^>]*\bdata-kelik-custom="/i.test(scope)) {
            problems.push("canvas document carries a custom-code iframe (custom code must never execute on canvas)");
        }
    }
    return { count: names.length, names, problems };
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
        ? blankCustomSrcdoc(doc).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "")
        : doc;
    const countOf = (re) => (scope.match(re) ?? []).length;
    if (target === "html") {
        // Controllers: BUTTON ONCLICK plus spec 3.11 card DIVs
        // (role="button" with data-kelik-onclick).
        const onclicks = [
            ...scope.matchAll(/<button[^>]*data-kelik-onclick="([A-Z]+)(?::[^"]*)?"[^>]*>/g),
            ...scope.matchAll(/<div[^>]*data-kelik-onclick="([A-Z]+)(?::[^"]*)?"[^>]*>/g),
        ].filter((m) => !m[0].includes("k-modal-close"));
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
        // Spec 3.11 FitLab pack markers (autotabs/words are kind-only:
        // their tabs / reveal elements are already counted above).
        const counter = countOf(/data-kelik-counter[\s>]/g);
        const wizard = countOf(/data-kelik-wizard=/g);
        const mega = countOf(/data-kelik-mega[\s>]/g);
        const consent = countOf(/data-kelik-consent[\s>]/g);
        const top = countOf(/data-kelik-top[\s>]/g);
        const steps = countOf(/data-kelik-steps[\s>]/g);
        const mosaic = countOf(/data-kelik-mosaic[\s>]/g);
        const shop = countOf(/data-kelik-shop=/g);
        const hover = countOf(/data-kelik-hover=/g);
        const videobg = countOf(/data-kelik-videobg[\s>]/g);
        const lightbox = countOf(/<dialog data-kelik-lightbox/g);
        const peek = countOf(/data-kelik-peek=/g);
        const sticky = countOf(/data-kelik-split=/g);
        if (counter > 0)
            kinds.add("counter");
        if (wizard > 0)
            kinds.add("wizard");
        if (mega > 0)
            kinds.add("mega");
        if (consent > 0)
            kinds.add("consent");
        if (top > 0)
            kinds.add("backtotop");
        if (steps > 0)
            kinds.add("steps");
        if (mosaic > 0)
            kinds.add("mosaic");
        if (shop > 0)
            kinds.add("shop");
        if (hover > 0)
            kinds.add("hover");
        if (videobg > 0)
            kinds.add("videobg");
        if (lightbox > 0)
            kinds.add("lightbox");
        if (peek > 0)
            kinds.add("peek");
        if (sticky > 0)
            kinds.add("sticky");
        if (countOf(/data-auto=/g) > 0)
            kinds.add("autotabs");
        if (countOf(/data-fx-words=/g) > 0)
            kinds.add("words");
        const display = countOf(/data-kelik-display=/g);
        if (display > 0)
            kinds.add("display");
        if (countOf(/data-kelik-popup=/g) > 0)
            kinds.add("popup");
        count += display;
        count += counter + wizard + mega + consent + top + steps + mosaic + hover + videobg + lightbox + peek + sticky + shop;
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
        // Spec 3.11 FitLab pack scene markers.
        const counter = countOf(/"t":"dyn","k":"counter"/g);
        const wizard = countOf(/"wiz":1/g);
        const mega = countOf(/"mega":1/g);
        const consent = countOf(/"t":"consent"/g);
        const top = countOf(/"t":"top"/g);
        const steps = countOf(/"t":"steps"/g);
        const mosaic = countOf(/"t":"mosaic"/g);
        const shop = countOf(/"view":"shop"/g);
        if (shop > 0)
            kinds.add("shop");
        const hover = countOf(/"hovR":1/g);
        const videobg = countOf(/"vidbg":"/g);
        const lightbox = countOf(/"lb":1/g);
        const peek = countOf(/"peek":1/g);
        const sticky = countOf(/"split":1/g);
        if (counter > 0)
            kinds.add("counter");
        if (wizard > 0)
            kinds.add("wizard");
        if (mega > 0)
            kinds.add("mega");
        if (consent > 0)
            kinds.add("consent");
        if (top > 0)
            kinds.add("backtotop");
        if (steps > 0)
            kinds.add("steps");
        if (mosaic > 0)
            kinds.add("mosaic");
        if (hover > 0)
            kinds.add("hover");
        if (videobg > 0)
            kinds.add("videobg");
        if (lightbox > 0)
            kinds.add("lightbox");
        if (peek > 0)
            kinds.add("peek");
        if (sticky > 0)
            kinds.add("sticky");
        if (countOf(/"auto":\d/g) > 0)
            kinds.add("autotabs");
        if (countOf(/"wr":1/g) > 0)
            kinds.add("words");
        const display = countOf(/"dsp":/g);
        if (display > 0)
            kinds.add("display");
        if (countOf(/"pop":/g) > 0)
            kinds.add("popup");
        count += display;
        count += counter + wizard + mega + consent + top + steps + mosaic + hover + videobg + lightbox + peek + sticky + shop;
    }
    return { kinds: [...kinds].sort(), count };
}
/**
 * Re-derive the Effects claim (spec 3.11) from a document's
 * markers. HTML: data-kelik-fx kind tokens on host elements and
 * particle counts in data-fx-particles JSON. Canvas: "fx"
 * objects in the scene JSON (p/g/px/rv keys). The RELAXED
 * reasons themselves are covered by the build hash; verify
 * checks that over-budget usage carries reasons.
 */
export function deriveEffects(doc, target) {
    const kinds = new Set();
    let count = 0;
    const particleCounts = [];
    if (target === "html") {
        const scope = blankCustomSrcdoc(doc)
            .replace(/<script[\s\S]*?<\/script>/g, "")
            .replace(/<style[\s\S]*?<\/style>/g, "");
        for (const m of scope.matchAll(/data-kelik-fx="([^"]*)"/g)) {
            for (const kind of m[1].split(/\s+/).filter(Boolean)) {
                kinds.add(kind);
                count += 1;
            }
        }
        for (const m of scope.matchAll(/data-fx-particles='([^']*)'/g)) {
            const json = m[1]
                .replace(/&#39;/g, "'")
                .replace(/&lt;/g, "<")
                .replace(/&gt;/g, ">")
                .replace(/&amp;/g, "&");
            try {
                const parsed = JSON.parse(json);
                if (typeof parsed.n === "number")
                    particleCounts.push(parsed.n);
            }
            catch {
                particleCounts.push(-1);
            }
        }
    }
    else {
        let from = 0;
        for (;;) {
            const at = doc.indexOf('"fx":', from);
            if (at < 0)
                break;
            const open = doc.indexOf("{", at);
            if (open < 0)
                break;
            let depth = 0;
            let end = open;
            let inString = false;
            for (let i = open; i < doc.length; i++) {
                const ch = doc[i];
                if (inString) {
                    if (ch === "\\")
                        i++;
                    else if (ch === '"')
                        inString = false;
                    continue;
                }
                if (ch === '"')
                    inString = true;
                else if (ch === "{")
                    depth++;
                else if (ch === "}") {
                    depth--;
                    if (depth === 0) {
                        end = i;
                        break;
                    }
                }
            }
            try {
                const fx = JSON.parse(doc.slice(open, end + 1));
                if (fx.p !== undefined) {
                    kinds.add("particles");
                    count += 1;
                    particleCounts.push(typeof fx.p.n === "number" ? fx.p.n : -1);
                }
                if (fx.g !== undefined) {
                    kinds.add("gradient");
                    count += 1;
                }
                if (fx.px !== undefined) {
                    kinds.add("parallax");
                    count += 1;
                }
                if (fx.rv !== undefined) {
                    kinds.add("reveal");
                    count += 1;
                }
            }
            catch {
                // Malformed fx object: kinds stay underived and the
                // claim comparison below reports the mismatch.
            }
            from = end + 1;
        }
    }
    const particles = particleCounts.length > 0
        ? [particleCounts.reduce((a, b) => a + b, 0), Math.max(...particleCounts)]
        : undefined;
    return { kinds: [...kinds].sort(), count, ...(particles ? { particles } : {}) };
}
/**
 * Re-derive the Live-Data bindings a document carries (spec
 * 3.12). HTML: the embedded #kelik-live-config JSON. Canvas:
 * bind nodes in the scene JSON. Each derived binding carries
 * the recomputed snapshot hash; snapshot rows are validated
 * against the embedded field specs, and live fetch URLs must
 * be https (http only for localhost). The runtime flag is
 * true exactly when the document carries the live runtime
 * (KelikLive on HTML, liveBindsOf on canvas).
 */
export function deriveLive(doc, target) {
    const bindings = [];
    const problems = [];
    const checkRows = (id, fields, snapshot) => {
        const specs = fields.map((f) => ({
            name: f.n,
            type: f.ty,
            required: f.rq,
            ...(f.ch ? { choices: f.ch } : {}),
            hasDefault: false,
            private: false,
            encrypted: false,
            owner: false,
            password: false,
        }));
        const errors = validateLiveRows(specs, Array.isArray(snapshot) ? snapshot : []);
        if (!Array.isArray(snapshot) || errors.length > 0) {
            problems.push(`binding "${id}" snapshot fails schema validation: ${Array.isArray(snapshot) ? errors.slice(0, 3).join("; ") : "snapshot is not a row array"}`);
        }
    };
    if (target === "html") {
        const config = extractLiveConfig(doc);
        if (config !== null) {
            for (const b of config.bindings) {
                bindings.push({
                    id: b.id,
                    table: b.table,
                    live: b.live,
                    rows: b.snapshot.length,
                    snapshot: snapshotHashOf(b.snapshot),
                    fields: b.fields.map((f) => f.n),
                });
                checkRows(b.id, b.fields, b.snapshot);
                // A live binding with no read route yet (spec 3.14:
                // Studio-chosen SQL/local backend before its API address
                // is recorded) is snapshot-only — the runtime skips the
                // fetch and the snapshot is the content. A recorded URL
                // must still be allowed.
                if (b.live && b.url !== null && b.url !== "" && !isLiveUrlAllowed(b.url)) {
                    problems.push(`binding "${b.id}" has a disallowed live read URL: ${b.url}`);
                }
                if (b.live && b.tpl.trim() === "") {
                    problems.push(`binding "${b.id}" is live but carries no template HTML`);
                }
            }
        }
        else if (doc.includes("data-kelik-bind=")) {
            problems.push("document carries BIND markers but no readable live config");
        }
        const runtime = doc.includes("window.KelikLive");
        const anyLive = bindings.some((b) => b.live);
        if (runtime !== anyLive) {
            problems.push(`live runtime ${runtime ? "present" : "absent"} but ${anyLive ? "live bindings exist" : "no live binding exists"}`);
        }
        return { bindings, runtime, problems };
    }
    const { scene } = extractSceneAndTheme(doc);
    const walk = (nodes) => {
        for (const raw of nodes) {
            if (raw === null || typeof raw !== "object")
                continue;
            const node = raw;
            if (node.t === "bind") {
                const rows = Array.isArray(node.rows) ? node.rows : [];
                const fields = node.f ?? node.lv?.f ?? [];
                const id = node.bid ?? `bind-${node.table ?? ""}`;
                bindings.push({
                    id,
                    table: node.table ?? "",
                    live: node.lv !== undefined,
                    rows: rows.length,
                    snapshot: snapshotHashOf(rows),
                    fields: fields.map((f) => f.n),
                });
                if (node.lv !== undefined) {
                    checkRows(id, fields, rows);
                    // Empty URL = snapshot-only live binding (spec 3.14).
                    if (node.lv.u && !isLiveUrlAllowed(node.lv.u)) {
                        problems.push(`binding "${id}" has a disallowed live read URL: ${node.lv.u}`);
                    }
                }
            }
            if (Array.isArray(node.c))
                walk(node.c);
            const tabs = raw.tabs;
            if (Array.isArray(tabs))
                for (const tab of tabs)
                    if (Array.isArray(tab.c))
                        walk(tab.c);
            const items = raw.items;
            if (Array.isArray(items))
                for (const item of items)
                    if (Array.isArray(item.c))
                        walk(item.c);
        }
    };
    if (scene !== null)
        walk(scene);
    const runtime = doc.includes("liveBindsOf");
    const anyLive = bindings.some((b) => b.live);
    if (runtime !== anyLive) {
        problems.push(`live runtime ${runtime ? "present" : "absent"} but ${anyLive ? "live bindings exist" : "no live binding exists"}`);
    }
    return { bindings, runtime, problems };
}
/**
 * Shape-check the proof's a11y section (spec 3.10). A missing or
 * malformed section fails verification at any version. The
 * extended fields use canonical omissions (absent tapTargets =
 * [0, 0, true], absent formLabels = [0, 0, true], absent checks
 * = all five pass); when present they must be well-formed, and
 * the claims below compare them against recomputed values, so an
 * omission cannot hide a failure. Returns a problem description,
 * or null when the shape is sound.
 */
function a11yShapeProblem(proof) {
    const a11y = proof.a11y;
    if (a11y === null || typeof a11y !== "object" || Array.isArray(a11y)) {
        return "the proof has no a11y section";
    }
    const record = a11y;
    const isCountTuple = (v) => Array.isArray(v) && v.length === 3 && typeof v[0] === "number" && typeof v[1] === "number" && typeof v[2] === "boolean";
    if (!isCountTuple(record.alt))
        return "a11y.alt is missing or malformed (expected [images, withAlt, ok])";
    const headings = record.headings;
    if (!Array.isArray(headings) ||
        headings.length !== 2 ||
        !Array.isArray(headings[0]) ||
        !headings[0].every((n) => typeof n === "number") ||
        typeof headings[1] !== "boolean") {
        return "a11y.headings is missing or malformed (expected [levels, ok])";
    }
    if (!Array.isArray(record.contrast))
        return "a11y.contrast is missing or malformed (expected an array of pairs)";
    if (record.tapTargets !== undefined && !isCountTuple(record.tapTargets)) {
        return "a11y.tapTargets is malformed (expected [targets, passing, ok])";
    }
    if (record.formLabels !== undefined && !isCountTuple(record.formLabels)) {
        return "a11y.formLabels is malformed (expected [fields, labelled, ok])";
    }
    if (record.checks !== undefined) {
        const checks = record.checks;
        const names = ["alt", "headings", "contrast", "tap-targets", "form-labels"];
        if (checks === null ||
            typeof checks !== "object" ||
            Array.isArray(checks) ||
            !names.every((name) => typeof checks[name] === "boolean")) {
            return "a11y.checks is malformed (expected alt, headings, contrast, tap-targets, form-labels results)";
        }
    }
    return null;
}
/**
 * Re-derive form destinations (spec 3.10) from the document: the
 * data-destinations attributes (both targets carry them — canvas
 * in the mirror) and, for canvas, the scene dst lists, which must
 * agree. Returns the destinations sorted like the proof claim.
 */
function deriveDestinations(doc, scene) {
    const problems = [];
    const fromAttrs = [];
    for (const match of doc.matchAll(/data-destinations="([^"]+)"/g)) {
        let parsed;
        try {
            parsed = JSON.parse(decodeEntities(match[1]));
        }
        catch {
            problems.push("a data-destinations attribute is not valid JSON");
            continue;
        }
        if (!Array.isArray(parsed)) {
            problems.push("a data-destinations attribute is not a list");
            continue;
        }
        for (const entry of parsed) {
            if (typeof entry?.n !== "string" || typeof entry?.u !== "string" || !Array.isArray(entry?.f)) {
                problems.push("a data-destinations entry is malformed");
                continue;
            }
            let host = "";
            try {
                host = new URL(entry.u).host;
            }
            catch {
                problems.push(`destination "${entry.n}" endpoint is not a valid URL`);
            }
            fromAttrs.push({
                name: entry.n,
                host,
                fields: entry.f.map((f) => String(f)),
            });
        }
    }
    const sortDestinations = (list) => [...list].sort((a, b) => a.name === b.name ? a.host.localeCompare(b.host) : a.name.localeCompare(b.name));
    if (scene !== null) {
        const fromScene = [];
        const walk = (node) => {
            if (node.t === "form" && node.dst) {
                for (const d of node.dst) {
                    let host = "";
                    try {
                        host = new URL(d.u).host;
                    }
                    catch {
                        problems.push(`scene destination "${d.n}" endpoint is not a valid URL`);
                    }
                    fromScene.push({ name: d.n, host, fields: [...d.f] });
                }
            }
            if (node.t === "box" || node.t === "form")
                node.c.forEach(walk);
            if (node.t === "plugin") {
                node.ops.forEach(walk);
                node.c.forEach(walk);
            }
            if (node.t === "tabs")
                node.tabs.forEach((t) => t.c.forEach(walk));
            if (node.t === "acc")
                node.items.forEach((t) => t.c.forEach(walk));
            if (node.t === "modal")
                node.c.forEach(walk);
        };
        scene.forEach(walk);
        if (stableStringify(sortDestinations(fromScene)) !== stableStringify(sortDestinations(fromAttrs))) {
            problems.push("scene destinations and mirror data-destinations disagree");
        }
    }
    return { destinations: sortDestinations(fromAttrs), problems };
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
        name: "no-secrets",
        ok: !/\b(?:sk_live|sk_test|rk_live|rk_test|whsec)_[A-Za-z0-9]{8,}\b|-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----|\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}|\bsb_secret_[A-Za-z0-9_-]{10,}\b|\bAKIA[0-9A-Z]{16}\b|\bxox[baprs]-[A-Za-z0-9-]{10,}\b|\bAIza[0-9A-Za-z_-]{20,}\b/.test(doc),
        detail: "no secret-key patterns in the document (secret keys stay in the merchant's own backend)",
    });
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
    // Spec 3.10: the a11y section must exist and be well-formed;
    // its values are recomputed below. A missing or tampered
    // section fails here before any value comparison.
    const a11yProblem = a11yShapeProblem(proof);
    const a11yExtended = semverCompare(proof.kelik, "3.10.0") >= 0 ||
        proof.a11y?.tapTargets !== undefined ||
        proof.a11y?.formLabels !== undefined ||
        proof.a11y?.checks !== undefined;
    claims.push({
        name: "a11y-section",
        ok: a11yProblem === null,
        detail: a11yProblem === null
            ? "a11y section present and well-formed (alt, headings, contrast, tap targets, form labels, checks)"
            : `a11y section problem: ${a11yProblem}`,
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
    let tapTargets;
    let formLabels;
    let recomputedContrast;
    let canvasScene = null;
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
        canvasScene = scene;
        const recomputed = contrastPairsCanvas(theme, sceneContrastFlags(scene, theme));
        recomputedContrast = recomputed;
        contrastOk =
            a11yProblem === null && stableStringify(recomputed) === stableStringify(proof.a11y.contrast);
        contrastDetail = `${recomputed.length} contrast pairs recomputed from the embedded theme`;
        tapTargets = tapTargetsCanvas(scene, theme.base);
        formLabels = extractFormLabels(mirror);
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
        recomputedContrast = recomputed;
        contrastOk =
            a11yProblem === null && stableStringify(recomputed) === stableStringify(proof.a11y.contrast);
        contrastDetail = `${recomputed.length} contrast pairs recomputed from the stylesheet`;
        tapTargets = tapTargetsHtml(extractStyle(doc), body);
        formLabels = extractFormLabels(body);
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
    const altMatches = a11yProblem === null && stableStringify(alt) === stableStringify(proof.a11y.alt) && altDetail === "";
    claims.push({
        name: "a11y-alt",
        ok: altMatches,
        detail: `${alt[1]}/${alt[0]} images carry alt text${altDetail}`,
        expected: alt,
        actual: a11yProblem === null ? proof.a11y.alt : null,
    });
    const recomputedHeadings = [levels, headingsOk(levels)];
    claims.push({
        name: "a11y-headings",
        ok: a11yProblem === null &&
            stableStringify(recomputedHeadings) === stableStringify(proof.a11y.headings) &&
            headingsDetail === "",
        detail: `heading levels [${levels.join(", ")}]${recomputedHeadings[1] ? " — sane order" : " — skipped level or missing H1"}${headingsDetail}`,
        expected: recomputedHeadings,
        actual: a11yProblem === null ? proof.a11y.headings : null,
    });
    const lowContrast = recomputedContrast.filter((pair) => pair[4] === false);
    claims.push({
        name: "a11y-contrast",
        ok: contrastOk,
        detail: contrastDetail +
            (lowContrast.length > 0
                ? `; below 4.5: ${lowContrast.map((p) => `${p[0]} ${p[3]}`).join(", ")}`
                : "; all pairs ≥ 4.5"),
        expected: "recomputed pairs",
        actual: a11yProblem === null ? proof.a11y.contrast : null,
    });
    // Spec 3.10 extended a11y claims: tap targets and form labels
    // recomputed from the document, plus the per-check summary,
    // which must equal the recomputed checks exactly.
    if (a11yExtended) {
        // Canonical omissions: absent tapTargets/formLabels claim
        // [0, 0, true]; absent checks claim all five pass.
        const claimedTap = proof.a11y?.tapTargets ?? [0, 0, true];
        const claimedLabels = proof.a11y?.formLabels ?? [0, 0, true];
        claims.push({
            name: "a11y-tap-targets",
            ok: a11yProblem === null && stableStringify(tapTargets) === stableStringify(claimedTap),
            detail: `${tapTargets[1]}/${tapTargets[0]} tap targets measure at least 44px tall`,
            expected: tapTargets,
            actual: a11yProblem === null ? claimedTap : null,
        });
        claims.push({
            name: "a11y-form-labels",
            ok: a11yProblem === null && stableStringify(formLabels) === stableStringify(claimedLabels),
            detail: `${formLabels[1]}/${formLabels[0]} form fields carry an accessible label`,
            expected: formLabels,
            actual: a11yProblem === null ? claimedLabels : null,
        });
        const recomputedChecks = a11yChecks(alt, recomputedHeadings, recomputedContrast, tapTargets, formLabels);
        const claimedChecks = expandA11yChecks(proof.a11y?.checks);
        claims.push({
            name: "a11y-checks",
            ok: a11yProblem === null && stableStringify(recomputedChecks) === stableStringify(claimedChecks),
            detail: `per-check results: ${recomputedChecks.map((c) => `${c.name} ${c.ok ? "pass" : "fail"}`).join(", ")}`,
            expected: recomputedChecks,
            actual: a11yProblem === null ? claimedChecks : null,
        });
    }
    if (proof.budget === null) {
        claims.push({
            name: "budget",
            ok: true,
            detail: proof.budgetRelaxed !== undefined && proof.budgetRelaxed.trim() !== ""
                ? `no byte budget applies (relaxed: ${proof.budgetRelaxed})`
                : "no budget applies to this page",
        });
    }
    else {
        const [limit, claimedOk] = proof.budget;
        // Spec 3.6: typical-variant asset bytes count toward the
        // budget; 3.20: measured local-file bytes count too.
        const assetBytes = (proof.assets?.bytes ?? 0) + (proof.weight?.local ?? 0);
        const within = bytes + assetBytes <= limit;
        // Spec 3.10: an exceeded budget verifies only when the proof
        // records an explicit BUDGET RELAXED reason; the tuple itself
        // must still recompute truthfully.
        const relaxed = proof.budgetRelaxed !== undefined && proof.budgetRelaxed.trim() !== "";
        claims.push({
            name: "budget",
            ok: claimedOk === within && (within || relaxed),
            detail: within
                ? `${bytes} bytes${assetBytes > 0 ? ` + ${assetBytes} asset bytes` : ""} within the ${limit}-byte budget`
                : relaxed
                    ? `${bytes} bytes${assetBytes > 0 ? ` + ${assetBytes} asset bytes` : ""} exceeds the ${limit}-byte budget, explicitly relaxed: ${proof.budgetRelaxed}`
                    : `${bytes} bytes${assetBytes > 0 ? ` + ${assetBytes} asset bytes` : ""} EXCEEDS the ${limit}-byte budget`,
            expected: [limit, within],
            actual: proof.budget,
        });
    }
    // Page-weight claim (3.20): the total-request count and the
    // weight arithmetic recompute from the document. The local byte
    // total is build-measured (files are not in the document) — the
    // build hash covers it, so it cannot be edited after the fact
    // without failing verification, but verify cannot re-read files.
    if (proof.weight !== undefined) {
        const recomputedRequests = extractSubresourceUrls(doc).length;
        const recomputedTotal = bytes + (proof.assets?.bytes ?? 0) + proof.weight.local;
        const ok = proof.weight.requests === recomputedRequests && proof.weight.total === recomputedTotal;
        claims.push({
            name: "page-weight",
            ok,
            detail: ok
                ? `total page weight ${proof.weight.total} bytes (document ${bytes} + local files ${proof.weight.local} build-measured${proof.assets ? ` + image variants ${proof.assets.bytes}` : ""}), ${recomputedRequests} subresource request(s)`
                : `claimed weight total ${proof.weight.total} bytes / ${proof.weight.requests} request(s), recomputed ${recomputedTotal} bytes / ${recomputedRequests} request(s)`,
            expected: { total: recomputedTotal, requests: recomputedRequests },
            actual: proof.weight,
        });
    }
    // Spec 3.10 request budget: same truthfulness + relaxation
    // rule. Absence is the canonical "no request budget" claim
    // (the build hash covers the field, so removing a real budget
    // still fails verification).
    {
        const claimed = proof.requestBudget;
        if (claimed === undefined || claimed === null) {
            claims.push({ name: "request-budget", ok: true, detail: "no request budget applies to this page" });
        }
        else {
            const [limit, claimedOk] = claimed;
            const within = requests <= limit;
            const relaxed = proof.requestBudgetRelaxed !== undefined && proof.requestBudgetRelaxed.trim() !== "";
            claims.push({
                name: "request-budget",
                ok: claimedOk === within && (within || relaxed),
                detail: within
                    ? `${requests} external request(s) within the ${limit}-request budget`
                    : relaxed
                        ? `${requests} external request(s) exceeds the ${limit}-request budget, explicitly relaxed: ${proof.requestBudgetRelaxed}`
                        : `${requests} external request(s) EXCEEDS the ${limit}-request budget`,
                expected: [limit, within],
                actual: claimed,
            });
        }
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
    // Effects claims (spec 3.11): re-derive kinds, instance count
    // and particle budget usage from the document markers, and
    // check the budget contract (over-budget usage must carry
    // recorded RELAXED reasons).
    {
        const derived = deriveEffects(doc, target);
        const claimed = proof.effects;
        const problems = [];
        if (derived.kinds.length > 0 && claimed === undefined) {
            problems.push("document uses effects but the proof claims none");
        }
        if (claimed !== undefined) {
            if (JSON.stringify(claimed.kinds) !== JSON.stringify(derived.kinds)) {
                problems.push(`kinds differ: proof [${claimed.kinds.join(", ")}], document [${derived.kinds.join(", ")}]`);
            }
            if (claimed.count !== derived.count) {
                problems.push(`count differs: proof ${claimed.count}, document ${derived.count}`);
            }
            const claimedParticles = claimed.particles ?? null;
            const derivedParticles = derived.particles ?? null;
            if (JSON.stringify(claimedParticles) !== JSON.stringify(derivedParticles)) {
                problems.push(`particle usage differs: proof ${JSON.stringify(claimedParticles)}, document ${JSON.stringify(derivedParticles)}`);
            }
            if (derived.particles !== undefined) {
                const [total, max] = derived.particles;
                const overBudget = max > 160 || total > 320;
                const reasons = (claimed.particleRelaxed ?? []).filter((r) => r.trim() !== "");
                if (overBudget && reasons.length === 0) {
                    problems.push(`particle usage (${total} total, ${max} largest) exceeds the budget (160 per effect, 320 per page) with no RELAXED reason recorded`);
                }
            }
        }
        if (derived.kinds.length > 0 || claimed !== undefined) {
            claims.push({
                name: "effects",
                ok: problems.length === 0,
                detail: problems.length === 0
                    ? `${derived.count} effect(s): ${derived.kinds.join(", ")}${derived.particles ? `; particles ${derived.particles[0]} total, ${derived.particles[1]} largest (budget 160/320)` : ""}`
                    : problems.join("; "),
                expected: derived,
                actual: claimed ?? null,
            });
        }
    }
    // Live-Data claims (spec 3.12): re-derive the bindings from
    // the document (embedded live config on HTML, bind scene
    // nodes on canvas), recompute each snapshot hash, validate
    // the snapshot rows against the embedded field specs, and
    // check the live runtime is present exactly when a live
    // binding exists. Fetch URLs must be https (or localhost).
    {
        const derived = deriveLive(doc, target);
        const claimed = proof.live;
        const problems = [];
        if (derived.bindings.length > 0 && claimed === undefined) {
            problems.push("document carries live bindings but the proof claims none");
        }
        if (claimed !== undefined) {
            const byId = new Map(claimed.bindings.map((b) => [b.id, b]));
            if (claimed.bindings.length !== derived.bindings.length) {
                problems.push(`binding count differs: proof ${claimed.bindings.length}, document ${derived.bindings.length}`);
            }
            for (const b of derived.bindings) {
                const c = byId.get(b.id);
                if (c === undefined) {
                    problems.push(`binding "${b.id}" missing from the proof`);
                    continue;
                }
                if (c.table !== b.table || c.live !== b.live) {
                    problems.push(`binding "${b.id}" differs: proof table ${c.table} live ${c.live}, document table ${b.table} live ${b.live}`);
                }
                if (c.rows !== b.rows) {
                    problems.push(`binding "${b.id}" snapshot rows differ: proof ${c.rows}, document ${b.rows}`);
                }
                if (c.snapshot !== b.snapshot) {
                    problems.push(`binding "${b.id}" snapshot hash differs: proof ${c.snapshot.slice(0, 12)}…, document ${b.snapshot.slice(0, 12)}…`);
                }
                if (JSON.stringify(c.fields) !== JSON.stringify(b.fields)) {
                    problems.push(`binding "${b.id}" fields differ: proof [${c.fields.join(", ")}], document [${b.fields.join(", ")}]`);
                }
            }
            if (claimed.runtime !== derived.runtime) {
                problems.push(`runtime differs: proof ${claimed.runtime}, document ${derived.runtime}`);
            }
        }
        for (const problem of derived.problems)
            problems.push(problem);
        if (derived.bindings.length > 0 || claimed !== undefined) {
            claims.push({
                name: "live",
                ok: problems.length === 0,
                detail: problems.length === 0
                    ? `${derived.bindings.length} binding(s): ${derived.bindings.map((b) => `${b.table}${b.live ? " (live)" : ""} ${b.rows} row(s)`).join(", ")}; runtime ${derived.runtime ? "present" : "absent"}`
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
    // CUSTOM claims: re-derive count/names from data-kelik-custom
    // markers and check the sandbox contract. The blocks themselves
    // are unverified by design — this claim proves the proof record
    // says so honestly and the sandbox is intact, while every other
    // claim above covers the rest of the page.
    {
        const derived = deriveCustom(doc, target);
        const claimed = proof.custom;
        const problems = [...derived.problems];
        if (derived.count > 0 && claimed === undefined) {
            problems.push("document carries CUSTOM blocks but the proof claims none");
        }
        if (claimed !== undefined) {
            if (claimed.count !== derived.count) {
                problems.push(`count differs: proof ${claimed.count}, document ${derived.count}`);
            }
            if (JSON.stringify(claimed.names) !== JSON.stringify(derived.names)) {
                problems.push(`names differ: proof [${claimed.names.join(", ")}], document [${derived.names.join(", ")}]`);
            }
            if (claimed.unverified !== true) {
                problems.push("proof does not mark CUSTOM blocks unverified");
            }
        }
        if (derived.count > 0 || claimed !== undefined) {
            claims.push({
                name: "custom",
                ok: problems.length === 0,
                detail: problems.length === 0
                    ? `${derived.count} unverified custom block(s): ${derived.names.join(", ")} — sandboxed (allow-scripts only), guarantees cover the rest of the page`
                    : problems.join("; "),
                expected: { count: derived.count, names: derived.names, unverified: true },
                actual: claimed ?? null,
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
        // LOCAL tables (spec 3.13) are compile-time content: no data
        // runtime ships for them, so encryption markers are required
        // only when a runtime-backed table is claimed.
        const needsDataRuntime = claimed.some((t) => t.backend !== "local");
        if (needsDataRuntime && missingMarkers.length > 0)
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
                ? needsDataRuntime
                    ? "AES-GCM + PBKDF2 (600000 iterations, format v2 with AAD) runtime present; no embedded token or service-role secret; no innerHTML record rendering; no PRIVATE fields target a public repository or PUBLIC table"
                    : "LOCAL tables only (compile-time content, no data runtime); no embedded token or service-role secret; no PRIVATE fields"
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
    const derivedDestinations = deriveDestinations(doc, canvasScene);
    if (proof.forms !== undefined || formEndpoints.length > 0 || derivedDestinations.destinations.length > 0) {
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
        for (const destination of derivedDestinations.destinations) {
            if (destination.host !== "")
                docHosts.add(destination.host);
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
        // Spec 3.10 destinations: the proof's destination list must
        // recompute from the document exactly (name, host, fields).
        const claimedDestinations = proof.forms?.destinations;
        const destinationsRequired = semverCompare(proof.kelik, "3.10.0") >= 0;
        if (claimedDestinations !== undefined || derivedDestinations.destinations.length > 0 || destinationsRequired) {
            const destinationProblems = [...derivedDestinations.problems];
            // Absence is the canonical "no routed destinations" claim.
            if (stableStringify(claimedDestinations ?? []) !== stableStringify(derivedDestinations.destinations)) {
                destinationProblems.push("proof destinations do not match the document's data-destinations");
            }
            claims.push({
                name: "form-destinations",
                ok: destinationProblems.length === 0,
                detail: destinationProblems.length === 0
                    ? derivedDestinations.destinations.length > 0
                        ? `${derivedDestinations.destinations.length} destination(s): ${derivedDestinations.destinations.map((d) => `${d.name} (${d.fields.length} field(s) → ${d.host})`).join(", ")}`
                        : "no routed destinations (legacy single-endpoint delivery)"
                    : destinationProblems.join("; "),
                expected: derivedDestinations.destinations,
                actual: claimedDestinations ?? null,
            });
        }
    }
    // Integration claims (spec 3.5): GA4 snippet and LocalBusiness
    // JSON-LD must match the proof.
    if (proof.integrations !== undefined) {
        const problems = [];
        if (proof.integrations.analytics !== undefined) {
            const id = proof.integrations.analytics;
            if (id === "vercel") {
                if (!doc.includes("/_vercel/insights/script.js") || !doc.includes("/_vercel/speed-insights/script.js")) {
                    problems.push("Vercel analytics snippet is missing or altered");
                }
            }
            else if (!doc.includes(`gtag/js?id=${id}`) || !doc.includes(`gtag('config','${id}')`)) {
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
        if (proof.integrations.article !== undefined) {
            const claimed = proof.integrations.article;
            const ldBlocks = [...doc.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
            let found = false;
            for (const block of ldBlocks) {
                try {
                    const parsed = JSON.parse(block.replace(/\\u003c/g, "<"));
                    if (parsed["@type"] === "BlogPosting" &&
                        parsed["headline"] === claimed.headline &&
                        parsed["datePublished"] === claimed.datePublished) {
                        found = true;
                    }
                }
                catch {
                    problems.push("a JSON-LD block is not valid JSON");
                }
            }
            if (!found) {
                problems.push(`BlogPosting JSON-LD ("${claimed.headline}", ${claimed.datePublished}) is missing or altered`);
            }
            // article:published_time is emitted for every PUBLISHED page
            // (spec 3.13: with CANONICAL it rides the social block,
            // without it the article tag block carries it) — require it.
            if (!doc.includes(`article:published_time" content="${claimed.datePublished}"`)) {
                problems.push("article:published_time meta is missing or altered");
            }
        }
        if (proof.integrations.headExtras !== undefined) {
            const claimed = proof.integrations.headExtras;
            for (const link of claimed.links) {
                const needle = `<link rel="${link.rel}" href="${link.href}"`;
                if (!doc.includes(needle))
                    problems.push(`head LINK "${link.rel}" "${link.href}" is missing or altered`);
            }
            for (const meta of claimed.meta) {
                const needle = `<meta ${meta.kind}="${meta.key}" content="`;
                if (!doc.includes(needle))
                    problems.push(`head META ${meta.kind}:"${meta.key}" is missing or altered`);
            }
            for (const link of claimed.footerLinks) {
                // Clean URLs: an authored /about.html footer link is
                // published as /about/ (or ../about/ from a folder page).
                const variants = [link.href, cleanAbsoluteHref(link.href), rewriteReference(link.href, 0), rewriteReference(link.href, 1)];
                if (!variants.some((href) => doc.includes(`href="${href}"`) || doc.includes(`"href":"${href}"`))) {
                    problems.push(`footer link "${link.label}" is missing or altered`);
                }
            }
            for (const text of claimed.footerText) {
                const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                if (!doc.includes(escaped))
                    problems.push("footer text is missing or altered");
            }
            const canonicals = [...doc.matchAll(/<link rel="canonical"/g)].length;
            if (canonicals > 1)
                problems.push(`document has ${canonicals} canonical links; exactly one is allowed`);
        }
        if (proof.integrations.globalCss !== undefined) {
            const claimed = proof.integrations.globalCss;
            const block = /<style data-kelik-global-css>([\s\S]*?)<\/style>/.exec(doc);
            if (!block) {
                problems.push("global custom CSS block is missing");
            }
            else {
                const css = block[1].trim();
                if (globalCssHash(css) !== claimed.hash) {
                    problems.push("global custom CSS does not match the proof hash (altered after build)");
                }
                if (new TextEncoder().encode(css).length !== claimed.bytes) {
                    problems.push("global custom CSS size does not match the proof");
                }
            }
        }
        else if (doc.includes("<style data-kelik-global-css>")) {
            problems.push("global custom CSS is present but not claimed in the proof");
        }
        claims.push({
            name: "integrations",
            ok: problems.length === 0,
            detail: problems.length === 0
                ? "Analytics snippet and JSON-LD match the proof"
                : problems.join("; "),
        });
    }
    return { ok: claims.every((claim) => claim.ok), target, bytes, proof, claims };
}
