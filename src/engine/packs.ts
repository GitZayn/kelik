/**
 * Industry packs (spec 3.6): the deterministic templates the engine
 * generates from. A pack is page blueprints + section copy scaffolds
 * with slots filled from the brief.
 *
 * Honesty rule: scaffolds may only state facts the brief provides
 * (name, city, areas, services, prices, hours, contact details).
 * Generic tone lines ("Clear pricing, agreed before we start") are
 * template copy the owner reviews — the generated TODO report says
 * so. Specific claims (years of experience, ratings, pass rates)
 * are never generated.
 */

import type { Brief, PageKind } from "./brief.js";

export interface PackPage {
  kind: PageKind | string;
  title?: string;
  description?: string;
  heading?: string;
  paragraphs?: string[];
  service?: string;
  nav?: boolean;
  /** Source file, e.g. "lessons.kelik". */
  file: string;
  /** Public path, e.g. "lessons.html". */
  path: string;
  /** Navigation label. */
  label: string;
}

export interface IndustryPack {
  id: string;
  label: string;
  /** schema.org @type for the BUSINESS block. */
  businessType: string;
  pages: PackPage[];
  /** Word for the service offering, e.g. "lessons", "treatments". */
  serviceNoun: string;
  serviceNounPlural: string;
  /** Call-to-action verb phrase, e.g. "Book your first lesson". */
  cta: string;
  /** Contact form title. */
  formTitle: string;
  /** Extra form fields beyond name/phone/email/message. */
  extraFields: { name: string; type: string; placeholder: string; required?: boolean }[];
  heroHeadline(brief: Brief): string;
  heroSub(brief: Brief): string;
  servicesHeading(brief: Brief): string;
  servicesIntro(brief: Brief): string;
  whyHeading(brief: Brief): string;
  whyItems(brief: Brief): string[];
  aboutParagraphs(brief: Brief): string[];
  homeTitle(brief: Brief): string;
  homeDescription(brief: Brief): string;
}

function city(brief: Brief): string | undefined {
  return brief.location?.city;
}

function inCity(brief: Brief): string {
  const c = city(brief);
  return c ? ` in ${c}` : "";
}

function areaLine(brief: Brief): string {
  const areas = brief.location?.areas ?? [];
  const c = city(brief);
  if (areas.length > 0) {
    const base = c ? `${c} and the surrounding areas` : "the local area";
    return `We cover ${base}, including ${areas.join(", ")}.`;
  }
  return c ? `We cover ${c} and the surrounding areas.` : "";
}

function hoursLine(brief: Brief): string {
  return brief.hoursText ? ` Opening hours: ${brief.hoursText}.` : "";
}

function contactLine(brief: Brief): string {
  const phone = brief.contact?.phone;
  return phone ? `Call ${phone} or send the form and we will get back to you.` : "Send the form and we will get back to you.";
}

