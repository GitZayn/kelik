/**
 * Engine generation (spec 3.6): brief → complete Kelik project.
 *
 * Pure and deterministic: the same brief always produces a
 * byte-identical project (no timestamps, no randomness, sorted
 * JSON). No LLM runs inside the engine — generation is the
 * industry pack's templates + rules over the brief. An AI agent's
 * job is to write a good brief and drive the loop
 * (generate → repair → qa → deploy); the compiler stays the
 * deterministic core.
 *
 * Honesty rule: prices and facts come only from the brief.
 * Missing data becomes a TODO entry and honest placeholder copy
 * ("Ask for a quote"), never an invented claim.
 */
import { contrastRatio } from "../proof.js";
import { slugifyName, stableJson, validateBrief, } from "./brief.js";
import { getPack, PACK_IDS } from "./packs.js";
import { designForBrief } from "./design.js";
import { cleanAbsoluteUrl } from "../urls.js";
/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */
/** Quote a string for Kelik source. */
function q(value) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
}
function escXml(value) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}
function digits(value) {
    return value.replace(/[^0-9]/g, "");
}
/** tel: href — keep a leading + when the brief provides one. */
function telHref(phone) {
    const trimmed = phone.trim();
    return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits(trimmed)}`;
}
/** wa.me needs a country code; a leading 0 is read as UK (44). */
function whatsappHref(whatsapp, todos) {
    let d = digits(whatsapp);
    if (d.startsWith("0")) {
        d = `44${d.slice(1)}`;
        if (!todos.some((t) => t.id === "whatsapp-country-code")) {
            todos.push({
                id: "whatsapp-country-code",
                severity: "review",
                message: `WhatsApp number "${whatsapp}" had no country code; the wa.me link assumes UK (+44). Correct contact.whatsapp in the brief if that is wrong.`,
            });
        }
    }
    return `https://wa.me/${d}`;
}
function darken(hex, factor) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.round(((n >> 16) & 255) * factor);
    const g = Math.round(((n >> 8) & 255) * factor);
    const b = Math.round((n & 255) * factor);
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
/**
 * Resolve the palette from the brief, guaranteeing the text pairs
 * the generator emits pass WCAG AA contrast (4.5:1). A brand colour
 * that fails with white text is darkened deterministically and the
 * adjustment is reported as a TODO.
 */
export function resolvePalette(brief, todos, design) {
    // Owner brand colours win; otherwise the design plan's palette
    // (chosen for this industry) replaces the old single default.
    let brand = brief.brand?.primary ?? design?.palette.brand ?? "#0B57D0";
    let accent = brief.brand?.accent ?? design?.palette.accent ?? "#B45309";
    const secondary = brief.brand?.secondary ?? accent;
    const paper = brief.brand?.background ?? design?.palette.paper ?? "#FFFFFF";
    const light = brief.brand?.light ?? lighten(brief.brand?.secondary ?? brand, 0.94);
    const ink = brief.brand?.text ?? brief.brand?.ink ?? design?.palette.ink ?? "#14213D";
    let onBrand = "#FFFFFF";
    const whiteRatio = contrastRatio("#FFFFFF", brand) ?? 0;
    if (whiteRatio < 4.5) {
        const inkRatio = contrastRatio(ink, brand) ?? 0;
        if (inkRatio >= 4.5) {
            onBrand = ink;
        }
        else {
            const original = brand;
            for (let i = 0; i < 12 && (contrastRatio("#FFFFFF", brand) ?? 0) < 4.5; i += 1) {
                brand = darken(brand, 0.85);
            }
            todos.push({
                id: "brand-contrast",
                severity: "review",
                message: `Brand colour ${original} did not pass contrast with white text; generated buttons use ${brand}. Pick a darker brand.primary to keep your exact colour.`,
            });
        }
    }
    // The accent carries the primary CTA pill: if neither white nor
    // ink text passes on it, darken it (deterministically) until
    // white does, so the main button is never low-contrast.
    if (Math.max(contrastRatio("#FFFFFF", accent) ?? 0, contrastRatio(ink, accent) ?? 0) < 4.5) {
        for (let i = 0; i < 14 && (contrastRatio("#FFFFFF", accent) ?? 0) < 4.5; i += 1) {
            accent = darken(accent, 0.86);
        }
    }
    return {
        brand,
        secondary,
        accent,
        paper,
        light,
        ink,
        onBrand,
        onAccent: (contrastRatio("#FFFFFF", accent) ?? 0) >= (contrastRatio(ink, accent) ?? 0) ? "#FFFFFF" : ink,
        onSecondary: "#FFFFFF",
        secondaryButton: (() => { let b = secondary; for (let i = 0; i < 12 && (contrastRatio("#FFFFFF", b) ?? 0) < 4.5; i += 1)
            b = darken(b, 0.88); return b; })(),
        muted: "#475569",
        cardBorder: "#E2E8F0",
    };
}
/** Split items into COLUMNS rows of 2–4 (the language's column range). */
export function chunkColumns(items, maxPerRow = 3) {
    const rows = [];
    let rest = [...items];
    while (rest.length > maxPerRow + 1) {
        rows.push(rest.slice(0, maxPerRow));
        rest = rest.slice(maxPerRow);
    }
    if (rest.length === maxPerRow + 1) {
        rows.push(rest.slice(0, 2), rest.slice(2));
    }
    else if (rest.length > 0) {
        rows.push(rest);
    }
    return rows;
}
function indent(lines, level) {
    const pad = "    ".repeat(level);
    return lines.map((line) => (line === "" ? line : pad + line));
}
function block(keyword, arg, children) {
    const head = arg === null ? keyword : `${keyword} ${q(arg)}`;
    return [head, ...indent(children, 1), "END"];
}
/**
 * Every generated section carries the shared "section" class
 * (48px vertical padding, 32px on mobile — see stylesFile), so
 * generated pages get consistent section rhythm by construction
 * instead of relying on heading margins (spec 3.9 spacing audit).
 */
