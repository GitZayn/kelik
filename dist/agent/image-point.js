/**
 * Point-at-image (Zain, 2026-12-15): user attaches an image and
 * says "jahan pr red color hai uder mouse point karo" — Kelik
 * finds the red region, moves its visible cursor onto it in the
 * chat image, and the screenshot shows the cursor on the target.
 *
 * Routes, in order:
 *  1. Colour detection on the pixels (exact, offline, free):
 *     PNG decoded here; JPEG/WebP colour points are computed in
 *     the chat page canvas and sent with the image.
 *  2. Vision model fallback for non-colour targets ("point to
 *     the dog"): asks for normalized coordinates as JSON.
 *  3. Honest failure — never a fake point.
 */
import { inflateSync } from "node:zlib";
export const COLOUR_WORDS = {
    red: ["red", "lal", "laal"],
    green: ["green", "hara", "sabz"],
    blue: ["blue", "neela", "nila"],
    yellow: ["yellow", "peela", "pila"],
    orange: ["orange", "narangi"],
    purple: ["purple", "jamni", "baingani"],
    pink: ["pink", "gulabi"],
    black: ["black", "kala", "kaala"],
    white: ["white", "safed"],
};
/** "point to the red…" / "jahan red color hai uder mouse point karo" */
export function parsePointRequest(text) {
    const t = ` ${String(text || "").toLowerCase()} `;
    const wantsPoint = /\b(point|mouse|cursor|ishara|ishaara|uder|udhar|wahan|where is|kahan hai|dikhao|show me where)\b/.test(t);
    if (!wantsPoint)
        return null;
    for (const [colour, words] of Object.entries(COLOUR_WORDS)) {
        if (words.some((w) => new RegExp(`\\b${w}\\b`).test(t)))
            return { colour };
    }
    return /\b(point|mouse|cursor|ishara|ishaara)\b/.test(t) ? { colour: null } : null;
}
function isColour(r, g, b, colour) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    switch (colour) {
        case "red": return r > 110 && r > g * 1.55 && r > b * 1.55;
        case "green": return g > 90 && g > r * 1.4 && g > b * 1.25;
        case "blue": return b > 90 && b > r * 1.45 && b > g * 1.2;
        case "yellow": return r > 150 && g > 140 && b < r * 0.62 && b < g * 0.62;
        case "orange": return r > 170 && g > 70 && g < 180 && b < 90 && r > g * 1.35;
        case "purple": return r > 70 && b > 90 && g < r * 0.75 && g < b * 0.75;
        case "pink": return r > 180 && g > 90 && g < 190 && b > 120 && r > g * 1.25;
        case "black": return mx < 45;
        case "white": return mn > 225;
        default: return false;
    }
}
/**
 * Find the largest blob of `colour` in RGBA pixels and return
 * its centroid (normalized). Null when nothing matches.
 */
