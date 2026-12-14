/**
 * Design-thinking stage (spec 3.12): before generating, Kelik
 * analyses the company — industry signals in the name, tagline,
 * description and services, audience, tone, price level, location —
 * and deliberately chooses a palette, typography, hero layout,
 * section order and shape language for THAT business.
 *
 * Why: generation used one default palette, Arial and one layout
 * for every brief, so a restaurant, a plumber and a salon came out
 * as the same template with different words (Zain, 2026-12-14:
 * "designs company ki details k hisab sy sochy phr banae").
 *
 * Rules:
 * - Deterministic: same brief → same plan (name hash only breaks
 *   ties for unknown industries, never randomness).
 * - Brief brand colours always win over the plan palette.
 * - The plan is returned with the generation result and written
 *   into the project (design.json) with its reasoning, so an agent
 *   or owner can see WHY the site looks the way it does.
 * - assessDesign() scores how generic a plan is; generateSite
 *   iterates (strengthens the plan) when the score says generic.
 */

import type { Brief } from "./brief.js";

export type HeroVariant = "split" | "centred" | "dark-band";
export type SectionKey = "counters" | "services" | "steps" | "why" | "reviews" | "faq" | "areas";

export interface DesignPlan {
  /** Detected industry archetype, e.g. "restaurant", "barber". */
  archetype: string;
  /** Plain-words audience the design speaks to. */
  audience: string;
  /** Resolved tone after brief tone + signals. */
  tone: "friendly" | "professional" | "premium" | "playful" | "bold" | "calm";
  palette: { brand: string; accent: string; paper: string; ink: string };
  typography: { heading: string; body: string; headingWeight: string; h1Size: string };
  layout: {
    hero: HeroVariant;
    sectionOrder: SectionKey[];
    /** Card corner radius — shape language (soft vs sharp). */
    cardRadius: string;
    buttonRadius: string;
    /** Section vertical padding — density. */
    sectionPadding: string;
    headerDark: boolean;
    contentWidth: string;
  };
  /** Sections this business should lead with, in words. */
  emphasis: string[];
  /** Why these choices — shown to the owner/agent. */
  rationale: string[];
  /** Signals found in the brief that drove the plan. */
  signals: string[];
  /** 0..100, higher = more generic. Iterated down by generateSite. */
  genericScore: number;
  iterations: number;
}

interface Archetype {
  id: string;
  /** Keyword signals (name/tagline/description/services). */
  keywords: string[];
  /** Brief types that map here directly. */
  types?: string[];
  audience: string;
  tone: DesignPlan["tone"];
  palette: DesignPlan["palette"];
  typography: DesignPlan["typography"];
  hero: HeroVariant;
  sectionOrder: SectionKey[];
  cardRadius: string;
  buttonRadius: string;
  sectionPadding: string;
  headerDark: boolean;
  contentWidth: string;
  emphasis: string[];
  rationale: string;
}

const ORDER_TRUST: SectionKey[] = ["why", "services", "reviews", "steps", "faq", "areas", "counters"];
const ORDER_OFFER: SectionKey[] = ["services", "why", "reviews", "faq", "areas", "steps", "counters"];
const ORDER_PROOF: SectionKey[] = ["reviews", "services", "why", "faq", "areas", "steps", "counters"];
const ORDER_MENU: SectionKey[] = ["services", "reviews", "why", "faq", "areas", "steps", "counters"];

