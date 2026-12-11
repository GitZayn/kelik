/**
 * Engine generation (spec 3.6): brief → complete Kelik project.
 *
 * Pure and deterministic: the same brief always produces a
 * byte-identical project (no timestamps, no randomness, sorted
 * JSON). No LLM runs inside the engine — generation is the
 * industry pack's templates + rules over the brief. An AI agent's
 * job is to write a good brief and drive the loop
 * (generate → repair → qa → deploy); the compiler stays the
 * deterministic core.
 *
 * Honesty rule: prices and facts come only from the brief.
 * Missing data becomes a TODO entry and honest placeholder copy
 * ("Ask for a quote"), never an invented claim.
 */

import { contrastRatio } from "../proof.js";
import {
  slugifyName,
  stableJson,
  validateBrief,
  type Brief,
  type BriefDiagnostic,
  type PageKind,
} from "./brief.js";
import { getPack, PACK_IDS, type IndustryPack, type PackPage } from "./packs.js";

export interface EngineTodo {
  id: string;
  severity: "needed" | "review";
  message: string;
}

export interface GenerateResult {
  ok: boolean;
  /** Project-relative path → file content. Empty when ok is false. */
  files: Record<string, string>;
  todos: EngineTodo[];
  diagnostics: BriefDiagnostic[];
  pack: string | null;
  pages: PackPage[];
}

