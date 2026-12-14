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
    const accent = brief.brand?.accent ?? design?.palette.accent ?? "#B45309";
    const paper = brief.brand?.background ?? design?.palette.paper ?? "#FFFFFF";
    const ink = brief.brand?.ink ?? design?.palette.ink ?? "#14213D";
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
    return {
        brand,
        accent,
        paper,
        ink,
        onBrand,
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
/**
 * Spec 3.11 Effects lines for a generated section. The hero gets
 * particles (brand colour) + a contrast-checked light gradient +
 * parallax; other sections get scroll reveal. Gradient stops are
 * lightened until body ink passes WCAG AA on both (KL3108-safe).
 */
function fxLines(ctx, kind) {
    // Design default (3.11 design bar): generated heroes are rich
    // by default — particles, a contrast-checked gradient, parallax
    // and reveal — unless the brief turns an effect off explicitly
    // (effects: { particles: false, ... }). Reduced-motion and
    // no-JS visitors still get the fully visible static page.
    const effects = ctx.brief.effects ?? {};
    const lines = [];
    if (kind === "hero") {
        const particles = effects.particles ?? { count: 50, linked: true };
        if (particles) {
            const opts = typeof particles === "object" ? particles : {};
            const parts = ["EFFECT PARTICLES"];
            parts.push(`COUNT "${opts.count ?? 50}"`);
            parts.push(`COLOR ${q(opts.color ?? (ctx.brief.features?.videoHero ? "#F5C66B" : ctx.palette.brand))}`);
            if (opts.speed)
                parts.push(`SPEED ${opts.speed}`);
            if (opts.linked)
                parts.push("LINKED");
            lines.push(parts.join(" "));
        }
        if (effects.gradient ?? true) {
            if (ctx.brief.features?.videoHero || ctx.design.layout.hero === "dark-band") {
                // Dark hero: gradient stops stay dark so white hero text
                // passes KL3108 (video sits above the gradient wash).
                lines.push(`EFFECT GRADIENT FROM ${q(ctx.palette.ink)} TO ${q(darkenBy(ctx.palette.brand, 0.25))} ANGLE "135"`);
            }
            else {
                let from = lighten(ctx.palette.brand, 0.9);
                let to = lighten(ctx.palette.accent, 0.9);
                // Move stops away from the ink luminance until both pass:
                // lighten for dark ink, darken for light ink.
                const inkLight = (contrastRatio(ctx.palette.ink, "#FFFFFF") ?? 21) < (contrastRatio(ctx.palette.ink, "#000000") ?? 21);
                for (let i = 0; i < 8 && ((contrastRatio(ctx.palette.ink, from) ?? 0) < 4.5 || (contrastRatio(ctx.palette.ink, to) ?? 0) < 4.5); i += 1) {
                    from = inkLight ? darkenBy(from, 0.35) : lighten(from, 0.35);
                    to = inkLight ? darkenBy(to, 0.35) : lighten(to, 0.35);
                }
                lines.push(`EFFECT GRADIENT FROM ${q(from)} TO ${q(to)} ANGLE "135"`);
            }
        }
        if (effects.parallax ?? true)
            lines.push('EFFECT PARALLAX DEPTH "0.3"');
        if (effects.reveal ?? true) {
            const words = typeof effects.reveal === "object" && effects.reveal.words;
            lines.push(words ? 'EFFECT REVEAL WORDS STAGGER "90"' : 'EFFECT REVEAL STAGGER "90"');
        }
    }
    else if (effects.reveal ?? true) {
        lines.push('EFFECT REVEAL STAGGER "90"');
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
function pill(text, url, background, color, radius = "999px") {
    return link(text, url, [`BACKGROUND ${q(background)}`, `COLOR ${q(color)}`, `PADDING "14px 26px"`, `RADIUS ${q(radius)}`]);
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
function ctaLinks(ctx, level) {
    const { brief, pack, palette } = ctx;
    const lines = [];
    lines.push(...pill(pack.cta, pagePath(ctx, "contact"), palette.brand, palette.onBrand));
    if (brief.contact?.whatsapp) {
        lines.push(...pill("WhatsApp us", whatsappHref(brief.contact.whatsapp, ctx.todos), "#128C4B", "#FFFFFF"));
    }
    if (brief.contact?.phone) {
        lines.push(...pill(`Call ${brief.contact.phone}`, telHref(brief.contact.phone), palette.ink, "#FFFFFF"));
    }
    return indent(lines, level);
}
function contactSummary(ctx) {
    const { brief } = ctx;
    const parts = [];
    if (brief.contact?.phone)
        parts.push(`Call ${brief.contact.phone}`);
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
function serviceCard(ctx, service) {
    const features = ctx.brief.features;
    const lines = [`H3 ${q(service.name)}`];
    lines.push(`P ${q(service.description ?? `Contact us for details about ${service.name.toLowerCase()}.`)}`);
    const facts = [];
    if (service.price)
        facts.push(service.price);
    if (service.duration)
        facts.push(service.duration);
    const detail = [];
    if (facts.length > 0)
        detail.push(`TEXT ${q(facts.join(" · "))}`);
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
        inner.push(...pill(ctx.pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand));
        lines.push(...block("MODAL", serviceSlug(service), inner));
    }
    return lines;
}
/** Spec 3.11: animated counters row (brief-supplied values only). */
function countersSection(ctx) {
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
                `CLASS "card"`,
                `COUNTER ${q(counter.value)}`,
                ...indent(props, 1),
                "END",
            ]);
        }
        return block("DIV", null, [`CLASS "card"`, ...inner]);
    });
    const rows = [];
    for (const row of chunkColumns(cells, 4)) {
        if (row.length === 1)
            rows.push(...row[0]);
        else
            rows.push(...block("COLUMNS", null, row.flat()));
    }
    return sectionBlock(rows, fxLines(ctx, "section"), [], true);
}
/** Spec 3.11: numbered process steps (honest generic process copy). */
function stepsSection(ctx) {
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
    return sectionBlock([`H2 "How it works"`, ...steps], fxLines(ctx, "section"));
}
/**
 * Spec 3.11 FAQ accordion built only from brief facts (areas,
 * hours, prices, contact routes) — answers never invent claims.
 */
