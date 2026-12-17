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

/**
 * Hero treatments. The first three are the original set (kept for
 * backward compatibility — reference designs and old design.json
 * files use them); the rest are the layout-archetype heroes added
 * 2026-12-15 so same-industry sites stop sharing one template:
 * - full-bleed: edge-to-edge photo hero, text overlaid low-left.
 * - editorial: oversized serif headline, offset image, lots of air.
 * - magazine: masthead-style headline block, counters/ticker feel.
 * - bold-dark: near-black hero band, heavy condensed type, sharp.
 * - minimal: quiet centred text hero, small image, maximum whitespace.
 */
export type HeroVariant =
  | "split" | "centred" | "dark-band"
  | "full-bleed" | "editorial" | "magazine" | "bold-dark" | "minimal";
export type SectionKey = "counters" | "services" | "steps" | "why" | "reviews" | "faq" | "areas";
/** Shape language: how corners/frames feel across the site. */
export type ShapeLanguage = "soft" | "sharp" | "pill" | "arch" | "editorial";
/** How photography is treated, for the generator/image stage. */
export type ImageryTreatment =
  | "framed" | "full-bleed-photo" | "arch-crop" | "duotone" | "collage" | "minimal";

export interface ImageryDirection {
  /** One plain-words sentence: what the photos should feel like. */
  direction: string;
  /** Concrete subjects to photograph/generate, in priority order. */
  subjects: string[];
  treatment: ImageryTreatment;
}

export interface DesignPlan {
  /** Detected industry archetype, e.g. "restaurant", "barber". */
  archetype: string;
  /** Plain-words audience the design speaks to. */
  audience: string;
  /** Resolved tone after brief tone + signals. */
  tone: "friendly" | "professional" | "premium" | "playful" | "bold" | "calm";
  /**
   * Layout archetype chosen for THIS brief within its industry,
   * e.g. "driving-editorial-calm" vs "driving-full-bleed-bold".
   * Two businesses in one industry normally get different ids.
   * Always set by planDesign/designForBrief.
   */
  layoutArchetype: string;
  /** Human label for the layout archetype, e.g. "Editorial calm". */
  layoutArchetypeLabel: string;
  palette: { brand: string; accent: string; paper: string; ink: string };
  typography: {
    heading: string; body: string; headingWeight: string; h1Size: string;
    /** Optional pairing refinements (magazine/bold-dark use these). */
    letterSpacing?: string;
    headingTransform?: "none" | "uppercase";
  };
  layout: {
    hero: HeroVariant;
    sectionOrder: SectionKey[];
    /** Named section composition, e.g. "menu-first", "proof-first". */
    composition: string;
    /** Shape language behind cardRadius/buttonRadius. */
    shape: ShapeLanguage;
    /** Card corner radius — shape language (soft vs sharp). */
    cardRadius: string;
    buttonRadius: string;
    /** Section vertical padding — density. */
    sectionPadding: string;
    headerDark: boolean;
    contentWidth: string;
  };
  /** Photography direction for this business (see ImageryDirection). */
  imagery: ImageryDirection;
  /** Sections this business should lead with, in words. */
  emphasis: string[];
  /** Why these choices — shown to the owner/agent. */
  rationale: string[];
  /** Signals found in the brief that drove the plan. */
  signals: string[];
  /** Explicit user design direction actually applied, when given. */
  requestedStyle?: string;
  requestedPalette?: string;
  pageFocus?: string;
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
    keywords: ["cafe", "café", "coffee", "bakery", "cakes", "brunch", "tea room", "patisserie", "catering", "food truck", "brewery", "coffee roastery", "mobile bar"],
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
    keywords: ["salon", "beauty", "nails", "nail studio", "lashes", "brows", "hairdress", "spa", "facial", "aesthetics", "makeup", "hair salon", "tattoo", "massage", "tanning"],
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
    keywords: ["gym", "fitness", "personal trainer", "personal training", "crossfit", "boxing", "yoga", "pilates", "martial", "bootcamp", "strength", "dance academy", "swimming school", "football coaching", "golf club", "sports club"],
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
    keywords: ["cleaning", "cleaners", "domestic clean", "end of tenancy", "carpet clean", "valeting", "detailing", "window cleaning", "laundry", "dry cleaning"],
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
    keywords: ["plumb", "electric", "hvac", "boiler", "heating", "builder", "building contractor", "roof", "joiner", "carpentry", "carpenter", "painter", "painting and decorating", "decorat", "handyman", "locksmith", "garden", "landscap", "driveway", "plaster", "pest control", "glazing", "flooring", "solar panel", "security system", "pool maintenance", "appliance repair", "removals", "waste collection", "scaffolding", "demolition", "kitchen fitting", "bathroom renovation", "lift maintenance", "fire safety", "drainage", "damp proofing", "tiling", "fencing", "paving", "generator service", "tree surgery", "equipment hire", "facilities management"],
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
    keywords: ["solicitor", "law firm", "legal", "accountant", "accountancy", "bookkeeping", "tax advisory", "immigration", "mortgage", "insurance", "consult", "adviser", "advisor", "surveyor", "quantity surveying", "architect", "civil engineering", "notary", "debt collection", "financial planning", "recruitment", "management consultancy", "hr consultancy", "market research", "translation agency", "copywriting"],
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
    keywords: ["dental", "dentist", "clinic", "physio", "therapy", "optician", "pharmacy", "care home", "home care", "domiciliary", "veterinary", "vet ", "chiropractic", "psychology", "nutrition", "podiatry", "hearing care", "diagnostic laboratory", "fertility", "private gp"],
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
    keywords: ["software", "app development", "saas", "digital marketing", "web development", "web design", "marketing", "seo", "it support", "cybersecurity", "cyber", "data", "automation", "ai ", "graphic design", "branding agency", "video production", "photography studio", "pr agency", "social media agency", "event marketing", "interior design", "3d printing", "print shop", "signage"],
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
    keywords: ["shop", "store", "boutique", "furniture", "sofa", "clothing", "jewellery", "flowers", "florist", "gifts", "butcher", "grocery", "electronics shop", "bookshop", "bicycle shop", "toy shop", "hardware store", "antique", "tailoring", "costume hire", "wholesale", "packaging supplier", "cosmetics manufacturer", "metal fabrication", "clothing manufacturer", "furniture manufacturer"],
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
    keywords: ["dog grooming", "dog groom", "pet shop", "pet", "kennel", "boarding kennels", "dog walk", "puppy", "cat groom", "equestrian"],
    audience: "Pet owners who buy gentleness and trust",
    tone: "playful",
    palette: { brand: "#2E6E5E", accent: "#F0A202", paper: "#F7FBF7", ink: "#1E2E28" },
    typography: { heading: "Baloo 2", body: "Nunito Sans", headingWeight: "700", h1Size: "50px" },
    hero: "split", sectionOrder: ORDER_PROOF, cardRadius: "22px", buttonRadius: "999px",
    sectionPadding: "52px 0", headerDark: false, contentWidth: "1080px",
    emphasis: ["gentle handling", "price by size/breed if given", "reviews from owners"],
    rationale: "Leaf green and warm amber with a rounded display face — friendly to owners, soft like the service.",
  },
  {
    id: "education",
    keywords: ["tutoring", "language school", "music school", "nursery", "private school", "coding bootcamp", "vocational training", "art school", "exam preparation", "school", "academy", "training centre"],
    audience: "Parents and learners choosing teaching they can trust",
    tone: "friendly",
    palette: { brand: "#2456A6", accent: "#F2A007", paper: "#F7FAFF", ink: "#172A44" },
    typography: { heading: "Nunito", body: "Public Sans", headingWeight: "800", h1Size: "50px" },
    hero: "split", sectionOrder: ORDER_TRUST, cardRadius: "18px", buttonRadius: "999px",
    sectionPadding: "56px 0", headerDark: false, contentWidth: "1100px",
    emphasis: ["courses and ages/levels", "teachers and results", "fees and enrolment"],
    rationale: "Friendly blue and amber with rounded type — welcoming for parents, clear about courses and outcomes.",
  },
  {
    id: "hospitality-events",
    keywords: ["hotel", "guest house", "holiday let", "campsite", "travel agency", "tour operator", "wedding venue", "coworking", "escape room", "event planning", "dj hire", "entertainment agency", "photo booth", "marquee hire", "videography for weddings", "theatre", "cinema", "museum", "art gallery", "play centre", "church", "community centre", "library", "charity"],
    audience: "Visitors and guests deciding where to stay, celebrate or spend time",
    tone: "premium",
    palette: { brand: "#234E3E", accent: "#C98A2D", paper: "#FBF7EE", ink: "#1E2B25" },
    typography: { heading: "Fraunces", body: "Jost", headingWeight: "600", h1Size: "56px" },
    hero: "full-bleed", sectionOrder: ORDER_PROOF, cardRadius: "16px", buttonRadius: "999px",
    sectionPadding: "64px 0", headerDark: true, contentWidth: "1120px",
    emphasis: ["atmosphere and photos", "dates, rooms or tickets", "booking in one tap"],
    rationale: "Deep green and gold, editorial serif and photo-led hero — occasion and place sell the booking.",
  },
  {
    id: "automotive-logistics",
    keywords: ["courier", "taxi", "haulage", "chauffeur", "car rental", "school transport", "freight", "coach hire", "car repair", "garage", "car wash", "tyre shop", "motorcycle workshop", "car dealership", "marine repair", "farm machinery", "import and export", "vending machine", "water delivery"],
    audience: "Drivers and businesses who need speed, reliability and a clear price",
    tone: "bold",
    palette: { brand: "#17202B", accent: "#F59E0B", paper: "#FFFFFF", ink: "#17202B" },
    typography: { heading: "Archivo", body: "Inter", headingWeight: "800", h1Size: "54px" },
    hero: "dark-band", sectionOrder: ORDER_TRUST, cardRadius: "10px", buttonRadius: "8px",
    sectionPadding: "54px 0", headerDark: true, contentWidth: "1140px",
    emphasis: ["services and coverage", "booking/quote route", "trust and turnaround"],
    rationale: "Near-black with amber action colour and heavy type — road-ready, dependable, no-nonsense.",
  },
  {
    id: "property-home",
    keywords: ["property developer", "letting agency", "estate agency", "self storage", "block management", "funeral director"],
    audience: "Buyers, tenants and families making a considered, emotional decision",
    tone: "professional",
    palette: { brand: "#24425C", accent: "#B7791F", paper: "#FAF8F4", ink: "#1D2A36" },
    typography: { heading: "Source Serif 4", body: "Inter", headingWeight: "600", h1Size: "52px" },
    hero: "split", sectionOrder: ORDER_PROOF, cardRadius: "12px", buttonRadius: "8px",
    sectionPadding: "60px 0", headerDark: true, contentWidth: "1100px",
    emphasis: ["listings or services", "local knowledge and proof", "valuation/contact route"],
    rationale: "Slate-blue and restrained gold with a serif heading — calm, credible, local.",
  },
  {
    id: "farm-outdoor",
    keywords: ["arable farm", "dairy farm", "plant nursery", "farm", "recycling business"],
    audience: "Trade and local buyers who value provenance and reliability",
    tone: "calm",
    palette: { brand: "#365314", accent: "#CA8A04", paper: "#F8FAF2", ink: "#26331B" },
    typography: { heading: "Fraunces", body: "Public Sans", headingWeight: "600", h1Size: "52px" },
    hero: "editorial", sectionOrder: ORDER_TRUST, cardRadius: "18px", buttonRadius: "999px",
    sectionPadding: "62px 0", headerDark: false, contentWidth: "1060px",
    emphasis: ["what is grown/produced", "provenance and season", "trade contact"],
    rationale: "Leaf green and harvest gold, editorial story-first — provenance is the product.",
  },
];