function sectionBlock(children, fx = [], extraProps = [], alt = false) {
    return block("SECTION", null, [`CLASS "${alt ? "section-alt" : "section"}"`, ...extraProps, ...fx, ...children]);
}
/** Darken a hex colour toward black by `amount` (0..1). */
function darkenBy(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const mix = (v) => Math.round(v * (1 - amount));
    const r = mix((n >> 16) & 255);
    const g = mix((n >> 8) & 255);
    const b = mix(n & 255);
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
/** Lighten a hex colour toward white by `amount` (0..1). */
function lighten(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const mix = (v) => Math.round(v + (255 - v) * amount);
    const r = mix((n >> 16) & 255);
    const g = mix((n >> 8) & 255);
    const b = mix(n & 255);
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
/** Read an optional string field from the plan (layout first). */
function designField(ctx, keys) {
    const layout = ctx.design.layout;
    const plan = ctx.design;
    for (const key of keys) {
        const value = layout[key] ?? plan[key];
        if (typeof value === "string" && value.trim() !== "")
            return value.toLowerCase();
    }
    return "";
}
function heroKind(ctx) {
    const raw = `${ctx.design.layout.hero} ${designField(ctx, ["heroStyle", "heroVariant", "heroLayout"])}`.toLowerCase();
    if (/magazine|offset|asym|collage|overlap/.test(raw))
        return "magazine";
    // Centred classic is its OWN layout (Zain 2026-12-18: editorial
    // rendered centred, so every site looked like one template).
    if (/centred|centered|classic/.test(raw))
        return "centred";
    if (/editorial|serif|minimal/.test(raw))
        return "editorial";
    if (/full|bleed|immersive|cinematic|image|dark|banner/.test(raw))
        return "fullbleed";
    if (/split|side|stats|photo/.test(raw))
        return "split";
    // Unknown hero value: tone decides, never a bare template.
    if (ctx.design.tone === "premium" || ctx.design.tone === "calm")
        return "editorial";
    if (ctx.design.tone === "bold")
        return "fullbleed";
    return "split";
}
function cardKind(ctx) {
    const shape = designField(ctx, ["shape", "shapeLanguage"]);
    if (/sharp/.test(shape))
        return "edge";
    if (/pill/.test(shape))
        return "pop";
    if (/editorial/.test(shape))
        return "line";
    if (/soft|arch/.test(shape))
        return "soft";
    const raw = designField(ctx, ["cardStyle", "cards", "cardVariant"]);
    if (/edge|sharp|bold|block/.test(raw))
        return "edge";
    if (/soft|calm|elegant|serif/.test(raw))
        return "soft";
    if (/pop|playful|rounded|friendly/.test(raw))
        return "pop";
    if (/line|minimal|flat|outline|plain/.test(raw))
        return "line";
    switch (ctx.design.tone) {
        case "bold": return "edge";
        case "premium":
        case "calm": return "soft";
        case "playful":
        case "friendly": return "pop";
        default: return "line";
    }
}
function bandKind(ctx) {
    const raw = designField(ctx, ["sectionStyle", "bandStyle", "sections", "sectionVariant"]);
    if (/gradient|wash/.test(raw))
        return "gradient";
    if (/line|plain|border|minimal/.test(raw))
        return "line";
    if (/tint|mist|soft|alt/.test(raw))
        return "tint";
    if (ctx.design.tone === "premium" || ctx.design.tone === "calm")
        return "gradient";
    if (ctx.design.tone === "professional")
        return "line";
    return "tint";
}
function reviewKind(ctx) {
    const raw = designField(ctx, ["testimonialStyle", "reviewStyle", "testimonials", "reviews"]);
    if (/quote|editorial|serif|cent/.test(raw))
        return "quote";
    if (/dark|bold/.test(raw))
        return "dark";
    if (/card|grid/.test(raw))
        return "card";
    if (ctx.design.tone === "premium" || ctx.design.tone === "calm")
        return "quote";
    if (heroKind(ctx) === "editorial")
        return "quote";
    if (ctx.design.tone === "bold" || heroKind(ctx) === "fullbleed")
        return "dark";
    return "card";
}
function motionKind(ctx) {
    const raw = designField(ctx, ["motion", "animation", "animations", "motionStyle"]);
    if (/none|reduced|static|off/.test(raw))
        return "none";
    if (/lively|playful|bold|rich/.test(raw))
        return "lively";
    if (ctx.design.tone === "playful" || ctx.design.tone === "bold")
        return "lively";
    return "subtle";
}
/** Dark surface that white text passes AA on, derived from ink. */
function darkSurface(ctx) {
    let surface = darkenBy(ctx.palette.ink, 0.15);
    for (let i = 0; i < 14 && (contrastRatio("#FFFFFF", surface) ?? 0) < 7; i += 1) {
        surface = darkenBy(surface, 0.18);
    }
    return surface;
}
/** Adjust a colour until it passes AA as text on `bg`. */
function textOn(colour, bg) {
    let out = colour;
    const bgIsLight = (contrastRatio("#000000", bg) ?? 0) >= (contrastRatio("#FFFFFF", bg) ?? 0);
    for (let i = 0; i < 16 && (contrastRatio(out, bg) ?? 0) < 4.5; i += 1) {
        out = bgIsLight ? darkenBy(out, 0.16) : lighten(out, 0.16);
    }
    return out;
}
/** Light band background that body ink passes AA on. */
function bandBackground(ctx) {
    const { palette } = ctx;
    if (bandKind(ctx) === "gradient") {
        let a = lighten(palette.brand, 0.92);
        let b = lighten(palette.accent, 0.92);
        for (let i = 0; i < 10 && ((contrastRatio(palette.ink, a) ?? 0) < 4.5 || (contrastRatio(palette.ink, b) ?? 0) < 4.5); i += 1) {
            a = lighten(a, 0.3);
            b = lighten(b, 0.3);
        }
        return `linear-gradient(135deg, ${a}, ${b})`;
    }
    let bg = palette.light;
    for (let i = 0; i < 10 && (contrastRatio(palette.ink, bg) ?? 0) < 4.5; i += 1)
        bg = lighten(bg, 0.3);
    return bg;
}
/** Named section composition from the plan (offer-first, …). */
function composition(ctx) {
    return designField(ctx, ["composition", "sectionComposition"]);
}
function hexToRgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
/** Photography treatment from the plan, when it carries one. */
function imageryTreatment(ctx) {
    const imagery = ctx.design.imagery;
    if (imagery && typeof imagery === "object") {
        const treatment = imagery.treatment;
        if (typeof treatment === "string")
            return treatment.toLowerCase();
    }
    return designField(ctx, ["imageryTreatment", "photoTreatment"]);
}
/** Photo corner shape: arch-crop plans get the arched frame. */
function photoRadius(ctx) {
    const shape = designField(ctx, ["shape", "shapeLanguage"]);
    if (/arch/.test(shape) || /arch/.test(imageryTreatment(ctx))) {
        return `999px 999px ${ctx.design.layout.cardRadius} ${ctx.design.layout.cardRadius}`;
    }
    if (/sharp/.test(shape))
        return "4px";
    return ctx.design.layout.cardRadius;
}
/** Solid ghost-button surface on dark heroes (white text AA). */
function ghostOnDark(ctx) {
    let bg = lighten(darkSurface(ctx), 0.22);
    for (let i = 0; i < 12 && (contrastRatio("#FFFFFF", bg) ?? 0) < 4.5; i += 1)
        bg = darkenBy(bg, 0.14);
    return bg;
}
/** Eyebrow/kicker colour that passes AA on its surface. */
function eyebrowColour(ctx, dark) {
    return dark
        ? textOn(ctx.palette.accent, darkSurface(ctx))
        : textOn(ctx.palette.brand, ctx.palette.paper);
}
/**
 * Spec 3.11 Effects lines, chosen by hero variant: split heroes get
 * particles + a contrast-checked light gradient, full-bleed image
 * heroes get parallax over the photo (no gradient — it would sit
 * unseen behind BACKGROUNDIMAGE, KL3107), editorial/magazine heroes
 * stay clean. Brief effects always win over the design default.
 * Reduced-motion and no-JS visitors get the fully visible page.
 */
function fxLines(ctx, kind) {
    const effects = ctx.brief.effects ?? {};
    const motion = motionKind(ctx);
    const stagger = motion === "lively" ? "110" : "70";
    const revealOn = effects.reveal ?? (motion !== "none");
    const lines = [];
    if (kind !== "hero") {
        if (revealOn)
            lines.push(`EFFECT REVEAL STAGGER "${stagger}"`);
        return lines;
    }
    const hero = heroKind(ctx);
    const dark = hero === "fullbleed" || Boolean(ctx.brief.features?.videoHero);
    const hasPhoto = (ctx.brief.photos ?? []).length > 0;
    const particlesDefault = hero === "split" || hero === "fullbleed" || Boolean(ctx.brief.features?.videoHero)
        ? { count: hero === "fullbleed" ? 36 : 50, linked: hero === "split" }
        : false;
    const particles = effects.particles ?? particlesDefault;
    if (particles) {
        const opts = typeof particles === "object" ? particles : {};
        const parts = ["EFFECT PARTICLES"];
        parts.push(`COUNT "${opts.count ?? 50}"`);
        parts.push(`COLOR ${q(opts.color ?? (dark ? textOn(ctx.palette.accent, darkSurface(ctx)) : ctx.palette.brand))}`);
        if (opts.speed)
            parts.push(`SPEED ${opts.speed}`);
        if (opts.linked)
            parts.push("LINKED");
        lines.push(parts.join(" "));
    }
    // A full-bleed photo hero paints BACKGROUNDIMAGE; a gradient
    // effect there is dead weight, so only photo-less dark heroes
    // (and light heroes) carry the gradient wash.
    const gradientOn = (effects.gradient ?? true) && !(hero === "fullbleed" && hasPhoto && !ctx.brief.features?.videoHero);
    if (gradientOn) {
        if (dark) {
            const from = darkSurface(ctx);
            let to = darkenBy(ctx.palette.brand, 0.35);
            for (let i = 0; i < 12 && (contrastRatio("#FFFFFF", to) ?? 0) < 4.5; i += 1)
                to = darkenBy(to, 0.18);
            lines.push(`EFFECT GRADIENT FROM ${q(from)} TO ${q(to)} ANGLE "135"`);
        }
        else {
            let from = lighten(ctx.palette.brand, hero === "editorial" ? 0.94 : 0.9);
            let to = lighten(ctx.palette.accent, hero === "editorial" ? 0.94 : 0.9);
            const inkLight = (contrastRatio(ctx.palette.ink, "#FFFFFF") ?? 21) < (contrastRatio(ctx.palette.ink, "#000000") ?? 21);
            for (let i = 0; i < 8 && ((contrastRatio(ctx.palette.ink, from) ?? 0) < 4.5 || (contrastRatio(ctx.palette.ink, to) ?? 0) < 4.5); i += 1) {
                from = inkLight ? darkenBy(from, 0.35) : lighten(from, 0.35);
                to = inkLight ? darkenBy(to, 0.35) : lighten(to, 0.35);
            }
            lines.push(`EFFECT GRADIENT FROM ${q(from)} TO ${q(to)} ANGLE "${hero === "magazine" ? "160" : "135"}"`);
        }
    }
    if (effects.parallax ?? (hero === "fullbleed" || hero === "split")) {
        lines.push(`EFFECT PARALLAX DEPTH "${hero === "fullbleed" ? "0.2" : "0.3"}"`);
    }
    if (revealOn) {
        const words = typeof effects.reveal === "object" && effects.reveal.words;
        lines.push(words ? `EFFECT REVEAL WORDS STAGGER "${stagger}"` : `EFFECT REVEAL STAGGER "${stagger}"`);
    }
    return lines;
}
/** Spec 3.11: video-hero style props for the home hero section. */
function videoHeroProps(ctx) {
    const video = ctx.brief.features?.videoHero;
    if (!video)
        return [];
    // Dark hero treatment: light text over a darkened video so the
    // contrast proof measures white on the dark band.
    const lines = [
        `VIDEOBG ${q(video.src)}`,
        `BACKGROUND "#0B1220"`,
        `COLOR "#FFFFFF"`,
        `OVERLAY "rgba(8,12,20,0.55)"`,
    ];
    const poster = video.poster ?? ctx.photoSrcs[0];
    if (poster)
        lines.push(`VIDEOPOSTER ${q(poster)}`);
    if (video.bytes !== undefined)
        lines.push(`VIDEOBYTES "${video.bytes}"`);
    const alt = ctx.brief.photos?.[0]?.alt;
    if (alt)
        lines.push(`VIDEOBGALT ${q(alt)}`);
    return lines;
}
function link(text, url, extra = []) {
    return block("LINK", null, [`TEXT ${q(text)}`, `URL ${q(url)}`, ...extra]);
}
/** CTA pill in the plan's button shape (radius is design, not fixed). */
function pill(ctx, text, url, background, color, extra = []) {
    return link(text, url, [
        `BACKGROUND ${q(background)}`, `COLOR ${q(color)}`, `PADDING "14px 26px"`,
        `RADIUS ${q(ctx.design.layout.buttonRadius)}`, `WEIGHT "700"`, ...extra,
    ]);
}
/**
 * Icon chip: an inline-SVG icon (phone/mail/map-pin/star/whatsapp…)
 * as a real link, so cards get proper icons — never emoji — with an
 * accessible label and a useful destination.
 */
function iconChip(ctx, icon, label, url, dark = false) {
    const bg = dark ? ghostOnDark(ctx) : lighten(ctx.palette.brand, 0.9);
    const fg = dark ? "#FFFFFF" : textOn(ctx.palette.brand, bg);
    return link(label, url, [
        `BACKGROUND ${q(bg)}`, `COLOR ${q(fg)}`,
        `RADIUS ${q(cardKind(ctx) === "edge" ? "8px" : "14px")}`,
        `ICON ${q(icon)}`, `ICONSIZE "22px"`, "ICONONLY TRUE", `PADDING "12px"`,
    ]);
}
/** Section heading block: kicker eyebrow + H2 (+ optional intro). */
function sectionHead(ctx, kicker, heading, intro) {
    const centred = heroKind(ctx) === "centred";
    const lines = [
        ...block("P", null, [`TEXT ${q(kicker.toUpperCase())}`, `CLASS "eyebrow"`]),
        `H2 ${q(heading)}`,
    ];
    if (intro)
        lines.push(`P ${q(intro)}`);
    return block("DIV", null, [
        `CLASS "${centred ? "section-head-centred" : "section-head"}"`,
        ...lines,
    ]);
}
function metaDescription(text) {
    const clean = text.replace(/\s+/g, " ").trim();
    return clean.length <= 160 ? clean : `${clean.slice(0, 157).trimEnd()}...`;
}
function pagePath(ctx, kind) {
    // Blank/minimal sites may only have the home page: never link
    // to a page that was not generated (broken-link error on a
    // fresh blank site). Fall back to the first generated page.
    return ctx.pages.find((p) => p.kind === kind)?.path ?? ctx.pages[0]?.path ?? "index.html";
}
function ctaLinks(ctx, level, dark = false) {
    const { brief, pack, palette } = ctx;
    const lines = [];
    lines.push(...pill(ctx, brief.hero?.primaryCta ?? pack.cta, pagePath(ctx, "contact"), palette.accent, palette.onAccent));
    if (brief.hero?.secondaryCta) {
        const href = brief.hero.secondaryHref && ctx.pages.some((pg) => pg.path === brief.hero?.secondaryHref)
            ? brief.hero.secondaryHref : pagePath(ctx, "services");
        // Secondary reads as an outline/ghost button next to the solid
        // primary — the hierarchy a designed hero needs.
        lines.push(...(dark
            ? pill(ctx, brief.hero.secondaryCta, href, ghostOnDark(ctx), "#FFFFFF", [`BORDER "1px solid rgba(255,255,255,0.65)"`])
            : pill(ctx, brief.hero.secondaryCta, href, palette.paper, textOn(palette.ink, palette.paper), [`BORDER ${q(`1px solid ${palette.cardBorder}`)}`])));
    }
    if (brief.contact?.whatsapp) {
        lines.push(...pill(ctx, "WhatsApp us", whatsappHref(brief.contact.whatsapp, ctx.todos), "#0B6E39", "#FFFFFF", [`ICON "whatsapp"`, `ICONSIZE "18px"`]));
    }
    if (brief.contact?.phone) {
        lines.push(...pill(ctx, `Call ${phoneDisplay(ctx)}`, telHref(brief.contact.phone), darkSurface(ctx), "#FFFFFF", [`ICON "phone"`, `ICONSIZE "18px"`]));
    }
    return indent(lines, level);
}
function phoneDisplay(ctx) {
    return ctx.brief.contact?.phoneDisplay ?? ctx.brief.contact?.phone ?? "";
}
function addressOf(ctx) {
    return ctx.brief.location?.address ?? ctx.brief.contact?.address;
}
function contactSummary(ctx) {
    const { brief } = ctx;
    const parts = [];
    if (brief.contact?.phone)
        parts.push(`Call ${phoneDisplay(ctx)}`);
    if (brief.contact?.email)
        parts.push(`email ${brief.contact.email}`);
    if (brief.hoursText)
        parts.push(`open ${brief.hoursText}`);
    return parts.length > 0
        ? `${parts.join(", ")} — or send the form and we will get back to you.`
        : "Send the form and we will get back to you.";
}
function businessBlock(ctx) {
    const { brief, pack } = ctx;
    const lines = [`NAME ${q(brief.name)}`, `TYPE ${q(pack.businessType)}`];
    if (brief.contact?.phone)
        lines.push(`PHONE ${q(brief.contact.phone)}`);
    if (brief.contact?.email)
        lines.push(`EMAIL ${q(brief.contact.email)}`);
    const areas = brief.location?.areas ?? (brief.location?.city ? [brief.location.city] : []);
    if (areas.length > 0)
        lines.push(`AREA ${q(areas.join(", "))}`);
    if (brief.hours)
        lines.push(`HOURS ${q(brief.hours)}`);
    if (brief.priceRange)
        lines.push(`PRICE ${q(brief.priceRange)}`);
    if (brief.domain)
        lines.push(`URL ${q(brief.domain)}`);
    return block("BUSINESS", null, lines).map((l, i, arr) => (i === arr.length - 1 ? "END BUSINESS" : l));
}
function pageShell(ctx, page, title, description, body) {
    const { brief } = ctx;
    const head = [
        `TITLE ${q(title)}`,
        `DESCRIPTION ${q(metaDescription(description))}`,
        `LANGUAGE "English"`,
        `AUTHOR ${q(brief.name)}`,
    ];
    if (brief.analytics)
        head.push(`ANALYTICS ${q(brief.analytics)}`);
    if (brief.domain) {
        head.push(`CANONICAL ${q(cleanAbsoluteUrl(brief.domain, page.path))}`);
        const ogImage = ctx.photoSrcs[0];
        if (ogImage && ogImage.startsWith("https://"))
            head.push(`OGIMAGE ${q(ogImage)}`);
        else if (ogImage)
            head.push(`OGIMAGE ${q(`${brief.domain}/${ogImage.replace(/^\//, "")}`)}`);
    }
    // Verified badge is off for new websites (3.20.7); the owner
    // can switch it on in Studio Settings.
    const lines = [
        `// kelik: 3.13`,
        `// Generated by the Kelik AI Website Generation Engine from brief.json.`,
        `// Edit freely — regenerate only from an updated brief (regeneration overwrites).`,
        `PAGE ${q(`${brief.name} — ${page.label}`)}`,
        "",
        ...block("HEAD", null, head).map((l, i, arr) => (i === arr.length - 1 ? "END HEAD" : l)),
        "",
        `LAYOUT "main"`,
        "",
        ...businessBlock(ctx),
        "",
        "BODY",
        ...indent(body, 1),
        "END BODY",
        "",
        "END PAGE",
        "",
    ];
    return lines.join("\n");
}
function serviceSlug(service) {
    return `service-${slugifyName(service.name)}`;
}
/** Inline-SVG icon that fits a service, from its own words. */
function serviceIcon(service) {
    const text = `${service.name} ${service.description ?? ""}`.toLowerCase();
    if (/call|phone|emergency|24|same.day/.test(text))
        return "phone";
    if (/visit|area|home|mobile|delivery|collect/.test(text))
        return "map-pin";
    if (/book|appointment|consult|enquir|quote/.test(text))
        return "mail";
    return "star";
}
function serviceCard(ctx, service) {
    const features = ctx.brief.features;
    const lines = [
        ...iconChip(ctx, serviceIcon(service), `Ask about ${service.name.toLowerCase()}`, pagePath(ctx, "contact")),
        `H3 ${q(service.name)}`,
    ];
    lines.push(`P ${q(service.description ?? `Contact us for details about ${service.name.toLowerCase()}.`)}`);
    const detail = [];
    if (service.price) {
        detail.push(...block("P", null, [
            `TEXT ${q(service.price)}`, `CLASS "price-line"`,
            ...(service.duration ? [`SIZE "20px"`] : []),
        ]));
        if (service.duration)
            detail.push(`TEXT ${q(service.duration)}`);
    }
    else if (service.duration) {
        detail.push(`TEXT ${q(service.duration)}`);
    }
    if (features?.modals) {
        detail.push(...block("BUTTON", null, [
            `TEXT ${q(`More about ${service.name.toLowerCase()}`)}`,
            `ONCLICK ${q(`OPEN ${serviceSlug(service)}`)}`,
            `PADDING "10px 18px"`,
        ]));
    }
    else {
        detail.push(...link(`Ask about ${service.name.toLowerCase()}`, pagePath(ctx, "contact")));
    }
    if (features?.hoverCards) {
        return block("DIV", null, [
            `CLASS "card"`,
            "HOVERREVEAL TRUE",
            ...lines,
            ...block("DIV", null, ["CARDOVERLAY TRUE", ...detail]),
        ]);
    }
    lines.push(...detail);
    return block("DIV", null, [`CLASS "card"`, ...lines]);
}
/** Spec 3.11: per-service MODAL dialogs (brief facts only). */
function serviceModals(ctx) {
    if (!ctx.brief.features?.modals)
        return [];
    const lines = [];
    for (const service of ctx.brief.services ?? []) {
        const inner = [`TITLE ${q(service.name)}`];
        inner.push(`P ${q(service.description ?? `Contact us for details about ${service.name.toLowerCase()} — we will explain exactly what is included before you book.`)}`);
        const facts = [];
        if (service.price)
            facts.push(`Price: ${service.price}`);
        if (service.duration)
            facts.push(`Duration: ${service.duration}`);
        if (facts.length > 0)
            inner.push(`P ${q(facts.join(" · "))}`);
        inner.push(...pill(ctx, ctx.pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand));
        lines.push(...block("MODAL", serviceSlug(service), inner));
    }
    return lines;
}
/** Spec 3.11: animated counters row (brief-supplied values only). */
function countersSection(ctx, alt = true) {
    const counters = ctx.brief.features?.counters ?? [];
    if (counters.length === 0)
        return [];
    const cells = counters.map((counter) => {
        const inner = [`COUNTER ${q(counter.value)}`];
        const props = [];
        if (counter.suffix)
            props.push(`SUFFIX ${q(counter.suffix)}`);
        if (counter.label)
            props.push(`LABEL ${q(counter.label)}`);
        if (props.length > 0) {
            return block("DIV", null, [
                `CLASS "stat-card"`,
                `COUNTER ${q(counter.value)}`,
                ...indent(props, 1),
                "END",
            ]);
        }
        return block("DIV", null, [`CLASS "stat-card"`, ...inner]);
    });
    const rows = [];
    for (const row of chunkColumns(cells, 4)) {
        if (row.length === 1)
            rows.push(...row[0]);
        else
            rows.push(...block("COLUMNS", null, row.flat()));
    }
    return sectionBlock(rows, fxLines(ctx, "section"), [], alt);
}
/** Spec 3.11: numbered process steps (honest generic process copy). */
function stepsSection(ctx, alt = false) {
    if (ctx.brief.steps && ctx.brief.steps.length > 0) {
        const steps = block("STEPS", null, ctx.brief.steps.flatMap((step) => block("STEP", step.title, step.text ? [`P ${q(step.text)}`] : [])));
        return sectionBlock([...sectionHead(ctx, "Process", "How it works"), ...steps], fxLines(ctx, "section"), [], alt);
    }
    if (!ctx.brief.features?.steps)
        return [];
    const steps = block("STEPS", null, [
        ...block("STEP", "Get in touch", [
            `P ${q(`Send the form or call us — tell us what you need and we will reply with the next step.`)}`,
        ]),
        ...block("STEP", "Agree the details", [
            `P "We confirm exactly what is included, the price and the timing before anything is booked."`,
        ]),
        ...block("STEP", "We get it done", [
            `P ${q(`We carry out the work as agreed and check you are happy with the result.`)}`,
        ]),
    ]);
    return sectionBlock([...sectionHead(ctx, "Process", "How it works"), ...steps], fxLines(ctx, "section"), [], alt);
}
/**
 * Spec 3.11 FAQ accordion built only from brief facts (areas,
 * hours, prices, contact routes) — answers never invent claims.
 */
function faqSection(ctx, alt = true) {
    const { brief, pack } = ctx;
    const items = (brief.faqs ?? []).map((f) => block("ITEM", f.question, [`P ${q(f.answer)}`]));
    const areas = brief.location?.areas ?? [];
    if (areas.length > 0 || brief.location?.city) {
        const where = areas.length > 0
            ? `We cover ${brief.location?.city ? `${brief.location.city} and ` : ""}${areas.join(", ")}.`
            : `We cover ${brief.location?.city} and the surrounding areas.`;
        items.push(block("ITEM", "Which areas do you cover?", [`P ${q(where)}`]));
    }
    const priced = (brief.services ?? []).filter((s) => s.price);
    if (priced.length > 0) {
        const summary = priced.map((s) => `${s.name}: ${s.price}`).join("; ");
        items.push(block("ITEM", "How much does it cost?", [`P ${q(`Our current prices — ${summary}. The price is agreed before we start.`)}`]));
    }
    else if ((brief.services ?? []).length > 0) {
        items.push(block("ITEM", "How much does it cost?", [`P "Prices depend on what you need. Contact us for a clear quote before you book — no obligation."`]));
    }
    if (brief.hoursText) {
        items.push(block("ITEM", "When are you open?", [`P ${q(`Our opening hours are ${brief.hoursText}.`)}`]));
    }
    items.push(block("ITEM", "How do I book?", [`P ${q(contactSummary(ctx))}`]));
    if (items.length < 2)
        return [];
    void pack;
    return sectionBlock([
        ...sectionHead(ctx, "Good to know", "Frequently asked questions"),
        ...block("DIV", null, [`CLASS "faq-card"`, ...block("ACCORDION", null, items.flat())]),
    ], fxLines(ctx, "section"), [], alt);
}
function servicesGrid(ctx, services) {
    const kind = heroKind(ctx);
    if (kind === "editorial" || kind === "magazine") {
        // Ruled list rows, not cards — section composition follows
        // the layout archetype, not one card grid for every site.
        return services.flatMap((service, i) => block("DIV", null, [
            `CLASS "service-row"`,
            ...(kind === "magazine"
                ? block("P", null, [`TEXT ${q(String(i + 1).padStart(2, "0"))}`, `CLASS "eyebrow"`])
                : []),
            `H3 ${q(service.name)}`,
            ...(service.description ? [`P ${q(service.description)}`] : []),
            ...(service.price ? block("P", null, [`TEXT ${q(service.price)}`, `CLASS "price-line"`]) : []),
        ]));
    }
    const lines = [];
    for (const row of chunkColumns(services)) {
        if (row.length === 1) {
            lines.push(...serviceCard(ctx, row[0]));
        }
        else {
            lines.push(...block("COLUMNS", null, row.flatMap((s) => serviceCard(ctx, s))));
        }
    }
    return lines;
}
function reviewsSection(ctx, alt = true) {
    const reviews = ctx.brief.reviews ?? [];
    if (reviews.length === 0)
        return [];
    const kind = reviewKind(ctx);
    const attribution = (review) => review.rating
        ? `— ${review.author} · Rated ${review.rating}/5${review.source ? ` on ${review.source}` : ""}`
        : `— ${review.author}${review.source ? ` · ${review.source}` : ""}`;
    const head = sectionHead(ctx, "Reviews", "What customers say");
    if (kind === "quote") {
        // Editorial: one large centred quote at a time, serif display.
        const quotes = reviews.map((review) => block("DIV", null, [
            `CLASS "review-quote"`,
            ...block("P", null, [`TEXT "\u201C"`, `CLASS "quote-mark"`]),
            `P ${q(review.text)}`,
            `TEXT ${q(attribution(review))}`,
        ]));
        return sectionBlock([...head, ...quotes.flat()], fxLines(ctx, "section"), [], alt);
    }
    const cards = reviews.map((review) => block("DIV", null, [
        `CLASS "${kind === "dark" ? "review-dark" : "review-card"}"`,
        ...iconChip(ctx, "star", review.rating ? `Rated ${review.rating} out of 5 by ${review.author}` : `Review by ${review.author}`, pagePath(ctx, "contact"), kind === "dark"),
        `P ${q(`"${review.text}"`)}`,
        `TEXT ${q(attribution(review))}`,
    ]));
    const grid = [];
    for (const row of chunkColumns(cards)) {
        if (row.length === 1)
            grid.push(...row[0]);
        else
            grid.push(...block("COLUMNS", null, row.flat()));
    }
    return sectionBlock([...head, ...grid], fxLines(ctx, "section"), [], alt);
}
function areasSection(ctx, alt = false) {
    const areas = ctx.brief.location?.areas ?? [];
    if (areas.length === 0 && !ctx.brief.location?.city)
        return [];
    const cityName = ctx.brief.location?.city;
    const intro = areas.length > 0
        ? `We cover ${cityName ? `${cityName} and the surrounding areas` : "the local area"}, including:`
        : `We cover ${cityName} and the surrounding areas.`;
    const areaList = block("LIST", null, [
        `MARKER "check"`, `MARKERCOLOR ${q(ctx.palette.brand)}`,
        ...areas.map((a) => `ITEM ${q(a)}`),
    ]);
    // Spec 3.11 sticky-split locations: the heading column sticks
    // while the area list scrolls beside it.
    if (ctx.brief.features?.stickyLocations && areas.length >= 2) {
        const left = block("DIV", null, [
            ...sectionHead(ctx, "Coverage", "Areas we cover", intro),
            ...pill(ctx, ctx.pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand),
        ]);
        const right = block("DIV", null, [
            ...areaList,
            `P "Not sure if we cover your street? Send the form and we will confirm."`,
        ]);
        return [
            "SECTION STICKY",
            ...indent([`CLASS "${alt ? "section-alt" : "section"}"`, ...fxLines(ctx, "section"), ...left, ...right], 1),
            "END",
        ];
    }
    const lines = [...sectionHead(ctx, "Coverage", "Areas we cover", intro)];
    if (areas.length > 0) {
        // Two check-list columns on desktop; COLUMNS stacks at 390px.
        if (areas.length >= 4) {
            const half = Math.ceil(areas.length / 2);
            const col = (items) => block("DIV", null, block("LIST", null, [
                `MARKER "check"`, `MARKERCOLOR ${q(ctx.palette.brand)}`,
                ...items.map((a) => `ITEM ${q(a)}`),
            ]));
            lines.push(...block("COLUMNS", null, [...col(areas.slice(0, half)), ...col(areas.slice(half))]));
        }
        else {
            lines.push(...areaList);
        }
    }
    lines.push(...pill(ctx, ctx.pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand));
    return sectionBlock(lines, fxLines(ctx, "section"), [], alt);
}
/**
 * Fill-frame imagery: ASPECT reserves the box and the compiler
 * cover-crops (object-fit: cover) — photos fill their frame at
 * every width, never letterboxed, never overflowing at 390px.
 */
function photoBlock(ctx, index, caption, aspect = "4/3", smallAspect = "4/3") {
    const photo = (ctx.brief.photos ?? [])[index];
    if (!photo)
        return [];
    const lines = block("IMAGE", null, [
        `SOURCE ${q(ctx.photoSrcs[index])}`,
        `ALT ${q(photo.alt)}`,
        `WIDTH "100%"`,
        `ASPECT ${q(aspect)}`,
        `ASPECTSMALL ${q(smallAspect)}`,
        `POSITION "50% 50%"`,
        `RADIUS ${q(ctx.design.layout.cardRadius)}`,
    ]);
    if (caption && photo.caption)
        lines.push(`TEXT ${q(photo.caption)}`);
    return lines;
}
/* ------------------------------------------------------------------ */
/* Page builders                                                       */
/* ------------------------------------------------------------------ */
function trustSection(ctx) {
    const items = ctx.brief.trustItems ?? [];
    if (items.length === 0)
        return [];
    // Wrapping trust pills with check markers — a strip, not cards.
    const pills = items.map((item) => block("DIV", null, [
        `CLASS "trust-pill"`,
        ...block("LIST", null, [
            `MARKER "check"`, `MARKERCOLOR ${q(ctx.palette.brand)}`,
            `ITEM ${q(item)}`,
        ]),
    ]));
    return sectionBlock(block("DIV", null, [`CLASS "trust-row"`, ...pills.flat()]), fxLines(ctx, "section"), [`BACKGROUND ${q(bandBackground(ctx))}`, `PADDING "28px 0"`]);
}
function pricingPreviewSection(ctx, alt = true, title = "Pricing", all = false) {
    const plans = ctx.brief.pricingPlans ?? [];
    if (plans.length === 0)
        return [];
    const shown = all ? plans : plans.slice(0, 3);
    const cards = shown.map((plan) => {
        const details = (plan.details ?? "").split(/\s*[;·•]\s*/).map((s) => s.trim()).filter(Boolean);
        return block("DIV", null, [
            `CLASS "${plan.popular ? "price-popular" : "price-card"}"`,
            ...(plan.popular ? block("P", null, [`TEXT "Most popular"`, `CLASS "price-badge"`]) : []),
            `H3 ${q(plan.name)}`,
            ...block("P", null, [`TEXT ${q(plan.price)}`, `CLASS "price-amount"`]),
            ...(details.length > 1
                ? block("LIST", null, [
                    `MARKER "check"`,
                    `MARKERCOLOR ${q(plan.popular ? textOn(ctx.palette.accent, darkSurface(ctx)) : ctx.palette.brand)}`,
                    ...details.map((d) => `ITEM ${q(d)}`),
                ])
                : plan.details ? [`P ${q(plan.details)}`] : []),
            ...pill(ctx, ctx.brief.hero?.primaryCta ?? ctx.pack.cta, pagePath(ctx, "contact"), plan.popular ? ctx.palette.accent : ctx.palette.brand, plan.popular ? ctx.palette.onAccent : ctx.palette.onBrand),
        ]);
    });
    return sectionBlock([
        ...sectionHead(ctx, "Pricing", title, "Clear pricing, agreed before we start — no surprises."),
        ...(cards.length > 1 ? block("COLUMNS", null, [`MARGINTOP "18px"`, ...cards.flat()]) : cards.flat()),
        ...link("See all prices", pagePath(ctx, "prices")),
    ], fxLines(ctx, "section"), [], alt);
}
function aboutSection(ctx, alt = false) {
    const heading = ctx.brief.about?.heading ?? `About ${ctx.brief.name}`;
    const paras = ctx.brief.about?.paragraphs ?? (ctx.brief.description ? [ctx.brief.description] : []);
    if (paras.length === 0)
        return [];
    const photo = photoBlock(ctx, (ctx.brief.photos ?? []).length > 1 ? 1 : 0, false, "4/3");
    const text = [
        ...sectionHead(ctx, "About us", heading),
        ...paras.map((t) => `P ${q(t)}`),
        ...link(`More about ${ctx.brief.name}`, pagePath(ctx, "about")),
    ];
    const body = photo.length
        ? block("COLUMNS", null, [
            `RATIOS "${heroKind(ctx) === "magazine" ? "5fr,7fr" : "1fr,1fr"}"`, `VALIGN "center"`,
            ...block("DIV", null, text),
            ...block("DIV", null, [...block("DIV", null, [`CLASS "hero-photo"`, ...photo])]),
        ])
        : text;
    return sectionBlock(body, fxLines(ctx, "section"), [], alt);
}
/** Honest hero stats: brief counters, or facts already in the brief. */
function heroStats(ctx) {
    const { brief, pack } = ctx;
    const counters = brief.features?.counters ?? [];
    if (counters.length >= 2) {
        return counters.slice(0, 3).map((c) => ({
            value: `${c.value}${c.suffix ?? ""}`,
            label: c.label ?? "",
        })).filter((s) => s.label !== "");
    }
    const stats = [];
    const rated = (brief.reviews ?? []).filter((r) => typeof r.rating === "number");
    if (rated.length > 0) {
        const avg = rated.reduce((sum, r) => sum + r.rating, 0) / rated.length;
        stats.push({ value: `${avg.toFixed(1)}/5`, label: `from ${rated.length} customer review${rated.length === 1 ? "" : "s"}` });
    }
    if ((brief.services ?? []).length >= 2) {
        stats.push({ value: String((brief.services ?? []).length), label: pack.serviceNounPlural });
    }
    const areas = brief.location?.areas ?? [];
    if (areas.length >= 2)
        stats.push({ value: String(areas.length), label: "areas covered" });
    if (brief.established)
        stats.push({ value: brief.established, label: "established" });
    if (stats.length < 2 && brief.location?.city) {
        stats.push({ value: brief.location.city, label: "and surrounding areas" });
    }
    return stats.length >= 2 ? stats.slice(0, 3) : [];
}
function statStrip(ctx, dark) {
    const stats = heroStats(ctx);
    if (stats.length === 0)
        return [];
    const cells = stats.map((stat) => block("DIV", null, [
        `CLASS "stat"`,
        ...block("P", null, [`TEXT ${q(stat.value)}`, `CLASS "${dark ? "stat-value-dark" : "stat-value"}"`]),
        `TEXT ${q(stat.label)}`,
    ]));
    return block("DIV", null, [`CLASS "${dark ? "stat-strip-dark" : "stat-strip"}"`, ...cells.flat()]);
}
function homeBody(ctx) {
    const { brief, pack } = ctx;
    const features = brief.features;
    const lines = [];
    const eyebrow = brief.tagline ?? `${pack.label}${brief.location?.city ? ` · ${brief.location.city}` : ""}`;
    const kind = features?.videoHero ? "fullbleed" : heroKind(ctx);
    const dark = kind === "fullbleed";
    const heroFx = fxLines(ctx, "hero");
    // WORDS reveal needs leaf text children (KL3120): the words line
    // lives on the hero copy DIV, not the SECTION.
    const wordsLine = heroFx.find((l) => l.includes("REVEAL WORDS"));
    const sectionFx = wordsLine ? heroFx.filter((l) => l !== wordsLine) : heroFx;
    const heroCopy = (extra = []) => block("DIV", null, [
        `CLASS "${kind === "editorial" ? "hero-editorial" : kind === "centred" ? "hero-centred" : dark ? "hero-copy-dark" : "hero-copy"}"`,
        ...(wordsLine ? [wordsLine] : []),
        ...block("P", null, [
            `TEXT ${q(kind === "magazine" ? `01 — ${eyebrow}` : eyebrow)}`,
            `CLASS "eyebrow"`,
            ...(dark ? [`COLOR ${q(eyebrowColour(ctx, true))}`] : []),
        ]),
        `H1 ${q(brief.hero?.headline ?? pack.heroHeadline(brief))}`,
        ...block("P", null, [`TEXT ${q(brief.hero?.subtext ?? pack.heroSub(brief))}`, `CLASS "hero-sub"`]),
        ...ctaLinks(ctx, 0, dark),
        ...extra,
    ]);
    const stats = statStrip(ctx, dark);
    const photoCount = (brief.photos ?? []).length;
    let heroBody;
    let heroProps = [...videoHeroProps(ctx)];
    if (kind === "split") {
        const photo = features?.videoHero ? [] : photoBlock(ctx, 0, false, "4/5", "4/3");
        heroProps.push(`PADDINGSMALL "40px 0"`);
        heroBody = photo.length > 0
            ? [
                ...block("COLUMNS", null, [
                    `RATIOS "6fr,5fr"`, `VALIGN "center"`, `GAP "40px"`,
                    ...heroCopy(),
                    ...block("DIV", null, [...block("DIV", null, [`CLASS "hero-photo"`, ...photo])]),
                ]),
                ...stats,
            ]
            : [...heroCopy(), ...stats];
    }
    else if (kind === "fullbleed") {
        heroProps.push(`PADDINGSMALL "56px 0"`, `MINHEIGHT "480px"`);
        if (!features?.videoHero) {
            heroProps.push(`BACKGROUND ${q(darkSurface(ctx))}`, `COLOR "#FFFFFF"`);
            if (photoCount > 0) {
                heroProps.push(`BACKGROUNDIMAGE ${q(ctx.photoSrcs[0])}`, `OVERLAY ${q(imageryTreatment(ctx) === "duotone" ? hexToRgba(darkenBy(ctx.palette.brand, 0.35), 0.66) : "rgba(6,10,18,0.62)")}`, `BGALT ${q((brief.photos ?? [])[0]?.alt ?? brief.name)}`, `BGSIZE "cover"`, `BGPOSITION "center"`);
            }
        }
        heroBody = [...heroCopy(), ...stats];
    }
    else if (kind === "centred") {
        const photo = photoBlock(ctx, 0, false, "16/9", "4/3");
        heroProps.push(`ALIGN "center"`, `PADDINGSMALL "44px 0"`);
        heroBody = [
            ...heroCopy(),
            ...stats,
            ...(photo.length > 0
                ? block("DIV", null, [`CLASS "hero-photo"`, ...photo])
                : []),
        ];
    }
    else if (kind === "editorial") {
        // Editorial is NOT centred: left-aligned oversized copy in a
        // wide column, photo offset in the narrow column, stats as a
        // ruled row under the copy. Visibly unlike centred classic.
        const minimal = /minimal/.test(String(ctx.design.layout.hero));
        const photo = photoBlock(ctx, 0, false, minimal ? "4/3" : "3/4", "4/3");
        heroProps.push(`PADDINGSMALL "44px 0"`);
        heroBody = minimal
            ? [
                ...heroCopy(),
                ...stats,
                ...(photo.length > 0
                    ? block("DIV", null, [
                        `CLASS "hero-photo"`, `MAXWIDTH "560px"`, `MARGIN "0 auto"`,
                        ...photo,
                    ])
                    : []),
            ]
            : photo.length > 0
                ? [
                    ...block("COLUMNS", null, [
                        `RATIOS "7fr,5fr"`, `VALIGN "center"`, `GAP "48px"`,
                        ...heroCopy(),
                        ...block("DIV", null, [
                            `CLASS "editorial-offset"`,
                            ...block("DIV", null, [`CLASS "hero-photo"`, ...photo]),
                        ]),
                    ]),
                    ...stats,
                ]
                : [...heroCopy(), ...stats];
    }
    else {
        // Magazine offset: wide copy column, tall photo, second photo
        // (or an honest fact card) overlapping its lower corner.
        const main = photoBlock(ctx, 0, false, "3/4", "4/3");
        const second = photoCount > 1 ? photoBlock(ctx, 1, false, "1/1", "4/3") : [];
        const fact = (brief.trustItems ?? [])[0]
            ?? (brief.hoursText ? `Open ${brief.hoursText}` : undefined)
            ?? (brief.location?.city ? `Based in ${brief.location.city}` : undefined);
        const offset = second.length > 0
            ? block("DIV", null, [`CLASS "magazine-offset"`, ...block("DIV", null, [`CLASS "hero-photo"`, ...second])])
            : fact
                ? block("DIV", null, [`CLASS "magazine-card"`, `P ${q(fact)}`])
                : [];
        heroProps.push(`PADDINGSMALL "40px 0"`);
        const ticker = block("DIV", null, [
            `CLASS "magazine-ticker"`,
            `TEXT ${q([brief.name, brief.location?.city, ...(brief.services ?? []).slice(0, 3).map((x) => x.name)].filter(Boolean).join("  ·  ").toUpperCase())}`,
        ]);
        heroBody = [...ticker, ...(main.length > 0
                ? block("COLUMNS", null, [
                    `RATIOS "7fr,5fr"`, `VALIGN "center"`, `GAP "40px"`,
                    ...heroCopy(stats),
                    ...block("DIV", null, [
                        ...block("DIV", null, [`CLASS "hero-photo"`, ...main]),
                        ...offset,
                    ]),
                ])
                : [...heroCopy(), ...stats])];
    }
    lines.push(...sectionBlock(heroBody, sectionFx, heroProps));
    // Segments are built per band so the page alternates plain /
    // tinted (or gradient / ruled) bands in plan order — designed
    // rhythm, not every section on the same ground.
    const services = brief.services ?? [];
    const builders = {
        counters: (alt) => ((features?.counters ?? []).length >= 2 ? [] : countersSection(ctx, alt)),
        services: (alt) => {
            if (services.length === 0)
                return [];
            const carousel = features?.peekCarousel && photoCount >= 2
                ? block("CAROUSEL", null, [
                    "PEEK TRUE", `HEIGHT "320px"`,
                    ...(brief.photos ?? []).flatMap((photo, i) => block("SLIDE", null, [
                        `SOURCE ${q(ctx.photoSrcs[i])}`,
                        `ALT ${q(photo.alt)}`,
                        ...(photo.caption ? [`CAPTION ${q(photo.caption)}`] : []),
                    ])),
                ])
                : [];
            return sectionBlock([
                ...sectionHead(ctx, pack.serviceNounPlural, pack.servicesHeading(brief), pack.servicesIntro(brief)),
                ...carousel,
                ...servicesGrid(ctx, services.slice(0, 3)),
                ...link(`See all ${pack.serviceNounPlural}`, pagePath(ctx, "services")),
            ], fxLines(ctx, "section"), [], alt);
        },
        steps: (alt) => stepsSection(ctx, alt),
        why: (alt) => {
            const cards = (brief.whyItems ?? pack.whyItems(brief)).map((item, i) => block("DIV", null, [
                `CLASS "card"`,
                ...block("P", null, [`TEXT ${q(String(i + 1).padStart(2, "0"))}`, `CLASS "eyebrow"`]),
                `P ${q(item)}`,
            ]));
            const rows = [];
            for (const row of chunkColumns(cards))
                rows.push(...(row.length === 1 ? row[0] : block("COLUMNS", null, row.flat())));
            return sectionBlock([
                ...sectionHead(ctx, "Why us", pack.whyHeading(brief)),
                ...rows,
            ], fxLines(ctx, "section"), [], alt);
        },
        reviews: (alt) => reviewsSection(ctx, alt),
        faq: (alt) => faqSection(ctx, alt),
        areas: (alt) => areasSection(ctx, alt),
    };
    if (features?.videoLightbox && features.videoHero) {
        const poster = features.videoHero.poster ?? ctx.photoSrcs[0];
        lines.push(...sectionBlock([
            ...sectionHead(ctx, "Watch", "See us in action"),
            ...block("VIDEO", null, [
                `SOURCE ${q(features.videoHero.src)}`,
                ...(poster ? [`POSTER ${q(poster)}`] : []),
                `TITLE ${q(`${brief.name} video`)}`,
                "LIGHTBOX TRUE",
            ]),
        ], fxLines(ctx, "section"), [], true));
    }
    lines.push(...trustSection(ctx));
    let alt = false;
    const emit = (built) => {
        if (built.length === 0)
            return;
        lines.push(...built);
        alt = !alt;
    };
    // Composition decides where the story sits: story/trust/proof
    // compositions lead with About; offer/menu/steps compositions
    // sell first and tell the story after the lead segment.
    const storyEarly = /story|trust|proof/.test(composition(ctx));
    let aboutEmitted = false;
    if (storyEarly) {
        emit(aboutSection(ctx, alt));
        aboutEmitted = true;
    }
    let pricingEmitted = false;
    let segmentsEmitted = 0;
    for (const key of ctx.design.layout.sectionOrder) {
        const builder = builders[key];
        const before = lines.length;
        if (builder)
            emit(builder(alt));
        if (lines.length > before)
            segmentsEmitted += 1;
        if (key === "services") {
            emit(pricingPreviewSection(ctx, alt));
            pricingEmitted = true;
        }
        if (!aboutEmitted && segmentsEmitted >= 1) {
            emit(aboutSection(ctx, alt));
            aboutEmitted = true;
        }
    }
    if (!aboutEmitted)
        emit(aboutSection(ctx, alt));
    if (!pricingEmitted)
        emit(pricingPreviewSection(ctx, alt));
    lines.push(...serviceModals(ctx));
    lines.push(`INCLUDE "partials/cta.kelik"`);
    return lines;
}
/** Inner-page hero: kicker + H1 + intro, in the plan's alignment. */
function pageHead(ctx, kicker, heading, intro) {
    return block("DIV", null, [
        `CLASS "${heroKind(ctx) === "editorial" ? "hero-editorial" : heroKind(ctx) === "centred" ? "hero-centred" : "hero-copy"}"`,
        ...block("P", null, [`TEXT ${q(kicker.toUpperCase())}`, `CLASS "eyebrow"`]),
        `H1 ${q(heading)}`,
        ...(intro ? block("P", null, [`TEXT ${q(intro)}`, `CLASS "hero-sub"`]) : []),
    ]);
}
function servicesBody(ctx) {
    const { brief, pack } = ctx;
    const lines = [
        ...sectionBlock(pageHead(ctx, pack.serviceNounPlural, pack.servicesHeading(brief), pack.servicesIntro(brief)), fxLines(ctx, "section")),
    ];
    const services = brief.services ?? [];
    if (services.length === 0) {
        lines.push(...sectionBlock([`P "Our ${pack.serviceNounPlural} will be listed here soon. Contact us and we will be happy to help."`]));
    }
    else if (brief.features?.autoTabs && services.length >= 2) {
        const tabs = services.map((service) => {
            const inner = [`H2 ${q(service.name)}`];
            inner.push(`P ${q(service.description ?? `Contact us for details about ${service.name.toLowerCase()} — we will explain exactly what is included before you book.`)}`);
            const facts = [];
            if (service.price)
                facts.push(`Price: ${service.price}`);
            if (service.duration)
                facts.push(`Duration: ${service.duration}`);
            if (facts.length > 0)
                inner.push(`P ${q(facts.join(" · "))}`);
            inner.push(...pill(ctx, pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand));
            return block("TAB", service.name, inner);
        });
        lines.push(...sectionBlock([...block("TABS", null, ['AUTO "5000"', ...tabs.flat()])], fxLines(ctx, "section"), [], true));
    }
    else {
        services.forEach((service, i) => {
            const inner = [
                ...iconChip(ctx, serviceIcon(service), `Ask about ${service.name.toLowerCase()}`, pagePath(ctx, "contact")),
                `H2 ${q(service.name)}`,
                `P ${q(service.description ?? `Contact us for details about ${service.name.toLowerCase()} — we will explain exactly what is included before you book.`)}`,
            ];
            if (service.price) {
                inner.push(...block("P", null, [`TEXT ${q(service.price)}`, `CLASS "price-line"`]));
            }
            if (service.duration)
                inner.push(`P ${q(`Duration: ${service.duration}`)}`);
            inner.push(...pill(ctx, pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand));
            lines.push(...sectionBlock(inner, fxLines(ctx, "section"), [], i % 2 === 0));
        });
    }
    const photos = brief.photos ?? [];
    if (photos.length > 1 && brief.features?.mosaic) {
        const tiles = photos.map((photo, i) => block("IMAGE", null, [
            `SOURCE ${q(ctx.photoSrcs[i])}`,
            `ALT ${q(photo.alt)}`,
            ...(photo.caption ? [`CAPTION ${q(photo.caption)}`] : []),
        ]));
        lines.push(...sectionBlock([...sectionHead(ctx, "Gallery", "Gallery"), ...block("MOSAIC", null, tiles.flat())], fxLines(ctx, "section"), [], true));
    }
    else if (photos.length > 1) {
        const gallery = [...sectionHead(ctx, "Gallery", "Gallery")];
        for (const row of chunkColumns(photos.map((_, i) => i))) {
            if (row.length === 1) {
                gallery.push(...photoBlock(ctx, row[0], true));
            }
            else {
                gallery.push(...block("COLUMNS", null, row.flatMap((i) => block("DIV", null, [...block("DIV", null, [`CLASS "hero-photo"`, ...photoBlock(ctx, i, true, "4/3")])]))));
            }
        }
        lines.push(...sectionBlock(gallery, fxLines(ctx, "section"), [], true));
    }
    lines.push(`INCLUDE "partials/cta.kelik"`);
    return lines;
}
function pricesBody(ctx) {
    const { brief, pack } = ctx;
    const inner = pageHead(ctx, "Pricing", "Prices", `Clear pricing for our ${pack.serviceNounPlural} — the price you see is the price you pay, agreed before we start.`);
    const services = brief.services ?? [];
    if (services.length === 0) {
        inner.push(`P "Prices will be listed here soon. Contact us for a quote."`);
    }
    else {
        const rows = [
            ...block("ROW", null, [`CELL ${q(pack.serviceNoun === "dish" ? "Item" : "Service")}`, `CELL "Price"`, `CELL "Details"`]),
        ];
        for (const service of services) {
            rows.push(...block("ROW", null, [
                `CELL ${q(service.name)}`,
                `CELL ${q(service.price ?? "Ask for a quote")}`,
                `CELL ${q(service.duration ?? service.description ?? "—")}`,
            ]));
        }
        inner.push(...block("DIV", null, [`CLASS "table-card"`, ...block("TABLE", null, rows)]));
        inner.push(`P "Not sure which option suits you? Send the form or call us and we will talk it through — no obligation."`);
    }
    const lines = [...sectionBlock(inner, fxLines(ctx, "section"))];
    lines.push(...pricingPreviewSection(ctx, true, "Packages", true));
    lines.push(...faqSection(ctx, false));
    lines.push(`INCLUDE "partials/cta.kelik"`);
    return lines;
}
function aboutBody(ctx) {
    const { brief, pack } = ctx;
    const paras = pack.aboutParagraphs(brief).filter((paragraph) => paragraph.trim() !== "");
    const text = [
        ...pageHead(ctx, "About us", `About ${brief.name}`),
        ...paras.map((paragraph) => `P ${q(paragraph)}`),
    ];
    if (brief.established)
        text.push(`P ${q(`Established in ${brief.established}.`)}`);
    const photo = photoBlock(ctx, brief.photos && brief.photos.length > 1 ? 1 : 0, true, "4/3");
    const body = photo.length > 0
        ? block("COLUMNS", null, [
            `RATIOS "1fr,1fr"`, `VALIGN "center"`, `GAP "40px"`,
            ...block("DIV", null, text),
            ...block("DIV", null, [...block("DIV", null, [`CLASS "hero-photo"`, ...photo])]),
        ])
        : text;
    const lines = [...sectionBlock(body, fxLines(ctx, "section"))];
    lines.push(...statStrip(ctx, false).length > 0
        ? sectionBlock(statStrip(ctx, false), fxLines(ctx, "section"), [], true)
        : []);
    if (brief.hoursText) {
        lines.push(...sectionBlock([
            ...sectionHead(ctx, "Visit", "Opening hours"),
            ...block("DIV", null, [`CLASS "card"`, `P ${q(brief.hoursText)}`]),
        ], fxLines(ctx, "section")));
    }
    lines.push(...reviewsSection(ctx, true));
    lines.push(...areasSection(ctx, false));
    lines.push(`INCLUDE "partials/cta.kelik"`);
    return lines;
}
function formBlock(ctx) {
    const { brief, pack } = ctx;
    const props = [];
    const action = brief.form?.action;
    if (action && action !== "web3forms") {
        props.push(`ACTION ${q(action)}`);
    }
    else {
        props.push(`ACTION "web3forms"`);
        if (brief.form?.web3formsKey)
            props.push(`KEY ${q(brief.form.web3formsKey)}`);
    }
    props.push(`SUBJECT ${q(brief.form?.subject ?? `New enquiry — ${brief.name} website`)}`);
    props.push(`SUCCESS "Thank you! Your message has been received. We will reply soon."`);
    props.push(`ERROR "Sorry, your message could not be sent. Please check the form and try again, or contact us by phone or email."`);
    const nameField = block("INPUT", null, [`TYPE "TEXT"`, `NAME "Full Name"`, `PLACEHOLDER "Your name"`, "REQUIRED TRUE"]);
    const phoneField = block("INPUT", null, [`TYPE "TEL"`, `NAME "Phone"`, `PLACEHOLDER "Your phone number"`, "REQUIRED TRUE"]);
    const emailField = block("INPUT", null, [`TYPE "EMAIL"`, `NAME "Email"`, `PLACEHOLDER "you@example.co.uk"`, "REQUIRED TRUE"]);
    const extraFields = [];
    const fieldDefs = brief.form?.fields && brief.form.fields.length > 0
        ? brief.form.fields.map((f) => ({ name: f.name, type: (f.type ?? "TEXT").toUpperCase(), placeholder: f.placeholder ?? f.name, required: f.required, options: f.options }))
        : pack.extraFields.map((f) => ({ ...f, options: undefined }));
    for (const extra of fieldDefs) {
        const inner = [`TYPE ${q(extra.type)}`, `NAME ${q(extra.name)}`, `PLACEHOLDER ${q(extra.placeholder)}`];
        const options = extra.options ?? (extra.type === "SELECT" ? (brief.services ?? []).map((sv) => sv.name) : []);
        if (options.length > 0)
            inner.push(`OPTIONS ${q(options.join("|"))}`);
        if (extra.required)
            inner.push("REQUIRED TRUE");
        extraFields.push(...block("INPUT", null, inner));
    }
    const messageField = block("INPUT", null, [`TYPE "TEXTAREA"`, `NAME "Message"`, `PLACEHOLDER "How can we help?"`]);
    const submitButton = block("BUTTON", null, [`TEXT ${q(pack.cta)}`, `ACTION "SUBMIT_FORM"`, `PADDING "14px 26px"`]);
    // Spec 3.11 multi-step wizard: goals (pill multi-select from the
    // brief's real services) → details → message. No-JS renders one
    // long form; the same DESTINATION/SEND taint rules apply.
    if (brief.features?.wizard) {
        const services = brief.services ?? [];
        const steps = [];
        if (services.length >= 2) {
            steps.push(block("STEP", "What are you looking for?", [
                ...block("INPUT", null, [
                    `TYPE "PILLS"`,
                    `NAME "Interested in"`,
                    `OPTIONS ${q(services.map((s) => s.name).join("|"))}`,
                    "REQUIRED TRUE",
                ]),
            ]));
        }
        steps.push(block("STEP", "Your details", [...nameField, ...phoneField, ...emailField, ...extraFields]));
        steps.push(block("STEP", "Your message", [...messageField, ...submitButton]));
        return block("FORM", pack.formTitle, [
            ...props,
            "STEPS TRUE",
            `NEXTLABEL "Continue"`,
            `PREVLABEL "Back"`,
            ...steps.flat(),
        ]);
    }
    const fields = [...nameField, ...phoneField, ...emailField, ...extraFields, ...messageField, ...submitButton];
    return block("FORM", pack.formTitle, [...props, ...fields]);
}
function contactBody(ctx) {
    const { brief, pack } = ctx;
    const formCard = block("DIV", null, [`CLASS "form-card"`, ...formBlock(ctx)]);
    const lines = [
        ...sectionBlock([
            ...pageHead(ctx, "Contact", pack.cta, contactSummary(ctx)),
            ...formCard,
        ], fxLines(ctx, "section")),
    ];
    const cards = [];
    if (brief.contact?.phone) {
        cards.push(block("DIV", null, [
            `CLASS "card"`,
            ...iconChip(ctx, "phone", `Call ${phoneDisplay(ctx)}`, telHref(brief.contact.phone)),
            `H3 "Call us"`,
            `P ${q(phoneDisplay(ctx))}`,
            ...pill(ctx, `Call ${phoneDisplay(ctx)}`, telHref(brief.contact.phone), darkSurface(ctx), "#FFFFFF", [`ICON "phone"`, `ICONSIZE "18px"`]),
        ]));
    }
    if (brief.contact?.whatsapp) {
        cards.push(block("DIV", null, [
            `CLASS "card"`,
            ...iconChip(ctx, "whatsapp", "Message on WhatsApp", whatsappHref(brief.contact.whatsapp, ctx.todos)),
            `H3 "WhatsApp"`,
            `P "Message us and we will reply as soon as we can."`,
            ...pill(ctx, "Message on WhatsApp", whatsappHref(brief.contact.whatsapp, ctx.todos), "#0B6E39", "#FFFFFF", [`ICON "whatsapp"`, `ICONSIZE "18px"`]),
        ]));
    }
    if (brief.contact?.email) {
        cards.push(block("DIV", null, [
            `CLASS "card"`,
            ...iconChip(ctx, "mail", `Email ${brief.contact.email}`, `mailto:${brief.contact.email}`),
            `H3 "Email"`,
            `P ${q(brief.contact.email)}`,
            ...link(brief.contact.email, `mailto:${brief.contact.email}`),
        ]));
    }
    if (addressOf(ctx) || brief.hoursText) {
        cards.push(block("DIV", null, [
            `CLASS "card"`,
            ...iconChip(ctx, "map-pin", "Areas we cover", pagePath(ctx, "contact")),
            `H3 "Visit"`,
            ...(addressOf(ctx) ? [`P ${q(addressOf(ctx))}`] : []),
            ...(brief.hoursText ? [`P ${q(`Opening hours: ${brief.hoursText}`)}`] : []),
        ]));
    }
    const details = [...sectionHead(ctx, "Contact", "Contact details")];
    if (cards.length > 1) {
        for (const row of chunkColumns(cards)) {
            details.push(...(row.length === 1 ? row[0] : block("COLUMNS", null, row.flat())));
        }
    }
    else {
        details.push(...cards.flat());
    }
    if (brief.socials?.facebook)
        details.push(...link("Facebook", brief.socials.facebook, [`ICON "facebook"`, `ICONSIZE "20px"`]));
    if (brief.socials?.instagram)
        details.push(...link("Instagram", brief.socials.instagram, [`ICON "instagram"`, `ICONSIZE "20px"`]));
    lines.push(...sectionBlock(details, fxLines(ctx, "section"), [], true));
    lines.push(...areasSection(ctx, false));
    return lines;
}
function customBody(ctx, page) {
    const { brief, pack } = ctx;
    const service = (brief.services ?? []).find((sv) => sv.name.toLowerCase() === (page.service ?? page.label).toLowerCase())
        ?? (brief.services ?? []).find((sv) => page.label.toLowerCase().includes(sv.name.toLowerCase().split(" ")[0]) && page.kind.includes(slugifyName(sv.name).split("-")[0]));
    const heading = page.heading ?? page.label;
    const paras = [...(page.paragraphs ?? [])];
    if (paras.length === 0 && service?.description)
        paras.push(service.description);
    if (paras.length === 0) {
        const city = brief.location?.city ? ` in ${brief.location.city}` : "";
        if (/privacy/.test(page.kind))
            paras.push(`This page explains how ${brief.name} handles the personal details you send through this website. We use your details only to reply to your enquiry and arrange the service you asked about.`, `We do not sell your details. You can ask us at any time what details we hold about you, and ask us to correct or delete them, by contacting us${brief.contact?.email ? ` at ${brief.contact.email}` : ""}.`);
        else if (/terms/.test(page.kind))
            paras.push(`These terms cover bookings and services provided by ${brief.name}${city}. Prices are agreed before work starts, and the service provided is the one confirmed with you in writing or by phone.`, `If anything is unclear before you book, contact us and we will explain it in plain language.`);
        else if (/cancellation|refund/.test(page.kind))
            paras.push(`If you need to cancel or move a booking with ${brief.name}, please contact us as early as you can so we can offer the time to someone else.`, `Any refund for a prepaid booking that we cannot provide will be returned to the original payment method.`);
        else if (/areas/.test(page.kind))
            paras.push(`We cover ${brief.location?.city ?? "the local area"}${(brief.location?.areas ?? []).length ? ` and surrounding areas including ${(brief.location?.areas ?? []).join(", ")}` : ""}.`, `Not sure if we cover your street? Send the form with your postcode and we will confirm.`);
        else
            paras.push(`${heading}${city} with ${brief.name}. ${brief.description ?? "Friendly, professional service with clear pricing agreed before we start."}`, `Contact us to check availability and book a time that suits you.`);
    }
    const legal = /privacy|terms|cancellation|refund/.test(page.kind);
    const inner = [
        ...pageHead(ctx, legal ? "Legal" : (brief.location?.city ?? pack.label), heading),
        ...paras.map((t) => `P ${q(t)}`),
    ];
    if (service?.price) {
        inner.push(...block("P", null, [`TEXT ${q(service.price)}`, `CLASS "price-line"`]));
        if (service.duration)
            inner.push(`P ${q(`Duration: ${service.duration}`)}`);
    }
    const photoIdx = Math.min(2, Math.max(0, (brief.photos ?? []).length - 1));
    const photo = legal ? [] : photoBlock(ctx, photoIdx, false, "16/9", "4/3");
    if (photo.length > 0)
        inner.push(...block("DIV", null, [`CLASS "hero-photo"`, ...photo]));
    if (/areas/.test(page.kind) && (brief.location?.areas ?? []).length > 0) {
        inner.push(...block("LIST", null, [
            `MARKER "check"`, `MARKERCOLOR ${q(ctx.palette.brand)}`,
            ...(brief.location?.areas ?? []).map((a) => `ITEM ${q(a)}`),
        ]));
    }
    const lines = [...sectionBlock(inner, fxLines(ctx, "section"))];
    if (!/privacy|terms|cancellation|refund/.test(page.kind))
        lines.push(`INCLUDE "partials/cta.kelik"`);
    void pack;
    return lines;
}
function notFoundBody(ctx) {
    return sectionBlock([
        ...pageHead(ctx, "404", "Page not found", `Sorry, that page does not exist on the ${ctx.brief.name} website. Use the menu above, or head back to the home page.`),
        ...pill(ctx, "Back to home", "index.html", ctx.palette.accent, ctx.palette.onAccent),
    ], fxLines(ctx, "section"), [`ALIGN "center"`, `PADDINGSMALL "48px 0"`]);
}
function pageTitle(ctx, page) {
    const { brief, pack } = ctx;
    const citySuffix = brief.location?.city ? ` in ${brief.location.city}` : "";
    if (page.title)
        return page.title;
    if (page.kind === "404")
        return `Page not found | ${brief.name}`;
    switch (page.kind) {
        case "home":
            return pack.homeTitle(brief);
        case "services":
            return `${pack.servicesHeading(brief)}${citySuffix} | ${brief.name}`;
        case "prices":
            return `Prices | ${brief.name}`;
        case "about":
            return `About | ${brief.name}`;
        case "contact":
            return `Contact | ${brief.name}`;
        default:
            return `${page.label}${citySuffix} | ${brief.name}`;
    }
}
function pageDescription(ctx, page) {
    const { brief, pack } = ctx;
    if (page.description)
        return page.description;
    if (page.kind === "404")
        return `That page does not exist on the ${brief.name} website.`;
    switch (page.kind) {
        case "home":
            return pack.homeDescription(brief);
        case "services":
            return pack.servicesIntro(brief);
        case "prices":
            return `Prices for ${pack.serviceNounPlural} at ${brief.name}. Clear pricing, agreed before you book.`;
        case "about":
            return `About ${brief.name}${brief.location?.city ? ` in ${brief.location.city}` : ""} — who we are and how we work.`;
        case "contact":
            return `Contact ${brief.name}: ${contactSummary(ctx)}`;
        default:
            return `${page.label} at ${brief.name}${brief.location?.city ? ` in ${brief.location.city}` : ""}. ${brief.description ?? "Clear pricing and easy booking."}`;
    }
}
function pageBody(ctx, page) {
    switch (page.kind) {
        case "home":
            return homeBody(ctx);
        case "services":
            return servicesBody(ctx);
        case "prices":
            return pricesBody(ctx);
        case "about":
            return aboutBody(ctx);
        case "contact":
            return contactBody(ctx);
        case "404":
            return notFoundBody(ctx);
        default:
            return customBody(ctx, page);
    }
}
/* ------------------------------------------------------------------ */
/* Layout, styles, partials                                            */
/* ------------------------------------------------------------------ */
/** System font stack for a planned family: designed type with no
 * external download, so generated sites work offline and QA stays
 * clean. The named family is used when the visitor has it. */
function fontStack(family) {
    const serif = ["Playfair Display", "Fraunces", "Cormorant Garamond", "Source Serif 4", "DM Serif Display", "Libre Baskerville", "Lora", "Merriweather", "Bitter", "Crimson Pro", "EB Garamond"];
    const condensed = ["Oswald", "Barlow Condensed", "Archivo", "Archivo Narrow", "Bebas Neue"];
    if (serif.includes(family))
        return `${family}, Georgia, 'Times New Roman', serif`;
    if (condensed.includes(family))
        return `${family}, 'Arial Narrow', Arial, sans-serif`;
    return `${family}, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`;
}
/** Short top-nav label: full page label stays in footer/title, nav
 *  gets the compact form so many-page sites never truncate. */
function navLabel(label) {
    return label
        .replace(/\s+Driving Lessons$/i, "")
        .replace(/\s+Courses$/i, "")
        .replace(/^Driving Lessons$/i, "Lessons")
        .replace(/\s+Us$/i, "");
}
function layoutFile(ctx) {
    const { brief, palette, design } = ctx;
    const navBlock = brief.features?.megaMenu
        ? block("NAV", null, [
            'ARIA "Primary"',
            "MEGA TRUE",
            ...block("DIV", null, [
                `H3 "Pages"`,
                ...ctx.pages.filter((p) => p.kind !== "404").flatMap((p) => link(p.label, p.path)),
            ]),
            ...block("DIV", null, [
                `H3 "Contact"`,
                ...(brief.contact?.phone ? link(`Call ${phoneDisplay(ctx)}`, telHref(brief.contact.phone)) : []),
                ...(brief.contact?.email ? link(brief.contact.email, `mailto:${brief.contact.email}`) : []),
                ...link("Send an enquiry", pagePath(ctx, "contact")),
            ]),
            ...block("DIV", null, [
                "FEATURED TRUE",
                `H3 ${q(ctx.pack.cta)}`,
                `P ${q(contactSummary(ctx))}`,
                ...pill(ctx, ctx.pack.cta, pagePath(ctx, "contact"), palette.brand, palette.onBrand),
            ]),
        ])
        : block("NAV", null, ['ARIA "Primary"', ...ctx.pages.filter((pg) => pg.nav !== false && pg.kind !== "404").slice(0, 7).flatMap((pg) => link(navLabel(pg.label), pg.path))]);
    const hKind = heroKind(ctx);
    const brandText = hKind === "magazine" ? brief.name.toUpperCase() : brief.name;
    const headerChildren = [
        ...link(brandText, "index.html", [
            `SIZE ${q(hKind === "magazine" ? "20px" : hKind === "editorial" ? "23px" : "20px")}`,
            `WEIGHT "800"`,
            ...(hKind === "magazine" ? [`LETTERSPACING "0.03em"`] : []),
            ...(hKind === "editorial" ? [`FONT ${q(fontStack(design.typography.heading))}`] : []),
            `COLOR ${q(design.layout.headerDark ? "#FFFFFF" : palette.ink)}`,
        ]),
        ...navBlock,
    ];
    if (brief.contact?.phone) {
        headerChildren.push(...pill(ctx, `Call ${phoneDisplay(ctx)}`, telHref(brief.contact.phone), palette.accent, palette.onAccent, [`ICON "phone"`, `ICONSIZE "16px"`]));
    }
    else if (hKind === "split" || hKind === "fullbleed" || hKind === "magazine") {
        // Action-led headers carry the CTA; centred/editorial stay quiet.
        headerChildren.push(...pill(ctx, brief.hero?.primaryCta ?? ctx.pack.cta, pagePath(ctx, "contact"), palette.accent, palette.onAccent));
    }
    const footerHead = (text) => block("P", null, [`TEXT ${q(text)}`, `CLASS "footer-head"`]);
    const socialChips = [
        ...(brief.socials?.facebook ? iconChip(ctx, "facebook", `${brief.name} on Facebook`, brief.socials.facebook, true) : []),
        ...(brief.socials?.instagram ? iconChip(ctx, "instagram", `${brief.name} on Instagram`, brief.socials.instagram, true) : []),
        ...(brief.contact?.whatsapp ? iconChip(ctx, "whatsapp", "Message on WhatsApp", whatsappHref(brief.contact.whatsapp, ctx.todos), true) : []),
    ];
    const footerCols = [
        ...block("DIV", null, [
            ...footerHead(brief.name),
            `P ${q(brief.tagline ?? ctx.pack.heroSub(brief).slice(0, 140))}`,
            ...socialChips,
        ]),
        ...block("DIV", null, [...footerHead("Pages"), ...block("NAV", null, ['ARIA "Footer"', ...ctx.pages.filter((pg) => pg.kind !== "404").flatMap((pg) => link(pg.label, pg.path))])]),
        ...block("DIV", null, [...footerHead(ctx.pack.serviceNounPlural[0]?.toUpperCase() + ctx.pack.serviceNounPlural.slice(1)), ...((brief.services ?? []).slice(0, 6).flatMap((sv) => link(sv.name, pagePath(ctx, "services"))))]),
    ];
    const contactCol = [...footerHead("Contact")];
    if (brief.contact?.phone)
        contactCol.push(...link(phoneDisplay(ctx), telHref(brief.contact.phone)));
    if (brief.contact?.email)
        contactCol.push(...link(brief.contact.email, `mailto:${brief.contact.email}`));
    if (addressOf(ctx))
        contactCol.push(`P ${q(addressOf(ctx))}`);
    if (brief.hoursText)
        contactCol.push(`P ${q(brief.hoursText)}`);
    contactCol.push(...link("Send an enquiry", pagePath(ctx, "contact")));
    footerCols.push(...block("DIV", null, contactCol));
    const legalPages = ctx.pages.filter((pg) => /privacy|terms|cancellation|refund/.test(pg.kind));
    const h1Base = Number.parseInt(design.typography.h1Size, 10) || 52;
    const h1Max = h1Base + (heroKind(ctx) === "editorial" ? 14 : heroKind(ctx) === "fullbleed" ? 10 : heroKind(ctx) === "magazine" ? 8 : 4);
    const h1Min = Math.max(34, Math.round(h1Max * 0.62));
    const h1Vw = heroKind(ctx) === "editorial" ? "7vw" : heroKind(ctx) === "fullbleed" ? "6.5vw" : heroKind(ctx) === "magazine" ? "6vw" : "5.5vw";
    const callbar = [];
    if (brief.contact?.phone) {
        callbar.push(...link(`Call ${phoneDisplay(ctx)}`, telHref(brief.contact.phone), [`BACKGROUND ${q(palette.brand)}`, `COLOR ${q(palette.onBrand)}`]));
    }
    if (brief.contact?.whatsapp) {
        callbar.push(...link("WhatsApp", whatsappHref(brief.contact.whatsapp, ctx.todos), [`BACKGROUND "#0B6E39"`, `COLOR "#FFFFFF"`]));
    }
    callbar.push(...link("Enquire", pagePath(ctx, "contact"), [`BACKGROUND ${q(darkSurface(ctx))}`, `COLOR "#FFFFFF"`]));
    const lines = [
        `// kelik: 3.13`,
        `// Shared layout generated by the Kelik engine: header, footer and`,
        `// mobile call bar live here once; pages supply the SLOT content.`,
        `LAYOUT "main"`,
        "",
        ...block("HEAD", null, [`LANGUAGE "English"`, `AUTHOR ${q(brief.name)}`]).map((l, i, arr) => (i === arr.length - 1 ? "END HEAD" : l)),
        "",
        ...block("STYLE", null, [
            `BACKGROUND TOKEN "paper"`,
            `COLOR TOKEN "ink"`,
            `FONT ${q(fontStack(brief.typography?.body ?? design.typography.body))}`,
            `SIZE "17px"`,
            `LINEHEIGHT "1.6"`,
            `WIDTH ${q(design.layout.contentWidth)}`,
            // Flow spacing (spec 3.9 spacing audit): generated pages
            // never rely on UA heading/paragraph margins.
            `SPACING "16px"`,
            ...block("BUTTON", null, [`BACKGROUND TOKEN "brand"`, `COLOR ${q(palette.onBrand)}`, `RADIUS ${q(design.layout.buttonRadius)}`, `SHADOW "soft"`, `WEIGHT "700"`]),
            ...block("LINK", null, [`COLOR ${q(textOn(palette.brand, palette.paper))}`, `WEIGHT "600"`]),
            ...block("HEADER", null, design.layout.headerDark
                ? [`BACKGROUND ${q(darkSurface(ctx))}`, `COLOR "#FFFFFF"`, `STICKY "true"`, `SHADOW "soft"`, `BORDERBOTTOM ${q(`3px solid ${palette.accent}`)}`]
                : [`BACKGROUND ${q(palette.paper)}`, `COLOR ${q(palette.ink)}`, `STICKY "true"`, `SHADOW "soft"`, `BORDERBOTTOM ${q(`1px solid ${palette.cardBorder}`)}`]),
            ...block("H1", null, [
                `FONT ${q(fontStack(brief.typography?.heading ?? design.typography.heading))}`,
                // Fluid display type: full size on desktop, never a
                // 60px headline squeezing a 390px phone.
                `SIZE ${q(`clamp(${h1Min}px,${h1Vw},${h1Max}px)`)}`,
                `WEIGHT ${q(design.typography.headingWeight)}`,
                `LINEHEIGHT "1.08"`,
                ...((() => {
                    const ls = design.typography.letterSpacing;
                    return ls && /^[0-9.]+(em|px)$/.test(ls) ? [`LETTERSPACING ${q(ls)}`] : [];
                })()),
                ...(design.typography.headingTransform === "uppercase"
                    ? [`TRANSFORM "uppercase"`] : []),
            ]),
            ...block("H2", null, [`FONT ${q(fontStack(brief.typography?.heading ?? design.typography.heading))}`, `SIZE ${q(design.tone === "premium" || design.tone === "calm" ? "clamp(28px,4vw,40px)" : "clamp(27px,3.6vw,36px)")}`, `WEIGHT ${q(design.typography.headingWeight)}`, `LINEHEIGHT "1.15"`]),
            ...block("H3", null, [`FONT ${q(fontStack(brief.typography?.heading ?? design.typography.heading))}`, `SIZE "20px"`, `WEIGHT "700"`, `LINEHEIGHT "1.3"`]),
            ...block("FOOTER", null, [
                `BACKGROUND ${q(darkSurface(ctx))}`,
                `COLOR "#FFFFFF"`,
                `PADDING "64px 0 32px"`,
                `BORDERTOP ${q(`3px solid ${palette.accent}`)}`,
            ]),
        ]).map((l, i, arr) => (i === arr.length - 1 ? "END STYLE" : l)),
        "",
        "BODY",
        ...indent(block("HEADER", null, headerChildren), 1),
        ...indent(block("MAIN", null, [`SLOT "content"`]), 1),
        ...indent(block("FOOTER", null, [
            ...block("COLUMNS", null, footerCols),
            ...block("DIV", null, [
                `CLASS "footer-bottom"`,
                `P ${q(`Copyright ${brief.name}. All rights reserved.`)}`,
                ...legalPages.flatMap((pg) => link(pg.label, pg.path)),
            ]),
            // No "Website built with Kelik." line (spec 3.10.1): the
            // proof badge (BADGE TRUE) is the single credit treatment.
        ]), 1),
        ...(callbar.length >= 2 ? indent(block("CALLBAR", null, callbar), 1) : []),
        ...(brief.features?.consent
            ? indent(block("CONSENT", null, [`TEXT "We use cookies to improve this website and measure visits. Analytics stays off until you accept."`]), 1)
            : []),
        ...(brief.features?.backToTop ? indent([`BACKTOTOP "Back to top"`], 1) : []),
        "END BODY",
        "",
        "END LAYOUT",
        "",
    ];
    return lines.join("\n");
}
function stylesFile(ctx) {
    const { palette, design } = ctx;
    const card = cardKind(ctx);
    const motion = motionKind(ctx);
    const transition = motion === "none"
        ? []
        : [`TRANSITION "transform 240ms ease, box-shadow 240ms ease, border-color 240ms ease"`];
    const hover = (lift, extra = []) => motion === "none" ? [] : block("HOVER", null, [`LIFT ${q(lift)}`, ...extra]);
    // Card surface that body ink passes AA on (dark ink on light
    // cards; a light-ink brief flips to dark cards with white text).
    const lightCard = (contrastRatio(palette.ink, "#FFFFFF") ?? 0) >= 4.5;
    const cardBg = !lightCard
        ? darkSurface(ctx)
        : card === "soft" ? lighten(palette.brand, 0.96) : "#FFFFFF";
    const cardFg = lightCard ? palette.ink : "#FFFFFF";
    const cardBorder = lightCard ? palette.cardBorder : "rgba(255,255,255,0.22)";
    const cardProps = {
        edge: [
            `BACKGROUND ${q(cardBg)}`, `COLOR ${q(cardFg)}`, `PADDING "26px"`,
            `BORDER ${q(`1px solid ${cardBorder}`)}`,
            `BORDERTOP ${q(`4px solid ${palette.accent}`)}`,
            `RADIUS ${q(design.layout.cardRadius)}`, `SHADOW "none"`, ...transition,
            ...hover("4px"),
        ],
        soft: [
            `BACKGROUND ${q(cardBg)}`, `COLOR ${q(cardFg)}`, `PADDING "30px"`,
            `BORDER ${q(`1px solid ${cardBorder}`)}`,
            `RADIUS ${q(design.layout.cardRadius)}`, `SHADOW "soft"`, ...transition,
            ...hover("3px"),
        ],
        pop: [
            `BACKGROUND ${q(cardBg)}`, `COLOR ${q(cardFg)}`, `PADDING "26px"`,
            `BORDER ${q(`2px solid ${lighten(palette.accent, 0.55)}`)}`,
            `RADIUS ${q(design.layout.cardRadius)}`, `SHADOW "soft"`, ...transition,
            ...hover("5px", [`SCALE "1.01"`]),
        ],
        line: [
            `BACKGROUND ${q(cardBg)}`, `COLOR ${q(cardFg)}`, `PADDING "24px"`,
            `BORDER ${q(`1px solid ${cardBorder}`)}`,
            `BORDERLEFT ${q(`4px solid ${palette.brand}`)}`,
            `RADIUS ${q(design.layout.cardRadius)}`, `SHADOW "none"`, ...transition,
            ...hover("2px"),
        ],
    };
    const dark = darkSurface(ctx);
    let ctaFrom = palette.brand;
    for (let i = 0; i < 14 && (contrastRatio("#FFFFFF", ctaFrom) ?? 0) < 4.5; i += 1)
        ctaFrom = darkenBy(ctaFrom, 0.16);
    const cls = (name, props) => block("CLASS", name, props);
    const extendsCls = (name, base, props) => [
        `CLASS ${q(name)} EXTENDS ${q(base)}`,
        ...indent(props, 1),
        "END",
    ];
    const lines = [
        `// kelik: 3.13`,
        `// Project class library generated by the Kelik engine.`,
        `// Card/band/hero styling follows this business's design plan`,
        `// (archetype ${design.archetype}, tone ${design.tone}, hero ${design.layout.hero}).`,
        ...block("STYLES", null, [
            // Section rhythm (spec 3.9 spacing audit).
            ...cls("section", [
                `PADDING ${q(design.layout.sectionPadding)}`,
                ...block("MOBILE", null, [`PADDING "36px 0"`]),
            ]),
            // Alternating band: tint, light gradient, or ruled paper —
            // chosen by the plan, always AA-safe for body ink.
            ...extendsCls("section-alt", "section", [
                `BACKGROUND ${q(bandKind(ctx) === "line" ? palette.paper : bandBackground(ctx))}`,
                ...(bandKind(ctx) === "line"
                    ? [`BORDERTOP ${q(`1px solid ${palette.cardBorder}`)}`, `BORDERBOTTOM ${q(`1px solid ${palette.cardBorder}`)}`]
                    : []),
            ]),
            ...cls("eyebrow", [
                `COLOR ${q(eyebrowColour(ctx, false))}`,
                `WEIGHT "800"`,
                `SIZE "13px"`,
                `LETTERSPACING "0.16em"`,
                `TRANSFORM "uppercase"`,
            ]),
            ...cls("hero-copy", [`MAXWIDTH "640px"`]),
            ...cls("hero-copy-dark", [`MAXWIDTH "760px"`, `COLOR "#FFFFFF"`]),
            ...cls("hero-editorial", [
                `MAXWIDTH "680px"`, `ALIGN "left"`,
                `BORDERLEFT ${q(`4px solid ${palette.accent}`)}`,
                `PADDINGLEFT "28px"`, `PADDINGTOP "12px"`, `PADDINGBOTTOM "8px"`,
                ...block("MOBILE", null, [`PADDINGLEFT "18px"`]),
            ]),
            ...cls("hero-centred", [
                `MAXWIDTH "840px"`, `MARGIN "0 auto"`, `ALIGN "center"`,
                `PADDINGTOP "20px"`, `PADDINGBOTTOM "8px"`,
            ]),
            ...cls("editorial-offset", [
                `MARGINTOP "36px"`,
                ...block("MOBILE", null, [`MARGINTOP "16px"`]),
            ]),
            ...cls("magazine-ticker", [
                `BACKGROUND ${q(dark)}`, `COLOR "#FFFFFF"`,
                `PADDING "10px 18px"`, `SIZE "13px"`, `WEIGHT "800"`,
                `LETTERSPACING "0.14em"`, `ALIGN "center"`,
                `MARGINBOTTOM "28px"`, `RADIUS ${q(design.layout.cardRadius)}`,
                ...block("MOBILE", null, [`SIZE "11px"`, `LETTERSPACING "0.05em"`, `PADDING "10px 12px"`]),
            ]),
            ...cls("service-row", [
                `DISPLAY "flex"`, `WRAP "true"`, `GAP "8px 28px"`,
                `BORDERTOP ${q(`1px solid ${palette.cardBorder}`)}`,
                `PADDING "22px 4px"`, `ALIGN "left"`,
            ]),
            ...cls("hero-sub", [`SIZE "19px"`, `LINEHEIGHT "1.65"`]),
            ...cls("section-head", [`MAXWIDTH "760px"`]),
            ...cls("section-head-centred", [
                `MAXWIDTH "760px"`, `MARGIN "0 auto"`, `ALIGN "center"`,
            ]),
            // Fill-frame photo frame: the IMAGE inside cover-crops.
            ...cls("hero-photo", [
                `RADIUS ${q(photoRadius(ctx))}`,
                ...(imageryTreatment(ctx) === "minimal"
                    ? [`SHADOW "none"`]
                    : [`SHADOW "card"`, `BORDER ${q(`1px solid ${palette.cardBorder}`)}`]),
                `OVERFLOW "hidden"`, `LINEHEIGHT "0"`,
            ]),
            ...cls("magazine-offset", [
                `WIDTH "72%"`, `MARGINLEFT "auto"`, `MARGINTOP "-56px"`,
                ...block("MOBILE", null, [`WIDTH "100%"`, `MARGINLEFT "0"`, `MARGINTOP "16px"`]),
            ]),
            ...cls("magazine-card", [
                `BACKGROUND ${q(palette.paper)}`, `COLOR ${q(palette.ink)}`,
                `PADDING "20px 22px"`, `RADIUS ${q(design.layout.cardRadius)}`,
                `BORDER ${q(`1px solid ${palette.cardBorder}`)}`, `SHADOW "card"`,
                `WIDTH "82%"`, `MARGINLEFT "24px"`, `MARGINTOP "-48px"`, `WEIGHT "700"`,
                ...block("MOBILE", null, [`WIDTH "auto"`, `MARGINLEFT "0"`, `MARGINTOP "16px"`]),
            ]),
            ...cls("stat-strip", [
                `DISPLAY "flex"`, `WRAP "true"`, `GAP "16px 24px"`,
                `BORDERTOP ${q(`1px solid ${palette.cardBorder}`)}`,
                `PADDINGTOP "24px"`, `MARGINTOP "8px"`,
            ]),
            ...cls("stat-strip-dark", [
                `DISPLAY "flex"`, `WRAP "true"`, `GAP "16px 24px"`,
                `BORDERTOP "1px solid rgba(255,255,255,0.28)"`,
                `PADDINGTOP "24px"`, `MARGINTOP "8px"`, `COLOR "#FFFFFF"`,
            ]),
            ...cls("stat", [`MINWIDTH "96px"`, `FLEXBASIS "26%"`, `FLEXGROW "1"`]),
            ...cls("stat-value", [
                `SIZE "34px"`, `WEIGHT "800"`, `LINEHEIGHT "1.1"`,
                `COLOR ${q(textOn(palette.brand, palette.paper))}`,
            ]),
            ...cls("stat-value-dark", [
                `SIZE "34px"`, `WEIGHT "800"`, `LINEHEIGHT "1.1"`,
                `COLOR ${q(textOn(palette.accent, dark))}`,
            ]),
            ...cls("trust-row", [
                `DISPLAY "flex"`, `WRAP "true"`, `GAP "12px"`,
                ...(heroKind(ctx) === "editorial" ? [`JUSTIFY "center"`] : []),
            ]),
            ...cls("trust-pill", [
                `BACKGROUND ${q(palette.paper)}`, `COLOR ${q(palette.ink)}`,
                `BORDER ${q(`1px solid ${palette.cardBorder}`)}`,
                `RADIUS "999px"`, `PADDING "10px 18px"`, `WEIGHT "600"`,
            ]),
            ...cls("card", [
                ...cardProps[card],
                ...block("MOBILE", null, [`PADDING "18px"`]),
            ]),
            ...extendsCls("stat-card", "card", [`ALIGN "center"`]),
            ...extendsCls("review-card", "card", [
                `BACKGROUND ${q(lightCard ? lighten(palette.brand, 0.96) : dark)}`,
            ]),
            ...extendsCls("review-dark", "card", [
                `BACKGROUND ${q(dark)}`, `COLOR "#FFFFFF"`,
                `BORDER "1px solid rgba(255,255,255,0.22)"`,
                `BORDERTOP ${q(`4px solid ${palette.accent}`)}`,
            ]),
            ...cls("review-quote", [
                `MAXWIDTH "780px"`, `MARGIN "0 auto"`, `ALIGN "center"`,
                `SIZE "22px"`, `LINEHEIGHT "1.55"`, `PADDING "12px 0"`,
                `FONT ${q(fontStack(ctx.brief.typography?.heading ?? design.typography.heading))}`,
            ]),
            ...cls("quote-mark", [
                `SIZE "56px"`, `LINEHEIGHT "0.6"`, `WEIGHT "800"`,
                `COLOR ${q(textOn(palette.accent, palette.paper))}`,
            ]),
            ...extendsCls("price-card", "card", []),
            ...extendsCls("price-popular", "card", [
                `BACKGROUND ${q(dark)}`, `COLOR "#FFFFFF"`,
                `BORDER ${q(`2px solid ${palette.accent}`)}`,
                `SHADOW "card"`, `MARGINTOP "-6px"`,
                ...block("MOBILE", null, [`MARGINTOP "0"`]),
            ]),
            ...cls("price-badge", [
                `BACKGROUND ${q((contrastRatio(palette.accent, dark) ?? 0) >= 2 ? palette.accent : palette.paper)}`,
                `COLOR ${q((contrastRatio(palette.accent, dark) ?? 0) >= 2 ? palette.onAccent : palette.ink)}`,
                `RADIUS "999px"`, `PADDING "6px 14px"`, `SIZE "13px"`,
                `WEIGHT "800"`, `WIDTH "fit"`, `TRANSFORM "uppercase"`,
                `LETTERSPACING "0.08em"`,
            ]),
            ...cls("price-amount", [`SIZE "36px"`, `WEIGHT "800"`, `LINEHEIGHT "1.15"`]),
            ...cls("price-line", [
                `SIZE "22px"`, `WEIGHT "800"`,
                `COLOR ${q(textOn(palette.brand, cardBg))}`,
            ]),
            ...cls("faq-card", [
                `BACKGROUND ${q(palette.paper)}`, `COLOR ${q(palette.ink)}`,
                `BORDER ${q(`1px solid ${palette.cardBorder}`)}`,
                `RADIUS ${q(design.layout.cardRadius)}`, `PADDING "10px 28px"`,
                `SHADOW "soft"`,
                ...block("MOBILE", null, [`PADDING "6px 18px"`]),
            ]),
            ...cls("table-card", [
                `BACKGROUND ${q(palette.paper)}`, `COLOR ${q(palette.ink)}`,
                `BORDER ${q(`1px solid ${palette.cardBorder}`)}`,
                `RADIUS ${q(design.layout.cardRadius)}`, `PADDING "8px 20px"`,
                `SHADOW "soft"`,
                ...block("MOBILE", null, [`PADDING "4px 10px"`]),
            ]),
            ...cls("form-card", [
                `BACKGROUND ${q(palette.paper)}`, `COLOR ${q(palette.ink)}`,
                `BORDER ${q(`1px solid ${palette.cardBorder}`)}`,
                `RADIUS ${q(design.layout.cardRadius)}`, `PADDING "28px"`,
                `SHADOW "soft"`,
                ...block("MOBILE", null, [`PADDING "20px"`]),
            ]),
            ...cls("cta-band", [
                `BACKGROUND ${q(`linear-gradient(135deg, ${ctaFrom}, ${dark})`)}`,
                `COLOR "#FFFFFF"`,
                `RADIUS ${q(design.layout.cardRadius)}`,
                `BORDERTOP ${q(`4px solid ${palette.accent}`)}`,
                `PADDING "48px 36px"`,
                `ALIGN "center"`,
                `SHADOW "card"`,
                ...transition,
                ...hover("3px"),
                ...block("MOBILE", null, [`PADDING "28px 20px"`]),
            ]),
            ...cls("footer-head", [
                `COLOR ${q(textOn(palette.accent, dark))}`,
                `SIZE "15px"`, `LETTERSPACING "0.1em"`, `TRANSFORM "uppercase"`,
            ]),
            ...cls("footer-bottom", [
                `BORDERTOP "1px solid rgba(255,255,255,0.2)"`,
                `PADDINGTOP "20px"`, `MARGINTOP "12px"`, `SIZE "14px"`,
            ]),
        ]).map((l, i, arr) => (i === arr.length - 1 ? "END STYLES" : l)),
        "",
    ];
    return lines.join("\n");
}
function ctaPartial(ctx) {
    const { brief, pack, palette } = ctx;
    const lines = sectionBlock([
        ...block("DIV", null, [
            `CLASS "cta-band"`,
            ...block("P", null, [
                `TEXT ${q((brief.location?.city ? `${brief.name} · ${brief.location.city}` : brief.name).toUpperCase())}`,
                `CLASS "eyebrow"`,
                `COLOR ${q(eyebrowColour(ctx, true))}`,
            ]),
            `H2 ${q(brief.finalCta?.headline ?? pack.cta)}`,
            `P ${q(brief.finalCta?.text ?? contactSummary(ctx))}`,
            ...pill(ctx, brief.finalCta?.cta ?? brief.hero?.primaryCta ?? pack.cta, pagePath(ctx, "contact"), palette.accent, palette.onAccent),
            ...(brief.contact?.whatsapp
                ? pill(ctx, "WhatsApp us", whatsappHref(brief.contact.whatsapp, ctx.todos), "#0B6E39", "#FFFFFF", [`ICON "whatsapp"`, `ICONSIZE "18px"`])
                : []),
            ...(brief.contact?.phone
                ? pill(ctx, `Call ${phoneDisplay(ctx)}`, telHref(brief.contact.phone), ghostOnDark(ctx), "#FFFFFF", [`BORDER "1px solid rgba(255,255,255,0.65)"`, `ICON "phone"`, `ICONSIZE "18px"`])
                : []),
        ]),
    ], fxLines(ctx, "section"));
    return `${lines.join("\n")}\n`;
}
/* ------------------------------------------------------------------ */
/* Assets, SEO files, TODO report                                      */
/* ------------------------------------------------------------------ */
function placeholderSvg(ctx, alt, index = 0) {
    const { brief, palette } = ctx;
    const initials = brief.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w.charAt(0).toUpperCase())
        .join("");
    // Subject text stays in the HTML alt/TODO, never painted
    // into the artwork — as a hero background it overlapped the
    // headline (Zain gym screenshot 2026-12-17).
    void alt;
    // Each generated artwork differs (gradient direction, accent
    // shapes) so sections do not repeat one placeholder image.
    const stops = [
        [palette.brand, palette.ink],
        [darkenBy(palette.accent, 0.15), palette.brand],
        [palette.ink, darkenBy(palette.secondary, 0.2)],
        [darkenBy(palette.brand, 0.25), darkenBy(palette.accent, 0.3)],
    ];
    const [from, to] = stops[index % stops.length];
    const cx = 220 + (index % 3) * 360;
    return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid slice">`,
        `  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`,
        `    <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>`,
        `  </linearGradient></defs>`,
        `  <rect width="1200" height="900" fill="url(#g)"/>`,
        `  <circle cx="${cx}" cy="190" r="150" fill="${palette.accent}" opacity="0.5"/>`,
        `  <circle cx="${1200 - cx}" cy="700" r="210" fill="#FFFFFF" opacity="0.14"/>`,
        `  <path d="M0 680 L420 470 L760 640 L1200 450 L1200 900 L0 900 Z" fill="#0B1220" opacity="0.42"/>`,
        `  <path d="M0 900 L520 620 L680 620 L1200 900 Z" fill="#0B1220" opacity="0.55"/>`,
        `  <text x="600" y="430" font-family="Arial, sans-serif" font-size="190" font-weight="bold" fill="#FFFFFF" opacity="0.92" text-anchor="middle">${escXml(initials)}</text>`,
        `  <text x="600" y="830" font-family="Arial, sans-serif" font-size="24" fill="#FFFFFF" opacity="0.75" text-anchor="middle">Generated artwork — replace with a real photo when available</text>`,
        `</svg>`,
        ``,
    ].join("\n");
}
function resolvePhotos(ctx, files) {
    // Brief asked for photographic imagery but supplied none:
    // generate relevant artwork per section (never a zero-image
    // premium site), flagged for owner review/replacement.
    const designSubjects = (() => {
        const imagery = ctx.design.imagery;
        if (imagery && typeof imagery === "object") {
            const subjects = imagery.subjects;
            if (Array.isArray(subjects))
                return subjects.filter((s) => typeof s === "string" && s.trim() !== "");
        }
        return [];
    })();
    if (!ctx.brief.photos || ctx.brief.photos.length === 0) {
        // No photos supplied: generate section artwork from the design
        // plan's imagery subjects (never a zero-image designed site),
        // flagged for replacement with real photography.
        const subjects = (typeof ctx.brief.imagery === "object" ? ctx.brief.imagery.subjects : undefined)
            ?? (designSubjects.length > 0
                ? designSubjects.map((s) => `${s} at ${ctx.brief.name}`)
                : [`${ctx.brief.name} hero image`, `${ctx.pack.serviceNounPlural} at ${ctx.brief.name}`, `About ${ctx.brief.name}`, `${ctx.brief.name} in ${ctx.brief.location?.city ?? "the local area"}`]);
        ctx.brief.photos = subjects.slice(0, 6).map((subject, i) => ({
            src: `assets/generated-${i + 1}.svg`,
            alt: subject,
        }));
        ctx.todos.push({ id: "imagery-generated", severity: "review", message: "No photos were supplied, so Kelik generated section artwork. Replace assets/generated-*.svg with real photography of the business when available." });
    }
    const photos = ctx.brief.photos ?? [];
    ctx.photoSrcs = photos.map((photo, i) => {
        if (photo.src.startsWith("https://"))
            return photo.src;
        if (photo.attached)
            return photo.src.replace(/^\//, "");
        const local = photo.src.replace(/^\//, "");
        if (local.toLowerCase().endsWith(".svg")) {
            files[local] = placeholderSvg(ctx, photo.alt, i);
            ctx.todos.push({
                id: `photo-placeholder-${i + 1}`,
                severity: "needed",
                message: `Photo "${local}" is a generated placeholder. Replace it with a real photo of the business (keep the same file name or update brief.json).`,
            });
            return local;
        }
        const svgPath = local.replace(/\.[^.]+$/, ".svg");
        files[svgPath] = placeholderSvg(ctx, photo.alt, i);
        ctx.todos.push({
            id: `photo-placeholder-${i + 1}`,
            severity: "needed",
            message: `Photo "${local}" was replaced by placeholder "${svgPath}". Add the real photo file and update brief.json photos[${i}].src.`,
        });
        return svgPath;
    });
}
function sitemapXml(ctx) {
    const origin = ctx.brief.domain ?? "https://example.com";
    const urls = ctx.pages
        .filter((p) => !/^404\.html?$/i.test(p.path))
        .map((p) => `  <url><loc>${cleanAbsoluteUrl(origin, p.path)}</loc></url>`);
    return [`<?xml version="1.0" encoding="UTF-8"?>`, `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`, ...urls, `</urlset>`, ``].join("\n");
}
function robotsTxt(ctx) {
    const origin = ctx.brief.domain ?? "https://example.com";
    return [`User-agent: *`, `Allow: /`, ``, `Sitemap: ${origin}/sitemap.xml`, ``].join("\n");
}
function todoReport(ctx) {
    const lines = [
        `# ${ctx.brief.name} — generated site TODOs`,
        ``,
        `Generated by the Kelik AI Website Generation Engine from brief.json.`,
        `The engine never invents prices or facts: everything below needs the`,
        `business owner's input or review before the site goes live.`,
        ``,
        `## Design chosen for ${ctx.brief.name}`,
        ``,
        `Industry read: ${ctx.design.archetype} · Audience: ${ctx.design.audience} · Tone: ${ctx.design.tone}`,
        ...ctx.design.rationale.map((r) => `- ${r}`),
        ``,
    ];
    const sorted = [...ctx.todos].sort((a, b) => a.id.localeCompare(b.id));
    if (sorted.length === 0) {
        lines.push(`No outstanding TODOs. Review the copy once, then deploy.`);
    }
    for (const todo of sorted) {
        lines.push(`- [ ] (${todo.severity}) ${todo.message}`);
    }
    lines.push(``, `## Always review`, ``, `- [ ] Read every page's copy for accuracy — template wording is a starting point, not a claim.`, `- [ ] Send a test enquiry through the contact form and confirm it arrives.`, ``);
    return lines.join("\n");
}
function collectTodos(ctx) {
    const { brief } = ctx;
    const add = (id, severity, message) => {
        if (!ctx.todos.some((t) => t.id === id))
            ctx.todos.push({ id, severity, message });
    };
    for (const service of brief.services ?? []) {
        if (!service.price) {
            add(`price-${slugifyName(service.name)}`, "needed", `Add a real price for "${service.name}" in brief.json (services[].price). The prices page currently says "Ask for a quote".`);
        }
        if (!service.description) {
            add(`service-copy-${slugifyName(service.name)}`, "review", `Add a one-line description for "${service.name}" in brief.json (services[].description).`);
        }
    }
    if (!brief.services || brief.services.length === 0) {
        add("services-missing", "needed", "Add the real services (with prices) to brief.json — services and prices pages are placeholders without them.");
    }
    if (!brief.photos || brief.photos.length === 0) {
        add("photos-missing", "needed", "Add real photos to brief.json (photos[].src + alt). Pages currently have no imagery.");
    }
    if (!brief.reviews || brief.reviews.length === 0) {
        add("reviews-missing", "review", "Add real customer reviews to brief.json (reviews[]) — never invent testimonials.");
    }
    if (!brief.contact?.phone && !brief.contact?.whatsapp && !brief.contact?.email) {
        add("contact-missing", "needed", "Add a phone, WhatsApp number or email to brief.json (contact) — visitors currently have no direct contact route.");
    }
    if (!brief.form?.web3formsKey && (!brief.form?.action || brief.form.action === "web3forms")) {
        add("form-key", "needed", "Create a free Web3Forms access key at web3forms.com and set brief.json form.web3formsKey (or set form.action to your own https endpoint). Until then the form cannot deliver enquiries.");
    }
    if (!brief.domain) {
        add("domain-missing", "needed", "Set brief.json domain to the site's real origin so sitemap.xml and robots.txt point at the right place.");
    }
    if (!brief.hours && !brief.hoursText) {
        add("hours-missing", "review", "Add opening hours to brief.json (hours + hoursText) so visitors and Google know when you are open.");
    }
    if (!brief.analytics) {
        add("analytics-missing", "review", "Add a GA4 measurement ID to brief.json (analytics) if you want visitor statistics.");
    }
    if (!brief.location?.areas && !brief.location?.city) {
        add("areas-missing", "review", "Add the areas you cover to brief.json (location.city / location.areas) for local search visibility.");
    }
}
/* ------------------------------------------------------------------ */
/* generateSite                                                        */
/* ------------------------------------------------------------------ */
/**
 * Generate a complete Kelik project from a brief. Pure: returns the
 * file map; use writeProjectFiles (engine/project-io) or the CLI to
 * put it on disk. Invalid briefs return ok:false with diagnostics.
 */
export function generateSite(input) {
    const validation = validateBrief(input, PACK_IDS);
    if (!validation.ok || validation.brief === null) {
        return { ok: false, files: {}, todos: [], diagnostics: validation.diagnostics, pack: null, pages: [], design: null };
    }
    const brief = validation.brief;
    const pack = getPack(brief.type);
    const labelFor = (slug) => slug.split("-").map((w) => (w ? w[0]?.toUpperCase() + w.slice(1) : w)).join(" ");
    let pages;
    if (!brief.pages || brief.pages.length === 0) {
        pages = [...pack.pages];
    }
    else {
        pages = [];
        for (const entry of brief.pages) {
            const slug = typeof entry === "string" ? entry : entry.slug;
            const known = pack.pages.find((pg) => pg.kind === slug)
                ?? (slug === "about-us" ? pack.pages.find((pg) => pg.kind === "about") : undefined)
                ?? (slug === "contact-us" ? pack.pages.find((pg) => pg.kind === "contact") : undefined)
                ?? (slug === "driving-lessons" || slug === "lessons" ? pack.pages.find((pg) => pg.kind === "services") : undefined)
                ?? (slug === "pricing" ? pack.pages.find((pg) => pg.kind === "prices") : undefined);
            if (known && typeof entry === "string") {
                pages.push(known);
                continue;
            }
            const obj = typeof entry === "string" ? { slug } : entry;
            const legal = /privacy|terms|cancellation|refund/.test(slug);
            pages.push({
                ...(known ?? {}),
                // Alias slugs (pricing -> prices, about-us -> about)
                // keep the pack kind so the page body (price table,
                // contact form) renders, with the user's own URL.
                kind: known ? known.kind : slug,
                file: known && slug === known.kind ? known.file : `${slug}.kelik`,
                path: known && slug === known.kind ? known.path : `${slug}.html`,
                label: obj.label ?? known?.label ?? labelFor(slug),
                title: obj.title, description: obj.description, heading: obj.heading,
                paragraphs: obj.paragraphs, service: obj.service,
                nav: obj.nav ?? (legal ? false : undefined),
            });
        }
    }
    // A real site gets a designed 404; a blank one-page admin site stays minimal.
    if (pages.length > 1 && !pages.some((pg) => pg.kind === "404")) {
        pages.push({ kind: "404", file: "404.kelik", path: "404.html", label: "Page not found", nav: false });
    }
    const todos = [];
    // Design-thinking stage: analyse the company, choose the
    // design, iterate if it scores generic — then generate.
    const design = designForBrief(brief);
    const palette = resolvePalette(brief, todos, design);
    const ctx = { brief, design, pack, palette, todos, pages, photoSrcs: [] };
    const files = {};
    resolvePhotos(ctx, files);
    collectTodos(ctx);
    const kelikJson = {
        name: slugifyName(brief.name),
        entry: "index.kelik",
        outDir: "dist",
        target: "html",
        layouts: { main: "layouts/main.kelik" },
        tokens: {
            brand: palette.brand,
            secondary: palette.secondary,
            accent: palette.accent,
            paper: palette.paper,
            light: palette.light,
            ink: palette.ink,
        },
        styles: "styles.kelik",
        pages: pages.map((p) => ({ file: p.file, path: p.path, label: p.label })),
    };
    if (brief.form?.web3formsKey) {
        kelikJson.forms = { web3formsKey: brief.form.web3formsKey };
    }
    files["kelik.json"] = stableJson(kelikJson);
    files["brief.json"] = stableJson(brief);
    files["design.json"] = stableJson(design);
    files["layouts/main.kelik"] = layoutFile(ctx);
    files["styles.kelik"] = stylesFile(ctx);
    files["partials/cta.kelik"] = ctaPartial(ctx);
    for (const page of pages) {
        files[page.file] = pageShell(ctx, page, pageTitle(ctx, page), pageDescription(ctx, page), pageBody(ctx, page));
    }
    files["sitemap.xml"] = sitemapXml(ctx);
    files["robots.txt"] = robotsTxt(ctx);
    files["TODO.md"] = todoReport(ctx);
    // Deterministic file order for byte-identical project listings.
    const ordered = {};
    for (const key of Object.keys(files).sort())
        ordered[key] = files[key];
    return {
        ok: true,
        files: ordered,
        todos: [...todos].sort((a, b) => a.id.localeCompare(b.id)),
        diagnostics: validation.diagnostics,
        pack: pack.id,
        pages,
        design,
    };
}
//# sourceMappingURL=generate.js.map