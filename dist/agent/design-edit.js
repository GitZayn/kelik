/**
 * Chat iteration editing (design upgrade part C): after a website
 * exists, the user keeps designing it by talking — English or
 * Roman Urdu — instead of regenerating it:
 *
 *   "hero bara karo" / "make the hero bigger"
 *   "rang badlo, neela kar do" / "change the colour to blue"
 *   "testimonials section add karo" / "add a pricing section"
 *   "font badlo, Poppins kar do" / "change the font to Inter"
 *   "dark karo" / "light karo" / "make it dark"
 *
 * This module is the pure half: parse the command, then transform
 * the EXISTING project files (design.json, kelik.json tokens,
 * layouts/main.kelik style block, styles.kelik, the home page).
 * It never regenerates the template and never rewrites content:
 * headings, services, reviews and brief.json stay byte-identical;
 * only design values change, and an added section is seeded only
 * from data already in brief.json (no invented reviews/prices).
 *
 * The filesystem half (find the project, read/write only the
 * changed files) is design-edit-fs.ts, Node/desktop only, so this
 * file stays browser-safe for the voice/chat interface.
 */
/* ------------------------------------------------------------------ */
/* Parsing                                                             */
/* ------------------------------------------------------------------ */
const COLOURS = {
    blue: "#1D4ED8", neela: "#1D4ED8", neeli: "#1D4ED8", navy: "#1B2A4A",
    green: "#15803D", hara: "#15803D", hari: "#15803D", teal: "#0E7C86",
    red: "#DC2626", laal: "#DC2626", lal: "#DC2626", maroon: "#7F1D1D",
    purple: "#7C3AED", baingani: "#7C3AED", jamni: "#7C3AED", violet: "#7C3AED",
    pink: "#DB2777", gulabi: "#DB2777",
    orange: "#EA580C", narangi: "#EA580C",
    yellow: "#CA8A04", peela: "#CA8A04", peeli: "#CA8A04",
    gold: "#B08D3E", sunehra: "#B08D3E", sunehri: "#B08D3E",
    brown: "#6B4226", bhoora: "#6B4226", bhura: "#6B4226",
    black: "#111827", kala: "#111827", kali: "#111827",
    white: "#FFFFFF", safed: "#FFFFFF",
    grey: "#64748B", gray: "#64748B", surmai: "#64748B",
    indigo: "#3B2FBF", emerald: "#059669", rose: "#E11D48", sky: "#0284C7",
    aasmani: "#0284C7", turquoise: "#0D9488", ferozi: "#0D9488",
};
const FONTS = [
    "Playfair Display", "Cormorant Garamond", "Source Serif 4", "DM Serif Display",
    "Libre Baskerville", "Space Grotesk", "Barlow Condensed", "Nunito Sans",
    "Public Sans", "Work Sans", "Open Sans", "Poppins", "Montserrat", "Fraunces",
    "Oswald", "Archivo", "Nunito", "Inter", "Roboto", "Lato", "Jost", "Raleway",
    "Merriweather", "Georgia", "Verdana", "Tahoma", "Arial",
];
/** Style words a user may say instead of a font name. */
const FONT_STYLES = {
    serif: "Playfair Display", classic: "Playfair Display", elegant: "Cormorant Garamond",
    modern: "Inter", clean: "Inter", simple: "Inter", bold: "Archivo",
    rounded: "Nunito", friendly: "Nunito", condensed: "Oswald",
};
function isUrdu(t) { return false; }
/**
 * Parse one chat line into a design-edit command, or null when it
 * is not one (creating a NEW website is not an edit: "make a dark
 * website for my bakery" stays create-website).
 */