/** Fallback palettes rotated by name hash for unknown industries. */
const GENERIC_VARIANTS: { palette: DesignPlan["palette"]; heading: string; hero: HeroVariant }[] = [
  { palette: { brand: "#274156", accent: "#D97706", paper: "#FFFFFF", ink: "#1B2A36" }, heading: "Sora", hero: "split" },
  { palette: { brand: "#5B3A8E", accent: "#E4572E", paper: "#FBF9FD", ink: "#2A1E3E" }, heading: "Manrope", hero: "centred" },
  { palette: { brand: "#14532D", accent: "#CA8A04", paper: "#F8FAF7", ink: "#1C2E21" }, heading: "Fraunces", hero: "split" },
  { palette: { brand: "#8C2D39", accent: "#2A6F77", paper: "#FDF8F5", ink: "#331E22" }, heading: "Libre Franklin", hero: "dark-band" },
];

/* ------------------------------------------------------------------ */
/* Layout archetypes (2026-12-15, Zain: "same template" — wants a    */
/* Lovable-like per-brief design system). Each industry has several  */
/* complete layout archetypes — hero, palette variant, typography    */
/* pairing, shape, section composition and imagery direction as one  */
/* designed system, not independent random knobs. Selection is       */
/* deterministic: brief signals (words, tone, price level) score     */
/* first, a seed from the business's own details breaks near-ties,   */
/* so two driving schools get visibly different sites while the      */
/* same brief always gets the same design. The classic archetype     */
/* carries a small bias: it is the modal design for the industry     */
/* (dataset priors agree), so signal-less briefs land there most     */
/* often — but never always.                                         */
/* ------------------------------------------------------------------ */

export interface LayoutVariant {
  id: string;
  label: string;
  hero: HeroVariant;
  palette: DesignPlan["palette"];
  typography: DesignPlan["typography"];
  sectionOrder: SectionKey[];
  composition: string;
  shape: ShapeLanguage;
  cardRadius: string;
  buttonRadius: string;
  sectionPadding: string;
  headerDark: boolean;
  contentWidth: string;
  imagery: ImageryDirection;
  /** Brief words that pull toward this archetype. */
  signals: string[];
  /** Brief tones that pull toward this archetype. */
  tones?: DesignPlan["tone"][];
  /** High prices / premium tone pull toward this archetype. */
  premiumBias?: boolean;
  rationale: string;
}

const ORDER_STEPS: SectionKey[] = ["steps", "services", "why", "reviews", "faq", "areas", "counters"];
const ORDER_COUNTERS: SectionKey[] = ["services", "counters", "reviews", "why", "faq", "areas", "steps"];
const ORDER_STORY: SectionKey[] = ["why", "services", "reviews", "counters", "faq", "areas", "steps"];