const drivingSchool: IndustryPack = {
  id: "driving-school",
  label: "Driving school",
  businessType: "DrivingSchool",
  pages: [
    { kind: "home", file: "index.kelik", path: "index.html", label: "Home" },
    { kind: "services", file: "lessons.kelik", path: "lessons.html", label: "Lessons" },
    { kind: "prices", file: "prices.kelik", path: "prices.html", label: "Prices" },
    { kind: "about", file: "about.kelik", path: "about.html", label: "About" },
    { kind: "contact", file: "contact.kelik", path: "contact.html", label: "Contact" },
  ],
  serviceNoun: "lesson",
  serviceNounPlural: "lessons",
  cta: "Book your first lesson",
  formTitle: "Lesson enquiry",
  extraFields: [
    { name: "Postcode", type: "TEXT", placeholder: "Your postcode", required: true },
    { name: "Lesson Type", type: "SELECT", placeholder: "Choose a lesson type", required: true },
    { name: "Preferred Date", type: "DATE", placeholder: "Preferred date" },
    { name: "Preferred Time", type: "TIME", placeholder: "Preferred time" },
    { name: "Experience", type: "TEXT", placeholder: "Complete beginner, some lessons, test soon..." },
  ],
  heroHeadline: (b) => `Learn to drive${inCity(b)} — calmly, at your pace`,
  heroSub: (b) =>
    b.description ??
    `${b.name} offers one-to-one driving lessons${inCity(b)} in a modern dual-controlled car. Lessons are built around your pace — no shouting, no rushing, no wasted hours.${hoursLine(b)}`,
  servicesHeading: () => "Driving lessons",
  servicesIntro: (b) =>
    `Every lesson is one-to-one and planned around what you need to work on next. ${areaLine(b)}`.trim(),
  whyHeading: (b) => `Why learners choose ${b.name}`,
  whyItems: (b) => {
    const items = [
      "One-to-one lessons in a dual-controlled car",
      "Door-to-door pick-up from home, work or college",
      "Mock tests on real test routes before your big day",
      "Theory test help included in every lesson package",
    ];
    if (b.location?.areas?.length) items.push(`Local pick-up across ${b.location.areas.slice(0, 4).join(", ")} and nearby`);
    return items;
  },
  aboutParagraphs: (b) => [
    `${b.name} is a driving school${inCity(b)} built around calm, patient tuition. Whether you are a complete beginner or returning to driving after a break, lessons start where you are — not where a textbook says you should be.`,
    `Your first lesson is a relaxed introduction: we cover the controls, get you moving in a quiet area, and agree a plan for the weeks ahead. ${areaLine(b)}`.trim(),
    contactLine(b),
  ],
  homeTitle: (b) => `${b.name} | Driving Lessons${inCity(b)}`,
  homeDescription: (b) =>
    `Driving lessons${inCity(b)} with ${b.name}. Calm, patient one-to-one tuition, clear prices and easy booking.`,
};

const trades: IndustryPack = {
  id: "trades",
  label: "Trades (plumber, electrician, cleaning, ...)",
  businessType: "HomeAndConstructionBusiness",
  pages: [
    { kind: "home", file: "index.kelik", path: "index.html", label: "Home" },
    { kind: "services", file: "services.kelik", path: "services.html", label: "Services" },
    { kind: "prices", file: "prices.kelik", path: "prices.html", label: "Prices" },
    { kind: "about", file: "about.kelik", path: "about.html", label: "About" },
    { kind: "contact", file: "contact.kelik", path: "contact.html", label: "Contact" },
  ],
  serviceNoun: "job",
  serviceNounPlural: "services",
  cta: "Get a free quote",
  formTitle: "Quote request",
  extraFields: [
    { name: "Postcode", type: "TEXT", placeholder: "Your postcode", required: true },
    { name: "Job Details", type: "TEXT", placeholder: "Tell us what needs doing" },
  ],
  heroHeadline: (b) => `Reliable local trades${inCity(b)}`,
  heroSub: (b) =>
    b.description ??
    `${b.name} provides dependable, tidy work${inCity(b)} with clear pricing agreed before we start. ${areaLine(b)}${hoursLine(b)}`.trim(),
  servicesHeading: () => "Our services",
  servicesIntro: (b) => `From small repairs to full jobs, every visit starts with a clear quote. ${areaLine(b)}`.trim(),
  whyHeading: (b) => `Why customers choose ${b.name}`,
  whyItems: () => [
    "Clear pricing agreed before work starts — no surprises",
    "Tidy workmanship and respect for your home",
    "Straightforward communication from quote to finish",
    "Local, reliable and easy to reach",
  ],
  aboutParagraphs: (b) => [
    `${b.name} is a local trades business${inCity(b)}. We keep things simple: turn up when we say we will, explain the options in plain language, and agree the price before any work starts.`,
    areaLine(b) || "Get in touch to check coverage for your area.",
    contactLine(b),
  ],
  homeTitle: (b) => `${b.name} | Local Trades${inCity(b)}`,
  homeDescription: (b) => `${b.name} — reliable local trades${inCity(b)}. Clear prices, tidy work and free quotes.`,
};