function faqSection(ctx) {
    const { brief, pack } = ctx;
    const items = [];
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
    return sectionBlock([`H2 "Common questions"`, ...block("ACCORDION", null, items.flat())], fxLines(ctx, "section"), [], true);
}
function servicesGrid(ctx, services) {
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
function reviewsSection(ctx) {
    const reviews = ctx.brief.reviews ?? [];
    if (reviews.length === 0)
        return [];
    const cards = reviews.map((review) => {
        const lines = [`P ${q(`"${review.text}"`)}`];
        const attribution = review.rating
            ? `— ${review.author} · Rated ${review.rating}/5${review.source ? ` on ${review.source}` : ""}`
            : `— ${review.author}${review.source ? ` · ${review.source}` : ""}`;
        lines.push(`TEXT ${q(attribution)}`);
        return block("DIV", null, [`CLASS "review-card"`, ...lines]);
    });
    const grid = [];
    for (const row of chunkColumns(cards)) {
        if (row.length === 1)
            grid.push(...row[0]);
        else
            grid.push(...block("COLUMNS", null, row.flat()));
    }
    return sectionBlock([`H2 "What customers say"`, ...grid], fxLines(ctx, "section"), [], true);
}
function areasSection(ctx) {
    const areas = ctx.brief.location?.areas ?? [];
    if (areas.length === 0 && !ctx.brief.location?.city)
        return [];
    const cityName = ctx.brief.location?.city;
    const intro = areas.length > 0
        ? `We cover ${cityName ? `${cityName} and the surrounding areas` : "the local area"}, including:`
        : `We cover ${cityName} and the surrounding areas.`;
    // Spec 3.11 sticky-split locations: the heading column sticks
    // while the area list scrolls beside it.
    if (ctx.brief.features?.stickyLocations && areas.length >= 2) {
        const left = block("DIV", null, [
            `H2 "Areas we cover"`,
            `P ${q(intro)}`,
            ...pill(ctx.pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand),
        ]);
        const right = block("DIV", null, [
            ...block("LIST", null, areas.map((a) => `ITEM ${q(a)}`)),
            `P "Not sure if we cover your street? Send the form and we will confirm."`,
        ]);
        return [
            "SECTION STICKY",
            ...indent([`CLASS "section"`, ...fxLines(ctx, "section"), ...left, ...right], 1),
            "END",
        ];
    }
    const lines = [`H2 "Areas we cover"`, `P ${q(intro)}`];
    if (areas.length > 0) {
        lines.push(...block("LIST", null, areas.map((a) => `ITEM ${q(a)}`)));
    }
    return sectionBlock(lines, fxLines(ctx, "section"));
}
function photoBlock(ctx, index, caption) {
    const photo = (ctx.brief.photos ?? [])[index];
    if (!photo)
        return [];
    const lines = block("IMAGE", null, [
        `SOURCE ${q(ctx.photoSrcs[index])}`,
        `ALT ${q(photo.alt)}`,
        `HEIGHT "360px"`,
        `RADIUS ${q(ctx.design.layout.cardRadius)}`,
    ]);
    if (caption && photo.caption)
        lines.push(`TEXT ${q(photo.caption)}`);
    return lines;
}
/* ------------------------------------------------------------------ */
/* Page builders                                                       */
/* ------------------------------------------------------------------ */
function homeBody(ctx) {
    const { brief, pack } = ctx;
    const features = brief.features;
    const lines = [];
    const eyebrow = brief.tagline ?? `${pack.label}${brief.location?.city ? ` · ${brief.location.city}` : ""}`;
    const heroVariant = features?.videoHero ? "split" : ctx.design.layout.hero;
    const heroText = [
        ...block("P", null, [`TEXT ${q(eyebrow)}`, `CLASS "eyebrow"`, ...(heroVariant === "dark-band" ? [`COLOR ${q(ctx.palette.accent)}`] : [])]),
        `H1 ${q(pack.heroHeadline(brief))}`,
        `P ${q(pack.heroSub(brief))}`,
        ...ctaLinks(ctx, 0),
    ];
    const heroPhoto = features?.videoHero ? [] : photoBlock(ctx, 0, false);
    const heroFx = fxLines(ctx, "hero");
    // WORDS reveal needs leaf text children (KL3120): with a photo
    // column the words live on the text DIV, not the SECTION.
    const wordsLine = heroFx.find((l) => l.includes("REVEAL WORDS"));
    const sectionFx = heroPhoto.length > 0 && wordsLine ? heroFx.filter((l) => l !== wordsLine) : heroFx;
    const heroProps = [
        ...videoHeroProps(ctx),
        ...(heroVariant === "dark-band" && !features?.videoHero
            ? [`BACKGROUND ${q(ctx.palette.ink)}`, `COLOR "#FFFFFF"`]
            : []),
        ...(heroVariant === "centred" ? [`ALIGN "center"`] : []),
    ];
    lines.push(...sectionBlock(heroVariant === "split" && heroPhoto.length > 0
        ? [
            ...block("COLUMNS", null, [
                ...block("DIV", null, [...(wordsLine ? [wordsLine] : []), ...heroText]),
                ...block("DIV", null, [...block("DIV", null, [`CLASS "hero-photo"`, ...heroPhoto])]),
            ]),
        ]
        : [...heroText, ...(heroPhoto.length > 0 ? heroPhoto : [])], sectionFx, heroProps));
    // Design plan section order (spec 3.12): segments are built
    // once, then emitted in the order chosen for this business.
    const segments = {
        counters: countersSection(ctx),
        services: [], steps: [], why: [], reviews: [], faq: [], areas: [],
    };
    const services = brief.services ?? [];
    if (services.length > 0) {
        if (features?.peekCarousel && (brief.photos ?? []).length >= 2) {
            const slides = (brief.photos ?? []).map((photo, i) => block("SLIDE", null, [
                `SOURCE ${q(ctx.photoSrcs[i])}`,
                `ALT ${q(photo.alt)}`,
                ...(photo.caption ? [`CAPTION ${q(photo.caption)}`] : []),
            ]));
            segments.services.push(...sectionBlock([
                `H2 ${q(pack.servicesHeading(brief))}`,
                `P ${q(pack.servicesIntro(brief))}`,
                ...block("CAROUSEL", null, ["PEEK TRUE", `HEIGHT "320px"`, ...slides.flat()]),
                ...servicesGrid(ctx, services.slice(0, 3)),
                ...link(`See all ${pack.serviceNounPlural}`, pagePath(ctx, "services")),
            ], fxLines(ctx, "section")));
        }
        else {
            segments.services.push(...sectionBlock([
                `H2 ${q(pack.servicesHeading(brief))}`,
                `P ${q(pack.servicesIntro(brief))}`,
                ...servicesGrid(ctx, services.slice(0, 3)),
                ...link(`See all ${pack.serviceNounPlural}`, pagePath(ctx, "services")),
            ], fxLines(ctx, "section")));
        }
    }
    segments.steps = stepsSection(ctx);
    if (features?.videoLightbox && features.videoHero) {
        const poster = features.videoHero.poster ?? ctx.photoSrcs[0];
        lines.push(...sectionBlock([
            `H2 "See us in action"`,
            ...block("VIDEO", null, [
                `SOURCE ${q(features.videoHero.src)}`,
                ...(poster ? [`POSTER ${q(poster)}`] : []),
                `TITLE ${q(`${brief.name} video`)}`,
                "LIGHTBOX TRUE",
            ]),
        ], fxLines(ctx, "section")));
    }
    segments.why = sectionBlock([
        `H2 ${q(pack.whyHeading(brief))}`,
        ...block("LIST", null, pack.whyItems(brief).map((item) => `ITEM ${q(item)}`)),
    ], fxLines(ctx, "section"));
    segments.reviews = reviewsSection(ctx);
    segments.faq = faqSection(ctx);
    segments.areas = areasSection(ctx);
    for (const key of ctx.design.layout.sectionOrder) {
        lines.push(...(segments[key] ?? []));
    }
    lines.push(...serviceModals(ctx));
    lines.push(`INCLUDE "partials/cta.kelik"`);
    return lines;
}
function servicesBody(ctx) {
    const { brief, pack } = ctx;
    const lines = [
        ...sectionBlock([
            `H1 ${q(pack.servicesHeading(brief))}`,
            `P ${q(pack.servicesIntro(brief))}`,
        ]),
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
            inner.push(...pill(pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand));
            return block("TAB", service.name, inner);
        });
        lines.push(...sectionBlock([...block("TABS", null, ['AUTO "5000"', ...tabs.flat()])], fxLines(ctx, "section")));
    }
    else {
        for (const service of services) {
            const inner = [`H2 ${q(service.name)}`];
            inner.push(`P ${q(service.description ?? `Contact us for details about ${service.name.toLowerCase()} — we will explain exactly what is included before you book.`)}`);
            const facts = [];
            if (service.price)
                facts.push(`Price: ${service.price}`);
            if (service.duration)
                facts.push(`Duration: ${service.duration}`);
            if (facts.length > 0)
                inner.push(`P ${q(facts.join(" · "))}`);
            inner.push(...pill(pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand));
            lines.push(...sectionBlock(inner, fxLines(ctx, "section")));
        }
    }
    const photos = brief.photos ?? [];
    if (photos.length > 1 && brief.features?.mosaic) {
        const tiles = photos.map((photo, i) => block("IMAGE", null, [
            `SOURCE ${q(ctx.photoSrcs[i])}`,
            `ALT ${q(photo.alt)}`,
            ...(photo.caption ? [`CAPTION ${q(photo.caption)}`] : []),
        ]));
        lines.push(...sectionBlock([`H2 "Gallery"`, ...block("MOSAIC", null, tiles.flat())], fxLines(ctx, "section")));
    }
    else if (photos.length > 1) {
        const gallery = [`H2 "Gallery"`];
        for (const row of chunkColumns(photos.map((_, i) => i))) {
            if (row.length === 1) {
                gallery.push(...photoBlock(ctx, row[0], true));
            }
            else {
                gallery.push(...block("COLUMNS", null, row.flatMap((i) => block("DIV", null, photoBlock(ctx, i, true)))));
            }
        }
        lines.push(...sectionBlock(gallery, fxLines(ctx, "section")));
    }
    lines.push(`INCLUDE "partials/cta.kelik"`);
    return lines;
}
function pricesBody(ctx) {
    const { brief, pack } = ctx;
    const inner = [
        `H1 "Prices"`,
        `P ${q(`Clear pricing for our ${pack.serviceNounPlural} — the price you see is the price you pay, agreed before we start.`)}`,
    ];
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
        inner.push(...block("TABLE", null, rows));
        inner.push(`P "Not sure which option suits you? Send the form or call us and we will talk it through — no obligation."`);
    }
    const lines = [...sectionBlock(inner)];
    lines.push(`INCLUDE "partials/cta.kelik"`);
    return lines;
}
function aboutBody(ctx) {
    const { brief, pack } = ctx;
    const inner = [`H1 ${q(`About ${brief.name}`)}`];
    for (const paragraph of pack.aboutParagraphs(brief)) {
        if (paragraph.trim() !== "")
            inner.push(`P ${q(paragraph)}`);
    }
    if (brief.established)
        inner.push(`P ${q(`Established in ${brief.established}.`)}`);
    inner.push(...photoBlock(ctx, brief.photos && brief.photos.length > 1 ? 1 : 0, true));
    const lines = [...sectionBlock(inner)];
    if (brief.hoursText) {
        lines.push(...sectionBlock([`H2 "Opening hours"`, `P ${q(brief.hoursText)}`]));
    }
    lines.push(...reviewsSection(ctx));
    lines.push(...areasSection(ctx));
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
    const nameField = block("INPUT", null, [`TYPE "TEXT"`, `NAME "Full Name"`, `PLACEHOLDER "Your name"`, "REQUIRED TRUE"]);
    const phoneField = block("INPUT", null, [`TYPE "TEL"`, `NAME "Phone"`, `PLACEHOLDER "Your phone number"`, "REQUIRED TRUE"]);
    const emailField = block("INPUT", null, [`TYPE "EMAIL"`, `NAME "Email"`, `PLACEHOLDER "you@example.co.uk"`]);
    const extraFields = [];
    for (const extra of pack.extraFields) {
        const inner = [`TYPE ${q(extra.type)}`, `NAME ${q(extra.name)}`, `PLACEHOLDER ${q(extra.placeholder)}`];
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
    const lines = [
        ...sectionBlock([
            `H1 ${q(pack.cta)}`,
            `P ${q(contactSummary(ctx))}`,
            ...formBlock(ctx),
        ]),
    ];
    const details = [`H2 "Contact details"`];
    if (brief.contact?.phone) {
        details.push(`P ${q(`Phone: ${brief.contact.phone}`)}`);
        details.push(...pill(`Call ${brief.contact.phone}`, telHref(brief.contact.phone), ctx.palette.ink, "#FFFFFF"));
    }
    if (brief.contact?.whatsapp) {
        details.push(...pill("Message on WhatsApp", whatsappHref(brief.contact.whatsapp, ctx.todos), "#128C4B", "#FFFFFF"));
    }
    if (brief.contact?.email) {
        details.push(`P ${q(`Email: ${brief.contact.email}`)}`);
        details.push(...link(brief.contact.email, `mailto:${brief.contact.email}`));
    }
    if (brief.location?.address)
        details.push(`P ${q(brief.location.address)}`);
    if (brief.hoursText)
        details.push(`P ${q(`Opening hours: ${brief.hoursText}`)}`);
    if (brief.socials?.facebook)
        details.push(...link("Facebook", brief.socials.facebook));
    if (brief.socials?.instagram)
        details.push(...link("Instagram", brief.socials.instagram));
    lines.push(...sectionBlock(details));
    lines.push(...areasSection(ctx));
    return lines;
}
function pageTitle(ctx, page) {
    const { brief, pack } = ctx;
    const citySuffix = brief.location?.city ? ` in ${brief.location.city}` : "";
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
    }
}
function pageDescription(ctx, page) {
    const { brief, pack } = ctx;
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
    }
}
/* ------------------------------------------------------------------ */
/* Layout, styles, partials                                            */
/* ------------------------------------------------------------------ */
/** System font stack for a planned family: designed type with no
 * external download, so generated sites work offline and QA stays
 * clean. The named family is used when the visitor has it. */
