/**
 * Brief Builder form model (spec 3.11): the shape the web wizard
 * submits, its mapping onto the engine Brief, plain-language
 * translations of KB diagnostics, and the brand-contrast check the
 * Look step shows live.
 *
 * The wizard, the chat/MCP route and a hand-written brief.json all
 * converge on the same Brief — this module is the form's side of
 * that contract (see docs/BRIEF.md).
 */

import { validateBrief, type Brief, type BriefDiagnostic } from "../engine/brief.js";
import { PACK_IDS } from "../engine/packs.js";
import { resolvePalette } from "../engine/generate.js";
import { contrastRatio } from "../proof.js";

export interface BriefEffects {
  particles?: boolean;
  reveal?: boolean;
  parallax?: boolean;
  gradient?: boolean;
}

export interface FormService {
  name: string;
  description?: string;
  price?: string;
  duration?: string;
}

export interface FormReview {
  author: string;
  text: string;
  rating?: number;
}

export interface FormPhotoMeta {
  /** Original filename as supplied by the browser. */
  name: string;
  alt: string;
  caption?: string;
  hero?: boolean;
}

/** What the wizard submits (photos' bytes travel separately). */
export interface BriefFormInput {
  name: string;
  type: string;
  tagline?: string;
  description?: string;
  city?: string;
  areas?: string[];
  address?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  hoursText?: string;
  services: FormService[];
  /** True when the owner chose "no prices yet". */
  noPrices?: boolean;
  photos: FormPhotoMeta[];
  reviews: FormReview[];
  brand?: { primary?: string; accent?: string; background?: string; ink?: string };
  tone?: Brief["tone"];
  effects?: BriefEffects;
  domain?: string;
  facebook?: string;
  instagram?: string;
  established?: string;
}

function clean(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v === undefined || v === "" ? undefined : v;
}

/**
 * Map wizard input onto an engine Brief. `photoSrcs[i]` is the
 * project path assigned to photos[i] by the pipeline (hero first).
 * Empty prices stay empty — prices are never invented.
 */
export function formToBrief(input: BriefFormInput, photoSrcs: string[], logoSrc?: string): Brief {
  const brief: Brief = {
    name: input.name.trim(),
    type: input.type,
  };
  brief.tagline = clean(input.tagline);
  brief.description = clean(input.description);
  const areas = (input.areas ?? []).map((a) => a.trim()).filter((a) => a !== "");
  if (clean(input.city) || areas.length > 0 || clean(input.address)) {
    brief.location = {
      city: clean(input.city),
      areas: areas.length > 0 ? areas : undefined,
      address: clean(input.address),
    };
  }
  if (clean(input.phone) || clean(input.whatsapp) || clean(input.email)) {
    brief.contact = {
      phone: clean(input.phone),
      whatsapp: clean(input.whatsapp),
      email: clean(input.email),
    };
  }
  brief.hoursText = clean(input.hoursText);
  const services = input.services
    .filter((s) => s.name.trim() !== "")
    .map((s) => ({
      name: s.name.trim(),
      description: clean(s.description),
      price: input.noPrices ? undefined : clean(s.price),
      duration: clean(s.duration),
    }));
  if (services.length > 0) brief.services = services;
  if (photoSrcs.length > 0) {
    brief.photos = photoSrcs.map((src, i) => ({
      src,
      alt: input.photos[i]?.alt.trim() || "Business photo",
      caption: clean(input.photos[i]?.caption),
    }));
  }
  const reviews = input.reviews
    .filter((r) => r.author.trim() !== "" && r.text.trim() !== "")
    .map((r) => ({ author: r.author.trim(), text: r.text.trim(), rating: r.rating }));
  if (reviews.length > 0) brief.reviews = reviews;
  const brand = input.brand ?? {};
  if (brand.primary || brand.accent || brand.background || brand.ink || logoSrc) {
    brief.brand = {
      primary: clean(brand.primary),
      accent: clean(brand.accent),
      background: clean(brand.background),
      ink: clean(brand.ink),
      logo: logoSrc,
    };
  }
  brief.tone = input.tone;
  brief.domain = clean(input.domain);
  if (clean(input.facebook) || clean(input.instagram)) {
    brief.socials = { facebook: clean(input.facebook), instagram: clean(input.instagram) };
  }
  brief.established = clean(input.established);
  return JSON.parse(JSON.stringify(brief)) as Brief;
}

/** Brief + the effects field the wizard collects (stored in brief.json). */
export function briefJsonWithEffects(brief: Brief, effects?: BriefEffects): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(brief as unknown as Record<string, unknown>) };
  const chosen: BriefEffects = {};
  if (effects?.particles) chosen.particles = true;
  if (effects?.reveal) chosen.reveal = true;
  if (effects?.parallax) chosen.parallax = true;
  if (effects?.gradient) chosen.gradient = true;
  if (Object.keys(chosen).length > 0) out.effects = chosen;
  return out;
}