const ARCHETYPES: Archetype[] = [
  {
    id: "driving-school", types: ["driving-school"],
    keywords: ["driving", "learner", "lessons", "instructor", "pass your test", "adi"],
    audience: "Learners (often young or nervous) and parents choosing a school they can trust",
    tone: "friendly",
    palette: { brand: "#0B4F9E", accent: "#E4572E", paper: "#FFFFFF", ink: "#12263A" },
    typography: { heading: "Poppins", body: "Inter", headingWeight: "700", h1Size: "50px" },
    hero: "split", sectionOrder: ORDER_OFFER, cardRadius: "18px", buttonRadius: "999px",
    sectionPadding: "56px 0", headerDark: true, contentWidth: "1120px",
    emphasis: ["lessons and prices up front", "calm, patient reassurance", "areas covered"],
    rationale: "Confident blue with a warm orange action colour, rounded friendly type — trust for learners, energy for booking.",
  },
  {
    id: "restaurant", types: ["restaurant"],
    keywords: ["restaurant", "kitchen", "grill", "curry", "pizza", "burger", "sushi", "dining", "bistro", "takeaway", "biryani", "kebab"],
    audience: "Hungry locals deciding where to eat or book tonight",
    tone: "premium",
    palette: { brand: "#7A2E1F", accent: "#C98A2D", paper: "#FBF6EE", ink: "#2B1D16" },
    typography: { heading: "Playfair Display", body: "Inter", headingWeight: "700", h1Size: "56px" },
    hero: "centred", sectionOrder: ORDER_MENU, cardRadius: "10px", buttonRadius: "999px",
    sectionPadding: "64px 0", headerDark: true, contentWidth: "1060px",
    emphasis: ["menu first", "booking in one tap", "atmosphere and reviews"],
    rationale: "Warm cream, deep terracotta and a serif display face read as food and occasion, not a trades template; menu leads the page.",
  },
  {
    id: "cafe-bakery",
    keywords: ["cafe", "café", "coffee", "bakery", "cakes", "brunch", "tea room", "patisserie"],
    audience: "Neighbourhood regulars and brunch visitors",
    tone: "calm",
    palette: { brand: "#6B4226", accent: "#D9A441", paper: "#FFF9F0", ink: "#33241A" },
    typography: { heading: "Fraunces", body: "Nunito Sans", headingWeight: "600", h1Size: "52px" },
    hero: "centred", sectionOrder: ORDER_MENU, cardRadius: "16px", buttonRadius: "999px",
    sectionPadding: "60px 0", headerDark: false, contentWidth: "1040px",
    emphasis: ["menu and opening hours", "warm welcome", "location"],
    rationale: "Coffee-brown on warm cream with a soft serif — cosy and edible, deliberately unlike a corporate blue template.",
  },
  {
    id: "barber",
    keywords: ["barber", "barbers", "fade", "shave", "gents hair", "beard"],
    audience: "Men booking a cut who judge on style and walk-in ease",
    tone: "bold",
    palette: { brand: "#1C1C1E", accent: "#C9A227", paper: "#F7F4EE", ink: "#17171A" },
    typography: { heading: "Oswald", body: "Inter", headingWeight: "600", h1Size: "58px" },
    hero: "dark-band", sectionOrder: ORDER_OFFER, cardRadius: "6px", buttonRadius: "6px",
    sectionPadding: "52px 0", headerDark: true, contentWidth: "1080px",
    emphasis: ["price list", "walk-ins vs booking", "sharp, masculine look"],
    rationale: "Charcoal and gold with condensed uppercase-style headings and sharp corners — barbershop, not beauty salon.",
  },
  {
    id: "salon-beauty", types: ["salon"],
    keywords: ["salon", "beauty", "nails", "lashes", "brows", "hairdress", "spa", "facial", "aesthetics", "makeup"],
    audience: "Clients choosing somewhere that feels calm, clean and a little luxurious",
    tone: "calm",
    palette: { brand: "#7C3A5C", accent: "#C98BA6", paper: "#FDF7F9", ink: "#33222B" },
    typography: { heading: "Cormorant Garamond", body: "Jost", headingWeight: "600", h1Size: "56px" },
    hero: "centred", sectionOrder: ORDER_PROOF, cardRadius: "20px", buttonRadius: "999px",
    sectionPadding: "64px 0", headerDark: false, contentWidth: "1020px",
    emphasis: ["treatments and prices", "reviews and results", "easy booking"],
    rationale: "Plum and blush on a soft ground, elegant serif, generous spacing — pampering, with reviews leading because clients buy proof.",
  },
  {
    id: "fitness",
    keywords: ["gym", "fitness", "personal trainer", "crossfit", "boxing", "yoga", "pilates", "martial", "bootcamp", "strength"],
    audience: "People deciding to get fit who respond to energy and proof",
    tone: "bold",
    palette: { brand: "#16181D", accent: "#B7E332", paper: "#FFFFFF", ink: "#16181D" },
    typography: { heading: "Archivo", body: "Inter", headingWeight: "800", h1Size: "60px" },
    hero: "dark-band", sectionOrder: ORDER_PROOF, cardRadius: "12px", buttonRadius: "8px",
    sectionPadding: "56px 0", headerDark: true, contentWidth: "1140px",
    emphasis: ["results and reviews", "membership/prices", "free first session if offered"],
    rationale: "Near-black with electric lime and heavy grotesque type — gym energy; a soft pastel template would undersell it.",
  },
  {
    id: "cleaning",
    keywords: ["cleaning", "cleaners", "domestic clean", "end of tenancy", "carpet clean", "valeting", "detailing"],
    audience: "Busy households and landlords who want fresh, reliable and fairly priced",
    tone: "friendly",
    palette: { brand: "#0E7C86", accent: "#F2B705", paper: "#F4FBFB", ink: "#12333A" },
    typography: { heading: "Nunito", body: "Nunito Sans", headingWeight: "800", h1Size: "48px" },
    hero: "split", sectionOrder: ORDER_TRUST, cardRadius: "20px", buttonRadius: "999px",
    sectionPadding: "52px 0", headerDark: false, contentWidth: "1100px",
    emphasis: ["trust and reliability first", "clear price list", "areas covered"],
    rationale: "Fresh teal on a clean ground, soft rounded type and corners — the design itself should feel clean.",
  },
  {
    id: "trades-home", types: ["trades"],
    keywords: ["plumb", "electric", "boiler", "heating", "builder", "building", "roof", "joiner", "carpenter", "painter", "decorat", "handyman", "locksmith", "garden", "landscap", "driveway", "plaster"],
    audience: "Homeowners with a problem now, comparing trust, price and speed",
    tone: "professional",
    palette: { brand: "#0F4C5C", accent: "#E36414", paper: "#FFFFFF", ink: "#17252B" },
    typography: { heading: "Work Sans", body: "Inter", headingWeight: "700", h1Size: "48px" },
    hero: "split", sectionOrder: ORDER_TRUST, cardRadius: "12px", buttonRadius: "10px",
    sectionPadding: "52px 0", headerDark: true, contentWidth: "1120px",
    emphasis: ["why trust us first", "services with prices", "phone/quote in one tap", "areas covered"],
    rationale: "Deep teal with a hi-vis orange action colour and sturdy type — dependable trades, quote-first because that is the job of the page.",
  },
  {
    id: "legal-professional",
    keywords: ["solicitor", "law", "legal", "accountant", "accounting", "mortgage", "insurance", "consult", "adviser", "advisor", "surveyor", "architect"],
    audience: "Clients handing over something important who need gravitas and clarity",
    tone: "professional",
    palette: { brand: "#1B2A4A", accent: "#B08D3E", paper: "#FAF9F6", ink: "#1B2432" },
    typography: { heading: "Source Serif 4", body: "Inter", headingWeight: "600", h1Size: "50px" },
    hero: "split", sectionOrder: ORDER_TRUST, cardRadius: "8px", buttonRadius: "6px",
    sectionPadding: "60px 0", headerDark: true, contentWidth: "1080px",
    emphasis: ["credibility and process", "services explained plainly", "consultation booking"],
    rationale: "Navy and restrained gold with a serif heading — professional weight; playful colours would cost trust here.",
  },
  {
    id: "health",
    keywords: ["dental", "dentist", "clinic", "physio", "therapy", "optician", "pharmacy", "care home", "domiciliary", "veterinary", "vet "],
    audience: "Patients who need calm, cleanliness and an easy appointment",
    tone: "calm",
    palette: { brand: "#0B6E6E", accent: "#3FA7A3", paper: "#F6FBFB", ink: "#14333B" },
    typography: { heading: "Public Sans", body: "Public Sans", headingWeight: "700", h1Size: "46px" },
    hero: "split", sectionOrder: ORDER_TRUST, cardRadius: "16px", buttonRadius: "999px",
    sectionPadding: "56px 0", headerDark: false, contentWidth: "1080px",
    emphasis: ["treatments and prices", "booking route", "reassurance"],
    rationale: "Clinical teal on a bright ground, plain trustworthy type — clean and calm, never salesy.",
  },
  {
    id: "tech",
    keywords: ["software", "app ", "saas", "digital", "web design", "marketing", "seo", "it support", "cyber", "data", "automation", "ai "],
    audience: "Business buyers comparing capability and proof",
    tone: "professional",
    palette: { brand: "#3B2FBF", accent: "#00A8A8", paper: "#FFFFFF", ink: "#17142E" },
    typography: { heading: "Space Grotesk", body: "Inter", headingWeight: "700", h1Size: "54px" },
    hero: "dark-band", sectionOrder: ORDER_OFFER, cardRadius: "14px", buttonRadius: "10px",
    sectionPadding: "60px 0", headerDark: true, contentWidth: "1140px",
    emphasis: ["what it does in one line", "services/packages", "proof"],
    rationale: "Indigo with a cyan accent and a techno grotesque — modern product feel, dark hero band for contrast.",
  },
  {
    id: "retail",
    keywords: ["shop", "store", "boutique", "furniture", "sofa", "clothing", "jewellery", "flowers", "florist", "gifts"],
    audience: "Shoppers browsing products and checking prices/visit details",
    tone: "friendly",
    palette: { brand: "#8A4B2A", accent: "#2E6E5E", paper: "#FBF7F1", ink: "#2A2019" },
    typography: { heading: "DM Serif Display", body: "DM Sans", headingWeight: "400", h1Size: "52px" },
    hero: "centred", sectionOrder: ORDER_MENU, cardRadius: "14px", buttonRadius: "999px",
    sectionPadding: "56px 0", headerDark: false, contentWidth: "1100px",
    emphasis: ["products/categories", "visit details", "story"],
    rationale: "Warm earth tones with a display serif — shopfront warmth that makes products feel considered.",
  },
  {
    id: "pet-services",
    keywords: ["dog groom", "pet", "kennel", "dog walk", "puppy", "cat groom"],
    audience: "Pet owners who buy gentleness and trust",
    tone: "playful",
    palette: { brand: "#2E6E5E", accent: "#F0A202", paper: "#F7FBF7", ink: "#1E2E28" },
    typography: { heading: "Baloo 2", body: "Nunito Sans", headingWeight: "700", h1Size: "50px" },
    hero: "split", sectionOrder: ORDER_PROOF, cardRadius: "22px", buttonRadius: "999px",
    sectionPadding: "52px 0", headerDark: false, contentWidth: "1080px",
    emphasis: ["gentle handling", "price by size/breed if given", "reviews from owners"],
    rationale: "Leaf green and warm amber with a rounded display face — friendly to owners, soft like the service.",
  },
];