const restaurant: IndustryPack = {
  id: "restaurant",
  label: "Restaurant / café",
  businessType: "Restaurant",
  pages: [
    { kind: "home", file: "index.kelik", path: "index.html", label: "Home" },
    { kind: "services", file: "menu.kelik", path: "menu.html", label: "Menu" },
    { kind: "prices", file: "prices.kelik", path: "prices.html", label: "Prices" },
    { kind: "about", file: "about.kelik", path: "about.html", label: "About" },
    { kind: "contact", file: "contact.kelik", path: "contact.html", label: "Contact" },
  ],
  serviceNoun: "dish",
  serviceNounPlural: "menu",
  cta: "Book a table",
  formTitle: "Table booking",
  extraFields: [
    { name: "Date", type: "DATE", placeholder: "Booking date", required: true },
    { name: "Guests", type: "NUMBER", placeholder: "How many guests?" },
  ],
  heroHeadline: (b) => `Fresh food, warm welcome${inCity(b)}`,
  heroSub: (b) =>
    b.description ??
    `${b.name} serves fresh, flavourful food${inCity(b)} in a relaxed setting.${hoursLine(b)} Walk-ins welcome — or book ahead to be sure of a table.`,
  servicesHeading: () => "Our menu",
  servicesIntro: () => "A menu built around fresh ingredients and dishes made to order. Prices are shown exactly as served — no hidden extras.",
  whyHeading: (b) => `Why guests love ${b.name}`,
  whyItems: () => [
    "Dishes cooked fresh to order",
    "Clear menu pricing — what you see is what you pay",
    "Friendly service and a relaxed atmosphere",
    "Easy booking by phone or form",
  ],
  aboutParagraphs: (b) => [
    `${b.name} is a restaurant${inCity(b)} serving food we are proud of, at prices that make sense. The kitchen focuses on fresh ingredients, generous portions and flavours that bring people back.`,
    brief_hours_sentence(b),
    contactLine(b),
  ],
  homeTitle: (b) => `${b.name} | Restaurant${inCity(b)}`,
  homeDescription: (b) => `${b.name} — fresh food${inCity(b)}. See the menu, check prices and book a table.`,
};

function brief_hours_sentence(b: Brief): string {
  return b.hoursText
    ? `We are open ${b.hoursText}.`
    : "Check the contact page for opening hours and booking details.";
}

const salon: IndustryPack = {
  id: "salon",
  label: "Salon / beauty",
  businessType: "HealthAndBeautyBusiness",
  pages: [
    { kind: "home", file: "index.kelik", path: "index.html", label: "Home" },
    { kind: "services", file: "treatments.kelik", path: "treatments.html", label: "Treatments" },
    { kind: "prices", file: "prices.kelik", path: "prices.html", label: "Prices" },
    { kind: "about", file: "about.kelik", path: "about.html", label: "About" },
    { kind: "contact", file: "contact.kelik", path: "contact.html", label: "Contact" },
  ],
  serviceNoun: "treatment",
  serviceNounPlural: "treatments",
  cta: "Book an appointment",
  formTitle: "Appointment request",
  extraFields: [
    { name: "Treatment", type: "TEXT", placeholder: "Which treatment?" },
    { name: "Preferred Date", type: "DATE", placeholder: "Preferred date" },
  ],
  heroHeadline: (b) => `Look and feel your best${inCity(b)}`,
  heroSub: (b) =>
    b.description ??
    `${b.name} offers professional treatments${inCity(b)} in a calm, welcoming space.${hoursLine(b)} Book ahead to secure the time that suits you.`,
  servicesHeading: () => "Treatments",
  servicesIntro: () => "Every treatment starts with a short consultation so we can tailor it to you. Prices are listed clearly — no surprises at the till.",
  whyHeading: (b) => `Why clients choose ${b.name}`,
  whyItems: () => [
    "Consultation before every treatment",
    "Clear, honest pricing listed up front",
    "Clean, calm and welcoming space",
    "Easy booking by phone, WhatsApp or form",
  ],
  aboutParagraphs: (b) => [
    `${b.name} is a salon${inCity(b)} where good results and honest advice come first. We take time to understand what you want before recommending anything.`,
    brief_hours_sentence(b),
    contactLine(b),
  ],
  homeTitle: (b) => `${b.name} | Salon${inCity(b)}`,
  homeDescription: (b) => `${b.name} — professional treatments${inCity(b)}. See treatments, prices and book an appointment.`,
};

