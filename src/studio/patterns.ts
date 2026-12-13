/**
 * Kelik Studio — Sections & patterns library (shared, browser-safe).
 *
 * A pattern is a reusable section: a plain Kelik body fragment
 * with a name, category and description. Owners save any section
 * from a page into the library, then insert it on any page;
 * starter packs (hero, pricing, FAQ, call to action, features,
 * testimonials) ship built in. Inserting a pattern copies it —
 * later edits to the copy never touch the library entry (for
 * edit-once-updates-everywhere, see synced-blocks.ts).
 *
 * The library lives in kelik.json under `siteTools.patterns`
 * (editor Studio) and in the hosted Studio project state — the
 * same JSON shape in both, so a library moves between them.
 */

import { parseBodyFragment } from "../parser.js";
import { copySection, insertSnippet } from "../builder/studio-core.js";
import { dedentFragment } from "./source-blocks.js";

export type PatternCategory =
  | "hero" | "pricing" | "faq" | "cta" | "features" | "testimonials" | "contact" | "custom";

export const PATTERN_CATEGORIES: { id: PatternCategory; label: string }[] = [
  { id: "hero", label: "Hero" },
  { id: "pricing", label: "Pricing" },
  { id: "faq", label: "FAQ" },
  { id: "cta", label: "Call to action" },
  { id: "features", label: "Features" },
  { id: "testimonials", label: "Testimonials" },
  { id: "contact", label: "Contact" },
  { id: "custom", label: "My sections" },
];

