/**
 * Kelik Studio — theme style variations (parity depth).
 * Pure and browser-safe.
 *
 * A variation is a named, partial override of the global
 * styles (colours, fonts, button, spacing, heading sizes) that
 * sits on top of whatever theme is active — the owner can try
 * "Midnight" or "Warm paper" without changing theme, layout or
 * content, and revert by clearing the variation. Identity
 * (site title/logo) is never part of a variation: a look must
 * not rename the site.
 *
 * Applying a variation produces ordinary GlobalStyles, so the
 * existing apply-to-source path, contrast warnings and publish
 * proofs all judge the result exactly as a manual customizer
 * edit. This module never writes source itself.
 */
import { validateGlobalStyles, globalStylesContrastWarnings, } from "./global-styles.js";
const clone = (value) => JSON.parse(JSON.stringify(value));
/**
 * Built-in variations. Colours are chosen to pass the same
 * WCAG AA pairs the customizer warns about (checked in tests).
 */
export const BUILT_IN_VARIATIONS = [
    {
        id: "midnight",
        name: "Midnight",
        description: "Dark background, pale text, amber accents.",
        themeId: "",
        builtIn: true,
        overrides: {
            colours: {
                brand: "#F59E0B", accent: "#FBBF24", background: "#0F172A",
                ink: "#F1F5F9", surface: "#1E293B", muted: "#CBD5E1", onBrand: "#111827",
            },
            button: { background: "#F59E0B", colour: "#111827", radius: "999px" },
        },
    },
    {
        id: "warm-paper",
        name: "Warm paper",
        description: "Cream background, serif headings, terracotta brand.",
        themeId: "",
        builtIn: true,
        overrides: {
            colours: {
                brand: "#9A3412", accent: "#B45309", background: "#FFFBEB",
                ink: "#292524", surface: "#FEF3C7", muted: "#57534E", onBrand: "#FFFFFF",
            },
            fonts: { heading: "Georgia", body: "Georgia" },
            button: { background: "#9A3412", colour: "#FFFFFF", radius: "8px" },
        },
    },
    {
        id: "forest",
        name: "Forest",
        description: "Deep green brand on a soft green-grey background.",
        themeId: "",
        builtIn: true,
        overrides: {
            colours: {
                brand: "#14532D", accent: "#166534", background: "#F7FDF9",
                ink: "#1A2E1F", surface: "#E7F5EC", muted: "#3F5A48", onBrand: "#FFFFFF",
            },
            button: { background: "#14532D", colour: "#FFFFFF", radius: "12px" },
        },
    },
    {
        id: "mono",
        name: "Mono",
        description: "Black, white and grey only — type does the work.",
        themeId: "",
        builtIn: true,
        overrides: {
            colours: {
                brand: "#111827", accent: "#374151", background: "#FFFFFF",
                ink: "#111827", surface: "#F3F4F6", muted: "#4B5563", onBrand: "#FFFFFF",
            },
            headingWeight: "800",
            button: { background: "#111827", colour: "#FFFFFF", radius: "4px" },
        },
    },
    {
        id: "roomy",
        name: "Roomy",
        description: "Same colours, larger text and more breathing space.",
        themeId: "",
        builtIn: true,
        overrides: {
            baseSize: "19px",
            headingSizes: { h1: "52px", h2: "38px", h3: "26px" },
            spacing: { containerWidth: "960px", sectionPadding: "96px 24px" },
        },
    },
];
/** Variations offered for a theme: its own plus the any-theme set. */
export function variationsForTheme(themeId, custom = []) {
    const all = [...BUILT_IN_VARIATIONS, ...custom];
    const seen = new Set();
    return all.filter((v) => {
        if (v.themeId !== "" && v.themeId !== themeId)
            return false;
        if (seen.has(v.id))
            return false;
        seen.add(v.id);
        return true;
    });
}
function mergeOverrides(base, overrides) {
    const out = clone(base);
    if (overrides.colours)
        Object.assign(out.colours, overrides.colours);
    if (overrides.fonts)
        Object.assign(out.fonts, overrides.fonts);
    if (overrides.baseSize !== undefined)
        out.baseSize = overrides.baseSize;
    if (overrides.headingSizes)
        Object.assign(out.headingSizes, overrides.headingSizes);
    if (overrides.headingWeight !== undefined)
        out.headingWeight = overrides.headingWeight;
    if (overrides.button)
        Object.assign(out.button, overrides.button);
    if (overrides.spacing)
        Object.assign(out.spacing, overrides.spacing);
    // Identity is the site's, never the variation's.
    out.identity = clone(base.identity);
    return out;
}
/** Problems with a variation definition itself (before applying). */
export function validateVariation(variation) {
    const problems = [];
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(variation.id))
        problems.push("The variation id must be lowercase letters, numbers and dashes.");
    if (variation.name.trim() === "")
        problems.push("Give the variation a name.");
    if (variation.name.length > 60)
        problems.push("The variation name is over 60 characters.");
    const o = variation.overrides;
    if ("identity" in o)
        problems.push("A variation cannot change the site title or logo — that is identity, not style.");
    const hasOverride = Object.values(variation.overrides).some((v) => v !== undefined && (typeof v !== "object" || Object.keys(v).length > 0));
    if (!hasOverride)
        problems.push("This variation changes nothing — set at least one colour, font or size.");
    return problems;
}
const LABELS = {
    "colours.brand": "Brand colour",
    "colours.accent": "Accent colour",
    "colours.background": "Background colour",
    "colours.ink": "Text colour",
    "colours.surface": "Surface colour",
    "colours.muted": "Muted colour",
    "colours.onBrand": "Text-on-brand colour",
    "fonts.heading": "Heading font",
    "fonts.body": "Body font",
    baseSize: "Base text size",
    "headingSizes.h1": "H1 size",
    "headingSizes.h2": "H2 size",
    "headingSizes.h3": "H3 size",
    headingWeight: "Heading weight",
    "button.background": "Button background",
    "button.colour": "Button text colour",
    "button.radius": "Button radius",
    "button.padding": "Button padding",
    "spacing.containerWidth": "Content width",
    "spacing.sectionPadding": "Section padding",
};
function flatten(styles) {
    const out = {};
    for (const [section, value] of Object.entries(styles)) {
        if (section === "identity")
            continue;
        if (typeof value === "string")
            out[section] = value;
        else
            for (const [key, v] of Object.entries(value))
                out[`${section}.${key}`] = v;
    }
    return out;
}
/** Diff two style sets into plain-English change lines. */
export function styleChangeLines(before, after) {
    const a = flatten(before);
    const b = flatten(after);
    const lines = [];
    for (const key of Object.keys(LABELS)) {
        if (a[key] !== b[key])
            lines.push(`${LABELS[key]} ${a[key]} → ${b[key]}`);
    }
    return lines;
}
/**
 * Apply a variation over the current styles. Never mutates the
 * base; invalid results come back with problems, not applied
 * silently.
 */
