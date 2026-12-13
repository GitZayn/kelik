/**
 * Kelik Studio — full theme apply (pure, browser-safe).
 *
 * Applying a theme is a restructure, not a recolour:
 *  - the homepage's existing sections are reordered into the
 *    theme's homepage section order (hero first, then the theme's
 *    services/gallery/reviews/… slots, call-to-action last).
 *    Every section and every word is kept exactly once — sections
 *    are matched to theme slots by what they already contain
 *    (headings, accordion, prices, reviews…), never rewritten,
 *    and unmatched sections keep their relative order.
 *  - sections/header/footer/shop/blog blocks are given the theme's
 *    classes (hero, section/section-alt, cta-band, site-header,
 *    site-footer, shop-grid/product-card/product-price,
 *    blog-grid/post-card/post-meta, shop-theme) and the inline
 *    background/colour/padding/alignment props that would fight
 *    the theme are removed from those blocks, so the theme CSS
 *    actually wins in the compiled page.
 *  - the theme class library (themeClassSpecs) is the single
 *    source for both the editor Studio (themes.ts turns specs
 *    into ClassDefNodes for the styles file/layout) and the
 *    hosted Studio (which installs the referenced classes into
 *    each page's STYLES block as text). It includes the shop and
 *    blog hook classes (k-shop-grid/k-shop-card/k-shop-price/
 *    k-shop-photo/k-shop-badge, k-bind-rows) whose built-in
 *    defaults are :where() rules, so these theme rules override
 *    them in the compiled CSS.
 *
 * No Node, no DOM: the same module runs in tests, the editor
 * backend and the hosted browser Studio.
 */
/** Structure for any preset; legacy/imported presets get a derived one. */
export function themeStructureOf(preset) {
    if (preset.structure)
        return JSON.parse(JSON.stringify(preset.structure));
    return {
        hero: { type: "standard-hero", composition: "single-column", align: preset.layout.headingAlign },
        header: { style: `legacy-${preset.layout.header}`, align: "left" },
        footer: { style: "standard-footer", align: "left" },
        homepageSections: ["hero", "services", "reviews", "cta"],
        image: { treatment: "standard-frame", aspect: "4/3", gradientAngle: 135, pattern: "none" },
        typography: { headingTransform: "none", headingStyle: "normal", bodyLineHeight: "1.65" },
        shop: { layout: "standard-grid", columns: 3, cardStyle: "standard-card", priceStyle: "standard-price" },
        blog: { layout: "standard-cards", columns: 3, cardStyle: "standard-card", metaStyle: "standard-meta" },
    };
}
/** Header/footer colours per structure style (all contrast-safe pairs). */
export function themeChromeColoursOf(preset, palette) {
    const style = themeStructureOf(preset).header.style;
    const foot = themeStructureOf(preset).footer.style;
    const header = style === "ink-banner-accent-rule"
        ? { bg: palette.ink, fg: palette.paper, border: `6px solid ${palette.accent}` }
        : style === "corporate-brand-bar"
            ? { bg: palette.brand, fg: palette.onBrand, border: `3px solid ${palette.accent}` }
            : style === "dark-stage-bar"
                ? { bg: "#0B1220", fg: "#EAF1FF", border: `1px solid ${palette.brand}` }
                : style === "masthead-hairline"
                    ? { bg: palette.paper, fg: palette.ink, border: `3px solid ${palette.ink}` }
                    : style === "soft-paper-bar"
                        ? { bg: palette.surface, fg: palette.ink, border: `1px solid ${palette.accent}` }
                        : { bg: palette.paper, fg: palette.ink, border: "0px solid transparent" };
    const footer = foot === "brand-cta-footer"
        ? { bg: palette.brand, fg: palette.onBrand, border: `6px solid ${palette.accent}` }
        : foot === "single-line-inverse" || foot === "corporate-columns"
            ? { bg: palette.ink, fg: palette.paper, border: `3px solid ${palette.accent}` }
            : foot === "dark-terminal"
                ? { bg: palette.surface, fg: palette.ink, border: `1px solid ${palette.brand}` }
                : foot === "warm-contact-card"
                    ? { bg: palette.surface, fg: palette.ink, border: `1px solid ${palette.accent}` }
                    : { bg: palette.surface, fg: palette.ink, border: `3px solid ${palette.ink}` };
    return {
        headerBg: header.bg, headerFg: header.fg, headerBorder: header.border,
        footerBg: footer.bg, footerFg: footer.fg, footerBorder: footer.border,
    };
}
/** Human label for a homepage section slug — internal ids such as
 * "lead-story" are build data and must never reach the screen. */
