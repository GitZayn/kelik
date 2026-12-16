/**
 * Engine brief format (spec 3.6): the structured business brief an
 * AI agent (or a human, or Kelik Studio) hands to the Kelik AI
 * Website Generation Engine.
 *
 * A brief is plain JSON. `validateBrief` checks it deterministically
 * and returns structured diagnostics (KB codes) — the same
 * agent-friendly shape as compiler diagnostics, but addressed by
 * JSON path instead of source span. Nothing here calls an LLM:
 * the engine is templates + rules over this brief.
 *
 * Honesty rule: the generator never invents prices or facts.
 * Missing optional data becomes a TODO in the generated project,
 * never a fabricated claim.
 */
export type BriefSeverity = "error" | "warning";
export interface BriefDiagnostic {
    severity: BriefSeverity;
    /** Stable machine-readable code, e.g. "KB1003". */
    code: string;
    message: string;
    /** JSON path of the offending value, e.g. "services[1].price". */
    path: string;
    /** Suggested correction an agent can apply, when mechanical. */
    fix?: string;
}
export interface BriefService {
    name: string;
    description?: string;
    /** Display price exactly as the business states it, e.g. "£38 per hour". */
    price?: string;
    duration?: string;
}
export interface BriefPhoto {
    /** Project-relative path (e.g. "assets/hero.jpg") or an https URL. */
    src: string;
    alt: string;
    caption?: string;
    /**
     * True when the real image file travels with the project (an MCP
     * attachment from the connected agent, shipped in the ZIP): the
     * src is kept as-is, never placeholder-replaced.
     */
    attached?: boolean;
}
export interface BriefPage {
    /** Slug or known kind, e.g. "automatic-driving-lessons" or "privacy". */
    slug: string;
    label?: string;
    title?: string;
    description?: string;
    heading?: string;
    paragraphs?: string[];
    /** Service name this page is about (content pulled from services[]). */
    service?: string;
    /** Keep out of main navigation (legal pages). */
    nav?: boolean;
}
export interface BriefReview {
    author: string;
    text: string;
    rating?: number;
    source?: string;
}
export interface Brief {
    /** Business display name, e.g. "PassFirst Driving School". */
    name: string;
    /** Industry pack id: driving-school | trades | restaurant | salon | generic-business. */
    type: string;
    tagline?: string;
    description?: string;
    location?: {
        city?: string;
        areas?: string[];
        address?: string;
    };
    contact?: {
        phone?: string;
        /** Display form exactly as supplied, e.g. "0161 555 0189". */
        phoneDisplay?: string;
        whatsapp?: string;
        email?: string;
        address?: string;
    };
    services?: BriefService[];
    /** schema.org shorthand, e.g. "Mo-Sa 08:00-20:00". */
    hours?: string;
    /** Human-readable hours line, e.g. "Monday to Saturday, 8am to 8pm". */
    hoursText?: string;
    photos?: BriefPhoto[];
    reviews?: BriefReview[];
    brand?: {
        primary?: string;
        secondary?: string;
        accent?: string;
        background?: string;
        light?: string;
        ink?: string;
        text?: string;
        logo?: string;
    };
    typography?: {
        heading?: string;
        body?: string;
    };
    hero?: {
        headline?: string;
        subtext?: string;
        primaryCta?: string;
        secondaryCta?: string;
        secondaryHref?: string;
    };
    trustItems?: string[];
    whyItems?: string[];
    steps?: {
        title: string;
        text?: string;
    }[];
    pricingPlans?: {
        name: string;
        price: string;
        details?: string;
        popular?: boolean;
    }[];
    faqs?: {
        question: string;
        answer: string;
    }[];
    finalCta?: {
        headline?: string;
        text?: string;
        cta?: string;
    };
    about?: {
        heading?: string;
        paragraphs?: string[];
    };
    imagery?: boolean | {
        subjects?: string[];
    };
    /** Page kinds and/or custom pages to generate; default: pack set. */
    pages?: (string | BriefPage)[];
    tone?: "friendly" | "professional" | "premium" | "playful";
    /** Programming stack to export: html | php | python | react | next | vue | wordpress. */
    stack?: string;
    /** The user's own request words; the stack is detected from them when stack is absent. */
    request?: string;
    form?: {
        /** "web3forms" preset or an https endpoint URL. */
        action?: string;
        web3formsKey?: string;
        subject?: string;
        fields?: {
            name: string;
            type?: string;
            placeholder?: string;
            required?: boolean;
            options?: string[];
        }[];
    };
    analytics?: string;
    /** Canonical site origin for sitemap/robots, e.g. "https://example.co.uk". */
    domain?: string;
    socials?: {
        facebook?: string;
        instagram?: string;
    };
    /** Founding year, only when the business states it. */
    established?: string;
    priceRange?: string;
    /**
     * Spec 3.11 Effects: decorative motion for the generated site.
     * The engine applies particles + gradient + parallax to the hero
     * and reveal to sections when enabled. All effects honour
     * prefers-reduced-motion and stay within the particle budget.
     */
    effects?: {
        particles?: boolean | {
            count?: number;
            color?: string;
            speed?: string;
            linked?: boolean;
        };
        reveal?: boolean | {
            words?: boolean;
        };
        parallax?: boolean;
        gradient?: boolean;
    };
    /**
     * Spec 3.11 FitLab interaction pack toggles. Only brief-supplied
     * facts are used (video file, counter values) — never invented.
     */
    /**
     * Design uniqueness (spec 3.12): fingerprints of designs already
     * given to other users (fingerprint only — no private data), and
     * an explicit reference design the user asked to match.
     */
    design?: {
        /** Explicit design direction, e.g. "bold brutalist style". */
        style?: string;
        /** Explicit named palette, e.g. "navy and amber palette". */
        palette?: string;
        /** Page the design should lead with, e.g. "pricing page". */
        pageFocus?: string;
        avoidFingerprints?: string[];
        reference?: {
            fingerprint?: string;
            palette?: {
                brand?: string;
                accent?: string;
                paper?: string;
                ink?: string;
            };
            headingFont?: string;
            bodyFont?: string;
            hero?: "split" | "centred" | "dark-band";
        };
    };
    features?: {
        videoHero?: {
            src: string;
            poster?: string;
            bytes?: number;
        };
        counters?: {
            value: string;
            suffix?: string;
            label?: string;
        }[];
        peekCarousel?: boolean;
        modals?: boolean;
        autoTabs?: boolean;
        wizard?: boolean;
        stickyLocations?: boolean;
        consent?: boolean;
        backToTop?: boolean;
        steps?: boolean;
        mosaic?: boolean;
        hoverCards?: boolean;
        megaMenu?: boolean;
        videoLightbox?: boolean;
    };
}
export interface BriefValidation {
    ok: boolean;
    brief: Brief | null;
    diagnostics: BriefDiagnostic[];
}
/** Page kinds every pack can generate. */
export declare const PAGE_KINDS: readonly ["home", "services", "prices", "about", "contact"];
export type PageKind = (typeof PAGE_KINDS)[number];
export declare const TONES: readonly ["friendly", "professional", "premium", "playful"];
/**
 * Validate an unknown JSON value as an engine brief. Returns the
 * normalised brief (trimmed strings) when there are no errors;
 * warnings never block generation.
 *
 * Nothing is required (Zain, 2026-12-13: "create website required
 * nahi"): a missing/blank name defaults to "My Website" and a
 * missing/blank type to "generic-business", so `{}` is a valid
 * brief. Incomplete nested entries (a service with no name, a
 * review with no text) are dropped, not errors. Errors are only
 * for values that were actually typed wrong: a name that is not
 * text, an unknown type, a malformed email/colour/number, …
 */
export declare function validateBrief(input: unknown, knownTypes: readonly string[]): BriefValidation;
/** Deterministic JSON: object keys sorted, 2-space indent, trailing newline. */
export declare function stableJson(value: unknown): string;
/** "PassFirst Driving School" -> "passfirst-driving-school". */
export declare function slugifyName(name: string): string;
