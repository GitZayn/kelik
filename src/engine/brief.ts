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
  typography?: { heading?: string; body?: string };
  hero?: {
    headline?: string;
    subtext?: string;
    primaryCta?: string;
    secondaryCta?: string;
    secondaryHref?: string;
  };
  trustItems?: string[];
  whyItems?: string[];
  steps?: { title: string; text?: string }[];
  pricingPlans?: { name: string; price: string; details?: string; popular?: boolean }[];
  faqs?: { question: string; answer: string }[];
  finalCta?: { headline?: string; text?: string; cta?: string };
  about?: { heading?: string; paragraphs?: string[] };
  imagery?: boolean | { subjects?: string[] };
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
    fields?: { name: string; type?: string; placeholder?: string; required?: boolean; options?: string[] }[];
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
    particles?: boolean | { count?: number; color?: string; speed?: string; linked?: boolean };
    reveal?: boolean | { words?: boolean };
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
      palette?: { brand?: string; accent?: string; paper?: string; ink?: string };
      headingFont?: string;
      bodyFont?: string;
      hero?: "split" | "centred" | "dark-band";
    };
  };
  features?: {
    videoHero?: { src: string; poster?: string; bytes?: number };
    counters?: { value: string; suffix?: string; label?: string }[];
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
export const PAGE_KINDS = ["home", "services", "prices", "about", "contact"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

export const TONES = ["friendly", "professional", "premium", "playful"] as const;

const KNOWN_KEYS = new Set([
  "name", "type", "tagline", "description", "location", "contact",
  "services", "hours", "hoursText", "photos", "reviews", "brand",
  "pages", "tone", "form", "analytics", "domain", "socials",
  "typography", "hero", "trustItems", "whyItems", "steps",
  "pricingPlans", "faqs", "finalCta", "about", "imagery",
  "established", "priceRange", "effects", "features", "design", "stack", "request",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isHexColour(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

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
export function validateBrief(input: unknown, knownTypes: readonly string[]): BriefValidation {
  const diagnostics: BriefDiagnostic[] = [];
  const err = (code: string, message: string, path: string, fix?: string): void => {
    diagnostics.push({ severity: "error", code, message, path, ...(fix ? { fix } : {}) });
  };
  const warn = (code: string, message: string, path: string, fix?: string): void => {
    diagnostics.push({ severity: "warning", code, message, path, ...(fix ? { fix } : {}) });
  };

  if (!isRecord(input)) {
    err("KB1001", "Brief must be a JSON object", "");
    return { ok: false, brief: null, diagnostics };
  }

  for (const key of Object.keys(input)) {
    if (!KNOWN_KEYS.has(key)) {
      warn("KB1002", `Unknown brief field "${key}" (ignored by the generator)`, key);
    }
  }

  const str = (value: unknown, path: string): string | undefined => {
    // Fields left blank in a form ("" / whitespace / null) are
    // simply absent — never an error, nothing is required. The
    // create-website wizard sends every field, filled or not.
    // Only a typed-wrong value (not text at all) is an error.
    if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
      return undefined;
    }
    if (typeof value !== "string") {
      err("KB1003", `"${path}" should be text — please check it and try again.`, path);
      return undefined;
    }
    return value.trim();
  };

  // Phone / WhatsApp: accept text or a plain number (447482795329),
  // normalise spaces, dashes, brackets, dots, a leading + or 00.
  const phoneStr = (value: unknown, path: string, label: string): string | undefined => {
    if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return undefined;
    const raw = typeof value === "number" && Number.isFinite(value) ? String(Math.trunc(value)) : typeof value === "string" ? value.trim() : null;
    if (raw === null || /[^0-9+\s().-]/.test(raw)) {
      err("KB1006", `${label} number does not look right — please check it, for example +44 7123 456789.`, path);
      return undefined;
    }
    let cleaned = raw.replace(/[\s().-]/g, "");
    if (cleaned.startsWith("00")) cleaned = `+${cleaned.slice(2)}`;
    const digits = cleaned.replace(/[^0-9]/g, "");
    if (digits.length < 7 || digits.length > 15 || (cleaned.includes("+") && !cleaned.startsWith("+"))) {
      err("KB1006", `${label} number does not look complete — please check it, for example +44 7123 456789.`, path);
      return undefined;
    }
    return cleaned;
  };

  const name = str(input.name, "name") ?? "My Website";
  const suppliedType = str(input.type, "type");
  const type = suppliedType ?? "generic-business";
  if (suppliedType !== undefined && !knownTypes.includes(suppliedType)) {
    err(
      "KB1004",
      `Unknown industry type "${suppliedType}": expected one of ${knownTypes.join(", ")}`,
      "type",
      `Set "type" to one of: ${knownTypes.join(", ")}`,
    );
  }

  const brief: Brief = { name, type };
  brief.tagline = str(input.tagline, "tagline");
  brief.description = str(input.description, "description");
  brief.hours = str(input.hours, "hours");
  brief.hoursText = str(input.hoursText, "hoursText");
  brief.established = str(input.established, "established");
  brief.priceRange = str(input.priceRange, "priceRange");
  brief.stack = str(input.stack, "stack");
  brief.request = str(input.request, "request");

  if (input.location !== undefined && input.location !== null) {
    if (!isRecord(input.location)) {
      err("KB1005", `"location" must be an object`, "location");
    } else {
      const areas = input.location.areas;
      brief.location = {
        city: str(input.location.city, "location.city"),
        address: str(input.location.address, "location.address"),
      };
      if (areas !== undefined && areas !== null) {
        if (Array.isArray(areas) && areas.every((a) => typeof a === "string")) {
          const cleanedAreas = areas.map((a) => (a as string).trim()).filter((a) => a !== "");
          if (cleanedAreas.length > 0) brief.location.areas = cleanedAreas;
        } else {
          err("KB1005", `"location.areas" must be an array of strings`, "location.areas");
        }
      }
    }
  }

  if (input.contact !== undefined && input.contact !== null) {
    if (!isRecord(input.contact)) {
      err("KB1006", `"contact" must be an object`, "contact");
    } else {
      brief.contact = {
        phone: phoneStr(input.contact.phone, "contact.phone", "Phone"),
        phoneDisplay: typeof input.contact.phoneDisplay === "string" && input.contact.phoneDisplay.trim() !== ""
          ? input.contact.phoneDisplay.trim()
          : typeof input.contact.phone === "string" && input.contact.phone.trim() !== "" ? input.contact.phone.trim() : undefined,
        whatsapp: phoneStr(input.contact.whatsapp, "contact.whatsapp", "WhatsApp"),
        email: str(input.contact.email, "contact.email"),
        address: str(input.contact.address, "contact.address"),
      };
      if (brief.contact.email !== undefined && !isEmail(brief.contact.email)) {
        err("KB1006", `Email address does not look right — please check it, for example hello@example.co.uk.`, "contact.email");
      }
    }
  }
  const hasContact =
    brief.contact?.phone !== undefined ||
    brief.contact?.whatsapp !== undefined ||
    brief.contact?.email !== undefined;
  if (!hasContact) {
    warn("KB1007", "Brief has no contact method (phone, WhatsApp or email): the generated site will flag this as a TODO", "contact");
  }

  if (input.services !== undefined && input.services !== null) {
    if (!Array.isArray(input.services)) {
      err("KB1008", `"services" must be an array`, "services");
    } else {
      brief.services = [];
      input.services.forEach((entry, i) => {
        const path = `services[${i}]`;
        if (!isRecord(entry)) {
          err("KB1008", `"${path}" must be an object with at least a "name"`, path);
          return;
        }
        const serviceName = str(entry.name, `${path}.name`);
        if (serviceName === undefined) return; // blank entry: dropped, not an error
        const service: BriefService = { name: serviceName };
        service.description = str(entry.description, `${path}.description`);
        service.price = str(entry.price, `${path}.price`);
        service.duration = str(entry.duration, `${path}.duration`);
        if (service.price === undefined) {
          warn("KB1009", `Service "${serviceName}" has no price: the prices page will say "Ask for a quote" (prices are never invented)`, `${path}.price`);
        }
        brief.services?.push(service);
      });
    }
  }
  if (brief.services === undefined || brief.services.length === 0) {
    warn("KB1009", "Brief lists no services: services/prices pages will carry a TODO placeholder", "services");
  }

  if (input.photos !== undefined && input.photos !== null) {
    if (!Array.isArray(input.photos)) {
      err("KB1010", `"photos" must be an array`, "photos");
    } else {
      brief.photos = [];
      input.photos.forEach((entry, i) => {
        const path = `photos[${i}]`;
        if (!isRecord(entry)) {
          err("KB1010", `"${path}" must be an object with "src" and "alt"`, path);
          return;
        }
        const src = str(entry.src, `${path}.src`);
        const alt = str(entry.alt, `${path}.alt`) ?? "Photo";
        if (src === undefined) return; // blank entry: dropped, not an error
        if (!/^(https:\/\/|assets\/|images\/|\/)/.test(src)) {
          warn("KB1010", `Photo src "${src}" should be an https URL or a project path under assets/ or images/`, `${path}.src`);
        }
        brief.photos?.push({ src, alt, caption: str(entry.caption, `${path}.caption`), ...(entry.attached === true ? { attached: true } : {}) });
      });
    }
  }

  if (input.reviews !== undefined && input.reviews !== null) {
    if (!Array.isArray(input.reviews)) {
      err("KB1011", `"reviews" must be an array`, "reviews");
    } else {
      brief.reviews = [];
      input.reviews.forEach((entry, i) => {
        const path = `reviews[${i}]`;
        if (!isRecord(entry)) {
          err("KB1011", `"${path}" must be an object with "author" and "text"`, path);
          return;
        }
        const author = str(entry.author, `${path}.author`);
        const text = str(entry.text, `${path}.text`);
        if (author === undefined || text === undefined) return; // incomplete: dropped
        const review: BriefReview = { author, text };
        if (entry.rating !== undefined) {
          if (typeof entry.rating === "number" && entry.rating >= 1 && entry.rating <= 5) {
            review.rating = entry.rating;
          } else {
            err("KB1011", `"${path}.rating" must be a number from 1 to 5`, `${path}.rating`);
          }
        }
        review.source = str(entry.source, `${path}.source`);
        brief.reviews?.push(review);
      });
    }
  }

  if (input.brand !== undefined && input.brand !== null) {
    if (!isRecord(input.brand)) {
      err("KB1012", `"brand" must be an object`, "brand");
    } else {
      brief.brand = {};
      for (const field of ["primary", "secondary", "accent", "background", "light", "ink", "text"] as const) {
        const value = str(input.brand[field], `brand.${field}`);
        if (value !== undefined) {
          if (!isHexColour(value)) {
            err("KB1012", `"brand.${field}" must be a hex colour such as "#0B6E4F"`, `brand.${field}`);
          } else {
            brief.brand[field] = value.toUpperCase();
          }
        }
      }
      brief.brand.logo = str(input.brand.logo, "brand.logo");
    }
  }

  if (input.pages !== undefined && input.pages !== null) {
    if (!Array.isArray(input.pages)) {
      err("KB1013", `"pages" must be an array of page kinds or page objects`, "pages");
    } else {
      const pages: (string | BriefPage)[] = [];
      const seen = new Set<string>();
      input.pages.forEach((entry, i) => {
        const path = `pages[${i}]`;
        let page: string | BriefPage | undefined;
        if (typeof entry === "string" && entry.trim() !== "") {
          page = slugifyName(entry.trim());
        } else if (isRecord(entry)) {
          const slugRaw = str(entry.slug, `${path}.slug`) ?? str(entry.label, `${path}.label`);
          if (slugRaw !== undefined) {
            page = {
              slug: slugifyName(slugRaw),
              label: str(entry.label, `${path}.label`),
              title: str(entry.title, `${path}.title`),
              description: str(entry.description, `${path}.description`),
              heading: str(entry.heading, `${path}.heading`),
              service: str(entry.service, `${path}.service`),
              paragraphs: Array.isArray(entry.paragraphs)
                ? entry.paragraphs.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim())
                : undefined,
              ...(entry.nav === false ? { nav: false } : {}),
            };
          }
        } else if (entry !== null && entry !== "") {
          err("KB1013", `"${path}" must be a page kind string or an object with "slug"`, path);
        }
        if (page === undefined) return;
        const key = typeof page === "string" ? page : page.slug;
        if (seen.has(key)) return;
        seen.add(key);
        pages.push(page);
      });
      if (pages.length > 0) {
        if (!pages.some((p) => (typeof p === "string" ? p : p.slug) === "home")) {
          warn("KB1013", `Generated sites should include a "home" page`, "pages");
        }
        brief.pages = pages;
      }
    }
  }

  const strList = (value: unknown): string[] | undefined =>
    Array.isArray(value)
      ? value.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim())
      : undefined;
  brief.trustItems = strList(input.trustItems);
  brief.whyItems = strList(input.whyItems);
  if (isRecord(input.typography)) {
    brief.typography = { heading: str(input.typography.heading, "typography.heading"), body: str(input.typography.body, "typography.body") };
  }
  if (isRecord(input.hero)) {
    brief.hero = {
      headline: str(input.hero.headline, "hero.headline"),
      subtext: str(input.hero.subtext, "hero.subtext"),
      primaryCta: str(input.hero.primaryCta, "hero.primaryCta"),
      secondaryCta: str(input.hero.secondaryCta, "hero.secondaryCta"),
      secondaryHref: str(input.hero.secondaryHref, "hero.secondaryHref"),
    };
  }
  if (Array.isArray(input.steps)) {
    brief.steps = input.steps.flatMap((e) => {
      if (!isRecord(e)) return [];
      const title = str(e.title, "steps.title");
      return title ? [{ title, text: str(e.text, "steps.text") }] : [];
    });
  }
  if (Array.isArray(input.pricingPlans)) {
    brief.pricingPlans = input.pricingPlans.flatMap((e) => {
      if (!isRecord(e)) return [];
      const name = str(e.name, "pricingPlans.name");
      const price = str(e.price, "pricingPlans.price");
      return name && price ? [{ name, price, details: str(e.details, "pricingPlans.details"), ...(e.popular === true ? { popular: true } : {}) }] : [];
    });
  }
  if (Array.isArray(input.faqs)) {
    brief.faqs = input.faqs.flatMap((e) => {
      if (!isRecord(e)) return [];
      const question = str(e.question, "faqs.question");
      const answer = str(e.answer, "faqs.answer");
      return question && answer ? [{ question, answer }] : [];
    });
  }
  if (isRecord(input.finalCta)) {
    brief.finalCta = { headline: str(input.finalCta.headline, "finalCta.headline"), text: str(input.finalCta.text, "finalCta.text"), cta: str(input.finalCta.cta, "finalCta.cta") };
  }
  if (isRecord(input.about)) {
    brief.about = { heading: str(input.about.heading, "about.heading"), paragraphs: strList(input.about.paragraphs) };
  }
  if (input.imagery === true || input.imagery === false) brief.imagery = input.imagery;
  else if (isRecord(input.imagery)) brief.imagery = { subjects: strList(input.imagery.subjects) };

  if (input.tone !== undefined && input.tone !== null && !(typeof input.tone === "string" && input.tone.trim() === "")) {
    if (typeof input.tone === "string" && (TONES as readonly string[]).includes(input.tone)) {
      brief.tone = input.tone as Brief["tone"];
    } else {
      err("KB1014", `"tone" must be one of ${TONES.join(", ")}`, "tone");
    }
  }

  if (input.form !== undefined && input.form !== null) {
    if (!isRecord(input.form)) {
      err("KB1015", `"form" must be an object`, "form");
    } else {
      brief.form = {
        action: str(input.form.action, "form.action"),
        web3formsKey: str(input.form.web3formsKey, "form.web3formsKey"),
        subject: str(input.form.subject, "form.subject"),
        fields: Array.isArray(input.form.fields)
          ? input.form.fields.flatMap((e) => {
              if (!isRecord(e)) return [];
              const name = str(e.name, "form.fields.name");
              return name ? [{ name, type: str(e.type, "form.fields.type"), placeholder: str(e.placeholder, "form.fields.placeholder"), ...(e.required === true ? { required: true } : {}), options: strList(e.options) }] : [];
            })
          : undefined,
      };
      if (brief.form.action !== undefined && brief.form.action !== "web3forms" && !brief.form.action.startsWith("https://")) {
        err("KB1015", `"form.action" must be "web3forms" or an https endpoint URL`, "form.action");
      }
    }
  }

  brief.analytics = str(input.analytics, "analytics");
  if (brief.analytics !== undefined && !/^G-[A-Za-z0-9]+$/.test(brief.analytics)) {
    err("KB1016", `"analytics" must be a GA4 measurement ID such as "G-ABC123XYZ"`, "analytics");
  }

  brief.domain = str(input.domain, "domain");
  if (brief.domain !== undefined) {
    if (!/^https:\/\/[^\s/]+$/.test(brief.domain)) {
      err("KB1017", `"domain" must be an origin such as "https://example.co.uk" (no path)`, "domain");
    }
  } else {
    warn("KB1017", "No domain in brief: sitemap.xml will use a placeholder origin flagged as TODO", "domain");
  }

  if (input.socials !== undefined && input.socials !== null) {
    if (!isRecord(input.socials)) {
      err("KB1018", `"socials" must be an object`, "socials");
    } else {
      brief.socials = {
        facebook: str(input.socials.facebook, "socials.facebook"),
        instagram: str(input.socials.instagram, "socials.instagram"),
      };
      for (const field of ["facebook", "instagram"] as const) {
        const value = brief.socials[field];
        if (value !== undefined && !value.startsWith("https://")) {
          err("KB1018", `"socials.${field}" must be an https URL`, `socials.${field}`);
        }
      }
    }
  }

  if (input.effects !== undefined && input.effects !== null) {
    if (!isRecord(input.effects)) {
      err("KB1019", `"effects" must be an object`, "effects");
    } else {
      const effects: NonNullable<Brief["effects"]> = {};
      const rawParticles = input.effects.particles;
      if (rawParticles !== undefined) {
        if (typeof rawParticles === "boolean") {
          effects.particles = rawParticles;
        } else if (isRecord(rawParticles)) {
          const particles: { count?: number; color?: string; speed?: string; linked?: boolean } = {};
          if (rawParticles.count !== undefined) {
            if (
              typeof rawParticles.count !== "number" ||
              !Number.isInteger(rawParticles.count) ||
              rawParticles.count < 1 ||
              rawParticles.count > 160
            ) {
              err("KB1019", `"effects.particles.count" must be an integer from 1 to 160 (the particle budget)`, "effects.particles.count");
            } else {
              particles.count = rawParticles.count;
            }
          }
          const color = str(rawParticles.color, "effects.particles.color");
          if (color !== undefined) {
            if (!isHexColour(color)) {
              err("KB1019", `"effects.particles.color" must be a hex colour such as "#6E9BFF"`, "effects.particles.color");
            } else {
              particles.color = color.toUpperCase();
            }
          }
          const speed = str(rawParticles.speed, "effects.particles.speed");
          if (speed !== undefined) {
            if (!["slow", "normal", "fast"].includes(speed.toLowerCase())) {
              err("KB1019", `"effects.particles.speed" must be slow, normal or fast`, "effects.particles.speed");
            } else {
              particles.speed = speed.toLowerCase();
            }
          }
          if (rawParticles.linked !== undefined) {
            if (typeof rawParticles.linked !== "boolean") {
              err("KB1019", `"effects.particles.linked" must be true or false`, "effects.particles.linked");
            } else {
              particles.linked = rawParticles.linked;
            }
          }
          effects.particles = particles;
        } else {
          err("KB1019", `"effects.particles" must be true, false or an object`, "effects.particles");
        }
      }
      const rawReveal = input.effects.reveal;
      if (rawReveal !== undefined) {
        if (typeof rawReveal === "boolean") {
          effects.reveal = rawReveal;
        } else if (isRecord(rawReveal)) {
          if (rawReveal.words !== undefined && typeof rawReveal.words !== "boolean") {
            err("KB1019", `"effects.reveal.words" must be true or false`, "effects.reveal.words");
          } else {
            effects.reveal = { words: rawReveal.words === true };
          }
        } else {
          err("KB1019", `"effects.reveal" must be true, false or an object`, "effects.reveal");
        }
      }
      for (const field of ["parallax", "gradient"] as const) {
        const value = input.effects[field];
        if (value !== undefined) {
          if (typeof value !== "boolean") {
            err("KB1019", `"effects.${field}" must be true or false`, `effects.${field}`);
          } else {
            effects[field] = value;
          }
        }
      }
      brief.effects = effects;
    }
  }

  if (input.features !== undefined && input.features !== null) {
    if (!isRecord(input.features)) {
      err("KB1020", `"features" must be an object`, "features");
    } else {
      const features: NonNullable<Brief["features"]> = {};
      const rawVideo = input.features.videoHero;
      if (rawVideo !== undefined) {
        if (!isRecord(rawVideo)) {
          err("KB1020", `"features.videoHero" must be an object with "src"`, "features.videoHero");
        } else {
          const src = str(rawVideo.src, "features.videoHero.src");
          if (src === undefined) {
            // No video supplied: the feature is simply off.
          } else {
            features.videoHero = { src };
            features.videoHero.poster = str(rawVideo.poster, "features.videoHero.poster");
            if (rawVideo.bytes !== undefined) {
              if (typeof rawVideo.bytes !== "number" || !Number.isInteger(rawVideo.bytes) || rawVideo.bytes < 0) {
                err("KB1020", `"features.videoHero.bytes" must be a non-negative integer (declared file size)`, "features.videoHero.bytes");
              } else {
                features.videoHero.bytes = rawVideo.bytes;
                if (rawVideo.bytes > 6_000_000) {
                  warn("KB1020", `Hero video is over the 6 MB budget: compress it or shorten the loop`, "features.videoHero.bytes");
                }
              }
            }
          }
        }
      }
      const rawCounters = input.features.counters;
      if (rawCounters !== undefined) {
        if (!Array.isArray(rawCounters)) {
          err("KB1020", `"features.counters" must be an array`, "features.counters");
        } else {
          features.counters = [];
          rawCounters.forEach((raw, i) => {
            const path = `features.counters[${i}]`;
            if (!isRecord(raw)) {
              err("KB1020", `"${path}" must be an object with a numeric "value"`, path);
              return;
            }
            const value = str(raw.value, `${path}.value`);
            if (value === undefined) return; // blank counter: dropped
            if (!/^-?\d+(\.\d+)?$/.test(value.trim())) {
              err("KB1020", `"${path}.value" must be a number such as "9.7" (counter values are never invented)`, `${path}.value`);
              return;
            }
            features.counters?.push({
              value: value.trim(),
              suffix: str(raw.suffix, `${path}.suffix`),
              label: str(raw.label, `${path}.label`),
            });
          });
        }
      }
      for (const field of [
        "peekCarousel", "modals", "autoTabs", "wizard", "stickyLocations",
        "consent", "backToTop", "steps", "mosaic", "hoverCards", "megaMenu",
        "videoLightbox",
      ] as const) {
        const value = input.features[field];
        if (value !== undefined) {
          if (typeof value !== "boolean") {
            err("KB1020", `"features.${field}" must be true or false`, `features.${field}`);
          } else {
            features[field] = value;
          }
        }
      }
      brief.features = features;
    }
  }

  if (input.design !== undefined && input.design !== null) {
    if (!isRecord(input.design)) {
      err("KB1021", `"design" must be an object`, "design");
    } else {
      const design: NonNullable<Brief["design"]> = {
        style: str(input.design.style, "design.style"),
        palette: str(input.design.palette, "design.palette"),
        pageFocus: str(input.design.pageFocus, "design.pageFocus"),
      };
      if (Array.isArray(input.design.avoidFingerprints)) {
        design.avoidFingerprints = input.design.avoidFingerprints
          .filter((f): f is string => typeof f === "string" && f.trim() !== "")
          .map((f) => f.trim());
      }
      if (isRecord(input.design.reference)) {
        const ref = input.design.reference;
        const palette = isRecord(ref.palette) ? ref.palette : {};
        design.reference = {
          fingerprint: str(ref.fingerprint, "design.reference.fingerprint"),
          palette: {
            brand: str(palette.brand, "design.reference.palette.brand"),
            accent: str(palette.accent, "design.reference.palette.accent"),
            paper: str(palette.paper, "design.reference.palette.paper"),
            ink: str(palette.ink, "design.reference.palette.ink"),
          },
          headingFont: str(ref.headingFont, "design.reference.headingFont"),
          bodyFont: str(ref.bodyFont, "design.reference.bodyFont"),
          hero: ref.hero === "split" || ref.hero === "centred" || ref.hero === "dark-band" ? ref.hero : undefined,
        };
      }
      brief.design = design;
    }
  }

  // Drop undefined keys so the normalised brief serialises cleanly.
  const cleaned = JSON.parse(JSON.stringify(brief)) as Brief;
  const ok = !diagnostics.some((d) => d.severity === "error");
  return { ok, brief: ok ? cleaned : null, diagnostics };
}

/** Deterministic JSON: object keys sorted, 2-space indent, trailing newline. */
export function stableJson(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (isRecord(v)) {
      return Object.fromEntries(
        Object.keys(v).sort().map((k) => [k, sort(v[k])]),
      );
    }
    return v;
  };
  return `${JSON.stringify(sort(value), null, 2)}\n`;
}

/** "PassFirst Driving School" -> "passfirst-driving-school". */
export function slugifyName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "business"
  );
}