const DRIVING_VARIANTS: LayoutVariant[] = [
  {
    id: "driving-split-trust", label: "Split trust",
    hero: "split",
    palette: { brand: "#0B4F9E", accent: "#E4572E", paper: "#FFFFFF", ink: "#12263A" },
    typography: { heading: "Poppins", body: "Inter", headingWeight: "700", h1Size: "50px" },
    sectionOrder: ORDER_OFFER, composition: "offer-first", shape: "soft",
    cardRadius: "18px", buttonRadius: "999px", sectionPadding: "56px 0",
    headerDark: true, contentWidth: "1120px",
    imagery: {
      direction: "Bright daylight photos of a real learner at the wheel with a calm instructor beside them; smiling, unposed, local streets.",
      subjects: ["learner driving with instructor", "instructor outside the tuition car", "happy pupil holding pass certificate"],
      treatment: "framed",
    },
    signals: ["manual and automatic", "all ages", "local instructor"],
    tones: ["friendly"],
    rationale: "Split hero with lessons and prices beside the photo — the trustworthy local-school layout, rounded and friendly.",
  },
  {
    id: "driving-full-bleed-bold", label: "Full-bleed bold",
    hero: "full-bleed",
    palette: { brand: "#10243E", accent: "#FFC531", paper: "#FFFFFF", ink: "#0E1B2C" },
    typography: { heading: "Archivo", body: "Inter", headingWeight: "800", h1Size: "64px", letterSpacing: "-0.02em" },
    sectionOrder: ORDER_PROOF, composition: "proof-first", shape: "sharp",
    cardRadius: "10px", buttonRadius: "8px", sectionPadding: "60px 0",
    headerDark: true, contentWidth: "1180px",
    imagery: {
      direction: "Cinematic full-bleed shot of the tuition car on an open road at golden hour; confident, fast, pass-focused.",
      subjects: ["tuition car on open road at sunset", "learner gripping wheel, determined", "pass certificate held up to camera"],
      treatment: "full-bleed-photo",
    },
    signals: ["intensive", "crash course", "pass fast", "fast pass", "guaranteed pass", "motorway", "advanced driving", "test ready"],
    tones: ["bold"],
    rationale: "Full-bleed road photo, heavy type and proof first — sells speed and confidence, for intensive/fast-pass positioning.",
  },
  {
    id: "driving-editorial-calm", label: "Editorial calm",
    hero: "editorial",
    palette: { brand: "#14665A", accent: "#E9A13B", paper: "#F7F5EF", ink: "#17352F" },
    typography: { heading: "Fraunces", body: "Public Sans", headingWeight: "600", h1Size: "58px" },
    sectionOrder: ORDER_TRUST, composition: "trust-first", shape: "arch",
    cardRadius: "28px", buttonRadius: "999px", sectionPadding: "68px 0",
    headerDark: false, contentWidth: "1040px",
    imagery: {
      direction: "Soft natural-light portraits, arch-cropped: a patient instructor and a relaxed learner, quiet streets, no stock-photo grins.",
      subjects: ["calm instructor portrait by the car", "learner smiling after a lesson", "quiet residential street lesson"],
      treatment: "arch-crop",
    },
    signals: ["nervous", "anxious", "patient", "calm", "female instructor", "refresher", "older learner", "confidence", "gentle"],
    tones: ["calm", "premium"],
    rationale: "Editorial serif, arch shapes and trust before prices — designed for nervous learners who choose on how safe it feels.",
  },
  {
    id: "driving-magazine", label: "Magazine",
    hero: "magazine",
    palette: { brand: "#C8102E", accent: "#111827", paper: "#FAFAF8", ink: "#16181D" },
    typography: { heading: "Oswald", body: "Inter", headingWeight: "600", h1Size: "62px", letterSpacing: "0.01em", headingTransform: "uppercase" },
    sectionOrder: ORDER_STEPS, composition: "steps-first", shape: "sharp",
    cardRadius: "4px", buttonRadius: "4px", sectionPadding: "52px 0",
    headerDark: false, contentWidth: "1140px",
    imagery: {
      direction: "Punchy editorial collage: car details, road signs, first-car freedom; high contrast, youthful energy.",
      subjects: ["young driver with first car keys", "tuition car front three-quarter", "road sign and city street"],
      treatment: "collage",
    },
    signals: ["automatic only", "electric car", "young drivers", "first car", "student discount", "under 25"],
    tones: ["playful", "bold"],
    rationale: "Masthead headline, condensed uppercase type and the journey (steps) first — youthful, magazine energy for first-time drivers.",
  },
];

const RESTAURANT_VARIANTS: LayoutVariant[] = [
  {
    id: "restaurant-centred-classic", label: "Centred classic",
    hero: "centred",
    palette: { brand: "#7A2E1F", accent: "#C98A2D", paper: "#FBF6EE", ink: "#2B1D16" },
    typography: { heading: "Playfair Display", body: "Inter", headingWeight: "700", h1Size: "56px" },
    sectionOrder: ORDER_MENU, composition: "menu-first", shape: "soft",
    cardRadius: "10px", buttonRadius: "999px", sectionPadding: "64px 0",
    headerDark: true, contentWidth: "1060px",
    imagery: {
      direction: "Warm overhead shots of signature dishes on the table, steam and colour; the dining room glowing behind.",
      subjects: ["signature dish overhead", "shared plates on a full table", "warm dining room interior"],
      treatment: "framed",
    },
    signals: ["indian", "curry house", "traditional", "family restaurant", "tandoori"],
    tones: ["friendly"],
    rationale: "Centred serif hero on warm cream with the menu leading — the classic occasion restaurant.",
  },
  {
    id: "restaurant-full-bleed-dark", label: "Full-bleed dark",
    hero: "full-bleed",
    palette: { brand: "#231A12", accent: "#C98A2D", paper: "#F8F1E7", ink: "#241A12" },
    typography: { heading: "Cormorant Garamond", body: "Jost", headingWeight: "600", h1Size: "62px", letterSpacing: "0.01em" },
    sectionOrder: ["services", "why", "reviews", "faq", "areas", "steps", "counters"],
    composition: "menu-first", shape: "editorial",
    cardRadius: "6px", buttonRadius: "999px", sectionPadding: "68px 0",
    headerDark: true, contentWidth: "1100px",
    imagery: {
      direction: "Moody full-bleed photography: chef's hands plating in low light, candlelit tables, deep shadows and gold highlights.",
      subjects: ["chef plating a dish in low light", "candlelit table with wine", "dark moody dining room"],
      treatment: "full-bleed-photo",
    },
    signals: ["fine dining", "tasting menu", "chef", "michelin", "wine", "cocktail", "date night", "evening"],
    tones: ["premium"],
    premiumBias: true,
    rationale: "Dark full-bleed hero and elegant serif — evening, occasion and chef-led positioning; booking feels like an event.",
  },
  {
    id: "restaurant-editorial", label: "Editorial story",
    hero: "editorial",
    palette: { brand: "#5B2333", accent: "#D9A441", paper: "#FDFBF7", ink: "#2E1A20" },
    typography: { heading: "Fraunces", body: "DM Sans", headingWeight: "600", h1Size: "58px" },
    sectionOrder: ORDER_STORY, composition: "story-first", shape: "arch",
    cardRadius: "24px", buttonRadius: "999px", sectionPadding: "66px 0",
    headerDark: false, contentWidth: "1020px",
    imagery: {
      direction: "Documentary, arch-cropped photos: the family/owners, hands making food from scratch, market ingredients; honest and warm.",
      subjects: ["owners in their kitchen", "hands preparing fresh ingredients", "regulars at a favourite table"],
      treatment: "arch-crop",
    },
    signals: ["family run", "family-run", "homemade", "authentic", "since", "local produce", "farm", "recipes", "grandmother", "nonna"],
    tones: ["calm", "friendly"],
    rationale: "Story before menu, burgundy and arch shapes — for family-run places whose history is the selling point.",
  },
  {
    id: "restaurant-magazine-bold", label: "Magazine bold",
    hero: "magazine",
    palette: { brand: "#C73E1D", accent: "#14665A", paper: "#FFF8EC", ink: "#26221C" },
    typography: { heading: "Archivo", body: "Inter", headingWeight: "900", h1Size: "64px", letterSpacing: "-0.02em", headingTransform: "uppercase" },
    sectionOrder: ORDER_COUNTERS, composition: "offer-first", shape: "pill",
    cardRadius: "16px", buttonRadius: "999px", sectionPadding: "52px 0",
    headerDark: false, contentWidth: "1140px",
    imagery: {
      direction: "Loud, close-up food collage: cheese pull, flames, stacked burgers; saturated colour, appetite first.",
      subjects: ["close-up signature dish, cheese pull or flames", "stacked sharing platter", "busy counter and happy queue"],
      treatment: "collage",
    },
    signals: ["street food", "burger", "pizza", "takeaway", "grill", "bbq", "smash", "loaded", "casual"],
    tones: ["playful", "bold"],
    rationale: "Masthead type, counters and loud colour — fast, casual, appetite-first; built to make hungry people order now.",
  },
];