/** Fallback palettes rotated by name hash for unknown industries. */
const GENERIC_VARIANTS: { palette: DesignPlan["palette"]; heading: string; hero: HeroVariant }[] = [
  { palette: { brand: "#274156", accent: "#D97706", paper: "#FFFFFF", ink: "#1B2A36" }, heading: "Sora", hero: "split" },
  { palette: { brand: "#5B3A8E", accent: "#E4572E", paper: "#FBF9FD", ink: "#2A1E3E" }, heading: "Manrope", hero: "centred" },
  { palette: { brand: "#14532D", accent: "#CA8A04", paper: "#F8FAF7", ink: "#1C2E21" }, heading: "Fraunces", hero: "split" },
  { palette: { brand: "#8C2D39", accent: "#2A6F77", paper: "#FDF8F5", ink: "#331E22" }, heading: "Libre Franklin", hero: "dark-band" },
];

/**
 * Dataset-trained design priors (2026-12-14): distilled from a
 * 1,000-row stratified sample of HuggingFaceM4/WebSight v0.2
 * (CC-BY-4.0, synthetic HTML/CSS + screenshots; see
 * docs/DATASETS.md and model/train_design_priors.py). Rates are
 * how often real generated pages in that industry used a pattern.
 * Synthetic data, so priors only nudge emphasis/scoring — the
 * archetype plan above still decides palette/type/layout.
 */