export function themeSectionLabel(slug) {
    const labels = {
        hero: "Welcome", "lead-story": "Lead story", "pull-quote": "Reader quote",
        "article-index": "Latest articles", "newsletter-cta": "Newsletter signup",
        "product-grid": "Shop the range", "offer-band": "Special offer",
        reviews: "Customer reviews", faq: "Questions answered", cta: "Get started",
        gallery: "Gallery", about: "About us", "services-list": "Services",
        contact: "Contact", services: "Our services", visit: "Visit us",
        "work-grid": "Recent work", capabilities: "What we do",
        process: "How it works", testimonial: "Client words",
        "services-grid": "Our services", stats: "Numbers that matter",
        "case-studies": "Case studies", team: "Meet the team",
    };
    return labels[slug]
        ?? slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
/** Presets with bundled artwork in studio/themes/ (hero + detail). */
export const THEME_ARTWORK_IDS = new Set([
    "editorial", "bold-commerce", "minimal-portfolio",
    "warm-local", "dark-studio", "classic-corporate",
]);
/** CSS-generated media asset (gradient + pattern), never a hotlink/photo. */
export function themeMediaBackgroundOf(preset, palette) {
    const img = themeStructureOf(preset).image;
    const base = `linear-gradient(${img.gradientAngle}deg, ${palette.brand}, ${palette.accent})`;
    const wash = "rgba(255,255,255,0.22)";
    switch (img.pattern) {
        case "rules": return `linear-gradient(0deg, ${wash} 0%, ${wash} 8%, transparent 8%, transparent 22%, ${wash} 22%, ${wash} 30%, transparent 30%), ${base}`;
        case "diagonal": return `linear-gradient(45deg, ${wash} 0%, ${wash} 18%, transparent 18%, transparent 42%, ${wash} 42%, ${wash} 60%, transparent 60%), ${base}`;
        case "dots": return `radial-gradient(circle at 22% 28%, rgba(255,255,255,0.55) 0%, transparent 34%), radial-gradient(circle at 78% 72%, rgba(255,255,255,0.35) 0%, transparent 42%), ${base}`;
        case "grid": return `linear-gradient(0deg, ${wash} 0%, ${wash} 4%, transparent 4%, transparent 48%, ${wash} 48%, ${wash} 52%, transparent 52%), linear-gradient(90deg, ${wash} 0%, ${wash} 4%, transparent 4%, transparent 48%, ${wash} 48%, ${wash} 52%, transparent 52%), ${base}`;
        case "checks": return `linear-gradient(90deg, ${wash} 0%, ${wash} 25%, transparent 25%, transparent 50%, ${wash} 50%, ${wash} 75%, transparent 75%), ${base}`;
        default: return `linear-gradient(${img.gradientAngle}deg, ${palette.surface}, ${palette.paper})`;
    }
}
const p = (name, value, token) => token ? { name, value, token } : { name, value };
/**
 * The class library a theme installs. Every class is derived from
 * the preset's structure, so the six themes install visibly
 * different hero/media/card/shop/blog styling — including the
 * k-shop and k-bind-rows hook classes the compiled shop grid and
 * blog post rows actually use.
 */
export function themeClassSpecs(preset, palette) {
    const st = themeStructureOf(preset);
    const cardBorder = preset.dark ? "#26355A" : "#E3E7EF";
    const chrome = themeChromeColoursOf(preset, palette);
    const media = themeMediaBackgroundOf(preset, palette);
    const heroBg = st.hero.type === "full-bleed-offer" ? palette.brand
        : st.hero.type === "quiet-gallery" || st.hero.type === "masthead-column" ? palette.paper
            : palette.surface;
    const heroFg = st.hero.type === "full-bleed-offer" ? palette.onBrand : palette.ink;
    const cardAlign = st.hero.align;
    const ratios = Array.from({ length: st.shop.columns }, () => "1fr").join(",");
    const blogRatios = Array.from({ length: st.blog.columns }, () => "1fr").join(",");
    const shopGap = st.shop.columns >= 4 ? "18px" : "26px";
    const blogGap = st.blog.columns === 1 ? "0px" : "24px";
    const priceSize = st.shop.priceStyle === "big-badge" ? "26px" : st.shop.priceStyle === "quiet-under" ? "16px" : "20px";
    const priceFont = st.shop.priceStyle === "serif-inline" || st.shop.priceStyle === "mono-price"
        ? preset.fonts.heading : preset.fonts.body;
    const cardBg = preset.dark ? palette.surface : "#FFFFFF";
    const productCardProps = [
        p("BACKGROUND", cardBg),
        p("BORDER", st.shop.cardStyle === "borderless-tile" ? "0px solid transparent" : `1px solid ${cardBorder}`),
        p("BORDERTOP", st.shop.cardStyle === "ruled-row" ? `3px solid ${palette.ink}` : `1px solid ${cardBorder}`),
        p("RADIUS", preset.radius), p("PADDING", preset.layout.cardPadding),
        p("SHADOW", preset.shadow), p("ALIGN", cardAlign),
    ];
    const priceProps = [
        p("COLOR", palette.brand, "brand"), p("WEIGHT", "800"), p("SIZE", priceSize),
        p("FONT", priceFont),
        p("BACKGROUND", st.shop.priceStyle === "pill-price" || st.shop.priceStyle === "big-badge" ? palette.surface : "transparent"),
        p("RADIUS", st.shop.priceStyle === "pill-price" ? "999px" : preset.buttonRadius),
        p("PADDING", st.shop.priceStyle === "pill-price" || st.shop.priceStyle === "big-badge" ? "6px 14px" : "0px"),
    ];
    const badgeProps = [
        p("BACKGROUND", palette.accent), p("COLOR", palette.paper),
        p("RADIUS", preset.buttonRadius), p("PADDING", "4px 12px"),
        p("SIZE", "13px"), p("WEIGHT", "700"),
        p("TRANSFORM", st.typography.headingTransform === "uppercase" ? "uppercase" : "none"),
        p("LETTERSPACING", preset.layout.eyebrowTracking),
    ];
    const postCardProps = [
        p("PADDING", st.blog.columns === 1 ? "26px 0" : preset.layout.cardPadding),
        p("ALIGN", st.blog.layout === "warm-cards" || st.blog.layout === "magazine-cards" ? "center" : "left"),
        p("BORDERBOTTOM", st.blog.cardStyle === "ruled-entry" ? `1px solid ${palette.ink}` : `1px solid ${cardBorder}`),
    ];
    return [
        { name: "section", props: [p("PADDING", preset.sectionPadding)], mobile: [p("PADDING", "36px 0")] },
        { name: "section-alt", extends: "section", props: [p("BACKGROUND", palette.surface)] },
        {
            name: "site-header",
            props: [
                p("BACKGROUND", chrome.headerBg), p("COLOR", chrome.headerFg),
                p("BORDERBOTTOM", chrome.headerBorder), p("ALIGN", st.header.align),
                p("FONT", preset.fonts.heading),
            ],
        },
        {
            name: "site-footer",
            props: [
                p("BACKGROUND", chrome.footerBg), p("COLOR", chrome.footerFg),
                p("BORDERTOP", chrome.footerBorder), p("ALIGN", st.footer.align),
                p("PADDING", st.footer.style === "single-line-inverse" ? "18px 0" : "40px 0"),
            ],
        },
        {
            name: "hero",
            props: [
                p("BACKGROUND", heroBg), p("COLOR", heroFg), p("ALIGN", st.hero.align),
                p("PADDING", preset.sectionPadding), p("RADIUS", preset.radius),
                p("BORDERBOTTOM", chrome.headerBorder),
            ],
            mobile: [p("PADDING", "36px 0")],
        },
        {
            name: "eyebrow",
            props: [
                p("COLOR", palette.brand, "brand"), p("WEIGHT", "700"), p("SIZE", "14px"),
                p("LETTERSPACING", preset.layout.eyebrowTracking),
                p("TRANSFORM", st.typography.headingTransform === "uppercase" ? "uppercase" : "none"),
            ],
        },
        {
            // Bundled theme artwork (studio/themes/<id>-hero.svg, installed
            // into the project as assets/theme-<id>-hero.svg on apply) over
            // the palette gradient, which stays as the fallback layer.
            name: "theme-media",
            props: [
                p("BACKGROUND", media),
                ...(THEME_ARTWORK_IDS.has(preset.id)
                    ? [p("BACKGROUNDIMAGE", `assets/theme-${preset.id}-hero.svg`),
                        p("BGSIZE", "cover"), p("BGPOSITION", "center")]
                    : []),
                p("ASPECT", st.image.aspect), p("RADIUS", preset.radius),
                p("BORDER", `1px solid ${cardBorder}`), p("SHADOW", preset.shadow), p("WIDTH", "100%"),
            ],
        },
        {
            name: "hero-photo",
            props: [
                p("RADIUS", preset.radius), p("SHADOW", preset.shadow),
                p("BORDER", `1px solid ${cardBorder}`), p("ASPECT", st.image.aspect),
            ],
        },
        {
            name: "card",
            props: [
                p("BACKGROUND", cardBg), p("BORDER", `1px solid ${cardBorder}`),
                p("BORDERTOP", st.shop.cardStyle === "ruled-row" ? `3px solid ${palette.ink}` : `1px solid ${cardBorder}`),
                p("RADIUS", preset.radius), p("PADDING", preset.layout.cardPadding),
                p("SHADOW", preset.shadow), p("ALIGN", cardAlign),
            ],
            hover: [p("LIFT", "3px")],
            mobile: [p("PADDING", "18px")],
        },
        { name: "review-card", extends: "card", props: [p("BACKGROUND", palette.surface)] },
        {
            name: "cta-band",
            props: [
                p("BACKGROUND", palette.brand, "brand"), p("COLOR", palette.onBrand),
                p("RADIUS", preset.radius),
                p("PADDING", st.hero.align === "center" ? "44px" : "32px"),
                p("ALIGN", st.hero.align),
            ],
            mobile: [p("PADDING", "22px")],
        },
        // Shop template styling (distinct layout/columns/card/price per theme).
        {
            name: "shop-grid",
            props: [p("DISPLAY", "grid"), p("GAP", shopGap), p("RATIOS", ratios)],
            mobile: [p("RATIOS", "1fr")],
        },
        { name: "product-card", props: productCardProps, hover: [p("LIFT", "3px")] },
        { name: "product-media", extends: "theme-media", props: [] },
        { name: "product-price", props: priceProps },
        { name: "product-badge", props: badgeProps },
        // Blog template styling (distinct layout/columns/card/meta per theme).
        {
            name: "blog-grid",
            props: [p("DISPLAY", "grid"), p("GAP", blogGap), p("RATIOS", blogRatios)],
            mobile: [p("RATIOS", "1fr")],
        },
        { name: "post-card", extends: "card", props: postCardProps },
        {
            name: "post-meta",
            props: [
                p("COLOR", palette.muted, "muted"), p("SIZE", "14px"),
                p("LETTERSPACING", st.blog.metaStyle === "dateline" ? "0.18em" : "0.02em"),
                p("TRANSFORM", st.blog.metaStyle === "dateline" || st.blog.metaStyle === "small-caps-line" ? "uppercase" : "none"),
                p("FONT", st.blog.metaStyle === "mono-meta" ? preset.fonts.heading : preset.fonts.body),
            ],
        },
        {
            name: "tag-chip",
            props: [
                p("BACKGROUND", palette.surface), p("COLOR", palette.ink),
                p("RADIUS", preset.buttonRadius), p("PADDING", "4px 12px"),
                p("SIZE", "13px"), p("WEIGHT", "600"),
            ],
        },
        {
            name: "post-body",
            props: [
                p("SIZE", preset.layout.baseSize), p("LINEHEIGHT", st.typography.bodyLineHeight),
                p("FONT", preset.fonts.body),
            ],
        },
        // Shop container + compiled-shop hook classes. The built-in
        // shop CSS defaults are :where() rules, so these win.
        {
            name: "shop-theme",
            props: [
                p("BACKGROUND", palette.paper), p("COLOR", palette.ink),
                p("RADIUS", preset.radius), p("PADDING", preset.layout.cardPadding),
                p("FONT", preset.fonts.body), p("ALIGN", cardAlign),
            ],
        },
        {
            name: "k-shop-grid",
            props: [p("DISPLAY", "grid"), p("GAP", shopGap), p("RATIOS", ratios)],
            mobile: [p("RATIOS", "1fr")],
        },
        { name: "k-shop-card", props: productCardProps, hover: [p("LIFT", "3px")] },
        { name: "k-shop-price", props: priceProps },
        {
            name: "k-shop-photo",
            props: [
                p("RADIUS", preset.radius), p("ASPECT", st.image.aspect),
                p("SHADOW", preset.shadow), p("BORDER", `1px solid ${cardBorder}`),
            ],
        },
        { name: "k-shop-badge", props: badgeProps },
        // Blog post rows hook class (BIND rows in the compiled page).
        {
            name: "k-bind-rows",
            props: [p("DISPLAY", "grid"), p("GAP", blogGap), p("RATIOS", blogRatios)],
            mobile: [p("RATIOS", "1fr")],
        },
    ];
}
/** Class names a theme apply manages (replaced on every apply). */
export const THEME_MANAGED_CLASSES = new Set([
    "section", "section-alt", "site-header", "site-footer", "hero", "eyebrow",
    "theme-media", "hero-photo", "card", "review-card", "cta-band",
    "shop-grid", "product-card", "product-media", "product-price", "product-badge",
    "blog-grid", "post-card", "post-meta", "tag-chip", "post-body",
    "shop-theme", "k-shop-grid", "k-shop-card", "k-shop-price", "k-shop-photo",
    "k-shop-badge", "k-bind-rows",
]);
function escapeKelikString(value) {
    return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}
/** Emit a STYLES block (text) from class specs, at the given indent. */
export function themeStylesBlockText(specs, indent = "") {
    const out = [`${indent}STYLES`];
    for (const spec of specs) {
        const ext = spec.extends ? ` EXTENDS "${escapeKelikString(spec.extends)}"` : "";
        out.push(`${indent}    CLASS "${escapeKelikString(spec.name)}"${ext}`);
        for (const prop of spec.props) {
            out.push(`${indent}        ${prop.name} "${escapeKelikString(prop.value)}"`);
        }
        for (const [variant, props] of [["HOVER", spec.hover], ["MOBILE", spec.mobile]]) {
            if (!props || props.length === 0)
                continue;
            out.push(`${indent}        ${variant}`);
            for (const prop of props) {
                out.push(`${indent}            ${prop.name} "${escapeKelikString(prop.value)}"`);
            }
            out.push(`${indent}        END ${variant}`);
        }
        out.push(`${indent}    END CLASS`);
    }
    out.push(`${indent}END STYLES`);
    return out.join("\n");
}
function lineKeyword(line) {
    const match = /^([ \t]*)([A-Z][A-Z0-9]*)\b/.exec(line);
    if (!match)
        return null;
    return { indent: match[1], keyword: match[2] };
}
/**
 * End line of the block starting at `start`: Kelik blocks close
 * with END at the same indent they opened, and children are
 * always indented deeper, so the matching END is the first END
 * line back at the opening indent. A leaf (next line no deeper,
 * and no immediate END) ends on its own line.
 */
function blockEnd(lines, start) {
    const head = lineKeyword(lines[start]);
    if (!head)
        return start;
    let sawChild = false;
    for (let i = start + 1; i < lines.length; i += 1) {
        const line = lines[i];
        if (line.trim() === "" || line.trim().startsWith("//"))
            continue;
        const kw = lineKeyword(line);
        const indent = kw?.indent ?? line.match(/^[ \t]*/)?.[0] ?? "";
        if (indent.length > head.indent.length) {
            sawChild = true;
            continue;
        }
        if (indent === head.indent && /^END\b/.test(line.trim()))
            return i;
        return sawChild ? i - 1 : start;
    }
    return lines.length - 1;
}
/** Direct children blocks of the container at `parentStart`. */
function childBlocks(lines, parentStart) {
    const parentEnd = blockEnd(lines, parentStart);
    const children = [];
    let childIndent = null;
    let i = parentStart + 1;
    while (i < parentEnd) {
        const line = lines[i];
        if (line.trim() === "" || line.trim().startsWith("//")) {
            i += 1;
            continue;
        }
        const kw = lineKeyword(line);
        if (!kw) {
            i += 1;
            continue;
        }
        if (childIndent === null)
            childIndent = kw.indent;
        if (kw.indent.length > childIndent.length) {
            i += 1;
            continue;
        }
        const end = blockEnd(lines, i);
        children.push({ keyword: kw.keyword, start: i, end, indent: kw.indent });
        i = end + 1;
    }
    return children;
}
function quotedStrings(text) {
    return [...text.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\"/g, '"').replace(/\\\\/g, "\\"));
}
const STRIP_PROPS = new Set([
    "BACKGROUND", "COLOR", "PADDING", "ALIGN", "RADIUS", "BORDER",
    "BORDERTOP", "BORDERBOTTOM", "SHADOW",
]);
/**
 * Set the theme class on a block (keeping the owner's own classes,
 * dropping classes a previous theme apply managed) and strip the
 * direct inline props that would override the theme class.
 */
/** Indent of a block's direct children, whatever step the source
 * uses (canonical Kelik is 2 spaces, hand-written pages often 4).
 * Assuming head+4 left the previous theme's CLASS line and inline
 * BACKGROUND/COLOR/PADDING props in place on 2-space pages, so the
 * old design overlapped the new theme instead of being replaced. */
function childIndentOf(lines, headIndent) {
    for (let i = 1; i < lines.length; i += 1) {
        const line = lines[i];
        if (line.trim() === "" || line.trim().startsWith("//"))
            continue;
        const kw = lineKeyword(line);
        const indent = kw?.indent ?? line.match(/^[ \t]*/)?.[0] ?? "";
        if (indent.length > headIndent.length)
            return indent;
        break;
    }
    return `${headIndent}  `;
}
function themeBlockLines(lines, themeClass, options = {}) {
    const head = lineKeyword(lines[0]);
    if (!head)
        return lines;
    const childIndent = childIndentOf(lines, head.indent);
    const out = [lines[0]];
    let classAt = -1;
    const ownerClasses = [];
    for (let i = 1; i < lines.length; i += 1) {
        const line = lines[i];
        const kw = lineKeyword(line);
        const isDirect = kw !== null && kw.indent === childIndent;
        if (isDirect && kw.keyword === "CLASS") {
            // Merge every direct CLASS line (a previous apply could leave
            // two): managed names go, the owner's own classes survive once.
            for (const name of quotedStrings(line).join(" ").split(/\s+/).filter(Boolean)) {
                if (!THEME_MANAGED_CLASSES.has(name) && !ownerClasses.includes(name)) {
                    ownerClasses.push(name);
                }
            }
            if (classAt === -1) {
                classAt = out.length;
                out.push(""); // placeholder, filled below once all lines are read
            }
            continue;
        }
        if (options.strip !== false && isDirect && STRIP_PROPS.has(kw.keyword))
            continue;
        out.push(line);
    }
    const names = [...(themeClass ? [themeClass] : []), ...ownerClasses]
        .filter((name, index, all) => all.indexOf(name) === index);
    if (classAt !== -1) {
        if (names.length > 0)
            out[classAt] = `${childIndent}CLASS "${names.join(" ")}"`;
        else
            out.splice(classAt, 1);
    }
    else if (names.length > 0) {
        out.splice(1, 0, `${childIndent}CLASS "${names.join(" ")}"`);
    }
    return out;
}
/**
 * Remove everything a previous theme apply installed inside a
 * block before the new theme is applied, so themes replace
 * cleanly instead of overlapping: managed classes come off every
 * descendant (cards, price/date leaves, hero photo, nav items —
 * the new apply re-adds the ones its own layout uses), and the
 * empty theme-media DIV a previous hero inserted is dropped
 * whole (the new hero inserts its own, exactly once). The
 * owner's own classes and every word of content stay.
 */
function cleanPreviousTheme(lines) {
    const out = [];
    let i = 0;
    while (i < lines.length) {
        const kw = lineKeyword(lines[i]);
        if (kw?.keyword === "DIV") {
            const end = blockEnd(lines, i);
            const block = lines.slice(i, end + 1);
            const onlyMediaClass = block.slice(1, -1).every((line) => line.trim() === "" || line.trim().startsWith("//") ||
                (/^[ \t]*CLASS\s+"/.test(line) &&
                    quotedStrings(line).join(" ").split(/\s+/).filter(Boolean)
                        .every((name) => name === "theme-media")));
            if (onlyMediaClass && block.some((line) => /CLASS "[^"]*\btheme-media\b/.test(line))) {
                i = end + 1;
                continue;
            }
            // A previous theme turned COLUMNS into a shop/blog grid DIV;
            // revert it to COLUMNS (its grid class is stripped below) so
            // the new theme re-decides the wrapper — grid for its own
            // shop/blog sections, plain columns otherwise — instead of
            // leaving an unclassed DIV whose cards no theme reaches.
            if (directClassNames(block).some((name) => name === "shop-grid" || name === "blog-grid")) {
                out.push(lines[i].replace(/\bDIV\b/, "COLUMNS"));
                out.push(...cleanPreviousTheme(block.slice(1, -1)));
                out.push(lines[end].replace(/\bEND DIV\b/, "END COLUMNS"));
                i = end + 1;
                continue;
            }
        }
        const line = lines[i];
        if (/^[ \t]*CLASS\s+"/.test(line)) {
            const indent = line.match(/^[ \t]*/)?.[0] ?? "";
            const kept = quotedStrings(line).join(" ").split(/\s+/).filter(Boolean)
                .filter((name) => !THEME_MANAGED_CLASSES.has(name));
            if (kept.length > 0)
                out.push(`${indent}CLASS "${kept.join(" ")}"`);
            i += 1;
            continue;
        }
        out.push(line);
        i += 1;
    }
    return out;
}
/** Add a class to a leaf/block line set without stripping props. */
function addClassToBlock(lines, themeClass) {
    return themeBlockLines(lines, themeClass, { strip: false });
}
const PRICE_RE = /(?:£|\$|€)\s?\d/;
const DATE_RE = /\b(?:\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2})\b/i;
/** Convert a one-line P/TEXT leaf to block form carrying a class. */
function classedLeafLine(line, themeClass) {
    const match = /^([ \t]*)(P|TEXT)\s+("(?:[^"\\]|\\.)*")\s*$/.exec(line);
    if (!match)
        return null;
    const [, indent, tag, text] = match;
    return [
        `${indent}${tag}`,
        `${indent}    TEXT ${text}`,
        `${indent}    CLASS "${themeClass}"`,
        `${indent}END ${tag}`,
    ];
}
/** Leaf classes a theme apply manages on price/date leaves. */
const THEME_LEAF_CLASSES = new Set(["product-price", "post-meta"]);
/**
 * Normalise one price/date leaf for the theme being applied.
 *
 * A previous apply already turned `P "12 May 2026"` into a P block
 * carrying CLASS "post-meta" (and older builds then re-wrapped the
 * inner TEXT line on every further apply, stacking nested TEXT
 * blocks until the page no longer compiled). Leaves are therefore
 * handled as whole blocks, never line by line: a simple P/TEXT
 * block whose only content is one text string plus class lines —
 * however deeply a previous apply nested it — is rebuilt exactly
 * once, with the new theme's leaf class, the owner's own classes,
 * or no class at all when the new theme does not theme this leaf
 * (shop price under a blog/generic theme and vice versa). Content
 * text is preserved verbatim. Returns null when unchanged.
 */