/* ------------------------------------------------------------------ */
/* Plain-language diagnostics                                          */
/* ------------------------------------------------------------------ */

export interface PlainDiagnostic {
  severity: "error" | "warning";
  code: string;
  path: string;
  /** What to do, in words a business owner understands. */
  plain: string;
  /** The engine's original message, kept for agents/developers. */
  technical: string;
}

const PLAIN_BY_CODE: Record<string, (d: BriefDiagnostic) => string> = {
  KB1001: () => "Something went wrong reading your answers. Please try again.",
  KB1002: () => "One answer was not recognised and will be ignored.",
  KB1003: (d) => d.path === "name" ? "Please add your business name." : "One required answer is missing — please fill it in.",
  KB1004: () => "Please choose what kind of business this is.",
  KB1005: () => "Please check the town and areas you cover.",
  KB1006: (d) => d.path.includes("email")
    ? "That email address does not look complete — check it and try again."
    : "That phone number looks too short — please check it.",
  KB1007: () => "Add a phone number, WhatsApp or email so customers can reach you. You can also add it later.",
  KB1008: () => "Please check your services list.",
  KB1009: () => "Some services have no price yet. The site will say “Ask for a quote” — prices are never made up. Add real prices whenever you are ready.",
  KB1010: () => "Please check your photos — each one needs a short description (alt text).",
  KB1011: () => "Please check your reviews — each needs a name and the review text.",
  KB1012: () => "One of the colours is not a valid colour — pick it again from the colour picker.",
  KB1013: () => "Please check which pages you chose.",
  KB1014: () => "Please choose a tone for your site's wording.",
  KB1015: () => "Please check the enquiry-form settings.",
  KB1016: () => "That analytics ID does not look right — it starts with “G-”.",
  KB1017: () => "No website address yet — that is fine, you can add your domain later.",
  KB1018: () => "Social links must start with https:// — copy the full link from your page.",
};

export function plainDiagnostics(diagnostics: BriefDiagnostic[]): PlainDiagnostic[] {
  return diagnostics.map((d) => ({
    severity: d.severity,
    code: d.code,
    path: d.path,
    plain: (PLAIN_BY_CODE[d.code] ?? (() => d.message))(d),
    technical: d.message,
  }));
}

export interface FormValidation {
  ok: boolean;
  brief: Brief | null;
  diagnostics: PlainDiagnostic[];
}

/** Validate wizard input end-to-end (mapping + engine validation). */
export function validateForm(input: BriefFormInput, photoSrcs: string[] = [], logoSrc?: string): FormValidation {
  const brief = formToBrief(input, photoSrcs, logoSrc);
  const result = validateBrief(brief, PACK_IDS);
  return { ok: result.ok, brief: result.brief, diagnostics: plainDiagnostics(result.diagnostics) };
}

/* ------------------------------------------------------------------ */
/* Brand contrast (Look step, live)                                    */
/* ------------------------------------------------------------------ */

export interface ContrastAssessment {
  /** True when every text pair the generator emits passes WCAG AA. */
  ok: boolean;
  /** Plain-language warning, or null when colours are fine. */
  warning: string | null;
  pairs: { label: string; ratio: number | null; ok: boolean }[];
  /** The palette the generator will actually use (after any fix). */
  resolved: { brand: string; accent: string; paper: string; ink: string; onBrand: string };
}

/**
 * Assess brand colours with the engine's own palette logic: the
 * same resolvePalette the generator runs, so the warning the owner
 * sees is exactly what generation will do.
 */
export function assessContrast(brand: BriefFormInput["brand"]): ContrastAssessment {
  const brief: Brief = { name: "Preview", type: "generic-business", brand: { ...brand } };
  const todos: { id: string; severity: "needed" | "review"; message: string }[] = [];
  const palette = resolvePalette(brief, todos);
  const pairs = [
    { label: "Button text on your main colour", ratio: contrastRatio(palette.onBrand, palette.brand) },
    { label: "Body text on the page background", ratio: contrastRatio(palette.ink, palette.paper) },
    { label: "Headings on the page background", ratio: contrastRatio(palette.brand, palette.paper) },
  ].map((p) => ({ ...p, ok: (p.ratio ?? 0) >= 4.5 }));
  const adjusted = todos.some((t) => t.id === "brand-contrast");
  const failing = pairs.filter((p) => !p.ok);
  let warning: string | null = null;
  if (adjusted) {
    warning = "White text would be hard to read on your main colour, so Kelik will use a slightly darker shade for buttons. Pick a darker main colour to keep your exact shade.";
  } else if (failing.length > 0) {
    warning = `Some text may be hard to read: ${failing.map((f) => f.label.toLowerCase()).join("; ")}. Try a darker text colour or a lighter background.`;
  }
  return {
    ok: failing.length === 0,
    warning,
    pairs,
    resolved: {
      brand: palette.brand,
      accent: palette.accent,
      paper: palette.paper,
      ink: palette.ink,
      onBrand: palette.onBrand,
    },
  };
}
