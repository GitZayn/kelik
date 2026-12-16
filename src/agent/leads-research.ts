/**
 * Kelik leads research — find businesses worth contacting, prove
 * each one live, and hand the user a short list with reasons,
 * numbers and draft messages. Nothing is ever sent from here:
 * a draft becomes sendable only after the user approves that
 * exact lead, and the send itself stays a user action.
 *
 * Rules baked in (learned the hard way, do not loosen):
 * - WhatsApp numbers need POSITIVE evidence: the business's own
 *   site/socials advertise WhatsApp, or a prior confirmed chat.
 *   A mobile number alone is not evidence. A directory badge
 *   alone is provisional, never enough. A wa.me link proves
 *   nothing — it looks identical with or without WhatsApp.
 * - A website flaw is only quoted when it was seen on the LIVE
 *   site the same day. Search snippets and cached page text are
 *   unproven and never become a claim in a draft.
 * - Only MAJOR flaws qualify (broken/insecure, dead contact
 *   route, missing booking/ordering the trade needs, missing
 *   phone/prices, badly broken mobile, live placeholder/fake
 *   details). Minor or cosmetic problems skip the lead.
 * - Memory: every lead given, rejected, replied, contacted or
 *   marked do-not-contact is remembered on the user's own PC
 *   and never offered again. Dedupe by phone, domain and
 *   name+town, so the same business under a new listing still
 *   matches.
 * - Identity: the contact, the flaw and the business must be
 *   the same business. A mismatch holds the lead, no draft.
 *
 * This module is the decision core. Searching and live site
 * checks are injected (browser layer), so every gate here is
 * testable without a network.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

/* ---------------- command parsing ---------------- */

export interface LeadsRequest {
  /** Trade/niche words, e.g. "driving schools". */
  trade: string;
  /** Town/city/area words, "" when not named. */
  area: string;
  /** How many leads the user asked for (default 4, cap 10). */
  count: number;
  /** "whatsapp" = no-website businesses; "flaws" = major-flaw sites. */
  lane: "whatsapp" | "flaws" | "either";
  language: "en" | "roman-urdu";
}

const RU_MARKERS = /\b(dhundo|dhund|leads? chahiye|karobar|dukaan|website nahi|bina website|mein|ke liye|batao|karo)\b/i;

/**
 * Parse a leads ask in English or Roman Urdu. Returns null when
 * the text is not a leads-research ask.
 *  "find me 4 driving school leads in Leeds with no website"
 *  "Leeds mein driving schools ke leads dhundo, website na ho"
 *  "research cafes in York whose websites are broken"
 */