function normalizeThemeLeaf(lines, leafClass, leafRe) {
    const head = lineKeyword(lines[0]);
    if (!head || (head.keyword !== "P" && head.keyword !== "TEXT"))
        return null;
    if (lines.length === 1) {
        if (!leafClass || !leafRe)
            return null;
        const text = quotedStrings(lines[0]).join(" ");
        return leafRe.test(text) ? classedLeafLine(lines[0], leafClass) : null;
    }
    const texts = [];
    const classes = [];
    let simple = true;
    for (let i = 1; i < lines.length - 1; i += 1) {
        const line = lines[i];
        const trimmed = line.trim();
        if (trimmed === "" || trimmed.startsWith("//"))
            continue;
        if (/^TEXT\s+"/.test(trimmed)) {
            texts.push(quotedStrings(line).join(" "));
            continue;
        }
        if (/^CLASS\s+"/.test(trimmed)) {
            classes.push(...quotedStrings(line).join(" ").split(/\s+/).filter(Boolean));
            continue;
        }
        if (trimmed === "TEXT" || /^END(\s+(P|TEXT))?$/.test(trimmed))
            continue;
        simple = false;
    }
    const hasManagedLeaf = classes.some((name) => THEME_LEAF_CLASSES.has(name));
    if (!simple || texts.length !== 1) {
        // A richer leaf block (owner props/children): only swap the
        // managed leaf class in place, never restructure it.
        if (!hasManagedLeaf)
            return null;
        const text = texts.join(" ");
        const wanted = leafClass && leafRe && leafRe.test(text) ? leafClass : null;
        let changed = false;
        const out = [];
        for (const line of lines) {
            if (!/^[ \t]*CLASS\s+"/.test(line)) {
                out.push(line);
                continue;
            }
            const names = quotedStrings(line).join(" ").split(/\s+/).filter(Boolean);
            const kept = names.filter((name) => !THEME_LEAF_CLASSES.has(name));
            const next = wanted && !kept.includes(wanted) ? [wanted, ...kept] : kept;
            if (next.join(" ") !== names.join(" "))
                changed = true;
            if (next.length > 0) {
                const indent = line.match(/^[ \t]*/)?.[0] ?? "";
                out.push(`${indent}CLASS "${next.join(" ")}"`);
            }
        }
        return changed ? out : null;
    }
    const text = texts[0];
    const matches = leafClass !== null && leafRe !== null && leafRe.test(text);
    // Nested TEXT layers are damage from an earlier overlapped apply
    // (its class lines may already have been stripped above): heal
    // the leaf back to one block even when this theme does not
    // theme it, or the page stays uncompilable.
    const nested = lines.some((line) => line.trim() === "TEXT");
    // A price/date leaf a previous theme wrapped, whose class the
    // clean above already stripped and this theme does not re-theme:
    // collapse it back to the owner's one-line leaf instead of
    // leaving an empty classless block behind.
    const orphanedLeaf = classes.length === 0 && !matches &&
        (PRICE_RE.test(text) || DATE_RE.test(text));
    if (!hasManagedLeaf && !matches && !nested && !orphanedLeaf)
        return null;
    const owner = classes.filter((name) => !THEME_MANAGED_CLASSES.has(name));
    const names = [...(matches && leafClass ? [leafClass] : []), ...owner];
    const quoted = `"${escapeKelikString(text)}"`;
    if (names.length === 0)
        return [`${head.indent}P ${quoted}`];
    return [
        `${head.indent}${head.keyword}`,
        `${head.indent}    TEXT ${quoted}`,
        `${head.indent}    CLASS "${names.join(" ")}"`,
        `${head.indent}END ${head.keyword}`,
    ];
}
/**
 * Normalise every price/date leaf inside a section (cards included)
 * for the section's role under the new theme, healing leaves a
 * previous theme wrapped. Only SECTION/DIV/COLUMNS containers are
 * descended into — accordion items, forms and shop blocks keep
 * their own content untouched.
 */
