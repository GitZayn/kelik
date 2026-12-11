export function emptyManifest() {
    return { version: 1, assets: {} };
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isNonNegNumber(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
function parseVariant(value) {
    if (!isRecord(value))
        return null;
    if (typeof value.src !== "string" || value.src.length === 0)
        return null;
    if (!isNonNegNumber(value.width) || !isNonNegNumber(value.height) || !isNonNegNumber(value.bytes))
        return null;
    if (value.format !== "webp" && value.format !== "jpg" && value.format !== "png")
        return null;
    return {
        src: value.src,
        width: value.width,
        height: value.height,
        format: value.format,
        bytes: value.bytes,
    };
}
function parseEntry(key, value) {
    if (!isRecord(value))
        return null;
    if (typeof value.src !== "string" || value.src.length === 0)
        return null;
    if (!isNonNegNumber(value.width) || !isNonNegNumber(value.height) || !isNonNegNumber(value.bytes))
        return null;
    if (!Array.isArray(value.variants))
        return null;
    const variants = [];
    for (const v of value.variants) {
        const parsed = parseVariant(v);
        if (!parsed)
            return null;
        variants.push(parsed);
    }
    void key;
    return { src: value.src, width: value.width, height: value.height, bytes: value.bytes, variants };
}
export function parseManifest(json) {
    let data;
    try {
        data = JSON.parse(json);
    }
    catch {
        return null;
    }
    if (!isRecord(data))
        return null;
    if (data.version !== 1)
        return null;
    if (!isRecord(data.assets))
        return null;
    const assets = {};
    for (const [key, value] of Object.entries(data.assets)) {
        const entry = parseEntry(key, value);
        if (!entry)
            return null;
        assets[key] = entry;
    }
    return { version: 1, assets };
}
/** Typical variant bytes for one entry: width closest to but not exceeding 960, else smallest. */
export function typicalBytesFor(entry) {
    if (entry.variants.length === 0)
        return entry.bytes;
    const sorted = [...entry.variants].sort((a, b) => a.width - b.width);
    let best = null;
    for (const v of sorted) {
        if (v.width <= 960)
            best = v;
    }
    if (best)
        return best.bytes;
    return sorted[0].bytes;
}
export function manifestBytesFor(manifest, srcs) {
    let total = 0;
    for (const src of srcs) {
        const entry = manifest.assets[src];
        if (!entry)
            continue;
        total += typicalBytesFor(entry);
    }
    return total;
}
export function srcsetFor(entry) {
    if (entry.variants.length === 0)
        return "";
    const byWidth = new Map();
    for (const v of entry.variants) {
        const existing = byWidth.get(v.width);
        if (!existing) {
            byWidth.set(v.width, v);
        }
        else if (v.format === "webp" && existing.format !== "webp") {
            byWidth.set(v.width, v);
        }
    }
    return [...byWidth.values()]
        .sort((a, b) => a.width - b.width)
        .map((v) => `${v.src} ${v.width}w`)
        .join(", ");
}
export function pickVariant(entry, neededWidth) {
    if (entry.variants.length === 0)
        return null;
    const sorted = [...entry.variants].sort((a, b) => a.width - b.width);
    for (const v of sorted) {
        if (v.width >= neededWidth)
            return v;
    }
    return sorted[sorted.length - 1];
}
//# sourceMappingURL=manifest.js.map