function fontStack(family) {
    const serif = ["Playfair Display", "Fraunces", "Cormorant Garamond", "Source Serif 4", "DM Serif Display", "Libre Baskerville"];
    const condensed = ["Oswald", "Barlow Condensed", "Archivo"];
    if (serif.includes(family))
        return `${family}, Georgia, 'Times New Roman', serif`;
    if (condensed.includes(family))
        return `${family}, 'Arial Narrow', Arial, sans-serif`;
    return `${family}, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`;
}
function layoutFile(ctx) {
    const { brief, palette, design } = ctx;
    const navBlock = brief.features?.megaMenu
        ? block("NAV", null, [
            'ARIA "Primary"',
            "MEGA TRUE",
            ...block("DIV", null, [
                `H3 "Pages"`,
                ...ctx.pages.flatMap((p) => link(p.label, p.path)),
            ]),
            ...block("DIV", null, [
                `H3 "Contact"`,
                ...(brief.contact?.phone ? link(`Call ${brief.contact.phone}`, telHref(brief.contact.phone)) : []),
                ...(brief.contact?.email ? link(brief.contact.email, `mailto:${brief.contact.email}`) : []),
                ...link("Send an enquiry", pagePath(ctx, "contact")),
            ]),
            ...block("DIV", null, [
                "FEATURED TRUE",
                `H3 ${q(ctx.pack.cta)}`,
                `P ${q(contactSummary(ctx))}`,
                ...pill(ctx.pack.cta, pagePath(ctx, "contact"), palette.brand, palette.onBrand),
            ]),
        ])
        : block("NAV", null, ['ARIA "Primary"', "PAGES"]);
    const headerChildren = [
        ...link(brief.name, "index.html", [`SIZE "20px"`, `WEIGHT "800"`, `COLOR ${q(design.layout.headerDark ? "#FFFFFF" : palette.ink)}`]),
        ...navBlock,
    ];
    if (brief.contact?.phone) {
        headerChildren.push(...pill(`Call ${brief.contact.phone}`, telHref(brief.contact.phone), palette.brand, palette.onBrand));
    }
    const footerCols = [
        ...block("DIV", null, [
            `H3 ${q(brief.name)}`,
            `P ${q(brief.tagline ?? ctx.pack.heroSub(brief).slice(0, 140))}`,
        ]),
        ...block("DIV", null, [`H3 "Pages"`, ...block("NAV", null, ['ARIA "Footer"', "PAGES"])]),
    ];
    const contactCol = [`H3 "Contact"`];
    if (brief.contact?.phone)
        contactCol.push(`P ${q(brief.contact.phone)}`);
    if (brief.contact?.email)
        contactCol.push(`P ${q(brief.contact.email)}`);
    if (brief.hoursText)
        contactCol.push(`P ${q(brief.hoursText)}`);
    contactCol.push(...link("Send an enquiry", pagePath(ctx, "contact")));
    footerCols.push(...block("DIV", null, contactCol));
    const callbar = [];
    if (brief.contact?.phone) {
        callbar.push(...link(`Call ${brief.contact.phone}`, telHref(brief.contact.phone), [`BACKGROUND ${q(palette.brand)}`, `COLOR ${q(palette.onBrand)}`]));
    }
    if (brief.contact?.whatsapp) {
        callbar.push(...link("WhatsApp", whatsappHref(brief.contact.whatsapp, ctx.todos), [`BACKGROUND "#128C4B"`, `COLOR "#FFFFFF"`]));
    }
    callbar.push(...link("Enquire", pagePath(ctx, "contact"), [`BACKGROUND ${q(palette.ink)}`, `COLOR "#FFFFFF"`]));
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
            `FONT ${q(fontStack(design.typography.body))}`,
            `SIZE "17px"`,
            `LINEHEIGHT "1.6"`,
            `WIDTH ${q(design.layout.contentWidth)}`,
            // Flow spacing (spec 3.9 spacing audit): generated pages
            // never rely on UA heading/paragraph margins.
            `SPACING "16px"`,
            ...block("BUTTON", null, [`BACKGROUND TOKEN "brand"`, `COLOR ${q(palette.onBrand)}`, `RADIUS ${q(design.layout.buttonRadius)}`, `SHADOW "soft"`]),
            ...block("LINK", null, [`COLOR TOKEN "brand"`]),
            ...block("HEADER", null, design.layout.headerDark ? [`BACKGROUND TOKEN "ink"`, `COLOR "#FFFFFF"`, `STICKY "true"`] : [`BACKGROUND ${q(palette.paper)}`, `COLOR ${q(palette.ink)}`, `STICKY "true"`]),
            ...block("H1", null, [`FONT ${q(fontStack(design.typography.heading))}`, `SIZE ${q(design.typography.h1Size)}`, `WEIGHT ${q(design.typography.headingWeight)}`, `LINEHEIGHT "1.12"`]),
            ...block("H2", null, [`FONT ${q(fontStack(design.typography.heading))}`, `SIZE "34px"`, `WEIGHT ${q(design.typography.headingWeight)}`, `LINEHEIGHT "1.2"`]),
            ...block("H3", null, [`FONT ${q(fontStack(design.typography.heading))}`, `SIZE "20px"`, `WEIGHT "700"`, `LINEHEIGHT "1.3"`]),
            ...block("FOOTER", null, [`BACKGROUND TOKEN "ink"`, `COLOR "#FFFFFF"`, `PADDING "48px 0 32px"`]),
        ]).map((l, i, arr) => (i === arr.length - 1 ? "END STYLE" : l)),
        "",
        "BODY",
        ...indent(block("HEADER", null, headerChildren), 1),
        ...indent(block("MAIN", null, [`SLOT "content"`]), 1),
        ...indent(block("FOOTER", null, [
            ...block("COLUMNS", null, footerCols),
            `P ${q(`Copyright ${brief.name}. All rights reserved.`)}`,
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
    const lines = [
        `// kelik: 3.13`,
        `// Project class library generated by the Kelik engine.`,
        ...block("STYLES", null, [
            // Section rhythm (spec 3.9 spacing audit): every generated
            // section breathes 48px top/bottom (32px on mobile).
            ...block("CLASS", "section", [
                `PADDING ${q(design.layout.sectionPadding)}`,
                ...block("MOBILE", null, [`PADDING "36px 0"`]),
            ]),
            // Alternating band rhythm (3.11 design bar): every other
            // section sits on a soft mist band so pages read designed,
            // not wireframed.
            `CLASS "section-alt" EXTENDS "section"`,
            `    BACKGROUND ${q(lighten(palette.brand, 0.94))}`,
            "END",
            ...block("CLASS", "eyebrow", [
                `COLOR TOKEN "brand"`,
                `WEIGHT "700"`,
                `SIZE "14px"`,
                `LETTERSPACING "0.14em"`,
            ]),
            ...block("CLASS", "hero-photo", [
                `RADIUS ${q(design.layout.cardRadius)}`,
                `SHADOW "soft"`,
                `BORDER ${q(`1px solid ${palette.cardBorder}`)}`,
            ]),
            ...block("CLASS", "card", [
                `BACKGROUND "#FFFFFF"`,
                `BORDER ${q(`1px solid ${palette.cardBorder}`)}`,
                `RADIUS ${q(design.layout.cardRadius)}`,
                `PADDING "26px"`,
                `SHADOW "soft"`,
                ...block("HOVER", null, [`LIFT "3px"`]),
                ...block("MOBILE", null, [`PADDING "18px"`]),
            ]),
            `CLASS "review-card" EXTENDS "card"`,
            `    BACKGROUND "#F7FAFC"`,
            "END",
            ...block("CLASS", "cta-band", [
                `BACKGROUND TOKEN "brand"`,
                `COLOR ${q(palette.onBrand)}`,
                `RADIUS ${q(design.layout.cardRadius)}`,
                `PADDING "32px"`,
                `ALIGN "center"`,
                ...block("MOBILE", null, [`PADDING "22px"`]),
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
            `H2 ${q(pack.cta)}`,
            `P ${q(contactSummary(ctx))}`,
            ...pill(pack.cta, pagePath(ctx, "contact"), "#FFFFFF", palette.ink),
            ...(brief.contact?.whatsapp
                ? pill("WhatsApp us", whatsappHref(brief.contact.whatsapp, ctx.todos), "#128C4B", "#FFFFFF")
                : []),
        ]),
    ]);
    return `${lines.join("\n")}\n`;
}
/* ------------------------------------------------------------------ */
/* Assets, SEO files, TODO report                                      */
/* ------------------------------------------------------------------ */
function placeholderSvg(ctx, alt) {
    const { brief, palette } = ctx;
    const initials = brief.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w.charAt(0).toUpperCase())
        .join("");
    const label = alt.length > 60 ? `${alt.slice(0, 57)}...` : alt;
    return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">`,
        `  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`,
        `    <stop offset="0" stop-color="${palette.brand}"/><stop offset="1" stop-color="${palette.ink}"/>`,
        `  </linearGradient></defs>`,
        `  <rect width="1200" height="800" fill="url(#g)"/>`,
        `  <text x="600" y="390" font-family="Arial, sans-serif" font-size="180" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${escXml(initials)}</text>`,
        `  <text x="600" y="470" font-family="Arial, sans-serif" font-size="34" fill="#FFFFFF" text-anchor="middle">${escXml(label)}</text>`,
        `  <text x="600" y="740" font-family="Arial, sans-serif" font-size="24" fill="#FFFFFF" opacity="0.75" text-anchor="middle">Placeholder image — replace with a real photo</text>`,
        `</svg>`,
        ``,
    ].join("\n");
}
function resolvePhotos(ctx, files) {
    const photos = ctx.brief.photos ?? [];
    ctx.photoSrcs = photos.map((photo, i) => {
        if (photo.src.startsWith("https://"))
            return photo.src;
        if (photo.attached)
            return photo.src.replace(/^\//, "");
        const local = photo.src.replace(/^\//, "");
        if (local.toLowerCase().endsWith(".svg")) {
            files[local] = placeholderSvg(ctx, photo.alt);
            ctx.todos.push({
                id: `photo-placeholder-${i + 1}`,
                severity: "needed",
                message: `Photo "${local}" is a generated placeholder. Replace it with a real photo of the business (keep the same file name or update brief.json).`,
            });
            return local;
        }
        const svgPath = local.replace(/\.[^.]+$/, ".svg");
        files[svgPath] = placeholderSvg(ctx, photo.alt);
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
    const wanted = brief.pages ? new Set(brief.pages) : null;
    const pages = pack.pages.filter((p) => wanted === null || wanted.has(p.kind));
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
            accent: palette.accent,
            paper: palette.paper,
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