const SALON_VARIANTS: LayoutVariant[] = [
  {
    id: "salon-centred-elegant", label: "Centred elegant",
    hero: "centred",
    palette: { brand: "#7C3A5C", accent: "#C98BA6", paper: "#FDF7F9", ink: "#33222B" },
    typography: { heading: "Cormorant Garamond", body: "Jost", headingWeight: "600", h1Size: "56px" },
    sectionOrder: ORDER_PROOF, composition: "proof-first", shape: "soft",
    cardRadius: "20px", buttonRadius: "999px", sectionPadding: "64px 0",
    headerDark: false, contentWidth: "1020px",
    imagery: {
      direction: "Soft window-light portraits of finished hair/skin, blush tones, calm salon interior; pampering, not posing.",
      subjects: ["client with finished hair in soft light", "calm salon interior with plants", "stylist at work, gentle hands"],
      treatment: "framed",
    },
    signals: ["luxury", "pamper", "spa", "bridal", "relaxing"],
    tones: ["calm", "premium"],
    rationale: "Centred elegant serif, plum and blush, reviews leading — the classic pampering salon.",
  },
  {
    id: "salon-minimal-editorial", label: "Minimal editorial",
    hero: "minimal",
    palette: { brand: "#3E3A34", accent: "#B08D6A", paper: "#FAF8F5", ink: "#2B2723" },
    typography: { heading: "Marcellus", body: "Jost", headingWeight: "400", h1Size: "54px", letterSpacing: "0.04em", headingTransform: "uppercase" },
    sectionOrder: ORDER_OFFER, composition: "offer-first", shape: "editorial",
    cardRadius: "4px", buttonRadius: "999px", sectionPadding: "72px 0",
    headerDark: false, contentWidth: "980px",
    imagery: {
      direction: "Quiet, minimal photography: one beautiful detail per frame, neutral tones, lots of negative space; clean and natural.",
      subjects: ["single elegant hair detail", "neutral minimal salon corner", "natural skincare texture"],
      treatment: "minimal",
    },
    signals: ["minimal", "natural", "organic", "vegan", "clean beauty", "curly", "scalp"],
    tones: ["calm", "professional"],
    premiumBias: true,
    rationale: "Minimal hero, letterspaced capitals and maximum whitespace — quiet luxury for natural/clean-beauty positioning.",
  },
  {
    id: "salon-full-bleed-glam", label: "Full-bleed glam",
    hero: "full-bleed",
    palette: { brand: "#2A1420", accent: "#B98A1F", paper: "#FDF6F8", ink: "#2A1A22" },
    typography: { heading: "Playfair Display", body: "Jost", headingWeight: "700", h1Size: "62px" },
    sectionOrder: ORDER_PROOF, composition: "proof-first", shape: "soft",
    cardRadius: "14px", buttonRadius: "999px", sectionPadding: "62px 0",
    headerDark: true, contentWidth: "1120px",
    imagery: {
      direction: "Glamorous full-bleed before/after energy: glossy waves, gold light, confident client looking at camera.",
      subjects: ["glossy finished hair, full frame", "colour transformation result", "glam salon interior with gold accents"],
      treatment: "full-bleed-photo",
    },
    signals: ["glam", "extensions", "balayage", "colour specialist", "color specialist", "wedding", "makeup artist", "transformation"],
    tones: ["premium", "bold"],
    premiumBias: true,
    rationale: "Dark glam full-bleed hero with gold accent and proof first — transformations sell themselves here.",
  },
  {
    id: "salon-magazine-playful", label: "Magazine playful",
    hero: "magazine",
    palette: { brand: "#C2437B", accent: "#1F7A6D", paper: "#FFF9F4", ink: "#33222B" },
    typography: { heading: "DM Serif Display", body: "DM Sans", headingWeight: "400", h1Size: "58px" },
    sectionOrder: ORDER_COUNTERS, composition: "offer-first", shape: "pill",
    cardRadius: "24px", buttonRadius: "999px", sectionPadding: "54px 0",
    headerDark: false, contentWidth: "1080px",
    imagery: {
      direction: "Bright, joyful collage: nail art close-ups, lash/brow results, friends laughing in the salon; colour everywhere.",
      subjects: ["colourful nail art close-up", "lash and brow results", "friends laughing during treatments"],
      treatment: "collage",
    },
    signals: ["nails", "lashes", "brows", "nail art", "fun", "colourful", "colorful", "kids"],
    tones: ["playful", "friendly"],
    rationale: "Magazine masthead, pink-and-teal and pill shapes — playful, social-media-first salon energy.",
  },
];

/** Imagery direction per industry for the derived archetypes below. */
const INDUSTRY_IMAGERY: Record<string, ImageryDirection> = {
  "cafe-bakery": { direction: "Warm morning light, steam over coffee, hands around a cup, fresh bakes on the counter.", subjects: ["flat white and pastry on a wooden table", "baker holding a fresh tray", "cosy cafe window seat"], treatment: "framed" },
  barber: { direction: "Sharp, masculine photography: clippers mid-fade, leather chairs, dark wood and brass; no soft filters.", subjects: ["barber finishing a skin fade", "leather barber chairs in a row", "hot towel shave close-up"], treatment: "duotone" },
  fitness: { direction: "High-energy training photography: chalk, effort, real members mid-workout; dark background, one bright accent.", subjects: ["member lifting with chalked hands", "coach encouraging a class", "gym floor wide shot"], treatment: "duotone" },
  cleaning: { direction: "Bright, fresh, sunlit rooms after a clean; before/after pairs; sparkling surfaces, calm colours.", subjects: ["sunlit spotless living room", "cleaner wiping a gleaming counter", "before and after bathroom"], treatment: "framed" },
  "trades-home": { direction: "Real work photography: engineer at a boiler, tidy tools, finished bathrooms/kitchens; trust through competence.", subjects: ["engineer servicing a boiler", "finished bathroom or kitchen", "branded van outside a home"], treatment: "framed" },
  "legal-professional": { direction: "Restrained, credible photography: calm office, handshake, documents handled carefully; muted tones.", subjects: ["adviser meeting a client", "calm professional office", "signing documents close-up"], treatment: "minimal" },
  health: { direction: "Clean, calm clinical photography: bright treatment rooms, gentle practitioner, relaxed patient; lots of white.", subjects: ["bright modern treatment room", "practitioner with a relaxed patient", "reception welcome"], treatment: "minimal" },
  tech: { direction: "Product-led imagery: dashboard on a laptop in a real workspace, team collaborating; crisp and modern.", subjects: ["product dashboard on laptop", "team working around a screen", "founder portrait in office"], treatment: "framed" },
  retail: { direction: "Shopfront warmth: products styled in situ, hands browsing, owner in their shop; texture and detail.", subjects: ["styled product display", "customer browsing shelves", "owner in the shop doorway"], treatment: "framed" },
  "pet-services": { direction: "Gentle, joyful pet photography: happy groomed dogs, kind hands, bright clean salon; owners smiling at pickup.", subjects: ["freshly groomed happy dog", "gentle grooming in progress", "owner reunited with pet"], treatment: "framed" },
  education: { direction: "Bright, real learning photography: teacher and students engaged, work on walls, welcoming rooms.", subjects: ["teacher helping a student", "students working together", "bright classroom or studio"], treatment: "framed" },
  "hospitality-events": { direction: "Atmospheric place photography: the room, the view, guests enjoying it; golden light.", subjects: ["venue or room in golden light", "guests enjoying the space", "detail that sets the mood"], treatment: "full-bleed-photo" },
  "automotive-logistics": { direction: "Crisp vehicle/workshop photography: clean bays, branded vehicles, hands on the job.", subjects: ["vehicle or fleet ready to go", "technician at work", "finished job handed over"], treatment: "duotone" },
  "property-home": { direction: "Calm, bright property photography: kerb appeal, light rooms, local streets.", subjects: ["home exterior in daylight", "bright living space", "local high street"], treatment: "framed" },
  "farm-outdoor": { direction: "Seasonal land photography: fields, produce close-ups, hands and soil; honest light.", subjects: ["field or crop in season", "fresh produce close-up", "hands working the land"], treatment: "arch-crop" },
  "generic-business": { direction: "Honest photography of the real business: the team at work, the premises, the finished result.", subjects: ["team at work", "business premises", "finished work for a customer"], treatment: "framed" },
};

/**
 * Derived archetypes for industries without a hand-designed set:
 * the industry's classic look, a bold-dark system and an editorial
 * system — palette variant, type pairing, shape, composition and
 * imagery treatment all change together.
 */