export function parseLeadsCommand(raw: string): LeadsRequest | null {
  const original = String(raw ?? "").trim().replace(/^(hey |hi |hello )?(kelik)[, ]*/i, "");
  const t = original.toLowerCase();
  // Acting on a shown lead ("approve lead 1") is not a new search.
  if (/\blead\s*(?:number\s*)?\d{1,2}\b/.test(t)
    && /\b(approve|reject|send|do not contact|replied|sent)\b/.test(t)) return null;
  const isAsk =
    /\bleads?\b/.test(t) ||
    /\b(find|research|search for)\b[^.]*\b(businesses|shops|companies|clients|customers)\b/.test(t) ||
    /\b(find|research|search for)\b[^.]*\b(websites? (are |is )?(broken|kharab)|broken websites?)\b/.test(t) ||
    /\b(dhundo|dhund do|talash karo)\b[^.]*\b(business|dukaan|karobar|clients?|leads?)\b/.test(t);
  if (!isAsk) return null;

  const countMatch = /\b(\d{1,2})\b/.exec(t);
  const count = Math.min(10, Math.max(1, countMatch ? Number(countMatch[1]) : 4));

  const lane: LeadsRequest["lane"] =
    /\b(no website|without (a )?website|bina website|website nahi|website na ho|whatsapp)\b/.test(t)
      ? "whatsapp"
      : /\b(broken|flaw|kharab|masla|problem|insecure|not working)\b/.test(t)
        ? "flaws"
        : "either";

  // Area: "in Leeds", "Leeds mein", "near York"
  let area = "";
  const areaEn = /\b(?:in|near|around)\s+([a-z][a-z' -]{1,30}?)(?:\s+(?:with|whose|that|and|for)\b|[?.!,]|$)/.exec(t);
  const areaRu = /\b([a-z][a-z' -]{1,30}?)\s+mein\b/.exec(t);
  if (areaEn) area = areaEn[1].trim();
  else if (areaRu) area = areaRu[1].replace(/^(find|research|search|leads?|dhundo)\s+/, "").trim();

  // Trade: words between the verb and the area/lane words.
  let trade = t
    .replace(/\b(find|research|search for|get me|give me|dhundo|dhund do|talash karo)\b/g, " ")
    .replace(/\b\d{1,2}\b/g, " ")
    .replace(/\bleads?\b/g, " ")
    .replace(/\b(no website|without a website|without website|bina website|website nahi hai|website na ho|whatsapp|broken websites?|whose websites? are broken)\b/g, " ");
  if (area) trade = trade.replace(new RegExp(`\\b(in|near|around)?\\s*${area.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s+mein)?\\b`), " ");
  trade = trade.replace(/\b(mein|ke|ki|ka|for|with|whose|that|please|karo|batao)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!trade) trade = "local businesses";

  return { trade, area, count, lane, language: RU_MARKERS.test(t) ? "roman-urdu" : "en" };
}

/** The visible plan Kelik states before searching. */
export function leadsPlan(req: LeadsRequest): string[] {
  const where = req.area ? ` in ${req.area}` : "";
  const laneLine =
    req.lane === "whatsapp"
      ? "Keep only businesses with no website and a WhatsApp number they advertise themselves."
      : req.lane === "flaws"
        ? "Keep only sites with a major flaw I can see live today — minor problems are skipped."
        : "Keep no-website businesses with advertised WhatsApp, and sites with a major flaw seen live.";
  return [
    `Search for ${req.trade}${where} and collect candidates.`,
    "Open each business live — check for a hidden site or booking page, and read the real page, not a search snippet.",
    laneLine,
    "Skip anyone already given, rejected, replied or marked do-not-contact — never the same lead twice.",
    `Bring you up to ${req.count} leads with number, reason and a short draft. Nothing sends without your approval.`,
  ];
}

/* ---------------- candidates and gates ---------------- */

export type WebsiteClass = "none" | "booking-or-builder" | "placeholder" | "real";
export type WhatsAppEvidence =
  | "own-site" | "own-social" | "prior-chat" // positive evidence
  | "directory-badge" // provisional only — never enough alone
  | "none";
export type MajorFlaw =
  | "broken-or-insecure" | "dead-contact-route" | "missing-booking-or-ordering"
  | "missing-phone-or-prices" | "broken-mobile" | "placeholder-or-fake-details";

export interface LeadCandidate {
  name: string;
  town?: string;
  phone?: string;
  email?: string;
  websiteUrl?: string;
  websiteClass: WebsiteClass;
  whatsappEvidence: WhatsAppEvidence;
  /** Flaws seen on the live site; empty when none/not checked. */
  flaws?: MajorFlaw[];
  /** Minor/cosmetic problems only — never qualifies a lead. */
  minorOnly?: boolean;
  /** Epoch ms of the live check; flaw claims need same-day. */
  liveCheckedAt?: number;
  /** False when contact/flaw may belong to a different business. */
  identityMatches?: boolean;
  /** Sells web design itself — competitor, always skipped. */
  isCompetitor?: boolean;
  /** One specific true detail for the draft opener. */
  detail?: string;
  sourceUrl?: string;
}

export type LeadStatus =
  | "given" | "approved" | "sent" | "rejected" | "replied" | "do-not-contact";

export interface LeadRecord {
  id: string;
  keys: string[];
  name: string;
  phone?: string;
  status: LeadStatus;
  reason: string;
  updatedAt: number;
}

export interface LeadsMemory { records: LeadRecord[] }

export const emptyLeadsMemory = (): LeadsMemory => ({ records: [] });

/** Normalise a phone to digits with country code kept simple. */
export function phoneKey(phone: string | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = `44${d.slice(1)}`; // UK national → international
  return d.length >= 10 ? `tel:${d}` : null;
}

export function domainKey(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const host = new URL(url.includes("://") ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
    return host ? `dom:${host}` : null;
  } catch { return null; }
}

const nameKey = (name: string, town?: string): string =>
  `name:${name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}|${(town ?? "").toLowerCase().trim()}`;

export function candidateKeys(c: LeadCandidate): string[] {
  return [phoneKey(c.phone), domainKey(c.websiteUrl), nameKey(c.name, c.town)]
    .filter((k): k is string => Boolean(k));
}

/** True when this business was already given/rejected/replied/etc. */
export function alreadyKnown(memory: LeadsMemory, c: LeadCandidate): LeadRecord | null {
  const keys = new Set(candidateKeys(c));
  return memory.records.find((r) => r.keys.some((k) => keys.has(k))) ?? null;
}

export type ExclusionReason =
  | "already-known" | "landline-or-non-mobile" | "whatsapp-unverified"
  | "has-website" | "no-major-flaw" | "flaw-not-live-checked-today"
  | "identity-mismatch" | "competitor" | "no-contact-route";

export interface QualifiedLead {
  candidate: LeadCandidate;
  lane: "whatsapp" | "flaws";
  reason: string;
  draft: string;
  /** Tap-to-check link only — never proof of WhatsApp. */
  waLink?: string;
}

const FLAW_WORDS: Record<MajorFlaw, string> = {
  "broken-or-insecure": "the site shows a security warning / does not load properly",
  "dead-contact-route": "the contact route on the site does not reach anyone",
  "missing-booking-or-ordering": "there is no working booking/ordering path on the site",
  "missing-phone-or-prices": "the site asks visitors to call or book but shows no phone number or prices",
  "broken-mobile": "the site is badly broken on a phone screen",
  "placeholder-or-fake-details": "the site still shows placeholder or wrong details",
};

const isUkMobile = (phone?: string): boolean => {
  const k = phoneKey(phone);
  return Boolean(k && k.startsWith("tel:447"));
};

const sameDay = (a: number, b: number): boolean => {
  const da = new Date(a), db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
};

export interface DraftOptions {
  senderName?: string;
  senderBusiness?: string;
  portfolioUrl?: string;
  /** WhatsApp drafts may carry a from-price; email drafts never do. */
  fromPrice?: string;
}

/** Short draft: one detail, one point, one link. Never long. */
export function draftMessage(lead: { candidate: LeadCandidate; lane: "whatsapp" | "flaws" }, opts: DraftOptions = {}): string {
  const c = lead.candidate;
  // Neutral by default: sender identity/link come from the
  // user's own settings, never baked into every install.
  const sign = [opts.senderName, opts.senderBusiness].filter(Boolean).join(", ");
  const link = opts.portfolioUrl ? ` ${opts.portfolioUrl}` : "";
  const tail = sign ? `\n${sign}` : "";
  const opener = c.detail ? `Hi, saw ${c.detail}.` : `Hi, I came across ${c.name}.`;
  if (lead.lane === "whatsapp") {
    const price = opts.fromPrice ? ` Websites from ${opts.fromPrice}.` : "";
    return `${opener} You don't have a website yet, so people searching online find other businesses first. I can make you a free homepage mockup, no obligation.${price}${link}${tail}`;
  }
  const flaw = c.flaws?.[0] ? FLAW_WORDS[c.flaws[0]] : "the site has a problem that stops enquiries";
  return `${opener} One thing I noticed live today: ${flaw}. Happy to show you a fixed version first, no obligation.${link}${tail}`;
}

export function waMeLink(phone: string, message: string): string | null {
  const k = phoneKey(phone);
  if (!k) return null;
  return `https://wa.me/${k.slice(4)}?text=${encodeURIComponent(message)}`;
}

/**
 * Apply every gate to one candidate. Returns the qualified lead
 * or the exact exclusion reason — counts stay honest.
 */
export function qualifyLead(
  c: LeadCandidate,
  req: LeadsRequest,
  memory: LeadsMemory,
  now: number = Date.now(),
  draftOpts: DraftOptions = {},
): { lead: QualifiedLead } | { excluded: ExclusionReason } {
  if (alreadyKnown(memory, c)) return { excluded: "already-known" };
  if (c.isCompetitor) return { excluded: "competitor" };
  if (c.identityMatches === false) return { excluded: "identity-mismatch" };

  const wantsWhatsApp = req.lane !== "flaws";
  const wantsFlaws = req.lane !== "whatsapp";

  if (wantsWhatsApp && c.websiteClass === "none") {
    if (!isUkMobile(c.phone)) return { excluded: "landline-or-non-mobile" };
    const positive = c.whatsappEvidence === "own-site" || c.whatsappEvidence === "own-social" || c.whatsappEvidence === "prior-chat";
    if (!positive) return { excluded: "whatsapp-unverified" };
    const base = { candidate: c, lane: "whatsapp" as const };
    const draft = draftMessage(base, draftOpts);
    return { lead: { ...base, reason: "No website found live; WhatsApp advertised by the business itself.", draft, waLink: waMeLink(c.phone!, draft) ?? undefined } };
  }

  if (wantsFlaws && c.websiteClass === "real") {
    if (!c.flaws?.length || c.minorOnly) return { excluded: "no-major-flaw" };
    if (!c.liveCheckedAt || !sameDay(c.liveCheckedAt, now)) return { excluded: "flaw-not-live-checked-today" };
    if (!c.email && !isUkMobile(c.phone)) return { excluded: "no-contact-route" };
    const base = { candidate: c, lane: "flaws" as const };
    return {
      lead: {
        ...base,
        reason: `Major flaw seen live today: ${c.flaws.map((f) => FLAW_WORDS[f]).join("; ")}.`,
        draft: draftMessage(base, { ...draftOpts, fromPrice: undefined }),
        waLink: c.phone && isUkMobile(c.phone) ? waMeLink(c.phone, draftMessage(base, draftOpts)) ?? undefined : undefined,
      },
    };
  }

  // Booking/builder/placeholder presence is a website presence:
  // never pitched as "no website" on WhatsApp.
  if (c.websiteClass !== "none" && req.lane === "whatsapp") return { excluded: "has-website" };
  if (c.websiteClass === "none" && req.lane === "flaws") return { excluded: "no-major-flaw" };
  return { excluded: "has-website" };
}

/* ---------------- pipeline ---------------- */

export interface LeadsDeps {
  /** Search businesses for the request (browser layer). */
  search: (req: LeadsRequest, signal?: AbortSignal) => Promise<LeadCandidate[]>;
  /** Open each candidate live and fill website/flaw/evidence facts. */
  liveCheck: (c: LeadCandidate, signal?: AbortSignal) => Promise<LeadCandidate>;
}

export interface LeadsReport {
  request: LeadsRequest;
  plan: string[];
  researched: number;
  excluded: Partial<Record<ExclusionReason, number>>;
  leads: QualifiedLead[];
  shortfall: number;
  /** True when the user stopped the run: nothing was recorded. */
  cancelled?: boolean;
}

/**
 * Plan → search → live-check each candidate → gates → short list.
 * Qualified leads are recorded as "given" so they never repeat,
 * even before the user decides on them.
 */
export async function runLeadsResearch(
  req: LeadsRequest,
  memory: LeadsMemory,
  deps: LeadsDeps,
  now: number = Date.now(),
  draftOpts: DraftOptions = {},
  signal?: AbortSignal,
): Promise<{ report: LeadsReport; memory: LeadsMemory }> {
  const cancelledReport = (researched: number, excluded: LeadsReport["excluded"]): { report: LeadsReport; memory: LeadsMemory } => ({
    // A stopped run records nothing: leads found so far are NOT
    // marked "given", so they can be offered again next time.
    report: { request: req, plan: leadsPlan(req), researched, excluded, leads: [], shortfall: req.count, cancelled: true },
    memory,
  });
  if (signal?.aborted) return cancelledReport(0, {});
  let candidates: LeadCandidate[];
  try {
    candidates = await deps.search(req, signal);
  } catch (e) {
    if (signal?.aborted) return cancelledReport(0, {});
    throw e;
  }
  if (signal?.aborted) return cancelledReport(candidates.length, {});
  const excluded: LeadsReport["excluded"] = {};
  const leads: QualifiedLead[] = [];
  let nextMemory = memory;
  const seenThisRun = new Set<string>();

  for (const raw of candidates) {
    if (leads.length >= req.count) break;
    const keys = candidateKeys(raw);
    if (keys.some((k) => seenThisRun.has(k))) {
      excluded["already-known"] = (excluded["already-known"] ?? 0) + 1;
      continue;
    }
    keys.forEach((k) => seenThisRun.add(k));
    if (signal?.aborted) return cancelledReport(candidates.length, excluded);
    let checked: LeadCandidate;
    try {
      checked = await deps.liveCheck(raw, signal);
    } catch (e) {
      if (signal?.aborted) return cancelledReport(candidates.length, excluded);
      throw e;
    }
    if (signal?.aborted) return cancelledReport(candidates.length, excluded);
    const result = qualifyLead(checked, req, nextMemory, now, draftOpts);
    if ("excluded" in result) {
      excluded[result.excluded] = (excluded[result.excluded] ?? 0) + 1;
      continue;
    }
    leads.push(result.lead);
    nextMemory = recordLead(nextMemory, result.lead, "given", now);
  }

  return {
    report: {
      request: req, plan: leadsPlan(req), researched: candidates.length,
      excluded, leads, shortfall: Math.max(0, req.count - leads.length),
    },
    memory: nextMemory,
  };
}

/* ---------------- memory + approval gate ---------------- */

export function recordLead(memory: LeadsMemory, lead: QualifiedLead, status: LeadStatus, now: number = Date.now()): LeadsMemory {
  const keys = candidateKeys(lead.candidate);
  const existing = memory.records.find((r) => r.keys.some((k) => keys.includes(k)));
  if (existing) {
    return { records: memory.records.map((r) => r === existing ? { ...r, status, reason: lead.reason, updatedAt: now } : r) };
  }
  return {
    records: [...memory.records, {
      id: randomUUID(), keys, name: lead.candidate.name,
      phone: lead.candidate.phone, status, reason: lead.reason, updatedAt: now,
    }],
  };
}

export function setLeadStatus(memory: LeadsMemory, idOrName: string, status: LeadStatus, now: number = Date.now()): LeadsMemory {
  return {
    records: memory.records.map((r) =>
      r.id === idOrName || r.name.toLowerCase() === idOrName.toLowerCase()
        ? { ...r, status, updatedAt: now } : r),
  };
}

/**
 * The approval gate: a lead is sendable ONLY when the user has
 * approved that exact lead. "given" is not approval, and this
 * module never sends — it only answers whether sending is allowed.
 */
export function canSend(memory: LeadsMemory, lead: QualifiedLead): boolean {
  const rec = alreadyKnown(memory, lead.candidate);
  return rec?.status === "approved";
}

/** PC-only JSON store, same pattern as work memory. */
export function loadLeadsMemory(path: string): LeadsMemory {
  try {
    if (!existsSync(path)) return emptyLeadsMemory();
    const parsed = JSON.parse(readFileSync(path, "utf8")) as LeadsMemory;
    return Array.isArray(parsed.records) ? parsed : emptyLeadsMemory();
  } catch { return emptyLeadsMemory(); }
}

export function saveLeadsMemory(path: string, memory: LeadsMemory): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(memory, null, 2));
  renameSync(tmp, path);
}

/* ---------------- report ---------------- */

export function formatLeadsReport(report: LeadsReport): string {
  if (report.cancelled)
    return "Leads research rok di — nothing was sent and no lead was marked given, so the same businesses can be checked again next time.";
  const lines: string[] = [];
  const ex = Object.entries(report.excluded).map(([k, v]) => `${k}: ${v}`).join(", ") || "none";
  lines.push(`Researched ${report.researched}, excluded (${ex}), qualified ${report.leads.length}.`);
  if (report.shortfall > 0) lines.push(`Short by ${report.shortfall} — eligible pool ran out, nothing unverified was added.`);
  report.leads.forEach((lead, i) => {
    const c = lead.candidate;
    lines.push(`\n${i + 1}. ${c.name}${c.town ? ` (${c.town})` : ""} — ${c.phone ?? c.email ?? "no number"}`);
    lines.push(`Reason: ${lead.reason}`);
    lines.push(`Draft: ${lead.draft}`);
    if (lead.waLink) lines.push(`Tap-to-check: ${lead.waLink}`);
  });
  lines.push("\nNothing has been sent. Say which numbers to approve, reject, or mark do-not-contact.");
  return lines.join("\n");
}