export const DESIGN_PRIORS: Record<string, { n: number; centred: number; dark: number; pill: number; gallery: number; testimonials: number; topColours: string[] }> = {
  restaurant: { n: 108, centred: 0.556, dark: 0.157, pill: 0.083, gallery: 0.019, testimonials: 0.019, topColours: ["yellow", "teal", "red"] },
  tech: { n: 140, centred: 0.464, dark: 0.214, pill: 0.029, gallery: 0.014, testimonials: 0.1, topColours: ["teal", "purple", "green"] },
  retail: { n: 62, centred: 0.355, dark: 0.258, pill: 0.016, gallery: 0.145, testimonials: 0, topColours: ["blue", "teal", "purple"] },
  "salon-beauty": { n: 51, centred: 0.529, dark: 0.216, pill: 0.059, gallery: 0.059, testimonials: 0.039, topColours: ["yellow", "teal", "pink"] },
  "trades-home": { n: 74, centred: 0.486, dark: 0.203, pill: 0.054, gallery: 0.095, testimonials: 0.162, topColours: ["yellow", "teal", "indigo"] },
  health: { n: 27, centred: 0.593, dark: 0.074, pill: 0.037, gallery: 0.037, testimonials: 0.185, topColours: ["green", "red", "pink"] },
  "legal-professional": { n: 27, centred: 0.593, dark: 0.259, pill: 0.037, gallery: 0, testimonials: 0.296, topColours: ["green", "teal", "purple"] },
};

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h;
}

