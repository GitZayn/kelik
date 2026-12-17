/**
 * Chat website brief (Zain 2026-12-16: no Studio open, details
 * in chat). Turns the user's chat words into an engine Brief so
 * create-website builds with the real design engine (200k
 * design-ideas direction + UK design priors), never a generic
 * placeholder page.
 *
 * Zain PC 2026-12-17: a detailed Roman Urdu gym prompt
 * ("London mein ek premium gym ki website banao. Bold
 * brutalist style, black white aur red colours. Home, Classes,
 * Trainers, Pricing aur Contact pages hon...") failed: the
 * whole first clause became the business name, type stayed
 * generic, pages/style/palette were dropped, and Kelik asked
 * "Naam bata do". A detailed prompt must build: derive a
 * sensible name when none is given, parse type/city/pages/
 * style/palette/sections from English + Roman Urdu words.
 * Only stated facts are used for contact/prices/reviews —
 * those are never invented.
 */
import type { Brief } from "../engine/brief.js";

const TYPE_RULES: [RegExp, string][] = [
  [/\b(gym|fitness|personal trainer|personal training|crossfit|boxing|yoga|pilates|martial arts?|bootcamp|strength training)\b/i, "gym"],
  [/\b(driving school|driving lessons?|instructor)\b/i, "driving-school"],
  [/\b(restaurant|cafe|café|bakery|takeaway|pizza|burger|coffee shop|food)\b/i, "restaurant"],
  [/\b(salon|barber|hair|beauty|nails|spa|grooming)\b/i, "salon"],
  [/\b(plumber|electrician|builder|roofing|carpenter|handyman|gardener|cleaning|decorator|trades?)\b/i, "trades"],
];

const TYPE_LABEL: Record<string, string> = {
  gym: "Gym",
  "driving-school": "Driving School",
  restaurant: "Restaurant",
  salon: "Salon",
  trades: "Trades",
  "generic-business": "Business",
};

const PAGE_WORDS: [RegExp, string, string][] = [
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

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Pages the user listed ("Home, Classes, Trainers, Pricing aur
 * Contact pages hon" / "pages: home, about, contact"). Only a
 * list tied to the word page/pages counts, so a passing
 * "contact form" never becomes a page list. */
function parsePages(raw: string): { slug: string; label: string }[] {
  // Plural "pages" only: singular "home page" is a design
  // focus, not a one-page list (that shrank a driving-school
  // brief to a single page).
  const listM = raw.match(/([^.;]*?)\bpages\s+(?:hon|hain|ho|are|should be|chahiye)\b/i)
    ?? raw.match(/\bpages\s*[:\-]\s*([^.;]+)/i)
    ?? raw.match(/\b(?:with|include|including|shamil)\s+([^.;]*?)\bpages\b/i);
  if (!listM?.[1]) return [];
  const list = listM[1];
  const found: { slug: string; label: string; at: number }[] = [];
  for (const [re, slug, label] of PAGE_WORDS) {
    const m = re.exec(list);
    if (m) found.push({ slug, label, at: m.index });
  }
  found.sort((a, b) => a.at - b.at);
  const seen = new Set<string>();
  return found.filter((p) => !seen.has(p.slug) && seen.add(p.slug))
    .map(({ slug, label }) => ({ slug, label }));
}

export function parseChatWebsiteBrief(text: string, target = ""): Brief {
  const raw = String(text ?? "").replace(/^create a website\.?\s*brief from user:\s*/i, "").trim();
  const phone = raw.match(/(?:\+44\s?|0)(?:7\d{3}[\s-]?\d{6}|7\d{9}|\d{4}[\s-]?\d{6}|\d{3}[\s-]?\d{3}[\s-]?\d{4})/)?.[0]?.trim();
  const email = raw.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0];
  const type = TYPE_RULES.find(([re]) => re.test(raw))?.[1] ?? "generic-business";
  // City: "London mein", "in London", "London based".
  const city = raw.match(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s+(?:mein|main|based)\b/)?.[1]
    ?? raw.match(/\bin\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\b/)?.[1];
  // Name: explicit naming first ("named IronWorks", "naam
  // IronWorks hai", "website for IronWorks Gym", a short first
  // clause that is a name, not the command). Otherwise derive
  // one from city + tier + type — a detailed prompt never
  // stops to ask for a name.
  let name = "";
  const named = raw.match(/\b(?:named|called|naam)\s+(?:hai\s+)?["“]?([A-Z][\w&' -]{1,40}?)(?:["”]|,|\.|$)/)
    ?? raw.match(/\b(?:website|site|page)\s+for\s+(?:the\s+|a\s+)?([A-Z][^,.;]+)/);
  if (named?.[1] && !/^(me|us|my|a|the)\b/i.test(named[1].trim())
      && !/\b(website|banao|style|page)\b/i.test(named[1])) name = named[1].trim();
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
  const pages = parsePages(raw);
  const services: { name: string; description?: string }[] = [];
  const addService = (label: string, description?: string) => {
    if (!services.some((s) => s.name === label)) services.push({ name: label, ...(description ? { description } : {}) });
  };
  if (type === "gym") {
    if (/\bclasses?\b/i.test(raw)) addService("Classes", "Coach-led classes for every level — see the timetable and book your place.");
    if (/\btimetable\b/i.test(raw)) addService("Class Timetable", "Weekly class times, updated by the team. Arrive a few minutes early for your first session.");
    if (/\btrainers?\b/i.test(raw)) addService("Personal Trainers", "One-to-one coaching, technique checks and a training plan built around your goals.");
    if (/\bmembership\b/i.test(raw)) addService("Membership", "Flexible membership options with clear pricing — no hidden extras.");
    if (/\bfree trial\b/i.test(raw)) addService("Free Trial", "Try the gym before you join: book a free trial session with the form below.");
  }
  for (const [re, label] of [
    [/\bbooking\b/i, "Booking"], [/\bcontact form\b/i, "Contact form"],
    [/\bautomatic lessons?\b/i, "Automatic lessons"],
    [/\bmanual lessons?\b/i, "Manual lessons"], [/\bmenu\b/i, "Menu"],
    [/\bgallery\b/i, "Gallery"], [/\bonline ordering\b|\border online\b/i, "Online ordering"],
  ] as [RegExp, string][]) if (re.test(raw)) addService(label);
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
    : undefined;
  const freeTrial = /\bfree trial\b/i.test(raw);
  const description = type === "gym"
    ? `${name} is a ${/\bpremium\b/i.test(raw) ? "premium " : ""}gym${city ? ` in ${city}` : ""} with coach-led classes, personal trainers and clear membership pricing.${freeTrial ? " Book a free trial to try it first." : ""}`
    : undefined;
  return {
    name, type,
    ...(description ? { description } : {}),
    request: raw,
    ...(city ? { location: { city } } : {}),
    ...((phone || email) ? { contact: {
      ...(phone ? { phone: phone.replace(/[\s-]/g, ""), phoneDisplay: phone } : {}),
      ...(email ? { email } : {}),
    } } : {}),
    ...(services.length ? { services } : {}),
    ...(pages.length ? { pages } : {}),
    ...((style || palette) ? { design: {
      ...(style ? { style } : {}),
      ...(palette ? { palette } : {}),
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
    ...(/\bpremium\b/i.test(raw) ? { tone: "premium" as const } : {}),
  };
}