export interface SavedPattern {
  id: string;
  name: string;
  category: PatternCategory;
  description: string;
  /** Kelik body fragment (one or more sections). */
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface StarterPattern extends Omit<SavedPattern, "createdAt" | "updatedAt"> {
  starter: true;
}

function starter(
  id: string,
  name: string,
  category: PatternCategory,
  description: string,
  lines: string[],
): StarterPattern {
  return { id, name, category, description, source: `${lines.join("\n")}\n`, starter: true };
}

/** Built-in starter packs. Every one compiles clean on any page
 * (the test suite inserts each into a page and compiles). */
export const STARTER_PATTERNS: StarterPattern[] = [
  starter("starter-hero-centred", "Hero — centred", "hero", "Headline, supporting line and two buttons on a colour band.", [
    "SECTION",
    '    BACKGROUND "#0B3D66"',
    '    COLOR "#FFFFFF"',
    '    PADDING "80px 24px"',
    '    ALIGN "center"',
    '    TEXT "Welcome"',
    '    H1 "Your headline here"',
    '    P "One clear sentence about what you offer and who it is for."',
    "    LINK",
    '        TEXT "Get started"',
    '        URL "contact.html"',
    '        BACKGROUND "#F59E0B"',
    '        COLOR "#1A1A1A"',
    '        PADDING "14px 28px"',
    "    END",
    "END",
  ]),
  starter("starter-hero-light", "Hero — light", "hero", "Quiet light hero with a trust line under the button.", [
    "SECTION",
    '    BACKGROUND "#F5F8FC"',
    '    PADDING "72px 24px"',
    '    ALIGN "center"',
    '    H1 "Clear, honest help — without the runaround"',
    '    P "Tell visitors the outcome they get, then make the next step obvious."',
    "    LINK",
    '        TEXT "Book a free chat"',
    '        URL "contact.html"',
    '        BACKGROUND "#0B3D66"',
    '        COLOR "#FFFFFF"',
    '        PADDING "14px 28px"',
    "    END",
    '    TEXT "No obligation · Reply within one working day"',
    "END",
  ]),
  starter("starter-pricing-cards", "Pricing — three cards", "pricing", "Three price cards with feature lists and a highlighted middle plan.", [
    "SECTION",
    '    PADDING "64px 24px"',
    '    H2 "Prices"',
    '    P "Clear pricing, agreed before we start. No hidden extras."',
    "    COLUMNS",
    "        DIV",
    '            BACKGROUND "#FFFFFF"',
    '            BORDER "1px solid #D9E2EC"',
    '            RADIUS "16px"',
    '            PADDING "28px"',
    '            H3 "Starter"',
    '            TEXT "£50"',
    "            LIST",
    '                ITEM "First feature"',
    '                ITEM "Second feature"',
    '                ITEM "Email support"',
    "            END",
    "            LINK",
    '                TEXT "Choose Starter"',
    '                URL "contact.html"',
    "            END",
    "        END",
    "        DIV",
    '            BACKGROUND "#0B3D66"',
    '            COLOR "#FFFFFF"',
    '            RADIUS "16px"',
    '            PADDING "28px"',
    '            TEXT "Most popular"',
    '            H3 "Standard"',
    '            TEXT "£100"',
    "            LIST",
    '                ITEM "Everything in Starter"',
    '                ITEM "Priority booking"',
    '                ITEM "Phone support"',
    "            END",
    "            LINK",
    '                TEXT "Choose Standard"',
    '                URL "contact.html"',
    '                BACKGROUND "#F59E0B"',
    '                COLOR "#1A1A1A"',
    '                PADDING "12px 22px"',
    "            END",
    "        END",
    "        DIV",
    '            BACKGROUND "#FFFFFF"',
    '            BORDER "1px solid #D9E2EC"',
    '            RADIUS "16px"',
    '            PADDING "28px"',
    '            H3 "Premium"',
    '            TEXT "£200"',
    "            LIST",
    '                ITEM "Everything in Standard"',
    '                ITEM "Same-week start"',
    '                ITEM "Dedicated contact"',
    "            END",
    "            LINK",
    '                TEXT "Choose Premium"',
    '                URL "contact.html"',
    "            END",
    "        END",
    "    END",
    "END",
  ]),
  starter("starter-pricing-simple", "Pricing — simple list", "pricing", "A short price list for services sold by the hour or visit.", [
    "SECTION",
    '    PADDING "56px 24px"',
    '    H2 "Price list"',
    "    LIST",
    '        ITEM "Standard service — £50"',
    '        ITEM "Extended service — £80"',
    '        ITEM "First visit — free"',
    "    END",
    '    P "Every price is agreed before we start. If the job changes, we tell you first."',
    "END",
  ]),
  starter("starter-faq-accordion", "FAQ — accordion", "faq", "Collapsible questions and answers.", [
    "SECTION",
    '    PADDING "64px 24px"',
    '    H2 "Common questions"',
    "    ACCORDION",
    '        ITEM "How do I book?"',
    '            P "Send the enquiry form or call us, and we will agree a time that suits you."',
    "        END",
    '        ITEM "How much does it cost?"',
    '            P "Prices are listed on this page and agreed before we start — no hidden extras."',
    "        END",
    '        ITEM "Which areas do you cover?"',
    '            P "We cover the local area and nearby towns. Ask us about your postcode."',
    "        END",
    '        ITEM "What if I need to cancel?"',
    '            P "Tell us as early as you can and we will rebook you free of charge."',
    "        END",
    "    END",
    "END",
  ]),
  starter("starter-faq-open", "FAQ — open list", "faq", "Questions and answers shown in full, good for search.", [
    "SECTION",
    '    BACKGROUND "#F5F8FC"',
    '    PADDING "64px 24px"',
    '    H2 "Questions, answered"',
    '    H3 "How quickly can you start?"',
    '    P "Most jobs start within a week. Urgent work — call us and we will do our best."',
    '    H3 "Do you guarantee your work?"',
    '    P "Yes. If something is not right, we come back and put it right free."',
    '    H3 "How do I pay?"',
    '    P "Card, bank transfer or cash — whichever suits you. Payment is due when the work is done."',
    "END",
  ]),
  starter("starter-cta-band", "Call to action — band", "cta", "A colour band with one clear next step.", [
    "SECTION",
    '    BACKGROUND "#0B3D66"',
    '    COLOR "#FFFFFF"',
    '    PADDING "56px 24px"',
    '    ALIGN "center"',
    '    H2 "Ready when you are"',
    '    P "Tell us what you need and we will reply within one working day."',
    "    LINK",
    '        TEXT "Send an enquiry"',
    '        URL "contact.html"',
    '        BACKGROUND "#F59E0B"',
    '        COLOR "#1A1A1A"',
    '        PADDING "14px 28px"',
    "    END",
    "END",
  ]),
  starter("starter-cta-card", "Call to action — card", "cta", "A bordered card with phone and enquiry options.", [
    "SECTION",
    '    PADDING "48px 24px"',
    "    DIV",
    '        BACKGROUND "#FFFFFF"',
    '        BORDER "1px solid #D9E2EC"',
    '        RADIUS "16px"',
    '        PADDING "32px"',
    '        ALIGN "center"',
    '        H2 "Talk to a real person"',
    '        P "Call us, or send the form and we will call you back."',
    "        LINK",
    '            TEXT "Contact us"',
    '            URL "contact.html"',
    '            BACKGROUND "#0B3D66"',
    '            COLOR "#FFFFFF"',
    '            PADDING "12px 24px"',
    "        END",
    "    END",
    "END",
  ]),
  starter("starter-features-grid", "Features — three cards", "features", "Three reasons to choose you, in cards.", [
    "SECTION",
    '    PADDING "64px 24px"',
    '    H2 "Why choose us"',
    '    P "A short line about what makes the difference."',
    "    COLUMNS",
    "        DIV",
    '            BACKGROUND "#F5F8FC"',
    '            RADIUS "16px"',
    '            PADDING "24px"',
    '            H3 "Fast response"',
    '            P "We reply quickly and keep you updated at every step."',
    "        END",
    "        DIV",
    '            BACKGROUND "#F5F8FC"',
    '            RADIUS "16px"',
    '            PADDING "24px"',
    '            H3 "Clear pricing"',
    '            P "The price we quote is the price you pay — no surprises."',
    "        END",
    "        DIV",
    '            BACKGROUND "#F5F8FC"',
    '            RADIUS "16px"',
    '            PADDING "24px"',
    '            H3 "Local and trusted"',
    '            P "Real reviews from real customers in your area."',
    "        END",
    "    END",
    "END",
  ]),
  starter("starter-testimonials", "Testimonials — three quotes", "testimonials", "Three customer quotes in cards.", [
    "SECTION",
    '    BACKGROUND "#F5F8FC"',
    '    PADDING "64px 24px"',
    '    H2 "What customers say"',
    "    COLUMNS",
    "        DIV",
    '            BACKGROUND "#FFFFFF"',
    '            RADIUS "16px"',
    '            PADDING "24px"',
    '            P "\\"Brilliant from start to finish — clear, calm and professional.\\""',
    '            TEXT "— Customer one"',
    "        END",
    "        DIV",
    '            BACKGROUND "#FFFFFF"',
    '            RADIUS "16px"',
    '            PADDING "24px"',
    '            P "\\"Booked on Monday and everything was sorted by Friday.\\""',
    '            TEXT "— Customer two"',
    "        END",
    "        DIV",
    '            BACKGROUND "#FFFFFF"',
    '            RADIUS "16px"',
    '            PADDING "24px"',
    '            P "\\"Honest pricing and no pressure. I would recommend them to anyone.\\""',
    '            TEXT "— Customer three"',
    "        END",
    "    END",
    "END",
  ]),
];

/** Validate a pattern fragment. Returns plain-language problems. */
export function validatePatternSource(source: string): string[] {
  const problems: string[] = [];
  if (source.trim() === "") return ["The section is empty."];
  if (/^\s*(PAGE|LAYOUT|HEAD|BODY|STYLE|STYLES|COMPONENT)\b/m.test(source)) {
    problems.push("A saved section holds page content only — not a whole page, head, style or component declaration.");
  }
  if (/^\s*INCLUDE\b/m.test(source)) {
    problems.push("This section pulls in another file (INCLUDE), so it cannot travel to other pages as a saved section.");
  }
  if (/^\s*USE\s+"/m.test(source)) {
    problems.push("This section uses a synced block. Save it as a synced block instead, so it stays connected.");
  }
  const { children, diagnostics } = parseBodyFragment(source);
  const error = diagnostics.find((d) => d.severity === "error");
  if (error) problems.push(`The section does not read as Kelik: ${error.message}`);
  if (children.length === 0 && problems.length === 0) problems.push("The section is empty.");
  return problems;
}

export function patternId(name: string, taken: ReadonlySet<string>): string {
  const base =
    name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";
  let id = base;
  for (let n = 2; taken.has(id) || STARTER_PATTERNS.some((p) => p.id === id); n += 1) {
    id = `${base}-${n}`;
  }
  return id;
}

export interface SavePatternInput {
  name: string;
  category?: PatternCategory;
  description?: string;
  source: string;
  now?: string;
}

/** Save a fragment into the library. Returns the new library. */
export function savePattern(library: SavedPattern[], input: SavePatternInput): SavedPattern[] {
  const name = input.name.trim();
  if (name === "" || name.length > 80) throw new Error("Give the saved section a name (up to 80 characters).");
  const problems = validatePatternSource(input.source);
  if (problems.length > 0) throw new Error(problems[0]);
  const now = input.now ?? new Date().toISOString();
  const entry: SavedPattern = {
    id: patternId(name, new Set(library.map((p) => p.id))),
    name,
    category: input.category ?? "custom",
    description: (input.description ?? "").trim().slice(0, 240),
    source: `${dedentFragment(input.source)}\n`,
    createdAt: now,
    updatedAt: now,
  };
  return [...library, entry];
}

/** Save the section at `sectionIndex` of a page into the library. */
export function saveSectionAsPattern(
  library: SavedPattern[],
  pageSource: string,
  sectionIndex: number,
  input: Omit<SavePatternInput, "source">,
): SavedPattern[] {
  return savePattern(library, { ...input, source: copySection(pageSource, sectionIndex) });
}

export function renamePattern(library: SavedPattern[], id: string, name: string, now?: string): SavedPattern[] {
  const trimmed = name.trim();
  if (trimmed === "" || trimmed.length > 80) throw new Error("Give the saved section a name (up to 80 characters).");
  if (!library.some((p) => p.id === id)) throw new Error("That saved section was not found — reload and try again.");
  return library.map((p) => (p.id === id ? { ...p, name: trimmed, updatedAt: now ?? new Date().toISOString() } : p));
}

export function updatePatternSource(
  library: SavedPattern[],
  id: string,
  source: string,
  now?: string,
): SavedPattern[] {
  const problems = validatePatternSource(source);
  if (problems.length > 0) throw new Error(problems[0]);
  if (!library.some((p) => p.id === id)) throw new Error("That saved section was not found — reload and try again.");
  return library.map((p) =>
    p.id === id ? { ...p, source: `${dedentFragment(source)}\n`, updatedAt: now ?? new Date().toISOString() } : p,
  );
}

export function deletePattern(library: SavedPattern[], id: string): SavedPattern[] {
  return library.filter((p) => p.id !== id);
}

export function duplicatePattern(library: SavedPattern[], id: string, now?: string): SavedPattern[] {
  const found = library.find((p) => p.id === id);
  if (!found) throw new Error("That saved section was not found — reload and try again.");
  return savePattern(library, {
    name: `${found.name} copy`,
    category: found.category,
    description: found.description,
    source: found.source,
    now,
  });
}

/** Library + starters, filtered by category and/or search text. */
export function listPatterns(
  library: SavedPattern[],
  filter: { category?: PatternCategory | "all"; query?: string } = {},
): (SavedPattern | StarterPattern)[] {
  const query = (filter.query ?? "").trim().toLowerCase();
  return [...STARTER_PATTERNS, ...library].filter((p) => {
    if (filter.category && filter.category !== "all" && p.category !== filter.category) return false;
    if (query && !`${p.name} ${p.description} ${p.category}`.toLowerCase().includes(query)) return false;
    return true;
  });
}

export function findPattern(
  library: SavedPattern[],
  id: string,
): SavedPattern | StarterPattern | null {
  return STARTER_PATTERNS.find((p) => p.id === id) ?? library.find((p) => p.id === id) ?? null;
}

/** Insert a pattern (starter or saved) into a page at a section position. */
export function insertPattern(
  pageSource: string,
  library: SavedPattern[],
  id: string,
  atIndex: number,
): string {
  const pattern = findPattern(library, id);
  if (!pattern) throw new Error("That saved section was not found — reload and try again.");
  return insertSnippet(pageSource, atIndex, pattern.source);
}

/** Export the saved library as portable JSON (starters excluded). */
export function exportPatterns(library: SavedPattern[]): string {
  return `${JSON.stringify({ kelikPatterns: 1, patterns: library }, null, 2)}\n`;
}

/** Import a library export, merging with fresh ids on clashes. */
export function importPatterns(library: SavedPattern[], json: string, now?: string): SavedPattern[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("That file is not a Kelik sections export (it is not JSON).");
  }
  const rows =
    parsed !== null && typeof parsed === "object" && Array.isArray((parsed as { patterns?: unknown }).patterns)
      ? ((parsed as { patterns: unknown[] }).patterns)
      : null;
  if (rows === null) throw new Error("That file is not a Kelik sections export (no patterns list).");
  let out = library;
  for (const row of rows) {
    if (row === null || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.name !== "string" || typeof r.source !== "string") continue;
    const category = PATTERN_CATEGORIES.some((c) => c.id === r.category)
      ? (r.category as PatternCategory)
      : "custom";
    out = savePattern(out, {
      name: r.name,
      category,
      description: typeof r.description === "string" ? r.description : "",
      source: r.source,
      now,
    });
  }
  return out;
}

/** Coerce untrusted JSON (kelik.json / localStorage) into a library. */
export function parsePatternLibrary(value: unknown): SavedPattern[] {
  if (!Array.isArray(value)) return [];
  const out: SavedPattern[] = [];
  for (const row of value.slice(0, 200)) {
    if (row === null || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.name !== "string" || typeof r.source !== "string") continue;
    if (validatePatternSource(r.source).length > 0) continue;
    out.push({
      id: r.id.slice(0, 80),
      name: r.name.slice(0, 80),
      category: PATTERN_CATEGORIES.some((c) => c.id === r.category) ? (r.category as PatternCategory) : "custom",
      description: typeof r.description === "string" ? r.description.slice(0, 240) : "",
      source: r.source,
      createdAt: typeof r.createdAt === "string" ? r.createdAt : "",
      updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : "",
    });
  }
  return out;
}