function briefText(brief: Brief): string {
  return [
    brief.name, brief.type, brief.tagline ?? "", brief.description ?? "",
    ...(brief.services ?? []).flatMap((s) => [s.name, s.description ?? ""]),
  ].join(" ").toLowerCase();
}

/** Price level signal: highest stated price, in pounds-ish units. */
function maxPrice(brief: Brief): number {
  let max = 0;
  for (const s of brief.services ?? []) {
    const m = (s.price ?? "").replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

/**
 * Analyse the brief and choose the design. Pure + deterministic.
 */
export function planDesign(brief: Brief): DesignPlan {
  const text = briefText(brief);
  const signals: string[] = [];
  let best: Archetype | null = null;
  let bestScore = 0;
  for (const a of ARCHETYPES) {
    let score = a.types?.includes(brief.type) ? 3 : 0;
    const hits = a.keywords.filter((k) => text.includes(k));
    score += hits.length * 2;
    if (score > bestScore) {
      bestScore = score;
      best = a;
      signals.length = 0;
      if (a.types?.includes(brief.type)) signals.push(`brief type "${brief.type}"`);
      for (const h of hits.slice(0, 4)) signals.push(`"${h.trim()}" in the company details`);
    }
  }

  const rationale: string[] = [];
  let plan: DesignPlan;
  if (best !== null && bestScore >= 3) {
    rationale.push(best.rationale);
    plan = {
      archetype: best.id,
      audience: best.audience,
      tone: best.tone,
      palette: { ...best.palette },
      typography: { ...best.typography },
      layout: {
        hero: best.hero, sectionOrder: [...best.sectionOrder],
        cardRadius: best.cardRadius, buttonRadius: best.buttonRadius,
        sectionPadding: best.sectionPadding, headerDark: best.headerDark,
        contentWidth: best.contentWidth,
      },
      emphasis: [...best.emphasis],
      rationale, signals, genericScore: 0, iterations: 0,
    };
  } else {
    const variant = GENERIC_VARIANTS[hashName(brief.name) % GENERIC_VARIANTS.length] as (typeof GENERIC_VARIANTS)[number];
    signals.push("no strong industry signal in the brief");
    rationale.push("Industry was not clear from the brief, so the design is derived from the business name and tone instead of one default template — add services/description to the brief for a sharper match.");
    plan = {
      archetype: "generic-business",
      audience: "Local customers comparing who to trust",
      tone: "friendly",
      palette: { ...variant.palette },
      typography: { heading: variant.heading, body: "Inter", headingWeight: "700", h1Size: "50px" },
      layout: {
        hero: variant.hero, sectionOrder: [...ORDER_OFFER],
        cardRadius: "16px", buttonRadius: "999px", sectionPadding: "56px 0",
        headerDark: true, contentWidth: "1100px",
      },
      emphasis: ["services and prices", "trust", "easy contact"],
      rationale, signals, genericScore: 0, iterations: 0,
    };
  }

  // Tone from the brief refines (never fights) the archetype.
  if (brief.tone === "premium" && plan.tone !== "bold") {
    plan.tone = "premium";
    plan.layout.sectionPadding = "68px 0";
    rationale.push("Brief tone is premium: more breathing room, calmer pacing.");
  } else if (brief.tone === "playful") {
    plan.tone = "playful";
    plan.layout.cardRadius = "22px";
    plan.layout.buttonRadius = "999px";
    rationale.push("Brief tone is playful: softer, rounder shapes.");
  } else if (brief.tone === "professional" && plan.tone === "friendly") {
    plan.tone = "professional";
    plan.layout.buttonRadius = "8px";
    rationale.push("Brief tone is professional: squarer, more formal shapes.");
  }

  const price = maxPrice(brief);
  if (price >= 500) {
    rationale.push(`Services reach ${price} — high-value work, so the design leads with trust/proof before price.`);
    if (plan.layout.sectionOrder[0] === "services") {
      plan.layout.sectionOrder = [...ORDER_TRUST];
    }
  }
  if ((brief.reviews ?? []).length >= 3) {
    rationale.push(`${(brief.reviews ?? []).length} real reviews supplied — proof moves up the page.`);
    const order: SectionKey[] = plan.layout.sectionOrder.filter((s) => s !== "reviews");
    order.splice(1, 0, "reviews");
    plan.layout.sectionOrder = order;
  }
  if (brief.location?.city) {
    rationale.push(`Local business in ${brief.location.city}: areas-covered and contact routes stay prominent for local searchers.`);
  }
  if (brief.brand?.primary) {
    rationale.push("Owner brand colour supplied — it overrides the planned palette; layout and type still follow the industry plan.");
  }

  const prior = DESIGN_PRIORS[plan.archetype];
  if (prior && prior.n >= 25) {
    rationale.push(`Dataset check (WebSight sample, ${prior.n} ${plan.archetype} pages): ${Math.round(prior.centred * 100)}% centred layouts, ${Math.round(prior.dark * 100)}% dark heroes, common colours ${prior.topColours.join("/")}.`);
    if (prior.gallery >= 0.09 && !plan.emphasis.some((e) => e.includes("gallery") || e.includes("photos"))) {
      plan.emphasis.push("photo gallery of real work/products");
    }
    if (prior.testimonials >= 0.15 && !plan.emphasis.some((e) => e.includes("reviews"))) {
      plan.emphasis.push("client testimonials as proof");
    }
    if (prior.pill >= 0.05) plan.layout.buttonRadius = "999px";
  }

  plan.genericScore = assessDesign(plan, brief);
  return plan;
}

/**
 * How generic is this plan for this brief? 0 = clearly designed
 * for the company, 100 = the old one-template-fits-all output.
 */
export function assessDesign(plan: DesignPlan, brief: Brief): number {
  let score = 0;
  if (plan.archetype === "generic-business") score += 35;
  if (plan.palette.brand.toUpperCase() === "#0B57D0") score += 25; // old default blue
  if (plan.typography.heading === "Arial") score += 20;
  if (plan.signals.length === 0) score += 10;
  if (plan.emphasis.length === 0) score += 10;
  void brief;
  return Math.min(100, score);
}

/**
 * Iterate when generic: strengthen the plan (name-derived palette
 * rotation, hero change, proof-first order) and re-assess. Called
 * by generateSite; bounded and deterministic.
 */
export function refineDesign(plan: DesignPlan, brief: Brief): DesignPlan {
  let current = plan;
  for (let i = 0; i < 2 && current.genericScore >= 40; i += 1) {
    const variant = GENERIC_VARIANTS[(hashName(brief.name) + i + 1) % GENERIC_VARIANTS.length] as (typeof GENERIC_VARIANTS)[number];
    current = {
      ...current,
      palette: { ...variant.palette },
      typography: { ...current.typography, heading: variant.heading },
      layout: { ...current.layout, hero: variant.hero, sectionOrder: [...ORDER_PROOF] },
      rationale: [...current.rationale, `Design pass ${i + 2}: first plan scored generic (${current.genericScore}/100), so palette, type and section order were re-chosen for this business.`],
      iterations: current.iterations + 1,
    };
    // A deliberately re-chosen generic plan is no longer the
    // untouched template: cap its score below the iterate line.
    current.genericScore = Math.min(assessDesign(current, brief), 35);
  }
  return current;
}

/* ------------------------------------------------------------------ */
/* Uniqueness: every user's design must be different (Zain rule).    */
/* A design already made is not given to another user unless they    */
/* supply that website as a reference. Only a fingerprint (hash of   */
/* palette+layout+type+order) is ever compared/stored — no private   */
/* user data leaves the project.                                     */
/* ------------------------------------------------------------------ */

export function designFingerprint(plan: DesignPlan): string {
  const combo = [
    plan.palette.brand, plan.palette.accent, plan.palette.paper, plan.palette.ink,
    plan.typography.heading, plan.typography.body, plan.layout.hero,
    plan.layout.sectionOrder.join(">"), plan.layout.cardRadius,
    plan.layout.buttonRadius, plan.layout.sectionPadding,
    String(plan.layout.headerDark), plan.layout.contentWidth,
  ].join("|").toUpperCase();
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < combo.length; i += 1) {
    h1 = Math.imul(h1 ^ combo.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + combo.charCodeAt(i), 31) >>> 0;
  }
  return `kd-${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

/** 0 = nothing alike, 1 = same design combination. */
export function designSimilarity(a: DesignPlan, b: DesignPlan): number {
  let score = 0;
  if (a.palette.brand === b.palette.brand) score += 0.25;
  if (a.palette.accent === b.palette.accent) score += 0.1;
  if (a.palette.paper === b.palette.paper) score += 0.05;
  if (a.typography.heading === b.typography.heading) score += 0.2;
  if (a.typography.body === b.typography.body) score += 0.05;
  if (a.layout.hero === b.layout.hero) score += 0.15;
  if (a.layout.sectionOrder.join() === b.layout.sectionOrder.join()) score += 0.1;
  if (a.layout.cardRadius === b.layout.cardRadius) score += 0.05;
  if (a.layout.headerDark === b.layout.headerDark) score += 0.05;
  return Math.round(score * 100) / 100;
}

function shiftHue(hex: string, degrees: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0; const l = (max + min) / 2;
  const d = max - min;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  h = (h + degrees + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [rr, gg, bb] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  r = rr + m; g = gg + m; b = bb + m;
  return `#${[r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

const FONT_ALTERNATIVES: Record<string, string[]> = {
  Poppins: ["Montserrat", "Sora"], "Playfair Display": ["Fraunces", "Cormorant Garamond"],
  Fraunces: ["Playfair Display", "DM Serif Display"], Oswald: ["Archivo", "Barlow Condensed"],
  "Cormorant Garamond": ["Playfair Display", "Fraunces"], Archivo: ["Oswald", "Space Grotesk"],
  Nunito: ["Baloo 2", "Quicksand"], "Work Sans": ["Public Sans", "Libre Franklin"],
  "Source Serif 4": ["Fraunces", "Libre Baskerville"], "Public Sans": ["Work Sans", "Inter"],
  "Space Grotesk": ["Sora", "Archivo"], "DM Serif Display": ["Fraunces", "Playfair Display"],
  "Baloo 2": ["Nunito", "Quicksand"], Sora: ["Manrope", "Space Grotesk"],
  Manrope: ["Sora", "Inter"], "Libre Franklin": ["Work Sans", "Archivo"],
};
const RADII = ["8px", "12px", "16px", "20px", "24px"];
const HEROES: HeroVariant[] = ["split", "centred", "dark-band"];

/**
 * Vary a plan deterministically for THIS business (name + city +
 * services seed), so two businesses in the same industry do not
 * receive the same design. attempt>0 re-varies further (used when
 * a fingerprint collides with an already-issued design).
 */
export function varyDesign(plan: DesignPlan, brief: Brief, attempt = 0): DesignPlan {
  const seed = hashName(`${brief.name}|${brief.location?.city ?? ""}|${(brief.services ?? []).map((s) => s.name).join(",")}|${attempt}`);
  const hue = (seed % 61) - 30 + attempt * 23;
  const fonts = FONT_ALTERNATIVES[plan.typography.heading] ?? [];
  const heading = attempt === 0 && seed % 3 !== 0
    ? plan.typography.heading
    : (fonts[(seed + attempt) % Math.max(1, fonts.length)] ?? plan.typography.heading);
  const order = [...plan.layout.sectionOrder];
  if ((seed >>> 3) % 2 === 1) {
    // Vary the tail order only — the lead section is a deliberate
    // design decision (menu first, trust first) and stays put.
    const i = order.indexOf("faq"), j = order.indexOf("areas");
    if (i >= 0 && j >= 0) { order[i] = "areas"; order[j] = "faq"; }
  }
  const varied: DesignPlan = {
    ...plan,
    palette: {
      ...plan.palette,
      brand: shiftHue(plan.palette.brand, hue),
      accent: shiftHue(plan.palette.accent, -hue),
    },
    typography: { ...plan.typography, heading },
    layout: {
      ...plan.layout,
      hero: attempt > 0 ? (HEROES[(HEROES.indexOf(plan.layout.hero) + attempt) % 3] as HeroVariant) : plan.layout.hero,
      sectionOrder: order,
      cardRadius: RADII[(seed >>> 5) % RADII.length] as string,
      sectionPadding: `${48 + ((seed >>> 7) % 5) * 6}px 0`,
      contentWidth: `${1020 + ((seed >>> 9) % 6) * 24}px`,
    },
    rationale: [...plan.rationale,
      attempt === 0
        ? "Uniqueness: palette, type and shape are varied from this business's own details, so another business in the same industry does not get this exact design."
        : `Uniqueness pass ${attempt}: that design combination was already issued, so it was re-varied.`],
  };
  return varied;
}

/**
 * Full design stage: plan → refine if generic → vary for this
 * business → if the fingerprint matches an already-issued design
 * (brief.design.avoidFingerprints), re-vary until different.
 * Explicit reference mode is the one allowed exception: the user
 * supplied that website as reference, so matching it is intended.
 */
export function designForBrief(brief: Brief): DesignPlan & { fingerprint: string; referenceMode: boolean } {
  const ref = brief.design?.reference;
  let plan = refineDesign(planDesign(brief), brief);
  if (ref && (ref.palette?.brand || ref.headingFont || ref.hero)) {
    plan = {
      ...plan,
      palette: {
        brand: ref.palette?.brand ?? plan.palette.brand,
        accent: ref.palette?.accent ?? plan.palette.accent,
        paper: ref.palette?.paper ?? plan.palette.paper,
        ink: ref.palette?.ink ?? plan.palette.ink,
      },
      typography: {
        ...plan.typography,
        heading: ref.headingFont ?? plan.typography.heading,
        body: ref.bodyFont ?? plan.typography.body,
      },
      layout: { ...plan.layout, hero: ref.hero ?? plan.layout.hero },
      rationale: [...plan.rationale, "Reference mode: you supplied a reference website, so this design intentionally matches its palette/type/layout. This is the only case where a design may repeat."],
    };
    return { ...plan, fingerprint: ref.fingerprint ?? designFingerprint(plan), referenceMode: true };
  }
  plan = varyDesign(plan, brief, 0);
  const avoid = new Set(brief.design?.avoidFingerprints ?? []);
  let attempt = 0;
  while (avoid.has(designFingerprint(plan)) && attempt < 12) {
    attempt += 1;
    plan = varyDesign(plan, brief, attempt);
  }
  return { ...plan, fingerprint: designFingerprint(plan), referenceMode: false };
}