const gym: IndustryPack = {
  id: "gym",
  label: "Gym / fitness",
  businessType: "ExerciseGym",
  pages: [
    { kind: "home", file: "index.kelik", path: "index.html", label: "Home" },
    { kind: "classes", file: "classes.kelik", path: "classes.html", label: "Classes" },
    { kind: "trainers", file: "trainers.kelik", path: "trainers.html", label: "Trainers" },
    { kind: "pricing", file: "pricing.kelik", path: "pricing.html", label: "Pricing" },
    { kind: "contact", file: "contact.kelik", path: "contact.html", label: "Contact" },
  ],
  serviceNoun: "class",
  serviceNounPlural: "classes",
  cta: "Book a free trial",
  formTitle: "Free trial booking",
  extraFields: [
    { name: "Preferred Date", type: "DATE", placeholder: "Preferred date" },
    { name: "Goal", type: "TEXT", placeholder: "Your goal — strength, fitness, weight loss..." },
  ],
  heroHeadline: (b) => `Train hard${inCity(b)}. Stay strong.`,
  heroSub: (b) =>
    b.description ??
    `${b.name} is a gym${inCity(b)} with coach-led classes, personal trainers and clear membership pricing.${hoursLine(b)} Book a free trial and try it first.`,
  servicesHeading: () => "Classes and coaching",
  servicesIntro: (b) => `Classes, coaching and membership at ${b.name} — clear pricing, no hidden extras. ${areaLine(b)}`.trim(),
  whyHeading: (b) => `Why members choose ${b.name}`,
  whyItems: () => [
    "Coach-led classes for every level",
    "Personal trainers who check your technique",
    "Clear membership pricing — no hidden extras",
    "Free trial before you join",
  ],
  aboutParagraphs: (b) => [
    `${b.name} is a gym${inCity(b)} built around coaching: structured classes, trainers who know your name, and a plan that progresses week by week.`,
    areaLine(b) || "Get in touch to book a free trial and see the gym for yourself.",
    contactLine(b),
  ],
  homeTitle: (b) => `${b.name} | Gym${inCity(b)}`,
  homeDescription: (b) => `${b.name} — gym${inCity(b)} with classes, personal trainers, membership pricing and a free trial.`,
};

const genericBusiness: IndustryPack = {
  id: "generic-business",
  label: "Generic local business",
  businessType: "LocalBusiness",
  pages: [
    { kind: "home", file: "index.kelik", path: "index.html", label: "Home" },
    { kind: "services", file: "services.kelik", path: "services.html", label: "Services" },
    { kind: "prices", file: "prices.kelik", path: "prices.html", label: "Prices" },
    { kind: "about", file: "about.kelik", path: "about.html", label: "About" },
    { kind: "contact", file: "contact.kelik", path: "contact.html", label: "Contact" },
  ],
  serviceNoun: "service",
  serviceNounPlural: "services",
  cta: "Get in touch",
  formTitle: "Enquiry",
  extraFields: [{ name: "Subject", type: "TEXT", placeholder: "What is your enquiry about?" }],
  heroHeadline: (b) => `${b.name}${inCity(b)}`,
  heroSub: (b) =>
    b.description ??
    `${b.name} provides friendly, reliable service${inCity(b)} with clear pricing and straightforward communication.${hoursLine(b)}`,
  servicesHeading: () => "Our services",
  servicesIntro: (b) => `Everything we offer, with clear pricing. ${areaLine(b)}`.trim(),
  whyHeading: (b) => `Why customers choose ${b.name}`,
  whyItems: () => [
    "Clear pricing agreed up front",
    "Friendly, straightforward communication",
    "Reliable service you can plan around",
    "Easy to reach by phone, WhatsApp or form",
  ],
  aboutParagraphs: (b) => [
    `${b.name} is a local business${inCity(b)}. We focus on doing good work, communicating clearly and treating customers fairly.`,
    areaLine(b) || "Get in touch to find out how we can help.",
    contactLine(b),
  ],
  homeTitle: (b) => `${b.name}${inCity(b)}`,
  homeDescription: (b) => `${b.name}${inCity(b)} — services, prices and contact details.`,
};

export const PACKS: Record<string, IndustryPack> = {
  [drivingSchool.id]: drivingSchool,
  [trades.id]: trades,
  [restaurant.id]: restaurant,
  [salon.id]: salon,
  [gym.id]: gym,
  [genericBusiness.id]: genericBusiness,
};

export const PACK_IDS: string[] = Object.keys(PACKS).sort();

export function getPack(id: string): IndustryPack | null {
  return PACKS[id] ?? null;
}