function themeSectionLeaves(lines, kind) {
    const leafClass = kind === "shop" ? "product-price" : kind === "blog" ? "post-meta" : null;
    const leafRe = kind === "shop" ? PRICE_RE : kind === "blog" ? DATE_RE : null;
    const walk = (block) => {
        const children = childBlocks(block, 0);
        if (children.length === 0)
            return block;
        const out = [];
        let cursor = 0;
        for (const child of children) {
            out.push(...block.slice(cursor, child.start));
            const childLines = block.slice(child.start, child.end + 1);
            if (child.keyword === "P" || child.keyword === "TEXT") {
                out.push(...(normalizeThemeLeaf(childLines, leafClass, leafRe) ?? childLines));
            }
            else if ((child.keyword === "DIV" || child.keyword === "COLUMNS" || child.keyword === "SECTION") &&
                child.end > child.start) {
                out.push(...walk(childLines));
            }
            else {
                out.push(...childLines);
            }
            cursor = child.end + 1;
        }
        out.push(...block.slice(cursor));
        return out;
    };
    return walk(lines);
}
/** Direct CLASS names on a block (its own class line, not children's). */
function directClassNames(blockLines) {
    const names = [];
    for (const child of childBlocks(blockLines, 0)) {
        if (child.keyword !== "CLASS")
            continue;
        names.push(...quotedStrings(blockLines[child.start])
            .join(" ").split(/\s+/).filter(Boolean));
    }
    return names;
}
/**
 * Theme the card columns inside a section: COLUMNS of DIV cards
 * becomes a shop/blog grid (DIV + theme grid class, so the theme
 * column count wins over COLUMNS' inline repeat) or keeps COLUMNS
 * with themed cards for generic sections. Applying a generic/
 * review theme over a previous shop/blog theme reverts the grid
 * wrapper to COLUMNS and drops the old grid class, so the previous
 * theme's column layout never overlaps the new theme.
 */
