import { escapeCssString, isAllowedUrl } from "../safety.js";
const GOOGLE_PREFIX = "google:";
const LOCAL_FORMATS = {
    woff2: "woff2",
    woff: "woff",
    ttf: "truetype",
    otf: "opentype",
};
export function isGoogleFont(source) {
    return source.startsWith(GOOGLE_PREFIX);
}
function parseGoogleSource(source) {
    const rest = source.slice(GOOGLE_PREFIX.length);
    const colon = rest.lastIndexOf(":");
    if (colon > 0) {
        const maybeWeights = rest.slice(colon + 1);
        if (/^[\d,\s]+$/.test(maybeWeights)) {
            const weights = maybeWeights
                .split(",")
                .map((w) => Number.parseInt(w.trim(), 10))
                .filter((w) => Number.isFinite(w));
            return { family: rest.slice(0, colon).trim(), weights };
        }
    }
    return { family: rest.trim(), weights: [] };
}
export function googleFontsUrl(defs) {
    const google = defs.filter((d) => isGoogleFont(d.source));
    if (google.length === 0)
        return null;
    const families = google
        .map((d) => {
        const { family, weights } = parseGoogleSource(d.source);
        // Percent-encode every word: an unencoded "&" or "#" in a
        // family name would inject extra css2 query parameters.
        const encoded = family.split(/\s+/).filter(Boolean).map(encodeURIComponent).join("+");
        if (weights.length === 0)
            return { family, param: `family=${encoded}` };
        const sorted = [...new Set(weights)].sort((a, b) => a - b);
        return { family, param: `family=${encoded}:wght@${sorted.join(";")}` };
    })
        .sort((a, b) => a.family.localeCompare(b.family));
    return `https://fonts.googleapis.com/css2?${families.map((f) => f.param).join("&")}&display=swap`;
}
function formatFor(source) {
    const clean = source.split("?")[0].split("#")[0];
    const dot = clean.lastIndexOf(".");
    if (dot < 0)
        return null;
    return LOCAL_FORMATS[clean.slice(dot + 1).toLowerCase()] ?? null;
}
export function fontFaceCss(defs) {
    const rules = [];
    for (const def of defs) {
        if (isGoogleFont(def.source))
            continue;
        const format = formatFor(def.source);
        const formatPart = format ? ` format("${format}")` : "";
        // Every interpolated value is escaped or allowlisted: this
        // CSS lands inside a <style> element, where a raw "</style>"
        // in a family/source/display value would break out into
        // markup (HTML raw-text parsing ignores CSS quoting).
        const display = ["auto", "block", "swap", "fallback", "optional"].includes((def.display ?? "swap").trim().toLowerCase())
            ? (def.display ?? "swap").trim().toLowerCase()
            : "swap";
        const lines = [
            "@font-face {",
            `  font-family: "${escapeCssString(def.family)}";`,
            `  src: url("${escapeCssString(def.source)}")${formatPart};`,
            `  font-display: ${display};`,
        ];
        if (def.weight && /^(variable|[1-9]00)$/.test(def.weight.trim())) {
            lines.push(`  font-weight: ${def.weight.trim() === "variable" ? "100 900" : def.weight.trim()};`);
        }
        if (def.style && ["normal", "italic", "oblique"].includes(def.style.trim().toLowerCase())) {
            lines.push(`  font-style: ${def.style.trim().toLowerCase()};`);
        }
        lines.push("}");
        rules.push(lines.join("\n"));
    }
    return rules.join("\n");
}
export function fontPreloads(defs) {
    const locals = defs.filter((d) => !isGoogleFont(d.source)).map((d) => d.source);
    const rank = (p) => (p.toLowerCase().endsWith(".woff2") ? 0 : 1);
    return locals
        .map((p, i) => ({ p, i }))
        .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
        .map((x) => x.p);
}
export function validateFontDef(def) {
    if (!def.family || def.family.trim().length === 0)
        return "font family must not be empty";
    if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(def.family.trim())) {
        return `font family "${def.family}" must be a plain family name such as "Inter" or "Playfair Display" (letters, digits, spaces, hyphens)`;
    }
    if (!def.source || def.source.trim().length === 0)
        return "font source must not be empty";
    if (isGoogleFont(def.source)) {
        const { family, weights } = parseGoogleSource(def.source);
        if (family.length === 0)
            return "google font source must name a family, e.g. google:Inter";
        if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(family)) {
            return `google font family "${family}" must be a plain family name such as "Inter" (letters, digits, spaces, hyphens)`;
        }
        for (const w of weights) {
            if (w < 100 || w > 900)
                return `google font weight ${w} is outside 100-900`;
        }
    }
    else {
        if (!formatFor(def.source)) {
            return "local font source must end in .woff2, .woff, .ttf or .otf";
        }
        if (/[\s"'<>\\\u0000-\u001f\u007f]/.test(def.source) || !isAllowedUrl(def.source)) {
            return `font source "${def.source}" must be a plain font path or https URL (no quotes, spaces, markup or protocol-relative host)`;
        }
    }
    if (def.display !== undefined && !["auto", "block", "swap", "fallback", "optional"].includes(def.display.trim().toLowerCase())) {
        return `font DISPLAY must be swap, block, fallback, optional or auto, got "${def.display}"`;
    }
    if (def.style !== undefined && !["normal", "italic", "oblique"].includes(def.style.trim().toLowerCase())) {
        return `font STYLE must be normal, italic or oblique, got "${def.style}"`;
    }
    if (def.weight !== undefined && def.weight !== "variable") {
        const n = Number(def.weight);
        if (!Number.isInteger(n) || n < 100 || n > 900) {
            return `font weight must be a number 100-900 or "variable", got "${def.weight}"`;
        }
    }
    return null;
}
//# sourceMappingURL=fonts.js.map