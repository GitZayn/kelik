/**
 * Speed-budget measurement (3.20): total page weight and request
 * count, extending the BUDGET/REQUESTS proof contract (KL3022 /
 * KL3023 / KL3085).
 *
 * The document alone is not the page weight: a 3 KB page that
 * references a 4 MB local hero image and a 200 KB local font is a
 * 4.2 MB page. This module extracts every subresource a browser
 * downloads for the emitted document (images, video/audio,
 * stylesheets, font preloads and @font-face files, scripts,
 * CSS url()s, canvas scene sources), classifies each as local or
 * external, and — given the build's measured local file sizes —
 * totals the real page weight with the largest contributors named.
 *
 * Honest limits: external file sizes are unknowable at build time
 * (they count toward the request budget, not the byte budget);
 * srcset variants are not summed (a browser downloads one variant;
 * the asset manifest's typical-variant bytes already count);
 * lazy/below-fold media still counts (conservative); URLs built
 * at runtime by interactions are not seen.
 */
const SKIP = /^(?:data:|blob:|mailto:|tel:|sms:|javascript:|#)/i;
/** True for http(s):// and protocol-relative // URLs. */
export function isExternalUrl(url) {
    return /^(?:https?:)?\/\//i.test(url.trim());
}
/**
 * Normalise a local reference to the project-relative path the
 * build measures: strips ./ and leading /, query and fragment.
 */
export function normaliseLocalPath(url) {
    let clean = url.trim().split(/[?#]/)[0];
    try {
        clean = decodeURIComponent(clean);
    }
    catch {
        /* keep the raw path */
    }
    return clean.replace(/^\.\//, "").replace(/^\//, "");
}
function pushUrl(out, raw) {
    if (raw === undefined)
        return;
    const url = raw.trim().replace(/&amp;/g, "&");
    if (url === "" || SKIP.test(url))
        return;
    out.add(url);
}
/**
 * Distinct subresource URLs a browser downloads for `doc`.
 * Anchor hrefs are navigation, not subresources, and are excluded;
 * preconnect/dns-prefetch hints download no file and are excluded.
 */
export function extractSubresourceUrls(doc) {
    // CUSTOM blocks ship unverified code attribute-escaped in an
    // iframe srcdoc; its url(...)/src references are inside the
    // sandbox and outside the page-weight guarantee, so blank the
    // srcdoc payload before scanning (the code bytes themselves
    // already count in the document size).
    doc = doc.replace(/\bsrcdoc="[^"]*"/gi, 'srcdoc=""');
    const urls = new Set();
    for (const m of doc.matchAll(/<(?:img|source|video|audio|track|iframe|script|embed)\b[^>]*\bsrc="([^"]*)"/gi)) {
        pushUrl(urls, m[1]);
    }
    for (const m of doc.matchAll(/<video\b[^>]*\bposter="([^"]*)"/gi)) {
        pushUrl(urls, m[1]);
    }
    for (const m of doc.matchAll(/<link\b([^>]*)>/gi)) {
        const attrs = m[1];
        const rel = /\brel="([^"]*)"/i.exec(attrs)?.[1]?.toLowerCase() ?? "";
        if (rel.includes("preconnect") || rel.includes("dns-prefetch") || rel.includes("canonical"))
            continue;
        pushUrl(urls, /\bhref="([^"]*)"/i.exec(attrs)?.[1]);
    }
    // CSS url(...) — @font-face sources and background images live
    // in <style> blocks and style attributes.
    for (const m of doc.matchAll(/url\(\s*"?([^")]+)"?\s*\)/gi)) {
        pushUrl(urls, m[1]);
    }
    // Canvas scene JSON: image/video sources ride as "src":"..." and
    // posters as "poster":"...". The mirror <img> duplicates dedupe.
    for (const m of doc.matchAll(/"(?:src|poster)"\s*:\s*"([^"]+)"/g)) {
        pushUrl(urls, m[1]);
    }
    return [...urls];
}
/**
 * Measure total page weight. `assetSizes` maps project-relative
 * local paths to file sizes (supplied by `kelik build`/`compile`);
 * `manifestPaths` are local images whose typical-variant bytes
 * (`manifestBytes`) already count, so their original file size is
 * not double-counted. `parts` names document-internal contributors
 * (runtime/scene/css/...) for the diagnostic.
 */
export function measurePageWeight(doc, documentBytes, options = {}) {
    const assetSizes = options.assetSizes ?? {};
    const manifestBytes = options.manifestBytes ?? 0;
    const manifestPaths = options.manifestPaths ?? new Set();
    const urls = extractSubresourceUrls(doc);
    let localBytes = 0;
    let externalRequests = 0;
    const unknownLocal = [];
    const contributors = [];
    for (const [name, bytes] of Object.entries(options.parts ?? {})) {
        if (bytes > 0)
            contributors.push({ url: name, kind: "document", bytes });
    }
    if (contributors.length === 0) {
        contributors.push({ url: "document", kind: "document", bytes: documentBytes });
    }
    if (manifestBytes > 0) {
        contributors.push({ url: "responsive image variants (typical)", kind: "manifest", bytes: manifestBytes });
    }
    for (const url of urls) {
        if (isExternalUrl(url)) {
            externalRequests += 1;
            contributors.push({ url, kind: "external", bytes: null });
            continue;
        }
        const localPath = normaliseLocalPath(url);
        if (manifestPaths.has(localPath))
            continue; // typical variant already counted
        const size = assetSizes[localPath] ?? assetSizes[url];
        if (size === undefined) {
            unknownLocal.push(url);
            contributors.push({ url, kind: "local", bytes: null });
        }
        else {
            localBytes += size;
            contributors.push({ url, kind: "local", bytes: size });
        }
    }
    contributors.sort((a, b) => (b.bytes ?? -1) - (a.bytes ?? -1));
    return {
        documentBytes,
        localBytes,
        manifestBytes,
        totalBytes: documentBytes + localBytes + manifestBytes,
        totalRequests: urls.length,
        externalRequests,
        unknownLocal,
        contributors,
    };
}
/** "images/hero.jpg 4,200,000 bytes, runtime 12,000 bytes, ..." (largest first). */
export function largestWeightContributors(weight, count = 4) {
    return weight.contributors
        .filter((c) => c.bytes !== null && c.bytes > 0)
        .slice(0, count)
        .map((c) => `${c.url} ${c.bytes.toLocaleString("en-US")} bytes`)
        .join(", ");
}
//# sourceMappingURL=budget.js.map