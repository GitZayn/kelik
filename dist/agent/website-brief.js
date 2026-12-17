const TYPE_RULES = [
    [/\b(gym|fitness|personal trainer|personal training|crossfit|boxing|yoga|pilates|martial arts?|bootcamp|strength training)\b/i, "gym"],
    [/\b(driving school|driving lessons?|instructor)\b/i, "driving-school"],
    [/\b(restaurant|cafe|café|bakery|takeaway|pizza|burger|coffee shop|food|biryani|kebab|dhaba|paratha|lassi|chai wala|langar|desi khana|khana|food house)\b/i, "restaurant"],
    [/\b(salon|barber|hair|beauty|nails|spa|grooming)\b/i, "salon"],
    [/\b(plumber|electrician|builder|roofing|carpenter|handyman|gardener|cleaning|decorator|trades?)\b/i, "trades"],
];
const TYPE_LABEL = {
    gym: "Gym",
    "driving-school": "Driving School",
    restaurant: "Restaurant",
    salon: "Salon",
    trades: "Trades",
    "generic-business": "Business",
};
const PAGE_WORDS = [
    [/\bhome\b/i, "home", "Home"],
    [/\bclasses\b/i, "classes", "Classes"],
    [/\btrainers?\b/i, "trainers", "Trainers"],
    [/\bpricing\b/i, "pricing", "Pricing"],
    [/\bprices?\b/i, "prices", "Prices"],
    [/\bservices?\b/i, "services", "Services"],
    [/\bmenu\b/i, "menu", "Menu"],
    [/\btreatments?\b/i, "treatments", "Treatments"],
    [/\blessons?\b/i, "lessons", "Lessons"],
    [/\babout(?: us)?\b/i, "about", "About"],
    [/\bgallery\b/i, "gallery", "Gallery"],
    [/\bcontact(?: us)?\b/i, "contact", "Contact"],
];
function titleCase(s) {
    return s.replace(/\b\w/g, (c) => c.toUpperCase());
}
/** Pages the user listed ("Home, Classes, Trainers, Pricing aur
 * Contact pages hon" / "pages: home, about, contact"). Only a
 * list tied to the word page/pages counts, so a passing
 * "contact form" never becomes a page list. */
function parsePages(raw) {
    // Plural "pages" only: singular "home page" is a design
    // focus, not a one-page list (that shrank a driving-school
    // brief to a single page).
    const listM = raw.match(/([^.;]*?)\bpages\s+(?:hon|hain|ho|are|should be|chahiye)\b/i)
        ?? raw.match(/\bpages\s*[:\-]\s*([^.;]+)/i)
        ?? raw.match(/\b(?:with|include|including|shamil)\s+([^.;]*?)\bpages\b/i);
    if (!listM?.[1])
        return [];
    const list = listM[1];
    const found = [];
    for (const [re, slug, label] of PAGE_WORDS) {
        const m = re.exec(list);
        if (m)
            found.push({ slug, label, at: m.index });
    }
    found.sort((a, b) => a.at - b.at);
    const seen = new Set();
    return found.filter((p) => !seen.has(p.slug) && seen.add(p.slug))
        .map(({ slug, label }) => ({ slug, label }));
}
/** Long master-prompt briefs (Zain 2026-12-17, Apex Driving
 * Academy): labelled fields, bullet/numbered sections, price
 * tables and hex palettes must all survive parsing — a long
 * brief is a build order, never a generic fail. */
