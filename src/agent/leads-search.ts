/**
 * Kelik leads research — desktop search + live-check wiring.
 *
 * The decision core (leads-research.ts) injects search/liveCheck;
 * this module supplies them for the desktop app using the same
 * no-key routes web answers already use (DuckDuckGo Lite, Bing
 * RSS) plus a direct live fetch of each candidate's own page.
 *
 * Conservative by design — a claim is only made when the live
 * page itself proves it today:
 * - Candidates come only from a business's OWN site or OWN
 *   social page. Directory/aggregator results are dropped:
 *   their phone/WhatsApp badge is provisional and identity is
 *   not proven, so they never become a draft.
 * - WhatsApp evidence counts only when the business's own
 *   social page (fetched live) says WhatsApp AND shows the
 *   mobile. A login wall or blocked page proves nothing.
 * - Flaws claimed from a fetch: placeholder/fake details on
 *   the page, no working HTTPS (https fails, http serves),
 *   missing phone+prices across home + linked contact/prices
 *   page while the site asks visitors to call/book.
 * - NOT claimed here (a text fetch cannot prove them):
 *   broken mobile, missing booking/ordering (JS widgets are
 *   invisible to a fetch), dead contact route, "site down"
 *   from a failed/blocked fetch. Those need the visible
 *   browser check; until then the lead is excluded, never
 *   guessed.
 * - Identity: the business name must appear on its own live
 *   page, else identityMatches=false and the core holds it.
 *
 * Nothing sends from here. Approval marks one exact lead
 * approved in the PC-only memory and hands the user the draft
 * + tap-to-send link; sending stays the user's tap.
 */
import {
  canSend, formatLeadsReport, leadsPlan, loadLeadsMemory,
  parseLeadsCommand, runLeadsResearch, saveLeadsMemory,
  setLeadStatus,
  type DraftOptions, type LeadCandidate, type LeadStatus,
  type LeadsRequest, type MajorFlaw, type QualifiedLead,
} from "./leads-research.js";
import { parseDuckResults, parseNewsRss } from "./web-answer.js";

export type LeadsFetch = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; url?: string; text(): Promise<string> }>;

export interface LeadsSearchOptions {
  fetchImpl?: LeadsFetch;
  timeoutMs?: number;
  /** Cap candidates live-checked per run (default 12). */
  maxCandidates?: number;
  now?: () => number;
  /** Stop button: aborting ends search/live-checks promptly. */
  signal?: AbortSignal;
}

const UA = { "user-agent": "Kelik (local voice assistant)" };

const SOCIAL_HOSTS = ["facebook.com", "instagram.com", "tiktok.com", "linktr.ee"];
const BUILDER_HOSTS = [
  "wixsite.com", "squarespace.com", "wordpress.com", "godaddysites.com",
  "strikingly.com", "weebly.com", "webnode.", "jimdosite.com",
  "fresha.com", "treatwell.", "booksy.com", "calendly.com",
  "setmore.com", "square.site", "business.site",
];
/** Directories/aggregators/search: never a candidate source. */
const DIRECTORY_HOSTS = [
  "google.", "bing.com", "duckduckgo.com", "yell.com", "yelp.",
  "checkatrade.com", "trustatrade.com", "bark.com", "ratedpeople.com",
  "mybuilder.com", "tripadvisor.", "thomsonlocal.com", "cylex",
  "freeindex.co.uk", "scoot.co.uk", "192.com", "companieshouse",
  "trustpilot.", "gov.uk", "wikipedia.org", "youtube.com",
  "linkedin.com", "nextdoor.", "gumtree.com", "indeed.", "reed.co.uk",
];

const hostOf = (url: string): string => {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { return ""; }
};
const hostIn = (host: string, list: string[]): boolean =>
  list.some((h) => host === h || host.endsWith(`.${h}`) || host.includes(h));

export type HostClass = "social" | "builder" | "directory" | "own-site";
export function classifyLeadHost(url: string): HostClass {
  const host = hostOf(url);
  if (!host) return "directory";
  if (hostIn(host, SOCIAL_HOSTS)) return "social";
  if (hostIn(host, BUILDER_HOSTS)) return "builder";
  if (hostIn(host, DIRECTORY_HOSTS)) return "directory";
  return "own-site";
}

const stripTags = (html: string): string => html
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&apos;/g, "'")
  .replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** UK phone numbers in page text (mobile or landline). */