function themeSectionCards(lines, kind) {
    const out = [];
    let i = 0;
    while (i < lines.length) {
        const kw = lineKeyword(lines[i]);
        if (kw?.keyword !== "COLUMNS" && kw?.keyword !== "DIV") {
            out.push(lines[i]);
            i += 1;
            continue;
        }
        const end = blockEnd(lines, i);
        const blockLines = lines.slice(i, end + 1);
        const isGridDiv = kw.keyword === "DIV" &&
            directClassNames(blockLines).some((name) => name === "shop-grid" || name === "blog-grid");
        if (kw.keyword !== "COLUMNS" && !isGridDiv) {
            out.push(lines[i]);
            i += 1;
            continue;
        }
        const gridClass = kind === "shop" ? "shop-grid" : kind === "blog" ? "blog-grid" : null;
        const cardClass = kind === "shop" ? "product-card" : kind === "blog" ? "post-card"
            : kind === "review" ? "review-card" : "card";
        let wrapped = blockLines;
        if (gridClass) {
            wrapped = blockLines.map((line, index) => {
                if (index === 0)
                    return line.replace(/\bCOLUMNS\b/, "DIV");
                if (index === blockLines.length - 1)
                    return line.replace(/\bEND COLUMNS\b/, "END DIV");
                return line;
            });
            wrapped = themeBlockLines(wrapped, gridClass, { strip: false });
        }
        else if (isGridDiv) {
            // Previous theme's grid wrapper under a theme with no grid
            // for this section: back to plain COLUMNS, managed class gone.
            wrapped = blockLines.map((line, index) => {
                if (index === 0)
                    return line.replace(/\bDIV\b/, "COLUMNS");
                if (index === blockLines.length - 1)
                    return line.replace(/\bEND DIV\b/, "END COLUMNS");
                return line;
            });
            wrapped = themeBlockLines(wrapped, null, { strip: false });
        }
        else if (directClassNames(blockLines).some((name) => THEME_MANAGED_CLASSES.has(name))) {
            wrapped = themeBlockLines(blockLines, null, { strip: false });
        }
        // Theme each direct DIV card (price/date leaves are normalised
        // once for the whole section by themeSectionLeaves).
        const children = childBlocks(wrapped, 0).filter((c) => c.keyword === "DIV");
        const rebuilt = [];
        let cursor = 0;
        for (const child of children) {
            rebuilt.push(...wrapped.slice(cursor, child.start));
            let cardLines = wrapped.slice(child.start, child.end + 1);
            if (/\b(?:H2|H3|P|TEXT|IMAGE)\b/.test(cardLines.join("\n"))) {
                cardLines = themeBlockLines(cardLines, cardClass);
            }
            rebuilt.push(...cardLines);
            cursor = child.end + 1;
        }
        rebuilt.push(...wrapped.slice(cursor));
        out.push(...rebuilt);
        i = end + 1;
    }
    return out;
}
/** Ranges [start, end] of every top-level STYLE/STYLES block. */
function styleBlockRanges(lines, keyword) {
    const ranges = [];
    let i = 0;
    while (i < lines.length) {
        const kw = lineKeyword(lines[i]);
        if (kw?.keyword === keyword && /^[ \t]*(STYLE|STYLES)[ \t]*$/.test(lines[i])) {
            const end = blockEnd(lines, i);
            ranges.push([i, end]);
            i = end + 1;
            continue;
        }
        i += 1;
    }
    return ranges;
}
/**
 * Heal duplicate STYLE/STYLES blocks left by an earlier overlapped
 * apply (the compiler keeps the first and errors on the rest):
 * the first STYLE wins and is rewritten by the caller, duplicate
 * STYLES blocks are folded into the first keeping the owner's own
 * classes, and theme-managed definitions in duplicates are dropped
 * (the new theme reinstalls its own).
 */
