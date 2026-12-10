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
        const encoded = family.replace(/\s+/g, "+");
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
        const lines = [
            "@font-face {",
            `  font-family: "${def.family}";`,
            `  src: url("${def.source}")${formatPart};`,
            `  font-display: ${def.display ?? "swap"};`,
        ];
        if (def.weight)
            lines.push(`  font-weight: ${def.weight};`);
        if (def.style)
            lines.push(`  font-style: ${def.style};`);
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
    if (!def.source || def.source.trim().length === 0)
        return "font source must not be empty";
    if (isGoogleFont(def.source)) {
        const { family, weights } = parseGoogleSource(def.source);
        if (family.length === 0)
            return "google font source must name a family, e.g. google:Inter";
        for (const w of weights) {
            if (w < 100 || w > 900)
                return `google font weight ${w} is outside 100-900`;
        }
    }
    else if (!formatFor(def.source)) {
        return "local font source must end in .woff2, .woff, .ttf or .otf";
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