export function extractUkPhones(text: string): string[] {
  const found = new Set<string>();
  for (const m of String(text).matchAll(/(?:\+44|0044|0)\s?\d[\d\s()-]{8,14}\d/g)) {
    const digits = m[0].replace(/[^\d+]/g, "");
    const national = digits.startsWith("+44") ? `0${digits.slice(3)}`
      : digits.startsWith("0044") ? `0${digits.slice(4)}` : digits;
    if (/^0\d{10}$/.test(national)) found.add(national);
  }
  return [...found];
}
const isMobile = (p: string): boolean => /^07\d{9}$/.test(p);
const prettyPhone = (p: string): string => `${p.slice(0, 5)} ${p.slice(5)}`;

function extractEmail(html: string, text: string): string | undefined {
  const mailto = /mailto:([\w.+-]+@[\w-]+\.[\w.]+)/i.exec(html);
  const plain = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(text);
  const email = (mailto?.[1] ?? plain?.[0] ?? "").toLowerCase();
  if (!email || /example\.|yourdomain|domain\.com|sentry|wixpress/.test(email)) return undefined;
  return email;
}

const nameTokens = (name: string): string[] =>
  name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .filter((w) => w.length > 2 && !["the", "and", "ltd", "limited", "uk"].includes(w));

/** Business name from a search-result title, suffixes trimmed. */
export function leadNameFromTitle(title: string, area: string): string {
  let name = stripTags(title)
    .split(/\s*[|–—]\s*/)[0]!
    .replace(/\s*-\s*(facebook|instagram|home|official site).*$/i, "")
    .trim();
  if (area) name = name.replace(new RegExp(`\\s*[-,]\\s*${area.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), "").trim();
  return name.slice(0, 80);
}

async function fetchText(
  fetchImpl: LeadsFetch, url: string, timeoutMs: number, signal?: AbortSignal,
): Promise<{ ok: boolean; status: number; url: string; html: string } | null> {
  if (signal?.aborted) return null;
  // One controller for timeout + user stop, passed to fetch so
  // the network request itself aborts; the race also stops us
  // waiting on a fetch implementation that ignores the signal.
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await Promise.race([
      fetchImpl(url, { headers: UA, signal: controller.signal }),
      new Promise<never>((_, reject) => {
        if (controller.signal.aborted) reject(new Error("aborted"));
        else controller.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      }),
    ]);
    const html = (await res.text()).slice(0, 600_000);
    return { ok: res.ok, status: res.status, url: res.url || url, html };
  } catch { return null; }
  finally { clearTimeout(timer); signal?.removeEventListener("abort", onAbort); }
}

/**
 * Search candidates: own sites + own social pages only.
 * A social candidate whose name also surfaced as an own site
 * is dropped — it has a website, so it is never a
 * "no website" WhatsApp lead.
 */
export async function searchLeadCandidates(
  req: LeadsRequest, opts: LeadsSearchOptions = {},
): Promise<LeadCandidate[]> {
  const fetchImpl = opts.fetchImpl ?? (globalThis.fetch as unknown as LeadsFetch);
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const where = req.area ? ` ${req.area}` : "";
  const queries = req.lane === "flaws"
    ? [`${req.trade}${where}`]
    : [`${req.trade}${where}`, `${req.trade}${where} facebook whatsapp`];
  const results: { title: string; snippet: string; url: string }[] = [];
  for (const q of queries) {
    if (opts.signal?.aborted) return [];
    const ddg = await fetchText(fetchImpl,
      `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`, timeoutMs, opts.signal);
    if (ddg?.ok) results.push(...parseDuckResults(ddg.html));
    if (!results.length) {
      const bing = await fetchText(fetchImpl,
        `https://www.bing.com/search?format=rss&q=${encodeURIComponent(q)}`, timeoutMs, opts.signal);
      if (bing?.ok) results.push(...parseNewsRss(bing.html));
    }
  }
  const ownSiteNames = new Set<string>();
  const seen = new Set<string>();
  const candidates: LeadCandidate[] = [];
  for (const r of results) {
    const cls = classifyLeadHost(r.url);
    if (cls === "directory") continue;
    const name = leadNameFromTitle(r.title, req.area);
    if (!name || nameTokens(name).length === 0) continue;
    const key = `${cls}:${hostOf(r.url)}:${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (cls === "own-site" || cls === "builder") ownSiteNames.add(name.toLowerCase());
    candidates.push({
      name,
      town: req.area || undefined,
      websiteUrl: cls === "social" ? undefined : r.url,
      sourceUrl: r.url,
      websiteClass: cls === "social" ? "none" : cls === "builder" ? "booking-or-builder" : "real",
      whatsappEvidence: "none",
      isCompetitor: /\b(web design|website design|digital agency|seo agency|marketing agency)\b/i
        .test(`${r.title} ${r.snippet}`) && !/\bdriving|cafe|salon|clinic\b/i.test(req.trade),
    });
    if (candidates.length >= (opts.maxCandidates ?? 12)) break;
  }
  return candidates.filter((c) =>
    !(c.websiteClass === "none" && ownSiteNames.has(c.name.toLowerCase())));
}

const PLACEHOLDER_RE =
  /lorem ipsum|your text here|sample text|placeholder text|insert (text|name) here|example\.com|01234\s?567\s?890|07700\s?900\d{3}|domain (is )?for sale|parked domain|this domain is parked/i;

/** Live-check one candidate against its own page, today. */
export async function liveCheckLead(
  c: LeadCandidate, opts: LeadsSearchOptions = {},
): Promise<LeadCandidate> {
  const fetchImpl = opts.fetchImpl ?? (globalThis.fetch as unknown as LeadsFetch);
  const timeoutMs = opts.timeoutMs ?? 8_000;
  const now = (opts.now ?? Date.now)();
  const url = c.sourceUrl ?? c.websiteUrl;
  if (!url) return { ...c, identityMatches: false };

  if (c.websiteClass === "none") {
    // Own social page: WhatsApp + mobile must both be on the
    // live page itself. Login wall / block proves nothing.
    const page = await fetchText(fetchImpl, url, timeoutMs, opts.signal);
    if (!page?.ok) return { ...c, whatsappEvidence: "none", liveCheckedAt: now };
    const text = stripTags(page.html);
    const phones = extractUkPhones(text);
    const mobile = phones.find(isMobile);
    const saysWhatsApp = /whatsapp/i.test(text) || /wa\.me\/|api\.whatsapp\.com/i.test(page.html);
    const waNumber = /wa\.me\/(?:44)?(7\d{9})/i.exec(page.html)?.[1];
    const phone = mobile ?? (waNumber ? `0${waNumber}` : undefined);
    const nameOnPage = nameTokens(c.name).some((t) => text.toLowerCase().includes(t));
    if (saysWhatsApp && phone && nameOnPage) {
      return { ...c, phone: prettyPhone(phone), whatsappEvidence: "own-social",
        identityMatches: true, liveCheckedAt: now };
    }
    return { ...c, whatsappEvidence: "none", identityMatches: nameOnPage, liveCheckedAt: now };
  }

  // Own site (or builder presence — core excludes it from the
  // WhatsApp lane; live facts still recorded honestly).
  const httpsUrl = url.replace(/^http:/i, "https:");
  let page = await fetchText(fetchImpl, httpsUrl, timeoutMs, opts.signal);
  const flaws: MajorFlaw[] = [];
  if (!page) {
    // HTTPS unreachable: only claim insecure when plain HTTP
    // actually serves the site (a failed fetch alone may be a
    // bot block — never quoted as a flaw).
    const httpPage = await fetchText(fetchImpl, httpsUrl.replace(/^https:/i, "http:"), timeoutMs, opts.signal);
    if (!httpPage?.ok) return { ...c, flaws: [], liveCheckedAt: now };
    page = httpPage;
    flaws.push("broken-or-insecure");
  }
  if (!page.ok) return { ...c, flaws: [], liveCheckedAt: now }; // 403/5xx: unproven, no claim

  let html = page.html;
  let text = stripTags(html);
  // Follow one linked contact/prices page on the same host
  // before judging missing phone/prices.
  const contactHref = [...html.matchAll(/href=["']([^"']+)["']/gi)]
    .map((m) => m[1]!)
    .find((h) => /contact|prices?|book/i.test(h) && !/^(mailto:|tel:|#)/i.test(h));
  if (contactHref) {
    try {
      const contactUrl = new URL(contactHref, page.url);
      if (hostOf(contactUrl.href) === hostOf(page.url)) {
        const contact = await fetchText(fetchImpl, contactUrl.href, timeoutMs, opts.signal);
        if (contact?.ok) { html += contact.html; text += ` ${stripTags(contact.html)}`; }
      }
    } catch { /* home page alone decides, conservatively below */ }
  }

  const phones = extractUkPhones(text);
  const waNumber = /wa\.me\/(?:44)?(7\d{9})/i.exec(html)?.[1];
  const phone = phones.find(isMobile) ?? phones[0] ?? (waNumber ? `0${waNumber}` : undefined);
  const email = extractEmail(html, text);
  const parked = /domain (is )?for sale|parked domain|this domain is parked|coming soon/i.test(text)
    && !phone && !email;
  if (PLACEHOLDER_RE.test(text) || PLACEHOLDER_RE.test(html)) flaws.push("placeholder-or-fake-details");
  const asksToCallOrBook = /\b(call|phone|book|reserve|appointment)\b/i.test(text);
  const hasPrices = /£\s?\d/.test(text);
  if (!parked && asksToCallOrBook && !phone && !hasPrices && !email) {
    flaws.push("missing-phone-or-prices");
  }
  const nameOnPage = nameTokens(c.name).some((t) => text.toLowerCase().includes(t));
  return {
    ...c,
    websiteClass: parked ? "placeholder" : c.websiteClass,
    phone: phone ? prettyPhone(phone) : c.phone,
    email: email ?? c.email,
    whatsappEvidence: waNumber ? "own-site" : c.whatsappEvidence,
    flaws: [...new Set(flaws)],
    identityMatches: nameOnPage,
    liveCheckedAt: now,
  };
}

/* ---------------- desktop handler (approval gate) ---------------- */

export interface LeadsHandlerOptions extends LeadsSearchOptions {
  /** PC-only memory file (given/rejected/replied/dnc). */
  memoryPath: string;
  draftOpts?: DraftOptions;
}

const STATUS_WORDS: [RegExp, LeadStatus][] = [
  [/\b(approve|approved|manzoor)\b/i, "approved"],
  [/\b(reject|rejected|nahi chahiye|skip)\b/i, "rejected"],
  [/\b(do not contact|dont contact|don't contact|contact mat)\b/i, "do-not-contact"],
  [/\b(replied|reply aya|jawab aya)\b/i, "replied"],
  [/\b(sent|bhej diya|bhej di)\b/i, "sent"],
];

/**
 * One handler for the desktop voice route: a leads ask runs
 * search → live-check → gates → report; "approve lead 1" /
 * "reject lead 2" / "do not contact lead 3" act on the last
 * list shown. Returns null for anything else. Never sends:
 * approval only unlocks the draft + tap-to-send link.
 */
export function createLeadsHandler(opts: LeadsHandlerOptions) {
  let lastLeads: QualifiedLead[] = [];
  return async (raw: string, signal?: AbortSignal): Promise<string | null> => {
    const text = String(raw ?? "").trim();
    if (!text) return null;

    const leadRef = /\blead\s*(?:number\s*)?(\d{1,2})\b/i.exec(text);
    const statusHit = STATUS_WORDS.find(([re]) => re.test(text));
    if (leadRef && (statusHit || /\bsend\b/i.test(text))) {
      const lead = lastLeads[Number(leadRef[1]) - 1];
      if (!lead) return "I don't have that lead number from the last list. Ask me to find leads first, then say e.g. \"approve lead 1\".";
      const memory = loadLeadsMemory(opts.memoryPath);
      if (/\bsend\b/i.test(text) && !statusHit) {
        return canSend(memory, lead)
          ? `Lead ${leadRef[1]} (${lead.candidate.name}) is approved. I don't send it myself — tap to send it from your own WhatsApp/email:\n${lead.waLink ?? lead.draft}`
          : `Not sent. Lead ${leadRef[1]} (${lead.candidate.name}) is not approved yet — say "approve lead ${leadRef[1]}" first. Nothing sends without your approval.`;
      }
      const status = statusHit![1];
      saveLeadsMemory(opts.memoryPath, setLeadStatus(memory, lead.candidate.name, status));
      if (status === "approved") {
        const after = loadLeadsMemory(opts.memoryPath);
        if (!canSend(after, lead)) return "Approval did not save — nothing is sendable. Try again.";
        return `Approved: ${lead.candidate.name} (${lead.candidate.phone ?? lead.candidate.email ?? ""}).\nDraft: ${lead.draft}${lead.waLink ? `\nTap to send it yourself: ${lead.waLink}` : ""}\nI have not sent anything.`;
      }
      return `Marked ${status}: ${lead.candidate.name}. It will not be offered again.`;
    }

    const req = parseLeadsCommand(text);
    if (!req) return null;
    const plan = leadsPlan(req).map((s, i) => `${i + 1}. ${s}`).join("\n");
    const memory = loadLeadsMemory(opts.memoryPath);
    const runOpts = { ...opts, signal: signal ?? opts.signal };
    const { report, memory: next } = await runLeadsResearch(req, memory, {
      search: (r, sig) => searchLeadCandidates(r, { ...runOpts, signal: sig ?? runOpts.signal }),
      liveCheck: (c, sig) => liveCheckLead(c, { ...runOpts, signal: sig ?? runOpts.signal }),
    }, (opts.now ?? Date.now)(), opts.draftOpts ?? {}, runOpts.signal);
    if (report.cancelled) return formatLeadsReport(report); // no save, last list untouched
    saveLeadsMemory(opts.memoryPath, next);
    lastLeads = report.leads;
    return `${plan}\n\n${formatLeadsReport(report)}`;
  };
}