function dedupeStyleBlocks(lines) {
    let out = lines;
    const styleRanges = styleBlockRanges(out, "STYLE");
    if (styleRanges.length > 1) {
        const drop = new Set();
        for (const [start, end] of styleRanges.slice(1)) {
            for (let i = start; i <= end; i += 1)
                drop.add(i);
        }
        out = out.filter((_, index) => !drop.has(index));
    }
    const stylesRanges = styleBlockRanges(out, "STYLES");
    if (stylesRanges.length > 1) {
        const [firstStart, firstEnd] = stylesRanges[0];
        const seen = new Set();
        for (const child of childBlocks(out, firstStart)) {
            if (child.keyword === "CLASS") {
                seen.add(quotedStrings(out[child.start])[0] ?? "");
            }
        }
        const rescued = [];
        const drop = new Set();
        for (const [start, end] of stylesRanges.slice(1)) {
            for (const child of childBlocks(out, start)) {
                if (child.keyword !== "CLASS")
                    continue;
                const name = quotedStrings(out[child.start])[0] ?? "";
                if (THEME_MANAGED_CLASSES.has(name) || seen.has(name))
                    continue;
                seen.add(name);
                rescued.push(...out.slice(child.start, child.end + 1));
            }
            for (let i = start; i <= end; i += 1)
                drop.add(i);
        }
        out = [
            ...out.slice(0, firstEnd),
            ...rescued,
            ...out.slice(firstEnd).filter((_, index) => !drop.has(firstEnd + index)),
        ];
    }
    return out;
}
/* Section role classification -------------------------------------- */
const ROLE_KEYWORDS = [
    [/^hero$/, /\bh1\b/],
    [/lead-story|featured/, /./],
    [/pull-quote|quote/, /["“]|quote|testimonial|review|customers say|what .* say/],
    [/article-index|(^|-)blog(-|$)|(^|-)news(-|$)|posts|journal/, /blog|news|article|post|journal|stories/],
    [/offer-band/, /offer|discount|% off|sale|deal|save \d/],
    [/newsletter|cta|call-to-action/, /contact|book|order|call|get started|get in touch|subscribe|newsletter|enquire|quote today|start today|need .* today/],
    [/product|shop|store/, /product|shop the|our range|buy|£|\$|€|prices?\b|bouquets?|collection/],
    [/gallery|work-grid|portfolio|showcase/, /gallery|portfolio|our work|recent work|projects|photos|before and after/],
    [/services|capabilities/, /services|what we do|capabilities|we offer|our work includes/],
    [/stats|numbers/, /\d+\+|\d+%|years of|projects completed|happy clients|in numbers/],
    [/case-studies|results/, /case stud|results|success stor/],
    [/team/, /team|meet the|our people/],
    [/about|story/, /about|who we are|our story|since \d{4}/],
    [/reviews|testimonials/, /review|testimonial|customers say|what .* say|stars|rated/],
    [/faq|questions/, /faq|frequently asked|common questions|questions|accordion/],
    [/visit|location/, /visit|find us|opening hours|our address|where to find/],
    [/^contact$/, /contact|get in touch|opening hours|visit/],
    [/process|how-it-works|steps/, /process|how it works|steps|how we work/],
];
function sectionScore(slug, text, keywords) {
    let score = 0;
    for (const [slugRe, textRe] of ROLE_KEYWORDS) {
        // Content text only: testing the raw source made the pull-quote
        // row's quote-mark pattern match every section's opening quote,
        // so whichever section a previous theme left first stole the
        // slot from the real reviews.
        if (slugRe.test(slug) && textRe.test(text))
            score += 4;
    }
    // Slug words appearing in the section's own headings/text.
    const words = new Set(text.split(/[^a-z0-9]+/).filter(Boolean));
    for (const word of slug.split("-")) {
        // Whole words only: "work" inside "working hour" must not
        // claim the work-grid slot for a call-to-action band.
        if (word.length >= 4 && words.has(word))
            score += 1;
    }
    if (slug.includes("faq") && keywords.includes("accordion"))
        score += 4;
    // Strong other-role signals keep a section out of generic slots:
    // an FAQ accordion is not a lead story, reviews are not services.
    if (keywords.includes("accordion") && !slug.includes("faq"))
        score -= 6;
    if (/customers say|testimonial/.test(text) && !/review|testimonial|quote/.test(slug))
        score -= 4;
    if (/lead-story|featured/.test(slug) && !/h2/.test(keywords))
        score -= 4;
    if ((slug.includes("product") || slug.includes("shop")) && PRICE_RE.test(text))
        score += 3;
    return score;
}
function detectPageKind(source, options) {
    if (options.pageKind)
        return options.pageKind;
    if (options.isHomepage)
        return "home";
    if (/^[ \t]*SHOP\s+"/m.test(source))
        return "shop";
    if (/CLASS "(?:[^"]*\s)?(?:post-card|blog-grid)(?:\s[^"]*)?"/.test(source))
        return "blog";
    if (/CLASS "(?:[^"]*\s)?(?:product-card|shop-grid)(?:\s[^"]*)?"/.test(source))
        return "shop";
    return "page";
}
function roleCardKind(slug, pageKind) {
    if (/product|shop|store/.test(slug) || pageKind === "shop")
        return "shop";
    // "newsletter-cta" is a call to action, not a news/blog slot:
    // match whole slug words, never substrings.
    if (/article|(^|-)blog(-|$)|(^|-)news(-|$)|posts|journal/.test(slug) || pageKind === "blog")
        return "blog";
    if (/review|testimonial|pull-quote/.test(slug))
        return "review";
    return "card";
}
/**
 * Restructure + theme one page source. Content text is preserved
 * exactly; only section order (homepage), theme classes and the
 * inline props/classes a previous theme apply managed change.
 */
export function applyThemeStructureToSource(source, preset, palette, options = {}) {
    const st = themeStructureOf(preset);
    const pageKind = detectPageKind(source, options);
    const lines = source.split("\n");
    const bodyStart = lines.findIndex((line) => /^[ \t]*BODY[ \t]*$/.test(line));
    if (bodyStart === -1)
        return source;
    const bodyEnd = blockEnd(lines, bodyStart);
    const topChildren = childBlocks(lines, bodyStart);
    // Sections live either directly in BODY or inside one MAIN.
    const main = topChildren.find((c) => c.keyword === "MAIN");
    const sectionParent = main && childBlocks(lines, main.start).some((c) => c.keyword === "SECTION" || c.keyword === "DIV")
        ? main
        : null;
    const parentStart = sectionParent ? sectionParent.start : bodyStart;
    const siblings = sectionParent ? childBlocks(lines, sectionParent.start) : topChildren;
    const sectionBlocks = siblings.filter((c) => c.keyword === "SECTION" || c.keyword === "DIV");
    // --- classify + order (homepage) ---
    const infos = sectionBlocks.map((block, index) => {
        const text = lines.slice(block.start, block.end + 1).join("\n");
        return {
            block,
            index,
            text,
            lower: quotedStrings(text).join(" ").toLowerCase(),
            keywords: text.toLowerCase(),
            hasH1: /^[ \t]*H1\b/m.test(text),
            hasH3: /^[ \t]*H3\b/m.test(text),
            hasAccordion: /^[ \t]*ACCORDION\b/m.test(text),
            heading: (/^[ \t]*H[12]\s+"([^"]*)"/m.exec(text)?.[1] ?? "").toLowerCase(),
            hasLink: /^[ \t]*(?:LINK|BUTTON)\b/m.test(text),
            slug: "",
        };
    });
    let ordered = [...infos];
    if (options.isHomepage && infos.length > 1) {
        const used = new Set();
        const matched = [];
        for (const slug of st.homepageSections) {
            let best = null;
            let bestScore = 0;
            for (const info of infos) {
                if (used.has(info.index))
                    continue;
                let score = sectionScore(slug, info.lower, info.keywords);
                if (slug === "hero")
                    score = info.hasH1 ? 100 : info.index === 0 ? 50 : 0;
                if (/cta|newsletter/.test(slug)) {
                    if (info.hasLink)
                        score += 4;
                    if (info.index === infos.length - 1)
                        score += 2;
                    if (/need|ready|today|contact|book|order|get started|get in touch/.test(info.heading))
                        score += 4;
                    if (info.hasAccordion)
                        score -= 8;
                }
                if (/lead-story|featured/.test(slug)) {
                    // A call-to-action band is not the lead story, wherever a
                    // previous theme's reorder left it; card-rich sections are.
                    if (info.hasH3)
                        score += 2;
                    if (info.hasLink && /need|ready|today|contact|book|order/.test(info.heading))
                        score -= 6;
                    if (info.hasAccordion)
                        score -= 6;
                }
                if (score > bestScore) {
                    bestScore = score;
                    best = info;
                }
            }
            if (best && bestScore > 0) {
                best.slug = slug;
                used.add(best.index);
                matched.push(best);
            }
        }
        const unmatched = infos.filter((info) => !used.has(info.index));
        const lastMatched = matched[matched.length - 1];
        if (lastMatched && /cta|newsletter|offer|^contact$/.test(lastMatched.slug) && unmatched.length > 0) {
            ordered = [...matched.slice(0, -1), ...unmatched, lastMatched];
        }
        else {
            ordered = [...matched, ...unmatched];
        }
        if (matched.length === 0)
            ordered = [...infos];
    }
    // A final linked section with no matched slot is the page's
    // call to action (e.g. Minimal Portfolio's contact slot never
    // matches an "Order now" band) — it takes the cta-band class.
    if (options.isHomepage && ordered.length > 1 &&
        !ordered.some((info) => /cta|newsletter|offer|^contact$/.test(info.slug))) {
        const last = ordered[ordered.length - 1];
        if (last.hasLink && last.slug === "")
            last.slug = "cta";
    }
    // Hero slug for the first section even when not reordering.
    if (ordered.length > 0 && !ordered.some((info) => info.slug === "hero")) {
        const hero = ordered.find((info) => info.hasH1) ?? ordered[0];
        if (hero && (options.isHomepage || pageKind === "home"))
            hero.slug = "hero";
    }
    // --- transform each section ---
    let alternate = 0;
    const transformed = new Map();
    for (const info of ordered) {
        let sectionLines = cleanPreviousTheme(lines.slice(info.block.start, info.block.end + 1));
        const isHero = info.slug === "hero";
        const isCta = /cta|newsletter|offer|^contact$/.test(info.slug);
        const themeClass = isHero ? "hero" : isCta ? "cta-band"
            : alternate % 2 === 0 ? "section" : "section-alt";
        if (!isHero && !isCta)
            alternate += 1;
        sectionLines = themeBlockLines(sectionLines, themeClass);
        sectionLines = themeSectionCards(sectionLines, roleCardKind(info.slug, pageKind));
        sectionLines = themeSectionLeaves(sectionLines, roleCardKind(info.slug, pageKind));
        if (isHero) {
            const joined = sectionLines.join("\n");
            if (/^[ \t]*IMAGE\b/m.test(joined) && !/CLASS "(?:[^"]*\s)?hero-photo(?:\s[^"]*)?"/.test(joined)) {
                // Theme the hero photo's treatment (radius/aspect/shadow).
                const imageAt = sectionLines.findIndex((line) => /^[ \t]*IMAGE\b/.test(line));
                if (imageAt !== -1) {
                    const imageEnd = blockEnd(sectionLines, imageAt);
                    const imageLines = addClassToBlock(sectionLines.slice(imageAt, imageEnd + 1), "hero-photo");
                    sectionLines = [
                        ...sectionLines.slice(0, imageAt),
                        ...imageLines,
                        ...sectionLines.slice(imageEnd + 1),
                    ];
                }
            }
            else if (!/theme-media/.test(joined)) {
                // Generated media asset (gradient/pattern from the palette):
                // the theme's image treatment, no invented photo.
                const head = lineKeyword(sectionLines[0]);
                const childIndent = childIndentOf(sectionLines, head.indent);
                sectionLines = [
                    ...sectionLines.slice(0, -1),
                    `${childIndent}DIV`,
                    `${childIndent}  CLASS "theme-media"`,
                    `${childIndent}END DIV`,
                    sectionLines[sectionLines.length - 1],
                ];
            }
        }
        transformed.set(info.index, sectionLines);
    }
    // --- rebuild the parent, sections in their new order, every
    // other block (header/footer/shop/form/…) anchored in place ---
    const parentEnd = blockEnd(lines, parentStart);
    const rebuilt = [lines[parentStart]];
    let cursor = parentStart + 1;
    let sectionSlot = 0;
    for (const sibling of siblings) {
        rebuilt.push(...lines.slice(cursor, sibling.start));
        if (sibling.keyword === "SECTION" || sibling.keyword === "DIV") {
            const info = ordered[sectionSlot];
            sectionSlot += 1;
            rebuilt.push(...transformed.get(info.index));
        }
        else if (sibling.keyword === "HEADER" || sibling.keyword === "FOOTER") {
            rebuilt.push(...themeBlockLines(cleanPreviousTheme(lines.slice(sibling.start, sibling.end + 1)), sibling.keyword === "HEADER" ? "site-header" : "site-footer"));
        }
        else if (sibling.keyword === "SHOP") {
            rebuilt.push(...addClassToBlock(cleanPreviousTheme(lines.slice(sibling.start, sibling.end + 1)), "shop-theme"));
        }
        else if (sibling.keyword === "BIND") {
            rebuilt.push(...addClassToBlock(cleanPreviousTheme(lines.slice(sibling.start, sibling.end + 1)), "blog-grid"));
        }
        else {
            rebuilt.push(...lines.slice(sibling.start, sibling.end + 1));
        }
        cursor = sibling.end + 1;
    }
    rebuilt.push(...lines.slice(cursor, parentEnd + 1));
    let nextLines = [
        ...lines.slice(0, parentStart),
        ...rebuilt,
        ...lines.slice(parentEnd + 1),
    ];
    // Header/footer/shop/bind outside MAIN (when sections are in MAIN).
    if (sectionParent) {
        nextLines = themeChromeBlocks(nextLines, bodyStart);
    }
    // Heal duplicate STYLE/STYLES blocks an earlier overlapped
    // apply may have left, whichever Studio applies next.
    let next = dedupeStyleBlocks(nextLines).join("\n");
    if (options.installStyles) {
        next = installThemeStyles(next, preset, palette);
    }
    return next;
}
/** Theme HEADER/FOOTER/SHOP/BIND blocks that sit outside MAIN. */
function themeChromeBlocks(lines, bodyStart) {
    const children = childBlocks(lines, bodyStart);
    const out = [];
    let cursor = 0;
    for (const child of children) {
        out.push(...lines.slice(cursor, child.start));
        // Only chrome blocks are cleaned here: MAIN already carries
        // the new theme's section/card classes from the transform
        // above, and cleaning it would strip the theme just applied.
        const rawLines = lines.slice(child.start, child.end + 1);
        const blockLines = child.keyword === "HEADER" || child.keyword === "FOOTER" ||
            child.keyword === "SHOP" || child.keyword === "BIND"
            ? cleanPreviousTheme(rawLines)
            : rawLines;
        if (child.keyword === "HEADER" || child.keyword === "FOOTER") {
            out.push(...themeBlockLines(blockLines, child.keyword === "HEADER" ? "site-header" : "site-footer"));
        }
        else if (child.keyword === "SHOP") {
            out.push(...addClassToBlock(blockLines, "shop-theme"));
        }
        else if (child.keyword === "BIND") {
            out.push(...addClassToBlock(blockLines, "blog-grid"));
        }
        else {
            out.push(...blockLines);
        }
        cursor = child.end + 1;
    }
    out.push(...lines.slice(cursor));
    return out;
}
/**
 * The Customizer / Global Styles values a theme apply installs,
 * so the customizer and the applied theme can never disagree:
 * without this, the previous theme's colours/fonts stayed in
 * global styles and the next customizer save stamped them back
 * over the new theme (the overlap Zain reported). The owner's
 * identity, custom CSS and uploaded fonts are preserved.
 */
export function themeGlobalStyles(preset, palette, previous) {
    const prev = (previous ?? {});
    return {
        ...prev,
        colours: {
            brand: palette.brand, accent: palette.accent, background: palette.paper,
            ink: palette.ink, surface: palette.surface, muted: palette.muted,
            onBrand: palette.onBrand,
        },
        fonts: { heading: preset.fonts.heading, body: preset.fonts.body },
        customFonts: Array.isArray(prev.customFonts) ? prev.customFonts : [],
        baseSize: preset.layout.baseSize,
        headingSizes: { h1: preset.layout.h1Size, h2: preset.layout.h2Size, h3: preset.layout.h3Size },
        headingWeight: preset.layout.headingWeight,
        button: {
            background: palette.brand, colour: palette.onBrand,
            radius: preset.buttonRadius,
            padding: prev.button?.padding ?? "14px 28px",
        },
        spacing: { containerWidth: preset.layout.containerWidth, sectionPadding: preset.sectionPadding },
        identity: prev.identity ?? { title: "", tagline: "", logo: "", logoAlt: "" },
        customCss: typeof prev.customCss === "string" ? prev.customCss : "",
    };
}
/**
 * Install the theme classes this page actually uses into its
 * STYLES block (hosted Studio): referenced classes + the shop/
 * blog hook classes + EXTENDS bases. The owner's own classes are
 * kept verbatim; classes a previous theme apply managed are
 * replaced, so re-applying never duplicates or leaves stale CSS.
 */
export function installThemeStyles(source, preset, palette) {
    const specs = themeClassSpecs(preset, palette);
    const specByName = new Map(specs.map((spec) => [spec.name, spec]));
    const lines = source.split("\n");
    const stylesRanges = styleBlockRanges(lines, "STYLES");
    const inStyles = (index) => stylesRanges.some(([start, end]) => index >= start && index <= end);
    // Referenced = classes the page body actually uses. Scanning the
    // STYLES definitions too kept every class a previous theme had
    // installed "referenced" forever, so stale definitions (and the
    // layout they enabled) never left the page.
    const referenced = new Set();
    lines.forEach((line, index) => {
        if (inStyles(index))
            return;
        for (const match of line.matchAll(/CLASS "([^"]*)"/g)) {
            for (const name of match[1].split(/\s+/).filter(Boolean))
                referenced.add(name);
        }
    });
    if (/^[ \t]*SHOP\s+"/m.test(source)) {
        for (const name of ["k-shop-grid", "k-shop-card", "k-shop-price", "k-shop-photo", "k-shop-badge"]) {
            referenced.add(name);
        }
    }
    if (/^[ \t]*BIND\s+"/m.test(source))
        referenced.add("k-bind-rows");
    // Keep the owner's own (non-theme-managed) class blocks verbatim,
    // from every STYLES block (duplicates fold into one), and keep
    // any theme class an owner class extends.
    const kept = [];
    const keptNames = new Set();
    for (const [rangeStart] of stylesRanges) {
        for (const child of childBlocks(lines, rangeStart)) {
            if (child.keyword !== "CLASS")
                continue;
            const headLine = lines[child.start];
            const name = quotedStrings(headLine)[0] ?? "";
            if (THEME_MANAGED_CLASSES.has(name) || keptNames.has(name))
                continue;
            keptNames.add(name);
            kept.push(...lines.slice(child.start, child.end + 1));
            const extendsMatch = /EXTENDS\s+"([^"]*)"/.exec(headLine);
            if (extendsMatch)
                referenced.add(extendsMatch[1]);
        }
    }
    // EXTENDS closure.
    const wanted = new Set();
    const queue = [...referenced].filter((name) => specByName.has(name));
    while (queue.length > 0) {
        const name = queue.pop();
        if (wanted.has(name))
            continue;
        wanted.add(name);
        const base = specByName.get(name)?.extends;
        if (base && specByName.has(base))
            queue.push(base);
    }
    const themeSpecs = specs.filter((spec) => wanted.has(spec.name));
    const bodyStart = lines.findIndex((line) => /^[ \t]*BODY[ \t]*$/.test(line));
    const indent = bodyStart !== -1
        ? (lineKeyword(lines[bodyStart])?.indent ?? "")
        : "";
    if (stylesRanges.length === 0) {
        if (bodyStart === -1 || themeSpecs.length === 0)
            return source;
        const block = themeStylesBlockText(themeSpecs, indent).split("\n");
        return [...lines.slice(0, bodyStart), ...block, ...lines.slice(bodyStart)].join("\n");
    }
    const [stylesStart] = stylesRanges[0];
    const stylesIndent = lineKeyword(lines[stylesStart])?.indent ?? indent;
    const themeBlock = themeStylesBlockText(themeSpecs, stylesIndent).split("\n");
    const merged = kept.length > 0
        ? [...themeBlock.slice(0, -1), ...kept, themeBlock[themeBlock.length - 1]]
        : themeBlock;
    // One merged STYLES block where the first stood; duplicates go.
    const out = [];
    let i = 0;
    while (i < lines.length) {
        const range = stylesRanges.find(([start]) => start === i);
        if (range) {
            if (i === stylesStart)
                out.push(...merged);
            i = range[1] + 1;
            continue;
        }
        out.push(lines[i]);
        i += 1;
    }
    return out.join("\n");
}
//# sourceMappingURL=theme-apply.js.map