function derivedVariants(base: Archetype): LayoutVariant[] {
  const imagery = INDUSTRY_IMAGERY[base.id] ?? (INDUSTRY_IMAGERY["generic-business"] as ImageryDirection);
  const altHeading = (FONT_ALTERNATIVES[base.typography.heading] ?? [base.typography.heading])[0] as string;
  const common = {
    sectionPadding: base.sectionPadding, contentWidth: base.contentWidth,
    signals: [] as string[],
  };
  return [
    {
      ...common,
      id: `${base.id}-classic`, label: "Classic",
      hero: base.hero, palette: { ...base.palette }, typography: { ...base.typography },
      sectionOrder: base.sectionOrder,
      composition: base.sectionOrder[0] === "services" ? "offer-first"
        : base.sectionOrder[0] === "reviews" ? "proof-first" : "trust-first",
      shape: base.cardRadius === "999px" || base.buttonRadius === "999px" ? "soft" : "sharp",
      cardRadius: base.cardRadius, buttonRadius: base.buttonRadius,
      headerDark: base.headerDark, imagery,
      tones: [base.tone],
      rationale: base.rationale,
    },
    {
      ...common,
      id: `${base.id}-bold-dark`, label: "Bold dark",
      hero: "bold-dark",
      palette: { brand: base.palette.ink, accent: base.palette.accent, paper: base.palette.paper, ink: base.palette.ink },
      typography: { heading: "Archivo", body: base.typography.body, headingWeight: "800", h1Size: "60px", letterSpacing: "-0.02em", headingTransform: "uppercase" },
      sectionOrder: ORDER_PROOF, composition: "proof-first", shape: "sharp",
      cardRadius: "8px", buttonRadius: "8px", headerDark: true,
      imagery: { ...imagery, treatment: "duotone" },
      tones: ["bold"],
      rationale: "Bold-dark archetype: near-black hero, heavy uppercase type, sharp corners and proof first — confident and unmistakable.",
    },
    {
      ...common,
      id: `${base.id}-editorial`, label: "Editorial",
      hero: "editorial",
      palette: { ...base.palette, brand: shiftHue(base.palette.brand, 28) },
      typography: { heading: altHeading, body: base.typography.body, headingWeight: base.typography.headingWeight, h1Size: "56px" },
      sectionOrder: ORDER_STORY, composition: "story-first", shape: "arch",
      cardRadius: "26px", buttonRadius: "999px", headerDark: false,
      sectionPadding: "66px 0",
      imagery: { ...imagery, treatment: "arch-crop" },
      tones: ["calm", "premium"],
      premiumBias: true,
      rationale: "Editorial archetype: offset headline, arch-cropped imagery, story before offer — calmer and more considered.",
    },
  ];
}

const HAND_VARIANTS: Record<string, LayoutVariant[]> = {
  "driving-school": DRIVING_VARIANTS,
  restaurant: RESTAURANT_VARIANTS,
  salon: SALON_VARIANTS,
  "salon-beauty": SALON_VARIANTS,
};

/** All layout archetypes available for an industry id. */
export function layoutArchetypesFor(industryId: string): LayoutVariant[] {
  const hand = HAND_VARIANTS[industryId];
  if (hand) return hand;
  const base = ARCHETYPES.find((a) => a.id === industryId);
  if (base) return derivedVariants(base);
  return GENERIC_VARIANTS.map((v, i): LayoutVariant => ({
    id: ["generic-split", "generic-centred", "generic-editorial", "generic-bold-dark"][i] as string,
    label: ["Split", "Centred", "Editorial", "Bold dark"][i] as string,
    hero: (["split", "centred", "editorial", "bold-dark"] as HeroVariant[])[i] as HeroVariant,
    palette: { ...v.palette },
    typography: { heading: v.heading, body: "Inter", headingWeight: "700", h1Size: "52px" },
    sectionOrder: [ORDER_OFFER, ORDER_PROOF, ORDER_STORY, ORDER_COUNTERS][i] as SectionKey[],
    composition: ["offer-first", "proof-first", "story-first", "offer-first"][i] as string,
    shape: (["soft", "pill", "arch", "sharp"] as ShapeLanguage[])[i] as ShapeLanguage,
    cardRadius: ["16px", "20px", "26px", "8px"][i] as string,
    buttonRadius: ["999px", "999px", "999px", "8px"][i] as string,
    sectionPadding: "56px 0", headerDark: i !== 2, contentWidth: "1100px",
    imagery: INDUSTRY_IMAGERY["generic-business"] as ImageryDirection,
    signals: [],
    rationale: "Derived from the business name and tone — add services/description to the brief for a sharper industry match.",
  }));
}

/** Deterministic 32-bit mix so seed jitter is not correlated. */
function mix32(x: number): number {
  let v = x >>> 0;
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b) >>> 0;
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b) >>> 0;
  return (v ^ (v >>> 16)) >>> 0;
}

/** Seed from the business's own details — same brief, same seed. */
export function designSeed(brief: Brief): number {
  return hashName([
    brief.name, brief.location?.city ?? "",
    (brief.services ?? []).map((s) => s.name).join(","),
    brief.tagline ?? "",
  ].join("|"));
}

/**
 * Choose the layout archetype for a brief: signal words, tone and
 * price level score first; the business seed breaks near-ties.
 * `offset` picks the next-best archetype (uniqueness re-vary).
 */