export function parseDesignEditCommand(rawIn) {
    const raw = String(rawIn ?? "").trim().replace(/[.!?]+$/, "");
    const t = raw.toLowerCase();
    if (!t)
        return null;
    const urdu = false;
    const creating = /\b(create|build|banao|bana do|new website|nayi website)\b/.test(t)
        || /\b(make|design)\s+(a|an|the)?\s*(dark|light|blue|green|red|modern|new)?\s*(website|site|page)\s+(for|ki|ke liye)\b/.test(t);
    if (creating && !/\b(badlo|change|add|hero)\b/.test(t))
        return null;
    // Personal statements are memory, not edits: "my favourite
    // colour is green" states a preference — only a change verb
    // or website context makes a colour line an edit (QA 3.20.80).
    if (/\bfavou?rite\b/.test(t)
        && !/\b(change|badlo|karo|kar do|make|set|website|site|design|theme|button|background)\b/.test(t))
        return null;
    // System modes are PC settings, not website mode: "turn on
    // dark mode in windows", "airplane mode on karo" — unless a
    // website/site is named as the thing to change.
    if (/\b(airplane|flight|silent|do not disturb) mode\b/.test(t))
        return null;
    if (/\b(dark|light) mode\b/.test(t)
        && /\b(windows|pc|computer|system|laptop|phone|turn on|turn off|switch on|switch off)\b/.test(t)
        && !/\b(website|site|page|design|theme)\b/.test(t))
        return null;
    // Undo — "undo karo", "wapas kar do", "undo that change".
    if (/\b(undo|wapas kar do|wapas karo|pehle jaisa kar do)\b/.test(t)
        && !/\blight\b/.test(t))
        return { kind: "undo", urdu: false, raw };
    // Price — "price £38 se £40 kar do", "change the price from
    // £38 to £40", "single lesson price £40 kar do".
    const prices = [...t.matchAll(/£\s?(\d+(?:\.\d{1,2})?)/g)].map((m) => `£${m[1]}`);
    if (prices.length && /\b(price|qeemat|daam|lesson|package|course)\b/.test(t)
        && /\b(kar do|karo|change|badlo|set|make|se|to)\b/.test(t)) {
        const planM = /^(.+?)\s+(?:price|qeemat)\b/.exec(t);
        return { kind: "price", from: prices.length > 1 ? prices[0] : undefined,
            to: prices[prices.length - 1],
            plan: planM && !/^(the|website|site)$/.test(planM[1].trim()) ? planM[1].trim() : undefined,
            urdu, raw };
    }
    // Text — headline/tagline/phone/email, or quoted replace.
    const quoted = [...raw.matchAll(/["\u201c]([^"\u201d]{2,160})["\u201d]/g)].map((m) => m[1].trim());
    if (quoted.length >= 2 && /\b(badlo|change|replace|se)\b/.test(t))
        return { kind: "text", field: "replace", from: quoted[0], value: quoted[1], urdu, raw };
    const emailM = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(t);
    if (emailM && /\b(email|mail)\b/.test(t) && /\b(kar do|karo|change|badlo|set)\b/.test(t))
        return { kind: "text", field: "email", value: emailM[0], urdu, raw };
    const phoneM = /(\+?\d[\d ]{8,}\d)/.exec(raw);
    if (phoneM && /\b(phone|number|mobile)\b/.test(t) && /\b(kar do|karo|change|badlo|set)\b/.test(t))
        return { kind: "text", field: "phone", value: phoneM[1].trim(), urdu, raw };
    if (quoted.length >= 1 && /\b(headline|heading|title|tagline)\b/.test(t))
        return { kind: "text", field: /tagline/.test(t) ? "tagline" : "headline", value: quoted[0], urdu, raw };
    // Remove section/page — "faq section hata do", "gallery page
    // remove karo". Never home/index.
    const removeM = /\b(hata do|hatao|remove|delete|nikal do)\b/.test(t);
    if (removeM) {
        const sec = /\b(testimonials?|reviews?|faq|pricing|prices?)\b/.exec(t);
        if (sec && /\bsection\b/.test(t))
            return { kind: "remove", what: "section", name: sec[1], urdu, raw };
        const pageM = /\b([a-z][a-z -]{1,30}?)\s+page\b/.exec(t);
        if (pageM && !/^(home|index|the|website)$/.test(pageM[1].trim()))
            return { kind: "remove", what: "page", name: pageM[1].trim(), urdu, raw };
        if (sec)
            return { kind: "remove", what: "section", name: sec[1], urdu, raw };
    }
    // Add page — "gallery page add karo", "add a gallery page".
    const addPageM = /\badd\s+(?:a\s+|an\s+)?([a-z][a-z -]{1,30}?)\s+page\b/.exec(t)
        || /\b([a-z][a-z -]{1,30}?)\s+page\s+(?:add|lagao|banao)\b/.exec(t);
    if (addPageM && !/^(home|index|new|the|website)$/.test(addPageM[1].trim()))
        return { kind: "add-page", page: addPageM[1].trim(), urdu, raw };
    // Dark / light — "dark karo", "website dark kar do", "make it
    // dark", "dark mode on karo", "light karo", "wapas light karo".
    if (/\b(dark|light)\b/.test(t)
        && !/\b(colour|color|rang|blue|neela|green|hara|red|laal|pink|gulabi)\b/.test(t)
        && /\b(karo|kar do|mode|make|theme|website|site|design|wapas|on|off)\b/.test(t)
        && !/\b(dark|light)\s+(website|site|page)\s+(for|banao|create)\b/.test(t)) {
        return { kind: "mode", mode: /\bdark\b/.test(t) && !/\blight\b/.test(t) ? "dark" : "light", urdu, raw };
    }
    // Hero size — "hero bara karo", "hero chota karo", "make the
    // hero bigger/smaller", "increase the hero size".
    if (/\bhero\b/.test(t)) {
        if (/\b(bara|bada|barha|bigger|larger|increase|big)\b/.test(t))
            return { kind: "hero-size", direction: 1, urdu, raw };
        if (/\b(chota|chhota|smaller|decrease|small|kam)\b/.test(t))
            return { kind: "hero-size", direction: -1, urdu, raw };
    }
    // Add a section — "testimonials section add karo", "faq lagao",
    // "add a pricing section", "section add karo" (which one? ask).
    const section = /\b(testimonials?|reviews?)\b/.test(t) ? "reviews"
        : /\b(faq|faqs|frequently asked|sawal jawab)\b/.test(t) ? "faq"
            : /\b(pricing|prices?|qeemat|daam)\b/.test(t) ? "pricing"
                : undefined;
    const wantsAdd = /\b(add|lagao|shamil|daalo|dalo|insert|chahiye)\b/.test(t);
    if (section && (wantsAdd || /\bsection\b/.test(t))) {
        return { kind: "add-section", section, urdu, raw };
    }
    if (/\bsection\b/.test(t) && wantsAdd)
        return { kind: "add-section", section: undefined, urdu, raw };
    // Font — "font badlo", "font Poppins kar do", "change the font
    // to Inter", "heading font serif karo".
    if (/\bfont\b/.test(t) && /\b(badlo|change|karo|kar do|to|set|use|lagao)\b/.test(t)) {
        const target = /\b(heading|headings|title)\b/.test(t) ? "heading"
            : /\b(body|text|paragraph)\b/.test(t) ? "body" : "both";
        let font;
        for (const name of FONTS) {
            if (new RegExp(`\\b${name.replace(/ /g, "\\s+")}\\b`, "i").test(t)) {
                font = name;
                break;
            }
        }
        if (!font) {
            for (const [word, name] of Object.entries(FONT_STYLES)) {
                if (new RegExp(`\\b${word}\\b`).test(t)) {
                    font = name;
                    break;
                }
            }
        }
        if (!font) {
            // A family the user named that we do not list: take their
            // words after "font to / font ko", minus instruction words.
            const m = /\bfont\s+(?:to|ko|is)?\s*([a-z][a-z ]{1,28}?)(?:\s+(?:karo|kar do|please|font))?\s*$/i.exec(raw);
            const words = (m?.[1] ?? "").trim().split(/\s+/)
                .filter((w) => !/^(badlo|change|karo|kar|do|the|a|please|set|use|lagao)$/i.test(w));
            if (words.length >= 1 && words.length <= 3 && words.join(" ").length >= 3) {
                font = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
            }
        }
        return { kind: "font", font, target, urdu, raw };
    }
    // Colour — "rang badlo", "rang neela kar do", "change the
    // colour to blue", "button colour red karo", "#1d4ed8 kar do".
    const colourWord = /\b(colour|color|rang)\b/.test(t);
    const hex = /#([0-9a-f]{6})\b/i.exec(t);
    let named;
    for (const [name, value] of Object.entries(COLOURS)) {
        if (new RegExp(`\\b${name}\\b`).test(t)) {
            named = { name, hex: value };
            break;
        }
    }
    if (colourWord || (hex && /\b(karo|kar do|change|badlo|make|set)\b/.test(t))
        || (named && /\bmake it\b/.test(t))
        || (named && /\b(karo|kar do|badlo|change)\b/.test(t) && /\b(website|site|design|theme|button|background)\b/.test(t))) {
        const slot = /\b(accent|button|buttons)\b/.test(t) ? "accent"
            : /\b(background|paper|bg)\b/.test(t) ? "paper"
                : /\b(text|ink|likhai)\b/.test(t) ? "ink" : "brand";
        return {
            kind: "colour", slot, urdu, raw,
            colour: hex ? { name: `#${hex[1].toUpperCase()}`, hex: `#${hex[1].toUpperCase()}` } : named,
        };
    }
    return null;
}
/** The question to ask when a slot is missing — never guess. */
export function designEditClarification(cmd) {
    if (cmd.kind === "colour" && !cmd.colour) {
        return cmd.urdu
            ? "Konsa rang karun? Neela, hara, laal, gulabi, narangi, baingani — ya koi hex code bata do, maslan #1D4ED8."
            : "Which colour? Blue, green, red, pink, orange, purple — or give me a hex code like #1D4ED8.";
    }
    if (cmd.kind === "font" && !cmd.font) {
        return cmd.urdu
            ? "Konsa font karun? Poppins, Inter, Playfair Display (serif), Montserrat — naam bata do."
            : "Which font? Poppins, Inter, Playfair Display (serif), Montserrat — tell me the name.";
    }
    if (cmd.kind === "add-section" && !cmd.section) {
        return cmd.urdu
            ? "Konsa section add karun — testimonials (reviews), FAQ, ya pricing?"
            : "Which section should I add — testimonials, FAQ, or pricing?";
    }
    return null;
}
/** What Kelik says while it does the edit, in the user's mix. */
export function designEditSummary(cmd) {
    if (cmd.urdu) {
        switch (cmd.kind) {
            case "hero-size": return cmd.direction > 0 ? "Theek hai, hero bara kar raha hun." : "Theek hai, hero chota kar raha hun.";
            case "colour": return `Theek hai, rang ${cmd.colour?.name ?? ""} kar raha hun.`.replace(/\s+/g, " ");
            case "add-section": return "Theek hai, section add kar raha hun.";
            case "font": return `Theek hai, font ${cmd.font ?? ""} kar raha hun.`.replace(/\s+/g, " ");
            case "mode": return cmd.mode === "dark" ? "Theek hai, website dark kar raha hun." : "Theek hai, website light kar raha hun.";
            case "price": return `Theek hai, price ${cmd.to} kar raha hun.`;
            case "text": return "Theek hai, text badal raha hun.";
            case "add-page": return `Theek hai, ${cmd.page} page add kar raha hun.`;
            case "remove": return "Theek hai, hata raha hun.";
            case "undo": return "Theek hai, pichli tabdeeli wapas kar raha hun.";
        }
    }
    switch (cmd.kind) {
        case "hero-size": return cmd.direction > 0 ? "Making the hero bigger." : "Making the hero smaller.";
        case "colour": return `Changing the colour to ${cmd.colour?.name ?? "that"}.`;
        case "add-section": return "Adding that section to your website.";
        case "font": return `Changing the font to ${cmd.font ?? "that"}.`;
        case "mode": return cmd.mode === "dark" ? "Making your website dark." : "Making your website light.";
        case "price": return `Changing the price to ${cmd.to}.`;
        case "text": return "Changing that text on your website.";
        case "add-page": return `Adding a ${cmd.page} page.`;
        case "remove": return "Removing that from your website.";
        case "undo": return "Undoing the last website change.";
    }
}
function q(value) {
    return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
function block(keyword, arg, children) {
    const head = arg === null ? keyword : `${keyword} ${q(arg)}`;
    return [head, ...children.map((l) => (l === "" ? l : `    ${l}`)), "END"];
}
function parseJson(text) {
    if (!text)
        return null;
    try {
        const value = JSON.parse(text);
        return value && typeof value === "object" && !Array.isArray(value) ? value : null;
    }
    catch {
        return null;
    }
}
function stableJson(value) {
    return `${JSON.stringify(value, null, 2)}\n`;
}
function hexSwap(text, from, to) {
    if (!/^#[0-9a-f]{6}$/i.test(from) || from.toUpperCase() === to.toUpperCase())
        return text;
    return text.replace(new RegExp(from.replace("#", "#"), "gi"), to.toUpperCase());
}
function lighten(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    if (!Number.isFinite(n))
        return hex;
    const mix = (v) => Math.round(v + (255 - v) * amount);
    return `#${[mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255)]
        .map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
function darken(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    if (!Number.isFinite(n))
        return hex;
    const mix = (v) => Math.round(v * (1 - amount));
    return `#${[mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255)]
        .map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
function fontStack(family) {
    const serif = ["Playfair Display", "Fraunces", "Cormorant Garamond", "Source Serif 4", "DM Serif Display", "Libre Baskerville", "Merriweather", "Georgia"];
    const condensed = ["Oswald", "Barlow Condensed", "Archivo"];
    if (serif.includes(family))
        return `${family}, Georgia, 'Times New Roman', serif`;
    if (condensed.includes(family))
        return `${family}, 'Arial Narrow', Arial, sans-serif`;
    return `${family}, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`;
}
/** Replace the FONT lines in the layout STYLE block: the direct
 *  STYLE child is the body font, H1/H2/H3 children are headings. */
function editLayoutFonts(layout, heading, body) {
    const lines = layout.split("\n");
    let ctx = "";
    return lines.map((line) => {
        // Generated layout: STYLE children sit at 4 spaces, the
        // H1/H2/H3 sub-blocks' children at 8.
        const head = /^(\s*)(H1|H2|H3|BUTTON|LINK|HEADER|FOOTER)\s*$/.exec(line);
        if (head && head[1].length === 4)
            ctx = head[2];
        if (/^\s*END\s*$/.test(line) && line.length - line.trimStart().length === 4)
            ctx = "";
        const font = /^(\s*)FONT\s+"[^"]*"\s*$/.exec(line);
        if (font) {
            const indent = font[1].length;
            if (["H1", "H2", "H3"].includes(ctx) && heading)
                return `${font[1]}FONT ${q(fontStack(heading))}`;
            if (!ctx && indent === 4 && body)
                return `${font[1]}FONT ${q(fontStack(body))}`;
        }
        return line;
    }).join("\n");
}
/** Replace the H1 SIZE in the layout STYLE block. */
function editLayoutH1Size(layout, sizePx) {
    const lines = layout.split("\n");
    let inH1 = false;
    return lines.map((line) => {
        if (/^\s*H1\s*$/.test(line))
            inH1 = true;
        else if (inH1 && /^\s*END\s*$/.test(line))
            inH1 = false;
        else if (inH1 && /^\s*SIZE\s+"/.test(line)) {
            inH1 = false;
            return line.replace(/SIZE\s+"[^"]*"/, `SIZE "${sizePx}px"`);
        }
        return line;
    }).join("\n");
}
/** Set/replace the PADDING prop of the FIRST section (the hero)
 *  on the home page. Content lines are untouched. */
function editHeroPadding(page, padding) {
    const lines = page.split("\n");
    const start = lines.findIndex((l) => /^\s*SECTION\b/.test(l));
    if (start < 0)
        return page;
    const indent = `${lines[start].match(/^\s*/)?.[0] ?? ""}    `;
    for (let i = start + 1; i < Math.min(start + 10, lines.length); i += 1) {
        if (/^\s*PADDING\s+"/.test(lines[i])) {
            lines[i] = `${indent}PADDING ${q(padding)}`;
            return lines.join("\n");
        }
        if (/^\s*(H1|H2|COLUMNS|DIV|P|IMAGE)\b/.test(lines[i]))
            break;
    }
    const classAt = lines.findIndex((l, i) => i > start && i < start + 6 && /^\s*CLASS\s+"/.test(l));
    lines.splice(classAt >= 0 ? classAt + 1 : start + 1, 0, `${indent}PADDING ${q(padding)}`);
    return lines.join("\n");
}
/** Targeted BACKGROUND swap inside one named class block of
 *  styles.kelik (card / section-alt / review-card). */
function editClassBackground(styles, className, to) {
    const lines = styles.split("\n");
    let inClass = false;
    return lines.map((line) => {
        if (new RegExp(`^\\s*CLASS\\s+"${className}"`).test(line))
            inClass = true;
        else if (inClass && /^\s*END\s*$/.test(line))
            inClass = false;
        else if (inClass && /^\s*BACKGROUND\s+"/.test(line)) {
            inClass = false;
            return line.replace(/BACKGROUND\s+"[^"]*"/, `BACKGROUND ${q(to)}`);
        }
        return line;
    }).join("\n");
}
/** Targeted BACKGROUND/COLOR swap inside the layout HEADER block
 *  (only when the header is light; a dark header stays dark). */
function editHeaderColours(layout, bg, fg) {
    const lines = layout.split("\n");
    let inHeader = false;
    let done = false; // only the STYLE header (first one), never BODY's
    return lines.map((line) => {
        if (!done && /^\s{4}HEADER\s*$/.test(line))
            inHeader = true;
        else if (inHeader && /^\s{4}END\s*$/.test(line)) {
            inHeader = false;
            done = true;
        }
        else if (inHeader && /^\s*BACKGROUND\s+"/.test(line))
            return line.replace(/BACKGROUND\s+"[^"]*"/, `BACKGROUND ${q(bg)}`);
        else if (inHeader && /^\s*COLOR\s+"/.test(line))
            return line.replace(/COLOR\s+"[^"]*"/, `COLOR ${q(fg)}`);
        return line;
    }).join("\n");
}
const SECTION_HEADING = {
    reviews: "What customers say",
    faq: "Frequently asked questions",
    pricing: "Pricing",
};
/**
 * Build the added section from brief.json data only. No invented
 * reviews or prices: with no data the section says so plainly and
 * the owner fills it in Studio.
 */
function sectionLines(section, brief) {
    const name = typeof brief?.name === "string" ? brief.name : "us";
    const children = [`H2 ${q(SECTION_HEADING[section])}`];
    if (section === "reviews") {
        const reviews = Array.isArray(brief?.reviews) ? brief.reviews.filter((r) => r?.text && r?.author) : [];
        if (reviews.length === 0) {
            children.push(`P "Customer reviews will appear here. Add your real reviews in Kelik Studio and they will show in this section."`);
        }
        else {
            for (const review of reviews.slice(0, 6)) {
                const attribution = review.rating
                    ? `— ${review.author} · Rated ${review.rating}/5${review.source ? ` on ${review.source}` : ""}`
                    : `— ${review.author}${review.source ? ` · ${review.source}` : ""}`;
                children.push(...block("DIV", null, [
                    `CLASS "review-card"`, `P ${q(`"${review.text}"`)}`, `TEXT ${q(attribution)}`,
                ]));
            }
        }
    }
    else if (section === "faq") {
        const items = (Array.isArray(brief?.faqs) ? brief.faqs : [])
            .filter((f) => f?.question && f?.answer)
            .map((f) => block("ITEM", String(f.question), [`P ${q(String(f.answer))}`]));
        const areas = Array.isArray(brief?.location?.areas) ? brief.location.areas : [];
        if (areas.length > 0 || brief?.location?.city) {
            const where = areas.length > 0
                ? `We cover ${brief?.location?.city ? `${brief.location.city} and ` : ""}${areas.join(", ")}.`
                : `We cover ${brief?.location?.city} and the surrounding areas.`;
            items.push(block("ITEM", "Which areas do you cover?", [`P ${q(where)}`]));
        }
        const priced = (Array.isArray(brief?.services) ? brief.services : []).filter((s) => s?.price);
        if (priced.length > 0) {
            items.push(block("ITEM", "How much does it cost?", [`P ${q(`Our current prices — ${priced.map((s) => `${s.name}: ${s.price}`).join("; ")}. The price is agreed before we start.`)}`]));
        }
        if (brief?.hoursText) {
            items.push(block("ITEM", "When are you open?", [`P ${q(`Our opening hours are ${brief.hoursText}.`)}`]));
        }
        if (items.length === 0) {
            items.push(block("ITEM", `How do I contact ${name}?`, [`P "Send us a message or call and we will get back to you as soon as we can."`]));
        }
        children.push(...block("ACCORDION", null, items.flat()));
    }
    else {
        const plans = Array.isArray(brief?.pricingPlans) ? brief.pricingPlans.filter((p) => p?.name && p?.price) : [];
        const priced = (Array.isArray(brief?.services) ? brief.services : []).filter((s) => s?.name && s?.price);
        if (plans.length > 0) {
            for (const plan of plans.slice(0, 6)) {
                children.push(...block("DIV", null, [
                    `CLASS "card"`, `H3 ${q(String(plan.name))}`, `P ${q(String(plan.price))}`,
                    ...(plan.details ? [`P ${q(String(plan.details))}`] : []),
                ]));
            }
        }
        else if (priced.length > 0) {
            for (const service of priced.slice(0, 9)) {
                children.push(...block("DIV", null, [
                    `CLASS "card"`, `H3 ${q(String(service.name))}`, `P ${q(String(service.price))}`,
                    ...(service.description ? [`P ${q(String(service.description))}`] : []),
                ]));
            }
        }
        else {
            children.push(...block("DIV", null, [
                `CLASS "card"`, `H3 "Get a quote"`,
                `P ${q(`Contact ${name} for current prices — every quote is agreed before we start.`)}`,
            ]));
        }
    }
    return [
        `// kelik:chat-section ${section}`,
        ...block("SECTION", null, [`CLASS "section-alt"`, `EFFECT REVEAL STAGGER "90"`, ...children]),
    ];
}
/**
 * Apply one parsed command to a map of existing project files
 * (relative posix paths -> contents). Returns only changed files.
 * The input map is never mutated; content is never regenerated.
 */
export function applyDesignEdit(files, cmd) {
    const fail = (message, extra = {}) => ({
        ok: false, changed: {}, changedFiles: [], message, detail: message, ...extra,
    });
    const clarification = designEditClarification(cmd);
    if (clarification)
        return fail(clarification, { needsClarification: true });
    const design = parseJson(files["design.json"]);
    if (!design) {
        return fail(cmd.urdu
            ? "Abhi koi website project nahi mila jise edit karun. Pehle website banao, phir main usi ko chat se badalta rahunga."
            : "I could not find an existing website project to edit. Create the website first, then I can keep changing it from chat.");
    }
    const kelik = parseJson(files["kelik.json"]);
    const brief = parseJson(files["brief.json"]);
    const entry = typeof kelik?.entry === "string" ? kelik.entry : "index.kelik";
    const layoutPath = "layouts/main.kelik";
    const stylesPath = typeof kelik?.styles === "string" ? kelik.styles : "styles.kelik";
    const out = { ...files };
    design.palette = design.palette ?? {};
    design.typography = design.typography ?? {};
    design.layout = design.layout ?? {};
    let detail = "";
    let message = "";
    const record = () => {
        design.chatEdits = [...(Array.isArray(design.chatEdits) ? design.chatEdits : []),
            { command: cmd.raw, kind: cmd.kind, detail }];
        design.rationale = [...(Array.isArray(design.rationale) ? design.rationale : []),
            `Chat edit: ${detail}`];
    };
    const syncTokens = () => {
        if (!kelik)
            return;
        kelik.tokens = kelik.tokens ?? {};
        for (const slot of ["brand", "accent", "paper", "ink"]) {
            if (design.palette[slot])
                kelik.tokens[slot] = design.palette[slot];
        }
    };
    if (cmd.kind === "hero-size") {
        const current = parseInt(String(design.typography.h1Size ?? "50px"), 10) || 50;
        const next = Math.min(84, Math.max(36, current + cmd.direction * 8));
        if (next === current) {
            return { ok: true, alreadyDone: true, changed: {}, changedFiles: [], detail: `hero heading already ${current}px`,
                message: cmd.urdu ? `Hero pehle hi ${cmd.direction > 0 ? "sab se bara" : "sab se chota"} hai (${current}px).`
                    : `The hero is already as ${cmd.direction > 0 ? "big" : "small"} as it goes (${current}px).` };
        }
        const sectionPad = parseInt(String(design.layout.sectionPadding ?? "56px"), 10) || 56;
        const heroPad = parseInt(String(design.layout.heroPadding ?? `${Math.round(sectionPad * 1.6)}px`), 10)
            + cmd.direction * 24;
        const heroPadding = `${Math.min(160, Math.max(40, heroPad))}px 0`;
        design.typography.h1Size = `${next}px`;
        design.layout.heroPadding = heroPadding;
        detail = `hero heading ${current}px -> ${next}px, hero padding ${heroPadding}`;
        if (out[layoutPath])
            out[layoutPath] = editLayoutH1Size(out[layoutPath], next);
        if (out[entry])
            out[entry] = editHeroPadding(out[entry], heroPadding);
        message = cmd.urdu
            ? `Ho gaya — hero ${cmd.direction > 0 ? "bara" : "chota"} kar diya hai (heading ${next}px). Baaki website waisi ki waisi hai.`
            : `Done — the hero is ${cmd.direction > 0 ? "bigger" : "smaller"} now (heading ${next}px). The rest of the website is untouched.`;
    }
    else if (cmd.kind === "colour" && cmd.colour) {
        const old = String(design.palette[cmd.slot] ?? "");
        const hex = cmd.colour.hex.toUpperCase();
        if (old.toUpperCase() === hex) {
            return { ok: true, alreadyDone: true, changed: {}, changedFiles: [], detail: `${cmd.slot} already ${hex}`,
                message: cmd.urdu ? `Rang pehle hi ${cmd.colour.name} hai.` : `The colour is already ${cmd.colour.name}.` };
        }
        design.palette[cmd.slot] = hex;
        if (cmd.slot === "paper" && kelik?.tokens)
            kelik.tokens.light = lighten(hex, 0.92);
        syncTokens();
        // Brand/accent hexes are baked into pills/gradients across the
        // .kelik files: swap the exact old hex everywhere it appears.
        // Paper/ink are token-driven (and white is also text-on-dark),
        // so those stay targeted to design.json + tokens. A hex shared
        // with another palette slot is never swapped blindly.
        const shared = ["brand", "accent", "paper", "ink"]
            .some((slot) => slot !== cmd.slot && String(design.palette[slot] ?? "").toUpperCase() === old.toUpperCase());
        if ((cmd.slot === "brand" || cmd.slot === "accent") && old && !shared) {
            for (const path of Object.keys(out)) {
                if (path.endsWith(".kelik"))
                    out[path] = hexSwap(out[path], old, hex);
            }
        }
        detail = `${cmd.slot} colour ${old || "(none)"} -> ${hex} (${cmd.colour.name})`;
        message = cmd.urdu
            ? `Ho gaya — ${cmd.slot === "brand" ? "website ka main rang" : cmd.slot} ${cmd.colour.name} kar diya hai. Content waisa hi hai.`
            : `Done — the ${cmd.slot === "brand" ? "main" : cmd.slot} colour is ${cmd.colour.name} now. Your content is unchanged.`;
    }
    else if (cmd.kind === "add-section" && cmd.section) {
        const page = out[entry];
        if (!page) {
            return fail(cmd.urdu ? `Home page (${entry}) nahi mila, section add nahi kar saka.`
                : `I could not find the home page (${entry}), so I did not add the section.`);
        }
        const heading = SECTION_HEADING[cmd.section];
        if (page.includes(`kelik:chat-section ${cmd.section}`) || page.includes(`H2 ${q(heading)}`)) {
            return { ok: true, alreadyDone: true, changed: {}, changedFiles: [], detail: `${cmd.section} section already present`,
                message: cmd.urdu ? `${heading} wala section pehle se website par hai, dobara nahi lagaya.`
                    : `The ${heading} section is already on the website, so I did not add it twice.` };
        }
        const lines = page.split("\n");
        const added = sectionLines(cmd.section, brief).map((l) => (l === "" ? l : `    ${l}`));
        const ctaAt = lines.findIndex((l) => /^\s*INCLUDE\s+"partials\/cta\.kelik"/.test(l));
        const endBodyAt = lines.findIndex((l) => /^END BODY\s*$/.test(l));
        const insertAt = ctaAt >= 0 ? ctaAt : endBodyAt >= 0 ? endBodyAt : lines.length;
        lines.splice(insertAt, 0, ...added, "");
        out[entry] = lines.join("\n");
        const order = Array.isArray(design.layout.sectionOrder) ? design.layout.sectionOrder : [];
        if (!order.includes(cmd.section))
            design.layout.sectionOrder = [...order, cmd.section];
        detail = `added ${cmd.section} section ("${heading}") to ${entry}, seeded from brief.json`;
        message = cmd.urdu
            ? `Ho gaya — ${heading} ka section home page par add kar diya hai. Purana content waisa hi hai.`
            : `Done — added the ${heading} section to the home page. Everything already there stayed as it was.`;
    }
    else if (cmd.kind === "font" && cmd.font) {
        const heading = cmd.target !== "body" ? cmd.font : undefined;
        const body = cmd.target !== "heading" ? cmd.font : undefined;
        if ((!heading || design.typography.heading === heading) && (!body || design.typography.body === body)) {
            return { ok: true, alreadyDone: true, changed: {}, changedFiles: [], detail: `font already ${cmd.font}`,
                message: cmd.urdu ? `Font pehle hi ${cmd.font} hai.` : `The font is already ${cmd.font}.` };
        }
        if (heading)
            design.typography.heading = heading;
        if (body)
            design.typography.body = body;
        if (out[layoutPath])
            out[layoutPath] = editLayoutFonts(out[layoutPath], heading, body);
        detail = `font ${cmd.target} -> ${cmd.font}`;
        message = cmd.urdu
            ? `Ho gaya — font ${cmd.font} kar diya hai.`
            : `Done — the font is ${cmd.font} now.`;
    }
    else if (cmd.kind === "mode") {
        if (design.mode === cmd.mode) {
            return { ok: true, alreadyDone: true, changed: {}, changedFiles: [], detail: `already ${cmd.mode}`,
                message: cmd.urdu ? `Website pehle hi ${cmd.mode} hai.` : `The website is already ${cmd.mode}.` };
        }
        const oldPaper = String(design.palette.paper ?? "#FFFFFF");
        const oldInk = String(design.palette.ink ?? "#17202A");
        const oldLight = String(kelik?.tokens?.light ?? "");
        if (cmd.mode === "dark") {
            // Stash the exact light palette so "light karo" restores it.
            design.lightPalette = { ...design.palette };
            design.lightToken = kelik?.tokens?.light ?? lighten(String(design.palette.brand ?? "#1D4ED8"), 0.92);
            design.palette.paper = "#0F172A";
            design.palette.ink = "#F1F5F9";
            if (kelik?.tokens)
                kelik.tokens.light = "#1E293B";
        }
        else {
            const light = design.lightPalette ?? {};
            design.palette.paper = light.paper ?? "#FFFFFF";
            design.palette.ink = light.ink ?? "#17202A";
            if (kelik?.tokens)
                kelik.tokens.light = design.lightToken ?? lighten(String(design.palette.brand ?? "#1D4ED8"), 0.92);
        }
        // Baked light surfaces must follow the mode or light ink lands
        // on a light band (KL3108 contrast): the hero gradient stops
        // and any inline background in the old "light" token colour.
        const gradient = out[entry]?.match(/EFFECT GRADIENT FROM "(#[0-9A-Fa-f]{6})" TO "(#[0-9A-Fa-f]{6})"/);
        if (gradient && out[entry]) {
            if (cmd.mode === "dark") {
                design.lightGradient = [gradient[1], gradient[2]];
                const brand = String(design.palette.brand ?? "#1D4ED8");
                out[entry] = out[entry].replace(/EFFECT GRADIENT FROM "#[0-9A-Fa-f]{6}" TO "#[0-9A-Fa-f]{6}"/, `EFFECT GRADIENT FROM "#0F172A" TO "${darken(brand, 0.55)}"`);
            }
            else if (Array.isArray(design.lightGradient)) {
                out[entry] = out[entry].replace(/EFFECT GRADIENT FROM "#[0-9A-Fa-f]{6}" TO "#[0-9A-Fa-f]{6}"/, `EFFECT GRADIENT FROM "${design.lightGradient[0]}" TO "${design.lightGradient[1]}"`);
            }
        }
        const bandFrom = cmd.mode === "dark" ? oldLight : "#1E293B";
        const bandTo = cmd.mode === "dark" ? "#1E293B" : String(design.lightToken ?? "");
        if (bandFrom && bandTo && bandFrom.toUpperCase() !== bandTo.toUpperCase()) {
            for (const path of Object.keys(out)) {
                if (path.endsWith(".kelik"))
                    out[path] = hexSwap(out[path], bandFrom, bandTo);
            }
        }
        design.mode = cmd.mode;
        syncTokens();
        if (out[stylesPath]) {
            const card = cmd.mode === "dark" ? "#1E293B" : "#FFFFFF";
            const band = cmd.mode === "dark" ? "#1E293B" : String(kelik?.tokens?.light ?? "#F1F5F9");
            out[stylesPath] = editClassBackground(editClassBackground(out[stylesPath], "card", card), "section-alt", band);
            out[stylesPath] = editClassBackground(out[stylesPath], "review-card", band);
        }
        // A light header (paper bg / ink text) follows the mode; a
        // header that was already dark (ink bg / white text) is left.
        if (out[layoutPath] && design.layout.headerDark !== true) {
            out[layoutPath] = editHeaderColours(out[layoutPath], String(design.palette.paper), String(design.palette.ink));
        }
        detail = `mode ${cmd.mode}: paper ${oldPaper} -> ${design.palette.paper}, ink ${oldInk} -> ${design.palette.ink}`;
        message = cmd.urdu
            ? `Ho gaya — website ${cmd.mode} kar di hai. ${cmd.mode === "dark" ? "Light karna ho to bas 'light karo' keh do." : ""}`.trim()
            : `Done — the website is ${cmd.mode} now.${cmd.mode === "dark" ? " Say 'light karo' any time to switch back." : ""}`;
    }
    let deletedFiles = [];
    let verifyNeedle;
    const replaceEverywhere = (from, to) => {
        let n = 0;
        for (const path of Object.keys(out)) {
            if (!/\.(kelik|json|md)$/.test(path))
                continue;
            const before = out[path];
            if (before.includes(from)) {
                out[path] = before.split(from).join(to);
                n += 1;
            }
        }
        return n;
    };
    if (cmd.kind === "price") {
        // Resolve which old price: explicit from, else the plan named
        // in brief.json, else ask by failing honestly (never guess a
        // price the user did not name — standing rule).
        let from = cmd.from;
        if (!from && brief && Array.isArray(brief.pricingPlans) && cmd.plan) {
            const plan = brief.pricingPlans.find((pl) => String(pl.name ?? "").toLowerCase().includes(cmd.plan)
                || cmd.plan.includes(String(pl.name ?? "").toLowerCase().split(" ")[0]));
            if (plan)
                from = String(plan.price).replace(/^From\s*/i, "");
        }
        if (!from)
            return fail(cmd.urdu
                ? "Konsi price badlun? Purani aur nayi dono bata do, maslan: price £38 se £40 kar do."
                : "Which price should I change? Tell me old and new, e.g. change the price from £38 to £40.");
        if (from === cmd.to)
            return { ok: true, alreadyDone: true, changed: {}, changedFiles: [],
                detail: `price already ${cmd.to}`, message: cmd.urdu ? `Price pehle hi ${cmd.to} hai.` : `The price is already ${cmd.to}.` };
        const n = replaceEverywhere(from, cmd.to);
        if (!n)
            return fail(cmd.urdu ? `${from} wali price website par nahi mili, kuch nahi badla.`
                : `I could not find ${from} on the website, so nothing was changed.`);
        if (brief && Array.isArray(brief.pricingPlans)) {
            for (const pl of brief.pricingPlans)
                if (String(pl.price).includes(from))
                    pl.price = String(pl.price).replace(from, cmd.to);
            out["brief.json"] = stableJson(brief);
        }
        detail = `price ${from} -> ${cmd.to} in ${n} file(s)`;
        verifyNeedle = cmd.to;
        message = cmd.urdu ? `Ho gaya — price ${from} se ${cmd.to} kar di hai.` : `Done — the price is ${cmd.to} now (was ${from}).`;
    }
    else if (cmd.kind === "text") {
        let from = cmd.from;
        if (cmd.field === "headline")
            from = String(brief?.hero?.headline ?? "");
        if (cmd.field === "tagline")
            from = String(brief?.tagline ?? "");
        if (cmd.field === "phone")
            from = String(brief?.contact?.phoneDisplay ?? brief?.contact?.phone ?? "");
        if (cmd.field === "email")
            from = String(brief?.contact?.email ?? "");
        if (!from)
            return fail(cmd.urdu ? "Purana text nahi mila, kuch nahi badla. Dono bata do: \"purana\" ko \"naya\" se badal do."
                : "I could not find the old text, so nothing was changed. Give me both: change \"old\" to \"new\".");
        const n = replaceEverywhere(from, cmd.value);
        if (!n)
            return fail(cmd.urdu ? `"${from}" website par nahi mila, kuch nahi badla.`
                : `"${from}" is not on the website, so nothing was changed.`);
        if (brief) {
            if (cmd.field === "headline") {
                brief.hero = brief.hero ?? {};
                brief.hero.headline = cmd.value;
            }
            if (cmd.field === "tagline")
                brief.tagline = cmd.value;
            if (cmd.field === "phone") {
                brief.contact = brief.contact ?? {};
                brief.contact.phone = cmd.value;
                brief.contact.phoneDisplay = cmd.value;
            }
            if (cmd.field === "email") {
                brief.contact = brief.contact ?? {};
                brief.contact.email = cmd.value;
            }
            out["brief.json"] = stableJson(brief);
        }
        detail = `${cmd.field} text -> "${cmd.value}" in ${n} file(s)`;
        verifyNeedle = cmd.value;
        message = cmd.urdu ? `Ho gaya — ${cmd.field} badal diya hai: "${cmd.value}".`
            : `Done — the ${cmd.field} is now "${cmd.value}".`;
    }
    else if (cmd.kind === "add-page") {
        const slug = cmd.page.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const path = `${slug}.kelik`;
        if (out[path])
            return { ok: true, alreadyDone: true, changed: {}, changedFiles: [],
                detail: `${path} already exists`, message: cmd.urdu ? `${cmd.page} page pehle se hai.` : `The ${cmd.page} page already exists.` };
        const title = cmd.page.replace(/\b\w/g, (c) => c.toUpperCase());
        const name = String(brief?.name ?? design.name ?? "Our Business");
        out[path] = [
            `PAGE ${q(`${name} — ${title}`)}`, "", "HEAD",
            `    TITLE ${q(`${title} | ${name}`)}`,
            `    DESCRIPTION ${q(`${title} at ${name}.`)}`,
            '    LANGUAGE "English"', "END HEAD", "", 'LAYOUT "main"', "", "BODY",
            "    SECTION", `        H1 ${q(title)}`,
            `        P ${q(`Welcome to the ${title} page of ${name}.`)}`,
            "    END", "END BODY", "", "END PAGE", "",
        ].join("\n");
        if (kelik && Array.isArray(kelik.pages) && !kelik.pages.some((pg) => pg.file === path))
            kelik.pages.splice(Math.max(0, kelik.pages.length - 1), 0, { file: path, label: title, path: `${slug}.html` });
        detail = `added page ${path}`;
        verifyNeedle = title;
        message = cmd.urdu ? `Ho gaya — ${title} page add kar diya hai. Us par kya likhna hai, bata do to laga dunga.`
            : `Done — added the ${title} page. Tell me what should go on it and I will fill it in.`;
    }
    else if (cmd.kind === "remove" && cmd.what === "page") {
        const slug = cmd.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const path = `${slug}.kelik`;
        if (!out[path] || slug === "index")
            return fail(cmd.urdu
                ? `${cmd.name} page nahi mila, kuch nahi hataya.` : `I could not find a ${cmd.name} page, so nothing was removed.`);
        delete out[path];
        deletedFiles = [path];
        if (kelik && Array.isArray(kelik.pages))
            kelik.pages = kelik.pages.filter((pg) => pg.file !== path);
        detail = `removed page ${path}`;
        message = cmd.urdu ? `Ho gaya — ${cmd.name} page hata diya hai. Wapas chahiye to "undo karo" keh do.`
            : `Done — removed the ${cmd.name} page. Say "undo" to bring it back.`;
    }
    else if (cmd.kind === "remove") {
        const heading = /testimonial|review/.test(cmd.name) ? SECTION_HEADING.reviews
            : /faq/.test(cmd.name) ? SECTION_HEADING.faq : SECTION_HEADING.pricing;
        let removed = 0;
        for (const path of Object.keys(out)) {
            if (!path.endsWith(".kelik"))
                continue;
            const lines = out[path].split("\n");
            const h2 = lines.findIndex((l) => l.includes(`H2 ${q(heading)}`));
            if (h2 < 0)
                continue;
            let start = h2;
            while (start > 0 && !/^ {4}SECTION\b/.test(lines[start]))
                start -= 1;
            let end = h2;
            while (end < lines.length && lines[end] !== "    END")
                end += 1;
            if (end >= lines.length)
                continue;
            lines.splice(start, end - start + 1);
            out[path] = lines.join("\n");
            removed += 1;
        }
        if (!removed)
            return fail(cmd.urdu ? `${heading} wala section nahi mila, kuch nahi hataya.`
                : `I could not find the ${heading} section, so nothing was removed.`);
        detail = `removed ${heading} section from ${removed} page(s)`;
        message = cmd.urdu ? `Ho gaya — ${heading} section hata diya hai. Wapas chahiye to "undo karo" keh do.`
            : `Done — removed the ${heading} section. Say "undo" to bring it back.`;
    }
    else if (cmd.kind === "undo") {
        return fail(cmd.urdu ? "Undo yahan se nahi hota — desktop app mein pichli tabdeeli wapas ho jati hai."
            : "Undo runs in the desktop app, where the last change can be restored.");
    }
    record();
    out["design.json"] = stableJson(design);
    if (kelik)
        out["kelik.json"] = stableJson(kelik);
    const changed = {};
    for (const [path, content] of Object.entries(out)) {
        if (files[path] !== content)
            changed[path] = content;
    }
    return { ok: true, changed, changedFiles: Object.keys(changed).sort(), deletedFiles, verifyNeedle, message, detail };
}
//# sourceMappingURL=design-edit.js.map