export function applyThemeVariation(base, variation) {
    const definitionProblems = validateVariation(variation);
    const styles = mergeOverrides(base, variation.overrides);
    return {
        styles,
        problems: [...definitionProblems, ...validateGlobalStyles(styles)],
        warnings: globalStylesContrastWarnings(styles),
        changes: styleChangeLines(base, styles),
    };
}
/**
 * Capture the owner's current look as a reusable variation:
 * only fields that differ from `base` are stored, so the
 * variation stays a delta, not a frozen copy.
 */
export function variationFromStyles(input) {
    const overrides = {};
    const section = (key) => {
        const diff = {};
        for (const [field, value] of Object.entries(input.current[key])) {
            if (input.base[key][field] !== value)
                diff[field] = value;
        }
        if (Object.keys(diff).length > 0)
            overrides[key] = diff;
    };
    section("colours");
    section("fonts");
    section("headingSizes");
    section("button");
    section("spacing");
    if (input.current.baseSize !== input.base.baseSize)
        overrides.baseSize = input.current.baseSize;
    if (input.current.headingWeight !== input.base.headingWeight)
        overrides.headingWeight = input.current.headingWeight;
    const variation = {
        id: input.id.trim().toLowerCase(),
        name: input.name.trim(),
        description: (input.description ?? "").trim(),
        themeId: input.themeId ?? "",
        overrides,
        builtIn: false,
    };
    const problems = validateVariation(variation);
    if (problems.length > 0)
        throw new Error(problems.join(" "));
    return variation;
}
/** Tolerant read of persisted custom variations. */
export function parseThemeVariations(value) {
    if (!Array.isArray(value))
        return [];
    const out = [];
    const seen = new Set(BUILT_IN_VARIATIONS.map((v) => v.id));
    for (const row of value) {
        if (row === null || typeof row !== "object" || Array.isArray(row))
            continue;
        const r = row;
        if (typeof r.id !== "string" || typeof r.name !== "string")
            continue;
        if (seen.has(r.id))
            continue;
        const overrides = r.overrides !== null && typeof r.overrides === "object" && !Array.isArray(r.overrides)
            ? r.overrides
            : {};
        const variation = {
            id: r.id,
            name: r.name,
            description: typeof r.description === "string" ? r.description : "",
            themeId: typeof r.themeId === "string" ? r.themeId : "",
            overrides,
            builtIn: false,
        };
        if (validateVariation(variation).length === 0) {
            seen.add(r.id);
            out.push(variation);
        }
    }
    return out;
}
//# sourceMappingURL=theme-variations.js.map