export function selectLayoutVariant(
  industryId: string, brief: Brief, offset = 0,
): { variant: LayoutVariant; matchedSignals: string[] } {
  const text = briefText(brief);
  const seed = designSeed(brief);
  const price = maxPrice(brief);
  const premium = brief.tone === "premium" || price >= 500;
  const scored = layoutArchetypesFor(industryId).map((variant, index) => {
    const matched = variant.signals.filter((s) => text.includes(s));
    let score = matched.length * 2;
    if (index === 0) score += 0.6; // classic is the modal design
    if (brief.tone && variant.tones?.includes(brief.tone)) score += 1.5;
    if (premium && variant.premiumBias) score += 1.5;
    score += (mix32(seed ^ hashName(variant.id)) % 240) / 100; // 0..2.39 seed jitter
    return { variant, matched, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const picked = scored[offset % scored.length] as (typeof scored)[number];
  return { variant: picked.variant, matchedSignals: picked.matched };
}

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
    brief.name, brief.type, brief.tagline ?? "", brief.description ?? "", brief.request ?? "",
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


/* ------------------------------------------------------------------ */
/* Explicit design direction (2026-12-16, Zain's 200,000 design      */
/* ideas: 200 businesses x 10 pages x 10 styles x 10 palettes).      */
/* When the user names a style, palette or page, Kelik must USE it — */
/* before this, "bold brutalist, black and white with red" was       */
/* ignored and the industry template won. Exact phrases only, so     */
/* ordinary brief words never trigger a style by accident. Owner     */
/* brand colours still win over a named palette.                     */
/* ------------------------------------------------------------------ */

export interface DesignStyleDirection {
  id: string; label: string; hero: HeroVariant; heading: string; body: string;
  headingWeight: string; h1Size: string; letterSpacing?: string;
  headingTransform?: "none" | "uppercase"; shape: ShapeLanguage;
  cardRadius: string; buttonRadius: string; sectionPadding: string;
  headerDark: boolean; contentWidth: string; treatment: ImageryTreatment;
  rationale: string;
}

export const DESIGN_STYLES: DesignStyleDirection[] = [
  { id: "swiss-grid", label: "Swiss grid", hero: "split", heading: "Archivo", body: "Inter", headingWeight: "700", h1Size: "52px", letterSpacing: "-0.02em", shape: "sharp", cardRadius: "2px", buttonRadius: "2px", sectionPadding: "56px 0", headerDark: false, contentWidth: "1200px", treatment: "minimal", rationale: "Swiss grid: strict columns, grotesque type, sharp corners, no decoration." },
  { id: "editorial-magazine", label: "Editorial magazine", hero: "magazine", heading: "Playfair Display", body: "Inter", headingWeight: "700", h1Size: "62px", shape: "editorial", cardRadius: "4px", buttonRadius: "999px", sectionPadding: "64px 0", headerDark: false, contentWidth: "1140px", treatment: "collage", rationale: "Editorial magazine: masthead headline, serif display, collage imagery." },
  { id: "minimal-monochrome", label: "Minimal monochrome", hero: "minimal", heading: "Inter", body: "Inter", headingWeight: "600", h1Size: "48px", letterSpacing: "-0.01em", shape: "sharp", cardRadius: "6px", buttonRadius: "6px", sectionPadding: "76px 0", headerDark: false, contentWidth: "960px", treatment: "minimal", rationale: "Minimal monochrome: quiet centred hero, one typeface, maximum whitespace." },
  { id: "warm-handmade", label: "Warm handmade", hero: "editorial", heading: "Fraunces", body: "Nunito Sans", headingWeight: "600", h1Size: "54px", shape: "arch", cardRadius: "24px", buttonRadius: "999px", sectionPadding: "64px 0", headerDark: false, contentWidth: "1040px", treatment: "arch-crop", rationale: "Warm handmade: soft serif, arch crops, rounded cards, human feel." },
  { id: "bold-brutalist", label: "Bold brutalist", hero: "bold-dark", heading: "Archivo", body: "Inter", headingWeight: "900", h1Size: "68px", letterSpacing: "-0.02em", headingTransform: "uppercase", shape: "sharp", cardRadius: "0px", buttonRadius: "0px", sectionPadding: "48px 0", headerDark: true, contentWidth: "1240px", treatment: "duotone", rationale: "Bold brutalist: heavy uppercase type, square corners, dark band, raw contrast." },
  { id: "soft-rounded", label: "Soft rounded", hero: "centred", heading: "Nunito", body: "Nunito Sans", headingWeight: "800", h1Size: "50px", shape: "pill", cardRadius: "28px", buttonRadius: "999px", sectionPadding: "60px 0", headerDark: false, contentWidth: "1080px", treatment: "framed", rationale: "Soft rounded: pill buttons, big radii, friendly rounded type." },
  { id: "retro-1970s", label: "Retro 1970s", hero: "centred", heading: "DM Serif Display", body: "DM Sans", headingWeight: "400", h1Size: "60px", shape: "arch", cardRadius: "20px", buttonRadius: "999px", sectionPadding: "60px 0", headerDark: false, contentWidth: "1060px", treatment: "duotone", rationale: "Retro 1970s: display serif, arch shapes, warm duotone imagery." },
  { id: "high-contrast-dark", label: "High-contrast dark", hero: "full-bleed", heading: "Space Grotesk", body: "Inter", headingWeight: "700", h1Size: "60px", letterSpacing: "-0.02em", shape: "sharp", cardRadius: "10px", buttonRadius: "8px", sectionPadding: "64px 0", headerDark: true, contentWidth: "1180px", treatment: "full-bleed-photo", rationale: "High-contrast dark: full-bleed photo hero, dark header, sharp type." },
  { id: "photo-led", label: "Photo-led", hero: "full-bleed", heading: "Archivo", body: "Inter", headingWeight: "800", h1Size: "58px", shape: "soft", cardRadius: "16px", buttonRadius: "999px", sectionPadding: "56px 0", headerDark: true, contentWidth: "1200px", treatment: "full-bleed-photo", rationale: "Photo-led: the photography carries the page, type stays bold and brief." },
  { id: "illustration-led", label: "Illustration-led", hero: "split", heading: "Baloo 2", body: "Nunito Sans", headingWeight: "700", h1Size: "52px", shape: "pill", cardRadius: "24px", buttonRadius: "999px", sectionPadding: "56px 0", headerDark: false, contentWidth: "1100px", treatment: "collage", rationale: "Illustration-led: playful display type, pill shapes, collage imagery direction." },
];

export const DESIGN_PALETTES: Record<string, DesignPlan["palette"]> = {
  "navy and amber": { brand: "#14264C", accent: "#D97706", paper: "#FFFFFF", ink: "#14213D" },
  "forest and cream": { brand: "#1E4634", accent: "#B7791F", paper: "#FAF6EC", ink: "#1E2B23" },
  "charcoal and lime": { brand: "#23272E", accent: "#84CC16", paper: "#FFFFFF", ink: "#1B1E24" },
  "terracotta and sand": { brand: "#A44A2A", accent: "#2E6E5E", paper: "#F7EFE3", ink: "#33241B" },
  "black and white with red": { brand: "#111111", accent: "#D92323", paper: "#FFFFFF", ink: "#111111" },
  "teal and coral": { brand: "#0E6E6E", accent: "#E4572E", paper: "#F4FBFB", ink: "#12333A" },
  "plum and blush": { brand: "#5C2E4D", accent: "#C2437B", paper: "#FDF4F7", ink: "#33222B" },
  "cobalt and white": { brand: "#1D4ED8", accent: "#0E7490", paper: "#FFFFFF", ink: "#172554" },
  "olive and mustard": { brand: "#4D5B2F", accent: "#CA8A04", paper: "#F8F7EC", ink: "#2B2F1E" },
  "slate and sky": { brand: "#334155", accent: "#0284C7", paper: "#F8FAFC", ink: "#1E293B" },
  "red and gold": { brand: "#B91C1C", accent: "#C98A2D", paper: "#FFF9F0", ink: "#2B1D16" },
};


/** UK design training priors (Zain's 5,000-row UK dataset,
 * 4,500 train / 500 held-out; section F1 0.404 -> 0.784).
 * Page-type section sequences learned from the data, mapped
 * onto Kelik section keys (hero/form/cta/contact are structural
 * and always present; story -> why, process -> steps,
 * area -> areas, pricing -> services). Wired into page-focus
 * ordering below; style padding showed no gain in training
 * (MAE 13.57 -> 13.74px) so it is deliberately NOT applied. */
export const UK_DESIGN_PRIORS: Record<string, SectionKey[]> = {
  "home page": ["steps", "areas"],
  "services page": ["services", "areas", "steps"],
  "contact page": ["faq", "steps"],
  "about page": ["why", "services", "steps"],
  "booking page": ["steps", "areas"],
  "pricing page": ["services", "steps", "faq"],
};
export function ukPriorSectionOrder(pageFocus: string, fallback: SectionKey[]): SectionKey[] {
  const prior = UK_DESIGN_PRIORS[pageFocus];
  if (!prior) return [...fallback];
  return [...prior, ...fallback.filter((k) => !prior.includes(k))];
}

/** Page focus -> section order, composition and emphasis lead. */
export const DESIGN_PAGE_FOCUS: Record<string, { order: SectionKey[]; composition: string; emphasis: string }> = {
  "home page": { order: ORDER_OFFER, composition: "offer-first", emphasis: "hero offer and primary call to action" },
  "booking or enquiry flow": { order: ["steps", "services", "faq", "why", "reviews", "areas", "counters"], composition: "steps-first", emphasis: "booking/enquiry steps with no dead ends" },
  "pricing page": { order: ["services", "faq", "why", "reviews", "steps", "areas", "counters"], composition: "offer-first", emphasis: "prices and what is included, plainly" },
  "services page": { order: ORDER_OFFER, composition: "offer-first", emphasis: "each service explained with its price" },
  "admin dashboard": { order: ["counters", "services", "steps", "why", "reviews", "faq", "areas"], composition: "proof-first", emphasis: "key numbers first, dense but scannable" },
  "customer portal": { order: ["steps", "faq", "services", "why", "reviews", "areas", "counters"], composition: "steps-first", emphasis: "account tasks and help routes" },
  "mobile app home screen": { order: ["services", "counters", "steps", "why", "reviews", "faq", "areas"], composition: "offer-first", emphasis: "thumb-first actions, one job per screen" },
  "checkout and payment screen": { order: ["steps", "faq", "why", "services", "reviews", "areas", "counters"], composition: "steps-first", emphasis: "order summary, secure payment, no surprises" },
  "onboarding flow": { order: ["steps", "why", "faq", "services", "reviews", "areas", "counters"], composition: "steps-first", emphasis: "one question at a time, progress always visible" },
  "contact page": { order: ["areas", "faq", "services", "why", "reviews", "steps", "counters"], composition: "trust-first", emphasis: "phone, email, address and hours in one tap" },
  "about page": { order: ORDER_TRUST, composition: "trust-first", emphasis: "the story and the people behind the business" },
  "booking page": { order: ["steps", "services", "faq", "why", "reviews", "areas", "counters"], composition: "steps-first", emphasis: "booking steps with no dead ends" },
};

export interface DesignDirection {
  style?: DesignStyleDirection;
  paletteName?: string;
  palette?: DesignPlan["palette"];
  pageFocus?: string;
}

/** Parse an explicit design idea ("Gym: home page, bold brutalist
 * style, black and white with red palette") from brief fields or
 * the user's own request words. Exact named phrases only. */
export function parseDesignDirection(brief: Brief): DesignDirection {
  const text = [
    brief.design?.style ?? "", brief.design?.palette ?? "", brief.design?.pageFocus ?? "",
    brief.request ?? "", brief.description ?? "", brief.tagline ?? "",
  ].join(" ").toLowerCase();
  const style = DESIGN_STYLES.find((st) =>
    text.includes(`${st.label.toLowerCase()} style`) || text.includes(st.id.replace(/-/g, " ")));
  const paletteName = Object.keys(DESIGN_PALETTES).find((name) => text.includes(name))
    // Colour lists in any order/language mix: "black white aur
    // red colours" is the black/white/red palette (Zain PC
    // 2026-12-17 — exact-phrase-only parsing dropped it).
    ?? (/\bblack\b[^.;]*\bwhite\b[^.;]*\bred\b/.test(text) || text.includes("black and red")
      ? "black and white with red" : undefined)
    ?? (/\bnavy\b[^.;]*\bamber\b/.test(text) ? "navy and amber" : undefined)
    ?? (/\bcharcoal\b[^.;]*\blime\b/.test(text) ? "charcoal and lime" : undefined)
    ?? (/\bteal\b[^.;]*\bcoral\b/.test(text) ? "teal and coral" : undefined)
    ?? (/\b(laal|lal|red)\b[^.;]*\b(sunahra|sunahri|golden|gold)\b/.test(text)
      || /\b(sunahra|sunahri|golden|gold)\b[^.;]*\b(laal|lal|red)\b/.test(text) ? "red and gold" : undefined)
    ?? (/\b(neela|neeli|blue)\b[^.;]*\b(narangi|orange)\b/.test(text) ? "navy and amber" : undefined);
  // Page focus is a singular design lead ("home page, bold
  // style"). A page LIST ("Home, Classes, Trainers, Pricing
  // aur Contact pages hon") is not a focus — plural "pages"
  // must never substring-match "contact page".
  const pageFocus = Object.keys(DESIGN_PAGE_FOCUS)
    .sort((a, b) => b.length - a.length)
    .find((name) => new RegExp(`\\b${name.replace(/ /g, "\\s+")}(?!s\\b)`).test(text));
  return {
    ...(style ? { style } : {}),
    ...(paletteName ? { paletteName, palette: { ...(DESIGN_PALETTES[paletteName] as DesignPlan["palette"]) } } : {}),
    ...(pageFocus ? { pageFocus } : {}),
  };
}

function applyDesignDirection(plan: DesignPlan, brief: Brief): DesignPlan {
  const dir = parseDesignDirection(brief);
  if (!dir.style && !dir.palette && !dir.pageFocus) return plan;
  const next: DesignPlan = {
    ...plan,
    palette: dir.palette ? { ...dir.palette } : plan.palette,
    typography: dir.style ? {
      heading: dir.style.heading, body: dir.style.body,
      headingWeight: dir.style.headingWeight, h1Size: dir.style.h1Size,
      ...(dir.style.letterSpacing ? { letterSpacing: dir.style.letterSpacing } : {}),
      ...(dir.style.headingTransform ? { headingTransform: dir.style.headingTransform } : {}),
    } : plan.typography,
    layout: dir.style ? {
      ...plan.layout, hero: dir.style.hero, shape: dir.style.shape,
      cardRadius: dir.style.cardRadius, buttonRadius: dir.style.buttonRadius,
      sectionPadding: dir.style.sectionPadding, headerDark: dir.style.headerDark,
      contentWidth: dir.style.contentWidth,
    } : { ...plan.layout },
    imagery: dir.style ? { ...plan.imagery, treatment: dir.style.treatment } : plan.imagery,
    ...(dir.style ? { requestedStyle: dir.style.id } : {}),
    ...(dir.paletteName ? { requestedPalette: dir.paletteName } : {}),
    ...(dir.pageFocus ? { pageFocus: dir.pageFocus } : {}),
    rationale: [...plan.rationale],
    signals: [...plan.signals],
    emphasis: [...plan.emphasis],
  };
  if (dir.style) {
    next.layoutArchetype = `${plan.archetype}-${dir.style.id}`;
    next.layoutArchetypeLabel = dir.style.label;
    next.rationale.push(`You asked for ${dir.style.label} style — ${dir.style.rationale}`);
    next.signals.push(`"${dir.style.label} style" requested`);
  }
  if (dir.paletteName) {
    next.rationale.push(`You asked for the ${dir.paletteName} palette — applied exactly (owner brand colours, if supplied, still win).`);
    next.signals.push(`"${dir.paletteName} palette" requested`);
  }
  if (dir.pageFocus) {
    const focus = DESIGN_PAGE_FOCUS[dir.pageFocus] as { order: SectionKey[]; composition: string; emphasis: string };
    next.layout.sectionOrder = ukPriorSectionOrder(dir.pageFocus, focus.order);
    next.layout.composition = focus.composition;
    next.emphasis = [focus.emphasis, ...next.emphasis.filter((e) => e !== focus.emphasis)];
    next.rationale.push(`Page focus "${dir.pageFocus}": sections lead with ${focus.emphasis}. Section order follows the UK design training prior for a ${dir.pageFocus}.`);
    next.signals.push(`"${dir.pageFocus}" requested`);
  }
  return next;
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
    // Longer, more specific phrases ("dog grooming") outrank a
    // generic word ("salon") so the right industry wins.
    score += hits.reduce((sum, h) => sum + 2 + Math.max(0, h.trim().split(/\s+/).length - 1), 0);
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
  const industryId = best !== null && bestScore >= 2 ? best.id : "generic-business";
  const { variant, matchedSignals } = selectLayoutVariant(industryId, brief);
  for (const s of matchedSignals.slice(0, 3)) signals.push(`"${s}" → ${variant.label} layout`);
  const fromVariant = (p: Omit<DesignPlan, "layoutArchetype" | "layoutArchetypeLabel" | "palette" | "typography" | "layout" | "imagery">): DesignPlan => ({
    ...p,
    layoutArchetype: variant.id,
    layoutArchetypeLabel: variant.label,
    palette: { ...variant.palette },
    typography: { ...variant.typography },
    layout: {
      hero: variant.hero, sectionOrder: [...variant.sectionOrder],
      composition: variant.composition, shape: variant.shape,
      cardRadius: variant.cardRadius, buttonRadius: variant.buttonRadius,
      sectionPadding: variant.sectionPadding, headerDark: variant.headerDark,
      contentWidth: variant.contentWidth,
    },
    imagery: { ...variant.imagery, subjects: [...variant.imagery.subjects] },
  });
  if (best !== null && bestScore >= 2) {
    rationale.push(best.rationale);
    rationale.push(`Layout archetype "${variant.label}" (${variant.id}): ${variant.rationale}`);
    plan = fromVariant({
      archetype: best.id,
      audience: best.audience,
      tone: best.tone,
      emphasis: [...best.emphasis],
      rationale, signals, genericScore: 0, iterations: 0,
    });
  } else {
    signals.push("no strong industry signal in the brief");
    rationale.push("Industry was not clear from the brief, so the design is derived from the business name and tone instead of one default template — add services/description to the brief for a sharper match.");
    rationale.push(`Layout archetype "${variant.label}" (${variant.id}): ${variant.rationale}`);
    plan = fromVariant({
      archetype: "generic-business",
      audience: "Local customers comparing who to trust",
      tone: "friendly",
      emphasis: ["services and prices", "trust", "easy contact"],
      rationale, signals, genericScore: 0, iterations: 0,
    });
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
      // Trust/proof move up, but the archetype's own relative
      // order for the rest of the page is preserved.
      const rest = plan.layout.sectionOrder.filter((s) => s !== "why" && s !== "reviews");
      plan.layout.sectionOrder = ["why", "reviews", ...rest];
      plan.layout.composition = "trust-first";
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
    // Priors nudge emphasis only: they no longer override the
    // archetype's shape language (a sharp magazine layout stays
    // sharp even if pill buttons are common in the dataset).
  }

  // Owner brand colours win in the plan itself, not only later
  // in the generator.
  plan = applyDesignDirection(plan, brief);
  plan = applyBrandColours(plan, brief);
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
  if (!plan.layoutArchetype) score += 15; // pre-archetype template plan
  if (!plan.imagery?.direction) score += 5;
  if (plan.requestedStyle) score -= 25;
  if (plan.requestedPalette) score -= 15;
  void brief;
  return Math.max(0, Math.min(100, score));
}

/**
 * Iterate when generic: strengthen the plan (name-derived palette
 * rotation, hero change, proof-first order) and re-assess. Called
 * by generateSite; bounded and deterministic.
 */
export function refineDesign(plan: DesignPlan, brief: Brief): DesignPlan {
  if (plan.requestedStyle || plan.requestedPalette) return plan;
  let current = plan;
  for (let i = 0; i < 2 && current.genericScore >= 40; i += 1) {
    // Re-choose a whole layout archetype (next-best for this
    // brief), not just a palette swap.
    const { variant } = selectLayoutVariant(current.archetype, brief, i + 1);
    current = {
      ...current,
      layoutArchetype: variant.id,
      layoutArchetypeLabel: variant.label,
      palette: { ...variant.palette },
      typography: { ...variant.typography },
      layout: {
        hero: variant.hero, sectionOrder: [...variant.sectionOrder],
        composition: variant.composition, shape: variant.shape,
        cardRadius: variant.cardRadius, buttonRadius: variant.buttonRadius,
        sectionPadding: variant.sectionPadding, headerDark: variant.headerDark,
        contentWidth: variant.contentWidth,
      },
      imagery: { ...variant.imagery, subjects: [...variant.imagery.subjects] },
      rationale: [...current.rationale, `Design pass ${i + 2}: first plan scored generic (${current.genericScore}/100), so the "${variant.label}" layout archetype was chosen for this business instead.`],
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
    plan.archetype, plan.layoutArchetype ?? "", plan.layout.composition ?? "",
    plan.palette.brand, plan.palette.accent, plan.palette.paper, plan.palette.ink,
    plan.typography.heading, plan.typography.body, plan.typography.headingWeight,
    plan.typography.h1Size, plan.typography.headingTransform ?? "",
    plan.layout.hero, plan.layout.shape ?? "",
    plan.layout.sectionOrder.join(">"), plan.layout.cardRadius,
    plan.layout.buttonRadius, plan.layout.sectionPadding,
    String(plan.layout.headerDark), plan.layout.contentWidth,
    plan.imagery?.treatment ?? "", plan.requestedStyle ?? "",
    plan.requestedPalette ?? "", plan.pageFocus ?? "",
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
  if (a.layoutArchetype && a.layoutArchetype === b.layoutArchetype) score += 0.2;
  if (a.palette.brand === b.palette.brand) score += 0.15;
  if (a.palette.accent === b.palette.accent) score += 0.05;
  if (a.palette.paper === b.palette.paper) score += 0.05;
  if (a.typography.heading === b.typography.heading) score += 0.15;
  if (a.typography.body === b.typography.body) score += 0.05;
  if (a.layout.hero === b.layout.hero) score += 0.15;
  if (a.layout.sectionOrder.join() === b.layout.sectionOrder.join()) score += 0.05;
  if (a.layout.shape && a.layout.shape === b.layout.shape) score += 0.05;
  if (a.layout.cardRadius === b.layout.cardRadius) score += 0.05;
  if (a.imagery?.treatment && a.imagery.treatment === b.imagery?.treatment) score += 0.05;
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
/**
 * Apply a layout archetype's design system onto a plan, keeping
 * the plan's industry/audience/emphasis/reasoning.
 */
function applyVariant(plan: DesignPlan, variant: LayoutVariant): DesignPlan {
  return {
    ...plan,
    layoutArchetype: variant.id,
    layoutArchetypeLabel: variant.label,
    palette: { ...variant.palette },
    typography: { ...variant.typography },
    layout: {
      hero: variant.hero, sectionOrder: [...variant.sectionOrder],
      composition: variant.composition, shape: variant.shape,
      cardRadius: variant.cardRadius, buttonRadius: variant.buttonRadius,
      sectionPadding: variant.sectionPadding, headerDark: variant.headerDark,
      contentWidth: variant.contentWidth,
    },
    imagery: { ...variant.imagery, subjects: [...variant.imagery.subjects] },
  };
}

/**
 * Owner brand colours always win over the planned palette —
 * applied exactly, never hue-shifted. Layout, type, shape and
 * imagery still follow the chosen archetype.
 */
export function applyBrandColours(plan: DesignPlan, brief: Brief): DesignPlan {
  const brand = brief.brand;
  if (!brand?.primary && !brand?.accent && !brand?.background && !brand?.light && !brand?.ink && !brand?.text) {
    return plan;
  }
  return {
    ...plan,
    palette: {
      brand: (brand.primary ?? plan.palette.brand).toUpperCase(),
      accent: (brand.accent ?? brand.secondary ?? plan.palette.accent).toUpperCase(),
      paper: (brand.background ?? brand.light ?? plan.palette.paper).toUpperCase(),
      ink: (brand.ink ?? brand.text ?? plan.palette.ink).toUpperCase(),
    },
  };
}

/**
 * Vary a plan deterministically for THIS business, so two
 * businesses in the same industry do not receive the same design.
 * The archetype already differs per brief (see selectLayoutVariant);
 * this adds a small seed-derived hue shift so even two businesses
 * landing on the same archetype get their own palette variant —
 * without breaking the archetype's type pairing or shape language,
 * and never touching owner brand colours. attempt>0 (fingerprint
 * already issued) moves to the next-best layout archetype instead
 * of merely nudging colours.
 */
export function varyDesign(plan: DesignPlan, brief: Brief, attempt = 0): DesignPlan {
  const seed = mix32(designSeed(brief) ^ Math.imul(attempt + 1, 0x9e3779b9));
  let base = plan;
  if (attempt > 0 && !plan.requestedStyle) {
    const { variant } = selectLayoutVariant(plan.archetype, brief, attempt);
    base = applyVariant(plan, variant);
    // A requested palette pins colours, not layout: options 2-3
    // keep the owner's colours on a different layout archetype.
    if (plan.requestedPalette) base = { ...base, palette: { ...plan.palette } };
  }
  const hue = (seed % 37) - 18 + attempt * 17;
  const order = [...base.layout.sectionOrder];
  if (!base.pageFocus && (seed >>> 3) % 2 === 1) {
    // Vary the tail order only — the lead section is a deliberate
    // design decision (menu first, trust first) and stays put.
    const i = order.indexOf("faq"), j = order.indexOf("areas");
    if (i >= 0 && j >= 0) { order[i] = "areas"; order[j] = "faq"; }
  }
  // Micro-variation within the archetype (density, measure, type
  // scale) so even same-archetype businesses are not pixel-twins.
  const px = (v: string): number => Number.parseInt(v, 10) || 0;
  const width = px(base.layout.contentWidth) + (((seed >>> 9) % 5) - 2) * 20;
  const pad = px(base.layout.sectionPadding) + (((seed >>> 12) % 5) - 2) * 4;
  const h1 = px(base.typography.h1Size) + (((seed >>> 15) % 3) - 1) * 2;
  const varied: DesignPlan = {
    ...base,
    typography: { ...base.typography, h1Size: `${h1}px` },
    palette: {
      ...base.palette,
      // Owner brand colours are never shifted (applyBrandColours
      // re-applies them exactly after varying as a second guard).
      brand: brief.brand?.primary || base.requestedPalette ? base.palette.brand : shiftHue(base.palette.brand, hue),
      accent: brief.brand?.accent || brief.brand?.secondary || base.requestedPalette
        ? base.palette.accent : shiftHue(base.palette.accent, -hue),
    },
    layout: {
      ...base.layout, sectionOrder: order,
      contentWidth: `${width}px`, sectionPadding: `${pad}px 0`,
    },
    rationale: [...base.rationale,
      attempt === 0
        ? `Uniqueness: the "${base.layoutArchetypeLabel}" layout archetype and palette variant are chosen from this business's own details, so another business in the same industry does not get this exact design.`
        : `Uniqueness pass ${attempt}: that design combination was already issued, so the "${base.layoutArchetypeLabel}" layout archetype was chosen instead.`],
  };
  return applyBrandColours(varied, brief);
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
      layoutArchetype: "reference",
      layoutArchetypeLabel: "Reference match",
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

/**
 * Three distinct design options for one brief (Zain 2026-12-18:
 * "ek hi design"). Option 1 is the chosen plan; options 2-3 are
 * the next layout archetypes for the same business — different
 * hero/nav/sections, not recolours. Deterministic.
 */
export function designOptions(brief: Brief): { label: string; layoutArchetype: string; hero: HeroVariant; fingerprint: string }[] {
  const seen = new Set<string>();
  const out: { label: string; layoutArchetype: string; hero: HeroVariant; fingerprint: string }[] = [];
  const avoid: string[] = [...(brief.design?.avoidFingerprints ?? [])];
  for (let i = 0; i < 8 && out.length < 3; i += 1) {
    const plan = designForBrief({ ...brief, design: { ...brief.design, avoidFingerprints: avoid } });
    avoid.push(plan.fingerprint);
    if (seen.has(plan.layoutArchetype)) continue;
    seen.add(plan.layoutArchetype);
    out.push({ label: plan.layoutArchetypeLabel, layoutArchetype: plan.layoutArchetype, hero: plan.layout.hero, fingerprint: plan.fingerprint });
  }
  return out;
}