export function detectColourPoint(rgba, width, height, colour) {
    if (!width || !height || rgba.length < width * height * 4)
        return null;
    // Downsample to at most 512 wide for the blob search.
    const step = Math.max(1, Math.floor(width / 512));
    const w = Math.ceil(width / step), h = Math.ceil(height / step);
    const mask = new Uint8Array(w * h);
    let matched = 0;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const i = ((y * step) * width + x * step) * 4;
            if (rgba[i + 3] > 40 && isColour(rgba[i], rgba[i + 1], rgba[i + 2], colour)) {
                mask[y * w + x] = 1;
                matched++;
            }
        }
    if (!matched)
        return null;
    // Largest connected blob (BFS), centroid of that blob only —
    // a red button plus red text elsewhere points at the button.
    const seen = new Uint8Array(w * h);
    let best = null;
    const stack = [];
    for (let s = 0; s < w * h; s++) {
        if (!mask[s] || seen[s])
            continue;
        let n = 0, sx = 0, sy = 0;
        stack.length = 0;
        stack.push(s);
        seen[s] = 1;
        while (stack.length) {
            const p = stack.pop();
            const px = p % w, py = (p / w) | 0;
            n++;
            sx += px;
            sy += py;
            for (const q of [p - 1, p + 1, p - w, p + w]) {
                if (q < 0 || q >= w * h || seen[q] || !mask[q])
                    continue;
                if (Math.abs((q % w) - px) > 1)
                    continue;
                seen[q] = 1;
                stack.push(q);
            }
        }
        if (!best || n > best.n)
            best = { n, sx, sy };
    }
    if (!best)
        return null;
    return {
        x: Math.min(1, Math.max(0, ((best.sx / best.n) * step + step / 2) / width)),
        y: Math.min(1, Math.max(0, ((best.sy / best.n) * step + step / 2) / height)),
        colour, coverage: matched / (w * h), route: "colour",
    };
}
/** Minimal PNG decoder (8/16-bit, non-interlaced) — no new deps. */
export function decodePng(buf) {
    try {
        if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47)
            return null;
        let off = 8, width = 0, height = 0, depth = 8, type = 6, interlace = 0;
        const idat = [];
        let palette = null;
        while (off + 8 <= buf.length) {
            const len = buf.readUInt32BE(off), kind = buf.toString("ascii", off + 4, off + 8);
            const data = buf.subarray(off + 8, off + 8 + len);
            if (kind === "IHDR") {
                width = data.readUInt32BE(0);
                height = data.readUInt32BE(4);
                depth = data[8];
                type = data[9];
                interlace = data[12];
            }
            else if (kind === "PLTE")
                palette = Buffer.from(data);
            else if (kind === "IDAT")
                idat.push(Buffer.from(data));
            else if (kind === "IEND")
                break;
            off += 12 + len;
        }
        if (!width || !height || interlace || (depth !== 8 && depth !== 16))
            return null;
        const channels = type === 6 ? 4 : type === 2 ? 3 : type === 4 ? 2 : 1;
        const bpp = channels * (depth / 8);
        const rowBytes = width * bpp;
        const raw = inflateSync(Buffer.concat(idat));
        if (raw.length < height * (rowBytes + 1))
            return null;
        const rows = Buffer.alloc(height * rowBytes);
        for (let y = 0; y < height; y++) {
            const filter = raw[y * (rowBytes + 1)];
            const src = raw.subarray(y * (rowBytes + 1) + 1, (y + 1) * (rowBytes + 1));
            const dst = rows.subarray(y * rowBytes, (y + 1) * rowBytes);
            const prev = y ? rows.subarray((y - 1) * rowBytes, y * rowBytes) : null;
            for (let i = 0; i < rowBytes; i++) {
                const a = i >= bpp ? dst[i - bpp] : 0, b = prev ? prev[i] : 0;
                const c = prev && i >= bpp ? prev[i - bpp] : 0;
                let v = src[i];
                if (filter === 1)
                    v += a;
                else if (filter === 2)
                    v += b;
                else if (filter === 3)
                    v += (a + b) >> 1;
                else if (filter === 4) {
                    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
                    v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
                }
                else if (filter !== 0)
                    return null;
                dst[i] = v & 0xff;
            }
        }
        const rgba = Buffer.alloc(width * height * 4);
        const px = (i, ch) => rows[i * bpp + ch * (depth / 8)];
        for (let i = 0; i < width * height; i++) {
            const o = i * 4;
            if (type === 6) {
                rgba[o] = px(i, 0);
                rgba[o + 1] = px(i, 1);
                rgba[o + 2] = px(i, 2);
                rgba[o + 3] = px(i, 3);
            }
            else if (type === 2) {
                rgba[o] = px(i, 0);
                rgba[o + 1] = px(i, 1);
                rgba[o + 2] = px(i, 2);
                rgba[o + 3] = 255;
            }
            else if (type === 4) {
                rgba[o] = rgba[o + 1] = rgba[o + 2] = px(i, 0);
                rgba[o + 3] = px(i, 1);
            }
            else if (type === 3 && palette) {
                const p = px(i, 0) * 3;
                rgba[o] = palette[p] || 0;
                rgba[o + 1] = palette[p + 1] || 0;
                rgba[o + 2] = palette[p + 2] || 0;
                rgba[o + 3] = 255;
            }
            else {
                rgba[o] = rgba[o + 1] = rgba[o + 2] = px(i, 0);
                rgba[o + 3] = 255;
            }
        }
        return { rgba, width, height };
    }
    catch {
        return null;
    }
}
/** Colour point straight from image bytes (PNG), else null. */
export function colourPointInImage(image, colour) {
    if (image.mimeType !== "image/png")
        return null;
    const decoded = decodePng(Buffer.from(image.base64, "base64"));
    return decoded ? detectColourPoint(decoded.rgba, decoded.width, decoded.height, colour) : null;
}
/** Validate a colour point computed in the chat page canvas. */
export function clientColourPoint(raw, colour) {
    const p = (raw ?? {});
    const x = Number(p.x), y = Number(p.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1)
        return null;
    return { x, y, colour, route: "colour" };
}
/** Parse {"x":0.5,"y":0.5} from a vision model reply. */
export function parseVisionPoint(text) {
    const m = String(text || "").match(/\{[^{}]*"x"\s*:\s*([\d.]+)[^{}]*"y"\s*:\s*([\d.]+)[^{}]*\}/);
    if (!m)
        return null;
    let x = Number(m[1]), y = Number(m[2]);
    if (x > 1 && x <= 1000)
        x /= 1000;
    if (y > 1 && y <= 1000)
        y /= 1000;
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1))
        return null;
    return { x, y, colour: "", route: "vision" };
}
export const POINT_VISION_QUESTION = (ask) => `The user asks: "${ask.slice(0, 300)}". Find the exact spot in this image they want pointed at. ` +
    `Reply with ONLY JSON {"x":0.0,"y":0.0} using normalized coordinates (0=left/top, 1=right/bottom) of the centre of that spot. ` +
    `If it is not in the image, reply {"x":-1,"y":-1}.`;
//# sourceMappingURL=image-point.js.map