function cleanField(v) {
    return v.replace(/\*\*/g, "").replace(/^["“]|["”]$/g, "").trim();
}
function labelled(raw, labels) {
    for (const label of labels) {
        const m = raw.match(new RegExp(`(?:\\*\\*)?${label}(?:\\*\\*)?\\s*[:\\-]\\s*([^\\n]+)`, "i"));
        if (m?.[1]) {
            const cut = m[1].split(/\s+(?:Business Name|Tagline|Slogan|Location|City|Phone|Email|Address|Business Hours|Opening Hours|Sunday|Services|Pricing|Prices|Pages|Areas|Colour palette|Color palette|Hero headline|Headline|Primary CTA)\s*:/i)[0] ?? m[1];
            const v = cleanField(cut).replace(/\.$/, "");
            if (v)
                return v;
        }
    }
    return undefined;
}
/** Section body after a heading/label, until the next heading. */
function section(raw, names) {
    for (const name of names) {
        // Heading form, label-colon form, then standalone line —
        // never a numbered list item that merely mentions the
        // name ("8. Areas We Cover" is a page, not the section).
        const patterns = [
            new RegExp(`(?:^|\\n)[ \\t]*#{1,4}[ \\t]*(?:\\d+\\.[ \\t]*)?(?:\\*\\*)?${name}(?:\\*\\*)?[ \\t]*[:\\-]?[ \\t]*\\n`, "i"),
            new RegExp(`(?:^|\\n)[ \\t]*(?:\\*\\*)?${name}(?:\\*\\*)?[ \\t]*:[ \\t]*`, "i"),
            new RegExp(`(?:^|\\n)[ \\t]*(?:\\*\\*)?${name}(?:\\*\\*)?[ \\t]*\\n`, "i"),
        ];
        for (const re of patterns) {
            const m = re.exec(raw);
            if (!m)
                continue;
            const rest = raw.slice(m.index + m[0].length);
            const end = rest.search(/\n[ \t]*(?:#{1,4}[ \t]|(?:\*\*)?(?:Services|Pricing|Prices|Pages|Areas We Cover|Colour palette|Color palette|Typography|Hero|FAQ|Footer|Booking|SEO|Technical|Quality|Final|Homepage|Trust Bar|Why Choose Us|How It Works|Testimonials|Business Information|Design Direction)(?:\*\*)?[ \t]*[:\-])/i);
            const body = (end >= 0 ? rest.slice(0, end) : rest).trim();
            if (body)
                return body;
        }
    }
    return "";
}
function listItems(body) {
    if (!body)
        return [];
    const lines = body.split(/\n/).map((l) => l.trim()).filter(Boolean);
    const bulleted = lines.filter((l) => /^[-•*]|^\d+[.)]/.test(l))
        .map((l) => cleanField(l.replace(/^[-•*]\s*/, "").replace(/^\d+[.)]\s*/, "")));
    if (bulleted.length >= 2)
        return bulleted;
    const first = lines[0] ?? "";
    if (first.includes(","))
        return first.split(/,|\band\b/i).map((x) => cleanField(x).replace(/\.$/, "")).filter(Boolean);
    return bulleted;
}
function slugify(label) {
    return label.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
export function parseChatWebsiteBrief(text, target = "") {
    const raw = String(text ?? "").replace(/^create a website\.?\s*brief from user:\s*/i, "").trim();
    const phone = raw.match(/(?:\+44\s?|0)(?:7\d{3}[\s-]?\d{6}|7\d{9}|20[\s-]?\d{4}[\s-]?\d{4}|\d{4}[\s-]?\d{3}[\s-]?\d{4}|\d{4}[\s-]?\d{6}|\d{3}[\s-]?\d{3}[\s-]?\d{4})/)?.[0]?.trim();
    const email = raw.replace(/([\w.+-]+@[\w-]+)\.\s+(co)\.\s+(uk)/gi, "$1.$2.$3")
        .match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0]?.replace(/\.+$/, "");
    const type = TYPE_RULES.find(([re]) => re.test(raw))?.[1] ?? "generic-business";
    // City: "London mein", "in London", "London based".
    const labelledName = labelled(raw, ["Business Name", "Website Name", "Company Name", "Name"]);
    const locationField = labelled(raw, ["Location", "City"]);
    let city = (/\bpindi\b/i.test(raw) ? "Rawalpindi" : undefined)
        ?? (locationField ? locationField.split(",")[0]?.trim() : undefined)
        ?? raw.match(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s+(?:mein|main|based)\b/)?.[1]
        ?? raw.match(/\bin\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\b/)?.[1];
    if (!city) {
        const known = [...raw.matchAll(/\b(London|Manchester|Birmingham|Leeds|Glasgow|Liverpool|Sheffield|Bristol|Edinburgh|Cardiff|Belfast|Bradford|Leicester|Coventry|Nottingham|Newcastle|Southampton|Portsmouth|Brighton|Oxford|Cambridge|Karachi|Lahore|Islamabad|Rawalpindi|Faisalabad|Multan|Peshawar|Quetta|Delhi|Mumbai|Dubai|Toronto|New York)\b/gi)]
            .map((m) => ({ name: titleCase(m[1]), at: m.index ?? 0 }));
        // A city inside the business name ("Karachi Biryani House")
        // is not the location when another city follows it.
        city = (known.filter((k) => k.at > 0).at(-1) ?? known[0])?.name;
    }
    // Name: explicit naming first ("named IronWorks", "naam
    // IronWorks hai", "website for IronWorks Gym", a short first
    // clause that is a name, not the command). Otherwise derive
    // one from city + tier + type — a detailed prompt never
    // stops to ask for a name.
    let name = labelledName && labelledName.length <= 60 ? labelledName : "";
    if (!name) {
        const ki = raw.match(/^(.{2,60}?)\s+(?:ki|ka|ke)\s+(?:website|web site|site)\s+(?:banao|bana do|banado|chahiye|chayea)\b/i);
        let clause = (ki?.[1] ?? "").replace(/^(mujhe|mere liye|please|ek)\s+/i, "").trim();
        if (city && clause.toLowerCase().endsWith(` ${city.toLowerCase()}`)
            && clause.split(/\s+/).length > city.split(/\s+/).length + 1)
            clause = clause.slice(0, -city.length).trim();
        if (clause && clause.split(/\s+/).length <= 6
            && !/\b(mein|main|ek|website|banao|style|page|premium|gym|salon)\b/i.test(clause))
            name = clause;
    }
    if (!name) {
        const typed = raw.match(/^(.{2,40}?)\s+(?:restaurant|salon|gym|cafe|bakery|barber)\s+(?:website|site)\s+(?:banao|bana do|chahiye)\b/i);
        if (typed?.[1] && typed[1].split(/\s+/).length <= 5)
            name = typed[1].trim();
    }
    const named = raw.match(/\b(?:named|called|naam)\s+(?:hai\s+)?["“]?([A-Z][\w&' -]{1,40}?)(?:["”]|,|\.|$)/)
        ?? raw.match(/\b(?:website|site|page)\s+for\s+(?:the\s+|a\s+)?([A-Z][^,.;]+)/);
    if (!name && named?.[1] && !/^(me|us|my|a|the)\b/i.test(named[1].trim())
        && !/\b(website|banao|style|page)\b/i.test(named[1]))
        name = named[1].trim();
    if (!name) {
        const firstClause = raw.split(/[,;—-]/)[0]?.trim() ?? "";
        if (firstClause && firstClause.split(/\s+/).length <= 5
            && !/\b(create|make|build|design|banao|website|site|page|please|mein|main|ek|ki|ka|ke|for|in)\b/i.test(firstClause))
            name = firstClause;
    }
    if (!name && target && !/^__/.test(target) && target.trim().length <= 40
        && !/\b(website|banao|style|pages?)\b/i.test(target))
        name = target.replace(/^(a\s+)?(website|site)\s+(for\s+)?/i, "").trim();
    if (!name) {
        const premium = /\b(premium|luxury|high-end)\b/i.test(raw) ? "Premium " : "";
        name = `${city ? `${city} ` : ""}${premium}${TYPE_LABEL[type] ?? "Business"}`.trim();
    }
    name = titleCase(name).slice(0, 60);
    let pages = parsePages(raw);
    const pageItems = listItems(section(raw, ["Website Pages", "Pages", "Page List"]))
        .map((l) => l.replace(/\s*\([^)]*\)\s*$/, "").trim())
        .filter((l) => l.length >= 3 && l.length <= 50 && !/£|https?:/i.test(l));
    if (pageItems.length >= 3) {
        const seenSlug = new Set();
        pages = pageItems.flatMap((label) => {
            const slug = /^home$/i.test(label) ? "home" : slugify(label);
            if (!slug || seenSlug.has(slug))
                return [];
            seenSlug.add(slug);
            const legal = /privacy|terms|cancellation|refund|cookie/i.test(label);
            return [{ slug, label, ...(legal ? { nav: false } : {}) }];
        });
    }
    const services = [];
    const addService = (label, description) => {
        if (!services.some((s) => s.name === label))
            services.push({ name: label, ...(description ? { description } : {}) });
    };
    if (type === "gym") {
        if (/\bclasses?\b/i.test(raw))
            addService("Classes", "Coach-led classes for every level — see the timetable and book your place.");
        if (/\btimetable\b/i.test(raw))
            addService("Class Timetable", "Weekly class times, updated by the team. Arrive a few minutes early for your first session.");
        if (/\btrainers?\b/i.test(raw))
            addService("Personal Trainers", "One-to-one coaching, technique checks and a training plan built around your goals.");
        if (/\bmembership\b/i.test(raw))
            addService("Membership", "Flexible membership options with clear pricing — no hidden extras.");
        if (/\bfree trial\b/i.test(raw))
            addService("Free Trial", "Try the gym before you join: book a free trial session with the form below.");
    }
    for (const [re, label] of [
        [/\bbooking\b/i, "Booking"], [/\bcontact form\b/i, "Contact form"],
        [/\bautomatic lessons?\b/i, "Automatic lessons"],
        [/\bmanual lessons?\b/i, "Manual lessons"], [/\bmenu\b/i, "Menu"],
        [/\bgallery\b/i, "Gallery"], [/\bonline ordering\b|\border online\b/i, "Online ordering"],
    ])
        if (re.test(raw))
            addService(label);
    // Explicit design direction, normalised to the trained
    // style/palette names the engine knows.
    const style = /\bbold brutalist\b/i.test(raw) ? "bold brutalist style"
        : /\bswiss grid\b/i.test(raw) ? "swiss grid style"
            : /\beditorial\b/i.test(raw) ? "editorial magazine style"
                : /\bminimal\b/i.test(raw) ? "minimal monochrome style"
                    : /\bhigh[- ]contrast dark\b/i.test(raw) ? "high-contrast dark style"
                        : /\bphoto[- ]led\b/i.test(raw) ? "photo-led style"
                            : /\bsoft rounded\b/i.test(raw) ? "soft rounded style"
                                : /\bwarm handmade\b/i.test(raw) ? "warm handmade style"
                                    : /\bretro\b/i.test(raw) ? "retro 1970s style"
                                        : /\billustration\b/i.test(raw) ? "illustration-led style"
                                            : undefined;
    const palette = /\bblack\b[^.;]*\bwhite\b[^.;]*\bred\b/i.test(raw) || /\bblack and red\b/i.test(raw)
        ? "black and white with red palette"
        : /\bnavy\b[^.;]*\bamber\b/i.test(raw) ? "navy and amber palette"
            : /\bforest\b[^.;]*\bcream\b/i.test(raw) ? "forest and cream palette"
                : /\bcharcoal\b[^.;]*\blime\b/i.test(raw) ? "charcoal and lime palette"
                    : /\bteal\b[^.;]*\bcoral\b/i.test(raw) ? "teal and coral palette"
                        : /\bcobalt\b/i.test(raw) ? "cobalt and white palette"
                            : /\b(laal|lal|red)\b[^.;]*\b(sunahra|sunahri|golden|gold)\b/i.test(raw)
                                || /\b(sunahra|sunahri|golden|gold)\b[^.;]*\b(laal|lal|red)\b/i.test(raw) ? "red and gold palette"
                                : /\b(neela|neeli|blue)\b[^.;]*\b(narangi|orange)\b/i.test(raw) ? "navy and amber palette"
                                    : /\b(hara|hari|green)\b[^.;]*\b(sunahra|sunahri|golden|gold|cream)\b/i.test(raw) ? "forest and cream palette"
                                        : /\b(kala|kali|black)\b[^.;]*\b(safed|safaid|white)\b[^.;]*\b(laal|lal|red)\b/i.test(raw) ? "black and white with red palette"
                                            : undefined;
    const serviceItems = listItems(section(raw, ["Services", "Our Services", "What We Offer"]))
        .map((l) => l.split(/\s+[-–:]\s+/)[0]?.trim() ?? l)
        .filter((l) => l.length >= 3 && l.length <= 60 && !/£/.test(l));
    if (serviceItems.length >= 2) {
        services.length = 0;
        for (const label of serviceItems)
            addService(label);
    }
    // Pricing table rows + inline "Name £38" / "Name: From £499".
    const pricingPlans = [];
    const priceBody = section(raw, ["Pricing", "Prices", "Price List"]) || raw;
    for (const line of priceBody.split(/\n/).flatMap((l) => l.includes("£") && l.includes(",") && !l.trim().startsWith("|") ? l.split(/,\s*(?=[A-Z0-9])/) : [l])) {
        const row = line.match(/^\|\s*([^|]+?)\s*\|\s*((?:from\s*)?£[\d,]+(?:\.\d{2})?)\s*\|/i)
            ?? line.match(/^[-•*]?\s*([^:£|]{3,50}?)\s*[:\-]?\s*((?:from\s*)?£[\d,]+(?:\.\d{2})?)\.?\s*$/i);
        if (row?.[1] && row[2] && !/service|price/i.test(row[1])) {
            const pname = cleanField(row[1]);
            if (!pricingPlans.some((x) => x.name.toLowerCase() === pname.toLowerCase()))
                pricingPlans.push({ name: pname, price: row[2].replace(/^from/i, "From") });
        }
    }
    // Inline Roman Urdu prices: "Chicken biryani 9 pound, kebab
    // roll 7 pound, lassi 4 pound" / "chai 100 rupay".
    for (const m of raw.matchAll(/([A-Za-z][A-Za-z '&-]{2,40}?)\s+(\d+(?:\.\d{2})?)\s*(pounds?|gbp|rupay|rupees|rs)\b/gi)) {
        const pname = titleCase(cleanField(m[1].split(/[.;]/).at(-1) ?? "")
            .replace(/^(phone|pages?|menu|home|about|gallery|contact)\s+/i, "").trim());
        if (!pname || pname.split(/\s+/).length > 5 || /website|banao|phone|pages/i.test(pname))
            continue;
        const price = /rupay|rupees|rs/i.test(m[3]) ? `Rs ${m[2]}` : `£${m[2]}`;
        if (!pricingPlans.some((x) => x.name.toLowerCase() === pname.toLowerCase()))
            pricingPlans.push({ name: pname, price });
    }
    if (type === "restaurant" && pricingPlans.length) {
        // Menu items are the services; generic Menu/Gallery labels
        // from the page list are not dishes.
        for (let i = services.length - 1; i >= 0; i--)
            if (/^(menu|gallery)$/i.test(services[i]?.name ?? ""))
                services.splice(i, 1);
        for (const plan of pricingPlans)
            addService(plan.name);
    }
    if (pricingPlans.length) {
        const mid = pricingPlans[Math.min(2, pricingPlans.length - 1)];
        if (mid)
            mid.popular = true;
        for (const svc of services) {
            const plan = pricingPlans.find((x) => x.name.toLowerCase().includes(svc.name.toLowerCase().replace(/ lessons?| courses?/g, "").trim())
                || svc.name.toLowerCase().includes(x.name.toLowerCase().replace(/ lesson| course/g, "").trim()));
            if (plan && !svc.price)
                svc.price = plan.price;
        }
    }
    for (const pg of pages) {
        const svc = services.find((x) => x.name.toLowerCase() === pg.label.toLowerCase());
        if (svc)
            pg.service = svc.name;
    }
    const areas = listItems(section(raw, ["Areas We Cover", "Areas", "Coverage Areas"]))
        .filter((l) => l.length >= 3 && l.length <= 40 && !/£|include|following/i.test(l));
    const hexFor = (labels) => {
        for (const label of labels) {
            const m = raw.match(new RegExp(`${label}[^#\\n]{0,40}(#[0-9a-fA-F]{6})`, "i"));
            if (m?.[1])
                return m[1].toUpperCase();
        }
        return undefined;
    };
    const brand = {
        primary: hexFor(["Primary"]), secondary: hexFor(["Secondary"]),
        accent: hexFor(["Accent"]), background: hexFor(["Background"]),
        light: hexFor(["Light Sections", "Light"]), text: hexFor(["Text"]),
    };
    if (!brand.primary && /\b(pink|gulabi)\b/i.test(raw) && /\b(sunahra|sunahri|golden|gold)\b/i.test(raw)) {
        brand.primary = "#C2437B";
        brand.accent = brand.accent ?? "#C98A2D";
        brand.background = brand.background ?? "#FFF9F4";
        brand.text = brand.text ?? "#33222B";
    }
    if (!brand.primary && /\b(laal|lal|red)\b/i.test(raw) && /\b(sunahra|sunahri|golden|gold)\b/i.test(raw)) {
        brand.primary = "#B91C1C";
        brand.accent = brand.accent ?? "#C98A2D";
        brand.background = brand.background ?? "#FFF9F0";
        brand.text = brand.text ?? "#2B1D16";
    }
    const hasBrand = Object.values(brand).some(Boolean);
    const tagline = labelled(raw, ["Tagline", "Slogan"]);
    const address = labelled(raw, ["Address"]);
    const hoursText = labelled(raw, ["Business Hours", "Opening Hours", "Hours"]);
    const headline = labelled(raw, ["Headline", "Hero Headline"])
        ?? raw.match(/Headline:\s*["“]([^"”]+)["”]/i)?.[1];
    const primaryCta = labelled(raw, ["Primary CTA", "CTA"])
        ?? raw.match(/Primary CTA\s*\n?\s*([^\n]+)/i)?.[1]?.trim();
    const font = raw.match(/\b(Manrope|Inter|Plus Jakarta Sans|Poppins|Montserrat|Roboto|Open Sans|Lato|Work Sans|DM Sans)\b/)?.[1];
    const trustItems = listItems(section(raw, ["Trust Bar", "Trust Indicators"]))
        .map((l) => l.replace(/\*+$/, "").trim()).filter((l) => l.length >= 3 && l.length <= 60);
    const whyItems = listItems(section(raw, ["Why Choose Us", "Why Choose"]))
        .map((l) => l.replace(/\*+$/, "").trim()).filter((l) => l.length >= 3 && l.length <= 60);
    const freeTrial = /\bfree trial\b/i.test(raw);
    const statedDescription = labelled(raw, ["Driving School Description", "Business Description", "Description", "About"]);
    const description = statedDescription && statedDescription.length > 40 ? statedDescription
        : type === "restaurant"
            ? `${name}${city ? ` in ${city}` : ""} — see the menu and prices${/\bonline order|order online|order wala button/i.test(raw) ? ", then order online" : ""}.`
            : type === "gym"
                ? `${name} is a ${/\bpremium\b/i.test(raw) ? "premium " : ""}gym${city ? ` in ${city}` : ""} with coach-led classes, personal trainers and clear membership pricing.${freeTrial ? " Book a free trial to try it first." : ""}`
                : undefined;
    return {
        name, type,
        ...(description ? { description } : {}),
        request: raw,
        ...(tagline ? { tagline } : {}),
        ...((city || areas.length || address) ? { location: {
                ...(city ? { city } : {}), ...(areas.length ? { areas } : {}),
                ...(address ? { address } : {})
            } } : {}),
        ...(hoursText ? { hoursText } : {}),
        ...(hasBrand ? { brand } : {}),
        ...(font ? { typography: { heading: font, body: font } } : {}),
        ...(pricingPlans.length ? { pricingPlans } : {}),
        ...(trustItems.length >= 2 ? { trustItems } : {}),
        ...(whyItems.length >= 2 ? { whyItems } : {}),
        ...((phone || email) ? { contact: {
                ...(phone ? { phone: phone.replace(/[\s-]/g, ""), phoneDisplay: phone } : {}),
                ...(email ? { email } : {}),
                ...(address ? { address } : {}),
            } } : (address ? { contact: { address } } : {})),
        ...(services.length ? { services } : {}),
        ...(pages.length ? { pages } : {}),
        ...((style || palette) ? { design: {
                ...(style ? { style } : {}),
                ...(palette ? { palette } : {}),
            } } : {}),
        ...(!freeTrial && (headline || /\bonline order|order online|order wala button|order button/i.test(raw)) ? { hero: {
                headline: headline ?? `Welcome to ${name}`,
                primaryCta: primaryCta ? cleanField(primaryCta) : "Order online",
            } } : {}),
        ...(freeTrial ? {
            hero: {
                headline: type === "gym" ? "Train hard. Stay strong." : `Welcome to ${name}`,
                subtext: description,
                primaryCta: "Book a free trial",
            },
            form: {
                subject: "Free trial booking",
                // Name/phone/email are standard form fields the engine
                // always adds; brief fields are the extras only, or the
                // compiled form gets duplicate element IDs (KL3013).
                fields: [
                    { name: "Preferred Date", type: "DATE", placeholder: "Preferred date" },
                    { name: "Goal", type: "TEXT", placeholder: "Your goal — strength, fitness, weight loss..." },
                ],
            },
        } : {}),
        ...(/\bpremium\b/i.test(raw) ? { tone: "premium" } : {}),
    };
}
//# sourceMappingURL=website-brief.js.map