export interface Palette {
  brand: string;
  accent: string;
  paper: string;
  ink: string;
  /** Text colour that passes contrast on `brand`. */
  onBrand: string;
  muted: string;
  cardBorder: string;
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

/** Quote a string for Kelik source. */
function q(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;
}

function escXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function digits(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

/** tel: href — keep a leading + when the brief provides one. */
function telHref(phone: string): string {
  const trimmed = phone.trim();
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits(trimmed)}`;
}

/** wa.me needs a country code; a leading 0 is read as UK (44). */
function whatsappHref(whatsapp: string, todos: EngineTodo[]): string {
  let d = digits(whatsapp);
  if (d.startsWith("0")) {
    d = `44${d.slice(1)}`;
    if (!todos.some((t) => t.id === "whatsapp-country-code")) {
      todos.push({
        id: "whatsapp-country-code",
        severity: "review",
        message: `WhatsApp number "${whatsapp}" had no country code; the wa.me link assumes UK (+44). Correct contact.whatsapp in the brief if that is wrong.`,
      });
    }
  }
  return `https://wa.me/${d}`;
}

function darken(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/**
 * Resolve the palette from the brief, guaranteeing the text pairs
 * the generator emits pass WCAG AA contrast (4.5:1). A brand colour
 * that fails with white text is darkened deterministically and the
 * adjustment is reported as a TODO.
 */
export function resolvePalette(brief: Brief, todos: EngineTodo[]): Palette {
  let brand = brief.brand?.primary ?? "#0B57D0";
  const accent = brief.brand?.accent ?? "#B45309";
  const paper = brief.brand?.background ?? "#FFFFFF";
  const ink = brief.brand?.ink ?? "#14213D";

  let onBrand = "#FFFFFF";
  const whiteRatio = contrastRatio("#FFFFFF", brand) ?? 0;
  if (whiteRatio < 4.5) {
    const inkRatio = contrastRatio(ink, brand) ?? 0;
    if (inkRatio >= 4.5) {
      onBrand = ink;
    } else {
      const original = brand;
      for (let i = 0; i < 12 && (contrastRatio("#FFFFFF", brand) ?? 0) < 4.5; i += 1) {
        brand = darken(brand, 0.85);
      }
      todos.push({
        id: "brand-contrast",
        severity: "review",
        message: `Brand colour ${original} did not pass contrast with white text; generated buttons use ${brand}. Pick a darker brand.primary to keep your exact colour.`,
      });
    }
  }
  return {
    brand,
    accent,
    paper,
    ink,
    onBrand,
    muted: "#475569",
    cardBorder: "#E2E8F0",
  };
}

/** Split items into COLUMNS rows of 2–4 (the language's column range). */
export function chunkColumns<T>(items: T[], maxPerRow = 3): T[][] {
  const rows: T[][] = [];
  let rest = [...items];
  while (rest.length > maxPerRow + 1) {
    rows.push(rest.slice(0, maxPerRow));
    rest = rest.slice(maxPerRow);
  }
  if (rest.length === maxPerRow + 1) {
    rows.push(rest.slice(0, 2), rest.slice(2));
  } else if (rest.length > 0) {
    rows.push(rest);
  }
  return rows;
}

function indent(lines: string[], level: number): string[] {
  const pad = "    ".repeat(level);
  return lines.map((line) => (line === "" ? line : pad + line));
}

function block(keyword: string, arg: string | null, children: string[]): string[] {
  const head = arg === null ? keyword : `${keyword} ${q(arg)}`;
  return [head, ...indent(children, 1), "END"];
}

/**
 * Every generated section carries the shared "section" class
 * (48px vertical padding, 32px on mobile — see stylesFile), so
 * generated pages get consistent section rhythm by construction
 * instead of relying on heading margins (spec 3.9 spacing audit).
 */
function sectionBlock(children: string[]): string[] {
  return block("SECTION", null, [`CLASS "section"`, ...children]);
}

function link(text: string, url: string, extra: string[] = []): string[] {
  return block("LINK", null, [`TEXT ${q(text)}`, `URL ${q(url)}`, ...extra]);
}

function pill(text: string, url: string, background: string, color: string): string[] {
  return link(text, url, [`BACKGROUND ${q(background)}`, `COLOR ${q(color)}`, `PADDING "14px 26px"`]);
}

function metaDescription(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= 160 ? clean : `${clean.slice(0, 157).trimEnd()}...`;
}

/* ------------------------------------------------------------------ */
/* Shared fragments                                                    */
/* ------------------------------------------------------------------ */

interface Ctx {
  brief: Brief;
  pack: IndustryPack;
  palette: Palette;
  todos: EngineTodo[];
  pages: PackPage[];
  /** Photo srcs after placeholder resolution (same order as brief.photos). */
  photoSrcs: string[];
}

function pagePath(ctx: Ctx, kind: PageKind): string {
  return ctx.pages.find((p) => p.kind === kind)?.path ?? "contact.html";
}

function ctaLinks(ctx: Ctx, level: number): string[] {
  const { brief, pack, palette } = ctx;
  const lines: string[] = [];
  lines.push(...pill(pack.cta, pagePath(ctx, "contact"), palette.brand, palette.onBrand));
  if (brief.contact?.whatsapp) {
    lines.push(...pill("WhatsApp us", whatsappHref(brief.contact.whatsapp, ctx.todos), "#128C4B", "#FFFFFF"));
  }
  if (brief.contact?.phone) {
    lines.push(...pill(`Call ${brief.contact.phone}`, telHref(brief.contact.phone), palette.ink, "#FFFFFF"));
  }
  return indent(lines, level);
}

function contactSummary(ctx: Ctx): string {
  const { brief } = ctx;
  const parts: string[] = [];
  if (brief.contact?.phone) parts.push(`Call ${brief.contact.phone}`);
  if (brief.contact?.email) parts.push(`email ${brief.contact.email}`);
  if (brief.hoursText) parts.push(`open ${brief.hoursText}`);
  return parts.length > 0
    ? `${parts.join(", ")} — or send the form and we will get back to you.`
    : "Send the form and we will get back to you.";
}

function businessBlock(ctx: Ctx): string[] {
  const { brief, pack } = ctx;
  const lines = [`NAME ${q(brief.name)}`, `TYPE ${q(pack.businessType)}`];
  if (brief.contact?.phone) lines.push(`PHONE ${q(brief.contact.phone)}`);
  if (brief.contact?.email) lines.push(`EMAIL ${q(brief.contact.email)}`);
  const areas = brief.location?.areas ?? (brief.location?.city ? [brief.location.city] : []);
  if (areas.length > 0) lines.push(`AREA ${q(areas.join(", "))}`);
  if (brief.hours) lines.push(`HOURS ${q(brief.hours)}`);
  if (brief.priceRange) lines.push(`PRICE ${q(brief.priceRange)}`);
  if (brief.domain) lines.push(`URL ${q(brief.domain)}`);
  return block("BUSINESS", null, lines).map((l, i, arr) => (i === arr.length - 1 ? "END BUSINESS" : l));
}

function pageShell(ctx: Ctx, page: PackPage, title: string, description: string, body: string[]): string {
  const { brief } = ctx;
  const head = [
    `TITLE ${q(title)}`,
    `DESCRIPTION ${q(metaDescription(description))}`,
    `LANGUAGE "English"`,
    `AUTHOR ${q(brief.name)}`,
  ];
  if (brief.analytics) head.push(`ANALYTICS ${q(brief.analytics)}`);
  head.push("BADGE TRUE");
  const lines = [
    `// kelik: 3.6`,
    `// Generated by the Kelik AI Website Generation Engine from brief.json.`,
    `// Edit freely — regenerate only from an updated brief (regeneration overwrites).`,
    `PAGE ${q(`${brief.name} — ${page.label}`)}`,
    "",
    ...block("HEAD", null, head).map((l, i, arr) => (i === arr.length - 1 ? "END HEAD" : l)),
    "",
    `LAYOUT "main"`,
    "",
    ...businessBlock(ctx),
    "",
    "BODY",
    ...indent(body, 1),
    "END BODY",
    "",
    "END PAGE",
    "",
  ];
  return lines.join("\n");
}

function serviceCard(ctx: Ctx, service: NonNullable<Brief["services"]>[number]): string[] {
  const lines = [`H3 ${q(service.name)}`];
  lines.push(`P ${q(service.description ?? `Contact us for details about ${service.name.toLowerCase()}.`)}`);
  const facts: string[] = [];
  if (service.price) facts.push(service.price);
  if (service.duration) facts.push(service.duration);
  if (facts.length > 0) lines.push(`TEXT ${q(facts.join(" · "))}`);
  lines.push(...link(`Ask about ${service.name.toLowerCase()}`, pagePath(ctx, "contact")));
  return block("DIV", null, [`CLASS "card"`, ...lines]);
}

function servicesGrid(ctx: Ctx, services: NonNullable<Brief["services"]>): string[] {
  const lines: string[] = [];
  for (const row of chunkColumns(services)) {
    if (row.length === 1) {
      lines.push(...serviceCard(ctx, row[0] as (typeof services)[number]));
    } else {
      lines.push(...block("COLUMNS", null, row.flatMap((s) => serviceCard(ctx, s))));
    }
  }
  return lines;
}

function reviewsSection(ctx: Ctx): string[] {
  const reviews = ctx.brief.reviews ?? [];
  if (reviews.length === 0) return [];
  const cards = reviews.map((review) => {
    const lines = [`P ${q(`"${review.text}"`)}`];
    const attribution = review.rating
      ? `— ${review.author} · Rated ${review.rating}/5${review.source ? ` on ${review.source}` : ""}`
      : `— ${review.author}${review.source ? ` · ${review.source}` : ""}`;
    lines.push(`TEXT ${q(attribution)}`);
    return block("DIV", null, [`CLASS "review-card"`, ...lines]);
  });
  const grid: string[] = [];
  for (const row of chunkColumns(cards)) {
    if (row.length === 1) grid.push(...(row[0] as string[]));
    else grid.push(...block("COLUMNS", null, row.flat()));
  }
  return sectionBlock([`H2 "What customers say"`, ...grid]);
}

function areasSection(ctx: Ctx): string[] {
  const areas = ctx.brief.location?.areas ?? [];
  if (areas.length === 0 && !ctx.brief.location?.city) return [];
  const cityName = ctx.brief.location?.city;
  const intro = areas.length > 0
    ? `We cover ${cityName ? `${cityName} and the surrounding areas` : "the local area"}, including:`
    : `We cover ${cityName} and the surrounding areas.`;
  const lines = [`H2 "Areas we cover"`, `P ${q(intro)}`];
  if (areas.length > 0) {
    lines.push(...block("LIST", null, areas.map((a) => `ITEM ${q(a)}`)));
  }
  return sectionBlock(lines);
}

function photoBlock(ctx: Ctx, index: number, caption: boolean): string[] {
  const photo = (ctx.brief.photos ?? [])[index];
  if (!photo) return [];
  const lines = block("IMAGE", null, [
    `SOURCE ${q(ctx.photoSrcs[index] as string)}`,
    `ALT ${q(photo.alt)}`,
    `HEIGHT "360px"`,
    `RADIUS "16px"`,
  ]);
  if (caption && photo.caption) lines.push(`TEXT ${q(photo.caption)}`);
  return lines;
}

/* ------------------------------------------------------------------ */
/* Page builders                                                       */
/* ------------------------------------------------------------------ */

function homeBody(ctx: Ctx): string[] {
  const { brief, pack } = ctx;
  const lines: string[] = [];
  const eyebrow = brief.tagline ?? `${pack.label}${brief.location?.city ? ` · ${brief.location.city}` : ""}`;
  lines.push(
    ...sectionBlock([
      `P ${q(eyebrow)}`,
      `H1 ${q(pack.heroHeadline(brief))}`,
      `P ${q(pack.heroSub(brief))}`,
      ...ctaLinks(ctx, 0),
      ...photoBlock(ctx, 0, true),
    ]),
  );
  const services = brief.services ?? [];
  if (services.length > 0) {
    lines.push(
      ...sectionBlock([
        `H2 ${q(pack.servicesHeading(brief))}`,
        `P ${q(pack.servicesIntro(brief))}`,
        ...servicesGrid(ctx, services.slice(0, 3)),
        ...link(`See all ${pack.serviceNounPlural}`, pagePath(ctx, "services")),
      ]),
    );
  }
  lines.push(
    ...sectionBlock([
      `H2 ${q(pack.whyHeading(brief))}`,
      ...block("LIST", null, pack.whyItems(brief).map((item) => `ITEM ${q(item)}`)),
    ]),
  );
  lines.push(...reviewsSection(ctx));
  lines.push(...areasSection(ctx));
  lines.push(`INCLUDE "partials/cta.kelik"`);
  return lines;
}

function servicesBody(ctx: Ctx): string[] {
  const { brief, pack } = ctx;
  const lines: string[] = [
    ...sectionBlock([
      `H1 ${q(pack.servicesHeading(brief))}`,
      `P ${q(pack.servicesIntro(brief))}`,
    ]),
  ];
  const services = brief.services ?? [];
  if (services.length === 0) {
    lines.push(...sectionBlock([`P "Our ${pack.serviceNounPlural} will be listed here soon. Contact us and we will be happy to help."`]));
  } else {
    for (const service of services) {
      const inner = [`H2 ${q(service.name)}`];
      inner.push(`P ${q(service.description ?? `Contact us for details about ${service.name.toLowerCase()} — we will explain exactly what is included before you book.`)}`);
      const facts: string[] = [];
      if (service.price) facts.push(`Price: ${service.price}`);
      if (service.duration) facts.push(`Duration: ${service.duration}`);
      if (facts.length > 0) inner.push(`P ${q(facts.join(" · "))}`);
      inner.push(...pill(pack.cta, pagePath(ctx, "contact"), ctx.palette.brand, ctx.palette.onBrand));
      lines.push(...sectionBlock(inner));
    }
  }
  const photos = brief.photos ?? [];
  if (photos.length > 1) {
    const gallery: string[] = [`H2 "Gallery"`];
    for (const row of chunkColumns(photos.map((_, i) => i))) {
      if (row.length === 1) {
        gallery.push(...photoBlock(ctx, row[0] as number, true));
      } else {
        gallery.push(
          ...block(
            "COLUMNS",
            null,
            row.flatMap((i) => block("DIV", null, photoBlock(ctx, i, true))),
          ),
        );
      }
    }
    lines.push(...sectionBlock(gallery));
  }
  lines.push(`INCLUDE "partials/cta.kelik"`);
  return lines;
}

function pricesBody(ctx: Ctx): string[] {
  const { brief, pack } = ctx;
  const inner: string[] = [
    `H1 "Prices"`,
    `P ${q(`Clear pricing for our ${pack.serviceNounPlural} — the price you see is the price you pay, agreed before we start.`)}`,
  ];
  const services = brief.services ?? [];
  if (services.length === 0) {
    inner.push(`P "Prices will be listed here soon. Contact us for a quote."`);
  } else {
    const rows: string[] = [
      ...block("ROW", null, [`CELL ${q(pack.serviceNoun === "dish" ? "Item" : "Service")}`, `CELL "Price"`, `CELL "Details"`]),
    ];
    for (const service of services) {
      rows.push(
        ...block("ROW", null, [
          `CELL ${q(service.name)}`,
          `CELL ${q(service.price ?? "Ask for a quote")}`,
          `CELL ${q(service.duration ?? service.description ?? "—")}`,
        ]),
      );
    }
    inner.push(...block("TABLE", null, rows));
    inner.push(`P "Not sure which option suits you? Send the form or call us and we will talk it through — no obligation."`);
  }
  const lines: string[] = [...sectionBlock(inner)];
  lines.push(`INCLUDE "partials/cta.kelik"`);
  return lines;
}

function aboutBody(ctx: Ctx): string[] {
  const { brief, pack } = ctx;
  const inner: string[] = [`H1 ${q(`About ${brief.name}`)}`];
  for (const paragraph of pack.aboutParagraphs(brief)) {
    if (paragraph.trim() !== "") inner.push(`P ${q(paragraph)}`);
  }
  if (brief.established) inner.push(`P ${q(`Established in ${brief.established}.`)}`);
  inner.push(...photoBlock(ctx, brief.photos && brief.photos.length > 1 ? 1 : 0, true));
  const lines: string[] = [...sectionBlock(inner)];
  if (brief.hoursText) {
    lines.push(...sectionBlock([`H2 "Opening hours"`, `P ${q(brief.hoursText)}`]));
  }
  lines.push(...reviewsSection(ctx));
  lines.push(...areasSection(ctx));
  lines.push(`INCLUDE "partials/cta.kelik"`);
  return lines;
}

function formBlock(ctx: Ctx): string[] {
  const { brief, pack } = ctx;
  const props: string[] = [];
  const action = brief.form?.action;
  if (action && action !== "web3forms") {
    props.push(`ACTION ${q(action)}`);
  } else {
    props.push(`ACTION "web3forms"`);
    if (brief.form?.web3formsKey) props.push(`KEY ${q(brief.form.web3formsKey)}`);
  }
  props.push(`SUBJECT ${q(brief.form?.subject ?? `New enquiry — ${brief.name} website`)}`);
  props.push(`SUCCESS "Thank you! Your message has been received. We will reply soon."`);
  const fields: string[] = [
    ...block("INPUT", null, [`TYPE "TEXT"`, `NAME "Full Name"`, `PLACEHOLDER "Your name"`, "REQUIRED TRUE"]),
    ...block("INPUT", null, [`TYPE "TEL"`, `NAME "Phone"`, `PLACEHOLDER "Your phone number"`, "REQUIRED TRUE"]),
    ...block("INPUT", null, [`TYPE "EMAIL"`, `NAME "Email"`, `PLACEHOLDER "you@example.co.uk"`]),
  ];
  for (const extra of pack.extraFields) {
    const inner = [`TYPE ${q(extra.type)}`, `NAME ${q(extra.name)}`, `PLACEHOLDER ${q(extra.placeholder)}`];
    if (extra.required) inner.push("REQUIRED TRUE");
    fields.push(...block("INPUT", null, inner));
  }
  fields.push(
    ...block("INPUT", null, [`TYPE "TEXTAREA"`, `NAME "Message"`, `PLACEHOLDER "How can we help?"`]),
  );
  fields.push(
    ...block("BUTTON", null, [`TEXT ${q(pack.cta)}`, `ACTION "SUBMIT_FORM"`, `PADDING "14px 26px"`]),
  );
  return block("FORM", pack.formTitle, [...props, ...fields]);
}

function contactBody(ctx: Ctx): string[] {
  const { brief, pack } = ctx;
  const lines: string[] = [
    ...sectionBlock([
      `H1 ${q(pack.cta)}`,
      `P ${q(contactSummary(ctx))}`,
      ...formBlock(ctx),
    ]),
  ];
  const details: string[] = [`H2 "Contact details"`];
  if (brief.contact?.phone) {
    details.push(`P ${q(`Phone: ${brief.contact.phone}`)}`);
    details.push(...pill(`Call ${brief.contact.phone}`, telHref(brief.contact.phone), ctx.palette.ink, "#FFFFFF"));
  }
  if (brief.contact?.whatsapp) {
    details.push(...pill("Message on WhatsApp", whatsappHref(brief.contact.whatsapp, ctx.todos), "#128C4B", "#FFFFFF"));
  }
  if (brief.contact?.email) {
    details.push(`P ${q(`Email: ${brief.contact.email}`)}`);
    details.push(...link(brief.contact.email, `mailto:${brief.contact.email}`));
  }
  if (brief.location?.address) details.push(`P ${q(brief.location.address)}`);
  if (brief.hoursText) details.push(`P ${q(`Opening hours: ${brief.hoursText}`)}`);
  if (brief.socials?.facebook) details.push(...link("Facebook", brief.socials.facebook));
  if (brief.socials?.instagram) details.push(...link("Instagram", brief.socials.instagram));
  lines.push(...sectionBlock(details));
  lines.push(...areasSection(ctx));
  return lines;
}

function pageTitle(ctx: Ctx, page: PackPage): string {
  const { brief, pack } = ctx;
  const citySuffix = brief.location?.city ? ` in ${brief.location.city}` : "";
  switch (page.kind) {
    case "home":
      return pack.homeTitle(brief);
    case "services":
      return `${pack.servicesHeading(brief)}${citySuffix} | ${brief.name}`;
    case "prices":
      return `Prices | ${brief.name}`;
    case "about":
      return `About | ${brief.name}`;
    case "contact":
      return `Contact | ${brief.name}`;
  }
}

function pageDescription(ctx: Ctx, page: PackPage): string {
  const { brief, pack } = ctx;
  switch (page.kind) {
    case "home":
      return pack.homeDescription(brief);
    case "services":
      return pack.servicesIntro(brief);
    case "prices":
      return `Prices for ${pack.serviceNounPlural} at ${brief.name}. Clear pricing, agreed before you book.`;
    case "about":
      return `About ${brief.name}${brief.location?.city ? ` in ${brief.location.city}` : ""} — who we are and how we work.`;
    case "contact":
      return `Contact ${brief.name}: ${contactSummary(ctx)}`;
  }
}

function pageBody(ctx: Ctx, page: PackPage): string[] {
  switch (page.kind) {
    case "home":
      return homeBody(ctx);
    case "services":
      return servicesBody(ctx);
    case "prices":
      return pricesBody(ctx);
    case "about":
      return aboutBody(ctx);
    case "contact":
      return contactBody(ctx);
  }
}

/* ------------------------------------------------------------------ */
/* Layout, styles, partials                                            */
/* ------------------------------------------------------------------ */

function layoutFile(ctx: Ctx): string {
  const { brief, palette } = ctx;
  const headerChildren: string[] = [
    ...link(brief.name, "index.html", [`SIZE "20px"`, `WEIGHT "800"`, `COLOR "#FFFFFF"`]),
    ...block("NAV", null, ['ARIA "Primary"', "PAGES"]),
  ];
  if (brief.contact?.phone) {
    headerChildren.push(...pill(`Call ${brief.contact.phone}`, telHref(brief.contact.phone), palette.brand, palette.onBrand));
  }
  const footerCols: string[] = [
    ...block("DIV", null, [
      `H3 ${q(brief.name)}`,
      `P ${q(brief.tagline ?? ctx.pack.heroSub(brief).slice(0, 140))}`,
    ]),
    ...block("DIV", null, [`H3 "Pages"`, ...block("NAV", null, ['ARIA "Footer"', "PAGES"])]),
  ];
  const contactCol: string[] = [`H3 "Contact"`];
  if (brief.contact?.phone) contactCol.push(`P ${q(brief.contact.phone)}`);
  if (brief.contact?.email) contactCol.push(`P ${q(brief.contact.email)}`);
  if (brief.hoursText) contactCol.push(`P ${q(brief.hoursText)}`);
  contactCol.push(...link("Send an enquiry", pagePath(ctx, "contact")));
  footerCols.push(...block("DIV", null, contactCol));

  const callbar: string[] = [];
  if (brief.contact?.phone) {
    callbar.push(...link(`Call ${brief.contact.phone}`, telHref(brief.contact.phone), [`BACKGROUND ${q(palette.brand)}`, `COLOR ${q(palette.onBrand)}`]));
  }
  if (brief.contact?.whatsapp) {
    callbar.push(...link("WhatsApp", whatsappHref(brief.contact.whatsapp, ctx.todos), [`BACKGROUND "#128C4B"`, `COLOR "#FFFFFF"`]));
  }
  callbar.push(...link("Enquire", pagePath(ctx, "contact"), [`BACKGROUND ${q(palette.ink)}`, `COLOR "#FFFFFF"`]));

  const lines = [
    `// kelik: 3.6`,
    `// Shared layout generated by the Kelik engine: header, footer and`,
    `// mobile call bar live here once; pages supply the SLOT content.`,
    `LAYOUT "main"`,
    "",
    ...block("HEAD", null, [`LANGUAGE "English"`, `AUTHOR ${q(brief.name)}`]).map((l, i, arr) => (i === arr.length - 1 ? "END HEAD" : l)),
    "",
    ...block("STYLE", null, [
      `BACKGROUND TOKEN "paper"`,
      `COLOR TOKEN "ink"`,
      `FONT "Arial"`,
      `SIZE "17px"`,
      `LINEHEIGHT "1.6"`,
      `WIDTH "1100px"`,
      // Flow spacing (spec 3.9 spacing audit): generated pages
      // never rely on UA heading/paragraph margins.
      `SPACING "16px"`,
      ...block("BUTTON", null, [`BACKGROUND TOKEN "brand"`, `COLOR ${q(palette.onBrand)}`, `RADIUS "10px"`]),
      ...block("LINK", null, [`COLOR TOKEN "brand"`]),
      ...block("HEADER", null, [`BACKGROUND TOKEN "ink"`, `COLOR "#FFFFFF"`, `STICKY "true"`]),
      ...block("H1", null, [`SIZE "42px"`, `WEIGHT "800"`, `LINEHEIGHT "1.15"`]),
      ...block("H2", null, [`SIZE "30px"`, `WEIGHT "800"`, `LINEHEIGHT "1.25"`]),
      ...block("FOOTER", null, [`BACKGROUND TOKEN "ink"`, `COLOR "#FFFFFF"`, `PADDING "48px 0 32px"`]),
    ]).map((l, i, arr) => (i === arr.length - 1 ? "END STYLE" : l)),
    "",
    "BODY",
    ...indent(block("HEADER", null, headerChildren), 1),
    ...indent(block("MAIN", null, [`SLOT "content"`]), 1),
    ...indent(
      block("FOOTER", null, [
        ...block("COLUMNS", null, footerCols),
        `P ${q(`Copyright ${brief.name}. All rights reserved.`)}`,
        // No "Website built with Kelik." line (spec 3.10.1): the
        // proof badge (BADGE TRUE) is the single credit treatment.
      ]),
      1,
    ),
    ...(callbar.length >= 2 ? indent(block("CALLBAR", null, callbar), 1) : []),
    "END BODY",
    "",
    "END LAYOUT",
    "",
  ];
  return lines.join("\n");
}

function stylesFile(ctx: Ctx): string {
  const { palette } = ctx;
  const lines = [
    `// kelik: 3.6`,
    `// Project class library generated by the Kelik engine.`,
    ...block("STYLES", null, [
      // Section rhythm (spec 3.9 spacing audit): every generated
      // section breathes 48px top/bottom (32px on mobile).
      ...block("CLASS", "section", [
        `PADDING "48px 0"`,
        ...block("MOBILE", null, [`PADDING "32px 0"`]),
      ]),
      ...block("CLASS", "card", [
        `BACKGROUND "#FFFFFF"`,
        `BORDER ${q(`1px solid ${palette.cardBorder}`)}`,
        `RADIUS "16px"`,
        `PADDING "24px"`,
        `SHADOW "soft"`,
        ...block("HOVER", null, [`LIFT "2px"`]),
        ...block("MOBILE", null, [`PADDING "18px"`]),
      ]),
      `CLASS "review-card" EXTENDS "card"`,
      `    BACKGROUND "#F7FAFC"`,
      "END",
      ...block("CLASS", "cta-band", [
        `BACKGROUND TOKEN "brand"`,
        `COLOR ${q(palette.onBrand)}`,
        `RADIUS "16px"`,
        `PADDING "32px"`,
        `ALIGN "center"`,
        ...block("MOBILE", null, [`PADDING "22px"`]),
      ]),
    ]).map((l, i, arr) => (i === arr.length - 1 ? "END STYLES" : l)),
    "",
  ];
  return lines.join("\n");
}

function ctaPartial(ctx: Ctx): string {
  const { brief, pack, palette } = ctx;
  const lines = sectionBlock([
    ...block("DIV", null, [
      `CLASS "cta-band"`,
      `H2 ${q(pack.cta)}`,
      `P ${q(contactSummary(ctx))}`,
      ...pill(pack.cta, pagePath(ctx, "contact"), "#FFFFFF", palette.ink),
      ...(brief.contact?.whatsapp
        ? pill("WhatsApp us", whatsappHref(brief.contact.whatsapp, ctx.todos), "#128C4B", "#FFFFFF")
        : []),
    ]),
  ]);
  return `${lines.join("\n")}\n`;
}

/* ------------------------------------------------------------------ */
/* Assets, SEO files, TODO report                                      */
/* ------------------------------------------------------------------ */

function placeholderSvg(ctx: Ctx, alt: string): string {
  const { brief, palette } = ctx;
  const initials = brief.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
  const label = alt.length > 60 ? `${alt.slice(0, 57)}...` : alt;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">`,
    `  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`,
    `    <stop offset="0" stop-color="${palette.brand}"/><stop offset="1" stop-color="${palette.ink}"/>`,
    `  </linearGradient></defs>`,
    `  <rect width="1200" height="800" fill="url(#g)"/>`,
    `  <text x="600" y="390" font-family="Arial, sans-serif" font-size="180" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${escXml(initials)}</text>`,
    `  <text x="600" y="470" font-family="Arial, sans-serif" font-size="34" fill="#FFFFFF" text-anchor="middle">${escXml(label)}</text>`,
    `  <text x="600" y="740" font-family="Arial, sans-serif" font-size="24" fill="#FFFFFF" opacity="0.75" text-anchor="middle">Placeholder image — replace with a real photo</text>`,
    `</svg>`,
    ``,
  ].join("\n");
}

function resolvePhotos(ctx: Ctx, files: Record<string, string>): void {
  const photos = ctx.brief.photos ?? [];
  ctx.photoSrcs = photos.map((photo, i) => {
    if (photo.src.startsWith("https://")) return photo.src;
    const local = photo.src.replace(/^\//, "");
    if (local.toLowerCase().endsWith(".svg")) {
      files[local] = placeholderSvg(ctx, photo.alt);
      ctx.todos.push({
        id: `photo-placeholder-${i + 1}`,
        severity: "needed",
        message: `Photo "${local}" is a generated placeholder. Replace it with a real photo of the business (keep the same file name or update brief.json).`,
      });
      return local;
    }
    const svgPath = local.replace(/\.[^.]+$/, ".svg");
    files[svgPath] = placeholderSvg(ctx, photo.alt);
    ctx.todos.push({
      id: `photo-placeholder-${i + 1}`,
      severity: "needed",
      message: `Photo "${local}" was replaced by placeholder "${svgPath}". Add the real photo file and update brief.json photos[${i}].src.`,
    });
    return svgPath;
  });
}

function sitemapXml(ctx: Ctx): string {
  const origin = ctx.brief.domain ?? "https://example.com";
  const urls = ctx.pages.map((p) => `  <url><loc>${origin}/${p.path}</loc></url>`);
  return [`<?xml version="1.0" encoding="UTF-8"?>`, `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`, ...urls, `</urlset>`, ``].join("\n");
}

function robotsTxt(ctx: Ctx): string {
  const origin = ctx.brief.domain ?? "https://example.com";
  return [`User-agent: *`, `Allow: /`, ``, `Sitemap: ${origin}/sitemap.xml`, ``].join("\n");
}

function todoReport(ctx: Ctx): string {
  const lines = [
    `# ${ctx.brief.name} — generated site TODOs`,
    ``,
    `Generated by the Kelik AI Website Generation Engine from brief.json.`,
    `The engine never invents prices or facts: everything below needs the`,
    `business owner's input or review before the site goes live.`,
    ``,
  ];
  const sorted = [...ctx.todos].sort((a, b) => a.id.localeCompare(b.id));
  if (sorted.length === 0) {
    lines.push(`No outstanding TODOs. Review the copy once, then deploy.`);
  }
  for (const todo of sorted) {
    lines.push(`- [ ] (${todo.severity}) ${todo.message}`);
  }
  lines.push(``, `## Always review`, ``, `- [ ] Read every page's copy for accuracy — template wording is a starting point, not a claim.`, `- [ ] Send a test enquiry through the contact form and confirm it arrives.`, ``);
  return lines.join("\n");
}

function collectTodos(ctx: Ctx): void {
  const { brief } = ctx;
  const add = (id: string, severity: EngineTodo["severity"], message: string): void => {
    if (!ctx.todos.some((t) => t.id === id)) ctx.todos.push({ id, severity, message });
  };
  for (const service of brief.services ?? []) {
    if (!service.price) {
      add(`price-${slugifyName(service.name)}`, "needed", `Add a real price for "${service.name}" in brief.json (services[].price). The prices page currently says "Ask for a quote".`);
    }
    if (!service.description) {
      add(`service-copy-${slugifyName(service.name)}`, "review", `Add a one-line description for "${service.name}" in brief.json (services[].description).`);
    }
  }
  if (!brief.services || brief.services.length === 0) {
    add("services-missing", "needed", "Add the real services (with prices) to brief.json — services and prices pages are placeholders without them.");
  }
  if (!brief.photos || brief.photos.length === 0) {
    add("photos-missing", "needed", "Add real photos to brief.json (photos[].src + alt). Pages currently have no imagery.");
  }
  if (!brief.reviews || brief.reviews.length === 0) {
    add("reviews-missing", "review", "Add real customer reviews to brief.json (reviews[]) — never invent testimonials.");
  }
  if (!brief.contact?.phone && !brief.contact?.whatsapp && !brief.contact?.email) {
    add("contact-missing", "needed", "Add a phone, WhatsApp number or email to brief.json (contact) — visitors currently have no direct contact route.");
  }
  if (!brief.form?.web3formsKey && (!brief.form?.action || brief.form.action === "web3forms")) {
    add("form-key", "needed", "Create a free Web3Forms access key at web3forms.com and set brief.json form.web3formsKey (or set form.action to your own https endpoint). Until then the form cannot deliver enquiries.");
  }
  if (!brief.domain) {
    add("domain-missing", "needed", "Set brief.json domain to the site's real origin so sitemap.xml and robots.txt point at the right place.");
  }
  if (!brief.hours && !brief.hoursText) {
    add("hours-missing", "review", "Add opening hours to brief.json (hours + hoursText) so visitors and Google know when you are open.");
  }
  if (!brief.analytics) {
    add("analytics-missing", "review", "Add a GA4 measurement ID to brief.json (analytics) if you want visitor statistics.");
  }
  if (!brief.location?.areas && !brief.location?.city) {
    add("areas-missing", "review", "Add the areas you cover to brief.json (location.city / location.areas) for local search visibility.");
  }
}

/* ------------------------------------------------------------------ */
/* generateSite                                                        */
/* ------------------------------------------------------------------ */

/**
 * Generate a complete Kelik project from a brief. Pure: returns the
 * file map; use writeProjectFiles (engine/project-io) or the CLI to
 * put it on disk. Invalid briefs return ok:false with diagnostics.
 */
export function generateSite(input: unknown): GenerateResult {
  const validation = validateBrief(input, PACK_IDS);
  if (!validation.ok || validation.brief === null) {
    return { ok: false, files: {}, todos: [], diagnostics: validation.diagnostics, pack: null, pages: [] };
  }
  const brief = validation.brief;
  const pack = getPack(brief.type) as IndustryPack;
  const wanted = brief.pages ? new Set(brief.pages) : null;
  const pages = pack.pages.filter((p) => wanted === null || wanted.has(p.kind));

  const todos: EngineTodo[] = [];
  const palette = resolvePalette(brief, todos);
  const ctx: Ctx = { brief, pack, palette, todos, pages, photoSrcs: [] };

  const files: Record<string, string> = {};
  resolvePhotos(ctx, files);
  collectTodos(ctx);

  const kelikJson: Record<string, unknown> = {
    name: slugifyName(brief.name),
    entry: "index.kelik",
    outDir: "dist",
    target: "html",
    layouts: { main: "layouts/main.kelik" },
    tokens: {
      brand: palette.brand,
      accent: palette.accent,
      paper: palette.paper,
      ink: palette.ink,
    },
    styles: "styles.kelik",
    pages: pages.map((p) => ({ file: p.file, path: p.path, label: p.label })),
  };
  if (brief.form?.web3formsKey) {
    kelikJson.forms = { web3formsKey: brief.form.web3formsKey };
  }
  files["kelik.json"] = stableJson(kelikJson);
  files["brief.json"] = stableJson(brief);
  files["layouts/main.kelik"] = layoutFile(ctx);
  files["styles.kelik"] = stylesFile(ctx);
  files["partials/cta.kelik"] = ctaPartial(ctx);
  for (const page of pages) {
    files[page.file] = pageShell(ctx, page, pageTitle(ctx, page), pageDescription(ctx, page), pageBody(ctx, page));
  }
  files["sitemap.xml"] = sitemapXml(ctx);
  files["robots.txt"] = robotsTxt(ctx);
  files["TODO.md"] = todoReport(ctx);

  // Deterministic file order for byte-identical project listings.
  const ordered: Record<string, string> = {};
  for (const key of Object.keys(files).sort()) ordered[key] = files[key] as string;

  return {
    ok: true,
    files: ordered,
    todos: [...todos].sort((a, b) => a.id.localeCompare(b.id)),
    diagnostics: validation.diagnostics,
    pack: pack.id,
    pages,
  };
}
